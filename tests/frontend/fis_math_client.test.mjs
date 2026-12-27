/**
 * Time entry and next-list simulator, the parts of the calculators that run in the browser.
 * Run: node --test tests/frontend/*.test.mjs
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeRacePointsLocal,
  formatMsClient,
  parseScoreList,
  parseTypedTimeToMs,
  simulateNextListLocal,
  solveNextRacesNeeded,
} from '../../src/lib/fisMathClient.ts';

const read = (raw) => {
  const ms = parseTypedTimeToMs(raw);
  return ms === null ? null : formatMsClient(ms);
};

test('digits fill from the right, so a phone keypad without a colon works', () => {
  assert.equal(read('14100'), '1:41.00');
  assert.equal(read('14947'), '1:49.47');
  assert.equal(read('5696'), '56.96');
  assert.equal(read('6100'), '1:01.00');
  assert.equal(read('101234'), '10:12.34');
  assert.equal(read('56'), '56.00');
});

test('written times are read in every usual form', () => {
  for (const raw of ['1:41.00', '1:41,00', '1.41.00', '1,41,00', '1:41', '1\'41"00', ' 1:41.00 ']) {
    assert.equal(read(raw), '1:41.00', raw);
  }
  assert.equal(read('56,96'), '56.96');
  assert.equal(read('109.47'), '1:49.47');
});

test('incomplete or impossible times are refused, not guessed', () => {
  for (const raw of ['', '1', '141', '1.41', '1:', '1:75.00', '17500', '1234567', '1:41.0000', 'DNF', '-1:41.00', '0', '0.00']) {
    assert.equal(parseTypedTimeToMs(raw), null, raw);
  }
});

test('typed digits give the same score as a full time', () => {
  const score = (leaderDisplay, racerDisplay) =>
    computeRacePointsLocal({ discipline: 'GS', leaderDisplay, racerDisplay, penalty: 24.85 })?.totalFisPoints;
  assert.equal(score('1:40.00', '1:41.00'), 34.95);
  assert.equal(score('14000', '14100'), 34.95);
  assert.equal(score('140', '141'), undefined);
});

const sim = (results, extra = {}) =>
  simulateNextListLocal({ discipline: 'GS', season: 2027, results, ...extra });

test('base points stay until three slalom or giant slalom results are in', () => {
  for (const results of [[], [40], [40, 42]]) {
    const out = sim(results, { currentListPoints: 58.38 });
    assert.equal(out.simulated_points, 58.38);
    assert.equal(out.base_points_held, true);
    assert.equal(out.delta_vs_current, 0);
    assert.equal(out.penalty_flag, '*');
  }
  const full = sim([40, 42, 44], { currentListPoints: 58.38 });
  assert.equal(full.simulated_points, 42);
  assert.equal(full.base_points_held, false);
  assert.equal(full.penalty_flag, '');
});

test('base points also stay when the full average is not better', () => {
  assert.equal(sim([60, 61, 62], { currentListPoints: 58.38 }).simulated_points, 58.38);
});

test('speed events need two results', () => {
  const speed = { discipline: 'SG', currentListPoints: 135.54 };
  assert.equal(sim([80], speed).simulated_points, 135.54);
  assert.equal(sim([80, 90], speed).simulated_points, 85);
});

test('without base points, missing results add 20% or 44%', () => {
  const first = { hasBasePoints: false };
  assert.equal(sim([42.95, 54.35], first).simulated_points, 58.38);
  assert.equal(sim([42.95, 54.35], first).penalty_flag, '^');
  assert.equal(sim([48], first).simulated_points, 69.12);
  assert.equal(sim([48], first).penalty_flag, '+');
  assert.equal(sim([80], { ...first, discipline: 'SG' }).simulated_points, 96);
});

test('an average ending in exactly 5 rounds up', () => {
  const out = simulateNextListLocal({ discipline: 'DH', season: 2027, results: [154.22, 178.45], hasBasePoints: false });
  assert.equal(out.simulated_points, 166.34);
});

test('the reverse target covers every race still needed', () => {
  const need = (results, target, extra = {}) =>
    solveNextRacesNeeded({
      discipline: 'GS',
      season: 2027,
      results,
      currentListPoints: 58.38,
      target,
      ...extra,
    });
  assert.deepEqual(need([40, 42], 45), { state: 'achievable', races: 1, score: 53.01 });
  assert.deepEqual(need([40], 45), { state: 'achievable', races: 2, score: 47.5 });
  assert.deepEqual(need([], 45), { state: 'achievable', races: 3, score: 45 });
  assert.equal(need([40], 60).state, 'achieved');
  assert.equal(need([90, 90], 45).state, 'impossible');
  assert.deepEqual(need([48], 50, { hasBasePoints: false }), { state: 'achievable', races: 1, score: 35.34 });
});

test('several scores typed or pasted at once are all kept', () => {
  for (const raw of ['42.5, 38.1, 45', '42.5 38.1 45', '42,5; 38,1; 45', '42,5, 38,1, 45', '42.5,38.1,45', '42.5\n38.1\t45\n']) {
    assert.deepEqual(parseScoreList(raw), { scores: [42.5, 38.1, 45], unread: [] }, raw);
  }
  assert.deepEqual(parseScoreList('42,5').scores, [42.5]);
  assert.deepEqual(parseScoreList('42,38,45').scores, [42, 38, 45]);
  assert.deepEqual(parseScoreList('  '), { scores: [], unread: [] });
});

test('scores that cannot be read are reported, not dropped or guessed', () => {
  assert.deepEqual(parseScoreList('42.5, DNF, 38.1'), { scores: [42.5, 38.1], unread: ['DNF'] });
  assert.deepEqual(parseScoreList('42,50,38,10').unread, ['42,50,38,10']);
  assert.deepEqual(parseScoreList('-4').unread, ['-4']);
  assert.deepEqual(parseScoreList('1200').unread, ['1200']);
});
