// Route Ranger: a cozy ecosystem sim for one Johto route. You don't battle - you keep the food web alive.
// Entry point: screens (title / play / results / credits, with pause and the tutorial over play), input, the
// day clock, camera, and the route drawn with its HUD.

import { animLength, drawPmd, drawTrainer, facingFrom, frameAt, loadSprites, preloadTrainers, sprite, dirFrom } from '../shared/pmd.ts';
import type { Facing } from '../shared/pmd.ts';
import { BRIDGE_ROW, COLS, ROWS, TILE, idx, inMap } from './sim/map.ts';
import { DEFS, LINES, P, SPECIES, Sim } from './sim/sim.ts';
import type { SimEvent, SpeciesId, Weather } from './sim/sim.ts';
import { Agents } from './render/agents.ts';
import type { Agent } from './render/agents.ts';
import { drawSub, loadTiles } from './render/tiles.ts';
import { WORLD_H, WORLD_W, bakeMap, drawDynamicTiles, drawPropCell, drawTint, drawWeather, nightness, propDepth } from './render/world.ts';
import {
  BAR, C, H, STATION_H, TOOLS, TOPBAR_H, W, crisisHeight, drawCrisis, drawFoodWeb, drawPopulation, drawStation, drawToasts, drawToolbar, drawTopBar, font, panel,
  placeBar, portrait, rr, star, text, windowChrome, wrap,
} from './render/hud.ts';
import type { Brush, Button, Toast, ToolId } from './render/hud.ts';
import { drawCoach, drawConfirm, drawCredits, drawPause, drawResults, drawSettings, drawTitle, setFade } from './render/screens.ts';
import { ambience, applyVolumes, audioProbe, isMuted, sfx, sparkle, toggleMute, unlockAudio } from './render/sound.ts';
import { WIN_HEADER, audit, checkAudit, focus, navigate, pointer, raise, resetLayout, safeRect, saveLayout, saveSettings, settings, win, winOrder, winState } from './render/ui.ts';
import type { Rect } from './render/ui.ts';
import fontUrl from './assets/fonts/PixelifySans.ttf?url';

const RANGER = 'crowd-camper';
const cv = document.getElementById('game') as HTMLCanvasElement;
const g = cv.getContext('2d')!;
cv.width = W;
cv.height = H;

// ---------- saved progress (per browser; the game works without it) ----------
const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem('rr.' + k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem('rr.' + k, v);
    } catch {
      /* private window: not remembered */
    }
  },
};

// ---------- state ----------
type Screen = 'loading' | 'title' | 'play' | 'results' | 'credits';
let screen: Screen = 'loading';
let seed = Math.floor(Math.random() * 1e6);
let campaign = true;
let sim = new Sim(seed, true);
let agents = new Agents(sim);
const mapCv = document.createElement('canvas');
let bakedFor = '';
let paused = false;
let speed = 1;
let dayT = 0.15;
let zoom = 2;
let showPanels = true;
let tool: ToolId = 'move';
let brush: Brush = 'tall';
const pinned = new Set<SpeciesId>();
let tagged: { id: number; sp: SpeciesId; name: string } | null = null;
let toasts: Toast[] = [];
let buttons: Button[] = [];
let blockers: Rect[] = [];
const mouse = { x: 0, y: 0, down: false };
const keys = new Set<string>();
const START = { x: 21 * TILE + 16, y: BRIDGE_ROW * TILE + 24 }; // on the path between the north-west forest and the tall grass
const ranger = { x: START.x, y: START.y, tx: -1, ty: -1, facing: 'down' as Facing, step: 0, stepT: 0, moving: false, walked: 0 };
const cam = { x: 0, y: 0 };
let lastPaint = -1;
let time = 0;
/** seconds the results screen has been up (it waits a moment after the outcome so the last toast reads) */
let outcomeT = -1;
let resultsT = 0;
/** "Keep playing" after a won year: the clock runs on with no end */
let freeAfterWin = false;
/** a modal over the current screen: Settings, or a confirm for something that throws a year away */
let overlay: null | 'settings' | 'confirm' = null;
let confirmSpec: { title: string; body: string; yes: string; no: string; onYes: () => void } | null = null;
/** seconds since the visible screen / overlay last changed (fades) */
let shownT = 0;
let shownKey = '';
/** backing-store scale: the canvas draws at the screen's real pixel density so text stays crisp */
let pxScale = 1;
let best = Number(store.get('best') ?? 0) || 0;
let played = store.get('played') === '1';
/** dev-only (trailer stills): skip the HUD / stop blur from pausing the headless page */
const dev = import.meta.env.DEV ? (window as unknown as { __rrNoHud?: boolean; __rrNoBlurPause?: boolean; __rrFreeCam?: boolean; __rrCursor?: boolean }) : null;

// ---------- tutorial ----------
interface TutStep {
  title: string;
  body: string;
  task?: string;
  next?: string;
  focus?: () => Rect | null;
  done?: () => boolean;
  start?: () => void;
}
let tut: number | null = null;
let tutPlanted = 0;
const toolRect = (id: ToolId): Rect => {
  const i = TOOLS.findIndex((t) => t.id === id);
  return { x: BAR.x + 12 + i * BAR.bw, y: BAR.y + 10, w: BAR.bw, h: 92 };
};
const TUT: TutStep[] = [
  {
    title: 'Welcome, Ranger!',
    body: 'This is Route 31. For one Ranger Year - Spring to the end of Winter - your job is to keep all 9 Pokemon species lines on the route. You never battle: you tend the habitat and the food web does the rest. Time is stopped while you learn.',
    next: 'Show me',
  },
  {
    title: 'Walk the route',
    body: 'That is you, on the path. Walk with WASD or the arrow keys, or pick Walk (1) and click the ground; Z or the mouse wheel zooms out. Every Pokemon has a home: forest for Pidgey, Hoothoot and the bugs, tall grass for Rattata and Ekans, the berry grove for Sentret, the pond for Oddish.',
    task: 'Walk a few steps',
    done: () => ranger.walked > 70,
  },
  {
    title: 'Tag a Pokemon',
    body: 'Pick the Tag tool (4) and click any wild Pokemon. Its card shows its name, age and hunger, and its species is pinned on the Population graph.',
    task: 'Tag a wild Pokemon',
    focus: () => toolRect('tag'),
    done: () => tagged !== null,
  },
  {
    title: 'The Food Web',
    body: 'Arrows point from food to eater: leaves and berries feed the bugs and rodents, and they feed the birds and Ekans. A red ring (arrow down) means a species is falling, grey means gone. Every panel can move: drag its title bar, or click the title to fold it away.',
    focus: () => winRects.web ?? null,
    start: () => {
      const w = winState('web');
      if (w) w.collapsed = false;
    },
    next: 'Got it',
  },
  {
    title: 'Plant berries',
    body: 'Rattata and Sentret live on berries, and the hunters live on them. Pick Plant Berries (2) and click an open grass tile. Ranger Points (RP) pay for tools - you earn more every day the route is healthy.',
    task: 'Plant a berry bush',
    focus: () => toolRect('plant'),
    start: () => (tutPlanted = sim.flags.planted),
    done: () => sim.flags.planted > tutPlanted,
  },
  {
    title: 'Your other tools',
    body: 'Set Habitat (3) paints tall grass, forest or meadow. Relocate (5) moves a Pokemon off-route when its species booms. Weather (6) calls Rain or Sun. Reintroduce (7) brings a pair back to a line that is down to 2.',
    focus: () => ({ x: BAR.x, y: BAR.y, w: BAR.w, h: BAR.h }),
    next: 'Next',
  },
  {
    title: 'The Ranger Year',
    body: 'Each season brings one crisis - the markers on the year bar up top show when, and a panel with advice opens when it hits. Keep all 9 lines on the route until Winter ends. Space pauses, F speeds time up. Good luck!',
    focus: () => yearRect,
    next: 'Start the year',
  },
];
let yearRect: Rect = { x: 676, y: 12, w: 326, h: 76 };
/** where each HUD window is this frame (tutorial focus, toast placement) */
let winRects: Record<string, Rect> = {};
/** title bars this frame: click to fold, drag to move */
let handles: { id: string; x: number; y: number; w: number; h: number }[] = [];
let drag: { id: string; ox: number; oy: number; sx: number; sy: number; moved: boolean } | null = null;

function tutStep(n: number | null) {
  tut = n !== null && n < TUT.length ? n : null;
  if (tut !== null) TUT[tut].start?.();
  else store.set('tutorial', '1');
}

// ---------- game flow ----------
function newGame(newSeed: number, camp: boolean, withTutorial: boolean) {
  seed = newSeed;
  campaign = camp;
  sim = new Sim(seed, camp);
  agents = new Agents(sim);
  bakedFor = '';
  dayT = 0.12;
  tagged = null;
  pinned.clear();
  toasts = [];
  tool = 'move';
  paused = false;
  speed = 1;
  outcomeT = -1;
  freeAfterWin = false;
  ranger.x = START.x;
  ranger.y = START.y;
  ranger.tx = -1;
  ranger.walked = 0;
  zoom = 2;
  cam.x = ranger.x - W / zoom / 2;
  cam.y = ranger.y - H / zoom / 2;
  clampCam();
  screen = 'play';
  overlay = null;
  focus.id = null;
  store.set('played', '1');
  played = true;
  sfx('start');
  tutStep(withTutorial ? 0 : null);
  if (!withTutorial) toast(camp ? 'A new Ranger Year begins. Keep all 9 lines alive until Winter ends!' : 'Free play: no crises, no end. Enjoy the route.', 'good');
}

function toTitle() {
  screen = 'title';
  overlay = null;
  focus.id = 'play';
  paused = false;
  tut = null;
  sim = new Sim(Math.floor(Math.random() * 1e6), false);
  agents = new Agents(sim);
  bakedFor = '';
}

function toast(textS: string, tone: Toast['tone'] = 'info') {
  if (toasts.some((t) => t.text === textS && t.t < 3)) return;
  toasts.push({ text: textS, tone, t: 0 });
  if (toasts.length > 6) toasts.shift();
}

function handle(events: SimEvent[]) {
  for (const e of events) {
    if (e.kind === 'alert') {
      toast(e.text, e.tone);
      if (e.tone === 'goal') sfx('goal', 1);
    } else if (e.kind === 'incident') sfx('ring', 1);
    else if (e.kind === 'evolve') sparkle();
  }
}

function afterAction() {
  sim.checkGoals();
  handle(sim.drain().filter((e) => e.kind === 'alert'));
}

function fail(err: string) {
  toast(err, 'info');
  sfx('cancel', 0.2);
}

// ---------- coordinates ----------
function screenToWorld(sx: number, sy: number): [number, number] {
  return [sx / zoom + cam.x, sy / zoom + cam.y];
}
const viewW = () => W / zoom;
const viewH = () => H / zoom;
function clampCam() {
  cam.x = Math.max(0, Math.min(WORLD_W - viewW(), cam.x));
  cam.y = Math.max(0, Math.min(WORLD_H - viewH(), cam.y));
  if (viewW() >= WORLD_W) cam.x = (WORLD_W - viewW()) / 2;
  if (viewH() >= WORLD_H) cam.y = (WORLD_H - viewH()) / 2;
}

// ---------- tools ----------
/** top-left tile of the 2x2 habitat brush centred on a world point */
function brushAt(wx: number, wy: number): [number, number] {
  return [Math.max(0, Math.min(COLS - 2, Math.round(wx / TILE) - 1)), Math.max(0, Math.min(ROWS - 2, Math.round(wy / TILE) - 1))];
}

/** tools act right at the click; the ranger just turns to look (only Walk / WASD moves the camera) */
function faceTo(wx: number, wy: number) {
  ranger.facing = facingFrom(wx - ranger.x, wy - ranger.y);
}

function useTool(wx: number, wy: number, drag: boolean) {
  const c = Math.floor(wx / TILE);
  const r = Math.floor(wy / TILE);
  if (!inMap(c, r)) return;
  if (tool === 'move' || tool === 'weather' || tool === 'reintro') {
    if (!drag) {
      ranger.tx = wx;
      ranger.ty = wy;
    }
    return;
  }
  if (tool === 'habitat') {
    // a 2x2 brush, anchored on the tile under the cursor
    const [bc, br] = brushAt(wx, wy);
    const k = idx(bc, br);
    if (k === lastPaint) return;
    lastPaint = k;
    let painted = 0;
    let err: string | null = null;
    for (const [dc, dr] of [[0, 0], [1, 0], [0, 1], [1, 1]])
      if (inMap(bc + dc, br + dr) && sim.map.tiles[idx(bc + dc, br + dr)] !== brush) {
        const e = sim.setHabitat(bc + dc, br + dr, brush);
        if (e) err = err ?? e;
        else painted++;
      }
    if (painted) {
      bakedFor = '';
      faceTo(wx, wy);
      sfx(brush === 'dirt' ? 'dirt' : 'grass', 0.07);
    } else if (err && (!drag || err.startsWith('Need'))) fail(err);
    afterAction();
    return;
  }
  if (drag) return;
  if (tool === 'plant') {
    const err = sim.plantBerries(c, r);
    if (err) fail(err);
    else {
      bakedFor = '';
      sfx('plant');
      agents.fx.push({ x: c * TILE + 16, y: r * TILE + 4, t: 0, kind: 'leaf', text: `-${P.plantCost} RP` });
    }
    faceTo(wx, wy);
    afterAction();
    return;
  }
  if (tool === 'tag' || tool === 'relocate') {
    const a = agents.pick(wx, wy, 26);
    if (!a) {
      fail('No Pokemon there - click right on one');
      return;
    }
    faceTo(a.x, a.y);
    const ind = sim.pop.find((p) => p.id === a.id);
    if (!ind) return;
    if (tool === 'tag') {
      sim.tag(a.id);
      tagged = { id: a.id, sp: ind.sp, name: ind.name };
      pinned.add(ind.sp);
      sfx('tag');
      toast(`Tagged ${ind.name} the ${DEFS[ind.sp].name}`, 'good');
    } else {
      const res = sim.relocate(a.id);
      if (typeof res === 'string') {
        fail(res);
        return;
      }
      agents.relocate(a.id);
      sfx('relocate');
      agents.fx.push({ x: a.x, y: a.y - 30, t: 0, kind: 'puff', text: `-${P.relocateCost} RP` });
      toast(`Relocated ${ind.name} the ${DEFS[ind.sp].name} off-route`, 'info');
    }
    afterAction();
  }
}

function doWeather(w: Weather) {
  const err = sim.setWeather(w);
  if (err) fail(err);
  else {
    sfx(w === 'rain' ? 'water' : 'sun');
    toast(w === 'rain' ? 'Rain clouds gather over the route' : 'The sun breaks through', 'good');
  }
  afterAction();
}

function doReintro(l: SpeciesId) {
  const err = sim.reintroduce(l);
  if (err) {
    fail(err);
    return;
  }
  sfx('release');
  const ev = sim.drain();
  agents.arrive(ev);
  handle(ev);
  toast(`The Ranger Station released a pair of ${DEFS[l].name}`, 'good');
  afterAction();
}

// ---------- input ----------
function canvasPos(e: MouseEvent): [number, number] {
  const rect = cv.getBoundingClientRect();
  return [((e.clientX - rect.left) / rect.width) * W, ((e.clientY - rect.top) / rect.height) * H];
}

function hitButton(x: number, y: number): Button | null {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h) return b;
  }
  return null;
}

function overPanel(x: number, y: number): boolean {
  return blockers.some((b) => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h) || !!hitButton(x, y);
}

/** a menu is up: arrows / d-pad move focus, Enter / A activates, Esc / B goes back */
function menuMode(): boolean {
  return overlay !== null || screen === 'title' || screen === 'credits' || screen === 'results' || (screen === 'play' && paused);
}

function back() {
  if (overlay === 'settings') closeSettings();
  else if (overlay === 'confirm') closeConfirm();
  else if (screen === 'credits') {
    screen = 'title';
    focus.id = 'credits';
  } else if (screen === 'play' && paused) resume();
  else return;
  sfx('cancel');
}

function activate() {
  const b = buttons.find((x) => x.nav && x.id === focus.id) ?? null;
  if (b) {
    sfx('click');
    b.run();
  } else {
    const first = buttons.find((x) => x.nav);
    if (first) focus.id = first.id;
  }
  focus.device = 'keys';
}

function openSettings() {
  overlay = 'settings';
  focus.id = `safe-${[0, 0.025, 0.05].findIndex((v) => Math.abs(v - settings.safe) < 0.01)}`;
}
function closeSettings() {
  overlay = null;
  focus.id = screen === 'title' ? 'settings' : 'p-settings';
}
function settingsChanged() {
  saveSettings();
  applyVolumes();
  placeBar();
  clampCam();
}
/** destructive actions ask first; the safe choice has focus */
function confirm(spec: { title: string; body: string; yes: string; no: string; onYes: () => void }) {
  confirmSpec = spec;
  overlay = 'confirm';
  focus.id = 'cf-no';
}
function closeConfirm() {
  overlay = null;
  confirmSpec = null;
  focus.id = 'p-resume';
}
/** leaving a Ranger Year that is still running throws it away */
function yearAtStake(): boolean {
  return screen === 'play' && campaign && !sim.outcome && sim.day > 1;
}
function abandon(then: () => void, what: string) {
  if (!yearAtStake()) return then();
  confirm({
    title: 'Abandon this year?', body: `Your Ranger Year is on day ${sim.day}. ${what} ends it and the route is lost.`,
    yes: 'Abandon', no: 'Keep playing', onYes: () => {
      overlay = null;
      confirmSpec = null;
      then();
    },
  });
}
function pause() {
  paused = true;
  focus.id = 'p-resume';
  sfx('menu');
}
function resume() {
  paused = false;
  overlay = null;
}

cv.addEventListener('mousedown', (e) => {
  unlockAudio();
  const [x, y] = canvasPos(e);
  mouse.x = x;
  mouse.y = y;
  focus.device = 'mouse';
  if (e.button !== 0) return;
  const b = hitButton(x, y);
  if (b) {
    if (!b.id.startsWith('tool-') && !b.id.startsWith('pin-') && !b.id.startsWith('web-')) sfx('click');
    if (b.nav) focus.id = b.id;
    b.run();
    return;
  }
  if (screen === 'play' && !paused && !overlay) {
    const hd = handleAt(x, y);
    if (hd) {
      const w = winState(hd.id)!;
      drag = { id: hd.id, ox: x - w.x, oy: y - w.y, sx: x, sy: y, moved: false };
      raise(hd.id);
      return;
    }
    // clicking a window brings it forward
    const id = Object.keys(winRects).reverse().find((k) => inRect(winRects[k], x, y));
    if (id) raise(id);
  }
  if (screen !== 'play' || paused || overlay || overPanel(x, y)) return;
  mouse.down = true;
  lastPaint = -1;
  const [wx, wy] = screenToWorld(x, y);
  useTool(wx, wy, false);
});
cv.addEventListener('mousemove', (e) => {
  const [x, y] = canvasPos(e);
  if (Math.hypot(x - mouse.x, y - mouse.y) > 3) focus.device = 'mouse';
  mouse.x = x;
  mouse.y = y;
  pointer.x = x;
  pointer.y = y;
  const b = hitButton(x, y);
  if (b?.nav && focus.device === 'mouse') focus.id = b.id; // hover = focus, one highlight at a time
  if (drag) {
    if (Math.hypot(x - drag.sx, y - drag.sy) > 4) drag.moved = true;
    if (drag.moved) {
      const w = winState(drag.id)!;
      w.x = x - drag.ox;
      w.y = y - drag.oy;
      w.moved = true;
    }
  }
  cv.style.cursor = drag?.moved ? 'grabbing' : b ? 'pointer' : handleAt(x, y) ? 'grab' : 'crosshair';
  if (mouse.down && tool === 'habitat' && screen === 'play' && !paused && !overlay && !overPanel(x, y)) {
    const [wx, wy] = screenToWorld(x, y);
    useTool(wx, wy, true);
  }
});
window.addEventListener('mouseup', () => {
  mouse.down = false;
  if (drag) {
    // a click on a title bar folds or unfolds the window; a drag just moves it
    if (!drag.moved) {
      const w = winState(drag.id)!;
      w.collapsed = !w.collapsed;
      sfx(w.collapsed ? 'cancel' : 'cursor');
    }
    drag = null;
    saveLayout();
  }
});

const inRect = (r: Rect, x: number, y: number) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
function handleAt(x: number, y: number) {
  for (let i = handles.length - 1; i >= 0; i--) if (inRect(handles[i], x, y)) return handles[i];
  return null;
}
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (screen === 'play' && !paused && !overlay) setZoom(e.deltaY < 0 ? 2 : 1);
}, { passive: false });
cv.addEventListener('contextmenu', (e) => e.preventDefault());

function setZoom(z: number) {
  if (z === zoom) return;
  // keep the point under the mouse steady
  const [wx, wy] = screenToWorld(mouse.x, mouse.y);
  zoom = z;
  cam.x = wx - mouse.x / zoom;
  cam.y = wy - mouse.y / zoom;
  clampCam();
}

function setTool(t: ToolId) {
  if (t !== tool) sfx('cursor');
  tool = t;
}

function togglePause() {
  if (paused) {
    resume();
    sfx('click');
  } else pause();
}

const NAV_KEYS: Record<string, [number, number]> = {
  arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
};

window.addEventListener('keydown', (e) => {
  unlockAudio();
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
  if (k === 'm') toggleMute();
  if (screen === 'loading') return;
  if (menuMode()) {
    keys.clear();
    if (NAV_KEYS[k]) {
      navigate(buttons.filter((b) => b.nav), ...NAV_KEYS[k]);
      sfx('cursor');
    } else if (k === 'tab') {
      navigate(buttons.filter((b) => b.nav), 0, e.shiftKey ? -1 : 1);
      sfx('cursor');
    } else if (k === 'enter' || k === ' ') activate();
    else if (k === 'escape' || k === 'backspace') back();
    else if (k === 'p' && screen === 'play' && !overlay) togglePause();
    return;
  }
  keys.add(k);
  if (screen !== 'play') return;
  if (k === ' ' || k === 'escape' || k === 'p') pause();
  else if (k === 'enter' && tut !== null) buttons.find((b) => b.id === 'tut-next')?.run();
  else if (k === 'f') speed = speed === 4 ? 1 : speed * 2;
  else if (k === 'z') setZoom(zoom === 2 ? 1 : 2);
  else if (k === 'h') showPanels = !showPanels;
  else {
    const t = TOOLS.find((tt) => tt.key === k);
    if (t) setTool(t.id);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => {
  keys.clear();
  if (screen === 'play' && tut === null && !paused && !dev?.__rrNoBlurPause) pause();
});

// ---------- gamepad: menus with the d-pad / stick + A / B, Start pauses, the left stick walks ----------
const pad = { prev: [] as boolean[], repeat: 0, move: { x: 0, y: 0 } };
function pollPad(dt: number) {
  const gp = [...(navigator.getGamepads?.() ?? [])].find((x) => x && x.connected);
  pad.move = { x: 0, y: 0 };
  if (!gp) return;
  const down = gp.buttons.map((b) => b.pressed);
  const press = (i: number) => down[i] && !pad.prev[i];
  const ax = gp.axes[0] ?? 0;
  const ay = gp.axes[1] ?? 0;
  if (press(0) || press(1) || press(9)) unlockAudio();
  if (menuMode()) {
    let dx = (down[15] ? 1 : 0) - (down[14] ? 1 : 0) || (Math.abs(ax) > 0.55 ? Math.sign(ax) : 0);
    let dy = (down[13] ? 1 : 0) - (down[12] ? 1 : 0) || (Math.abs(ay) > 0.55 ? Math.sign(ay) : 0);
    if (dx && dy) dy = 0;
    pad.repeat -= dt;
    if ((dx || dy) && pad.repeat <= 0) {
      navigate(buttons.filter((b) => b.nav), dx, dy);
      sfx('cursor');
      pad.repeat = pad.repeat < -0.5 ? 0.3 : 0.16;
    } else if (!dx && !dy) pad.repeat = 0;
    void dx;
    if (press(0)) activate();
    if (press(1)) back();
    if (press(9) && screen === 'play' && !overlay) togglePause();
  } else if (screen === 'play') {
    if (Math.hypot(ax, ay) > 0.2) pad.move = { x: ax, y: ay };
    if (press(9)) pause();
    if (press(0) && tut !== null) buttons.find((b) => b.id === 'tut-next')?.run();
  }
  pad.prev = down;
}

// ---------- layout ----------
/** CSS size fits the window; the backing store follows devicePixelRatio (capped at 2x) so text is crisp */
function fit() {
  const s = Math.min(window.innerWidth / W, window.innerHeight / H);
  const cssW = Math.floor(W * s);
  cv.style.width = `${cssW}px`;
  cv.style.height = `${Math.floor(H * s)}px`;
  pxScale = Math.max(1, Math.min(2, Math.ceil((cssW * (window.devicePixelRatio || 1)) / W)));
  if (cv.width !== W * pxScale) {
    cv.width = W * pxScale;
    cv.height = H * pxScale;
  }
}
window.addEventListener('resize', fit);
fit();
placeBar();

// ---------- update ----------
function walkable(x: number, y: number): boolean {
  const c = Math.floor(x / TILE);
  const r = Math.floor((y - 4) / TILE);
  if (!inMap(c, r)) return false;
  const t = sim.map.tiles[idx(c, r)];
  return t !== 'water' && t !== 'forest' && t !== 'bush';
}

function updateRanger(dt: number) {
  let mx = 0;
  let my = 0;
  if (keys.has('w') || keys.has('arrowup')) my -= 1;
  if (keys.has('s') || keys.has('arrowdown')) my += 1;
  if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
  if (keys.has('d') || keys.has('arrowright')) mx += 1;
  if (!mx && !my && (pad.move.x || pad.move.y)) {
    mx = pad.move.x;
    my = pad.move.y;
  }
  if (mx || my) ranger.tx = -1;
  else if (ranger.tx >= 0) {
    const dx = ranger.tx - ranger.x;
    const dy = ranger.ty - ranger.y;
    const d = Math.hypot(dx, dy);
    if (d < 3) ranger.tx = -1;
    else {
      mx = dx / d;
      my = dy / d;
    }
  }
  const len = Math.hypot(mx, my);
  ranger.moving = len > 0;
  if (len > 0) {
    const v = 130 * dt;
    const nx = ranger.x + (mx / len) * v;
    const ny = ranger.y + (my / len) * v;
    const x0 = ranger.x;
    const y0 = ranger.y;
    if (walkable(nx, ny)) {
      ranger.x = nx;
      ranger.y = ny;
    } else if (walkable(nx, ranger.y)) ranger.x = nx;
    else if (walkable(ranger.x, ny)) ranger.y = ny;
    else ranger.tx = -1;
    ranger.x = Math.max(8, Math.min(WORLD_W - 8, ranger.x));
    ranger.y = Math.max(20, Math.min(WORLD_H - 4, ranger.y));
    ranger.walked += Math.hypot(ranger.x - x0, ranger.y - y0);
    ranger.facing = facingFrom(mx, my);
    ranger.stepT += dt;
    if (ranger.stepT > 0.14) {
      ranger.stepT = 0;
      ranger.step = (ranger.step + 1) % 4;
    }
  } else ranger.step = 0;
}

function update(dt: number) {
  time += dt;
  for (const t of toasts) t.t += dt;
  toasts = toasts.filter((t) => t.t < 5);
  const night = nightness(screen === 'play' || screen === 'results' ? dayT : 0.3);
  ambience(dt, night, sim.weather === 'rain' ? 1 : 0, screen !== 'loading' && !paused);
  if (screen === 'title' || screen === 'credits') {
    const drift = settings.reducedMotion ? 0 : 1;
    cam.x = WORLD_W / 2 - viewW() / 2 + Math.sin(time * 0.05) * 300 * drift;
    cam.y = WORLD_H / 2 - viewH() / 2 + Math.sin(time * 0.037) * 90 * drift;
    clampCam();
    agents.update(dt, 0.3, 0);
    return;
  }
  if (screen === 'results') {
    resultsT += dt;
    agents.update(dt, dayT, night);
    return;
  }
  if (screen !== 'play' || paused || overlay) return;
  const frozen = tut !== null; // the tutorial stops the clock (Pokemon keep wandering)
  if (!frozen && (!sim.outcome || freeAfterWin)) {
    dayT += (dt * speed) / P.dayLength;
    while (dayT >= 1) {
      dayT -= 1;
      const ev = sim.step();
      agents.schedule(ev);
      handle(ev);
      bakedFor = '';
      if (sim.outcome && !freeAfterWin) break;
    }
  }
  if (sim.outcome && outcomeT === -1) outcomeT = 0;
  agents.update(dt * Math.min(speed, 2), dayT, night);
  updateRanger(dt);
  if (tut !== null && TUT[tut].done?.()) {
    sfx('goal', 1);
    tutStep(tut + 1);
  }
  // the outcome screen comes up shortly after the year ends (outcomeT -2 = dismissed, keep playing)
  if (outcomeT >= 0) {
    outcomeT += dt;
    if (outcomeT > 1.4) {
      outcomeT = -2;
      screen = 'results';
      resultsT = 0;
      focus.id = 'r-again';
      if (sim.outcome === 'won') {
        sfx('win', 1);
        const s = sim.stars();
        if (s > best) {
          best = s;
          store.set('best', String(s));
        }
      } else sfx('hangup', 1);
    }
  }
  // camera follows the ranger with a dead zone in the middle of the screen (the trailer drives it itself)
  if (dev?.__rrFreeCam) return;
  const mx = viewW() * 0.28;
  const my = viewH() * 0.26;
  let tx = cam.x;
  let ty = cam.y;
  if (ranger.x < cam.x + mx) tx = ranger.x - mx;
  if (ranger.x > cam.x + viewW() - mx) tx = ranger.x - viewW() + mx;
  if (ranger.y < cam.y + my) ty = ranger.y - my;
  if (ranger.y > cam.y + viewH() - my) ty = ranger.y - viewH() + my;
  cam.x += (tx - cam.x) * Math.min(1, dt * 6);
  cam.y += (ty - cam.y) * Math.min(1, dt * 6);
  clampCam();
}

// ---------- draw ----------
/** the species lines that live on a tile type (for the habitat tooltip) */
function homeOf(t: string): string {
  const out: string[] = [];
  for (const l of LINES) {
    const h = DEFS[l].habitat as Record<string, number | undefined>;
    const top = Math.max(...Object.values(h).map((v) => v ?? 0));
    if (top && (h[t] ?? 0) >= top * 0.5) out.push(DEFS[l].name);
  }
  if (t === 'bush') out.push('Rattata', 'Sentret');
  return [...new Set(out)].join(', ');
}

function drawWorld() {
  const key = `${sim.day}|${sim.season}`;
  if (bakedFor !== key) {
    bakeMap(mapCv, sim.map, sim.season);
    bakedFor = key;
  }
  g.save();
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#2a5a2a';
  g.fillRect(0, 0, W, H);
  g.scale(zoom, zoom);
  g.translate(-Math.round(cam.x * zoom) / zoom, -Math.round(cam.y * zoom) / zoom);
  g.drawImage(mapCv, 0, 0);
  drawDynamicTiles(g, sim.map, time, cam.x, cam.y, cam.x + viewW(), cam.y + viewH());
  // hover tile
  if (screen === 'play' && !paused && !overPanel(mouse.x, mouse.y) && (tool === 'habitat' || tool === 'plant')) {
    const [wx, wy] = screenToWorld(mouse.x, mouse.y);
    const [c, r] = tool === 'habitat' ? brushAt(wx, wy) : [Math.floor(wx / TILE), Math.floor(wy / TILE)];
    const n = tool === 'habitat' ? 2 : 1;
    if (inMap(c, r)) {
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = 2 / zoom;
      g.strokeRect(c * TILE + 1, r * TILE + 1, TILE * n - 2, TILE * n - 2);
    }
  }
  g.restore();

  // sprites in screen space at integer scale, back to front
  type Drawable = { y: number; draw: () => void };
  const list: Drawable[] = [];
  const sx = (wx: number) => Math.round((wx - cam.x) * zoom);
  const sy = (wy: number) => Math.round((wy - cam.y) * zoom);
  for (const a of agents.list.values()) {
    if (!a.visible) continue;
    const x = sx(a.x);
    const y = sy(a.y);
    if (x < -60 || y < -80 || x > W + 60 || y > H + 80) continue;
    // a bird on the wing is above the canopy, so it sorts in front of the trees around it
    const air = DEFS[a.sp].flier && !a.asleep ? 40 : 0;
    list.push({ y: a.y + air, draw: () => drawAgent(a, x, y) });
  }
  // trees and bushes, sorted with everyone else: whoever stands behind one is hidden by it
  const c0 = Math.max(0, Math.floor(cam.x / TILE) - 1);
  const c1 = Math.min(COLS - 1, Math.floor((cam.x + viewW()) / TILE) + 1);
  const r0 = Math.max(0, Math.floor(cam.y / TILE));
  const r1 = Math.min(ROWS - 1, Math.floor((cam.y + viewH()) / TILE) + 2);
  const season = sim.season;
  const world = () => {
    g.save();
    g.imageSmoothingEnabled = false;
    g.translate(-Math.round(cam.x * zoom), -Math.round(cam.y * zoom));
    g.scale(zoom, zoom);
  };
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const i = idx(c, r);
      const d = propDepth(sim.map, i);
      if (d < 0) continue;
      list.push({
        y: d,
        draw: () => {
          world();
          drawPropCell(g, sim.map, i, season);
          g.restore();
        },
      });
    }
  if (screen !== 'title' && screen !== 'credits')
    list.push({
      y: ranger.y,
      draw: () => {
        const x = sx(ranger.x);
        const y = sy(ranger.y);
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.beginPath();
        g.ellipse(x, y - 2, 9 * zoom, 3.5 * zoom, 0, 0, Math.PI * 2);
        g.fill();
        drawTrainer(g, RANGER, ranger.facing, ranger.moving ? ranger.step : 0, x, y + 2 * zoom, zoom / 2);
        tallGrass(ranger.x, ranger.y + 2);
      },
    });
  list.sort((a, b) => a.y - b.y);
  for (const d of list) d.draw();

  // fx
  for (const f of agents.fx) {
    const x = sx(f.x);
    const y = sy(f.y) - f.t * 30;
    g.save();
    g.globalAlpha = Math.max(0, 1 - f.t / 1.6);
    if (f.kind === 'heart') {
      g.fillStyle = '#ff6a8a';
      g.beginPath();
      g.arc(x - 4, y, 5, 0, Math.PI * 2);
      g.arc(x + 4, y, 5, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(x - 9, y + 2);
      g.lineTo(x, y + 11);
      g.lineTo(x + 9, y + 2);
      g.fill();
    } else if (f.kind === 'spark') {
      g.fillStyle = '#fff6a0';
      for (let k = 0; k < 5; k++) star(g, x + Math.cos(k * 1.3 + f.t * 4) * 18, y + Math.sin(k * 1.3 + f.t * 4) * 12, 6);
    } else if (f.kind === 'bang') {
      g.fillStyle = '#fff';
      star(g, x, y, 10 + f.t * 8);
    } else if (f.kind === 'puff') {
      g.fillStyle = 'rgba(255,255,255,0.8)';
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.arc(x + Math.cos(k * 1.6) * f.t * 20, y + Math.sin(k * 1.6) * f.t * 12, 7, 0, Math.PI * 2);
        g.fill();
      }
    } else if (f.kind === 'leaf') {
      g.fillStyle = '#5ab84a';
      star(g, x, y, 8);
    }
    if (f.text) {
      g.font = font(14);
      g.textAlign = 'center';
      g.lineWidth = 3;
      g.strokeStyle = '#3a2410';
      g.strokeText(f.text, x, y - 16);
      g.fillStyle = '#fff';
      g.fillText(f.text, x, y - 16);
    }
    g.restore();
  }
}

/** HGSS-style: whoever stands in tall grass has their feet hidden in it */
function tallGrass(wx: number, wy: number) {
  const c = Math.floor(wx / TILE);
  const r = Math.floor((wy - 2) / TILE);
  if (!inMap(c, r)) return;
  const i = idx(c, r);
  if (sim.map.tiles[i] !== 'tall' || sim.map.foliage[i] < 0.3 || sim.season === 'Winter') return;
  g.save();
  g.imageSmoothingEnabled = false;
  g.translate(-Math.round(cam.x * zoom), -Math.round(cam.y * zoom));
  g.scale(zoom, zoom);
  g.globalAlpha = Math.min(1, 0.4 + sim.map.foliage[i]);
  drawSub(g, 'fill_tall', 4, 4, 24, 11, Math.round(wx - 12), Math.round(wy - 9));
  g.restore();
}

function drawAgent(a: Agent, x: number, y: number) {
  const e = sprite(a.sp);
  const d = DEFS[a.sp];
  const scale = zoom;
  const fly = d.flier && !a.asleep ? ((14 + Math.sin(a.bob * 3) * 3) * zoom) / 2 : 0;
  const hop = a.hop > 0 ? (Math.sin((a.hop / 0.6) * Math.PI) * 10 * zoom) / 2 : 0;
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.beginPath();
  g.ellipse(x, y, ((fly ? 6 : 9) * zoom) / 2 * 1.4, ((3 * zoom) / 2) * 1.4, 0, 0, Math.PI * 2);
  g.fill();
  if (!e) {
    g.fillStyle = d.color;
    g.beginPath();
    g.arc(x, y - 8 * zoom - fly, 6 * zoom, 0, Math.PI * 2);
    g.fill();
    return;
  }
  let anim = a.anim;
  let t = a.animT;
  let alpha = 1;
  if (a.dying > 0) {
    if (a.leaving) {
      anim = 'Hop';
      alpha = Math.max(0, 1 - a.dying / 1.6);
    } else {
      anim = a.dying < 0.35 ? 'Hurt' : 'Faint';
      t = a.dying < 0.35 ? a.dying : a.dying - 0.35;
      alpha = Math.max(0, 1 - Math.max(0, a.dying - 0.9) / 0.7);
    }
  } else if (a.dying < 0) anim = 'Idle';
  const sheet = e.anims[anim] ?? e.anims.Idle!;
  const loop = !(a.dying > 0 && !a.leaving) && anim !== 'Attack';
  let frame = frameAt(sheet, t, loop);
  if (a.asleep) frame = 0;
  if (anim === 'Attack' && t > animLength(sheet)) frame = 0;
  const dir = dirFrom(a.dx || 0.01, a.dy);
  const cy = y - (sheet.fh * scale) / 2 + 6 * scale - fly - hop;
  drawPmd(g, e, anim, a.asleep ? 0 : dir, frame, x, cy, { scale, alpha, flash: a.flash });
  if (!fly && !hop && a.dying === 0) tallGrass(a.x, a.y);
  if (a.asleep) {
    const zt = (time * 0.8 + a.id * 0.37) % 1;
    g.save();
    g.globalAlpha = 1 - zt;
    text(g, 'z', x + (10 * zoom) / 2 + zt * 10, y - (22 * zoom) / 2 - zt * 16, 10 + zoom * 3, '#e8f0ff', 'center');
    g.restore();
  }
  if (tagged && tagged.id === a.id) {
    const ty = y - sheet.fh * scale + 4 * scale - fly - hop - 6;
    g.save();
    g.fillStyle = '#ffd84a';
    g.strokeStyle = '#5a2a10';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, ty + 8);
    g.lineTo(x - 7, ty - 2);
    g.lineTo(x + 7, ty - 2);
    g.closePath();
    g.fill();
    g.stroke();
    g.font = font(13);
    g.textAlign = 'center';
    g.lineWidth = 3;
    g.strokeText(tagged.name, x, ty - 10);
    g.fillStyle = '#fff';
    g.fillText(tagged.name, x, ty - 10);
    g.restore();
  }
}

const TAG_H = 196;
/** tagged Pokemon card body: who it is, how hungry it is, what happens next */
function drawTagCard(x: number, y: number) {
  const ind = sim.pop.find((p) => p.id === tagged!.id);
  const sp = ind?.sp ?? tagged!.sp;
  panel(g, x, y, 300, TAG_H, `Tagged: ${tagged!.name}`);
  buttons.push({ x: x + 238, y: y + 9, w: 26, h: 26, id: 'untag', run: () => (tagged = null) });
  text(g, 'x', x + 251, y + 22, 16, C.inkSoft, 'center');
  const by = y + 34;
  g.fillStyle = '#fffaf0';
  rr(g, x + 18, by + 10, 64, 64, 8);
  g.fill();
  portrait(g, sp, x + 50, by + 42, 56, ind ? 1 : 0.4);
  text(g, DEFS[sp].name, x + 96, by + 22, 17, C.ink);
  text(g, `#${String(tagged!.id).padStart(3, '0')}${ind ? `  -  age ${ind.age} days` : ''}`, x + 96, by + 42, 13, C.inkSoft, 'left', false);
  if (ind) {
    text(g, DEFS[sp].nocturnal ? 'Night owl' : 'Day active', x + 96, by + 62, 12, C.inkSoft, 'left', false);
    text(g, 'Hunger', x + 18, by + 94, 13, C.ink);
    const hu = Math.min(1, ind.hunger);
    g.fillStyle = 'rgba(122,90,58,0.2)';
    rr(g, x + 80, by + 87, 196, 12, 5);
    g.fill();
    g.fillStyle = hu > 0.7 ? C.red : hu > 0.4 ? C.amber : C.green;
    rr(g, x + 80, by + 87, Math.max(8, 196 * hu), 12, 5);
    g.fill();
    const feeling = hu > 0.75 ? 'Starving!' : hu > 0.45 ? 'Hungry' : hu > 0.2 ? 'Peckish' : 'Well fed';
    text(g, `${feeling}  -  ${DEFS[sp].name} food supply ${Math.round(sim.sat[sp] * 100)}%`, x + 18, by + 116, 12, C.ink, 'left', false);
    const ev = DEFS[sp].evolve;
    const note = ev ? `Evolves into ${DEFS[ev.to].name} after ${ev.after}+ days when fed` : DEFS[sp].need === 0 ? 'Makes its own food from sun and rain' : 'Pinned on the population graph';
    text(g, note, x + 18, by + 138, 12, C.inkSoft, 'left', false);
  } else {
    const ob = agents.obituary.get(tagged!.id) ?? 'is no longer on the route.';
    wrap(g, `${tagged!.name} ${ob}`, x + 18, by + 98, 264, 14, 18, C.ink);
  }
}

interface WinDef {
  id: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  draw: (x: number, y: number) => void;
}

/** the HUD: a docked top bar and toolbar, and movable / foldable windows, all inside the safe zone */
function drawHud() {
  const S = safeRect();
  placeBar();
  const gap = 8;
  handles = [];
  winRects = {};
  yearRect = drawTopBar(g, sim, S.x, S.y, S.w, dayT, speed, paused, buttons, (s) => {
    speed = s;
    resume();
  }, togglePause);
  blockers.push({ x: S.x, y: S.y, w: S.w, h: TOPBAR_H });
  const top = S.y + TOPBAR_H + gap;
  const defs: WinDef[] = [];
  if (showPanels) {
    const togglePin = (s: SpeciesId) => {
      if (pinned.has(s)) pinned.delete(s);
      else pinned.add(s);
    };
    defs.push({ id: 'web', title: 'Food Web', x: S.x, y: top, w: 300, h: 262, draw: (x, y) => drawFoodWeb(g, sim, x, y, 300, 262, mouse, buttons, togglePin) });
    defs.push({ id: 'pop', title: 'Population', x: S.x + S.w - 300, y: top, w: 300, h: 262, draw: (x, y) => drawPopulation(g, sim, x, y, 300, 262, pinned, buttons, togglePin) });
    defs.push({ id: 'station', title: 'Ranger Station', x: S.x + S.w - 300, y: top + 262 + gap, w: 300, h: STATION_H, draw: (x, y) => drawStation(g, sim, x, y, 300) });
    if (sim.incident) {
      const cw = 400;
      defs.push({ id: 'crisis', title: 'Crisis', x: (W - cw) / 2, y: top, w: cw, h: crisisHeight(g, sim, cw), draw: (x, y) => drawCrisis(g, sim, x, y, cw) });
    }
    if (tagged) {
      // bottom-left; lifted above the toolbar when they would touch
      const ty = S.x + 300 + gap > BAR.x ? BAR.y - TAG_H - gap : S.y + S.h - TAG_H;
      defs.push({ id: 'tag', title: `Tagged: ${tagged.name}`, x: S.x, y: ty, w: 300, h: TAG_H, draw: (x, y) => drawTagCard(x, y) });
    }
  }
  const z = (id: string) => (winOrder.includes(id) ? winOrder.indexOf(id) : 1e3);
  defs.sort((a, b) => z(a.id) - z(b.id));
  for (const d of defs) {
    const s = win(d.id, d.x, d.y, d.w, d.h, { top, bar: { x: BAR.x, y: BAR.y, w: BAR.w, h: BAR.h } });
    const h = s.collapsed ? WIN_HEADER : d.h;
    if (s.collapsed) panel(g, s.x, s.y, d.w, h, d.title);
    else d.draw(s.x, s.y);
    const hd = { id: d.id, x: s.x + 8, y: s.y + 6, w: d.w - (d.id === 'tag' ? 70 : 16), h: 30 };
    windowChrome(g, s.x, s.y, d.w, s.collapsed, drag?.id === d.id || inRect(hd, mouse.x, mouse.y));
    handles.push(hd);
    winRects[d.id] = { x: s.x, y: s.y, w: d.w, h };
    blockers.push(winRects[d.id]);
  }
  // toasts and the tool strips live in the band between windows that sit low on the left and on the right
  const low = Object.values(winRects).filter((r) => r.y + r.h > BAR.y - 260);
  const lows = low.filter((r) => r.x + r.w / 2 < W / 2);
  const highs = low.filter((r) => r.x + r.w / 2 >= W / 2);
  const band = {
    x0: lows.length ? Math.max(...lows.map((r) => r.x + r.w)) + gap : S.x,
    x1: highs.length ? Math.min(...highs.map((r) => r.x)) - gap : S.x + S.w,
  };
  drawToolbar(g, sim, tool, brush, buttons, setTool, (b) => (brush = b), doWeather, doReintro, band);
  blockers.push({ x: BAR.x, y: BAR.y, w: BAR.w, h: BAR.h });
  // the tool's option strip above the bar (as tall as drawToolbar draws it)
  const strip = tool === 'reintro' ? 92 : tool === 'habitat' || tool === 'weather' ? 66 : tool === 'move' ? 0 : 34;
  if (strip) blockers.push({ x: Math.max(W / 2 - 340, band.x0), y: BAR.y - strip, w: Math.min(680, band.x1 - Math.max(W / 2 - 340, band.x0)), h: strip });
  drawToasts(g, toasts, tool, band);
  if (settings.hints) {
    plateText('WASD walk  Space pause  F speed', S.x + S.w, BAR.y + BAR.h - 36, 'right');
    plateText(`Z zoom  H panels  M sound${isMuted() ? ' (off)' : ''}`, S.x + S.w, BAR.y + BAR.h - 12, 'right');
  }
  // hover tooltip
  if (!overPanel(mouse.x, mouse.y) && screen === 'play' && !paused && !overlay && !drag) {
    const [wx, wy] = screenToWorld(mouse.x, mouse.y);
    let tip = '';
    if (tool === 'tag' || tool === 'relocate' || tool === 'move') {
      const a = agents.pick(wx, wy, 26);
      if (a) {
        const ind = sim.pop.find((p) => p.id === a.id);
        if (ind) tip = `${ind.name} the ${DEFS[a.sp].name}${a.asleep ? ' (sleeping)' : ''}`;
      }
    }
    if (!tip && (tool === 'habitat' || tool === 'plant')) {
      const c = Math.floor(wx / TILE);
      const r = Math.floor(wy / TILE);
      if (inMap(c, r)) {
        const i = idx(c, r);
        const t = sim.map.tiles[i];
        const name = { water: 'River', bridge: 'Bridge', path: 'Path', meadow: 'Meadow', tall: 'Tall grass', forest: 'Forest', bush: 'Berry bush', dirt: 'Bare ground' }[t];
        tip = name + (sim.map.foliage[i] > 0 ? ` - leaves ${Math.round(sim.map.foliage[i] * 100)}%` : '') + (t === 'bush' ? ` - ${Math.round(sim.map.berries[i])} berries` : '');
        const home = homeOf(t);
        if (home) tip += `  -  home of ${home}`;
      }
    }
    if (tip) {
      g.font = font(13);
      const tw = g.measureText(tip).width + 16;
      // beside the cursor, kept inside the safe zone
      const tx = Math.max(S.x, Math.min(S.x + S.w - tw, mouse.x + 14));
      const ty = Math.max(S.y, Math.min(S.y + S.h - 22, mouse.y + 18));
      g.fillStyle = 'rgba(40,24,10,0.88)';
      rr(g, tx, ty, tw, 22, 6);
      g.fill();
      audit.float = true;
      text(g, tip, tx + 8, ty + 11, 13, '#fff');
      audit.float = false;
    }
  }
  if (tut !== null && !paused && !overlay) {
    const s = TUT[tut];
    const cw = 360;
    const at: Rect = { x: (W - cw) / 2, y: top, w: cw, h: 0 };
    const r = drawCoach(g, buttons, at, {
      step: tut, steps: TUT.length, title: s.title, body: s.body, task: s.task ?? null, next: s.next ?? 'Next', focus: s.focus?.() ?? null, time, mouse,
      onNext: () => tutStep(tut! + 1),
      onSkip: () => {
        tutStep(null);
        toast('Tutorial skipped - the Ranger Year begins!', 'good');
      },
    });
    blockers.push(r);
  }
}

/** small text over the world, on a dark plate so it reads over any terrain */
function plateText(s: string, x: number, y: number, align: 'left' | 'right', px = 12) {
  g.font = font(px, false);
  const tw = g.measureText(s).width;
  const x0 = align === 'right' ? x - tw - 16 : x;
  g.fillStyle = 'rgba(28,20,10,0.62)';
  rr(g, x0, y - px / 2 - 5, tw + 16, px + 10, 6);
  g.fill();
  text(g, s, x0 + 8, y, px, 'rgba(255,255,255,0.95)', 'left', false);
}

/** a menu's dimming scrim fades in (not under reduced motion) */
function fadeIn(): number {
  return settings.reducedMotion ? 1 : Math.min(1, shownT / 0.18);
}

function frame() {
  buttons = [];
  blockers = [];
  g.setTransform(pxScale, 0, 0, pxScale, 0, 0);
  g.imageSmoothingEnabled = false;
  if (screen === 'loading') {
    g.fillStyle = '#1e3a24';
    g.fillRect(0, 0, W, H);
    text(g, 'Loading the route...', W / 2, H / 2, 22, '#f7ead0', 'center');
    return;
  }
  const key = `${screen}|${paused}|${overlay}`;
  if (key !== shownKey) {
    shownKey = key;
    shownT = 0;
  }
  audit.world = true;
  drawWorld();
  const tod = screen === 'title' || screen === 'credits' ? 0.3 : dayT;
  g.save();
  drawTint(g, tod, sim.weather, W, H, speed >= 4 ? 0.4 : speed === 2 ? 0.7 : 1);
  g.restore();
  drawWeather(g, sim.weather, paused ? 0 : 1 / 60, W, H, screen === 'play' ? Math.min(2, speed) : 1);
  audit.world = false;
  setFade(overlay ? 1 : fadeIn());
  if (screen === 'title') {
    g.save();
    drawTitle(g, buttons, {
      time, best, played: played && store.get('tutorial') === '1', mouse,
      play: () => newGame(Math.floor(Math.random() * 1e6), true, store.get('tutorial') !== '1'),
      tutorial: () => newGame(Math.floor(Math.random() * 1e6), true, true),
      free: () => newGame(Math.floor(Math.random() * 1e6), false, false),
      credits: () => {
        screen = 'credits';
        focus.id = 'c-back';
      },
      settings: openSettings,
    });
    g.restore();
  } else if (screen === 'credits') {
    g.save();
    drawCredits(g, buttons, mouse, back);
    g.restore();
  } else if (!(dev && dev.__rrNoHud)) {
    drawHud();
    if (screen === 'results') {
      buttons = [];
      drawResults(g, buttons, sim, resultsT, mouse, {
        watch: () => {
          screen = 'play';
          freeAfterWin = true;
          toast('Free play: the route is yours to keep tending', 'good');
        },
        again: () => newGame(Math.floor(Math.random() * 1e6), campaign, false),
        title: toTitle,
      });
    } else if (paused) {
      // only the pause menu is clickable while it is up
      buttons = [];
      g.save();
      drawPause(g, buttons, mouse, {
        resume, settings: openSettings,
        restart: () => abandon(() => newGame(Math.floor(Math.random() * 1e6), campaign, false), 'Starting a new route'),
        title: () => abandon(toTitle, 'Going back to the title'),
      });
      g.restore();
    }
  }
  if (overlay) {
    buttons = [];
    setFade(fadeIn());
    g.save();
    if (overlay === 'settings')
      drawSettings(g, buttons, mouse, {
        change: settingsChanged, back: closeSettings, resetLayout: () => {
          resetLayout();
          toast('Panels are back in their default spots', 'good');
        },
      });
    else if (confirmSpec) drawConfirm(g, buttons, mouse, { ...confirmSpec, onNo: closeConfirm });
    g.restore();
  }
}

/** dev-only: the trailer has no OS cursor, so it draws one */
function drawCursor() {
  const { x, y } = mouse;
  g.save();
  g.fillStyle = '#fff';
  g.strokeStyle = '#2a1a0a';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y + 22);
  g.lineTo(x + 6, y + 17);
  g.lineTo(x + 10, y + 26);
  g.lineTo(x + 14, y + 24);
  g.lineTo(x + 10, y + 15);
  g.lineTo(x + 17, y + 15);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  shownT += dt;
  pollPad(dt);
  if (screen !== 'loading') update(dt);
  frame();
  if (dev?.__rrCursor) drawCursor();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/** Pixelify Sans ships with the game (assets/fonts, SIL OFL); the UI falls back to Trebuchet MS meanwhile */
async function loadFont(): Promise<void> {
  try {
    const ff = new FontFace('Pixelify Sans', `url(${fontUrl})`, { weight: '400 700' });
    document.fonts.add(ff);
    await ff.load();
  } catch {
    /* fallback font */
  }
}

(async () => {
  try {
    await loadTiles();
    // image decode() can stall in a background tab; never hold the title screen hostage to it
    await Promise.race([
      Promise.all([loadSprites([...SPECIES]), preloadTrainers([RANGER]), loadFont()]),
      new Promise((r) => setTimeout(r, 6000)),
    ]);
  } catch (err) {
    console.warn('asset load failed', err);
  }
  toTitle();
  cam.x = (WORLD_W - viewW()) / 2;
  cam.y = (WORLD_H - viewH()) / 2;
})();

if (import.meta.env.DEV) {
  // test hooks for headless verification and the trailer (stripped from production builds)
  (window as unknown as { rr: unknown }).rr = {
    get sim() {
      return sim;
    },
    get agents() {
      return agents;
    },
    newGame,
    skip(days: number) {
      for (let i = 0; i < days && !sim.outcome; i++) {
        const ev = sim.step();
        agents.schedule(ev);
        handle(ev);
      }
      bakedFor = '';
    },
    /** advance real time without rAF (hidden panes throttle it) */
    tick(sec: number) {
      for (let t = 0; t < sec; t += 1 / 60) update(1 / 60);
      frame();
    },
    set: (o: { paused?: boolean; speed?: number; zoom?: number; tool?: ToolId; brush?: Brush; showPanels?: boolean; dayT?: number; screen?: Screen }) => {
      if (o.paused !== undefined) paused = o.paused;
      if (o.speed !== undefined) speed = o.speed;
      if (o.zoom !== undefined) zoom = o.zoom;
      if (o.tool !== undefined) tool = o.tool;
      if (o.brush !== undefined) brush = o.brush;
      if (o.showPanels !== undefined) showPanels = o.showPanels;
      if (o.dayT !== undefined) dayT = o.dayT;
      if (o.screen !== undefined) screen = o.screen;
      clampCam();
    },
    tutStep,
    ranger,
    cam,
    toasts: () => toasts,
    audio: audioProbe,
    buttons: () => buttons.map((b) => ({ id: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 })),
    /** layout audit of the current frame (see render/ui.ts checkAudit) */
    audit() {
      audit.on = true;
      audit.items = [];
      frame();
      audit.on = false;
      return checkAudit(buttons);
    },
    settings,
    setSafe(v: number) {
      settings.safe = v;
      settingsChanged();
    },
    openSettings,
    confirm: () => abandon(() => undefined, 'This'),
    /** windows: fold / unfold all, move one (canvas coordinates), back to defaults */
    fold(v: boolean) {
      for (const id of Object.keys(winRects)) winState(id)!.collapsed = v;
    },
    move(id: string, x: number, y: number) {
      const w = winState(id);
      if (w) Object.assign(w, { x, y, moved: true });
    },
    resetLayout,
    get windows() {
      return winRects;
    },
    pin: (sp: SpeciesId) => pinned.add(sp),
    tag(id: number) {
      const ind = sim.pop.find((p) => p.id === id);
      if (!ind) return;
      sim.tag(id);
      tagged = { id, sp: ind.sp, name: ind.name };
      pinned.add(ind.sp);
    },
    /** client (page) coordinates of a world point, for scripted clicks */
    client(wx: number, wy: number) {
      const rect = cv.getBoundingClientRect();
      return [rect.left + (((wx - cam.x) * zoom) / W) * rect.width, rect.top + (((wy - cam.y) * zoom) / H) * rect.height];
    },
    get state() {
      return { screen, paused, overlay, focus: focus.id, focusDevice: focus.device, px: pxScale, speed, zoom, tool, brush, dayT, tut, tagged, outcome: sim.outcome, toasts: toasts.map((t) => t.text), cam: { ...cam }, ranger: { x: ranger.x, y: ranger.y } };
    },
    COLS,
    ROWS,
  };
}
