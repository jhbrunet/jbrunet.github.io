import { lookup } from 'node:dns/promises';
import { NextResponse } from 'next/server';
import { checkFeedKillSwitch, FEED_PROVIDER_META } from '@/lib/feeds/killSwitches';
import { dispatchFeedRace } from '@/lib/feeds';
import {
  FeedNotFoundError,
  FeedUpstreamError,
  RaceNotCoveredError,
} from '@/lib/feeds/singleFlightLive';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rateLimit';
import {
  buildAttributionUrl,
  isPrivateOrReservedIp,
  safeFetchAllowlistedFeed,
  validateFeedUrl,
  type SafeFetchOptions,
} from '@/lib/server/feedUrlValidator';

export interface PasteUrlDeps {
  dnsLookupFn?: (hostname: string) => Promise<Array<{ address: string }>>;
  fetchFn?: typeof fetch;
  killSwitchEnv?: Record<string, string | undefined>;
}

export async function handlePasteUrlPost(
  request: Request,
  deps?: PasteUrlDeps
): Promise<NextResponse> {
  const rl = await checkRateLimit(request, {
    prefix: 'rl:paste-url',
    limit: 30,
    window: '1 m',
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    body = typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return NextResponse.json({ detail: 'Invalid JSON request body' }, { status: 400 });
  }

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  if (!rawUrl) {
    return NextResponse.json({ detail: 'Missing required field: url' }, { status: 400 });
  }

  const validated = validateFeedUrl(rawUrl);
  if (!validated.ok) {
    return NextResponse.json({ detail: validated.error }, { status: 400 });
  }

  try {
    const records = deps?.dnsLookupFn
      ? await deps.dnsLookupFn(validated.host)
      : await lookup(validated.host, { all: true });
    if (records.length === 0 || records.some((r) => isPrivateOrReservedIp(r.address))) {
      return NextResponse.json(
        { detail: 'Resolved upstream address failed SSRF private-CIDR check.' },
        { status: 403 }
      );
    }
  } catch {
    return NextResponse.json(
      { detail: `DNS lookup failed for ${validated.host}.` },
      { status: 502 }
    );
  }

  const ks = await checkFeedKillSwitch(validated.provider, { env: deps?.killSwitchEnv });
  const attributionUrl = buildAttributionUrl(validated.provider, validated.externalRaceId);
  const meta = FEED_PROVIDER_META[validated.provider];

  if (!ks.enabled) {
    return NextResponse.json(
      {
        ok: false,
        paused: true,
        provider: validated.provider,
        label: meta.label,
        reason: ks.reason || `${meta.label} is currently paused.`,
        attribution: {
          provider: validated.provider,
          label: meta.label,
          official_name: meta.attributionName,
          url: attributionUrl,
          host: meta.attributionHost,
        },
      },
      {
        status: 503,
        headers: {
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
        },
      }
    );
  }

  const verifyRawFetch = body.verify_upstream === true;
  if (verifyRawFetch) {
    const fetchOpts: SafeFetchOptions = {
      dnsLookupFn: deps?.dnsLookupFn,
      fetchFn: deps?.fetchFn,
    };
    const fetched = await safeFetchAllowlistedFeed(rawUrl, fetchOpts);
    if (!fetched.ok) {
      return NextResponse.json({ detail: fetched.error }, { status: fetched.status });
    }
  }

  const resolveLive = body.resolve_live !== false;
  let liveRace = null;
  if (resolveLive) {
    const season = typeof body.season === 'number' ? body.season : 2027;
    const category = typeof body.category === 'string' ? body.category : undefined;
    try {
      const dispatched = await dispatchFeedRace(
        validated.provider,
        validated.externalRaceId,
        {
          season,
          category,
          fetchFn: deps?.fetchFn,
          killSwitchEnv: deps?.killSwitchEnv,
        }
      );
      if (dispatched.ok) {
        liveRace = dispatched.result.data;
      }
    } catch (err) {
      if (err instanceof RaceNotCoveredError) {
        return NextResponse.json(
          { ok: false, error: 'race_not_covered', detail: err.message },
          {
            status: 404,
            headers: {
              'Cache-Control': 'no-store',
              'X-Robots-Tag': 'noindex, nofollow, noarchive',
            },
          }
        );
      }
      if (err instanceof FeedNotFoundError || err instanceof FeedUpstreamError) {
        return NextResponse.json({ detail: err.message }, { status: err.status });
      }
      return NextResponse.json(
        { detail: 'Failed loading pasted race feed.' },
        { status: 502 }
      );
    }
  }

  return NextResponse.json(
    {
      ok: true,
      provider: validated.provider,
      host: validated.host,
      race_id: validated.externalRaceId,
      external_race_id: validated.externalRaceId,
      external_url: validated.externalUrl,
      attribution: {
        provider: validated.provider,
        label: meta.label,
        official_name: meta.attributionName,
        url: attributionUrl,
        host: meta.attributionHost,
      },
      race: liveRace,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    }
  );
}
