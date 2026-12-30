import { bendAt, clamp, headingAt, lineAt, mix, sideOf, smooth, type V3 } from './course';

/**
 * The camera is a second skier: a few metres behind, close to the snow, on a line of their own that cuts inside
 * each gate. The film gives the skis' direction against the line of sight, so where the camera stands decides
 * where the skis point on the hill: from here that is where the racer is going, within four degrees on average.
 * It also turns with the racer. If it did not, the racer would slide across the picture, and the snow under the
 * skis would seem to pass sideways.
 */
export interface Lens {
  /** Focal length, in heights of the picture. */
  focal: number;
  /** Metres behind the racer, and above the snow. */
  behind: number;
  height: number;
  /** Where the racer's feet stand in the picture: heights below its middle. */
  feet: number;
  /** How far the camera leans towards the coming turn while the racer changes edge, in radians. */
  tip: number;
}

export interface Shot {
  eye: V3;
  right: V3;
  up: V3;
  ahead: V3;
  focal: number;
}

/** The camera's own line, metres to the right: two slow waves, each once over a right and a left turn. */
const SWING = { change: 1.58, gate: -4.95, third: 0.12 };
/** It hangs back before a gate and closes up after it. */
const BREATH = { sin: 0.92, cos: -0.46 };
/** The camera leans this long after the racer, in turns. */
const LATE = 0.05;
/** On a phone it does not follow the racer so soon once the gate is hit, or the pole would be gone before it stands again: from, most, over. */
const STAY = { from: 0.65, most: 0.82, over: 1.35, aim: 0.075 };
/** How far it leans at the apex, in radians. */
const BANK = 0.02;
/** The racer's heading as they change edge, their steepest. */
const STEEPEST = headingAt(1);

export function lensFor(aspect: number): Lens {
  // 0 on a wide screen, 1 on an upright phone.
  const tall = 1 - smooth(0.6, 1.4, aspect);
  return {
    focal: mix(1.9, 1.45, tall),
    behind: 8.5,
    height: mix(0.32, 0.34, tall),
    feet: mix(0.385, 0.335, tall),
    tip: mix(0.063, 0.08, tall),
  };
}

export function shotAt(u: number, lens: Lens, ground: (x: number, z: number) => number, aspect: number): Shot {
  const at = lineAt(u);
  const swing = Math.PI * u;
  const behind = lens.behind + BREATH.sin * Math.sin(2 * swing) + BREATH.cos * Math.cos(2 * swing);
  const z = at.z - behind;
  const x = SWING.change * Math.cos(swing) + SWING.gate * Math.sin(swing) + SWING.third * Math.sin(3 * swing);
  const eye: V3 = [x, ground(x, z) + lens.height, z];

  // It looks at the racer.
  const wide = clamp((aspect - 0.6) / 0.9);
  // A narrow picture has no room beside the racer, so there the camera looks into the turn, where the gate is.
  const stay = [0, 1].reduce((sum, ago) => {
    const w = u - Math.floor(u) + ago;
    return sum - sideOf(Math.floor(u) - ago) * smooth(STAY.from, STAY.most, w) * (1 - smooth(STAY.most, STAY.over, w));
  }, 0);
  const into = mix(0.1, 0, wide) * (bendAt(u) / bendAt(0.5)) + mix(STAY.aim, 0, wide) * stay;
  const yaw = Math.atan2(at.x - x, behind) * mix(0.95, 1, wide) + into;
  const drop = (lens.height + ground(x, z) - ground(at.x, at.z)) / Math.hypot(behind, at.x - x);
  const pitch = Math.atan(drop) - Math.atan(lens.feet / lens.focal);
  // They bank a little with their own turn, and more into the next one while the racer crosses the hill. With that
  // the tracks run out of the tails the way the filmed skis point, within three degrees.
  const roll = BANK * (bendAt(u - LATE) / bendAt(0.5)) - lens.tip * (headingAt(u) / STEEPEST);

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
