import { SUPPORTERS } from '@/home/data/supporters';
import { lensFor, shotAt } from './camera';
import { clamp, sideOf, TURN_SECONDS } from './course';
import { createRunEngine } from './engine';
import { loadImage, printSupporter } from './gateArt';
import { CLIP_LEAD } from './pose';
import { ground, unpackLift } from './world';

export interface RunStage {
  play(): void;
  pause(): void;
  destroy(): void;
}

interface RunOptions {
  canvas: HTMLCanvasElement;
  view: HTMLElement;
  /** Called when another gate becomes the next one, with its supporter's id. */
  onGate(id: string): void;
  /** Called when this device cannot carry the run after all. */
  onFail(): void;
}

/** Where in the first clip the run opens, in seconds: beside the gate. `run-still*.webp` show the same moment. */
const OPEN_AT = { wide: 1.7, phone: 1.5 };
const MEDIA = '/media/supporters/';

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
export async function openRun({ canvas, view, onGate, onFail }: RunOptions): Promise<RunStage | null> {
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const size_ = small ? '-s' : '';
  const opening = small ? OPEN_AT.phone : OPEN_AT.wide;
  const src = `${MEDIA}turn${size_}.mp4`;
  const family = getComputedStyle(view).getPropertyValue('--font-poster').trim() || 'sans-serif';
  const type = document.fonts?.load(`800 100px ${family}`).catch(() => []);
  const first = loadClip(src);
  first.catch(() => undefined);
  const names = [`alps${size_}`, `trees${size_}`, 'snow-groomed', 'snow-raced', 'skis'];
  const lifting = unpackLift(`${MEDIA}lift.bin`);
  const [far, trees, groom, race, skis] = await Promise.all(names.map((name) => loadImage(`${MEDIA}${name}.webp`)));
  if (!far || !trees || !groom || !race || !skis) return null;
  const engine = await createRunEngine(canvas, { far, trees, groom, race, skis, lift: await lifting });
  if (!engine) return null;

  const art = { width: small ? 640 : 1000, family };
  let clips: [HTMLVideoElement, HTMLVideoElement];
  const keys: string[][] = [];
  try {
    // The second clip comes out of the cache.
    clips = [await first, await loadClip(src)];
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
  let into = opening;
  let clock = 0;
  let live = 0;
  /** The moment of the clip that is on screen, in seconds: the skis belong to it. */
  let shownAt = -1;
  let fresh = -1;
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
    const at = (seconds: number) => turn - CLIP_LEAD + seconds / TURN_SECONDS;
    const u = at(into);
    engine.render({ u, frame: at(Math.max(0, shownAt)), time: clock, shot: shotAt(u, lensFor(aspect), ground, aspect), clothFor });
    // The gate that counts is the one still ahead of the camera.
    const next = Math.floor(u + 0.25);
    const { id } = SUPPORTERS[((next % N) + N) % N];
    if (id !== told) onGate((told = id));
  };

  // Where the browser says exactly which frame it is showing, believe it; elsewhere the clip's clock is close.
  clips.forEach((clip) => {
    const told_ = (_: number, { mediaTime }: { mediaTime: number }) => {
      if (gone) return;
      if (clip === clips[live]) fresh = mediaTime;
      clip.requestVideoFrameCallback(told_);
    };
    if ('requestVideoFrameCallback' in clip) clip.requestVideoFrameCallback(told_);
  });

  const show = () => {
    const clip = clips[live];
    const time = fresh >= 0 ? fresh : clip.currentTime;
    if (clip.readyState < 2 || time === shownAt) return;
    shownAt = time;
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

    // The clip leads and the hill follows it, smoothly enough that a late frame never shows.
    const clip = clips[live];
    const off = clip.currentTime - into;
    into += Math.abs(off) > 0.2 && clip.currentTime > 0.1 ? Math.max(0, off) : clamp(dt + off * 0.12, dt * 0.25, dt * 1.6);
    if (into >= TURN_SECONDS) {
      into -= TURN_SECONDS;
      turn += 1;
      live = 1 - live;
      shownAt = -1;
      fresh = -1;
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

  const api: RunStage = {
    play() {
      wanted = true;
      sync();
    },
    pause() {
      wanted = false;
      sync();
    },
    destroy() {
      if (gone) return;
      gone = true;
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
  await cue(clips[0], opening);
  show();
  draw();
  watch.observe(view);
  fit.observe(view);
  document.addEventListener('visibilitychange', sync);
  canvas.addEventListener('webglcontextlost', lost);
  return api;
}
