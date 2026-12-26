/** Cheap overlays on the snow: soft contact shadows, ski tracks, spray and night glow. */
import * as THREE from 'three';
import { GRAVITY, SUN, clamp, type SharedUniforms } from './kit';

const FOG_V_PARS = '#include <fog_pars_vertex>';
const FOG_F_PARS = '#include <fog_pars_fragment>';

/** Instanced soft ellipses laid on the snow. Replaces the one-shot shadow map for moving things. */
export class ShadowDecals {
  readonly mesh: THREE.InstancedMesh;
  private readonly m: Float32Array;
  private used = 0;

  constructor(shared: SharedUniforms, readonly capacity: number) {
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uNight: shared.uNight },
      vertexShader: `
        varying vec3 vP;
        ${FOG_V_PARS}
        void main() {
          // instanceMatrix[1].w is always 0, so the strength travels in the last matrix element
          float strength = instanceMatrix[3].w;
          vP = vec3(position.xz, strength);
          vec4 mvPosition = viewMatrix * vec4((instanceMatrix * vec4(position, 0.0)).xyz + instanceMatrix[3].xyz, 1.0);
          mvPosition.xyz *= 1.0 - 0.0003;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        varying vec3 vP;
        uniform float uNight;
        ${FOG_F_PARS}
        void main() {
          float d = dot(vP.xy, vP.xy);
          float soft = 1.0 - smoothstep(0.1, 1.0, d);
          // Negative strength is light instead of shade: headlights on the road
          float a = vP.z > 0.0 ? vP.z * soft * mix(0.5, 0.6, uNight) : -vP.z * soft * uNight;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vP.z > 0.0 ? mix(vec3(0.09, 0.17, 0.33), vec3(0.01, 0.02, 0.05), uNight) : vec3(1.0, 0.8, 0.5), a);
          #include <fog_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    this.m = this.mesh.instanceMatrix.array as Float32Array;
  }
  add(): number {
    this.used += 1;
    this.mesh.count = this.used;
    return this.used - 1;
  }
  /** Ellipse on the snow, long axis (hx,hz), half sizes a (long) and b. */
  place(
    i: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, hx: number, hz: number,
    a: number, b: number, strength: number
  ): void {
    const d = hx * nx + hz * nz;
    let fx = hx - nx * d;
    let fy = -ny * d;
    let fz = hz - nz * d;
    const l = 1 / Math.sqrt(fx * fx + fy * fy + fz * fz);
    fx *= l;
    fy *= l;
    fz *= l;
    const m = this.m;
    const o = i * 16;
    m[o] = (ny * fz - nz * fy) * b;
    m[o + 1] = (nz * fx - nx * fz) * b;
    m[o + 2] = (nx * fy - ny * fx) * b;
    m[o + 8] = fx * a;
    m[o + 9] = fy * a;
    m[o + 10] = fz * a;
    m[o + 12] = x + nx * 0.006;
    m[o + 13] = y + ny * 0.006;
    m[o + 14] = z + nz * 0.006;
    m[o + 15] = strength;
  }
  flush(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

/** Direction shadows fall on the ground. */
export const SHADOW_DIR = (() => {
  const l = Math.hypot(SUN.x, SUN.z);
  return { x: -SUN.x / l, z: -SUN.z / l, stretch: l / SUN.y };
})();

/** Twin ski tracks: a ring buffer of short instanced segments that fade with age. */
export class SkiTracks {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly a: Float32Array;
  private readonly b: Float32Array;
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private readonly ranges: { start: number; count: number }[];
  private head = 0;
  private dirtyFrom = -1;
  private wrapped = false;

  constructor(shared: SharedUniforms, readonly capacity: number, life: number) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 0, 1, -1, 0, 1], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new Float32Array(capacity * 4);
    this.b = new Float32Array(capacity * 4);
    for (let i = 0; i < capacity; i += 1) this.a[i * 4 + 3] = -1e3;
    const aa = new THREE.InstancedBufferAttribute(this.a, 4);
    const bb = new THREE.InstancedBufferAttribute(this.b, 4);
    aa.setUsage(THREE.DynamicDrawUsage);
    bb.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aFrom', aa);
    g.setAttribute('aTo', bb);
    g.instanceCount = capacity;
    this.geo = g;
    this.attrs = [aa, bb];
    this.ranges = [{ start: 0, count: 0 }, { start: 0, count: 0 }];
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uNight: shared.uNight,
        uClock: shared.uClock,
        uPixel: shared.uPixel,
        uLife: { value: life },
      },
      vertexShader: `
        attribute vec4 aFrom; // xyz, birth
        attribute vec4 aTo;   // xyz, half width
        uniform float uClock, uLife, uPixel;
        varying vec3 vT;
        ${FOG_V_PARS}
        void main() {
          float age = (uClock - aFrom.w + position.z * -0.1) / uLife;
          // Never thinner than a pixel: thin tracks fade instead of flickering
          float px = uPixel * -(viewMatrix * vec4(aFrom.xyz, 1.0)).z;
          float w = max(aTo.w, px * 0.6);
          vT = vec3(position.x, age, clamp(aTo.w / (px * 2.2), 0.0, 1.0));
          vec3 d = aTo.xyz - aFrom.xyz;
          vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), d) + vec3(1e-5, 0.0, 0.0));
          vec3 p = mix(aFrom.xyz, aTo.xyz, position.z) + side * position.x * w;
          vec4 mvPosition = viewMatrix * vec4(age > 1.0 ? aFrom.xyz : p, 1.0);
          mvPosition.xyz *= 1.0 - 0.00025;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        varying vec3 vT;
        uniform float uNight;
        ${FOG_F_PARS}
        void main() {
          float line = mix(0.32, smoothstep(0.32, 0.1, abs(abs(vT.x) - 0.62)), smoothstep(0.35, 1.0, vT.z));
          float a = line * (1.0 - smoothstep(0.25, 1.0, vT.y)) * mix(0.34, 0.4, uNight) * (0.45 + 0.55 * vT.z);
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(vec3(0.32, 0.47, 0.7), vec3(0.03, 0.06, 0.13), uNight), a);
          #include <fog_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }
  stamp(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, half: number, now: number): void {
    const o = this.head * 4;
    const a = this.a;
    const b = this.b;
    a[o] = x0;
    a[o + 1] = y0 + 0.005;
    a[o + 2] = z0;
    a[o + 3] = now;
    b[o] = x1;
    b[o + 1] = y1 + 0.005;
    b[o + 2] = z1;
    b[o + 3] = half;
    if (this.dirtyFrom < 0) this.dirtyFrom = this.head;
    this.head += 1;
    if (this.head >= this.capacity) {
      this.head = 0;
      this.wrapped = true;
    }
  }
  flush(): void {
    if (this.dirtyFrom < 0) return;
    for (let i = 0; i < 2; i += 1) {
      const at = this.attrs[i];
      // Upload only what changed (whole buffer on the rare wrap); reuses the range objects
      if (!this.wrapped) {
        const r = this.ranges[i];
        r.start = this.dirtyFrom * 4;
        r.count = (this.head - this.dirtyFrom) * 4;
        at.updateRanges.push(r);
      } else {
        at.updateRanges.length = 0;
      }
      at.needsUpdate = true;
    }
    this.dirtyFrom = -1;
    this.wrapped = false;
  }
  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Snow spray: a small CPU-stepped pool drawn as soft points. */
export class SnowSpray {
  readonly points: THREE.Points;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly d: Float32Array;
  private head = 0;

  constructor(shared: SharedUniforms, readonly capacity: number) {
    const g = new THREE.BufferGeometry();
    this.p = new Float32Array(capacity * 3).fill(-50);
    this.v = new Float32Array(capacity * 3);
    this.d = new Float32Array(capacity * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aData', new THREE.BufferAttribute(this.d, 2).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uNight: shared.uNight,
        uPixel: shared.uPixel,
      },
      vertexShader: `
        attribute vec2 aData; // life 1..0, size
        uniform float uPixel;
        varying float vLife;
        ${FOG_V_PARS}
        void main() {
          vLife = aData.x;
          vec4 mvPosition = viewMatrix * vec4(position, 1.0);
          gl_Position = aData.x <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mvPosition;
          float size = aData.y * (1.7 - aData.x) / (uPixel * -mvPosition.z);
          vLife *= min(1.0, size * 0.5);
          gl_PointSize = clamp(size, 1.5, 64.0);
          #include <fog_vertex>
        }`,
      fragmentShader: `
        varying float vLife;
        uniform float uNight;
        ${FOG_F_PARS}
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.05, d) * vLife * 0.6;
          if (a < 0.01) discard;
          gl_FragColor = vec4(mix(vec3(0.97, 0.985, 1.0), vec3(0.55, 0.63, 0.8), uNight), a);
          #include <fog_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number): void {
    const i = this.head;
    this.head = (i + 1) % this.capacity;
    this.p[i * 3] = x;
    this.p[i * 3 + 1] = y;
    this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx;
    this.v[i * 3 + 1] = vy;
    this.v[i * 3 + 2] = vz;
    this.d[i * 2] = 1;
    this.d[i * 2 + 1] = size;
  }
  step(dt: number): void {
    const { p, v, d } = this;
    for (let i = 0; i < this.capacity; i += 1) {
      if (d[i * 2] <= 0) continue;
      d[i * 2] -= dt;
      v[i * 3 + 1] -= GRAVITY * dt;
      p[i * 3] += v[i * 3] * dt;
      p[i * 3 + 1] += v[i * 3 + 1] * dt;
      p[i * 3 + 2] += v[i * 3 + 2] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.aData.needsUpdate = true;
  }
  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

export interface GlowSource {
  x: number;
  y: number;
  z: number;
  size: number;
  color: number;
  pool: number;
}

/** Night only: halos round the lamps and warm pools of light draped on the snow. */
export class NightGlow {
  readonly objects: THREE.Object3D[] = [];
  private readonly halo: THREE.Points;
  private readonly pools: THREE.Mesh;

  constructor(shared: SharedUniforms, lights: readonly GlowSource[], heightAt: (x: number, z: number) => number, cell = 0.08) {
    const pos: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const c = new THREE.Color();
    const pp: number[] = [];
    const pc: number[] = [];
    const pu: number[] = [];
    const idx: number[] = [];
    for (const l of lights) {
      c.set(l.color).convertLinearToSRGB();
      pos.push(l.x, l.y, l.z);
      col.push(c.r, c.g, c.b);
      size.push(l.size);
      if (l.pool <= 0) continue;
      // Patch fine enough to follow the snow; light dies out where the ground falls away from the lamp
      const n = Math.ceil((l.pool * 2) / cell);
      const start = pp.length / 3;
      for (let j = 0; j <= n; j += 1) {
        for (let i = 0; i <= n; i += 1) {
          const u = (i / n) * 2 - 1;
          const v = (j / n) * 2 - 1;
          const x = l.x + u * l.pool;
          const z = l.z + v * l.pool;
          const y = heightAt(x, z);
          const reach = clamp(1 - (Math.abs(l.y - y) - 0.3) / 0.35, 0, 1);
          pp.push(x, y + 0.004, z);
          pc.push(c.r * reach, c.g * reach, c.b * reach);
          pu.push(u, v);
          if (i < n && j < n && Math.hypot(u + 1 / n, v + 1 / n) < 1 + 1 / n) {
            const k = start + j * (n + 1) + i;
            idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
          }
        }
      }
    }
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    hg.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
    hg.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
    const common = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false } as const;
    this.halo = new THREE.Points(
      hg,
      new THREE.ShaderMaterial({
        ...common,
        uniforms: { uNight: shared.uNight, uPixel: shared.uPixel },
        vertexShader: `
          attribute vec3 aColor;
          attribute float aSize;
          uniform float uPixel;
          varying vec3 vC;
          void main() {
            vC = aColor;
            vec4 mv = viewMatrix * vec4(position, 1.0);
            mv.xyz *= 1.0 - 0.03 / max(1.0, -mv.z);
            gl_Position = projectionMatrix * mv;
            float size = aSize / (uPixel * -mv.z);
            vC *= clamp(size / 7.0, 0.35, 1.0);
            gl_PointSize = clamp(size, 4.0, 200.0);
          }`,
        fragmentShader: `
          uniform float uNight;
          varying vec3 vC;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float a = max(0.0, 1.0 - d);
            gl_FragColor = vec4(vC * (a * a * a * 0.5 + smoothstep(0.16, 0.0, d) * 0.7) * uNight, 1.0);
          }`,
      })
    );
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
    pg.setAttribute('aColor', new THREE.Float32BufferAttribute(pc, 3));
    pg.setAttribute('aUv', new THREE.Float32BufferAttribute(pu, 2));
    pg.setIndex(idx);
    this.pools = new THREE.Mesh(
      pg,
      new THREE.ShaderMaterial({
        ...common,
        uniforms: { uNight: shared.uNight },
        vertexShader: `
          attribute vec3 aColor;
          attribute vec2 aUv;
          varying vec3 vC;
          varying vec2 vU;
          void main() {
            vC = aColor;
            vU = aUv;
            vec4 mv = viewMatrix * vec4(position, 1.0);
            mv.xyz *= 1.0 - 0.02 / max(1.0, -mv.z);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform float uNight;
          varying vec3 vC;
          varying vec2 vU;
          void main() {
            float a = max(0.0, 1.0 - dot(vU, vU));
            gl_FragColor = vec4(vC * vec3(1.0, 0.82, 0.6) * a * a * 0.3 * uNight, 1.0);
          }`,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    this.halo.renderOrder = 6;
    this.pools.renderOrder = 1;
    this.halo.frustumCulled = false;
    this.pools.frustumCulled = false;
    this.objects.push(this.pools, this.halo);
  }
  setNight(on: boolean): void {
    this.halo.visible = on;
    this.pools.visible = on;
  }
  dispose(): void {
    for (const o of [this.halo, this.pools]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  }
}
