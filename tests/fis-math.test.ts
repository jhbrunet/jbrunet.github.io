import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mapCategoryToLevel } from '@/lib/server/fisCalendarParser';
import {
  calculatePenalty,
  calculateTargetTime,
  computeRacePoints,
  DEFAULT_DISCIPLINES,
  formatMs,
  getCategoryParams,
  inferCategoryFromRaceText,
  isFisPointsRace,
  normalizeCategory,
  normalizeDiscipline,
  parseTimeToMs,
  roundHalfUp,
  roundHalfUpString,
  simulateNextList,
} from '@/lib/fis/math';

const EXPECTED_VECTORS = JSON.parse(
  readFileSync(join(process.cwd(), 'tests/e2e/fixtures/expected_vectors.json'), 'utf8')
);

describe('FIS Alpine Math Engine (BigInt Rational ROUND_HALF_UP)', () => {
  it('performs exact decimal ROUND_HALF_UP without IEEE-754 drift', () => {
    for (const vec of EXPECTED_VECTORS.synthetic_vectors.round_half_up as Array<{
      input: string;
      expected: string;
    }>) {
      expect(roundHalfUpString(vec.input, 2)).toBe(vec.expected);
    }
    expect(roundHalfUp(1.005, 2)).toBe(1.01);
    expect(roundHalfUp(-1.005, 2)).toBe(-1.01);
  });

  it('solves Vector A float rounding trap cleanly (+8.00 adder in 2026/27)', () => {
    const trap = EXPECTED_VECTORS.synthetic_vectors.vector_a_round_trap;
    const competitorsCaseA1 = [
      { bib: 1, time_ms: 100000, list_points: 10.0 },
      { bib: 2, time_ms: 100200, list_points: 15.0 },
      { bib: 3, time_ms: 100300, list_points: 20.0 },
      { bib: 4, time_ms: 100300, list_points: 21.0 },
      { bib: 5, time_ms: 100300, list_points: trap.case_a1.p5 },
    ];
    // Test direct sum_a / sum_b / sum_c precision boundary (.655 -> .66 vs .654 -> .65)
    const r1 = calculatePenalty({
      discipline: trap.discipline,
      category: trap.category,
      season: trap.season,
      sum_a: trap.case_a1.sum_a,
      sum_b: trap.case_a1.sum_b,
      sum_c: trap.case_a1.sum_c,
    });
    expect(r1.raw).toBe(trap.case_a1.raw);
    expect(r1.adder).toBe(trap.case_a1.adder);
    expect(r1.applied).toBe(trap.case_a1.applied);

    const r2 = calculatePenalty({
      discipline: trap.discipline,
      category: trap.category,
      season: trap.season,
      sum_a: trap.case_a2.sum_a,
      sum_b: trap.case_a2.sum_b,
      sum_c: trap.case_a2.sum_c,
    });
    expect(r2.raw).toBe(trap.case_a2.raw);
    expect(r2.applied).toBe(trap.case_a2.applied);
    expect(competitorsCaseA1.length).toBe(5);
  });

  it('matches 2025/26 vs 2026/27 Mont Sainte-Anne Super Series GS (race 309223)', () => {
    const r309 = EXPECTED_VECTORS.real_races['309223'];
    expect(computeRacePoints(r309.julian_total_ms, r309.leader_time_ms, 1010)).toBe(
      r309.julian_race_points
    );

    const pen2026 = calculatePenalty({
      discipline: 'GS',
      category: 'FIS',
      season: 2026,
      sum_a: r309.sum_a,
      sum_b: r309.sum_b,
      sum_c: r309.sum_c,
    });
    expect(pen2026.raw).toBe(r309.raw_calc);
    expect(pen2026.adder).toBe(0.0);
    expect(pen2026.applied).toBe(r309.season_2026_applied);

    const pen2027 = calculatePenalty({
      discipline: 'GS',
      category: 'FIS',
      season: 2027,
      sum_a: r309.sum_a,
      sum_b: r309.sum_b,
      sum_c: r309.sum_c,
    });
    expect(pen2027.raw).toBe(r309.raw_calc);
    expect(pen2027.adder).toBe(8.0);
    expect(pen2027.applied).toBe(r309.season_2027_applied);
  });

  it('applies adder BEFORE category min clamp (132230 clamps to 23.00)', () => {
    const r = EXPECTED_VECTORS.real_races['132230'];
    const pen = calculatePenalty({
      discipline: r.discipline,
      category: r.category,
      season: r.season,
      sum_a: r.sum_a,
      sum_b: r.sum_b,
      sum_c: r.sum_c,
    });
    expect(pen.raw).toBe(r.raw_calc);
    expect(pen.adder).toBe(r.adder);
    expect(pen.applied).toBe(r.applied_penalty);
    expect(pen.clamped).toBe(r.clamped);
  });

  it('triggers INSUFFICIENT_FINISHERS (<3) and 2xMax floor (<3 FIS holders)', () => {
    const insuff = calculatePenalty({
      discipline: 'SL',
      category: 'FIS',
      season: 2027,
      competitors: [
        { bib: 1, name: 'A', status: 'QLF', time_ms: 85000, list_points: 20.0 },
        { bib: 2, name: 'B', status: 'QLF', time_ms: 86000, list_points: 25.0 },
        { bib: 3, name: 'C', status: 'DNF1', time_ms: null, list_points: 18.0 },
      ],
    });
    expect(insuff.penalty.status).toBe('INSUFFICIENT_FINISHERS');
    expect(insuff.applied).toBeNull();

    const dblMax = calculatePenalty({
      discipline: 'SL',
      category: 'FIS',
      season: 2027,
      competitors: [
        { bib: 1, name: 'A', status: 'QLF', time_ms: 86500, list_points: 50.0 },
        { bib: 2, name: 'B', status: 'QLF', time_ms: 87500, list_points: 60.0 },
        { bib: 3, name: 'C', status: 'QLF', time_ms: 88500, list_points: null },
        { bib: 4, name: 'D', status: 'QLF', time_ms: 89500, list_points: 999.99 },
      ],
    });
    expect(dblMax.double_max_triggered).toBe(true);
    expect(dblMax.applied).toBe(DEFAULT_DISCIPLINES.SL.double_max);
  });

  it('excludes DNS1 from Sum B while counting DNF1/DNF2/DSQ starters + Art 4.4.6 tie-break', () => {
    const pen = calculatePenalty({
      discipline: 'GS',
      category: 'ANC',
      season: 2026,
      competitors: [
        // Ties on list_points = 15.00 in top 6 finishers -> Art 4.4.6 selects higher race points
        { bib: 1, name: 'R1', status: 'QLF', time_ms: 100000, list_points: 10.0 },
        { bib: 2, name: 'R2', status: 'QLF', time_ms: 100500, list_points: 12.0 },
        { bib: 3, name: 'R3', status: 'QLF', time_ms: 101000, list_points: 14.0 },
        { bib: 4, name: 'R4', status: 'QLF', time_ms: 101500, list_points: 19.0 },
        { bib: 5, name: 'TiedFast', status: 'QLF', time_ms: 102000, list_points: 20.0 },
        { bib: 6, name: 'TiedSlow', status: 'QLF', time_ms: 103000, list_points: 20.0 },
        { bib: 7, name: 'Absent', status: 'DNS1', time_ms: null, list_points: 0.5 },
        { bib: 8, name: 'FellR1', status: 'DNF1', time_ms: null, list_points: 20.0 },
      ],
    });
    // Bib 7 (DNS1 with 0.50 pts) must NOT lower Sum B!
    expect(pen.sum_b).toBe(75.0);
    // Art 4.4.6 selects TiedSlow (higher race points 30.30) over TiedFast (20.20) -> Sum C = 60.60
    expect(pen.sum_a).toBe(75.0);
    expect(pen.sum_c).toBe(60.6);
    expect(pen.penalty.a_pool.some((row) => row.name === 'TiedSlow')).toBe(true);
    expect(pen.penalty.a_pool.some((row) => row.name === 'TiedFast')).toBe(false);
    expect(pen.raw).toBe(8.94);
    expect(pen.applied).toBe(15.0); // ANC min floor = 15.0
  });

  it('calculates exact Target Time & Run 2 needed time (vector_g_target + unachievable)', () => {
    const g = EXPECTED_VECTORS.synthetic_vectors.vector_g_target;
    const out = calculateTargetTime({
      discipline: g.discipline,
      leader_time_ms: g.leader_time_ms,
      penalty: g.penalty,
      target_fis_points: g.target_fis_points,
      run1_ms: g.run1_ms,
    });
    expect(out.achievable).toBe(true);
    expect(out.target_race_points).toBe(g.target_race_points);
    expect(out.target_time_ms).toBe(g.target_time_ms);
    expect(out.target_time_display).toBe(g.target_time_display);
    expect(out.diff_behind_leader_ms).toBe(g.diff_behind_leader_ms);
    expect(out.run2_needed_ms).toBe(g.run2_needed_ms);
    expect(out.run2_needed_display).toBe(g.run2_needed_display);

    const impossible = calculateTargetTime({
      discipline: 'GS',
      leader_time_ms: 109470,
      penalty: 32.25,
      target_fis_points: 20.0,
    });
    expect(impossible.achievable).toBe(false);
    expect(impossible.target_time_ms).toBeNull();
  });

  it('simulates Best-of-3 / Best-of-2 next FIS points list accurately across F1..F6', () => {
    for (const vec of EXPECTED_VECTORS.synthetic_vectors.vector_f_list_sim as Array<{
      id: string;
      discipline: string;
      season: number;
      results: number[];
      counting_slots: number;
      slots_required: number;
      multiplier: number;
      flag: string;
      expected: number;
    }>) {
      const sim = simulateNextList({
        discipline: vec.discipline,
        season: vec.season,
        results: vec.results,
      });
      expect(sim.slots_required).toBe(vec.slots_required);
      expect(sim.multiplier).toBe(vec.multiplier);
      expect(sim.penalty_flag).toBe(vec.flag);
      expect(sim.simulated_points).toBe(vec.expected);
    }
  });

  it('normalizes disciplines/categories, formats/parses times, and gates FIS points cleanly', () => {
    expect(normalizeDiscipline('Slalom Géant')).toBe('GS');
    expect(normalizeDiscipline('Giant Slalom')).toBe('GS');
    expect(normalizeDiscipline('1 Run Slalom')).toBe('SL');
    expect(normalizeDiscipline('Super-G')).toBe('SG');
    expect(normalizeDiscipline('Descente')).toBe('DH');
    expect(normalizeDiscipline('Alpine Combined')).toBe('AC');

    expect(normalizeCategory('Nor-Am Cup')).toBe('NAC');
    expect(normalizeCategory('World Cup')).toBe('WC');
    expect(normalizeCategory('CHL')).toBe('CHL');
    expect(normalizeCategory('Challenge League')).toBe('CHL');
    expect(normalizeCategory('EQUA')).toBe('EQUA');
    expect(getCategoryParams('FIS', 2026).adder).toBe(0);
    expect(getCategoryParams('FIS', 2027).adder).toBe(8.0);
    expect(inferCategoryFromRaceText('AURORA CUP U16 GS')).toBe('U16');
    expect(inferCategoryFromRaceText('CHALLENGE LEAGUE GS')).toBe('CHL');

    expect(isFisPointsRace({ raceName: 'SUPER SERIE SPORTS EXPERTS', fisCodex: '0484' })).toBe(true);
    expect(isFisPointsRace({ category: 'CHL', raceName: 'Laurentian Challenge League GS' })).toBe(true);
    expect(isFisPointsRace({ category: 'NASTAR', raceName: 'Vertical Challenge' })).toBe(false);
    expect(isFisPointsRace({ category: 'CHL', raceName: 'U12 Provincial' })).toBe(false);
    expect(isFisPointsRace({ sourceType: 'U', raceName: 'Course Amicale Club' })).toBe(false);

    expect(parseTimeToMs('1:50.63')).toBe(110630);
    expect(parseTimeToMs('53,67')).toBe(53670);
    expect(parseTimeToMs('DNS')).toBeNull();
    expect(formatMs(110630)).toBe('1:50.63');
    expect(formatMs(53670)).toBe('53.67');
  });

  it('enforces 2026/27 FIS specs for CHL, EQUA, NJC, YOG and adder-before-floor clamping', () => {
    const chl = getCategoryParams('CHL', 2027);
    expect(chl.level).toBe(3);
    expect(chl.min_penalty).toBe(40);
    expect(chl.adder).toBe(8);
    expect(chl.fis_points_race).toBe(true);
    expect(mapCategoryToLevel('CHL')).toEqual({ category: 'CHL', category_level: 'L3-CHL' });

    const equa = getCategoryParams('EQUA', 2027);
    expect(equa.level).toBe(1);
    expect(equa.min_penalty).toBe(23);
    expect(equa.adder).toBe(0);
    expect(equa.fis_points_race).toBe(true);
    expect(mapCategoryToLevel('EQUA')).toEqual({ category: 'EQUA', category_level: 'L1-EQUA' });

    const njc = getCategoryParams('NJC', 2027);
    expect(njc.level).toBe(2);
    expect(njc.min_penalty).toBe(20);
    expect(njc.adder).toBe(8);
    expect(njc.fis_points_race).toBe(true);
    expect(mapCategoryToLevel('NJC')).toEqual({ category: 'NJC', category_level: 'L2' });

    const yog = getCategoryParams('YOG', 2027);
    expect(yog.level).toBe(1);
    expect(yog.min_penalty).toBe(15);
    expect(yog.adder).toBe(0);
    expect(yog.fis_points_race).toBe(true);
    expect(mapCategoryToLevel('YOG')).toEqual({ category: 'YOG', category_level: 'L1' });

    for (const bad of ['CHI', 'U16', 'U14', 'YOUTH', 'CHILDREN', 'K1', 'K2', 'NASTAR', 'MASTERS']) {
      expect(isFisPointsRace({ category: bad }), `${bad} category rejected`).toBe(false);
      expect(isFisPointsRace({ raceName: `Mont Sainte-Anne ${bad} SL` }), `${bad} name rejected`).toBe(false);
    }
    expect(isFisPointsRace({ raceName: 'Youth Olympic Games GS' })).toBe(true);

    // Adder applied BEFORE clamping to category minimum floor
    const chlClamped = calculatePenalty({
      discipline: 'GS',
      category: 'CHL',
      season: 2027,
      sum_a: 100,
      sum_b: 100,
      sum_c: 0,
    });
    expect(chlClamped.raw).toBe(20);
    expect(chlClamped.adder).toBe(8);
    expect(chlClamped.applied).toBe(40);
    expect(chlClamped.clamped).toBe(true);

    const chlUnclamped = calculatePenalty({
      discipline: 'GS',
      category: 'CHL',
      season: 2027,
      sum_a: 200,
      sum_b: 200,
      sum_c: 0,
    });
    expect(chlUnclamped.raw).toBe(40);
    expect(chlUnclamped.adder).toBe(8);
    expect(chlUnclamped.applied).toBe(48);
    expect(chlUnclamped.clamped).toBe(false);

    const njcClamped = calculatePenalty({
      discipline: 'GS',
      category: 'NJC',
      season: 2027,
      sum_a: 50,
      sum_b: 50,
      sum_c: 0,
    });
    expect(njcClamped.raw).toBe(10);
    expect(njcClamped.adder).toBe(8);
    expect(njcClamped.applied).toBe(20);
    expect(njcClamped.clamped).toBe(true);

    const equaClamped = calculatePenalty({
      discipline: 'GS',
      category: 'EQUA',
      season: 2027,
      sum_a: 100,
      sum_b: 100,
      sum_c: 0,
    });
    expect(equaClamped.raw).toBe(20);
    expect(equaClamped.adder).toBe(0);
    expect(equaClamped.applied).toBe(23);
    expect(equaClamped.clamped).toBe(true);

    const yogClamped = calculatePenalty({
      discipline: 'GS',
      category: 'YOG',
      season: 2027,
      sum_a: 50,
      sum_b: 50,
      sum_c: 0,
    });
    expect(yogClamped.raw).toBe(10);
    expect(yogClamped.adder).toBe(0);
    expect(yogClamped.applied).toBe(15);
    expect(yogClamped.clamped).toBe(true);
  });
});
