/**
 * Three.js engine for the U12 -> U18 ski range. Loaded lazily (dynamic import) right before the
 * section scrolls into view, so three.js never touches the initial page bundle.
 */
import * as THREE from 'three';
import { HERO_BOUNDS, SUN_DIR, type SkiRangeQuality, type SkiRangeTheme } from './layout';
import { createResort, type ResortBundle } from './resort';
import { createTerrain, type TerrainBundle } from './terrain';
import { PlaceAuras, type AuraSpec } from './auras';

export const CAMERA_FOV = 24;

export interface RangeView {
  /** Look-at target */
  x: number;
  y: number;
  z: number;
  distance: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** Shifts the picture in CSS px (makes room for the inspector panel) */
  shiftX: number;
  shiftY: number;
}

export interface ScreenPoint {
  sx: number;
  sy: number;
  depth: number;
  visible: boolean;
}

interface ThemeLook {
  zenith: number;
  mid: number;
  horizon: number;
  glow: number;
  glowStrength: number;
  fog: number;
  sun: number;
  sunIntensity: number;
  skyFill: number;
  groundFill: number;
  fillIntensity: number;
  exposure: number;
  stars: number;
  flakeOpacity: number;
}

const LOOKS: Record<SkiRangeTheme, ThemeLook> = {
  snow: {
    zenith: 0x6fa8de,
    mid: 0x9cc6ea,
    horizon: 0xcfe2f3,
    glow: 0xfff1d6,
    glowStrength: 0.5,
    fog: 0xcfe0ef,
    sun: 0xfff3df,
    sunIntensity: 3.3,
    skyFill: 0xa9cbf2,
    groundFill: 0xdfe8f2,
    fillIntensity: 1.35,
    exposure: 0.92,
    stars: 0,
    flakeOpacity: 0.55,
  },
  dark: {
    zenith: 0x08090b,
    mid: 0x101a2c,
    horizon: 0x33425f,
    glow: 0xe8895a,
    glowStrength: 0.12,
    fog: 0x24324b,
    sun: 0xffd0a8,
    sunIntensity: 2.1,
    skyFill: 0x5d7fb8,
    groundFill: 0x1c2740,
    fillIntensity: 1.0,
    exposure: 1.0,
    stars: 1,
    flakeOpacity: 0.5,
  },
};

const SKY_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const SKY_FRAGMENT = `
varying vec2 vUv;
uniform vec3 uZenith, uMid, uHorizon, uGlow, uPage;
uniform float uMelt, uGlowStrength, uStars, uAspect, uHorizonY, uTime, uYaw;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  float h = clamp((vUv.y - uHorizonY) / max(0.05, 1.0 - uHorizonY), 0.0, 1.0);
  vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.62, h));
  c = mix(c, uZenith, smoothstep(0.35, 1.0, h));
  // Low, wide afterglow that hugs the ridgeline instead of floating in the sky
  float gx = (vUv.x - (0.1 - uYaw * 0.35)) * 1.25;
  c += uGlow * uGlowStrength * exp(-gx * gx * 3.2) * exp(-h * 5.5);
  if (uStars > 0.5) {
    vec2 g = vec2((vUv.x - uYaw * 0.35) * uAspect, vUv.y) * 62.0;
    vec2 id = floor(g);
    float r = hash(id);
    vec2 o = fract(g) - 0.5 - (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.7;
    float tw = 0.7 + 0.3 * sin(uTime * 1.3 + r * 40.0);
    c += vec3(0.78, 0.86, 1.0) * step(0.93, r) * smoothstep(0.09, 0.0, length(o)) * tw * smoothstep(0.3, 0.8, h) * 0.7;
  }
  // Melt into the page background so the scene has no hard top edge
  c = mix(c, uPage, smoothstep(uMelt, 1.0, h));
  // Fine dither: these dark gradients band visibly in 8 bits
  c += (hash(gl_FragCoord.xy * 0.017) - 0.5) / 420.0;
  gl_FragColor = vec4(max(c, 0.0), 1.0);
  #include <colorspace_fragment>
}`;

const FLAKE_VERTEX = `
attribute float aSeed;
uniform float uTime, uPixel, uSpread;
uniform vec3 uCenter;
varying float vFade;
void main() {
  vec3 q = position;
  q.y = fract(q.y - uTime * (0.009 + aSeed * 0.009));
  q.x = fract(q.x + sin(uTime * 0.12 + aSeed * 40.0) * 0.012 + uTime * 0.003);
  vec3 w = uCenter + (q - 0.5) * vec3(uSpread * 1.5, uSpread * 0.62, uSpread * 0.9);
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uPixel * (1.1 + aSeed * 1.7) * (uSpread * 1.8 / max(1.0, -mv.z)), 1.0, 5.0 * uPixel);
  vFade = smoothstep(0.0, 0.12, q.y) * smoothstep(1.0, 0.85, q.y);
}`;

const FLAKE_FRAGMENT = `
uniform float uOpacity;
varying float vFade;
void main() {
  float d = length(gl_PointCoord - 0.5);
  gl_FragColor = vec4(1.0, 1.0, 1.0, smoothstep(0.5, 0.12, d) * vFade * uOpacity);
}`;

export class SkiRangeEngine {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 1, 420);
  readonly renderer: THREE.WebGLRenderer;
  terrain: TerrainBundle | null = null;
  resort: ResortBundle | null = null;
  readonly auras: PlaceAuras;

  private readonly quality: SkiRangeQuality;
  private theme: SkiRangeTheme;
  private motion = true;
  private width = 1;
  private height = 1;
  private maxRatio = 1;
  private ratio = 1;
  private slowFrames = 0;
  private fastFrames = 0;
  private disposed = false;
  private readonly fog = new THREE.Fog(0xffffff, 60, 240);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  private readonly fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  private readonly skyUniforms = {
    uZenith: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGlow: { value: new THREE.Color() },
    uPage: { value: new THREE.Color() },
    uGlowStrength: { value: 0 },
    uMelt: { value: 0.45 },
    uStars: { value: 0 },
    uAspect: { value: 1 },
    uHorizonY: { value: 0.4 },
    uTime: { value: 0 },
    uYaw: { value: 0 },
  };
  private readonly flakeUniforms = {
    uTime: { value: 0 },
    uPixel: { value: 1 },
    uSpread: { value: 60 },
    uCenter: { value: new THREE.Vector3() },
    uOpacity: { value: 0.5 },
  };
  private readonly tmp = new THREE.Vector3();
  private debugView: RangeView | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    opts: { quality: SkiRangeQuality; theme: SkiRangeTheme; pageColor: string; places: readonly AuraSpec[] }
  ) {
    this.quality = opts.quality;
    this.theme = opts.theme;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    // Static casters only: rendered once after the resort is built
    r.shadowMap.autoUpdate = false;

    this.scene.fog = this.fog;
    this.auras = new PlaceAuras(opts.places);
    this.scene.add(this.buildSky(), this.buildFlakes(), this.auras.group);

    const cx = (HERO_BOUNDS.x0 + HERO_BOUNDS.x1) / 2;
    const cz = (HERO_BOUNDS.z0 + HERO_BOUNDS.z1) / 2;
    const dir = new THREE.Vector3(...SUN_DIR).normalize();
    this.sun.target.position.set(cx, 2, cz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 70);
    this.sun.castShadow = true;
    const size = opts.quality === 'high' ? 4096 : 2048;
    this.sun.shadow.mapSize.set(Math.min(size, r.capabilities.maxTextureSize), Math.min(size, r.capabilities.maxTextureSize));
    const sc = this.sun.shadow.camera;
    sc.left = -50;
    sc.right = 50;
    sc.top = 32;
    sc.bottom = -32;
    sc.near = 5;
    sc.far = 150;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.intensity = 0.8;
    this.scene.add(this.sun, this.sun.target, this.fill);
    this.setTheme(opts.theme, opts.pageColor);
  }

  private buildSky(): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        uniforms: this.skyUniforms,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      })
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = -1000;
    return mesh;
  }

  private buildFlakes(): THREE.Points {
    const count = this.quality === 'high' ? 420 : 160;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    let s = 20142022;
    const rnd = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < count; i += 1) {
      pos[i * 3] = rnd();
      pos[i * 3 + 1] = rnd();
      pos[i * 3 + 2] = rnd();
      seed[i] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const points = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: FLAKE_VERTEX,
        fragmentShader: FLAKE_FRAGMENT,
        uniforms: this.flakeUniforms,
        transparent: true,
        depthWrite: false,
      })
    );
    points.frustumCulled = false;
    points.renderOrder = 1000;
    return points;
  }

  async load(): Promise<void> {
    const terrain = await createTerrain({ quality: this.quality, theme: this.theme });
    if (this.disposed) {
      terrain.dispose();
      return;
    }
    const resort = await createResort(terrain, { quality: this.quality, theme: this.theme });
    if (this.disposed) {
      resort.dispose();
      terrain.dispose();
      return;
    }
    this.terrain = terrain;
    this.scene.add(terrain.group);
    this.resort = resort;
    this.resort.setMotion(this.motion);
    this.resort.setTheme(this.theme);
    terrain.setTheme(this.theme);
    this.scene.add(this.resort.group);
    this.renderer.shadowMap.needsUpdate = true;
    await this.renderer.compileAsync(this.scene, this.camera);

    if (process.env.NODE_ENV !== 'production') {
      Object.assign(window, {
        __skiRange: {
          scene: this.scene,
          camera: this.camera,
          renderer: this.renderer,
          terrain,
          resort: this.resort,
          setView: (v: { target: [number, number, number]; distance: number; yaw?: number; pitch?: number }) => {
            this.debugView = {
              x: v.target[0],
              y: v.target[1],
              z: v.target[2],
              distance: v.distance,
              yaw: v.yaw ?? 0,
              pitch: v.pitch ?? 0.25,
              roll: 0,
              shiftX: 0,
              shiftY: 0,
            };
          },
          clearView: () => {
            this.debugView = null;
          },
        },
      });
    }
  }

  resize(width: number, height: number, devicePixelRatio: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    // A small canvas can afford full sharpness even on a modest GPU
    const sharp = this.quality === 'high' || this.width * this.height < 180_000;
    this.maxRatio = Math.min(devicePixelRatio || 1, sharp ? 2 : 1.6);
    this.ratio = Math.min(this.ratio === 1 ? this.maxRatio : this.ratio, this.maxRatio);
    this.applySize();
  }

  private applySize(): void {
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.skyUniforms.uAspect.value = this.camera.aspect;
    this.flakeUniforms.uPixel.value = this.ratio;
  }

  /** Trades resolution for smoothness on slower GPUs (and wins it back when there is headroom). */
  private governResolution(dt: number): void {
    if (dt > 0.2) return;
    if (dt > 1 / 42) {
      this.slowFrames += 1;
      this.fastFrames = 0;
    } else {
      this.fastFrames += 1;
      this.slowFrames = Math.max(0, this.slowFrames - 0.5);
    }
    if (this.slowFrames > 24 && this.ratio > 0.8) {
      this.ratio = Math.max(0.8, this.ratio * 0.82);
      this.slowFrames = 0;
      this.applySize();
    } else if (this.fastFrames > 900 && this.ratio < this.maxRatio) {
      this.ratio = Math.min(this.maxRatio, this.ratio * 1.12);
      this.fastFrames = 0;
      this.applySize();
    }
  }

  setTheme(theme: SkiRangeTheme, pageColor: string): void {
    this.theme = theme;
    const look = LOOKS[theme];
    const u = this.skyUniforms;
    u.uZenith.value.set(look.zenith);
    u.uMid.value.set(look.mid);
    u.uHorizon.value.set(look.horizon);
    u.uGlow.value.set(look.glow);
    u.uPage.value.setStyle(pageColor);
    u.uGlowStrength.value = look.glowStrength;
    u.uStars.value = look.stars;
    u.uMelt.value = theme === 'snow' ? 0.68 : 0.45;
    this.fog.color.set(look.fog);
    this.sun.color.set(look.sun);
    this.sun.intensity = look.sunIntensity;
    this.fill.color.set(look.skyFill);
    this.fill.groundColor.set(look.groundFill);
    this.fill.intensity = look.fillIntensity;
    this.renderer.toneMappingExposure = look.exposure;
    this.flakeUniforms.uOpacity.value = look.flakeOpacity;
    this.auras.setTheme(theme);
    this.terrain?.setTheme(theme);
    this.resort?.setTheme(theme);
  }

  setMotion(enabled: boolean): void {
    this.motion = enabled;
    this.resort?.setMotion(enabled);
  }

  render(view: RangeView, elapsed: number, dt: number): void {
    const v = this.debugView ?? view;
    const cam = this.camera;
    const cp = Math.cos(v.pitch);
    cam.position.set(
      v.x + Math.sin(v.yaw) * cp * v.distance,
      v.y + Math.sin(v.pitch) * v.distance,
      v.z + Math.cos(v.yaw) * cp * v.distance
    );
    if (this.terrain) {
      const floor = this.terrain.heightAt(cam.position.x, cam.position.z) + 0.7;
      if (cam.position.y < floor) cam.position.y = floor;
    }
    cam.up.set(0, 1, 0);
    cam.lookAt(v.x, v.y, v.z);
    if (v.roll !== 0) cam.rotateZ(v.roll);
    cam.near = Math.max(0.5, v.distance * 0.12);
    cam.setViewOffset(this.width, this.height, -v.shiftX, -v.shiftY, this.width, this.height);
    cam.updateMatrixWorld();

    // Aerial perspective follows the subject distance so close-ups keep their hazy backdrop
    this.fog.near = v.distance * 0.96;
    this.fog.far = this.fog.near + 150;

    this.skyUniforms.uTime.value = elapsed;
    this.skyUniforms.uYaw.value = v.yaw;
    // Where the foot of the distant backdrop lands on screen, so the haze always starts behind the ridges
    const dip = Math.atan2(cam.position.y - 1, v.distance + 90);
    this.skyUniforms.uHorizonY.value = THREE.MathUtils.clamp(
      0.5 + Math.tan(v.pitch - dip) / (2 * Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2))) - v.shiftY / this.height,
      0.1,
      0.7
    );
    this.flakeUniforms.uTime.value = this.motion ? elapsed : 8;
    this.flakeUniforms.uSpread.value = v.distance * 0.85;
    this.flakeUniforms.uCenter.value.set(v.x, v.y + 1, v.z).lerp(cam.position, 0.35);

    if (this.motion) this.governResolution(dt);
    this.auras.update(this.motion ? elapsed : 0, cam);
    this.resort?.update(elapsed, dt, cam);
    this.renderer.render(this.scene, cam);
  }

  /** World point -> CSS pixels, matching the last rendered frame. */
  project(x: number, y: number, z: number, out: ScreenPoint): ScreenPoint {
    const t = this.tmp.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    out.depth = -t.z;
    t.applyMatrix4(this.camera.projectionMatrix);
    out.sx = (t.x * 0.5 + 0.5) * this.width;
    out.sy = (0.5 - t.y * 0.5) * this.height;
    out.visible = out.depth > this.camera.near;
    return out;
  }

  dispose(): void {
    this.disposed = true;
    this.auras.dispose();
    this.resort?.dispose();
    this.terrain?.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
        o.geometry.dispose();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material) => m.dispose());
      }
    });
    this.sun.dispose();
    this.renderer.dispose();
  }
}
