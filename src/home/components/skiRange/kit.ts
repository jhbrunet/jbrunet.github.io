/** Shared helpers for everything built on the range: seeded randomness, a tiny mesh builder, lit materials. */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HERO_BOUNDS, OBJECT_SIZE, SKIER_HEIGHT, SUN_DIR, TRAILS, sampleTrail, type LiftSpec } from './layout';

export type AgeResort = LiftSpec['resort'];

export type Rng = () => number;

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Models are drawn in "design units" (a skier is 0.36 tall) and shrunk to the blueprint's sizes.
 * U: people and machinery, HOUSE: buildings.
 */
export const U = SKIER_HEIGHT / 0.36;
export const HOUSE = OBJECT_SIZE.chalet / 0.68;
/** For distances tuned around a skier 0.1 tall (gaps, gates, spray). */
export const K = SKIER_HEIGHT / 0.1;

/** World units per second squared: one unit is 100 metres and everything moves in real time. */
export const GRAVITY = 0.098;

/** Unit vector toward the sun. */
export const SUN = (() => {
  const l = Math.hypot(SUN_DIR[0], SUN_DIR[1], SUN_DIR[2]);
  return { x: SUN_DIR[0] / l, y: SUN_DIR[1] / l, z: SUN_DIR[2] / l };
})();

/** One accent per resort: lift terminals, chairs, club jackets. */
export const RESORT_ACCENT: Record<AgeResort, number> = {
  U12: 0xd8352a,
  U14: 0x1f6fc2,
  U16: 0xe08a1e,
  U18: 0x1d2b45,
  LINK: 0xc92a2a,
};

/** Uniform objects shared by every material of the resort. */
export interface SharedUniforms {
  /** 0 = daylight, 1 = night */
  uNight: { value: number };
  uClock: { value: number };
  /** World size of one CSS pixel at unit depth */
  uPixel: { value: number };
  uPalette: { value: THREE.Color[] };
}

/** Clothing palette. Index 0-3 are neutrals, 4+ brights. */
export const PALETTE = [
  0x1b1f27, 0x39424f, 0xe9ecef, 0x6b5a46, 0xd92b2b, 0x1d63d1, 0xf2a81d, 0x18a071, 0xe4568c, 0x6a43b5, 0x17b1c9,
  0xf26a21, 0x9ccb3b, 0x8d1f2d, 0x12306b, 0xf5e14b,
];

export function createSharedUniforms(): SharedUniforms {
  return {
    uNight: { value: 0 },
    uClock: { value: 0 },
    uPixel: { value: 0.001 },
    uPalette: { value: PALETTE.map((c) => new THREE.Color(c)) },
  };
}

// ---------------------------------------------------------------------------------------------
// Mesh builder

const tA = new THREE.Vector3();
const tB = new THREE.Vector3();
const tC = new THREE.Vector3();
const tN = new THREE.Vector3();
const tU = new THREE.Vector3();
const tV = new THREE.Vector3();
const tW = new THREE.Vector3();
const nm = new THREE.Matrix3();

/**
 * Collects coloured triangles into one geometry. `tag` is a free vec4 per vertex
 * (x: palette slot, y: night glow, z: side / seat index, w: misc), read by the shaders.
 */
export class MeshBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly tags: number[] = [];
  private readonly c = new THREE.Color(0xffffff);
  readonly m = new THREE.Matrix4();
  readonly t: [number, number, number, number] = [0, 0, 0, 0];

  get triangles(): number {
    return this.pos.length / 9;
  }
  color(hex: number, shade = 1): this {
    this.c.set(hex).multiplyScalar(shade);
    return this;
  }
  tag(x = 0, y = 0, z = 0, w = 0): this {
    this.t[0] = x;
    this.t[1] = y;
    this.t[2] = z;
    this.t[3] = w;
    return this;
  }
  /** Local frame: origin plus a yaw around +y (local +z points along (sin, cos)). */
  frame(x: number, y: number, z: number, yaw = 0, scale = 1): this {
    this.m.makeRotationY(yaw).scale(tA.set(scale, scale, scale)).setPosition(x, y, z);
    nm.setFromMatrix4(this.m);
    return this;
  }
  setMatrix(m: THREE.Matrix4): this {
    this.m.copy(m);
    return this;
  }
  private vert(p: THREE.Vector3, n: THREE.Vector3): void {
    const e = this.m.elements;
    this.pos.push(
      e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12],
      e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13],
      e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]
    );
    const nx = e[0] * n.x + e[4] * n.y + e[8] * n.z;
    const ny = e[1] * n.x + e[5] * n.y + e[9] * n.z;
    const nz = e[2] * n.x + e[6] * n.y + e[10] * n.z;
    const l = Math.hypot(nx, ny, nz) || 1;
    this.nor.push(nx / l, ny / l, nz / l);
    this.col.push(this.c.r, this.c.g, this.c.b);
    this.tags.push(this.t[0], this.t[1], this.t[2], this.t[3]);
  }
  /** Flat triangle, counter-clockwise from the outside. */
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): this {
    tN.subVectors(b, a).cross(tW.subVectors(c, a)).normalize();
    this.vert(a, tN);
    this.vert(b, tN);
    this.vert(c, tN);
    return this;
  }
  tri3(p: readonly number[]): this {
    return this.tri(tA.set(p[0], p[1], p[2]), tB.set(p[3], p[4], p[5]), tC.set(p[6], p[7], p[8]));
  }
  quad3(p: readonly number[]): this {
    this.tri3([p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8]]);
    return this.tri3([p[0], p[1], p[2], p[6], p[7], p[8], p[9], p[10], p[11]]);
  }
  /** Triangle with explicit normals. */
  triN(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, na: THREE.Vector3, nb: THREE.Vector3, nc: THREE.Vector3): this {
    this.vert(a, na);
    this.vert(b, nb);
    this.vert(c, nc);
    return this;
  }
  /** Smooth triangle whose tag.w differs per corner. */
  triTag(p: readonly THREE.Vector3[], n: readonly THREE.Vector3[], w: readonly number[]): this {
    for (let i = 0; i < 3; i += 1) {
      this.t[3] = w[i];
      this.vert(p[i], n[i]);
    }
    this.t[3] = 0;
    return this;
  }
  /** Box centred on (x, y, z). topScale tapers the +y face (x and z). */
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, topScale = 1): this {
    const a = sx / 2;
    const b = sy / 2;
    const c = sz / 2;
    const u = a * topScale;
    const w = c * topScale;
    const y0 = y - b;
    const y1 = y + b;
    this.quad3([x - a, y0, z + c, x + a, y0, z + c, x + u, y1, z + w, x - u, y1, z + w]);
    this.quad3([x + a, y0, z - c, x - a, y0, z - c, x - u, y1, z - w, x + u, y1, z - w]);
    this.quad3([x + a, y0, z + c, x + a, y0, z - c, x + u, y1, z - w, x + u, y1, z + w]);
    this.quad3([x - a, y0, z - c, x - a, y0, z + c, x - u, y1, z + w, x - u, y1, z - w]);
    this.quad3([x - u, y1, z + w, x + u, y1, z + w, x + u, y1, z - w, x - u, y1, z - w]);
    this.quad3([x - a, y0, z - c, x + a, y0, z - c, x + a, y0, z + c, x - a, y0, z + c]);
    return this;
  }
  /** Smooth tapered tube from a to b. */
  tube(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number,
    ra: number, rb: number, sides = 5, caps = false
  ): this {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const l = Math.hypot(dx, dy, dz) || 1;
    tW.set(dx / l, dy / l, dz / l);
    tU.set(0, 1, 0);
    if (Math.abs(tW.y) > 0.9) tU.set(1, 0, 0);
    tU.cross(tW).normalize();
    tV.crossVectors(tW, tU);
    const ux = tU.x, uy = tU.y, uz = tU.z, vx = tV.x, vy = tV.y, vz = tV.z;
    const wx = tW.x, wy = tW.y, wz = tW.z;
    const n0 = new THREE.Vector3();
    const n1 = new THREE.Vector3();
    const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < sides; i += 1) {
      const t0 = (i / sides) * Math.PI * 2;
      const t1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
      n0.set(ux * c0 + vx * s0, uy * c0 + vy * s0, uz * c0 + vz * s0);
      n1.set(ux * c1 + vx * s1, uy * c1 + vy * s1, uz * c1 + vz * s1);
      p[0].set(ax, ay, az).addScaledVector(n0, ra);
      p[1].set(ax, ay, az).addScaledVector(n1, ra);
      p[2].set(bx, by, bz).addScaledVector(n1, rb);
      p[3].set(bx, by, bz).addScaledVector(n0, rb);
      this.triN(p[0], p[1], p[2], n0, n1, n1);
      this.triN(p[0], p[2], p[3], n0, n1, n0);
      if (caps) {
        tA.set(bx, by, bz);
        tN.set(wx, wy, wz);
        this.triN(p[3], p[2], tA, tN, tN, tN);
        tA.set(ax, ay, az);
        tN.set(-wx, -wy, -wz);
        this.triN(p[1], p[0], tA, tN, tN, tN);
      }
    }
    return this;
  }
  /** Low-poly ellipsoid. */
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, seg = 7, rings = 5): this {
    const at = (i: number, j: number, p: THREE.Vector3, n: THREE.Vector3) => {
      const th = (j / rings) * Math.PI;
      const ph = (i / seg) * Math.PI * 2;
      n.set(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
      p.set(x + n.x * rx, y + n.y * ry, z + n.z * rz);
    };
    const p = [0, 1, 2, 3].map(() => new THREE.Vector3());
    const n = [0, 1, 2, 3].map(() => new THREE.Vector3());
    for (let j = 0; j < rings; j += 1) {
      for (let i = 0; i < seg; i += 1) {
        at(i, j + 1, p[0], n[0]);
        at(i + 1, j + 1, p[1], n[1]);
        at(i + 1, j, p[2], n[2]);
        at(i, j, p[3], n[3]);
        if (j < rings - 1) this.triN(p[0], p[1], p[2], n[0], n[1], n[2]);
        if (j > 0) this.triN(p[0], p[2], p[3], n[0], n[2], n[3]);
      }
    }
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aTag', new THREE.Float32BufferAttribute(this.tags, 4));
    const merged = mergeVertices(g, 1e-5);
    g.dispose();
    return merged;
  }
}

// ---------------------------------------------------------------------------------------------
// Materials

/** GLSL: grows an instance so it never covers less than `px` pixels (tiny people stay calm specks, not noise). */
export const minPixels = (worldSize: number, px: number) => `
{
  float depth = -(modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0)).z;
  transformed *= max(1.0, ${px.toFixed(2)} * uPixel * depth / ${worldSize.toFixed(4)});
}`;

export interface LitOptions {
  key: string;
  /** Extra declarations in the vertex shader */
  vertexPars?: string;
  /** Runs after vColor is set (may edit vColor.rgb and vGlow) */
  vertexColor?: string;
  /** Runs after objectNormal exists */
  vertexNormal?: string;
  /** Runs after `transformed` exists */
  vertexPosition?: string;
  fragmentPars?: string;
  /** Runs after diffuseColor is tinted */
  fragmentColor?: string;
  /** How far the dusk shading of the terrain applies (1 = like the slope itself) */
  dusk?: number;
  params?: THREE.MeshLambertMaterialParameters;
}

/** Vertex-coloured Lambert whose aTag.y glows at night. */
export function litMaterial(shared: SharedUniforms, o: LitOptions): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, ...o.params });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aTag;
uniform float uNight, uClock, uPixel;
uniform vec3 uPalette[${PALETTE.length}];
varying vec4 vGlow;
varying float vAltitude;
${o.vertexPars ?? ''}`
      )
      .replace('#include <color_vertex>', `#include <color_vertex>\nvGlow = vec4(vColor.rgb, aTag.y);\n${o.vertexColor ?? ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.vertexNormal ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${o.vertexPosition ?? ''}
#ifdef USE_INSTANCING
vAltitude = (instanceMatrix * vec4(transformed, 1.0)).y;
#else
vAltitude = transformed.y;
#endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNight, uClock;\nvarying vec4 vGlow;\nvarying float vAltitude;\n${o.fragmentPars ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${o.fragmentColor ?? ''}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow.rgb * vGlow.a * uNight;`
      )
      // Same evening as the terrain: the valleys lie in shade, only the heights still catch the sun
      .replace(
        '#include <aomap_fragment>',
        `{
          float dusk = uNight * ${(o.dusk ?? 1).toFixed(2)};
          vec3 luma = vec3(0.3, 0.55, 0.15);
          reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, dot(reflectedLight.indirectDiffuse, luma) * vec3(0.78, 1.0, 1.42), dusk * 0.8);
          reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, dot(reflectedLight.directDiffuse, luma) * vec3(1.16, 0.95, 0.96), dusk * 0.62);
          reflectedLight.directDiffuse *= mix(1.0, mix(0.07, 1.0, smoothstep(1.2, 9.5, vAltitude)), dusk);
        }`
      );
  };
  mat.customProgramCacheKey = () => `ski-${o.key}`;
  return mat;
}

/**
 * Hands the main thread back whenever a building step has used up its share of a frame, so the page keeps
 * scrolling smoothly while the range is put together.
 */
export function createBreather(budget = 8): () => Promise<void> {
  const { scheduler } = globalThis as { scheduler?: { yield?: () => Promise<void> } };
  let since = performance.now();
  return async () => {
    if (performance.now() - since < budget) return;
    if (scheduler?.yield) await scheduler.yield();
    else await new Promise<void>((resolve) => setTimeout(resolve, 0));
    since = performance.now();
  };
}

// ---------------------------------------------------------------------------------------------
// Clearance field: distance to the nearest trail / lift line / building footprint

export class ClearanceField {
  readonly cell = 0.08;
  readonly nx: number;
  readonly nz: number;
  private readonly d: Float32Array;
  static readonly REACH = 0.5;

  constructor() {
    this.nx = Math.ceil((HERO_BOUNDS.x1 - HERO_BOUNDS.x0) / this.cell) + 1;
    this.nz = Math.ceil((HERO_BOUNDS.z1 - HERO_BOUNDS.z0) / this.cell) + 1;
    this.d = new Float32Array(this.nx * this.nz).fill(ClearanceField.REACH);
    for (const t of TRAILS) {
      const pts = sampleTrail(t.points, 44);
      for (const p of pts) this.stamp(p.x, p.z, t.width * 0.5);
    }
  }
  /** Clears the lift lines and terminals (after the towers have dodged the pistes). */
  stampLifts(lifts: readonly LiftSpec[]): void {
    for (const l of lifts) {
      const len = Math.hypot(l.top.x - l.base.x, l.top.z - l.base.z);
      // The peak-to-peak flies far above the forest
      const half = l.id === 'link-peak2peak' ? 0 : (l.kind === 'gondola' ? 0.75 : l.kind === 'carpet' ? 0.3 : 0.6) * U;
      if (half === 0) continue;
      const n = Math.ceil(len / 0.08);
      for (let i = 0; i <= n; i += 1) {
        this.stamp(lerp(l.base.x, l.top.x, i / n), lerp(l.base.z, l.top.z, i / n), half);
      }
    }
    for (const l of lifts) {
      this.stamp(l.base.x, l.base.z, OBJECT_SIZE.station * 0.72);
      this.stamp(l.top.x, l.top.z, OBJECT_SIZE.station * 0.62);
    }
  }
  stamp(x: number, z: number, radius: number): void {
    const reach = radius + ClearanceField.REACH;
    const i0 = Math.max(0, Math.floor((x - reach - HERO_BOUNDS.x0) / this.cell));
    const i1 = Math.min(this.nx - 1, Math.ceil((x + reach - HERO_BOUNDS.x0) / this.cell));
    const j0 = Math.max(0, Math.floor((z - reach - HERO_BOUNDS.z0) / this.cell));
    const j1 = Math.min(this.nz - 1, Math.ceil((z + reach - HERO_BOUNDS.z0) / this.cell));
    for (let j = j0; j <= j1; j += 1) {
      const dz = HERO_BOUNDS.z0 + j * this.cell - z;
      for (let i = i0; i <= i1; i += 1) {
        const dx = HERO_BOUNDS.x0 + i * this.cell - x;
        const v = Math.sqrt(dx * dx + dz * dz) - radius;
        const k = j * this.nx + i;
        if (v < this.d[k]) this.d[k] = v;
      }
    }
  }
  /** Distance to the nearest obstacle edge (negative inside), capped at REACH. */
  at(x: number, z: number): number {
    const i = Math.round((x - HERO_BOUNDS.x0) / this.cell);
    const j = Math.round((z - HERO_BOUNDS.z0) / this.cell);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return -1;
    return this.d[j * this.nx + i];
  }
}

/** Allocation-free height + normal lookup for things that move every frame. */
export class SnowSampler {
  y = 0;
  nx = 0;
  ny = 1;
  nz = 0;
  constructor(private readonly terrain: { heightAt(x: number, z: number): number }) {}
  at(x: number, z: number): void {
    const e = 0.035;
    const t = this.terrain;
    const l = t.heightAt(x - e, z);
    const r = t.heightAt(x + e, z);
    const b = t.heightAt(x, z - e);
    const f = t.heightAt(x, z + e);
    this.y = t.heightAt(x, z);
    const nx = l - r;
    const nz = b - f;
    const k = 1 / Math.sqrt(nx * nx + nz * nz + 4 * e * e);
    this.nx = nx * k;
    this.ny = 2 * e * k;
    this.nz = nz * k;
  }
}
