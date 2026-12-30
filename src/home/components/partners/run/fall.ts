import { clamp, COURSE, smooth } from './course';
import { GATE } from './gateArt';
import { UPRIGHT } from './world';

/**
 * How a gate goes down. The racer takes the inside pole on the body, the pole turns on its hinge at the snow, and the
 * cloth is torn off the outside pole and follows. The cloth is worked out once, when the engine starts, as threads
 * between points under their own weight, and kept as a table of places: the run can then be shown at any moment.
 *
 * Metres and seconds, as the racer lives them. x runs along the gate from the inside pole to the outside one, y away
 * from the snow, z down the hill. The gate of a left turn is the mirror of the gate of a right turn.
 */

/** Where the body holds the pole at first, how long it takes to have it at speed, and which way it goes down. */
const BODY = { high: 1.2, give: 0.014, across: 0.55, down: 0.835 };
/** The pole lies on the snow at this lean, and comes up again a little, twice. */
const FLAT = 1.545;
/** The body lets go when its hold has slid up to the top of the pole. From there the pole falls by itself. */
const slid = (t: number) => (COURSE.speed * t * t) / (t + BODY.give);
const held = (t: number) => Math.atan(slid(t) / BODY.high);

const FREE = (() => {
  let t = 0;
  while (Math.hypot(slid(t), BODY.high) < GATE.pole) t += 0.0005;
  return { t, lean: held(t), turn: (held(t) - held(t - 0.0005)) / 0.0005 };
})();
const RATE = 1200;
/** The lean of the pole after it is let go, for every step of the clockwork below. */
const LEANS = (() => {
  const out = [FREE.lean];
  let [lean, turn] = [FREE.lean, FREE.turn];
  for (let i = 0; i < RATE; i += 1) {
    turn += (((1.5 * 9.81) / GATE.pole) * Math.sin(lean) + 40) / RATE;
    lean += turn / RATE;
    if (lean > FLAT) {
      lean = FLAT;
      turn *= -0.34;
      if (turn > -0.5) turn = 0;
    }
    out.push(lean);
  }
  return out;
})();

/** How far the inside pole leans, so many seconds after the racer touched it. */
export function leanAt(since: number) {
  if (since <= 0) return 0;
  if (since < FREE.t) return held(since);
  const k = Math.min((since - FREE.t) * RATE, RATE - 1);
  const i = Math.floor(k);
  return LEANS[i] + (LEANS[i + 1] - LEANS[i]) * (k - i);
}
export const LEAN = { across: BODY.across, down: BODY.down };

/** Seconds after the touch at which the cloth starts to come off the outside pole, top first, and how long that takes. */
const TEAR = { from: 0.085, over: 0.035 };
/** The outside pole stands. It is hauled towards the other one until the cloth lets go, and then rings. */
export const HAUL = { across: -0.8, down: 0.6 };
export function haulAt(since: number) {
  const free = Math.max(0, since - TEAR.from - TEAR.over / 2);
  return 0.09 * smooth(0.004, TEAR.from + TEAR.over / 2, since) * Math.exp(-9 * free) * Math.cos(38 * free);
}

/** The cloth's points, and the moments that are kept. */
export const FALL = { across: 25, up: 17, rows: 112, rate: 160 };
/** The places of the cloth's points: a row of x, y, z, 0 for every moment kept. The first row is the gate as it stands. */
export async function dropCloth(breathe: () => Promise<unknown>) {
  const { across: nx, up: ny, rows, rate } = FALL;
  const count = nx * ny;
  const p = new Float32Array(count * 3);
  const id = (i: number, j: number) => j * nx + i;
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const [a, b] = [i / (nx - 1), j / (ny - 1)];
      // It hangs a little full, as it does before the racer comes.
      p.set([a * GATE.wide, GATE.low + b * GATE.tall, Math.sin(a * Math.PI) * (0.3 + 0.7 * clamp((1 - b) / 0.7)) * 0.035], id(i, j) * 3);
    }
  }
  const old = Float32Array.from(p);

  // Threads: how long, and how much they give. The long ones are what makes it a cloth with body, not a net.
  const ties: number[] = [];
  const tie = (a: number, b: number, soft: number) =>
    ties.push(a, b, Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]), soft);
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      if (i + 1 < nx) tie(id(i, j), id(i + 1, j), 1);
      if (j + 1 < ny) tie(id(i, j), id(i, j + 1), 1);
      if (i + 1 < nx && j + 1 < ny) {
        tie(id(i, j), id(i + 1, j + 1), 0.35);
        tie(id(i + 1, j), id(i, j + 1), 0.35);
      }
      if (i + 2 < nx) tie(id(i, j), id(i + 2, j), 0.03);
      if (j + 2 < ny) tie(id(i, j), id(i, j + 2), 0.03);
    }
  }

  const out = new Float32Array(count * 4 * rows);
  const STEPS = 10;
  const h = 1 / (rate * STEPS);
  const pull = [0.2 * UPRIGHT.z * 9.81, -UPRIGHT.y * 9.81, UPRIGHT.z * 9.81];
  for (let row = 0; row < rows; row += 1) {
    for (let k = 0; k < count; k += 1) out.set([p[k * 3], p[k * 3 + 1], p[k * 3 + 2], 0], (row * count + k) * 4);
    if (row % 12 === 11) await breathe();
    for (let step = 1; step <= STEPS; step += 1) {
      const now = (row + step / STEPS) / rate;
      const [lean, haul] = [leanAt(now), haulAt(now)];
      // Torn off, it is brought down faster than its weight would do it: the racer behind it has to stay in sight.
      pull[1] = -UPRIGHT.y * (9.81 + 120 * smooth(TEAR.from, TEAR.from + TEAR.over, now));
      for (let k = 0; k < count; k += 1) {
        const o = k * 3;
        // Thin cloth is stopped by the air, and carried by the wind the racer drags along.
        const wake = 2 * Math.exp(-now * 9) * clamp(now / 0.03);
        for (let c = 0; c < 3; c += 1) {
          const v = (p[o + c] - old[o + c]) / h;
          old[o + c] = p[o + c];
          const wind = c === 2 ? wake * (0.7 + 0.6 * Math.sin(k * 1.7 + (k % nx) * 0.9)) : 0;
          p[o + c] += (v + (pull[c] - (v - wind) * 2.6) * h) * h;
        }
      }
      for (let t = 0; t < ties.length; t += 4) {
        const [a, b] = [ties[t] * 3, ties[t + 1] * 3];
        const [x, y, z] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
        const far = Math.sqrt(x * x + y * y + z * z);
        const give = ((far - ties[t + 2]) / (far || 1)) * 0.5 * ties[t + 3];
        p[a] += x * give; p[a + 1] += y * give; p[a + 2] += z * give;
        p[b] -= x * give; p[b + 1] -= y * give; p[b + 2] -= z * give;
      }
      for (let j = 0; j < ny; j += 1) {
        // The inside edge goes where its pole goes.
        const high = GATE.low + (j / (ny - 1)) * GATE.tall;
        p.set([Math.sin(lean) * BODY.across * high, Math.cos(lean) * high, Math.sin(lean) * BODY.down * high], id(0, j) * 3);
        if (now < TEAR.from + (1 - j / (ny - 1)) * TEAR.over) {
          p.set([GATE.wide + haul * HAUL.across * high, high, haul * HAUL.down * high], id(nx - 1, j) * 3);
        }
      }
      for (let k = 0; k < count; k += 1) {
        const o = k * 3;
        // Snow holds what lies on it. No two threads lie at quite the same height, or they would flicker.
        const floor = 0.018 + 0.012 * Math.sin(k * 2.4);
        if (p[o + 1] < floor) {
          p[o + 1] = floor;
          old[o + 1] = floor;
          old[o] += (p[o] - old[o]) * 0.12;
          old[o + 2] += (p[o + 2] - old[o + 2]) * 0.12;
        }
      }
    }
  }
  return out;
}
