/**
 * The low-poly skier (one unit tall, facing +z, skis on y = 0) and the instanced crowd that shares it.
 * Lean, crouch, wedge and shoulder rotation are applied in the vertex shader.
 */
import * as THREE from 'three';
import { MeshBuilder, litMaterial, minPixels, type SharedUniforms } from './kit';
import { SKIER_HEIGHT } from './layout';

/** aTag.x slots: 0 fixed colour, 1 jacket, 2 pants, 3 helmet, 4 skis. aTag.w: 0 ski / 1 body. */
function buildSkier(): THREE.BufferGeometry {
  const b = new MeshBuilder().frame(0, 0, 0);
  for (const s of [-1, 1]) {
    const x = s * 0.115;
    // Ski with a raised shovel and a slight side taper
    b.color(0xffffff).tag(4, 0, s, 0);
    b.box(x, 0.014, -0.03, 0.082, 0.026, 0.86);
    b.quad3([x - 0.041, 0.027, 0.4, x + 0.041, 0.027, 0.4, x + 0.026, 0.085, 0.55, x - 0.026, 0.085, 0.55]);
    b.quad3([x + 0.041, 0.005, 0.4, x - 0.041, 0.005, 0.4, x - 0.026, 0.07, 0.55, x + 0.026, 0.07, 0.55]);
    b.color(0x15181e).tag(0, 0, s, 0);
    b.box(x, 0.075, -0.045, 0.085, 0.1, 0.2, 0.86);
    b.tag(0, 0, s, 1);
    b.tube(x, 0.1, -0.06, x, 0.2, -0.015, 0.052, 0.046, 3);
    // Shin, knee, thigh
    b.color(0xffffff).tag(2, 0, s, 1);
    b.tube(x, 0.17, -0.035, s * 0.125, 0.34, 0.085, 0.052, 0.066, 3);
    b.tube(s * 0.125, 0.34, 0.085, s * 0.078, 0.53, -0.085, 0.066, 0.088, 3);
    // Arm, mitten, pole
    b.tag(1, 0, s, 1);
    b.tube(s * 0.15, 0.79, 0.05, s * 0.255, 0.64, 0.1, 0.054, 0.046, 3);
    b.tube(s * 0.255, 0.64, 0.1, s * 0.235, 0.58, 0.29, 0.046, 0.038, 3);
    b.color(0x1b1f27).tag(0, 0, s, 1);
    b.ball(s * 0.235, 0.58, 0.31, 0.046, 0.05, 0.046, 3, 2);
    b.color(0x596272);
    b.tube(s * 0.235, 0.63, 0.33, s * 0.31, 0.1, -0.16, 0.013, 0.009, 3);
  }
  // Hips, jacket, collar
  b.color(0xffffff).tag(2, 0, 0, 1);
  b.ball(0, 0.54, -0.09, 0.145, 0.09, 0.115, 4, 2);
  b.tag(1, 0, 0, 1);
  b.tube(0, 0.53, -0.085, 0, 0.7, 0.0, 0.132, 0.15, 4);
  b.ball(0, 0.71, 0.015, 0.172, 0.145, 0.122, 5, 3);
  // Helmet and goggles
  b.tag(3, 0, 0, 1);
  b.ball(0, 0.935, 0.1, 0.1, 0.102, 0.114, 5, 3);
  b.color(0x10131a).tag(0, 0, 0, 1);
  b.ball(0, 0.927, 0.158, 0.082, 0.038, 0.066, 3, 2);
  b.color(0xe8b48f);
  b.ball(0, 0.875, 0.145, 0.052, 0.042, 0.05, 3, 2);
  return b.build();
}

const VERTEX_PARS = `
attribute vec4 aPose;  // lean, crouch, wedge, torso yaw
attribute vec4 aLook;  // jacket, pants, helmet, skis
attribute float aFade;
varying float vFade;
float leanAt(float y) { return aPose.x * (1.0 - 0.5 * smoothstep(0.42, 0.8, y)); }
`;
const VERTEX_COLOR = `
if (aTag.x > 0.5) {
  float look = aTag.x < 1.5 ? aLook.x : aTag.x < 2.5 ? aLook.y : aTag.x < 3.5 ? aLook.z : aLook.w;
  vColor.rgb = uPalette[int(look + 0.5)];
}
vFade = aFade;
`;
const VERTEX_NORMAL = `
{
  float upper = smoothstep(0.48, 0.6, position.y) * aTag.w;
  float a = aPose.w * upper; float c = cos(a), s = sin(a);
  objectNormal.xz = vec2(c * objectNormal.x + s * objectNormal.z, c * objectNormal.z - s * objectNormal.x);
  float l = leanAt(position.y) * aTag.w; c = cos(l); s = sin(l);
  objectNormal.xy = vec2(c * objectNormal.x + s * objectNormal.y, c * objectNormal.y - s * objectNormal.x);
}
`;
const VERTEX_POSITION = `
{
  float y0 = position.y;
  float upper = smoothstep(0.48, 0.6, y0) * aTag.w;
  // Shoulders keep facing down the fall line
  float c = cos(aPose.w * upper), s = sin(aPose.w * upper);
  transformed.xz = vec2(c * transformed.x + s * transformed.z, c * transformed.z - s * transformed.x);
  // Snowplough: skis pivot tails-out, the legs follow
  float feet = 1.0 - smoothstep(0.12, 0.5, y0) * aTag.w;
  float w = aPose.z * aTag.z * feet;
  float px = aTag.z * 0.115;
  vec2 q = vec2(transformed.x - px, transformed.z - 0.3);
  c = cos(w); s = sin(w);
  if (aTag.w < 0.5 || y0 < 0.3) q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  transformed.x = q.x + px + aTag.z * abs(aPose.z) * 0.1 * feet;
  transformed.z = q.y + 0.3;
  // Flexion: hips sink, knees push forward
  float flex = aPose.y;
  transformed.y -= flex * 0.17 * smoothstep(0.16, 0.52, y0) * aTag.w;
  transformed.z += flex * 0.07 * smoothstep(0.15, 0.32, y0) * (1.0 - smoothstep(0.36, 0.55, y0)) * aTag.w;
  transformed.z += flex * 0.12 * smoothstep(0.55, 0.95, y0) * aTag.w;
  // Inclination: feet stay on the snow, hips travel inside, chest stays quieter
  float h = transformed.y;
  float hip = min(h, 0.5);
  float l0 = aPose.x;
  float l1 = aPose.x * 0.45;
  transformed.x += (sin(l0) * hip + sin(l1) * max(h - 0.5, 0.0)) * aTag.w;
  transformed.y = mix(h, cos(l0) * hip + cos(l1) * max(h - 0.5, 0.0), aTag.w);
  // Skis roll on edge about their inside edge
  if (aTag.w < 0.5) {
    float e = clamp(l0 * 0.75, -0.6, 0.6);
    float ex = transformed.x - px;
    transformed.y += -ex * sin(e) + abs(sin(e)) * 0.041;
  }
}
`;

/** Screen-door fade keeps the crowd opaque (no sorting) yet never pops. */
export const FADE_PARS = `varying float vFade;`;
export const FADE_COLOR = `
if (vFade < 0.99) {
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (ign >= vFade) discard;
}`;

export class PeopleMesh {
  readonly mesh: THREE.InstancedMesh;
  private readonly mat: Float32Array;
  private readonly pose: Float32Array;
  private readonly look: Float32Array;
  private readonly fade: Float32Array;
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private used = 0;

  constructor(shared: SharedUniforms, readonly capacity: number) {
    const geo = buildSkier();
    const dyn = (n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    const pose = dyn(4);
    const look = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    const fade = dyn(1);
    geo.setAttribute('aPose', pose);
    geo.setAttribute('aLook', look);
    geo.setAttribute('aFade', fade);
    this.mesh = new THREE.InstancedMesh(
      geo,
      litMaterial(shared, {
        key: 'people',
        dusk: 0.6,
        vertexPars: VERTEX_PARS,
        vertexColor: VERTEX_COLOR,
        vertexNormal: VERTEX_NORMAL,
        vertexPosition: VERTEX_POSITION + minPixels(SKIER_HEIGHT, 2.6),
        fragmentPars: FADE_PARS,
        fragmentColor: FADE_COLOR,
        params: { side: THREE.DoubleSide },
      }),
      capacity
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mat = this.mesh.instanceMatrix.array as Float32Array;
    this.pose = pose.array as Float32Array;
    this.look = look.array as Float32Array;
    this.fade = fade.array as Float32Array;
    this.attrs = [this.mesh.instanceMatrix, pose, fade];
  }

  /** Reserves an instance and dresses it. */
  add(jacket: number, pants: number, helmet: number, skis: number): number {
    const i = this.used;
    this.used += 1;
    this.look.set([jacket, pants, helmet, skis], i * 4);
    this.mesh.count = this.used;
    return i;
  }

  /**
   * Places a skier: (x,y,z) on the snow, unit snow normal n, horizontal heading (hx,hz).
   * `lean` is positive toward the skier's own +x (left of travel).
   */
  place(
    i: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, hx: number, hz: number,
    scale: number, lean: number, crouch: number, wedge: number, torso: number, fade: number
  ): void {
    // Heading projected onto the snow plane
    const d = hx * nx + hz * nz;
    let fx = hx - nx * d;
    let fy = -ny * d;
    let fz = hz - nz * d;
    const fl = 1 / Math.sqrt(fx * fx + fy * fy + fz * fz);
    fx *= fl;
    fy *= fl;
    fz *= fl;
    const s = scale * SKIER_HEIGHT;
    const m = this.mat;
    const o = i * 16;
    const rx = ny * fz - nz * fy;
    const ry = nz * fx - nx * fz;
    const rz = nx * fy - ny * fx;
    m[o] = rx * s;
    m[o + 1] = ry * s;
    m[o + 2] = rz * s;
    m[o + 4] = nx * s;
    m[o + 5] = ny * s;
    m[o + 6] = nz * s;
    m[o + 8] = fx * s;
    m[o + 9] = fy * s;
    m[o + 10] = fz * s;
    m[o + 12] = x;
    m[o + 13] = y;
    m[o + 14] = z;
    m[o + 15] = 1;
    const p = i * 4;
    // Part of the cross-slope is taken out so people stand up, not perpendicular to a side hill
    this.pose[p] = lean + ry * 0.75;
    this.pose[p + 1] = crouch;
    this.pose[p + 2] = wedge;
    this.pose[p + 3] = torso;
    this.fade[i] = fade;
  }

  flush(): void {
    for (let i = 0; i < this.attrs.length; i += 1) this.attrs[i].needsUpdate = true;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
