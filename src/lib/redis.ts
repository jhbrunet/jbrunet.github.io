import { Redis } from '@upstash/redis';

export interface RedisCredentials {
  url: string;
  token: string;
}

const REQUEST_TIMEOUT_MS = 2500;
const clientCache = new Map<string, Redis>();

export function getRedisCredentials(): RedisCredentials | null {
  const rawUrl = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const rawToken = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ''
  ).trim();

  if (!rawUrl || !rawToken) {
    return null;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
  } catch {
    return null;
  }

  return { url: rawUrl, token: rawToken };
}

export function getRedisClient(): Redis | null {
  const creds = getRedisCredentials();
  if (!creds) {
    return null;
  }

  const cacheKey = `${creds.url}|${creds.token}`;
  const existing = clientCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  if (clientCache.size >= 4) {
    clientCache.clear();
  }

  const client = new Redis({
    url: creds.url,
    token: creds.token,
    retry: {
      retries: 1,
      backoff: (retryCount) => Math.min(200, retryCount * 100),
    },
    signal: () => AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  clientCache.set(cacheKey, client);
  return client;
}
