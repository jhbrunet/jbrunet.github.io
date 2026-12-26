/** Lays out the ski town and the three small villages from VILLAGES and ROADS: lanes, plots, squares, lamps, car parks. */
import type { HouseSpec } from './houses';
import { HOUSE, RESORT_ACCENT, clamp, lerp, makeRng, type ClearanceField, type MeshBuilder, type Rng } from './kit';
import { ROADS, VILLAGES, sampleTrail, type LiftSpec, type VillageSpec, type XZ } from './layout';
import type { TerrainBundle } from './terrain';

export interface Light {
  x: number;
  y: number;
  z: number;
  size: number;
  color: number;
  /** Radius of the pool of light on the snow (0 = none) */
  pool: number;
}
export interface Parked {
  x: number;
  z: number;
  yaw: number;
}
export interface TownSite {
  b: MeshBuilder;
  terrain: TerrainBundle;
  field: ClearanceField;
  lifts: readonly LiftSpec[];
  high: boolean;
  houses: HouseSpec[];
  lights: Light[];
  parked: Parked[];
}

/** Steepest ground anybody builds on, tan(25 degrees). */
export const BUILDABLE = 0.46;

interface Street {
  pts: XZ[];
  half: number;
  /** Ploughed road (its surface is part of the terrain) or a village lane */
  road: boolean;
}

/** What gives each place its own face. */
interface Character {
  walls: readonly number[];
  ground: readonly number[];
  /** Ridge height over the width of the house */
  pitch: [number, number];
  size: number;
  /** Share of larger buildings */
  inns: number;
  landmark: 'church' | 'chapel' | null;
}
const CHARACTERS: Record<string, Character> = {
  // Painted clapboard cabins under steep roofs
  U12: { walls: [0x9c3a2c, 0x35607f, 0xd9b13b, 0x4c6b4a, 0xe3ddd0, 0x7a4f30], ground: [0xe9e2d4, 0x9c3a2c, 0x35607f, 0xd9cdb8], pitch: [0.5, 0.62], size: 0.9, inns: 0.08, landmark: 'chapel' },
  // Sun-blackened larch on whitewashed ground floors
  U14: { walls: [0x4d3426, 0x5d3d27, 0x3f2a1e, 0x6a4a35], ground: [0xefe9de, 0xe8e0d2, 0x5d3d27], pitch: [0.32, 0.4], size: 1, inns: 0.14, landmark: 'chapel' },
  // Newer resort: big low-pitched stone and timber lodges
  U16: { walls: [0x8d6340, 0x7b7f84, 0x94765a, 0x5f646b], ground: [0x8e8a84, 0x77736d, 0xb5a893], pitch: [0.24, 0.32], size: 1.14, inns: 0.3, landmark: null },
  U18: { walls: [0x7a4f30, 0x5d3d27, 0x8d6340, 0x6a4a35, 0x4d3426, 0x94765a, 0xb9ab96], ground: [0xe8e0d2, 0xd9cdb8, 0xc7b9a2, 0xefe9de, 0xd8c6a4, 0x8d6340], pitch: [0.3, 0.46], size: 1, inns: 0.1, landmark: 'church' },
};

const dist = (a: XZ, b: XZ) => Math.hypot(a.x - b.x, a.z - b.z);

export function stampRoads(field: ClearanceField): void {
  for (const r of ROADS) for (const q of sampleTrail(r.points, 24)) field.stamp(q.x, q.z, r.width / 2);
}

class Settlement {
  private readonly rng: Rng;
  private readonly streets: Street[] = [];
  private readonly look: Character;
  private hub: XZ;

  constructor(private readonly s: TownSite, private readonly v: VillageSpec) {
    this.rng = makeRng(v.id.length * 997 + Math.round(v.houses * 31));
    this.look = CHARACTERS[v.resort] ?? CHARACTERS.U18;
    this.hub = this.findHub();
    this.takeRoads();
    this.square();
    this.growLanes();
    this.carPark();
    this.build();
    this.lamps();
  }

  private slope(x: number, z: number): number {
    const n = this.s.terrain.normalAt(x, z);
    return Math.hypot(n.x, n.z) / Math.max(0.05, n.y);
  }
  /** 0 in the middle of the settlement, 1 at its edge */
  private reach(x: number, z: number): number {
    return Math.hypot((x - this.v.x) / this.v.rx, (z - this.v.z) / this.v.rz);
  }

  /** The heart of the place: between the busiest base station and the road. */
  private findHub(): XZ {
    const { v } = this;
    let best: XZ = v;
    let least = Infinity;
    for (const l of this.s.lifts) {
      if (l.resort !== v.resort || l.closed) continue;
      const d = this.reach(l.base.x, l.base.z) - (l.kind === 'gondola' ? 1 : 0);
      if (d < least && dist(l.base, v) < v.rx * 1.3 + 1) {
        least = d;
        best = l.base;
      }
    }
    return { x: lerp(best.x, v.x, 0.25), z: lerp(best.z, v.z, 0.55) };
  }

  private takeRoads(): void {
    for (const r of ROADS) {
      let run: XZ[] = [];
      const close = () => {
        if (run.length > 3) this.streets.push({ pts: run, half: r.width / 2, road: true });
        run = [];
      };
      const pts = sampleTrail(r.points, 24);
      let last: XZ | null = null;
      for (const q of pts) {
        if (this.reach(q.x, q.z) > 1.2) {
          close();
          continue;
        }
        if (last && run.length > 0 && dist(last, q) < 0.05) continue;
        run.push(q);
        last = q;
      }
      close();
    }
  }

  /** Lanes branch off the roads and off each other, bend with the slope and stop where the ground or a piste says so. */
  private growLanes(): void {
    const { rng, v } = this;
    const queue = this.streets.map((st) => ({ st, depth: 0 }));
    const lanes = v.houses > 100 ? 64 : 5 + Math.round(v.houses / 6);
    let made = 0;
    while (queue.length > 0 && made < lanes) {
      const { st, depth } = queue.shift() as { st: Street; depth: number };
      let run = rng() * 0.5;
      for (let i = 1; i < st.pts.length - 1 && made < lanes; i += 1) {
        run -= dist(st.pts[i], st.pts[i - 1]);
        if (run > 0) continue;
        run = 0.5 + rng() * 0.55;
        const a = st.pts[i - 1];
        const c = st.pts[i + 1];
        for (const side of rng() < 0.5 ? [1, -1] : [-1, 1]) {
          if (rng() < 0.3) continue;
          const yaw = Math.atan2(c.x - a.x, c.z - a.z) + side * (Math.PI / 2 + (rng() - 0.5) * 0.7);
          const lane = this.lane(st.pts[i], yaw, st.half, 0.7 + rng() * (depth ? 0.9 : 1.7));
          if (!lane) continue;
          this.streets.push(lane);
          for (const q of lane.pts) this.s.field.stamp(q.x, q.z, lane.half);
          queue.push({ st: lane, depth: depth + 1 });
          made += 1;
        }
      }
    }
  }
  private lane(from: XZ, yaw: number, skip: number, length: number): Street | null {
    const { rng } = this;
    const step = 0.06;
    const pts: XZ[] = [from];
    let { x, z } = from;
    let turn = (rng() - 0.5) * 0.5;
    for (let d = step; d < length; d += step) {
      if (rng() < 0.12) turn = (rng() - 0.5) * 0.9;
      yaw += turn * step * 2.4;
      x += Math.sin(yaw) * step;
      z += Math.cos(yaw) * step;
      if (this.reach(x, z) > 1.12 || this.slope(x, z) > 0.42) break;
      if (d > skip + 0.09) {
        if (this.s.field.at(x, z) < 0.06) break;
        let close = false;
        if (d > 0.36) {
          for (const st of this.streets) {
            for (let k = 0; k < st.pts.length && !close; k += 2) close = Math.abs(st.pts[k].x - x) + Math.abs(st.pts[k].z - z) < 0.42 && dist(st.pts[k], from) > 0.2;
          }
        }
        if (close) break;
      }
      pts.push({ x, z });
    }
    return pts.length * step > 0.42 ? { pts, half: 0.03, road: false } : null;
  }

  private free(x: number, z: number, yaw: number, w: number, d: number): boolean {
    const { field, terrain } = this.s;
    if (field.at(x, z) < Math.min(w, d) * 0.5 || this.slope(x, z) > BUILDABLE) return false;
    const c = Math.cos(yaw);
    const n = Math.sin(yaw);
    let lo = Infinity;
    let hi = -Infinity;
    for (const [i, j] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
      const px = x + i * w * c + j * d * n;
      const pz = z - i * w * n + j * d * c;
      if (field.at(px, pz) < 0.008) return false;
      const h = terrain.heightAt(px, pz);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    return hi - lo < BUILDABLE * Math.hypot(w, d);
  }
  private occupy(x: number, z: number, yaw: number, w: number, d: number): void {
    const r = Math.min(w, d) / 2;
    const along = Math.max(0, Math.max(w, d) / 2 - r);
    const ux = d > w ? Math.sin(yaw) : Math.cos(yaw);
    const uz = d > w ? Math.cos(yaw) : -Math.sin(yaw);
    for (const t of [-1, 0, 1]) this.s.field.stamp(x + ux * along * t, z + uz * along * t, r);
  }
  private floorLevel(x: number, z: number, r: number): number {
    const h = this.s.terrain.heightAt;
    const around = [h(x - r, z), h(x + r, z), h(x, z - r), h(x, z + r)];
    return lerp(Math.min(...around), Math.max(...around), 0.6);
  }

  /** Houses line both sides of every street, larger and closer together toward the middle. */
  private build(): void {
    const { rng, v, look, hub } = this;
    const big = v.houses > 100;
    const target = Math.round(v.houses * (this.s.high ? 1 : big ? 0.375 : 0.6));
    const lots: { x: number; z: number; yaw: number; w: number; d: number; floors: number; inn: boolean; order: number }[] = [];
    for (const st of this.streets) {
      for (const side of [1, -1]) {
        let run = rng() * 0.12;
        for (let i = 1; i < st.pts.length; i += 1) {
          const a = st.pts[i - 1];
          const p = st.pts[i];
          const l = dist(a, p) || 1e-6;
          run -= l;
          if (run > 0) continue;
          const far = clamp(dist(p, hub) / (big ? 4.6 : Math.max(1, v.rx)), 0, 1.4);
          const inn = rng() < (big ? clamp(0.95 - far * 2.6, 0.03, 0.8) : look.inns);
          const size = look.size * (inn ? lerp(1.45, 2.1, rng()) : lerp(0.82, 1.2, rng()) * lerp(1.06, 0.92, clamp(far, 0, 1)));
          const w = lerp(0.115, 0.15, rng()) * size;
          const d = w * lerp(0.95, inn ? 1.75 : 1.45, rng());
          const floors = inn ? 3 + Math.round(rng() * (big ? 1.4 : 0.8)) : rng() < 0.72 ? 2 : 1;
          const nx = ((p.z - a.z) / l) * side;
          const nz = (-(p.x - a.x) / l) * side;
          const flank = rng() < 0.22;
          const deep = flank ? w : d;
          const back = st.half + 0.022 + deep / 2 + rng() * lerp(0.012, 0.075, clamp(far, 0, 1));
          const yaw = Math.atan2(-nx, -nz) + (rng() - 0.5) * lerp(0.08, 0.4, clamp(far, 0, 1)) + (flank ? Math.PI / 2 : 0);
          lots.push({ x: p.x + nx * back, z: p.z + nz * back, yaw, w, d, floors, inn, order: far * 0.8 + rng() * (this.s.high ? 0.7 : 0.95) });
          run = (flank ? d : w) + lerp(0.018, 0.16, clamp(far, 0, 1) * rng());
        }
      }
    }
    lots.sort((p, q) => p.order - q.order);
    let built = 0;
    for (const o of lots) {
      if (built >= target) break;
      if (!this.free(o.x, o.z, o.yaw, o.w, o.d)) continue;
      this.house(o.x, o.z, o.yaw, o.w, o.d, o.floors, o.inn);
      built += 1;
    }
    // Back plots, facing whatever street is nearest
    for (let i = 0; i < target * 30 && built < target; i += 1) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng());
      const x = v.x + Math.cos(a) * r * v.rx;
      const z = v.z + Math.sin(a) * r * v.rz;
      let near: XZ | null = null;
      let least = 0.75;
      for (const st of this.streets) {
        for (let k = 0; k < st.pts.length; k += 2) {
          const q = Math.hypot(st.pts[k].x - x, st.pts[k].z - z);
          if (q < least) {
            least = q;
            near = st.pts[k];
          }
        }
      }
      if (!near) continue;
      const w = lerp(0.11, 0.155, rng()) * look.size;
      const d = w * lerp(0.95, 1.4, rng());
      const yaw = Math.atan2(near.x - x, near.z - z) + (rng() - 0.5) * 0.5;
      if (!this.free(x, z, yaw, w * 1.15, d * 1.15)) continue;
      this.house(x, z, yaw, w, d, rng() < 0.7 ? 2 : 1, false);
      built += 1;
    }
  }
  private house(x: number, z: number, yaw: number, w: number, d: number, floors: number, inn: boolean): void {
    const { rng, look } = this;
    const pick = (list: readonly number[]) => list[Math.floor(rng() * list.length)];
    this.occupy(x, z, yaw, w, d);
    const wall = pick(look.walls);
    this.s.houses.push({
      x, z, yaw, width: w, depth: d, floors, floorHeight: 0.05 * lerp(0.94, 1.08, rng()), y: this.floorLevel(x, z, Math.min(w, d) * 0.45),
      rise: w * lerp(look.pitch[0], look.pitch[1], rng()), timber: wall, plaster: inn || rng() < 0.7 ? pick(look.ground) : wall, stone: inn ? Math.max(1, floors - 1 - Math.floor(rng() * 2)) : 1, cross: inn && d > w * 1.25,
    });
    if (rng() < 0.14) {
      const out = d / 2 + 0.03;
      const px = x + Math.sin(yaw) * out;
      const pz = z + Math.cos(yaw) * out;
      this.s.lights.push({ x: px, y: this.s.terrain.heightAt(px, pz) + 0.05, z: pz, size: 0.13, color: 0xffb25e, pool: 0.15 });
    }
  }

  /** Church and Christmas tree by the hub; a chapel in the small places. */
  private square(): void {
    const { rng, look, hub, v } = this;
    const { b, terrain, field, lights } = this.s;
    const find = (r0: number, r1: number, w: number, d: number): { x: number; z: number; yaw: number } | null => {
      for (let i = 0; i < 240; i += 1) {
        const a = rng() * Math.PI * 2;
        const r = lerp(r0, r1, i / 240);
        const x = hub.x + Math.cos(a) * r;
        const z = hub.z + Math.sin(a) * r;
        const yaw = Math.atan2(hub.x - x, hub.z - z) * 0.4;
        if (this.slope(x, z) < 0.3 && this.free(x, z, yaw, w * 1.3, d * 1.3)) return { x, z, yaw };
      }
      return null;
    };
    if (look.landmark) {
      const k = look.landmark === 'church' ? 1 : 0.55;
      const w = 0.17 * k;
      const d = 0.34 * k;
      const p = find(0.1, v.rx * 0.6, w, d + 0.1 * k);
      if (p) {
        const { x, z, yaw } = p;
        this.occupy(x, z, yaw, w * 1.2, (d + 0.12 * k) * 1.1);
        const y = this.floorLevel(x, z, d * 0.4);
        const n = Math.sin(yaw);
        const c = Math.cos(yaw);
        this.s.houses.push({
          x: x - n * 0.05 * k, z: z - c * 0.05 * k, y, yaw, width: w, depth: d, floors: 1, floorHeight: 0.13 * k, rise: w * 0.72, timber: 0xefe9de, plaster: 0xefe9de,
        });
        // Tower and spire at the entrance
        b.frame(x + n * (d / 2 - 0.01 * k), y, z + c * (d / 2 - 0.01 * k), yaw, k).tag().color(0xefe9de);
        b.box(0, 0.12, 0, 0.082, 0.42, 0.082);
        for (const [ax, az] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          b.color(0xfdf0cf).tag(0, 0.9);
          b.box(ax * 0.0415, 0.28, az * 0.0415, ax ? 0.003 : 0.036, 0.036, ax ? 0.036 : 0.003);
          b.color(0x2c3037).tag();
          b.box(ax * 0.0415, 0.22, az * 0.0415, ax ? 0.003 : 0.024, 0.05, ax ? 0.024 : 0.003);
        }
        b.color(0x2f4a44);
        b.tube(0, 0.33, 0, 0, 0.62, 0, 0.066, 0.002, 6);
        b.color(0xe2b84f);
        b.tube(0, 0.61, 0, 0, 0.66, 0, 0.003, 0.003, 3);
        b.box(0, 0.645, 0, 0.022, 0.004, 0.004);
        lights.push({ x, y: y + 0.27 * k, z, size: 0.24 * k, color: 0xffd9a0, pool: 0.3 * k });
      }
    }
    const t = find(0, 1.2, 0.09, 0.09);
    if (!t) return;
    field.stamp(t.x, t.z, v.houses > 100 ? 0.11 : 0.06);
    const y = terrain.heightAt(t.x, t.z);
    b.frame(t.x, y, t.z, 0, HOUSE * (v.houses > 100 ? 1.25 : 0.9)).tag().color(0x24553a);
    for (let i = 0; i < 4; i += 1) b.tube(0, 0.08 + i * 0.2, 0, 0, 0.42 + i * 0.2, 0, 0.27 - i * 0.055, 0.02, 6);
    for (let i = 0; i < 18; i += 1) {
      const h = i / 18;
      const r = 0.25 * (1 - h * 0.86);
      b.color([0xffd36b, 0xff6b5e, 0x7fd3ff][i % 3]).tag(0, 1.8);
      b.box(Math.cos(i * 2.4) * r, 0.16 + h * 0.74, Math.sin(i * 2.4) * r, 0.034, 0.034, 0.034);
    }
    b.tag();
    lights.push({ x: t.x, y: y + 0.12, z: t.z, size: 0.3, color: 0xffd08a, pool: 0.3 });
  }

  private lamp(x: number, z: number): void {
    const { b, terrain, lights } = this.s;
    const y = terrain.heightAt(x, z);
    b.frame(x, y, z, 0, 1).tag().color(0x2f3640);
    b.tube(0, -0.02, 0, 0, 0.082, 0, 0.0026, 0.002, 3);
    b.color(0xffe3b5).tag(0, 1.3);
    b.box(0, 0.086, 0, 0.011, 0.009, 0.011);
    b.tag();
    lights.push({ x, y: y + 0.086, z, size: 0.14, color: 0xffc98a, pool: 0.23 });
  }
  /** Street light: close together in the pedestrian streets, sparse on the edge of town and along the roads. */
  private lamps(): void {
    const { hub, v } = this;
    const big = v.houses > 100;
    const put: XZ[] = [];
    for (const st of this.streets) {
      let run = 0.2;
      let side = 1;
      for (let i = 1; i < st.pts.length; i += 1) {
        const a = st.pts[i - 1];
        const p = st.pts[i];
        const l = dist(a, p) || 1e-6;
        run -= l;
        if (run > 0) continue;
        const far = clamp(dist(p, hub) / (big ? 4 : 2), 0, 1.3);
        side = -side;
        const o = (st.half + 0.012) * side;
        const x = p.x + ((p.z - a.z) / l) * o;
        const z = p.z - ((p.x - a.x) / l) * o;
        if (this.slope(x, z) > BUILDABLE || put.some((q) => dist(q, { x, z }) < 0.3)) continue;
        // A lane nobody lives on stays dark
        if (!st.road && !this.s.houses.some((h) => dist(h, { x, z }) < 0.38)) continue;
        run = lerp(0.42, 1.25, far) * (this.s.high ? 1 : 1.7);
        put.push({ x, z });
        this.lamp(x, z);
      }
    }
  }

  /** Two rows of cars nose to nose, as close to the base station as the ground allows. */
  private carPark(): void {
    const { v, rng } = this;
    const { field, high } = this.s;
    const bases = this.s.lifts.filter((l) => l.resort === v.resort && this.reach(l.base.x, l.base.z) < 1.5 && !l.closed);
    for (const l of bases.length > 0 ? bases : [{ base: this.hub }]) {
      const n = (v.houses > 100 ? 11 : 7) - (high ? 0 : 3);
      const w = n * 0.052;
      const d = 0.21;
      let best: { x: number; z: number; yaw: number } | null = null;
      let least = Infinity;
      for (const st of this.streets) {
        if (!st.road) continue;
        for (let i = 1; i < st.pts.length; i += 1) {
          const a = st.pts[i - 1];
          const p = st.pts[i];
          const k = dist(a, p) || 1e-6;
          for (const side of [1, -1]) {
            const o = (st.half + 0.03 + d / 2) * side;
            const x = p.x + ((p.z - a.z) / k) * o;
            const z = p.z - ((p.x - a.x) / k) * o;
            const far = Math.hypot(x - l.base.x, z - l.base.z);
            if (far >= least || far > 2.6 || this.slope(x, z) > 0.2) continue;
            const yaw = Math.atan2(p.x - a.x, p.z - a.z) + Math.PI / 2;
            if (!this.free(x, z, yaw, w, d)) continue;
            least = far;
            best = { x, z, yaw };
          }
        }
      }
      if (!best) continue;
      const { x, z, yaw } = best;
      field.stamp(x, z, d / 2);
      this.occupy(x, z, yaw, w, d);
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      for (let i = 0; i < n * 2; i += 1) {
        if (rng() < 0.16) continue;
        const u = ((i % n) - (n - 1) / 2) * 0.052;
        const t = (i < n ? 1 : -1) * 0.052;
        this.s.parked.push({ x: x + u * c + t * s, z: z - u * s + t * c, yaw: yaw + (rng() < 0.5 ? Math.PI : 0) + (rng() - 0.5) * 0.06 });
      }
      this.lamp(x + (w / 2) * c, z - (w / 2) * s);
      this.sign(l.base, best);
    }
  }
  /** Flag in the resort's colour marks each car park. */
  private sign(_base: XZ, p: XZ): void {
    const { b, terrain } = this.s;
    b.frame(p.x, terrain.heightAt(p.x, p.z), p.z, 0.4, 1).tag().color(0x5a6470);
    b.tube(0, -0.02, 0, 0, 0.16, 0, 0.0025, 0.002, 3);
    b.color(RESORT_ACCENT[this.v.resort]);
    b.box(0.022, 0.142, 0, 0.044, 0.028, 0.002);
  }

  /** Trodden snow on the lanes that have no ploughed surface of their own. */
  paveLanes(): void {
    const { b, terrain } = this.s;
    b.frame(0, 0, 0).tag().color(0xbcc8d6);
    for (const st of this.streets) {
      if (st.road) continue;
      let l: [number, number, number] | null = null;
      let r: [number, number, number] | null = null;
      for (let i = 1; i < st.pts.length; i += 1) {
        const a = st.pts[Math.max(0, i - 1)];
        const p = st.pts[i];
        const k = dist(a, p) || 1e-6;
        const nx = ((p.z - a.z) / k) * 0.028;
        const nz = (-(p.x - a.x) / k) * 0.028;
        const at = (x: number, z: number): [number, number, number] => [x, terrain.heightAt(x, z) + 0.006, z];
        const l1 = at(p.x + nx, p.z + nz);
        const r1 = at(p.x - nx, p.z - nz);
        if (l && r) b.quad3([...l, ...l1, ...r1, ...r]);
        l = l1;
        r = r1;
      }
    }
  }
}

export function buildTowns(site: TownSite): void {
  for (const v of VILLAGES) new Settlement(site, v).paveLanes();
}
