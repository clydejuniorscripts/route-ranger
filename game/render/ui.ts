// UI plumbing shared by the HUD and the screens: player settings (saved per browser), the safe-zone rect every
// screen-edge element anchors to, keyboard / gamepad focus for menus, and the dev layout audit.

export const W = 1280;
export const H = 720;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ---------- settings ----------
export interface Settings {
  /** UI safe zone inset, fraction of each screen dimension (0 / 0.025 / 0.05 = TV title-safe) */
  safe: number;
  master: number;
  sfx: number;
  ambience: number;
  reducedMotion: boolean;
  hints: boolean;
}

const DEFAULTS: Settings = { safe: 0.025, master: 0.8, sfx: 1, ambience: 0.8, reducedMotion: false, hints: true };
export const settings: Settings = { ...DEFAULTS };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('rr.settings') ?? '{}'));
} catch {
  /* storage blocked or corrupt: defaults */
}
export function saveSettings(): void {
  try {
    localStorage.setItem('rr.settings', JSON.stringify(settings));
  } catch {
    /* not remembered */
  }
}

/** the safe rect: all HUD and menu content stays inside it; only the world and backdrops bleed to the edge */
export function safeRect(): Rect {
  const ix = Math.round(W * settings.safe);
  const iy = Math.round(H * settings.safe);
  return { x: ix, y: iy, w: W - ix * 2, h: H - iy * 2 };
}

/** the mouse in canvas coordinates (hover feedback) */
export const pointer = { x: -1, y: -1 };

// ---------- focus (keyboard / gamepad menu navigation) ----------
export const focus = { id: null as string | null, device: 'mouse' as 'mouse' | 'keys' };

export interface NavTarget {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  run: () => void;
}

/** next target from the focused one in a direction: nearest centre in that half-plane, straight lines preferred */
export function navigate(targets: NavTarget[], dx: number, dy: number): void {
  if (!targets.length) return;
  const cur = targets.find((t) => t.id === focus.id);
  focus.device = 'keys';
  if (!cur) {
    focus.id = targets[0].id;
    return;
  }
  const cx = cur.x + cur.w / 2;
  const cy = cur.y + cur.h / 2;
  let best: NavTarget | null = null;
  let bestScore = Infinity;
  for (const t of targets) {
    if (t === cur) continue;
    const ox = t.x + t.w / 2 - cx;
    const oy = t.y + t.h / 2 - cy;
    const along = ox * dx + oy * dy;
    if (along <= 2) continue;
    const across = Math.abs(ox * dy - oy * dx);
    const s = along + across * 2.5;
    if (s < bestScore) {
      bestScore = s;
      best = t;
    }
  }
  if (best) focus.id = best.id;
}

// ---------- layout audit (dev) ----------
// While `audit.on`, the text/panel helpers record what they draw; checkAudit() then reports type below the floor,
// HUD content outside the safe zone, labels colliding with labels, text spilling out of its panel, and click
// targets that overlap or are too small. `audit.world` marks world-space labels (names over Pokemon), which are
// exempt from the safe-zone and overlap rules.
export interface Drawn {
  kind: 'text' | 'panel';
  r: Rect;
  s?: string;
  px?: number;
  world: boolean;
  /** cursor-anchored (tooltips): may sit over anything, but must stay inside the safe zone */
  float: boolean;
}
export const audit = { on: false, world: false, float: false, items: [] as Drawn[] };

export function record(d: Omit<Drawn, 'world' | 'float'>): void {
  if (audit.on) audit.items.push({ ...d, world: audit.world, float: audit.float });
}

/** a scrim starts a new layer: whatever it dims is background now, not readable UI */
export function newLayer(): void {
  if (audit.on) audit.items = [];
}

export const TYPE_FLOOR = 12; // px on the 1280x720 canvas = 18 px at 1080p, the PC floor
export const MIN_TARGET = 24;

const inter = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const inside = (a: Rect, b: Rect, slack = 1) => a.x >= b.x - slack && a.y >= b.y - slack && a.x + a.w <= b.x + b.w + slack && a.y + a.h <= b.y + b.h + slack;

export function checkAudit(buttons: { id: string; x: number; y: number; w: number; h: number }[]): string[] {
  const out: string[] = [];
  const S = safeRect();
  const texts = audit.items.filter((d) => d.kind === 'text' && !d.world && d.s && d.s.trim());
  const panels = audit.items.filter((d) => d.kind === 'panel' && !d.world);
  for (const t of texts) {
    if ((t.px ?? 99) < TYPE_FLOOR) out.push(`type floor: "${t.s}" at ${t.px}px`);
    if (!inside(t.r, S)) out.push(`outside safe zone: "${t.s}"`);
    // the smallest panel containing the text's centre must contain all of it
    const cx = t.r.x + t.r.w / 2;
    const cy = t.r.y + t.r.h / 2;
    if (t.float) continue;
    const home = panels.filter((p) => cx >= p.r.x && cx <= p.r.x + p.r.w && cy >= p.r.y && cy <= p.r.y + p.r.h).sort((a, b) => a.r.w * a.r.h - b.r.w * b.r.h)[0];
    if (home && !inside(t.r, { x: home.r.x + 3, y: home.r.y + 3, w: home.r.w - 6, h: home.r.h - 6 }, 0)) out.push(`clipped: "${t.s}" spills out of its panel`);
  }
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      if (texts[i].float || texts[j].float) continue;
      const a = texts[i].r;
      const b = texts[j].r;
      const k = inter(a, b);
      if (k > 0.15 * Math.min(a.w * a.h, b.w * b.h)) out.push(`overlap: "${texts[i].s}" / "${texts[j].s}"`);
    }
  // panels may nest, never partly overlap
  for (let i = 0; i < panels.length; i++)
    for (let j = i + 1; j < panels.length; j++) {
      const a = panels[i].r;
      const b = panels[j].r;
      if (inter(a, b) > 16 && !inside(a, b, 0) && !inside(b, a, 0)) out.push(`panels overlap at ${Math.round(Math.max(a.x, b.x))},${Math.round(Math.max(a.y, b.y))}`);
    }
  for (const p of panels) if (!inside(p.r, S)) out.push(`panel outside safe zone at ${Math.round(p.r.x)},${Math.round(p.r.y)} ${Math.round(p.r.w)}x${Math.round(p.r.h)}`);
  for (let i = 0; i < buttons.length; i++) {
    const a = buttons[i];
    if (a.w < MIN_TARGET || a.h < MIN_TARGET) out.push(`small target: ${a.id} ${Math.round(a.w)}x${Math.round(a.h)}`);
    if (!inside(a, S)) out.push(`target outside safe zone: ${a.id}`);
    for (let j = i + 1; j < buttons.length; j++) if (inter(a, buttons[j]) > 4) out.push(`targets overlap: ${a.id} / ${buttons[j].id}`);
  }
  return [...new Set(out)];
}

// ---------- movable windows ----------
// HUD panels are windows: click the title bar to fold one, drag it to move it. Each remembers where the player
// put it (per browser); until it is moved it follows its default spot, so the default layout tracks the safe zone.
export interface Win {
  x: number;
  y: number;
  collapsed: boolean;
  moved: boolean;
}
export const WIN_HEADER = 42; // a folded window is just its title bar
const wins: Record<string, Win> = {};
/** draw order, back to front (the last one dragged comes forward) */
export const winOrder: string[] = [];
try {
  const saved = JSON.parse(localStorage.getItem('rr.layout') ?? '{}') as { wins?: Record<string, Win>; order?: string[] };
  Object.assign(wins, saved.wins ?? {});
  winOrder.push(...(saved.order ?? []));
} catch {
  /* default layout */
}
export function saveLayout(): void {
  try {
    localStorage.setItem('rr.layout', JSON.stringify({ wins, order: winOrder }));
  } catch {
    /* not remembered */
  }
}
export function resetLayout(): void {
  for (const k of Object.keys(wins)) delete wins[k];
  winOrder.length = 0;
  saveLayout();
}

/** a window's state this frame, clamped inside the safe zone and clear of the docked bars (`top`: below the top
 * bar; `bar`: the toolbar, which a window may not slide under) */
export function win(id: string, defX: number, defY: number, w: number, h: number, dock?: { top: number; bar: Rect }): Win {
  const s = (wins[id] ??= { x: defX, y: defY, collapsed: false, moved: false });
  if (!winOrder.includes(id)) winOrder.push(id);
  if (!s.moved) {
    s.x = defX;
    s.y = defY;
  }
  const S = safeRect();
  const hh = s.collapsed ? WIN_HEADER : h;
  s.x = Math.max(S.x, Math.min(S.x + S.w - w, s.x));
  const top = dock ? dock.top : S.y;
  const overBar = dock && s.x < dock.bar.x + dock.bar.w && s.x + w > dock.bar.x;
  const bottom = overBar ? dock!.bar.y - 8 : S.y + S.h;
  s.y = Math.max(top, Math.min(bottom - hh, s.y));
  return s;
}
export function winState(id: string): Win | undefined {
  return wins[id];
}
export function raise(id: string): void {
  const i = winOrder.indexOf(id);
  if (i >= 0) winOrder.splice(i, 1);
  winOrder.push(id);
}
