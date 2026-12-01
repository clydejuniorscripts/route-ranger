// Visible Pokemon: one Agent per sim Individual. Sim events (births, deaths, evolutions) are spread across the
// in-game day so hunts, faints and hatchings play out on the map instead of all popping at dawn.

import { COLS, ROWS, TILE, idx, inMap } from '../sim/map.ts';
import { DEFS, lineOf } from '../sim/sim.ts';
import type { Sim, SimEvent, SpeciesId } from '../sim/sim.ts';
import type { AnimKey } from '../../shared/pmd.ts';

export interface Agent {
  id: number;
  sp: SpeciesId;
  x: number;
  y: number;
  tx: number;
  ty: number;
  dx: number;
  dy: number;
  wait: number;
  anim: AnimKey;
  animT: number;
  /** hidden until its birth plays */
  visible: boolean;
  /** dying: plays faint + fade, then removed */
  dying: number;
  cause?: string;
  flash: number;
  /** relocating: hops off the map edge */
  leaving: boolean;
  hop: number;
  bob: number;
  asleep: boolean;
  hunting?: { prey: number; t: number };
}

interface Pending {
  at: number;
  ev: SimEvent;
}

export interface Fx {
  x: number;
  y: number;
  t: number;
  kind: 'heart' | 'spark' | 'puff' | 'bang' | 'leaf';
  text?: string;
}

export class Agents {
  list = new Map<number, Agent>();
  pending: Pending[] = [];
  fx: Fx[] = [];
  /** filled when an individual's story ends, for the tag panel */
  obituary = new Map<number, string>();

  constructor(private sim: Sim) {
    for (const a of sim.pop) this.add(a.id, a.sp, null, true);
  }

  /** open ground: nobody stands in the river, on a tree or on top of a berry bush */
  private standable(c: number, r: number): boolean {
    if (!inMap(c, r)) return false;
    const t = this.sim.map.tiles[idx(c, r)];
    return t !== 'water' && t !== 'forest' && t !== 'bush';
  }

  /** how much a species likes standing here: its own tile plus the tiles around it (forest dwellers live in
   * glades and along the forest edge, berry eaters beside the bushes) */
  private liking(sp: SpeciesId, c: number, r: number): number {
    const h = DEFS[lineOf(sp)].habitat;
    let top = 0;
    for (const v of Object.values(h)) top = Math.max(top, v ?? 0);
    if (!top) return 0;
    const tiles = this.sim.map.tiles;
    let near = 0;
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && inMap(c + dc, r + dr)) near += h[tiles[idx(c + dc, r + dr)]] ?? 0;
    const own = h[tiles[idx(c, r)]] ?? 0;
    if (DEFS[sp].berries && near === 0) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (inMap(c + dc, r + dr) && tiles[idx(c + dc, r + dr)] === 'bush') near += top;
    return (own + near / 5) / top;
  }

  /** the straight walk from a to b stays off water (and, for walkers, off the trees) */
  private clearLine(sp: SpeciesId, x0: number, y0: number, x1: number, y1: number): boolean {
    const flier = DEFS[sp].flier;
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 12);
    const tiles = this.sim.map.tiles;
    for (let k = 1; k < n; k++) {
      const c = Math.floor((x0 + ((x1 - x0) * k) / n) / TILE);
      const r = Math.floor((y0 + ((y1 - y0) * k) / n) / TILE);
      if (!inMap(c, r)) return false;
      const t = tiles[idx(c, r)];
      if (!flier && (t === 'water' || t === 'forest')) return false;
    }
    return true;
  }

  /** pick a spot: open ground in (or beside) the species' habitat near (x, y), or anywhere on the route */
  spot(sp: SpeciesId, x: number | null, y: number | null, radius: number): [number, number] {
    let best: [number, number] | null = null;
    let bestScore = -1;
    const tries = x === null || y === null ? 60 : 16;
    for (let k = 0; k < tries; k++) {
      let c: number;
      let r: number;
      if (x === null || y === null) {
        c = Math.floor(Math.random() * COLS);
        r = Math.floor(Math.random() * ROWS);
      } else {
        c = Math.floor(x / TILE + (Math.random() - 0.5) * 2 * radius);
        r = Math.floor(y / TILE + (Math.random() - 0.5) * 2 * radius);
      }
      if (!this.standable(c, r)) continue;
      const px = c * TILE + 4 + Math.random() * (TILE - 8);
      const py = r * TILE + 8 + Math.random() * (TILE - 10);
      if (x !== null && y !== null && !this.clearLine(sp, x, y, px, py)) continue;
      const s = this.liking(sp, c, r) + Math.random() * 0.15;
      if (s > bestScore) {
        bestScore = s;
        best = [px, py];
      }
    }
    return best ?? [x ?? WORLD_CX, y ?? WORLD_CY];
  }

  add(id: number, sp: SpeciesId, near: Agent | null, visible: boolean): Agent {
    const [x, y] = near ? this.spot(sp, near.x, near.y, 1.5) : this.spot(sp, null, null, 0);
    const a: Agent = {
      id, sp, x, y, tx: x, ty: y, dx: 0, dy: 1, wait: Math.random() * 3, anim: 'Idle', animT: Math.random() * 3,
      visible, dying: 0, flash: 0, leaving: false, hop: 0, bob: Math.random() * 6, asleep: false,
    };
    this.list.set(id, a);
    return a;
  }

  /** New day's events from the sim. Anything still pending from yesterday resolves now. */
  schedule(events: SimEvent[]): void {
    for (const p of this.pending) this.apply(p.ev, true);
    this.pending = [];
    for (const ev of events) {
      if (ev.kind === 'birth') {
        const parent = this.list.get(ev.parent) ?? null;
        this.add(ev.id, ev.sp, parent, false);
        this.pending.push({ at: 0.1 + Math.random() * 0.75, ev });
      } else if (ev.kind === 'migrate') this.walkIn(ev.ids, ev.sp);
      else if (ev.kind === 'death' || ev.kind === 'evolve') {
        this.pending.push({ at: 0.05 + Math.random() * 0.85, ev });
      }
    }
    this.pending.sort((a, b) => a.at - b.at);
    // anything in the sim we somehow don't have (e.g. after a reset) gets an agent
    for (const ind of this.sim.pop) if (!this.list.has(ind.id)) this.add(ind.id, ind.sp, null, true);
  }

  /** Events from a player action between days (a reintroduced pair): they walk in now, nothing else is flushed. */
  arrive(events: SimEvent[]): void {
    for (const ev of events) if (ev.kind === 'migrate') this.walkIn(ev.ids, ev.sp);
  }

  private walkIn(ids: number[], sp: SpeciesId): void {
    for (const id of ids) {
      const a = this.add(id, sp, null, true);
      // walk in from the nearest edge
      const ex = a.x < (COLS * TILE) / 2 ? -20 : COLS * TILE + 20;
      a.tx = a.x;
      a.ty = a.y;
      a.x = ex;
    }
  }

  private apply(ev: SimEvent, instant: boolean): void {
    if (ev.kind === 'birth') {
      const a = this.list.get(ev.id);
      if (a) {
        a.visible = true;
        if (!instant) {
          a.hop = 0.6;
          this.fx.push({ x: a.x, y: a.y - 20, t: 0, kind: 'heart' });
        }
      }
    } else if (ev.kind === 'evolve') {
      const a = this.list.get(ev.id);
      if (a) {
        a.sp = ev.to;
        a.flash = instant ? 0 : 1;
        if (!instant) this.fx.push({ x: a.x, y: a.y - 24, t: 0, kind: 'spark', text: `${DEFS[ev.from].name} evolved!` });
      }
    } else if (ev.kind === 'death') {
      const a = this.list.get(ev.id);
      if (!a) return;
      const how =
        ev.cause === 'eaten' ? `was caught by a ${DEFS[ev.by!].name}` : ev.cause === 'starved' ? 'starved' : ev.cause === 'crowded' ? 'left - too crowded' : ev.cause === 'relocated' ? 'was relocated off-route' : 'died of old age';
      this.obituary.set(ev.id, `${how} on day ${this.sim.day}.`);
      if (instant || !a.visible) {
        this.list.delete(ev.id);
        return;
      }
      if (ev.cause === 'eaten' && ev.byId !== undefined) {
        const p = this.list.get(ev.byId);
        if (p && p.visible && !p.dying) {
          p.hunting = { prey: a.id, t: 0 };
          p.tx = a.x;
          p.ty = a.y;
          a.wait = 3;
          a.tx = a.x;
          a.ty = a.y;
          a.cause = 'eaten';
          a.dying = -1; // waits for the predator to arrive
          return;
        }
      }
      a.dying = 0.001;
      a.cause = ev.cause;
      if (ev.cause === 'crowded') a.leaving = true;
    }
  }

  /** dayT: 0..1 progress through the day; night: 0..1 */
  update(dt: number, dayT: number, night: number): void {
    while (this.pending.length && this.pending[0].at <= dayT) this.apply(this.pending.shift()!.ev, false);
    const sleepy = night > 0.5;
    for (const a of this.list.values()) {
      a.animT += dt;
      a.flash = Math.max(0, a.flash - dt * 1.2);
      a.hop = Math.max(0, a.hop - dt);
      a.bob += dt;
      if (a.dying > 0) {
        a.dying += dt;
        if (a.leaving) {
          a.x += (a.x < (COLS * TILE) / 2 ? -1 : 1) * 90 * dt;
        }
        if (a.dying > 1.6) this.list.delete(a.id);
        continue;
      }
      if (a.dying < 0) {
        // frozen prey waiting for its hunter (with a timeout in case the hunter is gone)
        a.wait -= dt;
        if (a.wait <= 0) a.dying = 0.001;
        continue;
      }
      const d = DEFS[a.sp];
      // night shifts who is active: hoothoot/rattata/oddish come out, the day crowd sleeps
      a.asleep = !a.hunting && a.sp !== 'metapod' && (d.nocturnal ? night < 0.05 && Math.sin(a.id * 1.7) < 0.5 : sleepy);
      if (a.hunting) {
        const prey = this.list.get(a.hunting.prey);
        a.hunting.t += dt;
        if (!prey) {
          a.hunting = undefined;
          continue;
        }
        const ddx = prey.x - a.x;
        const ddy = prey.y - a.y;
        const dist = Math.hypot(ddx, ddy);
        if (dist > 10 && a.hunting.t < 2.5) {
          const v = (d.flier ? 260 : 170) * dt;
          a.x += (ddx / dist) * Math.min(v, dist);
          a.y += (ddy / dist) * Math.min(v, dist);
          a.dx = ddx;
          a.dy = ddy;
          a.anim = 'Walk';
        } else {
          a.anim = 'Attack';
          a.animT = 0;
          prey.dying = 0.001;
          prey.anim = 'Hurt';
          this.fx.push({ x: prey.x, y: prey.y - 16, t: 0, kind: 'bang' });
          a.hunting = undefined;
          a.wait = 0.8;
        }
        continue;
      }
      if (a.asleep) {
        a.anim = 'Idle';
        continue;
      }
      if (a.sp === 'metapod') {
        a.anim = 'Idle';
        continue;
      }
      const ddx = a.tx - a.x;
      const ddy = a.ty - a.y;
      const dist = Math.hypot(ddx, ddy);
      if (dist > 2) {
        const v = (d.flier ? 46 : a.sp === 'caterpie' || a.sp === 'weedle' ? 14 : a.sp === 'oddish' ? 18 : 32) * dt;
        a.x += (ddx / dist) * Math.min(v, dist);
        a.y += (ddy / dist) * Math.min(v, dist);
        a.dx = ddx;
        a.dy = ddy;
        if (a.anim !== 'Attack' || a.animT > 0.6) a.anim = 'Walk';
      } else {
        if (a.anim !== 'Attack' || a.animT > 0.6) a.anim = 'Idle';
        a.wait -= dt;
        if (a.wait <= 0) {
          const [nx, ny] = this.spot(a.sp, a.x, a.y, d.flier ? 4 : 2.2);
          a.tx = nx;
          a.ty = ny;
          a.wait = 1 + Math.random() * 4;
        }
      }
    }
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < 1.6);
  }

  /** Relocate tool: pick up and hop off-route. */
  relocate(id: number): void {
    const a = this.list.get(id);
    if (!a) return;
    a.dying = 0.001;
    a.leaving = true;
    a.cause = 'relocated';
    a.anim = 'Hop';
    a.animT = 0;
    this.fx.push({ x: a.x, y: a.y - 20, t: 0, kind: 'puff' });
    this.obituary.set(id, `was relocated off-route on day ${this.sim.day}.`);
  }

  /** nearest clickable agent to world point */
  pick(wx: number, wy: number, radius: number): Agent | null {
    let best: Agent | null = null;
    let bd = radius;
    for (const a of this.list.values()) {
      if (!a.visible || a.dying !== 0 || a.leaving) continue;
      const fy = DEFS[a.sp].flier ? 16 : 0;
      const d = Math.hypot(a.x - wx, a.y - 10 - fy - wy);
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    return best;
  }

  visibleCount(): number {
    let n = 0;
    for (const a of this.list.values()) if (a.visible && a.dying === 0) n++;
    return n;
  }
}

const WORLD_CX = (COLS * TILE) / 2;
const WORLD_CY = (ROWS * TILE) / 2;
