import { SUPPORTERS } from '@/home/data/supporters';
import { lensFor, shotAt } from './camera';
import { clamp, CLIP_FRAMES, CLIP_LEAD, GATE_AT, paceAt, secondsAt, sideOf, TURN_LIFE, TURN_SECONDS, turnedAt } from './course';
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
/** Seconds of the run that one picture gathers light at full speed. Far less while it plays slowly, as from a fast camera. */
const SHUTTER = 0.6 / 60;
/** Seconds without a new picture before the still one takes over. */
const PATIENCE = 4;

/** Builds the run and draws its first frame. Null when the browser cannot. */
export async function openRun({ canvas, view, onGate, onFail }: RunOptions): Promise<RunStage | null> {
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const size_ = small ? '-s' : '';
  const FPS = CLIP_FRAMES / TURN_SECONDS;
  const opening = Math.floor(secondsAt((small ? OPEN_AT.phone : OPEN_AT.wide) + CLIP_LEAD) * FPS);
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
    const turn = Math.floor(shown / CLIP_FRAMES);
    const u = turn - CLIP_LEAD + turnedAt((shown - turn * CLIP_FRAMES + 0.5) / FPS);
    const lens = lensFor(aspect);
    const was = u - (SHUTTER * paceAt(u) ** 2) / TURN_LIFE;
    engine.render({ u, time: u * TURN_LIFE, shot: shotAt(u, lens, ground, aspect), was: shotAt(was, lens, ground, aspect), clothFor });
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

  ratio = Math.min(window.devicePixelRatio || 1, small ? 2 : 1.5);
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
