/** The little of WebGL2 that the run needs: programs, meshes and textures. */

export type Uniforms = Record<string, WebGLUniformLocation | null>;
export interface Program {
  p: WebGLProgram;
  u: Uniforms;
}
export interface Mesh {
  vao: WebGLVertexArrayObject;
  count: number;
}
type GL = WebGL2RenderingContext;

export const breathe = (ms = 0) => new Promise<void>((ok) => setTimeout(ok, ms));

/** Waits for the GPU without blocking the page. */
export async function settled(gl: GL) {
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const until = performance.now() + 3000;
  do await breathe(8);
  while (mark && performance.now() < until && gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.UNSIGNALED);
  gl.deleteSync(mark);
}

/** Vertex attributes sit at the same place in every program, so any mesh fits any program. */
const PLACES = ['a', 'n', 't', 'i', 'j'];

/** Compiles every program at once, off the main thread where the browser can. Null when one does not link. */
export async function compile(gl: GL, sources: ReadonlyArray<readonly [string, string]>): Promise<Program[] | null> {
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const pending = sources.map(([vs, fs]) => {
    const p = gl.createProgram()!;
    for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    PLACES.forEach((name, i) => gl.bindAttribLocation(p, i, name));
    gl.linkProgram(p);
    return p;
  });
  gl.flush();
  if (parallel) {
    const until = performance.now() + 5000;
    while (performance.now() < until && !pending.every((p) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) {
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
      u[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
    }
    programs.push({ p, u });
    await breathe();
  }
  return programs;
}

interface MeshParts {
  /** Interleaved floats and how many of them each attribute takes, in the order a, n, t. */
  data: number[];
  sizes: number[];
  index: number[];
  /** One row per copy: attributes i and j. */
  copies?: { data: number[]; sizes: number[] };
}

export function mesh(gl: GL, { data, sizes, index, copies }: MeshParts): Mesh {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  const feed = (points: number[], parts: number[], first: number, step: number) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    const stride = parts.reduce((a, b) => a + b, 0) * 4;
    let at = 0;
    parts.forEach((size, i) => {
      gl.enableVertexAttribArray(first + i);
      gl.vertexAttribPointer(first + i, size, gl.FLOAT, false, stride, at);
      gl.vertexAttribDivisor(first + i, step);
      at += size * 4;
    });
  };
  feed(data, sizes, 0, 0);
  if (copies) feed(copies.data, copies.sizes, 3, 1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: index.length };
}

export function texture(gl: GL, min: number, wrap: number = gl.CLAMP_TO_EDGE) {
  const t = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, min === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}

/** A picture with every smaller size of itself. */
export function print(gl: GL, src: TexImageSource, { premultiply = false, wrap = gl.CLAMP_TO_EDGE as number, sharp = 8 } = {}) {
  const t = texture(gl, gl.LINEAR_MIPMAP_LINEAR, wrap);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  sharpen(gl, sharp);
  return t;
}

/** Keeps the bound texture crisp where it lies flat to the eye. */
export function sharpen(gl: GL, amount = 8) {
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, amount);
}

/** A texture to draw into. */
export function target(gl: GL, w: number, h: number, inner: number, format: number, type: number, wrap: number = gl.CLAMP_TO_EDGE) {
  const t = texture(gl, gl.LINEAR_MIPMAP_LINEAR, wrap);
  gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, null);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { t, fbo, w, h };
}
