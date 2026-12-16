import { normalizeDiscipline, type DisciplineCode } from '@/lib/fis/math';
import { getRedisClient } from '@/lib/redis';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';
import {
  archiveRaceState,
  evaluateFreezeTransition,
  getFrozenRacePayload,
  TERMINAL_BIB_STATUSES,
  type FreezeEvaluationResult,
  type RaceFreezeState,
} from '@/lib/server/raceFreeze';
import type { TimingFeedProvider } from '@/lib/server/feedUrlValidator';
import { linkFeedCandidate } from '@/lib/server/raceLinker';
import type { DailyRaceItem, NormalizedLiveRace } from '@/lib/feeds/schemas';

const DISC_TO_COL: Record<DisciplineCode, 'sl_pts' | 'gs_pts' | 'sg_pts' | 'dh_pts' | 'ac_pts'> = {
  SL: 'sl_pts',
  GS: 'gs_pts',
  SG: 'sg_pts',
  DH: 'dh_pts',
  AC: 'ac_pts',
};

const ACTIVE_STATUS_TOKENS = new Set([
  'ON_COURSE',
  'ON COURSE',
  'RACING',
  'RUNNING',
  'INTERMEDIATE',
  'IN_PROGRESS',
]);

const RUN2_DONE_STATUSES = new Set([
  'DNF',
  'DNF1',
  'DNF2',
  'DNF3',
  'DNS',
  'DNS1',
  'DNS2',
  'DNS3',
  'DSQ',
  'DSQ1',
  'DSQ2',
  'DSQ3',
  'DNQ',
  'DNQ2',
  'NPS',
  'NO_TIME',
]);

const freezeChangeTracker = new Map<string, { sig: string; lastChangeAtMs: number }>();

/**
 * Batch lookup discipline FIS points from private `fis_athletes` by 5-8 digit FIS code.
 * Never selects or exposes birthdate, birth_year, or club (Law 25 zero-PII boundary).
 */
export async function lookupFisPointsBatch(
  fisCodes: string[],
  discipline: DisciplineCode
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  const cleanCodes = Array.from(
    new Set(
      fisCodes
        .map((c) => c.trim())
        .filter((c) => /^\d{4,8}$/.test(c))
    )
  );
  if (cleanCodes.length === 0 || !isDatabaseConfigured()) {
    return result;
  }

  const col = DISC_TO_COL[discipline];
  try {
    const queryRes = await dbQuery<{ fis_code: string; pts: number | string | null }>(
      `SELECT fis_code, ${col} AS pts FROM fis_athletes WHERE fis_code = ANY($1::text[])`,
      [cleanCodes]
    );
    if (!queryRes) return result;
    for (const row of queryRes.rows) {
      if (row.pts === null || row.pts === undefined) continue;
      const num = typeof row.pts === 'number' ? row.pts : Number(row.pts);
      if (Number.isFinite(num) && num >= 0 && num < 999) {
        result.set(String(row.fis_code).trim(), num);
      }
    }
  } catch {
    // Non-fatal: feed remains usable even if Postgres is offline in CI
  }
  return result;
}

export interface LinkedDailyRaceRecord {
  race_id: string;
  provider: string | null;
  external_race_id: string | null;
  codex: string;
  fis_race_id: number | null;
  freeze_state: string;
  fis_results_url: string;
  race_date: string | null;
  frozen_at: string | null;
}

function parseFisRaceIdFromUrl(url: string): number | null {
  const m = /[?&]raceid=(\d{4,9})\b/i.exec(url || '');
  return m ? Number.parseInt(m[1], 10) : null;
}

function normalizeGenderForLinker(raw?: string | null): 'M' | 'W' | null {
  const upper = (raw || '').trim().toUpperCase();
  if (!upper) return null;
  if (upper === 'W' || upper === 'F' || upper.startsWith('WOM') || upper.startsWith('LAD')) {
    return 'W';
  }
  if (upper === 'M' || upper.startsWith('MEN')) {
    return 'M';
  }
  return null;
}

function extractIsoDatePrefix(raw?: string | null): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec((raw || '').trim());
  return m ? m[1] : null;
}

export async function findLinkedDailyRace(params: {
  provider: TimingFeedProvider;
  externalRaceId: string;
  fisCodex?: string | null;
}): Promise<LinkedDailyRaceRecord | null> {
  if (!isDatabaseConfigured()) return null;
  try {
    const cleanId = params.externalRaceId.trim();
    const cleanCodex = (params.fisCodex ?? '').trim();
    const res = await dbQuery<{
      race_id: string;
      provider: string | null;
      external_race_id: string | null;
      codex: string;
      freeze_state: string;
      fis_results_url: string;
      race_date: string | null;
      frozen_at: string | null;
    }>(
      `SELECT dr.race_id, rfl.provider, rfl.external_race_id, dr.codex,
              dr.freeze_state, dr.fis_results_url,
              TO_CHAR(dr.race_date, 'YYYY-MM-DD') AS race_date,
              dr.frozen_at::text AS frozen_at
       FROM daily_races dr
       LEFT JOIN race_feed_links rfl ON rfl.race_id = dr.race_id
       WHERE (rfl.provider = $1::timing_feed_provider AND rfl.external_race_id = $2)
          OR ($3 <> '' AND dr.codex = $3)
       ORDER BY dr.synced_at DESC
       LIMIT 1`,
      [params.provider, cleanId, cleanCodex]
    );
    const row = res?.rows[0];
    if (!row) return null;
    return {
      ...row,
      fis_race_id: parseFisRaceIdFromUrl(row.fis_results_url),
    };
  } catch {
    return null;
  }
}

export async function autoLinkLiveRaceCandidate(params: {
  provider: TimingFeedProvider;
  externalRaceId: string;
  externalUrl: string;
  payload: NormalizedLiveRace;
  raceDate?: string | null;
  linkerFn?: typeof linkFeedCandidate;
}): Promise<LinkedDailyRaceRecord | null> {
  if (!params.linkerFn && !isDatabaseConfigured()) {
    return null;
  }

  try {
    const codexRaw = (params.payload.race.fis_codex || '').trim();
    const codex = /^\d{1,4}$/.test(codexRaw) ? codexRaw : null;
    const raceDate =
      extractIsoDatePrefix(params.raceDate) ??
      extractIsoDatePrefix(params.payload.race.start_time) ??
      extractIsoDatePrefix(params.payload.server_stamp);
    const discipline = normalizeDiscipline(
      params.payload.race.discipline_code || params.payload.race.discipline
    );
    const gender = normalizeGenderForLinker(params.payload.race.gender);
    const place = (params.payload.race.resort || params.payload.race.name || '').trim() || null;

    const linker = params.linkerFn ?? linkFeedCandidate;
    const res = await linker({
      seasonCode: params.payload.race.season,
      codex,
      raceDate,
      nation: params.payload.race.country || null,
      discipline,
      gender,
      place,
      externalUrl: params.externalUrl,
      externalRaceId: params.externalRaceId,
    });

    if (!res.ok) {
      return null;
    }

    const fromDb = params.linkerFn
      ? null
      : await findLinkedDailyRace({
          provider: params.provider,
          externalRaceId: params.externalRaceId,
          fisCodex: res.backfilledCodex ?? codex,
        });
    if (fromDb) return fromDb;

    return {
      race_id: res.link.race_id,
      provider: res.link.provider,
      external_race_id: res.link.external_race_id,
      codex: res.backfilledCodex ?? codex ?? '',
      fis_race_id: null,
      freeze_state: 'scheduled',
      fis_results_url: '',
      race_date: raceDate,
      frozen_at: null,
    };
  } catch {
    return null;
  }
}

export async function autoLinkBoardRaces(params: {
  races: DailyRaceItem[];
  date: string;
  linkerFn?: typeof linkFeedCandidate;
}): Promise<
  Map<
    number,
    {
      raceId: string;
      codex: string;
      matchTier: 1 | 2 | 3;
      confidence: number;
      externalUrl: string;
    }
  >
> {
  const linkedMap = new Map<
    number,
    {
      raceId: string;
      codex: string;
      matchTier: 1 | 2 | 3;
      confidence: number;
      externalUrl: string;
    }
  >();

  if (!params.linkerFn && !isDatabaseConfigured()) {
    return linkedMap;
  }

  const candidates = params.races
    .filter((r) => r.lt_id !== null && r.is_fis_points_race && !r.daily_race_id)
    .slice(0, 25);
  if (candidates.length === 0) {
    return linkedMap;
  }

  const linker = params.linkerFn ?? linkFeedCandidate;
  const CHUNK_SIZE = 5;
  for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
    const batch = candidates.slice(i, i + CHUNK_SIZE);
    await Promise.all(
      batch.map(async (item) => {
        if (item.lt_id === null) return;
        const provider = item.provider === 'alpinecanadalive' ? 'alpinecanadalive' : 'livetiming_com';
        const host = provider === 'alpinecanadalive' ? 'www.live-timing.ca' : 'www.live-timing.com';
        const externalUrl = `https://${host}/race2.php?r=${item.lt_id}`;
        const codexRaw = (item.fis_codex || item.codex || '').trim();
        const codex = /^\d{1,4}$/.test(codexRaw) ? codexRaw : null;
        try {
          const res = await linker({
            codex,
            raceDate: extractIsoDatePrefix(item.race_date) ?? extractIsoDatePrefix(params.date),
            nation: item.country || null,
            discipline: normalizeDiscipline(item.discipline_code || item.discipline),
            gender: normalizeGenderForLinker(item.gender),
            place: (item.resort || item.name || '').trim() || null,
            externalUrl,
            externalRaceId: String(item.lt_id),
          });
          if (res.ok) {
            linkedMap.set(item.lt_id, {
              raceId: res.link.race_id,
              codex: res.backfilledCodex ?? codex ?? '',
              matchTier: res.link.match_tier,
              confidence: res.link.confidence_score,
              externalUrl: res.link.external_url,
            });
          }
        } catch {
          // Non-fatal individual board link failure
        }
      })
    );
  }

  return linkedMap;
}

export async function getArchivedOfficialFrozenRace<T>(
  raceId: string
): Promise<T | null> {
  if (!isDatabaseConfigured()) return null;
  try {
    const snapshot = await getFrozenRacePayload(raceId);
    if (!snapshot || snapshot.freezeState !== 'official_frozen' || !snapshot.payload) {
      return null;
    }
    return snapshot.payload as T;
  } catch {
    return null;
  }
}

async function resolveFreezeLastChangeAtMs(
  raceId: string,
  sig: string,
  nowMs: number,
  explicitLastChangeAtMs?: number | null
): Promise<number> {
  if (typeof explicitLastChangeAtMs === 'number') {
    return explicitLastChangeAtMs;
  }

  const mem = freezeChangeTracker.get(raceId);
  if (mem && mem.sig === sig) {
    return mem.lastChangeAtMs;
  }

  const redisKey = `race:freeze:change:${raceId}`;
  const redis = getRedisClient();
  if (redis) {
    try {
      const raw = await redis.get<unknown>(redisKey);
      const parsed =
        typeof raw === 'string'
          ? (JSON.parse(raw) as { sig?: string; lastChangeAtMs?: number })
          : typeof raw === 'object' && raw !== null
          ? (raw as { sig?: string; lastChangeAtMs?: number })
          : null;
      if (parsed && parsed.sig === sig && typeof parsed.lastChangeAtMs === 'number') {
        freezeChangeTracker.set(raceId, { sig, lastChangeAtMs: parsed.lastChangeAtMs });
        return parsed.lastChangeAtMs;
      }
    } catch {
      // Ignore Redis read failures
    }
  }

  if (freezeChangeTracker.size >= 1000) {
    const oldest = freezeChangeTracker.keys().next().value;
    if (oldest !== undefined) freezeChangeTracker.delete(oldest);
  }
  freezeChangeTracker.set(raceId, { sig, lastChangeAtMs: nowMs });
  if (redis) {
    try {
      await redis.set(redisKey, JSON.stringify({ sig, lastChangeAtMs: nowMs }), { ex: 21_600 });
    } catch {
      // Non-fatal write
    }
  }
  return nowMs;
}

export interface MaybeAdvanceFreezeParams {
  raceId: string;
  online: boolean;
  finishersCount: number;
  penaltyStatus: string;
  payload: Record<string, unknown>;
  currentState?: RaceFreezeState;
  raceDate?: string | null;
  completedAtMs?: number | null;
  hasOfficialFisResults?: boolean;
  racers?: Array<{
    bib?: number | string;
    status?: string | null;
    is_on_course?: boolean;
    r1_ms?: number | null;
    r2_ms?: number | null;
    total_ms?: number | null;
    rank?: number | null;
  }>;
  nowMs?: number;
  lastChangeAtMs?: number | null;
  archiveFn?: typeof archiveRaceState;
  skipDbCheck?: boolean;
}

export async function maybeAdvanceRaceFreeze(
  params: MaybeAdvanceFreezeParams
): Promise<FreezeEvaluationResult | null> {
  if (!params.raceId || (!params.archiveFn && !params.skipDbCheck && !isDatabaseConfigured())) {
    return null;
  }

  try {
    const nowMs = params.nowMs ?? Date.now();
    const currentState: RaceFreezeState = params.currentState ?? 'scheduled';
    const racersList =
      params.racers ??
      (Array.isArray(params.payload.racers)
        ? (params.payload.racers as NonNullable<MaybeAdvanceFreezeParams['racers']>)
        : []);
    const totalStarters = racersList.length;

    let onCourseCount = 0;
    let betweenRunsCount = 0;
    let terminalCount = 0;
    const numRuns = Number(params.payload.num_runs ?? 1);

    for (const r of racersList) {
      const st = String(r.status || '').trim().toUpperCase();
      const isOnCourse = Boolean(r.is_on_course) || ACTIVE_STATUS_TOKENS.has(st);
      if (params.online && isOnCourse) {
        onCourseCount += 1;
      }
      const isTerminal =
        !isOnCourse &&
        (TERMINAL_BIB_STATUSES.has(st) ||
          (st === '' &&
            ((typeof r.total_ms === 'number' && r.total_ms > 0) ||
              (typeof r.rank === 'number' && r.rank > 0))));
      if (isTerminal) {
        terminalCount += 1;
      }
      if (
        params.online &&
        numRuns >= 2 &&
        !isOnCourse &&
        typeof r.r1_ms === 'number' &&
        r.r1_ms > 0 &&
        !(typeof r.r2_ms === 'number' && r.r2_ms > 0) &&
        !RUN2_DONE_STATUSES.has(st)
      ) {
        betweenRunsCount += 1;
      }
    }

    if (params.payload.run_phase === 'BETWEEN_RUNS' && betweenRunsCount === 0) {
      betweenRunsCount = 1;
    }
    if (!params.online) {
      onCourseCount = 0;
      betweenRunsCount = 0;
    }

    const allStartersTerminal =
      totalStarters > 0 && onCourseCount === 0 && terminalCount === totalStarters;

    let daysOld: number | null = null;
    const datePrefix = extractIsoDatePrefix(params.raceDate);
    if (datePrefix) {
      const endOfRaceDayMs = Date.parse(`${datePrefix}T23:59:59Z`);
      if (Number.isFinite(endOfRaceDayMs) && nowMs > endOfRaceDayMs) {
        daysOld = Math.floor((nowMs - endOfRaceDayMs) / 86_400_000);
      } else {
        daysOld = 0;
      }
    }

    const hasOfficialFisResults =
      params.hasOfficialFisResults ??
      (!params.online &&
        params.penaltyStatus === 'OFFICIAL' &&
        params.payload.provider === 'fis_live' &&
        totalStarters > 0 &&
        allStartersTerminal);

    const sig = `${params.online ? 1 : 0}:${params.finishersCount}:${params.penaltyStatus}:${totalStarters}:${racersList
      .map((r) => `${r.bib ?? ''}:${r.status ?? ''}:${r.total_ms ?? ''}`)
      .join(',')}`;
    const lastChangeAtMs = await resolveFreezeLastChangeAtMs(
      params.raceId,
      sig,
      nowMs,
      params.lastChangeAtMs
    );

    const resolvedCompletedAtMs =
      params.completedAtMs ?? (currentState === 'provisional_complete' ? lastChangeAtMs : null);

    const evaluation = evaluateFreezeTransition({
      currentState,
      isActiveFeed: params.online,
      totalStarters,
      finishersCount: params.finishersCount,
      onCourseCount,
      betweenRunsCount,
      allStartersTerminal,
      hasOfficialFisResults,
      daysOld,
      lastChangeAtMs,
      completedAtMs: resolvedCompletedAtMs,
      nowMs,
    });

    const archiver = params.archiveFn ?? archiveRaceState;
    if (
      evaluation.nextState !== 'scheduled' &&
      (evaluation.nextState !== currentState || evaluation.shouldWritePayload)
    ) {
      await archiver({
        raceId: params.raceId,
        targetState: evaluation.nextState,
        payload: evaluation.shouldWritePayload ? params.payload : undefined,
        frozenAt: new Date(nowMs),
      });
    }

    return evaluation;
  } catch {
    return null;
  }
}
