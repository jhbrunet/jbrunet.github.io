/** Baked lighting and packing: ambient occlusion, sun visibility, surface normals, compact height codec. */
import { gzipSync } from 'node:zlib';
import { clamp, smooth } from './noise.mjs';

export function sunVisibility(g, dir) {
  const flat = Math.hypot(dir[0], dir[2]);
  const ux = dir[0] / flat;
  const uz = dir[2] / flat;
  const tan = dir[1] / flat;
  let top = 0;
  for (const v of g.d) if (v > top) top = v;
  const { w, h, step, d } = g;
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      const h0 = d[j * w + i] + step * 0.25;
      let t = step * 1.2;
      let worst = 1;
      for (;;) {
        const px = i + (ux * t) / step;
        const pz = j + (uz * t) / step;
        const ray = h0 + t * tan;
        if (ray > top || px < 0 || pz < 0 || px >= w - 1 || pz >= h - 1) break;
        const a = px | 0;
        const b = pz | 0;
        const u = px - a;
        const v = pz - b;
        const k = b * w + a;
        const y = (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + w] * (1 - u) + d[k + w + 1] * u) * v;
        // Penumbra widens with distance to the occluder, like real mountain shadows
        const c = (ray - y) / (0.02 + t * 0.05);
        if (c < worst) {
          worst = c;
          if (worst < -1) break;
        }
        t += Math.max(step * 0.7, t * 0.035);
      }
      out[j * w + i] = smooth(-1, 1, worst);
    }
  }
  return out;
}

export function ambientOcclusion(g, dirs = 14, reach = 9) {
  const { w, h, step, d } = g;
  const out = new Float32Array(w * h);
  const rays = [];
  for (let k = 0; k < dirs; k += 1) {
    const a = ((k + 0.5) / dirs) * Math.PI * 2;
    const ray = [];
    for (let t = step * 1.3; t < reach; t *= 1.42) ray.push([Math.round((Math.cos(a) * t) / step), Math.round((Math.sin(a) * t) / step)]);
    rays.push(ray.map(([x, z]) => [x, z, 1 / (step * Math.max(1, Math.hypot(x, z)))]));
  }
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      const k = j * w + i;
      const h0 = d[k];
      let s = 0;
      for (const ray of rays) {
        let m = 0;
        for (const [x, z, inv] of ray) {
          const a = i + x;
          const b = j + z;
          if (a < 0 || b < 0 || a >= w || b >= h) break;
          const e = (d[b * w + a] - h0) * inv;
          if (e > m) m = e;
        }
        s += 1 - m / Math.sqrt(1 + m * m);
      }
      out[k] = s / dirs;
    }
  }
  return out;
}

const enc = (n) => clamp(Math.round(127.5 + 127 * Math.sign(n) * Math.sqrt(Math.abs(n))), 0, 255);

/** World normals, square-root coded so gentle snow keeps its precision. */
export function normalPlanes(g) {
  const { w, h, step, d } = g;
  const nx = new Uint8Array(w * h);
  const nz = new Uint8Array(w * h);
  for (let j = 0; j < h; j += 1) {
    const u = Math.max(0, j - 1) * w;
    const v = Math.min(h - 1, j + 1) * w;
    for (let i = 0; i < w; i += 1) {
      const l = Math.max(0, i - 1);
      const r = Math.min(w - 1, i + 1);
      const gx = (d[j * w + r] - d[j * w + l]) / ((r - l) * step);
      const gz = (d[v + i] - d[u + i]) / (((v - u) / w) * step);
      const q = 1 / Math.sqrt(1 + gx * gx + gz * gz);
      nx[j * w + i] = enc(-gx * q);
      nz[j * w + i] = enc(-gz * q);
    }
  }
  return [nx, nz];
}

export const toBytes = (f, fn = (v) => v) => Uint8Array.from(f, (v) => clamp(Math.round(fn(v) * 255), 0, 255));

/** uint16 heights: median-edge prediction, zigzag, split byte planes, gzip. */
export function packHeights(d, w, h, lo, q) {
  const n = w * h;
  const v = Int32Array.from(d, (y) => clamp(Math.round((y - lo) / q), 0, 65535));
  const out = new Uint8Array(n * 2);
  for (let j = 0, k = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1, k += 1) {
      const a = i ? v[k - 1] : j ? v[k - w] : 0;
      const b = j ? v[k - w] : a;
      const c = i && j ? v[k - w - 1] : b;
      const p = c >= Math.max(a, b) ? Math.min(a, b) : c <= Math.min(a, b) ? Math.max(a, b) : a + b - c;
      const e = v[k] - p;
      const z = e >= 0 ? e * 2 : -e * 2 - 1;
      out[k] = z & 255;
      out[n + k] = z >> 8;
    }
  }
  return gzipSync(out, { level: 9 });
}
