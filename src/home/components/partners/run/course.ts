/**
 * The course: a pure function of "u", where u = turn number + how far through the footage that turn is.
 * One turn is one gate. Odd turns are the same footage mirrored. World units are metres:
 * x to the right, y up, z down the hill.
 */

/** Length of one turn of footage, in seconds. The slow motion at the gate is already in the clip. */
export const TURN_SECONDS = 160 / 60;

/** Clip time (even steps) -> share of the turn travelled. Flat where the clip is in slow motion. */
const TRAVEL = [
  0, 0.0318, 0.0636, 0.0954, 0.1272, 0.159, 0.1907, 0.2225, 0.2543, 0.2861,
  0.3179, 0.3497, 0.3815, 0.4133, 0.4451, 0.4769, 0.5086, 0.5404, 0.5722, 0.604,
  0.6358, 0.6676, 0.6963, 0.7168, 0.7315, 0.7434, 0.7547, 0.7659, 0.7772, 0.7885,
  0.7997, 0.811, 0.8223, 0.8336, 0.8457, 0.8604, 0.8795, 0.9053, 0.9364, 0.9682,
  1,
];

/** Where the skis touch the snow beside the body's axis, in body heights, against share of the turn. */
const FEET: ReadonlyArray<readonly [number, number]> = [
  [0, 0.33], [0.07, 0.25], [0.155, 0.12], [0.24, 0.03], [0.32, -0.04], [0.4, -0.115], [0.48, -0.19],
  [0.545, -0.267], [0.6, -0.32], [0.655, -0.336], [0.71, -0.347], [0.765, -0.36], [0.845, -0.364], [0.94, -0.352], [1, -0.33],
];

export const COURSE = {
  /** Metres from one gate to the next. */
  spacing: 30,
  /** Where along a turn its gate stands: late enough that its cloth hides the join between two turns. */
  gateAt: 0.89,
  /** How far the racer swings to each side of the fall line. */
  swing: 4,
  /** Where along a turn that swing is widest. */
  widest: 0.77,
  /** From the body's axis to the middle of the gate at the widest point. */
  clearance: 1.85,
  gateHeight: 2.75,
  /** Height of the racer standing, skis included. */
  racer: 1.8,
};

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Turns alternate: 1 as filmed (the gate is on the right), -1 mirrored. */
export const sideOf = (turn: number) => (((turn % 2) + 2) % 2 === 0 ? 1 : -1);

export function travelAt(seconds: number) {
  const f = clamp(seconds / TURN_SECONDS) * (TRAVEL.length - 1);
  const i = Math.min(TRAVEL.length - 2, Math.floor(f));
  return TRAVEL[i] + (TRAVEL[i + 1] - TRAVEL[i]) * (f - i);
}

/** The body's line down the hill. */
export const bodyX = (u: number) => {
  const a = Math.PI * (u - COURSE.widest);
  return -COURSE.swing * (Math.cos(a) + 0.045 * Math.cos(3 * a));
};

/** The skis' line, which swings wider than the body leaning in over them. */
export function skiX(u: number) {
  const turn = Math.floor(u);
  const s = u - turn;
  let i = 0;
  while (i < FEET.length - 2 && FEET[i + 1][0] < s) i += 1;
  const [a, b] = [FEET[i], FEET[i + 1]];
  const t = smooth(a[0], b[0], s) * 0.35 + clamp((s - a[0]) / (b[0] - a[0])) * 0.65;
  return bodyX(u) + sideOf(turn) * (a[1] + (b[1] - a[1]) * t) * COURSE.racer;
}

/** How hard the edges bite, 0 to 1: nothing on the crossing, everything at the gate. */
export function edge(u: number) {
  const s = u - Math.floor(u);
  return Math.max(1 - smooth(0, 0.2, s), smooth(0.46, 0.7, s));
}

/** Two turns meet while the cloth hides the racer: low as the last one ends, rising into the next. Metres. */
export const dipAt = (u: number) => 0.34 * (1 - smooth(0, 0.036, u - Math.floor(u)));

/** Which way the snow flies: until the edges change, still out of the turn before. */
export const throwOf = (u: number) => sideOf(Math.floor(u - 0.2));

export const gatePlace = (turn: number) => ({
  x: sideOf(turn) * (-COURSE.swing * 1.045 + COURSE.clearance),
  z: (turn + COURSE.gateAt) * COURSE.spacing,
});

export interface Lens {
  /** Focal length, in heights of the picture. */
  focal: number;
  /** How far behind the racer the camera skis. */
  behind: number;
  height: number;
  pitch: number;
  /** How far the picture turns from the racer towards the gate while passing it, in metres. */
  lead: number;
  /** Largest bank, radians. */
  bank: number;
}

const BEHIND = 9.6;

/** Follow cam: the racer keeps the same size on every screen that is wide enough for the gate beside them. */
export function lensFor(aspect: number): Lens {
  const narrow = 1 - smooth(0.62, 1.35, aspect);
  // The racer and the gate together are about 3.4 m wide at the gate.
  const focal = Math.min(2.36, (aspect * BEHIND) / (3.75 + 1.05 * narrow));
  return {
    focal,
    behind: BEHIND,
    height: 2.6 + 0.12 * narrow,
    pitch: 0.146 + 0.02 * narrow,
    lead: 0.62,
    bank: 0.011 * (1 - narrow),
  };
}

export interface Shot {
  eye: readonly [number, number, number];
  yaw: number;
  pitch: number;
  roll: number;
  focal: number;
}

/** The camera at u. It cuts the corners, so the gate just passed sweeps across it as the next turn begins. */
export function shotAt(u: number, lens: Lens): Shot {
  const L = COURSE.spacing;
  const line = (v: number) => -Math.cos(Math.PI * (v - COURSE.widest));
  const x = 1.28 * line(u - 0.13);
  const turn = Math.floor(u - 0.12);
  const s = u - turn;
  const by = smooth(0.38, 0.7, s) * (1 - smooth(0.86, 1.06, s));
  // A cameraman trails a little: the aim runs late and softer than the racer.
  const aim = 0.86 * bodyX(u - 0.018) + sideOf(turn) * lens.lead * by;
  return {
    eye: [x, lens.height, u * L - lens.behind],
    yaw: Math.atan2(aim - x, lens.behind),
    pitch: lens.pitch,
    roll: lens.bank * line(u - 0.02),
    focal: lens.focal,
  };
}
