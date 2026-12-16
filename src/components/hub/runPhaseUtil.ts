import type { LiveRaceResponse } from './types';

const NON_ACTIVE_RUN_DISPLAY = new Set([
  '',
  'DNS',
  'DNS1',
  'DNS2',
  'DNS3',
  'DNQ',
  'DNQ2',
  'NPS',
  '-',
]);

/**
 * Reconcile backend `run_phase` with actual live racer telemetry so an ongoing
 * Run 2 or Run 3 can never remain stuck displaying "RUN 1" or "BETWEEN RUNS"
 * after incremental polls or cache hydration.
 */
export function resolveEffectiveRunPhase(
  liveData: LiveRaceResponse | null
): string | null {
  if (!liveData) return null;
  const rawPhase = (liveData.run_phase || '').trim().toUpperCase();
  if (rawPhase === 'OFFICIAL' || rawPhase === 'CANCELLED') {
    return rawPhase;
  }

  const numRuns = liveData.num_runs || 2;
  let hasR3Active = false;
  let hasR2Active = false;

  for (const r of liveData.racers) {
    const st = (r.status || '').trim().toUpperCase();
    const r2Disp = (r.r2_display || '').trim().toUpperCase();
    const r3Disp = (r.r3_display || '').trim().toUpperCase();
    const interKeys = r.intermediates_cs ? Object.keys(r.intermediates_cs) : [];
    const speedKeys = r.speeds ? Object.keys(r.speeds) : [];
    const hasR2Split =
      interKeys.some((k) => k.startsWith('i2')) ||
      speedKeys.some((k) => k.startsWith('sp2'));
    const hasR3Split =
      interKeys.some((k) => k.startsWith('i3')) ||
      speedKeys.some((k) => k.startsWith('sp3'));

    if (
      (r.is_on_course && r.r2_ms !== null && r.r2_ms > 0) ||
      (r.r3_ms !== null && r.r3_ms > 0) ||
      st === 'DNF3' ||
      st === 'DSQ3' ||
      (!NON_ACTIVE_RUN_DISPLAY.has(r3Disp) &&
        (r3Disp !== 'ON COURSE' || r.is_on_course)) ||
      hasR3Split
    ) {
      hasR3Active = true;
    }

    if (
      (r.is_on_course && r.r1_ms !== null && r.r1_ms > 0) ||
      (r.r2_ms !== null && r.r2_ms > 0) ||
      st === 'DNF2' ||
      st === 'DSQ2' ||
      (!NON_ACTIVE_RUN_DISPLAY.has(r2Disp) &&
        (r2Disp !== 'ON COURSE' || r.is_on_course)) ||
      hasR2Split
    ) {
      hasR2Active = true;
    }
  }

  if (hasR3Active && numRuns >= 3) {
    return 'RUN_3';
  }
  if (
    hasR2Active &&
    (numRuns >= 2 ||
      rawPhase === 'RUN_1' ||
      rawPhase === 'BETWEEN_RUNS' ||
      rawPhase === 'START_LIST' ||
      !rawPhase)
  ) {
    if (numRuns >= 3 && rawPhase === 'BETWEEN_RUNS') {
      return 'BETWEEN_RUNS';
    }
    return 'RUN_2';
  }

  return rawPhase || null;
}
