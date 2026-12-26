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
const LINE_TIME = 1.25;
const LINE_GAP = 0.46;
export const SQUAD_TIME = LINE_TIME + LINE_GAP * (SQUAD.length - 1);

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
}

export interface SeasonInput {
  dt: number;
  /** 0 by day, 1 once the camera is down behind the racer. */
  night: number;
  dawn: number;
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
  const drawn = SQUAD.map(() => 0);

  const wipe = () => {
    engine.clear();
    drawn.fill(0);
    season = 0;
    marked = false;
  };

  return function step({ dt, night, dawn, clip, clipDone }: SeasonInput): SeasonFrame {
    const wanted = night > 0.6 && dawn < 0.4 ? 'away' : 'home';
    const day = night < 0.3;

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

    // The squad comes through one by one; scrolling on early only brings them in faster.
    if (state === 'away' || (marked && dawn > 0)) {
      season = Math.min(SQUAD_TIME, season + dt * (1 + dawn * 6));
      SQUAD.forEach((_, n) => {
        const to = clamp((season - n * LINE_GAP) / LINE_TIME);
        for (let s = drawn[n]; s < to; ) {
          const next = Math.min(to, s + 0.014);
          const a = squadAt(n, s);
          const b = squadAt(n, next);
          engine.carve(a[0], a[1], b[0], b[1], (0.62 + (n % 3) * 0.1) * (0.8 + 0.2 * Math.sin(s * 13 + n * 2.3)), 3.4 + (n % 3) * 0.5);
          s = next;
        }
        drawn[n] = Math.max(drawn[n], to);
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
      t = filmed && clip !== null ? Math.max(t, clip) : t + dt;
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
        // The first frames are boots under the panel and nothing else: wait for the racer.
        show = smooth(0.14, 0.36, clip);
        spray = clamp((clip - 0.45) / 0.7);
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
      busy: state === 'leaving' || state === 'returning' || (state === 'away' && season < SQUAD_TIME),
    };
  };
}
