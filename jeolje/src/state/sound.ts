let ctx: AudioContext | null = null;
let enabled = false;

/** 소리를 켜면 재생 중인 음악을 끊지 않도록 ambient로 바꾼다(지원하는 iOS에서만). */
export function setSoundEnabled(on: boolean) {
  enabled = on;
  if (on) {
    const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    try { if (s) s.type = 'ambient'; } catch { /* 지원하지 않는 기기 */ }
  }
}
/** iOS는 손가락 동작 안에서 만들어야 소리가 난다. */
export function primeSound() {
  if (!enabled) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') void ctx.resume();
  } catch { ctx = null; }
}
export function beep() {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  for (const [i, f] of [660, 880].entries()) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime + i * 0.18;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + 0.18);
  }
}
