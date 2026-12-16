import { NextResponse } from 'next/server';
import { defaultLivePoller } from '@/lib/feeds/singleFlightLive';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';

function getTodayIsoEastern(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export async function GET(request?: Request) {
  const todayIso = getTodayIsoEastern();
  const rawBefore = request?.url
    ? new URL(request.url, 'http://localhost').searchParams.get('before')?.trim() ?? ''
    : '';

  if (rawBefore && !isValidIsoCalendarDate(rawBefore)) {
    return NextResponse.json(
      { ok: false, error: 'invalid_date', detail: 'before must be YYYY-MM-DD' },
      {
        status: 400,
        headers: {
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    );
  }

  const beforeDate = rawBefore || null;
  const cacheSuffix = `${todayIso}:${beforeDate ?? 'latest'}`;

  const result = await defaultLivePoller.execute<{
    ok: true;
    date: string;
    latest_date: string;
    source: 'postgres' | 'clock';
  }>({
    raceId: `daily-races:latest-date:${cacheSuffix}`,
    cacheKey: `live:daily-races:latest-date:${cacheSuffix}`,
    lockKey: `lock:live:daily-races:latest-date:${cacheSuffix}`,
    fetcher: async () => {
      let latestDate =
        beforeDate && beforeDate < todayIso ? beforeDate : todayIso;
      let source: 'postgres' | 'clock' = 'clock';

      if (isDatabaseConfigured()) {
        try {
          const res = beforeDate
            ? await dbQuery<{ latest_date: string | null }>(
                `
                SELECT MAX(race_date)::text AS latest_date
                FROM daily_races
                WHERE race_date <= $1::date
                  AND race_date < $2::date
                `,
                [todayIso, beforeDate]
              )
            : await dbQuery<{ latest_date: string | null }>(
                `
                SELECT MAX(race_date)::text AS latest_date
                FROM daily_races
                WHERE race_date <= $1::date
                `,
                [todayIso]
              );
          const dbDate = res?.rows[0]?.latest_date;
          if (
            dbDate &&
            /^\d{4}-\d{2}-\d{2}$/.test(dbDate) &&
            dbDate <= todayIso &&
            (!beforeDate || dbDate < beforeDate)
          ) {
            latestDate = dbDate;
            source = 'postgres';
          }
        } catch {
          // Fall back cleanly
        }
      }

      return { ok: true, date: latestDate, latest_date: latestDate, source };
    },
  });

  return NextResponse.json(result.data, {
    headers: {
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
      'X-Cache-Status': result.cacheStatus,
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    },
  });
}
