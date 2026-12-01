// Sound: Gen 4 sound effects (Deo's "Gen 4 Sound Effects" pack, see CREDITS.md) through WebAudio, plus a quiet
// synthesized ambience — birdsong by day, crickets at night, rain hiss — so the route never needs a music track.
// The AudioContext starts on the first click or key (browsers block audio before a gesture). M mutes (remembered).

import { settings } from './ui.ts';

const files = import.meta.glob('../assets/sfx/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const URLS: Record<string, string> = {};
for (const [path, url] of Object.entries(files)) URLS[path.replace(/^.*\/(.*)\.mp3$/, '$1')] = url;

export type Sfx =
  | 'click' | 'cursor' | 'cancel' | 'menu' | 'plant' | 'water' | 'tag' | 'relocate' | 'release' | 'grass' | 'dirt'
  | 'ring' | 'hangup' | 'goal' | 'win' | 'start' | 'sun' | 'save';

const VOL: Partial<Record<Sfx, number>> = { grass: 0.25, dirt: 0.3, cursor: 0.5, click: 0.6, ring: 0.7, win: 0.8 };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
/** effects and ambience buses (their volumes come from Settings) */
let sfxBus: GainNode | null = null;
let ambBus: GainNode | null = null;
/** taps the final mix so tests can see that sound really comes out (audioProbe) */
let meter: AnalyserNode | null = null;
const buffers = new Map<string, AudioBuffer>();
let muted = false;
try {
  muted = localStorage.getItem('rr.muted') === '1';
} catch {
  /* storage blocked: sound on */
}
const last = new Map<string, number>();

/** call from a user gesture; safe to call repeatedly */
export function unlockAudio(): void {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : settings.master;
  meter = ctx.createAnalyser();
  meter.fftSize = 2048;
  master.connect(meter).connect(ctx.destination);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = settings.sfx;
  sfxBus.connect(master);
  ambBus = ctx.createGain();
  ambBus.gain.value = settings.ambience;
  ambBus.connect(master);
  for (const [name, url] of Object.entries(URLS))
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((b) => ctx!.decodeAudioData(b))
      .then((buf) => buffers.set(name, buf))
      .catch(() => undefined);
  startAmbience();
}

export function isMuted(): boolean {
  return muted;
}

export function toggleMute(): boolean {
  muted = !muted;
  try {
    localStorage.setItem('rr.muted', muted ? '1' : '0');
  } catch {
    /* not remembered */
  }
  applyVolumes();
  return muted;
}

/** after a Settings change (or mute) */
export function applyVolumes(): void {
  if (!ctx || !master || !sfxBus || !ambBus) return;
  master.gain.setTargetAtTime(muted ? 0 : settings.master, ctx.currentTime, 0.05);
  sfxBus.gain.setTargetAtTime(settings.sfx, ctx.currentTime, 0.05);
  ambBus.gain.setTargetAtTime(settings.ambience, ctx.currentTime, 0.05);
}

/** For tests: plays `name` and reports the context state, how many effects decoded, and the peak level of the mix
 * over the next ~300 ms (0 = silence). */
export async function audioProbe(name: Sfx = 'goal'): Promise<{ state: string; decoded: number; files: number; muted: boolean; peak: number }> {
  const files = Object.keys(URLS).length;
  if (!ctx || !meter) return { state: 'not started', decoded: 0, files, muted, peak: 0 };
  last.delete(name);
  sfx(name, 0);
  const data = new Float32Array(meter.fftSize);
  let peak = 0;
  for (let k = 0; k < 6; k++) {
    await new Promise((r) => setTimeout(r, 50));
    meter.getFloatTimeDomainData(data);
    for (const v of data) peak = Math.max(peak, Math.abs(v));
  }
  return { state: ctx.state, decoded: buffers.size, files, muted, peak: +peak.toFixed(4) };
}

/** one-shot; `gap` (s) stops the same sound stacking up when many things happen in one frame */
export function sfx(name: Sfx, gap = 0.06): void {
  if (!ctx || !sfxBus || muted) return;
  const buf = buffers.get(name);
  const now = ctx.currentTime;
  if (!buf || now - (last.get(name) ?? -1) < gap) return;
  last.set(name, now);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = VOL[name] ?? 0.65;
  src.connect(g).connect(sfxBus);
  src.start();
}

/** a small rising sparkle (evolutions happen often, so this one is synthesized and short) */
export function sparkle(): void {
  if (!ctx || !sfxBus || muted) return;
  const now = ctx.currentTime;
  if (now - (last.get('sparkle') ?? -1) < 0.25) return;
  last.set('sparkle', now);
  [1318, 1760, 2349].forEach((f, i) => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    const t = now + i * 0.07;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.06, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(sfxBus!);
    o.start(t);
    o.stop(t + 0.4);
  });
}

// ---------- ambience ----------
let rainGain: GainNode | null = null;
let amb = { day: 1, night: 0, rain: 0, on: false };
let birdT = 0;
let crickT = 0;

function startAmbience() {
  if (!ctx || !ambBus) return;
  // rain: looped brown-ish noise through a lowpass
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let v = 0;
  for (let i = 0; i < len; i++) {
    v = v * 0.97 + (Math.random() * 2 - 1) * 0.3;
    d[i] = v;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1800;
  rainGain = ctx.createGain();
  rainGain.gain.value = 0;
  src.connect(lp).connect(rainGain).connect(ambBus);
  src.start();
}

function chirp(t0: number) {
  const o = ctx!.createOscillator();
  const g = ctx!.createGain();
  const base = 2600 + Math.random() * 1400;
  const n = 2 + Math.floor(Math.random() * 3);
  o.type = 'sine';
  g.gain.setValueAtTime(0, t0);
  for (let k = 0; k < n; k++) {
    const t = t0 + k * 0.11;
    o.frequency.setValueAtTime(base, t);
    o.frequency.exponentialRampToValueAtTime(base * (1.3 + Math.random() * 0.3), t + 0.07);
    g.gain.linearRampToValueAtTime(0.018, t + 0.01);
    g.gain.linearRampToValueAtTime(0, t + 0.08);
  }
  o.connect(g).connect(ambBus!);
  o.start(t0);
  o.stop(t0 + n * 0.11 + 0.05);
}

function cricket(t0: number) {
  const o = ctx!.createOscillator();
  const g = ctx!.createGain();
  o.type = 'square';
  o.frequency.value = 4300 + Math.random() * 300;
  g.gain.setValueAtTime(0, t0);
  for (let k = 0; k < 3; k++) {
    const t = t0 + k * 0.045;
    g.gain.linearRampToValueAtTime(0.006, t + 0.005);
    g.gain.linearRampToValueAtTime(0, t + 0.03);
  }
  o.connect(g).connect(ambBus!);
  o.start(t0);
  o.stop(t0 + 0.2);
}

/** per frame: `night` 0..1, `rain` 0..1, `on` false on menus / while paused */
export function ambience(dt: number, night: number, rain: number, on: boolean): void {
  amb = { day: 1 - night, night, rain, on };
  if (!ctx || !master || !rainGain) return;
  rainGain.gain.setTargetAtTime(on ? rain * 0.16 : 0, ctx.currentTime, 0.4);
  if (!on || muted) return;
  birdT -= dt;
  crickT -= dt;
  if (birdT <= 0) {
    birdT = 1.2 + Math.random() * 3.5;
    if (Math.random() < amb.day * (1 - rain * 0.8)) chirp(ctx.currentTime + 0.02);
  }
  if (crickT <= 0) {
    crickT = 0.35 + Math.random() * 0.5;
    if (Math.random() < amb.night * (1 - rain)) cricket(ctx.currentTime + 0.02);
  }
}
