/**
 * The course: one physical turn that everything else reads.
 *
 * The racer carves, so they always travel exactly where their skis point. That is why the line is not
 * drawn: only the heading is chosen, and the line is what a pair of skis on that heading leaves behind.
 *
 *   heading   h(s)  = -HEADING cos(pi s / S)    s = metres skied since the edge change, S = one turn
 *   line      dx/ds = sin h,  dz/ds = cos h
 *   curvature k     = dh/ds                     tightest at the gate, zero at the edge change
 *   lean      tan a = v^2 k / g                 what it takes to stand up against that curve at that speed
 *
 * "u" counts turns: the edges change at every whole u, and the gate stands half way, at u = n + 0.5.
 * Units are metres and seconds. x is to the right, y away from the snow, z down the hill.
 */

export type V3 = readonly [number, number, number];

export const COURSE = {
  /** From one gate to the next, down the hill. */
  spacing: 26,
  /** How far across the hill the skis point as the edges change, in radians: 32 degrees. */
  heading: 0.5585,
  /** Metres per second: 58 km/h, a club giant slalom. */
  speed: 16,
  /** The hill drops this much, in radians: 17 degrees, a red run. */
  slope: 0.297,
  /** From the skis to the turning pole, at the gate. The body leans in over that gap. */
  clearance: 1.72,
  /** The whole setting comes round again after this many turns. */
  lap: 8,
  gravity: 9.81,
};

/** How much slower than life the run plays, so that a gate can be read: the clip's 184 frames, one to a screen refresh. */
export const TURN_SECONDS = 184 / 60;

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Turns alternate: 1 bends to the right, with its gate on the right; -1 is the mirror image. */
export const sideOf = (turn: number) => (((turn % 2) + 2) % 2 === 0 ? 1 : -1);

/** One turn to the right, integrated once: x and z at even steps of the way along it. */
const STEPS = 512;
const LINE = (() => {
  const x = new Float64Array(STEPS + 1);
  const z = new Float64Array(STEPS + 1);
  const h = (i: number) => -COURSE.heading * Math.cos((Math.PI * i) / STEPS);
  for (let i = 0; i < STEPS; i += 1) {
    // Simpson's rule on each step.
    const [a, b, c] = [h(i), h(i + 0.5), h(i + 1)];
    x[i + 1] = x[i] + (Math.sin(a) + 4 * Math.sin(b) + Math.sin(c)) / 6;
    z[i + 1] = z[i] + (Math.cos(a) + 4 * Math.cos(b) + Math.cos(c)) / 6;
  }
  const metre = COURSE.spacing / z[STEPS];
  return { x: x.map((v) => v * metre), z: z.map((v) => v * metre), length: STEPS * metre };
})();

/** Metres skied in one turn. A little more than the spacing, since the line is not straight. */
export const TURN_LENGTH = LINE.length;

const along = (table: Float64Array, share: number) => {
  const f = clamp(share) * STEPS;
  const i = Math.min(STEPS - 1, Math.floor(f));
  return mix(table[i], table[i + 1], f - i);
};

/** Where the skis run. */
export function lineAt(u: number) {
  const turn = Math.floor(u);
  return { x: sideOf(turn) * along(LINE.x, u - turn), z: turn * COURSE.spacing + along(LINE.z, u - turn) };
}

/** Where the skis point, in radians: 0 is straight down the hill, positive to the right. It is also where they go. */
export const headingAt = (u: number) => {
  const turn = Math.floor(u);
  return -sideOf(turn) * COURSE.heading * Math.cos(Math.PI * (u - turn));
};

/** How tightly the line bends, per metre. Positive bends to the right. */
export const bendAt = (u: number) => {
  const turn = Math.floor(u);
  return (sideOf(turn) * COURSE.heading * Math.PI * Math.sin(Math.PI * (u - turn))) / TURN_LENGTH;
};

/** How far over the racer has to lean to hold that bend at that speed. Radians, positive to the right. */
export const leanAt = (u: number) => Math.atan((COURSE.speed ** 2 * bendAt(u)) / COURSE.gravity);

/** How hard the edges bite, 0 at the edge change to 1 at the gate. */
export const biteAt = (u: number) => Math.abs(bendAt(u)) / bendAt(0.5);

/** The turn's length down the hill -> how far along the turn that is. For anything laid out on the snow by z. */
export function shareAt(z: number) {
  const turn = Math.floor(z / COURSE.spacing);
  const rest = z - turn * COURSE.spacing;
  let [lo, hi] = [0, STEPS];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (LINE.z[mid] <= rest) lo = mid;
    else hi = mid;
  }
  return turn + (lo + (rest - LINE.z[lo]) / (LINE.z[hi] - LINE.z[lo])) / STEPS;
}

/** The inside pole of a turn's gate: the one the racer goes round. */
export function poleAt(turn: number) {
  const at = lineAt(turn + 0.5);
  return { x: at.x + sideOf(turn) * COURSE.clearance, z: at.z };
}
