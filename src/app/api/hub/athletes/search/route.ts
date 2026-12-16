import { NextResponse } from 'next/server';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rateLimit';
import {
  getCachedAthleteLookup,
  setCachedAthleteLookup,
  type AthleteLookupItem,
} from '@/lib/server/athleteLookupCache';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';

interface AthleteSearchRow {
  fis_code: string;
  full_name: string;
  gender: string;
  nation: string;
  sl_pts: number | string | null;
  sl_rank: number | null;
  gs_pts: number | string | null;
  gs_rank: number | null;
  sg_pts: number | string | null;
  sg_rank: number | null;
  dh_pts: number | string | null;
  dh_rank: number | null;
  ac_pts: number | string | null;
  ac_rank: number | null;
}

function toNumOrNull(val: number | string | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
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

function serializeStrippedAthlete(item: AthleteLookupItem) {
  return {
    competitor_id: item.fis_code,
    fis_code: item.fis_code,
    name: item.full_name,
    full_name: item.full_name,
    nation: item.nation,
    gender: item.gender,
    // Law 25 / AGENTS.md: Zero PII persisted or returned from FIS DB
    birth_year: null,
    club: '',
    active: true,
    points: {
      SL: item.sl_pts,
      GS: item.gs_pts,
      SG: item.sg_pts,
      DH: item.dh_pts,
      AC: item.ac_pts,
    },
    sl_pts: item.sl_pts,
    sl_rank: item.sl_rank,
    gs_pts: item.gs_pts,
    gs_rank: item.gs_rank,
    sg_pts: item.sg_pts,
    sg_rank: item.sg_rank,
    dh_pts: item.dh_pts,
    dh_rank: item.dh_rank,
    ac_pts: item.ac_pts,
    ac_rank: item.ac_rank,
  };
}

export async function GET(request: Request) {
  const rl = await checkRateLimit(request, {
    prefix: 'rl:athletes-search',
    limit: 30,
    window: '1 m',
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl);
  }

  const url = new URL(request.url);
  const query = (url.searchParams.get('q') || '').trim();
  const normalized = normalizeSearchQuery(query);
  const limitRaw = Number.parseInt(url.searchParams.get('limit') || '20', 10);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(25, limitRaw)) : 20;

  if (query.length < 2 || normalized.length < 2) {
    return NextResponse.json(
      {
        query,
        count: 0,
        source: 'postgres_stripped',
        attribution_url: 'https://www.fis-ski.com/DB/alpine-skiing/biographies.html',
        athletes: [],
      },
      {
        headers: {
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    );
  }

  const cacheSuffix = `${normalized}:${limit}`;
  const cached = await getCachedAthleteLookup(cacheSuffix, 'hub');
  if (cached.hit !== null) {
    return NextResponse.json(
      {
        query,
        count: cached.hit.length,
        source: 'redis_cached',
        attribution_url: 'https://www.fis-ski.com/DB/alpine-skiing/biographies.html',
        athletes: cached.hit.map(serializeStrippedAthlete),
      },
      {
        headers: {
          'X-Cache-Status': 'HIT',
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        query,
        count: 0,
        source: 'postgres_unconfigured',
        attribution_url: 'https://www.fis-ski.com/DB/alpine-skiing/biographies.html',
        athletes: [],
      },
      {
        headers: {
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    );
  }

  try {
    let rows: AthleteSearchRow[] = [];
    if (/^\d{3,10}$/.test(normalized)) {
      const res = await dbQuery<AthleteSearchRow>(
        `SELECT fis_code, full_name, gender, nation,
                sl_pts, sl_rank, gs_pts, gs_rank, sg_pts, sg_rank,
                dh_pts, dh_rank, ac_pts, ac_rank
         FROM fis_athletes
         WHERE fis_code = $1 OR fis_code LIKE $2
         ORDER BY (fis_code = $1) DESC, fis_code ASC
         LIMIT $3`,
        [normalized, `${normalized}%`, limit]
      );
      rows = res?.rows ?? [];
    } else {
      const tokens = normalized.split(' ').filter(Boolean).slice(0, 5);
      const tokenClauses = tokens.map((_, idx) => `search_norm LIKE $${idx + 1}`);
      const params: unknown[] = tokens.map((tok) => `%${tok}%`);
      const limitIdx = params.length + 1;
      params.push(limit);

      const res = await dbQuery<AthleteSearchRow>(
        `SELECT fis_code, full_name, gender, nation,
                sl_pts, sl_rank, gs_pts, gs_rank, sg_pts, sg_rank,
                dh_pts, dh_rank, ac_pts, ac_rank
         FROM fis_athletes
         WHERE ${tokenClauses.join(' AND ')}
         ORDER BY full_name ASC
         LIMIT $${limitIdx}`,
        params
      );
      rows = res?.rows ?? [];
    }

    const mapped: AthleteLookupItem[] = rows.map((r) => ({
      fis_code: r.fis_code.trim(),
      full_name: r.full_name,
      gender: r.gender.trim().toUpperCase() === 'W' ? 'W' : 'M',
      nation: r.nation.trim().toUpperCase(),
      sl_pts: toNumOrNull(r.sl_pts),
      sl_rank: r.sl_rank,
      gs_pts: toNumOrNull(r.gs_pts),
      gs_rank: r.gs_rank,
      sg_pts: toNumOrNull(r.sg_pts),
      sg_rank: r.sg_rank,
      dh_pts: toNumOrNull(r.dh_pts),
      dh_rank: r.dh_rank,
      ac_pts: toNumOrNull(r.ac_pts),
      ac_rank: r.ac_rank,
    }));

    if (mapped.length > 0) {
      await setCachedAthleteLookup(cached.version, cacheSuffix, mapped, 'hub');
    }

    return NextResponse.json(
      {
        query,
        count: mapped.length,
        source: 'postgres_stripped',
        attribution_url: 'https://www.fis-ski.com/DB/alpine-skiing/biographies.html',
        athletes: mapped.map(serializeStrippedAthlete),
      },
      {
        headers: {
          'X-Cache-Status': 'MISS',
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    );
  } catch {
    return NextResponse.json(
      {
        query,
        count: 0,
        source: 'postgres_error',
        attribution_url: 'https://www.fis-ski.com/DB/alpine-skiing/biographies.html',
        athletes: [],
      },
      {
        headers: {
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    );
  }
}
