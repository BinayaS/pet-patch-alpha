// Sky Route screens (claude_BATTLE_DESIGN.md sections 7, 10, 11): the Battle Ring's VOYAGE section, the route map overlay with its panels
// (camp, shop, event, boon pick, run end), the way into a run's battle, and the Journal pages (Badges, Field Guide).
// Rules and state live in voyage.js / route.js; this file only draws them and forwards clicks. No hint lines on screen: descriptions only.
// Look: the game's wood-and-cream pixel panels (css/battle.css), Bramble fonts, art at UI_PX (2 CSS px per art pixel), nothing scaled.
//
//   const RUI = initRouteUI({S, V, A, toast, save, get s(), get view(), refresh, secs, itemIco})   (main.js, once the farm is loaded)
//   RUI.panel(s) -> {key, html}   the VOYAGE section of the Battle Ring panel     RUI.panelClick(dataset) -> true when it was ours
//   RUI.journal(s, openPage) -> {key, html}   Badges + Field Guide rows       RUI.start(opts) / resume() / open() / close()
//   RUI.on   the route overlay is up (the farm draws nothing)                 RUI.run  a run exists
// The overlay is built once; its three parts (bar + side strip, map, modal) are redrawn only when an action changed the run, never on a
// timer, so a click is never lost. A fight is battle-ui.js on the run's own battle state, opened through voyage.js (act / foeTurn / finish).
import * as V from './voyage.js';
import {ROUTES, BADGES, BADGE_ORDER, BOONS, RUN, RUN_ITEMS, BREW_ITEMS, MEALS, RIBBON_STALL, RIBBON_STALL_ORDER} from './route-data.js';
import {PET_BATTLE, MOVES, TYPES, CREATURES, HELD} from './battle-data.js';
import {ITEM_DESC} from './data.js';
import {ROW, sheetOf} from './arena.js';
import {iconCanvas} from './view.js';
import {t as T, has} from './text.js';

// battleui8.png cells (art/battleui8/NOTES.md)
const IC = {wild: 28, elite: 29, camp: 30, shop: 31, event: 32, forage: 33, rival: 34, keeper: 35, here: 36, acorn: 37, ribbon: 38, badge: 39, pep: 27};
const KIND_ORDER = ['wild', 'elite', 'camp', 'shop', 'event', 'forage', 'keeper'];
const KIND = Object.fromEntries(KIND_ORDER.map(k => [k, [T('route.kind.' + k + '.name'), T('route.kind.' + k + '.desc')]]));
const TYPE_COL = {leaf: '#5fa044', water: '#3f86d8', fire: '#e0702a', ground: '#a06c36', stone: '#858b99', sky: '#6bb8e8', steel: '#9aa6b6', bug: '#8fbc32', fairy: '#e27eba', night: '#6b4c9c'};
const ROUTE_ALIAS = {mossy: 'hollow'};   // battle-data.js calls the first route "mossy"
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const cap = t => t[0].toUpperCase() + t.slice(1);

let C = null, root = null, cssDone = false, opening = false;
const U = {on: false, pick: {route: null, party: [], bag: [], meal: null, heat: 0}, notice: null, sub: null, sel: null, end: null, names: {}};
const $ = q => root.querySelector(q);

// ---- icons: cell -> data URL once, drawn at whole art pixels (iconCanvas: UI_PX CSS px per art pixel) ----
const MEMO = new Map();
function ic(art, outline = true) {
  const k = art.join() + outline; let u = MEMO.get(k);
  if (!u) { const c = iconCanvas(art, 0, outline); u = {src: c.toDataURL(), w: parseInt(c.style.width, 10)}; MEMO.set(k, u); }
  return `<img class="px bi" alt="" src="${u.src}" width="${u.w}" height="${u.w}">`;
}
const ui = (i, o) => ic(['battleui8', 8, i, 0], o);
const typeI = t => ui(TYPES.indexOf(t), false);
const badgeI = id => ui(IC.badge + BADGE_ORDER.indexOf(id));
const crit = (kind, boss) => { const [sheet, cell] = sheetOf(kind, boss); return ic([sheet, cell, 0, ROW[kind] || 0]); };
const bar = (f, cls = '') => `<span class="gbar ${cls}${f <= 0.25 ? ' red' : f <= 0.5 ? ' mid' : ''}"><i style="width:${Math.round(100 * Math.max(0, Math.min(1, f)))}%"></i></span>`;
const btn = (attrs, label, o = {}) => `<button class="tbtn${o.on ? ' on' : ''}" ${attrs}${o.dis ? ' disabled' : ''}>${label}</button>`;
const plain = h => `<span>${h}</span>`;

export function initRouteUI(ctx) {
  C = ctx;
  if (!cssDone) { cssDone = true; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/battle.css' + new URL(import.meta.url).search; document.head.appendChild(l); }
  const api = {
    get on() { return U.on; }, get run() { return !!(C.s && C.s.battle && C.s.battle.run); },
    panel, pet, panelClick, journal, start, resume, open, close, chip,
  };
  return api;
}
const sv = () => C.s;
const rv = () => V.runView(sv());
const act = fn => { fn(); C.save(); };

// ============ the Battle Ring's VOYAGE section ============
function itemFact(d) {
  const f = [];
  if (d.heal) f.push(T('route.ui.fact.heal', {n: Math.round(d.heal * 100)}));
  if (d.revive) f.push(T('route.ui.fact.revive', {n: Math.round(d.revive * 100)}));
  if (d.pep) f.push(T('route.ui.fact.pep', {n: d.pep}));
  if (d.cure) f.push(T('route.ui.fact.cure'));
  if (d.dmg) f.push(T(d.status ? 'route.ui.fact.dmg_status' : 'route.ui.fact.dmg', {n: d.dmg, type: d.type, status: d.status}));
  return T('route.ui.facts', {list: f.join(T('route.ui.fact.sep'))});
}
const problem = k => has('route.ui.problem.' + k) ? T('route.ui.problem.' + k, {n: RUN.bag}) : '';
function panel(s) {
  const run = s.battle.run, routes = V.routes(s), cands = V.candidates(s), pr = V.voyageProblem(s);
  if (!U.pick.route || !routes.some(r => r.id === U.pick.route && r.playable && r.unlocked)) U.pick.route = (routes.find(r => r.playable && r.unlocked) || {}).id || null;
  U.pick.party = U.pick.party.filter(id => cands.some(c => c.id === id && c.can));
  const rtRow = routes.find(r => r.id === U.pick.route), heatOpen = rtRow ? rtRow.heat : 0;
  U.pick.heat = Math.max(0, Math.min(U.pick.heat | 0, heatOpen));
  const stock = id => s.items[id] || 0;
  { const left = {}; U.pick.bag = U.pick.bag.filter(id => (left[id] = (left[id] || 0) + 1) <= stock(id)); }
  if (U.pick.meal && !stock(U.pick.meal)) U.pick.meal = null;
  const stall = stallHtml(s);
  const key = ['v', run ? 'run' : '', pr, U.pick.route, U.pick.heat, heatOpen, U.pick.party.join(), U.pick.bag.join(), U.pick.meal, Object.keys(BREW_ITEMS).concat(Object.keys(MEALS)).map(stock).join(), stall.key, cands.map(c => c.id + c.kind + c.level + c.can + (c.sore ? Math.ceil(c.sore / 30) : 0)).join(), s.battle.badges.join()].join('~');
  let h = `<div class="hd"><span>${T('route.ui.voyage')}</span></div>`;
  if (run) {
    const v = rv();
    return {key, html: h + `<div class="itext">${T('route.ui.away', {name: esc(v.name), row: Math.max(0, v.row + 1), rows: v.rows})}</div>`
      + btn('data-vresume="1"', `<span>${T('route.ui.back_to_map')}</span>`) + stall.html};
  }
  h += '<div class="vy-routes">' + routes.map(r => {
    const lock = !r.unlocked || !r.playable;
    return btn(`data-vroute="${r.id}"`, `<span>${badgeI(r.badge)}${esc(r.name.toUpperCase())}</span><span class="c">${r.owned ? T('route.ui.badge') : !r.playable ? T('route.ui.soon') : lock ? T('route.ui.locked') : ''}</span>`, {on: U.pick.route === r.id, dis: lock});
  }).join('') + '</div>';
  const rt = U.pick.route && ROUTES[U.pick.route];
  if (rt) h += `<div class="itext small">${T('route.ui.route_info', {route: esc(rt.name), lo: rt.wild[0], hi: rt.wild[1], badge: esc(BADGES[rt.badge].name), buff: esc(BADGES[rt.badge].text.toLowerCase())})}</div>`;
  if (heatOpen > 0) {
    h += `<div class="hd"><span>${T('route.ui.heat')}</span></div><div class="vy-heat">` + Array.from({length: heatOpen + 1}, (_, i) => btn(`data-vheat="${i}"`, `<span>${i}</span>`, {on: U.pick.heat === i})).join('') + '</div>'
      + `<div class="itext small">${T('route.ui.heat_info')}</div>`;
  }
  h += '<div class="jobs">' + (cands.map(c => btn(`data-vpet="${c.id}"`, `<span>${crit(c.kind)}${T('route.ui.pet_fight', {name: esc(c.name.toUpperCase()), level: c.level})}</span>`
    + (c.why === 'sore' ? `<span class="c">${T('route.ui.sore', {time: C.secs(c.sore)})}</span>` : c.why ? `<span class="c">${T('route.ui.busy')}</span>` : ''), {on: U.pick.party.includes(c.id), dis: !c.can})).join('') || `<div class="itext">${T('route.ui.no_fighters')}</div>`) + '</div>';
  h += bagHtml(s);
  const why = pr || (!U.pick.party.length ? 'party' : null) || V.startProblem(s, {route: ROUTE_ALIAS[U.pick.route] || U.pick.route, petIds: U.pick.party, bag: U.pick.bag, meal: U.pick.meal});
  h += btn('data-vstart="1"', `<span>${T('route.ui.start_run')}</span><span class="c">${U.pick.party.length}/3</span>`, {dis: !!why});
  h += `<div class="itext small">${why ? problem(why) : T('route.ui.start_note')}</div>`;
  return {key, html: h + stall.html};
}
// the bag (farm brews, up to RUN.bag) and the trail meal for the next run
function bagHtml(s) {
  const n = id => s.items[id] || 0, inBag = id => U.pick.bag.filter(x => x === id).length;
  const brews = Object.keys(BREW_ITEMS).filter(id => n(id) > 0), meals = Object.keys(MEALS).filter(id => n(id) > 0);
  let h = `<div class="hd"><span>${T('route.ui.bag', {n: U.pick.bag.length, max: RUN.bag})}</span></div>`;
  if (!brews.length) h += `<div class="itext small">${T('route.ui.no_brews')}</div>`;
  else h += '<div class="vbag">' + brews.map(id => `<div class="vb"><span class="vn">${C.itemIco(id, 20)}${esc(BREW_ITEMS[id].name.toUpperCase())}</span><span class="vq">${inBag(id)}/${n(id)}</span>`
    + btn(`data-vbag="${id}" data-vd="-1"`, '<span>-</span>', {dis: !inBag(id)}) + btn(`data-vbag="${id}" data-vd="1"`, '<span>+</span>', {dis: inBag(id) >= n(id) || U.pick.bag.length >= RUN.bag}) + '</div>').join('') + '</div>';
  h += `<div class="hd"><span>${T('route.ui.trail_meal')}</span></div>`;
  if (!meals.length) h += `<div class="itext small">${T('route.ui.no_meals')}</div>`;
  else h += '<div class="vy-routes">' + meals.map(id => btn(`data-vmeal="${id}"`, `<span>${C.itemIco(id, 20)}${esc(MEALS[id].name.toUpperCase())} ${n(id)}</span><span class="c">${esc(MEALS[id].text.toUpperCase())}</span>`, {on: U.pick.meal === id})).join('') + '</div>';
  return h;
}
// the Ribbon Stall (opens with the first Badge)
function stallHtml(s) {
  if (!C.S.ribbonStallOpen(s)) return {key: 'x', html: ''};
  const rows = RIBBON_STALL_ORDER.map(id => [id, C.S.ribbonProblem(s, id)]);
  const html = `<div class="hd"><span>${T('route.ui.ribbon_stall')}</span><span class="vrb">${ui(IC.ribbon, false)}${s.battle.ribbons}</span></div><div class="vy-routes">` + rows.map(([id, why]) => {
    const it = RIBBON_STALL[id];
    return btn(`data-vstall="${id}"`, `<span>${it.kind === 'item' ? C.itemIco(it.item, 20) : ''}${esc(it.name.toUpperCase())}</span><span class="c">${why === 'owned' ? T('route.ui.owned') : ui(IC.ribbon, false) + it.cost}</span>`, {dis: !!why});
  }).join('') + '</div>';
  return {key: s.battle.ribbons + rows.map(r => r[1]).join(), html};
}
// facts for a held item: its description, then what it does in battle
function heldFact(id) {
  const h = HELD[id], k = [];
  if (h.charm) k.push(T('route.ui.held.charm', {type: cap(h.charm)}));
  if (h.guard) k.push(T('route.ui.held.guard', {n: h.guard}));
  if (h.speed) k.push(T('route.ui.held.speed', {n: h.speed}));
  if (h.pips2) k.push(T('route.ui.held.pips2'));
  if (h.survive) k.push(T('route.ui.held.survive'));
  if (h.crop) k.push(T('route.ui.held.crop', {n: Math.round(h.crop * 100)}));
  return (ITEM_DESC[id] ? ITEM_DESC[id] + ' ' : '') + T('route.ui.facts', {list: k.join(T('route.ui.fact.sep'))});
}
// the pet sheet's battle part: held slot, battle types and the 4 moves (read-only; moves change at camps)
function pet(s, a) {
  const pb = PET_BATTLE[a.kind]; if (!pb) return {key: 'x', html: ''};
  const held = Object.keys(HELD).filter(id => (s.items[id] || 0) > 0 && id !== a.hold);
  const c = V.candidates(s).find(x => x.id === a.id), mv = c ? c.moves : [];
  const [cl, cx, cn] = C.S.combatLevelInfo(a);
  const key = [cl, Math.floor(cx), a.hold, held.map(id => id + s.items[id]).join(), mv.join(), a.mode === 'away'].join('~');
  let h = `<div class="isec"><div class="hd sh"><span>${T('route.ui.fight_lv', {n: cl})}</span><i class="hn">${cn ? T('route.ui.xp_of', {xp: Math.floor(cx), need: cn}) : T('route.ui.max')}</i></div><div class="irow"><span>${ui(IC.pep, false)}</span>${bar(cn ? cx / cn : 1)}</div><div class="hd"><span>${T('route.ui.held_hd')}</span></div>`;
  if (a.hold) h += `<div class="itext small">${esc(heldFact(a.hold))}</div>` + btn(`data-vhold="-" data-id="${a.id}"`, `<span>${C.itemIco(a.hold, 20)}${esc(HELD[a.hold].name.toUpperCase())}</span><span class="c">${T('route.ui.take_off')}</span>`, {on: true, dis: a.mode === 'away'});
  else h += `<div class="itext small">${T('route.ui.holds_nothing')}</div>`;
  if (held.length) h += '<div class="vy-routes">' + held.map(id => btn(`data-vhold="${id}" data-id="${a.id}"`, `<span>${C.itemIco(id, 20)}${esc(HELD[id].name.toUpperCase())} ${s.items[id]}</span><span class="c">${a.hold ? T('route.ui.swap') : T('route.ui.give')}</span>`, {dis: a.mode === 'away'})).join('') + '</div>';
  h += `<div class="hd"><span>${T('route.ui.battle_hd')}</span><span class="vrb">${pb.types.map(typeI).join('')}</span></div><div class="vmv">` + mv.map(id => { const m = MOVES[id];
    return `<div class="vm"><span class="vn">${typeI(m.type)}${esc(m.name.toUpperCase())}</span><span class="vq">${m.power ? T('route.ui.pow', {n: m.power}) : T('route.ui.knack')}</span></div>`; }).join('') + '</div></div>';
  return {key, html: h};
}
function panelClick(d) {
  const s = sv();
  if (d.vroute) { U.pick.route = d.vroute; U.pick.heat = 0; C.A.ui('click'); return true; }
  if (d.vheat) { U.pick.heat = +d.vheat; C.A.ui('click'); return true; }
  if (d.vpet) {
    const id = +d.vpet, i = U.pick.party.indexOf(id);
    if (i >= 0) U.pick.party.splice(i, 1); else if (U.pick.party.length < 3) U.pick.party.push(id); else C.toast(T('route.ui.max_pets'));
    C.A.ui('click'); return true;
  }
  if (d.vbag) {
    const id = d.vbag;
    if (d.vd === '-1') { const i = U.pick.bag.lastIndexOf(id); if (i >= 0) U.pick.bag.splice(i, 1); }
    else if (U.pick.bag.length < RUN.bag && U.pick.bag.filter(x => x === id).length < (s.items[id] || 0)) U.pick.bag.push(id);
    C.A.ui('click'); return true;
  }
  if (d.vmeal) { U.pick.meal = U.pick.meal === d.vmeal ? null : d.vmeal; C.A.ui('click'); return true; }
  if (d.vstall) { if (C.S.buyRibbon(s, d.vstall)) { C.save(); C.A.ui('buy'); } else C.A.ui('deny'); return true; }
  if (d.vhold) {
    if (C.S.setHold(s, +d.id, d.vhold === '-' ? null : d.vhold)) { C.save(); C.A.ui('click'); } else C.A.ui('deny');
    return true;
  }
  if (d.vstart) { start({route: U.pick.route, heat: U.pick.heat, petIds: U.pick.party.slice(), bag: U.pick.bag.slice(), meal: U.pick.meal}); return true; }
  if (d.vresume) { resume(); return true; }
  return false;
}

// ============ start, resume, close ============
function start(o) {
  const s = sv(); o = {...o, route: ROUTE_ALIAS[o.route] || o.route};
  const why = V.startProblem(s, o);
  if (why) { C.A.ui('deny'); C.toast(problem(why) || T('route.ui.cannot_start')); return false; }
  V.startRun(s, o); U.pick.party = []; U.pick.bag = []; U.pick.meal = null; U.pick.heat = 0; U.notice = U.sub = U.sel = U.end = null; C.save(); C.A.ui('buy');
  open(); return true;
}
function resume() { open(); }
function build() {
  root = document.createElement('div'); root.id = 'rt'; root.className = 'rt'; root.hidden = true;
  root.innerHTML = '<div class="rt-sky"></div><div class="rt-bar panel"></div><div class="rt-main"><div class="rt-mapw panel"><div class="rt-map"></div><div class="rt-key"></div></div><div class="rt-side panel"></div></div><div class="rt-modal" hidden><div class="rt-pan panel"></div></div>';
  document.body.appendChild(root);
  root.addEventListener('click', onClick);
  addEventListener('keydown', e => {   // Esc closes the map back to the farm; while a fight is open the map is hidden and battle-ui's own Esc (clear selection) is the only one
    if (e.key !== 'Escape' || e.repeat || !U.on || root.hidden || opening || U.end) return;
    e.preventDefault(); close(); C.A.ui('click');
  });
}
// the map fades and scales in / out (CSS .scr-in / .scr-out in index.html); hidden is set after the out
let rtT = 0;
function rtShow(on) {
  clearTimeout(rtT); root.classList.remove('scr-in', 'scr-out');
  if (on) { root.hidden = false; void root.offsetWidth; root.classList.add('scr-in'); rtT = setTimeout(() => root.classList.remove('scr-in'), 230); }
  else if (!root.hidden) { root.classList.add('scr-out'); rtT = setTimeout(() => { root.hidden = true; root.classList.remove('scr-out'); }, 140); }
}
function open() {
  if (!root) build();
  const s = sv(); if (!s.battle.run) return;
  U.on = true; rtShow(true); document.documentElement.classList.add('rt-on'); C.A.setScene('route');
  if (s.battle.run.B) { render(); openFight(); return; }   // a fight was on (reload, or the map was closed mid-fight): it goes on
  afterAction();
}
function close() {
  U.on = false; if (root) rtShow(false); document.documentElement.classList.remove('rt-on'); C.A.setScene('farm'); chip();
  C.refresh();
}
// the way back from the farm: a chip while a run exists and the map is closed
function chip() {
  let c = document.getElementById('rtchip');
  const menu = document.getElementById('menu'), covered = !!menu && menu.classList.contains('open') && document.documentElement.classList.contains('mq-narrow');   // a phone's drawer fills the bottom: the chip waits
  const on = !!(sv() && sv().battle.run) && !U.on && !covered;
  if (!on) { if (c) c.hidden = true; return; }
  if (!c) {
    c = document.createElement('button'); c.id = 'rtchip'; c.className = 'tbtn'; document.body.appendChild(c);
    c.addEventListener('click', () => { C.A.ui('click'); resume(); });
  }
  const html = `<span>${ui(IC.here)}${T('route.ui.sky_route')}</span>`;
  if (c.k !== html) { c.k = html; c.innerHTML = html; }
  c.hidden = false;
}

// after every action: pay out an ended run, then redraw
function afterAction() {
  const s = sv(); if (!s.battle.run) { render(); return; }
  const v = rv();
  if (v.over && !U.end) {
    U.names = Object.fromEntries(v.party.map(p => [p.id, p.name]));
    U.end = V.endRun(s); U.end.party = v.party; U.end.routeName = v.name; C.save(); C.refresh();
  }
  render();
}

// ============ the map screen ============
function render() {
  const s = sv(), v = s.battle.run ? rv() : null;
  if (!v && !U.end) { close(); return; }
  const route = v ? v.route : null;
  const bar = $('.rt-bar'), map = $('.rt-map'), side = $('.rt-side'), key = $('.rt-key');
  if (v) {
    bar.innerHTML = `<button class="tbtn" data-a="farm"><span>${T('route.ui.farm')}</span></button><span class="rt-title">${esc(v.name.toUpperCase())}</span>`
      + `<span class="rt-cur">${ui(IC.acorn)}<b>${v.acorns}</b></span><span class="rt-cur">${ui(IC.ribbon)}<b>${v.ribbons}</b></span>`
      + btn('data-a="fly"', `<span>${T('route.ui.fly_home')}</span>`, {dis: !canFly(v)});
    map.innerHTML = mapHtml(v);
    key.innerHTML = KIND_ORDER.map(k => `<span class="rt-k">${ui(IC[k])}${KIND[k][0].toUpperCase()}</span>`).join('');
    side.innerHTML = sideHtml(v);
  } else { bar.innerHTML = `<span class="rt-title">${T('route.ui.sky_route')}</span>`; map.innerHTML = ''; key.innerHTML = ''; side.innerHTML = ''; }
  modal(v);
}
const canFly = v => !v.over && v.at !== null && v.map && nodeKindAt(v, v.at) === 'camp' && (!v.pending || v.pending.kind === 'camp');
const nodeAtId = (v, id) => id === 'k' ? v.map.keeper : v.map.rows[+id.split(',')[0]][+id.split(',')[1]];
const nodeKindAt = (v, id) => nodeAtId(v, id).kind;
function mapHtml(v) {
  const rows = v.map.rows, L = rows.length + 1, pos = (row, i, n) => ({x: (i + 0.5) / n * 100, y: 100 - (row + 0.75) / (L + 0.55) * 100});
  const P = {};
  rows.forEach((r, ri) => r.forEach((n, i) => { P[n.id] = pos(ri, i, r.length); })); P.k = pos(rows.length, 0, 1);
  const reach = new Set(v.choices.map(c => c.id)), canPick = !v.over && !v.pending && !v.pendingBoons.length && !v.battle;
  let lines = '';
  const line = (a, b, on) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${on ? 'on' : ''}"/>`;
  for (const r of rows) for (const n of r) for (const t of n.next) lines += line(P[n.id], P[t], v.at === n.id && reach.has(t));
  if (v.at === null) for (const n of rows[0]) lines += line({x: 50, y: 100 - 0.2 / (L + 0.55) * 100}, P[n.id], true);
  let h = `<svg class="rt-lines" viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>`;
  const nodes = [...rows.flat(), v.map.keeper];
  for (const n of nodes) {
    const p = P[n.id], can = canPick && reach.has(n.id), here = v.at === n.id, past = !can && !here && n.row <= v.row && v.at !== null;
    const label = T('route.ui.node_label', {name: KIND[n.kind][0], desc: KIND[n.kind][1]});
    h += `<button class="rt-n ${n.kind}${can ? ' can' : ''}${here ? ' here' : ''}${past ? ' past' : ''}${n.kind === 'keeper' ? ' big' : ''}" data-node="${n.id}" style="left:${p.x}%;top:${p.y}%"${can ? '' : ' disabled'} title="${label}" aria-label="${label}">${ui(IC[n.kind])}</button>`;
  }
  const hp = v.at === null ? {x: 50, y: 100 - 0.2 / (L + 0.55) * 100} : P[v.at];
  h += `<span class="rt-here" style="left:${hp.x}%;top:${hp.y}%">${ui(IC.here)}</span>`;
  return h;
}
function sideHtml(v) {
  const party = v.party.map(p => {
    const hp = p.ko ? 0 : Math.round(p.hpf * p.max);
    return `<div class="rt-pl${p.ko ? ' ko' : ''}">${crit(p.kind)}<span class="rt-pn"><span class="bt-pt"><span class="bt-nm">${esc(p.name)}</span><em class="bt-lv">${T('route.ui.lv', {n: p.level})}</em></span>${bar(p.ko ? 0 : p.hpf)}<em class="bt-hv">${p.ko ? T('route.ui.ko') : hp + '/' + p.max}</em></span></div>`;
  }).join('');
  const bag = v.bag.length ? v.bag.map(b => `<span class="rt-it" title="${esc(itemFact(b))}">${esc(b.name)}</span>`).join('') : `<span class="rt-none">${T('route.ui.empty')}</span>`;
  const boons = v.boons.length ? v.boons.map(b => `<span class="rt-it" title="${esc(b.text)}">${esc(b.name)}<em>${esc(b.text)}</em></span>`).join('') : `<span class="rt-none">${T('route.ui.none_yet')}</span>`;
  return `<div class="rt-h">${T('route.ui.party')}</div><div class="rt-party">${party}</div>`
    + `<div class="rt-sec"><div class="rt-h">${T('route.ui.bag', {n: v.bag.length, max: RUN.bag})}</div><div class="rt-bag">${bag}</div></div>`
    + `<div class="rt-sec"><div class="rt-h">${T('route.ui.boons')}</div><div class="rt-boons">${boons}</div></div>`
    + (v.scrolls ? `<div class="rt-h">${T('route.ui.scrolls', {n: v.scrolls})}</div>` : '');
}

// ============ panels over the map ============
function modal(v) {
  const m = $('.rt-modal'), pan = $('.rt-pan'); let html = '';
  if (U.end) html = endHtml();
  else if (U.notice) html = noticeHtml();
  else if (v && v.pendingBoons.length) html = boonHtml(v);
  else if (v && v.pending && v.pending.kind === 'camp') html = campHtml(v);
  else if (v && v.pending && v.pending.kind === 'shop') html = shopHtml(v);
  else if (v && v.pending && v.pending.kind === 'event') html = eventHtml(v);
  m.hidden = !html; if (pan.k !== html) { pan.k = html; pan.innerHTML = html; pan.scrollTop = 0; }
}
const head = t => `<h2 class="rt-ph">${esc(t)}</h2>`;
function campHtml(v) {
  if (U.sub === 'train') return head(T('route.ui.train')) + `<div class="rt-d">${T('route.ui.train_one', {n: RUN.camp.train})}</div>` + v.party.map(p => btn(`data-a="train" data-id="${p.id}"`, `<span>${crit(p.kind)}${esc(p.name.toUpperCase())}</span><span class="c">${T('route.ui.lv_up', {n: p.level})}</span>`)).join('') + btn('data-a="sub0"', `<span>${T('route.ui.back')}</span>`);
  if (U.sub === 'moves') return movesHtml(v);
  return head(T('route.ui.camp')) + `<div class="rt-d">${T('route.ui.camp_desc')}</div>`
    + btn('data-a="heal"', `<span>${T('route.ui.rest')}</span><span class="c">${T('route.ui.rest_hp', {n: RUN.camp.heal * 100})}</span>`) + `<div class="rt-d small">${T('route.ui.rest_info', {n: RUN.camp.heal * 100})}</div>`
    + btn('data-a="sub" data-v="train"', `<span>${T('route.ui.train')}</span><span class="c">${T('route.ui.train_xp', {n: RUN.camp.train})}</span>`) + `<div class="rt-d small">${T('route.ui.train_info', {n: RUN.camp.train})}</div>`
    + btn('data-a="sub" data-v="moves"', `<span>${T('route.ui.moves')}</span>`) + `<div class="rt-d small">${T('route.ui.moves_info')}</div>`
    + `<div class="rt-row">${btn('data-a="leave"', `<span>${T('route.ui.move_on')}</span>`)}${btn('data-a="fly"', `<span>${T('route.ui.fly_home')}</span>`)}</div>`;
}
function movesHtml(v) {
  const pet = v.party.find(p => p.id === U.sel) || v.party[0]; U.sel = pet.id;
  const known = PET_BATTLE[pet.kind].learn.filter(([l]) => l <= pet.level).map(([, id]) => id);
  return head(T('route.ui.moves')) + `<div class="rt-row">${v.party.map(p => btn(`data-a="mpet" data-id="${p.id}"`, `<span>${crit(p.kind)}${esc(p.name.toUpperCase())}</span>`, {on: p.id === pet.id})).join('')}</div>`
    + `<div class="rt-d small">${T('route.ui.moves_count', {n: pet.moves.length})}</div>`
    + '<div class="rt-moves">' + known.map(id => {
      const m = MOVES[id], on = pet.moves.includes(id);
      return `<button class="bt-mv${on ? ' arm' : ''}" data-a="mv" data-m="${id}" style="--tc:${TYPE_COL[m.type]}"><span class="mt">${typeI(m.type)}</span><span class="mn">${esc(m.name)}</span><span class="mc">${m.pep ? ui(IC.pep, false) + m.pep : ''}</span><span class="mm">${on ? T('route.ui.packed') : T('route.ui.known')}</span></button>`;
    }).join('') + '</div>'
    + btn('data-a="movedone"', `<span>${T('route.ui.done')}</span>`);
}
function shopHtml(v) {
  const stock = v.pending.stock;
  return head(T('route.ui.pedlar')) + `<div class="rt-d">${ui(IC.acorn)}${T('route.ui.purse', {acorns: v.acorns, n: v.bag.length, max: RUN.bag})}</div>`
    + stock.map((s, i) => {
      const item = s.kind === 'item' ? RUN_ITEMS[s.id] : null, can = !s.sold && v.acorns >= s.price && (!item || v.bag.length < RUN.bag);
      return btn(`data-a="buy" data-i="${i}"`, `<span>${esc(item ? item.name.toUpperCase() : T('route.ui.scroll'))}</span><span class="c">${s.sold ? T('route.ui.sold') : ui(IC.acorn, false) + s.price}</span>`, {dis: !can})
        + `<div class="rt-d small">${item ? itemFact(item) : T('route.ui.scroll_info')}</div>`;
    }).join('') + btn('data-a="leave"', `<span>${T('route.ui.move_on')}</span>`);
}
function eventHtml(v) {
  const e = v.pending;
  return head(e.name) + `<div class="rt-d">${esc(e.text)}</div>`
    + e.choices.map((c, i) => btn(`data-a="ev" data-i="${i}"`, `<span>${esc(c.t.toUpperCase())}</span>`, {dis: v.acorns < c.cost})).join('');
}
function boonHtml(v) {
  return head(T('route.ui.pick_boon')) + `<div class="rt-d">${T('route.ui.boon_info')}</div><div class="rt-boonrow">`
    + v.pendingBoons.map((b, i) => `<button class="tbtn rt-boon" data-a="boon" data-i="${i}"><span>${esc(b.name.toUpperCase())}</span><span class="rt-bt">${esc(b.text)}</span></button>`).join('') + '</div>'
    + btn('data-a="boonskip"', `<span>${T('route.ui.skip')}</span>`);
}
function noticeHtml() {
  const n = U.notice;
  return head(n.title) + (n.text ? `<div class="rt-d">${esc(n.text)}</div>` : '') + (n.html || '') + btn('data-a="ok"', `<span>${T('route.ui.continue')}</span>`);
}
function endHtml() {
  const e = U.end, nm = id => esc(U.names[id] || T('route.ui.pet')), lv = id => e.levels.find(l => l.id === Number(id));
  const title = e.won ? T('route.ui.cleared') : e.flew ? T('route.ui.back_home') : T('route.ui.wiped'), cls = e.won ? 'win' : e.flew ? 'fly' : 'lose';
  const rows = [];
  if (e.badge) rows.push(`<div class="rt-badge">${badgeI(e.badge)}<span><b>${esc(BADGES[e.badge].name.toUpperCase())}</b><em>${T('route.ui.sentence', {text: esc(BADGES[e.badge].text)})}</em></span></div>`);
  for (const id in e.xp) rows.push(`<div class="bt-rr">${crit((e.party.find(p => p.id === Number(id)) || {}).kind || 'frog')}<span class="n">${nm(id)}</span><span class="x">${lv(id) ? T('route.ui.xp_level', {xp: e.xp[id], level: lv(id).to}) : T('route.ui.xp_gain', {xp: e.xp[id]})}</span></div>`);
  rows.push(`<div class="bt-rr loot">${ui(IC.ribbon)}<span class="n">${T('route.ui.ribbons')}</span><span class="x">+${e.ribbons}</span></div>`);
  const loot = {}; for (const id of e.loot) loot[id] = (loot[id] || 0) + 1;
  for (const id in loot) rows.push(`<div class="bt-rr loot">${C.itemIco(id)}<span class="n">${esc(C.itemName(id))}</span><span class="x">${T('route.ui.times', {n: loot[id]})}</span></div>`);
  const note = e.wipe ? T('route.ui.note_wipe') : e.flew ? T('route.ui.note_fly') : '';
  return `<h2 class="rt-ph ${cls}">${title}</h2>` + rows.join('') + (note ? `<div class="rt-d small">${note}</div>` : '') + btn('data-a="endok"', `<span>${T('route.ui.continue')}</span>`);
}

// ============ clicks ============
function onClick(ev) {
  const b = ev.target.closest('button'); if (!b || b.disabled || !U.on) return;
  const s = sv(), d = b.dataset;
  if (d.node) {
    const r = V.pick(s, d.node); if (!r) { C.A.ui('deny'); return; }
    C.A.ui('select'); C.save();
    if (r.kind === 'forage') U.notice = {title: T('route.ui.forage'), text: T('route.ui.forage_info'), html: '<div class="rt-loot">' + r.loot.map(l => `<span class="rt-lt">${C.itemIco(l.id)}${T('route.ui.item_times', {item: esc(C.itemName(l.id)), n: l.n})}</span>`).join('') + '</div>'};
    afterAction(); if (r.spec) openFight(); return;
  }
  const a = d.a; if (!a) return;
  C.A.ui('click');
  if (a === 'farm') { close(); return; }
  if (a === 'fly') { act(() => V.flyHome(s)); U.sub = null; afterAction(); return; }
  if (a === 'sub') { U.sub = d.v; render(); return; }
  if (a === 'sub0') { U.sub = null; render(); return; }
  if (a === 'heal') act(() => V.camp(s, 'heal'));
  else if (a === 'train') act(() => V.camp(s, 'train', +d.id));
  else if (a === 'movedone') act(() => V.camp(s, 'moves'));
  else if (a === 'leave') act(() => V.leave(s));
  else if (a === 'mpet') { U.sel = +d.id; render(); return; }
  else if (a === 'mv') {
    const pet = rv().party.find(p => p.id === U.sel); if (!pet) return;
    const next = pet.moves.includes(d.m) ? pet.moves.filter(m => m !== d.m) : [...pet.moves, d.m];
    if (!V.setMoves(s, pet.id, next)) C.A.ui('deny'); else C.save();
    render(); return;
  }
  else if (a === 'buy') { if (!act(() => V.buy(s, +d.i))) { /* refused */ } C.A.ui('buy'); }
  else if (a === 'ev') {
    const e = rv().pending, out = V.eventChoice(s, +d.i); C.save();
    if (out) U.notice = {title: e.name, text: out.text, html: out.boon ? `<div class="rt-d">${T('route.ui.got_boon', {name: esc(BOONS[out.boon].name), text: esc(BOONS[out.boon].text.toLowerCase())})}</div>` : ''};
  }
  else if (a === 'boon') act(() => V.pickBoon(s, +d.i));
  else if (a === 'boonskip') act(() => V.pickBoon(s, null));
  else if (a === 'ok') U.notice = null;
  else if (a === 'endok') { U.end = null; U.sub = null; close(); return; }
  if (a === 'heal' || a === 'train' || a === 'movedone' || a === 'leave') U.sub = null;
  afterAction();
}

// ============ the fight of the run ============
async function openFight() {
  if (opening) return; const s = sv(), run = s.battle.run; if (!run || !run.B) return;
  opening = true; rtShow(false); document.documentElement.classList.remove('rt-on');
  try {
    const m = await import('./battle-ui.js'), pp = window.__pp;
    const items = () => { const out = {}; for (const b of run.R.bag) { const o = out[b.id] || (out[b.id] = {...RUN_ITEMS[b.id], n: 0}); o.n++; } return out; };
    const c = await m.openBattle(C.view.renderer, {battle: run.B, route: run.R.route, run: {act: a => V.act(s, a), flee: () => V.flee(s), foeTurn: () => V.foeTurn(s), items, finish: () => V.finishBattle(s)},
      onClose() { if (pp) pp.bt = null; opening = false; if (U.on) { C.A.setScene('route'); rtShow(true); document.documentElement.classList.add('rt-on'); afterAction(); } C.save(); }});
    if (pp) pp.bt = c;
  } catch (e) { console.error('route battle:', e); opening = false; if (U.on) { rtShow(true); document.documentElement.classList.add('rt-on'); } }
}

// ============ Journal pages ============
function journal(s, openPage) {
  const bd = s.battle.badges, g = s.battle.guide, seen = Object.keys(CREATURES).filter(k => g[k] && g[k].seen).length, all = Object.keys(CREATURES).length;
  if (!bd.length && !s.battle.ribbons && !seen && !s.battle.run) return {key: 'jr0', html: ''};
  const key = ['jr', openPage, bd.join(), s.battle.ribbons, JSON.stringify(g)].join('~');
  let h = `<button class="hd" data-slot="page:badges"><span>${openPage === 'badges' ? '- ' : '+ '}${T('route.ui.badges_hd', {n: bd.length, max: BADGE_ORDER.length})}</span><span>${ui(IC.ribbon)}${s.battle.ribbons}</span></button>`;
  if (openPage === 'badges') {
    h += BADGE_ORDER.map(id => {
      const b = BADGES[id], got = bd.includes(id);
      return `<div class="vj${got ? '' : ' no'}">${badgeI(id)}<span><b>${esc(b.name.toUpperCase())}</b><em>${got ? T('route.ui.sentence', {text: esc(b.text)}) : T('route.ui.won_from', {route: esc(ROUTES[b.route].name)})}</em></span></div>`;
    }).join('') + `<div class="vj">${ui(IC.ribbon)}<span><b>${T('route.ui.ribbons_n', {n: s.battle.ribbons})}</b><em>${T('route.ui.ribbons_info')}</em></span></div>`;
  }
  h += `<button class="hd" data-slot="page:guide"><span>${openPage === 'guide' ? '- ' : '+ '}${T('route.ui.guide_hd', {n: seen, max: all})}</span></button>`;
  if (openPage === 'guide') {
    h += Object.entries(CREATURES).map(([id, c]) => {
      const e = g[id], got = e && e.seen;
      return `<div class="vj${got ? '' : ' no'}">${got ? crit(id, c.boss) : ui(IC.rival, false)}<span><b>${got ? esc(c.name.toUpperCase()) : T('route.ui.unknown')}</b>`
        + `<em>${got ? c.types.map(t => typeI(t)).join('') + T('route.ui.seen_beaten', {seen: e.seen, beaten: e.beaten}) : T('route.ui.not_seen')}</em></span></div>`;
    }).join('');
  }
  return {key, html: h};
}
