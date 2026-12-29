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
  -.208,0,-.559,.03,-.709, -.2,.005,-.58,.029,-.668, -.187,.009,-.595,.027,-.597, -.179,.009,-.606,.024,-.499,
  -.182,.001,-.611,.02,-.383, -.191,-.012,-.609,.016,-.256, -.2,-.024,-.599,.014,-.127, -.203,-.032,-.582,.018,-.005,
  -.197,-.036,-.561,.024,.103, -.184,-.038,-.535,.031,.196, -.171,-.04,-.501,.037,.278, -.164,-.045,-.459,.041,.356,
  -.163,-.05,-.413,.042,.436, -.165,-.055,-.364,.038,.521, -.168,-.057,-.318,.029,.609, -.172,-.057,-.282,.014,.692,
  -.177,-.053,-.264,-.002,.763, -.181,-.05,-.262,-.017,.821, -.179,-.05,-.27,-.029,.872, -.174,-.051,-.282,-.034,.915,
  -.178,-.053,-.291,-.033,.945, -.202,-.05,-.292,-.028,.954, -.245,-.046,-.276,-.021,.942, -.29,-.041,-.244,-.014,.92,
  -.316,-.039,-.199,-.009,.899, -.315,-.042,-.148,-.006,.886, -.3,-.047,-.096,-.005,.88, -.284,-.053,-.045,-.004,.882,
  -.276,-.055,.004,-.002,.892, -.277,-.053,.043,.001,.91, -.283,-.047,.065,.004,.935, -.29,-.039,.078,.006,.96,
  -.299,-.033,.093,.009,.977, -.308,-.033,.122,.014,.979, -.321,-.039,.169,.021,.968, -.332,-.048,.225,.029,.95,
  -.33,-.055,.274,.035,.941, -.316,-.056,.305,.037,.945, -.303,-.052,.325,.037,.956, -.301,-.045,.342,.035,.967,
  -.302,-.036,.359,.033,.974, -.297,-.028,.375,.031,.977, -.287,-.024,.39,.03,.976, -.281,-.028,.409,.029,.967,
  -.28,-.036,.434,.029,.948, -.28,-.044,.467,.026,.919, -.279,-.047,.509,.022,.878, -.27,-.043,.556,.018,.825,
  -.249,-.036,.598,.014,.757, -.221,-.029,.633,.014,.673, -.194,-.025,.659,.014,.576, -.174,-.025,.675,.016,.472,
  -.161,-.027,.681,.019,.366, -.154,-.031,.679,.023,.262, -.153,-.036,.67,.028,.159, -.154,-.041,.649,.034,.056,
  -.153,-.044,.61,.038,-.051, -.147,-.044,.552,.039,-.165, -.135,-.042,.481,.037,-.286, -.121,-.041,.412,.03,-.414,
  -.108,-.041,.356,.022,-.545, -.097,-.044,.319,.011,-.673, -.087,-.048,.305,0,-.789, -.078,-.053,.308,-.011,-.887,
  -.068,-.055,.317,-.02,-.961, -.055,-.055,.321,-.026,-1.009, -.036,-.054,.314,-.03,-1.031, -.013,-.052,.295,-.031,-1.03,
  .003,-.05,.264,-.029,-1.013, .001,-.049,.226,-.025,-.985, -.021,-.048,.184,-.02,-.95, -.057,-.045,.14,-.014,-.909,
  -.095,-.039,.093,-.007,-.867, -.123,-.032,.045,-.001,-.83, -.133,-.025,.002,.004,-.805, -.126,-.018,-.033,.008,-.801,
  -.116,-.01,-.058,.01,-.823, -.111,-.002,-.078,.01,-.866, -.112,.004,-.101,.011,-.917, -.11,.004,-.134,.013,-.959,
  -.098,-.005,-.173,.015,-.974, -.089,-.02,-.215,.017,-.958, -.1,-.032,-.256,.019,-.912, -.13,-.035,-.296,.022,-.846,
  -.16,-.032,-.33,.023,-.771, -.178,-.027,-.356,.023,-.705, -.183,-.021,-.377,.02,-.661, -.182,-.017,-.397,.018,-.647,
  -.181,-.015,-.422,.018,-.657, -.183,-.012,-.454,.02,-.681, -.191,-.009,-.492,.025,-.706, -.203,-.004,-.528,.029,-.719,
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
