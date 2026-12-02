// Tuning and art lookups. All numbers for the economy live here.
import {onPhase4} from './route-data.js';
import {HELD, TYPES} from './battle-data.js';
import {t, has} from './text.js';   // all player text lives in lang/<lang>/data.json: data.<table>.<id>.<field>   // pure data: the held items a pet can carry into a Sky Route battle

// Fill the player text of a table of things from lang/<lang>/data.json: fillText(TABLE, 'data.crop', ['name', 'desc']) sets TABLE[id].name = t('data.crop.<id>.name').
const fillText = (table, prefix, fields) => { for (const [id, o] of Object.entries(table)) for (const f of fields) o[f] = t(`${prefix}.${id}.${f}`); };
const fillList = (list, prefix, fields) => { for (const o of list) for (const f of fields) o[f] = t(`${prefix}.${o.id}.${f}`); };

// Sprite cells: [sheet, cell size, col, row]. One sprite pixel = one ground texel (a tile is 8 px).
export const SHEETS = ['farmer8', 'pets8', 'crops8', 'crops8t', 'items8', 'farmenv8', 'farmprops16', 'farmdeco8', 'fish8', 'goods8', 'wild8', 'deco8', 'arcade16', 'orchard16', 'orchard8', 'trade8', 'bees8', 'trees16'];
const TR = (c, r) => ['trade8', 8, c, r];   // trade8: rows 0-3 = the goods of mill, jamhouse, press, loom; r0c6 empty star, r0c7 star, r1c6 gold star, r1c7 mastery seal
const G = (c, r) => ['goods8', 8, c, r], W = (c, r) => ['wild8', 8, c, r], D = c => ['deco8', 8, c, 0], A = c => ['arcade16', 16, c, 0];
// goods8 rows 8-10: battle gear icons (art/goods8/gen_battle.py): [col, row] per item id
const BATTLE_CELL = {iron_shell: [0, 8], wind_chime: [1, 8], clover_pin: [2, 8], fossil_charm: [3, 8], brew_heal: [4, 8], brew_pep: [5, 8], brew_cure: [6, 8],
  brew_flask: [7, 8], brew_revive: [0, 9], fish_pie: [1, 9], plum_tart: [2, 9], mushroom_soup: [3, 9], charm_leaf: [4, 9], charm_water: [5, 9], charm_fire: [6, 9],
  charm_ground: [7, 9], charm_stone: [0, 10], charm_sky: [1, 10], charm_steel: [2, 10], charm_bug: [3, 10], charm_fairy: [4, 10], charm_night: [5, 10]};
const GB = id => G(...BATTLE_CELL[id]);

// Land comes in 10x10 chunks (8x8 before v1.6). You own chunk (0,0) at the start and buy chunks next to land you own
// (4 directions), with no limit. The price depends on how many chunks you own (n, at least 1), not on where the chunk is:
// 234 at n = 1 (150 x 100/64, so a cell costs what it did with 8x8 chunks), then +9.61% a chunk up to 49 chunks owned, so the
// 48 chunks of the old 7x7 map still cost about 197,000 coins in all (196,770; it was 197,072). After that it rises in a straight
// line (the price of the 48th chunk x n / 48, about +365 coins a chunk): 100 chunks cost 1.57 million in all, 300 chunks 16 million.
export const CHUNK = {size: 10, price: n => { n = Math.max(1, Math.floor(n)); if (n === 1) return 60; if (n === 2) return 120; return Math.round(234 * Math.pow(1.0961, Math.min(n, 48) - 1) * Math.max(1, n / 48)); }};
// A pet or the farmer looks for work only in its zone: the chunks within PET_ZONE chunks (each way) of its home building (the
// farmer's is the house). A farm that fits inside the zone (a small farm) plays as if there were no zones.
export const PET_ZONE = 3;
// Soil comes in plots: 2x2 cells with their corner on any cell (save v33; before that, even coordinates only), one crop each. A plot grows PLOT_YIELD of its crop per harvest
// (coins, items and XP all count each one), so a field of plots keeps the pace of the old one-cell beds.
// coins to till one plot (2x2 grass cells) into soil. Each new plot costs more (Binaya, 2026-11-30: "make each new plot more expansive to hoe. Be careful
// on how quickly this cost grows"): HOE_COST + n + 0.04 n^2 for the n-th farm plot (0 -> 4, 10 -> 18, 20 -> 40, 40 -> 108, 60 -> 208, 100 -> 504), a gentle
// curve, never exponential; each hoe tier takes 25% off (HOE_OFF)
export const HOE_COST = 4, HOE_GROW = [1, 0.04], HOE_OFF = 0.25;
export const PLOT_YIELD = 2;
// Paths (Path tool): packed dirt on empty grass or stone land. Everyone walks `speed` times as fast on them, and
// routes prefer them when that is quicker overall. Clearing one gives nothing back.
export const ROAD = {cost: 3, speed: 2};   // 2 (was 1.5 until v1.29.1): a path detour pays off often enough that walkers really use paths

// ---------- land (v1.24: one land type) ----------
// Every chunk is grass. The old land types (woods, stone, flowers) are gone: a save made before v1.24 turns every chunk
// into meadow (migration 26) and keeps its trees, rocks, bushes and flowers. LANDS.meadow stays as the one entry the
// old code paths read (fl = the Farming level needed to buy land, the same as UNLOCKS['build:land']). Ids are saved.
export const LANDS = {
  meadow:  {fl: 2, soil: true},
};
fillText(LANDS, 'data.land', ['name', 'label']);
// What a new chunk holds (seeded: a hash of the chunk key and the farm seed, so a chunk always looks the same): how many of
// each, [min, max]. About 1 chunk in 1/find gets one find on top: a rock outcrop, an old grove, a flower patch or one old
// orchard plant (mature, tier 1-3).
export const SCATTER = {tree: [1, 4], rock: [0, 2], bush: [0, 2], flower: [3, 8], find: 1 / 6,
  finds: {outcrop: {rock: [5, 7]}, grove: {tree: [6, 6], bush: [2, 2]}, flowerpatch: {flower: [12, 16]}, orchard: {}},
  orchardTier: [1, 3], bushKinds: ['berry', 'herb', 'mushroom']};
// Condition crops (v1.24): the woods crops need shade (a grown tree within `r` cells of the plot), the flower crops need bloom
// (wild flowers, a flower pot, a hive or a mature orchard plant within `r` cells). Ids of the drawer tabs stay woods / flowers.
export const NEEDS = {
  shade: {r: 2},
  bloom: {r: 3},
};
fillText(NEEDS, 'data.need', ['name', 'tab', 'text', 'short']);

// ---------- natural features (on tiles: t.n = {k, g, v, mark}) ----------
// grow = seconds from nothing (stump, rubble, bare bush) to ready. Trees and rocks block walking and are only worked
// when marked (axe / pick); bushes (berry, herb, mushroom patch) and flowers are walked on like crops.
// A tree or rock never stands next to another one or a building, so they can never wall a part of the farm off.
export const FEATURES = {
  tree:   {block: true,  mark: true, grow: 150, hits: 3, skill: 'foraging', xp: 10},
  rock:   {block: true,  mark: true, grow: 90,  hits: 4, skill: 'mining'},
  bush:   {block: false, skill: 'foraging'},
  flower: {block: false},
};
fillText(FEATURES, 'data.feature', ['name']);

export const TREE_STAGE = [0.3, 0.65, 1];   // stump below .3, sapling below .65, young below 1, then a tree
export const TREE_YIELD = {wood: 3, sapling: 0.12};
// art: [bare, ripe]; a mushroom patch is bare earth until it sprouts. rare: at Foraging `lvl` a ripe patch is sometimes
// the rare item instead (shown with its own art).
export const BUSHES = {
  berry:    {item: 'berry',    n: 2, grow: 40, lvl: 1, xp: 4, cut: 150, art: [W(0, 0), W(1, 0)]},
  herb:     {item: 'herb',     n: 1, grow: 60, lvl: 3, xp: 6, cut: 300, art: [W(2, 0), W(3, 0)]},
  mushroom: {item: 'mushroom', n: 1, grow: 50, lvl: 1, xp: 5, cut: 250, art: [null, W(4, 0)],
             rare: {item: 'glowcap', lvl: 12, chance: 0.15, xp: 14, art: W(5, 0)}},
};
fillText(BUSHES, 'data.bush', ['name']);

// What a rock holds, rolled each time it forms. w = weight; lvl = Mining level needed to find it there.
export const ORES = [
  {id: 'stone',  lvl: 1,  w: 6,   xp: 4},
  {id: 'copper', lvl: 1,  w: 5,   xp: 8},
  {id: 'iron',   lvl: 6,  w: 3,   xp: 14},
  {id: 'gem',    lvl: 12, w: 0.8, xp: 30},
  {id: 'fossil', lvl: 1,  w: 0.4, xp: 20},
];
export const ROCK_STONE = 2;   // every rock gives this much stone, plus its ore
// Planting on grass (v1.24): a bush cutting is bought once in the Plant drawer (BUSHES[v].cut coins, Foraging opens at Farm level 8),
// then every bush costs BUSH_PLANT coins on a free grass cell. A sapling comes from a chopped tree, or costs SAPLING_COST coins.
export const BUSH_PLANT = 10, SAPLING_COST = 40;
// The Quarry (v1.24): fills one load per time[lv] seconds (up to `max` loads waiting). A load is `stone` stone and one roll of ORES by
// Mining level; the upgrade level `ore[lv]` multiplies the weight of every ore but plain stone. up[lv] = the price of level lv + 1.
export const QUARRY = {max: 4, stone: 3, time: [120, 90, 65, 45], ore: [1, 1.6, 2.4, 3.5], xp: 1,
  up: [{coins: 1500, items: {stone: 20, plank: 6}}, {coins: 5000, items: {stone: 50, plank: 14}}, {coins: 15000, items: {stone: 120, plank: 30}}]};
export const FLOWERS = ['red', 'yellow', 'white', 'blue'];   // flower variants, wild8 row 1

// Buildings stand on grid cells (fw x fd cells). `max` only on one-of-a-kind buildings (none = no limit; each extra one costs more instead). cost(n) = price of the next one when you have n. time(n) = seconds the
// next one takes to build itself after you place it (nobody has to work on it). `art` is the menu icon; in the world
// buildings are 3D models (view/models.js). Ids are saved: never rename one without a save migration.
const grow = (base, k) => n => Math.round(base * Math.pow(k, n));
// A building's price when n of its kind exist (sites count): coins and every material cost base x g^n. Only one-of-a-kind buildings keep a `max`.
const scaled = (coins, g, n, items) => ({coins: grow(coins, g)(n), ...(items ? {items: Object.fromEntries(Object.entries(items).map(([id, q]) => [id, Math.ceil(q * Math.pow(g, n) - 1e-9)]))} : {})});
// Greenhouse (v34): one per farm. Its inside is its own place (its bays are chunks far from the farm, see GH_CX). Everything planted inside grows
// growMul x as fast, ignores the time of day (a Night bloom crop always grows at its night rate), never dries (misters) and gets +luck; the Special
// grade (3) can only roll inside. Some crops (`gh: true`) can only be planted inside.
export const GREENHOUSE = {growMul: 1.25, luck: 0.5};
// The inside starts as one bay (a chunk like the first island) and grows to 3x3 bays. Bay k = bays bought after the first. The bays are chunks (GH_CX + 0..2, 0..2);
// the first is the middle one (GH_CX + 1, 1), so it can grow every way. Far from the farm (GH_CX x 10 cells) so the two never meet.
export const GH_CX = 400, GH_GRID = 3, GH_FIRST = [GH_CX + 1, 1];
export const GH_BAY = {coins: k => Math.round(1500 * Math.pow(1.5, k)), items: k => ({plank: 12 + 6 * k, stone: 10 + 5 * k, iron: 3 + 2 * k})};
// Landmarks (v1.30, the late-game coin sink): grand decor you can build up to LM_MAX of, each copy dearer than the last (price x LM_STEP). Every finished one adds its
// buff on top of its charm: xp = more Farm XP from every source, walk = pets walk faster (a fraction, so 0.01 = 1%). Prices are coins plus a few stone, planks,
// bricks and gems, so the coins are the sink: the first copies open at Farm level 26 to 47 (UNLOCKS) when a farm has about that much, the dear later copies keep
// absorbing the money of a farm that is far past that. Tuned with tools/pace.mjs.
export const LM_MAX = 4, LM_STEP = 2.6;
export const LANDMARKS = {
  gold_cat:      {xp: 0.005,  coins: 150000,  items: {stone: 40, brick: 4}},
  scarecrow:     {walk: 0.005, coins: 330000,  items: {plank: 30, brick: 6}},
  gold_fountain: {xp: 0.0075, coins: 730000,  items: {stone: 60, brick: 10, gem: 4}},
  clocktower:    {walk: 0.01, coins: 1600000, items: {plank: 50, brick: 16, gem: 6}},
  gold_windmill: {xp: 0.01,   coins: 3500000, items: {plank: 80, brick: 24, gem: 10}},
  monument:      {walk: 0.015, coins: 7800000, items: {stone: 150, brick: 40, gem: 16}},
};
const lmCost = k => n => ({coins: Math.round(LANDMARKS[k].coins * LM_STEP ** n), items: {...LANDMARKS[k].items}});
export const BUILDINGS = {
  house:  {art: ['farmprops16', 16, 0, 0], fw: 2, fd: 2, max: 1, cost: null, time: () => 0, store: true},
  crate:  {art: ['farmprops16', 16, 2, 0], fw: 2, fd: 2, cost: n => ({coins: grow(50, 1.7)(n)}), time: grow(15, 1.25), store: true},
  well:   {art: ['farmprops16', 16, 1, 0], fw: 2, fd: 2, cost: n => ({coins: grow(150, 1.8)(n)}), time: grow(20, 1.25)},
  fishpond: {art: ['farmprops16', 16, 0, 3], fw: 2, fd: 2, cost: n => ({coins: grow(150, 1.8)(n)}), time: grow(28, 1.25)},
  pot:    {art: ['farmprops16', 16, 3, 0], fw: 2, fd: 2, cost: n => ({coins: grow(150, 2)(n)}), time: grow(30, 1.25), station: 'cooking'},
  kennel: {art: ['farmprops16', 16, 2, 1], fw: 2, fd: 2, cost: n => ({coins: grow(120, 1.8)(n)}), time: grow(25, 1.25)},
  playmat: {art: ['farmprops16', 16, 2, 3], fw: 2, fd: 2, cost: n => ({coins: grow(60, 1.6)(n)}), time: grow(20, 1.2)},
  shed:   {art: ['farmprops16', 16, 0, 2], fw: 2, fd: 2, max: 1, cost: () => ({coins: 350}), time: () => 30},
  nest:   {art: ['farmprops16', 16, 3, 1], fw: 2, fd: 2, cost: n => ({coins: grow(50, 1.6)(n)}), time: grow(25, 1.1)},
  bench:  {art: G(1, 0), fw: 2, fd: 2, cost: n => ({coins: grow(250, 1.9)(n)}), time: grow(30, 1.25), station: 'crafting'},
  board:  {art: G(1, 7), fw: 2, fd: 2, max: 1, cost: () => ({coins: 250}), time: () => 25},
  cauldron: {art: G(1, 2), fw: 2, fd: 2, cost: n => ({coins: grow(400, 1.9)(n), items: {stone: 6 + 4 * n}}), time: grow(35, 1.25), station: 'brewing'},
  sprinkler: {art: G(1, 4), fw: 2, fd: 2, cost: n => scaled(150, 1.2, n, {plank: 2, copper: 2}), time: () => 10, nearSoil: true},
  balloon: {art: G(5, 7), fw: 2, fd: 2, max: 1, cost: () => ({coins: 1500, items: {plank: 8}}), time: () => 60},
  ring:   {art: G(6, 7), fw: 2, fd: 2, max: 1, cost: () => ({coins: 1000, items: {plank: 6, stone: 4}}), time: () => 45},
  yard:   {art: G(3, 7), fw: 2, fd: 2, max: 1, cost: () => ({coins: 800, items: {plank: 4, stone: 4}}), time: () => 40},
  greenhouse: {art: ['farmprops16', 16, 1, 3], fw: 2, fd: 2, max: 1, cost: n => ({coins: grow(900, 1.8)(n), items: {plank: 6 + 4 * n, stone: 4 + 2 * n}}), time: grow(45, 1.25)},
  hive:   {art: D(0), fw: 1, fd: 1, cost: n => scaled(600, 1.6, n, {plank: 3}), time: () => 30, hive: true},
  quarry: {art: G(1, 1), fw: 2, fd: 2, cost: n => scaled(1800, 1.7, n, {plank: 6}), time: grow(40, 1.25), quarry: true},
  // decor: no work, just charm (see CHARM). Every decor costs coins and the materials it is made of (Binaya, 2026-11-28: one rule for all).
  fence:  {art: D(1), fw: 1, fd: 1, cost: n => scaled(12, 1.08, n, {plank: 1}), time: () => 4, decor: 1},
  fpot:   {art: D(3), fw: 1, fd: 1, cost: n => scaled(40, 1.5, n, {stone: 1}), time: () => 6, decor: 2},
  lamp:   {art: D(2), fw: 1, fd: 1, cost: n => scaled(60, 1.5, n, {copper: 1, plank: 1}), time: () => 8, decor: 3},
  seat:   {art: D(4), fw: 1, fd: 1, cost: n => scaled(90, 1.5, n, {plank: 3}), time: () => 10, decor: 4},
  statue: {art: D(5), fw: 1, fd: 1, cost: n => scaled(900, 1.5, n, {stone: 10}), time: () => 20, decor: 8},
  pond:   {art: D(6), fw: 2, fd: 2, cost: n => scaled(1200, 1.5, n, {stone: 6}), time: () => 25, decor: 10},
  // arcade cabinets (see ARCADE below): 1x1, coins only, one of each
  cab_drop:  {art: A(0), fw: 1, fd: 1, max: 1, cost: () => ({coins: 400}), time: () => 20, arcade: true},
  cab_reels: {art: A(1), fw: 1, fd: 1, max: 1, cost: () => ({coins: 1500}), time: () => 25, arcade: true},
  cab_hilo:  {art: A(2), fw: 1, fd: 1, max: 1, cost: () => ({coins: 4000}), time: () => 30, arcade: true},
  // coin-only decor (money sinks); icons are placeholders until the art builder's cells land
  gnome:    {art: D(7), fw: 1, fd: 1, cost: n => scaled(250, 1.5, n, {stone: 2}), time: () => 5, decor: 3},
  birdbath: {art: D(8), fw: 1, fd: 1, cost: n => scaled(600, 1.5, n, {stone: 6}), time: () => 8, decor: 5},
  sundial:  {art: D(9), fw: 1, fd: 1, cost: n => scaled(1500, 1.5, n, {stone: 6, copper: 2}), time: () => 12, decor: 6},
  topiary:  {art: D(10), fw: 1, fd: 1, cost: n => scaled(3000, 1.5, n, {wood: 8, plank: 2}), time: () => 15, decor: 8},
  arch:     {art: A(6), fw: 2, fd: 1, cost: n => scaled(6000, 1.5, n, {plank: 8, iron: 2}), time: () => 30, decor: 10},
  fountain: {art: A(3), fw: 2, fd: 2, cost: n => scaled(15000, 1.5, n, {stone: 20, copper: 4}), time: () => 45, decor: 16},
  windmill: {art: A(4), fw: 2, fd: 2, cost: n => scaled(40000, 1.5, n, {plank: 24, stone: 10, iron: 6}), time: () => 60, decor: 24},
  gazebo:   {art: A(5), fw: 2, fd: 2, max: 1, cost: () => ({coins: 100000, items: {plank: 30, stone: 20, iron: 8}}), time: () => 90, decor: 30},
  // landmarks (see LANDMARKS): one buff each, up to LM_MAX copies, the price rising for every copy
  gold_cat:      {art: D(11), fw: 1, fd: 1, max: LM_MAX, cost: lmCost('gold_cat'), time: () => 30, decor: 10, landmark: true},
  scarecrow:     {art: D(12), fw: 1, fd: 1, max: LM_MAX, cost: lmCost('scarecrow'), time: () => 40, decor: 12, landmark: true},
  gold_fountain: {art: A(7), fw: 2, fd: 2, max: LM_MAX, cost: lmCost('gold_fountain'), time: () => 60, decor: 20, landmark: true},
  clocktower:    {art: D(13), fw: 1, fd: 1, max: LM_MAX, cost: lmCost('clocktower'), time: () => 75, decor: 16, landmark: true},
  gold_windmill: {art: A(8), fw: 2, fd: 2, max: LM_MAX, cost: lmCost('gold_windmill'), time: () => 90, decor: 28, landmark: true},
  monument:      {art: A(9), fw: 2, fd: 2, max: LM_MAX, cost: lmCost('monument'), time: () => 120, decor: 36, landmark: true},
  // workshops (Part 7b): stations with a queue and a level. station 'workshop' = the generic station code runs them; recipes are in RECIPES (ws: true).
  mill:     {art: TR(0, 0), fw: 2, fd: 2, cost: n => scaled(6000, 1.8, n, {plank: 10, stone: 8}), time: grow(60, 1.25), station: 'workshop', workshop: true},
  jamhouse: {art: TR(0, 1), fw: 2, fd: 2, cost: n => scaled(12000, 1.8, n, {plank: 14, stone: 10, brick: 4}), time: grow(75, 1.25), station: 'workshop', workshop: true},
  press:    {art: TR(0, 2), fw: 2, fd: 2, cost: n => scaled(24000, 1.8, n, {plank: 18, brick: 8}), time: grow(90, 1.25), station: 'workshop', workshop: true},
  loom:     {art: TR(0, 3), fw: 2, fd: 2, cost: n => scaled(48000, 1.8, n, {plank: 24, brick: 12}), time: grow(105, 1.25), station: 'workshop', workshop: true},
  wagon:    {art: ['items8', 8, 0, 2], fw: 2, fd: 2, max: 1, cost: () => ({coins: 20000, items: {plank: 12}}), time: () => 60, wagon: true},
};
for (const [k, b] of Object.entries(BUILDINGS)) {   // a landmark's line also tells its buff: {pct} % and {max} copies
  b.label = t(`data.building.${k}.label`);
  b.blurb = t(`data.building.${k}.blurb`, LANDMARKS[k] ? {pct: +(100 * (LANDMARKS[k].xp || LANDMARKS[k].walk)).toFixed(2), max: LM_MAX} : undefined);
}

export const BUILD_ORDER = ['crate', 'well', 'pot', 'kennel', 'playmat', 'shed', 'nest', 'bench', 'fishpond', 'board', 'cauldron', 'sprinkler', 'balloon', 'ring', 'yard', 'greenhouse', 'quarry', 'hive', 'mill', 'jamhouse', 'press', 'loom', 'wagon', 'cab_drop', 'cab_reels', 'cab_hilo'];
export const DECOR_ORDER = ['fence', 'fpot', 'lamp', 'seat', 'statue', 'pond', 'gnome', 'birdbath', 'sundial', 'topiary', 'arch', 'fountain', 'windmill', 'gazebo', 'gold_cat', 'scarecrow', 'gold_fountain', 'clocktower', 'gold_windmill', 'monument'];
// Build drawer tabs: every id of BUILD_ORDER and DECOR_ORDER is in exactly one (a sim test fails if one is missing).
// A kind with no entry still shows, in the first tab.
export const BUILD_TABS = ['farm', 'pets', 'make', 'gather', 'fun', 'decor'].map(id => [id, t(`data.buildtab.${id}`)]);
export const BUILD_CAT = {
  crate: 'farm', well: 'farm', shed: 'farm', sprinkler: 'farm', greenhouse: 'farm', board: 'farm', balloon: 'farm', ring: 'farm', yard: 'farm',
  kennel: 'pets', playmat: 'pets', nest: 'pets', pot: 'pets',
  bench: 'make', cauldron: 'make', mill: 'make', jamhouse: 'make', press: 'make', loom: 'make', wagon: 'make',
  fishpond: 'gather', hive: 'gather', quarry: 'gather',
  cab_drop: 'fun', cab_reels: 'fun', cab_hilo: 'fun',
  ...Object.fromEntries(DECOR_ORDER.map(k => [k, 'decor'])),
};
export const buildCat = k => BUILD_CAT[k] || BUILD_TABS[0][0];
// ---------- skill unlocks (Binaya, 2026-11-29: "get rid of the overall farm level and instead move to skill based leveling and unlocking") ----------
// Every unlock belongs to ONE skill and needs a level in it, like RuneScape's skill guides. There is no overall level. Farming is
// open from the start; every other skill opens at a level of an earlier skill (a small skill tree: the 'skill:<id>' rows below).
// A skill's first tool, station or egg opens with the skill (level 1 of it), so every open skill can gain XP. Anything not listed is
// open from the start (tab:farm, tool:clear, tab:skills). Ids: tab:<menu tab>, skill:<skill>, build:<building or 'land'>,
// tool:<Tools-tab tool>, item:<USES item>, egg:<pet>, sys:<system>, rec:<trade good>, ws:<workshop level>. Ids are saved and used
// everywhere: never rename one. Row = [skill, level] or [skill, level, alsoSkill, alsoLevel] (a second requirement, used rarely).
// The levels were picked with tools/pace.mjs --legacy --unlocks: each id opens at about the minute it opened under the old Farm level
// (claude_SKILL_UNLOCKS_PLAN.md has the table). Land (LANDS), expeditions (EXPEDITIONS) and grades (GRADES) keep their own level.
export const UNLOCKS = {
  // farming
  'skill:catching': ['farming', 2], 'build:land': ['farming', 2], 'skill:building': ['farming', 3], 'skill:petcare': ['farming', 3], 'build:well': ['farming', 5], 'sys:grades': ['farming', 5],
  'skill:foraging': ['farming', 5], 'skill:cooking': ['farming', 3],   // cooking (and its pot) opens with the pets, who eat its food (Binaya, 2026-12-01)
  'sys:soil': ['farming', 13], 'sys:mutations': ['farming', 15],
  'build:shed': ['farming', 16], 'skill:fishing': ['farming', 19], 'build:greenhouse': ['farming', 21],
  'sys:mastery': ['farming', 21], 'build:sprinkler': ['farming', 31],
  'build:wagon': ['farming', 48], 'sys:prizes': ['farming', 50, 'petcare', 34], 'sys:gold': ['farming', 50, 'petcare', 37],
  // building
  'build:crate': ['building', 1], 'tool:path': ['building', 1], 'build:fpot': ['building', 3], 'build:cab_drop': ['building', 3],
  'build:gnome': ['building', 4], 'build:fence': ['building', 5], 'build:seat': ['building', 5], 'build:birdbath': ['building', 5],
  'build:board': ['building', 6], 'build:sundial': ['building', 6], 'build:cab_reels': ['building', 6], 'build:lamp': ['building', 7],
  'build:topiary': ['building', 7], 'build:cab_hilo': ['building', 8], 'build:statue': ['building', 11], 'build:arch': ['building', 12],
  'build:fountain': ['building', 16], 'build:windmill': ['building', 16], 'build:gazebo': ['building', 18], 'build:scarecrow': ['building', 22],
  'build:gold_cat': ['building', 25], 'build:clocktower': ['building', 28], 'build:gold_fountain': ['building', 34],
  'build:gold_windmill': ['building', 40], 'build:monument': ['building', 46],
  // petcare
  'tab:pets': ['petcare', 1], 'build:nest': ['petcare', 1], 'egg:frog': ['petcare', 1], 'build:kennel': ['petcare', 3], 'sys:mood': ['petcare', 3],
  'egg:raccoon': ['petcare', 3], 'sys:fun': ['petcare', 5], 'build:playmat': ['petcare', 5], 'egg:hedgehog': ['petcare', 6],
  'sys:traits': ['petcare', 6], 'egg:snail': ['petcare', 8], 'build:yard': ['petcare', 10], 'build:ring': ['petcare', 12],
  'build:balloon': ['petcare', 14],
  // cooking
  'build:pot': ['cooking', 1], 'skill:brewing': ['cooking', 13],
  // foraging
  'tool:axe': ['foraging', 1], 'item:sapling': ['foraging', 1], 'skill:crafting': ['foraging', 5], 'skill:mining': ['foraging', 9],
  'skill:beekeeping': ['foraging', 20],
  // crafting
  'build:bench': ['crafting', 1], 'build:mill': ['crafting', 24], 'ws:2': ['crafting', 25], 'rec:canesugar': ['crafting', 26],
  'rec:potatostarch': ['crafting', 29], 'build:jamhouse': ['crafting', 31], 'rec:peachpreserve': ['crafting', 33], 'ws:3': ['crafting', 35],
  'rec:sunseedmeal': ['crafting', 37], 'build:press': ['crafting', 38], 'rec:fizzjam': ['crafting', 39], 'rec:lemonade': ['crafting', 40],
  'rec:sunseedoil': ['crafting', 41], 'build:loom': ['crafting', 42], 'rec:rosedye': ['crafting', 43], 'rec:inkdye': ['crafting', 44],
  'ws:4': ['crafting', 45], 'rec:goldmeal': ['crafting', 46], 'rec:frostjelly': ['crafting', 47], 'rec:meloncooler': ['crafting', 48],
  'rec:basket': ['crafting', 49], 'ws:5': ['crafting', 50], 'rec:plumconserve': ['crafting', 50, 'petcare', 35],
  'rec:mooncider': ['crafting', 50, 'petcare', 36], 'rec:quilt': ['crafting', 50, 'building', 48],
  // fishing
  'build:fishpond': ['fishing', 1],
  // mining
  'tool:pick': ['mining', 1], 'build:quarry': ['mining', 1],
  // brewing
  'build:cauldron': ['brewing', 1], 'item:fertilizer': ['brewing', 1], 'item:tonic': ['brewing', 1],
  // beekeeping
  'build:hive': ['beekeeping', 1], 'tool:flower': ['beekeeping', 1],
  // catching
  'tool:net': ['catching', 1], 'build:pond': ['catching', 1],
};
export const unlockReq = id => { const r = UNLOCKS[id]; return r ? {skill: r[0], lvl: r[1], also: r[2] ? {skill: r[2], lvl: r[3]} : null} : null; };
// everything one skill opens, by level: [{id, lvl, kind}]. kind 'unlock' = a row of UNLOCKS (the id is the UNLOCKS id, and it includes the
// skills this one opens); the content gates that already exist come as ids with a prefix, so they never clash: 'crop:<id>' (Farming),
// 'fish:<id>' (Fishing), 'ore:<id>' (Mining), 'bush:<kind>' and 'bush:<kind>:rare' (Foraging), 'critter:<id>' (Catching),
// 'recipe:<key>' (Cooking, Crafting, Brewing stations), 'orchard:<id>' (Beekeeping). Nothing here is new content: it lists what the
// skill's level already gates, so the skill guide can show something every few levels. Only 'unlock' rows go through isUnlocked.
const KIND_ORDER = {unlock: 0, crop: 1, orchard: 1, fish: 1, ore: 1, bush: 1, critter: 1, recipe: 2};
export function skillUnlocks(skill) {
  const out = [], add = (id, lvl, kind) => { if (lvl >= 1) out.push({id, lvl, kind}); };
  for (const id of Object.keys(UNLOCKS)) if (UNLOCKS[id][0] === skill) add(id, UNLOCKS[id][1], 'unlock');
  if (skill === 'farming') for (const [g, L] of Object.entries(CROP_TYPE_LV)) add('crop:' + CROPS.filter(c => c.group === g && !c.rare && !c.orchard).sort((a, b) => a.lvl - b.lvl)[0].id, L, 'crop');   // a plant type opens (shop seeds have no level)
  if (skill === 'fishing') for (const f of FISH) add('fish:' + f.id, f.lvl, 'fish');
  if (skill === 'mining') for (const o of ORES) add('ore:' + o.id, o.lvl, 'ore');
  if (skill === 'foraging') for (const k of Object.keys(BUSHES)) { add('bush:' + k, BUSHES[k].lvl, 'bush'); if (BUSHES[k].rare) add('bush:' + k + ':rare', BUSHES[k].rare.lvl, 'bush'); }
  if (skill === 'catching') for (const k of CRITTER_ORDER) add('critter:' + k, CRITTERS[k].lvl, 'critter');
  if (skill === 'beekeeping') for (const c of ORCHARD) add('orchard:' + c.id, c.bk, 'orchard');
  for (const k of Object.keys(RECIPES)) if (RECIPES[k].station === skill && !UNLOCKS['rec:' + k]) add('recipe:' + k, RECIPES[k].lvl, 'recipe');
  return out.sort((a, b) => a.lvl - b.lvl || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.id < b.id ? -1 : 1));
}

// ---------- pet stats, mood and traits (v1.7, depth design section 4) ----------
// Stats run 0..100. Mood is the weighted mean of the UNLOCKED stats; before Farm level 7 there is no mood at all.
export const STAT_ORDER = ['energy', 'belly', 'comfort', 'fun', 'social'];
export const STATS = {
  energy:  {unlock: 'sys:mood'},
  belly:   {unlock: 'sys:mood'},
  comfort: {unlock: 'sys:mood'},
  fun:     {unlock: 'sys:fun'},
  social:  {unlock: 'sys:fun'},
};
fillText(STATS, 'data.stat', ['label']);

export const MOOD = {
  start: 70, glum: 35, happy: 65, joyful: 84, sunnyFloor: 40,
  tiers: {   // speed and pet XP are multiplied by 1 + value; item = chance of +1 item on a finished gathering trip
    glum:   {col: '#6f86b8', speed: 0, xp: 0, item: 0},
    okay:   {col: '#a09070', speed: 0, xp: 0, item: 0},
    happy:  {col: '#5aa83c', speed: 0.10, xp: 0.20, item: 0},
    joyful: {col: '#e8a010', speed: 0.20, xp: 0.40, item: 0.10},
  },
  treat: 40, treatFoodie: 60, treatBelow: 50, joyfulLuck: 0.25, almanacMul: 1.05,   // a Treat at a meal when Belly is under treatBelow; luck parts for Joyful pets and Green paw; +5% value for a crop with all 8 mutations found
  glumCycles: 1, minCycles: 2,   // Glum: 1 trip fewer before a meal, never under 2
  bellyDrain: 0.35, meal: 60,    // belly per second; a meal refills
  comfortHouse: 40, comfortBed: 70, comfortCharm: 2, comfortMax: 30, comfortRate: 0.5, charmReach: 6,
  funWork: -0.05, funFav: 0.05, funTrain: 1, funNight: 0.04, playfulDrain: 1.5, funRate: 0.5,
  socialBase: 25, socialPer: 25, socialReach: 4, socialTau: 60,
};
fillText(MOOD.tiers, 'data.mood', ['label']);
export const PLAY = {below: 40, time: 8, rate: 3};   // a pet with Fun under `below` plays `time` s on a mat, +`rate` Fun per second
// Traits: `w` weights a stat double in the mood mean (only once traits are open, Farm level 10).
export const TRAITS = {
  foodie:   {w: {belly: 2}},
  social:   {w: {social: 2}},
  homebody: {w: {comfort: 2}},
  playful:  {w: {fun: 2}},
  tireless: {},
  sunny:    {},
  nightowl: {},
  greenpaw: {luck: 0.2},
};
fillText(TRAITS, 'data.trait', ['label', 'text']);

export const TRAIT_POOL = ['foodie', 'social', 'homebody', 'playful', 'tireless', 'sunny', 'nightowl', 'greenpaw'];
// Charm: the decor you have. Every `per` charm gives every pet 1 more trip before it rests (up to `max`).
export const CHARM = {per: 10, max: 3};
// Beehives: jars per second = (base + per x nectar nearby, up to `flowers` nectar) / jar. Nectar comes only from mature orchard plants
// (ORCHARD below) with a plot cell within `reach` of the hive; with none in reach the hive makes nothing.
export const HIVE = {max: 5, reach: 3, base: 0.2, per: 0.12, flowers: 10, jar: 60, wax: 0.25, xp: 15};
// One-off upgrades bought in the Farm tab: {label, cost, art, blurb}. None yet.
export const UPGRADES = {};

// ---------- activities (skills) ----------
// Skill icons: goods8 rows 11-12 (art/goods8/gen_skills.py) and Pet care (7,1); no other thing uses these pictures.
// Levels 1-50. XP to go from level L to L+1. The farmer earns full XP, pets half (they are the idle engine).
export const SKILLS = {
  farming:  {icon: G(0, 11)},
  fishing:  {icon: G(1, 11)},
  cooking:  {icon: G(2, 11)},
  foraging: {icon: G(3, 11)},
  crafting: {icon: G(4, 11)},
  mining:   {icon: G(5, 11)},
  brewing:  {icon: G(6, 11)},
  beekeeping: {icon: G(7, 11)},
  catching: {icon: G(0, 12)},
  building: {icon: G(1, 12)},   // a hammer
  petcare:  {icon: G(7, 1)},   // a paw
};
fillText(SKILLS, 'data.skill', ['name', 'about']);

export const SKILL_ORDER = ['farming', 'fishing', 'cooking', 'foraging', 'crafting', 'mining', 'brewing', 'beekeeping', 'catching', 'building', 'petcare'];
export const MAX_LEVEL = 50;
// XP of the two skills that have no crop to pick (tuned with tools/pace.mjs --legacy --unlocks, see claude_SKILL_UNLOCKS_PLAN.md):
// Building XP = per x the coins a building or decor cost when you place it (at least min), plus `path` per tile of the first `pathMax` tiles of path.
// Pet care XP = hatching an egg, a pet's meal (1 + 1 per `mealLv` pet levels: a grown pet's care counts more, so the skill keeps its pace
// after pets reach their level cap), a pet's level-up.
// Above `knee` coins the XP grows only with the price to the power `pow` (0.65; it was the square root, and Building 45 to 50 then took 3x the step
// before), so a landmark (millions of coins) still does not jump a skill to 50.
export const BUILDING_XP = {per: 0.1, min: 1, knee: 4000, pow: 0.65, path: 0.5, pathMax: 60};
export const buildingXP = coins => Math.max(BUILDING_XP.min, Math.round(coins <= BUILDING_XP.knee ? coins * BUILDING_XP.per : BUILDING_XP.knee * BUILDING_XP.per * Math.pow(coins / BUILDING_XP.knee, BUILDING_XP.pow)));
export const PETCARE_XP = {hatch: 20, meal: 1, mealLv: 4, level: 8};
export const petcareMealXP = lv => PETCARE_XP.meal + Math.floor(lv / PETCARE_XP.mealLv);
// The old Farm level was a number in the economy (order size, wagon contract, arcade price). lvEq(skill, level) = the Farm level the same
// minute of play had when the skill is at that level, totalEq(Total level) likewise (points read from tools/pace.mjs --legacy --unlocks;
// the levels between are interpolated). They only keep the old pace of those numbers; nothing opens by them.
const interp = (pts, x) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + (d - b) * (x - a) / (c - a); }
  return pts[pts.length - 1][1];
};
const FARMING_EQ = [[1, 1], [2, 2], [3, 3], [5, 4], [7, 5], [10, 6], [15, 8], [19, 10], [21, 12], [27, 15], [31, 17], [35, 19], [38, 20], [41, 21], [43, 22], [47, 25], [50, 30]];
const OTHER_EQ = [[1, 5], [3, 8], [5, 10], [8, 12], [12, 15], [15, 17], [19, 19], [22, 20], [25, 21], [27, 22], [31, 25], [36, 30], [40, 35], [44, 40], [48, 45], [50, 50]];
const TOTAL_EQ = [[1, 1], [2, 2], [4, 3], [7, 4], [11, 5], [14, 6], [28, 8], [45, 10], [57, 12], [98, 15], [122, 17], [147, 19], [163, 20], [214, 25], [246, 30], [265, 35], [336, 40], [365, 45], [380, 50]];
export const lvEq = (skill, L) => Math.round(interp(skill === 'farming' ? FARMING_EQ : OTHER_EQ, L));
export const totalEq = total => Math.round(interp(TOTAL_EQ, total));
export const xpToNext = L => Math.round(40 * Math.pow(1.13, L - 1));
export const PET_XP = 0.5;
// Skills that gain from a fixed list of actions (Foraging, Mining, Catching, Beekeeping, Brewing, Pet care) have no crop that grows in value, so their XP
// per action was flat while the XP to the next level grows 13% a level: every 5-level step took about 1.8x the one before and none of them got near
// level 50 (Binaya, 2026-11-30: "fix all of the largest balance issues"). From level `from` on, each action of these skills pays (1 + growth[skill])
// ^ (level - from) times its XP, so the steps stay within about 1.5x of each other. Farming has its own curve (farmXpMul in sim.js).
// Retuned the same day, after a bot fix: foragers had never picked bushes (honey came first) and the cauldron had no herbs, so Foraging and Brewing
// ran 10 h slower than the numbers below were set for. With the bot picking bushes, Foraging 0.06 -> 0.03, Brewing 0.04 -> 0.025, Beekeeping
// 0.045 -> 0.04 keep Foraging, Brewing and Beekeeping 50 at 14-18 h with the rest. Fishing (the end of its fish list at level 14 made 20-25 take
// 3x the step before) gets a small 0.012.
export const GATHER_XP = {growth: {foraging: 0.03, mining: 0.05, catching: 0.055, beekeeping: 0.04, brewing: 0.025, petcare: 0.04, fishing: 0.012}, from: 10};
export const gatherXpMul = (skill, L) => GATHER_XP.growth[skill] ? Math.pow(1 + GATHER_XP.growth[skill], Math.max(0, L - GATHER_XP.from)) : 1;
// The Farm level system that existed before 2026-11-29, FROZEN: the save migration (v38 -> v39) turns it into the set of ids a save
// keeps, and tools/pace.mjs keeps its bot on the same progress curve. Never edit. farmXp[L] = total XP of every skill at Farm level L;
// unlocks = id -> the Farm level it needed.
export const LEGACY = {
  farmXp: [
    0, 0, 30, 80, 220, 400, 680, 1140, 1695, 2330,
    2960, 3625, 4565, 5836, 8205, 11555, 14850, 20430, 26540, 33785,
    49155, 71590, 88305, 108855, 130210, 148735, 175395, 204520, 239745, 280050,
    325940, 361000, 402290, 442210, 488445, 541150, 596340, 657250, 722685, 799740,
    881905, 977150, 1079190, 1185740, 1305375, 1434485, 1581005, 1734910, 1911790, 2100370,
    2311515,
  ],
  unlocks: {
    'tab:skills': 2, 'tool:clear': 1,
    'tab:farm': 1, 'build:crate': 3, 'tool:path': 3,
    'build:well': 4, 'sys:grades': 4,
    'tab:pets': 5, 'build:nest': 5, 'egg:frog': 5, 'build:pot': 5, 'skill:cooking': 5,   // pets and their food open together
    'build:land': 6, 'build:fpot': 6,
    'build:kennel': 7, 'sys:mood': 7, 'egg:raccoon': 7,
    'skill:foraging': 8, 'tool:axe': 8, 'item:sapling': 8, 'sys:mutations': 8, 'sys:soil': 11,
    'build:bench': 9, 'sys:fun': 9, 'build:playmat': 9, 'skill:crafting': 9, 'build:fence': 9, 'build:seat': 9,
    'egg:hedgehog': 10, 'sys:traits': 10, 'build:fishpond': 10, 'skill:fishing': 10,   // fishing comes later: the first hours are farming, cooking and foraging
    'build:board': 11,
    'build:greenhouse': 12,
    'skill:mining': 13, 'tool:pick': 13, 'build:quarry': 13, 'build:lamp': 13, 'egg:snail': 13,
    'build:shed': 14,   // crop automation (replanting) opens at about 45-60 minutes of play (Binaya, 2026-11-29: "Automation comes in a bit too early")
    'build:cauldron': 15, 'skill:brewing': 15, 'item:fertilizer': 15, 'item:tonic': 15, 'build:statue': 15,
    'build:sprinkler': 17, 'build:yard': 17, 'build:ring': 17,   // the Battle Ring opens with the Training Yard (Binaya, 2026-11-29: "locked behind a farm level. Unlocked later on")
    'build:balloon': 19,
    'build:cab_drop': 6, 'build:cab_reels': 10, 'build:cab_hilo': 14,
    'skill:beekeeping': 22, 'build:hive': 22, 'skill:catching': 22, 'tool:net': 22, 'tool:flower': 22, 'build:pond': 22,
    'build:gnome': 8, 'build:birdbath': 9, 'build:sundial': 11, 'build:topiary': 13, 'build:arch': 16, 'build:fountain': 18, 'build:windmill': 20, 'build:gazebo': 23,
    // Plant Mastery (FL12) and Workshops (Part 7 of claude_MIDGAME_PLAN.md). Every Farm level from 24 to 50 opens something:
    // rec:<good> = that trade good's recipe (a workshop also needs the level in the recipe's `wl`), ws:<n> = workshop upgrades to level n.
    'sys:mastery': 12,
    'build:mill': 24,
    'build:wagon': 25, 'ws:2': 25,
    'rec:canesugar': 26, 'rec:potatostarch': 27,
    'build:jamhouse': 28,
    'rec:peachpreserve': 29, 'ws:3': 30, 'rec:sunseedmeal': 31,
    'build:press': 32,
    'rec:fizzjam': 33, 'rec:lemonade': 34, 'rec:sunseedoil': 35,
    'build:loom': 36,
    'rec:rosedye': 37, 'rec:inkdye': 38, 'ws:4': 39, 'rec:goldmeal': 40, 'rec:frostjelly': 41, 'rec:meloncooler': 42, 'rec:basket': 43,
    'sys:prizes': 44,
    'ws:5': 45, 'rec:plumconserve': 46, 'rec:mooncider': 47, 'rec:quilt': 48,
    'sys:gold': 49,
    // Landmarks (the late-game coin sink): the first copies open here, the dearer copies absorb what a rich farm earns later
    'build:gold_cat': 26, 'build:scarecrow': 29, 'build:gold_fountain': 33, 'build:clocktower': 37, 'build:gold_windmill': 42, 'build:monument': 47,
  },
};
// What each level unlocks (shown in the Skills tab). Crop, fish and recipe gates read their own `lvl`.
export const PERKS = Object.fromEntries(Object.entries({farming: [5, 8], fishing: [4, 8], cooking: [5, 9], foraging: [5, 10], crafting: [5, 9], mining: [4, 9], brewing: [5, 9], beekeeping: [4, 8], catching: [4, 8], building: [], petcare: []}).map(([skill, lvs]) => [skill, lvs.map((l, i) => [l, t(`data.perk.${skill}.${i + 1}`)])]));
export const perkOn = (skill, lv, i) => lv >= PERKS[skill][i][0];

// Crops. grow = seconds of watered time to ripen (a quarter longer since v1.3: a plot gives 2 crops); a watering
// lasts wetFor * grow seconds (so ~2 waterings). lvl = Farming level needed before you can unlock it, unlock = coins to unlock, seed = coins to plant a plot.
// sell, food and xp (Farming XP) are per crop picked; a plot gives PLOT_YIELD of them each harvest.
const CROP_LABELS = {   // the first 8 keep their numbers; these labels change no behaviour (Redcap was labelled 'fast' but never grew faster, so it is classic now)
  turnip: {group: 'shop', family: 'cap', trait: 'classic', arg: null}, fern: {group: 'shop', family: 'fern', trait: 'classic', arg: null},
  sunbell: {group: 'shop', family: 'bell', trait: 'classic', arg: null}, plum: {group: 'shop', family: 'cap', trait: 'classic', arg: null},
  coral: {group: 'shop', family: 'root', trait: 'classic', arg: null}, glowbud: {group: 'shop', family: 'bud', trait: 'classic', arg: null},
  moonmelon: {group: 'rare', family: 'gourd', trait: 'classic', arg: null}, skyplum: {group: 'rare', family: 'vine', trait: 'classic', arg: null},
};
// The first four crops grow about 30% faster than the old 22/30/38/50 s (Binaya, 2026-12-01: "Make super early plants grow faster").
// Their sell price went down with the time, so coins per second stay at or just under the old values: a higher
// net here would make the 1.06x guarantee below raise the price of every later crop (a balance run showed 20 crops and the whole economy inflate).
export const CROPS = [
  {id: 'turnip',   seed: 0, sell: 3, grow: 14, food: 1, unlock: 0,    lvl: 1,  xp: 3,  art: ['crops8', 8, 3, 0]},
  {id: 'fern',     seed: 4, sell: 6, grow: 21, food: 1, unlock: 20,   lvl: 1,  xp: 3,  art: ['crops8', 8, 3, 1]},
  {id: 'sunbell',  seed: 6, sell: 10, grow: 27, food: 1, unlock: 40,  lvl: 2,  xp: 4,  art: ['crops8', 8, 3, 2]},
  {id: 'plum',     seed: 12, sell: 20, grow: 35, food: 2, unlock: 500,  lvl: 4,  xp: 10, art: ['crops8', 8, 3, 3]},
  {id: 'coral',    seed: 24, sell: 38, grow: 70, food: 3, unlock: 2500,  lvl: 7,  xp: 16, art: ['crops8', 8, 3, 4]},
  {id: 'glowbud',  seed: 50, sell: 80, grow: 100, food: 4, unlock: 8000, lvl: 10, xp: 19, art: ['crops8', 8, 3, 5]},
  // rare: their seeds can't be bought, only found on expeditions (`rare`), then they plant like the others
  {id: 'moonmelon', seed: 60, sell: 120, grow: 110, food: 5, unlock: 0, lvl: 1, xp: 14, rare: true, art: ['crops8', 8, 3, 6]},
  {id: 'skyplum',   seed: 90, sell: 170, grow: 140, food: 6, unlock: 0, lvl: 1, xp: 20, rare: true, art: ['crops8', 8, 3, 7]},
].map(c => ({...c, ...CROP_LABELS[c.id], name: t(`data.crop.${c.id}.name`), desc: t(`data.crop.${c.id}.desc`)}));
// ---- the 42 plants of the beta roster (plan: claude_PLANTS_PLAN.md), all numbers from ONE generator ----
// group: shop | woods | flowers | rare. family = the art shape. trait: classic, fast, big, regrows, night, thirsty, dry, bee, pet, key, lucky.
// Each trait changes how you use the plant (audit: claude_TRAIT_AUDIT.md): fast = XP streak, big = 3 crops a pick, regrows = leave it for 3 picks,
// night = plant at dusk, thirsty = by a sprinkler, dry = far from water, bee = near a hive, pet = a pet picks it to eat, key = a recipe, lucky = grade luck.
// arg: the mutation id for lucky, the recipe id for key. land: land crops grow only on tilled soil of that land (and show once you own some).
// Net coins per second of one plot (PLOT_YIELD crops sold minus the seed, over the grow time) follows one curve of the level L:
// 0.45 at lvl 1 (Redcap) to 1.1 at lvl 10 (Glowbud), then x1.09 per level. Grow time 30 s at lvl 1, 100 s at lvl 10, 240 s at lvl 44.
// The seed costs 30% of a harvest's gross. Then the trait multiplies: gm = grow time, cm = coins per second (cm is kept on the row as `tm`).
// No trait cuts coins (Binaya, 2026-11-28: "no incentive to get the later crops"); big and thirsty pay 10% more, Regrows is set so its
// whole planting (3 picks) nets about 1.1x. A later non-rare crop always nets at least 1.06x the best of every lower level (see the pass below).
// Rare crops use `tier` as their L. Unlock coins grow x1.5 per level up to lvl 10 (8000 there), x1.22 after.
export const netPerSec = L => L <= 10 ? 0.45 * (1.1 / 0.45) ** ((L - 1) / 9) : 1.1 * 1.09 ** (L - 10);
// Farming XP per second of one plot: 0.2727 at lvl 1 (Redcap) to 0.38 at lvl 10 (Glowbud), then +2% per level. Fast crops add a pick streak on top (STREAK).
export const xpPerSec = L => XP_SCALE * (L <= 10 ? 0.2727 * (0.38 / 0.2727) ** ((L - 1) / 9) : 0.38 * 1.02 ** (L - 10));
const XP_SCALE = 0.75;   // pace.mjs: 1.0 made Farm level 44 come 27% sooner (0.92: 32%, the bot is noisy); 0.75 keeps levels 10-44 within 18% of before
export const baseGrow = L => Math.round(L <= 10 ? 30 + (L - 1) * 70 / 9 : 100 + (L - 10) * 140 / 34);
const TRAIT_NUMS = {fast: {gm: 0.5}, big: {gm: 2.5, cm: 1.1}, thirsty: {cm: 1.1, wetMul: 0.5}, regrows: {cm: 0.7 * 1.1 / 1.5}, pet: {foodMul: 2}};   // regrows cm: 3 picks + 2 regrow waits of 40% = 1.8 grow, seed 30%: net = 2.7 G / (1.8 grow) with G = cm gross
export const GH_CROP_MUL = 1.35;   // a glass-only crop pays 35% more than an outdoor crop of its level (it also needs the greenhouse and its upkeep of bays)
export const REGROW_HARVESTS = 3, REGROW_G = 0.6, NIGHT_GROW = 2, DAY_GROW = 0.6, BEE_PER = 0.1, BEE_MAX = 0.4, LUCKY_MUL = 3;
// Fast: picks of Fast crops within `gap` s of the last one add `per` x the picks before them to the XP, up to +`max`. Pet: a pet that picks it gets +PET_BITE Belly.
// Big: a pick gives BIG_N crops (sell is cut to match, so the coins of a pick are the same). Lucky: + LUCK.lucky luck when the plant is planted.
export const STREAK = {gap: 20, per: 0.25, max: 1}, PET_BITE = 20, BIG_N = 3;
export const pickN = c => c.n || PLOT_YIELD;   // crops one pick gives (before Giant)
const round2 = x => { const p = 10 ** (Math.max(2, Math.ceil(Math.log10(x + 1))) - 2); return Math.round(x / p) * p; };
// xp per crop picked from the XP rate: a plot gives PLOT_YIELD crops per pick; Regrows picks 3 times in 1.8 grow times. Halves only.
const xpFor = (L, grow, trait, n = PLOT_YIELD) => Math.max(0.5, Math.round(xpPerSec(L) * grow * (trait === 'regrows' ? 1.8 / 3 : 1) / n * 2) / 2);
function cropRow({id, group, family, trait, arg = null, lvl = 1, tier, need = null, row, gh = false}) {
  const L = tier ?? lvl, T = TRAIT_NUMS[trait] || {}, cm = T.cm ?? 1, rare = group === 'rare', n = trait === 'big' ? BIG_N : PLOT_YIELD;
  const grow = Math.max(trait === 'fast' ? 15 : 1, Math.round(baseGrow(L) * (T.gm ?? 1)));
  const gross = netPerSec(L) * cm * grow / 0.7 * (gh ? GH_CROP_MUL : 1);
  const food = Math.round(L <= 10 ? 1 + 3 * (L - 1) / 9 : 4 + (L - 10) * 0.15) * (T.foodMul ?? 1);
  const c = {id, name: t(`data.crop.${id}.name`), group, family, trait, arg, seed: Math.round(gross * 0.3), sell: Math.max(1, Math.round(gross / n)), grow, food,
    unlock: rare ? 0 : round2(8000 * (L <= 10 ? 1.5 : 1.22) ** (L - 10)), lvl: rare ? 1 : lvl, xp: xpFor(L, grow, trait, n),
    tm: cm, desc: t(`data.crop.${id}.desc`), art: ['crops8', 8, 3, row]};
  if (n !== PLOT_YIELD) c.n = n;
  if (rare) c.rare = true; if (rare) c.tier = L; if (need) c.need = need; if (gh) c.gh = true;
  if (T.wetMul) c.wetMul = T.wetMul; if (trait === 'dry') c.dry = true; if (trait === 'regrows') c.regrow = REGROW_HARVESTS;
  if (trait === 'night') c.night = true; if (trait === 'bee') c.bee = true;
  return c;
}
const ROSTER = [
  {id: 'dewpea', group: 'shop', family: 'vine', trait: 'fast', lvl: 3},
  {id: 'clover', group: 'shop', family: 'bell', trait: 'bee', lvl: 5},
  {id: 'puffcorn', group: 'shop', family: 'stalk', trait: 'regrows', lvl: 6},
  {id: 'mossbean', group: 'shop', family: 'vine', trait: 'pet', lvl: 8},
  {id: 'inkcap', group: 'shop', family: 'cap', trait: 'night', lvl: 9},
  {id: 'pebblepot', group: 'shop', family: 'root', trait: 'dry', lvl: 11},
  {id: 'fizzberry', group: 'shop', family: 'vine', trait: 'thirsty', lvl: 12},
  {id: 'lanternfig', group: 'shop', family: 'bud', trait: 'lucky', arg: 'golden', lvl: 13},
  {id: 'butterleek', group: 'shop', family: 'stalk', trait: 'key', arg: 'leeksoup', lvl: 15},
  {id: 'snowcap', group: 'shop', family: 'cap', trait: 'big', lvl: 16},
  {id: 'spiralgourd', group: 'shop', family: 'gourd', trait: 'regrows', lvl: 17},
  {id: 'bramblerose', group: 'shop', family: 'bell', trait: 'bee', lvl: 19},
  {id: 'thistlecorn', group: 'shop', family: 'stalk', trait: 'fast', lvl: 20},
  {id: 'starbean', group: 'shop', family: 'vine', trait: 'night', lvl: 21},
  {id: 'emberroot', group: 'shop', family: 'root', trait: 'key', arg: 'embertonic', lvl: 23},
  {id: 'velvetcap', group: 'shop', family: 'cap', trait: 'pet', lvl: 24},
  {id: 'rainlily', group: 'shop', family: 'bell', trait: 'thirsty', lvl: 25},
  {id: 'sandmelon', group: 'shop', family: 'gourd', trait: 'dry', lvl: 27},
  {id: 'luckleaf', group: 'shop', family: 'fern', trait: 'lucky', arg: 'twin', lvl: 28},
  {id: 'moonradish', group: 'shop', family: 'root', trait: 'night', lvl: 30},
  {id: 'crystalfern', group: 'shop', family: 'fern', trait: 'big', lvl: 31},
  {id: 'candystalk', group: 'shop', family: 'stalk', trait: 'key', arg: 'sugardrops', lvl: 33},
  {id: 'firebell', group: 'shop', family: 'bell', trait: 'fast', lvl: 34},
  {id: 'cloudpuff', group: 'shop', family: 'bud', trait: 'regrows', lvl: 36},
  {id: 'goldgourd', group: 'shop', family: 'gourd', trait: 'lucky', arg: 'golden', lvl: 38},
  {id: 'thunderbloom', group: 'shop', family: 'bud', trait: 'thirsty', lvl: 40},
  {id: 'frostberry', group: 'shop', family: 'vine', trait: 'pet', lvl: 42},
  {id: 'kingcap', group: 'shop', family: 'cap', trait: 'big', lvl: 44},
  {id: 'shadeshroom', group: 'woods', family: 'cap', trait: 'night', lvl: 10, need: 'shade'},
  {id: 'mossmelon', group: 'woods', family: 'gourd', trait: 'thirsty', lvl: 14, need: 'shade'},
  {id: 'owlfern', group: 'woods', family: 'fern', trait: 'regrows', lvl: 18, need: 'shade'},
  {id: 'truffleroot', group: 'woods', family: 'root', trait: 'big', lvl: 22, need: 'shade'},
  {id: 'rainbowbell', group: 'flowers', family: 'bell', trait: 'bee', lvl: 26, need: 'bloom'},   // level 26 (was 24, the level of Velvetcap, which paid the same: no reason to plant it); no other crop sits at 26
  {id: 'petalpea', group: 'flowers', family: 'vine', trait: 'fast', lvl: 29, need: 'bloom'},
  {id: 'sunwheel', group: 'flowers', family: 'stalk', trait: 'big', lvl: 35, need: 'bloom'},
  {id: 'nectarbud', group: 'flowers', family: 'bud', trait: 'lucky', arg: 'sweet', lvl: 41, need: 'bloom'},
  {id: 'wyrmfruit', group: 'rare', family: 'gourd', trait: 'big', tier: 30},
  {id: 'phoenixbell', group: 'rare', family: 'bell', trait: 'lucky', arg: 'golden', tier: 34},
  {id: 'prismcorn', group: 'rare', family: 'stalk', trait: 'regrows', tier: 26},
  {id: 'auroracap', group: 'rare', family: 'cap', trait: 'night', tier: 22},
  {id: 'gemroot', group: 'rare', family: 'root', trait: 'dry', tier: 40},
  {id: 'wispbloom', group: 'rare', family: 'bud', trait: 'pet', tier: 46},
].map((r, i) => cropRow({...r, row: 8 + i}));
CROPS.push(...ROSTER);
// Glass-only crops (v34, `gh: true`): plantable only inside the greenhouse. They stay out of the level-curve guarantee below, so the outdoor crops keep their numbers.
const GLASS = [
  {id: 'glasslily', group: 'glass', family: 'bell', trait: 'classic', lvl: 12, gh: true},
  {id: 'emberpepper', group: 'glass', family: 'bell', trait: 'lucky', arg: 'golden', lvl: 16, gh: true},
  {id: 'moonorchid', group: 'glass', family: 'bud', trait: 'night', lvl: 22, gh: true},
].map((r, i) => cropRow({...r, row: 50 + i}));
// Classic crops (the first 6; Redcap, Curlfern, Moonmelon and Skyplum stay as they were): Sunbell, Plumcap and Coralroot are retuned to the curve
// (sell only); every classic but Redcap takes its XP from the rate.
for (const [id, sell] of [['sunbell', 10], ['plum', 17], ['coral', 41]]) CROPS.find(c => c.id === id).sell = sell;   // sunbell 12 and plum 21 before they grew faster
for (const id of ['fern', 'sunbell', 'plum', 'coral', 'glowbud']) { const c = CROPS.find(x => x.id === id); c.xp = xpFor(c.lvl, c.grow, null); }
// The first four keep their XP per pick from before they grew faster, so early levels come sooner (a balance run with XP per second kept flat
// was slower: more picks and waterings per minute left the workers less time for the rest). XP does not feed the coin guarantee below.
for (const [id, xp] of [['fern', 3], ['sunbell', 4], ['plum', 5.5]]) CROPS.find(c => c.id === id).xp = xp;
// Guarantee: each non-rare crop nets at least 1.06x the best net of every lower level; if not, raise its gross (seed and sell together;
// a classic keeps its seed and only its sell rises) until it does. Same-level crops may tie.
export const cropNet = c => c.regrow ? (c.sell * pickN(c) * c.regrow - c.seed) / (c.grow * (1 + 0.4 * (c.regrow - 1))) : (c.sell * pickN(c) - c.seed) / c.grow;
{
  const list = CROPS.filter(c => !c.rare && !c.gh).sort((a, b) => a.lvl - b.lvl); let best = 0, levelBest = 0, lastL = 0;
  for (const c of list) {
    if (c.lvl !== lastL) { best = Math.max(best, levelBest); levelBest = 0; lastL = c.lvl; }
    if (best) {
      const gross0 = c.sell * pickN(c); let k = 1;
      while (cropNet(c) < 1.06 * best) { if (c.tm === undefined) c.sell++; else { k += 0.01; c.sell = Math.max(1, Math.round(gross0 * k / pickN(c))); c.seed = Math.round(gross0 * k * 0.3); } }
    }
    levelBest = Math.max(levelBest, cropNet(c));
  }
}
CROPS.push(...GLASS);
// Rare seeds (Binaya, 2026-11-30: fix the coin economy): a rare seed is a good find, never a skip. It pays at most about 2x the best normal seed the player can
// plant (c.after = the lowest chain crop that nets at least half of it). It can be planted only once the player owns that crop, so the harvest goals and the
// seed chain gate it like every normal crop; c.lvl = the Farming level of that crop (shown on the card). Before this a tier 46 rare seed paid 4.7x a normal
// seed at the level it was found (Farming 28), needed no goals, and made the income per hour 10x for the rest of the game.
for (const c of CROPS) if (c.rare) { const g = CROPS.filter(o => !o.rare && !o.gh).sort((a, b) => a.lvl - b.lvl).find(o => cropNet(o) >= cropNet(c) / 2); if (g) { c.after = g.id; c.lvl = g.lvl; } }
// Harvest goals (Binaya, 2026-11-28: "mid game plants require you to have farmed a number of other plants, like Rusty's
// Retirement"): a shop or land plant of Farming level 12 or more also needs lifetime harvests (the Almanac's PICKED count)
// of earlier plants, one plant below level 30 and two from level 30. Early plants, the classic 8 and rare seeds have none.
// c.goal = [[plantId, count], ...]. Never a rare or land plant as a requirement. Changing a row only moves a gate.
export const goalCount = L => {   // x3 since 2026-11-30 (Binaya: "waaaaaay to low"), x1.5 again the same day ("unlocking stuff just happens so quickly")
  const P = [[12, 90], [20, 270], [30, 680], [44, 1350]], i = Math.max(1, P.findIndex(p => p[0] >= L)), [a, b] = [P[i - 1], P[i] || P[P.length - 1]];
  const n = a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (L - a[0]) / (b[0] - a[0])));
  return n < 100 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10;
};
export const GOAL_PLANTS = {
  fizzberry: ['dewpea'], lanternfig: ['glowbud'], mossmelon: ['mossbean'], butterleek: ['puffcorn'], snowcap: ['inkcap'],
  spiralgourd: ['puffcorn'], owlfern: ['fern'], bramblerose: ['clover'], thistlecorn: ['butterleek'], starbean: ['fizzberry'],
  truffleroot: ['coral'], emberroot: ['pebblepot'], velvetcap: ['snowcap'], rainbowbell: ['bramblerose'], rainlily: ['clover'],
  sandmelon: ['spiralgourd'], luckleaf: ['fern'], petalpea: ['starbean'],
  moonradish: ['emberroot', 'pebblepot'], crystalfern: ['luckleaf', 'fern'], candystalk: ['thistlecorn', 'butterleek'],
  firebell: ['rainlily', 'bramblerose'], sunwheel: ['thistlecorn', 'puffcorn'], cloudpuff: ['lanternfig', 'glowbud'],
  goldgourd: ['sandmelon', 'spiralgourd'], thunderbloom: ['cloudpuff', 'lanternfig'], nectarbud: ['cloudpuff', 'glowbud'],
  frostberry: ['starbean', 'fizzberry'], kingcap: ['velvetcap', 'snowcap'],
};
for (const c of CROPS) if (GOAL_PLANTS[c.id]) c.goal = GOAL_PLANTS[c.id].map(id => [id, goalCount(c.lvl)]);
// Plant types open by level, single plants do not (Binaya, 2026-12-01: "get rid of the level unlocks for plants ... keep level locks for
// different types of plants like trees, orchard stuff. And other types of plants."): a shop seed has no Farming level lock (the seed chain's
// picks and its harvest goals open it); the woods, flower and glass plants open as a type at the Farming level of the first plant of that type,
// then follow the chain like the rest. Orchard plants keep the Beehive and their Beekeeping level; bushes and trees keep their Foraging level.
// c.lvl stays the plant's tier (its price, XP, goals and drawer order).
export const CROP_TYPE_LV = {};
for (const c of CROPS) if (!c.orchard && !c.rare && c.group !== 'shop') CROP_TYPE_LV[c.group] = Math.min(CROP_TYPE_LV[c.group] ?? 1e9, c.lvl);
if (CROP_TYPE_LV.glass && UNLOCKS['build:greenhouse'][0] === 'farming') CROP_TYPE_LV.glass = Math.max(CROP_TYPE_LV.glass, UNLOCKS['build:greenhouse'][1]);   // glass plants open with the Greenhouse they grow in
export const cropTypeLv = c => (!c.orchard && !c.rare && CROP_TYPE_LV[c.group]) || 0;
// ---- the orchard (Binaya, 2026-11-28; plan: claude_BEES_PLAN.md): 8 fruit bushes and trees that feed the beehives ----
// They are planted on a tilled plot like crops (unlock + sapling cost), never need water and are never removed by a harvest.
// A plant grows `grow` s to mature (blossoms: it feeds hives), then ripens fruit every `fruitEvery` s; a pick gives PLOT_YIELD fruit
// and starts the timer again. One formula of the tier t = 1..8 makes every number. Item ids: the fruit item has the plant's id;
// the honey ids are in `honey` (tier 1 is the plain `honey` that the recipes use). Art: orchard16.png (plants), orchard8.png (icons).
// bk = Beekeeping level needed (after Farm level `lvl`, the level of 'build:hive'). nectar = what a mature plant gives a hive.
const ORCHARD_BK = [1, 3, 5, 7, 10, 13, 16, 20];
export const ORCHARD = [
  ['dewberry', 'honey'],
  ['russetapple', 'blossomhoney'],
  ['sunpeach', 'peachhoney'],
  ['pearlgrape', 'grapehoney'],
  ['cherrybell', 'cherryhoney'],
  ['honeylemon', 'citrushoney'],
  ['starplum', 'starhoney'],
  ['moonpear', 'moonhoney'],
].map(([id, honey], i) => {
  const tier = i + 1, sell = Math.round(8 * 1.3 ** tier);
  return {id, name: t(`data.orchard.${id}.name`), fruit: t(`data.orchard.${id}.fruit`), honey, honeyName: t(`data.orchard.${id}.honey`), desc: t(`data.orchard.${id}.desc`), group: 'orchard', family: 'orchard', trait: 'orchard', arg: null, orchard: true, dry: true, tm: 1, ord: tier,
    lvl: 22, bk: ORCHARD_BK[i], grow: 180 + 60 * tier, fruitEvery: 80 + 15 * tier, sell, food: 2 + tier, xp: 8 + 4 * tier,
    seed: sell * PLOT_YIELD * 2, unlock: round2(2000 * 1.9 ** i), nectar: 1 + 0.25 * (tier - 1), honeyValue: Math.round(12 * 1.35 ** (tier - 1)), art: ['orchard8', 8, 0, i]};
});// Sky fish. lvl = Fishing level needed, w = how common, value = coins when caught, xp = Fishing XP.
export const FISH = [
  {id: 'minnow',  lvl: 1,  w: 10, value: 6,  xp: 6,  food: 1, art: ['fish8', 8, 0, 0]},
  {id: 'puffer',  lvl: 3,  w: 7,  value: 12, xp: 10, food: 2, art: ['fish8', 8, 1, 0]},
  {id: 'eel',     lvl: 6,  w: 5,  value: 25, xp: 18, food: 3, art: ['fish8', 8, 2, 0]},
  {id: 'sunray',  lvl: 10, w: 3,  value: 45, xp: 30, food: 4, art: ['fish8', 8, 3, 0]},
  {id: 'koi',     lvl: 14, w: 1,  value: 90, xp: 55, food: 6, art: ['fish8', 8, 4, 0]},
];
fillList(FISH, 'data.fish', ['name', 'desc']);
export const FISHING = {cast: 7, castVar: 2, treasure: 0.06, treasureCoins: lv => 20 + lv * 6};
// ---------- Plant Mastery (Part 7a, FL12 `sys:mastery`) ----------
// Every plant (the 50 crops and the 8 orchard plants = 58) earns 3 stars from its harvest count (the Almanac's PICKED count). A star needs
// PLOT_YIELD x W[i] / cycle crops, where cycle = the plant's grow time (an orchard plant: its fruit time), clamped to lo..hi and rounded:
// a slow plant needs fewer picks, a fast one more. Star 1: +10% Farming XP from that plant. Star 2: +10% coins. Star 3: a Farming XP lump of `lump` x the plant's XP per crop. The star total pays the MASTERY_MARKS (all are one-time rewards).
export const MASTERY = {xp: 0.10, coin: 0.10, lump: 20, W: [900, 2700, 7200], lo: [10, 30, 80], hi: [150, 450, 1200], seeds: 0.9, pets: 1.1, orderSlots: 1};
const niceCount = n => n < 100 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10;
export const masteryNeeds = c => [0, 1, 2].map(i => niceCount(Math.min(MASTERY.hi[i], Math.max(MASTERY.lo[i], PLOT_YIELD * MASTERY.W[i] / (c.orchard ? c.fruitEvery : c.grow)))));
// star totals that pay out; perk = what stays on once reached (read by sim.js masteryPerk)
export const MASTERY_MARKS = [
  {n: 10,  reward: {coins: 2000}},
  {n: 25,  reward: {coins: 6000},   perk: 'seeds'},
  {n: 50,  reward: {coins: 20000},  perk: 'orders'},
  {n: 100, reward: {coins: 80000},  perk: 'pets'},
  {n: 150, reward: {coins: 250000}},
  {n: 174, reward: {coins: 1000000}, perk: 'title'},
];
for (const m of MASTERY_MARKS) m.text = t(`data.mastery.mark.${m.n}`);
export const MASTERY_TITLE = t('data.mastery.title');
export const STAR_ART = {empty: TR(6, 0), full: TR(7, 0), gold: TR(6, 1), seal: TR(7, 1)};

// ---------- Workshops (Part 7b): 24 trade goods ----------
// Four workshops turn crops (and goods) in bulk into goods. ONE formula makes every number: a good's value = ceil(its inputs' summed values x
// WS_MULT[workshop]) (so a good sells for more than its inputs sold raw, and later workshops earn more per second on average); its time = 20 + 5 x sqrt(input value) seconds; its Crafting XP = 1.5 x sqrt(value). wl = the workshop level that opens it.
// Art: trade8.png, row = workshop, column = position in the list.
export const WORKSHOP_ORDER = ['mill', 'jamhouse', 'press', 'loom'];
// (the preserve house multiplier is lowest because every jam also eats a cane sugar, which is already a dear good; tuned so the average profit per second
// of a workshop's goods rises mill < jamhouse < press < loom)
export const WS_MULT = {mill: 1.5, jamhouse: 1.4, press: 1.9, loom: 2.8};
// Workshop levels 1-5: goods made to reach each level (WS_MADE[n - 1]), then an upgrade (coins, planks, bricks). A level adds a queue slot and cuts the time 10%.
export const WS_MADE = [0, 20, 60, 150, 320];
export const WS_MAX = 5;
export const wsSlots = lv => lv + 1;
export const wsSpeed = lv => 1 / (1 - 0.1 * (lv - 1));   // time x 0.9, 0.8, 0.7, 0.6: work 1.11x ... 1.67x as fast
export const wsUpgrade = (kind, lv) => {   // the price of the upgrade from level lv to lv + 1
  const base = {mill: 3000, jamhouse: 6000, press: 12000, loom: 24000}[kind];
  return {coins: Math.round(base * 1.7 ** (lv - 1)), items: {plank: 4 + 4 * lv, brick: 2 + 3 * lv}};
};
const WS_XP = 2;   // a workshop good gives Crafting XP = WS_XP x the square root of its value (was 1.5: Crafting 45 to 50 took longer than a day)
const TRADE_DEF = [
  ['mill', 'cornmeal', [['puffcorn', 3]], 1],
  ['mill', 'thistleflour', [['thistlecorn', 3]], 1],
  ['mill', 'potatostarch', [['pebblepot', 3]], 2],
  ['mill', 'canesugar', [['mossbean', 4]], 2],
  ['mill', 'sunseedmeal', [['sunwheel', 3]], 3],
  ['mill', 'goldmeal', [['goldgourd', 1], ['puffcorn', 2]], 4],
  ['jamhouse', 'dewberryjam', [['dewberry', 3], ['canesugar', 1]], 1],
  ['jamhouse', 'applebutter', [['russetapple', 3], ['canesugar', 1]], 1],
  ['jamhouse', 'peachpreserve', [['sunpeach', 3], ['canesugar', 1]], 2],
  ['jamhouse', 'fizzjam', [['fizzberry', 3], ['canesugar', 1]], 3],
  ['jamhouse', 'frostjelly', [['frostberry', 3], ['canesugar', 1]], 4],
  ['jamhouse', 'plumconserve', [['starplum', 3], ['canesugar', 1]], 5],
  ['press', 'grapejuice', [['pearlgrape', 3]], 1],
  ['press', 'cherrycordial', [['cherrybell', 2], ['canesugar', 1]], 1],
  ['press', 'lemonade', [['honeylemon', 2], ['canesugar', 1]], 2],
  ['press', 'sunseedoil', [['sunwheel', 3]], 3],
  ['press', 'meloncooler', [['sandmelon', 1], ['mossmelon', 1]], 4],
  ['press', 'mooncider', [['moonpear', 2], ['russetapple', 2]], 5],
  ['loom', 'cottonthread', [['cloudpuff', 3]], 1],
  ['loom', 'fernfiber', [['fern', 3]], 1],
  ['loom', 'rosedye', [['bramblerose', 3]], 2],
  ['loom', 'inkdye', [['inkcap', 3]], 1],   // level 1: the first loom goods must be makeable from crops a player has (fern and cloudpuff alone left the loom idle, and it never reached level 2)
  ['loom', 'basket', [['fernfiber', 2], ['wood', 2]], 4],
  ['loom', 'quilt', [['cottonthread', 1], ['rosedye', 1], ['inkdye', 1]], 5],
];
// {id, name, ws, wl, needs: [[id, n]], raw (the inputs' value), value, time, xp, desc, art}
export const TRADE = (() => {
  const price = Object.fromEntries([...CROPS, ...ORCHARD].map(c => [c.id, c.sell])); price.wood = 3;
  const col = {}, out = [];
  for (const [ws, id, needs, wl] of TRADE_DEF) {
    const raw = needs.reduce((n, [i, k]) => n + price[i] * k, 0), value = Math.ceil(raw * WS_MULT[ws]);
    price[id] = value; col[ws] = (col[ws] ?? -1) + 1;
    out.push({id, name: t(`data.trade.${id}.name`), ws, wl, needs, raw, value, time: Math.round(20 + 5 * Math.sqrt(raw)), xp: Math.max(4, Math.round(WS_XP * Math.sqrt(value))), desc: t(`data.trade.${id}.desc`), art: TR(col[ws], WORKSHOP_ORDER.indexOf(ws))});
  }
  return out;
})();
export const TRADE_BY_ID = Object.fromEntries(TRADE.map(g => [g.id, g]));
// ---------- Market wagon (Part 7c) ----------
// 3 contracts of 2-3 lines (trade goods you can make, and a crop), each open `time` s of game time. It pays `pay` x the lines' full value in coins,
// Farming XP of `xp` x the XP the current Farm level takes (x lines / 2.5), and from Farm level `sys:prizes` sometimes a prize (`prize` chance; before that only an upgrade part). Golden contracts
// (Farm level `sys:gold`, 1 in 5) pay x1.5 more and always carry a prize. A new contract appears `gap` s after one ends.
export const WAGON = {slots: 3, time: [1800, 3600], gap: 120, pay: 1.5, xp: 0.1, prize: 0.3, goldChance: 0.2, goldMul: 1.5, target: fl => 120 + 14 * fl};
// prizes: a rare seed (a rare crop you do not have), a free decor building, or an upgrade part (planks and bricks for the workshops)
export const WAGON_DECOR = ['fpot', 'gnome', 'birdbath', 'sundial', 'topiary', 'arch'];
export const WAGON_PARTS = [{plank: 8, brick: 6}, {plank: 12, brick: 10}, {plank: 20, brick: 16}];

// Station recipes. Every station (feed pot, workbench, cauldron) works the same way: haulers reserve the whole recipe
// from storage, carry it in, the station works for `time` s and gives `out`:
//   {food: n}  pet food = 1.5 x the ingredients' food values (rounded down) + n (feed pots); `mixed: m` = m more for 3 different crops
//   {items: {id: n}}  into storage      {tool: [tool, tier]}  a tool tier, made once (the bench then stops)
// needs: [{id, n}] a certain item, or [{kind, n}] any item of a kind. Ids are saved: never rename one.
export const RECIPES = {
  petfood: {station: 'cooking', lvl: 1, needs: [{kind: 'crop', n: 3}], time: 20, out: {food: 1}, mixed: 2, xp: 8},
  stew:    {station: 'cooking', lvl: 3, needs: [{kind: 'fish', n: 1}, {kind: 'crop', n: 2}], time: 25, out: {food: 3}, xp: 18},
  mash:    {station: 'cooking', lvl: 2, needs: [{id: 'berry', n: 2}, {kind: 'crop', n: 1}], time: 18, out: {food: 2}, xp: 10},
  glaze:   {station: 'cooking', lvl: 4, needs: [{id: 'honey', n: 1}, {kind: 'fish', n: 1}, {kind: 'crop', n: 1}], time: 25, out: {food: 5}, xp: 20},
  forest:  {station: 'cooking', lvl: 6, needs: [{kind: 'fungus', n: 1}, {kind: 'fish', n: 1}, {id: 'herb', n: 1}], time: 30, out: {food: 6}, xp: 26},
  planks:  {station: 'crafting', lvl: 1, needs: [{id: 'wood', n: 2}], time: 12, out: {items: {plank: 2}}, xp: 5},
  candle:  {station: 'crafting', lvl: 3, needs: [{id: 'wax', n: 2}], time: 15, out: {items: {candle: 1}}, xp: 10},
  fert:    {station: 'brewing', lvl: 1, needs: [{kind: 'crop', n: 1}, {id: 'herb', n: 1}], time: 20, out: {items: {fertilizer: 3}}, xp: 6},
  tonic:   {station: 'brewing', lvl: 4, needs: [{id: 'berry', n: 1}, {kind: 'fungus', n: 1}, {id: 'herb', n: 1}], time: 30, out: {items: {tonic: 1}}, xp: 14},
  // ---- Sky Route gear (design section 9). Held items are made at the workbench, brews at the cauldron, trail meals at the feed pot.
  // `ribbons` = a recipe the Ribbon Stall sells first (s.battle.recipes). Ids are saved: never rename one.
  iron_shell:   {station: 'crafting', lvl: 3, needs: [{id: 'iron', n: 2}, {id: 'plank', n: 2}], time: 30, out: {items: {iron_shell: 1}}, xp: 16},
  wind_chime:   {station: 'crafting', lvl: 3, needs: [{id: 'copper', n: 2}, {id: 'wood', n: 2}], time: 30, out: {items: {wind_chime: 1}}, xp: 16},
  clover_pin:   {station: 'crafting', lvl: 6, needs: [{id: 'herb', n: 2}, {id: 'gem', n: 1}], time: 40, out: {items: {clover_pin: 1}}, xp: 30, ribbons: 2},
  fossil_charm: {station: 'crafting', lvl: 7, needs: [{id: 'fossil', n: 1}, {id: 'wax', n: 1}], time: 45, out: {items: {fossil_charm: 1}}, xp: 34, ribbons: 3},
  brew_heal:    {station: 'brewing', lvl: 3, needs: [{id: 'honey', n: 1}, {id: 'herb', n: 1}], time: 25, out: {items: {brew_heal: 1}}, xp: 12},
  brew_pep:     {station: 'brewing', lvl: 4, needs: [{id: 'berry', n: 1}, {id: 'sunbell', n: 1}], time: 25, out: {items: {brew_pep: 1}}, xp: 12},
  brew_cure:    {station: 'brewing', lvl: 5, needs: [{id: 'wax', n: 1}, {id: 'herb', n: 1}], time: 25, out: {items: {brew_cure: 1}}, xp: 14},
  brew_flask:   {station: 'brewing', lvl: 6, needs: [{id: 'copper', n: 1}, {id: 'glowbud', n: 1}], time: 30, out: {items: {brew_flask: 1}}, xp: 18},
  brew_revive:  {station: 'brewing', lvl: 7, needs: [{id: 'glowcap', n: 1}, {id: 'skyplum', n: 1}], time: 35, out: {items: {brew_revive: 1}}, xp: 24},
  fish_pie:     {station: 'cooking', lvl: 4, needs: [{kind: 'fish', n: 1}, {kind: 'crop', n: 2}], time: 30, out: {items: {fish_pie: 1}}, xp: 18},
  plum_tart:    {station: 'cooking', lvl: 5, needs: [{id: 'plum', n: 2}, {id: 'honey', n: 1}], time: 30, out: {items: {plum_tart: 1}}, xp: 20},
  mushroom_soup: {station: 'cooking', lvl: 5, needs: [{kind: 'fungus', n: 2}, {id: 'herb', n: 1}], time: 30, out: {items: {mushroom_soup: 1}}, xp: 20},
  // key plants (trait 'key'): a recipe that needs the plant by name
  leeksoup:     {station: 'cooking', lvl: 6, needs: [{id: 'butterleek', n: 2}, {kind: 'fish', n: 1}], time: 30, out: {food: 6}, xp: 26},
  sugardrops:   {station: 'cooking', lvl: 8, needs: [{id: 'candystalk', n: 2}, {id: 'honey', n: 1}], time: 30, out: {food: 8}, xp: 32},
  embertonic:   {station: 'brewing', lvl: 7, needs: [{id: 'emberroot', n: 1}, {id: 'glowcap', n: 1}], time: 35, out: {items: {embertonic: 1}}, xp: 24},
};
// one charm per battle type: wax and an item that fits the type (design section 9.1)
const CHARM_ITEM = {leaf: {id: 'sapling', n: 1}, water: {kind: 'fish', n: 1}, fire: {id: 'copper', n: 2}, ground: {id: 'stone', n: 3}, stone: {id: 'iron', n: 1},
  sky: {id: 'skyplum', n: 1}, steel: {id: 'iron', n: 2}, bug: {id: 'honey', n: 1}, fairy: {id: 'gem', n: 1}, night: {id: 'glowcap', n: 1}};
for (const ty of TYPES) RECIPES['charm_' + ty] = {station: 'crafting', lvl: 4, needs: [{id: 'wax', n: 1}, CHARM_ITEM[ty]], time: 35,
  out: {items: {['charm_' + ty]: 1}}, xp: 22};
// Tools: everyone uses them, so a better tier helps the farmer and every pet. Tier 0 (wood) is what you start with.
// Made once at a workbench (recipe id `<tool><tier>`, e.g. axe1).
export const TOOLS = {
  hoe:  {col: 0},
  can:  {col: 1},
  axe:  {col: 2},
  pick: {col: 3},
  rod:  {col: 4},
};
fillText(TOOLS, 'data.tool', ['name', 'about']);
export const TOOL_ORDER = ['hoe', 'can', 'axe', 'pick', 'rod'];
export const TIERS = [0, 1, 2].map(i => t(`data.tier.${i}`));
export const toolArt = (tool, tier) => G(TOOLS[tool].col, 3 + tier);
const TIER_NEEDS = [null, [['plank', 3], ['copper', 4]], [['plank', 3], ['iron', 4], ['copper', 2]]];
const TIER_LVL = [0, 2, 6], TIER2_LVL = {hoe: 8, can: 11, axe: 14, pick: 17, rod: 20}, TIER_TIME = [0, 30, 45], TIER_XP = [0, 20, 45];
for (const tl of TOOL_ORDER) for (let k = 1; k < TIERS.length; k++) RECIPES[tl + k] = {
  station: 'crafting', lvl: k === 2 ? TIER2_LVL[tl] : TIER_LVL[k], needs: TIER_NEEDS[k].map(([id, n]) => ({id, n})),
  time: TIER_TIME[k], out: {tool: [tl, k]}, xp: TIER_XP[k], blurb: TOOLS[tl].about,
};
// Brick (Part 7b): the workshops' upgrades need bricks, so the bench bakes them from stone.
RECIPES.brick = {station: 'crafting', lvl: 3, needs: [{id: 'stone', n: 4}], time: 20, out: {items: {brick: 2}}, xp: 8};
// Workshop recipes (ws: true): the id is the good's id; `wl` = the workshop level that opens it. Queued, not set (see sim.js addQueue).
for (const g of TRADE) RECIPES[g.id] = {name: g.name, station: g.ws, ws: true, wl: g.wl, lvl: 1, needs: g.needs.map(([id, n]) => ({id, n})), time: g.time,
  out: {items: {[g.id]: 1}}, xp: g.xp, blurb: g.desc};
// the names and lines of the recipes written above (tool tiers and trade goods keep what they were given)
for (const id of Object.keys(RECIPES)) {
  if (has(`data.recipe.${id}.name`)) RECIPES[id].name = t(`data.recipe.${id}.name`);
  if (has(`data.recipe.${id}.blurb`)) RECIPES[id].blurb = t(`data.recipe.${id}.blurb`);
}
// Bench and cauldron recipes give 1.5x the XP they were written with (Binaya, 2026-11-30: "fix all of the largest balance issues"): the recipes stop at
// level 7, so Crafting and Brewing fell behind the other skills (10 to 15 took 3x the step before, brewing ended at 38). Tools are made once: no change.
for (const r of Object.values(RECIPES)) if (!r.ws && !r.out.tool && (r.station === 'crafting' || r.station === 'brewing')) r.xp = Math.round(r.xp * 1.5);
export const STATIONS = {cooking: 'pot', crafting: 'bench', brewing: 'cauldron', mill: 'mill', jamhouse: 'jamhouse', press: 'press', loom: 'loom'};   // which building runs which recipes
export const RECIPE_ORDER = Object.keys(RECIPES);
export const recipesFor = kind => RECIPE_ORDER.filter(id => STATIONS[RECIPES[id].station] === kind);
export const WET_FOR = 0.55;
// ---------- grades and mutations (Plant depth, v1.7) ----------
// A plant's grade (crop.q 0..3) is rolled when it is planted: P(Special) = .01 L, P(Rare) = .03 L, P(Uncommon) = .10 L, else Common,
// where L = luck = 1 + .03 x Farming level + fertilized plot + Greenhouse in range + .25 x the grade of the last harvest on that
// plot (kept only while a Seed Shed replants it). A grade that is not open yet counts as the best open one. coin / xp = what a
// harvest pays x. fl = the Farming level that opens it (Special needs a Greenhouse in range instead). col = gem and text colour.
export const GRADES = [
  {id: 'common',   col: '#d8d4c4', p: 0,    coin: 1,   xp: 1,    fl: 1},
  {id: 'uncommon', col: '#7bd66b', p: 0.10, coin: 1.5, xp: 1.25, fl: 5},
  {id: 'rare',     col: '#5aa8ff', p: 0.03, coin: 2.5, xp: 1.5,  fl: 15},
  {id: 'special',  col: '#ffc94a', p: 0.01, coin: 4,   xp: 2,    fl: 0},
];
fillList(GRADES, 'data.grade', ['name']);
// Farm-wide soil tiers (Build -> Tools, Farming Lv 13): level n -> n+1 costs base x mul^n coins; upgrades EVERY plot on the farm at once.
export const SOIL = {
  max: 20, base: 400, mul: 2.35, luck: 0.1, coin: 0.08,
  tiers: [
    {min: 0,  name: 'Tilled Soil'},
    {min: 1,  name: 'Dark Loam'},
    {min: 5,  name: 'Rich Compost'},
    {min: 10, name: 'Mineral Soil'},
    {min: 15, name: 'Golden Loam'},
    {min: 20, name: 'Starlight Soil'},
  ],
};
export const soilTier = lv => { let idx = 0; for (let i = 0; i < SOIL.tiers.length; i++) if (lv >= SOIL.tiers[i].min) idx = i; return {idx, ...SOIL.tiers[idx]}; };
export const LUCK = {perLevel: 0.03, fert: 0.5, lineage: 0.25, lucky: 0.5};   // lucky: a Lucky plant adds this to the luck of its own planting
// Mutations: a graded plant has as many slots as its grade (Uncommon 1, Rare 2, Special 3). At 25%, 50% and 75% growth each
// empty slot rolls once: `wet` chance if the plot is watered then, `dry` if not. Then it picks one by weight w (no repeats).
export const MUTATION = {checks: [0.25, 0.5, 0.75], wet: 0.35, dry: 0.15};
export const MUTATIONS = {
  giant:   {w: 4, art: G(6, 3)},
  golden:  {w: 2, art: G(7, 3)},
  quick:   {w: 4, art: G(6, 4)},
  hardy:   {w: 4, art: G(7, 4)},
  hearty:  {w: 3, art: G(6, 5)},
  glowing: {w: 3, art: G(7, 5)},
  sweet:   {w: 2, art: G(6, 6)},
  twin:    {w: 2, art: G(7, 6)},
};
fillText(MUTATIONS, 'data.mutation', ['name', 'text']);
export const MUTATION_ORDER = Object.keys(MUTATIONS);
export const QUICK_GROW = 1.3, HARDY_WET = 2, TWIN_G = 0.4, GIANT_N = 1, HEARTY_FOOD = 2, GOLDEN_MUL = 2, GLOW_XP = 2;
// crops8 columns: 0 sprout, 1 young, 2 grown, 3 ripe, 4 produce (icon)
// Tall plants (TALL_CROPS, art/lib/tall.py): young, grown and ripe come from crops8t.png, cells 8 px wide x 16 px tall (same row as in crops8).
export const TALL_CROPS = new Set(['puffcorn', 'thistlecorn', 'butterleek', 'candystalk', 'sunwheel', 'prismcorn', 'bramblerose', 'kingcap', 'inkcap', 'thunderbloom']);
// Orchard plants (ORCHARD): columns 0 sapling, 1 young, 2 mature (blossoms), 3 fruiting come from orchard16.png (16 x 24 px, one row per plant); col 4 is the fruit icon (orchard8.png).
export const cropStage = (c, col) => c.orchard ? (col >= 4 ? ['orchard8', 8, 0, c.art[3]] : ['orchard16', 16, Math.min(3, col), c.art[3]]) : [TALL_CROPS.has(c.id) && col >= 1 && col <= 3 ? 'crops8t' : 'crops8', 8, col, c.art[3]];
export const produceArt = c => cropStage(c, 4);
// What a plant's trait is called (the card chip; narrow, so a key plant only says INGREDIENT there) and the one line the info pane and the Guide show.
// `long` names the recipe; `any` = the Guide's general line for the trait (no crop-specific name).
export const TRAIT_WORD = Object.fromEntries(['orchard', 'classic', 'fast', 'big', 'regrows', 'night', 'thirsty', 'dry', 'bee', 'pet'].map(k => [k, t(`data.traitword.${k}`)]));
export const traitWord = (c, long) => c.trait === 'lucky' ? t('data.traitword.lucky', {mutation: MUTATIONS[c.arg].name.toUpperCase()}) : c.trait === 'key' ? (long ? t('data.traitword.keylong', {recipe: RECIPES[c.arg].name.toUpperCase()}) : t('data.traitword.key')) : TRAIT_WORD[c.trait];
export function traitText(c, any) {
  const pc = x => Math.round(x * 100) + '%';
  switch (c.trait) {
    case 'classic': return t('data.traittext.classic');
    case 'fast': return t('data.traittext.fast', {gap: STREAK.gap, per: pc(STREAK.per), max: pc(STREAK.max)});
    case 'big': return t('data.traittext.big', {n: pickN(c), base: PLOT_YIELD});
    case 'regrows': return t('data.traittext.regrows', {n: REGROW_HARVESTS});
    case 'night': return t('data.traittext.night', {night: NIGHT_GROW, day: DAY_GROW});
    case 'thirsty': return t('data.traittext.thirsty', {n: Math.ceil(1 / (WET_FOR * (c.wetMul ?? 1))), more: pc(c.tm - 1)});
    case 'dry': return t('data.traittext.dry');
    case 'bee': return t('data.traittext.bee', {reach: HIVE.reach, per: pc(BEE_PER), max: pc(BEE_MAX)});
    case 'pet': return t('data.traittext.pet');
    case 'key': return any ? t('data.traittext.key.any') : t('data.traittext.key', {recipe: RECIPES[c.arg].name});
    case 'lucky': return any ? t('data.traittext.lucky.any', {mul: LUCKY_MUL}) : t('data.traittext.lucky', {mutation: MUTATIONS[c.arg].name, mul: LUCKY_MUL});
    default: return '';
  }
}
// items8: row 0 eggs, row 1 hatching eggs (same order), row 2 icons
export const EGG_COL = {frog: 0, raccoon: 1, hedgehog: 2, snail: 3, mole: 4, beetle: 5, sparrow: 6, salamander: 7};
export const ICON = {coin: ['items8', 8, 0, 2], food: ['items8', 8, 1, 2], drop: ['items8', 8, 2, 2], seeds: ['items8', 8, 3, 2],
  sign: ['items8', 8, 4, 2], heart: ['items8', 8, 5, 2], star: ['items8', 8, 6, 2]};



// Pet kinds (pets8: adult row, baby = the row below). fav = favourite activity (+30% speed there, and its first job).
// cycles = trips before it must rest and eat. `role` is only read by the version-2 save migration.
export const PET_AFFINITY = 1.3;
export const WORKS = Object.fromEntries(['farming', 'foraging', 'fishing', 'mining', 'hauling', 'training'].map(k => [k, t(`data.work.${k}`)]));
// the farmer's own works (default order), and every work's label
export const FARMER_WORKS = ['farming', 'hauling', 'foraging', 'mining', 'fishing'];   // (catching is the player's own swing since v1.40)
export const WORK_LABELS = {...WORKS};
// each work's sub-tasks (job ids) in their default order, and their names in the work cards
export const WORK_SUBS = {farming: ['harvest', 'plant', 'water'], foraging: ['chop', 'honey', 'forage'], hauling: ['haul', 'collect'], mining: ['mine', 'quarry'], fishing: ['fish'], training: ['train']};
export const SUB_LABELS = Object.fromEntries(['harvest', 'plant', 'water', 'chop', 'honey', 'forage', 'haul', 'collect', 'mine', 'quarry', 'fish', 'train'].map(k => [k, t(`data.sub.${k}`)]));
export const PETS = {
  frog:     {role: 'water', fav: 'fishing',   cycles: 5, speed: 1.1, cap: 1, water: 4, art: ['pets8', 8, 0, 0],
             egg: {coins: 40, food: 10}},
  raccoon:  {role: 'harvest', fav: 'hauling', cycles: 6, speed: 1.2, cap: 1, water: 1, art: ['pets8', 8, 0, 2],
             egg: {coins: 70, food: 15}},
  hedgehog: {role: 'haul', fav: 'farming',    cycles: 4, speed: 1.0, cap: 1, water: 1, art: ['pets8', 8, 0, 4],
             egg: {coins: 110, food: 20}},
  snail:    {role: 'plant', fav: 'farming',   cycles: 4, speed: 0.7, cap: 1, water: 2, art: ['pets8', 8, 0, 6],
             egg: {coins: 300, food: 50}},
  // found: their eggs are only sold once one has been found on an expedition, or at the skill level in `found`
  mole:     {role: null, fav: 'mining',     cycles: 5, speed: 1.0, cap: 1, water: 2, art: ['pets8', 8, 0, 8],
             egg: {coins: 400, food: 60}, found: ['mining', 10]},
  beetle:   {role: null, fav: 'foraging',   cycles: 7, speed: 0.9, cap: 2, water: 3, art: ['pets8', 8, 0, 10],
             egg: {coins: 450, food: 70}, found: ['brewing', 6]},
};
fillText(PETS, 'data.pet', ['name', 'blurb']);
// The Sky and Fire egg pets (Sky Routes phase 4). They are in PETS only while PHASE4 is on (route-data.js). Their eggs are sold once the badge
// is owned (`badge`, read by sim.js eggLocked). Art: pets8 adult rows 12 and 14, the baby row below; egg colours: items8 cols 6 and 7.
const BADGE_PETS = {
  sparrow:    {role: null, fav: 'hauling', cycles: 5, speed: 1.25, cap: 1, water: 2, art: ['pets8', 8, 0, 12],
               egg: {coins: 600, food: 90}, badge: 'sprout'},
  salamander: {role: null, fav: 'mining',  cycles: 6, speed: 1.05, cap: 1, water: 3, art: ['pets8', 8, 0, 14],
               egg: {coins: 700, food: 100}, badge: 'kiln'},
};
fillText(BADGE_PETS, 'data.pet', ['name', 'blurb']);
onPhase4(on => { for (const k in BADGE_PETS) { if (on) PETS[k] = BADGE_PETS[k]; else delete PETS[k]; } });
// Pet levels: pets learn by working (1 XP a finished trip), on expeditions (`trip`) and faster at the Training yard
// (a 6 s session gives `yard` XP and counts as a trip, so they tire and eat as when working).
export const PET_LV = {max: 20, badgeCap: 5, xp: L => 5 + 3 * L, speed: 0.02, yard: 2, yardTime: 6, trip: 5,
  perks: [5, 10, 15, 20].map((l, i) => [l, t(`data.petlv.perk.${(i + 1)}`)])};
export const EGG_GROWTH = 1.6;      // each extra egg of the same kind costs this much more
export const HATCH_TIME = 12;
export const BABY_TRIPS = 8;        // trips before a baby grows up
export const BABY_SPEED = 0.6;
export const REST_TIME = 16;

export const TRAIN = {max: 5, coins: lv => Math.round(60 * Math.pow(1.7, lv)), food: lv => 10 + 6 * lv, speedStep: 0.25};

export const FARMER = {speed: 1.7, water: 4, carry: 1, art: ['farmer8', 8, 0, 0]};   // carry 1 at the start (Binaya, 2026-11-30)
// ---------- skill trees (Binaya, 2026-11-30: "expand the skill tree to the pets as well. Each pet type gets its own specific skill tree") ----------
// One tree for the farmer and one for every pet kind (it replaces pet training). A node = {id, x, y, size, fx, links}: x, y in art pixels from the
// middle of the tree screen (the start node is 0,0), size 'small' | 'notable' | 'key', fx what it adds, links the ids it touches (both ways).
// A node can be learned when it touches a learned node (grow out from the start, any branch). Each costs 1 point: a pet earns 1 point per pet
// level above 1, the farmer 1 per Farming level above 1. Saved as a.tree = the learned ids (['start', ...]); ids are content ids, never rename them.
// fx keys: carry (+items), speed (+fraction of walk speed), trips (+trips before rest), water (+can), fast (+fraction of work speed; work = one
// work, none = every work), yield (+items from a chopped tree or broken rock; work = 'foraging' | 'mining'), xp (+fraction of Farming XP, farmer).
// ---------- Unified PoE 2-style Farm Passive Skill Tree (103 nodes, 6 thematic sectors, outer highway, 12 notable wheels, 6 keystones) ----------
// Option A leveling: points come from total skill levels gained across all 11 skills on a stepped curve
// (1 pt / 2 levels for 1..20, 1 pt / 4 levels for 21..100, 1 pt / 8 levels for 101+) plus bonus Point Books from Battle Ring badges (+2 each) and Plant Mastery marks (+1 each).
export const TREE_SIZE = 640, TREE_NODE_R = {start: 13, key: 11, notable: 8, small: 5};
export const TREE_MAX_PTS = 90;
export const TREE_MASTERY_MARKS = [25, 50, 100, 150];
export function treePointsFromLevels(gained) {
  const g = Math.max(0, Math.floor(gained));
  if (g <= 20) return Math.floor(g / 2);
  if (g <= 100) return 10 + Math.floor((g - 20) / 4);
  return 30 + Math.floor((g - 100) / 8);
}
export function treeNextLevelGap(gained) {
  const g = Math.max(0, Math.floor(gained));
  if (g < 20) return 2 - (g % 2);
  if (g < 100) return 4 - ((g - 20) % 4);
  return 8 - ((g - 100) % 8);
}
// Bond ranks, petting, hand-feeding, pet wants, fetch toy and unlockable pixel hats
export const PET_FAV_SNACK = {frog: 'berry', raccoon: 'plum', hedgehog: 'turnip', snail: 'fern', mole: 'herb', beetle: 'mushroom', sparrow: 'sunbell', salamander: 'honey'};
export const BOND = {
  ranks: [0, 30, 80, 160, 280, 450],
  petCd: 12, zoomiesDur: 15, zoomiesSpeed: 0.35, petFun: 12, petBond: 10,
  treatBelly: 35, treatFun: 15, treatBond: 20, treatDur: 60, treatFast: 0.25,
  snackBelly: 25, snackFun: 12, snackBond: 18, snackDur: 45, snackFast: 0.20,
  toyCd: 10, toyFun: 18, toyXp: 2, toyBond: 10, toyReach: 7,
  wantMin: 45, wantMax: 85, wantDur: 75,
  rank2Fast: 0.05, rank4Xp: 0.10,
  hats: [
    {id: 'none', rank: 0},
    {id: 'ribbon', rank: 1},
    {id: 'straw', rank: 2},
    {id: 'scarf', rank: 3},
    {id: 'flower', rank: 4},
    {id: 'crown', rank: 5},
  ],
};
const wk = (work, fast) => ({work, fast}), yd = (work, n) => ({work, yield: n});
export const TREE_SECTORS = [
  {id: 'farming',  col: '#7ed957', angle: -Math.PI / 2,
    ringFx: {grow: 0.06},
    spoke: [{grow: 0.06}, {water: 2}, {coin: 0.05}],
    w0: {name: 'Deep Roots',     s: [{grow: 0.08}, {water: 2}, {grow: 0.08}], n: {grow: 0.18, water: 3}},
    w1: {name: 'Golden Harvest', s: [{coin: 0.06}, {luck: 0.1}, {coin: 0.06}], n: {coin: 0.15, luck: 0.25}},
    k:  {name: 'Bountiful Earth', s: [{grow: 0.08}, {luck: 0.12}], key: {key: 'luckypaw', luckypaw: 0.25, water: 2}},
    bridge: [{grow: 0.05}, {speed: 0.06}],
  },
  {id: 'pets',     col: '#ff99cc', angle: -Math.PI / 6,
    ringFx: {speed: 0.08},
    spoke: [{speed: 0.08}, {carry: 1}, {trips: 1}],
    w0: {name: 'Pack Leader',    s: [{carry: 1}, {trips: 1}, {speed: 0.08}], n: {carry: 2, trips: 1}},
    w1: {name: 'Best Friends',   s: [{bondxp: 0.15}, {petxp: 0.1}, {bondxp: 0.15}], n: {bondxp: 0.35, fast: 0.15}},
    k:  {name: 'Pack Unity',     s: [{petxp: 0.15}, {trips: 1}], key: {key: 'cheer', cheer: 0.2}},
    bridge: [{speed: 0.06}, {fast: 0.06}],
  },
  {id: 'wild',     col: '#f4a261', angle: Math.PI / 6,
    ringFx: {fast: 0.08},
    spoke: [wk('foraging', 0.15), wk('mining', 0.15), {fast: 0.08}],
    w0: {name: 'Timber Hand',    s: [wk('foraging', 0.15), wk('foraging', 0.15), {speed: 0.08}], n: {work: 'foraging', fast: 0.3, yield: 1}},
    w1: {name: 'Deep Vein',      s: [wk('mining', 0.15), wk('mining', 0.15), {carry: 1}], n: {work: 'mining', fast: 0.3, yield: 1}},
    k:  {name: 'Treasure Hunter', s: [{fast: 0.1}, {coin: 0.06}], key: {key: 'forager', forager: 0.2}},
    bridge: [{fast: 0.06}, {trips: 1}],
  },
  {id: 'water',    col: '#78c4ff', angle: Math.PI / 2,
    ringFx: {trips: 1},
    spoke: [wk('fishing', 0.15), {speed: 0.08}, {xp: 0.06}],
    w0: {name: 'Master Angler',  s: [wk('fishing', 0.15), wk('fishing', 0.2), {coin: 0.06}], n: {work: 'fishing', fast: 0.35, coin: 0.12}},
    w1: {name: 'Swift Net',      s: [{speed: 0.08}, {xp: 0.08}, {speed: 0.08}], n: {speed: 0.18, xp: 0.2}},
    k:  {name: 'Fleetfoot',      s: [{speed: 0.1}, {trips: 1}], key: {key: 'sprinter', speed: 0.35}},
    bridge: [{xp: 0.05}, {carry: 1}],
  },
  {id: 'craft',    col: '#ffbe55', angle: 5 * Math.PI / 6,
    ringFx: {carry: 1},
    spoke: [wk('hauling', 0.15), {station: 0.1}, {carry: 1}],
    w0: {name: 'Master Chef',    s: [{station: 0.1}, {station: 0.12}, wk('hauling', 0.15)], n: {station: 0.3, fast: 0.12}},
    w1: {name: 'Heavy Hauler',   s: [{carry: 1}, {trips: 1}, wk('hauling', 0.15)], n: {carry: 2, trips: 2}},
    k:  {name: 'Iron Back',      s: [{carry: 1}, {station: 0.12}], key: {key: 'mule', carry: 3, trips: 2, speed: -0.1}},
    bridge: [{station: 0.08}, {coin: 0.05}],
  },
  {id: 'economy',  col: '#ffd166', angle: -5 * Math.PI / 6,
    ringFx: {coin: 0.05},
    spoke: [{coin: 0.06}, {xp: 0.06}, {luck: 0.08}],
    w0: {name: 'Merchant Eye',   s: [{coin: 0.08}, {xp: 0.08}, {coin: 0.08}], n: {coin: 0.2, xp: 0.15}},
    w1: {name: 'Glasshouse Eye', s: [{luck: 0.1}, {grow: 0.08}, {luck: 0.1}], n: {luck: 0.3, grow: 0.15}},
    k:  {name: 'Gilded Touch',   s: [{coin: 0.08}, {xp: 0.08}], key: {key: 'gilded', coin: 0.3, fast: 0.2}},
    bridge: [{coin: 0.05}, {grow: 0.05}],
  },
];
function buildFarmTree() {
  const nodes = [{id: 'start', x: 0, y: 0, size: 'start', fx: {}, links: [], sec: null, name: null}], by = {start: nodes[0]};
  const curves = {};
  const cKey = (p, q) => p < q ? p + '|' + q : q + '|' + p;
  const add = (id, x, y, size, fx, sec, name) => {
    const n = {id, x, y, size, fx, links: [], sec, name: name || null};
    nodes.push(n); by[id] = n; return n;
  };
  const link = (p, q, bend = 0) => {
    if (!by[p].links.includes(q)) by[p].links.push(q);
    if (!by[q].links.includes(p)) by[q].links.push(p);
    if (bend) curves[cKey(p, q)] = bend;
  };
  const deg = Math.PI / 180;
  const polar = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];

  // Organic per-sector geometry: each sector has its own asymmetrical constellation silhouette while staying circular overall.
  // [ringR, ringDeg], spoke: [[r, dDeg], ...], w0/w1: [[r,dDeg] x4], k: [[r,dDeg] x3], bridge: [[r, dDegFrac], [r, dDegFrac]]
  const SHAPE = [
    // 0: Farming & Soil (top) — sweeping sickle crescent on left, compact bloom loop on right, gentle S-vine to keystone
    {ring: [37, -3], spoke: [[70, -7], [104, 3], [136, -2]],
      w0: [[124, -18], [156, -27], [164, -13], [198, -22]],
      w1: [[134, 14], [168, 22], [162, 8], [190, 14]],
      k:  [[172, 5], [205, -5], [236, -2]],
      br: [[148, 0.34], [130, 0.66]]},
    // 1: Pets & Bond (top-right) — high playful arc on upper side, snug paw-cluster below, curving upward to keystone
    {ring: [41, 4], spoke: [[74, 8], [106, -3], [140, 4]],
      w0: [[130, -15], [166, -24], [160, -9], [194, -15]],
      w1: [[126, 17], [154, 26], [168, 13], [196, 21]],
      k:  [[174, -4], [206, 6], [234, 4]],
      br: [[126, 0.32], [146, 0.68]]},
    // 2: Foraging & Mining (bottom-right) — jagged crystal shard above, deep broad vein below, angled spur to keystone
    {ring: [36, -5], spoke: [[68, -9], [102, -1], [134, 5]],
      w0: [[136, -13], [172, -21], [162, -7], [202, -14]],
      w1: [[122, 18], [152, 27], [166, 14], [192, 23]],
      k:  [[170, 9], [202, -3], [236, -5]],
      br: [[150, 0.35], [134, 0.65]]},
    // 3: Fishing & Catching (bottom) — flowing fishhook sweep on left, wide tidal fan on right, wave stem to keystone
    {ring: [40, 3], spoke: [[73, 7], [108, -4], [138, 2]],
      w0: [[126, -17], [158, -26], [166, -11], [196, -20]],
      w1: [[134, 16], [168, 25], [160, 10], [194, 17]],
      k:  [[172, -6], [204, 5], [235, 3]],
      br: [[128, 0.33], [148, 0.67]]},
    // 4: Cooking & Crafting (bottom-left) — broad cauldron bowl below, sturdy stepped wheel above, stout bend to keystone
    {ring: [35, -4], spoke: [[69, -6], [103, 5], [135, -3]],
      w0: [[132, -16], [168, -25], [162, -10], [198, -18]],
      w1: [[124, 16], [154, 24], [164, 11], [190, 19]],
      k:  [[170, 6], [203, -5], [233, -4]],
      br: [[146, 0.34], [128, 0.66]]},
    // 5: Economy & Land (top-left) — wide coin-ring arc below, tall crown-kite above, sweeping curve to keystone
    {ring: [42, 5], spoke: [[75, 6], [107, -5], [141, 3]],
      w0: [[128, -16], [160, -25], [166, -11], [194, -19]],
      w1: [[136, 15], [170, 23], [162, 9], [200, 16]],
      k:  [[174, -5], [206, 6], [236, 4]],
      br: [[130, 0.33], [150, 0.67]]},
  ];

  // 1. Organic inner ring (r0..r5) + curved radial spokes (s<i>_0..2)
  TREE_SECTORS.forEach((sec, i) => {
    const sh = SHAPE[i], a = sec.angle;
    const [rx, ry] = polar(sh.ring[0], a + sh.ring[1] * deg);
    add('r' + i, rx, ry, 'small', sec.ringFx, sec.id);
    link('start', 'r' + i, (i % 2 ? 0.14 : -0.14));
    let prev = 'r' + i;
    sec.spoke.forEach((fx, j) => {
      const [sr, sd] = sh.spoke[j];
      const [sx, sy] = polar(sr, a + sd * deg), id = `s${i}_${j}`;
      add(id, sx, sy, 'small', fx, sec.id);
      link(prev, id, (j % 2 === 0 ? 0.16 : -0.16) * (i % 2 ? 1 : -1));
      prev = id;
    });
  });
  for (let i = 0; i < 6; i++) link('r' + i, 'r' + ((i + 1) % 6), 0.24);

  // 2. Sweeping circular highway bridges connecting adjacent sector hubs (s<i>_2 <-> s<i+1>_2)
  TREE_SECTORS.forEach((sec, i) => {
    const nxt = (i + 1) % 6, sh = SHAPE[i], a0 = sec.angle, span = 60 * deg;
    const [r0, f0] = sh.br[0], [r1, f1] = sh.br[1];
    const [x0, y0] = polar(r0, a0 + span * f0), [x1, y1] = polar(r1, a0 + span * f1);
    const id0 = `h${i}_0`, id1 = `h${i}_1`;
    add(id0, x0, y0, 'small', sec.bridge[0], sec.id);
    add(id1, x1, y1, 'small', sec.bridge[1], TREE_SECTORS[nxt].id);
    link(`s${i}_2`, id0, 0.22); link(id0, id1, 0.26); link(id1, `s${nxt}_2`, 0.22);
  });

  // 3. 12 Asymmetric Notable curved wheels (2 per sector) + 6 outer-rim Keystones
  TREE_SECTORS.forEach((sec, i) => {
    const sh = SHAPE[i], a = sec.angle;
    [[sec.w0, sh.w0], [sec.w1, sh.w1]].forEach(([w, pts], side) => {
      const pfx = `w${i}_${side}`, bow = side === 0 ? -0.24 : 0.24;
      const [[r0, d0], [r1, d1], [r2, d2], [rn, dn]] = pts;
      const [x0, y0] = polar(r0, a + d0 * deg);
      const [x1, y1] = polar(r1, a + d1 * deg);
      const [x2, y2] = polar(r2, a + d2 * deg);
      const [xn, yn] = polar(rn, a + dn * deg);
      add(`${pfx}_0`, x0, y0, 'small', w.s[0], sec.id);
      add(`${pfx}_1`, x1, y1, 'small', w.s[1], sec.id);
      add(`${pfx}_2`, x2, y2, 'small', w.s[2], sec.id);
      add(`${pfx}_n`, xn, yn, 'notable', w.n, sec.id, w.name);
      link(`s${i}_1`, `${pfx}_0`, bow * 0.8);
      link(`${pfx}_0`, `${pfx}_1`, bow);
      link(`${pfx}_1`, `${pfx}_n`, bow);
      link(`s${i}_2`, `${pfx}_2`, -bow * 0.7);
      link(`${pfx}_2`, `${pfx}_n`, -bow * 0.9);
    });
    let prev = `s${i}_2`;
    sec.k.s.forEach((fx, j) => {
      const [kr, kd] = sh.k[j];
      const [kx, ky] = polar(kr, a + kd * deg), id = `k${i}_${j}`;
      add(id, kx, ky, 'small', fx, sec.id);
      link(prev, id, (j === 0 ? 0.18 : -0.18) * (i % 2 ? 1 : -1));
      prev = id;
    });
    const [kr, kd] = sh.k[2];
    const [kx, ky] = polar(kr, a + kd * deg), kid = `k${i}_key`;
    add(kid, kx, ky, 'key', sec.k.key, sec.id, sec.k.name);
    link(prev, kid, 0.16 * (i % 2 ? 1 : -1));
  });

  // 4. Deterministic minimum-distance relaxation pass: guarantees clean breathing room between every pair of nodes while keeping a circular rim.
  const GAP = 12, MAX_R = 242;
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) {
      const A = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const B = nodes[j];
        const dx = B.x - A.x, dy = B.y - A.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const minD = TREE_NODE_R[A.size] + TREE_NODE_R[B.size] + GAP;
        if (d < minD) {
          const push = (minD - d) * 0.55, ux = dx / d, uy = dy / d;
          if (A.id !== 'start') { A.x -= ux * push; A.y -= uy * push; }
          if (B.id !== 'start') { B.x += ux * push; B.y += uy * push; }
          moved = true;
        }
      }
    }
    for (const n of nodes) {
      if (n.id === 'start') continue;
      const r = Math.hypot(n.x, n.y);
      if (r > MAX_R) { n.x *= MAX_R / r; n.y *= MAX_R / r; }
    }
    if (!moved) break;
  }
  for (const n of nodes) { n.x = Math.round(n.x); n.y = Math.round(n.y); }
  return {nodes, by, curves};
}
export const FARM_TREE = buildFarmTree();
// Compatibility map: every agent kind shares the unified Farm Passive Tree
export const TREES = Object.fromEntries(['farmer', 'frog', 'raccoon', 'hedgehog', 'snail', 'mole', 'beetle', 'sparrow', 'salamander'].map(k => [k, FARM_TREE]));
export const HIT_TIME = 0.55;      // seconds per axe or pick hit


export const FOOD_PRICE = 2;              // coins per pet food when you sell it

export const START = {coins: 30, food: 6};
// Time rule: progress only while the game runs (front or background tab). A tick catches up at most this many
// seconds of real time; longer gaps (computer asleep, frozen tab) don't count. Loading a save adds no time.
export const MAX_GAP = 300;

// pet names (v1.29.1: 24 -> 161, at most 7 letters to fit the name column, and a new pet skips names another pet already has; the first 24 keep their order)
// pet names: data.petname.001, 002, ... (one key each, so a language can use its own names)
export const PET_NAMES = [];
for (let i = 1; has('data.petname.' + String(i).padStart(3, '0')); i++) PET_NAMES.push(t(`data.petname.${String(i).padStart(3, '0')}`));

// Every storable thing, by stable id. kind lets recipes ask for "any crop" or "any fungus". food = its pet food value.
const GOODS = [
  ['wood', 'wood', 3, 0, G(0, 0)], ['plank', 'made', 8, 0, G(1, 0)], ['berry', 'forage', 4, 1, G(2, 0)],
  ['herb', 'forage', 6, 1, G(3, 0)], ['mushroom', 'fungus', 7, 2, G(4, 0)], ['glowcap', 'fungus', 30, 4, G(5, 0)],
  ['sapling', 'forage', 10, 0, G(6, 0)],
  ['stone', 'ore', 2, 0, G(0, 1)], ['copper', 'ore', 8, 0, G(1, 1)], ['iron', 'ore', 16, 0, G(2, 1)],
  ['gem', 'gem', 60, 0, G(3, 1)], ['fossil', 'gem', 45, 0, G(4, 1)],
  ['fertilizer', 'brew', 6, 0, G(0, 2)], ['tonic', 'brew', 25, 0, G(1, 2)],
  ['treat', 'treat', 14, 2, G(7, 0)], ['honey', 'bee', 12, 2, G(4, 2)], ['wax', 'bee', 10, 0, G(5, 2)], ['candle', 'made', 40, 0, G(6, 2)],
  ['brick', 'made', 14, 0, G(6, 1)],
  // Sky Route gear (v1.17). Icons: goods8 rows 8-10 (BATTLE_CELL).
  // brews and trail meals (the run effects live in route-data.js BREW_ITEMS / MEALS)
  ['brew_heal', 'brew', 30, 0, GB('brew_heal')], ['brew_pep', 'brew', 30, 0, GB('brew_pep')], ['brew_cure', 'brew', 28, 0, GB('brew_cure')],
  ['brew_flask', 'brew', 45, 0, GB('brew_flask')], ['embertonic', 'brew', 80, 0, GB('brew_flask')],   // embertonic: the run effect still needs a BREW_ITEMS entry in route-data.js; it borrows the flask icon
['brew_revive', 'brew', 70, 0, GB('brew_revive')],
  ['fish_pie', 'meal', 50, 0, GB('fish_pie')], ['plum_tart', 'meal', 50, 0, GB('plum_tart')], ['mushroom_soup', 'meal', 50, 0, GB('mushroom_soup')],
  // held items: the ids are the HELD table of battle-data.js (a held crop is the crop item itself)
  ...Object.entries(HELD).filter(([id]) => !['plum', 'berry'].includes(id)).map(([id, h]) => [id, 'gear', h.charm ? 70 : 90, 0, BATTLE_CELL[id] ? GB(id) : G(h.charm ? 3 : 4, 1)]),
];
// Cross-category item tags: lets recipes treat grown mushrooms, berries and orchard honeys the same as their foraged/base counterparts.
const BERRY_IDS = new Set(['berry', 'fizzberry', 'frostberry', 'dewberry']);
export const ITEM_GROUPS = {berry: 'berry', honey: 'honey', mushroom: 'fungus'};
export const itemHasKind = (id, kind) => { const it = ITEMS[id]; return !!it && (it.kind === kind || (!!it.tags && it.tags.includes(kind))); };
export const ITEMS = Object.fromEntries([
  ...CROPS.map(c => {
    const tags = [];
    if (c.family === 'cap') tags.push('fungus');
    if (BERRY_IDS.has(c.id)) tags.push('berry');
    return [c.id, {id: c.id, name: c.name, kind: 'crop', tags, value: c.sell, food: c.food, rare: !!c.rare, art: ['crops8', 8, 4, c.art[3]]}];
  }),
  // orchard fruit (item id = plant id, art orchard8 col 0) and the 7 new honeys (kind 'bee', art orchard8 col 1; `honey` itself is tier 1 and keeps its goods8 icon)
  ...ORCHARD.map(c => [c.id, {id: c.id, name: c.fruit, kind: 'crop', tags: BERRY_IDS.has(c.id) ? ['berry'] : [], value: c.sell, food: c.food, rare: false, art: ['orchard8', 8, 0, c.art[3]]}]),
  ...ORCHARD.slice(1).map(c => [c.honey, {id: c.honey, name: c.honeyName, kind: 'bee', tags: ['honey'], value: c.honeyValue, food: 2, art: ['orchard8', 8, 1, c.art[3]]}]),
  ...FISH.map(f => [f.id, {id: f.id, name: f.name, kind: 'fish', value: f.value, food: f.food, art: f.art}]),
  ...GOODS.map(([id, kind, value, food, art]) => {
    const tags = [];
    if (BERRY_IDS.has(id)) tags.push('berry');
    if (id === 'honey') tags.push('honey');
    return [id, {id, name: HELD[id] ? HELD[id].name : t(`data.item.${id}.name`), kind, tags, value, food, art}];
  }),
  ...TRADE.map(g => [g.id, {id: g.id, name: g.name, kind: 'trade', value: g.value, food: 0, art: g.art}]),
]);
// Storage drawer tabs: every ITEMS kind maps to one (a sim test fails if a kind has none); orchard fruit is kind 'crop' but sits with the honey.
export const ITEM_TABS = ['crops', 'orchard', 'goods', 'mat', 'catch', 'other'].map(id => [id, t(`data.itemtab.${id}`)]);
export const ITEM_TAB_OF_KIND = {crop: 'crops', bee: 'orchard', trade: 'goods', meal: 'goods', treat: 'goods', brew: 'goods', wood: 'mat', made: 'mat', ore: 'mat', gem: 'mat', fish: 'catch', forage: 'catch', fungus: 'catch', gear: 'other'};
const ORCHARD_IDS = new Set(ORCHARD.map(c => c.id));
export const itemTab = id => ORCHARD_IDS.has(id) ? 'orchard' : ITEM_TAB_OF_KIND[ITEMS[id] && ITEMS[id].kind] || 'other';
export const SELL_RATE = 0.5;   // stored items sell for half: you already got their full value when they were picked
// Items that act on the world from the Plant tab.
export const USES = {
  fertilizer: {fert: 3, boost: 1.3},
  tonic:      {},
  sapling:    {},
};
fillText(USES, 'data.use', ['name', 'about']);
// One line about each stored thing: what it is. Crops and fish bring their own.
export const ITEM_DESC = {
  ...Object.fromEntries(CROPS.map(c => [c.id, c.desc])), ...Object.fromEntries(FISH.map(f => [f.id, f.desc])),
  ...Object.fromEntries(TRADE.map(g => [g.id, g.desc])),
  // orchard fruit and honeys, the charms and the plain goods: one line each in data.item.<id>.desc
  ...Object.fromEntries([...ORCHARD.map(c => c.id), ...ORCHARD.slice(1).map(c => c.honey), ...TYPES.map(ty => 'charm_' + ty), ...['brick', 'wood', 'plank', 'berry', 'herb', 'mushroom', 'glowcap', 'sapling', 'stone', 'copper', 'iron', 'gem', 'fossil', 'fertilizer', 'tonic', 'treat', 'honey', 'wax', 'candle', 'brew_heal', 'brew_pep', 'brew_cure', 'brew_flask', 'brew_revive', 'embertonic', 'fish_pie', 'plum_tart', 'mushroom_soup', 'iron_shell', 'wind_chime', 'clover_pin', 'fossil_charm']].map(id => [id, t(`data.item.${id}.desc`)])),
};

// ---------- task board ----------
// Orders ask for something you have made before. n grows with Farm level; the reward is about `pay` x its value.
export const ORDERS = {slots: 3, every: 60, pay: 1.8, xp: 0.6, bonus: 0.2, n: fl => 4 + Math.floor(fl / 4),
  bonusItems: [['food', 6], ['sapling', 2], ['fertilizer', 3], ['tonic', 1]]};

// ---------- expeditions ----------
// fl = the Pet care level needed; time in s (the game must be running); food per pet. loot: [item id, weight, count range];
// special loot: 'seed:<crop>' (unlocks a rare crop), 'egg:<pet>' (a free egg and the pet in the Hatchery), 'coins'.
// Each pet rolls `rolls` times, +1 every 5 pet levels.
export const EXPEDITIONS = {
  grove:  {fl: 14, time: 180, food: 4, rolls: 3, loot: [['wood', 6, [3, 6]], ['sapling', 3, [1, 2]], ['berry', 5, [2, 5]],
           ['herb', 4, [1, 3]], ['glowcap', 1, [1, 1]], ['seed:moonmelon', 0.8, [1, 1]], ['seed:auroracap', 0.5, [1, 1]], ['seed:prismcorn', 0.5, [1, 1]], ['seed:wyrmfruit', 0.4, [1, 1]], ['egg:beetle', 0.6, [1, 1]], ['coins', 4, [30, 80]]]},
  quarry: {fl: 17, time: 360, food: 6, rolls: 3, loot: [['stone', 5, [3, 6]], ['copper', 5, [2, 4]], ['iron', 4, [1, 3]],
           ['gem', 1.5, [1, 1]], ['fossil', 1.5, [1, 1]], ['seed:skyplum', 0.8, [1, 1]], ['seed:phoenixbell', 0.5, [1, 1]], ['seed:gemroot', 0.4, [1, 1]], ['seed:wispbloom', 0.3, [1, 1]], ['egg:mole', 0.8, [1, 1]], ['coins', 3, [60, 140]]]},
};
fillText(EXPEDITIONS, 'data.expedition', ['name']);
export const EXPEDITION_ORDER = ['grove', 'quarry'];
export const MAX_CREW = 3;

// ---------- day and night ----------
// A day lasts DAY seconds of game time (s.time, so it only moves while the game runs). 0 = morning.
// nightness: 0 by day, 1 at night, with a dusk and a dawn in between.
export const DAY = 720;
export function nightness(t) {
  const p = (((t % DAY) + DAY) % DAY) / DAY;
  return p < 0.58 ? 0 : p < 0.66 ? (p - 0.58) / 0.08 : p < 0.92 ? 1 : 1 - (p - 0.92) / 0.08;
}
export const isNight = t => nightness(t) > 0.5;

// ---------- critters (catch them with the bug net) ----------
// when: 'day' or 'night'; lands: where they show up; lvl = Catching level needed; w = how common.
// Caught critters go into the collection log (ids 'c:<id>'), they are not stored items.
export const CRITTERS = {
  butterfly: {art: [W(0, 2), W(1, 2)], when: 'day',   near: [['flower', 'fpot'], 4], lvl: 1, w: 5, coins: 15, xp: 8},
  ladybug:   {art: [W(4, 2), W(5, 2)], when: 'day',   near: [['bush', 'crop', 'flower'], 3], lvl: 1, w: 4, coins: 12, xp: 6, walk: true},
  bee:       {art: [W(6, 2), W(7, 2)], when: 'day',   near: [['orchard'], 4], lvl: 2, w: 4, coins: 18, xp: 9},
  bluefly:   {art: [W(2, 2), W(3, 2)], when: 'day',   near: [['flower', 'tree'], 3], lvl: 3, w: 3, coins: 25, xp: 12},
  dragonfly: {art: [W(4, 3), W(5, 3)], when: 'day',   near: [['fishpond', 'pond', 'rock'], 5], lvl: 6, w: 2, coins: 40, xp: 18},
  firefly:   {art: [W(0, 3), W(1, 3)], when: 'night', near: [['crop', 'tree', 'bush'], 4], lvl: 1, w: 5, coins: 20, xp: 10, glow: true},
  moth:      {art: [W(2, 3), W(3, 3)], when: 'night', near: [['tree', 'bush', 'flower', 'lamp'], 5], lvl: 4, w: 3, coins: 30, xp: 14},
};
fillText(CRITTERS, 'data.critter', ['name']);
export const CRITTER_ORDER = Object.keys(CRITTERS);
// max = critters flying at once; every = seconds between new ones; life and hop (seconds between moves) ranges.
export const CATCH = {max: 4, every: 12, life: [50, 90], hop: [4, 9], swing: 0.6, reach: 1.1, startle: [1.5, 2.5], chance: lv => Math.min(0.95, 0.55 + 0.03 * (lv - 1))};
export const FLOWER_COST = 6;
export const NET_ART = G(5, 3), FLOWER_ART = G(7, 2);   // Build TOOLS tab icons   // coins to plant a clump of wild flowers on grass (Build tab, TOOLS)
