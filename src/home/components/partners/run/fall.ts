import { clamp, COURSE } from './course';
import { GATE } from './gateArt';
import { UPRIGHT } from './world';

/**
 * How a gate goes down and comes up again. One system: the racer hits the inside pole, the pole turns on its spring at
 * the snow and pulls the cloth, and the cloth pulls the outside pole. The cloth stays on both. It is worked out once,
 * when the engine starts, and kept as a table of places: the run can then be shown at any moment, and at any speed.
 *
 * Metres, seconds, kilos, as the racer lives them. x runs along the gate from the inside pole to the outside one, y away
 * from the snow, z down the hill. The gate of a left turn is the mirror of the gate of a right turn.
 */

/**
 * Both poles, by the FIS rules for flex poles: 1.8 m out of the snow, 250 g a metre. (The page draws them, and the
 * cloth, larger than that.) The inside one turns on a spring that takes 4.4 Nm to open and 9 Nm to lay flat. The
 * outside one need not give way by the rules: it is the stiff one, and swings as fast as the one in the film.
 */
const POLE = { long: 1.8, mass: 0.25 * 1.8 };
const TURNS = (POLE.mass * POLE.long ** 2) / 3;
const spring = [(lean: number) => (4.4 + 2.9 * lean) * Math.tanh(lean / 0.02), (lean: number) => 500 * lean];
/** The part of a pole's speed that is lost every second. */
const slow = [0.5, 10];
/** The hinge closes with a knock each time the pole comes upright: the faster, the more of its speed it loses there. */
const knock = (speed: number) => 1 / (1 + speed / 2);
/** The tip lags behind and swings nine times a second, as the poles in the film do. */
const WHIP = { beat: 2 * Math.PI * 9.2, fade: 0.1, share: 0.05 };
/** Where the racer's arm meets the pole, which way it pushes, and how much faster than the arm the pole flies off. */
const BODY = { high: 0.95, across: 0.88, down: 0.475, strike: 1.17 };
/**
 * The lean at which the pole lies on the snow. It slaps down and bends, and the bend throws it back: that takes half a
 * beat of its own swing. So long it lies there (seconds), and then it leaves with this part of its speed.
 */
const FLAT = 1.53;
const LIES = Math.PI / WHIP.beat;
const BOUNCE = 0.95;
/** The cloth weighs what a real panel of 75 by 50 cm does. */
const PANEL = 0.06;
/**
 * Its sleeves slide along the poles, so far at most (metres). Rubber cords hold them up, and only their weight brings
 * them down again: a pole that springs back throws the cloth outwards, so it comes up high and then settles.
 */
const SLIDE = { down: 0.55, up: 0.2, cord: 0.05, rub: 0.0015 };
/** Folds of the cloth stay this far apart, while it is folded (from, to). */
const FOLD = { apart: 0.07, from: 0.085, to: 0.26 };

/** The cloth's points, and the moments that are kept. */
export const FALL = { across: 25, up: 17, rows: 80, rate: 160 };

/** Every moment kept: for the inside and the outside pole the way it points and where its tip has swung to (x, y, z each). */
export type Fall = {
  cloth: Float32Array;
  poles: Float32Array;
  /** When the pole slaps the snow, and which way it points then. */
  slap: { since: number; way: number[] };
};
/** One of the poles, so many seconds after the touch. */
export function poseAt({ poles }: Pick<Fall, 'poles'>, outside: number, since: number) {
  const k = clamp(since * FALL.rate, 0, FALL.rows - 1.001);
  const at = Math.floor(k) * 12 + outside * 6;
  const v = [0, 1, 2, 3, 4, 5].map((i) => poles[at + i] + (poles[at + 12 + i] - poles[at + i]) * (k - Math.floor(k)));
  return { way: v.slice(0, 3), tip: v.slice(3) };
}

/** Works it out. The first moment is the gate as it stands. */
export async function dropGate(breathe: () => Promise<unknown>): Promise<Fall> {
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
  const rush = new Float32Array(count * 3);

  // Threads: how long, and how much they give. The long ones make it cloth with body, that folds round and not in
  // creases. Across, they stop short of the poles: cloth that will not bend must not push a pole away.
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
      for (const [reach, soft] of [[2, 0.15], [4, 0.05]]) {
        if (i && i + reach + 1 < nx) tie(id(i, j), id(i + reach, j), soft);
        if (j + reach < ny) tie(id(i, j), id(i, j + reach), soft);
      }
    }
  }

  const threads = Float32Array.from(ties);
  /** Two places on the cloth that are no neighbours do not come closer than its folds may. */
  const unfold = () => {
    const near = FOLD.apart;
    for (let a = 0; a < count; a += 1) {
      const [x, y, z, i] = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2], a % nx];
      for (let b = a + 4; b < count; b += 1) {
        const v = p[b * 3 + 1] - y;
        if (v > near || v < -near) continue;
        const u = p[b * 3] - x;
        if (u > near || u < -near) continue;
        const w = p[b * 3 + 2] - z;
        const far = u * u + v * v + w * w;
        if (far > near * near || (b < a + 4 * nx && Math.abs(i - (b % nx)) < 4)) continue;
        const push = (near / Math.sqrt(far + 1e-9) - 1) * 0.25;
        p[a * 3] -= u * push; p[a * 3 + 1] -= v * push; p[a * 3 + 2] -= w * push;
        p[b * 3] += u * push; p[b * 3 + 1] += v * push; p[b * 3 + 2] += w * push;
      }
    }
  };

  // The poles: which way each points, how fast that changes, and the same for the swing of its tip.
  const posts = [0, 1].map(() => ({ way: [0, 1, 0], was: [0, 1, 0], tip: [0, 0, 0], sway: [0, 0, 0], turn: [0, 0, 0], lean: 0, closing: false }));
  /** Where a pole is, so high up along it. */
  const spot = (k: number, high: number) => {
    const { way } = posts[k];
    return [k * GATE.wide + way[0] * high, way[1] * high, way[2] * high];
  };
  const unit = (v: number[]) => {
    const long = Math.hypot(v[0], v[1], v[2]);
    v[0] /= long; v[1] /= long; v[2] /= long;
  };

  const sleeves = [0, 1].map(() => Array.from({ length: ny }, (_, j) => GATE.low + (j / (ny - 1)) * GATE.tall));
  const STEPS = 6;
  const SWEEPS = 6;
  const h = 1 / (FALL.rate * STEPS);
  const speck = PANEL / count;
  const cloth = new Float32Array(count * 4 * rows);
  const poles = new Float32Array(12 * rows);
  let slap: Fall['slap'] | undefined;
  /** How fast the pole came down, in radians a second, until it is thrown back. */
  let thrown = 0;
  const pull = [0.2 * UPRIGHT.z * 9.81, -UPRIGHT.y * 9.81, UPRIGHT.z * 9.81];
  for (let row = 0; row < rows; row += 1) {
    for (let k = 0; k < count; k += 1) {
      // What the tips swing, the cloth swings with them: all of it at the pole, half of it halfway.
      const outside = (k % nx) / (nx - 1);
      const [a, b] = sleeves.map((high) => (high[Math.floor(k / nx)] / GATE.pole) ** 2);
      for (let c = 0; c < 3; c += 1) {
        const swing = posts[0].tip[c] * a * (1 - outside) + posts[1].tip[c] * b * outside;
        cloth[(row * count + k) * 4 + c] = p[k * 3 + c] + swing;
      }
    }
    posts.forEach(({ way, tip }, k) => poles.set([...way, ...tip], row * 12 + k * 6));
    if (row % 4 === 3) await breathe();
    for (let step = 1; step <= STEPS; step += 1) {
      const now = (row + step / STEPS) / rate;

      posts.forEach((post, k) => {
        const { way, was, turn } = post;
        const flat = Math.hypot(way[0], way[2]);
        const lean = Math.atan2(flat, way[1]);
        // The spring pulls it upright, its own weight pulls it down.
        const force = (((1.5 * 9.81) / POLE.long) * Math.sin(lean) - spring[k](lean) / TURNS) / (flat || 1);
        const before = [...turn];
        for (let c = 0; c < 3; c += 1) {
          turn[c] = (way[c] - was[c]) / h;
          was[c] = way[c];
        }
        const closing = lean < post.lean;
        let kept = Math.exp(-slow[k] * h);
        if (!k && post.closing && !closing && lean < 0.3) kept = knock(Math.hypot(turn[0], turn[2]));
        post.lean = lean;
        post.closing = closing;
        // The hinge opens one way at a time: what would swing the pole around, instead of up or down, rubs off.
        const [ox, oz] = [way[0] / (flat || 1), way[2] / (flat || 1)];
        const out = turn[0] * ox + turn[2] * oz;
        const round = kept * Math.exp(-15 * h);
        turn[0] = ox * out * kept + (turn[0] - ox * out) * round + force * way[0] * h;
        turn[2] = oz * out * kept + (turn[2] - oz * out) * round + force * way[2] * h;
        for (let c = 0; c < 3; c += 1) way[c] += turn[c] * h;
        unit(way);
        if (k === 0) {
          // The racer's arm: the pole is never behind it, as long as the pole reaches that far.
          const gone = COURSE.speed * now;
          if (Math.hypot(gone, BODY.high) < GATE.pole) {
            const short = ((gone / BODY.high) * way[1] - (way[0] * BODY.across + way[2] * BODY.down)) * BODY.strike;
            if (short > 0) {
              way[0] += short * BODY.across;
              way[2] += short * BODY.down;
              unit(way);
            }
          }
        }
        if (!k && way[1] < Math.cos(FLAT)) {
          // It slaps the snow.
          if (!slap) thrown = Math.hypot(way[0] - was[0], way[1] - was[1], way[2] - was[2]) / h;
          way[1] = Math.cos(FLAT);
          unit(way);
          slap ??= { since: now, way: [...way] };
        }
        if (!k && slap && thrown) {
          const up = now > slap.since + LIES ? thrown * BOUNCE * h : 0;
          const [x, y, z] = slap.way;
          const level = Math.hypot(x, z);
          [way[0], way[1], way[2]] = [x, y, z];
          [was[0], was[1], was[2]] = [x + (x / level) * y * up, y - level * up, z + (z / level) * y * up];
          if (up) thrown = 0;
        }
        for (let c = 0; c < 3; c += 1) {
          const jolt = ((way[c] - was[c]) / h - before[c]) * GATE.pole * WHIP.share;
          post.sway[c] += -jolt - (WHIP.beat ** 2 * post.tip[c] + 2 * WHIP.fade * WHIP.beat * post.sway[c]) * h;
          post.tip[c] += post.sway[c] * h;
        }
      });

      for (let o = 0; o < p.length; o += 1) {
        rush[o] = p[o] - old[o];
        old[o] = p[o];
      }
      // Thin cloth is stopped by the air, and carried by the wind the racer drags along.
      const wake = 2 * Math.exp(-now * 9) * clamp(now / 0.03);
      for (let k = 0; k < count; k += 1) {
        const [i, j] = [k % nx, Math.floor(k / nx)];
        const beside = [k - (i && 1), k + (i < nx - 1 ? 1 : 0), k - (j && nx), k + (j < ny - 1 ? nx : 0)];
        for (let c = 0; c < 3; c += 1) {
          // Threads rub on each other: a point moves with its neighbours, and small flutter dies.
          const mean = (rush[beside[0] * 3 + c] + rush[beside[1] * 3 + c] + rush[beside[2] * 3 + c] + rush[beside[3] * 3 + c]) / 4;
          const v = (rush[k * 3 + c] + (mean - rush[k * 3 + c]) * 0.1) / h;
          const wind = c === 2 ? wake * (0.7 + 0.6 * Math.sin(k * 1.7 + i * 0.9)) : 0;
          p[k * 3 + c] += (v + (pull[c] - (v - wind) * 2) * h) * h;
        }
      }
      for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
        for (let t = 0; t < threads.length; t += 4) {
          const a = threads[t] * 3;
          const b = threads[t + 1] * 3;
          const x = p[b] - p[a];
          const y = p[b + 1] - p[a + 1];
          const z = p[b + 2] - p[a + 2];
          const far = Math.sqrt(x * x + y * y + z * z);
          const give = ((far - threads[t + 2]) / (far || 1)) * 0.5 * threads[t + 3];
          p[a] += x * give; p[a + 1] += y * give; p[a + 2] += z * give;
          p[b] -= x * give; p[b + 1] -= y * give; p[b + 2] -= z * give;
        }
        // Cloth and pole meet at the sleeves: each gives way by its weight, so what pulls one pulls the other.
        for (const k of [0, 1]) {
          const { way } = posts[k];
          for (let j = 0; j < ny; j += 1) {
            const o = id(k * (nx - 1), j) * 3;
            const home = GATE.low + (j / (ny - 1)) * GATE.tall;
            const along = (p[o] - k * GATE.wide) * way[0] + p[o + 1] * way[1] + p[o + 2] * way[2];
            const high = clamp(along + (home - along) * (along > home ? SLIDE.rub : SLIDE.cord), home - SLIDE.down, home + SLIDE.up);
            sleeves[k][j] = high;
            const at = spot(k, high);
            const heavy = (high * high * speck) / TURNS;
            const [x, y, z] = [p[o] - at[0], p[o + 1] - at[1], p[o + 2] - at[2]];
            const move = heavy / (1 + heavy) / high;
            way[0] += x * move; way[1] += y * move; way[2] += z * move;
            unit(way);
            p.set(spot(k, high), o);
          }
        }
      }
      if (now > FOLD.from && now < FOLD.to) unfold();
      for (let k = 0; k < count; k += 1) {
        const o = k * 3;
        // Snow holds what lies on it. No two threads lie at quite the same height, or they would flicker.
        const floor = 0.018 + 0.012 * Math.sin(k * 2.4);
        if (p[o + 1] < floor) {
          p[o + 1] = floor;
          old[o + 1] = floor;
          old[o] += (p[o] - old[o]) * 0.02;
          old[o + 2] += (p[o + 2] - old[o + 2]) * 0.02;
        }
      }
    }
  }
  return { cloth, poles, slap: slap ?? { since: 0, way: [0, 1, 0] } };
}
