// The season spent coaching: Julian skis away at dusk, the athletes' lines fill the empty gate,
// and at sunrise the same turn is carved back in over their tracks.
import type { SnowEngine } from './engine';

type Pt = readonly [number, number];

/** The line everyone skis: in from the last gate, round this one, and away down the hill. */
const LINE: readonly Pt[] = [
  [2240, 1150], [2040, 1118], [1720, 1090], [1421, 1062], [1144, 1026], [915, 968], [760, 930], [625, 902],
  [530, 882], [470, 866], [428, 828], [414, 772], [440, 690], [520, 584], [660, 452], [860, 290],
  [1090, 90], [1330, -150], [1560, -420],
];
const APEX_S = 9 / (LINE.length - 1);

/** Seven athletes: how early each turns in, how wide each lets it run. No two alike. */
const SQUAD: ReadonlyArray<readonly [number, number]> = [
  [-26, 34], [30, -46], [-10, 88], [52, 12], [-44, -78], [16, 128], [38, -112],
];
/** Seconds each line takes to draw at its own pace. */
const LINE_TIME = 1.15;
/** When each athlete leaves the start. A squad never comes down evenly spaced. */
const STARTS: readonly number[] = [0, 0.42, 0.74, 1.22, 1.56, 2.04, 2.4];
const SQUAD_TIME = LINE_TIME + STARTS[STARTS.length - 1];
/** Seconds into the departure before the first athlete follows: the racer's own track leads the eye. */
const FOLLOW = 0.4;
/** A reader who is ahead of the hill is caught up within this many seconds... */
const CATCH = 0.2;
/** ...but never faster than this, so a line is always seen being drawn... */
const RUSH = 7;
/** ...and once the reader has stopped, no faster than this: one athlete after another. */
const STROLL = 3;
/** Whatever is still to be drawn when the sky starts to lighten is down by this much of the dawn. */
const LAST_CALL = 0.12;
/** How much quicker the racer clears the gate for a reader who is already scrolling on. */
const HURRY = 0.7;
/** The return: seconds into the clip between which the racer comes out from behind the panel. */
const CLEAR: readonly [number, number] = [0.53, 0.63];

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function along(s: number): [number, number] {
  const f = clamp(s) * (LINE.length - 1);
  const i = Math.min(LINE.length - 2, Math.floor(f));
  const t = f - i;
  const a = LINE[Math.max(0, i - 1)];
  const b = LINE[i];
  const c = LINE[i + 1];
  const d = LINE[Math.min(LINE.length - 1, i + 2)];
  const at = (k: 0 | 1) =>
    0.5 *
    (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
      (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
  return [at(0), at(1)];
}

function squadAt(n: number, s: number): [number, number] {
  const [x, y] = along(s);
  const [a, b] = along(s - 0.01);
  const [c, d] = along(s + 0.01);
  const l = Math.hypot(c - a, d - b) || 1;
  const [tight, wide] = SQUAD[n];
  const far = Math.min(1, Math.abs(s - APEX_S) / 0.4);
  const off = tight * (1 - far) + wide * far;
  return [x - ((d - b) / l) * off, y + ((c - a) / l) * off];
}

export type Presence = 'home' | 'leaving' | 'away' | 'returning';

export interface SeasonFrame {
  /** Where the edges are on the hill; the second number is also the ground line of the picture. */
  ski: readonly [number, number];
  show: number;
  spray: number;
  busy: boolean;
  state: Presence;
  /** How fast the departure should play: 1 at the racer's own pace. */
  pace: number;
  /** True once the day's tracks are under fresh snow and the hill is the squad's. */
  lines: boolean;
}

export interface SeasonInput {
  dt: number;
  /** 0 by day, 1 once the camera is down behind the racer. */
  night: number;
  dawn: number;
  /** How far the reader is into the night's sentence: 0 as the racer sets off, 1 once it has landed. */
  lead: number;
  /** Which athlete the reader has got to: 0 as the headline comes up, 1 as the timing sheet does. */
  call: number;
  /** Seconds into whichever clip is playing, or null when none can. */
  clip: number | null;
  clipDone: boolean;
}

const HOME: SeasonFrame['ski'] = [470, 866];

/** The way out of the real turn: seconds into the clip, then where the boots are. */
const LEAVE: ReadonlyArray<readonly [number, number, number]> = [
  [0, 470, 866], [0.25, 482, 833], [0.5, 559, 799], [0.75, 650, 757], [0.92, 697, 738],
  [1.08, 738, 735], [1.25, 775, 732], [1.42, 808, 728],
];

function leaveAt(t: number): [number, number] {
  let i = 1;
  while (i < LEAVE.length - 1 && t > LEAVE[i][0]) i += 1;
  const a = LEAVE[i - 1];
  const b = LEAVE[i];
  const p = LEAVE[Math.max(0, i - 2)];
  const q = LEAVE[Math.min(LEAVE.length - 1, i + 1)];
  const k = clamp((t - a[0]) / (b[0] - a[0]));
  const at = (n: 1 | 2) =>
    0.5 *
    (2 * a[n] + (b[n] - p[n]) * k + (2 * p[n] - 5 * a[n] + 4 * b[n] - q[n]) * k * k +
      (3 * a[n] - p[n] - 3 * b[n] + q[n]) * k * k * k);
  return [at(1), at(2)];
}

export function createSeason(engine: SnowEngine, play: (clip: 'away' | 'back') => boolean) {
  let state: Presence = 'home';
  let t = 0;
  let fade = 1;
  let season = 0;
  let filmed = false;
  let marked = false;
  let rested = 0;
  let was = 0;
  let since = 1;
  let haste = STROLL;
  /** Seconds each athlete has been on the way down. */
  const run = SQUAD.map(() => 0);

  const wipe = () => {
    engine.clear();
    run.fill(0);
    season = 0;
    marked = false;
  };

  return function step({ dt, night, dawn, lead, call, clip, clipDone }: SeasonInput): SeasonFrame {
    const wanted = night > 0.6 && dawn < 0.4 ? 'away' : 'home';
    const day = night < 0.3;
    const pace = 1 + HURRY * clamp(lead);
    // Only a reader who is still scrolling on is chased; one who has stopped gets to watch.
    since = call > was ? 0 : since + dt;
    was = call;
    haste += ((dawn > 0 || since < 0.12 ? RUSH : STROLL) - haste) * (1 - Math.exp(-dt / 0.15));

    if (state === 'home' && wanted === 'away') {
      state = 'leaving';
      t = 0;
      wipe();
      marked = true;
      filmed = play('away');
    } else if (state === 'away' && wanted === 'home') {
      state = 'returning';
      t = 0;
      filmed = play('back');
      fade = 0;
    }
    if (day && marked && state === 'home') wipe();

    // The squad comes through one by one while the headline is up. The reader's scroll sends each athlete
    // off; one who has started always skis the line out, and the next waits for the reader.
    let drawing = false;
    if (marked && (state === 'away' || (state === 'leaving' && t >= FOLLOW) || dawn > 0)) {
      const goal = SQUAD_TIME * clamp(call);
      season = Math.max(season, Math.min(goal, season + dt * clamp((goal - season) / CATCH, 1, haste)));
      drawing = season < goal;
      const due = LINE_TIME * smooth(0, LAST_CALL, dawn);
      SQUAD.forEach((_, n) => {
        const from = run[n];
        if (from >= LINE_TIME) return;
        const to = Math.min(LINE_TIME, Math.max(season - STARTS[n], due, from > 0 ? from + dt : 0));
        if (to <= from) return;
        for (let s = from / LINE_TIME; s < to / LINE_TIME; ) {
          const next = Math.min(to / LINE_TIME, s + 0.014);
          const a = squadAt(n, s);
          const b = squadAt(n, next);
          engine.carve(a[0], a[1], b[0], b[1], (0.62 + (n % 3) * 0.1) * (0.8 + 0.2 * Math.sin(s * 13 + n * 2.3)), 3.4 + (n % 3) * 0.5);
          s = next;
        }
        run[n] = to;
        if (to < LINE_TIME) drawing = true;
      });
    }

    let ski = HOME;
    let show = 1;
    // By day the snow hangs at the edges; once the light is back it settles.
    if (state === 'home' && dawn > 0) rested = Math.min(1, rested + dt / 0.9);
    else if (state !== 'home' || day) rested = 0;
    let spray = 1 - 0.82 * rested;
    if (state === 'leaving') {
      const from = t;
      // Real footage of the end of the turn; without it, the dark simply closes in.
      t = filmed && clip !== null ? Math.max(t, clip) : t + dt * pace;
      if (filmed) {
        ski = leaveAt(t);
        for (let s = from; s < t; ) {
          const next = Math.min(t, s + 0.03);
          const a = leaveAt(s);
          const b = leaveAt(next);
          engine.carve(a[0], a[1], b[0], b[1], 0.5 * smooth(0.2, 0.6, s) * smooth(1.34, 0.85, s), 4.4);
          s = next;
        }
      }
      show = 1 - smooth(0.82, 1.36, t);
      spray = show;
      if (t >= 1.38 || clipDone) state = 'away';
    }
    if (state === 'away') {
      show = 0;
      spray = 0;
    }
    if (state === 'returning') {
      if (filmed && clip !== null) {
        // Until then the racer is behind the gate panel, with a boot showing under it: wait for the
        // whole figure, and throw no snow before there is someone to throw it.
        show = smooth(CLEAR[0], CLEAR[1], clip);
        spray = show * clamp((clip - CLEAR[0]) / 0.65);
        if (clipDone) state = 'home';
      } else {
        fade = Math.min(1, fade + dt / 0.5);
        show = fade;
        spray = fade;
        if (fade >= 1) state = 'home';
      }
    }
    return {
      ski,
      show,
      spray,
      state,
      pace,
      lines: marked,
      // Anything still moving keeps the frames coming, and nothing else does.
      busy: state === 'leaving' || state === 'returning' || drawing,
    };
  };
}
