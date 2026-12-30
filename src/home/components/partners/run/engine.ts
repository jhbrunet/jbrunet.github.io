import { lensFor, shotAt } from './camera';
import { bendAt, clamp, COURSE, GATE_AT, headingAt, lineAt, mix, poleAt, sideOf, smooth, TURN_LIFE, type V3 } from './course';
import { dropGate, FALL, poseAt } from './fall';
import type { Shot } from './camera';
import { GATE } from './gateArt';
import { breathe, compile, mesh, print, settled, sharpen, target, texture, type Mesh, type Program } from './gl';
import { CARD, skisAt, type Ski } from './pose';
import {
  CLOTH_FS, CLOTH_VS, CLOUD_FS, CLOUD_VS, GRAIN_FS, GRAIN_VS, NET_FS, NET_VS, PUFF, QUAD_VS, RACER_FS, RACER_VS, RELIEF_FS, SKY_FS,
  SNOW_FS, SNOW_VS, SOLID_FS, SOLID_VS, SUN, TILE_FS, TREE_FS, TREE_VS, VEIL_FS, VEIL_VS,
} from './shaders';
import { forest, grid, ground, LAP, LIFT, NET, Solid, UPRIGHT, type Shape } from './world';

export interface RunEngine {
  resize(width: number, height: number, ratio: number): void;
  /** Hands over a printed cloth; draw it later by its key. */
  setCloth(key: string, source: HTMLCanvasElement): void;
  /** Uploads the clip's current frame. `side` is 1 as filmed, -1 mirrored. */
  setFrame(video: TexImageSource, side: number): void;
  render(s: RunState): void;
  settled(): Promise<void>;
  destroy(): void;
}

export interface RunState {
  /** Where the racer is, in turns. */
  u: number;
  /** Seconds, for everything that moves by itself. */
  time: number;
  shot: Shot;
  /** The same as the shutter opened, for what the snow smears. */
  was: Shot;
  /** Which cloth hangs on a given turn's gate. */
  clothFor(turn: number): string;
}

export interface RunPictures {
  far: TexImageSource;
  trees: TexImageSource;
  /** Heights of fresh corduroy, and of snow that has been raced on. */
  groom: TexImageSource;
  race: TexImageSource;
  /** Pylon and chair. The run does without a lift when they did not arrive. */
  lift: [Shape, Shape] | null;
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const paints = (...hex: string[]) => new Float32Array([...hex, ...Array<string>(7 - hex.length).fill('#000000')].flatMap(rgb));
const PAINT = {
  red: paints('#d3222a', '#1a1c20', '#f0f2f4'),
  blue: paints('#1c5fd0', '#1a1c20', '#f0f2f4'),
};
const NO_FLAT = [0, 0, 0, 0] as const;
/** The strip of snow that takes moving shade: metres wide, metres long. */
const SHADE = { x: -13, w: 28, z: -1, l: 52 };
/** The strip that takes still shade, once round the lap. */
const STILL = { x: -45, w: 90 };
/** Pieces of flying snow: in the cloud, and one by one. */
const CLOUD = 5200;
const GRAINS = 6000;
/** The share of the cloud that is mist; the rest is clumps. */
const MIST = 0.18;
/** The boots stand this high above the snow, on their plates. */
const PLATE = 0.045;
/** From the middle of the ski's base up to the boot's sole, and how far behind the ski's own origin that is. */
const STAND = 0.057;
const SETBACK = -0.012;
/** Half the ski's width underfoot. */
const WAIST = 0.0335;
/**
 * How far above the soles the snow in front of the racer reaches, in metres. In the film the skis bite and are gone in what
 * they throw, boots and all up to the ankle, until just before the gate: as long as no ski shows, the snow stays that high.
 */
const lidAt = (u: number) => {
  const w = u - Math.floor(u);
  return mix(mix(0.05, 0.07, smooth(0.08, 0.18, w)), mix(0.17, 0.03, smooth(0.51, 0.59, w)), smooth(0.2, 0.26, w));
};
/** Gates drawn ahead of the racer. */
const AHEAD = 6;

/** From here on a gate that goes down counts as this much nearer than it stands, so that it is not lost behind the racer. */
const PASSED = 1.3;
/** The arm touches the pole so many seconds after the boots are level with it. */
const TOUCH = 0.014;
/** From so many seconds after the touch the gate is drawn as the lens sees it sweep past, a pole in so many moments. */
const LETGO = 0.14;
const MOMENTS = 20;
/** The cloth in as many as it takes to have one every so many pixels, and what may show through all of them. */
const LAYERS = { most: 18, every: 2, clear: 0.03 };
/** Pieces of snow that jump where the pole slaps it: in the cloud, and one by one. */
const SLAP = { cloud: 420, grains: 260 };

/** How a gate stands: along its cloth, and from the gate's own measures (fall.ts) to the hill's. The panel faces the racer. */
const standing = (s: number) => {
  const dir: V3 = [s * Math.cos(0.2), 0, Math.sin(0.2)];
  return { dir, world: ([a, b, c]: number[]): V3 => [dir[0] * a - dir[2] * s * c, b, dir[2] * a + dir[0] * s * c] };
};

/**
 * Where a filmed ski stands on the hill. What is known is the line of sight through its boot's sole: along that
 * line, the ski is where its lower edge meets the snow. The tracks and the flying snow start from here.
 */
export function standOn(k: Ski, foot: V3, eye: V3, right: V3, up: V3) {
  const gaze = Math.atan2(foot[0] - eye[0], foot[2] - eye[2]);
  const [sh, ch] = [Math.sin(gaze + k.face), Math.cos(gaze + k.face)];
  const [sr, cr] = [Math.sin(k.roll), Math.cos(k.roll)];
  const sole = [0, 1, 2].map((i) => foot[i] + right[i] * k.x + up[i] * (PLATE + k.y));
  const normal = [ch * sr, cr, -sh * sr];
  const c = [sole[0] - normal[0] * STAND + sh * SETBACK, sole[1] - normal[1] * STAND, sole[2] - normal[2] * STAND + ch * SETBACK];
  const sight = [0, 1, 2].map((i) => sole[i] - eye[i]);
  const long = Math.hypot(sight[0], sight[1], sight[2]);
  const rest = () => ground(c[0], c[2]) + WAIST * Math.abs(sr) - 0.01;
  const slide = clamp(((rest() - c[1]) / sight[1]) * long, -0.4, 0.4) / long;
  for (let i = 0; i < 3; i += 1) c[i] += sight[i] * slide;
  return { x: c[0], y: rest(), z: c[2], sh, ch, sr, cr };
}

export async function createRunEngine(canvas: HTMLCanvasElement, pictures: RunPictures): Promise<RunEngine | null> {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
    // No GPU means no live run: the still underneath is the better experience.
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;

  const programs = await compile(gl, [
    [QUAD_VS, TILE_FS], [QUAD_VS, SKY_FS], [SNOW_VS, SNOW_FS], [TREE_VS, TREE_FS], [SOLID_VS, SOLID_FS],
    [CLOTH_VS, CLOTH_FS], [NET_VS, NET_FS], [RACER_VS, RACER_FS], [QUAD_VS, RELIEF_FS],
    [CLOUD_VS, CLOUD_FS], [VEIL_VS, VEIL_FS], [GRAIN_VS, GRAIN_FS],
  ]);
  if (!programs) return null;
  const [tileP, skyP, snowP, treeP, solidP, clothP, netP, racerP, reliefP, cloudP, veilP, grainP] = programs;

  // ---- Shapes ----
  const screen = mesh(gl, { data: [-1, -1, 3, -1, -1, 3], sizes: [2], index: [0, 1, 2] });
  // Fine underfoot, coarse on the far hillsides.
  const across = (t: number) => {
    const q = t * 2 - 1;
    return 1 + q * 20 + Math.sign(q) * Math.abs(q) ** 3 * 100;
  };
  const sheet = grid(120, 150, across, (t) => -2 + 22 * t + 420 * t ** 3);
  const snow = mesh(gl, { data: sheet.data, sizes: [2], index: sheet.index });
  const clothGrid = grid(FALL.across - 1, FALL.up - 1);
  const cloth = mesh(gl, { data: clothGrid.data, sizes: [2], index: clothGrid.index });
  const flat = grid(1, 1);
  const card = mesh(gl, { data: flat.data, sizes: [2], index: flat.index });
  const trees = forest();
  const wood = mesh(gl, { data: flat.data, sizes: [2], index: flat.index, copies: { data: trees, sizes: [4, 4] } });
  const flying = (count: number) => {
    const rolls: number[] = [];
    for (let i = 0; i < count; i += 1) rolls.push(i / count, (i * 0.618034) % 1, (i * 0.754878) % 1, (i * 0.569841) % 1);
    return mesh(gl, { data: flat.data, sizes: [2], index: flat.index, copies: { data: rolls, sizes: [4] } });
  };
  const cloud = flying(CLOUD);
  const grains = flying(GRAINS);

  const solid = (s: { data: number[]; index: number[] }, copies: number[]) =>
    mesh(gl, { data: s.data, sizes: [3, 3, 1], index: s.index, copies: { data: copies, sizes: [4] } });
  const pole = solid(
    new Solid()
      .tube([0, 0.2, 0], [0, GATE.pole, 0], 0.0165, 0.0155, 0, 10, 8)
      .tube([0, -0.05, 0], [0, 0.2, 0], 0.021, 0.021, 1, 10, 1),
    [0, 0, 0, 0]
  );

  // The safety net: one long strip on each side, with a corner every two metres.
  const strand: number[] = [];
  const strandIndex: number[] = [];
  for (let k = 0; k <= LAP / 2; k += 1) {
    strand.push(k * 2, 0, 0, k * 2, 1, 0);
    if (k < LAP / 2) strandIndex.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  }
  const net = mesh(gl, {
    data: strand, sizes: [3], index: strandIndex,
    copies: { data: [NET.left, NET.height, 0.62, 0, NET.right, NET.height, 0.95, 0], sizes: [4] },
  });

  // The chairlift: pylons that follow the hill, cables that sag between them, chairs on both sides.
  const spots: number[] = [];
  for (let z = 0; z < LAP; z += LIFT.span) spots.push(LIFT.x, ground(LIFT.x, z), z, 0);
  const g = LIFT.gauge;
  const pylon = pictures.lift && solid(pictures.lift[0], spots);
  const chair = pictures.lift && solid(pictures.lift[1], [0, 0, 0, 0]);
  const wire: number[] = [];
  const wireIndex: number[] = [];
  const SAG = 1.1;
  // The rope runs over the pylons' heads, and those lean back up the hill.
  const BACK = (LIFT.height * UPRIGHT.z) / LIFT.span;
  const cableY = (z: number) => {
    const s = z / LIFT.span + BACK;
    const i = Math.floor(s);
    const a = ground(LIFT.x, (((i % 4) + 4) % 4) * LIFT.span);
    const b = ground(LIFT.x, ((((i + 1) % 4) + 4) % 4) * LIFT.span);
    return a + (b - a) * (s - i) + LIFT.height * UPRIGHT.y;
  };
  for (let k = 0; k <= 104; k += 1) {
    const z = (k / 104) * LAP;
    wire.push(z, 0, cableY(z), z, 1, cableY(z));
    if (k < 104) wireIndex.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  }
  const cable = mesh(gl, {
    data: wire, sizes: [3], index: wireIndex,
    copies: { data: [LIFT.x - g, 0, SAG, 0.05, LIFT.x + g, 0, SAG, 0.05], sizes: [4] },
  });

  // ---- Pictures ----
  const TILE = 1024;
  const bake = ({ p, u }: Program, size: number, sources: TexImageSource[] = []) => {
    const heights = sources.map((src) => print(gl, src, { wrap: gl.REPEAT }));
    const made = target(gl, size, size, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.REPEAT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, made.fbo);
    gl.viewport(0, 0, size, size);
    gl.useProgram(p);
    heights.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.uniform1i(u.uRace ?? null, 1);
    gl.bindVertexArray(screen.vao);
    gl.drawElements(gl.TRIANGLES, 3, gl.UNSIGNED_SHORT, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    heights.forEach((t) => gl.deleteTexture(t));
    gl.bindTexture(gl.TEXTURE_2D, made.t);
    gl.generateMipmap(gl.TEXTURE_2D);
    sharpen(gl, 16);
    return made;
  };
  const tile = bake(tileP, TILE);
  const relief = bake(reliefP, 512, [pictures.groom, pictures.race]);
  await settled(gl);
  await breathe();

  // The racer's line over one right and one left turn. First row by place on the hill, second by turn,
  // third by turn too: where each ski stands from the middle of the line.
  const STEPS = 1024;
  const line = new Float32Array(STEPS * 12);
  const lineTexture = texture(gl, gl.NEAREST);
  {
    // Each ski leaves its own track: where it stood when it passed that place on the hill.
    const lens = lensFor(1.6);
    const walk = Array.from({ length: 1400 }, (_, i) => {
      const u = -0.15 + (i / 1400) * 2.3;
      const { x, z } = lineAt(u);
      const { eye: e, right, up } = shotAt(u, lens, ground, 1.6);
      return [{ x, z }, ...skisAt(u).map((k) => standOn(k, [x, ground(x, z), z], e, right, up))].map((p) => ({ x: p.x, z: p.z, u }));
    });
    const stood = (v: number) => {
      const [own, a, b] = walk[Math.round(((v + 0.15) / 2.3) * walk.length)];
      return [a.x - own.x, a.z - own.z, b.x - own.x, b.z - own.z];
    };
    const on = [0, 0, 0];
    const pass = (k: number, z: number) => {
      while (walk[on[k] + 1][k].z < z) on[k] += 1;
      const [a, b] = [walk[on[k]][k], walk[on[k] + 1][k]];
      const t = clamp((z - a.z) / (b.z - a.z));
      return { x: a.x + (b.x - a.x) * t, u: a.u + (b.u - a.u) * t };
    };
    for (let i = 0; i < STEPS; i += 1) {
      const z = ((i + 0.5) / STEPS) * 2 * COURSE.spacing;
      const [own, a, b] = [pass(0, z), pass(1, z), pass(2, z)];
      line.set([own.x, Math.abs(bendAt(own.u)) / bendAt(0.5), a.x - own.x, b.x - own.x], i * 4);
      const v = ((i + 0.5) / STEPS) * 2;
      const p = lineAt(v);
      line.set([p.x, p.z, headingAt(v), bendAt(v) / bendAt(0.5)], (STEPS + i) * 4);
      line.set(stood(v), (STEPS * 2 + i) * 4);
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, STEPS, 3, 0, gl.RGBA, gl.FLOAT, line);
  }

  // How a gate goes down and comes up: a row of places for every moment.
  const fall = await dropGate(breathe);
  const fallTexture = texture(gl, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, FALL.across * FALL.up, FALL.rows, 0, gl.RGBA, gl.FLOAT, fall.cloth);
  await breathe();

  const treeTexture = print(gl, pictures.trees, { premultiply: true, sharp: 2 });
  await breathe();
  const farTexture = print(gl, pictures.far, { sharp: 1 });
  await breathe();
  const video = texture(gl, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  const cloths = new Map<string, WebGLTexture>();

  let side = 0;
  let W = 1;
  let H = 1;
  /** The cloud of flying snow, at half the picture's size. */
  let veil: ReturnType<typeof target> | null = null;
  const bind = (unit: number, t: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
  };
  const show = (m: Mesh, copies = 0) => {
    gl.bindVertexArray(m.vao);
    if (copies) gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0, copies);
    else gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
  };

  // What every program needs to know about this frame. Set once per program, per pass.
  let eye: V3 = [0, 0, 0];
  let shot: Shot;
  let M = new Float32Array(16);
  let window4: readonly number[] = NO_FLAT;
  const use = ({ p, u }: Program) => {
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.uM, false, M);
    gl.uniform3f(u.uEye, ...eye);
    gl.uniform4f(u.uFlat, window4[0], window4[1], window4[2], window4[3]);
    gl.uniform1f(u.uPix, 1 / (shot.focal * H));
    gl.uniform3f(u.uR, ...shot.right);
    return u;
  };

  const drawTrees = (laps: number[]) => {
    const u = use(treeP);
    bind(0, treeTexture);
    gl.uniform1i(u.uTrees, 0);
    for (const lap of laps) {
      gl.uniform1f(u.uLapZ, lap * LAP);
      show(wood, trees.length / 8);
    }
  };
  const drawNets = (laps: number[]) => {
    const u = use(netP);
    gl.uniform1f(u.uKind, 0);
    for (const lap of laps) {
      gl.uniform1f(u.uLapZ, lap * LAP);
      show(net, 2);
    }
  };

  // The shade of everything that never moves, baked once for the whole lap.
  const still = target(gl, 1024, 2048, gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.REPEAT);
  shot = { eye, right: [1, 0, 0], up: [0, 1, 0], ahead: [0, 0, 1], focal: 1 };
  gl.bindFramebuffer(gl.FRAMEBUFFER, still.fbo);
  gl.viewport(0, 0, still.w, still.h);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendEquation(gl.MAX);
  gl.blendFunc(gl.ONE, gl.ONE);
  window4 = [STILL.x, 0, 1 / STILL.w, 1 / LAP];
  drawTrees([-1, 0, 1]);
  drawNets([-1, 0, 1]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, still.t);
  gl.generateMipmap(gl.TEXTURE_2D);
  sharpen(gl, 4);
  const moving = target(gl, 1024, 2048, gl.R8, gl.RED, gl.UNSIGNED_BYTE);
  await settled(gl);

  return {
    settled: () => settled(gl),
    resize(width, height, ratio) {
      W = Math.max(1, Math.round(width * ratio));
      H = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      const [w, h] = [Math.ceil(W / 2), Math.ceil(H / 2)];
      if (veil?.w === w && veil.h === h) return;
      if (veil) {
        gl.deleteFramebuffer(veil.fbo);
        gl.deleteTexture(veil.t);
      }
      veil = target(gl, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
      gl.bindTexture(gl.TEXTURE_2D, veil.t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    },
    setCloth(key, source) {
      const old = cloths.get(key);
      cloths.set(key, print(gl, source, { premultiply: true }));
      if (old) gl.deleteTexture(old);
    },
    setFrame(v, facing) {
      bind(0, video);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v);
      side = facing;
    },
    render(state) {
      const { u, time, clothFor } = state;
      // Everything is measured from the start of the current lap, so numbers stay small for ever.
      const lapTurns = Math.floor(u / COURSE.lap) * COURSE.lap;
      const lapZ = (lapTurns / COURSE.lap) * LAP;
      const at = u - lapTurns;
      const real = state.shot;
      eye = [real.eye[0], real.eye[1], real.eye[2] - lapZ];
      shot = real;
      const { right: r, up, ahead: f } = shot;
      const aspect = W / H;
      const [kx, ky] = [(2 * shot.focal) / aspect, 2 * shot.focal];
      const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const [NEAR, FAR] = [0.25, 700];
      const [za, zb] = [(FAR + NEAR) / (FAR - NEAR), (-2 * FAR * NEAR) / (FAR - NEAR)];
      const back = -dot(eye, f);
      M = new Float32Array([
        r[0] * kx, up[0] * ky, f[0] * za, f[0],
        r[1] * kx, up[1] * ky, f[1] * za, f[1],
        r[2] * kx, up[2] * ky, f[2] * za, f[2],
        -dot(eye, r) * kx, -dot(eye, up) * ky, back * za + zb, back,
      ]);

      const feet = lineAt(at);
      const foot: V3 = [feet.x, ground(feet.x, feet.z), feet.z];
      const now = Math.floor(at);

      // ---- Things that are drawn twice: as themselves, and as shade ----
      // The racer's arm reaches the inside pole just after the boots come level with it. Seconds, as the racer lives them.
      const sinceTouch = (turn: number) => (at - turn - GATE_AT) * TURN_LIFE - TOUCH;
      const { was } = state;
      const gate = (turn: number, passing = false) => {
        const post = poleAt(turn);
        const cloth_ = cloths.get(clothFor(turn + lapTurns));
        if (!cloth_ || post.z + GATE.pole < eye[2]) return;
        const s = sideOf(turn);
        const { dir, world } = standing(s);
        const since = sinceTouch(turn);
        // Going down, the gate comes out from under the racer: from then on it is between them and the camera,
        // whatever the picture's own depth says.
        const near = PASSED * smooth(0, 0.1, since);
        // Once passed it is drawn last, over the racer: it sweeps past close to the lens, as fast as the snow at its foot,
        // and is smeared by the same shutter. It is drawn at several moments while the shutter is open, each a part of the
        // whole. This is how far a place on it comes in that time.
        if ((since > LETGO && window4 === NO_FLAT) !== passing) return;
        const sweep = (place: V3) => {
          const c = [was.right, was.up, was.ahead].map((v) =>
            v[0] * (place[0] - was.eye[0]) + v[1] * (place[1] - was.eye[1]) + v[2] * (place[2] - was.eye[2] + lapZ));
          const by = (i: number) => eye[i] + r[i] * c[0] + up[i] * c[1] + f[i] * c[2] - place[i];
          return [by(0), by(1), by(2)] as V3;
        };
        const level = s > 0 ? ground(post.x, post.z) : ground(post.x + dir[0] * GATE.wide, post.z + dir[2] * GATE.wide);
        const drape = () => {
          const q = use(clothP);
          bind(0, cloth_);
          bind(1, fallTexture);
          gl.uniform1i(q.uCloth, 0);
          gl.uniform1i(q.uFall, 1);
          gl.uniform1f(q.uSide, s);
          gl.uniform1f(q.uSince, since);
          gl.uniform1f(q.uTime, time + turn * 3.1);
          gl.uniform1f(q.uNear, near);
          const ends = [0, GATE.wide].map((x) => sweep([post.x + dir[0] * x, level + GATE.low, post.z + dir[2] * x]));
          const far = Math.max((post.z - eye[2]) * f[2], 0.6);
          const pixels = passing ? (Math.abs(dot(ends[1], r)) / far) * kx * 0.5 * canvas.width : 0;
          const layers = clamp(Math.ceil(pixels / LAYERS.every), 1, LAYERS.most);
          gl.uniform1f(q.uThin, passing ? (layers > 1 ? LAYERS.clear ** (1 / layers) : 0.001) : 0);
          // The hem is cut out of the print: let the edge fade over its last pixel.
          if (!passing) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
          gl.depthMask(true);
          for (let k = layers - 1; k >= 0; k -= 1) {
            const t = k / layers;
            gl.uniform3f(q.uO, post.x + ends[0][0] * t, level + ends[0][1] * t, post.z + ends[0][2] * t);
            const [x, y, z] = [0, 1, 2].map((i) => dir[i] + ((ends[1][i] - ends[0][i]) * t) / GATE.wide);
            gl.uniform3f(q.uX, x, y, z);
            show(cloth);
          }
          gl.depthMask(!passing);
          gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        };
        if (passing) drape();
        const q = use(solidP);
        gl.uniform3fv(q.uPaint, s > 0 ? PAINT.red : PAINT.blue);
        gl.uniform1f(q.uGloss, 0.5);
        gl.uniform1f(q.uLapZ, 0);
        gl.uniform1f(q.uNear, near);
        for (const k of [0, 1]) {
          const x = post.x + dir[0] * k * GATE.wide;
          const z = post.z + dir[2] * k * GATE.wide;
          // It may not go through the lens.
          if (k && z < eye[2] + 0.3) continue;
          const { way, tip } = poseAt(fall, k, since);
          const lies = world(way);
          const [sin, cos] = [Math.hypot(lies[0], lies[2]), lies[1]];
          const [wx, wz] = sin > 1e-5 ? [lies[0] / sin, lies[2] / sin] : [1, 0];
          gl.uniform3f(q.uTip, ...world(tip.map((v) => v / GATE.pole ** 2)));
          const y = ground(x, z);
          // Lying down it follows the snow.
          const rise = (ground(x + wx * GATE.pole, z + wz * GATE.pole) - y) / GATE.pole;
          const place: V3 = [x, y + 0.02 * sin, z];
          const post_ = (from: V3) => {
            gl.uniformMatrix4fv(q.uTo, false, [
              wz, 0, -wx, 0,
              wx * sin, cos + rise * sin, wz * sin, 0,
              wx * cos, -sin, wz * cos, 0,
              ...from, 1,
            ]);
            show(pole, 1);
          };
          if (!passing) {
            post_(place);
            continue;
          }
          const [mx, my, mz] = sweep(place);
          const smear = Math.abs(dot([mx, my, mz], r)) / 0.031;
          const over = Math.min(MOMENTS, MOMENTS / Math.max(smear, 0.001));
          gl.uniform1f(q.uThin, (1 - (1 + smear ** 3) ** (-1 / 3)) ** (1 / over));
          gl.enable(gl.CULL_FACE);
          for (let i = 0; i < MOMENTS; i += 1) {
            const t = i / (MOMENTS - 1);
            post_([place[0] + mx * t, place[1] + my * t, place[2] + mz * t]);
          }
          gl.disable(gl.CULL_FACE);
          gl.uniform1f(q.uThin, 0);
        }
        gl.uniform3f(q.uTip, 0, 0, 0);
        gl.uniform1f(q.uNear, 0);
        if (!passing) drape();
      };

      const racer = (shade: boolean) => {
        if (!side) return;
        const q = use(racerP);
        bind(0, video);
        gl.uniform1i(q.uVideo, 0);
        gl.uniform1f(q.uSide, side);
        gl.uniform1f(q.uNear, 1.1);
        const x = side > 0 ? CARD.x : CARD.w - CARD.x;
        const wide: V3 = shade ? [1, 0, 0] : r;
        const tall: V3 = shade ? [0, 1, 0] : up;
        gl.uniform3f(q.uX, wide[0] * CARD.w, wide[1] * CARD.w, wide[2] * CARD.w);
        gl.uniform3f(q.uY, tall[0] * CARD.h, tall[1] * CARD.h, tall[2] * CARD.h);
        // As shade the picture gets a body's depth, or the sun from the side would pass it by.
        for (const deep of shade ? [-0.16, -0.08, 0, 0.08, 0.16] : [0]) {
          gl.uniform3f(q.uO,
            foot[0] - wide[0] * x - tall[0] * CARD.y,
            foot[1] + PLATE - wide[1] * x - tall[1] * CARD.y,
            foot[2] - wide[2] * x - tall[2] * CARD.y + deep);
          show(card);
        }
      };

      /** Sets up flying snow. `shade` is what already lies in the sun's way. */
      const snowfall = (program: Program, shade: WebGLTexture) => {
        const q = use(program);
        bind(0, tile.t);
        bind(1, lineTexture);
        bind(2, shade);
        gl.uniform1i(q.uTile, 0);
        gl.uniform1i(q.uLine, 1);
        gl.uniform1i(q.uShade, 2);
        gl.uniform1f(q.uU, at);
        gl.uniform1f(q.uShort, MIST);
        gl.uniform3f(q.uTop, ...up);
        gl.uniform3f(q.uAhead, ...f);
        gl.uniform3f(q.uFoot, ...foot);
        gl.uniform4f(q.uShadeBox, SHADE.x, eye[2] + SHADE.z, 1 / SHADE.w, 1 / SHADE.l);
        gl.uniform4f(q.uSlap, 0, 0, 0, -1);
        return q;
      };
      /** Where a pole slaps the snow, a little of it jumps. For a program that is set up for flying snow. */
      const slaps = ({ u: q }: Program, m: Mesh, pieces: number) => {
        for (const turn of [now, now - 1]) {
          const age = sinceTouch(turn) - fall.slap.since;
          if (age < 0 || age > PUFF) continue;
          const post = poleAt(turn);
          const [x, , z] = standing(sideOf(turn)).world(fall.slap.way);
          gl.uniform4f(q.uSlap, post.x, 0, post.z, age);
          gl.uniform3f(q.uAlong, x * GATE.pole, 0, z * GATE.pole);
          show(m, pieces);
        }
      };
      /** The cloud and the grains on one side of the racer: 0 behind them, 1 towards the camera. */
      const plume = (layer: number) => {
        if (!veil) return;
        gl.useProgram(veilP.p);
        bind(0, veil.t);
        gl.uniform1i(veilP.u.uCloud, 0);
        gl.uniform1f(veilP.u.uLayer, layer);
        const deep = dot([foot[0] - eye[0], foot[1] - eye[1], foot[2] - eye[2]], f);
        gl.uniform1f(veilP.u.uDeep, za + zb / (layer ? 1.5 : deep + 0.3));
        // One metre towards the sun, as the picture shows it at that distance.
        const metre = shot.focal / deep / Math.hypot(...SUN);
        gl.uniform2f(veilP.u.uSun, (dot(SUN, r) * metre) / aspect, dot(SUN, up) * metre);
        // Where the picture's corners lie in the racer's own window, which stands at the same distance.
        bind(1, video);
        gl.uniform1i(veilP.u.uVideo, 1);
        gl.uniform1f(veilP.u.uSide, side || 1);
        gl.uniform1f(veilP.u.uFeet, CARD.y / CARD.h);
        gl.uniform1f(veilP.u.uLid, lidAt(at));
        const from: V3 = [foot[0] - eye[0], foot[1] + PLATE - eye[1], foot[2] - eye[2]];
        const [sx, sy] = [(2 * deep) / (kx * CARD.w), (2 * deep) / (ky * CARD.h)];
        const middle = side < 0 ? CARD.w - CARD.x : CARD.x;
        gl.uniform4f(veilP.u.uCard, sx, sy, (middle - dot(from, r)) / CARD.w - sx / 2, (CARD.y - dot(from, up)) / CARD.h - sy / 2);
        show(screen);
        gl.uniform1f(snowfall(grainP, moving.t).uLayer, layer);
        show(grains, GRAINS);
        if (layer) slaps(grainP, grains, SLAP.grains);
      };

      // ---- Shade ----
      gl.bindFramebuffer(gl.FRAMEBUFFER, moving.fbo);
      gl.viewport(0, 0, moving.w, moving.h);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      window4 = [SHADE.x, eye[2] + SHADE.z, 1 / SHADE.w, 1 / SHADE.l];
      const box = window4;
      for (let k = now - 1; k <= now + 2; k += 1) gate(k);
      racer(true);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      snowfall(cloudP, still.t);
      show(cloud, CLOUD);
      window4 = NO_FLAT;
      bind(0, moving.t);
      gl.generateMipmap(gl.TEXTURE_2D);

      // ---- The flying snow, added up ----
      if (veil) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, veil.fbo);
        gl.viewport(0, 0, veil.w, veil.h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.blendFunc(gl.ONE, gl.ONE);
        snowfall(cloudP, moving.t);
        show(cloud, CLOUD);
        slaps(cloudP, cloud, SLAP.cloud);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      // ---- The picture ----
      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      let q = use(skyP);
      bind(0, farTexture);
      gl.uniform1i(q.uFar, 0);
      gl.uniform2f(q.uRes, W, H);
      gl.uniform3f(q.uU, ...up);
      gl.uniform3f(q.uF, ...f);
      gl.uniform1f(q.uFocal, shot.focal);
      show(screen);

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      q = use(snowP);
      bind(0, tile.t);
      bind(1, lineTexture);
      bind(2, still.t);
      bind(3, moving.t);
      bind(4, relief.t);
      gl.uniform1i(q.uRelief, 4);
      gl.uniform1i(q.uTile, 0);
      gl.uniform1i(q.uLine, 1);
      gl.uniform1i(q.uStill, 2);
      gl.uniform1i(q.uShade, 3);
      gl.uniform4f(q.uStillBox, STILL.x, 0, 1 / STILL.w, 1 / LAP);
      gl.uniform4f(q.uShadeBox, box[0], box[1], box[2], box[3]);
      gl.uniform1f(q.uSkiZ, foot[2]);
      gl.uniform3f(q.uWasEye, was.eye[0], was.eye[1], was.eye[2] - lapZ);
      gl.uniform3f(q.uWasR, ...was.right);
      gl.uniform3f(q.uWasU, ...was.up);
      gl.uniform3f(q.uWasF, ...was.ahead);
      gl.uniform3f(q.uNowR, ...r);
      gl.uniform3f(q.uNowU, ...up);
      gl.uniform3f(q.uNowF, ...f);
      gl.uniform1f(q.uTime, time);
      show(snow);

      const lapNow = Math.floor(eye[2] / LAP);
      const laps = [lapNow + 1, lapNow];
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      drawTrees([lapNow + 2, ...laps]);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);

      q = use(solidP);
      gl.uniform1f(q.uGloss, 0.12);
      gl.uniform1f(q.uNear, 0);
      const stand = (way: number, x: number, y: number, z: number) =>
        gl.uniformMatrix4fv(q.uTo, false, [
          way, 0, 0, 0,
          0, UPRIGHT.y, -UPRIGHT.z, 0,
          0, way * UPRIGHT.z, way * UPRIGHT.y, 0,
          x, y, z, 1,
        ]);
      if (pylon && chair) {
        stand(1, 0, 0, 0);
        for (const lap of laps) {
          gl.uniform1f(q.uLapZ, lap * LAP);
          show(pylon, spots.length / 4);
        }
        gl.uniform1f(q.uLapZ, 0);
        const gap = LAP / LIFT.chairs;
        for (const way of [-1, 1]) {
          const run = ((time * LIFT.speed * 0.6 * way) % gap) + lapNow * LAP;
          for (let k = -1; k < 14; k += 1) {
            const z = run + (k + (way > 0 ? 0.4 : 0)) * gap;
            if (z < eye[2] - 4) continue;
            const s = z / LIFT.span + BACK;
            const t = s - Math.floor(s);
            stand(-way, LIFT.x + way * g, cableY(z) - 4 * t * (1 - t) * SAG, z);
            show(chair, 1);
          }
        }
      }

      for (let k = now + AHEAD; k >= now - 1; k -= 1) gate(k);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      drawNets(laps);
      q = netP.u;
      gl.uniform1f(q.uKind, 1);
      for (const lap of laps) {
        gl.uniform1f(q.uLapZ, lap * LAP);
        show(cable, 2);
      }
      // Snow flies on both sides of the racer, and what is nearer hides their boots just as it did in the film.
      plume(0);
      racer(false);
      plume(1);
      gate(now, true);
      gate(now - 1, true);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },
    destroy() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
