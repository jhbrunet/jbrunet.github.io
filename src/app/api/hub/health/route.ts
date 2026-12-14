import { NextResponse } from 'next/server';
import { getUnifiedFeedsHealth } from '@/lib/feeds';
import { FEED_PROVIDER_META } from '@/lib/feeds/killSwitches';
import { getRedisCredentials } from '@/lib/redis';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';

interface ActiveFisListPayload {
  list_id: number;
  season: number;
  list_number: number;
  list_name: string;
  calculation_date: string;
  valid_from: string;
  valid_to: string;
  athlete_count: number;
  source: 'postgres' | 'fallback';
}

const FALLBACK_FIS_LIST: ActiveFisListPayload = {
  list_id: 472,
  season: 2027,
  list_number: 20,
  list_name: '20th FIS Points List 2026/27',
  calculation_date: '2026-11-12',
  valid_from: '2026-11-12',
  valid_to: '2026-11-18',
  athlete_count: 11415,
  source: 'fallback',
};

const FIS_LIST_CACHE_TTL_MS = 5 * 60_000;
let cachedFisList: { value: ActiveFisListPayload; expiresAt: number } | null = null;

function ordinalSuffix(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function formatSeasonSpan(seasonCode: number): string {
  const start = seasonCode - 1;
  const endShort = String(seasonCode).slice(-2);
  return `${start}/${endShort}`;
}

async function loadActiveFisList(): Promise<ActiveFisListPayload> {
  const now = Date.now();
  if (cachedFisList && cachedFisList.expiresAt > now) {
    return cachedFisList.value;
  }

  if (!isDatabaseConfigured()) {
    return FALLBACK_FIS_LIST;
  }

  try {
    const [listRes, countRes] = await Promise.all([
      dbQuery<{
        list_id: number;
        season_code: number;
        list_number: number;
        valid_from: string | null;
        valid_to: string | null;
        synced_at: string | null;
      }>(
        `
        SELECT
          list_id,
          season_code,
          list_number,
          valid_from::text AS valid_from,
          valid_to::text AS valid_to,
          synced_at::text AS synced_at
        FROM fis_lists
        WHERE is_active = TRUE
        ORDER BY list_id DESC
        LIMIT 1
        `
      ),
      dbQuery<{ athlete_count: number }>(
        'SELECT COUNT(*)::int AS athlete_count FROM fis_athletes'
      ),
    ]);

    const row = listRes?.rows[0];
    if (!row) {
      return FALLBACK_FIS_LIST;
    }

    const athleteCount = Number(countRes?.rows[0]?.athlete_count ?? 0);
    const validFrom = (row.valid_from || FALLBACK_FIS_LIST.valid_from).slice(0, 10);
    const validTo = (row.valid_to || FALLBACK_FIS_LIST.valid_to).slice(0, 10);
    const calcDate = (row.synced_at || validFrom).slice(0, 10);
    const value: ActiveFisListPayload = {
      list_id: Number(row.list_id),
      season: Number(row.season_code),
      list_number: Number(row.list_number),
      list_name: `${ordinalSuffix(Number(row.list_number))} FIS Points List ${formatSeasonSpan(Number(row.season_code))}`,
      calculation_date: calcDate,
      valid_from: validFrom,
      valid_to: validTo,
      athlete_count: athleteCount > 0 ? athleteCount : FALLBACK_FIS_LIST.athlete_count,
      source: 'postgres',
    };

    cachedFisList = { value, expiresAt: now + FIS_LIST_CACHE_TTL_MS };
    return value;
  } catch {
    return FALLBACK_FIS_LIST;
  }
}

export async function GET() {
  const [feedsHealth, fisList] = await Promise.all([
    getUnifiedFeedsHealth(),
    loadActiveFisList(),
  ]);
  const redisConfigured = Boolean(getRedisCredentials());
  return NextResponse.json(
    {
      ok: true,
      status: 'ok',
      service: 'jbrunet-timing-hub',
      runtime: 'nextjs-typescript',
      legacy_python_retired: true,
      allowed_providers: Object.keys(FEED_PROVIDER_META),
      db_configured: isDatabaseConfigured(),
      redis_configured: redisConfigured,
      cache_mode: redisConfigured ? 'upstash-redis' : 'memory-l1',
      fis_list: fisList,
      ...feedsHealth,
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    }
  );
}
