/**
 * Bakes the U12 -> U18 ski range: designed crest lines -> river + talus + droplet erosion -> graded
 * pistes -> normals, shadows, occlusion and masks, packed in one file for skiRange/terrain.ts.
 *
 *   node scripts/bake-ski-range.mjs [--dump <dir>] [--skeleton <file>] [--force]     (Node >= 22.18, deterministic)
 *
 * Exits non-zero and leaves range.bin alone when a run, lift, road or village breaks its limits (--force writes anyway).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { droplets, fluvial, flute, settle, thermal } from './ski-range/erosion.mjs';
import { Grid, blur } from './ski-range/grid.mjs';
import { layout } from './ski-range/load-layout.mjs';
import { DOMES, EXT, alpine, extTarget, giant, meadow, riverBed } from './ski-range/macro.mjs';
import { clamp, fbm, mix, noise, ridged, smax, smooth } from './ski-range/noise.mjs';
import { ambientOcclusion, normalPlanes, packHeights, sunVisibility, toBytes } from './ski-range/shade.mjs';
import { enforcePitch, gradeTrails, inspect, preparePaths, prepareRoads, profileTrails, segmentDistance, trailField } from './ski-range/trails.mjs';

const { HERO_BOUNDS: HERO, SEASON_SITES: SITES, LIFTS, VILLAGES, SUN_DIR } = layout;
const OUT = new URL('../public/media/ski-range/', import.meta.url);
const dump = process.argv.includes('--dump') ? process.argv[process.argv.indexOf('--dump') + 1] : null;
const t0 = performance.now();
const log = (m) => console.log(`${((performance.now() - t0) / 1000).toFixed(1).padStart(5)}s  ${m}`);

const PEAKS = [1, 3, 5, 7].map((i) => SITES[i]);
const BENCHES = [0, 2, 4, 6].map((i) => SITES[i]);
const PINS = [...PEAKS.map((s) => ({ ...s, r: 0.5, peak: true })), ...BENCHES.map((s) => ({ ...s, r: 0.7, peak: false }))];
const target = (x, z) => extTarget(x, z, SITES);

/** Brings every labelled site to its exact height with a broad, invisible correction. */
function pinSites(g, radius) {
  for (let pass = 0; pass < 3; pass += 1) {
    for (const s of SITES) {
      const e = s.y - g.at(s.x, s.z);
      const R = radius * 3;
      for (let j = Math.max(0, Math.ceil((s.z - R - g.z0) / g.step)); j < g.h && g.Z(j) < s.z + R; j += 1)
        for (let i = Math.max(0, Math.ceil((s.x - R - g.x0) / g.step)); i < g.w && g.X(i) < s.x + R; i += 1) {
          const d = Math.hypot(g.X(i) - s.x, g.Z(j) - s.z) / radius;
          g.d[j * g.w + i] += e * Math.exp(-d * d);
        }
    }
  }
}

/** Solid rock pyramids under the labelled summits: erosion may flute them but never hollow them out. */
const HORN = new Map(DOMES.map(([i, slope, dome]) => [SITES[i], [slope, dome]]));
const hornHeight = (s, x, z) => {
  const dx = x - s.x;
  const dz = z - s.z;
  const d = Math.hypot(dx, dz);
  const [slope, dome] = HORN.get(s);
  // Four uneven aretes instead of a cone
  const a = Math.atan2(dz, dx) + 0.5 * noise(d * 0.5 + s.x, 3);
  const face = 1 + (0.1 * Math.cos(a * 4 + s.x) + 0.05 * Math.cos(a * 7 + 1.7 * d)) * alpine(s.x);
  return s.y - slope * face * (Math.hypot(d, dome) - dome) + 0.03 * d * noise(x * 1.7, z * 1.7);
};
function raiseHorns(g) {
  for (const s of PEAKS)
    for (let j = 0; j < g.h; j += 1) {
      if (Math.abs(g.Z(j) - s.z) > 3) continue;
      for (let i = 0; i < g.w; i += 1) {
        if (Math.abs(g.X(i) - s.x) > 3) continue;
        const d = Math.hypot(g.X(i) - s.x, g.Z(j) - s.z);
        if (d > 3) continue;
        const k = j * g.w + i;
        const want = hornHeight(s, g.X(i), g.Z(j)) - 1.6 * smooth(1.4, 3, d);
        g.d[k] = smax(g.d[k], want, 0.06);
      }
    }
}

/** Nothing around a labelled summit may reach above it. */
function crownPeaks(g) {
  for (const s of PEAKS) {
    for (let j = 0; j < g.h; j += 1) {
      const dz = g.Z(j) - s.z;
      if (Math.abs(dz) > 2.6) continue;
      for (let i = 0; i < g.w; i += 1) {
        const dx = g.X(i) - s.x;
        if (Math.abs(dx) > 2.6) continue;
        const d = Math.hypot(dx, dz);
        const cap = s.y - 0.1 * d * Math.min(1, d);
        const k = j * g.w + i;
        if (d < 2.6 && g.d[k] > cap) g.d[k] = mix(cap, g.d[k], smooth(1.7, 2.6, d));
      }
    }
  }
}

/* ------------------------------------------------------------------ 1. wide range */
const paths = process.argv.includes('--skeleton') ? [] : preparePaths(layout);
const roads = prepareRoads(layout);
const tracks = [...paths, ...roads];

/** Distance from the nearest village: below 1 inside the built-up area, with an organic outline. */
const villageDistance = (x, z) => {
  let m = 9;
  for (const v of VILLAGES) {
    const d = Math.hypot((x - v.x) / (v.rx + 0.25), (z - v.z) / (v.rz + 0.25));
    if (d < m) m = d;
  }
  return m > 2 ? m : m + 0.22 * fbm(x * 0.7 + 5, z * 0.7, 3);
};
/** Building ground: each village keeps the lie of its land, but gently and evenly. */
function levelVillages(g) {
  for (const v of VILLAGES) {
    const i0 = Math.max(0, Math.floor((v.x - v.rx * 1.7 - 1 - g.x0) / g.step));
    const i1 = Math.min(g.w - 1, Math.ceil((v.x + v.rx * 1.7 + 1 - g.x0) / g.step));
    const j0 = Math.max(0, Math.floor((v.z - v.rz * 1.7 - 1 - g.z0) / g.step));
    const j1 = Math.min(g.h - 1, Math.ceil((v.z + v.rz * 1.7 + 1 - g.z0) / g.step));
    const cells = [];
    let n = 0;
    let sy = 0;
    let sxy = 0;
    let szy = 0;
    let sxx = 0;
    let szz = 0;
    for (let j = j0; j <= j1; j += 1)
      for (let i = i0; i <= i1; i += 1) {
        const dx = g.X(i) - v.x;
        const dz = g.Z(j) - v.z;
        const d = Math.hypot(dx / (v.rx + 0.25), dz / (v.rz + 0.25));
        if (d < 1.6) cells.push([j * g.w + i, dx, dz, d]);
        if (d > 1) continue;
        const y = g.d[j * g.w + i];
        n += 1;
        sy += y;
        sxy += dx * y;
        szy += dz * y;
        sxx += dx * dx;
        szz += dz * dz;
      }
    const cap = (q) => clamp(q, -0.09, 0.09);
    for (const [k, dx, dz, d] of cells) {
      const plane = sy / n + cap(sxy / sxx) * dx + cap(szy / szz) * dz;
      g.d[k] = mix(plane + 0.3 * clamp(g.d[k] - plane, -0.2, 0.2), g.d[k], smooth(1, 1.6, d));
    }
  }
}
/** Roads: level across, gentle along, with a low plowed bank on both sides. */
function gradeRoads(g, reach) {
  profileTrails(g, roads, [], 0.1);
  const f = trailField(g, roads, reach);
  gradeTrails(g.d, f, blur(g.d, g.w, g.h, g.step > 0.1 ? 1 : 3), 0.7, 0.1);
  return f;
}

function wide() {
  let prev = null;
  for (const [step, iters] of [[1, 130], [0.5, 30], [1 / 3, 8]]) {
    const g = Grid.over(EXT, step);
    const n = g.d.length;
    const T = new Float32Array(n);
    const K = new Float32Array(n);
    const talus = new Float32Array(n);
    const fixed = new Uint8Array(n);
    for (let j = 0, k = 0; j < g.h; j += 1)
      for (let i = 0; i < g.w; i += 1, k += 1) {
        const x = g.X(i);
        const z = g.Z(j);
        const base = prev ? prev.cubic(x, z) : target(x, z);
        const lift = smooth(0.4, 1.8, base + (z < -20 ? 8 : 0));
        const soft = x < -30 && z > -20 ? 0.5 : 1;
        T[k] = base + (prev ? 0.16 * step * (ridged(x * 0.9, z * 0.9, 3) - 0.42) : 0.3 * fbm(x * 0.45, z * 0.45, 4)) * lift * soft;
        g.d[k] = T[k];
        K[k] = 0.075 * soft * (z > 8 ? 0.55 : 1);
        talus[k] = mix(x < -40 && z > -20 ? 0.6 : 1.15, 0.55, smooth(4, 14, z));
        fixed[k] = z > 0 && riverBed(x, z) < 1.2 ? 1 : 0;
      }
    fluvial(g.d, T, g.w, g.h, step, { K, talus, fixed, iters, seed: 5 });
    prev = g;
  }
  return prev;
}
const ext = wide();
log(`wide range ${ext.w}x${ext.h}`);

/* ------------------------------------------------------------------ 2. hero massif */
const edgeDistance = (x, z) => Math.min(x - HERO.x0, HERO.x1 - x, z - HERO.z0, HERO.z1 - z);

function heroPass(step, iters, prev, { rough, trails, kScale = 1, reuse = null }) {
  const g = Grid.over(HERO, step);
  const n = g.d.length;
  const T = new Float32Array(n);
  const K = new Float32Array(n);
  const talus = new Float32Array(n);
  const fixed = new Uint8Array(n);
  const field = trailField(g, trails, reuse ? 0.5 : 1.6);
  for (let j = 0, k = 0; j < g.h; j += 1) {
    for (let i = 0; i < g.w; i += 1, k += 1) {
      const x = g.X(i);
      const z = g.Z(j);
      const e = edgeDistance(x, z);
      const a = alpine(x);
      const near = smooth(-0.05, 0.45, field.edge[k]);
      const base = prev ? prev.cubic(x, z) : target(x, z);
      const up = smooth(0.3, 1.5, base);
      const gate = up * near * smooth(0, 2, e);
      const r = gate > 0.01 ? rough(x, z, a) * gate : 0;
      T[k] = base + r;
      g.d[k] = T[k];
      fixed[k] = e < step * 0.5 || (z > 5 && riverBed(x, z) < 1.2) ? 1 : 0;
      if (reuse) {
        if (e < 2.5) g.d[k] = T[k] = mix(ext.cubic(x, z), T[k], smooth(0, 2.5, e));
        K[k] = reuse.K.at(x, z) * kScale;
        talus[k] = reuse.talus.at(x, z);
        continue;
      }
      let site = 1e9;
      for (const s of SITES) site = Math.min(site, Math.hypot(x - s.x, z - s.z));
      if (e < 2.5) T[k] = mix(ext.cubic(x, z), T[k], smooth(0, 2.5, e));
      g.d[k] = T[k];
      // Skiable faces stay broad; the wild flanks around them get dissected
      // Ski country: broad faces with room to turn. Only the far side stays wild
      const wild = smooth(-8.5, -12, z);
      K[k] = kScale * mix(0.003, 0.005, a) * mix(1, 5, wild) * mix(0.5, 1, smooth(0.1, 1.5, field.edge[k])) * mix(0.22, 1, smooth(0.8, 4, base)) * mix(0.25, 1, smooth(0.15, 1.1, site)) * (1 + 0.5 * noise(x * 0.6, z * 0.6 + 50));
      talus[k] = mix(1.4, 2.2, a) * (1 + 0.16 * noise(x * 0.8 + 9, z * 0.8));
      fixed[k] = e < step * 0.5 || (z > 5 && riverBed(x, z) < 1.2) ? 1 : 0;
    }
  }
  fluvial(g.d, T, g.w, g.h, step, { K, talus, fixed, iters, seed: 9 });
  return { g, K: g.like(K), talus: g.like(talus) };
}

let { g: hero } = heroPass(2 / 7, 60, null, {
  trails: paths,
  rough: (x, z, a) => mix(0.2, 0.5, a) * (ridged(x * 0.36, z * 0.36, 4) - 0.45),
});
{
  // Faces settle to angles people ski; cliffs are added on purpose further down
  const rest = new Float32Array(hero.d.length).map((_, k) => mix(0.92, 1.4, smooth(-8, -12, hero.Z((k / hero.w) | 0))));
  settle(hero.d, hero.w, hero.h, hero.step, rest, 12);
  settle(hero.d, hero.w, hero.h, hero.step, rest.map((v, k) => mix(9, 0.86, giant(hero.X(k % hero.w)) * smooth(-10, -7, hero.Z((k / hero.w) | 0)))), 30);
}
pinSites(hero, 1.8);
raiseHorns(hero);
if (process.argv.includes('--skeleton')) {
  // Bare ground for laying out runs and lifts, before anything is graded
  writeFileSync(process.argv[process.argv.indexOf('--skeleton') + 1], Buffer.from(hero.d.buffer));
  process.exit(0);
}
profileTrails(hero, paths, PINS);
log(`hero skeleton ${hero.w}x${hero.h}`);

let reuse;
{
  const pass = heroPass(1 / 7, 34, hero, {
    trails: paths,
    rough: (x, z, a) => mix(0.07, 0.2, a) * (ridged(x * 0.9, z * 0.9, 4) - 0.42),
  });
  hero = pass.g;
  reuse = pass;
  // Shelves, learning hills and base alps are rolling snow, not carved rock
  const once = blur(hero.d, hero.w, hero.h, 6);
  const calm = blur(once, hero.w, hero.h, 5);
  for (let k = 0; k < calm.length; k += 1) {
    const x = hero.X(k % hero.w);
    const z = hero.Z((k / hero.w) | 0);
    const m = meadow(x, z)[1];
    if (m <= 0) continue;
    hero.d[k] = mix(hero.d[k], calm[k], 0.95 * m);
  }
  pinSites(hero, 1.1);
  raiseHorns(hero);
  profileTrails(hero, paths, PINS);
  levelVillages(hero);
  enforcePitch(hero, tracks, PINS, { reach: 1.5, rounds: 60 });
  profileTrails(hero, paths, PINS);
  gradeTrails(hero.d, trailField(hero, paths, 0.8), blur(hero.d, hero.w, hero.h, 2));
  levelVillages(hero);
  gradeRoads(hero, 0.8);
  log(`pitch left over ${enforcePitch(hero, tracks, PINS, { reach: 1, rounds: 60 }).toFixed(3)}`);
}
log(`hero valleys ${hero.w}x${hero.h}`);

const FINE = 4; // height texels per mesh cell
const STEP = 1 / (7 * FINE);
{
  const pass = heroPass(STEP, 4, hero, {
    trails: paths,
    rough: (x, z, a) => mix(0.02, 0.066, a) * (ridged(x * 2.4, z * 2.4, 4) - 0.42),
    kScale: 1.15,
    reuse,
  });
  hero = pass.g;
}
const W = hero.w;
const H = hero.h;
const N = W * H;
log(`hero gullies ${W}x${H}`);

const slopeOf = (d) => {
  const s = new Float32Array(N);
  for (let j = 1; j < H - 1; j += 1)
    for (let i = 1; i < W - 1; i += 1) {
      const k = j * W + i;
      s[k] = Math.hypot(d[k + 1] - d[k - 1], d[k + W] - d[k - W]) / (2 * STEP);
    }
  return s;
};

const A = new Float32Array(W).map((_, i) => alpine(hero.X(i)));
const open = new Float32Array(N);
const calm = new Float32Array(N);
for (let k = 0; k < N; k += 1) {
  const x = hero.X(k % W);
  const z = hero.Z((k / W) | 0);
  [open[k], calm[k]] = meadow(x, z);
  if (z < 12) continue;
  const town = villageDistance(x, z);
  open[k] = Math.max(open[k], smooth(1.12, 0.96, town));
  calm[k] = Math.max(calm[k], smooth(1.5, 1, town));
}
let field = trailField(hero, paths, 0.8);
{
  const hard = new Float32Array(N);
  for (let k = 0; k < N; k += 1) hard[k] = smooth(0, 0.3, field.edge[k]) * mix(0.35, 1, A[k % W]) * smooth(0.7, 2.2, hero.d[k]) * (1 - 0.9 * calm[k]);
  droplets(hero.d, W, H, { count: 620000, hard, capacity: 3.2, erode: 0.22, deposit: 0.25, steps: 56 });
  const talus = new Float32Array(N).map((_, k) => mix(0.8, 2.3, A[k % W]));
  thermal(hero.d, W, H, STEP, talus, 4);
}
raiseHorns(hero);
log('droplets + talus');

const liftDistance = (x, z) => {
  let m = 9;
  for (const l of LIFTS) if (l.id !== 'link-peak2peak') m = Math.min(m, segmentDistance(x, z, l.base, l.top));
  return m;
};
/** 1 on a lift line, 0 beside it: lifts go up snowfields, the crags stand left and right of them */
const corridor = new Float32Array(N).map((_, k) => smooth(0.65, 0.25, liftDistance(hero.X(k % W), hero.Z((k / W) | 0))));

/* Couloirs and rock ribs down every steep alpine face */
const ribs = new Float32Array(N);
const carveRibs = (gain, hem) => {
  const hash = (a, b) => {
    let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const soft = blur(hero.d, W, H, 10);
  for (let j = 1; j < H - 1; j += 1)
    for (let i = 1; i < W - 1; i += 1) {
      const k = j * W + i;
      const gx = (soft[k + 1] - soft[k - 1]) / (2 * STEP);
      const gz = (soft[k + W] - soft[k - W]) / (2 * STEP);
      const wideOpen = giant(hero.X(i));
      const steep = smooth(mix(0.42, 0.8, wideOpen), mix(0.9, 1.35, wideOpen), Math.hypot(gx, gz)) * smooth(0.2, 0.7, A[i]) * smooth(0, hem, field.edge[k]) * (1 - calm[k]) * (1 - corridor[k]);
      if (steep <= 0) continue;
      const x = hero.X(i) + 0.25 * noise(i * 0.05, j * 0.05);
      const z = hero.Z(j) + 0.25 * noise(i * 0.05 + 40, j * 0.05);
      const f1 = flute(x, z, gx, gz, 0.85, hash);
      const f2 = flute(x + 9, z, gx, gz, 2.1, hash);
      const f3 = flute(x + 21, z, gx, gz, 4.6, hash);
      ribs[k] = steep * (0.5 * f1 + 0.42 * f2 + 0.26 * f3);
      // Heights move vertically, so walls need more of it to show the same relief
      hero.d[k] += steep * gain * clamp(Math.hypot(1, gx, gz) * 0.75, 1, 2.4) * (0.17 * f1 + 0.085 * f2 + 0.034 * f3 - 0.05);
    }
};
carveRibs(1, 0.22);

/* Rock: steep, wind-scoured and convex ground. Strata break it into ledges that hold snow. */
const rockiness = (d) => {
  const soft = blur(d, W, H, 2);
  const wide3 = blur(d, W, H, 10);
  const s = slopeOf(soft);
  const out = new Float32Array(N);
  for (let j = 0, k = 0; j < H; j += 1)
    for (let i = 0; i < W; i += 1, k += 1) {
      const x = hero.X(i);
      const z = hero.Z(j);
      const a = A[i];
      const convex = clamp((soft[k] - wide3[k]) * 6, -0.5, 0.45);
      const raw = s[k] + convex + 0.62 * ribs[k];
      if (raw < 0.35) {
        out[k] = raw - 1.3;
        continue;
      }
      const n = 0.42 * fbm(x * 0.62, z * 0.62 + 70, 4) + 0.2 * fbm(x * 2.2, z * 2.2 + 0.8 * d[k], 2);
      // Groomer banks and road shoulders are buried in snow
      const bank = 0.75 * smooth(mix(0.6, 0.4, smooth(6, 9, d[k])), 0.05, field.edge[k] + 0.16 * fbm(x * 1.9 + 80, z * 1.9, 3));
      let crown = 0;
      for (const q of PEAKS) crown = Math.max(crown, (1 - alpine(q.x) * 0.9) * smooth(0.8, 0.2, Math.hypot(x - q.x, z - q.z)));
      out[k] = s[k] + convex + n - 0.6 * crown - 1.1 * corridor[k] - bank - 2.1 * calm[k] - mix(0.18, 0.5, smooth(4, 9, d[k])) * giant(x) + (0.62 + 0.75 * smooth(1.2, 2.4, s[k])) * ribs[k] * (ribs[k] < 0 ? 1.7 : 1) - mix(1.4, 1.2, a) - 0.25 * smooth(1.6, 0.6, d[k]) - 0.9 * smooth(-19, -24, x);
    }
  return out;
};
{
  const r = rockiness(hero.d);
  for (let j = 0, k = 0; j < H; j += 1)
    for (let i = 0; i < W; i += 1, k += 1) {
      const m = smooth(-0.08, 0.35, r[k]) * smooth(0, 0.2, field.edge[k]);
      if (m <= 0) continue;
      const x = hero.X(i);
      const z = hero.Z(j);
      const F = 2.9;
      const q = hero.d[k] * F + 0.1 * x - 0.06 * z + 0.7 * fbm(x * 0.5 + 4, z * 0.5, 3);
      const t = q - Math.floor(q);
      const step1 = (smooth(0.3, 0.92, t) - t) / F;
      const q2 = q * 3.1 + noise(x * 1.7, z * 1.7) * 0.4;
      const t2 = q2 - Math.floor(q2);
      const step2 = (smooth(0.3, 0.9, t2) - t2) / (F * 3.1);
      hero.d[k] += m * (step1 * 0.62 + step2 * 0.6) + m * 0.035 * (ridged(x * 5, z * 5, 3) - 0.45);
    }
}
/* Snowpack: softens gentle ground and drifts into hollows, leaves rock crisp */
{
  const r = rockiness(hero.d);
  const s1 = blur(hero.d, W, H, 1);
  const s2 = blur(hero.d, W, H, 4);
  for (let k = 0; k < N; k += 1) {
    const snow = 1 - smooth(-0.25, 0.1, r[k]);
    const a = A[k % W];
    const v = mix(hero.d[k], mix(s2[k], s1[k], a), 0.6 * snow);
    const drift = Math.max(v, s2[k] - mix(0.012, 0.03, a));
    hero.d[k] = mix(v, drift, 0.7 * snow * (1 - smooth(-0.5, -0.1, r[k]) * 0.6));
  }
}
/* Hanging glacier on the giant's east shoulder: crevasses run across the flow */
const ice = new Float32Array(N);
for (let j = 0, k = 0; j < H; j += 1)
  for (let i = 0; i < W; i += 1, k += 1) {
    const x = hero.X(i);
    const z = hero.Z(j);
    const d = Math.min(Math.hypot((x - 33.2) / 2.3, (z + 3.9) / 1.3), Math.hypot((x - 31.2) / 1.0, (z + 1) / 1.7));
    if (d > 1.2) continue;
    const m = smooth(1.15, 0.55, d + 0.3 * noise(x * 1.3, z * 1.3)) * smooth(0.02, 0.15, field.edge[k]);
    const c = Math.abs(Math.sin(hero.d[k] * 11 + 1.6 * noise(x * 1.1, z * 1.1 + 40)));
    ice[k] = m * smooth(0.42, 0.05, c);
    hero.d[k] -= 0.07 * ice[k];
  }
pinSites(hero, 0.7);
/* Lift terraces: benches dug into the slope along each line, so stations sit in the mountain */
function terraces() {
  for (const l of LIFTS) {
    const len = Math.hypot(l.top.x - l.base.x, l.top.z - l.base.z);
    const ux = (l.top.x - l.base.x) / len;
    const uz = (l.top.z - l.base.z) / len;
    const src = hero.like(blur(hero.d, W, H, 4));
    for (const [q, top] of [[l.base, false], [l.top, true]]) {
      const y = src.at(q.x, q.z);
      // Beside a summit the bench stays short on the summit's side
      const peak = PEAKS.find((s) => Math.hypot(s.x - q.x, s.z - q.z) < 1.3);
      const upward = peak ? Math.sign((peak.x - q.x) * ux + (peak.z - q.z) * uz) : 0;
      const R = 1.6;
      for (let j = Math.max(0, Math.floor((q.z - R - HERO.z0) / STEP)); j < H && hero.Z(j) < q.z + R; j += 1)
        for (let i = Math.max(0, Math.floor((q.x - R - HERO.x0) / STEP)); i < W && hero.X(i) < q.x + R; i += 1) {
          const dx = hero.X(i) - q.x;
          const dz = hero.Z(j) - q.z;
          const along = dx * ux + dz * uz;
          const side = Math.abs(dx * uz - dz * ux);
          const big = l.kind === 'gondola';
          const hz = along * upward > 0 ? 0.24 : big ? 0.42 : 0.26;
          const e = Math.hypot(Math.max(0, Math.abs(along) - hz + 0.08), Math.max(0, side - (big ? 0.28 : 0.18) + 0.08)) - 0.08;
          if (e > 0.7) continue;
          const k = j * W + i;
          const d = hero.d[k] - y;
          const lim = 0.012 + Math.max(0, e) * (d > 0 ? 2.2 : 1.1);
          const soft = lim * Math.tanh(d / lim);
          hero.d[k] = y + soft + (d - soft) * smooth(top ? 0.2 : 0.12, 0.7, e);
        }
    }
  }
}
// Repeated rounds iron out the humps where two graded beds meet
for (let round = 0; round < 3; round += 1) {
  profileTrails(hero, paths, PINS);
  field = trailField(hero, paths, 0.8);
  gradeTrails(hero.d, field, blur(hero.d, W, H, 3));
  if (round === 1) terraces();
}
// Grading irons the walls between two pistes flat; give them their ribs back
carveRibs(0.45, 0.16);
levelVillages(hero);
let street = gradeRoads(hero, 0.7);
pinSites(hero, 0.3);
crownPeaks(hero);
log(`pitch left over ${enforcePitch(hero, tracks, PINS, { reach: 0.45, rounds: 30 }).toFixed(3)}`);
street.edge.forEach((e, k) => {
  if (e < 0.12 && e < field.edge[k]) field.lateral[k] = street.lateral[k];
  if (e < 0.16) hero.d[k] += 0.02 * smooth(0, 0.045, e) * smooth(0.16, 0.06, e) * smooth(0, 0.1, field.edge[k]);
});
log('rock, snowpack, pistes');

/* Hero border: hands over to the wide mesh on straight 1-unit spans */
{
  const extNode = (x, z) => ext.cubic(x, z);
  for (let j = 0, k = 0; j < H; j += 1)
    for (let i = 0; i < W; i += 1, k += 1) {
      const x = hero.X(i);
      const z = hero.Z(j);
      const e = edgeDistance(x, z);
      if (e > 1.2) continue;
      hero.d[k] = mix(extNode(x, z), hero.d[k], smooth(0, 1.2, e));
    }
}

/* ------------------------------------------------------------------ 3. masks */
const rock = rockiness(hero.d);
/** Woods anywhere in the picture: thick below an irregular treeline, with glades and avalanche paths. */
const woods = (x, z, y, slope, convex) => {
  const line = 6.6 + 1.1 * fbm(x * 0.2, z * 0.2 + 5, 4) - clamp(convex * 1.3, -0.7, 1) - 0.6 * smooth(-4, -14, z);
  let f = smooth(line + 0.5, line - 0.9, y) * smooth(1.6, 1.0, slope);
  // More glades on the lower slopes west of the giant
  const glade = 0.26 * smooth(14, 10, x) * smooth(4, 8, z) * smooth(20, 16, z);
  f *= smooth(-0.62 + glade, -0.18 + glade, fbm(x * 0.42 + 20, z * 0.42, 4));
  f *= mix(0.72, 1, smooth(-0.3, 0.3, noise(x * 1.7, z * 1.7)));
  // Meadows along the river, open ground in the village basin
  const meadow = smooth(1.6, 4.2, riverBed(x, z)) * smooth(0.22, 0.75, y + 0.3 * fbm(x * 0.3, z * 0.3 + 90, 3));
  if (z <= 2) return f;
  // Alder groves and hedgerows scattered over the flats
  const grove = 0.85 * smooth(0.16, 0.34, fbm(x * 0.34 + 11, z * 0.62 + 50, 4)) * smooth(1.15, 1.5, riverBed(x, z));
  return f * Math.max(meadow, grove);
};
const valleyRoad = (x) => {
  const path = roads[0].path;
  let i = 1;
  while (i < path.length - 1 && path[i].x < x) i += 1;
  return path[i].z;
};
const MESH = 1 / 7;
const mesh = Grid.over(HERO, MESH);
const forest = new Float32Array(mesh.d.length);
{
  const b1 = blur(hero.d, W, H, 1);
  for (let j = 0, k = 0; j < mesh.h; j += 1)
    for (let i = 0; i < mesh.w; i += 1, k += 1) mesh.d[k] = mix(hero.d[j * FINE * W + i * FINE], b1[j * FINE * W + i * FINE], 0.35);
  for (const s of SITES) {
    const u = (s.x - HERO.x0) / MESH;
    const v = (s.z - HERO.z0) / MESH;
    for (const j of new Set([Math.floor(v + 1e-6), Math.ceil(v - 1e-6)]))
      for (const i of new Set([Math.floor(u + 1e-6), Math.ceil(u - 1e-6)])) mesh.d[j * mesh.w + i] = s.y;
  }
  const soft = hero.like(blur(hero.d, W, H, 8));
  const curv = hero.like(blur(hero.d, W, H, 34));
  const slope = hero.like(slopeOf(soft.d));
  const rg = hero.like(rock);
  const eg = hero.like(field.edge);
  const og = hero.like(open);
  const sg = hero.like(street.edge.map((e) => Math.min(e, 1)));
  forest.forEach((_, k) => {
    const x = mesh.X(k % mesh.w);
    const z = mesh.Z((k / mesh.w) | 0);
    const y = soft.at(x, z);
    let f = woods(x, z, y, slope.at(x, z), y - curv.at(x, z));
    f *= 1 - smooth(-0.3, 0.02, rg.at(x, z));
    f *= (1 - og.at(x, z)) * smooth(0.03, 0.12, eg.at(x, z));
    f *= smooth(0.16, 0.26, liftDistance(x, z)) * smooth(0.1, 0.2, sg.at(x, z));
    if (z > 13) {
      // Hay meadows on the sunny side of the valley road, so it shows between the woods
      const south = z - valleyRoad(x) + 0.9 * fbm(x * 0.35, z * 0.35 + 60, 3);
      if (z > valleyRoad(x)) f *= smooth(1.3, 2.1, south);
    }
    for (const s of SITES) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (s !== SITES[6]) f *= smooth(0.5, 1, d);
    }
    forest[k] = f;
  });
}
{
  const { rows, lifts, roads: ways, villages, faults } = inspect((x, z) => mesh.at(x, z), layout, riverBed);
  const f = (v, n = 1) => v.toFixed(n).padStart(6);
  console.log('  run              grade    length  drop   mean   max  (deg, 0.3 window)');
  for (const t of rows) console.log(`  ${t.id.padEnd(16)} ${t.grade.padEnd(6)} ${f(t.length)} ${f(t.drop)} ${f(t.mean)} ${f(t.steep)}`);
  console.log('  lift             base    top    dip   rise');
  for (const l of lifts) console.log(`  ${l.id.padEnd(15)} ${f(l.y0)} ${f(l.y1)} ${f(l.dip, 2)} ${f(l.rise, 2)}`);
  console.log('  road            length  grade%  bridges');
  for (const r of ways) console.log(`  ${r.id.padEnd(15)} ${f(r.length)} ${f(r.grade * 100)} ${f(r.bridges, 0)}`);
  console.log('  village           p95    max  (deg)');
  for (const v of villages) console.log(`  ${v.id.padEnd(15)} ${f(v.p95)} ${f(v.max)}`);
  if (faults.length) {
    console.error(`FAILED: ${faults.length} runs or lifts break the rules\n  ${faults.join('\n  ')}`);
    if (!process.argv.includes('--force')) process.exit(1);
  }
}
const sun = sunVisibility(hero, SUN_DIR);
log('sun');
const half = hero.resample(HERO, STEP * 2);
const ao = ambientOcclusion(half);
log('occlusion');

/* ------------------------------------------------------------------ 4. encode */
/** Groomed area as a distance field; the last metres under each summit stay wild. */
const pisteSdf = () =>
  field.edge.map((e, k) => {
    const x = hero.X(k % W);
    const z = hero.Z((k / W) | 0);
    let v = e;
    for (const s of PEAKS) if (Math.abs(x - s.x) < 1) v = Math.max(v, 0.6 - Math.hypot(x - s.x, z - s.z));
    return v;
  });
const parts = [];
const add = (name, buf, meta = {}) => parts.push({ name, buf, ...meta });
const river = (x, z) => (z > 5 ? smooth(1.05, 0.8, riverBed(x, z)) * smooth(-0.25, 0.1, fbm(x * 0.5, z * 0.5 + 33, 3) + 0.12) * 0.85 : 0);
const jobs = [];
const image = (name, bytes, w, h, channels, quality) => {
  const part = { name, w, h };
  parts.push(part);
  jobs.push(
    sharp(bytes, { raw: { width: w, height: h, channels } })
      .webp({ quality, effort: 6 })
      .toBuffer()
      .then((buf) => (part.buf = buf))
  );
};
const gray = (name, bytes, w, h, quality) => image(name, bytes, w, h, 1, quality);

const LO = -14;
const Q = 0.005;
add('height', packHeights(mesh.d, mesh.w, mesh.h, LO, Q), { w: mesh.w, h: mesh.h });
{
  const raw = Uint8Array.from(forest, (v) => Math.round(clamp(v, 0, 1) * 6));
  add('forest', gzipSync(raw, { level: 9 }));
}
/* Wide mesh: rectilinear lines, 1 unit across the hero, stretching with distance */
const lines = (a, h0, h1, b, grow, max) => {
  const out = [];
  for (let v = h0; v <= h1; v += 1) out.push(v);
  let s = 0.7;
  for (let v = h0; v > a; ) {
    s = Math.min(max, s * grow);
    v = v - s < a + s * 0.5 ? a : v - s;
    out.unshift(v);
  }
  s = 0.7;
  for (let v = h1; v < b; ) {
    s = Math.min(max, s * grow);
    v = v + s > b - s * 0.5 ? b : v + s;
    out.push(v);
  }
  return out;
};
const xs = lines(EXT.x0, HERO.x0, HERO.x1, EXT.x1, 1.025, 2.2);
const zs = lines(EXT.z0, HERO.z0, HERO.z1, EXT.z1, 1.015, 1.5);
{
  const v = new Float32Array(xs.length * zs.length);
  zs.forEach((z, j) => xs.forEach((x, i) => (v[j * xs.length + i] = ext.cubic(x, z))));
  add('wide', packHeights(v, xs.length, zs.length, LO, Q * 2), { w: xs.length, h: zs.length });
}
{
  // Fine relief is wasted under closed woods and on the far side: smooth it there, spend bytes on the faces
  const calm = blur(hero.d, W, H, 3);
  const fg = mesh.like(forest);
  const shown = hero.like(new Float32Array(N));
  for (let j = 0, k = 0; j < H; j += 1)
    for (let i = 0; i < W; i += 1, k += 1) {
      const w = Math.max(0.85 * smooth(0.35, 0.8, fg.at(hero.X(i), hero.Z(j))), 0.9 * smooth(-7, -11, hero.Z(j)));
      shown.d[k] = mix(hero.d[k], calm[k], w);
    }
  const [nx, nz] = normalPlanes(shown);
  gray('nx', nx, W, H, 17);
  gray('nz', nz, W, H, 17);
}
gray('ao', toBytes(ao, (v) => clamp(v * 1.08, 0, 1)), half.w, half.h, 35);

gray('piste', toBytes(pisteSdf(), (v) => 0.5 - v / 0.7), W, H, 40);
{
  const hw = half.w;
  const hh = half.h;
  const lg = hero.like(field.lateral);
  const l = new Float32Array(hw * hh);
  const c = new Float32Array(hw * hh);
  const ig = hero.like(ice);
  const r = new Float32Array(hw * hh);
  const rg = hero.like(rock);
  for (let j = 0, k = 0; j < hh; j += 1)
    for (let i = 0; i < hw; i += 1, k += 1) {
      l[k] = lg.at(half.X(i), half.Z(j));
      c[k] = Math.max(ig.at(half.X(i), half.Z(j)), river(half.X(i), half.Z(j)));
      r[k] = rg.at(half.X(i), half.Z(j));
    }
  gray('rock', toBytes(r, (v) => 0.5 + v * 0.8), hw, hh, 24);
  gray('lateral', toBytes(l, (v) => 0.5 + v / 1.6), hw, hh, 72);
  const sg = hero.like(sun);
  gray('sun', Uint8Array.from({ length: hw * hh }, (_, k) => Math.round(255 * sg.at(half.X(k % hw), half.Z((k / hw) | 0)))), hw, hh, 40);
  gray('ice', toBytes(c), hw, hh, 50);
  // Signed distance to the road edge; pistes win where the two meet
  const way = hero.like(street.edge.map((e, k) => Math.max(Math.min(e, 1), 0.03 - field.edge[k])));
  gray('road', Uint8Array.from({ length: hw * hh }, (_, k) => Math.round(255 * clamp(0.5 - way.at(half.X(k % hw), half.Z((k / hw) | 0)) / 0.5, 0, 1))), hw, hh, 60);
}
{
  const E = Grid.over(EXT, 1 / 3).fill((x, z) => ext.cubic(x, z));
  const n = normalPlanes(E);
  gray('wnx', n[0], E.w, E.h, 14);
  gray('wnz', n[1], E.w, E.h, 14);
  const es = blur(E.d, E.w, E.h, 1);
  const ec = blur(E.d, E.w, E.h, 5);
  const wt = new Float32Array(E.d.length);
  const wi = new Float32Array(E.d.length);
  const wr = new Float32Array(E.d.length).fill(-1);
  for (let j = 1, k = E.w; j < E.h - 1; j += 1)
    for (let i = 0; i < E.w; i += 1, k += 1) {
      const x = E.X(i);
      const z = E.Z(j);
      const slope = Math.hypot(es[k + 1] - es[k - 1], es[k + E.w] - es[k - E.w]) / (2 * E.step);
      // Behind the massif the ground drops away: measure altitude from the local valley there
      const y = es[k] + (z < -16 ? 2.4 + 0.115 * Math.max(0, -z - 24) : 0) * smooth(-16, -30, z);
      wt[k] = woods(x, z, y, slope, es[k] - ec[k]);
      wi[k] = river(x, z);
      wr[k] = slope + 1.1 * (es[k] - ec[k]) + 0.35 * fbm(x * 0.4, z * 0.4 + 70, 4) - (x < -40 && z > -20 ? 1.25 : 0.86);
    }
  const wg = E.like(blur(wt, E.w, E.h, 1));
  const T2 = Grid.over(EXT, 2 / 3);
  gray('wtrees', toBytes(T2.fill((x, z) => wg.at(x, z)).d), T2.w, T2.h, 35);
  gray('wrock', toBytes(wr, (v) => 0.5 + v * 0.8), E.w, E.h, 25);
  gray('wice', toBytes(wi), E.w, E.h, 20);
  const s = sunVisibility(E, SUN_DIR);
  gray('wsun', toBytes(s, (v) => v), E.w, E.h, 20);
}
{
  // Tileable grain: r = crag, g = snow, b = soft mottling
  const S = 256;
  const tile = Buffer.alloc(S * S * 3);
  const loop = (u, v, f, o, seed, fn) => {
    // Cross-faded copies make any noise periodic
    const wrap = (a, b) => fn((a / S) * f + seed, (b / S) * f + seed * 1.7, o);
    const p = u / S;
    const q = v / S;
    return (wrap(u, v) * (1 - p) + wrap(u - S, v) * p) * (1 - q) + (wrap(u, v - S) * (1 - p) + wrap(u - S, v - S) * p) * q;
  };
  for (let v = 0, k = 0; v < S; v += 1)
    for (let u = 0; u < S; u += 1, k += 3) {
      tile[k] = clamp(Math.round(255 * (0.15 + 1.1 * loop(u, v, 9, 5, 3, ridged))), 0, 255);
      tile[k + 1] = clamp(Math.round(128 + 210 * loop(u, v, 26, 3, 33, fbm)), 0, 255);
      tile[k + 2] = clamp(Math.round(128 + 230 * loop(u, v, 6, 5, 71, fbm)), 0, 255);
    }
  image('grain', tile, S, S, 3, 70);
}

await Promise.all(jobs);
let at = 0;
const index = parts.map(({ name, buf, w, h }) => {
  const e = { name, at, size: buf.length, w, h };
  at += buf.length;
  return e;
});
const header = Buffer.from(JSON.stringify({ v: 1, lo: LO, q: Q, ext: EXT, xs, zs, parts: index }).replace(/(\.\d{4})\d+/g, '$1'));
const len = Buffer.alloc(4);
len.writeUInt32LE(header.length);
mkdirSync(OUT, { recursive: true });
const file = Buffer.concat([len, header, ...parts.map((p) => p.buf)]);
writeFileSync(new URL('range.bin', OUT), file);
log(`range.bin ${(file.length / 1024).toFixed(0)} KB  ${index.map((e) => `${e.name}:${(e.size / 1024).toFixed(0)}`).join(' ')}`);

/* ------------------------------------------------------------------ 5. self-check */
const pct = (arr, q) => Float32Array.from(arr).sort()[Math.floor(arr.length * q)];
for (const [i, s] of SITES.entries()) {
  let hi = -1;
  let where = '';
  for (let j = 0; j < mesh.h; j += 1)
    for (let c = 0; c < mesh.w; c += 1) {
      const d = Math.hypot(mesh.X(c) - s.x, mesh.Z(j) - s.z);
      if (d < 2.6 && mesh.d[j * mesh.w + c] > hi) {
        hi = mesh.d[j * mesh.w + c];
        where = `${mesh.X(c).toFixed(2)},${mesh.Z(j).toFixed(2)}`;
      }
    }
  console.log(`site ${i} want ${s.y.toFixed(2)} got ${mesh.at(s.x, s.z).toFixed(3)}  max within 2.6: ${hi.toFixed(3)} @ ${where}`);
}
for (const t of paths) {
  const y = t.path.map((q) => mesh.at(q.x, q.z));
  let up = 0;
  let worst = 0;
  const climbs = [];
  for (let i = 1; i < y.length; i += 1) {
    up += Math.max(0, y[i] - y[i - 1]);
    if (y[i] - y[i - 1] > 0.012) climbs.push(`${t.path[i].x.toFixed(1)},${t.path[i].z.toFixed(1)}:+${(y[i] - y[i - 1]).toFixed(2)}`);
    worst = Math.max(worst, (y[i - 1] - y[i]) / 0.12);
  }
  console.log(`${t.id.padEnd(16)} ${y[0].toFixed(2)} -> ${y[y.length - 1].toFixed(2)}  uphill ${up.toFixed(2)}  steepest ${worst.toFixed(2)}  ${climbs.join(' ')}`);
}
for (const l of LIFTS) console.log(`lift ${l.id.padEnd(14)} ${mesh.at(l.base.x, l.base.z).toFixed(2)} -> ${mesh.at(l.top.x, l.top.z).toFixed(2)}`);
console.log('slope p50/p90/p99', [0.5, 0.9, 0.99].map((q) => pct(slopeOf(hero.d), q).toFixed(2)).join(' '), 'rock share', (rock.filter((v) => v > 0).length / N).toFixed(3));

if (dump) {
  mkdirSync(dump, { recursive: true });
  const shade = (g, s, path) => {
    const px = Buffer.alloc(g.w * g.h);
    const l = Math.hypot(...SUN_DIR);
    for (let j = 1; j < g.h - 1; j += 1)
      for (let i = 1; i < g.w - 1; i += 1) {
        const k = j * g.w + i;
        const gx = (g.d[k + 1] - g.d[k - 1]) / (2 * g.step);
        const gz = (g.d[k + g.w] - g.d[k - g.w]) / (2 * g.step);
        const c = (-gx * SUN_DIR[0] + SUN_DIR[1] - gz * SUN_DIR[2]) / (l * Math.sqrt(1 + gx * gx + gz * gz));
        px[k] = clamp(60 + 190 * Math.max(0, c) * (s ? s[k] : 1), 0, 255);
      }
    return sharp(px, { raw: { width: g.w, height: g.h, channels: 1 } }).png().toFile(path);
  };
  writeFileSync(`${dump}/mesh.f32`, Buffer.from(mesh.d.buffer));
  await shade(hero, sun, `${dump}/hero.png`);
  await shade(ext, null, `${dump}/ext.png`);
  await sharp(Buffer.from(toBytes(rock, (v) => 0.5 + v)), { raw: { width: W, height: H, channels: 1 } }).png().toFile(`${dump}/rock.png`);
  await sharp(Buffer.from(toBytes(forest)), { raw: { width: mesh.w, height: mesh.h, channels: 1 } }).png().toFile(`${dump}/forest.png`);
}
log('done');
