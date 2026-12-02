// Milestones and collection log pages, with one-time rewards. Ids are saved (s.claimed['g:<id>'] / ['log:<id>']):
// never rename or reuse one. Texts fit one quest row on a phone (about 22 characters). Order in GOALS is the order the quest list walks through; a goal can be done out of order.
import {CROPS, ORCHARD, FISH, ITEMS, PETS, CRITTERS, CRITTER_ORDER, BUILDINGS, TRADE} from './data.js';
import * as S from './sim.js';
import {t} from './text.js';   // goal and page names: lang/<lang>/data.json (data.goal.<id>.text, data.logpage.<id>.name)

const lv = (s, k) => S.levelOf(s, k);
const built = (s, k) => S.readyOf(s, k).length > 0;   // finished, not a site (a site can be cancelled for a refund)
// reward helpers: coins only, or coins plus items / food
const c = coins => ({coins});

// Order = the time order things open in (the old Farm levels in LEGACY.unlocks, data.js: the skill levels in UNLOCKS match them). `unlock` (an UNLOCKS id) hides a goal until its feature is open.
export const GOALS = [
  // the first minutes
  {id: 'plant4',    tab: 'crops', cur: s => s.stats.planted || 0, need: 4, reward: c(10)},
  {id: 'pick10',    tab: 'crops', cur: s => s.stats.harvested || 0, need: 10, reward: c(15)},
  {id: 'sell',      tab: 'storage', done: s => (s.stats.sold || 0) > 0, reward: c(10)},
  {id: 'fl2',       tab: 'skills', cur: s => lv(s, 'farming'), need: 2, reward: c(15)},
  {id: 'tree1',     tab: 'pets', done: s => s.agents.some(a => a.tree && a.tree.length > 1), reward: c(20)},   // Farming level 2 gives the farmer the first skill tree point
  {id: 'sunbell',  tab: 'crops', done: s => s.crops.includes('sunbell'), reward: c(20)},
  // level 3
  {id: 'crate',     tab: 'farm', unlock: 'build:crate', done: s => built(s, 'crate'), reward: c(30)},
  {id: 'path',      tab: 'farm', unlock: 'tool:path', done: s => s.tiles.some(t => t.road), reward: c(15)},
  // level 4
  {id: 'fl4',       tab: 'skills', cur: s => lv(s, 'farming'), need: 5, reward: c(25)},
  {id: 'well',      tab: 'farm', unlock: 'build:well', done: s => built(s, 'well'), reward: c(30)},
  {id: 'grade1',    tab: 'crops', unlock: 'sys:grades', done: s => (s.stats.bestGrade || 0) >= 1, reward: c(100)},   // (ids are saved)
  // level 5
  {id: 'fl5',       tab: 'skills', cur: s => lv(s, 'farming'), need: 7, reward: c(30)},
  {id: 'nest',      tab: 'farm', unlock: 'build:nest', done: s => built(s, 'nest'), reward: {food: 6}},
  {id: 'pet',       tab: 'pets', unlock: 'egg:frog', done: s => s.agents.length > 1, reward: c(40)},
  {id: 'pot',       tab: 'farm', unlock: 'build:pot', done: s => built(s, 'pot'), reward: c(40)},   // the pot opens with the pets: they need its food
  {id: 'cook',      tab: 'storage', unlock: 'build:pot', done: s => s.stats.cooked > 0, reward: {food: 8}},
  {id: 'farm5',     tab: 'skills', cur: s => lv(s, 'farming'), need: 5, reward: c(80)},
  {id: 'cook3',     tab: 'skills', unlock: 'skill:cooking', cur: s => lv(s, 'cooking'), need: 3, reward: c(60)},
  // level 6
  {id: 'land',      unlock: 'build:land', done: s => s.chunks.length > 1, reward: c(60)},
  {id: 'fl6',       tab: 'skills', cur: s => lv(s, 'farming'), need: 10, reward: c(100)},
  // level 8 (Foraging: trees and bushes grow on grass)
  {id: 'woods',     tab: 'crops', unlock: 'item:sapling', done: s => (s.stats.trees || 0) > 0, reward: {coins: 60, items: {sapling: 2}}},
  {id: 'axe',       tab: 'farm', unlock: 'tool:axe', done: s => (s.stats.chopped || 0) > 0 || S.featTiles(s).some(t => t.n.mark && t.n.k === 'tree'), reward: c(30)},
  {id: 'mut3',      tab: 'farm', unlock: 'sys:mutations', cur: s => s.stats.mutated || 0, need: 3, reward: c(250)},   
  // level 9
  {id: 'bench',     tab: 'farm', unlock: 'build:bench', done: s => built(s, 'bench'), reward: {items: {wood: 6}}},
  {id: 'plank',     tab: 'farm', unlock: 'build:bench', done: s => !!s.log.plank, reward: c(60)},
  {id: 'decor',     tab: 'farm', unlock: 'build:seat', done: s => s.buildings.some(b => BUILDINGS[b.kind].decor && S.ready(b)), reward: c(40)},
  {id: 'charm10',   tab: 'farm', unlock: 'build:seat', cur: s => S.charmOf(s), need: 10, reward: c(150)},
  {id: 'fl10',      tab: 'skills', cur: s => lv(s, 'farming'), need: 19, reward: c(150)},
  // level 10 (fishing opens with the Fishing pond)
  {id: 'dock',      tab: 'farm', unlock: 'build:fishpond', done: s => built(s, 'fishpond'), reward: c(25)},   // id kept from the old Dock goal: saves keep it paid
  {id: 'fish',      tab: 'farm', unlock: 'build:fishpond', done: s => s.stats.caught > 0, reward: c(25)},
  {id: 'fish6',     tab: 'skills', unlock: 'skill:fishing', cur: s => lv(s, 'fishing'), need: 6, reward: c(100)},
  // level 11
  {id: 'board',     tab: 'farm', unlock: 'build:board', done: s => built(s, 'board'), reward: c(60)},
  {id: 'order',     tab: 'farm', unlock: 'build:board', done: s => (s.stats.orders || 0) > 0, reward: c(80)},
  {id: 'fl12',      tab: 'skills', cur: s => lv(s, 'farming'), need: 21, reward: c(200)},
  {id: 'stars10',   tab: 'log', unlock: 'sys:mastery', cur: s => S.masteryTotal(s), need: 10, reward: c(500)},
  {id: 'special',   tab: 'farm', unlock: 'build:greenhouse', done: s => (s.stats.bestGrade || 0) >= 3, reward: c(500)},   
  // level 13
  {id: 'mine',      tab: 'farm', unlock: 'tool:pick', done: s => (s.stats.mined || 0) > 0, reward: c(60)},
  {id: 'copper',    tab: 'skills', unlock: 'skill:mining', done: s => Object.values(s.tools).some(k => k > 0), reward: c(120)},
  // level 14 (crop automation: the Seed Shed)
  {id: 'shed',      tab: 'farm', unlock: 'build:shed', done: s => built(s, 'shed'), reward: c(150)},
  // level 15
  {id: 'cauldron',  tab: 'farm', unlock: 'build:cauldron', done: s => built(s, 'cauldron'), reward: c(100)},
  {id: 'fert',      tab: 'storage', unlock: 'build:cauldron', done: s => !!s.log.fertilizer, reward: {items: {fertilizer: 3}}},
  {id: 'charm30',   tab: 'farm', unlock: 'build:statue', cur: s => S.charmOf(s), need: 30, reward: c(400)},
  // level 17
  {id: 'sprinkler', tab: 'farm', unlock: 'build:sprinkler', done: s => built(s, 'sprinkler'), reward: c(150)},
  {id: 'yard',      tab: 'farm', unlock: 'build:yard', done: s => built(s, 'yard'), reward: c(150)},
  // level 19
  {id: 'balloon',   tab: 'farm', unlock: 'build:balloon', done: s => built(s, 'balloon'), reward: {food: 20}},
  {id: 'trip',      tab: 'farm', unlock: 'build:balloon', done: s => (s.stats.trips || 0) > 0 || !!s.trip, reward: c(150)},
  {id: 'rare',      tab: 'farm', unlock: 'build:balloon', done: s => s.crops.some(id => S.cropById[id].rare), reward: c(300)},
  {id: 'fl20',      tab: 'skills', cur: s => lv(s, 'farming'), need: 38, reward: c(400)},
  // level 22
  {id: 'flowers',   tab: 'farm', unlock: 'tool:flower', done: s => (s.stats.flowers || 0) > 0, reward: c(200)},
  {id: 'net',       tab: 'farm', unlock: 'tool:net', done: s => (s.stats.critters || 0) > 0, reward: c(40)},
  {id: 'firefly',   tab: 'farm', unlock: 'tool:net', done: s => !!s.log['c:firefly'], reward: c(80)},
  {id: 'hive',      tab: 'farm', unlock: 'build:hive', done: s => built(s, 'hive'), reward: {items: {plank: 3}}},
  {id: 'honey',     tab: 'storage', unlock: 'build:hive', done: s => !!s.log.honey, reward: c(80)},
  {id: 'candle',    tab: 'farm', unlock: 'build:hive', done: s => !!s.log.candle, reward: c(120)},
  {id: 'logpage',  tab: 'log', done: s => LOG_PAGES.some(p => pageDone(s, p)), reward: c(300)},
  // Mastery & Workshops (Part 7)
  {id: 'mill',      tab: 'farm', unlock: 'build:mill', done: s => built(s, 'mill'), reward: {items: {plank: 6, brick: 4}}},
  {id: 'goods20',   tab: 'farm', unlock: 'build:mill', cur: s => s.stats.goods || 0, need: 20, reward: c(1500)},
  {id: 'wagon',     tab: 'farm', unlock: 'build:wagon', done: s => built(s, 'wagon'), reward: c(1000)},
  {id: 'contract',  tab: 'farm', unlock: 'build:wagon', done: s => (s.stats.contracts || 0) > 0, reward: c(2000)},
];
// a goal is open when the feature it needs is unlocked (no `unlock` = always open)
// a count goal ({cur, need}) is done when its count reaches need; the quest list shows cur/need as a bar
for (const g of GOALS) { g.text = t(`data.goal.${g.id}.text`); if (g.need) g.done = s => g.cur(s) >= g.need; }
export const goalOpen = (s, g) => !g.unlock || S.isUnlocked(s, g.unlock);
// the first n goals that are open and not done, in list order (the NEXT hint walks through these)
export const nextGoals = (s, n = 1) => { const out = []; for (const g of GOALS) { if (out.length >= n) break; if (goalOpen(s, g) && !goalDone(s, g)) out.push(g); } return out; };

// Collection log pages: ids are item ids, plus 'c:<critter>' and 'p:<pet>'. A full page pays its reward once.
export const LOG_PAGES = [
  {id: 'crops', ids: CROPS.map(c => c.id), reward: c(400)},
  {id: 'fish', ids: FISH.map(f => f.id), reward: c(300)},
  {id: 'forage', ids: Object.keys(ITEMS).filter(id => ['forage', 'wood', 'fungus', 'bee'].includes(ITEMS[id].kind) && !ORCHARD.some(o => o.honey === id && o.ord > 1)), reward: c(400)},   // the 7 orchard honeys are not on this page (the top one needs Beekeeping 20)
  {id: 'ores', ids: Object.keys(ITEMS).filter(id => ['ore', 'gem'].includes(ITEMS[id].kind)), reward: c(400)},
  {id: 'made', ids: Object.keys(ITEMS).filter(id => ['made', 'brew'].includes(ITEMS[id].kind)), reward: c(300)},
  {id: 'trade', ids: TRADE.map(g => g.id), reward: c(6000)},
  {id: 'critters', ids: CRITTER_ORDER.map(k => 'c:' + k), reward: c(500)},
  {id: 'pets', ids: Object.keys(PETS).map(k => 'p:' + k), reward: c(600)},
];
for (const p of LOG_PAGES) p.name = t(`data.logpage.${p.id}.name`);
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
  for (const p of LOG_PAGES) if (!s.claimed['log:' + p.id] && pageDone(s, p) && S.claim(s, 'log:' + p.id, p.reward)) out.push({text: t('data.logpage.full', {name: p.name}), reward: p.reward});
  return out;
}
export const goalDone = (s, g) => !!s.claimed['g:' + g.id] || g.done(s);
