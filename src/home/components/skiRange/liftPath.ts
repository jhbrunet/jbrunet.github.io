/** Turns a LiftSpec plus the terrain into towers, a sagging haul rope and a uniform loop table. */
import { SUN, U, clamp, lerp, type ClearanceField } from './kit';
import { OBJECT_SIZE, type LiftKind, type LiftSpec, type XZ } from './layout';
import type { TerrainBundle } from './terrain';

export interface LiftStyle {
  /** Half distance between the up and down ropes */
  gauge: number;
  /** Rope height above the snow inside stations */
  stationHeight: number;
  towerHeight: number;
  maxTower: number;
  /** Lowest allowed rope height above the snow */
  clearance: number;
  /** Comfortable distance between towers on even ground, and the longest span over a gully */
  towerSpacing: number;
  maxSpan: number;
  /** Rope sag of a span of length 1; grows with the square of the span */
  sag: number;
  carrierSpacing: number;
  /** World units per second in real time: 0.05 = 5 m/s */
  speed: number;
  /** Half length of the terminal housing */
  stationHalf: number;
}

const T = OBJECT_SIZE.tower;
const S = OBJECT_SIZE.station;

/** Chairlift towers never stand taller than this; where the ground asks for more, the span gets longer. */
const CHAIR_CAP = T * 1.6;
const GONDOLA_CAP = T * 2.2;

/** World units throughout. */
export const LIFT_STYLES: Record<LiftKind, LiftStyle> = {
  double: { gauge: 0.25 * U, stationHeight: 0.58 * U, towerHeight: T * 0.86, maxTower: CHAIR_CAP, clearance: 0.72 * U, towerSpacing: 0.55, maxSpan: 2.8, sag: 0.02, carrierSpacing: 0.36, speed: 0.033, stationHalf: S * 0.36 },
  quad: { gauge: 0.31 * U, stationHeight: 0.58 * U, towerHeight: T * 0.95, maxTower: CHAIR_CAP, clearance: 0.74 * U, towerSpacing: 0.62, maxSpan: 3, sag: 0.02, carrierSpacing: 0.45, speed: 0.045, stationHalf: S * 0.44 },
  six: { gauge: 0.37 * U, stationHeight: 0.59 * U, towerHeight: T, maxTower: CHAIR_CAP, clearance: 0.76 * U, towerSpacing: 0.68, maxSpan: 3.2, sag: 0.018, carrierSpacing: 0.52, speed: 0.055, stationHalf: S * 0.5 },
  gondola: { gauge: 0.42 * U, stationHeight: 0.7 * U, towerHeight: T * 1.3, maxTower: GONDOLA_CAP, clearance: 0.98 * U, towerSpacing: 0.95, maxSpan: 4.4, sag: 0.014, carrierSpacing: 0.6, speed: 0.06, stationHalf: OBJECT_SIZE.gondolaStation * 0.5 },
  tbar: { gauge: 0.2 * U, stationHeight: 0.62 * U, towerHeight: T * 0.66, maxTower: T * 1.3, clearance: 0.56 * U, towerSpacing: 0.55, maxSpan: 1.6, sag: 0.016, carrierSpacing: 0.36, speed: 0.03, stationHalf: S * 0.26 },
  carpet: { gauge: 0, stationHeight: 0, towerHeight: 0, maxTower: 0, clearance: 0, towerSpacing: 1, maxSpan: 1, sag: 0, carrierSpacing: 0.09, speed: 0.01, stationHalf: 0.05 },
};

export interface Tower {
  x: number;
  z: number;
  ground: number;
  rope: number;
  /** Distance along the line from the base wheel */
  s: number;
  /** Rope slope (dy per horizontal unit) going uphill, to tilt the sheave trains */
  slope: number;
}

/** Summit terminals are more compact than the valley ones. */
export const TOP_SHRINK = 0.66;

/** Floats per loop sample. */
export const STRIDE = 13;

export interface LiftPath {
  /** The blueprint's lift, with both stations moved onto the best ground nearby */
  spec: LiftSpec;
  style: LiftStyle;
  /** Unit horizontal direction base -> top */
  dx: number;
  dz: number;
  /** Heading as a rotation around +y (local +z points up the line) */
  yaw: number;
  span: number;
  baseRope: number;
  topRope: number;
  baseGround: number;
  topGround: number;
  towers: Tower[];
  /**
   * Loop samples: x y z | heading x z | load | shadow x y z | shadow normal x y z | snow y under rope.
   * Uniform in arc length; the up line comes first.
   */
  table: Float32Array;
  samples: number;
  length: number;
  /** Arc length of the up line */
  upLength: number;
}

/** Rope drop in the middle of a span, as a parabola; long spans hang deeper but never like a washing line. */
const sagOf = (style: LiftStyle, length: number) => Math.min(style.sag * length * length, 0.055 * length);

/** tan of the ground slope */
function steepness(terrain: TerrainBundle, x: number, z: number): number {
  const n = terrain.normalAt(x, z);
  return Math.hypot(n.x, n.z) / Math.max(0.05, n.y);
}

/** Slides a station up to 0.8 along its line onto the most level ground, but never far without a reason. */
function seatStation(
  at: XZ, dx: number, dz: number, yawHalf: number, side: number, rope: number, top: boolean, terrain: TerrainBundle, pistes: ClearanceField
): XZ {
  let best = at;
  let least = Infinity;
  for (let k = -16; k <= 16; k += 1) {
    const d = k * 0.05;
    const x = at.x + dx * d;
    const z = at.z + dz * d;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = -2; i <= 2; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        const a = (i / 2) * yawHalf;
        const h = terrain.heightAt(x + dx * a - dz * side * j, z + dz * a + dx * side * j);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    }
    const tilt = (hi - lo) / (yawHalf + side);
    // The rope must be able to leave: no step in front of the wheel that it could not climb over
    let wall = 0;
    for (let a = yawHalf; a < 1.1; a += 0.1) {
      const o = top ? -a : a;
      wall = Math.max(wall, terrain.heightAt(x + dx * o, z + dz * o) - (lo + hi) / 2 - rope * 0.35 - (top ? 0 : (a - yawHalf) * 0.85));
    }
    const blocked = Math.max(0, -pistes.at(x, z));
    const cost = Math.max(0, tilt - 0.12) * 2 + Math.max(0, tilt - 0.4) * 6 + Math.abs(d) * 0.75 + blocked * 0.8 + wall * 16;
    if (cost < least) {
      least = cost;
      best = { x, z };
    }
  }
  return best;
}

interface Footing {
  s: number;
  ground: number;
  /** How bad this spot is for a tower; crests are cheap, cliffs prohibitive */
  cost: number;
}

/**
 * Chooses where the towers stand and how tall they are. Dynamic programming over every sound footing along
 * the line: a span must clear the snow with towers under the height cap, so gullies and cliff bands are
 * crossed in one long span between their shoulders instead of being filled with stilts.
 */
function planTowers(
  style: LiftStyle, inner: { s0: number; s1: number; y0: number; y1: number }, ground: (s: number) => number,
  centre: (s: number) => number, footing: (s: number) => number, freeSpan: boolean
): { s: number[]; y: number[] } {
  const { s0, s1, y0, y1 } = inner;
  const step = freeSpan ? 0.1 : 0.07;
  const fine = 0.04;
  const m = Math.ceil((s1 - s0) / fine);
  const profile = new Float32Array(m + 1);
  for (let i = 0; i <= m; i += 1) profile[i] = ground(lerp(s0, s1, i / m));
  const heightAt = (s: number) => {
    const f = clamp(((s - s0) / (s1 - s0)) * m, 0, m - 1e-6);
    return lerp(profile[f | 0], profile[(f | 0) + 1], f - (f | 0));
  };

  /** Close to a terminal the rope may still be low: people walk around it there, nobody skis under it */
  const need = (s: number) => {
    const d = Math.min(s - s0, s1 - s);
    return d > 0.4 ? style.clearance : Math.min(style.clearance, style.stationHeight * 0.8 + d * 0.32);
  };

  const spots: Footing[] = [];
  for (let s = s0 + 0.2; s < s1 - 0.14; s += step) {
    if (freeSpan && s > s0 + 2.4 && s < s1 - 2.4) continue;
    spots.push({ s, ground: centre(s), cost: footing(s) });
  }
  const { towerHeight, maxTower } = style;
  // Heights are measured at the mast; the rope also has to clear the uphill side
  const lowest = (s: number, foot: number) =>
    Math.min(maxTower, Math.max(towerHeight * 0.62, heightAt(s) - foot + need(s) + 0.005));
  const levels = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => t * t * 0.5 + t * 0.5);

  // Node 0 is the base station, the last one the top station; the rest are spot x height
  const L = levels.length;
  const count = spots.length * L + 2;
  const sOf = new Float64Array(count);
  const yOf = new Float64Array(count);
  const own = new Float64Array(count);
  sOf[0] = s0;
  yOf[0] = y0;
  sOf[count - 1] = s1;
  yOf[count - 1] = y1;
  spots.forEach((p, i) => {
    const low = lowest(p.s, p.ground);
    levels.forEach((t, k) => {
      const h = lerp(low, maxTower, t);
      const n = 1 + i * L + k;
      sOf[n] = p.s;
      yOf[n] = p.ground + h;
      const stretch = (h - towerHeight) / towerHeight;
      own[n] = p.cost + (stretch > 0 ? stretch * 0.9 + stretch * stretch : stretch * stretch * 0.6);
    });
  });
  // Towers hold a rope that breaks over a crest; one that wants to lift off them needs hold-downs
  const bendCost = (bend: number, station: boolean) => {
    const q = bend * bend;
    return station ? q * 1.6 : q * (bend > 0 ? 24 : 20) + q * q * 320;
  };
  // Each node remembers its best path for every angle the rope can arrive at, so bends add up honestly
  const BINS = 20;
  const binOf = (angle: number) => clamp(Math.floor((angle + 1) * 8), 0, BINS - 1);
  const total = new Float64Array(count * BINS).fill(Infinity);
  const from = new Int32Array(count * BINS).fill(-1);
  const arrive = new Float64Array(count * BINS);
  const hops = new Int32Array(count);
  total[binOf(0)] = 0;
  for (let b = 1; b < count; b += 1) {
    const sb = sOf[b];
    const yb = yOf[b];
    const end = b === count - 1;
    // The free span has exactly one tower on either side
    if (freeSpan) hops[b] = end ? 3 : sb < (s0 + s1) / 2 ? 1 : 2;
    for (let a = b - 1; a >= 0; a -= 1) {
      const len = sb - sOf[a];
      if (len < 0.14) continue;
      if (freeSpan ? hops[b] !== hops[a] + 1 : len > style.maxSpan) {
        if (!freeSpan) break;
        continue;
      }
      const long = freeSpan && hops[a] === 1;
      const sag = sagOf(style, len);
      const chord = (yb - yOf[a]) / len;
      const leave = Math.atan(chord - (4 * sag) / len);
      const land = Math.atan(chord + (4 * sag) / len);
      let best = Infinity;
      let via = -1;
      for (let k = a * BINS; k < (a + 1) * BINS; k += 1) {
        if (total[k] === Infinity) continue;
        const c = total[k] + bendCost(leave - arrive[k], a === 0);
        if (c < best) {
          best = c;
          via = k;
        }
      }
      if (via < 0) continue;
      const off = len / style.towerSpacing - 1;
      const cost = best + own[b] + (long ? 0 : off > 0 ? off * off * 0.3 : off * off * 0.8) + 0.06 + (end ? bendCost(-land, true) : 0);
      const slot = b * BINS + (end ? 0 : binOf(land));
      if (cost >= total[slot]) continue;
      // Lack of clearance: a touch is negotiable, a collision is not
      let lack = 0;
      const n = Math.max(3, Math.ceil(len / (long ? 0.15 : 0.08)));
      for (let k = 1; k < n && lack < 0.6; k += 1) {
        const t = k / n;
        const miss = heightAt(sOf[a] + len * t) + need(sOf[a] + len * t) - (yOf[a] + (yb - yOf[a]) * t - 4 * sag * t * (1 - t));
        if (miss > lack) lack = miss;
      }
      const sum = cost + (lack > 0.002 ? 8 + lack * 600 : 0);
      if (sum < total[slot]) {
        total[slot] = sum;
        from[slot] = via;
        arrive[slot] = land;
      }
    }
  }
  const s: number[] = [];
  const y: number[] = [];
  for (let k = (count - 1) * BINS; k >= 0; k = from[k]) {
    const n = Math.floor(k / BINS);
    s.unshift(sOf[n]);
    y.unshift(yOf[n]);
  }

  // Fine-tune: walk each tower and its height a little to ease the bends, never past the clearance or the cap
  const last = s.length - 1;
  const spanCost = (i: number) => {
    const len = s[i + 1] - s[i];
    const sag = sagOf(style, len);
    let lack = 0;
    const n = Math.max(4, Math.ceil(len / 0.06));
    for (let k = 1; k < n; k += 1) {
      const t = k / n;
      const v = s[i] + len * t;
      lack = Math.max(lack, heightAt(v) + need(v) - (lerp(y[i], y[i + 1], t) - 4 * sag * t * (1 - t)));
    }
    return lack * 600;
  };
  const bendAt = (i: number) => {
    const slope = (k: number, sign: number) => {
      const len = s[k + 1] - s[k];
      return Math.atan((y[k + 1] - y[k]) / len + (sign * 4 * sagOf(style, len)) / len);
    };
    if (i === 0) return bendCost(slope(0, -1), true);
    if (i === last) return bendCost(-slope(last - 1, 1), true);
    return bendCost(slope(i, -1) - slope(i - 1, 1), false);
  };
  const around = (i: number, spot: number) => {
    const h = y[i] - centre(s[i]);
    const stretch = (h - towerHeight) / towerHeight;
    return spanCost(i - 1) + spanCost(i) + bendAt(i - 1) + bendAt(i) + bendAt(i + 1) + spot + (stretch > 0 ? stretch * 0.9 : 0);
  };
  const spotCost = s.map((v, i) => (i === 0 || i === last ? 0 : footing(v)));
  for (let pass = 0; pass < 14; pass += 1) {
    const d = pass < 5 ? 0.04 : pass < 10 ? 0.02 : 0.008;
    for (let i = 1; i < last; i += 1) {
      let now = around(i, spotCost[i]);
      for (let k = 0; k < 6; k += 1) {
        const [s2, y2] = [s[i], y[i]];
        const ds = k < 2 ? 0 : k % 2 ? d : -d;
        const v = s2 + ds;
        if (ds !== 0 && (v < s[i - 1] + 0.14 || v > s[i + 1] - 0.14)) continue;
        const g = centre(v);
        s[i] = v;
        y[i] = clamp(k < 2 ? y2 + (k ? d : -d) : k < 4 ? y2 : y2 + g - centre(s2), g + lowest(v, g), g + maxTower);
        const spot = ds === 0 ? spotCost[i] : footing(v);
        const then = around(i, spot);
        if (then < now - 1e-6) {
          now = then;
          spotCost[i] = spot;
        } else {
          s[i] = s2;
          y[i] = y2;
        }
      }
    }
  }
  return { s, y };
}

export function buildLiftPath(blueprint: LiftSpec, terrain: TerrainBundle, pistes: ClearanceField, spacingScale = 1): LiftPath {
  const style = { ...LIFT_STYLES[blueprint.kind] };
  // Summit to summit: one tower by each peak, then a single free span high over the valley
  const freeSpan = blueprint.id === 'link-peak2peak';
  if (freeSpan) Object.assign(style, { sag: 0.05, towerHeight: T * 1.5, carrierSpacing: 0.72, speed: 0.075 });
  style.carrierSpacing *= spacingScale;
  const w = style.gauge;
  const half = style.stationHalf;
  const topHalf = half * TOP_SHRINK;
  const run = Math.hypot(blueprint.top.x - blueprint.base.x, blueprint.top.z - blueprint.base.z);
  const dx = (blueprint.top.x - blueprint.base.x) / run;
  const dz = (blueprint.top.z - blueprint.base.z) / run;
  const spec: LiftSpec =
    blueprint.kind === 'carpet'
      ? blueprint
      : {
          ...blueprint,
          base: seatStation(blueprint.base, dx, dz, half, w, style.stationHeight, false, terrain, pistes),
          top: seatStation(blueprint.top, dx, dz, topHalf, w, style.stationHeight, true, terrain, pistes),
        };
  const { base, top } = spec;
  const span = Math.hypot(top.x - base.x, top.z - base.z);
  // Right-hand side when looking uphill
  const rx = -dz;
  const rz = dx;
  const at = (s: number, l = 0) => terrain.heightAt(base.x + dx * s + rx * l, base.z + dz * s + rz * l);
  const ground = (s: number) => Math.max(at(s), at(s, w * 1.3), at(s, -w * 1.3));
  /** Floor of a terminal: dug a little into the hill rather than perched on its highest corner */
  const platform = (s: number, h: number) => {
    let hi = -Infinity;
    let sum = 0;
    for (let i = -2; i <= 2; i += 1) {
      const g = at(s + (i / 2) * h * 0.8);
      hi = Math.max(hi, g);
      sum += g / 5;
    }
    return lerp(sum, hi, 0.5);
  };

  const baseGround = platform(0, half);
  const topGround = platform(span, topHalf);
  const baseRope = baseGround + style.stationHeight;
  const topRope = topGround + style.stationHeight;

  const footing = (v: number): number => {
    const x = base.x + dx * v;
    const z = base.z + dz * v;
    // The ground right under the feet and the slope it is part of
    const tan = Math.max(steepness(terrain, x, z), Math.abs(at(v + 0.07) - at(v - 0.07)) / 0.14);
    // Positive on a roll or crest, negative in a gully
    const crest = at(v) - (at(v - 0.3) + at(v + 0.3) + at(v, 0.3) + at(v, -0.3)) / 4;
    const inside = Math.max(0, 0.05 - pistes.at(x, z));
    // On the open aprons a tower among the skiers is normal; out on the mountain the rope hops over the run instead
    const standing = v > half + 0.55 && v < span - topHalf - 0.55 ? Math.max(0, inside - 0.14) * 100 + (inside > 0.17 ? 40 : 0) : 0;
    return (
      Math.max(0, tan - 0.45) * 2.2 + Math.max(0, tan - 0.72) * 45 + Math.max(0, tan - 0.82) * 700 +
      clamp(-crest * 9, -0.5, 2.5) + (inside > 0 ? 0.3 + inside * 10 : 0) + standing
    );
  };
  const { s, y } =
    spec.kind === 'carpet'
      ? { s: [0, span], y: [baseRope, topRope] }
      : planTowers(style, { s0: half, s1: span - topHalf, y0: baseRope, y1: topRope }, ground, at, footing, freeSpan);
  const last = s.length - 1;
  const ropeAt = (i: number, t: number) => lerp(y[i], y[i + 1], t) - 4 * sagOf(style, s[i + 1] - s[i]) * t * (1 - t);
  const towers: Tower[] = [];
  for (let i = 1; i < last; i += 1) {
    towers.push({
      s: s[i],
      x: base.x + dx * s[i],
      z: base.z + dz * s[i],
      ground: at(s[i]),
      rope: y[i],
      slope: (y[i + 1] - y[i - 1]) / (s[i + 1] - s[i - 1]),
    });
  }

  // --- Dense loop: up on the right, round the top wheel, down on the left, round the base wheel
  const profile: number[] = [0, baseRope];
  for (let i = 0; i < last; i += 1) {
    const steps = Math.max(6, Math.ceil((s[i + 1] - s[i]) / 0.06));
    for (let k = i === 0 ? 0 : 1; k <= steps; k += 1) {
      const t = k / steps;
      profile.push(lerp(s[i], s[i + 1], t), ropeAt(i, t));
    }
  }
  profile.push(span, topRope);
  const dense: number[] = [];
  const put = (a: number, l: number, h: number) =>
    dense.push(base.x + dx * a + rx * l, h, base.z + dz * a + rz * l);
  const count = profile.length / 2;
  for (let i = 0; i < count; i += 1) put(profile[i * 2], w, profile[i * 2 + 1]);
  for (let k = 1; k < 14; k += 1) {
    const a = (k / 14) * Math.PI;
    put(span + Math.sin(a) * w, Math.cos(a) * w, topRope);
  }
  for (let i = count - 1; i >= 0; i -= 1) put(profile[i * 2], -w, profile[i * 2 + 1]);
  for (let k = 1; k <= 14; k += 1) {
    const a = (k / 14) * Math.PI;
    put(-Math.sin(a) * w, -Math.cos(a) * w, baseRope);
  }

  const dn = dense.length / 3;
  const cum = new Float64Array(dn);
  for (let i = 1; i < dn; i += 1) {
    cum[i] =
      cum[i - 1] +
      Math.hypot(dense[i * 3] - dense[i * 3 - 3], dense[i * 3 + 1] - dense[i * 3 - 2], dense[i * 3 + 2] - dense[i * 3 - 1]);
  }
  const length = cum[dn - 1];
  const upLength = cum[count - 1];
  const samples = Math.max(64, Math.ceil(length / 0.045));
  const table = new Float32Array((samples + 1) * STRIDE);
  let j = 0;
  for (let i = 0; i <= samples; i += 1) {
    const d = (i / samples) * length;
    while (j < dn - 2 && cum[j + 1] < d) j += 1;
    const t = clamp((d - cum[j]) / (cum[j + 1] - cum[j] || 1), 0, 1);
    const o = i * STRIDE;
    const x = lerp(dense[j * 3], dense[j * 3 + 3], t);
    const h = lerp(dense[j * 3 + 1], dense[j * 3 + 4], t);
    const z = lerp(dense[j * 3 + 2], dense[j * 3 + 5], t);
    table[o] = x;
    table[o + 1] = h;
    table[o + 2] = z;
    // Riders sit down just past the base wheel and leave just before the top one
    const lo = half * 0.35;
    table[o + 5] = clamp((d - lo) / 0.04, 0, 1) * clamp((upLength - lo - d) / 0.04, 0, 1);
    const snow = terrain.heightAt(x, z);
    table[o + 12] = snow;
    // Where the sun drops the carrier's shadow
    let k = Math.max(0, h - 0.3 * U - snow) / SUN.y;
    for (let r = 0; r < 4; r += 1) {
      const gy = terrain.heightAt(x - SUN.x * k, z - SUN.z * k);
      k = lerp(k, Math.max(0, h - 0.3 * U - gy) / SUN.y, 0.7);
    }
    const sx = x - SUN.x * k;
    const sz = z - SUN.z * k;
    const nr = terrain.normalAt(sx, sz);
    table[o + 6] = sx;
    table[o + 7] = terrain.heightAt(sx, sz);
    table[o + 8] = sz;
    table[o + 9] = nr.x;
    table[o + 10] = nr.y;
    table[o + 11] = nr.z;
  }
  // Headings from neighbours so carriers swing round the wheels smoothly
  for (let i = 0; i <= samples; i += 1) {
    const a = ((i - 1 + samples) % samples) * STRIDE;
    const b = ((i + 1) % samples) * STRIDE;
    const hx = table[b] - table[a];
    const hz = table[b + 2] - table[a + 2];
    const l = Math.hypot(hx, hz) || 1;
    table[i * STRIDE + 3] = hx / l;
    table[i * STRIDE + 4] = hz / l;
  }

  return {
    spec, style, dx, dz, yaw: Math.atan2(dx, dz), span, baseRope, topRope, baseGround, topGround, towers, table,
    samples, length, upLength,
  };
}

