// Sky Routes, farm side (design: claude_BATTLE_DESIGN.md sections 5, 7, 8, 10, 13). The glue between the farm save (sim.js) and the
// pure run logic (route.js) and battle engine (battle.js). No DOM. Everything takes the farm state s; the run lives in s.battle.run
// as plain JSON {ids, pets, R, B, meal, guide}, so it saves after every action and resumes after a reload:
//   ids   the pet ids on the run          pets   {id: snapshot of kind, name, level, moves, hold, traits, mood at the start}
//   R     the route.js run                B      the live battle (battle.js state) or null
//   guide {creature: {seen, beaten}} gained on this run, merged into s.battle.guide by endRun
// voyage.js and sim.js import each other: both only call the other's functions after loading, never while loading.
import {ROUTES, BADGES, BOONS, RUN, RUN_ITEMS, EVENTS, BREW_ITEMS, BREW_SKILL, MEALS, PHASE4, heatCap} from './route-data.js';
import * as RT from './route.js';
import * as BT from './battle.js';
import {PET_BATTLE, MOVES, MOOD as BMOOD, movesAt} from './battle-data.js';
import {ITEMS, RECIPES} from './data.js';
import * as S from './sim.js';

export const SORE_TIME = 720;   // a lost run leaves the pets Sore for one farm day (seconds of sim time)
const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const int = (v, lo, hi = Infinity) => Math.min(hi, Math.max(lo, Math.floor(Number(v)) || 0));

// ---------- badge buffs ----------
// One row per farm number a badge can change: how the badge values combine. A new badge needs only its BADGES row (route-data.js) and,
// when it has a new mod name, a row here and a read in sim.js. All 8 badges are wired (sim.js reads each mod in the one place the number
// is computed): growMul growRate, wetMul wetFor, cookMul stepStation, walkMul agent movement, soilMul buySoil, mineBonus the mine job,
// nightLuck luckOf and reelIn, moodFloor updateMood. The pet level cap (+5 per badge) is sim.js levelCap.
const MOD_BASE = {growMul: [1, 'mul'], wetMul: [1, 'mul'], cookMul: [1, 'mul'], walkMul: [1, 'mul'], soilMul: [1, 'mul'],
  mineBonus: [0, 'add'], nightLuck: [0, 'add'], moodFloor: [null, 'set']};
export function mods(s) {
  const owned = (s.battle && s.battle.badges) || [], key = owned.join();
  if (s._mods && s._modsKey === key) return s._mods;   // the sim reads this every step: rebuilt only when the badges change (do not change the result)
  const m = {}; for (const k in MOD_BASE) m[k] = MOD_BASE[k][0];
  for (const id of owned) {
    const b = BADGES[id]; if (!b || !MOD_BASE[b.buff.mod]) continue;
    const k = b.buff.mod, how = MOD_BASE[k][1];
    m[k] = how === 'mul' ? m[k] * b.buff.value : how === 'add' ? m[k] + b.buff.value : b.buff.value;
  }
  s._mods = m; s._modsKey = key;
  return m;
}

// ---------- the save ----------
// recipes = the Workbench recipes bought at the Ribbon Stall (v22)
// heat = {routeId: the highest Heat level opened on that route} (v23; a Heat level opens when its Keeper is beaten, see endRun)
export const newBattleSave = () => ({badges: [], ribbons: 0, guide: {}, heat: {}, run: null, recipes: []});
// the Heat levels the player may start a run on for this route (always 0 while PHASE4 is off)
export const heatOf = (s, route) => PHASE4 ? int((s.battle.heat || {})[route], 0, heatCap(route)) : 0;
export const validMoves = (kind, list) => Array.isArray(list) && list.length >= 1 && list.length <= 4 && new Set(list).size === list.length &&
  list.every(id => MOVES[id]) && list.some(id => MOVES[id].pep === 0) && !!PET_BATTLE[kind];
const validRun = r => {
  try {
    return !!(r && Array.isArray(r.ids) && r.ids.length && r.ids.every(Number.isFinite) && r.pets && typeof r.pets === 'object' &&
      r.R && ROUTES[r.R.route] && RT.validMap(r.R.map) && Array.isArray(r.R.party) && r.R.party.length && r.R.party.every(p => r.pets[p.id]) &&
      (r.B === null || r.B === undefined || (r.B && Array.isArray(r.B.actors))));
  } catch (e) { return false; }
};
export function normalizeBattleSave(b, orphan = () => {}) {
  b = obj(b);
  const out = newBattleSave();
  out.badges = (Array.isArray(b.badges) ? b.badges : []).filter((id, i, l) => BADGES[id] && l.indexOf(id) === i);
  out.recipes = (Array.isArray(b.recipes) ? b.recipes : []).filter((id, i, l) => RECIPES[id] && RECIPES[id].ribbons && l.indexOf(id) === i);
  out.ribbons = int(b.ribbons, 0);
  for (const id in obj(b.heat)) if (ROUTES[id] && int(b.heat[id], 0, heatCap(id))) out.heat[id] = int(b.heat[id], 0, heatCap(id));
  for (const id in obj(b.guide)) { const g = obj(b.guide[id]); out.guide[id] = {seen: int(g.seen, 0), beaten: int(g.beaten, 0)}; }
  if (b.run) { if (validRun(b.run)) { out.run = b.run; if (out.run.B === undefined) out.run.B = null; out.run.guide = obj(out.run.guide); } else orphan('runs', b.run); }
  return out;
}

// ---------- who can go ----------
const petAgents = s => s.agents.filter(a => a.kind !== 'farmer' && PET_BATTLE[a.kind] && !a.baby);
const soreLeft = (s, a) => Math.max(0, Math.ceil((a.sore || 0) - s.time));
const movesOf = (a, level) => validMoves(a.kind, a.moves) ? a.moves.slice() : movesAt(a.kind, level);
const moodOf = a => BMOOD[a._mt] ? a._mt : 'okay';
// the pets the party picker lists: {id, name, kind, level, moves, hold, sore (seconds left), can, why: null | 'sore' | 'busy'}
export function candidates(s) {
  return petAgents(s).map(a => {
    const sore = soreLeft(s, a), can = S.canCrew(a) && !sore, level = S.combatLevel(a);
    return {id: a.id, name: a.name, kind: a.kind, level, moves: movesOf(a, level), hold: a.hold || null, sore, can, why: can ? null : sore ? 'sore' : 'busy'};
  });
}
// why no run can start now (null = one can): 'ring' (the Battle Ring is not built), 'run' (a run is on), 'pets' (no pet can fight)
// A trip out on the balloon does not stop a run: its pets are 'away' and so cannot be picked (canCrew).
export function voyageProblem(s) {
  if (!S.readyOf(s, 'ring').length) return 'ring';
  if (s.battle.run) return 'run';
  if (!candidates(s).some(c => c.can)) return 'pets';
  return null;
}
export const canVoyage = s => !voyageProblem(s);
// the routes list: playable = the route has content yet; unlocked = the first one, or the previous route's badge is owned
export function routes(s) {
  const order = Object.keys(ROUTES);
  return order.map((id, i) => {
    const r = ROUTES[id], prev = i ? ROUTES[order[i - 1]].badge : null;
    // heat = the highest Heat level the player may start on (0 = only the normal run), heatMax = the top level
    return {id, n: r.n, name: r.name, badge: r.badge, owned: s.battle.badges.includes(r.badge), playable: r.pool.length > 0 && (PHASE4 || r.n === 1),
      unlocked: !prev || s.battle.badges.includes(prev), heat: heatOf(s, id), heatMax: heatCap(id)};
  });
}

// ---------- start a run ----------
const maxHp = (kind, level, mul = 1) => Math.round(PET_BATTLE[kind].base.hp * (level + 10) / 10 * mul);   // same formula as battle.js
// A farm brew in the bag (id = the farm item id) with its strength raised by the Brewing level: +2% a level (design 9.2).
function bagItem(s, b) {
  const id = typeof b === 'string' ? b : b && b.id, d = BREW_ITEMS[id]; if (!d) return null;
  const k = 1 + BREW_SKILL * S.levelOf(s, 'brewing');
  return {...d, heal: Math.round(d.heal * k * 1000) / 1000, pep: Math.round(d.pep * k), revive: Math.round(d.revive * k * 1000) / 1000, dmg: Math.round(d.dmg * k)};
}
// why a run cannot start with this party, bag and meal: 'bag' (not a brew, too many, or more than storage holds), 'meal'
export function startProblem(s, {route, petIds = [], bag = [], meal = null} = {}) {
  const p = voyageProblem(s); if (p) return p;
  const r = routes(s).find(x => x.id === route);
  if (!r || !r.playable || !r.unlocked) return 'route';
  if (!petIds.length || petIds.length > 3 || new Set(petIds).size !== petIds.length) return 'party';
  const can = candidates(s);
  if (petIds.some(id => !can.some(c => c.id === id && c.can))) return 'party';
  if (bag.length > RUN.bag || bag.some(b => !bagItem(s, b))) return 'bag';
  const need = {}; for (const b of bag) { const id = typeof b === 'string' ? b : b.id; need[id] = (need[id] || 0) + 1; }
  if (Object.keys(need).some(id => (s.items[id] || 0) < need[id])) return 'bag';
  if (meal !== null && (!MEALS[meal] || !s.items[meal])) return 'meal';
  return null;
}
// opts: {route, petIds (1-3), bag: [farm brew item ids, spent from storage now, unused ones return at endRun], meal: a trail meal item id (eaten now),
//   heat (up to the Heat the player has opened), seed}
export function startRun(s, opts) {
  if (startProblem(s, opts)) return false;
  const {route, petIds, bag = [], meal = null} = opts, pets = {};
  for (const b of bag) S.takeItem(s, typeof b === 'string' ? b : b.id);
  if (meal) S.takeItem(s, meal);
  const seed = opts.seed !== undefined ? opts.seed : Math.floor(S.rand(s) * 2 ** 31);
  const hpMax = {};
  for (const id of petIds) {
    const a = s.agents.find(a => a.id === id), level = S.combatLevel(a);
    pets[id] = {kind: a.kind, name: a.name, level, moves: movesOf(a, level), hold: a.hold || null, traits: (a.traits || []).slice(), mood: moodOf(a)};
    hpMax[id] = maxHp(a.kind, level, (MEALS[meal] && MEALS[meal].mod.hpMul) || 1);
  }
  const R = RT.newRun({route, party: petIds.slice(), bag: bag.map(b => bagItem(s, b)), meal, seed, heat: Math.min(opts.heat || 0, heatOf(s, route)), hpMax});
  s.battle.run = {ids: petIds.slice(), pets, R, B: null, meal, guide: {}};
  S.sendAway(s, petIds);
  return true;
}

// ---------- the run ----------
const runOf = s => s.battle.run;
export const battle = s => s.battle.run ? s.battle.run.B : null;
const hash = (...xs) => { let h = 2166136261; for (const x of xs) for (const c of String(x)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const guideOf = (run, kind) => run.guide[kind] || (run.guide[kind] = {seen: 0, beaten: 0});

// boons the battle engine understands (battle.js has no crits, type boosts or Pep boons yet: those boons only do what route.js does)
// the run's boons plus the trail meal (MEALS in route-data.js): hpMul multiplies, the other keys add
function runMods(run) {
  const m = RT.mods(run.R), meal = MEALS[run.meal];
  m.statusLess = 0;
  if (meal) for (const k in meal.mod) { if (k === 'hpMul') m.hpMul *= meal.mod[k]; else m[k] = (m[k] || 0) + meal.mod[k]; }
  return m;
}
function engineOpts(run, m) {
  const ally = {};
  if (m.hpMul !== 1) ally.hp = m.hpMul;
  if (m.spdMul !== 1) ally.speed = m.spdMul;
  if (m.dmgMul !== 1) ally.dmg = m.dmgMul;
  if (m.defMul !== 1) ally.take = 1 / m.defMul;
  const o = {ally}; if (m.itemMul !== 1) o.brew = m.itemMul;
  // the bag entries carry their own strength (a farm brew is scaled by the Brewing level), so they define the items too
  const items = {...RUN_ITEMS}; for (const b of run.R.bag) items[b.id] = b;
  const opts = {items, mods: o};
  if (ROUTES[run.R.route].night) opts.night = true;
  if (m.pepGain) opts.pepGain = m.pepGain;
  if (m.statusLess) opts.statusLess = m.statusLess;
  return opts;
}
function startBattle(run, spec) {
  const R = run.R, m = runMods(run);
  const allies = R.party.map(e => {
    const p = run.pets[e.id], sp = {id: e.id, kind: p.kind, level: p.level, name: p.name, moves: p.moves, hold: p.hold, traits: p.traits, mood: p.mood};
    if (e.ko) sp.hp = 0; else if (e.hpf < 1) sp.hp = Math.max(1, Math.round(e.hpf * maxHp(p.kind, p.level, m.hpMul)));
    if (m.pepStart) sp.pep = Math.min(BT.PEP_MAX, BT.PEP_START + m.pepStart + (p.traits.includes('tireless') ? 4 : 0));
    return sp;
  });
  run.B = BT.newBattle({allies, foes: spec.foes.map(f => ({kind: f.kind, level: f.level})), seed: hash(R.seed, R.at, R.stats.battles), opts: engineOpts(run, m)});
  for (const k of new Set(spec.foes.map(f => f.kind))) guideOf(run, k).seen++;
}
// walk to a node. Returns what route.js says (a battle starts at once: battle(s) is then the live fight), or null when not allowed
export function pick(s, nodeId) {
  const run = runOf(s); if (!run || run.B) return null;
  const r = RT.enter(run.R, nodeId); if (!r) return null;
  if (r.spec) startBattle(run, r.spec);
  return r;
}
// a move or an item of the pet whose turn it is: returns the battle events (an 'error' event when refused)
export function act(s, action) {
  const run = runOf(s); if (!run || !run.B) return null;
  const ev = BT.act(run.B, action);
  if (action.item && !ev.some(e => e.type === 'error')) { const i = run.R.bag.findIndex(b => b.id === action.item); if (i >= 0) run.R.bag.splice(i, 1); }
  return ev;
}
// leave the running fight: a loss, no XP, no loot (battle.js flee); the run goes on as after any lost fight
export function flee(s) { const run = runOf(s); return run && run.B ? BT.flee(run.B) : null; }
export function foeTurn(s) { const run = runOf(s); return run && run.B ? BT.foeTurn(run.B) : null; }
// a finished battle goes back into the run (HP, XP, Acorns, Ribbons, boon offers). Returns route.js endBattle's result, or null when the fight is not over
export function finishBattle(s) {
  const run = runOf(s); if (!run || !run.B || !BT.result(run.B)) return null;
  const B = run.B, won = BT.result(B) === 'win';
  const party = B.actors.filter(a => a.side === 'ally').map(a => ({id: Number(a.id), hp: a.hp, max: a.maxhp, ko: a.hp <= 0}));
  const res = RT.endBattle(run.R, {won, party, xp: BT.xpFor(B)});
  if (won) for (const f of B.actors) if (f.side === 'foe') guideOf(run, f.kind).beaten++;
  run.B = null;
  return res;
}
export const pickBoon = (s, idx) => runOf(s) && !runOf(s).B ? RT.pickBoon(runOf(s).R, idx) : null;
export const camp = (s, choice, petId) => runOf(s) ? RT.camp(runOf(s).R, choice, petId) : null;
export const buy = (s, idx) => !!runOf(s) && RT.buy(runOf(s).R, idx);
export const leave = s => !!runOf(s) && RT.leave(runOf(s).R);
export const eventChoice = (s, idx) => runOf(s) ? RT.eventChoice(runOf(s).R, idx) : null;
export const flyHome = s => !!runOf(s) && !runOf(s).B && RT.flyHome(runOf(s).R);

// Change a pet's 4 moves: only moves its kind has learned at its level. In a run only at a camp.
export function setMoves(s, petId, moves) {
  const a = s.agents.find(a => a.id === petId); if (!a || !PET_BATTLE[a.kind] || !validMoves(a.kind, moves)) return false;
  const level = (s.battle.run && s.battle.run.pets[petId]) ? s.battle.run.pets[petId].level : S.combatLevel(a);
  const known = PET_BATTLE[a.kind].learn.filter(([l]) => l <= level).map(([, id]) => id);
  if (!moves.every(id => known.includes(id))) return false;
  const run = s.battle.run;
  if (run && run.pets[petId]) { if (run.B || !run.R.pending || run.R.pending.kind !== 'camp') return false; run.pets[petId].moves = moves.slice(); }
  a.moves = moves.slice(); return true;
}

// ---------- what the UI draws ----------
export function runView(s) {
  const run = runOf(s); if (!run) return null;
  const R = run.R, rt = ROUTES[R.route], P = R.pending;
  let pending = null;
  if (P) {
    if (P.kind === 'event') { const E = EVENTS[P.id]; pending = {kind: 'event', id: P.id, name: E.name, text: E.text, choices: E.ch.map(c => ({t: c.t, cost: c.cost || 0}))}; }
    else if (P.kind === 'shop') pending = {kind: 'shop', stock: P.stock};
    else if (P.kind === 'battle') pending = {kind: 'battle', spec: P.spec};
    else pending = {kind: P.kind};
  }
  const boon = id => ({id, name: BOONS[id].name, text: BOONS[id].text});
  return {
    route: R.route, name: rt.name, heat: R.heat, row: R.row, rows: RUN.rows, at: R.at, map: R.map, over: R.over, won: R.won, result: R.result, flew: R.flew,
    choices: RT.choices(R).map(id => ({id, kind: RT.nodeKind(R, id)})), pending, pendingBoons: R.pendingBoons.map(boon), boons: R.boons.map(boon),
    party: R.party.map(e => { const p = run.pets[e.id]; return {id: e.id, name: p.name, kind: p.kind, level: p.level, moves: p.moves, hp: e.hp, max: e.max, hpf: e.hpf, ko: e.ko}; }),
    bag: R.bag, acorns: R.acorns, ribbons: R.ribbons, scrolls: R.scrolls, loot: R.loot, xp: R.xp, meal: run.meal, battle: run.B,
  };
}

// ---------- end of the run ----------
// Pays the run out to the farm and clears it. A run that is not over counts as a wipe (giving up). Returns the summary the UI shows, or null.
export function endRun(s) {
  const run = runOf(s); if (!run) return null;
  const res = RT.endRun(run.R, Object.fromEntries(s.battle.badges.map(id => [id, true])));
  const out = {...res, levels: [], badge: res.firstBadge};
  S.landPets(s, run.ids);
  for (const b of run.R.bag) if (BREW_ITEMS[b.id]) S.putItem(s, b.id);   // farm brews that were not used go back to storage (a meal is eaten)
  for (const key in res.xp) {   // combat XP (a.cxp): separate from the farm XP (mood and arcade XP bonuses apply as on the farm)
    const a = s.agents.find(a => a.id === Number(key)); if (!a || !res.xp[key]) continue;
    const before = S.combatLevel(a), after = S.combatXP(s, a, res.xp[key]);
    if (after > before) { out.levels.push({id: a.id, name: a.name, from: before, to: after}); S.pushEvent(s, {type: 'level', id: a.id, name: a.name, level: after}); }
  }
  // beating the Keeper on the highest Heat level opened so far opens the next one (up to heatCap(route))
  if (PHASE4 && res.won && res.heat === heatOf(s, res.route) && res.heat < heatCap(res.route)) {
    s.battle.heat[res.route] = res.heat + 1; out.heatOpened = res.heat + 1;
    S.pushEvent(s, {type: 'heat', route: res.route, heat: res.heat + 1});
  }
  s.battle.ribbons += res.ribbons;
  if (res.ribbons) S.pushEvent(s, {type: 'ribbons', n: res.ribbons});
  if (res.firstBadge) { s.battle.badges.push(res.firstBadge); S.syncCaps(s); S.pushEvent(s, {type: 'badge', id: res.firstBadge, name: BADGES[res.firstBadge].name}); }
  for (const id of res.loot) if (ITEMS[id]) S.putItem(s, id);
  for (const id of res.sore) { const a = s.agents.find(a => a.id === Number(id)); if (a) a.sore = s.time + SORE_TIME; }
  for (const k in run.guide) {
    const g = s.battle.guide[k] || (s.battle.guide[k] = {seen: 0, beaten: 0});
    g.seen += run.guide[k].seen; g.beaten += run.guide[k].beaten;
  }
  S.pushEvent(s, {type: 'voyage', route: res.route, won: res.won, flew: res.flew, wipe: res.wipe});
  s.battle.run = null;
  return out;
}
