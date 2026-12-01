// HGSS tile atlas (cut from SirMalo's "HGSS for RMXP" by tools/cut_tiles.py): loading, prop drawing and the
// autotile (blob) composer. Drawn at 1x: one 32 px route tile = one RMXP autotile cell of four 16 px quarters; the
// camera zoom does the 2x. A dried-out copy of the atlas shows stripped leaf cover on trees and bushes.

import tilesUrl from '../assets/tiles.png';
import rects from '../assets/tiles.json';

type Rect = { x: number; y: number; w: number; h: number };
const R = rects as Record<string, Rect>;

let atlas: HTMLImageElement | null = null;
let dry: HTMLCanvasElement | null = null;
let frost: HTMLCanvasElement | null = null;
/** 'dry' = stripped leaf cover (brown), 'frost' = winter (white) */
export type Tint = 'dry' | 'frost' | false;

export async function loadTiles(): Promise<void> {
  const im = new Image();
  // onload rather than decode(): decode() can stay pending while the tab is hidden
  await new Promise<void>((res, rej) => {
    im.onload = () => res();
    im.onerror = () => rej(new Error('tile atlas failed to load'));
    im.src = tilesUrl;
  });
  atlas = im;
  const tinted = (fill: string) => {
    const c = document.createElement('canvas');
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    const g = c.getContext('2d')!;
    g.drawImage(im, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = fill;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  };
  dry = tinted('rgba(150,112,48,0.55)');
  frost = tinted('rgba(236,244,255,0.5)');
}

export function tilesReady(): boolean {
  return !!atlas;
}

export function pieceSize(name: string): { w: number; h: number } {
  const r = R[name];
  return r ? { w: r.w, h: r.h } : { w: 0, h: 0 };
}

/** draws a sub-rect (source px, relative to the piece) of a piece with its top-left at (dx, dy) */
export function drawSub(
  g: CanvasRenderingContext2D, name: string, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, tint: Tint = false,
): void {
  const r = R[name];
  const src = tint === 'dry' ? dry : tint === 'frost' ? frost : atlas;
  if (!r || !src) return;
  g.drawImage(src, r.x + sx, r.y + sy, sw, sh, Math.round(dx), Math.round(dy), sw, sh);
}

/** whole piece with its top-left at (dx, dy) */
export function drawPiece(g: CanvasRenderingContext2D, name: string, dx: number, dy: number, tint: Tint = false): void {
  const r = R[name];
  if (r) drawSub(g, name, 0, 0, r.w, r.h, dx, dy, tint);
}

/** whole piece anchored at its bottom-centre (x, y) */
export function drawProp(g: CanvasRenderingContext2D, name: string, x: number, y: number, tint: Tint = false): void {
  const r = R[name];
  if (r) drawSub(g, name, 0, 0, r.w, r.h, x - r.w / 2, y - r.h, tint);
}

// quarter sources (16 px, inside the 64x64 autotile block) for each quarter of a cell
type Q = 'TL' | 'TR' | 'BL' | 'BR';
const OUTER: Record<Q, [number, number]> = { TL: [0, 0], TR: [48, 0], BL: [0, 48], BR: [48, 48] };
const HOR: Record<Q, [number, number]> = { TL: [16, 0], TR: [32, 0], BL: [16, 48], BR: [32, 48] };
const VER: Record<Q, [number, number]> = { TL: [0, 16], TR: [48, 16], BL: [0, 32], BR: [48, 32] };
const INNER: Record<Q, [number, number]> = { TL: [32, 32], TR: [16, 32], BL: [32, 16], BR: [16, 16] };
const FILL: Record<Q, [number, number]> = { TL: [0, 0], TR: [16, 0], BL: [0, 16], BR: [16, 16] };
const QUARTERS: [Q, number, number][] = [['TL', -1, -1], ['TR', 1, -1], ['BL', -1, 1], ['BR', 1, 1]];

/**
 * Blob autotiling: every cell where `on(cx, cy)` holds is built from four 16 px quarters picked by its two
 * orthogonal neighbours and the diagonal between them (outer corner / edge / inner corner / fill).
 * `at` is the 64x64 "at_*" piece, `fill` the 32x32 "fill_*" interior. `alpha(cx, cy)` fades single cells
 * (grazed-down tall grass).
 */
export function drawAutotile(
  g: CanvasRenderingContext2D, at: string, fill: string, cols: number, rows: number, cell: number,
  on: (cx: number, cy: number) => boolean, alpha?: (cx: number, cy: number) => number,
): void {
  const half = cell / 2;
  const a0 = g.globalAlpha;
  for (let cy = 0; cy < rows; cy++)
    for (let cx = 0; cx < cols; cx++) {
      if (!on(cx, cy)) continue;
      if (alpha) g.globalAlpha = a0 * alpha(cx, cy);
      for (const [q, dx, dy] of QUARTERS) {
        const h = on(cx + dx, cy);
        const v = on(cx, cy + dy);
        const d = on(cx + dx, cy + dy);
        let name = at;
        let src: [number, number];
        if (!h && !v) src = OUTER[q];
        else if (h && !v) src = HOR[q];
        else if (!h && v) src = VER[q];
        else if (!d) src = INNER[q];
        else {
          name = fill;
          src = FILL[q];
        }
        const px = cx * cell + (q === 'TR' || q === 'BR' ? half : 0);
        const py = cy * cell + (q === 'BL' || q === 'BR' ? half : 0);
        drawSub(g, name, src[0], src[1], 16, 16, px, py);
      }
    }
  g.globalAlpha = a0;
}
