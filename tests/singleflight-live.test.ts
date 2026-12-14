import { describe, expect, it } from 'vitest';
import {
  FeedNotFoundError,
  FeedUpstreamError,
  LiveSingleFlightPoller,
  RELEASE_LOCK_LUA,
  type SingleFlightRedisLike,
} from '@/lib/feeds/singleFlightLive';

interface StoredRedisEntry {
  value: string;
  expiresAt: number | null;
}

class MockUpstashRedis implements SingleFlightRedisLike {
  readonly store = new Map<string, StoredRedisEntry>();
  setCalls: Array<{ key: string; nx?: boolean; px?: number }> = [];
  evalCalls: Array<{ keys: string[]; args: string[]; result: number }> = [];
  private nowFn: () => number;

  constructor(nowFn: () => number = () => Date.now()) {
    this.nowFn = nowFn;
  }

  private pruneIfExpired(key: string): StoredRedisEntry | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && this.nowFn() >= entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry;
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    const entry = this.pruneIfExpired(key);
    if (!entry) return null;
    return entry.value as unknown as T;
  }

  async set(
    key: string,
    value: unknown,
    opts?: { nx?: boolean; px?: number; ex?: number }
  ): Promise<unknown> {
    this.setCalls.push({ key, nx: opts?.nx, px: opts?.px });
    const existing = this.pruneIfExpired(key);
    if (opts?.nx && existing !== null) {
      return null;
    }
    const ttlMs =
      typeof opts?.px === 'number'
        ? opts.px
        : typeof opts?.ex === 'number'
        ? opts.ex * 1000
        : null;
    const strVal = typeof value === 'string' ? value : JSON.stringify(value);
    this.store.set(key, {
      value: strVal,
      expiresAt: ttlMs !== null ? this.nowFn() + ttlMs : null,
    });
    return 'OK';
  }

  async eval(script: string, keys: string[], args: string[]): Promise<unknown> {
    if (!script.includes('redis.call("get", KEYS[1]) == ARGV[1]')) {
      throw new Error('Unexpected Lua script');
    }
    const lockKey = keys[0];
    const token = args[0];
    const existing = this.pruneIfExpired(lockKey);
    let result = 0;
    if (existing && existing.value === token) {
      this.store.delete(lockKey);
      result = 1;
    }
    this.evalCalls.push({ keys, args, result });
    return result;
  }
}

describe('Two-Layer Single-Flight Coalescing (Layer 1 Map + Layer 2 Redis Lock)', () => {
  it('coalesces 100 concurrent in-process requests into exactly 1 upstream fetch', async () => {
    let now = 1_700_000_000_000;
    const redis = new MockUpstashRedis(() => now);
    const poller = new LiveSingleFlightPoller({
      redis,
      nowFn: () => now,
      jitterFn: () => 0.5,
    });

    let upstreamCalls = 0;
    const fetcher = async () => {
      upstreamCalls += 1;
      await new Promise((r) => setTimeout(r, 25));
      return { race: '309223', penalty: 24.25, seq: upstreamCalls };
    };

    const burst = Array.from({ length: 100 }, () =>
      poller.execute({
        raceId: '309223',
        lockKey: 'lock:live:309223',
        cacheKey: 'live:race:309223',
        fetcher,
      })
    );

    const results = await Promise.all(burst);
    expect(upstreamCalls).toBe(1);
    expect(results).toHaveLength(100);
    for (const r of results) {
      expect(r.data.race).toBe('309223');
      expect(r.data.seq).toBe(1);
    }
    expect(results[0].cacheStatus).toBe('MISS_FETCHED');
    const coalescedCount = results.filter((r) => r.cacheStatus === 'HIT_COALESCED').length;
    expect(coalescedCount).toBe(0); // Layer 1 awaits the shared promise directly

    const stats = poller.getStats();
    expect(stats.upstreamFetches).toBe(1);
    expect(stats.hitsCoalesced).toBe(99);
    expect(stats.inFlightSize).toBe(0);
    expect(redis.store.get('lock:live:309223')).toBeUndefined();
  });

  it('coalesces 100 concurrent requests across 10 isolates sharing Redis NX PX 15000 lock into 1 upstream fetch', async () => {
    let now = 1_700_000_000_000;
    const sharedRedis = new MockUpstashRedis(() => now);

    // 10 independent serverless isolates with isolated Layer 1 Maps, sharing Upstash Redis
    const isolates = Array.from({ length: 10 }, () =>
      new LiveSingleFlightPoller({
        redis: sharedRedis,
        nowFn: () => now,
        jitterFn: () => 0.25,
        waitPollIntervalMs: 10,
        waitTimeoutMs: 2_000,
      })
    );

    let upstreamCalls = 0;
    const fetcher = async () => {
      upstreamCalls += 1;
      await new Promise((r) => setTimeout(r, 35));
      return { race: '132230', penalty: 23.0, seq: upstreamCalls };
    };

    // Fire 10 concurrent calls per isolate = 100 concurrent callers total
    const allCalls = isolates.flatMap((poller) =>
      Array.from({ length: 10 }, () =>
        poller.execute({
          raceId: '132230',
          lockKey: 'lock:live:132230',
          cacheKey: 'live:race:132230',
          fetcher,
        })
      )
    );

    const results = await Promise.all(allCalls);
    expect(upstreamCalls).toBe(1);
    expect(results).toHaveLength(100);
    for (const r of results) {
      expect(r.data).toEqual({ race: '132230', penalty: 23.0, seq: 1 });
    }

    // Verify Redis SET NX PX 15000 lock contract & atomic Lua release
    const nxLockCalls = sharedRedis.setCalls.filter(
      (c) => c.key === 'lock:live:132230' && c.nx === true && c.px === 15000
    );
    expect(nxLockCalls.length).toBeGreaterThanOrEqual(1);
    expect(sharedRedis.evalCalls.some((e) => e.result === 1)).toBe(true);
    expect(sharedRedis.store.get('lock:live:132230')).toBeUndefined();
  });

  it('enforces atomic Lua token-checking release (never deletes another worker lock token)', async () => {
    const redis = new MockUpstashRedis();
    await redis.set('lock:live:race-lock-guard', 'token-owner-a', { nx: true, px: 15000 });

    const wrongRelease = await redis.eval(
      RELEASE_LOCK_LUA,
      ['lock:live:race-lock-guard'],
      ['token-rogue-b']
    );
    expect(wrongRelease).toBe(0);
    expect(await redis.get('lock:live:race-lock-guard')).toBe('token-owner-a');

    const ownerRelease = await redis.eval(
      RELEASE_LOCK_LUA,
      ['lock:live:race-lock-guard'],
      ['token-owner-a']
    );
    expect(ownerRelease).toBe(1);
    expect(await redis.get('lock:live:race-lock-guard')).toBeNull();
  });

  it('applies 25s soft TTL with 0-3s jitter and SWR while lock is held', async () => {
    let now = 1_700_000_000_000;
    const redis = new MockUpstashRedis(() => now);
    const poller = new LiveSingleFlightPoller({
      redis,
      softTtlMs: 25_000,
      jitterMaxMs: 3_000,
      hardStaleTtlMs: 300_000,
      nowFn: () => now,
      jitterFn: () => 0.5, // +1500ms => soft expires at 26,500ms
    });

    let calls = 0;
    const run = () =>
      poller.execute({
        raceId: '300126',
        cacheKey: 'live:race:300126',
        lockKey: 'lock:live:300126',
        fetcher: async () => {
          calls += 1;
          return { seq: calls };
        },
      });

    const first = await run();
    expect(first.cacheStatus).toBe('MISS_FETCHED');
    expect(first.softExpiresAt - first.fetchedAt).toBe(26_500);
    expect(first.hardExpiresAt - first.fetchedAt).toBe(300_000);

    // At +26,000ms (still inside 25s + 1.5s jitter window): fresh hit, 0 fetches
    now += 26_000;
    const hitWithinJitter = await run();
    expect(hitWithinJitter.cacheStatus).toBe('HIT_FRESH');
    expect(hitWithinJitter.stale).toBe(false);
    expect(calls).toBe(1);

    // At +27,000ms (soft expired), if another worker holds the Redis lock -> immediate HIT_STALE_SWR
    now += 1_000;
    await redis.set('lock:live:300126', 'external-worker', { nx: true, px: 15000 });
    const swrHit = await run();
    expect(swrHit.cacheStatus).toBe('HIT_STALE_SWR');
    expect(swrHit.stale).toBe(true);
    expect(swrHit.data.seq).toBe(1);
    expect(calls).toBe(1);
  });

  it('serves stale-if-error up to 300s hard TTL, then rejects after 300s expiry', async () => {
    let now = 1_700_000_000_000;
    const redis = new MockUpstashRedis(() => now);
    const poller = new LiveSingleFlightPoller({
      redis,
      softTtlMs: 25_000,
      jitterMaxMs: 0,
      hardStaleTtlMs: 300_000,
      nowFn: () => now,
      jitterFn: () => 0,
    });

    let shouldFail = false;
    const fetcher = async () => {
      if (shouldFail) {
        throw new FeedUpstreamError('Upstream 502 Bad Gateway', 502);
      }
      return { value: 'cached-ok' };
    };

    const initial = await poller.execute({
      raceId: '309519',
      fetcher,
    });
    expect(initial.cacheStatus).toBe('MISS_FETCHED');

    // Soft-stale at 120s (< 300s hard TTL) while upstream fails => STALE_IF_ERROR
    now += 120_000;
    shouldFail = true;
    const fallback = await poller.execute({
      raceId: '309519',
      fetcher,
    });
    expect(fallback.cacheStatus).toBe('STALE_IF_ERROR');
    expect(fallback.stale).toBe(true);
    expect(fallback.data.value).toBe('cached-ok');

    // Beyond 300s hard TTL => Redis key expired + throws FeedUpstreamError
    now += 200_000;
    poller.clearLocalState();
    await expect(
      poller.execute({ raceId: '309519', fetcher })
    ).rejects.toThrow(FeedUpstreamError);
  });

  it('short-circuits official_frozen races with zero upstream fetches and zero Redis locks', async () => {
    const redis = new MockUpstashRedis();
    const poller = new LiveSingleFlightPoller({ redis });

    let upstreamCalls = 0;
    const res = await poller.execute({
      raceId: 'frozen-130671',
      checkFrozenSnapshot: async () => ({
        race_id: '130671',
        freeze_state: 'official_frozen',
        applied_penalty: 24.25,
      }),
      fetcher: async () => {
        upstreamCalls += 1;
        return { race_id: '130671', freeze_state: 'live', applied_penalty: 99 };
      },
    });

    expect(res.cacheStatus).toBe('OFFICIAL_FROZEN');
    expect(res.frozen).toBe(true);
    expect(res.stale).toBe(false);
    expect(res.data.applied_penalty).toBe(24.25);
    expect(upstreamCalls).toBe(0);
    expect(redis.setCalls).toHaveLength(0);
  });

  it('propagates FeedNotFoundError cleanly without caching bad payload', async () => {
    const poller = new LiveSingleFlightPoller({ redis: null });
    await expect(
      poller.execute({
        raceId: 'missing-999',
        fetcher: async () => {
          throw new FeedNotFoundError('Race 999 not found');
        },
      })
    ).rejects.toThrow(FeedNotFoundError);
  });
});
