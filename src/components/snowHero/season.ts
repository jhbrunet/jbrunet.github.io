// The season he spent coaching: he skis away at dusk, his athletes' lines fill the empty gate,
// and at sunrise he carves back in over their tracks.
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
  /** Where the racer stands on the hill, and how far that is from where the picture was cut. */
  foot: readonly [number, number, number];
  show: number;
  spray: number;
  busy: boolean;
  state: Presence;
}

export interface SeasonInput {
  dt: number;
  /** 0 by day, 1 once the camera is down behind him. */
  night: number;
  dawn: number;
  /** Seconds into the returning clip, or null when it cannot play. */
  clip: number | null;
  clipDone: boolean;
}

const HOME: SeasonFrame['foot'] = [866, 0, 0];

export function createSeason(engine: SnowEngine, playClip: () => boolean) {
  let state: Presence = 'home';
  let t = 0;
  let fade = 1;
  let season = 0;
  let filmed = false;
  let marked = false;
  const drawn = SQUAD.map(() => 0);

  const wipe = () => {
    engine.clear();
    drawn.fill(0);
    season = 0;
    marked = false;
  };

  return function step({ dt, night, dawn, clip, clipDone }: SeasonInput): SeasonFrame {
    const wanted = night > 0.5 && dawn < 0.4 ? 'away' : 'home';
    const day = night < 0.3;

    if (state === 'home' && wanted === 'away') {
      state = 'leaving';
      t = 0;
      wipe();
      marked = true;
    } else if (state === 'away' && wanted === 'home') {
      state = 'returning';
      t = 0;
      filmed = playClip();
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
          engine.carve(a[0], a[1], b[0], b[1], 0.72 + (n % 3) * 0.1, 4);
          s = next;
        }
        drawn[n] = Math.max(drawn[n], to);
      });
    }

    let foot = HOME;
    let show = 1;
    let spray = 1;
    if (state === 'leaving') {
      const from = t;
      t = Math.min(1, t + dt / (1.9 - 0.7 * night));
      // Slow time lets go: he is still, then he is gone.
      const ease = (x: number) => x * x * (0.55 + 0.45 * x);
      const s0 = APEX_S + (1 - APEX_S) * ease(from);
      const s1 = APEX_S + (1 - APEX_S) * ease(t);
      for (let s = s0; s < s1; ) {
        const next = Math.min(s1, s + 0.01);
        const a = along(s);
        const b = along(next);
        engine.carve(a[0], a[1], b[0], b[1], 0.9, 4.4);
        s = next;
      }
      const [x, y] = along(s1);
      // Past the end of the drawn hill he keeps running straight down it.
      const run = Math.max(0, ease(t) - 0.62) * 5200;
      foot = [y - run, x + run * 0.1 - 470, y - run - 866];
      show = 1 - clamp((t - 0.82) / 0.18);
      spray = 1 - clamp((t - 0.05) / 0.5) * 0.55;
      if (t >= 1) state = 'away';
    }
    if (state === 'away') {
      show = 0;
      spray = 0;
    }
    if (state === 'returning') {
      if (filmed && clip !== null) {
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
      foot,
      show,
      spray,
      state,
      busy: state === 'leaving' || state === 'returning' || (state === 'away' && season < SQUAD_TIME),
    };
  };
}
