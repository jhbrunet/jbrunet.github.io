import { describe, expect, it } from 'vitest';
import {
  autoLinkBoardRaces,
  autoLinkLiveRaceCandidate,
  maybeAdvanceRaceFreeze,
} from '@/lib/feeds/enrichment';
import type { DailyRaceItem, NormalizedLiveRace } from '@/lib/feeds/schemas';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';
import {
  OFFICIAL_FREEZE_GRACE_MS,
  PROVISIONAL_GRACE_MS,
} from '@/lib/server/raceFreeze';
import type { FeedLinkCandidate, LinkResult } from '@/lib/server/raceLinker';
import { buildAttributionUrl } from '@/lib/server/feedUrlValidator';

function makeNormalizedLiveRace(overrides?: {
  online?: boolean;
  provider?: 'livetiming_com' | 'fis_live' | 'alpinecanadalive' | 'vola_ussa';
  codex?: string;
  place?: string;
  startTime?: string;
  finishersCount?: number;
  penaltyStatus?: string;
  racers?: NormalizedLiveRace['racers'];
}): NormalizedLiveRace {
  const provider = overrides?.provider ?? 'livetiming_com';
  return {
    lt_id: '309999',
    provider,
    source_type: provider === 'fis_live' ? 'FIS_LIVE' : 'U',
    server_stamp: '2026-12-15T15:00:00Z',
    requested_m: 0,
    online: overrides?.online ?? false,
    is_delta: false,
    refresh_seconds: 15,
    num_runs: 2,
    hide_times_mode: 0,
    restriction_notice: null,
    is_fis_points_race: true,
    attribution: {
      provider,
      label: provider,
      official_name: provider,
      url: buildAttributionUrl(provider, '309999'),
      host: 'www.live-timing.com',
    },
    race: {
      name: `${overrides?.place ?? 'Mont Sainte-Anne'} FIS GS`,
      discipline: 'Giant Slalom',
      discipline_code: 'GS',
      gender: 'M',
      country: 'CAN',
      region: 'QC',
      resort: overrides?.place ?? 'Mont Sainte-Anne',
      start_time: overrides?.startTime ?? '2026-12-15',
      fis_codex: overrides?.codex ?? '0484',
      fis_race_id: null,
      category: 'FIS',
      season: 2027,
      f_value: 1010,
      max_points: 220,
      adder: 8,
      z_value: 0,
      source_type: provider === 'fis_live' ? 'FIS_LIVE' : 'U',
    },
    penalty: {
      status: overrides?.penaltyStatus ?? 'OFFICIAL',
      provisional_calc: 32.5,
      raw_calc: 24.5,
      adder: 8,
      z_value: 0,
      applied_penalty: 32.5,
      category_min: 23,
      category_max: 999,
      clamped: false,
      double_max_triggered: false,
      sum_a: 100,
      sum_b: 145,
      sum_c: 0,
      a_pool: [],
      b_pool: [],
      finishers_count: overrides?.finishersCount ?? 3,
      starters_count: 3,
      confidence_note: 'Test',
      threats: [],
    },
    leader_time_ms: 110000,
    leader_time_display: '1:50.00',
    racers:
      overrides?.racers ??
      [1, 2, 3].map((bib) => ({
        bib,
        name: `ATHLETE ${bib}`,
        nation: 'CAN',
        category_class: 'FIS',
        fis_code: `610059${bib}`,
        fis_points: 25 + bib,
        points_enriched: false,
        r1_display: '55.00',
        r1_ms: 55000,
        r2_display: '55.00',
        r2_ms: 55000,
        r3_display: null,
        r3_ms: null,
        total_display: '1:50.00',
        total_ms: 110000 + bib * 100,
        rank: bib,
        status: 'QLF',
        is_on_course: false,
        elapsed_live_ms: null,
        intermediates_cs: {},
        speeds: {},
        race_points: bib * 2,
        expected_fis_points: 25 + bib,
      })),
  };
}

describe('Wired raceLinker & raceFreeze backend pipelines', () => {
  it('invokes linkFeedCandidate through autoLinkLiveRaceCandidate and autoLinkBoardRaces (Tier 1 & Tier 2)', async () => {
    const captured: FeedLinkCandidate[] = [];
    const mockLinker = async (cand: FeedLinkCandidate): Promise<LinkResult> => {
      captured.push(cand);
      const isTier1 = Boolean(cand.codex);
      return {
        ok: true,
        link: {
          id: captured.length,
          race_id: `2027_${cand.codex ?? 'TIER2'}`,
          provider: 'livetiming_com',
          external_race_id: cand.externalRaceId ?? '309999',
          external_url: cand.externalUrl,
          match_tier: isTier1 ? 1 : 2,
          confidence_score: isTier1 ? 1.0 : 0.91,
          linked_at: new Date().toISOString(),
        },
        preservedHigherTier: false,
        backfilledCodex: cand.codex ?? '8112',
      };
    };

    const payload = makeNormalizedLiveRace({ codex: '0484', place: 'Mont Sainte-Anne' });
    const liveLinked = await autoLinkLiveRaceCandidate({
      provider: 'livetiming_com',
      externalRaceId: '309999',
      externalUrl: 'https://www.live-timing.com/race2.php?r=309999',
      payload,
      linkerFn: mockLinker,
    });
    expect(liveLinked?.race_id).toBe('2027_0484');
    expect(captured[0]).toMatchObject({
      codex: '0484',
      discipline: 'GS',
      gender: 'M',
      nation: 'CAN',
      place: 'Mont Sainte-Anne',
    });

    const boardItems: DailyRaceItem[] = [
      {
        lt_id: 309888,
        fis_race_id: null,
        fis_live_codex: null,
        source_type: 'U',
        live_source: 'live-timing',
        provider: 'livetiming_com',
        name: 'Tremblant FIS SL',
        discipline: 'Slalom',
        discipline_code: 'SL',
        gender: 'W',
        country: 'CAN',
        region: 'QC',
        resort: 'Tremblant',
        category: 'FIS',
        fis_category: 'FIS',
        codex: '',
        fis_codex: null,
        national_codex: null,
        event_id: null,
        hide_times_mode: 0,
        has_pdf_report: false,
        pdf_reports: [],
        message: '',
        zone_status: 'S',
        run_phase: null,
        status: '',
        start_time: '2026-12-15',
        online: false,
        race_date: '2026-12-15',
        is_fis_points_race: true,
      },
    ];
    const boardLinked = await autoLinkBoardRaces({
      races: boardItems,
      date: '2026-12-15',
      linkerFn: mockLinker,
    });
    expect(boardLinked.get(309888)).toMatchObject({
      raceId: '2027_TIER2',
      matchTier: 2,
      confidence: 0.91,
    });
  });

  it('persists Tier 1 & Tier 2 race_feed_links in Postgres via real linkFeedCandidate when configured', async () => {
    if (!isDatabaseConfigured()) return;

    const raceT1 = '2027_TEST_C085_T1';
    const raceT2 = '2027_TEST_C085_T2';
    try {
      await dbQuery("DELETE FROM daily_races WHERE race_id LIKE '2027_TEST_C085_%'");
      await dbQuery(
        `INSERT INTO daily_races (
           race_id, season_code, codex, race_date, place, nation,
           discipline, gender, category, category_level, is_cancelled,
           freeze_state, fis_results_url
         ) VALUES
         ($1, 2027, '9781', '2026-12-15'::date, 'Mont Garceau', 'CAN',
          'SL', 'M', 'FIS', 'L3', FALSE, 'scheduled',
          'https://www.fis-ski.com/DB/general/results.html?sectorcode=AL&raceid=978101'),
         ($2, 2027, 'T2_9782', '2026-12-15'::date, 'Mont Sainte-Anne', 'CAN',
          'GS', 'M', 'FIS', 'L3', FALSE, 'scheduled',
          'https://www.fis-ski.com/DB/general/results.html?sectorcode=AL&raceid=978202')`,
        [raceT1, raceT2]
      );

      // Tier 1: exact codex
      const t1 = await autoLinkLiveRaceCandidate({
        provider: 'livetiming_com',
        externalRaceId: '997811',
        externalUrl: 'https://www.live-timing.com/race2.php?r=997811',
        payload: makeNormalizedLiveRace({
          codex: '9781',
          place: 'Unrelated Alias',
          startTime: '2026-12-15',
        }),
      });
      expect(t1?.race_id).toBe(raceT1);

      // Tier 2: no codex, composite date/nation/disc/gender + trigram/alias similarity >= 0.72
      const t2 = await autoLinkLiveRaceCandidate({
        provider: 'livetiming_com',
        externalRaceId: '997822',
        externalUrl: 'https://www.live-timing.com/race2.php?r=997822',
        payload: makeNormalizedLiveRace({
          codex: '',
          place: 'Mont Ste Anne',
          startTime: '2026-12-15',
        }),
      });
      expect(t2?.race_id).toBe(raceT2);

      const linksRes = await dbQuery<{
        race_id: string;
        match_tier: number;
        confidence_score: string | number;
      }>(
        `SELECT race_id, match_tier, confidence_score
         FROM race_feed_links
         WHERE race_id IN ($1, $2)
         ORDER BY race_id ASC`,
        [raceT1, raceT2]
      );
      expect(linksRes?.rows).toHaveLength(2);
      expect(linksRes?.rows[0].match_tier).toBe(1);
      expect(linksRes?.rows[1].match_tier).toBe(2);
      expect(Number(linksRes?.rows[1].confidence_score)).toBeGreaterThanOrEqual(0.72);
    } finally {
      await dbQuery("DELETE FROM daily_races WHERE race_id LIKE '2027_TEST_C085_%'");
    }
  });

  it('advances freeze states across active -> 20m provisional -> 2h frozen and immediate official FIS results', async () => {
    const writes: Array<{ raceId: string; targetState: string; hasPayload: boolean }> = [];
    const mockArchive = async (input: {
      raceId: string;
      targetState: 'live' | 'provisional_complete' | 'official_frozen';
      payload?: Record<string, unknown>;
    }) => {
      writes.push({
        raceId: input.raceId,
        targetState: input.targetState,
        hasPayload: Boolean(input.payload),
      });
      return {
        updated: true,
        freezeState: input.targetState,
        frozenAt: new Date().toISOString(),
      };
    };

    const t0 = Date.UTC(2026, 11, 15, 16, 0, 0);

    // 1. scheduled -> live when feed is active
    const liveEval = await maybeAdvanceRaceFreeze({
      raceId: '2027_FRZ_1',
      online: true,
      finishersCount: 1,
      penaltyStatus: 'PROVISIONAL',
      currentState: 'scheduled',
      raceDate: '2026-12-15',
      payload: makeNormalizedLiveRace({ online: true }) as unknown as Record<string, unknown>,
      nowMs: t0,
      lastChangeAtMs: t0,
      archiveFn: mockArchive,
    });
    expect(liveEval?.nextState).toBe('live');

    // 2. live with all terminal starters waits during the 20-minute grace window
    const payloadDone = makeNormalizedLiveRace({ online: false, finishersCount: 3 });
    const preGraceEval = await maybeAdvanceRaceFreeze({
      raceId: '2027_FRZ_1',
      online: false,
      finishersCount: 3,
      penaltyStatus: 'OFFICIAL',
      currentState: 'live',
      raceDate: '2026-12-15',
      racers: payloadDone.racers,
      payload: payloadDone as unknown as Record<string, unknown>,
      nowMs: t0 + PROVISIONAL_GRACE_MS - 60_000,
      lastChangeAtMs: t0,
      archiveFn: mockArchive,
    });
    expect(preGraceEval?.nextState).toBe('live');
    expect(preGraceEval?.shouldWritePayload).toBe(false);

    // 3. After 20 minutes settled -> provisional_complete with payload archived
    const provEval = await maybeAdvanceRaceFreeze({
      raceId: '2027_FRZ_1',
      online: false,
      finishersCount: 3,
      penaltyStatus: 'OFFICIAL',
      currentState: 'live',
      raceDate: '2026-12-15',
      racers: payloadDone.racers,
      payload: payloadDone as unknown as Record<string, unknown>,
      nowMs: t0 + PROVISIONAL_GRACE_MS + 1_000,
      lastChangeAtMs: t0,
      archiveFn: mockArchive,
    });
    expect(provEval?.nextState).toBe('provisional_complete');
    expect(provEval?.shouldWritePayload).toBe(true);

    // 4. After 2 hours post-completion -> official_frozen
    const completedAt = t0 + PROVISIONAL_GRACE_MS + 1_000;
    const frozenEval = await maybeAdvanceRaceFreeze({
      raceId: '2027_FRZ_1',
      online: false,
      finishersCount: 3,
      penaltyStatus: 'OFFICIAL',
      currentState: 'provisional_complete',
      raceDate: '2026-12-15',
      completedAtMs: completedAt,
      racers: payloadDone.racers,
      payload: payloadDone as unknown as Record<string, unknown>,
      nowMs: completedAt + OFFICIAL_FREEZE_GRACE_MS + 1_000,
      lastChangeAtMs: t0,
      archiveFn: mockArchive,
    });
    expect(frozenEval?.nextState).toBe('official_frozen');
    expect(frozenEval?.shouldWritePayload).toBe(true);

    // 5. Official FIS Live results freeze immediately
    const officialFisPayload = makeNormalizedLiveRace({
      provider: 'fis_live',
      online: false,
      finishersCount: 3,
      penaltyStatus: 'OFFICIAL',
    });
    const immediateOfficialEval = await maybeAdvanceRaceFreeze({
      raceId: '2027_FRZ_2',
      online: false,
      finishersCount: 3,
      penaltyStatus: 'OFFICIAL',
      currentState: 'live',
      raceDate: '2026-12-15',
      hasOfficialFisResults: true,
      racers: officialFisPayload.racers,
      payload: officialFisPayload as unknown as Record<string, unknown>,
      nowMs: t0,
      lastChangeAtMs: t0,
      archiveFn: mockArchive,
    });
    expect(immediateOfficialEval?.nextState).toBe('official_frozen');
    expect(immediateOfficialEval?.reason).toBe('official_fis_results');
    expect(writes.map((w) => w.targetState)).toEqual([
      'live',
      'provisional_complete',
      'official_frozen',
      'official_frozen',
    ]);
  });
});
