import { revalidateTag } from 'next/cache';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';
import {
  validateFeedUrl,
  type TimingFeedProvider,
} from '@/lib/server/feedUrlValidator';

export type MatchTier = 1 | 2 | 3;

export interface RaceFeedLinkRecord {
  id: number;
  race_id: string;
  provider: TimingFeedProvider;
  external_race_id: string;
  external_url: string;
  match_tier: MatchTier;
  confidence_score: number;
  linked_at: string;
}

export interface FeedLinkCandidate {
  seasonCode?: number;
  codex?: string | null;
  raceDate?: string | null;
  nation?: string | null;
  discipline?: 'SL' | 'GS' | 'SG' | 'DH' | 'AC' | null;
  gender?: 'M' | 'W' | null;
  place?: string | null;
  externalUrl: string;
  externalRaceId?: string | null;
}

export type LinkResult =
  | {
      ok: true;
      link: RaceFeedLinkRecord;
      preservedHigherTier: boolean;
      backfilledCodex: string | null;
    }
  | {
      ok: false;
      error:
        | 'database_not_configured'
        | 'invalid_url'
        | 'race_not_found'
        | 'no_match';
      detail: string;
    };

export const TIER2_MIN_SIMILARITY = 0.72;

export const NA_RESORT_ALIASES: Record<string, string> = {
  // Core Québec & Eastern Canada resorts
  msa: 'mont sainte anne',
  'mont sainte anne': 'mont sainte anne',
  'mont ste anne': 'mont sainte anne',
  'ste anne': 'mont sainte anne',
  'sainte anne': 'mont sainte anne',
  beaupre: 'mont sainte anne',
  garceau: 'mont garceau',
  'mont garceau': 'mont garceau',
  'mt garceau': 'mont garceau',
  'saint donat': 'mont garceau',
  'st donat': 'mont garceau',
  tremblant: 'mont tremblant',
  'mont tremblant': 'mont tremblant',
  'mt tremblant': 'mont tremblant',
  'station mont tremblant': 'mont tremblant',
  stoneham: 'stoneham',
  'station touristique stoneham': 'stoneham',
  'le relais': 'le relais',
  relais: 'le relais',
  'lac beauport': 'le relais',
  bromont: 'bromont',
  orford: 'mont orford',
  'mont orford': 'mont orford',
  sutton: 'mont sutton',
  'mont sutton': 'mont sutton',
  'val saint come': 'val saint come',
  'val st come': 'val saint come',
  'mont edouard': 'mont edouard',
  adstock: 'mont adstock',
  'mont adstock': 'mont adstock',
  osler: 'osler bluff',
  'osler bluff': 'osler bluff',
  'georgian peaks': 'georgian peaks',
  // Western & Northern Canada
  'sun peaks': 'sun peaks',
  sunpeaks: 'sun peaks',
  'sun peaks resort': 'sun peaks',
  panorama: 'panorama',
  'panorama mountain': 'panorama',
  'panorama mountain resort': 'panorama',
  'panorama mountain village': 'panorama',
  nakiska: 'nakiska',
  norquay: 'mount norquay',
  'mount norquay': 'mount norquay',
  'mt norquay': 'mount norquay',
  'lake louise': 'lake louise',
  whistler: 'whistler',
  'whistler blackcomb': 'whistler',
  'red mountain': 'red mountain',
  rossland: 'red mountain',
  kimberley: 'kimberley',
  apex: 'apex mountain',
  'apex mountain': 'apex mountain',
  'mount sima': 'mount sima',
  sima: 'mount sima',
  // United States resorts
  copper: 'copper mountain',
  'copper mtn': 'copper mountain',
  'copper mountain': 'copper mountain',
  'big sky': 'big sky',
  'big sky resort': 'big sky',
  whiteface: 'whiteface',
  'whiteface mountain': 'whiteface',
  'whiteface mtn': 'whiteface',
  'lake placid': 'whiteface',
  wilmington: 'whiteface',
  sugarloaf: 'sugarloaf',
  'sunday river': 'sunday river',
  stowe: 'stowe',
  burke: 'burke mountain',
  'burke mountain': 'burke mountain',
  stratton: 'stratton',
  killington: 'killington',
  'waterville valley': 'waterville valley',
  'loon mountain': 'loon mountain',
  loon: 'loon mountain',
  gore: 'gore mountain',
  'gore mountain': 'gore mountain',
  'park city': 'park city',
  snowbird: 'snowbird',
  'deer valley': 'deer valley',
  vail: 'vail',
  'beaver creek': 'beaver creek',
  aspen: 'aspen',
  steamboat: 'steamboat',
  'winter park': 'winter park',
  loveland: 'loveland',
  'mammoth mountain': 'mammoth mountain',
  mammoth: 'mammoth mountain',
  'palisades tahoe': 'palisades tahoe',
  'jackson hole': 'jackson hole',
  'sun valley': 'sun valley',
  alyeska: 'alyeska',
};

const SORTED_ALIAS_KEYS = Object.keys(NA_RESORT_ALIASES).sort(
  (a, b) => b.length - a.length
);

const STATE_PROV_SUFFIX_RE =
  /(?:,|\s)+(?:qc|pq|bc|ab|on|sk|mb|yt|nb|ns|nl|pe|co|vt|ny|me|mt|ut|nh|ca|wy|id|ak|wa|or|nv|mn|mi|wi|usa|can)$/i;

export function normalizeVenueName(raw: string): string {
  let s = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([a-z]{2,3}\)/g, ' ')
    .replace(/['’`]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  // Strip trailing region/state codes (e.g. "copper mountain co" -> "copper mountain")
  for (let i = 0; i < 2; i += 1) {
    const next = s.replace(STATE_PROV_SUFFIX_RE, '').trim();
    if (next === s) break;
    s = next;
  }

  return s.replace(/\s+/g, ' ').trim();
}

export function canonicalizeVenue(raw: string): string {
  const norm = normalizeVenueName(raw);
  if (!norm) {
    return '';
  }

  if (NA_RESORT_ALIASES[norm]) {
    return NA_RESORT_ALIASES[norm];
  }

  for (const key of SORTED_ALIAS_KEYS) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(norm)) {
      return NA_RESORT_ALIASES[key];
    }
  }

  return norm;
}

function buildPgTrigrams(raw: string): Set<string> {
  const norm = normalizeVenueName(raw);
  const grams = new Set<string>();
  if (!norm) {
    return grams;
  }
  const words = norm.split(' ').filter(Boolean);
  for (const w of words) {
    const padded = `  ${w} `;
    for (let i = 0; i <= padded.length - 3; i += 1) {
      grams.add(padded.slice(i, i + 3));
    }
  }
  return grams;
}

export function trigramSimilarity(a: string, b: string): number {
  const setA = buildPgTrigrams(a);
  const setB = buildPgTrigrams(b);
  if (setA.size === 0 || setB.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const gram of setA) {
    if (setB.has(gram)) {
      intersection += 1;
    }
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function safeRevalidateDailyRaces(): void {
  try {
    revalidateTag('daily-races', 'max');
  } catch {
    // No-op outside Next.js server request context (e.g., standalone CLI unit checks)
  }
}

interface RawLinkRow {
  id: number | string;
  race_id: string;
  provider: TimingFeedProvider;
  external_race_id: string;
  external_url: string;
  match_tier: number;
  confidence_score: string | number;
  linked_at: string | Date;
}

function mapLinkRow(row: RawLinkRow): RaceFeedLinkRecord {
  return {
    id: Number(row.id),
    race_id: row.race_id,
    provider: row.provider,
    external_race_id: row.external_race_id,
    external_url: row.external_url,
    match_tier: (row.match_tier === 1 || row.match_tier === 2 ? row.match_tier : 3) as MatchTier,
    confidence_score: Number(row.confidence_score),
    linked_at:
      row.linked_at instanceof Date
        ? row.linked_at.toISOString()
        : String(row.linked_at),
  };
}

async function upsertRaceFeedLink(params: {
  raceId: string;
  provider: TimingFeedProvider;
  externalRaceId: string;
  externalUrl: string;
  matchTier: MatchTier;
  confidenceScore: number;
}): Promise<{ link: RaceFeedLinkRecord; preservedHigherTier: boolean }> {
  const score = Math.min(1, Math.max(0, Math.round(params.confidenceScore * 1000) / 1000));
  const upsertRes = await dbQuery<RawLinkRow>(
    `
    INSERT INTO race_feed_links (
      race_id, provider, external_race_id, external_url, match_tier, confidence_score, linked_at
    )
    VALUES ($1, $2::timing_feed_provider, $3, $4, $5, $6, NOW())
    ON CONFLICT (race_id, provider) DO UPDATE SET
      external_race_id = EXCLUDED.external_race_id,
      external_url = EXCLUDED.external_url,
      match_tier = EXCLUDED.match_tier,
      confidence_score = EXCLUDED.confidence_score,
      linked_at = NOW()
    WHERE EXCLUDED.match_tier < race_feed_links.match_tier
       OR (
         EXCLUDED.match_tier = race_feed_links.match_tier
         AND EXCLUDED.confidence_score >= race_feed_links.confidence_score
       )
    RETURNING id, race_id, provider, external_race_id, external_url, match_tier, confidence_score, linked_at
    `,
    [
      params.raceId,
      params.provider,
      params.externalRaceId,
      params.externalUrl,
      params.matchTier,
      score,
    ]
  );

  if (upsertRes && upsertRes.rows.length > 0) {
    safeRevalidateDailyRaces();
    return {
      link: mapLinkRow(upsertRes.rows[0]),
      preservedHigherTier: false,
    };
  }

  const existingRes = await dbQuery<RawLinkRow>(
    `
    SELECT id, race_id, provider, external_race_id, external_url, match_tier, confidence_score, linked_at
    FROM race_feed_links
    WHERE race_id = $1 AND provider = $2::timing_feed_provider
    LIMIT 1
    `,
    [params.raceId, params.provider]
  );

  if (!existingRes || existingRes.rows.length === 0) {
    throw new Error(`Failed to persist or retrieve race_feed_links for ${params.raceId}`);
  }

  return {
    link: mapLinkRow(existingRes.rows[0]),
    preservedHigherTier: true,
  };
}

interface Tier1Row {
  race_id: string;
}

interface Tier2Row {
  race_id: string;
  season_code: number;
  codex: string;
  place: string;
  place_norm: string;
  is_cancelled: boolean;
  pg_sim: number | string | null;
}

export async function linkFeedCandidate(
  candidate: FeedLinkCandidate
): Promise<LinkResult> {
  if (!isDatabaseConfigured()) {
    return {
      ok: false,
      error: 'database_not_configured',
      detail: 'DATABASE_URL is not configured.',
    };
  }

  const validated = validateFeedUrl(candidate.externalUrl);
  if (!validated.ok) {
    return { ok: false, error: 'invalid_url', detail: validated.error };
  }

  const externalRaceId = candidate.externalRaceId?.trim() || validated.externalRaceId;
  const rawCodex = (candidate.codex || '').trim();
  const normalizedCodex =
    /^\d{1,4}$/.test(rawCodex) && !/^(?:19|20)\d{2}$/.test(rawCodex)
      ? rawCodex.padStart(4, '0')
      : null;

  // Tier 1: Exact 4-digit FIS codex match
  if (normalizedCodex) {
    let tier1RaceId: string | null = null;
    if (candidate.seasonCode) {
      const res = await dbQuery<Tier1Row>(
        `
        SELECT race_id
        FROM daily_races
        WHERE season_code = $1 AND codex = $2
        LIMIT 1
        `,
        [candidate.seasonCode, normalizedCodex]
      );
      tier1RaceId = res?.rows[0]?.race_id ?? null;
    }

    if (!tier1RaceId && candidate.raceDate && /^\d{4}-\d{2}-\d{2}$/.test(candidate.raceDate)) {
      const res = await dbQuery<Tier1Row>(
        `
        SELECT race_id
        FROM daily_races
        WHERE codex = $1
          AND race_date BETWEEN ($2::date - INTERVAL '2 days') AND ($2::date + INTERVAL '2 days')
        ORDER BY ABS(race_date - $2::date) ASC, is_cancelled ASC
        LIMIT 1
        `,
        [normalizedCodex, candidate.raceDate]
      );
      tier1RaceId = res?.rows[0]?.race_id ?? null;
    }

    if (tier1RaceId) {
      const persisted = await upsertRaceFeedLink({
        raceId: tier1RaceId,
        provider: validated.provider,
        externalRaceId,
        externalUrl: validated.externalUrl,
        matchTier: 1,
        confidenceScore: 1.0,
      });
      return {
        ok: true,
        link: persisted.link,
        preservedHigherTier: persisted.preservedHigherTier,
        backfilledCodex: null,
      };
    }
  }

  // Tier 2: Composite (race_date, nation, discipline, gender) + pg_trgm >= 0.72 + NA resort aliases
  const raceDate = candidate.raceDate?.trim() || '';
  const nation = candidate.nation?.trim().toUpperCase() || '';
  const discipline = candidate.discipline?.trim().toUpperCase() || '';
  const gender = candidate.gender?.trim().toUpperCase() || '';
  const place = candidate.place?.trim() || '';

  if (
    /^\d{4}-\d{2}-\d{2}$/.test(raceDate) &&
    /^[A-Z]{3}$/.test(nation) &&
    /^(SL|GS|SG|DH|AC)$/.test(discipline) &&
    (gender === 'M' || gender === 'W') &&
    place.length > 0
  ) {
    const normPlace = normalizeVenueName(place);
    const canonPlace = canonicalizeVenue(place);

    const res = await dbQuery<Tier2Row>(
      `
      SELECT
        race_id,
        season_code,
        codex,
        place,
        place_norm,
        is_cancelled,
        GREATEST(
          similarity(place_norm, $5::text),
          similarity(place_norm, $6::text)
        ) AS pg_sim
      FROM daily_races
      WHERE race_date = $1::date
        AND nation = $2
        AND discipline = $3
        AND gender = $4
      `,
      [raceDate, nation, discipline, gender, normPlace, canonPlace]
    );

    let bestMatch: { row: Tier2Row; score: number } | null = null;
    for (const row of res?.rows ?? []) {
      const pgSim = Number(row.pg_sim ?? 0);
      const canonRowVenue = canonicalizeVenue(row.place);
      const aliasSim = trigramSimilarity(canonRowVenue, canonPlace);
      const rawSim = trigramSimilarity(row.place_norm, normPlace);
      const score = Math.max(pgSim, aliasSim, rawSim);

      if (score >= TIER2_MIN_SIMILARITY) {
        if (
          !bestMatch ||
          score > bestMatch.score ||
          (score === bestMatch.score && !row.is_cancelled && bestMatch.row.is_cancelled)
        ) {
          bestMatch = { row, score };
        }
      }
    }

    if (bestMatch) {
      let backfilledCodex: string | null = null;
      if (normalizedCodex && /^R\d+$/.test(bestMatch.row.codex)) {
        const updateRes = await dbQuery<{ codex: string }>(
          `
          UPDATE daily_races
          SET codex = $1
          WHERE race_id = $2
            AND codex ~ '^R[0-9]+$'
            AND NOT EXISTS (
              SELECT 1 FROM daily_races WHERE season_code = $3 AND codex = $1
            )
          RETURNING codex
          `,
          [normalizedCodex, bestMatch.row.race_id, bestMatch.row.season_code]
        );
        backfilledCodex = updateRes?.rows[0]?.codex ?? null;
      }

      const persisted = await upsertRaceFeedLink({
        raceId: bestMatch.row.race_id,
        provider: validated.provider,
        externalRaceId,
        externalUrl: validated.externalUrl,
        matchTier: 2,
        confidenceScore: bestMatch.score,
      });

      return {
        ok: true,
        link: persisted.link,
        preservedHigherTier: persisted.preservedHigherTier,
        backfilledCodex,
      };
    }
  }

  return {
    ok: false,
    error: 'no_match',
    detail: 'No matching daily_races row satisfied Tier 1 codex or Tier 2 >= 0.72 composite check.',
  };
}

export async function linkCoachAssistedUrl(
  raceId: string,
  rawUrl: string
): Promise<LinkResult> {
  if (!isDatabaseConfigured()) {
    return {
      ok: false,
      error: 'database_not_configured',
      detail: 'DATABASE_URL is not configured.',
    };
  }

  const cleanRaceId = raceId.trim();
  if (!cleanRaceId) {
    return {
      ok: false,
      error: 'race_not_found',
      detail: 'Target race_id is required.',
    };
  }

  const validated = validateFeedUrl(rawUrl);
  if (!validated.ok) {
    return { ok: false, error: 'invalid_url', detail: validated.error };
  }

  const existsRes = await dbQuery<{ race_id: string }>(
    'SELECT race_id FROM daily_races WHERE race_id = $1 LIMIT 1',
    [cleanRaceId]
  );

  if (!existsRes || existsRes.rows.length === 0) {
    return {
      ok: false,
      error: 'race_not_found',
      detail: `Race '${cleanRaceId}' was not found in daily_races.`,
    };
  }

  const persisted = await upsertRaceFeedLink({
    raceId: cleanRaceId,
    provider: validated.provider,
    externalRaceId: validated.externalRaceId,
    externalUrl: validated.externalUrl,
    matchTier: 3,
    confidenceScore: 0.85,
  });

  return {
    ok: true,
    link: persisted.link,
    preservedHigherTier: persisted.preservedHigherTier,
    backfilledCodex: null,
  };
}

export async function getLinksForRaceIds(
  raceIds: readonly string[]
): Promise<Map<string, RaceFeedLinkRecord[]>> {
  const out = new Map<string, RaceFeedLinkRecord[]>();
  if (raceIds.length === 0 || !isDatabaseConfigured()) {
    return out;
  }

  const res = await dbQuery<RawLinkRow>(
    `
    SELECT id, race_id, provider, external_race_id, external_url, match_tier, confidence_score, linked_at
    FROM race_feed_links
    WHERE race_id = ANY($1::text[])
    ORDER BY match_tier ASC, confidence_score DESC, linked_at DESC
    `,
    [raceIds]
  );

  for (const row of res?.rows ?? []) {
    const mapped = mapLinkRow(row);
    const list = out.get(mapped.race_id);
    if (list) {
      list.push(mapped);
    } else {
      out.set(mapped.race_id, [mapped]);
    }
  }

  return out;
}
