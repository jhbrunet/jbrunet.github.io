import { describe, expect, it } from 'vitest';
import { POST as postVitals } from '@/app/api/internal/vitals/route';
import type { NormalizedRacer } from '@/components/hub/raceTelemetryUtils';
import {
  buildCalcDeepLinkHref,
  parseCalcDeepLinkParams,
} from '@/lib/calcDeepLink';
import {
  computeRun1DoubledMap,
  matchesTeamRoster,
  queryRaceSheet,
  type TeamRosterPin,
} from '@/lib/timing/timingEngine';
import { yieldToMain } from '@/lib/yieldToMain';

function makeRacer(idx: number): NormalizedRacer {
  const rank = idx <= 120 ? idx : null;
  const r1Ms = idx <= 135 ? 50_000 + idx * 120 : null;
  const r2Ms = idx <= 120 ? 51_000 + idx * 110 : null;
  const totalMs = r1Ms !== null && r2Ms !== null ? r1Ms + r2Ms : null;
  const startPts = 12 + idx * 0.45;
  const racePts =
    rank !== null ? Number((((totalMs! / 101_230) - 1) * 1010).toFixed(2)) : null;
  const expPts = racePts !== null ? Number((racePts + 18.5).toFixed(2)) : null;
  const club = idx % 3 === 0 ? 'MONT STE-ANNE' : idx % 3 === 1 ? 'ORFORD' : 'TREMBLANT';
  const nation = idx % 5 === 0 ? 'USA' : 'CAN';
  const fisCode = String(6100000 + idx);
  return {
    rowKey: `row-${idx}`,
    pinToken: `fis:${fisCode}`,
    bib: idx,
    name: `ATHLETE ${String(idx).padStart(3, '0')}`,
    nation,
    club,
    fisCode,
    rank,
    displayRank: rank,
    r1Display: r1Ms !== null ? `0:${(r1Ms / 1000).toFixed(2)}` : '',
    r1Ms,
    r1Rank: r1Ms !== null ? idx : null,
    r1DiffMs: r1Ms !== null ? r1Ms - 50_120 : null,
    r1DiffDisplay: r1Ms !== null ? `+${((r1Ms - 50_120) / 1000).toFixed(2)}` : '',
    r2Display: r2Ms !== null ? `0:${(r2Ms / 1000).toFixed(2)}` : '',
    r2Ms,
    r2Rank: r2Ms !== null ? idx : null,
    r2DiffMs: r2Ms !== null ? r2Ms - 51_110 : null,
    r2DiffDisplay: r2Ms !== null ? `+${((r2Ms - 51_110) / 1000).toFixed(2)}` : '',
    r3Display: '',
    r3Ms: null,
    r3Rank: null,
    r3DiffMs: null,
    r3DiffDisplay: '',
    intermediates: [],
    speeds: [],
    totalDisplay:
      totalMs !== null
        ? `1:${((totalMs - 60_000) / 1000).toFixed(2)}`
        : '',
    totalMs,
    diffMs: totalMs !== null ? totalMs - 101_230 : null,
    diffDisplay: totalMs !== null ? `+${((totalMs - 101_230) / 1000).toFixed(2)}` : '',
    status: idx > 135 ? 'DNS1' : idx > 120 ? 'DNF2' : 'QLF',
    isOnCourse: idx === 122,
    elapsedLiveMs: idx === 122 ? 12_400 : null,
    isDnfDnsDsq: idx > 120 && idx !== 122,
    rankDelta: idx <= 10 ? 2 : null,
    rankDeltaSource: idx <= 10 ? 'r1' : null,
    rankDeltaBaseline: idx <= 10 ? idx + 2 : null,
    startPts,
    racePts,
    expPts,
    ptsDelta: expPts !== null ? Number((expPts - startPts).toFixed(2)) : null,
    pts2027: null,
    signature: `${idx}`,
  };
}

describe('C08 Timing Engine, Roster Pinning, Doubled Run 1 & Deep Links', () => {
  const racers150 = Array.from({ length: 150 }, (_, i) => makeRacer(i + 1));
  const rosters: TeamRosterPin[] = [
    {
      id: 'roster-msa',
      name: 'MSA Club',
      fisCodes: ['6100001'],
      clubMatch: 'MONT STE-ANNE',
      active: true,
      updatedAt: 1,
    },
    {
      id: 'roster-off',
      name: 'Inactive Roster',
      fisCodes: [],
      clubMatch: 'TREMBLANT',
      active: false,
      updatedAt: 1,
    },
  ];

  it('filters, matches active rosters, and sorts 150-racer sheet deterministically', () => {
    const msaOnly = queryRaceSheet(racers150, {
      search: '',
      statusFilter: 'ALL',
      sortKey: 'rank',
      sortDir: 'asc',
      activeOnCourseKeys: ['row-122'],
      pinnedOnly: true,
      pinnedTokens: [],
      myFisCode: '6100005',
      rosters,
      run1Doubled: false,
      fValue: 1010,
      penaltyValue: 18.5,
    });

    // Bib 1 (explicit fisCode in roster), Bib 5 (myFisCode), and every bib % 3 === 0 (50 clubs)
    expect(msaOnly.orderedKeys).toContain('row-1');
    expect(msaOnly.orderedKeys).toContain('row-5');
    expect(msaOnly.orderedKeys).toContain('row-3');
    expect(msaOnly.orderedKeys).not.toContain('row-2');
    expect(msaOnly.matchedRosterIds['row-3']).toEqual(['roster-msa']);
    expect(msaOnly.matchedRosterIds['row-2']).toBeUndefined();

    const searchRes = queryRaceSheet(racers150, {
      search: 'ATHLETE 042',
      statusFilter: 'ALL',
      sortKey: 'bib',
      sortDir: 'desc',
      activeOnCourseKeys: [],
      pinnedOnly: false,
      pinnedTokens: [],
      myFisCode: '',
      rosters,
      run1Doubled: false,
      fValue: 1010,
      penaltyValue: 18.5,
    });
    expect(searchRes.orderedKeys).toEqual(['row-42']);
  });

  it('matches nation/club filters case-insensitively', () => {
    const r = makeRacer(7); // ORFORD, CAN
    expect(
      matchesTeamRoster(r, [
        {
          id: 'r-orford',
          name: 'Orford',
          fisCodes: [],
          clubMatch: 'orford',
          active: true,
          updatedAt: 1,
        },
        {
          id: 'r-usa',
          name: 'USA',
          fisCodes: [],
          nationMatch: 'usa',
          active: true,
          updatedAt: 1,
        },
      ])
    ).toEqual(['r-orford']);
  });

  it('computes RUN 1 ESTIMATE · DOUBLED with ROUND_HALF_UP points and T0 × 2 leader', () => {
    const doubled = computeRun1DoubledMap(racers150.slice(0, 5), 1010, 20);
    // Fastest Run 1 is bib 1 -> r1Ms = 50,120 -> doubled = 100,240ms = 1:40.24
    expect(doubled.doubledLeaderMs).toBe(100_240);
    expect(doubled.doubledLeaderDisplay).toBe('1:40.24');

    const leader = doubled.estimates['row-1'];
    expect(leader.estTotalDisplay).toBe('1:40.24');
    expect(leader.estRacePts).toBe(0);
    expect(leader.estExpPts).toBe(20);

    // Bib 2: r1Ms = 50,240 -> doubled = 100,480 -> ((100480 / 100240) - 1) * 1010 = 2.418196 -> 2.42
    const second = doubled.estimates['row-2'];
    expect(second.estDiffMs).toBe(240);
    expect(second.estRacePts).toBe(2.42);
    expect(second.estExpPts).toBe(22.42);
  });

  it('builds and parses EN & FR calculator Run 2 deep links safely', () => {
    const enHref = buildCalcDeepLinkHref('en', {
      disc: 'GS',
      t0: '1:50.63',
      pen: '24.85',
      r1: '55.12',
      target: '34.95',
      est: 'r1x2',
    });
    expect(enHref).toBe(
      '/fis-points-calculator?disc=GS&t0=1%3A50.63&pen=24.85&r1=55.12&target=34.95&est=r1x2'
    );

    const frHref = buildCalcDeepLinkHref('fr', {
      disc: 'SL',
      t0: '1:32,40',
      pen: '18,50',
      r1: '46,10',
    });
    expect(frHref.startsWith('/calculateur-points-fis?')).toBe(true);

    const parsed = parseCalcDeepLinkParams(
      new URLSearchParams(frHref.split('?')[1])
    );
    expect(parsed).toEqual({
      disc: 'SL',
      t0: '1:32.40',
      pen: '18.50',
      r1: '46.10',
      target: undefined,
      isRun1Doubled: false,
    });

    expect(
      parseCalcDeepLinkParams(new URLSearchParams('disc=INVALID&t0=abc'))
    ).toBeNull();
  });

  it('resolves yieldToMain smoothly without throwing', async () => {
    await expect(yieldToMain()).resolves.toBeUndefined();
  });
});

describe('Cookieless /api/internal/vitals POST handler', () => {
  it('accepts strict Web Vital payloads and returns 204 no-store noindex', async () => {
    const res = await postVitals(
      new Request('http://localhost/api/internal/vitals', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.55',
        },
        body: JSON.stringify({
          name: 'INP',
          value: 28,
          rating: 'good',
          path: '/hub',
          navType: 'navigate',
        }),
      })
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('rejects unknown/PII extra fields and invalid metric payloads with 400', async () => {
    const badExtra = await postVitals(
      new Request('http://localhost/api/internal/vitals', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.56',
        },
        body: JSON.stringify({
          name: 'LCP',
          value: 800,
          rating: 'good',
          path: '/hub',
          email: 'leak@example.com',
        }),
      })
    );
    expect(badExtra.status).toBe(400);

    const badPath = await postVitals(
      new Request('http://localhost/api/internal/vitals', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.57',
        },
        body: JSON.stringify({
          name: 'CLS',
          value: 0,
          rating: 'good',
          path: '/hub?secret=123',
        }),
      })
    );
    expect(badPath.status).toBe(400);
  });
});
