import type { Backer, GateDesign, Supporter } from '@/home/data/supporters';

/**
 * Turns an entry of supporters.ts into a printed cloth. The art is laid out on a flat sheet, shaded with
 * the folds of the real gate, then hung: the top edge sags between its two corners.
 * The same drawing is used by the moving run and by the still gates.
 */

/** A gate, in metres. A race panel is 75 cm wide; ours are cut larger, so that a logo can be read at speed. */
export const GATE = {
  /** The cloth, from pole to pole, and how tall it is. */
  wide: 1.5,
  tall: 1.02,
  /** From the snow to the cloth's lower edge: high enough to see the skis go by under it. */
  low: 0.82,
  /** Top of the poles. */
  pole: 2.1,
};

const SHEET = { w: 1200, h: 816 };
/** How far the hung edges dip, as shares of the cloth's box. */
const SAG = { top: 0.07, bottom: 0.035 };

export interface GateFaces {
  /** One canvas per lap. Most supporters have one; a club with many backers has several. */
  cloths: HTMLCanvasElement[];
}

export type LoadImage = (src: string) => Promise<HTMLImageElement | null>;

const cache = new Map<string, Promise<HTMLImageElement | null>>();
/** A logo that fails to load is not an error: the gate letters the name instead. */
export const loadImage: LoadImage = (src) => {
  let hit = cache.get(src);
  if (!hit) {
    hit = new Promise((ok) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => ok(null);
      img.src = src;
    });
    cache.set(src, hit);
  }
  return hit;
};

const surface = (w: number, h: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return { canvas, ctx: canvas.getContext('2d')! };
};

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A one-colour mark, tinted and fitted into a box. */
function mark(ctx: CanvasRenderingContext2D, img: HTMLImageElement, color: string, box: Box) {
  const k = Math.min(box.w / img.naturalWidth, box.h / img.naturalHeight);
  const w = img.naturalWidth * k;
  const h = img.naturalHeight * k;
  const tint = surface(w, h);
  tint.ctx.drawImage(img, 0, 0, w, h);
  tint.ctx.globalCompositeOperation = 'source-in';
  tint.ctx.fillStyle = color;
  tint.ctx.fillRect(0, 0, w, h);
  ctx.drawImage(tint.canvas, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2);
}

/** Poster lettering on one or two lines, as large as the box allows. */
function letter(ctx: CanvasRenderingContext2D, text: string, color: string, family: string, box: Box) {
  const words = text.trim().toLocaleUpperCase(document.documentElement.lang || 'en').split(/\s+/);
  const options = [[words.join(' ')]];
  for (let i = 1; i < words.length; i += 1) options.push([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
  ctx.save();
  ctx.font = `800 100px ${family}`;
  const best = options
    .map((lines) => {
      const ink = lines.map((line) => ctx.measureText(line));
      const wide = Math.max(1, ...ink.map((m) => m.width));
      const up = Math.max(...ink.map((m) => m.actualBoundingBoxAscent));
      const down = Math.max(...ink.map((m) => m.actualBoundingBoxDescent));
      const pitch = up + down + 13;
      const tall = pitch * lines.length - 13;
      return { lines, up, pitch, tall, k: Math.min(box.w / wide, box.h / tall) };
    })
    .reduce((a, b) => (b.k > a.k * 1.1 ? b : a));
  ctx.font = `800 ${100 * best.k}px ${family}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  const top = box.y + (box.h - best.tall * best.k) / 2;
  best.lines.forEach((line, i) => ctx.fillText(line, box.x + box.w / 2, top + (best.up + best.pitch * i) * best.k));
  ctx.restore();
}

/** The cube weave of the race mitt, barely there. */
function honeycomb(ctx: CanvasRenderingContext2D) {
  const r = 34;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.17)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let row = 0, y = 0; y < SHEET.h + r; row += 1, y += r * 1.5) {
    for (let x = (row % 2) * r * 0.866; x < SHEET.w + r; x += r * 1.732) {
      for (let i = 0; i < 3; i += 1) {
        const a = Math.PI / 6 + (i * 2 * Math.PI) / 3;
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
    }
  }
  ctx.stroke();
  ctx.restore();
}

async function printMark(
  ctx: CanvasRenderingContext2D,
  who: { name: string; logo?: string },
  color: string,
  family: string,
  box: Box
) {
  const img = who.logo ? await loadImage(who.logo) : null;
  if (img?.naturalWidth) mark(ctx, img, color, box);
  else letter(ctx, who.name, color, family, { x: box.x, w: box.w, y: box.y + box.h * 0.14, h: box.h * 0.72 });
}

/** One company, one mark: straight on the cloth, or on its stripe. */
async function single(ctx: CanvasRenderingContext2D, name: string, gate: GateDesign, family: string) {
  const { w, h } = SHEET;
  const who = { name, logo: gate.logo };
  if (!gate.band) {
    await printMark(ctx, who, gate.ink, family, { x: w * 0.08, y: h * 0.17, w: w * 0.84, h: h * 0.66 });
    return;
  }
  const top = h * 0.24;
  const tall = h * 0.46;
  ctx.fillStyle = gate.band.color;
  ctx.fillRect(0, top, w, tall);
  if (gate.band.edge) {
    ctx.fillStyle = gate.band.edge;
    ctx.fillRect(0, top + tall, w, h * 0.09);
  }
  await printMark(ctx, who, gate.ink, family, { x: w * 0.07, y: top + tall * 0.13, w: w * 0.86, h: tall * 0.74 });
}

interface Plan {
  /** Where the club's own part ends, and how tall its first backer is, as shares of the cloth's height. */
  split: number;
  first: number;
  /** How many of the others there are on each lap, and how far under the split their middle is. */
  lap: number;
  mid: number;
  /** Ways to set them out: so many side by side, each in a box of this size, the rows this far apart. */
  ways: { across: number; w: number; h: number; gap: number }[];
}

const WIDE: Plan = { split: 0.38, first: 0.215, lap: 3, mid: 0.433, ways: [{ across: 2, w: 0.35, h: 0.115, gap: 0.048 }] };
/** On a phone the whole cloth is some 130 pixels wide, so there they come two at a time: side by side, or if they are long one above the other. */
const PHONE: Plan = {
  split: 0.31,
  first: 0.2,
  lap: 2,
  mid: 0.458,
  ways: [
    { across: 1, w: 0.54, h: 0.155, gap: 0.045 },
    { across: 2, w: 0.43, h: 0.21, gap: 0 },
  ],
};
/** A cloth printed narrower than this is for a phone. */
const SMALL = 800;

/** A club and the companies behind it: the club on top, its first backer large, a few more under it on each lap. */
async function club(ctx: CanvasRenderingContext2D, who: Supporter, backers: Backer[], lap: number, plan: Plan, family: string) {
  const { w, h } = SHEET;
  const { gate } = who;
  const split = h * plan.split;
  await printMark(ctx, { name: who.name, logo: gate.logo }, gate.ink, family, { x: w * 0.1, y: h * 0.06, w: w * 0.8, h: split - h * 0.085 });
  ctx.fillStyle = gate.band?.color ?? '#ffffff';
  ctx.fillRect(0, split, w, h - split);
  ctx.fillStyle = gate.band?.edge ?? gate.cloth;
  ctx.fillRect(0, split, w, h * 0.017);
  const [first, ...others] = backers;
  const shown = others.slice(lap * plan.lap, (lap + 1) * plan.lap);
  await printMark(ctx, first, first.color ?? gate.cloth, family, { x: w * 0.13, y: split + h * 0.045, w: w * 0.74, h: h * (shown.length ? plan.first : 0.46) });
  if (!shown.length) return;
  // The way that prints the smallest of them largest. (A lettered name fills its box.)
  const logos = await Promise.all(shown.map(({ logo }) => (logo ? loadImage(logo) : null)));
  const least = (way: Plan['ways'][number]) =>
    Math.min(...logos.map((img) => {
      const long = img?.naturalWidth ? img.naturalWidth / img.naturalHeight : (way.w * w) / (way.h * h);
      return Math.min((way.w * w) ** 2 / long, (way.h * h) ** 2 * long);
    }));
  const way = plan.ways.reduce((a, b) => (least(b) > least(a) ? b : a));
  const cell = (w * 0.92) / way.across;
  const box = { w: w * way.w, h: h * way.h };
  const pitch = box.h + h * way.gap;
  const rows = Math.ceil(shown.length / way.across);
  const top = split + h * plan.mid - (pitch * rows - h * way.gap) / 2;
  for (const [i, backer] of shown.entries()) {
    const row = Math.floor(i / way.across);
    const inRow = Math.min(way.across, shown.length - row * way.across);
    const x = w * 0.04 + ((way.across - inRow) * cell) / 2 + (i % way.across) * cell + (cell - box.w) / 2;
    await printMark(ctx, backer, gate.cloth, family, { x, y: top + row * pitch, ...box });
  }
}

/** Shades the flat sheet with real folds and hangs it between the poles. */
function hang(sheet: HTMLCanvasElement, folds: HTMLImageElement | null, width: number): HTMLCanvasElement {
  const flat = sheet.getContext('2d')!;
  if (folds) {
    flat.globalCompositeOperation = 'multiply';
    flat.drawImage(folds, 0, 0, SHEET.w, SHEET.h);
    // Dark cloth shows its folds as light, not as shade.
    flat.globalCompositeOperation = 'screen';
    flat.globalAlpha = 0.1;
    flat.drawImage(folds, 0, 0, SHEET.w, SHEET.h);
    flat.globalAlpha = 1;
  }
  flat.globalCompositeOperation = 'source-over';
  // The hem: a seam all round, and a darker sleeve where each pole runs through.
  flat.strokeStyle = 'rgba(0,0,0,.16)';
  flat.lineWidth = 3;
  flat.strokeRect(17, 15, SHEET.w - 34, SHEET.h - 30);
  for (const side of [0, 1]) {
    const x = side ? SHEET.w - 52 : 0;
    const g = flat.createLinearGradient(x, 0, x + 52, 0);
    g.addColorStop(0, 'rgba(0,0,0,.2)');
    g.addColorStop(0.5, 'rgba(255,255,255,.12)');
    g.addColorStop(1, 'rgba(0,0,0,.18)');
    flat.fillStyle = g;
    flat.fillRect(x, 0, 52, SHEET.h);
  }
  const height = Math.round((width * GATE.tall) / GATE.wide);
  const { canvas, ctx } = surface(width, height);
  ctx.imageSmoothingQuality = 'high';
  for (let x = 0; x < width; x += 1) {
    const u = (x + 0.5) / width;
    const dip = 4 * u * (1 - u);
    const top = 2 + height * SAG.top * dip;
    const bottom = height - 2 - height * SAG.bottom * (1 - dip);
    ctx.drawImage(sheet, u * SHEET.w - 0.5, 0, Math.max(1, SHEET.w / width), SHEET.h, x, top, 1, bottom - top);
  }
  return canvas;
}

export interface ArtOptions {
  /** Width of the finished cloth, in pixels. */
  width: number;
  /** The poster typeface, as CSS names it. */
  family: string;
}

export async function printSupporter(who: Supporter, { width, family }: ArtOptions): Promise<GateFaces> {
  const folds = await loadImage('/media/supporters/cloth-folds.webp');
  const { backers } = who;
  const plan = width < SMALL ? PHONE : WIDE;
  const laps = backers?.length ? Math.max(1, Math.ceil((backers.length - 1) / plan.lap)) : 1;
  const cloths: HTMLCanvasElement[] = [];
  for (let lap = 0; lap < laps; lap += 1) {
    const { canvas, ctx } = surface(SHEET.w, SHEET.h);
    ctx.fillStyle = who.gate.cloth;
    ctx.fillRect(0, 0, SHEET.w, SHEET.h);
    if (who.gate.pattern === 'hex') honeycomb(ctx);
    if (backers?.length) await club(ctx, who, backers, lap, plan, family);
    else await single(ctx, who.name, who.gate, family);
    cloths.push(hang(canvas, folds, width));
  }
  return { cloths };
}
