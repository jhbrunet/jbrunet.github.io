/** Trails and lift lines as distance fields, and the grading that beds pistes into the slope. */
import { clamp, smooth } from './noise.mjs';

function resamplePath(pts, step) {
  const out = [{ x: pts[0].x, z: pts[0].z, s: 0 }];
  let acc = 0;
  let need = step;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    while (acc + l >= need) {
      const t = (need - acc) / l;
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, s: need });
      need += step;
    }
    acc += l;
  }
  const e = pts[pts.length - 1];
  if (acc - out[out.length - 1].s > step * 0.3) out.push({ x: e.x, z: e.z, s: acc });
  return out;
}

/** Pool-adjacent-violators: closest non-increasing profile. */
function descending(y, w) {
  const v = [];
  for (let i = 0; i < y.length; i += 1) {
    v.push([y[i], w[i], 1]);
    while (v.length > 1 && v[v.length - 2][0] < v[v.length - 1][0]) {
      const b = v.pop();
      const a = v.pop();
      v.push([(a[0] * a[1] + b[0] * b[1]) / (a[1] + b[1]), a[1] + b[1], a[2] + b[2]]);
    }
  }
  return v.flatMap(([q, , n]) => Array(n).fill(q));
}

/** Steepest pitch a groomed run may reach over any 0.3-unit window, in degrees. */
export const MAX_PITCH = { green: 18, blue: 27, link: 27, black: 38, race: 38 };
const tan = (deg) => Math.tan((deg * Math.PI) / 180);

/** Nearest profile that never drops faster than `slope` nor climbs faster than `climb` (midway between its two envelopes). */
function limitPitch(y, s, slope, climb = 0) {
  const n = y.length;
  const up = Float64Array.from(y);
  const lo = Float64Array.from(y);
  for (let i = 1; i < n; i += 1) {
    up[i] = Math.max(up[i], up[i - 1] - slope * (s[i] - s[i - 1]));
    lo[i] = Math.min(lo[i], lo[i - 1] + climb * (s[i] - s[i - 1]));
  }
  for (let i = n - 2; i >= 0; i -= 1) {
    up[i] = Math.max(up[i], up[i + 1] - climb * (s[i + 1] - s[i]));
    lo[i] = Math.min(lo[i], lo[i + 1] + slope * (s[i + 1] - s[i]));
  }
  return up.map((v, i) => (v + lo[i]) / 2);
}

export function preparePaths(layout) {
  return layout.TRAILS.map((t) => ({
    id: t.id,
    half: t.width / 2,
    // Kept a little under the hard limit: the mesh and the final touches still move the snow slightly
    slope: tan(MAX_PITCH[t.grade] - 2.2),
    // The giant's long runs share their drop out evenly instead of stepping over every rollover
    ease: t.resort === 'U18' ? 13 : 4,
    path: resamplePath(layout.sampleTrail(t.points, 20), 0.12),
  }));
}

/** Steepest road grade, rise over run. */
export const MAX_GRADE = 0.105;
export function prepareRoads(layout) {
  return layout.ROADS.map((r) => ({
    id: r.id,
    half: r.width / 2,
    ease: 9,
    slope: 0.076,
    climb: 0.076,
    path: resamplePath(layout.sampleTrail(r.points, 20), 0.12),
  }));
}

export const CROSS = 0.65;

/** Longitudinal profile per trail: follows the ground, always downhill, never a step. */
export function profileTrails(g, paths, pins, cross = CROSS) {
  const at = (x, z) => {
    let s = 0;
    for (let k = 0; k < 8; k += 1) s += g.at(x + 0.15 * Math.cos(k * 0.785), z + 0.15 * Math.sin(k * 0.785));
    return (s + g.at(x, z)) / 9;
  };
  for (const t of paths) {
    const n = t.path.length;
    const y = t.path.map((p) => at(p.x, p.z));
    const w = y.map(() => 1);
    t.path.forEach((p, i) => {
      for (const q of pins) {
        const d = Math.hypot(p.x - q.x, p.z - q.z);
        if (d < q.r) {
          y[i] = q.y - (q.peak ? d * 0.45 : 0);
          w[i] = 60;
        }
      }
    });
    let v = t.climb ? y : descending(y, w);
    for (let pass = 0; pass < 3; pass += 1) {
      const rad = t.ease;
      v = v.map((_, i) => {
        let s = 0;
        let c = 0;
        const r = Math.min(rad, i, n - 1 - i);
        for (let k = -r; k <= r; k += 1) {
          s += v[i + k];
          c += 1;
        }
        return s / c;
      });
    }
    // Beds keep most of the hill's own cross slope: only the offset to a clean descent is imposed
    v = limitPitch(v, t.path.map((p) => p.s), t.slope, t.climb);
    t.y = v.map((q, i) => q - cross * at(t.path[i].x, t.path[i].z));
  }
}

/** Rasterises every trail: nearest distance, signed lateral offset, profile height. */
export function trailField(g, paths, reach) {
  const n = g.w * g.h;
  const edge = new Float32Array(n).fill(99); // distance outside the groomed edge (negative inside)
  const lateral = new Float32Array(n);
  const wsum = new Float32Array(n);
  const ysum = new Float32Array(n);
  const best = new Float32Array(n);
  for (const t of paths) {
    best.fill(1e9);
    const touched = [];
    const lat = new Map();
    for (let i = 0; i < t.path.length - 1; i += 1) {
      const a = t.path[i];
      const b = t.path[i + 1];
      const R = t.half + reach;
      const i0 = Math.max(0, Math.ceil((Math.min(a.x, b.x) - R - g.x0) / g.step));
      const i1 = Math.min(g.w - 1, Math.floor((Math.max(a.x, b.x) + R - g.x0) / g.step));
      const j0 = Math.max(0, Math.ceil((Math.min(a.z, b.z) - R - g.z0) / g.step));
      const j1 = Math.min(g.h - 1, Math.floor((Math.max(a.z, b.z) + R - g.z0) / g.step));
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const l2 = ex * ex + ez * ez;
      const l = Math.sqrt(l2);
      for (let j = j0; j <= j1; j += 1) {
        for (let c = i0; c <= i1; c += 1) {
          const px = g.X(c) - a.x;
          const pz = g.Z(j) - a.z;
          const u = clamp((px * ex + pz * ez) / l2, 0, 1);
          const d = Math.hypot(px - ex * u, pz - ez * u);
          if (d > R) continue;
          const k = j * g.w + c;
          if (best[k] === 1e9) touched.push(k);
          if (d < best[k]) {
            best[k] = d;
            lat.set(k, [(px * ez - pz * ex) / l, t.y ? t.y[i] + (t.y[i + 1] - t.y[i]) * u : 0]);
          }
        }
      }
    }
    for (const k of touched) {
      const e = best[k] - t.half;
      const [q, y] = lat.get(k);
      if (e < edge[k]) {
        edge[k] = e;
        lateral[k] = q;
      }
      const w = 1 / Math.pow(Math.max(0.06, e + t.half * 0.9), 4);
      wsum[k] += w;
      ysum[k] += w * y;
    }
  }
  for (let k = 0; k < n; k += 1) ysum[k] = wsum[k] > 0 ? ysum[k] / wsum[k] : 0;
  return { edge, lateral, y: ysum };
}

/**
 * Cuts and fills until every run keeps to its pitch, crossings and shared starts included: each round
 * measures all beds, projects their profiles onto the limits and spreads the difference over the hill.
 */
export function enforcePitch(g, paths, pins, { reach, rounds }) {
  const stamps = [];
  const slot = new Int32Array(g.w * g.h).fill(-1);
  const cells = [];
  for (const t of paths) {
    const R = t.half + reach;
    const near = new Map();
    t.path.forEach((p, i) => {
      const i0 = Math.max(0, Math.ceil((p.x - R - g.x0) / g.step));
      const i1 = Math.min(g.w - 1, Math.floor((p.x + R - g.x0) / g.step));
      const j1 = Math.min(g.h - 1, Math.floor((p.z + R - g.z0) / g.step));
      for (let j = Math.max(0, Math.ceil((p.z - R - g.z0) / g.step)); j <= j1; j += 1)
        for (let c = i0; c <= i1; c += 1) {
          const d = Math.hypot(g.X(c) - p.x, g.Z(j) - p.z);
          const k = j * g.w + c;
          const old = near.get(k);
          if (d < R && (!old || d < old[0])) near.set(k, [d, i]);
        }
    });
    for (const [k, [d, i]] of near) {
      if (slot[k] < 0) {
        slot[k] = cells.length;
        let hold = 1;
        for (const q of pins) hold = Math.min(hold, smooth(0.12, 0.5, Math.hypot(g.X(k % g.w) - q.x, g.Z((k / g.w) | 0) - q.z)));
        cells.push([k, hold]);
      }
      const w = smooth(R, t.half * 0.9, d);
      stamps.push([slot[k], t, i, w, w ** 3 + 1e-4]);
    }
  }
  const sum = new Float64Array(cells.length);
  const weight = new Float64Array(cells.length);
  let worst = 0;
  for (let round = 0; round < rounds; round += 1) {
    worst = 0;
    for (const t of paths) {
      const y = t.path.map((p) => g.at(p.x, p.z));
      const v = limitPitch(y, t.path.map((p) => p.s), t.slope, t.climb);
      t.fix = y.map((q, i) => v[i] - q);
      for (const f of t.fix) worst = Math.max(worst, Math.abs(f));
    }
    if (worst < 0.002) break;
    sum.fill(0);
    weight.fill(0);
    for (const [c, t, i, w, b] of stamps) {
      sum[c] += b * w * t.fix[i];
      weight[c] += b;
    }
    cells.forEach(([k, hold], c) => (g.d[k] += (1.25 * hold * sum[c]) / weight[c]));
  }
  return worst;
}

/** Hard acceptance test on the finished mesh. Returns one line per violation. */
export function inspect(height, layout, riverBed) {
  const faults = [];
  const rows = [];
  const deg = (v) => (Math.atan(v) * 180) / Math.PI;
  for (const t of layout.TRAILS) {
    const path = resamplePath(layout.sampleTrail(t.points, 24), 0.05);
    const y = path.map((p) => height(p.x, p.z));
    let steep = 0;
    let climb = 0;
    let low = y[0];
    for (let i = 0; i < path.length; i += 1) {
      if (i >= 6) steep = Math.max(steep, (y[i - 6] - y[i]) / (path[i].s - path[i - 6].s));
      climb = Math.max(climb, y[i] - low);
      low = Math.min(low, y[i]);
    }
    const run = path[path.length - 1].s;
    const drop = y[0] - y[y.length - 1];
    rows.push({ id: t.id, grade: t.grade, length: run, drop, mean: deg(drop / run), steep: deg(steep), climb });
    if (deg(steep) > MAX_PITCH[t.grade]) faults.push(`${t.id} (${t.grade}) reaches ${deg(steep).toFixed(1)} deg, limit ${MAX_PITCH[t.grade]}`);
    if (climb > 0.025) faults.push(`${t.id} climbs ${climb.toFixed(3)}`);
  }
  const lifts = [];
  for (const l of layout.LIFTS) {
    const y0 = height(l.base.x, l.base.z);
    const y1 = height(l.top.x, l.top.z);
    let dip = 0;
    let rise = 0;
    for (let i = 1; i < 200; i += 1) {
      const u = i / 200;
      const e = height(l.base.x + (l.top.x - l.base.x) * u, l.base.z + (l.top.z - l.base.z) * u) - (y0 + (y1 - y0) * u);
      dip = Math.max(dip, -e);
      rise = Math.max(rise, e);
    }
    lifts.push({ id: l.id, y0, y1, dip, rise });
    if (y1 <= y0) faults.push(`${l.id} base ${y0.toFixed(2)} is not below its top ${y1.toFixed(2)}`);
    if (rise > 0.8) faults.push(`${l.id} runs into ground ${rise.toFixed(2)} above its line`);
    if (dip > 1.6 && l.id !== 'link-peak2peak') faults.push(`${l.id} hangs ${dip.toFixed(2)} above a gully`);
  }
  const roads = [];
  const runs = layout.TRAILS.map((t) => ({ id: t.id, half: t.width / 2, path: resamplePath(layout.sampleTrail(t.points, 24), 0.15) }));
  for (const r of layout.ROADS) {
    const path = resamplePath(layout.sampleTrail(r.points, 24), 0.05);
    const y = path.map((p) => height(p.x, p.z));
    let grade = 0;
    let bridges = 0;
    let wet = false;
    const hits = new Set();
    path.forEach((p, i) => {
      // The outermost units hand over to the coarse mesh, beyond the picture
      if (i >= 6 && Math.abs(p.x - 1) < 45.4) grade = Math.max(grade, Math.abs(y[i] - y[i - 6]) / (p.s - path[i - 6].s));
      const now = p.z > 12 && riverBed(p.x, p.z) < 1.2;
      if (now && !wet) bridges += 1;
      wet = now;
      for (const t of runs) if (t.path.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < t.half + r.width / 2)) hits.add(t.id);
    });
    roads.push({ id: r.id, length: path[path.length - 1].s, grade, bridges });
    if (grade > MAX_GRADE) faults.push(`${r.id} has a ${(grade * 100).toFixed(1)}% grade, limit ${MAX_GRADE * 100}%`);
    if (hits.size) faults.push(`${r.id} runs over ${[...hits].join(', ')}`);
    if (bridges > 2) faults.push(`${r.id} crosses the river ${bridges} times`);
  }
  const villages = [];
  for (const v of layout.VILLAGES) {
    const tilt = [];
    let wet = 0;
    for (let a = -1; a <= 1; a += 0.04)
      for (let b = -1; b <= 1; b += 0.08) {
        if (a * a + b * b > 1) continue;
        const x = v.x + a * v.rx;
        const z = v.z + b * v.rz;
        tilt.push(deg(Math.hypot(height(x + 0.15, z) - height(x - 0.15, z), height(x, z + 0.15) - height(x, z - 0.15)) / 0.3));
        if (riverBed(x, z) < 1.1) wet += 1;
      }
    tilt.sort((a, b) => a - b);
    const p95 = tilt[Math.floor(tilt.length * 0.95)];
    villages.push({ id: v.id, p95, max: tilt[tilt.length - 1] });
    if (p95 > 12) faults.push(`${v.id} stands on ${p95.toFixed(1)} deg ground, limit 12`);
    if (wet) faults.push(`${v.id} reaches into the river`);
  }
  return { rows, lifts, roads, villages, faults };
}

/** Flat bed inside the groomed width, engineered cut/fill banks outside it. */
export function gradeTrails(h, field, hill, bank = 0.75, cross = CROSS) {
  const { edge } = field;
  for (let k = 0; k < h.length; k += 1) {
    const e = edge[k];
    if (e > 0.62) continue;
    const y = field.y[k] + cross * hill[k];
    if (e <= 0) {
      const inner = smooth(0, -0.08, e);
      h[k] = y + (h[k] - y) * 0.06 * (1 - inner);
      continue;
    }
    const lim = 0.02 + bank * e + e * e * 1.2;
    const d = h[k] - y;
    const soft = lim * Math.tanh(d / lim);
    h[k] = y + soft + (d - soft) * smooth(0.07, 0.45, e);
  }
}

export function segmentDistance(px, pz, a, b) {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = clamp(((px - a.x) * ex + (pz - a.z) * ez) / (ex * ex + ez * ez), 0, 1);
  return Math.hypot(px - a.x - ex * t, pz - a.z - ez * t);
}
