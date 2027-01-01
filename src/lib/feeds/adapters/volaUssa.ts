import {
  calculatePenalty,
  formatMs,
  getCategoryParams,
  getDisciplineParams,
  inferCategoryFromRaceText,
  isExcludedRace,
  isFisPointsRace,
  normalizeCategory,
  normalizeDiscipline,
  parseTimeToMs,
  type DisciplineCode,
} from '@/lib/fis/math';
import {
  autoLinkLiveRaceCandidate,
  findLinkedDailyRace,
  getArchivedOfficialFrozenRace,
  lookupFisPointsBatch,
  maybeAdvanceRaceFreeze,
} from '@/lib/feeds/enrichment';
import { checkFeedKillSwitch, FEED_PROVIDER_META } from '@/lib/feeds/killSwitches';
import {
  NormalizedLiveRaceSchema,
  VolaRawRaceSchema,
  type NormalizedLiveRace,
  type NormalizedRacer,
} from '@/lib/feeds/schemas';
import {
  defaultLivePoller,
  fetchAllowlistedFeedBytes,
  FeedNotFoundError,
  FeedUpstreamError,
  RaceNotCoveredError,
  type LiveSingleFlightPoller,
  type SingleFlightResult,
} from '@/lib/feeds/singleFlightLive';
import { cleanLtText } from '@/lib/feeds/adapters/liveTimingCom';
import {
  buildAttributionUrl,
  type SafeFetchOptions,
} from '@/lib/server/feedUrlValidator';
import type { RaceFreezeState } from '@/lib/server/raceFreeze';
import type { linkFeedCandidate } from '@/lib/server/raceLinker';

function parsePtsNumber(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const n = typeof raw === 'number' ? raw : Number.parseFloat(String(raw).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n >= 999) return null;
  return Number(n.toFixed(2));
}

export function parseVolaPayload(
  rawInput: unknown,
  raceId: string,
  opts?: {
    season?: number;
    category?: string;
    enrichedPoints?: Map<string, number>;
  }
): NormalizedLiveRace {
  const parsed = VolaRawRaceSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new FeedUpstreamError(
      `VOLA USSA schema mismatch: ${parsed.error.issues[0]?.message || 'invalid payload'}`,
      502
    );
  }

  const data = parsed.data;
  const season = opts?.season ?? data.season ?? 2027;
  const codex = String(data.codex || '').trim();
  const raceName = cleanLtText(data.title);
  const coverageInput = {
    category: data.category,
    raceName,
    discipline: data.discipline,
    gender: data.gender,
    fisCodex: codex,
    sourceType: 'VOLA_USSA',
  };
  if (isExcludedRace(coverageInput) || !isFisPointsRace(coverageInput)) {
    throw new RaceNotCoveredError(`VOLA USSA race ${raceId} is not covered`);
  }

  const discCode: DisciplineCode = normalizeDiscipline(data.discipline) ?? 'SL';
  const discMeta = getDisciplineParams(discCode);
  const resolvedCategory =
    normalizeCategory(opts?.category) ||
    normalizeCategory(data.category) ||
    inferCategoryFromRaceText(data.title) ||
    'FIS';
  const catMeta = getCategoryParams(resolvedCategory, season);
  const numRuns =
    discCode === 'DH' || discCode === 'SG'
      ? 1
      : data.num_runs ?? 2;

  const racers: NormalizedRacer[] = data.results.map((c) => {
    const bib = Number.parseInt(String(c.bib), 10) || 0;
    const fisCode =
      c.fis_code !== null && c.fis_code !== undefined && /^\d{4,8}$/.test(String(c.fis_code).trim())
        ? String(c.fis_code).trim()
        : null;

    let fisPoints = parsePtsNumber(c.fis_points);
    let pointsEnriched = false;
    if (fisPoints === null && fisCode && opts?.enrichedPoints?.has(fisCode)) {
      fisPoints = opts.enrichedPoints.get(fisCode) ?? null;
      pointsEnriched = fisPoints !== null;
    }

    const r1Ms = parseTimeToMs(c.run1 ?? null);
    const r2Ms = numRuns >= 2 ? parseTimeToMs(c.run2 ?? null) : null;
    let totalMs = parseTimeToMs(c.total ?? null);
    if (totalMs === null) {
      if (numRuns === 1 && r1Ms !== null) totalMs = r1Ms;
      else if (numRuns >= 2 && r1Ms !== null && r2Ms !== null) totalMs = r1Ms + r2Ms;
    }

    const rawStatus = (c.status || '').toUpperCase();
    const status =
      totalMs !== null
        ? 'QLF'
        : rawStatus || (r1Ms !== null ? 'DNF2' : 'DNS1');
    const isOnCourse = status === 'ON_COURSE';
    const rankNum = c.rank !== null && c.rank !== undefined ? Number.parseInt(String(c.rank), 10) : NaN;

    return {
      bib,
      name: cleanLtText(c.name),
      nation: cleanLtText(c.nat || 'USA').toUpperCase(),
      category_class: 'SR',
      fis_code: fisCode,
      fis_points: fisPoints,
      points_enriched: pointsEnriched,
      r1_display: formatMs(r1Ms),
      r1_ms: r1Ms,
      r2_display: numRuns >= 2 ? formatMs(r2Ms) : null,
      r2_ms: r2Ms,
      r3_display: null,
      r3_ms: null,
      total_display: formatMs(totalMs) || status,
      total_ms: totalMs,
      rank: Number.isFinite(rankNum) && rankNum > 0 ? rankNum : null,
      status,
      is_on_course: isOnCourse,
      elapsed_live_ms: isOnCourse ? 15_000 : null,
      intermediates_cs: {},
      speeds: {},
      race_points: null,
      expected_fis_points: null,
    };
  });

  const qlf = racers
    .filter((r) => r.status === 'QLF' && r.total_ms !== null)
    .sort((a, b) => a.total_ms! - b.total_ms!);
  qlf.forEach((r, idx) => {
    if (r.rank === null) r.rank = idx + 1;
  });

  const pen = calculatePenalty({
    discipline: discCode,
    gender: data.gender,
    category: catMeta.code,
    season,
    is_live_in_progress: data.live,
    competitors: racers.map((r) => ({
      bib: r.bib,
      name: r.name,
      nation: r.nation,
      status: r.status,
      time_ms: r.total_ms,
      list_points: r.fis_points,
    })),
  });

  const resMap = new Map(pen.competitor_results.map((cr) => [String(cr.bib), cr]));
  for (const r of racers) {
    const cr = resMap.get(String(r.bib));
    if (cr && r.status === 'QLF') {
      r.race_points = cr.race_points;
      r.expected_fis_points = cr.expected_fis_points;
    }
  }

  return NormalizedLiveRaceSchema.parse({
    lt_id: String(data.id || raceId),
    provider: 'vola_ussa',
    source_type: 'VOLA_USSA',
    server_stamp: String(Math.floor(Date.now() / 1000)),
    requested_m: 0,
    online: data.live,
    is_delta: false,
    refresh_seconds: data.live ? 5 : 30,
    num_runs: numRuns,
    hide_times_mode: 0,
    restriction_notice: null,
    is_fis_points_race: isFisPointsRace({
      category: catMeta.code,
      raceName,
      fisCodex: codex,
      sourceType: 'VOLA_USSA',
    }),
    attribution: {
      provider: 'vola_ussa',
      label: FEED_PROVIDER_META.vola_ussa.label,
      official_name: FEED_PROVIDER_META.vola_ussa.attributionName,
      url: buildAttributionUrl('vola_ussa', raceId),
      host: FEED_PROVIDER_META.vola_ussa.attributionHost,
    },
    race: {
      name: raceName,
      discipline: discCode,
      discipline_code: discCode,
      gender: data.gender.toUpperCase().startsWith('W') ? 'W' : 'M',
      country: 'USA',
      resort: cleanLtText(data.place),
      start_time: cleanLtText(data.start_time),
      fis_codex: codex,
      category: catMeta.code,
      season,
      f_value: discMeta.f_value,
      max_points: discMeta.max_points,
      adder: catMeta.adder,
      z_value: 0.0,
      source_type: 'VOLA_USSA',
    },
    penalty: {
      ...pen.penalty,
      threats: racers
        .filter((r) => r.is_on_course)
        .map((r) => ({
          bib: r.bib,
          name: r.name,
          fis_points: r.fis_points,
          status: r.status,
        })),
    },
    leader_time_ms: pen.leader_time_ms,
    leader_time_display: formatMs(pen.leader_time_ms),
    racers,
  });
}

export async function fetchVolaUssaRace(
  raceId: string,
  opts?: {
    season?: number;
    category?: string;
    bypassCache?: boolean;
    fetchFn?: typeof fetch;
    dnsLookupFn?: SafeFetchOptions['dnsLookupFn'];
    linkerFn?: typeof linkFeedCandidate;
    poller?: LiveSingleFlightPoller;
    killSwitchEnv?: Record<string, string | undefined>;
    enrichFromDb?: boolean;
  }
): Promise<SingleFlightResult<NormalizedLiveRace>> {
  const cleanId = raceId.trim();
  if (!/^[A-Za-z0-9._-]{2,64}$/.test(cleanId)) {
    throw new FeedNotFoundError(`Invalid VOLA USSA race id: ${raceId}`);
  }

  // Strictly enforce default-OFF kill switch before touching any upstream URL
  const ks = await checkFeedKillSwitch('vola_ussa', { env: opts?.killSwitchEnv });
  if (!ks.enabled) {
    throw new FeedUpstreamError(
      ks.reason || 'VOLA USSA feed is disabled by default (FEED_ENABLED_VOLA=false).',
      503
    );
  }

  const poller = opts?.poller ?? defaultLivePoller;
  const upstreamUrl = `https://vola.ussalivetiming.com/api/race/${encodeURIComponent(cleanId)}`;
  let linkedRace = opts?.enrichFromDb === false
    ? null
    : await findLinkedDailyRace({
        provider: 'vola_ussa',
        externalRaceId: cleanId,
      });
  const initialLinkedRaceId = linkedRace?.race_id ?? null;
  const seasonKey = opts?.season ?? 2027;
  const categoryKey = (opts?.category || 'AUTO').trim().toUpperCase();

  return poller.execute<NormalizedLiveRace>({
    raceId: `vola_ussa:${cleanId}:s${seasonKey}:c${categoryKey}`,
    cacheKey: `live:race:vola_ussa:${cleanId}:s${seasonKey}:c${categoryKey}`,
    lockKey: `lock:live:vola_ussa:${cleanId}:s${seasonKey}:c${categoryKey}`,
    bypassCache: opts?.bypassCache,
    checkFrozenSnapshot: initialLinkedRaceId
      ? async () => getArchivedOfficialFrozenRace<NormalizedLiveRace>(initialLinkedRaceId)
      : undefined,
    fetcher: async () => {
      const { bytes } = await fetchAllowlistedFeedBytes(upstreamUrl, `VOLA USSA ${cleanId}`, {
        accept: 'application/json',
        timeoutMs: 5_000,
        dnsLookupFn: opts?.dnsLookupFn,
        fetchFn: opts?.fetchFn,
      });
      const rawJson = JSON.parse(bytes.toString('utf8'));
      const pre = parseVolaPayload(rawJson, cleanId, {
        season: opts?.season,
        category: opts?.category,
      });

      let enrichedPoints: Map<string, number> | undefined;
      if (opts?.enrichFromDb !== false) {
        const codes = pre.racers.map((r) => r.fis_code).filter((c): c is string => Boolean(c));
        if (codes.length > 0) {
          enrichedPoints = await lookupFisPointsBatch(
            codes,
            pre.race.discipline_code as DisciplineCode
          );
        }
      }

      const finalPayload =
        enrichedPoints && enrichedPoints.size > 0
          ? parseVolaPayload(rawJson, cleanId, {
              season: opts?.season,
              category: opts?.category,
              enrichedPoints,
            })
          : pre;

      if (!linkedRace && finalPayload.is_fis_points_race && opts?.enrichFromDb !== false) {
        linkedRace = await autoLinkLiveRaceCandidate({
          provider: 'vola_ussa',
          externalRaceId: cleanId,
          externalUrl: upstreamUrl,
          payload: finalPayload,
          linkerFn: opts?.linkerFn,
        });
      }

      if (linkedRace) {
        finalPayload.race.fis_race_id =
          finalPayload.race.fis_race_id ?? linkedRace.fis_race_id;
        await maybeAdvanceRaceFreeze({
          raceId: linkedRace.race_id,
          online: finalPayload.online,
          finishersCount: finalPayload.penalty.finishers_count,
          penaltyStatus: finalPayload.penalty.status,
          currentState: linkedRace.freeze_state as RaceFreezeState,
          raceDate: linkedRace.race_date,
          completedAtMs: linkedRace.frozen_at ? Date.parse(linkedRace.frozen_at) : null,
          racers: finalPayload.racers,
          payload: finalPayload as unknown as Record<string, unknown>,
        });
      }

      return finalPayload;
    },
  });
}
