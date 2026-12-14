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

export async function GET() {
  const result = await defaultLivePoller.execute<{
    ok: true;
    date: string;
    latest_date: string;
    source: 'postgres' | 'clock';
  }>({
    raceId: 'daily-races:latest-date',
    cacheKey: 'live:daily-races:latest-date',
    lockKey: 'lock:live:daily-races:latest-date',
    fetcher: async () => {
      let latestDate = getTodayIsoEastern();
      let source: 'postgres' | 'clock' = 'clock';

      if (isDatabaseConfigured()) {
        try {
          const res = await dbQuery<{ latest_date: string | null }>(
            'SELECT MAX(race_date)::text AS latest_date FROM daily_races'
          );
          const dbDate = res?.rows[0]?.latest_date;
          if (dbDate && /^\d{4}-\d{2}-\d{2}$/.test(dbDate)) {
            latestDate = dbDate;
            source = 'postgres';
          }
        } catch {
          // Fall back to clock date cleanly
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
