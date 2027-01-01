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
import { cleanLtText, decodeLtBytes } from '@/lib/feeds/adapters/liveTimingCom';
import {
  buildAttributionUrl,
  type SafeFetchOptions,
} from '@/lib/server/feedUrlValidator';
import type { RaceFreezeState } from '@/lib/server/raceFreeze';
import type { linkFeedCandidate } from '@/lib/server/raceLinker';

export function normalizeFisCodex(rawCodex: string): string {
  const cleaned = String(rawCodex || '')
    .trim()
    .replace(/^lv-(?:al)?/i, '')
    .replace(/\.html?$/i, '');
  const digits = cleaned.replace(/\D/g, '');
  if (!digits || digits.length > 6 || Number.parseInt(digits, 10) <= 0) {
    throw new FeedNotFoundError(`Invalid FIS Live codex: ${rawCodex}`);
  }
  return digits.length <= 4 ? digits.padStart(4, '0') : digits;
}

/**
 * Unserialize PHP serialized streams (`a:`, `s:`, `i:`, `d:`, `b:`, `N;`) using exact byte slices
 * with UTF-8 decoding and ISO-8859-1 fallback + HTML/XML entity unescaping.
 */
export function phpUnserializeLt(input: Buffer | string): unknown {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8');
  let pos = 0;

  function expectChar(ch: string): void {
    if (buf[pos] === ch.charCodeAt(0)) {
      pos += 1;
    }
  }

  function readUntil(delimChar: string): string {
    const code = delimChar.charCodeAt(0);
    const start = pos;
    while (pos < buf.length && buf[pos] !== code) {
      pos += 1;
    }
    const slice = buf.subarray(start, pos);
    if (pos < buf.length) pos += 1; // skip delimiter
    return slice.toString('ascii');
  }

  function parseValue(): unknown {
    if (pos >= buf.length) return null;
    const type = String.fromCharCode(buf[pos]);
    pos += 1;

    if (type === 'N') {
      expectChar(';');
      return null;
    }

    expectChar(':');

    if (type === 'b') {
      const val = readUntil(';');
      return val === '1';
    }

    if (type === 'i') {
      const val = readUntil(';');
      const num = Number.parseInt(val, 10);
      return Number.isFinite(num) ? num : 0;
    }

    if (type === 'd') {
      const val = readUntil(';');
      const num = Number.parseFloat(val);
      return Number.isFinite(num) ? num : 0;
    }

    if (type === 's') {
      const lenStr = readUntil(':');
      const byteLen = Math.max(0, Number.parseInt(lenStr, 10) || 0);
      expectChar('"');
      const end = Math.min(buf.length, pos + byteLen);
      const rawSlice = buf.subarray(pos, end);
      pos = end;
      if (buf[pos] === '"'.charCodeAt(0)) {
        pos += 1;
      } else {
        // Resilient recovery if serialized length header drifted slightly
        const quoteSemi = buf.indexOf('";', pos);
        if (quoteSemi >= 0) {
          const recovered = buf.subarray(end - byteLen, quoteSemi);
          pos = quoteSemi + 2;
          return cleanLtText(decodeLtBytes(recovered));
        }
      }
      expectChar(';');
      return cleanLtText(decodeLtBytes(rawSlice));
    }

    if (type === 'a') {
      const countStr = readUntil(':');
      const count = Math.max(0, Number.parseInt(countStr, 10) || 0);
      expectChar('{');
      const entries: Array<[string | number, unknown]> = [];
      for (let i = 0; i < count && pos < buf.length; i++) {
        if (String.fromCharCode(buf[pos]) === '}') break;
        const k = parseValue();
        const v = parseValue();
        entries.push([typeof k === 'number' ? k : String(k ?? i), v]);
      }
      expectChar('}');

      if (entries.length === 0) return [];
      const isSequential = entries.every(([k], idx) => k === idx);
      if (isSequential) {
        return entries.map(([, v]) => v);
      }
      const out: Record<string, unknown> = {};
      for (const [k, v] of entries) {
        out[String(k)] = v;
      }
      return out;
    }

    return null;
  }

  return parseValue();
}

function extractXmlTag(xml: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
    const match = re.exec(xml);
    if (match) {
      const inner = match[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1');
      const cleaned = cleanLtText(inner);
      if (cleaned) return cleaned;
    }
  }
  return '';
}

function extractXmlBlocks(xml: string, tagNames: string[]): string[] {
  for (const tag of tagNames) {
    const re = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}>`, 'gi');
    const blocks: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(xml)) !== null) {
      blocks.push(`<__attrs ${m[1]} />${m[2]}`);
    }
    if (blocks.length > 0) return blocks;
  }
  return [];
}

function extractXmlField(block: string, names: string[]): string {
  const tagVal = extractXmlTag(block, names);
  if (tagVal) return tagVal;
  for (const name of names) {
    const attrRe = new RegExp(`\\b${name}=["']([^"']*)["']`, 'i');
    const m = attrRe.exec(block);
    if (m && m[1]) {
      return cleanLtText(m[1]);
    }
  }
  return '';
}

function parseFisLiveStatus(rawStatus: string, run1Ms: number | null, run2Ms: number | null, numRuns: number): string {
  const upper = rawStatus.trim().toUpperCase();
  if (upper.includes('ON') && upper.includes('COURSE')) return 'ON_COURSE';
  if (upper.startsWith('DNS1') || (upper === 'DNS' && run1Ms === null)) return 'DNS1';
  if (upper.startsWith('DNS2') || (upper === 'DNS' && run1Ms !== null)) return 'DNS2';
  if (upper.startsWith('DNF1') || (upper === 'DNF' && run1Ms === null)) return 'DNF1';
  if (upper.startsWith('DNF2') || (upper === 'DNF' && run1Ms !== null)) return 'DNF2';
  if (upper.startsWith('DSQ') || upper.startsWith('DQ')) return upper;
  if (upper === 'QLF' || upper === 'FIN' || upper === 'OK' || upper === '') {
    if (numRuns === 1 && run1Ms !== null) return 'QLF';
    if (numRuns >= 2 && run1Ms !== null && run2Ms !== null) return 'QLF';
  }
  return upper || 'DNS1';
}

export function parseFisLiveMainXml(
  bytes: Buffer,
  rawCodex: string,
  opts?: {
    season?: number;
    category?: string;
    enrichedPoints?: Map<string, number>;
  }
): NormalizedLiveRace {
  const codex = normalizeFisCodex(rawCodex);
  const text = decodeLtBytes(bytes).trim();
  if (!text) {
    throw new FeedNotFoundError(`FIS Live feed empty for codex ${codex}`);
  }

  let raceName = `FIS Live ${codex}`;
  let discCode: DisciplineCode = 'SL';
  let gender = 'M';
  let resort = '';
  let country = '';
  let categoryRaw = opts?.category || '';
  let startTime = '';
  let fisRaceId: number | null = null;
  let online = true;
  let numRuns = 2;
  let rawRows: Array<{
    bib: number;
    name: string;
    nation: string;
    fis_code: string | null;
    fis_points: number | null;
    r1_str: string;
    r2_str: string;
    r3_str: string;
    total_str: string;
    rank: number | null;
    status: string;
  }> = [];

  if (text.startsWith('a:') || text.startsWith('O:')) {
    const parsed = phpUnserializeLt(bytes);
    if (!parsed || typeof parsed !== 'object') {
      throw new FeedNotFoundError(`Invalid PHP serialized FIS Live feed for codex ${codex}`);
    }
    const obj = parsed as Record<string, unknown>;
    const meta = (obj.race as Record<string, unknown>) || obj;
    raceName = cleanLtText(String(meta.name || meta.event || meta.title || raceName));
    discCode = normalizeDiscipline(String(meta.discipline || meta.disc || 'SL')) ?? 'SL';
    gender = String(meta.gender || 'M').toUpperCase().startsWith('W') ? 'W' : 'M';
    resort = cleanLtText(String(meta.place || meta.resort || ''));
    country = cleanLtText(String(meta.nation || meta.country || '')).toUpperCase();
    categoryRaw = categoryRaw || String(meta.category || meta.cat || 'FIS');
    startTime = cleanLtText(String(meta.date || meta.start_time || ''));
    online = meta.online !== undefined ? Boolean(meta.online) : true;
    numRuns = discCode === 'DH' || discCode === 'SG' ? 1 : Number(meta.num_runs || 2) || 2;

    const comps = Array.isArray(obj.competitors)
      ? obj.competitors
      : Array.isArray(obj.racers)
      ? obj.racers
      : [];
    rawRows = comps
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
      .map((c) => ({
        bib: Number.parseInt(String(c.bib ?? '0'), 10) || 0,
        name: cleanLtText(String(c.name || `${c.lastname || ''} ${c.firstname || ''}`)),
        nation: cleanLtText(String(c.nation || c.nat || '')).toUpperCase(),
        fis_code: c.fiscode || c.fis_code ? String(c.fiscode || c.fis_code).trim() : null,
        fis_points:
          c.fispoints !== undefined && c.fispoints !== null
            ? Number.parseFloat(String(c.fispoints))
            : null,
        r1_str: String(c.r1 || c.time1 || ''),
        r2_str: String(c.r2 || c.time2 || ''),
        r3_str: String(c.r3 || c.time3 || ''),
        total_str: String(c.total || c.totaltime || ''),
        rank: c.rank ? Number.parseInt(String(c.rank), 10) || null : null,
        status: String(c.status || ''),
      }));
  } else {
    raceName = extractXmlTag(text, ['eventname', 'event', 'racename', 'title', 'name']) || raceName;
    const rawDisc = extractXmlTag(text, ['discipline', 'disc', 'eventtype']) || 'SL';
    discCode = normalizeDiscipline(rawDisc) ?? 'SL';
    const rawGender = extractXmlTag(text, ['gender', 'sex']) || 'M';
    gender = rawGender.toUpperCase().startsWith('W') || rawGender.toUpperCase().startsWith('L') ? 'W' : 'M';
    resort = extractXmlTag(text, ['place', 'resort', 'location', 'site']);
    country = extractXmlTag(text, ['nation', 'country', 'nat']).toUpperCase();
    categoryRaw = categoryRaw || extractXmlTag(text, ['category', 'cat', 'racecat']);
    startTime = extractXmlTag(text, ['racedate', 'date', 'starttime']);
    const ridRaw = extractXmlTag(text, ['raceid', 'fisraceid']);
    if (/^\d+$/.test(ridRaw)) {
      fisRaceId = Number.parseInt(ridRaw, 10);
    }
    const onlineRaw = extractXmlTag(text, ['online', 'islive', 'livestatus']).toLowerCase();
    if (onlineRaw === 'false' || onlineRaw === '0' || onlineRaw === 'no' || onlineRaw === 'official') {
      online = false;
    }
    const runsRaw = Number.parseInt(extractXmlTag(text, ['numruns', 'runs']) || '0', 10);
    numRuns =
      discCode === 'DH' || discCode === 'SG'
        ? 1
        : runsRaw >= 1 && runsRaw <= 3
        ? runsRaw
        : 2;

    const compBlocks = extractXmlBlocks(text, ['competitor', 'racer', 'entry', 'row']);
    if (compBlocks.length === 0 && !text.includes('<')) {
      throw new FeedNotFoundError(`Unrecognized FIS Live payload for codex ${codex}`);
    }

    rawRows = compBlocks.map((block) => {
      const last = extractXmlField(block, ['lastname', 'surname']);
      const first = extractXmlField(block, ['firstname', 'givenname']);
      const fullName =
        extractXmlField(block, ['name', 'fullname', 'athlete']) ||
        (last && first ? `${last}, ${first}` : last || first);
      const ptsRaw = extractXmlField(block, ['fispoints', 'points', 'listpoints']);
      const ptsNum = ptsRaw ? Number.parseFloat(ptsRaw.replace(',', '.')) : NaN;
      const rankRaw = extractXmlField(block, ['rank', 'pos', 'place']);
      const rankNum = rankRaw ? Number.parseInt(rankRaw, 10) : NaN;
      const fisRaw = extractXmlField(block, ['fiscode', 'fis_code', 'fiscod']);

      return {
        bib: Number.parseInt(extractXmlField(block, ['bib', 'bibnr', 'no']) || '0', 10) || 0,
        name: fullName,
        nation: extractXmlField(block, ['nation', 'nat', 'lsa', 'country']).toUpperCase(),
        fis_code: /^\d{4,8}$/.test(fisRaw) ? fisRaw : null,
        fis_points: Number.isFinite(ptsNum) && ptsNum >= 0 && ptsNum < 999 ? ptsNum : null,
        r1_str: extractXmlField(block, ['time1', 'run1', 'r1']),
        r2_str: extractXmlField(block, ['time2', 'run2', 'r2']),
        r3_str: extractXmlField(block, ['time3', 'run3', 'r3']),
        total_str: extractXmlField(block, ['totaltime', 'total', 'totaltimes', 'time']),
        rank: Number.isFinite(rankNum) && rankNum > 0 ? rankNum : null,
        status: extractXmlField(block, ['status', 'remark', 'resultstatus']),
      };
    });
  }

  const season = opts?.season ?? 2027;
  const resolvedCategory =
    normalizeCategory(categoryRaw) || inferCategoryFromRaceText(raceName) || 'FIS';
  const catMeta = getCategoryParams(resolvedCategory, season);
  const discMeta = getDisciplineParams(discCode);

  const racers: NormalizedRacer[] = rawRows
    .filter((r) => r.bib > 0 && r.name)
    .map((r) => {
      const r1Ms = parseTimeToMs(r.r1_str);
      const r2Ms = numRuns >= 2 ? parseTimeToMs(r.r2_str) : null;
      const r3Ms = numRuns === 3 ? parseTimeToMs(r.r3_str) : null;
      let totalMs = parseTimeToMs(r.total_str);
      if (totalMs === null) {
        if (numRuns === 1 && r1Ms !== null) totalMs = r1Ms;
        else if (numRuns === 2 && r1Ms !== null && r2Ms !== null) totalMs = r1Ms + r2Ms;
        else if (numRuns === 3 && r1Ms !== null && r2Ms !== null && r3Ms !== null) {
          totalMs = r1Ms + r2Ms + r3Ms;
        }
      }

      let fisPoints = r.fis_points;
      let pointsEnriched = false;
      if (fisPoints === null && r.fis_code && opts?.enrichedPoints?.has(r.fis_code)) {
        fisPoints = opts.enrichedPoints.get(r.fis_code) ?? null;
        pointsEnriched = fisPoints !== null;
      }

      const status =
        totalMs !== null
          ? 'QLF'
          : parseFisLiveStatus(r.status, r1Ms, r2Ms, numRuns);
      const isOnCourse = status === 'ON_COURSE';

      return {
        bib: r.bib,
        name: r.name,
        nation: r.nation || country || 'FIS',
        category_class: 'SR',
        fis_code: r.fis_code,
        fis_points: fisPoints,
        points_enriched: pointsEnriched,
        r1_display: r.r1_str || formatMs(r1Ms),
        r1_ms: r1Ms,
        r2_display: numRuns >= 2 ? r.r2_str || formatMs(r2Ms) : null,
        r2_ms: r2Ms,
        r3_display: numRuns === 3 ? r.r3_str || formatMs(r3Ms) : null,
        r3_ms: r3Ms,
        total_display: r.total_str || formatMs(totalMs) || (totalMs === null ? status : null),
        total_ms: totalMs,
        rank: r.rank,
        status,
        is_on_course: isOnCourse,
        elapsed_live_ms: isOnCourse ? 15_000 : null,
        intermediates_cs: {},
        speeds: {},
        race_points: null,
        expected_fis_points: null,
      };
    });

  // Assign derived rank where omitted
  const qlf = racers
    .filter((r) => r.status === 'QLF' && r.total_ms !== null)
    .sort((a, b) => a.total_ms! - b.total_ms!);
  qlf.forEach((r, idx) => {
    if (r.rank === null) r.rank = idx + 1;
  });

  const penResult = calculatePenalty({
    discipline: discCode,
    gender,
    category: catMeta.code,
    season,
    is_live_in_progress: online,
    competitors: racers.map((r) => ({
      bib: r.bib,
      name: r.name,
      nation: r.nation,
      status: r.status,
      time_ms: r.total_ms,
      list_points: r.fis_points,
    })),
  });

  const resultMap = new Map(penResult.competitor_results.map((cr) => [String(cr.bib), cr]));
  for (const r of racers) {
    const cr = resultMap.get(String(r.bib));
    if (cr && r.status === 'QLF') {
      r.race_points = cr.race_points;
      r.expected_fis_points = cr.expected_fis_points;
    }
  }

  const isFisEligible =
    !isExcludedRace({
      category: catMeta.code,
      raceName,
      discipline: discCode,
      gender,
      fisCodex: codex,
      fisLiveCodex: codex,
      sourceType: 'FIS_LIVE',
      fisRaceId,
    }) &&
    isFisPointsRace({
      category: catMeta.code,
      raceName,
      discipline: discCode,
      gender,
      fisCodex: codex,
      fisLiveCodex: codex,
      sourceType: 'FIS_LIVE',
      fisRaceId,
    });

  if (!isFisEligible) {
    throw new RaceNotCoveredError(`FIS Live race al${codex} is not covered`);
  }

  const payload: NormalizedLiveRace = {
    lt_id: codex,
    provider: 'fis_live',
    source_type: 'FIS_LIVE',
    server_stamp: String(Math.floor(Date.now() / 1000)),
    requested_m: 0,
    online,
    is_delta: false,
    refresh_seconds: online ? 5 : 30,
    num_runs: numRuns,
    hide_times_mode: 0,
    restriction_notice: null,
    is_fis_points_race: isFisEligible,
    attribution: {
      provider: 'fis_live',
      label: FEED_PROVIDER_META.fis_live.label,
      official_name: FEED_PROVIDER_META.fis_live.attributionName,
      url: buildAttributionUrl('fis_live', codex),
      host: FEED_PROVIDER_META.fis_live.attributionHost,
    },
    race: {
      name: raceName,
      discipline: discCode,
      discipline_code: discCode,
      gender,
      country: country || 'FIS',
      resort,
      start_time: startTime,
      fis_codex: codex,
      fis_race_id: fisRaceId,
      category: catMeta.code,
      season,
      f_value: discMeta.f_value,
      max_points: discMeta.max_points,
      adder: catMeta.adder,
      z_value: 0.0,
      source_type: 'FIS_LIVE',
    },
    penalty: {
      ...penResult.penalty,
      threats: racers
        .filter((r) => r.is_on_course)
        .map((r) => ({
          bib: r.bib,
          name: r.name,
          fis_points: r.fis_points,
          status: r.status,
        })),
    },
    leader_time_ms: penResult.leader_time_ms,
    leader_time_display: formatMs(penResult.leader_time_ms),
    racers,
  };

  return NormalizedLiveRaceSchema.parse(payload);
}

export async function fetchFisLiveRace(
  rawCodex: string,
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
  const codex = normalizeFisCodex(rawCodex);
  const ks = await checkFeedKillSwitch('fis_live', { env: opts?.killSwitchEnv });
  if (!ks.enabled) {
    throw new FeedUpstreamError(ks.reason || 'FIS Live feed is paused', 503);
  }

  const poller = opts?.poller ?? defaultLivePoller;
  const upstreamUrl = `https://live.fis-ski.com/al/main${encodeURIComponent(codex)}.xml`;
  const canonicalExternalUrl = buildAttributionUrl('fis_live', codex);
  let linkedRace = opts?.enrichFromDb === false
    ? null
    : await findLinkedDailyRace({
        provider: 'fis_live',
        externalRaceId: codex,
        fisCodex: codex,
      });
  const initialLinkedRaceId = linkedRace?.race_id ?? null;
  const seasonKey = opts?.season ?? 2027;
  const categoryKey = (opts?.category || 'AUTO').trim().toUpperCase();

  return poller.execute<NormalizedLiveRace>({
    raceId: `fis_live:${codex}:s${seasonKey}:c${categoryKey}`,
    cacheKey: `live:race:fis_live:${codex}:s${seasonKey}:c${categoryKey}`,
    lockKey: `lock:live:fis_live:${codex}:s${seasonKey}:c${categoryKey}`,
    bypassCache: opts?.bypassCache,
    checkFrozenSnapshot: initialLinkedRaceId
      ? async () => getArchivedOfficialFrozenRace<NormalizedLiveRace>(initialLinkedRaceId)
      : undefined,
    fetcher: async () => {
      const { bytes } = await fetchAllowlistedFeedBytes(upstreamUrl, `FIS Live ${codex}`, {
        accept: 'application/xml,text/xml,text/plain,*/*',
        timeoutMs: 5_000,
        dnsLookupFn: opts?.dnsLookupFn,
        fetchFn: opts?.fetchFn,
      });
      const preParsed = parseFisLiveMainXml(bytes, codex, {
        season: opts?.season,
        category: opts?.category,
      });

      let enrichedPoints: Map<string, number> | undefined;
      if (opts?.enrichFromDb !== false) {
        const codes = preParsed.racers
          .map((r) => r.fis_code)
          .filter((c): c is string => Boolean(c));
        if (codes.length > 0) {
          enrichedPoints = await lookupFisPointsBatch(
            codes,
            preParsed.race.discipline_code as DisciplineCode
          );
        }
      }

      const finalPayload =
        enrichedPoints && enrichedPoints.size > 0
          ? parseFisLiveMainXml(bytes, codex, {
              season: opts?.season,
              category: opts?.category,
              enrichedPoints,
            })
          : preParsed;

      if (!linkedRace && finalPayload.is_fis_points_race && opts?.enrichFromDb !== false) {
        linkedRace = await autoLinkLiveRaceCandidate({
          provider: 'fis_live',
          externalRaceId: codex,
          externalUrl: canonicalExternalUrl,
          payload: finalPayload,
          linkerFn: opts?.linkerFn,
        });
      }

      if (linkedRace) {
        finalPayload.race.fis_race_id = finalPayload.race.fis_race_id ?? linkedRace.fis_race_id;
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
