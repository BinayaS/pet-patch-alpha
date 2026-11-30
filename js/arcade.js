// Arcade cabinets: the shared roguelike run engine (design: claude_ARCADE_DESIGN.md). Pure and deterministic: every roll takes the
// `rand` function you pass (the sim passes its seeded rand(s)), and the whole state is plain JSON, so a run is saved and resumes.
//
// A run = 8 floors of one cabinet's game. Clear a floor (score >= target): chips for the overshoot, tickets, then a draft (pick 1 of 3
// charms/pieces); a shop after floors 3 and 6. Miss: lose a heart (no hearts: the run ends), the floor is played again. Floor 8 is a
// boss floor. Coins pay by the floors cleared. Tickets (kept forever) buy permanent unlocks at the Prize Counter; Heat 1-5 makes a
// cabinet harder and pays more. Each cabinet keeps its own run in A.runs[cab] (frozen while its screen is closed); act/step take the cab.
//
// Each cabinet is its own module with this interface (arcade-peg.js, arcade-reels.js, arcade-cards.js):
//   id, name, ready (false = under repair, cannot be played), targets[8] (base score to clear each floor; the par for chips when the cabinet has won(g)), bosses [{id,name,text}],
//   items [{id,name,text,rar:'common'|'rare'|'legendary',pack:0-3,kind:'charm'|'piece',stack?}] (the draft/shop pool; pack n needs the
//   Prize Counter pack n), packs [3 names], kits [item ids] (the starting-kit choice), removable(c) -> item ids a shop can remove,
//   newFloor(c, rand) -> g (plain JSON), act(g, c, what, arg, rand) -> bool, step(g, c, dt, rand), score(g), done(g),
//   draw(ctx, g, c, info, K) (the canvas view; K is the drawing kit from arcade-ui.js).
//   Optional: draftRemove: true (the draft also offers one free removal, act 'remove' with an id from removable(c); Seed Reels), won(g) -> bool (its own win rule instead of score >= target), bonusChips(g) -> n (chips a cleared floor pays on top of the score's, Pebble Drop: 1 per 2 pebbles left), stale(g) -> bool (a floor saved by an older version restarts, no charge), size [w, h] (its canvas, default 160 x 120), scoreWin: false (the screens do not show a score target).
//   Presentation (optional, never read by the rules): juice(g, c, info, K) spawns sounds/pops/particles from state changes each frame,
//   busy(g) -> bool (an animation plays: a tap on the screen then plays it at 3x), g.ts (time scale the UI sets: 0 hit-stop, 0.4 slow-mo,
//   3 fast) that step() multiplies its animation clocks by. info = {now, cost, v (per-floor view scratch), fx (effects), dt}.
// c (the run context) = {floor, target, heat, bosses: [ids on this floor], items: [ids taken], removed: [ids removed], packs: {n: bool}}.
import {t} from './text.js';
import * as peg from './arcade-peg.js';
import * as reels from './arcade-reels.js';
import * as cards from './arcade-cards.js';

export const CABS = ['cab_drop', 'cab_reels', 'cab_hilo'];
export const CAB = {cab_drop: peg, cab_reels: reels, cab_hilo: cards};
export const ARCADE = {
  cost: {base: 20, grow: 1.12},   // coins per run = round(20 * 1.12 ^ totalEq(Total level))
  floors: 8, hearts: 1, chipStep: 0.1, chipCap: 5, shops: [3, 6], offers: 3, shopItems: 3, removeCost: 3, rerollCost: 2, bossTickets: 5,
  rar: {common: 70, rare: 25, legendary: 5}, price: {common: 3, rare: 6, legendary: 10},
  heatMax: 5, heat: {target: 0.15, coin: 0.03, boss: 0.1},   // per Heat level h: floor targets x(1 + 0.15h) (linear; the old squared +15% made Heat 5 about 3x), the boss floor x(1 + 0.15 * boss * h), coin prizes +10%
  pay: [0, 0, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 1.0],        // the default table (every cabinet now has its own): coins as a multiple of the run cost, by the number of floors cleared (8 = full clear)
};
// What a full clear gives for good (first time): the old arcade bonuses, read by sim.js.
export const ARCADE_BONUS = {
  cab_drop: {luck: 0.2},
  cab_reels: {coin: 0.05},
  cab_hilo: {xp: 0.1},
};
for (const [c, b] of Object.entries(ARCADE_BONUS)) { b.text = t(`arcade.bonus.${c}.text`); b.part = t(`arcade.cab.${c}`); b.goal = t('arcade.bonus.goal'); }
// The Prize Counter: tickets buy these for good. Shared ones first, then 3 charm packs and a starting kit per cabinet.
export const PRIZES = [
  {id: 'chips', cost: 15},
  {id: 'reroll', cost: 20},
  {id: 'shop', cost: 30},
  {id: 'pouch', cost: 40},
  {id: 'jar', cost: 50},
  {id: 'haggle', cost: 60},
  {id: 'heart', cost: 120},
];
for (const p of PRIZES) { p.name = t(`arcade.prize.${p.id}.name`); p.text = t(`arcade.prize.${p.id}.text`); }
for (const c of CABS) {
  const m = CAB[c];
  [8, 25, 60].forEach((cost, i) => PRIZES.push({id: `pack${i + 1}_${c}`, cab: c, pack: i + 1, name: t('arcade.prize.pack.name', {pack: m.packs[i]}), text: t('arcade.prize.pack.text', {cab: m.name}), cost}));
  PRIZES.push({id: `kit_${c}`, cab: c, name: t('arcade.prize.kit.name'), text: t('arcade.prize.kit.text', {cab: m.name}), cost: 15});
}
export const prizeById = Object.fromEntries(PRIZES.map(p => [p.id, p]));

export const playCost = lv => Math.round(ARCADE.cost.base * Math.pow(ARCADE.cost.grow, lv));   // lv = the old Farm level number (sim.js totalEq of the Total level)
export const targetOf = (cab, floor, heat) => Math.round(CAB[cab].targets[floor - 1] * (1 + ARCADE.heat.target * heat * (floor === ARCADE.floors ? ARCADE.heat.boss : 1)));
export const itemOf = (cab, id) => CAB[cab].items.find(i => i.id === id);
export const has = (A, id) => !!A.unlocks[id];

// ---------- the saved shape: s.arcade ----------
export function newArcade() {
  const A = {tickets: 0, unlocks: {}, heat: {}, best: {}, plays: {}, clears: {}, beat: {}, codex: {}, runs: {}};
  for (const c of CABS) { A.heat[c] = 0; A.best[c] = 0; A.plays[c] = 0; A.clears[c] = [0, 0, 0, 0, 0, 0]; A.beat[c] = false; A.codex[c] = {}; A.runs[c] = null; }   // runs: one saved run per cabinet (null = none); a run keeps floor, hearts, chips, items, shop/draft and the floor game state
  return A;
}
const PHASES = ['kit', 'floor', 'floorend', 'draft', 'shop', 'won', 'lost'];
export function normalizeArcade(raw) {   // a loaded save: keep what is valid, default the rest
  const A = newArcade(), o = raw && typeof raw === 'object' ? raw : {}, n = (v, lo, hi) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : lo, ob = v => v && typeof v === 'object' ? v : {};
  A.tickets = n(o.tickets, 0, 1e9);
  for (const p of PRIZES) if (ob(o.unlocks)[p.id]) A.unlocks[p.id] = true;
  for (const c of CABS) {
    A.heat[c] = n(ob(o.heat)[c], 0, ARCADE.heatMax); A.best[c] = n(ob(o.best)[c], 0, ARCADE.floors); A.plays[c] = n(ob(o.plays)[c], 0, 1e9); A.beat[c] = !!ob(o.beat)[c];
    const cl = ob(o.clears)[c]; if (Array.isArray(cl)) for (let h = 0; h <= ARCADE.heatMax; h++) A.clears[c][h] = n(cl[h], 0, 1e9);
    const cx = ob(ob(o.codex)[c]); for (const id in cx) if (itemOf(c, id)) A.codex[c][id] = {seen: !!ob(cx[id]).seen, runs: n(ob(cx[id]).runs, 0, 1e9), best: n(ob(cx[id]).best, 0, ARCADE.floors)};
  }
  for (const c of CABS) {
    const r = ob(o.runs)[c];
    if (!(r && typeof r === 'object' && r.cab === c && CAB[c].ready && PHASES.includes(r.phase) && Number.isFinite(r.floor) && r.floor >= 1 && r.floor <= ARCADE.floors && Array.isArray(r.items) && r.g && typeof r.g === 'object')) continue;
    A.runs[c] = r;
    if (CAB[c].stale && CAB[c].stale(r.g) && (r.phase === 'floor' || r.phase === 'floorend')) {   // a floor saved by an older version of its game: a new floor, no charge, no heart lost
      let sd = r.floor * 131 + r.heat * 7 + 1; const rnd = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; };
      r.target = Math.round(targetOf(c, r.floor, r.heat)); r.g = CAB[c].newFloor(ctxOf(r), rnd);   // the par may have changed with the new rules too
    }
  }
  return A;
}

// ---------- a run ----------
const ctxOf = run => ({floor: run.floor, target: run.target, heat: run.heat, bosses: run.floor === ARCADE.floors ? run.bosses : [], items: run.items, removed: run.removed, packs: run.packs});
export const ctxOfRun = ctxOf;
function seen(A, cab, id, add) { const e = A.codex[cab][id] || (A.codex[cab][id] = {seen: false, runs: 0, best: 0}); e.seen = true; if (add) e.runs++; }
function pickBy(list, rand) { return list[Math.floor(rand() * list.length) % list.length]; }

// n distinct offers from the cabinet's pool (the packs you own), rarity by the weights
export function drawOffers(A, run, rand, n) {
  const cab = CAB[run.cab];
  const pool = cab.items.filter(it => (it.pack === 0 || run.packs[it.pack]) && (it.stack || !run.items.includes(it.id)));
  const out = [];
  while (out.length < n && pool.length) {
    const avail = Object.keys(ARCADE.rar).filter(r => pool.some(it => it.rar === r));
    let roll = rand() * avail.reduce((a, r) => a + ARCADE.rar[r], 0), rar = avail[avail.length - 1];
    for (const r of avail) { roll -= ARCADE.rar[r]; if (roll < 0) { rar = r; break; } }
    const it = pickBy(pool.filter(i => i.rar === rar), rand);
    out.push(it.id); pool.splice(pool.indexOf(it), 1); seen(A, run.cab, it.id, false);
  }
  return out;
}
export const priceOf = (run, id) => Math.max(1, ARCADE.price[itemOf(run.cab, id).rar] + (run.heat >= 2 ? 1 : 0) - (run.haggle ? 1 : 0));
export const offerCount = run => ARCADE.offers - (run.heat >= 3 ? 1 : 0);

export function startRun(A, cab, heat, cost, rand) {
  const m = CAB[cab], h = Math.min(Math.max(0, Math.floor(heat) || 0), A.heat[cab]);
  const packs = {1: has(A, 'pack1_' + cab), 2: has(A, 'pack2_' + cab), 3: has(A, 'pack3_' + cab)};
  const bosses = [pickBy(m.bosses, rand).id]; if (h >= 4) bosses.push(pickBy(m.bosses.filter(b => b.id !== bosses[0]), rand).id);
  const run = {cab, heat: h, cost, floor: 1, hearts: ARCADE.hearts + (has(A, 'heart') ? 1 : 0), chips: has(A, 'chips') ? 3 : 0,
    rerolls: (h < 5 ? 1 : 0) + (has(A, 'reroll') ? 1 : 0), haggle: has(A, 'haggle'), jar: has(A, 'jar'), packs, bosses, items: [], removed: [],
    phase: 'floor', cleared: 0, tickets: 0, target: 0, res: null, offers: null, shop: null, payout: 0, g: null};
  if (has(A, 'pouch')) { const c = m.items.filter(i => i.pack === 0 && i.rar === 'common' && i.kind === 'charm'); if (c.length) { const it = pickBy(c, rand); run.items.push(it.id); seen(A, cab, it.id, false); } }
  A.plays[cab]++; A.runs[cab] = run;
  if (has(A, 'kit_' + cab) && m.kits.length) { run.phase = 'kit'; run.offers = m.kits.slice(); m.kits.forEach(id => seen(A, cab, id, false)); }
  else beginFloor(run, rand);
  return run;
}
function beginFloor(run, rand) {
  run.target = Math.round(targetOf(run.cab, run.floor, run.heat)); run.res = null; run.offers = null; run.shop = null;
  run.g = CAB[run.cab].newFloor(ctxOf(run), rand); run.phase = 'floor';
}
function take(run, id) { run.items.push(id); }
function nextFloor(run, rand) { run.floor++; beginFloor(run, rand); }
function afterDraft(A, run, rand) {   // the draft is over: a shop after floors 3 and 6, else the next floor
  run.offers = null;
  if (ARCADE.shops.includes(run.floor)) {
    run.phase = 'shop';
    run.shop = {items: drawOffers(A, run, rand, ARCADE.shopItems + (has(A, 'shop') ? 1 : 0)).map(id => ({id, price: priceOf(run, id), sold: false})), removed: false};
  } else nextFloor(run, rand);
}

function floorEnd(A, run, ev) {
  const m = CAB[run.cab], score = Math.floor(m.score(run.g)), t = run.target, ok = m.won ? m.won(run.g) : score >= t;   // a cabinet may have its own win rule (Pebble Drop: every target peg cleared); then `target` is only the par that chips are paid against
  const res = run.res = {ok, score, target: t, chips: 0, tickets: 0};
  if (ok) {
    res.chips = Math.min(ARCADE.chipCap, Math.max(0, Math.floor((score / t - 1) / ARCADE.chipStep + 1e-9))) + (m.bonusChips ? m.bonusChips(run.g) : 0); run.chips += res.chips;
    res.tickets = Math.round((1 + (run.floor === ARCADE.floors ? ARCADE.bossTickets : 0)) * (run.jar ? 1.25 : 1)); A.tickets += res.tickets; run.tickets += res.tickets;
    run.cleared = Math.max(run.cleared, run.floor);
  } else run.hearts--;
  run.phase = 'floorend'; ev.push({t: ok ? 'clear' : 'miss', floor: run.floor, score, target: t});
}
function endRun(A, run, won, ev) {
  run.phase = won ? 'won' : 'lost';
  run.payout = Math.round(run.cost * (CAB[run.cab].pay || ARCADE.pay)[run.cleared] * (1 + ARCADE.heat.coin * run.heat));
  A.best[run.cab] = Math.max(A.best[run.cab], run.cleared);
  let first = false;   // the first full clear of this cabinet: its lasting bonus
  if (won) { A.clears[run.cab][run.heat]++; if (run.heat >= A.heat[run.cab] && run.heat < ARCADE.heatMax) A.heat[run.cab] = run.heat + 1; first = !A.beat[run.cab]; A.beat[run.cab] = true; }
  run.first = first;
  for (const id of new Set(run.items)) { seen(A, run.cab, id, true); const e = A.codex[run.cab][id]; e.best = Math.max(e.best, run.cleared); }
  ev.push({t: 'end', cab: run.cab, won, first, payout: run.payout, cleared: run.cleared, heat: run.heat});
}

// the player's action. Returns the events it caused (an array, maybe empty), or null when it does nothing.
export function act(A, what, arg, rand, cab) {   // cab: whose run it is for (not needed for a prize)
  const ev = [];
  if (what === 'prize') {   // a Prize Counter unlock: works with or without a run
    const p = prizeById[arg]; if (!p || A.unlocks[p.id] || A.tickets < p.cost) return null;
    A.tickets -= p.cost; A.unlocks[p.id] = true; ev.push({t: 'prize', id: p.id}); return ev;
  }
  const run = A.runs[cab]; if (!run) return null;
  const m = CAB[run.cab];
  if (what === 'giveup') { if (run.phase === 'won' || run.phase === 'lost') return null; endRun(A, run, false, ev); return ev; }
  switch (run.phase) {
    case 'kit':
      if (what === 'pick' && run.offers[arg]) take(run, run.offers[arg]); else if (what !== 'skip') return null;
      beginFloor(run, rand); return ev;
    case 'floor':
      if (!m.act(run.g, ctxOf(run), what, arg, rand)) return null;
      if (m.done(run.g)) floorEnd(A, run, ev);
      return ev;
    case 'floorend':
      if (what !== 'next') return null;
      if (run.res.ok) {
        if (run.floor >= ARCADE.floors) endRun(A, run, true, ev);
        else { run.phase = 'draft'; run.offers = drawOffers(A, run, rand, offerCount(run)); if (!run.offers.length) afterDraft(A, run, rand); }   // nothing left to offer: no draft
      } else if (run.hearts <= 0) endRun(A, run, false, ev);
      else beginFloor(run, rand);   // a heart lost: the same floor again
      return ev;
    case 'draft':
      if (what === 'reroll') {
        if (run.rerolls > 0) run.rerolls--; else if (run.chips >= ARCADE.rerollCost) run.chips -= ARCADE.rerollCost; else return null;
        run.offers = drawOffers(A, run, rand, offerCount(run)); return ev;
      }
      if (what === 'remove' && m.draftRemove && m.removable(ctxOf(run)).includes(arg)) {   // a cabinet with `draftRemove`: the draft also offers one free removal from its bag
        const i = run.items.indexOf(arg); if (i >= 0) run.items.splice(i, 1); else run.removed.push(arg);
        afterDraft(A, run, rand); return ev;
      }
      if (what === 'pick' && run.offers[arg]) take(run, run.offers[arg]); else if (what !== 'skip') return null;
      afterDraft(A, run, rand); return ev;
    case 'shop': {
      if (what === 'buy') { const it = run.shop.items[arg]; if (!it || it.sold || run.chips < it.price) return null; run.chips -= it.price; it.sold = true; take(run, it.id); return ev; }
      if (what === 'remove') {
        if (run.shop.removed || run.chips < ARCADE.removeCost || !m.removable(ctxOf(run)).includes(arg)) return null;
        run.chips -= ARCADE.removeCost; run.shop.removed = true;
        const i = run.items.indexOf(arg); if (i >= 0) run.items.splice(i, 1); else run.removed.push(arg);
        return ev;
      }
      if (what === 'leave') { nextFloor(run, rand); return ev; }
      return null;
    }
    case 'won': case 'lost':
      if (what !== 'finish') return null;
      A.runs[run.cab] = null; return ev;
  }
  return null;
}
// time passes (the cabinet's animation: falling pebbles, spinning reels, flipping cards)
export function step(A, dt, rand, cab) {
  const run = A.runs[cab]; if (!run || run.phase !== 'floor') return [];
  const m = CAB[run.cab], ev = [];
  m.step(run.g, ctxOf(run), dt, rand);
  if (m.done(run.g)) floorEnd(A, run, ev);
  return ev;
}
