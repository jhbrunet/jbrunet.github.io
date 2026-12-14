import { randomUUID } from 'node:crypto';
import { getRedisClient } from '@/lib/redis';

export interface CronLockHandle {
  key: string;
  token: string;
  backend: 'upstash' | 'memory';
  release: () => Promise<void>;
}

const RELEASE_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
else
  return 0
end
`.trim();

const memoryLocks = new Map<string, { token: string; expiresAt: number }>();

function acquireMemoryLock(
  key: string,
  token: string,
  ttlMs: number
): CronLockHandle | null {
  const now = Date.now();
  const existing = memoryLocks.get(key);
  if (existing && existing.expiresAt > now) {
    return null;
  }

  memoryLocks.set(key, {
    token,
    expiresAt: now + ttlMs,
  });

  return {
    key,
    token,
    backend: 'memory',
    release: async () => {
      const current = memoryLocks.get(key);
      if (current && current.token === token) {
        memoryLocks.delete(key);
      }
    },
  };
}

export async function acquireCronLock(
  jobName: string,
  ttlSeconds = 300
): Promise<CronLockHandle | null> {
  const key = `lock:cron:${jobName}`;
  const token = randomUUID();
  const safeTtlMs = Math.max(10_000, Math.trunc(ttlSeconds) * 1000);

  const redis = getRedisClient();
  if (redis) {
    try {
      const acquired = await redis.set(key, token, { nx: true, px: safeTtlMs });
      if (acquired !== 'OK') {
        return null;
      }
      return {
        key,
        token,
        backend: 'upstash',
        release: async () => {
          try {
            await redis.eval(RELEASE_LOCK_LUA, [key], [token]);
          } catch {
            // Lock expires cleanly via TTL if release fails transiently
          }
        },
      };
    } catch {
      // Fall back to process-local lock if Redis is temporarily unreachable
    }
  }

  return acquireMemoryLock(key, token, safeTtlMs);
}
