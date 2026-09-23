import type { LocalResult } from '@/db/indexeddb/schemas';

/** Sound + vibration so a volunteer can scan without looking at the screen. */
const KEY = 'ek:scan-sound';
export const soundEnabled = (): boolean => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setSoundEnabled = (on: boolean) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* ignore */ } };

let ctx: AudioContext | null = null;

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine') {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, ctx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.02);
}

export function scanFeedback(result: LocalResult) {
  try {
    const good = result === 'checked_in';
    const warn = result === 'already_checked_in' || result === 'pending_verification';
    navigator.vibrate?.(good ? 60 : warn ? [60, 60, 60] : [200]);
    if (!soundEnabled()) return;
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    if (good) { tone(880, 0, 0.09); tone(1320, 0.09, 0.12); }
    else if (warn) { tone(520, 0, 0.1); tone(520, 0.16, 0.1); }
    else tone(180, 0, 0.35, 'square');
  } catch { /* audio is a nicety, never a failure */ }
}
