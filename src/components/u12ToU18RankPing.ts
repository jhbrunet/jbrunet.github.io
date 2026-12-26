/**
 * A small white light that walks the eight rankings in order, first year to last, and pings each one, so the
 * range reads as a graph. It lands, the ranking flashes, it moves on; after the last one it starts again.
 */

interface Spot {
  sx: number;
  sy: number;
  visible: boolean;
}

/** Milliseconds: gliding between two rankings, resting on one, and the breath before the next round */
const GLIDE = 640;
const REST = 260;
const PAUSE = 1100;
const STEP = GLIDE + REST;
const TAIL = 620;
const TAIL_PARTS = 22;
const WHITE = '255, 255, 255';

export class RankPing {
  /** 0..1 per ranking: how brightly it is lit right now */
  readonly flash: Float32Array;
  private route: number[] = [];
  private since = -1;
  private readonly at = { x: 0, y: 0 };

  constructor(count: number) {
    this.flash = new Float32Array(count);
  }

  /** Moves the light. `on` = false parks it, and the next round starts from the first ranking. */
  update(now: number, spots: readonly Spot[], width: number, on: boolean): void {
    this.flash.fill(0);
    if (!on) {
      this.since = -1;
      return;
    }
    const inView = (i: number) => spots[i].visible && spots[i].sx > 6 && spots[i].sx < width - 6;
    let t = now - this.since;
    const last = this.route.length - 1;
    // Narrow screens show part of the range: follow the rankings on screen, and start over if they scroll away
    const target = this.route[Math.min(last, Math.max(0, Math.ceil(t / STEP)))];
    if (this.since < 0 || last < 0 || t > last * STEP + PAUSE || !inView(target)) {
      this.route = spots.map((_, i) => i).filter(inView);
      this.since = now;
      t = 0;
    }
    this.route.forEach((spot, k) => {
      const age = t - k * STEP;
      if (age >= 0) this.flash[spot] = Math.min(1, age / 90) * Math.exp(-Math.max(0, age - 90) / 380);
    });
  }

  /** Where the light is t milliseconds into the round. */
  private locate(t: number, spots: readonly Spot[]): { x: number; y: number } {
    const last = this.route.length - 1;
    const k = Math.min(last, Math.max(0, Math.floor(t / STEP)));
    const a = spots[this.route[k]];
    const b = spots[this.route[Math.min(last, k + 1)]];
    const u = Math.min(1, Math.max(0, (t - k * STEP - REST) / GLIDE));
    const e = u * u * (3 - 2 * u);
    const lift = Math.min(26, Math.hypot(b.sx - a.sx, b.sy - a.sy) * 0.12);
    this.at.x = a.sx + (b.sx - a.sx) * e;
    this.at.y = a.sy + (b.sy - a.sy) * e - Math.sin(e * Math.PI) * lift;
    return this.at;
  }

  /** `shade` is a dark "r, g, b" drawn under the light where the snow itself is white, or null. */
  draw(ctx: CanvasRenderingContext2D, now: number, spots: readonly Spot[], alpha: number, shade: string | null): void {
    if (this.since < 0 || this.route.length === 0 || alpha <= 0.01) return;
    const t = now - this.since;
    const end = (this.route.length - 1) * STEP;
    // Appears on the first ranking, dims away after the last
    const glow = alpha * Math.min(1, t / 160) * (1 - Math.min(1, Math.max(0, (t - end - 420) / 420)));

    // Rings spreading from each ranking just reached
    this.route.forEach((spot, k) => {
      const age = (t - k * STEP) / 900;
      if (age <= 0 || age >= 1) return;
      const { sx, sy } = spots[spot];
      const radius = 4 + 24 * (1 - (1 - age) ** 3);
      const fade = alpha * (1 - age) ** 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      if (shade) {
        ctx.lineWidth = 4;
        ctx.strokeStyle = `rgba(${shade}, ${(fade * 0.6).toFixed(3)})`;
        ctx.stroke();
      }
      ctx.lineWidth = 1.75;
      ctx.strokeStyle = `rgba(${WHITE}, ${(fade * 0.95).toFixed(3)})`;
      ctx.stroke();
    });

    // Tail, thinning out behind the light
    ctx.lineCap = 'round';
    for (const under of shade ? [true, false] : [false]) {
      let { x, y } = this.locate(t, spots);
      for (let i = 1; i <= TAIL_PARTS; i += 1) {
        const back = t - (i / TAIL_PARTS) * TAIL;
        if (back < 0) break;
        const p = this.locate(back, spots);
        const left = 1 - i / TAIL_PARTS;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(p.x, p.y);
        ctx.lineWidth = (under ? 3 : 0.6) + 2.2 * left;
        ctx.strokeStyle = `rgba(${under ? shade : WHITE}, ${(glow * left * (under ? 0.42 : 0.75)).toFixed(3)})`;
        ctx.stroke();
        x = p.x;
        y = p.y;
      }
    }

    // The light itself
    const { x, y } = this.locate(t, spots);
    const halo = ctx.createRadialGradient(x, y, 0, x, y, 15);
    halo.addColorStop(0, `rgba(${shade ?? WHITE}, ${(glow * (shade ? 0.8 : 0.6)).toFixed(3)})`);
    halo.addColorStop(0.35, `rgba(${shade ?? WHITE}, ${(glow * 0.22).toFixed(3)})`);
    halo.addColorStop(1, `rgba(${shade ?? WHITE}, 0)`);
    ctx.fillStyle = halo;
    ctx.fillRect(x - 15, y - 15, 30, 30);
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${WHITE}, ${glow.toFixed(3)})`;
    ctx.fill();
  }
}
