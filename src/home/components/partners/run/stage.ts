import { SUPPORTERS } from '@/home/data/supporters';
import { lensFor, shotAt } from './camera';
import { clamp, CLIP_FRAMES, CLIP_LEAD, GATE_AT, placeAt, secondsAt, sideOf, TURN_LIFE, TURN_SECONDS } from './course';
import { createRunEngine } from './engine';
import { loadImage, printSupporter } from './gateArt';
import { openReel, type Reel } from './reel';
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

/** Where in the first turn the run opens: just above the gate. `run-still*.webp` show the same moment. */
const OPEN_AT = { wide: 0.56, phone: 0.56 };
const MEDIA = '/media/supporters/';
/** The part of the time between two pictures that the shutter is open, at full speed. Far less while the run plays slowly. */
const SHUTTER = 0.6;
/** When a clip starts, on the run's own clock: a little before its turn does. */
const START = secondsAt(-CLIP_LEAD);
const FPS = CLIP_FRAMES / TURN_SECONDS;
/** Seconds that cloth and lift live by, per turn. */
const LIVING = 2.4;
/** Seconds without a new picture before the still one takes over. */
const PATIENCE = 4;
/** Seconds a frame takes when the still picture is better than the run. */
const CRAWL = 0.05;

/** Where the racer is in a given picture of the clip, counted from the start of the run. */
const placeOf = (picture: number) => {
  const turn = Math.floor(picture / CLIP_FRAMES);
  return turn + placeAt(START + (picture - turn * CLIP_FRAMES) / FPS);
};

/** Builds the run and draws its first frame. Null when the browser cannot. */
export async function openRun({ canvas, view, onGate, onFail }: RunOptions): Promise<RunStage | null> {
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const size_ = small ? '-s' : '';
  const opening = Math.round((secondsAt(small ? OPEN_AT.phone : OPEN_AT.wide) - START) * FPS);
  const src = `${MEDIA}turn${size_}.mp4`;
  const family = getComputedStyle(view).getPropertyValue('--font-poster').trim() || 'sans-serif';
  const type = document.fonts?.load(`800 100px ${family}`).catch(() => []);
  const loading = openReel(src, () => fail());
  loading.catch(() => undefined);
  const names = [`alps${size_}`, `trees${size_}`, 'snow-groomed', 'snow-raced'];
  const lifting = unpackLift(`${MEDIA}lift.bin`);
  const [far, trees, groom, race] = await Promise.all(names.map((name) => loadImage(`${MEDIA}${name}.webp`)));
  if (!far || !trees || !groom || !race) return null;
  const engine = await createRunEngine(canvas, { far, trees, groom, race, lift: await lifting });
  if (!engine) return null;

  const art = { width: small ? 640 : 1000, family };
  let reel: Reel;
  const keys: string[][] = [];
  try {
    reel = await loading;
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

  /** Pixels of the run to one of the page: at best, and at least. */
  const sharp = Math.min(window.devicePixelRatio || 1, small ? 2 : 1.5);
  const least = Math.min(sharp, small ? 1 : 0.6);

  let gone = false;
  let wanted = false;
  let seen = false;
  let raf = 0;
  let last = 0;
  /** The film's picture that is on screen, counted from the start of the run. Everything is drawn for this one. */
  let shown = opening;
  /** How far the clock is ahead of that picture, in pictures. */
  let due = 0;
  let waited = 0;
  let told = '';
  let aspect = 1.6;
  let ratio = 1;
  let slow = 0;
  let frames = 0;
  /** Seconds a frame may take before something is done about it. */
  let limit = 0.026;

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
    // One clock for everything, and the film's picture is that clock: the hill, the snow in the air and the cloth.
    const u = placeOf(shown);
    const gone = u - placeOf(shown - 1);
    const from = (at: number) => shotAt(at, lensFor(aspect), ground, aspect);
    // (the second time is how fast the run plays, 1 being life)
    const was = u - SHUTTER * gone * (gone * TURN_LIFE * FPS);
    engine.render({ u, time: u * LIVING, shot: from(u), was: from(was), clothFor });
    // The gate that counts is the one still ahead of the camera.
    const next = Math.floor(u + 0.74 - GATE_AT);
    const { id } = SUPPORTERS[((next % N) + N) % N];
    if (id !== told) onGate((told = id));
  };

  /** Puts the wanted picture up, if it is there. The hill waits for it: both move, or neither does. */
  const show = (want: number) => {
    const got = reel.take(want);
    if (!got) return false;
    shown = got.n;
    engine.setFrame(got.picture, sideOf(Math.floor(shown / CLIP_FRAMES)));
    return true;
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const real = (now - last) / 1000;
    last = now;

    // One picture to a refresh at 60 a second, every other refresh at 120. The clock is pulled gently towards the
    // screen's own beat, so that a refresh a little early or late never costs or doubles a picture.
    due = due * 0.95 + clamp(real, 0, 0.1) * FPS;
    const steps = Math.floor(due + 0.5);
    waited += clamp(real, 0, 0.1);
    if (steps > 0) {
      due -= steps;
      if (show(shown + steps)) {
        waited = 0;
        draw();
      } else if (waited > PATIENCE) return fail();
    }

    // Too heavy for this screen: fewer pixels first. If they do not help, the screen itself is slow, as a phone saving
    // its battery is at 30 a second: then all the pixels come back. Only a run that crawls gives way to the still.
    frames += 1;
    if (frames > 20) slow += Math.min(real, 0.25) / 40;
    if (frames === 60) {
      if (slow > limit) {
        if (ratio > least) ratio = Math.max(least, ratio * 0.7);
        else if (slow > CRAWL) return fail();
        else {
          ratio = sharp;
          limit = CRAWL;
        }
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
      due = 0;
      waited = 0;
      reel.play();
      raf = requestAnimationFrame(tick);
    } else if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      reel.pause();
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
      reel.destroy();
      engine.destroy();
    },
  };

  ratio = sharp;
  size();
  try {
    await reel.cue(opening);
  } catch {
    api.destroy();
    return null;
  }
  show(opening);
  draw();
  watch.observe(view);
  fit.observe(view);
  document.addEventListener('visibilitychange', sync);
  canvas.addEventListener('webglcontextlost', lost);
  return api;
}
