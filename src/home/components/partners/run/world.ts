import { COURSE } from './course';

/**
 * The setting: a generic red run in the Alps. It never changes; only the gates do.
 * It is laid out once for LAP metres and then repeats, so every number along z divides LAP.
 */
export const LAP = COURSE.lap * COURSE.spacing;

/** Metres from the middle of the piste to the safety nets, and to where the groomed snow ends. */
export const NET = { left: -11.6, right: 12.4, height: 2 };
/** The chairlift climbs beside the piste. */
export const LIFT = { x: 25, gauge: 3.11, height: 11.84, span: LAP / 4, chairs: 12, speed: 2.4 };
/** What stands upright here leans back from the hill by this much. */
export const UPRIGHT = { y: Math.cos(COURSE.slope), z: Math.sin(COURSE.slope) };

const TURNS = (n: number) => (2 * Math.PI * n) / LAP;
const [K2, K5, K3, K7, K9] = [2, 5, 3, 7, 9].map(TURNS);

/**
 * The rolls of the hill, once per gate and finer. In the film the skis tilt against the line of sight as the snow
 * under them rises and falls, from one degree below it to four above. These few centimetres give the snow here the
 * same movement, to within 0.6 of a degree. Sine and cosine, in metres, for one, two and three rolls per gate.
 */
const ROLLS = [[0.011, 0.002], [0.011, 0.013], [0.015, -0.016]].map(([s, c], i) => ({ s, c, k: TURNS(COURSE.lap * (i + 1)) }));
const rolls = (z: number) => ROLLS.reduce((sum, r) => sum + r.s * Math.sin(r.k * z) + r.c * Math.cos(r.k * z), 0);

/** Height of the snow. The same sum as GROUND in shaders.ts: change both or neither. */
export function ground(x: number, z: number) {
  const l = Math.max(-12.6 - x, 0);
  const r = Math.max(x - 13.4, 0);
  const far = Math.max(r - 24, 0);
  const lumps =
    Math.sin(x * 0.31 + z * K3) * Math.sin(z * K7 + x * 0.17) + 0.5 * Math.sin(x * 0.71 - z * K9 + 1.7) * Math.sin(z * K5 + x * 0.43);
  return (
    0.08 * Math.sin(z * K2) + rolls(z) +
    (0.52 * l * l) / (l + 7) - (0.16 * r * r) / (r + 9) + (0.62 * far * far) / (far + 16) +
    lumps * (Math.min(l * 0.09, 1.5) + Math.min(r * 0.05, 0.9))
  );
}

/** The same scatter on every visit. */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** How tall each tree of the picture is, in metres. Three rocks follow in its last row, from cell 8. */
const TREES = [17, 12.5, 12, 15, 20, 8, 9, 11];

/** Everything that stands beside the run: x, y, z, height, then cell, flip, shade, width over height. */
export function forest(): number[] {
  const roll = dice(20261229);
  const out: number[] = [];
  const put = (x: number, z: number, tall: number) => {
    // A tree close to the wanted size, so that needles and snow keep theirs. Mostly spruce up here, and never the third: its top is flat.
    const near = TREES.map((h, i) => ({ i, off: Math.abs(Math.log(h / tall)) + roll() * 0.5 + (i % 4 > 1 ? 0.25 : 0) + (i === 2 ? 9 : 0) }));
    const { i } = near.reduce((a, b) => (b.off < a.off ? b : a));
    // The left bank faces away from the sun.
    const light = (x < 0 ? 0.62 : 0.86) + roll() * 0.24;
    out.push(x, ground(x, z) - 0.25, z, tall * 1.035, i, roll() < 0.5 ? -1 : 1, light, 0.5);
  };
  const strip = (count: number, from: number, to: number, low: number, high: number, clear = 0) => {
    for (let i = 0; i < count; i += 1) {
      const z = ((i + roll() * 0.9) / count) * LAP;
      // Glades: the wood opens and closes along the run.
      if (Math.sin(z * K3 + from) + 0.6 * Math.sin(z * K7) < clear) continue;
      const deep = roll();
      put(from + (to - from) * deep, z, (low + (high - low) * roll()) * (0.8 + 0.35 * deep));
    }
  };
  strip(40, -16.5, -22, 4, 10, -0.2);
  strip(90, -21, -36, 9, 17, -0.9);
  strip(110, -34, -62, 12, 20, -1.6);
  strip(90, -60, -100, 13, 21, -2);
  strip(16, 16, 20, 3, 6, 0.3);
  strip(80, 33, 46, 8, 14, -0.7);
  strip(110, 44, 72, 10, 18, -1.6);
  strip(100, 70, 110, 12, 20, -2);
  const rock = (cell: number, x: number, z: number, wide: number, flip: number) =>
    out.push(x, ground(x, z) - 0.05 * wide, z, wide / 1.6, 8 + cell, flip, 0.92, 1.6);
  rock(2, -17.5, LAP * 0.43, 7, -1);
  rock(1, -21, LAP * 0.7, 10, 1);
  rock(2, 18.5, LAP * 0.31, 7, 1);
  rock(1, 40, LAP * 0.83, 11, -1);
  return out;
}

export interface Shape {
  data: number[];
  index: number[];
}

/** A flat grid from 0 to 1 both ways. */
export function grid(nx: number, ny: number, atX = (t: number) => t, atY = (t: number) => t): Shape {
  const data: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= ny; j += 1) for (let i = 0; i <= nx; i += 1) data.push(atX(i / nx), atY(j / ny));
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const k = j * (nx + 1) + i;
      index.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1);
    }
  }
  return { data, index };
}

type P3 = readonly [number, number, number];

/** Builds solid things out of boxes and tubes: place, normal, colour index. */
export class Solid implements Shape {
  data: number[] = [];
  index: number[] = [];

  private quad(corners: P3[], normals: P3[], paint: number) {
    const k = this.data.length / 7;
    corners.forEach((c, i) => this.data.push(...c, ...normals[i], paint));
    this.index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  box([x0, y0, z0]: P3, [x1, y1, z1]: P3, paint: number) {
    const face = (n: P3, ...c: P3[]) => this.quad(c, [n, n, n, n], paint);
    face([1, 0, 0], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
    face([-1, 0, 0], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]);
    face([0, 1, 0], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
    face([0, -1, 0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    face([0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    face([0, 0, -1], [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]);
    return this;
  }

  tube(a: P3, b: P3, ra: number, rb: number, paint: number, sides = 8, steps = 1) {
    const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(...d);
    const f: P3 = [d[0] / len, d[1] / len, d[2] / len];
    const o: P3 = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cross = (p: P3, q: P3): P3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const s0 = cross(f, o);
    const sl = Math.hypot(...s0);
    const s: P3 = [s0[0] / sl, s0[1] / sl, s0[2] / sl];
    const t = cross(f, s);
    const ring = (i: number, k: number): [P3, P3] => {
      const w = (i / sides) * 2 * Math.PI;
      const n: P3 = [0, 1, 2].map((c) => s[c] * Math.cos(w) + t[c] * Math.sin(w)) as unknown as P3;
      const r = ra + (rb - ra) * k;
      return [[a[0] + d[0] * k + n[0] * r, a[1] + d[1] * k + n[1] * r, a[2] + d[2] * k + n[2] * r], n];
    };
    for (let j = 0; j < steps; j += 1) {
      for (let i = 0; i < sides; i += 1) {
        const four = [ring(i, j / steps), ring(i + 1, j / steps), ring(i + 1, (j + 1) / steps), ring(i, (j + 1) / steps)];
        this.quad(four.map((v) => v[0]), four.map((v) => v[1]), paint);
      }
    }
    return this;
  }
}

/** The lift's pylon and chair, packed small: corners in half millimetres, directions, colours, triangles. */
export async function unpackLift(url: string): Promise<[Shape, Shape] | null> {
  try {
    const answer = await fetch(url);
    if (!answer.ok || !answer.body) return null;
    const bytes = await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const see = new DataView(bytes);
    let at = 0;
    const next = (): Shape => {
      const [points, corners] = [see.getUint16(at, true), see.getUint16(at + 2, true)];
      const places = at + 4;
      const order = places + points * 6;
      const sides = order + corners * 2;
      const colours = sides + points * 3;
      at = colours + points * 3;
      const data: number[] = [];
      for (let i = 0; i < points; i += 1) {
        for (const k of [0, 1, 2]) data.push(see.getInt16(places + (i + k * points) * 2, true) / 2000);
        for (const k of [0, 1, 2]) data.push(see.getInt8(sides + i + k * points) / 127);
        const [r, g, b] = [0, 1, 2].map((k) => see.getUint8(colours + i + k * points));
        // Paints from 8 up are a colour of their own.
        data.push(8 + r + g * 256 + b * 65536);
      }
      const index: number[] = [];
      let sum = 0;
      for (let i = 0; i < corners; i += 1) index.push((sum += see.getInt16(order + i * 2, true)));
      return { data, index };
    };
    return [next(), next()];
  } catch {
    return null;
  }
}

/** One giant-slalom ski, lying along z with its middle under the boot: 1.93 m, a 30 m sidecut and a turned-up tip. */
export function skiShape(): Shape {
  const solid = new Solid();
  const [tail, tip] = [-0.865, 1.065];
  // The outline is read off the maker's photo: 100, 65 and 82 mm wide, a half circle for a tip, a square tail.
  const half = (z: number) => {
    const cut = 0.0335 + (z > 0.02 ? 0.0165 * Math.min(1, (z - 0.02) / 0.935) ** 3.3 : 0.0075 * ((0.02 - z) / 0.885) ** 2.6);
    const nose = Math.max(0, 1 - (tip - z) / 0.046);
    const heel = Math.max(0, 1 - (z - tail) / 0.012);
    return cut * Math.sqrt(1 - nose * nose) * (1 - 0.3 * heel * heel);
  };
  const rise = (z: number) => (z > 0.8 ? 0.62 * (z - 0.8) ** 2 + 0.5 * (z - 0.8) ** 3 : z < -0.76 ? 0.9 * (z + 0.76) ** 2 : 0);
  const thick = (z: number) => 0.007 + 0.012 * Math.max(0, 1 - (Math.abs(z) / 0.95) ** 2);
  const ends = (n: number) => Array.from({ length: n }, (_, i) => 1 - Math.cos((i / n) * (Math.PI / 2)));
  const at = [
    ...ends(4).map((s) => tail + 0.012 * s),
    ...Array.from({ length: 33 }, (_, i) => tail + 0.012 + ((tip - 0.046 - tail - 0.012) * i) / 32),
    ...ends(12).reverse().map((s) => tip - 0.046 * s),
  ];
  const LONG = at.length - 1;
  const STEEL = 0.42;
  const rows = at.map((z) => ({ z, w: half(z), y: rise(z), t: thick(z) }));
  const { data, index } = solid;
  const strip = (pick: (r: (typeof rows)[0]) => [P3, P3], n: P3, paint: number) => {
    const k = data.length / 7;
    rows.forEach((r) => pick(r).forEach((c) => data.push(...c, ...n, paint)));
    for (let i = 0; i < LONG; i += 1) {
      const q = k + i * 2;
      index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
  };
  // Sheet, base, and two side walls: the steel edge is the dark line that keeps the ski in one piece on white snow.
  strip((r) => [[-r.w * 0.93, r.y + r.t, r.z], [r.w * 0.93, r.y + r.t, r.z]], [0, 1, 0], 1);
  strip((r) => [[-r.w, r.y, r.z], [r.w, r.y, r.z]], [0, -1, 0], 2);
  for (const x of [-1, 1]) {
    strip((r) => [[x * r.w, r.y, r.z], [x * r.w * 0.97, r.y + r.t * STEEL, r.z]], [x * 0.94, 0.34, 0], 4);
    strip((r) => [[x * r.w * 0.97, r.y + r.t * STEEL, r.z], [x * r.w * 0.93, r.y + r.t, r.z]], [x * 0.94, 0.34, 0], 3);
  }
  // The square end of the tail.
  const [end] = rows;
  const k = data.length / 7;
  for (const [x, y] of [[-1, 0], [1, 0], [-0.93, end.t], [0.93, end.t]]) data.push(x * end.w, end.y + y, end.z, 0, 0, -1, 3);
  index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  // The plate, the red toe piece on it, and the black foot of the heel piece.
  solid.box([-0.031, 0.017, -0.33], [0.031, 0.036, 0.195], 1);
  solid.box([-0.033, 0.036, 0.085], [0.033, 0.05, 0.195], 4);
  solid.tube([0, 0.066, 0.1], [0, 0.058, 0.2], 0.03, 0.02, 5, 10, 1);
  solid.tube([0, 0.058, 0.2], [0, 0.057, 0.212], 0.017, 0.013, 4, 10, 1);
  solid.box([-0.034, 0.036, -0.27], [0.034, 0.05, -0.11], 4);
  return solid;
}

/** The turntable heel: it holds the boot from behind, so from behind it stands in front of the boot. */
export function heelShape(): Shape {
  const solid = new Solid();
  // Where the film has its red: 0.12 m over the base, 0.18 m behind the middle of the boot.
  solid.tube([0, 0.05, -0.19], [0, 0.142, -0.193], 0.028, 0.024, 5, 12, 1);
  solid.tube([0, 0.142, -0.193], [0, 0.158, -0.196], 0.024, 0.014, 4, 12, 1);
  // The jaw over the boot's heel, the two arms that turn with it, and the lever.
  solid.tube([0, 0.118, -0.19], [0, 0.114, -0.15], 0.02, 0.026, 5, 10, 1);
  for (const x of [-1, 1]) solid.tube([x * 0.035, 0.05, -0.12], [x * 0.025, 0.1, -0.184], 0.0055, 0.0055, 6, 6, 1);
  solid.tube([0, 0.145, -0.2], [0, 0.174, -0.234], 0.012, 0.009, 4, 8, 1);
  return solid;
}
