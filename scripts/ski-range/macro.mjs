/** The designed skeleton: crest lines, spurs and benches the erosion then carves into mountains. */
import { clamp, fbm, mix, noise, ridged, smax, smooth } from './noise.mjs';

/** Baked area around the hero: valley in front, hazy ranges behind. */
export const EXT = { x0: -170, x1: 172, z0: -112, z1: 76 };

/** Crest nodes: x, z, crest height, flank slope near the crest, crest half-width (0 = knife edge). */
const RIDGES = [
  // Main divide, west to east: every massif leaves it on its own bearing
  [
    [-96, -16, 3.4, 0.5, 1], [-78, -11, 4.6, 0.5, 1], [-64, -14, 3.3, 0.5, 1.2], [-54, -10, 4.3, 0.5, 1.2], [-46, -9.5, 3.4, 0.5, 1.4], [-39, -7.5, 3.9, 0.5, 1.8],
    [-32.5, -5.4, 5.35, 0.5, 2.4], [-29, -5, 5.5, 0.5, 2.2], [-25.5, -4, 6.2, 0.5, 2.2], [-21.4, -5.6, 4.9, 0.55, 1.6],
    [-17, -5.4, 6.1, 0.6, 1.5], [-13.6, -6.6, 6.2, 0.65, 0.8], [-10.5, -6, 7.4, 0.65, 0.7], [-6.6, -7.4, 6.3, 0.65, 0.6], [-2.4, -6.6, 5.3, 0.62, 1], [2.4, -6.8, 6.2, 0.62, 0.8], [6.2, -4, 7.8, 0.6, 1.2],
  ],
  [[15, -6, 5.3, 0.7, 0.8], [17, -4.4, 5.2, 0.9, 0.5], [19.6, -4, 6.9, 0.9, 0.9], [22.4, -4.6, 9.1, 0.9, 1.8],
    [25.2, -4.6, 11.4, 0.7, 2], [27.2, -4.2, 12.1, 0.66, 1.7], [29, -4, 12.5, 0.62, 1.4], [32.4, -4.8, 11.5, 0.7, 1.9], [36, -5.4, 10.7, 0.75, 1.9],
    [39.6, -6.4, 9.1, 0.85, 1.1], [43.6, -7.6, 7.5, 0.85, 0.7], [49, -9.5, 6.4, 1, 0], [56, -7, 5, 1, 0.1], [63, -11, 6.9, 1, 0], [74, -9, 5.2, 1, 0.1], [86, -14, 6.6, 1, 0], [100, -12, 5, 0.9, 0.2],
  ],
  // U12: a whaleback along the divide. Everything on its sunny side swings out to the front-left
  [[-25.5, -4, 6.2, 0.5, 2.2], [-27, 0, 4.9, 0.5, 1.6], [-30, 3.4, 3.5, 0.45, 1.6], [-33, 6.2, 2.1, 0.35, 2], [-35.5, 8.6, 1.5, 0.3, 2.2], [-37.2, 12, 0.85, 0.25, 2], [-38.5, 16, 0.4, 0.25, 1.6]],
  [[-32.5, -5.4, 5.35, 0.5, 2.4], [-36, -2.4, 4, 0.5, 1.6], [-39.6, 1.2, 2.6, 0.45, 1.6], [-42.6, 5.4, 1.4, 0.35, 1.6], [-45.5, 10, 0.7, 0.3, 1.5]],
  [[-25.5, -4, 6.2, 0.5, 2], [-24.6, -0.6, 5, 0.5, 1.5], [-25.6, 3.4, 3.7, 0.5, 1.4], [-27.4, 7.2, 2.6, 0.45, 1.4], [-30, 10.8, 1.5, 0.4, 1.4], [-31.8, 14.6, 0.7, 0.3, 1.5]],
  // U14: a cirque. The crest bends round from #3 to the #13 shelf and closes the bowl on the left and in front
  [[-17, -5.4, 6.1, 0.6, 1.5], [-18, -1.6, 5.1, 0.55, 1.4], [-17.8, 2, 4.45, 0.55, 1.6], [-17.2, 5, 4.2, 0.5, 1.9], [-16.4, 8.6, 3.2, 0.55, 1.2], [-13.8, 11.6, 2.1, 0.55, 0.9], [-10.8, 13.8, 1.2, 0.45, 0.9]],
  [[-17.8, 2, 4.4, 0.55, 1.4], [-20.4, 6, 2.9, 0.5, 1.1], [-21.6, 10.4, 1.7, 0.5, 0.9], [-20.4, 15, 0.7, 0.4, 0.9]],
  [[-10.5, -6, 7.4, 0.65, 0.7], [-10, -3, 6, 0.6, 0.9], [-8.6, -0.4, 5, 0.55, 1]],
  // U16: the main ridge runs diagonally away from the viewer, #8 on its near end, #2 at the back
  [[9.2, -5.6, 8.6, 0.58, 1.2], [6.2, -4, 7.8, 0.6, 1.2], [3.4, -0.6, 6.7, 0.6, 1.3], [0.6, 2.6, 5.75, 0.5, 2.6], [-0.6, 4.4, 5.6, 0.45, 2.9], [-2, 7.8, 4.4, 0.48, 2.2], [-2.8, 11.6, 2.6, 0.48, 1.6], [-1.6, 15, 1.2, 0.45, 1]],
  [[9.2, -5.6, 8.6, 0.58, 1.2], [11.4, -7.8, 8.1, 0.65, 0.9], [14.4, -10.6, 6.2, 0.7, 0.6], [16.6, -14, 4, 0.7, 0.5], [18, -19, 1, 0.7, 0.4]],
  // ... its east arm holds the bowl
  [[9.2, -5.6, 8.6, 0.58, 1.2], [11.8, -5.4, 8.35, 0.6, 1.4], [13, -2, 6.4, 0.7, 1], [13, 2.2, 4.9, 0.7, 0.9], [12.2, 6, 3.6, 0.65, 0.9], [11, 9.8, 2.6, 0.65, 0.8], [10.4, 14, 1.2, 0.5, 0.8]],
  [[3.4, -0.6, 6.5, 0.6, 1.2], [4.8, 3.4, 4.8, 0.55, 1.4], [5, 7, 3.5, 0.55, 1.2], [4.4, 10.6, 2.3, 0.55, 1], [3.6, 14.4, 1.2, 0.4, 1.3]],
  [[11.8, -5.4, 8.1, 0.75, 1.1], [15, -5.6, 5.4, 0.7, 0.8]],
  // U18: a broad ski mountain. Central buttress stepping down over a bench and the mid-station
  [[29, -4, 12.5, 0.62, 1.4], [29.3, -1.4, 11.4, 0.7, 1.7], [29.6, 1, 10, 0.75, 1.9], [29, 3.5, 8.2, 0.8, 1.6], [27, 5.6, 6.3, 0.85, 1.5], [25.5, 7.6, 5, 0.85, 1.3], [24.6, 10.4, 3, 0.75, 1.1], [22.6, 13.2, 1, 0.5, 1]],
  // West shoulder: a long rounded ridge
  [[22.4, -4.6, 9.1, 0.9, 1.8], [23, -1.6, 9, 0.75, 2], [21.8, 1.6, 7, 0.85, 1.4], [20.5, 5, 5, 0.85, 1.2], [18.9, 8.8, 2.8, 0.75, 1], [17.9, 12.8, 0.7, 0.45, 0.9]],
  [[23, -1.6, 8.5, 0.85, 1.4], [19.6, 0.8, 6, 0.85, 0.8], [17, 5.2, 3, 0.85, 0.3]],
  // Glacier plateau under the summit ridge, rolling over into the east bowl
  [[30.8, -3.4, 11.6, 0.7, 1.8], [33.4, -2.4, 10.7, 0.75, 2.1], [35.8, -2.6, 10, 0.8, 1.9]],
  // East shoulder
  [[36, -5.4, 10.7, 0.75, 1.9], [35.8, -2.6, 10, 0.8, 1.9], [36.6, 1.2, 8.3, 0.8, 1.6], [35.4, 4.8, 6.1, 0.85, 1.4], [32.8, 8.4, 4.2, 0.8, 1.2], [31.2, 11.8, 2.2, 0.65, 1.1], [28, 14.4, 0.75, 0.35, 0.9]],
  // Mid-mountain bench that joins the three
  [[27, 5.6, 6.3, 0.85, 1.5], [31.4, 5.8, 5.6, 0.85, 1.4], [35.4, 4.8, 6.1, 0.85, 1.4]],
  [[31.4, 5.8, 5.6, 0.85, 1.2], [29.4, 9, 3.7, 0.75, 1], [27.6, 13.4, 1, 0.45, 1]],
  // Far east side
  [[39.6, -6.4, 9.1, 0.85, 1.1], [40.8, -2, 7.7, 0.8, 1.3], [41.6, 2.4, 6, 0.8, 1.2], [40.8, 6.8, 4.2, 0.8, 1.1], [39.2, 10.8, 2.3, 0.65, 0.9], [36.4, 13.8, 0.9, 0.4, 0.9]],
  [[43.6, -7.6, 7.5, 0.85, 0.7], [45.4, -1, 5.6, 0.8, 0.7], [46.2, 5, 3.5, 0.7, 0.6], [45.4, 11.4, 1.2, 0.5, 0.7]],
  // Flanks that carry the range past both sides of the frame
  [[-54, -10, 4.3, 0.5, 1.2], [-55, -2, 3, 0.45, 1.2], [-52, 7, 1.7, 0.35, 1.4], [-54, 16, 0.8, 0.3, 1.4]],
  [[-78, -11, 4.6, 0.5, 1], [-74, 0, 3, 0.45, 1.2], [-77, 12, 1.6, 0.35, 1.4]],
  [[49, -9.5, 6.4, 1, 0], [51, -2, 4.6, 0.85, 0.1], [50, 6, 2.8, 0.7, 0.3], [52, 14, 1.1, 0.5, 0.6]],
  [[63, -11, 6.9, 1, 0], [61, -1, 4.8, 0.85, 0.1], [64, 9, 2.6, 0.7, 0.3], [62, 18, 0.9, 0.5, 0.6]],
  [[86, -14, 6.6, 1, 0], [82, -2, 4.4, 0.85, 0.1], [85, 11, 2, 0.7, 0.4]],
  // Back spurs (seen only as skyline depth)
  [[-25.5, -4, 6.2, 0.55, 1.6], [-24, -11, 3, 0.55, 0.8], [-22, -19, 0.6, 0.5, 0.6]],
  [[-10.5, -6, 7.4, 0.8, 0.5], [-12.4, -11, 4, 0.8, 0.3], [-15, -19, 0.8, 0.7, 0.4]],
  [[29, -4, 12.5, 0.85, 0.8], [29.6, -9, 8.8, 0.95, 0.6], [27, -15, 3.8, 0.9, 0.4], [25, -21, 0.6, 0.8, 0.3]],
  [[36, -5.8, 10.6, 0.85, 1.4], [37.4, -11, 6.4, 0.9, 0.5], [39, -19, 1, 0.8, 0.3]],
  [[22.4, -4.6, 9, 0.95, 1.1], [21, -10, 5, 0.95, 0.5], [20, -18, 0.8, 0.8, 0.3]],
];

const SEGS = RIDGES.flatMap((r) => r.slice(1).map((b, i) => ({ a: r[i], b })));

/** Valley lines: x, z, floor height (world units), side slope, floor half-width. They part the massifs and shape the bowls. */
const VALLEYS = [
  // Whaleback bowl, falling to the front-left
  [[-31.2, -0.6, 5.3, 0.45, 1.5], [-33.8, 1.6, 3.5, 0.42, 1.6], [-37.6, 4.8, 2.1, 0.42, 1.5], [-41, 9.4, 1, 0.4, 1.5], [-43, 15, 0.5, 0.35, 2]],
  // Inner whaleback hollow between the learning hill and the east spur
  [[-27.6, 2.6, 4.7, 0.42, 0.9], [-30.8, 6.4, 2.7, 0.45, 0.9], [-33.6, 10.6, 1.2, 0.4, 1.2], [-35, 15.6, 0.5, 0.3, 1.6]],
  // Between the whaleback and the cirque
  [[-21.6, -2.6, 5.7, 0.55, 0.8], [-22.2, 1, 3.8, 0.5, 0.9], [-23.6, 6, 2.2, 0.5, 0.9], [-26, 11, 1.1, 0.45, 1], [-28, 16, 0.5, 0.4, 1.5]],
  // The cirque: a round floor under #3, spilling out to the front-right
  [[-11, -1.4, 6.1, 0.62, 1.5], [-9.6, 2, 4.5, 0.55, 2.2], [-7.4, 6.4, 2.9, 0.6, 1.6], [-5.8, 11, 1.4, 0.5, 1.5], [-5.6, 16, 0.6, 0.4, 2]],
  // Long north-west flank of the diagonal ridge drains into it
  [[-2.8, -4.4, 6.5, 0.42, 1], [-5, 0.4, 4.9, 0.42, 1.2], [-7, 5, 3.3, 0.45, 1.2]],
  // East bowl of #2
  [[10, -1.8, 8.8, 0.6, 1.5], [10, 1.2, 6.7, 0.5, 2], [9, 5.4, 4.5, 0.5, 1.6], [8, 10, 2.4, 0.5, 1.3], [7, 15.4, 0.8, 0.4, 1.6]],
  // Behind the #8 buttress
  [[3, 6.8, 5.5, 0.45, 0.8], [1.8, 10, 3.3, 0.45, 0.9], [0.8, 14.6, 1.3, 0.4, 1.4]],
  // Bowls of the giant: west, centre-east, far east
  [[25.8, -0.4, 12.4, 0.5, 1.5], [25, 3, 9.2, 0.5, 1.6], [23, 8, 5, 0.5, 1.5], [21.6, 11.8, 2.1, 0.45, 1.5], [20.6, 15, 0.5, 0.35, 2]],
  [[32.8, 1, 11.4, 0.5, 1.6], [32.4, 4.6, 8, 0.5, 1.6], [31.2, 8, 4.9, 0.5, 1.4], [29.6, 12, 1.9, 0.45, 1.5], [28.6, 16, 0.6, 0.35, 2]],
  [[39, -1.4, 10.2, 0.52, 1.4], [38.8, 3, 7.1, 0.5, 1.4], [38.4, 8, 3.7, 0.5, 1.3], [37.6, 13, 1.4, 0.45, 1.5], [37, 17.5, 0.5, 0.35, 2]],
  // The deep gap to the giant
  [[16.6, -5, 7.4, 0.5, 0.9], [16.8, -1, 5.4, 0.5, 0.9], [16.2, 5, 2.9, 0.5, 1], [14.8, 11, 1.1, 0.45, 1.2], [14, 16.5, 0.4, 0.4, 2]],
];
const CUTS = VALLEYS.flatMap((r) => r.slice(1).map((b, i) => ({ a: r[i], b })));

/** 0 = soft Laurentian, 1 = high alpine */
export const alpine = (x) => clamp(0.12 + 0.88 * smooth(-25, -7, x), 0, 1);

/** Open snow west of the giant: x, z, radii, how much it is smoothed. Learning hills, shelves, base alps, glades. */
const MEADOWS = [
  // #29 learning hill and the U12 base
  [-35.6, 9.2, 2.6, 2.1, 1], [-37.4, 12.8, 2.7, 2.3, 1], [-31.4, 14.4, 1.9, 1.2, 1],
  // #13 shelf, cirque floor, U14 base
  [-17, 5.2, 2.2, 1.7, 1], [-8.6, 3.9, 1.6, 1, 0.8], [-6.2, 14.2, 2.4, 1.2, 1],
  // #8 shelf, foot of the #2 bowl, U16 base
  [-0.5, 4.2, 1.7, 1.1, 0.8], [8.8, 4.8, 1.6, 1, 0.8], [6.8, 14.7, 2.8, 1.4, 1],
];
/** [openness, smoothing], both 0..1 */
export function meadow(x, z) {
  let open = 0;
  let calm = 0;
  if (x > 14) return [0, 0];
  for (const [mx, mz, rx, rz, s] of MEADOWS) {
    const d = Math.hypot((x - mx) / rx, (z - mz) / rz);
    if (d > 1.6) continue;
    const m = smooth(1.14, 0.86, d + 0.34 * fbm(x * 0.55 + 7, z * 0.55, 4));
    open = Math.max(open, m);
    calm = Math.max(calm, s * smooth(1.35, 0.7, d));
  }
  return [open, calm];
}

/** River course: comes in from the left foreground, passes the village, leaves to the right. */
export const riverZ = (x) => 23.4 + 0.0034 * (x - 20) ** 2 * (1 / (1 + Math.abs(x - 20) / 90)) + 1.5 * Math.sin(x * 0.16 + 0.4) + 0.7 * Math.sin(x * 0.37 + 2);
/** 1 on the U18 massif: wide, rounded ski terrain instead of carved spires. */
export const giant = (x) => smooth(15.5, 19.5, x) * smooth(50, 45, x);
export const riverBed = (x, z) => Math.abs(z - riverZ(x)) / (0.55 + 0.2 * Math.sin(x * 0.31 + 1));

/** Valley floor that opens around the village, wooded foothills everywhere else. */
export function valleyFloor(x, z) {
  const bed = riverBed(x, z);
  const dunes = 0.05 * fbm(x * 0.5, z * 0.8 + 11, 3) * smooth(1, 3, bed);
  const flat = 0.24 + 0.12 * fbm(x * 0.07 + 3, z * 0.09, 3) + dunes - 0.2 * smooth(1.4, 0.8, bed);
  const across = z - riverZ(x);
  const open = 1.2 + 5.5 * Math.exp(-(((x - 21) / 10) ** 2));
  const away = smooth(open, open + 9, Math.abs(across));
  // Nothing may stand between the resorts and the river: their own spurs run out there
  const front = smooth(-56, -47, x) * smooth(58, 49, x);
  const amp = across > 0 ? 2.2 + 2.2 * smooth(8, 34, across) : 2.3 * (1 - 0.88 * front);
  const wx = x + 4 * fbm(x * 0.05, z * 0.05 + 60, 3);
  const wz = z + 4 * fbm(x * 0.05 + 30, z * 0.05, 3);
  const hills = 0.12 + 1.15 * ridged(wx * 0.062 + 8, wz * 0.075 + 3, 4, 0.5);
  return flat + away * amp * hills;
}

/** Labelled summits: site index, flank slope, roundness. */
export const DOMES = [[1, 0.46, 1.8], [3, 0.6, 0.9], [5, 0.56, 1.3], [7, 0.56, 1.4]];

/** Crest envelope of the hero massif */
export function heroTarget(x, z, sites) {
  let near = 1e9;
  for (const s of sites) near = Math.min(near, Math.hypot(x - s.x, z - s.z));
  const S = sites[7].y / 12.5;
  const w = smooth(0.5, 5, near) * (0.35 + 0.65 * alpine(x));
  // Broken crests: towers, notches and gendarmes, except where a summit marker sits
  const teeth = smooth(0.7, 2.8, near) * alpine(x) * 0.3;
  const qx = x + w * 1.5 * fbm(x * 0.17 + 11, z * 0.17, 4);
  const qz = z + w * 1.5 * fbm(x * 0.17 - 40, z * 0.17 + 8, 4);
  let h = -4;
  for (const { a, b } of SEGS) {
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const t = clamp(((qx - a[0]) * ex + (qz - a[1]) * ez) / (ex * ex + ez * ez), 0, 1);
    const d = Math.hypot(qx - a[0] - ex * t, qz - a[1] - ez * t);
    const top = S * mix(a[2], b[2], t) * 1.16;
    if (top * (1 - d / 34) < h) continue;
    const cx = a[0] + ex * t;
    const cz = a[1] + ez * t;
    const y = S * mix(a[2], b[2], t) * (1 + teeth * (0.16 * (ridged(cx * 0.45, cz * 0.45 + 9, 3) - 0.5) + 0.05 * noise(cx * 1.9, cz * 1.9)));
    // The giant lets go of its height towards the U16 valley and the village
    const k = mix(a[3], b[3], t) * (a[0] > 18.5 && b[0] > 16.8 ? 1 + 0.35 * smooth(19.5, 14.5, x) + 0.2 * smooth(8, 15, z) : 1);
    const r = mix(a[4], b[4], t);
    const dd = Math.sqrt(d * d + r * r) - r;
    // Concave flank that runs out onto the valley floor
    const c = mix(0.3, 0.7, smooth(8.5, 15.5, y)) * y + 0.4;
    h = smax(h, (y + c) * Math.exp((-0.86 * k * dd) / (y + c)) - c, 0.3);
  }
  // Bowls open below the summits, never into them
  let keep = 0;
  for (const i of [1, 3, 5, 7]) keep = Math.max(keep, smooth(6.5, 1, Math.hypot(x - sites[i].x, z - sites[i].z)));
  for (const i of [2, 4]) keep = Math.max(keep, smooth(3.2, 0.8, Math.hypot(x - sites[i].x, z - sites[i].z)));
  const crest = h;
  for (const { a, b } of CUTS) {
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const t = clamp(((qx - a[0]) * ex + (qz - a[1]) * ez) / (ex * ex + ez * ez), 0, 1);
    const d = Math.hypot(qx - a[0] - ex * t, qz - a[1] - ez * t);
    const r = mix(a[4], b[4], t);
    const y = mix(a[2], b[2], t) + mix(a[3], b[3], t) * (Math.sqrt(d * d + r * r) - r) + 0.1 * Math.max(0, d - 2) ** 2;
    h = -smax(-h, -y, 0.45);
  }
  h = mix(h, crest, keep);
  // West of the giant the spurs run out early, so every base alp lies well below its resort
  h *= 1 - 0.5 * smooth(9, 18, z) * smooth(14.5, 9.5, x);
  // ... and the giant's own skirt stops short of the river
  h = mix(h, -1.5, smooth(13.5, 19.5, z) * smooth(7, 13, x));
  // The village sits on open ground
  const v = Math.hypot((x - 22.4) / 9.8, (z - 17.6) / 2.6);
  const square = sites[6].y - 0.035 * (z - 16) + 0.07 * fbm(x * 0.3, z * 0.3 + 21, 2);
  return mix(square, h, smooth(1, 2.3, v) ** 0.8);
}

/** Distant ranges: each sits lower than the last so the labelled summits stay on the skyline. */
function backdropTarget(x, z) {
  const wx = x + 9 * fbm(x * 0.03, z * 0.03 + 4, 3);
  const wz = z + 6 * fbm(x * 0.035 + 9, z * 0.035, 3);
  const base = -2.2 - 0.115 * Math.max(0, -z - 24);
  const range = (zc, half, amp, f, s, jag) => {
    const d = Math.abs(wz - zc - 5 * noise(x * 0.018 + s, s)) / half;
    if (d > 1) return 0;
    const r = ridged(wx * f + s, s * 3.1 + wz * f * 0.35, 4, 0.55);
    const horn = Math.max(0, 1 - Math.abs(noise(wx * f * 2.3 + s * 7, s)) * 2.4);
    return amp * (0.36 + 0.5 * r + jag * horn * horn) * Math.pow(1 - d, 1.1);
  };
  return base + Math.max(range(-38, 13, 6.6, 0.06, 3, 0.2), range(-56, 15, 8.6, 0.05, 21, 0.34), range(-76, 17, 10.6, 0.043, 33, 0.42), range(-98, 18, 12.5, 0.036, 47, 0.5));
}

export function extTarget(x, z, sites) {
  const back = smooth(-13, -27, z);
  const floor = mix(valleyFloor(x, z), -8, back);
  let h = floor;
  if (z > -46 && z < 44) {
    const w = smooth(-46, -22, z) * smooth(44, 28, z);
    h = smax(h, mix(floor - 1.5, heroTarget(x, z, sites) - 0.12, w), 0.35);
  }
  return smax(h, mix(-12, backdropTarget(x, z), smooth(-12, -26, z)), 0.5);
}
