/**
 * A short chime made with the browser's own audio, so no sound files are needed. Browsers only play sound
 * after the person has used the page, and OBS browser sources do play it. Fails quietly when audio is blocked.
 */
export function playChime(kind: 'gift' | 'purchase' | 'pick' = 'gift') {
  try {
    const Ctx: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes =
      kind === 'purchase' ? [523, 784] : kind === 'pick' ? [659, 784, 988] : [523, 659, 784, 1047];
    const t0 = ctx.currentTime + 0.02;
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, t0 + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.18, t0 + i * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.11 + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + i * 0.11);
      osc.stop(t0 + i * 0.11 + 0.5);
    });
    setTimeout(() => void ctx.close(), 1500);
  } catch {
    /* Sound is a bonus. */
  }
}
