// Canvas HUD: wooden panels for the Population graph and Food Web, weather widget, ranger status + goals,
// toolbar, tag card and alert toasts. Every clickable thing registers a Button for this frame.

import { DEFS, INCIDENTS, LINES, P, SPECIES, WEB, lineOf } from '../sim/sim.ts';
import type { IncidentId } from '../sim/sim.ts';
import type { Sim, SpeciesId, Weather } from '../sim/sim.ts';
import { img, sprite } from '../../shared/pmd.ts';
import { H, W, pointer, record, safeRect } from './ui.ts';

export { H, W };
export const FONT = '"Pixelify Sans", "Trebuchet MS", system-ui, sans-serif';

export interface Button {
  x: number;
  y: number;
  w: number;
  h: number;
  id: string;
  run: () => void;
  /** reachable with arrow keys / d-pad (menu buttons) */
  nav?: boolean;
}

export type ToolId = 'move' | 'plant' | 'habitat' | 'tag' | 'relocate' | 'weather' | 'reintro';
export type Brush = 'tall' | 'forest' | 'meadow' | 'dirt';

export interface Toast {
  text: string;
  tone: 'warn' | 'bad' | 'good' | 'goal' | 'info';
  t: number;
}

export const C = {
  wood: '#7a4a24',
  woodDark: '#5a3418',
  woodLight: '#a0683a',
  paper: '#f7ead0',
  paperDark: '#ead6ae',
  ink: '#4a2e18',
  inkSoft: '#7a5a3a',
  green: '#4c9a3c',
  red: '#d2503a',
  amber: '#e08a2a',
};

export function font(px: number, bold = true): string {
  return `${bold ? '600 ' : ''}${px}px ${FONT}`;
}

export function panel(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, title?: string): void {
  record({ kind: 'panel', r: { x, y, w, h } });
  g.save();
  g.fillStyle = 'rgba(0,0,0,0.28)';
  rr(g, x + 3, y + 5, w, h, 10);
  g.fill();
  g.fillStyle = C.woodDark;
  rr(g, x, y, w, h, 10);
  g.fill();
  g.fillStyle = C.wood;
  rr(g, x + 3, y + 3, w - 6, h - 6, 8);
  g.fill();
  g.fillStyle = C.paper;
  rr(g, x + 8, y + 8, w - 16, h - 16, 5);
  g.fill();
  if (title) {
    g.fillStyle = C.paperDark;
    rr(g, x + 8, y + 8, w - 16, 26, 5);
    g.fill();
    g.fillStyle = C.ink;
    g.font = font(17);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(title, x + w / 2, y + 22);
  }
  g.restore();
}

export function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, color = C.ink, align: CanvasTextAlign = 'left', bold = true): void {
  g.font = font(px, bold);
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(s, x, y);
  const tw = g.measureText(s).width;
  record({ kind: 'text', s, px, r: { x: align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x, y: y - px * 0.55, w: tw, h: px * 1.1 } });
}

/** how many lines wrap() will use for s */
export function wrapLines(g: CanvasRenderingContext2D, s: string, w: number, px: number, bold = false): number {
  g.font = font(px, bold);
  let n = 1;
  let line = '';
  for (const wd of s.split(' ')) {
    const t = line ? line + ' ' + wd : wd;
    if (g.measureText(t).width > w && line) {
      n++;
      line = wd;
    } else line = t;
  }
  return n;
}

const hovering = (x: number, y: number, w: number, h: number) => pointer.x >= x && pointer.y >= y && pointer.x < x + w && pointer.y < y + h;

export function portrait(g: CanvasRenderingContext2D, id: SpeciesId, x: number, y: number, size: number, alpha = 1): void {
  const e = sprite(id);
  g.save();
  g.globalAlpha *= alpha;
  g.imageSmoothingEnabled = false;
  if (e?.portrait) {
    const im = img(`sprites/${e.portrait}`);
    if (im.complete && im.naturalWidth) {
      g.drawImage(im, x - size / 2, y - size / 2, size, size);
      g.restore();
      return;
    }
  }
  g.fillStyle = DEFS[id].color;
  g.beginPath();
  g.arc(x, y, size / 2.4, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// ---------- icons ----------
export function iconBerry(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.fillStyle = '#3a8a3a';
  g.beginPath();
  g.ellipse(x + s * 0.18, y - s * 0.32, s * 0.22, s * 0.1, -0.5, 0, Math.PI * 2);
  g.fill();
  for (const [dx, dy, c] of [[-0.18, 0, '#d8303c'], [0.16, 0.04, '#7a48d0'], [0, 0.24, '#e8404a']] as const) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x + dx * s, y + dy * s, s * 0.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.fillRect(x + dx * s - s * 0.08, y + dy * s - s * 0.1, s * 0.06, s * 0.06);
  }
}
export function iconLeaf(g: CanvasRenderingContext2D, x: number, y: number, s: number, col = '#4caa3c'): void {
  g.save();
  g.translate(x, y);
  g.rotate(-0.6);
  g.fillStyle = col;
  g.beginPath();
  g.ellipse(0, 0, s * 0.42, s * 0.22, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#2a6a2a';
  g.lineWidth = Math.max(1, s * 0.05);
  g.beginPath();
  g.moveTo(-s * 0.5, 0);
  g.lineTo(s * 0.38, 0);
  g.stroke();
  g.restore();
}
function iconTag(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(-0.6);
  g.fillStyle = '#d8a860';
  g.beginPath();
  g.moveTo(-s * 0.45, -s * 0.2);
  g.lineTo(s * 0.2, -s * 0.2);
  g.lineTo(s * 0.45, 0);
  g.lineTo(s * 0.2, s * 0.2);
  g.lineTo(-s * 0.45, s * 0.2);
  g.closePath();
  g.fill();
  g.strokeStyle = '#8a5a2a';
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(s * 0.22, 0, s * 0.06, 0, Math.PI * 2);
  g.fill();
  g.restore();
}
function iconMove(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.fillStyle = '#5a7ac8';
  for (const [dx, dy, r] of [[-0.15, 0.15, 0], [0.15, -0.15, 0]] as const) {
    g.save();
    g.translate(x + dx * s, y + dy * s);
    g.rotate(r);
    g.beginPath();
    g.ellipse(0, 0, s * 0.12, s * 0.2, 0.3, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.fillStyle = '#3a5aa8';
  g.fillRect(x - s * 0.22, y + s * 0.34, s * 0.14, s * 0.06);
  g.fillRect(x + s * 0.08, y + s * 0.04, s * 0.14, s * 0.06);
}
function iconRelocate(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.fillStyle = '#c87a3a';
  rr(g, x - s * 0.4, y - s * 0.1, s * 0.5, s * 0.42, 3);
  g.fill();
  g.fillStyle = '#a05a28';
  g.fillRect(x - s * 0.4, y - s * 0.1, s * 0.5, s * 0.08);
  g.strokeStyle = '#3a8a4a';
  g.lineWidth = s * 0.08;
  g.beginPath();
  g.moveTo(x - s * 0.1, y);
  g.quadraticCurveTo(x + s * 0.1, y - s * 0.4, x + s * 0.4, y - s * 0.3);
  g.stroke();
  g.fillStyle = '#3a8a4a';
  g.beginPath();
  g.moveTo(x + s * 0.46, y - s * 0.3);
  g.lineTo(x + s * 0.28, y - s * 0.44);
  g.lineTo(x + s * 0.3, y - s * 0.16);
  g.fill();
}
export function iconWeather(g: CanvasRenderingContext2D, w: Weather, x: number, y: number, s: number): void {
  if (w === 'sun') {
    g.strokeStyle = '#f0a020';
    g.lineWidth = s * 0.07;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * s * 0.3, y + Math.sin(a) * s * 0.3);
      g.lineTo(x + Math.cos(a) * s * 0.45, y + Math.sin(a) * s * 0.45);
      g.stroke();
    }
    g.fillStyle = '#ffc83a';
    g.beginPath();
    g.arc(x, y, s * 0.24, 0, Math.PI * 2);
    g.fill();
    return;
  }
  const cy = y - s * 0.08;
  g.fillStyle = w === 'rain' ? '#c4d4ea' : w === 'snow' ? '#e8eef6' : '#d8dee8';
  for (const [dx, dy, r] of [[-0.2, 0.04, 0.17], [0.02, -0.08, 0.22], [0.22, 0.04, 0.16], [0, 0.08, 0.16]] as const) {
    g.beginPath();
    g.arc(x + dx * s, cy + dy * s, r * s, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(80,100,140,0.25)';
  g.fillRect(x - s * 0.36, cy + s * 0.16, s * 0.72, s * 0.04);
  if (w === 'rain') {
    g.fillStyle = '#3a7ad8';
    for (const dx of [-0.2, 0, 0.2]) {
      g.beginPath();
      g.ellipse(x + dx * s, y + s * 0.34, s * 0.05, s * 0.08, 0, 0, Math.PI * 2);
      g.fill();
    }
  } else if (w === 'snow') {
    g.fillStyle = '#9ab8e0';
    for (const dx of [-0.2, 0, 0.2]) g.fillRect(x + dx * s - 2, y + s * 0.3, 4, 4);
  }
}

// ---------- population graph ----------
export function drawPopulation(g: CanvasRenderingContext2D, sim: Sim, x: number, y: number, w: number, h: number, pinned: Set<SpeciesId>, btn: Button[], togglePin: (s: SpeciesId) => void): void {
  panel(g, x, y, w, h, 'Population');
  const gx = x + 40;
  const gy = y + 42;
  const gw = w - 56;
  const gh = 112;
  const hist = sim.history;
  const span = 80;
  const from = Math.max(0, hist.length - span);
  const win = hist.slice(from);
  let max = 10;
  const shown = SPECIES.filter((s) => pinned.size === 0 || pinned.has(s));
  for (const snap of win) for (const s of shown) max = Math.max(max, snap.counts[s]);
  max = Math.ceil(max / 10) * 10;
  // axes
  g.strokeStyle = C.inkSoft;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(gx, gy);
  g.lineTo(gx, gy + gh);
  g.lineTo(gx + gw, gy + gh);
  g.stroke();
  g.strokeStyle = 'rgba(122,90,58,0.18)';
  g.lineWidth = 1;
  for (let k = 1; k <= 2; k++) {
    g.beginPath();
    g.moveTo(gx, gy + gh - (gh * k) / 2);
    g.lineTo(gx + gw, gy + gh - (gh * k) / 2);
    g.stroke();
  }
  text(g, String(max), gx - 6, gy + 2, 12, C.inkSoft, 'right');
  text(g, String(max / 2), gx - 6, gy + gh / 2, 12, C.inkSoft, 'right');
  text(g, '0', gx - 6, gy + gh, 12, C.inkSoft, 'right');
  text(g, `day ${hist.length > 1 ? from + 1 : 1}`, gx, gy + gh + 9, 12, C.inkSoft, 'left', false);
  text(g, `day ${sim.day}`, gx + gw, gy + gh + 9, 12, C.inkSoft, 'right', false);
  // season bands
  for (let i = 0; i < win.length; i++) {
    const day = from + i + 1;
    const season = Math.floor((day - 1) / P.seasonDays) % 4;
    if (season === 3) {
      g.fillStyle = 'rgba(140,170,220,0.13)';
      g.fillRect(gx + (i / Math.max(1, span - 1)) * gw, gy, gw / span + 1, gh);
    }
  }
  const order = [...SPECIES].sort((a, b) => Number(pinned.has(a)) - Number(pinned.has(b)));
  for (const s of order) {
    const hi = pinned.has(s);
    if (pinned.size && !hi) {
      g.globalAlpha = 0.18;
      g.lineWidth = 1.5;
    } else {
      g.globalAlpha = 1;
      g.lineWidth = hi ? 3 : 2;
    }
    g.strokeStyle = DEFS[s].color;
    g.beginPath();
    win.forEach((snap, i) => {
      const px = gx + (i / Math.max(1, span - 1)) * gw;
      const py = gy + gh - (Math.min(max, snap.counts[s]) / max) * gh;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    });
    g.stroke();
    if (hi && win.length) {
      const i = win.length - 1;
      const px = gx + (i / Math.max(1, span - 1)) * gw;
      const py = gy + gh - (Math.min(max, win[i].counts[s]) / max) * gh;
      g.fillStyle = DEFS[s].color;
      g.beginPath();
      g.arc(px, py, 4, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;
  // chips
  const c = sim.counts();
  const cw = (w - 24) / 6;
  SPECIES.forEach((s, i) => {
    const cx = x + 12 + (i % 6) * cw;
    const cy = y + 172 + Math.floor(i / 6) * 30;
    const on = pinned.has(s);
    g.fillStyle = on ? DEFS[s].color : 'rgba(122,90,58,0.12)';
    rr(g, cx + 1, cy, cw - 3, 27, 6);
    g.fill();
    if (c[s] === 0) g.globalAlpha = 0.4;
    portrait(g, s, cx + 13, cy + 13, 22);
    g.globalAlpha = 1;
    text(g, String(c[s]), cx + cw - 7, cy + 14, 14, on ? '#fff' : c[s] === 0 ? C.red : C.ink, 'right');
    btn.push({ x: cx, y: cy, w: cw - 2, h: 27, id: 'pin-' + s, run: () => togglePin(s) });
  });
  text(g, pinned.size ? 'click chips to pin / unpin' : 'click a chip to pin a species', x + w / 2, y + h - 15, 12, C.inkSoft, 'center', false);
}

// ---------- food web ----------
const WEB_POS: Record<string, [number, number]> = {
  fearow: [0.5, 0.1],
  pidgey: [0.14, 0.34], spearow: [0.38, 0.34], hoothoot: [0.62, 0.34], ekans: [0.86, 0.34],
  caterpie: [0.08, 0.6], metapod: [0.25, 0.6], butterfree: [0.42, 0.6], weedle: [0.58, 0.6], rattata: [0.75, 0.6], sentret: [0.92, 0.6],
  leaves: [0.24, 0.88], oddish: [0.5, 0.88], berries: [0.78, 0.88],
};

export function drawFoodWeb(g: CanvasRenderingContext2D, sim: Sim, x: number, y: number, w: number, h: number, mouse: { x: number; y: number }, btn: Button[], togglePin: (s: SpeciesId) => void): void {
  panel(g, x, y, w, h, 'Food Web');
  const ix = x + 16;
  const iy = y + 40;
  const iw = w - 32;
  const ih = h - 58;
  const pos = (k: string): [number, number] => [ix + WEB_POS[k][0] * iw, iy + WEB_POS[k][1] * ih];
  const c = sim.counts();
  const hist = sim.history;
  const before = hist[Math.max(0, hist.length - 8)].counts;
  // hovered node
  let hover: string | null = null;
  for (const k of Object.keys(WEB_POS)) {
    const [px, py] = pos(k);
    if (Math.hypot(mouse.x - px, mouse.y - py) < 16) hover = k;
  }
  const alive = (k: string) => (k === 'leaves' ? sim.leafCover() > 0.05 : k === 'berries' ? sim.berryCount() > 2 : c[k as SpeciesId] > 0);
  const arrow = (a: string, b: string, col: string, dashed: boolean, lw: number) => {
    const [x1, y1] = pos(a);
    const [x2, y2] = pos(b);
    const d = Math.hypot(x2 - x1, y2 - y1);
    const ux = (x2 - x1) / d;
    const uy = (y2 - y1) / d;
    const sx = x1 + ux * 15;
    const sy = y1 + uy * 15;
    const ex = x2 - ux * 17;
    const ey = y2 - uy * 17;
    g.strokeStyle = col;
    g.fillStyle = col;
    g.lineWidth = lw;
    g.setLineDash(dashed ? [3, 3] : []);
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(ex, ey);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(ex, ey);
    g.lineTo(ex - ux * 7 - uy * 4, ey - uy * 7 + ux * 4);
    g.lineTo(ex - ux * 7 + uy * 4, ey - uy * 7 - ux * 4);
    g.fill();
  };
  for (const [food, eater] of WEB) {
    const on = !hover || hover === food || hover === eater;
    const live = alive(food) && alive(eater);
    const plant = food === 'leaves' || food === 'berries';
    const col = plant ? `rgba(76,154,60,${on ? (live ? 0.85 : 0.25) : 0.08})` : `rgba(210,80,58,${on ? (live ? 0.85 : 0.25) : 0.08})`;
    arrow(food, eater, col, false, on && hover ? 2.2 : 1.4);
  }
  for (const [a, b] of [['caterpie', 'metapod'], ['metapod', 'butterfree'], ['spearow', 'fearow'], ['oddish', 'leaves']] as const) {
    const on = !hover || hover === a || hover === b;
    arrow(a, b, `rgba(90,110,160,${on ? 0.6 : 0.1})`, true, 1.4);
  }
  // nodes
  for (const k of Object.keys(WEB_POS)) {
    const [px, py] = pos(k);
    const isSp = k !== 'leaves' && k !== 'berries';
    let ring = C.green;
    if (isSp) {
      const s = k as SpeciesId;
      if (c[s] === 0) ring = '#9a9a9a';
      else if (c[s] < before[s] * 0.65) ring = C.red;
      else if (c[s] > before[s] * 1.4 && c[s] > 6) ring = C.amber;
    } else if (!alive(k)) ring = '#9a9a9a';
    g.fillStyle = '#fffaf0';
    g.beginPath();
    g.arc(px, py, 15, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = ring;
    g.lineWidth = hover === k ? 3.5 : 2.5;
    g.stroke();
    if (k === 'leaves') iconLeaf(g, px, py, 24);
    else if (k === 'berries') iconBerry(g, px, py, 24);
    else portrait(g, k as SpeciesId, px, py, 26, c[k as SpeciesId] === 0 ? 0.35 : 1);
    if (ring === C.red || ring === C.amber) {
      // falling / booming: an arrow badge, so the state never rests on hue alone
      const up = ring === C.amber;
      g.fillStyle = ring;
      g.strokeStyle = '#fffaf0';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(px + 11, py - 11, 6.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#fff';
      g.beginPath();
      g.moveTo(px + 11, py - 11 + (up ? -4 : 4));
      g.lineTo(px + 7, py - 11 + (up ? 2 : -2));
      g.lineTo(px + 15, py - 11 + (up ? 2 : -2));
      g.closePath();
      g.fill();
    }
    if (isSp && c[k as SpeciesId] === 0) {
      g.strokeStyle = C.red;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(px - 8, py - 8);
      g.lineTo(px + 8, py + 8);
      g.moveTo(px + 8, py - 8);
      g.lineTo(px - 8, py + 8);
      g.stroke();
    }
    if (isSp) btn.push({ x: px - 15, y: py - 15, w: 30, h: 30, id: 'web-' + k, run: () => togglePin(k as SpeciesId) });
  }
  if (hover) {
    const label = hover === 'leaves' ? `Leaves - cover ${Math.round(sim.leafCover() * 100)}%`
      : hover === 'berries' ? `Berries - ${Math.round(sim.berryCount())} on bushes`
      : `${DEFS[hover as SpeciesId].name}: ${c[hover as SpeciesId]}  (food ${Math.round(sim.sat[hover as SpeciesId] * 100)}%)`;
    text(g, label, x + w / 2, y + h - 14, 12, C.ink, 'center');
  } else text(g, 'arrows point from food to eater', x + w / 2, y + h - 14, 12, C.inkSoft, 'center', false);
}

// ---------- top bar + station ----------
export function timeName(tod: number): string {
  return tod < 0.08 ? 'Dawn' : tod < 0.35 ? 'Morning' : tod < 0.62 ? 'Afternoon' : tod < 0.75 ? 'Evening' : 'Night';
}

export const TOPBAR_H = 44;

function gradeColor(grade: string): string {
  return grade === 'A' ? '#3a9a3a' : grade === 'B' ? '#7aaa2a' : grade === 'C' ? '#c8901a' : grade === 'D' ? '#d8702a' : '#c8402a';
}

/** The one docked strip across the top of the safe zone: date and weather, time speed, Ranger Points, Route
 * Health, species lines and the Ranger Year bar. Returns the year bar's rect (the tutorial points at it). */
export function drawTopBar(
  g: CanvasRenderingContext2D, sim: Sim, x: number, y: number, w: number, tod: number, speed: number, paused: boolean, btn: Button[],
  setSpeed: (s: number) => void, togglePause: () => void,
): { x: number; y: number; w: number; h: number } {
  const h = TOPBAR_H;
  panel(g, x, y, w, h);
  const cy = y + h / 2;
  let cx = x + 16;
  const sep = () => {
    g.fillStyle = 'rgba(122,90,58,0.25)';
    g.fillRect(cx, y + 12, 2, h - 24);
    cx += 14;
  };
  g.font = font(20);
  text(g, 'Route Ranger', cx, cy + 1, 20, C.wood);
  cx += g.measureText('Route Ranger').width + 14;
  sep();
  iconWeather(g, sim.weather, cx + 13, cy, 28);
  cx += 32;
  const wname = { sun: 'Sunny', rain: 'Rain', cloudy: 'Cloudy', snow: 'Snow' }[sim.weather];
  const date = `Day ${sim.day}, ${sim.season}`;
  text(g, date, cx, cy - 7, 14, C.ink);
  text(g, `${wname} - ${timeName(tod)}`, cx, cy + 9, 12, C.inkSoft, 'left', false);
  g.font = font(14);
  cx += Math.max(g.measureText(date).width, 110) + 14;
  sep();
  ['II', '1x', '2x', '4x'].forEach((l, i) => {
    const on = i === 0 ? paused : !paused && speed === [0, 1, 2, 4][i];
    const bx = cx + i * 42;
    const hot = hovering(bx, y + 9, 38, 26);
    g.fillStyle = on ? C.wood : hot ? '#f2dfb8' : C.paperDark;
    rr(g, bx, y + 9, 38, 26, 5);
    g.fill();
    text(g, l, bx + 19, cy, 13, on ? '#fff' : C.ink, 'center');
    btn.push({ x: bx, y: y + 9, w: 38, h: 26, id: 'speed' + i, run: () => (i === 0 ? togglePause() : setSpeed([0, 1, 2, 4][i])) });
  });
  cx += 4 * 42 + 6;
  sep();
  const pts = String(sim.points);
  text(g, pts, cx, cy - 6, 18, C.ink);
  g.font = font(18);
  const pw = g.measureText(pts).width;
  text(g, 'RP', cx + pw + 5, cy - 5, 12, C.inkSoft, 'left', false);
  text(g, `+${sim.pointsToday}/day`, cx, cy + 11, 12, C.green);
  cx += Math.max(pw + 26, 66) + 10;
  sep();
  const grade = sim.grade();
  text(g, 'Health', cx, cy, 12, C.inkSoft, 'left', false);
  g.font = font(12, false);
  cx += g.measureText('Health').width + 6;
  g.fillStyle = gradeColor(grade);
  rr(g, cx, y + 9, 30, 26, 6);
  g.fill();
  text(g, grade, cx + 15, cy + 1, 18, '#fff', 'center');
  cx += 42;
  sep();
  const lines = sim.linesAlive();
  const lineTxt = `${lines}/${LINES.length} lines`;
  text(g, lineTxt, cx, cy, 13, lines < LINES.length ? C.red : C.green);
  g.font = font(13);
  cx += g.measureText(lineTxt).width + 14;
  sep();
  // the Ranger Year bar takes what is left
  const yr = { x: cx, y: y + 4, w: x + w - 14 - cx, h: h - 8 };
  const yearDone = sim.day > P.yearDays;
  if (!sim.campaign || yearDone) {
    text(g, sim.campaign ? 'The year is over - free play' : 'Free play - no crises, no end', cx, cy, 12, C.inkSoft, 'left', false);
    return yr;
  }
  const left = Math.max(0, P.yearDays + 1 - sim.day);
  const label = `${left} day${left === 1 ? '' : 's'} left`;
  text(g, label, cx, cy, 12, C.inkSoft, 'left', false);
  g.font = font(12, false);
  const bx = cx + g.measureText(label).width + 10;
  const bw = x + w - 16 - bx;
  const by = cy;
  const cols = ['#9ad86a', '#f2c84a', '#e0904a', '#a8c8ec'];
  for (let k = 0; k < 4; k++) {
    g.fillStyle = cols[k];
    g.fillRect(bx + (k * bw) / 4, by, bw / 4 - 2, 9);
  }
  const f = Math.min(1, (sim.day - 1) / P.yearDays);
  g.fillStyle = 'rgba(74,46,24,0.3)';
  g.fillRect(bx + f * bw, by, bw * (1 - f), 9);
  for (const id of Object.keys(INCIDENTS) as IncidentId[]) {
    const px = bx + ((sim.incidentDays[id] - 1) / P.yearDays) * bw;
    g.fillStyle = sim.incidentsSeen.includes(id) ? INC_COLOR[id] : '#fffaf0';
    g.strokeStyle = C.woodDark;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(px, by - 1);
    g.lineTo(px - 5, by - 9);
    g.lineTo(px + 5, by - 9);
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.fillStyle = '#fff';
  g.fillRect(bx + f * bw - 1, by - 3, 3, 15);
  return yr;
}

/** Ranger Station window body: the current goal, the rescue task and the route's biodiversity. */
export const STATION_H = 150;
export function drawStation(g: CanvasRenderingContext2D, sim: Sim, x: number, y: number, w: number): void {
  panel(g, x, y, w, STATION_H, 'Ranger Station');
  const { H: sh, alive } = sim.shannon();
  text(g, `Biodiversity H ${sh.toFixed(2)} - ${alive}/12 species`, x + 18, y + 48, 12, C.ink, 'left', false);
  g.fillStyle = 'rgba(122,90,58,0.2)';
  rr(g, x + 18, y + 58, w - 36, 7, 3);
  g.fill();
  g.fillStyle = gradeColor(sim.grade());
  rr(g, x + 18, y + 58, (w - 36) * sim.healthNow, 7, 3);
  g.fill();
  const goal = sim.goal;
  text(g, goal ? 'Goal' : 'All goals done!', x + 18, y + 80, 13, C.wood);
  if (goal) wrap(g, goal.text + (goal.progress() ? `  (${goal.progress()})` : ''), x + 54, y + 80, w - 72, 12, 14);
  if (sim.rescue) {
    text(g, 'Task', x + 18, y + 116, 12, C.red);
    wrap(g, `${sim.rescue.text} (${sim.rescue.progress()})`, x + 54, y + 116, w - 72, 12, 14);
  }
}

export function wrap(g: CanvasRenderingContext2D, s: string, x: number, y: number, w: number, px: number, lh: number, color = C.ink, bold = false): number {
  g.font = font(px, bold);
  const words = s.split(' ');
  let line = '';
  let yy = y;
  for (const wd of words) {
    const t = line ? line + ' ' + wd : wd;
    if (g.measureText(t).width > w && line) {
      text(g, line, x, yy, px, color, 'left', bold);
      line = wd;
      yy += lh;
    } else line = t;
  }
  if (line) text(g, line, x, yy, px, color, 'left', bold);
  return yy + lh;
}

// ---------- toolbar ----------
export const TOOLS: { id: ToolId; label: string; key: string }[] = [
  { id: 'move', label: 'Walk', key: '1' },
  { id: 'plant', label: 'Berries', key: '2' },
  { id: 'habitat', label: 'Habitat', key: '3' },
  { id: 'tag', label: 'Tag', key: '4' },
  { id: 'relocate', label: 'Relocate', key: '5' },
  { id: 'weather', label: 'Weather', key: '6' },
  { id: 'reintro', label: 'Reintroduce', key: '7' },
];

/** toolbar geometry, bottom-centre of the safe zone (main.ts uses it to keep map clicks off the bar) */
export const BAR = { bw: 88, h: 104, w: 0, x: 0, y: H - 104 };
BAR.w = TOOLS.length * BAR.bw + 24;
BAR.x = (W - BAR.w) / 2;
export function placeBar(): void {
  const S = safeRect();
  BAR.y = S.y + S.h - BAR.h;
}

function iconBall(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  const r = s * 0.3;
  g.fillStyle = '#e84848';
  g.beginPath();
  g.arc(x, y + 4, r, Math.PI, 0);
  g.fill();
  g.fillStyle = '#f6f2ea';
  g.beginPath();
  g.arc(x, y + 4, r, 0, Math.PI);
  g.fill();
  g.strokeStyle = '#3a2a2a';
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(x, y + 4, r, 0, Math.PI * 2);
  g.moveTo(x - r, y + 4);
  g.lineTo(x + r, y + 4);
  g.stroke();
  g.fillStyle = '#f6f2ea';
  g.beginPath();
  g.arc(x, y + 4, r * 0.3, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  // two little hearts popping out: a pair going home
  g.fillStyle = '#ff7a9a';
  for (const [dx, dy] of [[-0.32, -0.5], [0.3, -0.62]] as const) {
    const hx = x + dx * s;
    const hy = y + dy * s;
    g.beginPath();
    g.arc(hx - 2.5, hy, 3, 0, Math.PI * 2);
    g.arc(hx + 2.5, hy, 3, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(hx - 5.5, hy + 1);
    g.lineTo(hx, hy + 7);
    g.lineTo(hx + 5.5, hy + 1);
    g.fill();
  }
}

export function drawToolbar(
  g: CanvasRenderingContext2D, sim: Sim, tool: ToolId, brush: Brush, btn: Button[], setTool: (t: ToolId) => void, setBrush: (b: Brush) => void,
  doWeather: (w: Weather) => void, doReintro: (l: SpeciesId) => void, band: Band = { x0: 0, x1: W },
): void {
  const bw = BAR.bw;
  const total = BAR.w;
  const x0 = BAR.x;
  const y0 = BAR.y;
  panel(g, x0, y0, total, BAR.h);
  TOOLS.forEach((t, i) => {
    const bx = x0 + 12 + i * bw;
    const by = y0 + 10;
    const on = tool === t.id;
    const hot = !on && hovering(bx, by, bw, 92);
    g.fillStyle = on ? '#ffe7a8' : hot ? '#fbecc8' : '#f2dfb8';
    rr(g, bx + 4, by + 2 - (hot ? 2 : 0), bw - 8, 66, 8);
    g.fill();
    g.strokeStyle = on ? C.amber : hot ? C.woodLight : '#c8a878';
    g.lineWidth = on ? 3 : 2;
    g.stroke();
    const cx = bx + bw / 2;
    const cy = by + 34;
    if (t.id === 'plant') iconBerry(g, cx, cy, 40);
    else if (t.id === 'habitat') iconLeaf(g, cx, cy, 44);
    else if (t.id === 'tag') iconTag(g, cx, cy, 44);
    else if (t.id === 'weather') iconWeather(g, 'rain', cx, cy - 2, 46);
    else if (t.id === 'move') iconMove(g, cx, cy, 40);
    else if (t.id === 'reintro') iconBall(g, cx, cy, 44);
    else iconRelocate(g, cx, cy, 44);
    text(g, t.key, bx + 12, by + 13, 12, C.inkSoft, 'left');
    text(g, t.label, cx, by + 82, 12, C.ink, 'center');
    btn.push({ x: bx, y: by, w: bw, h: 92, id: 'tool-' + t.id, run: () => setTool(t.id) });
  });
  // sub-options
  if (tool === 'reintro') {
    drawReintro(g, sim, y0, btn, doReintro, band);
    return;
  }
  if (tool === 'habitat' || tool === 'weather' || tool === 'plant' || tool === 'relocate' || tool === 'tag') {
    const opts: { id: string; label: string; on: boolean; run: () => void; note?: string }[] =
      tool === 'habitat'
        ? (['tall', 'forest', 'meadow', 'dirt'] as Brush[]).map((b) => ({
            id: b, label: { tall: 'Tall Grass', forest: 'Forest', meadow: 'Meadow', dirt: 'Clear' }[b], on: brush === b, run: () => setBrush(b),
          }))
        : tool === 'weather'
          ? (['rain', 'sun'] as Weather[]).map((w) => ({ id: w, label: w === 'rain' ? 'Call Rain' : 'Call Sun', on: false, run: () => doWeather(w) }))
          : [];
    const note = tool === 'habitat' ? `${P.habitatCost} RP per tile - click or drag on the map`
      : tool === 'weather' ? (sim.weatherCooldown > 0 ? `recharging: ${sim.weatherCooldown} days` : `${P.weatherCost} RP - lasts 3 days, then recharges`)
      : tool === 'relocate' ? `${P.relocateCost} RP - click a Pokemon to move it off the route`
      : tool === 'tag' ? 'click a Pokemon to follow its life'
      : `${P.plantCost} RP per bush - click a grass tile`;
    const ow = 116;
    const tw = Math.max(opts.length * (ow + 6) + 12, 340);
    const ox = inBand(band, tw);
    const oy = y0 - (opts.length ? 66 : 34);
    g.fillStyle = 'rgba(58,32,14,0.88)';
    rr(g, ox, oy, tw, opts.length ? 60 : 28, 8);
    g.fill();
    record({ kind: 'panel', r: { x: ox, y: oy, w: tw, h: opts.length ? 60 : 28 } });
    opts.forEach((o, i) => {
      const bx = ox + 8 + i * (ow + 6) + (tw - 12 - opts.length * (ow + 6)) / 2;
      const by = oy + 6;
      const dis = tool === 'weather' && sim.weatherCooldown > 0;
      g.fillStyle = o.on ? '#ffe7a8' : dis ? '#8a7a68' : hovering(bx, by, ow, 28) ? '#fbecc8' : '#f2dfb8';
      rr(g, bx, by, ow, 28, 6);
      g.fill();
      if (tool === 'habitat') {
        const sw = { tall: '#46a446', forest: '#237436', meadow: '#86cc62', dirt: '#a07e52' }[o.id as Brush];
        g.fillStyle = sw;
        g.fillRect(bx + 8, by + 7, 12, 12);
      }
      text(g, o.label, bx + ow / 2 + (tool === 'habitat' ? 8 : 0), by + 14, 13, C.ink, 'center');
      btn.push({ x: bx, y: by, w: ow, h: 28, id: 'opt-' + o.id, run: o.run });
    });
    text(g, note, ox + tw / 2, oy + (opts.length ? 46 : 14), 12, '#f7ead0', 'center', false);
  }
}

/** Reintroduce: one chip per evolution line; a line down to 2 or fewer can get a pair back */
function drawReintro(g: CanvasRenderingContext2D, sim: Sim, y0: number, btn: Button[], doReintro: (l: SpeciesId) => void, band: Band): void {
  // chips narrow down to fit between whatever windows sit low on either side
  const cw = Math.max(48, Math.min(64, Math.floor((band.x1 - band.x0 - 16) / LINES.length) - 4));
  const tw = LINES.length * (cw + 4) + 16;
  const ox = inBand(band, tw);
  const oy = y0 - 92;
  g.fillStyle = 'rgba(58,32,14,0.9)';
  rr(g, ox, oy, tw, 86, 8);
  g.fill();
  record({ kind: 'panel', r: { x: ox, y: oy, w: tw, h: 86 } });
  LINES.forEach((l, i) => {
    const bx = ox + 8 + i * (cw + 4);
    const by = oy + 6;
    const n = sim.lineCount(l);
    const ok = !sim.reintroduceCheck(l);
    const low = n <= 2;
    g.fillStyle = ok ? (hovering(bx, by, cw, 54) ? '#fff2c8' : '#ffe7a8') : low ? '#d8c4a0' : '#8a7a68';
    rr(g, bx, by, cw, 54, 6);
    g.fill();
    if (low) {
      g.strokeStyle = n === 0 ? C.red : C.amber;
      g.lineWidth = 2;
      g.stroke();
    }
    portrait(g, l, bx + cw / 2, by + 22, 34, n ? 1 : 0.45);
    text(g, String(n), bx + cw / 2, by + 46, 13, n === 0 ? C.red : C.ink, 'center');
    btn.push({ x: bx, y: by, w: cw, h: 54, id: 'reintro-' + l, run: () => doReintro(l) });
  });
  const note = sim.reintroCooldown > 0 ? `Ranger Station busy: ${sim.reintroCooldown} days`
    : `${P.reintroCost} RP - brings a pair back to a line that is down to 2 or fewer`;
  text(g, note, ox + tw / 2, oy + 73, 12, '#f7ead0', 'center', false);
}

const INC_COLOR: Record<IncidentId, string> = { outbreak: '#6aa83a', heatwave: '#e07a1a', flock: '#c8402c', freeze: '#4a88c8' };

/** Crisis window body: the running incident and what to do about it. Returns its height. */
export function crisisHeight(g: CanvasRenderingContext2D, sim: Sim, w: number): number {
  const inc = sim.incident;
  return inc ? 50 + wrapLines(g, INCIDENTS[inc.id].tip, w - 36, 13, true) * 16 : 0;
}
export function drawCrisis(g: CanvasRenderingContext2D, sim: Sim, x: number, y: number, w: number): void {
  const inc = sim.incident;
  if (!inc) return;
  const def = INCIDENTS[inc.id];
  const left = inc.until - sim.day + 1;
  const h = crisisHeight(g, sim, w);
  panel(g, x, y, w, h, `${def.name}${def.days > 1 ? ` - ${left} day${left === 1 ? '' : 's'} left` : ''}`);
  g.fillStyle = INC_COLOR[inc.id];
  g.fillRect(x + 8, y + 34, w - 16, 4);
  wrap(g, def.tip, x + 18, y + 50, w - 36, 13, 16, C.ink, true);
}

/** title-bar affordances on a movable window: a grip on the left, a fold chevron on the right */
export function windowChrome(g: CanvasRenderingContext2D, x: number, y: number, w: number, collapsed: boolean, hot: boolean): void {
  g.fillStyle = hot ? C.wood : 'rgba(122,90,58,0.45)';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) g.fillRect(x + 16 + c * 5, y + 15 + r * 5, 2.5, 2.5);
  const cx = x + w - 24;
  const cy = y + 21;
  g.fillStyle = hot ? C.wood : C.inkSoft;
  g.beginPath();
  if (collapsed) {
    g.moveTo(cx - 3, cy - 6);
    g.lineTo(cx + 4, cy);
    g.lineTo(cx - 3, cy + 6);
  } else {
    g.moveTo(cx - 6, cy - 3);
    g.lineTo(cx + 6, cy - 3);
    g.lineTo(cx, cy + 4);
  }
  g.closePath();
  g.fill();
}

/** the free strip above the toolbar, between windows that sit low on the left and right */
export interface Band {
  x0: number;
  x1: number;
}
/** left edge for something tw wide: centred on the screen if it fits there, else centred in the band */
function inBand(b: Band, tw: number): number {
  const c = (W - tw) / 2;
  if (c >= b.x0 && c + tw <= b.x1) return c;
  return Math.max(b.x0, Math.min(b.x1 - tw, (b.x0 + b.x1 - tw) / 2));
}

// ---------- toasts ----------
/** alert toasts, stacked above the toolbar inside the free band (long ones step down a size or two to fit) */
export function drawToasts(g: CanvasRenderingContext2D, toasts: Toast[], tool: ToolId, band: Band = { x0: 0, x1: W }): void {
  const base = BAR.y + 104 - (tool === 'reintro' ? 244 : tool === 'habitat' || tool === 'weather' ? 220 : tool === 'move' ? 126 : 184);
  const vis = toasts.slice(-3);
  vis.forEach((t, i) => {
    const y = base - (vis.length - 1 - i) * 44;
    const a = Math.min(1, t.t * 5, (5 - t.t) * 2);
    if (a <= 0) return;
    g.save();
    g.globalAlpha = a;
    let px = 18;
    g.font = font(px);
    while (px > 13 && g.measureText(t.text).width + 74 > band.x1 - band.x0) g.font = font(--px);
    const tw = g.measureText(t.text).width + 74;
    const x = inBand(band, tw);
    const col = t.tone === 'bad' ? '#b8382a' : t.tone === 'warn' ? '#d8742a' : t.tone === 'goal' ? '#3a8a3a' : t.tone === 'good' ? '#4a8ac8' : '#7a5a3a';
    g.fillStyle = 'rgba(0,0,0,0.3)';
    rr(g, x + 2, y + 4, tw, 38, 9);
    g.fill();
    g.fillStyle = '#5a2a10';
    rr(g, x - 2, y - 2, tw + 4, 42, 10);
    g.fill();
    g.fillStyle = col;
    rr(g, x, y, tw, 38, 8);
    g.fill();
    // icon
    const ix = x + 26;
    const iy = y + 19;
    if (t.tone === 'warn' || t.tone === 'bad') {
      g.fillStyle = '#ffd84a';
      g.beginPath();
      g.moveTo(ix, iy - 12);
      g.lineTo(ix + 13, iy + 10);
      g.lineTo(ix - 13, iy + 10);
      g.closePath();
      g.fill();
      text(g, '!', ix, iy + 2, 15, '#5a2a10', 'center');
    } else if (t.tone === 'goal') {
      g.fillStyle = '#ffd84a';
      star(g, ix, iy, 12);
    } else {
      g.fillStyle = '#fff3';
      g.beginPath();
      g.arc(ix, iy, 11, 0, Math.PI * 2);
      g.fill();
      text(g, 'i', ix, iy + 1, 15, '#fff', 'center');
    }
    text(g, t.text, x + 48, y + 20, px, '#fff');
    g.restore();
  });
}

export function star(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rr2 = k % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
  }
  g.closePath();
  g.fill();
}

export { LINES, lineOf };
