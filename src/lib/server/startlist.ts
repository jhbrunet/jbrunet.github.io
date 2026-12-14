import { revalidateTag } from 'next/cache';
import { z } from 'zod';
import {
  calculateStartListPenaltyFloor,
  type DisciplineCode,
} from '@/lib/fis/math';
import { getRedisClient } from '@/lib/redis';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';
import type { TimingFeedProvider } from '@/lib/server/feedUrlValidator';
import type {
  CommunityStartListPayload,
  CommunityStartListRaceMeta,
  CommunityStartListStarter,
  StartListEntry,
  StartListSourceKind,
} from '@/lib/startlist/types';

export const MAX_STARTLIST_PAYLOAD_BYTES = 8192;
export const MIN_VERIFIED_FIS_PCT = 80.0;

export const StartListEntrySchema = z
  .object({
    b: z.number().int().min(1).max(300),
    f: z.string().regex(/^\d{5,8}$/),
  })
  .strict();

export const StartListPostBodySchema = z
  .object({
    raceId: z.string().trim().min(3).max(64),
    codex: z.string().trim().regex(/^\d{4}$/).nullable().optional(),
    sourceKind: z.enum(['pdf', 'csv']),
    entries: z.array(StartListEntrySchema).min(1).max(300),
  })
  .strict();

export type StartListPostBody = z.infer<typeof StartListPostBodySchema>;

interface DailyRaceRow {
  race_id: string;
  season_code: number;
  codex: string;
  race_date: string;
  place: string;
  nation: string;
  discipline: DisciplineCode;
  gender: string;
  category: string;
  is_cancelled: boolean;
  freeze_state: string;
  fis_results_url: string;
}

interface RaceFeedLinkDbRow {
  provider: TimingFeedProvider;
  external_race_id: string;
  external_url: string;
  match_tier: number;
  confidence_score: string | number;
}

export interface StartListFeedLink {
  provider: TimingFeedProvider;
  external_race_id: string;
  external_url: string;
  match_tier: 1 | 2 | 3;
  confidence_score: number;
}

interface FisAthleteDbRow {
  fis_code: string;
  full_name: string;
  gender: string;
  nation: string;
  sl_pts: string | number | null;
  gs_pts: string | number | null;
  sg_pts: string | number | null;
  dh_pts: string | number | null;
  ac_pts: string | number | null;
}

interface PersistedStartListRow {
  race_id: string;
  codex: string;
  entries: StartListEntry[] | string;
  starter_count: number;
  verified_fis_pct: string | number;
  source_kind: StartListSourceKind;
  created_at: string | Date;
  expires_at: string | Date;
}

export type SubmitStartListResult =
  | {
      ok: true;
      status: 201;
      persisted: true;
      startlist: CommunityStartListPayload;
    }
  | {
      ok: false;
      status: 400 | 404 | 409 | 422 | 503;
      error:
        | 'database_not_configured'
        | 'duplicate_entries'
        | 'race_not_found'
        | 'race_cancelled'
        | 'codex_mismatch'
        | 'insufficient_fis_u18_match'
        | 'startlist_already_exists'
        | 'live_timing_active';
      detail: string;
      persisted: false;
      preserved_existing?: boolean;
      verified_fis_pct?: number;
      matched_count?: number;
      starter_count?: number;
      startlist?: CommunityStartListPayload;
      feed_links?: StartListFeedLink[];
      freeze_state?: string;
    };

export type GetStartListResult =
  | {
      ok: true;
      overridden_by_live: boolean;
      startlist: CommunityStartListPayload | null;
      feed_links?: StartListFeedLink[];
      freeze_state?: string;
      race?: CommunityStartListRaceMeta;
      source?: 'postgres' | 'fallback';
    }
  | {
      ok: false;
      status: 404 | 503;
      error: 'race_not_found' | 'database_not_configured';
      detail: string;
    };

function safeRevalidateDailyRaces(): void {
  try {
    revalidateTag('daily-races', 'max');
  } catch {
    // No-op outside Next.js server cache scope (e.g., unit tests)
  }
}

async function invalidateRedisDailyBoard(raceDate: string): Promise<void> {
  const redis = getRedisClient();
  if (!redis || !raceDate) return;
  try {
    await redis.del(`live:daily-board:${raceDate}`);
  } catch {
    // Non-fatal cache invalidation
  }
}

function toNullablePts(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < 0 || n >= 999) return null;
  return Math.round(n * 100) / 100;
}

function getDisciplinePoints(
  athlete: FisAthleteDbRow,
  discipline: DisciplineCode
): number | null {
  switch (discipline) {
    case 'SL':
      return toNullablePts(athlete.sl_pts);
    case 'GS':
      return toNullablePts(athlete.gs_pts);
    case 'SG':
      return toNullablePts(athlete.sg_pts);
    case 'DH':
      return toNullablePts(athlete.dh_pts);
    case 'AC':
      return toNullablePts(athlete.ac_pts);
  }
}

function normalizeIsoTimestamp(val: string | Date): string {
  return val instanceof Date ? val.toISOString() : new Date(String(val)).toISOString();
}

function parseEntriesColumn(raw: StartListEntry[] | string): StartListEntry[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? (JSON.parse(raw) as unknown[])
    : [];
  const clean: StartListEntry[] = [];
  for (const item of list) {
    if (
      item &&
      typeof item === 'object' &&
      'b' in item &&
      'f' in item &&
      typeof item.b === 'number' &&
      typeof item.f === 'string'
    ) {
      clean.push({ b: item.b, f: item.f });
    }
  }
  return clean.sort((a, b) => a.b - b.b);
}

function mapFeedLinkRows(rows: RaceFeedLinkDbRow[]): StartListFeedLink[] {
  return rows.map((row) => ({
    provider: row.provider,
    external_race_id: row.external_race_id,
    external_url: row.external_url,
    match_tier:
      row.match_tier === 1 || row.match_tier === 2 ? row.match_tier : 3,
    confidence_score: Number(row.confidence_score ?? 1),
  }));
}

async function fetchAthletesByFisCodes(
  fisCodes: readonly string[]
): Promise<Map<string, FisAthleteDbRow>> {
  const map = new Map<string, FisAthleteDbRow>();
  if (fisCodes.length === 0) return map;

  const uniqueCodes = Array.from(new Set(fisCodes));
  const res = await dbQuery<FisAthleteDbRow>(
    `
    SELECT fis_code, full_name, gender, nation,
           sl_pts, gs_pts, sg_pts, dh_pts, ac_pts
    FROM fis_athletes
    WHERE fis_code = ANY($1::text[])
    `,
    [uniqueCodes]
  );

  for (const row of res?.rows ?? []) {
    map.set(row.fis_code.trim(), row);
  }
  return map;
}

function buildCommunityStartListPayload(params: {
  row: PersistedStartListRow;
  race: DailyRaceRow;
  athletesByCode: Map<string, FisAthleteDbRow>;
}): CommunityStartListPayload {
  const entries = parseEntriesColumn(params.row.entries);
  const starters: CommunityStartListStarter[] = [];
  let matchedCount = 0;

  for (const entry of entries) {
    const athlete = params.athletesByCode.get(entry.f);
    if (athlete) {
      matchedCount += 1;
    }
    const pts = athlete
      ? getDisciplinePoints(athlete, params.race.discipline)
      : null;

    starters.push({
      b: entry.b,
      f: entry.f,
      full_name: athlete ? athlete.full_name : null,
      nation: athlete ? athlete.nation.trim().toUpperCase() : null,
      gender: athlete ? athlete.gender.trim().toUpperCase() : null,
      fis_points: pts,
      verified_u18: Boolean(athlete),
    });
  }

  const penaltyFloor = calculateStartListPenaltyFloor({
    discipline: params.race.discipline,
    category: params.race.category,
    season: params.race.season_code,
    starters: starters.map((s) => ({
      bib: s.b,
      fis_code: s.f,
      name: s.full_name ?? `FIS ${s.f}`,
      nation: s.nation ?? undefined,
      list_points: s.fis_points,
    })),
  });

  return {
    badge: 'COMMUNITY START LIST · UNVERIFIED',
    race_id: params.row.race_id,
    codex: params.row.codex,
    source_kind: params.row.source_kind === 'csv' ? 'csv' : 'pdf',
    starter_count: Number(params.row.starter_count),
    verified_fis_pct: Number(params.row.verified_fis_pct),
    matched_count: matchedCount,
    created_at: normalizeIsoTimestamp(params.row.created_at),
    expires_at: normalizeIsoTimestamp(params.row.expires_at),
    race: {
      place: params.race.place,
      nation: params.race.nation.trim().toUpperCase(),
      discipline: params.race.discipline,
      gender: params.race.gender.trim().toUpperCase(),
      category: params.race.category,
      race_date: params.race.race_date,
      season_code: Number(params.race.season_code),
      fis_results_url: params.race.fis_results_url,
    },
    penalty_floor: penaltyFloor,
    starters,
  };
}

async function fetchRaceAndLinks(raceId: string): Promise<{
  race: DailyRaceRow | null;
  links: StartListFeedLink[];
}> {
  const raceRes = await dbQuery<DailyRaceRow>(
    `
    SELECT
      race_id,
      season_code,
      codex,
      TO_CHAR(race_date, 'YYYY-MM-DD') AS race_date,
      place,
      nation,
      discipline,
      gender,
      category,
      is_cancelled,
      freeze_state,
      fis_results_url
    FROM daily_races
    WHERE race_id = $1
    LIMIT 1
    `,
    [raceId]
  );

  const race = raceRes?.rows[0] ?? null;
  if (!race) {
    return { race: null, links: [] };
  }

  const linksRes = await dbQuery<RaceFeedLinkDbRow>(
    `
    SELECT provider, external_race_id, external_url, match_tier, confidence_score
    FROM race_feed_links
    WHERE race_id = $1
    ORDER BY match_tier ASC, confidence_score DESC, linked_at DESC
    `,
    [raceId]
  );

  return {
    race,
    links: mapFeedLinkRows(linksRes?.rows ?? []),
  };
}

export async function submitCommunityStartList(
  input: StartListPostBody
): Promise<SubmitStartListResult> {
  if (!isDatabaseConfigured()) {
    return {
      ok: false,
      status: 503,
      error: 'database_not_configured',
      detail: 'DATABASE_URL is not configured.',
      persisted: false,
    };
  }

  const seenBibs = new Set<number>();
  const seenCodes = new Set<string>();
  const cleanEntries: StartListEntry[] = [];

  for (const item of input.entries) {
    if (seenBibs.has(item.b) || seenCodes.has(item.f)) {
      return {
        ok: false,
        status: 400,
        error: 'duplicate_entries',
        detail: 'Duplicate bib numbers or FIS codes are not permitted.',
        persisted: false,
      };
    }
    seenBibs.add(item.b);
    seenCodes.add(item.f);
    cleanEntries.push({ b: item.b, f: item.f });
  }

  cleanEntries.sort((a, b) => a.b - b.b);

  const { race, links } = await fetchRaceAndLinks(input.raceId);
  if (!race) {
    return {
      ok: false,
      status: 404,
      error: 'race_not_found',
      detail: `Race '${input.raceId}' was not found in daily_races.`,
      persisted: false,
    };
  }

  if (race.is_cancelled) {
    return {
      ok: false,
      status: 422,
      error: 'race_cancelled',
      detail: 'Cannot attach a start list to a cancelled FIS race.',
      persisted: false,
    };
  }

  if (links.length > 0 || race.freeze_state !== 'scheduled') {
    return {
      ok: false,
      status: 409,
      error: 'live_timing_active',
      detail:
        'Live timing is already attached to this race and overrides community start lists.',
      persisted: false,
      feed_links: links,
      freeze_state: race.freeze_state,
    };
  }

  const submittedCodex = input.codex?.trim() || null;
  const raceCodex = race.codex.trim();
  if (
    submittedCodex &&
    /^\d{4}$/.test(submittedCodex) &&
    /^\d{4}$/.test(raceCodex) &&
    submittedCodex !== raceCodex
  ) {
    return {
      ok: false,
      status: 422,
      error: 'codex_mismatch',
      detail: `Parsed FIS codex ${submittedCodex} does not match race codex ${raceCodex}.`,
      persisted: false,
    };
  }

  const effectiveCodex =
    submittedCodex && /^\d{4}$/.test(submittedCodex)
      ? submittedCodex
      : raceCodex;

  // Single indexed WHERE fis_code = ANY($1) validation + enrichment query
  const athletesByCode = await fetchAthletesByFisCodes(
    cleanEntries.map((e) => e.f)
  );
  let matchedCount = 0;
  for (const entry of cleanEntries) {
    if (athletesByCode.has(entry.f)) {
      matchedCount += 1;
    }
  }

  const verifiedFisPct =
    Math.round((matchedCount / cleanEntries.length) * 10_000) / 100;

  if (verifiedFisPct < MIN_VERIFIED_FIS_PCT) {
    return {
      ok: false,
      status: 422,
      error: 'insufficient_fis_u18_match',
      detail: `Only ${verifiedFisPct.toFixed(
        2
      )}% of entries matched the private FIS U18+ list (minimum 80.00% required).`,
      persisted: false,
      verified_fis_pct: verifiedFisPct,
      matched_count: matchedCount,
      starter_count: cleanEntries.length,
    };
  }

  const insertRes = await dbQuery<PersistedStartListRow>(
    `
    INSERT INTO race_startlists (
      race_id, codex, entries, starter_count, verified_fis_pct, source_kind
    )
    VALUES ($1, $2, $3::jsonb, $4, $5, $6)
    ON CONFLICT (race_id) DO NOTHING
    RETURNING
      race_id, codex, entries, starter_count, verified_fis_pct,
      source_kind, created_at, expires_at
    `,
    [
      race.race_id,
      effectiveCodex,
      JSON.stringify(cleanEntries),
      cleanEntries.length,
      verifiedFisPct,
      input.sourceKind,
    ]
  );

  const insertedRow = insertRes?.rows[0] ?? null;
  if (insertedRow) {
    safeRevalidateDailyRaces();
    await invalidateRedisDailyBoard(race.race_date);

    return {
      ok: true,
      status: 201,
      persisted: true,
      startlist: buildCommunityStartListPayload({
        row: insertedRow,
        race,
        athletesByCode,
      }),
    };
  }

  // ON CONFLICT (race_id) DO NOTHING prevented anonymous overwrite — return existing preserved list
  const existingRes = await dbQuery<PersistedStartListRow>(
    `
    SELECT
      race_id, codex, entries, starter_count, verified_fis_pct,
      source_kind, created_at, expires_at
    FROM race_startlists
    WHERE race_id = $1
    LIMIT 1
    `,
    [race.race_id]
  );

  const existingRow = existingRes?.rows[0] ?? null;
  if (!existingRow) {
    throw new Error(`Unexpected race_startlists conflict state for ${race.race_id}`);
  }

  const existingEntries = parseEntriesColumn(existingRow.entries);
  const existingAthletes = await fetchAthletesByFisCodes(
    existingEntries.map((e) => e.f)
  );

  return {
    ok: false,
    status: 409,
    error: 'startlist_already_exists',
    detail:
      'A community start list already exists for this race and was preserved.',
    persisted: false,
    preserved_existing: true,
    startlist: buildCommunityStartListPayload({
      row: existingRow,
      race,
      athletesByCode: existingAthletes,
    }),
  };
}

export async function getCommunityStartList(
  raceId: string
): Promise<GetStartListResult> {
  if (!isDatabaseConfigured()) {
    return {
      ok: true,
      overridden_by_live: false,
      startlist: null,
      source: 'fallback',
    };
  }

  const { race, links } = await fetchRaceAndLinks(raceId);
  if (!race) {
    return {
      ok: false,
      status: 404,
      error: 'race_not_found',
      detail: `Race '${raceId}' was not found in daily_races.`,
    };
  }

  const raceMeta: CommunityStartListRaceMeta = {
    place: race.place,
    nation: race.nation.trim().toUpperCase(),
    discipline: race.discipline,
    gender: race.gender.trim().toUpperCase(),
    category: race.category,
    race_date: race.race_date,
    season_code: Number(race.season_code),
    fis_results_url: race.fis_results_url,
  };

  if (links.length > 0 || race.freeze_state !== 'scheduled') {
    return {
      ok: true,
      overridden_by_live: true,
      startlist: null,
      feed_links: links,
      freeze_state: race.freeze_state,
      race: raceMeta,
      source: 'postgres',
    };
  }

  const slRes = await dbQuery<PersistedStartListRow>(
    `
    SELECT
      race_id, codex, entries, starter_count, verified_fis_pct,
      source_kind, created_at, expires_at
    FROM race_startlists
    WHERE race_id = $1 AND expires_at > NOW()
    LIMIT 1
    `,
    [race.race_id]
  );

  const row = slRes?.rows[0] ?? null;
  if (!row) {
    return {
      ok: true,
      overridden_by_live: false,
      startlist: null,
      race: raceMeta,
      source: 'postgres',
    };
  }

  const entries = parseEntriesColumn(row.entries);
  const athletesByCode = await fetchAthletesByFisCodes(entries.map((e) => e.f));

  return {
    ok: true,
    overridden_by_live: false,
    startlist: buildCommunityStartListPayload({
      row,
      race,
      athletesByCode,
    }),
    race: raceMeta,
    source: 'postgres',
  };
}
