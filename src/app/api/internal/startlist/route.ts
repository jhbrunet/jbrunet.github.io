import { NextRequest, NextResponse } from 'next/server';
import {
  checkRateLimit,
  rateLimitExceededResponse,
  type RateLimitResult,
} from '@/lib/rateLimit';
import { isDatabaseConfigured } from '@/lib/server/db';
import {
  getCommunityStartList,
  MAX_STARTLIST_PAYLOAD_BYTES,
  StartListPostBodySchema,
  submitCommunityStartList,
} from '@/lib/server/startlist';

function buildHeaders(rate: RateLimitResult): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-RateLimit-Limit': String(rate.limit),
    'X-RateLimit-Remaining': String(rate.remaining),
  };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // Read request.headers outside try/catch for Cache Components compatibility
  const contentLengthHeader = request.headers.get('content-length');
  const rate = await checkRateLimit(request, {
    prefix: 'jbrunet:rl:startlist:post',
    limit: 5,
    window: '10 m',
    windowMs: 600_000,
  });

  if (!rate.allowed) {
    return rateLimitExceededResponse(rate);
  }

  const headers = buildHeaders(rate);

  if (contentLengthHeader) {
    const declaredLen = Number(contentLengthHeader);
    if (Number.isFinite(declaredLen) && declaredLen > MAX_STARTLIST_PAYLOAD_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          error: 'payload_too_large',
          detail: 'Start-list payload must be under 8 KB.',
        },
        { status: 413, headers }
      );
    }
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: 'invalid_json',
        detail: 'Unable to read request body.',
      },
      { status: 400, headers }
    );
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_STARTLIST_PAYLOAD_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        error: 'payload_too_large',
        detail: 'Start-list payload must be under 8 KB.',
      },
      { status: 413, headers }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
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

  const parsed = StartListPostBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: 'validation_error',
        detail:
          'Expected strict { raceId, codex, sourceKind, entries: [{ b, f }] } payload.',
      },
      { status: 400, headers }
    );
  }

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

  try {
    const outcome = await submitCommunityStartList(parsed.data);
    if (outcome.ok) {
      return NextResponse.json(
        {
          ok: true,
          persisted: outcome.persisted,
          startlist: outcome.startlist,
        },
        { status: outcome.status, headers }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error: outcome.error,
        detail: outcome.detail,
        persisted: outcome.persisted,
        preserved_existing: outcome.preserved_existing,
        verified_fis_pct: outcome.verified_fis_pct,
        matched_count: outcome.matched_count,
        starter_count: outcome.starter_count,
        startlist: outcome.startlist,
        feed_links: outcome.feed_links,
        freeze_state: outcome.freeze_state,
      },
      { status: outcome.status, headers }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: 'database_unavailable',
        detail: 'Unable to persist community start list right now.',
      },
      { status: 503, headers }
    );
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  // Read request headers & searchParams outside try/catch for Cache Components compatibility
  const rate = await checkRateLimit(request, {
    prefix: 'jbrunet:rl:startlist:get',
    limit: 60,
    window: '60 s',
    windowMs: 60_000,
  });
  const raceId = (request.nextUrl.searchParams.get('raceId') ?? '').trim();

  if (!rate.allowed) {
    return rateLimitExceededResponse(rate);
  }

  const headers = buildHeaders(rate);

  if (raceId.length < 3 || raceId.length > 64) {
    return NextResponse.json(
      {
        ok: false,
        error: 'invalid_race_id',
        detail: "Query parameter 'raceId' must be between 3 and 64 characters.",
      },
      { status: 400, headers }
    );
  }

  try {
    const result = await getCommunityStartList(raceId);
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error,
          detail: result.detail,
        },
        { status: result.status, headers }
      );
    }

    return NextResponse.json(result, { status: 200, headers });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: 'database_unavailable',
        detail: 'Unable to load community start list right now.',
      },
      { status: 503, headers }
    );
  }
}
