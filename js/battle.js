// Battle engine (Sky Routes, phase 1). Pure: no DOM, no three.js. The whole state B is plain JSON (so a run saves and resumes);
// the seeded RNG lives in B.rng. Rules: claude_BATTLE_DESIGN.md sections 5-6 and 9. Data: battle-data.js.
//
//   B = newBattle({allies, foes, seed, opts})      allies: {id, kind, level, name, moves, hold, traits, mood, hp?, pep?}, foes: {kind, level}
//   current(B) / order(B, n) / intent(B, foeId) / preview(B, actorId, moveId, targetId)
//   act(B, {move, target} | {item, target} | {skip: true})  -> events      (current actor is an ally)
//   foeTurn(B)                                                -> events      (current actor is a foe)
//   result(B) -> null | 'win' | 'lose'      xpFor(B) -> {allyId: xp}      loot(B) -> {acorns}
// opts: {night, pepGain (allies gain this much more Pep each turn), statusLess (a status on an ally lasts this many turns less),
//   items: {id: itemDef}, mods: {ally: {hp, power, guard, spirit, speed, dmg, take}, foe: {...}, brew}}
// itemDef: {heal (share of max HP), pep, revive (share), cure, dmg + type (a throw), status + chance, target: ally|allies|foe|foes}
// Events ({type, ...}): turn, move, item, hit, miss, status, statusTick, heal, pep, stage, ward, ko, revive, break, shieldRegrow, error, win, lose, xp,
//   heat {id, heat, max, why: turn|burst|break} (Kiln Golem), reaction {kind: steam|sap|drink, id (the target), from?} (type reactions, design 6.6),
//   blind {id, turns} (turns 0 = it ended). Keeper gimmicks (CREATURES.gimmick): regrow (shield pips), wave (a forced move every Nth turn),
//   heat (a counter that forces a move at max, reset by a Break). A forced move shows as the intent and costs no Pep.
//   Routes 4-8: rise {stat, every} (Cloud Whale: a stage up every Nth turn, a Break resets it; event stage), shift {every, forms} (Ring Queen: types
//   change, event shift {id, types, revealed}), a Moon Veil mirror (event mirror {id, on, turns}; the next Strike on the owner hurts the attacker
//   for half the damage, event reflect {from, to, dmg, hp}; Knacks pass through), dig {every, hide, move} (Rootmaw: hide = a dug-in turn nothing can
//   target, event hide {id, on}; then the forced move on the Nth turn). A Break strips a Keeper's ward and mirror (ward event with pct 0).
import {t, has} from './text.js';
import {CHART, TYPES, STATUS, REACT, MOOD, WAIT, HELD, MOVES, PET_BATTLE, CREATURES, STAB, BREAK_BONUS, STAGE, eff as typeEff, isWeak, movesAt} from './battle-data.js';

export const PEP_MAX = 10, PEP_START = 6, PEP_TURN = 2, STAGE_MAX = 3, MIRROR_SHARE = 0.5;

// ---- rng ---------------------------------------------------------------------------------------------------------
function rnd(B) {
  let t = B.rng = (B.rng + 0x6D2B79F5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---- helpers -----------------------------------------------------------------------------------------------------
const get = (B, id) => B.actors.find(a => a.id === id);
const alive = a => a.hp > 0;
const foesOf = (B, a) => B.actors.filter(x => x.side !== a.side && alive(x) && !x.hidden);   // a dug-in Keeper cannot be hit
const friendsOf = (B, a) => B.actors.filter(x => x.side === a.side && alive(x));
const stageMul = n => n >= 0 ? 1 + STAGE * n : 1 / (1 + STAGE * -n);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const frac = a => a.hp / a.maxhp;
const heldDef = a => (a.hold && HELD[a.hold]) || {};
const fix = x => Math.ceil(+x.toFixed(6));

function stat(B, a, k) {
  let v = a.base[k] * stageMul(a.st[k]);
  if (k === 'power' && a.status && a.status.id === 'burn') v *= STATUS.burn.power;
  if (k === 'guard' && a.status && a.status.id === 'soak') v *= STATUS.soak.guard;
  if (a.traits.includes('social')) v *= 1 + 0.05 * (friendsOf(B, a).length - (alive(a) ? 1 : 0));
  return v;
}
const spd = (B, a) => stat(B, a, 'speed') / (a.status && a.status.id === 'slow' ? STATUS.slow.wait : 1);
const waitOf = (B, a, weight) => 100 / stat(B, a, 'speed') * (WAIT[weight] || 1) * (a.status && a.status.id === 'slow' ? STATUS.slow.wait : 1);
// change something that alters Speed and move the actor on the timeline at once
function rescale(B, a, fn) {
  const before = spd(B, a); fn(); const after = spd(B, a);
  if (a.next > B.time) a.next = B.time + (a.next - B.time) * before / after;
}

// ---- build -------------------------------------------------------------------------------------------------------
function makeActor(B, side, idx, spec) {
  const pet = side === 'ally';
  const def = pet ? PET_BATTLE[spec.kind] : CREATURES[spec.kind];
  if (!def) throw new Error('unknown kind ' + spec.kind);
  const L = spec.level, mods = (B.opts.mods && B.opts.mods[side]) || {};
  const traits = (spec.traits || []).slice(), held = pet ? (HELD[spec.hold] || {}) : {};
  const mood = pet ? MOOD[spec.mood || 'okay'] : 1;
  const m = k => {
    let x = mood * (mods[k] || 1);
    if (traits.includes('nightowl') && B.opts.night) x *= 1.1;
    return x;
  };
  const b = def.base;
  const base = {
    hp: Math.round(b.hp * (L + 10) / 10 * (mods.hp || 1)),
    power: Math.round(b.power * (L + 10) / 20) * m('power'),
    guard: Math.round(b.guard * (L + 10) / 20) * m('guard') * (held.guard || 1),
    spirit: Math.round(b.spirit * (L + 10) / 20) * m('spirit'),
    speed: Math.round(b.speed * (L + 10) / 20) * m('speed') * (held.speed || 1) * (traits.includes('playful') ? 1.1 : 1),
  };
  const a = {
    id: String(pet && spec.id != null ? spec.id : (pet ? 'a' : 'f') + idx), side, idx, kind: spec.kind, level: L,
    name: spec.name || (pet ? (has(`battle.pet.${spec.kind}.name`) ? t(`battle.pet.${spec.kind}.name`) : spec.kind) : def.name),
    types: def.types || pet && def.types, base, maxhp: base.hp, hp: base.hp, pep: PEP_START,
    st: {power: 0, guard: 0, spirit: 0, speed: 0}, status: null, ward: null, next: 0, turnNo: 0,
    moves: pet ? (spec.moves && spec.moves.length ? spec.moves.slice() : movesAt(spec.kind, L)) : def.moves.slice(),
    hold: pet ? spec.hold || null : null, traits, mood: spec.mood || 'okay', used: {},
    pips: 0, pipsMax: 0, broken: false, revealed: [], intent: null, boss: !!def.boss, blind: 0, heat: 0, mirror: 0, hidden: false, form: 0,
    mul: {dmg: mods.dmg || 1, take: mods.take || 1}, ai: pet ? null : def.ai, gimmick: pet ? null : def.gimmick || null,
  };
  if (pet) {
    if (!a.moves.some(id => MOVES[id].pep === 0)) a.moves[0] = PET_BATTLE[spec.kind].learn[0][1];
    if (spec.hp != null) a.hp = clamp(spec.hp, 0, a.maxhp);
    if (spec.pep != null) a.pep = clamp(spec.pep, 0, PEP_MAX);
    else if (traits.includes('tireless')) a.pep = Math.min(PEP_MAX, a.pep + 4);
    if (traits.includes('homebody')) a.st.guard = 1;
  } else a.pips = a.pipsMax = def.pips;
  a.next = 100 / spd(B, a);
  return a;
}

export function newBattle({allies, foes, seed = 1, opts = {}}) {
  const B = {rng: (seed | 0) || 1, time: 0, cur: null, res: null, opts: JSON.parse(JSON.stringify(opts)), actors: [], start: []};
  allies.forEach((s, i) => B.actors.push(makeActor(B, 'ally', i, s)));
  foes.forEach((s, i) => B.actors.push(makeActor(B, 'foe', i, s)));
  for (const a of B.actors) if (a.side === 'foe') planIntent(B, a);
  advance(B, B.start);
  return B;
}

// ---- read API ----------------------------------------------------------------------------------------------------
export const current = B => B.cur ? get(B, B.cur) : null;
export const result = B => B.res;
export const intent = (B, foeId) => { const a = get(B, foeId); return a && alive(a) ? a.intent : null; };

// the next n actor ids on the timeline (the current actor first). A foe's first wait uses its planned move's weight.
export function order(B, n = 8) {
  const L = B.actors.filter(alive).map(a => ({a, next: a.next, first: true})), out = [];
  while (out.length < n && L.length) {
    let best = L[0]; for (const e of L) if (e.next < best.next) best = e;
    out.push(best.a.id);
    const w = best.first && best.a.intent ? MOVES[best.a.intent.move].weight : 'normal';
    best.next += waitOf(B, best.a, w); best.first = false;
  }
  return out;
}

// ---- damage ------------------------------------------------------------------------------------------------------
// one hit of mv from atk on def, `broken` = def is Broken at this moment
function calc(B, atk, mv, def, broken) {
  const strike = mv.kind === 'strike';
  const A = mv.fixed ? 1 : stat(B, atk, strike ? 'power' : 'spirit');
  const D = mv.fixed ? 1 : stat(B, def, strike ? 'guard' : 'spirit');
  const e = typeEff(mv.type, def.types);
  let m = mv.power * (atk.level + 5) / 15 * A / D * e;
  if (!mv.fixed && atk.types.includes(mv.type)) m *= STAB;
  if (broken) m *= BREAK_BONUS;
  const h = heldDef(atk);
  if (h.charm === mv.type) m *= 1.2;
  if (atk.traits.includes('greenpaw') && mv.type === 'leaf') m *= 1.1;
  m *= atk.mul.dmg * def.mul.take;
  if (def.ward) m *= 1 - def.ward.pct;
  return {dmg: Math.max(1, fix(m)), eff: e};
}

// all hits of mv on def, without changing anything (preview) or the same list the act applies
function hitList(B, atk, mv, def) {
  let hp = def.hp, pips = def.pips, broken = def.broken, clover = !!atk.used.clover, fossil = !!def.used.fossil;
  const rev = def.revealed.slice(), out = [];
  for (let i = 0; i < (mv.hits || 1) && hp > 0; i++) {
    const c = calc(B, atk, mv, def, broken);
    const h = {dmg: c.dmg, eff: c.eff, pips: 0, broke: false, weakRevealed: null};
    if (def.pipsMax > 0 && isWeak(c.eff)) {
      if (!rev.includes(mv.type)) { rev.push(mv.type); h.weakRevealed = mv.type; }
      if (pips > 0 && !broken) {
        const n = Math.min(pips, heldDef(atk).pips2 && !clover ? 2 : 1);
        clover = clover || !!heldDef(atk).pips2;
        pips -= n; h.pips = n;
        if (pips === 0) { broken = true; h.broke = true; }
      }
    }
    hp -= h.dmg;
    if (hp <= 0 && heldDef(def).survive && !fossil) { hp = 1; fossil = true; h.survived = true; }
    out.push(h);
  }
  return out;
}

export function preview(B, actorId, moveId, targetId) {
  const a = get(B, actorId), mv = MOVES[moveId], t = get(B, targetId);
  const e = mv.power > 0 ? typeEff(mv.type, t.types) : 1;
  const hits = mv.power > 0 ? hitList(B, a, mv, t) : [];
  const ef = mv.effect || {};
  const mirrored = !!t.mirror && mv.kind === 'strike' && mv.power > 0;   // Moonweaver's mirror: a Strike hurts the attacker too
  return {
    mirrored, reflect: mirrored && hits.length ? Math.max(1, Math.ceil(MIRROR_SHARE * hits[0].dmg)) : 0,
    dmg: hits.length ? hits[0].dmg : 0, hits: hits.length, total: hits.reduce((s, h) => s + h.dmg, 0), eff: e,
    pips: hits.reduce((s, h) => s + h.pips, 0), chance: ef.status || ef.stage ? (ef.chance == null ? 100 : ef.chance) : 0,
    heal: ef.heal ? Math.ceil(ef.heal * t.maxhp) : 0, kills: hits.reduce((s, h) => s + h.dmg, 0) >= t.hp,
    cost: mv.pep + (a.status && a.status.id === 'daze' ? STATUS.daze.pep : 0), acc: accOf(a, mv, t),
  };
}

// ---- effects -----------------------------------------------------------------------------------------------------
function koActor(B, a, ev) {
  a.hp = 0; a.status = null; a.ward = null; a.intent = null; a.broken = false; a.mirror = 0; a.hidden = false;
  ev.push({type: 'ko', id: a.id});
}
function setStage(B, t, k, n, ev) {
  const old = t.st[k], now = clamp(old + n, -STAGE_MAX, STAGE_MAX);
  if (now === old) return;
  if (k === 'speed') rescale(B, t, () => { t.st[k] = now; }); else t.st[k] = now;
  ev.push({type: 'stage', id: t.id, stat: k, n: now - old, now});
}
function setStatus(B, t, id, ev) {
  if (!alive(t)) return;
  if ((id === 'burn' && t.status && t.status.id === 'soak') || (id === 'daze' && t.traits.includes('sunny'))) { ev.push({type: 'status', id: t.id, status: id, blocked: true}); return; }
  const less = t.side === 'ally' && B.opts.statusLess || 0;   // a trail meal: a status on a pet lasts this many turns less (never under 1)
  rescale(B, t, () => { t.status = {id, turns: id === 'sleep' && t.boss ? 1 : Math.max(1, STATUS[id].turns - less), n: 0}; });
  ev.push({type: 'status', id: t.id, status: id, turns: t.status.turns});
}
function clearStatus(B, t, ev, why) {
  if (!t.status) return;
  const id = t.status.id; rescale(B, t, () => { t.status = null; });
  ev.push({type: 'status', id: t.id, status: id, ended: why || 'end'});
}
function healActor(B, t, amt, ev) {
  const n = Math.min(amt, t.maxhp - t.hp);
  if (n > 0) { t.hp += n; ev.push({type: 'heal', id: t.id, amt: n, hp: t.hp}); }
}
function gainPep(t, n, ev) {
  const g = Math.min(n, PEP_MAX - t.pep);
  if (g > 0) { t.pep += g; ev.push({type: 'pep', id: t.id, amt: g, pep: t.pep}); }
}
function applyEffect(B, user, t, e, ev, healMul = 1) {
  if (!e) return;
  if (e.heal && alive(t)) healActor(B, t, Math.ceil(e.heal * t.maxhp * healMul), ev);
  if (e.pep && alive(t)) gainPep(t, e.pep, ev);
  if (e.ward && alive(t)) { t.ward = {pct: e.ward[0], turns: e.ward[1]}; ev.push({type: 'ward', id: t.id, pct: e.ward[0], turns: e.ward[1]}); }
  if (e.mirror && alive(t)) { t.mirror = e.mirror; ev.push({type: 'mirror', id: t.id, on: true, turns: e.mirror}); }
  if (e.hide && alive(t)) { t.hidden = true; ev.push({type: 'hide', id: t.id, on: true}); }
  if (e.cure && alive(t)) clearStatus(B, t, ev, 'cure');
  const roll = () => e.chance == null || e.chance >= 100 || rnd(B) < e.chance / 100;
  if (e.stage && alive(t) && roll()) setStage(B, t, e.stage[0], e.stage[1], ev);
  if (e.status && alive(t) && roll()) setStatus(B, t, e.status, ev);
}

// type reactions on a Soaked target (REACT in battle-data.js): Fire makes Steam, Leaf drinks it up
function react(B, atk, mv, t, dmg, ev) {
  if (mv.type === 'fire') {
    clearStatus(B, t, ev, 'steam'); t.blind = Math.max(t.blind, REACT.steamTurns);
    ev.push({type: 'reaction', kind: 'steam', id: t.id, from: atk.id}, {type: 'blind', id: t.id, turns: t.blind});
  } else if (mv.type === 'leaf' && alive(atk)) {
    ev.push({type: 'reaction', kind: 'sap', id: t.id, from: atk.id}); healActor(B, atk, Math.max(1, Math.ceil(REACT.sap * dmg)), ev);
  }
}

// hit every target with mv (damage, then effects)
function hitTargets(B, a, mv, targets, ev, healMul) {
  let dealt = 0, landed = false;
  for (const t of targets) {
    if (!alive(a)) break;   // a reflected hit can KO the attacker
    if (!alive(t) && !mv.revive) continue;
    const acc = accOf(a, mv, t);
    if (acc < 100 && rnd(B) >= acc / 100) { ev.push({type: 'miss', from: a.id, to: t.id}); continue; }
    landed = true;
    if (mv.power > 0) {
      for (const h of hitList(B, a, mv, t)) {
        t.hp = Math.max(0, t.hp - h.dmg); dealt += h.dmg;
        if (h.pips) t.pips -= h.pips;
        if (h.pips && h.pips > 0 && heldDef(a).pips2) a.used.clover = true;
        if (h.weakRevealed) t.revealed.push(h.weakRevealed);
        if (h.survived) { t.hp = 1; t.used.fossil = true; }
        ev.push({type: 'hit', from: a.id, to: t.id, dmg: h.dmg, eff: h.eff, pips: h.pips, broke: h.broke, weakRevealed: h.weakRevealed, hp: t.hp});
        if (h.broke) {
          t.broken = true; t.intent = null; ev.push({type: 'break', id: t.id});
          if (t.gimmick && t.gimmick.heat && t.heat) { t.heat = 0; ev.push({type: 'heat', id: t.id, heat: 0, max: t.gimmick.heat.max, why: 'break'}); }
          if (t.ward) { t.ward = null; ev.push({type: 'ward', id: t.id, pct: 0, turns: 0}); }   // a Break strips a Keeper's iron and mirror, and calms its wind
          if (t.mirror) { t.mirror = 0; ev.push({type: 'mirror', id: t.id, on: false}); }
          const rg = t.gimmick && t.gimmick.rise;
          if (rg && t.st[rg.stat] > 0) setStage(B, t, rg.stat, -t.st[rg.stat], ev);
        }
        if (t.hp <= 0) { koActor(B, t, ev); break; }
        if (t.mirror && mv.kind === 'strike' && mv.power > 0 && h.dmg > 0) {   // Moon Veil throws half of the next Strike back
          t.mirror = 0; ev.push({type: 'mirror', id: t.id, on: false});
          const back = Math.max(1, Math.ceil(MIRROR_SHARE * h.dmg));
          a.hp = Math.max(0, a.hp - back); ev.push({type: 'reflect', from: t.id, to: a.id, dmg: back, hp: a.hp});
          if (a.hp <= 0) { koActor(B, a, ev); break; }
        }
        if (t.status && t.status.id === 'sleep') clearStatus(B, t, ev, 'wake');
        if (t.status && t.status.id === 'soak') react(B, a, mv, t, h.dmg, ev);
        const crop = heldDef(t).crop;
        if (crop && !t.used.crop && t.hp <= t.maxhp / 2) { t.used.crop = true; healActor(B, t, Math.ceil(crop * t.maxhp), ev); }
      }
    }
    if (mv.effect) applyEffect(B, a, t, mv.effect, ev, healMul);
  }
  if (mv.effect && mv.effect.drain && dealt > 0 && alive(a)) healActor(B, a, Math.ceil(mv.effect.drain * dealt), ev);
  if (mv.effect && mv.effect.self && landed && alive(a)) applyEffect(B, a, a, {...mv.effect, self: false, drain: 0, heal: 0}, ev);
}

// who a move hits; null when the target is not valid
function resolve(B, a, mv, targetId) {
  const foes = foesOf(B, a), friends = friendsOf(B, a);
  switch (mv.target) {
    case 'self': return [a];
    case 'foes': return foes.length ? foes : null;
    case 'allies': return friends.length ? friends : null;
    case 'foe': { const t = get(B, targetId); return t && alive(t) && !t.hidden && t.side !== a.side ? [t] : null; }
    case 'ally': { const t = get(B, targetId); return t && alive(t) && t.side === a.side ? [t] : null; }
  }
  return null;
}
// accuracy of mv from a on t: a Steamed (blind) attacker is less accurate against the other side
const accOf = (a, mv, t) => a.blind > 0 && t && t.side !== a.side ? Math.min(mv.acc, REACT.blindAcc) : mv.acc;
const moveCost = (a, mv) => mv.pep + (a.status && a.status.id === 'daze' ? STATUS.daze.pep : 0);

function useMove(B, a, mv, targets, ev, free) {
  if (!free) a.pep -= moveCost(a, mv);
  ev.push({type: 'move', from: a.id, move: mv.id, targets: targets.map(t => t.id)});
  hitTargets(B, a, mv, targets, ev);
}

// ---- turns -------------------------------------------------------------------------------------------------------
function checkEnd(B, ev) {
  if (B.res) return true;
  if (!B.actors.some(a => a.side === 'foe' && alive(a))) { B.res = 'win'; ev.push({type: 'win'}, {type: 'xp', xp: xpFor(B)}); }
  else if (!B.actors.some(a => a.side === 'ally' && alive(a))) { B.res = 'lose'; ev.push({type: 'lose'}); }
  if (B.res) B.cur = null;
  return !!B.res;
}

// end a turn: tick durations, gimmick, plan the next foe action, set the next wait
function finishTurn(B, a, weight, ev, skipped) {
  if (alive(a)) {
    if (a.status && a.status.id !== 'sleep' && --a.status.turns <= 0) clearStatus(B, a, ev);
    if (a.ward && --a.ward.turns <= 0) a.ward = null;
    if (a.mirror && --a.mirror <= 0) { a.mirror = 0; ev.push({type: 'mirror', id: a.id, on: false}); }
    const gm = a.gimmick;
    if (gm && !skipped && a.side === 'foe') {
      if (gm.rise && a.turnNo % gm.rise.every === 0 && a.st[gm.rise.stat] < (gm.rise.max || STAGE_MAX)) setStage(B, a, gm.rise.stat, 1, ev);   // Cloud Whale: the wind keeps rising
      if (gm.shift && a.turnNo % gm.shift.every === 0) {                                       // Ring Queen: her glamour changes her types
        a.form = (a.form + 1) % gm.shift.forms.length; a.types = gm.shift.forms[a.form].slice();
        a.revealed = a.revealed.filter(t => isWeak(typeEff(t, a.types)));
        ev.push({type: 'shift', id: a.id, types: a.types.slice(), revealed: a.revealed.slice()});
      }
    }
    if (a.blind > 0 && --a.blind === 0) ev.push({type: 'blind', id: a.id, turns: 0});
    const g = a.gimmick && a.gimmick.regrow;
    if (g && !skipped && a.turnNo % g.every === 0 && !(a.status && a.status.id === g.unless) && a.pips < a.pipsMax) {
      a.pips = Math.min(a.pipsMax, a.pips + g.pips); ev.push({type: 'shieldRegrow', id: a.id, pips: a.pips});
    }
    if (a.side === 'foe') planIntent(B, a);
    a.next = B.time + waitOf(B, a, weight);
  }
}

// run turn starts until an actor can act (sleeping and Broken actors lose theirs)
function advance(B, ev) {
  for (;;) {
    if (checkEnd(B, ev)) return;
    let a = null;
    for (const x of B.actors) if (alive(x) && (!a || x.next < a.next)) a = x;
    B.time = a.next; a.turnNo++; a.pep = Math.min(PEP_MAX, a.pep + PEP_TURN + (a.side === 'ally' && B.opts.pepGain || 0));
    if (a.hidden) { a.hidden = false; ev.push({type: 'hide', id: a.id, on: false}); }
    const s = a.status;
    if (s && (s.id === 'burn' || s.id === 'sting')) {
      const share = s.id === 'burn' ? STATUS.burn.tick : STATUS.sting.ticks[Math.min(s.n, 2)];
      s.n++;
      let d = Math.max(1, Math.ceil(share * a.maxhp));
      if (d >= a.hp && heldDef(a).survive && !a.used.fossil) { a.used.fossil = true; d = a.hp - 1; }
      a.hp -= d; ev.push({type: 'statusTick', id: a.id, status: s.id, dmg: d, hp: a.hp});
      if (a.hp <= 0) { koActor(B, a, ev); continue; }
    }
    if (a.status && a.status.id === 'soak' && a.types.includes('leaf') && a.hp < a.maxhp) {
      ev.push({type: 'reaction', kind: 'drink', id: a.id}); healActor(B, a, Math.max(1, Math.ceil(REACT.drink * a.maxhp)), ev);
    }
    if (a.status && a.status.id === 'sleep') {
      ev.push({type: 'turn', id: a.id, n: a.turnNo, skip: 'sleep'});
      if (--a.status.turns <= 0) clearStatus(B, a, ev, 'wake');
      finishTurn(B, a, 'normal', ev, true); continue;
    }
    if (a.broken) {
      a.broken = false; a.pips = a.pipsMax;
      ev.push({type: 'turn', id: a.id, n: a.turnNo, skip: 'break'}, {type: 'shieldRegrow', id: a.id, pips: a.pips});
      finishTurn(B, a, 'normal', ev, true); continue;
    }
    ev.push({type: 'turn', id: a.id, n: a.turnNo});
    B.cur = a.id; return;
  }
}

// ---- foe AI ------------------------------------------------------------------------------------------------------
function condOk(B, a, c, turnNo) {
  if (!c) return true;
  if (c.hpBelow != null && !(frac(a) < c.hpBelow)) return false;
  if (c.hpAbove != null && !(frac(a) > c.hpAbove)) return false;
  if (c.everyNth && turnNo % c.everyNth !== 0) return false;
  if (c.fromTurn && turnNo < c.fromTurn) return false;
  if (c.allyHpBelow != null && !friendsOf(B, a).some(f => frac(f) < c.allyHpBelow)) return false;
  if (c.noBuff && a.st[c.noBuff] > 0) return false;
  return true;
}
function pickTargets(B, a, mv, mode) {
  const foes = foesOf(B, a), friends = friendsOf(B, a);
  if (mv.target === 'self') return [a.id];
  if (mv.target === 'foes') return foes.map(t => t.id);
  if (mv.target === 'allies') return friends.map(t => t.id);
  if (mv.target === 'ally') return [friends.reduce((m, t) => frac(t) < frac(m) ? t : m).id];
  if (!foes.length) return [];
  if (mode === 'lowest') return [foes.reduce((m, t) => frac(t) < frac(m) ? t : m).id];
  if (mode === 'best') return [foes.reduce((m, t) => calc(B, a, mv, t, t.broken).dmg > calc(B, a, mv, m, m.broken).dmg ? t : m).id];
  return [foes[Math.floor(rnd(B) * foes.length)].id];
}
const basicOf = a => a.moves.find(id => MOVES[id].pep === 0) || a.moves[0];

// a gimmick can force this turn's move: wave = every Nth turn, heat = the counter is full
function forcedMove(a, turnNo) {
  const g = a.gimmick;
  if (!g) return null;
  if (g.heat && a.heat >= g.heat.max) return g.heat.move;
  if (g.wave && turnNo % g.wave.every === 0) return g.wave.move;
  if (g.dig) {   // Rootmaw: it digs in the turn before every Nth turn, and erupts under the party on the Nth
    if (turnNo % g.dig.every === 0) return g.dig.move;
    if (turnNo % g.dig.every === g.dig.every - 1) return g.dig.hide;
  }
  return null;
}
function planIntent(B, a) {
  const forced = forcedMove(a, a.turnNo + 1);
  if (forced) { a.intent = {move: forced, targets: pickTargets(B, a, MOVES[forced], a.ai.target), forced: true}; return; }
  const turnNo = a.turnNo + 1, budget = Math.min(PEP_MAX, a.pep + PEP_TURN) - (a.status && a.status.id === 'daze' ? STATUS.daze.pep : 0);
  const ok = a.ai.rules.filter(r => a.moves.includes(r.move) && MOVES[r.move].pep <= budget && condOk(B, a, r.if, turnNo));
  let rule = ok.find(r => r.first);
  if (!rule && ok.length) {
    let roll = rnd(B) * ok.reduce((s, r) => s + r.w, 0);
    for (const r of ok) { roll -= r.w; if (roll < 0) { rule = r; break; } }
    rule = rule || ok[ok.length - 1];
  }
  const id = rule ? rule.move : basicOf(a);
  a.intent = {move: id, targets: pickTargets(B, a, MOVES[id], a.ai.target)};
}

export function foeTurn(B) {
  const a = current(B), ev = [];
  if (B.res) return [{type: 'error', why: 'over'}];
  if (!a || a.side !== 'foe') return [{type: 'error', why: 'notfoe'}];
  const forced = !!a.intent.forced;
  let mv = MOVES[a.intent.move];
  if (!forced && moveCost(a, mv) > a.pep) mv = MOVES[basicOf(a)];
  let targets = resolve(B, a, mv, a.intent.targets[0]);
  if (!targets || (mv.target === 'foe' && a.intent.targets[0] == null)) targets = resolve(B, a, mv, pickTargets(B, a, mv, a.ai.target)[0]);
  if (targets) useMove(B, a, mv, targets, ev, forced);
  const hg = a.gimmick && a.gimmick.heat;
  if (hg) {   // Kiln Golem: +1 heat each turn, back to 0 after the burst
    a.heat = forced && mv.id === hg.move ? 0 : Math.min(hg.max, a.heat + 1);
    ev.push({type: 'heat', id: a.id, heat: a.heat, max: hg.max, why: a.heat ? 'turn' : 'burst'});
  }
  finishTurn(B, a, mv.weight, ev); advance(B, ev);
  return ev;
}

// ---- player actions ----------------------------------------------------------------------------------------------
function useItem(B, a, id, targetId, ev) {
  const def = B.opts.items && B.opts.items[id];
  if (!def) return 'item';
  const kind = def.target || (def.dmg ? 'foes' : 'ally');
  const tgt = get(B, targetId);
  let targets;
  if (kind === 'foes') targets = foesOf(B, a);
  else if (kind === 'allies') targets = friendsOf(B, a);
  else targets = tgt ? [tgt] : [];
  if (!targets.length) return 'target';
  if (kind === 'ally' && tgt.side !== a.side) return 'target';
  if (kind === 'foe' && tgt.side === a.side) return 'target';
  if (def.revive ? alive(tgt) : (kind === 'ally' && !alive(tgt))) return 'target';
  const healMul = (a.traits.includes('foodie') ? 1.5 : 1) * ((B.opts.mods && B.opts.mods.brew) || 1);
  ev.push({type: 'item', from: a.id, item: id, targets: targets.map(t => t.id)});
  for (const t of targets) {
    if (def.revive && !alive(t)) {
      t.hp = Math.max(1, Math.ceil(def.revive * t.maxhp * healMul)); t.next = B.time + 100 / spd(B, t);
      ev.push({type: 'revive', id: t.id, hp: t.hp});
    }
  }
  if (def.dmg) {
    const mv = {id, type: def.type, kind: 'knack', power: def.dmg, hits: 1, acc: 100, fixed: true, effect: def.status ? {status: def.status, chance: def.chance} : null};
    hitTargets(B, a, mv, targets, ev);
  } else {
    for (const t of targets) applyEffect(B, a, t, {heal: def.heal, pep: def.pep, cure: def.cure, status: def.status, chance: def.chance}, ev, healMul);
  }
  return null;
}

export function act(B, action) {
  const a = current(B);
  if (B.res || !a || a.side !== 'ally') return [{type: 'error', why: 'notally'}];
  const ev = [];
  if (action.skip) { gainPep(a, 2, ev); finishTurn(B, a, 'normal', ev); advance(B, ev); return ev; }
  if (action.item) {
    const bad = useItem(B, a, action.item, action.target, ev);
    if (bad) return [{type: 'error', why: bad}];
    finishTurn(B, a, 'normal', ev); advance(B, ev); return ev;
  }
  const mv = MOVES[action.move];
  if (!mv || !a.moves.includes(mv.id)) return [{type: 'error', why: 'move'}];
  if (moveCost(a, mv) > a.pep) return [{type: 'error', why: 'pep'}];
  const targets = resolve(B, a, mv, action.target);
  if (!targets) return [{type: 'error', why: 'target'}];
  useMove(B, a, mv, targets, ev);
  finishTurn(B, a, mv.weight, ev); advance(B, ev);
  return ev;
}

// Flee: the player leaves a fight that is still running. It ends as a loss with no XP and no loot, and nothing else is taken.
export function flee(B) {
  if (B.res) return [{type: 'error', why: 'over'}];
  B.res = 'lose'; B.fled = true;
  return [{type: 'flee'}, {type: 'lose'}];
}

// ---- rewards -----------------------------------------------------------------------------------------------------
// XP per ally from the foes beaten so far (a foe gives CREATURES xp x level / 6); KO pets get half
export function xpFor(B) {
  if (B.fled) return Object.fromEntries(B.actors.filter(a => a.side === 'ally').map(a => [a.id, 0]));   // a fled fight pays nothing
  let sum = 0;
  for (const f of B.actors) if (f.side === 'foe' && !alive(f)) sum += CREATURES[f.kind].xp * f.level / 6;
  const out = {};
  for (const a of B.actors) if (a.side === 'ally') out[a.id] = Math.round(sum * (alive(a) ? 1 : 0.5));
  return out;
}
export function loot(B) {
  if (B.fled) return {acorns: 0};
  let acorns = 0;
  for (const f of B.actors) if (f.side === 'foe' && !alive(f)) acorns += CREATURES[f.kind].acorns;
  return {acorns};
}
