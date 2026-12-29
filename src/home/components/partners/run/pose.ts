import { mix, sideOf } from './course';

/** One ski as the film has it, seen from the camera. */
export interface Ski {
  /** Its boot's sole in the picture, from the point between the boots: metres to the right and up. */
  x: number;
  y: number;
  /** Where it points against the line of sight, radians, positive to the right. */
  face: number;
  /** How far it is tipped onto its edge, radians, positive to the right. */
  roll: number;
}

/** The clip starts this much of a turn before the edges change. */
export const CLIP_LEAD = 60 / 368;

/** The filmed racer's window: metres wide and high, and where the point between the boots lies in it. */
export const CARD = { w: 1600 / 520, h: 1152 / 520, x: 740 / 520, y: (1152 - 1096) / 520 };

/**
 * The boots and skis, measured in the film at even steps through the clip. For the left and then the right
 * boot: metres to the right, metres up the picture, and the edge angle that its shin gives. Then the one
 * direction both skis share, read off their tips and tails.
 */
const BOOTS = [
  -.221,.01,-.551,.221,-.01,-.838,-.573, -.21,.007,-.496,.21,-.007,-.783,-.593, -.195,.009,-.428,.195,-.009,-.679,-.616,
  -.187,.012,-.36,.187,-.012,-.573,-.638, -.184,.015,-.27,.184,-.015,-.466,-.652, -.182,.015,-.165,.182,-.015,-.357,-.656,
  -.179,.012,-.048,.179,-.012,-.246,-.65, -.176,.007,.093,.176,-.007,-.127,-.638, -.172,.005,.225,.172,-.005,-.005,-.618,
  -.169,.003,.314,.169,-.003,.112,-.586, -.164,.004,.38,.164,-.004,.215,-.546, -.155,.006,.445,.155,-.006,.308,-.499,
  -.142,.008,.51,.142,-.008,.399,-.445, -.132,.007,.586,.132,-.007,.476,-.39, -.126,.005,.679,.126,-.005,.564,-.345,
  -.121,.005,.779,.121,-.005,.694,-.318, -.121,.008,.879,.121,-.008,.828,-.317, -.126,.012,.949,.126,-.012,.914,-.325,
  -.128,.012,.969,.128,-.012,.967,-.327, -.122,.008,.942,.122,-.008,1.003,-.327, -.113,.005,.91,.113,-.005,1.022,-.321,
  -.112,.003,.92,.112,-.003,1.025,-.305, -.117,.005,.935,.117,-.005,1.019,-.281, -.122,.008,.894,.122,-.008,1.013,-.257,
  -.128,.011,.852,.128,-.011,1.015,-.234, -.148,.013,.89,.148,-.013,1.016,-.207, -.179,.009,.966,.179,-.009,.997,-.168,
  -.199,.002,.999,.199,-.002,.958,-.112, -.201,-.004,.982,.201,.004,.922,-.047, -.2,-.007,.948,.2,.007,.904,.016,
  -.202,-.009,.919,.202,.009,.901,.06, -.206,-.011,.915,.206,.011,.915,.089, -.207,-.011,.939,.207,.011,.941,.123,
  -.202,-.006,.968,.202,.006,.965,.161, -.19,-.001,.946,.19,.001,.976,.199, -.172,0,.864,.172,0,.972,.24,
  -.162,0,.823,.162,0,.95,.281, -.166,-.001,.842,.166,.001,.899,.319, -.181,-.003,.831,.181,.003,.778,.353,
  -.201,-.007,.791,.201,.007,.645,.386, -.212,-.01,.765,.212,.01,.583,.418, -.215,-.012,.767,.215,.012,.58,.448,
  -.214,-.015,.792,.214,.015,.596,.471, -.213,-.017,.813,.213,.017,.602,.495, -.215,-.018,.818,.215,.018,.587,.523,
  -.221,-.015,.832,.221,.015,.573,.552,
];
const PARTS = 7;
const COUNT = BOOTS.length / PARTS;

const at = (row: number, part: number) => BOOTS[row * PARTS + part];

/** Both skis. The film shows a turn to the right; the next one is its mirror image. */
export function skisAt(u: number): [Ski, Ski] {
  // The clip runs across the edge change, so its first part belongs to the turn before.
  const clip = Math.floor(u + CLIP_LEAD);
  const side = sideOf(clip);
  const f = (u + CLIP_LEAD - clip) * COUNT;
  const row = Math.min(COUNT - 1, Math.floor(f));
  // After the last row comes the first one again, mirrored: left is right, and right is left.
  const value = (part: number, twin: number, sign: number) =>
    mix(at(row, part), row + 1 < COUNT ? at(row + 1, part) : sign * at(0, twin), f - row);
  const face = side * value(6, 6, -1);
  const read = (boot: number): Ski => {
    const [mine, other] = [boot * 3, (1 - boot) * 3];
    return { x: side * value(mine, other, -1), y: value(mine + 1, other + 1, 1), face, roll: side * value(mine + 2, other + 2, -1) };
  };
  return side > 0 ? [read(0), read(1)] : [read(1), read(0)];
}
