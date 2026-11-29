// Seed Reels: a slot machine with paylines and a seed bag (see arcade.js for the cabinet interface and claude_ARCADE_DESIGN.md, "Cabinet 2" and "Round 7").
// The bag IS the reels: each of the 5 reels is a ring of your bag's symbols (a shuffled copy per reel, per floor), and a spin stops every reel at a random
// place, so the symbols you own set what lands. 3 rows are visible: 5 x 3 cells. A payline is a path through one cell of each reel (5 start; more come from
// the draft, up to 9). A line pays when 3, 4 or 5 matching symbols run from the leftmost reel: value x 1 / 2 / 5. Sun is wild for plants.
// A floor gives SPINS spins, a few HOLDs (keep one reel for the next spin) and a few NUDGEs (move one stopped reel one step before it pays).
// The spin is rolled at once (all rolls use the `rand` passed in); the reels then animate in step()/draw(); the pay is added when the lines have been shown.
// The floor state `g` is plain JSON (g.v = 4; older floors are restarted by `stale`).
import {measure, drawText} from './font.js';
import {t} from './text.js';
export const id = 'cab_reels', name = t('arcade.cab.cab_reels'), ready = true;
export const targets = [45, 70, 115, 215, 290, 370, 490, 540];   // tuned with tests/bots-reels.mjs
export const pay = [0, 0, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 1.0];   // coins back as a multiple of the run cost by floors cleared (a full clear pays the run cost back)
export const packs = [1, 2, 3].map(n => t(`arcade.reels.pack.${n}`));
export const draftRemove = true;   // after a cleared floor the draft also offers "remove a symbol" (free; arcade.js 'remove' in the draft)
export const clickPoint = true;    // the screen picks a reel only on a press (arcade-ui.js: no picking by hover)
export const bosses = [
  {id: 'lock'},
  {id: 'crows'},
  {id: 'drought'},
];
const P = (id, rar, pack) => ({id, rar, pack, kind: 'piece', stack: true});
const H = (id, rar, pack, stack = false) => ({id, rar, pack, kind: 'charm', stack});
export const items = [
  P('sprout', 'common', 0),
  P('seed', 'common', 0),
  P('sun', 'common', 0),
  P('rain', 'common', 0),
  P('flower', 'common', 0),
  P('crow', 'common', 0),
  P('bee', 'rare', 0),
  P('pumpkin', 'rare', 0),
  H('can', 'common', 0, true),
  H('lens', 'rare', 0),
  H('ln_down', 'common', 0),
  H('ln_up', 'common', 0),
  H('ln_hill', 'rare', 0),
  H('ln_dip', 'rare', 0),
  P('sunflower', 'common', 1),
  H('greenhouse', 'rare', 1),
  H('daybreak', 'legendary', 1),
  H('pad', 'rare', 1),
  H('honey', 'common', 2, true),
  H('scarecrow', 'rare', 2),
  P('clover', 'rare', 2),
  H('padlock', 'rare', 2),
  P('coin', 'common', 3),
  H('lines', 'rare', 3),
  P('gem', 'legendary', 3),
];
for (const o of bosses.concat(items)) { const k = `arcade.reels.${o.rar ? 'item' : 'boss'}.${o.id}`; o.name = t(k + '.name'); o.text = t(k + '.text'); }
export const kits = ['can', 'lens', 'rain'];

const VER = 4;
export const cfg = {spins: 6, holds: 2, nudges: 3, minBag: 6, big: 3.5};   // the numbers to tune (tests/bots-reels.mjs changes them in place)
export const BASE = {sprout: 6, seed: 3};
export const V = {sprout: 2, seed: 1, sun: 2, rain: 1, flower: 3, crow: 3, bee: 2, pumpkin: 8, sunflower: 4, coin: 3, gem: 6};   // the value of a symbol in a line (clover is a scatter and has none)
const PLANT = new Set(['sprout', 'seed', 'flower', 'sunflower', 'pumpkin']);   // what the Sun is wild for
export const MULT = [0, 0, 0, 1, 2, 5];   // a run of n matching symbols pays value x MULT[n]
const FREE_V = 6;   // what a free spin is worth to a player who chooses a nudge (points)
export const LINEDEF = [[1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2], [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1]];   // the row of each reel; the first 5 are always on
const EXTRA = {ln_down: 5, ln_up: 6, ln_hill: 7, ln_dip: 8};
const CELLS = LINEDEF.map(d => d.map((row, k) => row * 5 + k));   // cell index = reel + 5 x row
const CENTRE = 7;   // reel 3, middle row

const count = (list, id) => { let n = 0; for (const x of list) if (x === id) n++; return n; };
const mod = (a, n) => ((a % n) + n) % n;

function mods(c) {
  const n = id => count(c.items, id), b = c.bosses || [];
  const ln = [0, 1, 2, 3, 4]; for (const id in EXTRA) if (n(id) > 0) ln.push(EXTRA[id]); ln.sort((a, z) => a - z);
  return {can: n('can'), lens: n('lens') > 0, green: n('greenhouse') > 0, day: n('daybreak') > 0, honey: n('honey'), scare: n('scarecrow') > 0, bonus: n('lines') > 0,
    lock: b.includes('lock'), dry: b.includes('drought'), ln, holds: cfg.holds + n('padlock'), nudges: cfg.nudges + 2 * n('pad')};
}
// the seed bag of a run: the plain start, minus what was removed, plus the symbols taken (plus 2 crows on the crow boss floor)
export function bagOf(c, withBoss = true) {
  const rem = {}; for (const id of c.removed) rem[id] = (rem[id] || 0) + 1;
  const bag = []; for (const id in BASE) for (let k = 0; k < BASE[id] - (rem[id] || 0); k++) bag.push(id);
  for (const it of c.items) if (V[it] !== undefined || it === 'clover') bag.push(it);
  if (withBoss && (c.bosses || []).includes('crows')) bag.push('crow', 'crow');
  return bag;
}
export function removable(c) { const bag = bagOf(c, false); return bag.length <= cfg.minBag ? [] : [...new Set(bag)]; }

// ---------- the lines ----------
// the first n symbols of a line -> {sym, n}: the run of matching symbols from the left (Sun is wild for plants; with the Greenhouse Rain is a Sprout)
function runOf(ids, m) {
  let k0 = 0; while (k0 < ids.length && ids[k0] === 'sun') k0++;
  let sym = k0 < ids.length ? ids[k0] : 'sun';
  if (k0 > 0 && !PLANT.has(sym)) sym = 'sun';   // Suns in front of something that is not a plant: a run of Suns
  if (!sym || sym === 'clover') return null;
  const wildSun = PLANT.has(sym); let n = 0;
  for (const id of ids) { if (id === sym || (wildSun && id === 'sun') || (m.green && sym === 'sprout' && id === 'rain')) n++; else break; }
  return {sym, n};
}
const maskCell = (grid, m) => m.lock ? grid.map((x, i) => i === CENTRE ? '' : x) : grid;
// scores a grid of 15 ids (cell = reel + 5 x row, '' = empty): {wins [{l, n, sym, pts, cells, help}], total, free, clovers [cells]}
export function evalGrid(grid, m, spinNo = 2) {
  const g = maskCell(grid, m), suns = count(g, 'sun'), day = m.day && spinNo === 1 ? 2 : 1, wins = [];
  for (const l of m.ln) {
    const cells = CELLS[l], ids = cells.map(i => g[i]), r = runOf(ids, m);
    if (!r || r.n < 3) continue;
    const rain = m.dry ? 0 : count(ids, 'rain'), crows = m.scare ? 0 : count(ids, 'crow'), bees = count(ids, 'bee'), gems = count(ids, 'gem');
    let val = V[r.sym] || 0;
    if (r.sym === 'sprout') val += m.can; else if (r.sym === 'sunflower') val += suns; else if (r.sym === 'pumpkin' && crows) val = 0; else if (r.sym === 'crow' && m.scare) val = 0;
    if (val <= 0) continue;
    const flowers = count(ids, 'flower'), seeds = count(ids, 'seed'), coins = count(ids, 'coin'), help = [];
    let add = m.bonus ? 4 : 0;
    if (bees && flowers) add += bees * flowers * (3 + 2 * m.honey);
    if (crows && seeds) add += 4 * Math.min(crows, seeds);
    if (gems && coins) add += 3 * coins;
    ids.forEach((id, k) => { if (k >= r.n && ((id === 'rain' && rain) || (id === 'bee' && flowers) || (id === 'crow' && crows && seeds) || (id === 'gem' && coins))) help.push(cells[k]); });
    const pts = Math.round((val * MULT[r.n] + add) * (1 + rain) * (l === 0 && m.lens ? 2 : 1) * day);
    wins.push({l, n: r.n, sym: r.sym, pts, cells: cells.slice(0, r.n), help});
  }
  const cl = []; g.forEach((x, i) => { if (x === 'clover') cl.push(i); });
  return {wins, total: wins.reduce((a, w) => a + w.pts, 0), free: cl.length >= 3 ? Math.min(3, cl.length - 2) : 0, clovers: cl};
}
export const worth = e => e.total + e.free * FREE_V;

// ---------- the reels ----------
function shuffle(a, rand) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function spread(a) {   // swap neighbours that are the same symbol apart where it is easy to
  for (let i = 1; i < a.length; i++) if (a[i] === a[i - 1]) for (let j = i + 1; j < a.length; j++) if (a[j] !== a[i] && (j + 1 >= a.length || a[j + 1] !== a[i]) && a[j] !== a[i - 1]) { [a[i], a[j]] = [a[j], a[i]]; break; }
  return a;
}
export const gridOf = (strips, pos) => { const out = []; for (let i = 0; i < 15; i++) { const r = i % 5, s = strips[r]; out.push(s[(pos[r] + (i / 5 | 0)) % s.length]); } return out; };
const fill = g => { g.grid = gridOf(g.strips, g.pos); };
// a sampled grid (for the bots and the nudge search): every reel but `keep` stops at a random place
export function sampleGrid(g, rand, keep = -1) { const pos = g.pos.map((p, r) => r === keep ? p : Math.floor(rand() * g.strips[r].length)); return gridOf(g.strips, pos); }

export function newFloor(c, rand) {
  const m = mods(c), bag = bagOf(c), strips = Array.from({length: 5}, () => spread(shuffle(bag.slice(), rand)));
  const g = {v: VER, m, bag, strips, pos: strips.map(s => Math.floor(rand() * s.length)), grid: [], res: null, opt: null, sch: null, pay: null, ph: 0, ts: 1, n: cfg.spins, left: cfg.spins, spinNo: 0,
    sel: 2, hold: -1, held: -1, holdLeft: m.holds, nudgeLeft: m.nudges, nudgeReel: -1, nudgeDir: 0, nudgeT: 9, auto: -1, spinT: -1, payT: -1, applied: true, t: 0, score: 0, over: false};
  fill(g); return g;
}
export const stale = g => !g || g.v !== VER;
export const score = g => g.score;
export const done = g => g.over;
export const busy = g => g.ph === 1 || (g.ph === 3 && !g.applied);
const canHold = g => !g.over && g.left > 0 && g.spinNo > 0 && g.holdLeft > 0 && g.ph !== 1;
const canSpin = g => !g.over && (g.ph === 2 || (g.left > 0 && (g.ph === 0 || (g.ph === 3 && g.applied))));

// the best nudge of the stopped reels: {reel, dir (+1 up, -1 down), gain} or null when none helps
export function bestNudge(g) {
  const cur = worth(evalGrid(g.grid, g.m, g.spinNo)); let best = null;
  for (let r = 0; r < 5; r++) for (const d of [1, -1]) {
    const pos = g.pos.slice(); pos[r] = mod(pos[r] + d, g.strips[r].length);
    const gain = worth(evalGrid(gridOf(g.strips, pos), g.m, g.spinNo)) - cur;
    if (gain > 0 && (!best || gain > best.gain)) best = {reel: r, dir: d, gain};
  }
  return best;
}

export function act(g, c, what, arg, rand) {
  if (g.over) return false;
  if (what === 'spin') {
    if (!canSpin(g)) return false;
    if (g.ph === 2) { beginPay(g, c); return true; }
    const keep = g.hold >= 0 && g.holdLeft > 0 && g.spinNo > 0 ? g.hold : -1;
    if (keep >= 0) g.holdLeft--;
    g.held = keep; g.hold = -1; g.left--; g.spinNo++;
    for (let r = 0; r < 5; r++) if (r !== keep) g.pos[r] = Math.floor(rand() * g.strips[r].length);
    fill(g); g.res = null; g.opt = null; g.pay = null; g.ph = 1; g.spinT = 0; g.payT = -1; g.applied = false; g.nudgeT = 9; g.sch = rollSched(g);
    return true;
  }
  if (what === 'hold') { if (!canHold(g)) return false; g.hold = g.hold === g.sel ? -1 : g.sel; return true; }
  if (what === 'reel') { if (!(arg >= 0 && arg < 5)) return false; g.sel = Math.floor(arg); return true; }
  if (what === 'sel') { g.sel = mod(g.sel + (arg < 0 ? -1 : 1), 5); return true; }
  if (what === 'point') { const col = Math.floor((arg + 80 - GX) / CW); if (col < 0 || col > 4) return false; g.sel = col; return true; }   // a press on the screen (arg: x from the screen centre)
  if (what === 'up' || what === 'down') {
    if (g.ph !== 2 || g.nudgeLeft <= 0) return false;
    const r = g.sel, d = what === 'up' ? 1 : -1; g.pos[r] = mod(g.pos[r] + d, g.strips[r].length); fill(g); g.nudgeLeft--; g.nudgeReel = r; g.nudgeDir = d; g.nudgeT = 0;
    g.res = evalGrid(g.grid, g.m, g.spinNo); g.opt = g.nudgeLeft > 0 ? bestNudge(g) : null; g.auto = g.opt ? -1 : 0.4;
    return true;
  }
  return false;
}
export const keys = {arrowleft: ['sel', -1], arrowright: ['sel', 1], a: ['sel', -1], d: ['sel', 1]};   // arcade-ui.js: keyboard picks a reel
export const pad = g => [
  {id: 'hold', label: t(g.hold >= 0 && g.hold === g.sel ? 'arcade.reels.pad.release' : 'arcade.reels.pad.hold'), keys: ['h'], disabled: !canHold(g)},
  {id: 'up', label: t('arcade.reels.pad.nudge_up'), keys: ['w', 'arrowup'], disabled: !(g.ph === 2 && g.nudgeLeft > 0)},
  {id: 'down', label: t('arcade.reels.pad.nudge_down'), keys: ['s', 'arrowdown'], disabled: !(g.ph === 2 && g.nudgeLeft > 0)},
  {id: 'spin', label: t(g.ph === 2 ? 'arcade.reels.pad.pay' : 'arcade.reels.pad.spin'), kind: 'big', primary: true, disabled: !canSpin(g)},
];

// ---------- the timeline of a spin (seconds, g.spinT / g.payT) ----------
// the reels stop left to right 0.18 s apart; when the first reels already line up the next one slows down (anticipation): a pay of 3 in the first 3 reels
// slows reel 4, a run of 4 slows reel 5, two Clovers in the first 4 slow reel 5 too
const STOP = [0.40, 0.58, 0.76, 0.94, 1.12], LAND = 0.22, SPIN_D = 10, SPIN_V = 560, DECEL = 0.28, SLOW = 220, SHOW = 0.4, NUDGE_T = 0.16;
const spinDist = (r, dec) => (r >= dec ? SLOW * dec + (SPIN_V - SLOW) * dec / 2 + SPIN_V * (r - dec) : SLOW * r + (SPIN_V - SLOW) * r * r / (2 * dec));   // px still to scroll, r seconds before the stop
const spinSpeed = (r, dec) => (r >= dec ? SPIN_V : SLOW + (SPIN_V - SLOW) * r / dec);
function rollSched(g) {
  const m = g.m, mg = maskCell(g.grid, m), held = g.held, stops = STOP.slice(), dec = Array(5).fill(DECEL);
  let w3 = 0, w4 = 0;
  for (const l of m.ln) {
    const ids = CELLS[l].map(i => mg[i]), r3 = runOf(ids.slice(0, 3), m), r4 = runOf(ids.slice(0, 4), m);
    if (r3 && r3.n >= 3 && (V[r3.sym] || 0) > 0) w3 = 0.5; if (r4 && r4.n >= 4 && (V[r4.sym] || 0) > 0) w4 = 1;
  }
  let clv = 0; for (let i = 0; i < 15; i++) if (i % 5 < 4 && mg[i] === 'clover') clv++;
  if (clv >= 2) w4 = Math.max(w4, 0.7);
  if (held === 3) w3 = 0; if (held === 4) w4 = 0;
  stops[3] += w3; stops[4] += w3 + w4; dec[3] = DECEL + w3 * 0.8; dec[4] = DECEL + w4 * 0.8;
  if (held >= 0) stops[held] = 0;
  return {stops, dec, w: [0, 0, 0, w3, w4], stopEnd: +(Math.max(...stops) + LAND + 0.08).toFixed(3)};
}
function paySched(g) {
  const res = g.res, steps = [], order = res.wins.map((w, i) => i).sort((a, b) => res.wins[a].pts - res.wins[b].pts || a - b);
  let at = 0.2, run = 0, k = 0;
  for (const i of order) { run += res.wins[i].pts; steps.push({w: i, at: +at.toFixed(3), run, pts: res.wins[i].pts}); at += Math.max(0.3, 0.56 - 0.05 * k++); }
  if (res.free) { steps.push({free: res.free, at: +at.toFixed(3), run}); at += 0.55; }
  const settle = +(steps.length ? at : 0.35).toFixed(3);
  return {steps, settle, end: +(settle + SHOW).toFixed(3)};
}
function stopped(g, c) {   // all reels stopped: a window to nudge when a nudge would help, else the pay at once
  g.res = evalGrid(g.grid, g.m, g.spinNo); g.opt = bestNudge(g);
  if (g.nudgeLeft > 0 && g.opt) { g.ph = 2; g.auto = -1; g.spinT = -1; } else beginPay(g, c);
}
function beginPay(g, c) { g.res = evalGrid(g.grid, g.m, g.spinNo); g.ph = 3; g.payT = 0; g.applied = false; g.spinT = -1; g.pay = paySched(g); }
function apply(g) { g.score += g.res.total; g.applied = true; if (g.res.free) { g.left += g.res.free; g.n += g.res.free; } }
export function step(g, c, dt, rand) {
  if (g.over) return;
  g.t += dt; const d = dt * (g.ts === undefined ? 1 : g.ts); g.nudgeT += d;
  if (g.ph === 1) {
    g.spinT += d; if (!g.sch) g.sch = rollSched(g);
    if (g.spinT >= g.sch.stopEnd) { const rest = g.spinT - g.sch.stopEnd; stopped(g, c); if (g.ph === 3) g.payT = rest; }
  } else if (g.ph === 2) { if (g.auto >= 0) { g.auto -= d; if (g.auto <= 0) beginPay(g, c); } }
  else if (g.ph === 3) g.payT += d;
  if (g.ph === 3) {
    const pay = g.pay || (g.pay = paySched(g));
    if (!g.applied && g.payT >= pay.settle) apply(g);
    if (g.applied && g.payT >= pay.end) { if (g.left <= 0) g.over = true; else g.ph = 0; }
  }
}
export const bigAt = c => Math.max(10, cfg.big * (c.target || 0) / cfg.spins);   // a spin that pays this much gets the BIG WIN banner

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
export function warm(K) { for (const id in V) K.warmSprite('rl' + id, 16, 16, c => paintSym(K, c, id), true); K.warmSprite('rlclover', 16, 16, c => paintSym(K, c, 'clover'), true); K.warmText('small', '#ffd166', '0123456789+x~'); }
const ICONS = new Map();
export function iconUrl(K, id) {   // a symbol picture for the draft (a data url, cached)
  let u = ICONS.get(id); if (u) return u;
  const cv = document.createElement('canvas'); cv.width = cv.height = 16; paintSym(K, cv.getContext('2d'), id); ICONS.set(id, u = cv.toDataURL()); return u;
}
const GX = 15, GY = 14, CW = 22, CH = 22, RW = CW * 5, TL = 3, TR_ = GX + RW + 3, TH = 7, TW = 9;   // reels x 15-125, rows y 14-80; line tabs left (x 3) and right (x 128)
const LCOL = ['#ffd166', '#e0605a', '#5ee6f0', '#7ed957', '#b79ae0', '#ff8a3a', '#ff8fb8', '#5aa9e6', '#f4ecd8'];   // one colour per payline
export const inReels = (x, y) => x >= GX && x < GX + RW && y >= GY - 4 && y < GY + CH * 3 + 4;   // arcade-ui.js: a tap here picks a reel, even while the reels run
const cellXY = i => [GX + (i % 5) * CW, GY + (i / 5 | 0) * CH];
const cellC = i => { const [x, y] = cellXY(i); return [x + CW / 2, y + CH / 2]; };
const GEO = new Map();
function geoOf(m) {   // where each active line's tabs sit (up to 3 stacked in one row) and its lane
  const key = m.ln.join(); let G = GEO.get(key); if (G) return G;
  const sl = [0, 0, 0], sr = [0, 0, 0]; G = {};
  for (const l of m.ln) { const a = LINEDEF[l][0], b = LINEDEF[l][4]; G[l] = {ly: GY + a * CH + 1 + (sl[a]++) * TH, ry: GY + b * CH + 1 + (sr[b]++) * TH, off: (l % 5 - 2) * 2}; }
  GEO.set(key, G); return G;
}
function polyline(g2, K, l, G, col, thick) {
  const pts = [[TL + TW, G.ly + 3]]; for (let k = 0; k < 5; k++) pts.push([GX + k * CW + CW / 2, GY + LINEDEF[l][k] * CH + CH / 2 + G.off]); pts.push([TR_, G.ry + 3]);
  for (let i = 1; i < pts.length; i++) { K.line(g2, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], col); if (thick) K.line(g2, pts[i - 1][0], pts[i - 1][1] + 1, pts[i][0], pts[i][1] + 1, col); }
}
const stepAt = (pay, t) => { let k = -1; for (let i = 0; i < pay.steps.length && pay.steps[i].at <= t; i++) k = i; return k; };
const hash = (a, b, c) => { let h = (a * 374761393 + b * 668265263 + c * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };

// presentation: what happened since the last frame (reels stopping, lines paying) -> sounds, sparks, shake, the big win
export function juice(g, c, info, K) {
  const {fx, v} = info, sp = g.spinT, sch = g.sch, pay = g.pay;
  if (v.spin === undefined) { v.spin = g.spinNo; v.si = pay ? pay.steps.length : 0; v.stop = [1, 1, 1, 1, 1]; v.hint = 0; v.done = true; v.ph = g.ph; v.bigT = -9; }
  const shown = g.ph === 3 && !g.applied && pay && v.si > 0 ? pay.steps[Math.min(v.si, pay.steps.length) - 1].run : 0;
  fx.count('score', g.applied ? g.score : g.score + shown); K.hudTick(info, K, c.target);
  if (g.spinNo !== v.spin) { v.spin = g.spinNo; v.si = 0; v.stop = [0, 0, 0, 0, 0]; v.hint = 0; v.done = false; fx.count('run', 0, true); K.snd('click', 0.7, 0.7); K.snd('pp_arc_whir', 1, 1); fx.shake(0.1); v.whir2 = false; v.bigT = -9; }
  if (g.ph === 1 && sch) {
    for (let col = 0; col < 5; col++) if (!v.stop[col] && sp >= sch.stops[col] + 0.1) { v.stop[col] = 1; if (col !== g.held) { K.snd('pp_arc_clunk', 1, 0.9 + 0.07 * col); fx.shake(0.14); } }
    if (!v.whir2 && sp > 0.3 && sp < sch.stopEnd - 0.5) { v.whir2 = true; K.snd('pp_arc_whir', 1, 0.9); }
    for (let col = 3; col < 5; col++) if (sch.w[col] > 0 && sp > sch.stops[col] - sch.dec[col] && sp < sch.stops[col] && sp - v.hint > 0.09) { v.hint = sp; K.snd('pp_arc_tick', 1, 1.5 + 0.9 * (sp - (sch.stops[col] - sch.dec[col])) / sch.dec[col]); }   // anticipation ticks, faster and higher
  }
  if (v.ph !== g.ph) { if (g.ph === 2) { K.snd('pp_arc_tick', 1, 2.2); fx.flash(0.08); } v.ph = g.ph; }
  if (g.ph === 3 && pay) while (v.si < pay.steps.length && pay.steps[v.si].at <= g.payT) {
    const s = pay.steps[v.si], i = v.si; v.si++; fx.count('run', s.run);
    const cells = s.free ? g.res.clovers : g.res.wins[s.w].cells, [cx, cy] = cellC(cells[cells.length - 1]);
    K.snd(s.free ? 'pp_arc_goal' : 'pp_arc_ding', s.free ? 0.8 : 0.55, 1 + 0.08 * i); fx.burst(cx, cy, s.free ? 12 : 4, ['#ffffff', '#ffd166', '#e8872b'], {speed: 26, life: 0.35}); if (s.free) fx.shake(0.3);
  }
  if (g.applied && !v.done) { v.done = true; if (g.res && g.res.total >= bigAt(c)) { v.bigT = fx.t; fx.confetti(80, 100, 26); fx.hitstop(0.06); fx.shake(0.6); K.snd('pp_arc_goal', 1, 1); K.snd('pp_arc_stamp', 0.7, 1); } }
}
export function draw(g2, g, c, info, K) {
  const {R, T, TC, TR, C, E, line} = K, fx = info.fx, now = fx.t, v = info.v, m = g.m, G = geoOf(m), sch = g.sch, sp = g.spinT;
  const rolling = g.ph === 1 && sch && sp >= 0, pay = g.ph === 3 ? g.pay : null;
  const cur = pay ? stepAt(pay, g.payT) : -1, st = cur >= 0 ? pay.steps[cur] : null, win = st && st.w !== undefined ? g.res.wins[st.w] : null, age = st ? g.payT - st.at : 9;
  const box = (x, y, w, h, col) => { R(g2, col, x, y, w, 1); R(g2, col, x, y + h - 1, w, 1); R(g2, col, x, y, 1, h); R(g2, col, x + w - 1, y, 1, h); };
  K.hud(g2, info, K, Math.floor(fx.val('score', g.score)), c.target);
  for (let i = 0; i < g.n; i++) K.ball(g2, 154 - i * 8, 6, i < g.left ? C.ink : C.line);
  R(g2, C.bg2, GX, GY, RW, CH * 3);
  g2.globalAlpha = rolling ? 0.16 : 0.5; for (const l of m.ln) if (!win || win.l !== l) polyline(g2, K, l, G[l], LCOL[l], false); g2.globalAlpha = 1;
  if (win) polyline(g2, K, win.l, G[win.l], LCOL[win.l], true);
  const cellsLit = win ? new Set(win.cells) : null;
  for (let col = 0; col < 5; col++) {
    const x = GX + col * CW; let D = 0, fast = false;
    g2.save(); g2.beginPath(); g2.rect(x + 1, GY + 1, CW - 1, CH * 3 - 1); g2.clip();
    if (rolling && col !== g.held) { const stop = sch.stops[col], dec = sch.dec[col]; if (sp < stop) { D = SPIN_D + spinDist(stop - sp, dec); fast = spinSpeed(stop - sp, dec) > 300; } else if (sp < stop + LAND) D = SPIN_D * (1 - E.outBack((sp - stop) / LAND)); }
    if (g.nudgeReel === col && g.nudgeT < NUDGE_T) D -= g.nudgeDir * CH * (1 - E.outCubic(g.nudgeT / NUDGE_T));
    const k1 = 3 + Math.ceil(Math.max(0, D) / CH), strip = g.strips[col];
    for (let k = -1; k <= k1; k++) {
      const y = GY + k * CH - Math.round(D), cx = x + CW / 2, cy = y + CH / 2; if (y > GY + CH * 3 || y + CH < GY) continue;
      const id = strip[mod(g.pos[col] + k, strip.length)];
      if (k >= 0 && k <= 2) {
        const i = col + 5 * k, lit = cellsLit && cellsLit.has(i), s = lit && age < 0.14 ? 1.125 - 0.125 * E.outBack(age / 0.14) : 1;   // a cell that pays swells 2 px, then rests at exactly 1
        if (m.lock && i === CENTRE) { symbol(K, g2, id, cx, cy, 1, 1, {alpha: 0.35}); continue; }
        const bob = g.ph === 0 && g.applied && Math.sin(now * 1.8 + i * 0.7) > 0.5 ? -1 : 0;
        symbol(K, g2, id, cx, cy + bob, s, s, lit && age < 0.07 ? {flash: 0.8} : undefined);
      } else {
        if (fast) { symbol(K, g2, id, cx, cy - 7, 1, 1, {alpha: 0.25}); symbol(K, g2, id, cx, cy + 7, 1, 1, {alpha: 0.25}); }   // the streak: two ghost copies at 1:1 (the pixels are never stretched while the reels move)
        symbol(K, g2, id, cx, cy, 1, 1);
      }
    }
    g2.restore();
  }
  for (let i = 0; i <= 5; i++) R(g2, C.line, GX + i * CW, GY, 1, CH * 3 + 1);
  R(g2, C.line, GX, GY, RW + 1, 1); R(g2, C.line, GX, GY + CH * 3, RW + 1, 1);
  if (m.lock) { const [x, y] = cellXY(CENTRE); line(g2, x + 3, y + 3, x + CW - 3, y + CH - 3, C.red); line(g2, x + CW - 3, y + 3, x + 3, y + CH - 3, C.red); }
  if (win) {   // the paying line lights up: its cells framed in the line's colour, the helpers (Rain, Bee, Crow, Gem) in gold, the pay beside the right tab
    const col = LCOL[win.l], flash = age < 0.07 ? '#ffffff' : col;
    for (const i of win.cells) { const [x, y] = cellXY(i); box(x + 1, y + 1, CW - 1, CH - 1, flash); }
    for (const i of win.help) { const [x, y] = cellXY(i); box(x + 1, y + 1, CW - 1, CH - 1, C.gold); }
    T(g2, '+' + win.pts, TR_ + TW + 3, G[win.l].ry + 5, age < 0.07 ? '#fff' : col);
  } else if (st && st.free) for (const i of g.res.clovers) { const [x, y] = cellXY(i); box(x + 1, y + 1, CW - 1, CH - 1, C.green); }
  if (rolling && sch) for (let col = 3; col < 5; col++) if (sch.w[col] > 0 && sp > sch.stops[col] - sch.dec[col] && sp < sch.stops[col] + 0.1 && Math.floor(now * 14) % 2) {   // anticipation: the slowing reel flashes a gold frame
    const x = GX + col * CW; R(g2, C.gold, x, GY - 2, CW + 1, 2); R(g2, C.gold, x, GY + CH * 3 + 1, CW + 1, 2); R(g2, C.gold, x - 1, GY, 1, CH * 3 + 1); R(g2, C.gold, x + CW, GY, 1, CH * 3 + 1);
  }
  const hc = g.hold >= 0 ? g.hold : g.held >= 0 && g.ph !== 0 && !(g.ph === 3 && g.applied) ? g.held : -1;   // the reel picked for the hold, or the one just kept: a locked gold frame with a moving shine
  if (hc >= 0) {
    const x = GX + hc * CW, k = g.hold >= 0 ? C.gold : C.blue;
    R(g2, k, x, GY - 2, CW + 1, 2); R(g2, k, x, GY + CH * 3 + 1, CW + 1, 2); R(g2, k, x - 1, GY, 1, CH * 3 + 1); R(g2, k, x + CW, GY, 1, CH * 3 + 1);
    g2.save(); g2.beginPath(); g2.rect(x + 1, GY + 1, CW - 1, CH * 3 - 1); g2.clip(); g2.globalAlpha = 0.3;
    const sx = x + ((now * 46) % (CW * 3 + 16)) - 16; for (let w = 0; w < 3; w++) line(g2, sx + w, GY + CH * 3, sx + w + CW, GY, '#ffffff'); g2.restore(); g2.globalAlpha = 1;
  } else if (g.ph !== 1) {   // the picked reel: four corner marks
    const x = GX + g.sel * CW, a = Math.floor(now * 2.5) % 2 ? C.ink : C.dim;
    for (const [px, py, dx, dy] of [[x + 1, GY + 1, 1, 1], [x + CW - 1, GY + 1, -1, 1], [x + 1, GY + CH * 3 - 1, 1, -1], [x + CW - 1, GY + CH * 3 - 1, -1, -1]]) { R(g2, a, Math.min(px, px + 3 * dx), py, 4, 1); R(g2, a, px, Math.min(py, py + 3 * dy), 1, 4); }
  }
  if (g.opt && (g.ph === 2 || g.ph === 3)) {   // a nudge would pay more: a pulsing arrow at the reel (bright while you can still nudge)
    const x = GX + g.opt.reel * CW + CW / 2, up = g.opt.dir > 0, y0 = up ? GY - 3 : GY + CH * 3 + 3, a = g.ph === 2 ? (Math.floor(now * 5) % 2 ? C.gold : '#fff0b0') : C.dim;
    if (g.ph === 2 || (g.ph === 3 && !win)) for (let j = 0; j < 3; j++) R(g2, a, x - (2 - j), y0 + (up ? -j + 2 : j - 2), (2 - j) * 2 + 1, 1);
  }
  for (const l of m.ln) {   // the number tabs of the lines, at both edges of the reels
    const on = win && win.l === l, col = LCOL[l], dim = rolling || (win && !on);
    for (const [tx, ty] of [[TL, G[l].ly], [TR_, G[l].ry]]) { R(g2, on ? col : dim ? C.line : col, tx, ty, TW, TH); T(g2, String(l + 1), tx + 3, ty + 5, on ? C.bg2 : dim ? C.dim : C.bg2); }
  }
  if (g.ph === 0 && g.applied) {   // idle: a glass shine sweeps over the cells now and then
    const ph = (now % 4.2) / 0.8;
    if (ph < 1) { g2.save(); g2.beginPath(); g2.rect(GX + 1, GY + 1, RW - 1, CH * 3 - 1); g2.clip(); g2.globalAlpha = 0.16; const sx = GX - 30 + ph * (RW + 60); for (let w = 0; w < 4; w++) line(g2, sx + w, GY + CH * 3, sx + w + CH * 3, GY, '#ffffff'); g2.restore(); g2.globalAlpha = 1; }
  }
  // the lower part: one row of labels per fact, all the same small text with no shadow (the same style as the score line above)
  const px = 84, L = 4, big = fx.t - v.bigT < 1.5;
  T(g2, t('arcade.reels.spin', {n: Math.min(g.spinNo, g.n), max: g.n}), L, 90, C.ink);
  T(g2, g.hold >= 0 ? t('arcade.reels.hold_reel', {n: g.hold + 1}) : t('arcade.reels.hold', {n: g.holdLeft}), L, 99, g.hold >= 0 ? C.gold : g.holdLeft > 0 ? C.ink : C.dim);
  T(g2, t('arcade.reels.nudge', {n: g.nudgeLeft}), L, 108, g.ph === 2 && g.nudgeLeft > 0 ? (Math.floor(now * 5) % 2 ? C.gold : C.ink) : g.nudgeLeft > 0 ? C.ink : C.dim);
  const need = Math.max(0, c.target - Math.floor(fx.val('score', g.score)));
  T(g2, need ? t('arcade.ui.need', {n: need}) : t('arcade.ui.target_met'), L, 117, need ? C.ink : C.green);
  if (need && g.left > 0 && !big) T(g2, t('arcade.reels.per_spin', {n: Math.ceil(need / g.left)}), L + 8 + measure('small', t('arcade.ui.target_met')).w, 117, C.dim);
  if (!big) { T(g2, t('arcade.reels.bag', {n: g.bag.length}), px, 90, C.dim); T(g2, t('arcade.reels.lines', {n: m.ln.length}), px, 99, C.dim); }
  else {   // a big win: BIG WIN at 2 art px per font pixel (it slams in from 3x), the total under it
    const u = Math.min(1, (fx.t - v.bigT) / 0.25), sc = 3 - E.outBack(u), bw = t('arcade.reels.big_win'), w = measure('body', bw).w + 3;
    K.sprite(g2, 'bw', w, 11, cv => { drawText(cv, 'body', bw, 1, 9, '#120e22'); drawText(cv, 'body', bw, 0, 8, '#ffd166'); }, 120, 96, sc, sc);
  }
  if (g.res && (g.ph === 3 || (g.ph === 0 && g.applied))) {
    const run = Math.floor(fx.val('run', 0));
    if (g.res.total > 0 || cur >= 0) T(g2, '+' + run, px, big ? 117 : 110, g.applied ? C.gold : C.ink, 'body');
    else if (g.applied || g.payT > 0.2) T(g2, t(g.opt ? 'arcade.reels.near_miss' : 'arcade.reels.no_win'), px, 109, g.opt ? C.gold : C.dim, 'small');
    if (g.res.free && g.applied) T(g2, t('arcade.reels.free', {n: g.res.free}), px + 34, 110, C.green);
  } else if (g.ph === 2) T(g2, t('arcade.reels.nudge_or_pay'), px, 109, C.gold);
  if (c.bosses.length) TR(g2, c.bosses.map(b => bosses.find(x => x.id === b).name.toUpperCase()).join(' + '), 158, 117, C.red);
  if (g.m.day && g.spinNo === 0) T(g2, t('arcade.reels.first_x2'), px, 99, C.gold);
  if (g.m.dry) T(g2, t('arcade.reels.rain_dry'), px, 99, C.red);
}
