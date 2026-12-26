import { FLAT_FS, QUAD_VS, SCENE_FS, STAMP_FS, TILE_FS } from './shaders';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SceneLayout {
  /** World point at the centre of the canvas once the camera has settled. */
  cx: number;
  cy: number;
  /** CSS pixels per world unit. */
  u: number;
}

export interface CameraState extends SceneLayout {
  zoom: number;
  tilt: number;
  shift: number;
}

export interface SceneState {
  cam: CameraState;
  dusk: number;
  dawn: number;
  ink: number;
  /** 0 = footage, 1 = resting still. */
  settle: number;
  show: number;
  time: number;
  /** Where the sun comes up, in units from the middle of the frame. */
  sun: number;
  /** Snow thrown by the edges: where the boots are, and how much. */
  spray: readonly [number, number, number];
  /** Ground line the racer stands on. */
  foot: number;
  /** How visible the drawn tracks are. */
  tracks: number;
  wind: number;
  /** How much of the skyline is in: it is fetched late. */
  range: number;
  /** 1 = the light has gone and the page takes over. */
  out: number;
}

const STILL: Rect = { x: 250, y: 490, w: 940, h: 440 };
const GATE: Rect = { x: 942.67, y: 241.33, w: 403.33, h: 889.33 };
/** World rectangles the two clips were cut from: the run in, and the ski away. */
export const RUN: Rect = { x: 250, y: 400, w: 1600, h: 720 };
export const AWAY: Rect = { x: 290, y: 384, w: 900, h: 520 };
const TRAIL: Rect = { x: -200, y: -420, w: 2240, h: 1820 };

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program {
  p: WebGLProgram;
  u: Uniforms;
}

export interface SnowEngine {
  resize(width: number, height: number, dpr: number): void;
  setText(source: HTMLCanvasElement, rect: Rect): void;
  setVideo(video: HTMLVideoElement, rect: Rect): void;
  /** Uploads the current frame; true once this clip has put at least one on screen. */
  pushVideoFrame(): boolean;
  carve(ax: number, ay: number, bx: number, by: number, depth: number, width?: number): void;
  groove(ax: number, ay: number, bx: number, by: number): void;
  heal(dt: number): void;
  /** Fresh snow: every drawn track goes, the racer’s own groove stays. */
  clear(): void;
  /** The skyline, once it has arrived. */
  setRange(img: HTMLImageElement): Promise<void>;
  render(s: SceneState): void;
  destroy(): void;
}

/** Asks for the canvas context. Calling it again returns the same one. */
export function openSnow(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  return canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    // No GPU means no live hill: the finished frame underneath is the better experience.
    failIfMajorPerformanceCaveat: true,
  });
}

/** Hands the main thread back between the heavy steps of the set-up. */
const breathe = (ms = 0) => new Promise<void>((ok) => setTimeout(ok, ms));

/** Decodes off the main thread; older browsers fall back to the image element. */
async function decoded(img: HTMLImageElement, alpha: PremultiplyAlpha = 'premultiply'): Promise<TexImageSource> {
  try {
    return await createImageBitmap(img, { premultiplyAlpha: alpha });
  } catch {
    return img;
  }
}

export async function createSnowEngine(
  canvas: HTMLCanvasElement,
  images: { still: HTMLImageElement; gate: HTMLImageElement },
  small: boolean
): Promise<SnowEngine | null> {
  const gl = openSnow(canvas);
  if (!gl) return null;
  const halfFloat =
    gl.getExtension('EXT_color_buffer_float') ||
    gl.getExtension('EXT_color_buffer_half_float');
  if (!halfFloat) return null;

  // Every question to the driver blocks until it has caught up, so all of them are asked first.
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  /** Resolves once the GPU has finished what it was given, without blocking the page on it. */
  const caughtUp = async () => {
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const until = performance.now() + 3000;
    do await breathe(8);
    while (
      mark &&
      performance.now() < until &&
      gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.UNSIGNALED
    );
    gl.deleteSync(mark);
  };
  await caughtUp();

  const link = (fs: string) => {
    const p = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, QUAD_VS],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
    }
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    return p;
  };
  // Start every compile at once, then wait off the main thread where the browser can.
  const bitmaps = Promise.all([decoded(images.still), decoded(images.gate)]);
  const pending = [TILE_FS, STAMP_FS, FLAT_FS, SCENE_FS].map(link);
  await caughtUp();
  if (parallel) {
    const until = performance.now() + 4000;
    while (
      performance.now() < until &&
      !pending.every((p) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))
    ) {
      await new Promise((ok) => setTimeout(ok, 12));
    }
  }
  const programs: Program[] = [];
  for (const p of pending) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    const u: Uniforms = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i += 1) {
      const name = gl.getActiveUniform(p, i)!.name;
      u[name] = gl.getUniformLocation(p, name);
    }
    programs.push({ p, u });
    await breathe();
  }
  const [tileP, stampP, flatP, sceneP] = programs;

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const draw = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  const texture = (min: number, wrap: number) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  };
  const fbo = gl.createFramebuffer();
  const target = (t: WebGLTexture | null, w: number, h: number) => {
    // Never leave a texture bound for reading while it is being drawn into.
    if (t) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? fbo : null);
    if (t) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h);
  };

  // Bake the snow once.
  const TILE = 1024;
  const tile = texture(gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, TILE, TILE, 0, gl.RGBA, gl.HALF_FLOAT, null);
  target(tile, TILE, TILE);
  gl.useProgram(tileP.p);
  draw();
  gl.generateMipmap(gl.TEXTURE_2D);
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);

  await caughtUp();

  const tw = small ? 1120 : 2240;
  const thh = Math.round((tw * TRAIL.h) / TRAIL.w);
  const trail = texture(gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, tw, thh, 0, gl.RGBA, gl.HALF_FLOAT, null);
  target(trail, tw, thh);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  target(null, 1, 1);

  const upload = (t: WebGLTexture, src: TexImageSource, mip: boolean, premultiply = true) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  };
  const [stillBits, gateBits] = await bitmaps;
  await breathe();
  const still = texture(gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE);
  upload(still, stillBits, true);
  await breathe();
  const gate = texture(gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE);
  upload(gate, gateBits, true);
  [stillBits, gateBits].forEach((b) => 'close' in b && b.close());
  await breathe();
  const text = texture(gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.generateMipmap(gl.TEXTURE_2D);
  const video = texture(gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

  const far = texture(gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.generateMipmap(gl.TEXTURE_2D);

  await caughtUp();

  let videoEl: HTMLVideoElement | null = null;
  let videoRect = RUN;
  let fresh = true;
  let rolling = false;
  let counted = false;
  let stirred = true;
  let wasFlat = false;
  let textRect: Rect = { x: 0, y: 0, w: 1, h: 1 };
  let W = 1;
  let H = 1;
  let ratio = 1;

  const stamp = (
    ax: number, ay: number, bx: number, by: number,
    width: number, gap: number, depth: number, keep: boolean
  ) => {
    stirred = true;
    target(trail, tw, thh);
    gl.useProgram(stampP.p);
    gl.uniform4f(stampP.u.uR, TRAIL.x, TRAIL.y, TRAIL.w, TRAIL.h);
    gl.uniform4f(stampP.u.uS, ax, ay, bx, by);
    gl.uniform4f(stampP.u.uP, width, gap, depth, keep ? 1 : 0);
    const pad = gap + width * 4;
    const sx = ((Math.min(ax, bx) - pad - TRAIL.x) / TRAIL.w) * tw;
    const sy = ((Math.min(ay, by) - pad - TRAIL.y) / TRAIL.h) * thh;
    const sw = ((Math.abs(ax - bx) + pad * 2) / TRAIL.w) * tw;
    const sh = ((Math.abs(ay - by) + pad * 2) / TRAIL.h) * thh;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.floor(sx), Math.floor(sy), Math.ceil(sw) + 1, Math.ceil(sh) + 1);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    draw();
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
  };

  const rect4 = (l: WebGLUniformLocation | null, r: Rect) => gl.uniform4f(l, r.x, r.y, r.w, r.h);

  return {
    resize(width, height, dpr) {
      ratio = dpr;
      W = Math.max(1, Math.round(width * dpr));
      H = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
    },
    setText(source, rect) {
      upload(text, source, true);
      textRect = rect;
    },
    setVideo(v, rect) {
      videoEl = v;
      videoRect = rect;
      rolling = false;
      fresh = !counted;
      // Upload each frame of the clip once, not once per screen refresh.
      if ('requestVideoFrameCallback' in v) {
        const next = () => {
          if (videoEl !== v) return;
          counted = true;
          fresh = true;
          if (!v.ended) v.requestVideoFrameCallback(next);
        };
        v.requestVideoFrameCallback(next);
      }
    },
    pushVideoFrame() {
      if (!videoEl || !fresh || videoEl.readyState < 2) return rolling;
      fresh = !counted;
      gl.bindTexture(gl.TEXTURE_2D, video);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, videoEl);
      rolling = true;
      return true;
    },
    carve(ax, ay, bx, by, depth, width = 4.4) {
      stamp(ax, ay, bx, by, width, 10, depth, false);
    },
    groove(ax, ay, bx, by) {
      stamp(ax, ay, bx, by, 5, 0, 1, true);
    },
    heal(dt) {
      stirred = true;
      target(trail, tw, thh);
      gl.useProgram(flatP.p);
      gl.uniform4f(flatP.u.uK, 0, 0, 0, Math.pow(0.5, dt / 6));
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ZERO, gl.SRC_ALPHA, gl.ZERO, gl.ONE);
      draw();
      gl.disable(gl.BLEND);
    },
    clear() {
      target(trail, tw, thh);
      gl.colorMask(true, true, true, false);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.colorMask(true, true, true, true);
      stirred = true;
    },
    async setRange(img) {
      const bits = await decoded(img, 'none');
      gl.activeTexture(gl.TEXTURE0);
      upload(far, bits, true, false);
      if ('close' in bits) bits.close();
    },
    render(s) {
      // Seen along the ground the tracks need smaller copies, or they break into dots.
      const flat = s.cam.tilt > 0.15;
      if (flat && stirred) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, trail);
        gl.generateMipmap(gl.TEXTURE_2D);
        stirred = false;
      }
      if (flat !== wasFlat) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, trail);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, flat ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, flat ? 8 : 1);
        wasFlat = flat;
      }
      target(null, W, H);
      gl.useProgram(sceneP.p);
      const u = sceneP.u;
      const c = s.cam;
      gl.uniform2f(u.uRes, W, H);
      gl.uniform2f(u.uC, c.cx, c.cy);
      gl.uniform1f(u.uU, c.u * c.zoom * ratio);
      gl.uniform1f(u.uZoom, c.zoom);
      gl.uniform1f(u.uTh, c.tilt);
      gl.uniform1f(u.uF, 1000);
      gl.uniform1f(u.uShift, c.shift);
      gl.uniform1f(u.uTime, s.time);
      gl.uniform1f(u.uDusk, s.dusk);
      gl.uniform1f(u.uDawn, s.dawn);
      gl.uniform1f(u.uInk, s.ink);
      gl.uniform1f(u.uSun, s.sun);
      gl.uniform1f(u.uWind, s.wind);
      gl.uniform1f(u.uTrk, s.tracks);
      gl.uniform1f(u.uFoot, s.foot);
      gl.uniform1f(u.uOut, s.out);
      gl.uniform1f(u.uVid, s.settle);
      gl.uniform1f(u.uShow, s.show);
      rect4(u.uTrR, TRAIL);
      rect4(u.uTxR, textRect);
      rect4(u.uStR, STILL);
      rect4(u.uGaR, GATE);
      rect4(u.uViR, videoRect);
      [tile, trail, text, still, gate, video, far].forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
      });
      gl.uniform1i(u.uTile, 0);
      gl.uniform1i(u.uTrail, 1);
      gl.uniform1i(u.uText, 2);
      gl.uniform3f(u.uSpray, s.spray[0], s.spray[1], s.spray[2]);
      gl.uniform1i(u.uStill, 3);
      gl.uniform1i(u.uGate, 4);
      gl.uniform1i(u.uVideo, 5);
      gl.uniform1i(u.uFar, 6);
      gl.uniform1f(u.uFarOn, s.range);
      draw();
      gl.activeTexture(gl.TEXTURE0);
    },
    destroy() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
