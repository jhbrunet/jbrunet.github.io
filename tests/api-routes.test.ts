import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { GET as getHealth } from '@/app/api/hub/health/route';
import { GET as getFisRulesJson } from '@/app/api/fis-rules.json/route';
import { GET as getRaces } from '@/app/api/hub/races/route';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_DISCIPLINES,
  DEFAULT_HEADER,
} from '@/lib/fis/math';
import { GET as getLatestDate } from '@/app/api/hub/races/latest-date/route';
import { GET as getFeedRoute } from '@/app/api/hub/feeds/[provider]/[...raceId]/route';
import { GET as getFisRaceRoute } from '@/app/api/hub/fis/race/[raceId]/route';
import { GET as getAthletesSearch } from '@/app/api/hub/athletes/search/route';
import { GET as getInternalAthletes } from '@/app/api/internal/athletes/route';
import { GET as getInterest, POST as postInterest } from '@/app/api/hub/interest/route';
import { POST as postCalcPenalty } from '@/app/api/hub/calc/penalty/route';
import { POST as postCalcTarget } from '@/app/api/hub/calc/target/route';
import { POST as postCalcListSim } from '@/app/api/hub/calc/list-sim/route';
import { handlePasteUrlPost } from '@/lib/feeds/pasteUrl';
import {
  getCachedAthleteLookup,
  setCachedAthleteLookup,
} from '@/lib/server/athleteLookupCache';

describe('Migrated Next.js TypeScript /api/hub/* Route Handlers', () => {
  it('returns health telemetry for 4 NA feeds only with noindex header', async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.legacy_python_retired).toBe(true);
    expect(body.allowed_providers).toEqual([
      'alpinecanadalive',
      'livetiming_com',
      'fis_live',
      'vola_ussa',
    ]);
  });

  it('returns YYYY-MM-DD latest-date payload', async () => {
    const res = await getLatestDate();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('computes penalty, target time, and list-sim accurately and validates errors', async () => {
    const penRes = await postCalcPenalty(
      new Request('http://localhost/api/hub/calc/penalty', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          discipline: 'GS',
          category: 'FIS',
          season: 2027,
          sum_a: 143.1,
          sum_b: 121.95,
          sum_c: 22.6,
        }),
      })
    );
    expect(penRes.status).toBe(200);
    const penJson = await penRes.json();
    expect(penJson.raw).toBe(24.25);
    expect(penJson.applied).toBe(32.25);

    const targetRes = await postCalcTarget(
      new Request('http://localhost/api/hub/calc/target', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          discipline: 'GS',
          leader_time_ms: 109470,
          penalty: 24.25,
          target_fis_points: 34.95,
          run1_ms: 56960,
        }),
      })
    );
    expect(targetRes.status).toBe(200);
    const targetJson = await targetRes.json();
    expect(targetJson.target_time_display).toBe('1:50.63');
    expect(targetJson.run2_needed_ms).toBe(53670);

    const simRes = await postCalcListSim(
      new Request('http://localhost/api/hub/calc/list-sim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          discipline: 'GS',
          season: 2027,
          results: [42.95, 54.35],
        }),
      })
    );
    expect(simRes.status).toBe(200);
    const simJson = await simRes.json();
    expect(simJson.simulated_points).toBe(58.38);
    expect(simJson.penalty_flag).toBe('^');

    const badDisc = await postCalcPenalty(
      new Request('http://localhost/api/hub/calc/penalty', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ discipline: 'INVALID', sum_a: 10, sum_b: 10, sum_c: 0 }),
      })
    );
    expect(badDisc.status).toBe(422);
  });

  it('rejects unsupported feed providers (404) and returns 503 attribution when VOLA is paused', async () => {
    const unknownRes = await getFeedRoute(
      new Request('http://localhost/api/hub/feeds/unsupported_provider/123'),
      { params: Promise.resolve({ provider: 'unsupported_provider', raceId: ['123'] }) }
    );
    expect(unknownRes.status).toBe(404);

    // Explicitly verify default-OFF paused behavior through handlePasteUrlPost with empty env
    const pastedPaused = await handlePasteUrlPost(
      new Request('http://localhost/api/hub/paste-url', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '198.51.100.11',
        },
        body: JSON.stringify({ url: 'https://vola.ussalivetiming.com/race/ussa-101' }),
      }),
      {
        dnsLookupFn: async () => [{ address: '93.184.216.34' }],
        killSwitchEnv: {},
      }
    );
    expect(pastedPaused.status).toBe(503);
    const pausedJson = await pastedPaused.json();
    expect(pausedJson.paused).toBe(true);
    expect(pausedJson.attribution.url).toContain('vola.ussalivetiming.com');
  });

  it('enforces SSRF guards and loads valid pasted URLs in handlePasteUrlPost', async () => {
    const badHost = await handlePasteUrlPost(
      new Request('http://localhost/api/hub/paste-url', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.12' },
        body: JSON.stringify({ url: 'https://evil-host.example/race?r=123' }),
      })
    );
    expect(badHost.status).toBe(400);

    const privateDns = await handlePasteUrlPost(
      new Request('http://localhost/api/hub/paste-url', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.13' },
        body: JSON.stringify({ url: 'https://www.live-timing.com/race2.php?r=309223' }),
      }),
      {
        dnsLookupFn: async () => [{ address: '127.0.0.1' }],
      }
    );
    expect(privateDns.status).toBe(403);

    const validNoFetch = await handlePasteUrlPost(
      new Request('http://localhost/api/hub/paste-url', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.14' },
        body: JSON.stringify({
          url: 'https://www.live-timing.com/race2.php?r=309223',
          resolve_live: false,
        }),
      }),
      {
        dnsLookupFn: async () => [{ address: '93.184.216.34' }],
        killSwitchEnv: { FEED_ENABLED_LIVETIMING: 'true' },
      }
    );
    expect(validNoFetch.status).toBe(200);
    const validJson = await validNoFetch.json();
    expect(validJson.ok).toBe(true);
    expect(validJson.provider).toBe('livetiming_com');
    expect(validJson.race_id).toBe('309223');
    expect(validJson.attribution.url).toContain('live-timing.com');
  });

  it('serves zero-scrape 404 attribution on unarchived FIS races & strips PII in athlete search', async () => {
    const fisRes = await getFisRaceRoute(
      new Request('http://localhost/api/hub/fis/race/130671'),
      { params: Promise.resolve({ raceId: '130671' }) }
    );
    if (fisRes.status === 404) {
      const body = await fisRes.json();
      expect(body.scraping_disabled).toBe(true);
      expect(body.fis_results_url).toContain('fis-ski.com');
    } else {
      expect(fisRes.status).toBe(200);
    }

    const searchRes = await getAthletesSearch(
      new Request('http://localhost/api/hub/athletes/search?q=a', {
        headers: { 'x-forwarded-for': '198.51.100.15' },
      })
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.headers.get('x-robots-tag')).toContain('noindex');
    const searchJson = await searchRes.json();
    expect(searchJson.athletes).toEqual([]);
  });

  it('handles zero-PII interest vote/unvote and rejects PII payloads (migrated from test_interest.py)', async () => {
    const getRes = await getInterest(
      new NextRequest('http://localhost/api/hub/interest')
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('cache-control')).toContain('no-store');
    const getBody = await getRes.json();
    expect(getBody.ok).toBe(true);

    const piiRes = await postInterest(
      new NextRequest('http://localhost/api/hub/interest', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.16' },
        body: JSON.stringify({
          topic_id: 'private-on-snow',
          action: 'vote',
          email: 'user@example.com',
        }),
      })
    );
    expect(piiRes.status).toBe(422);

    const badTopic = await postInterest(
      new NextRequest('http://localhost/api/hub/interest', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.17' },
        body: JSON.stringify({ topic_id: 'fake-product', action: 'vote' }),
      })
    );
    expect(badTopic.status).toBe(422);
  });

  it('honors ?before=YYYY-MM-DD and excludes future dates on /api/hub/races/latest-date', async () => {
    const todayEastern = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const defaultRes = await getLatestDate(
      new Request('http://localhost/api/hub/races/latest-date')
    );
    expect(defaultRes.status).toBe(200);
    const defaultBody = await defaultRes.json();
    expect(defaultBody.ok).toBe(true);
    expect(defaultBody.date <= todayEastern).toBe(true);
    expect(defaultBody.date).not.toBe('2027-04-29');

    const beforeRes = await getLatestDate(
      new Request('http://localhost/api/hub/races/latest-date?before=2026-12-10')
    );
    expect(beforeRes.status).toBe(200);
    const beforeBody = await beforeRes.json();
    expect(beforeBody.ok).toBe(true);
    expect(beforeBody.date <= todayEastern).toBe(true);
    expect(beforeBody.date <= '2026-12-10').toBe(true);
    if (beforeBody.source === 'postgres') {
      expect(beforeBody.date < '2026-12-10').toBe(true);
    }

    const futureBeforeRes = await getLatestDate(
      new Request('http://localhost/api/hub/races/latest-date?before=2027-06-01')
    );
    expect(futureBeforeRes.status).toBe(200);
    const futureBeforeBody = await futureBeforeRes.json();
    expect(futureBeforeBody.date <= todayEastern).toBe(true);

    const invalidRes = await getLatestDate(
      new Request('http://localhost/api/hub/races/latest-date?before=not-a-date')
    );
    expect(invalidRes.status).toBe(400);

    const invalidCalendarLatest = await getLatestDate(
      new Request('http://localhost/api/hub/races/latest-date?before=2026-99-99')
    );
    expect(invalidCalendarLatest.status).toBe(400);

    const invalidCalendarRaces = await getRaces(
      new Request('http://localhost/api/hub/races?date=2026-99-99')
    );
    expect(invalidCalendarRaces.status).toBe(400);
  });

  it('isolates athleteLookupCache keys across internal vs hub namespaces and strips PII on /api/internal/athletes', async () => {
    const suffix = `brunet_c085_test:${Date.now()}`;
    await setCachedAthleteLookup(
      '0',
      suffix,
      [
        {
          fis_code: '6100596',
          full_name: 'INTERNAL ORDER',
          gender: 'M',
          nation: 'CAN',
          sl_pts: 24.25,
          sl_rank: 1,
          gs_pts: 26.5,
          gs_rank: 2,
          sg_pts: null,
          sg_rank: null,
          dh_pts: null,
          dh_rank: null,
          ac_pts: null,
          ac_rank: null,
        },
      ],
      'internal'
    );
    await setCachedAthleteLookup(
      '0',
      suffix,
      [
        {
          fis_code: '1000001',
          full_name: 'HUB ORDER',
          gender: 'M',
          nation: 'USA',
          sl_pts: 55.0,
          sl_rank: 20,
          gs_pts: null,
          gs_rank: null,
          sg_pts: null,
          sg_rank: null,
          dh_pts: null,
          dh_rank: null,
          ac_pts: null,
          ac_rank: null,
        },
      ],
      'hub'
    );

    const internalRead = await getCachedAthleteLookup(suffix, 'internal');
    const hubRead = await getCachedAthleteLookup(suffix, 'hub');
    expect(internalRead.hit?.[0]?.full_name).toBe('INTERNAL ORDER');
    expect(hubRead.hit?.[0]?.full_name).toBe('HUB ORDER');

    const shortRes = await getInternalAthletes(
      new NextRequest('http://localhost/api/internal/athletes?q=ab', {
        headers: { 'x-forwarded-for': '198.51.100.31' },
      })
    );
    expect(shortRes.status).toBe(400);

    const okRes = await getInternalAthletes(
      new NextRequest('http://localhost/api/internal/athletes?q=6100596', {
        headers: { 'x-forwarded-for': '198.51.100.32' },
      })
    );
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    expect(body.ok).toBe(true);
    expect(body.attribution_url).toContain('fis-ski.com');
    const raw = JSON.stringify(body.athletes);
    expect(raw).not.toContain('birth_year');
    expect(raw).not.toContain('"club"');
  });

  it('serves read-only zero-PII /api/fis-rules.json matching src/lib/fis/math.ts constants', async () => {
    const res = await getFisRulesJson();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe(
      'public, s-maxage=86400, stale-while-revalidate=604800'
    );
    expect(res.headers.get('x-robots-tag')).toBe(
      'noindex, nofollow, noarchive'
    );

    const body = await res.json();
    expect(body.season).toBe(DEFAULT_HEADER.season);
    expect(body.rules_edition).toBe(DEFAULT_HEADER.rules_edition);
    expect(body.z_value).toBe(0);
    expect(body.default_adder).toBe(8);
    expect(body.zero_pii).toBe(true);
    expect(body.rounding.method).toBe('ROUND_HALF_UP');
    expect(body.formulas.adder_order).toBe('applied_before_category_floor');
    expect(body.sync_cadence.points_sync_cron_utc).toBe('0 6 * * 3');
    expect(body.sync_cadence.calendar_sync_cron_utc).toBe('0 4 * * *');

    for (const [code, disc] of Object.entries(DEFAULT_DISCIPLINES)) {
      expect(body.disciplines[code].f_value).toBe(disc.f_value);
      expect(body.disciplines[code].max_points).toBe(disc.max_points);
      expect(body.disciplines[code].double_max).toBe(disc.double_max);
    }

    const tiers = Object.fromEntries(
      body.category_tiers.map((t: { tier: string; min_penalty: number; adder_2027: number }) => [
        t.tier,
        t,
      ])
    );
    expect(tiers.L0.min_penalty).toBe(0);
    expect(tiers.L0.adder_2027).toBe(0);
    expect(tiers.L1.min_penalty).toBe(15);
    expect(tiers.L1.adder_2027).toBe(0);
    expect(tiers['L1-EQUA'].min_penalty).toBe(23);
    expect(tiers['L1-EQUA'].adder_2027).toBe(0);
    expect(tiers.L2.min_penalty).toBe(20);
    expect(tiers.L2.adder_2027).toBe(8);
    expect(tiers.L3.min_penalty).toBe(23);
    expect(tiers.L3.adder_2027).toBe(8);
    expect(tiers['L3-CHL'].min_penalty).toBe(40);
    expect(tiers['L3-CHL'].adder_2027).toBe(8);
    expect(tiers.L4.min_penalty).toBe(60);
    expect(tiers.L4.adder_2027).toBe(8);

    expect(body.categories).toEqual(DEFAULT_CATEGORIES);

    const raw = JSON.stringify(body);
    expect(raw).not.toMatch(/birth_?year|birth_?date|6100596|Julian|\bclub\b|\bficr\b/i);
  });
});

