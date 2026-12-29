import { clamp, mix, sideOf } from './course';

/** One ski, measured from the point on the snow between the two boots. */
export interface Ski {
  /** Metres to the right and down the hill. */
  x: number;
  z: number;
  /** How far it is tipped onto its edge, radians, positive to the right. */
  roll: number;
}

/** The clip starts this much of a turn before the edges change. */
export const CLIP_LEAD = 60 / 368;

/** The filmed racer's window: metres wide and high, and where the point between the boots lies in it. */
export const CARD = { w: 1600 / 520, h: 1152 / 520, x: 740 / 520, y: (1152 - 1096) / 520 };

/**
 * The boots, measured in the film at even steps through the clip: for the left and then the right one, metres
 * to the right, metres up the picture, and the lean of the shin. The skis are drawn under these.
 */
const BOOTS = [
  -.221,.01,-.593,.221,-.01,-.848, -.21,.007,-.546,.21,-.007,-.796, -.195,.009,-.488,.195,-.009,-.701,
  -.187,.012,-.432,.187,-.012,-.607, -.184,.015,-.361,.184,-.015,-.517, -.182,.015,-.279,.182,-.015,-.429,
  -.179,.012,-.187,.179,-.012,-.342, -.176,.007,-.074,.176,-.007,-.247, -.172,.005,.038,.172,-.005,-.147,
  -.169,.003,.125,.169,-.003,-.045, -.164,.004,.199,.164,-.004,.054, -.155,.006,.279,.155,-.006,.153,
  -.142,.008,.365,.142,-.008,.258, -.132,.007,.463,.132,-.007,.355, -.126,.005,.578,.126,-.005,.46,
  -.121,.005,.691,.121,-.005,.603, -.121,.008,.797,.121,-.008,.744, -.126,.012,.87,.126,-.012,.833,
  -.128,.012,.891,.128,-.012,.888, -.122,.008,.862,.122,-.008,.929, -.113,.005,.83,.113,-.005,.951,
  -.112,.003,.846,.112,-.003,.959, -.117,.005,.869,.117,-.005,.96, -.122,.008,.834,.122,-.008,.96,
  -.127,.012,.796,.127,-.012,.971, -.144,.015,.836,.144,-.015,.995, -.176,.017,.925,.176,-.017,1.017,
  -.216,.014,1.003,.216,-.014,1.018, -.221,.004,1.002,.221,-.004,.958, -.202,-.006,.954,.202,.006,.91,
  -.202,-.009,.927,.202,.009,.909, -.206,-.011,.926,.206,.011,.926, -.207,-.011,.954,.207,.011,.955,
  -.202,-.006,.984,.202,.006,.981, -.19,-.001,.965,.19,.001,.994, -.172,0,.887,.172,-0,.991,
  -.162,0,.85,.162,-0,.971, -.166,-.001,.869,.166,.001,.922, -.181,-.003,.858,.181,.003,.808,
  -.201,-.007,.819,.201,.007,.684, -.212,-.01,.794,.212,.01,.627, -.215,-.012,.795,.215,.012,.624,
  -.214,-.015,.817,.214,.015,.638, -.213,-.017,.834,.213,.017,.642, -.215,-.018,.836,.215,.018,.628,
  -.221,-.015,.846,.221,.015,.614,
];
const PARTS = 6;
const COUNT = BOOTS.length / PARTS;

const bootAt = (row: number, part: number) => BOOTS[row * PARTS + part];

/** Both skis. The film shows a turn to the right; the next one is its mirror image. */
export function skisAt(u: number): [Ski, Ski] {
  // The clip runs across the edge change, so its first part belongs to the turn before.
  const clip = Math.floor(u + CLIP_LEAD);
  const side = sideOf(clip);
  const at = (u + CLIP_LEAD - clip) * COUNT;
  const row = Math.min(COUNT - 1, Math.floor(at));
  const t = at - row;
  const read = (boot: number): Ski => {
    // After the last row comes the first one again, mirrored.
    const value = (part: number, sign: number) =>
      mix(bootAt(row, boot * 3 + part), row + 1 < COUNT ? bootAt(row + 1, boot * 3 + part) : sign * bootAt(0, (1 - boot) * 3 + part), t);
    return {
      x: side * value(0, -1),
      // Higher in the picture is farther down the hill, seen from a low camera.
      z: clamp(value(1, 1) * 4.5, -0.3, 0.3),
      roll: side * clamp(value(2, -1), -1.08, 1.08),
    };
  };
  return side > 0 ? [read(0), read(1)] : [read(1), read(0)];
}
