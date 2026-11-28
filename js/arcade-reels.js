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
const STOP = [0.45, 0.67, 0.89], SETTLE = 0.95, END = 1.9;   // seconds: each column stops, the score lands, the last spin shows its points before the floor ends
const GX = 6, GY = 15, CW = 28;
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
  return {m, bag: bagOf(c), grid: Array(9).fill(''), idx: Array(9).fill(-1), res: null, n: SPINS, left: SPINS, spinNo: 0, hold: -1, held: -1, holdLeft: 1,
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
    g.held = keep; g.hold = -1; g.left--; g.spinNo++; g.res = rollSpin(g, rand, keep, g.spinNo); g.spinT = 0; g.applied = false;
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
export function step(g, c, dt, rand) {
  if (g.over) return;
  g.t += dt;
  if (g.spinT < 0) return;
  g.spinT += dt;
  if (!g.applied && g.spinT >= SETTLE) { g.score += g.res.total; g.applied = true; }
  if (g.applied && g.left <= 0 && g.spinT >= END) g.over = true;
}

// ---------- the view (160 x 120) ----------
const PAL = {g: '#6fae4a', G: '#4f9a2c', b: '#6b4129', B: '#8a5a35', y: '#ffd166', Y: '#e8a93a', o: '#e8872b', c: '#d8e6f5', C: '#9fb8d8', w: '#ffffff', k: '#2b2438', p: '#ff8fb8', P: '#d95c8a', d: '#c9a45c', D: '#a67c37', s: '#5aa9e6'};
const ICON = {
  sprout: ['........', '..gg.gg.', '.gGGgGG.', '..gGGg..', '...G....', '...G....', '.bBBBBb.', 'bBBBBBBb'],
  seed: ['........', '........', '...dd...', '..dDDd..', '..dDDd..', '...dd...', '.bBBBBb.', 'bBBBBBBb'],
  sun: ['...o....', '.o.yy.o.', '..yYYy..', 'oyYYYYyo', '.yYYYYy.', '..yYYy..', '.o.yy.o.', '...o....'],
  rain: ['..cccc..', '.cCCCCc.', 'cCCCCCCc', '.cccccc.', '.s..s...', '..s..s..', '.s..s...', '..s..s..'],
  flower: ['...pp...', '..pppp..', '.ppyypp.', '.ppyypp.', '..pppp..', '...gg...', '..gg....', '...g....'],
  bee: ['.w....w.', '.ww..ww.', '..wwww..', '.kykyky.', '.kykyky.', '..kykk..', '...kk...', '........'],
  crow: ['..kkk...', '.kkkkk..', '.kkwkk..', '.kkkkoo.', '..kkkk..', '..kkkk..', '...kk...', '..o.o...'],
  clover: ['.gg.gg..', 'gGGgGGg.', '.gGGGg..', 'gGGgGGg.', '.gg.gg..', '...G....', '...G....', '..GG....'],
  sunflower: ['.y.yy.y.', '..yyyy..', 'yyyBByyy', '.yyBByy.', '..yyyy..', '...gg...', '...g....', '..gg....'],
};
function symbol(K, g2, id, cx, cy) {
  const rows = ICON[id];
  if (!rows) { K.symbol(g2, id === 'pumpkin' ? 4 : id === 'coin' ? 5 : 6, cx, cy); return; }
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const ch = rows[y][x]; if (ch !== '.') K.R(g2, PAL[ch], cx - 8 + x * 2, cy - 8 + y * 2, 2, 2); }
}
const cellXY = i => [GX + (i % 3) * CW, GY + (i / 3 | 0) * CW];
export function draw(g2, g, c, info, K) {
  const {R, T, TC, TR, C, ball} = K, sp = g.spinT;
  T(g2, 'SCORE ' + Math.floor(g.score) + '/' + c.target, 4, 9, g.score >= c.target ? C.green : C.ink);
  for (let i = 0; i < SPINS; i++) ball(g2, 154 - i * 8, 6, i < g.left ? C.ink : C.line);
  R(g2, C.bg2, GX, GY, CW * 3, CW * 3);
  const bagIds = g.bag.length ? g.bag : ['sprout'];
  for (let i = 0; i < 9; i++) {
    const [x, y] = cellXY(i), col = i % 3, cx = x + CW / 2, cy = y + CW / 2, id = g.grid[i];
    const rolling = sp >= 0 && sp < STOP[col] && col !== g.held;
    if (rolling) {   // the reel scrolls bag symbols past the window
      const ph = sp * 220 + col * 37 + (i / 3 | 0) * 13, k = Math.floor(ph / CW), off = ph % CW;
      g2.save(); g2.beginPath(); g2.rect(x + 1, y + 1, CW - 1, CW - 1); g2.clip(); g2.globalAlpha = 0.75;
      symbol(K, g2, bagIds[(k + i * 5) % bagIds.length], cx, cy + off - CW); symbol(K, g2, bagIds[(k + 1 + i * 5) % bagIds.length], cx, cy + off);
      g2.restore(); g2.globalAlpha = 1;
    } else if (id) {
      const since = sp >= 0 && col !== g.held ? sp - STOP[col] : 9, dy = since < 0.14 ? [3, -2, 1, 0][Math.floor(since / 0.035)] : 0;   // a short settle bounce
      symbol(K, g2, id, cx, cy + dy);
    } else TC(g2, '?', cx, cy - 2, C.line, 'body');
  }
  for (let i = 0; i <= 3; i++) { R(g2, C.line, GX + i * CW, GY, 1, CW * 3 + 1); R(g2, C.line, GX, GY + i * CW, CW * 3 + 1, 1); }
  const showT = sp - SETTLE;   // seconds since the score landed
  if (g.res && sp >= 0) {
    if (showT >= 0 && showT < 1.3) for (const [a, b] of g.res.links) {   // who helped whom: a gold line from the helper to the cell it boosted
      const [ax, ay] = cellXY(a), [bx, by] = cellXY(b), x0 = Math.min(ax, bx) + CW / 2, y0 = Math.min(ay, by) + CW / 2;
      g2.globalAlpha = 0.85 * (1 - showT / 1.5); R(g2, C.gold, x0, y0, Math.abs(ax - bx) + 1, Math.abs(ay - by) + 1); g2.globalAlpha = 1;
    }
    if (showT >= 0) for (const l of g.res.lines) for (const i of l) { const [x, y] = cellXY(i); R(g2, C.green, x + 1, y + 1, CW - 1, 1); R(g2, C.green, x + 1, y + CW - 1, CW - 1, 1); }
    for (let i = 0; i < 9; i++) {
      const col = i % 3, since = sp - STOP[col] - 0.05; if (col === g.held ? sp < 0.2 : since < 0) continue;
      const [x, y] = cellXY(i), p = g.res.pts[i], base = (SYM[g.grid[i]] || 0) * (g.m.day && g.spinNo === 1 ? 2 : 1), hot = showT >= 0 && showT < 1.3;
      const colr = p > base ? C.green : p < base ? C.red : C.ink;
      if (p > 0 || base > 0) { if (hot) TC(g2, '+' + p, x + CW / 2, y + CW - 9, colr, 'body'); else TR(g2, '+' + p, x + CW - 2, y + CW - 7, p > base ? C.green : C.dim); }
    }
  }
  if (g.m.lock) { const [x, y] = cellXY(4); R(g2, C.red, x + 2, y + 2, CW - 3, 1); R(g2, C.red, x + 2, y + CW - 2, CW - 3, 1); R(g2, C.red, x + 2, y + 2, 1, CW - 3); R(g2, C.red, x + CW - 2, y + 2, 1, CW - 3); }
  const hc = g.hold >= 0 ? g.hold : g.held >= 0 && sp >= 0 && sp < END ? g.held : -1;   // the column picked for the hold, or the one just kept
  if (hc >= 0) { const x = GX + hc * CW, k = g.hold >= 0 ? C.gold : C.blue; R(g2, k, x, GY - 2, CW + 1, 2); R(g2, k, x, GY + CW * 3 + 1, CW + 1, 2); }
  const px = 98;
  T(g2, 'SPIN ' + g.spinNo + '/' + g.n, px, 19, C.ink); T(g2, 'BAG ' + g.bag.length, px, 29, C.dim);
  if (g.res && sp >= 0) {
    T(g2, 'LAST SPIN', px, 38, C.dim);
    T(g2, g.applied ? '+' + g.res.total : '...', px, 46, g.applied ? C.gold : C.dim, 'body');
    if (g.res.lines.length) T(g2, g.res.lines.length + ' LINE' + (g.res.lines.length > 1 ? 'S' : '') + ' +' + g.res.lines.length * LINE_BONUS * (g.m.day && g.spinNo === 1 ? 2 : 1), px, 58, C.green);
  }
  T(g2, g.holdLeft <= 0 ? 'HOLD USED' : g.hold >= 0 ? 'HOLD ' + COLN[g.hold] : 'HOLD READY', px, 72, g.holdLeft <= 0 ? C.dim : g.hold >= 0 ? C.gold : C.green);
  if (g.m.day && g.spinNo === 0) T(g2, 'FIRST SPIN X2', px, 82, C.gold);
  if (g.m.dry) T(g2, 'RAIN IS DRY', px, 92, C.red);
  if (c.bosses.length) TC(g2, c.bosses.map(b => bosses.find(x => x.id === b).name.toUpperCase()).join(' + '), 80, 112, C.red);
}
