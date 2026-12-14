import { createHash, timingSafeEqual } from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { acquireCronLock } from '@/lib/server/cronLock';
import { isDatabaseConfigured, withTransaction } from '@/lib/server/db';
import {
  fisSeasonForDate,
  getDefaultFisCalendarUrls,
  parseFisCalendarFeed,
  type ParsedDailyRace,
} from '@/lib/server/fisCalendarParser';
import { sweepStaleProvisionalRaces } from '@/lib/server/raceFreeze';

const USER_AGENT = 'JulianBrunetTimingHub/1.0 (+https://jbrunet.com)';
const MAX_FEED_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 20_000;
const UPSERT_CHUNK_SIZE = 500;

const API_NOSTORE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
} as const;

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function verifyCronAuthorization(authHeader: string | null): boolean {
  const secret = process.env.CRON_SECRET?.trim() || '';
  if (!secret || !authHeader) {
    return false;
  }
  const expected = `Bearer ${secret}`;
  return timingSafeEqual(sha256Digest(authHeader), sha256Digest(expected));
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: API_NOSTORE_HEADERS,
  });
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function deduplicateRaces(races: ParsedDailyRace[]): ParsedDailyRace[] {
  const byRaceId = new Map<string, ParsedDailyRace>();
  const seenSeasonCodex = new Set<string>();

  for (const race of races) {
    const scKey = `${race.season_code}:${race.codex}`;
    if (byRaceId.has(race.race_id) || seenSeasonCodex.has(scKey)) {
      continue;
    }
    byRaceId.set(race.race_id, race);
    seenSeasonCodex.add(scKey);
  }
  return Array.from(byRaceId.values());
}

async function upsertDailyRacesBatch(
  batch: ParsedDailyRace[],
  query: (text: string, params: unknown[]) => Promise<{ rowCount: number | null }>
): Promise<void> {
  const raceIds: string[] = [];
  const seasonCodes: number[] = [];
  const codexes: string[] = [];
  const raceDates: string[] = [];
  const places: string[] = [];
  const nations: string[] = [];
  const disciplines: string[] = [];
  const genders: string[] = [];
  const categories: string[] = [];
  const categoryLevels: string[] = [];
  const isCancelledFlags: boolean[] = [];
  const fisResultsUrls: string[] = [];

  for (const r of batch) {
    raceIds.push(r.race_id);
    seasonCodes.push(r.season_code);
    codexes.push(r.codex);
    raceDates.push(r.race_date);
    places.push(r.place);
    nations.push(r.nation);
    disciplines.push(r.discipline);
    genders.push(r.gender);
    categories.push(r.category);
    categoryLevels.push(r.category_level);
    isCancelledFlags.push(r.is_cancelled);
    fisResultsUrls.push(r.fis_results_url);
  }

  await query(
    `
    INSERT INTO daily_races (
      race_id, season_code, codex, race_date, place, nation,
      discipline, gender, category, category_level, is_cancelled,
      fis_results_url, synced_at
    )
    SELECT
      u.race_id,
      u.season_code,
      u.codex,
      u.race_date::date,
      u.place,
      u.nation::char(3),
      u.discipline,
      u.gender::char(1),
      u.category,
      u.category_level,
      u.is_cancelled,
      u.fis_results_url,
      NOW()
    FROM UNNEST(
      $1::text[],
      $2::smallint[],
      $3::varchar[],
      $4::text[],
      $5::text[],
      $6::varchar[],
      $7::varchar[],
      $8::varchar[],
      $9::varchar[],
      $10::varchar[],
      $11::boolean[],
      $12::text[]
    ) AS u(
      race_id,
      season_code,
      codex,
      race_date,
      place,
      nation,
      discipline,
      gender,
      category,
      category_level,
      is_cancelled,
      fis_results_url
    )
    ON CONFLICT (race_id) DO UPDATE SET
      season_code = EXCLUDED.season_code,
      codex = CASE
        WHEN daily_races.codex ~ '^[0-9]{4}$' AND EXCLUDED.codex ~ '^R[0-9]+$'
          THEN daily_races.codex
        ELSE EXCLUDED.codex
      END,
      race_date = EXCLUDED.race_date,
      place = EXCLUDED.place,
      nation = EXCLUDED.nation,
      discipline = EXCLUDED.discipline,
      gender = EXCLUDED.gender,
      category = EXCLUDED.category,
      category_level = EXCLUDED.category_level,
      is_cancelled = EXCLUDED.is_cancelled,
      fis_results_url = EXCLUDED.fis_results_url,
      synced_at = NOW()
    `,
    [
      raceIds,
      seasonCodes,
      codexes,
      raceDates,
      places,
      nations,
      disciplines,
      genders,
      categories,
      categoryLevels,
      isCancelledFlags,
      fisResultsUrls,
    ]
  );
}

function resolveFeedUrls(seasonCode: number): string[] {
  const configured = process.env.FIS_CALENDAR_FEED_URLS?.trim();
  if (configured) {
    return configured
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
  }
  return getDefaultFisCalendarUrls(seasonCode);
}

async function handleFisCalendarSync(
  authHeader: string | null,
  seasonParam: string | null
): Promise<NextResponse> {
  if (!verifyCronAuthorization(authHeader)) {
    return jsonResponse(
      { ok: false, error: 'unauthorized', detail: 'Invalid cron authorization.' },
      401
    );
  }

  if (!isDatabaseConfigured()) {
    return jsonResponse(
      {
        ok: false,
        error: 'database_not_configured',
        detail: 'DATABASE_URL is not configured.',
      },
      503
    );
  }

  const lock = await acquireCronLock('fis-calendar', 300);
  if (!lock) {
    return jsonResponse(
      {
        ok: false,
        error: 'sync_already_in_progress',
        detail: 'Another FIS calendar sync run currently holds the distributed lock.',
      },
      409
    );
  }

  const startedAt = Date.now();
  try {
    const parsedSeason =
      seasonParam && /^\d{4}$/.test(seasonParam.trim())
        ? Number.parseInt(seasonParam.trim(), 10)
        : fisSeasonForDate();
    const feedUrls = resolveFeedUrls(parsedSeason);
    if (feedUrls.length === 0) {
      return jsonResponse(
        {
          ok: false,
          error: 'no_feed_urls',
          detail: 'No FIS calendar feed URLs are configured.',
        },
        500
      );
    }

    const collectedRaces: ParsedDailyRace[] = [];
    let skippedNonScoring = 0;
    let skippedInvalid = 0;

    for (const feedUrl of feedUrls) {
      const parsedUrl = new URL(feedUrl);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return jsonResponse(
          {
            ok: false,
            error: 'invalid_feed_url',
            detail: `Unsupported feed protocol for ${feedUrl}.`,
          },
          500
        );
      }

      const upstreamRes = await fetch(feedUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/calendar, text/csv, text/plain, */*',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        cache: 'no-store',
      });

      if (!upstreamRes.ok) {
        return jsonResponse(
          {
            ok: false,
            error: 'upstream_fetch_failed',
            detail: `FIS calendar feed returned HTTP ${upstreamRes.status}.`,
          },
          502
        );
      }

      const contentLen = Number(upstreamRes.headers.get('content-length') || '0');
      if (Number.isFinite(contentLen) && contentLen > MAX_FEED_BYTES) {
        return jsonResponse(
          {
            ok: false,
            error: 'upstream_too_large',
            detail: 'FIS calendar feed exceeded maximum allowed size.',
          },
          502
        );
      }

      const rawBuf = Buffer.from(await upstreamRes.arrayBuffer());
      if (rawBuf.length === 0 || rawBuf.length > MAX_FEED_BYTES) {
        return jsonResponse(
          {
            ok: false,
            error: 'invalid_payload_size',
            detail: 'FIS calendar feed was empty or exceeded size limit.',
          },
          502
        );
      }

      const defaultNation = parsedUrl.searchParams.get('nationcode')?.trim().toUpperCase();
      const parsed = parseFisCalendarFeed(rawBuf.toString('utf8'), {
        defaultSeason: parsedSeason,
        defaultNation:
          defaultNation && /^[A-Z]{3}$/.test(defaultNation) ? defaultNation : undefined,
      });

      collectedRaces.push(...parsed.races);
      skippedNonScoring += parsed.stats.skipped_non_scoring;
      skippedInvalid += parsed.stats.skipped_invalid;
    }

    const dedupedRaces = deduplicateRaces(collectedRaces);
    if (dedupedRaces.length === 0) {
      return jsonResponse(
        {
          ok: false,
          error: 'empty_calendar_feed',
          detail: 'Parsed FIS calendar feeds contained zero valid U18+ races.',
        },
        502
      );
    }

    const dbSummary = await withTransaction(async (client) => {
      for (const batch of chunkArray(dedupedRaces, UPSERT_CHUNK_SIZE)) {
        await upsertDailyRacesBatch(batch, (sql, params) => client.query(sql, params));
      }

      const purgeRes = await client.query(
        'DELETE FROM race_startlists WHERE expires_at < NOW()'
      );
      const autoFrozenRaceIds = await sweepStaleProvisionalRaces(client);
      await client.query('ANALYZE daily_races');

      return {
        upserted: dedupedRaces.length,
        purgedStartlists: purgeRes.rowCount ?? 0,
        autoFrozenRaces: autoFrozenRaceIds.length,
      };
    });

    if (!dbSummary) {
      return jsonResponse(
        {
          ok: false,
          error: 'database_not_configured',
          detail: 'DATABASE_URL is not configured.',
        },
        503
      );
    }

    try {
      revalidateTag('daily-races', 'max');
    } catch {
      // Non-fatal if invoked outside Next.js server cache scope
    }

    return jsonResponse(
      {
        ok: true,
        season_code: parsedSeason,
        feeds_fetched: feedUrls.length,
        races_upserted: dbSummary.upserted,
        skipped_non_scoring: skippedNonScoring,
        skipped_invalid: skippedInvalid,
        purged_startlists: dbSummary.purgedStartlists,
        auto_frozen_races: dbSummary.autoFrozenRaces,
        lock_backend: lock.backend,
        duration_ms: Date.now() - startedAt,
        source: 'fis-ski.com',
        attribution_url:
          'https://www.fis-ski.com/DB/alpine-skiing/calendar-results.html',
      },
      200
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected calendar sync failure';
    return jsonResponse(
      {
        ok: false,
        error: 'fis_calendar_sync_failed',
        detail: message,
      },
      500
    );
  } finally {
    await lock.release();
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  // Read request APIs outside any try/catch for Cache Components compatibility
  const authHeader = request.headers.get('authorization');
  const seasonParam = request.nextUrl.searchParams.get('season');
  return handleFisCalendarSync(authHeader, seasonParam);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // Read request APIs outside any try/catch for Cache Components compatibility
  const authHeader = request.headers.get('authorization');
  const seasonParam = request.nextUrl.searchParams.get('season');
  return handleFisCalendarSync(authHeader, seasonParam);
}
