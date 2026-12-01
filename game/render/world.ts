// Procedural route art: bakes the tile map (grass, tall grass, forest, river, bridge, berry bushes, path) into an
// offscreen canvas once per day / habitat edit, plus per-frame water shimmer, berries, weather and day-night tint.

import { BRIDGE_ROW, COLS, ROWS, TILE, idx, inMap, rng } from '../sim/map.ts';
import type { RouteMap, Tile } from '../sim/map.ts';
import type { Season, Weather } from '../sim/sim.ts';
import { drawAutotile, drawPiece, drawProp, pieceSize } from './tiles.ts';
import { settings } from './ui.ts';

export const WORLD_W = COLS * TILE;
export const WORLD_H = ROWS * TILE;

/** Bakes the static route layer from the HGSS atlas. Leaf cover shows as dry ground, faded tall grass and
 * dried / bare trees; seasons swap the trees (autumn colours, snow) and tint the ground. */
export function bakeMap(cv: HTMLCanvasElement, m: RouteMap, season: Season): void {
  cv.width = WORLD_W;
  cv.height = WORLD_H;
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const T = TILE;
  const R = rng(99);
  const at = (c: number, r: number): Tile | null => (inMap(c, r) ? m.tiles[idx(c, r)] : null);
  const winter = season === 'Winter';

  // grass, a few speckled 16 px tiles
  for (let y = 0; y < WORLD_H; y += 16)
    for (let x = 0; x < WORLD_W; x += 16) {
      const k = R();
      drawPiece(g, k < 0.86 ? 'grass_0' : k < 0.95 ? 'grass_1' : 'grass_2', x, y);
    }
  // stripped leaf cover: the ground dries out under it
  for (let i = 0; i < m.tiles.length; i++) {
    const t = m.tiles[i];
    if (t === 'water' || t === 'bridge' || t === 'path' || t === 'dirt') continue;
    const dryK = Math.max(0, Math.min(1, (0.68 - m.foliage[i]) / 0.55));
    if (dryK <= 0.04) continue;
    const c = i % COLS;
    const r = (i / COLS) | 0;
    // soft round patches that merge into each other, not tile squares
    const cx = c * T + T / 2;
    const cy = r * T + T / 2;
    const grd = g.createRadialGradient(cx, cy, 2, cx, cy, T * 0.85);
    grd.addColorStop(0, `rgba(206,176,96,${0.72 * dryK})`);
    grd.addColorStop(0.55, `rgba(206,176,96,${0.5 * dryK})`);
    grd.addColorStop(1, 'rgba(206,176,96,0)');
    g.fillStyle = grd;
    g.fillRect(cx - T, cy - T, T * 2, T * 2);
    if (dryK > 0.6) {
      g.globalAlpha = (dryK - 0.6) / 0.4;
      drawPiece(g, m.deco[i] > 0.5 ? 'grass_3' : 'grass_4', c * T + 8, r * T + 8);
      g.globalAlpha = 1;
    }
  }
  drawAutotile(g, 'at_dirt', 'fill_dirt', COLS, ROWS, T, (c, r) => at(c, r) === 'dirt');
  drawAutotile(g, 'at_sand', 'fill_sand', COLS, ROWS, T, (c, r) => at(c, r) === 'path');
  // meadow flowers and tufts
  if (!winter)
    for (let i = 0; i < m.tiles.length; i++) {
      const t = m.tiles[i];
      const d = m.deco[i];
      if ((t !== 'meadow' && t !== 'bush') || d < 0.82 || m.foliage[i] < 0.45) continue;
      const c = i % COLS;
      const r = (i / COLS) | 0;
      const ox = c * T + ((d * 97) % 16);
      const oy = r * T + ((d * 53) % 16);
      drawPiece(g, d > 0.95 ? 'flower_w' : d > 0.9 ? 'flower_o' : 'tuft', ox, oy);
    }
  // a few stones on the open ground
  for (let i = 0; i < m.tiles.length; i++) {
    const t = m.tiles[i];
    const d = m.deco[i];
    if ((t !== 'meadow' && t !== 'dirt') || d < 0.5 || d > (t === 'dirt' ? 0.6 : 0.505)) continue;
    drawPiece(g, 'rock_s2', (i % COLS) * T + 8, ((i / COLS) | 0) * T + 8);
  }
  drawAutotile(g, 'at_tall', 'fill_tall', COLS, ROWS, T, (c, r) => at(c, r) === 'tall', (c, r) => 0.25 + 0.75 * Math.min(1, m.foliage[idx(c, r)] / 0.7));
  if (winter || season === 'Autumn') {
    g.fillStyle = winter ? 'rgba(238,244,252,0.62)' : 'rgba(226,170,70,0.13)';
    for (let i = 0; i < m.tiles.length; i++) {
      const t = m.tiles[i];
      if (t !== 'water' && t !== 'bridge') g.fillRect((i % COLS) * T, ((i / COLS) | 0) * T, T, T);
    }
  }
  // river, with lilies in the calm bits
  drawAutotile(g, 'at_pond', 'fill_pond', COLS, ROWS, T, (c, r) => at(c, r) === 'water' || at(c, r) === 'bridge');
  if (winter) {
    // icy river: frosts the pond banks too, so no green rim is left around the water
    g.fillStyle = 'rgba(232,242,255,0.45)';
    for (let i = 0; i < m.tiles.length; i++) if (m.tiles[i] === 'water' || m.tiles[i] === 'bridge') g.fillRect((i % COLS) * T, ((i / COLS) | 0) * T, T, T);
  } else
    for (let i = 0; i < m.tiles.length; i++) {
      if (m.tiles[i] !== 'water' || m.deco[i] < 0.9) continue;
      const c = i % COLS;
      const r = (i / COLS) | 0;
      if (at(c - 1, r) === 'water' && at(c + 1, r) === 'water') continue; // keep the lilies near the banks
      drawPiece(g, 'lilies', c * T, r * T);
    }
  // bridge over the river on the path row
  let b0 = -1;
  let b1 = -1;
  for (let c = 0; c < COLS; c++)
    if (at(c, BRIDGE_ROW) === 'bridge') {
      if (b0 < 0) b0 = c;
      b1 = c;
    }
  if (b0 >= 0) {
    const { h } = pieceSize('bridge');
    drawProp(g, 'bridge', ((b0 + b1 + 1) / 2) * T, BRIDGE_ROW * T + T / 2 + h / 2);
  }

  // bushes and trees are not baked: they are props sorted with the Pokemon (drawPropCell), so whoever stands
  // behind a tree is hidden by it
}

/** depth of the prop on tile i (its base, in world px), or -1 when the tile has none */
export function propDepth(m: RouteMap, i: number): number {
  const t = m.tiles[i];
  if (t !== 'forest' && t !== 'bush') return -1;
  return ((i / COLS) | 0) * TILE + TILE + (t === 'forest' ? 2 : 0);
}

/** Draws the bush (with its berries) or tree on tile i, in world coordinates. */
export function drawPropCell(g: CanvasRenderingContext2D, m: RouteMap, i: number, season: Season): void {
  const T = TILE;
  const c = i % COLS;
  const r = (i / COLS) | 0;
  const t = m.tiles[i];
  const f = m.foliage[i];
  const d = m.deco[i];
  const winter = season === 'Winter';
  if (t === 'bush') {
    drawPiece(g, d > 0.5 ? 'bush_a' : 'bush_b', c * T, r * T, winter ? 'frost' : f < 0.4 ? 'dry' : false);
    const n = Math.round(m.berries[i]);
    const cx = c * T + T / 2;
    const cy = r * T + T / 2 + 2;
    for (let k = 0; k < n; k++) {
      const a = k * 2.4 + d * 6;
      const rr = 4 + (k % 3) * 3;
      const bx = Math.round(cx + Math.cos(a) * rr);
      const by = Math.round(cy - 2 + Math.sin(a) * rr * 0.8);
      g.fillStyle = k % 3 === 0 ? '#7a4ad8' : '#e0303e';
      g.fillRect(bx - 2, by - 2, 4, 4);
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.fillRect(bx - 1, by - 1, 1, 1);
    }
  } else if (t === 'forest') {
    const x = c * T + T / 2;
    const y = r * T + T + 2;
    if (f < 0.2) drawProp(g, d > 0.7 ? 'stump' : 'dead_tree', x, y, winter ? 'frost' : false);
    else {
      const name = winter ? 'tree_snow' : season === 'Autumn' ? (d > 0.4 ? 'tree_autumn' : 'tree_autumn2') : season === 'Spring' ? (d > 0.3 ? 'tree_light' : 'tree_dark') : d > 0.65 ? 'tree_light' : 'tree_dark';
      drawProp(g, name, x, y, f < 0.42 && !winter ? 'dry' : false);
    }
  }
}

/** Water shimmer (every frame). */
export function drawDynamicTiles(g: CanvasRenderingContext2D, m: RouteMap, t: number, x0: number, y0: number, x1: number, y1: number): void {
  const T = TILE;
  const c0 = Math.max(0, Math.floor(x0 / T));
  const c1 = Math.min(COLS - 1, Math.floor(x1 / T));
  const r0 = Math.max(0, Math.floor(y0 / T));
  const r1 = Math.min(ROWS - 1, Math.floor(y1 / T));
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const i = idx(c, r);
      const tl = m.tiles[i];
      if (tl === 'water') {
        const ph = (t * 0.6 + m.deco[i] * 7 + r * 0.3) % 1;
        g.fillStyle = 'rgba(200,230,255,0.55)';
        g.fillRect(c * T + ((ph * T) | 0) - 4, r * T + 6 + ((m.deco[i] * 17) | 0), 7, 2);
        g.fillStyle = 'rgba(255,255,255,0.25)';
        g.fillRect(c * T + (((ph + 0.5) % 1) * T) | 0, r * T + 22, 5, 1);
      }
    }
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  kind: 'rain' | 'snow' | 'spark' | 'heart' | 'leaf' | 'puff';
  color?: string;
}

const weatherParts: Particle[] = [];

/** Screen-space weather particles. */
export function drawWeather(g: CanvasRenderingContext2D, w: Weather, dt: number, W: number, H: number, rate: number): void {
  const want = Math.round((w === 'rain' ? 220 : w === 'snow' ? 140 : 0) * (settings.reducedMotion ? 0.3 : 1));
  while (weatherParts.length < want) {
    weatherParts.push({ x: Math.random() * W, y: Math.random() * H, vx: 0, vy: 0, life: 0, max: 1, kind: w === 'rain' ? 'rain' : 'snow' });
  }
  if (weatherParts.length > want) weatherParts.length = want;
  g.save();
  for (const p of weatherParts) {
    p.kind = w === 'rain' ? 'rain' : 'snow';
    if (p.kind === 'rain') {
      p.x += -120 * dt * rate;
      p.y += 620 * dt * rate;
      g.strokeStyle = 'rgba(200,220,255,0.55)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x + 3, p.y - 14);
      g.stroke();
    } else {
      p.x += Math.sin(p.y * 0.02 + p.x * 0.01) * 20 * dt;
      p.y += 50 * dt;
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.fillRect(p.x, p.y, 3, 3);
    }
    if (p.y > H + 10) {
      p.y = -10;
      p.x = Math.random() * (W + 200);
    }
    if (p.x < -20) p.x += W + 40;
  }
  g.restore();
}

/** 0 = full day, 1 = deepest night. `tod` 0..1 (0 = dawn, when the sim day ticks). */
export function nightness(tod: number): number {
  // dawn 0-0.08, day to 0.62, dusk 0.62-0.75, night 0.75-1
  if (tod < 0.08) return 0.6 * (1 - tod / 0.08);
  if (tod < 0.62) return 0;
  if (tod < 0.75) return ((tod - 0.62) / 0.13) * 0.85;
  return 0.85;
}

export function drawTint(g: CanvasRenderingContext2D, tod: number, w: Weather, W: number, H: number, amp = 1): void {
  const n = nightness(tod) * amp;
  if (w === 'rain' || w === 'cloudy') {
    g.fillStyle = w === 'rain' ? 'rgba(40,60,90,0.22)' : 'rgba(70,80,100,0.14)';
    g.fillRect(0, 0, W, H);
  }
  if (w === 'sun' && n === 0) {
    g.fillStyle = 'rgba(255,220,140,0.06)';
    g.fillRect(0, 0, W, H);
  }
  if (tod >= 0.6 && tod < 0.75) {
    g.fillStyle = `rgba(255,140,60,${0.12 * amp * Math.sin(((tod - 0.6) / 0.15) * Math.PI)})`;
    g.fillRect(0, 0, W, H);
  }
  if (n > 0) {
    g.fillStyle = `rgba(16,22,64,${n * 0.55})`;
    g.fillRect(0, 0, W, H);
  }
}
