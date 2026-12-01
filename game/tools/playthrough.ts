// Headless playthroughs of the whole game loop (goals -> win, or collapse -> loss) with scripted rangers.
// tools/sim-check.ts runs them over a set of seeds and asserts the Ranger Year is winnable by a decent player,
// not by doing nothing, and lost by wrecking the habitat.

import { AREA_K, COLS } from '../sim/map.ts';

/** habitat edits per action, scaled so each one matters as much as on the 40x23 reference route */
const BRUSH = Math.round(1 / AREA_K);
import { LINES, P, Sim } from '../sim/sim.ts';
import type { SpeciesId } from '../sim/sim.ts';

export type Strategy = 'idle' | 'starter' | 'ranger' | 'wrecker';

export interface Playthrough {
  seed: number;
  strategy: Strategy;
  outcome: 'won' | 'lost' | null;
  day: number;
  goals: number;
  lines: number;
  mean: number;
  stars: number;
  reason: string;
}

/** grass tiles of one kind, nearest to the berry patch first (a stable, simple order) */
function tilesOf(sim: Sim, kinds: string[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < sim.map.tiles.length; i++) if (kinds.includes(sim.map.tiles[i])) out.push(i);
  return out;
}

/** A decent player who follows the game's own tips: tags on day 1, plants berries, answers each incident
 * (rain in a heatwave, sun in a freeze, moves Spearow / bugs along) and grows habitat for a thinning line. */
export function ranger(sim: Sim) {
  if (sim.day === 1) {
    sim.tag(sim.pop[0].id);
    sim.checkGoals();
  }
  const c = sim.counts();
  const line = (l: SpeciesId) => sim.lineCount(l);
  const inc = sim.incident?.id;
  const at = (i: number): [number, number] => [i % COLS, (i / COLS) | 0];
  // save up for a reintroduction while any line is thin
  const keep = LINES.some((l) => line(l) <= 4) ? P.reintroCost : 0;
  // incidents first
  if (inc === 'heatwave' && sim.weatherCooldown === 0) sim.setWeather('rain');
  if (inc === 'freeze' && sim.weatherCooldown === 0) sim.setWeather('sun');
  if (inc === 'outbreak' && sim.leafCover() < 0.75 && sim.weatherCooldown === 0) sim.setWeather('rain');
  if (inc === 'flock')
    for (const a of sim.pop.filter((x) => x.sp === 'spearow').slice(8, 16)) if (sim.points >= 2) sim.relocate(a.id);
  if (inc === 'outbreak' || sim.leafCover() < 0.5)
    for (const a of sim.pop.filter((x) => x.sp === 'caterpie' || x.sp === 'weedle').slice(30, 40)) if (sim.points >= 12) sim.relocate(a.id);
  // a line about to vanish: call a pair back in
  for (const l of ['ekans', 'pidgey', 'hoothoot', 'sentret', 'oddish'] as SpeciesId[])
    if (line(l) <= 2 && !sim.reintroduceCheck(l)) sim.reintroduce(l);
  // berries: keep the rodents fed (they feed spearow, fearow, hoothoot and ekans)
  if (sim.points >= (sim.flags.planted < 2 ? 20 : 45 + keep) && (sim.flags.planted < 2 || (sim.berryTotal() < 30 && sim.season !== 'Winter'))) {
    const spots = tilesOf(sim, ['meadow']);
    const [x, y] = at(spots[(sim.day * 7) % spots.length]);
    sim.plantBerries(x, y);
  }
  // habitat for whichever fragile line is thinning
  if ((line('ekans') < 5 || c.rattata + c.sentret < 25) && sim.points >= 30 + keep) {
    const spots = tilesOf(sim, ['meadow']);
    for (let k = 0; k < 3 * BRUSH && spots.length; k++) {
      const [x, y] = at(spots[(sim.day * 13 + k * 31) % spots.length]);
      sim.setHabitat(x, y, 'tall');
    }
  }
  if ((line('pidgey') < 6 || line('hoothoot') < 5) && sim.points >= 30 + keep) {
    const spots = tilesOf(sim, ['meadow']);
    for (let k = 0; k < 2 * BRUSH && spots.length; k++) {
      const [x, y] = at(spots[(sim.day * 17 + k * 29) % spots.length]);
      sim.setHabitat(x, y, 'forest');
    }
  }
  if (!inc && sim.leafCover() < 0.55 && sim.season !== 'Winter' && sim.weatherCooldown === 0 && sim.points >= 60) sim.setWeather('rain');
  sim.checkGoals();
}

/** Clears habitat every day (forest and tall grass -> bare ground): must end in a collapse. */
function wrecker(sim: Sim) {
  for (let k = 0; k < 8 * BRUSH; k++) {
    const spots = tilesOf(sim, ['forest', 'tall', 'bush']);
    if (!spots.length) break;
    const i = spots[(sim.day * 11 + k) % spots.length];
    sim.setHabitat(i % COLS, (i / COLS) | 0, 'dirt');
  }
}

export function play(seed: number, strategy: Strategy, days = 120): Playthrough {
  const sim = new Sim(seed, true);
  for (let d = 0; d < days && !sim.outcome; d++) {
    if (strategy === 'starter' && sim.day === 1) {
      sim.tag(sim.pop[0].id);
      const spots = tilesOf(sim, ['meadow']);
      for (const i of spots.slice(0, 2)) sim.plantBerries(i % COLS, (i / COLS) | 0);
      sim.checkGoals();
    }
    if (strategy === 'ranger') ranger(sim);
    if (strategy === 'wrecker') wrecker(sim);
    sim.step();
  }
  return {
    seed, strategy, outcome: sim.outcome, day: sim.outcomeDay || sim.day, goals: sim.goalIndex, lines: sim.linesAlive(), mean: sim.meanHealth(),
    stars: sim.stars(), reason: sim.lostReason + (sim.outcome ? ` missing: ${LINES.filter((l) => !sim.lineCount(l)).join(' ')}` : ''),
  };
}

export const SEEDS = [1234, 77, 2026, 5, 9, 31, 404, 8080];
