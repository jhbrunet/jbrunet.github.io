/** Development check: does every lift stand and hang the way a real one could? Never called in production. */
import type { ClearanceField } from './kit';
import { STRIDE, type LiftPath } from './liftPath';
import { OBJECT_SIZE } from './layout';
import type { TerrainBundle } from './terrain';

const DEG = 180 / Math.PI;

export interface LiftReport {
  id: string;
  towers: number;
  /** Tallest tower as a multiple of OBJECT_SIZE.tower */
  tallest: number;
  /** Steepest ground under a tower, degrees */
  towerSlope: number;
  /** Towers well inside a piste, not counting the open aprons around the stations */
  onPiste: number;
  longestSpan: number;
  /** Lowest rope height over the snow between the stations, against what the carriers need */
  clearance: number;
  needs: number;
  /** Sharpest change of the rope's angle at a tower, degrees */
  bend: number;
  /** Ground slope under the base and top stations, degrees, and how far they slid along the line */
  stationSlope: [number, number];
  heights: number[];
  slopes: number[];
  problems: string[];
}

export function auditLift(path: LiftPath, terrain: TerrainBundle, pistes: ClearanceField): LiftReport {
  const { spec, style, towers, table, samples, length, upLength } = path;
  const slopeAt = (x: number, z: number) => Math.acos(Math.min(1, terrain.normalAt(x, z).y)) * DEG;
  const heights = towers.map((t) => t.rope - t.ground);
  const slopes = towers.map((t) => slopeAt(t.x, t.z));
  const stops = [style.stationHalf, ...towers.map((t) => t.s), path.span - style.stationHalf];
  let clearance = Infinity;
  let bend = 0;
  const up = Math.floor((upLength / length) * samples);
  for (let i = 0; i < samples; i += 1) {
    const o = i * STRIDE;
    const x = table[o];
    const z = table[o + 2];
    const s = (x - spec.base.x) * path.dx + (z - spec.base.z) * path.dz;
    // Within a few steps of a terminal the rope is still coming up from the wheel
    if (s > style.stationHalf + 0.25 && s < path.span - style.stationHalf - 0.25) clearance = Math.min(clearance, table[o + 1] - table[o + 12]);
  }
  const height = (s: number) => {
    // Up line only: arc length is monotonic in s
    let lo = 0;
    let hi = up;
    const along = (i: number) => (table[i * STRIDE] - spec.base.x) * path.dx + (table[i * STRIDE + 2] - spec.base.z) * path.dz;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (along(mid) < s) lo = mid;
      else hi = mid;
    }
    const a = along(lo);
    const b = along(hi);
    const t = (s - a) / (b - a || 1);
    return table[lo * STRIDE + 1] * (1 - t) + table[hi * STRIDE + 1] * t;
  };
  for (const t of towers) {
    const e = 0.09;
    const before = Math.atan((height(t.s - 0.01) - height(t.s - e)) / (e - 0.01));
    const after = Math.atan((height(t.s + e) - height(t.s + 0.01)) / (e - 0.01));
    bend = Math.max(bend, Math.abs(after - before) * DEG);
  }
  const report: LiftReport = {
    id: spec.id,
    towers: towers.length,
    tallest: Math.max(...heights) / OBJECT_SIZE.tower,
    towerSlope: Math.max(...slopes),
    onPiste: towers.filter((t) => t.s > 0.8 && t.s < path.span - 0.8 && pistes.at(t.x, t.z) < -0.12).length,
    longestSpan: Math.max(...stops.slice(1).map((s, i) => s - stops[i])),
    clearance,
    needs: style.clearance,
    bend,
    stationSlope: [slopeAt(spec.base.x, spec.base.z), slopeAt(spec.top.x, spec.top.z)],
    heights,
    slopes,
    problems: [],
  };
  const cap = spec.kind === 'gondola' ? 2.2 : 1.6;
  if (report.tallest > cap * 1.06) report.problems.push('stilt');
  if (report.towerSlope > 40) report.problems.push('tower on a cliff');
  if (report.onPiste > 0) report.problems.push('tower on a piste');
  if (clearance < style.clearance * 0.8) report.problems.push('rope too low');
  if (bend > 25) report.problems.push('rope kink');
  if (Math.max(...report.stationSlope) > 30) report.problems.push('station on a slope');
  return report;
}

export const auditLifts = (paths: readonly LiftPath[], terrain: TerrainBundle, pistes: ClearanceField): LiftReport[] =>
  paths.filter((p) => p.spec.kind !== 'carpet').map((p) => auditLift(p, terrain, pistes));
