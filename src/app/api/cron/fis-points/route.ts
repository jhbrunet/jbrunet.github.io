import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { invalidateAthleteLookupCache } from '@/lib/server/athleteLookupCache';
import { acquireCronLock } from '@/lib/server/cronLock';
import { isDatabaseConfigured, withTransaction } from '@/lib/server/db';
import {
  downloadCurrentFisList,
  parseFisPointsArchive,
  type ParsedFisPointsArchive,
  type StrippedFisAthlete,
} from '@/lib/server/fisPointsParser';

const USER_AGENT = 'JulianBrunetTimingHub/1.0 (+https://jbrunet.com)';
const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 25_000;
const UPSERT_CHUNK_SIZE = 1000;
const PRUNE_SAFETY_MIN_ATHLETES = 1000;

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

async function upsertAthleteBatch(
  batch: StrippedFisAthlete[],
  listId: number,
  query: (text: string, params: unknown[]) => Promise<{ rowCount: number | null }>
): Promise<void> {
  const fisCodes: string[] = [];
  const fullNames: string[] = [];
  const genders: string[] = [];
  const nations: string[] = [];
  const slPts: (number | null)[] = [];
  const slRanks: (number | null)[] = [];
  const gsPts: (number | null)[] = [];
  const gsRanks: (number | null)[] = [];
  const sgPts: (number | null)[] = [];
  const sgRanks: (number | null)[] = [];
  const dhPts: (number | null)[] = [];
  const dhRanks: (number | null)[] = [];
  const acPts: (number | null)[] = [];
  const acRanks: (number | null)[] = [];

  for (const a of batch) {
    fisCodes.push(a.fis_code);
    fullNames.push(a.full_name);
    genders.push(a.gender);
    nations.push(a.nation);
    slPts.push(a.sl_pts);
    slRanks.push(a.sl_rank);
    gsPts.push(a.gs_pts);
    gsRanks.push(a.gs_rank);
    sgPts.push(a.sg_pts);
    sgRanks.push(a.sg_rank);
    dhPts.push(a.dh_pts);
    dhRanks.push(a.dh_rank);
    acPts.push(a.ac_pts);
    acRanks.push(a.ac_rank);
  }

  await query(
    `
    INSERT INTO fis_athletes (
      fis_code, full_name, gender, nation,
      sl_pts, sl_rank, gs_pts, gs_rank, sg_pts, sg_rank,
      dh_pts, dh_rank, ac_pts, ac_rank, active_list_id, updated_at
    )
    SELECT
      u.fis_code,
      u.full_name,
      u.gender::char(1),
      u.nation::char(3),
      u.sl_pts,
      u.sl_rank,
      u.gs_pts,
      u.gs_rank,
      u.sg_pts,
      u.sg_rank,
      u.dh_pts,
      u.dh_rank,
      u.ac_pts,
      u.ac_rank,
      $15::integer,
      NOW()
    FROM UNNEST(
      $1::varchar[],
      $2::text[],
      $3::varchar[],
      $4::varchar[],
      $5::numeric[],
      $6::integer[],
      $7::numeric[],
      $8::integer[],
      $9::numeric[],
      $10::integer[],
      $11::numeric[],
      $12::integer[],
      $13::numeric[],
      $14::integer[]
    ) AS u(
      fis_code,
      full_name,
      gender,
      nation,
      sl_pts,
      sl_rank,
      gs_pts,
      gs_rank,
      sg_pts,
      sg_rank,
      dh_pts,
      dh_rank,
      ac_pts,
      ac_rank
    )
    ON CONFLICT (fis_code) DO UPDATE SET
      full_name = EXCLUDED.full_name,
      gender = EXCLUDED.gender,
      nation = EXCLUDED.nation,
      sl_pts = EXCLUDED.sl_pts,
      sl_rank = EXCLUDED.sl_rank,
      gs_pts = EXCLUDED.gs_pts,
      gs_rank = EXCLUDED.gs_rank,
      sg_pts = EXCLUDED.sg_pts,
      sg_rank = EXCLUDED.sg_rank,
      dh_pts = EXCLUDED.dh_pts,
      dh_rank = EXCLUDED.dh_rank,
      ac_pts = EXCLUDED.ac_pts,
      ac_rank = EXCLUDED.ac_rank,
      active_list_id = EXCLUDED.active_list_id,
      updated_at = NOW()
    `,
    [
      fisCodes,
      fullNames,
      genders,
      nations,
      slPts,
      slRanks,
      gsPts,
      gsRanks,
      sgPts,
      sgRanks,
      dhPts,
      dhRanks,
      acPts,
      acRanks,
      listId,
    ]
  );
}

async function handleFisPointsSync(
  authHeader: string | null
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

  const lock = await acquireCronLock('fis-points', 300);
  if (!lock) {
    return jsonResponse(
      {
        ok: false,
        error: 'sync_already_in_progress',
        detail: 'Another FIS points sync run currently holds the distributed lock.',
      },
      409
    );
  }

  const startedAt = Date.now();
  try {
    const explicitFeedUrl = process.env.FIS_POINTS_LIST_URL?.trim() || '';
    let parsed: ParsedFisPointsArchive;

    if (explicitFeedUrl) {
      const parsedUrl = new URL(explicitFeedUrl);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return jsonResponse(
          { ok: false, error: 'invalid_feed_url', detail: 'Unsupported feed URL protocol.' },
          500
        );
      }

      const upstreamRes = await fetch(explicitFeedUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/zip, text/csv, text/plain, */*',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        cache: 'no-store',
      });

      if (!upstreamRes.ok) {
        return jsonResponse(
          {
            ok: false,
            error: 'upstream_fetch_failed',
            detail: `FIS points list download returned HTTP ${upstreamRes.status}.`,
          },
          502
        );
      }

      const contentLength = Number(upstreamRes.headers.get('content-length') || '0');
      if (Number.isFinite(contentLength) && contentLength > MAX_DOWNLOAD_BYTES) {
        return jsonResponse(
          {
            ok: false,
            error: 'upstream_too_large',
            detail: 'FIS points list download exceeds maximum allowed size.',
          },
          502
        );
      }

      const rawBytes = Buffer.from(await upstreamRes.arrayBuffer());
      if (rawBytes.length === 0 || rawBytes.length > MAX_DOWNLOAD_BYTES) {
        return jsonResponse(
          {
            ok: false,
            error: 'invalid_payload_size',
            detail: 'FIS points list download was empty or exceeded size limit.',
          },
          502
        );
      }

      parsed = parseFisPointsArchive(rawBytes);
    } else {
      const current = await downloadCurrentFisList({ timeoutMs: FETCH_TIMEOUT_MS });
      parsed = current.parsed;
    }
    if (parsed.athletes.length === 0) {
      return jsonResponse(
        {
          ok: false,
          error: 'empty_athlete_list',
          detail: 'Parsed FIS points archive contained zero valid U18+ athletes.',
        },
        502
      );
    }

    const dbSummary = await withTransaction(async (client) => {
      await client.query(
        'UPDATE fis_lists SET is_active = FALSE WHERE is_active = TRUE AND list_id <> $1',
        [parsed.list.list_id]
      );

      await client.query(
        `
        INSERT INTO fis_lists (
          list_id, season_code, list_number, valid_from, valid_to,
          z_value, l2_4_adder, is_active, synced_at
        )
        VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, TRUE, NOW())
        ON CONFLICT (list_id) DO UPDATE SET
          season_code = EXCLUDED.season_code,
          list_number = EXCLUDED.list_number,
          valid_from = EXCLUDED.valid_from,
          valid_to = EXCLUDED.valid_to,
          z_value = EXCLUDED.z_value,
          l2_4_adder = EXCLUDED.l2_4_adder,
          is_active = TRUE,
          synced_at = NOW()
        `,
        [
          parsed.list.list_id,
          parsed.list.season_code,
          parsed.list.list_number,
          parsed.list.valid_from,
          parsed.list.valid_to,
          parsed.list.z_value,
          parsed.list.l2_4_adder,
        ]
      );

      for (const batch of chunkArray(parsed.athletes, UPSERT_CHUNK_SIZE)) {
        await upsertAthleteBatch(batch, parsed.list.list_id, (sql, params) =>
          client.query(sql, params)
        );
      }

      let prunedCount = 0;
      if (parsed.athletes.length >= PRUNE_SAFETY_MIN_ATHLETES) {
        const pruneRes = await client.query(
          'DELETE FROM fis_athletes WHERE active_list_id <> $1',
          [parsed.list.list_id]
        );
        prunedCount = pruneRes.rowCount ?? 0;
      }

      await client.query('ANALYZE fis_athletes');

      return {
        upserted: parsed.athletes.length,
        pruned: prunedCount,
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

    const cacheVersion = await invalidateAthleteLookupCache();

    return jsonResponse(
      {
        ok: true,
        list: parsed.list,
        athletes_upserted: dbSummary.upserted,
        athletes_pruned: dbSummary.pruned,
        skipped_rows: parsed.stats.skipped_rows,
        pts_rows_processed: parsed.stats.pts_rows_processed,
        cache_version: cacheVersion,
        lock_backend: lock.backend,
        duration_ms: Date.now() - startedAt,
        source: 'fis-ski.com',
        attribution_url:
          'https://www.fis-ski.com/DB/alpine-skiing/fis-points-lists.html',
      },
      200
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected sync failure';
    return jsonResponse(
      {
        ok: false,
        error: 'fis_points_sync_failed',
        detail: message,
      },
      500
    );
  } finally {
    await lock.release();
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  // Read request.headers outside any try/catch for Cache Components compatibility
  const authHeader = request.headers.get('authorization');
  return handleFisPointsSync(authHeader);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // Read request.headers outside any try/catch for Cache Components compatibility
  const authHeader = request.headers.get('authorization');
  return handleFisPointsSync(authHeader);
}
