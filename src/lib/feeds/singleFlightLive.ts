import { randomUUID } from 'node:crypto';
import { getRedisClient } from '@/lib/redis';
import {
  safeFetchAllowlistedFeed,
  type SafeFetchOptions,
} from '@/lib/server/feedUrlValidator';

export const SOFT_TTL_MS = 25_000;
export const JITTER_MAX_MS = 3_000;
export const HARD_STALE_TTL_MS = 300_000;
export const LOCK_TTL_MS = 15_000;

export const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`.trim();

export class FeedNotFoundError extends Error {
  readonly status = 404;
  constructor(message = 'Race feed not found') {
    super(message);
    this.name = 'FeedNotFoundError';
  }
}

export class RaceNotCoveredError extends FeedNotFoundError {
  readonly errorCode = 'race_not_covered';
  readonly codeMissing: boolean;
  constructor(
    message = 'Race is neither a FIS race nor a CJP',
    opts?: { codeMissing?: boolean }
  ) {
    super(message);
    this.name = 'RaceNotCoveredError';
    this.codeMissing = Boolean(opts?.codeMissing);
  }
}

export class FeedUpstreamError extends Error {
  readonly status: number;
  constructor(message = 'Upstream live timing feed unavailable', status = 502) {
    super(message);
    this.name = 'FeedUpstreamError';
    this.status = status;
  }
}

export const MAX_FEED_BYTES = 2 * 1024 * 1024;

export async function readBoundedFeedResponse(
  res: Response,
  label: string,
  maxBytes = MAX_FEED_BYTES
): Promise<Buffer> {
  if (res.status >= 300 && res.status < 400) {
    throw new FeedUpstreamError(`${label} upstream redirects are blocked`, 502);
  }
  if (res.status === 404) {
    throw new FeedNotFoundError(`${label} feed not found`);
  }
  if (!res.ok) {
    throw new FeedUpstreamError(`${label} upstream returned HTTP ${res.status}`, 502);
  }

  const contentLen = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(contentLen) && contentLen > maxBytes) {
    throw new FeedUpstreamError(`${label} response exceeded ${maxBytes} byte cap`, 502);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new FeedUpstreamError(`${label} response exceeded ${maxBytes} byte cap`, 502);
    }
    return Buffer.from(ab);
  }

  const chunks: Buffer[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new FeedUpstreamError(`${label} stream exceeded ${maxBytes} byte cap`, 502);
      }
      chunks.push(Buffer.from(value));
    }
  }
  return Buffer.concat(chunks, total);
}

export async function fetchAllowlistedFeedBytes(
  url: string,
  label: string,
  opts?: SafeFetchOptions
): Promise<{ bytes: Buffer; contentType: string; externalUrl: string }> {
  const res = await safeFetchAllowlistedFeed(url, opts);
  if (!res.ok) {
    if (res.status === 404) {
      throw new FeedNotFoundError(`${label} feed not found`);
    }
    throw new FeedUpstreamError(res.error, res.status);
  }
  return {
    bytes: res.bytes,
    contentType: res.contentType,
    externalUrl: res.validated.externalUrl,
  };
}

export interface SingleFlightRedisLike {
  get<T = unknown>(key: string): Promise<T | null>;
  set(
    key: string,
    value: unknown,
    opts?: { nx?: boolean; px?: number; ex?: number }
  ): Promise<unknown>;
  eval(script: string, keys: string[], args: string[]): Promise<unknown>;
}

export interface CachedLiveEnvelope<T> {
  payload: T;
  fetchedAt: number;
  softExpiresAt: number;
  hardExpiresAt: number;
}

export type SingleFlightCacheStatus =
  | 'HIT_FRESH'
  | 'HIT_STALE_SWR'
  | 'HIT_COALESCED'
  | 'STALE_IF_ERROR'
  | 'MISS_FETCHED'
  | 'OFFICIAL_FROZEN';

export interface SingleFlightResult<T> {
  data: T;
  cacheStatus: SingleFlightCacheStatus;
  ageMs: number;
  stale: boolean;
  frozen: boolean;
  fetchedAt: number;
  softExpiresAt: number;
  hardExpiresAt: number;
}

export interface SingleFlightTelemetry {
  inFlightSize: number;
  hitsFresh: number;
  hitsStaleSwr: number;
  hitsCoalesced: number;
  hitsStaleIfError: number;
  hitsOfficialFrozen: number;
  upstreamFetches: number;
  upstreamErrors: number;
  lockConflicts: number;
}

export interface LivePollerOptions {
  redis?: SingleFlightRedisLike | null;
  softTtlMs?: number;
  jitterMaxMs?: number;
  hardStaleTtlMs?: number;
  lockTtlMs?: number;
  waitPollIntervalMs?: number;
  waitTimeoutMs?: number;
  nowFn?: () => number;
  jitterFn?: () => number;
}

export interface ExecuteSingleFlightParams<T> {
  raceId: string;
  cacheKey?: string;
  lockKey?: string;
  bypassCache?: boolean;
  checkFrozenSnapshot?: () => Promise<T | null>;
  fetcher: () => Promise<T>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseEnvelope<T>(raw: unknown): CachedLiveEnvelope<T> | null {
  if (!raw) return null;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (
    typeof obj !== 'object' ||
    obj === null ||
    !('payload' in obj) ||
    typeof (obj as { fetchedAt?: unknown }).fetchedAt !== 'number' ||
    typeof (obj as { softExpiresAt?: unknown }).softExpiresAt !== 'number' ||
    typeof (obj as { hardExpiresAt?: unknown }).hardExpiresAt !== 'number'
  ) {
    return null;
  }
  return obj as CachedLiveEnvelope<T>;
}

export class LiveSingleFlightPoller {
  private readonly inFlight = new Map<string, Promise<SingleFlightResult<unknown>>>();
  private readonly localCache = new Map<string, CachedLiveEnvelope<unknown>>();
  private readonly redisOverride?: SingleFlightRedisLike | null;
  private readonly softTtlMs: number;
  private readonly jitterMaxMs: number;
  private readonly hardStaleTtlMs: number;
  private readonly lockTtlMs: number;
  private readonly waitPollIntervalMs: number;
  private readonly waitTimeoutMs: number;
  private readonly nowFn: () => number;
  private readonly jitterFn: () => number;

  private hitsFresh = 0;
  private hitsStaleSwr = 0;
  private hitsCoalesced = 0;
  private hitsStaleIfError = 0;
  private hitsOfficialFrozen = 0;
  private upstreamFetches = 0;
  private upstreamErrors = 0;
  private lockConflicts = 0;

  constructor(opts: LivePollerOptions = {}) {
    this.redisOverride = opts.redis;
    this.softTtlMs = opts.softTtlMs ?? SOFT_TTL_MS;
    this.jitterMaxMs = opts.jitterMaxMs ?? JITTER_MAX_MS;
    this.hardStaleTtlMs = opts.hardStaleTtlMs ?? HARD_STALE_TTL_MS;
    this.lockTtlMs = opts.lockTtlMs ?? LOCK_TTL_MS;
    this.waitPollIntervalMs = opts.waitPollIntervalMs ?? 25;
    this.waitTimeoutMs = opts.waitTimeoutMs ?? 8_000;
    this.nowFn = opts.nowFn ?? (() => Date.now());
    this.jitterFn = opts.jitterFn ?? (() => Math.random());
  }

  getStats(): SingleFlightTelemetry {
    return {
      inFlightSize: this.inFlight.size,
      hitsFresh: this.hitsFresh,
      hitsStaleSwr: this.hitsStaleSwr,
      hitsCoalesced: this.hitsCoalesced,
      hitsStaleIfError: this.hitsStaleIfError,
      hitsOfficialFrozen: this.hitsOfficialFrozen,
      upstreamFetches: this.upstreamFetches,
      upstreamErrors: this.upstreamErrors,
      lockConflicts: this.lockConflicts,
    };
  }

  clearLocalState(): void {
    this.inFlight.clear();
    this.localCache.clear();
  }

  private getRedis(): SingleFlightRedisLike | null {
    if (this.redisOverride !== undefined) {
      return this.redisOverride;
    }
    return getRedisClient() as SingleFlightRedisLike | null;
  }

  private computeJitterMs(): number {
    if (this.jitterMaxMs <= 0) return 0;
    const raw = this.jitterFn();
    const clamped = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0));
    return Math.round(clamped * this.jitterMaxMs);
  }

  private async readEnvelope<T>(cacheKey: string): Promise<CachedLiveEnvelope<T> | null> {
    const local = this.localCache.get(cacheKey) as CachedLiveEnvelope<T> | undefined;
    if (local && this.nowFn() < local.softExpiresAt) {
      return local;
    }

    const redis = this.getRedis();
    if (redis) {
      try {
        const raw = await redis.get<unknown>(cacheKey);
        const parsed = parseEnvelope<T>(raw);
        if (parsed) {
          this.localCache.set(cacheKey, parsed);
          return parsed;
        }
      } catch {
        // Fall back gracefully to local isolate memory cache if Redis blips
      }
    }
    return local ?? null;
  }

  private async writeEnvelope<T>(
    cacheKey: string,
    payload: T,
    now: number
  ): Promise<CachedLiveEnvelope<T>> {
    const envelope: CachedLiveEnvelope<T> = {
      payload,
      fetchedAt: now,
      softExpiresAt: now + this.softTtlMs + this.computeJitterMs(),
      hardExpiresAt: now + this.hardStaleTtlMs,
    };
    this.localCache.set(cacheKey, envelope as CachedLiveEnvelope<unknown>);
    const redis = this.getRedis();
    if (redis) {
      try {
        await redis.set(cacheKey, JSON.stringify(envelope), {
          px: this.hardStaleTtlMs,
        });
      } catch {
        // Non-fatal; local cache preserves response inside this isolate
      }
    }
    return envelope;
  }

  async execute<T>(params: ExecuteSingleFlightParams<T>): Promise<SingleFlightResult<T>> {
    const cacheKey = params.cacheKey ?? `live:cache:${params.raceId}`;
    const lockKey = params.lockKey ?? `lock:live:${params.raceId}`;

    // Layer 0: Archived official frozen race short-circuit (zero upstream fetch, zero Redis lock)
    if (params.checkFrozenSnapshot) {
      const frozen = await params.checkFrozenSnapshot();
      if (frozen !== null) {
        const now = this.nowFn();
        this.hitsOfficialFrozen += 1;
        return {
          data: frozen,
          cacheStatus: 'OFFICIAL_FROZEN',
          ageMs: 0,
          stale: false,
          frozen: true,
          fetchedAt: now,
          softExpiresAt: now,
          hardExpiresAt: now,
        };
      }
    }

    // Layer 1: In-process Promise coalescing
    const existing = this.inFlight.get(cacheKey);
    if (existing) {
      return existing.then((res) => {
        this.hitsCoalesced += 1;
        return res;
      }) as Promise<SingleFlightResult<T>>;
    }

    const workPromise = this.runCoalesced<T>({
      ...params,
      cacheKey,
      lockKey,
    }).finally(() => {
      if (this.inFlight.get(cacheKey) === workPromise) {
        this.inFlight.delete(cacheKey);
      }
    });

    this.inFlight.set(cacheKey, workPromise as Promise<SingleFlightResult<unknown>>);
    return workPromise;
  }

  private async runCoalesced<T>(
    params: ExecuteSingleFlightParams<T> & { cacheKey: string; lockKey: string }
  ): Promise<SingleFlightResult<T>> {
    const { cacheKey, lockKey, fetcher, bypassCache } = params;
    const now = this.nowFn();
    const cached = bypassCache ? null : await this.readEnvelope<T>(cacheKey);

    if (cached && now < cached.softExpiresAt) {
      this.hitsFresh += 1;
      return {
        data: cached.payload,
        cacheStatus: 'HIT_FRESH',
        ageMs: Math.max(0, now - cached.fetchedAt),
        stale: false,
        frozen: false,
        fetchedAt: cached.fetchedAt,
        softExpiresAt: cached.softExpiresAt,
        hardExpiresAt: cached.hardExpiresAt,
      };
    }

    const hasUsableStale = Boolean(cached && now < cached.hardExpiresAt);
    const redis = this.getRedis();
    const lockToken = randomUUID();
    let ownsLock = false;

    if (redis) {
      try {
        const lockReply = await redis.set(lockKey, lockToken, {
          nx: true,
          px: this.lockTtlMs,
        });
        ownsLock = lockReply === 'OK' || lockReply === true;
      } catch {
        // Redis unreachable -> degrade safely to single-process fetch
        ownsLock = true;
      }

      if (!ownsLock) {
        this.lockConflicts += 1;
        // Soft-stale SWR: serve cached payload immediately while leader refreshes
        if (hasUsableStale && cached) {
          this.hitsStaleSwr += 1;
          return {
            data: cached.payload,
            cacheStatus: 'HIT_STALE_SWR',
            ageMs: Math.max(0, now - cached.fetchedAt),
            stale: true,
            frozen: false,
            fetchedAt: cached.fetchedAt,
            softExpiresAt: cached.softExpiresAt,
            hardExpiresAt: cached.hardExpiresAt,
          };
        }

        // Cold-miss across isolates: poll for leader commit while distributed lock is held
        const deadline = Date.now() + this.waitTimeoutMs;
        while (Date.now() < deadline) {
          await sleep(this.waitPollIntervalMs);
          const populated = await this.readEnvelope<T>(cacheKey);
          const checkNow = this.nowFn();
          if (populated && checkNow < populated.hardExpiresAt) {
            this.hitsCoalesced += 1;
            return {
              data: populated.payload,
              cacheStatus: 'HIT_COALESCED',
              ageMs: Math.max(0, checkNow - populated.fetchedAt),
              stale: checkNow >= populated.softExpiresAt,
              frozen: false,
              fetchedAt: populated.fetchedAt,
              softExpiresAt: populated.softExpiresAt,
              hardExpiresAt: populated.hardExpiresAt,
            };
          }
          // Stop waiting early if leader released the lock (e.g. leader failed)
          try {
            const currentHolder = await redis.get<string>(lockKey);
            if (!currentHolder) {
              break;
            }
          } catch {
            break;
          }
        }

        // Re-attempt lock acquisition once if leader died before writing
        try {
          const retryReply = await redis.set(lockKey, lockToken, {
            nx: true,
            px: this.lockTtlMs,
          });
          ownsLock = retryReply === 'OK' || retryReply === true;
        } catch {
          ownsLock = true;
        }

        if (!ownsLock) {
          const populated = await this.readEnvelope<T>(cacheKey);
          if (populated && this.nowFn() < populated.hardExpiresAt) {
            this.hitsCoalesced += 1;
            const checkNow = this.nowFn();
            return {
              data: populated.payload,
              cacheStatus: 'HIT_COALESCED',
              ageMs: Math.max(0, checkNow - populated.fetchedAt),
              stale: checkNow >= populated.softExpiresAt,
              frozen: false,
              fetchedAt: populated.fetchedAt,
              softExpiresAt: populated.softExpiresAt,
              hardExpiresAt: populated.hardExpiresAt,
            };
          }
        }
      }
    }

    try {
      this.upstreamFetches += 1;
      const freshData = await fetcher();
      const writeNow = this.nowFn();
      const envelope = await this.writeEnvelope(cacheKey, freshData, writeNow);
      return {
        data: envelope.payload,
        cacheStatus: 'MISS_FETCHED',
        ageMs: 0,
        stale: false,
        frozen: false,
        fetchedAt: envelope.fetchedAt,
        softExpiresAt: envelope.softExpiresAt,
        hardExpiresAt: envelope.hardExpiresAt,
      };
    } catch (err) {
      this.upstreamErrors += 1;
      if (err instanceof FeedNotFoundError) {
        throw err;
      }
      if (hasUsableStale && cached) {
        this.hitsStaleIfError += 1;
        const staleNow = this.nowFn();
        return {
          data: cached.payload,
          cacheStatus: 'STALE_IF_ERROR',
          ageMs: Math.max(0, staleNow - cached.fetchedAt),
          stale: true,
          frozen: false,
          fetchedAt: cached.fetchedAt,
          softExpiresAt: cached.softExpiresAt,
          hardExpiresAt: cached.hardExpiresAt,
        };
      }
      if (err instanceof FeedUpstreamError) {
        throw err;
      }
      throw new FeedUpstreamError(
        err instanceof Error ? err.message : 'Upstream timing fetch failed'
      );
    } finally {
      if (redis && ownsLock) {
        try {
          await redis.eval(RELEASE_LOCK_LUA, [lockKey], [lockToken]);
        } catch {
          // Lock expires automatically at 15s TTL if Redis release fails
        }
      }
    }
  }
}

export const defaultLivePoller = new LiveSingleFlightPoller();
