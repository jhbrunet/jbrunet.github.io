import { CLIP_FRAMES, TURN_SECONDS } from './course';

/**
 * The film, one picture at a time. Everything else in the run is drawn for the picture that is really on screen,
 * so the racer and the hill can never part. That rules out letting a video play by its own clock: it shows a frame
 * twice or skips one when it pleases, and at 64 km/h each of those is 30 cm of snow.
 *
 * Pictures are counted through the whole run: turn * CLIP_FRAMES + the frame of the clip.
 */
export interface Reel {
  /** Gets ready to go on from this picture. Resolves once it is there. */
  cue(n: number): Promise<void>;
  /**
   * Hands over the picture `want`, or, where a plain video leads, the one it has come to. Null: nothing new yet.
   * It stays good until the next call.
   */
  take(want: number): { n: number; picture: TexImageSource } | null;
  play(): void;
  pause(): void;
  destroy(): void;
}

const FPS = CLIP_FRAMES / TURN_SECONDS;

interface Track {
  codec: string;
  width: number;
  height: number;
  description: Uint8Array<ArrayBuffer>;
  /** In the order they are decoded: the bytes, the place they are shown at, and whether one can start there. */
  samples: { data: Uint8Array<ArrayBuffer>; shown: number; key: boolean }[];
}

/** Reads the one track of our own MP4s: H.264, one frame to a sample, every frame equally long. */
function unpack(file: ArrayBuffer): Track {
  const view = new DataView(file);
  const find = (path: string, from = 0, to = file.byteLength): [number, number] => {
    const [name, ...rest] = path.split('/');
    for (let i = from; i + 8 <= to; ) {
      const size = view.getUint32(i);
      const kind = String.fromCharCode(...new Uint8Array(file, i + 4, 4));
      if (kind === name) return rest.length ? find(rest.join('/'), i + 8, i + size) : [i + 8, i + size];
      if (size < 8) break;
      i += size;
    }
    throw new Error(`mp4: ${name}`);
  };
  const [from, to] = find('moov/trak/mdia/minf/stbl');
  const table = (name: string) => find(name, from, to)[0] + 4;
  const words = (at: number, count: number, step = 1) => Array.from({ length: count }, (_, i) => view.getUint32(at + i * 4 * step));

  const entry = table('stsd') + 4;
  const [conf, end] = find('avcC', entry + 86, entry + view.getUint32(entry));
  const description = new Uint8Array(file.slice(conf, end));
  const codec = `avc1.${[...description.subarray(1, 4)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;

  const sizes = table('stsz');
  const count = view.getUint32(sizes + 4);
  const size = words(sizes + 8, count);
  const chunks = table('stco');
  const start = words(chunks + 4, view.getUint32(chunks));
  const runs = table('stsc');
  const first = words(runs + 4, view.getUint32(runs), 3);
  const each = words(runs + 8, view.getUint32(runs), 3);
  const keys = table('stss');
  const key = new Set(words(keys + 4, view.getUint32(keys)));
  const long = view.getUint32(table('stts') + 8);
  // How much later than decoded each one is shown. Counted from the first, which shows at once.
  const late: number[] = [];
  const shifts = table('ctts');
  for (let i = 0; i < view.getUint32(shifts); i += 1) {
    const [many, by] = words(shifts + 4 + i * 8, 2);
    for (let k = 0; k < many; k += 1) late.push(by);
  }

  const samples: Track['samples'] = [];
  start.forEach((offset, c) => {
    let run = first.length - 1;
    while (first[run] > c + 1) run -= 1;
    for (let k = 0, at = offset; k < each[run]; k += 1) {
      const i = samples.length;
      samples.push({ data: new Uint8Array(file, at, size[i]), shown: i + Math.round((late[i] - late[0]) / long), key: key.has(i + 1) });
      at += size[i];
    }
  });
  if (samples.length !== CLIP_FRAMES) throw new Error('mp4: length');
  return { codec, description, samples, width: view.getUint16(entry + 32), height: view.getUint16(entry + 34) };
}

/**
 * How many samples are on their way at any time. Few, since every open picture takes one of the decoder's own. But
 * some phones hand over nothing until they hold many more, so where no picture comes the number grows, up to `most`.
 */
const IN_HAND = { first: 9, more: 4, most: 45 };
/** Milliseconds: a decoder with no picture for this long is given up for a plain video, and a video that never loads. */
const LATE = { decoder: 2500, stalled: 1200, video: 8000 };

/** Some browsers decode, but do not take a decoded picture as a texture. */
function takesPictures() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const dot = document.createElement('canvas');
  dot.width = dot.height = 2;
  if (!gl || !dot.getContext('2d')) return false;
  const picture = new VideoFrame(dot, { timestamp: 0 });
  try {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    return gl.getError() === gl.NO_ERROR;
  } catch {
    return false;
  } finally {
    picture.close();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** Decodes the clip picture by picture, over and over. Null where the browser cannot. */
async function decoded(src: string): Promise<Reel | null> {
  if (!('VideoDecoder' in window) || !takesPictures()) return null;
  const { samples, width, height, ...track } = unpack(await (await fetch(src)).arrayBuffer());
  const config: VideoDecoderConfig = { ...track, codedWidth: width, codedHeight: height };
  if (!(await VideoDecoder.isConfigSupported(config)).supported) return null;

  let decoder: VideoDecoder | null = null;
  let ready: VideoFrame[] = [];
  let current: VideoFrame | null = null;
  /** The next sample to hand in, counted through the run like the pictures. */
  let next = 0;
  let wanted = 0;
  let hand = IN_HAND.first;
  let missed = 0;
  let gone = false;
  let told: (() => void) | null = null;
  const numberOf = (frame: VideoFrame) => Math.round((frame.timestamp / 1e6) * FPS);

  const feed = () => {
    if (gone || decoder?.state !== 'configured') return;
    while (next - wanted < hand) {
      const { data, shown, key } = samples[next % CLIP_FRAMES];
      const n = next - (next % CLIP_FRAMES) + shown;
      decoder.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: Math.round((n / FPS) * 1e6), data }));
      next += 1;
    }
  };
  const feedMore = () => {
    hand = Math.min(IN_HAND.most, hand + IN_HAND.more);
    feed();
  };
  const drop = () => {
    ready.forEach((frame) => frame.close());
    ready = [];
  };
  /** From the last picture that stands by itself. Also after the browser took the decoder away, as it may in a hidden tab. */
  const start = (n: number) => {
    drop();
    if (decoder && decoder.state !== 'closed') decoder.close();
    let from = n % CLIP_FRAMES;
    while (!samples[from].key) from -= 1;
    next = n - (n % CLIP_FRAMES) + from;
    wanted = n;
    const mine: VideoDecoder = new VideoDecoder({
      output: (frame) => {
        if (gone || decoder !== mine || numberOf(frame) < wanted) frame.close();
        else {
          ready.push(frame);
          told?.();
        }
      },
      error: () => undefined,
    });
    decoder = mine;
    mine.configure(config);
    feed();
  };

  return {
    cue: (n) =>
      new Promise((ok, no) => {
        const more = setInterval(feedMore, 120);
        const late = setTimeout(() => {
          clearInterval(more);
          no(new Error('clip'));
        }, LATE.decoder);
        told = () => {
          told = null;
          clearInterval(more);
          clearTimeout(late);
          ok();
        };
        start(n);
      }),
    take(want) {
      if (decoder?.state !== 'configured' || want < wanted) start(want);
      wanted = want;
      while (ready.length && numberOf(ready[0]) < want) ready.shift()?.close();
      feed();
      if (!ready.length || numberOf(ready[0]) !== want) {
        missed += 1;
        if (missed % 8 === 0) feedMore();
        return null;
      }
      missed = 0;
      current?.close();
      current = ready.shift() ?? null;
      return current && { n: want, picture: current };
    },
    play: () => undefined,
    pause: () => undefined,
    destroy() {
      gone = true;
      drop();
      current?.close();
      if (decoder && decoder.state !== 'closed') decoder.close();
    },
  };
}

/** The same out of two video elements that take turns. They keep their own time, so here the hill follows them. */
async function played(src: string, onBlocked: () => void): Promise<Reel> {
  const load = () =>
    new Promise<HTMLVideoElement>((ok, no) => {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.disablePictureInPicture = true;
      // Some phones load nothing before the first play.
      const nudge = setTimeout(() => void v.play().then(() => v.pause(), () => undefined), 700);
      const late = setTimeout(() => no(new Error('clip')), LATE.video);
      v.onloadeddata = () => {
        clearTimeout(nudge);
        clearTimeout(late);
        ok(v);
      };
      v.onerror = () => no(new Error('clip'));
      v.src = src;
      v.load();
    });
  // The second one comes out of the cache.
  const clips = [await load()];
  clips.push(await load());
  let turn = 0;
  let live = 0;
  let last = -1;
  let gone = false;
  /** Where the browser says exactly which frame it shows, believe it; elsewhere the clip's clock is close. */
  let shown = -1;
  clips.forEach((clip) => {
    const tell = (_: number, { mediaTime }: { mediaTime: number }) => {
      if (gone) return;
      if (clip === clips[live]) shown = mediaTime;
      clip.requestVideoFrameCallback(tell);
    };
    if ('requestVideoFrameCallback' in clip) clip.requestVideoFrameCallback(tell);
  });
  const roll = () => {
    // Interrupted by our own pause is fine. Anything else (battery saver) means no moving picture.
    clips[live].play().catch((error: DOMException) => {
      if (error.name === 'NotAllowedError') onBlocked();
    });
  };
  return {
    cue(n) {
      turn = Math.floor(n / CLIP_FRAMES);
      const clip = clips[live];
      return new Promise((ok) => {
        clip.onseeked = () => {
          clip.onseeked = null;
          shown = clip.currentTime;
          ok();
        };
        clip.currentTime = (n % CLIP_FRAMES + 0.5) / FPS;
      });
    },
    take() {
      const old = clips[live];
      if (old.ended) {
        turn += 1;
        live = 1 - live;
        shown = -1;
        roll();
        old.currentTime = 0;
      }
      const clip = clips[live];
      const frame = Math.min(CLIP_FRAMES - 1, Math.floor((shown >= 0 ? shown : clip.currentTime) * FPS + 0.1));
      const n = turn * CLIP_FRAMES + frame;
      if (clip.readyState < 2 || n === last) return null;
      last = n;
      return { n, picture: clip };
    },
    play: roll,
    pause: () => clips.forEach((clip) => clip.pause()),
    destroy() {
      gone = true;
      for (const clip of clips) {
        clip.pause();
        clip.removeAttribute('src');
        clip.load();
      }
    },
  };
}

/** Picture by picture where that works. Where it does not, or stops working, a plain video goes on from the same place. */
export async function openReel(src: string, onBlocked: () => void): Promise<Reel> {
  let reel: Reel | null = await decoded(src).catch(() => null);
  let plain = !reel;
  reel ??= await played(src, onBlocked);
  let playing = false;
  let gone = false;
  /** When the last new picture came. */
  let came = 0;
  const swap = async (n: number) => {
    plain = true;
    reel?.destroy();
    reel = null;
    const video = await played(src, onBlocked);
    await video.cue(n);
    if (gone) {
      video.destroy();
      return;
    }
    reel = video;
    if (playing) video.play();
  };
  return {
    async cue(n) {
      try {
        await reel?.cue(n);
      } catch (error) {
        if (plain) throw error;
        await swap(n);
      }
    },
    take(want) {
      const got = reel?.take(want) ?? null;
      const now = performance.now();
      if (got) came = now;
      // (if the video fails too, the run waits in vain and goes back to its still)
      else if (!plain && playing && now - came > LATE.stalled) swap(want).catch(() => undefined);
      return got;
    },
    play() {
      playing = true;
      came = performance.now();
      reel?.play();
    },
    pause() {
      playing = false;
      reel?.pause();
    },
    destroy() {
      gone = true;
      reel?.destroy();
    },
  };
}
