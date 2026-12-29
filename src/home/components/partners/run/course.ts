/**
 * The course: one physical turn that everything else reads.
 *
 * The numbers are measured in the racer's own film, not chosen: the pan gives the speed across the hill,
 * the skis (1.93 m long) give their direction against the camera, and the two agree within five degrees
 * from before the gate to the end of the turn. So the racer carves, and the line is what a pair of skis on
 * that heading leaves behind.
 *
 *   heading   h(s)  = -HEADING cos(pi s / S)    s = metres skied since the edge change, S = one turn
 *   line      dx/ds = sin h,  dz/ds = cos h
 *   curvature k     = dh/ds                     tightest half way, zero at the edge change
 *
 * At the apex the feet run on a radius of 12 m with 25 m/s2 across. The body swings less wide than the
 * feet, which leaves about 17 m/s2 for it to lean against: 59 degrees, and the film shows 55 to 60.
 *
 * "u" counts turns: the edges change at every whole u, the bend is tightest at u = n + 0.5, and the gate
 * stands a little under that, at u = n + GATE_AT, where the film has the arms closed against the pole.
 * Units are metres and seconds. x is to the right, y away from the snow, z down the hill.
 */

export type V3 = readonly [number, number, number];

export const COURSE = {
  /** From one gate to the next, down the hill: what the speed and the film's 368 frames at 240 a second add up to. */
  spacing: 24,
  /** How far across the hill the racer travels as the edges change, in radians: 40 degrees. */
  heading: 0.698,
  /** Metres per second: 64 km/h. */
  speed: 17.7,
  /** The hill drops this much, in radians: 16 degrees, where gravity just feeds air, snow and skis at that speed. */
  slope: 0.28,
  /** From the skis to the turning pole, at the gate. The body leans in over that gap. */
  clearance: 0.8,
  /** The whole setting comes round again after this many turns. */
  lap: 8,
  gravity: 9.81,
};

/** Where the gate stands in its turn: 2.7 m below the apex. In the film the pole lies against the closed arms here. */
export const GATE_AT = 0.614;

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Turns alternate: 1 bends to the right, with its gate on the right; -1 is the mirror image. */
export const sideOf = (turn: number) => (((turn % 2) + 2) % 2 === 0 ? 1 : -1);

/**
 * How fast the run plays, against life: slow while a gate comes up and goes by, so that it can be read, and as fast
 * as it was skied in between. In turns, from one gate's slow part to the next.
 */
export const PACE = { slow: 0.35, full: 1, speedUp: [0.66, 0.8], slowDown: [1.26, 1.43] } as const;
export function paceAt(u: number) {
  // From the middle of one slow part to the middle of the next.
  const v = u - Math.floor(u - 0.54);
  const ease = (a: number, b: number) => {
    const t = clamp((v - a) / (b - a));
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  return PACE.slow + (PACE.full - PACE.slow) * (ease(...PACE.speedUp) - ease(...PACE.slowDown));
}

/** The clip starts this much of a turn before the edges change. */
export const CLIP_LEAD = 60 / 368;
/** The clip: one turn, one frame to a screen refresh. */
export const CLIP_FRAMES = 150;
export const TURN_SECONDS = CLIP_FRAMES / 60;

/** Seconds into the clip at even steps of the turn. The slow part is tuned a hair, so that a turn is a whole number of frames. */
const BEATS = 736;
const CLOCK = (() => {
  const at = new Float64Array(BEATS + 1);
  for (let i = 0; i < BEATS; i += 1) at[i + 1] = at[i] + 1 / paceAt((i + 0.5) / BEATS - CLIP_LEAD);
  return at.map((v) => (v / at[BEATS]) * TURN_SECONDS);
})();

/** Seconds into the clip -> how much of its turn has gone by. */
export function turnedAt(seconds: number) {
  const t = clamp(seconds, 0, TURN_SECONDS);
  let [lo, hi] = [0, BEATS];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (CLOCK[mid] <= t) lo = mid;
    else hi = mid;
  }
  return (lo + (t - CLOCK[lo]) / (CLOCK[hi] - CLOCK[lo])) / BEATS;
}

/** The other way round: when the clip shows this much of its turn. */
export function secondsAt(share: number) {
  const f = clamp(share) * BEATS;
  const i = Math.min(BEATS - 1, Math.floor(f));
  return mix(CLOCK[i], CLOCK[i + 1], f - i);
}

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
/** Seconds that took in life. */
export const TURN_LIFE = TURN_LENGTH / COURSE.speed;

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

/** Where the racer goes, in radians: 0 is straight down the hill, positive to the right. */
export const headingAt = (u: number) => {
  const turn = Math.floor(u);
  return -sideOf(turn) * COURSE.heading * Math.cos(Math.PI * (u - turn));
};

/** How tightly the line bends, per metre. Positive bends to the right. */
export const bendAt = (u: number) => {
  const turn = Math.floor(u);
  return (sideOf(turn) * COURSE.heading * Math.PI * Math.sin(Math.PI * (u - turn))) / TURN_LENGTH;
};

/** How hard the edges bite, 0 at the edge change to 1 at the apex. */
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
  const at = lineAt(turn + GATE_AT);
  return { x: at.x + sideOf(turn) * COURSE.clearance, z: at.z };
}
