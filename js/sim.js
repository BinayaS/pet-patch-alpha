// Game model: no rendering here, so the same code runs in the browser and in the node tests (tests/sim.test.mjs).
// The world is a grid of cells grouped in 10x10 chunks; you own some chunks and buy more next to them.
// Buildings stand on cells and build themselves over time; workers walk the grid around them.
// Saves are versioned (SAVE_VERSION): old saves walk up through MIGRATIONS, then normalize() repairs anything odd.
import {cropTypeLv, CHUNK, PET_ZONE, HOE_COST, HOE_GROW, HOE_OFF, BUILDINGS, CROPS, ORCHARD, FISH, ITEMS, ITEM_GROUPS, itemHasKind, RECIPES, SKILLS, SKILL_ORDER, PERKS, MAX_LEVEL, xpToNext, PET_XP, WET_FOR,
  TREES, FARM_TREE, TREE_MAX_PTS, TREE_MASTERY_MARKS, treePointsFromLevels, treeNextLevelGap, PET_FAV_SNACK, BOND, PETS, PET_AFFINITY, WORKS, WORK_SUBS, FARMER_WORKS, EGG_GROWTH, HATCH_TIME, BABY_TRIPS, BABY_SPEED, REST_TIME, TRAIN, FARMER, START, PET_NAMES,
  FOOD_PRICE, UPGRADES, FISHING, SELL_RATE, LANDS, SCATTER, NEEDS, QUARRY, BUSH_PLANT, SAPLING_COST, FEATURES, TREE_STAGE, TREE_YIELD, BUSHES, ORES,
  ROCK_STONE, TOOL_ORDER, TIERS, STATIONS, recipesFor, USES, ORDERS, EXPEDITIONS, MAX_CREW, PET_LV, HIT_TIME, CHARM, HIVE,
  CRITTERS, CRITTER_ORDER, CATCH, FLOWER_COST, ROAD, isNight, PLOT_YIELD, UNLOCKS, LEGACY, unlockReq, skillUnlocks, BUILDING_XP, buildingXP, PETCARE_XP, petcareMealXP, lvEq, totalEq, gatherXpMul,
  REGROW_G, NIGHT_GROW, DAY_GROW, BEE_PER, BEE_MAX, LUCKY_MUL, STREAK, PET_BITE, pickN,
  GRADES, LUCK, MUTATION, MUTATIONS, MUTATION_ORDER, GREENHOUSE, QUICK_GROW, HARDY_WET, TWIN_G, GIANT_N, HEARTY_FOOD, GOLDEN_MUL, GLOW_XP,
  STAT_ORDER, STATS, MOOD, PLAY, TRAITS, TRAIT_POOL, SOIL,
  GH_CX, GH_GRID, GH_FIRST, GH_BAY, MASTERY, masteryNeeds, MASTERY_MARKS, WS_MADE, WS_MAX, wsSlots, wsSpeed, wsUpgrade, TRADE, TRADE_BY_ID, WAGON, WAGON_DECOR, WAGON_PARTS, LANDMARKS} from './data.js';
import {CABS, CAB, ARCADE_BONUS, newArcade, normalizeArcade, playCost, startRun, act as arcAct, step as arcStep} from './arcade.js';
import {PET_BATTLE, MOVES, HELD, movesAt} from './battle-data.js';
import {RIBBON_STALL} from './route-data.js';
import {t} from './text.js';
import {FONT} from './font.js';
import {mods as badgeMods, newBattleSave, normalizeBattleSave, validMoves} from './voyage.js';   // voyage.js also imports sim.js: only functions, used after both have loaded

export const SAVE_VERSION = 45;
export {unlockReq, skillUnlocks, cropTypeLv};
// The tutorial steps (s.tut, saved): hoe the first plot (0), pick and plant the first seed (1), mark a wild thing to clear (3), buy the first new land (4), done (5). 2 is unused (the old hoe step).
export const TUT = {HOE: 0, SEED: 1, CLEAR: 3, LAND: 4, DONE: 5};
export const cropById = Object.fromEntries([...CROPS, ...ORCHARD].map(c => [c.id, c]));   // plants of both kinds; CROPS alone is the 50 plants of the seed list and the Journal
export const fishById = Object.fromEntries(FISH.map(f => [f.id, f]));
const CS = CHUNK.size;
export {CHUNK};   // tests read the chunk size from here
const DEFAULT_RECIPE = {pot: 'petfood', bench: 'planks', cauldron: 'fert'};
const newTile = (x, z) => ({x, z, soil: false, crop: null, sign: null, order: null, b: 0, n: null, fert: 0});

export function newGame(seed) {
  const sd = (seed ?? Math.floor(Math.random() * 2 ** 31)) | 0;
  const s = {
    v: SAVE_VERSION, seed: sd, wseed: sd,   // seed = the running random numbers (changes with every roll); wseed = the world seed (never changes: chunks come from it)
    coins: START.coins, food: START.food, time: 0, nextId: 1, tut: 0, upgrades: {},
    crops: CROPS.filter(c => c.unlock === 0 && !c.rare).map(c => c.id),
    chunks: [], lands: {}, tiles: [], gh: {chunks: []}, items: {}, buildings: [], agents: [], eggs: [], eggsBought: {}, events: [],
    skills: Object.fromEntries(Object.keys(SKILLS).map(k => [k, {xp: 0}])),
    stats: {harvested: 0, earned: 0, cooked: 0, caught: 0}, orphans: {},
    tools: Object.fromEntries(TOOL_ORDER.map(t => [t, 0])), orders: [], orderT: 0, trip: null,
    found: {}, cropsFound: {}, log: {}, sell: {}, claimed: {}, kept: [], almanac: {}, cuts: [],
    arcade: newArcade(), battle: newBattleSave(),
    mastery: {seen: {}}, wagon: {c: [], gap: 0, n: 0, credit: {}},
    tree: ['start'],
  };
  addChunk(s, 0, 0, 'meadow');
  placeBuilding(s, 'house', 1, 1, true);
  // two wild things to clear on the home land (clear of the field spot near 5,5), so the tutorial's Clear step always has something to teach on
  tileAt(s, 9, 1).n = {k: 'bush', g: 1, v: SCATTER.bushKinds[0], mark: false}; tileAt(s, 1, 9).n = {k: 'rock', g: 1, v: 'stone', mark: false}; s._feat = null;
  s.agents.push(makeAgent(s, 'farmer', {x: 2, z: 3}));
  return s;
}

// Deterministic random numbers (mulberry32) kept in the save, so tests can replay a game exactly.
export function rand(s) {
  let t = (s.seed = (s.seed + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
// Dev hooks (js/dev.js; never saved, all start with _): s._rolls = queued outcomes for named rolls, s._iso = the systems that
// still run (null = all), s._evlog = every event pushed. With nothing queued, every roll uses rand(s) exactly as before.
export const SYSTEMS = ['time', 'crops', 'features', 'builds', 'stations', 'hives', 'critters', 'sprinklers', 'orders', 'wagon', 'trips', 'eggs', 'agents', 'stats', 'arcade', 'autosave'];
const gradeNum = v => { const i = typeof v === 'number' ? v : GRADES.findIndex(g => g.id === v); if (!(i >= 0 && i < GRADES.length)) throw new Error('grade: ' + GRADES.map(g => g.id).join(', ')); return i; };
const oneOf = (what, list) => v => { if (!list.includes(v)) throw new Error(what + ': ' + list.join(', ')); return v; };
const itemId = v => { if (v === 'coins' || ITEMS[v] || /^(seed|egg):/.test(v)) return v; throw new Error('loot: an item id, coins, seed:<crop> or egg:<kind>'); };
// text for scopes where a local variable t (a tile) hides the text function t()
const yumText = () => t('sim.float.yum');
const mutationText = name => t('sim.float.mutation', {name});
const luckName = (key, vars) => t(`sim.luck.${key}`, vars);

export const ROLLS = {   // name: [check/convert the value, what the next roll does]
  grade: [gradeNum, 'grade of the next planted crop: common, uncommon, rare, special (or 0-3); never above what the Farming level opens'],
  mutation: [oneOf('mutation', ['none', ...MUTATION_ORDER]), 'next mutation slot: a mutation id (it always lands) or none (it fails)'],
  fish: [oneOf('fish', [...FISH.map(f => f.id), 'treasure']), 'next cast: a fish id, or treasure'],
  critter: [oneOf('critter', CRITTER_ORDER), 'kind of the next critter that spawns'],
  net: [v => !!v, 'next net swing: true = caught, false = got away'],
  loot: [itemId, 'next balloon loot roll: an item id, coins, seed:<crop> or egg:<kind> (amount still random)'],
  order: [oneOf('order', Object.keys(ITEMS)), 'item of the next task board order'],
  bonus: [oneOf('bonus', ['none', ...ORDERS.bonusItems.map(b => b[0])]), 'bonus of the next order: an item id or none'],
  arcade: [v => { if (!(v >= 0 && v < 1)) throw new Error('arcade: a number from 0 up to (not including) 1'); return +v; }, 'next random number an arcade run draws'],
};
export function queueRoll(s, name, value, times = 1) {
  if (!ROLLS[name]) throw new Error('rolls: ' + Object.keys(ROLLS).join(', '));
  const v = ROLLS[name][0](value), q = (s._rolls || (s._rolls = {}))[name] || (s._rolls[name] = []);
  for (let i = 0; i < times; i++) q.push(v);
}
const forced = (s, name) => { const q = s._rolls && s._rolls[name]; return q && q.length ? q.shift() : undefined; };
const arcRand = s => () => { const f = forced(s, 'arcade'); return f === undefined ? rand(s) : f; };
export function setIsolation(s, on, keep = []) {   // on: only the systems in keep run; off: everything runs again
  for (const k of keep) if (!SYSTEMS.includes(k)) throw new Error('systems: ' + SYSTEMS.join(', '));
  s._iso = on ? new Set(keep) : null;
}
const pickW = (s, list, w, rng) => { const total = list.reduce((n, x) => n + w(x), 0); let r = (rng ? rng() : rand(s)) * total; for (const x of list) { if (r < w(x)) return x; r -= w(x); } return list[list.length - 1]; };

// ---------- land ----------
const key = (x, z) => x + ',' + z;
// The greenhouse inside (v34): its bays are chunks at cx >= GH_CX, in the same tile list as the farm. `inGh(x)`: is this cell (x) inside it?
export const inGh = x => x >= GH_CX * CHUNK.size;
export const chunkOf = (x, z) => [Math.floor(x / CS), Math.floor(z / CS)];
export const ownsChunk = (s, cx, cz) => { let o = s._own; if (!o || o.n !== s.chunks.length) o = s._own = {n: s.chunks.length, set: new Set(s.chunks)}; return o.set.has(key(cx, cz)); };
function index(s) { s.tidx = new Map(s.tiles.map(t => [key(t.x, t.z), t])); dirty(s); }
export const tileAt = (s, x, z) => (s.tidx || index(s) || s.tidx).get(key(x, z)) || null;
// caches rebuilt on demand (never saved): plots, feature cells, and which open cells connect to which
function dirty(s) { s._soil = null; s._feat = null; blockChanged(s); }
// something started or stopped blocking: walkers find their routes again (_brev), reachability is worked out afresh
// (x, z) = the cell that changed: only its chunk of the walk grid is rebuilt, and reachability is kept (trees and rocks keep a cell
// apart, so one new block never walls an area in). No cell: everything is rebuilt and reachability is worked out afresh.
export function blockChanged(s, x, z) { s._brev = (s._brev | 0) + 1; if (x === undefined) s._comp = null; gridDirty(s, x, z); }
// a path came or went: routes again, reachability is the same
function roadChanged(s, x, z) { s._brev = (s._brev | 0) + 1; gridDirty(s, x, z); }
// a building came, went, moved or turned: buildings never block walking (see blocked()), so reachability stays; every chunk the
// footprint touches (the old spot too, as {x, z, fw, fd}, when it moved or turned) is marked, so nothing stale is left anywhere.
function areaChanged(s, ...areas) {
  s._brev = (s._brev | 0) + 1;
  for (const a of areas) for (let cx = Math.floor(a.x / CS); cx <= Math.floor((a.x + a.fw - 1) / CS); cx++)
    for (let cz = Math.floor(a.z / CS); cz <= Math.floor((a.z + a.fd - 1) / CS); cz++) gridDirty(s, cx * CS, cz * CS);
}
function gridDirty(s, x, z) {
  const g = s._grid; if (!g) return;
  if (x === undefined) g.all = true; else (g.dirty || (g.dirty = new Set())).add(Math.floor(x / CS) + ',' + Math.floor(z / CS));
}
// Soil comes in plots: 2x2 cells whose north-west cell (the origin) can be any cell (v33; before that, only even cells). All 4 cells
// are soil; each knows its corner in its plot, t.po (0..3: bit 0 = one cell east of the origin, bit 1 = one cell south). A soil cell
// with no po is on the old even grid (po from its coordinates). The plot's crop, sign, fertilizer and reservation live on its origin.
export const poOf = t => t.po === undefined ? (t.x & 1) | ((t.z & 1) << 1) : t.po;
// the origin cell of the plot that covers cell x, z (null: no soil there)
export const plotAt = (s, x, z) => { const c = tileAt(s, x, z); if (!c || !c.soil) return null; const po = poOf(c); return po ? tileAt(s, x - (po & 1), z - (po >> 1)) : c; };
// the 4 cells of the plot whose origin is x, z (a cell is null where the land is not bought)
export const plotCells = (s, x, z) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => tileAt(s, x + i, z + j));
export const plots = s => s._soil || (s._soil = s.tiles.filter(t => t.soil && !poOf(t)));   // every plot, the greenhouse's too (they grow and are drawn)
// the plots of the farm island only: workers and critters never go inside the greenhouse (the list keeps its identity while `plots` does, so zone caches stay valid)
export const farmPlots = s => { const all = plots(s); return s._soilF && s._soilF.src === all ? s._soilF.list : (s._soilF = {src: all, list: all.filter(t => !inGh(t.x))}).list; };
// make (soil = true) or unmake (false) the 4 cells of the plot at x, z; the origin must be passed in as cells[0]
const setPlotSoil = (cells, on) => cells.forEach((c, k) => { c.soil = on; if (on) c.po = k; else delete c.po; });   // cells = plotCells(s, x, z)
// grass that may become part of a plot (a road, a building, a tree, rock or bush, or stone land can't; wild flowers are tilled over)
// "free grass": no building, plot, path or feature on it, or only a wild flower. Every tool puts wild flowers under (flowersUnder), so a flower never blocks a placement.
export const grassOpen = t => !!t && !t.soil && !t.b && !t.road && (!t.n || t.n.k === 'flower');
const tillable = (s, t) => grassOpen(t);
// removes the wild flowers on these cells (a placement, a path, the hoe or a Clear click went over them); the one place that does it
export function flowersUnder(s, cells) {
  for (const c of cells) if (c && c.n && c.n.k === 'flower') { c.n = null; s._feat = null; ev(s, {type: 'feat', x: c.x, z: c.z}); }
}
export const canTill = (s, x, z) => plotCells(s, x, z).every(t => tillable(s, t));
export const featTiles = s => s._feat || featBuild(s);
// the cells of a new chunk go on the end of s.tiles, in the order x, then z (cell i of a chunk = (x - cx * CS) * CS + (z - cz * CS)); the index is kept in step
function addCells(s, cx, cz) {
  const ix = s.tidx;
  for (let x = cx * CS; x < cx * CS + CS; x++) for (let z = cz * CS; z < cz * CS + CS; z++) { const t = newTile(x, z); s.tiles.push(t); if (ix) ix.set(key(x, z), t); }
  if (ix) dirty(s); else index(s);
}
function addChunk(s, cx, cz, land) {
  s.chunks.push(key(cx, cz)); s.lands[key(cx, cz)] = land;
  addCells(s, cx, cz);
}
// one land type since v1.24: every chunk is meadow (the s.lands table stays in the save, all 'meadow')
export const landOf = (s, x, z) => s.lands[key(...chunkOf(x, z))] || 'meadow';
export const chunkLand = (s, cx, cz) => s.lands[key(cx, cz)] || 'meadow';
// why a chunk can't be bought yet: always null now (land opens as a whole by its Farming level, see isUnlocked 'build:land')
export const chunkLock = (s, cx, cz) => null;
// Land next to yours is for sale, with no limit on the size of the farm (the old 7x7 chunk cap went in save v32).
export function buyableChunks(s) {
  const out = [];
  if (!isUnlocked(s, 'build:land')) return out;
  const seen = new Set();
  for (const k of s.chunks) {
    const [cx, cz] = k.split(',').map(Number);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz, nk = key(nx, nz);
      if (seen.has(nk) || ownsChunk(s, nx, nz)) continue;
      seen.add(nk); out.push([nx, nz]);
    }
  }
  return out;
}
// the price of the next chunk: it depends on how many chunks you own (CHUNK.price in data.js), the same for every chunk for sale
export const chunkCost = s => ({coins: CHUNK.price(s.chunks.length)});
export function buyChunk(s, cx, cz) {
  if (!isUnlocked(s, 'build:land') || !buyableChunks(s).some(c => c[0] === cx && c[1] === cz) || chunkLock(s, cx, cz) || !pay(s, chunkCost(s))) return false;
  addChunk(s, cx, cz, 'meadow'); applySeed(s, cx, cz); ev(s, {type: 'ground'}); return true;
}
// ---------- the greenhouse's bays (v34) ----------
// s.gh.chunks = the bays you own as chunk keys (cx >= GH_CX). The first one comes when the Greenhouse is finished (or at once for an old save that has one).
export const ghOpen = s => s.buildings.some(b => b.kind === 'greenhouse' && !b.build);
export const ghOwns = (s, cx, cz) => s.gh.chunks.includes(key(cx, cz));
const ghCell = (cx, cz) => cx >= GH_CX && cx < GH_CX + GH_GRID && cz >= 0 && cz < GH_GRID;
function ghAddBay(s, cx, cz) { s.gh.chunks.push(key(cx, cz)); addCells(s, cx, cz); s._ghb = null; }
export function ghEnsure(s) { if (ghOpen(s) && !s.gh.chunks.length) { ghAddBay(s, GH_FIRST[0], GH_FIRST[1]); return true; } return false; }
// bays you can buy: the free cells of the 3x3 grid next to a bay you own
export function ghBuyable(s) {
  if (!ghOpen(s)) return [];
  const out = [], seen = new Set();
  for (const k of s.gh.chunks) {
    const [cx, cz] = k.split(',').map(Number);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz, nk = key(nx, nz);
      if (seen.has(nk) || !ghCell(nx, nz) || ghOwns(s, nx, nz)) continue;
      seen.add(nk); out.push([nx, nz]);
    }
  }
  return out;
}
// the price of the next bay: k = bays bought after the first
export const ghBayCost = s => { const k = Math.max(0, s.gh.chunks.length - 1); return {coins: GH_BAY.coins(k), items: GH_BAY.items(k)}; };
export function buyBay(s, cx, cz) {
  if (!ghBuyable(s).some(c => c[0] === cx && c[1] === cz) || !pay(s, ghBayCost(s))) return false;
  ghAddBay(s, cx, cz); ev(s, {type: 'ground'}); return true;
}
// the greenhouse's bounds in cells [x0, z0, x1, z1] (x1, z1 exclusive), for the camera
export function ghBounds(s) {
  let [x0, z0, x1, z1] = [1e9, 1e9, -1e9, -1e9];
  for (const k of s.gh.chunks) { const [cx, cz] = k.split(',').map(Number); x0 = Math.min(x0, cx * CS); z0 = Math.min(z0, cz * CS); x1 = Math.max(x1, cx * CS + CS); z1 = Math.max(z1, cz * CS + CS); }
  return s.gh.chunks.length ? [x0, z0, x1, z1] : [GH_FIRST[0] * CS, GH_FIRST[1] * CS, GH_FIRST[0] * CS + CS, GH_FIRST[1] * CS + CS];
}
// owned land bounds in cells: [x0, z0, x1, z1] (x1, z1 exclusive). Chunks only get added: a longer list extends the old bounds.
export function bounds(s) {
  const m = s._bnd, n = s.chunks.length; if (m && m.n === n && m.last === s.chunks[n - 1]) return m.b;
  let [x0, z0, x1, z1] = m && m.n < n && s.chunks[m.n - 1] === m.last ? m.b : [1e9, 1e9, -1e9, -1e9];
  for (let i = m && m.n < n && s.chunks[m.n - 1] === m.last ? m.n : 0; i < n; i++) { const [cx, cz] = s.chunks[i].split(',').map(Number); x0 = Math.min(x0, cx * CS); z0 = Math.min(z0, cz * CS); x1 = Math.max(x1, cx * CS + CS); z1 = Math.max(z1, cz * CS + CS); }
  const b = [x0, z0, x1, z1]; s._bnd = {n, last: s.chunks[n - 1], b}; return b;
}
// every owned chunk with its cell bounds, for a land map: [{cx, cz, x0, z0, x1, z1}] (x1, z1 exclusive), in the order the chunks were bought
export const ownedChunks = s => s.chunks.map(k => { const [cx, cz] = k.split(',').map(Number); return {cx, cz, x0: cx * CS, z0: cz * CS, x1: cx * CS + CS, z1: cz * CS + CS}; });

// ---------- natural features (t.n = {k, g, v, mark, o}) ----------
// k kind, g growth 0-1, v variant (bush kind, a rock's ore, a tree's look), mark = marked for work, o = a rare pick.
const canBlock = t => !!(t && t.n && FEATURES[t.n.k] && FEATURES[t.n.k].block);
const blocksNow = n => n.k === 'tree' ? n.g >= TREE_STAGE[1] : n.k === 'rock' ? n.g >= 1 : false;
// a cell nobody can walk through: a grown tree, a rock (and no land at all). Buildings don't block: walkers pass
// through and past them (owner call, v1.3), so no building can ever wall anything in.
export const blocked = t => !t || !!(t.n && blocksNow(t.n));
export const treeStage = n => n.g < TREE_STAGE[0] ? 0 : n.g < TREE_STAGE[1] ? 1 : n.g < 1 ? 2 : 3;
export const featStage = n => n.k === 'tree' ? treeStage(n) : n.k === 'rock' ? (n.g >= 1 ? 1 : 0) : n.g >= 1 ? 1 : 0;
// room for a tree or rock: no building, tree or rock on it or on any of the 8 cells around it
function roomFor(s, x, z, self) {
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const t = tileAt(s, x + dx, z + dz); if (!t) continue;
    if (t.b || (t !== self && canBlock(t))) return false;
  }
  return true;
}
// ---------- trees take up 2x2 cells (Binaya, 2026-11-30) ----------
// A tree's data lives on ONE cell, its origin (the north-west corner of its window). The 3 other cells share the same object in t.n and have
// t.nc = 1..3 (bit 0 = one cell east of the origin, bit 1 = one south, like a plot's po). So every "is this cell used / blocked" check sees all
// 4 cells with no change. t.nc and the shared object are runtime only: never saved, rebuilt on load (settleTrees) and on every chunk seed.
const TREE_WIN = [[0, 0], [1, 0], [0, 1], [1, 1]];
export const treeCells = (s, t) => TREE_WIN.map(([i, j]) => tileAt(s, t.x + i, t.z + j));   // the 4 cells of the window whose origin is t (null where there is no land)
export const featTile = (s, t) => t && t.nc ? tileAt(s, t.x - (t.nc & 1), t.z - (t.nc >> 1)) || t : t;   // the origin cell of the feature on t (t itself when t is not a cover cell)
// puts the tree n on its window (origin t) and sets the cover on the 3 other cells; the caller has checked that it fits
export function putTree(s, t, n) {
  t.n = n; delete t.nc;
  TREE_WIN.forEach(([i, j], k) => { if (!k) return; const c = tileAt(s, t.x + i, t.z + j); if (c) { c.n = n; c.nc = k; } });
  s._feat = null;
}
// the 4 cells of a window can hold a tree: land, free of buildings, soil, paths, signs and crops, and of any feature but n itself
// (a wild flower does not count: the caller removes it with flowersUnder; lenient: a wild bush does not count either, the tree wins; used when old saves are settled)
const winFree = (s, t, n, lenient) => treeCells(s, t).every(c => c && !c.b && !c.soil && !c.road && !c.sign && !c.crop && !c.res && !inGh(c.x) && (!c.n || c.n === n || c.n.k === 'flower' || (lenient && c.n.k === 'bush')));
export const treeFits = (s, t) => !!t && winFree(s, t, null, false) && roomFor(s, t.x, t.z, t);
// something started or stopped blocking on a tree's window (or on one cell): routes and reachability are worked out again
function blockFeat(s, t) { for (const c of t.n && t.n.k === 'tree' ? treeCells(s, t) : [t]) if (c) blockChanged(s, c.x, c.z); }
// removes the feature on t (any cell of it); a tree also frees its 3 cover cells
export function clearFeat(s, t) {
  t = featTile(s, t); if (!t || !t.n) return;
  const n = t.n, cells = n.k === 'tree' ? treeCells(s, t) : [t];
  for (const c of cells) if (c && c.n === n) { c.n = null; delete c.nc; }
  s._feat = null; for (const c of cells) if (c) blockChanged(s, c.x, c.z);
}
const occupiedF = (s, t) => (t.n && t.n.k === 'tree' ? treeCells(s, t).some(c => c && occupied(s, c)) : occupied(s, t)) || !!t.res;   // anyone on the feature's cells (or on the way to work it)
// Settles every tree onto its 2x2 window (every load, and every bought chunk): the cover is set where the window fits (a wild bush or flower
// on it is removed); else the first of the other 3 windows that contain the tree's cell; else the tree goes and one sapling is refunded.
export function settleTrees(s, tiles = s.tiles) {
  let any = false;
  for (const t of tiles) {
    if (!t.n || t.n.k !== 'tree' || t.nc) continue;
    const n = t.n;
    for (const c of treeCells(s, t)) if (c && c !== t && c.n === n) { c.n = null; delete c.nc; }   // (idempotent: start from a bare origin)
    const home = [[0, 0], [-1, 0], [0, -1], [-1, -1]].map(([dx, dz]) => tileAt(s, t.x + dx, t.z + dz)).find(a => a && winFree(s, a, n, true));
    t.n = null;
    if (home) { for (const c of treeCells(s, home)) if (c && c.n && c.n !== n) c.n = null; putTree(s, home, n); }
    else s.items.sapling = (s.items.sapling | 0) + 1;
    any = true;
  }
  if (any) dirty(s);
}
// What a rock holds: a roll of ORES by Mining level (or by `lv`, for the seeded scatter, so a chunk never depends on the player).
// oreMul multiplies the weight of every ore but stone (the Quarry's upgrade levels); rng = a seeded generator instead of the game's.
function rollOre(s, oreMul = 1, rng, lv = levelOf(s, 'mining'), pure = false) {
  const less = pure ? 0 : 0.04 * s.tools.pick + (hasPerk(s, 'mining', 1) ? 0.25 : 0);   // pure: the seeded scatter never depends on the player's tools
  return pickW(s, ORES.filter(o => o.lvl <= lv), o => o.id === 'stone' ? o.w * Math.max(0.2, 1 - less) : o.w * oreMul, rng).id;
}
// Puts `list` = [[feature, variant or null, how many], ...] on a chunk's free cells (shuffled with rng, default the game's
// generator). Trees and rocks keep a cell apart (roomFor). Also used by the tests to stock a chunk.
// inner (the seeded scatter): trees and rocks stay off the chunk's outer ring of cells, so a chunk never depends on its neighbours
// (two blockers in different chunks are always at least 3 cells apart) and the seed alone makes the chunk.
export function spawnFeatures(s, cx, cz, list, rng = () => rand(s), inner = false) {
  const cells = [];
  for (let x = 0; x < CS; x++) for (let z = 0; z < CS; z++) cells.push(tileAt(s, cx * CS + x, cz * CS + z));
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const rim = t => { const lx = t.x - cx * CS, lz = t.z - cz * CS; return lx < 1 || lz < 1 || lx > CS - 2 || lz > CS - 2; };
  const trees = [];
  for (const [k, v, n] of list) {
    let left = n;
    for (const t of cells) {
      if (left <= 0) break;
      if (t.n || t.b || t.soil || t.road || (FEATURES[k].block && (!roomFor(s, t.x, t.z, t) || (inner && rim(t))))) continue;
      if (k === 'tree' && !inner && !winFree(s, t, null, false)) continue;   // (outside the seeded scatter a tree only goes where its whole 2x2 window is free; the scatter keeps the exact old placement)
      t.n = k === 'tree' ? {k, g: 1, v: Math.floor(rng() * 5), mark: false}
        : k === 'rock' ? {k, g: 1, v: rollOre(s, 1, rng, 6, inner), mark: false}
        : k === 'bush' ? {k, g: rng(), v: v || SCATTER.bushKinds[Math.floor(rng() * SCATTER.bushKinds.length)], mark: false}
        : {k, g: 1, v: v || Math.floor(rng() * 4), mark: false};
      if (k === 'tree') trees.push(t);
      left--;
    }
  }
  // the 2x2 cover of the trees goes on last (earlier, it would change where the rocks land): a bush or flower on it is removed, the tree wins;
  // a tree whose window does not fit (only outside the seeded scatter, which keeps the window inside the chunk) is skipped
  for (const t of trees) {
    const win = treeCells(s, t);
    if (win.some((c, i) => !c || c.b || c.soil || c.road || (i && c.n && FEATURES[c.n.k].block))) { t.n = null; continue; }
    for (const c of win) if (c !== t) c.n = null;
    putTree(s, t, t.n);
  }
  dirty(s);
}
// A seeded generator for one chunk: a hash of the farm seed and the chunk, so a chunk always looks the same.
function chunkRng(s, cx, cz) {
  let h = (s.wseed | 0) ^ 0x5bd1e995; for (const v of [cx, cz]) { h = Math.imul(h ^ (v + 0x9e3779b9), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; }
  return () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), h | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// The content of a new chunk (v1.24): 1-4 trees, 0-2 rocks, 0-2 bushes, 3-8 flowers, and about 1 chunk in 6 a find on top (a rock
// outcrop, an old grove, a flower patch, or one mature old orchard plant of tier 1-3). Returns the find's name or null.
export function scatterChunk(s, cx, cz) {
  const rng = chunkRng(s, cx, cz), span = ([a, b]) => a + Math.floor(rng() * (b - a + 1));
  let find = null, plus = {};
  if (rng() < SCATTER.find) { const names = Object.keys(SCATTER.finds); find = names[Math.floor(rng() * names.length)]; plus = SCATTER.finds[find]; }
  if (find === 'orchard') {   // one old orchard plant on a free 2x2 of even cells (a plot's cells; the grass shows, no dirt)
    const anchors = []; for (let x = 0; x < CS; x += 2) for (let z = 0; z < CS; z += 2) anchors.push([cx * CS + x, cz * CS + z]);
    for (let i = anchors.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [anchors[i], anchors[j]] = [anchors[j], anchors[i]]; }
    const tier = span(SCATTER.orchardTier), C = ORCHARD[tier - 1];
    const a = anchors.find(([x, z]) => [0, 1].every(i => [0, 1].every(j => { const t = tileAt(s, x + i, z + j); return t && !t.b && !t.n && !t.soil; })));
    if (a) {
      const cells = plotCells(s, a[0], a[1]); setPlotSoil(cells, true); for (const t of cells) { t.gr = true; t.sl = 0; }
      tileAt(s, a[0], a[1]).crop = {id: C.id, g: 1, wet: 0, q: 0, m: [], r: 0, f: rng()};
      s._soil = null;
    } else find = null;
  }
  const n = k => [k, null, span(plus[k] || SCATTER[k])];   // a find replaces the usual count of what it holds
  spawnFeatures(s, cx, cz, [n('tree'), n('rock'), n('bush'), n('flower')], rng, true);
  return find;
}
// ---------- seeded chunks and the sparse save (v32) ----------
// A chunk's first content comes from the world seed (s.wseed) and its key alone (scatterChunk above; the home chunk 0,0 starts empty).
// genSeed makes it on a scratch game of one chunk and returns what it made as Map(cell i -> {n, soil, gr, sl, crop}). The save keeps only
// the cells that differ from it (sparseCells); loading makes the chunk again, then applies the differences (expandChunk).
const cellI = (t, cx, cz) => (t.x - cx * CS) * CS + (t.z - cz * CS);
function genSeed(wseed, cx, cz) {
  const m = new Map(); if ((!cx && !cz) || cx >= GH_CX) return m;   // the home chunk and the greenhouse bays start empty
  const sc = {seed: wseed, wseed, tiles: [], chunks: [], lands: {}, tools: {pick: 0}, skills: {mining: {xp: 0}}, buildings: [], agents: []};
  addChunk(sc, cx, cz, 'meadow'); scatterChunk(sc, cx, cz);
  for (const t of sc.tiles) if ((t.n && !t.nc) || t.soil) m.set(cellI(t, cx, cz), {n: t.n && !t.nc ? {...t.n} : null, soil: t.soil, gr: !!t.gr, sl: t.sl | 0, crop: t.crop && JSON.parse(JSON.stringify(t.crop))});   // a tree's cover cells hold no feature of their own: the cover is made again on load
  return m;
}
const seedOf = (s, cx, cz) => { const sm = s._seed || (s._seed = new Map()), k = key(cx, cz); let m = sm.get(k); if (!m) { m = genSeed(s.wseed, cx, cz); sm.set(k, m); } return m; };
function putSeed(t, c) {
  if (c.n) t.n = {...c.n};
  if (c.soil) { t.soil = true; if (c.gr) t.gr = true; t.sl = c.sl; }
  if (c.crop) t.crop = JSON.parse(JSON.stringify(c.crop));
}
// a bought chunk: its cells (just added at the end of s.tiles) get the seeded content
function applySeed(s, cx, cz, cover = true) {   // cover = false while loading: the saved differences come first, then settleTrees covers every tree
  const m = seedOf(s, cx, cz), base = s.tiles.length - CS * CS;
  for (const [i, c] of m) putSeed(s.tiles[base + i], c);
  if (cover) settleTrees(s, s.tiles.slice(base));
  dirty(s);
}
const round6 = g => Math.round(g * 1e6) / 1e6;
const featKey = (s, n) => n ? n.k + '|' + round6(featG(s, n)) + '|' + n.v + '|' + (n.mark ? 1 : 0) + (n.clr ? 'c' : '') + '|' + (n.o || '') : '';
const cropKey = c => c ? JSON.stringify([c.id, round6(c.g), c.wet, c.q | 0, c.m || [], c.r | 0, c.f === undefined ? null : c.f, c.tw | 0, c.hv | 0]) : '';
const cellUsed = t => t.soil || (t.n && !t.nc) || t.crop || t.sign || t.road || t.fert || t.gr || t.lg || t.sl;
// the differences of one cell from its seeded content (sd, or undefined = a plain cell), or null when there are none
function cellDiff(s, t, sd) {
  let d = null; const set = (k, v) => { (d || (d = {}))[k] = v; };
  if (!!t.soil !== !!(sd && sd.soil)) set('soil', !!t.soil);
  if (!!t.gr !== !!(sd && sd.gr)) set('gr', !!t.gr);
  if (t.soil && poOf(t) !== ((t.x & 1) | ((t.z & 1) << 1))) set('po', poOf(t));   // the corner of its plot, saved only when it is not the old even grid's (v33)
  if ((t.sl | 0) !== ((sd && sd.sl) | 0)) set('sl', t.sl | 0);
  if (t.road) set('road', true);
  if (t.lg) set('lg', t.lg | 0);
  if (t.fert) set('fert', t.fert | 0);
  if (t.sign) set('sign', t.sign);
  const tn = t.nc ? null : t.n;   // a tree's cover cells are runtime only (never saved)
  if (featKey(s, tn) !== featKey(s, sd && sd.n)) set('n', tn ? featOut(s, tn) : null);
  if (cropKey(t.crop) !== cropKey(sd && sd.crop)) { if (t.crop) { const c = {...t.crop}; for (const k in c) if (k[0] === '_') delete c[k]; set('crop', c); } else set('crop', null); }
  return d;
}
// {"cx,cz": [[cell i, differences], ...]} for every cell of the farm that is not just what the seed made
function sparseCells(s) {
  const out = {}; let ck = '', seed = null, lcx = NaN, lcz = NaN;
  for (const t of s.tiles) {
    const cx = Math.floor(t.x / CS), cz = Math.floor(t.z / CS);
    if (cx !== lcx || cz !== lcz) { lcx = cx; lcz = cz; ck = key(cx, cz); seed = seedOf(s, cx, cz); }
    const sd = seed.get(cellI(t, cx, cz));
    if (!sd && !cellUsed(t)) continue;
    const d = cellDiff(s, t, sd); if (d) (out[ck] || (out[ck] = [])).push([cellI(t, cx, cz), d]);
  }
  return out;
}
// loading: the chunk's cells are made, get their seeded content, then the saved differences (a bad entry is skipped)
function expandChunk(s, cx, cz, list) {
  addCells(s, cx, cz); applySeed(s, cx, cz, false);
  const base = s.tiles.length - CS * CS;
  for (const e of Array.isArray(list) ? list : []) {
    if (!Array.isArray(e) || !Number.isInteger(e[0]) || e[0] < 0 || e[0] >= CS * CS || !e[1] || typeof e[1] !== 'object') continue;
    const t = s.tiles[base + e[0]], d = e[1];
    for (const k in d) {
      const v = d[k];
      if (k === 'soil') t.soil = !!v; else if (k === 'gr') { if (v) t.gr = true; else delete t.gr; } else if (k === 'road') { if (v) t.road = true; }
      else if (k === 'sl' || k === 'lg' || k === 'fert') t[k] = Number.isFinite(v) ? v : 0;
      else if (k === 'po') { if (v === 1 || v === 2 || v === 3 || v === 0) t.po = v; }
      else if (k === 'sign') t.sign = typeof v === 'string' ? v : null;
      else if (k === 'n' || k === 'crop') t[k] = v && typeof v === 'object' ? v : null;
    }
  }
}
const occupied = (s, t) => s.agents.some(a => a.mode !== 'away' && Math.floor(a.x) === t.x && Math.floor(a.z) === t.z);
// ---------- "ready at" growth of trees, stumps, rocks and bushes (v32) ----------
// Nothing ticks per feature. A growing feature has a plan s._fr.get(n) = {r, pg}: r = the sim time its growth reaches 1 (its "ready
// at" time, worked out from n.g and its grow time: the rate never changes), pg = the n.g the game wrote last. s._due is a min-heap of
// the next stage of each plan: a tree's sapling, young and full stages (TREE_STAGE) and the one stage of a rock or bush. step() only
// handles the events that are due, so its cost does not grow with the land. n.g is exact at every stage and when saved; between two
// stages it keeps the value of the last one (everything that reads a feature reads its stage), featG(s, n) is the exact value now.
// A feature that someone else wrote n.g on (a test, a dev tool: n.g is not pg) is planned again from the value it was given.
const growOf = n => n.k === 'bush' ? (BUSHES[n.v] || {}).grow : FEATURES[n.k] && FEATURES[n.k].grow;
export function featG(s, n) {
  const p = s._fr && s._fr.get(n); if (!p || p.pg !== n.g || p.hold) return n.g;
  return Math.min(1, Math.max(n.g, 1 - (p.r - s.time) / growOf(n)));
}
function featOut(s, n) { const o = {...n}; for (const k in o) if (k[0] === '_') delete o[k]; o.g = round6(featG(s, n)); o.clr = !!n.clr; return o; }
function duePush(s, e) {
  const h = s._due || (s._due = []); e.q = s._dq = (s._dq | 0) + 1;
  let i = h.length; h.push(e);
  while (i > 0) { const p = (i - 1) >> 1; if (h[p].t < e.t || (h[p].t === e.t && h[p].q < e.q)) break; h[i] = h[p]; i = p; }
  h[i] = e;
}
function duePop(h) {
  const top = h[0], last = h.pop(); if (!h.length) return top;
  let i = 0; const n = h.length;
  for (;;) {
    let c = 2 * i + 1; if (c >= n) break;
    if (c + 1 < n && (h[c + 1].t < h[c].t || (h[c + 1].t === h[c].t && h[c + 1].q < h[c].q))) c++;
    if (last.t < h[c].t || (last.t === h[c].t && last.q < h[c].q)) break;
    h[i] = h[c]; i = c;
  }
  h[i] = last; return top;
}
function featNext(s, t, n, p) {   // the next stage of a plan (an event of an older plan of the same feature is ignored: its plan id i is not p.i)
  const th = n.k === 'tree' ? (n.g < TREE_STAGE[0] ? TREE_STAGE[0] : n.g < TREE_STAGE[1] ? TREE_STAGE[1] : 1) : 1;
  duePush(s, {t: p.r - (1 - th) * growOf(n), tile: t, n, th, i: p.i});
}
// plan (or end the plan of) the feature on tile t from its n.g now
function featPlan(s, t) {
  const n = t.n, fr = s._fr || (s._fr = new Map());
  if (!n || !(n.g < 1) || n.k === 'flower' || !growOf(n) || (Array.isArray(n.lf) && n.lf.length)) { if (n) fr.delete(n); return; }
  const p = {r: s.time + (1 - n.g) * growOf(n), pg: n.g, i: (s._pi = (s._pi | 0) + 1)}; fr.set(n, p); featNext(s, t, n, p);
}
// the list of feature cells (cached), and a plan for every growing one that has none yet; plans of features that are gone are dropped
function featBuild(s) {
  const list = s._feat = s.tiles.filter(t => t.n && !t.nc), fr = s._fr || (s._fr = new Map());
  for (const t of list) if (!fr.has(t.n)) featPlan(s, t);
  if (fr.size > list.length) { const live = new Set(list.map(t => t.n)); for (const n of fr.keys()) if (!live.has(n)) fr.delete(n); }
  return list;
}
function featDue(s, e) {
  const {tile: t, n} = e, p = s._fr && s._fr.get(n);
  if (!p || t.n !== n || e.i !== p.i) return;
  if (n.g !== p.pg) { featPlan(s, t); return; }
  const was = featStage(n), wasBlock = blocksNow(n);
  n.g = e.th;
  // a tree or rock only closes over its cell when nobody stands there or is on the way: it waits, and tries again at the next step
  if (!wasBlock && blocksNow(n) && occupiedF(s, t)) {
    n.g = n.k === 'rock' ? 0.999 : TREE_STAGE[1] - 0.001; p.pg = n.g; p.hold = true;
    duePush(s, {t: s.time + 1e-6, tile: t, n, th: e.th, i: p.i}); return;
  }
  p.hold = false; p.pg = n.g;
  if (n.g >= 1) {
    s._fr.delete(n);
    if (n.k === 'rock') n.v = rollOre(s);
    if (n.k === 'bush') { const r = BUSHES[n.v].rare; n.o = r && levelOf(s, 'foraging') >= r.lvl && rand(s) < r.chance ? r.item : null; }
  } else featNext(s, t, n, p);
  if (blocksNow(n) !== wasBlock) blockFeat(s, t);
  if (featStage(n) !== was) ev(s, {type: 'feat', x: t.x, z: t.z});
}
function featStep(s) {
  if (!s._feat) featBuild(s);
  const h = s._due; let guard = 0; while (h && h.length && h[0].t <= s.time && guard++ < 2000) featDue(s, duePop(h));
}
// mark or unmark a tree (axe) or rock (pick) for work; marks stay, so a marked grove keeps giving
export function markTile(s, t, tool, on) {
  const k = tool === 'axe' ? 'tree' : tool === 'pick' ? 'rock' : null;
  t = featTile(s, t);
  if (!toolUnlocked(s, tool) || !t || !t.n || t.n.k !== k || t.n.mark === !!on) return false;
  t.n.mark = !!on; if (on) t.n.clr = false; ev(s, {type: 'feat', x: t.x, z: t.z}); return true;
}
// mark or unmark a wild thing (tree of any stage, rock or rubble, bush; never a flower: the Clear tool removes flowers at once) to be cleared by the farmer or a pet. A mark replaces an axe or pick mark.
// An unmark is refused while a worker is on its way to it (t.res).
export const markClearProblem = (s, t, on) => { t = featTile(s, t); return !toolUnlocked(s, 'clear') || !t || !t.n || !FEATURES[t.n.k] || t.n.k === 'flower' || !!t.n.clr === !!on || (!on && t.res) ? 'here' : null; };   // markClear and the hover cursor both ask this
export function markClear(s, t, on) {
  if (markClearProblem(s, t, on)) return false;
  t = featTile(s, t);
  t.n.clr = !!on; if (on) t.n.mark = false; ev(s, {type: 'feat', x: t.x, z: t.z}); return true;
}

// which open cells connect: a worker only takes jobs it can walk to. Returns a Map cell -> area id, with .n = how
// many separate areas. Trees and rocks keep a cell apart (roomFor), so in practice the farm is one area.
function areas(s) {
  const m = new Map(), shut = blocked; let id = 0;
  for (const t of s.tiles) {
    if (shut(t) || m.has(key(t.x, t.z))) continue;
    id++; const q = [t]; m.set(key(t.x, t.z), id);
    for (let i = 0; i < q.length; i++) {
      const {x, z} = q[i];
      for (const [dx, dz] of DIR8) {
        const nx = x + dx, nz = z + dz, k = key(nx, nz), u = tileAt(s, nx, nz);
        if (m.has(k) || !u || shut(u)) continue;
        if (dx && dz) { const p = tileAt(s, x + dx, z), q2 = tileAt(s, x, z + dz); if (!p || shut(p) || !q2 || shut(q2)) continue; }
        m.set(k, id); q.push(u);
      }
    }
  }
  m.n = id; return m;
}
const comps = s => s._comp || (s._comp = areas(s));
const compAt = (s, x, z) => comps(s).get(key(Math.floor(x), Math.floor(z)));
function canReach(s, a, x, z) { const ca = compAt(s, a.x, a.z), cb = compAt(s, x, z); return ca === undefined || cb === undefined || ca === cb; }
// where to stand to work a tree or rock: the nearest open cell beside it that the worker can reach
// (a tree is 2x2: the 8 cells along its 4 sides, 2 per side; a rock has its 4 side cells)
function standBeside(s, a, t) {
  let best = null, bd = 1e9; const w = t.n && t.n.k === 'tree' ? 2 : 1;
  for (let i = 0; i < w; i++) for (const [dx, dz, x, z] of [[0, 1, t.x + i, t.z + w], [1, 0, t.x + w, t.z + i], [-1, 0, t.x - 1, t.z + i], [0, -1, t.x + i, t.z - 1]]) {
    const u = tileAt(s, x, z); if (blocked(u) || !canReach(s, a, u.x + 0.5, u.z + 0.5)) continue;
    const px = u.x + 0.5 - dx * 0.25, pz = u.z + 0.5 - dz * 0.25, d = Math.hypot(px - a.x, pz - a.z);
    if (d < bd) { bd = d; best = [px, pz]; }
  }
  return best;
}

// ---------- skills ----------
// level and progress inside it: [level, xp into it, xp it needs] (need = 0 at the cap)
export function levelInfo(s, skill) {
  let xp = (s.skills[skill] || {xp: 0}).xp, L = 1;
  while (L < MAX_LEVEL && xp >= xpToNext(L)) { xp -= xpToNext(L); L++; }
  return L >= MAX_LEVEL ? [L, 0, 0] : [L, xp, xpToNext(L)];
}
// (cached per skill XP: isUnlocked reads levels many times a frame)
export const levelOf = (s, skill) => {
  const xp = (s.skills[skill] || {xp: 0}).xp, c = s._lvc || (s._lvc = {}), e = c[skill];
  if (e && e[0] === xp) return e[1];
  const L = levelInfo(s, skill)[0]; c[skill] = [xp, L]; return L;
};
export const hasPerk = (s, skill, i) => levelOf(s, skill) >= PERKS[skill][i][0];
// Seed Shed: plots remember their crop and workers replant them. Seed saver (Farming perk 0): seeds cost 25% less.
export const canReplant = s => readyOf(s, 'shed').length > 0;
export const seedCost = (s, c) => !c.seed ? c.seed : Math.round(c.seed * (hasPerk(s, 'farming', 0) ? 0.75 : 1) * (masteryPerk(s, 'seeds') ? MASTERY.seeds : 1));
// ---------- skill unlocks (UNLOCKS in data.js): every id needs a level in ONE skill (rarely a second one) ----------
// Ids not listed in UNLOCKS are open from the start. A save also keeps `s.kept`: the ids it had open under the old Farm level
// (migration 38), which stay open whatever the skills say. There is no overall level: totalLevel is shown only, and prices the arcade.
const keptHas = (s, id) => {
  if (!s.kept || !s.kept.length) return false;
  let c = s._ks; if (!c || c.a !== s.kept || c.n !== s.kept.length) c = s._ks = {a: s.kept, n: s.kept.length, set: new Set(s.kept)};
  return c.set.has(id);
};
// a skill is open when farming (always) or its 'skill:<id>' row is open
export const skillOpen = (s, skill) => skill === 'farming' || isUnlocked(s, 'skill:' + skill);
const gateOk = (s, skill, lvl) => skillOpen(s, skill) && levelOf(s, skill) >= lvl;
export function isUnlocked(s, id) {
  const r = UNLOCKS[id]; if (!r) return true;
  return (gateOk(s, r[0], r[1]) && (!r[2] || gateOk(s, r[2], r[3]))) || keptHas(s, id);
}
// the sum of the levels of the open skills (Skills tab, arcade price; opens nothing)
export const totalLevel = s => SKILL_ORDER.reduce((n, k) => n + (skillOpen(s, k) ? levelOf(s, k) : 0), 0);
// the ids of one skill that are not open yet, by level: [{id, lvl}] (the first group is what the next level or two opens)
export const nextUnlocks = (s, skill) => skillUnlocks(skill).filter(u => u.kind === 'unlock' ? !isUnlocked(s, u.id) : levelOf(s, skill) < u.lvl);   // a content row (crop, fish, ...) is open when the level is reached
// the number the old Farm level was in the economy, from a skill level (data.js lvEq): orders, wagon, grades, arcade
export const levelEq = (s, skill) => lvEq(skill, levelOf(s, skill));
// ids a skill's level-up from `from` to `to` just opened (and the things the skills it opened offer at level 1)
function openedBy(s, skill, from, to, out = [], seen = new Set()) {
  for (const id of Object.keys(UNLOCKS)) {
    const r = UNLOCKS[id]; if (seen.has(id)) continue;
    const hit = (r[0] === skill && r[1] > from && r[1] <= to) || (r[2] === skill && r[3] > from && r[3] <= to);
    if (!hit || !isUnlocked(s, id) || keptHas(s, id)) continue;
    seen.add(id); out.push(id);
    if (id.startsWith('skill:')) openedBy(s, id.slice(6), 0, levelOf(s, id.slice(6)), out, seen);
  }
  return out;
}
// The Tools-tab tools by the id the code uses -> their UNLOCKS id (the hoe and crop seeds are always open)
export const TOOL_UNLOCK = {road: 'tool:path', clear: 'tool:clear', axe: 'tool:axe', pick: 'tool:pick', flower: 'tool:flower', net: 'tool:net'};
export const toolUnlocked = (s, tool) => !TOOL_UNLOCK[tool] || isUnlocked(s, TOOL_UNLOCK[tool]);
// Early Farming XP is cut (Binaya, 2026-11-30: "we get farming exp too quickly and level up too quickly in the early game"): x0.25 at
// Farming 1, rising evenly toward x1. The mid game is cut too (Binaya, 2026-11-30: "Leveling up farming happens way too fast right now in the mid
// game"): from x0.605 at Farming 10 down to x0.33 at 16, x0.33 to 28, then down evenly to x0.08 at 50 (2026-11-30: the bot had Farming 50 at 3h18, long before any other skill reached 40; the late levels are slowed so Farming keeps pace with the other skills; the slope is long so no 5-level step takes over 2.5x the one before). pace.mjs (seed 1): Farming 20 at minute 77 (was 57),
// 30 at 218 (107), 40 at 515 (231), 50 at 1020 (672). It scales what is gained, not the level table, so a save keeps the levels it has.
const lerpL = (L, a, b, va, vb) => va + (vb - va) * Math.min(1, Math.max(0, (L - a) / (b - a)));
export const farmXpMul = L => L <= 10 ? 0.25 + 0.75 * (L - 1) / 19 : L <= 16 ? lerpL(L, 10, 16, 0.605, 0.33) : L <= 28 ? 0.33 : lerpL(L, 28, 50, 0.33, 0.08);
export function addXP(s, skill, n, a) {
  const before = levelOf(s, skill);
  s.skills[skill].xp += n * (a && a.kind !== 'farmer' ? PET_XP : 1) * (1 + landmarkBuff(s, 'xp')) * gatherXpMul(skill, before) * (skill === 'farming' ? farmXpMul(before) * (1 + fxOf(s.agents.find(b => b.kind === 'farmer') || {}).xp) : 1);   // landmarks: more Farm XP from every source
  const after = levelOf(s, skill);
  if (after > before) {
    const f = s.agents.find(b => b.kind === 'farmer');
    ev(s, {type: 'level', skill, lv: after, opens: openedBy(s, skill, before, after), x: f ? f.x : 0, z: f ? f.z : 0});
  }
}

// ---------- items and storage ----------
// One shared pool with no limit (v1.2.7). The house and every finished crate are drop-off points: workers carry what
// they pick to the nearest one. Gathered items marked "don't keep" are sold when picked instead.
export const storedCount = s => Object.values(s.items).reduce((n, c) => n + c, 0);
const putItem = (s, id, n = 1) => { s.items[id] = (s.items[id] || 0) + n; };
function storeItems(s, ids, a, gathered = false) {
  for (const id of ids) if (!(gathered && s.sell[id])) putItem(s, id);
  return 0;
}
const takeItem = (s, id, n = 1) => { s.items[id] -= n; if (s.items[id] <= 0) delete s.items[id]; };
const logItem = (s, id, n = 1) => { if (!s.log[id]) ev(s, {type: 'new', id}); s.log[id] = (s.log[id] || 0) + n; };
const storages = s => s.buildings.filter(b => built(b) && BUILDINGS[b.kind].store);   // a rebuilding crate still stores
// Pet food is not in s.items: it stays the number s.food (pets eat it, the HUD shows it) but Storage lists it as the item 'food' and sells it here like any other.
export const sellPrice = id => id === 'food' ? FOOD_PRICE : Math.max(1, Math.round(ITEMS[id].value * SELL_RATE));
export function sellItem(s, id, n) {
  const food = id === 'food', it = food || ITEMS[id]; n = Math.min(n, food ? Math.floor(s.food) : s.items[id] || 0); if (!it || n <= 0) return 0;
  const each = sellPrice(id);
  if (food) s.food -= n; else takeItem(s, id, n);
  s.coins += each * n; s.stats.earned += each * n; s.stats.sold = (s.stats.sold || 0) + n; return each * n;
}
// "don't keep": gathered items of this kind are sold when picked instead of filling storage
export function setSell(s, id, on) { if (!ITEMS[id]) return false; if (on) s.sell[id] = true; else delete s.sell[id]; return true; }
// coins + XP when a worker picks something up (crops, fish, forage, wood, ore all pay their value right away)
function gain(s, a, id, n, skill, xp, at) {
  const v = ITEMS[id].value * n, fit = Math.min(n, roomOf(a));
  for (let i = 0; i < fit; i++) a.carry.push(id);
  if (n > fit) storeItems(s, Array(n - fit).fill(id), a, true);
  a._last = id; s.coins += v; s.stats.earned += v; logItem(s, id, n);
  if (xp) addXP(s, skill, xp, a);
  ev(s, {type: 'float', x: at[0], z: at[1], text: '+' + v, color: '#ffd166'});
}

// ---------- buildings ----------
export const built = b => !b.build;   // finished (a moved building that is rebuilding still counts: its storage and homes stay)
export const ready = b => !b.build && !b.rb;   // finished and at work (not a site, not rebuilding after a move)
export const buildingsOf = (s, kind) => s.buildings.filter(b => b.kind === kind);   // counts sites too (for max and cost)
export const readyOf = (s, kind) => s.buildings.filter(b => b.kind === kind && ready(b));
export const builtOf = (s, kind) => s.buildings.filter(b => b.kind === kind && built(b));
export const potsOf = s => readyOf(s, 'pot');
export const isStation = b => !!BUILDINGS[b.kind].station;
export const stationsOf = s => s.buildings.filter(b => ready(b) && isStation(b));
export function buildCost(s, kind) { const d = BUILDINGS[kind]; return d.cost && !giftCredit(s, kind) ? d.cost(buildingsOf(s, kind).length) : {}; }
export const buildMax = kind => BUILDINGS[kind].max ?? Infinity;   // only one-of-a-kind buildings have a limit
export const atBuildMax = (s, kind) => buildingsOf(s, kind).length >= buildMax(kind);   // a save with more than the limit keeps them: it only blocks new ones
export const buildTime = (s, kind) => BUILDINGS[kind].time(buildingsOf(s, kind).length);
export const buildingAt = (s, x, z) => { const t = tileAt(s, x, z); return t && t.b ? s.buildings.find(b => b.id === t.b) : null; };
const DIRS = [[0, 1], [1, 0], [-1, 0], [0, -1]];
const DIR8 = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
// why a building can't go here (null = it can): 'locked' (its skill level isn't reached), 'land', 'busy', 'tree' (too close to a tree or rock), 'soil'
// Turning (v1.26): b.r is the number of quarter turns clockwise (0-3). footprint(kind, r) is the [width, depth] a kind covers when turned r times;
// the placed building keeps that in b.fw / b.fd (so footOf(b) is the one place that reads it), and b.x, b.z stay the footprint's north-west cell.
export const footprint = (kind, r = 0) => { const d = BUILDINGS[kind]; return r & 1 ? [d.fd, d.fw] : [d.fw, d.fd]; };
export const footOf = b => [b.fw, b.fd];
export function placeProblem(s, kind, x, z, r = 0) {
  const d = BUILDINGS[kind], [fw, fd] = footprint(kind, r);
  if (!isUnlocked(s, 'build:' + kind)) return 'locked';
  for (let i = 0; i < fw; i++) for (let j = 0; j < fd; j++) {
    const t = tileAt(s, x + i, z + j);
    if (!t || inGh(t.x)) return 'land';   // nothing is built inside the greenhouse: only beds
    if (!grassOpen(t)) return 'busy';   // (a wild flower is no problem: placeBuilding puts it under)
    // a cell apart from trees and rocks: their crowns would poke through the model
    for (const [dx, dz] of DIR8) if (canBlock(tileAt(s, t.x + dx, t.z + dz))) return 'tree';
  }
  if (d.nearSoil && !sprinklerPlots(s, x, z).length) return 'soil';
  return null;
}
export const canPlace = (s, kind, x, z, r = 0) => !placeProblem(s, kind, x, z, r);
// The plots a sprinkler at x, z (its 2x2 footprint's north-west cell) waters: every plot whose middle is at most 3 cells
// from the sprinkler's middle each way. On the plot grid that is the 8 plots around it; one cell off it (v1.29.2: a
// sprinkler stands on any cell, Binaya 2026-11-28) it is the plots around it with at most one cell between (up to 10).
export function sprinklerPlots(s, x, z) {   // (both middles are 1 cell from their north-west cells, so the rule is: origins at most 3 cells apart each way)
  const out = [];
  for (let px = x - 3; px <= x + 3; px++) for (let pz = z - 3; pz <= z + 3; pz++) {
    const t = tileAt(s, px, pz); if (t && t.soil && !poOf(t)) out.push(t);
  }
  return out;
}
export function placeBuilding(s, kind, x, z, free = false, r = 0) {
  const d = BUILDINGS[kind];
  r = Number.isInteger(r) ? ((r % 4) + 4) % 4 : 0;
  if (!d || !canPlace(s, kind, x, z, r)) return false;
  const gift = !free && giftCredit(s, kind) > 0;   // a market wagon prize: this one costs nothing
  const cost = free ? {} : buildCost(s, kind);   // (buildCost is already {} for a gift)
  if (!free && (atBuildMax(s, kind) || !pay(s, cost))) return false;
  const need = free ? 0 : buildTime(s, kind);
  const [fw, fd] = footprint(kind, r), b = {id: s.nextId++, kind, x, z, fw, fd, r};
  if (gift) { s.wagon.credit[kind]--; b.gift = true; }
  if (d.workshop) Object.assign(b, {queue: [], lv: 1, made: 0, loop: true});
  if (need > 0) b.build = {t: 0, need, paid: {coins: cost.coins || 0, food: cost.food || 0, items: {...(cost.items || {})}}};
  if (d.station) Object.assign(b, {recipe: DEFAULT_RECIPE[kind] || null, items: [], reserved: [], t: 0});
  if (kind === 'fishpond') b.farmer = true;
  if (d.hive) b.honey = 0;
  if (d.quarry) { b.ore = 0; b.lv = 0; }
  if (d.station || kind === 'balloon') b.out = [];
  s.buildings.push(b);
  for (let i = 0; i < fw; i++) for (let j = 0; j < fd; j++) { const c = tileAt(s, x + i, z + j); flowersUnder(s, [c]); c.b = b.id; }
  if (!free) addXP(s, 'building', buildingXP(cost.coins || 0), null);   // Building XP: a tenth of the coins it cost (a power below 1 above BUILDING_XP.knee)
  areaChanged(s, b);
  if (kind === 'greenhouse' && !b.build) ghEnsure(s);
  ev(s, {type: 'build', id: b.id}); return true;
}
// Cancel a construction site: you get back exactly what you paid.
export function cancelBuild(s, id) {
  const b = s.buildings.find(b => b.id === id); if (!b || !b.build) return false;
  s.coins += b.build.paid.coins || 0; s.food += b.build.paid.food || 0;
  for (const k in b.build.paid.items || {}) putItem(s, k, b.build.paid.items[k]);
  s.buildings.splice(s.buildings.indexOf(b), 1);
  for (const t of s.tiles) if (t.b === b.id) t.b = 0;
  areaChanged(s, b);
  ev(s, {type: 'build', id: b.id}); return true;
}
// ---------- moving and selling buildings (v1.6) ----------
// Both use only what is already saved: moving changes a building's x and z, selling removes it.
// Anyone whose job touches the building lets go of it first. A building that others reach for in general (storage, water)
// pulls everyone off their job: the next job they pick walks to where it stands now.
function releaseWorkers(s, b) {
  const d = BUILDINGS[b.kind], wide = !!d.store || b.kind === 'well';
  for (const a of s.agents) {
    const j = a.job;
    if (j && (wide || j.pond === b || j.hive === b || j.quarry === b || j.h === b || j.mat === b || j.src === b || (j.x && j.x.b === b))) { dropJob(s, a); a.job = null; a.steps = []; if (a.mode === 'work') a.mode = 'idle'; }
  }
  b.res = null; b.hauler = null;
}
// tired pets on their way to bed (or home) walk to where it stands now
function rehome(s) {
  for (const a of s.agents) if (a.mode === 'tohome') { a.steps = []; const h = homeOf(s, a); if (h) go(a, ...restSpot(s, a, h)); }
}
const cellsOf = (s, b) => { const out = []; for (let i = 0; i < b.fw; i++) for (let j = 0; j < b.fd; j++) { const t = tileAt(s, b.x + i, b.z + j); if (t) out.push(t); } return out; };
// why a placed building can't go to x, z (same answer as placeProblem, but its own cells count as free)
export function moveProblem(s, b, x, z, r = b.r || 0) {
  const own = cellsOf(s, b).filter(t => t.b === b.id); for (const t of own) t.b = 0;
  const why = placeProblem(s, b.kind, x, z, r);
  for (const t of own) t.b = b.id;
  return why;
}
const MOVE_REBUILD_MIN = 5, MOVE_REBUILD_FRAC = 0.5;   // seconds, and the share of the build time, a moved building spends rebuilding
// Moves a building (free; it moves at once, but a finished one then rebuilds b.rb.total s and does no work meanwhile: build progress, contents, recipe, settings and id stay). Returns false if it can't go there.
export function moveBuilding(s, id, x, z, r = undefined) {
  const b = s.buildings.find(b => b.id === id);
  r = r === undefined ? b && (b.r || 0) : ((r % 4) + 4) % 4;
  if (!b || (b.x === x && b.z === z && r === (b.r || 0)) || moveProblem(s, b, x, z, r)) return false;
  releaseWorkers(s, b);
  if (!b.build) { const total = Math.max(MOVE_REBUILD_MIN, MOVE_REBUILD_FRAC * BUILDINGS[b.kind].time(buildingsOf(s, b.kind).length)); b.rb = {t: total, total}; }   // a site just carries on; a finished building rebuilds (t = seconds left)
  const dx = x - b.x, dz = z - b.z;
  const was = {x: b.x, z: b.z, fw: b.fw, fd: b.fd};
  for (const t of cellsOf(s, b)) if (t.b === b.id) t.b = 0;
  b.x = x; b.z = z; b.r = r; [b.fw, b.fd] = footprint(b.kind, r);
  flowersUnder(s, cellsOf(s, b)); for (const t of cellsOf(s, b)) t.b = b.id;
  for (const e of s.eggs) if (e.nest === b.id) { e.x += dx; e.z += dz; }
  s._hf = null; areaChanged(s, was, b); rehome(s);
  ev(s, {type: 'build', id: b.id}); return true;
}
// Turns a placed building one quarter turn clockwise where it stands (free, no rebuild). Returns false (and changes nothing) if the turned footprint does not fit.
export function rotateBuilding(s, id) {
  const b = s.buildings.find(b => b.id === id); if (!b) return false;
  const r = ((b.r || 0) + 1) % 4;
  if (moveProblem(s, b, b.x, b.z, r)) return false;
  releaseWorkers(s, b);
  const was = {x: b.x, z: b.z, fw: b.fw, fd: b.fd};
  for (const t of cellsOf(s, b)) if (t.b === b.id) t.b = 0;
  b.r = r; [b.fw, b.fd] = footprint(b.kind, r);
  flowersUnder(s, cellsOf(s, b)); for (const t of cellsOf(s, b)) t.b = b.id;
  s._hf = null; areaChanged(s, was, b); rehome(s);
  ev(s, {type: 'build', id: b.id}); return true;
}
// What selling gives back: half of the price the newest building of its kind cost (so selling and building again never
// makes money), or everything for a site (it is a cancel). {coins, food, items}
export function sellRefund(s, b) {
  if (b.build) { const p = b.build.paid; return {coins: p.coins || 0, food: p.food || 0, items: {...p.items}}; }
  if (b.gift) return {coins: 0, food: 0, items: {}};   // a prize costs nothing, so it sells for nothing
  const d = BUILDINGS[b.kind], c = d.cost ? d.cost(Math.max(0, buildingsOf(s, b.kind).length - 1)) : {}, items = {};
  for (const [id, n] of Object.entries(c.items || {})) if (Math.floor(n / 2) > 0) items[id] = Math.floor(n / 2);
  return {coins: Math.floor((c.coins || 0) / 2), food: Math.floor((c.food || 0) / 2), items};
}
// why a building can't be sold (null = it can): 'house' (your home), 'away' (the balloon is out on a trip, or the ring has a Sky Route run), 'homes' (a nest the pets and eggs still need)
export function sellProblem(s, b) {
  if (b.kind === 'house') return 'house';
  if (b.build) return null;
  if (b.kind === 'balloon' && s.trip) return 'away';
  if (b.kind === 'ring' && s.battle && s.battle.run) return 'away';
  if (b.kind === 'nest' && homesTotal(s) - 1 < homesUsed(s)) return 'homes';   // every pet and egg needs a home
  return null;
}
// Sells a building. Whatever it holds goes back to storage. Returns what was refunded, or null.
export function sellBuilding(s, id) {
  const b = s.buildings.find(b => b.id === id);
  if (!b || sellProblem(s, b)) return null;
  const r = sellRefund(s, b);
  releaseWorkers(s, b);   // first, so a hauler's load goes back to the station before it is emptied below
  for (const it of [...(b.items || []), ...(b.reserved || [])]) putItem(s, it);
  if (b.honey >= 1) putItem(s, 'honey', Math.floor(b.honey));
  if (b.ore >= 1) putItem(s, 'stone', Math.floor(b.ore) * QUARRY.stone);
  if (b.lf && b.lf.length) for (const item of b.lf) putItem(s, item);
  for (const it of b.out || []) putItem(s, it);
  const others = b.kind === 'nest' ? builtOf(s, 'nest').filter(o => o !== b) : [];
  for (const a of s.agents) if (a.nest === b.id) { const f = freeNests(s, a).filter(o => o !== b); a.nest = f.length ? nearestB(s, a, f).id : null; }   // its pet moves to a free nest
  for (const e of s.eggs) if (e.nest === b.id && others.length) {
    const f = freeNests(s).filter(o => o !== b), nest = f[0] || others.reduce((a, c) => s.eggs.filter(x => x.nest === c.id).length < s.eggs.filter(x => x.nest === a.id).length ? c : a);
    e.nest = nest.id; e.x = nest.x + nest.fw / 2; e.z = nest.z + nest.fd / 2 + 0.1;
  }
  if (b.kind === 'board') for (const o of s.orders) {   // an order on its way to the board goes back to open, its items to storage
    for (const it of [...o.items, ...o.reserved]) putItem(s, it);
    o.items = []; o.reserved = []; o.state = 'open';
  }
  s.coins += r.coins; s.food += r.food;
  for (const k in r.items) putItem(s, k, r.items[k]);
  s.buildings.splice(s.buildings.indexOf(b), 1);
  for (const t of s.tiles) if (t.b === b.id) t.b = 0;
  s._hf = null; areaChanged(s, b); rehome(s);
  if (r.coins) ev(s, {type: 'float', x: b.x + b.fw / 2, z: b.z + b.fd / 2, text: '+' + r.coins, color: '#ffd166'});
  ev(s, {type: 'build', id: b.id}); return r;
}
// Where a worker stands to use a building: from any side, the spot just outside its footprint nearest to where the
// worker is (a: {x, z}; none given = coming from the front, the south). Never on a tree, a rock or off the island, and
// on another building's cell only if nothing else is near. A fishing pond is stood on: out on its jetty (west side).
export const POND_SPOT = [0.875, 1];   // where the fisher stands on the jetty, from the pond's corner (7 px and 8 px; models.js `fishpond`)
const USE_OUT = 0.3;   // how far out from the footprint's edge
export function useCell(s, b, a) {
  if (b.kind === 'fishpond') {   // at the end of the jetty, facing the water (east); the jetty turns with the pond (2x2: turn about its centre)
    let px = POND_SPOT[0] - 1, pz = POND_SPOT[1] - 1;
    for (let k = b.r || 0; k > 0; k--) [px, pz] = [-pz, px];
    return [b.x + 1 + px, b.z + 1 + pz];
  }
  const fx = a ? a.x : b.x + b.fw / 2, fz = a ? a.z : b.z + b.fd + 1, cl = (v, lo) => Math.max(lo + 0.2, Math.min(lo + 0.8, v));
  let best = null, bd = 1e9;
  for (let i = -1; i <= b.fw; i++) for (let j = -1; j <= b.fd; j++) {
    if ((i < 0 || i >= b.fw) === (j < 0 || j >= b.fd)) continue;   // the 4 sides only, not the corners or the inside
    const t = tileAt(s, b.x + i, b.z + j); if (blocked(t)) continue;
    const x = i < 0 ? t.x + 1 - USE_OUT : i >= b.fw ? t.x + USE_OUT : cl(fx, t.x);
    const z = j < 0 ? t.z + 1 - USE_OUT : j >= b.fd ? t.z + USE_OUT : cl(fz, t.z);
    const d = Math.hypot(x - fx, z - fz) + (t.b ? 4 : 0);
    if (d < bd) { bd = d; best = [x, z]; }
  }
  return best || [b.x + b.fw / 2, b.z + b.fd + USE_OUT];
}
const waterSources = s => s.buildings.filter(b => ready(b) && (b.kind === 'well' || b.kind === 'house'));
// Where a tired pet sleeps (v1.14): its own nest, unless a built Pet beds is no more than BED_EXTRA cells further from the
// pet than that nest (then the nearest Pet beds). No nest (should not happen): Pet beds, else the house. The farmer: the house.
const BED_EXTRA = 4;
const distTo = (a, b) => Math.abs(b.x + b.fw / 2 - a.x) + Math.abs(b.z + b.fd / 2 - a.z);
const nestOf = (s, a) => a.nest ? builtOf(s, 'nest').find(b => b.id === a.nest) || null : null;
// built nests with no pet and no egg (skip: a pet that does not count as an occupant)
const freeNests = (s, skip) => builtOf(s, 'nest').filter(n => !s.agents.some(a => a !== skip && a.nest === n.id) && !s.eggs.some(e => e.nest === n.id));
export const homeOf = (s, a) => {
  const house = s.buildings.find(b => b.kind === 'house');
  if (a.kind === 'farmer') return house;
  const beds = nearestB(null, a, builtOf(s, 'kennel')), nest = nestOf(s, a);
  if (nest) return beds && distTo(a, beds) <= distTo(a, nest) + BED_EXTRA ? beds : nest;
  return beds || house;
};
// the building a walker reaches first: by walking time (travelTime) when s is given; s = null measures straight (the home choice in homeOf,
// which is asked every frame and must not change as a pet walks)
const nearestB = (s, a, list) => {
  let best = null, bd = 1e9; const tt = s && list.length > 1 ? travelTime(s, a) : null;
  for (const b of list) { const d = tt ? tt(b.x + b.fw / 2, b.z + b.fd / 2) : Math.abs(b.x + b.fw / 2 - a.x) + Math.abs(b.z + b.fd / 2 - a.z); if (d < bd) { bd = d; best = b; } }
  return best;
};

// ---------- agents ----------
// unknown and repeated sub-tasks dropped, missing ones added on at the end (so a new sub-task of a work shows up)
const fixSubs = (w, l) => { const all = WORK_SUBS[w] || [], seen = new Set(), r = []; for (const x of Array.isArray(l) ? l : []) if (x && all.includes(x.j) && !seen.has(x.j)) { seen.add(x.j); r.push({j: x.j, on: x.on !== false}); } for (const j of all) if (!seen.has(j)) r.push({j, on: true}); return r; };
const makeSubs = w => (WORK_SUBS[w] || []).map(j => ({j, on: true}));   // v1.15: the sub-tasks of a work, in the order the jobs ran before
// A pet's work list: every work once, top = highest priority. `top` is switched on (null: all off); the pet's favourite
// comes next, then the rest in WORKS order, all off.
function makeWorks(kind, top) {
  const fav = PETS[kind] && PETS[kind].fav, order = [top, fav, ...Object.keys(WORKS)].filter((w, i, l) => WORKS[w] && l.indexOf(w) === i);
  return order.map(w => ({w, on: w === top, subs: makeSubs(w)}));
}
export const enabledWorks = a => (a.works || []).filter(e => e.on).map(e => e.w);
// the work the pet does now, else its top enabled work, else null (day off)
export const workNow = a => a._doing || enabledWorks(a)[0] || null;
const makeFarmerWorks = () => FARMER_WORKS.map(w => ({w, on: true, subs: makeSubs(w)}));
// a name no other pet has (the list is long; if every name is taken, any will do). Steps of 37 through the list, from a
// place set by the pet's id, so names spread over the whole list and a test with a fixed seed always gets the same names.
function petName(s) {
  const N = PET_NAMES.length, used = new Set(s.agents.map(a => a.name));
  for (let k = 0; k < N; k++) { const n = PET_NAMES[((s.nextId + k) * 37) % N]; if (!used.has(n)) return n; }
  return PET_NAMES[(s.nextId * 37) % N];
}
export function makeAgent(s, kind, opts = {}) {   // exported for the name test
  const pet = PETS[kind];
  const a = {
    id: s.nextId++, kind, name: opts.name || (kind === 'farmer' ? 'You' : petName(s)),
    x: Math.floor(opts.x ?? 2) + 0.5, z: Math.floor(opts.z ?? 3) + 0.5, facing: 1,
    energy: pet ? pet.cycles : 0, mode: 'idle', restT: 0, carry: [], water: 0,
    baby: !!opts.baby, trips: 0, xp: 0, tree: ['start'],
    steps: [], job: null, anim: 'stand', held: null,
  };
  if (!pet) a.works = makeFarmerWorks();
  if (pet) { a.moves = PET_BATTLE[kind] ? movesAt(kind, 1) : []; a.hold = null; a.sore = 0; }   // battle (v21)
  if (pet) {
    a.works = makeWorks(kind, opts.work || 'farming');
    a.st = {belly: MOOD.start, comfort: MOOD.start, fun: MOOD.start, social: MOOD.start};
    a.traits = [rollTrait(s, [])];
    a.bond = 0; a.hat = 'none'; a.petCd = 0; a.zoomT = 0; a.rushT = 0; a.hopT = 0;
    a.want = null; a.wantCd = BOND.wantMin + Math.floor(rand(s) * (BOND.wantMax - BOND.wantMin));
  }
  a._s = s;
  return a;
}
// ---------- pet stats, mood and traits (v1.7) ----------
// Stats: energy (trips left), belly, comfort, fun, social, each 0..100 and each opened by a Farm level (STATS).
// Mood = the weighted mean of the unlocked stats. Before Farm level 7 there is no mood: a._mt stays unset and every
// bonus below reads it, so pets behave exactly as before. a._mt (tier id) and a._mv (mood value) are caches, not saved.
export function rollTrait(s, have) { return pickW(s, TRAIT_POOL.filter(t => !have.includes(t)), () => 1); }
export const moodTier = v => v < MOOD.glum ? 'glum' : v > MOOD.joyful ? 'joyful' : v >= MOOD.happy ? 'happy' : 'okay';
const clamp100 = v => Math.max(0, Math.min(100, v));
const hasTrait = (s, a, id) => !!a.traits && a.traits.includes(id) && isUnlocked(s, 'sys:traits');
export const statsOpen = s => STAT_ORDER.filter(id => isUnlocked(s, STATS[id].unlock));
// trips before a meal without the Glum penalty: the mood must not feed back into its own energy reading
const baseCycles = (a, s) => PETS[a.kind].cycles + (petPerk(a, 2) ? 2 : 0) + (s ? charmBonus(s) : 0) + (s && hasTrait(s, a, 'tireless') ? 1 : 0) + fxOf(a).trips;
export function statValue(s, a, id) {
  if (id === 'energy') return clamp100(a.energy / Math.max(1, baseCycles(a, s)) * 100);
  return a.st ? clamp100(a.st[id]) : MOOD.start;
}
export function moodValue(s, a) {
  if (a.kind === 'farmer' || !a.st || !isUnlocked(s, 'sys:mood')) return null;
  let sum = 0, wt = 0;
  for (const id of statsOpen(s)) {
    let w = 1; for (const t of a.traits || []) if (hasTrait(s, a, t) && TRAITS[t] && TRAITS[t].w && TRAITS[t].w[id]) w = Math.max(w, TRAITS[t].w[id]);
    sum += w * statValue(s, a, id); wt += w;
  }
  let v = sum / wt;
  if (hasTrait(s, a, 'sunny')) v = Math.max(v, MOOD.sunnyFloor);
  return v;
}
export function updateMood(s, a) {
  let v = moodValue(s, a);
  const low = {okay: MOOD.glum, happy: MOOD.happy, joyful: MOOD.joyful}[badgeMods(s).moodFloor];   // the Charm Badge: the mood tier never falls under its floor
  if (v !== null && low !== undefined && v < low) v = low;
  a._mv = v; a._mt = v === null ? null : moodTier(v);
}
// What the pet sheet lists: every bonus the pet has right now, with where it comes from
export function petBonuses(s, a) {
  const out = [], tier = a._mt && MOOD.tiers[a._mt];
  if (tier && tier.speed) out.push({text: t('sim.bonus.speed', {n: Math.round(tier.speed * 100)}), src: t('sim.bonus.src.mood', {label: tier.label})});
  if (tier && tier.xp) out.push({text: t('sim.bonus.xp', {n: Math.round(tier.xp * 100)}), src: t('sim.bonus.src.mood', {label: tier.label})});
  if (tier && tier.item) out.push({text: t('sim.bonus.item', {n: Math.round(tier.item * 100)}), src: t('sim.bonus.src.mood', {label: tier.label})});
  if (a._mt === 'glum') out.push({text: t('sim.bonus.glum', {n: MOOD.minCycles}), src: t('sim.bonus.src.glum')});
  if (hasTrait(s, a, 'tireless')) out.push({text: t('sim.bonus.tireless'), src: t('sim.bonus.src.tireless')});
  if (hasTrait(s, a, 'sunny')) out.push({text: t('sim.bonus.sunny', {n: MOOD.sunnyFloor}), src: t('sim.bonus.src.sunny')});
  if (arcadeXpBonus(s) && a.kind !== 'farmer') out.push({text: t('sim.bonus.xp', {n: Math.round(arcadeXpBonus(s) * 100)}), src: ARCADE_BONUS.cab_hilo.part});
  return out;
}
const gatherJobs = new Set(['harvest', 'forage', 'honey', 'chop', 'mine', 'quarry', 'fish']);
// Four times a second (Binaya, 2026-11-29: the bars must update quicker): drift every pet's stats and refresh its mood. Cheap on purpose (one loop over the pets).
function stepStats(s, dt) {
  s._stT = (s._stT || 0) + dt; if (s._stT < 0.25) return;
  const d = s._stT; s._stT = 0;
  if (!isUnlocked(s, 'sys:mood')) return;
  const funOn = isUnlocked(s, 'sys:fun'), traits = isUnlocked(s, 'sys:traits'), night = isNight(s.time);
  s._funOn = funOn;
  const pets = s.agents.filter(a => a.st && a.mode !== 'away');
  for (const a of pets) {
    const st = a.st;
    st.belly = clamp100(st.belly - MOOD.bellyDrain * d);
    const home = homeOf(s, a), base = home && home.kind === 'kennel' ? MOOD.comfortBed : MOOD.comfortHouse;   // a nest gives what the house gave
    let charm = 0;
    if (home) for (const b of s.buildings) if (built(b) && BUILDINGS[b.kind].decor && Math.hypot(b.x - home.x, b.z - home.z) <= MOOD.charmReach) charm += BUILDINGS[b.kind].decor;
    const target = base + Math.min(MOOD.comfortMax, MOOD.comfortCharm * charm), r = MOOD.comfortRate * d;
    st.comfort = clamp100(st.comfort + Math.max(-r, Math.min(r, target - st.comfort)));
    if (funOn) {
      const j = a.job, play = j && j.kind === 'play' && a.anim === 'work';
      let f = 0;
      if (play) f = PLAY.rate;
      else if (j && j.kind === 'train' && a.anim === 'work') f = MOOD.funTrain;
      else if (a.mode === 'work') f = a._doing === PETS[a.kind].fav ? MOOD.funFav : MOOD.funWork;
      if (night && traits && a.traits.includes('nightowl')) f += MOOD.funNight;
      if (f < 0 && traits && a.traits.includes('playful')) f *= MOOD.playfulDrain;
      st.fun = clamp100(st.fun + f * d);
      let n = 0; for (const b of pets) if (b !== a && Math.abs(b.x - a.x) <= MOOD.socialReach && Math.abs(b.z - a.z) <= MOOD.socialReach) n++;
      const tgt = Math.min(100, MOOD.socialBase + MOOD.socialPer * n);
      st.social = clamp100(st.social + (tgt - st.social) * (1 - Math.exp(-d / MOOD.socialTau)));
    }
  }
  for (const a of pets) updateMood(s, a);
}
// a pet with low Fun goes to a free Play mat
function freeMat(s, a) { return nearestB(s, a, readyOf(s, 'playmat').filter(m => !m.res || m.res === a.id)); }
const wantsPlay = (s, a) => a.st && s._funOn && a.st.fun < PLAY.below && enabledWorks(a).length > 0 && !!freeMat(s, a);
// Two levels per pet (v30). FARM level: from a.xp (farm work only), cap PET_LV.max. COMBAT level: from a.cxp (battles only),
// cap PET_LV.max + 5 for every Badge (design section 5.3). a._cap is set from it every tick (and on load), so the level
// functions that only get a pet still know it. XP over the cap is kept and counts once the cap rises.
export const levelCap = s => PET_LV.max + PET_LV.badgeCap * ((s.battle && s.battle.badges.length) || 0);
export function syncCaps(s) { const cap = levelCap(s); for (const a of s.agents) a._cap = cap; }
function levelFrom(xp, cap) {
  let L = 1;
  while (L < cap && xp >= PET_LV.xp(L)) { xp -= PET_LV.xp(L); L++; }
  return L >= cap ? [L, 0, 0] : [L, xp, PET_LV.xp(L)];
}
// farm level: [level, xp into it, xp it needs]
export const petLevelInfo = a => levelFrom(a.xp || 0, PET_LV.max);
export const petLevel = a => a.kind === 'farmer' ? 1 : petLevelInfo(a)[0];
// combat level (battles only): same shape, its own XP and the badge-raised cap
export const combatLevelInfo = a => levelFrom(a.cxp || 0, a._cap || PET_LV.max);
export const combatLevel = a => a.kind === 'farmer' ? 1 : combatLevelInfo(a)[0];
const petPerk = (a, i) => petLevel(a) >= PET_LV.perks[i][0];
function petXP(s, a, n) {
  if (a.kind === 'farmer') return;
  const before = petLevel(a); a.xp = (a.xp || 0) + n * (1 + (a._mt ? MOOD.tiers[a._mt].xp : 0) + arcadeXpBonus(s) + (bondRank(a) >= 4 ? BOND.rank4Xp : 0) + farmFx(s).petxp);
  if (petLevel(a) > before) { ev(s, {type: 'float', x: a.x, z: a.z, text: t('sim.float.level', {n: petLevel(a)}), color: '#9be564'}); addXP(s, 'petcare', PETCARE_XP.level, null); }
  if (petLevel(a) >= 10 && a.traits && a.traits.length < 2) a.traits.push(rollTrait(s, a.traits));   // a second trait at pet level 10
}
// battle XP: only a.cxp (the same mood and arcade bonuses as farm XP). Returns the combat level it reached.
export function combatXP(s, a, n) {
  if (a.kind === 'farmer') return 1;
  a.cxp = (a.cxp || 0) + n * (1 + (a._mt ? MOOD.tiers[a._mt].xp : 0) + arcadeXpBonus(s));
  return combatLevel(a);
}
export function speedOf(a) {
  if (a.kind === 'farmer') return FARMER.speed * Math.max(0.5, 1 + fxOf(a).speed);
  const p = PETS[a.kind], L = petLevel(a);
  return p.speed * Math.max(0.5, 1 + fxOf(a).speed) * (a.baby ? BABY_SPEED : 1) * (a._doing === p.fav ? PET_AFFINITY : 1) *
    (1 + PET_LV.speed * (L - 1)) * (petPerk(a, 3) ? 1.1 : 1) * (1 + (a._mt ? MOOD.tiers[a._mt].speed : 0)) *
    ((a.zoomT || 0) > 0 ? 1 + BOND.zoomiesSpeed : 1) * (1 + (a._cheer || 0));
}
export function capOf(a) {
  if (a.kind === 'farmer') return null;
  const p = PETS[a.kind]; return Math.max(1, p.cap + fxOf(a).carry + (petPerk(a, 0) ? 1 : 0));
}
// trips before a pet must rest: its kind, its Tireless perk, and the farm's charm (decor)
export const cyclesOf = (a, s) => {
  const base = PETS[a.kind].cycles + (petPerk(a, 2) ? 2 : 0) + (s ? charmBonus(s) : 0) + (s && hasTrait(s, a, 'tireless') ? 1 : 0) + fxOf(a).trips;
  return a._mt === 'glum' ? Math.min(base, Math.max(MOOD.minCycles, base - MOOD.glumCycles)) : base;   // Glum: 1 trip fewer, never under 2
};
// Landmarks (data.js LANDMARKS): the summed buff of every finished one, kind = 'xp' or 'walk'. Worked out once per sim step (time and building count) for the farm it is asked about.
let lmMemo = {s: null, t: -1, n: -1, xp: 0, walk: 0};
export function landmarkBuff(s, kind) {
  if (lmMemo.s !== s || lmMemo.t !== s.time || lmMemo.n !== s.buildings.length) {
    lmMemo = {s, t: s.time, n: s.buildings.length, xp: 0, walk: 0};
    for (const b of s.buildings) { const L = LANDMARKS[b.kind]; if (L && built(b)) { lmMemo.xp += L.xp || 0; lmMemo.walk += L.walk || 0; } }
  }
  return lmMemo[kind];
}
export const charmOf = s => s.buildings.reduce((n, b) => n + (built(b) && BUILDINGS[b.kind].decor || 0), 0);
export const charmBonus = s => Math.min(CHARM.max, Math.floor(charmOf(s) / CHARM.per));
// ---------- Unified PoE 2 Farm Passive Skill Tree (data.js FARM_TREE) ----------
const NOFX = {carry: 0, speed: 0, trips: 0, water: 0, xp: 0, grow: 0, coin: 0, luck: 0, station: 0, petxp: 0, bondxp: 0, fast: {}, all: 0, yield: {}, key: null, keys: {}, luckypaw: 0, forager: 0, cheer: 0};
function computeTreeFx(list) {
  const o = {carry: 0, speed: 0, trips: 0, water: 0, xp: 0, grow: 0, coin: 0, luck: 0, station: 0, petxp: 0, bondxp: 0, fast: {}, all: 0, yield: {}, key: null, keys: {}, luckypaw: 0, forager: 0, cheer: 0};
  for (const id of list) {
    const n = FARM_TREE.by[id]; if (!n) continue; const f = n.fx;
    for (const k of ['carry', 'speed', 'trips', 'water', 'xp', 'grow', 'coin', 'luck', 'station', 'petxp', 'bondxp', 'luckypaw', 'forager', 'cheer']) if (f[k]) o[k] += f[k];
    if (f.key) { o.key = f.key; o.keys[f.key] = true; }
    if (f.fast) { if (f.work) o.fast[f.work] = (o.fast[f.work] || 0) + f.fast; else o.all += f.fast; }
    if (f.yield) o.yield[f.work] = (o.yield[f.work] || 0) + f.yield;
  }
  for (const k of ['speed', 'xp', 'grow', 'coin', 'luck', 'station', 'petxp', 'bondxp', 'all', 'luckypaw', 'forager', 'cheer']) o[k] = Math.round(o[k] * 100) / 100;
  return o;
}
export function farmFx(s) {
  if (!s || !s.tree) return NOFX;
  if (s._fx && s._fxN === s.tree.length) return s._fx;
  s._fx = computeTreeFx(s.tree); s._fxN = s.tree.length;
  return s._fx;
}
export function fxOf(x) {
  if (!x) return NOFX;
  if (x.agents) return farmFx(x);           // called with state s
  if (x._s && x._s.tree) return farmFx(x._s); // called with agent a -> reads unified farm tree s.tree
  if (x.tree) return computeTreeFx(x.tree);
  return NOFX;
}
const workFast = a => { const f = fxOf(a); return f.all + (a._doing && f.fast[a._doing] || 0) + ((a.rushT || 0) > 0 ? BOND.treatFast : 0) + (a.kind !== 'farmer' && bondRank(a) >= 2 ? BOND.rank2Fast : 0); };   // the current work's speed bonus (a fraction)
const yieldOf = (a, work) => fxOf(a).yield[work] || 0;
// Option A leveling: stepped points from total skill levels gained + Battle Ring badges (+2 each) + Plant Mastery marks (+1 each)
export function treeEarned(s) {
  const gained = Math.max(0, totalLevel(s) - 1);
  const fromLv = treePointsFromLevels(gained);
  const fromBadges = (s.battle && s.battle.badges ? s.battle.badges.length : 0) * 2;
  const mStars = masteryTotal(s);
  let fromMast = 0; for (const m of TREE_MASTERY_MARKS) if (mStars >= m) fromMast++;
  return Math.min(TREE_MAX_PTS, fromLv + fromBadges + fromMast);
}
export const treePoints = s => {
  if (!s.tree) s.tree = ['start'];
  return Math.max(0, treeEarned(s) - (s.tree.length - 1));
};
export const treeNextGap = s => treeNextLevelGap(Math.max(0, totalLevel(s) - 1));
export function treeLockedBy() { return null; }
export function treeReach(sOrA, id) {
  const list = sOrA && sOrA.agents ? (sOrA.tree || ['start']) : (sOrA && sOrA._s ? (sOrA._s.tree || ['start']) : (sOrA && sOrA.tree) || ['start']);
  const n = FARM_TREE.by[id];
  return !!n && !list.includes(id) && n.links.some(l => list.includes(l));
}
export function learnNode(s, aOrId, maybeId) {
  const id = typeof aOrId === 'string' ? aOrId : maybeId;
  if (!s) return false;
  if (!s.tree) s.tree = ['start'];
  if (!treeReach(s, id) || treePoints(s) < 1) return false;
  s.tree.push(id); s._fx = null;
  const fm = s.agents && s.agents[0];
  if (fm) ev(s, {type: 'float', x: fm.x, z: fm.z, text: t('sim.float.stronger'), color: '#ffd166'});
  return true;
}
// Free animated reset: forgets all learned nodes on the unified farm tree and refunds every point
export function resetTree(s) {
  if (!s || !s.tree || s.tree.length <= 1) return false;
  s.tree = ['start']; s._fx = null; return true;
}
export const waterCap = (s, a) => (a.kind === 'farmer' ? FARMER.water : PETS[a.kind].water) + fxOf(s || a).water + 2 * s.tools.can;
export const carryCap = a => a.kind === 'farmer' ? Math.max(1, FARMER.carry + fxOf(a).carry) : capOf(a);
export const upkeepOf = a => Math.max(1, 1 + Math.floor(((a._s && a._s.tree ? a._s.tree.length : 1) - 1) / 18) - (petPerk(a, 1) ? 1 : 0));

// ---------- pet bond, direct petting, hand-feeding, wants, cosmetics & fetch toy ----------
export function bondRank(a) {
  if (!a || a.kind === 'farmer') return 0;
  const b = a.bond || 0;
  let r = 0; for (let i = 1; i < BOND.ranks.length; i++) if (b >= BOND.ranks[i]) r = i;
  return r;
}
export function bondInfo(a) {
  const r = bondRank(a), b = a.bond || 0;
  if (r >= BOND.ranks.length - 1) return [r, 0, 0];
  return [r, b - BOND.ranks[r], BOND.ranks[r + 1] - BOND.ranks[r]];
}
export function addBond(s, a, n) {
  if (!a || a.kind === 'farmer' || n <= 0) return;
  const before = bondRank(a);
  a.bond = (a.bond || 0) + n * (1 + farmFx(s).bondxp);
  const after = bondRank(a);
  if (after > before) {
    ev(s, {type: 'float', x: a.x, z: a.z - 0.3, text: t('sim.float.bond', {n: after}), color: '#ff99cc'});
    addXP(s, 'petcare', PETCARE_XP.level, null);
  }
}
export const favSnackOf = a => (a && PET_FAV_SNACK[a.kind]) || 'turnip';
export function setPetHat(s, a, hatId) {
  if (!a || a.kind === 'farmer') return false;
  const h = BOND.hats.find(x => x.id === hatId);
  if (!h || bondRank(a) < h.rank) return false;
  a.hat = h.id; return true;
}
export function petAgent(s, a) {
  if (!a || a.kind === 'farmer' || a.mode === 'away') return false;
  const wantPet = a.want && a.want.kind === 'pet';
  if ((a.petCd || 0) > 0 && !wantPet) return false;
  a.petCd = BOND.petCd; a.zoomT = BOND.zoomiesDur; a.hopT = 0.55;
  if (a.st) { a.st.fun = clamp100(a.st.fun + BOND.petFun); a.st.social = clamp100(a.st.social + 6); }
  let bGain = BOND.petBond;
  if (wantPet) { a.want = null; bGain += 25; addXP(s, 'petcare', 10, null); }
  addBond(s, a, bGain); addXP(s, 'petcare', 3, null);
  ev(s, {type: 'pet', id: a.id, x: a.x, z: a.z});
  ev(s, {type: 'float', x: a.x, z: a.z, text: t(wantPet ? 'sim.float.loved' : 'sim.float.zoomies'), color: '#ff99cc'});
  return true;
}
export function feedPet(s, a, itemId) {
  if (!a || a.kind === 'farmer' || a.mode === 'away' || !itemId || (s.items[itemId] || 0) < 1) return false;
  takeItem(s, itemId);
  const isTreat = itemId === 'treat', wantMatch = a.want && a.want.kind === 'item' && a.want.item === itemId;
  if (a.st) {
    a.st.belly = clamp100(a.st.belly + (isTreat ? BOND.treatBelly : BOND.snackBelly));
    a.st.fun = clamp100(a.st.fun + (isTreat ? BOND.treatFun : BOND.snackFun) + (wantMatch ? 10 : 0));
  }
  if (isTreat) a.energy = Math.min(cyclesOf(a, s), a.energy + 1);
  a.rushT = Math.max(a.rushT || 0, isTreat ? BOND.treatDur : BOND.snackDur);
  a.hopT = 0.55;
  let bGain = isTreat ? BOND.treatBond : BOND.snackBond;
  if (wantMatch) { a.want = null; bGain += 20; addXP(s, 'petcare', 10, null); }
  addBond(s, a, bGain); addXP(s, 'petcare', isTreat ? 6 : 5, null);
  ev(s, {type: 'pet', id: a.id, x: a.x, z: a.z});
  ev(s, {type: 'float', x: a.x, z: a.z, text: t(wantMatch ? 'sim.float.loved' : (isTreat ? 'sim.float.treat' : 'sim.float.yum')), color: '#ffd166'});
  return true;
}
export function claimPetWant(s, a) {
  if (!a || a.kind === 'farmer' || !a.want) return false;
  if (a.want.kind === 'pet') return petAgent(s, a);
  if (a.want.kind === 'item') return feedPet(s, a, a.want.item);
  if (a.want.kind === 'gift') {
    const coins = 8 + petLevel(a) * 3;
    a.want = null; a.hopT = 0.55;
    if (rand(s) < 0.25) { putItem(s, 'treat'); ev(s, {type: 'float', x: a.x, z: a.z, text: t('sim.float.item_one', {item: ITEMS.treat.name}), color: '#ffd166'}); }
    else { s.coins += coins; s.stats.earned += coins; ev(s, {type: 'float', x: a.x, z: a.z, text: t('sim.float.forage', {n: coins}), color: '#ffd166'}); }
    addBond(s, a, 15); addXP(s, 'petcare', 6, null);
    ev(s, {type: 'pet', id: a.id, x: a.x, z: a.z});
    return true;
  }
  return false;
}
export function tossToy(s, x, z) {
  if ((s._toyCd || 0) > 0) return false;
  let tx = x, tz = z;
  for (let i = 0; i < 8; i++) {
    const ang = rand(s) * 6.28, d = 1.2 + rand(s) * 1.8, cx = x + Math.cos(ang) * d, cz = z + Math.sin(ang) * d;
    const tl = tileAt(s, Math.floor(cx), Math.floor(cz));
    if (tl && !blocked(tl)) { tx = cx; tz = cz; break; }
  }
  s.toy = {x, z, tx, tz, y: 0.75, vy: 2.0, t: 0, dur: 6, hit: []};
  s._toyCd = BOND.toyCd;
  let chasers = 0;
  for (const a of s.agents) {
    if (a.kind === 'farmer' || a.mode === 'away' || a.mode === 'rest' || a.mode === 'hungry') continue;
    if (Math.hypot(a.x - tx, a.z - tz) > BOND.toyReach) continue;
    if (a.mode === 'idle' && chasers < 3) { a.steps = []; go(a, tx, tz); chasers++; }
  }
  ev(s, {type: 'toy', x: tx, z: tz});
  return true;
}
export function eggLocked(s, kind) {
  if (!isUnlocked(s, 'egg:' + kind)) return true;
  const bd = PETS[kind].badge;   // the Sky and Fire eggs are sold once the badge is owned
  if (bd) return !s.battle.badges.includes(bd);
  const f = PETS[kind].found;
  return !!f && !s.found[kind] && levelOf(s, f[0]) < f[1];
}
export function eggCost(s, kind) {
  const n = s.eggsBought[kind] || 0, e = PETS[kind].egg, m = Math.pow(EGG_GROWTH, n);
  return {coins: Math.round(e.coins * m), food: Math.round(e.food * m)};
}
export const trainCost = lv => ({coins: TRAIN.coins(lv), food: TRAIN.food(lv)});
export const canPay = (s, c) => s.coins >= (c.coins || 0) && s.food >= (c.food || 0) &&
  Object.entries(c.items || {}).every(([id, n]) => (s.items[id] || 0) >= n);
function pay(s, c) {
  if (!canPay(s, c)) return false;
  s.coins -= c.coins || 0; s.food -= c.food || 0;
  for (const [id, n] of Object.entries(c.items || {})) takeItem(s, id, n);
  return true;
}
const ev = (s, e) => { if (s._evlog && s._evlog.length < 2000) s._evlog.push(e); if (s.events.length < 200) s.events.push(e); };
export {ev as pushEvent, petXP, putItem, takeItem};   // for voyage.js (Sky Route runs)

// ---------- player actions ----------
export const plotPrice = n => Math.round(HOE_COST + HOE_GROW[0] * n + HOE_GROW[1] * n * n);   // the full price of the farm's n-th plot (0 = the first)
export const hoeCost = s => Math.max(1, Math.round(plotPrice(farmPlots(s).length) * (1 - HOE_OFF * s.tools.hoe)));   // greenhouse beds are priced by the farm's count too
// returns true if the tile changed, 'poor' if you can't afford it. Seeds and clearing soil work on the whole plot under the cell;
// the hoe (and an orchard plant on grass) makes a 2x2 plot with the cell as its north-west corner, on any cell.
// why a paint-type tool (path, hoe, seeds, orchard plants, flowers, bushes, sapling, clear) cannot act on cell t now: null (it can), 'here' (refused) or 'gh' (a glass plant outdoors).
// Coins are not checked (that is 'poor', the click's own message). paintTile does exactly what this allows, and the hover cursor reads it, so the cursor is red exactly when the click is refused.
export function paintProblem(s, t, tool) {
  if (!t || t.b || !toolUnlocked(s, tool)) return 'here';
  const orch = !!(cropById[tool] && cropById[tool].orchard);
  if (inGh(t.x) && (tool === 'road' || tool === 'flower' || tool === 'sapling' || tool.startsWith('bush:') || orch)) return 'here';   // inside only beds are made: no path, flowers, trees or orchard plants
  if (tool === 'road') return grassOpen(t) ? null : 'here';   // a path on empty grass or stone land: nothing on it, never on soil
  if (tool === 'clear' && t.road) return null;
  if (tool === 'hoe') return canTill(s, t.x, t.z) ? null : 'here';
  if (tool === 'clear' && t.n) return t.n.k === 'flower' ? null : markClearProblem(s, t, !t.n.clr);   // a wild flower goes at once; trees, rocks and bushes are marked
  if (tool === 'flower') return t.soil || t.n || t.road ? 'here' : null;
  if (tool.startsWith('bush:')) return bushProblem(s, t, tool.slice(5));
  if (tool === 'sapling') return saplingProblem(s, t);
  if (orch && s.crops.includes(tool) && !t.soil) return plotCells(s, t.x, t.z).every(u => tillable(s, u) && !u.res) ? null : 'here';   // an orchard plant goes on a free 2x2 of grass
  if (!t.soil) return 'here';
  const p = plotAt(s, t.x, t.z); if (!p) return 'here';
  if (tool === 'clear') return p.gr || !(p.sign || p.crop) ? (p.res ? 'here' : null) : null;
  const c = cropById[tool]; if (!c || c.orchard || !s.crops.includes(tool) || p.crop || rareHeld(s, c) || !needMet(s, p, c)) return 'here';
  return c.gh && !inGh(p.x) ? 'gh' : null;   // a glass plant grows only inside the greenhouse
}
export function paintTile(s, t, tool) {
  const why = paintProblem(s, t, tool); if (why) return why === 'gh' ? 'gh' : false;
  if (tool === 'road') {
    if (!pay(s, {coins: ROAD.cost})) return 'poor';
    flowersUnder(s, [t]); t.road = true; roadChanged(s, t.x, t.z); ev(s, {type: 'tile', x: t.x, z: t.z, what: 'path'});
    if ((s.stats.laid = (s.stats.laid || 0) + 1) <= BUILDING_XP.pathMax) addXP(s, 'building', BUILDING_XP.path, null);   // the first tiles of path teach a little
    return true;
  }
  if (tool === 'clear' && t.road) { delete t.road; roadChanged(s, t.x, t.z); ev(s, {type: 'tile', x: t.x, z: t.z, what: 'clear'}); return true; }   // no refund
  if (tool === 'hoe') {
    if (!pay(s, {coins: hoeCost(s)})) return 'poor';
    const cells = plotCells(s, t.x, t.z); setPlotSoil(cells, true);
    flowersUnder(s, cells); for (const c of cells) c.sl = 0;   // wild flowers are tilled under
    s._soil = null; for (const c of cells) roadChanged(s, c.x, c.z); ev(s, {type: 'tile', x: t.x, z: t.z, what: 'till'}); return true;
  }
  if (tool === 'clear' && t.n && t.n.k === 'flower') { flowersUnder(s, [t]); ev(s, {type: 'tile', x: t.x, z: t.z, what: 'clear'}); return true; }   // a wild flower goes at once, like a path: no mark, no trip
  if (tool === 'clear' && t.n) return markClear(s, t, !t.n.clr);   // trees, rocks and bushes are cleared by work: this marks them (v36); paths, plots, buildings and flowers stay instant
  if (tool === 'flower') {   // wild flowers on grass: pretty (decoration only; bees need orchard plants)
    if (!pay(s, {coins: FLOWER_COST})) return 'poor';
    t.n = {k: 'flower', g: 1, v: Math.floor(rand(s) * 4), mark: false}; s._feat = null;
    s.stats.flowers = (s.stats.flowers || 0) + 1; ev(s, {type: 'feat', x: t.x, z: t.z}); return true;
  }
  if (tool.startsWith('bush:')) return plantBush(s, t, tool.slice(5));
  if (tool === 'sapling') return plantTree(s, t);
  if (cropById[tool] && cropById[tool].orchard && s.crops.includes(tool) && !t.soil) {   // an orchard plant goes on free grass (2x2, no plot, no dirt)
    const c = cropById[tool], cells = plotCells(s, t.x, t.z);
    if (!canSeed(s, c)) return 'poor';
    s.coins = Math.max(0, s.coins - seedCost(s, c));
    setPlotSoil(cells, true);
    flowersUnder(s, cells); for (const u of cells) { u.gr = true; u.sl = 0; }   // wild flowers go under
    const p = cells[0]; p.crop = newCrop(s, p, c); p.order = null; p.sign = canReplant(s) ? c.id : null; s._soil = null; s._hf = null;
    s.stats.planted = (s.stats.planted || 0) + 1; addXP(s, 'farming', 1, null);
    ev(s, {type: 'tile', x: p.x, z: p.z, what: 'plant'}); return true;
  }
  const p = plotAt(s, t.x, t.z);   // soil (paintProblem has seen to every refusal)
  if (tool === 'clear') {
    if (p.gr) {   // an orchard plant on grass: clearing it takes the plant and leaves plain grass
      const cells = plotCells(s, p.x, p.z); setPlotSoil(cells, false); for (const c of cells) { c.gr = false; c.fert = 0; c.sl = 0; }
      p.crop = null; p.sign = null; p.lg = 0; p.order = null; s._soil = null; s._hf = null; ev(s, {type: 'tile', x: p.x, z: p.z, what: 'clear'}); return true;
    }
    if (p.sign || p.crop) { p.sign = null; p.crop = null; p.lg = 0; p.order = null; ev(s, {type: 'tile', x: p.x, z: p.z, what: 'clear'}); return true; }
    const cells = plotCells(s, p.x, p.z); setPlotSoil(cells, false); for (const c of cells) { c.fert = 0; c.sl = 0; roadChanged(s, c.x, c.z); }   // an empty plot goes back to grass
    s._soil = null; ev(s, {type: 'tile', x: p.x, z: p.z, what: 'clear'}); return true;
  }
  // a seed in your hand plants the crop right away; with a Seed Shed the plot remembers it for the workers
  const c = cropById[tool];
  if (!canSeed(s, c)) return 'poor';
  s.coins = Math.max(0, s.coins - seedCost(s, c)); p.crop = newCrop(s, p, c); p.order = null; s.stats.planted = (s.stats.planted || 0) + 1;
  p.sign = canReplant(s) ? c.id : null;
  addXP(s, 'farming', 1, null);
  ev(s, {type: 'tile', x: p.x, z: p.z, what: 'plant'}); return true;
}
// ---------- trees and bushes on grass (v1.24) ----------
// A sapling (one from storage, else SAPLING_COST coins) grows into a wild tree on any free grass cell. A bush cutting is bought once
// (BUSHES[v].cut), then every bush costs BUSH_PLANT coins. Both need Foraging (Farm level 8). true, false or 'poor'.
export const cuttingProblem = (s, v) => !BUSHES[v] || !isUnlocked(s, 'skill:foraging') ? 'locked' : s.cuts.includes(v) ? 'owned' : levelOf(s, 'foraging') < BUSHES[v].lvl ? 'level' : null;
export function buyCutting(s, v) {
  if (cuttingProblem(s, v) || !pay(s, {coins: BUSHES[v].cut})) return false;
  s.cuts.push(v); return true;
}
export const saplingProblem = (s, t) => !isUnlocked(s, 'item:sapling') || !treeFits(s, t) || t.res ? 'here' : null;   // a sapling takes the whole 2x2 window, t = its north-west cell
export function plantTree(s, t) {
  if (saplingProblem(s, t)) return false;
  if (s.items.sapling > 0) takeItem(s, 'sapling'); else if (!pay(s, {coins: SAPLING_COST})) return 'poor';
  flowersUnder(s, treeCells(s, t)); putTree(s, t, {k: 'tree', g: TREE_STAGE[0], v: Math.floor(rand(s) * 5), mark: false}); s.stats.trees = (s.stats.trees || 0) + 1;
  ev(s, {type: 'feat', x: t.x, z: t.z}); ev(s, {type: 'tile', x: t.x, z: t.z, what: 'item'}); return true;
}
export const bushProblem = (s, t, v) => !grassOpen(t) || !BUSHES[v] || !s.cuts.includes(v) || !isUnlocked(s, 'skill:foraging') ? 'here' : null;
export function plantBush(s, t, v) {
  if (bushProblem(s, t, v)) return false;
  if (!pay(s, {coins: BUSH_PLANT})) return 'poor';
  flowersUnder(s, [t]); t.n = {k: 'bush', g: 0, v, mark: false}; s._feat = null;
  ev(s, {type: 'feat', x: t.x, z: t.z}); ev(s, {type: 'tile', x: t.x, z: t.z, what: 'item'}); return true;
}
// use an item from storage on a cell (Build tab, TOOLS). true, false (not here) or 'none' (you have none)
// why a stored item cannot be used on cell t: null (it can), 'base' (not an item you can use at all) or 'here'. The count is not checked. useItem and the hover cursor both ask this.
export function useProblem(s, id, t) {
  if (!USES[id] || !t || t.b || !isUnlocked(s, 'item:' + id)) return 'base';
  const p = plotAt(s, t.x, t.z), ft = featTile(s, t);
  if (id === 'fertilizer') return !p || p.fert >= USES.fertilizer.fert ? 'here' : null;
  if (id === 'tonic') return p && p.crop && p.crop.g < 1 || ft.n && ft.n.k === 'tree' && ft.n.g < 1 && !occupiedF(s, ft) ? null : 'here';
  if (id === 'sapling') return treeFits(s, t) ? null : 'here';
  return null;
}
export function useItem(s, id, t) {
  const why = useProblem(s, id, t); if (why === 'base') return false;
  if (!(s.items[id] > 0)) return 'none';
  if (why) return false;
  const p = plotAt(s, t.x, t.z);   // fertilizer and tonic work on the whole plot
  if (id === 'fertilizer') {
    p.fert = USES.fertilizer.fert; t = p;
  } else if (id === 'tonic') {
    if (p && p.crop && p.crop.g < 1) { p.crop.g = 1; t = p; }
    else { t = featTile(s, t); t.n.g = 1; featPlan(s, t); blockFeat(s, t); ev(s, {type: 'feat', x: t.x, z: t.z}); }
  } else if (id === 'sapling') {
    flowersUnder(s, treeCells(s, t)); putTree(s, t, {k: 'tree', g: TREE_STAGE[0], v: Math.floor(rand(s) * 5), mark: false}); s.stats.trees = (s.stats.trees || 0) + 1;
    ev(s, {type: 'feat', x: t.x, z: t.z});
  }
  takeItem(s, id); ev(s, {type: 'tile', x: t.x, z: t.z, what: 'item'}); return true;
}
// Housing (v1.7): every built nest (not a site) is 1 home; every pet (not the farmer) and every egg uses 1. Derived from the
// buildings, nothing is saved: an old farm with more pets than homes keeps them all and just can't add more.
export const homesTotal = s => builtOf(s, 'nest').length;
export const homesUsed = s => s.agents.filter(a => a.kind !== 'farmer').length + s.eggs.length;
export const homesFree = s => Math.max(0, homesTotal(s) - homesUsed(s));
// why an egg can't be bought now (null = it can, if you can pay): 'locked', 'nest' (no nest built), 'home' (every home is taken)
export function eggProblem(s, kind) {
  if (!PETS[kind] || eggLocked(s, kind)) return 'locked';
  if (!homesTotal(s)) return 'nest';
  return homesFree(s) > 0 ? null : 'home';
}
export function buyEgg(s, kind) {
  if (eggProblem(s, kind) || !pay(s, eggCost(s, kind))) return false;
  s.eggsBought[kind] = (s.eggsBought[kind] || 0) + 1;
  const nests = builtOf(s, 'nest'), cnt = n => s.eggs.filter(e => e.nest === n.id).length;
  const nest = freeNests(s)[0] || nests.reduce((a, b) => cnt(b) < cnt(a) ? b : a), k = cnt(nest);   // a free nest: one home, one occupant
  s.eggs.push({kind, t: 0, x: nest.x + nest.fw / 2 + (k % 3 - 1) * 0.45, z: nest.z + nest.fd / 2 + 0.1 + Math.floor(k / 3) * 0.2, nest: nest.id});
  return true;
}
export function buyUpgrade(s, id) {
  const u = UPGRADES[id]; if (!u || s.upgrades[id] || !pay(s, u.cost)) return false;
  s.upgrades[id] = true; return true;
}
export const cropLocked = (s, c) => c.orchard ? !isUnlocked(s, 'build:hive') : levelOf(s, 'farming') < cropTypeLv(c);   // an orchard plant needs the Beehive, then its own Beekeeping level (c.bk)
// a rare seed in the bag that cannot be planted yet: the normal crop that holds it back (data.js c.after) is not owned
export const rareHeld = (s, c) => !!(c.rare && c.after && !s.crops.includes(c.after));
// lifetime items picked of one crop (the Almanac's PICKED count; a Twin counts 2)
export const pickedOf = (s, id) => (s.almanac[id] && s.almanac[id].n) || 0;
// Seed chains (Binaya, 2026-11-28: "Seeds unlock way too quickly and too many at once"): the non-orchard, non-rare crops
// form a chain in the Plant drawer's level order. A seed opens only once the seed before it is owned and
// seedPicks(previous) of it were picked. An old save that owns a later seed of the chain is not held.
// One line (Binaya, 2026-11-30: "Make it a logical linear unlock so that you need to have previous plants before unlocking the new
// plants"): the shop, woods and flower crops are ONE chain; the glass plants (they need the Greenhouse) are a side chain whose first
// plant needs the main-chain crop before it, so nothing in the main line waits for the Greenhouse. Only the very first crop has no step.
const SEED_CHAIN = {}, SEED_PREV = {}, SEED_IDX = {};
const seedLine = c => c.group === 'glass' ? 'glass' : 'main';
const SEED_ALL = CROPS.filter(c => !c.orchard && !c.rare).sort((a, b) => (a.tier ?? a.lvl) - (b.tier ?? b.lvl) || CROPS.indexOf(a) - CROPS.indexOf(b));
for (const c of SEED_ALL) (SEED_CHAIN[seedLine(c)] ||= []).push(c);
for (const g of Object.values(SEED_CHAIN)) g.forEach((c, i) => { SEED_IDX[c.id] = i; if (i) SEED_PREV[c.id] = g[i - 1]; });
for (const g of SEED_CHAIN.glass || []) if (!SEED_PREV[g.id]) SEED_PREV[g.id] = SEED_CHAIN.main.filter(c => SEED_ALL.indexOf(c) < SEED_ALL.indexOf(g)).at(-1);
// Counts x4 (Binaya, 2026-11-30: "The amount of plants you need to pick in order to unlock a new plant is waaaaaay to low"): 40 at the start (20 plot harvests), +6 a level, 300 at most, in steps of 5
// The first unlock needs only 30 picks of the first crop (Binaya, 2026-12-01: "The first unlock crop should require less amount of the redcap. Like around 30").
// The first four steps of the main line need fewer picks (Binaya, 2026-12-01: "make super early game plants require less crop harvests to unlock"; crop taps are gone).
const EARLY_PICKS = [25, 40, 55, 80];
export const seedPicks = prev => seedLine(prev) === 'main' && SEED_IDX[prev.id] < EARLY_PICKS.length ? EARLY_PICKS[SEED_IDX[prev.id]] : Math.min(600, Math.max(80, 5 * Math.round((60 + 12 * prev.lvl) / 5)));   // x2 (Binaya, 2026-11-30: "unlocking stuff just happens so quickly")
// the chain step of a crop: {id, n} (the previous seed and the picks it needs), or null (first of its group, orchard, rare, or a later seed of its group is owned)
export function seedStep(s, c) {
  const p = SEED_PREV[c.id]; if (!p) return null;
  const g = SEED_CHAIN[seedLine(c)]; for (let i = SEED_IDX[c.id]; i < g.length; i++) if (s.crops.includes(g[i].id)) return null;
  return {id: p.id, n: seedPicks(p)};
}
// the harvest goal of a crop (data.js c.goal plus its seed chain step) with progress: [{id, n, have, done}], [] when it has none
export function cropGoal(s, c) {
  const want = new Map((c.goal || []).map(([id, n]) => [id, n])), st = seedStep(s, c);
  if (st) want.set(st.id, Math.max(want.get(st.id) || 0, st.n));
  return [...want].map(([id, n]) => { const have = pickedOf(s, id), own = !st || st.id !== id || s.crops.includes(id); return {id, n, have: own ? Math.min(have, n) : 0, done: own && have >= n}; });
}
// can the player have this crop now? {ok, reason}: reason is null, 'rare' (find the seed on an expedition), 'level' (Farming level),
// 'land' (own a chunk of its land), 'harvest' (pick enough of the earlier plants first; goal = cropGoal) or, for an orchard plant,
// 'skill' (its Beekeeping level; 'level' is then the Farm level of the Beehive)
export function cropAvailable(s, c) {
  if (s.crops.includes(c.id)) return {ok: true, reason: null};
  if (c.rare) return {ok: false, reason: 'rare'};
  if (cropLocked(s, c)) return {ok: false, reason: 'level'};
  if (c.orchard && levelOf(s, 'beekeeping') < c.bk && !keptHas(s, 'build:hive')) return {ok: false, reason: 'skill'};   // a save that had the hive before v39 keeps every orchard plant open
  const goal = cropGoal(s, c); if (goal.some(g => !g.done)) return {ok: false, reason: 'harvest', goal};
  return {ok: true, reason: null};
}
// Condition crops (v1.24): a woods crop (c.need 'shade') needs a grown tree within 2 cells of its plot; a flower crop (c.need 'bloom')
// needs wild flowers, a flower pot, a beehive or a mature orchard plant within 3 cells. Measured from the plot's edge. It is
// asked fresh when planting; while growing it is cached for 2 s per plot (`cached`).
function needScan(s, p, c) {
  const N = NEEDS[c.need], x0 = p.x, z0 = p.z;
  for (let x = x0 - N.r; x <= x0 + 1 + N.r; x++) for (let z = z0 - N.r; z <= z0 + 1 + N.r; z++) {
    const t = tileAt(s, x, z); if (!t) continue;
    if (c.need === 'shade') { if (t.n && !t.nc && t.n.k === 'tree' && t.n.g >= TREE_STAGE[1]) return true; continue; }
    if (t.n && t.n.k === 'flower') return true;
    if (t.b) { const b = buildingAt(s, x, z); if (b && built(b) && (b.kind === 'fpot' || b.kind === 'hive')) return true; }
    if (t.soil) { const q = plotAt(s, x, z); if (q && q.crop && cropById[q.crop.id].orchard && q.crop.g >= 1) return true; }
  }
  return false;
}
export function needMet(s, p, c, cached = false) {
  if (!c.need) return true;
  const k = p._nm;
  if (cached && k && k.n === c.need && k.t <= s.time && s.time - k.t < 2) return k.ok;
  const ok = needScan(s, p, c); p._nm = {n: c.need, ok, t: s.time}; return ok;
}
// the condition a growing plant on this plot is missing now ('shade' or 'bloom'), or null (the status marker in the view reads this)
export function needLack(s, p) {
  const c = p.crop; if (!c || c.g >= 1) return null;
  const C = cropById[c.id]; return C.need && !needMet(s, p, C, true) ? C.need : null;
}
// how many different plants the player has ever picked (the Journal's PLANTS n/50)
export const plantsFound = s => CROPS.filter(c => s.cropsFound[c.id]).length;
export function unlockCrop(s, id) {
  const c = cropById[id]; if (!c || s.crops.includes(id) || !cropAvailable(s, c).ok || !pay(s, {coins: c.unlock})) return false;
  s.crops.push(id); return true;
}
// A tool recipe is only offered for the next tier, and only at one bench at a time (so materials aren't used twice).
export function toolRecipeOk(s, r, b) {
  if (!r.out.tool) return true;
  const [tool, k] = r.out.tool;
  return s.tools[tool] === k - 1 && !s.buildings.some(o => o !== b && o.recipe && RECIPES[o.recipe] && RECIPES[o.recipe].out.tool &&
    RECIPES[o.recipe].out.tool[0] === tool);
}
// why a station can't take this recipe: null, 'level', 'tool' (not the next tier, or another bench makes it)
export function recipeProblem(s, b, id) {
  const r = RECIPES[id];
  if (!r || STATIONS[r.station] !== b.kind) return 'kind';
  if (r.ws) return !isUnlocked(s, 'rec:' + id) ? 'locked' : (b.lv || 1) < r.wl ? 'level' : null;   // a workshop recipe opens with the Farm level and the workshop level
  if (levelOf(s, r.station) < r.lvl) return 'level';
  if (r.ribbons && !s.battle.recipes.includes(id)) return 'ribbons';   // sold at the Ribbon Stall first
  if (b.recipe !== id && !toolRecipeOk(s, r, b)) return 'tool';
  return null;
}

// ---------- Sky Route gear: held items and the Ribbon Stall ----------
// A pet holds one gear item (HELD in battle-data.js) or a crop (plum, berry). The item leaves storage; the one it held goes back. null = take it off.
export function setHold(s, petId, item) {
  const a = s.agents.find(a => a.id === petId); if (!a || a.kind === 'farmer' || !PET_BATTLE[a.kind] || a.mode === 'away') return false;
  if (item === null) { if (!a.hold) return false; putItem(s, a.hold); a.hold = null; return true; }
  if (!HELD[item] || !(s.items[item] > 0) || a.hold === item) return false;
  takeItem(s, item); if (a.hold) putItem(s, a.hold);
  a.hold = item; return true;
}
// the stall opens with the first Badge
export const ribbonStallOpen = s => s.battle.badges.length > 0;
// why a stall item cannot be bought now: null, 'closed', 'ribbons' (too few), 'owned' (a seed or recipe you already have), 'item'
export function ribbonProblem(s, id) {
  const it = RIBBON_STALL[id]; if (!it) return 'item';
  if (!ribbonStallOpen(s)) return 'closed';
  if (it.kind === 'seed' && s.crops.includes(it.crop)) return 'owned';
  if (it.kind === 'recipe' && s.battle.recipes.includes(it.recipe)) return 'owned';
  return s.battle.ribbons < it.cost ? 'ribbons' : null;
}
export function buyRibbon(s, id) {
  if (ribbonProblem(s, id)) return false;
  const it = RIBBON_STALL[id]; s.battle.ribbons -= it.cost;
  if (it.kind === 'seed') { s.crops.push(it.crop); s.found['seed:' + it.crop] = true; }
  else if (it.kind === 'recipe') s.battle.recipes.push(it.recipe);
  else { putItem(s, it.item, it.n); logItem(s, it.item, it.n); }
  ev(s, {type: 'ribbonBuy', id}); return true;
}
// Pick a station's recipe (null = stop). Anything already in it (or on the way) goes back to storage.
export function setRecipe(s, id, recipe) {
  const b = s.buildings.find(b => b.id === id);
  if (!b || !isStation(b) || isWorkshop(b) || b.recipe === recipe || (recipe !== null && recipeProblem(s, b, recipe))) return false;
  for (const it of [...b.items, ...b.reserved]) putItem(s, it);
  b.items = []; b.reserved = []; b.t = 0; b.recipe = recipe; b.hauler = null; return true;
}
function reworked(s, a) {   // the pet drops what it was doing and looks for a job again
  dropJob(s, a); a._doing = null; a.steps = []; a.job = null;
  if (a.mode === 'work') a.mode = 'idle';
}
const petOf = (s, id) => { const a = s.agents.find(a => a.id === id); return a && a.mode !== 'away' ? a : null; };   // a pet or the farmer
// makes `work` the pet's only enabled work, at the top
export function setWork(s, agentId, work) {
  const a = petOf(s, agentId); if (!a || !a.works.some(e => e.w === work)) return false;
  const l = enabledWorks(a); if (l.length === 1 && l[0] === work && a.works[0].w === work) return false;
  a.works = [{...a.works.find(e => e.w === work), on: true}, ...a.works.filter(e => e.w !== work).map(e => ({...e, on: false}))];
  reworked(s, a); return true;
}
const subOf = (a, work, job) => { const e = a && a.works.find(e => e.w === work); return e ? [e, e.subs.findIndex(x => x.j === job)] : [null, -1]; };
// puts sub-task `job` of `work` at place `to` inside that work; the pet looks for a job again
export function orderSub(s, agentId, work, job, to) {
  const a = petOf(s, agentId), [e, i] = subOf(a, work, job);
  if (i < 0 || !(to >= 0 && to < e.subs.length) || to === i) return false;
  e.subs.splice(to, 0, e.subs.splice(i, 1)[0]); reworked(s, a); return true;
}
export function toggleSub(s, agentId, work, job, on) {
  const a = petOf(s, agentId), [e, i] = subOf(a, work, job); if (i < 0) return false;
  const x = e.subs[i]; on = on === undefined ? !x.on : !!on; if (x.on === on) return false;
  x.on = on; reworked(s, a); return true;
}
export function toggleWork(s, agentId, work, on) {
  const a = petOf(s, agentId), e = a && a.works.find(e => e.w === work); if (!e) return false;
  on = on === undefined ? !e.on : !!on; if (e.on === on) return false;
  e.on = on; if (!on && a._doing === work) reworked(s, a);
  return true;
}
// puts `work` at place `to` (0 = top priority) of the agent's list; the others keep their order. The pet looks for a job again.
export function orderWorks(s, agentId, work, to) {
  const a = petOf(s, agentId), i = a ? a.works.findIndex(e => e.w === work) : -1;
  if (i < 0 || !(to >= 0 && to < a.works.length) || to === i) return false;
  a.works.splice(to, 0, a.works.splice(i, 1)[0]);
  reworked(s, a); return true;
}
// Let a pet go for good: its job and reservations are dropped, what it carries goes to storage, its home slot frees up.
// Not the farmer, and not a pet that is away on a trip. No refund; the journal and codex keep what it was.
export function releasePet(s, id) {
  const a = s.agents.find(a => a.id === id);
  if (!a || a.kind === 'farmer' || a.mode === 'away') return false;
  dropJob(s, a);
  releaseAll(s, a);
  for (const b of s.buildings) { if (b.res === a.id) b.res = null; if (b.hauler === a.id) b.hauler = null; }
  for (const o of s.orders) if (o.hauler === a.id) o.hauler = null;
  s.agents.splice(s.agents.indexOf(a), 1);
  ev(s, {type: 'release', id: a.id, name: a.name, kind: a.kind, x: a.x, z: a.z});
  return true;
}
// Rename a pet (Binaya, 2026-11-30). The name is cleaned like the text box does it: only characters the Bramble font has, spaces
// squeezed and trimmed, at most NAME_MAX long. Empty after cleaning, or unchanged, is no rename (false). Two pets may share a name.
export const NAME_MAX = 12;
export const nameChar = c => c === ' ' || !!FONT.body.glyphs[c];
export const cleanName = v => [...String(v ?? '')].filter(nameChar).join('').replace(/ +/g, ' ').trim().slice(0, NAME_MAX).trim();
export function renamePet(s, a, name) {
  if (!a || a.kind === 'farmer' || !s.agents.includes(a)) return false;
  const n = cleanName(name);
  if (!n || n === a.name) return false;
  a.name = n; return true;
}
export function setPondFarmer(s, id, on) { const d = s.buildings.find(b => b.id === id); if (!d || d.kind !== 'fishpond') return false; d.farmer = !!on; return true; }

// ---------- recipes ----------
export const recipeCount = r => r.needs.reduce((n, q) => n + q.n, 0);
// Which stored items a recipe would use right now, or null if storage can't cover it. "Any crop / fish" takes the
// cheapest first and never a rare one (pet food, `mixed`, takes the most plentiful kinds).
export function recipePick(s, r) {
  const left = {...s.items}, out = [];
  for (const q of r.needs) {
    if (q.id) {
      const grp = ITEM_GROUPS[q.id];
      if (!grp) {
        if ((left[q.id] || 0) < q.n) return null;
        left[q.id] -= q.n; for (let k = 0; k < q.n; k++) out.push(q.id);
        continue;
      }
      // Generic group id (berry, honey, mushroom): prefer exact id first, then cheapest non-rare item sharing the tag
      const alts = Object.keys(left).filter(id => id !== q.id && itemHasKind(id, grp) && !ITEMS[id].rare && left[id] > 0)
        .sort((a, b) => ITEMS[a].value - ITEMS[b].value || left[b] - left[a]);
      const pool = (left[q.id] || 0) > 0 ? [q.id, ...alts] : alts;
      for (let k = 0; k < q.n; k++) {
        const id = pool.find(i => (left[i] || 0) > 0); if (!id) return null;
        left[id]--; out.push(id);
      }
      continue;
    }
    const ids = Object.keys(left).filter(id => itemHasKind(id, q.kind) && !ITEMS[id].rare && left[id] > 0)
      .sort((a, b) => ITEMS[a].value - ITEMS[b].value || left[b] - left[a]);
    if (r.mixed) {   // pet food: the most plentiful kinds first; 3 different kinds when each has 2+ stored (the mixed bonus)
      ids.sort((a, b) => left[b] - left[a] || ITEMS[a].value - ITEMS[b].value);
      const rich = ids.filter(i => left[i] >= 2);
      if (q.n === 3 && rich.length >= 3) { for (const id of rich.slice(0, 3)) { left[id]--; out.push(id); } continue; }
      for (let k = 0; k < q.n; k++) {
        ids.sort((a, b) => left[b] - left[a] || ITEMS[a].value - ITEMS[b].value);
        const id = ids[0]; if (!id || left[id] <= 0) return null;
        left[id]--; out.push(id);
      }
      continue;
    }
    for (let k = 0; k < q.n; k++) {
      const id = ids.find(i => left[i] > 0); if (!id) return null;
      left[id]--; out.push(id);
    }
  }
  return out;
}
const STATION_FAST = {cooking: ['cooking', 1], crafting: ['crafting', 0], brewing: ['brewing', 0]};
function stepStation(s, b, dt) {
  const r = RECIPES[b.recipe];
  if (!r || b.items.length < recipeCount(r)) { b.t = 0; return; }
  if (r.ws) return stepWorkshop(s, b, r, dt);
  const [sk, pi] = STATION_FAST[r.station];
  b.t += dt * (hasPerk(s, sk, pi) ? 1.25 : 1) * badgeMods(s).cookMul * (1 + farmFx(s).station);   // the Kiln Badge + unified tree station speed
  if (b.t < r.time) return;
  if (r.out.items && b.out.length >= OUT_CAP) { b.t = r.time; return; }   // the out box is full: wait for a pet to carry it away
  const at = {x: b.x + b.fw / 2, z: b.z + b.fd / 2};
  if (r.out.food != null) {
    const mixed = r.mixed && new Set(b.items).size >= 3 ? r.mixed : 0;   // 3 different crops
    const made = Math.floor(1.5 * b.items.reduce((n, id) => n + (ITEMS[id] ? ITEMS[id].food : 1), 0)) + r.out.food + mixed + (hasPerk(s, 'cooking', 0) ? 1 : 0);
    s.food += made; s.stats.cooked += made;
    ev(s, {type: 'float', ...at, text: t('sim.float.food_gain', {n: made}), color: '#f4a261'});
  } else if (r.out.items) {
    for (const [id, n0] of Object.entries(r.out.items)) {
      const n = n0 + (r.station === 'crafting' && id === 'plank' && hasPerk(s, 'crafting', 1) ? 2 : 0) + (r.station === 'brewing' && hasPerk(s, 'brewing', 1) ? 1 : 0);
      for (let i = 0; i < n; i++) b.out.push(id); logItem(s, id, n);   // a pet carries it to storage (the collect job)
      s.stats[r.station === 'brewing' ? 'brewed' : 'crafted'] = (s.stats[r.station === 'brewing' ? 'brewed' : 'crafted'] || 0) + n;
      ev(s, {type: 'float', ...at, text: t('sim.float.item_gain', {n, item: ITEMS[id].name.toLowerCase()}), color: '#9be564'});
    }
  } else if (r.out.tool) {
    const [tool, k] = r.out.tool;
    if (s.tools[tool] < k) { s.tools[tool] = k; ev(s, {type: 'tool', tool, tier: k, ...at}); }
    else for (const id of b.items) putItem(s, id);   // already have it (made elsewhere): materials back
    b.recipe = null;   // a tool is made once: the bench waits for a new order
  }
  addXP(s, r.station, r.xp, null);
  b.items = []; b.t = 0;
}

// ---------- task board ----------
const KIND_SKILL = {crop: 'farming', fish: 'fishing', forage: 'foraging', wood: 'foraging', fungus: 'foraging', ore: 'mining', gem: 'mining', made: 'crafting', brew: 'brewing', bee: 'beekeeping'};
const board = s => readyOf(s, 'board')[0];
function newOrder(s, forceItem) {
  const taken = new Set(s.orders.map(o => o.item));
  const pool = Object.keys(s.log).filter(id => ITEMS[id] && !ITEMS[id].rare && !taken.has(id) && KIND_SKILL[ITEMS[id].kind]);
  const fq = forceItem !== undefined ? forceItem : forced(s, 'order');
  if (!pool.length && fq === undefined) return null;
  if (fq !== undefined && !(ITEMS[fq] && KIND_SKILL[ITEMS[fq].kind])) throw new Error('no task board order for ' + fq);
  const id = fq !== undefined ? fq : pool[Math.floor(rand(s) * pool.length)], it = ITEMS[id], fl = levelEq(s, KIND_SKILL[it.kind]);   // the level of the order's own skill
  const n = Math.max(2, Math.min(30, Math.round((20 + fl * 5) / it.value)));
  const o = {id: s.nextId++, item: id, n, coins: Math.round(n * it.value * ORDERS.pay), skill: KIND_SKILL[it.kind],
    xp: Math.round(n * it.value * ORDERS.xp), bonus: null, state: 'open', reserved: [], items: []};
  const bq = forced(s, 'bonus');
  if (bq !== undefined ? bq !== 'none' : rand(s) < ORDERS.bonus) { const [bid, bn] = bq !== undefined ? ORDERS.bonusItems.find(b => b[0] === bq) : ORDERS.bonusItems[Math.floor(rand(s) * ORDERS.bonusItems.length)]; o.bonus = [bid, bn]; }
  return o;
}
export function addOrder(s, item) {   // dev: the next task board order now (item optional), through the real order maker
  const o = newOrder(s, item); if (o) { s.orders.push(o); ev(s, {type: 'order'}); } return o;
}
function stepOrders(s, dt) {
  if (!board(s) || s.orders.length >= orderSlots(s)) { s.orderT = 0; return; }
  s.orderT += dt;
  if (s.orderT >= ORDERS.every || !s.orders.length) { const o = newOrder(s); if (o) { s.orders.push(o); ev(s, {type: 'order'}); } s.orderT = 0; }
}
// Deliver: the items are taken from storage now and a hauler carries them to the board.
export function deliverOrder(s, oid) {
  const o = s.orders.find(o => o.id === oid);
  if (!o || o.state !== 'open' || !board(s) || (s.items[o.item] || 0) < o.n) return false;
  takeItem(s, o.item, o.n); o.reserved = Array(o.n).fill(o.item); o.state = 'deliver'; return true;
}
export function skipOrder(s, oid) {
  const o = s.orders.find(o => o.id === oid); if (!o) return false;
  for (const id of [...o.items, ...o.reserved]) putItem(s, id);
  s.orders.splice(s.orders.indexOf(o), 1); s.orderT = 0; ev(s, {type: 'order'}); return true;
}
function completeOrder(s, o) {
  const b = board(s), at = b ? {x: b.x + b.fw / 2, z: b.z + b.fd / 2} : {x: 0, z: 0};
  s.coins += o.coins; s.stats.earned += o.coins; s.stats.orders = (s.stats.orders || 0) + 1;
  addXP(s, o.skill, o.xp, null);
  if (o.bonus) { const [id, n] = o.bonus; if (id === 'food') s.food += n; else if (ITEMS[id]) { putItem(s, id, n); logItem(s, id, n); } }
  s.orders.splice(s.orders.indexOf(o), 1);
  ev(s, {type: 'float', ...at, text: '+' + o.coins, color: '#ffd166'}); ev(s, {type: 'order', done: o.item});
}

// ---------- expeditions ----------
// pets that can go: grown up and not already away. A busy pet (working, resting, hungry, going home) drops what it does
// and goes (Binaya, 2026-11-28: "pets even when busy can go on expeditions and fight").
export const canCrew = a => a.kind !== 'farmer' && !a.baby && a.mode !== 'away';
export function tripProblem(s, to, ids) {
  const e = EXPEDITIONS[to], bl = readyOf(s, 'balloon')[0];
  if (!e || !bl) return 'balloon';
  if (s.trip) return 'away';   // the balloon is out on a trip (a Sky Route run does not use it)
  if (levelOf(s, 'petcare') < e.fl) return 'level';   // e.fl = the Pet care level that opens the trip
  const crew = ids.map(id => s.agents.find(a => a.id === id));
  if (!crew.length || crew.length > MAX_CREW || crew.some(a => !a || !canCrew(a)) || new Set(ids).size !== ids.length) return 'crew';
  if (s.food < e.food * crew.length) return 'food';
  return null;
}
export function sendTrip(s, to, ids) {
  if (tripProblem(s, to, ids)) return false;
  const e = EXPEDITIONS[to];
  s.food -= e.food * ids.length;
  for (const id of ids) {
    const a = s.agents.find(a => a.id === id);
    dropJob(s, a);
    a.steps = []; a.job = null; a.mode = 'away'; a.anim = 'stand';
  }
  s.trip = {to, t: 0, crew: [...ids]};
  ev(s, {type: 'trip', go: true}); return true;
}
function landTrip(s) {
  const tr = s.trip, e = EXPEDITIONS[tr.to], bl = readyOf(s, 'balloon')[0] || s.buildings.find(b => b.kind === 'house');
  const crew = tr.crew.map(id => s.agents.find(a => a.id === id)).filter(Boolean), got = {};
  const add = (id, n) => { got[id] = (got[id] || 0) + n; };
  for (const a of crew) {
    const rolls = e.rolls + Math.floor(petLevel(a) / 5);
    for (let i = 0; i < rolls; i++) {
      const lq = forced(s, 'loot');
      const [id, , [lo, hi]] = lq !== undefined ? e.loot.find(l => l[0] === lq) || [lq, 0, [1, 1]] : pickW(s, e.loot, l => l[1]);
      const n = lo + Math.floor(rand(s) * (hi - lo + 1));
      if (id === 'coins') { s.coins += n; s.stats.earned += n; add('coins', n); }
      else if (id.startsWith('seed:')) {
        const c = id.slice(5);
        if (!s.crops.includes(c)) { s.crops.push(c); s.found['seed:' + c] = true; add(id, 1); }
        else { const v = cropById[c].sell * 3; s.coins += v; s.stats.earned += v; add('coins', v); }   // already have it: sold
      } else if (id.startsWith('egg:')) {   // a new kind unlocks its egg; one already found pays coins (half the egg's price now), never a free egg
        const k = id.slice(4);
        if (!s.found[k]) { s.found[k] = true; add(id, 1); }
        else { const v = Math.max(1, Math.round(eggCost(s, k).coins / 2)); s.coins += v; s.stats.earned += v; add('coins', v); }
      }
      else if (ITEMS[id]) { if (bl.out) for (let k = 0; k < n; k++) bl.out.push(id); else putItem(s, id, n); logItem(s, id, n); add(id, n); }
    }
  }
  const [ux, uz] = useCell(s, bl);   // they step off in front, spread over that one cell (never onto a tree or off the edge)
  for (const a of crew) { a.mode = 'idle'; a.x = Math.floor(ux) + 0.2 + rand(s) * 0.6; a.z = uz + (rand(s) - 0.5) * 0.3; a.energy = Math.min(a.energy, 2); petXP(s, a, PET_LV.trip); }
  s.stats.trips = (s.stats.trips || 0) + 1;
  s.trip = null;
  ev(s, {type: 'trip', back: true, to: tr.to, loot: got});
}

// Sky Route runs (voyage.js): the pets leave the island like a trip crew, and step off at the Battle Ring when the run ends.
export function sendAway(s, ids) {
  for (const id of ids) {
    const a = s.agents.find(a => a.id === id); if (!a) continue;
    dropJob(s, a);
    a.steps = []; a.job = null; a.mode = 'away'; a.anim = 'stand';
  }
}
export function landPets(s, ids) {
  const bl = readyOf(s, 'ring')[0] || s.buildings.find(b => b.kind === 'house');
  const [ux, uz] = useCell(s, bl);
  for (const id of ids) {
    const a = s.agents.find(a => a.id === id); if (!a || a.mode !== 'away') continue;
    a.mode = 'idle'; a.x = Math.floor(ux) + 0.2 + rand(s) * 0.6; a.z = uz + (rand(s) - 0.5) * 0.3;
  }
}

// ---------- one-time rewards (milestones, full log pages) ----------
// Pays `reward` ({coins, food, items}) once per key; s.claimed remembers it. The goals themselves live in goals.js.
export function claim(s, key, reward) {
  if (!key || s.claimed[key]) return false;
  s.claimed[key] = true;
  if (reward && reward.coins) { s.coins += reward.coins; s.stats.earned += reward.coins; }
  if (reward && reward.food) s.food += reward.food;
  for (const [id, n] of Object.entries((reward && reward.items) || {})) if (ITEMS[id] && n > 0) putItem(s, id, n);
  return true;
}

// ---------- Plant Mastery (Part 7a) ----------
// Stars come straight from the Almanac's picked count (s.almanac[id].n), so they need no counter of their own. s.mastery.seen[id] = the stars
// already paid, so a new star is noticed once. Star 1 and 2 are multipliers (harvestValue); star 3 pays a Farming XP lump (claim key m3:<id>). The star total pays MASTERY_MARKS once each (claim key ms:<n>); a mark's perk stays on while the total holds.
const MNEEDS = {};   // cache: the picks each star needs, per plant
export const masteryNeedsOf = id => MNEEDS[id] || (MNEEDS[id] = masteryNeeds(cropById[id]));
export const masteryStars = (s, id) => { if (!cropById[id]) return 0; const n = pickedOf(s, id); return masteryNeedsOf(id).filter(k => n >= k).length; };
export const MASTERY_TOTAL = Object.keys(cropById).length * 3;   // 174
export const masteryTotal = s => { let n = 0; for (const id in cropById) n += masteryStars(s, id); return n; };
export const masteryPerk = (s, perk) => { const m = MASTERY_MARKS.find(m => m.perk === perk); return !!m && masteryTotal(s) >= m.n; };
export const masteryTitle = s => masteryPerk(s, 'title') ? t('sim.mastery.title') : '';
export function masteryCheck(s, quiet = false, only = null) {
  const m = s.mastery || (s.mastery = {seen: {}}); let any = false;
  for (const id of only ? [only] : Object.keys(cropById)) {
    const st = masteryStars(s, id);
    if (st <= (m.seen[id] | 0)) continue;
    m.seen[id] = st; any = true;
    if (st >= 3 && claim(s, 'm3:' + id, null)) addXP(s, 'farming', Math.round(MASTERY.lump * cropById[id].xp), null);
    if (!quiet) ev(s, {type: 'star', id, n: st});
  }
  if (!any) return;
  const total = masteryTotal(s);
  for (const mk of MASTERY_MARKS) if (total >= mk.n && claim(s, 'ms:' + mk.n, mk.reward) && !quiet) ev(s, {type: 'mark', n: mk.n, text: mk.text});
}
export const orderSlots = s => ORDERS.slots + (masteryPerk(s, 'orders') ? MASTERY.orderSlots : 0);

// ---------- Workshops (Part 7b) ----------
// A workshop (mill, jamhouse, press, loom) is a station with a queue: b.queue = recipe ids (slots = wsSlots(b.lv)), the head is b.recipe. The
// haulers and the collector work as for any station. b.made = goods made, b.lv = workshop level 1-5, b.loop = the queue repeats.
const WS_KINDS = ['mill', 'jamhouse', 'press', 'loom'];
export const isWorkshop = b => !!BUILDINGS[b.kind].workshop;
export const wsUpgradeCost = b => b.lv >= WS_MAX ? null : wsUpgrade(b.kind, b.lv);
// why a workshop can't go up a level: null, 'max', 'made' (too few goods), 'locked' (Farm level), 'poor'
export function wsUpgradeProblem(s, b) {
  if (!isWorkshop(b) || !ready(b)) return 'kind';
  if (b.lv >= WS_MAX) return 'max';
  if (b.made < WS_MADE[b.lv]) return 'made';
  if (!isUnlocked(s, 'ws:' + (b.lv + 1))) return 'locked';
  const c = wsUpgradeCost(b);
  if (s.coins < c.coins || Object.entries(c.items).some(([id, n]) => (s.items[id] || 0) < n)) return 'poor';
  return null;
}
export function upgradeWorkshop(s, id) {
  const b = s.buildings.find(b => b.id === id);
  if (!b || wsUpgradeProblem(s, b)) return false;
  const c = wsUpgradeCost(b); s.coins -= c.coins;
  for (const [i, n] of Object.entries(c.items)) takeItem(s, i, n);
  b.lv++; ev(s, {type: 'wsup', id: b.id, lv: b.lv}); return true;
}
// a new head recipe: whatever the old one held goes back to storage
function wsHead(s, b) {
  const head = b.queue[0] || null;
  if (head === b.recipe) return;
  for (const it of [...b.items, ...b.reserved]) putItem(s, it);
  b.items = []; b.reserved = []; b.t = 0; b.recipe = head; b.hauler = null;
}
export function queueRecipe(s, id, rid) {
  const b = s.buildings.find(b => b.id === id);
  if (!b || !isWorkshop(b) || !ready(b) || b.queue.length >= wsSlots(b.lv) || recipeProblem(s, b, rid)) return false;
  b.queue.push(rid); wsHead(s, b); return true;
}
export function unqueueRecipe(s, id, i) {
  const b = s.buildings.find(b => b.id === id);
  if (!b || !isWorkshop(b) || !(i >= 0 && i < b.queue.length)) return false;
  b.queue.splice(i, 1); wsHead(s, b); return true;
}
export function setLoop(s, id, on) { const b = s.buildings.find(b => b.id === id); if (!b || !isWorkshop(b)) return false; b.loop = !!on; return true; }
function stepWorkshop(s, b, r, dt) {
  b.t += dt * wsSpeed(b.lv);
  if (b.t < r.time) return;
  if (b.out.length >= OUT_CAP) { b.t = r.time; return; }   // the out box is full: wait for a pet to carry it away
  const at = {x: b.x + b.fw / 2, z: b.z + b.fd / 2};
  for (const [id, n] of Object.entries(r.out.items)) { for (let i = 0; i < n; i++) b.out.push(id); logItem(s, id, n); ev(s, {type: 'float', ...at, text: t('sim.float.item_gain', {n, item: ITEMS[id].name.toLowerCase()}), color: '#9be564'}); }
  s.stats.goods = (s.stats.goods || 0) + 1; b.made++;
  addXP(s, 'crafting', r.xp, null);
  b.items = []; b.t = 0;
  if (b.loop) b.queue.push(b.queue.shift()); else b.queue.shift();
  wsHead(s, b);
}

// ---------- Market wagon (Part 7c) ----------
// s.wagon = {c: contracts, gap: seconds to the next one, n: contracts made so far, credit: {decor kind: free placements won}}.
// A contract: {id, lines: [{item, n}], coins, xp, prize, left, total, gold}. It only asks for goods a built workshop can make now.
export const wagonOf = s => readyOf(s, 'wagon')[0] || null;
export const makeableGoods = s => TRADE.filter(g => readyOf(s, g.ws).some(b => b.lv >= g.wl) && isUnlocked(s, 'rec:' + g.id));
export const giftCredit = (s, kind) => (s.wagon && s.wagon.credit && s.wagon.credit[kind]) || 0;
function newContract(s) {
  const goods = makeableGoods(s); if (!goods.length) return null;
  const fl = levelEq(s, 'farming'), target = WAGON.target(fl), lines = [], pool = goods.slice();
  const nGoods = Math.min(pool.length, rand(s) < 0.5 ? 1 : 2);
  for (let i = 0; i < nGoods; i++) { const g = pool.splice(Math.floor(rand(s) * pool.length), 1)[0]; lines.push({item: g.id, n: Math.max(1, Math.min(12, Math.round(target / g.value)))}); }
  const crops = s.crops.filter(id => cropById[id] && !cropById[id].orchard && ITEMS[id]);
  if (crops.length) { const id = crops[Math.floor(rand(s) * crops.length)]; lines.push({item: id, n: Math.max(2, Math.min(30, Math.round(target / ITEMS[id].value)))}); }
  const gold = isUnlocked(s, 'sys:gold') && rand(s) < WAGON.goldChance, worth = lines.reduce((n, l) => n + ITEMS[l.item].value * l.n, 0), [lo, hi] = WAGON.time;
  const total = Math.round(lo + rand(s) * (hi - lo)), mul = gold ? WAGON.goldMul : 1, span = xpToNext(levelOf(s, 'farming'));
  let prize = null;
  if (gold || rand(s) < WAGON.prize) {
    const kinds = ['part']; if (isUnlocked(s, 'sys:prizes')) { const rare = CROPS.filter(c => c.rare && !s.crops.includes(c.id)); if (rare.length) kinds.push('seed'); kinds.push('decor'); }
    const k = kinds[Math.floor(rand(s) * kinds.length)];
    if (k === 'seed') prize = {kind: 'seed', id: CROPS.filter(c => c.rare && !s.crops.includes(c.id))[0].id};
    else if (k === 'decor') prize = {kind: 'decor', id: WAGON_DECOR[Math.floor(rand(s) * WAGON_DECOR.length)]};
    else prize = {kind: 'part', items: WAGON_PARTS[fl < 30 ? 0 : fl < 40 ? 1 : 2]};
  }
  return {id: s.nextId++, lines, coins: Math.round(worth * WAGON.pay * mul), xp: Math.round(span * WAGON.xp * (lines.length / 2.5) * mul), prize, left: total, total, gold};
}
export function wagonFill(s, all = false) {
  const w = s.wagon; let made = 0;
  while (w.c.length < WAGON.slots) { const c = newContract(s); if (!c) break; w.c.push(c); w.n++; made++; if (!all) break; }
  if (made) ev(s, {type: 'wagon'});
  return made;
}
function stepWagon(s, dt) {
  const w = s.wagon; if (!wagonOf(s)) return;
  for (let i = w.c.length - 1; i >= 0; i--) { w.c[i].left -= dt; if (w.c[i].left <= 0) { w.c.splice(i, 1); w.gap = Math.min(w.gap, WAGON.gap); ev(s, {type: 'wagon'}); } }
  if (w.c.length >= WAGON.slots) return;
  if (!w.n) { wagonFill(s, true); w.gap = WAGON.gap; return; }   // the first visit brings every contract at once
  if ((w.gap -= dt) <= 0) { wagonFill(s); w.gap = WAGON.gap; }
}
// why a contract can't be delivered: null, 'wagon' (not built), 'gone', 'items' (a line is short)
export function wagonProblem(s, cid) {
  const c = s.wagon.c.find(c => c.id === cid);
  if (!wagonOf(s)) return 'wagon';
  if (!c) return 'gone';
  return c.lines.some(l => (s.items[l.item] || 0) < l.n) ? 'items' : null;
}
export function deliverContract(s, cid) {
  if (wagonProblem(s, cid)) return false;
  const w = s.wagon, c = w.c.find(c => c.id === cid);
  for (const l of c.lines) takeItem(s, l.item, l.n);
  s.coins += c.coins; s.stats.earned += c.coins; s.stats.contracts = (s.stats.contracts || 0) + 1;
  addXP(s, 'farming', c.xp, null);
  const p = c.prize;
  if (p) {
    if (p.kind === 'part') for (const [i, n] of Object.entries(p.items)) { putItem(s, i, n); logItem(s, i, n); }
    else if (p.kind === 'seed') { if (!s.crops.includes(p.id)) { s.crops.push(p.id); s.found['seed:' + p.id] = true; } }
    else w.credit[p.id] = (w.credit[p.id] || 0) + 1;
  }
  w.c.splice(w.c.indexOf(c), 1); w.gap = Math.min(w.gap, WAGON.gap);
  ev(s, {type: 'contract', id: c.id, coins: c.coins, xp: c.xp, prize: p, gold: c.gold}); return true;
}

// ---------- beehives ----------
// What feeds a hive: every MATURE orchard plant (g = 1) with a plot cell within HIVE.reach of the hive gives its `nectar`; the best
// one (highest tier) sets the honey type. Wild flowers and flower pots do not count. Bee flower crops (growing or ripe) add
// 10% each to the speed, up to +40%. Cached 5 s: {n: nectar, honey: honey item id, plant: the best plant or null, bee}.
export function hiveFeed(s, b) {
  const c = (s._hf || (s._hf = new Map())).get(b.id);
  if (c && s.time - c.t < 5 && c.t <= s.time) return c;
  let n = 0, best = null, bees = 0; const seen = new Set();
  for (let dx = -HIVE.reach; dx <= HIVE.reach; dx++) for (let dz = -HIVE.reach; dz <= HIVE.reach; dz++) {
    const t = tileAt(s, b.x + dx, b.z + dz); if (!t || !t.soil) continue;
    const p = plotAt(s, t.x, t.z); if (!p || !p.crop || seen.has(p)) continue;
    seen.add(p); const C = cropById[p.crop.id];
    if (C.orchard && p.crop.g >= 1) { n += C.nectar; if (!best || C.ord > best.ord) best = C; }
    else if (C.bee) bees++;   // a growing or ripe bee flower
  }
  const r = {n, honey: best ? best.honey : 'honey', plant: best, bee: Math.min(BEE_MAX, BEE_PER * bees), t: s.time};
  s._hf.set(b.id, r); return r;
}
export const hiveNectar = (s, b) => hiveFeed(s, b).n;
export const hiveBee = (s, b) => hiveFeed(s, b).bee;
export const hiveHoney = (s, b) => hiveFeed(s, b).honey;
// jars per second for a hive: nothing without a mature orchard plant in reach
export const hiveRate = (s, b) => { const f = hiveFeed(s, b); return f.n > 0 ? (HIVE.base + HIVE.per * Math.min(HIVE.flowers, f.n)) / HIVE.jar * (hasPerk(s, 'beekeeping', 0) ? 1.25 : 1) * (1 + f.bee) : 0; };
function stepHives(s, dt) {
  for (const b of readyOf(s, 'hive')) {
    if (b.honey >= HIVE.max) continue;
    const was = Math.floor(b.honey); b.honey = Math.min(HIVE.max, b.honey + hiveRate(s, b) * dt);
    if (Math.floor(b.honey) !== was) ev(s, {type: 'hive', id: b.id});
  }
  for (const b of readyOf(s, 'quarry')) {   // quarries fill on the same timer system as hives (dev isolation name 'hives')
    if (b.ore >= QUARRY.max) continue;
    const was = Math.floor(b.ore); b.ore = Math.min(QUARRY.max, b.ore + dt / quarryTime(s, b));
    if (Math.floor(b.ore) !== was) ev(s, {type: 'quarry', id: b.id});
  }
}
// ---------- quarries (v1.24) ----------
// A quarry (b.ore = loads waiting, b.lv = upgrade level 0-3) fills one load per QUARRY.time[lv] s (Strong arm and Prospector are for
// rocks only). The farmer, or a pet on Mining, empties it: each load is QUARRY.stone stone and one roll of ORES by Mining level, with the
// weight of every ore but stone multiplied by QUARRY.ore[lv].
export const quarryTime = (s, b) => QUARRY.time[b.lv | 0];
export const quarryUpProblem = (s, b) => !b || b.kind !== 'quarry' || b.build || b.rb ? 'busy' : (b.lv | 0) >= QUARRY.up.length ? 'max' : null;
export const quarryUpCost = b => QUARRY.up[b.lv | 0] || null;
export function upgradeQuarry(s, id) {
  const b = s.buildings.find(o => o.id === id);
  if (quarryUpProblem(s, b) || !pay(s, quarryUpCost(b))) return false;
  b.lv = (b.lv | 0) + 1; ev(s, {type: 'quarry', id: b.id}); return true;
}
// the ore of one load, rolled now (the Quarry job and the tests use it)
export const quarryOre = (s, b) => rollOre(s, QUARRY.ore[b.lv | 0]);

// ---------- critters ----------
// Critters flutter around while the game runs. They are never saved (a reload starts with a quiet sky). Each sits at
// a spot, hops to a new one now and then, and flies off after a while. Click one with the bug net: you swing at it (swingNet).
export const crittersOf = s => s._crit || (s._crit = []);
// Critters show up near things, not on land types (v1.24): each CRITTERS row has near = [kinds, radius]. The things are trees, rocks,
// bushes and wild flowers (any growth stage), crops, mature orchard plants and built fishponds, ponds, flower pots, lamps and hives.
// Cached for 5 s: {kind: [[x, z], ...]}.
function critSources(s) {
  const c = s._cs; if (c && c.t <= s.time && s.time - c.t < 5) return c.m;
  const m = {}, add = (k, x, z) => (m[k] || (m[k] = [])).push([x, z]);
  for (const t of featTiles(s)) add(t.n.k, t.x, t.z);
  for (const b of s.buildings) if (built(b) && ['fishpond', 'pond', 'fpot', 'lamp', 'hive'].includes(b.kind)) add(b.kind, b.x, b.z);
  for (const t of farmPlots(s)) if (t.crop) { if (!cropById[t.crop.id].orchard) add('crop', t.x, t.z); else if (t.crop.g >= 1) add('orchard', t.x, t.z); }
  s._cs = {t: s.time, m}; return m;
}
const critSpots = (s, C) => { const m = critSources(s); return C.near[0].flatMap(k => m[k] || []); };
// not on the island's rim: a critter there hangs over the edge (and is hard to reach with the net)
const inland = (s, t) => tileAt(s, t.x - 1, t.z) && tileAt(s, t.x + 1, t.z) && tileAt(s, t.x, t.z - 1) && tileAt(s, t.x, t.z + 1);
const critterOk = (s, C, t) => !!t && !inGh(t.x) && !blocked(t) && !t.b && !!inland(s, t);   // not inside a building's model
// The player's own net swing (v1.40): at once, no farmer. `id` = the critter the pointer is on (optional); without it the nearest critter
// within CATCH.reach of (x, z) is swung at. Returns false (nothing happens) without the net tool or inside the cooldown, else
// 'hit' / 'miss' / 'whiff' (no critter near: only the swing shows). A miss startles the critter: it hops a short way and can be swung at again.
export function swingNet(s, x, z, id) {
  if (!toolUnlocked(s, 'net') || (s._swingCd || 0) > 0) return false;
  s._swingCd = CATCH.swing;
  let c = id ? crittersOf(s).find(c => c.id === id) : null;
  if (!c) { let bd = CATCH.reach; for (const o of crittersOf(s)) { const d = Math.hypot(o.x - x, o.z - z); if (d < bd) { bd = d; c = o; } } }
  if (!c) { ev(s, {type: 'swing', x, z}); return 'whiff'; }
  const C = CRITTERS[c.k], nq = forced(s, 'net'), ok = nq !== undefined ? nq : rand(s) < Math.min(0.97, CATCH.chance(levelOf(s, 'catching')) + (hasPerk(s, 'catching', 0) ? 0.15 : 0));
  ev(s, {type: 'swing', x: c.x, z: c.z});
  if (ok) {
    crittersOf(s).splice(crittersOf(s).indexOf(c), 1);
    logItem(s, 'c:' + c.k); s.coins += C.coins; s.stats.earned += C.coins; s.stats.critters = (s.stats.critters || 0) + 1;
    addXP(s, 'catching', C.xp, null);
    ev(s, {type: 'float', x: c.x, z: c.z, text: '+' + C.coins, color: '#ffd166'});
  } else {
    addXP(s, 'catching', 1, null);
    for (let i = 0; i < 8; i++) {   // startled: a short hop to a fitting cell
      const a = rand(s) * Math.PI * 2, r = CATCH.startle[0] + rand(s) * (CATCH.startle[1] - CATCH.startle[0]), nx = c.x + Math.cos(a) * r, nz = c.z + Math.sin(a) * r;
      if (critterOk(s, C, tileAt(s, Math.floor(nx), Math.floor(nz)))) { c.x = nx; c.z = nz; break; }
    }
    c.hop = CATCH.hop[0];
  }
  ev(s, {type: 'critter', id: c.id, k: c.k, ok, caught: true, by: 'player', x: c.x, z: c.z});
  return ok ? 'hit' : 'miss';
}
function stepCritters(s, dt) {
  const list = crittersOf(s), night = isNight(s.time);
  if (s._swingCd > 0) s._swingCd = Math.max(0, s._swingCd - dt);
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i], C = CRITTERS[c.k];
    c.t += dt;
    if (c.t >= c.life || ((C.when === 'night') !== night && c.t > 3)) { list.splice(i, 1); ev(s, {type: 'critter', id: c.id, gone: true}); continue; }
    c.hop -= dt;
    if (c.hop > 0) continue;
    c.hop = CATCH.hop[0] + rand(s) * (CATCH.hop[1] - CATCH.hop[0]);
    const nx = c.x + (rand(s) - 0.5) * 4, nz = c.z + (rand(s) - 0.5) * 4;
    if (critterOk(s, C, tileAt(s, Math.floor(nx), Math.floor(nz)))) { c.x = nx; c.z = nz; }
  }
  s._critT = (s._critT || 0) + dt;
  if (s._critT < CATCH.every || list.length >= CATCH.max + (hasPerk(s, 'catching', 1) ? 1 : 0)) return;
  s._critT = 0;
  const lv = levelOf(s, 'catching');
  const pool = CRITTER_ORDER.filter(k => { const C = CRITTERS[k]; return C.lvl <= lv && (C.when === 'night') === night && critSpots(s, C).length > 0; });   // a kind needs something it likes on the farm
  const fq = forced(s, 'critter');
  if (!pool.length && fq === undefined) return;
  spawnCritter(s, fq !== undefined ? fq : pickW(s, pool, k => CRITTERS[k].w));
}
// a critter of kind k appears on a random fitting cell (or on `at` = a cell {x, z}); null if it has no cell. Night critters leave by day.
// Without `at` it picks a random thing the kind likes and a cell within its radius; `loose` (the dev tools) takes any fitting cell.
export function spawnCritter(s, k, at, loose = false) {
  const C = CRITTERS[k], list = crittersOf(s);
  let t = null;
  if (at) { t = tileAt(s, at.x, at.z); if (!critterOk(s, C, t)) return null; }
  else {
    const spots = critSpots(s, C), r = C.near[1];
    for (let i = 0; i < 16 && !t && spots.length; i++) {
      const p = spots[Math.floor(rand(s) * spots.length)], u = tileAt(s, p[0] + Math.round((rand(s) * 2 - 1) * r), p[1] + Math.round((rand(s) * 2 - 1) * r));
      if (critterOk(s, C, u)) t = u;
    }
    if (!t && loose) { const cells = s.tiles.filter(u => critterOk(s, C, u)); if (cells.length) t = cells[Math.floor(rand(s) * cells.length)]; }
    if (!t) return null;
  }
  s._cid = (s._cid | 0) + 1;
  list.push({id: s._cid, k, x: t.x + 0.2 + rand(s) * 0.6, z: t.z + 0.2 + rand(s) * 0.6, t: 0,
    life: CATCH.life[0] + rand(s) * (CATCH.life[1] - CATCH.life[0]), hop: CATCH.hop[0] + rand(s) * (CATCH.hop[1] - CATCH.hop[0])});
  ev(s, {type: 'critter', id: s._cid, born: true});
  return list[list.length - 1];
}

// the end of a cast: treasure or a fish (also called by the dev tools: dev.force('catch'))
export const castResult = (s, a) => reelIn(s, a, levelOf(s, 'fishing') + s.tools.rod + (badgeMods(s).nightLuck && isNight(s.time) ? 1 : 0));   // the Moon Badge: at night the catch is one level better
function reelIn(s, a, lv) {
  const fq = forced(s, 'fish');
  if (fq === 'treasure' || (fq === undefined && hasPerk(s, 'fishing', 1) && rand(s) < FISHING.treasure)) {
    const c = FISHING.treasureCoins(lv); s.coins += c; s.stats.earned += c; addXP(s, 'fishing', 5, a);
    ev(s, {type: 'float', x: a.x, z: a.z, text: t('sim.float.treasure', {n: c}), color: '#ffd166'}); ev(s, {type: 'catch', id: a.id, item: null});
    return;
  }
  const f = fq !== undefined ? fishById[fq] : pickW(s, FISH.filter(f => f.lvl <= lv), f => f.w);
  if (roomOf(a) > 0) a.carry.push(f.id); else storeItems(s, [f.id], a, true);
  a._last = f.id; s.coins += f.value; s.stats.caught++; s.stats.earned += f.value; logItem(s, f.id); addXP(s, 'fishing', f.xp, a);
  if (a.kind === 'farmer') { a.held = f.id; act(a, 0.55, () => { a.held = null; }, 'lift'); }
  ev(s, {type: 'float', x: a.x, z: a.z, text: '+' + f.value, color: '#ffd166'}); ev(s, {type: 'catch', id: a.id, item: f.id});
}

// ---------- jobs ----------
// A job is {kind, next(a) -> bool}. next() queues steps and returns false when the trip is over.
// Each job belongs to an activity; pets do the jobs of their assigned activity, the farmer does the rest.
const near = (s, a, list, o = 0.5) => { let best = null, bd = 1e9; const tt = list.length > 1 ? travelTime(s, a) : null; for (const t of list) { const d = tt ? tt(t.x + o, t.z + o) : 0; if (d < bd) { bd = d; best = t; } } return best; };   // the one reached first
// Which plot a worker takes next (v1.14): the lowest walking time (travelTime, in grass cells) - NEED_PULL * seconds the plot has waited (pull capped), so far
// plots that nobody reached get their turn. Plots are measured from their middle, where workers stand. t._need = {k: what it
// waits for, t: game time it began waiting}; not saved, cleared when the plot is served, a missing one starts counting now.
const NEED_PULL = 0.25, NEED_PULL_MAX = 30;   // cells of pull per second waited, and the most it can add up to
function nearPlot(s, a, list, kind) {
  let best = null, bs = 1e9; const tt = list.length > 1 ? travelTime(s, a) : null;
  for (const t of list) {
    if (!t._need || t._need.k !== kind) t._need = {k: kind, t: s.time};
    const sc = (tt ? tt(t.x + 1, t.z + 1) : 0) - Math.min(NEED_PULL_MAX, NEED_PULL * (s.time - t._need.t));
    if (sc < bs) { bs = sc; best = t; }
  }
  return best;
}
const dry = t => t.crop && t.crop.g < 1 && t.crop.wet <= 0 && !t.res && !cropById[t.crop.id].dry;   // a Dry crop never needs water
// ripe = ready to pick: a crop that is grown, an orchard plant whose fruit is ripe (it is mature once g is 1, then its fruit timer f runs)
export const cropRipe = c => c.g >= 1 && (!cropById[c.id].orchard || c.f >= 1);
const ripe = t => t.crop && cropRipe(t.crop) && !t.res;
// If you are broke and nothing grows, seeds are free so the farm can never stall.
const broke = s => !plots(s).some(t => t.crop) && !s.agents.some(a => a.carry.length) && storedCount(s) === 0 && s.coins < Math.min(...s.crops.map(id => seedCost(s, cropById[id])));
const canSeed = (s, c) => s.coins >= seedCost(s, c) || broke(s);
const plantable = (s, t) => canReplant(s) && t.soil && t.sign && cropById[t.sign] && !t.crop && !t.res && needMet(s, t, cropById[t.sign]) && !rareHeld(s, cropById[t.sign]) && canSeed(s, cropById[t.sign]);
const hasLoot = t => !!(t.n && Array.isArray(t.n.lf) && t.n.lf.length);
const choppable = t => t.n && t.n.k === 'tree' && !t.res && ((t.n.mark && t.n.g >= 1) || hasLoot(t));
const minable = t => t.n && t.n.k === 'rock' && !t.res && ((t.n.mark && t.n.g >= 1) || hasLoot(t));
const forageable = (s, t) => t.n && t.n.k === 'bush' && t.n.g >= 1 && !t.res && levelOf(s, 'foraging') >= BUSHES[t.n.v].lvl;
const go = (a, x, z) => a.steps.push({go: [x, z]});
const goUse = (s, a, b) => go(a, ...useCell(s, b, a));   // from the side nearest to the worker
const act = (a, dur, fn, anim = 'work') => a.steps.push({act: dur / (1 + workFast(a)), fn, anim});   // the skill tree's work speed (fxOf) shortens every swing, pick and load
// take what's in hand to the nearest storage
function deposit(s, a, keep = false) {   // keep: made items (not gathered), so "don't keep" does not sell them
  const all = storages(s), st = nearestB(s, a, all.filter(b => canReach(s, a, ...useCell(s, b, a)))) || nearestB(s, a, all);
  if (!st || !a.carry.length) return false;
  goUse(s, a, st); act(a, 0.4, () => { ev(s, {type: 'store', id: a.id, b: st.id, items: a.carry.slice()}); storeItems(s, a.carry, a, !keep); a.carry = []; }, 'pick'); return true;   // 'store': the view flies the items in one by one
}
// Buildings that make items (stations, the balloon after a trip) keep them in an out box until a pet carries them to
// storage, like a fisher carries the catch. A full box (OUT_CAP) pauses a station.
export const OUT_CAP = 12;
const outOf = s => s.buildings.filter(b => b.out && b.out.length && !b.build && !b.rb);
// Everything a hauler can carry to: stations (their recipe) and the board (orders being delivered).
// {h: the holder with items / reserved / hauler, b: the building to walk to, rid: what it was for}
function haulTargets(s, a) {
  const out = (a ? zB(s, a, stationsOf(s)) : stationsOf(s)).map(b => ({h: b, b, rid: b.recipe}));
  const bd = board(s); if (bd) for (const o of s.orders) if (o.state === 'deliver') out.push({h: o, b: bd, rid: o.id});
  return out;
}
const stillFor = (s, x) => x.h === x.b ? s.buildings.includes(x.b) && x.b.recipe === x.rid : s.orders.includes(x.h) && x.h.state === 'deliver';
const loading = x => x.h.reserved.length > 0 && !x.h.hauler;
const wants = (s, x) => x.h === x.b && RECIPES[x.b.recipe] && !x.b.items.length && !x.b.reserved.length && toolRecipeOk(s, RECIPES[x.b.recipe], x.b) && recipePick(s, RECIPES[x.b.recipe]);
const freePond = (s, a) => zB(s, a, readyOf(s, 'fishpond')).filter(d => (!d.res || d.res === a.id) && (a.kind !== 'farmer' || d.farmer !== false));
const fast = (s, skill, i) => hasPerk(s, skill, i) ? 0.75 : 1;
// ---------- pet work zones (v32) ----------
// A pet (and the farmer, whose home is the house) looks for work only in its zone: the chunks within PET_ZONE chunks (each way, a square) of the chunk of its home building.
// zoneOf gives the zone as [cx0, cz0, cx1, cz1] in chunks, or null when there is no filtering to do (no home, or
// all the land lies inside the zone: a small farm, where every list stays exactly what it was). The plots and features of a zone come
// from per-chunk lists, so a big farm costs the same as a small one.
export const zoneRect = h => { const hx = Math.floor(h.x / CS), hz = Math.floor(h.z / CS); return [hx - PET_ZONE, hz - PET_ZONE, hx + PET_ZONE, hz + PET_ZONE]; };   // the zone square (in chunks) of a home at h
export function areaHomes(s) {   // the home buildings that have at least one pet or the farmer: each is one work area
  const out = new Map(); for (const a of s.agents) { const h = homeOf(s, a); if (h && !out.has(h.id)) out.set(h.id, h); }
  return [...out.values()];
}
export function zoneOf(s, a) {
  const m = a._zn; if (m && m.t === s.time && m.n === s.buildings.length && m.c === s.chunks.length) return m.z;
  const h = homeOf(s, a); let z = null;
  if (h) {
    const b = bounds(s);
    z = zoneRect(h);
    if (z[0] * CS <= b[0] && z[1] * CS <= b[1] && (z[2] + 1) * CS >= b[2] && (z[3] + 1) * CS >= b[3]) z = null;
  }
  a._zn = {t: s.time, n: s.buildings.length, c: s.chunks.length, z}; return z;
}
const inZone = (z, x, zc) => !z || (Math.floor(x / CS) >= z[0] && Math.floor(x / CS) <= z[2] && Math.floor(zc / CS) >= z[1] && Math.floor(zc / CS) <= z[3]);
export const zoneHas = (s, a, x, z) => inZone(zoneOf(s, a), x, z);
function zoneList(s, a, all, slot) {   // the tiles of `all` (plots or features) that are in a's zone
  const z = zoneOf(s, a); if (!z) return all;
  let c = s[slot]; if (!c || c.src !== all) {
    c = s[slot] = {src: all, m: new Map()};
    for (const t of all) { const k = Math.floor(t.x / CS) + ',' + Math.floor(t.z / CS); const l = c.m.get(k); if (l) l.push(t); else c.m.set(k, [t]); }
  }
  const out = [];
  for (let cx = z[0]; cx <= z[2]; cx++) for (let cz = z[1]; cz <= z[3]; cz++) { const l = c.m.get(cx + ',' + cz); if (l) for (const t of l) out.push(t); }
  return out;
}
const zPlots = (s, a) => zoneList(s, a, farmPlots(s), '_cSoil');
const zFeats = (s, a) => zoneList(s, a, featTiles(s), '_cFeat');
const zB = (s, a, list) => { const z = zoneOf(s, a); return z ? list.filter(b => inZone(z, b.x, b.z)) : list; };   // buildings in the zone
// a pet reserves the cell it walks to; s._rt keeps those cells, so letting go of them never searches the whole farm
const reserve = (s, t, a) => { t.res = a.id; (s._rt || (s._rt = new Set())).add(t); };
const releaseAll = (s, a) => { if (!s._rt) return; for (const t of s._rt) { if (t.res === a.id) t.res = null; if (!t.res) s._rt.delete(t); } };

// Picks one ripe plot. a = the worker (the crops go in its hands); a = null is the player inside the greenhouse (the crops go straight to storage).
// A pet never carries more than its limit (Binaya, 2026-11-30: "We shouldn't allow the pet to gather more than they can carry"):
// it takes only what fits; the rest stays on the plant (crop.lf / bush n.lf, saved) for the next trip. The farmer and a tap take all.
const roomOf = a => !a ? Infinity : Math.max(0, carryCap(a) - a.carry.length);   // the farmer has a set limit too (Binaya, 2026-11-30: "Farmer should also have a set carry limit")
function pickPlot(s, t, a) {
  const c = cropById[t.crop.id], v = harvestValue(s, t), pet = a && a.kind !== 'farmer';
  const n = Math.min(v.items, roomOf(a)), all = n >= v.items, part = n / v.items; if (n <= 0) return;
  const cr = t.crop;
  const got = []; for (let i = 0; i < n; i++) got.push(c.id);
  const tr = all ? v.treats : 0, stored = [];   // Sweet's treat comes with the last pick; a pet's (or any treat beyond carry room) goes straight to storage
  let fit = a && !pet ? Math.max(0, roomOf(a) - got.length) : 0;
  for (let i = 0; i < tr; i++) (fit-- > 0 ? got : stored).push('treat');
  if (a) a.carry.push(...got); else stored.push(...got);
  if (stored.length) storeItems(s, stored, null, true);
  s.cropsFound[c.id] = true;
  if (a) a._last = c.id;
  if (!all) cr.lf = v.items - n;   // a partial pick: the plot stays ripe with the rest
  else {
    delete cr.lf;
    if (c.orchard) cr.f = 0; else t.crop = null;   // an orchard plant stays and ripens its next fruit
    if (c.orchard) { /* stays as it is */ }
    else if (c.regrow && (cr.hv | 0) < c.regrow - 1) t.crop = {id: cr.id, g: REGROW_G, wet: 0, q: cr.q | 0, m: cr.m.slice(), r: cr.r | 3, tw: 0, hv: (cr.hv | 0) + 1};   // Regrows: the crop stays at 60% for 3 harvests in all
    else if (hasMut(cr, 'twin') && !cr.tw) t.crop ={id: cr.id, g: TWIN_G, wet: 0, q: cr.q | 0, m: cr.m.slice(), r: 1, tw: 1};   // Twin: regrows once
    t.sign = t.crop || canReplant(s) ? c.id : null;   // Seed Shed: the plot keeps its crop for the planters
    t._last = c.id;                                   // remember last crop on this plot for 1-tap quick replant
    t.lg = canReplant(s) ? cr.q | 0 : 0;   // lineage: only a Seed Shed replants, so only then the grade is kept
    if (t.fert > 0) t.fert--;
  }
  if (a && a.kind === 'farmer') { a.held = c.id; act(a, 0.55, () => { a.held = null; }, 'lift'); }   // hold it up for a moment
  const coins = Math.round(v.coins * part), food = all ? v.food : 0;   // coins and XP per crop taken; Hearty's food with the last pick
  const pc = pet && masteryPerk(s, 'pets') ? Math.round(coins * (MASTERY.pets - 1)) : 0;   // 100-star mark: pet harvests pay 10% more
  s.coins += coins + pc; s.food += food; s.stats.harvested += n; s.stats.earned += coins + pc; logItem(s, c.id, n);
  if (tr) logItem(s, 'treat', tr);
  const al = almanacOf(s, c.id); al.n += n; al.q = Math.max(al.q, cr.q | 0); s.stats.bestGrade = Math.max(s.stats.bestGrade || 0, cr.q | 0);
  if (c.trait === 'pet' && pet && a.st) { a.st.belly = Math.min(100, a.st.belly + PET_BITE); ev(s, {type: 'float', x: a.x, z: a.z - 0.4, text: yumText(), color: '#ffd166'}); }   // Pet snack: the picker eats a bite
  // Lucky Paw keystone: chance on harvest to water a nearby dry plot for free or add a bonus crop
  if (a && fxOf(a).luckypaw > 0 && rand(s) < fxOf(a).luckypaw) {
    const dry = plots(s).find(p => p !== t && p.crop && p.crop.g < 1 && p.crop.wet <= 0 && !cropById[p.crop.id].orchard && Math.hypot(p.x - t.x, p.z - t.z) <= 5);
    if (dry) { dry.crop.wet = wetFor(dry.crop, s); ev(s, {type: 'tile', x: dry.x, z: dry.z, what: 'water'}); }
    else { storeItems(s, [c.id], null, true); s.coins += c.sell; s.stats.earned += c.sell; }
    ev(s, {type: 'float', x: t.x + 1, z: t.z + 0.6, text: t('sim.float.lucky'), color: '#9ef0b0'});
  }
  addXP(s, 'farming', Math.round(v.xp * part * streakMul(s, c)), a); masteryCheck(s, false, c.id);
  ev(s, {type: 'tile', x: t.x, z: t.z, what: 'pick'}); ev(s, {type: 'float', x: t.x + 1, z: t.z + 1, text: '+' + coins, color: '#ffd166'});
}
// The player picks a ripe plot with a tap, inside the greenhouse only (on the farm the farmer and the pets pick). true or false.
export function harvestPlot(s, t) {
  const p = t && t.soil ? plotAt(s, t.x, t.z) : null;
  if (!p || !inGh(p.x) || !p.crop || !cropRipe(p.crop)) return false;
  pickPlot(s, p, null); return true;
}
// (Crop taps, a growth nudge and a hand-pick on the farm, were removed: Binaya, 2026-12-01: "Let's get rid of the being able to tap plants thing.")
// Sparkling forage spots on open grass: gives active players coins, berries, XP or Rain Dew while crops grow.
export function tapSpot(s, id) {
  if (!s.spots || !s.spots.length) return false;
  const idx = s.spots.findIndex(sp => sp.id === id);
  if (idx < 0) return false;
  const sp = s.spots.splice(idx, 1)[0];
  if (sp.kind === 'coin') {
    const c = 6 + Math.floor(rand(s) * 7);
    s.coins += c; s.stats.earned += c;
    ev(s, {type: 'float', x: sp.x, z: sp.z, text: '+' + c, color: '#ffd166'});
  } else if (sp.kind === 'berry') {
    putItem(s, 'berry'); addXP(s, 'farming', 4, null);
    ev(s, {type: 'float', x: sp.x, z: sp.z, text: t('sim.float.item_one', {item: ITEMS.berry.name}), color: '#ff8fa8'});
  } else if (sp.kind === 'dew') {
    for (const p of plots(s)) if (p.crop && p.crop.g < 1 && !inGh(p.x) && !cropById[p.crop.id].orchard && !cropById[p.crop.id].dry && p.crop.wet <= 0) {
      p.crop.wet = wetFor(p.crop, s); ev(s, {type: 'tile', x: p.x, z: p.z, what: 'water'});
    }
    addXP(s, 'farming', 5, null);
    ev(s, {type: 'float', x: sp.x, z: sp.z, text: t('sim.float.dew'), color: '#78c4ff'});
  } else {
    addXP(s, 'farming', 8, null);
    ev(s, {type: 'float', x: sp.x, z: sp.z, text: t('sim.float.sprout', {n: 8}), color: '#9ef0b0'});
  }
  ev(s, {type: 'spot', id: sp.id, kind: sp.kind, x: sp.x, z: sp.z});
  return true;
}
export function tapSpotAt(s, tx, tz) {
  if (!s.spots || !s.spots.length) return false;
  const sp = s.spots.find(q => Math.hypot(q.x - (tx + 0.5), q.z - (tz + 0.5)) <= 1.25);
  return sp ? tapSpot(s, sp.id) : false;
}
function stepSpots(s, dt) {
  if (!s.spots) s.spots = [];
  for (let i = s.spots.length - 1; i >= 0; i--) {
    const sp = s.spots[i], tl = tileAt(s, Math.floor(sp.x), Math.floor(sp.z));
    // something placed on the spot (a building, a nest, a road, tilled soil): nobody can reach it, so the player gets it now
    // (Binaya, 2026-12-01: "Forage spots that are inside of a building can't be reached so they should be picked up if a building gets placed on them")
    if (tl && (tl.soil || tl.b || tl.n || tl.road)) { tapSpot(s, sp.id); continue; }
    sp.t -= dt;
    if (sp.t <= 0) s.spots.splice(i, 1);
  }
  if (s.spots.length >= 3) return;
  s._spotCd = (s._spotCd ?? 4) - dt;
  if (s._spotCd > 0) return;
  s._spotCd = 10 + rand(s) * 6;
  // pick an open grass tile (not soil, not building, not blocked)
  for (let tries = 0; tries < 14; tries++) {
    const tl = s.tiles[Math.floor(rand(s) * s.tiles.length)];
    if (!tl || tl.soil || tl.b || tl.n || tl.road || inGh(tl.x)) continue;
    const x = tl.x + 0.5, z = tl.z + 0.5;
    if (s.spots.some(q => Math.hypot(q.x - x, q.z - z) < 2)) continue;
    const r = rand(s), hasDry = plots(s).some(p => p.crop && p.crop.g < 1 && !inGh(p.x) && !cropById[p.crop.id].orchard && !cropById[p.crop.id].dry && p.crop.wet <= 0);
    const kind = r < 0.45 ? 'coin' : r < 0.70 ? 'berry' : (r < 0.85 && hasDry) ? 'dew' : 'xp';
    s.spots.push({id: s.nextId++, x, z, kind, t: 45});
    break;
  }
}
const JOBS = {
  harvest: {
    cat: 'farming', find: (s, a) => zPlots(s, a).some(ripe),
    make: () => ({kind: 'harvest', stored: false, next(a, s) {
      if (this.stored) return false;
      // next() runs after the last pick's act, so a.carry already holds it: count only the carry (a separate pick
      // counter counted every pick twice and pets went to storage half full). A pick is never split: the last one may go over.
      if (a.carry.length < carryCap(a)) {
        const t = nearPlot(s, a, zPlots(s, a).filter(ripe), 'harvest');
        if (t) {
          reserve(s, t, a); go(a, t.x + 1, t.z + 1);
          act(a, 0.45, () => {
            t.res = null; if (!t.crop || !cropRipe(t.crop)) { t._need = null; return; }
            pickPlot(s, t, a); if (!(t.crop && t.crop.lf)) t._need = null;   // crops left over keep the plot's place in the queue
          }, 'pick');
          return true;
        }
      }
      this.stored = true; return deposit(s, a);
    }}),
  },
  water: {
    cat: 'farming', find: (s, a) => zPlots(s, a).some(dry),
    make: () => ({kind: 'water', next(a, s) {
      const targets = zPlots(s, a).filter(dry);
      if (a.water <= 0) {
        const w = nearestB(s, a, waterSources(s));
        if (this.used || !targets.length || !w) return false;
        goUse(s, a, w); act(a, 0.8, () => { a.water = waterCap(s, a); }, 'pump'); this.used = true; return true;
      }
      const t = nearPlot(s, a, targets, 'water'); if (!t) return false;
      reserve(s, t, a); go(a, t.x + 1, t.z + 1);
      act(a, 0.45, () => {
        t.res = null; t._need = null;
        if (t.crop && t.crop.g < 1 && t.crop.wet <= 0) { t.crop.wet = wetFor(t.crop, s); a.water--; addXP(s, 'farming', 1, a); ev(s, {type: 'tile', x: t.x, z: t.z, what: 'water'}); }
      }, 'water');
      return true;
    }}),
  },
  plant: {
    cat: 'farming', find: (s, a) => zPlots(s, a).some(t => plantable(s, t)),
    make: () => ({kind: 'plant', left: null, next(a, s) {
      if (this.left === null) this.left = a.kind === 'farmer' ? 3 : Math.max(2, carryCap(a));
      if (this.left <= 0) return false;
      const t = nearPlot(s, a, zPlots(s, a).filter(t => plantable(s, t)), 'plant'); if (!t) return false;
      reserve(s, t, a); go(a, t.x + 1, t.z + 1);
      act(a, 0.6 * (1 - 0.15 * s.tools.hoe), () => {
        t.res = null; t._need = null; const c = cropById[t.sign];
        if (c && t.soil && !t.crop && needMet(s, t, c) && canSeed(s, c)) {
          s.coins = Math.max(0, s.coins - seedCost(s, c)); t.crop = newCrop(s, t, c, a); s.stats.planted = (s.stats.planted || 0) + 1; addXP(s, 'farming', 1, a); ev(s, {type: 'tile', x: t.x, z: t.z, what: 'plant'});
        }
        this.left--;
      }, 'plant');
      return true;
    }}),
  },
  // pick ripe bushes (berries, herbs, mushrooms): walk onto them like crops
  forage: {
    cat: 'foraging', find: (s, a) => zFeats(s, a).some(t => forageable(s, t)),
    make: () => ({kind: 'forage', stored: false, next(a, s) {
      if (this.stored) return false;
      if (a.carry.length < carryCap(a)) { // count only the carry, as in harvest
        const t = near(s, a, zFeats(s, a).filter(t => forageable(s, t) && canReach(s, a, t.x + 0.5, t.z + 0.5)));
        if (t) {
          reserve(s, t, a); go(a, t.x + 0.5, t.z + 0.5);
          act(a, 0.6 * fast(s, 'foraging', 0), () => {
            t.res = null; if (!t.n || t.n.k !== 'bush' || t.n.g < 1) return;
            const B = BUSHES[t.n.v], rare = t.n.o && B.rare && B.rare.item === t.n.o, all = t.n.lf > 0 ? t.n.lf : rare ? 1 : B.n;
            const k = Math.min(all, roomOf(a)); if (k <= 0) return;   // only what fits (see roomOf); the rest stays on the bush
            gain(s, a, rare ? B.rare.item : B.item, k, 'foraging', Math.round((rare ? B.rare.xp : B.xp) * k / all), [t.x + 0.5, t.z + 0.5]);
            if (k < all) { t.n.lf = all - k; return; }
            delete t.n.lf; s.stats.foraged = (s.stats.foraged || 0) + 1;
            t.n.g = 0; t.n.o = null; featPlan(s, t); ev(s, {type: 'feat', x: t.x, z: t.z});
          }, 'pick');
          return true;
        }
      }
      this.stored = true; return deposit(s, a);
    }}),
  },
  // collect honey (and sometimes wax) from a beehive with a full jar or more
  honey: {
    cat: 'foraging', find: (s, a) => zB(s, a, readyOf(s, 'hive')).some(b => b.honey >= 1 && !b.res),
    make: () => ({kind: 'honey', hive: null, phase: 0, next(a, s) {
      if (this.phase === 2) return false;
      if (this.phase === 1) { this.phase = 2; return deposit(s, a); }
      const b = nearestB(s, a, zB(s, a, readyOf(s, 'hive')).filter(b => b.honey >= 1 && !b.res && canReach(s, a, ...useCell(s, b, a))));
      if (!b) return false;
      b.res = a.id; this.hive = b; this.phase = 1; goUse(s, a, b);
      act(a, 0.8 * fast(s, 'foraging', 0), () => {
        if (b.res === a.id) b.res = null;
        const n = Math.min(Math.floor(b.honey), roomOf(a));
        if (n <= 0 || !s.buildings.includes(b)) return;
        b.honey -= n; const at = [b.x + 0.5, b.z + 0.5], n0 = a.carry.length;
        gain(s, a, hiveHoney(s, b), n, 'beekeeping', HIVE.xp * n, at);   // the honey of the best orchard plant in reach now
        let wax = 0; for (let i = 0; i < n; i++) if (rand(s) < HIVE.wax * (hasPerk(s, 'beekeeping', 1) ? 2 : 1)) wax++;
        if (wax) gain(s, a, 'wax', wax, 'beekeeping', 0, at);
        s.stats.honey = (s.stats.honey || 0) + n; ev(s, {type: 'hive', id: b.id});
        if (a.carry.length > n0) ev(s, {type: 'take', id: a.id, b: b.id, items: a.carry.slice(n0)});
      }, 'pick');
      return true;
    }}),
  },
  // empty a quarry with a load or leftover items: each load is stone plus one roll of the ore table (see quarries above)
  quarry: {
    cat: 'mining', find: (s, a) => zB(s, a, readyOf(s, 'quarry')).some(b => (b.ore >= 1 || (b.lf && b.lf.length)) && !b.res),
    make: () => ({kind: 'quarry', quarry: null, phase: 0, next(a, s) {
      if (this.phase === 2) return false;
      if (this.phase === 1) { this.phase = 2; return deposit(s, a); }
      const b = nearestB(s, a, zB(s, a, readyOf(s, 'quarry')).filter(b => (b.ore >= 1 || (b.lf && b.lf.length)) && !b.res && canReach(s, a, ...useCell(s, b, a))));
      if (!b) return false;
      b.res = a.id; this.quarry = b; this.phase = 1; goUse(s, a, b);
      act(a, 1.2, () => {
        if (b.res === a.id) b.res = null;
        if (!s.buildings.includes(b)) return;
        const at = [b.x + 1, b.z + 1], n0 = a.carry.length;
        let took = 0, qGuard = 0;
        while (roomOf(a) > 0 && qGuard++ < 64) {
          if (b.lf && b.lf.length) {
            took += takePile(s, a, b.lf, 'mining', 0, at);
            if (!b.lf.length) delete b.lf;
          } else if (b.ore >= 1) {
            b.ore -= 1;
            const ore = ORES.find(o => o.id === quarryOre(s, b)) || ORES[0];
            const pile = Array(QUARRY.stone + (ore.id === 'stone' ? 1 : 0)).fill('stone');
            if (ore.id !== 'stone') pile.push(ore.id);
            const bonus = badgeMods(s).mineBonus;   // the Anvil Badge: +1 item some of the time
            if (bonus > 0 && rand(s) < bonus) pile.push(ore.id);
            s.stats.quarried = (s.stats.quarried || 0) + 1;
            took += takePile(s, a, pile, 'mining', ore.xp, at);
            if (pile.length) b.lf = pile;
          } else break;
        }
        if (took) {
          ev(s, {type: 'quarry', id: b.id});
          if (a.carry.length > n0) ev(s, {type: 'take', id: a.id, b: b.id, items: a.carry.slice(n0)});
        }
      }, 'work');
      return true;
    }}),
  },
  // carry a station's ingredients (or an order) from storage. The whole recipe is reserved at once, so two stations
  // never deadlock on shared items.
  // carry what a station made (or the balloon brought back) to storage
  collect: {
    cat: 'hauling', find: (s, a) => zB(s, a, outOf(s)).some(b => !b.res),
    make: () => ({kind: 'collect', src: null, phase: 0, next(a, s) {
      if (this.phase === 2) return false;
      if (this.phase === 1) { this.phase = 2; return deposit(s, a, true); }
      const b = nearestB(s, a, zB(s, a, outOf(s)).filter(b => !b.res && canReach(s, a, ...useCell(s, b, a))));
      if (!b) return false;
      b.res = a.id; this.src = b; this.phase = 1; goUse(s, a, b);
      act(a, 0.4, () => {
        if (b.res === a.id) b.res = null;
        if (!s.buildings.includes(b)) return;
        const got = b.out.splice(0, roomOf(a)); a.carry.push(...got);
        if (got.length) ev(s, {type: 'take', id: a.id, b: b.id, items: got});
      }, 'pick');
      return true;
    }}),
  },
  haul: {
    cat: 'hauling', find: (s, a) => !a.carry.length && haulTargets(s, a).some(x => loading(x) || wants(s, x)),
    make: () => ({kind: 'haul', phase: 0, x: null, next(a, s) {
      if (this.phase === 0) {
        if (this.done) return false;
        const all = haulTargets(s, a), x = this.x || all.find(loading) || all.find(x => wants(s, x));
        if (!x || !stillFor(s, x)) return false;
        const h = x.h;
        if (!h.reserved.length && !h.items.length) {
          const pick = recipePick(s, RECIPES[h.recipe]); if (!pick) return false;
          for (const id of pick) takeItem(s, id);
          h.reserved = pick;
        }
        if (!h.reserved.length) return false;
        this.x = x; this.h = h; h.hauler = a.id; this.phase = 1;
        const src = nearestB(s, a, storages(s)) || x.b; goUse(s, a, src);
        act(a, 0.4, () => {
          const got = h.reserved.splice(0, roomOf(a)); a.carry.push(...got);
          if (got.length && s.buildings.includes(src)) ev(s, {type: 'take', id: a.id, b: src.id, items: got});   // the view flies them out of the storage
        }, 'pick');
        return true;
      }
      const x = this.x; this.phase = 0;
      goUse(s, a, x.b);
      act(a, 0.4, () => {
        if (stillFor(s, x)) {
          if (a.carry.length) ev(s, {type: 'store', id: a.id, b: x.b.id, items: a.carry.slice()});   // into the station or the board: same fly-in as storage
          x.h.items.push(...a.carry);
          if (x.h !== x.b && x.h.items.length >= x.h.n) completeOrder(s, x.h);
        } else storeItems(s, a.carry, a);   // the recipe changed or the order was skipped: back to storage
        a.carry = [];
        if (!x.h.reserved.length || !stillFor(s, x)) { x.h.hauler = null; this.x = null; this.done = true; }
      }, 'pick');
      return true;
    }}),
  },
  // fish from a fishing pond: one cast at a time, so the farmer can stop for more urgent work between casts
  fish: {
    cat: 'fishing', find: (s, a) => freePond(s, a).length > 0,
    make: () => ({kind: 'fish', pond: null, ending: false, casts: 0, next(a, s) {
      if (this.ending) return false;
      if (!this.pond) {
        const d = nearestB(s, a, freePond(s, a)); if (!d) return false;
        this.pond = d; d.res = a.id; goUse(s, a, d); return true;
      }
      const d = this.pond;
      if (!s.buildings.includes(d) || (a.kind === 'farmer' && d.farmer === false) ||
          a.carry.length >= carryCap(a) || (a.kind === 'farmer' && this.casts > 0 && farmerHasBetter(s, a))) {
        d.res = null; this.ending = true; return deposit(s, a);
      }
      this.casts++;
      a.facing = 1;   // the jetty is on the pond's west side: the water is to the east
      const lv = levelOf(s, 'fishing') + s.tools.rod;
      const dur = (FISHING.cast + (rand(s) * 2 - 1) * FISHING.castVar) * (hasPerk(s, 'fishing', 0) ? 0.8 : 1) * (1 - 0.1 * s.tools.rod);
      act(a, 0.5, () => {}, 'cast');
      act(a, dur, () => reelIn(s, a, lv), 'fish');
      return true;
    }}),
  },
  // a pet with low Fun walks to a free Play mat and plays a few seconds (not in PET_JOBS: startJob offers it first)
  play: {
    cat: 'play', find: () => false,
    make: () => ({kind: 'play', mat: null, done: false, next(a, s) {
      if (this.done) return false;
      const m = freeMat(s, a); if (!m) return false;
      this.done = true; this.mat = m; m.res = a.id;
      go(a, m.x + 0.4 + rand(s) * (m.fw - 0.8), m.z + 0.4 + rand(s) * (m.fd - 0.8));
      act(a, PLAY.time, () => { if (m.res === a.id) m.res = null; }, 'work');
      return true;
    }}),
  },
  // practise at the Training yard: pet XP, tires the pet like a work trip
  train: {
    cat: 'training', find: s => readyOf(s, 'yard').length > 0,
    make: () => ({kind: 'train', done: false, next(a, s) {
      if (this.done) return false;
      const y = nearestB(s, a, readyOf(s, 'yard')); if (!y) return false;
      this.done = true;
      const px = y.x + 0.6 + rand(s) * (y.fw - 1.2), pz = y.z + y.fd + 0.3 + rand(s) * 0.4;
      go(a, px, pz);
      act(a, PET_LV.yardTime, () => { petXP(s, a, PET_LV.yard); }, 'work');
      return true;
    }}),
  },
};
// ---------- clearing by mark (v36) ----------
// The Clear tool marks wild things (t.n.clr). The farmer clears any marked thing on the land; a pet with the chop work clears
// marked trees, stumps, saplings and bushes in its zone first, a pet with the mine work marked rocks and rubble first.
// Clearing removes the thing for good (no stump, no rubble, no regrowth). Grown trees and rocks pay like chopping and mining.
const clrOk = t => !!(t.n && t.n.clr && t.n.k !== 'flower' && !t.res);
const clrChop = t => clrOk(t) && t.n.k !== 'rock';
const clrMine = t => clrOk(t) && t.n.k === 'rock';
function clearHits(s, n) {   // grown trees and rocks take their normal hits (tool tiers lower them); anything small takes one
  if (n.g < 1 || (n.k !== 'tree' && n.k !== 'rock')) return 1;
  return Math.max(1, FEATURES[n.k].hits - (n.k === 'tree' ? s.tools.axe : s.tools.pick) - (n.k === 'rock' && hasPerk(s, 'mining', 0) ? 1 : 0));
}
// Take up to roomOf(a) items from a pile (leftover loot from a rock, tree or quarry) into a.carry.
function takePile(s, a, list, skill, xp, at) {
  const k = Math.min(list.length, roomOf(a));
  if (k > 0) {
    const counts = {};
    for (const id of list.splice(0, k)) counts[id] = (counts[id] || 0) + 1;
    let first = true;
    for (const id in counts) { gain(s, a, id, counts[id], skill, first ? xp : 0, at); first = false; }
  } else if (xp) addXP(s, skill, xp, a);
  return k;
}
function chopLoot(s, a) {
  const pile = Array(TREE_YIELD.wood + (hasPerk(s, 'foraging', 1) ? 1 : 0) + yieldOf(a, 'foraging')).fill('wood');
  if (rand(s) < TREE_YIELD.sapling) pile.push('sapling');
  s.stats.chopped = (s.stats.chopped || 0) + 1;
  return {pile, skill: 'foraging', xp: FEATURES.tree.xp};
}
function mineLoot(s, a, t) {
  const ore = ORES.find(o => o.id === t.n.v) || ORES[0];
  const pile = Array(ROCK_STONE + (ore.id === 'stone' ? 1 : 0) + yieldOf(a, 'mining')).fill('stone');
  if (ore.id !== 'stone') pile.push(ore.id);
  const bonus = badgeMods(s).mineBonus;   // the Anvil Badge: +1 item some of the time
  if (bonus > 0 && rand(s) < bonus) pile.push(ore.id);
  s.stats.mined = (s.stats.mined || 0) + 1;
  return {pile, skill: 'mining', xp: ore.xp};
}
// chop a marked tree / break a marked rock: stand beside it, a few hits, then carry up to carryCap(a) to storage.
// Items that do not fit stay on the tile (t.n.lf) for the next trip without re-hitting.
// clr = the clear-marked things this job takes first; wide = look over all the land, not only the worker's zone (the farmer)
function hitJob(kind, cat, ok, clr, wide) {
  const feats = (s, a) => wide ? featTiles(s) : zFeats(s, a);
  return {
    cat, find: (s, a) => { const l = feats(s, a); return l.some(clr) || (!!ok && l.some(ok)); },
    make: () => ({kind, stored: false, next(a, s) {
      if (this.stored) return false;
      if (a.carry.length < carryCap(a)) {
        let t = null, spot = null;
        const l = feats(s, a), tt = travelTime(s, a);
        const ttF = p => p.n && p.n.k === 'tree' ? Math.min(tt(p.x + 0.5, p.z + 0.5), tt(p.x + 1.5, p.z + 0.5), tt(p.x + 0.5, p.z + 1.5), tt(p.x + 1.5, p.z + 1.5)) : tt(p.x + 0.5, p.z + 0.5);   // a tree: from the quickest of its 4 cells
        const near = (p, q) => (hasLoot(q) - hasLoot(p)) || (ttF(p) - ttF(q));   // pick up leftover loot first, then the closest target
        for (const f of ok ? [clr, ok] : [clr]) {
          for (const u of l.filter(f).sort(near)) { spot = standBeside(s, a, u); if (spot) { t = u; break; } }
          if (t) break;
        }
        if (t) {
          reserve(s, t, a); go(a, spot[0], spot[1]);
          const mid = [t.x + (t.n.k === 'tree' ? 1 : 0.5), t.z + (t.n.k === 'tree' ? 1 : 0.5)];
          if (hasLoot(t)) {
            act(a, 0.4, () => {
              t.res = null; if (!t.n || !hasLoot(t)) return;
              takePile(s, a, t.n.lf, t.n.k === 'rock' ? 'mining' : 'foraging', 0, mid);
              if (!t.n.lf.length) {
                delete t.n.lf;
                if (t.n.clr) { clearFeat(s, t); ev(s, {type: 'feat', x: t.x, z: t.z}); }
                else { featPlan(s, t); ev(s, {type: 'feat', x: t.x, z: t.z}); }
              }
            }, 'pick');
            return true;
          }
          const clearing = !!t.n.clr, chop = clearing ? t.n.k !== 'rock' : kind === 'chop';
          const F = FEATURES[t.n.k], tier = chop ? s.tools.axe : s.tools.pick;
          const hits = clearing ? clearHits(s, t.n) : Math.max(1, F.hits - tier - (kind === 'mine' && hasPerk(s, 'mining', 0) ? 1 : 0));
          const dur = HIT_TIME * (chop ? fast(s, 'foraging', 0) : 1);
          for (let i = 0; i < hits; i++) act(a, dur, () => {
            if (mid[0] !== a.x) a.facing = mid[0] > a.x ? 1 : -1;
            const nk = t.n ? t.n.k : kind === 'chop' ? 'tree' : 'rock';
            ev(s, {type: 'hit', x: t.x, z: t.z, w: nk === 'tree' ? 2 : 1, k: nk === 'rock' ? 'rock' : 'tree', last: i === hits - 1 && (nk === 'tree' || nk === 'rock')});
            if (i < hits - 1) return;
            t.res = null;
            if (clearing) {
              const n = t.n; if (!n || !n.clr) return;
              const big = n.g >= 1;
              let loot = null;
              if (n.k === 'tree') loot = big ? chopLoot(s, a) : {pile: ['wood'], skill: 'foraging', xp: 0};
              else if (n.k === 'rock') loot = big ? mineLoot(s, a, t) : {pile: ['stone'], skill: 'mining', xp: 0};
              if (loot) {
                takePile(s, a, loot.pile, loot.skill, loot.xp, mid);
                if (loot.pile.length) {
                  n.lf = loot.pile;
                  if (big) { n.g = 0; if (n.k === 'rock') n.v = null; blockFeat(s, t); }
                  ev(s, {type: 'feat', x: t.x, z: t.z}); return;
                }
              }
              clearFeat(s, t); ev(s, {type: 'feat', x: t.x, z: t.z}); return;
            }
            if (!t.n || !ok({...t, res: null})) return;
            const loot = kind === 'chop' ? chopLoot(s, a) : mineLoot(s, a, t);
            takePile(s, a, loot.pile, loot.skill, loot.xp, mid);
            t.n.g = 0; if (kind === 'mine') t.n.v = null;
            if (loot.pile.length) t.n.lf = loot.pile; else featPlan(s, t);
            blockFeat(s, t); ev(s, {type: 'feat', x: t.x, z: t.z});
          }, 'work');
          return true;
        }
      }
      this.stored = true; return deposit(s, a);
    }}),
  };
}
JOBS.chop = hitJob('chop', 'foraging', choppable, clrChop);
JOBS.mine = hitJob('mine', 'mining', minable, clrMine);
JOBS.clear = hitJob('clear', 'foraging', null, clrOk, true);   // the farmer only (startJob), first, anywhere on the land
// the work list decides: enabled works top-down, and inside one work its enabled sub-tasks in their own order
// (marked trees and rocks are your own orders, so chop comes before picking bushes in the default order)
const jobList = a => a.works.filter(e => e.on).flatMap(e => e.subs.filter(x => x.on).map(x => x.j));
const farmerList = jobList;
function farmerHasBetter(s, a) { for (const k of farmerList(a)) { if (k === 'fish') return false; if (JOBS[k].find(s, a)) return true; } return false; }
export const jobsFor = (s, a) => jobList(a);   // top work first

function startJob(s, a) {
  if (a.kind !== 'farmer' && wantsPlay(s, a)) { a.job = JOBS.play.make(); if (a.job.next(a, s)) return true; a.job = null; }
  if (a.carry.length >= carryCap(a) && deposit(s, a)) { a.job = {kind: 'store', next: () => false}; return true; }
  if (a.kind === 'farmer' && JOBS.clear.find(s, a)) { a.job = JOBS.clear.make(); a._doing = JOBS.clear.cat; if (a.job.next(a, s)) return true; a.job = null; a._doing = null; }   // the farmer's first work: marked things anywhere on the land
  for (const k of jobsFor(s, a)) {
    if (JOBS[k].find(s, a)) { a.job = JOBS[k].make(); a._doing = JOBS[k].cat; if (a.job.next(a, s)) return true; a.job = null; a._doing = null; }
  }
  if (a.carry.length && deposit(s, a)) { a.job = {kind: 'store', next: () => false}; return true; }
  return false;
}
// let go of whatever a job had reserved (used when a pet changes activity or leaves)
// A worker pulled off its job lets go of what it held. What it carries: a haul load goes back to its station or
// order (another hauler picks it up); anything gathered goes to storage like a normal drop-off (so "don't keep"
// items, already paid for, are not stored).
function dropJob(s, a) {
  const j = a.job;
  if (j) {
    if (j.pond && j.pond.res === a.id) j.pond.res = null;
    if (j.hive && j.hive.res === a.id) j.hive.res = null;
    if (j.quarry && j.quarry.res === a.id) j.quarry.res = null;
    if (j.mat && j.mat.res === a.id) j.mat.res = null;
    if (j.src && j.src.res === a.id) j.src.res = null;
    if (j.h && j.h.hauler === a.id) j.h.hauler = null;
    releaseAll(s, a);
    if (j.kind === 'haul' && j.x && a.carry.length && stillFor(s, j.x)) { j.h.reserved.unshift(...a.carry); a.carry = []; }
  }
  if (a.carry.length) { storeItems(s, a.carry, a, !(j && (j.kind === 'haul' || j.kind === 'collect'))); a.carry = []; }
  a.held = null; a._doing = null;
}
function finishTrip(s, a) {
  const j = a.job; a.job = null; a._doing = null;
  if (a.kind === 'farmer' || (j && j.kind === 'play')) return;   // playing is not a work trip: no energy, no XP
  a.trips++; petXP(s, a, 1);
  if (a.baby && a.trips >= BABY_TRIPS) { a.baby = false; ev(s, {type: 'float', x: a.x, z: a.z, text: t('sim.float.grew_up'), color: '#9be564'}); }
  // Joyful: a chance of 1 more of what the last gathering trip picked up (harvest, forage, honey, chop, mine, fish)
  if (a._mt === 'joyful' && j && gatherJobs.has(j.kind) && a._last && ITEMS[a._last] && rand(s) < MOOD.tiers.joyful.item) {
    const v = ITEMS[a._last].value; storeItems(s, [a._last], a, true); s.coins += v; s.stats.earned += v;
    ev(s, {type: 'float', x: a.x, z: a.z, text: t('sim.float.item_one', {item: ITEMS[a._last].name}), color: '#ffd166'});
  }
  // Treasure Paw keystone: chance on any finished work trip to dig up bonus coins or a treat
  const fx = fxOf(a);
  if (fx.forager > 0 && rand(s) < fx.forager) {
    if (rand(s) < 0.25) { putItem(s, 'treat'); ev(s, {type: 'float', x: a.x, z: a.z - 0.3, text: t('sim.float.item_one', {item: ITEMS.treat.name}), color: '#ffd166'}); }
    else { const bonus = 3 + Math.floor(rand(s) * 6); s.coins += bonus; s.stats.earned += bonus; ev(s, {type: 'float', x: a.x, z: a.z - 0.3, text: t('sim.float.forage', {n: bonus}), color: '#ffd166'}); }
  }
  if (a._mt === 'glum') a.energy = Math.min(a.energy, cyclesOf(a, s));   // Glum: the meal comes 1 trip sooner
  // Sprinter keystone: short trips (<= 4.5 tiles from start) cost 0 energy
  const shortTrip = (fx.keys && fx.keys.sprinter) && a._sx != null && Math.hypot(a.x - a._sx, a.z - a._sz) <= 4.5;
  if (!shortTrip) a.energy--;
  if (a.energy <= 0) { a.mode = 'tohome'; const h = homeOf(s, a); if (h) go(a, ...restSpot(s, a, h)); }
}
// Where a tired pet waits by its home: on the side nearest to it, at a spot along that side clear of pets already
// resting there or on their way (they stood on top of each other, Zz on Zz).
const RESTING = ['rest', 'hungry', 'tohome'];
export function restSpot(s, a, h) {
  if (h.kind === 'nest') return [h.x + h.fw / 2, h.z + h.fd / 2];   // a nest holds its 1 pet: it sleeps inside, in the middle (Binaya, 2026-11-28)
  const [x, z] = useCell(s, h, a), alongX = z < h.z || z > h.z + h.fd;   // a north or south side runs along x
  const taken = s.agents.filter(b => b !== a && RESTING.includes(b.mode)).map(b => (b.mode === 'tohome' && b.steps.length && b.steps.at(-1).go) || [b.x, b.z]);
  const lo = (alongX ? h.x : h.z) + 0.2, hi = (alongX ? h.x + h.fw : h.z + h.fd) - 0.2, n = Math.floor((hi - lo) / 0.6) + 1, b0 = alongX ? x : z;
  const out = alongX ? (z < h.z ? -1 : 1) : (x < h.x ? -1 : 1);   // away from the building
  // spots spread evenly along the side, nearest first, then a staggered second row a little further out:
  // the first with room, else the roomiest
  const near = (p, q) => Math.abs(p - b0) - Math.abs(q - b0), gap = n > 1 ? (hi - lo) / (n - 1) : 0.6;
  const row0 = Array.from({length: n}, (_, i) => n > 1 ? lo + gap * i : b0).sort(near);
  const row1 = Array.from({length: n + 1}, (_, i) => (n > 1 ? lo : b0) + gap * (i - 0.5)).sort(near);
  let best = [x, z], room = -1;
  for (const [v, o] of [...row0.map(v => [v, 0]), ...row1.map(v => [v, 0.45 * out])]) {
    const px = alongX ? v : x + o, pz = alongX ? z + o : v;
    if (blocked(tileAt(s, Math.floor(px), Math.floor(pz)))) continue;
    const r = Math.min(9, ...taken.map(([tx, tz]) => Math.hypot(tx - px, tz - pz)));
    if (r >= 0.55) return [px, pz];
    if (r > room) { room = r; best = [px, pz]; }
  }
  return best;
}

// ---------- walking: free movement in straight lines, around trees and rocks, quicker on paths and tilled soil ----------
// The grid is only for placing things. Walkers find the quickest route through open cells (8 directions; a path cell
// costs 1 / ROAD.speed), then pull it tight so they walk straight lines at any angle wherever nothing is in the way and
// the shortcut is no slower. Buildings don't block (v1.3): walkers go through and past them. Routes are found again
// when something starts or stops blocking (a tree grows) or a path is laid or cleared (s._brev).
const RAD = 0.18;   // a walker's half width: lines keep this far from trees, rocks and the island edge
// search guard: a short route never needs more than 8000 pops; a long one gets more (25 per squared cell of distance, at most 60000)
const pathNodes = d => Math.min(60000, 8000 + 25 * d * d);
// tilled soil walks like a path (Binaya, 2026-11-29: no walking penalty on fields); an orchard plant on grass (t.gr) is grass
const fastCell = t => !!t && (!!t.road || (!!t.soil && !t.gr));
const roadMul = t => fastCell(t) ? ROAD.speed : 1;
export const roadSpeedAt = (s, x, z) => roadMul(tileAt(s, Math.floor(x), Math.floor(z)));
// The walking grid as flat arrays over the land's bounds (fast to look up), kept per chunk: a changed cell marks its chunk
// (blockChanged / roadChanged with x, z) and only those chunks are written again; a bought chunk or an unknown change rebuilds all.
// walk: 0 no land, 1 open, 2 a tree or rock. cost: seconds per cell at speed 1 (a path is quicker).
function gridChunk(s, g, cx, cz) {
  const k = cx + ',' + cz; let roads = 0;
  for (let x = cx * CS; x < cx * CS + CS; x++) for (let z = cz * CS; z < cz * CS + CS; z++) {
    const t = tileAt(s, x, z), i = x - g.x0 + (z - g.z0) * g.W; if (!t) { g.walk[i] = 0; g.cost[i] = 1; continue; }
    g.walk[i] = blocked(t) ? 2 : 1; if (fastCell(t)) { g.cost[i] = 1 / ROAD.speed; roads++; } else g.cost[i] = 1;
  }
  g.roadN += roads - (g.rc.get(k) || 0); g.rc.set(k, roads); g.roads = g.roadN > 0;
}
function walkGrid(s) {
  let g = s._grid; const rev = s._brev | 0; if (g && g.rev === rev) return g;
  if (!g || g.all || g.n !== s.chunks.length) {
    const [x0, z0, x1, z1] = bounds(s), W = x1 - x0, H = z1 - z0;
    g = s._grid = {rev, x0, z0, W, H, walk: new Uint8Array(W * H), cost: new Float32Array(W * H).fill(1), roads: false, roadN: 0, rc: new Map(), n: s.chunks.length, all: false, dirty: null};
    for (const k of s.chunks) { const [cx, cz] = k.split(',').map(Number); gridChunk(s, g, cx, cz); }
  } else if (g.dirty) { for (const k of g.dirty) { const [cx, cz] = k.split(',').map(Number); gridChunk(s, g, cx, cz); } }
  g.dirty = null; g.rev = rev; return g;
}
// a tiny binary heap of cell indices by cost (two parallel arrays)
// (a hole is moved instead of swapping pairs: the same comparisons in the same order, so the same pops, only without the temporary arrays)
function hpush(hf, hi, f, i) {
  let k = hf.length; hf.push(f); hi.push(i);
  while (k > 0) { const p = (k - 1) >> 1; if (hf[p] <= f) break; hf[k] = hf[p]; hi[k] = hi[p]; k = p; }
  hf[k] = f; hi[k] = i;
}
function hpop(hf, hi) {
  const top = hi[0], lf = hf.pop(), li = hi.pop(), n = hf.length;
  if (n) {
    let k = 0;
    for (;;) {
      const l = 2 * k + 1; if (l >= n) break;
      const r = l + 1; let m = k, mf = lf;
      if (hf[l] < mf) { m = l; mf = hf[l]; }
      if (r < n && hf[r] < mf) m = r;
      if (m === k) break;
      hf[k] = hf[m]; hi[k] = hi[m]; k = m;
    }
    hf[k] = lf; hi[k] = li;
  }
  return top;
}
const A = {n: 0, g: null, from: null, st: null, dn: null, gen: 0};
export function findPath(s, a, tx, tz) {
  const G = walkGrid(s), {x0, z0, W, H, walk, cost, roads} = G;
  const sx = Math.floor(a.x), sz = Math.floor(a.z), gx = Math.floor(tx), gz = Math.floor(tz);
  const idx = (x, z) => x < x0 || z < z0 || x >= x0 + W || z >= z0 + H ? -1 : x - x0 + (z - z0) * W;
  const si = idx(sx, sz), gi = idx(gx, gz);
  // open land, or the start / goal cell (a worker may stand at a tree it works)
  const okI = i => i >= 0 && (walk[i] === 1 || (walk[i] === 2 && (i === si || i === gi)));
  const ok = (x, z) => okI(idx(x, z));
  if (si < 0 || !walk[si]) return [[tx, tz]];   // not on the land (never happens in play): head straight there
  // A*: the guess is the straight distance at path speed, never more than the real cost
  const hk = roads ? 1 / ROAD.speed : 1, h = i => Math.hypot(i % W + x0 - gx, Math.floor(i / W) + z0 - gz) * hk;
  // the search arrays are shared and stamped (a cell is only valid when its stamp is this search's), so a search costs what it visits, not the size of the land
  const N = W * H; if (A.n < N) { A.n = N; A.g = new Float64Array(N); A.from = new Int32Array(N); A.st = new Int32Array(N); A.dn = new Int32Array(N); A.gen = 0; }
  const gen = ++A.gen, gA = A.g, from = A.from, st = A.st, dn = A.dn, hf = [], hi = [], vis = [];
  const gv = i => st[i] === gen ? gA[i] : Infinity;
  gA[si] = 0; from[si] = -1; st[si] = gen; vis.push(si); hpush(hf, hi, h(si), si);
  let found = si === gi;
  const limit = pathNodes(Math.max(Math.abs(sx - gx), Math.abs(sz - gz)));
  for (let pops = 0; hf.length && !found && pops < limit; pops++) {
    const i = hpop(hf, hi); if (dn[i] === gen) continue;
    dn[i] = gen; if (i === gi) { found = true; break; }
    const x = i % W + x0, z = Math.floor(i / W) + z0;
    for (const [dx, dz] of DIR8) {
      const j = idx(x + dx, z + dz);
      if (j < 0 || dn[j] === gen || !okI(j)) continue;
      if (dx && dz && (!ok(x + dx, z) || !ok(x, z + dz))) continue;   // no squeezing between two corners
      const ng = gA[i] + (dx && dz ? Math.SQRT2 : 1) * (cost[i] + cost[j]) / 2;
      if (ng >= gv(j)) continue;
      if (st[j] !== gen) { st[j] = gen; vis.push(j); }
      gA[j] = ng; from[j] = i; hpush(hf, hi, ng + h(j), j);
    }
  }
  let end = gi;
  if (!found) {   // no way there: walk to the reachable cell closest to it instead of through things
    let bd = 1e9; for (const i of vis) { const d = Math.hypot(i % W + x0 - gx, Math.floor(i / W) + z0 - gz); if (d < bd) { bd = d; end = i; } }
    if (end === si) return [[a.x, a.z]];
  }
  const pts = []; for (let i = end; i >= 0; i = from[i]) pts.unshift([i % W + x0 + 0.5, Math.floor(i / W) + z0 + 0.5]);
  pts[0] = [a.x, a.z]; if (found) pts[pts.length - 1] = [tx, tz];
  // A straight line from A to B, a tenth of a cell at a time: its walking time at speed 1, or -1 if it isn't clear
  // (a walker's width from trees, rocks and the edge; not checked for the route's own steps, which are known good).
  const line = (ax, az, bx, bz, check = true) => {
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.1));
    const px = d ? -(bz - az) / d * RAD : 0, pz = d ? (bx - ax) / d * RAD : 0; let c = 0;
    for (let k = 0; k <= n; k++) {
      const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
      if (check && (!ok(Math.floor(x), Math.floor(z)) || !ok(Math.floor(x + px), Math.floor(z + pz)) || !ok(Math.floor(x - px), Math.floor(z - pz)))) return -1;
      if (roads && k < n) { const m = idx(Math.floor(x + (bx - ax) * 0.5 / n), Math.floor(z + (bz - az) * 0.5 / n)); c += m >= 0 ? cost[m] : 1; }
    }
    return roads ? c * d / n : d;
  };
  // string pulling: from each point, jump to the furthest later point in a clear straight line that is no slower
  // than the stretch of route it replaces (so nobody cuts across grass when following the path is quicker)
  const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + (roads ? line(...pts[k - 1], ...pts[k], false) : 0));
  const out = []; let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    for (; j > i + 1; j--) { const c = line(...pts[i], ...pts[j]); if (c >= 0 && (!roads || c <= cum[j] - cum[i] + 1e-6)) break; }
    out.push(pts[j]); i = j;
  }
  return out.length ? out : [[tx, tz]];
}
// Walking time from a walker to every cell (in grass cells: seconds at speed 1; paths and tilled soil are quicker, trees, rocks and water are
// walked around): a Dijkstra flood over the walk grid with the same costs as findPath. Work is chosen by it, not by straight distance, so a
// walker takes the job it reaches first (Binaya, 2026-11-30: "the farmer and pets don't calculate pathing with speed or what pathing is the
// fastest in mind"). Kept for the last few start cells until the grid changes, so a walker looking for work from where it stands pays nothing.
// tt(x, z): a blocked cell (a tree or rock to work) counts from its quickest open neighbour; a cell the walker cannot reach is 1e6 + distance.
// The flood is lazy: it only runs until the cell asked about is settled (a settled cell has its final cost, so every answer is the one a full
// flood gives), and it carries on from where it stopped when a later question needs a farther cell. A walker choosing among near jobs floods a
// small patch instead of the whole land.
const TT_KEEP = 8, ttCache = [];
const D8X = DIR8.map(d => d[0]), D8Z = DIR8.map(d => d[1]);
let ttF = new Float64Array(256), ttI = new Int32Array(256), ttN = 0;   // the running flood's heap (costs and cell indices, ttN in use); each cache entry keeps its own between questions
function tpush(f, i) {
  if (ttN === ttF.length) { const nf = new Float64Array(ttN * 2), ni = new Int32Array(ttN * 2); nf.set(ttF); ni.set(ttI); ttF = nf; ttI = ni; }
  let k = ttN++;
  while (k > 0) { const p = (k - 1) >> 1; if (ttF[p] <= f) break; ttF[k] = ttF[p]; ttI[k] = ttI[p]; k = p; }
  ttF[k] = f; ttI[k] = i;
}
function tpop() {
  const top = ttI[0], n = --ttN;
  if (n > 0) {
    const lf = ttF[n], li = ttI[n]; let k = 0;
    for (;;) {
      const l = 2 * k + 1; if (l >= n) break;
      let m = k, mf = lf;
      if (ttF[l] < mf) { m = l; mf = ttF[l]; }
      if (l + 1 < n && ttF[l + 1] < mf) m = l + 1;
      if (m === k) break;
      ttF[k] = ttF[m]; ttI[k] = ttI[m]; k = m;
    }
    ttF[k] = lf; ttI[k] = li;
  }
  return top;
}
// carries a flood on until cell `goal` is settled (it has its final cost) or nothing is left to settle. Float64 costs: a rounded-down float32 would skip a cell as stale.
function ttRun(e, goal) {
  const {T, S, si} = e, {W, H, walk, cost} = e.G;
  ttF = e.hf; ttI = e.hi; ttN = e.hn;
  while (ttN && !S[goal]) {
    const g0 = ttF[0], i = tpop(); if (g0 > T[i]) continue;
    S[i] = 1;
    const lx = i % W, lz = (i - lx) / W;
    for (let d = 0; d < 8; d++) {
      const dx = D8X[d], dz = D8Z[d], nx = lx + dx, nz = lz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const j = nx + nz * W; if (walk[j] !== 1 && j !== si) continue;
      if (dx && dz) { const c1 = nx + lz * W, c2 = lx + nz * W; if ((walk[c1] !== 1 && c1 !== si) || (walk[c2] !== 1 && c2 !== si)) continue; }   // no squeezing between two corners
      const ng = g0 + (dx && dz ? Math.SQRT2 : 1) * (cost[i] + cost[j]) / 2;
      if (ng < T[j]) { T[j] = ng; tpush(ng, j); }
    }
  }
  e.hf = ttF; e.hi = ttI; e.hn = ttN;
}
export function travelTime(s, a) {
  const G = walkGrid(s), {x0, z0, W, H, walk} = G, sx = Math.floor(a.x), sz = Math.floor(a.z);
  const idx = (x, z) => x < x0 || z < z0 || x >= x0 + W || z >= z0 + H ? -1 : x - x0 + (z - z0) * W, si = idx(sx, sz);
  let e = ttCache.find(c => c.G === G && c.rev === G.rev && c.si === si);
  if (!e) {
    e = {G, rev: G.rev, si, T: new Float64Array(W * H).fill(Infinity), S: new Uint8Array(W * H), hf: new Float64Array(256), hi: new Int32Array(256), hn: 0};
    if (si >= 0 && walk[si]) { e.T[si] = 0; ttF = e.hf; ttI = e.hi; ttN = 0; tpush(0, si); e.hf = ttF; e.hi = ttI; e.hn = ttN; }
    ttCache.unshift(e); if (ttCache.length > TT_KEEP) ttCache.pop();
  }
  const T = e.T, S = e.S;
  const known = j => { if (!S[j] && (walk[j] === 1 || j === si)) ttRun(e, j); return T[j]; };   // the final cost of cell j (Infinity: no way there)
  return (x, z) => {
    const cx = Math.floor(x), cz = Math.floor(z), i = idx(cx, cz), far = 1e6 + Math.abs(x - a.x) + Math.abs(z - a.z);
    if (i < 0) return far;
    const ti = known(i); if (ti < Infinity) return ti;
    let b = Infinity; for (let d = 0; d < 8; d++) { const j = idx(cx + D8X[d], cz + D8Z[d]); if (j >= 0) { const tj = known(j); if (tj + 1 < b) b = tj + 1; } }
    return b < Infinity ? b : far;
  };
}
function stepAgent(s, a, dt) {
  if (a.mode === 'away') return;   // on an expedition: not on the island
  // rest and food
  if (a.mode === 'rest' || a.mode === 'hungry') {
    a.anim = 'stand';
    if (a.mode === 'hungry') {
      a.restT -= dt; if (a.restT > 0) return;
      if (s.food >= upkeepOf(a)) {
        s.food -= upkeepOf(a); addXP(s, 'petcare', petcareMealXP(petLevel(a)), null);   // feeding a pet
        if (a.st) {
          if (a.st.belly < MOOD.treatBelow && (s.items.treat || 0) > 0) { takeItem(s, 'treat'); a.st.belly = Math.min(100, a.st.belly + (hasTrait(s, a, 'foodie') ? MOOD.treatFoodie : MOOD.treat)); ev(s, {type: 'float', x: a.x, z: a.z - 0.4, text: t('sim.float.treat'), color: '#ffd166'}); }
          a.st.belly = Math.min(100, a.st.belly + MOOD.meal);
        } a.mode = 'rest'; a.restT = REST_TIME; ev(s, {type: 'float', x: a.x, z: a.z, text: t('sim.float.food_cost', {n: upkeepOf(a)}), color: '#f4a261'}); }
      else a.restT = 2;
      return;
    }
    a.restT -= dt; if (a.restT <= 0) { a.mode = 'idle'; a.energy = cyclesOf(a, s); }
    return;
  }
  let budget = dt, guard = 0;
  while (budget > 0 && guard++ < 200) {
    const st = a.steps[0];
    if (!st) {
      if (a.mode === 'tohome') { a.mode = 'hungry'; a.restT = 0; return; }
      if (a.job && a.job.next(a, s)) continue;
      if (a.job) { finishTrip(s, a); continue; }
      // nothing to do: look for work again in a moment (not every tick, so an idle farm stays cheap)
      if (a.mode === 'idle' && a.lookT > 0) { a.lookT -= budget; a.anim = 'stand'; idleWander(s, a, dt); return; }
      if (startJob(s, a)) { a.mode = 'work'; a.lookT = 0; a._sx = a.x; a._sz = a.z; continue; }
      a.mode = 'idle'; a.anim = 'stand'; a.lookT = 0.25; idleWander(s, a, dt); return;
    }
    if (st.go) {
      if (!st.path || st.rev !== (s._brev | 0)) { st.path = findPath(s, a, ...st.go); st.rev = s._brev | 0; }
      // a quarter cell at a time, at the speed of the cell underfoot (quicker on a path)
      const [tx, tz] = st.path[0], dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz), piece = Math.min(d, 0.25), m = d ? piece / 2 / d : 0;
      // the speed of the cell in the middle of this quarter cell, so a step onto a path is quick from the edge on
      const v = speedOf(a) * roadSpeedAt(s, a.x + dx * m, a.z + dz * m) * (a.kind === 'farmer' ? 1 : badgeMods(s).walkMul * (1 + landmarkBuff(s, 'walk'))), sp = v * budget;   // the Gust Badge: pets walk 10% faster
      if (Math.abs(dx) > 0.02) a.facing = dx > 0 ? 1 : -1;
      a.anim = 'walk';
      if (piece <= sp) {
        if (piece >= d) { a.x = tx; a.z = tz; st.path.shift(); if (!st.path.length) a.steps.shift(); }
        else { a.x += dx / d * piece; a.z += dz / d * piece; }
        budget -= piece / v;
      } else { a.x += dx / d * sp; a.z += dz / d * sp; budget = 0; }
    } else {
      a.anim = st.anim;
      if (st.left == null) st.left = st.act;
      st.left -= budget;
      if (st.left <= 0) { budget = -st.left; a.steps.shift(); st.fn(); }
      else budget = 0;
    }
  }
}
function idleWander(s, a, dt) {
  a.idleT = (a.idleT || 0) - dt;
  if (a.idleT > 0) return;
  a.idleT = 2 + rand(s) * 4;
  if (rand(s) > 0.6) return;
  const home = homeOf(s, a); if (!home) return;
  const [hx, hz] = useCell(s, home);
  const x = Math.floor(hx + (rand(s) - 0.5) * 4), z = Math.floor(hz + (rand(s) - 0.5) * 3), t = tileAt(s, x, z);
  if (t && !blocked(t) && !t.b) go(a, x + 0.2 + rand(s) * 0.6, z + 0.2 + rand(s) * 0.6);   // loiter beside buildings, not in them   // anywhere in the cell, not its middle
}

// ---------- tick ----------
// ---------- plant depth: grades, luck, mutations ----------
const hasMut = (c, id) => !!c.m && c.m.includes(id);
const clampQ = q => Math.max(0, Math.min(3, q | 0));
// farm-wide soil level (s.soilLv, 0..SOIL.max): upgrades every plot on the farm at once
export const soilLevel = s => Math.min(SOIL.max, (s && s.soilLv) | 0);
export const soilOf = (t, s) => s ? soilLevel(s) : (t && t.tiles ? soilLevel(t) : (t && t.soil ? Math.min(SOIL.max, t.sl | 0) : 0));
export const soilCost = n => Math.round(SOIL.base * SOIL.mul ** n);
export function buySoil(s) {
  const n = soilLevel(s); if (!isUnlocked(s, 'sys:soil') || n >= SOIL.max) return false;
  const c = soilCost(n); if (s.coins < c) return false;
  s.coins -= c; s.soilLv = Math.min(SOIL.max, n + Math.floor(badgeMods(s).soilMul));
  for (const t of plots(s)) ev(s, {type: 'tile', x: t.x, z: t.z, what: 'soil'});
  return true;
}
export const almanacOf = (s, id) => s.almanac[id] || (s.almanac[id] = {n: 0, q: 0, m: []});
// the Special grade (3) rolls only inside the greenhouse
export const gradeOpen = (s, t, q) => q <= 0 || (q === 3 ? inGh(t.x) : levelOf(s, 'farming') >= GRADES[q].fl);   // GRADES[q].fl = the Farming level that opens it
export const bestGrade = (s, t) => { let q = 0; for (let i = 1; i < 4; i++) if (gradeOpen(s, t, i)) q = i; return q; };
// luck L of a plot and its parts [label, value]
// `a` = the pet that plants (omit for the plot's own luck): a Joyful pet and the Green paw trait add luck at planting
// `c` = the plant (omit for the plot's own luck): a Lucky plant adds LUCK.lucky to the luck of its own planting
export function luckOf(s, t, a, c) {
  const lin = canReplant(s) ? t.lg || 0 : 0, fl = levelOf(s, 'farming'), parts = [[luckName('farming', {n: fl}), LUCK.perLevel * fl]];
  if (t.fert > 0) parts.push([luckName('fertilizer'), LUCK.fert]);
  if (inGh(t.x)) parts.push([luckName('greenhouse'), GREENHOUSE.luck]);
  if (s.arcade.beat.cab_drop) parts.push([ARCADE_BONUS.cab_drop.part, ARCADE_BONUS.cab_drop.luck]);   // arcade: beaten once, for good
  if (soilLevel(s)) parts.push([luckName('soil', {n: soilLevel(s)}), SOIL.luck * soilLevel(s)]);
  if (lin) parts.push([luckName('lineage', {grade: GRADES[lin].name}), LUCK.lineage * lin]);
  if (badgeMods(s).nightLuck && isNight(s.time)) parts.push([luckName('moon'), badgeMods(s).nightLuck]);   // night crops
  if (a && a._mt === 'joyful') parts.push([luckName('joyful'), MOOD.joyfulLuck]);
  if (a && hasTrait(s, a, 'greenpaw')) parts.push([luckName('greenpaw'), TRAITS.greenpaw.luck]);
  if (c && c.trait === 'lucky') parts.push([luckName('lucky'), LUCK.lucky]);
  const tluck = farmFx(s).luck;
  if (tluck > 0) parts.push(['Skill tree', tluck]);
  return {total: 1 + parts.reduce((n, p) => n + p[1], 0), parts};
}
// P(Special) = .01 L, P(Rare) = .03 L, P(Uncommon) = .10 L; a grade that is not open counts as the best open one
function rollGrade(s, t, a, c) {
  const best = bestGrade(s, t); if (best <= 0) return 0;   // no roll (and no random number used) until Uncommon opens
  const fq = forced(s, 'grade'); if (fq !== undefined) return Math.min(fq, best);
  const L = luckOf(s, t, a, c).total, r = rand(s), p3 = GRADES[3].p, p2 = p3 + GRADES[2].p, p1 = p2 + GRADES[1].p;
  return Math.min(r < p3 * L ? 3 : r < p2 * L ? 2 : r < p1 * L ? 1 : 0, best);
}
// an orchard plant has no grade or mutations (q 0) and `f` = its fruit timer 0..1 (ripe at 1, once it is mature)
const newCrop = (s, t, c, a) => c.orchard ? {id: c.id, g: 0, wet: 0, q: 0, m: [], r: 0, f: 0} : {id: c.id, g: 0, wet: 0, q: rollGrade(s, t, a, c), m: [], r: 0};
// how long a watering lasts; the Ripple Badge's wetMul applies here (s is optional: the dev tools call it with the crop only)
export const wetFor = (c, s) => cropById[c.id].grow * WET_FOR * (cropById[c.id].wetMul ?? 1) *(hasMut(c, 'hardy') ? HARDY_WET : 1) * (s ? badgeMods(s).wetMul : 1);
// the 25% / 50% / 75% rolls: each checkpoint once, each empty slot rolls once
function rollMutations(s, t, c) {
  if (!isUnlocked(s, 'sys:mutations')) return;
  MUTATION.checks.forEach((at, i) => {
    if (c.g < at || (c.r & (1 << i))) return;
    c.r |= 1 << i;
    for (let slot = c.m.length; slot < c.q; slot++) {
      const fq = forced(s, 'mutation');
      if (fq === 'none' || (fq === undefined && rand(s) >= (c.wet > 0 || cropById[c.id].dry || inGh(t.x) ? MUTATION.wet : MUTATION.dry))) continue;
      const left = MUTATION_ORDER.filter(id => !c.m.includes(id)); if (fq !== undefined && !left.includes(fq)) continue;
      const lucky = cropById[c.id].trait === 'lucky' ? cropById[c.id].arg : null;   // Lucky: that mutation is x3 as likely when one is picked
      const m = fq !== undefined ? fq : pickW(s, left, id => MUTATIONS[id].w * (id === lucky ? LUCKY_MUL : 1));
      c.m.push(m); const al = almanacOf(s, c.id); if (!al.m.includes(m)) al.m.push(m);
      s.stats.mutated = (s.stats.mutated || 0) + 1;
      ev(s, {type: 'float', x: t.x + 1, z: t.z + 1, text: mutationText(MUTATIONS[m].name), color: GRADES[c.q].col}); ev(s, {type: 'mutation', x: t.x, z: t.z, id: m});
    }
  });
}
// what picking a plot pays now: crops (PLOT_YIELD, Giant +1), coins, Farming XP, pet food, Treats; coinMul / xpMul = the multipliers
// a crop whose Almanac entry has found all the mutations sells for a little more
export const almanacDone = (s, id) => !!s.almanac[id] && s.almanac[id].m.length >= MUTATION_ORDER.length;
export function harvestValue(s, t) {
  const c = t.crop, C = cropById[c.id], q = clampQ(c.q), has = id => hasMut(c, id);
  const stars = masteryStars(s, c.id);   // Plant Mastery: star 1 = +10% XP from this plant, star 2 = +10% coins
  const sl = soilLevel(s), items = c.lf > 0 ? c.lf : pickN(C) + (has('giant') ? GIANT_N : 0), am = almanacDone(s, c.id) ? MOOD.almanacMul : 1, gm = GRADES[q].coin * (has('golden') ? GOLDEN_MUL : 1) * am * (1 + SOIL.coin * sl) * arcadeCoinMul(s) * (stars >= 2 ? 1 + MASTERY.coin : 1) * (1 + farmFx(s).coin), xm = GRADES[q].xp * (has('glowing') ? GLOW_XP : 1) * (stars >= 1 ? 1 + MASTERY.xp : 1);
  return {items, coins: Math.round(C.sell * items * gm), xp: Math.round(C.xp * items * xm), food: has('hearty') ? HEARTY_FOOD : 0, treats: has('sweet') ? 1 : 0, coinMul: gm, xpMul: xm, almanacMul: am, soilMul: 1 + SOIL.coin * sl};
}
// Hot streak (Fast crops): the XP of a pick x (1 + STREAK.per for each Fast pick in a row, up to +STREAK.max); a row breaks after STREAK.gap s.
// s._streak is play state only, never saved. Other crops return 1 and leave the streak alone.
export function streakMul(s, C) {
  if (C.trait !== 'fast') return 1;
  const st = s._streak, n = st && s.time - st.t <= STREAK.gap ? st.n + 1 : 0;
  s._streak = {t: s.time, n}; return 1 + Math.min(STREAK.max, STREAK.per * n);
}
// crop growth speed from the Farming perk, the badges, and the unified skill tree
const growRate = s => (hasPerk(s, 'farming', 1) ? 1.15 : 1) * badgeMods(s).growMul * (1 + farmFx(s).grow);
// Night bloom crops grow x2 at night and x0.6 by day; inside the greenhouse the hour never matters (always the night rate)
const nightMul = (s, C, t) => C.night ? (isNight(s.time) || (t && inGh(t.x)) ? NIGHT_GROW : DAY_GROW) : 1;
// inside the greenhouse everything grows GREENHOUSE.growMul x as fast
const ghMul = t => inGh(t.x) ? GREENHOUSE.growMul : 1;
// seconds of watered growth still needed
export function timeLeft(s, t) {
  const c = t.crop, C = cropById[c.id], rate = growRate(s) * ghMul(t) * nightMul(s, C, t) *(t.fert > 0 ? USES.fertilizer.boost : 1) * (hasMut(c, 'quick') ? QUICK_GROW : 1);
  if (C.orchard) return c.g < 1 ? (1 - c.g) * C.grow / rate : (1 - c.f) * C.fruitEvery / rate;   // to mature, then to the next ripe fruit
  return (1 - c.g) * C.grow / rate;
}
export function step(s, dt) {
  const on = sys => !s._iso || s._iso.has(sys);   // dev isolation: only the kept systems run
  if (on('time')) s.time += dt;
  syncCaps(s);
  const grow = growRate(s);
  if (on('crops')) for (const t of plots(s)) {
    const c = t.crop; if (!c) continue;
    const C = cropById[c.id];
    if (C.orchard) {   // no water: it grows to mature (g = 1), then its fruit timer f runs to 1 and waits for a pick
      if (c.g >= 1 && c.f >= 1) continue;
      const k = dt * grow * ghMul(t) * (t.fert > 0 ? USES.fertilizer.boost : 1);
      if (c.g < 1) { c.g = Math.min(1, c.g + k / C.grow); if (c.g >= 1) ev(s, {type: 'tile', x: t.x, z: t.z, what: 'grow'}); }
      else { c.f = Math.min(1, c.f + k / C.fruitEvery); if (c.f >= 1) ev(s, {type: 'tile', x: t.x, z: t.z, what: 'grow'}); }
      continue;
    }
    if (c.g >= 1) continue;
    const gh = inGh(t.x);   // inside the greenhouse the misters never let the soil dry
    if ((c.wet > 0 || C.dry || gh) && needMet(s, t, C, true)) {   // a Dry crop grows without water; a shade or bloom crop waits for its condition
      const was = c.g; if (!C.dry && !gh) c.wet -= dt; c.g = Math.min(1, c.g + dt * grow * ghMul(t) * nightMul(s, C, t) * (t.fert > 0 ? USES.fertilizer.boost : 1) * (hasMut(c, 'quick') ? QUICK_GROW : 1) / C.grow);
      if (c.q > 0) rollMutations(s, t, c);
      if ((!C.dry && !gh && c.wet <= 0) || (was < 0.5 && c.g >= 0.5) || c.g >= 1) ev(s, {type: 'tile', x: t.x, z: t.z, what: 'grow'});
    }
  }
  if (on('features')) featStep(s);
  if (on('builds')) for (const b of s.buildings) {
    if (!b.build) continue;
    b.build.t += dt;
    if (b.build.t >= b.build.need) { delete b.build; if (b.kind === 'greenhouse') ghEnsure(s); ev(s, {type: 'built', id: b.id, kind: b.kind, x: b.x + b.fw / 2, z: b.z + b.fd / 2}); }
  }
  if (on('builds')) for (const b of s.buildings) if (b.rb) { b.rb.t -= dt; if (b.rb.t <= 0) { delete b.rb; ev(s, {type: 'build', id: b.id}); } }
  if (on('stations')) for (const b of stationsOf(s)) stepStation(s, b, dt);
  if (on('hives')) stepHives(s, dt);
  if (on('critters')) { stepCritters(s, dt); stepSpots(s, dt); }
  // a sprinkler takes the room of one plot (2x2) and waters the plots around it whenever a crop dries
  if (on('sprinklers')) for (const b of s.buildings) if (b.kind === 'sprinkler' && !b.build) for (const t of sprinklerPlots(s, b.x, b.z)) {
    if (t.crop && t.crop.g < 1 && t.crop.wet <= 0 && !cropById[t.crop.id].orchard) { t.crop.wet = wetFor(t.crop, s); ev(s, {type: 'tile', x: t.x, z: t.z, what: 'sprinkle'}); ev(s, {type: 'spray', id: b.id}); }
  }
  if (on('orders')) stepOrders(s, dt);
  if (on('wagon')) stepWagon(s, dt);
  if (s.trip && on('trips')) { s.trip.t += dt; if (s.trip.t >= EXPEDITIONS[s.trip.to].time) landTrip(s); }
  if (on('eggs')) for (let i = s.eggs.length - 1; i >= 0; i--) {
    const e = s.eggs[i]; e.t += dt;
    if (e.t >= HATCH_TIME) {
      s.eggs.splice(i, 1);
      const nest = s.buildings.find(b => b.id === e.nest && b.kind === 'nest') || freeNests(s)[0] || builtOf(s, 'nest')[0] || s.buildings.find(b => b.kind === 'house');
      const [fx, fz] = useCell(s, nest), a = makeAgent(s, e.kind, {baby: true, x: fx, z: fz, work: firstWork(s, e.kind)});
      a.nest = nest.kind === 'nest' && !s.agents.some(o => o.nest === nest.id) ? nest.id : null;   // the pet keeps the nest it hatched in
      s.agents.push(a); logItem(s, 'p:' + e.kind); ev(s, {type: 'hatch', id: a.id, x: e.x, z: e.z, text: t('sim.hatched', {name: a.name})});
      addXP(s, 'petcare', PETCARE_XP.hatch, null);
    }
  }
  if (on('agents')) { stepPetLife(s, dt); for (const a of s.agents) stepAgent(s, a, dt); }
  if (on('stats')) stepStats(s, dt);
  if (on('arcade')) stepArcade(s, dt);
}

// Direct pet interactions tick: cooldowns, Cheerleader aura, pet wants/gifts, and bouncing fetch toy
const _petsBuf = [];
function stepPetLife(s, dt) {
  if (s._toyCd > 0) s._toyCd = Math.max(0, s._toyCd - dt);
  _petsBuf.length = 0;
  let hasCheer = false;
  for (let i = 0; i < s.agents.length; i++) {
    const a = s.agents[i];
    if (a.kind === 'farmer' || a.mode === 'away') continue;
    _petsBuf.push(a);
    if (a.petCd > 0) a.petCd = Math.max(0, a.petCd - dt);
    if (a.zoomT > 0) a.zoomT = Math.max(0, a.zoomT - dt);
    if (a.rushT > 0) a.rushT = Math.max(0, a.rushT - dt);
    if (a.hopT > 0) a.hopT = Math.max(0, a.hopT - dt);
    a._cheer = 0;
    if (!hasCheer && fxOf(a).cheer > 0) hasCheer = true;
  }
  const pets = _petsBuf;
  // Cheerleader keystone aura: boosts nearby pets' walk speed and mood (skipped when no pet has Cheerleader)
  if (hasCheer) for (const c of pets) {
    const ch = fxOf(c).cheer;
    if (!ch || c.mode === 'rest' || c.mode === 'hungry') continue;
    for (const o of pets) {
      if (o === c || Math.hypot(o.x - c.x, o.z - c.z) > 5) continue;
      if (ch > o._cheer) o._cheer = ch;
      if (o.st) { o.st.fun = clamp100(o.st.fun + 0.35 * dt); o.st.social = clamp100(o.st.social + 0.35 * dt); }
    }
  }
  // Pet wants & small gifts
  for (const a of pets) {
    if (a.want) { a.want.t -= dt; if (a.want.t <= 0) a.want = null; continue; }
    if (a.baby || a.mode === 'rest' || a.mode === 'hungry') continue;
    a.wantCd = (a.wantCd ?? BOND.wantMin) - dt;
    if (a.wantCd <= 0) {
      a.wantCd = BOND.wantMin + rand(s) * (BOND.wantMax - BOND.wantMin);
      const r = rand(s);
      if (r < 0.4) a.want = {kind: 'pet', t: BOND.wantDur};
      else if (r < 0.72) {
        const fav = favSnackOf(a), item = (s.items[fav] || 0) > 0 ? fav : (s.crops && s.crops[0]) || 'turnip';
        a.want = {kind: 'item', item, t: BOND.wantDur};
      } else a.want = {kind: 'gift', t: BOND.wantDur};
    }
  }
  // Bouncing fetch toy
  if (s.toy) {
    const ty = s.toy; ty.t += dt;
    const p = Math.min(1, ty.t / 0.65);
    ty.x = ty.x + (ty.tx - ty.x) * Math.min(1, dt * 6);
    ty.z = ty.z + (ty.tz - ty.z) * Math.min(1, dt * 6);
    ty.vy -= 9.5 * dt; ty.y += ty.vy * dt;
    if (ty.y < 0) { ty.y = 0; ty.vy = Math.abs(ty.vy) > 0.5 ? -ty.vy * 0.48 : 0; }
    for (const a of pets) {
      if (ty.hit.includes(a.id) || Math.hypot(a.x - ty.x, a.z - ty.z) > 1.35) continue;
      ty.hit.push(a.id); a.hopT = 0.55;
      if (a.st) a.st.fun = clamp100(a.st.fun + BOND.toyFun);
      petXP(s, a, BOND.toyXp); addBond(s, a, BOND.toyBond);
      ev(s, {type: 'pet', id: a.id, x: a.x, z: a.z});
      ev(s, {type: 'float', x: a.x, z: a.z, text: t('sim.float.fetch'), color: '#9be564'});
    }
    if (ty.t >= ty.dur) delete s.toy;
  }
}

// ---------- arcade cabinets (arcade.js is the roguelike run engine; this is the coins, the save and the bonuses) ----------
// Each cabinet keeps its own run in s.arcade.runs[cab] (saved, so a reload resumes it). A floor game only moves while its own cabinet screen is open (s._arcOpen = that cabinet's id).
export const arcadeCost = s => playCost(totalEq(totalLevel(s)));   // the price rises with the Total level (totalEq keeps the old Farm level's pace)
export const arcadeCoinMul = s => 1 + (s.arcade.beat.cab_reels ? ARCADE_BONUS.cab_reels.coin : 0);   // Seed Reels cleared: harvest coins +5%
export const arcadeXpBonus = s => s.arcade.beat.cab_hilo ? ARCADE_BONUS.cab_hilo.xp : 0;   // High or Low cleared: pet XP +10%
// null if the cabinet can be opened now, else why not
export function arcadeProblem(s, kind) {
  if (!CABS.includes(kind)) return t('sim.arcade.no_cabinet');
  if (!readyOf(s, kind)[0]) return t('sim.arcade.build_first');
  if (!CAB[kind].ready) return t('sim.arcade.repair');
  return null;
}
// pays the price and starts a run at `heat` (at most the Heat you have unlocked on that cabinet); null if it started, else why not
export function arcadeStart(s, kind, heat = 0) {
  const bad = arcadeProblem(s, kind); if (bad) return bad;
  if (s.arcade.runs[kind]) return t('sim.arcade.run_going');
  const cost = arcadeCost(s); if (s.coins < cost) return t('sim.arcade.no_coins');
  s.coins -= cost; startRun(s.arcade, kind, heat, cost, arcRand(s));
  ev(s, {type: 'arcade', what: 'start', cab: kind}); return null;
}
// the player's move in the open cabinet (see arcade.js act): true if it did something
export function arcadeAct(s, what, arg, cab = s._arcOpen) {   // cab: the cabinet whose run it is (the open one by default)
  const r = arcAct(s.arcade, what, arg, arcRand(s), cab); if (!r) return false;
  arcEvents(s, r); return true;
}
export function arcadeOpen(s, cab) { s._arcOpen = cab || null; }   // the cabinet whose screen is open (null: none), the only one whose floor game moves
function stepArcade(s, dt) {
  if (!s._arcOpen || !s.arcade.runs[s._arcOpen]) return;
  const r = arcStep(s.arcade, dt, arcRand(s), s._arcOpen); if (r.length) arcEvents(s, r);
}
function arcEvents(s, list) {   // the coin prize is paid once, when the run ends
  for (const e of list) { if (e.t === 'end') s.coins += e.payout; ev(s, {...e, type: 'arcade', what: e.t}); }
}

// a new pet starts on its favourite job if the farm has somewhere to do it, else farming
function firstWork(s, kind) {
  const fav = PETS[kind].fav;
  if (fav === 'fishing' && !readyOf(s, 'fishpond').length) return 'farming';
  if (fav === 'mining' && !readyOf(s, 'quarry').length && !s.tiles.some(t => t.n && t.n.k === 'rock')) return 'farming';
  if (fav === 'foraging' && !s.tiles.some(t => t.n && (t.n.k === 'tree' || t.n.k === 'bush'))) return 'farming';
  return fav;
}

// ---------- save / load ----------
// Only lasting state is saved: jobs, paths, reservations and caches (keys starting with _) are rebuilt after loading.
// Save format v32 (sparse): `cells` = {"cx,cz": [[cell i, {fields that differ from the seeded chunk}], ...]} instead of every cell; `wseed` = the
// world seed the chunks come from; `lands` keeps only the chunks that are not meadow (none, normally). Everything else is as before.
export function serialize(s) {
  const out = {};
  for (const k in s) if (k[0] !== '_' && k !== 'tidx' && k !== 'tiles' && k !== 'lands') out[k] = s[k];
  out.v = SAVE_VERSION; out.events = [];
  out.lands = {}; for (const k in s.lands) if (s.lands[k] !== 'meadow') out.lands[k] = s.lands[k];
  out.agents = s.agents.map(a => { const o = {...a, steps: [], job: null, idleT: 0, lookT: 0, held: null, st: a.st && {...a.st}, traits: a.traits && [...a.traits]}; for (const k in o) if (k[0] === '_') delete o[k]; return o; });
  out.cells = sparseCells(s);
  out.buildings = s.buildings.map(b => ({...b, res: undefined, hauler: undefined}));
  out.orders = s.orders.map(o => ({...o, hauler: undefined}));
  return JSON.stringify(out);
}
// The save as version 31 wrote it: every cell of every chunk in `tiles`, no `wseed`, no `cells`. The tests use it to make old saves (it goes
// through MIGRATIONS[31] when loaded); nothing else calls it.
export function serializeV31(s) {
  const out = JSON.parse(serialize(s));
  delete out.cells; delete out.wseed; out.v = 31;
  out.lands = {...s.lands};
  out.tiles = s.tiles.map(t => { const o = {...t, res: null}; for (const k in o) if (k[0] === '_') delete o[k]; if (o.nc) { o.n = null; delete o.nc; } if (o.n) o.n = featOut(s, o.n); return o; });
  return JSON.stringify(out);
}
export class SaveError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

const OLD_LANDS = {meadow: {soil: true}, woods: {soil: true}, stone: {soil: false}, flowers: {soil: true}};   // the land types before v1.24 (the old steps below read them)
// MIGRATIONS[n] turns a version-n save into version n+1. Never edit a step once it has shipped: add a new one.
// v31: the free Battle Ring, on the free grass nearest to the balloon (the game's own placeProblem rules, nearest spot first). With no
// spot the ring's price in coins is paid instead. s.notice.ring tells main.js what happened ('built' or the coins); it is shown once.
function giveRing(s) {
  const bl = s.buildings.find(b => b.kind === 'balloon' && !b.build); if (!bl || buildingsOf(s, 'ring').length) return;
  const spots = s.tiles.filter(t => !placeProblem(s, 'ring', t.x, t.z)).sort((a, b) => Math.hypot(a.x - bl.x, a.z - bl.z) - Math.hypot(b.x - bl.x, b.z - bl.z));
  if (spots.length && placeBuilding(s, 'ring', spots[0].x, spots[0].z, true)) { s.notice.ring = 'built'; return; }
  const c = BUILDINGS.ring.cost().coins; s.coins += c; s.notice.ring = c;
}
// The Farm level of a save under the old rule (the total XP of every skill against LEGACY.farmXp). Only the migrations use it.
function legacyFarmLevel(s) {
  const xp = Object.values(s.skills || {}).reduce((n, k) => n + ((k && k.xp) || 0), 0); let L = 1;
  while (L < LEGACY.farmXp.length - 1 && xp >= LEGACY.farmXp[L + 1]) L++;
  return L;
}
export const MIGRATIONS = {
  44(s) {
    // v45 (unified PoE 2 farm passive skill tree): moves learned nodes to s.tree = ['start'] so every player gets all Option A points ready to spend
    if (!Array.isArray(s.tree) || !s.tree.length) s.tree = ['start'];
    s.v = 45;
  },
  43(s) {
    // v44 (you swing the bug net yourself): the farmer has no catching work any more, so that row leaves his work list
    for (const a of s.agents || []) if (a && a.kind === 'farmer' && Array.isArray(a.works)) a.works = a.works.filter(e => !e || e.w !== 'catching');
    s.v = 44;
  },
  42(s) {
    // v43 (pet interactions + exclusive keystones + 10-point skill tree cap): add bond/hat fields and reset any tree over the new cap or with multiple keystones
    for (const a of s.agents || []) {
      if (a.kind !== 'farmer') { a.bond = a.bond || 0; a.hat = a.hat || 'none'; }
      const T = TREES[a.kind];
      if (T && Array.isArray(a.tree)) {
        const keys = a.tree.filter(id => T.by[id] && T.by[id].excl === 'keystone');
        if (keys.length > 1 || a.tree.length - 1 > TREE_MAX_PTS) a.tree = ['start'];
      }
    }
    s.v = 43;
  },
  41(s) {
    // v42 (the Mastery signs are gone): every msign and msign_gold building is removed (they were free, so no refund) and its tiles are freed.
    const gone = new Set(arr(s.buildings).filter(b => b && (b.kind === 'msign' || b.kind === 'msign_gold')).map(b => b.id));
    s.buildings = arr(s.buildings).filter(b => !(b && gone.has(b.id)));
    for (const t of arr(s.tiles)) if (t && gone.has(t.b)) t.b = 0;
    for (const k of ['kept', 'seen', 'fresh']) if (Array.isArray(s[k])) s[k] = s[k].filter(id => id !== 'build:msign' && id !== 'build:msign_gold');
    s.v = 42;
  },
  40(s) {
    // v41 (skill trees replace pet training): every agent gets a.tree = ['start'] (the learned node ids). The coins and food the old training
    // cost (TRAIN prices of every level bought, speed and carry) are refunded, and the levels go (normalize() drops speedLv and carryLv).
    let coins = 0, food = 0;
    for (const a of s.agents || []) {
      for (const lv of [a.speedLv | 0, a.carryLv | 0]) for (let i = 0; i < Math.min(lv, TRAIN.max); i++) { coins += TRAIN.coins(i); food += TRAIN.food(i); }
      a.speedLv = 0; a.carryLv = 0; a.tree = ['start'];
    }
    s.coins = (s.coins || 0) + coins; s.food = (s.food || 0) + food;
    s.v = 41;
  },
  39(s) {
    // v40 (pets never carry more than their limit): a ripe crop (t.crop.lf) or bush (t.n.lf) may keep the crops a full pet left.
    // Older saves have none: a missing lf means the whole yield is still there.
    s.v = 40;
  },
  38(s) {
    // v39 (skill-based unlocks): no Farm level. Everything open at the old Farm level stays open (s.kept); the two new skills start with a
    // fair XP from what the farm already has (a tenth of what its buildings cost; 20 per pet); seenFL is gone.
    const fl = legacyFarmLevel(s);
    s.kept = Object.keys(LEGACY.unlocks).filter(id => LEGACY.unlocks[id] <= fl);
    if (fl >= 3) s.kept.push('skill:building');
    if (fl >= 5) s.kept.push('skill:petcare');
    s.skills = s.skills || {};
    let bx = 0; for (const b of s.buildings || []) { const d = BUILDINGS[b.kind]; if (d && d.cost && b.kind !== 'house') bx += buildingXP(d.cost(0).coins || 0); }
    const pets = (s.agents || []).filter(a => a.kind !== 'farmer').length + (s.eggs || []).length;
    s.skills.building = {xp: bx}; s.skills.petcare = {xp: pets * 20};
    delete s.seenFL; s.v = 39;
  },
  37(s) {
    // v38: a new farm starts with no plots and the tutorial begins with the hoe (0). An old save keeps its plots: one that had not planted yet (0) is now at the seed step, one
    // that sat at the old hoe step (2) goes on to clearing.
    if (s.tut === 0) s.tut = TUT.SEED; else if (s.tut === 2) s.tut = TUT.CLEAR;
    s.v = 38;
  },
  36(s) {
    // v37: the tutorial has more steps (hoe, clear, buy land). A save that already planted its first crop has done the whole tutorial.
    if (typeof s.tut === 'number' && s.tut >= 2) s.tut = TUT.DONE;
    s.v = 37;
  },
  35(s) {
    // v36: wild things can carry a clear mark (t.n.clr); old saves have none (normalize() fills the default)
    s.v = 36;
  },
  34(s) {
    // v35: every arcade cabinet keeps its own run (s.arcade.runs[cab]). The one old run (s.arcade.run) moves to its cabinet's slot.
    const A = obj(s.arcade), old = A.run; delete A.run; A.runs = {};
    if (old && typeof old === 'object' && typeof old.cab === 'string') A.runs[old.cab] = old;
    s.arcade = A; s.v = 35;
  },
  33(s) {
    // v34: one greenhouse with its own rooms inside. Keep the first built one (a finished one first) and remove the others; the n-th one was bought for
    // cost(n), so each removed one gives its full price back (coins and materials) with one message (s.notice.greenhouse). normalize() opens the first bay.
    const gs = arr(s.buildings).filter(b => b && b.kind === 'greenhouse');
    if (gs.length > 1) {
      const keep = gs.find(b => !b.build) || gs[0], c = BUILDINGS.greenhouse.cost; let coins = 0; const items = {};
      gs.forEach((b, i) => {
        if (b === keep) return;
        const p = c(i); coins += p.coins; for (const k in p.items) items[k] = (items[k] || 0) + p.items[k];
      });
      const gone = new Set(gs.filter(b => b !== keep).map(b => b.id));
      s.buildings = s.buildings.filter(b => !(b && gone.has(b.id)));
      for (const t of arr(s.tiles)) if (t && gone.has(t.b)) t.b = 0;
      s.coins = num(s.coins, 0, 0) + coins; s.items = obj(s.items); for (const k in items) s.items[k] = (Math.floor(num(s.items[k], 0, 0))) + items[k];
      s.notice = {...obj(s.notice), greenhouse: {n: gone.size, coins}};
    }
    s.gh = {chunks: []};
    s.v = 34;
  },
  32(s) {
    // v33: a plot's cells know their corner (t.po), so a plot can start on any cell. Every older plot is on the even grid, and a soil
    // cell with no po is read as that (sparse saves have none to rewrite); a save with every cell listed gets its po written out.
    for (const t of Array.isArray(s.tiles) ? s.tiles : []) if (t && t.soil) t.po = (t.x & 1) | ((t.z & 1) << 1);
    s.v = 33;
  },
  26(s) {
    // v1.24 (one land type): every chunk is meadow; trees, rocks, bushes, flowers, plots and paths stay where they are, and what was
    // stone land can be tilled now. An orchard plant on a plot keeps growing and its plot turns into grass under the plant (t.gr on its
    // 4 cells). Bush cuttings are new: a farm keeps planting the kinds of bush it already has.
    s.lands = {}; for (const k of s.chunks || []) s.lands[k] = 'meadow';
    index(s);
    const cuts = new Set();
    for (const t of s.tiles || []) {
      if (!t) continue;
      if (t.n && t.n.k === 'bush' && BUSHES[t.n.v]) cuts.add(t.n.v);
      if (t.soil && t.crop && cropById[t.crop.id] && cropById[t.crop.id].orchard) for (const c of plotCells(s, t.x, t.z)) if (c) c.gr = true;
    }
    s.cuts = [...cuts];
    s.v = 27;
  },
  16(s) {
    // v1.12: a pet has a priority list of works (a.works) instead of one job (a.work). The old job goes first and stays on;
    // the favourite follows, then the rest, all off. Day off: all off.
    for (const a of s.agents || []) if (a.kind !== 'farmer') { a.works = makeWorks(a.kind, WORKS[a.work] ? a.work : null); delete a.work; }
    s.v = 17;
  },
  18(s) {
    // v1.14: each pet owns one nest (a.nest, a building id) and sleeps there. One nest holds one pet or one egg: free nests
    // go to pets first (nearest to the pet), an egg sharing a nest with another moves to a free one.
    const c = b => [b.x + (b.fw ?? BUILDINGS.nest.fw) / 2, b.z + (b.fd ?? BUILDINGS.nest.fd) / 2];
    const nests = (s.buildings || []).filter(b => b.kind === 'nest' && !b.build), ids = new Set(nests.map(b => b.id)), used = new Set(), moved = [];
    for (const e of s.eggs || []) if (ids.has(e.nest) && !used.has(e.nest)) used.add(e.nest); else moved.push(e);
    const pick = (o) => { let best = null, bd = 1e9; for (const n of nests) if (!used.has(n.id)) { const [x, z] = c(n), d = Math.abs(x - o.x) + Math.abs(z - o.z); if (d < bd) { bd = d; best = n; } } if (best) used.add(best.id); return best; };
    for (const a of s.agents || []) if (a.kind !== 'farmer') { const n = pick(a); a.nest = n ? n.id : null; }
    for (const e of moved) { const n = pick(e); if (n) { const [x, z] = c(n); e.nest = n.id; e.x = x; e.z = z + 0.1; } }
    s.v = 19;
  },
  19(s) {
    // v1.15: each work has an ordered list of sub-tasks (a.works[i].subs), all on, in the order the jobs ran before
    for (const a of s.agents || []) for (const e of a.works || []) if (e && !Array.isArray(e.subs)) e.subs = makeSubs(e.w);
    s.v = 20;
  },
  20(s) {
    // v1.16: Sky Routes. s.battle holds badges, Ribbons, the Field Guide, Heat and the saved run; each pet knows 4 moves (the ones
    // it would have learned at its level), holds nothing and is not sore
    s.battle = newBattleSave();
    for (const a of s.agents || []) if (a.kind !== 'farmer' && PET_BATTLE[a.kind]) { a.moves = movesAt(a.kind, petLevel(a)); a.hold = null; a.sore = 0; }
    s.v = 21;
  },
  21(s) {
    // v1.17: Sky Route farm links. s.battle.recipes = the Workbench recipes bought at the Ribbon Stall (none yet)
    if (s.battle && typeof s.battle === 'object') s.battle.recipes = [];
    s.v = 22;
  },
  22(s) {
    // v1.18: Heat is kept per route ({routeId: level}); it was one number that nothing ever raised
    if (s.battle && typeof s.battle === 'object') s.battle.heat = {};
    s.v = 23;
  },
  23(s) {
    // v1.20: s.cropsFound = the plants the player has picked (the Journal's PLANTS n/50). The best signal an old save has: the
    // Almanac count of crops picked, else the item log (every item the farm ever got), else a crop in storage.
    s.cropsFound = {};
    for (const c of CROPS) if (((s.almanac || {})[c.id] || {}).n > 0 || (s.log || {})[c.id] > 0 || (s.items || {})[c.id] > 0) s.cropsFound[c.id] = true;
    s.v = 24;
  },
  24(s) {
    // v1.21: a sprinkler takes one plot space (2x2 on the even grid) and waters the 8 plots around it. Each old sprinkler
    // moves to the nearest free 2x2 grass spot on the even grid (one with a plot in reach first); with no room within 40
    // cells it is removed and its base cost (150 coins, 2 plank, 2 copper) comes back.
    index(s);
    for (const b of (s.buildings || []).slice()) {
      if (b.kind !== 'sprinkler' || (b.fw === 2 && b.fd === 2 && !(b.x & 1) && !(b.z & 1))) continue;
      const free = (x, z) => { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const t = tileAt(s, x + i, z + j); if (!t || t.soil || t.n || t.road || (t.b && t.b !== b.id)) return false; } return true; };
      const reach = (x, z) => DIR8.some(([dx, dz]) => { const t = tileAt(s, (x + 2 * dx) & ~1, (z + 2 * dz) & ~1); return t && t.soil; });
      let spot = null, any = null;
      const cx = b.x & ~1, cz = b.z & ~1;
      for (let r = 0; r <= 40 && !spot; r += 2) for (let dx = -r; dx <= r && !spot; dx += 2) for (let dz = -r; dz <= r && !spot; dz += 2) {   // even rings: every spot is on the plot grid
        if (Math.max(Math.abs(dx), Math.abs(dz)) < r || !free(cx + dx, cz + dz)) continue;
        if (reach(cx + dx, cz + dz)) spot = [cx + dx, cz + dz]; else if (!any) any = [cx + dx, cz + dz];
      }
      spot = spot || any;
      for (const t of s.tiles) if (t.b === b.id) t.b = 0;
      if (!spot) {
        s.buildings.splice(s.buildings.indexOf(b), 1);
        s.coins = (s.coins || 0) + 150; s.items = s.items || {};
        s.items.plank = (s.items.plank || 0) + 2; s.items.copper = (s.items.copper || 0) + 2;
        continue;
      }
      [b.x, b.z] = spot; b.fw = 2; b.fd = 2;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) tileAt(s, b.x + i, b.z + j).b = b.id;
    }
    s.v = 25;
  },
  25(s) {
    // v1.23: hives are fed by orchard plants, not flowers. A farm that owns a hive gets the Dewberry bush (the first orchard plant) as
    // an owned seed, so its hives can work again; s._news (not saved) carries the message the game shows once after loading.
    if ((s.buildings || []).some(b => b && b.kind === 'hive')) {
      s.crops = Array.isArray(s.crops) ? s.crops : [];
      if (!s.crops.includes('dewberry')) s.crops.push('dewberry');
      s._news = [t('sim.news.dewberry')];
    }
    s.v = 26;
  },
  27(s) {
    // v1.25 Mastery & Workshops: stars come from the Almanac's picked counts, so a farm that already picked plants gets its stars (and the
    // 3-star XP lumps and star marks they earned) now, quietly. Workshops and the wagon start empty.
    s.claimed = s.claimed && typeof s.claimed === 'object' ? s.claimed : {};
    s.almanac = s.almanac && typeof s.almanac === 'object' ? s.almanac : {};
    s.mastery = {seen: {}}; s.wagon = {c: [], gap: 0, n: 0, credit: {}};
    masteryCheck(s, true);
    s.v = 28;
  },
  28(s) {
    // v1.26: buildings can be turned (b.r = quarter turns clockwise); every old building stands as it was (r = 0).
    for (const b of s.buildings || []) if (b) b.r = 0;
    s.v = 29;
  },
  29(s) {
    // v1.27: two levels per pet. Combat XP (cxp) starts equal to the farm XP, so nobody loses a level on either side.
    // Eggs are never free: a saved free egg turns into half its coin price.
    for (const a of s.agents || []) if (a && a.kind !== 'farmer') a.cxp = a.xp || 0;
    for (const k in s.freeEggs || {}) {
      const e = PETS[k] && PETS[k].egg, n = Math.max(0, Math.floor(Number(s.freeEggs[k]) || 0));
      if (e && n) s.coins = (s.coins || 0) + n * Math.max(1, Math.round(e.coins * Math.pow(EGG_GROWTH, (s.eggsBought || {})[k] || 0) / 2));
    }
    delete s.freeEggs;
    s.v = 30;
  },
  30(s) {
    // v1.28: Sky Route runs start at the Battle Ring, not the balloon. A farm with a finished balloon and any Sky Route progress
    // gets a built ring for free (placed in normalize(), once the farm is checked): a run that is on carries on.
    const bt = s.battle || {}, hasBalloon = (s.buildings || []).some(b => b && b.kind === 'balloon' && !b.build);
    if (hasBalloon && (bt.run || (bt.badges || []).length || (bt.ribbons | 0) > 0 || Object.keys(bt.guide || {}).length || Object.keys(bt.heat || {}).length))
      s.notice = {...(s.notice && typeof s.notice === 'object' ? s.notice : {}), ringGift: true};
    s.v = 31;
  },
  31(s) {
    // v32 (endless land): the save keeps only the cells that differ from the chunk the world seed makes (see sparseCells). The seed
    // is the running random seed of the save (the old chunks came from earlier seeds, so they are saved cell by cell; the land bought
    // from now on costs almost nothing).
    s.wseed = Number.isFinite(s.wseed) ? s.wseed | 0 : Number.isFinite(s.seed) ? s.seed | 0 : 1;
    const own = new Set(Array.isArray(s.chunks) ? s.chunks.filter(k => typeof k === 'string' && /^-?\d+,-?\d+$/.test(k)) : []);
    const tiles = (Array.isArray(s.tiles) ? s.tiles : []).filter(t => t && typeof t === 'object' && Number.isFinite(t.x) && Number.isFinite(t.z) && own.has(key(Math.floor(t.x / CS), Math.floor(t.z / CS))));
    for (const t of tiles) { if (!t.n || typeof t.n !== 'object') t.n = null; if (!t.crop || typeof t.crop !== 'object') t.crop = null; }
    const have = new Set(tiles.map(t => key(t.x, t.z)));   // a cell an old save never had is plain land, not what the seed would put there
    for (const k of own) { const [cx, cz] = k.split(',').map(Number); for (let x = cx * CS; x < cx * CS + CS; x++) for (let z = cz * CS; z < cz * CS + CS; z++) if (!have.has(key(x, z))) tiles.push(newTile(x, z)); }
    s.cells = sparseCells({wseed: s.wseed, tiles, time: s.time});
    delete s.tiles; s.v = 32;
  },
  17(s) {
    // v1.13: the farmer has a work list too: catching, farming, hauling, foraging, mining, fishing, all on
    for (const a of s.agents || []) if (a.kind === 'farmer') a.works = makeFarmerWorks();
    s.v = 18;
  },
  2(s) {
    // the crop bin became the Crate (storage); its contents became the shared item storage
    for (const b of s.buildings || []) if (b.kind === 'bin') b.kind = 'crate';
    s.items = s.bin || {}; delete s.bin;
    for (const t of s.tiles || []) if (t.order === 'clear') { t.crop = null; t.order = null; }
    index(s);
    for (const b of s.buildings || []) growBuildingV2(s, b);
    for (const b of s.buildings || []) if (b.kind === 'pot') { b.recipe = 'petfood'; b.reserved = []; b.items = b.items || []; delete b.incoming; }
    const ROLE = {water: 'farming', harvest: 'farming', plant: 'farming', haul: 'hauling'};
    for (const a of s.agents || []) if (a.kind !== 'farmer') a.work = ROLE[(PETS[a.kind] || {}).role] || 'farming';
    const st = s.stats || {};
    s.skills = {farming: {xp: (st.harvested || 0) * 4}, fishing: {xp: 0}, cooking: {xp: (st.cooked || 0) * 2}};
    s.stats = {...st, caught: 0};
    s.seed = Math.floor(Math.random() * 2 ** 31) | 0;
    delete s.savedAt;
    s.v = 3;
  },
  3(s) {
    // build 2 (woods and stone): every chunk you already own is meadow, so nothing grows on an existing farm.
    // The collection log starts with what you have and the crops you grow.
    s.lands = {}; for (const k of s.chunks || []) s.lands[k] = 'meadow';
    s.log = {};
    for (const id in s.items || {}) if (s.items[id] > 0) s.log[id] = s.items[id];
    for (const id of s.crops || []) s.log[id] = s.log[id] || 1;
    s.tools = {}; s.orders = []; s.orderT = 0; s.trip = null; s.found = {}; s.freeEggs = {}; s.sell = {};
    for (const a of s.agents || []) a.xp = 0;
    s.v = 4;
  },
  4(s) {
    // v1.2 (flowers, bees, critters, decor): no rewards claimed yet; the pets you have go into the collection log
    s.claimed = {}; s.log = s.log && typeof s.log === 'object' ? s.log : {};
    for (const a of s.agents || []) if (a && a.kind !== 'farmer' && typeof a.kind === 'string') s.log['p:' + a.kind] = (s.log['p:' + a.kind] || 0) + 1;
    s.v = 5;
  },
  5(s) {
    // v1.3: soil comes in 2x2 plots on even cells. Each such block with any soil becomes a plot if all 4 cells are
    // owned land that takes soil with nothing on them, keeping its most grown crop (with its sign) and its fertilizer.
    // Otherwise its soil goes back to grass. Either way you get back the hoe cost (2 coins a cell then, less 1 a hoe
    // tier) of each soil cell that went, and the seed of each crop that went.
    const at = new Map(), tiles = arr(s.tiles).filter(t => t && Number.isFinite(t.x) && Number.isFinite(t.z));
    for (const t of tiles) at.set(key(t.x, t.z), t);
    const busy = new Set();
    for (const b of arr(s.buildings)) { const d = b && BUILDINGS[b.kind]; if (d) for (let i = 0; i < num(b.fw, d.fw, 1); i++) for (let j = 0; j < num(b.fd, d.fd, 1); j++) busy.add(key(b.x + i, b.z + j)); }
    const lands = obj(s.lands), hoe = Math.max(0, 2 - Math.floor(num(obj(s.tools).hoe, 0, 0)));
    const okLand = t => (OLD_LANDS[lands[key(...chunkOf(t.x, t.z))]] || OLD_LANDS.meadow).soil;
    let back = 0; const seen = new Set();
    for (const t of tiles) {
      if (!t.soil || seen.has(key(t.x & ~1, t.z & ~1))) continue;
      const ax = t.x & ~1, az = t.z & ~1; seen.add(key(ax, az));
      const cells = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => at.get(key(ax + i, az + j)));
      const crops = cells.filter(c => c && c.soil && c.crop && cropById[c.crop.id]);
      const seed = c => cropById[c.crop.id].seed / 2;   // seeds cost half as much then: a cell held one crop
      const plot = cells.every(c => c && !busy.has(key(c.x, c.z)) && !c.road && (c.soil || (!c.n && okLand(c))));
      let keep = null;
      if (plot) for (const c of crops) if (!keep || c.crop.g > keep.crop.g) keep = c;
      for (const c of crops) if (c !== keep) back += seed(c);
      const a = cells[0], fert = Math.max(0, ...cells.map(c => c && c.soil ? Math.floor(num(c.fert, 0, 0)) : 0));
      const sign = keep ? keep.sign || null : (cells.find(c => c && c.soil && c.sign) || {}).sign || null;
      const crop = keep ? keep.crop : null;
      for (const c of cells) if (c) {
        if (c.soil && !plot) back += hoe;
        c.soil = plot; c.crop = null; c.sign = null; c.fert = 0; c.order = null;
      }
      if (plot) Object.assign(a, {crop, sign, fert});
    }
    s.coins = num(s.coins, 0, 0) + Math.round(back);
    s.v = 6;
  },
  6(s) {
    // v1.4 unlock ladder: what the farm level already opened counts as seen, so old players get no flood of cards
    s.seenFL = legacyFarmLevel(s);
    // the new first goals count planted and sold; an old farm that has picked crops has planted at least as many
    if (s.stats) { s.stats.planted = Math.max(s.stats.planted || 0, s.stats.harvested || 0); }
    s.v = 7;
  },
  7(s) {
    // v1.5: the dock (a pier on the island edge) became the Fishing pond (2x2 on grass, opens at Farm level 10). Every dock
    // is removed and what each one cost is refunded (cost of the n-th dock = round(60 x 1.8^n)). Fishing XP, fish in
    // storage and stats.caught stay. Goal id 'dock' stays (now "Build a Fishing pond"): a paid 'g:dock' stays paid.
    const docks = arr(s.buildings).filter(b => b && b.kind === 'dock');
    if (docks.length) {
      let back = 0; for (let n = 0; n < docks.length; n++) back += Math.round(60 * Math.pow(1.8, n));
      const ids = new Set(docks.map(b => b.id));
      s.buildings = s.buildings.filter(b => !(b && b.kind === 'dock'));
      for (const t of arr(s.tiles)) if (t && ids.has(t.b)) t.b = 0;
      s.coins = num(s.coins, 0, 0) + back;
      s.notice = {...obj(s.notice), dockRefund: back};
    }
    s.v = 8;
  },
  8(s) {
    // v1.6: chunks grew from 8x8 to 10x10. Every cell keeps its x,z. A 10-chunk is owned if it overlaps any old 8-chunk
    // (so you never lose a cell; you gain the rest of those chunks as plain land, no trees or rocks). Its land type is
    // the type of the old chunk it overlaps most, but never a type without soil when a soil cell lies in it. The
    // missing cells are added by normalize() (every owned chunk has all its cells).
    const old = arr(s.chunks).filter(k => typeof k === 'string' && /^-?\d+,-?\d+$/.test(k)).map(k => k.split(',').map(Number));
    const oldLand = obj(s.lands), N = 10, O = 8, area = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
    const soilAt = new Set(arr(s.tiles).filter(t => t && t.soil).map(t => Math.floor(t.x / N) + ',' + Math.floor(t.z / N)));
    const found = new Map();   // new chunk key -> {land name: overlapping cells}
    for (const [ox, oz] of old) {
      const land = OLD_LANDS[oldLand[key(ox, oz)]] ? oldLand[key(ox, oz)] : 'meadow';
      for (let nx = Math.floor(ox * O / N); nx <= Math.floor((ox * O + O - 1) / N); nx++) for (let nz = Math.floor(oz * O / N); nz <= Math.floor((oz * O + O - 1) / N); nz++) {
        const m = found.get(key(nx, nz)) || found.set(key(nx, nz), {}).get(key(nx, nz));
        m[land] = (m[land] || 0) + area(ox * O, ox * O + O, nx * N, nx * N + N) * area(oz * O, oz * O + O, nz * N, nz * N + N);
      }
    }
    s.chunks = []; s.lands = {};
    for (const [k, m] of found) {
      let best = Object.keys(m).sort((a, b) => m[b] - m[a])[0];
      if (!OLD_LANDS[best].soil && soilAt.has(k)) best = Object.keys(m).filter(l => OLD_LANDS[l].soil).sort((a, b) => m[b] - m[a])[0] || 'meadow';
      s.chunks.push(k); s.lands[k] = best;
    }
    s.v = 9;
  },
  9(s) {
    // v1.7 plant depth: every crop is Common with no mutations and no lineage; the Almanac starts empty
    for (const t of arr(s.tiles)) if (t && t.crop) { t.crop.q = 0; t.crop.m = []; t.crop.r = 0; }
    s.almanac = {};
    s.v = 10;
  },
  // pet stats and traits: every pet starts at 70 everywhere and gets a seeded trait (a second one from pet level 10)
  10(s) {
    if (!Number.isFinite(s.seed)) s.seed = 1;
    for (const a of s.agents || []) {
      if (!a || a.kind === 'farmer' || !PETS[a.kind]) continue;
      a.st = {belly: MOOD.start, comfort: MOOD.start, fun: MOOD.start, social: MOOD.start};
      a.traits = [rollTrait(s, [])];
      if (petLevel(a) >= 10) a.traits.push(rollTrait(s, a.traits));
    }
    s.v = 11;
  },
  11(s) {
    for (const t of s.tiles || []) if (t) t.sl = 0;   // soil levels start at 0
    s.v = 12;
  },
  12(s) {   // v13: a moved building can be rebuilding (b.rb); nothing to change, normalize() keeps it valid
    s.v = 13;
  },
  13(s) {
    s.arcade = newArcade();   // arcade cabinets (v14): no plays, no best scores, nothing beaten
    s.v = 14;
  },
  14(s) {   // v15: the cabinets became roguelike runs. Keep the plays and what was beaten (its bonus stays); a best score is now a best floor
    const old = s.arcade && typeof s.arcade === 'object' ? s.arcade : {}, A = newArcade();
    for (const c of CABS) { const n = (old.plays || {})[c]; A.plays[c] = Number.isFinite(n) ? n : 0; A.beat[c] = !!(old.beat || {})[c]; }
    s.arcade = A; s.v = 15;
  },
  15(s) {   // v16: stations and the balloon keep what they make in an out box until a pet carries it to storage
    for (const b of s.buildings || []) b.out = [];
    s.v = 16;
  },
};
// Buildings saved before the one-pixel-size rule were 1x1; give them their 2x2 footprint, moving them if they don't fit.
function growBuildingV2(s, b) {
  const d = BUILDINGS[b.kind]; if (!d || (b.fw === d.fw && b.fd === d.fd)) return;
  const fits = (x, z) => { for (let i = 0; i < d.fw; i++) for (let j = 0; j < d.fd; j++) { const t = tileAt(s, x + i, z + j); if (!t || t.soil || (t.b && t.b !== b.id)) return false; } return true; };
  let spot = fits(b.x, b.z) ? [b.x, b.z] : null;
  for (let r = 1; r < 40 && !spot; r++) for (let dx = -r; dx <= r && !spot; dx++) for (let dz = -r; dz <= r && !spot; dz++) if (Math.max(Math.abs(dx), Math.abs(dz)) === r && fits(b.x + dx, b.z + dz)) spot = [b.x + dx, b.z + dz];
  if (!spot) return;   // no room anywhere: it stays small
  for (const t of s.tiles) if (t.b === b.id) t.b = 0;
  [b.x, b.z] = spot; b.fw = d.fw; b.fd = d.fd;
  for (let i = 0; i < d.fw; i++) for (let j = 0; j < d.fd; j++) tileAt(s, b.x + i, b.z + j).b = b.id;
}

// Soil only comes in whole plots: a broken one (some cells not soil, or a building or feature on it) is finished if
// its other cells are free grass, else it goes back to grass. Crops, signs and fertilizer off a plot's anchor move
// onto it (the most grown crop stays); what can't stay is set aside in s.orphans.
// A soil cell belongs to the plot its po points at (cells of another plot are left alone).
function fixPlots(s, orphan) {
  const seen = new Set();
  for (const t of s.tiles) {
    if (!t.soil) continue;
    const po = poOf(t), ox = t.x - (po & 1), oz = t.z - (po >> 1);
    if (seen.has(key(ox, oz))) continue;
    seen.add(key(ox, oz));
    const cells = plotCells(s, ox, oz), a = cells[0], mine = (c, k) => c && c.soil && poOf(c) === k;   // mine: the cell is soil of this plot's corner k
    const ok = cells.every((c, k) => c && !c.b && !c.n && !c.road && (mine(c, k) || (!c.soil && tillable(s, c))));
    let keep = null; for (const [k, c] of cells.entries()) if (mine(c, k) && c.crop && ok && (!keep || c.crop.g > keep.crop.g)) keep = c;
    if (ok && cells.every((c, k) => mine(c, k) && (c === a || (!c.crop && !c.sign && !c.fert)))) continue;   // a good plot
    const sign = keep ? keep.sign : (a && a.sign) || (cells.find((c, k) => mine(c, k) && c.sign) || {}).sign || null;
    const fert = Math.max(0, ...cells.map((c, k) => mine(c, k) ? c.fert : 0)), crop = keep ? keep.crop : null;
    cells.forEach((c, k) => {
      if (!c || (c.soil && !mine(c, k))) return;   // not there, or part of another plot
      if (c.crop && c !== keep) orphan('crops', {x: c.x, z: c.z, crop: c.crop});
      c.soil = ok; if (ok) c.po = k; else delete c.po; c.crop = null; c.sign = null; c.fert = 0;
    });
    if (ok) Object.assign(a, {crop, sign, fert});
  }
  s._soil = null;
}
// An orchard plant on grass (v1.24) is a plot whose 4 cells carry t.gr: no dirt under it. Anything else with t.gr is repaired: a mark on
// a cell that is not soil goes; a grass plot with no orchard plant on it goes back to plain grass.
function fixGrassPlots(s) {
  for (const t of s.tiles) if (t.gr && !t.soil) delete t.gr;
  for (const a of plots(s)) {
    const cells = plotCells(s, a.x, a.z); if (!cells.some(c => c && c.gr)) continue;
    if (a.crop && cropById[a.crop.id].orchard) { for (const c of cells) c.gr = true; continue; }
    for (const c of cells) if (c) { c.soil = false; delete c.po; delete c.gr; c.fert = 0; c.sl = 0; c.crop = null; c.sign = null; }
  }
  for (const t of s.tiles) if (!t.gr) delete t.gr;
  s._soil = null;
}
const num = (v, d, min = -Infinity) => (typeof v === 'number' && isFinite(v) ? Math.max(min, v) : d);
const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const arr = v => Array.isArray(v) ? v : [];
const itemList = v => arr(v).filter(id => ITEMS[id]);
// Repairs a (migrated) save so the game can always run it: missing fields get defaults, broken numbers are reset,
// content this version doesn't know (removed, or from a newer version) is set aside in s.orphans, not deleted.
export function normalize(s) {
  s.v = SAVE_VERSION;
  s.seed = num(s.seed, 12345) | 0; s.wseed = num(s.wseed, s.seed) | 0;
  s.coins = num(s.coins, START.coins, 0); s.food = num(s.food, START.food, 0); s.time = num(s.time, 0, 0);
  s.tut = Math.min(TUT.DONE, num(s.tut, TUT.DONE)); s.upgrades = obj(s.upgrades); s.eggsBought = obj(s.eggsBought);
  s.orphans = obj(s.orphans); s.events = [];
  s.almanac = obj(s.almanac);
  s.arcade = normalizeArcade(s.arcade);   // arcade (v15): tickets, unlocks, Heat, codex and the saved run
  for (const id of Object.keys(s.almanac)) { const a = obj(s.almanac[id]); if (!cropById[id]) { delete s.almanac[id]; continue; } s.almanac[id] = {n: num(a.n, 0, 0), q: Math.min(3, Math.floor(num(a.q, 0, 0))), m: arr(a.m).filter((k, i, l) => MUTATIONS[k] && l.indexOf(k) === i)}; }
  const orphan = (k, v) => (s.orphans[k] = s.orphans[k] || []).push(v);
  s.battle = normalizeBattleSave(s.battle, orphan);   // Sky Routes (v21): badges, Ribbons, Field Guide, Heat, the saved run
  s.stats = {harvested: 0, earned: 0, cooked: 0, caught: 0, planted: 0, sold: 0, ...obj(s.stats)};
  for (const k in s.stats) s.stats[k] = num(s.stats[k], 0, 0);
  s.crops = [...new Set(arr(s.crops).filter(id => cropById[id]).concat(CROPS.filter(c => c.unlock === 0 && !c.rare).map(c => c.id)))];
  s.cuts = [...new Set(arr(s.cuts).filter(v => BUSHES[v]))];   // owned bush cuttings (v1.24)
  s.skills = obj(s.skills); for (const k of Object.keys(SKILLS)) s.skills[k] = {xp: num(obj(s.skills[k]).xp, 0, 0)};
  delete s.seenFL; s.kept = [...new Set(arr(s.kept).filter(id => typeof id === 'string' && UNLOCKS[id]))];   // ids this save keeps open (from the old Farm level, migration 38)
  s.items = obj(s.items); for (const k in s.items) { s.items[k] = Math.floor(num(s.items[k], 0, 0)); if (!s.items[k]) delete s.items[k]; }
  s.tools = obj(s.tools); for (const k of TOOL_ORDER) s.tools[k] = Math.min(TIERS.length - 1, Math.floor(num(s.tools[k], 0, 0)));
  s.log = obj(s.log); for (const k in s.log) { s.log[k] = Math.floor(num(s.log[k], 0, 0)); if (!s.log[k]) delete s.log[k]; }
  s.found = obj(s.found); for (const k in s.found) s.found[k] = !!s.found[k];
  s.cropsFound = obj(s.cropsFound); for (const k in s.cropsFound) if (!cropById[k] || !s.cropsFound[k]) delete s.cropsFound[k]; else s.cropsFound[k] = true;
  delete s.freeEggs;   // v30: eggs are never free
  s.sell = obj(s.sell); for (const k in s.sell) if (!ITEMS[k] || !s.sell[k]) delete s.sell[k];
  s.claimed = obj(s.claimed); for (const k in s.claimed) if (s.claimed[k]) s.claimed[k] = true; else delete s.claimed[k];
  // Plant Mastery (stars already paid) and the market wagon (contracts, wait, prize credits)
  s.mastery = obj(s.mastery); s.mastery.seen = obj(s.mastery.seen);
  for (const k in s.mastery.seen) if (!cropById[k]) delete s.mastery.seen[k]; else s.mastery.seen[k] = Math.max(0, Math.min(3, Math.floor(num(s.mastery.seen[k], 0, 0))));
  s.wagon = obj(s.wagon); s.wagon.gap = num(s.wagon.gap, 0, 0); s.wagon.n = Math.floor(num(s.wagon.n, 0, 0)); s.wagon.credit = obj(s.wagon.credit);
  for (const k in s.wagon.credit) { const n = Math.floor(num(s.wagon.credit[k], 0, 0)); if (BUILDINGS[k] && n > 0) s.wagon.credit[k] = n; else delete s.wagon.credit[k]; }
  s.wagon.c = arr(s.wagon.c).filter(c => c && Number.isFinite(c.id) && Number.isFinite(c.coins) && Number.isFinite(c.xp) && Number.isFinite(c.left) && arr(c.lines).length && arr(c.lines).every(l => l && ITEMS[l.item] && Number.isFinite(l.n) && l.n > 0)).slice(0, WAGON.slots)
    .map(c => ({id: c.id, lines: c.lines.map(l => ({item: l.item, n: Math.floor(l.n)})), coins: Math.max(0, Math.round(c.coins)), xp: Math.max(0, Math.round(c.xp)), left: Math.max(1, c.left), total: Math.max(1, num(c.total, c.left, 1)), gold: !!c.gold,
      prize: c.prize && ((c.prize.kind === 'part' && obj(c.prize.items) && Object.keys(obj(c.prize.items)).every(k => ITEMS[k])) || (c.prize.kind === 'seed' && cropById[c.prize.id]) || (c.prize.kind === 'decor' && BUILDINGS[c.prize.id])) ? c.prize : null}));
  s.chunks = arr(s.chunks).filter(k => typeof k === 'string' && /^-?\d+,-?\d+$/.test(k));
  if (!s.chunks.length) s.chunks = ['0,0'];
  s.lands = obj(s.lands);
  for (const k in s.lands) if (!s.chunks.includes(k)) delete s.lands[k];
  // an owned chunk with no known land type is meadow (never the map's type: that could take soil away from crops)
  for (const k of s.chunks) if (!LANDS[s.lands[k]]) { if (s.lands[k] !== undefined) orphan('lands', {k, land: s.lands[k]}); s.lands[k] = 'meadow'; }
  // the greenhouse's bays (v34): plain ground, with the saved differences (soil, crops) put on them like on a farm chunk
  s.gh = obj(s.gh);
  s.gh.chunks = [...new Set(arr(s.gh.chunks).filter(k => typeof k === 'string' && /^-?\d+,-?\d+$/.test(k)).filter(k => { const [cx, cz] = k.split(',').map(Number); return ghCell(cx, cz); }))];
  if (Array.isArray(s.tiles)) {   // every cell written out (a hand-made save, or a test): the cells are used as they are
    s.tiles = s.tiles.filter(t => t && Number.isFinite(t.x) && Number.isFinite(t.z));
    index(s);
    for (const k of [...s.chunks, ...s.gh.chunks]) {   // every owned chunk has all its cells
      const [cx, cz] = k.split(',').map(Number);
      for (let x = cx * CS; x < cx * CS + CS; x++) for (let z = cz * CS; z < cz * CS + CS; z++)
        if (!tileAt(s, x, z)) s.tiles.push(newTile(x, z));
    }
    index(s);
  } else {   // v32: each chunk is made from the world seed, then the saved differences are put on it
    const cells = obj(s.cells); s.tiles = []; s.tidx = new Map();
    for (const k of [...s.chunks, ...s.gh.chunks]) { const [cx, cz] = k.split(',').map(Number); expandChunk(s, cx, cz, cells[k]); }
    dirty(s);
  }
  delete s.cells;
  s.buildings = arr(s.buildings).filter(b => {
    if (b && BUILDINGS[b.kind] && Number.isFinite(b.x) && Number.isFinite(b.z)) return true;
    orphan('buildings', b); return false;
  });
  if (s.soilLv === undefined) { let best = 0; for (const t of s.tiles) if (t.sl > best) best = t.sl; s.soilLv = best; }
  s.soilLv = Math.min(SOIL.max, Math.floor(num(s.soilLv, 0, 0)));
  for (const t of s.tiles) {
    if (t.nc) { t.n = null; delete t.nc; }   // a tree's cover is runtime only: settleTrees makes it again below (a state that is normalised twice)
    t.soil = !!t.soil; if (!t.soil) delete t.po; else if (!(t.po === 0 || t.po === 1 || t.po === 2 || t.po === 3)) t.po = (t.x & 1) | ((t.z & 1) << 1);   // its corner in its plot (v33)
    t.order = null; t.b = 0; t.res = null; t.fert = Math.floor(num(t.fert, 0, 0)); delete t.sl;
    if (t.crop && (!t.soil || !cropById[t.crop.id])) { orphan('crops', {x: t.x, z: t.z, crop: t.crop}); t.crop = null; }
    if (t.crop) {
      t.crop.g = num(t.crop.g, 0, 0); t.crop.wet = num(t.crop.wet, 0); t.crop.q = Math.min(3, Math.floor(num(t.crop.q, 0, 0))); t.crop.r = num(t.crop.r, 0, 0) & 7;
      const m = arr(t.crop.m).filter((id, i, l) => MUTATIONS[id] && l.indexOf(id) === i); t.crop.m = m.slice(0, t.crop.q); t.crop.tw = t.crop.tw ? 1 : 0; t.crop.hv = Math.min(2, Math.floor(num(t.crop.hv, 0, 0)));
      if (t.crop.lf !== undefined) { const lf = Math.floor(num(t.crop.lf, 0, 0)); if (lf > 0 && t.crop.g >= 1) t.crop.lf = Math.min(9, lf); else delete t.crop.lf; }   // crops left on a plot by a pet that was full
      if (cropById[t.crop.id].orchard) { t.crop.q = 0; t.crop.m = []; t.crop.f = Math.min(1, num(t.crop.f, 0, 0)); if (t.crop.g < 1) t.crop.f = 0; } else delete t.crop.f;   // orchard: no grade, a fruit timer once mature
    }
    t.lg = Math.min(3, Math.floor(num(t.lg, 0, 0)));
    if (t.sign && !cropById[t.sign]) t.sign = null;
    if (t.n && t.n.k === 'flower' && (t.n.clr || t.n.mark)) t.n = null;   // v42+: flowers are never a work job; an old clear mark means the player wanted it gone
    t.n = featureOk(t.n) ? t.n : (t.n && orphan('features', {x: t.x, z: t.z, n: t.n}), null);
    if (t.n && t.soil) { orphan('features', {x: t.x, z: t.z, n: t.n}); t.n = null; }
    if (t.road && !t.soil && !t.n) t.road = true; else delete t.road;   // a path (v1.3): absent = none; soil or a feature wins
  }
  for (const b of s.buildings) {
    const d = BUILDINGS[b.kind];
    b.r = Number.isFinite(b.r) ? ((Math.floor(b.r) % 4) + 4) % 4 : 0;
    const [tw, td] = footprint(b.kind, b.r);
    b.fw = num(b.fw, tw, 1); b.fd = num(b.fd, td, 1);
    if (b.build && !(Number.isFinite(b.build.t) && Number.isFinite(b.build.need))) delete b.build;
    if (b.build || (b.rb && !(Number.isFinite(b.rb.t) && Number.isFinite(b.rb.total) && b.rb.total > 0))) delete b.rb;
    else if (b.rb) b.rb = {t: Math.min(b.rb.total, Math.max(0, b.rb.t)), total: b.rb.total};
    if (b.build) {
      const p = obj(b.build.paid), items = {};
      for (const k in obj(p.items)) if (ITEMS[k]) items[k] = Math.floor(num(p.items[k], 0, 0));
      b.build.paid = {coins: num(p.coins, 0, 0), food: num(p.food, 0, 0), items};
    }
    if (d.workshop) {   // level, goods made, repeat, and the queue (its head is the recipe)
      b.lv = Math.min(WS_MAX, Math.floor(num(b.lv, 1, 1))); b.made = Math.floor(num(b.made, 0, 0)); b.loop = b.loop !== false;
      b.queue = arr(b.queue).filter(id => RECIPES[id] && RECIPES[id].ws && STATIONS[RECIPES[id].station] === b.kind && RECIPES[id].wl <= b.lv).slice(0, wsSlots(b.lv));
      b.recipe = b.queue[0] || null;
    }
    if (d.station) {
      if (b.recipe === undefined) b.recipe = DEFAULT_RECIPE[b.kind];
      if (b.recipe !== null && !(RECIPES[b.recipe] && STATIONS[RECIPES[b.recipe].station] === b.kind)) { orphan('recipes', {id: b.id, recipe: b.recipe}); b.recipe = DEFAULT_RECIPE[b.kind]; }
      b.items = itemList(b.items); b.reserved = itemList(b.reserved); b.t = num(b.t, 0, 0);
    }
    delete b.res; delete b.hauler;
  }
  let maxId = 0; for (const o of [...s.buildings, ...arr(s.agents), ...arr(s.orders)]) if (o && Number.isFinite(o.id)) maxId = Math.max(maxId, o.id);
  s.nextId = Math.max(num(s.nextId, 1), maxId + 1);
  for (const b of s.buildings) if (!Number.isFinite(b.id)) b.id = s.nextId++;
  for (const b of s.buildings) for (let i = 0; i < b.fw; i++) for (let j = 0; j < b.fd; j++) {
    const t = tileAt(s, b.x + i, b.z + j);
    if (t) { t.b = b.id; delete t.road; if (t.n) { orphan('features', {x: t.x, z: t.z, n: t.n}); t.n = null; } }
  }
  fixPlots(s, orphan);
  fixGrassPlots(s);
  settleTrees(s);   // trees take up 2x2: the cover is set (old saves: a tree whose window is taken moves to a free one, else it goes and a sapling comes back)
  ghEnsure(s);   // a farm with a finished greenhouse always has its first bay
  for (const b of s.buildings) if (b.kind === 'fishpond') b.farmer = b.farmer !== false; else delete b.farmer;
  s.notice = obj(s.notice); const dr = Math.floor(num(s.notice.dockRefund, 0, 0)); if (dr) s.notice.dockRefund = dr; else delete s.notice.dockRefund;   // one-time message for main.js
  for (const b of s.buildings) if (BUILDINGS[b.kind].station || b.kind === 'balloon') b.out = Array.isArray(b.out) ? b.out.filter(id => ITEMS[id]) : []; else delete b.out;
  for (const b of s.buildings) { if (b.gift) b.gift = true; else delete b.gift; }
  for (const b of s.buildings) if (BUILDINGS[b.kind].hive) b.honey = Math.min(HIVE.max, num(b.honey, 0, 0)); else delete b.honey;
  for (const b of s.buildings) if (BUILDINGS[b.kind].quarry) {
    b.ore = Math.min(QUARRY.max, num(b.ore, 0, 0)); b.lv = Math.min(QUARRY.up.length, Math.floor(num(b.lv, 0, 0)));
    if (b.lf !== undefined) { const lf = itemList(b.lf); if (lf.length) b.lf = lf; else delete b.lf; }
  } else { delete b.ore; delete b.lf; if (!isWorkshop(b)) delete b.lv; }
  if (!s.buildings.some(b => b.kind === 'house')) {   // a farm always has its house
    const spot = s.tiles.find(t => canPlace(s, 'house', t.x, t.z));
    if (spot) placeBuilding(s, 'house', spot.x, spot.z, true);
  }
  if (s.notice.ringGift) { delete s.notice.ringGift; giveRing(s); }   // v31: the free Battle Ring for a farm with Sky Route progress
  else if (s.notice.ring !== 'built' && !(Math.floor(num(s.notice.ring, 0, 0)) > 0)) delete s.notice.ring;
  s.orders = arr(s.orders).filter(o => {
    if (o && ITEMS[o.item] && Number.isFinite(o.n) && o.n > 0 && SKILLS[o.skill]) return true;
    orphan('orders', o); return false;
  });
  for (const o of s.orders) {
    if (!Number.isFinite(o.id)) o.id = s.nextId++;
    o.n = Math.floor(o.n); o.coins = num(o.coins, 0, 0); o.xp = num(o.xp, 0, 0);
    o.state = o.state === 'deliver' ? 'deliver' : 'open'; o.reserved = itemList(o.reserved); o.items = itemList(o.items);
    if (o.state === 'open' && (o.reserved.length || o.items.length)) { for (const id of [...o.reserved, ...o.items]) putItem(s, id); o.reserved = []; o.items = []; }
    o.bonus = Array.isArray(o.bonus) && (o.bonus[0] === 'food' || ITEMS[o.bonus[0]]) && Number.isFinite(o.bonus[1]) ? [o.bonus[0], o.bonus[1]] : null;
    delete o.hauler;
  }
  s.orderT = num(s.orderT, 0, 0);
  s.agents = arr(s.agents).filter(a => {
    if (a && (a.kind === 'farmer' || PETS[a.kind]) && Number.isFinite(a.x) && Number.isFinite(a.z)) return true;
    orphan('agents', a); return false;
  });
  if (!s.agents.some(a => a.kind === 'farmer')) s.agents.unshift(makeAgent(s, 'farmer', {x: 2, z: 3}));
  if (s.battle.run && !s.battle.run.ids.some(id => s.agents.some(a => a.id === id))) { orphan('runs', s.battle.run); s.battle.run = null; }   // every pet of the run is gone
  const tr = obj(s.trip);
  s.trip = s.trip && EXPEDITIONS[tr.to] ? {to: tr.to, t: num(tr.t, 0, 0), crew: arr(tr.crew).filter(id => s.agents.some(a => a.id === id && a.kind !== 'farmer'))} : (s.trip && orphan('trips', s.trip), null);
  if (s.trip && !s.trip.crew.length) s.trip = null;
  {   // unified farm skill tree: only known ids in FARM_TREE, each connected to 'start'
    const want = new Set(arr(s.tree)), got = ['start'];
    for (let grew = true; grew;) {
      grew = false;
      for (const id of want) {
        const n = FARM_TREE.by[id];
        if (!got.includes(id) && n && n.links.some(l => got.includes(l))) { got.push(id); grew = true; }
      }
    }
    s.tree = got; delete s._fx; delete s._fxN;
  }
  for (const a of s.agents) {
    a._s = s;
    if (!Number.isFinite(a.id)) a.id = s.nextId++;
    a._cap = levelCap(s);
    a.cxp = num(a.cxp, 0, 0);
    if (a.kind !== 'farmer') {   // stats and traits (v1.7): repaired without drawing random numbers
      const st = obj(a.st); a.st = {};
      for (const k of ['belly', 'comfort', 'fun', 'social']) a.st[k] = Math.min(100, num(st[k], MOOD.start, 0));
      const tr = [];
      for (const t of arr(a.traits)) if (TRAITS[t] && !tr.includes(t) && tr.length < 2) tr.push(t);
      a.traits = tr.length ? tr : [TRAIT_POOL[Math.abs(a.id) % TRAIT_POOL.length]];
      a.moves = PET_BATTLE[a.kind] ? (validMoves(a.kind, a.moves) ? a.moves.slice() : movesAt(a.kind, combatLevel(a))) : [];   // battle (v21)
      a.hold = typeof a.hold === 'string' && HELD[a.hold] ? a.hold : null; a.sore = num(a.sore, 0, 0);
      a.bond = num(a.bond, 0, 0);
      const validHat = BOND.hats.find(h => h.id === a.hat && bondRank(a) >= h.rank);
      a.hat = validHat ? validHat.id : 'none';
      a.petCd = num(a.petCd, 0, 0); a.zoomT = num(a.zoomT, 0, 0); a.rushT = num(a.rushT, 0, 0); a.hopT = 0;
      a.want = a.want && typeof a.want === 'object' && ['pet', 'item', 'gift'].includes(a.want.kind) ? {kind: a.want.kind, item: a.want.item || null, t: num(a.want.t, BOND.wantDur, 1)} : null;
      a.wantCd = num(a.wantCd, BOND.wantMin, 0);
    } else { delete a.st; delete a.traits; delete a.moves; delete a.hold; delete a.sore; delete a.bond; delete a.hat; delete a.petCd; delete a.zoomT; delete a.rushT; delete a.want; delete a.wantCd; delete a.hopT; }
    {   // the skill tree: only known ids, each one touching the start through learned nodes, and at most one node per exclusive group
      const T = TREES[a.kind], want = new Set(arr(a.tree)), got = ['start'], excl = new Set();
      if (T) for (let grew = true; grew;) {
        grew = false;
        for (const id of want) {
          const n = T.by[id];
          if (!got.includes(id) && n && (!n.excl || !excl.has(n.excl)) && n.links.some(l => got.includes(l))) {
            got.push(id); if (n.excl) excl.add(n.excl); grew = true;
          }
        }
      }
      a.tree = got; delete a._fx;
    }
    a.carry = itemList(a.carry); a.steps = []; a.job = null; a.held = null; a.idleT = 0; a.lookT = 0;
    a.water = num(a.water, 0, 0); a.xp = num(a.xp, 0, 0); a.cxp = num(a.cxp, 0, 0);
    a.trips = num(a.trips, 0, 0); delete a.speedLv; delete a.carryLv; a.restT = num(a.restT, 0);
    a.energy = num(a.energy, a.kind === 'farmer' ? 0 : cyclesOf(a, s), 0);
    a.facing = a.facing === -1 ? -1 : 1; a.baby = !!a.baby; a.anim = 'stand';
    if (typeof a.name !== 'string') a.name = a.kind === 'farmer' ? 'You' : PET_NAMES[a.id % PET_NAMES.length];
    {   // the work list: every work once; unknown and repeated ones dropped, missing ones added off
      const farmer = a.kind === 'farmer', all = farmer ? FARMER_WORKS : Object.keys(WORKS), seen = new Set(), l = [];
      for (const e of arr(a.works)) if (e && all.includes(e.w) && !seen.has(e.w)) { seen.add(e.w); l.push({w: e.w, on: !!e.on, subs: fixSubs(e.w, e.subs)}); }
      if (!Array.isArray(a.works)) a.works = farmer ? makeFarmerWorks() : makeWorks(a.kind, PETS[a.kind].fav);
      else { for (const w of all) if (!seen.has(w)) l.push({w, on: false, subs: makeSubs(w)}); a.works = l; }
    }
    delete a.work;
    const onTrip = (s.trip && s.trip.crew.includes(a.id)) || (s.battle.run && s.battle.run.ids.includes(a.id));
    if (onTrip) a.mode = 'away';
    else if (!['idle', 'work', 'rest', 'hungry', 'tohome'].includes(a.mode)) a.mode = 'idle';
  }
  s.eggs = arr(s.eggs).filter(e => { if (e && PETS[e.kind]) return true; orphan('eggs', e); return false; });
  for (const e of s.eggs) { e.t = num(e.t, 0, 0); e.x = num(e.x, 2); e.z = num(e.z, 2); }
  {   // each pet owns a built nest nobody else holds; a pet without one gets the nearest free nest (or none)
    const nests = s.buildings.filter(b => b.kind === 'nest' && !b.build), taken = new Set(s.eggs.map(e => e.nest));
    for (const a of s.agents) {
      if (a.kind === 'farmer') { delete a.nest; continue; }
      if (nests.some(b => b.id === a.nest) && !taken.has(a.nest)) taken.add(a.nest); else a.nest = null;
    }
    for (const a of s.agents) if (a.kind !== 'farmer' && !a.nest) {
      let best = null, bd = 1e9;
      for (const b of nests) if (!taken.has(b.id)) { const d = Math.abs(b.x + b.fw / 2 - a.x) + Math.abs(b.z + b.fd / 2 - a.z); if (d < bd) { bd = d; best = b; } }
      a.nest = best ? best.id : null; if (best) taken.add(best.id);
    }
  }
  dirty(s);
  return s;
}
function featureOk(n) {
  if (!n || typeof n !== 'object' || !FEATURES[n.k]) return false;
  n.g = Math.min(1, num(n.g, 1, 0)); n.clr = !!n.clr; n.mark = !!n.mark && !n.clr;
  if (n.k === 'bush' && !BUSHES[n.v]) return false;
  if (n.k === 'bush') n.o = n.o && BUSHES[n.v].rare && BUSHES[n.v].rare.item === n.o ? n.o : null;
  if (n.k === 'bush' && n.lf !== undefined) { const lf = Math.floor(num(n.lf, 0, 0)); if (lf > 0 && n.g >= 1) n.lf = Math.min(9, lf); else delete n.lf; }   // berries left by a pet that was full
  if ((n.k === 'tree' || n.k === 'rock') && n.lf !== undefined) { const lf = itemList(n.lf); if (lf.length) n.lf = lf; else delete n.lf; }   // wood/stone/ore left by a worker that was full
  if (n.k === 'rock') { if (!ORES.some(o => o.id === n.v)) n.v = n.g >= 1 ? 'stone' : null; }
  if (n.k === 'tree' || n.k === 'flower') n.v = Math.floor(num(n.v, 0, 0));
  return true;
}
// Text → a running game state. Throws SaveError('newer') for a save from a newer version (don't overwrite it!)
// and SaveError('corrupt' / 'old') for text that can't be loaded.
export function deserialize(str) {
  let s;
  try { s = JSON.parse(str); } catch (e) { throw new SaveError('corrupt', 'not JSON'); }
  if (!s || typeof s !== 'object' || typeof s.v !== 'number') throw new SaveError('corrupt', 'no version');
  if (s.v > SAVE_VERSION) throw new SaveError('newer', 'save is version ' + s.v);
  if (s.v < 2) throw new SaveError('old', 'save is version ' + s.v);   // the strip farm (v1) can't be carried over
  while (s.v < SAVE_VERSION) MIGRATIONS[s.v](s);
  normalize(s);
  // after loading, nothing is in anyone's hands and no station is half loaded: it all goes back to storage
  for (const a of s.agents) {
    for (const id of a.carry) putItem(s, id);
    a.carry = [];
    if (a.mode === 'work' || a.mode === 'tohome') a.mode = a.mode === 'tohome' ? 'hungry' : 'idle';
  }
  for (const p of s.buildings) if (isStation(p) && (!RECIPES[p.recipe] || p.items.length < recipeCount(RECIPES[p.recipe]))) {
    for (const id of [...p.items, ...p.reserved]) putItem(s, id);
    p.items = []; p.reserved = []; p.t = 0;
  }
  // an order being delivered: whatever was on its way is carried again
  for (const o of s.orders) if (o.state === 'deliver') { o.reserved = [...o.items, ...o.reserved]; o.items = []; }
  return s;
}
// Problems that must never be written over a good save (checked before every save).
export function checkSave(s) {
  const bad = [];
  for (const k of ['coins', 'food', 'time', 'nextId']) if (!Number.isFinite(s[k]) || s[k] < 0) bad.push(k + '=' + s[k]);
  for (const k in s.items) if (!Number.isFinite(s.items[k]) || s.items[k] < 0) bad.push('items.' + k);
  for (const k in s.skills) if (!Number.isFinite(s.skills[k].xp)) bad.push('skills.' + k);
  for (const k in s.tools) if (!Number.isFinite(s.tools[k])) bad.push('tools.' + k);
  const ids = new Set(s.buildings.map(b => b.id));
  for (const t of s.tiles) if (t.b && !ids.has(t.b)) { bad.push('tile ' + t.x + ',' + t.z + ' points at a missing building'); break; }
  const whole = t => { const o = plotAt(s, t.x, t.z); return !!o && plotCells(s, o.x, o.z).every((c, k) => c && c.soil && poOf(c) === k && !c.b && !c.n); };   // a plot is 4 soil cells, each at its own corner
  for (const t of s.tiles) if (t.soil && !whole(t)) { bad.push('broken plot at ' + t.x + ',' + t.z); break; }
  for (const t of s.tiles) if ((t.crop || t.sign || t.fert) && (plotAt(s, t.x, t.z) !== t)) { bad.push('crop off its plot at ' + t.x + ',' + t.z); break; }
  for (const a of s.agents) if (!Number.isFinite(a.x) || !Number.isFinite(a.z)) bad.push('agent ' + a.id + ' position');
  if (!s.agents.some(a => a.kind === 'farmer')) bad.push('no farmer');
  for (const k of s.chunks) if (!LANDS[s.lands[k]]) { bad.push('chunk ' + k + ' has no land type'); break; }
  return bad;
}
// Every item, wherever it is: storage, hands, stations, orders (the tests check nothing appears or vanishes).
export function itemTotals(s) {
  const out = {...s.items};
  const add = id => { out[id] = (out[id] || 0) + 1; };
  for (const a of s.agents) a.carry.forEach(add);
  for (const p of s.buildings) if (isStation(p)) { p.items.forEach(add); p.reserved.forEach(add); }
  for (const p of s.buildings) (p.out || []).forEach(add);
  for (const o of s.orders) { o.items.forEach(add); o.reserved.forEach(add); }
  return out;
}
