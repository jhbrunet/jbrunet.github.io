/**
 * The ski range itself: a pre-eroded heightfield (scripts/bake-ski-range.mjs) turned into a snow,
 * rock and piste surface. All heavy work happened offline; the browser unpacks one binary file.
 */
import * as THREE from 'three';
import { HERO_BOUNDS, SEASON_SITES, type SkiRangeQuality, type SkiRangeTheme, type Vec3 } from './layout';

export interface TerrainBundle {
  /** Hero massif + backdrop ranges, ready to add to the scene. */
  group: THREE.Group;
  /** Surface height in world units (exactly the rendered triangles; 0 outside the hero bounds). */
  heightAt(x: number, z: number): number;
  /** Unit surface normal. */
  normalAt(x: number, z: number): Vec3;
  /** 0..1 tree density (0 on trails, lift lines, cliffs, above the treeline). */
  forestAt(x: number, z: number): number;
  setTheme(theme: SkiRangeTheme): void;
  dispose(): void;
}

const ASSET_URL = '/media/ski-range/range.bin';
const FOREST_LEVELS = 6;

/* ------------------------------------------------------------------ asset */

interface PartEntry {
  name: string;
  at: number;
  size: number;
  w?: number;
  h?: number;
}
interface RangeHeader {
  lo: number;
  q: number;
  ext: { x0: number; x1: number; z0: number; z1: number };
  xs: number[];
  zs: number[];
  parts: PartEntry[];
}

class RangeAsset {
  readonly header: RangeHeader;
  private readonly body: number;

  constructor(private readonly buffer: ArrayBuffer) {
    const size = new DataView(buffer).getUint32(0, true);
    this.header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as RangeHeader;
    this.body = 4 + size;
  }

  static async fetch(): Promise<RangeAsset> {
    const res = await fetch(ASSET_URL);
    if (!res.ok) throw new Error(`Ski range asset: HTTP ${res.status}`);
    return new RangeAsset(await res.arrayBuffer());
  }

  part(name: string): PartEntry {
    const p = this.header.parts.find((e) => e.name === name);
    if (!p) throw new Error(`Ski range asset: missing "${name}"`);
    return p;
  }

  private blob(name: string, type: string): Blob {
    const p = this.part(name);
    return new Blob([new Uint8Array(this.buffer, this.body + p.at, p.size)], { type });
  }

  async bytes(name: string): Promise<Uint8Array> {
    const stream = this.blob(name, 'application/gzip').stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  image(name: string): Promise<ImageBitmap> {
    return createImageBitmap(this.blob(name, 'image/webp'), { colorSpaceConversion: 'none' });
  }

  /** Inverse of packHeights(): median-edge prediction over zigzag residuals. */
  async heights(name: string, quantum: number): Promise<Float32Array> {
    const { w = 0, h = 0 } = this.part(name);
    const raw = await this.bytes(name);
    const n = w * h;
    const v = new Int32Array(n);
    const out = new Float32Array(n);
    const { lo } = this.header;
    for (let j = 0, k = 0; j < h; j += 1) {
      for (let i = 0; i < w; i += 1, k += 1) {
        const a = i > 0 ? v[k - 1] : j > 0 ? v[k - w] : 0;
        const b = j > 0 ? v[k - w] : a;
        const c = i > 0 && j > 0 ? v[k - w - 1] : b;
        const hi = a > b ? a : b;
        const low = a > b ? b : a;
        const p = c >= hi ? low : c <= low ? hi : a + b - c;
        const z = raw[k] | (raw[n + k] << 8);
        v[k] = p + (z & 1 ? -((z + 1) >> 1) : z >> 1);
        out[k] = lo + v[k] * quantum;
      }
    }
    return out;
  }
}

/** Merges up to three grey planes into one RGB texture with plain canvas blits (no pixel readback). */
async function packedTexture(asset: RangeAsset, names: readonly string[], scale: number): Promise<THREE.CanvasTexture> {
  const images = await Promise.all(names.map((n) => asset.image(n)));
  const w = Math.round(images[0].width * scale);
  const h = Math.round(images[0].height * scale);
  const make = () => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Ski range: 2D canvas unavailable');
    ctx.imageSmoothingQuality = 'high';
    return { canvas, ctx };
  };
  const sum = make();
  const tmp = make();
  sum.ctx.fillStyle = '#000';
  sum.ctx.fillRect(0, 0, w, h);
  images.forEach((image, i) => {
    tmp.ctx.globalCompositeOperation = 'copy';
    tmp.ctx.drawImage(image, 0, 0, w, h);
    tmp.ctx.globalCompositeOperation = 'multiply';
    tmp.ctx.fillStyle = ['#f00', '#0f0', '#00f'][i];
    tmp.ctx.fillRect(0, 0, w, h);
    sum.ctx.globalCompositeOperation = 'lighter';
    sum.ctx.drawImage(tmp.canvas, 0, 0);
    image.close();
  });
  tmp.canvas.width = 0;
  const texture = new THREE.CanvasTexture(sum.canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  // The canvas copy is dead weight once the GPU has it
  texture.onUpdate = () => {
    sum.canvas.width = 0;
    texture.onUpdate = null;
  };
  return texture;
}

/* ------------------------------------------------------------------ surface material */

interface ThemeSurface {
  snow: number;
  snowShade: number;
  ice: number;
  rockDark: number;
  rockLight: number;
  forest: number;
  road: number;
  glow: number;
  glowAmount: number;
  /** Distance haze strength, and the display colour of the air between ridges. */
  haze: number;
  air: number;
  /** Fresh snow bounces light between crystals: lifts it above plain diffuse white. */
  gain: number;
  /** Mist lying in the valleys. */
  mist: number;
  /** 1 = the valley already lies in the earth's shadow, only the heights still catch the sun. */
  dusk: number;
}

const SURFACES: Record<SkiRangeTheme, ThemeSurface> = {
  snow: {
    snow: 0xf4f7fb,
    snowShade: 0xd9e5f5,
    ice: 0x8fb9d6,
    rockDark: 0x2b2e36,
    rockLight: 0x7c7e84,
    forest: 0x20342d,
    road: 0x6f6a66,
    glow: 0xffffff,
    glowAmount: 0,
    haze: 0.2,
    air: 0xb4cde6,
    mist: 0.42,
    gain: 1.24,
    dusk: 0,
  },
  dark: {
    snow: 0xe6eaf0,
    snowShade: 0xcbd4e2,
    ice: 0x5f86ad,
    rockDark: 0x2c313c,
    rockLight: 0x666c7a,
    forest: 0x638c92,
    road: 0x57565c,
    glow: 0xff9a66,
    glowAmount: 0.42,
    haze: 0.2,
    air: 0x33425a,
    mist: 0.78,
    gain: 1.05,
    dusk: 1,
  },
};

const makeUniforms = () => ({
  uMapA: { value: null as THREE.Texture | null },
  uMapB: { value: null as THREE.Texture | null },
  uMapC: { value: null as THREE.Texture | null },
  uTrees: { value: null as THREE.Texture | null },
  uGrain: { value: null as THREE.Texture | null },
  uRect: { value: new THREE.Vector4() },
  uTexel: { value: new THREE.Vector2() },
  uIce: { value: new THREE.Color() },
  uSnow: { value: new THREE.Color() },
  uSnowShade: { value: new THREE.Color() },
  uRockDark: { value: new THREE.Color() },
  uRockLight: { value: new THREE.Color() },
  uForest: { value: new THREE.Color() },
  uGlow: { value: new THREE.Color() },
  uAir: { value: new THREE.Color() },
  uRoad: { value: new THREE.Color() },
  uGlowAmount: { value: 0 },
  uHaze: { value: 0 },
  uGain: { value: 1 },
  uDusk: { value: 0 },
  uMist: { value: 0 },
});
type SurfaceUniforms = ReturnType<typeof makeUniforms>;

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vW;
uniform sampler2D uMapA, uMapB, uMapC, uTrees, uGrain;
uniform vec4 uRect;
uniform vec2 uTexel;
uniform vec3 uIce, uSnow, uSnowShade, uRockDark, uRockLight, uForest, uGlow, uAir, uRoad;
uniform float uGlowAmount, uHaze, uGain, uDusk, uMist;
vec3 gNormal;
float gSun, gAo, gRock, gCanopy, gWisp;
vec2 unroot(vec2 e) { e = (e * 255.0 - 127.5) / 127.0; return e * abs(e); }
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

const FRAGMENT_SURFACE = /* glsl */ `
{
  vec2 uv = ((vW.xz - uRect.xy) / uRect.zw) * (1.0 - uTexel) + 0.5 * uTexel;
  vec3 a = texture2D(uMapA, uv).rgb;
  vec2 nxz = unroot(a.rg);
  vec3 n = vec3(nxz.x, sqrt(max(0.02, 1.0 - dot(nxz, nxz))), nxz.y);
  float px = max(length(dFdx(vW)), length(dFdy(vW)));

  // Slope-aware grain: steep faces read the side projections so nothing stretches
  vec3 tw = pow(abs(n), vec3(3.0));
  tw /= tw.x + tw.y + tw.z;
  vec3 mott = texture2D(uGrain, vW.xz * 0.11).rgb;
  gWisp = mott.b;
  vec3 warp = vec3(vW.x, vW.y + (mott.b - 0.5) * 0.3 + vW.x * 0.06 - vW.z * 0.04, vW.z);
#ifdef WIDE
  // Streaks down the distant faces stand in for couloirs the coarse mesh cannot hold
  vec2 cut = vec2(0.42, 0.13);
#else
  vec2 cut = vec2(1.25, 0.5);
#endif
  vec3 crag = texture2D(uGrain, warp.zy * cut).rgb * tw.x
            + texture2D(uGrain, warp.xz * 0.6).rgb * tw.y
            + texture2D(uGrain, warp.xy * cut).rgb * tw.z;
#ifdef LITE
  vec3 fine = texture2D(uGrain, (tw.y > 0.5 ? warp.xz : warp.xy) * 2.3).rgb;
#else
  vec3 fine = texture2D(uGrain, warp.zy * 2.3).rgb * tw.x
            + texture2D(uGrain, warp.xz * 2.3).rgb * tw.y
            + texture2D(uGrain, warp.xy * 2.3).rgb * tw.z;
#endif

  float ice = 0.0;
#ifdef WIDE
  gSun = a.b;
  gAo = mix(0.55, 1.0, gSun);
  float piste = 0.0;
  vec3 b = texture2D(uMapB, uv).rgb;
  float exposed = (b.r - 0.5) * 1.25;
  float trees = b.b;
  ice = b.g;
  float lateral = 0.0;
  float road = 0.0;
#else
  vec3 b = texture2D(uMapB, uv).rgb;
  vec3 c = texture2D(uMapC, uv).rgb;
  gSun = b.r;
  gAo = b.b;
  float exposed = (b.g - 0.5) * 1.25;
  float aa = max(0.02, px * 1.1);
  float piste = smoothstep(0.5 - aa, 0.5 + aa, a.b + (crag.r - 0.42) * 0.1 + (fine.b - 0.5) * 0.08);
  float trees = texture2D(uTrees, (vW.xz - uRect.xy) / uRect.zw).r * (1.0 - smoothstep(0.2, 0.5, a.b));
  float lateral = (c.r - 0.5) * 1.6;
  ice = c.g;
  // Seen edge-on a road is thinner than a pixel: there the filtered distance field tells whether one is inside it
  float across = max(length(dFdx(vW.xz)), length(dFdy(vW.xz)));
  float edge = max(0.03, min(0.09, across * 1.3));
  float thin = smoothstep(0.12, 0.5, across);
  float road = smoothstep(mix(0.5 - edge, 0.1, thin), mix(0.5 + edge, 0.3, thin), c.b + (fine.g - 0.45) * 0.05 * (1.0 - thin)) * (1.0 - piste);
#endif

  // Snow clings to every ledge the grain can offer; only the steep, scoured parts go dark
  float bite = (crag.r - 0.42) * 0.62 + (fine.r - 0.42) * 0.3;
  float ledge = (0.7 - n.y) * 0.75;
  float rock = smoothstep(0.0, 0.14, exposed + (bite + ledge) * smoothstep(-0.4, 0.05, exposed)) * (1.0 - piste) * (1.0 - road);
  gRock = rock;

  float strata = texture2D(uGrain, vec2(warp.y * 0.42, (vW.x + vW.z) * 0.03)).b;
  float cracks = smoothstep(0.62, 0.3, crag.r) * 0.35 + smoothstep(0.55, 0.25, fine.r) * 0.3;
  vec3 stone = mix(uRockDark, uRockLight, clamp(0.42 + (strata - 0.5) * 0.45 + (crag.b - 0.5) * 1.0 + (fine.b - 0.5) * 0.9, 0.0, 1.0));
  stone *= 1.12 - cracks;
  // Hoar and spindrift pale the flatter rock
  stone = mix(stone, uSnowShade * 0.8, 0.3 * smoothstep(0.55, 0.85, n.y + (fine.g - 0.5) * 0.5));

  vec3 snow = mix(uSnowShade, uSnow, clamp(0.5 + (mott.b - 0.5) * 1.6 + (crag.g - 0.5) * 0.5, 0.0, 1.0));
  // Groomed corduroy: tiller passes read from afar, the grooves only up close
  float grooves = sin(lateral * 330.0) * smoothstep(0.01, 0.003, px);
  float passes = sin(lateral * 46.0) * smoothstep(0.07, 0.02, px);
  vec3 groomed = uSnow * (1.0 + 0.035 * passes + 0.06 * grooves);
  snow = mix(snow * 0.96, groomed, piste);
  // Plowed road: worn asphalt between the wheels, grey-brown packed snow along the crown and shoulders
  float wheels = smoothstep(0.022, 0.006, abs(abs(lateral) - 0.034)) * smoothstep(0.03, 0.008, px);
  vec3 plowed = uRoad * (1.0 + (fine.b - 0.5) * 0.5 + (mott.g - 0.5) * 0.3 - 0.3 * wheels);
  plowed = mix(plowed, uSnowShade * 0.7, 0.22 * smoothstep(0.55, 0.8, crag.g + 0.2 * mott.b));

  snow = mix(snow, uIce, ice);
  // Woods: overlapping crowns with a lit and a shaded side, melting into one dark pelt from afar
#ifdef WIDE
  trees = smoothstep(0.06, 0.62, trees + (mott.b - 0.5) * 0.5 + (crag.g - 0.5) * 0.35) * smoothstep(0.02, 0.12, trees);
  // Distant woods thin out into snowfields
  trees *= mix(1.0, 0.5 + 0.5 * mott.r, smoothstep(-14.0, -40.0, vW.z));
#endif
  float lit = 0.3;
  for (int i = 0; i < 2; i += 1) {
    vec2 stand = i == 0 ? vW.xz * 5.3 : mat2(0.8, 0.6, -0.6, 0.8) * vW.xz * 7.7 + 3.7;
    float d = hash21(floor(stand));
    vec2 off = fract(stand) - 0.5 - (vec2(fract(d * 37.0), fract(d * 91.0)) - 0.5) * 0.5;
    lit += smoothstep(0.42, 0.1, length(off)) * (fract(d * 13.0) - 0.3 - off.y) * 0.75;
  }
  float far = smoothstep(0.02, 0.07, px);
  lit = clamp(mix(lit, 0.42, far) + (fine.b - 0.5) * 0.9 + (crag.g - 0.5) * 0.7 + (mott.r - 0.42) * 0.5, 0.0, 1.0);
  // Gaps between crowns are shade, not snow; only real clearings stay white
  gCanopy = smoothstep(0.1, 0.5, trees + (fine.g - 0.5) * 0.55 + (crag.b - 0.5) * 0.3) * smoothstep(0.02, 0.14, trees);
  vec3 needles = mix(uForest * 0.5, uForest * 1.7 + uSnowShade * 0.05, lit);
  // Last night's snow still sits on the open crowns
  needles = mix(needles, uSnowShade * 0.75, 0.34 * smoothstep(0.42, 0.95, lit + (mott.g - 0.5) * 0.6));
  gCanopy *= 1.0 - road;
  snow = mix(snow, needles, gCanopy * 0.95);
  snow = mix(snow, plowed, road * 0.94);

  diffuseColor.rgb = mix(snow * uGain, stone, rock);
#ifdef WIDE
  // The far floor dissolves into the sky; rows run back to front, so blending stays ordered
  float gone = max(smoothstep(-72.0, -108.0, vW.z + 1.6 * (vW.y + 2.4 - 0.125 * (vW.z + 24.0))), smoothstep(104.0, 164.0, abs(vW.x)));
  diffuseColor.a = 1.0 - gone;
#endif

  float micro = (1.0 - piste) * smoothstep(0.35, 0.02, px);
  vec2 bump = (vec2(fine.b, fine.g) - 0.5) * mix(0.16, 0.8, rock) * micro + (vec2(crag.b, crag.g) - 0.5) * mix(0.1, 0.75, rock) * (1.0 - piste);
  gNormal = normalize(n + vec3(bump.x, 0.0, bump.y));
}
`;

const FRAGMENT_LIGHT = /* glsl */ `
{
  reflectedLight.directDiffuse *= gSun;
  // At dusk the sky light goes slate rather than ultramarine
  float skyLuma = dot(reflectedLight.indirectDiffuse, vec3(0.3, 0.55, 0.15));
  reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, skyLuma * vec3(0.78, 1.0, 1.42), uDusk * 0.8);
  // Deep hollows lose more sky than the hemisphere light knows about
  reflectedLight.indirectDiffuse *= gAo * gAo * mix(vec3(0.86, 0.95, 1.06), vec3(1.0), gSun);
  // The low sun is orange enough to turn snow to sand: pull it towards rose
  float sunLuma = dot(reflectedLight.directDiffuse, vec3(0.3, 0.55, 0.15));
  reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, sunLuma * vec3(1.16, 0.95, 0.96), uDusk * 0.62);
  // Alpenglow: the last warm light catches the high, sun-facing snow
  float high = smoothstep(3.0, 13.0, vW.y);
  reflectedLight.directDiffuse *= mix(1.0, mix(0.07, 1.0, smoothstep(1.2, 9.5, vW.y)), uDusk);
  reflectedLight.directDiffuse *= mix(vec3(1.0), uGlow * 1.6, uGlowAmount * high);
  // Snow crystals: tiny view-dependent glints, only near the lens
  float grain = max(length(dFdx(vW.xz)), length(dFdy(vW.xz)));
  float near = smoothstep(0.03, 0.006, grain) * (1.0 - gRock) * (1.0 - gCanopy) * gSun;
  if (near > 0.0) {
    vec2 cell = floor(vW.xz * 46.0);
    float h = hash21(cell);
    float tilt = fract(h * 57.0 + dot(normalize(vViewPosition), vec3(9.0, 13.0, 7.0)));
    reflectedLight.directDiffuse += reflectedLight.directDiffuse * near * step(0.965, h) * smoothstep(0.9, 1.0, tilt) * 2.5;
  }
}
`;

const FRAGMENT_HAZE = /* glsl */ `
#include <fog_fragment>
#ifdef USE_FOG
{
  // Blue air between the near spurs and the back faces; thicker down in the valleys
  float air = smoothstep(22.0, -20.0, vW.z) * mix(0.26, 0.1, smoothstep(1.0, 13.0, vW.y)) * uHaze * 4.0;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uAir, min(air, 0.4));
  // Valley mist: pools in the side valleys and low hollows, so each spur stands off the one behind
  float pool = smoothstep(6.4, 0.4, vW.y + (gWisp - 0.5) * 2.2) * (0.35 + 1.3 * (1.0 - gAo));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uAir, clamp(pool, 0.0, 1.0) * uMist * smoothstep(34.0, 14.0, vW.z));
}
#endif
#if defined(USE_FOG) && defined(WIDE)
{
  float back = smoothstep(-16.0, -112.0, vW.z);
  float side = smoothstep(58.0, 78.0, vW.z) * 0.4;
  float low = smoothstep(2.0, -9.0, vW.y);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(max(side, back * (0.35 + 0.5 * low) + uHaze * smoothstep(-16.0, -30.0, vW.z)), 0.0, 1.0));
}
#endif
`;

function makeSurface(wide: boolean, lite: boolean, uniforms: SurfaceUniforms): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  material.defines = { ...(wide ? { WIDE: '' } : {}), ...(lite ? { LITE: '' } : {}) };
  if (wide) {
    material.transparent = true;
    material.depthWrite = true;
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
      .replace('#include <map_fragment>', FRAGMENT_SURFACE)
      .replace(
        '#include <normal_fragment_begin>',
        'float faceDirection = 1.0;\nvec3 normal = normalize((viewMatrix * vec4(gNormal, 0.0)).xyz);\nvec3 nonPerturbedNormal = normal;'
      )
      .replace('#include <aomap_fragment>', FRAGMENT_LIGHT)
      .replace('#include <fog_fragment>', FRAGMENT_HAZE);
  };
  material.customProgramCacheKey = () => `ski-range-${wide ? 'wide' : 'hero'}-${lite ? 'lite' : 'full'}`;
  return material;
}

/* ------------------------------------------------------------------ meshes */

/** Keeps the hero span on whole units while thinning a coordinate line set for weaker devices. */
function thinLines(lines: readonly number[], from: number, to: number, step: number): number[] {
  const start = lines.indexOf(from);
  const end = lines.indexOf(to);
  const keep = new Set<number>([0, lines.length - 1]);
  for (let i = start; i >= 0; i -= step) keep.add(i);
  for (let i = start; i <= end; i += step) keep.add(i);
  for (let i = end; i < lines.length; i += step) keep.add(i);
  return [...keep].sort((a, b) => a - b);
}

export async function createTerrain(opts: {
  quality: SkiRangeQuality;
  theme: SkiRangeTheme;
}): Promise<TerrainBundle> {
  const { x0, x1, z0, z1 } = HERO_BOUNDS;
  const high = opts.quality === 'high';
  const asset = await RangeAsset.fetch();
  const { header } = asset;
  const scale = high ? 1 : 0.6;
  const loader = Promise.all([
    asset.heights('height', header.q),
    asset.heights('wide', header.q * 2),
    asset.bytes('forest'),
    packedTexture(asset, ['nx', 'nz', 'piste'], scale),
    packedTexture(asset, ['sun', 'rock', 'ao'], 1),
    packedTexture(asset, ['lateral', 'ice', 'road'], 1),
    packedTexture(asset, ['wnx', 'wnz', 'wsun'], 1),
    packedTexture(asset, ['wrock', 'wice', 'wtrees'], 1),
    asset.image('grain'),
  ]);
  const [full, wideFull, forest, mapA, mapB, mapC, mapW, mapV, grainImage] = await loader;

  const { w: fw = 0, h: fh = 0 } = asset.part('height');
  const thin = high ? 1 : 2;
  const nx = (fw - 1) / thin + 1;
  const nz = (fh - 1) / thin + 1;
  const cell = (x1 - x0) / (nx - 1);

  /* Wide mesh lines and heights */
  const ix = thinLines(header.xs, x0, x1, thin);
  const iz = thinLines(header.zs, z0, z1, thin);
  const wideW = header.xs.length;
  const wideAt = (i: number, j: number) => wideFull[iz[j] * wideW + ix[i]];

  /* Hero grid: heights, with its border snapped to the straight spans of the wide mesh */
  const height = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j += 1) for (let i = 0; i < nx; i += 1) height[j * nx + i] = full[j * thin * fw + i * thin];
  const hx = ix.map((i) => header.xs[i]);
  const hz = iz.map((i) => header.zs[i]);
  const ci0 = hx.indexOf(x0);
  const ci1 = hx.indexOf(x1);
  const cj0 = hz.indexOf(z0);
  const cj1 = hz.indexOf(z1);
  const spanX = Math.round((hx[ci0 + 1] - x0) / cell);
  const spanZ = Math.round((hz[cj0 + 1] - z0) / cell);
  for (let i = 0; i < nx; i += 1) {
    const s = Math.min(Math.floor(i / spanX), ci1 - ci0 - 1);
    const t = i / spanX - s;
    height[i] = wideAt(ci0 + s, cj0) * (1 - t) + wideAt(ci0 + s + 1, cj0) * t;
    height[(nz - 1) * nx + i] = wideAt(ci0 + s, cj1) * (1 - t) + wideAt(ci0 + s + 1, cj1) * t;
  }
  for (let j = 0; j < nz; j += 1) {
    const s = Math.min(Math.floor(j / spanZ), cj1 - cj0 - 1);
    const t = j / spanZ - s;
    height[j * nx] = wideAt(ci0, cj0 + s) * (1 - t) + wideAt(ci0, cj0 + s + 1) * t;
    height[j * nx + nx - 1] = wideAt(ci1, cj0 + s) * (1 - t) + wideAt(ci1, cj0 + s + 1) * t;
  }

  /* The thinned grid can miss a summit node: lift its cell so every marker still sits on the snow */
  if (!high) {
    for (const site of SEASON_SITES) {
      const u = (site.x - x0) / cell;
      const v = (site.z - z0) / cell;
      const k = Math.floor(v) * nx + Math.floor(u);
      const s = u % 1;
      const t = v % 1;
      const y = s + t <= 1
        ? height[k] * (1 - s - t) + height[k + 1] * s + height[k + nx] * t
        : height[k + nx + 1] * (s + t - 1) + height[k + nx] * (1 - s) + height[k + 1] * (1 - t);
      for (const c of [k, k + 1, k + nx, k + nx + 1]) height[c] += site.y - y;
    }
  }

  /* Textures and materials */
  const grain = new THREE.Texture(grainImage);
  grain.wrapS = THREE.RepeatWrapping;
  grain.wrapT = THREE.RepeatWrapping;
  grain.flipY = false;
  grain.anisotropy = 4;
  grain.colorSpace = THREE.NoColorSpace;
  grain.needsUpdate = true;

  const heroUniforms = makeUniforms();
  heroUniforms.uMapA.value = mapA;
  heroUniforms.uMapB.value = mapB;
  heroUniforms.uMapC.value = mapC;
  const woods = new THREE.DataTexture(Uint8Array.from(forest, (v) => (v * 255) / FOREST_LEVELS), fw, fh, THREE.RedFormat);
  woods.magFilter = THREE.LinearFilter;
  woods.minFilter = THREE.LinearMipmapLinearFilter;
  woods.generateMipmaps = true;
  woods.unpackAlignment = 1;
  woods.needsUpdate = true;
  heroUniforms.uTrees.value = woods;
  heroUniforms.uRect.value.set(x0, z0, x1 - x0, z1 - z0);
  heroUniforms.uTexel.value.set(1 / (asset.part('nx').w ?? 1), 1 / (asset.part('nx').h ?? 1));
  const wideUniforms = makeUniforms();
  const { ext } = header;
  wideUniforms.uMapA.value = mapW;
  wideUniforms.uMapB.value = mapV;
  wideUniforms.uRect.value.set(ext.x0, ext.z0, ext.x1 - ext.x0, ext.z1 - ext.z0);
  wideUniforms.uTexel.value.set(1 / (asset.part('wnx').w ?? 1), 1 / (asset.part('wnx').h ?? 1));
  heroUniforms.uGrain.value = grain;
  wideUniforms.uGrain.value = grain;

  const heroMaterial = makeSurface(false, !high, heroUniforms);
  const wideMaterial = makeSurface(true, !high, wideUniforms);
  const group = new THREE.Group();
  group.name = 'ski-range-terrain';
  const geometries: THREE.BufferGeometry[] = [];

  /* Hero mesh: one vertex buffer, culled in tiles */
  const position = new Float32Array(nx * nz * 3);
  for (let j = 0, k = 0; j < nz; j += 1) {
    for (let i = 0; i < nx; i += 1, k += 3) {
      position[k] = x0 + i * cell;
      position[k + 1] = height[j * nx + i];
      position[k + 2] = z0 + j * cell;
    }
  }
  const shared = new THREE.BufferAttribute(position, 3);
  const TILES_X = 6;
  const TILES_Z = 3;
  for (let tj = 0; tj < TILES_Z; tj += 1) {
    for (let ti = 0; ti < TILES_X; ti += 1) {
      const i0 = Math.floor(((nx - 1) * ti) / TILES_X);
      const i1 = Math.floor(((nx - 1) * (ti + 1)) / TILES_X);
      const j0 = Math.floor(((nz - 1) * tj) / TILES_Z);
      const j1 = Math.floor(((nz - 1) * (tj + 1)) / TILES_Z);
      const index = new Uint32Array((i1 - i0) * (j1 - j0) * 6);
      const box = new THREE.Box3();
      const v = new THREE.Vector3();
      let q = 0;
      for (let j = j0; j <= j1; j += 1) {
        for (let i = i0; i <= i1; i += 1) {
          const a = j * nx + i;
          box.expandByPoint(v.fromArray(position, a * 3));
          if (i === i1 || j === j1) continue;
          index[q] = a;
          index[q + 1] = a + nx;
          index[q + 2] = a + 1;
          index[q + 3] = a + 1;
          index[q + 4] = a + nx;
          index[q + 5] = a + nx + 1;
          q += 6;
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', shared);
      geometry.setIndex(new THREE.BufferAttribute(index, 1));
      geometry.boundingBox = box;
      geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(geometry, heroMaterial);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      geometries.push(geometry);
      group.add(mesh);
    }
  }

  /* Wide mesh: valley floor and hazy ranges, with a hole where the hero sits */
  {
    const w = hx.length;
    const h = hz.length;
    const pos = new Float32Array(w * h * 3);
    const index: number[] = [];
    for (let j = 0; j < h; j += 1) {
      for (let i = 0; i < w; i += 1) {
        const a = j * w + i;
        pos[a * 3] = hx[i];
        pos[a * 3 + 1] = wideAt(i, j);
        pos[a * 3 + 2] = hz[j];
        if (i === w - 1 || j === h - 1) continue;
        if (i >= ci0 && i < ci1 && j >= cj0 && j < cj1) continue;
        index.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, wideMaterial);
    mesh.matrixAutoUpdate = false;
    geometries.push(geometry);
    group.add(mesh);
  }

  const heightAt = (x: number, z: number): number => {
    if (x < x0 || x > x1 || z < z0 || z > z1) return 0;
    const u = (x - x0) / cell;
    const v = (z - z0) / cell;
    const i = Math.min(nx - 2, Math.floor(u));
    const j = Math.min(nz - 2, Math.floor(v));
    const s = u - i;
    const t = v - j;
    const k = j * nx + i;
    const b = height[k + 1];
    const c = height[k + nx];
    if (s + t <= 1) {
      const a = height[k];
      return a + (b - a) * s + (c - a) * t;
    }
    const d = height[k + nx + 1];
    return d + (c - d) * (1 - s) + (b - d) * (1 - t);
  };

  const setTheme = (theme: SkiRangeTheme): void => {
    const look = SURFACES[theme];
    for (const u of [heroUniforms, wideUniforms]) {
      u.uSnow.value.set(look.snow);
      u.uSnowShade.value.set(look.snowShade);
      u.uIce.value.set(look.ice);
      u.uRockDark.value.set(look.rockDark);
      u.uRockLight.value.set(look.rockLight);
      u.uForest.value.set(look.forest);
      u.uRoad.value.set(look.road);
      u.uGlow.value.set(look.glow);
      u.uGlowAmount.value = look.glowAmount;
      u.uHaze.value = look.haze;
      u.uAir.value.set(look.air).convertLinearToSRGB();
      u.uMist.value = look.mist;
      u.uGain.value = look.gain;
      u.uDusk.value = look.dusk;
    }
  };
  setTheme(opts.theme);

  return {
    group,
    heightAt,
    normalAt: (x, z) => {
      const e = 0.1;
      const dx = heightAt(x - e, z) - heightAt(x + e, z);
      const dz = heightAt(x, z - e) - heightAt(x, z + e);
      const l = 1 / Math.hypot(dx, 2 * e, dz);
      return { x: dx * l, y: 2 * e * l, z: dz * l };
    },
    forestAt: (x, z) => {
      const i = Math.round(((x - x0) / (x1 - x0)) * (fw - 1));
      const j = Math.round(((z - z0) / (z1 - z0)) * (fh - 1));
      if (i < 0 || j < 0 || i >= fw || j >= fh) return 0;
      return forest[j * fw + i] / FOREST_LEVELS;
    },
    setTheme,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      heroMaterial.dispose();
      wideMaterial.dispose();
      [mapA, mapB, mapC, mapW, mapV, woods, grain].forEach((t) => t.dispose());
      grainImage.close();
    },
  };
}
