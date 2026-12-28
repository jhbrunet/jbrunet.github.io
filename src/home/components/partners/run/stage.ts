import { SUPPORTERS } from '@/home/data/supporters';
import { clamp, COURSE, lensFor, shotAt, sideOf, travelAt, TURN_SECONDS } from './course';
import { createRunEngine } from './engine';
import { loadImage, printBlank, printSupporter } from './gateArt';

/** The blank gate's id, after every supporter in the loop. */
export const FREE = 'free';

export interface RunStage {
  play(): void;
  pause(): void;
  /** What the free gate reads. */
  setFree(text: string): void;
  destroy(): void;
}

interface RunOptions {
  canvas: HTMLCanvasElement;
  view: HTMLElement;
  /** What the free gate reads to begin with. */
  free: string;
  /** Called when another gate becomes the next one, with its supporter's id or FREE. */
  onGate(id: string): void;
  /** Called when this device cannot carry the run after all. */
  onFail(): void;
}

/** Shutter time for the blur on whatever is close. */
const SHUTTER = 1 / 90;
/** Where in the first turn the run opens: upright, the gate ahead. */
const OPEN_AT = 0.42;

function loadClip(src: string): Promise<HTMLVideoElement> {
  return new Promise((ok, no) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.disablePictureInPicture = true;
    v.onloadeddata = () => ok(v);
    v.onerror = () => no(new Error('clip'));
    v.src = src;
    v.load();
  });
}

/** Resolves once the clip shows its frame at this time. */
function cue(v: HTMLVideoElement, seconds: number): Promise<void> {
  return new Promise((ok) => {
    v.onseeked = () => {
      v.onseeked = null;
      ok();
    };
    v.currentTime = seconds;
  });
}

/** Builds the run and draws its first frame. Null when the browser cannot. */
export async function openRun({ canvas, view, free, onGate, onFail }: RunOptions): Promise<RunStage | null> {
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const engine = await createRunEngine(canvas);
  if (!engine) return null;

  const family = getComputedStyle(view).getPropertyValue('--font-poster').trim() || 'sans-serif';
  const src = small ? '/media/supporters/turn-s.mp4' : '/media/supporters/turn.mp4';
  const art = { width: small ? 640 : 900, family };
  let clips: [HTMLVideoElement, HTMLVideoElement];
  const keys: string[][] = [];
  try {
    const type = document.fonts?.load(`800 100px ${family}`).catch(() => []);
    // The second clip comes out of the cache.
    const first = await loadClip(src);
    clips = [first, await loadClip(src)];
    await type;
    for (const who of SUPPORTERS) {
      const { cloths } = await printSupporter(who, art);
      keys.push(cloths.map((cloth, lap) => {
        const key = `${who.id}/${lap}`;
        engine.setCloth(key, cloth);
        return key;
      }));
      await engine.settled();
    }
    engine.setCloth(FREE, await printBlank(free, art));
    keys.push([FREE]);
  } catch {
    engine.destroy();
    return null;
  }

  const N = keys.length;
  const clothFor = (turn: number) => {
    const faces = keys[((turn % N) + N) % N];
    return faces[Math.max(0, Math.floor(turn / N)) % faces.length];
  };

  let gone = false;
  let wanted = false;
  let seen = false;
  let raf = 0;
  let last = 0;
  let turn = 0;
  /** Seconds into this turn's clip. */
  let into = OPEN_AT;
  let clock = 0;
  let live = 0;
  let shownAt = -1;
  let range = 0;
  let rangeIn = false;
  let told = '';
  let aspect = 1.6;
  let ratio = 1;
  let slow = 0;
  let frames = 0;

  const fail = () => {
    if (gone) return;
    api.destroy();
    onFail();
  };

  const size = () => {
    const { width, height } = view.getBoundingClientRect();
    if (!width || !height) return;
    aspect = width / height;
    engine.resize(width, height, ratio);
  };

  const draw = () => {
    const travel = travelAt(into);
    const u = turn + travel;
    const h = 0.01;
    const pace = (travelAt(Math.min(TURN_SECONDS, into + h)) - travelAt(Math.max(0, into - h))) / (Math.min(TURN_SECONDS, into + h) - Math.max(0, into - h));
    engine.render({
      u,
      time: clock,
      shot: shotAt(u, lensFor(aspect)),
      shutter: pace * COURSE.spacing * SHUTTER,
      range,
      clothFor,
    });
    // The gate that counts is the one still ahead of the camera.
    const next = Math.floor(u - 0.16);
    const id = ((next % N) + N) % N;
    const name = SUPPORTERS[id]?.id ?? FREE;
    if (next >= 0 && name !== told) onGate((told = name));
  };

  const show = () => {
    const clip = clips[live];
    if (clip.readyState < 2 || clip.currentTime === shownAt) return;
    shownAt = clip.currentTime;
    engine.setFrame(clip, sideOf(turn));
  };

  const roll = () => {
    clips[live].play().catch((error: DOMException) => {
      // Interrupted by our own pause is fine. Anything else (battery saver) means no moving picture.
      if (wanted && seen && error.name === 'NotAllowedError') fail();
    });
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const real = (now - last) / 1000;
    last = now;
    const dt = clamp(real, 0, 0.25);
    clock += dt;
    if (rangeIn) range = Math.min(1, range + dt * 1.5);

    // The clip leads and the hill follows it, smoothly enough that a late frame never shows.
    const clip = clips[live];
    const off = clip.currentTime - into;
    into += Math.abs(off) > 0.2 && clip.currentTime > 0.1 ? Math.max(0, off) : clamp(dt + off * 0.12, dt * 0.25, dt * 1.6);
    if (into >= TURN_SECONDS) {
      into -= TURN_SECONDS;
      turn += 1;
      live = 1 - live;
      shownAt = -1;
      roll();
      clip.pause();
      clip.currentTime = 0;
    }
    show();
    draw();

    // Too heavy for this screen: fewer pixels first, then the still picture.
    frames += 1;
    if (frames > 20 && real < 0.25) slow = slow * 0.96 + real * 0.04;
    if (frames > 90 && slow > 0.026) {
      if (ratio <= 0.6) fail();
      else {
        ratio = Math.max(0.6, ratio * 0.78);
        size();
      }
      frames = 0;
      slow = 0;
    }
  };

  const sync = () => {
    const on = wanted && seen && !document.hidden && !gone;
    if (on && !raf) {
      last = performance.now();
      frames = 0;
      slow = 0;
      roll();
      raf = requestAnimationFrame(tick);
    } else if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      clips.forEach((clip) => clip.pause());
    }
  };

  const watch = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    sync();
  }, { threshold: 0.12 });
  const fit = new ResizeObserver(() => {
    size();
    if (!raf) draw();
  });
  const lost = (event: Event) => {
    event.preventDefault();
    fail();
  };

  let typing: ReturnType<typeof setTimeout> | undefined;
  const api: RunStage = {
    play() {
      wanted = true;
      sync();
    },
    pause() {
      wanted = false;
      sync();
    },
    setFree(text) {
      clearTimeout(typing);
      typing = setTimeout(() => {
        void printBlank(text, art).then((cloth) => {
          if (gone) return;
          engine.setCloth(FREE, cloth);
          if (!raf) draw();
        });
      }, 250);
    },
    destroy() {
      if (gone) return;
      gone = true;
      clearTimeout(typing);
      cancelAnimationFrame(raf);
      raf = 0;
      watch.disconnect();
      fit.disconnect();
      document.removeEventListener('visibilitychange', sync);
      canvas.removeEventListener('webglcontextlost', lost);
      for (const clip of clips) {
        clip.pause();
        clip.removeAttribute('src');
        clip.load();
      }
      engine.destroy();
    },
  };

  ratio = Math.min(window.devicePixelRatio || 1, small ? 2 : 1.5);
  size();
  await cue(clips[0], OPEN_AT);
  show();
  draw();
  watch.observe(view);
  fit.observe(view);
  document.addEventListener('visibilitychange', sync);
  canvas.addEventListener('webglcontextlost', lost);
  void loadImage('/media/hero/run-range.webp').then(async (img) => {
    if (!img || gone) return;
    await engine.setRange(img);
    rangeIn = true;
    if (!raf && !gone) {
      range = 1;
      draw();
    }
  });
  return api;
}
