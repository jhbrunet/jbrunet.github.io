import { U12_TO_U18_SEASONS, type ProgressionSeasonNode } from './u12ToU18ProgressionData';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface MountainTriangle {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  centroid: Vec3;
  normal: Vec3;
  /** Normalized altitude of centroid [0..1+] */
  altitude: number;
  /** Peak index 0..7 for hero range, -1 for surrounding ranges */
  seasonIndex: number;
  /** Whether triangle belongs to a Yr-2 crest mountain (#4, #3, #2, #1) */
  isCrestPeak: boolean;
  /** Whether triangle belongs to the 2020-21 COVID 0-starts peak */
  isCovidPeak: boolean;
  /** Distance-based atmospheric fade hint [0..1] */
  rangeBand: 'hero' | 'flank' | 'back' | 'far' | 'front';
}

export interface RidgeEdge {
  a: Vec3;
  b: Vec3;
  mid: Vec3;
  seasonIndex: number;
  isCrestPeak: boolean;
  isCovidPeak: boolean;
  emphasis: number;
}

export interface RangeMeshGroup {
  id: string;
  band: 'hero' | 'flank' | 'back' | 'far' | 'front';
  centroid: Vec3;
  triangles: MountainTriangle[];
  ridgeEdges: RidgeEdge[];
}

export interface AlpineWorldGeometry {
  heroGroup: RangeMeshGroup;
  surroundingGroups: RangeMeshGroup[];
  seasonSummits: Vec3[];
  heroRidgeline: Vec3[];
  crestRibbon: Vec3[];
  cohortSpine: Vec3[];
  covidBridge: [Vec3, Vec3, Vec3];
  u18CohortSummit: Vec3 | null;
}

export const SEASON_X_START = -3.85;
export const SEASON_X_STEP = 1.1;
export const MAX_PEAK_HEIGHT = 2.75;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function seasonWorldPos(season: ProgressionSeasonNode): Vec3 {
  const x = SEASON_X_START + season.index * SEASON_X_STEP;
  const y = season.elevation * MAX_PEAK_HEIGHT;
  const z = season.isYr2Crest ? 0.24 : season.isCovidGap ? 0.04 : -0.08;
  return { x, y, z };
}

export function cohortWorldPos(season: ProgressionSeasonNode): Vec3 | null {
  if (season.cohortElevation === null) return null;
  const x = SEASON_X_START + season.index * SEASON_X_STEP;
  const y = season.cohortElevation * MAX_PEAK_HEIGHT * 0.92;
  return { x, y, z: -0.92 };
}

/** Deterministic alpine rock facet micro-noise */
function alpineCrag(x: number, z: number): number {
  const s1 = Math.sin(x * 2.13 + z * 1.71);
  const s2 = Math.cos(x * 4.27 - z * 3.19);
  const s3 = Math.sin(x * 1.17 - z * 2.83 + 0.8);
  return (s1 * 0.5 + s2 * 0.3 + s3 * 0.2);
}

/** Crisp pyramidal alpine peak falloff with natural 4-arête ridgelines */
function peakElevation(
  x: number,
  z: number,
  px: number,
  pz: number,
  height: number,
  rx: number,
  rz: number,
  sharpness = 1.24
): number {
  const dx = (x - px) / rx;
  const dz = (z - pz) / rz;
  // Adding a touch of |dx*dz| creates crisp diamond alpine arête ribs instead of blobby cones
  const dist = Math.sqrt(dx * dx + dz * dz + 0.26 * Math.abs(dx * dz));
  if (dist >= 1) return 0;
  return height * Math.pow(1 - dist, sharpness);
}

function computeTriangleNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const uz = b.z - a.z;
  const vx = c.x - a.x;
  const vy = c.y - a.y;
  const vz = c.z - a.z;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  // Ensure normal faces upward (+y)
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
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

interface SurroundingPeakSpec {
  x: number;
  z: number;
  h: number;
  rx: number;
  rz: number;
  sharp?: number;
}

function buildTerrainGridGroup(
  id: string,
  band: 'flank' | 'back' | 'far' | 'front',
  xCoords: number[],
  zCoords: number[],
  peaks: SurroundingPeakSpec[],
  cragAmp: number
): RangeMeshGroup {
  const nx = xCoords.length;
  const nz = zCoords.length;
  const grid: Vec3[][] = [];

  for (let iz = 0; iz < nz; iz += 1) {
    const row: Vec3[] = [];
    const zBase = zCoords[iz];
    const zEdgeFade =
      iz === 0 || iz === nz - 1 ? 0 : iz === 1 || iz === nz - 2 ? 0.65 : 1;
    for (let ix = 0; ix < nx; ix += 1) {
      const xBase = xCoords[ix];
      const xEdgeFade = ix === 0 || ix === nx - 1 ? 0 : 1;
      const edgeFade = xEdgeFade * zEdgeFade;

      // Slight organic horizontal jitter on interior vertices for authentic rock triangulation
      const jitterScale = edgeFade > 0.8 ? 1 : 0;
      const x = xBase + Math.sin(ix * 3.7 + iz * 2.1) * 0.14 * jitterScale;
      const z = zBase + Math.cos(ix * 2.3 - iz * 4.1) * 0.11 * jitterScale;

      let y = 0;
      for (let p = 0; p < peaks.length; p += 1) {
        const pk = peaks[p];
        const h = peakElevation(x, z, pk.x, pk.z, pk.h, pk.rx, pk.rz, pk.sharp ?? 1.2);
        if (h > y) y = h;
      }

      if (y > 0.04) {
        y = Math.max(0, y + alpineCrag(x * 0.8, z * 0.8) * cragAmp * Math.min(1, y * 0.7));
      }
      y *= edgeFade;
      row.push({ x, y, z });
    }
    grid.push(row);
  }

  // Snap closest interior vertex to each exact peak summit so distant silhouettes are razor crisp
  for (const pk of peaks) {
    let bestIz = -1;
    let bestIx = -1;
    let bestD = Infinity;
    for (let iz = 1; iz < nz - 1; iz += 1) {
      for (let ix = 1; ix < nx - 1; ix += 1) {
        const v = grid[iz][ix];
        const d = Math.hypot(v.x - pk.x, v.z - pk.z);
        if (d < bestD) {
          bestD = d;
          bestIz = iz;
          bestIx = ix;
        }
      }
    }
    if (bestIz >= 0 && bestIx >= 0) {
      grid[bestIz][bestIx] = { x: pk.x, y: pk.h, z: pk.z };
    }
  }

  const triangles: MountainTriangle[] = [];
  const ridgeEdges: RidgeEdge[] = [];
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;

  const pushTri = (a: Vec3, b: Vec3, c: Vec3) => {
    // Skip completely flat zero-height valley triangles
    if (a.y <= 0.01 && b.y <= 0.01 && c.y <= 0.01) return;
    const centroid: Vec3 = {
      x: (a.x + b.x + c.x) / 3,
      y: (a.y + b.y + c.y) / 3,
      z: (a.z + b.z + c.z) / 3,
    };
    const normal = computeTriangleNormal(a, b, c);
    triangles.push({
      a,
      b,
      c,
      centroid,
      normal,
      altitude: clamp(centroid.y / MAX_PEAK_HEIGHT, 0, 1.4),
      seasonIndex: -1,
      isCrestPeak: false,
      isCovidPeak: false,
      rangeBand: band,
    });
    sumX += centroid.x;
    sumY += centroid.y;
    sumZ += centroid.z;
  };

  for (let iz = 0; iz < nz - 1; iz += 1) {
    for (let ix = 0; ix < nx - 1; ix += 1) {
      const v00 = grid[iz][ix];
      const v10 = grid[iz][ix + 1];
      const v01 = grid[iz + 1][ix];
      const v11 = grid[iz + 1][ix + 1];

      if ((ix + iz) % 2 === 0) {
        pushTri(v00, v10, v11);
        pushTri(v00, v11, v01);
      } else {
        pushTri(v00, v10, v01);
        pushTri(v10, v11, v01);
      }
    }
  }

  // Extract main spine ridge edges along middle Z row for crisp distant ridgeline silhouettes
  const spineRow = Math.floor(nz * 0.5);
  for (let ix = 0; ix < nx - 1; ix += 1) {
    const a = grid[spineRow][ix];
    const b = grid[spineRow][ix + 1];
    if (a.y > 0.12 || b.y > 0.12) {
      ridgeEdges.push({
        a,
        b,
        mid: { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, z: (a.z + b.z) * 0.5 },
        seasonIndex: -1,
        isCrestPeak: false,
        isCovidPeak: false,
        emphasis: 0.45,
      });
    }
  }

  const count = Math.max(1, triangles.length);
  return {
    id,
    band,
    centroid: { x: sumX / count, y: sumY / count, z: sumZ / count },
    triangles,
    ridgeEdges,
  };
}

function buildHeroU12ToU18Range(): {
  heroGroup: RangeMeshGroup;
  seasonSummits: Vec3[];
  heroRidgeline: Vec3[];
} {
  const seasonSummits = U12_TO_U18_SEASONS.map(seasonWorldPos);

  // Higher-resolution X columns: outer flanks + summit + intermediate shoulders + V-saddles
  const xCoords: number[] = [-5.2, -4.55];
  for (let i = 0; i < seasonSummits.length; i += 1) {
    const sx = seasonSummits[i].x;
    if (i === 0) {
      xCoords.push(sx - 0.34);
    }
    xCoords.push(sx);
    if (i < seasonSummits.length - 1) {
      const nx = seasonSummits[i + 1].x;
      xCoords.push(sx + (nx - sx) * 0.33);
      xCoords.push(sx + (nx - sx) * 0.5);
      xCoords.push(sx + (nx - sx) * 0.67);
    } else {
      xCoords.push(sx + 0.34);
    }
  }
  xCoords.push(4.55, 5.2);

  // Sculpted Z rows for multi-faceted alpine spurs from rear valley through main arête to front foothills
  const zCoords: number[] = [-1.95, -1.35, -0.78, -0.32, -0.06, 0.24, 0.58, 1.02, 1.48, 1.95];

  const nx = xCoords.length;
  const nz = zCoords.length;
  const grid: Vec3[][] = [];
  const ownerGrid: number[][] = [];

  for (let iz = 0; iz < nz; iz += 1) {
    const row: Vec3[] = [];
    const ownerRow: number[] = [];
    const zBase = zCoords[iz];
    const isOuterZ = iz === 0 || iz === nz - 1;

    for (let ix = 0; ix < nx; ix += 1) {
      const xBase = xCoords[ix];
      const isOuterX = ix === 0 || ix === nx - 1;
      const isBorder = isOuterX || isOuterZ;

      let bestY = 0;
      let ownerIdx = -1;
      let secondY = 0;

      for (let s = 0; s < U12_TO_U18_SEASONS.length; s += 1) {
        const season = U12_TO_U18_SEASONS[s];
        const pk = seasonSummits[s];
        // Sculpted Matterhorn-inspired footprints: narrower base on COVID 0 peak so it reads as a crisp real peak
        const rx = season.isYr2Crest ? 0.88 : season.isCovidGap ? 0.56 : 0.72;
        const rz = season.isYr2Crest ? 1.56 : season.isCovidGap ? 0.92 : 1.24;
        const sharp = season.isYr2Crest ? 1.18 : season.isCovidGap ? 1.28 : 1.26;
        const h = peakElevation(xBase, zBase, pk.x, pk.z, pk.y, rx, rz, sharp);
        if (h > bestY) {
          secondY = bestY;
          bestY = h;
          ownerIdx = s;
        } else if (h > secondY) {
          secondY = h;
        }
      }

      // Natural alpine col blending + sculpted secondary mountain spurs
      let y = bestY + secondY * 0.12;

      // Sculpt subtle diagonal rock buttress spurs radiating down peak slopes
      if (!isBorder && y > 0.08) {
        const spurWave =
          Math.sin(xBase * 3.1 + zBase * 2.4) * 0.055 +
          Math.cos(xBase * 5.2 - zBase * 3.7) * 0.032;
        const cragMod = alpineCrag(xBase * 1.55, zBase * 1.75) * 0.06;
        y = Math.max(0.015, y + (spurWave + cragMod) * Math.min(1, y * 0.9));
      }

      // Rear sub-ridge shoulder for sculptural 360-degree depth from behind
      if (zBase < -0.45 && !isBorder) {
        const rearMass =
          Math.max(0, 1 - Math.abs(xBase) / 5.1) *
          Math.max(0, 1 - Math.abs(zBase + 1.0) / 0.95);
        y = Math.max(y, rearMass * 0.42);
      }

      // Organic tapering at valley perimeter (zero boxy straight cutoff walls)
      const zTaper =
        iz === 0 || iz === nz - 1
          ? 0
          : iz === 1 || iz === nz - 2
          ? 0.52
          : 1;
      const xTaper =
        ix === 0 || ix === nx - 1
          ? 0
          : ix === 1 || ix === nx - 2
          ? 0.58
          : 1;
      y *= zTaper * xTaper;

      if (ownerIdx === -1) {
        let minDx = Infinity;
        for (let s = 0; s < seasonSummits.length; s += 1) {
          const d = Math.abs(xBase - seasonSummits[s].x);
          if (d < minDx) {
            minDx = d;
            ownerIdx = s;
          }
        }
      }

      // Subtle organic jitter on non-summit valley skirt vertices to break grid regularity
      const edgeJitter =
        !isBorder && y < 0.35 ? Math.sin(ix * 2.7 + iz * 3.9) * 0.065 : 0;

      row.push({ x: xBase + edgeJitter, y, z: zBase + edgeJitter * 0.7 });
      ownerRow.push(ownerIdx);
    }
    grid.push(row);
    ownerGrid.push(ownerRow);
  }

  // Locate and snap exact summit grid nodes to every season's precise (x, y, z)
  const summitGridCoords: Array<{ ix: number; iz: number }> = [];
  for (let s = 0; s < U12_TO_U18_SEASONS.length; s += 1) {
    const season = U12_TO_U18_SEASONS[s];
    const pk = seasonSummits[s];
    let bestIx = 0;
    let bestDx = Infinity;
    for (let ix = 0; ix < nx; ix += 1) {
      const dx = Math.abs(xCoords[ix] - pk.x);
      if (dx < bestDx) {
        bestDx = dx;
        bestIx = ix;
      }
    }
    const iz = season.isYr2Crest ? 5 : 4;
    grid[iz][bestIx] = { x: pk.x, y: pk.y, z: pk.z };
    ownerGrid[iz][bestIx] = s;
    summitGridCoords.push({ ix: bestIx, iz });
  }

  // Carve crisp alpine saddles halfway between adjacent peaks
  for (let s = 0; s < U12_TO_U18_SEASONS.length - 1; s += 1) {
    const colIx = Math.round((summitGridCoords[s].ix + summitGridCoords[s + 1].ix) * 0.5);
    const lowerPeak = Math.min(seasonSummits[s].y, seasonSummits[s + 1].y);
    const targetColY = lowerPeak * (s === 5 || s === 6 ? 0.34 : 0.46);
    for (let iz = 3; iz <= 6; iz += 1) {
      const v = grid[iz][colIx];
      const zAtten = iz === 4 || iz === 5 ? 1 : 0.65;
      if (v.y > targetColY * zAtten) {
        v.y = targetColY * zAtten;
      }
    }
  }

  const triangles: MountainTriangle[] = [];
  const ridgeEdges: RidgeEdge[] = [];
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;

  const pushHeroTri = (a: Vec3, b: Vec3, c: Vec3, sA: number, sB: number, sC: number) => {
    if (a.y <= 0.008 && b.y <= 0.008 && c.y <= 0.008) return;
    const centroid: Vec3 = {
      x: (a.x + b.x + c.x) / 3,
      y: (a.y + b.y + c.y) / 3,
      z: (a.z + b.z + c.z) / 3,
    };
    const normal = computeTriangleNormal(a, b, c);
    const ownerIdx =
      a.y >= b.y && a.y >= c.y ? sA : b.y >= c.y ? sB : sC;
    const season = U12_TO_U18_SEASONS[ownerIdx];
    triangles.push({
      a,
      b,
      c,
      centroid,
      normal,
      altitude: clamp(centroid.y / MAX_PEAK_HEIGHT, 0, 1.15),
      seasonIndex: ownerIdx,
      isCrestPeak: Boolean(season?.isYr2Crest),
      isCovidPeak: Boolean(season?.isCovidGap),
      rangeBand: 'hero',
    });
    sumX += centroid.x;
    sumY += centroid.y;
    sumZ += centroid.z;
  };

  for (let iz = 0; iz < nz - 1; iz += 1) {
    for (let ix = 0; ix < nx - 1; ix += 1) {
      const v00 = grid[iz][ix];
      const v10 = grid[iz][ix + 1];
      const v01 = grid[iz + 1][ix];
      const v11 = grid[iz + 1][ix + 1];

      const o00 = ownerGrid[iz][ix];
      const o10 = ownerGrid[iz][ix + 1];
      const o01 = ownerGrid[iz + 1][ix];
      const o11 = ownerGrid[iz + 1][ix + 1];

      const diagA = Math.abs(v00.y - v11.y);
      const diagB = Math.abs(v10.y - v01.y);
      if (diagA >= diagB) {
        pushHeroTri(v00, v10, v11, o00, o10, o11);
        pushHeroTri(v00, v11, v01, o00, o11, o01);
      } else {
        pushHeroTri(v00, v10, v01, o00, o10, o01);
        pushHeroTri(v10, v11, v01, o10, o11, o01);
      }
    }
  }

  // Extract hero arête ridge edges radiating down 2 tiers from every summit
  for (let s = 0; s < summitGridCoords.length; s += 1) {
    const { ix, iz } = summitGridCoords[s];
    const season = U12_TO_U18_SEASONS[s];
    const summit = grid[iz][ix];
    const dirs: Array<[number, number]> = [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ];
    for (const [dx, dz] of dirs) {
      const n1 = grid[iz + dz]?.[ix + dx];
      if (!n1) continue;
      ridgeEdges.push({
        a: summit,
        b: n1,
        mid: {
          x: (summit.x + n1.x) * 0.5,
          y: (summit.y + n1.y) * 0.5,
          z: (summit.z + n1.z) * 0.5,
        },
        seasonIndex: s,
        isCrestPeak: season.isYr2Crest,
        isCovidPeak: Boolean(season.isCovidGap),
        emphasis: season.isYr2Crest ? 1 : 0.72,
      });
      const n2 = grid[iz + dz * 2]?.[ix + dx * 2];
      if (n2 && n2.y > 0.14) {
        ridgeEdges.push({
          a: n1,
          b: n2,
          mid: {
            x: (n1.x + n2.x) * 0.5,
            y: (n1.y + n2.y) * 0.5,
            z: (n1.z + n2.z) * 0.5,
          },
          seasonIndex: s,
          isCrestPeak: season.isYr2Crest,
          isCovidPeak: Boolean(season.isCovidGap),
          emphasis: season.isYr2Crest ? 0.65 : 0.45,
        });
      }
    }
  }

  // Build exact alpine trail running peak-to-saddle-to-peak across U12 -> U18
  const heroRidgeline: Vec3[] = [];
  for (let s = 0; s < U12_TO_U18_SEASONS.length; s += 1) {
    const { ix, iz } = summitGridCoords[s];
    heroRidgeline.push(grid[iz][ix]);
    if (s < U12_TO_U18_SEASONS.length - 1) {
      const colIx = Math.round((summitGridCoords[s].ix + summitGridCoords[s + 1].ix) * 0.5);
      const colV = grid[4][colIx].y >= grid[5][colIx].y ? grid[4][colIx] : grid[5][colIx];
      heroRidgeline.push(colV);
    }
  }

  const count = Math.max(1, triangles.length);
  return {
    heroGroup: {
      id: 'hero-u12-u18',
      band: 'hero',
      centroid: { x: sumX / count, y: sumY / count, z: sumZ / count },
      triangles,
      ridgeEdges,
    },
    seasonSummits,
    heroRidgeline,
  };
}

let cachedWorld: AlpineWorldGeometry | null = null;

export function getAlpineWorldGeometry(): AlpineWorldGeometry {
  if (cachedWorld) return cachedWorld;

  const { heroGroup, seasonSummits, heroRidgeline } = buildHeroU12ToU18Range();

  // 1. Left Flanking Mountain Chain (overlaps gently at x = -4.2 to blend seamlessly west of U12)
  const leftFlank = buildTerrainGridGroup(
    'flank-left',
    'flank',
    [-15.5, -13.6, -11.9, -10.3, -8.8, -7.4, -6.1, -5.0, -4.15],
    [-2.7, -1.65, -0.65, 0.3, 1.25, 2.25],
    [
      { x: -5.45, z: -0.35, h: 1.05, rx: 1.9, rz: 1.8 },
      { x: -7.2, z: -0.9, h: 1.95, rx: 2.3, rz: 2.1 },
      { x: -9.3, z: -0.15, h: 1.56, rx: 2.2, rz: 1.95 },
      { x: -11.4, z: -0.85, h: 2.48, rx: 2.6, rz: 2.25 },
      { x: -13.6, z: 0.1, h: 1.42, rx: 2.0, rz: 1.85 },
    ],
    0.1
  );

  // 2. Right Flanking Mountain Chain (overlaps gently at x = +4.2 to blend seamlessly east of U18)
  const rightFlank = buildTerrainGridGroup(
    'flank-right',
    'flank',
    [4.15, 5.05, 6.2, 7.5, 8.9, 10.4, 12.0, 13.7, 15.5],
    [-2.7, -1.65, -0.65, 0.3, 1.25, 2.25],
    [
      { x: 5.55, z: -0.45, h: 1.48, rx: 1.9, rz: 1.8 },
      { x: 7.5, z: -0.95, h: 2.28, rx: 2.35, rz: 2.15 },
      { x: 9.6, z: 0.05, h: 1.58, rx: 2.1, rz: 1.9 },
      { x: 11.7, z: -0.75, h: 2.42, rx: 2.5, rz: 2.2 },
      { x: 13.8, z: 0.15, h: 1.35, rx: 1.9, rz: 1.75 },
    ],
    0.1
  );

  // 3. Mid-Back Alpine Cordillera (majestic mountain skyline directly behind the U12-U18 massif)
  const backCordillera = buildTerrainGridGroup(
    'back-cordillera',
    'back',
    [-17.2, -14.8, -12.5, -10.3, -8.1, -6.0, -4.0, -2.0, 0.0, 2.0, 4.0, 6.0, 8.1, 10.3, 12.5, 14.8, 17.2],
    [-6.5, -5.1, -3.85, -2.7, -1.8],
    [
      { x: -14.0, z: -4.2, h: 3.1, rx: 3.2, rz: 2.5 },
      { x: -10.4, z: -3.7, h: 3.7, rx: 3.3, rz: 2.6 },
      { x: -6.9, z: -4.3, h: 2.95, rx: 3.1, rz: 2.4 },
      { x: -3.6, z: -3.9, h: 2.55, rx: 2.9, rz: 2.35 },
      { x: -0.5, z: -4.4, h: 3.25, rx: 3.2, rz: 2.5 },
      { x: 2.7, z: -4.0, h: 2.85, rx: 3.0, rz: 2.4 },
      { x: 6.3, z: -4.2, h: 3.78, rx: 3.4, rz: 2.6 },
      { x: 10.0, z: -3.8, h: 3.32, rx: 3.2, rz: 2.5 },
      { x: 13.8, z: -4.3, h: 2.9, rx: 3.1, rz: 2.4 },
    ],
    0.14
  );

  // 4. Far Distant Alpine Horizon Range (adds monumental scale when zoomed out on scroll-in)
  const farHorizon = buildTerrainGridGroup(
    'far-horizon',
    'far',
    [-20.5, -17.0, -13.4, -9.8, -6.2, -2.6, 1.0, 4.6, 8.2, 11.8, 15.4, 19.0, 21.5],
    [-10.8, -9.0, -7.4, -6.0],
    [
      { x: -15.6, z: -8.5, h: 4.3, rx: 4.6, rz: 2.9 },
      { x: -10.2, z: -8.1, h: 4.7, rx: 4.7, rz: 3.0 },
      { x: -4.6, z: -8.7, h: 4.05, rx: 4.3, rz: 2.8 },
      { x: 1.4, z: -8.3, h: 4.55, rx: 4.6, rz: 2.9 },
      { x: 7.6, z: -8.6, h: 4.88, rx: 4.7, rz: 3.0 },
      { x: 14.0, z: -8.2, h: 4.35, rx: 4.5, rz: 2.9 },
    ],
    0.17
  );

  // 5. Low Foreground Foothill Spurs (frames bottom edges in panoramic view without obscuring peaks)
  const frontFoothills = buildTerrainGridGroup(
    'front-foothills',
    'front',
    [-14.0, -11.2, -8.6, -6.2, -3.9, -1.6, 0.8, 3.2, 5.8, 8.4, 11.2, 14.0],
    [2.15, 3.15, 4.15, 5.25],
    [
      { x: -10.6, z: 3.35, h: 0.96, rx: 2.9, rz: 1.75 },
      { x: -6.6, z: 3.65, h: 0.76, rx: 2.6, rz: 1.65 },
      { x: -2.2, z: 4.0, h: 0.44, rx: 2.2, rz: 1.4 },
      { x: 2.4, z: 3.95, h: 0.46, rx: 2.3, rz: 1.4 },
      { x: 6.9, z: 3.6, h: 0.8, rx: 2.7, rz: 1.65 },
      { x: 10.9, z: 3.3, h: 1.0, rx: 2.9, rz: 1.75 },
    ],
    0.055
  );

  // Luminous Yr-2 summit progression ribbon (#4 -> #3 -> #2 -> #1) gliding just above the four crest peaks
  const crestPoints = U12_TO_U18_SEASONS.filter((s) => s.isYr2Crest).map((s) => {
    const p = seasonSummits[s.index];
    return { x: p.x, y: p.y + 0.05, z: p.z };
  });
  const crestRibbon = catmullRom3D(crestPoints, 14);

  const cohortPoints = U12_TO_U18_SEASONS.slice(0, 6)
    .map(cohortWorldPos)
    .filter((p): p is Vec3 => p !== null);
  const cohortSpine = catmullRom3D(cohortPoints, 8);

  const covidBridge: [Vec3, Vec3, Vec3] = [
    seasonSummits[5],
    seasonSummits[6],
    seasonSummits[7],
  ];

  cachedWorld = {
    heroGroup,
    surroundingGroups: [farHorizon, backCordillera, leftFlank, rightFlank, frontFoothills],
    seasonSummits,
    heroRidgeline,
    crestRibbon,
    cohortSpine,
    covidBridge,
    u18CohortSummit: cohortWorldPos(U12_TO_U18_SEASONS[7]),
  };

  return cachedWorld;
}
