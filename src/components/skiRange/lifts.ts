/** Chairlifts, gondolas, T-bars and the magic carpet: static steelwork, haul ropes and moving carriers. */
import * as THREE from 'three';
import type { ShadowDecals } from './effects';
import { MeshBuilder, RESORT_ACCENT, SnowSampler, U, clamp, minPixels, litMaterial, lerp, makeRng, smooth, type ClearanceField, type SharedUniforms } from './kit';
import { LIFTS, OBJECT_SIZE, type LiftKind, type LiftSpec, type SkiRangeQuality } from './layout';
import { STRIDE, TOP_SHRINK, buildLiftPath, type LiftPath } from './liftPath';
import type { PeopleMesh } from './people';
import type { TerrainBundle } from './terrain';

const STEEL = 0xa3adb8;
const DARK = 0x2a2f38;
const SNOW = 0xf4f8fc;
const WARM = 0xffc27a;

/** Palette slot of each resort's chairs and cabins. */
const ACCENT_SLOT: Record<LiftSpec['resort'], number> = { U12: 4, U14: 5, U16: 11, U18: 14, LINK: 4 };

type Ring = readonly [y: number, halfX: number, halfZ: number, chamfer: number];

/** Stacked chamfered rectangles: cabins, terminal housings. `paint(k)` runs before band k (k = rings - 1 for the lid). */
export function loft(b: MeshBuilder, rings: readonly Ring[], paint: (band: number) => void): void {
  const corners = ([, hx, hz, c]: Ring): [number, number][] => [
    [hx, -hz + c], [hx, hz - c], [hx - c, hz], [-hx + c, hz], [-hx, hz - c], [-hx, -hz + c], [-hx + c, -hz], [hx - c, -hz],
  ];
  for (let k = 0; k < rings.length - 1; k += 1) {
    paint(k);
    const lo = corners(rings[k]);
    const hi = corners(rings[k + 1]);
    const y0 = rings[k][0];
    const y1 = rings[k + 1][0];
    for (let i = 0; i < 8; i += 1) {
      const n = (i + 1) % 8;
      // Corners run clockwise seen from above, so wind the quad to face outward
      b.quad3([lo[n][0], y0, lo[n][1], lo[i][0], y0, lo[i][1], hi[i][0], y1, hi[i][1], hi[n][0], y1, hi[n][1]]);
    }
  }
  const lid = (r: Ring, up: boolean) => {
    const c = corners(r);
    for (let i = 1; i < 7; i += 1) {
      const p = up ? [c[0], c[i + 1], c[i]] : [c[0], c[i], c[i + 1]];
      b.tri3([p[0][0], r[0], p[0][1], p[1][0], r[0], p[1][1], p[2][0], r[0], p[2][1]]);
    }
  };
  paint(rings.length - 1);
  lid(rings[rings.length - 1], true);
  lid(rings[0], false);
}

// ---------------------------------------------------------------------------------------------
// Carriers. Frame: grip on the rope at the origin, +z = direction of travel, +x = tower side.

/** Model scale of chairs and cabins (the models hang 0.47 and 0.5 below the rope). */
const CHAIR_SCALE = OBJECT_SIZE.chair / 0.47;
const CABIN_SCALE = OBJECT_SIZE.cabin / 0.5;

function seatedRider(b: MeshBuilder, x: number): void {
  const T = x === 0 ? 0.0001 : x;
  b.color(0xffffff).tag(2, 0, T, 1);
  b.box(x, -0.34, 0.035, 0.074, 0.038, 0.13);
  b.color(0xffffff).tag(4, 0, T, 1);
  b.quad3([x - 0.032, -0.462, -0.03, x + 0.032, -0.462, -0.03, x + 0.032, -0.435, 0.26, x - 0.032, -0.435, 0.26]);
  b.quad3([x + 0.032, -0.466, -0.03, x - 0.032, -0.466, -0.03, x - 0.032, -0.439, 0.26, x + 0.032, -0.439, 0.26]);
  b.tag(1, 0, T, 1);
  b.tube(x, -0.345, -0.012, x, -0.215, -0.02, 0.04, 0.036, 3);
  b.tag(3, 0, T, 1);
  b.ball(x, -0.194, -0.006, 0.033, 0.036, 0.037, 4, 2);
}

function buildChair(seats: number): THREE.BufferGeometry {
  const b = new MeshBuilder().frame(0, 0, 0);
  const half = seats * 0.05 + 0.02;
  const arm = 0.011;
  b.color(DARK).tag();
  b.box(0, 0.012, 0, 0.045, 0.035, 0.085);
  b.color(STEEL);
  b.tube(0, 0, 0, 0, -0.135, -0.035, arm, arm, 3);
  b.tube(-half, -0.14, -0.04, half, -0.14, -0.04, 0.01, 0.01, 3);
  for (const s of [-1, 1]) {
    b.tube(s * half, -0.14, -0.04, s * half, -0.375, -0.05, 0.01, 0.01, 3);
  }
  // Restraint bar
  b.tube(-half, -0.3, 0.085, half, -0.3, 0.085, 0.008, 0.008, 3);
  b.color(DARK);
  b.box(0, -0.378, 0, half * 2, 0.02, 0.11);
  b.color(0xffffff).tag(5);
  b.box(0, -0.315, -0.058, half * 2, 0.095, 0.014);
  // Snow pillow, only on parked chairs
  b.color(SNOW).tag(0, 0, 0, 2);
  b.box(0, -0.345, 0.004, half * 1.92, 0.05, 0.1, 0.72);
  for (let i = 0; i < seats; i += 1) seatedRider(b, (i - (seats - 1) / 2) * 0.1);
  return b.build();
}

/** Tinted wind bubble of the six-packs, drawn as a separate see-through pass. */
function buildBubble(seats: number): THREE.BufferGeometry {
  const b = new MeshBuilder().frame(0, 0, 0).color(0xffffff).tag(5);
  const half = seats * 0.05 + 0.03;
  const arc: [number, number][] = [
    [-0.275, -0.07], [-0.18, -0.075], [-0.135, -0.03], [-0.145, 0.04], [-0.2, 0.1], [-0.29, 0.13],
  ];
  for (let i = 0; i < arc.length - 1; i += 1) {
    const [y0, z0] = arc[i];
    const [y1, z1] = arc[i + 1];
    b.quad3([-half, y1, z1, half, y1, z1, half, y0, z0, -half, y0, z0]);
    for (const s of [-1, 1]) b.tri3([s * half, y0, z0, s * half, y1, z1, s * half, -0.27, 0.02]);
  }
  return b.build();
}

function buildCabin(): THREE.BufferGeometry {
  const b = new MeshBuilder().frame(0, 0, 0);
  b.color(DARK).tag();
  b.box(0, 0.02, 0, 0.06, 0.045, 0.14);
  b.color(STEEL);
  b.tube(0, 0, 0, -0.07, -0.03, 0, 0.015, 0.015, 4);
  b.tube(-0.07, -0.03, 0, -0.07, -0.1, 0, 0.015, 0.015, 4);
  b.tube(-0.07, -0.1, 0, 0, -0.17, 0, 0.015, 0.015, 4);
  loft(
    b,
    [
      [-0.565, 0.11, 0.12, 0.035],
      [-0.53, 0.155, 0.165, 0.045],
      [-0.4, 0.165, 0.175, 0.045],
      [-0.235, 0.15, 0.16, 0.045],
      [-0.185, 0.12, 0.13, 0.045],
      [-0.165, 0.07, 0.08, 0.03],
    ],
    (k) => {
      if (k === 2) b.color(0x31465c).tag(0, 0, 0, 3);
      else if (k <= 1) b.color(0xffffff).tag(5);
      else b.color(k === 3 ? 0xe9edf2 : SNOW).tag();
    }
  );
  return b.build();
}

/** Unit-length T: the instance matrix stretches it from the rope to the skiers' hips. */
function buildTBar(): THREE.BufferGeometry {
  const b = new MeshBuilder().frame(0, 0, 0);
  b.color(DARK).tag();
  b.box(0, -0.06, 0, 0.05, 0.2, 0.05);
  b.color(STEEL);
  b.tube(0, 0, 0, 0, -1, 0, 0.008, 0.008, 3);
  b.color(0xffffff).tag(5);
  b.box(0, -1, 0, 0.24, 0.06, 0.022);
  return b.build();
}

const CARRIER_PARS = `
attribute vec4 aCar; // load, seed, accent slot, snowed-in
float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
`;
const MIN_CARRIER = minPixels(OBJECT_SIZE.chair, 2.4);
const CARRIER_COLOR = `
{
  float id = aCar.y * 7.13 + aTag.z * 31.7;
  if (aTag.x > 4.5) vColor.rgb = uPalette[int(aCar.z + 0.5)];
  else if (aTag.x > 3.5) vColor.rgb = uPalette[int(2.0 + floor(h1(id + 4.0) * 14.0))];
  else if (aTag.x > 2.5) vColor.rgb = uPalette[int(floor(h1(id + 3.0) * 16.0))];
  else if (aTag.x > 1.5) vColor.rgb = uPalette[int(floor(h1(id + 2.0) * 4.0))];
  else if (aTag.x > 0.5) vColor.rgb = uPalette[int(4.0 + floor(h1(id + 1.0) * 12.0))];
  if (aTag.w > 2.5) vGlow = vec4(1.0, 0.72, 0.4, 0.5 + 0.5 * h1(aCar.y));
}
`;
const CARRIER_POSITION = `
if (aTag.w > 0.5 && aTag.w < 1.5) {
  float id = aCar.y * 7.13 + aTag.z * 31.7;
  float s = aCar.x * step(h1(id), 0.82) * mix(0.82, 1.06, h1(id + 5.0));
  vec3 seat = vec3(aTag.z, -0.37, -0.02);
  transformed = seat + (transformed - seat) * s;
} else if (aTag.w > 1.5 && aTag.w < 2.5) {
  transformed = mix(vec3(0.0, -0.37, 0.0), transformed, aCar.w);
}
`;

// ---------------------------------------------------------------------------------------------
// Static steelwork

const basis = new THREE.Matrix4();
const vx = new THREE.Vector3();
const vy = new THREE.Vector3();
const vz = new THREE.Vector3();
const unit = new THREE.Vector3(U, U, U);

function buildTowers(b: MeshBuilder, path: LiftPath, lite: boolean): void {
  const { style, dx, dz } = path;
  const w = style.gauge / U;
  const big = path.spec.kind === 'gondola' ? 1.6 : path.spec.kind === 'six' ? 1.15 : 1;
  const accent = RESORT_ACCENT[path.spec.resort];
  for (const t of path.towers) {
    const h = (t.rope - t.ground) / U;
    b.frame(t.x, t.ground, t.z, path.yaw, U);
    b.color(0xb9c0c8).tag();
    b.box(0, -0.12, 0, 0.17 * big, 0.36, 0.17 * big);
    b.color(STEEL);
    b.tube(0, 0, 0, 0, h + 0.04, 0, 0.046 * big, 0.032 * big, lite ? 4 : 6);
    b.color(accent);
    b.box(0, h * 0.64, -0.052 * big, 0.11, 0.085, 0.012);
    b.color(STEEL);
    b.box(0, h - 0.07, 0, w * 2, 0.045 * big, 0.055 * big);
    if (!lite) {
      b.box(0, h + 0.1, 0, w * 1.5, 0.02, 0.022);
      for (const s of [-1, 1]) b.box(s * w * 0.72, h + 0.02, 0, 0.018, 0.16, 0.018);
    }
    // Sheave trains follow the rope's pitch
    const k = 1 / Math.hypot(1, t.slope);
    vz.set(dx * k, t.slope * k, dz * k);
    vx.set(dz, 0, -dx);
    vy.crossVectors(vz, vx);
    for (const s of [-1, 1]) {
      const l = 0.15 * big;
      basis.makeBasis(vx, vy, vz).scale(unit).setPosition(t.x + dz * s * style.gauge, t.rope, t.z - dx * s * style.gauge);
      b.setMatrix(basis);
      b.color(DARK).tag();
      b.box(s * -0.014, -0.05, 0, 0.018, 0.022, l * 2);
      if (lite) continue;
      b.color(0x4a525e);
      for (let i = 0; i < 4; i += 1) b.box(0, -0.028, lerp(-l * 0.85, l * 0.85, i / 3), 0.024, 0.036, 0.036);
    }
  }
}

function buildStation(b: MeshBuilder, path: LiftPath, atTop: boolean, snow: TerrainBundle): void {
  const { style, spec } = path;
  // Local dimensions are design units, scaled by U
  const w = style.gauge / U;
  const half = (style.stationHalf * (atTop ? TOP_SHRINK : 1)) / U;
  const p = atTop ? spec.top : spec.base;
  const g = atTop ? path.topGround : path.baseGround;
  const rope = ((atTop ? path.topRope : path.baseRope) - g) / U;
  // Local +z always points outward along the line (toward the first tower)
  const yaw = path.yaw + (atTop ? Math.PI : 0);
  const accent = RESORT_ACCENT[spec.resort];
  b.frame(p.x, g, p.z, yaw, U);

  // Dark footing, only as deep as the slope under the machine asks for
  const open = spec.kind === 'double' || spec.kind === 'tbar';
  const footX = open ? 0.16 : spec.kind === 'gondola' ? 0.24 : 0.12;
  const footZ = open ? 0.36 : half * 0.72;
  let low = g;
  for (const i of [-1, 0, 1]) {
    for (const j of [-1, 0, 1]) {
      const lx = i * footX * U;
      const lz = j * footZ * U;
      low = Math.min(low, snow.heightAt(p.x + lx * Math.cos(yaw) + lz * Math.sin(yaw), p.z - lx * Math.sin(yaw) + lz * Math.cos(yaw)));
    }
  }
  const deep = (g - low) / U + 0.08;
  b.color(0x3c434d);
  b.box(0, 0.03 - deep / 2, 0, footX * 2, deep, footZ * 2);
  // Bullwheel
  b.color(0x3a424e);
  b.tube(0, rope - 0.018, 0, 0, rope + 0.018, 0, w, w, 14, true);
  b.color(accent);
  b.tube(0, rope + 0.02, 0, 0, rope + 0.045, 0, w * 0.32, w * 0.26, 10, true);

  if (open) {
    // Old-school open drive: A-frame, motor box
    b.color(0x5a6470);
    b.tube(0, -0.1, -0.08, 0, rope + 0.06, 0, 0.055, 0.045, 7, true);
    b.tube(-w * 0.7, -0.1, -0.3, 0, rope - 0.03, 0, 0.03, 0.026, 5);
    b.tube(w * 0.7, -0.1, -0.3, 0, rope - 0.03, 0, 0.03, 0.026, 5);
    b.color(accent);
    b.box(0, rope + 0.12, -0.03, w * 1.1, 0.13, 0.34, 0.86);
    b.color(SNOW);
    b.box(0, rope + 0.2, -0.03, w * 1.0, 0.04, 0.31, 0.8);
  } else {
    const hw = w + 0.17;
    const hl = half + 0.08;
    const gondola = spec.kind === 'gondola';
    // Slim machine wall between the two ropes carries the canopy
    const wall = gondola ? 0.3 : 0.13;
    b.color(0x59636f);
    b.box(0, rope * 0.5 - 0.05, half * 0.02, wall, rope + 0.12, half * 1.35, 0.9);
    b.color(accent);
    b.box(0, rope * 0.72, half * 0.02, wall + 0.012, 0.05, half * 1.3);
    b.color(0xffd9a0).tag(0, 0.5);
    b.box(0, rope * 0.5, half * 0.02, wall + 0.012, 0.09, half * 0.8);
    b.tag();
    const y = rope + 0.045;
    const tall = (gondola ? 0.32 : 0.21) * (atTop ? 0.86 : 1);
    loft(
      b,
      [
        [y, hw * 0.94, hl * 0.96, 0.1],
        [y + 0.05, hw, hl, 0.12],
        [y + tall * 0.42, hw, hl, 0.12],
        [y + tall * 0.72, hw * 0.96, hl * 0.97, 0.14],
        [y + tall, hw * 0.74, hl * 0.9, 0.16],
        [y + tall + 0.045, hw * 0.6, hl * 0.82, 0.14],
      ],
      (k) => {
        if (k === 0) b.color(0x20252d).tag();
        else if (k === 1) b.color(accent).tag(0, 0.12);
        else if (k === 2) b.color(0x9fb6c9).tag(0, 0);
        else b.color(k === 3 ? 0xdfe5ec : SNOW).tag();
      }
    );
    // Lit strip under the canopy (dark by day)
    b.color(WARM).tag(0, 0.8);
    for (const s of [-1, 1]) b.box(s * hw * 0.55, y - 0.012, 0, 0.03, 0.012, hl * 1.5);
    b.tag();
    if (gondola && !atTop) {
      // Boarding hall
      const back = -hl * 0.55;
      b.color(0x6d5643);
      b.box(0, rope * 0.42, back - hl * 0.32, hw * 1.7, rope * 0.95, 0.06);
      for (const s of [-1, 1]) {
        b.color(0x6d5643);
        b.box(s * (hw + 0.1), rope * 0.42, -hl * 0.2, 0.05, rope * 0.95, hl * 1.3);
        b.color(0xffd9a0).tag(0, 0.5);
        b.box(s * (hw + 0.128), rope * 0.5, -hl * 0.2, 0.008, rope * 0.34, hl * 1.05);
        b.tag();
      }
    }
  }

  // Operator hut to the side, on its own footing
  const side = atTop ? 1 : -1;
  const hx = side * (w + 0.48) * U;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const hz = -half * 0.2 * U;
  const wx = p.x + hx * cy + hz * sy;
  const wz = p.z - hx * sy + hz * cy;
  const hg = snow.heightAt(wx, wz);
  b.frame(wx, hg, wz, yaw, U);
  b.color(0x8a6a4c).tag();
  b.box(0, 0.05, 0, 0.27, 0.5, 0.27);
  b.color(0xffd9a0).tag(0, 0.55);
  b.box(0, 0.2, 0, 0.276, 0.11, 0.2);
  b.box(0, 0.2, 0, 0.2, 0.11, 0.276);
  b.color(SNOW).tag();
  b.box(0, 0.335, 0, 0.36, 0.075, 0.36, 0.72);
}

function buildCarpet(b: MeshBuilder, path: LiftPath, terrain: TerrainBundle): void {
  const { spec, span, dx, dz } = path;
  const n = Math.ceil(span / 0.07);
  const y = (s: number) => terrain.heightAt(spec.base.x + dx * s, spec.base.z + dz * s) + 0.009;
  const lat = (x: number) => [dz * x * U, -dx * x * U];
  b.frame(0, 0, 0);
  for (let i = 0; i < n; i += 1) {
    const s0 = (i / n) * span;
    const s1 = ((i + 1) / n) * span;
    const strip = (l0: number, l1: number, up: number) => {
      const a = lat(l0);
      const c = lat(l1);
      const x0 = spec.base.x + dx * s0;
      const z0 = spec.base.z + dz * s0;
      const x1 = spec.base.x + dx * s1;
      const z1 = spec.base.z + dz * s1;
      b.quad3([
        x0 + c[0], y(s0) + up, z0 + c[1], x0 + a[0], y(s0) + up, z0 + a[1],
        x1 + a[0], y(s1) + up, z1 + a[1], x1 + c[0], y(s1) + up, z1 + c[1],
      ].slice(0, 12));
    };
    b.color(i % 2 ? 0x2c3440 : 0x353e4c).tag();
    strip(0.1, -0.1, 0);
    b.color(0xf26a21);
    strip(0.135, 0.1, 0.004);
    strip(-0.1, -0.135, 0.004);
  }
}

// ---------------------------------------------------------------------------------------------

type CarrierKey = 'double' | 'quad' | 'six' | 'gondola' | 'tbar';

class CarrierSet {
  readonly mesh: THREE.InstancedMesh;
  readonly m: Float32Array;
  readonly car: Float32Array;
  readonly carAttr: THREE.InstancedBufferAttribute;
  bubble: THREE.InstancedMesh | null = null;

  constructor(shared: SharedUniforms, geo: THREE.BufferGeometry, capacity: number, bubble: THREE.BufferGeometry | null) {
    this.carAttr = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.carAttr.setUsage(THREE.DynamicDrawUsage);
    this.car = this.carAttr.array as Float32Array;
    geo.setAttribute('aCar', this.carAttr);
    this.mesh = new THREE.InstancedMesh(
      geo,
      litMaterial(shared, {
        key: 'carrier',
        dusk: 0.75,
        vertexPars: CARRIER_PARS,
        vertexColor: CARRIER_COLOR,
        vertexPosition: CARRIER_POSITION + MIN_CARRIER,
      }),
      capacity
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.m = this.mesh.instanceMatrix.array as Float32Array;
    if (bubble) {
      bubble.setAttribute('aCar', this.carAttr);
      this.bubble = new THREE.InstancedMesh(
        bubble,
        litMaterial(shared, {
          key: 'carrier',
          dusk: 0.75,
          vertexPars: CARRIER_PARS,
          vertexColor: CARRIER_COLOR,
          vertexPosition: CARRIER_POSITION + MIN_CARRIER,
          params: { transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false },
        }),
        capacity
      );
      this.bubble.instanceMatrix = this.mesh.instanceMatrix;
      this.bubble.frustumCulled = false;
      this.bubble.renderOrder = 3;
    }
  }
  dispose(): void {
    for (const o of [this.mesh, this.bubble]) {
      if (!o) continue;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
      o.dispose();
    }
  }
}

interface RunningLift {
  path: LiftPath;
  set: CarrierSet | null;
  first: number;
  count: number;
  /** T-bar / carpet riders: index of the first person, two per carrier for T-bars */
  people: number;
  shadow: number;
  halfWidth: number;
}

const HALF_WIDTH: Record<LiftKind, number> = {
  double: 0.13 * U, quad: 0.23 * U, six: 0.33 * U, gondola: 0.2 * U, tbar: 0.1 * U, carpet: 0.1 * U,
};

export async function planLifts(
  terrain: TerrainBundle, pistes: ClearanceField, quality: SkiRangeQuality, breathe: () => Promise<void>
): Promise<LiftPath[]> {
  const paths: LiftPath[] = [];
  for (const l of LIFTS) {
    paths.push(buildLiftPath(l, terrain, pistes, quality === 'high' ? 1 : 2.2));
    await breathe();
  }
  return paths;
}

/** How many people the T-bars and the carpet will put on the snow. */
export function countStandingRiders(paths: readonly LiftPath[]): number {
  let n = 0;
  for (const p of paths) {
    if (p.spec.kind === 'tbar') n += carriersOn(p) * 2;
    if (p.spec.kind === 'carpet') n += Math.floor(p.span / p.style.carrierSpacing);
  }
  return n;
}
export const carriersOn = (p: LiftPath) =>
  p.spec.kind === 'carpet' ? 0 : Math.max(4, Math.round(p.length / p.style.carrierSpacing));

export class LiftSystem {
  readonly objects: THREE.Object3D[] = [];
  private readonly lifts: RunningLift[] = [];
  private readonly sets: CarrierSet[] = [];
  private readonly rope: THREE.Mesh;
  private readonly snow: SnowSampler;
  private time = 0;

  constructor(
    shared: SharedUniforms,
    paths: readonly LiftPath[],
    statics: MeshBuilder,
    terrain: TerrainBundle,
    private readonly people: PeopleMesh,
    private readonly shadows: ShadowDecals,
    lite = false
  ) {
    this.snow = new SnowSampler(terrain);
    const rng = makeRng(77);
    const total: Record<CarrierKey, number> = { double: 0, quad: 0, six: 0, gondola: 0, tbar: 0 };
    for (const p of paths) if (p.spec.kind !== 'carpet') total[p.spec.kind] += carriersOn(p);
    const sets = {} as Record<CarrierKey, CarrierSet>;
    const make = (k: CarrierKey, g: THREE.BufferGeometry, bubble: THREE.BufferGeometry | null = null) => {
      if (total[k] === 0) return;
      sets[k] = new CarrierSet(shared, g, total[k], bubble);
      this.sets.push(sets[k]);
      this.objects.push(sets[k].mesh);
      if (sets[k].bubble) this.objects.push(sets[k].bubble as THREE.InstancedMesh);
    };
    make('double', buildChair(2));
    make('quad', buildChair(4));
    make('six', buildChair(6), buildBubble(6));
    make('gondola', buildCabin());
    make('tbar', buildTBar());

    const used: Record<CarrierKey, number> = { double: 0, quad: 0, six: 0, gondola: 0, tbar: 0 };
    for (const path of paths) {
      const { kind, resort } = path.spec;
      if (kind === 'carpet') {
        buildCarpet(statics, path, terrain);
        const n = Math.floor(path.span / path.style.carrierSpacing);
        const run: RunningLift = { path, set: null, first: 0, count: n, people: -1, shadow: -1, halfWidth: 0.1 };
        for (let i = 0; i < n; i += 1) {
          const id = people.add(4 + Math.floor(rng() * 12), Math.floor(rng() * 4), 4 + Math.floor(rng() * 12), 4 + Math.floor(rng() * 8));
          const sh = shadows.add();
          if (i === 0) {
            run.people = id;
            run.shadow = sh;
          }
        }
        this.lifts.push(run);
        continue;
      }
      buildTowers(statics, path, lite);
      buildStation(statics, path, false, terrain);
      buildStation(statics, path, true, terrain);
      const n = carriersOn(path);
      const set = sets[kind];
      const run: RunningLift = { path, set, first: used[kind], count: n, people: -1, shadow: -1, halfWidth: HALF_WIDTH[kind] };
      used[kind] += n;
      for (let i = 0; i < n; i += 1) {
        const c = (run.first + i) * 4;
        set.car[c + 1] = Math.floor(rng() * 997) / 7;
        set.car[c + 2] = kind === 'gondola' && resort === 'U18' ? (i % 3 === 0 ? 4 : 14) : ACCENT_SLOT[resort];
        set.car[c + 3] = path.spec.closed ? 1 : 0;
        const sh = shadows.add();
        if (i === 0) run.shadow = sh;
        if (kind === 'tbar') {
          for (let k = 0; k < 2; k += 1) {
            const id = people.add(4 + Math.floor(rng() * 12), Math.floor(rng() * 4), Math.floor(rng() * 16), 2 + Math.floor(rng() * 14));
            if (i === 0 && k === 0) run.people = id;
          }
        }
      }
      this.lifts.push(run);
    }
    this.rope = this.buildRopes(shared, paths, lite ? 2 : 1);
    this.objects.push(this.rope);
  }

  /** All haul ropes in one ribbon, widened in the shader so they never fall below about a pixel. */
  private buildRopes(shared: SharedUniforms, paths: readonly LiftPath[], every: number): THREE.Mesh {
    const pos: number[] = [];
    const dir: number[] = [];
    const idx: number[] = [];
    for (const p of paths) {
      if (p.spec.kind === 'carpet') continue;
      const r = (p.spec.kind === 'gondola' ? 0.011 : 0.0085) * U;
      const start = pos.length / 3;
      const links = Math.ceil(p.samples / every);
      for (let j = 0; j <= links; j += 1) {
        const i = Math.min(p.samples, j * every);
        const o = i * STRIDE;
        const a = ((i - 1 + p.samples) % p.samples) * STRIDE;
        const b = ((i + 1) % p.samples) * STRIDE;
        const t = p.table;
        const d = [t[b] - t[a], t[b + 1] - t[a + 1], t[b + 2] - t[a + 2]];
        const l = Math.hypot(d[0], d[1], d[2]) || 1;
        for (const s of [-1, 1]) {
          pos.push(t[o], t[o + 1], t[o + 2]);
          dir.push(d[0] / l, d[1] / l, d[2] / l, s * r);
        }
        if (j < links) {
          const v = start + j * 2;
          idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 4));
    g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uNight: shared.uNight,
        uPixel: shared.uPixel,
      },
      vertexShader: `
        attribute vec4 aDir;
        uniform float uPixel;
        varying float vCover;
        #include <fog_pars_vertex>
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vec3 d = normalize((modelViewMatrix * vec4(aDir.xyz, 0.0)).xyz);
          vec3 side = normalize(cross(d, normalize(mvPosition.xyz)) + vec3(1e-5));
          float minHalf = uPixel * -mvPosition.z * 0.5;
          float half_ = max(abs(aDir.w), minHalf);
          vCover = clamp(0.25 + abs(aDir.w) / minHalf, 0.4, 1.0);
          mvPosition.xyz += side * half_ * sign(aDir.w);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float uNight;
        varying float vCover;
        #include <fog_pars_fragment>
        void main() {
          gl_FragColor = vec4(mix(vec3(0.2, 0.23, 0.28), vec3(0.12, 0.14, 0.2), uNight), vCover);
          #include <fog_fragment>
        }`,
      transparent: true,
      fog: true,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    return mesh;
  }

  update(dt: number): void {
    this.time += dt;
    const time = this.time;
    for (let li = 0; li < this.lifts.length; li += 1) {
      const run = this.lifts[li];
      if (run.set === null) this.updateCarpet(run, time);
      else this.updateLoop(run, run.set, time);
    }
    for (let i = 0; i < this.sets.length; i += 1) {
      this.sets[i].mesh.instanceMatrix.needsUpdate = true;
      this.sets[i].carAttr.needsUpdate = true;
    }
  }

  private updateLoop(run: RunningLift, set: CarrierSet, time: number): void {
    const { path } = run;
    const { table, samples, length, style, spec } = path;
    const closed = spec.closed === true;
    const tbar = spec.kind === 'tbar';
    const travel = closed ? 0 : time * style.speed;
    const swing = closed ? 0.006 : spec.kind === 'gondola' ? 0.02 : 0.045;
    const m = set.m;
    for (let i = 0; i < run.count; i += 1) {
      const d = (travel + (i / run.count) * length) % length;
      const f = (d / length) * samples;
      const k = f | 0;
      const t = f - k;
      const a = k * STRIDE;
      const b = a + STRIDE;
      const x = table[a] + (table[b] - table[a]) * t;
      const y = table[a + 1] + (table[b + 1] - table[a + 1]) * t;
      const z = table[a + 2] + (table[b + 2] - table[a + 2]) * t;
      let hx = table[a + 3] + (table[b + 3] - table[a + 3]) * t;
      let hz = table[a + 4] + (table[b + 4] - table[a + 4]) * t;
      const hl = 1 / Math.sqrt(hx * hx + hz * hz);
      hx *= hl;
      hz *= hl;
      const load = closed ? 0 : table[a + 5] + (table[b + 5] - table[a + 5]) * t;
      const o = (run.first + i) * 16;
      const c = (run.first + i) * 4;
      const seed = set.car[c + 1];
      set.car[c] = load;

      if (tbar) {
        // Hip point: behind the grip on the way up, tucked under the rope on the way down
        const back = 0.2 * U * load;
        const hipX = x - hx * back;
        const hipZ = z - hz * back;
        const snow = table[a + 12] + (table[b + 12] - table[a + 12]) * t;
        const drop = lerp(0.26 * U, y - snow - 0.17 * U, load);
        const ax = x - hipX;
        const az = z - hipZ;
        // y axis points from hip to grip, stretched to the full length
        m[o] = hz * U;
        m[o + 1] = 0;
        m[o + 2] = -hx * U;
        m[o + 4] = ax;
        m[o + 5] = drop;
        m[o + 6] = az;
        m[o + 8] = hx * U;
        m[o + 9] = 0;
        m[o + 10] = hz * U;
        m[o + 12] = x;
        m[o + 13] = y;
        m[o + 14] = z;
        m[o + 15] = 1;
        for (let s = 0; s < 2; s += 1) {
          const l = (s === 0 ? 0.075 : -0.075) * U;
          const px = hipX + hz * l + hx * 0.03 * U;
          const pz = hipZ - hx * l + hz * 0.03 * U;
          const q = this.snow;
          q.at(px, pz);
          this.people.place(
            run.people + i * 2 + s, px, q.y, pz, q.nx, q.ny, q.nz, hx, hz, 0.92,
            s === 0 ? -0.05 : 0.05, 0.12, 0, 0, load > 0.02 ? load : 0
          );
        }
        this.shadows.place(
          run.shadow + i, hipX, this.snow.y, hipZ, this.snow.nx, this.snow.ny, this.snow.nz, -hz, hx,
          0.17 * U, 0.09 * U, load
        );
        continue;
      }

      const pitch = Math.sin(time * 1.25 + seed) * swing;
      const roll = Math.sin(time * 0.9 + seed * 1.7) * swing * 0.5;
      // Left axis (toward the tower) and forward axis, with a small-angle swing about the grip
      const k3 = spec.kind === 'gondola' ? CABIN_SCALE : CHAIR_SCALE;
      m[o] = hz * k3;
      m[o + 1] = -roll * k3;
      m[o + 2] = -hx * k3;
      m[o + 4] = (hx * pitch + hz * roll) * k3;
      m[o + 5] = k3;
      m[o + 6] = (hz * pitch - hx * roll) * k3;
      m[o + 8] = hx * k3;
      m[o + 9] = -pitch * k3;
      m[o + 10] = hz * k3;
      m[o + 12] = x;
      m[o + 13] = y;
      m[o + 14] = z;
      m[o + 15] = 1;
      const gy = table[a + 7] + (table[b + 7] - table[a + 7]) * t;
      const high = (y - gy) / U - 0.3;
      this.shadows.place(
        run.shadow + i, table[a + 6] + (table[b + 6] - table[a + 6]) * t, gy, table[a + 8] + (table[b + 8] - table[a + 8]) * t,
        table[a + 9], table[a + 10], table[a + 11], hz, -hx, run.halfWidth * 1.15, 0.13 * U, clamp(0.85 - high * 0.13, 0.25, 0.8)
      );
    }
  }

  private updateCarpet(run: RunningLift, time: number): void {
    const { path } = run;
    const { spec, style, span, dx, dz } = path;
    for (let i = 0; i < run.count; i += 1) {
      const s = (time * style.speed + (i / run.count) * span) % span;
      const x = spec.base.x + dx * s;
      const z = spec.base.z + dz * s;
      const fade = smooth(0, 0.06, s) * smooth(span, span - 0.06, s);
      const q = this.snow;
      q.at(x, z);
      this.people.place(run.people + i, x, q.y + 0.01, z, q.nx, q.ny, q.nz, dx, dz, 0.62, 0, 0.1, 0.05, 0, fade);
      this.shadows.place(run.shadow + i, x + 0.012, q.y + 0.007, z - 0.012, q.nx, q.ny, q.nz, dx, dz, 0.12 * U, 0.08 * U, fade * 0.8);
    }
  }

  dispose(): void {
    for (const s of this.sets) s.dispose();
    this.rope.geometry.dispose();
    (this.rope.material as THREE.Material).dispose();
  }
}
