import { getRedisClient } from '@/lib/redis';

export interface AthleteLookupItem {
  fis_code: string;
  full_name: string;
  gender: 'M' | 'W';
  nation: string;
  sl_pts: number | null;
  sl_rank: number | null;
  gs_pts: number | null;
  gs_rank: number | null;
  sg_pts: number | null;
  sg_rank: number | null;
  dh_pts: number | null;
  dh_rank: number | null;
  ac_pts: number | null;
  ac_rank: number | null;
}

export type AthleteLookupNamespace = 'internal' | 'hub';

export interface AthleteLookupCacheRead {
  version: string;
  hit: AthleteLookupItem[] | null;
  source: 'memory' | 'redis' | 'none';
}

const CACHE_VER_KEY = 'fis:athletes:ver';
const REDIS_TTL_SECONDS = 21_600;
const LOCAL_TTL_MS = 60_000;
const MAX_LOCAL_ENTRIES = 512;

function getCacheKeyPrefix(namespace: AthleteLookupNamespace): string {
  return `fis:athletes:${namespace}:q`;
}

function getLocalCacheKey(
  namespace: AthleteLookupNamespace,
  cacheKeySuffix: string
): string {
  return `${namespace}:${cacheKeySuffix}`;
}

const READ_VERSIONED_CACHE_LUA = `
local ver = redis.call('GET', KEYS[1]) or '0'
local val = redis.call('GET', ARGV[1] .. ':' .. ver .. ':' .. ARGV[2])
return { ver, val }
`.trim();

const localCache = new Map<
  string,
  { expiresAt: number; version: string; items: AthleteLookupItem[] }
>();

let localVersion = '0';

function setLocalCacheEntry(
  localKey: string,
  version: string,
  items: AthleteLookupItem[]
): void {
  if (localCache.size >= MAX_LOCAL_ENTRIES) {
    const oldestKey = localCache.keys().next().value;
    if (oldestKey !== undefined) {
      localCache.delete(oldestKey);
    }
  }
  localCache.set(localKey, {
    expiresAt: Date.now() + LOCAL_TTL_MS,
    version,
    items,
  });
}

export async function getCachedAthleteLookup(
  cacheKeySuffix: string,
  namespace: AthleteLookupNamespace = 'hub'
): Promise<AthleteLookupCacheRead> {
  const localKey = getLocalCacheKey(namespace, cacheKeySuffix);
  const localEntry = localCache.get(localKey);
  if (localEntry) {
    if (localEntry.expiresAt > Date.now() && localEntry.version === localVersion) {
      return {
        version: localEntry.version,
        hit: localEntry.items,
        source: 'memory',
      };
    }
    localCache.delete(localKey);
  }

  const redis = getRedisClient();
  if (!redis) {
    return { version: localVersion, hit: null, source: 'none' };
  }

  try {
    const prefix = getCacheKeyPrefix(namespace);
    const rawResult = await redis.eval(
      READ_VERSIONED_CACHE_LUA,
      [CACHE_VER_KEY],
      [prefix, cacheKeySuffix]
    );

    if (Array.isArray(rawResult) && rawResult.length >= 2) {
      const version =
        typeof rawResult[0] === 'string' || typeof rawResult[0] === 'number'
          ? String(rawResult[0])
          : '0';
      if (version !== localVersion) {
        localCache.clear();
        localVersion = version;
      }

      const rawPayload = rawResult[1];
      let parsed: unknown = null;
      if (Array.isArray(rawPayload)) {
        parsed = rawPayload;
      } else if (typeof rawPayload === 'string' && rawPayload.length > 0) {
        parsed = JSON.parse(rawPayload) as unknown;
      }
      if (Array.isArray(parsed)) {
        const items = parsed as AthleteLookupItem[];
        setLocalCacheEntry(localKey, version, items);
        return { version, hit: items, source: 'redis' };
      }

      return { version, hit: null, source: 'none' };
    }
  } catch {
    // Degrade gracefully to Postgres if Upstash read fails
  }

  return { version: localVersion, hit: null, source: 'none' };
}

export async function setCachedAthleteLookup(
  version: string,
  cacheKeySuffix: string,
  athletes: AthleteLookupItem[],
  namespace: AthleteLookupNamespace = 'hub'
): Promise<void> {
  if (version !== localVersion) {
    localCache.clear();
    localVersion = version;
  }
  const localKey = getLocalCacheKey(namespace, cacheKeySuffix);
  setLocalCacheEntry(localKey, version, athletes);

  const redis = getRedisClient();
  if (!redis) {
    return;
  }

  try {
    await redis.set(
      `${getCacheKeyPrefix(namespace)}:${version}:${cacheKeySuffix}`,
      JSON.stringify(athletes),
      { ex: REDIS_TTL_SECONDS }
    );
  } catch {
    // Non-fatal cache write error
  }
}

export async function invalidateAthleteLookupCache(): Promise<string> {
  localCache.clear();

  const redis = getRedisClient();
  if (redis) {
    try {
      const nextVer = await redis.incr(CACHE_VER_KEY);
      localVersion = String(nextVer);
      return localVersion;
    } catch {
      // Fall back to local version bump
    }
  }

  localVersion = String(Date.now());
  return localVersion;
}
