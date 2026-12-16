import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fetchAlpineCanadaLiveRace, parseAcaPayload } from '@/lib/feeds/adapters/alpineCanadaLive';
import {
  fetchFisLiveRace,
  normalizeFisCodex,
  parseFisLiveMainXml,
  phpUnserializeLt,
} from '@/lib/feeds/adapters/fisLive';
import {
  cleanLtText,
  decodeLtBytes,
  fetchLiveTimingDailyBoard,
  fetchLiveTimingRace,
  parseAjRaceBytes,
  parseDailyRaces,
} from '@/lib/feeds/adapters/liveTimingCom';
import { fetchVolaUssaRace, parseVolaPayload } from '@/lib/feeds/adapters/volaUssa';
import {
  checkFeedKillSwitch,
  getAllFeedKillSwitchStates,
} from '@/lib/feeds/killSwitches';
import { FeedUpstreamError, LiveSingleFlightPoller } from '@/lib/feeds/singleFlightLive';
import {
  buildAttributionUrl,
  isPrivateOrReservedIp,
  safeFetchAllowlistedFeed,
  TRANSPARENT_USER_AGENT,
  validateFeedUrl,
} from '@/lib/server/feedUrlValidator';

const FIXTURES_DIR = join(process.cwd(), 'tests/fixtures');
const E2E_FIXTURES_DIR = join(process.cwd(), 'tests/e2e/fixtures');

function readFix(name: string): Buffer {
  return readFileSync(join(FIXTURES_DIR, name));
}

function readE2eFix(name: string): Buffer {
  return readFileSync(join(E2E_FIXTURES_DIR, name));
}

describe('SSRF-Hardened URL Validator & Fetcher (4 North American Feeds Only)', () => {
  it('allows only the 4 North American hosts and extracts race identifiers', () => {
    const aca = validateFeedUrl('https://www.alpinecanadalive.org/results/MEC26.230');
    expect(aca.ok).toBe(true);
    if (aca.ok) {
      expect(aca.provider).toBe('alpinecanadalive');
      expect(aca.externalRaceId).toBe('MEC26.230');
    }

    const ltCa = validateFeedUrl('https://live-timing.ca/race2.php?r=309223');
    expect(ltCa.ok).toBe(true);
    if (ltCa.ok) {
      expect(ltCa.provider).toBe('alpinecanadalive');
      expect(ltCa.externalRaceId).toBe('309223');
    }

    const ltCom = validateFeedUrl('http://www.live-timing.com/race2.php?r=300126#frag');
    expect(ltCom.ok).toBe(true);
    if (ltCom.ok) {
      expect(ltCom.provider).toBe('livetiming_com');
      expect(ltCom.externalRaceId).toBe('300126');
      expect(ltCom.externalUrl.startsWith('https://')).toBe(true);
      expect(ltCom.externalUrl.includes('#')).toBe(false);
    }

    const fisLive = validateFeedUrl('https://live.fis-ski.com/lv-al0484.htm');
    expect(fisLive.ok).toBe(true);
    if (fisLive.ok) {
      expect(fisLive.provider).toBe('fis_live');
      expect(fisLive.externalRaceId).toBe('0484');
    }

    const vola = validateFeedUrl('https://vola.ussalivetiming.com/race/ussa-2026-sl');
    expect(vola.ok).toBe(true);
    if (vola.ok) {
      expect(vola.provider).toBe('vola_ussa');
      expect(vola.externalRaceId).toBe('ussa-2026-sl');
    }

    // Rejected URLs: unallowlisted hosts, scraping fis-ski HTML, embedded creds, non-standard port, raw IPs, schemes
    const badUrls = [
      'https://www.fis-ski.com/DB/general/results.html?sectorcode=AL&raceid=130671',
      'https://timing.example.org/race/1234',
      'https://127.0.0.1/race2.php?r=309223',
      'https://user:pass@www.live-timing.com/race2.php?r=309223',
      'https://www.live-timing.com:8443/race2.php?r=309223',
      'file:///etc/passwd',
      'javascript:alert(1)',
      `https://www.live-timing.com/race2.php?r=${'1'.repeat(520)}`,
    ];
    for (const u of badUrls) {
      expect(validateFeedUrl(u).ok).toBe(false);
    }
  });

  it('rejects all RFC 6890 private/reserved IPv4 & IPv6 CIDRs including hex IPv4-mapped IPv6', () => {
    const blockedIps = [
      '127.0.0.1',
      '10.0.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.1.10',
      '100.64.0.1',
      '192.0.2.1',
      '198.18.0.1',
      '224.0.0.1',
      '0.0.0.0',
      '::1',
      '::',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1%eth0',
      'ff02::1',
      '2001:db8::1',
      '64:ff9b::127.0.0.1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::ffff:a9fe:a9fe',
      '0:0:0:0:0:ffff:7f00:1',
    ];
    for (const ip of blockedIps) {
      expect(isPrivateOrReservedIp(ip)).toBe(true);
    }

    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
    expect(isPrivateOrReservedIp('1.1.1.1')).toBe(false);
    expect(isPrivateOrReservedIp('2606:4700:4700::1111')).toBe(false);
  });

  it('enforces DNS CIDR rejection, redirect manual, 5s timeout (504), 2MB cap (502), and transparent User-Agent', async () => {
    const blockedDns = await safeFetchAllowlistedFeed(
      'https://www.live-timing.com/race2.php?r=309223',
      {
        dnsLookupFn: async () => [{ address: '::ffff:7f00:1' }],
      }
    );
    expect(blockedDns.ok).toBe(false);
    if (!blockedDns.ok) expect(blockedDns.status).toBe(403);

    let capturedInit: RequestInit | undefined;
    const redirectAttempt = await safeFetchAllowlistedFeed(
      'https://www.live-timing.com/race2.php?r=309223',
      {
        dnsLookupFn: async () => [{ address: '93.184.216.34' }],
        fetchFn: async (_url, init) => {
          capturedInit = init;
          return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1' } });
        },
      }
    );
    expect(redirectAttempt.ok).toBe(false);
    if (!redirectAttempt.ok) expect(redirectAttempt.status).toBe(502);
    expect(capturedInit?.redirect).toBe('manual');
    const hdrs = new Headers(capturedInit?.headers);
    expect(hdrs.get('User-Agent')).toBe(TRANSPARENT_USER_AGENT);

    const oversized = await safeFetchAllowlistedFeed(
      'https://www.live-timing.com/race2.php?r=309223',
      {
        dnsLookupFn: async () => [{ address: '93.184.216.34' }],
        maxBytes: 1024,
        fetchFn: async () => new Response('x'.repeat(2048), { status: 200 }),
      }
    );
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.status).toBe(502);

    const timedOut = await safeFetchAllowlistedFeed(
      'https://www.live-timing.com/race2.php?r=309223',
      {
        dnsLookupFn: async () => [{ address: '93.184.216.34' }],
        fetchFn: async () => {
          const e = new Error('The operation timed out.');
          e.name = 'TimeoutError';
          throw e;
        },
      }
    );
    expect(timedOut.ok).toBe(false);
    if (!timedOut.ok) expect(timedOut.status).toBe(504);
  });
});

describe('Feed Kill Switches (ENV + Redis) and Attribution Links', () => {
  it('enforces VOLA default-OFF and supports Redis/ENV emergency pauses', async () => {
    const defaults = await getAllFeedKillSwitchStates({ redis: null, env: {} });
    expect(defaults.alpinecanadalive.enabled).toBe(true);
    expect(defaults.livetiming_com.enabled).toBe(true);
    expect(defaults.fis_live.enabled).toBe(true);
    expect(defaults.vola_ussa.enabled).toBe(false);

    const volaOn = await checkFeedKillSwitch('vola_ussa', {
      redis: null,
      env: { FEED_ENABLED_VOLA: 'true' },
    });
    expect(volaOn.enabled).toBe(true);

    const redisPaused = await checkFeedKillSwitch('livetiming_com', {
      redis: {
        get: async <T = unknown>(k: string) =>
          (k === 'killswitch:feed:livetiming_com' ? 'false' : null) as T | null,
      },
      env: { FEED_ENABLED_LIVETIMING: 'true' },
    });
    expect(redisPaused.enabled).toBe(false);
    expect(redisPaused.source).toBe('redis');

    expect(buildAttributionUrl('alpinecanadalive', 'MEC26.230')).toContain('alpinecanadalive.org');
    expect(buildAttributionUrl('livetiming_com', '309223')).toContain('live-timing.com');
    expect(buildAttributionUrl('fis_live', '484')).toBe('https://live.fis-ski.com/lv-al0484.htm');
    expect(buildAttributionUrl('vola_ussa', 'r1')).toContain('vola.ussalivetiming.com');
  });
});

describe('Live-Timing Daily Board & Race Parsers (Real & E2E Fixtures)', () => {
  it('parses races_2026-04-11.txt and empty races_2026-11-16.txt boards', () => {
    const board = parseDailyRaces(readFix('races_2026-04-11.txt'), {
      raceDate: '2026-04-11',
    });
    expect(board.races.length).toBeGreaterThan(20);
    const msa = board.races.find((r) => r.lt_id === 309223);
    expect(msa).toBeDefined();
    expect(msa?.is_fis_points_race).toBe(true);
    expect(msa?.fis_codex).toBe('0484');

    const nastar = board.races.find((r) => r.lt_id === 309135);
    expect(nastar?.is_fis_points_race).toBe(false);

    const empty = parseDailyRaces(readFix('races_2026-11-16.txt'), {
      raceDate: '2026-11-16',
    });
    expect(empty.server_stamp).toBe('794867181.46792');
    expect(empty.races).toHaveLength(0);
  });

  it('parses aj_309223.txt exactly for Season 2026 and Season 2027 (Julian rank 12, 34.95 / 42.95)', () => {
    const bytes = readFix('aj_309223.txt');
    const r2026 = parseAjRaceBytes(bytes, '309223', { season: 2026, category: 'FIS' });
    expect(r2026.penalty.raw_calc).toBe(24.25);
    expect(r2026.penalty.applied_penalty).toBe(24.25);
    const julian2026 = r2026.racers.find((r) => r.fis_code === '6100596');
    expect(julian2026?.rank).toBe(12);
    expect(julian2026?.r1_ms).toBe(56960);
    expect(julian2026?.r2_ms).toBe(53670);
    expect(julian2026?.total_ms).toBe(110630);
    expect(julian2026?.race_points).toBe(10.7);
    expect(julian2026?.expected_fis_points).toBe(34.95);

    const r2027 = parseAjRaceBytes(bytes, '309223', { season: 2027, category: 'FIS' });
    expect(r2027.penalty.applied_penalty).toBe(32.25);
    const julian2027 = r2027.racers.find((r) => r.fis_code === '6100596');
    expect(julian2027?.expected_fis_points).toBe(42.95);
  });

  it('parses 1-run DH intermediates (aj_300126.txt), French weather-shortened (aj_309205.txt), C2 & NASTAR', () => {
    const dh = parseAjRaceBytes(readFix('aj_300126.txt'), '300126', { season: 2026 });
    expect(dh.num_runs).toBe(1);
    const kenzie = dh.racers.find((r) => r.bib === 3);
    expect(kenzie?.status).toBe('QLF');
    expect(kenzie?.total_ms).toBe(82110);
    expect(kenzie?.intermediates_cs.i11).toBe(615);
    expect(kenzie?.intermediates_cs.i12).toBe(4331);
    expect(kenzie?.speeds.sp11).toBeUndefined();

    const scarlett = dh.racers.find((r) => r.bib === 8);
    expect(scarlett?.speeds.sp11).toBe(97.21);

    const weatherShort = parseAjRaceBytes(readFix('aj_309205.txt'), '309205');
    expect(weatherShort.num_runs).toBe(1);
    const camille = weatherShort.racers.find((r) => r.bib === 3);
    expect(camille?.name).toBe('Médard, Camille');
    expect(camille?.status).toBe('QLF');
    expect(camille?.total_ms).toBe(95750);

    const c2 = parseAjRaceBytes(readFix('aj_club_304208.txt'), '304208');
    expect(c2.is_fis_points_race).toBe(false);
    expect(c2.racers.length).toBeGreaterThan(20);

    const nastar = parseAjRaceBytes(readFix('aj_nastar_309135.txt'), '309135');
    expect(nastar.is_fis_points_race).toBe(false);
    expect(nastar.racers.length).toBeGreaterThan(20);
  });

  it('handles sentinels, 3-run hNR=3, resort hHT=1/2 suppression, Art 4.4.6 tiebreak, and mojibake cleaning', () => {
    const s991 = parseAjRaceBytes(readE2eFix('aj_race_990001_sentinels.bin'), '990001');
    expect(s991.online).toBe(true);
    expect(s991.refresh_seconds).toBe(5);
    expect(s991.racers.some((r) => r.is_on_course)).toBe(true);

    const r3 = parseAjRaceBytes(readE2eFix('aj_race_990002_hnr3.bin'), '990002');
    expect(r3.num_runs).toBe(3);

    const hht1 = parseAjRaceBytes(readE2eFix('aj_race_990003_hht1.bin'), '990003');
    expect(hht1.hide_times_mode).toBe(1);
    expect(hht1.leader_time_ms).toBeNull();
    expect(hht1.penalty.status).toBe('HIDDEN');

    const hht2 = parseAjRaceBytes(readE2eFix('aj_race_990004_hht2.bin'), '990004');
    expect(hht2.hide_times_mode).toBe(2);
    expect(hht2.racers.every((r) => r.r1_ms === null)).toBe(true);

    const tie = parseAjRaceBytes(readE2eFix('aj_race_990005_tiebreak.bin'), '990005', {
      season: 2026,
      category: 'ANC',
    });
    expect(tie.penalty.raw_calc).toBe(11.36);
    expect(tie.penalty.applied_penalty).toBe(15.0);

    const latin1Accent = Buffer.from([0x4d, 0xe9, 0x64, 0x61, 0x72, 0x64]);
    expect(cleanLtText(decodeLtBytes(latin1Accent))).toBe('Médard');
  });
});

describe('FIS Live XML/PHP, Alpine Canada Live & VOLA USSA Zod Adapters', () => {
  it('parses FIS Live XML + phpUnserializeLt with UTF-8/ISO-8859-1 fallback', () => {
    expect(normalizeFisCodex('lv-al484.htm')).toBe('0484');

    const latin1Name = Buffer.from([0x43, 0xf4, 0x74, 0xe9]); // "Côté"
    const phpRaw = Buffer.concat([
      Buffer.from('a:2:{s:4:"name";s:4:"'),
      latin1Name,
      Buffer.from('";s:3:"bib";i:12;}'),
    ]);
    const unserialized = phpUnserializeLt(phpRaw) as Record<string, unknown>;
    expect(unserialized.name).toBe('Côté');
    expect(unserialized.bib).toBe(12);

    const xml = `
      <live>
        <eventname>Mont Garceau FIS SL</eventname>
        <discipline>SL</discipline>
        <gender>M</gender>
        <place>Mont Garceau</place>
        <category>FIS</category>
        <online>true</online>
        <competitor bib="1">
          <name>RACER, One</name><nation>CAN</nation><fiscode>6100596</fiscode>
          <fispoints>25.00</fispoints><time1>45.00</time1><time2>45.00</time2><totaltime>1:30.00</totaltime>
        </competitor>
        <competitor bib="2">
          <name>RACER, Two</name><nation>USA</nation><fiscode>6533238</fiscode>
          <fispoints>30.00</fispoints><time1>45.50</time1><time2>45.50</time2><totaltime>1:31.00</totaltime>
        </competitor>
        <competitor bib="3">
          <name>RACER, Three</name><nation>CAN</nation><fiscode>103857</fiscode>
          <fispoints>35.00</fispoints><time1>46.00</time1><time2>46.00</time2><totaltime>1:32.00</totaltime>
        </competitor>
      </live>
    `;
    const parsedXml = parseFisLiveMainXml(Buffer.from(xml, 'utf8'), '0484', { season: 2027 });
    expect(parsedXml.provider).toBe('fis_live');
    expect(parsedXml.attribution.url).toBe('https://live.fis-ski.com/lv-al0484.htm');
    expect(parsedXml.racers).toHaveLength(3);
    expect(parsedXml.penalty.applied_penalty).toBeGreaterThanOrEqual(23.0);
  });

  it('validates Alpine Canada Live JSON and VOLA USSA default-OFF kill switch', async () => {
    const aca = parseAcaPayload(
      {
        race_id: 'MEC26.230',
        name: 'Nor-Am Cup Panorama SL',
        discipline: 'SL',
        gender: 'M',
        category: 'NAC',
        competitors: [
          { bib: 1, name: 'ONE, A', nation: 'CAN', fis_points: 18.5, r1: '44.00', r2: '44.00' },
          { bib: 2, name: 'TWO, B', nation: 'USA', fis_points: 20.0, r1: '44.50', r2: '44.50' },
          { bib: 3, name: 'THREE, C', nation: 'CAN', fis_points: 22.0, r1: '45.00', r2: '45.00' },
        ],
      },
      'MEC26.230'
    );
    expect(aca.provider).toBe('alpinecanadalive');
    expect(aca.attribution.url).toContain('alpinecanadalive.org');
    expect(aca.racers[0].total_ms).toBe(88000);

    expect(() => parseAcaPayload({ wrong: true }, 'bad')).toThrow(FeedUpstreamError);

    let acaFetchCalls = 0;
    const acaFetched = await fetchAlpineCanadaLiveRace('MEC26.230', {
      killSwitchEnv: { FEED_ENABLED_ACA: 'true' },
      enrichFromDb: false,
      poller: new LiveSingleFlightPoller({ redis: null }),
      fetchFn: async () => {
        acaFetchCalls += 1;
        return new Response(
          JSON.stringify({
            race_id: 'MEC26.230',
            discipline: 'GS',
            competitors: [
              { bib: 1, name: 'A', r1: '50.00', r2: '50.00', fis_points: 20 },
              { bib: 2, name: 'B', r1: '50.50', r2: '50.50', fis_points: 22 },
              { bib: 3, name: 'C', r1: '51.00', r2: '51.00', fis_points: 25 },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      },
    });
    expect(acaFetchCalls).toBe(1);
    expect(acaFetched.data.race.discipline_code).toBe('GS');

    // VOLA default-OFF makes ZERO upstream requests
    let volaFetchCalls = 0;
    await expect(
      fetchVolaUssaRace('ussa-test', {
        killSwitchEnv: {},
        enrichFromDb: false,
        poller: new LiveSingleFlightPoller({ redis: null }),
        fetchFn: async () => {
          volaFetchCalls += 1;
          return new Response('{}');
        },
      })
    ).rejects.toThrow(FeedUpstreamError);
    expect(volaFetchCalls).toBe(0);

    const volaParsed = parseVolaPayload(
      {
        id: 'ussa-1',
        title: 'Western Region FIS SL',
        discipline: 'SL',
        results: [
          { bib: 1, name: 'X', run1: '40.00', run2: '40.00', fis_points: 25 },
          { bib: 2, name: 'Y', run1: '40.50', run2: '40.50', fis_points: 26 },
          { bib: 3, name: 'Z', run1: '41.00', run2: '41.00', fis_points: 27 },
        ],
      },
      'ussa-1'
    );
    expect(volaParsed.provider).toBe('vola_ussa');
    expect(volaParsed.attribution.host).toBe('vola.ussalivetiming.com');
  });

  it('routes all 4 timing adapters through safeFetchAllowlistedFeed and blocks private DNS IPs before fetching', async () => {
    let fetchCalls = 0;
    const blockingFetch: typeof fetch = async () => {
      fetchCalls += 1;
      return new Response('{}', { status: 200 });
    };
    const privateDns = async () => [{ address: '169.254.169.254' }];

    await expect(
      fetchAlpineCanadaLiveRace('MEC26.230', {
        killSwitchEnv: { FEED_ENABLED_ACA: 'true' },
        enrichFromDb: false,
        poller: new LiveSingleFlightPoller({ redis: null }),
        dnsLookupFn: privateDns,
        fetchFn: blockingFetch,
      })
    ).rejects.toThrow(FeedUpstreamError);

    await expect(
      fetchLiveTimingRace('309223', {
        killSwitchEnv: { FEED_ENABLED_LT: 'true' },
        enrichFromDb: false,
        poller: new LiveSingleFlightPoller({ redis: null }),
        dnsLookupFn: async () => [{ address: '127.0.0.1' }],
        fetchFn: blockingFetch,
      })
    ).rejects.toThrow(FeedUpstreamError);

    await expect(
      fetchLiveTimingDailyBoard({
        date: '2026-12-15',
        killSwitchEnv: { FEED_ENABLED_LT: 'true' },
        poller: new LiveSingleFlightPoller({ redis: null }),
        dnsLookupFn: privateDns,
        fetchFn: blockingFetch,
      })
    ).rejects.toThrow(FeedUpstreamError);

    await expect(
      fetchFisLiveRace('0484', {
        killSwitchEnv: { FEED_ENABLED_FIS: 'true' },
        enrichFromDb: false,
        poller: new LiveSingleFlightPoller({ redis: null }),
        dnsLookupFn: privateDns,
        fetchFn: blockingFetch,
      })
    ).rejects.toThrow(FeedUpstreamError);

    await expect(
      fetchVolaUssaRace('ussa-ssrf-test', {
        killSwitchEnv: { FEED_ENABLED_VOLA: 'true' },
        enrichFromDb: false,
        poller: new LiveSingleFlightPoller({ redis: null }),
        dnsLookupFn: privateDns,
        fetchFn: blockingFetch,
      })
    ).rejects.toThrow(FeedUpstreamError);

    expect(fetchCalls).toBe(0);
  });

  it('namespaces live race single-flight cache keys by season and category without cross-season poisoning', async () => {
    const ajBytes = readFix('aj_309223.txt');
    const sharedPoller = new LiveSingleFlightPoller({ redis: null });
    let upstreamFetches = 0;
    const mockFetch: typeof fetch = async () => {
      upstreamFetches += 1;
      return new Response(new Uint8Array(ajBytes), {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=iso-8859-1' },
      });
    };
    const publicDns = async () => [{ address: '93.184.216.34' }];

    const r2026 = await fetchLiveTimingRace('309223', {
      season: 2026,
      category: 'FIS',
      killSwitchEnv: { FEED_ENABLED_LT: 'true' },
      enrichFromDb: false,
      poller: sharedPoller,
      dnsLookupFn: publicDns,
      fetchFn: mockFetch,
    });
    expect(r2026.data.penalty.adder).toBe(0);
    expect(r2026.data.penalty.applied_penalty).toBe(24.25);

    const r2027 = await fetchLiveTimingRace('309223', {
      season: 2027,
      category: 'FIS',
      killSwitchEnv: { FEED_ENABLED_LT: 'true' },
      enrichFromDb: false,
      poller: sharedPoller,
      dnsLookupFn: publicDns,
      fetchFn: mockFetch,
    });
    expect(r2027.cacheStatus).toBe('MISS_FETCHED');
    expect(r2027.data.penalty.adder).toBe(8);
    expect(r2027.data.penalty.applied_penalty).toBe(32.25);
    expect(upstreamFetches).toBe(2);
  });
});

