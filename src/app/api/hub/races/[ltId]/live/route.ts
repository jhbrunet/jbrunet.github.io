import { NextResponse } from 'next/server';
import { fetchAlpineCanadaLiveRace } from '@/lib/feeds/adapters/alpineCanadaLive';
import { fetchLiveTimingRace } from '@/lib/feeds/adapters/liveTimingCom';
import {
  FeedNotFoundError,
  FeedUpstreamError,
  RaceNotCoveredError,
} from '@/lib/feeds/singleFlightLive';

export async function GET(
  request: Request,
  context: { params: Promise<{ ltId: string }> }
) {
  const { ltId } = await context.params;
  const url = new URL(request.url);
  const seasonRaw = url.searchParams.get('season');
  const season = seasonRaw ? Number.parseInt(seasonRaw, 10) : 2027;
  const category = url.searchParams.get('category') || undefined;
  const providerParam = url.searchParams.get('provider');
  const sourceTypeParam = (url.searchParams.get('source_type') || '').trim().toUpperCase();
  const bypassCache =
    url.searchParams.get('refresh') === '1' ||
    url.searchParams.get('refresh') === 'true';

  if (sourceTypeParam === 'C2' || sourceTypeParam === 'N') {
    return NextResponse.json(
      {
        ok: false,
        error: 'race_not_covered',
        detail: `Live-timing race ${ltId} is neither a FIS race nor a CJP`,
      },
      {
        status: 404,
        headers: {
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    );
  }

  try {
    const sf =
      providerParam === 'alpinecanadalive'
        ? await fetchAlpineCanadaLiveRace(ltId, {
            season: Number.isFinite(season) ? season : 2027,
            category,
            bypassCache,
          })
        : await fetchLiveTimingRace(ltId, {
            season: Number.isFinite(season) ? season : 2027,
            category,
            sourceType: sourceTypeParam || undefined,
            bypassCache,
          });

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
      { detail: 'Unexpected error loading live timing race' },
      { status: 500 }
    );
  }
}
