import { describe, expect, it } from 'vitest';
import { POST as postListSim } from '@/app/api/hub/calc/list-sim/route';
import { GET as getHealth } from '@/app/api/hub/health/route';
import { GET as getLiveRace } from '@/app/api/hub/races/[ltId]/live/route';
import { PRIVACY_POLICY_COPY } from '@/data/legalData';
import { parseAcaPayload } from '@/lib/feeds/adapters/alpineCanadaLive';
import { parseFisLiveMainXml } from '@/lib/feeds/adapters/fisLive';
import { parseAjRaceBytes } from '@/lib/feeds/adapters/liveTimingCom';
import { parseVolaPayload } from '@/lib/feeds/adapters/volaUssa';
import { RaceNotCoveredError } from '@/lib/feeds/singleFlightLive';
import { isCjpRace, isFisPointsRace, isHubRace, simulateNextList } from '@/lib/fis/math';
import {
  computeRacePointsLocal,
  parseScoreList,
  parseTypedTimeToMs,
  simulateNextListLocal,
  solveNextRacesNeeded,
} from '@/lib/fisMathClient';
import { buildFisListZipUrl, estimateFisList } from '@/lib/server/fisPointsParser';

describe('Next UI/UX Audit Regression Suite (6 Critical Items)', () => {
  it('1. Refuses youth/club/NASTAR/masters races and returns zero children names', async () => {
    // Explicit C2 / N query param -> immediate HTTP 404 race_not_covered with no names
    for (const src of ['C2', 'N']) {
      const res = await getLiveRace(
        new Request(`http://localhost/api/hub/races/304208/live?source_type=${src}`),
        { params: Promise.resolve({ ltId: '304208' }) }
      );
      expect(res.status).toBe(404);
      const body = await res.json();
      expect(body.ok).toBe(false);
      expect(body.error).toBe('race_not_covered');
      expect(body.racers).toBeUndefined();
    }

    // Youth U16/U14/Whistler Cup payloads across Live-Timing, ACA Live, VOLA USSA, and FIS Live
    const u16Stream = Buffer.from(
      '1=0=1000.0=N=30|clearC|hNR=0|hN=U=Whistler Cup U16 Slalom|hT=Slalom=Women|hC=CAN=BC|hR=Whistler|hST=4/11/2026 9:00 AM|hID=999001|hE|b=1|m=CHILD, Secret|t=CAN|r1=45.00=45000|tt=45.00|endC|',
      'utf8'
    );
    expect(() => parseAjRaceBytes(u16Stream, '999001', { requireFisOrCjp: true })).toThrow(
      RaceNotCoveredError
    );

    const u14Aca = {
      race_id: 'ACA-U14',
      name: 'Provincial U14 Giant Slalom',
      discipline: 'GS',
      gender: 'M',
      category: 'U14',
      competitors: [{ bib: 1, name: 'CHILD, Secret', r1: '50.00', total: '50.00' }],
    };
    expect(() => parseAcaPayload(u14Aca, 'ACA-U14')).toThrow(RaceNotCoveredError);

    const u16Vola = {
      id: 'VOLA-U16',
      title: 'U16 Western Region Qualifier',
      discipline: 'SL',
      gender: 'W',
      category: 'CHI',
      results: [{ bib: 1, name: 'CHILD, Secret', run1: '45.00', total: '45.00' }],
    };
    expect(() => parseVolaPayload(u16Vola, 'VOLA-U16')).toThrow(RaceNotCoveredError);

    const chiXml = Buffer.from(
      '<live><eventname>Children International Cup</eventname><discipline>SL</discipline><gender>M</gender><category>CHI</category><competitor bib="1"><name>CHILD, Secret</name><nation>CAN</nation><totaltime>45.00</totaltime></competitor></live>',
      'utf8'
    );
    expect(() => parseFisLiveMainXml(chiXml, '9999')).toThrow(RaceNotCoveredError);
  });

  it('2. Covers FIS and CJP races only: CJP shows times & ranks with zero FIS points', () => {
    expect(isCjpRace({ sourceType: 'U', raceName: 'CJP Mont Garceau GS' })).toBe(true);
    expect(isFisPointsRace({ sourceType: 'U', raceName: 'CJP Mont Garceau GS' })).toBe(false);
    expect(isHubRace({ sourceType: 'U', raceName: 'CJP Mont Garceau GS' })).toBe(true);
    expect(isHubRace({ sourceType: 'U', raceName: 'U14 Club Race' })).toBe(false);
    expect(isHubRace({ sourceType: 'U', fisCodex: '7197', raceName: 'Coupe Quebec FIS', discipline: 'Snowboardcross' })).toBe(false);

    const cjpStream = Buffer.from(
      '1=0=1000.0=N=30|clearC|hNR=0|hN=U=CJP Mont Garceau GS|hT=Giant Slalom=Men|hC=CAN=QC|hR=Mont Garceau|hST=1/18/2026 9:30 AM|hID=999002|hE|' +
        'b=1|m=RACER, First|t=CAN|r1=50.00=50000|r2=50.00=50000|tt=1:40.00|' +
        'b=2|m=RACER, Second|t=CAN|r1=50.50=50500|r2=50.50=50500|tt=1:41.00|endC|',
      'utf8'
    );
    const parsed = parseAjRaceBytes(cjpStream, '999002', { requireFisOrCjp: true });
    expect(parsed.is_fis_points_race).toBe(false);
    expect(parsed.race.category).toBe('CJP');
    expect(parsed.penalty.status).toBe('NON_FIS');
    expect(parsed.penalty.applied_penalty).toBeNull();
    expect(parsed.penalty.provisional_calc).toBeNull();
    expect(parsed.racers).toHaveLength(2);
    expect(parsed.racers[0].rank).toBe(1);
    expect(parsed.racers[0].total_ms).toBe(100000);
    expect(parsed.racers[1].rank).toBe(2);
    expect(parsed.racers[1].total_ms).toBe(101000);
    expect(parsed.racers.every((r) => r.race_points === null && r.expected_fis_points === null)).toBe(
      true
    );
  });

  it('3. Reads typed times (14000 & 14100 -> 34.95) and enforces base-points rule on client & API', async () => {
    expect(parseTypedTimeToMs('14000')).toBe(100_000);
    expect(parseTypedTimeToMs('14100')).toBe(101_000);
    expect(parseTypedTimeToMs('140')).toBeNull();

    const quick = computeRacePointsLocal({
      discipline: 'GS',
      leaderDisplay: '14000',
      racerDisplay: '14100',
      penalty: 24.85,
    });
    expect(quick?.totalFisPoints).toBe(34.95);

    // Base points held until all 3 SL/GS results are in and beat them
    const heldClient = simulateNextListLocal({
      discipline: 'GS',
      season: 2027,
      results: [42.95, 54.35],
      currentListPoints: 58.38,
      hasBasePoints: true,
    });
    expect(heldClient.simulated_points).toBe(58.38);
    expect(heldClient.base_points_held).toBe(true);
    expect(heldClient.penalty_flag).toBe('*');

    const heldServer = simulateNextList({
      discipline: 'GS',
      season: 2027,
      results: [42.95, 54.35],
      current_list_points: 58.38,
      has_base_points: true,
    });
    expect(heldServer.simulated_points).toBe(58.38);
    expect(heldServer.base_points_held).toBe(true);

    // API route honors has_base_points=true vs has_base_points=false
    const resHeld = await postListSim(
      new Request('http://localhost/api/hub/calc/list-sim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          discipline: 'GS',
          season: 2027,
          results: [42.95, 54.35],
          current_list_points: 60.0,
        }),
      })
    );
    expect(resHeld.status).toBe(200);
    const jsonHeld = await resHeld.json();
    expect(jsonHeld.simulated_points).toBe(60.0);
    expect(jsonHeld.base_points_held).toBe(true);

    const resNoBase = await postListSim(
      new Request('http://localhost/api/hub/calc/list-sim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          discipline: 'GS',
          season: 2027,
          results: [42.95, 54.35],
          current_list_points: 60.0,
          has_base_points: false,
        }),
      })
    );
    expect(resNoBase.status).toBe(200);
    const jsonNoBase = await resNoBase.json();
    expect(jsonNoBase.simulated_points).toBe(58.38);
    expect(jsonNoBase.delta_vs_current).toBe(-1.62);
    expect(jsonNoBase.base_points_held).toBe(false);

    // Reverse solver covers multiple needed races when base points are held
    expect(
      solveNextRacesNeeded({
        discipline: 'GS',
        season: 2027,
        results: [40],
        currentListPoints: 58.38,
        target: 45,
      })
    ).toEqual({ state: 'achievable', races: 2, score: 47.5 });
  });

  it('4. Next-list simulator keeps every score when several are entered at once', () => {
    const parsed = parseScoreList('42.5, 38.1, 45.0');
    expect(parsed).toEqual({ scores: [42.5, 38.1, 45], unread: [] });

    const parsedFr = parseScoreList('42,5; 38,1; 45');
    expect(parsedFr).toEqual({ scores: [42.5, 38.1, 45], unread: [] });

    const sim = simulateNextListLocal({
      discipline: 'GS',
      season: 2027,
      results: parsed.scores,
      currentListPoints: 58.38,
      hasBasePoints: true,
    });
    expect(sim.results_used).toEqual([38.1, 42.5, 45]);
    expect(sim.simulated_points).toBe(41.87);
    expect(sim.base_points_held).toBe(false);

    expect(parseScoreList('42.5, DNF, 38.1')).toEqual({
      scores: [42.5, 38.1],
      unread: ['DNF'],
    });
  });

  it('5. FIS list uses current list 26+ (never expired list 20)', async () => {
    // Verify Thursday-based season 2026/27 list estimator on Dec 27, 2026 -> List 26
    const estDec27 = estimateFisList(new Date('2026-12-27T12:00:00Z'));
    expect(estDec27).toEqual({ season: 2027, listNumber: 26 });
    expect(buildFisListZipUrl(2027, 26)).toBe(
      'https://www.fis-ski.com/DB/v2/download/fis-list/ALFP2627F.zip'
    );

    const healthRes = await getHealth();
    expect(healthRes.status).toBe(200);
    const health = await healthRes.json();
    expect(health.fis_list.list_number).toBeGreaterThanOrEqual(26);
    expect(health.fis_list.list_number).not.toBe(20);
  });

  it('6. Bilingual privacy policy (EN & FR) preserves youth-race exclusion, CJP results, Law 25, and 4 NA feeds only', () => {
    const enText = JSON.stringify(PRIVACY_POLICY_COPY.en);
    const frText = JSON.stringify(PRIVACY_POLICY_COPY.fr);
    const retiredFeed = ['fi', 'cr'].join('');

    expect(enText).toContain('does not show or keep youth races');
    expect(enText).toContain('provincial junior championships (CJP)');
    expect(enText).toContain('jbrunet_timing_hub_db_v2');
    expect(enText).toContain('Law 25');
    expect(enText.toLowerCase()).not.toContain(retiredFeed);

    expect(frText).toContain('n’affiche ni ne conserve les courses de jeunes');
    expect(frText).toContain('championnats juniors provinciaux (CJP)');
    expect(frText).toContain('jbrunet_timing_hub_db_v2');
    expect(frText).toContain('Loi 25');
    expect(frText.toLowerCase()).not.toContain(retiredFeed);
  });
});
