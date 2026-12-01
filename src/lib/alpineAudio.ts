/**
 * Procedural Web Audio API Swiss Alpine Sound Engine
 * Zero external audio assets · Zero network requests · Strictly opt-in (muted by default).
 */

let audioCtx: AudioContext | null = null;
let lastGateSlapMs = 0;
let lastTickMs = 0;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new AudioCtor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/** Crisp FIS start-wand countdown pip (authentic 988 Hz short precision tone). */
export function playStartWand(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(988, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.065, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.095);
}

/** Tactile breakaway slalom gate pole slap + subtle mechanical detent. */
export function playGateSlap(enabled: boolean, isOdd: boolean): void {
  if (!enabled) return;
  const nowPerf = performance.now();
  if (nowPerf - lastGateSlapMs < 130) return;
  lastGateSlapMs = nowPerf;

  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Short pitched polymer pole snap (alternates subtle tone for red/blue turning poles)
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  const startFreq = isOdd ? 390 : 320;
  osc.frequency.setValueAtTime(startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(115, now + 0.042);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.06, now + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.052);
}

/** Whisper-quiet Swiss chronograph escapement tick (for D3 curve/table inspection). */
export function playSplitTick(enabled: boolean): void {
  if (!enabled) return;
  const nowPerf = performance.now();
  if (nowPerf - lastTickMs < 45) return;
  lastTickMs = nowPerf;

  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1480, now);
  osc.frequency.exponentialRampToValueAtTime(720, now + 0.014);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.028, now + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.02);
}

/** Mechanical disclosure latch click (<details> open/close). */
export function playLatchClick(enabled: boolean, isOpen: boolean): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(isOpen ? 520 : 360, now);
  osc.frequency.exponentialRampToValueAtTime(isOpen ? 760 : 210, now + 0.024);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.036, now + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.032);
}

/** Dual-tone FIS photocell finish / PB beam confirmation chime. */
export function playFinishBeam(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const freqs = [880, 1318.5];
  freqs.forEach((f, idx) => {
    const start = now + idx * 0.065;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.055, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.15);
  });
}
