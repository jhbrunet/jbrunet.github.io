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
  const leaderMs = parseTimeToMsClient(params.leaderDisplay);
  const racerMs = parseTimeToMsClient(params.racerDisplay);
  if (!leaderMs || !racerMs || leaderMs <= 0 || racerMs <= 0) return null;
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
  const leaderMs = parseTimeToMsClient(params.leaderDisplay);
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
  const run1Ms = params.run1Display ? parseTimeToMsClient(params.run1Display) : null;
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

export function simulateNextListLocal(params: {
  discipline: string;
  season: number;
  results: number[];
  currentListPoints?: number;
  locale?: Locale;
}): ListSimResponse {
  const isFr = params.locale === 'fr';
  const dCode = normalizeDisciplineClient(params.discipline);
  const seasonInt = Number(params.season) || 2027;
  const countingSlots = seasonInt >= 2027 && (dCode === 'SL' || dCode === 'GS') ? 3 : 2;

  const cleaned = params.results
    .filter((n) => Number.isFinite(n) && n >= 0)
    .map((n) => roundHalfUp(n, 2))
    .sort((a, b) => a - b);

  const used = cleaned.slice(0, countingSlots);
  const curRounded =
    params.currentListPoints !== undefined &&
    Number.isFinite(params.currentListPoints) &&
    params.currentListPoints >= 0
      ? roundHalfUp(params.currentListPoints, 2)
      : null;

  if (used.length === 0) {
    return {
      discipline: dCode,
      season: seasonInt,
      counting_slots: countingSlots,
      results_used: [],
      raw_average: null,
      multiplier: 1.0,
      penalty_flag: curRounded !== null ? '>' : '',
      penalty_note: isFr
        ? 'Aucun résultat saisi ; la liste de base ou actuelle est conservée.'
        : 'No race results entered; retains Base/Current list fallback.',
      simulated_points: curRounded,
      current_list_points: curRounded,
      delta_vs_current: curRounded !== null ? 0 : null,
    };
  }

  const missing = countingSlots - used.length;
  const rawAvg = used.reduce((acc, v) => acc + v, 0) / used.length;
  const rawAvgDisp = roundHalfUp(rawAvg, 2);

  let multiplier = 1.0;
  let flag = '*';
  let note = isFr
    ? `Moyenne complète sur ${countingSlots} résultats (${dCode}, saison ${seasonInt}).`
    : `Full ${countingSlots}-result average (${dCode}, season ${seasonInt}).`;
  if (missing === 1) {
    multiplier = 1.2;
    flag = countingSlots === 3 ? '^' : '+';
    note = isFr
      ? `Majoration +20 % pour 1 résultat manquant (${used.length}/${countingSlots} en ${dCode} ${seasonInt}).`
      : `+20% single missing result penalty (${used.length}/${countingSlots} results for ${dCode} ${seasonInt}).`;
  } else if (missing >= 2) {
    multiplier = 1.44;
    flag = '^^';
    note = isFr
      ? `Majoration +44 % (×1,44) pour 2 résultats manquants (1/${countingSlots} en ${dCode} ${seasonInt}).`
      : `+44% (x1.44) two missing results penalty (1/${countingSlots} results for ${dCode} ${seasonInt}).`;
  }

  const simulated = roundHalfUp(rawAvg * multiplier, 2);
  const delta = curRounded !== null ? roundHalfUp(simulated - curRounded, 2) : null;

  return {
    discipline: dCode,
    season: seasonInt,
    counting_slots: countingSlots,
    results_used: used,
    raw_average: rawAvgDisp,
    multiplier,
    penalty_flag: flag,
    penalty_note: note,
    simulated_points: simulated,
    current_list_points: curRounded,
    delta_vs_current: delta,
  };
}
