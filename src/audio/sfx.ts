/** Tiny procedural sound effects (Web Audio, no assets). */
export type Sfx = 'invade' | 'march' | 'card' | 'flip' | 'clash' | 'win' | 'lose' | 'doom' | 'ui' | 'error' | 'glory';

let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(m: boolean): void {
  muted = m;
}

function audio(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0, slideTo?: number): void {
  const c = audio();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur: number, gain: number, delay = 0): void {
  const c = audio();
  if (!c) return;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(g).connect(c.destination);
  src.start(c.currentTime + delay);
}

export function sfx(kind: Sfx): void {
  switch (kind) {
    case 'invade':
      tone(180, 0.18, 'triangle', 0.18, 0, 90);
      noise(0.08, 0.05);
      break;
    case 'march':
      tone(220, 0.07, 'square', 0.06);
      tone(260, 0.07, 'square', 0.06, 0.09);
      break;
    case 'card':
      noise(0.05, 0.08);
      tone(520, 0.05, 'sine', 0.05);
      break;
    case 'flip':
      noise(0.07, 0.1);
      tone(700, 0.08, 'triangle', 0.06, 0.02, 400);
      break;
    case 'clash':
      noise(0.18, 0.2);
      tone(130, 0.25, 'sawtooth', 0.12, 0, 60);
      break;
    case 'win':
      [523, 659, 784].forEach((f, i) => tone(f, 0.2, 'triangle', 0.12, i * 0.1));
      break;
    case 'lose':
      tone(300, 0.3, 'sawtooth', 0.08, 0, 120);
      break;
    case 'doom':
      tone(70, 0.9, 'sawtooth', 0.2, 0, 35);
      noise(0.7, 0.14);
      break;
    case 'glory':
      tone(880, 0.1, 'sine', 0.08);
      tone(1175, 0.14, 'sine', 0.07, 0.07);
      break;
    case 'error':
      tone(150, 0.12, 'square', 0.07);
      break;
    case 'ui':
      tone(600, 0.04, 'sine', 0.04);
      break;
  }
}
