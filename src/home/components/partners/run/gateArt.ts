import type { Backer, GateDesign, Supporter } from '@/home/data/supporters';

/**
 * Turns an entry of supporters.ts into a printed cloth. The art is laid out on a flat sheet, shaded with
 * the folds of the real gate, then hung: the top edge sags between its two corners.
 * The same drawing is used by the moving run and by the still gates.
 */

/** Everything the run draws for one gate, in shares of the gate's height. The feet stand at y = 1. */
export const GATE = {
  /** Width of the whole gate, poles included, for a height of 1. */
  width: 0.66,
  /** The cloth's box inside it. */
  cloth: { x: 0.02, y: 0.36, w: 0.62, h: 0.44 },
};

/** Where the poles end above the cloth, on the same scale. */
const POLE_TOP = 0.2;

const SHEET = { w: 1200, h: 852 };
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

/** Backers printed under the first one, two by two, on each lap. */
const LAP = 4;

/** A club and the companies behind it: the club on top, its first backer large, four more under it on each lap. */
async function club(ctx: CanvasRenderingContext2D, who: Supporter, backers: Backer[], lap: number, family: string) {
  const { w, h } = SHEET;
  const { gate } = who;
  const split = h * 0.38;
  await printMark(ctx, { name: who.name, logo: gate.logo }, gate.ink, family, { x: w * 0.1, y: h * 0.06, w: w * 0.8, h: split - h * 0.085 });
  ctx.fillStyle = gate.band?.color ?? '#ffffff';
  ctx.fillRect(0, split, w, h - split);
  ctx.fillStyle = gate.band?.edge ?? gate.cloth;
  ctx.fillRect(0, split, w, h * 0.017);
  const [first, ...others] = backers;
  const shown = others.slice(lap * LAP, lap * LAP + LAP);
  await printMark(ctx, first, first.color ?? gate.cloth, family, { x: w * 0.13, y: split + h * 0.045, w: w * 0.74, h: h * (shown.length ? 0.215 : 0.46) });
  const top = split + h * 0.3;
  const cell = { w: (w * 0.92) / 2, h: h * 0.108 };
  const rows = Math.ceil(shown.length / 2);
  for (const [i, backer] of shown.entries()) {
    const row = Math.floor(i / 2);
    const inRow = Math.min(2, shown.length - row * 2);
    const x = w * 0.04 + ((2 - inRow) * cell.w) / 2 + (i % 2) * cell.w;
    const y = top + row * (cell.h + h * 0.05) + (rows === 1 ? cell.h * 0.5 : 0);
    await printMark(ctx, backer, gate.cloth, family, { x: x + cell.w * 0.15, y, w: cell.w * 0.7, h: cell.h });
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
  const height = Math.round((width * GATE.cloth.h) / GATE.cloth.w);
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
  const laps = backers?.length ? Math.max(1, Math.ceil((backers.length - 1) / LAP)) : 1;
  const cloths: HTMLCanvasElement[] = [];
  for (let lap = 0; lap < laps; lap += 1) {
    const { canvas, ctx } = surface(SHEET.w, SHEET.h);
    ctx.fillStyle = who.gate.cloth;
    ctx.fillRect(0, 0, SHEET.w, SHEET.h);
    if (who.gate.pattern === 'hex') honeycomb(ctx);
    if (backers?.length) await club(ctx, who, backers, lap, family);
    else await single(ctx, who.name, who.gate, family);
    cloths.push(hang(canvas, folds, width));
  }
  return { cloths };
}

/** The free gate: a bare grey-white cloth with whatever the visitor typed, or the invitation. */
export async function printBlank(text: string, { width, family }: ArtOptions): Promise<HTMLCanvasElement> {
  const folds = await loadImage('/media/supporters/cloth-folds.webp');
  const { canvas, ctx } = surface(SHEET.w, SHEET.h);
  ctx.fillStyle = '#dfe4ea';
  ctx.fillRect(0, 0, SHEET.w, SHEET.h);
  letter(ctx, text, '#0b3fc4', family, { x: SHEET.w * 0.1, y: SHEET.h * 0.2, w: SHEET.w * 0.8, h: SHEET.h * 0.6 });
  return hang(canvas, folds, width);
}

/** Two poles. A course alternates red and blue. */
export function drawPoles(tone: 'red' | 'blue', height: number): HTMLCanvasElement {
  const { canvas, ctx } = surface(height * GATE.width, height);
  const { cloth } = GATE;
  const ink = tone === 'red' ? ['#7d0f14', '#e0343a', '#ff8a86', '#b81d24'] : ['#0a2a78', '#1f6fe0', '#7fc0ff', '#1550b4'];
  const w = height * 0.019;
  for (const side of [0, 1]) {
    // Behind the cloth's sleeves the pole is straight; above them it leans in a little.
    const inX = (cloth.x + (side ? cloth.w - 0.009 : 0.009)) * height;
    const lean = (side ? -1 : 1) * height * 0.018;
    ctx.save();
    ctx.translate(inX, height);
    ctx.transform(1, 0, -lean / height, 1, 0, 0);
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    [0, 0.3, 0.52, 1].forEach((at, i) => g.addColorStop(at, ink[i]));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -height * (1 - POLE_TOP), w, height * (0.93 - POLE_TOP), w / 2);
    ctx.fill();
    // The hinge near the snow.
    ctx.fillStyle = '#16181c';
    ctx.fillRect(-w * 0.62, -height * 0.075, w * 1.24, height * 0.05);
    ctx.fillStyle = '#f2612c';
    ctx.fillRect(-w * 0.45, -height * 0.03, w * 0.9, height * 0.03);
    ctx.restore();
  }
  return canvas;
}
