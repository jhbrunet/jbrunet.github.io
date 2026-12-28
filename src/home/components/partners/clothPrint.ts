/**
 * Prints a name on the gate's cloth. The lettering is set flat, then laid down in
 * thin upright slices that follow the panel's own edges, so it sags and rises
 * with the cloth. Coordinates are pixels of run-gate.webp (605 × 1334).
 */
const CLOTH = { x: 30, y: 720, width: 520, height: 420 };
const SCALE = 2;
const SLICES = 520;

/** The panel's edges, read off the picture. */
const TOP: Array<[number, number]> = [
  [0, 880], [0.09, 886], [0.2, 883], [0.32, 875], [0.43, 860], [0.54, 834], [0.65, 801], [0.77, 766], [0.88, 740], [1, 728],
];
const BOTTOM: Array<[number, number]> = [
  [0, 1136], [0.13, 1135], [0.32, 1129], [0.52, 1114], [0.72, 1101], [0.85, 1092], [1, 1078],
];
const LEFT = { top: 62, bottom: 36 };
const RIGHT = { top: 492, bottom: 540 };

/** The area lettering may fill, as shares of the cloth. */
const SAFE = { left: 0.075, right: 0.925, top: 0.15, bottom: 0.88 };

const FLAT = { width: 1300, height: 700 };

/** Banner lettering is drawn a little taller than it is typed. */
const STRETCH = 1.22;

/** Clear cloth between two lines, as a share of the font size. */
const LEADING = 0.13;

function edge(points: Array<[number, number]>, u: number): number {
  const next = Math.max(1, points.findIndex(([at]) => at >= u));
  const [fromU, fromY] = points[next - 1];
  const [toU, toY] = points[next];
  return fromY + ((toY - fromY) * (u - fromU)) / (toU - fromU);
}

/** One line, or two when the name has a space and prints larger that way. */
function layouts(name: string): string[][] {
  const words = name.split(/\s+/);
  const all = [[words.join(' ')]];
  for (let i = 1; i < words.length; i += 1) {
    all.push([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
  }
  return all;
}

export function printOnCloth(canvas: HTMLCanvasElement, name: string): void {
  // Drawn large, then brought down to about its size on screen: browsers leave small lettering jagged otherwise.
  const shown = canvas.clientWidth * window.devicePixelRatio * 1.4;
  const shrink = shown ? Math.min(1, shown / (CLOTH.width * SCALE)) : 1;
  canvas.width = Math.round(CLOTH.width * SCALE * shrink);
  canvas.height = Math.round(CLOTH.height * SCALE * shrink);
  const sheet = document.createElement('canvas');
  sheet.width = CLOTH.width * SCALE;
  sheet.height = CLOTH.height * SCALE;
  const screen = canvas.getContext('2d');
  const ctx = sheet.getContext('2d');
  const flat = document.createElement('canvas');
  const type = flat.getContext('2d');
  if (!screen || !ctx || !type || !name) return;

  flat.width = FLAT.width;
  flat.height = FLAT.height;
  const { fontFamily, color } = getComputedStyle(canvas);
  const font = (size: number) => `800 ${size}px ${fontFamily}`;
  type.font = font(100);

  // Lines are measured by their ink, so an accent or a Q's tail always has room.
  const best = layouts(name.toLocaleUpperCase(document.documentElement.lang))
    .map((lines) => {
      const ink = lines.map((line) => type.measureText(line));
      const widest = Math.max(...ink.map((line) => line.width));
      let below = 0;
      const baselines = ink.map((line, i) => {
        const baseline = below + (i && LEADING) + line.actualBoundingBoxAscent / 100;
        below = baseline + line.actualBoundingBoxDescent / 100;
        return baseline;
      });
      const size = Math.min((FLAT.width / widest) * 100, (FLAT.height * 0.98) / STRETCH / below);
      return { lines, size, baselines, height: below };
    })
    .reduce((a, b) => (b.size > a.size * 1.1 ? b : a));

  type.font = font(best.size);
  type.fillStyle = color;
  type.textAlign = 'center';
  type.setTransform(1, 0, 0, STRETCH, 0, (FLAT.height * (1 - STRETCH)) / 2);
  const start = (FLAT.height - best.size * best.height) / 2;
  best.lines.forEach((line, i) => {
    type.fillText(line, FLAT.width / 2, start + best.size * best.baselines[i]);
  });

  /** A point of the flat lettering, on the cloth. */
  const place = (s: number, t: number): [number, number] => {
    const u = SAFE.left + (SAFE.right - SAFE.left) * s;
    const v = SAFE.top + (SAFE.bottom - SAFE.top) * t;
    const top = edge(TOP, u);
    const y = top + (edge(BOTTOM, u) - top) * v;
    const left = LEFT.top + (LEFT.bottom - LEFT.top) * v;
    const right = RIGHT.top + (RIGHT.bottom - RIGHT.top) * v;
    return [(left + (right - left) * u - CLOTH.x) * SCALE, (y - CLOTH.y) * SCALE];
  };

  const step = FLAT.width / SLICES;
  for (let i = 0; i < SLICES; i += 1) {
    const [ax, ay] = place(i / SLICES, 0);
    const [bx, by] = place((i + 1) / SLICES, 0);
    const [cx, cy] = place(i / SLICES, 1);
    ctx.setTransform((bx - ax) / step, (by - ay) / step, (cx - ax) / FLAT.height, (cy - ay) / FLAT.height, ax, ay);
    // Slices overlap by a hair so no seam shows between them.
    const width = Math.min(step + 3, FLAT.width - i * step);
    ctx.drawImage(flat, i * step, 0, width, FLAT.height, 0, 0, width, FLAT.height);
  }
  screen.imageSmoothingQuality = 'high';
  screen.drawImage(sheet, 0, 0, canvas.width, canvas.height);
}
