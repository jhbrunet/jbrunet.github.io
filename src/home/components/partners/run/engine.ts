import { QUAD_VS, TILE_FS } from '../../snowHero/shaders';
import { COURSE, bodyX, dipAt, edge, gatePlace, sideOf, skiX, throwOf, type Shot } from './course';
import { drawPoles, GATE } from './gateArt';
import { CARD_VS, GATE_FS, HILL_FS, RACER_FS, SPRAY_FS } from './shaders';

type V3 = readonly [number, number, number];
type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program {
  p: WebGLProgram;
  u: Uniforms;
}

export interface RunEngine {
  resize(width: number, height: number, ratio: number): void;
  /** Hands over a printed cloth; draw it later by its key. */
  setCloth(key: string, source: HTMLCanvasElement): void;
  setRange(img: HTMLImageElement): Promise<void>;
  /** Uploads the clip's current frame. `side` is 1 as filmed, -1 mirrored. */
  setFrame(video: HTMLVideoElement, side: number): void;
  render(s: RunState): void;
  /** Waits for the GPU without blocking the page. */
  settled(): Promise<void>;
  destroy(): void;
}

export interface RunState {
  u: number;
  time: number;
  shot: Shot;
  /** Metres travelled during one open shutter. */
  shutter: number;
  /** 0 to 1: how much of the skyline is in. */
  range: number;
  /** Which cloth hangs on a given turn's gate. */
  clothFor(turn: number): string;
}

/** The clip's window around the racer, in the pixels it was cut out at: the body's axis, the ground, their size. */
const CUT = { w: 864, h: 752, axis: 444, ground: 700, racer: 610 };
/** One unit of the spray shader, in metres. */
const GRAIN = COURSE.racer / 508;
const SPRAY = { x: -590, y: -350, w: 760, h: 420 };
/** Down the shadow of something one metre tall. */
const SHADE: V3 = [0.86, 0, -0.4];
/** Gates drawn ahead of the racer. */
const AHEAD = 4;

const breathe = (ms = 0) => new Promise<void>((ok) => setTimeout(ok, ms));
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The same haze the hill fades into. */
const haze = (metres: number) => 0.86 * (1 - Math.exp(-Math.pow(Math.max(metres - 14, 0) / 92, 1.15)));

function axes(s: Shot) {
  const [cy, sy, cp, sp, cr, sr] = [
    Math.cos(s.yaw), Math.sin(s.yaw), Math.cos(s.pitch), Math.sin(s.pitch), Math.cos(s.roll), Math.sin(s.roll),
  ];
  const f: V3 = [sy * cp, -sp, cy * cp];
  const r0: V3 = [cy, 0, -sy];
  const u0: V3 = [sy * sp, cp, cy * sp];
  return { f, r: add(mul(r0, cr), u0, sr), up: add(mul(u0, cr), r0, -sr) };
}

export async function createRunEngine(canvas: HTMLCanvasElement): Promise<RunEngine | null> {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    // No GPU means no live run: the still underneath is the better experience.
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const parallel = gl.getExtension('KHR_parallel_shader_compile');

  const settled = async () => {
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const until = performance.now() + 3000;
    do await breathe(8);
    while (mark && performance.now() < until && gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.UNSIGNALED);
    gl.deleteSync(mark);
  };

  const pending = (
    [[QUAD_VS, TILE_FS], [QUAD_VS, HILL_FS], [CARD_VS, GATE_FS], [CARD_VS, RACER_FS], [CARD_VS, SPRAY_FS]] as const
  ).map(([vs, fs]) => {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
    }
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    return p;
  });
  if (parallel) {
    const until = performance.now() + 5000;
    while (
      performance.now() < until &&
      !pending.every((p) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))
    ) {
      await breathe(12);
    }
  }
  const programs: Program[] = [];
  for (const p of pending) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    const u: Uniforms = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i += 1) {
      const { name } = gl.getActiveUniform(p, i)!;
      u[name] = gl.getUniformLocation(p, name);
    }
    programs.push({ p, u });
    await breathe();
  }
  const [tileP, hillP, gateP, racerP, sprayP] = programs;

  const buffer = (points: number[]) => {
    const b = gl.createBuffer();
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return vao;
  };
  const screen = buffer([-1, -1, 3, -1, -1, 3]);
  const card = buffer([0, 0, 1, 0, 0, 1, 1, 1]);

  const texture = (min: number, wrap: number = gl.CLAMP_TO_EDGE) => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  };
  const sharpen = () => aniso && gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  const print = (src: TexImageSource, premultiply: boolean) => {
    const t = texture(gl.LINEAR_MIPMAP_LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    sharpen();
    return t;
  };

  // The home page's snow, baked once.
  const TILE = 1024;
  const tile = texture(gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, TILE, TILE, 0, gl.RGBA, gl.HALF_FLOAT, null);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tile, 0);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.viewport(0, 0, TILE, TILE);
  gl.useProgram(tileP.p);
  gl.bindVertexArray(screen);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fbo);
  gl.bindTexture(gl.TEXTURE_2D, tile);
  gl.generateMipmap(gl.TEXTURE_2D);
  sharpen();
  await settled();

  // The racer's line over one left and one right turn, for the tracks.
  const STEPS = 1024;
  const line = new Float32Array(STEPS * 2);
  for (let i = 0; i < STEPS; i += 1) {
    const u = ((i + 0.5) / STEPS) * 2;
    line[i * 2] = skiX(u);
    line[i * 2 + 1] = edge(u);
  }
  const path = texture(gl.LINEAR, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, STEPS, 1, 0, gl.RG, gl.FLOAT, line);

  const blankPixel = (rgba: number[]) => {
    const t = texture(gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
    return t;
  };
  let far = blankPixel([0, 0, 0, 0]);
  const video = blankPixel([0, 0, 0, 255]);
  const cloths = new Map<string, WebGLTexture>();
  const poles = { red: print(drawPoles('red', 1024), true), blue: print(drawPoles('blue', 1024), true) };

  let side = 0;
  let W = 1;
  let H = 1;

  const bind = (unit: number, t: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
  };
  const lay = (u: Uniforms, o: V3, x: V3, y: V3) => {
    gl.uniform3f(u.uO, ...o);
    gl.uniform3f(u.uX, ...x);
    gl.uniform3f(u.uY, ...y);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  return {
    settled,
    resize(width, height, ratio) {
      W = Math.max(1, Math.round(width * ratio));
      H = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
    },
    setCloth(key, source) {
      const old = cloths.get(key);
      cloths.set(key, print(source, true));
      if (old) gl.deleteTexture(old);
    },
    async setRange(img) {
      let bits: TexImageSource = img;
      try {
        bits = await createImageBitmap(img, { premultiplyAlpha: 'none' });
      } catch {
        // Older browsers upload the image element itself.
      }
      far = print(bits, false);
    },
    setFrame(v, facing) {
      bind(0, video);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v);
      side = facing;
    },
    render({ u, time, shot, shutter, range, clothFor }) {
      const { f, r, up } = axes(shot);
      const aspect = W / H;
      const [kx, ky] = [(2 * shot.focal) / aspect, 2 * shot.focal];
      const eye = shot.eye;
      const [er, eu, ef] = [dot(eye, r), dot(eye, up), dot(eye, f)];
      const M = new Float32Array([
        r[0] * kx, up[0] * ky, 0, f[0],
        r[1] * kx, up[1] * ky, 0, f[1],
        r[2] * kx, up[2] * ky, 0, f[2],
        -er * kx, -eu * ky, 0, -ef,
      ]);
      const feet: V3 = [skiX(u), 0, u * COURSE.spacing];

      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND);
      gl.useProgram(hillP.p);
      gl.bindVertexArray(screen);
      bind(0, tile);
      bind(1, far);
      bind(2, path);
      let q = hillP.u;
      gl.uniform1i(q.uTile, 0);
      gl.uniform1i(q.uFar, 1);
      gl.uniform1i(q.uPath, 2);
      gl.uniform2f(q.uRes, W, H);
      gl.uniform3f(q.uEye, ...eye);
      gl.uniform3f(q.uR, ...r);
      gl.uniform3f(q.uU, ...up);
      gl.uniform3f(q.uF, ...f);
      gl.uniform1f(q.uFocal, shot.focal);
      gl.uniform1f(q.uL, COURSE.spacing);
      gl.uniform1f(q.uAt, feet[2]);
      gl.uniform1f(q.uSmear, shutter);
      gl.uniform1f(q.uTime, time);
      gl.uniform1f(q.uFarOn, range);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindVertexArray(card);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const gate = (turn: number, shade: boolean) => {
        const at = gatePlace(turn);
        const away = at.z - eye[2];
        const cloth = cloths.get(clothFor(turn));
        if (!cloth || away < 0.22) return;
        gl.useProgram(gateP.p);
        q = gateP.u;
        bind(0, cloth);
        bind(1, sideOf(turn) > 0 ? poles.red : poles.blue);
        gl.uniform1i(q.uCloth, 0);
        gl.uniform1i(q.uPoles, 1);
        gl.uniformMatrix4fv(q.uM, false, M);
        const c = GATE.cloth;
        gl.uniform4f(q.uBox, c.x / GATE.width, c.y, c.w / GATE.width, c.h);
        gl.uniform1f(q.uTime, time + turn * 3.1);
        // The racer brushes past: the cloth gets a slap of air just after the gate.
        const since = (feet[2] - at.z) / COURSE.spacing;
        gl.uniform1f(q.uGust, 0.7 + (since > 0 ? 2.2 * Math.exp(-since * 9) : 0));
        gl.uniform1f(q.uFog, haze(away));
        gl.uniform1f(q.uShade, shade ? 0.62 * (1 - haze(away)) : 0);
        gl.uniform1f(q.uSoft, shade ? 3 : 0);
        gl.uniform1f(q.uPull, shade ? 0 : Math.min(0.22, shutter / away));
        const [w, h] = [GATE.width * COURSE.gateHeight, COURSE.gateHeight];
        // Turned a little towards the racer coming at it.
        const turnIn = sideOf(turn) * 0.1;
        const across: V3 = [w * Math.cos(turnIn), 0, w * Math.sin(turnIn)];
        const foot = add([at.x, 0, at.z], across, -0.5);
        lay(q, foot, across, shade ? mul(SHADE, h) : [0, h, 0]);
      };

      const now = Math.floor(u);
      for (let k = now + AHEAD; k >= now - 1; k -= 1) gate(k, true);

      // The racer: a card that always faces the lens, stood on the ground line under the body.
      const metre = COURSE.racer / CUT.racer;
      const [w, h] = [CUT.w * metre, CUT.h * metre];
      const sunk = (CUT.h - CUT.ground) * metre + dipAt(u);
      const body: V3 = [bodyX(u), 0, feet[2]];
      const racer = (shade: boolean) => {
        if (!side) return;
        const axis = (side > 0 ? CUT.axis : CUT.w - CUT.axis) * metre;
        gl.useProgram(racerP.p);
        q = racerP.u;
        bind(0, video);
        gl.uniform1i(q.uVideo, 0);
        gl.uniformMatrix4fv(q.uM, false, M);
        gl.uniform1f(q.uSide, side);
        gl.uniform1f(q.uShade, shade ? 0.6 : 0);
        const tall = shade ? SHADE : up;
        lay(q, add(add(body, r, -axis), tall, -sunk), mul(r, w), mul(tall, h));
      };
      racer(true);

      const passed = (k: number) => gatePlace(k).z < feet[2];
      for (let k = now + AHEAD; k >= now - 1; k -= 1) if (!passed(k)) gate(k, false);
      racer(false);

      const bite = edge(u);
      if (side && bite > 0.02) {
        gl.useProgram(sprayP.p);
        q = sprayP.u;
        bind(0, tile);
        gl.uniform1i(q.uTile, 0);
        gl.uniformMatrix4fv(q.uM, false, M);
        gl.uniform4f(q.uRect, SPRAY.x, SPRAY.y, SPRAY.w, SPRAY.h);
        gl.uniform1f(q.uTime, time);
        gl.uniform1f(q.uPow, bite);
        gl.uniform1f(q.uSeed, 0.37);
        const out = mul(r, throwOf(u) * GRAIN);
        const low = add(add(feet, out, SPRAY.x), up, -(SPRAY.y + SPRAY.h) * GRAIN);
        lay(q, low, mul(out, SPRAY.w), mul(up, SPRAY.h * GRAIN));
      }
      for (let k = now; k >= now - 1; k -= 1) if (passed(k)) gate(k, false);
    },
    destroy() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
