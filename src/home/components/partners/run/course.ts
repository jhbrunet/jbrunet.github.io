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
 * There the feet run on a radius of 12 m with 25 m/s2 across. The body swings less wide than the
 * feet, which leaves about 17 m/s2 for it to lean against: 59 degrees, and the film shows 55 to 60.
 *
 * "u" counts turns: the edges change at every whole u, the bend is tightest half way, and the gate stands
 * a little below that, at u = n + GATE_AT.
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
/** The clip starts this much of a turn before the edges change. */
export const CLIP_LEAD = 60 / 368;

/**
 * How fast time runs, 1 being life: real speed between the gates, slow from well above a gate until its pole is down.
 * One clock for everything: the clip has this ramp baked in, and the hill reads the same table.
 *
 * It is shaped over the seconds the viewer sits through, and as a ratio (from 0.4 to 0.8 feels as much as from 0.5
 * to 1), so that it is felt as one long swell: `brake` seconds down, `hold` at the bottom, `go` seconds up again, and
 * real speed for what is left. Speed, its change and the change of that are all continuous. `at` is the middle of the
 * slowest part, in turns.
 */
export const PACE = { slow: .409, brake: 1.15, hold: 0, go: 1.05, at: .57 };
/** One turn on screen, in frames of the clip and in seconds. The pace is tuned a hair to fit. */
export const CLIP_FRAMES = 135;
export const TURN_SECONDS = CLIP_FRAMES / 60;

const ease = (x: number) => {
  const t = clamp(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** The pace so many seconds after the middle of the slowest part, up to the next one. */
const paceAfter = (t: number) =>
  PACE.slow ** (1 - ease((t - PACE.hold / 2) / PACE.go) + ease((t - TURN_SECONDS + PACE.brake + PACE.hold / 2) / PACE.brake));

/** How much of a turn has gone by, at even steps of the seconds from one slowest moment to the next. */
const CLOCK = (() => {
  const gone = new Float64Array(STEPS + 1);
  const step = TURN_SECONDS / STEPS;
  for (let i = 0; i < STEPS; i += 1) {
    const [a, b, c] = [i, i + 0.5, i + 1].map((k) => paceAfter(k * step));
    gone[i + 1] = gone[i] + (a + 4 * b + c) / 6;
  }
  return gone.map((v) => v / gone[STEPS]);
})();

/** The step, with its fraction, at which a rising table reaches a value. */
function reach(table: Float64Array, value: number) {
  let [lo, hi] = [0, STEPS];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table[mid] <= value) lo = mid;
    else hi = mid;
  }
  return lo + (value - table[lo]) / (table[hi] - table[lo]);
}

/** Seconds on screen from the edge change to the slowest moment. */
const TO_SLOW = (1 - reach(CLOCK, 1 - PACE.at) / STEPS) * TURN_SECONDS;

/** Seconds on screen since the first edge change, for a place in the run. */
export function secondsAt(u: number) {
  const turn = Math.floor(u - PACE.at);
  return TO_SLOW + (turn + reach(CLOCK, u - PACE.at - turn) / STEPS) * TURN_SECONDS;
}

/** And back: where the run is after so many seconds on screen. */
export function placeAt(seconds: number) {
  const beat = (seconds - TO_SLOW) / TURN_SECONDS;
  const turn = Math.floor(beat);
  return PACE.at + turn + along(CLOCK, beat - turn);
}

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

/** How hard the edges bite, 0 at the edge change to 1 half way. */
export const biteAt = (u: number) => Math.abs(bendAt(u)) / bendAt(0.5);

/** The turn's length down the hill -> how far along the turn that is. For anything laid out on the snow by z. */
export function shareAt(z: number) {
  const turn = Math.floor(z / COURSE.spacing);
  return turn + reach(LINE.z, z - turn * COURSE.spacing) / STEPS;
}

/** The inside pole of a turn's gate: the one the racer goes round. */
export function poleAt(turn: number) {
  const at = lineAt(turn + GATE_AT);
  return { x: at.x + sideOf(turn) * COURSE.clearance, z: at.z };
}
