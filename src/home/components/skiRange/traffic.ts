/** Life on the plowed roads: cars and shuttle buses in real time, parked rows, bridges and headlights. */
import * as THREE from 'three';
import type { ShadowDecals } from './effects';
import { MeshBuilder, clamp, lerp, litMaterial, makeRng, minPixels, smooth, type SharedUniforms } from './kit';
import { ROADS, VILLAGES, sampleTrail, type RoadSpec } from './layout';
import type { TerrainBundle } from './terrain';
import type { Parked } from './town';

const CAR = { length: 0.075, width: 0.036, height: 0.032 } as const;
const OPEN_ROAD = 0.14;
const IN_TOWN = 0.07;
/** Seconds between rows of a timetable: x y z | heading x z | climb */
const TICK = 0.25;
const TS = 6;
export const MAX_VEHICLES = 170;

interface RoadLine {
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  n: number;
  step: number;
}

/** Evenly spaced centre line; its height follows the ground except where a bridge carries it. */
function surveyRoad(spec: RoadSpec, terrain: TerrainBundle, b: MeshBuilder): RoadLine {
  const raw = sampleTrail(spec.points, 32);
  const cum = [0];
  for (let i = 1; i < raw.length; i += 1) cum.push(cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z));
  const length = cum[cum.length - 1];
  const n = Math.max(4, Math.round(length / 0.05));
  const line: RoadLine = { x: new Float32Array(n + 1), y: new Float32Array(n + 1), z: new Float32Array(n + 1), n, step: length / n };
  let j = 0;
  for (let i = 0; i <= n; i += 1) {
    const d = (i / n) * length;
    while (j < raw.length - 2 && cum[j + 1] < d) j += 1;
    const t = clamp((d - cum[j]) / (cum[j + 1] - cum[j] || 1), 0, 1);
    line.x[i] = lerp(raw[j].x, raw[j + 1].x, t);
    line.z[i] = lerp(raw[j].z, raw[j + 1].z, t);
    line.y[i] = terrain.heightAt(line.x[i], line.z[i]);
  }
  // A dip deeper than a car between two shoulders is a stream or a gully
  const reach = 9;
  const dip = new Uint8Array(n + 1);
  for (let i = reach; i <= n - reach; i += 1) if ((line.y[i - reach] + line.y[i + reach]) / 2 - line.y[i] > 0.05) dip[i] = 1;
  for (let i = 1; i <= n; i += 1) {
    if (!dip[i]) continue;
    let e = i;
    while (e < n && dip[e + 1]) e += 1;
    const from = Math.max(0, i - 5);
    const to = Math.min(n, e + 5);
    if (to - from < 44) bridge(b, line, from, to, spec.width, terrain);
    i = e + 5;
  }
  return line;
}

function bridge(b: MeshBuilder, r: RoadLine, from: number, to: number, width: number, terrain: TerrainBundle): void {
  const y0 = r.y[from];
  const y1 = r.y[to];
  const half = width / 2 + 0.012;
  b.frame(0, 0, 0).tag();
  let last: number[] | null = null;
  for (let i = from; i <= to; i += 1) {
    const t = (i - from) / (to - from);
    r.y[i] = Math.max(r.y[i], lerp(y0, y1, t) + 0.012 * Math.sin(t * Math.PI)) + 0.004;
    const a = Math.max(0, i - 1);
    const c = Math.min(r.n, i + 1);
    const l = Math.hypot(r.x[c] - r.x[a], r.z[c] - r.z[a]) || 1;
    const nx = ((r.z[c] - r.z[a]) / l) * half;
    const nz = (-(r.x[c] - r.x[a]) / l) * half;
    const p = [r.x[i] + nx, r.y[i], r.z[i] + nz, r.x[i] - nx, r.y[i], r.z[i] - nz];
    if (last) {
      const q = last;
      b.color(0x7d838c);
      b.quad3([q[0], q[1], q[2], p[0], p[1], p[2], p[3], p[4], p[5], q[3], q[4], q[5]]);
      // Stone cheeks with a parapet, both faces
      for (const o of [0, 3]) {
        const wall = (down: number, up: number, colour: number) => {
          b.color(colour);
          const f = [q[o], q[o + 1] - down, q[o + 2], p[o], p[o + 1] - down, p[o + 2], p[o], p[o + 1] + up, p[o + 2], q[o], q[o + 1] + up, q[o + 2]];
          b.quad3(f);
          b.quad3([f[3], f[4], f[5], f[0], f[1], f[2], f[9], f[10], f[11], f[6], f[7], f[8]]);
        };
        wall(0.03, 0.016, 0x6b6660);
      }
      if (i % 5 === 0) {
        b.color(0x5d5953);
        for (const o of [0, 3]) {
          const g = terrain.heightAt(p[o], p[o + 2]);
          b.tube(p[o], g - 0.03, p[o + 2], p[o], p[o + 1], p[o + 2], 0.014, 0.012, 5);
        }
      }
    }
    last = p;
  }
}

/** Car body in unit size; aTag.x: 1 paint, 2 cabin (stretched on buses), 3 head lamp, 4 tail lamp. */
function vehicleGeometry(): THREE.BufferGeometry {
  const b = new MeshBuilder().frame(0, 0, 0).color(0xffffff);
  b.tag(1);
  b.box(0, 0.36, 0, 1, 0.42, 1, 0.95);
  b.tag(2).color(0x1a2430);
  b.box(0, 0.76, -0.06, 0.88, 0.4, 0.56, 0.8);
  b.tag(5).color(0xeef3f8);
  b.box(0, 0.985, -0.06, 0.7, 0.05, 0.44);
  b.tag().color(0x14171c);
  b.box(0, 0.13, 0.3, 1.02, 0.26, 0.2);
  b.box(0, 0.13, -0.3, 1.02, 0.26, 0.2);
  for (const s of [-1, 1]) {
    b.tag(3, 1.6).color(0xfff1cf);
    b.box(s * 0.33, 0.42, 0.492, 0.24, 0.15, 0.03);
    b.tag(4, 1.1).color(0xc81e1e);
    b.box(s * 0.36, 0.44, -0.492, 0.2, 0.12, 0.03);
  }
  return b.build();
}

interface Timetable {
  rows: Float32Array;
  n: number;
}

const PAINT = [0xd8dde3, 0x23272f, 0x8f979f, 0xb3261e, 0x1f4e8c, 0xe9ecef, 0x3d5a45, 0x5b6470, 0xc98a1b] as const;

export class Traffic {
  readonly mesh: THREE.InstancedMesh;
  private readonly tables: Timetable[] = [];
  private readonly movers: { table: number; offset: number; size: number; shadow: number; beam: number; index: number }[] = [];
  private readonly m: Float32Array;
  private time = 0;

  constructor(
    shared: SharedUniforms, terrain: TerrainBundle, statics: MeshBuilder, parked: readonly Parked[],
    private readonly shadows: ShadowDecals, high: boolean
  ) {
    const rng = makeRng(808);
    const lines = ROADS.map((r) => ({ spec: r, line: surveyRoad(r, terrain, statics) }));
    const lengths = lines.map((r) => r.line.n * r.line.step);
    const main = lengths.indexOf(Math.max(...lengths));
    const plan: { table: number; offset: number; bus: boolean }[] = [];
    lines.forEach(({ spec, line }, i) => {
      if (i !== main && (lengths[i] < 1.4 || i % 2)) return;
      const table = this.tables.push(this.timetable(line, spec.width, i === main)) - 1;
      // Equal gaps in time: nobody ever catches up with the car ahead
      const buses = i === main ? 2 * Math.max(1, VILLAGES.length - 1) : 0;
      const n = i === main ? (high ? 34 : 14) : 1;
      for (let k = 0; k < n; k += 1) {
        plan.push({ table, offset: (k + rng() * 0.6) / n, bus: buses > 0 && k % Math.floor(n / buses) === 0 && k / Math.floor(n / buses) < buses });
      }
    });
    const cars = parked.slice(0, MAX_VEHICLES - plan.length);
    const count = plan.length + cars.length;
    const geo = vehicleGeometry();
    const bus = new Float32Array(count);
    geo.setAttribute('aBus', new THREE.InstancedBufferAttribute(bus, 1));
    this.mesh = new THREE.InstancedMesh(
      geo,
      litMaterial(shared, {
        key: 'vehicle',
        dusk: 0.8,
        vertexPars: 'attribute float aBus;',
        // Only the paint takes the colour of the car; parked cars (aBus < 0) are switched off
        vertexColor: `
          if (aTag.x < 0.5 || aTag.x > 1.5) vColor.rgb = color;
          vGlow = vec4(color, aBus < -0.5 ? 0.0 : aTag.y);
          if (aTag.x > 1.5 && aTag.x < 2.5 && aBus > 0.5) vGlow = vec4(1.0, 0.75, 0.45, 0.4);`,
        vertexPosition: `
          if (aBus > 0.5 && ((aTag.x > 1.5 && aTag.x < 2.5) || aTag.x > 4.5)) transformed.z = (transformed.z + 0.06) * 1.68;
          ${minPixels(CAR.length, 3)}`,
      }),
      count
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.m = this.mesh.instanceMatrix.array as Float32Array;
    const c = new THREE.Color();
    plan.forEach((p, i) => {
      bus[i] = p.bus ? 1 : 0;
      this.mesh.setColorAt(i, c.set(p.bus ? 0xd9531e : PAINT[Math.floor(rng() * PAINT.length)]));
      this.movers.push({ ...p, size: p.bus ? 2 : lerp(0.92, 1.12, rng()), index: i, shadow: shadows.add(), beam: shadows.add() });
    });
    cars.forEach((p, k) => {
      const i = plan.length + k;
      bus[i] = -1;
      this.mesh.setColorAt(i, c.set(PAINT[Math.floor(rng() * PAINT.length)]));
      const n = terrain.normalAt(p.x, p.z);
      const y = terrain.heightAt(p.x, p.z);
      const hx = Math.sin(p.yaw);
      const hz = Math.cos(p.yaw);
      this.place(i, p.x, y + 0.002, p.z, hx, hz, -(hx * n.x + hz * n.z) / n.y, lerp(0.92, 1.12, rng()), false);
      shadows.place(shadows.add(), p.x, y, p.z, n.x, n.y, n.z, hx, hz, CAR.length * 0.62, CAR.width * 0.85, 0.8);
    });
    this.update(0);
  }

  /** One lap: out on the right-hand side, round, and back on the other side, as a table uniform in time. */
  private timetable(r: RoadLine, width: number, through: boolean): Timetable {
    const lane = width * 0.24;
    const trim = through ? 1 : 4;
    const px: number[] = [];
    const add = (i: number, side: number, turn: number) => {
      const a = Math.max(0, i - 2);
      const c = Math.min(r.n, i + 2);
      const l = Math.hypot(r.x[c] - r.x[a], r.z[c] - r.z[a]) || 1;
      const ux = (r.x[c] - r.x[a]) / l;
      const uz = (r.z[c] - r.z[a]) / l;
      // Right of the direction of travel
      px.push(r.x[i] - uz * lane * side + ux * turn, r.y[i], r.z[i] + ux * lane * side + uz * turn);
    };
    for (let i = trim; i <= r.n - trim; i += 1) add(i, 1, 0);
    for (let k = 1; k < 8; k += 1) add(r.n - trim, Math.cos((k / 8) * Math.PI), Math.sin((k / 8) * Math.PI) * lane);
    for (let i = r.n - trim; i >= trim; i -= 1) add(i, -1, 0);
    for (let k = 1; k <= 8; k += 1) add(trim, -Math.cos((k / 8) * Math.PI), -Math.sin((k / 8) * Math.PI) * lane);

    const count = px.length / 3;
    const when = [0];
    for (let i = 1; i < count; i += 1) {
      const x = px[i * 3];
      const z = px[i * 3 + 2];
      let speed = through ? OPEN_ROAD : IN_TOWN * 0.8;
      for (const v of VILLAGES) {
        const d = Math.hypot((x - v.x) / (v.rx + 0.4), (z - v.z) / (v.rz + 0.6));
        speed = Math.min(speed, lerp(IN_TOWN, OPEN_ROAD, smooth(0.85, 1.3, d)));
      }
      // Brake for bends
      const o = Math.max(1, i - 3) * 3;
      const e = Math.min(count - 1, i + 3) * 3;
      const ax = px[i * 3] - px[o];
      const az = px[i * 3 + 2] - px[o + 2];
      const bx = px[e] - px[i * 3];
      const bz = px[e + 2] - px[i * 3 + 2];
      const bend = 1 - (ax * bx + az * bz) / ((Math.hypot(ax, az) || 1) * (Math.hypot(bx, bz) || 1));
      speed *= clamp(1 - bend * 1.6, 0.25, 1);
      when.push(when[i - 1] + Math.hypot(x - px[i * 3 - 3], z - px[i * 3 - 1]) / speed);
    }
    const lap = when[count - 1];
    const n = Math.max(8, Math.round(lap / TICK));
    const rows = new Float32Array((n + 1) * TS);
    let j = 0;
    for (let i = 0; i <= n; i += 1) {
      const t = (i / n) * lap;
      while (j < count - 2 && when[j + 1] < t) j += 1;
      const f = clamp((t - when[j]) / (when[j + 1] - when[j] || 1), 0, 1);
      for (let k = 0; k < 3; k += 1) rows[i * TS + k] = lerp(px[j * 3 + k], px[j * 3 + 3 + k], f);
    }
    for (let i = 0; i <= n; i += 1) {
      const a = ((i - 1 + n) % n) * TS;
      const c = ((i + 1) % n) * TS;
      const dx = rows[c] - rows[a];
      const dz = rows[c + 2] - rows[a + 2];
      const l = Math.hypot(dx, dz) || 1e-5;
      rows[i * TS + 3] = dx / l;
      rows[i * TS + 4] = dz / l;
      rows[i * TS + 5] = clamp((rows[c + 1] - rows[a + 1]) / l, -0.6, 0.6);
    }
    return { rows, n };
  }

  private place(i: number, x: number, y: number, z: number, hx: number, hz: number, climb: number, size: number, bus: boolean): void {
    const m = this.m;
    const o = i * 16;
    const l = CAR.length * size;
    const w = CAR.width * (bus ? 1.3 : size);
    const h = CAR.height * (bus ? 1.75 : size);
    const k = 1 / Math.sqrt(1 + climb * climb);
    m[o] = hz * w;
    m[o + 1] = 0;
    m[o + 2] = -hx * w;
    m[o + 4] = -hx * climb * k * h;
    m[o + 5] = k * h;
    m[o + 6] = -hz * climb * k * h;
    m[o + 8] = hx * k * l;
    m[o + 9] = climb * k * l;
    m[o + 10] = hz * k * l;
    m[o + 12] = x;
    m[o + 13] = y;
    m[o + 14] = z;
    m[o + 15] = 1;
  }

  update(dt: number): void {
    this.time += dt;
    for (let i = 0; i < this.movers.length; i += 1) {
      const v = this.movers[i];
      const { rows, n } = this.tables[v.table];
      const f = (this.time / TICK + v.offset * n) % n;
      const k = f | 0;
      const t = f - k;
      const a = k * TS;
      const b = a + TS;
      const x = rows[a] + (rows[b] - rows[a]) * t;
      const y = rows[a + 1] + (rows[b + 1] - rows[a + 1]) * t;
      const z = rows[a + 2] + (rows[b + 2] - rows[a + 2]) * t;
      let hx = rows[a + 3] + (rows[b + 3] - rows[a + 3]) * t;
      let hz = rows[a + 4] + (rows[b + 4] - rows[a + 4]) * t;
      const l = 1 / Math.sqrt(hx * hx + hz * hz + 1e-9);
      hx *= l;
      hz *= l;
      const climb = rows[a + 5] + (rows[b + 5] - rows[a + 5]) * t;
      const bus = v.size === 2;
      this.place(v.index, x, y + 0.002, z, hx, hz, climb, v.size, bus);
      const ny = 1 / Math.sqrt(1 + climb * climb);
      const nx = -hx * climb * ny;
      const nz = -hz * climb * ny;
      this.shadows.place(v.shadow, x, y, z, nx, ny, nz, hx, hz, CAR.length * v.size * 0.6, CAR.width * 0.95, 0.8);
      const ahead = CAR.length * v.size * 0.5 + 0.085;
      this.shadows.place(v.beam, x + hx * ahead, y + climb * ahead + 0.002, z + hz * ahead, nx, ny, nz, hx, hz, 0.1, 0.042, -0.62);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
