// Tuning and art lookups. All numbers for the economy live here.
import {onPhase4} from './route-data.js';
import {HELD, TYPES} from './battle-data.js';   // pure data: the held items a pet can carry into a Sky Route battle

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
export const CHUNK = {size: 10, price: n => { n = Math.max(1, Math.floor(n)); return Math.round(234 * Math.pow(1.0961, Math.min(n, 48) - 1) * Math.max(1, n / 48)); }};
// A pet looks for work only in its zone: the chunks within PET_ZONE chunks (each way) of its home building. The farmer has no
// zone. A farm that fits inside the zone (a small farm) plays as if there were no zones.
export const PET_ZONE = 3;
// Soil comes in plots: 2x2 cells with their corner on any cell (save v33; before that, even coordinates only), one crop each. A plot grows PLOT_YIELD of its crop per harvest
// (coins, items and XP all count each one), so a field of plots keeps the pace of the old one-cell beds.
export const HOE_COST = 4;   // coins to till one plot (2x2 grass cells) into soil; each hoe tier takes 2 off
export const PLOT_YIELD = 2;
// Paths (Path tool): packed dirt on empty grass or stone land. Everyone walks `speed` times as fast on them, and
// routes prefer them when that is quicker overall. Clearing one gives nothing back.
export const ROAD = {cost: 3, speed: 2};   // 2 (was 1.5 until v1.29.1): a path detour pays off often enough that walkers really use paths

// ---------- land (v1.24: one land type) ----------
// Every chunk is grass. The old land types (woods, stone, flowers) are gone: a save made before v1.24 turns every chunk
// into meadow (migration 26) and keeps its trees, rocks, bushes and flowers. LANDS.meadow stays as the one entry the
// old code paths read (fl = Farm level needed to buy land, the same as UNLOCKS['build:land']). Ids are saved.
export const LANDS = {
  meadow:  {name: 'Meadow', fl: 6, soil: true, label: 'MEADOW'},
};
// What a new chunk holds (seeded: a hash of the chunk key and the farm seed, so a chunk always looks the same): how many of
// each, [min, max]. About 1 chunk in 1/find gets one find on top: a rock outcrop, an old grove, a flower patch or one old
// orchard plant (mature, tier 1-3).
export const SCATTER = {tree: [1, 4], rock: [0, 2], bush: [0, 2], flower: [3, 8], find: 1 / 6,
  finds: {outcrop: {rock: [5, 7]}, grove: {tree: [6, 6], bush: [2, 2]}, flowerpatch: {flower: [12, 16]}, orchard: {}},
  orchardTier: [1, 3], bushKinds: ['berry', 'herb', 'mushroom']};
// Condition crops (v1.24): the woods crops need shade (a grown tree within `r` cells of the plot), the flower crops need bloom
// (wild flowers, a flower pot, a hive or a mature orchard plant within `r` cells). Ids of the drawer tabs stay woods / flowers.
export const NEEDS = {
  shade: {name: 'Shade', tab: 'SHADE', r: 2, text: 'a tree within 2 cells', short: 'NEEDS SHADE'},
  bloom: {name: 'Bloom', tab: 'BLOOM', r: 3, text: 'wild flowers, a flower pot, a beehive or a mature orchard plant within 3 cells', short: 'NEEDS BLOOM'},
};

// ---------- natural features (on tiles: t.n = {k, g, v, mark}) ----------
// grow = seconds from nothing (stump, rubble, bare bush) to ready. Trees and rocks block walking and are only worked
// when marked (axe / pick); bushes (berry, herb, mushroom patch) and flowers are walked on like crops.
// A tree or rock never stands next to another one or a building, so they can never wall a part of the farm off.
export const FEATURES = {
  tree:   {name: 'Tree',    block: true,  mark: true, grow: 150, hits: 3, skill: 'foraging', xp: 10},
  rock:   {name: 'Rock',    block: true,  mark: true, grow: 90,  hits: 4, skill: 'mining'},
  bush:   {name: 'Bush',    block: false, skill: 'foraging'},
  flower: {name: 'Flowers', block: false},
};
export const TREE_STAGE = [0.3, 0.65, 1];   // stump below .3, sapling below .65, young below 1, then a tree
export const TREE_YIELD = {wood: 3, sapling: 0.12};
// art: [bare, ripe]; a mushroom patch is bare earth until it sprouts. rare: at Foraging `lvl` a ripe patch is sometimes
// the rare item instead (shown with its own art).
export const BUSHES = {
  berry:    {name: 'Berry bush',     item: 'berry',    n: 2, grow: 40, lvl: 1, xp: 4, cut: 150, art: [W(0, 0), W(1, 0)]},
  herb:     {name: 'Herb bush',      item: 'herb',     n: 1, grow: 60, lvl: 3, xp: 6, cut: 300, art: [W(2, 0), W(3, 0)]},
  mushroom: {name: 'Mushroom patch', item: 'mushroom', n: 1, grow: 50, lvl: 1, xp: 5, cut: 250, art: [null, W(4, 0)],
             rare: {item: 'glowcap', lvl: 8, chance: 0.15, xp: 14, art: W(5, 0)}},
};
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
// Greenhouse: plots within `range` cells (counted from the building's edge, any direction) get +luck and may grow Special crops.
export const GREENHOUSE = {range: 4, luck: 0.5};
export const BUILDINGS = {
  house:  {label: 'House',    art: ['farmprops16', 16, 0, 0], fw: 2, fd: 2, max: 1, cost: null, time: () => 0, store: true,
           blurb: 'Your home. Workers drop what they pick here, and the pump out front fills the watering can.'},
  crate:  {label: 'Crate',    art: ['farmprops16', 16, 2, 0], fw: 2, fd: 2, cost: n => ({coins: grow(50, 1.7)(n)}), time: grow(15, 1.25), store: true,
           blurb: 'A drop-off spot close to your fields, so workers carry less far.'},
  well:   {label: 'Well',     art: ['farmprops16', 16, 1, 0], fw: 2, fd: 2, cost: n => ({coins: grow(150, 1.8)(n)}), time: grow(20, 1.25),
           blurb: 'Water closer to your fields, so watering trips are shorter.'},
  fishpond: {label: 'Fishing pond', art: ['farmprops16', 16, 0, 3], fw: 2, fd: 2, cost: n => ({coins: grow(150, 1.8)(n)}), time: grow(28, 1.25),
           blurb: 'A pond with a little jetty on grass. Workers fish here, one at a time.'},
  pot:    {label: 'Feed pot', art: ['farmprops16', 16, 3, 0], fw: 2, fd: 2, cost: n => ({coins: grow(150, 2)(n)}), time: grow(30, 1.25), station: 'cooking',
           blurb: 'Cooks pet food in a big iron pot. Haulers bring the ingredients from storage.'},
  kennel: {label: 'Pet beds', art: ['farmprops16', 16, 2, 1], fw: 2, fd: 2, cost: n => ({coins: grow(120, 1.8)(n)}), time: grow(25, 1.25),
           blurb: 'Tired pets sleep and eat here. Without beds they nap at the house.'},
  playmat: {label: 'Play mat', art: ['farmprops16', 16, 2, 3], fw: 2, fd: 2, cost: n => ({coins: grow(60, 1.6)(n)}), time: grow(20, 1.2),
           blurb: 'Bored pets walk here to play for a few seconds. Playing fills their Fun.'},
  shed:   {label: 'Seed Shed', art: ['farmprops16', 16, 0, 2], fw: 2, fd: 2, max: 1, cost: () => ({coins: 350}), time: () => 30,
           blurb: 'Seed packets for every crop. Picked plots remember their crop, and your helpers replant them.'},
  nest:   {label: 'Nest',     art: ['farmprops16', 16, 3, 1], fw: 2, fd: 2, cost: n => ({coins: grow(50, 1.6)(n)}), time: grow(25, 1.1),
           blurb: 'A home for 1 pet. Eggs are laid here to hatch, and the pet then lives here. Every pet needs a home.'},
  bench:  {label: 'Workbench', art: G(1, 0), fw: 2, fd: 2, cost: n => ({coins: grow(250, 1.9)(n)}), time: grow(30, 1.25), station: 'crafting',
           blurb: 'Saws planks and shapes better tools. Haulers bring the materials from storage.'},
  board:  {label: 'Notice board', art: G(1, 7), fw: 2, fd: 2, max: 1, cost: () => ({coins: 250}), time: () => 25,
           blurb: 'Traders pin orders here. Deliver what they ask for and a hauler carries it over for a reward.'},
  cauldron: {label: 'Cauldron', art: G(1, 2), fw: 2, fd: 2, cost: n => ({coins: grow(400, 1.9)(n), items: {stone: 6 + 4 * n}}), time: grow(35, 1.25), station: 'brewing',
           blurb: 'A bubbling pot that brews fertilizer and grow tonic from what you forage.'},
  sprinkler: {label: 'Sprinkler', art: G(1, 4), fw: 2, fd: 2, cost: n => scaled(150, 1.2, n, {plank: 2, copper: 2}), time: () => 10, nearSoil: true,
           blurb: 'Takes one plot space. Waters the 8 plots around it when they dry.'},
  balloon: {label: 'Sky balloon', art: G(5, 7), fw: 2, fd: 2, max: 1, cost: () => ({coins: 1500, items: {plank: 8}}), time: () => 60,
           blurb: 'Send pets on expeditions to far islands. They bring back rare seeds, ores, gems and eggs.'},
  ring:   {label: 'Battle Ring', art: G(6, 7), fw: 2, fd: 2, max: 1, cost: () => ({coins: 1000, items: {plank: 6, stone: 4}}), time: () => 45,
           blurb: 'Your pets spar here. Start Sky Route runs from this ring: pick a route and a party, and win badges.'},
  yard:   {label: 'Training yard', art: G(3, 7), fw: 2, fd: 2, max: 1, cost: () => ({coins: 800, items: {plank: 4, stone: 4}}), time: () => 40,
           blurb: 'Pets with the Training job practise here and level up faster than by working.'},
  greenhouse: {label: 'Greenhouse', art: ['farmprops16', 16, 1, 3], fw: 2, fd: 2, cost: n => ({coins: grow(900, 1.8)(n), items: {plank: 6 + 4 * n, stone: 4 + 2 * n}}), time: grow(45, 1.25), range: GREENHOUSE.range,
           blurb: 'Plots within 4 cells grow better crops: +0.5 luck, and only here can a Special crop grow.'},
  hive:   {label: 'Beehive', art: D(0), fw: 1, fd: 1, cost: n => scaled(600, 1.6, n, {plank: 3}), time: () => 30, hive: true,
           blurb: 'Bees make honey, and sometimes wax, from the orchard plants nearby. Better plants give better honey. Bee flower crops make them faster.'},
  quarry: {label: 'Quarry', art: G(1, 1), fw: 2, fd: 2, cost: n => scaled(1800, 1.7, n, {plank: 6}), time: grow(40, 1.25), quarry: true,
           blurb: 'A rock pit that fills with stone and ore by itself. The farmer, or a pet on Mining, empties it. Upgrades make it faster and richer.'},
  // decor: no work, just charm (see CHARM). Every decor costs coins and the materials it is made of (Binaya, 2026-11-28: one rule for all).
  fence:  {label: 'Fence', art: D(1), fw: 1, fd: 1, cost: n => scaled(12, 1.08, n, {plank: 1}), time: () => 4, decor: 1, blurb: 'A bit of fence.'},
  fpot:   {label: 'Flower pot', art: D(3), fw: 1, fd: 1, cost: n => scaled(40, 1.5, n, {stone: 1}), time: () => 6, decor: 2, blurb: 'Pretty flowers in a pot. Bees like them too.'},
  lamp:   {label: 'Lamp post', art: D(2), fw: 1, fd: 1, cost: n => scaled(60, 1.5, n, {copper: 1, plank: 1}), time: () => 8, decor: 3, blurb: 'Lights up the night.'},
  seat:   {label: 'Garden seat', art: D(4), fw: 1, fd: 1, cost: n => scaled(90, 1.5, n, {plank: 3}), time: () => 10, decor: 4, blurb: 'A place to sit and watch the farm.'},
  statue: {label: 'Statue', art: D(5), fw: 1, fd: 1, cost: n => scaled(900, 1.5, n, {stone: 10}), time: () => 20, decor: 8, blurb: 'A stone cat keeps watch.'},
  pond:   {label: 'Pond', art: D(6), fw: 2, fd: 2, cost: n => scaled(1200, 1.5, n, {stone: 6}), time: () => 25, decor: 10, blurb: 'A little pond with a lily pad.'},
  // arcade cabinets (see ARCADE below): 1x1, coins only, one of each
  cab_drop:  {label: 'Pebble Drop', art: A(0), fw: 1, fd: 1, max: 1, cost: () => ({coins: 400}), time: () => 20, arcade: true,
           blurb: 'A peg-board run: 5 pebbles a floor, 8 floors, draft charms. Clear all 8 for lasting luck on every plot.'},
  cab_reels: {label: 'Seed Reels', art: A(1), fw: 1, fd: 1, max: 1, cost: () => ({coins: 1500}), time: () => 25, arcade: true,
           blurb: 'A seed-bag slot machine: 8 floors, grow your bag. Clear all 8 for more coins from harvests.'},
  cab_hilo:  {label: 'High or Low', art: A(2), fw: 1, fd: 1, max: 1, cost: () => ({coins: 4000}), time: () => 30, arcade: true,
           blurb: 'Push your luck on higher or lower cards: 8 floors. Clear all 8 for more pet XP.'},
  // coin-only decor (money sinks); icons are placeholders until the art builder's cells land
  gnome:    {label: 'Garden gnome', art: D(7), fw: 1, fd: 1, cost: n => scaled(250, 1.5, n, {stone: 2}), time: () => 5, decor: 3, blurb: 'A grumpy little fellow. The pets are scared of him and love him.'},
  birdbath: {label: 'Bird bath', art: D(8), fw: 1, fd: 1, cost: n => scaled(600, 1.5, n, {stone: 6}), time: () => 8, decor: 5, blurb: 'Birds splash here all day.'},
  sundial:  {label: 'Sundial', art: D(9), fw: 1, fd: 1, cost: n => scaled(1500, 1.5, n, {stone: 6, copper: 2}), time: () => 12, decor: 6, blurb: 'Tells the time, when the sun is out.'},
  topiary:  {label: 'Topiary', art: D(10), fw: 1, fd: 1, cost: n => scaled(3000, 1.5, n, {wood: 8, plank: 2}), time: () => 15, decor: 8, blurb: 'A bush trimmed into a very fine shape.'},
  arch:     {label: 'Rose arch', art: A(6), fw: 2, fd: 1, cost: n => scaled(6000, 1.5, n, {plank: 8, iron: 2}), time: () => 30, decor: 10, blurb: 'Roses climb over this arch. Walk under it and feel fancy.'},
  fountain: {label: 'Fountain', art: A(3), fw: 2, fd: 2, cost: n => scaled(15000, 1.5, n, {stone: 20, copper: 4}), time: () => 45, decor: 16, blurb: 'Splashes all day. The whole farm hums happier.'},
  windmill: {label: 'Windmill', art: A(4), fw: 2, fd: 2, cost: n => scaled(40000, 1.5, n, {plank: 24, stone: 10, iron: 6}), time: () => 60, decor: 24, blurb: 'Its sails turn for show. It grinds nothing, but it looks grand.'},
  gazebo:   {label: 'Gazebo', art: A(5), fw: 2, fd: 2, max: 1, cost: () => ({coins: 100000, items: {plank: 30, stone: 20, iron: 8}}), time: () => 90, decor: 30, blurb: 'The finest spot on the farm for a cup of tea.'},
  // workshops (Part 7b): stations with a queue and a level. station 'workshop' = the generic station code runs them; recipes are in RECIPES (ws: true).
  mill:     {label: 'Mill', art: TR(0, 0), fw: 2, fd: 2, cost: n => scaled(6000, 1.8, n, {plank: 10, stone: 8}), time: grow(60, 1.25), station: 'workshop', workshop: true,
             blurb: 'Grinds crops in bulk into meal, flour and sugar. Haulers bring the crops and carry the goods away.'},
  jamhouse: {label: 'Jam house', art: TR(0, 1), fw: 2, fd: 2, cost: n => scaled(12000, 1.8, n, {plank: 14, stone: 10, brick: 4}), time: grow(75, 1.25), station: 'workshop', workshop: true,
             blurb: 'Boils fruit and sugar into jams, butters and jellies.'},
  press:    {label: 'Press', art: TR(0, 2), fw: 2, fd: 2, cost: n => scaled(24000, 1.8, n, {plank: 18, brick: 8}), time: grow(90, 1.25), station: 'workshop', workshop: true,
             blurb: 'Squeezes fruit and seeds into juice, cordial and oil.'},
  loom:     {label: 'Loom', art: TR(0, 3), fw: 2, fd: 2, cost: n => scaled(48000, 1.8, n, {plank: 24, brick: 12}), time: grow(105, 1.25), station: 'workshop', workshop: true,
             blurb: 'Spins plants into thread and dye, and weaves them into baskets and quilts.'},
  wagon:    {label: 'Market wagon', art: ['items8', 8, 0, 2], fw: 2, fd: 2, max: 1, cost: () => ({coins: 20000, items: {plank: 12}}), time: () => 60, wagon: true,
             blurb: 'A trader parks here with contracts: bring the goods and crops it asks for and it pays more than they sell for, plus a lot of Farm XP, and sometimes a prize.'},
  // mastery signs (Part 7a): free decor, one for every plant mastered with 3 stars; the sign shows that plant. The gold sign is a reward of the 150 star mark.
  msign:    {label: 'Mastery sign', art: TR(7, 1), fw: 1, fd: 1, cost: () => ({}), time: () => 5, decor: 4, sign: true,
             blurb: 'A sign for a plant you have mastered with 3 stars. It is free: you get one for every mastered plant.'},
  msign_gold: {label: 'Gold sign', art: TR(6, 1), fw: 1, fd: 1, max: 1, cost: () => ({}), time: () => 8, decor: 12, sign: true,
             blurb: 'The gold mastery sign, for 150 mastery stars. It shows one of your mastered plants.'},
};
export const BUILD_ORDER = ['crate', 'well', 'pot', 'kennel', 'playmat', 'shed', 'nest', 'bench', 'fishpond', 'board', 'cauldron', 'sprinkler', 'balloon', 'ring', 'yard', 'greenhouse', 'quarry', 'hive', 'mill', 'jamhouse', 'press', 'loom', 'wagon', 'cab_drop', 'cab_reels', 'cab_hilo'];
export const DECOR_ORDER = ['fence', 'fpot', 'lamp', 'seat', 'statue', 'pond', 'gnome', 'birdbath', 'sundial', 'topiary', 'arch', 'fountain', 'windmill', 'gazebo', 'msign', 'msign_gold'];
// Build drawer tabs: every id of BUILD_ORDER and DECOR_ORDER is in exactly one (a sim test fails if one is missing).
// A kind with no entry still shows, in the first tab.
export const BUILD_TABS = [['farm', 'FARM'], ['pets', 'PETS'], ['make', 'MAKE'], ['gather', 'GATHER'], ['fun', 'FUN'], ['decor', 'DECOR']];
export const BUILD_CAT = {
  crate: 'farm', well: 'farm', shed: 'farm', sprinkler: 'farm', greenhouse: 'farm', board: 'farm', balloon: 'farm', ring: 'farm', yard: 'farm',
  kennel: 'pets', playmat: 'pets', nest: 'pets', pot: 'pets',
  bench: 'make', cauldron: 'make', mill: 'make', jamhouse: 'make', press: 'make', loom: 'make', wagon: 'make',
  fishpond: 'gather', hive: 'gather', quarry: 'gather',
  cab_drop: 'fun', cab_reels: 'fun', cab_hilo: 'fun',
  ...Object.fromEntries(DECOR_ORDER.map(k => [k, 'decor'])),
};
export const buildCat = k => BUILD_CAT[k] || BUILD_TABS[0][0];
// ---------- unlock ladder (v1.4) ----------
// What the player sees opens up one Farm level at a time, so a new farm starts small: plant, pick, sell. Farm level =
// 1 + every level gained in any skill. Anything not listed here is open from the start (level 1). Locked things are
// hidden in the menu; only the next level's unlocks are shown as a teaser. Ids: tab:<menu tab>, skill:<skill>,
// build:<building or 'land'>, tool:<Tools-tab tool>, item:<USES item>, egg:<pet>. Land types keep their own `fl`
// (LANDS), expeditions theirs (EXPEDITIONS); keep those in step with this table.
export const UNLOCKS = {
  'tab:skills': 2, 'tool:clear': 1,
  'tab:farm': 3, 'build:crate': 3, 'tool:path': 3,
  'build:well': 4, 'tab:ledger': 4, 'sys:grades': 4,
  'tab:pets': 5, 'build:nest': 5, 'egg:frog': 5, 'build:pot': 5, 'skill:cooking': 5,   // pets and their food open together
  'build:land': 6, 'build:fpot': 6,
  'build:kennel': 7, 'sys:mood': 7, 'build:shed': 7, 'egg:raccoon': 7,
  'skill:foraging': 8, 'tool:axe': 8, 'item:sapling': 8, 'sys:mutations': 8, 'sys:soil': 11,
  'build:bench': 9, 'sys:fun': 9, 'build:playmat': 9, 'skill:crafting': 9, 'build:fence': 9, 'build:seat': 9,
  'egg:hedgehog': 10, 'sys:traits': 10, 'build:fishpond': 10, 'skill:fishing': 10,   // fishing comes later: the first hours are farming, cooking and foraging
  'build:board': 11,
  'build:greenhouse': 12,
  'skill:mining': 13, 'tool:pick': 13, 'build:quarry': 13, 'build:lamp': 13, 'egg:snail': 13,
  'build:cauldron': 15, 'skill:brewing': 15, 'item:fertilizer': 15, 'item:tonic': 15, 'build:statue': 15,
  'build:sprinkler': 17, 'build:yard': 17,
  'build:balloon': 19,
  'build:cab_drop': 6, 'build:cab_reels': 10, 'build:cab_hilo': 14,
  'skill:beekeeping': 22, 'build:hive': 22, 'skill:catching': 22, 'tool:net': 22, 'tool:flower': 22, 'build:pond': 22,
  'build:gnome': 8, 'build:birdbath': 9, 'build:sundial': 11, 'build:topiary': 13, 'build:arch': 15, 'build:fountain': 17, 'build:windmill': 20, 'build:gazebo': 23,
  // Plant Mastery (FL12) and Workshops (Part 7 of claude_MIDGAME_PLAN.md). Every Farm level from 24 to 50 opens something:
  // rec:<good> = that trade good's recipe (a workshop also needs the level in the recipe's `wl`), ws:<n> = workshop upgrades to level n.
  'sys:mastery': 12, 'build:msign': 12,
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
  'sys:gold': 49, 'build:msign_gold': 50,
};
// ---------- pet stats, mood and traits (v1.7, depth design section 4) ----------
// Stats run 0..100. Mood is the weighted mean of the UNLOCKED stats; before Farm level 7 there is no mood at all.
export const STAT_ORDER = ['energy', 'belly', 'comfort', 'fun', 'social'];
export const STATS = {
  energy:  {label: 'Energy',  unlock: 'sys:mood'},
  belly:   {label: 'Belly',   unlock: 'sys:mood'},
  comfort: {label: 'Comfort', unlock: 'sys:mood'},
  fun:     {label: 'Fun',     unlock: 'sys:fun'},
  social:  {label: 'Social',  unlock: 'sys:fun'},
};
export const MOOD = {
  start: 70, glum: 35, happy: 65, joyful: 84, sunnyFloor: 40,
  tiers: {   // speed and pet XP are multiplied by 1 + value; item = chance of +1 item on a finished gathering trip
    glum:   {label: 'Glum',   col: '#6f86b8', speed: 0, xp: 0, item: 0},
    okay:   {label: 'Okay',   col: '#a09070', speed: 0, xp: 0, item: 0},
    happy:  {label: 'Happy',  col: '#5aa83c', speed: 0.10, xp: 0.20, item: 0},
    joyful: {label: 'Joyful', col: '#e8a010', speed: 0.20, xp: 0.40, item: 0.10},
  },
  treat: 40, treatFoodie: 60, treatBelow: 50, joyfulLuck: 0.25, almanacMul: 1.05,   // a Treat at a meal when Belly is under treatBelow; luck parts for Joyful pets and Green paw; +5% value for a crop with all 8 mutations found
  glumCycles: 1, minCycles: 2,   // Glum: 1 trip fewer before a meal, never under 2
  bellyDrain: 0.35, meal: 60,    // belly per second; a meal refills
  comfortHouse: 40, comfortBed: 70, comfortCharm: 2, comfortMax: 30, comfortRate: 0.5, charmReach: 6,
  funWork: -0.05, funFav: 0.05, funTrain: 1, funNight: 0.04, playfulDrain: 1.5, funRate: 0.5,
  socialBase: 25, socialPer: 25, socialReach: 4, socialTau: 60,
};
export const PLAY = {below: 40, time: 8, rate: 3};   // a pet with Fun under `below` plays `time` s on a mat, +`rate` Fun per second
// Traits: `w` weights a stat double in the mood mean (only once traits are open, Farm level 10).
export const TRAITS = {
  foodie:   {label: 'Foodie',    text: 'Belly counts double in its mood.', w: {belly: 2}},
  social:   {label: 'Social',    text: 'Social counts double in its mood.', w: {social: 2}},
  homebody: {label: 'Homebody',  text: 'Comfort counts double in its mood.', w: {comfort: 2}},
  playful:  {label: 'Playful',   text: 'Fun counts double, but drains 50% faster.', w: {fun: 2}},
  tireless: {label: 'Tireless',  text: 'One more trip before it needs a meal.'},
  sunny:    {label: 'Sunny',     text: 'Its mood never drops under 40.'},
  nightowl: {label: 'Night owl', text: 'Gains Fun at night.'},
  greenpaw: {label: 'Green paw', text: 'Crops it plants get luck +0.2.', luck: 0.2},
};
export const TRAIT_POOL = ['foodie', 'social', 'homebody', 'playful', 'tireless', 'sunny', 'nightowl', 'greenpaw'];
// Charm: the decor you have. Every `per` charm gives every pet 1 more trip before it rests (up to `max`).
export const CHARM = {per: 10, max: 3};
// Beehives: jars per second = (base + per x nectar nearby, up to `flowers` nectar) / jar. Nectar comes only from mature orchard plants
// (ORCHARD below) with a plot cell within `reach` of the hive; with none in reach the hive makes nothing.
export const HIVE = {max: 5, reach: 3, base: 0.2, per: 0.12, flowers: 10, jar: 60, wax: 0.25, xp: 6};
// One-off upgrades bought in the Farm tab: {label, cost, art, blurb}. None yet.
export const UPGRADES = {};

// ---------- activities (skills) ----------
// Levels 1-50. XP to go from level L to L+1. The farmer earns full XP, pets half (they are the idle engine).
export const SKILLS = {
  farming:  {name: 'Farming',  icon: ['crops8', 8, 4, 0], about: 'Planting, watering and picking crops.'},
  fishing:  {name: 'Fishing',  icon: ['fish8', 8, 0, 0],  about: 'Catching sky fish from fishing ponds.'},
  cooking:  {name: 'Cooking',  icon: ['items8', 8, 1, 2], about: 'Feed pots cooking pet food.'},
  foraging: {name: 'Foraging', icon: G(2, 0), about: 'Picking bushes and mushrooms, chopping marked trees.'},
  crafting: {name: 'Crafting', icon: G(1, 0), about: 'Workbenches making planks and tools.'},
  mining:   {name: 'Mining',   icon: G(1, 1), about: 'Breaking marked rocks for stone and ore.'},
  brewing:  {name: 'Brewing',  icon: G(1, 2), about: 'Cauldrons brewing fertilizer and grow tonic.'},
  beekeeping: {name: 'Beekeeping', icon: G(4, 2), about: 'Collecting honey and wax from beehives.'},
  catching: {name: 'Catching', icon: G(5, 3), about: 'Catching critters with the bug net.'},
};
export const SKILL_ORDER = ['farming', 'fishing', 'cooking', 'foraging', 'crafting', 'mining', 'brewing', 'beekeeping', 'catching'];
export const MAX_LEVEL = 50;
export const xpToNext = L => Math.round(40 * Math.pow(1.13, L - 1));
export const PET_XP = 0.5;
// Farm level comes from the TOTAL XP earned in every skill (so opening a new skill never makes it jump). FARM_XP[L] =
// total XP needed to be at Farm level L (FARM_XP[1] = 0). Tuned with tools/pace.mjs to the pacing plan; XP of the first
// minutes is Farming only, later every skill adds to it.
export const FARM_XP = [
  0, 0, 30, 80, 220, 400, 680, 1140, 1695, 2330,
  2960, 3625, 4565, 5836, 8205, 11555, 14850, 20430, 26540, 33785,
  49155, 71590, 88305, 108855, 130210, 148735, 175395, 204520, 239745, 280050,
  325940, 361000, 402290, 442210, 488445, 541150, 596340, 657250, 722685, 799740,
  881905, 977150, 1079190, 1185740, 1305375, 1434485, 1581005, 1734910, 1911790, 2100370,
  2311515,
];
// What each level unlocks (shown in the Skills tab). Crop, fish and recipe gates read their own `lvl`.
export const PERKS = {
  farming: [[5, 'Seed saver: seeds cost 25% less'], [8, 'Green thumb: crops grow 15% faster']],
  fishing: [[4, 'Quick cast: casts take 20% less time'], [8, 'Treasure: casts can bring up coin bags']],
  cooking: [[5, 'Big batch: every meal makes 1 more food'], [9, 'Quick simmer: pots cook 25% faster']],
  foraging: [[5, 'Light step: picking and chopping 25% faster'], [10, 'Bundle: every tree gives 1 more wood']],
  crafting: [[5, 'Quick hands: workbenches work 25% faster'], [9, 'Double batch: planks come out 2 more']],
  mining:   [[4, 'Strong arm: rocks break with one hit less'], [9, 'Prospector: ore turns up more often']],
  brewing:  [[5, 'Steady simmer: cauldrons brew 25% faster'], [9, 'Strong brew: every brew makes 1 more']],
  beekeeping: [[4, 'Busy bees: hives fill 25% faster'], [8, 'Waxworks: wax turns up twice as often']],
  catching: [[4, 'Steady hand: catches are 15% more likely'], [8, 'Lure: one more critter flies around']],
};
export const perkOn = (skill, lv, i) => lv >= PERKS[skill][i][0];

// Crops. grow = seconds of watered time to ripen (a quarter longer since v1.3: a plot gives 2 crops); a watering
// lasts wetFor * grow seconds (so ~2 waterings). lvl = Farming level needed before you can unlock it, unlock = coins to unlock, seed = coins to plant a plot.
// sell, food and xp (Farming XP) are per crop picked; a plot gives PLOT_YIELD of them each harvest.
const CROP_LABELS = {   // the first 8 keep their numbers; these labels change no behaviour (Redcap's 'fast' is a label only)
  turnip: {group: 'shop', family: 'cap', trait: 'fast', arg: null}, fern: {group: 'shop', family: 'fern', trait: 'classic', arg: null},
  sunbell: {group: 'shop', family: 'bell', trait: 'classic', arg: null}, plum: {group: 'shop', family: 'cap', trait: 'classic', arg: null},
  coral: {group: 'shop', family: 'root', trait: 'classic', arg: null}, glowbud: {group: 'shop', family: 'bud', trait: 'classic', arg: null},
  moonmelon: {group: 'rare', family: 'gourd', trait: 'classic', arg: null}, skyplum: {group: 'rare', family: 'vine', trait: 'classic', arg: null},
};
export const CROPS = [
  {id: 'turnip',   name: 'Redcap',    seed: 0, sell: 5, grow: 22, food: 1, unlock: 0,    lvl: 1,  xp: 3,  desc: 'A fast red mushroom that sprouts overnight in damp soil.', art: ['crops8', 8, 3, 0]},
  {id: 'fern',     name: 'Curlfern',  seed: 4, sell: 7, grow: 30, food: 1, unlock: 0,    lvl: 1,  xp: 3,  desc: 'A fern with tight green curls that open as it ripens.', art: ['crops8', 8, 3, 1]},
  {id: 'sunbell',  name: 'Sunbell',   seed: 6, sell: 10, grow: 38, food: 1, unlock: 40,  lvl: 2,  xp: 4,  desc: 'A yellow bell that turns its face to the sun all day.', art: ['crops8', 8, 3, 2]},
  {id: 'plum',     name: 'Plumcap',   seed: 12, sell: 20, grow: 50, food: 2, unlock: 500,  lvl: 4,  xp: 10, desc: 'A plump purple mushroom, soft and sweet when ripe.', art: ['crops8', 8, 3, 3]},
  {id: 'coral',    name: 'Coralroot', seed: 24, sell: 38, grow: 70, food: 3, unlock: 2500,  lvl: 7,  xp: 16, desc: 'A knotted pink root that snaps cleanly out of the soil.', art: ['crops8', 8, 3, 4]},
  {id: 'glowbud',  name: 'Glowbud',   seed: 50, sell: 80, grow: 100, food: 4, unlock: 8000, lvl: 10, xp: 19, desc: 'A pale bud that glows softly once the sun goes down.', art: ['crops8', 8, 3, 5]},
  // rare: their seeds can't be bought, only found on expeditions (`rare`), then they plant like the others
  {id: 'moonmelon', name: 'Moonmelon', seed: 60, sell: 120, grow: 110, food: 5, unlock: 0, lvl: 1, xp: 14, rare: true, desc: 'A round silver-green melon that ripens by moonlight.', art: ['crops8', 8, 3, 6]},
  {id: 'skyplum',   name: 'Skyplum',   seed: 90, sell: 170, grow: 140, food: 6, unlock: 0, lvl: 1, xp: 20, rare: true, desc: 'A blue plum so light it seems to float on its vine.', art: ['crops8', 8, 3, 7]},
].map(c => ({...c, ...CROP_LABELS[c.id]}));
// ---- the 42 plants of the beta roster (plan: claude_PLANTS_PLAN.md), all numbers from ONE generator ----
// group: shop | woods | flowers | rare. family = the art shape. trait: classic, fast, big, regrows, night, thirsty, dry, bee, pet, key, lucky.
// arg: the mutation id for lucky, the recipe id for key. land: land crops grow only on tilled soil of that land (and show once you own some).
// Net coins per second of one plot (PLOT_YIELD crops sold minus the seed, over the grow time) follows one curve of the level L:
// 0.45 at lvl 1 (Redcap) to 1.1 at lvl 10 (Glowbud), then x1.09 per level. Grow time 30 s at lvl 1, 100 s at lvl 10, 240 s at lvl 44.
// The seed costs 30% of a harvest's gross. Then the trait multiplies: gm = grow time, cm = coins per second (cm is kept on the row as `tm`).
// No trait cuts coins (Binaya, 2026-11-28: "no incentive to get the later crops"); big and thirsty pay 10% more, Regrows is set so its
// whole planting (3 picks) nets about 1.1x. A later non-rare crop always nets at least 1.06x the best of every lower level (see the pass below).
// Rare crops use `tier` as their L. Unlock coins grow x1.5 per level up to lvl 10 (8000 there), x1.22 after.
export const netPerSec = L => L <= 10 ? 0.45 * (1.1 / 0.45) ** ((L - 1) / 9) : 1.1 * 1.09 ** (L - 10);
// Farming XP per second of one plot: 0.2727 at lvl 1 (Redcap) to 0.38 at lvl 10 (Glowbud), then +2% per level. Fast crops get 1.5x.
export const xpPerSec = L => XP_SCALE * (L <= 10 ? 0.2727 * (0.38 / 0.2727) ** ((L - 1) / 9) : 0.38 * 1.02 ** (L - 10));
const XP_SCALE = 0.75;   // pace.mjs: 1.0 made Farm level 44 come 27% sooner (0.92: 32%, the bot is noisy); 0.75 keeps levels 10-44 within 18% of before
export const baseGrow = L => Math.round(L <= 10 ? 30 + (L - 1) * 70 / 9 : 100 + (L - 10) * 140 / 34);
const TRAIT_NUMS = {fast: {gm: 0.5}, big: {gm: 2.5, cm: 1.1}, thirsty: {cm: 1.1, wetMul: 0.5}, regrows: {cm: 0.7 * 1.1 / 1.5}, pet: {foodMul: 2}};   // regrows cm: 3 picks + 2 regrow waits of 40% = 1.8 grow, seed 30%: net = 2.7 G / (1.8 grow) with G = cm gross
export const REGROW_HARVESTS = 3, REGROW_G = 0.6, NIGHT_GROW = 2, DAY_GROW = 0.6, BEE_PER = 0.1, BEE_MAX = 0.4, LUCKY_MUL = 3;
const round2 = x => { const p = 10 ** (Math.max(2, Math.ceil(Math.log10(x + 1))) - 2); return Math.round(x / p) * p; };
// xp per crop picked from the XP rate: a plot gives PLOT_YIELD crops per pick; Regrows picks 3 times in 1.8 grow times. Halves only.
const xpFor = (L, grow, trait) => Math.max(0.5, Math.round(xpPerSec(L) * (trait === 'fast' ? 1.5 : 1) * grow * (trait === 'regrows' ? 1.8 / 3 : 1) / PLOT_YIELD * 2) / 2);
function cropRow({id, name, group, family, trait, arg = null, lvl = 1, tier, need = null, desc, row}) {
  const L = tier ?? lvl, T = TRAIT_NUMS[trait] || {}, cm = T.cm ?? 1, rare = group === 'rare';
  const grow = Math.max(trait === 'fast' ? 15 : 1, Math.round(baseGrow(L) * (T.gm ?? 1)));
  const gross = netPerSec(L) * cm * grow / 0.7;
  const food = Math.round(L <= 10 ? 1 + 3 * (L - 1) / 9 : 4 + (L - 10) * 0.15) * (T.foodMul ?? 1);
  const c = {id, name, group, family, trait, arg, seed: Math.round(gross * 0.3), sell: Math.max(1, Math.round(gross / PLOT_YIELD)), grow, food,
    unlock: rare ? 0 : round2(8000 * (L <= 10 ? 1.5 : 1.22) ** (L - 10)), lvl: rare ? 1 : lvl, xp: xpFor(L, grow, trait),
    tm: cm, desc, art: ['crops8', 8, 3, row]};
  if (rare) c.rare = true; if (rare) c.tier = L; if (need) c.need = need;
  if (T.wetMul) c.wetMul = T.wetMul; if (trait === 'dry') c.dry = true; if (trait === 'regrows') c.regrow = REGROW_HARVESTS;
  if (trait === 'night') c.night = true; if (trait === 'bee') c.bee = true;
  return c;
}
const ROSTER = [
  {id: 'dewpea', name: 'Dewpea', group: 'shop', family: 'vine', trait: 'fast', lvl: 3, desc: 'Pale pods with dew-blue tips that fill out in a few seconds.'},
  {id: 'clover', name: 'Honeyclover', group: 'shop', family: 'bell', trait: 'bee', lvl: 5, desc: 'White-pink clover heads with a honey centre that bees cannot resist.'},
  {id: 'puffcorn', name: 'Puffcorn', group: 'shop', family: 'stalk', trait: 'regrows', lvl: 6, desc: 'A cream cob that puffs up white, and grows back after you pick it.'},
  {id: 'mossbean', name: 'Mossbean', group: 'shop', family: 'vine', trait: 'pet', lvl: 8, desc: 'Soft mossy beans on a brown stem. Pets gobble them up.'},
  {id: 'inkcap', name: 'Inkcap', group: 'shop', family: 'cap', trait: 'night', lvl: 9, desc: 'A tall grey-violet cap with an ink-black rim that grows best in the dark.'},
  {id: 'pebblepot', name: 'Pebble potato', group: 'shop', family: 'root', trait: 'dry', lvl: 11, desc: 'A dusty grey-tan tuber that never asks for a drink.'},
  {id: 'fizzberry', name: 'Fizzberry', group: 'shop', family: 'vine', trait: 'thirsty', lvl: 12, desc: 'Bright cyan berries that fizz on the tongue and drink water fast.'},
  {id: 'lanternfig', name: 'Lantern fig', group: 'shop', family: 'bud', trait: 'lucky', arg: 'golden', lvl: 13, desc: 'An orange papery pod that glows like a lantern and often turns golden.'},
  {id: 'butterleek', name: 'Butterleek', group: 'shop', family: 'stalk', trait: 'key', arg: 'leeksoup', lvl: 15, desc: 'A pale yellow leek with soft green flags. The cook needs it for Leek soup.'},
  {id: 'snowcap', name: 'Snowcap', group: 'shop', family: 'cap', trait: 'big', lvl: 16, desc: 'A wide white cap with ice-blue gills, slow to grow and worth the wait.'},
  {id: 'spiralgourd', name: 'Spiral gourd', group: 'shop', family: 'gourd', trait: 'regrows', lvl: 17, desc: 'A green gourd with a cream spiral that keeps on giving.'},
  {id: 'bramblerose', name: 'Bramble rose', group: 'shop', family: 'bell', trait: 'bee', lvl: 19, desc: 'A deep red bloom on a thorny stem, loved by every bee.'},
  {id: 'thistlecorn', name: 'Thistlecorn', group: 'shop', family: 'stalk', trait: 'fast', lvl: 20, desc: 'A grain stem topped with purple thistle tufts, quick to ripen.'},
  {id: 'starbean', name: 'Starbean', group: 'shop', family: 'vine', trait: 'night', lvl: 21, desc: 'Navy pods full of yellow star seeds that swell under the night sky.'},
  {id: 'emberroot', name: 'Emberroot', group: 'shop', family: 'root', trait: 'key', arg: 'embertonic', lvl: 23, desc: 'A glowing orange-red root that stays warm. The cauldron needs it for Ember tonic.'},
  {id: 'velvetcap', name: 'Velvetcap', group: 'shop', family: 'cap', trait: 'pet', lvl: 24, desc: 'A soft brown-gold cap that pets love to nibble.'},
  {id: 'rainlily', name: 'Rain lily', group: 'shop', family: 'bell', trait: 'thirsty', lvl: 25, desc: 'A pale blue lily cup that empties almost as fast as you fill it.'},
  {id: 'sandmelon', name: 'Sand melon', group: 'shop', family: 'gourd', trait: 'dry', lvl: 27, desc: 'A sandy yellow melon with faint stripes that grows without any water.'},
  {id: 'luckleaf', name: 'Luckleaf', group: 'shop', family: 'fern', trait: 'lucky', arg: 'twin', lvl: 28, desc: 'Four-lobed emerald leaves that like to come up in pairs.'},
  {id: 'moonradish', name: 'Moon radish', group: 'shop', family: 'root', trait: 'night', lvl: 30, desc: 'A silver-white radish with a lilac top that fattens by moonlight.'},
  {id: 'crystalfern', name: 'Crystal fern', group: 'shop', family: 'fern', trait: 'big', lvl: 31, desc: 'Glassy teal fronds with white glints, slow to grow and valuable.'},
  {id: 'candystalk', name: 'Candystalk', group: 'shop', family: 'stalk', trait: 'key', arg: 'sugardrops', lvl: 33, desc: 'A pink and white striped cane. Sugar drops are made from it.'},
  {id: 'firebell', name: 'Firebell', group: 'shop', family: 'bell', trait: 'fast', lvl: 34, desc: 'A red-orange pepper bell that ripens in a flash.'},
  {id: 'cloudpuff', name: 'Cloudpuff', group: 'shop', family: 'bud', trait: 'regrows', lvl: 36, desc: 'A white cotton puff on a grey stem that grows back after picking.'},
  {id: 'goldgourd', name: 'Gold gourd', group: 'shop', family: 'gourd', trait: 'lucky', arg: 'golden', lvl: 38, desc: 'A warm gold gourd with a green crown that is often golden inside.'},
  {id: 'thunderbloom', name: 'Thunderbloom', group: 'shop', family: 'bud', trait: 'thirsty', lvl: 40, desc: 'A violet bud with a yellow zigzag that crackles when it is dry.'},
  {id: 'frostberry', name: 'Frostberry', group: 'shop', family: 'vine', trait: 'pet', lvl: 42, desc: 'Frosted pale-blue berry clusters that every pet begs for.'},
  {id: 'kingcap', name: 'Kingcap', group: 'shop', family: 'cap', trait: 'big', lvl: 44, desc: 'A huge crimson cap with a gold crown ring, the pride of the patch.'},
  {id: 'shadeshroom', name: 'Shadeshroom', group: 'woods', family: 'cap', trait: 'night', lvl: 10, need: 'shade', desc: 'A dark teal cap with glowing green spots from the mossy woods.'},
  {id: 'mossmelon', name: 'Moss melon', group: 'woods', family: 'gourd', trait: 'thirsty', lvl: 14, need: 'shade', desc: 'A furry moss-green melon that soaks up every drop.'},
  {id: 'owlfern', name: 'Owlfern', group: 'woods', family: 'fern', trait: 'regrows', lvl: 18, need: 'shade', desc: 'Brown-green fronds with owl-eye spots that unfurl again and again.'},
  {id: 'truffleroot', name: 'Truffle root', group: 'woods', family: 'root', trait: 'big', lvl: 22, need: 'shade', desc: 'A knobbly dark tuber that takes a long time and sells high.'},
  {id: 'rainbowbell', name: 'Rainbow bell', group: 'flowers', family: 'bell', trait: 'bee', lvl: 24, need: 'bloom', desc: 'A bell with banded pastel petals that the bees follow.'},
  {id: 'petalpea', name: 'Petal pea', group: 'flowers', family: 'vine', trait: 'fast', lvl: 29, need: 'bloom', desc: 'Pink sweet-pea flowers and pods that come up fast.'},
  {id: 'sunwheel', name: 'Sunwheel', group: 'flowers', family: 'stalk', trait: 'big', lvl: 35, need: 'bloom', desc: 'A tall sunflower with gold petals that turns slowly with the day.'},
  {id: 'nectarbud', name: 'Nectar bud', group: 'flowers', family: 'bud', trait: 'lucky', arg: 'sweet', lvl: 41, need: 'bloom', desc: 'A peach bud dripping with nectar that often makes sweet treats.'},
  {id: 'wyrmfruit', name: 'Wyrmfruit', group: 'rare', family: 'gourd', trait: 'big', tier: 30, desc: 'A magenta scaly fruit with green tips, warm like a sleeping dragon.'},
  {id: 'phoenixbell', name: 'Phoenix bell', group: 'rare', family: 'bell', trait: 'lucky', arg: 'golden', tier: 34, desc: 'A flame-gold bell with red edges that rings with embers.'},
  {id: 'prismcorn', name: 'Prism corn', group: 'rare', family: 'stalk', trait: 'regrows', tier: 26, desc: 'A cob of rainbow kernels that grows back after it is picked.'},
  {id: 'auroracap', name: 'Aurora cap', group: 'rare', family: 'cap', trait: 'night', tier: 22, desc: 'A cap that glows from green to violet like the northern sky.'},
  {id: 'gemroot', name: 'Gem root', group: 'rare', family: 'root', trait: 'dry', tier: 40, desc: 'A root with blue crystal facets that needs no water at all.'},
  {id: 'wispbloom', name: 'Wispbloom', group: 'rare', family: 'bud', trait: 'pet', tier: 46, desc: 'A pale ghost-blue bud with a wisp tail that pets chase.'},
].map((r, i) => cropRow({...r, row: 8 + i}));
CROPS.push(...ROSTER);
// Classic crops (the first 6; Redcap, Curlfern, Moonmelon and Skyplum stay as they were): Sunbell, Plumcap and Coralroot are retuned to the curve
// (sell only); every classic but Redcap takes its XP from the rate.
for (const [id, sell] of [['sunbell', 12], ['plum', 21], ['coral', 41]]) CROPS.find(c => c.id === id).sell = sell;
for (const id of ['fern', 'sunbell', 'plum', 'coral', 'glowbud']) { const c = CROPS.find(x => x.id === id); c.xp = xpFor(c.lvl, c.grow, null); }
// Guarantee: each non-rare crop nets at least 1.06x the best net of every lower level; if not, raise its gross (seed and sell together;
// a classic keeps its seed and only its sell rises) until it does. Same-level crops may tie.
export const cropNet = c => c.regrow ? (c.sell * PLOT_YIELD * c.regrow - c.seed) / (c.grow * (1 + 0.4 * (c.regrow - 1))) : (c.sell * PLOT_YIELD - c.seed) / c.grow;
{
  const list = CROPS.filter(c => !c.rare).sort((a, b) => a.lvl - b.lvl); let best = 0, levelBest = 0, lastL = 0;
  for (const c of list) {
    if (c.lvl !== lastL) { best = Math.max(best, levelBest); levelBest = 0; lastL = c.lvl; }
    if (best) {
      const gross0 = c.sell * PLOT_YIELD; let k = 1;
      while (cropNet(c) < 1.06 * best) { if (c.tm === undefined) c.sell++; else { k += 0.01; c.sell = Math.max(1, Math.round(gross0 * k / PLOT_YIELD)); c.seed = Math.round(gross0 * k * 0.3); } }
    }
    levelBest = Math.max(levelBest, cropNet(c));
  }
}
// Harvest goals (Binaya, 2026-11-28: "mid game plants require you to have farmed a number of other plants, like Rusty's
// Retirement"): a shop or land plant of Farming level 12 or more also needs lifetime harvests (the Almanac's PICKED count)
// of earlier plants, one plant below level 30 and two from level 30. Early plants, the classic 8 and rare seeds have none.
// c.goal = [[plantId, count], ...]. Never a rare or land plant as a requirement. Changing a row only moves a gate.
export const goalCount = L => {
  const P = [[12, 20], [20, 60], [30, 150], [44, 300]], i = Math.max(1, P.findIndex(p => p[0] >= L)), [a, b] = [P[i - 1], P[i] || P[P.length - 1]];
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
// ---- the orchard (Binaya, 2026-11-28; plan: claude_BEES_PLAN.md): 8 fruit bushes and trees that feed the beehives ----
// They are planted on a tilled plot like crops (unlock + sapling cost), never need water and are never removed by a harvest.
// A plant grows `grow` s to mature (blossoms: it feeds hives), then ripens fruit every `fruitEvery` s; a pick gives PLOT_YIELD fruit
// and starts the timer again. One formula of the tier t = 1..8 makes every number. Item ids: the fruit item has the plant's id;
// the honey ids are in `honey` (tier 1 is the plain `honey` that the recipes use). Art: orchard16.png (plants), orchard8.png (icons).
// bk = Beekeeping level needed (after Farm level `lvl`, the level of 'build:hive'). nectar = what a mature plant gives a hive.
const ORCHARD_BK = [1, 3, 5, 7, 10, 13, 16, 20];
export const ORCHARD = [
  ['dewberry', 'Dewberry bush', 'Dewberries', 'honey', 'Honey', 'A low bush with white blossoms and small blue dewberries.'],
  ['russetapple', 'Russet apple', 'Russet apples', 'blossomhoney', 'Blossom honey', 'A round tree with pink blossoms and red-brown apples.'],
  ['sunpeach', 'Sunpeach', 'Sunpeaches', 'peachhoney', 'Peach honey', 'A tree with soft pink flowers and gold-orange peaches.'],
  ['pearlgrape', 'Pearl grape', 'Pearl grapes', 'grapehoney', 'Grape honey', 'A vine bush hung with bunches of pale green grapes.'],
  ['cherrybell', 'Cherrybell', 'Cherrybells', 'cherryhoney', 'Cherry honey', 'A tree with white blossoms and pairs of dark red cherries.'],
  ['honeylemon', 'Honeylemon', 'Honeylemons', 'citrushoney', 'Citrus honey', 'A glossy tree with sweet white flowers and yellow lemons.'],
  ['starplum', 'Starplum', 'Starplums', 'starhoney', 'Star honey', 'A tree with star-shaped blossoms and violet plums with star spots.'],
  ['moonpear', 'Moonpear', 'Moonpears', 'moonhoney', 'Moon honey', 'A silver tree whose pale pears glow softly.'],
].map(([id, name, fruit, honey, honeyName, desc], i) => {
  const t = i + 1, sell = Math.round(8 * 1.3 ** t);
  return {id, name, fruit, honey, honeyName, desc, group: 'orchard', family: 'orchard', trait: 'orchard', arg: null, orchard: true, dry: true, tm: 1, ord: t,
    lvl: UNLOCKS['build:hive'], bk: ORCHARD_BK[i], grow: 180 + 60 * t, fruitEvery: 80 + 15 * t, sell, food: 2 + t, xp: 8 + 4 * t,
    seed: sell * PLOT_YIELD * 2, unlock: round2(2000 * 1.9 ** i), nectar: 1 + 0.25 * (t - 1), honeyValue: Math.round(12 * 1.35 ** (t - 1)), art: ['orchard8', 8, 0, i]};
});// Sky fish. lvl = Fishing level needed, w = how common, value = coins when caught, xp = Fishing XP.
export const FISH = [
  {id: 'minnow',  name: 'Cloud minnow', lvl: 1,  w: 10, value: 6,  xp: 6,  food: 1, desc: 'A tiny silver fish that drifts along the clouds.', art: ['fish8', 8, 0, 0]},
  {id: 'puffer',  name: 'Puff fish',    lvl: 3,  w: 7,  value: 12, xp: 10, food: 2, desc: 'A round fish that puffs up when startled.', art: ['fish8', 8, 1, 0]},
  {id: 'eel',     name: 'Sky eel',      lvl: 6,  w: 5,  value: 25, xp: 18, food: 3, desc: 'A long, slick eel that rides the sky currents.', art: ['fish8', 8, 2, 0]},
  {id: 'sunray',  name: 'Sunray',       lvl: 10, w: 3,  value: 45, xp: 30, food: 4, desc: 'A flat golden fish that glints like a low sun.', art: ['fish8', 8, 3, 0]},
  {id: 'koi',     name: 'Star koi',     lvl: 14, w: 1,  value: 90, xp: 55, food: 6, desc: 'A deep blue koi with tiny stars on its scales.', art: ['fish8', 8, 4, 0]},
];
export const FISHING = {cast: 7, castVar: 2, treasure: 0.06, treasureCoins: lv => 20 + lv * 6};
// ---------- Plant Mastery (Part 7a, FL12 `sys:mastery`) ----------
// Every plant (the 50 crops and the 8 orchard plants = 58) earns 3 stars from its harvest count (the Almanac's PICKED count). A star needs
// PLOT_YIELD x W[i] / cycle crops, where cycle = the plant's grow time (an orchard plant: its fruit time), clamped to lo..hi and rounded:
// a slow plant needs fewer picks, a fast one more. Star 1: +10% Farming XP from that plant. Star 2: +10% coins. Star 3: a Mastery sign (free
// decor) and a Farming XP lump of `lump` x the plant's XP per crop. The star total pays the MASTERY_MARKS (all are one-time rewards).
export const MASTERY = {xp: 0.10, coin: 0.10, lump: 20, W: [900, 2700, 7200], lo: [10, 30, 80], hi: [150, 450, 1200], seeds: 0.9, pets: 1.1, orderSlots: 1};
const niceCount = n => n < 100 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10;
export const masteryNeeds = c => [0, 1, 2].map(i => niceCount(Math.min(MASTERY.hi[i], Math.max(MASTERY.lo[i], PLOT_YIELD * MASTERY.W[i] / (c.orchard ? c.fruitEvery : c.grow)))));
// star totals that pay out; perk = what stays on once reached (read by sim.js masteryPerk)
export const MASTERY_MARKS = [
  {n: 10,  reward: {coins: 2000},   text: '2,000 coins'},
  {n: 25,  reward: {coins: 6000},   perk: 'seeds',  text: 'Seeds cost 10% less'},
  {n: 50,  reward: {coins: 20000},  perk: 'orders', text: 'One more order slot'},
  {n: 100, reward: {coins: 80000},  perk: 'pets',   text: 'Pet harvests pay 10% more'},
  {n: 150, reward: {coins: 250000}, perk: 'gold',   text: 'The gold mastery sign'},
  {n: 174, reward: {coins: 1000000}, perk: 'title', text: 'Title: Master Farmer'},
];
export const MASTERY_TITLE = 'Master Farmer';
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
const TRADE_DEF = [
  ['mill', 'cornmeal', 'Cornmeal', [['puffcorn', 3]], 1, 'Coarse yellow meal ground from puffcorn.'],
  ['mill', 'thistleflour', 'Thistle flour', [['thistlecorn', 3]], 1, 'Fine purple-grey flour from thistlecorn.'],
  ['mill', 'potatostarch', 'Potato starch', [['pebblepot', 3]], 2, 'Silky white starch from pebble potatoes.'],
  ['mill', 'canesugar', 'Cane sugar', [['candystalk', 3]], 2, 'Pink-white sugar crushed from candystalk. Jams and cordials need it.'],
  ['mill', 'sunseedmeal', 'Sunseed meal', [['sunwheel', 3]], 3, 'Rich golden meal pressed from sunwheel seeds.'],
  ['mill', 'goldmeal', 'Gold meal', [['goldgourd', 1], ['puffcorn', 2]], 4, 'A shining meal of gold gourd and puffcorn.'],
  ['jamhouse', 'dewberryjam', 'Dewberry jam', [['dewberry', 3], ['canesugar', 1]], 1, 'Deep blue jam boiled with cane sugar.'],
  ['jamhouse', 'applebutter', 'Apple butter', [['russetapple', 3], ['canesugar', 1]], 1, 'Smooth brown butter of russet apples.'],
  ['jamhouse', 'peachpreserve', 'Peach preserve', [['sunpeach', 3], ['canesugar', 1]], 2, 'Golden peach slices set in syrup.'],
  ['jamhouse', 'fizzjam', 'Fizzberry jam', [['fizzberry', 3], ['canesugar', 1]], 3, 'Cyan jam that still fizzes a little.'],
  ['jamhouse', 'frostjelly', 'Frostberry jelly', [['frostberry', 3], ['canesugar', 1]], 4, 'A pale, clear jelly that is cold to the touch.'],
  ['jamhouse', 'plumconserve', 'Plum conserve', [['starplum', 3], ['canesugar', 1]], 5, 'A violet conserve with star-shaped spots.'],
  ['press', 'grapejuice', 'Grape juice', [['pearlgrape', 3]], 1, 'Sweet pale juice from pearl grapes.'],
  ['press', 'cherrycordial', 'Cherry cordial', [['cherrybell', 2], ['canesugar', 1]], 1, 'A dark red cordial in a small bottle.'],
  ['press', 'lemonade', 'Lemonade', [['honeylemon', 2], ['canesugar', 1]], 2, 'Cold lemonade with a honey taste.'],
  ['press', 'sunseedoil', 'Sunseed oil', [['sunwheel', 3]], 3, 'Clear golden oil for the kitchen.'],
  ['press', 'meloncooler', 'Melon cooler', [['sandmelon', 1], ['mossmelon', 1]], 4, 'A green and gold cooler of two melons.'],
  ['press', 'mooncider', 'Moon cider', [['moonpear', 2], ['russetapple', 2]], 5, 'A silver cider that glows a little in the dark.'],
  ['loom', 'cottonthread', 'Cotton thread', [['cloudpuff', 3]], 1, 'Soft white thread spun from cloudpuff.'],
  ['loom', 'fernfiber', 'Fern fiber', [['fern', 3]], 1, 'Green fiber stripped from curlferns.'],
  ['loom', 'rosedye', 'Rose dye', [['bramblerose', 3]], 2, 'A rich red dye from bramble roses.'],
  ['loom', 'inkdye', 'Ink dye', [['inkcap', 3]], 3, 'A violet-black dye from inkcaps.'],
  ['loom', 'basket', 'Woven basket', [['fernfiber', 2], ['wood', 2]], 4, 'A sturdy basket woven from fern fiber.'],
  ['loom', 'quilt', 'Patch quilt', [['cottonthread', 1], ['rosedye', 1], ['inkdye', 1]], 5, 'A warm quilt of thread and both dyes.'],
];
// {id, name, ws, wl, needs: [[id, n]], raw (the inputs' value), value, time, xp, desc, art}
export const TRADE = (() => {
  const price = Object.fromEntries([...CROPS, ...ORCHARD].map(c => [c.id, c.sell])); price.wood = 3;
  const col = {}, out = [];
  for (const [ws, id, name, needs, wl, desc] of TRADE_DEF) {
    const raw = needs.reduce((n, [i, k]) => n + price[i] * k, 0), value = Math.ceil(raw * WS_MULT[ws]);
    price[id] = value; col[ws] = (col[ws] ?? -1) + 1;
    out.push({id, name, ws, wl, needs, raw, value, time: Math.round(20 + 5 * Math.sqrt(raw)), xp: Math.max(4, Math.round(1.5 * Math.sqrt(value))), desc, art: TR(col[ws], WORKSHOP_ORDER.indexOf(ws))});
  }
  return out;
})();
export const TRADE_BY_ID = Object.fromEntries(TRADE.map(g => [g.id, g]));
// ---------- Market wagon (Part 7c) ----------
// 3 contracts of 2-3 lines (trade goods you can make, and a crop), each open `time` s of game time. It pays `pay` x the lines' full value in coins,
// Farming XP of `xp` x the XP the current Farm level takes (x lines / 2.5), and from Farm level `sys:prizes` sometimes a prize (`prize` chance; before that only an upgrade part). Golden contracts
// (Farm level `sys:gold`, 1 in 5) pay x1.5 more and always carry a prize. A new contract appears `gap` s after one ends.
export const WAGON = {slots: 3, time: [1800, 3600], gap: 120, pay: 1.5, xp: 0.05, prize: 0.3, goldChance: 0.2, goldMul: 1.5, target: fl => 120 + 14 * fl};
// prizes: a rare seed (a rare crop you do not have), a free decor building, or an upgrade part (planks and bricks for the workshops)
export const WAGON_DECOR = ['fpot', 'gnome', 'birdbath', 'sundial', 'topiary', 'arch'];
export const WAGON_PARTS = [{plank: 8, brick: 6}, {plank: 12, brick: 10}, {plank: 20, brick: 16}];

// Station recipes. Every station (feed pot, workbench, cauldron) works the same way: haulers reserve the whole recipe
// from storage, carry it in, the station works for `time` s and gives `out`:
//   {food: n}  pet food = 1.5 x the ingredients' food values (rounded down) + n (feed pots); `mixed: m` = m more for 3 different crops
//   {items: {id: n}}  into storage      {tool: [tool, tier]}  a tool tier, made once (the bench then stops)
// needs: [{id, n}] a certain item, or [{kind, n}] any item of a kind. Ids are saved: never rename one.
export const RECIPES = {
  petfood: {name: 'Pet food', station: 'cooking', lvl: 1, needs: [{kind: 'crop', n: 3}], time: 20, out: {food: 1}, mixed: 2, xp: 8,
            blurb: 'Any 3 crops. Food = 1.5 x their food values + 1, and 2 more for 3 different crops.'},
  stew:    {name: 'Fish stew', station: 'cooking', lvl: 3, needs: [{kind: 'fish', n: 1}, {kind: 'crop', n: 2}], time: 25, out: {food: 3}, xp: 18,
            blurb: '1 fish and 2 crops. Food = 1.5 x their food values + 3.'},
  mash:    {name: 'Berry mash', station: 'cooking', lvl: 2, needs: [{id: 'berry', n: 2}, {kind: 'crop', n: 1}], time: 18, out: {food: 2}, xp: 10,
            blurb: '2 berries and a crop. Food = 1.5 x their food values + 2.'},
  glaze:   {name: 'Honey glaze', station: 'cooking', lvl: 4, needs: [{id: 'honey', n: 1}, {kind: 'fish', n: 1}, {kind: 'crop', n: 1}], time: 25, out: {food: 5}, xp: 20,
            blurb: 'Honey, a fish and a crop. Food = 1.5 x their food values + 5.'},
  forest:  {name: 'Forest stew', station: 'cooking', lvl: 6, needs: [{kind: 'fungus', n: 1}, {kind: 'fish', n: 1}, {id: 'herb', n: 1}], time: 30, out: {food: 6}, xp: 26,
            blurb: 'A mushroom, a fish and a herb. Food = 1.5 x their food values + 6.'},
  planks:  {name: 'Planks', station: 'crafting', lvl: 1, needs: [{id: 'wood', n: 2}], time: 12, out: {items: {plank: 2}}, xp: 5,
            blurb: '2 wood into 2 planks, for buildings and tools.'},
  candle:  {name: 'Candle', station: 'crafting', lvl: 3, needs: [{id: 'wax', n: 2}], time: 15, out: {items: {candle: 1}}, xp: 10,
            blurb: '2 wax into a candle. Candles sell well and traders ask for them.'},
  fert:    {name: 'Fertilizer', station: 'brewing', lvl: 1, needs: [{kind: 'crop', n: 1}, {id: 'herb', n: 1}], time: 20, out: {items: {fertilizer: 3}}, xp: 6,
            blurb: 'A crop and a herb make 3 fertilizer. A fertilized plot grows crops 30% faster for 3 harvests.'},
  tonic:   {name: 'Grow tonic', station: 'brewing', lvl: 4, needs: [{id: 'berry', n: 1}, {kind: 'fungus', n: 1}, {id: 'herb', n: 1}], time: 30, out: {items: {tonic: 1}}, xp: 14,
            blurb: 'One dose fully grows a crop or a young tree at once.'},
  // ---- Sky Route gear (design section 9). Held items are made at the workbench, brews at the cauldron, trail meals at the feed pot.
  // `ribbons` = a recipe the Ribbon Stall sells first (s.battle.recipes). Ids are saved: never rename one.
  iron_shell:   {name: 'Iron Shell', station: 'crafting', lvl: 3, needs: [{id: 'iron', n: 2}, {id: 'plank', n: 2}], time: 30, out: {items: {iron_shell: 1}}, xp: 16,
                 blurb: 'A pet holds it in battle: Guard +15%.'},
  wind_chime:   {name: 'Wind Chime', station: 'crafting', lvl: 3, needs: [{id: 'copper', n: 2}, {id: 'wood', n: 2}], time: 30, out: {items: {wind_chime: 1}}, xp: 16,
                 blurb: 'A pet holds it in battle: Speed +10%.'},
  clover_pin:   {name: 'Clover Pin', station: 'crafting', lvl: 6, needs: [{id: 'herb', n: 2}, {id: 'gem', n: 1}], time: 40, out: {items: {clover_pin: 1}}, xp: 30, ribbons: 2,
                 blurb: 'A pet holds it in battle: the first weakness hit removes 2 shield pips.'},
  fossil_charm: {name: 'Fossil Charm', station: 'crafting', lvl: 7, needs: [{id: 'fossil', n: 1}, {id: 'wax', n: 1}], time: 45, out: {items: {fossil_charm: 1}}, xp: 34, ribbons: 3,
                 blurb: 'A pet holds it in battle: once per fight it stays up at 1 HP instead of a KO.'},
  brew_heal:    {name: 'Heal Draught', station: 'brewing', lvl: 3, needs: [{id: 'honey', n: 1}, {id: 'herb', n: 1}], time: 25, out: {items: {brew_heal: 1}}, xp: 12,
                 blurb: 'Packed in a Sky Route bag: heals one pet 40%.'},
  brew_pep:     {name: 'Pep Tonic', station: 'brewing', lvl: 4, needs: [{id: 'berry', n: 1}, {id: 'sunbell', n: 1}], time: 25, out: {items: {brew_pep: 1}}, xp: 12,
                 blurb: 'Packed in a Sky Route bag: gives one pet 5 Pep.'},
  brew_cure:    {name: 'Cure Salve', station: 'brewing', lvl: 5, needs: [{id: 'wax', n: 1}, {id: 'herb', n: 1}], time: 25, out: {items: {brew_cure: 1}}, xp: 14,
                 blurb: 'Packed in a Sky Route bag: clears a status from one pet.'},
  brew_flask:   {name: 'Ember Flask', station: 'brewing', lvl: 6, needs: [{id: 'copper', n: 1}, {id: 'glowbud', n: 1}], time: 30, out: {items: {brew_flask: 1}}, xp: 18,
                 blurb: 'Thrown in a Sky Route fight: Fire damage to every foe, and it may Burn.'},
  brew_revive:  {name: 'Revive Brew', station: 'brewing', lvl: 7, needs: [{id: 'glowcap', n: 1}, {id: 'skyplum', n: 1}], time: 35, out: {items: {brew_revive: 1}}, xp: 24,
                 blurb: 'Packed in a Sky Route bag: a knocked-out pet gets up with half its HP.'},
  fish_pie:     {name: 'Fish pie', station: 'cooking', lvl: 4, needs: [{kind: 'fish', n: 1}, {kind: 'crop', n: 2}], time: 30, out: {items: {fish_pie: 1}}, xp: 18,
                 blurb: 'A trail meal for a Sky Route run: every pet has 10% more HP.'},
  plum_tart:    {name: 'Plum tart', station: 'cooking', lvl: 5, needs: [{id: 'plum', n: 2}, {id: 'honey', n: 1}], time: 30, out: {items: {plum_tart: 1}}, xp: 20,
                 blurb: 'A trail meal for a Sky Route run: every pet gains 1 more Pep each turn.'},
  mushroom_soup: {name: 'Mushroom soup', station: 'cooking', lvl: 5, needs: [{kind: 'fungus', n: 2}, {id: 'herb', n: 1}], time: 30, out: {items: {mushroom_soup: 1}}, xp: 20,
                 blurb: 'A trail meal for a Sky Route run: a status lasts 1 turn less.'},
  // key plants (trait 'key'): a recipe that needs the plant by name
  leeksoup:     {name: 'Leek soup', station: 'cooking', lvl: 6, needs: [{id: 'butterleek', n: 2}, {kind: 'fish', n: 1}], time: 30, out: {food: 6}, xp: 26,
                 blurb: '2 butterleeks and a fish. Food = 1.5 x their food values + 6.'},
  sugardrops:   {name: 'Sugar drops', station: 'cooking', lvl: 8, needs: [{id: 'candystalk', n: 2}, {id: 'honey', n: 1}], time: 30, out: {food: 8}, xp: 32,
                 blurb: '2 candystalks and honey. Food = 1.5 x their food values + 8.'},
  embertonic:   {name: 'Ember tonic', station: 'brewing', lvl: 7, needs: [{id: 'emberroot', n: 1}, {id: 'glowcap', n: 1}], time: 35, out: {items: {embertonic: 1}}, xp: 24,
                 blurb: 'Thrown in a Sky Route fight: Fire damage to every foe, stronger than the Ember Flask, and it may Burn.'},
};
// one charm per battle type: wax and an item that fits the type (design section 9.1)
const CHARM_ITEM = {leaf: {id: 'sapling', n: 1}, water: {kind: 'fish', n: 1}, fire: {id: 'copper', n: 2}, ground: {id: 'stone', n: 3}, stone: {id: 'iron', n: 1},
  sky: {id: 'skyplum', n: 1}, steel: {id: 'iron', n: 2}, bug: {id: 'honey', n: 1}, fairy: {id: 'gem', n: 1}, night: {id: 'glowcap', n: 1}};
for (const t of TYPES) RECIPES['charm_' + t] = {name: t[0].toUpperCase() + t.slice(1) + ' Charm', station: 'crafting', lvl: 4, needs: [{id: 'wax', n: 1}, CHARM_ITEM[t]], time: 35,
  out: {items: {['charm_' + t]: 1}}, xp: 22, blurb: 'A pet holds it in battle: ' + t[0].toUpperCase() + t.slice(1) + ' moves +20%.'};
// Tools: everyone uses them, so a better tier helps the farmer and every pet. Tier 0 (wood) is what you start with.
// Made once at a workbench (recipe id `<tool><tier>`, e.g. axe1).
export const TOOLS = {
  hoe:  {name: 'Hoe',  col: 0, about: 'Tilling a plot costs 2 coins less and planting is 15% faster, per tier.'},
  can:  {name: 'Watering can', col: 1, about: '+2 water per fill, per tier.'},
  axe:  {name: 'Axe',  col: 2, about: 'Trees come down with one hit less, per tier.'},
  pick: {name: 'Pickaxe', col: 3, about: 'Rocks break with one hit less, and ore is 4% more likely, per tier.'},
  rod:  {name: 'Fishing rod', col: 4, about: 'Casts are 10% faster and the catch is one Fishing level better, per tier.'},
};
export const TOOL_ORDER = ['hoe', 'can', 'axe', 'pick', 'rod'];
export const TIERS = ['Wood', 'Copper', 'Iron'];
export const toolArt = (tool, tier) => G(TOOLS[tool].col, 3 + tier);
const TIER_NEEDS = [null, [['plank', 3], ['copper', 4]], [['plank', 3], ['iron', 4], ['copper', 2]]];
const TIER_LVL = [0, 2, 6], TIER_TIME = [0, 30, 45], TIER_XP = [0, 20, 45];
for (const t of TOOL_ORDER) for (let k = 1; k < TIERS.length; k++) RECIPES[t + k] = {
  name: TIERS[k] + ' ' + TOOLS[t].name.toLowerCase(), station: 'crafting', lvl: TIER_LVL[k], needs: TIER_NEEDS[k].map(([id, n]) => ({id, n})),
  time: TIER_TIME[k], out: {tool: [t, k]}, xp: TIER_XP[k], blurb: TOOLS[t].about,
};
// Brick (Part 7b): the workshops' upgrades need bricks, so the bench bakes them from stone.
RECIPES.brick = {name: 'Brick', station: 'crafting', lvl: 3, needs: [{id: 'stone', n: 4}], time: 20, out: {items: {brick: 2}}, xp: 8,
                 blurb: '4 stone into 2 bricks. Workshop upgrades need them.'};
// Workshop recipes (ws: true): the id is the good's id; `wl` = the workshop level that opens it. Queued, not set (see sim.js addQueue).
for (const g of TRADE) RECIPES[g.id] = {name: g.name, station: g.ws, ws: true, wl: g.wl, lvl: 1, needs: g.needs.map(([id, n]) => ({id, n})), time: g.time,
  out: {items: {[g.id]: 1}}, xp: g.xp, blurb: g.desc};
export const STATIONS = {cooking: 'pot', crafting: 'bench', brewing: 'cauldron', mill: 'mill', jamhouse: 'jamhouse', press: 'press', loom: 'loom'};   // which building runs which recipes
export const RECIPE_ORDER = Object.keys(RECIPES);
export const recipesFor = kind => RECIPE_ORDER.filter(id => STATIONS[RECIPES[id].station] === kind);
export const WET_FOR = 0.55;
// ---------- grades and mutations (Plant depth, v1.7) ----------
// A plant's grade (crop.q 0..3) is rolled when it is planted: P(Special) = .01 L, P(Rare) = .03 L, P(Uncommon) = .10 L, else Common,
// where L = luck = 1 + .03 x Farming level + fertilized plot + Greenhouse in range + .25 x the grade of the last harvest on that
// plot (kept only while a Seed Shed replants it). A grade that is not open yet counts as the best open one. coin / xp = what a
// harvest pays x. fl = Farm level that opens it (Special needs a Greenhouse in range instead). col = gem and text colour.
export const GRADES = [
  {id: 'common',   name: 'Common',   col: '#d8d4c4', p: 0,    coin: 1,   xp: 1,    fl: 1},
  {id: 'uncommon', name: 'Uncommon', col: '#7bd66b', p: 0.10, coin: 1.5, xp: 1.25, fl: 4},
  {id: 'rare',     name: 'Rare',     col: '#5aa8ff', p: 0.03, coin: 2.5, xp: 1.5,  fl: 8},
  {id: 'special',  name: 'Special',  col: '#ffc94a', p: 0.01, coin: 4,   xp: 2,    fl: 0},
];
// Soil levels per plot (Ledger, Farm level 11): level n -> n+1 costs base x mul^n coins; each level adds luck and harvest coins
export const SOIL = {max: 10, base: 150, mul: 2.5, luck: 0.1, coin: 0.05};
export const LUCK = {perLevel: 0.03, fert: 0.5, lineage: 0.25};
// Mutations: a graded plant has as many slots as its grade (Uncommon 1, Rare 2, Special 3). At 25%, 50% and 75% growth each
// empty slot rolls once: `wet` chance if the plot is watered then, `dry` if not. Then it picks one by weight w (no repeats).
export const MUTATION = {checks: [0.25, 0.5, 0.75], wet: 0.35, dry: 0.15};
export const MUTATIONS = {
  giant:   {name: 'Giant',   w: 4, text: '+1 crop each harvest',          art: G(6, 3)},
  golden:  {name: 'Golden',  w: 2, text: 'Harvest coins x2',              art: G(7, 3)},
  quick:   {name: 'Quick',   w: 4, text: 'Grows 30% faster',              art: G(6, 4)},
  hardy:   {name: 'Hardy',   w: 4, text: 'Water lasts twice as long',     art: G(7, 4)},
  hearty:  {name: 'Hearty',  w: 3, text: '+2 pet food each harvest',      art: G(6, 5)},
  glowing: {name: 'Glowing', w: 3, text: 'Farming XP x2',                 art: G(7, 5)},
  sweet:   {name: 'Sweet',   w: 2, text: '+1 Treat each harvest',         art: G(6, 6)},
  twin:    {name: 'Twin',    w: 2, text: 'Regrows to 40% once, no replant', art: G(7, 6)},
};
export const MUTATION_ORDER = Object.keys(MUTATIONS);
export const QUICK_GROW = 1.3, HARDY_WET = 2, TWIN_G = 0.4, GIANT_N = 1, HEARTY_FOOD = 2, GOLDEN_MUL = 2, GLOW_XP = 2;
// crops8 columns: 0 sprout, 1 young, 2 grown, 3 ripe, 4 produce (icon)
// Tall plants (TALL_CROPS, art/lib/tall.py): young, grown and ripe come from crops8t.png, cells 8 px wide x 16 px tall (same row as in crops8).
export const TALL_CROPS = new Set(['puffcorn', 'thistlecorn', 'butterleek', 'candystalk', 'sunwheel', 'prismcorn', 'bramblerose', 'kingcap', 'inkcap', 'thunderbloom']);
// Orchard plants (ORCHARD): columns 0 sapling, 1 young, 2 mature (blossoms), 3 fruiting come from orchard16.png (16 x 24 px, one row per plant); col 4 is the fruit icon (orchard8.png).
export const cropStage = (c, col) => c.orchard ? (col >= 4 ? ['orchard8', 8, 0, c.art[3]] : ['orchard16', 16, Math.min(3, col), c.art[3]]) : [TALL_CROPS.has(c.id) && col >= 1 && col <= 3 ? 'crops8t' : 'crops8', 8, col, c.art[3]];
export const produceArt = c => cropStage(c, 4);
// items8: row 0 eggs, row 1 hatching eggs (same order), row 2 icons
export const EGG_COL = {frog: 0, raccoon: 1, hedgehog: 2, snail: 3, mole: 4, beetle: 5, sparrow: 6, salamander: 7};
export const ICON = {coin: ['items8', 8, 0, 2], food: ['items8', 8, 1, 2], drop: ['items8', 8, 2, 2], seeds: ['items8', 8, 3, 2],
  sign: ['items8', 8, 4, 2], heart: ['items8', 8, 5, 2], star: ['items8', 8, 6, 2]};



// Pet kinds (pets8: adult row, baby = the row below). fav = favourite activity (+30% speed there, and its first job).
// cycles = trips before it must rest and eat. `role` is only read by the version-2 save migration.
export const PET_AFFINITY = 1.3;
export const WORKS = {farming: 'Farming', foraging: 'Foraging', fishing: 'Fishing', mining: 'Mining', hauling: 'Hauling', training: 'Training'};
// the farmer's own works (default order), and every work's label
export const FARMER_WORKS = ['catching', 'farming', 'hauling', 'foraging', 'mining', 'fishing'];
export const WORK_LABELS = {...WORKS, catching: 'Catching'};
// each work's sub-tasks (job ids) in their default order, and their names in the work cards
export const WORK_SUBS = {farming: ['harvest', 'plant', 'water'], foraging: ['chop', 'honey', 'forage'], hauling: ['haul', 'collect'], catching: ['net'], mining: ['mine', 'quarry'], fishing: ['fish'], training: ['train']};
export const SUB_LABELS = {harvest: 'Harvest', plant: 'Plant', water: 'Water', chop: 'Chop', honey: 'Honey', forage: 'Forage', haul: 'Haul to storage', collect: 'Collect', net: 'Net', mine: 'Mine', quarry: 'Quarry', fish: 'Fish', train: 'Train'};
export const PETS = {
  frog:     {name: 'Frog',     role: 'water', fav: 'fishing',   cycles: 5, speed: 1.1, cap: 4, capStep: 2, art: ['pets8', 8, 0, 0],
             egg: {coins: 40, food: 10},  blurb: 'Loves fishing. Can also water, harvest and replant (with a Seed Shed), or haul.'},
  raccoon:  {name: 'Raccoon',  role: 'harvest', fav: 'hauling', cycles: 6, speed: 1.2, cap: 1, capStep: 1, art: ['pets8', 8, 0, 2],
             egg: {coins: 70, food: 15},  blurb: 'Quick and nimble. Loves hauling to pots, benches and the board.'},
  hedgehog: {name: 'Hedgehog', role: 'haul', fav: 'farming',    cycles: 4, speed: 1.0, cap: 1, capStep: 1, art: ['pets8', 8, 0, 4],
             egg: {coins: 110, food: 20}, blurb: 'Loves farming: waters and harvests (replants once you have a Seed Shed).'},
  snail:    {name: 'Snail',    role: 'plant', fav: 'farming',   cycles: 4, speed: 0.7, cap: 2, capStep: 1, art: ['pets8', 8, 0, 6],
             egg: {coins: 300, food: 50}, blurb: 'Slow but steady. Loves farming.'},
  // found: their eggs are only sold once one has been found on an expedition, or at the skill level in `found`
  mole:     {name: 'Mole',     role: null, fav: 'mining',     cycles: 5, speed: 1.0, cap: 2, capStep: 1, art: ['pets8', 8, 0, 8],
             egg: {coins: 400, food: 60}, found: ['mining', 10], blurb: 'Loves mining: breaks marked rocks for stone and ore.'},
  beetle:   {name: 'Beetle',   role: null, fav: 'foraging',   cycles: 7, speed: 0.9, cap: 3, capStep: 1, art: ['pets8', 8, 0, 10],
             egg: {coins: 450, food: 70}, found: ['brewing', 6], blurb: 'Strong and tireless. Loves foraging: picks bushes and chops marked trees.'},
};
// The Sky and Fire egg pets (Sky Routes phase 4). They are in PETS only while PHASE4 is on (route-data.js). Their eggs are sold once the badge
// is owned (`badge`, read by sim.js eggLocked). Art: pets8 adult rows 12 and 14, the baby row below; egg colours: items8 cols 6 and 7.
const BADGE_PETS = {
  sparrow:    {name: 'Sparrow',    role: null, fav: 'hauling', cycles: 5, speed: 1.25, cap: 2, capStep: 1, art: ['pets8', 8, 0, 12],
               egg: {coins: 600, food: 90}, badge: 'sprout', blurb: 'Loves hauling. A quick little flier that hums on long trips.'},
  salamander: {name: 'Salamander', role: null, fav: 'mining',  cycles: 6, speed: 1.05, cap: 3, capStep: 1, art: ['pets8', 8, 0, 14],
               egg: {coins: 700, food: 100}, badge: 'kiln', blurb: 'Loves mining. Its warm paws crack rocks and it naps on sunny stones.'},
};
onPhase4(on => { for (const k in BADGE_PETS) { if (on) PETS[k] = BADGE_PETS[k]; else delete PETS[k]; } });
// Pet levels: pets learn by working (1 XP a finished trip), on expeditions (`trip`) and faster at the Training yard
// (a 6 s session gives `yard` XP and counts as a trip, so they tire and eat as when working).
export const PET_LV = {max: 20, badgeCap: 5, xp: L => 5 + 3 * L, speed: 0.02, yard: 2, yardTime: 6, trip: 5,
  perks: [[5, 'Big pockets: carries 1 more'], [10, 'Light eater: 1 less food per rest'], [15, 'Tireless: 2 more trips before resting'], [20, 'Star: 10% faster']]};
export const EGG_GROWTH = 1.6;      // each extra egg of the same kind costs this much more
export const HATCH_TIME = 12;
export const BABY_TRIPS = 8;        // trips before a baby grows up
export const BABY_SPEED = 0.6;
export const REST_TIME = 16;

export const TRAIN = {max: 5, coins: lv => Math.round(60 * Math.pow(1.7, lv)), food: lv => 10 + 6 * lv, speedStep: 0.25};

export const FARMER = {speed: 1.7, water: 4, carry: 2, art: ['farmer8', 8, 0, 0]};
export const HIT_TIME = 0.55;      // seconds per axe or pick hit


export const FOOD_PRICE = 2;              // coins per pet food when you sell it

export const START = {coins: 30, food: 6};
// Time rule: progress only while the game runs (front or background tab). A tick catches up at most this many
// seconds of real time; longer gaps (computer asleep, frozen tab) don't count. Loading a save adds no time.
export const MAX_GAP = 300;

// pet names (v1.29.1: 24 -> 161, at most 7 letters to fit the name column, and a new pet skips names another pet already has; the first 24 keep their order)
export const PET_NAMES = ['Pip', 'Moss', 'Bean', 'Tuft', 'Nib', 'Clover', 'Dot', 'Puddle', 'Fig', 'Sprout', 'Bramble',
  'Pebble', 'Mochi', 'Wren', 'Juniper', 'Toffee', 'Biscuit', 'Thistle', 'Olive', 'Pickle', 'Button', 'Maple', 'Sage',
  'Kip', 'Acorn', 'Alder', 'Almond', 'Amber', 'Apricot', 'Aster', 'Basil', 'Beetle', 'Berry', 'Birch', 'Blossom',
  'Bonbon', 'Bracken', 'Brioche', 'Bubbles', 'Bumble', 'Burdock', 'Cabbage', 'Caper', 'Caramel', 'Cashew', 'Catkin',
  'Cedar', 'Chai', 'Chive', 'Cinder', 'Cobble', 'Cocoa', 'Comfrey', 'Conker', 'Cookie', 'Copper', 'Cricket', 'Crumpet',
  'Cumin', 'Curly', 'Custard', 'Daisy', 'Damson', 'Dewdrop', 'Dill', 'Doodle', 'Ember', 'Fennel', 'Fern', 'Fidget',
  'Flint', 'Flopsy', 'Fluff', 'Freckle', 'Fudge', 'Gravy', 'Gumdrop', 'Hazel', 'Heather', 'Hickory', 'Honey', 'Hops',
  'Ivy', 'Jingle', 'Kale', 'Kelp', 'Kettle', 'Kiwi', 'Lark', 'Leek', 'Lentil', 'Lichen', 'Lily', 'Linden', 'Lupin',
  'Mallow', 'Meadow', 'Mint', 'Muffin', 'Mustard', 'Myrtle', 'Nettle', 'Noodle', 'Nugget', 'Nutmeg', 'Oat', 'Oakley',
  'Paprika', 'Parsley', 'Parsnip', 'Peanut', 'Pecan', 'Pepper', 'Petal', 'Plum', 'Pollen', 'Poppy', 'Potato',
  'Praline', 'Pretzel', 'Pudding', 'Pumpkin', 'Quill', 'Quince', 'Radish', 'Raisin', 'Rhubarb', 'Ripple', 'Rosehip',
  'Rowan', 'Rusty', 'Saffron', 'Scone', 'Sesame', 'Skipper', 'Sorrel', 'Sparrow', 'Speckle', 'Sprig', 'Squash',
  'Strudel', 'Sunny', 'Taffy', 'Tansy', 'Tater', 'Teacup', 'Thimble', 'Thyme', 'Tinker', 'Truffle', 'Tulip', 'Turnip',
  'Twig', 'Waffle', 'Walnut', 'Whisker', 'Willow', 'Wisp', 'Yarrow', 'Ziggy', 'Zinnia'];

// Every storable thing, by stable id. kind lets recipes ask for "any crop" or "any fungus". food = its pet food value.
const GOODS = [
  ['wood', 'Wood', 'wood', 3, 0, G(0, 0)], ['plank', 'Plank', 'made', 8, 0, G(1, 0)], ['berry', 'Berry', 'forage', 4, 1, G(2, 0)],
  ['herb', 'Herb', 'forage', 6, 1, G(3, 0)], ['mushroom', 'Mushroom', 'fungus', 7, 2, G(4, 0)], ['glowcap', 'Glowcap', 'fungus', 30, 4, G(5, 0)],
  ['sapling', 'Sapling', 'forage', 10, 0, G(6, 0)],
  ['stone', 'Stone', 'ore', 2, 0, G(0, 1)], ['copper', 'Copper ore', 'ore', 8, 0, G(1, 1)], ['iron', 'Iron ore', 'ore', 16, 0, G(2, 1)],
  ['gem', 'Gem', 'gem', 60, 0, G(3, 1)], ['fossil', 'Fossil', 'gem', 45, 0, G(4, 1)],
  ['fertilizer', 'Fertilizer', 'brew', 6, 0, G(0, 2)], ['tonic', 'Grow tonic', 'brew', 25, 0, G(1, 2)],
  ['treat', 'Treat', 'treat', 14, 2, G(7, 0)], ['honey', 'Honey', 'bee', 12, 2, G(4, 2)], ['wax', 'Wax', 'bee', 10, 0, G(5, 2)], ['candle', 'Candle', 'made', 40, 0, G(6, 2)],
  ['brick', 'Brick', 'made', 14, 0, G(6, 1)],
  // Sky Route gear (v1.17). Icons: goods8 rows 8-10 (BATTLE_CELL).
  // brews and trail meals (the run effects live in route-data.js BREW_ITEMS / MEALS)
  ['brew_heal', 'Heal Draught', 'brew', 30, 0, GB('brew_heal')], ['brew_pep', 'Pep Tonic', 'brew', 30, 0, GB('brew_pep')], ['brew_cure', 'Cure Salve', 'brew', 28, 0, GB('brew_cure')],
  ['brew_flask', 'Ember Flask', 'brew', 45, 0, GB('brew_flask')], ['embertonic', 'Ember tonic', 'brew', 80, 0, GB('brew_flask')],   // embertonic: the run effect still needs a BREW_ITEMS entry in route-data.js; it borrows the flask icon
['brew_revive', 'Revive Brew', 'brew', 70, 0, GB('brew_revive')],
  ['fish_pie', 'Fish pie', 'meal', 50, 0, GB('fish_pie')], ['plum_tart', 'Plum tart', 'meal', 50, 0, GB('plum_tart')], ['mushroom_soup', 'Mushroom soup', 'meal', 50, 0, GB('mushroom_soup')],
  // held items: the ids are the HELD table of battle-data.js (a held crop is the crop item itself)
  ...Object.entries(HELD).filter(([id]) => !['plum', 'berry'].includes(id)).map(([id, h]) => [id, h.name, 'gear', h.charm ? 70 : 90, 0, BATTLE_CELL[id] ? GB(id) : G(h.charm ? 3 : 4, 1)]),
];
export const ITEMS = Object.fromEntries([
  ...CROPS.map(c => [c.id, {id: c.id, name: c.name, kind: 'crop', value: c.sell, food: c.food, rare: !!c.rare, art: ['crops8', 8, 4, c.art[3]]}]),
  // orchard fruit (item id = plant id, art orchard8 col 0) and the 7 new honeys (kind 'bee', art orchard8 col 1; `honey` itself is tier 1 and keeps its goods8 icon)
  ...ORCHARD.map(c => [c.id, {id: c.id, name: c.fruit, kind: 'crop', value: c.sell, food: c.food, rare: false, art: ['orchard8', 8, 0, c.art[3]]}]),
  ...ORCHARD.slice(1).map(c => [c.honey, {id: c.honey, name: c.honeyName, kind: 'bee', value: c.honeyValue, food: 2, art: ['orchard8', 8, 1, c.art[3]]}]),
  ...FISH.map(f => [f.id, {id: f.id, name: f.name, kind: 'fish', value: f.value, food: f.food, art: f.art}]),
  ...GOODS.map(([id, name, kind, value, food, art]) => [id, {id, name, kind, value, food, art}]),
  ...TRADE.map(g => [g.id, {id: g.id, name: g.name, kind: 'trade', value: g.value, food: 0, art: g.art}]),
]);
// Storage drawer tabs: every ITEMS kind maps to one (a sim test fails if a kind has none); orchard fruit is kind 'crop' but sits with the honey.
export const ITEM_TABS = [['crops', 'CROPS'], ['orchard', 'ORCHARD'], ['goods', 'GOODS'], ['mat', 'MATERIALS'], ['catch', 'CATCH'], ['other', 'OTHER']];
export const ITEM_TAB_OF_KIND = {crop: 'crops', bee: 'orchard', trade: 'goods', meal: 'goods', treat: 'goods', brew: 'goods', wood: 'mat', made: 'mat', ore: 'mat', gem: 'mat', fish: 'catch', forage: 'catch', fungus: 'catch', gear: 'other'};
const ORCHARD_IDS = new Set(ORCHARD.map(c => c.id));
export const itemTab = id => ORCHARD_IDS.has(id) ? 'orchard' : ITEM_TAB_OF_KIND[ITEMS[id] && ITEMS[id].kind] || 'other';
export const SELL_RATE = 0.5;   // stored items sell for half: you already got their full value when they were picked
// Items that act on the world from the Plant tab.
export const USES = {
  fertilizer: {name: 'Fertilizer', about: 'Dark, crumbly compost. A fertilized plot grows crops 30% faster for its next 3 harvests.', fert: 3, boost: 1.3},
  tonic:      {name: 'Grow tonic', about: 'A bright green brew. One dose fully grows a crop or a young tree at once.'},
  sapling:    {name: 'Sapling', about: 'A young tree in a ball of soil. It grows up in 2.5 minutes, and workers chop it once it is marked.'},
};
// One line about each stored thing: what it is. Crops and fish bring their own.
export const ITEM_DESC = {
  ...Object.fromEntries(CROPS.map(c => [c.id, c.desc])), ...Object.fromEntries(FISH.map(f => [f.id, f.desc])),
  ...Object.fromEntries(ORCHARD.map(c => [c.id, `Fruit of the ${c.name.toLowerCase()}.`])),
  ...Object.fromEntries(ORCHARD.slice(1).map(c => [c.honey, `Honey the bees make from the ${c.name.toLowerCase()}. It sells for more than plain honey.`])),
  ...Object.fromEntries(TRADE.map(g => [g.id, g.desc])),
  brick: 'A fired clay brick baked from stone. Workshop upgrades need them.',
  wood: 'Rough logs from the farm trees, still smelling of sap.',
  plank: 'Smooth boards sawn at the Workbench. Buildings and better tools are made of them.',
  berry: 'A small sweet berry from the bushes. Berry mash is made from it.',
  herb: 'A bundle of green leaves with a sharp smell. Stews and brews take it.',
  mushroom: 'A firm mushroom with a woody smell.',
  glowcap: 'A rare mushroom that gives off a faint blue light.',
  sapling: 'A young tree in a ball of soil, ready for the ground.',
  stone: 'Grey stone broken out of rocks. Some buildings are made of it.',
  copper: 'Orange-brown ore with a green crust. Better tools are made with it.',
  iron: 'Heavy dark ore. Iron tools are made from it.',
  gem: 'A cut stone that throws coloured light. Worth a lot.',
  fossil: 'A curl of ancient shell set in stone.',
  fertilizer: 'Dark, crumbly compost brewed from crops and herbs.',
  tonic: 'A bright green brew that brings a plant to full size.',
  treat: 'A small snack that perks a pet up at mealtime.',
  honey: 'Golden honey, thick and slow, from the hives.',
  wax: 'Pale wax from the combs. Candles are made from it.',
  candle: 'A slim candle with a warm light. It sells well and traders ask for it.',
  brew_heal: 'A warm honey draught. It mends a tired pet in a fight.',
  brew_pep: 'A fizzy tonic that puts the spring back in a pet.',
  brew_cure: 'A waxy herb salve that soothes burns, stings and sleepy spells.',
  brew_flask: 'A copper flask of glowing syrup. It bursts in a fiery splash when thrown.',
  brew_revive: 'A rare brew of glowcap and skyplum. It gets a fallen pet back on its paws.',
  embertonic: 'A hot orange brew of emberroot and glowcap. It bursts into a fierce fire when thrown.',
  fish_pie: 'A crusty pie full of fish and vegetables. A hearty start for a long trail.',
  plum_tart: 'A sticky tart of plumcaps and honey. Pets feel bouncy after a bite.',
  mushroom_soup: 'A thick, earthy soup. It keeps a pet steady against nasty spells.',
  iron_shell: 'A small iron plate on a cord. A pet that wears it shrugs off hits.',
  wind_chime: 'A little copper chime. It rings and the wearer feels light on its feet.',
  clover_pin: 'A tiny pin with a green stone. It helps a pet crack a tough shell.',
  fossil_charm: 'An old shell in a wax setting. It lends a pet one last stubborn stand.',
  ...Object.fromEntries(TYPES.map(t => ['charm_' + t, 'A wax-sealed charm that makes a pet\'s ' + t + ' moves hit harder.'])),
};

// ---------- task board ----------
// Orders ask for something you have made before. n grows with Farm level; the reward is about `pay` x its value.
export const ORDERS = {slots: 3, every: 60, pay: 1.8, xp: 0.6, bonus: 0.2, n: fl => 4 + Math.floor(fl / 4),
  bonusItems: [['food', 6], ['sapling', 2], ['fertilizer', 3], ['tonic', 1]]};

// ---------- expeditions ----------
// fl = Farm level needed; time in s (the game must be running); food per pet. loot: [item id, weight, count range];
// special loot: 'seed:<crop>' (unlocks a rare crop), 'egg:<pet>' (a free egg and the pet in the Hatchery), 'coins'.
// Each pet rolls `rolls` times, +1 every 5 pet levels.
export const EXPEDITIONS = {
  grove:  {name: 'Drifting grove', fl: 19, time: 180, food: 4, rolls: 3, loot: [['wood', 6, [3, 6]], ['sapling', 3, [1, 2]], ['berry', 5, [2, 5]],
           ['herb', 4, [1, 3]], ['glowcap', 1, [1, 1]], ['seed:moonmelon', 0.8, [1, 1]], ['seed:auroracap', 0.5, [1, 1]], ['seed:prismcorn', 0.5, [1, 1]], ['seed:wyrmfruit', 0.4, [1, 1]], ['egg:beetle', 0.6, [1, 1]], ['coins', 4, [30, 80]]]},
  quarry: {name: 'Old quarry', fl: 21, time: 360, food: 6, rolls: 3, loot: [['stone', 5, [3, 6]], ['copper', 5, [2, 4]], ['iron', 4, [1, 3]],
           ['gem', 1.5, [1, 1]], ['fossil', 1.5, [1, 1]], ['seed:skyplum', 0.8, [1, 1]], ['seed:phoenixbell', 0.5, [1, 1]], ['seed:gemroot', 0.4, [1, 1]], ['seed:wispbloom', 0.3, [1, 1]], ['egg:mole', 0.8, [1, 1]], ['coins', 3, [60, 140]]]},
};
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
  butterfly: {name: 'Orange butterfly', art: [W(0, 2), W(1, 2)], when: 'day',   near: [['flower', 'fpot'], 4], lvl: 1, w: 5, coins: 15, xp: 8},
  ladybug:   {name: 'Ladybug',          art: [W(4, 2), W(5, 2)], when: 'day',   near: [['bush', 'crop', 'flower'], 3], lvl: 1, w: 4, coins: 12, xp: 6, walk: true},
  bee:       {name: 'Honeybee',         art: [W(6, 2), W(7, 2)], when: 'day',   near: [['orchard'], 4], lvl: 2, w: 4, coins: 18, xp: 9},
  bluefly:   {name: 'Blue butterfly',   art: [W(2, 2), W(3, 2)], when: 'day',   near: [['flower', 'tree'], 3], lvl: 3, w: 3, coins: 25, xp: 12},
  dragonfly: {name: 'Dragonfly',        art: [W(4, 3), W(5, 3)], when: 'day',   near: [['fishpond', 'pond', 'rock'], 5], lvl: 6, w: 2, coins: 40, xp: 18},
  firefly:   {name: 'Firefly',          art: [W(0, 3), W(1, 3)], when: 'night', near: [['crop', 'tree', 'bush'], 4], lvl: 1, w: 5, coins: 20, xp: 10, glow: true},
  moth:      {name: 'Moth',             art: [W(2, 3), W(3, 3)], when: 'night', near: [['tree', 'bush', 'flower', 'lamp'], 5], lvl: 4, w: 3, coins: 30, xp: 14},
};
export const CRITTER_ORDER = Object.keys(CRITTERS);
// max = critters flying at once; every = seconds between new ones; life and hop (seconds between moves) ranges.
export const CATCH = {max: 4, every: 12, life: [50, 90], hop: [4, 9], swing: 0.6, chance: lv => Math.min(0.95, 0.55 + 0.03 * (lv - 1))};
export const FLOWER_COST = 6;
export const CLEAR_COST = {tree: 25, rock: 25};   // coins for the Clear tool to remove a living tree or a rock for good (no wood or stone, nothing grows back)
export const NET_ART = G(5, 3), FLOWER_ART = G(7, 2);   // Tools tab icons   // coins to plant a clump of wild flowers on grass (Tools tab)
