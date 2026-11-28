// Seed Reels: the deck-building slot cabinet (see arcade.js for the cabinet interface and claude_ARCADE_DESIGN.md, "Cabinet 2").
// You own a seed bag of symbols (start: 8 Sprouts + 4 Seeds). A spin draws 9 different symbols from the bag into a 3x3 grid; every symbol
// scores alone and with its orthogonal neighbours (Sun next to Sprout, Bee next to Flower, Rain in a column...). A floor gives 5 spins and one
// HOLD (keeps one column for the next spin). Draft offers add symbols (kind 'piece') or charms; a shop can remove symbols from the bag.
// The spin is rolled at once (all rolls use the `rand` passed in); the reels then animate in step()/draw() and the score is added when
// they settle. The floor state `g` is plain JSON.
export const id = 'cab_reels', name = 'Seed Reels', ready = true;
export const targets = [20, 28, 40, 56, 78, 105, 155, 440];   // tuned with tests/bots-reels.mjs
export const packs = ['Sunshine', 'Garden', 'Harvest'];
export const bosses = [
  {id: 'lock', name: 'Locked centre', text: 'The centre cell never scores.'},
  {id: 'crows', name: 'Crow flock', text: 'Two crows join your seed bag.'},
  {id: 'drought', name: 'Drought', text: 'Rain does nothing.'},
];
const P = (id, name, text, rar, pack) => ({id, name, text, rar, pack, kind: 'piece', stack: true});
const H = (id, name, text, rar, pack, stack = false) => ({id, name, text, rar, pack, kind: 'charm', stack});
export const items = [
  P('sprout', 'Sprout', 'Worth 1 point.', 'common', 0),
  P('seed', 'Seed', 'Worth 0. Worth 3 next to a Sun.', 'common', 0),
  P('sun', 'Sun', 'Worth 1. Sprouts next to it get +2.', 'common', 0),
  P('rain', 'Rain', 'Worth 0. Sprouts in its column score x2.', 'common', 0),
  P('flower', 'Flower', 'Worth 2 points.', 'common', 0),
  P('crow', 'Crow', 'Worth 2. Eats a Seed next to it for +4. No Seed: eats a Sprout.', 'common', 0),
  P('bee', 'Bee', 'Worth 1. +3 for each Flower next to it.', 'rare', 0),
  P('pumpkin', 'Pumpkin', 'Worth 6, but 0 while a Crow is on the grid.', 'rare', 0),
  H('can', 'Watering can', 'Every Sprout is worth +1.', 'common', 0, true),
  H('lens', 'Lens', 'The centre cell scores x2.', 'rare', 0),
  P('sunflower', 'Sunflower', 'Worth 2. +1 for each Sun on the grid.', 'common', 1),
  H('greenhouse', 'Greenhouse', 'Rain also doubles the Sprouts in its row.', 'rare', 1),
  H('daybreak', 'Daybreak', 'The first spin of every floor scores x2.', 'legendary', 1),
  H('honey', 'Honey', 'Bees get +2 more for each Flower.', 'common', 2, true),
  H('scarecrow', 'Scarecrow', 'Crows are scared off: they score 0 and harm nothing.', 'rare', 2),
  P('clover', 'Clover', 'Worth 1. Every symbol next to it gets +1.', 'rare', 2),
  P('coin', 'Coin', 'Worth 2. Each Gem on the grid gets +3.', 'common', 3),
  H('lines', 'Lucky lines', 'Three alike in a row, column or diagonal: +8.', 'rare', 3),
  P('gem', 'Gem', 'Worth 4. +3 for each Coin on the grid.', 'legendary', 3),
];
export const kits = ['can', 'lens', 'rain'];

const SYM = {sprout: 1, seed: 0, sun: 1, rain: 0, flower: 2, crow: 2, bee: 1, pumpkin: 6, clover: 1, sunflower: 2, coin: 2, gem: 4};
const BASE = {sprout: 8, seed: 4}, MIN_BAG = 10, SPINS = 5, LINE_BONUS = 8;
// seconds: the reels stop left to right 180 ms apart (the last one BIGWAIT later when the spin sets up a big combo), then the cells score one by one
// (~150 ms apart, down to ~55 ms), the score lands, and the last spin shows its points for SHOW before the floor ends
const STOP = [0.42, 0.6, 0.78], LAND = 0.22, SPIN_D = 10, SPIN_V = 560, BIGWAIT = 0.3, SHOW = 0.35;
// a reel slows down before it stops (the anticipation beat): full speed SPIN_V until DECEL seconds before the stop, then the speed eases down to SLOW,
// which is the speed the landing (outBack over LAND, SPIN_D px) starts with, so the motion is smooth all the way
const DECEL = 0.28, SLOW = 220;
const spinDist = r => (r >= DECEL ? SLOW * DECEL + (SPIN_V - SLOW) * DECEL / 2 + SPIN_V * (r - DECEL) : SLOW * r + (SPIN_V - SLOW) * r * r / (2 * DECEL));   // px still to scroll, r seconds before the stop
const spinSpeed = r => (r >= DECEL ? SPIN_V : SLOW + (SPIN_V - SLOW) * r / DECEL);
const GX = 5, GY = 14, CW = 30, SY = 3;   // 3 x 3 cells of 30 px; a 16 px symbol sits SY px above the cell middle, so its points show below it

const count = (list, id) => list.filter(x => x === id).length;
const NBS = Array.from({length: 9}, (_, i) => { const r = i / 3 | 0, c = i % 3, o = []; if (r > 0) o.push(i - 3); if (r < 2) o.push(i + 3); if (c > 0) o.push(i - 1); if (c < 2) o.push(i + 1); return o; });
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

function mods(c) {
  const n = id => count(c.items, id), b = c.bosses || [];
  return {can: n('can'), lens: n('lens') > 0, green: n('greenhouse') > 0, day: n('daybreak') > 0, honey: n('honey'), scare: n('scarecrow') > 0, lines: n('lines') > 0,
    lock: b.includes('lock'), dry: b.includes('drought')};
}
// the seed bag of a run: the plain start, minus what the shop removed, plus the symbols taken (plus 2 crows on the crow boss floor)
export function bagOf(c, withBoss = true) {
  const rem = {}; for (const id of c.removed) rem[id] = (rem[id] || 0) + 1;
  const bag = []; for (const id in BASE) for (let k = 0; k < BASE[id] - (rem[id] || 0); k++) bag.push(id);
  for (const it of c.items) if (SYM[it] !== undefined) bag.push(it);
  if (withBoss && (c.bosses || []).includes('crows')) bag.push('crow', 'crow');
  return bag;
}
export function removable(c) { const bag = bagOf(c, false); return bag.length <= MIN_BAG ? [] : [...new Set(bag)]; }

// scores a grid (9 ids, '' = empty): {pts[9] (each cell), total, lines (cells of each lucky line), links ([from, to]: who helped whom)}
export function evalGrid(grid, m, spinNo = 2) {
  const val = grid.map(id => SYM[id] || 0), bonus = Array(9).fill(0), mul = Array(9).fill(1), eaten = Array(9).fill(false), links = [];
  const suns = count(grid, 'sun'), coins = count(grid, 'coin'), crowLive = !m.scare && grid.includes('crow');
  grid.forEach((id, i) => {
    if (id === 'sprout') { val[i] += m.can; for (const j of NBS[i]) if (grid[j] === 'sun') { val[i] += 2; links.push([j, i]); } }
    else if (id === 'seed') { for (const j of NBS[i]) if (grid[j] === 'sun') { val[i] = 3; links.push([j, i]); break; } }
    else if (id === 'bee') { for (const j of NBS[i]) if (grid[j] === 'flower') { val[i] += 3 + 2 * m.honey; links.push([j, i]); } }
    else if (id === 'sunflower') { grid.forEach((x, j) => { if (x === 'sun') { val[i]++; links.push([j, i]); } }); }
    else if (id === 'gem') { grid.forEach((x, j) => { if (x === 'coin') { val[i] += 3; links.push([j, i]); } }); }
    else if (id === 'pumpkin') val[i] = crowLive ? 0 : SYM.pumpkin;
    else if (id === 'clover') for (const j of NBS[i]) if (grid[j]) { bonus[j]++; links.push([i, j]); }
    else if (id === 'crow' && m.scare) val[i] = 0;
  });
  if (!m.scare) grid.forEach((id, i) => {   // crows eat: a Seed first (+4 for the crow), else a Sprout (no points for anyone)
    if (id !== 'crow') return;
    const seed = NBS[i].find(j => grid[j] === 'seed' && !eaten[j]), sprout = seed === undefined ? NBS[i].find(j => grid[j] === 'sprout' && !eaten[j]) : undefined;
    if (seed !== undefined) { eaten[seed] = true; val[i] += 4; links.push([i, seed]); } else if (sprout !== undefined) { eaten[sprout] = true; links.push([i, sprout]); }
  });
  if (!m.dry) grid.forEach((id, i) => {   // rain: the Sprouts in its column (and row, with the Greenhouse) score x2
    if (id !== 'rain') return;
    grid.forEach((x, j) => { if (x === 'sprout' && !eaten[j] && (j % 3 === i % 3 || (m.green && (j / 3 | 0) === (i / 3 | 0)))) { mul[j] *= 2; links.push([i, j]); } });
  });
  if (m.lens) mul[4] *= 2;
  const day = m.day && spinNo === 1 ? 2 : 1;
  const pts = grid.map((id, i) => !id || eaten[i] || (m.lock && i === 4) ? 0 : (val[i] + bonus[i]) * mul[i] * day);
  const lines = m.lines ? LINES.filter(l => grid[l[0]] && grid[l[0]] === grid[l[1]] && grid[l[1]] === grid[l[2]]) : [];
  return {pts, total: pts.reduce((a, b) => a + b, 0) + lines.length * LINE_BONUS * day, lines, links};
}

export function newFloor(c, rand) {
  const m = mods(c);
  return {m, bag: bagOf(c), grid: Array(9).fill(''), idx: Array(9).fill(-1), res: null, sch: null, ts: 1, n: SPINS, left: SPINS, spinNo: 0, hold: -1, held: -1, holdLeft: 1,
    spinT: -1, applied: true, t: 0, score: 0, over: false};
}
export const score = g => g.score;
export const done = g => g.over;

// draws the grid: every cell gets a different bag symbol; the kept column (`keep` 0-2) stays. Sets g.grid, g.idx and returns the scored result.
export function rollSpin(g, rand, keep, spinNo) {
  const kept = new Set(); if (keep >= 0) for (let r = 0; r < 3; r++) kept.add(g.idx[keep + 3 * r]);
  const pool = []; for (let i = 0; i < g.bag.length; i++) if (!kept.has(i)) pool.push(i);
  for (let i = 0; i < 9; i++) {
    if (keep >= 0 && i % 3 === keep) continue;
    const k = Math.floor(rand() * pool.length), at = Math.min(k, pool.length - 1); g.idx[i] = pool[at]; pool[at] = pool[pool.length - 1]; pool.pop();
  }
  g.grid = g.idx.map(i => g.bag[i]);
  return evalGrid(g.grid, g.m, spinNo);
}
const settled = g => g.spinT < 0 || g.applied;
const canHold = g => !g.over && g.left > 0 && g.spinNo > 0 && g.holdLeft > 0 && settled(g);

export function act(g, c, what, arg, rand) {
  if (g.over) return false;
  if (what === 'spin') {
    if (g.left <= 0 || !settled(g)) return false;
    const keep = g.hold >= 0 && g.holdLeft > 0 && g.spinNo > 0 ? g.hold : -1;
    if (keep >= 0) g.holdLeft--;
    g.held = keep; g.hold = -1; g.left--; g.spinNo++; g.res = rollSpin(g, rand, keep, g.spinNo); g.spinT = 0; g.applied = false; g.sch = schedule(g, c);
    return true;
  }
  if (what === 'hold') { if (!canHold(g)) return false; g.hold = g.hold >= 2 ? -1 : g.hold + 1; return true; }
  if (what === 'point') {   // a press on a column of the grid picks it for the hold (arg: x from the screen centre)
    const col = Math.floor((arg + 80 - GX) / CW); if (!canHold(g) || col < 0 || col > 2 || g.hold === col) return false;
    g.hold = col; return true;
  }
  return false;
}
// the buttons under the screen
const COLN = ['LEFT', 'MID', 'RIGHT'];
export const pad = g => [
  {id: 'hold', label: g.hold >= 0 ? 'HOLD ' + COLN[g.hold] : 'HOLD', keys: ['h'], disabled: !canHold(g)},
  {id: 'spin', label: 'SPIN', kind: 'big', primary: true, disabled: g.over || g.left <= 0 || !settled(g)},
];
// the timeline of one spin, made with the result: when each reel stops and when each scoring cell lights up (g.spinT seconds)
function schedule(g, c) {
  const res = g.res, held = g.held, stops = [0, 1, 2].map(i => (i === held ? 0 : STOP[i])), last = [2, 1, 0].find(i => i !== held);
  const big = res.total >= Math.max(8, 1.6 * (c.target || 0) / SPINS);
  if (big) stops[last] += BIGWAIT;   // anticipation: the last reel spins on a moment longer
  const day = g.m.day && g.spinNo === 1 ? 2 : 1, items = [], steps = [];
  for (let i = 0; i < 9; i++) if (res.pts[i] > 0) items.push({i, pts: res.pts[i]});
  for (const l of res.lines) items.push({line: l, pts: LINE_BONUS * day});
  let at = Math.max(...stops) + 0.2, run = 0;
  items.forEach((it, k) => { run += it.pts; steps.push({...it, at: +at.toFixed(3), run}); at += Math.max(0.055, 0.15 - 0.016 * k); });
  const settle = +(steps.length ? at + 0.05 : Math.max(...stops) + 0.3).toFixed(3);
  return {stops, big, steps, settle, end: +(settle + SHOW).toFixed(3)};
}
export const busy = g => g.spinT >= 0 && !g.applied;
export function step(g, c, dt, rand) {
  if (g.over) return;
  g.t += dt;
  if (g.spinT < 0) return;
  g.spinT += dt * (g.ts === undefined ? 1 : g.ts);
  const sch = g.sch || (g.sch = schedule(g, c));
  if (!g.applied && g.spinT >= sch.settle) { g.score += g.res.total; g.applied = true; }
  if (g.applied && g.left <= 0 && g.spinT >= sch.end) g.over = true;
}

// ---------- the view (160 x 120) ----------
// native 16 x 16 symbols (1 art pixel = 1 art pixel; no 8 x 8 icon at 2x). e = filled ellipse, blob = merged shapes with one dark outline.
const e = (K, c, col, cx, cy, rx, ry) => { for (let j = -ry; j <= ry; j++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry * ry + 0.5)))); K.R(c, col, cx - w, cy + j, w * 2 + 1, 1); } };
const blob = (K, c, fill, dark, shapes) => { for (const [cx, cy, rx, ry] of shapes) e(K, c, dark, cx, cy, rx + 1, ry + 1); for (const [cx, cy, rx, ry] of shapes) e(K, c, fill, cx, cy, rx, ry); };
const GR = '#6fae4a', GD = '#4f9a2c', GO = '#2f5a22', SOIL = '#8a5a35', SOILO = '#3d2417';
const PAINT = {
  sprout(K, c) {
    blob(K, c, SOIL, SOILO, [[8, 13, 6, 2]]); K.R(c, '#6b4129', 4, 13, 2, 1); K.R(c, '#6b4129', 9, 14, 3, 1); K.R(c, '#a6784a', 6, 12, 2, 1);
    K.R(c, GO, 6, 6, 4, 7); K.R(c, GD, 7, 6, 2, 7); K.R(c, GR, 7, 6, 1, 7);
    blob(K, c, GR, GO, [[4, 5, 3, 2]]); blob(K, c, GR, GO, [[11, 3, 3, 2]]);
    K.R(c, GD, 3, 6, 4, 1); K.R(c, GD, 9, 4, 4, 1); K.R(c, '#a5d67f', 2, 4, 2, 1); K.R(c, '#a5d67f', 10, 2, 2, 1);
  },
  seed(K, c) {
    blob(K, c, SOIL, SOILO, [[8, 13, 6, 2]]); K.R(c, '#6b4129', 4, 13, 2, 1); K.R(c, '#6b4129', 10, 14, 2, 1); K.R(c, '#a6784a', 5, 12, 2, 1);
    blob(K, c, '#e3c06a', '#6b4a1c', [[8, 7, 3, 5]]); K.R(c, '#b8903c', 9, 4, 2, 7); K.R(c, '#a67c37', 10, 6, 1, 4); K.R(c, '#fff3b0', 6, 4, 1, 3); K.R(c, '#a67c37', 8, 3, 1, 9);
  },
  sun(K, c) {
    const ray = '#e8872b';
    K.R(c, ray, 7, 0, 2, 3); K.R(c, ray, 7, 13, 2, 3); K.R(c, ray, 0, 7, 3, 2); K.R(c, ray, 13, 7, 3, 2);
    K.R(c, ray, 2, 2, 2, 2); K.R(c, ray, 12, 2, 2, 2); K.R(c, ray, 2, 12, 2, 2); K.R(c, ray, 12, 12, 2, 2); K.R(c, '#ffd166', 7, 0, 1, 2); K.R(c, '#ffd166', 0, 7, 2, 1);
    blob(K, c, '#ffd166', '#b8700f', [[8, 8, 4, 4]]); e(K, c, '#e8a93a', 9, 9, 3, 3); K.R(c, '#fff3b0', 5, 5, 3, 1); K.R(c, '#fff3b0', 5, 6, 1, 1);
    K.R(c, '#7a4a10', 6, 8, 1, 2); K.R(c, '#7a4a10', 10, 8, 1, 2); K.R(c, '#e8872b', 7, 11, 3, 1);
  },
  rain(K, c) {
    blob(K, c, '#d8e6f5', '#5f7899', [[5, 5, 3, 2], [10, 4, 4, 3], [8, 6, 5, 2]]);
    K.R(c, '#9fb8d8', 3, 8, 10, 1); K.R(c, '#fff', 8, 2, 2, 1); K.R(c, '#fff', 4, 4, 1, 1);
    for (const [x, y] of [[3, 11], [7, 12], [11, 11], [5, 14], [9, 15]]) { K.R(c, '#5aa9e6', x, y, 1, 2); K.R(c, '#bfe2ff', x, y, 1, 1); }
  },
  flower(K, c) {
    K.R(c, GO, 6, 11, 4, 5); K.R(c, GD, 7, 11, 2, 5); K.R(c, GR, 7, 11, 1, 5); blob(K, c, GR, GO, [[11, 13, 2, 1]]); blob(K, c, GR, GO, [[4, 14, 2, 1]]);
    blob(K, c, '#ff8fb8', '#9c2f5c', [[8, 2, 2, 2], [12, 5, 2, 2], [10, 9, 2, 2], [5, 9, 2, 2], [4, 5, 2, 2]]);
    K.R(c, '#ffc4dc', 7, 1, 2, 1); K.R(c, '#ffc4dc', 11, 4, 2, 1); K.R(c, '#ffc4dc', 3, 4, 2, 1); K.R(c, '#d95c8a', 9, 10, 2, 1); K.R(c, '#d95c8a', 4, 10, 2, 1);
    blob(K, c, '#ffd166', '#b8700f', [[8, 6, 2, 2]]); K.R(c, '#e8a93a', 9, 7, 2, 2); K.R(c, '#fff3b0', 7, 5, 1, 1);
  },
  bee(K, c) {
    blob(K, c, '#e8f4ff', '#5f7899', [[6, 4, 2, 2]]); blob(K, c, '#e8f4ff', '#5f7899', [[10, 3, 2, 2]]);
    blob(K, c, '#ffd166', '#2b2438', [[8, 9, 5, 4]]);
    K.R(c, '#2b2438', 6, 6, 2, 7); K.R(c, '#2b2438', 10, 7, 2, 5); K.R(c, '#fff3b0', 4, 7, 1, 1); K.R(c, '#e8a93a', 8, 11, 2, 2);
    K.R(c, '#2b2438', 3, 8, 2, 2); K.R(c, '#fff', 3, 8, 1, 1); K.R(c, '#2b2438', 8, 14, 1, 2); K.R(c, '#2b2438', 3, 5, 1, 2); K.R(c, '#2b2438', 2, 4, 1, 1);
  },
  crow(K, c) {
    K.R(c, '#14101f', 0, 9, 4, 3); K.R(c, '#14101f', 1, 8, 2, 1); K.R(c, '#e8872b', 6, 14, 1, 2); K.R(c, '#e8872b', 9, 14, 1, 2);
    blob(K, c, '#3a3150', '#14101f', [[7, 9, 5, 4], [10, 5, 3, 3]]);
    K.R(c, '#4f4568', 4, 8, 6, 2); K.R(c, '#6b6090', 5, 7, 4, 1); K.R(c, '#14101f', 4, 10, 5, 1); K.R(c, '#6b6090', 9, 3, 2, 1);
    K.R(c, '#f2a14a', 14, 4, 2, 1); K.R(c, '#c46a1c', 14, 5, 2, 1); K.R(c, '#fff', 11, 4, 2, 2); K.R(c, '#14101f', 12, 5, 1, 1);
  },
  clover(K, c) {
    K.R(c, GO, 7, 11, 3, 4); K.R(c, GD, 8, 11, 1, 4); K.R(c, GD, 9, 14, 2, 1);
    blob(K, c, GR, GO, [[5, 5, 3, 3], [10, 5, 3, 3], [5, 10, 3, 3], [10, 10, 3, 3]]);
    for (const [x, y] of [[6, 6], [5, 5], [9, 6], [10, 5], [6, 9], [5, 10], [9, 9], [10, 10]]) K.R(c, GO, x, y, 1, 1);
    K.R(c, GD, 7, 7, 2, 2); for (const [x, y] of [[3, 3], [9, 3], [3, 8], [11, 8]]) K.R(c, '#a5d67f', x, y, 2, 1);
  },
  sunflower(K, c) {
    K.R(c, GO, 6, 11, 4, 5); K.R(c, GD, 7, 11, 2, 5); K.R(c, GR, 7, 11, 1, 5); blob(K, c, GR, GO, [[11, 13, 2, 1]]); blob(K, c, GR, GO, [[4, 14, 2, 1]]);
    const pet = []; for (let a = 0; a < 8; a++) pet.push([Math.round(8 + 4.6 * Math.cos(a * Math.PI / 4)), Math.round(6 + 4.6 * Math.sin(a * Math.PI / 4)), 1, 1]);
    blob(K, c, '#ffd166', '#b8700f', pet); blob(K, c, '#7a5030', '#2b1810', [[8, 6, 3, 3]]);
    for (const [x, y, col] of [[7, 4, '#a6784a'], [9, 5, '#a6784a'], [6, 6, '#2b1810'], [8, 7, '#a6784a'], [10, 7, '#2b1810'], [7, 8, '#2b1810'], [8, 5, '#2b1810']]) K.R(c, col, x, y, 1, 1);
    K.R(c, '#fff3b0', 7, 1, 1, 1); K.R(c, '#e8a93a', 11, 8, 1, 1);
  },
};
function paintSym(K, c, id) {   // paints a native 16 x 16 sprite; pumpkin, coin and gem come from the shared symbols
  const p = PAINT[id];
  if (p) p(K, c); else K.symbol(c, id === 'pumpkin' ? 4 : id === 'coin' ? 5 : 6, 8, 8);
}
const symbol = (K, g2, id, cx, cy, sx = 1, sy = 1, o) => K.sprite(g2, 'rl' + id, 16, 16, c => paintSym(K, c, id), cx, cy, sx, sy, o);
const cellXY = i => [GX + (i % 3) * CW, GY + (i / 3 | 0) * CW];
const cellC = i => { const [x, y] = cellXY(i); return [x + CW / 2, y + CW / 2 - SY]; };
const hash = (a, b, c) => { let h = (a * 374761393 + b * 668265263 + c * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const stepAt = (sch, sp) => { let k = -1; for (let i = 0; i < sch.steps.length && sch.steps[i].at <= sp; i++) k = i; return k; };

// presentation: what happened since the last frame (reels stopping, cells scoring) -> sounds, pops, sparks, shake
export function juice(g, c, info, K) {
  const {fx, v, dt} = info, sp = g.spinT, sch = g.sch;
  if (v.spin === undefined) { v.spin = g.spinNo; v.si = sch ? sch.steps.length : 0; v.stop = [true, true, true]; v.hint = 0; v.done = true; }
  fx.count('score', g.applied || !sch ? g.score : g.score + (v.si > 0 ? sch.steps[Math.min(v.si, sch.steps.length) - 1].run : 0)); K.hudTick(info, K, c.target);
  if (g.spinNo !== v.spin) { v.spin = g.spinNo; v.si = 0; v.stop = [false, false, false]; v.hint = 0; v.done = false; fx.count('run', 0, true); v.whir2 = false; K.snd('click', 0.7, 0.7); K.snd('pp_arc_whir', 1, 1); fx.shake(0.12); }
  if (!sch || sp < 0) return;
  for (let col = 0; col < 3; col++) if (!v.stop[col] && sp >= sch.stops[col] + 0.1) { v.stop[col] = true; if (col !== g.held) { K.snd('pp_arc_clunk', 1, 0.9 + 0.08 * col); fx.shake(0.3); } }
  const last = Math.max(...sch.stops);
  if (!v.whir2 && sp > 0.3 && sp < last - 0.15) { v.whir2 = true; K.snd('pp_arc_whir', 1, 0.9); }   // the whir is 0.3 s: a second one covers the longer spins
  if (sch.big && sp > sch.stops[0] && sp < last && sp - v.hint > 0.09) { v.hint = sp; K.snd('pp_arc_tick', 1, 1.6 + 0.8 * (sp - sch.stops[0]) / BIGWAIT); }   // anticipation ticks
  while (v.si < sch.steps.length && sch.steps[v.si].at <= sp) {
    const s = sch.steps[v.si], i = v.si; v.si++;
    const [cx, cy] = cellC(s.line ? s.line[1] : s.i);   // the points show as a label under the symbol (drawn in draw), never as a pop on it
    fx.count('run', s.run); K.snd('pp_arc_ding', 0.5, 1 + 0.07 * i);
    fx.burst(cx, cy, 3, ['#ffffff', '#ffd166', '#e8872b'], {speed: 24, life: 0.3});
  }
  if (g.applied && !v.done) { v.done = true; if (g.res.total >= Math.max(8, 1.6 * (c.target || 0) / SPINS)) { fx.confetti(60, 60, 24); fx.hitstop(0.06); fx.shake(0.6); K.snd('pp_arc_goal', 1, 1); } }
}
export function draw(g2, g, c, info, K) {
  const {R, T, TC, TR, C, E, line} = K, sp = g.spinT, sch = g.sch, fx = info.fx, now = fx.t;
  K.hud(g2, info, K, Math.floor(fx.val('score', g.score)), c.target);
  for (let i = 0; i < SPINS; i++) K.ball(g2, 154 - i * 8, 6, i < g.left ? C.ink : C.line);
  R(g2, C.bg2, GX, GY, CW * 3, CW * 3);
  const bagIds = g.bag.length ? g.bag : ['sprout'], cur = sch && sp >= 0 ? stepAt(sch, sp) : -1;
  const idle = !sch || sp < 0 || g.applied, age = cur >= 0 ? sp - sch.steps[cur].at : 9, curCell = cur >= 0 && !sch.steps[cur].line ? sch.steps[cur].i : -1;
  for (let col = 0; col < 3; col++) {
    const x = GX + col * CW, held = col === g.held && sp >= 0, stop = sch ? sch.stops[col] : 0;
    g2.save(); g2.beginPath(); g2.rect(x + 1, GY + 1, CW - 1, CW * 3 - 1); g2.clip();
    let D = 0, fast = false;
    if (sch && sp >= 0 && !held) { if (sp < stop) { D = SPIN_D + spinDist(stop - sp); fast = spinSpeed(stop - sp) > 300; } else if (sp < stop + LAND) D = SPIN_D * (1 - E.outBack((sp - stop) / LAND)); }
    const k1 = 3 + Math.ceil(Math.max(0, D) / CW);   // the strip: filler symbols above (k < 0, shows on the overshoot) and below (k > 2, what scrolls past) the 3 result cells
    for (let k = -1; k <= k1; k++) {
      const y = GY + k * CW - Math.round(D), cx = x + CW / 2, cy = y + CW / 2 - SY; if (y > GY + CW * 3 || y + CW < GY) continue;
      if (k >= 0 && k <= 2) {
        const i = col + 3 * k, id = g.grid[i];
        if (!id) { TC(g2, '?', cx, cy + 4, C.line, 'body'); continue; }
        const s = i === curCell && age < 0.14 ? 1.125 - 0.125 * E.outBack(age / 0.14) : 1;   // the cell that scores swells 2 px, never over its label
        symbol(K, g2, id, cx, cy + (idle && Math.sin(now * 1.8 + i * 0.7) > 0.4 ? -1 : 0), s, s, i === curCell && age < 0.07 ? {flash: 0.8} : undefined);
      } else {
        const id = bagIds[hash(col, k, g.spinNo) % bagIds.length];
        if (fast) { symbol(K, g2, id, cx, cy - 7, 1, 1, {alpha: 0.3}); symbol(K, g2, id, cx, cy + 7, 1, 1, {alpha: 0.3}); }   // the streak: two ghost copies at 1:1 (the pixels are never stretched while the reels move)
        symbol(K, g2, id, cx, cy, 1, 1);
      }
    }
    g2.restore();
  }
  for (let i = 0; i <= 3; i++) { R(g2, C.line, GX + i * CW, GY, 1, CW * 3 + 1); R(g2, C.line, GX, GY + i * CW, CW * 3 + 1, 1); }
  if (sch && sp >= 0) {
    for (const [a, b] of g.res.links) {   // a spark line from the helper to the cell it boosts, drawn as that cell scores
      const si = sch.steps.findIndex(s => !s.line && s.i === b); if (si < 0 || sch.steps[si].at > sp) continue;
      const u = sp - sch.steps[si].at; if (u > 0.5) continue; const [ax, ay] = cellC(a), [bx, by] = cellC(b), e = Math.min(1, u / 0.1);
      line(g2, ax, ay, ax + (bx - ax) * e, ay + (by - ay) * e, u < 0.25 ? '#ffffff' : C.gold);
    }
    for (const s of sch.steps) if (s.line && s.at <= sp) for (const i of s.line) { const [x, y] = cellXY(i); R(g2, C.green, x + 1, y + 1, CW - 1, 1); R(g2, C.green, x + 1, y + CW - 1, CW - 1, 1); }
    for (const s of sch.steps) if (!s.line && s.at <= sp && s.pts > 0) { const [x, y] = cellXY(s.i), a = sp - s.at; TC(g2, '+' + s.pts, x + CW / 2, y + CW - 3 + (a < 0.08 ? 2 : 0), a < 0.06 ? '#fff' : C.gold); }   // the points sit under the symbol
    if (sch.big && sp > sch.stops[0] && sp < Math.max(...sch.stops) + 0.1) {   // anticipation: the last reel flashes a gold frame
      const last = [2, 1, 0].find(i => i !== g.held), x = GX + last * CW;
      if (Math.floor(now * 14) % 2) { R(g2, C.gold, x, GY - 2, CW + 1, 2); R(g2, C.gold, x, GY + CW * 3 + 1, CW + 1, 2); R(g2, C.gold, x - 1, GY, 1, CW * 3 + 1); R(g2, C.gold, x + CW, GY, 1, CW * 3 + 1); }
    }
  }
  if (idle) {   // idle: a glass shine sweeps over the cells now and then, and the symbols bob one at a time
    const ph = (now % 4.2) / 0.8;
    if (ph < 1) { g2.save(); g2.beginPath(); g2.rect(GX + 1, GY + 1, CW * 3 - 1, CW * 3 - 1); g2.clip(); g2.globalAlpha = 0.16; const sx = GX - 30 + ph * (CW * 3 + 60); for (let w = 0; w < 4; w++) line(g2, sx + w, GY + CW * 3, sx + w + CW * 3, GY, '#ffffff'); g2.restore(); g2.globalAlpha = 1; }
  }
  if (g.m.lock) { const [x, y] = cellXY(4); R(g2, C.red, x + 2, y + 2, CW - 3, 1); R(g2, C.red, x + 2, y + CW - 2, CW - 3, 1); R(g2, C.red, x + 2, y + 2, 1, CW - 3); R(g2, C.red, x + CW - 2, y + 2, 1, CW - 3); }
  const hc = g.hold >= 0 ? g.hold : g.held >= 0 && sch && sp >= 0 && sp < sch.end ? g.held : -1;   // the column picked for the hold, or the one just kept: a locked frame with a moving shine
  if (hc >= 0) {
    const x = GX + hc * CW, k = g.hold >= 0 ? C.gold : C.blue;
    R(g2, k, x, GY - 2, CW + 1, 2); R(g2, k, x, GY + CW * 3 + 1, CW + 1, 2); R(g2, k, x - 1, GY, 1, CW * 3 + 1); R(g2, k, x + CW, GY, 1, CW * 3 + 1);
    g2.save(); g2.beginPath(); g2.rect(x + 1, GY + 1, CW - 1, CW * 3 - 1); g2.clip(); g2.globalAlpha = 0.3;
    const sx = x + ((now * 46) % (CW * 3 + 16)) - 16; for (let w = 0; w < 3; w++) line(g2, sx + w, GY + CW * 3, sx + w + CW, GY, '#ffffff'); g2.restore(); g2.globalAlpha = 1;
  }
  const px = 102;
  T(g2, 'SPIN ' + g.spinNo + '/' + g.n, px, 19, C.ink); T(g2, 'BAG ' + g.bag.length, px, 29, C.dim);
  if (g.res && sp >= 0) {
    T(g2, 'LAST SPIN', px, 38, C.dim);
    T(g2, cur >= 0 || g.applied ? '+' + Math.floor(fx.val('run', 0)) : '...', px, 50, g.applied ? C.gold : C.ink, 'body');
    if (g.res.lines.length) T(g2, g.res.lines.length + ' LINE' + (g.res.lines.length > 1 ? 'S' : '') + ' +' + g.res.lines.length * LINE_BONUS * (g.m.day && g.spinNo === 1 ? 2 : 1), px, 58, C.green);
  }
  T(g2, g.holdLeft <= 0 ? 'HOLD USED' : g.hold >= 0 ? 'HOLD ' + COLN[g.hold] : 'HOLD READY', px, 72, g.holdLeft <= 0 ? C.dim : g.hold >= 0 ? C.gold : C.green);
  if (g.m.day && g.spinNo === 0) T(g2, 'FIRST X2', px, 82, C.gold);
  if (g.m.dry) T(g2, 'RAIN IS DRY', px, 92, C.red);
  const need = Math.max(0, c.target - Math.floor(fx.val('score', g.score))), sl = Math.max(0, g.n - g.spinNo);   // the lower right: what is still needed, and what each spin must give
  T(g2, need ? 'NEED ' + need : 'TARGET MET', px, 104, need ? C.ink : C.green);
  if (need && sl) T(g2, '~' + Math.ceil(need / sl) + ' A SPIN', px, 112, C.dim);
  if (c.bosses.length) TC(g2, c.bosses.map(b => bosses.find(x => x.id === b).name.toUpperCase()).join(' + '), 80, 118, C.red);
}
