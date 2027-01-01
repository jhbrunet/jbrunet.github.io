import { NextResponse } from 'next/server';
import { dispatchFeedRace, isSupportedFeedProvider } from '@/lib/feeds';
import {
  FeedNotFoundError,
  FeedUpstreamError,
  RaceNotCoveredError,
} from '@/lib/feeds/singleFlightLive';

export async function GET(
  request: Request,
  context: { params: Promise<{ provider: string; raceId: string[] }> }
) {
  const { provider, raceId } = await context.params;
  if (!isSupportedFeedProvider(provider)) {
    return NextResponse.json(
      { detail: `Unsupported feed provider: ${provider}` },
      { status: 404 }
    );
  }

  const joinedId = raceId.map((s) => s.trim()).filter(Boolean).join('/');
  if (!joinedId) {
    return NextResponse.json({ detail: 'Missing raceId parameter' }, { status: 400 });
  }

  const url = new URL(request.url);
  const seasonRaw = url.searchParams.get('season');
  const season = seasonRaw ? Number.parseInt(seasonRaw, 10) : 2027;
  const category = url.searchParams.get('category') || undefined;
  const bypassCache =
    url.searchParams.get('refresh') === '1' ||
    url.searchParams.get('refresh') === 'true';

  try {
    const dispatched = await dispatchFeedRace(provider, joinedId, {
      season: Number.isFinite(season) ? season : 2027,
      category,
      bypassCache,
    });

    if (!dispatched.ok) {
      return NextResponse.json(dispatched.body, {
        status: dispatched.status,
        headers: {
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      });
    }

    const sf = dispatched.result;
    return NextResponse.json(
      {
        ...sf.data,
        cache: {
          status: sf.cacheStatus,
          age_ms: sf.ageMs,
          stale: sf.stale,
          frozen: sf.frozen,
        },
      },
      {
        headers: {
          'X-Cache-Status': sf.cacheStatus,
          'Cache-Control': sf.frozen
            ? 'public, max-age=3600, s-maxage=86400'
            : 'public, s-maxage=25, stale-while-revalidate=300',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    );
  } catch (err) {
    if (err instanceof RaceNotCoveredError) {
      return NextResponse.json(
        { ok: false, error: 'race_not_covered', detail: err.message },
        {
          status: 404,
          headers: {
            'Cache-Control': 'no-store',
            'X-Robots-Tag': 'noindex, nofollow, noarchive',
          },
        }
      );
    }
    if (err instanceof FeedNotFoundError) {
      return NextResponse.json({ detail: err.message }, { status: 404 });
    }
    if (err instanceof FeedUpstreamError) {
      return NextResponse.json({ detail: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { detail: 'Unexpected error dispatching feed request' },
      { status: 500 }
    );
  }
}
