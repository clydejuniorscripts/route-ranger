// Route map: a seeded tile grid (pure TS, no DOM) shared by the sim (habitat capacity) and the renderer.

export const COLS = 56;
export const ROWS = 34;
export const TILE = 32;

export type Tile = 'water' | 'bridge' | 'path' | 'meadow' | 'tall' | 'forest' | 'bush' | 'dirt';

export interface RouteMap {
  tiles: Tile[];
  /** 0..1 leaf cover per tile (grows/strips with the sim) */
  foliage: number[];
  /** berries hanging on each bush tile */
  berries: number[];
  /** tiles next to water (oddish/rain bonus) */
  wet: boolean[];
  /** cosmetic per-tile noise 0..1 */
  deco: number[];
}

/** Small fast seeded RNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const idx = (c: number, r: number): number => r * COLS + c;
export const inMap = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < COLS && r < ROWS;

/** Value-noise field for organic patches. */
function noiseField(rand: () => number, cell: number): (c: number, r: number) => number {
  const gw = Math.ceil(COLS / cell) + 2;
  const gh = Math.ceil(ROWS / cell) + 2;
  const g: number[] = [];
  for (let i = 0; i < gw * gh; i++) g.push(rand());
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (c, r) => {
    const x = c / cell;
    const y = r / cell;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = sm(x - x0);
    const fy = sm(y - y0);
    const v = (i: number, j: number) => g[j * gw + i];
    const a = v(x0, y0) * (1 - fx) + v(x0 + 1, y0) * fx;
    const b = v(x0, y0 + 1) * (1 - fx) + v(x0 + 1, y0 + 1) * fx;
    return a * (1 - fy) + b * fy;
  };
}

export function riverX(r: number): number {
  // winding river from top to bottom, east of the middle
  return COLS * 0.57 + 4.5 * Math.sin(r * 0.19 + 0.6) + 2.2 * Math.sin(r * 0.47 + 2.0);
}

export const BRIDGE_ROW = 14;
/** the wetland pond west of the river (Oddish country) */
export const POND = { c: 18, r: 25, rc: 4.6, rr: 3.1 };

/**
 * A designed route with one home biome per group of Pokemon, edges roughened by noise:
 * north-west deep forest and the east-bank woods (Pidgey, Hoothoot, Caterpie, Weedle; glades inside them),
 * central tall-grass fields (Rattata, Ekans), the wetland pond (Oddish), the south-west berry grove (Sentret,
 * Rattata) and the open south-east clearing (Spearow hunting ground, Ekans on the bare patches).
 * The path runs west to east over the bridge, with a branch south to the grove and one north on the far bank.
 */
export function makeMap(seed: number): RouteMap {
  const rand = rng(seed ^ 0x51a7e);
  const n1 = noiseField(rand, 6);
  const n2 = noiseField(rand, 3);
  const tiles: Tile[] = new Array(COLS * ROWS).fill('meadow');
  const deco: number[] = [];
  for (let i = 0; i < COLS * ROWS; i++) deco.push(rand());
  const set = (c: number, r: number, t: Tile) => {
    if (inMap(c, r)) tiles[idx(c, r)] = t;
  };
  const ell = (c: number, r: number, cc: number, cr: number, rc: number, rr: number) => ((c - cc) / rc) ** 2 + ((r - cr) / rr) ** 2;

  for (let r = 0; r < ROWS; r++) {
    const rx = riverX(r);
    for (let c = 0; c < COLS; c++) {
      const i = idx(c, r);
      const a = n1(c, r);
      const b = n2(c, r);
      const rough = (a - 0.5) * 5 + (b - 0.5) * 2.5;
      let t: Tile = 'meadow';
      // north-west deep forest
      const nw = ell(c, r, 2, 1, 18.5, 11.5) * 10 + rough * 0.9;
      // east-bank woods: a band along the far bank's east side and the north-east corner
      const eastEdge = COLS - 9 + 2.5 * Math.sin(r * 0.33) + rough * 0.6;
      const ne = ell(c, r, rx + 9, 2, 8, 6) * 10 + rough;
      if (nw < 10 || c > eastEdge || ne < 10) t = b > 0.68 && nw > 3 ? 'meadow' : 'forest'; // glades
      // central tall grass fields, both banks, plus patches around the pond
      else if ((c > 16 && c < rx - 2 && r > 3 && r < 22 && a + (b - 0.5) * 0.7 > 0.42) || (c > rx + 2 && r > 15 && r < 25 && a + (b - 0.5) * 0.7 > 0.47)) t = 'tall';
      else if (ell(c, r, POND.c, POND.r, POND.rc + 3.5, POND.rr + 3) < 1 && b > 0.45) t = 'tall';
      // south-east clearing: short meadow with bare patches
      else if (c > rx + 4 && r > 25 && b > 0.7) t = 'dirt';
      else if (a > 0.82 && r > 4) t = 'tall';
      tiles[i] = t;
    }
  }
  // berry grove (south-west) plus a few wild bushes on the meadows
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const e = ell(c, r, 7, 27, 6, 4.2);
      if (e < 1 && rand() < 0.68 - e * 0.3) set(c, r, 'bush');
    }
  for (let k = 0; k < 26; k++) {
    const c = 2 + Math.floor(rand() * (COLS - 4));
    const r = 2 + Math.floor(rand() * (ROWS - 4));
    if (tiles[idx(c, r)] === 'meadow' || tiles[idx(c, r)] === 'tall') set(c, r, 'bush');
  }
  // river + pond
  for (let r = 0; r < ROWS; r++) {
    const rx = riverX(r);
    for (let c = 0; c < COLS; c++) if (Math.abs(c - rx) < 1.45) set(c, r, 'water');
  }
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) if (ell(c, r, POND.c, POND.r, POND.rc, POND.rr) < 1 + (n2(c, r) - 0.5) * 0.5) set(c, r, 'water');
  // paths: west edge -> bridge -> east edge, a branch south to the grove, one north on the far bank
  for (let c = 0; c < COLS; c++) {
    const i = idx(c, BRIDGE_ROW);
    set(c, BRIDGE_ROW, tiles[i] === 'water' ? 'bridge' : 'path');
  }
  const wander = (fromR: number, toR: number, base: number, amp: number, ph: number) => {
    let pc = base;
    const step = toR > fromR ? 1 : -1;
    for (let r = fromR; r !== toR; r += step) {
      const c = Math.round(base + Math.sin(r * 0.45 + ph) * amp);
      for (let k = Math.min(pc, c); k <= Math.max(pc, c); k++) if (tiles[idx(k, r)] !== 'water') set(k, r, 'path');
      pc = c;
    }
  };
  wander(BRIDGE_ROW + 1, ROWS - 9, 11, 1.6, 0);
  const far = Math.round(riverX(BRIDGE_ROW) + 7);
  wander(BRIDGE_ROW - 1, -1, far, 1.4, 1.3);

  const wet: boolean[] = tiles.map((_, i) => {
    const c = i % COLS;
    const r = (i / COLS) | 0;
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) if (inMap(c + dc, r + dr) && tiles[idx(c + dc, r + dr)] === 'water') return true;
    return false;
  });
  const foliage = tiles.map((t) => (LEAF_CAP[t] > 0 ? 0.75 + rand() * 0.2 : 0));
  const berries = tiles.map((t) => (t === 'bush' ? 3 + Math.floor(rand() * 3) : 0));
  return { tiles, foliage, berries, wet, deco };
}

/** Sim quantities that sum over tiles are scaled to the original 40x23 route, so a bigger map keeps the tuned
 * balance (populations follow habitat share, not raw tile counts). */
export const AREA_K = (40 * 23) / (COLS * ROWS);

/** Leaf units a fully leafy tile holds. */
export const LEAF_CAP: Record<Tile, number> = {
  water: 0, bridge: 0, path: 0, dirt: 0, meadow: 1.0, tall: 2.0, forest: 2.6, bush: 1.4,
};
export const BERRY_CAP = 8;

export function walkable(t: Tile): boolean {
  return t !== 'water';
}
