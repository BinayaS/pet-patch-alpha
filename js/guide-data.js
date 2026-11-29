// The Guide's content (js/guide.js draws it as a book). DATA-DRIVEN: only the explanations are written by hand. Every name, number, unlock
// level and list is read from the data tables (data.js, goals.js, route-data.js, arcade.js) when a page is drawn, so the Guide never
// goes stale. ADD A CHAPTER: one object in CHAPTERS and entries with `ch` set to its id (Mastery and Workshops are examples, a few entries each). ADD AN ENTRY: one object in ENTRIES:
//   {id, ch, title, art, u?: an UNLOCKS id (data.js) | fl?: Farm level, pics: [picture...], body: g => [block...], see?: [entry ids]}
// An entry with `u` or `fl` is a LOCKED page (a lock and the level, no name) until the player reaches that Farm level.
// pics: {sp: [art...], cap} = the game's own sprites at 2 UI pixels per art pixel | {plate: id, cap} = public/guide/<id>.png (made by
//   tools/claude_guide_plates.cjs; a missing file simply hides the picture).
// blocks: a string = a paragraph ([[id]] or [[id|label]] is a link to another entry); {h: 'HEADING'}; {facts: [[label, value, art?]...]};
//   {rows: [{art, name, text}...]}; {tip: 'text'}. g = {s, S, fl (Farm level), lv(skill), have(id), nextFl(), name(unlockId)}.
// ALL TEXT lives in lang/<lang>/guide.json: guide.<entry id>.title, .cap.N (picture captions), .pN (paragraphs), .hN (headings), .factN.label / .value,
// .rowN.name / .text, .tip. Shared words (coins, minutes, Farm level, ...) are guide.* keys near the top of the json.
// No control hints in any text (CLAUDE.md): say what things do, not which key or button to press.
import {CROPS, ORCHARD, FISH, PETS, ICON, produceArt, cropStage, EGG_COL, BUILDINGS, BUILD_ORDER, DECOR_ORDER, UNLOCKS, ITEMS, SKILLS, SKILL_ORDER, PERKS, RECIPES, RECIPE_ORDER,
  STATIONS, WORKS, WORK_LABELS, FARMER, TOOLS, TOOL_ORDER, TIERS, toolArt, USES, EXPEDITIONS, EXPEDITION_ORDER, MAX_CREW, PET_LV, ORES, ROCK_STONE, BUSHES,
  CRITTERS, CRITTER_ORDER, CATCH, CHARM, HIVE, FLOWER_COST, CLEAR_COST, GRADES, MUTATIONS, MUTATION_ORDER, MUTATION, SOIL, MOOD, STATS, STAT_ORDER, TRAITS, TRAIN, PLAY,
  PLOT_YIELD, CHUNK, ROAD, HOE_COST, WET_FOR, REGROW_HARVESTS, REGROW_G, NIGHT_GROW, DAY_GROW, BEE_PER, BEE_MAX, LUCKY_MUL, FARM_XP, MAX_LEVEL, PET_XP, FOOD_PRICE, SELL_RATE, START,
  DAY, HATCH_TIME, BABY_TRIPS, EGG_GROWTH, REST_TIME, FISHING, TREE_YIELD, TREE_STAGE, FEATURES, GOAL_PLANTS, goalCount, baseGrow, ORDERS, FLOWERS, SCATTER, NEEDS, QUARRY, BUSH_PLANT, SAPLING_COST, MASTERY, masteryNeeds, MASTERY_MARKS, MASTERY_TITLE, STAR_ART,
  TRAIT_WORD, traitText, WORKSHOP_ORDER, WS_MULT, WS_MADE, WS_MAX, wsSlots, wsSpeed, wsUpgrade, TRADE, WAGON, WAGON_DECOR, WAGON_PARTS, BUILD_TABS, ITEM_TABS} from './data.js';
import {GOALS, LOG_PAGES} from './goals.js';
import {CHANGELOG} from './changelog.js';
import {ROUTES, ROUTE_ORDER, RUN, BADGES, BADGE_ORDER, RIBBON_STALL_ORDER} from './route-data.js';
import {ARCADE, ARCADE_BONUS, PRIZES, CABS, playCost} from './arcade.js';
import {TYPES, STRONG, WEAK, STAB, HELD} from './battle-data.js';
import {t, has} from './text.js';

// ---------- little helpers ----------
const UIA = {lock: ['ui8', 8, 0, 0], clock: ['ui8', 8, 3, 0], box: ['ui8', 8, 6, 0], star: ['ui8', 8, 7, 0], page: ['ui8', 8, 8, 0], book: ['ui8', 8, 11, 0], mag: ['ui8', 8, 12, 0]};
const SOIL_ART = ['farmenv8', 8, 4, 0], LAND_ART = ['farmenv8', 8, 0, 0], PATH_ART = ['farmenv8', 8, 4, 1];
const mins = sec => sec >= 90 ? t('guide.mins', {n: Math.round(sec / 60)}) : t('guide.secs', {n: Math.round(sec)});
const pct = x => Math.round(x * 100) + '%';
const coins = n => t('guide.coins', {n});
const itemName = id => ITEMS[id] ? ITEMS[id].name : id;
const qty = (n, item) => t('guide.qty', {n, item});
const costText = c => [c.coins ? coins(c.coins) : '', ...Object.entries(c.items || {}).map(([id, n]) => qty(n, itemName(id).toLowerCase()))].filter(Boolean).join(', ') || t('guide.cost.free');
const kindWord = k => t(`guide.kind.${k}`);
const needText = r => r.needs.map(n => n.kind ? (n.n > 1 ? qty(n.n, kindWord(n.kind)) : kindWord(n.kind)) : qty(n.n, itemName(n.id).toLowerCase())).join(', ');
const outText = r => r.out.food ? t('guide.out.food') : r.out.tool ? t('guide.out.tool', {tier: TIERS[r.out.tool[1]].toLowerCase(), tool: TOOLS[r.out.tool[0]].name.toLowerCase()}) : Object.entries(r.out.items).map(([id, n]) => qty(n, itemName(id).toLowerCase())).join(', ');
const recipeArt = r => r.out.food ? ICON.food : r.out.tool ? toolArt(r.out.tool[0], r.out.tool[1]) : ITEMS[Object.keys(r.out.items)[0]].art;
const farmLevel = n => t('guide.farmlevel', {n});
const cells = (w, d) => t('guide.cells', {w, d});
const andList = a => a.length === 2 ? t('guide.and', {a: a[0], b: a[1]}) : a.join(', ');
const range = a => a[0] === a[1] ? String(a[0]) : t('guide.range', {a: a[0], b: a[1]});
export function unlockName(id) {
  const [k, v] = id.split(':');
  return k === 'tab' ? t('guide.unlock.tab', {name: t(`guide.tab.${v}`)}) : k === 'skill' ? SKILLS[v].name : k === 'build' ? (v === 'land' ? t('guide.unlock.land') : BUILDINGS[v].label) : k === 'tool' ? t(`guide.toolname.${v}`) :
    k === 'item' ? USES[v].name : k === 'egg' ? (PETS[v] ? t('guide.unlock.egg', {name: PETS[v].name}) : v) : k === 'sys' ? (has('guide.sys.' + v) ? t(`guide.sys.${v}`) : v) : id;
}
const knownCrops = g => CROPS.filter(c => g.s.cropsFound[c.id] || g.s.crops.includes(c.id));
const growth = c => [cropStage(c, 0), cropStage(c, 1), cropStage(c, 2), cropStage(c, 3), produceArt(c)];
const eggArt = k => ['items8', 8, EGG_COL[k], 0];
const petsOpen = g => Object.keys(PETS).filter(k => !UNLOCKS['egg:' + k] || g.fl >= UNLOCKS['egg:' + k]);   // eggs on sale at this Farm level (found-only pets join when found)
const secPerJar = n => HIVE.jar / (HIVE.base + HIVE.per * Math.min(HIVE.flowers, n));

// ---------- chapters (the side tabs and the contents page) ----------
export const CHAPTERS = [
  {id: 'start', art: ICON.sign},
  {id: 'plants', art: produceArt(CROPS[0])},
  {id: 'orchard', art: ITEMS.honey.art},
  {id: 'trees', art: ITEMS.sapling.art},
  {id: 'pets', art: ['items8', 8, 0, 0]},
  {id: 'skills', art: UIA.star},
  {id: 'mastery', art: STAR_ART.full},
  {id: 'buildings', art: ITEMS.plank.art},
  {id: 'cooking', art: ICON.food},
  {id: 'workshops', art: BUILDINGS.mill.art},
  {id: 'mining', art: ITEMS.copper.art},
  {id: 'fishing', art: FISH[0].art},
  {id: 'critters', art: CRITTERS.butterfly.art[0]},
  {id: 'land', art: LAND_ART},
  {id: 'orders', art: UIA.page},
  {id: 'trips', art: BUILDINGS.balloon.art},
  {id: 'sky', art: ITEMS.iron_shell.art},
  {id: 'arcade', art: ICON.star},
];
for (const c of CHAPTERS) c.name = t(`guide.ch.${c.id}`);

// ---------- hand-written text for the building entries (what it is and its job come from BUILDINGS.blurb): guide.how.<building>.<n> ----------
const HOW = Object.fromEntries(Object.entries({house: 2, crate: 2, well: 1, pot: 2, kennel: 1, playmat: 1, shed: 2, nest: 1, bench: 1, fishpond: 1, board: 1, cauldron: 1, sprinkler: 1, balloon: 1, ring: 1, yard: 1, greenhouse: 1})
  .map(([k, n]) => [k, Array.from({length: n}, (_, i) => t(`guide.how.${k}.${i + 1}`))]));

const bld = k => BUILDINGS[k];
const buildFacts = k => {
  const b = bld(k), u = UNLOCKS['build:' + k];
  return [[t('guide.bfact.cost'), costText(b.cost(0)), ICON.coin], [t('guide.bfact.time'), t('guide.secs', {n: Math.round(b.time(0))}), UIA.clock], [t('guide.bfact.many'), b.max ? t('guide.bfact.one') : t('guide.bfact.unlimited'), UIA.box],
    ...(u ? [[t('guide.bfact.opens'), farmLevel(u), UIA.lock]] : []), [t('guide.bfact.size'), cells(b.fw, b.fd)]];
};

// ---------- the entries ----------
export const ENTRIES = [];
const E = e => (ENTRIES.push(e), e);

// ===== Getting started =====
E({id: 'farm', ch: 'start', title: t('guide.farm.title'), art: FARMER.art, pics: [{plate: 'farm', cap: t('guide.farm.cap.1')}, {sp: [FARMER.art, SOIL_ART, ['crops8', 8, 3, 0]], cap: t('guide.farm.cap.2')}],
  body: g => [t('guide.farm.p1'), t('guide.farm.p2'), t('guide.farm.p3'),
    {facts: [[t('guide.farm.fact1.label'), t('guide.farm.fact1.value', {coins: START.coins, food: START.food}), ICON.coin], [t('guide.farm.fact2.label'), cells(2, 2), SOIL_ART]]},
    {tip: t('guide.farm.tip')}], see: ['plant', 'money', 'level']});
E({id: 'money', ch: 'start', title: t('guide.money.title'), art: ICON.coin, pics: [{sp: [ICON.coin, ICON.food, ICON.seeds, ITEMS.wood.art], cap: t('guide.money.cap.1')}],
  body: g => [t('guide.money.p1'), t('guide.money.p2', {pct: pct(SELL_RATE)}), t('guide.money.p3', {n: FOOD_PRICE}),
    {facts: [[t('guide.money.fact1.label'), t('guide.money.fact1.value', {pct: pct(SELL_RATE)}), UIA.box], [t('guide.money.fact2.label'), coins(FOOD_PRICE), ICON.food]]}], see: ['cooking', 'orders']});
E({id: 'level', ch: 'start', title: t('guide.level.title'), art: UIA.star, pics: [{sp: [UIA.star, UIA.lock], cap: t('guide.level.cap.1')}],
  body: g => {
    const have = [], ids = Object.keys(UNLOCKS).filter(id => !/^sys:|^item:|^egg:/.test(id) || true).sort((a, b) => UNLOCKS[a] - UNLOCKS[b]);
    for (const id of ids) if (UNLOCKS[id] <= g.fl && UNLOCKS[id] > 1) have.push(UNLOCKS[id] + '|' + g.name(id));
    const by = {}; for (const h of have) { const [l, n] = h.split('|'); (by[l] = by[l] || []).push(n); }
    const nx = g.nextFl();
    return [t('guide.level.p1', {pct: pct(PET_XP)}), t('guide.level.p2'),
      {facts: [[t('guide.level.fact1.label'), String(g.fl), UIA.star], [t('guide.level.fact2.label'), String(MAX_LEVEL)]]},
      {h: t('guide.level.h1')}, {rows: Object.keys(by).map(l => ({art: UIA.star, name: farmLevel(l), text: by[l].join(', ')}))},
      nx ? t('guide.level.more', {n: nx}) : t('guide.level.all')];
  }, see: ['skills']});
E({id: 'hoe', ch: 'start', title: t('guide.hoe.title'), art: toolArt('hoe', 0), pics: [{sp: [toolArt('hoe', 0), SOIL_ART, PATH_ART], cap: t('guide.hoe.cap.1')}],
  body: g => [t('guide.hoe.p1', {n: HOE_COST}), t('guide.hoe.p2', {cost: ROAD.cost, speed: ROAD.speed}), t('guide.hoe.p3'),
    {facts: [[t('guide.hoe.fact1.label'), coins(HOE_COST), ICON.coin], [t('guide.hoe.fact2.label'), coins(ROAD.cost), PATH_ART], [t('guide.hoe.fact3.label'), t('guide.hoe.fact3.value', {n: ROAD.speed})]]}], see: ['plant', 'clear']});
E({id: 'time', ch: 'start', title: t('guide.time.title'), art: UIA.clock, pics: [{plate: 'night', cap: t('guide.time.cap.1')}, {sp: [UIA.clock, CRITTERS.firefly.art[0], CRITTERS.butterfly.art[0]], cap: t('guide.time.cap.2')}],
  body: g => [t('guide.time.p1', {n: DAY / 60}), t('guide.time.p2'),
    {facts: [[t('guide.time.fact1.label'), t('guide.mins', {n: DAY / 60}), UIA.clock], [t('guide.time.fact2.label'), t('guide.time.fact2.value', {n: NIGHT_GROW}), CROPS[0].art]]}], see: ['night', 'critters-list']});
E({id: 'whatsnew', ch: 'start', title: t('guide.whatsnew.title'), art: UIA.page, pics: [{sp: [UIA.page, ICON.star], cap: t('guide.whatsnew.cap.1')}],
  body: g => [t('guide.whatsnew.p1'),
    {facts: [[t('guide.whatsnew.fact1.label'), t('guide.whatsnew.fact1.value', {v: CHANGELOG[0].v, title: CHANGELOG[0].title}), UIA.page], [t('guide.whatsnew.fact2.label'), String(CHANGELOG.length)]]}]});
E({id: 'look', ch: 'start', title: t('guide.look.title'), art: UIA.mag, pics: [{sp: [UIA.mag, FARMER.art, ICON.sign], cap: t('guide.look.cap.1')}],
  body: g => [t('guide.look.p1'), t('guide.look.p2'), {tip: t('guide.look.tip')}], see: ['farm']});

// ===== Plants =====
E({id: 'plant', ch: 'plants', title: t('guide.plant.title'), art: produceArt(CROPS[0]), pics: [{sp: growth(CROPS[0]), cap: t('guide.plant.cap.1')}],
  body: g => [t('guide.plant.p1'), t('guide.plant.p2', {n: PLOT_YIELD}), t('guide.plant.p3'),
    {facts: [[t('guide.plant.fact1.label'), t('guide.plant.fact1.value', {n: PLOT_YIELD}), produceArt(CROPS[0])], [t('guide.plant.fact2.label'), String(CROPS.length + ORCHARD.length)]]}], see: ['water', 'seeds', 'conditions', 'b-shed', 'grades']});
E({id: 'seeds', ch: 'plants', title: t('guide.seeds.title'), art: ICON.seeds, pics: [{sp: [ICON.seeds, ...CROPS.slice(0, 3).map(produceArt)], cap: t('guide.seeds.cap.1')}],
  body: g => { const n = grp => CROPS.filter(c => c.group === grp).length, nd = k => CROPS.filter(c => c.need === k).length;
    return [t('guide.seeds.p1'), t('guide.seeds.p2'),
      {facts: [[t('guide.seeds.fact1.label'), String(n('shop')), ICON.seeds], [t('guide.seeds.fact2.label'), String(nd('shade'))], [t('guide.seeds.fact3.label'), String(nd('bloom'))], [t('guide.seeds.fact4.label'), String(n('rare'))], [t('guide.seeds.fact5.label'), String(ORCHARD.length), ORCHARD[0].art]]}];
  }, see: ['plant', 'conditions', 'trips', 'orchard']});
E({id: 'conditions', ch: 'plants', title: t('guide.conditions.title'), art: produceArt(CROPS.find(c => c.need === 'shade')), fl: Math.min(...CROPS.filter(c => c.need).map(c => c.lvl)), pics: [{plate: 'woods', cap: t('guide.conditions.cap.1')}, {sp: CROPS.filter(c => c.need).slice(0, 4).map(produceArt), cap: t('guide.conditions.cap.2')}],
  body: g => [t('guide.conditions.p1'),
    {rows: Object.values(NEEDS).map(x => ({art: x === NEEDS.shade ? ITEMS.sapling.art : ITEMS.honey.art, name: t('guide.conditions.rowname', {name: x.name}), text: t('guide.conditions.rowtext', {text: x.text})}))},
    t('guide.conditions.p2'),
    {h: t('guide.conditions.h1')}, {rows: CROPS.filter(c => c.need).map(c => ({art: produceArt(c), name: g.lv('farming') >= c.lvl ? c.name : '???', text: (g.lv('farming') >= c.lvl ? NEEDS[c.need].name + ' · ' : '') + t('guide.lv.farming', {n: c.lvl})}))},
    {tip: t('guide.conditions.tip')}], see: ['seeds', 'trees', 'flowers', 'hive']});
E({id: 'water', ch: 'plants', title: t('guide.water.title'), art: ICON.drop, pics: [{sp: [ICON.drop, ...growth(CROPS[1]).slice(0, 4)], cap: t('guide.water.cap.1')}],
  body: g => [t('guide.water.p1', {pct: pct(WET_FOR), n: Math.ceil(1 / WET_FOR)}), t('guide.water.p2'), t('guide.water.p3'),
    {facts: [[t('guide.water.fact1.label'), t('guide.water.fact1.value', {pct: pct(WET_FOR)}), ICON.drop], [t('guide.water.fact2.label'), t('guide.water.fact2.value'), toolArt('can', 1)]]}], see: ['b-well', 'b-sprinkler', 'traits']});
E({id: 'grades', ch: 'plants', title: t('guide.grades.title'), art: ['goods8', 8, 3, 1], u: 'sys:grades', pics: [{sp: [produceArt(CROPS[0]), produceArt(CROPS[0]), produceArt(CROPS[0]), produceArt(CROPS[0])], cap: t('guide.grades.cap.1')}],
  body: g => [t('guide.grades.p1'),
    {rows: GRADES.filter(q => !q.fl || q.fl <= g.fl || q.id === 'special').map(q => ({art: produceArt(CROPS[0]), name: q.name, text: t(q.id === 'special' ? 'guide.grades.rowtext.special' : 'guide.grades.rowtext', {coin: q.coin, xp: q.xp}), col: q.col}))},
    t('guide.grades.p2'),
    {tip: t('guide.grades.tip')}], see: ['mutations', 'b-greenhouse', 'soil', 'brewing']});
E({id: 'mutations', ch: 'plants', title: t('guide.mutations.title'), art: MUTATIONS.golden.art, u: 'sys:mutations', pics: [{sp: MUTATION_ORDER.map(m => MUTATIONS[m].art), cap: t('guide.mutations.cap.1')}],
  body: g => [t('guide.mutations.p1', {checks: MUTATION.checks.map(pct).join(', '), wet: pct(MUTATION.wet), dry: pct(MUTATION.dry)}),
    {rows: MUTATION_ORDER.map(m => ({art: MUTATIONS[m].art, name: MUTATIONS[m].name, text: MUTATIONS[m].text}))},
    t('guide.mutations.p2', {mul: LUCKY_MUL})], see: ['grades', 'traits']});
E({id: 'soil', ch: 'plants', title: t('guide.soil.title'), art: SOIL_ART, u: 'sys:soil', pics: [{sp: [SOIL_ART, ICON.coin, UIA.star], cap: t('guide.soil.cap.1')}],
  body: g => [t('guide.soil.p1'),
    {facts: [[t('guide.soil.fact1.label'), String(SOIL.max), SOIL_ART], [t('guide.soil.fact2.label'), t('guide.soil.fact2.value', {luck: SOIL.luck, coin: pct(SOIL.coin)}), ICON.coin], [t('guide.soil.fact3.label'), coins(SOIL.base), ICON.coin], [t('guide.soil.fact4.label'), t('guide.soil.fact4.value', {n: SOIL.mul})]]},
    t('guide.soil.p2')], see: ['grades']});
E({id: 'traits', ch: 'plants', title: t('guide.traits.title'), art: ['crops8', 8, 3, 2], pics: [{sp: [CROPS[0].art, CROPS[1].art, CROPS[2].art], cap: t('guide.traits.cap.1')}],
  body: g => {
    const ex = tr => CROPS.find(c => c.trait === tr);   // the name and the line of each trait come from data.js (traitWord, traitText), the same as the Plant tab
    const rows = ['fast', 'big', 'regrows', 'night', 'thirsty', 'dry', 'bee', 'pet', 'key', 'lucky', 'classic'].map(tr => [tr, ex(tr)]).filter(([, e]) => e).map(([tr, e]) => [tr, TRAIT_WORD[tr] || (tr === 'key' ? t('guide.traits.key') : t('guide.traits.lucky')), traitText(e, true) + (tr === 'regrows' ? ' ' + t('guide.traits.seeregrow') : tr === 'night' ? ' ' + t('guide.traits.seenight') : '')]);
    return [t('guide.traits.p1'), {rows: rows.map(([tr, n, x]) => { const c = knownCrops(g).find(c => c.trait === tr) || ex(tr); return {art: c && (knownCrops(g).includes(c) || tr === 'classic') ? produceArt(c) : UIA.lock, name: n, text: x}; })}];
  }, see: ['regrow', 'night', 'hive']});
E({id: 'regrow', ch: 'plants', title: t('guide.regrow.title'), art: ['crops8', 8, 3, 1], pics: [{sp: growth(CROPS[1]).slice(0, 4), cap: t('guide.regrow.cap.1')}],
  body: g => [t('guide.regrow.p1', {pct: pct(REGROW_G), n: REGROW_HARVESTS}), t('guide.regrow.p2'),
    {facts: [[t('guide.regrow.fact1.label'), String(REGROW_HARVESTS), produceArt(CROPS[1])], [t('guide.regrow.fact2.label'), pct(REGROW_G)]]}], see: ['traits', 'b-shed']});
E({id: 'night', ch: 'plants', title: t('guide.night.title'), art: ['crops8', 8, 3, 5], pics: [{plate: 'night', cap: t('guide.night.cap.1')}],
  body: g => [t('guide.night.p1', {night: NIGHT_GROW, day: DAY_GROW, min: DAY / 60}), t('guide.night.p2')], see: ['time', 'traits']});
E({id: 'goals', ch: 'plants', title: t('guide.goals.title'), art: ['crops8', 8, 4, 0], fl: 8, pics: [{sp: [CROPS[3].art, ICON.sign, CROPS[4].art], cap: t('guide.goals.cap.1')}],
  body: g => [t('guide.goals.p1'), t('guide.goals.p2', {list: [12, 20, 30, 44].map(l => goalCount(l)).join(', ')}),
    {facts: [[t('guide.goals.fact1.label'), String(Object.keys(GOAL_PLANTS).length), ICON.sign]]},
    t('guide.goals.p3')], see: ['seeds', 'journal']});

// ===== Orchard & bees =====
E({id: 'orchard', ch: 'orchard', title: t('guide.orchard.title'), art: ORCHARD[0].art, u: 'build:hive', pics: [{plate: 'orchard', cap: t('guide.orchard.cap.1')}, {sp: ORCHARD.map(c => cropStage(c, 3)), cap: t('guide.orchard.cap.2')}],
  body: g => [t('guide.orchard.p1'), t('guide.orchard.p2', {n: PLOT_YIELD}),
    {rows: ORCHARD.map((c, i) => ({art: cropStage(c, 3), name: c.name, text: t(g.lv('beekeeping') >= c.bk ? 'guide.orchard.rowtext.known' : 'guide.orchard.rowtext', {bk: c.bk, honey: c.honeyName, grow: mins(c.grow), fruit: mins(c.fruitEvery)})}))},
    t('guide.orchard.p3')], see: ['hive', 'honey', 'skill-beekeeping']});
E({id: 'hive', ch: 'orchard', title: t('guide.hive.title'), art: BUILDINGS.hive.art, u: 'build:hive', pics: [{plate: 'hive', cap: t('guide.hive.cap.1')}, {sp: [BUILDINGS.hive.art, ITEMS.honey.art, ITEMS.wax.art], cap: t('guide.hive.cap.2')}],
  body: g => [BUILDINGS.hive.blurb, t('guide.hive.p1', {reach: HIVE.reach}),
    t('guide.hive.p2', {max: HIVE.max}),
    {facts: [[t('guide.hive.fact1.label'), mins(secPerJar(1)), ITEMS.honey.art], [t('guide.hive.fact2.label'), mins(secPerJar(4)), ITEMS.honey.art], [t('guide.hive.fact3.label'), t('guide.hive.fact3.value', {per: pct(BEE_PER), max: pct(BEE_MAX)})], [t('guide.hive.fact4.label'), String(HIVE.max)]].concat(buildFacts('hive').slice(0, 2))},
    {tip: t('guide.hive.tip')}], see: ['orchard', 'honey', 'skill-beekeeping']});
E({id: 'honey', ch: 'orchard', title: t('guide.honey.title'), art: ITEMS.honey.art, u: 'build:hive', pics: [{sp: ORCHARD.map(c => ITEMS[c.honey].art), cap: t('guide.honey.cap.1')}],
  body: g => [t('guide.honey.p1'),
    {rows: ORCHARD.map(c => ({art: ITEMS[c.honey].art, name: g.lv('beekeeping') >= c.bk || g.s.cropsFound[c.id] ? c.honeyName : '???', text: g.lv('beekeeping') >= c.bk || g.s.cropsFound[c.id] ? t('guide.honey.rowtext', {n: c.honeyValue}) : t('guide.lv.beekeeping', {n: c.bk})}))}], see: ['hive', 'orchard']});

// ===== Trees & forage =====
E({id: 'trees', ch: 'trees', title: t('guide.trees.title'), art: ITEMS.sapling.art, u: 'tool:axe', pics: [{plate: 'woods', cap: t('guide.trees.cap.1')}, {sp: [ITEMS.sapling.art, ITEMS.wood.art, ITEMS.plank.art], cap: t('guide.trees.cap.2')}],
  body: g => [t('guide.trees.p1', {time: mins(FEATURES.tree.grow)}),
    t('guide.trees.p2', {wood: TREE_YIELD.wood, cost: SAPLING_COST}),
    {facts: [[t('guide.trees.fact1.label'), String(TREE_YIELD.wood), ITEMS.wood.art], [t('guide.trees.fact2.label'), coins(SAPLING_COST), ITEMS.sapling.art], [t('guide.trees.fact3.label'), t('guide.trees.fact3.value', {n: FEATURES.tree.hits})], [t('guide.trees.fact4.label'), String(FEATURES.tree.xp), SKILLS.foraging.icon]]},
    t('guide.trees.p3', {r: NEEDS.shade.r})], see: ['clear', 'conditions', 'crafting', 'skill-foraging']});
E({id: 'bushes', ch: 'trees', title: t('guide.bushes.title'), art: ITEMS.berry.art, u: 'skill:foraging', pics: [{sp: [ITEMS.berry.art, ITEMS.herb.art, ITEMS.mushroom.art, ITEMS.glowcap.art], cap: t('guide.bushes.cap.1')}],
  body: g => [t('guide.bushes.p1', {cost: BUSH_PLANT}),
    {rows: Object.values(BUSHES).map(b => ({art: b.art[1], name: b.name, text: b.rare ? t('guide.bushes.rowtext.rare', {lvl: b.lvl, cut: b.cut, n: b.n, time: mins(b.grow), item: itemName(b.rare.item).toLowerCase(), rlvl: b.rare.lvl}) : t('guide.bushes.rowtext', {lvl: b.lvl, cut: b.cut, n: b.n, time: mins(b.grow)})}))},
    t('guide.bushes.p2')], see: ['cooking', 'brewing', 'skill-foraging']});
E({id: 'flowers', ch: 'trees', title: t('guide.flowers.title'), art: ['goods8', 8, 7, 2], u: 'tool:flower', pics: [{sp: FLOWERS.map((f, i) => ['wild8', 8, 6 + (i % 2), 1 + (i >> 1)]).slice(0, 2).concat([['goods8', 8, 7, 2]]), cap: t('guide.flowers.cap.1')}],
  body: g => [t('guide.flowers.p1', {n: FLOWER_COST}), t('guide.flowers.p2')], see: ['conditions', 'orchard', 'hoe']});
E({id: 'clear', ch: 'trees', title: t('guide.clear.title'), art: ICON.sign, pics: [{sp: [ICON.sign, ITEMS.wood.art, ITEMS.stone.art], cap: t('guide.clear.cap.1')}],
  body: g => [t('guide.clear.p1'), t('guide.clear.p2', {n: CLEAR_COST.tree}),
    {facts: [[t('guide.clear.fact1.label'), coins(CLEAR_COST.tree), ITEMS.wood.art], [t('guide.clear.fact2.label'), coins(CLEAR_COST.rock), ITEMS.stone.art]]}], see: ['trees', 'rocks']});

// ===== Pets =====
E({id: 'hatching', ch: 'pets', title: t('guide.hatching.title'), art: ['items8', 8, 0, 0], u: 'tab:pets', pics: [{plate: 'nest', cap: t('guide.hatching.cap.1')}, {sp: [], cap: t('guide.hatching.cap.2'), eggs: true}],
  body: g => [t('guide.hatching.p1', {n: HATCH_TIME}), t('guide.hatching.p2', {n: EGG_GROWTH, trips: BABY_TRIPS}),
    {rows: petsOpen(g).map(k => ({art: eggArt(k), name: PETS[k].name, text: t('guide.hatching.rowtext', {coins: PETS[k].egg.coins, food: PETS[k].egg.food, fav: WORK_LABELS[PETS[k].fav].toLowerCase()})}))},
    t('guide.hatching.p3')], see: ['b-nest', 'jobs', 'trips']});
E({id: 'jobs', ch: 'pets', title: t('guide.jobs.title'), art: PETS.frog.art, u: 'tab:pets', pics: [{sp: [PETS.frog.art, PETS.raccoon.art, PETS.hedgehog.art, PETS.snail.art], cap: t('guide.jobs.cap.1')}],
  body: g => [t('guide.jobs.p1', {list: Object.values(WORKS).join(', ').toLowerCase()}),
    t('guide.jobs.p2', {a: Math.round((1.3 - 1) * 100), pct: pct(PET_XP)}),
    {rows: petsOpen(g).map(k => ({art: PETS[k].art, name: PETS[k].name, text: t('guide.jobs.rowtext', {fav: WORK_LABELS[PETS[k].fav].toLowerCase(), blurb: PETS[k].blurb})}))}], see: ['moods', 'pet-levels', 'pet-care']});
E({id: 'pet-care', ch: 'pets', title: t('guide.pet-care.title'), art: ICON.food, u: 'tab:pets', pics: [{plate: 'kennel', cap: t('guide.pet-care.cap.1')}, {sp: [ICON.food, ['items8', 8, 0, 0]], cap: t('guide.pet-care.cap.2')}],
  body: g => [t('guide.pet-care.p1'), t('guide.pet-care.p2', {per: CHARM.per, max: CHARM.max}),
    {facts: [[t('guide.pet-care.fact1.label'), t('guide.secs', {n: REST_TIME}), UIA.clock], [t('guide.pet-care.fact2.label', {per: CHARM.per}), t('guide.pet-care.fact2.value', {max: CHARM.max})]]}], see: ['b-kennel', 'b-playmat', 'decor']});
E({id: 'moods', ch: 'pets', title: t('guide.moods.title'), art: ICON.heart, u: 'sys:mood', pics: [{sp: [ICON.heart, ICON.food, ICON.star], cap: t('guide.moods.cap.1')}],
  body: g => [t('guide.moods.p1', {list: STAT_ORDER.filter(k => g.fl >= UNLOCKS[STATS[k].unlock]).map(k => STATS[k].label).join(', ')}),
    {rows: Object.values(MOOD.tiers).map(tier => { const base = tier.speed ? t('guide.moods.bonus', {speed: pct(tier.speed), xp: pct(tier.xp)}) : t('guide.moods.nobonus'); return {art: ICON.heart, name: tier.label, text: tier.item ? t('guide.moods.itemchance', {text: base, item: pct(tier.item)}) : base}; })},
    t('guide.moods.p2')], see: ['traits-pets', 'pet-care', 'b-playmat']});
E({id: 'traits-pets', ch: 'pets', title: t('guide.traits-pets.title'), art: ICON.star, u: 'sys:traits', pics: [{sp: [ICON.star, ICON.heart], cap: t('guide.traits-pets.cap.1')}],
  body: g => [t('guide.traits-pets.p1'), {rows: Object.values(TRAITS).map(tr => ({art: ICON.star, name: tr.label, text: tr.text}))}], see: ['moods']});
E({id: 'pet-levels', ch: 'pets', title: t('guide.pet-levels.title'), art: UIA.star, u: 'tab:pets', pics: [{sp: [PETS.frog.art, UIA.star, PETS.frog.art], cap: t('guide.pet-levels.cap.1')}],
  body: g => [t('guide.pet-levels.p1'),
    {rows: [{art: UIA.star, name: t('guide.pet-levels.row1.name'), text: t('guide.pet-levels.row1.text', {pct: pct(PET_LV.speed), max: PET_LV.max})},
      {art: ICON.heart, name: t('guide.pet-levels.row2.name'), text: t('guide.pet-levels.row2.text', {max: PET_LV.max, cap: PET_LV.badgeCap})}]},
    {h: t('guide.pet-levels.h1')}, {rows: PET_LV.perks.map(([l, tx]) => ({art: UIA.star, name: t('guide.level', {n: l}), text: tx}))}], see: ['training', 'badges', 'battles']});
E({id: 'training', ch: 'pets', title: t('guide.training.title'), art: BUILDINGS.yard.art, u: 'build:yard', pics: [{plate: 'yard', cap: t('guide.training.cap.1')}],
  body: g => [t('guide.training.p1', {time: PET_LV.yardTime, xp: PET_LV.yard}),
    t('guide.training.p2', {max: TRAIN.max}),
    {facts: [[t('guide.training.fact1.label'), t('guide.training.fact.value', {coins: TRAIN.coins(0), food: TRAIN.food(0)}), ICON.coin], [t('guide.training.fact2.label', {n: TRAIN.max}), t('guide.training.fact.value', {coins: TRAIN.coins(TRAIN.max - 1), food: TRAIN.food(TRAIN.max - 1)})]]}], see: ['b-yard', 'pet-levels']});

// ===== Skills & perks =====
E({id: 'skills', ch: 'skills', title: t('guide.skills.title'), art: UIA.star, u: 'tab:skills', pics: [{sp: SKILL_ORDER.map(k => SKILLS[k].icon), cap: t('guide.skills.cap.1')}],
  body: g => [t('guide.skills.p1', {max: MAX_LEVEL}),
    t('guide.skills.p2', {pct: pct(PET_XP)}),
    {rows: SKILL_ORDER.map(k => { const u = UNLOCKS['skill:' + k]; return u && u > g.fl ? {art: UIA.lock, name: '???', text: farmLevel(u)} : {art: SKILLS[k].icon, name: t('guide.skills.rowname', {name: SKILLS[k].name, lv: g.lv(k)}), text: SKILLS[k].about}; })}], see: ['level']});
for (const k of SKILL_ORDER) E({id: 'skill-' + k, ch: 'skills', title: SKILLS[k].name, art: SKILLS[k].icon, u: UNLOCKS['skill:' + k] ? 'skill:' + k : 'tab:skills', pics: [{sp: [SKILLS[k].icon], cap: SKILLS[k].name.toUpperCase()}],
  body: g => [SKILLS[k].about, t('guide.skills.yourlevel', {n: g.lv(k)}), {h: t('guide.skills.h1')}, {rows: PERKS[k].map(([l, tx]) => ({art: g.lv(k) >= l ? UIA.star : UIA.lock, name: t('guide.level', {n: l}), text: tx}))},
    t(`guide.skillnote.${k}`)],
  see: k === 'farming' ? ['plant'] : k === 'fishing' ? ['ponds', 'fish'] : k === 'cooking' ? ['cooking'] : k === 'foraging' ? ['bushes', 'trees'] : k === 'crafting' ? ['crafting'] : k === 'mining' ? ['rocks', 'ores'] : k === 'brewing' ? ['brewing'] : k === 'beekeeping' ? ['orchard', 'hive'] : ['net']});

// ===== Plant Mastery =====
E({id: 'mastery', ch: 'mastery', title: t('guide.mastery.title'), art: STAR_ART.full, u: 'sys:mastery', pics: [{sp: [STAR_ART.empty, STAR_ART.full, STAR_ART.gold], cap: t('guide.mastery.cap.1')}],
  body: g => { const c = CROPS[0], nd = masteryNeeds(c);
    return [t('guide.mastery.p1', {n: CROPS.length + ORCHARD.length, stars: 3 * (CROPS.length + ORCHARD.length)}),
      {rows: [{art: STAR_ART.empty, name: t('guide.mastery.row1.name'), text: t('guide.mastery.row1.text', {pct: pct(MASTERY.xp)})}, {art: STAR_ART.empty, name: t('guide.mastery.row2.name'), text: t('guide.mastery.row2.text', {pct: pct(MASTERY.coin)})},
        {art: STAR_ART.gold, name: t('guide.mastery.row3.name'), text: t('guide.mastery.row3.text', {n: MASTERY.lump})}]},
      t('guide.mastery.p2', {name: c.name, list: nd.join(', ')}),
      {facts: [[t('guide.mastery.fact1.label'), String(3 * (CROPS.length + ORCHARD.length)), STAR_ART.full], [t('guide.mastery.fact2.label'), t('guide.mastery.fact2.value', {title: MASTERY_TITLE})]]}];
  }, see: ['mastery-marks', 'journal']});
E({id: 'mastery-marks', ch: 'mastery', title: t('guide.mastery-marks.title'), art: STAR_ART.gold, u: 'sys:mastery', pics: [{sp: [STAR_ART.full, ICON.coin, STAR_ART.seal], cap: t('guide.mastery-marks.cap.1')}],
  body: g => [t('guide.mastery-marks.p1'),
    {rows: MASTERY_MARKS.map(m => ({art: g.s && g.fl >= UNLOCKS['sys:mastery'] ? STAR_ART.full : STAR_ART.empty, name: t('guide.mastery-marks.rowname', {n: m.n}), text: coins(m.reward.coins) + (m.perk ? ' · ' + m.text : '')}))},
    t('guide.mastery-marks.p2', {seeds: pct(1 - MASTERY.seeds), pets: pct(MASTERY.pets - 1)})], see: ['mastery', 'journal']});

// ===== Buildings =====
E({id: 'build', ch: 'buildings', title: t('guide.build.title'), art: ITEMS.plank.art, u: 'tab:farm', pics: [{plate: 'farm', cap: t('guide.build.cap.1')}],
  body: g => [t('guide.build.p1'), t('guide.build.p2'), t('guide.build.p3')], see: ['decor', 'b-house']});
E({id: 'rotate', ch: 'buildings', title: t('guide.rotate.title'), art: bld('shed').art, u: 'tab:farm', pics: [{sp: [bld('shed').art, bld('well').art], cap: t('guide.rotate.cap.1')}],
  body: g => [t('guide.rotate.p1'),
    {rows: [{art: ICON.sign, name: t('guide.rotate.row1.name'), text: t('guide.rotate.row1.text')}, {art: bld('crate').art, name: t('guide.rotate.row2.name'), text: t('guide.rotate.row2.text')}]}], see: ['build']});
E({id: 'tabs', ch: 'buildings', title: t('guide.tabs.title'), art: UIA.box, u: 'tab:farm', pics: [{sp: [bld('bench').art, bld('quarry').art, bld('pot').art], cap: t('guide.tabs.cap.1')}],
  body: g => [t('guide.tabs.p1'),
    {rows: [{art: ITEMS.plank.art, name: t('guide.tabs.row1.name'), text: BUILD_TABS.map(tb => tb[1]).join(', ')}, {art: UIA.box, name: t('guide.tabs.row2.name'), text: ITEM_TABS.map(tb => tb[1]).join(', ')}, {art: ICON.seeds, name: t('guide.tabs.row3.name'), text: t('guide.tabs.row3.text', {shade: NEEDS.shade.tab, bloom: NEEDS.bloom.tab})}]}], see: ['build', 'conditions']});
const SKIP = new Set(['hive', 'cab_drop', 'cab_reels', 'cab_hilo']);
E({id: 'b-house', ch: 'buildings', title: bld('house').label, art: bld('house').art, pics: [{plate: 'house', cap: t('guide.b-house.cap.1')}],
  body: g => [bld('house').blurb, ...HOW.house, {facts: [[t('guide.bfact.size'), cells(2, 2)], [t('guide.bfact.many'), t('guide.bfact.one')]]}], see: ['b-crate', 'b-well']});
for (const k of BUILD_ORDER) if (!SKIP.has(k)) E({id: 'b-' + k, ch: 'buildings', title: bld(k).label, art: bld(k).art, u: 'build:' + k, pics: [{plate: k, cap: bld(k).label.toUpperCase()}],
  body: g => [bld(k).blurb, ...(HOW[k] || []), {facts: buildFacts(k)}],
  see: {pot: ['cooking', 'stations'], bench: ['crafting', 'stations'], cauldron: ['brewing', 'stations'], nest: ['hatching'], fishpond: ['ponds'], board: ['orders'], balloon: ['trips'], ring: ['route', 'battles'], yard: ['training'], greenhouse: ['grades'], shed: ['plant'], kennel: ['pet-care'], playmat: ['moods'], sprinkler: ['water'], well: ['water'], crate: ['money'], quarry: ['quarry'], mill: ['workshops'], jamhouse: ['workshops'], press: ['workshops'], loom: ['workshops'], wagon: ['wagon']}[k] || []});
E({id: 'decor', ch: 'buildings', title: t('guide.decor.title'), art: bld('lamp').art, u: 'build:fence', pics: [{sp: DECOR_ORDER.slice(0, 8).map(k => bld(k).art), cap: t('guide.decor.cap.1')}],
  body: g => [t('guide.decor.p1', {per: CHARM.per, max: CHARM.max}),
    {rows: DECOR_ORDER.filter(k => !UNLOCKS['build:' + k] || g.fl >= UNLOCKS['build:' + k]).map(k => ({art: bld(k).art, name: bld(k).label, text: t('guide.decor.rowtext', {cost: costText(bld(k).cost(0)), n: bld(k).decor})}))},
    t('guide.decor.p2')], see: ['pet-care']});

// ===== Cooking, crafting & brewing =====
const recipeRows = (g, st, lvKey) => RECIPE_ORDER.filter(id => RECIPES[id].station === st && !RECIPES[id].ribbons && RECIPES[id].lvl <= g.lv(lvKey) && !RECIPES[id].out.tool)
  .map(id => ({art: recipeArt(RECIPES[id]), name: RECIPES[id].name, text: t('guide.recipe.rowtext', {needs: needText(RECIPES[id]), out: outText(RECIPES[id]), time: RECIPES[id].time})}));
E({id: 'stations', ch: 'cooking', title: t('guide.stations.title'), art: bld('pot').art, u: 'build:pot', pics: [{plate: 'pot', cap: t('guide.stations.cap.1')}, {plate: 'bench', cap: t('guide.stations.cap.2')}, {plate: 'cauldron', cap: t('guide.stations.cap.3')}],
  body: g => [t('guide.stations.p1'), t('guide.stations.p2'),
    {facts: [[t('guide.stations.fact1.label'), t('guide.stations.fact1.value'), bld('pot').art], [t('guide.stations.fact2.label'), t('guide.stations.fact2.value'), bld('bench').art], [t('guide.stations.fact3.label'), t('guide.stations.fact3.value'), bld('cauldron').art]]},
    t('guide.stations.p3')], see: ['cooking', 'crafting', 'brewing']});
E({id: 'cooking', ch: 'cooking', title: t('guide.cooking.title'), art: ICON.food, u: 'build:pot', pics: [{sp: [ICON.food, ITEMS.berry.art, FISH[0].art, produceArt(CROPS[0])], cap: t('guide.cooking.cap.1')}],
  body: g => [t('guide.cooking.p1'),
    t('guide.cooking.p2'), {h: t('guide.cooking.h1')}, {rows: recipeRows(g, 'cooking', 'cooking')}], see: ['stations', 'b-pot', 'skill-cooking', 'gear']});
E({id: 'crafting', ch: 'cooking', title: t('guide.crafting.title'), art: ITEMS.plank.art, u: 'build:bench', pics: [{sp: TOOL_ORDER.map(tl => toolArt(tl, 1)), cap: t('guide.crafting.cap.1')}],
  body: g => [t('guide.crafting.p1'),
    {rows: TOOL_ORDER.map(tl => ({art: toolArt(tl, 1), name: TOOLS[tl].name, text: TOOLS[tl].about}))},
    {h: t('guide.crafting.h1')}, {rows: recipeRows(g, 'crafting', 'crafting')}, t('guide.crafting.p2', {list: TIERS.join(', ').toLowerCase()})], see: ['stations', 'b-bench', 'skill-crafting', 'ores']});
E({id: 'brewing', ch: 'cooking', title: t('guide.brewing.title'), art: ITEMS.fertilizer.art, u: 'build:cauldron', pics: [{sp: [ITEMS.fertilizer.art, ITEMS.tonic.art], cap: t('guide.brewing.cap.1')}],
  body: g => [t('guide.brewing.p1'),
    {rows: [{art: ITEMS.fertilizer.art, name: USES.fertilizer.name, text: t('guide.brewing.row1.text', {pct: pct(USES.fertilizer.boost - 1), n: USES.fertilizer.fert})}, {art: ITEMS.tonic.art, name: USES.tonic.name, text: USES.tonic.about}]},
    {h: t('guide.brewing.h1')}, {rows: recipeRows(g, 'brewing', 'brewing')}], see: ['stations', 'b-cauldron', 'skill-brewing', 'gear']});

// ===== Workshops & the Market Wagon =====
E({id: 'workshops', ch: 'workshops', title: t('guide.workshops.title'), art: bld('mill').art, u: 'build:mill', pics: [{sp: WORKSHOP_ORDER.map(k => bld(k).art), cap: WORKSHOP_ORDER.map(k => bld(k).label.toUpperCase()).join(', ')}, {sp: TRADE.filter((x, i) => i % 5 === 0).slice(0, 5).map(x => x.art), cap: t('guide.workshops.cap.2')}],
  body: g => [t('guide.workshops.p1'),
    {rows: WORKSHOP_ORDER.map(k => g.fl >= UNLOCKS['build:' + k] ? {art: bld(k).art, name: bld(k).label, text: t('guide.workshops.rowtext', {blurb: bld(k).blurb, n: UNLOCKS['build:' + k]})} : {art: UIA.lock, name: '???', text: farmLevel(UNLOCKS['build:' + k])})},
    t('guide.workshops.p2'),
    {h: t('guide.workshops.h1')}, {rows: WS_MADE.map((m, i) => { const slots = t(wsSlots(i + 1) === 1 ? 'guide.queueslot.one' : 'guide.queueslot.other', {n: wsSlots(i + 1)}), time = (1 - 0.1 * i).toFixed(1);
      return {art: bld('mill').art, name: t('guide.level', {n: i + 1}), text: i ? t('guide.workshops.lvtext.up', {slots, time, made: m, cost: costText(wsUpgrade('mill', i))}) : t('guide.workshops.lvtext', {slots, time})}; })},
    t('guide.workshops.p3', {jam: bld('jamhouse').label}),
    {facts: [[t('guide.workshops.fact1.label'), String(TRADE.length), TRADE[0].art], [t('guide.workshops.fact2.label'), String(WS_MAX)], [t('guide.workshops.fact3.label'), t('guide.workshops.fact3.value', {n: wsSpeed(WS_MAX).toFixed(2)})]]}], see: ['wagon', 'crafting', 'stations']});
E({id: 'wagon', ch: 'workshops', title: t('guide.wagon.title'), art: bld('wagon').art, u: 'build:wagon', pics: [{sp: [bld('wagon').art, ICON.coin, ITEMS.plank.art], cap: t('guide.wagon.cap.1')}],
  body: g => [bld('wagon').blurb, t('guide.wagon.p1', {n: WAGON.slots, a: mins(WAGON.time[0]), b: mins(WAGON.time[1]), c: mins(WAGON.gap)}),
    t('guide.wagon.p2', {n: WAGON.pay}),
    {rows: [{art: UIA.lock, name: g.fl >= UNLOCKS['sys:prizes'] ? t('guide.wagon.row1.name') : '???', text: g.fl >= UNLOCKS['sys:prizes'] ? t('guide.wagon.row1.text', {decor: WAGON_DECOR.map(k => bld(k).label.toLowerCase()).join(', '), p1: WAGON_PARTS[0].plank, p2: WAGON_PARTS[2].plank, b1: WAGON_PARTS[0].brick, b2: WAGON_PARTS[2].brick}) : farmLevel(UNLOCKS['sys:prizes'])},
      {art: UIA.lock, name: g.fl >= UNLOCKS['sys:gold'] ? t('guide.wagon.row2.name') : '???', text: g.fl >= UNLOCKS['sys:gold'] ? t('guide.wagon.row2.text', {n: Math.round(1 / WAGON.goldChance), mul: WAGON.goldMul}) : farmLevel(UNLOCKS['sys:gold'])}]},
    {facts: [[t('guide.wagon.fact1.label'), String(WAGON.slots)], [t('guide.wagon.fact2.label'), t('guide.wagon.fact2.value', {n: WAGON.pay}), ICON.coin]].concat(buildFacts('wagon').slice(0, 2))}], see: ['workshops', 'orders']});

// ===== Mining =====
E({id: 'rocks', ch: 'mining', title: t('guide.rocks.title'), art: ITEMS.stone.art, u: 'tool:pick', pics: [{plate: 'rocks', cap: t('guide.rocks.cap.1')}, {sp: [toolArt('pick', 0), ITEMS.stone.art, ITEMS.copper.art], cap: t('guide.rocks.cap.2')}],
  body: g => [t('guide.rocks.p1', {n: ROCK_STONE, time: mins(FEATURES.rock.grow)}),
    {facts: [[t('guide.rocks.fact1.label'), t('guide.rocks.fact1.value', {n: FEATURES.rock.hits}), toolArt('pick', 0)], [t('guide.rocks.fact2.label'), String(ROCK_STONE), ITEMS.stone.art]]}], see: ['ores', 'skill-mining', 'quarry', 'finds']});
E({id: 'ores', ch: 'mining', title: t('guide.ores.title'), art: ITEMS.gem.art, u: 'skill:mining', pics: [{sp: ORES.map(o => ITEMS[o.id].art), cap: t('guide.ores.cap.1')}],
  body: g => [t('guide.ores.p1'),
    {rows: ORES.map(o => ({art: ITEMS[o.id].art, name: g.lv('mining') >= o.lvl ? ITEMS[o.id].name : '???', text: g.lv('mining') >= o.lvl ? t('guide.ores.rowtext', {lvl: o.lvl, n: ITEMS[o.id].value}) : t('guide.lv.mining', {n: o.lvl})}))},
    t('guide.ores.p2')], see: ['crafting', 'rocks']});
E({id: 'quarry', ch: 'mining', title: t('guide.quarry.title'), art: bld('quarry').art, u: 'build:quarry', pics: [{sp: [bld('quarry').art, ITEMS.stone.art, ITEMS.copper.art, ITEMS.gem.art], cap: t('guide.quarry.cap.1')}],
  body: g => [bld('quarry').blurb, t('guide.quarry.p1', {time: mins(QUARRY.time[0]), max: QUARRY.max, stone: QUARRY.stone}),
    t('guide.quarry.p2'),
    {rows: QUARRY.time.map((tm, i) => ({art: bld('quarry').art, name: t('guide.level', {n: i + 1}), text: i < QUARRY.up.length ? t('guide.quarry.rowtext.next', {time: mins(tm), ore: QUARRY.ore[i], cost: costText(QUARRY.up[i])}) : t('guide.quarry.rowtext.top', {time: mins(tm), ore: QUARRY.ore[i]})}))},
    {facts: [[t('guide.bfact.cost'), costText(bld('quarry').cost(0)), ICON.coin], [t('guide.quarry.fact2.label'), String(QUARRY.max), UIA.box], [t('guide.quarry.fact3.label'), String(QUARRY.stone), ITEMS.stone.art]]}], see: ['rocks', 'ores', 'skill-mining']});

// ===== Fishing =====
E({id: 'ponds', ch: 'fishing', title: t('guide.ponds.title'), art: bld('fishpond').art, u: 'build:fishpond', pics: [{plate: 'fishpond', cap: t('guide.ponds.cap.1')}],
  body: g => [t('guide.ponds.p1', {a: FISHING.cast - FISHING.castVar, b: FISHING.cast + FISHING.castVar}),
    t('guide.ponds.p2'),
    {facts: [[t('guide.ponds.fact1.label'), t('guide.ponds.fact1.value', {n: FISHING.cast, v: FISHING.castVar}), UIA.clock], [t('guide.ponds.fact2.label'), t('guide.ponds.fact2.value'), ICON.coin]]}], see: ['fish', 'skill-fishing', 'cooking']});
E({id: 'fish', ch: 'fishing', title: t('guide.fish.title'), art: FISH[0].art, u: 'skill:fishing', pics: [{sp: FISH.map(f => f.art), cap: t('guide.fish.cap.1')}],
  body: g => [t('guide.fish.p1'),
    {rows: FISH.map(f => ({art: f.art, name: g.lv('fishing') >= f.lvl ? f.name : '???', text: g.lv('fishing') >= f.lvl ? t('guide.fish.rowtext', {lvl: f.lvl, value: f.value, desc: f.desc}) : t('guide.lv.fishing', {n: f.lvl})}))}], see: ['ponds', 'cooking']});

// ===== Critters =====
E({id: 'net', ch: 'critters', title: t('guide.net.title'), art: ['goods8', 8, 5, 3], u: 'tool:net', pics: [{sp: [['goods8', 8, 5, 3], CRITTERS.butterfly.art[0], CRITTERS.firefly.art[0]], cap: t('guide.net.cap.1')}],
  body: g => [t('guide.net.p1', {max: CATCH.max, n: CATCH.every}),
    t('guide.net.p2', {pct: pct(CATCH.chance(1))})], see: ['critters-list', 'skill-catching']});
E({id: 'critters-list', ch: 'critters', title: t('guide.critters-list.title'), art: CRITTERS.butterfly.art[0], u: 'tool:net', pics: [{sp: CRITTER_ORDER.map(k => CRITTERS[k].art[0]), cap: t('guide.critters-list.cap.1')}],
  body: g => [t('guide.critters-list.p1'), {rows: CRITTER_ORDER.map(k => { const c = CRITTERS[k]; return g.lv('catching') >= c.lvl ? {art: c.art[0], name: c.name, text: t(c.when === 'night' ? 'guide.critters-list.rowtext.night' : 'guide.critters-list.rowtext.day', {coins: c.coins, lvl: c.lvl})} : {art: UIA.lock, name: '???', text: t('guide.lv.catching', {n: c.lvl})}; })}], see: ['net', 'time']});

// ===== Land =====
E({id: 'buy-land', ch: 'land', title: t('guide.buy-land.title'), art: LAND_ART, u: 'build:land', pics: [{plate: 'farm', cap: t('guide.buy-land.cap.1')}],
  body: g => [t('guide.buy-land.p1', {n: CHUNK.size}),
    t('guide.buy-land.p2'),
    t('guide.buy-land.p3'),
    {facts: [[t('guide.buy-land.fact1.label'), t('guide.buy-land.fact1.value', {a: CHUNK.price(1), b: CHUNK.price(2), c: CHUNK.price(3)}), ICON.coin], [t('guide.buy-land.fact2.label'), cells(CHUNK.size, CHUNK.size), LAND_ART]]}], see: ['finds', 'hoe']});
E({id: 'finds', ch: 'land', title: t('guide.finds.title'), art: ITEMS.glowcap.art, u: 'build:land', pics: [{sp: [ITEMS.sapling.art, ITEMS.berry.art, ITEMS.stone.art, ORCHARD[0].art], cap: t('guide.finds.cap.1')}],
  body: g => { const F = SCATTER.finds;
    return [t('guide.finds.p1', {trees: range(SCATTER.tree), rocks: range(SCATTER.rock), bushes: range(SCATTER.bush), flowers: range(SCATTER.flower)}),
      t('guide.finds.p2', {n: Math.round(1 / SCATTER.find)}),
      {rows: [{art: ITEMS.stone.art, name: t('guide.finds.row1.name'), text: t('guide.finds.row1.text', {n: range(F.outcrop.rock)})}, {art: ITEMS.wood.art, name: t('guide.finds.row2.name'), text: t('guide.finds.row2.text', {trees: F.grove.tree[0], bushes: F.grove.bush[0]})},
        {art: ['goods8', 8, 7, 2], name: t('guide.finds.row3.name'), text: t('guide.finds.row3.text', {n: range(F.flowerpatch.flower)})}, {art: ORCHARD[0].art, name: t('guide.finds.row4.name'), text: t('guide.finds.row4.text', {n: range(SCATTER.orchardTier)})}]},
      t('guide.finds.p3')];
  }, see: ['buy-land', 'bushes', 'ores', 'conditions']});

// ===== Orders, milestones & Journal =====
E({id: 'journal', ch: 'orders', title: t('guide.journal.title'), art: UIA.page, pics: [{sp: [UIA.page, ICON.star, UIA.lock], cap: t('guide.journal.cap.1')}],
  body: g => [t('guide.journal.p1'),
    t('guide.journal.p2'),
    {rows: LOG_PAGES.map(p => ({art: UIA.page, name: p.name, text: t('guide.journal.rowtext', {n: p.ids.filter(id => g.s.log[id]).length, total: p.ids.length})}))}], see: ['milestones']});
E({id: 'milestones', ch: 'orders', title: t('guide.milestones.title'), art: ICON.star, pics: [{sp: [ICON.star, ICON.coin, ICON.food], cap: t('guide.milestones.cap.1')}],
  body: g => [t('guide.milestones.p1'),
    {facts: [[t('guide.milestones.fact1.label'), t('guide.milestones.fact1.value', {n: GOALS.filter(q => g.s.claimed['g:' + q.id]).length, total: GOALS.length}), ICON.star]]}, t('guide.milestones.p2')], see: ['journal']});
E({id: 'orders', ch: 'orders', title: t('guide.orders.title'), art: bld('board').art, u: 'build:board', pics: [{plate: 'board', cap: t('guide.orders.cap.1')}],
  body: g => [t('guide.orders.p1', {slots: ORDERS.slots, n: ORDERS.every}),
    t('guide.orders.p2', {n: ORDERS.pay})], see: ['b-board', 'money']});

// ===== Expeditions =====
E({id: 'trips', ch: 'trips', title: t('guide.trips.title'), art: bld('balloon').art, u: 'build:balloon', pics: [{plate: 'balloon', cap: t('guide.trips.cap.1')}],
  body: g => [t('guide.trips.p1', {n: MAX_CREW}),
    t('guide.trips.p2'),
    {facts: [[t('guide.trips.fact1.label'), t('guide.trips.fact1.value', {n: MAX_CREW}), PETS.frog.art], [t('guide.trips.fact2.label'), String(PET_LV.trip), UIA.star]]}], see: ['grove', 'quarry', 'b-balloon']});
for (const k of EXPEDITION_ORDER) { const X = EXPEDITIONS[k]; E({id: k === 'grove' ? 'grove' : 'quarry-trip', ch: 'trips', title: X.name, art: k === 'grove' ? ITEMS.sapling.art : ITEMS.stone.art, fl: X.fl, pics: [{sp: X.loot.filter(l => ITEMS[l[0]]).slice(0, 4).map(l => ITEMS[l[0]].art), cap: X.name.toUpperCase()}],
  body: g => [t(`guide.trip.${k}`),
    t('guide.trip.p2', {time: mins(X.time), food: X.food}), {facts: [[t('guide.trip.fact1.label'), farmLevel(X.fl), UIA.lock], [t('guide.trip.fact2.label'), mins(X.time), UIA.clock], [t('guide.trip.fact3.label'), String(X.food), ICON.food]]}], see: ['trips']}); }

// ===== Sky Route & battles =====
E({id: 'route', ch: 'sky', title: t('guide.route.title'), art: ITEMS.iron_shell.art, u: 'build:ring', pics: [{plate: 'ring', cap: t('guide.route.cap.1')}, {sp: [PETS.frog.art, PETS.raccoon.art, PETS.hedgehog.art], cap: t('guide.route.cap.2')}],
  body: g => [t('guide.route.p1', {rows: RUN.rows, bag: RUN.bag}),
    t('guide.route.p2'),
    {facts: [[t('guide.route.fact1.label'), String(RUN.rows)], [t('guide.route.fact2.label'), t('guide.route.fact2.value', {n: RUN.bag})], [t('guide.route.fact3.label'), t('guide.route.fact3.value', {max: RUN.heatMax})]]}, t('guide.route.p3')], see: ['battles', 'gear', 'badges']});
E({id: 'battles', ch: 'sky', title: t('guide.battles.title'), art: PETS.frog.art, u: 'build:ring', pics: [{sp: [PETS.frog.art, PETS.raccoon.art], cap: t('guide.battles.cap.1')}],
  body: g => [t('guide.battles.p1', {strong: STRONG, weak: WEAK, stab: STAB}),
    t('guide.battles.p2'),
    {facts: [[t('guide.battles.fact1.label'), t('guide.battles.fact1.value', {n: TYPES.length, list: TYPES.join(', ')})], [t('guide.battles.fact2.label'), t('guide.battles.fact2.value', {n: STRONG})], [t('guide.battles.fact3.label'), t('guide.battles.fact3.value', {n: WEAK})]]}, t('guide.battles.p3')], see: ['gear', 'moods']});
E({id: 'gear', ch: 'sky', title: t('guide.gear.title'), art: ITEMS.iron_shell.art, u: 'build:ring', pics: [{sp: ['iron_shell', 'wind_chime', 'brew_heal', 'fish_pie'].map(id => ITEMS[id].art), cap: t('guide.gear.cap.1')}],
  body: g => [t('guide.gear.p1'),
    {rows: ['iron_shell', 'wind_chime', 'brew_heal', 'fish_pie'].map(id => ({art: ITEMS[id].art, name: ITEMS[id].name, text: RECIPES[id].blurb}))}, t('guide.gear.p2')], see: ['crafting', 'brewing', 'cooking']});
E({id: 'badges', ch: 'sky', title: t('guide.badges.title'), art: ITEMS.fossil_charm.art, u: 'build:ring', pics: [{sp: [ICON.star, ICON.heart], cap: t('guide.badges.cap.1')}],
  body: g => { const got = BADGE_ORDER.filter(b => g.s.battle && g.s.battle.badges.includes(b));
    return [t('guide.badges.p1', {n: PET_LV.badgeCap}),
      {rows: got.length ? got.map(b => ({art: ICON.star, name: BADGES[b].name, text: BADGES[b].text})) : [{art: UIA.lock, name: '???', text: t('guide.badges.row1.text')}]},
      t('guide.badges.p2', {n: BADGE_ORDER.length})];
  }, see: ['route', 'pet-levels']});

// ===== Arcade =====
E({id: 'arcade', ch: 'arcade', title: t('guide.arcade.title'), art: ICON.star, u: 'build:cab_drop', pics: [{plate: 'arcade', cap: t('guide.arcade.cap.1')}],
  body: g => [t('guide.arcade.p1', {n: ARCADE.floors, shops: andList(ARCADE.shops)}),
    t('guide.arcade.p2', {n: playCost(g.fl)}),
    {facts: [[t('guide.arcade.fact1.label'), String(ARCADE.floors)], [t('guide.arcade.fact2.label'), String(ARCADE.hearts)], [t('guide.arcade.fact3.label'), coins(playCost(g.fl)), ICON.coin], [t('guide.arcade.fact4.label'), t('guide.arcade.fact4.value', {max: ARCADE.heatMax})]]}], see: ['arcade-prizes', 'arcade-bonus']});
for (const c of CABS) E({id: 'cab-' + c.slice(4), ch: 'arcade', title: bld(c).label, art: bld(c).art, u: 'build:' + c, pics: [{plate: 'arcade', cap: bld(c).label.toUpperCase()}],
  body: g => [bld(c).blurb, {facts: buildFacts(c)}, t('guide.cab.p1', {n: ARCADE.floors, text: ARCADE_BONUS[c].text.toLowerCase()})], see: ['arcade', 'arcade-bonus']});
E({id: 'arcade-prizes', ch: 'arcade', title: t('guide.arcade-prizes.title'), art: ICON.star, u: 'build:cab_drop', pics: [{sp: [ICON.star, ICON.coin], cap: t('guide.arcade-prizes.cap.1')}],
  body: g => [t('guide.arcade-prizes.p1'),
    {rows: PRIZES.filter(p => !p.cab).map(p => ({art: ICON.star, name: p.name, text: t('guide.arcade-prizes.rowtext', {text: p.text, n: p.cost})}))}], see: ['arcade']});
E({id: 'arcade-bonus', ch: 'arcade', title: t('guide.arcade-bonus.title'), art: ICON.star, u: 'build:cab_drop', pics: [{sp: [ICON.star, ICON.coin, ICON.heart], cap: t('guide.arcade-bonus.cap.1')}],
  body: g => [t('guide.arcade-bonus.p1', {n: ARCADE.floors}), {rows: CABS.map(c => ({art: bld(c).art, name: bld(c).label, text: ARCADE_BONUS[c].text}))}], see: ['arcade']});

// ---------- lookups ----------
// the plates that exist in public/guide/ (tools/claude_guide_plates.cjs); an entry may ask for another plate and it is simply left out
export const PLATES = new Set('arcade balloon bench board cauldron crate farm fishpond greenhouse hive house kennel nest night orchard playmat pot rocks shed sprinkler well woods yard'.split(' '));
export const BY_ID = Object.fromEntries(ENTRIES.map(e => [e.id, e]));
export const lockLevel = e => e.u ? UNLOCKS[e.u] || 1 : e.fl || 1;
