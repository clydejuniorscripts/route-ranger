// Full-screen and modal screens drawn over the living route: title menu, tutorial coach panel, pause menu,
// settings, confirm modal, end-of-year results and credits. Every clickable thing registers a Button for this
// frame (see hud.ts); menu buttons are also keyboard / gamepad targets with a visible focus state (ui.ts).

import { drawPmd, frameAt, sprite } from '../../shared/pmd.ts';
import { DEFS, LINES, P } from '../sim/sim.ts';
import type { Sim, SpeciesId } from '../sim/sim.ts';
import { C, H, W, font, panel, portrait, rr, star, text, wrap, wrapLines } from './hud.ts';
import type { Button } from './hud.ts';
import { focus, newLayer, safeRect, settings } from './ui.ts';
import type { Rect } from './ui.ts';

export type { Rect };

/** wooden button; `primary` gets the warm highlight. Hover or keyboard focus: lift, brighter face, gold ring. */
export function button(g: CanvasRenderingContext2D, btn: Button[], id: string, label: string, x: number, y: number, w: number, h: number, run: () => void, mouse: { x: number; y: number }, primary = false): void {
  const hover = mouse.x >= x && mouse.y >= y && mouse.x < x + w && mouse.y < y + h;
  const on = focus.device === 'keys' ? focus.id === id : hover;
  const lift = on ? 2 : 0;
  g.fillStyle = 'rgba(0,0,0,0.25)';
  rr(g, x + 2, y + 4, w, h, 9);
  g.fill();
  g.fillStyle = C.woodDark;
  rr(g, x, y - lift, w, h, 9);
  g.fill();
  g.fillStyle = primary ? (on ? '#fff3c8' : '#ffe7a8') : on ? '#fff8ea' : '#f2dfb8';
  rr(g, x + 3, y + 3 - lift, w - 6, h - 6, 7);
  g.fill();
  if (on) {
    g.strokeStyle = '#ffc83a';
    g.lineWidth = 3;
    rr(g, x - 3, y - 3 - lift, w + 6, h + 6, 11);
    g.stroke();
  }
  text(g, label, x + w / 2, y + h / 2 + 1 - lift, Math.min(20, Math.max(13, h * 0.42)), C.ink, 'center');
  btn.push({ x, y, w, h, id, run, nav: true });
}

function stars(g: CanvasRenderingContext2D, n: number, x: number, y: number, r: number): void {
  for (let k = 0; k < 3; k++) {
    const sx = x + (k - 1) * r * 2.4;
    g.fillStyle = C.woodDark;
    star(g, sx, y + 2, r + 3);
    g.fillStyle = k < n ? '#ffd84a' : '#d8c8a8';
    star(g, sx, y, r);
  }
}

/** 0..1: the scrim of a menu that just opened fades in; the panel itself is opaque at once, so its text never
 * shows through over the screen beneath */
let fade = 1;
export function setFade(a: number): void {
  fade = a;
}

function scrim(g: CanvasRenderingContext2D, a: number) {
  newLayer();
  g.fillStyle = `rgba(16,24,18,${a * fade})`;
  g.fillRect(0, 0, W, H);
}

// ---------- title ----------
export interface TitleOpts {
  time: number;
  best: number;
  played: boolean;
  mouse: { x: number; y: number };
  play: () => void;
  tutorial: () => void;
  free: () => void;
  credits: () => void;
  settings: () => void;
}

export function drawTitle(g: CanvasRenderingContext2D, btn: Button[], o: TitleOpts): void {
  scrim(g, 0.45);
  const S = safeRect();
  const pw = 660;
  const ph = Math.min(600, S.h - 36);
  const x = (W - pw) / 2;
  const y = S.y + Math.max(0, (S.h - 36 - ph) / 2);
  panel(g, x, y, pw, ph);
  g.save();
  g.font = font(64);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 8;
  g.strokeStyle = C.woodDark;
  g.strokeText('Route Ranger', W / 2, y + 62);
  g.fillStyle = '#ffe7a8';
  g.fillText('Route Ranger', W / 2, y + 62);
  g.restore();
  text(g, "You don't battle. You keep one Johto route alive.", W / 2, y + 110, 19, C.ink, 'center');
  text(g, 'Every Pokemon eats something, and something eats it. Tend the habitat, weather', W / 2, y + 138, 14, C.inkSoft, 'center', false);
  text(g, 'four seasons of trouble, and keep all 9 species lines on the route for a whole year.', W / 2, y + 158, 14, C.inkSoft, 'center', false);
  const parade: SpeciesId[] = ['oddish', 'caterpie', 'butterfree', 'weedle', 'rattata', 'sentret', 'pidgey', 'spearow', 'hoothoot', 'ekans', 'fearow'];
  parade.forEach((s, i) => {
    const e = sprite(s);
    if (!e) return;
    const px = x + 60 + i * ((pw - 120) / (parade.length - 1));
    drawPmd(g, e, 'Idle', 0, frameAt(e.anims.Idle!, o.time + i * 0.3), px, y + 236 + (DEFS[s].flier ? -8 : 0), { scale: 2 });
  });
  const bw = 300;
  const bx = (W - bw) / 2;
  let by = y + 296;
  button(g, btn, 'play', o.played ? 'Start the Ranger Year' : 'Start (with tutorial)', bx, by, bw, 52, o.play, o.mouse, true);
  by += 64;
  button(g, btn, 'tutorial', 'Tutorial', bx, by, bw / 2 - 6, 44, o.tutorial, o.mouse);
  button(g, btn, 'free', 'Free Play', bx + bw / 2 + 6, by, bw / 2 - 6, 44, o.free, o.mouse);
  by += 56;
  button(g, btn, 'settings', 'Settings', bx, by, bw / 2 - 6, 44, o.settings, o.mouse);
  button(g, btn, 'credits', 'Credits', bx + bw / 2 + 6, by, bw / 2 - 6, 44, o.credits, o.mouse);
  if (o.best > 0) {
    text(g, 'Best year', W / 2 - 60, y + ph - 56, 15, C.inkSoft, 'right');
    stars(g, o.best, W / 2 + 10, y + ph - 56, 11);
  } else text(g, 'Ranger Year: 80 days, Spring to the end of Winter', W / 2, y + ph - 56, 14, C.inkSoft, 'center', false);
  text(g, 'Mouse uses tools  -  1-7 pick a tool  -  WASD walk  -  Space pause  -  arrows + Enter in menus', W / 2, y + ph - 26, 12, C.inkSoft, 'center', false);
  // legal line on a plate, inside the safe zone
  const legal = 'Free fan game, non-commercial. Pokemon is (c) Nintendo / Creatures / GAME FREAK. See Credits.';
  g.font = font(12, false);
  const lw = g.measureText(legal).width + 20;
  g.fillStyle = 'rgba(20,30,22,0.6)';
  rr(g, (W - lw) / 2, S.y + S.h - 24, lw, 22, 6);
  g.fill();
  text(g, legal, W / 2, S.y + S.h - 13, 12, 'rgba(255,255,255,0.9)', 'center', false);
}

// ---------- tutorial coach panel ----------
export interface CoachOpts {
  step: number;
  steps: number;
  title: string;
  body: string;
  /** what the player must do (shown in green), or null for a Next button */
  task: string | null;
  next: string;
  focus: Rect | null;
  time: number;
  mouse: { x: number; y: number };
  onNext: () => void;
  onSkip: () => void;
}

export function drawCoach(g: CanvasRenderingContext2D, btn: Button[], at: Rect, o: CoachOpts): Rect {
  if (o.focus) {
    const f = o.focus;
    const pulse = settings.reducedMotion ? 1 : 0.5 + 0.5 * Math.sin(o.time * 5);
    g.save();
    g.strokeStyle = `rgba(255,216,74,${0.55 + 0.45 * pulse})`;
    g.lineWidth = 4;
    rr(g, f.x - 5, f.y - 5, f.w + 10, f.h + 10, 12);
    g.stroke();
    g.strokeStyle = 'rgba(90,42,16,0.6)';
    g.lineWidth = 1.5;
    rr(g, f.x - 8, f.y - 8, f.w + 16, f.h + 16, 14);
    g.stroke();
    g.restore();
  }
  const lines = wrapLines(g, o.body, at.w - 36, 13);
  const h = 64 + lines * 17 + (o.task ? 26 : 0) + 40;
  panel(g, at.x, at.y, at.w, h);
  text(g, o.title, at.x + 18, at.y + 26, 17, C.wood);
  text(g, `${o.step + 1}/${o.steps}`, at.x + at.w - 18, at.y + 26, 12, C.inkSoft, 'right', false);
  let yy = wrap(g, o.body, at.x + 18, at.y + 50, at.w - 36, 13, 17, C.ink);
  if (o.task) {
    g.fillStyle = 'rgba(76,154,60,0.16)';
    rr(g, at.x + 12, yy - 10, at.w - 24, 24, 6);
    g.fill();
    text(g, '> ' + o.task, at.x + 20, yy + 2, 13, C.green);
    yy += 26;
  }
  // two buttons share the bottom row, sized to the panel so they never collide
  const bw = Math.min(140, (at.w - 28 - 10) / 2);
  button(g, btn, 'tut-skip', 'Skip tutorial', at.x + 14, at.y + h - 42, bw, 30, o.onSkip, o.mouse);
  if (!o.task) button(g, btn, 'tut-next', o.next, at.x + at.w - 14 - bw, at.y + h - 42, bw, 30, o.onNext, o.mouse, true);
  return { x: at.x, y: at.y, w: at.w, h };
}

// ---------- pause ----------
export function drawPause(g: CanvasRenderingContext2D, btn: Button[], mouse: { x: number; y: number }, a: { resume: () => void; restart: () => void; title: () => void; settings: () => void }): void {
  scrim(g, 0.45);
  const pw = 380;
  const ph = 318;
  const x = (W - pw) / 2;
  const y = (H - ph) / 2;
  panel(g, x, y, pw, ph);
  text(g, 'Paused', W / 2, y + 40, 32, C.ink, 'center');
  const bw = 260;
  const bx = (W - bw) / 2;
  button(g, btn, 'p-resume', 'Resume', bx, y + 76, bw, 46, a.resume, mouse, true);
  button(g, btn, 'p-settings', 'Settings', bx, y + 132, bw, 40, a.settings, mouse);
  button(g, btn, 'p-restart', 'New route', bx, y + 182, bw, 40, a.restart, mouse);
  // quitting sits apart from Resume
  button(g, btn, 'p-title', 'Back to title', bx, y + 244, bw, 40, a.title, mouse);
  text(g, 'Esc resumes', W / 2, y + ph - 16, 12, C.inkSoft, 'center', false);
}

// ---------- confirm (destructive actions only; the safe choice has focus) ----------
export function drawConfirm(g: CanvasRenderingContext2D, btn: Button[], mouse: { x: number; y: number }, c: { title: string; body: string; yes: string; no: string; onYes: () => void; onNo: () => void }): void {
  scrim(g, 0.55);
  const pw = 480;
  const lines = wrapLines(g, c.body, pw - 64, 14);
  const ph = 150 + lines * 19;
  const x = (W - pw) / 2;
  const y = (H - ph) / 2;
  panel(g, x, y, pw, ph);
  text(g, c.title, W / 2, y + 40, 24, C.ink, 'center');
  wrap(g, c.body, x + 32, y + 76, pw - 64, 14, 19, C.inkSoft);
  button(g, btn, 'cf-no', c.no, x + 32, y + ph - 64, 190, 44, c.onNo, mouse, true);
  button(g, btn, 'cf-yes', c.yes, x + pw - 32 - 190, y + ph - 64, 190, 44, c.onYes, mouse);
}

// ---------- settings ----------
export function drawSettings(g: CanvasRenderingContext2D, btn: Button[], mouse: { x: number; y: number }, a: { change: () => void; back: () => void; resetLayout: () => void }): void {
  scrim(g, 0.55);
  // live preview of the safe zone: everything on screen will stay inside this frame
  const S = safeRect();
  g.save();
  g.strokeStyle = 'rgba(255,216,74,0.9)';
  g.setLineDash([8, 6]);
  g.lineWidth = 2;
  g.strokeRect(S.x + 1, S.y + 1, S.w - 2, S.h - 2);
  g.restore();
  const pw = 600;
  const ph = 520;
  const x = (W - pw) / 2;
  const y = (H - ph) / 2;
  panel(g, x, y, pw, ph);
  text(g, 'Settings', W / 2, y + 38, 30, C.ink, 'center');
  const rowX = x + 40;
  const ctlX = x + 250;
  let ry = y + 92;
  const row = (label: string, note: string) => {
    text(g, label, rowX, ry, 16, C.ink);
    if (note) text(g, note, rowX, ry + 19, 12, C.inkSoft, 'left', false);
  };
  const seg = (id: string, opts: { label: string; on: boolean; set: () => void }[]) => {
    const sw = (pw - 290) / opts.length;
    opts.forEach((o, i) => {
      const bx = ctlX + i * sw;
      const hover = mouse.x >= bx && mouse.y >= ry - 16 && mouse.x < bx + sw - 6 && mouse.y < ry + 16;
      const kf = focus.device === 'keys' && focus.id === `${id}-${i}`;
      g.fillStyle = o.on ? C.wood : hover || kf ? '#fbecc8' : C.paperDark;
      rr(g, bx, ry - 16, sw - 6, 32, 6);
      g.fill();
      if (kf) {
        g.strokeStyle = '#ffc83a';
        g.lineWidth = 3;
        rr(g, bx - 3, ry - 19, sw, 38, 8);
        g.stroke();
      }
      text(g, o.label, bx + (sw - 6) / 2, ry, 13, o.on ? '#fff' : C.ink, 'center');
      btn.push({ x: bx, y: ry - 16, w: sw - 6, h: 32, id: `${id}-${i}`, nav: true, run: () => { o.set(); a.change(); } });
    });
  };
  const vols = [0, 0.25, 0.5, 0.75, 1];
  const near = (v: number, t: number) => Math.abs(v - t) < 0.01;
  row('UI safe zone', 'keeps the HUD off the screen edge');
  seg('safe', [0, 0.025, 0.05].map((v, i) => ({ label: ['Off', 'Small', 'TV (5%)'][i], on: near(settings.safe, v), set: () => (settings.safe = v) })));
  ry += 54;
  row('Master volume', '');
  seg('master', vols.map((v) => ({ label: `${v * 100}%`, on: near(settings.master, v), set: () => (settings.master = v) })));
  ry += 46;
  row('Effects', 'tools, alerts, goals');
  seg('sfx', vols.map((v) => ({ label: `${v * 100}%`, on: near(settings.sfx, v), set: () => (settings.sfx = v) })));
  ry += 54;
  row('Ambience', 'birds, crickets, rain');
  seg('amb', vols.map((v) => ({ label: `${v * 100}%`, on: near(settings.ambience, v), set: () => (settings.ambience = v) })));
  ry += 54;
  row('Reduced motion', 'less rain and snow, no pulses or fades');
  seg('motion', [false, true].map((v) => ({ label: v ? 'On' : 'Off', on: settings.reducedMotion === v, set: () => (settings.reducedMotion = v) })));
  ry += 54;
  row('Key hints', 'shortcut reminders in the corner');
  seg('hints', [true, false].map((v) => ({ label: v ? 'Show' : 'Hide', on: settings.hints === v, set: () => (settings.hints = v) })));
  ry += 54;
  row('Panel layout', 'panels you moved or folded go back');
  seg('layout', [{ label: 'Reset panel layout', on: false, set: a.resetLayout }]);
  button(g, btn, 's-back', 'Back', (W - 200) / 2, y + ph - 62, 200, 44, a.back, mouse, true);
}

// ---------- results ----------
export function drawResults(g: CanvasRenderingContext2D, btn: Button[], sim: Sim, t: number, mouse: { x: number; y: number }, a: { watch: () => void; again: () => void; title: () => void }): void {
  const k = settings.reducedMotion ? 1 : Math.min(1, t * 2.5);
  scrim(g, 0.55 * k);
  const won = sim.outcome === 'won';
  const pw = 660;
  const ph = 500;
  const x = (W - pw) / 2;
  const y = (H - ph) / 2 + (1 - k) * 30;
  g.save(); // the panel is opaque from the first frame and slides up; only the scrim fades
  panel(g, x, y, pw, ph);
  const title = won ? 'Ranger of the Year!' : sim.day > P.yearDays ? 'The year is over' : 'The route collapsed';
  g.font = font(40);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6;
  g.strokeStyle = C.woodDark;
  g.strokeText(title, W / 2, y + 46);
  g.fillStyle = won ? '#ffe7a8' : '#f4c4b0';
  g.fillText(title, W / 2, y + 46);
  if (won) {
    stars(g, sim.stars(), W / 2, y + 92, 17);
    const s = sim.stars();
    text(g, s === 3 ? 'A perfect year: every goal and an A-grade route.' : s === 2 ? 'Finish every goal with an A average for 3 stars.' : 'Every line made it! Finish 5 goals for 2 stars.', W / 2, y + 124, 13, C.inkSoft, 'center', false);
  } else {
    wrap(g, sim.lostReason, x + 60, y + 86, pw - 120, 15, 19, C.ink, true);
    text(g, 'Tip: watch the Food Web, answer each crisis, Reintroduce a line before it is gone.', W / 2, y + 124, 13, C.inkSoft, 'center', false);
  }
  // three hero stats
  const lines = sim.linesAlive();
  const hero: [string, string, boolean][] = [
    ['Species lines kept', `${lines} / ${LINES.length}`, lines === LINES.length],
    ['Average Route Health', sim.grade(sim.meanHealth()), sim.meanHealth() >= 0.85],
    ['Ranger goals', `${sim.goalIndex} / ${sim.goals.length}`, sim.goalIndex >= sim.goals.length],
  ];
  const cw = (pw - 80 - 32) / 3;
  hero.forEach(([label, value, good], i) => {
    const cx = x + 40 + i * (cw + 16);
    const cy = y + 146;
    g.fillStyle = C.paperDark;
    rr(g, cx, cy, cw, 74, 8);
    g.fill();
    text(g, value, cx + cw / 2, cy + 30, 28, good ? C.green : C.ink, 'center');
    text(g, label, cx + cw / 2, cy + 58, 13, C.inkSoft, 'center', false);
  });
  // the nine lines
  LINES.forEach((l, i) => {
    const px = x + 70 + i * ((pw - 140) / (LINES.length - 1));
    const n = sim.lineCount(l);
    g.fillStyle = '#fffaf0';
    g.beginPath();
    g.arc(px, y + 262, 22, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = n ? C.green : C.red;
    g.lineWidth = 3;
    g.stroke();
    portrait(g, l, px, y + 262, 34, n ? 1 : 0.35);
    text(g, n ? String(n) : 'gone', px, y + 296, 12, n ? C.ink : C.red, 'center');
  });
  // the rest, small
  const st = sim.stats;
  const rows: [string, string][] = [
    ['Days', String(Math.min(sim.day - 1, P.yearDays))],
    ['Pokemon born', String(st.births)],
    ['Evolutions', String(st.evolutions)],
    ['Pairs reintroduced', String(sim.flags.reintroduced)],
    ['Rescue tasks', String(sim.flags.rescues)],
    ['RP earned', String(st.earned)],
  ];
  const colW = (pw - 80) / 3;
  rows.forEach(([kk, v], i) => {
    const cx = x + 40 + (i % 3) * colW;
    const cy = y + 330 + Math.floor(i / 3) * 26;
    text(g, kk, cx, cy, 13, C.inkSoft, 'left', false);
    text(g, v, cx + colW - 18, cy, 14, C.ink, 'right');
  });
  g.restore();
  if (k < 1) return;
  // Z-path: the primary action sits bottom-right, where the eye lands last
  const by = y + ph - 66;
  button(g, btn, 'r-title', 'Title', x + 32, by, 150, 44, a.title, mouse);
  if (won) button(g, btn, 'r-watch', 'Keep playing', x + pw / 2 - 85, by, 170, 44, a.watch, mouse);
  button(g, btn, 'r-again', won ? 'New route' : 'Try a new route', x + pw - 32 - 200, by, 200, 44, a.again, mouse, true);
}

// ---------- credits ----------
export function drawCredits(g: CanvasRenderingContext2D, btn: Button[], mouse: { x: number; y: number }, back: () => void): void {
  scrim(g, 0.55);
  const pw = 720;
  const ph = 500;
  const x = (W - pw) / 2;
  const y = (H - ph) / 2;
  panel(g, x, y, pw, ph);
  text(g, 'Credits', W / 2, y + 42, 32, C.ink, 'center');
  const items: [string, string][] = [
    ['Made by', '@clydejuniorscripts, creator of Pokemon Apex Arena'],
    ['Map tiles', 'SirMalo - "HGSS for RMXP" tileset (Eevee Expo resource 462)'],
    ['Pokemon sprites', 'PMD Sprite Collab contributors (CC BY-NC 4.0) - sprites.pmdcollab.org'],
    ['Ranger sprite', 'PurpleZaffre - "ULTIMATE Gen 4 Overworlds Pack" (Eevee Expo 609)'],
    ['Sound effects', 'Deo - "Gen 4 Sound Effects (Essentials v17.2)", Relic Castle'],
    ['Font', 'Pixelify Sans by Stefie Justprince (SIL Open Font License)'],
  ];
  let yy = y + 96;
  for (const [h, b] of items) {
    text(g, h, x + 50, yy, 15, C.wood);
    yy = wrap(g, b, x + 210, yy, pw - 260, 14, 18, C.ink) + 14;
  }
  wrap(g, 'Route Ranger is a free, non-commercial fan game. It is not affiliated with or endorsed by Nintendo, Creatures Inc., GAME FREAK inc. or The Pokemon Company. Pokemon and all related names are trademarks of their respective owners.', x + 50, yy + 10, pw - 100, 13, 17, C.inkSoft);
  button(g, btn, 'c-back', 'Back', (W - 200) / 2, y + ph - 64, 200, 44, back, mouse, true);
}
