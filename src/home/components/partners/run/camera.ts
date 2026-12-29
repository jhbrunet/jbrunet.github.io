import { bendAt, clamp, mix, lineAt, smooth, type V3 } from './course';

/**
 * The camera is a second skier: a few metres behind, on a slightly wider line of their own. That line does
 * three things at once. The film gives the skis' direction against the line of sight, so where the camera
 * stands decides where they point on the hill. From here the racer moves against the line of sight as in the
 * film, within one degree on average: the skis run along their arc, and slip only where the real ones did. It rounds each pole on the outside with room to spare, so a gate never hides the racer.
 * And it is as smooth as a skier's.
 */
export interface Lens {
  /** Focal length, in heights of the picture. */
  focal: number;
  /** Metres behind the racer, and above the snow. */
  behind: number;
  height: number;
  /** Where the racer's feet stand in the picture: heights below its middle. */
  feet: number;
}

export interface Shot {
  eye: V3;
  right: V3;
  up: V3;
  ahead: V3;
  focal: number;
}

/** The camera's own line, metres to the right: at the edge change, at the bend, and a finer wave. */
const SWING = { change: 0.7, gate: -5.06, third: -0.53 };
/** It hangs back before a gate and closes up after it. */
const BREATH = { sin: 0.92, cos: -0.46 };
/** The camera leans this long after the racer, in turns. */
const LATE = 0.05;

export function lensFor(aspect: number): Lens {
  // 0 on a wide screen, 1 on an upright phone.
  const tall = 1 - smooth(0.6, 1.4, aspect);
  return {
    focal: mix(1.9, 1.45, tall),
    behind: 8.5,
    height: mix(0.42, 0.5, tall),
    feet: mix(0.385, 0.335, tall),
  };
}

export function shotAt(u: number, lens: Lens, ground: (x: number, z: number) => number, aspect: number): Shot {
  const at = lineAt(u);
  const swing = Math.PI * u;
  const behind = lens.behind + BREATH.sin * Math.sin(2 * swing) + BREATH.cos * Math.cos(2 * swing);
  const z = at.z - behind;
  const x = SWING.change * Math.cos(swing) + SWING.gate * Math.sin(swing) + SWING.third * Math.cos(3 * swing);
  const eye: V3 = [x, ground(x, z) + lens.height, z];

  // On the racer, as the film camera was: a camera that lags lets them drift over the picture, and the snow then
  // seems to pass across the skis instead of along them.
  const wide = clamp((aspect - 0.6) / 0.9);
  // A narrow picture has no room beside the racer, so there the camera looks into the turn, where the gate is.
  const into = mix(0.125, 0, wide) * (bendAt(u) / bendAt(0.5));
  const yaw = Math.atan2(at.x - x, behind) * mix(0.86, 1, wide) + into;
  const drop = (lens.height + ground(x, z) - ground(at.x, at.z)) / Math.hypot(behind, at.x - x);
  const pitch = Math.atan(drop) - Math.atan(lens.feet / lens.focal);
  // They bank with their own turn, a little.
  const roll = 0.035 * (bendAt(u - LATE) / bendAt(0.5));

  const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
  const r: V3 = [cy, 0, -sy];
  const t: V3 = [sy * sp, cp, cy * sp];
  return {
    eye,
    ahead: [sy * cp, -sp, cy * cp],
    right: [r[0] * cr - t[0] * sr, r[1] * cr - t[1] * sr, r[2] * cr - t[2] * sr],
    up: [t[0] * cr + r[0] * sr, t[1] * cr + r[1] * sr, t[2] * cr + r[2] * sr],
    focal: lens.focal,
  };
}
