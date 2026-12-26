/** Snow-dusted conifers, scattered like blue noise wherever the terrain says there is forest. */
import * as THREE from 'three';
import { ClearanceField, MeshBuilder, clamp, lerp, litMaterial, makeRng, smooth, type Rng, type SharedUniforms } from './kit';
import { HERO_BOUNDS, OBJECT_SIZE, TRAILS, sampleTrail, type SkiRangeQuality } from './layout';
import type { TerrainBundle } from './terrain';

interface Shape {
  tiers: number;
  radius: number;
  sides: number;
  droop: number;
  taper: number;
  heavy: number;
}
const SPRUCE: Shape = { tiers: 3, radius: 0.23, sides: 5, droop: 0.05, taper: 0.8, heavy: 0.02 };
/** Broad, snow-laden fir */
const FIR: Shape = { tiers: 2, radius: 0.28, sides: 6, droop: 0.075, taper: 0.8, heavy: 0.16 };
/** One of the four plain spires in a clump */
const SPIRE: Shape = { tiers: 1, radius: 0.24, sides: 4, droop: 0.03, taper: 0.8, heavy: -0.08 };

function grow(b: MeshBuilder, shape: Shape, r: Rng, ox: number, oz: number, size: number): void {
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const green = new THREE.Color(0x2a4a3a).offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.035).getHex();
  b.color(green);
  for (let t = 0; t < shape.tiers; t += 1) {
    const k = t / shape.tiers;
    const bottom = shape.tiers === 1 ? 0 : lerp(0.05, 0.86, k ** 0.95);
    const top = t === shape.tiers - 1 ? 1 : bottom + 0.5 - k * 0.1;
    const rad = shape.radius * (1 - k * shape.taper);
    const spin = r() * 6.28;
    const rim: { x: number; y: number; z: number; tip: boolean }[] = [];
    for (let i = 0; i < shape.sides; i += 1) {
      const a = spin + ((i + (r() - 0.5) * 0.35) / shape.sides) * Math.PI * 2;
      const tip = shape.tiers > 1 && i % 2 === 0;
      const q = rad * (tip ? 1.02 + r() * 0.16 : shape.tiers > 1 ? 0.72 : 1);
      rim.push({ x: Math.cos(a) * q, z: Math.sin(a) * q, y: bottom + (tip ? -shape.droop * 0.6 : shape.droop) + r() * 0.02, tip });
    }
    for (let i = 0; i < shape.sides; i += 1) {
      const u = rim[i];
      const v = rim[(i + 1) % shape.sides];
      p[0].set(ox, top * size, oz);
      p[1].set(ox + v.x * size, v.y * size, oz + v.z * size);
      p[2].set(ox + u.x * size, u.y * size, oz + u.z * size);
      n[0].set(0, 1, 0);
      n[1].set(v.x, rad * 0.55, v.z).normalize();
      n[2].set(u.x, rad * 0.55, u.z).normalize();
      // Snow load per corner: heavy at the top of each tier and on the bough tips
      b.triTag(p, n, [0.95 + shape.heavy, (v.tip ? 0.42 : 0.04) + shape.heavy, (u.tip ? 0.42 : 0.04) + shape.heavy]);
    }
  }
}

/** Unit-height models: 0 = clump of four plain spires (the mass of the forest), 1 = spruce, 2 = fir. */
function buildModel(variant: number): THREE.BufferGeometry {
  const b = new MeshBuilder().frame(0, 0, 0).tag();
  const r = makeRng(11 + variant * 7);
  if (variant === 1) grow(b, SPRUCE, r, 0, 0, 1);
  else if (variant === 2) grow(b, FIR, r, 0, 0, 1);
  else {
    const at = [[-0.2, -0.16, 1], [0.24, -0.1, 0.84], [0.02, 0.25, 0.92], [-0.3, 0.22, 0.68]];
    for (const [x, z, size] of at) grow(b, SPIRE, r, x, z, size);
  }
  return b.build();
}
const VARIANTS = 3;

const REGIONS = [-3, Infinity];
/** Trees thin out and shrink on the way up to this height. */
const TREELINE = 7;

/** Coarse mask of everything within a couple of units of a piste. */
function nearPistes(): (x: number, z: number) => boolean {
  const cell = 0.5;
  const reach = 1.9;
  const { x0, x1, z0, z1 } = HERO_BOUNDS;
  const nx = Math.ceil((x1 - x0) / cell);
  const nz = Math.ceil((z1 - z0) / cell);
  const mask = new Uint8Array(nx * nz);
  for (const t of TRAILS) {
    for (const p of sampleTrail(t.points, 6)) {
      for (let j = Math.max(0, Math.floor((p.z - reach - z0) / cell)); j <= Math.min(nz - 1, Math.floor((p.z + reach - z0) / cell)); j += 1) {
        for (let i = Math.max(0, Math.floor((p.x - reach - x0) / cell)); i <= Math.min(nx - 1, Math.floor((p.x + reach - x0) / cell)); i += 1) {
          const dx = x0 + (i + 0.5) * cell - p.x;
          const dz = z0 + (j + 0.5) * cell - p.z;
          if (dx * dx + dz * dz < reach * reach) mask[j * nx + i] = 1;
        }
      }
    }
  }
  return (x, z) => mask[Math.floor((z - z0) / cell) * nx + Math.floor((x - x0) / cell)] === 1;
}

const UP = { x: 0, y: 1, z: 0 };

interface Foothills {
  heightAt(x: number, z: number): number;
  /** 0..1, the same woods the terrain paints */
  woods(x: number, z: number): number;
}

/**
 * Heights and woods of the coarse terrain around the hero massif, read from its own mesh and texture
 * (before the texture's canvas is handed to the GPU). Null when the terrain is built differently.
 */
function wideForest(terrain: TerrainBundle): Foothills | null {
  const wide = terrain.group.children.find(
    (o): o is THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> =>
      o instanceof THREE.Mesh && o.material instanceof THREE.MeshLambertMaterial && o.material.defines?.WIDE !== undefined
  );
  if (!wide) return null;
  const probe = { uniforms: {}, vertexShader: '', fragmentShader: '' } as THREE.WebGLProgramParametersWithUniforms;
  wide.material.onBeforeCompile(probe, null as unknown as THREE.WebGLRenderer);
  const canvas = (probe.uniforms.uMapB?.value as THREE.Texture | null)?.image as HTMLCanvasElement | undefined;
  const rect = probe.uniforms.uRect?.value as THREE.Vector4 | undefined;
  const ctx = canvas?.width ? canvas.getContext('2d') : null;
  if (!canvas || !rect || !ctx) return null;
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const p = wide.geometry.getAttribute('position').array;
  const xs: number[] = [p[0]];
  while (p[xs.length * 3 + 2] === p[2]) xs.push(p[xs.length * 3]);
  const zs: number[] = [];
  for (let k = 0; k < p.length; k += xs.length * 3) zs.push(p[k + 2]);
  const slot = (lines: number[], v: number) => {
    let i = 0;
    while (i < lines.length - 2 && lines[i + 1] <= v) i += 1;
    return i;
  };
  return {
    heightAt(x, z) {
      const i = slot(xs, x);
      const j = slot(zs, z);
      const s = clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1);
      const t = clamp((z - zs[j]) / (zs[j + 1] - zs[j]), 0, 1);
      const h = (di: number, dj: number) => p[((j + dj) * xs.length + i + di) * 3 + 1];
      const b = h(1, 0);
      const c = h(0, 1);
      if (s + t <= 1) return h(0, 0) * (1 - s - t) + b * s + c * t;
      return h(1, 1) * (s + t - 1) + c * (1 - s) + b * (1 - t);
    },
    woods(x, z) {
      const i = clamp(Math.floor(((x - rect.x) / rect.z) * width), 0, width - 1);
      const j = clamp(Math.floor(((z - rect.y) / rect.w) * height), 0, height - 1);
      return data[(j * width + i) * 4 + 2] / 255;
    },
  };
}

export class Forest {
  readonly meshes: THREE.InstancedMesh[] = [];
  readonly count: number;

  constructor(shared: SharedUniforms, terrain: TerrainBundle, field: ClearanceField, quality: SkiRangeQuality) {
    const high = quality === 'high';
    const target = high ? 26400 : 7200;
    const rng = makeRng(90210);
    const { x0, x1, z0, z1 } = HERO_BOUNDS;
    const { treeMin, treeMax } = OBJECT_SIZE;
    const cell = 0.16;
    const gx = Math.ceil((x1 - x0) / cell);
    const gz = Math.ceil((z1 - z0) / cell);
    // Linked lists per cell: no garbage while sampling
    const heads = new Int32Array(gx * gz).fill(-1);
    const next = new Int32Array(target);
    const foothills = wideForest(terrain);
    const extra = foothills ? (high ? 2800 : 700) : 0;
    const found = new Float32Array((target + extra) * 4); // x z height variant
    const spread = high ? 1 : 1.7;
    const tries = high ? 420000 : 130000;
    // First pass fills the woods around the pistes, the second spends what is left on the far slopes
    const near = nearPistes();
    let n = 0;
    for (let i = 0; i < tries && n < target; i += 1) {
      const x = lerp(x0 + 0.2, x1 - 0.2, rng());
      const z = lerp(z0 + 0.2, z1 - 0.2, rng());
      if (i < tries * 0.62 && !near(x, z)) continue;
      if (i < tries * 0.62 && n > target * 0.72) continue;
      // The camera rarely sees behind the crest
      if (z < -5 && rng() > 0.35) continue;
      let density = terrain.forestAt(x, z);
      if (density < 0.03) continue;
      const c = field.at(x, z);
      if (c < 0.03) continue;
      const y = terrain.heightAt(x, z);
      const alpine = smooth(TREELINE - 2.2, TREELINE + 0.4, y);
      const patch = 0.5 + 0.5 * Math.sin(x * 1.13 + Math.sin(z * 0.91) * 1.7) * Math.cos(z * 1.27 - x * 0.43);
      density *= (0.55 + 0.75 * patch) * (1 - alpine * 0.92);
      // Thick wall of timber along every cut
      if (c < 0.22) density = Math.min(1, density * 1.8 + 0.06 * (1 - alpine));
      if (rng() > density * 1.25) continue;
      const h = lerp(treeMin, treeMax, rng() ** 1.3 * (1 - alpine * 0.75)) * (high ? 1 : 1.18);
      if (c < h * 0.2) continue;
      const gap = lerp(0.24, 0.1, clamp(density, 0, 1)) * spread * (0.62 + (h / treeMax) * 0.55);
      const v = rng();
      const variant = v < 0.6 ? 0 : v < 0.8 ? 1 : 2;
      if (variant === 0 && c < h * 0.45) continue;
      const cx = Math.floor((x - x0) / cell);
      const cz = Math.floor((z - z0) / cell);
      const reach = Math.ceil(gap / cell);
      let clash = false;
      for (let j = Math.max(0, cz - reach); j <= Math.min(gz - 1, cz + reach) && !clash; j += 1) {
        for (let k = Math.max(0, cx - reach); k <= Math.min(gx - 1, cx + reach) && !clash; k += 1) {
          for (let o = heads[j * gx + k]; o >= 0; o = next[o]) {
            const ddx = found[o * 4] - x;
            const ddz = found[o * 4 + 1] - z;
            if (ddx * ddx + ddz * ddz < gap * gap) {
              clash = true;
              break;
            }
          }
        }
      }
      if (clash) continue;
      const key = cz * gx + cx;
      next[n] = heads[key];
      heads[key] = n;
      found[n * 4] = x;
      found[n * 4 + 1] = z;
      found[n * 4 + 2] = h;
      found[n * 4 + 3] = variant;
      n += 1;
    }
    // Rougher woods on the foreground hills and the flanks, where the detailed terrain ends
    const inside = n;
    for (let i = 0; foothills && i < extra * 14 && n < inside + extra; i += 1) {
      const x = lerp(x0 - 11, x1 + 11, rng());
      const z = lerp(-6, z1 + 11, rng());
      if (x > x0 - 0.2 && x < x1 + 0.2 && z < z1 + 0.2) continue;
      if (rng() * 0.8 > foothills.woods(x, z) - 0.12) continue;
      found[n * 4] = x;
      found[n * 4 + 1] = z;
      found[n * 4 + 2] = lerp(treeMin, treeMax, 0.35 + rng() * 0.65) * (high ? 1 : 1.18);
      n += 1;
    }
    this.count = n;

    const mat = litMaterial(shared, {
      key: 'tree',
      vertexPars: 'attribute float aSnow;\nvarying vec4 vTree;',
      vertexPosition: 'vTree = vec4(aTag.w + aSnow, position * 7.0 + instanceMatrix[3].xyz * 17.0);',
      fragmentPars: 'varying vec4 vTree;',
      fragmentColor: `
        {
          vec3 q = vTree.yzw;
          // Crisp snow line up close, a quiet average once a tree is only a few pixels tall
          float w = clamp(fwidth(vTree.x), 0.0, 1.0);
          float n = sin(q.x * 2.1 + sin(q.y * 3.3)) * sin(q.z * 2.4 + sin(q.x * 1.7)) * 0.5 * (1.0 - smoothstep(0.1, 0.5, w));
          float snow = mix(smoothstep(0.5 - w * 0.5, 0.62 + w * 0.5, vTree.x + n * 0.28), 0.2, smoothstep(0.25, 0.9, w));
          // After sunset the snow on the boughs is as grey as the forest around it
          diffuseColor.rgb = mix(mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + vec3(0.045, 0.07, 0.09), uNight), mix(vec3(0.86, 0.91, 0.97), vec3(0.5, 0.56, 0.65), uNight), snow);
        }`,
    });
    const geos = Array.from({ length: VARIANTS }, (_, i) => buildModel(i));
    const buckets: number[][] = Array.from({ length: VARIANTS * REGIONS.length }, () => []);
    for (let i = 0; i < n * 4; i += 4) {
      const region = REGIONS.findIndex((e) => found[i] < e);
      buckets[region * VARIANTS + found[i + 3]].push(i);
    }
    const m = new THREE.Matrix4();
    const tint = new THREE.Color();
    buckets.forEach((list, b) => {
      if (list.length === 0) return;
      const geo = geos[b % VARIANTS].clone();
      const snow = new Float32Array(list.length);
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((o, i) => {
        const [x, z, h] = [found[o], found[o + 1], found[o + 2]];
        const outside = o >= inside * 4 && foothills !== null;
        const y = outside ? foothills.heightAt(x, z) : terrain.heightAt(x, z);
        const fat = h * (0.95 + rng() * 0.3);
        const yaw = rng() * 6.28;
        const c = Math.cos(yaw) * fat;
        const q = Math.sin(yaw) * fat;
        // Trunks stay plumb while the footprint shears with the slope
        const n = outside ? UP : terrain.normalAt(x, z);
        const sx = clamp(-n.x / n.y, -1.6, 1.6) * (b % VARIANTS === 0 ? 1 : 0.4);
        const sz = clamp(-n.z / n.y, -1.6, 1.6) * (b % VARIANTS === 0 ? 1 : 0.4);
        m.set(
          c, (rng() - 0.5) * 0.08 * h, q, x,
          c * sx - q * sz, h, q * sx + c * sz, y - 0.008,
          -q, (rng() - 0.5) * 0.08 * h, c, z,
          0, 0, 0, 1
        );
        mesh.setMatrixAt(i, m);
        tint.setHSL(0.37 + rng() * 0.07, 0.12 + rng() * 0.2, 0.72 + rng() * 0.26);
        mesh.setColorAt(i, tint);
        snow[i] = (rng() - 0.5) * 0.24 + smooth(1.5, 9, y) * 0.26;
      });
      geo.setAttribute('aSnow', new THREE.InstancedBufferAttribute(snow, 1));
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.matrixAutoUpdate = false;
      this.meshes.push(mesh);
    });
    geos.forEach((g) => g.dispose());
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
  }
}
