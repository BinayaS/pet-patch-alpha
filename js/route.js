// Sky Routes: the pure run logic (design: claude_BATTLE_DESIGN.md sections 6.10, 7, 8, 10). No DOM, no battle math.
// A run R is plain JSON with its own seeded RNG (R.rng), so it is saved after every action and resumes. Battles are only described:
// enter() returns a spec {foes:[{kind, level}], elite?, keeper?, rival?} that the UI hands to battle.js; endBattle() takes the result.
//
// Flow: choices(R) -> enter(R, id) -> (battle: endBattle | camp: camp / leave | shop: buy / leave | event: eventChoice | forage: done)
//       -> pickBoon (after an elite, if R.pendingBoons) -> choices(R) ... -> Keeper (win ends the run) -> endRun(R).
import {ROUTES, RUN, BADGES, BOONS, BOON_IDS, RUN_ITEMS, SHOP_POOL, SHOP_POOLS, FORAGE, FORAGE_FALLBACK, EVENTS, EVENT_POOL, heatCap} from './route-data.js';

const SUMKEYS = new Set(['healAfter', 'pepStart', 'pepGain', 'critAdd', 'shieldAdd', 'acornMul', 'statusResist']);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const BATTLE = k => k === 'wild' || k === 'elite';

// ---------- seeded random (mulberry32); a stream is a {s} object so a run keeps its place in R.rng ----------
function nextOf(st) {
  st.s = (st.s + 0x6D2B79F5) >>> 0;
  let t = st.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const streamOf = seed => ({s: (Math.floor(Number(seed) || 0) ^ 0x9E3779B9) >>> 0});
const rr = R => { const st = {s: R.rng}; const v = nextOf(st); R.rng = st.s; return v; };   // one roll from the run
const rint = (rand, lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
function wpick(rand, list, wOf) {   // weighted pick
  let tot = 0; for (const x of list) tot += wOf(x);
  if (tot <= 0) return list[Math.floor(rand() * list.length)];
  let r = rand() * tot;
  for (const x of list) { r -= wOf(x); if (r < 0) return x; }
  return list[list.length - 1];
}

// ---------- the map ----------
// map = {route, seed, heat, rows: [[node]], keeper: node}; node = {id: 'r,i', row, i, kind, next: [ids]}; the Keeper is id 'k'.
const nodeAt = (map, id) => id === 'k' ? map.keeper : map.rows[+id.split(',')[0]][+id.split(',')[1]];
export const getNode = nodeAt;

function links(rows, keeper, rand) {
  for (let r = 0; r < rows.length; r++) {
    if (r === rows.length - 1) { for (const n of rows[r]) n.next = ['k']; continue; }
    const a = rows[r], b = rows[r + 1], pos = (i, n) => (i + 0.5) / n, parents = b.map(() => 0);
    a.forEach((n, i) => {
      const near = b.map((m, j) => [Math.abs(pos(j, b.length) - pos(i, a.length)), j]).sort((x, y) => x[0] - y[0]);
      n.next = [b[near[0][1]].id]; parents[near[0][1]]++;
      if (near[1] && rand() < 0.5 && near[1][0] < 0.4) { n.next.push(b[near[1][1]].id); parents[near[1][1]]++; }
    });
    b.forEach((m, j) => {   // a node nobody links to gets its nearest parent
      if (parents[j]) return;
      let best = 0, bd = 9; a.forEach((n, i) => { const d = Math.abs(pos(j, b.length) - pos(i, a.length)); if (d < bd) { bd = d; best = i; } });
      a[best].next.push(m.id);
    });
  }
}
function parentsOf(rows) {
  const p = {}; for (const row of rows) for (const n of row) p[n.id] = [];
  rows.forEach(row => row.forEach(n => { for (const id of n.next) if (id !== 'k') p[id].push(n.id); }));
  return p;
}

// Counts along every path from row 1 to the Keeper: the fewest camps, the fewest shops, the longest run of battles.
function pathStats(map) {
  const par = parentsOf(map.rows), st = {};
  for (const row of map.rows) for (const n of row) {
    const ps = par[n.id].map(id => st[id]), camp = n.kind === 'camp' ? 1 : 0, shop = n.kind === 'shop' ? 1 : 0, b = BATTLE(n.kind) ? 1 : 0;
    st[n.id] = ps.length
      ? {camp: Math.min(...ps.map(x => x.camp)) + camp, shop: Math.min(...ps.map(x => x.shop)) + shop, run: b ? Math.max(...ps.map(x => x.run)) + 1 : 0, from: ps.length}
      : {camp, shop, run: b, from: 0};
  }
  const last = map.rows[map.rows.length - 1].map(n => st[n.id]);
  return {st, par, camp: Math.min(...last.map(x => x.camp)), shop: Math.min(...last.map(x => x.shop)), run: Math.max(...Object.values(st).map(x => x.run))};
}

// The map rules (section 7.2): 9 rows of 2-4 islets, links only to the next row, nothing unreachable or stuck, the Keeper reachable,
// every path has at least 1 camp and 1 shop, no path has more than 3 battles in a row, an elite never on rows 1-3, row 1 is wild only.
export function validMap(map) {
  try {
    if (!map || !Array.isArray(map.rows) || map.rows.length !== RUN.rows || !map.keeper || map.keeper.kind !== 'keeper') return false;
    const ids = new Set(['k']); for (const row of map.rows) for (const n of row) ids.add(n.id);
    for (let r = 0; r < map.rows.length; r++) {
      const row = map.rows[r];
      if (row.length < RUN.width[0] || row.length > RUN.width[1]) return false;
      for (const n of row) {
        if (n.row !== r || !n.next.length) return false;
        if (n.kind === 'elite' && r < RUN.eliteFromRow) return false;
        if (r === 0 && n.kind !== 'wild') return false;
        for (const id of n.next) {
          if (r === map.rows.length - 1 ? id !== 'k' : !map.rows[r + 1].some(m => m.id === id)) return false;   // only the next row
        }
      }
    }
    const par = parentsOf(map.rows);   // every islet can be reached from row 1
    for (let r = 1; r < map.rows.length; r++) for (const n of map.rows[r]) if (!par[n.id].length) return false;
    const ps = pathStats(map);
    return ps.camp >= 1 && ps.shop >= 1 && ps.run <= RUN.maxBattleRun;
  } catch (e) { return false; }
}

function tryGen(route, seed, heat) {
  const st = streamOf(seed), rand = () => nextOf(st), rows = [];
  for (let r = 0; r < RUN.rows; r++) {
    const n = rint(rand, RUN.width[0], RUN.width[1]);
    rows.push(Array.from({length: n}, (_, i) => ({id: r + ',' + i, row: r, i, kind: 'wild', next: []})));
  }
  const keeper = {id: 'k', row: RUN.rows, i: 0, kind: 'keeper', next: []};
  links(rows, keeper, rand);
  // kinds, row by row; a battle that would be the 4th in a row on some path is turned into another kind
  const par = parentsOf(rows), run = {};
  const kinds = Object.keys(RUN.share);
  for (let r = 0; r < rows.length; r++) for (const n of rows[r]) {
    const prev = Math.max(0, ...par[n.id].map(id => run[id]));
    let k;
    if (r === 0) k = 'wild';
    else if (r === rows.length - 1) k = 'camp';
    else {
      const ok = kinds.filter(x => !(x === 'elite' && r < RUN.eliteFromRow) && !(BATTLE(x) && prev >= RUN.maxBattleRun));
      k = wpick(rand, ok, x => RUN.share[x]);
    }
    n.kind = k; run[n.id] = BATTLE(k) ? prev + 1 : 0;
  }
  const map = {route, seed, heat, rows, keeper};
  // elites: at least 1 + Heat on the map
  const want = 1 + heat * RUN.heat.elites, all = rows.flat();
  let have = all.filter(n => n.kind === 'elite').length;
  const cand = all.filter(n => n.kind === 'wild' && n.row >= RUN.eliteFromRow);
  if (cand.length < want - have) cand.push(...all.filter(n => (n.kind === 'event' || n.kind === 'forage') && n.row >= RUN.eliteFromRow && n.row < rows.length - 1));
  while (have < want && cand.length) { cand.splice(Math.floor(rand() * cand.length), 1)[0].kind = 'elite'; have++; }
  // repair: every path needs a camp and a shop; turn a non-battle-chain node on a bare path into one
  for (const need of ['camp', 'shop']) for (let tries = 0; tries < 40; tries++) {
    const ps = pathStats(map);
    if (ps[need] >= 1) break;
    let n = [...map.rows[map.rows.length - 1]].find(x => ps.st[x.id][need] === 0);   // walk back along a bare path
    const path = [];
    while (n) { path.push(n); const p = ps.par[n.id].find(id => ps.st[id][need] === 0); n = p ? nodeAt(map, p) : null; }
    const pick = path.filter(x => x.row >= 1 && x.row < rows.length - 1 && ['wild', 'event', 'forage'].includes(x.kind));
    if (!pick.length) break;
    pick[Math.floor(rand() * pick.length)].kind = need;
  }
  return map;
}

export function genMap(route, seed, heat = 0) {
  let map = null;
  for (let a = 0; a < 60; a++) {
    map = tryGen(route, (Number(seed) || 0) + a * 7919, heat);
    if (validMap(map)) break;
  }
  return map;
}

// ---------- a run ----------
export function newRun({route, party, bag = [], meal = null, seed = 1, heat = 0, hpMax = {}}) {
  const h = clamp(Math.floor(heat) || 0, 0, heatCap(route));
  return {
    v: 1, route, heat: h, seed, rng: streamOf(seed + 1).s, map: genMap(route, seed, h),
    at: null, row: -1, pending: null, over: false, won: false, result: null, flew: false,
    party: party.map(id => ({id, hp: null, max: (hpMax && hpMax[id]) || null, hpf: 1, ko: false})),
    bag: bag.slice(0, RUN.bag).map(b => ({...b})), meal, acorns: 10, ribbons: 0, scrolls: 0,
    boons: [], pendingBoons: [], loot: {}, xp: {}, seenEv: [], usedRivals: [], stats: {battles: 0, elites: 0},
  };
}
const routeOf = R => ROUTES[R.route];
const poolSrc = R => routeOf(R).pool.length ? routeOf(R) : ROUTES.hollow;

// Boon effects added up: {typeMul:{}, dmgMul, defMul, hpMul, spdMul, itemMul, breakMul, healAfter, pepStart, pepGain, critAdd, shieldAdd, acornMul, statusResist, reviveOnce}
export function mods(R) {
  const m = {typeMul: {}, dmgMul: 1, defMul: 1, hpMul: 1, spdMul: 1, itemMul: 1, breakMul: 1, healAfter: 0, pepStart: 0, pepGain: 0, critAdd: 0, shieldAdd: 0, acornMul: 0, statusResist: 0, reviveOnce: 0};
  for (const id of R.boons) {
    const b = BOONS[id]; if (!b) continue;
    for (const k in b.mod) {
      if (k === 'typeMul') for (const t in b.mod.typeMul) m.typeMul[t] = (m.typeMul[t] || 1) * b.mod.typeMul[t];
      else if (k === 'reviveOnce') m.reviveOnce = Math.max(m.reviveOnce, b.mod[k]);
      else if (SUMKEYS.has(k)) m[k] += b.mod[k];
      else m[k] *= b.mod[k];
    }
  }
  return m;
}
export const hpFrac = (R, id) => { const e = R.party.find(p => p.id === id); return e ? (e.ko ? 0 : e.hpf) : 0; };

function setFrac(e, f) {   // keep hp (absolute, when the max is known) and hpf (fraction) in step
  e.hpf = clamp(f, 0, 1);
  if (e.max) e.hp = e.hpf >= 1 && e.hp === null ? null : Math.round(e.hpf * e.max);
}
function healAll(R, f, revive) {
  for (const e of R.party) {
    if (e.ko) { if (!revive) continue; e.ko = false; setFrac(e, f); }
    else setFrac(e, e.hpf + f);
  }
}
function hurtAll(R, f) { for (const e of R.party) if (!e.ko) setFrac(e, Math.max(0.05, e.hpf - f)); }

export function choices(R) {
  if (R.over || R.pending || R.pendingBoons.length) return [];
  if (R.at === null) return R.map.rows[0].map(n => n.id);
  return nodeAt(R.map, R.at).next.slice();
}
export const nodeKind = (R, id) => nodeAt(R.map, id).kind;

function wildSpec(R, row) {
  const rt = routeOf(R), src = poolSrc(R), rand = () => rr(R), third = Math.min(2, Math.floor(row / 3));
  const sz = src.sizes[third], n = +wpick(rand, Object.keys(sz), k => sz[k]);
  const foes = [];
  for (let i = 0; i < n; i++) {
    const p = wpick(rand, src.pool, x => x.w[third]);
    const level = clamp(rt.wild[0] + Math.floor((rt.wild[1] - rt.wild[0] + 1) * (row + rand()) / RUN.rows), rt.wild[0], rt.wild[1]) + RUN.heat.levels * R.heat;
    foes.push({kind: p.kind, level});
  }
  return {foes};
}
function eliteSpec(R, row) {
  const rt = routeOf(R), src = poolSrc(R), rand = () => rr(R);
  const fresh = src.rivals.filter(x => !R.usedRivals.includes(x.id));
  const rv = wpick(rand, fresh.length ? fresh : src.rivals, () => 1);
  R.usedRivals.push(rv.id);
  const level = (row >= 6 ? rt.elite[1] : rt.elite[0]) + RUN.heat.levels * R.heat;
  return {foes: rv.team.map(kind => ({kind, level})), elite: true, rival: {id: rv.id, name: rv.name, line: rv.line}};
}
function shopStock(R) {
  const rand = () => rr(R), left = (SHOP_POOLS[R.route] || SHOP_POOL).slice(), stock = [];
  while (stock.length < RUN.shopSize && left.length) {
    const p = wpick(rand, left, x => x[1]); left.splice(left.indexOf(p), 1);
    stock.push({kind: 'item', id: p[0], price: RUN_ITEMS[p[0]].price});
  }
  if (rand() < RUN.scrollChanceShop) stock.push({kind: 'scroll', id: 'scroll', price: RUN.scrollPrice});
  return stock;
}
function forageLoot(R) {
  const rand = () => rr(R), tab = FORAGE[R.route] && FORAGE[R.route].length ? FORAGE[R.route] : FORAGE[FORAGE_FALLBACK];
  const picks = rint(rand, RUN.foragePicks[0], RUN.foragePicks[1]), loot = [];
  for (let i = 0; i < picks; i++) {
    const t = wpick(rand, tab, x => x[1]), n = rint(rand, t[2][0], t[2][1]), got = loot.find(l => l.id === t[0]);
    if (got) got.n += n; else loot.push({id: t[0], n});
  }
  for (const l of loot) R.loot[l.id] = (R.loot[l.id] || 0) + l.n;
  return loot;
}

export function enter(R, id) {
  if (!choices(R).includes(id)) return null;
  const node = nodeAt(R.map, id), row = node.row;
  R.at = id; R.row = row;
  if (node.kind === 'wild') { const spec = wildSpec(R, row); R.pending = {kind: 'battle', node: id, spec}; return {kind: 'battle', spec}; }
  if (node.kind === 'elite') { const spec = eliteSpec(R, row); R.pending = {kind: 'battle', node: id, spec}; return {kind: 'elite', spec}; }
  if (node.kind === 'keeper') {
    const k = routeOf(R).keeper, spec = {foes: [{kind: k.kind, level: k.level + RUN.heat.levels * R.heat}], keeper: true};
    R.pending = {kind: 'battle', node: id, spec}; return {kind: 'keeper', spec};
  }
  if (node.kind === 'camp') { R.pending = {kind: 'camp'}; return {kind: 'camp'}; }
  if (node.kind === 'shop') { const stock = shopStock(R); R.pending = {kind: 'shop', stock}; return {kind: 'shop', stock}; }
  if (node.kind === 'forage') { return {kind: 'forage', loot: forageLoot(R)}; }
  // event: one not seen yet on this run
  const rand = () => rr(R), ids = EVENT_POOL[R.route] || EVENT_POOL.hollow, fresh = ids.filter(e => !R.seenEv.includes(e)), evId = wpick(rand, fresh.length ? fresh : ids, () => 1);
  R.seenEv.push(evId);
  const E = EVENTS[evId], ev = {id: evId, name: E.name, text: E.text, choices: E.ch.map(c => ({t: c.t, cost: c.cost || 0}))};
  R.pending = {kind: 'event', id: evId};
  return {kind: 'event', ev};
}

const rangeOf = (rand, r) => rint(rand, r[0], r[1]);
export function endBattle(R, {won, party = [], xp = {}} = {}) {
  if (!R.pending || R.pending.kind !== 'battle') return null;
  const node = nodeAt(R.map, R.pending.node), spec = R.pending.spec;
  R.pending = null;
  for (const p of party) {   // the party as the fight left it
    const e = R.party.find(x => x.id === p.id); if (!e) continue;
    if (p.max) e.max = p.max;
    e.ko = !!p.ko; e.hp = e.ko ? 0 : (p.hp === undefined ? e.hp : p.hp);
    e.hpf = e.ko ? 0 : (e.max && e.hp !== null ? clamp(e.hp / e.max, 0, 1) : e.hpf);
  }
  if (!won) { R.over = true; R.result = 'wipe'; return {won: false}; }
  for (const id in xp) R.xp[id] = (R.xp[id] || 0) + Math.max(0, Math.floor(xp[id]) || 0);
  const m = mods(R), rand = () => rr(R), kind = node.kind === 'keeper' ? 'keeper' : node.kind, res = {won: true, acorns: 0, ribbons: 0, scroll: false, boons: []};
  res.acorns = Math.round(rangeOf(rand, RUN.acorns[kind]) * (1 + RUN.heat.acorns * R.heat + m.acornMul));
  R.acorns += res.acorns; R.stats.battles++;
  if (kind === 'elite') {
    R.stats.elites++; res.ribbons = RUN.ribbons.elite;
    if (rand() < RUN.scrollChance) { R.scrolls++; res.scroll = true; }
    const left = BOON_IDS.filter(b => !R.boons.includes(b));
    while (res.boons.length < RUN.boonOffers && left.length) res.boons.push(left.splice(Math.floor(rand() * left.length), 1)[0]);
    R.pendingBoons = res.boons.slice();
  }
  if (kind === 'keeper') { res.ribbons = RUN.ribbons.keeper + RUN.ribbons.keeperHeat * R.heat; R.won = true; R.over = true; R.result = 'won'; }
  R.ribbons += res.ribbons;
  if (m.healAfter) healAll(R, m.healAfter, false);
  return res;
}

export function pickBoon(R, idx) {
  if (!R.pendingBoons.length) return null;
  const id = idx === null || idx === undefined || idx < 0 ? null : R.pendingBoons[idx];   // a null/negative idx skips
  if (idx !== null && idx !== undefined && idx >= 0 && !id) return null;
  if (id) R.boons.push(id);
  R.pendingBoons = [];
  return id;
}

export function camp(R, choice, petId) {
  if (!R.pending || R.pending.kind !== 'camp') return null;
  if (choice === 'heal') healAll(R, RUN.camp.heal, true);
  else if (choice === 'train') { const e = R.party.find(p => p.id === petId); if (!e) return null; R.xp[petId] = (R.xp[petId] || 0) + RUN.camp.train; }
  else if (choice !== 'moves') return null;   // 'moves': the UI swaps moves, nothing to do here
  R.pending = null;
  return {choice};
}
export function flyHome(R) {
  if (R.over || R.at === null || nodeAt(R.map, R.at).kind !== 'camp' || (R.pending && R.pending.kind !== 'camp')) return false;
  R.pending = null; R.over = true; R.flew = true; R.result = 'flew';
  return true;
}
export function leave(R) {   // walk away from a camp or a shop
  if (!R.pending || (R.pending.kind !== 'camp' && R.pending.kind !== 'shop')) return false;
  R.pending = null; return true;
}

export function buy(R, idx) {
  if (!R.pending || R.pending.kind !== 'shop') return false;
  const s = R.pending.stock[idx];
  if (!s || s.sold || R.acorns < s.price) return false;
  if (s.kind === 'item') { if (R.bag.length >= RUN.bag) return false; R.bag.push({...RUN_ITEMS[s.id]}); }
  else R.scrolls++;
  R.acorns -= s.price; s.sold = true;
  return true;
}

function applyFx(R, fx, out) {
  const rand = () => rr(R);
  if (fx.heal) healAll(R, fx.heal, false);
  if (fx.hurt) hurtAll(R, fx.hurt);
  if (fx.acorns) R.acorns += fx.acorns;
  if (fx.item && R.bag.length < RUN.bag && RUN_ITEMS[fx.item]) R.bag.push({...RUN_ITEMS[fx.item]});
  if (fx.boon) { const left = BOON_IDS.filter(b => !R.boons.includes(b)); if (left.length) { const b = left[Math.floor(rand() * left.length)]; R.boons.push(b); out.boon = b; } }
  if (fx.xp) for (const e of R.party) R.xp[e.id] = (R.xp[e.id] || 0) + fx.xp;
  if (fx.ribbons) R.ribbons += fx.ribbons;
  if (fx.loot) R.loot[fx.loot[0]] = (R.loot[fx.loot[0]] || 0) + fx.loot[1];
}
export function eventChoice(R, idx) {
  if (!R.pending || R.pending.kind !== 'event') return null;
  const c = EVENTS[R.pending.id].ch[idx];
  if (!c || (c.cost && R.acorns < c.cost)) return null;
  if (c.cost) R.acorns -= c.cost;
  const o = wpick(() => rr(R), c.out, x => x.w), out = {text: o.text};
  for (const fx of o.fx) applyFx(R, fx, out);
  R.pending = null;
  return out;
}

// What the run gives the farm. A wipe keeps half of the loot and the Ribbons (section 6.10) and leaves the party Sore; flying home keeps all.
// owned = {badgeId: true} of the badges the player has, so firstBadge is only set the first time.
export function endRun(R, owned = {}) {
  const wipe = R.result === 'wipe' || !R.over, half = n => Math.ceil(n * RUN.wipeKeep);
  let loot = []; for (const id of Object.keys(R.loot).sort()) for (let i = 0; i < R.loot[id]; i++) loot.push(id);
  if (wipe) loot = loot.filter((_, i) => i % 2 === 0);
  const badge = routeOf(R).badge;
  return {route: R.route, heat: R.heat, won: R.won, flew: R.flew, wipe, firstBadge: R.won && !owned[badge] ? badge : null,
    ribbons: wipe ? half(R.ribbons) : R.ribbons, acornsLost: R.acorns, loot, xp: {...R.xp}, sore: wipe ? R.party.map(p => p.id) : []};
}
export {ROUTES, BADGES, BOONS, RUN_ITEMS};
