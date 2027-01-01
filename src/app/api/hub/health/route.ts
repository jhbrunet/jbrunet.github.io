import { NextResponse } from 'next/server';
import { getUnifiedFeedsHealth } from '@/lib/feeds';
import { FEED_PROVIDER_META } from '@/lib/feeds/killSwitches';
import { getRedisCredentials } from '@/lib/redis';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';
import { downloadCurrentFisList } from '@/lib/server/fisPointsParser';

interface ActiveFisListPayload {
  list_id: number;
  season: number;
  list_number: number;
  list_name: string;
  calculation_date: string;
  valid_from: string;
  valid_to: string;
  athlete_count: number;
  source: 'postgres' | 'fis-ski' | 'fallback';
}

const FALLBACK_FIS_LIST: ActiveFisListPayload = {
  list_id: 478,
  season: 2027,
  list_number: 26,
  list_name: '26th FIS Points List 2026/27',
  calculation_date: '2026-12-24',
  valid_from: '2026-12-24',
  valid_to: '2026-12-30',
  athlete_count: 11415,
  source: 'fallback',
};

const FIS_LIST_CACHE_TTL_MS = 6 * 60 * 60_000;
const FIS_LIST_EXPIRED_RETRY_MS = 15 * 60_000;
let cachedFisList: { value: ActiveFisListPayload; expiresAt: number } | null = null;
let lastGoodFisList: ActiveFisListPayload | null = null;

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

function getTodayIsoUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function computeCacheTtlMs(validTo: string, now: number): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validTo)) {
    return 60 * 60_000;
  }
  const expiryMs = Date.parse(`${validTo}T23:59:59Z`);
  if (!Number.isFinite(expiryMs)) {
    return 60 * 60_000;
  }
  const remaining = expiryMs - now;
  return remaining > 0 ? Math.min(FIS_LIST_CACHE_TTL_MS, remaining) : FIS_LIST_EXPIRED_RETRY_MS;
}

async function resolveFromFisLive(now: number): Promise<ActiveFisListPayload | null> {
  try {
    const { parsed } = await downloadCurrentFisList({ timeoutMs: 8_000 });
    const meta = parsed.list;
    const value: ActiveFisListPayload = {
      list_id: meta.list_id,
      season: meta.season_code,
      list_number: meta.list_number,
      list_name: `${ordinalSuffix(meta.list_number)} FIS Points List ${formatSeasonSpan(meta.season_code)}`,
      calculation_date: meta.valid_from,
      valid_from: meta.valid_from,
      valid_to: meta.valid_to,
      athlete_count:
        parsed.athletes.length > 0 ? parsed.athletes.length : FALLBACK_FIS_LIST.athlete_count,
      source: 'fis-ski',
    };
    lastGoodFisList = value;
    cachedFisList = { value, expiresAt: now + computeCacheTtlMs(value.valid_to, now) };
    return value;
  } catch {
    return null;
  }
}

async function loadActiveFisList(): Promise<ActiveFisListPayload> {
  const now = Date.now();
  const todayIso = getTodayIsoUtc();
  if (cachedFisList && cachedFisList.expiresAt > now) {
    return cachedFisList.value;
  }

  let dbCandidate: ActiveFisListPayload | null = null;
  if (isDatabaseConfigured()) {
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
      if (row) {
        const athleteCount = Number(countRes?.rows[0]?.athlete_count ?? 0);
        const validFrom = (row.valid_from || FALLBACK_FIS_LIST.valid_from).slice(0, 10);
        const validTo = (row.valid_to || FALLBACK_FIS_LIST.valid_to).slice(0, 10);
        const calcDate = (row.synced_at || validFrom).slice(0, 10);
        dbCandidate = {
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
        lastGoodFisList = dbCandidate;
        // If Postgres holds a non-expired list, serve it immediately
        if (dbCandidate.valid_to >= todayIso) {
          cachedFisList = {
            value: dbCandidate,
            expiresAt: now + Math.min(5 * 60_000, computeCacheTtlMs(dbCandidate.valid_to, now)),
          };
          return dbCandidate;
        }
      }
    } catch {
      // Fall through to live FIS list discovery
    }
  }

  // An expired list is only a fallback: look for the current list on fis-ski.com first
  const liveList = await resolveFromFisLive(now);
  if (liveList) {
    return liveList;
  }

  const fallback = dbCandidate ?? lastGoodFisList ?? FALLBACK_FIS_LIST;
  cachedFisList = { value: fallback, expiresAt: now + 60_000 };
  return fallback;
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
