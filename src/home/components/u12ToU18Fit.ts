import { SEASON_SITES } from './skiRange/layout';

export interface RangeFit {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  /** World width across the screen at the look-at point */
  width: number;
}

/** What has to be on screen: every ranking, and each halo with its full width ([x, y, z, half width]). */
const KEEP: ReadonlyArray<readonly [number, number, number, number]> = [
  ...SEASON_SITES.map((s) => [s.x, s.y, s.z, 2.5] as const),
  ...([[1, 9, 5], [3, 10, 6], [5, 11, 7], [7, 15, 8.8]] as const).map(
    ([i, top, half]) => [SEASON_SITES[i].x, SEASON_SITES[i].y + top, SEASON_SITES[i].z, half] as const
  ),
];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Small screens: the closest view that holds the whole range, whatever the shape of the screen. Wide ones look
 * at it from the front; tall ones from the first resort, so the range climbs across the picture to first place.
 */
export function fitRange(aspect: number, fovTan: number): RangeFit {
  const tall = Math.min(1, Math.max(0, (1.5 - aspect) / 0.6));
  const yaw = mix(0.2, -0.78, tall);
  const pitch = mix(0.085, 0.29, tall);
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const up = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)];
  const at = [2, 8, 0];
  let distance = 200;
  // Settles in a few rounds: centre what must be seen, then back off or close in until it just fits
  for (let round = 0; round < 24; round += 1) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const p of KEEP) {
      const v = [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
      const dot = (a: readonly number[]) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2];
      const reach = (distance - dot(back)) * fovTan;
      const sx = dot(right) / (reach * aspect);
      const half = p[3] / (reach * aspect);
      const sy = dot(up) / reach;
      x0 = Math.min(x0, sx - half);
      x1 = Math.max(x1, sx + half);
      y0 = Math.min(y0, sy);
      y1 = Math.max(y1, sy);
    }
    const moveX = ((x0 + x1) / 2) * distance * fovTan * aspect;
    const moveY = ((y0 + y1) / 2 - mix(0.06, -0.02, tall)) * distance * fovTan;
    for (let k = 0; k < 3; k += 1) at[k] += right[k] * moveX + up[k] * moveY;
    distance *= Math.max((x1 - x0) / 1.94, (y1 - y0) / 1.45);
  }
  return { x: at[0], y: at[1], z: at[2], yaw, pitch, width: distance * 2 * fovTan * aspect };
}
