import { fetchAlpineCanadaLiveRace } from '@/lib/feeds/adapters/alpineCanadaLive';
import { fetchFisLiveRace } from '@/lib/feeds/adapters/fisLive';
import { fetchLiveTimingRace } from '@/lib/feeds/adapters/liveTimingCom';
import { fetchVolaUssaRace } from '@/lib/feeds/adapters/volaUssa';
import {
  checkFeedKillSwitch,
  FEED_PROVIDER_META,
  getAllFeedKillSwitchStates,
} from '@/lib/feeds/killSwitches';
import type { FeedPausedResponse, NormalizedLiveRace } from '@/lib/feeds/schemas';
import {
  defaultLivePoller,
  FeedNotFoundError,
  type LiveSingleFlightPoller,
  type SingleFlightResult,
} from '@/lib/feeds/singleFlightLive';
import {
  buildAttributionUrl,
  type SafeFetchOptions,
  type TimingFeedProvider,
} from '@/lib/server/feedUrlValidator';
import type { linkFeedCandidate } from '@/lib/server/raceLinker';

export function isSupportedFeedProvider(raw: string): raw is TimingFeedProvider {
  return (
    raw === 'alpinecanadalive' ||
    raw === 'livetiming_com' ||
    raw === 'fis_live' ||
    raw === 'vola_ussa'
  );
}

export function buildFeedPausedResponse(
  provider: TimingFeedProvider,
  raceId: string,
  reason: string
): FeedPausedResponse {
  const meta = FEED_PROVIDER_META[provider];
  return {
    ok: false,
    paused: true,
    provider,
    label: meta.label,
    reason,
    attribution: {
      provider,
      label: meta.label,
      official_name: meta.attributionName,
      url: buildAttributionUrl(provider, raceId),
      host: meta.attributionHost,
    },
  };
}

export async function dispatchFeedRace(
  provider: string,
  raceId: string,
  opts?: {
    season?: number;
    category?: string;
    bypassCache?: boolean;
    fetchFn?: typeof fetch;
    dnsLookupFn?: SafeFetchOptions['dnsLookupFn'];
    linkerFn?: typeof linkFeedCandidate;
    poller?: LiveSingleFlightPoller;
    killSwitchEnv?: Record<string, string | undefined>;
    enrichFromDb?: boolean;
  }
): Promise<
  | { ok: true; result: SingleFlightResult<NormalizedLiveRace> }
  | { ok: false; status: 400 | 503; body: Record<string, unknown> }
> {
  if (!isSupportedFeedProvider(provider)) {
    throw new FeedNotFoundError(`Unsupported timing feed provider: ${provider}`);
  }

  const ks = await checkFeedKillSwitch(provider, { env: opts?.killSwitchEnv });
  if (!ks.enabled) {
    return {
      ok: false,
      status: 503,
      body: buildFeedPausedResponse(
        provider,
        raceId,
        ks.reason || `${FEED_PROVIDER_META[provider].label} is paused`
      ),
    };
  }

  if (provider === 'alpinecanadalive') {
    const result = await fetchAlpineCanadaLiveRace(raceId, opts);
    return { ok: true, result };
  }
  if (provider === 'livetiming_com') {
    const result = await fetchLiveTimingRace(raceId, opts);
    return { ok: true, result };
  }
  if (provider === 'fis_live') {
    const result = await fetchFisLiveRace(raceId, opts);
    return { ok: true, result };
  }
  const result = await fetchVolaUssaRace(raceId, opts);
  return { ok: true, result };
}

export async function getUnifiedFeedsHealth() {
  const switches = await getAllFeedKillSwitchStates();
  return {
    providers: switches,
    poller: defaultLivePoller.getStats(),
  };
}
