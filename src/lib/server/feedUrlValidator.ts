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
export const TRANSPARENT_USER_AGENT = 'JulianBrunetTimingHub/1.0 (+https://jbrunet.com)';
const USER_AGENT = TRANSPARENT_USER_AGENT;

export const ALLOWED_TIMING_HOSTS = Object.freeze(Object.keys(HOST_TO_PROVIDER));

function decodeHexMappedIpv4(mapped: string): string | null {
  const parts = mapped.split(':');
  if (parts.length !== 2) return null;
  if (!/^[0-9a-f]{1,4}$/i.test(parts[0]) || !/^[0-9a-f]{1,4}$/i.test(parts[1])) {
    return null;
  }
  const hi = Number.parseInt(parts[0], 16);
  const lo = Number.parseInt(parts[1], 16);
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const withoutZone = rawIp.split('%')[0] ?? rawIp;
  const cleaned = withoutZone.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const ipVer = isIP(cleaned);
  if (ipVer === 0) {
    return false;
  }

  if (ipVer === 4) {
    const parts = cleaned.split('.').map((n) => Number.parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b, c] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
    if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
    if (a === 192 && b === 88 && c === 99) return true; // 192.88.99.0/24 6to4 relay
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
    if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
    if (a >= 224) return true; // Multicast & reserved 224.0.0.0/4+
    return false;
  }

  // IPv6 loopback, unspecified, discard (100::/64), ULA (fc00::/7), link-local (fe80::/10),
  // multicast (ff00::/8), documentation (2001:db8::/32), NAT64 (64:ff9b::/96, 64:ff9b:1::/48)
  if (cleaned === '::' || cleaned === '::1') return true;
  if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true;
  if (/^fe[89ab][0-9a-f]:/i.test(cleaned) || cleaned.startsWith('fe80:')) return true;
  if (cleaned.startsWith('ff')) return true;
  if (cleaned.startsWith('2001:db8:') || cleaned === '2001:db8::') return true;
  if (cleaned.startsWith('64:ff9b:') || cleaned.startsWith('0064:ff9b:')) return true;
  if (cleaned.startsWith('100::') || cleaned.startsWith('0100:0000:')) return true;

  if (cleaned.startsWith('::ffff:')) {
    const mapped = cleaned.slice('::ffff:'.length);
    if (isIP(mapped) === 4) {
      return isPrivateOrReservedIp(mapped);
    }
    const decoded = decodeHexMappedIpv4(mapped);
    return decoded ? isPrivateOrReservedIp(decoded) : true;
  }
  const fullMappedMatch = cleaned.match(/^(?:0{1,4}:){5}ffff:(.+)$/);
  if (fullMappedMatch) {
    const mapped = fullMappedMatch[1];
    if (isIP(mapped) === 4) {
      return isPrivateOrReservedIp(mapped);
    }
    const decoded = decodeHexMappedIpv4(mapped);
    return decoded ? isPrivateOrReservedIp(decoded) : true;
  }
  return false;
}

export function extractExternalRaceId(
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
    const ajMatch = /\/aj_(\d{4,10})(?:\.[a-z]+)?\b/i.exec(path);
    if (ajMatch) {
      return ajMatch[1];
    }
    const repMatch = /\/(?:report|races?)\/(\d{4,10})\b/i.exec(path);
    if (repMatch) {
      return repMatch[1];
    }
    const numSegMatch = /(?:^|\/)(\d{5,10})(?:\/|$)/.exec(path);
    if (numSegMatch) {
      return numSegMatch[1];
    }
    return null;
  }

  if (provider === 'fis_live') {
    const htmlMatch = /\/lv-(?:al)?(\d{3,6})\.htm/i.exec(path);
    if (htmlMatch) {
      return htmlMatch[1].length <= 4 ? htmlMatch[1].padStart(4, '0') : htmlMatch[1];
    }
    const mainXmlMatch = /\/al\/main(\d{3,6})\.xml/i.exec(path);
    if (mainXmlMatch) {
      return mainXmlMatch[1].length <= 4 ? mainXmlMatch[1].padStart(4, '0') : mainXmlMatch[1];
    }
    const livePathMatch = /\/live(\d{3,6})\b/i.exec(path);
    if (livePathMatch) {
      return livePathMatch[1].length <= 4 ? livePathMatch[1].padStart(4, '0') : livePathMatch[1];
    }
    const codex = (
      search.get('codex') ||
      search.get('raceid') ||
      search.get('mi') ||
      ''
    ).trim();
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
    const stripped = last.replace(/\.(?:html?|php|json|txt)$/i, '');
    if (/^[A-Za-z0-9._-]{2,48}$/.test(stripped)) {
      return stripped;
    }
    return null;
  }

  // vola_ussa
  const qRace = (
    search.get('race') ||
    search.get('id') ||
    search.get('r') ||
    search.get('codex') ||
    ''
  ).trim();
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

export function validateFeedUrl(
  rawUrl: string,
  opts?: { requireRaceId?: boolean }
): FeedUrlValidationResult {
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
  if (opts?.requireRaceId !== false && !externalRaceId) {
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
    externalRaceId: externalRaceId ?? '',
    externalUrl: parsed.toString(),
  };
}

export interface SafeFetchOptions {
  maxBytes?: number;
  timeoutMs?: number;
  accept?: string;
  requireRaceId?: boolean;
  dnsLookupFn?: (hostname: string) => Promise<Array<{ address: string }>>;
  fetchFn?: typeof fetch;
}

export async function safeFetchAllowlistedFeed(
  rawUrl: string,
  opts?: SafeFetchOptions
): Promise<
  | { ok: true; validated: ValidatedFeedUrl; bytes: Buffer; contentType: string }
  | { ok: false; status: number; error: string }
> {
  const validated = validateFeedUrl(rawUrl, { requireRaceId: opts?.requireRaceId });
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }

  try {
    const records = opts?.dnsLookupFn
      ? await opts.dnsLookupFn(validated.host)
      : await lookup(validated.host, { all: true });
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
  const doFetch = opts?.fetchFn ?? fetch;

  let res: Response;
  try {
    res = await doFetch(validated.externalUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: opts?.accept ?? 'text/html,application/json,text/plain,*/*',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === 'TimeoutError' ||
        err.name === 'AbortError' ||
        err.message.toLowerCase().includes('timed out') ||
        err.message.toLowerCase().includes('aborted'));
    return {
      ok: false,
      status: isTimeout ? 504 : 502,
      error: isTimeout
        ? `Upstream feed timed out after ${timeoutMs}ms.`
        : `Upstream feed request failed for ${validated.host}.`,
    };
  }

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
      status: res.status === 404 ? 404 : 502,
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

  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  const reader = res.body?.getReader();
  if (!reader) {
    try {
      const ab = await res.arrayBuffer();
      if (ab.byteLength > maxBytes) {
        return {
          ok: false,
          status: 502,
          error: 'Upstream response exceeds 2 MB cap.',
        };
      }
      if (ab.byteLength === 0) {
        return { ok: false, status: 502, error: 'Empty upstream body.' };
      }
      return {
        ok: true,
        validated,
        bytes: Buffer.from(ab),
        contentType,
      };
    } catch {
      return { ok: false, status: 502, error: 'Failed reading upstream body.' };
    }
  }

  const chunks: Buffer[] = [];
  let total = 0;
  try {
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
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === 'TimeoutError' || err.name === 'AbortError');
    return {
      ok: false,
      status: isTimeout ? 504 : 502,
      error: isTimeout
        ? `Upstream feed stream timed out after ${timeoutMs}ms.`
        : 'Upstream response stream interrupted.',
    };
  }

  return {
    ok: true,
    validated,
    bytes: Buffer.concat(chunks, total),
    contentType,
  };
}

export function buildAttributionUrl(
  provider: TimingFeedProvider,
  raceId?: string | null
): string {
  const cleanId = (raceId ?? '').trim();
  if (provider === 'alpinecanadalive') {
    if (!cleanId) return 'https://alpinecanadalive.org/';
    if (/^\d+$/.test(cleanId)) {
      return `https://www.live-timing.ca/race2.php?r=${encodeURIComponent(cleanId)}`;
    }
    return `https://alpinecanadalive.org/?race=${encodeURIComponent(cleanId)}`;
  }
  if (provider === 'livetiming_com') {
    return cleanId
      ? `https://www.live-timing.com/race2.php?r=${encodeURIComponent(cleanId)}`
      : 'https://www.live-timing.com/';
  }
  if (provider === 'fis_live') {
    if (!cleanId) return 'https://live.fis-ski.com/';
    const normalized = /^\d{1,4}$/.test(cleanId) ? cleanId.padStart(4, '0') : cleanId;
    return `https://live.fis-ski.com/lv-al${encodeURIComponent(normalized)}.htm`;
  }
  return cleanId
    ? `https://vola.ussalivetiming.com/race/${encodeURIComponent(cleanId)}`
    : 'https://vola.ussalivetiming.com/';
}
