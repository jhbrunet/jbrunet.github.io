import { createHash, randomBytes } from 'node:crypto';
import { Ratelimit } from '@upstash/ratelimit';
import { NextResponse } from 'next/server';
import { getRedisClient, getRedisCredentials } from './redis';

export type RateLimitWindow = `${number} ${'ms' | 's' | 'm' | 'h' | 'd'}`;

export interface RateLimitConfig {
  prefix: string;
  limit: number;
  window: RateLimitWindow;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  backend: 'upstash' | 'memory';
}

const MAX_MEMORY_BUCKETS = 4096;
const memoryBuckets = new Map<string, number[]>();
const limiterCache = new Map<string, Ratelimit>();
let ephemeralSalt: string | null = null;

function getRateLimitSalt(): string {
  const configured =
    process.env.RATE_LIMIT_SALT?.trim() ||
    process.env.CRON_SECRET?.trim() ||
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (configured) {
    return configured;
  }
  if (!ephemeralSalt) {
    ephemeralSalt = randomBytes(16).toString('hex');
  }
  return ephemeralSalt;
}

function extractClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const firstHop = xff.split(',')[0]?.trim();
    if (firstHop) {
      return firstHop;
    }
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) {
    return realIp;
  }
  return 'anon';
}

function hashClientIdentifier(request: Request): string {
  const ip = extractClientIp(request);
  return createHash('sha256')
    .update(`${getRateLimitSalt()}:${ip}`)
    .digest('hex')
    .slice(0, 24);
}

function checkMemoryRateLimit(
  bucketKey: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = memoryBuckets.get(bucketKey) ?? [];

  while (timestamps.length > 0 && timestamps[0] <= cutoff) {
    timestamps.shift();
  }

  if (timestamps.length >= limit) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    memoryBuckets.set(bucketKey, timestamps);
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSeconds,
      backend: 'memory',
    };
  }

  timestamps.push(now);
  memoryBuckets.set(bucketKey, timestamps);

  if (memoryBuckets.size > MAX_MEMORY_BUCKETS) {
    for (const [k, list] of memoryBuckets.entries()) {
      if (list.length === 0 || list[list.length - 1] <= cutoff) {
        memoryBuckets.delete(k);
      }
    }
    if (memoryBuckets.size > MAX_MEMORY_BUCKETS) {
      const oldestKey = memoryBuckets.keys().next().value;
      if (oldestKey !== undefined) {
        memoryBuckets.delete(oldestKey);
      }
    }
  }

  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - timestamps.length),
    retryAfterSeconds: 1,
    backend: 'memory',
  };
}

function getUpstashLimiter(config: RateLimitConfig): Ratelimit | null {
  const creds = getRedisCredentials();
  const redis = getRedisClient();
  if (!creds || !redis) {
    return null;
  }

  const cacheKey = `${config.prefix}:${config.limit}:${config.window}:${creds.url}|${creds.token}`;
  const cached = limiterCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  if (limiterCache.size >= 32) {
    limiterCache.clear();
  }

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(config.limit, config.window),
    prefix: config.prefix,
    ephemeralCache: new Map<string, number>(),
    timeout: 2500,
    analytics: false,
  });

  limiterCache.set(cacheKey, limiter);
  return limiter;
}

export async function checkRateLimit(
  request: Request,
  config: RateLimitConfig
): Promise<RateLimitResult> {
  const identifier = hashClientIdentifier(request);
  const memoryKey = `${config.prefix}:${identifier}`;
  const limiter = getUpstashLimiter(config);

  if (!limiter) {
    return checkMemoryRateLimit(memoryKey, config.limit, config.windowMs);
  }

  try {
    const res = await limiter.limit(identifier);
    if (res.pending) {
      void res.pending.catch(() => undefined);
    }

    // Never fail open on Redis timeout; enforce in-memory sliding window
    if (res.reason === 'timeout') {
      return checkMemoryRateLimit(memoryKey, config.limit, config.windowMs);
    }

    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((res.reset - Date.now()) / 1000)
    );

    return {
      allowed: res.success,
      limit: res.limit,
      remaining: Math.max(0, res.remaining),
      retryAfterSeconds,
      backend: 'upstash',
    };
  } catch {
    return checkMemoryRateLimit(memoryKey, config.limit, config.windowMs);
  }
}

export function rateLimitExceededResponse(result: RateLimitResult): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      error: 'rate_limited',
      detail: 'Too many requests; please retry shortly.',
      retry_after_seconds: result.retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(result.retryAfterSeconds),
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': '0',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    }
  );
}
