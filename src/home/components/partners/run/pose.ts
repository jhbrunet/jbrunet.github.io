/** One ski as the film has it, seen from the camera. Radians, and metres in the picture. */
export interface Ski {
  /** The middle of its base under the boot, from the point between the boots: to the right and up. */
  x: number;
  y: number;
  /** Where it points against the line of sight, positive to the right. */
  face: number;
  /** How far its tip rises in the picture: the film's camera stood almost level with the snow, and the snow rolls. */
  pitch: number;
  /** How far it is tipped onto its edge, positive to the right. */
  roll: number;
}

/** The clip starts this much of a turn before the edges change. */
export const CLIP_LEAD = 60 / 368;

/** The filmed racer's window: metres wide and high, and where the point between the boots lies in it. */
export const CARD = { w: 1600 / 520, h: 1152 / 520, x: 740 / 520, y: (1152 - 1096) / 520 };

/**
 * One ski over two turns: the left ski of the clip, then the right one, mirrored. That is one unbroken curve,
 * since the clip's second turn is its first one in the mirror. Each row is a knot of a cubic B-spline, eight
 * film frames after the last: x, y, face, pitch, roll. The knots are fitted, for each ski by itself, to its tip,
 * tail, upper edge and red heel piece in the 4K film; how closely, and what is hidden, is in the home README.
 */
const SKI = [
  -.208,-.001,-.56,.031,-.714, -.2,.004,-.581,.03,-.672, -.186,.008,-.596,.028,-.6, -.179,.008,-.607,.025,-.502,
  -.182,0,-.612,.021,-.385, -.191,-.013,-.609,.017,-.258, -.2,-.025,-.599,.015,-.128, -.203,-.033,-.582,.018,-.006,
  -.197,-.036,-.561,.024,.104, -.184,-.038,-.534,.031,.198, -.171,-.04,-.501,.037,.281, -.165,-.045,-.459,.041,.359,
  -.164,-.05,-.413,.042,.439, -.166,-.055,-.364,.038,.524, -.168,-.057,-.318,.029,.611, -.172,-.057,-.282,.014,.692,
  -.177,-.053,-.264,-.003,.758, -.181,-.051,-.26,-.018,.811, -.181,-.053,-.266,-.026,.857, -.178,-.055,-.277,-.024,.898,
  -.178,-.052,-.289,-.011,.932, -.191,-.042,-.296,.01,.952, -.22,-.028,-.292,.033,.956, -.259,-.015,-.272,.051,.948,
  -.295,-.01,-.235,.059,.933, -.315,-.016,-.182,.054,.92, -.314,-.032,-.115,.039,.91, -.298,-.05,-.046,.019,.903,
  -.282,-.061,.014,.003,.897, -.274,-.065,.055,-.006,.891, -.276,-.061,.077,-.01,.888, -.283,-.053,.087,-.008,.891,
  -.293,-.046,.1,-.004,.898, -.305,-.043,.127,.005,.904, -.319,-.046,.172,.016,.908, -.332,-.053,.228,.027,.912,
  -.331,-.058,.276,.035,.923, -.317,-.057,.307,.039,.942, -.305,-.052,.327,.039,.964, -.302,-.045,.343,.037,.981,
  -.304,-.035,.359,.035,.99, -.299,-.027,.374,.032,.993, -.289,-.024,.389,.03,.99, -.283,-.028,.407,.029,.978,
  -.282,-.037,.432,.029,.957, -.282,-.044,.465,.026,.926, -.281,-.047,.507,.022,.884, -.271,-.043,.554,.018,.831,
  -.25,-.036,.597,.015,.763, -.222,-.029,.633,.014,.679, -.195,-.026,.659,.014,.583, -.174,-.026,.675,.016,.479,
  -.161,-.028,.682,.018,.372, -.155,-.032,.679,.022,.266, -.154,-.036,.67,.028,.161, -.154,-.042,.649,.034,.056,
  -.153,-.045,.61,.038,-.053, -.146,-.045,.551,.04,-.169, -.134,-.043,.481,.038,-.293, -.119,-.041,.411,.032,-.421,
  -.107,-.041,.355,.023,-.552, -.096,-.043,.319,.012,-.676, -.087,-.049,.305,0,-.787, -.077,-.054,.308,-.011,-.879,
  -.067,-.057,.314,-.017,-.948, -.055,-.057,.311,-.016,-.996, -.039,-.053,.291,-.008,-1.025, -.02,-.048,.255,.007,-1.038,
  -.008,-.042,.207,.025,-1.039, -.009,-.036,.156,.044,-1.028, -.028,-.029,.106,.06,-1.008, -.059,-.022,.064,.07,-.977,
  -.094,-.015,.03,.073,-.938, -.118,-.009,.002,.066,-.899, -.127,-.007,-.022,.054,-.867, -.121,-.007,-.042,.038,-.85,
  -.111,-.006,-.059,.023,-.852, -.106,-.004,-.077,.012,-.869, -.108,-.002,-.099,.008,-.895, -.108,-.002,-.13,.008,-.917,
  -.098,-.011,-.169,.011,-.924, -.089,-.026,-.209,.014,-.912, -.1,-.036,-.251,.017,-.879, -.129,-.038,-.291,.019,-.828,
  -.159,-.035,-.325,.02,-.768, -.175,-.028,-.352,.019,-.713, -.18,-.022,-.374,.017,-.676, -.179,-.018,-.396,.015,-.665,
  -.178,-.016,-.421,.015,-.675, -.181,-.013,-.454,.019,-.696, -.19,-.009,-.492,.024,-.718, -.202,-.005,-.529,.029,-.727,
];
const PARTS = 5;
const COUNT = SKI.length / PARTS;

/** One value of the ski that is `t` knots into its two turns. */
function follow(t: number, part: number) {
  const i = Math.floor(t);
  const f = t - i;
  const knot = (k: number) => SKI[((((i + k) % COUNT) + COUNT) % COUNT) * PARTS + part];
  return (
    ((1 - f) ** 3 * knot(-1) + (3 * f ** 3 - 6 * f ** 2 + 4) * knot(0) +
      (-3 * f ** 3 + 3 * f ** 2 + 3 * f + 1) * knot(1) + f ** 3 * knot(2)) / 6
  );
}

/** Both skis, left and right. They are never quite parallel: each one follows its own curve. */
export function skisAt(u: number): [Ski, Ski] {
  const read = (turn: number, side: number): Ski => {
    const t = ((((turn + CLIP_LEAD) % 2) + 2) % 2) * (COUNT / 2);
    return {
      x: side * follow(t, 0),
      y: follow(t, 1),
      face: side * follow(t, 2),
      pitch: follow(t, 3),
      roll: side * follow(t, 4),
    };
  };
  // The right ski does what the left one did a turn ago, in the mirror.
  return [read(u, 1), read(u + 1, -1)];
}
