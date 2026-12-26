import { AWAY, createSnowEngine, openSnow, RUN, type SnowEngine } from './engine';
import { createSeason } from './season';

const SEEN_KEY = 'jb_run_seen';
const YP = 862;
const FOCAL = 1000;
const MARK_ZOOM = 5.2;
/** The clip was shot slow; this brings the turn back up to racing pace. */
const PACE = 1.2;
/** The return at sunrise is quicker: by then you know the turn. */
const COMEBACK = 1.5;
/** The clip of the racer skiing away, at the pace it reads as real. */
const AWAY_PACE = 0.92;
/** Seconds into the intro at which the header starts to arrive; the mark docks into it at ~1.25. */
const ARRIVE_AT = 0.8;
/** The racer clears the gate at the reader's pace: from here (the racer sets off)... */
const LEAD_FROM = -0.46;
/** ...to here (the sentence has landed), in screen heights the first line has been held. */
const LEAD_TO = 0.16;
/** The squad skis under the headline: the first leaves as it appears, the last is down as the timing sheet is in. */
const CALL_TO = 0.42;
/** Lights out: starts as the face comes over the bottom edge, done once it holds the screen. */
const OUT_FROM = 1.5;
const OUT_TO = 0.94;
/** How far down its frame the portrait really begins: the top of it is masked away. */
const FACE_TOP = 0.15;
/** The night camera on portrait screens is solved from the screen. Where the gate stands... */
const TALL_BASE = 0.92;
/** ...how far it may zoom, and where it looks, so the racer's pole and the gate's outer foot both fit across... */
const TALL_ZOOM = 0.885;
const TALL_ASIDE = 88;
/** ...how far under the text the horizon sits, in world units (the range rises ~250 above it)... */
const TALL_SKY = 330;
/** ...clear air under the text, as a share of the screen height, and where the gate's feet and top are. */
const TALL_AIR = 0.03;
const GATE_FOOT = 1128;
const GATE_TOP = 250;
const TILT = 1.33;

// Where the skis touch the snow, by playback time of the clip (seconds, x, y).
const SKI_PATH: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1421, 1062], [0.13, 1263, 1046], [0.23, 1144, 1026], [0.33, 1060, 1006],
  [0.5, 915, 968], [0.76, 790, 938], [1.25, 625, 902], [1.7, 540, 880], [2.2, 470, 866],
];

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Works in either direction: smooth(1, 0, x) falls as x rises. */
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** One signature ease for every camera move: hard start, long glide. */
const glide = (x: number) => {
  const t = clamp(x);
  return t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2;
};

/** Where each ski ends up as the stance opens at the apex, relative to the path above. */
const STANCE: ReadonlyArray<readonly [number, number]> = [[-74, -9], [86, 13]];

function skiAt(t: number): [number, number] {
  for (let i = 1; i < SKI_PATH.length; i += 1) {
    const b = SKI_PATH[i];
    if (t <= b[0]) {
      const a = SKI_PATH[i - 1];
      const k = (t - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
  }
  const e = SKI_PATH[SKI_PATH.length - 1];
  return [e[1], e[2]];
}

function pressSkis(engine: SnowEngine, from: number, to: number) {
  const a = skiAt(from);
  const b = skiAt(to);
  const wide = (t: number) => {
    const k = clamp((t - 0.5) / 1.7);
    return k * k;
  };
  STANCE.forEach(([dx, dy], i) => {
    const side = i ? 14 : -14;
    const at = (p: [number, number], t: number): [number, number] => {
      const k = wide(t);
      return [p[0] + dx * k, p[1] + side * (1 - k) + dy * k];
    };
    const [ax, ay] = at(a, from);
    const [bx, by] = at(b, to);
    engine.groove(ax, ay, bx, by);
  });
}

/** The idle line: one wide turn down through the name, right to left like every turn here. */
function hintAt(t: number, cx: number, cy: number, tall: boolean): [number, number] {
  const k = smooth(0, 1, t);
  const half = tall ? 520 : 1020;
  const top = tall ? cy - 520 : 210;
  const drop = tall ? 330 : 270;
  return [cx + half - 2 * half * k, top + drop * k + Math.sin(k * 7.4 + 0.5) * (tall ? 46 : 74)];
}

function loaded(img: HTMLImageElement): Promise<void> {
  if (img.complete && img.naturalWidth > 0) return Promise.resolve();
  return new Promise((ok, no) => {
    img.addEventListener('load', () => ok(), { once: true });
    img.addEventListener('error', () => no(new Error('image')), { once: true });
  });
}

export type HeroLight = 'day' | 'dusk' | 'bio' | 'off';

export interface StageParts {
  canvas: HTMLCanvasElement;
  section: HTMLElement;
  stage: HTMLElement;
  setLight: (light: HeroLight) => void;
  goStatic: () => void;
  /** When the page came alive, so the mark gets its full time and no more. */
  bootAt: number;
}

/** The moving piste. Loaded after hydration; returns its own teardown. */
export function runStage({ canvas, section, stage, setLight, goStatic, bootAt }: StageParts): () => void {
  const header = document.querySelector<HTMLElement>('.site-header');
  const mark = stage.querySelector<HTMLElement>('.snow-mark');
  const h1 = stage.querySelector<HTMLElement>('h1');
  const beats = Array.from(section.querySelectorAll<HTMLElement>('.snow-beat p'));
  const late = section.querySelector<HTMLElement>('[data-late]');
  const tagline = stage.querySelector<HTMLElement>('.snow-tagline');
  const cue = stage.querySelector<HTMLElement>('.snow-cue');
  const dossier = section.querySelector<HTMLElement>('.snow-dossier');
  const portrait = dossier?.querySelector<HTMLElement>('.pitch-portrait-frame') ?? null;

  let dead = false;
  // No frame may run before the scene is ready, or a resize could start the clock early.
  let armed = false;
  let engine: SnowEngine | null = null;
  let raf = 0;
  let video: HTMLVideoElement | null = null;
  const full = section.dataset.state === 'boot' && window.scrollY < 40;

  const layout = { cx: 880, cy: 660, u: 1, w: 1, h: 1, navX: 0, navY: 0, navW: 40 };
  const pointer = { x: 0, y: 0, px: NaN, py: NaN, tx: 0, ty: 0, at: 0 };
  let quality = 1;
  let rush = 1;
  let clock = 0;
  let last = 0;
  let settle = full ? 0 : 1;
  let show = full ? 0 : 1;
  let ink = full ? 0 : 1;
  let zoom = full ? MARK_ZOOM : 1;
  let videoOn = false;
  let videoDone = !full;
  let grooveT = 0;
  let p = 0;
  let visible = true;
  let lastPaint = 0;
  let slow = 0;
  let warm = 0;
  let idle = 0;
  let hint = 0;
  let stale = false;
  let lastTop = NaN;
  let touched = 0;
  let breeze = 0;
  let renamed = false;
  let busy = false;
  let season: ReturnType<typeof createSeason> | null = null;
  let away: HTMLVideoElement | null = null;
  let clip: HTMLVideoElement | null = null;
  let range = 0;
  let rangeIn = false;

  const cam = { cx: 0, cy: 0, u: 1, zoom: 1, tilt: 0, shift: 0 };
  /** Where the camera ends up at night, relative to the daylight frame. */
  const night = { zoom: 0.05, shift: 200, dx: -110, dy: 0, lift: 0 };

  /** Portrait screens: the gate stands near the bottom edge, clear of the text, the skyline just under it. */
  const frameNight = () => {
    if (layout.w >= layout.h) {
      Object.assign(night, { zoom: 0.05, shift: 200, dx: -110, dy: 0, lift: 0 });
      return;
    }
    const h = layout.h;
    const blocks = beats.map((el) => (parseFloat(getComputedStyle(el).top) || 0) + el.offsetHeight);
    // Framed for the tallest block of text, the result; the night's shorter line is met by looking down.
    const text = (blocks.length ? Math.max(...blocks) : 0.33 * h) + TALL_AIR * h;
    const sn = Math.sin(TILT);
    const co = Math.cos(TILT);
    const q = YP - GATE_FOOT;
    const z = (FOCAL + q * sn) / FOCAL;
    const base = TALL_BASE * h;
    // Screen pixels per world unit: as close as the width allows, unless the gate would reach the text.
    const u = Math.min(layout.u * TALL_ZOOM, ((base - text) * z) / (GATE_FOOT - GATE_TOP));
    const horizon = (FOCAL * co) / sn;
    // The higher the camera, the more hill there is between the gate and the skyline.
    const gap = (base - text) / u - TALL_SKY;
    const cy = clamp(YP - q * co - (gap - horizon) * z, layout.cy - 340, layout.cy);
    night.zoom = u / layout.u - 1;
    night.dy = cy - layout.cy;
    night.shift = (base - h / 2) / u - (YP - cy - q * co) / z;
    night.dx = TALL_ASIDE;
    // By night the camera looks a little further down the hill, and lifts its eyes with the sun.
    night.lift = blocks.length > 1 ? Math.max(0, blocks[blocks.length - 1] - blocks[0]) / u : 0;
  };

  const measure = () => {
    const r = stage.getBoundingClientRect();
    const cs = getComputedStyle(stage);
    layout.w = r.width;
    layout.h = r.height;
    layout.cx = parseFloat(cs.getPropertyValue('--cx')) || 880;
    layout.cy = parseFloat(cs.getPropertyValue('--cy')) || 660;
    const probe = stage.querySelector<HTMLElement>('.snow-unit');
    layout.u = (probe?.getBoundingClientRect().width || r.width) / 1000;
    const nav = header?.querySelector<SVGElement>('.site-header-brand svg')?.getBoundingClientRect();
    if (nav && nav.width > 0) {
      layout.navX = nav.left + nav.width / 2;
      layout.navY = nav.top + nav.height / 2;
      layout.navW = nav.width;
    }
    frameNight();
    const dpr = Math.min(window.devicePixelRatio || 1, r.width < 768 ? 2 : 1.6) * quality;
    engine?.resize(r.width, r.height, dpr);
  };

  /** Copies the real <h1> into the snow: same font, same place, same size. */
  const paintName = () => {
    if (!h1 || !engine) return;
    const sr = stage.getBoundingClientRect();
    const box = h1.getBoundingClientRect();
    const pad = box.height * 0.18;
    const k = Math.min(4, 2600 / (box.width + pad * 2));
    const c = document.createElement('canvas');
    c.width = Math.ceil((box.width + pad * 2) * k);
    c.height = Math.ceil((box.height + pad * 2) * k);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.scale(k, k);
    ctx.fillStyle = 'white';
    h1.querySelectorAll<HTMLElement>('[data-line]').forEach((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const m = ctx.measureText(el.textContent ?? '');
      const asc = m.fontBoundingBoxAscent;
      const base = r.top + (r.height - (asc + m.fontBoundingBoxDescent)) / 2 + asc;
      ctx.fillText(el.textContent ?? '', r.left - box.left + pad, base - box.top + pad);
    });
    const wx = (x: number) => layout.cx + (x - sr.left - layout.w / 2) / layout.u;
    const wy = (y: number) => layout.cy + (y - sr.top - layout.h / 2) / layout.u;
    engine.setText(c, {
      x: wx(box.left - pad),
      y: wy(box.top - pad),
      w: (box.width + pad * 2) / layout.u,
      h: (box.height + pad * 2) / layout.u,
    });
  };

  const toWorld = (sx: number, sy: number): [number, number] | null => {
    const u = layout.u * cam.zoom;
    const dx = (sx - layout.w / 2) / u;
    const dy = (sy - layout.h / 2) / u - cam.shift;
    const sn = Math.sin(cam.tilt);
    const den = Math.cos(cam.tilt) + (dy * sn) / FOCAL;
    if (den < 0.05) return null;
    const q = (YP - cam.cy - dy) / den;
    const z = FOCAL + q * sn;
    return [cam.cx + (dx * z) / FOCAL, YP - q];
  };

  const onPointer = (e: PointerEvent) => {
    const r = stage.getBoundingClientRect();
    pointer.x = e.clientX - r.left;
    pointer.y = e.clientY - r.top;
    pointer.at = performance.now();
    queue();
    if (e.pointerType === 'mouse') {
      pointer.tx = clamp((pointer.x / r.width) * 2 - 1, -1, 1);
      pointer.ty = clamp((pointer.y / r.height) * 2 - 1, -1, 1);
    }
    if (section.dataset.state !== 'live' || p > 0.2 || !engine) return;
    const w = toWorld(pointer.x, pointer.y);
    if (!w) return;
    const [x, y] = w;
    if (!Number.isNaN(pointer.px)) {
      const d = Math.hypot(x - pointer.px, y - pointer.py);
      if (d < 3) return;
      if (d < 420) engine.carve(pointer.px, pointer.py, x, y, clamp(0.62 + d / 160, 0.62, 1), clamp(5.4 - d / 46, 3.2, 5.4));
    }
    pointer.px = x;
    pointer.py = y;
  };
  const liftPointer = () => {
    pointer.px = NaN;
    pointer.py = NaN;
  };
  const hurry = () => {
    if (section.dataset.state !== 'live') rush = 3.2;
  };

  const placeMark = () => {
    if (!mark) return;
    const z = (zoom - 1) / (MARK_ZOOM - 1);
    const x = layout.navX + (layout.w / 2 - layout.navX) * z;
    const y = layout.navY + (layout.h / 2 - layout.navY) * z;
    const base = layout.navW * MARK_ZOOM;
    mark.style.setProperty('--mark-w', `${base}px`);
    mark.style.transform = `translate3d(${x - base / 2}px, ${y}px, 0) translateY(-50%) scale(${zoom / MARK_ZOOM})`;
    return [x, y];
  };

  const frame = (now: number) => {
    raf = 0;
    if (dead || !engine) return;
    const state = section.dataset.state;
    const live = state === 'live';
    const rect = section.getBoundingClientRect();
    const vh = layout.h;
    const np = clamp(-rect.top / (vh * 1.35));
    const moving = rect.top !== lastTop;
    lastTop = rect.top;
    if (moving || !live || busy) touched = now;
    // Left alone, the wind drops, the tracks heal, and then nothing is drawn at all.
    const quiet = (now - Math.max(touched, pointer.at)) / 1000;
    if (live && !stale && quiet > 24) return;
    p = np;
    // At rest nothing needs 60 frames a second.
    const drawing = busy || (idle > 1.4 && hint < 1);
    if (live && !stale && !moving && !drawing && now - pointer.at > 900 && now - lastPaint < 40) {
      queue();
      return;
    }
    if (stale) {
      stale = false;
      measure();
      if (renamed) paintName();
      renamed = false;
    }
    const dt = clamp((now - (last || now)) / 1000, 0, 0.1);
    last = now;
    lastPaint = now;
    clock += dt * (live ? 1 : rush);

    if (!live) {
      zoom = Math.exp(Math.log(MARK_ZOOM) * (1 - glide(clock / 1.25)));
      ink = smooth(0.5, 1.95, clock);
      if (!videoOn && clock > 0.38 && video) {
        videoOn = true;
        video.playbackRate = Math.min(rush * PACE, 3);
        video.play().catch(() => {
          videoDone = true;
        });
      }
      if (videoOn && video && rush > 1 && video.playbackRate < 3) video.playbackRate = 3;
      if (clock > ARRIVE_AT) section.dataset.state = 'arrive';
      if (clock > 1.35 && mark) mark.hidden = true;
      if (clock > 2.2 && (videoDone || clock > 4)) {
        videoDone = true;
        section.dataset.state = 'live';
        if (mark) mark.hidden = true;
        zoom = 1;
        ink = 1;
      }
    }
    if (!live && videoOn) show = Math.min(1, show + dt / 0.15);
    if (videoOn && !videoDone && video) {
      engine.pushVideoFrame();
      const t = video.currentTime;
      while (grooveT < t - 0.012) {
        const nt = Math.min(t, grooveT + 0.05);
        pressSkis(engine, grooveT, nt);
        grooveT = nt;
      }
      if (video.ended) videoDone = true;
    }

    const gust = smooth(4.8, 3, quiet);
    breeze += dt * gust;
    const e = glide(p);
    const tall = layout.w < layout.h;
    // How long each line of the story has been held, in screen heights.
    const spans = beats.map((el) => (el.parentElement ?? el).getBoundingClientRect());
    const cues = spans.map((r) => (0.13 * vh - r.top) / vh);
    const dawn = cues.length > 1 ? smooth(-0.5, 0.35, cues[cues.length - 1]) : 0;
    pointer.tx *= live ? 1 : 0;
    const k = 1 - Math.exp(-dt / 0.35);
    parallax.x += (pointer.tx - parallax.x) * k;
    parallax.y += (pointer.ty - parallax.y) * k;
    cam.u = layout.u;
    cam.zoom = zoom * (1 + night.zoom * e);
    cam.tilt = TILT * e;
    cam.shift = (night.shift - night.lift * (1 - dawn)) * e;
    cam.cx = layout.cx + parallax.x * 9 + night.dx * e;
    cam.cy = layout.cy + parallax.y * 5 + night.dy * e;
    if (zoom > 1.0005) {
      const at = placeMark();
      if (at) {
        const wx = layout.cx + (layout.navX - layout.w / 2) / layout.u;
        const wy = layout.cy + (layout.navY - layout.h / 2) / layout.u;
        cam.cx = wx - (at[0] - layout.w / 2) / (layout.u * zoom);
        cam.cy = wy - (at[1] - layout.h / 2) / (layout.u * zoom);
      }
    }
    if (live && p < 0.3) {
      engine.heal(dt);
      // Left alone, the hill gets one more racer: a single line that shows the snow can be cut.
      idle = p > 0.05 || pointer.at ? -1 : idle + dt;
      if (idle > 1.5 && hint < 1) {
        const from = hintAt(hint, layout.cx, layout.cy, tall);
        hint = Math.min(1, hint + dt / 1.7);
        const to = hintAt(hint, layout.cx, layout.cy, tall);
        engine.carve(from[0], from[1], to[0], to[1], 0.9, 4);
      }
    }
    // Each line of the story holds, then clears before the next one lands.
    const bioTop = dossier?.getBoundingClientRect().top ?? 1e4;
    if (live) [tagline, cue].forEach((el) => el?.style.setProperty('opacity', `${1 - smooth(0.05, 0.2, p)}`));
    beats.forEach((el, i) => {
      const on = smooth(0, 0.16, cues[i]);
      el.style.opacity = `${on * smooth(0.78, 0.98, spans[i].bottom / vh)}`;
      el.style.transform = `translate3d(0, ${(1 - on) * 26}px, 0)`;
    });
    // The timing sheet turns up after the sentence has had its moment.
    if (late) late.style.opacity = `${smooth(0.3, 0.44, cues[0])}`;

    // The two later clips are only fetched once the page is actually being scrolled.
    if (live && p > 0.02 && !away) {
      away = loadClip('/media/hero/run-away.mp4');
      video ??= loadClip(runSrc());
      const img = new Image();
      img.src = '/media/hero/run-range.webp';
      loaded(img)
        .then(() => engine?.setRange(img))
        .then(() => {
          rangeIn = true;
          queue();
        })
        .catch(() => {});
    }
    let spray: number;
    let ski: readonly [number, number] = skiAt(2.2);
    let lines = false;
    if (live && season) {
      const act = season({
        dt,
        night: p,
        dawn,
        lead: cues.length ? clamp((cues[0] - LEAD_FROM) / (LEAD_TO - LEAD_FROM)) : 0,
        call: cues.length ? clamp(cues[0] / CALL_TO) : 0,
        clip: clip ? clip.currentTime : null,
        clipDone: Boolean(clip?.ended),
      });
      busy = act.busy;
      ski = act.ski;
      show = act.show;
      spray = act.spray;
      lines = act.lines;
      if (act.state === 'home' || act.state === 'away') clip = null;
      if (clip) {
        const rolling = engine.pushVideoFrame();
        if (act.state === 'returning') {
          ski = skiAt(clip.currentTime);
          settle = 0;
          if (!rolling) {
            show = 0;
            spray = 0;
          }
        } else {
          if (rolling) settle = clamp(settle - dt / 0.1);
          // Someone already scrolling on is not kept waiting for the gate to empty.
          const rate = (AWAY_PACE * Math.round(act.pace * 10)) / 10;
          if (clip.playbackRate !== rate) clip.playbackRate = rate;
        }
      }
    } else {
      const runT = videoDone ? 2.2 : (video?.currentTime ?? 0);
      ski = skiAt(runT);
      spray = show * smooth(0.45, 1.15, runT);
    }
    if (videoDone && !clip && settle < 1) settle = clamp(settle + dt / 0.45);
    if (rangeIn && range < 1) range = Math.min(1, range + dt / 0.5);
    // The light dies while the face rises: it is only fully out once the portrait holds the screen.
    const face = portrait?.getBoundingClientRect();
    const faceTop = face && face.height > 0 ? face.top + face.height * FACE_TOP : bioTop + 0.2 * vh;
    engine.render({
      cam,
      dusk: smooth(0.02, 0.98, p),
      dawn,
      // Night brings fresh snow: the name is gone by the time the light is.
      ink: live ? ink * (1 - smooth(0.2, 0.52, p)) : ink,
      settle,
      show,
      time: breeze,
      sun: tall ? 150 : 165,
      spray: [ski[0] - 44, ski[1] - 2, spray],
      foot: ski[1],
      // Your tracks close over at dusk; the squad's are the only ones the night keeps, and the day never sees them.
      tracks: lines ? (0.9 - 0.4 * dawn) * smooth(0.3, 0.46, p) : p < 0.3 ? 1 - smooth(0.05, 0.22, p) : 0,
      wind: gust,
      range,
      out: smooth(OUT_FROM, OUT_TO, faceTop / vh),
    });
    setLight(rect.bottom < 70 ? 'off' : bioTop < 0 ? 'bio' : p > 0.58 ? 'dusk' : 'day');

    // Step resolution down if this device cannot hold the frame.
    if (dt > 0 && (moving || !live)) {
      warm += 1;
      if (warm > 12 && dt > 0.026) slow += 1;
      if (slow > 14) {
        slow = 0;
        warm = 0;
        if (quality > 0.5) {
          quality *= 0.78;
          stale = true;
        } else if (dt > 0.07) {
          // Out of steps and still crawling: hand over to the finished frame.
          dead = true;
          video?.pause();
          goStatic();
          return;
        }
      }
    }
    queue();
  };
  const parallax = { x: 0, y: 0 };
  const queue = () => {
    if (armed && !raf && visible && !dead && !document.hidden) raf = requestAnimationFrame(frame);
  };

  const io = new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    if (!visible) setLight(section.getBoundingClientRect().bottom < 70 ? 'off' : 'day');
    last = 0;
    queue();
  });
  const onResize = () => {
    stale = true;
    renamed = true;
    queue();
  };
  const onVis = () => {
    last = 0;
    queue();
  };
  const ro = new ResizeObserver(onResize);

  const loadClip = (src: string) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = src;
    v.load();
    return v;
  };
  const runSrc = () =>
    window.matchMedia('(max-aspect-ratio: 5/4)').matches
      ? '/media/hero/run-900.mp4'
      : '/media/hero/run-1600.mp4';

  /** Dusk: the end of the real turn. Sunrise: the same run again, over seven other lines. */
  const play = (which: 'away' | 'back') => {
    const v = which === 'away' ? away : video;
    // Not there yet: the scene has a quieter way to do both.
    if (!v || !engine || v.readyState < 3) return false;
    v.pause();
    v.currentTime = 0;
    v.playbackRate = which === 'away' ? AWAY_PACE : COMEBACK;
    engine.setVideo(v, which === 'away' ? AWAY : RUN);
    clip = v;
    v.play().catch(() => {
      clip = null;
    });
    return true;
  };

  const boot = async () => {
    const still = stage.querySelector<HTMLImageElement>('.snow-still');
    const gate = stage.querySelector<HTMLImageElement>('.snow-gate');
    if (!still || !gate) throw new Error('cutouts');
    // Settled before the clip is requested, so a device without a GPU never downloads it.
    if (!openSnow(canvas)) throw new Error('webgl2');
    const portrait = window.matchMedia('(max-aspect-ratio: 5/4)').matches;
    let ready: Promise<unknown> = Promise.resolve();
    if (full) {
      const v = loadClip(runSrc());
      video = v;
      ready = new Promise<void>((ok) => {
        v.addEventListener('canplaythrough', () => ok(), { once: true });
        v.addEventListener('error', () => ok(), { once: true });
        window.setTimeout(ok, 2200);
      });
    }
    await Promise.all([
      loaded(still),
      loaded(gate),
      document.fonts.load('700 100px Libron'),
      document.fonts.load('italic 400 100px Libron'),
    ]);
    if (dead) return;
    const made = await createSnowEngine(canvas, { still, gate }, portrait);
    if (dead) return;
    engine = made;
    if (!engine) throw new Error('webgl2');
    if (video) engine.setVideo(video, RUN);
    season = createSeason(engine, play);
    measure();
    paintName();
    // The line that led in from the previous gate.
    let a: [number, number] = [2040, 1112];
    for (const x of [1900, 1760, 1640, 1530, 1421]) {
      const b: [number, number] = [x, 1062 + (x - 1421) * 0.081];
      engine.groove(a[0], a[1] - 14, b[0], b[1] - 14);
      engine.groove(a[0], a[1] + 14, b[0], b[1] + 14);
      a = b;
    }
    if (!full) {
      for (let t = 0; t < 2.2; t += 0.05) {
        pressSkis(engine, t, t + 0.05);
      }
    }
    await ready;
    if (dead) return;
    const wait = full ? Math.max(0, 520 - (performance.now() - bootAt)) : 0;
    window.setTimeout(() => {
      if (dead) return;
      if (full) {
        placeMark();
        section.dataset.state = 'run';
      } else {
        section.dataset.state = 'live';
        if (mark) mark.hidden = true;
      }
      try {
        sessionStorage.setItem(SEEN_KEY, '1');
      } catch {}
      armed = true;
      last = performance.now();
      io.observe(section);
      queue();
    }, wait);
  };

  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('pointerup', liftPointer);
  window.addEventListener('pointercancel', liftPointer);
  document.addEventListener('pointerleave', liftPointer);
  window.addEventListener('wheel', hurry, { passive: true });
  window.addEventListener('touchmove', hurry, { passive: true });
  window.addEventListener('keydown', hurry);
  document.addEventListener('visibilitychange', onVis);
  ro.observe(stage);
  measure();
  placeMark();
  boot().catch(() => {
    if (!dead) goStatic();
  });

  return () => {
    dead = true;
    cancelAnimationFrame(raf);
    io.disconnect();
    ro.disconnect();
    window.removeEventListener('pointermove', onPointer);
    window.removeEventListener('scroll', queue);
    window.removeEventListener('pointerup', liftPointer);
    window.removeEventListener('pointercancel', liftPointer);
    document.removeEventListener('pointerleave', liftPointer);
    window.removeEventListener('wheel', hurry);
    window.removeEventListener('touchmove', hurry);
    window.removeEventListener('keydown', hurry);
    document.removeEventListener('visibilitychange', onVis);
    [video, away].forEach((v) => {
      v?.pause();
      v?.removeAttribute('src');
    });
    // StrictMode re-mounts on the same canvas, so the context is left to the browser.
  };
}
