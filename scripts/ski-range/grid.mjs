/** Node-centred regular height grids and small image-processing helpers. */
export class Grid {
  constructor(x0, z0, step, w, h, data) {
    this.x0 = x0;
    this.z0 = z0;
    this.step = step;
    this.w = w;
    this.h = h;
    this.d = data ?? new Float32Array(w * h);
  }
  static over(b, step) {
    return new Grid(b.x0, b.z0, step, Math.round((b.x1 - b.x0) / step) + 1, Math.round((b.z1 - b.z0) / step) + 1);
  }
  like(data) {
    return new Grid(this.x0, this.z0, this.step, this.w, this.h, data);
  }
  X(i) {
    return this.x0 + i * this.step;
  }
  Z(j) {
    return this.z0 + j * this.step;
  }
  fill(f) {
    for (let j = 0, k = 0; j < this.h; j += 1) for (let i = 0; i < this.w; i += 1, k += 1) this.d[k] = f(this.X(i), this.Z(j), k);
    return this;
  }
  at(x, z) {
    let u = (x - this.x0) / this.step;
    let v = (z - this.z0) / this.step;
    u = u < 0 ? 0 : u > this.w - 1.001 ? this.w - 1.001 : u;
    v = v < 0 ? 0 : v > this.h - 1.001 ? this.h - 1.001 : v;
    const i = u | 0;
    const j = v | 0;
    const a = u - i;
    const b = v - j;
    const k = j * this.w + i;
    const { d, w } = this;
    return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + w] * (1 - a) + d[k + w + 1] * a) * b;
  }
  /** Catmull-Rom sample: keeps refined grids free of bilinear facets. */
  cubic(x, z) {
    const u = (x - this.x0) / this.step;
    const v = (z - this.z0) / this.step;
    const i = Math.floor(u);
    const j = Math.floor(v);
    if (i < 1 || j < 1 || i > this.w - 3 || j > this.h - 3) return this.at(x, z);
    const a = u - i;
    const b = v - j;
    const { d, w } = this;
    const row = (k) => {
      const p0 = d[k - 1];
      const p1 = d[k];
      const p2 = d[k + 1];
      const p3 = d[k + 2];
      return p1 + 0.5 * a * (p2 - p0 + a * (2 * p0 - 5 * p1 + 4 * p2 - p3 + a * (3 * (p1 - p2) + p3 - p0)));
    };
    const k = j * w + i;
    const p0 = row(k - w);
    const p1 = row(k);
    const p2 = row(k + w);
    const p3 = row(k + 2 * w);
    return p1 + 0.5 * b * (p2 - p0 + b * (2 * p0 - 5 * p1 + 4 * p2 - p3 + b * (3 * (p1 - p2) + p3 - p0)));
  }
  resample(b, step) {
    return Grid.over(b, step).fill((x, z) => this.cubic(x, z));
  }
}

/** Three box passes ~ gaussian of sigma r cells. */
export function blur(src, w, h, r) {
  let a = Float32Array.from(src);
  let b = new Float32Array(src.length);
  const rad = Math.max(1, Math.round(r));
  const inv = 1 / (2 * rad + 1);
  const cl = (v, n) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  for (let pass = 0; pass < 3; pass += 1) {
    for (let j = 0; j < h; j += 1) {
      const o = j * w;
      let s = 0;
      for (let i = -rad; i <= rad; i += 1) s += a[o + cl(i, w)];
      for (let i = 0; i < w; i += 1) {
        b[o + i] = s * inv;
        s += a[o + cl(i + rad + 1, w)] - a[o + cl(i - rad, w)];
      }
    }
    const sum = new Float32Array(w);
    for (let j = -rad; j <= rad; j += 1) {
      const o = cl(j, h) * w;
      for (let i = 0; i < w; i += 1) sum[i] += b[o + i];
    }
    for (let j = 0; j < h; j += 1) {
      const o = j * w;
      const add = cl(j + rad + 1, h) * w;
      const sub = cl(j - rad, h) * w;
      for (let i = 0; i < w; i += 1) {
        a[o + i] = sum[i] * inv;
        sum[i] += b[add + i] - b[sub + i];
      }
    }
  }
  return a;
}
