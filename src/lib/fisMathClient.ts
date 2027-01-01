/**
 * Client-side deterministic FIS Alpine Target Time & Next-List Simulator engine.
 * Mirrors api/hub/fis_math.py (ROUND_HALF_UP centisecond precision) for zero-latency
 * live keystroke and slider feedback in CalcSuite.tsx.
 */

import type { ListSimResponse, TargetTimeResponse } from '@/components/hub/types';
import type { Locale } from '@/data/runStore';

const F_VALUES: Record<string, number> = {
  SL: 730,
  GS: 1010,
  SG: 1190,
  DH: 1250,
  AC: 1360,
};

function roundHalfUp(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  const scaled = value * factor;
  const sign = scaled < 0 ? -1 : 1;
  return (sign * Math.floor(Math.abs(scaled) + 0.5 + 1e-12)) / factor;
}

export function normalizeDisciplineClient(raw: string): string {
  const s = (raw || '').trim().toUpperCase();
  if (s in F_VALUES) return s;
  if (s.includes('GIANT') || s.includes('GS')) return 'GS';
  if (s.includes('SUPER') || s.includes('SG')) return 'SG';
  if (s.includes('DOWNHILL') || s.includes('DH')) return 'DH';
  if (s.includes('COMBINED') || s.includes('AC')) return 'AC';
  return 'SL';
}

export function parseTimeToMsClient(raw: string): number | null {
  const cleaned = (raw || '').trim().replace(/^\+/, '').replace(',', '.');
  if (!cleaned) return null;
  const parts = cleaned.split(':');
  let totalSec = 0;
  if (parts.length === 1) {
    const sec = Number(parts[0]);
    if (!Number.isFinite(sec)) return null;
    totalSec = sec;
  } else if (parts.length === 2) {
    const mins = Number(parts[0]);
    const sec = Number(parts[1]);
    if (!Number.isFinite(mins) || !Number.isFinite(sec)) return null;
    totalSec = mins * 60 + sec;
  } else if (parts.length === 3) {
    const hrs = Number(parts[0]);
    const mins = Number(parts[1]);
    const sec = Number(parts[2]);
    if (!Number.isFinite(hrs) || !Number.isFinite(mins) || !Number.isFinite(sec)) {
      return null;
    }
    totalSec = hrs * 3600 + mins * 60 + sec;
  } else {
    return null;
  }
  if (totalSec <= 0) return null;
  return Math.round(roundHalfUp(totalSec * 1000, 0));
}

/** Shorter than any FIS race or run: a typed time below this is still incomplete. */
const MIN_TYPED_TIME_MS = 10_000;

/**
 * Read one or more race scores, typed or pasted: "42.5, 38.1", "42,5 38,1", "42,5; 38,1", "42.5,38.1".
 *
 * A comma is a decimal comma only when it is the token's one comma, one or two digits follow it and
 * the token has no point. Anything that is not a score from 0 to 999 comes back in `unread`, so the
 * caller can say so instead of dropping it.
 */
export function parseScoreList(raw: string): { scores: number[]; unread: string[] } {
  const scores: number[] = [];
  const unread: string[] = [];
  for (const chunk of raw.split(/[;\s]+/)) {
    const token = chunk.replace(/^,+|,+$/g, '');
    if (!token) continue;
    const parts = /^\d+,\d{1,2}$/.test(token) ? [token.replace(',', '.')] : token.split(',');
    // 42,50,38,10 could be two scores or four
    if (parts.length > 2 && parts.length % 2 === 0 && !token.includes('.')) {
      unread.push(token);
      continue;
    }
    for (const part of parts) {
      if (/^\d{1,3}(\.\d+)?$/.test(part)) scores.push(Number(Number(part).toFixed(2)));
      else if (part) unread.push(part);
    }
  }
  return { scores, unread };
}

/**
 * Read a race time the way people type it, including on phone keypads that have no colon.
 *
 * - Digits only fill from the right, like timing software: 14100 is 1:41.00, 5696 is 56.96, 56 is 56.00.
 * - With separators: 1:41.00, 1:41,00, 1.41.00, 1'41"00 and plain seconds such as 101.00 all work.
 *
 * Returns null for anything incomplete or ambiguous instead of guessing.
 */
export function parseTypedTimeToMs(raw: string): number | null {
  const s = (raw || '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/['’′]/g, ':')
    .replace(/["”″]/g, '.')
    .replace(/,/g, '.');
  let minutes = 0;
  let seconds = 0;
  let fraction = '';

  if (/^\d+$/.test(s)) {
    if (s.length === 3 || s.length > 6) return null;
    if (s.length <= 2) {
      seconds = Number(s);
    } else {
      fraction = s.slice(-2);
      seconds = Number(s.slice(-4, -2));
      minutes = Number(s.slice(0, -4) || '0');
      if (minutes > 0 && seconds >= 60) return null;
    }
  } else {
    const withMinutes = s.match(/^(\d{1,2})[:.](\d{1,2})(?:\.(\d{1,3}))?$/);
    const plainSeconds = s.match(/^(\d{1,3})\.(\d{1,3})$/);
    if (plainSeconds) {
      seconds = Number(plainSeconds[1]);
      fraction = plainSeconds[2];
    } else if (withMinutes) {
      minutes = Number(withMinutes[1]);
      seconds = Number(withMinutes[2]);
      fraction = withMinutes[3] ?? '';
      if (seconds >= 60) return null;
    } else {
      return null;
    }
  }

  const ms =
    minutes * 60_000 + seconds * 1000 + Number(fraction.padEnd(3, '0').slice(0, 3));
  return ms >= MIN_TYPED_TIME_MS ? ms : null;
}

export function formatMsClient(ms: number | null, signed = false): string {
  if (ms === null || !Number.isFinite(ms)) return '';
  let sign = '';
  let val = ms;
  if (signed) {
    if (val > 0) sign = '+';
    else if (val < 0) {
      sign = '-';
      val = -val;
    }
  } else if (val < 0) {
    sign = '-';
    val = -val;
  }
  const totalCs = Math.floor(val / 10 + 0.5 + 1e-12);
  const minutes = Math.floor(totalCs / 6000);
  const remCs = totalCs % 6000;
  const seconds = Math.floor(remCs / 100);
  const centis = remCs % 100;
  if (minutes > 0) {
    return `${sign}${minutes}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
  }
  return `${sign}${seconds}.${String(centis).padStart(2, '0')}`;
}

export interface QuickRacePointsResult {
  discipline: string;
  fValue: number;
  leaderDisplay: string;
  racerDisplay: string;
  diffDisplay: string;
  racePoints: number;
  penalty: number;
  totalFisPoints: number;
}

export function computeRacePointsLocal(params: {
  discipline: string;
  leaderDisplay: string;
  racerDisplay: string;
  penalty: number;
}): QuickRacePointsResult | null {
  const leaderMs = parseTypedTimeToMs(params.leaderDisplay);
  const racerMs = parseTypedTimeToMs(params.racerDisplay);
  if (!leaderMs || !racerMs) return null;
  if (!Number.isFinite(params.penalty) || params.penalty < 0) return null;

  const dCode = normalizeDisciplineClient(params.discipline);
  const fValue = F_VALUES[dCode] ?? 1010;
  const rawRacePts = Math.max(0, (racerMs / leaderMs - 1) * fValue);
  const racePoints = roundHalfUp(rawRacePts, 2);
  const penalty = roundHalfUp(params.penalty, 2);
  const totalFisPoints = roundHalfUp(racePoints + penalty, 2);

  return {
    discipline: dCode,
    fValue,
    leaderDisplay: formatMsClient(leaderMs),
    racerDisplay: formatMsClient(racerMs),
    diffDisplay: formatMsClient(racerMs - leaderMs, true),
    racePoints,
    penalty,
    totalFisPoints,
  };
}

export function computeTargetTimeLocal(params: {
  discipline: string;
  leaderDisplay: string;
  penalty: number;
  targetFisPoints: number;
  run1Display?: string;
}): TargetTimeResponse | null {
  const leaderMs = parseTypedTimeToMs(params.leaderDisplay);
  if (!leaderMs || leaderMs <= 0) return null;
  if (!Number.isFinite(params.penalty) || !Number.isFinite(params.targetFisPoints)) {
    return null;
  }

  const dCode = normalizeDisciplineClient(params.discipline);
  const fValue = F_VALUES[dCode] ?? 1010;
  const achievable = params.targetFisPoints >= params.penalty;
  const pTarget = Math.max(0, params.targetFisPoints - params.penalty);

  let targetTimeMs: number | null = null;
  let targetTimeSeconds: number | null = null;
  let targetTimeDisplay: string | null = null;
  let diffMs: number | null = null;
  let diffDisplay: string | null = null;
  const run1Ms = params.run1Display ? parseTypedTimeToMs(params.run1Display) : null;
  let run2NeededMs: number | null = null;
  let run2NeededSec: number | null = null;
  let run2NeededDisp: string | null = null;

  if (achievable) {
    const toSec = leaderMs / 1000;
    const tTargetSec = toSec * (1 + pTarget / fValue);
    targetTimeMs = Math.floor(tTargetSec * 1000 + 0.5 + 1e-12);
    targetTimeSeconds = roundHalfUp(tTargetSec, 3);
    targetTimeDisplay = formatMsClient(targetTimeMs);
    diffMs = targetTimeMs - leaderMs;
    diffDisplay = formatMsClient(diffMs, true);

    if (run1Ms !== null && run1Ms > 0) {
      run2NeededMs = targetTimeMs - run1Ms;
      run2NeededSec = roundHalfUp(run2NeededMs / 1000, 3);
      run2NeededDisp = formatMsClient(run2NeededMs);
    }
  }

  return {
    discipline: dCode,
    f_value: fValue,
    leader_time_ms: leaderMs,
    leader_time_display: formatMsClient(leaderMs),
    penalty: roundHalfUp(params.penalty, 2),
    target_fis_points: roundHalfUp(params.targetFisPoints, 2),
    target_race_points: roundHalfUp(pTarget, 2),
    achievable,
    target_time_ms: targetTimeMs,
    target_time_seconds: targetTimeSeconds,
    target_time_display: targetTimeDisplay,
    diff_behind_leader_ms: diffMs,
    diff_behind_leader_display: diffDisplay,
    run1_ms: run1Ms,
    run2_needed_ms: run2NeededMs,
    run2_needed_seconds: run2NeededSec,
    run2_needed_display: run2NeededDisp,
  };
}

/**
 * Next FIS list points (FIS Points Rules 2026/27, art. 4.2.1.2 and 4.2.2).
 *
 * - Racer with base points: they stay until every counting result is in AND the average beats them.
 * - Racer without base points (first FIS season): average +20% with one result missing, +44% with two.
 *
 * `currentListPoints` stands in for the base points unless `hasBasePoints` is false.
 */
export function simulateNextListLocal(params: {
  discipline: string;
  season: number;
  results: number[];
  currentListPoints?: number;
  hasBasePoints?: boolean;
  locale?: Locale;
}): ListSimResponse {
  const isFr = params.locale === 'fr';
  const dCode = normalizeDisciplineClient(params.discipline);
  const seasonInt = Number(params.season) || 2027;
  const countingSlots = seasonInt >= 2027 && (dCode === 'SL' || dCode === 'GS') ? 3 : 2;

  const used = params.results
    .filter((n) => Number.isFinite(n) && n >= 0)
    .map((n) => roundHalfUp(n, 2))
    .sort((a, b) => a - b)
    .slice(0, countingSlots);
  const current =
    params.currentListPoints !== undefined &&
    Number.isFinite(params.currentListPoints) &&
    params.currentListPoints >= 0
      ? roundHalfUp(params.currentListPoints, 2)
      : null;
  const base = params.hasBasePoints === false ? null : current;

  const count = used.length;
  const missing = countingSlots - count;
  // Whole hundredths, so an average ending in exactly 5 rounds up like the official list
  const sumCents = used.reduce((acc, v) => acc + Math.round(v * 100), 0);
  const averageTimes = (factorPct: number): number => {
    const num = 2 * sumCents * factorPct + count * 100;
    const den = 2 * count * 100;
    return (num - (num % den)) / den / 100;
  };
  const average = count > 0 ? averageTimes(100) : null;
  const tally = `${count}/${countingSlots}`;

  let simulated: number | null = null;
  let held = false;
  let multiplier = 1;
  let flag = '';
  let note = '';

  if (base !== null && (missing > 0 || average === null || average >= base)) {
    held = true;
    simulated = base;
    flag = '*';
    if (missing > 0) {
      note = isFr
        ? `Vos points de base restent jusqu’à ce que ${countingSlots} résultats soient comptés (${tally} en ${dCode}).`
        : `Your base points stay until ${countingSlots} results are in (${tally} in ${dCode}).`;
    } else {
      note = isFr
        ? `Vos points de base restent : ils sont meilleurs que la moyenne des ${countingSlots} résultats.`
        : `Your base points stay: they are better than the ${countingSlots}-result average.`;
    }
  } else if (average === null) {
    simulated = current;
    note = isFr ? 'Aucun résultat saisi.' : 'No race results entered.';
  } else if (missing === 0) {
    simulated = average;
    note = isFr
      ? `Moyenne complète de ${countingSlots} résultats (${dCode}, saison ${seasonInt}).`
      : `Full ${countingSlots}-result average (${dCode}, season ${seasonInt}).`;
  } else if (missing === 1) {
    multiplier = 1.2;
    simulated = averageTimes(120);
    flag = countingSlots === 3 ? '^' : '+';
    note = isFr
      ? `Sans points de base : +20 % pour 1 résultat manquant (${tally} en ${dCode}).`
      : `No base points: +20% for one missing result (${tally} in ${dCode}).`;
  } else {
    multiplier = 1.44;
    simulated = averageTimes(144);
    flag = '+';
    note = isFr
      ? `Sans points de base : +44 % (×1,44) pour 2 résultats manquants (${tally} en ${dCode}).`
      : `No base points: +44% (×1.44) for two missing results (${tally} in ${dCode}).`;
  }

  return {
    discipline: dCode,
    season: seasonInt,
    counting_slots: countingSlots,
    results_used: used,
    raw_average: average,
    multiplier,
    penalty_flag: flag,
    penalty_note: note,
    base_points_held: held,
    simulated_points: simulated,
    current_list_points: current,
    delta_vs_current:
      simulated !== null && current !== null ? roundHalfUp(simulated - current, 2) : null,
  };
}

/**
 * Highest score that still reaches `target` on the next list. With base points, one race is not
 * enough while several results are missing, so the answer covers all the races still needed.
 */
export function solveNextRacesNeeded(params: {
  discipline: string;
  season: number;
  results: number[];
  currentListPoints?: number;
  hasBasePoints?: boolean;
  target: number;
}): { state: 'achieved' | 'achievable' | 'impossible'; races: number; score: number | null } {
  const { target, results, ...rest } = params;
  const now = simulateNextListLocal({ ...rest, results });
  const races = now.base_points_held
    ? Math.max(1, now.counting_slots - now.results_used.length)
    : 1;
  if (!Number.isFinite(target) || target < 0) return { state: 'impossible', races, score: null };

  const reaches = (points: number | null) => points !== null && points <= target;
  const withScore = (score: number) =>
    simulateNextListLocal({
      ...rest,
      results: [...results, ...Array<number>(races).fill(score)],
    }).simulated_points;

  if (reaches(now.simulated_points)) return { state: 'achieved', races, score: null };
  if (!reaches(withScore(0))) return { state: 'impossible', races, score: null };

  let lo = 0;
  let hi = 99_900;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (reaches(withScore(mid / 100))) lo = mid;
    else hi = mid - 1;
  }
  return { state: 'achievable', races, score: lo / 100 };
}
