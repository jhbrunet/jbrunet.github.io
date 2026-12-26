/** Everyone descending: ski-school snakes, club groups, carvers, racers in the gates and freeriders. */
import { SHADOW_DIR, type ShadowDecals, type SkiTracks, type SnowSpray } from './effects';
import { GRAVITY, K, SnowSampler, U, clamp, lerp, makeRng, smooth, type ClearanceField, type MeshBuilder } from './kit';
import { TRAILS, sampleTrail, type LiftSpec, type SkiRangeQuality, type XZ } from './layout';
import type { PeopleMesh } from './people';
import type { TerrainBundle } from './terrain';

// ---------------------------------------------------------------------------------------------
// Routes: one or more trails joined top to bottom, plus the glide to the lift

/** Floats per route sample: x z | heading x z | curvature | slope | half width | side slope | turn count */
const RS = 9;
const STEP = 0.05;

interface Route {
  id: string;
  resort: string;
  table: Float32Array;
  samples: number;
  /** Whole length, and where the skiing ends and the glide to the lift begins */
  length: number;
  skiEnd: number;
  /** Index of the lift line it feeds: routes to the same lift share one queue */
  queue: number;
}

/**
 * The glide from a piste to the loading area. Some pistes end below their lift, so this looks back up
 * the run for the turn-off that needs the least climbing. Null when there is no sensible way across.
 */
function runOut(pts: readonly XZ[], lift: LiftSpec, terrain: TerrainBundle): { from: number; path: XZ[] } | null {
  const span = Math.hypot(lift.top.x - lift.base.x, lift.top.z - lift.base.z);
  const dx = (lift.top.x - lift.base.x) / span;
  const dz = (lift.top.z - lift.base.z) / span;
  let best: { from: number; path: XZ[] } | null = null;
  let least = 2;
  let back = 0;
  for (let j = pts.length - 1; j > 6 && back < 3.4; j -= 1) {
    back += Math.hypot(pts[j].x - pts[j - 1].x, pts[j].z - pts[j - 1].z);
    if ((pts.length - 1 - j) % 3) continue;
    const a = pts[j];
    const b = pts[j - 6];
    const run = Math.hypot(a.x - b.x, a.z - b.z) || 1;
    for (const along of [-0.43 * U, 0, 0.43 * U]) {
      // Beside the terminal, on the side away from the operator's hut
      const end = { x: lift.base.x + dx * along - dz * 0.47 * U, z: lift.base.z + dz * along + dx * 0.47 * U };
      const d = Math.hypot(a.x - end.x, a.z - end.z);
      if (d < 0.1) continue;
      const k = Math.min(0.5, d * 0.5) / run;
      const c = { x: a.x + (a.x - b.x) * k, z: a.z + (a.z - b.z) * k };
      const n = Math.max(4, Math.ceil(d / 0.05));
      const path: XZ[] = [];
      let climb = 0;
      let wild = 0;
      let cliff = 0;
      let turn = 0;
      let px = a.x;
      let pz = a.z;
      let ph = terrain.heightAt(px, pz);
      let ux = (a.x - b.x) / run;
      let uz = (a.z - b.z) / run;
      for (let i = 1; i <= n; i += 1) {
        const t = i / n;
        const u = 1 - t;
        const x = u * u * a.x + 2 * u * t * c.x + t * t * end.x;
        const z = u * u * a.z + 2 * u * t * c.z + t * t * end.z;
        const h = terrain.heightAt(x, z);
        const l = Math.hypot(x - px, z - pz) || 1e-6;
        climb += Math.max(0, h - ph);
        cliff += Math.max(0, ph - h - l * 1.1);
        if (terrain.forestAt(x, z) > 0.3 || terrain.normalAt(x, z).y < 0.75) wild += l;
        const vx = (x - px) / l;
        const vz = (z - pz) / l;
        turn += Math.max(0, 0.95 - (vx * ux + vz * uz));
        ux = vx;
        uz = vz;
        px = x;
        pz = z;
        ph = h;
        path.push({ x, z });
      }
      const cost = climb * 12 + cliff * 3 + wild * 1.5 + turn * 0.6 + d * 0.2 + back * 0.04;
      if (cost < least) {
        least = cost;
        best = { from: j, path };
      }
    }
  }
  return best;
}

/** Skiing speed on a given pitch, relative to the style's cruise speed. */
const pace = (slope: number) => clamp(0.5 + slope * 1.05, 0.5, 1.3);
/**
 * Relative turn length. A turn takes a steady couple of seconds, so its length follows the pace:
 * lazy arcs on the flats, quicker short ones where it is steep.
 */
const turnShape = (slope: number) => pace(slope) * lerp(1.3, 0.72, smooth(0.12, 0.75, slope));

function buildRoute(
  id: string, resort: string, trailIds: readonly string[], terrain: TerrainBundle, lifts: readonly LiftSpec[], liftId: string | null
): Route {
  const pts: XZ[] = [];
  const widths: number[] = [];
  for (const tid of trailIds) {
    const t = TRAILS.find((q) => q.id === tid);
    if (!t) continue;
    for (const p of sampleTrail(t.points, 30)) {
      const l = pts[pts.length - 1];
      if (l && Math.hypot(l.x - p.x, l.z - p.z) < 0.012) continue;
      pts.push(p);
      widths.push(t.width / 2);
    }
  }
  const len = (a: XZ, b: XZ) => Math.hypot(a.x - b.x, a.z - b.z);
  let skiEnd = 0;
  for (let i = 1; i < pts.length; i += 1) skiEnd += len(pts[i], pts[i - 1]);
  const lift = lifts.find((l) => l.id === liftId);
  let feeds = -1;
  if (lift) {
    const out = runOut(pts, lift, terrain);
    if (out) {
      feeds = lifts.indexOf(lift);
      // Racers cross the finish long before the turn-off, so their course keeps its full length
      const race = id.endsWith('-race');
      for (let i = pts.length - 1; i > out.from; i -= 1) if (!race) skiEnd -= len(pts[i], pts[i - 1]);
      pts.length = out.from + 1;
      widths.length = out.from + 1;
      for (const q of out.path) {
        pts.push(q);
        widths.push(0.08 * K);
      }
    }
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i += 1) cum.push(cum[i - 1] + len(pts[i], pts[i - 1]));
  const length = cum[cum.length - 1];
  const samples = Math.max(8, Math.round(length / STEP));
  const table = new Float32Array((samples + 1) * RS);
  let j = 0;
  for (let i = 0; i <= samples; i += 1) {
    const d = (i / samples) * length;
    while (j < pts.length - 2 && cum[j + 1] < d) j += 1;
    const t = clamp((d - cum[j]) / (cum[j + 1] - cum[j] || 1), 0, 1);
    table[i * RS] = lerp(pts[j].x, pts[j + 1].x, t);
    table[i * RS + 1] = lerp(pts[j].z, pts[j + 1].z, t);
    table[i * RS + 6] = lerp(widths[j], widths[j + 1], t);
  }
  const blur = (col: number, r: number) => {
    const src = new Float32Array(samples + 1);
    for (let i = 0; i <= samples; i += 1) {
      let s = 0;
      let n = 0;
      for (let k = -r; k <= r; k += 1) {
        const q = i + k;
        if (q < 0 || q > samples) continue;
        s += table[q * RS + col];
        n += 1;
      }
      src[i] = s / n;
    }
    for (let i = 0; i <= samples; i += 1) table[i * RS + col] = src[i];
  };
  for (let i = 0; i <= samples; i += 1) {
    const a = Math.max(0, i - 2) * RS;
    const b = Math.min(samples, i + 2) * RS;
    const dx = table[b] - table[a];
    const dz = table[b + 1] - table[a + 1];
    const l = Math.hypot(dx, dz) || 1;
    table[i * RS + 2] = dx / l;
    table[i * RS + 3] = dz / l;
    table[i * RS + 5] = clamp((terrain.heightAt(table[a], table[a + 1]) - terrain.heightAt(table[b], table[b + 1])) / l, -0.3, 2);
  }
  for (let i = 0; i <= samples; i += 1) {
    const o = i * RS;
    const e = Math.max(0.05, table[o + 6] * 0.6);
    const lx = table[o + 3] * e;
    const lz = -table[o + 2] * e;
    table[o + 7] = Math.abs(terrain.heightAt(table[o] + lx, table[o + 1] + lz) - terrain.heightAt(table[o] - lx, table[o + 1] - lz)) / (2 * e);
  }
  // Stay off rock ribs and out of the trees where they pinch the piste
  for (let i = 0; i <= samples; i += 1) {
    const o = i * RS;
    let free = 0.03;
    for (; free < table[o + 6]; free += 0.04) {
      let ok = true;
      for (const side of [-1, 1]) {
        const x = table[o] + table[o + 3] * free * side;
        const z = table[o + 1] - table[o + 2] * free * side;
        if (terrain.normalAt(x, z).y < 0.7 || terrain.forestAt(x, z) > 0.25) ok = false;
      }
      if (!ok) break;
    }
    table[o + 6] = Math.min(table[o + 6], Math.max(0.03, free - 0.03));
  }
  // Turns are planned for the worst ground nearby, not its average
  const worst = (col: number, r: number, sign: number) => {
    const src = new Float32Array(samples + 1);
    for (let i = 0; i <= samples; i += 1) {
      let v = -Infinity;
      for (let q = Math.max(0, i - r); q <= Math.min(samples, i + r); q += 1) v = Math.max(v, sign * table[q * RS + col]);
      src[i] = sign * v;
    }
    for (let i = 0; i <= samples; i += 1) table[i * RS + col] = src[i];
  };
  worst(7, 4, 1);
  worst(6, 2, -1);
  blur(7, 6);
  blur(5, 5);
  blur(6, 6);
  for (let i = 0; i <= samples; i += 1) {
    const a = Math.max(0, i - 2) * RS;
    const b = Math.min(samples, i + 2) * RS;
    // Signed toward the lateral axis (hz, -hx): positive turns toward the skier's left
    const cross = table[a + 2] * table[b + 3] - table[a + 3] * table[b + 2];
    table[i * RS + 4] = -cross / Math.max(0.05, (Math.min(samples, i + 2) - Math.max(0, i - 2)) * (length / samples));
  }
  blur(4, 3);
  for (let i = 1; i <= samples; i += 1) {
    const o = i * RS;
    table[o + 8] = table[o - 1] + length / samples / turnShape(table[o + 5]);
  }
  return { id, resort, table, samples, length, skiEnd, queue: feeds };
}

// ---------------------------------------------------------------------------------------------
// Styles

interface Style {
  /** Cruise speed, world units per second */
  speed: number;
  /** One full left-right cycle along a piste of middling pitch */
  wave: number;
  /** Share of the free half width used by the turns */
  sweep: number;
  maxLean: number;
  crouch: number;
  wedge: number;
  scale: number;
}
/** Length of a left-right cycle for turns of `seconds` each; carving across costs some progress down the hill. */
const cycle = (speed: number, seconds: number) => (2 * seconds * speed) / 1.13;
const KID: Style = { speed: 0.035, wave: cycle(0.035, 3.6), sweep: 1, maxLean: 0.14, crouch: 0.3, wedge: 0.34, scale: 0.72 };
const COACH: Style = { ...KID, wedge: 0.05, maxLean: 0.2, crouch: 0.35, scale: 1 };
const CLUB: Style = { speed: 0.06, wave: cycle(0.06, 2.8), sweep: 0.9, maxLean: 0.4, crouch: 0.4, wedge: 0.03, scale: 0.86 };
const CARVER: Style = { speed: 0.085, wave: cycle(0.085, 2.6), sweep: 0.9, maxLean: 0.62, crouch: 0.5, wedge: 0, scale: 0.95 };
const FAST: Style = { speed: 0.105, wave: cycle(0.105, 2.9), sweep: 0.9, maxLean: 0.74, crouch: 0.55, wedge: 0, scale: 1 };
const CRUISER: Style = { speed: 0.06, wave: cycle(0.06, 3.1), sweep: 0.9, maxLean: 0.38, crouch: 0.35, wedge: 0, scale: 1 };
const FREERIDE: Style = { speed: 0.07, wave: cycle(0.07, 1.9), sweep: 0.8, maxLean: 0.42, crouch: 0.6, wedge: 0, scale: 1 };
const RACER: Style = { speed: 0.14, wave: cycle(0.14, 2.3), sweep: 0.5, maxLean: 0.86, crouch: 0.72, wedge: 0, scale: 1 };
/** Steepest angle of the skis across the piste, as sideways per forward metre */
const MAX_ACROSS = 1.1;

const QUEUE_GAP = 0.085 * K;

const enum Phase {
  Ski,
  Queue,
  Load,
  Away,
}

interface Skier {
  style: Style;
  routes: readonly number[];
  route: number;
  /** Leader's index for the snake, or -1 */
  leader: number;
  gap: number;
  s: number;
  v: number;
  phase0: number;
  waveMul: number;
  widthMul: number;
  /** Which part of the piste this party skis, -1 (left) to 1 (right) */
  lane: number;
  state: Phase;
  timer: number;
  fade: number;
  person: number;
  shadow: number;
  /** Last track stamp */
  tx: number;
  ty: number;
  tz: number;
  tracked: boolean;
  spray: number;
  racer: boolean;
  slot: number;
}

/** Racers and their gates share this phase so every apex meets a gate. */
const RACE_PHASE = 0;
const RACE_LEAD = 0.45;
/** Distance between the finish line and the end of a race trail */
export const RACE_FINISH = 0.75;

export interface SkierPlan {
  count: number;
}
const SHARE: Record<string, number> = { U12: 48, U14: 56, U16: 66, U18: 140 };
export const countSkiers = (q: SkiRangeQuality) =>
  Object.values(SHARE).reduce((a, n) => a + Math.round(n * (q === 'high' ? 1 : 0.4)), 0);

export class SkierSystem {
  private readonly routes: Route[] = [];
  private readonly skiers: Skier[] = [];
  private readonly queues: number[];
  private readonly snow: SnowSampler;
  private readonly rng = makeRng(2014);
  private clock = 0;
  /** Queue tickets: lower boards first */
  private ticket = 0;

  constructor(
    terrain: TerrainBundle,
    quality: SkiRangeQuality,
    private readonly people: PeopleMesh,
    private readonly shadows: ShadowDecals,
    private readonly tracks: SkiTracks,
    private readonly spray: SnowSpray,
    statics: MeshBuilder,
    field: ClearanceField,
    lifts: readonly LiftSpec[]
  ) {
    this.snow = new SnowSampler(terrain);
    const add = (id: string, resort: string, trails: string[], lift: string | null) =>
      this.routes.push(buildRoute(id, resort, trails, terrain, lifts, lift));
    // Every piste becomes a route that ends at the nearest lift of its resort
    for (const t of TRAILS) {
      if (t.resort === 'LINK') continue;
      const end = t.points[t.points.length - 1];
      let lift: string | null = null;
      let best = 2.2;
      for (const l of lifts) {
        if (l.resort !== t.resort || l.closed || l.kind === 'carpet') continue;
        const d = Math.hypot(l.base.x - end.x, l.base.z - end.z);
        if (d < best) {
          best = d;
          lift = l.id;
        }
      }
      add(t.id, t.resort, [t.id], lift);
    }
    // Summit to village without stopping
    add('u18-top-to-valley', 'U18', ['u18-face', 'u18-lower'], 'u18-valley');
    // Keep the run-outs to the lifts free of trees and houses
    for (const r of this.routes) {
      for (let i = Math.floor((r.skiEnd / r.length) * r.samples); i <= r.samples; i += 2) {
        field.stamp(r.table[i * RS], r.table[i * RS + 1], 0.075);
      }
    }
    // Runs that reach no lift get a line of their own
    this.routes.forEach((q, i) => {
      if (q.queue < 0) q.queue = lifts.length + i;
    });
    this.queues = new Array<number>(lifts.length + this.routes.length).fill(0);
    this.buildGates(statics, terrain);

    const k = quality === 'high' ? 1 : 0.4;
    const r = this.rng;
    const pick = (...ids: string[]) => ids.map((id) => this.routes.findIndex((q) => q.id === id)).filter((i) => i >= 0);
    const bright = () => 4 + Math.floor(r() * 12);

    // U12: two ski-school snakes behind a red-jacketed coach
    let left = Math.round(SHARE.U12 * k);
    const u12 = [pick('u12-ridge', 'u12-front'), pick('u12-east', 'u12-glade', 'u12-front'), pick('u12-west', 'u12-ridge'), pick('u12-learn-west', 'u12-learn-mid', 'u12-learn-east'), pick('u12-lower', 'u12-glade')];
    for (let g = 0; left > 0; g += 1) {
      const n = Math.min(left, 7);
      this.addGroup(n, COACH, KID, u12[g % u12.length], 0.105 * K, 4, bright, (0.08 + g * 0.21) % 0.95);
      left -= n;
    }
    // U14: club trios in matching blue
    left = Math.round(SHARE.U14 * k);
    const u14 = [pick('u14-front', 'u14-east'), pick('u14-ridge', 'u14-direct'), pick('u14-bowl', 'u14-ribbon'), pick('u14-west', 'u14-ridge'), pick('u14-ribbon', 'u14-east'), pick('u14-lower', 'u14-bench')];
    for (let g = 0; left > 0; g += 1) {
      const n = Math.min(left, 3);
      this.addGroup(n, CLUB, CLUB, u14[g % u14.length], 0.17 * K, g % 2 ? 5 : bright(), g % 2 ? () => 5 : bright, r());
      left -= n;
    }
    // U16: pairs and singles, one lane in the gates
    left = Math.round(SHARE.U16 * k);
    const u16 = pick('u16-ridge', 'u16-front', 'u16-couloir', 'u16-east', 'u16-west', 'u16-gully', 'u16-lower', 'u16-bench', 'u16-forest');
    const racers16 = Math.max(1, Math.round(6 * k));
    for (let i = 0; i < racers16; i += 1) this.addRacer(pick('u16-race'), (i + 0.3) / racers16, 11);
    left -= racers16;
    while (left > 0) {
      const n = Math.min(left, r() < 0.4 ? 2 : 1);
      this.addGroup(n, CARVER, CARVER, [...u16].sort(() => r() - 0.5), 0.22 * K, bright(), bright, r());
      left -= n;
    }
    // U18: racers, freeriders, fast carvers and holiday cruisers
    left = Math.round(SHARE.U18 * k);
    const racers18 = Math.max(3, Math.round(8 * k));
    for (let i = 0; i < racers18; i += 1) this.addRacer(pick('u18-race'), (i + 0.2) / racers18, i % 2 ? 4 : 14);
    left -= racers18;
    const big = pick('u18-valley-run', 'u18-top-to-valley', 'u18-west', 'u18-far', 'u18-lower', 'u18-bowl', 'u18-serpentine', 'u18-valley-run', 'u18-ridge', 'u18-forest', 'u18-face', 'u18-outer', 'u18-horizon');
    const steep = pick('u18-couloir', 'u18-shoulder', 'u18-westbowl', 'u18-face');
    for (let g = 0; left > 0; g += 1) {
      const kind = g % 7 === 3 ? FREERIDE : g % 3 === 1 ? CRUISER : FAST;
      const n = Math.min(left, kind === CRUISER ? 1 + Math.floor(r() * 3) : 1);
      const pool = kind === FREERIDE ? steep : big;
      // Start each party on a different run
      const o = g % pool.length;
      this.addGroup(n, kind, kind, [...pool.slice(o), ...pool.slice(0, o)], 0.2 * K, bright(), bright, r());
      left -= n;
    }
    this.people.flush();
  }

  private make(style: Style, routes: readonly number[], at: number, person: number): Skier {
    const r = this.rng;
    const route = routes[0];
    const sk: Skier = {
      style, routes, route, leader: -1, gap: 0, s: at * this.routes[route].skiEnd, v: style.speed,
      phase0: r() * Math.PI * 2, waveMul: 0.9 + r() * 0.25, widthMul: 0.78 + r() * 0.22, lane: r() * 1.8 - 0.9, state: Phase.Ski, timer: 0, fade: 1,
      person, shadow: this.shadows.add(), tx: 0, ty: 0, tz: 0, tracked: false, spray: 0, racer: false, slot: 0,
    };
    this.skiers.push(sk);
    return sk;
  }

  private addGroup(
    n: number, lead: Style, follow: Style, routes: readonly number[], gap: number, jacket: number, colour: () => number, at: number
  ): void {
    const r = this.rng;
    const first = this.skiers.length;
    for (let i = 0; i < n; i += 1) {
      const st = i === 0 ? lead : follow;
      const id = this.people.add(i === 0 ? jacket : colour(), Math.floor(r() * 4), Math.floor(r() * 16), 2 + Math.floor(r() * 14));
      const sk = this.make(st, routes, at, id);
      if (i > 0) {
        const l = this.skiers[first];
        sk.leader = first;
        sk.gap = gap * i * (0.94 + r() * 0.12);
        sk.phase0 = l.phase0;
        sk.waveMul = l.waveMul;
        sk.lane = l.lane + (r() - 0.5) * 0.12;
        sk.widthMul = l.widthMul * (0.94 + r() * 0.08);
        sk.s = l.s - sk.gap;
        if (sk.s < 0) sk.fade = 0;
      }
    }
  }

  private addRacer(routes: readonly number[], at: number, suit: number): void {
    const id = this.people.add(suit, suit === 14 ? 14 : suit, this.rng() < 0.5 ? 2 : 4, 2);
    const sk = this.make(RACER, routes, at, id);
    sk.racer = true;
    sk.phase0 = RACE_PHASE;
    sk.waveMul = 1;
    sk.lane = 0;
    sk.widthMul = 1;
  }

  // Lateral offset and its first two derivatives along the route
  private off = 0;
  private off1 = 0;
  private off2 = 0;
  private lateral(route: Route, sk: Skier, s: number, halfWidth: number, slope: number, side: number, turns: number): void {
    const st = sk.style;
    // Racers follow their gates; everyone else fits the turn to the pitch
    const shape = sk.racer ? 1 : turnShape(slope);
    const k = (Math.PI * 2) / (st.wave * sk.waveMul * shape);
    const room = Math.max(0.014, halfWidth - 0.035 * K) * st.sweep * sk.widthMul * (sk.racer ? 1 : 0.88 + 0.12 * Math.sin(s * 1.9 + sk.phase0 * 3));
    const amp = Math.min(room, MAX_ACROSS / k);
    // On a side hill, never swing back up faster than the piste drops
    const calm = Math.min(1, (0.55 * Math.max(0.02, slope)) / (k * amp * side + 1e-4));
    const lead = sk.racer ? RACE_LEAD : 0;
    const end = route.skiEnd + (sk.racer ? 0.2 - RACE_FINISH : 0.05);
    const env = smooth(0, 0.4, s) * smooth(end, end - 0.4, s);
    const p = (sk.racer ? k * (s - lead) : (Math.PI * 2 * turns) / (st.wave * sk.waveMul)) + sk.phase0;
    const a = amp * env * calm;
    // Parties spread over the width of the piste and gather again at both ends
    const span = Math.min(1.6, route.skiEnd * 0.35);
    const up = clamp(s / span, 0, 1);
    const down = clamp((end - s) / span, 0, 1);
    const t = Math.min(up, down);
    const lane = sk.lane * Math.max(0, halfWidth - 0.03 * K - amp);
    this.off = a * Math.sin(p) + lane * t * t * (3 - 2 * t);
    this.off1 = a * k * Math.cos(p) + (lane * 6 * t * (1 - t) * (up < down ? 1 : -1)) / span;
    this.off2 = -a * k * k * Math.sin(p);
  }

  /** Red and blue panels just inside every apex of the racers' line. */
  private buildGates(b: MeshBuilder, terrain: TerrainBundle): void {
    for (const route of this.routes) {
      if (!route.id.endsWith('-race')) continue;
      const probe = { style: RACER, waveMul: 1, widthMul: 1, phase0: RACE_PHASE, lane: 0, racer: true } as Skier;
      const half = RACER.wave / 2;
      let n = 0;
      for (let s = RACE_LEAD + RACER.wave / 4; s < route.skiEnd - RACE_FINISH - 0.15; s += half) {
        const i = Math.round((s / route.length) * route.samples) * RS;
        const t = route.table;
        const hx = t[i + 2];
        const hz = t[i + 3];
        this.lateral(route, probe, s, t[i + 6], t[i + 5], t[i + 7], 0);
        const side = Math.sign(this.off);
        const inner = this.off - side * 0.036 * K;
        const outer = inner - side * 0.055 * K;
        const colour = n % 2 ? 0x1c5fd0 : 0xd9242b;
        const spot = (l: number): [number, number, number] => {
          const x = t[i] + hz * l;
          const z = t[i + 1] - hx * l;
          return [x, terrain.heightAt(x, z), z];
        };
        const p = spot(inner);
        const q = spot(outer);
        b.frame(0, 0, 0).tag(0, 0.25).color(colour);
        for (const e of [p, q]) b.tube(e[0], e[1] - 0.02, e[2], e[0], e[1] + 0.105 * K, e[2], 0.0036 * K, 0.0036 * K, 4);
        b.quad3([p[0], p[1] + 0.042 * K, p[2], q[0], q[1] + 0.042 * K, q[2], q[0], q[1] + 0.094 * K, q[2], p[0], p[1] + 0.094 * K, p[2]]);
        b.quad3([q[0], q[1] + 0.042 * K, q[2], p[0], p[1] + 0.042 * K, p[2], p[0], p[1] + 0.094 * K, p[2], q[0], q[1] + 0.094 * K, q[2]]);
        b.tag();
        n += 1;
      }
    }
  }

  private restart(sk: Skier): void {
    sk.route = sk.routes[Math.floor(this.rng() * sk.routes.length)];
    sk.s = 0;
    sk.v = 0.012;
    sk.fade = 0;
    sk.tracked = false;
    sk.state = Phase.Ski;
  }

  update(dt: number): void {
    this.clock += dt;
    const { skiers, routes, queues } = this;
    queues.fill(0);
    // Occupied places in each queue, so nobody stacks up
    for (let i = 0; i < skiers.length; i += 1) if (skiers[i].state === Phase.Queue) queues[routes[skiers[i].route].queue] += 1;

    for (let i = 0; i < skiers.length; i += 1) {
      const sk = skiers[i];
      const st = sk.style;
      let route = routes[sk.route];
      const lead = sk.leader >= 0 ? skiers[sk.leader] : null;

      if (sk.state === Phase.Away) {
        sk.timer -= dt;
        this.hide(sk);
        if (sk.timer > 0) continue;
        if (lead) {
          // Followers wait for their leader to be far enough down
          if (lead.state !== Phase.Ski || lead.s < sk.gap || lead.s > sk.gap + 0.5) continue;
          sk.route = lead.route;
          sk.s = 0;
          sk.v = 0.012;
          sk.fade = 0;
          sk.tracked = false;
          sk.state = Phase.Ski;
        } else {
          // Leaders wait for the whole party to be up
          let ready = true;
          for (let j = i + 1; j < skiers.length && skiers[j].leader === i; j += 1) if (skiers[j].state !== Phase.Away) ready = false;
          if (!ready) continue;
          this.restart(sk);
        }
        route = routes[sk.route];
      }

      const f = clamp((sk.s / route.length) * route.samples, 0, route.samples - 0.001);
      const a = (f | 0) * RS;
      const t = f - (f | 0);
      const T = route.table;
      const b = a + RS;
      const halfWidth = T[a + 6] + (T[b + 6] - T[a + 6]) * t;
      const slope = T[a + 5] + (T[b + 5] - T[a + 5]) * t;
      this.lateral(route, sk, sk.s, halfWidth, slope, T[a + 7] + (T[b + 7] - T[a + 7]) * t, T[a + 8] + (T[b + 8] - T[a + 8]) * t);
      const stretch = Math.sqrt(1 + this.off1 * this.off1);

      if (sk.state === Phase.Ski) {
        let want = st.speed * pace(slope);
        if (lead && lead.state === Phase.Ski && lead.route === sk.route) {
          want *= clamp(1 + (lead.s - sk.gap - sk.s) * 8, 0.35, 1.6);
        }
        const place = route.length - 0.006 - queues[route.queue] * QUEUE_GAP;
        const togo = place - sk.s;
        if (sk.s > route.skiEnd - 0.2) want = Math.min(want, 0.012 + Math.max(0, togo) * 0.3);
        sk.v += (want - sk.v) * Math.min(1, dt * 1.1);
        sk.s += (sk.v * dt) / stretch;
        sk.fade = Math.min(1, sk.fade + dt);
        if (sk.s >= place - 0.004) {
          sk.state = Phase.Queue;
          sk.slot = this.ticket;
          this.ticket += 1;
          queues[route.queue] += 1;
          sk.timer = 2.5 + this.rng() * 3;
        }
      } else if (sk.state === Phase.Queue) {
        // Shuffle up; the head of the queue boards when its timer runs out
        let ahead = 0;
        for (let j = 0; j < skiers.length; j += 1) {
          if (j !== i && skiers[j].state === Phase.Queue && routes[skiers[j].route].queue === route.queue && skiers[j].slot < sk.slot) ahead += 1;
        }
        const goal = route.length - 0.006 - ahead * QUEUE_GAP;
        const move = clamp(goal - sk.s, 0, dt * 0.014);
        sk.s += move;
        sk.v = move / Math.max(dt, 1e-3);
        if (ahead === 0 && goal - sk.s < 0.006) {
          sk.timer -= dt;
          if (sk.timer <= 0) sk.state = Phase.Load;
        }
      } else if (sk.state === Phase.Load) {
        sk.fade -= dt * 0.9;
        if (sk.fade <= 0) {
          sk.fade = 0;
          sk.state = Phase.Away;
          sk.timer = 2 + this.rng() * (sk.racer ? 4 : 12);
          this.hide(sk);
          continue;
        }
      }

      // --- Place the body
      const cx = T[a] + (T[b] - T[a]) * t;
      const cz = T[a + 1] + (T[b + 1] - T[a + 1]) * t;
      const hx = T[a + 2] + (T[b + 2] - T[a + 2]) * t;
      const hz = T[a + 3] + (T[b + 3] - T[a + 3]) * t;
      const x = cx + hz * this.off;
      const z = cz - hx * this.off;
      let dx = hx + hz * this.off1;
      let dz = hz - hx * this.off1;
      const dl = 1 / Math.sqrt(dx * dx + dz * dz);
      dx *= dl;
      dz *= dl;
      const q = this.snow;
      q.at(x, z);
      const curve = this.off2 / (stretch * stretch * stretch) + T[a + 4];
      const g = sk.v * sk.v * curve;
      const moving = sk.state === Phase.Ski ? 1 : 0;
      const lean = clamp(Math.atan(g / GRAVITY), -st.maxLean, st.maxLean) * moving;
      const load = Math.abs(lean) / st.maxLean;
      // Unweight between turns, flex at the apex
      const crouch = moving ? st.crouch * (0.45 + 0.55 * load) : 0.1;
      const across = clamp(this.off1, -1.2, 1.2);
      const wedge = moving ? st.wedge * (0.65 + 0.35 * load) : 0;
      this.people.place(
        sk.person, x, q.y + 0.0012, z, q.nx, q.ny, q.nz, dx, dz, st.scale, lean, crouch, wedge, -across * 0.5 * moving, sk.fade
      );
      const size = st.scale;
      this.shadows.place(
        sk.shadow, x + SHADOW_DIR.x * 0.13 * U * size, q.y, z + SHADOW_DIR.z * 0.13 * U * size, q.nx, q.ny, q.nz, SHADOW_DIR.x, SHADOW_DIR.z,
        0.24 * U * size, 0.095 * U * size, 0.85 * sk.fade
      );

      // --- Tracks and spray
      if (moving && dt > 0) {
        const ddx = x - sk.tx;
        const ddz = z - sk.tz;
        const far = ddx * ddx + ddz * ddz;
        if (!sk.tracked || far > 0.08) {
          sk.tracked = true;
          sk.tx = x;
          sk.ty = q.y;
          sk.tz = z;
        } else if (far > 0.0022) {
          this.tracks.stamp(sk.tx, sk.ty, sk.tz, x, q.y, z, (0.058 + st.wedge * 0.09) * U * size, this.clock);
          sk.tx = x;
          sk.ty = q.y;
          sk.tz = z;
        }
        if (load > 0.55 && sk.v > 0.045) {
          sk.spray += dt * sk.v * (load - 0.4) * 230;
          while (sk.spray > 1) {
            sk.spray -= 1;
            const o = -Math.sign(lean);
            const r = this.rng;
            // Thrown to the outside of the turn, off the tails
            const lx = dz * o;
            const lz = -dx * o;
            const k = 0.02 + r() * 0.035;
            this.spray.emit(
              x + lx * 0.017 * K - dx * 0.028 * K, q.y + 0.006, z + lz * 0.017 * K - dz * 0.028 * K,
              dx * sk.v * 0.35 + lx * k, 0.014 + r() * 0.024, dz * sk.v * 0.35 + lz * k, (0.022 + r() * 0.022) * K
            );
          }
        }
      }
    }
  }

  private hide(sk: Skier): void {
    this.people.place(sk.person, 0, -40, 0, 0, 1, 0, 0, 1, 0.01, 0, 0, 0, 0, 0);
    this.shadows.place(sk.shadow, 0, -40, 0, 0, 1, 0, 0, 1, 0.01, 0.01, 0);
  }
}
