// Headless check of the Route Ranger sim. Run from the repo root:
//   node --experimental-transform-types --import ./tools/ts-ext-loader.mjs games/route-ranger/tools/sim-check.ts
// Prints population tables, the berry-wipe cascade and scripted Ranger Year playthroughs; throws (exit 1) when a
// check fails. `-- --loop` runs only the playthroughs (quick, for tuning incidents).

import { DEFS, LINES, SPECIES, Sim } from '../sim/sim.ts';
import type { SpeciesId } from '../sim/sim.ts';
import { berryWipe, cascade, defaultRun } from './sim-experiments.ts';
import { SEEDS as PSEEDS, play } from './playthrough.ts';
import type { Strategy } from './playthrough.ts';

const argv = (globalThis as unknown as { process?: { argv: string[] } }).process?.argv ?? [];
const loopOnly = argv.includes('--loop');

const short: Record<SpeciesId, string> = {
  oddish: 'odd', caterpie: 'cat', metapod: 'met', butterfree: 'bfr', weedle: 'wee', rattata: 'rat', sentret: 'sen',
  pidgey: 'pid', spearow: 'spe', fearow: 'fea', hoothoot: 'hoo', ekans: 'eka',
};
const fails: string[] = [];
const must = (ok: boolean, msg: string) => {
  if (!ok) fails.push(msg);
};

/** no NaN / negatives anywhere, and the individual list matches the per-species counts */
function sanity(sim: Sim) {
  const c = sim.counts();
  let tot = 0;
  for (const s of SPECIES) {
    must(Number.isInteger(c[s]) && c[s] >= 0, `day ${sim.day}: bad count ${s}=${c[s]}`);
    tot += c[s];
  }
  must(tot === sim.pop.length, `day ${sim.day}: counts != individuals`);
  must(new Set(sim.pop.map((a) => a.id)).size === sim.pop.length, `day ${sim.day}: duplicate individual ids`);
  for (const a of sim.pop) must(Number.isFinite(a.hunger) && a.hunger >= 0 && a.age >= 0, `day ${sim.day}: bad individual ${a.id}`);
  for (let i = 0; i < sim.map.tiles.length; i++) {
    const f = sim.map.foliage[i];
    const b = sim.map.berries[i];
    must(Number.isFinite(f) && f >= 0 && f <= 1 && Number.isFinite(b) && b >= 0, `day ${sim.day}: bad tile ${i}`);
  }
  must(Number.isFinite(sim.points) && Number.isFinite(sim.healthNow), `day ${sim.day}: bad score`);
  for (const s of SPECIES) must(Number.isFinite(sim.sat[s]), `day ${sim.day}: bad satisfaction ${s}`);
}

const header = () => 'day  season  wthr  ' + SPECIES.map((s) => short[s].padStart(4)).join('') + '  total  leaf  berry  hp grade  RP';
const row = (sim: Sim) => {
  const c = sim.counts();
  return `${String(sim.day).padStart(3)}  ${sim.season.padEnd(6)}  ${sim.weather.padEnd(5)} ${SPECIES.map((s) => String(c[s]).padStart(4)).join('')}  ${String(sim.pop.length).padStart(5)}  ${sim.leafCover().toFixed(2)}  ${sim.berryTotal().toFixed(0).padStart(5)}  ${sim.healthNow.toFixed(2)}  ${sim.grade()}  ${String(sim.points).padStart(4)}`;
};

function ecology() {
// ---- 1. default route, several seeds, 240 days ----
const DAYS = 240;
const SEEDS = [1234, 77, 2026, 5, 9];
let lineSum = 0;
for (const seed of SEEDS) {
  console.log(`\n=== seed ${seed}: default route, ${DAYS} days (every 20 days) ===`);
  console.log(header());
  console.log(row(new Sim(seed)));
  const r = defaultRun(seed, DAYS, (sim) => {
    sanity(sim);
    if (sim.day % 20 === 0) console.log(row(sim));
  });
  lineSum += r.linesNever;
  console.log(`line extinctions: ${r.extinctions.join(', ') || 'none'}`);
  console.log(`migrations:       ${r.migrations.join(', ') || 'none'}`);
  console.log(`goals/tasks done: ${r.goals.length}`);
  console.log(`evolution lines that never went extinct: ${r.linesNever}/${LINES.length}; species alive at day ${DAYS + 1}: ${r.aliveEnd}/12; peak population ${r.maxPop}`);
  must(r.linesNever >= 5, `seed ${seed}: only ${r.linesNever} lines never went extinct`);
  must(r.aliveEnd >= 8, `seed ${seed}: only ${r.aliveEnd} species alive at the end`);
  must(r.maxPop < 500, `seed ${seed}: population exploded (${r.maxPop})`);
}
const meanLines = lineSum / SEEDS.length;
console.log(`\nmean lines never extinct: ${meanLines.toFixed(1)}/${LINES.length}`);
must(meanLines >= 6.5, `mean lines never extinct ${meanLines.toFixed(1)} < 6.5`);

// ---- 2. cascade: clear every berry bush in early spring (day 83), compare with untouched controls ----
const WIPE = 83;
const SPAN = 70;
const CSEEDS = [1234, 77, 2026, 5, 9, 31];
for (const s of CSEEDS) {
  berryWipe(s, WIPE, SPAN, true, sanity);
  berryWipe(s, WIPE, SPAN, false, sanity);
}
const v = cascade(CSEEDS, WIPE, SPAN);
console.log(`\n=== cascade: all berry bushes cleared on day ${WIPE} (mean of ${CSEEDS.length} seeds) vs untouched control ===`);
console.log(' day | rattata+sentret (ctl) | spearow+fearow+hoothoot+ekans (ctl) | bugs (ctl) | pidgey (ctl) | leaf cover (ctl)');
const f = (x: number) => x.toFixed(1).padStart(5);
for (let d = 0; d <= SPAN; d += 5)
  console.log(`${String(WIPE + d).padStart(4)} | ${f(v.W.rodents[d])} (${f(v.C.rodents[d])})     | ${f(v.W.predators[d])} (${f(v.C.predators[d])})                   | ${f(v.W.bugs[d])} (${f(v.C.bugs[d])}) | ${f(v.W.pidgey[d])} (${f(v.C.pidgey[d])}) | ${v.W.leaf[d].toFixed(2)} (${v.C.leaf[d].toFixed(2)})`);
console.log(`rodents crash by day ${WIPE + v.rodentLow} (low ${(v.rodentDrop * 100).toFixed(0)}% of start) -> predators crash by day ${WIPE + v.predLow} (late tail ${(v.predRatio * 100).toFixed(0)}% of control)`);
console.log(`-> bug peak day ${WIPE + v.bugPeak} (${v.bugRatio.toFixed(2)}x the control's peak) -> leaf low day ${WIPE + v.leafLow} (${v.leafGap.toFixed(2)} below the control's low)`);
must(v.rodentDrop < 0.35, 'cascade: rodents did not crash');
must(v.predRatio < 0.7, 'cascade: predators did not fall vs control');
must(v.rodentLow <= v.predLow + 5 && v.predLow < v.bugPeak, 'cascade: wrong order (rodents -> predators -> bugs)');
must(v.bugRatio > 1.2, 'cascade: bugs did not boom vs control');
must(v.leafGap > 0.05, 'cascade: leaves not stripped vs control');
}

// ---- 3. the game loop: one Ranger Year (80 days, an incident each season) with scripted players ----
function loop() {
  const tally: Record<string, { won: number; lost: number; none: number }> = {};
  for (const strategy of ['idle', 'starter', 'ranger', 'wrecker'] as Strategy[]) {
    const t = (tally[strategy] = { won: 0, lost: 0, none: 0 });
    console.log(`\n=== Ranger Year, ${strategy} player ===`);
    for (const seed of PSEEDS) {
      const r = play(seed, strategy);
      t[r.outcome ?? 'none']++;
      console.log(`  seed ${String(seed).padStart(5)}  ${(r.outcome ?? 'none').padEnd(5)} day ${String(r.day).padStart(3)}  goals ${r.goals}/7  lines ${r.lines}/9  mean health ${r.mean.toFixed(2)}  stars ${r.stars}  ${r.reason}`);
    }
  }
  const n = PSEEDS.length;
  must(tally.ranger.won >= Math.ceil(n * 0.75), `loop: the ranger bot won only ${tally.ranger.won}/${n} years`);
  must(tally.idle.won <= Math.floor(n * 0.25), `loop: doing nothing won ${tally.idle.won}/${n} years`);
  must(tally.starter.won < tally.ranger.won, 'loop: tag + 2 bushes then idling wins as often as playing');
  must(tally.wrecker.lost === n, `loop: wrecking the habitat only lost ${tally.wrecker.lost}/${n} years`);
  for (const k of Object.keys(tally)) must(tally[k].none === 0, `loop: ${k} years that never ended`);
}

if (!loopOnly) ecology();
loop();

console.log(`\nspecies: ${SPECIES.map((s) => DEFS[s].name).join(', ')}`);
if (fails.length) {
  console.log('\nFAIL:\n  ' + fails.slice(0, 20).join('\n  '));
  throw new Error(`${fails.length} sim checks failed`);
}
console.log('\nALL SIM CHECKS PASSED');
