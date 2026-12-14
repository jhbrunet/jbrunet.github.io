import type { DisciplineCode } from '@/lib/fis/math';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';
import { archiveRaceState, getFrozenRacePayload } from '@/lib/server/raceFreeze';
import type { TimingFeedProvider } from '@/lib/server/feedUrlValidator';

const DISC_TO_COL: Record<DisciplineCode, 'sl_pts' | 'gs_pts' | 'sg_pts' | 'dh_pts' | 'ac_pts'> = {
  SL: 'sl_pts',
  GS: 'gs_pts',
  SG: 'sg_pts',
  DH: 'dh_pts',
  AC: 'ac_pts',
};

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
}

function parseFisRaceIdFromUrl(url: string): number | null {
  const m = /[?&]raceid=(\d{4,9})\b/i.exec(url || '');
  return m ? Number.parseInt(m[1], 10) : null;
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
    }>(
      `SELECT dr.race_id, rfl.provider, rfl.external_race_id, dr.codex,
              dr.freeze_state, dr.fis_results_url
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

export async function maybeAdvanceRaceFreeze(params: {
  raceId: string;
  online: boolean;
  finishersCount: number;
  penaltyStatus: string;
  payload: Record<string, unknown>;
}): Promise<void> {
  if (!isDatabaseConfigured() || !params.raceId) return;
  try {
    if (params.online) {
      await archiveRaceState({
        raceId: params.raceId,
        targetState: 'live',
      });
      return;
    }
    if (params.finishersCount >= 3 && params.penaltyStatus === 'OFFICIAL') {
      await archiveRaceState({
        raceId: params.raceId,
        targetState: 'provisional_complete',
        payload: params.payload,
      });
    }
  } catch {
    // Non-fatal archive transition
  }
}
