import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  checkRateLimit,
  rateLimitExceededResponse,
  type RateLimitResult,
} from '@/lib/rateLimit';
import { isDatabaseConfigured } from '@/lib/server/db';
import { linkCoachAssistedUrl } from '@/lib/server/raceLinker';

const RaceLinkRequestSchema = z
  .object({
    raceId: z.string().trim().min(3).max(64),
    url: z.string().trim().url().max(512),
  })
  .strict();

function buildHeaders(rate: RateLimitResult): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-RateLimit-Limit': String(rate.limit),
    'X-RateLimit-Remaining': String(rate.remaining),
  };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // Read request headers outside try/catch for Cache Components compatibility
  const rate = await checkRateLimit(request, {
    prefix: 'jbrunet:rl:racelink:post',
    limit: 10,
    window: '10 m',
    windowMs: 600_000,
  });

  if (!rate.allowed) {
    return rateLimitExceededResponse(rate);
  }

  const headers = buildHeaders(rate);

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: 'database_not_configured',
        detail: 'DATABASE_URL is not configured.',
      },
      { status: 503, headers }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: 'invalid_json',
        detail: 'Request body must be valid JSON.',
      },
      { status: 400, headers }
    );
  }

  const parsed = RaceLinkRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: 'validation_error',
        detail: 'Expected strict { raceId, url } payload.',
      },
      { status: 400, headers }
    );
  }

  try {
    const result = await linkCoachAssistedUrl(parsed.data.raceId, parsed.data.url);
    if (!result.ok) {
      const status =
        result.error === 'race_not_found'
          ? 404
          : result.error === 'database_not_configured'
          ? 503
          : 400;
      return NextResponse.json(
        {
          ok: false,
          error: result.error,
          detail: result.detail,
        },
        { status, headers }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        link: result.link,
        preserved_higher_tier: result.preservedHigherTier,
      },
      { status: 200, headers }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: 'database_unavailable',
        detail: 'Unable to link timing feed right now.',
      },
      { status: 503, headers }
    );
  }
}
