// Route Ranger ecosystem sim. Pure TS (no DOM): an individual-based food web on one route.
// Every Pokemon on the route is one Individual (the renderer draws exactly these), with its own age and hunger.
// Producers are per-tile: leaf cover (foliage) on grass/forest/bush tiles and berries on bush tiles.
// One step() = one in-game day: weather -> regrowth -> grazing -> predation -> hunger/starvation -> ageing ->
// evolution -> breeding (capped by habitat carrying capacity) -> migration -> scoring, alerts, goals.

import { AREA_K, BERRY_CAP, COLS, LEAF_CAP, ROWS, idx, makeMap, rng } from './map.ts';
import type { RouteMap, Tile } from './map.ts';

export type SpeciesId =
  | 'caterpie' | 'metapod' | 'butterfree' | 'weedle' | 'oddish' | 'rattata'
  | 'sentret' | 'pidgey' | 'spearow' | 'fearow' | 'hoothoot' | 'ekans';

export const BUGS = new Set<SpeciesId>(['caterpie', 'metapod', 'butterfree', 'weedle']);

/** evolution line a species belongs to (its base form) */
export const lineOf = (s: SpeciesId): SpeciesId => DEFS[s].group ?? s;

export const SPECIES: SpeciesId[] = [
  'oddish', 'caterpie', 'metapod', 'butterfree', 'weedle', 'rattata', 'sentret', 'pidgey', 'spearow', 'fearow', 'hoothoot', 'ekans',
];

export type Weather = 'sun' | 'rain' | 'cloudy' | 'snow';
export type Season = 'Spring' | 'Summer' | 'Autumn' | 'Winter';

export interface SpeciesDef {
  name: string;
  color: string;
  flier: boolean;
  nocturnal: boolean;
  /** individuals each tile type supports; species in the same `group` share one carrying capacity */
  habitat: Partial<Record<Tile, number>>;
  group?: SpeciesId;
  /** plant food: units/day eaten from berries then leaves (leafEff = how much a leaf unit is worth) */
  berries?: boolean;
  leaves?: boolean;
  leafEff?: number;
  /** prey species -> catchability */
  prey?: Partial<Record<SpeciesId, number>>;
  /** satisfaction floor from foraging seeds in the grass (x leaf cover) */
  forage?: number;
  /** max share of daily need that bugs can cover */
  bugShare?: number;
  /** ekans: also raids pidgey nests */
  eggs?: number;
  /** food units needed per day (0 = makes its own food) */
  need: number;
  /** food units it is worth as prey */
  value: number;
  life: number;
  mature: number;
  breed: number;
  litter: [number, number];
  cooldown: number;
  /** what hatches (butterfree lays caterpie eggs, fearow raises spearow) */
  offspring?: SpeciesId;
  evolve?: { to: SpeciesId; after: number; p: number; maxHunger: number };
  winterBreed: number;
}

export const DEFS: Record<SpeciesId, SpeciesDef> = {
  oddish: {
    name: 'Oddish', color: '#4f7fd6', flier: false, nocturnal: true,
    habitat: { tall: 0.07, meadow: 0.02, forest: 0.02 },
    need: 0, value: 1.5, life: 110, mature: 10, breed: 0.07, litter: [1, 2], cooldown: 8, winterBreed: 0,
  },
  caterpie: {
    name: 'Caterpie', color: '#7cc04a', flier: false, nocturnal: false,
    habitat: { tall: 0.22, forest: 0.24, bush: 0.2, meadow: 0.08 }, group: 'caterpie',
    leaves: true, leafEff: 1, need: 0.5, value: 1, life: 40, mature: 999, breed: 0, litter: [0, 0], cooldown: 0, winterBreed: 0,
    evolve: { to: 'metapod', after: 6, p: 0.3, maxHunger: 0.6 },
  },
  metapod: {
    name: 'Metapod', color: '#5c9c3c', flier: false, nocturnal: false,
    habitat: {}, group: 'caterpie',
    need: 0, value: 1, life: 40, mature: 999, breed: 0, litter: [0, 0], cooldown: 0, winterBreed: 0,
    evolve: { to: 'butterfree', after: 4, p: 0.35, maxHunger: 1 },
  },
  butterfree: {
    name: 'Butterfree', color: '#9c8cf0', flier: true, nocturnal: false,
    habitat: {}, group: 'caterpie',
    leaves: true, leafEff: 1, need: 0.25, value: 1.5, life: 40, mature: 2, breed: 0.35, litter: [2, 5], cooldown: 4,
    offspring: 'caterpie', winterBreed: 0.1,
  },
  weedle: {
    name: 'Weedle', color: '#d9a441', flier: false, nocturnal: false,
    habitat: { forest: 0.26, tall: 0.16, meadow: 0.05, bush: 0.06 },
    leaves: true, leafEff: 1, need: 0.45, value: 1, life: 45, mature: 6, breed: 0.22, litter: [2, 3], cooldown: 4, winterBreed: 0.1,
  },
  rattata: {
    name: 'Rattata', color: '#a46cc8', flier: false, nocturnal: true,
    habitat: { tall: 0.09, meadow: 0.05, bush: 0.12, path: 0.02 },
    berries: true, leaves: true, leafEff: 0.3, need: 0.35, value: 4, life: 55, mature: 6, breed: 0.44, litter: [2, 4], cooldown: 5,
    winterBreed: 0.25,
  },
  sentret: {
    name: 'Sentret', color: '#b9824e', flier: false, nocturnal: false,
    habitat: { tall: 0.03, meadow: 0.04, bush: 0.08 },
    berries: true, leaves: true, leafEff: 0.25, need: 0.4, value: 4, life: 85, mature: 8, breed: 0.19, litter: [1, 2], cooldown: 7, winterBreed: 0.2,
  },
  pidgey: {
    name: 'Pidgey', color: '#c9a36b', flier: true, nocturnal: false,
    habitat: { forest: 0.045, meadow: 0.02, tall: 0.01 },
    prey: { caterpie: 1, weedle: 0.8, metapod: 0.3, butterfree: 0.3 }, forage: 0.12,
    need: 0.54, value: 3, life: 110, mature: 10, breed: 0.106, litter: [1, 2], cooldown: 8, winterBreed: 0.15,
  },
  spearow: {
    name: 'Spearow', color: '#d8503c', flier: true, nocturnal: false,
    habitat: { meadow: 0.03, tall: 0.02, forest: 0.01 }, group: 'spearow',
    prey: { caterpie: 0.8, weedle: 0.8, butterfree: 0.3, metapod: 0.1, rattata: 1, sentret: 0.4 }, bugShare: 0.38,
    need: 0.86, value: 3, life: 110, mature: 10, breed: 0.155, litter: [1, 2], cooldown: 8, winterBreed: 0.15,
    evolve: { to: 'fearow', after: 30, p: 0.025, maxHunger: 0.35 },
  },
  fearow: {
    name: 'Fearow', color: '#8a5a2c', flier: true, nocturnal: false,
    habitat: {}, group: 'spearow',
    prey: { rattata: 1, sentret: 0.6, spearow: 0.15, pidgey: 0.25 },
    need: 0.72, value: 5, life: 180, mature: 3, breed: 0.08, litter: [1, 2], cooldown: 10, offspring: 'spearow', winterBreed: 0.1,
  },
  hoothoot: {
    name: 'Hoothoot', color: '#7a5a3e', flier: true, nocturnal: true,
    habitat: { forest: 0.05 },
    prey: { rattata: 1, sentret: 0.5, weedle: 0.4, caterpie: 0.3 }, bugShare: 0.21,
    need: 0.68, value: 4, life: 120, mature: 12, breed: 0.127, litter: [1, 2], cooldown: 10, winterBreed: 0.1,
  },
  ekans: {
    name: 'Ekans', color: '#8e4fae', flier: false, nocturnal: false,
    habitat: { tall: 0.05, meadow: 0.01, dirt: 0.02, bush: 0.03 },
    prey: { rattata: 1, sentret: 0.4 }, eggs: 0.6,
    need: 0.42, value: 4, life: 120, mature: 12, breed: 0.12, litter: [1, 2], cooldown: 10, winterBreed: 0.05,
  },
};

export const LINES: SpeciesId[] = ['oddish', 'caterpie', 'weedle', 'rattata', 'sentret', 'pidgey', 'spearow', 'hoothoot', 'ekans'];

/** Arrows for the food web: [food, eater]. */
export const WEB: [string, SpeciesId][] = (() => {
  const out: [string, SpeciesId][] = [];
  for (const s of SPECIES) {
    const d = DEFS[s];
    if (d.berries) out.push(['berries', s]);
    if (d.leaves) out.push(['leaves', s]);
    for (const p of Object.keys(d.prey ?? {}) as SpeciesId[]) out.push([p, s]);
    if (d.eggs) out.push(['pidgey', s]);
  }
  return out;
})();

export const P = {
  dayLength: 8, // real seconds per day at 1x (used by the renderer)
  seasonDays: 20,
  burn: 0.25, // hunger gained per day
  gain: 0.55, // hunger removed at full satisfaction
  halfSat: 2.25, // predator half-saturation (in multiples of daily need, per predator)
  maxGraze: 0.3, // max share of standing food eaten per day
  maxPredation: 0.3,
  refuge: 2,
  bugK: 1.2,
  bugAttack: 0.025,
  predK: 0.8,
  refugeK: 0.056,
  leafRegrow: 0.131,
  berryGrow: 0.5,
  berryRot: 0.06,
  crowdDeath: 0.06,
  baseDeath: 0.004,
  migrateExtinct: 0.03, // daily chance an extinct species returns (if it has habitat + food)
  migrateLow: 0.01,
  plantCost: 12,
  habitatCost: 2,
  weatherCost: 15,
  weatherCooldown: 8,
  feast: 2.5, // max days' worth of food a predator's meal counts for
  relocateCost: 2,
  reintroCost: 40,
  reintroCooldown: 10,
  yearDays: 80, // the campaign: one Ranger Year, Spring to the end of Winter
  keepLines: 9, // evolution lines that must still be on the route when the year ends
};

export type IncidentId = 'outbreak' | 'heatwave' | 'flock' | 'freeze';

/** One seasonal crisis per season of the Ranger Year (campaign only). */
export const INCIDENTS: Record<IncidentId, { season: Season; name: string; days: number; text: string; tip: string }> = {
  outbreak: {
    season: 'Spring', name: 'Bug Outbreak', days: 12,
    text: 'A swarm of Caterpie and Weedle has hatched on the route!',
    tip: 'They will strip the leaves. Call Rain to regrow them, grow forest for Pidgey, relocate some bugs.',
  },
  heatwave: {
    season: 'Summer', name: 'Heatwave', days: 14,
    text: 'A heatwave is drying out the route!',
    tip: 'Leaves and berries barely grow. Call Rain to break the heat and plant berry bushes.',
  },
  flock: {
    season: 'Autumn', name: 'Spearow Flock', days: 16,
    text: 'A big flock of Spearow has flown in to hunt!',
    tip: 'They will empty the route of Rattata and Sentret. Relocate Spearow, add tall grass and bushes for cover.',
  },
  freeze: {
    season: 'Winter', name: 'Hard Freeze', days: 10,
    text: 'A hard freeze has settled over the route!',
    tip: 'Everyone burns more food and berries freeze. Call Sun, keep berry bushes stocked.',
  },
};

export interface Individual {
  id: number;
  sp: SpeciesId;
  name: string;
  age: number;
  stageAge: number;
  hunger: number;
  cooldown: number;
  bornDay: number;
}

export type Cause = 'eaten' | 'starved' | 'age' | 'crowded' | 'relocated';
export type SimEvent =
  | { kind: 'birth'; id: number; sp: SpeciesId; parent: number }
  | { kind: 'death'; id: number; sp: SpeciesId; cause: Cause; by?: SpeciesId; byId?: number }
  | { kind: 'evolve'; id: number; from: SpeciesId; to: SpeciesId }
  | { kind: 'migrate'; ids: number[]; sp: SpeciesId }
  | { kind: 'extinct'; sp: SpeciesId }
  | { kind: 'incident'; id: IncidentId }
  | { kind: 'alert'; text: string; tone: 'warn' | 'bad' | 'good' | 'goal' | 'info' };

export interface Goal {
  id: string;
  text: string;
  progress: () => string;
  check: () => boolean;
  reward: number;
}

export interface Snapshot {
  counts: Record<SpeciesId, number>;
  leaves: number;
  berries: number;
  health: number;
}

const SEASONS: Season[] = ['Spring', 'Summer', 'Autumn', 'Winter'];
// incident strength (tuned with tools/playthrough.ts)
// (outbreak bugs and flock birds ignore crowding while their incident lasts, so they can't just die off)
const OUTBREAK = { bugs: 40, appetite: 3 };
const HEAT = { leaf: 0.2, berry: 0.25, wilt: 0.95 };
const FLOCK = { spearow: 18, fearow: 3 };
const FREEZE = { need: 1.6, rot: 0.08 };
const WEATHER_TABLE: Record<Season, [Weather, number][]> = {
  Spring: [['rain', 0.45], ['sun', 0.35], ['cloudy', 0.2]],
  Summer: [['sun', 0.6], ['rain', 0.2], ['cloudy', 0.2]],
  Autumn: [['cloudy', 0.4], ['rain', 0.35], ['sun', 0.25]],
  Winter: [['snow', 0.45], ['cloudy', 0.35], ['sun', 0.2]],
};
const NAMES = [
  'Nibbles', 'Pip', 'Juniper', 'Sprout', 'Mossy', 'Biscuit', 'Clover', 'Ziggy', 'Pebble', 'Hazel', 'Bramble', 'Tansy',
  'Dot', 'Rowan', 'Fennel', 'Basil', 'Acorn', 'Willow', 'Puddle', 'Marigold', 'Thistle', 'Scout', 'Sorrel', 'Fig',
  'Maple', 'Birch', 'Nutmeg', 'Poppy', 'Sage', 'Tumble', 'Wren', 'Cricket', 'Olive', 'Dusty', 'Kip', 'Lark',
];

export class Sim {
  map: RouteMap;
  rand: () => number;
  day = 1;
  weather: Weather = 'sun';
  forced: { w: Weather; days: number } | null = null;
  weatherCooldown = 0;
  reintroCooldown = 0;
  pop: Individual[] = [];
  nextId = 1;
  points = 40;
  history: Snapshot[] = [];
  events: SimEvent[] = [];
  /** EMA of food satisfaction per species (for alerts / the tag panel) */
  sat: Record<SpeciesId, number>;
  causes: Record<SpeciesId, Record<Cause, number>>;
  extinct = new Set<SpeciesId>();
  lineGone = new Set<SpeciesId>();
  everLineGone = new Set<SpeciesId>();
  everExtinct = new Set<SpeciesId>();
  lastAlert: Partial<Record<string, number>> = {};
  goals: Goal[] = [];
  goalIndex = 0;
  rescue: Goal | null = null;
  completed: string[] = [];
  flags = { tagged: false, planted: 0, butterfreeEvolved: false, fearowEvolved: false, streak8: 0, streakB: 0, rescues: 0, reintroduced: 0 };
  eggPressure = 0;
  healthNow = 0;
  pointsToday = 0;
  /** set once: 'won' when the last goal is done, 'lost' when the route collapses (see collapse()) */
  outcome: 'won' | 'lost' | null = null;
  outcomeDay = 0;
  lostReason = '';
  /** consecutive days at Route Health F */
  streakF = 0;
  campaign: boolean;
  /** campaign: the day each season's incident starts, and the one running now */
  incidentDays: Record<IncidentId, number>;
  incident: { id: IncidentId; until: number } | null = null;
  incidentsSeen: IncidentId[] = [];
  /** sum of daily health this year (the year's mean grade) */
  healthSum = 0;
  stats = { births: 0, evolutions: 0, eaten: 0, starved: 0, migrations: 0, earned: 0, spent: 0, bestHealth: 0, worstHealth: 1, peakSpecies: 0 };

  constructor(seed = 1234, campaign = false) {
    this.rand = rng(seed);
    this.map = makeMap(seed);
    this.campaign = campaign;
    const ir = rng(seed ^ 0x1c1d);
    this.incidentDays = {
      outbreak: 6 + Math.floor(ir() * 4), heatwave: 26 + Math.floor(ir() * 4), flock: 45 + Math.floor(ir() * 4), freeze: 65 + Math.floor(ir() * 3),
    };
    this.sat = {} as Record<SpeciesId, number>;
    this.causes = {} as Record<SpeciesId, Record<Cause, number>>;
    for (const s of SPECIES) {
      this.sat[s] = 0.8;
      this.causes[s] = { eaten: 0, starved: 0, age: 0, crowded: 0, relocated: 0 };
    }
    const start: Record<SpeciesId, number> = {
      oddish: 8, caterpie: 16, metapod: 4, butterfree: 5, weedle: 16, rattata: 18, sentret: 8,
      pidgey: 8, spearow: 7, fearow: 2, hoothoot: 5, ekans: 4,
    };
    for (const s of SPECIES)
      for (let i = 0; i < start[s]; i++) {
        const d = DEFS[s];
        const a = this.spawn(s, 0);
        a.age = Math.floor(d.mature + this.rand() * Math.min(d.life * 0.4, 30));
        if (s === 'caterpie' || s === 'metapod') a.age = a.stageAge = Math.floor(this.rand() * 5);
        a.cooldown = Math.floor(this.rand() * d.cooldown);
        a.hunger = 0.1 + this.rand() * 0.2;
      }
    this.weather = 'sun';
    this.healthNow = this.health();
    this.history.push(this.snapshot());
    this.initGoals();
  }

  // ---------- helpers ----------
  get season(): Season {
    return SEASONS[Math.floor((this.day - 1) / P.seasonDays) % 4];
  }
  get dayOfSeason(): number {
    return ((this.day - 1) % P.seasonDays) + 1;
  }
  count(s: SpeciesId): number {
    let n = 0;
    for (const a of this.pop) if (a.sp === s) n++;
    return n;
  }
  lineCount(l: SpeciesId): number {
    let n = 0;
    for (const a of this.pop) if (lineOf(a.sp) === l) n++;
    return n;
  }
  counts(): Record<SpeciesId, number> {
    const c = {} as Record<SpeciesId, number>;
    for (const s of SPECIES) c[s] = 0;
    for (const a of this.pop) c[a.sp]++;
    return c;
  }
  private pick<T>(arr: T[]): T {
    return arr[Math.floor(this.rand() * arr.length)];
  }
  private poissonish(mean: number): number {
    // stochastic rounding is enough at these sizes and keeps the RNG stream short
    const f = Math.floor(mean);
    return f + (this.rand() < mean - f ? 1 : 0);
  }
  spawn(sp: SpeciesId, parent: number): Individual {
    const a: Individual = {
      id: this.nextId++, sp, name: this.pick(NAMES), age: 0, stageAge: 0, hunger: 0.25, cooldown: DEFS[sp].cooldown, bornDay: this.day,
    };
    this.pop.push(a);
    void parent;
    return a;
  }
  private capCache: Partial<Record<SpeciesId, number>> | null = null;
  capacity(sp: SpeciesId): number {
    const hit = this.capCache?.[sp];
    if (hit !== undefined) return hit;
    const h = DEFS[DEFS[sp].group ?? sp].habitat;
    let k = 0;
    const t = this.map.tiles;
    for (let i = 0; i < t.length; i++) {
      const w = h[t[i]];
      if (w) k += w * (0.5 + 0.5 * this.map.foliage[i]);
      if (sp === 'oddish' && this.map.wet[i] && (t[i] === 'meadow' || t[i] === 'tall')) k += 0.05;
    }
    k *= AREA_K;
    const g = DEFS[sp].group ?? sp;
    if (g === 'caterpie' || g === 'weedle') k *= P.bugK;
    if (sp === 'pidgey' || g === 'spearow' || sp === 'hoothoot' || sp === 'ekans') k *= P.predK;
    if (this.capCache) this.capCache[sp] = k;
    return k;
  }
  groupCount(sp: SpeciesId, c: Record<SpeciesId, number>): number {
    const g = DEFS[sp].group;
    if (!g) return c[sp];
    let n = 0;
    for (const s of SPECIES) if (DEFS[s].group === g) n += c[s];
    return n;
  }
  leafTotal(): number {
    let a = 0;
    for (let i = 0; i < this.map.tiles.length; i++) a += this.map.foliage[i] * LEAF_CAP[this.map.tiles[i]];
    return a * AREA_K;
  }
  leafCover(): number {
    let a = 0;
    let n = 0;
    for (let i = 0; i < this.map.tiles.length; i++)
      if (LEAF_CAP[this.map.tiles[i]] > 0) {
        a += this.map.foliage[i];
        n++;
      }
    return n ? a / n : 0;
  }
  berryTotal(): number {
    let a = 0;
    for (const b of this.map.berries) a += b;
    return a * AREA_K;
  }
  /** berries actually hanging on the bushes (berryTotal is scaled to the reference route) */
  berryCount(): number {
    let a = 0;
    for (const b of this.map.berries) a += b;
    return a;
  }
  /** Shannon evenness across the 12 species (0..1) */
  shannon(): { H: number; J: number; alive: number } {
    const c = this.counts();
    const N = this.pop.length;
    let H = 0;
    let alive = 0;
    for (const s of SPECIES) {
      if (c[s] > 0) {
        alive++;
        const p = c[s] / N;
        H -= p * Math.log(p);
      }
    }
    return { H, J: N ? H / Math.log(SPECIES.length) : 0, alive };
  }
  health(): number {
    const { J, alive } = this.shannon();
    const cover = this.leafCover();
    return Math.max(0, Math.min(1, 0.45 * J + 0.35 * (alive / SPECIES.length) + 0.2 * Math.min(1, cover / 0.6)));
  }
  grade(h = this.healthNow): string {
    return h >= 0.85 ? 'A' : h >= 0.72 ? 'B' : h >= 0.58 ? 'C' : h >= 0.42 ? 'D' : 'F';
  }
  snapshot(): Snapshot {
    return { counts: this.counts(), leaves: this.leafCover(), berries: this.berryTotal(), health: this.healthNow };
  }
  private emit(e: SimEvent) {
    this.events.push(e);
  }
  alert(key: string, text: string, tone: 'warn' | 'bad' | 'good' | 'goal' | 'info', gap = 8) {
    const last = this.lastAlert[key];
    if (last !== undefined && this.day - last < gap) return;
    this.lastAlert[key] = this.day;
    this.emit({ kind: 'alert', text, tone });
  }
  private kill(a: Individual, cause: Cause, by?: Individual) {
    const i = this.pop.indexOf(a);
    if (i < 0) return;
    this.pop.splice(i, 1);
    this.causes[a.sp][cause]++;
    if (cause === 'eaten') this.stats.eaten++;
    else if (cause === 'starved') this.stats.starved++;
    this.emit({ kind: 'death', id: a.id, sp: a.sp, cause, by: by?.sp, byId: by?.id });
  }

  // ---------- player actions ----------
  private spend(n: number) {
    this.points -= n;
    this.stats.spent += n;
  }
  private earn(n: number) {
    this.points += n;
    this.stats.earned += n;
  }
  plantBerries(c: number, r: number): string | null {
    const i = idx(c, r);
    const t = this.map.tiles[i];
    if (t === 'water' || t === 'bridge' || t === 'bush') return t === 'bush' ? 'Already a berry bush' : "Can't plant there";
    if (this.points < P.plantCost) return `Need ${P.plantCost} Ranger Points`;
    this.spend(P.plantCost);
    this.map.tiles[i] = 'bush';
    this.map.foliage[i] = 0.6;
    this.map.berries[i] = 2;
    this.flags.planted++;
    return null;
  }
  setHabitat(c: number, r: number, t: 'tall' | 'forest' | 'meadow' | 'dirt'): string | null {
    const i = idx(c, r);
    const cur = this.map.tiles[i];
    if (cur === 'water' || cur === 'bridge') return "Can't change water";
    if (cur === t) return null;
    if (this.points < P.habitatCost) return `Need ${P.habitatCost} Ranger Points`;
    this.spend(P.habitatCost);
    this.map.tiles[i] = t;
    this.map.berries[i] = 0;
    this.map.foliage[i] = t === 'dirt' ? 0 : t === 'forest' ? 0.35 : 0.5;
    return null;
  }
  relocate(id: number): Individual | string | null {
    const a = this.pop.find((x) => x.id === id);
    if (!a) return null;
    if (this.points < P.relocateCost) return `Need ${P.relocateCost} Ranger Points`;
    this.spend(P.relocateCost);
    this.kill(a, 'relocated');
    return a;
  }
  setWeather(w: Weather): string | null {
    if (this.weatherCooldown > 0) return `Weather tool recharging (${this.weatherCooldown} days)`;
    if (this.points < P.weatherCost) return `Need ${P.weatherCost} Ranger Points`;
    this.spend(P.weatherCost);
    this.weather = w;
    this.forced = { w, days: 2 };
    this.weatherCooldown = P.weatherCooldown;
    return null;
  }
  /** Ranger Station brings a breeding pair of a line back onto the route (only for a line down to 2 or fewer). */
  reintroduceCheck(l: SpeciesId): string | null {
    if (this.lineCount(l) > 2) return `${DEFS[l].name} are doing fine - reintroduce a line once it is down to 2`;
    if (this.reintroCooldown > 0) return `Ranger Station is busy (${this.reintroCooldown} days)`;
    if (this.capacity(l) < 2) return `No habitat for ${DEFS[l].name} - grow some first`;
    if (this.points < P.reintroCost) return `Need ${P.reintroCost} Ranger Points`;
    return null;
  }
  reintroduce(l: SpeciesId): string | null {
    const err = this.reintroduceCheck(l);
    if (err) return err;
    this.spend(P.reintroCost);
    this.reintroCooldown = P.reintroCooldown;
    const ids: number[] = [];
    for (let k = 0; k < 2; k++) {
      const a = this.spawn(l, 0);
      a.age = DEFS[l].mature;
      a.hunger = 0.1;
      ids.push(a.id);
    }
    this.flags.reintroduced++;
    this.lineGone.delete(l);
    this.emit({ kind: 'migrate', ids, sp: l });
    return null;
  }
  tag(id: number): Individual | undefined {
    const a = this.pop.find((x) => x.id === id);
    if (a) this.flags.tagged = true;
    return a;
  }

  // ---------- the day ----------
  /** Returns and clears the events since the last drain (actions like goal completion emit between days). */
  drain(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  step(): SimEvent[] {
    this.day++;
    if (this.weatherCooldown > 0) this.weatherCooldown--;
    if (this.reintroCooldown > 0) this.reintroCooldown--;
    const season = this.season;
    const winter = season === 'Winter';
    if (this.dayOfSeason === 1) this.emit({ kind: 'alert', text: `${season} has come to the route`, tone: 'info' });

    // campaign incidents
    if (this.campaign) this.runIncidents();
    const inc = this.incident?.id;
    // weather (the player's Call Rain / Call Sun beats an incident's)
    if (this.forced && this.forced.days > 0) {
      this.weather = this.forced.w;
      this.forced.days--;
    } else if (inc === 'heatwave' || inc === 'freeze') {
      this.forced = null;
      this.weather = inc === 'heatwave' ? 'sun' : 'snow';
    } else {
      this.forced = null;
      if (this.rand() > 0.45 || (winter && this.weather === 'rain') || (!winter && this.weather === 'snow')) {
        let x = this.rand();
        for (const [w, p] of WEATHER_TABLE[season]) {
          x -= p;
          if (x <= 0) {
            this.weather = w;
            break;
          }
        }
      }
      if (!winter && this.weather === 'snow') this.weather = 'cloudy';
    }
    const W = this.weather;
    const c0 = this.counts();
    this.capCache = null;

    // producers
    const heat = inc === 'heatwave' && W === 'sun';
    const freeze = inc === 'freeze' && W === 'snow';
    const leafMul = (W === 'rain' ? 1.8 : W === 'cloudy' ? 1.0 : W === 'sun' ? 0.85 : 0.1) *
      ({ Spring: 1.3, Summer: 1.0, Autumn: 0.7, Winter: 0.15 } as const)[season] * (1 + 0.006 * c0.oddish) * (heat ? HEAT.leaf : 1);
    const berryMul = (W === 'sun' ? 1.6 : W === 'cloudy' ? 1.0 : W === 'rain' ? 0.8 : 0) *
      ({ Spring: 0.7, Summer: 1.4, Autumn: 1.2, Winter: 0 } as const)[season] * (heat ? HEAT.berry : 1);
    const m = this.map;
    for (let i = 0; i < m.tiles.length; i++) {
      const t = m.tiles[i];
      if (LEAF_CAP[t] > 0) {
        const f = m.foliage[i];
        const wet = m.wet[i] ? 1.25 : 1;
        m.foliage[i] = Math.min(1, f + P.leafRegrow * leafMul * wet * (f + 0.12) * (1 - f));
        if (winter && m.foliage[i] > 0.3) m.foliage[i] *= 0.985; // leaves fall
        if (heat) m.foliage[i] *= HEAT.wilt;
      }
      if (t === 'bush') {
        m.berries[i] = Math.min(BERRY_CAP, m.berries[i] * (1 - (freeze ? FREEZE.rot : winter ? 0.01 : P.berryRot)) + P.berryGrow * berryMul * m.foliage[i] * (0.6 + 0.8 * this.rand()));
      } else m.berries[i] = 0;
    }

    // grazing: berries first, then leaves
    const food = {} as Record<SpeciesId, number>; // food units eaten per species
    const demand = {} as Record<SpeciesId, number>;
    const needMul = (winter ? 0.6 : 1) * (freeze ? FREEZE.need : 1);
    for (const s of SPECIES) {
      food[s] = 0;
      demand[s] = c0[s] * DEFS[s].need * needMul * (winter && DEFS[s].leaves && s !== 'rattata' && s !== 'sentret' ? 0.5 : 1) *
        (inc === 'outbreak' && BUGS.has(s) ? OUTBREAK.appetite : 1);
    }
    const berryEaters = SPECIES.filter((s) => DEFS[s].berries && demand[s] > 0);
    const bTot = this.berryTotal();
    let bD = 0;
    for (const s of berryEaters) bD += demand[s];
    if (bD > 0 && bTot > 0) {
      const eaten = Math.min(bD, bTot * P.maxGraze);
      for (const s of berryEaters) food[s] += (eaten * demand[s]) / bD;
      const f = 1 - eaten / bTot;
      for (let i = 0; i < m.berries.length; i++) m.berries[i] *= f;
    }
    const leafEaters = SPECIES.filter((s) => DEFS[s].leaves && demand[s] > food[s]);
    const lTot = this.leafTotal();
    let lD = 0;
    const lNeed = {} as Record<SpeciesId, number>;
    for (const s of leafEaters) {
      lNeed[s] = demand[s] - food[s]; // poor fallback food still only fills the same stomach
      lD += lNeed[s];
    }
    if (lD > 0 && lTot > 0) {
      const eaten = Math.min(lD, lTot * P.maxGraze);
      for (const s of leafEaters) food[s] += ((eaten * lNeed[s]) / lD) * Math.min(1, (DEFS[s].leafEff ?? 1) * (winter ? 1.5 : 1)); // seeds + bark in winter
      const f = 1 - eaten / lTot;
      for (let i = 0; i < m.foliage.length; i++) m.foliage[i] *= f;
    }

    // predation (ratio-dependent Holling II), apex first
    this.eggPressure = 0;
    const order = ['fearow', 'hoothoot', 'spearow', 'ekans', 'pidgey'] as SpeciesId[];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const refuge = {} as Record<SpeciesId, number>;
    for (const s of SPECIES) refuge[s] = P.refuge + Math.round(P.refugeK * this.capacity(s));
    for (const s of order) {
      const d = DEFS[s];
      const preds = this.pop.filter((a) => a.sp === s);
      if (!preds.length) continue;
      const D = preds.length * d.need * needMul;
      const prey = d.prey ?? {};
      const avail: [SpeciesId, number][] = [];
      let A = 0;
      for (const p of Object.keys(prey) as SpeciesId[]) {
        const n = Math.max(0, this.count(p) - refuge[p]); // some always hide
        if (!n) continue;
        const b = n * DEFS[p].value * prey[p]! * (winter && BUGS.has(p) ? 0.35 : 1); // bugs hide in winter
        avail.push([p, b]);
        A += b;
      }
      let eggs = 0;
      if (d.eggs && !winter) {
        eggs = this.count('pidgey') * 0.6 * d.eggs;
        A += eggs;
      }
      if (A <= 0) continue;
      // Meat-eaters treat bugs as a fixed side dish (no prey switching): at most bugShare of their need comes from
      // bugs whatever happens to the rodents, so when the rodents go they starve instead of emptying the bug pool.
      let Ab = 0;
      for (const [p, b] of avail) if (BUGS.has(p)) Ab += b;
      const Am = A - Ab;
      const bugShare = d.bugShare ?? (Am + eggs > 0 ? 0 : 1);
      const part = (pool: number, need: number) => {
        if (pool <= 0 || need <= 0) return 0;
        const per = pool / preds.length;
        return Math.min(need * (per / (per + (need / preds.length) * P.halfSat)), pool * P.maxPredation);
      };
      const snacker = d.bugShare !== undefined;
      const takeBug = !snacker && Am + eggs <= 0 ? part(Ab, D) : 0;
      const takeMeat = part(Am + eggs, D * (1 - (d.bugShare ?? 0)));
      let got = 0;
      let bugGot = 0;
      for (const [p, b] of avail) {
        const bug = BUGS.has(p);
        // meat-eaters snap up bugs whenever they meet them (mass action: more birds, more bugs -> more kills),
        // but only bugShare of their need can come from them
        const expect = bug
          ? snacker ? (P.bugAttack * preds.length * b) / DEFS[p].value : (takeBug * b) / Ab / DEFS[p].value
          : (takeMeat * b) / (Am + eggs) / DEFS[p].value;
        const cap = Math.max(0, this.count(p) - refuge[p]);
        const kills = Math.min(cap, Math.ceil(cap * P.maxPredation), this.poissonish(expect));
        for (let k = 0; k < kills; k++) {
          const victims = this.pop.filter((a) => a.sp === p);
          if (!victims.length) break;
          // the hungry, old and very young are caught first
          victims.sort((x, y) => y.hunger + (x.age < 3 ? 0.3 : 0) - (x.hunger + (y.age < 3 ? 0.3 : 0)));
          const v = this.rand() < 0.6 ? victims[0] : this.pick(victims);
          this.kill(v, 'eaten', this.pick(preds));
          if (bug && snacker) bugGot += DEFS[p].value;
          else got += DEFS[p].value;
        }
      }
      got += Math.min(bugGot, D * (d.bugShare ?? 0));
      if (eggs > 0) {
        const e = (takeMeat * eggs) / (Am + eggs);
        got += e;
        this.eggPressure += e / Math.max(1, this.count('pidgey') * 0.6);
      }
      food[s] += got;
    }

    // hunger + starvation
    for (const s of SPECIES) {
      const d = DEFS[s];
      const n = c0[s];
      let sat = d.need === 0 ? (s === 'oddish' ? (winter ? 0.5 : W === 'rain' ? 1 : heat ? 0.35 : 0.8) : 0.75) : n ? Math.min(1, food[s] / Math.max(1e-6, demand[s])) : 1;
      if (d.forage) sat = Math.max(sat, d.forage * Math.min(1, this.leafCover() / 0.7));
      this.sat[s] = this.sat[s] * 0.75 + sat * 0.25;
      // a hunter's catch is lumpy (one Rattata is days of food for an Ekans): a big meal carries over
      const meal = d.prey && n ? Math.max(sat, Math.min(P.feast, food[s] / Math.max(1e-6, demand[s]))) : sat;
      for (const a of this.pop)
        if (a.sp === s) {
          const mine = Math.min(d.prey ? P.feast : 1, meal * (0.75 + 0.5 * this.rand()));
          const pr = d.prey ? 0.72 : 1; // predators can fast longer
          a.hunger = Math.max(0, Math.min(1.2, a.hunger + (P.burn * needMul - P.gain * mine) * pr));
        }
    }
    for (const a of [...this.pop]) if (a.hunger >= 1) this.kill(a, 'starved');

    // ageing, natural death, crowding (habitat is fixed for the rest of the day)
    this.capCache = {};
    const c1 = this.counts();
    for (const a of [...this.pop]) {
      a.age++;
      a.stageAge++;
      if (a.cooldown > 0) a.cooldown--;
      const d = DEFS[a.sp];
      let pd = P.baseDeath + (a.age > d.life ? 0.15 : 0);
      if (winter && (a.sp === 'butterfree' || a.sp === 'caterpie')) pd += 0.01;
      const K = this.capacity(a.sp);
      const N = this.groupCount(a.sp, c1);
      const swarm = (inc === 'outbreak' && BUGS.has(a.sp)) || (inc === 'flock' && lineOf(a.sp) === 'spearow');
      if (N > K && !swarm) pd += P.crowdDeath * Math.min(3, N / Math.max(0.5, K) - 1);
      if (this.rand() < pd) this.kill(a, a.age > d.life ? 'age' : N > K ? 'crowded' : 'age');
    }

    // evolution
    for (const a of this.pop) {
      const ev = DEFS[a.sp].evolve;
      if (!ev || a.stageAge < ev.after || a.hunger > ev.maxHunger) continue;
      if (winter && a.sp !== 'spearow') continue;
      if (this.rand() < ev.p) {
        const from = a.sp;
        a.sp = ev.to;
        a.stageAge = 0;
        a.cooldown = DEFS[ev.to].cooldown;
        this.emit({ kind: 'evolve', id: a.id, from, to: ev.to });
        this.stats.evolutions++;
        if (ev.to === 'butterfree') this.flags.butterfreeEvolved = true;
        if (ev.to === 'fearow') this.flags.fearowEvolved = true;
      }
    }

    // breeding
    const c2 = this.counts();
    const born: Individual[] = [];
    for (const a of this.pop) {
      const d = DEFS[a.sp];
      if (d.breed <= 0 || a.age < d.mature || a.cooldown > 0 || a.hunger > 0.45) continue;
      if (c2[a.sp] < 2) continue; // needs a mate
      const child = d.offspring ?? a.sp;
      const K = this.capacity(child);
      const gk = DEFS[child].group ?? child;
      const N = this.groupCount(child, c2) + born.filter((b) => (DEFS[b.sp].group ?? b.sp) === gk).length;
      let p = d.breed * Math.max(0, 1 - N / Math.max(0.1, K)) * (winter ? d.winterBreed : 1);
      if (a.sp === 'oddish') p *= W === 'rain' ? 3 : 0.6;
      if (a.sp === 'pidgey') p *= Math.max(0.15, 1 - this.eggPressure);
      if (W === 'sun' && (a.sp === 'rattata' || a.sp === 'sentret')) p *= 1.2;
      if (this.rand() < p) {
        a.cooldown = d.cooldown;
        const n = d.litter[0] + Math.floor(this.rand() * (d.litter[1] - d.litter[0] + 1));
        for (let k = 0; k < n; k++) {
          const b = this.spawn(child, a.id);
          born.push(b);
          this.stats.births++;
          this.emit({ kind: 'birth', id: b.id, sp: child, parent: a.id });
        }
      }
    }

    // extinction (of a whole evolution line) + migration
    const c3 = this.counts();
    for (const s of SPECIES) {
      if (c3[s] === 0 && !this.extinct.has(s)) {
        this.extinct.add(s);
        this.everExtinct.add(s);
      }
    }
    for (const l of LINES) {
      const n = SPECIES.filter((s) => lineOf(s) === l).reduce((t, s) => t + c3[s], 0);
      if (n === 0 && !this.lineGone.has(l)) {
        this.lineGone.add(l);
        this.everLineGone.add(l);
        this.emit({ kind: 'extinct', sp: l });
        this.alert('ext' + l, `${DEFS[l].name} has vanished from the route...`, 'bad', 1);
      } else if (n > 0) this.lineGone.delete(l);
    }
    for (const s of LINES) {
      const n = SPECIES.filter((x) => lineOf(x) === s).reduce((t, x) => t + c3[x], 0);
      if (n >= 3) continue;
      const K = this.capacity(s);
      const fed = this.foodOutlook(s);
      const p = (n === 0 ? P.migrateExtinct : P.migrateLow) * fed * (winter ? 0.3 : 1);
      if (K >= 2 && this.rand() < p) {
        const ids: number[] = [];
        for (let k = 0; k < 2; k++) {
          const a = this.spawn(s, 0);
          a.age = DEFS[s].mature;
          ids.push(a.id);
        }
        this.emit({ kind: 'migrate', ids, sp: s });
        this.stats.migrations++;
        this.alert('mig' + s, `A pair of ${DEFS[s].name} migrated onto the route!`, 'good', 1);
      }
    }
    for (const s of SPECIES) if (this.extinct.has(s) && this.count(s) > 0) this.extinct.delete(s);

    // score
    this.capCache = null;
    this.healthNow = this.health();
    this.pointsToday = Math.round(1 + 7 * this.healthNow);
    this.earn(this.pointsToday);
    this.history.push(this.snapshot());
    this.watch();
    this.updateGoals();
    this.healthSum += this.healthNow;
    this.collapse();
    if (this.campaign && !this.outcome && this.day > P.yearDays) this.endYear();
    return this.drain();
  }

  /** The route collapses when Route Health sits at F for a week or four evolution lines are gone at once. Free play
   * play and the free play after a won year can't be lost. */
  private collapse() {
    const st = this.stats;
    st.bestHealth = Math.max(st.bestHealth, this.healthNow);
    st.worstHealth = Math.min(st.worstHealth, this.healthNow);
    st.peakSpecies = Math.max(st.peakSpecies, this.shannon().alive);
    this.streakF = this.healthNow < 0.42 ? this.streakF + 1 : 0;
    if (this.outcome || !this.campaign) return; // free play never ends
    if (this.streakF === 4) this.alert('nearF', 'Route Health is failing! 3 more days at F and the route collapses', 'bad', 1);
    const gone = this.lineGone.size;
    if (gone === 3) this.alert('near4', 'Three species lines have vanished - one more and the route collapses!', 'bad', 6);
    if (this.streakF >= 7 || gone >= 4) {
      this.outcome = 'lost';
      this.outcomeDay = this.day;
      this.lostReason = gone >= 4
        ? `${gone} of the ${LINES.length} species lines vanished from the route.`
        : 'Route Health stayed at F for a whole week.';
    }
  }

  /** campaign: start / end this season's incident */
  private runIncidents() {
    if (this.incident && this.day > this.incident.until) {
      const def = INCIDENTS[this.incident.id];
      this.alert('incEnd' + this.incident.id, `The ${def.name.toLowerCase()} is over`, 'good', 0);
      this.incident = null;
    }
    if (this.day > P.yearDays) return;
    for (const id of Object.keys(INCIDENTS) as IncidentId[]) {
      if (this.incidentDays[id] !== this.day) continue;
      const def = INCIDENTS[id];
      this.incident = { id, until: this.day + def.days - 1 };
      this.incidentsSeen.push(id);
      this.emit({ kind: 'incident', id });
      this.alert('inc' + id, `${def.name}! ${def.text}`, 'bad', 0);
      if (id === 'outbreak')
        for (let k = 0; k < OUTBREAK.bugs; k++) {
          const a = this.spawn(k % 2 ? 'weedle' : 'caterpie', 0);
          a.age = 6;
          a.stageAge = 2;
          a.hunger = 0.05;
          this.emit({ kind: 'migrate', ids: [a.id], sp: a.sp });
        }
      if (id === 'flock')
        for (let k = 0; k < FLOCK.spearow + FLOCK.fearow; k++) {
          const a = this.spawn(k < FLOCK.spearow ? 'spearow' : 'fearow', 0);
          a.age = 14;
          a.hunger = 0.1;
          a.cooldown = 30; // passing through, not nesting
          this.emit({ kind: 'migrate', ids: [a.id], sp: a.sp });
        }
    }
  }

  /** evolution lines on the route right now */
  linesAlive(): number {
    return LINES.filter((l) => this.lineCount(l) > 0).length;
  }

  /** campaign end: the year passes when enough lines are still here */
  private endYear() {
    const alive = this.linesAlive();
    this.outcomeDay = this.day;
    if (alive >= P.keepLines) this.outcome = 'won';
    else {
      this.outcome = 'lost';
      this.lostReason = `Only ${alive} of the ${LINES.length} species lines were left when the year ended (${P.keepLines} needed).`;
    }
  }

  /** mean Route Health over the year so far */
  meanHealth(): number {
    return this.healthSum / Math.max(1, this.day - 1);
  }

  /** 1-3 stars for a won year: passed / 5+ goals / every goal with an A average Route Health */
  stars(): number {
    if (this.outcome !== 'won') return 0;
    if (this.goalIndex >= this.goals.length && this.meanHealth() >= 0.85) return 3;
    if (this.goalIndex >= 5) return 2;
    return 1;
  }

  /** 0..1 how well a (re)arriving species could feed here now */
  foodOutlook(s: SpeciesId): number {
    const d = DEFS[s];
    if (d.need === 0) return 1;
    if (d.berries && this.berryTotal() > 10) return 1;
    if (d.leaves && this.leafCover() > 0.3) return 1;
    let A = 0;
    for (const p of Object.keys(d.prey ?? {}) as SpeciesId[]) A += this.count(p) * DEFS[p].value;
    return Math.min(1, A / 20);
  }

  /** population alerts */
  private watch() {
    const h = this.history;
    const now = h[h.length - 1].counts;
    const then = h[Math.max(0, h.length - 7)].counts;
    // judged per evolution line, so a Metapod turning into a Butterfree isn't a "decline"
    const sum = (c: Record<SpeciesId, number>, l: SpeciesId) => SPECIES.reduce((t, s) => t + (lineOf(s) === l ? c[s] : 0), 0);
    for (const s of LINES) {
      const d = DEFS[s];
      const n = sum(now, s);
      const n0 = sum(then, s);
      const members = SPECIES.filter((x) => lineOf(x) === s);
      const sat = members.reduce((t, x) => t + this.sat[x] * now[x], 0) / Math.max(1, n);
      const eaten = members.reduce((t, x) => t + this.causes[x].eaten, 0);
      const starved = members.reduce((t, x) => t + this.causes[x].starved, 0);
      if (n0 >= 6 && n <= n0 * 0.6 && n > 0) {
        const pred = !!d.prey;
        const why = sat < 0.55
          ? pred ? 'prey shortage!' : s === 'oddish' ? 'too dry!' : 'food shortage!'
          : eaten > starved + 2 ? 'heavy predation!' : this.season === 'Winter' ? 'harsh winter' : 'not enough habitat';
        this.alert('fall' + s, `${d.name} population falling - ${why}`, 'warn');
      }
      if (n0 >= 4 && n >= n0 * 1.8 && n >= 15) {
        const bug = s === 'caterpie' || s === 'weedle';
        this.alert('boom' + s, bug && this.leafCover() < 0.45 ? `${d.name} boom - leaves being stripped!` : `${d.name} population booming`, bug ? 'warn' : 'info', 12);
      }
    }
    if (this.leafCover() < 0.25) this.alert('bare', 'The route is being stripped bare!', 'bad', 10);
    if (this.berryTotal() < 3 && this.season !== 'Winter') this.alert('nober', 'Berry bushes are empty - plant more berries?', 'warn', 10);
    // reset per-species cause counters weekly-ish
    if (this.day % 7 === 0) for (const s of SPECIES) this.causes[s] = { eaten: 0, starved: 0, age: 0, crowded: 0, relocated: 0 };
  }

  // ---------- goals ----------
  private initGoals() {
    const sh = () => this.shannon();
    this.goals = [
      { id: 'tag', text: 'Tag a wild Pokemon', progress: () => '', check: () => this.flags.tagged, reward: 10 },
      { id: 'plant', text: 'Plant 2 berry bushes', progress: () => `${Math.min(2, this.flags.planted)}/2`, check: () => this.flags.planted >= 2, reward: 15 },
      { id: 'keep8', text: 'Keep 10+ species alive for 10 days', progress: () => `${this.flags.streak8}/10`, check: () => this.flags.streak8 >= 10, reward: 25 },
      { id: 'bfree', text: 'Get a Metapod to evolve into Butterfree', progress: () => '', check: () => this.flags.butterfreeEvolved, reward: 20 },
      { id: 'gradeB', text: 'Hold Route Health B or better for 15 days', progress: () => `${this.flags.streakB}/15`, check: () => this.flags.streakB >= 15, reward: 30 },
      { id: 'fearow', text: 'Raise a Spearow into a Fearow', progress: () => '', check: () => this.flags.fearowEvolved, reward: 30 },
      { id: 'all12', text: 'Have all 12 species on the route at once', progress: () => `${sh().alive}/12`, check: () => sh().alive === 12, reward: 40 },
    ];
    // goals only count events that happen while active
  }
  get goal(): Goal | null {
    return this.goals[this.goalIndex] ?? null;
  }
  private updateGoals() {
    const { alive } = this.shannon();
    this.flags.streak8 = alive >= 10 ? this.flags.streak8 + 1 : 0;
    this.flags.streakB = this.healthNow >= 0.72 ? this.flags.streakB + 1 : 0;
    this.checkGoals();
    // rescue side-goal: a species that crashed or vanished
    if (!this.rescue) {
      const c = this.counts();
      void c;
      const pool = LINES.filter((l) => this.lineCount(l) <= 1 && this.day > 5);
      if (pool.length) {
        const s = this.pick(pool);
        const target = s === 'hoothoot' || s === 'ekans' || s === 'pidgey' ? 3 : 5;
        this.rescue = {
          id: 'rescue-' + s, text: `Bring ${DEFS[s].name} back above ${target}`, progress: () => `${this.lineCount(s)}/${target + 1}`,
          check: () => this.lineCount(s) > target, reward: 25,
        };
        this.alert('rescue', `New ranger task: ${this.rescue.text}`, 'info', 1);
      }
    } else if (this.rescue.check()) {
      this.earn(this.rescue.reward);
      this.completed.push(this.rescue.text);
      this.flags.rescues++;
      this.alert('done' + this.rescue.id + this.day, `Task complete: ${this.rescue.text}! +${this.rescue.reward} RP`, 'goal', 0);
      this.rescue = null;
    }
  }
  checkGoals() {
    for (let g = this.goal; g && g.check() && this.outcome !== 'lost'; g = this.goal) {
      this.earn(g.reward);
      this.completed.push(g.text);
      this.goalIndex++;
      this.alert('goal' + g.id, `Goal complete: ${g.text}! +${g.reward} RP`, 'goal', 0);

      if (g.id === 'tag' || g.id === 'plant') this.flags.butterfreeEvolved = false;
      if (this.goal?.id === 'bfree') this.flags.butterfreeEvolved = false;
      if (this.goal?.id === 'fearow') this.flags.fearowEvolved = false;
    }
  }
}

export { COLS, ROWS };
