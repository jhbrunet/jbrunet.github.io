import { NextRequest, NextResponse } from 'next/server';
import {
  checkRateLimit,
  rateLimitExceededResponse,
  type RateLimitResult,
} from '@/lib/rateLimit';
import {
  getCachedAthleteLookup,
  setCachedAthleteLookup,
  type AthleteLookupItem,
} from '@/lib/server/athleteLookupCache';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';

interface AthleteDbRow {
  fis_code: string;
  full_name: string;
  gender: string;
  nation: string;
  sl_pts: string | number | null;
  sl_rank: number | null;
  gs_pts: string | number | null;
  gs_rank: number | null;
  sg_pts: string | number | null;
  sg_rank: number | null;
  dh_pts: string | number | null;
  dh_rank: number | null;
  ac_pts: string | number | null;
  ac_rank: number | null;
}

const MAX_RESULTS = 8;
const MAX_QUERY_CHARS = 80;
const MIN_QUERY_CHARS = 3;
const NUMERIC_QUERY_RE = /^\d{3,10}$/;
const FIS_ATTRIBUTION_URL =
  'https://www.fis-ski.com/DB/alpine-skiing/fis-points-lists.html';

function buildHeaders(rate: RateLimitResult): Record<string, string> {
  return {
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-RateLimit-Limit': String(rate.limit),
    'X-RateLimit-Remaining': String(rate.remaining),
  };
}

function normalizeSearchQuery(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[,%_\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseLimit(raw: string | null): number {
  if (!raw) {
    return MAX_RESULTS;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return MAX_RESULTS;
  }
  return Math.min(MAX_RESULTS, Math.max(1, Math.trunc(num)));
}

function toNullableNumber(val: string | number | null): number | null {
  if (val === null || val === undefined) {
    return null;
  }
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

function toNullableRank(val: number | null): number | null {
  if (val === null || val === undefined || !Number.isInteger(val) || val <= 0) {
    return null;
  }
  return val;
}

function mapRowToAthlete(row: AthleteDbRow): AthleteLookupItem {
  return {
    fis_code: row.fis_code.trim(),
    full_name: row.full_name,
    gender: row.gender.trim().toUpperCase() === 'W' ? 'W' : 'M',
    nation: row.nation.trim().toUpperCase(),
    sl_pts: toNullableNumber(row.sl_pts),
    sl_rank: toNullableRank(row.sl_rank),
    gs_pts: toNullableNumber(row.gs_pts),
    gs_rank: toNullableRank(row.gs_rank),
    sg_pts: toNullableNumber(row.sg_pts),
    sg_rank: toNullableRank(row.sg_rank),
    dh_pts: toNullableNumber(row.dh_pts),
    dh_rank: toNullableRank(row.dh_rank),
    ac_pts: toNullableNumber(row.ac_pts),
    ac_rank: toNullableRank(row.ac_rank),
  };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  // Read request.headers outside any try/catch for Cache Components compatibility
  const ratePromise = checkRateLimit(request, {
    prefix: 'jbrunet:rl:athletes:get',
    limit: 30,
    window: '60 s',
    windowMs: 60_000,
  });

  const rawQuery = request.nextUrl.searchParams.get('q') ?? '';
  const trimmedQuery = rawQuery.trim();
  const normalized = normalizeSearchQuery(trimmedQuery);
  const limit = parseLimit(request.nextUrl.searchParams.get('limit'));
  const cacheKeySuffix = `${normalized}:${limit}`;

  const isValidQuery =
    trimmedQuery.length >= MIN_QUERY_CHARS &&
    trimmedQuery.length <= MAX_QUERY_CHARS &&
    normalized.length >= MIN_QUERY_CHARS;

  const [rate, cached] = isValidQuery
    ? await Promise.all([ratePromise, getCachedAthleteLookup(cacheKeySuffix, 'internal')])
    : [await ratePromise, null];

  if (!rate.allowed) {
    return rateLimitExceededResponse(rate);
  }

  const headers = buildHeaders(rate);

  if (trimmedQuery.length < MIN_QUERY_CHARS || normalized.length < MIN_QUERY_CHARS) {
    return NextResponse.json(
      {
        ok: false,
        error: 'query_too_short',
        detail: "Query parameter 'q' must be at least 3 characters.",
      },
      { status: 400, headers }
    );
  }

  if (trimmedQuery.length > MAX_QUERY_CHARS) {
    return NextResponse.json(
      {
        ok: false,
        error: 'query_too_long',
        detail: "Query parameter 'q' must be at most 80 characters.",
      },
      { status: 400, headers }
    );
  }

  const cacheResult = cached ?? { version: '0', hit: null, source: 'none' as const };
  if (cacheResult.hit !== null) {
    return NextResponse.json(
      {
        ok: true,
        query: trimmedQuery,
        count: cacheResult.hit.length,
        athletes: cacheResult.hit,
        source: 'fis-ski.com',
        attribution_url: FIS_ATTRIBUTION_URL,
        cache: cacheResult.source,
      },
      { status: 200, headers }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        ok: true,
        query: trimmedQuery,
        count: 0,
        athletes: [],
        source: 'fis-ski.com',
        attribution_url: FIS_ATTRIBUTION_URL,
        cache: 'fallback',
      },
      { status: 200, headers }
    );
  }

  try {
    let rows: AthleteDbRow[] = [];

    if (NUMERIC_QUERY_RE.test(normalized)) {
      const res = await dbQuery<AthleteDbRow>(
        `
        SELECT
          fis_code, full_name, gender, nation,
          sl_pts, sl_rank, gs_pts, gs_rank, sg_pts, sg_rank,
          dh_pts, dh_rank, ac_pts, ac_rank
        FROM fis_athletes
        WHERE fis_code = $1 OR fis_code LIKE $2
        ORDER BY (fis_code = $1) DESC, fis_code ASC
        LIMIT $3
        `,
        [normalized, `${normalized}%`, limit]
      );
      rows = res?.rows ?? [];
    } else {
      const tokens = normalized.split(' ').filter(Boolean).slice(0, 5);
      const tokenClauses = tokens.map((_, idx) => `search_norm LIKE $${idx + 1}`);
      const params: unknown[] = tokens.map((tok) => `%${tok}%`);

      const prefixIdx = params.length + 1;
      params.push(`${normalized}%`);

      const reversedPrefixIdx = params.length + 1;
      const reversedTarget =
        tokens.length >= 2
          ? `${[...tokens].reverse().join(' ')}%`
          : `% ${tokens[0]}%`;
      params.push(reversedTarget);

      const limitIdx = params.length + 1;
      params.push(limit);

      const res = await dbQuery<AthleteDbRow>(
        `
        SELECT
          fis_code, full_name, gender, nation,
          sl_pts, sl_rank, gs_pts, gs_rank, sg_pts, sg_rank,
          dh_pts, dh_rank, ac_pts, ac_rank
        FROM fis_athletes
        WHERE ${tokenClauses.join(' AND ')}
        ORDER BY
          (search_norm LIKE $${prefixIdx}) DESC,
          (search_norm LIKE $${reversedPrefixIdx}) DESC,
          LEAST(
            COALESCE(sl_pts, 999.99),
            COALESCE(gs_pts, 999.99),
            COALESCE(sg_pts, 999.99),
            COALESCE(dh_pts, 999.99),
            COALESCE(ac_pts, 999.99)
          ) ASC,
          full_name ASC
        LIMIT $${limitIdx}
        `,
        params
      );
      rows = res?.rows ?? [];
    }

    const athletes = rows.slice(0, MAX_RESULTS).map(mapRowToAthlete);
    await setCachedAthleteLookup(cacheResult.version, cacheKeySuffix, athletes, 'internal');

    return NextResponse.json(
      {
        ok: true,
        query: trimmedQuery,
        count: athletes.length,
        athletes,
        source: 'fis-ski.com',
        attribution_url: FIS_ATTRIBUTION_URL,
        cache: 'miss',
      },
      { status: 200, headers }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: 'database_unavailable',
        detail: 'Unable to query private FIS athlete directory right now.',
      },
      { status: 503, headers }
    );
  }
}
