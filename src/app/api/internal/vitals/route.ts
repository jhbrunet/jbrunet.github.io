import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getRedisClient } from '@/lib/redis';
import {
  checkRateLimit,
  rateLimitExceededResponse,
  type RateLimitResult,
} from '@/lib/rateLimit';

const MAX_BODY_BYTES = 1024;
const RUM_TTL_SECONDS = 60 * 60 * 24 * 7;

export const WebVitalMetricSchema = z
  .object({
    name: z.enum(['CLS', 'FCP', 'INP', 'LCP', 'TTFB']),
    value: z.number().finite().min(0).max(120_000),
    rating: z.enum(['good', 'needs-improvement', 'poor']),
    path: z
      .string()
      .min(1)
      .max(120)
      .regex(/^\/[a-z0-9\-/]*$/i),
    navType: z
      .enum([
        'navigate',
        'reload',
        'back-forward',
        'back-forward-cache',
        'prerender',
        'restore',
      ])
      .optional(),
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

export async function POST(request: Request): Promise<NextResponse> {
  // Read request.headers outside try/catch for Cache Components compatibility
  const contentLengthHeader = request.headers.get('content-length');
  const rate = await checkRateLimit(request, {
    prefix: 'jbrunet:rl:vitals:post',
    limit: 60,
    window: '60 s',
    windowMs: 60_000,
  });

  if (!rate.allowed) {
    return rateLimitExceededResponse(rate);
  }

  const headers = buildHeaders(rate);

  if (contentLengthHeader !== null) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, error: 'payload_too_large' },
        { status: 413, headers }
      );
    }
  }

  let rawBody = '';
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'invalid_json' },
      { status: 400, headers }
    );
  }

  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, error: 'payload_too_large' },
      { status: 413, headers }
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { ok: false, error: 'invalid_json' },
      { status: 400, headers }
    );
  }

  const validation = WebVitalMetricSchema.safeParse(parsedJson);
  if (!validation.success) {
    return NextResponse.json(
      {
        ok: false,
        error: 'validation_error',
        detail: validation.error.issues.map((i) => i.code).slice(0, 4),
      },
      { status: 400, headers }
    );
  }

  const { name, value, rating, path } = validation.data;
  const redis = getRedisClient();
  if (redis) {
    try {
      const day = new Date().toISOString().slice(0, 10);
      const bucketKey = `rum:cwv:${day}:${path}`;
      const roundedMs =
        name === 'CLS' ? Math.round(value * 1000) : Math.round(value);
      await redis.hincrby(bucketKey, `${name}:${rating}`, 1);
      await redis.hincrby(bucketKey, `${name}:sum`, roundedMs);
      await redis.expire(bucketKey, RUM_TTL_SECONDS);
    } catch {
      // Telemetry is best-effort; never fail RUM beacons
    }
  }

  return new NextResponse(null, { status: 204, headers });
}
