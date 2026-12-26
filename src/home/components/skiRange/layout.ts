/**
 * Blueprint of the U12 -> U18 ski range: four connected resorts in one massif.
 * Pure data (no three.js / DOM) so the offline terrain bake script can import it too.
 *
 * World axes: +x right (time), +y up, +z toward the viewer. Valley floor is y = 0.
 * SUMMIT_SCALE * season.elevation = summit height, so altitude always encodes rank order.
 */
import { U12_TO_U18_SEASONS, type AgeBracketCode } from '../u12ToU18ProgressionData';

export interface XZ {
  x: number;
  z: number;
}
export interface Vec3 extends XZ {
  y: number;
}

/** Hero heightfield bounds (the skiable massif). The backdrop range lives outside / behind it. */
export const HERO_BOUNDS = { x0: -46, x1: 48, z0: -18, z1: 24 } as const;
export const SUMMIT_SCALE = 13;

/** Direction TOWARD the sun (upper left, slightly in front). Shared by bake, lights and materials. */
export const SUN_DIR: readonly [number, number, number] = [-0.62, 0.56, 0.55];

/**
 * Object sizes in world units. The mountains must feel enormous (#1 is ~16 units tall), so people
 * and machinery stay tiny: barely-there specks in the overview, readable once a resort is framed.
 */
export const SKIER_HEIGHT = 0.07;
export const OBJECT_SIZE = {
  chair: 0.09, // hanger + chair
  cabin: 0.11,
  tower: 0.22, // typical; taller only where the cable must clear a gully
  station: 0.32, // longest side of a chairlift terminal
  gondolaStation: 0.5,
  chalet: 0.17, // ridge height
  treeMin: 0.12,
  treeMax: 0.27,
} as const;

const SITE_XZ: readonly XZ[] = [
  { x: -35.5, z: 8.6 }, // 0 U12 yr1 #29 - learning hill at the foot of the whaleback
  { x: -25.5, z: -4 }, // 1 U12 yr2 #4 - long rounded dome along the divide
  { x: -17.2, z: 5 }, // 2 U14 yr1 #13 - shelf on the arm that closes the cirque
  { x: -10.5, z: -6 }, // 3 U14 yr2 #3 - head of the cirque, bowl facing front-right
  { x: -0.6, z: 4.4 }, // 4 U16 yr1 #8 - near end of the diagonal ridge
  { x: 9.2, z: -5.6 }, // 5 U16 yr2 #2 - broad summit at the back of that ridge
  { x: 20, z: 16 }, // 6 U18 yr1 (0 starts) - village on the valley floor
  { x: 29, z: -4 }, // 7 U18 yr2 #1 - the giant
];

/** World position of each season marker (index matches U12_TO_U18_SEASONS). */
export const SEASON_SITES: readonly Vec3[] = U12_TO_U18_SEASONS.map((s, i) => ({
  ...SITE_XZ[i],
  y: s.elevation * SUMMIT_SCALE,
}));

export type LiftKind = 'gondola' | 'six' | 'quad' | 'double' | 'tbar' | 'carpet';
export interface LiftSpec {
  id: string;
  resort: AgeBracketCode | 'LINK';
  kind: LiftKind;
  base: XZ;
  top: XZ;
  /** Closed lift: chairs hang still and empty (2020-21, zero starts). */
  closed?: boolean;
}

export type TrailGrade = 'green' | 'blue' | 'black' | 'race' | 'link';
export interface TrailSpec {
  id: string;
  resort: AgeBracketCode | 'LINK';
  grade: TrailGrade;
  /** Groomed width in world units */
  width: number;
  /** Control points, top -> bottom. Interpolate with sampleTrail(). */
  points: readonly XZ[];
}

const p = (...n: number[]): XZ[] => {
  const out: XZ[] = [];
  for (let i = 0; i < n.length; i += 2) out.push({ x: n[i], z: n[i + 1] });
  return out;
};

export const LIFTS: readonly LiftSpec[] = [
  // U12 - small Laurentian hill
  { id: 'u12-main', resort: 'U12', kind: 'quad', base: { x: -34.1, z: 8.1 }, top: { x: -26.38, z: -3.39 } },
  { id: 'u12-east', resort: 'U12', kind: 'double', base: { x: -28.51, z: 9.75 }, top: { x: -25.37, z: -2.83 } },
  { id: 'u12-carpet', resort: 'U12', kind: 'carpet', base: { x: -37.56, z: 11.56 }, top: { x: -36.45, z: 9.26 } },
  { id: 'u12-learn', resort: 'U12', kind: 'double', base: { x: -36.25, z: 14.54 }, top: { x: -34.13, z: 9.07 } },
  { id: 'u12-lower', resort: 'U12', kind: 'quad', base: { x: -31.29, z: 14.79 }, top: { x: -29.85, z: 9.71 } },
  // U14
  { id: 'u14-main', resort: 'U14', kind: 'quad', base: { x: -9.37, z: 2.81 }, top: { x: -10.62, z: -5.17 } },
  { id: 'u14-bowl', resort: 'U14', kind: 'six', base: { x: -7.83, z: 4.46 }, top: { x: -7.07, z: -6.16 } },
  { id: 'u14-tbar', resort: 'U14', kind: 'tbar', base: { x: -17.43, z: 3.3 }, top: { x: -16.68, z: -4.18 } },
  { id: 'u14-lower', resort: 'U14', kind: 'quad', base: { x: -5.92, z: 13.81 }, top: { x: -8.64, z: 4.49 } },
  // U16
  { id: 'u16-main', resort: 'U16', kind: 'six', base: { x: -0.39, z: 4.12 }, top: { x: 8.39, z: -4.95 } },
  { id: 'u16-face', resort: 'U16', kind: 'quad', base: { x: 8.18, z: 4.15 }, top: { x: 9.3, z: -4.64 } },
  { id: 'u16-ridge', resort: 'U16', kind: 'double', base: { x: -4.82, z: 2.55 }, top: { x: 2.56, z: -0.34 } },
  { id: 'u16-lower', resort: 'U16', kind: 'six', base: { x: 7.09, z: 14.7 }, top: { x: 9.28, z: 5.41 } },
  // U18 - Whistler / Les 2 Alpes scale, valley floor to summit
  { id: 'u18-valley', resort: 'U18', kind: 'gondola', base: { x: 20.46, z: 14.98 }, top: { x: 25.58, z: 7.29 } },
  { id: 'u18-summit', resort: 'U18', kind: 'gondola', base: { x: 25.01, z: 5.8 }, top: { x: 28.82, z: -3.53 } },
  { id: 'u18-east', resort: 'U18', kind: 'six', base: { x: 28.04, z: 14.84 }, top: { x: 32.12, z: 6.47 } },
  { id: 'u18-shoulder', resort: 'U18', kind: 'six', base: { x: 32.35, z: 5.4 }, top: { x: 34.2, z: -2.75 } },
  { id: 'u18-west', resort: 'U18', kind: 'quad', base: { x: 23.26, z: 5.74 }, top: { x: 23.33, z: 0.03 } },
  { id: 'u18-forest', resort: 'U18', kind: 'quad', base: { x: 17.18, z: 13.54 }, top: { x: 20.23, z: 6.39 } },
  { id: 'u18-far', resort: 'U18', kind: 'quad', base: { x: 36.62, z: 10.61 }, top: { x: 36.13, z: 3.95 } },
  { id: 'u18-glacier', resort: 'U18', kind: 'tbar', base: { x: 35.24, z: -3.63 }, top: { x: 30.78, z: -4.4 } },
  { id: 'u18-closed', resort: 'U18', kind: 'double', base: { x: 15.27, z: 11.69 }, top: { x: 16.95, z: 5.74 }, closed: true },
  // Peak-to-peak gondola: summit of #2 (U16 yr2) to summit of #1 (U18 yr2)
  { id: 'link-peak2peak', resort: 'LINK', kind: 'gondola', base: { x: 10.19, z: -5.53 }, top: { x: 28.01, z: -4.07 } },
];

export const TRAILS: readonly TrailSpec[] = [
  { id: 'u12-ridge', resort: 'U12', grade: 'green', width: 0.57, points: p(-26.4, -3.7, -27.77, -4, -28.92, -4.93, -30.32, -5.11, -31.46, -4.63, -32.86, -4.25, -34.36, -4.24, -35.75, -4.62, -37.06, -5.12, -38.02, -4.2, -38.76, -2.92, -38.57, -1.57, -37.7, -0.82, -36.23, -0.72, -34.74, -0.68, -33.54, 0.03, -33.46, 1.37, -34.05, 2.73, -34.27, 4.17, -34.81, 5.28, -35.65, 6.5, -36.26, 7.71, -35.3, 8.1) },
  { id: 'u12-front', resort: 'U12', grade: 'blue', width: 0.54, points: p(-26.2, -3.4, -26.54, -2.16, -27.91, -2.13, -29.27, -2.75, -30.37, -3.15, -30.73, -2.21, -30.33, -0.81, -30.44, 0.66, -31.05, 2.02, -31.72, 3.36, -32.28, 4.48, -33.02, 5.77, -34.04, 6.86, -34.7, 8) },
  { id: 'u12-east', resort: 'U12', grade: 'blue', width: 0.54, points: p(-25, -3.3, -23.83, -4.22, -22.66, -4.12, -22.49, -3.03, -23.14, -1.69, -24.09, -0.55, -25.15, 0.51, -26, 1.41, -26.75, 2.7, -27.35, 4.06, -27.81, 5.45, -28.36, 6.57, -29.03, 7.91, -29.6, 9.2) },
  { id: 'u12-direct', resort: 'U12', grade: 'black', width: 0.42, points: p(-25.9, -3.2, -25.87, -1.71, -26.38, -0.35, -27.25, 0.49, -28.14, 1.64, -28.82, 2.98, -29.74, 4.14, -30.8, 5.2, -31.73, 6.02, -33.05, 6.72, -34.2, 7.3) },
  { id: 'u14-ridge', resort: 'U14', grade: 'green', width: 0.57, points: p(-11.2, -6, -10.08, -6.65, -9.34, -5.89, -9.84, -4.66, -10.94, -4.31, -12.31, -4.83, -13.62, -5.54, -14.71, -6.08, -16.1, -5.85, -17.28, -5.41, -18.2, -5.59, -18.48, -4.3, -18.34, -3.08, -17.71, -1.73, -17.42, -0.39, -17.73, 0.74, -17.3, 2.12, -17.2, 3.34, -17.1, 4.6) },
  { id: 'u14-front', resort: 'U14', grade: 'blue', width: 0.57, points: p(-11.4, -5.7, -12.07, -6.99, -12.72, -7.57, -13.79, -6.66, -14.55, -5.38, -14.93, -4.22, -14.83, -2.76, -15, -1.41, -15.7, -0.41, -15.92, 1.03, -16.02, 2.51, -16.44, 3.66, -16.4, 5) },
  { id: 'u14-east', resort: 'U14', grade: 'blue', width: 0.57, points: p(-10, -5.6, -8.72, -6.09, -8.05, -7.12, -6.95, -7.53, -6.16, -6.68, -6.08, -5.24, -6.55, -4.1, -7.03, -2.88, -5.94, -2.53, -5.18, -1.81, -5.64, -0.47, -6.2, 0.64, -6.77, 2, -7.54, 2.91, -8.6, 3.6) },
  { id: 'u14-direct', resort: 'U14', grade: 'black', width: 0.45, points: p(-10.6, -5.4, -9.12, -5.52, -8.01, -4.98, -7.92, -3.53, -8.1, -2.08, -8.98, -0.9, -9.51, 0.43, -9.51, 1.92, -9.2, 3.2) },
  { id: 'u14-bowl', resort: 'U14', grade: 'black', width: 0.54, points: p(-11, -5.5, -11.82, -4.6, -12.33, -3.49, -12.98, -2.19, -12.95, -0.72, -12.47, 0.41, -11.76, 1.73, -10.94, 2.65, -9.7, 3.4) },
  { id: 'u16-ridge', resort: 'U16', grade: 'blue', width: 0.62, points: p(8.3, -5.1, 8.13, -4.37, 6.9, -4.2, 6.44, -2.88, 5.82, -1.57, 4.8, -0.54, 3.75, 0.12, 2.53, 0.94, 1.36, 1.86, 0.65, 3.12, -0.3, 4) },
  { id: 'u16-front', resort: 'U16', grade: 'blue', width: 0.6, points: p(8.3, -5.6, 7.96, -6.99, 6.88, -7.09, 5.95, -6.27, 4.8, -5.34, 3.47, -4.66, 2.3, -4.72, 1.51, -5.95, 0.61, -6.22, -0.25, -5.09, -1.02, -3.82, -1.86, -2.6, -2.78, -1.46, -3.83, -0.81, -4.56, 0.31, -4.5, 1.6) },
  { id: 'u16-couloir', resort: 'U16', grade: 'black', width: 0.45, points: p(8.6, -4.8, 7.56, -3.81, 7.28, -2.47, 6.85, -1.13, 6.18, 0.21, 5.66, 1.34, 5.52, 2.8, 5.83, 4.19, 7.1, 4.71, 8.5, 4.5) },
  { id: 'u16-east', resort: 'U16', grade: 'blue', width: 0.6, points: p(10, -5.2, 10.83, -6.17, 10.77, -7.56, 11.52, -8.46, 12.78, -8.32, 13.2, -6.99, 13.2, -5.49, 13.12, -4.26, 12.53, -2.9, 11.79, -1.61, 10.69, -0.61, 9.64, 0.03, 8.55, 1.05, 7.53, 2.14, 7.3, 3.44, 8.23, 4.14, 9.5, 4.6) },
  { id: 'u16-race', resort: 'U16', grade: 'race', width: 0.62, points: p(9.1, -4.7, 8.22, -3.54, 7.62, -2.73, 8.65, -1.88, 9.76, -1.31, 10.77, -0.32, 10.66, 0.81, 10.01, 2.15, 9.55, 3.29, 8.9, 4.4) },
  { id: 'u18-valley-run', resort: 'U18', grade: 'blue', width: 0.9, points: p(29.9, -3.8, 30.53, -5.12, 31.78, -5.32, 32.93, -4.95, 34.24, -5.47, 35.35, -6.46, 36.68, -7.05, 37.63, -6.77, 37.14, -5.62, 36.9, -4.23, 37.56, -4.2, 38.66, -4.4, 39.83, -3.53, 40.75, -2.37, 41.76, -1.28, 42.64, -0.38, 43.45, 0.86, 44.29, 2.06, 43.98, 2.98, 42.88, 2.6, 41.54, 1.93, 40.18, 1.32, 38.77, 1.42, 37.78, 2.14, 36.62, 3.06, 35.56, 4.12, 34.5, 5.18, 33.85, 6.1, 34.77, 6.4, 36.11, 5.75, 37.52, 5.38, 38.67, 5.68, 39.4, 6.88, 39.33, 8.26, 38.15, 8.65, 37.04, 9.16, 36.05, 10.24, 35.37, 11.58, 34.54, 12.81, 33.63, 13.64, 32.27, 13.87, 30.91, 13.27, 29.5, 12.88, 28.35, 13, 27.01, 13.66, 25.67, 14.33, 24.3, 14.89, 23.09, 15.05, 21.7, 15.2) },
  { id: 'u18-face', resort: 'U18', grade: 'black', width: 0.8, points: p(28.9, -3.1, 27.78, -3.94, 27.11, -5.19, 26.19, -4.83, 26.03, -3.64, 26.51, -2.26, 27.32, -1.02, 28.49, -0.12, 29.76, 0.29, 29.28, 1.12, 28.22, 2.18, 27.33, 3.07, 26.27, 4.13, 25.5, 5.26, 26.2, 6.2) },
  { id: 'u18-lower', resort: 'U18', grade: 'blue', width: 0.78, points: p(25.8, 6.6, 24.42, 6.8, 23.21, 6.64, 21.71, 6.64, 20.53, 6.87, 20.16, 7.97, 21.03, 8.78, 22.33, 9.5, 23.09, 10.44, 23.07, 11.68, 22.03, 12.3, 20.72, 13.01, 20.1, 13.94, 20.7, 15) },
  { id: 'u18-couloir', resort: 'U18', grade: 'black', width: 0.65, points: p(28.2, -3.4, 27.63, -4.76, 27.23, -5.91, 26.25, -6.93, 25.31, -6.6, 24.63, -5.29, 24.4, -4.09, 24.49, -2.62, 25.1, -1.26, 25.82, -0.27, 26.19, 0.51, 25.05, 0.56, 23.88, 1.02, 23.8, 2.2, 24.31, 3.58, 24.87, 4.69, 25.2, 6) },
  { id: 'u18-west', resort: 'U18', grade: 'black', width: 0.85, points: p(28, -4.1, 28.24, -5.52, 28.31, -6.87, 27.52, -7.81, 26.21, -8.38, 24.77, -8.21, 24.09, -7.1, 24.08, -5.6, 24.08, -4.35, 24.08, -2.85, 24.08, -1.35, 24.04, 0.13, 23.16, 0.7, 22.28, 0.56, 22.16, 1.87, 22.16, 3.37, 22.33, 4.82, 21.72, 5.89, 20.68, 6.55, 19.73, 7.69, 19.43, 9.05, 20.04, 10.39, 20.29, 11.62, 19.5, 12.53, 19.1, 13.83, 19.6, 15) },
  { id: 'u18-race', resort: 'U18', grade: 'race', width: 0.78, points: p(31.6, 6.1, 30.35, 6.89, 29.24, 7.88, 28.24, 8.99, 27.71, 10.09, 27.6, 11.57, 27.59, 13.07, 27.4, 14.3) },
  { id: 'u18-far', resort: 'U18', grade: 'blue', width: 0.75, points: p(36, 3.8, 35.25, 5.1, 34.75, 6.23, 34.22, 7.53, 33.62, 8.39, 33.84, 9.48, 33.87, 10.84, 32.97, 11.63, 31.79, 11.45, 30.34, 11.64, 28.92, 11.95, 27.92, 12.65, 26.61, 13.37, 25.27, 14.04, 24.15, 14.6, 22.8, 15.2) },
  { id: 'u18-shoulder', resort: 'U18', grade: 'black', width: 0.75, points: p(34.2, -1.8, 35.66, -1.79, 36.81, -2.21, 37.98, -1.93, 37.56, -0.69, 36.79, 0.58, 35.95, 1.49, 34.89, 2.56, 34.01, 3.75, 33.26, 4.7, 32.1, 5.2) },
  { id: 'u18-forest', resort: 'U18', grade: 'blue', width: 0.6, points: p(20.2, 6.6, 18.98, 5.88, 18.3, 6.66, 18.01, 8.09, 17.81, 9.29, 17.52, 10.72, 17.17, 12.09, 18.1, 13) },
  // Traverses that make the four resorts one ski domain
  { id: 'link-u14-u12', resort: 'LINK', grade: 'link', width: 0.36, points: p(-17.6, 5.2, -18.74, 5.3, -19.35, 4.25, -20.09, 2.97, -21.38, 2.52, -22.37, 3.06, -22.64, 4.46, -22.73, 5.69, -23.4, 6.99, -24.63, 7.79, -25.74, 8.35, -27.07, 9.04, -28, 10.12, -28.48, 11.25, -29.38, 12.42, -30.26, 13.31, -31.2, 14.3) },
  { id: 'link-u16-u14', resort: 'LINK', grade: 'link', width: 0.4, points: p(-1, 4.3, -1.2, 2.84, -1.21, 1.59, -1.63, 0.26, -2.73, 0.5, -3.59, 1.39, -4.61, 2.41, -5.94, 3.09, -7.06, 3.65, -8.2, 4.5) },
  { id: 'link-u16-u18', resort: 'LINK', grade: 'link', width: 0.4, points: p(12.3, -3.4, 13.39, -4.43, 14.45, -5.49, 15.58, -5.91, 16.69, -4.98, 17.75, -4.33, 18.53, -3.2, 18.12, -1.83, 17.46, -0.53, 16.58, 0.66, 15.97, 1.94, 15.37, 3.29, 15.15, 4.73, 15.65, 6.11, 16.19, 7.23, 16.4, 8.68, 16.4, 10.18, 16.4, 11.68, 16.6, 13) },
  // More of the mountain: glades, side valleys and long scenic ways down
  { id: 'u12-glade', resort: 'U12', grade: 'green', width: 0.5, points: p(-24.6, -3.4, -23.64, -4.49, -23.05, -5.58, -21.92, -5.91, -20.8, -4.96, -19.79, -3.86, -19.15, -2.79, -18.29, -1.59, -17.85, -0.2, -17.49, 1.19, -17.62, 1.98, -18.5, 1.14, -19.18, -0.19, -20.19, -1.19, -21.29, -1.01, -22.39, -0.01, -23.55, 0.91, -24.65, 1.93, -25.4, 2.91, -26.08, 4.24, -26.75, 5.58, -27.58, 6.81, -28.23, 7.86, -29, 9.1) },
  { id: 'u12-west', resort: 'U12', grade: 'blue', width: 0.5, points: p(-33.4, -4.9, -34.66, -5.66, -35.94, -6.41, -37.31, -6.62, -38.39, -6.03, -39.44, -4.99, -40.13, -3.69, -40.58, -2.29, -41.24, -0.95, -41.52, 0.49, -41.51, 1.98, -41.13, 2.96, -39.8, 2.75, -38.46, 2.8, -37.6, 3.95, -37.37, 5.39, -37.75, 6.8, -38, 8.24, -38.08, 9.47, -38.65, 10.84, -38.95, 12.27, -38.6, 13.6) },
  { id: 'u14-west', resort: 'U14', grade: 'blue', width: 0.5, points: p(-17.4, -4.4, -18.88, -4.57, -20.25, -4.73, -20.55, -3.64, -19.91, -2.3, -19.49, -1.15, -19.33, 0.32, -18.85, 1.7, -18.58, 3.13, -17.7, 4.2) },
  { id: 'u14-ribbon', resort: 'U14', grade: 'blue', width: 0.5, points: p(-6.8, -6.6, -5.44, -7.2, -4.11, -6.95, -3.22, -5.86, -3.35, -4.45, -4.01, -3.1, -4.59, -1.81, -4.25, -0.68, -3.88, 0.73, -4.12, 2.08, -5.3, 2.93, -6.65, 3.58, -8, 4) },
  { id: 'u16-west', resort: 'U16', grade: 'blue', width: 0.5, points: p(2.2, 0.2, 3.4, 1.05, 3.7, 2.08, 2.65, 2.98, 1.69, 4.06, 0.99, 5.07, -0.19, 5.96, -1.34, 6.25, -2.57, 5.55, -3.34, 4.28, -3.76, 3.13, -4.4, 1.9) },
  { id: 'u16-gully', resort: 'U16', grade: 'black', width: 0.42, points: p(4.9, -2, 4.56, -0.58, 4.56, 0.67, 4.55, 2.16, 4.3, 3.6, 4.48, 4.77, 5.65, 5.35, 6.88, 5.25, 8.2, 4.8) },
  { id: 'u18-bowl', resort: 'U18', grade: 'black', width: 0.95, points: p(33.4, -2.4, 34.49, -1.84, 34.06, -0.52, 33.35, 0.79, 32.35, 1.89, 31.29, 2.95, 30.22, 4.02, 29.12, 5.02, 27.81, 5.74, 26.7, 6.4) },
  { id: 'u18-ridge', resort: 'U18', grade: 'black', width: 0.75, points: p(36.5, 3.7, 36.06, 4.86, 35.95, 6.32, 36.19, 7.51, 36.04, 8.71, 36.11, 10.13, 36.7, 11.1) },
  { id: 'u18-serpentine', resort: 'U18', grade: 'green', width: 0.54, points: p(24.2, 10.4, 24.57, 11.42, 25.93, 11.69, 26.97, 11.67, 26.56, 12.58, 25.46, 13.15, 24.07, 13.65, 22.83, 13.68, 21.49, 13.91, 21.6, 14.8) },
  { id: 'u18-westbowl', resort: 'U18', grade: 'black', width: 0.7, points: p(23.5, 0, 23.44, 1.49, 23.56, 3.22, 24.16, 4.57, 24.6, 5.8) },
  { id: 'u18-outer', resort: 'U18', grade: 'black', width: 0.65, points: p(22.9, -1, 21.81, -2.03, 20.92, -2.91, 19.68, -3.72, 18.57, -4.06, 17.81, -3.19, 18, -1.76, 18.25, -0.57, 18.6, 0.84, 18.39, 2.02, 18.76, 3.41, 18.96, 4.61, 18.96, 6.11, 18.88, 7.59, 18.65, 8.79, 18.63, 10.28, 18.3, 11.46, 17.6, 12.6) },
  { id: 'u18-horizon', resort: 'U18', grade: 'blue', width: 0.85, points: p(36.9, -3.4, 38.26, -3.78, 38.45, -2.89, 38.82, -1.87, 39.56, -1.03, 38.66, 0.06, 37.8, 1.27, 36.92, 2.45, 36.2, 3.5) },
  // Lower mountains: each resort skis on down to its own base alp, a little further for every age group
  { id: 'u12-learn-west', resort: 'U12', grade: 'green', width: 0.62, points: p(-35.9, 9, -36.61, 10.01, -37.7, 11, -38.34, 11.98, -38.84, 13.11, -39.04, 14.35, -38.2, 14.3) },
  { id: 'u12-learn-mid', resort: 'U12', grade: 'green', width: 0.62, points: p(-35.5, 9.1, -35.86, 10.53, -36.46, 11.89, -37.21, 13.18, -37.9, 14.4) },
  { id: 'u12-learn-east', resort: 'U12', grade: 'green', width: 0.62, points: p(-35.1, 9, -33.66, 9.03, -33.06, 9.78, -34.04, 10.72, -34.77, 11.71, -35.49, 13.01, -36.36, 13.89, -37.5, 14.5) },
  { id: 'u12-lower', resort: 'U12', grade: 'green', width: 0.57, points: p(-29.6, 9.6, -30.16, 10.89, -30.3, 12.24, -30.95, 13.48, -31.6, 14.2) },
  { id: 'u14-lower', resort: 'U14', grade: 'blue', width: 0.57, points: p(-8.8, 3.8, -8.95, 5.11, -8.33, 6.17, -7.94, 7.57, -8.13, 8.77, -8.02, 10.18, -7.31, 11.18, -6.59, 12.49, -6, 13.4) },
  { id: 'u14-bench', resort: 'U14', grade: 'green', width: 0.6, points: p(-16.8, 5.3, -17.82, 6.31, -18.81, 7.33, -18.87, 8.69, -18.2, 9.71, -16.91, 10.38, -15.45, 10.54, -14.3, 11.31, -13.21, 12.28, -12.46, 13.56, -11.56, 14.68, -10.45, 14.73, -9.15, 14.08, -7.75, 13.72, -6.6, 13.6) },
  { id: 'u16-bench', resort: 'U16', grade: 'black', width: 0.6, points: p(-0.3, 4.9, 0.93, 5.04, 2.36, 5.27, 3.12, 6.15, 2.84, 7.51, 2.24, 8.59, 1.81, 9.91, 2.28, 11.04, 3, 12.34, 3.97, 13.06, 5.31, 13.73, 6.4, 14.2) },
  { id: 'u16-lower', resort: 'U16', grade: 'black', width: 0.57, points: p(8.8, 4.9, 8.72, 6.39, 8.72, 7.64, 8.65, 9.13, 8.19, 10.27, 7.57, 11.62, 7.42, 12.84, 7, 14) },
  { id: 'u16-forest', resort: 'U16', grade: 'blue', width: 0.57, points: p(9.5, 5, 9.66, 6.4, 9.87, 7.6, 10.35, 8.99, 10.79, 10.14, 11.15, 11.5, 10.64, 12.58, 9.44, 12.88, 8.41, 13.37, 7.4, 14.3) },
];

/** Uniform-ish Catmull-Rom polyline through a trail's control points (top -> bottom). */
export function sampleTrail(points: readonly XZ[], perSpan = 16): XZ[] {
  const out: XZ[] = [];
  const last = points.length - 1;
  for (let i = 0; i < last; i += 1) {
    const a = points[Math.max(0, i - 1)];
    const b = points[i];
    const c = points[i + 1];
    const d = points[Math.min(last, i + 2)];
    for (let s = 0; s < perSpan; s += 1) {
      const t = s / perSpan;
      const f = (k: 'x' | 'z') =>
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      out.push({ x: f('x'), z: f('z') });
    }
  }
  out.push({ x: points[last].x, z: points[last].z });
  return out;
}

export type SkiRangeTheme = 'dark' | 'snow';
export type SkiRangeQuality = 'high' | 'low';

/** Settlements: a small village at every resort base, a real ski town under #1. */
export interface VillageSpec {
  id: string;
  resort: AgeBracketCode;
  x: number;
  z: number;
  /** Half extents of the built-up area along x / z */
  rx: number;
  rz: number;
  /** Buildings at high quality */
  houses: number;
}
export const VILLAGES: readonly VillageSpec[] = [
  { id: 'u12-village', resort: 'U12', x: -34, z: 15.8, rx: 2, rz: 0.9, houses: 14 },
  { id: 'u14-village', resort: 'U14', x: -6.4, z: 15.4, rx: 2.2, rz: 1, houses: 22 },
  { id: 'u16-village', resort: 'U16', x: 6.6, z: 15.6, rx: 2.6, rz: 1.1, houses: 32 },
  { id: 'u18-town', resort: 'U18', x: 22.4, z: 17.9, rx: 9.2, rz: 2.2, houses: 240 },
];

/** Plowed roads. The valley road joins every village; short spurs reach the base stations. */
export interface RoadSpec {
  id: string;
  width: number;
  points: readonly XZ[];
}
export const ROADS: readonly RoadSpec[] = [
  { id: 'valley-road', width: 0.2, points: p(-46, 18.2, -43.78, 18.25, -41.56, 18.25, -39.35, 18.11, -37.23, 17.44, -35.17, 16.61, -33.04, 16.1, -31.13, 17.15, -29.48, 18.64, -27.46, 19.47, -25.24, 19.43, -23.12, 18.78, -20.94, 18.37, -18.85, 17.63, -16.68, 17.44, -14.52, 17.96, -12.31, 18.03, -10.48, 16.87, -8.85, 15.39, -6.7, 15.24, -4.78, 14.21, -2.81, 14.95, -1.14, 16.41, 0.74, 17.56, 2.82, 17.16, 4.55, 15.76, 6.57, 15.81, 8.62, 16.5, 10.82, 16.7, 12.89, 17.52, 15.04, 17.99, 17.26, 18, 19.48, 18, 21.7, 18, 23.92, 18, 26.14, 18, 28.36, 18, 30.58, 18, 32.8, 18, 35.02, 18, 37.24, 18, 39.46, 18, 41.68, 18.06, 43.78, 18.77, 45.86, 19.5, 48, 19) },
  { id: 'road-u12-learn', width: 0.14, points: p(-35.82, 16.85, -36.15, 15.99, -36.47, 15.12) },
  { id: 'road-u12-lower', width: 0.14, points: p(-31.58, 16.82, -31.51, 16.1, -31.46, 15.39) },
  { id: 'road-u14-lower', width: 0.14, points: p(-5.14, 14.31, -5.44, 14.36, -5.75, 14.41) },
  { id: 'road-u16-lower', width: 0.14, points: p(6.57, 15.81, 6.76, 15.56, 6.95, 15.3) },
  { id: 'road-u18-forest', width: 0.14, points: p(18.92, 18, 18.47, 17.01, 17.99, 16.04, 17.5, 15.2, 17, 14.32) },
  { id: 'road-u18-valley', width: 0.14, points: p(20.17, 18, 20.03, 16.75, 20.12, 15.5) },
  { id: 'road-u18-east', width: 0.14, points: p(27.81, 18, 27.75, 16.7, 27.77, 15.4) },
  { id: 'town-north', width: 0.13, points: p(15.8, 18.03, 17.69, 16.98, 19.57, 16.86, 21.46, 16.99, 23.34, 17.03, 25.23, 16.88, 27.11, 16.93, 29, 18) },
  { id: 'town-south', width: 0.13, points: p(16, 18.03, 17.89, 18.97, 19.77, 18.96, 21.66, 19.11, 23.54, 19.12, 25.43, 18.97, 27.31, 18.95, 29.2, 18) },
  { id: 'town-cross-1', width: 0.12, points: p(17.35, 16.95, 17.5, 18, 17.7, 19) },
  { id: 'town-cross-2', width: 0.12, points: p(20.17, 18, 20.29, 18.5, 20.37, 19) },
  { id: 'town-cross-3', width: 0.12, points: p(23.65, 16.95, 23.8, 18, 24, 19) },
  { id: 'town-cross-4', width: 0.12, points: p(27.81, 18, 27.93, 18.5, 28.01, 19) },
];
