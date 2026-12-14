import { getRedisClient } from '@/lib/redis';
import type { TimingFeedProvider } from '@/lib/server/feedUrlValidator';

export interface KillSwitchRedisLike {
  get<T = unknown>(key: string): Promise<T | null>;
}

export interface FeedProviderConfigMeta {
  provider: TimingFeedProvider;
  envVar: string;
  defaultEnabled: boolean;
  label: string;
  attributionName: string;
  attributionHost: string;
}

export const FEED_PROVIDER_META: Record<TimingFeedProvider, FeedProviderConfigMeta> = {
  alpinecanadalive: {
    provider: 'alpinecanadalive',
    envVar: 'FEED_ENABLED_ACA',
    defaultEnabled: true,
    label: 'ACA Live',
    attributionName: 'Alpine Canada Live Timing',
    attributionHost: 'alpinecanadalive.org',
  },
  livetiming_com: {
    provider: 'livetiming_com',
    envVar: 'FEED_ENABLED_LIVETIMING',
    defaultEnabled: true,
    label: 'Live-Timing.com',
    attributionName: 'Live-Timing.com',
    attributionHost: 'live-timing.com',
  },
  fis_live: {
    provider: 'fis_live',
    envVar: 'FEED_ENABLED_FISLIVE',
    defaultEnabled: true,
    label: 'FIS Live',
    attributionName: 'FIS Live Timing',
    attributionHost: 'live.fis-ski.com',
  },
  vola_ussa: {
    provider: 'vola_ussa',
    envVar: 'FEED_ENABLED_VOLA',
    defaultEnabled: false,
    label: 'VOLA USSA Live',
    attributionName: 'U.S. Ski & Snowboard Live Timing (VOLA)',
    attributionHost: 'vola.ussalivetiming.com',
  },
};

export interface FeedKillSwitchStatus {
  provider: TimingFeedProvider;
  enabled: boolean;
  source: 'default' | 'env' | 'redis';
  envVar: string;
  redisKey: string;
  reason?: string;
}

function parseBoolFlag(raw: unknown): boolean | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'boolean') return raw;
  const val = String(raw).trim().toLowerCase();
  if (!val) return null;
  if (['1', 'true', 'yes', 'on', 'enabled', 'active'].includes(val)) return true;
  if (['0', 'false', 'no', 'off', 'disabled', 'paused'].includes(val)) return false;
  return null;
}

export function getFeedKillSwitchRedisKey(provider: TimingFeedProvider): string {
  return `killswitch:feed:${provider}`;
}

export async function checkFeedKillSwitch(
  provider: TimingFeedProvider,
  opts?: {
    redis?: KillSwitchRedisLike | null;
    env?: Record<string, string | undefined>;
  }
): Promise<FeedKillSwitchStatus> {
  const meta = FEED_PROVIDER_META[provider];
  const redisKey = getFeedKillSwitchRedisKey(provider);
  const envMap = opts?.env ?? process.env;
  const envVal = parseBoolFlag(envMap[meta.envVar]);

  let redisVal: boolean | null = null;
  const redis = opts?.redis !== undefined ? opts.redis : getRedisClient();
  if (redis) {
    try {
      const rawRedis = await redis.get<unknown>(redisKey);
      redisVal = parseBoolFlag(rawRedis);
    } catch {
      redisVal = null;
    }
  }

  // Emergency pause via Redis kill switch overrides an enabled env/default setting.
  if (redisVal === false) {
    return {
      provider,
      enabled: false,
      source: 'redis',
      envVar: meta.envVar,
      redisKey,
      reason: `Paused via Redis kill switch (${redisKey})`,
    };
  }

  if (envVal === false) {
    return {
      provider,
      enabled: false,
      source: 'env',
      envVar: meta.envVar,
      redisKey,
      reason: `Disabled via environment variable ${meta.envVar}=false`,
    };
  }

  if (envVal === true) {
    return {
      provider,
      enabled: true,
      source: 'env',
      envVar: meta.envVar,
      redisKey,
    };
  }

  // Note: for default-OFF feeds like VOLA, env/default OFF holds unless explicitly turned on.
  if (!meta.defaultEnabled) {
    if (redisVal === true && envMap[meta.envVar] !== 'false') {
      return {
        provider,
        enabled: true,
        source: 'redis',
        envVar: meta.envVar,
        redisKey,
      };
    }
    return {
      provider,
      enabled: false,
      source: 'default',
      envVar: meta.envVar,
      redisKey,
      reason: `${meta.label} is default-OFF until ${meta.envVar}=true is configured.`,
    };
  }

  return {
    provider,
    enabled: meta.defaultEnabled,
    source: redisVal === true ? 'redis' : 'default',
    envVar: meta.envVar,
    redisKey,
  };
}

export async function getAllFeedKillSwitchStates(opts?: {
  redis?: KillSwitchRedisLike | null;
  env?: Record<string, string | undefined>;
}): Promise<Record<TimingFeedProvider, FeedKillSwitchStatus>> {
  const providers: TimingFeedProvider[] = [
    'alpinecanadalive',
    'livetiming_com',
    'fis_live',
    'vola_ussa',
  ];
  const results = await Promise.all(
    providers.map((p) => checkFeedKillSwitch(p, opts))
  );
  return {
    alpinecanadalive: results[0],
    livetiming_com: results[1],
    fis_live: results[2],
    vola_ussa: results[3],
  };
}
