import { revalidateTag } from 'next/cache';
import type { PoolClient } from 'pg';
import { getRedisClient } from '@/lib/redis';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';

export type RaceFreezeState =
  | 'scheduled'
  | 'live'
  | 'provisional_complete'
  | 'official_frozen';

export const PROVISIONAL_GRACE_MS = 20 * 60 * 1000;
export const OFFICIAL_FREEZE_GRACE_MS = 2 * 60 * 60 * 1000;
const FROZEN_REDIS_TTL_SECONDS = 86_400;
const FROZEN_REDIS_PREFIX = 'race:frozen:';

export const TERMINAL_BIB_STATUSES = new Set([
  'QLF',
  'FIN',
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

export interface FreezeEvaluationInput {
  currentState: RaceFreezeState;
  isActiveFeed: boolean;
  totalStarters: number;
  finishersCount: number;
  onCourseCount: number;
  betweenRunsCount: number;
  allStartersTerminal: boolean;
  hasOfficialFisResults?: boolean;
  daysOld?: number | null;
  lastChangeAtMs: number | null;
  completedAtMs: number | null;
  nowMs?: number;
}

export interface FreezeEvaluationResult {
  nextState: RaceFreezeState;
  shouldWritePayload: boolean;
  reason: string;
}

export interface FrozenRaceSnapshot {
  raceId: string;
  freezeState: 'official_frozen';
  frozenAt: string | null;
  fisResultsUrl: string;
  payload: Record<string, unknown>;
  source: 'redis' | 'postgres';
}

function safeRevalidateDailyRaces(): void {
  try {
    revalidateTag('daily-races', 'max');
  } catch {
    // No-op outside Next.js server request context
  }
}

export function evaluateFreezeTransition(
  input: FreezeEvaluationInput
): FreezeEvaluationResult {
  if (input.currentState === 'official_frozen') {
    return {
      nextState: 'official_frozen',
      shouldWritePayload: false,
      reason: 'already_frozen',
    };
  }

  const nowMs = input.nowMs ?? Date.now();

  if (input.hasOfficialFisResults && input.finishersCount > 0) {
    return {
      nextState: 'official_frozen',
      shouldWritePayload: true,
      reason: 'official_fis_results',
    };
  }

  if (
    typeof input.daysOld === 'number' &&
    input.daysOld >= 2 &&
    (input.allStartersTerminal || input.finishersCount > 0)
  ) {
    return {
      nextState: 'official_frozen',
      shouldWritePayload: true,
      reason: 'historical_race_cutoff',
    };
  }

  if (
    input.currentState === 'provisional_complete' &&
    input.completedAtMs !== null &&
    nowMs - input.completedAtMs >= OFFICIAL_FREEZE_GRACE_MS
  ) {
    return {
      nextState: 'official_frozen',
      shouldWritePayload: true,
      reason: 'jury_grace_window_elapsed',
    };
  }

  if (
    input.totalStarters > 0 &&
    input.allStartersTerminal &&
    input.finishersCount > 0 &&
    input.onCourseCount === 0 &&
    input.betweenRunsCount === 0
  ) {
    if (
      input.completedAtMs !== null &&
      nowMs - input.completedAtMs >= OFFICIAL_FREEZE_GRACE_MS
    ) {
      return {
        nextState: 'official_frozen',
        shouldWritePayload: true,
        reason: 'post_completion_2h_elapsed',
      };
    }
    if (
      input.lastChangeAtMs !== null &&
      nowMs - input.lastChangeAtMs >= PROVISIONAL_GRACE_MS
    ) {
      return {
        nextState: 'provisional_complete',
        shouldWritePayload: true,
        reason: 'terminal_bibs_20m_settled',
      };
    }
  }

  if (input.isActiveFeed) {
    return {
      nextState: 'live',
      shouldWritePayload: false,
      reason: 'active_live',
    };
  }

  return {
    nextState: input.currentState,
    shouldWritePayload: false,
    reason: 'unchanged',
  };
}

export async function archiveRaceState(params: {
  raceId: string;
  targetState: 'live' | 'provisional_complete' | 'official_frozen';
  payload?: Record<string, unknown>;
  frozenAt?: Date;
}): Promise<{ updated: boolean; freezeState: RaceFreezeState; frozenAt: string | null }> {
  if (!isDatabaseConfigured()) {
    return { updated: false, freezeState: params.targetState, frozenAt: null };
  }

  const raceId = params.raceId.trim();
  const payloadJson = params.payload ? JSON.stringify(params.payload) : null;
  const frozenAtIso = (params.frozenAt ?? new Date()).toISOString();

  if (params.targetState === 'live') {
    const res = await dbQuery<{ freeze_state: RaceFreezeState; frozen_at: Date | null }>(
      `
      UPDATE daily_races
      SET freeze_state = 'live'::race_freeze_state,
          synced_at = NOW()
      WHERE race_id = $1
        AND freeze_state = 'scheduled'::race_freeze_state
      RETURNING freeze_state, frozen_at
      `,
      [raceId]
    );
    if (res && res.rows.length > 0) {
      safeRevalidateDailyRaces();
      return { updated: true, freezeState: res.rows[0].freeze_state, frozenAt: null };
    }
    return { updated: false, freezeState: 'live', frozenAt: null };
  }

  if (params.targetState === 'provisional_complete') {
    const res = await dbQuery<{
      freeze_state: RaceFreezeState;
      frozen_at: Date | null;
      fis_results_url: string;
    }>(
      `
      UPDATE daily_races
      SET freeze_state = 'provisional_complete'::race_freeze_state,
          frozen_payload = COALESCE($2::jsonb, frozen_payload),
          frozen_at = COALESCE(frozen_at, $3::timestamptz),
          synced_at = NOW()
      WHERE race_id = $1
        AND freeze_state <> 'official_frozen'::race_freeze_state
      RETURNING freeze_state, frozen_at, fis_results_url
      `,
      [raceId, payloadJson, frozenAtIso]
    );

    if (res && res.rows.length > 0) {
      safeRevalidateDailyRaces();
      const dt = res.rows[0].frozen_at;
      return {
        updated: true,
        freezeState: res.rows[0].freeze_state,
        frozenAt: dt ? dt.toISOString() : frozenAtIso,
      };
    }

    return { updated: false, freezeState: 'official_frozen', frozenAt: null };
  }

  // official_frozen (strictly immutable once frozen)
  const res = await dbQuery<{
    freeze_state: RaceFreezeState;
    frozen_at: Date | null;
    fis_results_url: string;
    frozen_payload: Record<string, unknown> | null;
  }>(
    `
    UPDATE daily_races
    SET freeze_state = 'official_frozen'::race_freeze_state,
        frozen_payload = COALESCE($2::jsonb, frozen_payload),
        frozen_at = $3::timestamptz,
        synced_at = NOW()
    WHERE race_id = $1
      AND freeze_state <> 'official_frozen'::race_freeze_state
    RETURNING freeze_state, frozen_at, fis_results_url, frozen_payload
    `,
    [raceId, payloadJson, frozenAtIso]
  );

  if (!res || res.rows.length === 0) {
    return { updated: false, freezeState: 'official_frozen', frozenAt: null };
  }

  const row = res.rows[0];
  const storedAt = row.frozen_at ? row.frozen_at.toISOString() : frozenAtIso;
  const cachedSnapshot: Omit<FrozenRaceSnapshot, 'source'> = {
    raceId,
    freezeState: 'official_frozen',
    frozenAt: storedAt,
    fisResultsUrl: row.fis_results_url,
    payload: row.frozen_payload ?? params.payload ?? {},
  };

  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(
        `${FROZEN_REDIS_PREFIX}${raceId}`,
        JSON.stringify(cachedSnapshot),
        { ex: FROZEN_REDIS_TTL_SECONDS }
      );
    } catch {
      // Non-fatal Redis write error; PostgreSQL holds immutable snapshot
    }
  }

  safeRevalidateDailyRaces();
  return {
    updated: true,
    freezeState: 'official_frozen',
    frozenAt: storedAt,
  };
}

export async function getFrozenRacePayload(
  raceId: string
): Promise<FrozenRaceSnapshot | null> {
  const cleanId = raceId.trim();
  if (!cleanId) {
    return null;
  }

  const redis = getRedisClient();
  if (redis) {
    try {
      const cached = await redis.get<Omit<FrozenRaceSnapshot, 'source'> | string>(
        `${FROZEN_REDIS_PREFIX}${cleanId}`
      );
      if (cached) {
        const parsed =
          typeof cached === 'string'
            ? (JSON.parse(cached) as Omit<FrozenRaceSnapshot, 'source'>)
            : cached;
        if (parsed && parsed.freezeState === 'official_frozen') {
          return { ...parsed, source: 'redis' };
        }
      }
    } catch {
      // Fall back to Postgres if Redis read fails
    }
  }

  if (!isDatabaseConfigured()) {
    return null;
  }

  const res = await dbQuery<{
    race_id: string;
    freeze_state: RaceFreezeState;
    frozen_payload: Record<string, unknown> | null;
    frozen_at: Date | null;
    fis_results_url: string;
  }>(
    `
    SELECT race_id, freeze_state, frozen_payload, frozen_at, fis_results_url
    FROM daily_races
    WHERE race_id = $1
      AND freeze_state = 'official_frozen'::race_freeze_state
      AND frozen_payload IS NOT NULL
    LIMIT 1
    `,
    [cleanId]
  );

  const row = res?.rows[0];
  if (!row || !row.frozen_payload) {
    return null;
  }

  const snapshot: FrozenRaceSnapshot = {
    raceId: row.race_id,
    freezeState: 'official_frozen',
    frozenAt: row.frozen_at ? row.frozen_at.toISOString() : null,
    fisResultsUrl: row.fis_results_url,
    payload: row.frozen_payload,
    source: 'postgres',
  };

  if (redis) {
    try {
      await redis.set(
        `${FROZEN_REDIS_PREFIX}${cleanId}`,
        JSON.stringify({
          raceId: snapshot.raceId,
          freezeState: snapshot.freezeState,
          frozenAt: snapshot.frozenAt,
          fisResultsUrl: snapshot.fisResultsUrl,
          payload: snapshot.payload,
        }),
        { ex: FROZEN_REDIS_TTL_SECONDS }
      );
    } catch {
      // Non-fatal Redis write error
    }
  }

  return snapshot;
}

export async function sweepStaleProvisionalRaces(
  client: PoolClient
): Promise<string[]> {
  const res = await client.query<{
    race_id: string;
    frozen_at: Date | null;
    fis_results_url: string;
    frozen_payload: Record<string, unknown>;
  }>(
    `
    UPDATE daily_races
    SET freeze_state = 'official_frozen'::race_freeze_state,
        frozen_at = NOW(),
        synced_at = NOW()
    WHERE freeze_state = 'provisional_complete'::race_freeze_state
      AND frozen_payload IS NOT NULL
      AND COALESCE(frozen_at, synced_at) <= NOW() - INTERVAL '2 hours'
    RETURNING race_id, frozen_at, fis_results_url, frozen_payload
    `
  );

  const frozenIds = res.rows.map((r) => r.race_id);
  if (frozenIds.length > 0) {
    const redis = getRedisClient();
    if (redis) {
      for (const row of res.rows) {
        try {
          await redis.set(
            `${FROZEN_REDIS_PREFIX}${row.race_id}`,
            JSON.stringify({
              raceId: row.race_id,
              freezeState: 'official_frozen',
              frozenAt: row.frozen_at ? row.frozen_at.toISOString() : new Date().toISOString(),
              fisResultsUrl: row.fis_results_url,
              payload: row.frozen_payload,
            }),
            { ex: FROZEN_REDIS_TTL_SECONDS }
          );
        } catch {
          // Non-fatal Redis write error
        }
      }
    }
  }

  return frozenIds;
}
