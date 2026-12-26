/** Landscape evolution: implicit stream-power incision + talus, then droplet erosion for rills and fans. */
import { rng } from './noise.mjs';

const DI = [1, 1, 0, -1, -1, -1, 0, 1];
const DJ = [0, 1, 1, 1, 0, -1, -1, -1];

/**
 * Relaxes h toward `target` while rivers cut into it: crests (little drainage) keep the designed
 * height, drainage lines dig valleys. K = erodibility, talus = max slope, fixed = base level cells.
 */
export function fluvial(h, target, w, H, step, { K, talus, fixed, iters, relax = 0.08, m = 0.46, seed = 7 }) {
  const n = w * H;
  const r = rng(seed);
  const jitter = new Float32Array(1021);
  for (let i = 0; i < jitter.length; i += 1) jitter[i] = 0.86 + r() * 0.28;
  const rcv = new Int32Array(n);
  const dist = new Float32Array(n);
  const head = new Int32Array(n);
  const next = new Int32Array(n);
  const order = new Int32Array(n);
  const area = new Float32Array(n);
  const len = DI.map((d, k) => step * Math.hypot(d, DJ[k]));
  const off = DI.map((d, k) => d + DJ[k] * w);
  const cell = step * step;
  for (let it = 0; it < iters; it += 1) {
    head.fill(-1);
    let tail = 0;
    for (let j = 0, i = 0; j < H; j += 1) {
      for (let c = 0; c < w; c += 1, i += 1) {
        let best = 0;
        let to = i;
        let bl = step;
        if (!fixed[i] && c > 0 && j > 0 && c < w - 1 && j < H - 1) {
          const hi = h[i];
          for (let k = 0; k < 8; k += 1) {
            const s = ((hi - h[i + off[k]]) / len[k]) * jitter[(i * 8 + k * 131) % 1021];
            if (s > best) {
              best = s;
              to = i + off[k];
              bl = len[k];
            }
          }
        }
        rcv[i] = to;
        dist[i] = bl;
        if (to === i) order[tail++] = i;
        else {
          next[i] = head[to];
          head[to] = i;
        }
      }
    }
    for (let q = 0; q < tail; q += 1) for (let c = head[order[q]]; c !== -1; c = next[c]) order[tail++] = c;
    area.fill(cell);
    for (let q = n - 1; q >= 0; q -= 1) {
      const i = order[q];
      if (rcv[i] !== i) area[rcv[i]] += area[i];
    }
    for (let q = 0; q < n; q += 1) {
      const i = order[q];
      const to = rcv[i];
      if (fixed[i]) continue;
      if (to === i) {
        h[i] += relax * (target[i] - h[i]) + 0.002;
        continue;
      }
      const f = (K[i] * Math.pow(area[i], m)) / dist[i];
      let v = (h[i] + relax * target[i] + f * h[to]) / (1 + relax + f);
      const cap = h[to] + talus[i] * dist[i];
      if (v > cap) v = cap;
      h[i] = v;
    }
  }
  return area;
}

/** Classic particle erosion (Beyer) with a small brush. */
export function droplets(h, w, H, { count, seed = 11, erode = 0.3, deposit = 0.3, capacity = 5, steps = 48, hard, minSlope = 0.002 }) {
  const r = rng(seed);
  const brush = [];
  let tot = 0;
  for (let j = -2; j <= 2; j += 1)
    for (let i = -2; i <= 2; i += 1) {
      const q = Math.max(0, 2.4 - Math.hypot(i, j));
      if (q > 0) {
        brush.push([i + j * w, q]);
        tot += q;
      }
    }
  const bo = brush.map((b) => b[0]);
  const bw = brush.map((b) => b[1] / tot);
  for (let n = 0; n < count; n += 1) {
    let x = 3 + r() * (w - 7);
    let y = 3 + r() * (H - 7);
    let dx = 0;
    let dy = 0;
    let vel = 1;
    let water = 1;
    let sed = 0;
    for (let s = 0; s < steps; s += 1) {
      const ix = x | 0;
      const iy = y | 0;
      const u = x - ix;
      const v = y - iy;
      const k = iy * w + ix;
      const a = h[k];
      const b = h[k + 1];
      const c = h[k + w];
      const d = h[k + w + 1];
      const gx = (b - a) * (1 - v) + (d - c) * v;
      const gy = (c - a) * (1 - u) + (d - b) * u;
      dx = dx * 0.25 - gx * 0.75;
      dy = dy * 0.25 - gy * 0.75;
      const l = Math.hypot(dx, dy);
      if (l < 1e-7) break;
      dx /= l;
      dy /= l;
      const old = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
      x += dx;
      y += dy;
      if (x < 3 || y < 3 || x > w - 4 || y > H - 4) break;
      const jx = x | 0;
      const jy = y | 0;
      const p = x - jx;
      const q = y - jy;
      const m = jy * w + jx;
      const now = h[m] * (1 - p) * (1 - q) + h[m + 1] * p * (1 - q) + h[m + w] * (1 - p) * q + h[m + w + 1] * p * q;
      const dh = now - old;
      const cap = Math.max(-dh, minSlope) * vel * water * capacity;
      if (sed > cap || dh > 0) {
        const amt = dh > 0 ? Math.min(dh, sed) : (sed - cap) * deposit;
        sed -= amt;
        h[k] += amt * (1 - u) * (1 - v);
        h[k + 1] += amt * u * (1 - v);
        h[k + w] += amt * (1 - u) * v;
        h[k + w + 1] += amt * u * v;
      } else {
        const amt = Math.min((cap - sed) * erode, -dh) * hard[k];
        for (let t = 0; t < bo.length; t += 1) h[k + bo[t]] -= amt * bw[t];
        sed += amt;
      }
      vel = Math.sqrt(Math.max(0, vel * vel - dh * 14));
      water *= 0.975;
    }
  }
}

/** Talus slides: material above the repose angle moves to the lower neighbours. */
export function thermal(h, w, H, step, talus, iters, rate = 0.4) {
  for (let it = 0; it < iters; it += 1) {
    for (let j = 1; j < H - 1; j += 1) {
      for (let i = 1; i < w - 1; i += 1) {
        const k = j * w + i;
        let lo = k;
        let mx = 0;
        for (let q = 0; q < 8; q += 1) {
          const m = k + DI[q] + DJ[q] * w;
          const e = h[k] - h[m] - talus[k] * step * (q & 1 ? 1.4142 : 1);
          if (e > mx) {
            mx = e;
            lo = m;
          }
        }
        if (mx > 0) {
          h[k] -= mx * rate * 0.5;
          h[lo] += mx * rate * 0.5;
        }
      }
    }
  }
}

/**
 * Fall-line flutes: stripes aligned with the local slope, blended from jittered cells so they fork
 * and merge like avalanche couloirs. Returns -1 (gully floor) .. 1 (rib) for one point.
 */
export function flute(x, z, gx, gz, freq, hash) {
  const l = Math.hypot(gx, gz) || 1;
  const px = -gz / l;
  const pz = gx / l;
  const u = x * freq * 0.62;
  const v = z * freq * 0.62;
  const iu = Math.floor(u);
  const iv = Math.floor(v);
  let c = 0;
  let s = 0;
  for (let b = -1; b <= 2; b += 1)
    for (let a = -1; a <= 2; a += 1) {
      const h = hash(iu + a, iv + b);
      const du = u - iu - a + (h - 0.5) * 0.8;
      const dv = v - iv - b + (((h * 57.31) % 1) - 0.5) * 0.8;
      const w = Math.exp(-(du * du + dv * dv) * 1.7);
      const ph = ((du * px + dv * pz) / 0.62) * Math.PI * 2 + ((h * 91.7) % 1) * 1.5;
      c += w * Math.cos(ph);
      s += w * Math.sin(ph);
    }
  return c / (Math.hypot(c, s) + 0.18);
}

/**
 * Isotropic settling: snow and debris creep downhill only where a face is steeper than its limit,
 * so ridges and bowls keep their shape and no facets appear.
 */
export function settle(h, w, H, step, limit, iters) {
  const c = new Float32Array(w * H);
  for (let it = 0; it < iters; it += 1) {
    for (let j = 1; j < H - 1; j += 1)
      for (let i = 1; i < w - 1; i += 1) {
        const k = j * w + i;
        const s = Math.hypot(h[k + 1] - h[k - 1], h[k + w] - h[k - w]) / (2 * step * limit[k]);
        const t = s < 0.9 ? 0 : s > 1.25 ? 1 : (s - 0.9) / 0.35;
        c[k] = t * t * (3 - 2 * t);
      }
    // Red-black order keeps the in-place update symmetric
    for (let tone = 0; tone < 2; tone += 1)
      for (let j = 1; j < H - 1; j += 1)
        for (let i = 1 + ((j + tone) & 1); i < w - 1; i += 2) {
          const k = j * w + i;
          const e = c[k] + c[k + 1];
          const a = c[k] + c[k - 1];
          const f = c[k] + c[k + w];
          const b = c[k] + c[k - w];
          h[k] += 0.12 * (e * (h[k + 1] - h[k]) + a * (h[k - 1] - h[k]) + f * (h[k + w] - h[k]) + b * (h[k - w] - h[k]));
        }
  }
}
