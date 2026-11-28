// The Guide's content (js/guide.js draws it as a book). DATA-DRIVEN: only the explanations are written by hand. Every name, number, unlock
// level and list is read from the data tables (data.js, goals.js, route-data.js, arcade.js) when a page is drawn, so the Guide never
// goes stale. ADD A CHAPTER: one object in CHAPTERS and entries with `ch` set to its id (Mastery and Workshops are examples, a few entries each). ADD AN ENTRY: one object in ENTRIES:
//   {id, ch, title, art, u?: an UNLOCKS id (data.js) | fl?: Farm level, pics: [picture...], body: g => [block...], see?: [entry ids]}
// An entry with `u` or `fl` is a LOCKED page (a lock and the level, no name) until the player reaches that Farm level.
// pics: {sp: [art...], cap} = the game's own sprites at 2 UI pixels per art pixel | {plate: id, cap} = public/guide/<id>.png (made by
//   tools/claude_guide_plates.cjs; a missing file simply hides the picture).
// blocks: a string = a paragraph ([[id]] or [[id|label]] is a link to another entry); {h: 'HEADING'}; {facts: [[label, value, art?]...]};
//   {rows: [{art, name, text}...]}; {tip: 'text'}. g = {s, S, fl (Farm level), lv(skill), have(id), nextFl(), name(unlockId)}.
// No control hints in any text (CLAUDE.md): say what things do, not which key or button to press.
import {CROPS, ORCHARD, FISH, PETS, ICON, produceArt, cropStage, EGG_COL, BUILDINGS, BUILD_ORDER, DECOR_ORDER, UNLOCKS, ITEMS, SKILLS, SKILL_ORDER, PERKS, RECIPES, RECIPE_ORDER,
  STATIONS, WORKS, WORK_LABELS, FARMER, TOOLS, TOOL_ORDER, TIERS, toolArt, USES, EXPEDITIONS, EXPEDITION_ORDER, MAX_CREW, PET_LV, ORES, ROCK_STONE, BUSHES,
  CRITTERS, CRITTER_ORDER, CATCH, CHARM, HIVE, FLOWER_COST, CLEAR_COST, GRADES, MUTATIONS, MUTATION_ORDER, MUTATION, SOIL, MOOD, STATS, STAT_ORDER, TRAITS, TRAIN, PLAY,
  PLOT_YIELD, CHUNK, ROAD, HOE_COST, WET_FOR, REGROW_HARVESTS, REGROW_G, NIGHT_GROW, DAY_GROW, BEE_PER, BEE_MAX, LUCKY_MUL, FARM_XP, MAX_LEVEL, PET_XP, FOOD_PRICE, SELL_RATE, START,
  DAY, HATCH_TIME, BABY_TRIPS, EGG_GROWTH, REST_TIME, FISHING, TREE_YIELD, TREE_STAGE, FEATURES, GOAL_PLANTS, goalCount, baseGrow, ORDERS, FLOWERS, SCATTER, NEEDS, QUARRY, BUSH_PLANT, SAPLING_COST, MASTERY, masteryNeeds, MASTERY_MARKS, MASTERY_TITLE, STAR_ART,
  WORKSHOP_ORDER, WS_MULT, WS_MADE, WS_MAX, wsSlots, wsSpeed, wsUpgrade, TRADE, WAGON, WAGON_DECOR, WAGON_PARTS, BUILD_TABS, ITEM_TABS} from './data.js';
import {GOALS, LOG_PAGES} from './goals.js';
import {CHANGELOG} from './changelog.js';
import {ROUTES, ROUTE_ORDER, RUN, BADGES, BADGE_ORDER, RIBBON_STALL_ORDER} from './route-data.js';
import {ARCADE, ARCADE_BONUS, PRIZES, CABS, playCost} from './arcade.js';
import {TYPES, STRONG, WEAK, STAB, HELD} from './battle-data.js';

// ---------- little helpers ----------
const UIA = {lock: ['ui8', 8, 0, 0], clock: ['ui8', 8, 3, 0], box: ['ui8', 8, 6, 0], star: ['ui8', 8, 7, 0], page: ['ui8', 8, 8, 0], book: ['ui8', 8, 11, 0], mag: ['ui8', 8, 12, 0]};
const SOIL_ART = ['farmenv8', 8, 4, 0], LAND_ART = ['farmenv8', 8, 0, 0], PATH_ART = ['farmenv8', 8, 4, 1];
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const mins = sec => sec >= 90 ? Math.round(sec / 60) + ' minutes' : Math.round(sec) + ' seconds';
const pct = x => Math.round(x * 100) + '%';
const itemName = id => ITEMS[id] ? ITEMS[id].name : id;
const costText = c => [c.coins ? c.coins + ' coins' : '', ...Object.entries(c.items || {}).map(([id, n]) => n + ' ' + itemName(id).toLowerCase())].filter(Boolean).join(', ') || 'Free';
const KIND_WORD = {crop: 'any crop', fish: 'any fish', fungus: 'any mushroom'};
const needText = r => r.needs.map(n => n.kind ? (n.n > 1 ? n.n + ' ' : '') + KIND_WORD[n.kind] : n.n + ' ' + itemName(n.id).toLowerCase()).join(', ');
const outText = r => r.out.food ? 'pet food' : r.out.tool ? TIERS[r.out.tool[1]].toLowerCase() + ' ' + TOOLS[r.out.tool[0]].name.toLowerCase() : Object.entries(r.out.items).map(([id, n]) => n + ' ' + itemName(id).toLowerCase()).join(', ');
const recipeArt = r => r.out.food ? ICON.food : r.out.tool ? toolArt(r.out.tool[0], r.out.tool[1]) : ITEMS[Object.keys(r.out.items)[0]].art;
const TAB_NAME = {skills: 'Skills', farm: 'Build', pets: 'Pets', ledger: 'Ledger', storage: 'Storage', log: 'Journal', crops: 'Plant'};
const TOOL_NAME = {path: 'Path', clear: 'Clear', axe: 'Axe', pick: 'Pickaxe', flower: 'Flowers', net: 'Bug net'};
const SYS_NAME = {grades: 'Plant grades', mutations: 'Mutations', soil: 'Soil levels', mood: 'Pet moods', fun: 'Fun and Social', traits: 'Pet traits', mastery: 'Plant Mastery', prizes: 'Wagon prizes', gold: 'Golden contracts'};
export function unlockName(id) {
  const [k, v] = id.split(':');
  return k === 'tab' ? TAB_NAME[v] + ' tab' : k === 'skill' ? SKILLS[v].name : k === 'build' ? (v === 'land' ? 'Land' : BUILDINGS[v].label) : k === 'tool' ? TOOL_NAME[v] :
    k === 'item' ? USES[v].name : k === 'egg' ? (PETS[v] ? PETS[v].name + ' egg' : v) : k === 'sys' ? SYS_NAME[v] || v : id;
}
const knownCrops = g => CROPS.filter(c => g.s.cropsFound[c.id] || g.s.crops.includes(c.id));
const growth = c => [cropStage(c, 0), cropStage(c, 1), cropStage(c, 2), cropStage(c, 3), produceArt(c)];
const eggArt = k => ['items8', 8, EGG_COL[k], 0];
const petsOpen = g => Object.keys(PETS).filter(k => !UNLOCKS['egg:' + k] || g.fl >= UNLOCKS['egg:' + k]);   // eggs on sale at this Farm level (found-only pets join when found)
const secPerJar = n => HIVE.jar / (HIVE.base + HIVE.per * Math.min(HIVE.flowers, n));

// ---------- chapters (the side tabs and the contents page) ----------
export const CHAPTERS = [
  {id: 'start', name: 'Getting started', art: ICON.sign},
  {id: 'plants', name: 'Plants', art: produceArt(CROPS[0])},
  {id: 'orchard', name: 'Orchard & bees', art: ITEMS.honey.art},
  {id: 'trees', name: 'Trees & forage', art: ITEMS.sapling.art},
  {id: 'pets', name: 'Pets', art: ['items8', 8, 0, 0]},
  {id: 'skills', name: 'Skills & perks', art: UIA.star},
  {id: 'mastery', name: 'Plant Mastery', art: STAR_ART.full},
  {id: 'buildings', name: 'Buildings', art: ITEMS.plank.art},
  {id: 'cooking', name: 'Cooking, crafting & brewing', art: ICON.food},
  {id: 'workshops', name: 'Workshops & the Market Wagon', art: BUILDINGS.mill.art},
  {id: 'mining', name: 'Mining & the Quarry', art: ITEMS.copper.art},
  {id: 'fishing', name: 'Fishing', art: FISH[0].art},
  {id: 'critters', name: 'Critters & the net', art: CRITTERS.butterfly.art[0]},
  {id: 'land', name: 'Land', art: LAND_ART},
  {id: 'orders', name: 'Orders, milestones & Journal', art: UIA.page},
  {id: 'trips', name: 'Expeditions', art: BUILDINGS.balloon.art},
  {id: 'sky', name: 'Sky Route & battles', art: ITEMS.iron_shell.art},
  {id: 'arcade', name: 'Arcade', art: ICON.star},
];

// ---------- hand-written text for the building entries (what it is and its job come from BUILDINGS.blurb) ----------
const HOW = {
  house: ['Everything the workers pick is carried here unless a Crate is closer. The pump out front fills the watering can.', 'You can move the house but never sell it.'],
  crate: ['A second drop-off spot. Workers walk to the nearest one, so a Crate beside your fields saves many steps.', 'Storage has no limit: a Crate holds nothing extra, it only shortens the walk.'],
  well: ['Watering takes a trip to water. With a Well beside the fields, the farmer and the pets refill the can there instead of at the house pump.'],
  pot: ['Haulers bring the whole recipe from storage, the pot cooks it, and the result goes to an out box that a hauler empties. A full box (12) pauses the pot.', 'Pick a recipe on the pot. See [[cooking]] for the recipes.'],
  kennel: ['A tired pet walks to a bed to sleep and eat. Beds raise Comfort, one of the stats that make up a pet\'s mood.'],
  playmat: ['A pet whose Fun is low walks to a mat and plays for a few seconds. Playing fills Fun.'],
  shed: ['With a Seed Shed, a picked plot keeps its crop and your helpers plant it again. Without one, a harvest leaves the plot empty.', 'The shed also keeps the grade of the last harvest, which adds a little luck to the next planting.'],
  nest: ['An egg is laid in a free nest and hatches there. The pet then lives in that nest, so every pet needs its own nest. See [[hatching]].'],
  bench: ['The Workbench saws planks, makes candles and shapes better tools. Haulers bring the wood or wax from storage. See [[crafting]].'],
  fishpond: ['One worker at a time stands on the jetty and casts. Build more ponds for more fishers. See [[ponds]].'],
  board: ['Traders pin orders here. A hauler carries the item to the board when you deliver. See [[orders]].'],
  cauldron: ['The Cauldron brews fertilizer and grow tonic from what you forage and grow. See [[brewing]].'],
  sprinkler: ['It stands on the plot grid and takes one plot space. When any of the 8 plots around it is dry and growing, it waters that plot.'],
  balloon: ['Pets climb in and fly to far islands. The trip takes real game time and costs pet food. See [[trips]].'],
  ring: ['Open its panel to start a Sky Route run: pick a route, up to 3 pets, a bag and a trail meal. The pets leave for the run and step off at the ring when it ends. A trip and a run can be out at the same time. See [[route]].'],
  yard: ['A pet with the Training job practises here. A session is short, counts as a trip and gives more pet XP than normal work. See [[training]].'],
  greenhouse: ['Plots near it get extra luck. Only plots in its range can grow a Special crop. See [[grades]].'],
};

const bld = k => BUILDINGS[k];
const buildFacts = k => {
  const b = bld(k), u = UNLOCKS['build:' + k];
  return [['First one costs', costText(b.cost(0)), ICON.coin], ['Builds itself in', Math.round(b.time(0)) + ' seconds', UIA.clock], ['How many', b.max ? 'Only one' : 'No limit, each costs more', UIA.box],
    ...(u ? [['Opens at', 'Farm level ' + u, UIA.lock]] : []), ['Size', b.fw + ' x ' + b.fd + ' cells']];
};

// ---------- the entries ----------
export const ENTRIES = [];
const E = e => (ENTRIES.push(e), e);

// ===== Getting started =====
E({id: 'farm', ch: 'start', title: 'Your farm', art: FARMER.art, pics: [{plate: 'farm', cap: 'THE FARM AT NOON'}, {sp: [FARMER.art, SOIL_ART, ['crops8', 8, 3, 0]], cap: 'THE FARMER, A PLOT AND A CROP'}],
  body: g => ['Your farm is a small island in the sky. You start with a house, a few plots and a farmer. Later pets join and do most of the work.',
    'Soil comes in plots of 2 by 2 cells. Each plot holds one plant. Workers water it, pick it when it is ripe and carry the harvest to storage. Picked things pay coins at once. See [[money]].',
    'The bottom bar opens the menus. The farm grows with your Farm level, so a new farm shows only a few buttons. See [[level]].',
    {facts: [['You start with', START.coins + ' coins and ' + START.food + ' pet food', ICON.coin], ['Plot size', '2 x 2 cells', SOIL_ART]]},
    {tip: 'The farm runs only while the game is open. A background tab counts. See [[time]].'}], see: ['plant', 'money', 'level']});
E({id: 'money', ch: 'start', title: 'Coins, food & selling', art: ICON.coin, pics: [{sp: [ICON.coin, ICON.food, ICON.seeds, ITEMS.wood.art], cap: 'COINS, PET FOOD, SEEDS AND WOOD'}],
  body: g => ['Coins buy seeds, land and buildings. A picked crop or a caught fish pays its full value at once, and then goes into storage.',
    'Everything in storage has no limit. Selling a stored item later pays ' + pct(SELL_RATE) + ' of its value, because you were already paid when it was picked. Sell from the Storage tab, one or all.',
    'Pet food is its own number beside your coins. Feed pots cook it from crops and fish. Pets eat it when they rest, and it pays for eggs, training and trips. A spare pet food sells for ' + FOOD_PRICE + ' coins.',
    {facts: [['Stored items sell for', pct(SELL_RATE) + ' of their value', UIA.box], ['One pet food sells for', FOOD_PRICE + ' coins', ICON.food]]}], see: ['cooking', 'orders']});
E({id: 'level', ch: 'start', title: 'Farm level & XP', art: UIA.star, pics: [{sp: [UIA.star, UIA.lock], cap: 'A STAR FOR EVERY LEVEL, A LOCK FOR WHAT IS NEXT'}],
  body: g => {
    const have = [], ids = Object.keys(UNLOCKS).filter(id => !/^sys:|^item:|^egg:/.test(id) || true).sort((a, b) => UNLOCKS[a] - UNLOCKS[b]);
    for (const id of ids) if (UNLOCKS[id] <= g.fl && UNLOCKS[id] > 1) have.push(UNLOCKS[id] + '|' + g.name(id));
    const by = {}; for (const h of have) { const [l, n] = h.split('|'); (by[l] = by[l] || []).push(n); }
    const nx = g.nextFl();
    return ['Every skill earns XP. All that XP also fills one bar: the Farm level. The farmer earns full XP; pets earn ' + pct(PET_XP) + '.',
      'A higher Farm level opens new tabs, buildings, tools, pets and land. A new farm shows only what it needs. A level-up card lists what just opened.',
      {facts: [['Your Farm level', String(g.fl), UIA.star], ['Top skill level', String(MAX_LEVEL)]]},
      {h: 'OPENED SO FAR'}, {rows: Object.keys(by).map(l => ({art: UIA.star, name: 'Farm level ' + l, text: by[l].join(', ')}))},
      nx ? 'More opens at Farm level ' + nx + '.' : 'Everything is open.'];
  }, see: ['skills']});
E({id: 'hoe', ch: 'start', title: 'Hoe, plots & paths', art: toolArt('hoe', 0), pics: [{sp: [toolArt('hoe', 0), SOIL_ART, PATH_ART], cap: 'THE HOE, A PLOT AND A PATH'}],
  body: g => ['The hoe turns grass into a plot of soil: 2 by 2 cells for ' + HOE_COST + ' coins. Crop seeds go only on tilled plots. Orchard plants, trees and bushes go on free grass instead. See [[orchard]].',
    'Paths are packed dirt on empty grass. They cost ' + ROAD.cost + ' coins a cell, and everyone walks ' + ROAD.speed + ' times as fast on them. Workers choose a path when it is the quicker way overall.',
    'Better hoes are made at the Workbench. Each tier takes 2 coins off tilling and plants 15% faster. See [[crafting]].',
    {facts: [['Tilling a plot', HOE_COST + ' coins', ICON.coin], ['A path cell', ROAD.cost + ' coins', PATH_ART], ['Walking on a path', 'x' + ROAD.speed + ' speed']]}], see: ['plant', 'clear']});
E({id: 'time', ch: 'start', title: 'Day, night & time', art: UIA.clock, pics: [{plate: 'night', cap: 'THE FARM AT NIGHT'}, {sp: [UIA.clock, CRITTERS.firefly.art[0], CRITTERS.butterfly.art[0]], cap: 'NIGHT AND DAY CRITTERS'}],
  body: g => ['A day lasts ' + DAY / 60 + ' minutes of play, and night is part of it. Some critters come out only at night, some plants grow faster in the dark, and lamps light the farm.',
    'There is no offline progress. The farm works only while the game is open, and a background tab counts. A pause longer than 5 minutes (a sleeping computer) does not count as play time.',
    {facts: [['One day', DAY / 60 + ' minutes', UIA.clock], ['Night plants grow', 'x' + NIGHT_GROW + ' at night', CROPS[0].art]]}], see: ['night', 'critters-list']});
E({id: 'whatsnew', ch: 'start', title: "What's new", art: UIA.page, pics: [{sp: [UIA.page, ICON.star], cap: 'EVERY UPDATE IS WRITTEN DOWN'}],
  body: g => ["The WHAT'S NEW panel lists what changed in every update, newest first. Open it from Settings or from the title menu. A NEW marker shows until you read it after an update.",
    {facts: [['Latest update', 'v' + CHANGELOG[0].v + ' · ' + CHANGELOG[0].title, UIA.page], ['Updates listed', String(CHANGELOG.length)]]}]});
E({id: 'look', ch: 'start', title: 'Look: the magnifier', art: UIA.mag, pics: [{sp: [UIA.mag, FARMER.art, ICON.sign], cap: 'POINT WITH THE MAGNIFIER TO SEE WHAT THINGS ARE'}],
  body: g => ['The LOOK tab in the bottom bar, left of the gear, is a magnifier. While it is in hand, pointing at things in the world shows their popup text: what a plant, a building or a pet is, and what it is doing.',
    'Without the magnifier the world shows no popups, so the farm stays clear. A click with the magnifier works as with no tool: it moves the view or opens a panel, and never paints.',
    {tip: 'Put the magnifier away when you are done and the popups go.'}], see: ['farm']});

// ===== Plants =====
E({id: 'plant', ch: 'plants', title: 'Planting & harvest', art: produceArt(CROPS[0]), pics: [{sp: growth(CROPS[0]), cap: 'SPROUT, YOUNG, GROWN, RIPE, PICKED'}],
  body: g => ['Pick a seed in the Plant tab and put it on a tilled plot. A few crops also need something close by. See [[conditions]]. A seed costs a few coins each time. Unlocking a new kind costs coins once, and needs a Farming level.',
    'Water makes a crop grow. When it is ripe, the farmer or a pet picks it. One pick gives ' + PLOT_YIELD + ' crops: you are paid at once and the crops go to storage. Each crop also gives Farming XP and pet food value.',
    'The first plants grow in seconds. Later plants take minutes and pay far more. With a Seed Shed, the plot keeps its crop and is planted again for you.',
    {facts: [['One pick gives', PLOT_YIELD + ' crops', produceArt(CROPS[0])], ['Plants in the game', String(CROPS.length + ORCHARD.length)]]}], see: ['water', 'seeds', 'conditions', 'b-shed', 'grades']});
E({id: 'seeds', ch: 'plants', title: 'Seeds & where plants come from', art: ICON.seeds, pics: [{sp: [ICON.seeds, ...CROPS.slice(0, 3).map(produceArt)], cap: 'SEEDS GROW THE FIRST CROPS'}],
  body: g => { const n = grp => CROPS.filter(c => c.group === grp).length, nd = k => CROPS.filter(c => c.need === k).length;
    return ['Most plants are sold as seeds in the Plant tab. A plant needs a Farming level and coins to unlock, and later also harvests of earlier plants. See [[goals]].',
      'Shade plants and bloom plants are sold there too, but they only grow where their need is close. See [[conditions]]. Rare seeds cannot be bought: they come from expeditions, the Market Wagon or the Ribbon Stall. Orchard plants open with bees. See [[orchard]].',
      {facts: [['Seed shop plants', String(n('shop')), ICON.seeds], ['Shade plants', String(nd('shade'))], ['Bloom plants', String(nd('bloom'))], ['Rare plants', String(n('rare'))], ['Orchard plants', String(ORCHARD.length), ORCHARD[0].art]]}];
  }, see: ['plant', 'conditions', 'trips', 'orchard']});
E({id: 'conditions', ch: 'plants', title: 'Shade & bloom crops', art: produceArt(CROPS.find(c => c.need === 'shade')), fl: Math.min(...CROPS.filter(c => c.need).map(c => c.lvl)), pics: [{plate: 'woods', cap: 'TREES GIVE SHADE'}, {sp: CROPS.filter(c => c.need).slice(0, 4).map(produceArt), cap: 'SHADE AND BLOOM PLANTS'}],
  body: g => ['Some crops will not grow on a plot until something stands close by. A plot that lacks it cannot be planted with them.',
    {rows: Object.values(NEEDS).map(x => ({art: x === NEEDS.shade ? ITEMS.sapling.art : ITEMS.honey.art, name: x.name + ' crops', text: 'Need ' + x.text}))},
    'Shade comes from a grown tree. Bloom comes from wild flowers, a flower pot, a beehive or a mature orchard plant. A hive and orchard plants near your plots help bloom crops as well as the bees.',
    {h: 'THE CROPS'}, {rows: CROPS.filter(c => c.need).map(c => ({art: produceArt(c), name: g.lv('farming') >= c.lvl ? c.name : '???', text: (g.lv('farming') >= c.lvl ? NEEDS[c.need].name + ' · ' : '') + 'Farming ' + c.lvl}))},
    {tip: 'Plant a sapling beside a plot for shade, or put a flower pot next to it for bloom.'}], see: ['seeds', 'trees', 'flowers', 'hive']});
E({id: 'water', ch: 'plants', title: 'Water & growing', art: ICON.drop, pics: [{sp: [ICON.drop, ...growth(CROPS[1]).slice(0, 4)], cap: 'WATER, THEN GROWTH'}],
  body: g => ['A crop grows only while its soil is wet. A watering lasts about ' + pct(WET_FOR) + ' of the crop\'s grow time, so most crops need ' + Math.ceil(1 / WET_FOR) + ' waterings. A dry plot with a growing crop is watered by the farmer or a pet.',
    'The watering can holds a few waterings and is refilled at the house pump or a Well. A Well near your fields shortens the walk. A Sprinkler waters the plots around it by itself.',
    'Some plants are different. Dry plants never need water, thirsty plants pay more but dry out sooner, and night plants grow faster in the dark. See [[traits]].',
    {facts: [['A watering lasts', pct(WET_FOR) + ' of the grow time', ICON.drop], ['Better can', '+2 water per fill, per tier', toolArt('can', 1)]]}], see: ['b-well', 'b-sprinkler', 'traits']});
E({id: 'grades', ch: 'plants', title: 'Grades', art: ['goods8', 8, 3, 1], u: 'sys:grades', pics: [{sp: [produceArt(CROPS[0]), produceArt(CROPS[0]), produceArt(CROPS[0]), produceArt(CROPS[0])], cap: 'COMMON, UNCOMMON, RARE, SPECIAL'}],
  body: g => ['When you plant a crop it gets a grade by luck. A better grade pays more coins and more XP, and has room for mutations.',
    {rows: GRADES.filter(q => !q.fl || q.fl <= g.fl || q.id === 'special').map(q => ({art: produceArt(CROPS[0]), name: q.name, text: 'Pays x' + q.coin + ' coins and x' + q.xp + ' XP' + (q.id === 'special' ? '. Only plots near a Greenhouse' : q.fl > g.fl ? '' : ''), col: q.col}))},
    'Luck grows with your Farming level. Fertilizer, a Greenhouse in range, soil levels and a good last harvest on the same plot add more.',
    {tip: 'A Seed Shed keeps the grade of the last harvest on a plot, which makes the next grade a little more likely.'}], see: ['mutations', 'b-greenhouse', 'soil', 'brewing']});
E({id: 'mutations', ch: 'plants', title: 'Mutations', art: MUTATIONS.golden.art, u: 'sys:mutations', pics: [{sp: MUTATION_ORDER.map(m => MUTATIONS[m].art), cap: 'THE EIGHT MUTATIONS'}],
  body: g => ['A graded crop has as many mutation slots as its grade: Uncommon 1, Rare 2, Special 3. When the crop is ' + MUTATION.checks.map(pct).join(', ') + ' grown, every empty slot rolls once. The chance is ' + pct(MUTATION.wet) + ' on a wet plot and ' + pct(MUTATION.dry) + ' on a dry one.',
    {rows: MUTATION_ORDER.map(m => ({art: MUTATIONS[m].art, name: MUTATIONS[m].name, text: MUTATIONS[m].text}))},
    'Finding all eight on one plant kind makes that plant sell for a little more. Lucky plants make one mutation ' + LUCKY_MUL + ' times as likely.'], see: ['grades', 'traits']});
E({id: 'soil', ch: 'plants', title: 'Soil levels', art: SOIL_ART, u: 'sys:soil', pics: [{sp: [SOIL_ART, ICON.coin, UIA.star], cap: 'RICHER SOIL, BETTER HARVESTS'}],
  body: g => ['In the Ledger tab you can enrich each plot. Every soil level adds luck and a little more coin from each harvest on that plot.',
    {facts: [['Top level', String(SOIL.max), SOIL_ART], ['Each level adds', '+' + SOIL.luck + ' luck and +' + pct(SOIL.coin) + ' coins', ICON.coin], ['Level 1 costs', SOIL.base + ' coins', ICON.coin], ['Each level costs', 'x' + SOIL.mul + ' more']]},
    'Soil stays with the plot. Put your best plants on your best soil.'], see: ['grades']});
E({id: 'traits', ch: 'plants', title: 'Plant traits', art: ['crops8', 8, 3, 2], pics: [{sp: [CROPS[0].art, CROPS[1].art, CROPS[2].art], cap: 'EVERY PLANT HAS A TRAIT'}],
  body: g => {
    const ex = t => CROPS.find(c => c.trait === t), ratio = t => { const c = ex(t); return c ? (c.grow / baseGrow(c.tier ?? c.lvl)).toFixed(1).replace('.0', '') : ''; };
    const rows = [['fast', 'FAST', 'Grows in about ' + ratio('fast') + ' of the usual time.'], ['big', 'SLOW AND BIG', 'Takes ' + ratio('big') + ' times as long, and pays a little more.'],
      ['regrows', 'REGROWS', 'Stays at ' + pct(REGROW_G) + ' after a pick, for ' + REGROW_HARVESTS + ' picks in all. See [[regrow]].'], ['night', 'NIGHT BLOOM', 'Grows x' + NIGHT_GROW + ' at night and x' + DAY_GROW + ' by day. See [[night]].'],
      ['thirsty', 'THIRSTY', 'Pays a little more, but the water lasts only half as long.'], ['dry', 'DRY', 'Never needs water.'], ['bee', 'BEE FLOWER', 'Hives nearby fill ' + pct(BEE_PER) + ' faster, up to ' + pct(BEE_MAX) + '.'],
      ['pet', 'PET TREAT', 'Gives double pet food.'], ['key', 'INGREDIENT', 'A recipe needs this plant by name.'], ['lucky', 'LUCKY', 'One mutation is ' + LUCKY_MUL + ' times as likely.'], ['classic', 'CLASSIC', 'No trick: it just grows.']];
    return ['Every plant has one trait. The trait is shown on its card in the Plant tab.', {rows: rows.map(([t, n, x]) => { const c = knownCrops(g).find(c => c.trait === t) || ex(t); return {art: c && (knownCrops(g).includes(c) || t === 'classic') ? produceArt(c) : UIA.lock, name: n, text: x}; })}];
  }, see: ['regrow', 'night', 'hive']});
E({id: 'regrow', ch: 'plants', title: 'Regrowing plants', art: ['crops8', 8, 3, 1], pics: [{sp: growth(CROPS[1]).slice(0, 4), cap: 'A REGROWING PLANT STARTS AGAIN HALF GROWN'}],
  body: g => ['A regrowing plant is not pulled out when you pick it. It goes back to ' + pct(REGROW_G) + ' grown and ripens again. This repeats until it has been picked ' + REGROW_HARVESTS + ' times, and then the plot is empty.',
    'The coins from all picks add up to a little more than one normal plant of the same level, with fewer trips to plant seeds.',
    {facts: [['Picks per planting', String(REGROW_HARVESTS), produceArt(CROPS[1])], ['Grown again after a pick', pct(REGROW_G)]]}], see: ['traits', 'b-shed']});
E({id: 'night', ch: 'plants', title: 'Night bloom plants', art: ['crops8', 8, 3, 5], pics: [{plate: 'night', cap: 'NIGHT PLANTS LOVE THE DARK'}],
  body: g => ['Night bloom plants grow x' + NIGHT_GROW + ' as fast at night, and only x' + DAY_GROW + ' by day. A day lasts ' + DAY / 60 + ' minutes, so plan their picking for the morning.',
    'The Night look in Settings makes the dark easier on the eyes. Lamps light the farm but do not change how plants grow.'], see: ['time', 'traits']});
E({id: 'goals', ch: 'plants', title: 'Harvest goals', art: ['crops8', 8, 4, 0], fl: 8, pics: [{sp: [CROPS[3].art, ICON.sign, CROPS[4].art], cap: 'PICK THE EARLIER PLANT TO OPEN THE NEXT'}],
  body: g => ['Plants of Farming level 12 and up also need harvest goals: you must have picked a number of earlier plants. The Journal counts every plant you pick.',
    'Plants below level 30 need one earlier plant. From level 30 they need two. The goal grows with the plant: ' + [12, 20, 30, 44].map(l => goalCount(l)).join(', ') + ' picks for plants of level 12, 20, 30 and 44.',
    {facts: [['Plants with goals', String(Object.keys(GOAL_PLANTS).length), ICON.sign]]},
    'A locked plant card lists its goals with your progress.'], see: ['seeds', 'journal']});

// ===== Orchard & bees =====
E({id: 'orchard', ch: 'orchard', title: 'Orchard plants', art: ORCHARD[0].art, u: 'build:hive', pics: [{plate: 'orchard', cap: 'THE ORCHARD NEXT TO A HIVE'}, {sp: ORCHARD.map(c => cropStage(c, 3)), cap: 'EIGHT FRUIT BUSHES AND TREES'}],
  body: g => ['Orchard plants are fruit bushes and trees. They open with bees. Plant one on free grass: it takes 2 by 2 cells and needs no plot. They never need water.',
    'An orchard plant first grows to maturity and shows blossoms. A mature plant feeds hives nearby. After that it ripens fruit again and again: a worker picks ' + PLOT_YIELD + ' fruit, and a new timer starts. A pick does not remove the plant.',
    {rows: ORCHARD.map((c, i) => ({art: cropStage(c, 3), name: c.name, text: (g.lv('beekeeping') >= c.bk ? 'Beekeeping ' + c.bk + ' · ' + c.honeyName : 'Beekeeping ' + c.bk) + ' · grows ' + mins(c.grow) + ', fruit every ' + mins(c.fruitEvery)}))},
    'The better the plant, the better the honey it gives. See [[honey]].'], see: ['hive', 'honey', 'skill-beekeeping']});
E({id: 'hive', ch: 'orchard', title: 'Beehive', art: BUILDINGS.hive.art, u: 'build:hive', pics: [{plate: 'hive', cap: 'A BEEHIVE'}, {sp: [BUILDINGS.hive.art, ITEMS.honey.art, ITEMS.wax.art], cap: 'HIVE, HONEY AND WAX'}],
  body: g => [BUILDINGS.hive.blurb, 'A hive counts every mature orchard plant within ' + HIVE.reach + ' cells, and bees fly from the hive to those plants. With none in reach it makes nothing. More plants fill it faster. Wild flowers and flower pots do not feed hives, but they and the hive help bloom crops. See [[conditions]].',
    'A hive holds up to ' + HIVE.max + ' jars. Workers collect them with the Honey job. Wax comes now and then with the honey, and sells or becomes candles. See [[crafting]].',
    {facts: [['One plant: a jar in about', mins(secPerJar(1)), ITEMS.honey.art], ['Four plants: a jar in', mins(secPerJar(4)), ITEMS.honey.art], ['Bee flowers', '+' + pct(BEE_PER) + ' each, up to +' + pct(BEE_MAX)], ['Jars held', String(HIVE.max)]].concat(buildFacts('hive').slice(0, 2))},
    {tip: 'The best plant in reach decides the honey type. Put one top plant among many cheap ones for fast jars of fine honey.'}], see: ['orchard', 'honey', 'skill-beekeeping']});
E({id: 'honey', ch: 'orchard', title: 'Honey types', art: ITEMS.honey.art, u: 'build:hive', pics: [{sp: ORCHARD.map(c => ITEMS[c.honey].art), cap: 'EIGHT KINDS OF HONEY'}],
  body: g => ['The best mature plant in a hive\'s reach sets its honey type. Better plants make rarer honey that sells for more. The first plant makes plain honey, which many recipes use.',
    {rows: ORCHARD.map(c => ({art: ITEMS[c.honey].art, name: g.lv('beekeeping') >= c.bk || g.s.cropsFound[c.id] ? c.honeyName : '???', text: g.lv('beekeeping') >= c.bk || g.s.cropsFound[c.id] ? 'Sells for ' + c.honeyValue + ' coins' : 'Beekeeping ' + c.bk}))}], see: ['hive', 'orchard']});

// ===== Trees & forage =====
E({id: 'trees', ch: 'trees', title: 'Trees & saplings', art: ITEMS.sapling.art, u: 'tool:axe', pics: [{plate: 'woods', cap: 'TREES GIVE WOOD AND SHADE'}, {sp: [ITEMS.sapling.art, ITEMS.wood.art, ITEMS.plank.art], cap: 'SAPLING, WOOD, PLANK'}],
  body: g => ['Trees block the way and cannot be picked until you mark them. Mark a tree with the axe and a worker chops it. A chopped tree leaves a stump that grows back in about ' + mins(FEATURES.tree.grow) + ', so a marked grove keeps giving wood.',
    'A tree gives ' + TREE_YIELD.wood + ' wood and sometimes a sapling. You can also buy a sapling for ' + SAPLING_COST + ' coins in the Plant tab. Plant it on any free grass cell and it grows into a tree. A grow tonic brings it up at once. Wood becomes planks at the Workbench.',
    {facts: [['Wood per tree', String(TREE_YIELD.wood), ITEMS.wood.art], ['A bought sapling', SAPLING_COST + ' coins', ITEMS.sapling.art], ['Hits to chop', FEATURES.tree.hits + ', fewer with a better axe'], ['Foraging XP per tree', String(FEATURES.tree.xp), SKILLS.foraging.icon]]},
    'A grown tree gives shade to plots within ' + NEEDS.shade.r + ' cells. See [[conditions]]. Trees that come with new land never stand next to another tree, a rock or a building.'], see: ['clear', 'conditions', 'crafting', 'skill-foraging']});
E({id: 'bushes', ch: 'trees', title: 'Bushes & forage', art: ITEMS.berry.art, u: 'skill:foraging', pics: [{sp: [ITEMS.berry.art, ITEMS.herb.art, ITEMS.mushroom.art, ITEMS.glowcap.art], cap: 'BERRY, HERB, MUSHROOM AND GLOWCAP'}],
  body: g => ['Some bushes come with new land. You can also plant your own: buy a cutting of each kind once in the Plant tab, then every bush costs ' + BUSH_PLANT + ' coins on a free grass cell. Bushes are walked over like crops. Workers with the Forage job pick them, and they grow back.',
    {rows: Object.values(BUSHES).map(b => ({art: b.art[1], name: b.name, text: 'Foraging ' + b.lvl + ' · cutting ' + b.cut + ' coins · ' + b.n + ' per pick · ready in ' + mins(b.grow) + (b.rare ? ' · sometimes a rare ' + itemName(b.rare.item).toLowerCase() + ' from Foraging ' + b.rare.lvl : '')}))},
    'Berries, herbs and mushrooms go into cooking and brewing.'], see: ['cooking', 'brewing', 'skill-foraging']});
E({id: 'flowers', ch: 'trees', title: 'Wild flowers', art: ['goods8', 8, 7, 2], u: 'tool:flower', pics: [{sp: FLOWERS.map((f, i) => ['wild8', 8, 6 + (i % 2), 1 + (i >> 1)]).slice(0, 2).concat([['goods8', 8, 7, 2]]), cap: 'FLOWERS MAKE BLOOM'}],
  body: g => ['The Flowers tool plants a clump of wild flowers on grass for ' + FLOWER_COST + ' coins. They make the farm pretty and are a place for critters to land.',
    'Flowers near a plot give it bloom, which bloom crops need. They do not feed bees: bees need orchard plants. The hoe tills over flowers when you want the room. See [[conditions]] and [[orchard]].'], see: ['conditions', 'orchard', 'hoe']});
E({id: 'clear', ch: 'trees', title: 'Clear', art: ICON.sign, pics: [{sp: [ICON.sign, ITEMS.wood.art, ITEMS.stone.art], cap: 'CLEAR REMOVES FOR GOOD'}],
  body: g => ['The Clear tool removes things you do not want. It takes out a plant from its plot, and also a living tree or a rock for good.',
    'A cleared tree or rock gives no wood or stone and does not grow back. It costs ' + CLEAR_COST.tree + ' coins. Use it to make room, not to gather. To gather, mark a tree or rock for a worker instead.',
    {facts: [['A tree', CLEAR_COST.tree + ' coins', ITEMS.wood.art], ['A rock', CLEAR_COST.rock + ' coins', ITEMS.stone.art]]}], see: ['trees', 'rocks']});

// ===== Pets =====
E({id: 'hatching', ch: 'pets', title: 'Hatching pets', art: ['items8', 8, 0, 0], u: 'tab:pets', pics: [{plate: 'nest', cap: 'A NEST WITH AN EGG'}, {sp: [], cap: 'EGGS', eggs: true}],
  body: g => ['Pets come from eggs. Build a Nest, then buy an egg in the Pets tab. The egg hatches after ' + HATCH_TIME + ' seconds and the pet lives in that Nest, so each pet needs its own Nest.',
    'An egg costs coins and pet food. Each extra egg of the same kind costs x' + EGG_GROWTH + ' more. A new pet starts as a baby and grows up after ' + BABY_TRIPS + ' trips. Babies are slower.',
    {rows: petsOpen(g).map(k => ({art: eggArt(k), name: PETS[k].name, text: PETS[k].egg.coins + ' coins, ' + PETS[k].egg.food + ' pet food · likes ' + PETS[k].fav}))},
    'Some pets are found on expeditions or open with a skill or a badge, and appear here once they do. An egg is never free: if you find an egg of a kind you already have, it pays you coins instead.'], see: ['b-nest', 'jobs', 'trips']});
E({id: 'jobs', ch: 'pets', title: 'Pet jobs', art: PETS.frog.art, u: 'tab:pets', pics: [{sp: [PETS.frog.art, PETS.raccoon.art, PETS.hedgehog.art, PETS.snail.art], cap: 'FROG, RACCOON, HEDGEHOG AND SNAIL'}],
  body: g => ['Each pet has jobs: ' + Object.values(WORKS).join(', ').toLowerCase() + '. Switch jobs on and off, and put them in order, on the pet\'s card. The farmer has jobs too, and does what no pet covers first.',
    'A pet is ' + Math.round((1.3 - 1) * 100) + '% faster at its favourite job. Pets earn ' + pct(PET_XP) + ' of the XP that the farmer would. Each job card can also be split into smaller tasks, like Harvest, Plant and Water.',
    {rows: petsOpen(g).map(k => ({art: PETS[k].art, name: PETS[k].name, text: 'Loves ' + PETS[k].fav + ' · ' + PETS[k].blurb}))}], see: ['moods', 'pet-levels', 'pet-care']});
E({id: 'pet-care', ch: 'pets', title: 'Food, rest & homes', art: ICON.food, u: 'tab:pets', pics: [{plate: 'kennel', cap: 'PET BEDS'}, {sp: [ICON.food, ['items8', 8, 0, 0]], cap: 'FOOD AND A HOME'}],
  body: g => ['A pet works a number of trips and then needs a rest and a meal of pet food. Without beds it naps at the house. Pet food comes from a Feed pot. See [[cooking]].',
    'A pet eats more as it trains. A pet has a home in a Nest, and Homes in the Pets tab shows how many are used. Decor adds charm: every ' + CHARM.per + ' charm gives all pets 1 more trip before they rest, up to ' + CHARM.max + '.',
    {facts: [['Rest takes', REST_TIME + ' seconds', UIA.clock], ['Every ' + CHARM.per + ' charm', '+1 trip, up to ' + CHARM.max]]}], see: ['b-kennel', 'b-playmat', 'decor']});
E({id: 'moods', ch: 'pets', title: 'Moods & stats', art: ICON.heart, u: 'sys:mood', pics: [{sp: [ICON.heart, ICON.food, ICON.star], cap: 'A HAPPY PET WORKS BETTER'}],
  body: g => ['A pet has stats from 0 to 100. Mood is their average: ' + STAT_ORDER.filter(k => g.fl >= UNLOCKS[STATS[k].unlock]).map(k => STATS[k].label).join(', ') + '. Other stats open at higher Farm levels.',
    {rows: Object.values(MOOD.tiers).map(t => ({art: ICON.heart, name: t.label, text: (t.speed ? '+' + pct(t.speed) + ' speed, +' + pct(t.xp) + ' XP' : 'no bonus') + (t.item ? ', ' + pct(t.item) + ' chance of one more item on a trip' : '')}))},
    'Belly drains as a pet works and refills at a meal. Comfort comes from the house, beds and decor. Fun falls with work and rises on a Play mat and in training. Social rises when pets stand near each other.'], see: ['traits-pets', 'pet-care', 'b-playmat']});
E({id: 'traits-pets', ch: 'pets', title: 'Pet traits', art: ICON.star, u: 'sys:traits', pics: [{sp: [ICON.star, ICON.heart], cap: 'EVERY PET IS A LITTLE DIFFERENT'}],
  body: g => ['A new pet may hatch with a trait. A trait bends one stat or one habit.', {rows: Object.values(TRAITS).map(t => ({art: ICON.star, name: t.label, text: t.text}))}], see: ['moods']});
E({id: 'pet-levels', ch: 'pets', title: 'Pet levels', art: UIA.star, u: 'tab:pets', pics: [{sp: [PETS.frog.art, UIA.star, PETS.frog.art], cap: 'A PET GROWS BY WORKING AND BY FIGHTING'}],
  body: g => ['Every pet has two levels. They grow apart: working on the farm never raises the fight level, and fights never raise the farm level. The pet card shows both, as FARM LV and FIGHT LV.',
    {rows: [{art: UIA.star, name: 'FARM LV', text: 'Pet XP from every finished trip, from expeditions and, faster, from the Training yard. Each level makes the pet ' + pct(PET_LV.speed) + ' faster. The top level is ' + PET_LV.max + '.'},
      {art: ICON.heart, name: 'FIGHT LV', text: 'Pet XP from Sky Route battles only. It sets the moves the pet knows. The top level is ' + PET_LV.max + ', and each Sky Route badge raises it by ' + PET_LV.badgeCap + '.'}]},
    {h: 'FARM LEVEL PERKS'}, {rows: PET_LV.perks.map(([l, t]) => ({art: UIA.star, name: 'Level ' + l, text: t}))}], see: ['training', 'badges', 'battles']});
E({id: 'training', ch: 'pets', title: 'Training', art: BUILDINGS.yard.art, u: 'build:yard', pics: [{plate: 'yard', cap: 'THE TRAINING YARD'}],
  body: g => ['Pets with the Training job practise in the yard. A session takes ' + PET_LV.yardTime + ' seconds, gives ' + PET_LV.yard + ' pet XP, and counts as a trip, so pets still tire and eat.',
    'You can also train a pet\'s speed and carrying with coins and pet food, up to level ' + TRAIN.max + ' each. Each step costs more than the last.',
    {facts: [['Level 1 costs', TRAIN.coins(0) + ' coins, ' + TRAIN.food(0) + ' food', ICON.coin], ['Level ' + TRAIN.max + ' costs', TRAIN.coins(TRAIN.max - 1) + ' coins, ' + TRAIN.food(TRAIN.max - 1) + ' food']]}], see: ['b-yard', 'pet-levels']});

// ===== Skills & perks =====
E({id: 'skills', ch: 'skills', title: 'Skills', art: UIA.star, u: 'tab:skills', pics: [{sp: SKILL_ORDER.map(k => SKILLS[k].icon), cap: 'NINE SKILLS'}],
  body: g => ['Everything you do trains a skill: planting trains Farming, a cast trains Fishing, a recipe trains its station\'s skill. Each skill has levels from 1 to ' + MAX_LEVEL + '.',
    'A skill level opens crops, fish, recipes and perks. All skill XP also fills the Farm level bar. The farmer earns full XP and pets ' + pct(PET_XP) + '. A new skill opens at its Farm level.',
    {rows: SKILL_ORDER.map(k => { const u = UNLOCKS['skill:' + k]; return u && u > g.fl ? {art: UIA.lock, name: '???', text: 'Farm level ' + u} : {art: SKILLS[k].icon, name: SKILLS[k].name + ' ' + g.lv(k), text: SKILLS[k].about}; })}], see: ['level']});
for (const k of SKILL_ORDER) E({id: 'skill-' + k, ch: 'skills', title: SKILLS[k].name, art: SKILLS[k].icon, u: UNLOCKS['skill:' + k] ? 'skill:' + k : 'tab:skills', pics: [{sp: [SKILLS[k].icon], cap: SKILLS[k].name.toUpperCase()}],
  body: g => [SKILLS[k].about, 'Your level: ' + g.lv(k) + '.', {h: 'PERKS'}, {rows: PERKS[k].map(([l, t]) => ({art: g.lv(k) >= l ? UIA.star : UIA.lock, name: 'Level ' + l, text: t}))},
    ...({farming: ['Farming levels also open new crops. Each crop has its own Farming level.'], fishing: ['Better fish need a higher Fishing level. A fishing rod tier counts as one level more.'], cooking: ['New recipes open at Cooking levels.'],
      foraging: ['Foraging levels open the herb bush and the rare glowcap.'], crafting: ['New recipes and tool tiers open at Crafting levels.'], mining: ['Mining levels decide which ore a rock can hold.'],
      brewing: ['New brews open at Brewing levels.'], beekeeping: ['Beekeeping levels open the orchard plants one by one.'], catching: ['Catching levels open rarer critters and better catch chances.']}[k] || [])],
  see: k === 'farming' ? ['plant'] : k === 'fishing' ? ['ponds', 'fish'] : k === 'cooking' ? ['cooking'] : k === 'foraging' ? ['bushes', 'trees'] : k === 'crafting' ? ['crafting'] : k === 'mining' ? ['rocks', 'ores'] : k === 'brewing' ? ['brewing'] : k === 'beekeeping' ? ['orchard', 'hive'] : ['net']});

// ===== Plant Mastery =====
E({id: 'mastery', ch: 'mastery', title: 'Plant Mastery & stars', art: STAR_ART.full, u: 'sys:mastery', pics: [{sp: [STAR_ART.empty, STAR_ART.full, STAR_ART.gold], cap: 'THREE STARS FOR EVERY PLANT'}],
  body: g => { const c = CROPS[0], nd = masteryNeeds(c);
    return ['Every plant can earn 3 stars by being picked again and again. There are ' + (CROPS.length + ORCHARD.length) + ' plants, so ' + 3 * (CROPS.length + ORCHARD.length) + ' stars in all. The plant\'s info panel shows its stars and how many picks the next star needs.',
      {rows: [{art: STAR_ART.empty, name: 'Star 1', text: '+' + pct(MASTERY.xp) + ' Farming XP from that plant'}, {art: STAR_ART.empty, name: 'Star 2', text: '+' + pct(MASTERY.coin) + ' coins from that plant'},
        {art: STAR_ART.gold, name: 'Star 3', text: 'A free Mastery sign for your farm, and a lump of Farming XP of ' + MASTERY.lump + ' times what one crop gives'}]},
      'A slow plant needs fewer picks than a fast one, so every plant takes a fair effort. ' + c.name + ' needs ' + nd.join(', ') + ' picks for its three stars.',
      {facts: [['Stars in all', String(3 * (CROPS.length + ORCHARD.length)), STAR_ART.full], ['The last mark gives', 'Title: ' + MASTERY_TITLE]]}];
  }, see: ['mastery-marks', 'journal']});
E({id: 'mastery-marks', ch: 'mastery', title: 'Mastery marks & the MASTERY page', art: STAR_ART.gold, u: 'sys:mastery', pics: [{sp: [STAR_ART.full, ICON.coin, STAR_ART.seal], cap: 'MORE STARS, BIGGER REWARDS'}],
  body: g => ['The MASTERY page in the Journal shows every plant with its stars, and the marks below. Each mark pays once when your star total reaches it. Some marks also keep a perk for good.',
    {rows: MASTERY_MARKS.map(m => ({art: g.s && g.fl >= UNLOCKS['sys:mastery'] ? STAR_ART.full : STAR_ART.empty, name: m.n + ' stars', text: m.reward.coins + ' coins' + (m.perk ? ' · ' + m.text : '')}))},
    'The seed price perk takes ' + pct(1 - MASTERY.seeds) + ' off, and the pet perk makes pet harvests pay ' + pct(MASTERY.pets - 1) + ' more.'], see: ['mastery', 'journal']});

// ===== Buildings =====
E({id: 'build', ch: 'buildings', title: 'Building basics', art: ITEMS.plank.art, u: 'tab:farm', pics: [{plate: 'farm', cap: 'BUILDINGS AROUND THE HOUSE'}],
  body: g => ['Pick a building in the Build tab and put it on empty grass. You pay at once, and it builds itself in a short time. Nobody has to work on it, and a site does nothing until it is done.',
    'Most buildings have no limit, but each one costs more than the one before. A few are one of a kind. You can move a building for free, and sell it for half of the last price. A site refunds in full.',
    'Decor costs coins and materials and has no job, but it adds charm. See [[decor]].'], see: ['decor', 'b-house']});
E({id: 'rotate', ch: 'buildings', title: 'Turning buildings', art: bld('shed').art, u: 'tab:farm', pics: [{sp: [bld('shed').art, bld('well').art], cap: 'BUILDINGS CAN FACE ANOTHER WAY'}],
  body: g => ['A building can be turned a quarter turn clockwise, so it faces the way you like.',
    {rows: [{art: ICON.sign, name: 'While placing', text: 'The turn button on the tool chip turns the building in your hand before you set it down'}, {art: bld('crate').art, name: 'After placing', text: 'Select the building and press ROTATE in its panel, next to MOVE'}]}], see: ['build']});
E({id: 'tabs', ch: 'buildings', title: 'Drawer tabs', art: UIA.box, u: 'tab:farm', pics: [{sp: [bld('bench').art, bld('quarry').art, bld('pot').art], cap: 'EVERYTHING SORTED INTO TABS'}],
  body: g => ['The drawers sort long lists into tabs, so you find things fast.',
    {rows: [{art: ITEMS.plank.art, name: 'Build', text: BUILD_TABS.map(t => t[1]).join(', ')}, {art: UIA.box, name: 'Storage', text: ITEM_TABS.map(t => t[1]).join(', ')}, {art: ICON.seeds, name: 'Plant', text: 'Seeds, orchard plants, trees and bushes, tools and items each have a tab. In the seeds tab, the filter buttons ' + NEEDS.shade.tab + ' and ' + NEEDS.bloom.tab + ' show the shade and bloom crops'}]}], see: ['build', 'conditions']});
const SKIP = new Set(['hive', 'cab_drop', 'cab_reels', 'cab_hilo']);
E({id: 'b-house', ch: 'buildings', title: 'House', art: bld('house').art, pics: [{plate: 'house', cap: 'THE HOUSE'}],
  body: g => [bld('house').blurb, ...HOW.house, {facts: [['Size', '2 x 2 cells'], ['How many', 'Only one']]}], see: ['b-crate', 'b-well']});
for (const k of BUILD_ORDER) if (!SKIP.has(k)) E({id: 'b-' + k, ch: 'buildings', title: bld(k).label, art: bld(k).art, u: 'build:' + k, pics: [{plate: k, cap: bld(k).label.toUpperCase()}],
  body: g => [bld(k).blurb, ...(HOW[k] || []), {facts: buildFacts(k)}],
  see: {pot: ['cooking', 'stations'], bench: ['crafting', 'stations'], cauldron: ['brewing', 'stations'], nest: ['hatching'], fishpond: ['ponds'], board: ['orders'], balloon: ['trips'], ring: ['route', 'battles'], yard: ['training'], greenhouse: ['grades'], shed: ['plant'], kennel: ['pet-care'], playmat: ['moods'], sprinkler: ['water'], well: ['water'], crate: ['money'], quarry: ['quarry'], mill: ['workshops'], jamhouse: ['workshops'], press: ['workshops'], loom: ['workshops'], wagon: ['wagon']}[k] || []});
E({id: 'decor', ch: 'buildings', title: 'Decor & charm', art: bld('lamp').art, u: 'build:fence', pics: [{sp: DECOR_ORDER.slice(0, 8).map(k => bld(k).art), cap: 'DECOR'}],
  body: g => ['Decor has no job. Each piece adds charm, and every ' + CHARM.per + ' charm gives every pet 1 more trip before it rests, up to ' + CHARM.max + ' more. Decor also makes the farm yours.',
    {rows: DECOR_ORDER.filter(k => !UNLOCKS['build:' + k] || g.fl >= UNLOCKS['build:' + k]).map(k => ({art: bld(k).art, name: bld(k).label, text: costText(bld(k).cost(0)) + ' · charm ' + bld(k).decor}))},
    'Newer decor opens at higher Farm levels.'], see: ['pet-care']});

// ===== Cooking, crafting & brewing =====
const recipeRows = (g, st, lvKey) => RECIPE_ORDER.filter(id => RECIPES[id].station === st && !RECIPES[id].ribbons && RECIPES[id].lvl <= g.lv(lvKey) && !RECIPES[id].out.tool)
  .map(id => ({art: recipeArt(RECIPES[id]), name: RECIPES[id].name, text: needText(RECIPES[id]) + ' → ' + outText(RECIPES[id]) + ' · ' + RECIPES[id].time + ' s'}));
E({id: 'stations', ch: 'cooking', title: 'How stations work', art: bld('pot').art, u: 'build:pot', pics: [{plate: 'pot', cap: 'A FEED POT'}, {plate: 'bench', cap: 'A WORKBENCH'}, {plate: 'cauldron', cap: 'A CAULDRON'}],
  body: g => ['The Feed pot, the Workbench and the Cauldron all work the same way. You pick a recipe on the building. Haulers reserve the whole recipe from storage, carry it in, and the station works for the recipe\'s time.',
    'What it makes goes to an out box beside it, and a hauler carries it to storage. A full box (12) pauses the station. Changing a recipe returns everything to storage.',
    {facts: [['Feed pot', 'cooking', bld('pot').art], ['Workbench', 'crafting', bld('bench').art], ['Cauldron', 'brewing', bld('cauldron').art]]},
    'Stations have no limit: build more for more work at once.'], see: ['cooking', 'crafting', 'brewing']});
E({id: 'cooking', ch: 'cooking', title: 'Cooking', art: ICON.food, u: 'build:pot', pics: [{sp: [ICON.food, ITEMS.berry.art, FISH[0].art, produceArt(CROPS[0])], cap: 'PET FOOD, BERRIES, FISH AND A CROP'}],
  body: g => ['Cooking makes pet food from crops, fish, berries, herbs, mushrooms and honey. The food is 1.5 times the food value of the ingredients, plus a bonus the recipe adds. Different kinds of crop add more.',
    'New recipes open with your Cooking level. Trail meals for the Sky Route are cooked here too.', {h: 'RECIPES YOU CAN COOK'}, {rows: recipeRows(g, 'cooking', 'cooking')}], see: ['stations', 'b-pot', 'skill-cooking', 'gear']});
E({id: 'crafting', ch: 'cooking', title: 'Crafting & tools', art: ITEMS.plank.art, u: 'build:bench', pics: [{sp: TOOL_ORDER.map(t => toolArt(t, 1)), cap: 'COPPER TOOLS'}],
  body: g => ['The Workbench saws planks from wood, makes candles from wax and shapes held items for battle. It also makes better tools: each tier is made once, and then everyone uses it.',
    {rows: TOOL_ORDER.map(t => ({art: toolArt(t, 1), name: TOOLS[t].name, text: TOOLS[t].about}))},
    {h: 'RECIPES YOU CAN MAKE'}, {rows: recipeRows(g, 'crafting', 'crafting')}, 'Tool tiers are ' + TIERS.join(', ').toLowerCase() + '.'], see: ['stations', 'b-bench', 'skill-crafting', 'ores']});
E({id: 'brewing', ch: 'cooking', title: 'Brewing', art: ITEMS.fertilizer.art, u: 'build:cauldron', pics: [{sp: [ITEMS.fertilizer.art, ITEMS.tonic.art], cap: 'FERTILIZER AND GROW TONIC'}],
  body: g => ['The Cauldron brews fertilizer, grow tonic and brews for Sky Route bags.',
    {rows: [{art: ITEMS.fertilizer.art, name: USES.fertilizer.name, text: 'A fertilized plot grows ' + pct(USES.fertilizer.boost - 1) + ' faster for its next ' + USES.fertilizer.fert + ' harvests, and has more luck.'}, {art: ITEMS.tonic.art, name: USES.tonic.name, text: USES.tonic.about}]},
    {h: 'RECIPES YOU CAN BREW'}, {rows: recipeRows(g, 'brewing', 'brewing')}], see: ['stations', 'b-cauldron', 'skill-brewing', 'gear']});

// ===== Workshops & the Market Wagon =====
E({id: 'workshops', ch: 'workshops', title: 'Workshops', art: bld('mill').art, u: 'build:mill', pics: [{sp: WORKSHOP_ORDER.map(k => bld(k).art), cap: WORKSHOP_ORDER.map(k => bld(k).label.toUpperCase()).join(', ')}, {sp: TRADE.filter((x, i) => i % 5 === 0).slice(0, 5).map(x => x.art), cap: 'TRADE GOODS'}],
  body: g => ['Workshops turn crops into trade goods in bulk. Haulers bring what a recipe needs and carry the goods away. A good sells for more than the crops it is made of.',
    {rows: WORKSHOP_ORDER.map(k => g.fl >= UNLOCKS['build:' + k] ? {art: bld(k).art, name: bld(k).label, text: bld(k).blurb + ' Opens at Farm level ' + UNLOCKS['build:' + k] + '.'} : {art: UIA.lock, name: '???', text: 'Farm level ' + UNLOCKS['build:' + k]})},
    'A workshop has a queue: add goods and it makes them one after another. Its level sets how many it can queue and how fast it works.',
    {h: 'LEVELS'}, {rows: WS_MADE.map((m, i) => ({art: bld('mill').art, name: 'Level ' + (i + 1), text: plural(wsSlots(i + 1), 'queue slot') + ' · time x' + (1 - 0.1 * i).toFixed(1) + (i ? ' · after ' + m + ' goods made, pay ' + costText(wsUpgrade('mill', i)) + ' (Mill)' : '')}))},
    'To level up, a workshop first has to make enough goods, then you pay the upgrade. The ' + bld('jamhouse').label + ', the Press and the Loom cost more. Planks come from the Workbench, and bricks are baked from stone at the Workbench too. See [[crafting]].',
    {facts: [['Trade goods', String(TRADE.length), TRADE[0].art], ['Top level', String(WS_MAX)], ['Speed at the top level', 'x' + wsSpeed(WS_MAX).toFixed(2) + ' as fast']]}], see: ['wagon', 'crafting', 'stations']});
E({id: 'wagon', ch: 'workshops', title: 'The Market Wagon', art: bld('wagon').art, u: 'build:wagon', pics: [{sp: [bld('wagon').art, ICON.coin, ITEMS.plank.art], cap: 'CONTRACTS, COINS AND PRIZES'}],
  body: g => [bld('wagon').blurb, 'The wagon offers ' + WAGON.slots + ' contracts at once. Each asks for 2 or 3 goods and crops and stays open for ' + mins(WAGON.time[0]) + ' to ' + mins(WAGON.time[1]) + '. When one ends, a new one appears ' + mins(WAGON.gap) + ' later.',
    'A contract pays ' + WAGON.pay + ' times the full value of its goods, plus Farming XP. Your Farm level sets how much it asks.',
    {rows: [{art: UIA.lock, name: g.fl >= UNLOCKS['sys:prizes'] ? 'Prizes' : '???', text: g.fl >= UNLOCKS['sys:prizes'] ? 'Now and then a contract adds a rare seed, a free decor piece (' + WAGON_DECOR.map(k => bld(k).label.toLowerCase()).join(', ') + ') or workshop parts (' + WAGON_PARTS[0].plank + ' to ' + WAGON_PARTS[2].plank + ' planks and ' + WAGON_PARTS[0].brick + ' to ' + WAGON_PARTS[2].brick + ' bricks)' : 'Farm level ' + UNLOCKS['sys:prizes']},
      {art: UIA.lock, name: g.fl >= UNLOCKS['sys:gold'] ? 'Golden contracts' : '???', text: g.fl >= UNLOCKS['sys:gold'] ? '1 contract in ' + Math.round(1 / WAGON.goldChance) + ' is golden: it pays ' + WAGON.goldMul + ' times more and always carries a prize' : 'Farm level ' + UNLOCKS['sys:gold']}]},
    {facts: [['Contracts at once', String(WAGON.slots)], ['Pay', 'x' + WAGON.pay + ' the goods\' value', ICON.coin]].concat(buildFacts('wagon').slice(0, 2))}], see: ['workshops', 'orders']});

// ===== Mining =====
E({id: 'rocks', ch: 'mining', title: 'Rocks & mining', art: ITEMS.stone.art, u: 'tool:pick', pics: [{plate: 'rocks', cap: 'ROCKS'}, {sp: [toolArt('pick', 0), ITEMS.stone.art, ITEMS.copper.art], cap: 'PICKAXE, STONE AND ORE'}],
  body: g => ['Rocks block the way. Mark a rock with the pickaxe and a worker breaks it. Every rock gives ' + ROCK_STONE + ' stone and often an ore. A broken rock leaves rubble that grows back in about ' + mins(FEATURES.rock.grow) + '.',
    {facts: [['Hits to break', FEATURES.rock.hits + ', fewer with a better pickaxe', toolArt('pick', 0)], ['Stone per rock', String(ROCK_STONE), ITEMS.stone.art]]}], see: ['ores', 'skill-mining', 'quarry', 'finds']});
E({id: 'ores', ch: 'mining', title: 'Ore, gems & fossils', art: ITEMS.gem.art, u: 'skill:mining', pics: [{sp: ORES.map(o => ITEMS[o.id].art), cap: 'STONE, COPPER, IRON, GEM, FOSSIL'}],
  body: g => ['A rock holds one thing, chosen when it forms. A higher Mining level lets it hold better things.',
    {rows: ORES.map(o => ({art: ITEMS[o.id].art, name: g.lv('mining') >= o.lvl ? ITEMS[o.id].name : '???', text: g.lv('mining') >= o.lvl ? 'Mining ' + o.lvl + ' · sells for ' + ITEMS[o.id].value + ' coins' : 'Mining ' + o.lvl}))},
    'Rocks come with new land, mostly in outcrops. See [[finds]]. Copper and iron make better tools at the Workbench. Stone builds some buildings. Gems and fossils sell well and go into charms.'], see: ['crafting', 'rocks']});
E({id: 'quarry', ch: 'mining', title: 'The Quarry', art: bld('quarry').art, u: 'build:quarry', pics: [{sp: [bld('quarry').art, ITEMS.stone.art, ITEMS.copper.art, ITEMS.gem.art], cap: 'A QUARRY MAKES STONE AND ORE'}],
  body: g => [bld('quarry').blurb, 'The Quarry fills one load every ' + mins(QUARRY.time[0]) + ' at level 1, and holds up to ' + QUARRY.max + ' loads. A load is ' + QUARRY.stone + ' stone and one roll of ore, chosen by your Mining level like a rock. See [[ores]].',
    'Upgrades make loads come faster and make better ore more likely. Each upgrade costs coins, stone and planks.',
    {rows: QUARRY.time.map((tm, i) => ({art: bld('quarry').art, name: 'Level ' + (i + 1), text: 'A load every ' + mins(tm) + ' · ore chance x' + QUARRY.ore[i] + (i < QUARRY.up.length ? ' · next level: ' + costText(QUARRY.up[i]) : ' · the top level')}))},
    {facts: [['First one costs', costText(bld('quarry').cost(0)), ICON.coin], ['Loads it holds', String(QUARRY.max), UIA.box], ['Stone per load', String(QUARRY.stone), ITEMS.stone.art]]}], see: ['rocks', 'ores', 'skill-mining']});

// ===== Fishing =====
E({id: 'ponds', ch: 'fishing', title: 'Fishing ponds', art: bld('fishpond').art, u: 'build:fishpond', pics: [{plate: 'fishpond', cap: 'A FISHING POND'}],
  body: g => ['A Fishing pond is a small pond with a jetty. One worker at a time stands on the jetty and casts east into the water. A cast takes ' + (FISHING.cast - FISHING.castVar) + ' to ' + (FISHING.cast + FISHING.castVar) + ' seconds.',
    'The catch is paid at once, and the fish goes to storage. The farmer fishes only when nothing else needs him; pets with the Fishing job fish all the time. Cooked into stew, fish make good pet food.',
    {facts: [['A cast takes', FISHING.cast + ' seconds, give or take ' + FISHING.castVar, UIA.clock], ['Treasure', 'a cast sometimes brings coins up', ICON.coin]]}], see: ['fish', 'skill-fishing', 'cooking']});
E({id: 'fish', ch: 'fishing', title: 'Sky fish', art: FISH[0].art, u: 'skill:fishing', pics: [{sp: FISH.map(f => f.art), cap: 'FIVE SKY FISH'}],
  body: g => ['Fish are caught by luck. A higher Fishing level lets rarer fish bite, and a better rod counts as one level more.',
    {rows: FISH.map(f => ({art: f.art, name: g.lv('fishing') >= f.lvl ? f.name : '???', text: g.lv('fishing') >= f.lvl ? 'Fishing ' + f.lvl + ' · ' + f.value + ' coins · ' + f.desc : 'Fishing ' + f.lvl}))}], see: ['ponds', 'cooking']});

// ===== Critters =====
E({id: 'net', ch: 'critters', title: 'The bug net', art: ['goods8', 8, 5, 3], u: 'tool:net', pics: [{sp: [['goods8', 8, 5, 3], CRITTERS.butterfly.art[0], CRITTERS.firefly.art[0]], cap: 'THE NET, A BUTTERFLY AND A FIREFLY'}],
  body: g => ['Critters fly around the farm. Up to ' + CATCH.max + ' are out at once, and a new one comes about every ' + CATCH.every + ' seconds. Each stays for about a minute.',
    'Swing the net at one and the farmer walks over and tries to catch it. The chance starts at ' + pct(CATCH.chance(1)) + ' and rises with your Catching level. A catch pays coins and Catching XP and fills the Journal.'], see: ['critters-list', 'skill-catching']});
E({id: 'critters-list', ch: 'critters', title: 'Critters', art: CRITTERS.butterfly.art[0], u: 'tool:net', pics: [{sp: CRITTER_ORDER.map(k => CRITTERS[k].art[0]), cap: 'DAY AND NIGHT CRITTERS'}],
  body: g => ['Some critters come by day and some by night,.', {rows: CRITTER_ORDER.map(k => { const c = CRITTERS[k]; return g.lv('catching') >= c.lvl ? {art: c.art[0], name: c.name, text: (c.when === 'night' ? 'Night' : 'Day') + ' · ' + c.coins + ' coins · Catching ' + c.lvl} : {art: UIA.lock, name: '???', text: 'Catching ' + c.lvl}; })}], see: ['net', 'time']});

// ===== Land =====
E({id: 'buy-land', ch: 'land', title: 'Buying land', art: LAND_ART, u: 'build:land', pics: [{plate: 'farm', cap: 'THE ISLAND GROWS'}],
  body: g => ['Land comes in chunks of ' + CHUNK.size + ' by ' + CHUNK.size + ' cells. You can buy any chunk that touches land you own. The price grows with the chunk\'s distance from the start.',
    'All land is plain grass. What grows on a chunk is chosen when the world starts, so a chunk always looks the same. See [[finds]].',
    'The island can grow to a ' + (CHUNK.radius * 2 + 1) + ' by ' + (CHUNK.radius * 2 + 1) + ' chunk map.',
    {facts: [['Next ring costs', CHUNK.cost(1) + ', ' + CHUNK.cost(2) + ', ' + CHUNK.cost(3) + ' coins', ICON.coin], ['Chunk size', CHUNK.size + ' x ' + CHUNK.size + ' cells', LAND_ART]]}], see: ['finds', 'hoe']});
E({id: 'finds', ch: 'land', title: 'What a chunk holds & finds', art: ITEMS.glowcap.art, u: 'build:land', pics: [{sp: [ITEMS.sapling.art, ITEMS.berry.art, ITEMS.stone.art, ORCHARD[0].art], cap: 'A NEW CHUNK COMES WITH THINGS ON IT'}],
  body: g => { const r = a => a[0] === a[1] ? String(a[0]) : a[0] + ' to ' + a[1], F = SCATTER.finds;
    return ['Every new chunk holds a few things already: ' + r(SCATTER.tree) + ' trees, ' + r(SCATTER.rock) + ' rocks, ' + r(SCATTER.bush) + ' bushes and ' + r(SCATTER.flower) + ' wild flowers. They never stand next to each other or a building, so you can always walk round them.',
      'About one chunk in ' + Math.round(1 / SCATTER.find) + ' also hides a find. A find is bigger and is the way to get a lot of one thing.',
      {rows: [{art: ITEMS.stone.art, name: 'Rock outcrop', text: r(F.outcrop.rock) + ' rocks close together: stone and ore'}, {art: ITEMS.wood.art, name: 'Old grove', text: F.grove.tree[0] + ' trees and ' + F.grove.bush[0] + ' bushes: wood and shade'},
        {art: ['goods8', 8, 7, 2], name: 'Flower patch', text: r(F.flowerpatch.flower) + ' wild flowers: bloom for bloom crops'}, {art: ORCHARD[0].art, name: 'Old orchard plant', text: 'One grown orchard plant of tier ' + r(SCATTER.orchardTier) + ', ready to feed a hive'}]},
      'Some picks are rare finds too: a glowcap in a mushroom patch, or a gem in a rock. They turn up more often as the skills level.'];
  }, see: ['buy-land', 'bushes', 'ores', 'conditions']});

// ===== Orders, milestones & Journal =====
E({id: 'journal', ch: 'orders', title: 'The Journal', art: UIA.page, pics: [{sp: [UIA.page, ICON.star, UIA.lock], cap: 'THE JOURNAL'}],
  body: g => ['The Journal is the farm\'s notebook. It shows the next milestones to try, and has collection pages: every plant you picked, every fish, critter, pet and item you found.',
    'A full collection page pays a reward. Pages show a question mark until you find the thing.',
    {rows: LOG_PAGES.map(p => ({art: UIA.page, name: p.name, text: p.ids.filter(id => g.s.log[id]).length + ' of ' + p.ids.length + ' found'}))}], see: ['milestones']});
E({id: 'milestones', ch: 'orders', title: 'Milestones', art: ICON.star, pics: [{sp: [ICON.star, ICON.coin, ICON.food], cap: 'MILESTONES PAY ONCE'}],
  body: g => ['Milestones are small goals like "Plant 4 crops" or "Build a Well". Each pays a reward once: coins, pet food or items. The goal chip at the top shows the next one.',
    {facts: [['Milestones done', GOALS.filter(q => g.s.claimed['g:' + q.id]).length + ' of ' + GOALS.length, ICON.star]]}, 'New goals appear when the thing they need opens.'], see: ['journal']});
E({id: 'orders', ch: 'orders', title: 'Orders & the Notice board', art: bld('board').art, u: 'build:board', pics: [{plate: 'board', cap: 'THE NOTICE BOARD'}],
  body: g => ['Traders pin orders on the board. An order asks for some of an item you have made or found before. A full board holds ' + ORDERS.slots + ' orders, and a new one comes about every ' + ORDERS.every + ' seconds.',
    'Deliver an order and a hauler carries the items to the board. The reward is about ' + ORDERS.pay + ' times the items\' value, plus XP, and sometimes a bonus like pet food or a tonic. You can skip an order you do not want.'], see: ['b-board', 'money']});

// ===== Expeditions =====
E({id: 'trips', ch: 'trips', title: 'Balloon trips', art: bld('balloon').art, u: 'build:balloon', pics: [{plate: 'balloon', cap: 'THE SKY BALLOON'}],
  body: g => ['The Sky balloon takes up to ' + MAX_CREW + ' pets on an expedition to a far island. Pick a place and a crew, and pay pet food for each pet. The trip takes game time. When it lands, each pet has brought back loot.',
    'A pet rolls the loot table 3 times, plus one roll for every 5 farm levels. A trip also gives farm XP. A pet is away until the balloon returns.',
    {facts: [['Crew', 'up to ' + MAX_CREW + ' pets', PETS.frog.art], ['Farm XP per trip', String(PET_LV.trip), UIA.star]]}], see: ['grove', 'quarry', 'b-balloon']});
for (const k of EXPEDITION_ORDER) { const X = EXPEDITIONS[k]; E({id: k === 'grove' ? 'grove' : 'quarry-trip', ch: 'trips', title: X.name, art: k === 'grove' ? ITEMS.sapling.art : ITEMS.stone.art, fl: X.fl, pics: [{sp: X.loot.filter(l => ITEMS[l[0]]).slice(0, 4).map(l => ITEMS[l[0]].art), cap: X.name.toUpperCase()}],
  body: g => [k === 'grove' ? 'A floating wood. Pets come back with wood, saplings, berries, herbs and now and then a rare mushroom.' : 'A hollow of old stone. Pets come back with stone, copper, iron, gems and fossils.',
    'It takes ' + mins(X.time) + ' and costs ' + X.food + ' pet food for each pet. Rare seeds and an egg can turn up too, and some coins. An egg of a kind you already have pays coins instead.', {facts: [['Needs', 'Farm level ' + X.fl, UIA.lock], ['Time', mins(X.time), UIA.clock], ['Food per pet', String(X.food), ICON.food]]}], see: ['trips']}); }

// ===== Sky Route & battles =====
E({id: 'route', ch: 'sky', title: 'Sky Routes', art: ITEMS.iron_shell.art, u: 'build:ring', pics: [{plate: 'ring', cap: 'THE BATTLE RING STARTS A ROUTE'}, {sp: [PETS.frog.art, PETS.raccoon.art, PETS.hedgehog.art], cap: 'THREE PETS GO ALONG'}],
  body: g => ['A Sky Route is a short run on a map of ' + RUN.rows + ' rows. Pick up to 3 pets and a bag of ' + RUN.bag + ' items, and fly. At each step you choose a path: a wild fight, an elite, a camp, a shop, an event or a forage.',
    'The last stop is a Keeper. Beat it to win the route\'s badge. Acorns are the run\'s money; Ribbons go back with you to the farm. If the whole party is knocked out, you keep half of the loot.',
    {facts: [['Map rows', String(RUN.rows)], ['Bag', RUN.bag + ' items'], ['Heat levels', 'up to ' + RUN.heatMax + ', harder and richer']]}, 'Routes start from the Battle Ring panel. The balloon only goes on trips, so a trip and a run can be out at the same time.'], see: ['battles', 'gear', 'badges']});
E({id: 'battles', ch: 'sky', title: 'Battles', art: PETS.frog.art, u: 'build:ring', pics: [{sp: [PETS.frog.art, PETS.raccoon.art], cap: 'A TURN-BASED FIGHT'}],
  body: g => ['A battle is turn-based. A timeline shows who acts next, and every foe shows what it will do. Moves cost Pep, which refills every turn. Types matter: a move of a type that is strong against a foe hits x' + STRONG + ' hard, and a weak one only x' + WEAK + '. A pet\'s own type adds x' + STAB + '.',
    'Hitting a weakness cracks a shield pip on the foe. When all pips are gone the foe is Broken and stunned. Statuses like Burn, Sting, Sleep, Slow, Soak and Daze last a few turns.',
    {facts: [['Types', TYPES.length + ': ' + TYPES.join(', ')], ['Strong hit', 'x' + STRONG], ['Weak hit', 'x' + WEAK]]}, 'A happy pet fights a little better. A pet\'s FIGHT LV grows from battles only. See [[pet-levels]].'], see: ['gear', 'moods']});
E({id: 'gear', ch: 'sky', title: 'Gear, brews & meals', art: ITEMS.iron_shell.art, u: 'build:ring', pics: [{sp: ['iron_shell', 'wind_chime', 'brew_heal', 'fish_pie'].map(id => ITEMS[id].art), cap: 'HELD ITEMS, A BREW AND A MEAL'}],
  body: g => ['The farm feeds the fights. A pet can hold one item: made at the Workbench. A bag carries brews from the Cauldron. A trail meal from the Feed pot helps every pet for the whole run.',
    {rows: ['iron_shell', 'wind_chime', 'brew_heal', 'fish_pie'].map(id => ({art: ITEMS[id].art, name: ITEMS[id].name, text: RECIPES[id].blurb}))}, 'Charms add 20% to one type of move.'], see: ['crafting', 'brewing', 'cooking']});
E({id: 'badges', ch: 'sky', title: 'Badges & Ribbons', art: ITEMS.fossil_charm.art, u: 'build:ring', pics: [{sp: [ICON.star, ICON.heart], cap: 'A BADGE IS FOR GOOD'}],
  body: g => { const got = BADGE_ORDER.filter(b => g.s.battle && g.s.battle.badges.includes(b));
    return ['Beating a route\'s Keeper wins its badge for good. A badge gives a permanent buff to the farm, raises the FIGHT LV cap of every pet by ' + PET_LV.badgeCap + ', and sometimes opens a pet.',
      {rows: got.length ? got.map(b => ({art: ICON.star, name: BADGES[b].name, text: BADGES[b].text})) : [{art: UIA.lock, name: '???', text: 'Win a route to get the first badge'}]},
      'Ribbons are the farm currency that routes pay. The Ribbon Stall sells rare seeds, recipes and items for them. There are ' + BADGE_ORDER.length + ' badges planned in all.'];
  }, see: ['route', 'pet-levels']});

// ===== Arcade =====
E({id: 'arcade', ch: 'arcade', title: 'The arcade', art: ICON.star, u: 'build:cab_drop', pics: [{plate: 'arcade', cap: 'THREE CABINETS'}],
  body: g => ['Build a cabinet and play a run for coins. A run is ' + ARCADE.floors + ' floors of one little game. Clear a floor by reaching its target score, and then pick a charm to help later floors. After floors ' + ARCADE.shops.join(' and ') + ' a shop opens.',
    'A miss costs a heart. With no hearts left the run ends and pays by the floors you cleared. Each run costs coins that grow with your Farm level; you pay ' + playCost(g.fl) + ' now.',
    {facts: [['Floors', String(ARCADE.floors)], ['Hearts', String(ARCADE.hearts)], ['A run costs now', playCost(g.fl) + ' coins', ICON.coin], ['Heat', '1 to ' + ARCADE.heatMax + ': harder, pays more']]}], see: ['arcade-prizes', 'arcade-bonus']});
for (const c of CABS) E({id: 'cab-' + c.slice(4), ch: 'arcade', title: bld(c).label, art: bld(c).art, u: 'build:' + c, pics: [{plate: 'arcade', cap: bld(c).label.toUpperCase()}],
  body: g => [bld(c).blurb, {facts: buildFacts(c)}, 'A full clear of all ' + ARCADE.floors + ' floors gives a lasting bonus: ' + ARCADE_BONUS[c].text.toLowerCase() + '.'], see: ['arcade', 'arcade-bonus']});
E({id: 'arcade-prizes', ch: 'arcade', title: 'Tickets & the Prize Counter', art: ICON.star, u: 'build:cab_drop', pics: [{sp: [ICON.star, ICON.coin], cap: 'TICKETS BUY PRIZES FOR GOOD'}],
  body: g => ['Clearing floors and beating bosses pays tickets. Tickets stay, and you spend them at the Prize Counter on prizes for good: more chips, spare hearts, bigger shops, and packs of new charms.',
    {rows: PRIZES.filter(p => !p.cab).map(p => ({art: ICON.star, name: p.name, text: p.text + ' (' + p.cost + ' tickets)'}))}], see: ['arcade']});
E({id: 'arcade-bonus', ch: 'arcade', title: 'Full-clear bonuses', art: ICON.star, u: 'build:cab_drop', pics: [{sp: [ICON.star, ICON.coin, ICON.heart], cap: 'CLEAR ALL EIGHT FLOORS'}],
  body: g => ['Clearing all ' + ARCADE.floors + ' floors of a cabinet for the first time gives its bonus for good.', {rows: CABS.map(c => ({art: bld(c).art, name: bld(c).label, text: ARCADE_BONUS[c].text}))}], see: ['arcade']});

// ---------- lookups ----------
// the plates that exist in public/guide/ (tools/claude_guide_plates.cjs); an entry may ask for another plate and it is simply left out
export const PLATES = new Set('arcade balloon bench board cauldron crate farm fishpond greenhouse hive house kennel nest night orchard playmat pot rocks shed sprinkler well woods yard'.split(' '));
export const BY_ID = Object.fromEntries(ENTRIES.map(e => [e.id, e]));
export const lockLevel = e => e.u ? UNLOCKS[e.u] || 1 : e.fl || 1;
