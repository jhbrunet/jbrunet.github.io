import { biteAt, clamp, leanAt, sideOf } from './course';

/** One ski, seen from the point on the snow between the two boots. */
export interface Ski {
  /** Metres across the line, positive to the right. */
  x: number;
  /** Metres ahead along the line. */
  z: number;
  /** Metres off the snow. */
  y: number;
  /** How far it is tipped onto its edge, radians, positive to the right. */
  roll: number;
}

/** The clip starts this much of a turn before the edges change. */
export const CLIP_LEAD = 60 / 368;

/** The filmed racer's window: metres wide and high, and where the point between the boots lies in it. */
export const CARD = { w: 1600 / 520, h: 1152 / 520, x: 880 / 520, y: (1152 - 1096) / 520 };

/** Outside ski first. */
export function skisAt(u: number): [Ski, Ski] {
  const turn = Math.floor(u);
  const side = sideOf(turn);
  const bite = biteAt(u);
  const roll = clamp(leanAt(u) * 0.95, -1.1, 1.1);
  const half = 0.17 + 0.13 * bite;
  return [
    { x: -side * half, z: -0.05 * bite, y: 0, roll },
    { x: side * half, z: 0.16 * bite, y: 0, roll },
  ];
}
