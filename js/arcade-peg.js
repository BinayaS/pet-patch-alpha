import {measure} from './font.js';
// Pebble Drop: the peg-board cabinet (see arcade.js for the cabinet interface and claude_ARCADE_DESIGN.md).
// A floor gives 5 pebbles. Move the dropper, drop one pebble at a time. A pebble is a circle that really falls: gravity, bounces off the pegs
// (restitution 0.55) and the walls, a small seeded spin so no drop repeats. act('drop') runs the WHOLE drop at once on a fixed 120 Hz step
// (deterministic, seeded) and records every position and every peg hit; the view plays that record back (g.pt is the playback clock, and
// g.ts the view's time scale for hit-stop and slow motion). A peg that was hit is gone for the rest of the floor. At the bottom the slot
// multiplies the pebble: score = sum of pebbles, added when the playback reaches the landing. The floor state `g` is plain JSON.
export const id = 'cab_drop', name = 'Pebble Drop', ready = true;
export const targets = [120, 180, 265, 400, 620, 950, 1780, 7200];   // retuned for the physics drop with tests/arcade-bots.mjs (new player 0.52, full meta 0.84)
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


const ROWS = 12, Y0 = 24, DY = 6, WALL = 63, SLOT = [3, 2, 1.5, 1, 1];
// physics (art pixels, seconds): fixed 120 Hz step, terminal speed so a pebble never skips a peg
const H = 1 / 120, GRAV = 700, VMAX = 280, RB = 2.0, REST = 0.55, KICK = 120, DROP_Y = 13, SLOT_Y = 96, SPAN = 61.5, MAXSTEPS = 120 * 7, MAG = 5, SETTLE = 0.15, FIN = 0.7;
export const GEO = {ROWS, Y0, DY, WALL, H, SLOT, RB, SLOT_Y, DROP_Y};
const rowX0 = i => (i % 2 ? -63 : -56), rowN = i => (i % 2 ? 10 : 9);
const offOf = (g, i, mt) => (g.mv ? 6 * Math.sin(mt * 1.3 + i * 0.9) : 0);
export const pegX = (g, i, j) => rowX0(i) + 14 * j + offOf(g, i, g.mt);
const pegR = k => (k === 1 ? 1.6 : 2.6);
const r1 = v => Math.round(v * 10) / 10;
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
  return {m, t: 0, mt: 0, mt0: 0, pt: 0, endT: 0, ts: 1, fin: 0, cd: 0, aim: 0, left: m.pebbles, n: 0, seeds: 0, score: 0, air: [], pegs, over: false,
    mv: c.bosses.includes('moving'), shrink: c.bosses.includes('shrink'), fog: c.bosses.includes('fog')};
}
export const score = g => g.score;
export const done = g => g.over && !(g.fin > 0);
export const busy = g => g.air.length > 0;

// ---------- the drop: the whole path, run at once and recorded ----------
// a peg is hit: points and the peg's own effect (the peg is gone). Records the hit with its time T (seconds since the drop).
function hit(g, b, i, j, px, py, k0, rand, T, bodies, st) {
  const m = g.m; let k = k0;
  if (b.gold && k === 1) { k = 2; b.gold = false; }
  let pts = 2 + m.heavy; b.hits++; g.pegs[i][j] = 0;
  const e = {t: T, i, j, k: k0, kk: k, x: r1(px), y: r1(py), n: b.hits, pts: 0, tot: 0, mul: 1, clr: []};
  if (k === 2) { pts += m.spark; b.mul++; if (m.chain && k0 === 2) b.gold = true; }
  else if (k === 3) {
    pts += m.dyn;
    for (let r = Math.max(0, i - m.reach); r <= Math.min(ROWS - 1, i + m.reach); r++) for (let q = 0; q < rowN(r); q++) {
      const w = g.pegs[r][q], qx = rowX0(r) + 14 * q + offOf(g, r, g.mt0 + T); if (!w || Math.abs(qx - px) > 14 * m.reach + 1) continue;
      g.pegs[r][q] = 0; pts += 2 + m.shrap; if (w === 2) b.mul++; e.clr.push([r, q, w, r1(qx), Y0 + DY * r]);
    }
  } else if (k === 4) { pts += m.bounce; if (b.bnc < 3) { b.bnc++; b.vy = -KICK; e.kick = true; } }
  else if (k === 5 && g.seeds < 3) { g.seeds++; g.left += m.seed; }
  if (m.combo && b.hits % 5 === 0) pts += 3;
  b.pts += pts; e.pts = pts; e.tot = b.pts; e.mul = b.mul; b.ev.push(e);
  if (m.split && !b.split) {
    b.split = true;
    const sd = b.vx >= 0 ? 1 : -1;
    bodies.push({t0: T, bs: st, x: b.x, y: b.y, vx: r1(-b.vx - sd * 9), vy: r1(b.vy * 0.8), pts: b.pts, mul: b.mul, hits: b.hits, bnc: 0, split: true, gold: b.gold, done: false, path: g.nopath ? [] : [r1(b.x), r1(b.y)], k: 1, ev: [], landT: 0, val: 0, slot: 0, paid: false});
  }
}
// one 120 Hz step of one pebble: gravity, walls, then the pegs near it (one hit per step)
function advance(g, b, T, rand, bodies, st) {
  const m = g.m;
  b.vy = Math.min(b.vy + GRAV * H, VMAX);
  if (m.magnet && b.y > 66) b.vx -= b.x * MAG * H;
  b.x += b.vx * H; b.y += b.vy * H;
  if (b.x < -SPAN) { b.x = -SPAN; b.vx = Math.abs(b.vx) * REST; } else if (b.x > SPAN) { b.x = SPAN; b.vx = -Math.abs(b.vx) * REST; }
  const r0 = Math.round((b.y - Y0) / DY);
  for (let i = Math.max(0, r0 - 1); i <= Math.min(ROWS - 1, r0 + 1); i++) {
    const py = Y0 + DY * i; if (Math.abs(b.y - py) > RB + 2.7) continue;
    const off = offOf(g, i, g.mt0 + T), jc = Math.round((b.x - off - rowX0(i)) / 14), n = rowN(i);
    for (let j = Math.max(0, jc - 1); j <= Math.min(n - 1, jc + 1); j++) {
      const k = g.pegs[i][j]; if (!k) continue;
      const px = rowX0(i) + 14 * j + off, dx = b.x - px, dy = b.y - py, rr = RB + pegR(k), d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2), nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1;
      b.x = px + nx * rr; b.y = py + ny * rr;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) { b.vx -= (1 + REST) * vn * nx; b.vy -= (1 + REST) * vn * ny; }
      const sp = (rand() - 0.5) * 18; b.vx += -ny * sp; b.vy += nx * sp;   // the small seeded spin: no two drops are alike
      if (Math.abs(b.vx) + Math.abs(b.vy) < 8) b.vx += (rand() - 0.5) * 30;   // never rests on a peg
      hit(g, b, i, j, px, py, k, rand, T, bodies, st);
      return;
    }
  }
}
function land(g, b) {
  const sx = clamp(Math.round(b.x / 14), -4, 4), m = g.m;
  let v = b.pts * b.mul * slotMul(g, Math.abs(sx)); if (m.overflow && b.pts >= 12) v *= 1.3;
  b.val = Math.round(v); b.slot = sx; b.done = true; b.landT = b.t0 + (b.k - 1) * H;
}
function runDrop(g, bodies, rand) {
  for (let st = 0; st <= MAXSTEPS; st++) {
    const T = st * H; let any = false;
    for (let q = 0; q < bodies.length; q++) {
      const b = bodies[q]; if (b.done) continue; any = true;
      if (T < b.t0 - 1e-9 || b.bs === st) continue;
      if (!b.k) { b.k = 1; if (!g.nopath) b.path.push(r1(b.x), r1(b.y)); continue; }
      advance(g, b, T, rand, bodies, st);
      b.k++; if (!g.nopath) b.path.push(r1(b.x), r1(b.y));
      if (b.y >= SLOT_Y) land(g, b);
    }
    if (!any) return;
  }
  for (const b of bodies) if (!b.done) { b.y = SLOT_Y; land(g, b); }
}
function launch(g, rand) {
  g.left--; g.n++; g.mt0 = g.mt; g.pt = 0;
  const mk = t0 => ({t0, bs: -1, x: g.aim, y: DROP_Y, vx: r1((rand() - 0.5) * 10), vy: 0, pts: 0, mul: 1, hits: 0, bnc: 0, split: false, gold: false, done: false, path: [], k: 0, ev: [], landT: 0, val: 0, slot: 0, paid: false});
  const bodies = [mk(0)]; if (g.m.echo && g.left === 0) bodies.push(mk(0.3));
  runDrop(g, bodies, rand);
  g.air = bodies; g.endT = Math.max(...bodies.map(b => b.landT));
}

export function act(g, c, what, arg, rand) {
  if (g.over) return false;
  if (what === 'aim' || what === 'point') { g.aim = clamp(Math.round(arg * 10) / 10, -WALL + 3, WALL - 3); return true; }   // arg: board x (the screen: a pointer on the board)
  if (what === 'move') { g.aim = clamp(Math.round((g.aim + arg * 90) * 10) / 10, -WALL + 3, WALL - 3); return true; }   // arg: seconds held x direction (the arrow buttons and keys)
  if (what === 'drop') {
    if (g.left <= 0 || g.air.length || g.cd > 0) return false;
    launch(g, rand); return true;
  }
  return false;
}

// the buttons under the screen: {id (the act() name), label, kind: '' | 'big' | 'go', hold: -1|1 (acts every frame while pressed), primary (Space/Enter), keys, disabled}
export const pad = g => [
  {id: 'move', label: '<', hold: -1, keys: ['arrowleft', 'a']},
  {id: 'drop', label: 'DROP', kind: 'big', primary: true, disabled: g.over || g.left <= 0 || g.air.length > 0 || g.cd > 0},
  {id: 'move', label: '>', hold: 1, keys: ['arrowright', 'd']},
];
// time passes: the playback clock g.pt (scaled by g.ts, the view's hit-stop / slow motion / fast-forward) lands each pebble's score
export function step(g, c, dt, rand) {
  if (g.over && !(g.fin > 0)) return;
  const ds = dt * (g.ts === undefined ? 1 : g.ts);
  g.t += dt; g.mt += ds; if (g.cd > 0) g.cd = Math.max(0, g.cd - ds);
  if (g.air.length) {
    g.pt += ds; let all = true;
    for (const b of g.air) { if (!b.paid && g.pt >= b.landT) { b.paid = true; g.score += b.val; } if (!b.paid) all = false; }
    if (all && g.pt >= g.endT + SETTLE) { g.air = []; g.cd = 0.05; }
  }
  if (g.over) g.fin = Math.max(0, g.fin - ds);
  else if (g.left <= 0 && !g.air.length) { g.over = true; g.fin = FIN; }
}
// what a pebble dropped at x would score now, without changing the floor (for bots and for the bot-driven tests)
export function simulate(g, x, rand) {
  const h = {m: g.m, mt: g.mt, mt0: g.mt, pt: 0, endT: 0, mv: g.mv, shrink: g.shrink, n: g.n, left: g.left, seeds: g.seeds, aim: x, nopath: true, score: 0, air: [], pegs: g.pegs.map(r => r.slice())};
  launch(h, rand); let v = 0; for (const b of h.air) v += b.val; return v;
}

// ---------- the view (160 x 120) ----------
const KCOL = {2: '#ffd166', 3: '#e0605a', 4: '#7ed957', 5: '#7fd0ff'}, KLIT = {2: '#fff0b0', 3: '#ff9a8f', 4: '#c4ff9f', 5: '#c8eeff'};
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24], GX = 80;   // the pitch of the n-th hit of one pebble, in semitones: a rising scale
const key = (i, j) => i * 16 + j;
const popKind = n => (n >= 40 ? 'orange' : n >= 15 ? 'gold' : n >= 6 ? 'green' : 'ink');
function bestSlot(g) { let b = 0, v = -1; for (let s = 0; s <= 4; s++) { const x = slotMul(g, s); if (x > v + 1e-9) { v = x; b = s; } } return b; }
// the ball's position at playback time pt (null before it starts), interpolated between the 120 Hz records
function posAt(b, pt) {
  const u = (pt - b.t0) / H; if (u < 0) return null;
  const n = b.path.length / 2 - 1, k = Math.min(u, n), i0 = Math.floor(k), i1 = Math.min(n, i0 + 1), f = k - i0, p = b.path;
  return [p[2 * i0] * (1 - f) + p[2 * i1] * f, p[2 * i0 + 1] * (1 - f) + p[2 * i1 + 1] * f];
}
// a hit's points show in the free margin beside the board (left or right, the side of the peg), level with the peg: never on the pegs
function marginPop(v, fx, hx, sy, txt, kind) {
  if (txt.length > 3) return;
  const mp = v.mp || (v.mp = [[], []]), side = hx < 0 ? 0 : 1;
  for (const s of [side, 1 - side]) {
    mp[s] = mp[s].filter(e => fx.t - e.t < 0.5);
    if (!mp[s].some(e => Math.abs(e.y - sy) < 7)) { mp[s].push({y: sy, t: fx.t}); fx.pop(s ? 152 : 7, sy + 3, txt, kind, false, {rise: 0, dur: 0.5}); return; }
  }
}
// presentation events: fires what happened in the playback since the last frame (sounds, bursts, pops, shake) and keeps the peg states
export function juice(g, c, info, K) {
  const {fx, v, dt} = info, pt = g.pt || 0;
  if (!v.hp) { v.hp = {}; v.order = 0; v.popQ = []; v.popT = 0; v.popI = 0; v.popGap = 0.035; v.slot = null; v.n = g.n; v.prev = g.air.length ? pt : 0; v.seen = new WeakSet(); for (const b of g.air) if (b.paid) v.seen.add(b); v.pend = {}; v.peb = 0; v.sway = 0; }
  if (v.n !== g.n) { v.n = g.n; v.prev = 0; v.slowed = false; v.peb = 0; }
  const prev = v.prev; v.prev = g.air.length ? pt : 0; v.sway += dt;
  fx.count('score', g.score); K.hudTick(info, K, c.target);
  const pend = {};
  for (const b of g.air) {
    for (const h of b.ev) {
      if (h.t > pt) { pend[key(h.i, h.j)] = h.k; for (const q of h.clr) pend[key(q[0], q[1])] = q[2]; continue; }
      if (h.t <= prev) continue;
      const sx = GX + h.x, sy = h.y, kk = h.kk, col = KCOL[kk] || '#cfc8e8', cols = ['#ffffff', KLIT[kk] || '#e8e2ff', col, '#6d4388'];
      v.hp[key(h.i, h.j)] = {t: 0, k: h.k, kk, order: v.order++, spring: h.kick ? 0 : -1};
      fx.burst(sx, sy, kk === 1 ? 3 : 5, cols, {speed: 26, life: 0.35});
      marginPop(v, fx, h.x, sy, '+' + h.pts, popKind(h.pts));
      K.snd(kk === 2 ? 'pp_arc_ding' : 'pp_arc_tick', kk === 2 ? 0.5 : 1, Math.pow(2, SCALE[Math.min(h.n - 1, SCALE.length - 1)] / 12));
      v.peb = h.tot * h.mul; fx.count('peb', v.peb);
      if (h.kick) { K.snd('pp_arc_clink', 1, 1.2); fx.ring(sx, sy, '#7ed957', 7, 0.25); }
      if (h.clr.length || kk === 3) {   // a bomb: a ring burst, a shake and every peg it clears lights up
        fx.ring(sx, sy, '#ff9a8f', 16, 0.35); fx.shake(0.55); fx.hitstop(0.05); K.snd('pp_arc_boom', 0.9, 1);
        for (const q of h.clr) { v.hp[key(q[0], q[1])] = {t: 0, k: q[2], kk: q[2], order: v.order++, spring: -1}; fx.burst(GX + q[3], q[4], 3, ['#ffffff', '#ff9a8f', '#e0605a'], {speed: 22, life: 0.3}); }
      }
    }
    if (b.paid && !v.seen.has(b)) {   // landed: the slot lights up with its multiplier, the pebble total counts up
      v.seen.add(b);
      const mul = slotMul(g, Math.abs(b.slot)), big = b.val >= 20, sx = GX + b.slot * 14;
      v.slot = {s: b.slot, t: 0, mul};
      fx.count('peb', b.val); v.peb = b.val; v.pebT = fx.t;
      fx.burst(sx, 97, big ? 12 : 6, ['#ffffff', '#ffd166', '#e8872b', '#6d4388'], {speed: 40, life: 0.5, up: true});
      if (big) { fx.confetti(sx, 94, 14); fx.hitstop(0.07); fx.shake(0.55); } else fx.shake(0.25);
      K.snd('pp_arc_land', 1, 1); K.snd('pp_arc_ding', big ? 0.9 : 0.5, 0.9 + 0.12 * Math.min(4, mul));
      if (g.air.every(a => a.paid)) {   // the last pebble of the drop: the lit pegs pop away in order
        v.popQ = Object.keys(v.hp).map(Number).sort((a, z) => v.hp[a].order - v.hp[z].order); v.popT = 0; v.popI = 0; v.popGap = Math.min(0.035, 0.4 / Math.max(1, v.popQ.length));
      }
    }
  }
  v.pend = pend;
  if (g.left <= 0 && !v.slowed) {   // the last pebble about to drop into the best slot: slow motion
    const live = g.air.filter(b => !b.paid);
    if (live.length === 1 && live[0].landT - pt < 0.32 && live[0].landT - pt > 0 && Math.abs(live[0].slot) === bestSlot(g) && slotMul(g, bestSlot(g)) > 1) { v.slowed = true; fx.slowmo(0.5, 0.4); }
  }
  for (const k in v.hp) v.hp[k].t += dt;
  if (v.popQ.length) {
    v.popT += dt;
    while (v.popQ.length && v.popT >= v.popI * v.popGap) {
      const k = v.popQ.shift(), h = v.hp[k]; delete v.hp[k]; v.popI++;
      if (h) { const i = Math.floor(k / 16), j = k % 16, px = GX + rowX0(i) + 14 * j + offOf(g, i, g.mt); fx.burst(px, Y0 + DY * i, 2, ['#ffffff', '#cfc8e8', '#6d4388'], {speed: 16, life: 0.25}); K.snd('pp_arc_tick', 0.6, 1.4 + 0.04 * v.popI); }
    }
  }
  if (v.slot) { v.slot.t += dt; if (v.slot.t > 0.6) v.slot = null; }
  if (!g.air.length && v.peb !== 0 && !v.slot) { v.peb = 0; fx.count('peb', 0, true); }
}
function pegDraw(K, g2, x, y, k, hp) {
  const {R, disc} = K;
  if (hp) {   // lit: the colour brightened, a pop (1.4 -> 1) and a white flash on the hit
    const age = hp.t, big = age < 0.18, white = age < 0.06;
    if (k === 1) { const c = white ? '#fff' : '#e2dcf6'; R(g2, c, x - 1, y, 3, 1); R(g2, c, x, y - 1, 1, 3); if (big) { R(g2, c, x - 2, y, 1, 1); R(g2, c, x + 2, y, 1, 1); R(g2, c, x, y - 2, 1, 1); R(g2, c, x, y + 2, 1, 1); } return; }
    if (hp.spring >= 0 && age < 0.3) { const sq = K.squash(age, 0.3, 0.45), w = Math.round(5 * sq[0]), h = Math.round(5 * sq[1]); R(g2, white ? '#fff' : KCOL[k], x - (w >> 1), y + 2 - h + (5 - h >> 1), w, h); R(g2, '#fff', x - (w >> 1) + 1, y + 2 - h + (5 - h >> 1) + 1, 2, 1); return; }
    disc(g2, white ? '#fff' : KCOL[k], x, y, big ? 3 : 2);
    if (!white) R(g2, KLIT[k], x - 1, y - 1, 2, 2);
    return;
  }
  if (k === 1) { R(g2, K.C.peg, x - 1, y, 3, 1); R(g2, K.C.peg, x, y - 1, 1, 3); return; }
  disc(g2, KCOL[k], x, y, 2); R(g2, k === 3 ? '#3a0d12' : '#fffa', x, y - 1, 1, 2);
}
export function draw(g2, g, c, info, K) {
  const {R, T, TC, TR, ball, C} = K, v = info.v, fx = info.fx, gx = GX, pt = g.pt || 0, hp = v.hp || {}, pend = v.pend || {}, now = fx.t;
  K.hud(g2, info, K, Math.floor(fx.val('score', g.score)), c.target);
  for (let i = 0; i < Math.min(9, g.left + g.air.length); i++) ball(g2, 154 - i * 8, 6, i < g.left ? C.ink : C.line);
  R(g2, C.line, gx - 65, 13, 1, 97); R(g2, C.line, gx + 64, 13, 1, 97);
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < rowN(i); j++) {
    const k0 = key(i, j), h = hp[k0], k = h ? h.k : pend[k0] || g.pegs[i][j]; if (!k) continue;
    const px = Math.round(gx + pegX(g, i, j)), py = Y0 + DY * i;
    pegDraw(K, g2, px, py, k, h);
    if (k > 1 && !h && Math.floor((now * 0.8 + (i * 7 + j * 3) * 0.37) % 1 * 10) === 0) { R(g2, '#fff', px + 2, py - 3, 1, 1); R(g2, '#ffffff88', px + 3, py - 3, 1, 1); }   // idle: the special pegs twinkle, each on its own beat
  }
  let pre = -9;   // anticipation: the slot under a pebble that is nearly down pulses before it lands
  for (const b of g.air) { if (b.paid) continue; const p = posAt(b, pt); if (p && p[1] > SLOT_Y - 20 && p[1] < SLOT_Y + 4) pre = Math.max(-4, Math.min(4, Math.round(p[0] / 14))); }
  for (let s = -4; s <= 4; s++) {   // the slots
    const a = gx + s * 14 - 7, val = slotMul(g, Math.abs(s)), hot = v.slot && v.slot.s === s ? v.slot : null, lit = hot ? 1 - hot.t / 0.5 : 0;
    R(g2, hot && lit > 0.5 ? C.gold : hot && lit > 0 ? '#8a6a2a' : val >= 3 ? '#5c4a1a' : val > 1 ? '#2c2a55' : C.bg2, a + 1, 96, 13, 14); R(g2, C.line, a, 96, 1, 14);
    if (pre === s && !hot) { g2.globalAlpha = 0.35 + 0.25 * Math.sin(now * 40); R(g2, C.gold, a + 1, 96, 13, 14); g2.globalAlpha = 1; }
    const lab = String(+val.toFixed(1)), pop = hot && hot.t < 0.3 && measure('body', lab).w <= 11;   // the number swells to the bigger font while it is hit, if it fits the slot
    if (!g.fog) TC(g2, lab, a + 7.5, pop ? 107 : 105, hot && lit > 0.5 ? '#3a2460' : val >= 3 ? C.gold : val > 1 ? C.ink : C.dim, pop ? 'body' : 'small');
  }
  R(g2, C.line, gx + 63, 96, 1, 14); R(g2, C.line, gx - 64, 110, 129, 1);
  if (g.fog) { g2.globalAlpha = 0.93; R(g2, C.bg, gx - 64, 62, 129, 48); g2.globalAlpha = 1; TC(g2, 'FOG', gx, 88, C.dim); }
  for (const b of g.air) {   // the pebbles: a short trail, the ball, then it drops into the slot
    const p = posAt(b, pt); if (!p || pt > b.landT + 0.1) continue;
    for (let k = 2; k >= 1; k--) { const q = posAt(b, pt - k * 0.03); if (q && pt - k * 0.03 > b.t0) { g2.globalAlpha = 0.28 / k; R(g2, C.ink, gx + q[0] - 1, q[1] - 2, 3, 3); g2.globalAlpha = 1; } }
    ball(g2, gx + Math.round(p[0]), Math.round(p[1]));
  }
  if (!g.over && g.left > 0) {   // the dropper: a cup (rows 11-16) that holds the waiting pebble where the drop starts
    const ax = gx + Math.round(g.aim);
    R(g2, C.gold, ax - 4, 11, 1, 6); R(g2, C.gold, ax + 4, 11, 1, 6); R(g2, C.gold, ax - 3, 16, 2, 1); R(g2, C.gold, ax + 2, 16, 2, 1);
    if (!g.air.length) {   // the pebble breathes: a 1 px bob and a glint that walks across it
      const bob = Math.sin(now * 2.4) > 0.2 ? 1 : 0; ball(g2, ax, 13 + bob);
      const gl = Math.floor(now * 2.5) % 5; if (gl < 3) R(g2, '#fff', ax - 1 + gl, 12 + bob + (gl === 1 ? 0 : 1), 1, 1);
      let hy = SLOT_Y - 2;
      for (let i = 0; i < ROWS; i++) for (let j = 0; j < rowN(i); j++) {
        const k = g.pegs[i][j]; if (!k) continue; const dx = g.aim - (rowX0(i) + 14 * j + offOf(g, i, g.mt)), rr = RB + pegR(k);
        if (Math.abs(dx) < rr) hy = Math.min(hy, Y0 + DY * i - Math.sqrt(rr * rr - dx * dx));
      }
      g2.globalAlpha = 0.5; const sh = Math.floor(now * 12) % 4; for (let y = 19 + sh; y < hy - 2; y += 4) R(g2, '#fff', ax, y, 1, 2); g2.globalAlpha = 1;   // the dots march down
      const rp = 1 + Math.floor(now * 4) % 2; R(g2, C.gold, ax - rp, Math.round(hy), 2 * rp + 1, 1); R(g2, C.gold, ax, Math.round(hy) - rp, 1, 2 * rp + 1);
    }
  }
  const pv = Math.floor(fx.val('peb', 0)), lab = measure('small', 'PEBBLE ').w;
  if (pv > 0) { T(g2, 'PEBBLE', 4, 118, C.dim); T(g2, pv, 4 + lab, 118, fx.t - (v.pebT || -9) < 0.15 ? '#fff' : C.gold); }
  if (c.bosses.length) TR(g2, c.bosses.map(b => bosses.find(x => x.id === b).name.toUpperCase()).join(' + '), 156, 118, C.red);
}
