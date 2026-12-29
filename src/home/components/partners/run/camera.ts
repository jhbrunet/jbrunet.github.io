import { bendAt, clamp, lineAt, mix, smooth, TURN_LENGTH, type V3 } from './course';

/**
 * The camera is a second skier: a few metres behind, on nearly the same line, a beat late. It looks down the
 * fall line and only partly after the racer, so the racer visibly crosses the hill in front of it.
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

/** Metres late the camera skier follows. */
const LATE = 1.4;

export function lensFor(aspect: number): Lens {
  // 0 on a wide screen, 1 on an upright phone.
  const tall = 1 - smooth(0.6, 1.4, aspect);
  return {
    focal: mix(1.46, 1.2, tall),
    behind: mix(7.2, 7.6, tall),
    height: mix(1.75, 1.9, tall),
    feet: mix(0.385, 0.335, tall),
  };
}

export function shotAt(u: number, lens: Lens, ground: (x: number, z: number) => number, aspect: number): Shot {
  const at = lineAt(u);
  const own = lineAt(u - LATE / TURN_LENGTH);
  const z = at.z - lens.behind;
  const x = own.x * 1.02;
  const eye: V3 = [x, ground(x, z) + lens.height, z];

  // Half way between the fall line and the racer; closer to the racer where the picture is narrow.
  const track = mix(0.86, 0.5, clamp((aspect - 0.6) / 0.9));
  const yaw = Math.atan2(at.x - x, lens.behind) * track;
  const drop = (lens.height + ground(x, z) - ground(at.x, at.z)) / Math.hypot(lens.behind, at.x - x);
  const pitch = Math.atan(drop) - Math.atan(lens.feet / lens.focal);
  // They bank with their own turn, a little.
  const roll = 0.035 * (bendAt(u - LATE / TURN_LENGTH) / bendAt(0.5));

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
