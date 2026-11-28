// Pebble Drop: the peg-board cabinet (see arcade.js for the cabinet interface and claude_ARCADE_DESIGN.md).
// A floor gives 5 pebbles. Move the dropper, drop one pebble at a time. A pebble falls row by row; a peg within HIT of it is hit (points,
// the peg's own effect), the pebble bounces to the next lane, and the peg is gone for the rest of the floor. At the bottom the slot
// multiplies the pebble: score = sum of pebbles. All rolls use the `rand` passed in; the floor state `g` is plain JSON.
export const id = 'cab_drop', name = 'Pebble Drop', ready = true;
export const targets = [100, 150, 220, 330, 520, 800, 1500, 6300];
export const packs = ['Sparks', 'Boom', 'Windfall'];
export const bosses = [
  {id: 'moving', name: 'Moving pegs', text: 'Every row of pegs slides side to side.'},
  {id: 'shrink', name: 'Shrinking slots', text: 'Each pebble you drop shrinks the slot bonuses.'},
  {id: 'fog', name: 'Fog', text: 'The lower half of the board is hidden.'},
];
export const items = [
  {id: 'heavy', name: 'Heavy pebble', text: '+1 point for every peg hit.', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'thrift', name: 'Thrift', text: '+1 pebble every floor.', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'paint', name: 'Gold paint', text: '3 more gold pegs every floor.', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'bounce3', name: 'Lucky bounce', text: 'Bounce pegs give +3 points.', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'bombsq', name: 'Bomb squad', text: '2 more bomb pegs every floor.', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'split', name: 'Split', text: 'The first peg a pebble hits splits it in two.', rar: 'rare', pack: 0, kind: 'charm'},
  {id: 'magnet', name: 'Magnet slots', text: 'Pebbles drift toward the middle slots at the end.', rar: 'rare', pack: 0, kind: 'charm'},
  {id: 'echo', name: 'Echo', text: 'The last pebble drops twice.', rar: 'rare', pack: 0, kind: 'charm'},
  {id: 'bigtop', name: 'Big top', text: 'Every slot bonus is 1 higher.', rar: 'legendary', pack: 0, kind: 'charm'},
  {id: 'combo', name: 'Combo', text: 'Every 5th peg a pebble hits gives +3.', rar: 'common', pack: 1, kind: 'charm'},
  {id: 'spark', name: 'Sparkler', text: 'Gold pegs give +2 points too.', rar: 'common', pack: 1, kind: 'charm'},
  {id: 'chain', name: 'Chain gold', text: 'After a gold peg, the next peg hit turns gold.', rar: 'rare', pack: 1, kind: 'charm'},
  {id: 'fuse', name: 'Dynamite', text: 'Bomb pegs give +6 points.', rar: 'common', pack: 2, kind: 'charm'},
  {id: 'bigbomb', name: 'Big bombs', text: 'Bombs reach two rings of pegs.', rar: 'rare', pack: 2, kind: 'charm'},
  {id: 'shrap', name: 'Shrapnel', text: 'Every peg a bomb clears gives +2.', rar: 'rare', pack: 2, kind: 'charm'},
  {id: 'wide', name: 'Wide net', text: 'The second slots pay x3.', rar: 'common', pack: 3, kind: 'charm'},
  {id: 'seedling', name: 'Seedling', text: 'Seed pegs refill 2 pebbles.', rar: 'common', pack: 3, kind: 'charm'},
  {id: 'overflow', name: 'Overflow', text: 'Pebbles with 12 or more points score x1.3.', rar: 'rare', pack: 3, kind: 'charm'},
  {id: 'jackpot', name: 'Jackpot', text: 'The middle slot pays x8.', rar: 'legendary', pack: 3, kind: 'charm'},
];
export const kits = ['heavy', 'paint', 'thrift'];
export const removable = () => [];   // no pieces to remove: the shop has no remove option here

const ROWS = 12, Y0 = 24, DY = 6, HIT = 5, ROW_T = 0.07, WALL = 63, SLOT = [3, 2, 1.5, 1, 1];
export const GEO = {ROWS, Y0, DY, HIT, WALL, ROW_T, SLOT};
const rowX0 = i => (i % 2 ? -63 : -56), rowN = i => (i % 2 ? 10 : 9);
export const pegX = (g, i, j) => rowX0(i) + 14 * j + (g.mv ? 6 * Math.sin(g.t * 1.3 + i * 0.9) : 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const count = (list, id) => list.filter(x => x === id).length;
function mods(items) {
  const n = id => count(items, id);
  return {heavy: n('heavy'), pebbles: 5 + n('thrift'), gold: 3 + 3 * n('paint'), bomb: 2 + 2 * n('bombsq'), bounce: n('bounce3') * 3, split: n('split') > 0, magnet: n('magnet') > 0,
    echo: n('echo') > 0, bigtop: n('bigtop') ? 1 : 0, combo: n('combo') > 0, spark: n('spark') ? 2 : 0, chain: n('chain') > 0, dyn: n('fuse') ? 6 : 0, reach: 1 + (n('bigbomb') ? 1 : 0),
    shrap: n('shrap') ? 2 : 0, wide: n('wide') > 0, seed: 1 + (n('seedling') ? 1 : 0), overflow: n('overflow') > 0, jackpot: n('jackpot') > 0};
}
export function slotMul(g, s) {   // what slot distance s (0 = middle) pays now
  const m = g.m, b = [...SLOT]; if (m.wide) b[1] = 3; if (m.jackpot) b[0] = 8;
  const v = b[s] + m.bigtop;
  return g.shrink ? 1 + (v - 1) * Math.max(0, 1 - 0.2 * g.n) : v;
}

export function newFloor(c, rand) {
  const m = mods(c.items), at = [];
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < rowN(i); j++) at.push([i, j]);
  const pegs = []; for (let i = 0; i < ROWS; i++) pegs.push(Array(rowN(i)).fill(1));
  for (let k = at.length - 1; k > 0; k--) { const r = Math.floor(rand() * (k + 1)); [at[k], at[r]] = [at[r], at[k]]; }
  let p = 0;
  for (const [kind, n] of [[2, m.gold], [3, m.bomb], [4, 3], [5, 1]]) for (let k = 0; k < n; k++) { const [i, j] = at[p++]; pegs[i][j] = kind; }
  return {m, t: 0, cd: 0, aim: 0, left: m.pebbles, n: 0, seeds: 0, score: 0, air: [], pegs, over: false, fx: [],
    mv: c.bosses.includes('moving'), shrink: c.bosses.includes('shrink'), fog: c.bosses.includes('fog')};
}
export const score = g => g.score;
export const done = g => g.over;

export function act(g, c, what, arg, rand) {
  if (g.over) return false;
  if (what === 'aim' || what === 'point') { g.aim = clamp(Math.round(arg * 10) / 10, -WALL + 3, WALL - 3); return true; }   // arg: board x (the screen: a pointer on the board)
  if (what === 'move') { g.aim = clamp(Math.round((g.aim + arg * 90) * 10) / 10, -WALL + 3, WALL - 3); return true; }   // arg: seconds held x direction (the arrow buttons and keys)
  if (what === 'drop') {
    if (g.left <= 0 || g.air.length || g.cd > 0) return false;
    g.left--; g.n++;
    const mk = t => ({x: g.aim, i: 0, t, pts: 0, mul: 1, hits: 0, bnc: 0, split: false, gold: false, done: false});
    g.air.push(mk(0)); if (g.m.echo && g.left === 0) g.air.push(mk(-0.3));
    return true;
  }
  return false;
}

// the buttons under the screen: {id (the act() name), label, kind: '' | 'big' | 'go', hold: -1|1 (acts every frame while pressed), primary (Space/Enter), keys, disabled}
export const pad = g => [
  {id: 'move', label: '<', hold: -1, keys: ['arrowleft', 'a']},
  {id: 'drop', label: 'DROP', kind: 'big', primary: true, disabled: g.over || g.left <= 0 || g.air.length > 0 || g.cd > 0},
  {id: 'move', label: '>', hold: 1, keys: ['arrowright', 'd']},
];
function fx(g, x, y, txt, col) { g.fx.push({x, y, txt, col, t: 0}); if (g.fx.length > 12) g.fx.shift(); }
function rowStep(g, p, rand) {
  const m = g.m, i = p.i;
  if (i >= ROWS) {   // landed
    const x = g.m.magnet ? p.x * 0.7 : p.x, s = Math.min(4, Math.round(Math.abs(x) / 14));
    let v = p.pts * p.mul * slotMul(g, s); if (m.overflow && p.pts >= 12) v *= 1.3;
    v = Math.round(v); g.score += v; p.done = true; p.slot = x; fx(g, x, 92, '+' + v, v >= 20 ? 'gold' : 'ink'); return;
  }
  const n = rowN(i), off = g.mv ? 6 * Math.sin(g.t * 1.3 + i * 0.9) : 0;
  const j = clamp(Math.round((p.x - off - rowX0(i)) / 14), 0, n - 1), px = rowX0(i) + 14 * j + off, d = p.x - px, kind = g.pegs[i][j];
  if (!kind || Math.abs(d) > HIT) { p.i++; return; }
  const side = Math.abs(d) < 0.5 ? (rand() < 0.5 ? -1 : 1) : d > 0 ? 1 : -1;
  let k = kind; if (p.gold && k === 1) { k = 2; p.gold = false; }
  let pts = 2 + m.heavy; p.hits++; g.pegs[i][j] = 0;
  if (k === 2) { pts += m.spark; p.mul++; if (m.chain && kind === 2) p.gold = true; }
  else if (k === 3) {
    pts += m.dyn;
    for (let r = Math.max(0, i - m.reach); r <= Math.min(ROWS - 1, i + m.reach); r++) for (let q = 0; q < rowN(r); q++) {
      const w = g.pegs[r][q]; if (!w || Math.abs(rowX0(r) + 14 * q + off - px) > 14 * m.reach + 1) continue;
      g.pegs[r][q] = 0; pts += 2 + m.shrap; if (w === 2) p.mul++;
    }
    fx(g, px, Y0 + DY * i, '*', 'red');
  } else if (k === 4) pts += m.bounce;
  else if (k === 5 && g.seeds < 3) { g.seeds++; g.left += m.seed; }
  if (m.combo && p.hits % 5 === 0) pts += 3;
  p.pts += pts; p.x = clamp(px + side * 7, -WALL, WALL);
  if (m.split && !p.split) { p.split = true; g.air.push({x: clamp(px - side * 7, -WALL, WALL), i: i + 1, t: 0, pts: p.pts, mul: p.mul, hits: p.hits, bnc: 0, split: true, gold: p.gold, done: false}); }
  if (k === 4 && p.bnc < 3) { p.bnc++; p.i = Math.max(0, i - 2); } else p.i++;
}
export function step(g, c, dt, rand) {
  if (g.over) return;
  g.t += dt; g.cd = Math.max(0, g.cd - dt);
  for (let q = 0; q < g.air.length; q++) { const p = g.air[q]; p.t += dt; while (p.t >= ROW_T && !p.done) { p.t -= ROW_T; rowStep(g, p, rand); } }
  const before = g.air.length; g.air = g.air.filter(p => !p.done); if (g.air.length < before) g.cd = 0.25;
  for (const f of g.fx) f.t += dt; g.fx = g.fx.filter(f => f.t < 0.8);
  if (g.left <= 0 && !g.air.length) g.over = true;
}
// what a pebble dropped at x would score now, without changing the floor (for bots and for the bot-driven tests)
export function simulate(g, x, rand) {
  const h = {m: g.m, t: g.t, mv: g.mv, shrink: g.shrink, n: g.n, left: g.left, seeds: g.seeds, score: 0, air: [], fx: [], pegs: g.pegs.map(r => r.slice())};
  h.air.push({x, i: 0, t: 0, pts: 0, mul: 1, hits: 0, bnc: 0, split: false, gold: false, done: false});
  for (let q = 0, guard = 0; q < h.air.length && guard < 400; guard++) { const p = h.air[q]; if (p.done) { q++; continue; } h.t += ROW_T; rowStep(h, p, rand); }
  return h.score;
}

// ---------- the view (160 x 120) ----------
export function draw(g2, g, c, info, K) {
  const {R, T, TC, ball, C} = K, gx = 80;
  T(g2, 'SCORE ' + Math.floor(g.score) + '/' + c.target, 4, 9, g.score >= c.target ? C.green : C.ink);
  for (let i = 0; i < Math.min(9, g.left + g.air.length); i++) ball(g2, 154 - i * 8, 6, i < g.left ? C.ink : C.line);
  R(g2, C.line, gx - 65, 13, 1, 97); R(g2, C.line, gx + 64, 13, 1, 97);
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < rowN(i); j++) {
    const k = g.pegs[i][j]; if (!k) continue;
    const x = Math.round(gx + pegX(g, i, j)), y = Y0 + DY * i;
    if (k === 1) R(g2, C.peg, x - 1, y - 1, 2, 2);
    else { const col = k === 2 ? C.gold : k === 3 ? C.red : k === 4 ? C.green : '#7fd0ff'; R(g2, col, x - 2, y - 2, 4, 4); R(g2, k === 3 ? '#3a0d12' : '#fff6', x - 1, y - 1, 2, 2); }
  }
  for (let s = -4; s <= 4; s++) {
    const a = gx + s * 14 - 7, v = slotMul(g, Math.abs(s)), hot = g.fx.some(f => f.y === 92 && Math.round(f.x / 14) === s && f.t < 0.4);
    R(g2, hot ? C.gold : v >= 3 ? '#5c4a1a' : v > 1 ? '#2c2a55' : C.bg2, a + 1, 96, 13, 14); R(g2, C.line, a, 96, 1, 14);
    if (!g.fog) TC(g2, +v.toFixed(1), a + 7.5, 102, v >= 3 ? C.gold : v > 1 ? C.ink : C.dim);
  }
  R(g2, C.line, gx + 63, 96, 1, 14); R(g2, C.line, gx - 64, 110, 129, 1);
  if (g.fog) { g2.globalAlpha = 0.93; R(g2, C.bg, gx - 64, 62, 129, 48); g2.globalAlpha = 1; TC(g2, 'FOG', gx, 88, C.dim); }
  for (const p of g.air) if (p.t >= 0 || p.i > 0) ball(g2, gx + p.x, Y0 + DY * (Math.max(0, p.i) + Math.max(0, p.t) / ROW_T) - 2);
  for (const f of g.fx) TC(g2, f.txt, gx + f.x, f.y - f.t * 14, C[f.col] || C.ink);
  if (!g.over && g.left > 0 && !g.air.length) {
    const ax = gx + g.aim; R(g2, C.gold, ax - 4, 12, 9, 3); R(g2, C.gold, ax - 1, 15, 3, 3);
    g2.globalAlpha = 0.25; R(g2, '#fff', ax, 19, 1, 4); g2.globalAlpha = 1;
  }
  if (c.bosses.length) TC(g2, c.bosses.map(b => bosses.find(x => x.id === b).name.toUpperCase()).join(' + '), gx, 118, C.red);
}
