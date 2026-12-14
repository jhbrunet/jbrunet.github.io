import { NextRequest, NextResponse } from 'next/server';
import {
  checkRateLimit,
  rateLimitExceededResponse,
  type RateLimitResult,
} from '@/lib/rateLimit';
import { isDatabaseConfigured } from '@/lib/server/db';
import { getFrozenRacePayload } from '@/lib/server/raceFreeze';

const RACE_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;

function buildNoStoreHeaders(rate: RateLimitResult): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-RateLimit-Limit': String(rate.limit),
    'X-RateLimit-Remaining': String(rate.remaining),
  };
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ raceId: string }> }
): Promise<NextResponse> {
  // Read request headers outside try/catch for Cache Components compatibility
  const rate = await checkRateLimit(request, {
    prefix: 'jbrunet:rl:frozen:get',
    limit: 60,
    window: '60 s',
    windowMs: 60_000,
  });

  if (!rate.allowed) {
    return rateLimitExceededResponse(rate);
  }

  const noStoreHeaders = buildNoStoreHeaders(rate);
  const { raceId } = await context.params;
  const cleanId = (raceId || '').trim();

  if (!RACE_ID_RE.test(cleanId)) {
    return NextResponse.json(
      {
        ok: false,
        error: 'invalid_race_id',
        detail: 'Invalid canonical raceId parameter.',
      },
      { status: 400, headers: noStoreHeaders }
    );
  }

  try {
    const snapshot = await getFrozenRacePayload(cleanId);
    if (!snapshot) {
      if (!isDatabaseConfigured()) {
        return NextResponse.json(
          {
            ok: false,
            error: 'database_not_configured',
            detail: 'DATABASE_URL is not configured.',
          },
          { status: 503, headers: noStoreHeaders }
        );
      }

      return NextResponse.json(
        {
          ok: false,
          error: 'not_frozen',
          detail: `No official_frozen snapshot exists for '${cleanId}'.`,
        },
        { status: 404, headers: noStoreHeaders }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        race_id: snapshot.raceId,
        freeze_state: snapshot.freezeState,
        frozen_at: snapshot.frozenAt,
        fis_results_url: snapshot.fisResultsUrl,
        payload: snapshot.payload,
        cache: snapshot.source,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
          'X-RateLimit-Limit': String(rate.limit),
          'X-RateLimit-Remaining': String(rate.remaining),
        },
      }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: 'database_unavailable',
        detail: 'Unable to query frozen race snapshot right now.',
      },
      { status: 503, headers: noStoreHeaders }
    );
  }
}
