import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export type TimingFeedProvider =
  | 'alpinecanadalive'
  | 'livetiming_com'
  | 'fis_live'
  | 'vola_ussa';

export interface ValidatedFeedUrl {
  ok: true;
  provider: TimingFeedProvider;
  host: string;
  externalRaceId: string;
  externalUrl: string;
}

export interface RejectedFeedUrl {
  ok: false;
  error: string;
}

export type FeedUrlValidationResult = ValidatedFeedUrl | RejectedFeedUrl;

const HOST_TO_PROVIDER: Record<string, TimingFeedProvider> = {
  'alpinecanadalive.org': 'alpinecanadalive',
  'www.alpinecanadalive.org': 'alpinecanadalive',
  'live-timing.ca': 'alpinecanadalive',
  'www.live-timing.ca': 'alpinecanadalive',
  'live-timing.com': 'livetiming_com',
  'www.live-timing.com': 'livetiming_com',
  'live.fis-ski.com': 'fis_live',
  'vola.ussalivetiming.com': 'vola_ussa',
};

const MAX_URL_LENGTH = 512;
const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const USER_AGENT = 'JulianBrunetTimingHub/1.0 (+https://jbrunet.com)';

export const ALLOWED_TIMING_HOSTS = Object.freeze(Object.keys(HOST_TO_PROVIDER));

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const ipVer = isIP(cleaned);
  if (ipVer === 0) {
    return false;
  }

  if (ipVer === 4) {
    const parts = cleaned.split('.').map((n) => Number.parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  // IPv6 loopback, unspecified, ULA (fc00::/7), link-local (fe80::/10), IPv4-mapped (::ffff:a.b.c.d)
  if (cleaned === '::' || cleaned === '::1') return true;
  if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true;
  if (/^fe[89ab][0-9a-f]:/i.test(cleaned) || cleaned.startsWith('fe80:')) return true;
  if (cleaned.startsWith('::ffff:')) {
    const mappedV4 = cleaned.slice('::ffff:'.length);
    return isPrivateOrReservedIp(mappedV4);
  }
  return false;
}

function extractExternalRaceId(
  provider: TimingFeedProvider,
  parsed: URL
): string | null {
  const path = parsed.pathname;
  const search = parsed.searchParams;

  if (provider === 'livetiming_com') {
    const r = (search.get('r') || search.get('race') || '').trim();
    if (/^\d{4,10}$/.test(r)) {
      return r;
    }
    const repMatch = /\/report\/(\d{4,10})\b/i.exec(path);
    if (repMatch) {
      return repMatch[1];
    }
    return null;
  }

  if (provider === 'fis_live') {
    const htmlMatch = /\/lv-al(\d{3,6})\.htm/i.exec(path);
    if (htmlMatch) {
      return htmlMatch[1].length <= 4 ? htmlMatch[1].padStart(4, '0') : htmlMatch[1];
    }
    const codex = (search.get('codex') || search.get('raceid') || '').trim();
    if (/^\d{3,8}$/.test(codex)) {
      return codex.length <= 4 ? codex.padStart(4, '0') : codex;
    }
    return null;
  }

  if (provider === 'alpinecanadalive') {
    const mecMatch = /\b(MEC\d{2}\.\d{1,6})\b/i.exec(parsed.toString());
    if (mecMatch) {
      return mecMatch[1].toUpperCase();
    }
    const qId = (
      search.get('r') ||
      search.get('race') ||
      search.get('id') ||
      ''
    ).trim();
    if (/^[A-Za-z0-9._-]{2,48}$/.test(qId)) {
      return qId;
    }
    const segments = path.split('/').filter(Boolean);
    const last = segments[segments.length - 1] ?? '';
    const stripped = last.replace(/\.(?:html?|php|json)$/i, '');
    if (/^[A-Za-z0-9._-]{2,48}$/.test(stripped)) {
      return stripped;
    }
    return null;
  }

  // vola_ussa
  const qRace = (search.get('race') || search.get('id') || search.get('r') || '').trim();
  if (/^[A-Za-z0-9._-]{2,64}$/.test(qRace)) {
    return qRace;
  }
  const segments = path.split('/').filter(Boolean);
  const last = segments[segments.length - 1] ?? '';
  const stripped = last.replace(/\.(?:html?|php|json)$/i, '');
  if (/^[A-Za-z0-9._-]{2,64}$/.test(stripped)) {
    return stripped;
  }
  return null;
}

export function validateFeedUrl(rawUrl: string): FeedUrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) {
    return { ok: false, error: 'Feed URL must be between 1 and 512 characters.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Malformed feed URL.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Feed URL must use https:// or http:// protocol.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded URL credentials are not permitted.' };
  }

  if (parsed.port && parsed.port !== '443' && parsed.port !== '80') {
    return { ok: false, error: 'Non-standard ports are not permitted.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (isIP(host.replace(/^\[|\]$/g, '')) !== 0) {
    return { ok: false, error: 'Raw IP addresses are not permitted.' };
  }

  const provider = HOST_TO_PROVIDER[host];
  if (!provider) {
    return {
      ok: false,
      error:
        'Host not on the 4 North American timing allowlist (alpinecanadalive.org, live-timing.ca, live-timing.com, live.fis-ski.com, vola.ussalivetiming.com).',
    };
  }

  const externalRaceId = extractExternalRaceId(provider, parsed);
  if (!externalRaceId) {
    return {
      ok: false,
      error: `Could not extract a valid race identifier from ${host} URL.`,
    };
  }

  // Canonicalize to HTTPS without fragment/port noise
  parsed.protocol = 'https:';
  parsed.port = '';
  parsed.hash = '';

  return {
    ok: true,
    provider,
    host,
    externalRaceId,
    externalUrl: parsed.toString(),
  };
}

export async function safeFetchAllowlistedFeed(
  rawUrl: string,
  opts?: { maxBytes?: number; timeoutMs?: number; accept?: string }
): Promise<{ ok: true; validated: ValidatedFeedUrl; bytes: Buffer; contentType: string } | { ok: false; status: number; error: string }> {
  const validated = validateFeedUrl(rawUrl);
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }

  try {
    const records = await lookup(validated.host, { all: true });
    if (records.length === 0 || records.some((r) => isPrivateOrReservedIp(r.address))) {
      return {
        ok: false,
        status: 403,
        error: 'Resolved upstream address failed SSRF private-CIDR check.',
      };
    }
  } catch {
    return {
      ok: false,
      status: 502,
      error: `DNS lookup failed for ${validated.host}.`,
    };
  }

  const maxBytes = opts?.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const res = await fetch(validated.externalUrl, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: opts?.accept ?? 'text/html,application/json,text/plain,*/*',
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
    cache: 'no-store',
  });

  if (res.status >= 300 && res.status < 400) {
    return {
      ok: false,
      status: 502,
      error: 'Upstream redirects are blocked by SSRF policy.',
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      status: 502,
      error: `Upstream returned HTTP ${res.status}.`,
    };
  }

  const contentLen = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(contentLen) && contentLen > maxBytes) {
    return {
      ok: false,
      status: 502,
      error: 'Upstream response exceeds 2 MB cap.',
    };
  }

  const reader = res.body?.getReader();
  if (!reader) {
    return { ok: false, status: 502, error: 'Empty upstream body.' };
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
        return {
          ok: false,
          status: 502,
          error: 'Upstream response stream exceeded 2 MB cap.',
        };
      }
      chunks.push(Buffer.from(value));
    }
  }

  return {
    ok: true,
    validated,
    bytes: Buffer.concat(chunks, total),
    contentType: res.headers.get('content-type') || 'application/octet-stream',
  };
}
