import { U12_TO_U18_SEASONS, type ProgressionSeasonNode } from './u12ToU18ProgressionData';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface HighResAlpineTerrain {
  cols: number;
  rows: number;
  /**
   * Interleaved vertex buffer (12 floats per vertex):
   * [x, y, z, nx, ny, nz, cavity, heroFocus, crestGlow, peakTag, sunVis, ao]
   */
  vertices: Float32Array;
  /** Triangle indices (cols * rows = 40,848 <= 65,535 Uint16 limit -> ~80,800 triangles) */
  indices: Uint16Array;
  indexCount: number;
  seasonSummits: Vec3[];
  heroRidgeline: Vec3[];
  crestRibbon: Vec3[];
  cohortSpine: Vec3[];
  covidBridge: [Vec3, Vec3, Vec3];
  u18CohortSummit: Vec3 | null;
}

/**
 * Broad realistic alpine spacing so mountains have genuine 34°–48° glacial slopes,
 * interlocking cols, dramatic arêtes, and sweeping snowy shoulders (never skinny cones).
 */
export const SEASON_X_START = -5.1;
export const SEASON_X_STEP = 1.46;
export const MAX_PEAK_HEIGHT = 2.28;

/** Primary golden-hour alpine sun vector (shared with WebGL fragment shader!) */
export const ALPINE_SUN_DIR: readonly [number, number, number] = [-0.64, 0.52, 0.44];

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Smooth polynomial maximum — blends interlocking mountain ridges organically without hard creases */
function smin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return lerp(b, a, h) - k * h * (1 - h);
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

/** Exact target world coordinates for each of the 8 U12-to-U18 seasons */
export function seasonWorldPos(season: ProgressionSeasonNode): Vec3 {
  // Natural staggered alpine spine (peaks weave slightly forward/back like a real mountain range)
  const zOffsets = [0.22, 0.56, -0.34, 0.36, -0.28, 0.44, 0.16, 0.34];
  const xOffsets = [-0.06, 0.04, -0.05, 0.05, -0.04, 0.02, 0.02, 0.08];
  const x = SEASON_X_START + season.index * SEASON_X_STEP + (xOffsets[season.index] ?? 0);
  const y = season.elevation * MAX_PEAK_HEIGHT;
  const z = zOffsets[season.index] ?? 0;
  return { x, y, z };
}

export function cohortWorldPos(season: ProgressionSeasonNode): Vec3 | null {
  if (season.cohortElevation === null) return null;
  const x = SEASON_X_START + season.index * SEASON_X_STEP;
  const y = season.cohortElevation * MAX_PEAK_HEIGHT * 0.9;
  return { x, y, z: -1.35 };
}

export function catmullRom3D(points: Vec3[], segmentsPerSpan: number): Vec3[] {
  if (points.length < 2) return points;
  const result: Vec3[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let s = 0; s < segmentsPerSpan; s += 1) {
      const t = s / segmentsPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      result.push({ x, y: Math.max(0.05, y), z });
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

/* ==========================================================================
   FAST DETERMINISTIC GEOLOGICAL NOISE & EROSION ENGINE
   Domain-warped Musgrave ridged multifractal + slope-aligned erosion gullies
   ========================================================================== */

function hash2i(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);

  const a = hash2i(ix, iz);
  const b = hash2i(ix + 1, iz);
  const c = hash2i(ix, iz + 1);
  const d = hash2i(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number, octaves: number): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    val += valueNoise2D(x * freq, z * freq) * amp;
    norm += amp;
    const nx = x * 0.8 - z * 0.6 + 11.7;
    const nz = x * 0.6 + z * 0.8 - 7.3;
    x = nx;
    z = nz;
    freq *= 2.04;
    amp *= 0.49;
  }
  return val / norm;
}

/** Musgrave ridged multifractal — carves realistic razor-sharp alpine crests & secondary ribs */
function ridgedFbm(x: number, z: number, octaves: number): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1.0;
  let weight = 1.0;
  let norm = 0;

  for (let i = 0; i < octaves; i += 1) {
    const n = valueNoise2D(x * freq, z * freq) * 2.0 - 1.0;
    let signal = 1.0 - Math.abs(n);
    signal = signal * signal * weight;
    weight = clamp(signal * 1.95, 0.14, 1.0);
    sum += signal * amp;
    norm += amp;

    const nx = x * 0.82 - z * 0.57 + 19.3;
    const nz = x * 0.57 + z * 0.82 + 13.1;
    x = nx;
    z = nz;
    freq *= 2.09;
    amp *= 0.5;
  }
  return sum / norm;
}

/* ==========================================================================
   8 GENUINELY UNIQUE GEOLOGICAL ALPINE ARCHETYPES
   Zero copy-paste cones: faceted pyramidal horns, broad glacial massifs,
   slanted sawtooth ridges, amphitheater cirques, Dolomite buttresses & crags
   ========================================================================== */

interface RidgeArm {
  angle: number;
  length: number;
  width: number;
  strength: number;
  curve: number;
  sharpness: number;
}

interface CirqueBowl {
  dx: number;
  dz: number;
  radius: number;
  depth: number;
}

interface SubShoulder {
  dx: number;
  dz: number;
  hRatio: number;
  rx: number;
  rz: number;
  angle: number;
}

interface MountainArchetype {
  /** Number of primary tectonic faces (3 = Matterhorn pyramid, 4 = classic horn, 2 = knife ridge) */
  faceCount: number;
  facePhase: number;
  faceSharpness: number;
  axisAngle: number;
  rx: number;
  rz: number;
  /** Slope concavity exponent (1.15 = broad dome, 1.55 = classic sweeping concave alpine slope) */
  concavity: number;
  /** Asymmetric leaning direction of the upper summit */
  leanX: number;
  leanZ: number;
  /** Steep cliff-wall bias on one azimuth (gives genuine slanted sawtooth / Eiger North-Face asymmetry!) */
  cliffAngle: number;
  cliffSteepness: number;
  /** Long sweeping geological arête spurs radiating from summit into adjacent valleys */
  arms: RidgeArm[];
  /** Carved glacial cirque amphitheater bowl (traps gleaming alpine snowfields) */
  cirque: CirqueBowl;
  /** Secondary crag/sub-peak buttresses beside the main massif */
  shoulders: SubShoulder[];
  /** High-frequency eroded crag & couloir fluting strength */
  cragStrength: number;
  fluteStrength: number;
}

const SEASON_ARCHETYPES: MountainArchetype[] = [
  // 0: 14-15 U12 Yr 1 (#29) — Broad snow-blanketed Laurentian granite massif (wide sweeping shoulder)
  {
    faceCount: 3,
    facePhase: 0.4,
    faceSharpness: 0.14,
    axisAngle: -0.24,
    rx: 2.05,
    rz: 2.25,
    concavity: 1.16,
    leanX: -0.18,
    leanZ: 0.06,
    cliffAngle: 0.65,
    cliffSteepness: 0.22,
    arms: [
      { angle: -2.65, length: 2.55, width: 0.72, strength: 0.66, curve: 0.24, sharpness: 1.2 },
      { angle: 0.42, length: 1.85, width: 0.62, strength: 0.56, curve: -0.18, sharpness: 1.25 },
      { angle: -1.15, length: 2.1, width: 0.68, strength: 0.52, curve: 0.16, sharpness: 1.18 },
    ],
    cirque: { dx: 0.38, dz: 0.62, radius: 0.75, depth: 0.16 },
    shoulders: [
      { dx: -0.92, dz: -0.22, hRatio: 0.74, rx: 1.05, rz: 1.1, angle: -0.4 },
      { dx: 0.58, dz: 0.68, hRatio: 0.48, rx: 0.85, rz: 0.82, angle: 0.3 },
    ],
    cragStrength: 0.24,
    fluteStrength: 0.1,
  },

  // 1: 15-16 U12 Yr 2 (#4) — Sharp asymmetric sunlit alpine horn with bold sweeping western arête
  {
    faceCount: 3,
    facePhase: -0.35,
    faceSharpness: 0.28,
    axisAngle: 0.28,
    rx: 1.88,
    rz: 2.45,
    concavity: 1.44,
    leanX: 0.2,
    leanZ: -0.08,
    cliffAngle: 0.18,
    cliffSteepness: 0.42,
    arms: [
      { angle: -2.72, length: 2.45, width: 0.54, strength: 0.78, curve: -0.34, sharpness: 1.48 },
      { angle: 0.62, length: 2.1, width: 0.5, strength: 0.68, curve: 0.24, sharpness: 1.42 },
      { angle: -1.02, length: 2.2, width: 0.52, strength: 0.64, curve: -0.16, sharpness: 1.38 },
      { angle: 1.95, length: 1.95, width: 0.48, strength: 0.56, curve: 0.2, sharpness: 1.4 },
    ],
    cirque: { dx: -0.45, dz: 0.68, radius: 0.86, depth: 0.28 },
    shoulders: [
      { dx: -0.78, dz: -0.38, hRatio: 0.62, rx: 0.92, rz: 1.02, angle: 0.42 },
      { dx: 0.68, dz: -0.52, hRatio: 0.56, rx: 0.82, rz: 0.95, angle: -0.3 },
    ],
    cragStrength: 0.32,
    fluteStrength: 0.15,
  },

  // 2: 16-17 U14 Yr 1 (#13) — Slanted sawtooth limestone ridge (broad glacial left apron, steep fractured right cliff)
  {
    faceCount: 2,
    facePhase: 0.95,
    faceSharpness: 0.24,
    axisAngle: -0.46,
    rx: 1.72,
    rz: 2.15,
    concavity: 1.28,
    leanX: -0.24,
    leanZ: 0.12,
    cliffAngle: -0.12,
    cliffSteepness: 0.48,
    arms: [
      { angle: -2.18, length: 2.15, width: 0.58, strength: 0.68, curve: 0.26, sharpness: 1.35 },
      { angle: 1.18, length: 2.05, width: 0.5, strength: 0.6, curve: -0.24, sharpness: 1.44 },
      { angle: -0.52, length: 1.65, width: 0.52, strength: 0.52, curve: 0.15, sharpness: 1.32 },
    ],
    cirque: { dx: 0.44, dz: 0.52, radius: 0.74, depth: 0.24 },
    shoulders: [
      { dx: -0.66, dz: 0.55, hRatio: 0.64, rx: 0.82, rz: 0.9, angle: -0.5 },
      { dx: 0.55, dz: -0.48, hRatio: 0.54, rx: 0.78, rz: 0.86, angle: 0.25 },
    ],
    cragStrength: 0.3,
    fluteStrength: 0.13,
  },

  // 3: 17-18 U14 Yr 2 (#3) — Broad Mont-Blanc / Eiger twin-crest glacial massif with grand amphitheater snow cirque
  {
    faceCount: 4,
    facePhase: 0.22,
    faceSharpness: 0.24,
    axisAngle: 0.16,
    rx: 2.15,
    rz: 2.65,
    concavity: 1.34,
    leanX: -0.16,
    leanZ: -0.1,
    cliffAngle: 0.72,
    cliffSteepness: 0.34,
    arms: [
      { angle: -2.42, length: 2.65, width: 0.66, strength: 0.78, curve: 0.26, sharpness: 1.36 },
      { angle: 0.38, length: 2.42, width: 0.6, strength: 0.72, curve: -0.22, sharpness: 1.38 },
      { angle: 1.72, length: 2.35, width: 0.56, strength: 0.66, curve: 0.18, sharpness: 1.34 },
      { angle: -0.74, length: 2.25, width: 0.58, strength: 0.62, curve: -0.15, sharpness: 1.32 },
    ],
    cirque: { dx: 0.46, dz: 0.72, radius: 1.02, depth: 0.34 },
    shoulders: [
      { dx: -0.88, dz: -0.28, hRatio: 0.76, rx: 1.08, rz: 1.15, angle: 0.2 },
      { dx: 0.78, dz: -0.42, hRatio: 0.64, rx: 0.92, rz: 1.02, angle: -0.35 },
    ],
    cragStrength: 0.34,
    fluteStrength: 0.16,
  },

  // 4: 18-19 U16 Yr 1 (#8) — Rugged jagged knife-edge alpine spur with stepped rock ledges
  {
    faceCount: 3,
    facePhase: 1.12,
    faceSharpness: 0.3,
    axisAngle: 0.56,
    rx: 1.68,
    rz: 2.18,
    concavity: 1.48,
    leanX: 0.16,
    leanZ: -0.06,
    cliffAngle: -0.58,
    cliffSteepness: 0.44,
    arms: [
      { angle: -1.52, length: 2.15, width: 0.48, strength: 0.68, curve: -0.28, sharpness: 1.52 },
      { angle: 1.58, length: 2.1, width: 0.48, strength: 0.64, curve: 0.24, sharpness: 1.48 },
      { angle: -2.88, length: 1.85, width: 0.52, strength: 0.56, curve: 0.14, sharpness: 1.4 },
    ],
    cirque: { dx: -0.38, dz: 0.54, radius: 0.72, depth: 0.24 },
    shoulders: [
      { dx: 0.62, dz: 0.52, hRatio: 0.56, rx: 0.76, rz: 0.88, angle: 0.45 },
      { dx: -0.58, dz: -0.45, hRatio: 0.52, rx: 0.74, rz: 0.82, angle: -0.2 },
    ],
    cragStrength: 0.36,
    fluteStrength: 0.16,
  },

  // 5: 19-20 U16 Yr 2 (#2) — Chamonix Aiguille / Dolomite twin-buttress citadel with dramatic vertical snow couloirs
  {
    faceCount: 4,
    facePhase: -0.62,
    faceSharpness: 0.3,
    axisAngle: -0.22,
    rx: 2.18,
    rz: 2.75,
    concavity: 1.42,
    leanX: -0.18,
    leanZ: 0.1,
    cliffAngle: 0.28,
    cliffSteepness: 0.46,
    arms: [
      { angle: -2.58, length: 2.72, width: 0.58, strength: 0.82, curve: -0.28, sharpness: 1.46 },
      { angle: 1.12, length: 2.55, width: 0.54, strength: 0.74, curve: 0.32, sharpness: 1.48 },
      { angle: -0.48, length: 2.38, width: 0.56, strength: 0.7, curve: -0.2, sharpness: 1.42 },
      { angle: 2.32, length: 2.2, width: 0.52, strength: 0.62, curve: 0.22, sharpness: 1.4 },
    ],
    cirque: { dx: -0.52, dz: 0.78, radius: 1.06, depth: 0.38 },
    shoulders: [
      { dx: -0.82, dz: 0.32, hRatio: 0.76, rx: 0.96, rz: 1.12, angle: -0.35 },
      { dx: 0.76, dz: -0.56, hRatio: 0.66, rx: 0.9, rz: 1.04, angle: 0.4 },
    ],
    cragStrength: 0.36,
    fluteStrength: 0.19,
  },

  // 6: 20-21 U18 Yr 1 (0 COVID) — Genuine weathered small rocky-snowy alpine crag in the col (visibly shorter than U12 #29!)
  {
    faceCount: 3,
    facePhase: 0.55,
    faceSharpness: 0.26,
    axisAngle: 0.42,
    rx: 1.12,
    rz: 1.38,
    concavity: 1.32,
    leanX: 0.08,
    leanZ: 0.04,
    cliffAngle: -0.35,
    cliffSteepness: 0.38,
    arms: [
      { angle: -2.05, length: 1.35, width: 0.42, strength: 0.6, curve: 0.2, sharpness: 1.42 },
      { angle: 1.02, length: 1.32, width: 0.4, strength: 0.56, curve: -0.18, sharpness: 1.4 },
      { angle: 2.65, length: 1.12, width: 0.38, strength: 0.48, curve: 0.12, sharpness: 1.38 },
    ],
    cirque: { dx: 0.24, dz: 0.34, radius: 0.44, depth: 0.12 },
    shoulders: [
      { dx: -0.44, dz: -0.26, hRatio: 0.6, rx: 0.54, rz: 0.6, angle: -0.25 },
    ],
    cragStrength: 0.3,
    fluteStrength: 0.12,
  },

  // 7: 21-22 U18 Yr 2 (#1) — Monumental Matterhorn / Mount Robson 3-arête flagship alpine summit massif
  {
    faceCount: 3,
    facePhase: 0.14,
    faceSharpness: 0.34,
    axisAngle: 0.22,
    rx: 2.48,
    rz: 2.98,
    concavity: 1.48,
    leanX: 0.24,
    leanZ: -0.08,
    cliffAngle: 0.12,
    cliffSteepness: 0.48,
    arms: [
      { angle: -2.44, length: 3.1, width: 0.64, strength: 0.84, curve: -0.3, sharpness: 1.54 },
      { angle: 0.34, length: 3.25, width: 0.68, strength: 0.82, curve: 0.26, sharpness: 1.48 },
      { angle: 1.56, length: 2.85, width: 0.6, strength: 0.76, curve: -0.24, sharpness: 1.5 },
      { angle: -0.84, length: 2.65, width: 0.58, strength: 0.68, curve: 0.2, sharpness: 1.44 },
    ],
    cirque: { dx: -0.58, dz: 0.88, radius: 1.18, depth: 0.42 },
    shoulders: [
      { dx: 1.08, dz: -0.36, hRatio: 0.74, rx: 1.18, rz: 1.28, angle: 0.28 },
      { dx: -0.92, dz: -0.52, hRatio: 0.64, rx: 1.02, rz: 1.15, angle: -0.42 },
      { dx: 0.82, dz: 0.78, hRatio: 0.56, rx: 0.94, rz: 1.05, angle: 0.15 },
    ],
    cragStrength: 0.38,
    fluteStrength: 0.2,
  },
];

interface PanoramicMassifSpec {
  x: number;
  z: number;
  h: number;
  rx: number;
  rz: number;
  angle: number;
  concavity: number;
  faceCount: number;
  facePhase: number;
  arms: Array<{ angle: number; len: number; w: number; str: number }>;
}

/**
 * Carefully scaled surrounding & distant cordillera:
 * - Flanking left/right massifs extend seamlessly past both viewport edges
 * - Mid-back & far-horizon alpine peaks stay gracefully framed WITH 18–25% sky breathing room above!
 * - Zero top-edge cropping; distant ranges remain clearly visible and softly defocused
 */
const PANORAMIC_MASSIFS: PanoramicMassifSpec[] = [
  // Left continuous flanking alpine range (extending west from U12)
  {
    x: -7.9,
    z: -0.35,
    h: 1.38,
    rx: 2.8,
    rz: 2.9,
    angle: -0.35,
    concavity: 1.34,
    faceCount: 3,
    facePhase: 0.2,
    arms: [
      { angle: -2.4, len: 3.1, w: 0.8, str: 0.68 },
      { angle: 0.45, len: 2.6, w: 0.75, str: 0.58 },
    ],
  },
  {
    x: -11.2,
    z: -1.3,
    h: 1.98,
    rx: 3.4,
    rz: 3.5,
    angle: 0.36,
    concavity: 1.4,
    faceCount: 4,
    facePhase: -0.4,
    arms: [
      { angle: -2.8, len: 3.8, w: 0.9, str: 0.72 },
      { angle: 0.82, len: 3.2, w: 0.82, str: 0.62 },
      { angle: -1.0, len: 2.9, w: 0.78, str: 0.56 },
    ],
  },
  {
    x: -14.8,
    z: -0.2,
    h: 1.62,
    rx: 3.6,
    rz: 3.4,
    angle: -0.48,
    concavity: 1.3,
    faceCount: 3,
    facePhase: 0.9,
    arms: [
      { angle: -2.1, len: 3.6, w: 0.92, str: 0.65 },
      { angle: 1.1, len: 3.2, w: 0.85, str: 0.58 },
    ],
  },
  {
    x: -18.5,
    z: -1.5,
    h: 2.15,
    rx: 4.2,
    rz: 3.8,
    angle: 0.25,
    concavity: 1.38,
    faceCount: 3,
    facePhase: -0.2,
    arms: [{ angle: 0.45, len: 4.0, w: 1.05, str: 0.66 }],
  },

  // Right continuous flanking alpine range (extending east beyond U18 #1)
  {
    x: 8.3,
    z: -0.45,
    h: 1.54,
    rx: 2.9,
    rz: 3.1,
    angle: 0.34,
    concavity: 1.36,
    faceCount: 3,
    facePhase: -0.5,
    arms: [
      { angle: 0.42, len: 3.2, w: 0.82, str: 0.68 },
      { angle: -2.2, len: 2.7, w: 0.76, str: 0.56 },
    ],
  },
  {
    x: 11.7,
    z: -1.45,
    h: 2.12,
    rx: 3.6,
    rz: 3.6,
    angle: -0.32,
    concavity: 1.42,
    faceCount: 4,
    facePhase: 0.3,
    arms: [
      { angle: 0.22, len: 3.9, w: 0.92, str: 0.72 },
      { angle: -1.5, len: 3.3, w: 0.84, str: 0.62 },
      { angle: 2.15, len: 3.1, w: 0.82, str: 0.58 },
    ],
  },
  {
    x: 15.4,
    z: -0.3,
    h: 1.72,
    rx: 3.7,
    rz: 3.5,
    angle: 0.48,
    concavity: 1.32,
    faceCount: 3,
    facePhase: 0.75,
    arms: [
      { angle: 1.05, len: 3.6, w: 0.92, str: 0.64 },
      { angle: -2.4, len: 3.3, w: 0.86, str: 0.56 },
    ],
  },
  {
    x: 19.0,
    z: -1.4,
    h: 2.18,
    rx: 4.2,
    rz: 3.9,
    angle: -0.22,
    concavity: 1.38,
    faceCount: 3,
    facePhase: 0.15,
    arms: [{ angle: -2.6, len: 4.0, w: 1.05, str: 0.65 }],
  },

  // Mid-Back High Alpine Cordillera (majestic serrated peaks behind a misty glacial valley — plenty of sky above!)
  {
    x: -17.5,
    z: -6.2,
    h: 2.38,
    rx: 4.8,
    rz: 3.8,
    angle: 0.28,
    concavity: 1.42,
    faceCount: 3,
    facePhase: 0.1,
    arms: [
      { angle: -0.4, len: 4.8, w: 1.1, str: 0.72 },
      { angle: 2.4, len: 4.2, w: 1.05, str: 0.64 },
    ],
  },
  {
    x: -12.0,
    z: -5.6,
    h: 2.68,
    rx: 4.9,
    rz: 3.9,
    angle: -0.36,
    concavity: 1.46,
    faceCount: 4,
    facePhase: 0.6,
    arms: [
      { angle: -2.5, len: 5.0, w: 1.12, str: 0.74 },
      { angle: 0.48, len: 4.6, w: 1.06, str: 0.66 },
    ],
  },
  {
    x: -6.9,
    z: -6.1,
    h: 2.34,
    rx: 4.5,
    rz: 3.6,
    angle: 0.24,
    concavity: 1.38,
    faceCount: 3,
    facePhase: -0.4,
    arms: [
      { angle: -2.85, len: 4.6, w: 1.05, str: 0.68 },
      { angle: 0.78, len: 4.2, w: 1.0, str: 0.62 },
    ],
  },
  {
    x: -2.1,
    z: -5.9,
    h: 2.26,
    rx: 4.4,
    rz: 3.6,
    angle: -0.26,
    concavity: 1.4,
    faceCount: 3,
    facePhase: 0.85,
    arms: [
      { angle: -2.2, len: 4.4, w: 1.02, str: 0.66 },
      { angle: 0.42, len: 4.1, w: 0.98, str: 0.6 },
    ],
  },
  {
    x: 2.6,
    z: -6.4,
    h: 2.52,
    rx: 4.7,
    rz: 3.8,
    angle: 0.4,
    concavity: 1.44,
    faceCount: 4,
    facePhase: -0.2,
    arms: [
      { angle: -2.6, len: 4.8, w: 1.08, str: 0.7 },
      { angle: 0.62, len: 4.4, w: 1.04, str: 0.64 },
    ],
  },
  {
    x: 7.4,
    z: -5.9,
    h: 2.74,
    rx: 4.9,
    rz: 4.0,
    angle: -0.3,
    concavity: 1.46,
    faceCount: 3,
    facePhase: 0.35,
    arms: [
      { angle: -2.3, len: 5.0, w: 1.12, str: 0.72 },
      { angle: 0.52, len: 4.6, w: 1.06, str: 0.66 },
    ],
  },
  {
    x: 12.6,
    z: -5.7,
    h: 2.58,
    rx: 4.8,
    rz: 3.8,
    angle: 0.28,
    concavity: 1.42,
    faceCount: 3,
    facePhase: -0.7,
    arms: [
      { angle: -2.7, len: 4.8, w: 1.08, str: 0.7 },
      { angle: 0.4, len: 4.4, w: 1.04, str: 0.64 },
    ],
  },
  {
    x: 17.8,
    z: -6.3,
    h: 2.36,
    rx: 4.8,
    rz: 3.8,
    angle: -0.22,
    concavity: 1.4,
    faceCount: 3,
    facePhase: 0.5,
    arms: [{ angle: -2.4, len: 4.6, w: 1.08, str: 0.66 }],
  },

  // Far Distant Alpine Horizon Range (atmospheric deep skyline visible across the panorama, never clipped)
  {
    x: -18.0,
    z: -12.6,
    h: 2.95,
    rx: 6.8,
    rz: 4.8,
    angle: -0.2,
    concavity: 1.42,
    faceCount: 3,
    facePhase: 0.3,
    arms: [{ angle: 0.32, len: 6.2, w: 1.55, str: 0.7 }],
  },
  {
    x: -10.8,
    z: -12.0,
    h: 3.18,
    rx: 7.0,
    rz: 5.0,
    angle: 0.32,
    concavity: 1.45,
    faceCount: 4,
    facePhase: -0.35,
    arms: [
      { angle: -2.7, len: 6.5, w: 1.6, str: 0.72 },
      { angle: 0.45, len: 6.0, w: 1.52, str: 0.66 },
    ],
  },
  {
    x: -3.4,
    z: -12.8,
    h: 2.86,
    rx: 6.6,
    rz: 4.8,
    angle: -0.28,
    concavity: 1.4,
    faceCount: 3,
    facePhase: 0.7,
    arms: [{ angle: 0.25, len: 6.0, w: 1.5, str: 0.66 }],
  },
  {
    x: 4.2,
    z: -12.2,
    h: 3.12,
    rx: 7.0,
    rz: 5.0,
    angle: 0.24,
    concavity: 1.44,
    faceCount: 3,
    facePhase: -0.1,
    arms: [
      { angle: -2.6, len: 6.4, w: 1.58, str: 0.7 },
      { angle: 0.5, len: 6.1, w: 1.52, str: 0.66 },
    ],
  },
  {
    x: 11.6,
    z: -12.6,
    h: 3.24,
    rx: 7.2,
    rz: 5.1,
    angle: -0.32,
    concavity: 1.46,
    faceCount: 4,
    facePhase: 0.55,
    arms: [
      { angle: -2.5, len: 6.6, w: 1.62, str: 0.72 },
      { angle: 0.4, len: 6.2, w: 1.54, str: 0.66 },
    ],
  },
  {
    x: 18.6,
    z: -12.2,
    h: 2.92,
    rx: 6.8,
    rz: 4.8,
    angle: 0.2,
    concavity: 1.42,
    faceCount: 3,
    facePhase: -0.6,
    arms: [{ angle: -2.7, len: 6.0, w: 1.5, str: 0.66 }],
  },

  // Subtle low foreground glacial moraine ridges (frame bottom corners smoothly in panoramic zoom-out)
  {
    x: -13.5,
    z: 4.6,
    h: 0.84,
    rx: 4.2,
    rz: 2.5,
    angle: 0.32,
    concavity: 1.15,
    faceCount: 3,
    facePhase: 0.2,
    arms: [{ angle: -0.45, len: 3.6, w: 1.05, str: 0.5 }],
  },
  {
    x: -7.8,
    z: 5.1,
    h: 0.54,
    rx: 3.6,
    rz: 2.2,
    angle: -0.25,
    concavity: 1.12,
    faceCount: 3,
    facePhase: -0.4,
    arms: [{ angle: 0.38, len: 2.8, w: 0.92, str: 0.44 }],
  },
  {
    x: 8.2,
    z: 5.0,
    h: 0.58,
    rx: 3.8,
    rz: 2.3,
    angle: 0.3,
    concavity: 1.12,
    faceCount: 3,
    facePhase: 0.6,
    arms: [{ angle: -2.6, len: 2.9, w: 0.95, str: 0.45 }],
  },
  {
    x: 14.0,
    z: 4.5,
    h: 0.88,
    rx: 4.3,
    rz: 2.6,
    angle: -0.34,
    concavity: 1.16,
    faceCount: 3,
    facePhase: -0.2,
    arms: [{ angle: -2.5, len: 3.7, w: 1.08, str: 0.5 }],
  },
];

/** Evaluates a sharp-crested, faceted, eroded natural alpine mountain massif */
function evalArchetypeMountain(
  x: number,
  z: number,
  pk: Vec3,
  arch: MountainArchetype
): number {
  const relX = x - pk.x;
  const relZ = z - pk.z;
  const maxReach = Math.max(arch.rx, arch.rz) * 2.15;
  if (Math.abs(relX) > maxReach || Math.abs(relZ) > maxReach) return 0;

  const ca = Math.cos(arch.axisAngle);
  const sa = Math.sin(arch.axisAngle);
  const lx = relX * ca - relZ * sa;
  const lz = relX * sa + relZ * ca;

  const radial = Math.hypot(relX, relZ);
  const warpMask = smoothstep(0.06, 0.72, radial);
  const wx = (fbm2D(x * 0.62 + 2.3, z * 0.62 - 4.1, 3) - 0.5) * 0.62 * warpMask;
  const wz = (fbm2D(x * 0.62 - 6.7, z * 0.62 + 3.4, 3) - 0.5) * 0.62 * warpMask;

  // Directional tectonic cliff asymmetry (one side steeper rock face, opposite side longer sweeping glacial apron!)
  const az = Math.atan2(relZ, relX);
  const cliffFactor = 1.0 + Math.cos(az - arch.cliffAngle) * arch.cliffSteepness * warpMask;

  // Faceted pyramidal alpine arête modulation (creates real sharp ridges between broad concave faces!)
  const facetWave = Math.abs(Math.sin(az * arch.faceCount * 0.5 + arch.facePhase));
  // Lower effective radius between arêtes -> sharp ribs protrude outward while faces curve inward like the Matterhorn!
  const facetScale = 1.0 - arch.faceSharpness * (1.0 - Math.pow(facetWave, 0.72)) * warpMask;

  const dx = (lx + wx - arch.leanX * Math.min(1, radial * 0.75)) / (arch.rx * facetScale / cliffFactor);
  const dz = (lz + wz - arch.leanZ * Math.min(1, radial * 0.75)) / (arch.rz * facetScale / Math.sqrt(cliffFactor));
  const coreDist = Math.sqrt(dx * dx + dz * dz);

  // Sweeping concave glacial profile (sharper summit crest flaring gently into wide moraine slopes)
  let h = coreDist < 1.0 ? pk.y * Math.pow(1.0 - coreDist, arch.concavity) : 0;

  // Add long sweeping curved arête spurs (blended with polynomial smax so spurs fuse naturally like real tectonics)
  for (let i = 0; i < arch.arms.length; i += 1) {
    const arm = arch.arms[i];
    const caArm = Math.cos(arm.angle);
    const saArm = Math.sin(arm.angle);
    const along = relX * caArm + relZ * saArm;
    if (along <= -0.06 || along >= arm.length) continue;
    const tAlong = clamp(along / arm.length, 0, 1);
    const curveShift = Math.sin(tAlong * Math.PI) * arm.curve * 0.48;
    const perp = -relX * saArm + relZ * caArm - curveShift;
    const cross = Math.abs(perp) / (arm.width * (1.0 + tAlong * 0.78));
    if (cross >= 1.0) continue;
    // Sharp knife-edge arête crest descending smoothly along the spur
    const armH =
      pk.y *
      arm.strength *
      Math.pow(1.0 - tAlong, 1.15) *
      Math.pow(1.0 - cross, arm.sharpness);
    h = smax(h, armH, 0.08 * pk.y);
  }

  // Add secondary crag buttresses / twin summits unique to this mountain
  for (let i = 0; i < arch.shoulders.length; i += 1) {
    const sh = arch.shoulders[i];
    const rdx = relX - sh.dx;
    const rdz = relZ - sh.dz;
    const cSh = Math.cos(sh.angle);
    const sSh = Math.sin(sh.angle);
    const slx = rdx * cSh - rdz * sSh;
    const slz = rdx * sSh + rdz * cSh;
    const sd = Math.hypot(slx / sh.rx, slz / sh.rz);
    if (sd < 1.0) {
      const shH = pk.y * sh.hRatio * Math.pow(1.0 - sd, 1.32);
      h = smax(h, shH, 0.07 * pk.y);
    }
  }

  // Carve authentic concave glacial cirque bowl (holds luminous snow amphitheater)
  if (h > 0.04) {
    const cd = Math.hypot(relX - arch.cirque.dx, relZ - arch.cirque.dz) / arch.cirque.radius;
    if (cd < 1.0) {
      const carve = Math.pow(1.0 - cd * cd, 1.55) * arch.cirque.depth * pk.y;
      const summitProtect = smoothstep(0.12, 0.45, radial);
      h = Math.max(0.02, h - carve * summitProtect);
    }
  }

  // Multi-scale ridged alpine rock erosion + radial downhill hydraulic snow-couloir fluting!
  if (h > 0.02) {
    const detailMask = smoothstep(0.05, 0.34, radial);
    const ridgeNoise = ridgedFbm(x * 0.95 + pk.x * 0.55, z * 0.95 - pk.z * 0.7, 5);
    // Downhill radial couloir fluting (carves subtle converging chutes running down from the summit ridge!)
    const fluteCoord = az * 5.5 + fbm2D(x * 1.1, z * 1.1, 2) * 2.4;
    const flute = 1.0 - Math.abs(Math.sin(fluteCoord)) * 0.75;
    const fineCrag = ridgedFbm(x * 2.45 - 3.8, z * 2.45 + 6.1, 3);
    const erosion =
      (ridgeNoise - 0.38) * arch.cragStrength +
      (flute - 0.52) * arch.fluteStrength * smoothstep(0.18, 0.85, radial) +
      (fineCrag - 0.44) * 0.11;
    h = Math.max(0.0, h * (1.0 + erosion * detailMask));
  }

  return h;
}

/** Evaluates a surrounding / distant panoramic alpine massif */
function evalPanoramicMassif(x: number, z: number, m: PanoramicMassifSpec): number {
  const relX = x - m.x;
  const relZ = z - m.z;
  const maxR = Math.max(m.rx, m.rz) * 1.9;
  if (Math.abs(relX) > maxR || Math.abs(relZ) > maxR) return 0;

  const ca = Math.cos(m.angle);
  const sa = Math.sin(m.angle);
  const lx = relX * ca - relZ * sa;
  const lz = relX * sa + relZ * ca;
  const wx = (fbm2D(x * 0.34 + 1.5, z * 0.34 - 2.2, 2) - 0.5) * 0.95;
  const wz = (fbm2D(x * 0.34 - 3.8, z * 0.34 + 1.9, 2) - 0.5) * 0.95;

  const az = Math.atan2(relZ, relX);
  const facet = 1.0 - 0.24 * (1.0 - Math.abs(Math.sin(az * m.faceCount * 0.5 + m.facePhase)));
  const d = Math.hypot((lx + wx) / (m.rx * facet), (lz + wz) / (m.rz * facet));
  let h = d < 1.0 ? m.h * Math.pow(1.0 - d, m.concavity) : 0;

  for (let i = 0; i < m.arms.length; i += 1) {
    const arm = m.arms[i];
    const caA = Math.cos(arm.angle);
    const saA = Math.sin(arm.angle);
    const along = relX * caA + relZ * saA;
    if (along <= 0 || along >= arm.len) continue;
    const tA = along / arm.len;
    const perp = Math.abs(-relX * saA + relZ * caA) / (arm.w * (1.0 + tA * 0.65));
    if (perp >= 1.0) continue;
    const ah = m.h * arm.str * Math.pow(1.0 - tA, 1.1) * Math.pow(1.0 - perp, 1.4);
    h = smax(h, ah, 0.08 * m.h);
  }

  if (h > 0.03) {
    const detail = ridgedFbm(x * 0.58 + m.x * 0.14, z * 0.58, 4);
    h = Math.max(0, h * (0.8 + detail * 0.48));
  }
  return h;
}

/** Smooth non-linear spacing concentrating mesh density across the U12-U18 massif while spanning the vast horizon */
function buildNonUniformAxis(
  count: number,
  coreMin: number,
  coreMax: number,
  worldMin: number,
  worldMax: number,
  coreFraction: number
): number[] {
  const coords: number[] = [];
  const leftCount = Math.round(count * ((1 - coreFraction) * 0.5));
  const rightCount = leftCount;
  const coreCount = count - leftCount - rightCount;

  for (let i = 0; i < leftCount; i += 1) {
    const u = i / leftCount;
    const inv = 1 - u;
    const eased = 1 - inv * inv * 0.72 - inv * 0.28;
    coords.push(lerp(worldMin, coreMin, eased));
  }
  for (let i = 0; i < coreCount; i += 1) {
    const u = i / Math.max(1, coreCount - 1);
    coords.push(lerp(coreMin, coreMax, u));
  }
  for (let i = 1; i <= rightCount; i += 1) {
    const u = i / rightCount;
    const eased = u * u * 0.72 + u * 0.28;
    coords.push(lerp(coreMax, worldMax, eased));
  }
  return coords;
}

/** Binary-search bilinear heightfield sampler for exact heightfield ray-marched cast shadows! */
function findSpan(axis: number[], val: number): number {
  let lo = 0;
  let hi = axis.length - 2;
  if (val <= axis[0]) return 0;
  if (val >= axis[axis.length - 1]) return hi;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (axis[mid] <= val) {
      if (axis[mid + 1] >= val) return mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.max(0, Math.min(axis.length - 2, lo));
}

function sampleHeightBilinear(
  heights: Float32Array,
  xAxis: number[],
  zAxis: number[],
  cols: number,
  rows: number,
  wx: number,
  wz: number
): number {
  if (wx <= xAxis[0] || wx >= xAxis[cols - 1] || wz <= zAxis[0] || wz >= zAxis[rows - 1]) {
    return 0;
  }
  const ix = findSpan(xAxis, wx);
  const iz = findSpan(zAxis, wz);
  const tx = clamp((wx - xAxis[ix]) / Math.max(1e-5, xAxis[ix + 1] - xAxis[ix]), 0, 1);
  const tz = clamp((wz - zAxis[iz]) / Math.max(1e-5, zAxis[iz + 1] - zAxis[iz]), 0, 1);

  const h00 = heights[iz * cols + ix];
  const h10 = heights[iz * cols + ix + 1];
  const h01 = heights[(iz + 1) * cols + ix];
  const h11 = heights[(iz + 1) * cols + ix + 1];

  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return hx0 + (hx1 - hx0) * tz;
}

let cachedHighResTerrain: HighResAlpineTerrain | null = null;

export function getHighResAlpineTerrain(): HighResAlpineTerrain {
  if (cachedHighResTerrain) return cachedHighResTerrain;

  const seasonSummits = U12_TO_U18_SEASONS.map(seasonWorldPos);

  // 276 x 148 = 40,848 vertices (< 65,535 Uint16 limit) = ~80,800 high-resolution alpine triangles!
  const cols = 276;
  const rows = 148;

  // Concentrate ~68% of X vertices across the U12–U18 corridor (-6.8 .. +6.8), extending panoramically to ±23.5
  const xAxis = buildNonUniformAxis(cols, -6.8, 6.8, -23.5, 23.5, 0.68);
  const zAxis: number[] = [];
  const backRows = 42;
  const coreRows = 82;
  const frontRows = rows - backRows - coreRows;
  for (let i = 0; i < backRows; i += 1) {
    const u = i / backRows;
    const inv = 1 - u;
    const eased = 1 - (inv * inv * 0.74 + inv * 0.26);
    zAxis.push(lerp(-18.0, -2.75, eased));
  }
  for (let i = 0; i < coreRows; i += 1) {
    const u = i / (coreRows - 1);
    zAxis.push(lerp(-2.75, 2.85, u));
  }
  for (let i = 1; i <= frontRows; i += 1) {
    const u = i / frontRows;
    const eased = u * u * 0.72 + u * 0.28;
    zAxis.push(lerp(2.85, 7.8, eased));
  }

  const totalVerts = cols * rows;
  const heights = new Float32Array(totalVerts);
  const heroFocusArr = new Float32Array(totalVerts);
  const crestGlowArr = new Float32Array(totalVerts);
  const peakTagArr = new Float32Array(totalVerts);

  // Pass 1: Synthesize unified continuous alpine heightfield (connected hero massif + sweeping panoramic ranges)
  for (let iz = 0; iz < rows; iz += 1) {
    const z = zAxis[iz];
    const zWorldFade =
      smoothstep(-18.0, -14.2, z) * (1.0 - smoothstep(5.4, 7.8, z));

    for (let ix = 0; ix < cols; ix += 1) {
      const x = xAxis[ix];
      const idx = iz * cols + ix;
      const xWorldFade =
        smoothstep(-23.5, -18.8, x) * (1.0 - smoothstep(18.8, 23.5, x));
      const worldFade = xWorldFade * zWorldFade;

      // Evaluate Hero U12–U18 connected alpine mountain range
      let heroH = 0;
      let heroBest = 0;
      let ownerIdx = -1;

      if (x > -8.6 && x < 8.6 && z > -4.0 && z < 4.2) {
        for (let s = 0; s < U12_TO_U18_SEASONS.length; s += 1) {
          const h = evalArchetypeMountain(x, z, seasonSummits[s], SEASON_ARCHETYPES[s]);
          if (h > heroBest) {
            heroBest = h;
            ownerIdx = s;
          }
          // Smooth polynomial union so neighboring peaks interlock into genuine glacial cols & saddles!
          heroH = heroH === 0 ? h : smax(heroH, h, 0.14);
        }
      }

      // Gently sculpt dramatic alpine passes (cols) between peaks so every summit silhouette reads unmistakably
      if (heroH > 0.08 && ownerIdx >= 0) {
        for (let s = 0; s < seasonSummits.length - 1; s += 1) {
          const midX = (seasonSummits[s].x + seasonSummits[s + 1].x) * 0.5;
          const midZ = (seasonSummits[s].z + seasonSummits[s + 1].z) * 0.5;
          const isCovidCol = s === 5 || s === 6;
          const colDx = (x - midX) / (isCovidCol ? 0.54 : 0.44);
          const colDz = (z - midZ) / (isCovidCol ? 1.35 : 1.15);
          const colD = colDx * colDx + colDz * colDz;
          if (colD < 1.0) {
            const lowerPk = Math.min(seasonSummits[s].y, seasonSummits[s + 1].y);
            const cap = lowerPk * (isCovidCol ? 0.28 : 0.56);
            const colBlend = Math.pow(1.0 - colD, 1.35);
            if (heroH > cap) {
              heroH = lerp(heroH, cap, colBlend * (isCovidCol ? 0.72 : 0.58));
            }
          }
        }
      }

      // Evaluate panoramic flanking & distant mountain cordillera
      let panH = 0;
      for (let m = 0; m < PANORAMIC_MASSIFS.length; m += 1) {
        const h = evalPanoramicMassif(x, z, PANORAMIC_MASSIFS[m]);
        if (h > 0) {
          panH = panH === 0 ? h : smax(panH, h, 0.18);
        }
      }

      // Subtle rocky glacial valley floor & moraine ripples connecting the whole terrain continuously
      const floorBed =
        (ridgedFbm(x * 0.28 + 4.1, z * 0.28 - 2.9, 3) * 0.18 +
          fbm2D(x * 0.65, z * 0.65, 2) * 0.06) *
        worldFade;

      // Clear a natural glacial valley separating the foreground U12-U18 massif from the mid-back range
      const corridorMaskX =
        smoothstep(-7.2, -5.6, x) * (1.0 - smoothstep(5.6, 7.2, x));
      const corridorMaskZ =
        smoothstep(-3.4, -1.9, z) * (1.0 - smoothstep(2.0, 3.4, z));
      const inCorridor = corridorMaskX * corridorMaskZ;

      const effectivePanH = panH * (1.0 - inCorridor * 0.86);
      const peakUnion = smax(heroH, effectivePanH, 0.12);
      let finalH =
        peakUnion + floorBed * (1.0 - smoothstep(0.08, 0.85, peakUnion));
      finalH *= worldFade;

      heights[idx] = finalH;

      // Optical Depth-of-Field focus mask: 1.0 across U12-U18 massif, smoothly falling to 0.0 on surrounding/distant ranges
      const heroDom = heroH > 0.05 ? smoothstep(0.04, 0.34, heroH) : 0;
      const focusWeight = clamp(
        Math.max(inCorridor * 0.94, heroDom * corridorMaskX * smoothstep(-3.2, -1.7, z)),
        0,
        1
      );
      heroFocusArr[idx] = focusWeight;

      // Refined alpenglow weight strictly on the upper sunlit snow crests of the 4 Yr-2 progression summits
      if (ownerIdx >= 0 && heroH >= effectivePanH * 0.85 && heroH > 0.06) {
        const sObj = U12_TO_U18_SEASONS[ownerIdx];
        const peakDist = Math.hypot(x - seasonSummits[ownerIdx].x, z - seasonSummits[ownerIdx].z);
        const crestProximity = 1.0 - smoothstep(0.18, 1.55, peakDist);
        crestGlowArr[idx] = sObj.isYr2Crest
          ? clamp(
              crestProximity *
                smoothstep(0.32, 0.88, finalH / Math.max(0.45, seasonSummits[ownerIdx].y)),
              0,
              1
            )
          : 0;
        peakTagArr[idx] = sObj.isCovidGap ? -2.0 : ownerIdx;
      } else {
        crestGlowArr[idx] = 0;
        peakTagArr[idx] = -1.0;
      }
    }
  }

  // Pass 2: Exact Summit Crown Pinning (preserves sharp arête silhouettes while pinning each summit to its exact elevation)
  for (let s = 0; s < U12_TO_U18_SEASONS.length; s += 1) {
    const target = seasonSummits[s];
    let bestIx = 0;
    let bestIz = 0;
    let bestD = Infinity;
    for (let iz = 1; iz < rows - 1; iz += 1) {
      const dz = zAxis[iz] - target.z;
      if (Math.abs(dz) > 0.45) continue;
      for (let ix = 1; ix < cols - 1; ix += 1) {
        const dx = xAxis[ix] - target.x;
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          bestIx = ix;
          bestIz = iz;
        }
      }
    }

    const curH = heights[bestIz * cols + bestIx];
    const delta = target.y - curH;
    const pinRadius = U12_TO_U18_SEASONS[s].isCovidGap ? 0.46 : 0.56;

    for (let iz = Math.max(1, bestIz - 12); iz <= Math.min(rows - 2, bestIz + 12); iz += 1) {
      for (let ix = Math.max(1, bestIx - 12); ix <= Math.min(cols - 2, bestIx + 12); ix += 1) {
        const d = Math.hypot(xAxis[ix] - target.x, zAxis[iz] - target.z);
        if (d >= pinRadius) continue;
        const idx = iz * cols + ix;
        const w = Math.pow(1.0 - d / pinRadius, 1.55);
        let h = Math.max(0.02, heights[idx] + delta * w);
        const slopeCeiling = target.y - d * (U12_TO_U18_SEASONS[s].isCovidGap ? 0.54 : 0.46);
        if (d > 0.01 && h > slopeCeiling) {
          h = lerp(h, slopeCeiling, 0.9);
        }
        heights[idx] = h;
      }
    }
    heights[bestIz * cols + bestIx] = target.y;
    seasonSummits[s] = {
      x: xAxis[bestIx],
      y: target.y,
      z: zAxis[bestIz],
    };
  }

  // Normalize sun direction for exact heightfield cast shadows
  const sLen = Math.hypot(ALPINE_SUN_DIR[0], ALPINE_SUN_DIR[1], ALPINE_SUN_DIR[2]);
  const sdx = ALPINE_SUN_DIR[0] / sLen;
  const sdy = ALPINE_SUN_DIR[1] / sLen;
  const sdz = ALPINE_SUN_DIR[2] / sLen;

  // Pass 3: Compute Smooth Normals, Laplacian Couloir Curvature, Multi-Scale Horizon AO & Ray-Marched Cast Shadows!
  const vertices = new Float32Array(totalVerts * 12);

  for (let iz = 0; iz < rows; iz += 1) {
    const z = zAxis[iz];
    const izPrev = Math.max(0, iz - 1);
    const izNext = Math.min(rows - 1, iz + 1);
    const dzSpan = Math.max(0.001, zAxis[izNext] - zAxis[izPrev]);

    for (let ix = 0; ix < cols; ix += 1) {
      const x = xAxis[ix];
      const idx = iz * cols + ix;
      const y = heights[idx];
      const ixPrev = Math.max(0, ix - 1);
      const ixNext = Math.min(cols - 1, ix + 1);
      const dxSpan = Math.max(0.001, xAxis[ixNext] - xAxis[ixPrev]);

      const hL = heights[iz * cols + ixPrev];
      const hR = heights[iz * cols + ixNext];
      const hD = heights[izPrev * cols + ix];
      const hU = heights[izNext * cols + ix];

      const dydx = (hR - hL) / dxSpan;
      const dydz = (hU - hD) / dzSpan;
      let nx = -dydx;
      let ny = 1.0;
      let nz = -dydz;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      // Multi-scale Laplacian curvature (cavity > 0 in snow-trapping couloirs/cirques, < 0 on exposed rock arêtes!)
      const hLD = heights[izPrev * cols + ixPrev];
      const hRD = heights[izPrev * cols + ixNext];
      const hLU = heights[izNext * cols + ixPrev];
      const hRU = heights[izNext * cols + ixNext];
      const avgNear = (hL + hR + hD + hU) * 0.25;
      const avgDiag = (hLD + hRD + hLU + hRU) * 0.25;
      const stepAvg = Math.max(0.04, (dxSpan + dzSpan) * 0.25);
      const lapNear = (avgNear * 0.65 + avgDiag * 0.35 - y) / stepAvg;

      // Wider curvature ring for broad cirque bowls & valley troughs
      const ixW1 = Math.max(0, ix - 3);
      const ixW2 = Math.min(cols - 1, ix + 3);
      const izW1 = Math.max(0, iz - 3);
      const izW2 = Math.min(rows - 1, iz + 3);
      const avgWide =
        (heights[iz * cols + ixW1] +
          heights[iz * cols + ixW2] +
          heights[izW1 * cols + ix] +
          heights[izW2 * cols + ix]) *
        0.25;
      const lapWide = (avgWide - y) / Math.max(0.12, stepAvg * 3.0);

      const cavity = clamp(lapNear * 1.95 + lapWide * 1.45, -1.0, 1.0);

      // Multi-scale Ambient Occlusion (valleys & deep cirques darken naturally; sunlit ridges stay airy)
      const ao = clamp(
        1.0 - Math.max(0, lapWide) * 0.85 - Math.max(0, lapNear) * 0.38 - (1.0 - smoothstep(0.02, 0.55, y)) * 0.16,
        0.38,
        1.0
      );

      // True Heightfield Ray-Marched Cast Shadows from peaks & arêtes!
      let sunVis = 1.0;
      if (y > 0.005) {
        let maxBlock = 0;
        let marchT = 0.18;
        for (let st = 0; st < 18; st += 1) {
          const sx = x + sdx * marchT;
          const sz = z + sdz * marchT;
          const rayY = y + sdy * marchT + 0.018;
          if (rayY > 3.6) break;
          const terrH = sampleHeightBilinear(heights, xAxis, zAxis, cols, rows, sx, sz);
          const diff = terrH - rayY;
          if (diff > 0) {
            const penumbra = clamp((diff / (0.11 + marchT * 0.065)) * 1.15, 0, 1);
            if (penumbra > maxBlock) maxBlock = penumbra;
            if (maxBlock >= 0.98) break;
          }
          marchT += 0.19 + st * 0.042;
        }
        sunVis = 1.0 - maxBlock;
      }

      const base = idx * 12;
      vertices[base] = x;
      vertices[base + 1] = y;
      vertices[base + 2] = z;
      vertices[base + 3] = nx;
      vertices[base + 4] = ny;
      vertices[base + 5] = nz;
      vertices[base + 6] = cavity;
      vertices[base + 7] = heroFocusArr[idx];
      vertices[base + 8] = crestGlowArr[idx];
      vertices[base + 9] = peakTagArr[idx];
      vertices[base + 10] = sunVis;
      vertices[base + 11] = ao;
    }
  }

  // Pass 4: Adaptive-Diagonal Triangle Index Buffer (aligns edges along sharp alpine arêtes!)
  const numQuads = (cols - 1) * (rows - 1);
  const indices = new Uint16Array(numQuads * 6);
  let ptr = 0;

  for (let iz = 0; iz < rows - 1; iz += 1) {
    for (let ix = 0; ix < cols - 1; ix += 1) {
      const i00 = iz * cols + ix;
      const i10 = i00 + 1;
      const i01 = i00 + cols;
      const i11 = i01 + 1;

      const diagA = Math.abs(heights[i00] - heights[i11]);
      const diagB = Math.abs(heights[i10] - heights[i01]);

      if (diagA >= diagB) {
        indices[ptr++] = i00;
        indices[ptr++] = i10;
        indices[ptr++] = i11;
        indices[ptr++] = i00;
        indices[ptr++] = i11;
        indices[ptr++] = i01;
      } else {
        indices[ptr++] = i00;
        indices[ptr++] = i10;
        indices[ptr++] = i01;
        indices[ptr++] = i10;
        indices[ptr++] = i11;
        indices[ptr++] = i01;
      }
    }
  }

  // Sample terrain surface path across the U12-U18 summits (for subtle telemetry reference)
  const heroRidgeline: Vec3[] = [];
  for (let s = 0; s < U12_TO_U18_SEASONS.length - 1; s += 1) {
    const pA = seasonSummits[s];
    const pB = seasonSummits[s + 1];
    const steps = 8;
    for (let st = 0; st < steps; st += 1) {
      const u = st / steps;
      const wx = lerp(pA.x, pB.x, u);
      const wz = lerp(pA.z, pB.z, u);
      const wy =
        st === 0
          ? pA.y
          : sampleHeightBilinear(heights, xAxis, zAxis, cols, rows, wx, wz) + 0.025;
      heroRidgeline.push({ x: wx, y: wy, z: wz });
    }
  }
  heroRidgeline.push(seasonSummits[seasonSummits.length - 1]);

  // Luminous Yr-2 summit ascent arc gliding cleanly above #4 -> #3 -> #2 -> #1
  const crestPoints = U12_TO_U18_SEASONS.filter((s) => s.isYr2Crest).map((s) => {
    const p = seasonSummits[s.index];
    return { x: p.x, y: p.y + 0.065, z: p.z };
  });
  const crestRibbon = catmullRom3D(crestPoints, 16);

  const cohortPoints = U12_TO_U18_SEASONS.slice(0, 6)
    .map(cohortWorldPos)
    .filter((p): p is Vec3 => p !== null);
  const cohortSpine = catmullRom3D(cohortPoints, 8);

  const covidBridge: [Vec3, Vec3, Vec3] = [
    seasonSummits[5],
    seasonSummits[6],
    seasonSummits[7],
  ];

  cachedHighResTerrain = {
    cols,
    rows,
    vertices,
    indices,
    indexCount: ptr,
    seasonSummits,
    heroRidgeline,
    crestRibbon,
    cohortSpine,
    covidBridge,
    u18CohortSummit: cohortWorldPos(U12_TO_U18_SEASONS[7]),
  };

  return cachedHighResTerrain;
}
