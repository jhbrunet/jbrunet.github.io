/** Lodges, the U18 village, mid-stations, patrol huts, night-skiing lamps and the race-hill furniture. */
import { ClearanceField, HOUSE, K, MeshBuilder, U, clamp, lerp, makeRng, type Rng } from './kit';
import { RACE_FINISH } from './skiers';
import { OBJECT_SIZE, SEASON_SITES, TRAILS, sampleTrail, type LiftSpec } from './layout';
import type { HouseSpec } from './houses';
import type { TerrainBundle } from './terrain';
import { BUILDABLE, buildTowns, stampRoads, type Light, type Parked } from './town';

const SNOW = 0xf5f9fd;
const TIMBER = [0x7a4f30, 0x5d3d27, 0x8d6340, 0x6a4a35, 0x4d3426] as const;
const PLASTER = [0xe8e0d2, 0xd9cdb8, 0xc7b9a2, 0xefe9de] as const;

/** For spacings tuned around a chalet with a 0.24 ridge. */
const B = OBJECT_SIZE.chalet / 0.24;

/** Local dimensions below are design units; HOUSE shrinks them to the blueprint's chalet size. */
interface House {
  w: number;
  d: number;
  floors: number;
  floorH: number;
  timber: number;
  plaster: number;
}

export class Buildings {
  readonly lights: Light[] = [];
  readonly houses: HouseSpec[] = [];
  readonly parked: Parked[] = [];
  private readonly rng: Rng = makeRng(1936);

  constructor(
    private readonly b: MeshBuilder,
    private readonly terrain: TerrainBundle,
    private readonly field: ClearanceField,
    private readonly lifts: readonly LiftSpec[],
    high: boolean
  ) {
    stampRoads(field);
    buildTowns({ b, terrain, field, lifts, high, houses: this.houses, lights: this.lights, parked: this.parked });
    this.bases();
    this.mountainHuts();
    this.nightLamps();
    this.raceHill('u16-race');
    this.raceHill('u18-race');
  }

  // --- Site finding ------------------------------------------------------------------------

  /** Flattest free spot in a ring; marks it as taken. */
  private spot(cx: number, cz: number, r0: number, r1: number, foot: number, tries = 90, maxY = Infinity): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let score = Infinity;
    for (let i = 0; i < tries; i += 1) {
      const a = this.rng() * Math.PI * 2;
      const r = lerp(r0, r1, Math.sqrt(this.rng()));
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (this.field.at(x, z) < Math.min(foot + 0.05, ClearanceField.REACH - 0.02)) continue;
      if (maxY < Infinity && this.terrain.heightAt(x, z) > maxY) continue;
      const relief = this.relief(x, z, foot);
      if (relief > BUILDABLE * foot * 2 || this.steep(x, z)) continue;
      const s = relief * 2.2 + r * 0.12;
      if (s < score) {
        score = s;
        best = { x, z };
      }
    }
    if (best) this.field.stamp(best.x, best.z, foot);
    return best;
  }
  private steep(x: number, z: number): boolean {
    return this.terrain.normalAt(x, z).y < 1 / Math.hypot(1, BUILDABLE);
  }
  private relief(x: number, z: number, foot: number): number {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const h = this.terrain.heightAt(x + Math.cos(a) * foot, z + Math.sin(a) * foot);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    return hi - lo;
  }
  /** Floor level: cut a little into the hill, like the real thing, instead of standing on a plinth. */
  private floor(x: number, z: number, foot: number): number {
    let hi = this.terrain.heightAt(x, z);
    let lo = hi;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const h = this.terrain.heightAt(x + Math.cos(a) * foot * 0.75, z + Math.sin(a) * foot * 0.75);
      hi = Math.max(hi, h);
      lo = Math.min(lo, h);
    }
    return lerp(lo, hi, 0.62);
  }

  // --- Parts -------------------------------------------------------------------------------

  /** Overhanging gable roof with a thick snow quilt. Ridge along local z. */
  private roof(w: number, d: number, eave: number, rise: number, over = 0.075, timber: number = TIMBER[1]): void {
    const b = this.b;
    const hw = w / 2 + over;
    const hd = d / 2 + over;
    const drop = (rise * over) / (w / 2);
    const y0 = eave - drop;
    const y1 = eave + rise;
    const slab = (lift: number, thick: number, inset: number) => {
      const a = hw - inset;
      const e = hd - inset;
      const lo = y0 + lift + (drop / over) * inset * 0.6;
      const hi = y1 + lift;
      for (const s of [1, -1]) {
        const q = (p: number[]) =>
          b.quad3(s > 0 ? p : [p[3], p[4], p[5], p[0], p[1], p[2], p[9], p[10], p[11], p[6], p[7], p[8]]);
        q([s * a, lo + thick, e, s * a, lo + thick, -e, 0, hi + thick, -e, 0, hi + thick, e]);
        q([s * a, lo, -e, s * a, lo, e, 0, hi, e, 0, hi, -e]);
        q([s * a, lo, e, s * a, lo, -e, s * a, lo + thick, -e, s * a, lo + thick, e]);
        // Gable edges
        const g = (z: number, flip: boolean) => {
          const f = [0, hi, z, s * a, lo, z, s * a, lo + thick, z, 0, hi + thick, z];
          const front = s > 0 !== flip;
          b.quad3(front ? f : [f[3], f[4], f[5], f[0], f[1], f[2], f[9], f[10], f[11], f[6], f[7], f[8]]);
        };
        g(e, false);
        g(-e, true);
      }
    };
    b.tag().color(timber, 0.8);
    slab(0, 0.026, 0);
    b.color(SNOW);
    slab(0.026, 0.06, 0.018);
  }

  /** One pane, facing out of the wall: axis x or z, sign of the outward direction. */
  private window(x: number, y: number, z: number, w: number, h: number, side: boolean, lit = 0.62): void {
    const b = this.b;
    b.color(0x46586b).tag(0, this.rng() < lit ? 0.35 + this.rng() * 0.45 : 0.02, 0, 3);
    const o = 0.006;
    if (side) {
      const s = Math.sign(x);
      const px = x + s * o;
      const a = z + (s * w) / 2;
      const c = z - (s * w) / 2;
      b.quad3([px, y - h / 2, a, px, y - h / 2, c, px, y + h / 2, c, px, y + h / 2, a]);
    } else {
      const s = Math.sign(z);
      const pz = z + s * o;
      const a = x - (s * w) / 2;
      const c = x + (s * w) / 2;
      b.quad3([a, y - h / 2, pz, c, y - h / 2, pz, c, y + h / 2, pz, a, y + h / 2, pz]);
    }
    b.tag();
  }

  private house(x: number, z: number, yaw: number, o: House): void {
    const y = this.floor(x, z, (Math.hypot(o.w, o.d) / 2) * HOUSE);
    this.houses.push({
      x, y, z, yaw, width: o.w * HOUSE, depth: o.d * HOUSE, floors: o.floors, floorHeight: o.floorH * HOUSE, rise: o.w * 0.36 * HOUSE, timber: o.timber, plaster: o.plaster,
    });
    if (this.rng() < 0.6) {
      const out = (o.d / 2 + 0.12) * HOUSE;
      this.lights.push({
        x: x + Math.sin(yaw) * out, y: y + o.floorH * 0.75 * HOUSE, z: z + Math.cos(yaw) * out, size: 0.2 * B, color: 0xffb25e, pool: 0.26 * B,
      });
    }
  }

  private chalet(x: number, z: number, yaw: number, scale = 1): void {
    const r = this.rng;
    this.house(x, z, yaw, {
      w: lerp(0.48, 0.74, r()) * scale, d: lerp(0.55, 0.95, r()) * scale, floors: r() < 0.66 ? 2 : 1, floorH: 0.215 * scale,
      timber: TIMBER[Math.floor(r() * TIMBER.length)], plaster: r() < 0.5 ? PLASTER[Math.floor(r() * PLASTER.length)] : TIMBER[2],
    });
  }

  /** Day lodge: long hall with a glazed gable, a sun deck and ski racks. */
  private lodge(x: number, z: number, yaw: number, size: number, banner: number): void {
    const b = this.b;
    this.house(x, z, yaw, { w: 0.86 * size, d: 1.35 * size, floors: 2, floorH: 0.24 * size, timber: TIMBER[0], plaster: PLASTER[1] });
    const y = this.floor(x, z, 0.8 * size * HOUSE);
    b.frame(x, y, z, yaw, HOUSE);
    const d = 0.675 * size;
    b.color(0x9a7450).tag();
    b.box(0, 0.02, d + 0.3 * size, 1.1 * size, 0.045, 0.52 * size);
    b.color(0x6d5643);
    b.box(0, -0.18, d + 0.28 * size, 1.02 * size, 0.38, 0.44 * size);
    b.color(banner).tag(0, 0.2);
    b.box(0, 0.51 * size, d + 0.012, 0.42 * size, 0.06 * size, 0.02);
    b.tag();
    for (let i = 0; i < 3; i += 1) {
      const px = (i - 1) * 0.32 * size;
      const pz = d + 0.32 * size;
      b.color(0x5d3d27);
      b.box(px, 0.09, pz, 0.12, 0.016, 0.1);
      b.box(px, 0.065, pz, 0.02, 0.05, 0.02);
      b.color(i % 2 ? 0xf2a81d : banner);
      b.tube(px, 0.06, pz, px, 0.29, pz, 0.006, 0.006, 4);
      b.tube(px, 0.25, pz, px, 0.31, pz, 0.12, 0.008, 8);
    }
    // Skis standing in the rack
    b.color(0x5a6470);
    b.box(-0.66 * size, 0.1, d * 0.3, 0.02, 0.02, 0.6 * size);
    for (let i = 0; i < 11; i += 1) {
      b.color([0xd92b2b, 0x1d63d1, 0xf2a81d, 0xe9ecef, 0x18a071][i % 5]);
      b.box(-0.64 * size, 0.13, d * 0.3 + (i - 5) * 0.05 * size, 0.012, 0.3, 0.018);
    }
  }

  // --- Places ------------------------------------------------------------------------------

  private bases(): void {
    const accents = [0xd8352a, 0x1f6fc2, 0xe08a1e];
    for (let k = 0; k < 3; k += 1) {
      const lift = this.lifts.find((l) => l.id === `u1${2 + k * 2}-main`);
      const c = lift ? lift.base : SEASON_SITES[k * 2];
      const size = 1 + k * 0.12;
      const p = this.spot(c.x, c.z, 0.3, 1.3, 0.8 * size * HOUSE, 400);
      if (p) this.lodge(p.x, p.z, this.face(p.x, p.z, c.x, c.z, 0.3), size, accents[k]);
      const hub = p ?? c;
      // A handful of chalets that wandered off from the lodge
      for (let i = 0; i < 4 + k; i += 1) {
        const q = this.spot(lerp(hub.x, c.x, 0.4), lerp(hub.z, c.z, 0.4), 0.25, 0.9 + i * 0.16, 0.45 * HOUSE, 160);
        if (q) this.chalet(q.x, q.z, this.face(q.x, q.z, c.x, c.z, 0.8), lerp(0.85, 1.1, this.rng()));
      }
    }
  }
  /** Yaw that turns the front (+z) toward a point, with some human irregularity. */
  private face(x: number, z: number, tx: number, tz: number, jitter: number): number {
    return Math.atan2(tx - x, tz - z) + (this.rng() - 0.5) * jitter * 2;
  }

  private mountainHuts(): void {
    // Mid-station restaurants beside the U18 transfer and the U14 / U16 plateaus
    const mid = this.lifts.find((l) => l.id === 'u18-summit');
    if (mid) {
      const p = this.spot(mid.base.x, mid.base.z, 0.3, 1.4, 0.74 * HOUSE, 400);
      if (p) this.lodge(p.x, p.z, this.face(p.x, p.z, p.x, p.z + 5, 0.3), 0.95, 0xc92a2a);
    }
    // Ski patrol at each summit
    for (const [i, id] of [[1, 'u12-main'], [3, 'u14-main'], [5, 'u16-main'], [7, 'u18-summit']] as const) {
      const site = SEASON_SITES[i];
      const top = this.lifts.find((l) => l.id === id)?.top ?? site;
      const p = this.spot(top.x, top.z, 0.2, 1.1, 0.24 * HOUSE, 400, this.terrain.heightAt(top.x, top.z) + 0.02);
      if (p) this.patrolHut(p.x, p.z, this.face(p.x, p.z, p.x - 0.4, p.z + 3, 0.4));
    }
  }
  private patrolHut(x: number, z: number, yaw: number): void {
    const b = this.b;
    const y = this.floor(x, z, 0.24 * HOUSE);
    b.frame(x, y, z, yaw, HOUSE);
    b.color(0x77706a).tag();
    b.box(0, -0.2, 0, 0.42, 0.48, 0.34);
    b.color(0x9c3a2c);
    b.box(0, 0.13, 0, 0.4, 0.22, 0.32);
    for (const s of [1, -1]) {
      const zz = s * 0.16;
      b.tri3(s > 0 ? [-0.2, 0.24, zz, 0.2, 0.24, zz, 0, 0.36, zz] : [0.2, 0.24, zz, -0.2, 0.24, zz, 0, 0.36, zz]);
    }
    this.window(-0.09, 0.15, 0.16, 0.08, 0.08, false, 1);
    b.color(0x3b2a20);
    b.box(0.09, 0.11, 0.162, 0.08, 0.17, 0.014);
    this.roof(0.4, 0.32, 0.24, 0.12, 0.05);
    b.color(0xf4f8fc);
    b.box(0.206, 0.15, 0, 0.012, 0.11, 0.11);
    b.color(0xd92b2b);
    b.box(0.214, 0.15, 0, 0.008, 0.08, 0.026);
    b.box(0.214, 0.15, 0, 0.008, 0.026, 0.08);
    b.color(0x5a6470);
    b.tube(-0.26, -0.1, 0, -0.26, 0.72, 0, 0.009, 0.007, 5);
    b.color(0xd92b2b);
    b.quad3([-0.26, 0.58, 0, -0.06, 0.56, 0.03, -0.06, 0.68, 0.03, -0.26, 0.7, 0]);
    b.quad3([-0.06, 0.56, 0.03, -0.26, 0.58, 0, -0.26, 0.7, 0, -0.06, 0.68, 0.03]);
    this.lights.push({ x, y: y + 0.2 * HOUSE, z, size: 0.18 * B, color: 0xffb25e, pool: 0.2 * B });
  }

  private nightLamps(): void {
    const b = this.b;
    const lamps: { x: number; z: number }[] = [];
    for (const t of TRAILS) {
      if ((t.resort !== 'U12' && t.resort !== 'U14') || t.grade === 'black') continue;
      const pts = sampleTrail(t.points, 30);
      let run = 0.4;
      let side = 1;
      for (let i = 1; i < pts.length - 6; i += 1) {
        const dx = pts[i].x - pts[i - 1].x;
        const dz = pts[i].z - pts[i - 1].z;
        const l = Math.hypot(dx, dz);
        run += l;
        if (run < 0.9 || l === 0) continue;
        let px = 0;
        let pz = 0;
        let ok = false;
        for (let k = 0; k < 2 && !ok; k += 1) {
          side = -side;
          const o = (t.width / 2 + 0.045) * side;
          px = pts[i].x + (dz / l) * o;
          pz = pts[i].z - (dx / l) * o;
          ok = this.field.at(px, pz) > 0.02 && !this.steep(px, pz) && !lamps.some((q) => Math.hypot(q.x - px, q.z - pz) < 0.55);
        }
        // Not in the middle of a lift terrace
        if (!ok || this.lifts.some((q) => Math.hypot(q.base.x - px, q.base.z - pz) < 0.3 || Math.hypot(q.top.x - px, q.top.z - pz) < 0.3)) continue;
        run = 0;
        lamps.push({ x: px, z: pz });
        this.field.stamp(px, pz, 0.01);
        const y = this.terrain.heightAt(px, pz);
        const yaw = Math.atan2(pts[i].x - px, pts[i].z - pz);
        b.frame(px, y, pz, yaw, U).tag().color(0x59636f);
        b.tube(0, -0.15, 0, 0, 0.8, 0, 0.016, 0.012, 4);
        b.tube(0, 0.79, 0, 0, 0.82, 0.13, 0.01, 0.008, 4);
        b.color(0x2f3640);
        b.box(0, 0.815, 0.15, 0.06, 0.026, 0.09);
        b.color(0xffe3b5).tag(0, 1.6);
        b.box(0, 0.798, 0.15, 0.046, 0.012, 0.074);
        b.tag();
        this.lights.push({
          x: px + Math.sin(yaw) * 0.16 * U, y: y + 0.79 * U, z: pz + Math.cos(yaw) * 0.16 * U, size: 0.22 * B, color: 0xffd9a0, pool: 0.42 * B,
        });
      }
    }
  }

  /** Start hut, safety netting and finish banner. */
  private raceHill(id: string): void {
    const t = TRAILS.find((q) => q.id === id);
    if (!t) return;
    const b = this.b;
    const pts = sampleTrail(t.points, 40);
    // The course ends short of the lift so there is a proper finish area
    let finish = pts.length - 1;
    for (let l = 0; finish > 1 && l < RACE_FINISH; finish -= 1) {
      l += Math.hypot(pts[finish].x - pts[finish - 1].x, pts[finish].z - pts[finish - 1].z);
    }
    const h = (x: number, z: number) => this.terrain.heightAt(x, z);
    b.frame(0, 0, 0);
    for (const side of [-1, 1]) {
      let last: [number, number, number] | null = null;
      for (let i = 8; i < finish; i += 3) {
        const dx = pts[i + 1].x - pts[i - 1].x;
        const dz = pts[i + 1].z - pts[i - 1].z;
        const l = Math.hypot(dx, dz) || 1;
        const o = (t.width / 2 + 0.01) * side;
        const x = pts[i].x + (dz / l) * o;
        const z = pts[i].z - (dx / l) * o;
        // Leave gaps where other pistes join
        const mine = this.field.at(x, z);
        if (mine < -0.04) {
          last = null;
          continue;
        }
        const p: [number, number, number] = [x, h(x, z), z];
        b.color(0xf2c21d).tag();
        b.tube(x, p[1] - 0.02, z, x, p[1] + 0.056 * K, z, 0.002 * K, 0.002 * K, 3);
        if (last) {
          b.color(0xe8432c);
          for (const [a, c] of [[0.008 * K, 0.016 * K], [0.024 * K, 0.03 * K], [0.04 * K, 0.052 * K]]) {
            const q = [last[0], last[1] + a, last[2], x, p[1] + a, z, x, p[1] + c, z, last[0], last[1] + c, last[2]];
            b.quad3(q);
            b.quad3([q[3], q[4], q[5], q[0], q[1], q[2], q[9], q[10], q[11], q[6], q[7], q[8]]);
          }
        }
        last = p;
      }
    }
    const gate = (i: number, colour: number, height: number, low = false) => {
      const a = pts[clamp(i - 1, 0, pts.length - 1)];
      const c = pts[clamp(i + 1, 0, pts.length - 1)];
      const yaw = Math.atan2(c.x - a.x, c.z - a.z);
      const w = (t.width / 2 + 0.015) / U;
      const p = pts[clamp(i, 0, pts.length - 1)];
      const lx = Math.cos(yaw) * w * U;
      const lz = -Math.sin(yaw) * w * U;
      const y = h(p.x, p.z);
      // Under a chairlift the banner gives way to a pair of low pillars
      const crowded = low || this.lifts.some((l) => {
        const vx = l.top.x - l.base.x;
        const vz = l.top.z - l.base.z;
        const u = clamp(((p.x - l.base.x) * vx + (p.z - l.base.z) * vz) / (vx * vx + vz * vz), 0, 1);
        return Math.hypot(l.base.x + vx * u - p.x, l.base.z + vz * u - p.z) < 0.25;
      });
      b.frame(p.x, y, p.z, yaw, U).tag();
      const top = crowded ? 0.34 : height;
      for (const s of [-1, 1]) {
        const g = (h(p.x + s * lx, p.z + s * lz) - y) / U;
        if (crowded) {
          b.color(colour).tag(0, 0.3);
          b.box(s * w, g + 0.15, 0, 0.09, 0.42, 0.09);
          b.color(0xffffff);
          b.box(s * w, g + 0.24, 0, 0.096, 0.07, 0.096);
          b.tag();
        } else {
          b.color(0x2f3640);
          b.tube(s * w, g - 0.1, 0, s * w, top + 0.09, 0, 0.018, 0.018, 6, true);
        }
      }
      if (crowded) return;
      b.color(colour).tag(0, 0.3);
      b.box(0, top, 0, w * 2, 0.15, 0.03);
      b.color(0xffffff);
      for (let k = 0; k < 8; k += 1) b.box((k / 7 - 0.5) * w * 1.7, top + (k % 2 ? 0.03 : -0.03), 0, w * 0.14, 0.05, 0.036);
      b.tag();
    };
    gate(9, 0x1c4fa8, 0.62, true);
    gate(finish, 0xd9242b, 0.7);
  }
}
