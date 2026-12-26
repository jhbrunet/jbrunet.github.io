/**
 * Place auras: an ice halo in medal light standing in the sky behind each second-year summit, with
 * the finishing place inside it. Real geometry behind the peak, so the mountain covers its foot and
 * the numeral drifts against the ridge line as the camera moves.
 */
import * as THREE from 'three';
import type { ScreenPoint } from './engine';
import { SEASON_SITES, type SkiRangeTheme } from './layout';

export interface AuraSpec {
  /** Index into SEASON_SITES */
  site: number;
  place: number;
  /** Large figure and small suffix, already localised */
  text: [string, string];
}

interface Tone {
  glow: number;
  figure: number;
  strength: number;
}

const TONES: Record<SkiRangeTheme, Record<number, Tone>> = {
  dark: {
    1: { glow: 0xffb42e, figure: 0xffd98a, strength: 1 },
    2: { glow: 0xb9c6d6, figure: 0xe6effb, strength: 0.8 },
    3: { glow: 0xd9763a, figure: 0xf6b27f, strength: 0.8 },
    4: { glow: 0x5d6f8c, figure: 0xa9b6c9, strength: 0.5 },
  },
  snow: {
    1: { glow: 0xffc338, figure: 0xb87400, strength: 1 },
    2: { glow: 0xf4f8fd, figure: 0x66788f, strength: 0.95 },
    3: { glow: 0xeb9a5e, figure: 0x94481a, strength: 0.85 },
    4: { glow: 0xffffff, figure: 0x5a7190, strength: 0.55 },
  },
};

/** Halo radius in world units: the better the place, the wider the light. */
const RADIUS: Record<number, number> = { 1: 6.1, 2: 5, 3: 4.4, 4: 3.5 };
const BEHIND = 5;
/** Camera distance from which a halo has its full radius */
const FULL_SIZE_AT = 85;

const VERTEX = `
varying vec2 vP;
void main() {
  vP = position.xy * 2.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
varying vec2 vP;
uniform sampler2D uFigure;
uniform vec3 uGlow, uInk;
uniform float uStrength, uReveal, uDay, uTime, uSeed, uFlash;
void main() {
  // vP spans -1.8..1.8 halo radii
  vec2 p = vP * 1.8;
  float d = length(p);
  float grow = mix(0.72, 1.0, uReveal);
  float r = d / grow;
  float edge = smoothstep(1.8, 1.05, d);
  // Alpenglow: brightest right behind the ridge line, gone before it reaches open sky
  vec2 g = (p + vec2(0.0, 0.5)) * vec2(0.8, 1.15);
  float core = exp(-dot(g, g) * 1.7);
  // 22-degree ice halo: crisp inside, feathered outside, uneven like drifting diamond dust
  float a = atan(p.y, p.x);
  float dust = 0.72 + 0.28 * sin(a * 3.0 + uSeed + uTime * 0.05) * sin(a * 7.0 - uSeed * 2.0 - uTime * 0.035);
  float ring = (r < 1.0 ? exp(-pow((1.0 - r) / 0.02, 2.0)) : exp(-(r - 1.0) / 0.07)) * dust * mix(1.0, 0.45, smoothstep(-0.2, 0.9, p.y));
  float breathe = 0.94 + 0.06 * sin(uTime * 0.45 + uSeed);
  float light = (core * mix(0.62, 0.8, uDay) + ring * mix(0.34, 0.55, uDay)) * edge * breathe * uStrength;
  vec2 q = p / 1.5 + vec2(0.5, 0.5);
  float fig = texture2D(uFigure, q).a;
  float ink = fig * mix(0.5, 0.62, uDay) * mix(mix(0.35, 0.6, uDay), 1.0, smoothstep(0.2, 0.7, q.y)) * mix(0.75, 1.0, uStrength);
  light *= uReveal;
  ink *= smoothstep(0.35, 1.0, uReveal);
  // Colours are already display-encoded, so faint light stays faint instead of being lifted into a disc.
  // Premultiplied: pure added light at night, a veil of colour by day
  // The passing light: figures flash white at night, and deepen by day where white would vanish
  light *= 1.0 + 0.55 * uFlash;
  ink = min(1.0, ink * (1.0 + 0.9 * uFlash));
  vec3 rgb = mix(uGlow, vec3(1.0), 0.35 * uFlash) * light * (1.0 - ink) + mix(uInk, mix(vec3(1.0), uInk * 0.5, uDay), 0.85 * uFlash) * ink;
  gl_FragColor = vec4(rgb, mix(light * 0.25, light, uDay) * (1.0 - ink) + ink);
}`;

function figureTexture([figure, suffix]: [string, string]): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const poster = getComputedStyle(document.documentElement).getPropertyValue('--font-poster').trim() || 'sans-serif';
    ctx.fillStyle = 'white';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `800 400px ${poster}`;
    const w = ctx.measureText(figure).width;
    ctx.font = `800 120px ${poster}`;
    const ws = ctx.measureText(suffix).width;
    const x = (size - w) / 2 - ws * 0.28;
    ctx.fillText(suffix, x + w + 12, 200);
    ctx.font = `800 400px ${poster}`;
    ctx.fillText(figure, x, 400);
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

export class PlaceAuras {
  readonly group = new THREE.Group();
  /** 0..1 per aura, driven by the stage so places are handed out one by one */
  readonly reveal: Float32Array;
  /** 0..1 per aura: the passing light that points out each ranking */
  readonly flash: Float32Array;
  /** Small screens show the whole range at a fraction of the size: the places grow so they still read */
  boost = 1;
  private readonly items: Array<{ mesh: THREE.Mesh; place: number; site: number; u: Record<string, THREE.IUniform> }> = [];
  private readonly geometry = new THREE.PlaneGeometry(1, 1);

  constructor(specs: readonly AuraSpec[]) {
    this.reveal = new Float32Array(specs.length);
    this.flash = new Float32Array(specs.length);
    specs.forEach((s, i) => {
      const u = {
        uFigure: { value: figureTexture(s.text) },
        uGlow: { value: new THREE.Color() },
        uInk: { value: new THREE.Color() },
        uStrength: { value: 1 },
        uReveal: { value: 0 },
        uDay: { value: 0 },
        uTime: { value: 0 },
        uSeed: { value: i * 2.4 },
        uFlash: { value: 0 },
      };
      const mesh = new THREE.Mesh(
        this.geometry,
        new THREE.ShaderMaterial({
          vertexShader: VERTEX,
          fragmentShader: FRAGMENT,
          uniforms: u,
          transparent: true,
          depthWrite: false,
          fog: false,
          blending: THREE.CustomBlending,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
        })
      );
      // After the far ridges (which fade out, so they draw late): a mountain further back must not cover a place
      mesh.renderOrder = 0.5;
      this.items.push({ mesh, place: s.place, site: s.site, u });
      this.group.add(mesh);
    });
  }

  setTheme(theme: SkiRangeTheme): void {
    for (const it of this.items) {
      const tone = TONES[theme][it.place];
      it.u.uGlow.value.set(tone.glow).convertLinearToSRGB();
      it.u.uInk.value.set(tone.figure).convertLinearToSRGB();
      it.u.uStrength.value = tone.strength;
      it.u.uDay.value = theme === 'snow' ? 1 : 0;
    }
  }

  update(elapsed: number, camera: THREE.Camera): void {
    this.items.forEach((it, i) => {
      const s = SEASON_SITES[it.site];
      const dx = s.x - camera.position.x;
      const dz = s.z - camera.position.z;
      const l = Math.hypot(dx, dz) || 1;
      // Close up the halo draws in, so it keeps framing the summit instead of filling the sky
      const size = RADIUS[it.place] * Math.min(this.boost, Math.max(0.14, l / FULL_SIZE_AT));
      it.mesh.scale.setScalar(size * 3.6);
      // Always on the far side of the summit, facing the viewer
      it.mesh.position.set(s.x + (dx / l) * BEHIND, s.y + size * 0.42, s.z + (dz / l) * BEHIND);
      it.mesh.quaternion.copy(camera.quaternion);
      it.mesh.visible = this.reveal[i] > 0.004;
      it.u.uReveal.value = this.reveal[i];
      it.u.uTime.value = elapsed;
      it.u.uFlash.value = this.flash[i];
    });
  }

  /** Where the centre of a halo is on screen */
  centre(i: number, out: ScreenPoint, view: { project(x: number, y: number, z: number, out: ScreenPoint): ScreenPoint }): ScreenPoint {
    const p = this.items[i].mesh.position;
    return view.project(p.x, p.y, p.z, out);
  }

  dispose(): void {
    for (const it of this.items) (it.u.uFigure.value as THREE.Texture).dispose();
  }
}
