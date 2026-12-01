// Tuning probe: each incident alone on an idle route, line counts before / during / after.
//   node --experimental-transform-types --import ./tools/ts-ext-loader.mjs games/route-ranger/tools/incident-probe.ts
import { LINES, Sim } from '../sim/sim.ts';
import type { IncidentId } from '../sim/sim.ts';
import { SEEDS } from './playthrough.ts';

for (const id of ['outbreak', 'heatwave', 'flock', 'freeze'] as IncidentId[]) {
  console.log(`\n== ${id}`);
  for (const seed of SEEDS) {
    const sim = new Sim(seed, true);
    for (const k of Object.keys(sim.incidentDays) as IncidentId[]) if (k !== id) sim.incidentDays[k] = -1;
    const d0 = sim.incidentDays[id];
    const min: Record<string, number> = {};
    const gone = new Set<string>();
    let before = '';
    let leafMin = 1;
    while (sim.day < Math.min(81, d0 + 30)) {
      sim.step();
      if (sim.day === d0) before = LINES.map((l) => sim.lineCount(l)).join(',');
      if (sim.day >= d0) {
        for (const l of LINES) {
          min[l] = Math.min(min[l] ?? 999, sim.lineCount(l));
          if (sim.lineCount(l) === 0) gone.add(l);
        }
        leafMin = Math.min(leafMin, sim.leafCover());
      }
    }
    console.log(`  ${String(seed).padStart(5)} before ${before}  min ${LINES.map((l) => min[l]).join(',')}  gone ${[...gone].join(' ') || '-'}  leafMin ${leafMin.toFixed(2)}  out ${sim.outcome ?? '-'}`);
  }
}
console.log('lines: ' + LINES.join(','));
