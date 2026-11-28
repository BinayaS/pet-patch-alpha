// Milestones and collection log pages, with one-time rewards. Ids are saved (s.claimed['g:<id>'] / ['log:<id>']):
// never rename or reuse one. Texts fit the NEXT chip on a phone (about 22 characters). Order in GOALS is the order the "NEXT" hint walks through; a goal can be done out of order.
import {CROPS, ORCHARD, FISH, ITEMS, PETS, CRITTERS, CRITTER_ORDER, BUILDINGS, TRADE} from './data.js';
import * as S from './sim.js';

const lv = (s, k) => S.levelOf(s, k);
const built = (s, k) => S.readyOf(s, k).length > 0;   // finished, not a site (a site can be cancelled for a refund)
// reward helpers: coins only, or coins plus items / food
const c = coins => ({coins});

// Order = the unlock ladder (Farm levels in UNLOCKS, data.js). `unlock` (an UNLOCKS id) hides a goal until its feature is open.
export const GOALS = [
  // Farm level 1: the first minutes
  {id: 'plant4',    text: 'Plant 4 crops', tab: 'crops', done: s => (s.stats.planted || 0) >= 4, reward: c(10)},
  {id: 'pick10',    text: 'Pick 10 crops', tab: 'crops', done: s => s.stats.harvested >= 10, reward: c(15)},
  {id: 'sell',      text: 'Sell something', tab: 'storage', done: s => (s.stats.sold || 0) > 0, reward: c(10)},
  {id: 'fl2',       text: 'Reach Farm level 2', tab: 'skills', done: s => S.farmLevel(s) >= 2, reward: c(15)},
  {id: 'sunbell',   text: 'Unlock Sunbell seeds', tab: 'crops', done: s => s.crops.includes('sunbell'), reward: c(20)},
  // level 3
  {id: 'crate',     text: 'Build a Crate', tab: 'farm', unlock: 'build:crate', done: s => built(s, 'crate'), reward: c(30)},
  {id: 'path',      text: 'Lay a path', tab: 'crops', unlock: 'tool:path', done: s => s.tiles.some(t => t.road), reward: c(15)},
  // level 4
  {id: 'fl4',       text: 'Reach Farm level 4', tab: 'skills', done: s => S.farmLevel(s) >= 4, reward: c(25)},
  {id: 'well',      text: 'Build a Well', tab: 'farm', unlock: 'build:well', done: s => built(s, 'well'), reward: c(30)},
  {id: 'grade1',    text: 'Grow an Uncommon crop', tab: 'crops', unlock: 'sys:grades', done: s => (s.stats.bestGrade || 0) >= 1, reward: c(100)},   // grades open at Farm level 4 (ids are saved)
  // level 5
  {id: 'fl5',       text: 'Reach Farm level 5', tab: 'skills', done: s => S.farmLevel(s) >= 5, reward: c(30)},
  {id: 'nest',      text: 'Build a Nest', tab: 'farm', unlock: 'build:nest', done: s => built(s, 'nest'), reward: {food: 6}},
  {id: 'pet',       text: 'Hatch a pet', tab: 'pets', unlock: 'egg:frog', done: s => s.agents.length > 1, reward: c(40)},
  {id: 'pot',       text: 'Build a Feed pot', tab: 'farm', unlock: 'build:pot', done: s => built(s, 'pot'), reward: c(40)},   // the pot opens with the pets: they need its food
  {id: 'cook',      text: 'Cook pet food', tab: 'storage', unlock: 'build:pot', done: s => s.stats.cooked > 0, reward: {food: 8}},
  {id: 'farm5',     text: 'Reach Farming 5', tab: 'skills', done: s => lv(s, 'farming') >= 5, reward: c(80)},
  {id: 'cook3',     text: 'Reach Cooking 3', tab: 'skills', unlock: 'skill:cooking', done: s => lv(s, 'cooking') >= 3, reward: c(60)},
  // level 6
  {id: 'land',      text: 'Buy more land', tab: 'farm', unlock: 'build:land', done: s => s.chunks.length > 1, reward: c(60)},
  {id: 'fl6',       text: 'Reach Farm level 6', tab: 'skills', done: s => S.farmLevel(s) >= 6, reward: c(100)},
  // level 7
  {id: 'shed',      text: 'Build a Seed Shed', tab: 'farm', unlock: 'build:shed', done: s => built(s, 'shed'), reward: c(60)},
  // level 8 (Foraging: trees and bushes grow on grass)
  {id: 'woods',     text: 'Plant a tree', tab: 'crops', unlock: 'item:sapling', done: s => (s.stats.trees || 0) > 0, reward: {coins: 60, items: {sapling: 2}}},
  {id: 'axe',       text: 'Mark a tree to chop', tab: 'crops', unlock: 'tool:axe', done: s => (s.stats.chopped || 0) > 0 || S.featTiles(s).some(t => t.n.mark && t.n.k === 'tree'), reward: c(30)},
  {id: 'mut3',      text: 'Find 3 mutations', tab: 'farm', unlock: 'sys:mutations', done: s => (s.stats.mutated || 0) >= 3, reward: c(250)},   // mutations open at Farm level 8
  // level 9
  {id: 'bench',     text: 'Build a Workbench', tab: 'farm', unlock: 'build:bench', done: s => built(s, 'bench'), reward: {items: {wood: 6}}},
  {id: 'plank',     text: 'Make planks', tab: 'farm', unlock: 'build:bench', done: s => !!s.log.plank, reward: c(60)},
  {id: 'decor',     text: 'Build some decor', tab: 'farm', unlock: 'build:seat', done: s => s.buildings.some(b => BUILDINGS[b.kind].decor && S.ready(b)), reward: c(40)},
  {id: 'charm10',   text: 'Reach 10 charm', tab: 'farm', unlock: 'build:seat', done: s => S.charmOf(s) >= 10, reward: c(150)},
  {id: 'fl10',      text: 'Reach Farm level 10', tab: 'skills', done: s => S.farmLevel(s) >= 10, reward: c(150)},
  // level 10 (fishing opens with the Fishing pond)
  {id: 'dock',      text: 'Build a Fishing pond', tab: 'farm', unlock: 'build:fishpond', done: s => built(s, 'fishpond'), reward: c(25)},   // id kept from the old Dock goal: saves keep it paid
  {id: 'fish',      text: 'Catch a sky fish', tab: 'farm', unlock: 'build:fishpond', done: s => s.stats.caught > 0, reward: c(25)},
  {id: 'fish6',     text: 'Reach Fishing 6', tab: 'skills', unlock: 'skill:fishing', done: s => lv(s, 'fishing') >= 6, reward: c(100)},
  // level 11
  {id: 'board',     text: 'Build a Notice board', tab: 'farm', unlock: 'build:board', done: s => built(s, 'board'), reward: c(60)},
  {id: 'order',     text: 'Deliver an order', tab: 'farm', unlock: 'build:board', done: s => (s.stats.orders || 0) > 0, reward: c(80)},
  {id: 'fl12',      text: 'Reach Farm level 12', tab: 'skills', done: s => S.farmLevel(s) >= 12, reward: c(200)},
  {id: 'stars10',   text: 'Earn 10 Mastery stars', tab: 'log', unlock: 'sys:mastery', done: s => S.masteryTotal(s) >= 10, reward: c(500)},
  {id: 'special',   text: 'Grow a Special crop', tab: 'farm', unlock: 'build:greenhouse', done: s => (s.stats.bestGrade || 0) >= 3, reward: c(500)},   // the Greenhouse opens at Farm level 12
  // level 13
  {id: 'mine',      text: 'Mine a rock', tab: 'crops', unlock: 'tool:pick', done: s => (s.stats.mined || 0) > 0, reward: c(60)},
  {id: 'copper',    text: 'Make a copper tool', tab: 'skills', unlock: 'skill:mining', done: s => Object.values(s.tools).some(k => k > 0), reward: c(120)},
  // level 15
  {id: 'cauldron',  text: 'Build a Cauldron', tab: 'farm', unlock: 'build:cauldron', done: s => built(s, 'cauldron'), reward: c(100)},
  {id: 'fert',      text: 'Brew fertilizer', tab: 'storage', unlock: 'build:cauldron', done: s => !!s.log.fertilizer, reward: {items: {fertilizer: 3}}},
  {id: 'charm30',   text: 'Reach 30 charm', tab: 'farm', unlock: 'build:statue', done: s => S.charmOf(s) >= 30, reward: c(400)},
  // level 17
  {id: 'sprinkler', text: 'Build a Sprinkler', tab: 'farm', unlock: 'build:sprinkler', done: s => built(s, 'sprinkler'), reward: c(150)},
  {id: 'yard',      text: 'Build a Training yard', tab: 'farm', unlock: 'build:yard', done: s => built(s, 'yard'), reward: c(150)},
  // level 19
  {id: 'balloon',   text: 'Build the Sky balloon', tab: 'farm', unlock: 'build:balloon', done: s => built(s, 'balloon'), reward: {food: 20}},
  {id: 'trip',      text: 'Send pets on a trip', tab: 'farm', unlock: 'build:balloon', done: s => (s.stats.trips || 0) > 0 || !!s.trip, reward: c(150)},
  {id: 'rare',      text: 'Find a rare seed', tab: 'farm', unlock: 'build:balloon', done: s => s.crops.some(id => S.cropById[id].rare), reward: c(300)},
  {id: 'fl20',      text: 'Reach Farm level 20', tab: 'skills', done: s => S.farmLevel(s) >= 20, reward: c(400)},
  // level 22
  {id: 'flowers',   text: 'Plant wild flowers', tab: 'crops', unlock: 'tool:flower', done: s => (s.stats.flowers || 0) > 0, reward: c(200)},
  {id: 'net',       text: 'Catch a critter', tab: 'crops', unlock: 'tool:net', done: s => (s.stats.critters || 0) > 0, reward: c(40)},
  {id: 'firefly',   text: 'Net a firefly at night', tab: 'crops', unlock: 'tool:net', done: s => !!s.log['c:firefly'], reward: c(80)},
  {id: 'hive',      text: 'Build a Beehive', tab: 'farm', unlock: 'build:hive', done: s => built(s, 'hive'), reward: {items: {plank: 3}}},
  {id: 'honey',     text: 'Collect honey', tab: 'storage', unlock: 'build:hive', done: s => !!s.log.honey, reward: c(80)},
  {id: 'candle',    text: 'Make a candle', tab: 'farm', unlock: 'build:hive', done: s => !!s.log.candle, reward: c(120)},
  {id: 'logpage',  text: 'Fill a whole Log page', tab: 'log', done: s => LOG_PAGES.some(p => pageDone(s, p)), reward: c(300)},
  // Mastery & Workshops (Part 7)
  {id: 'mill',      text: 'Build a Mill', tab: 'farm', unlock: 'build:mill', done: s => built(s, 'mill'), reward: {items: {plank: 6, brick: 4}}},
  {id: 'goods20',   text: 'Make 20 trade goods', tab: 'farm', unlock: 'build:mill', done: s => (s.stats.goods || 0) >= 20, reward: c(1500)},
  {id: 'wagon',     text: 'Build the Market wagon', tab: 'farm', unlock: 'build:wagon', done: s => built(s, 'wagon'), reward: c(1000)},
  {id: 'contract',  text: 'Fill a wagon contract', tab: 'farm', unlock: 'build:wagon', done: s => (s.stats.contracts || 0) > 0, reward: c(2000)},
];
// a goal is open when the feature it needs is unlocked (no `unlock` = always open)
export const goalOpen = (s, g) => !g.unlock || S.isUnlocked(s, g.unlock);
// the first n goals that are open and not done, in list order (the NEXT hint walks through these)
export const nextGoals = (s, n = 1) => { const out = []; for (const g of GOALS) { if (out.length >= n) break; if (goalOpen(s, g) && !goalDone(s, g)) out.push(g); } return out; };

// Collection log pages: ids are item ids, plus 'c:<critter>' and 'p:<pet>'. A full page pays its reward once.
export const LOG_PAGES = [
  {id: 'crops', name: 'Crops', ids: CROPS.map(c => c.id), reward: c(400)},
  {id: 'fish', name: 'Fish', ids: FISH.map(f => f.id), reward: c(300)},
  {id: 'forage', name: 'Forage', ids: Object.keys(ITEMS).filter(id => ['forage', 'wood', 'fungus', 'bee'].includes(ITEMS[id].kind) && !ORCHARD.some(o => o.honey === id && o.ord > 1)), reward: c(400)},   // the 7 orchard honeys are not on this page (the top one needs Beekeeping 20)
  {id: 'ores', name: 'Ores and gems', ids: Object.keys(ITEMS).filter(id => ['ore', 'gem'].includes(ITEMS[id].kind)), reward: c(400)},
  {id: 'made', name: 'Made', ids: Object.keys(ITEMS).filter(id => ['made', 'brew'].includes(ITEMS[id].kind)), reward: c(300)},
  {id: 'trade', name: 'Trade goods', ids: TRADE.map(g => g.id), reward: c(6000)},
  {id: 'critters', name: 'Critters', ids: CRITTER_ORDER.map(k => 'c:' + k), reward: c(500)},
  {id: 'pets', name: 'Pets', ids: Object.keys(PETS).map(k => 'p:' + k), reward: c(600)},
];
export const pageDone = (s, p) => p.ids.every(id => s.log[id]);

// what a log id is: {name, art}
export function logEntry(id) {
  if (id.startsWith('c:')) { const C = CRITTERS[id.slice(2)]; return C && {name: C.name, art: C.art[0], kind: 'critter'}; }
  if (id.startsWith('p:')) { const P = PETS[id.slice(2)]; return P && {name: P.name, art: P.art, kind: 'pet'}; }
  const it = ITEMS[id]; return it && {name: it.name, art: it.art, kind: it.kind};
}

// Pays every finished goal and full page not paid yet. Returns what was newly paid: [{text, reward}].
export function checkGoals(s) {
  const out = [];
  for (const g of GOALS) if (!s.claimed['g:' + g.id] && g.done(s) && S.claim(s, 'g:' + g.id, g.reward)) out.push({text: g.text, reward: g.reward});
  for (const p of LOG_PAGES) if (!s.claimed['log:' + p.id] && pageDone(s, p) && S.claim(s, 'log:' + p.id, p.reward)) out.push({text: p.name + ' page full', reward: p.reward});
  return out;
}
export const goalDone = (s, g) => !!s.claimed['g:' + g.id] || g.done(s);
