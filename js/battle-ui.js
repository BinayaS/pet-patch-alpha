// Battle screen (Sky Routes, phase 1): the HTML over the arena, and the flow of a battle. Rules: claude_BATTLE_DESIGN.md section 11.
// Look: the game's wood-and-cream pixel panels (css/battle.css, loaded when the first battle opens), Bramble fonts, icons at UI_PX.
//
//   const bt = await openBattle(renderer, {allies, foes, seed, opts, onClose})   // opts as battle.js newBattle (+ items: {id: {name, n, ...itemDef}})
//   A Sky Route fight (js/route-ui.js) passes {battle: the live engine state in the saved run, run: {act, foeTurn, items, finish}} instead: every
//   engine call goes through voyage.js (act / foeTurn), so the run and the save stay right; finish() runs when the result shows and its
//   answer (acorns, Ribbons, scroll, boons) fills the result panel. A reload re-opens the same state and the fight goes on from it.
//   main.js calls bt.frame(dt, draw) INSTEAD of view.render while bt.on; the rest is driven by that frame dt (no setTimeout), so
//   __pp.dev.step(frames) advances a battle exactly.
//
// Flow: an ally's turn shows its moves; pick a move, then a target (or the same move again for "all" and "self" moves). The engine
// (battle.js) has already applied everything when it returns the event list; the UI plays the events as a queue of short beats and
// moves its own "display state" D along with them, so bars drop hit by hit. Foe turns run by themselves after a short pause.
import * as E from './battle.js';
import {MOVES, STATUS, TYPES, eff as typeEff, isWeak, weaknesses} from './battle-data.js';
import {createArena, ready as sheetsReady, ROW, sheetOf} from './arena.js';
import {cellCanvas, iconCanvas, UI_PX} from './view.js';
import * as A from './audio.js';
import {t} from './text.js';

const damp = (k, dt) => 1 - Math.exp(-k * dt);
// battleui8.png cell order (art/battleui8/NOTES.md)
const IC = {st: {burn: 10, sting: 11, sleep: 12, slow: 13, soak: 14, daze: 15}, atk: 16, big: 17, buff: 18, debuff: 19, heal: 20, status: 21, guard: 22, pipF: 23, pipE: 24, brk: 25, weak: 26, pep: 27};
const typeIc = t => TYPES.indexOf(t);
const REACT_WORD = {steam: [t('battle.react.steam'), 'fire'], sap: [t('battle.react.sap'), 'leaf'], drink: [t('battle.react.drink'), 'leaf']};
const TYPE_COL = {leaf: '#5fa044', water: '#3f86d8', fire: '#e0702a', ground: '#a06c36', stone: '#858b99', sky: '#6bb8e8', steel: '#9aa6b6', bug: '#8fbc32', fairy: '#e27eba', night: '#6b4c9c'};
const STAT = {power: t('battle.stat.power.short'), guard: t('battle.stat.guard.short'), spirit: t('battle.stat.spirit.short'), speed: t('battle.stat.speed.short')};
const STAT_NAME = {power: t('battle.stat.power.name'), guard: t('battle.stat.guard.name'), spirit: t('battle.stat.spirit.name'), speed: t('battle.stat.speed.name')};
// short words, read once at load (the code that shows them often has a local named t)
const TX = {miss: t('battle.fx.miss'), ward: t('battle.fx.ward'), mirror: t('battle.fx.mirror'), shifts: t('battle.fx.shifts'), digs: t('battle.fx.digs'), blocked: t('battle.fx.blocked'),
  revived: t('battle.fx.revived'), zzz: t('battle.fx.zzz'), brk: t('battle.fx.break'), ko: t('battle.ui.ko'), revive: t('battle.ui.revive'), cure: t('battle.ui.cure'), broken: t('battle.ui.broken'),
  throw: t('battle.ui.throw'), flee: t('battle.ui.flee'), fleeSure: t('battle.ui.fleeSure'), quick: t('battle.move.quick'), heavy: t('battle.move.heavy')};
const TARGET = {foe: t('battle.target.foe'), foes: t('battle.target.foes'), ally: t('battle.target.ally'), allies: t('battle.target.allies'), self: t('battle.target.self')};
const DUR = {move: 0.45, item: 0.5, hit: 0.42, miss: 0.4, heal: 0.4, status: 0.35, statusTick: 0.38, stage: 0.32, ward: 0.3, pep: 0.18, ko: 0.55, revive: 0.45, break: 0.65, shieldRegrow: 0.3, reflect: 0.42, shift: 0.5, mirror: 0.3, hide: 0.4};

// ---- css, icons, portraits ----
let cssP = null;
function ensureCss() {
  if (cssP) return cssP;
  const v = new URL(import.meta.url).search;   // the ?v= tag index.html gave this file
  return cssP = new Promise(res => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/battle.css' + v; l.onload = l.onerror = res; document.head.appendChild(l); });
}
const upPx = () => window.uiPxDev || Math.max(1, Math.round(UI_PX * (window.devicePixelRatio || 1)));   // device px per art px of a UI icon
const URLS = new Map();
// The farm UI's icon pipeline (view.js iconCanvas): the cell with a 1 art px outline at UI_PX CSS px per art px, so an 8x8 icon is 20 CSS px.
// `big` is kept for old calls; every icon is the same size now.
function icon(i) {
  const k = i + '|' + upPx(); let u = URLS.get(k);
  if (!u) { u = iconCanvas(['battleui8', 8, i, 0]).toDataURL(); URLS.set(k, u); }
  return `<img class="px bi" src="${u}" width="20" height="20" alt="">`;
}
// the Steam (blind) marker: no battleui8 cell fits, so a tiny 8 x 8 cloud is drawn in code, at whole art pixels, in a 10 x 10 (1 px margin) box like the other icons
let steamU = null, steamUp = 0;
function steamIcon() {
  if (!steamU || steamUp !== upPx()) {
    const up = steamUp = upPx(), c = document.createElement('canvas'); c.width = c.height = 10 * up; const g = c.getContext('2d');
    ['..####..', '.#wwww#.', '#wwwwww#', '#wwwwww#', '.######.', '..#..#..', '.#..#...', '........'].forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === '.') return; g.fillStyle = ch === 'w' ? '#f4f6fa' : '#5a6070'; g.fillRect((x + 1) * up, (y + 1) * up, up, up);
    }));
    steamU = c.toDataURL();
  }
  return `<img class="px bi" src="${steamU}" width="20" height="20" alt="">`;
}
const heatPips = (n, max) => Array.from({length: max}, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
const PORT = new Map();
// the idle frame, 16 x 16 art px (the Keeper: its head and front) with a 1 px outline: 36 CSS px, 2 UI px per art px; never scaled
function portrait(a) {
  const up = upPx(), key = a.kind + '|' + up; if (PORT.has(key)) return PORT.get(key);
  const [sheet, cell] = sheetOf(a.kind, a.boss), src = cellCanvas(sheet, cell, 0, ROW[a.kind] || 0, false, up, false);
  const c = document.createElement('canvas'); c.width = c.height = 16 * up; const g = c.getContext('2d');
  g.drawImage(src, (2 + (cell === 32 ? 16 : 0)) * up, (2 + (cell === 32 ? 12 : 0)) * up, 16 * up, 16 * up, 0, 0, 16 * up, 16 * up);
  const o = document.createElement('canvas'); o.width = o.height = 18 * up; const h = o.getContext('2d');   // 1 art px margin, then the outline (8 neighbours, 1 art px)
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = 18 * up; const t = tmp.getContext('2d');
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) t.drawImage(c, (1 + dx) * up, (1 + dy) * up);
  t.globalCompositeOperation = 'source-in'; t.fillStyle = '#2a1a12'; t.fillRect(0, 0, 18 * up, 18 * up);
  h.drawImage(tmp, 0, 0); h.drawImage(c, up, up);
  const u = o.toDataURL(); PORT.set(key, u); return u;
}
const pic = a => `<img class="px bt-pic" src="${portrait(a)}" width="${18 * UI_PX}" height="${18 * UI_PX}" alt="">`;

// ---- the one battle ----
let B = null, arena = null, root = null, ctl = null;
let D = new Map();            // actor id -> what the screen shows now (moves along with the events)
let P = new Map();            // actor id -> plate nodes
let Hit = new Map(), Tag = new Map();
let run = null;   // the Sky Route hooks of this fight, or null
let fleeAsk = false, lastAlly = null, q = [], beat = null, phase = 'play', endDone = false, over = false, speed = 1, sel = null, onClose = null, sayT = 0, floats = [], sparks = [], keyH = null;
const $ = s => root.querySelector(s);
const alive = a => a.hp > 0;
const itemsOf = () => run ? run.items() : (B.opts.items || {});
const actorOf = id => B.actors.find(a => a.id === id);

export async function openBattle(renderer, cfg) {
  if (B) closeBattle();
  await Promise.all([ensureCss(), sheetsReady()]);
  run = cfg.run || null;
  B = cfg.battle || E.newBattle({allies: cfg.allies, foes: cfg.foes, seed: cfg.seed || 1, opts: cfg.opts || {}});
  onClose = cfg.onClose || null;
  q = []; beat = null; fleeAsk = false; lastAlly = null; phase = 'play'; endDone = false; over = false; sel = null; floats = []; sparks = []; sayT = 0;
  arena = createArena(renderer);
  build(); syncAll();
  arena.open(B, cfg.route || (run && run.route) || null);
  document.documentElement.classList.add('bt-on'); A.setScene('battle');
  keyH = e => { if (e.key === 'Escape') clearSel(); else if (/^[1-4]$/.test(e.key) && phase === 'player' && !over) { const b = root.querySelector(`.bt-mv[data-i="${+e.key - 1}"]:not([disabled]):not([hidden])`); if (b) b.click(); } };
  addEventListener('keydown', keyH);
  ctl = {get on() { return !!B; }, frame, state: () => B, close: closeBattle, setSpeed(n) { speed = Math.max(0.25, +n || 1); },
    info: () => ({phase, queued: q.length + (beat ? 1 : 0), speed, calls: arena.calls, triangles: arena.triangles, floats: floats.length})};
  pump(0); layout(0);
  return ctl;
}
export function closeBattle() {
  if (!B) return;
  removeEventListener('keydown', keyH); arena.close(); if (root) { const old = root; old.classList.add('fd-out'); setTimeout(() => old.remove(), 140); }   // fades out, then goes
  document.documentElement.classList.remove('bt-on'); A.setScene('farm');   // the route map (onClose) asks for its own scene again
  B = null; run = null; arena = null; root = null; D = new Map(); P = new Map(); Hit = new Map(); Tag = new Map(); q = []; beat = null;
  const f = onClose; onClose = null; if (f) f();
}

// ---- build the screen once; after this only text, classes and styles change (nodes are never replaced under the pointer) ----
function build() {
  root = document.createElement('div'); root.id = 'bt'; root.className = 'bt';
  root.innerHTML = `
    <div class="bt-top"><div class="bt-tl panel"><div class="bt-slots">${'<span class="bt-ts"><img class="px" width="36" height="36" alt=""></span>'.repeat(8)}</div></div></div>
    <div class="bt-say panel" hidden></div>
    <div class="bt-foes"></div>
    <div class="bt-field"></div>
    <div class="bt-cmd panel">
      <div class="bt-allies"></div>
      <div class="bt-act">
        <div class="bt-who"></div>
        <div class="bt-moves">${[0, 1, 2, 3].map(i => `<button class="bt-mv" data-i="${i}"><span class="mt"></span><span class="mn"></span><span class="mc"></span><span class="mm"></span></button>`).join('')}</div>
        <div class="bt-row"><button class="tbtn bt-item" data-a="items"><span>${t('battle.ui.items')}</span></button><button class="tbtn bt-rest" data-a="rest"><span>${t('battle.ui.rest')}</span></button><button class="tbtn bt-flee" data-a="flee"><span>${t('battle.ui.flee')}</span></button></div>
        <div class="bt-items panel" hidden></div>
      </div>
    </div>
    <div class="bt-res panel" hidden></div>`;
  document.body.appendChild(root); root.classList.add('fd-in'); const born = root; setTimeout(() => born.classList.remove('fd-in'), 230);
  const foes = $('.bt-foes'), allies = $('.bt-allies'), field = $('.bt-field');
  for (const a of B.actors) {
    const ally = a.side === 'ally', pl = document.createElement('button');
    pl.className = 'bt-plate ' + a.side; pl.dataset.id = a.id;
    pl.innerHTML = `<span class="bt-pt"><span class="bt-nm"></span><em class="bt-lv"></em></span><span class="bt-hp"><span class="gbar"><i></i></span><em class="bt-hv"></em></span>`
      + (ally ? `<span class="bt-pp">${icon(IC.pep)}<em class="bt-pv2"></em><span class="gbar pp"><i></i></span></span>` : '')
      + `<span class="bt-r1"></span><span class="bt-r2"></span>` + (a.gimmick && a.gimmick.heat ? `<span class="bt-ht"><em>${t('battle.ui.heat')}</em><span class="hp"></span></span>` : '') + `<span class="bt-pv"></span>`;
    (ally ? allies : foes).appendChild(pl);
    P.set(a.id, {el: pl, nm: pl.querySelector('.bt-nm'), lv: pl.querySelector('.bt-lv'), hpb: pl.querySelector('.bt-hp .gbar'), hpi: pl.querySelector('.bt-hp i'), hv: pl.querySelector('.bt-hv'),
      ppi: pl.querySelector('.pp i'), ppv: pl.querySelector('.bt-pv2'), r1: pl.querySelector('.bt-r1'), r2: pl.querySelector('.bt-r2'), ht: pl.querySelector('.bt-ht .hp'), pv: pl.querySelector('.bt-pv'),
      k: {}, hp: a.hp, pp: a.pep});
    const hz = document.createElement('button'); hz.className = 'bt-hit'; hz.dataset.id = a.id; hz.tabIndex = -1; hz.setAttribute('aria-label', a.name); field.appendChild(hz); Hit.set(a.id, {el: hz, k: ''});
    if (!ally) { const tg = document.createElement('div'); tg.className = 'bt-in s' + (a.idx % 2); tg.hidden = true; field.appendChild(tg); Tag.set(a.id, {el: tg, k: '', pk: ''}); }
  }
  root.addEventListener('click', onClick);
}

// ---- the display state D: copied from the engine when things settle, moved along by events while they play ----
const copy = a => ({id: a.id, side: a.side, kind: a.kind, boss: a.boss, name: a.name, level: a.level, types: a.types, hp: a.hp, maxhp: a.maxhp, pep: a.pep, pips: a.pips, pipsMax: a.pipsMax,
  mirror: a.mirror || 0, hidden: !!a.hidden, heat: a.heat || 0, heatMax: a.gimmick && a.gimmick.heat ? a.gimmick.heat.max : 0, blind: a.blind || 0,
  broken: a.broken, status: a.status ? {id: a.status.id, turns: a.status.turns} : null, st: {...a.st}, ward: a.ward ? {...a.ward} : null, revealed: a.revealed.slice(), intent: a.intent ? {move: a.intent.move, targets: a.intent.targets.slice()} : null, moves: a.moves.slice()});
function syncAll() { for (const a of B.actors) D.set(a.id, copy(a)); }
// what a foe plans, as an icon and a number (from the engine's own preview, so it is the exact damage)
function intentOf(f) {
  const it = f.intent; if (!it || f.hp <= 0) return null;
  const mv = MOVES[it.move], ef = mv.effect || {};
  let i = IC.status, num = '';
  if (mv.power > 0) {
    i = mv.weight === 'heavy' ? IC.big : IC.atk;
    try { num = String(E.preview(B, f.id, it.move, it.targets[0] != null ? it.targets[0] : f.id).total); } catch (e) { num = ''; }
  } else if (ef.heal) i = IC.heal;
  else if (ef.ward) i = IC.guard;
  else if (ef.stage) i = ef.stage[1] > 0 ? IC.buff : IC.debuff;
  return {i, num, name: mv.name, forced: !!it.forced};
}

// ---- events -> beats ----
function enqueue(events) { for (const ev of events) q.push(beatFor(ev)); }
function beatFor(ev) {
  let d = DUR[ev.type] || 0;
  if (ev.type === 'move' && !(MOVES[ev.move].power > 0)) d = 0.3;
  if (ev.type === 'turn') d = ev.skip ? 0.45 : 0;
  if (ev.type === 'status' && ev.ended) d = 0;
  return {ev, d, t: 0};
}
function pump(dt) {
  let left = dt * speed;
  for (let guard = 0; guard < 400; guard++) {
    if (beat) {
      const need = beat.d - beat.t;
      if (left < need) { beat.t += left; return; }
      left -= need; if (beat.end) beat.end(); beat = null;
    }
    if (!q.length && !advance()) return;
    if (q.length) { beat = q.shift(); if (beat.start) beat.start(); if (beat.ev) apply(beat.ev); }
  }
}
// the queue is empty: what happens next (a foe acts, the result shows, or the player picks)
function advance() {
  if (over) return false;
  if (E.result(B)) {
    if (endDone) return false;
    endDone = true; phase = 'end'; q.push({d: 0.8, t: 0, start: settle, end: showResult}); return true;
  }
  const cur = E.current(B); if (!cur) return false;
  if (cur.side === 'foe') {
    phase = 'play';
    q.push({d: 0.55, t: 0, start: () => { settle(); arena.setActive(cur.id); say(cur.name); }, end: () => enqueue(run ? run.foeTurn() : E.foeTurn(B))}); return true;
  }
  if (phase !== 'player') { phase = 'player'; settle(); }
  return false;
}
function settle() {
  syncAll(); arena.setActive(B.cur); refreshAll();
}

const fl = (id, html, cls = '') => spawnFloat(id, html, cls);
function apply(ev) {
  const d = id => D.get(id);
  switch (ev.type) {
    case 'turn': {
      const a = d(ev.id); a.pep = Math.min(E.PEP_MAX, a.pep + E.PEP_TURN);
      if (ev.skip === 'sleep') fl(ev.id, icon(IC.st.sleep) + TX.zzz, 'st');
      else if (ev.skip === 'break') { a.broken = false; say(t('battle.say.broken', {name: a.name})); } else arena.setActive(ev.id);
      break;
    }
    case 'move': {
      const mv = MOVES[ev.move], a = d(ev.from), cost = mv.pep + (a.status && a.status.id === 'daze' ? STATUS.daze.pep : 0);
      a.pep = Math.max(0, a.pep - cost); a.intent = null;
      say(t('battle.say.move', {name: a.name, move: mv.name}));
      A.fx('pp_bt_whoosh', mv.power > 0 ? 1 : 0.6);
      if (mv.power > 0) arena.lunge(ev.from, ev.targets[0], mv.kind === 'strike' ? 1.4 : 0.5); else arena.bounce(ev.from);
      break;
    }
    case 'item': { const it = (B.opts.items || {})[ev.item] || {}; say(t('battle.say.item', {name: d(ev.from).name, item: it.name || ev.item})); arena.bounce(ev.from); break; }
    case 'hit': {
      const t = d(ev.to); t.hp = ev.hp; t.pips = Math.max(0, t.pips - (ev.pips || 0));
      if (ev.weakRevealed && !t.revealed.includes(ev.weakRevealed)) t.revealed.push(ev.weakRevealed);
      arena.hurt(ev.to, ev.from); A.fx(ev.eff > 1.1 ? 'pp_bt_hit_super' : ev.eff < 0.9 ? 'pp_bt_hit_weak' : 'pp_bt_hit');
      fl(ev.to, '-' + ev.dmg + (ev.eff > 1.1 ? '!' : ''), ev.eff > 1.1 ? 'weak' : ev.eff < 0.9 ? 'resist' : 'dmg');
      if (ev.pips) fl(ev.to, icon(IC.pipE) + '-' + ev.pips, 'pip');
      break;
    }
    case 'miss': fl(ev.to, TX.miss, 'st'); A.fx('pp_bt_miss'); break;
    case 'heal': { const t = d(ev.id); t.hp = ev.hp; fl(ev.id, '+' + ev.amt, 'heal'); A.fx('pp_bt_heal'); break; }
    case 'pep': { d(ev.id).pep = ev.pep; fl(ev.id, icon(IC.pep) + '+' + ev.amt, 'pepf'); break; }
    case 'stage': { d(ev.id).st[ev.stat] = ev.now; fl(ev.id, icon(ev.n > 0 ? IC.buff : IC.debuff) + STAT_NAME[ev.stat], ev.n > 0 ? 'heal' : 'st'); break; }
    case 'ward': { const t = d(ev.id); t.ward = ev.pct > 0 ? {pct: ev.pct, turns: ev.turns} : null; if (ev.pct > 0) fl(ev.id, icon(IC.guard) + TX.ward, 'st'); break; }
    case 'mirror': { const t = d(ev.id); t.mirror = ev.on ? ev.turns : 0; if (ev.on) fl(ev.id, icon(IC.guard) + TX.mirror, 'st'); break; }
    case 'reflect': { const t = d(ev.to); t.hp = ev.hp; arena.hurt(ev.to, ev.from); A.fx('pp_bt_hit_weak'); fl(ev.to, icon(IC.guard) + '-' + ev.dmg, 'dmg'); break; }
    case 'shift': { const t = d(ev.id); t.types = ev.types.slice(); t.revealed = ev.revealed.slice(); A.fx('pp_bt_status'); fl(ev.id, TX.shifts, 'st'); break; }
    case 'hide': { const t = d(ev.id); t.hidden = ev.on; arena.hide(ev.id, ev.on); if (ev.on) fl(ev.id, TX.digs, 'st'); break; }
    case 'status': {
      const t = d(ev.id);
      if (ev.blocked) { fl(ev.id, TX.blocked, 'st'); A.ui('deny'); break; }
      if (ev.ended) { t.status = null; break; }
      t.status = {id: ev.status, turns: ev.turns}; A.fx('pp_bt_status'); fl(ev.id, icon(IC.st[ev.status]) + STATUS[ev.status].name, 'st'); break;
    }
    case 'statusTick': { const t = d(ev.id); t.hp = ev.hp; arena.hurt(ev.id, null); A.fx('pp_bt_hit_weak', 0.7); fl(ev.id, icon(IC.st[ev.status]) + '-' + ev.dmg, 'dmg'); break; }
    case 'ko': { const t = d(ev.id); t.hp = 0; t.status = null; t.intent = null; t.broken = false; arena.ko(ev.id); A.fx('pp_bt_ko'); break; }
    case 'revive': { const t = d(ev.id); t.hp = ev.hp; arena.revive(ev.id); A.fx('pp_bt_revive'); fl(ev.id, TX.revived, 'heal'); break; }
    case 'break': { const t = d(ev.id); t.broken = true; t.intent = null; burst(ev.id); A.fx('pp_bt_break'); break; }
    case 'shieldRegrow': { const t = d(ev.id); t.pips = ev.pips; t.broken = false; break; }
    case 'heat': {
      const t = d(ev.id); t.heat = ev.heat; t.heatMax = ev.max;
      if (ev.why === 'burst') { const p = P.get(ev.id); if (p) { p.el.classList.remove('flash'); void p.el.offsetWidth; p.el.classList.add('flash'); } }
      break;
    }
    case 'reaction': { const w = REACT_WORD[ev.kind]; if (w) fl(ev.id, w[0], 'react ' + w[1]); break; }
    case 'blind': d(ev.id).blind = ev.turns; break;
    default: break;   // win, lose, xp, error: the result panel reads the engine after the queue
  }
  refreshAll();
}

// ---- floating numbers and the Break burst: moved by the frame dt, placed in % of the screen ----
function spawnFloat(id, html, cls) {
  const p = arena.anchor(id); if (!p) return;
  const el = document.createElement('span'); el.className = 'bt-float ' + cls; el.innerHTML = html;
  const n = floats.filter(f => f.id === id && f.t < 0.6).length, field = $('.bt-field');
  field.appendChild(el); const f = {el, id, t: 0, life: 1.0, base: n * 20, k: '', x: p.x * field.clientWidth, y: p.y * field.clientHeight, w: el.offsetWidth};
  putFloat(f, f.base); floats.push(f);
}
function burst(id) {
  const p = arena.anchor(id); if (!p) return;
  const field = $('.bt-field');
  const t = document.createElement('span'); t.className = 'bt-float brk'; t.innerHTML = icon(IC.brk) + TX.brk;
  const fx = p.x * field.clientWidth, fy = p.y * field.clientHeight;
  field.appendChild(t); const bf = {el: t, id, t: 0, life: 1.3, base: 14, k: '', x: fx, y: fy, w: t.offsetWidth}; putFloat(bf, bf.base); floats.push(bf);
  for (let i = 0; i < 8; i++) {
    const el = document.createElement('span'); el.className = 'bt-spark'; el.innerHTML = icon(IC.brk);
    field.appendChild(el); el.style.left = g2(fx - el.offsetWidth / 2) + 'px'; el.style.top = g2(fy - el.offsetHeight / 2) + 'px'; const a = i / 8 * Math.PI * 2; sparks.push({el, vx: Math.cos(a) * 150, vy: Math.sin(a) * 110 - 30, x: 0, y: 0, t: 0, life: 0.6});
  }
}
function say(text) { const s = $('.bt-say'); s.textContent = text; s.hidden = false; sayT = 1.3; }

// ---- reading the screen into nodes (only what changed) ----
const setTxt = (p, key, el, v) => { if (p.k[key] !== v) { p.k[key] = v; el.textContent = v; } };
const setHtml = (p, key, el, v) => { if (p.k[key] !== v) { p.k[key] = v; el.innerHTML = v; } };
const setCls = (el, c, on) => { if (el.classList.contains(c) !== !!on) el.classList.toggle(c, !!on); };
function stageChips(a) { return Object.entries(a.st).filter(([, n]) => n).map(([k, n]) => `<b class="sc ${n > 0 ? 'up' : 'dn'}">${STAT[k]}${n > 0 ? '+' : ''}${n}</b>`).join(''); }
function refreshAll() {
  const act = B && B.cur;
  for (const a of B.actors) {
    const d = D.get(a.id), p = P.get(a.id), ally = d.side === 'ally';
    setTxt(p, 'nm', p.nm, d.name); setTxt(p, 'lv', p.lv, t('battle.ui.level', {n: d.level}));
    const types = d.types.map(t => icon(typeIc(t))).join(''), st = d.status ? icon(IC.st[d.status.id]) + `<b class="sc">${d.status.turns}</b>` : '', ward = d.ward ? icon(IC.guard) : '', mir = d.mirror > 0 ? `<b class="sc">${TX.mirror}</b>` : '';
    setHtml(p, 'r1', p.r1, types + st + (d.blind > 0 ? steamIcon() + `<b class="sc">${d.blind}</b>` : '') + ward + mir + stageChips(d));
    if (p.ht) setHtml(p, 'ht', p.ht, heatPips(d.heat, d.heatMax));
    if (!ally) {
      const pips = d.broken ? icon(IC.brk) + `<b class="bk-tag">${TX.broken}</b>` + icon(IC.pipE).repeat(d.pipsMax) : icon(IC.pipF).repeat(d.pips) + icon(IC.pipE).repeat(d.pipsMax - d.pips);
      const wk = weaknesses(d.types).map(t => d.revealed.includes(t) ? icon(typeIc(t)) : icon(IC.weak)).join('');
      setHtml(p, 'r2', p.r2, pips + '<span class="wk">' + wk + '</span>');
    }
    arena.mark(a.id, d.hp <= 0, d.broken); arena.hide(a.id, d.hidden && d.hp > 0);
    setCls(p.el, 'ko', d.hp <= 0); setCls(p.el, 'act', act === a.id && !over); setCls(p.el, 'bk', d.broken);
    p.el.disabled = false;
  }
  refreshIntents(); refreshTimeline(); refreshCmd();
}
function refreshIntents() {
  const hitBy = new Set();
  for (const f of B.actors) {
    if (f.side !== 'foe') continue;
    const d = D.get(f.id), tag = Tag.get(f.id), it = d.hp > 0 && !d.broken ? intentOfD(d) : null;
    if (it) for (const t of d.intent.targets) hitBy.add(t);
    const k = it ? it.i + '|' + it.num + (it.forced ? '|f' : '') : d.broken && d.hp > 0 ? 'brk' : '';
    if (tag.k !== k) { tag.k = k; tag.pk = ''; tag.el.hidden = !k; setCls(tag.el, 'forced', it && it.forced); tag.el.innerHTML = it ? icon(it.i) + (it.num ? `<b>${it.num}</b>` : '') : k === 'brk' ? icon(IC.brk) : ''; }
  }
  for (const a of B.actors) if (a.side === 'ally') setCls(P.get(a.id).el, 'tg', hitBy.has(a.id) && D.get(a.id).hp > 0);
}
// the intent of a display copy (D) from the engine's live numbers
function intentOfD(d) { const f = actorOf(d.id); return d.intent && f.intent && f.intent.move === d.intent.move ? intentOf(f) : null; }
function refreshTimeline() {
  if (E.result(B)) return;
  const ord = E.order(B, 8), slots = root.querySelectorAll('.bt-ts');
  slots.forEach((s, i) => {
    const a = ord[i] != null ? actorOf(ord[i]) : null, k = a ? a.id + a.kind + a.side + i : '';
    if (s.k !== k) {
      s.k = k; s.hidden = !a; if (!a) return;
      s.firstChild.src = portrait(a); s.className = 'bt-ts ' + a.side + (i === 0 ? ' cur' : ''); s.title = a.name;
    }
  });
}
function refreshCmd() {
  const now = B.cur ? actorOf(B.cur) : null, ally = now && now.side === 'ally' && !over && phase === 'player';
  if (now && now.side === 'ally') lastAlly = now.id;
  const cur = lastAlly ? actorOf(lastAlly) : null;   // between turns the last ally's moves stay on screen, greyed out
  root.classList.toggle('busy', !ally);
  $('.bt-who').textContent = cur ? cur.name : '';
  const btns = root.querySelectorAll('.bt-mv');
  btns.forEach((b, i) => {
    const id = cur ? cur.moves[i] : null, mv = id && MOVES[id];
    b.hidden = !mv; if (!mv) return;
    const cost = mv.pep + (cur.status && cur.status.id === 'daze' ? STATUS.daze.pep : 0), k = [id, cost, cur.pep >= cost, sel && sel.kind === 'move' && sel.id === id].join();
    if (b.k !== k) {
      b.k = k; b.dataset.m = id; b.dataset.dmg = mv.power > 0 ? 1 : 0;
      b.style.setProperty('--tc', TYPE_COL[mv.type]);
      b.querySelector('.mt').innerHTML = icon(typeIc(mv.type));
      b.querySelector('.mn').textContent = mv.name;
      b.querySelector('.mc').innerHTML = cost ? icon(IC.pep) + cost : '';
      b.querySelector('.mm').textContent = [TARGET[mv.target], mv.hits > 1 ? t('battle.move.hits', {n: mv.hits}) : '', mv.acc < 100 ? t('battle.move.acc', {n: mv.acc}) : '', mv.weight === 'quick' ? TX.quick : mv.weight === 'heavy' ? TX.heavy : ''].filter(Boolean).join(' ');
      b.disabled = cur.pep < cost;
      setCls(b, 'arm', sel && sel.kind === 'move' && sel.id === id);
    }
  });
  const items = itemsOf(), n = Object.values(items).filter(i => i.n == null || i.n > 0).length;
  $('.bt-item').disabled = !n || !ally; $('.bt-rest').disabled = !ally;
}

// ---- picking: a move or an item, then a target ----
function validFor(a, t, dead) {
  const foes = B.actors.filter(x => x.side === 'foe' && x.hp > 0 && !x.hidden).map(x => x.id), mates = B.actors.filter(x => x.side === 'ally' && (dead ? x.hp <= 0 : x.hp > 0)).map(x => x.id);
  return t === 'self' ? [a.id] : t === 'foe' || t === 'foes' ? foes : mates;
}
function arm(kind, id) {
  const a = actorOf(B.cur); if (!a || a.side !== 'ally') return;
  let t, dead = false;
  if (kind === 'move') t = MOVES[id].target;
  else { const def = itemsOf()[id]; t = def.target || (def.dmg ? 'foes' : 'ally'); dead = !!def.revive; }
  clearSel(true);
  const ids = validFor(a, t, dead);
  if (!ids.length) { A.ui('deny'); return; }
  A.ui('select');
  sel = {kind, id, t, ids, multi: t === 'foes' || t === 'allies' || t === 'self'};
  for (const tid of ids) { const p = P.get(tid); p.el.classList.add('can'); Hit.get(tid).el.classList.add('can'); p.pv.innerHTML = previewHtml(a, tid); }
  root.querySelectorAll('.bt-mv').forEach(b => setCls(b, 'arm', kind === 'move' && b.dataset.m === id));
  $('.bt-items').hidden = true;
}
function clearSel(keep) {
  if (!B) return;
  sel = null;
  for (const [id, p] of P) { p.el.classList.remove('can'); Hit.get(id).el.classList.remove('can'); if (p.pv.innerHTML) p.pv.innerHTML = ''; }
  root.querySelectorAll('.bt-mv.arm').forEach(b => b.classList.remove('arm'));
  if (!keep) root.querySelectorAll('.bt-mv').forEach(b => { b.k = ''; });
  if (!keep) refreshCmd();
}
function previewHtml(a, tid) {
  const t = actorOf(tid);
  if (sel.kind === 'item') {
    const def = itemsOf()[sel.id], mul = (a.traits.includes('foodie') ? 1.5 : 1) * ((B.opts.mods && B.opts.mods.brew) || 1);
    if (def.revive) return `<b class="h">${TX.revive}</b>`;
    if (def.dmg) return `<b class="d">~-${Math.ceil(def.dmg * (a.level + 5) / 15 * typeEff(def.type, t.types))}</b>`;
    return (def.heal ? `<b class="h">+${Math.min(t.maxhp - t.hp, Math.ceil(def.heal * t.maxhp * mul))}</b>` : '') + (def.pep ? icon(IC.pep) + `<b class="h">+${def.pep}</b>` : '') + (def.cure ? `<b class="h">${TX.cure}</b>` : '');
  }
  const mv = MOVES[sel.id], v = E.preview(B, a.id, sel.id, tid);
  let s = '';
  if (mv.power > 0) {
    s += `<b class="d">-${v.dmg}${v.hits > 1 ? 'x' + v.hits : ''}</b>`;
    if (isWeak(v.eff)) s += `<b class="w">x${+v.eff.toFixed(2)}</b>`; else if (v.eff < 0.9) s += `<b class="r">x${+v.eff.toFixed(2)}</b>`;
    if (v.pips) s += icon(IC.pipE) + `<b>-${v.pips}</b>`;
    if (v.kills) s += `<b class="k">${TX.ko}</b>`;
  }
  if (v.heal) s += `<b class="h">+${Math.min(v.heal, t.maxhp - t.hp)}</b>`;
  const ef = mv.effect || {};
  if (ef.status && !ef.self) s += icon(IC.st[ef.status]) + `<b>${v.chance}%</b>`;
  if (ef.stage) s += `<b class="${ef.stage[1] > 0 ? 'h' : 'r'}">${STAT[ef.stage[0]]}${ef.stage[1] > 0 ? '+' : ''}${ef.stage[1]}</b>`;
  if (ef.ward) s += icon(IC.guard) + `<b>-${Math.round(ef.ward[0] * 100)}%</b>`;
  if (v.mirrored && v.reflect) s += icon(IC.guard) + `<b class="r">-${v.reflect}</b>`;   // a Mirror on the target hurts the attacker back
  return s;
}
function commit(target) {
  if (!sel) return;
  const action = sel.kind === 'move' ? {move: sel.id, target} : {item: sel.id, target}, kind = sel.kind, id = sel.id;
  clearSel();
  const ev = run ? run.act(action) : E.act(B, action);
  if (ev.length === 1 && ev[0].type === 'error') { console.warn('battle: action refused', ev[0].why); A.ui('deny'); refreshAll(); return; }
  if (kind === 'item' && !run) { const d = B.opts.items[id]; if (d && d.n != null) d.n--; }
  A.ui('click'); phase = 'play'; $('.bt-items').hidden = true; enqueue(ev); refreshCmd();
}
function openItems() {
  const box = $('.bt-items');
  if (!box.hidden) { box.hidden = true; return; }
  const items = itemsOf(), a = actorOf(B.cur);
  box.innerHTML = Object.entries(items).map(([id, def]) => {
    const n = def.n == null ? '' : 'x' + def.n, no = def.n != null && def.n <= 0;
    const what = def.revive ? TX.revive : def.dmg ? TX.throw : [def.heal ? t('battle.item.heal', {n: Math.round(def.heal * 100)}) : '', def.pep ? t('battle.item.pep', {n: def.pep}) : '', def.cure ? TX.cure : ''].filter(Boolean).join(' ');
    return `<button class="tbtn bt-itm" data-item="${id}"${no ? ' disabled' : ''}><span>${def.name || id}</span><span class="c">${what}<b>${n}</b></span></button>`;
  }).join('');
  box.hidden = false; clearSel();
}
function onClick(e) {
  if (!B || over && !e.target.closest('[data-a="close"]')) return;
  const t = e.target;
  const fl = t.closest('[data-a="flee"]');   // two clicks: the first asks, the second leaves; any other click puts the question away
  if (fl) {
    if (!fleeAsk) { fleeAsk = true; A.ui('open'); fl.firstChild.textContent = TX.fleeSure; return; }
    fleeAsk = false; A.ui('click'); clearSel(); $('.bt-items').hidden = true; const ev = run ? run.flee() : E.flee(B); phase = 'play'; enqueue(ev); refreshCmd(); return;
  }
  if (fleeAsk) { fleeAsk = false; const f = $('.bt-flee'); if (f) f.firstChild.textContent = TX.flee; }
  const close = t.closest('[data-a="close"]'); if (close) { A.ui('click'); closeBattle(); return; }
  if (phase !== 'player') return;
  const mvb = t.closest('.bt-mv');
  if (mvb && !mvb.disabled) {
    const id = mvb.dataset.m;
    if (sel && sel.kind === 'move' && sel.id === id) { if (sel.multi) commit(sel.ids[0]); else clearSel(); } else arm('move', id);
    return;
  }
  const it = t.closest('.bt-itm'); if (it && !it.disabled) { arm('item', it.dataset.item); return; }
  const act = t.closest('[data-a]');
  if (act && act.dataset.a === 'items') { A.ui('open'); openItems(); return; }
  if (act && act.dataset.a === 'rest') { A.ui('click'); clearSel(); const ev = run ? run.act({skip: true}) : E.act(B, {skip: true}); phase = 'play'; $('.bt-items').hidden = true; enqueue(ev); refreshCmd(); return; }
  const tg = t.closest('.bt-plate, .bt-hit');
  if (tg && sel && sel.ids.includes(tg.dataset.id)) commit(tg.dataset.id);
}

// ---- the result ----
function showResult() {
  over = true; phase = 'end';
  const win = E.result(B) === 'win'; A.battleEnd(); A.fx(win ? 'pp_bt_win' : 'pp_bt_lose');
  const xp = E.xpFor(B), loot = E.loot(B), res = $('.bt-res'), fin = run ? run.finish() : null;
  const acorns = fin && fin.won ? fin.acorns : fin ? 0 : loot.acorns;
  const extra = fin && fin.won ? (fin.ribbons ? `<div class="bt-rr loot"><span class="n">${t('battle.result.ribbons')}</span><span class="x">+${fin.ribbons}</span></div>` : '') + (fin.scroll ? `<div class="bt-rr loot"><span class="n">${t('battle.result.scroll')}</span><span class="x">+1</span></div>` : '') : '';
  res.innerHTML = `<h2 class="${win ? 'win' : 'lose'}">${win ? t('battle.result.victory') : t('battle.result.defeat')}</h2>`
    + `<div class="bt-rows">${B.actors.filter(a => a.side === 'ally').map(a => `<div class="bt-rr${a.hp <= 0 ? ' ko' : ''}">${pic(a)}<span class="n">${a.name}</span><span class="x">${t('battle.result.xp', {n: xp[a.id] || 0})}</span></div>`).join('')}</div>`
    + `<div class="bt-rr loot"><span class="n">${t('battle.result.acorns')}</span><span class="x">+${acorns}</span></div>` + extra
    + `<button class="tbtn go" data-a="close"><span>${run ? t('battle.result.continue') : t('battle.result.close')}</span></button>`;
  res.hidden = false; root.classList.add('done'); clearSel(true);
  for (const [id, p] of P) p.el.classList.remove('act');
  refreshCmd();
}

// ---- every frame: the queue, the arena, bars that ease, the floats ----
function frame(dt, draw) {
  if (!B) return;
  pump(dt); arena.update(dt); layout(dt);
  if (draw) { arena.render(); }
}
function pct(v) { return (Math.round(v * 10) / 10) + '%'; }
// whole UI pixels: every position and bar length of the battle UI is a multiple of 2 CSS px (one UI pixel), so text and icons never sit on half pixels
const g2 = v => Math.round(v / 2) * 2;
// an intent chip must not sit on a plate (text on text): step it aside, to the left, the right or under the plate, whichever fits first
function clearOfPlates(fld, x, y, w, h) {
  const o = fld.getBoundingClientRect(), M = 8;   // plate outline 4 px + a 4 px gap
  const rs = [...document.querySelectorAll('.bt-foes .bt-plate, .bt-allies .bt-plate')].map(e => { const r = e.getBoundingClientRect(); return {l: r.left - o.left - M, t: r.top - o.top - M, r: r.right - o.left + M, b: r.bottom - o.top + M + 6}; });
  const hit = (cx, cy) => rs.find(r => cx < r.r && cx + w > r.l && cy < r.b && cy + h > r.t);
  let p = hit(x, y), n = 0;
  while (p && n++ < rs.length + 1) {
    const c = [[p.l - w, y], [p.r, y], [x, p.b]].map(([cx, cy]) => [g2(cx), g2(cy)]).find(([cx, cy]) => cx >= 0 && cx + w <= fld.clientWidth && cy >= 0 && cy + h <= fld.clientHeight && !hit(cx, cy));
    if (!c) break;
    [x, y] = c; p = hit(x, y);
  }
  return {x, y};
}
// the fill of a bar as whole CSS px (a measured track, re-measured after a resize); % only while the track has no size yet
function barW(p, key, track, frac) {
  const tw = track.clientWidth;   // measured each frame: plates change width
  return tw ? g2(Math.max(0, Math.min(1, frac)) * tw) + 'px' : pct(frac * 100);
}
// a float/spark: left/top in whole px from the anchor (x, y in px of the field), centred on its measured width
function putFloat(f, off) {
  const o = g2(off);
  f.el.style.left = g2(f.x - f.w / 2) + 'px'; f.el.style.top = (g2(f.y) - o) + 'px';
}
function layout(dt) {
  const k = damp(12, dt), fld = $('.bt-field');
  for (const a of B.actors) {
    const d = D.get(a.id), p = P.get(a.id), hz = Hit.get(a.id);
    p.hp += (d.hp - p.hp) * k; if (Math.abs(d.hp - p.hp) < 0.05) p.hp = d.hp;
    const f = d.maxhp ? p.hp / d.maxhp : 0, w = barW(p, 'h', p.hpb, f);
    if (p.k.w !== w) { p.k.w = w; p.hpi.style.width = w; setCls(p.hpb, 'red', f <= 0.25); setCls(p.hpb, 'mid', f > 0.25 && f <= 0.5); }
    setTxt(p, 'hv', p.hv, d.hp <= 0 ? TX.ko : Math.round(p.hp) + '/' + d.maxhp);
    if (p.ppi) { p.pp += (d.pep - p.pp) * k; if (Math.abs(d.pep - p.pp) < 0.02) p.pp = d.pep; const pw = barW(p, 'p', p.ppi.parentElement, p.pp / E.PEP_MAX); if (p.k.pw !== pw) { p.k.pw = pw; p.ppi.style.width = pw; } setTxt(p, 'pv2', p.ppv, d.pep + ''); }
    // the hit zone follows the sprite
    const bx = arena.box(a.id);
    if (bx) { const kk = [bx.x, bx.y, bx.w, bx.h].map(v => (v * 100).toFixed(1)).join(); if (hz.k !== kk) { hz.k = kk; const s = hz.el.style; s.left = (bx.x * 100).toFixed(1) + '%'; s.top = (bx.y * 100).toFixed(1) + '%'; s.width = (bx.w * 100).toFixed(1) + '%'; s.height = (bx.h * 100).toFixed(1) + '%'; } }
    const tag = Tag.get(a.id);
    if (tag && !tag.el.hidden) {   // the chip sits above the anchor: left/top in whole px from its measured size (no translate(-50%))
      const an = arena.anchor(a.id), fw = fld.clientWidth, fh = fld.clientHeight, kk = g2(an.x * fw) + ',' + g2(an.y * fh) + ',' + fw + ',' + fh;
      if (tag.pk !== kk) { if (tag.pk === '') { tag.w = tag.el.offsetWidth; tag.h = tag.el.offsetHeight; } tag.pk = kk; const pos = clearOfPlates(fld, g2(an.x * fw - tag.w / 2), g2(an.y * fh) - tag.h, tag.w, tag.h); tag.el.style.left = pos.x + 'px'; tag.el.style.top = pos.y + 'px'; }
    }
  }
  if (sayT > 0 && (sayT -= dt) <= 0) $('.bt-say').hidden = true;
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i]; f.t += dt;
    if (f.t >= f.life) { f.el.remove(); floats.splice(i, 1); continue; }
    const off = f.base + 34 * (1 - Math.exp(-5 * f.t)), o = f.t > f.life * 0.6 ? 1 - (f.t - f.life * 0.6) / (f.life * 0.4) : 1, kk = Math.round(off) + ',' + o.toFixed(2);
    if (f.k !== kk) { f.k = kk; putFloat(f, off); f.el.style.opacity = o.toFixed(2); }
  }
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i]; s.t += dt;
    if (s.t >= s.life) { s.el.remove(); sparks.splice(i, 1); continue; }
    const m = Math.exp(-4 * dt); s.vx *= m; s.vy = s.vy * m + 160 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
    s.el.style.transform = `translate(${g2(s.x)}px,${g2(s.y)}px)`; s.el.style.opacity = (1 - s.t / s.life).toFixed(2);
  }
}
