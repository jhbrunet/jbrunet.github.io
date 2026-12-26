/** Seeded 2D gradient noise helpers (deterministic across machines). */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PERM = new Uint8Array(512);
const GX = new Float32Array(256);
const GZ = new Float32Array(256);
{
  const r = rng(20040129);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i -= 1) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i += 1) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i += 1) {
    const a = r() * Math.PI * 2;
    GX[i] = Math.cos(a);
    GZ[i] = Math.sin(a);
  }
}

/** Gradient noise, roughly -1..1 */
export function noise(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const X = xi & 255;
  const Z = zi & 255;
  const a = PERM[X] + Z;
  const b = PERM[X + 1] + Z;
  const g00 = PERM[a];
  const g10 = PERM[b];
  const g01 = PERM[a + 1];
  const g11 = PERM[b + 1];
  const n00 = GX[g00] * fx + GZ[g00] * fz;
  const n10 = GX[g10] * (fx - 1) + GZ[g10] * fz;
  const n01 = GX[g01] * fx + GZ[g01] * (fz - 1);
  const n11 = GX[g11] * (fx - 1) + GZ[g11] * (fz - 1);
  const x0 = n00 + (n10 - n00) * u;
  const x1 = n01 + (n11 - n01) * u;
  return (x0 + (x1 - x0) * v) * 1.5;
}

export function fbm(x, z, oct = 5, gain = 0.5) {
  let s = 0;
  let a = 1;
  let t = 0;
  for (let i = 0; i < oct; i += 1) {
    s += noise(x, z) * a;
    t += a;
    a *= gain;
    const nx = x * 1.62 - z * 1.18 + 17.3;
    z = x * 1.18 + z * 1.62 - 9.1;
    x = nx;
  }
  return s / t;
}

/** Ridged multifractal, 0..1, crisp crests */
export function ridged(x, z, oct = 5, gain = 0.5) {
  let s = 0;
  let a = 1;
  let t = 0;
  let w = 1;
  for (let i = 0; i < oct; i += 1) {
    let n = 1 - Math.min(1, Math.abs(noise(x, z)) * 1.25);
    n *= n;
    s += n * a * w;
    t += a;
    w = Math.min(1, n * 1.6);
    a *= gain;
    const nx = x * 1.62 - z * 1.18 + 31.7;
    z = x * 1.18 + z * 1.62 + 5.9;
    x = nx;
  }
  return s / t;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const smax = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (a - b)) / k, 0, 1);
  return b + (a - b) * h + k * h * (1 - h);
};
