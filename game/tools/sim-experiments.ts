// Scripted experiments on the sim, shared by sim-check.ts (and handy for tuning). Pure TS.

import { LINES, SPECIES, Sim } from '../sim/sim.ts';

export interface RunResult {
  seed: number;
  linesNever: number;
  speciesNever: number;
  aliveEnd: number;
  extinctions: string[];
  migrations: string[];
  goals: string[];
  maxPop: number;
}

/** The default route for `days` days. `onDay` sees the sim after every step. */
export function defaultRun(seed: number, days: number, onDay?: (sim: Sim) => void): RunResult {
  const sim = new Sim(seed);
  const r: RunResult = { seed, linesNever: 0, speciesNever: 0, aliveEnd: 0, extinctions: [], migrations: [], goals: [], maxPop: 0 };
  for (let d = 0; d < days; d++) {
    for (const e of sim.step()) {
      if (e.kind === 'extinct') r.extinctions.push(`d${sim.day} ${e.sp}`);
      if (e.kind === 'migrate') r.migrations.push(`d${sim.day} ${e.sp}`);
      if (e.kind === 'alert' && e.tone === 'goal') r.goals.push(`d${sim.day} ${e.text}`);
    }
    r.maxPop = Math.max(r.maxPop, sim.pop.length);
    onDay?.(sim);
  }
  r.linesNever = LINES.filter((l) => !sim.everLineGone.has(l)).length;
  r.speciesNever = SPECIES.filter((s) => !sim.everExtinct.has(s)).length;
  r.aliveEnd = SPECIES.filter((s) => sim.count(s) > 0).length;
  return r;
}

export interface Series {
  rodents: number[];
  predators: number[];
  bugs: number[];
  pidgey: number[];
  leaf: number[];
}

/** Clears every berry bush on `wipeDay` (or not, for the control) and records `span` days. */
export function berryWipe(seed: number, wipeDay: number, span: number, wipe: boolean, onDay?: (sim: Sim) => void): Series {
  const sim = new Sim(seed);
  while (sim.day < wipeDay) sim.step();
  if (wipe)
    for (let i = 0; i < sim.map.tiles.length; i++)
      if (sim.map.tiles[i] === 'bush') {
        sim.map.tiles[i] = 'dirt';
        sim.map.berries[i] = 0;
        sim.map.foliage[i] = 0;
      }
  const s: Series = { rodents: [], predators: [], bugs: [], pidgey: [], leaf: [] };
  for (let d = 0; d <= span; d++) {
    if (d > 0) sim.step();
    onDay?.(sim);
    const c = sim.counts();
    s.rodents.push(c.rattata + c.sentret);
    s.predators.push(c.spearow + c.fearow + c.hoothoot + c.ekans);
    s.bugs.push(c.caterpie + c.metapod + c.butterfree + c.weedle);
    s.pidgey.push(c.pidgey);
    s.leaf.push(sim.leafCover());
  }
  return s;
}

/** Mean of several series (same length). */
export function meanSeries(list: Series[]): Series {
  const keys: (keyof Series)[] = ['rodents', 'predators', 'bugs', 'pidgey', 'leaf'];
  const out = { rodents: [], predators: [], bugs: [], pidgey: [], leaf: [] } as Series;
  for (const k of keys) for (let i = 0; i < list[0][k].length; i++) out[k].push(list.reduce((t, s) => t + s[k][i], 0) / list.length);
  return out;
}

export interface CascadeVerdict {
  W: Series;
  C: Series;
  rodentLow: number;
  predLow: number;
  bugPeak: number;
  leafLow: number;
  rodentDrop: number;
  predRatio: number;
  bugRatio: number;
  leafGap: number;
}

const argmin = (a: number[], from = 0) => a.reduce((bi, v, i) => (i >= from && v < a[bi] ? i : bi), from);
const argmax = (a: number[], from = 0) => a.reduce((bi, v, i) => (i >= from && v > a[bi] ? i : bi), from);
const tail = (a: number[]) => a.slice(-25).reduce((x, y) => x + y, 0) / 25;

export function cascade(seeds: number[], wipeDay: number, span: number): CascadeVerdict {
  const W = meanSeries(seeds.map((s) => berryWipe(s, wipeDay, span, true)));
  const C = meanSeries(seeds.map((s) => berryWipe(s, wipeDay, span, false)));
  // first day each group has crashed (rodents below 15% of their start, predators below 30%)
  const firstBelow = (arr: number[], frac: number) => {
    const i = arr.findIndex((x) => x <= arr[0] * frac);
    return i < 0 ? argmin(arr) : i;
  };
  const rodentLow = firstBelow(W.rodents, 0.15);
  const predLow = firstBelow(W.predators, 0.3);
  const bugPeak = argmax(W.bugs, rodentLow);
  const leafLow = argmin(W.leaf, bugPeak);
  return {
    W, C, rodentLow, predLow, bugPeak, leafLow,
    rodentDrop: Math.min(...W.rodents) / Math.max(1e-6, W.rodents[0]),
    predRatio: tail(W.predators) / Math.max(1e-6, tail(C.predators)),
    bugRatio: Math.max(...W.bugs.slice(rodentLow)) / Math.max(1e-6, Math.max(...C.bugs.slice(rodentLow))),
    leafGap: Math.min(...C.leaf.slice(bugPeak)) - W.leaf[leafLow],
  };
}
