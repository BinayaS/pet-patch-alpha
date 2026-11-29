import {measure} from './font.js';
import {t} from './text.js';
// Pebble Drop (rounds 4 and 6): an aim-and-shoot peg board. A launcher at the top centre turns toward the pointer; a click or the FIRE button shoots one
// pebble. It starts at the launcher speed at the aimed angle and falls with gravity, bouncing off pegs and walls. A peg that is hit lights up and
// stays (and stays solid) until the pebble leaves the bottom; then every lit peg pops away. Target pegs (acorn shaped) are the goal: a floor is won
// when every target peg is lit, and lost when the pebbles run out first. Each hit scores its points x a chain multiplier that grows with the
// hits of that shot. A basket slides along the bottom: a pebble that lands in it is a free pebble. When the last target is lit the basket goes
// and the bottom row becomes bonus slots for the pebble still falling. The score is not the goal: it pays chips (against the floor's par).
// Round 6: every floor starts with the same fresh count of pebbles (PEBBLES, +1 with Thrift) and nothing carries over. Skill gives free pebbles: the basket
// (3 a floor), and one shot that lights GIFT_T targets or scores GIFT_PTS points (2 a floor). Pebbles left when a floor is won count down into points
// (LEFTPTS each) and one chip for every 2 (bonusChips).
//
// act('fire', angle) runs the WHOLE shot at once on a fixed 120 Hz step (deterministic from (state, angle): no random numbers) and records every
// position and every peg hit; the view plays that record back (g.pt is the playback clock, g.ts the view's time scale for hit-stop and slow motion).
// The floor state `g` is plain JSON; g.v = 5 is the version of this board (an older saved board restarts as a new floor, see arcade.js stale()).
export const id = 'cab_drop', name = t('arcade.cab.cab_drop'), ready = true;
export const size = [320, 240];   // this cabinet's screen is drawn at twice the density of the others (arcade-ui.js sizes the canvas)
export const scoreWin = false;    // the score is not the goal: the engine asks won(g)
export const pay = [0, 0, 0.22, 0.4, 0.48, 0.57, 0.66, 0.75, 1.0];   // coins back as a multiple of the run cost by floors cleared (this cabinet's own table: a full clear pays 1.0x)
export const aimAt = true, tapFire = true;   // the pointer aims (act 'aimat'); a mouse click also fires
export const targets = [2200, 2600, 2700, 2900, 2600, 3100, 3300, 3000];   // the par score of each floor (chips are paid for beating it)
export const bonusChips = g => ((g.rem | 0) >> 1);   // the engine adds these to the floor's chips: 1 chip for every 2 pebbles left when the floor was won
export const packs = [1, 2, 3].map(n => t(`arcade.peg.pack.${n}`));
export const bosses = [
  {id: 'moving'},
  {id: 'shrink'},
  {id: 'fog'},
];
export const items = [
  {id: 'heavy', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'thrift', rar: 'common', pack: 0, kind: 'charm'},
  {id: 'paint', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'bounce3', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'bombsq', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'split', rar: 'rare', pack: 0, kind: 'charm'},
  {id: 'magnet', rar: 'rare', pack: 0, kind: 'charm'},
  {id: 'echo', rar: 'rare', pack: 0, kind: 'charm'},
  {id: 'bigtop', rar: 'legendary', pack: 0, kind: 'charm'},
  {id: 'combo', rar: 'common', pack: 1, kind: 'charm'},
  {id: 'spark', rar: 'common', pack: 1, kind: 'charm'},
  {id: 'chain', rar: 'rare', pack: 1, kind: 'charm'},
  {id: 'fuse', rar: 'common', pack: 2, kind: 'charm'},
  {id: 'bigbomb', rar: 'rare', pack: 2, kind: 'charm'},
  {id: 'shrap', rar: 'rare', pack: 2, kind: 'charm'},
  {id: 'wide', rar: 'common', pack: 3, kind: 'charm'},
  {id: 'seedling', rar: 'common', pack: 3, kind: 'charm'},
  {id: 'overflow', rar: 'rare', pack: 3, kind: 'charm'},
  {id: 'jackpot', rar: 'legendary', pack: 3, kind: 'charm'},
];
for (const o of bosses.concat(items)) { const k = `arcade.peg.${o.rar ? 'item' : 'boss'}.${o.id}`; o.name = t(k + '.name'); o.text = t(k + '.text'); }
export const kits = ['heavy', 'paint', 'bombsq'];
export const removable = () => [];   // no pieces to remove: the shop has no remove option here

// ---------- the board (art pixels of the 320 x 240 screen, seconds) ----------
const VER = 5, PX = 160, DY = 19, WL = 44, WR = 276, CEIL = 3;
export const TCOUNT = [4, 5, 8, 11, 14, 17, 20, 22];   // target pegs on floors 1-8 (+1 per Heat level; was 3,4,5,6,7,8,9,10: the pegs are all reachable now, so more are needed)
export const PEBBLES = 10;   // pebbles at the start of every floor (round 6: the same fresh count each floor; Thrift +1; was 16,16,10,5,4,3,4,3)
const HARD = [-9, -9, -9, 0, 2, 3, 3, 4];   // how much each floor prefers hard target pegs (negative: easy ones)
const SPREAD = [-1, -1, -1, 28, 44, 52, 56, 52];   // the least distance (art px) between two targets on floors 1-8: later floors spread them so one shot lights fewer; below 0 they gather round the easiest one
export const GIFT_T = 3, GIFT_PTS = 600, MAXGIFT = 2;   // one shot that lights this many targets, or scores this many points, gives a free pebble (at most 2 a floor)
export const LEFTPTS = 150, CLEARPTS = 100, CDG = 0.16;   // a won floor: 100 points, then every pebble left counts down into 150 points, one every 0.16 s (and 1 chip per 2)
// physics: a fixed 120 Hz step run as SUB sub-steps (a pebble never tunnels), a terminal speed
const H = 1 / 120, SUB = 2, GRAV = 1150, VMAX = 640, V0 = 460, RB = 3, REST = 0.6, WREST = 0.75, KICK = 360, MAXSTEPS = 120 * 16, SETTLE = 0.2, FIN = 1.1, AMAX = 1.5;   // was (no sub-steps) GRAV 900, VMAX 520, V0 380, REST 0.6, WREST 0.78, KICK 300, AMAX 1.25
const PIVX = 160, PIVY = 12, MUZ = 18, BY = 222, SLOT_Y = 226, EXIT = 246, SLOTN = 5, STUCK = 1, BSP = 50, MAXCATCH = 3;   // at most 3 free pebbles from the basket on one floor (a perfect player could otherwise chain them for ever)
const BL = 6, BRR = 2.6;   // a brick: a rounded bar, half length BL, half thickness BRR (a peg with a third number: its angle in steps of 22.5 degrees)
const PR = {1: 3.3, 2: 3.3, 3: 3.3, 4: 3.3, 5: 3.3, 6: 3.6};   // peg radii
const BASE = {1: 10, 2: 25, 3: 20, 4: 10, 5: 10, 6: 100};       // points of a hit before the chain multiplier
const SLOTV = [100, 250, 1000, 250, 100];
export const GEO = {PX, DY, WL, WR, H, BY, SLOT_Y, EXIT, SLOTN, V0};
const r1 = v => Math.round(v * 10) / 10;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const count = (list, id) => list.filter(x => x === id).length;
const offOf = (g, i, mt) => (g.mv ? 7 * Math.sin(mt * 1.3 + i * 0.9) : 0);
export const pegX = (g, n) => LAYS[g.lay].P[n][0] + offOf(g, LAYS[g.lay].B[n], g.mt);
export const pegY = (g, n) => LAYS[g.lay].P[n][1];
function mods(items, floor) {
  const n = id => count(items, id);
  return {heavy: n('heavy') * 5, pebbles: PEBBLES + n('thrift'), gold: 3 + 3 * n('paint'), bomb: 2 + n('bombsq'), bounce: n('bounce3') * 30, split: n('split') > 0, magnet: n('magnet') > 0,
    echo: n('echo') > 0, bigtop: n('bigtop') ? 100 : 0, combo: n('combo') > 0, spark: n('spark') ? 20 : 0, chain: n('chain') > 0, dyn: n('fuse') ? 60 : 0, reach: 1 + (n('bigbomb') ? 1 : 0),
    shrap: n('shrap') ? 20 : 0, wide: n('wide') ? 8 : 0, seed: 1 + (n('seedling') ? 1 : 0), seedN: 1 + (n('seedling') ? 1 : 0), overflow: n('overflow') > 0, jackpot: n('jackpot') > 0};
}
export const slotValue = (g, s) => (s === 2 && g.m.jackpot ? 2 : 1) * SLOTV[s] + g.m.bigtop;
export const slotOf = x => clamp(Math.floor((x - WL) / ((WR - WL) / SLOTN)), 0, SLOTN - 1);
export const basketHalf = g => 15 + g.m.wide - (g.shrink ? Math.min(8, g.n * 1.5) : 0);
export const basketX = (g, T) => { const R = WR - WL - 40, u = (((T * BSP) % (2 * R)) + 2 * R) % (2 * R); return WL + 20 + (u < R ? u : 2 * R - u); };

// ---------- the boards: one hand-made layout of pegs for each floor, in order (a peg is [x, y]; sorted by y so a shot only looks at the pegs near it) ----------
const qp = (x, y) => [Math.round(x * 2) / 2, Math.round(y * 2) / 2];
const line = (x0, y0, x1, y1, n) => Array.from({length: n}, (_, i) => qp(x0 + (x1 - x0) * i / (n - 1), y0 + (y1 - y0) * i / (n - 1)));
const arc = (cx, cy, r, a0, a1, n) => Array.from({length: n}, (_, i) => qp(cx + r * Math.cos(a0 + (a1 - a0) * i / (n - 1)), cy + r * Math.sin(a0 + (a1 - a0) * i / (n - 1))));
const PI = Math.PI;
const brick = (x, y, th) => [...qp(x, y), ((Math.round(th / (PI / 8)) % 8) + 8) % 8];   // th: the bar's direction, any angle
const bArc = (cx, cy, r, a0, a1, n) => Array.from({length: n}, (_, i) => { const a = a0 + (a1 - a0) * i / (n - 1); return brick(cx + r * Math.cos(a), cy + r * Math.sin(a), a + PI / 2); });
const bLine = (x0, y0, x1, y1, n) => Array.from({length: n}, (_, i) => brick(x0 + (x1 - x0) * i / (n - 1), y0 + (y1 - y0) * i / (n - 1), Math.atan2(y1 - y0, x1 - x0)));
const mir = pts => pts.map(q => q.length > 2 ? [320 - q[0], q[1], (8 - q[2]) % 8] : [320 - q[0], q[1]]);
const wave = (y0, amp, ph, n, bricks) => { const f = x => y0 + amp * Math.sin((x - 60) / 200 * PI * 3 + ph), d = x => Math.atan(amp * 3 * PI / 200 * Math.cos((x - 60) / 200 * PI * 3 + ph)); return Array.from({length: n}, (_, i) => { const x = 60 + 200 * i / (n - 1); return bricks ? brick(x, f(x), d(x)) : qp(x, f(x)); }); };
const spiral = () => { const o = []; let th = 0.6; while (th < 6 * PI) { const r = 12 + 70 * th / (6 * PI); o.push(qp(160 + r * Math.cos(th), 128 + r * Math.sin(th))); th += 21 / r; } return o; };
const eye = cx => [qp(cx, 90)].concat(arc(cx, 90, 16, 0, 2 * PI * 5 / 6, 6));
const crown = () => [qp(160, 92)].concat(arc(160, 92, 22, 0, 2 * PI * 6 / 7, 7), arc(160, 92, 46, 0, 2 * PI * 13 / 14, 14));
// eight themed boards, one per floor (round pegs and bricks): orchard, rings, arches, waves, funnel, smile, spiral, tree
const LAYOUTS = [
  ['orchard', [].concat(...[0, 1, 2, 3, 4].map(i => line(i % 2 ? 90 : 76, 66 + 28 * i, i % 2 ? 230 : 244, 66 + 28 * i, i % 2 ? 7 : 8)), [brick(112, 206, -PI / 8), brick(208, 206, PI / 8)])],
  ['rings', [qp(160, 125)].concat(arc(160, 125, 38, 0, 2 * PI * 9 / 10, 10), arc(160, 125, 66, 0, 2 * PI * 17 / 18, 18), bArc(160, 125, 88, 0.1, 0.1 + 2 * PI * 19 / 20, 20))],
  ['arches', [].concat(...[88, 160, 232].map(cx => arc(cx, 184, 28, PI, 2 * PI, 6)), bArc(160, 190, 100, 1.15 * PI, 1.85 * PI, 9), line(80, 62, 240, 62, 9), line(112, 130, 208, 130, 5))],
  ['waves', [].concat(wave(58, 9, 0, 13), wave(88, 9, 1.5, 9, true), wave(120, 9, 3, 13), wave(152, 9, 4.5, 9, true), wave(190, 9, 0.5, 13))],
  ['funnel', [].concat(...[0, 1, 2, 3, 4, 5, 6].map(i => line(160 - 13 * (6 - i), 64 + 22 * i, 160 + 13 * (6 - i), 64 + 22 * i, 7 - i)), bLine(60, 64, 136, 196, 7), mir(bLine(60, 64, 136, 196, 7)))],
  ['smile', [].concat(eye(118), eye(202), arc(160, 92, 52, 0.28 * PI, 0.72 * PI, 6), [qp(160, 112)], bArc(160, 92, 76, 0.18 * PI, 0.82 * PI, 9), bLine(92, 60, 138, 54, 3), mir(bLine(92, 60, 138, 54, 3)), arc(84, 150, 16, 0, 2 * PI * 5 / 6, 6), arc(236, 150, 16, 0, 2 * PI * 5 / 6, 6), line(104, 200, 216, 200, 8))],
  ['spiral', spiral()],
  ['tree', [].concat(crown(), line(160, 142, 160, 204, 5), bLine(148, 150, 92, 124, 3), mir(bLine(148, 150, 92, 124, 3)), bLine(148, 178, 100, 166, 2), mir(bLine(148, 178, 100, 166, 2)), line(64, 206, 256, 206, 9), arc(160, 92, 74, 0.9 * PI, 1.4 * PI, 5), arc(160, 92, 74, 1.6 * PI, 2.1 * PI, 5))],
];
// the shape tests: a round peg is a point, a brick a segment (UX, UY: its direction); near() puts the point of peg n nearest to (bx, by) into NR
const NR = [0, 0];
function near(Ly, n, ox, bx, by) {
  const q = Ly.P[n]; let cx = q[0] + ox, cy = q[1];
  if (q.length > 2) { const ux = Ly.UX[n], uy = Ly.UY[n], s = clamp((bx - cx) * ux + (by - cy) * uy, -BL, BL); cx += ux * s; cy += uy * s; }
  NR[0] = cx; NR[1] = cy;
}
const drift = (b, dt) => {   // move the pebble, bounce it off the walls and the ceiling
  b.x += b.vx * dt; b.y += b.vy * dt;
  if (b.x < WL + RB) { b.x = WL + RB; b.vx = Math.abs(b.vx) * WREST; } else if (b.x > WR - RB) { b.x = WR - RB; b.vx = -Math.abs(b.vx) * WREST; }
  if (b.y < CEIL + RB) { b.y = CEIL + RB; b.vy = Math.abs(b.vy) * WREST; }
};
// Every peg must be reachable by a DIRECT shot (every other peg gone): a bare pebble is flown at every aim (0.01 rad) and a peg stays only if at least 3 aims touch it, also with the
// peg shifted 7 px either way (the Moving boss slides the pegs). So whatever has popped, no peg is out of reach. Returns, per peg, the aims that touch it at each shift.
function reach(Ly) {
  const P = Ly.P, n = P.length, hit = P.map(() => [0, 0, 0]), last = new Int16Array(3 * n).fill(-9999);
  for (let a100 = -150; a100 <= 150; a100++) {
    const a = a100 / 100, b = {x: PIVX + Math.sin(a) * MUZ, y: PIVY + Math.cos(a) * MUZ, vx: V0 * Math.sin(a), vy: V0 * Math.cos(a)};
    for (let st = 0; st < 240 * 3 && b.y < EXIT; st++) {
      b.vy = Math.min(b.vy + GRAV * H / SUB, VMAX); drift(b, H / SUB);
      let lo = 0, hi = n; while (lo < hi) { const mid = (lo + hi) >> 1; if (P[mid][1] < b.y - 16) lo = mid + 1; else hi = mid; }
      for (let q = lo; q < n && P[q][1] <= b.y + 16; q++) for (let o = 0; o < 3; o++) {
        near(Ly, q, (o - 1) * 7, b.x, b.y); const rr = RB + (P[q].length > 2 ? BRR : 3.3) - 0.5;
        if ((b.x - NR[0]) ** 2 + (b.y - NR[1]) ** 2 < rr * rr && last[3 * q + o] !== a100) { last[3 * q + o] = a100; hit[q][o]++; }
      }
    }
  }
  return hit;
}
const shapes = P => ({P, UX: P.map(q => q.length > 2 ? Math.cos(q[2] * PI / 8) : 0), UY: P.map(q => q.length > 2 ? Math.sin(q[2] * PI / 8) : 0)});
const LAYS = LAYOUTS.map(([name, pts]) => {   // clip to the board, drop pegs that would touch another, sort by y, then drop what no direct shot reaches
  const C = [];
  for (const q of pts.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0])) if (q[0] >= 58 && q[0] <= 262 && q[1] >= 40 && q[1] <= 208 && C.every(o => Math.hypot(o[0] - q[0], o[1] - q[1]) > (o.length > 2 || q.length > 2 ? 13 : 15))) C.push(q);
  C.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const hit = reach(shapes(C)), P = C.filter((_, i) => Math.min(...hit[i]) >= 3), Ly = shapes(P);
  return {name: t(`arcade.peg.layout.${name}`), P, UX: Ly.UX, UY: Ly.UY, B: P.map(q => Math.round(q[1] / DY))};
});
export const layoutName = g => LAYS[g.lay].name;
export const layoutSizes = () => LAYS.map(l => l.P.length);
export const layoutPegs = () => LAYS.map(l => l.P);
function board(c, lay, nT) {   // a floor with every peg plain (kind 1); newFloor then picks the special pegs
  const m = mods(c.items, c.floor), n = LAYS[lay].P.length;
  return {v: VER, lay, m, t: 0, mt: 0, mt0: 0, bt: 0, bt0: 0, pt: 0, endT: 0, ts: 1, fin: 0, cd: 0, aim: 0, left: m.pebbles, n: 0, seeds: 0, catches: 0, gifts: 0, gf: 0, st: 0, sp: 0, rem: 0, cdt: 0, score: 0, tl: nT, tot: nT, won: false, wonT: -1, cb: 0, air: [], pegs: Array(n).fill(1), lit: Array(n).fill(0), over: false,
    mv: c.bosses.includes('moving'), shrink: c.bosses.includes('shrink'), fog: c.bosses.includes('fog')};
}
// How hard each round peg is to hit as a target: the number of aimed angles (a 0.025 rad grid) that light it on a full board (made once per layout; no random numbers).
// A floor leans towards easy or hard pegs by HARD. (Every peg of a layout is reachable by a direct shot: see reach().)
const REACH = [];
function reachOf(lay) {
  if (REACH[lay]) return REACH[lay];
  const g = board({floor: lay + 1, heat: 0, bosses: [], items: []}, lay, 1), n = g.pegs.length, out = Array(n).fill(0);
  for (let k = 0; k <= 120; k++) {
    const h = {...g, pegs: g.pegs.slice(), lit: g.lit.slice(), air: []}; shoot(h, aimOf(-1.5 + k * 0.025), false);
    for (const e of h.air[0].ev) if (!e.free) out[e.p]++;
  }
  const rank = out.map(v => out.filter(w => w > v).length / Math.max(1, n - 1));   // 0 = the easiest peg ... 1 = the hardest
  return (REACH[lay] = {cnt: out, hard: rank});
}
export function newFloor(c, rand) {
  const lay = (c.floor - 1) % LAYS.length, P = LAYS[lay].P, Ly = LAYS[lay], m = mods(c.items, c.floor), R = reachOf(lay), rnd = P.map((_, i) => i).filter(i => P[i].length < 3), n = rnd.length;
  const nT = Math.min(n - (m.gold + m.bomb + 3 + m.seedN) - 3, TCOUNT[Math.min(7, c.floor - 1)] + c.heat), w = HARD[Math.min(7, c.floor - 1)];
  const g = board(c, lay, nT);
  // the targets and the special pegs sit on round pegs only (a brick is always a plain peg): each floor leans easy (many aimed angles reach the peg) or hard (few do)
  const key = P.map((q, i) => rand() + w * R.hard[i]), all = rnd.slice().sort((a, z) => key[z] - key[a]), sp = SPREAD[Math.min(7, c.floor - 1)], pick = [];
  if (sp < 0) { const f = all[0]; all.sort((a, z) => Math.hypot(P[a][0] - P[f][0], P[a][1] - P[f][1]) - Math.hypot(P[z][0] - P[f][0], P[z][1] - P[f][1])); }   // an easy floor: the targets sit together round the easiest one
  for (const i of all) if (pick.length < nT && pick.every(j => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]) >= sp)) pick.push(i);   // best first, each at least `sp` from the others
  for (const i of all) if (pick.length < nT && !pick.includes(i)) pick.push(i);   // a crowded board: fill up without the spacing
  const rest = all.filter(i => !pick.includes(i));
  for (let k = rest.length - 1; k > 0; k--) { const j = Math.floor(rand() * (k + 1)); [rest[k], rest[j]] = [rest[j], rest[k]]; }
  const order = pick.concat(rest); let p = 0;
  for (const [kind, cnt] of [[6, nT], [2, m.gold], [3, m.bomb], [4, 3], [5, m.seedN]]) for (let k = 0; k < cnt && p < n; k++) g.pegs[order[p++]] = kind;
  return g;
}
export const stale = g => !g || g.v !== VER;   // a board saved by an older version (v4 = round 6: a fresh 10 pebbles, free pebbles for skill): arcade.js restarts the floor (no charge)
export const score = g => g.score;
export const won = g => !!g.won;
export const done = g => g.over && !(g.fin > 0);
export const busy = g => g.air.length > 0 || (g.over && g.won && g.fin > 0 && g.left > 0);   // a shot in the air, or the pebbles counting down

// ---------- one shot: the whole path, run at once and recorded ----------
const mk = (t0, a, rec) => ({t0, bs: -1, x: PIVX + Math.sin(a) * MUZ, y: PIVY + Math.cos(a) * MUZ, vx: V0 * Math.sin(a), vy: V0 * Math.cos(a), hits: 0, pts: 0, bnc: 0, split: false, gold: false, done: false, path: [], k: 0, ev: [], landT: 0, val: 0, bonus: 0, slot: -1, catch: false, paid: false, prog: t0, maxY: 0, chk: false, rec});
// a peg is lit: points x the chain, and the peg's own effect. The peg stays (solid, lit) until the shot is over.
function hit(g, b, p, px, py, k0, T, bodies, st) {
  const m = g.m; let k = k0;
  if (b.gold && k === 1) { k = 2; b.gold = false; }
  g.lit[p] = 1; b.hits++; b.prog = T;
  const e = {t: r1(T * 1000) / 1000, p, k: k0, kk: k, x: r1(px), y: r1(py), n: b.hits, pts: 0, tot: 0, mul: 1, clr: []};
  let base = BASE[k] + m.heavy;
  const lightT = () => { g.tl--; g.st++; if (g.tl === 0 && !g.won) { g.won = true; g.wonT = r1(T * 1000) / 1000; e.last = true; } };
  if (k === 6) lightT();
  if (k === 2) { base += m.spark; b.hits += 2; if (m.chain && k0 === 2) b.gold = true; }
  else if (k === 3) {
    base += m.dyn; const R = 24 + 16 * (m.reach - 1);
    const Ly = LAYS[g.lay], P = Ly.P;
    for (let q = 0; q < P.length; q++) {
      if (Math.abs(P[q][1] - py) > R) continue; const w = g.pegs[q]; if (!w || g.lit[q]) continue; const qx = P[q][0] + offOf(g, Ly.B[q], g.mt0 + T);
      if ((qx - px) ** 2 + (P[q][1] - py) ** 2 > R * R) continue;
      g.lit[q] = 1; base += 10 + m.shrap; if (w === 6) lightT(); e.clr.push([q, w, r1(qx), P[q][1]]);
    }
  } else if (k === 4) { base += m.bounce; if (b.bnc < 2) { b.bnc++; b.vy = -KICK; e.kick = true; } }
  else if (k === 5 && g.seeds < 3) { g.seeds++; g.left += m.seed; e.seed = m.seed; }
  const mul = 1 + 0.1 * Math.min(b.hits - 1, 40); let pts = Math.round(base * mul);
  if (m.combo && b.hits % 5 === 0) pts += 30;
  b.pts += pts; e.pts = pts; e.tot = b.pts; e.mul = r1(mul); b.ev.push(e); g.sp += pts;
  if (!g.gf && g.gifts < MAXGIFT && (g.st >= GIFT_T || g.sp >= GIFT_PTS)) { g.gf = 1; g.gifts++; g.left++; e.gift = 1; }   // a skilled shot: one free pebble (once a shot, twice a floor)
  if (m.split && !b.split && g.n % 3 === 0) {
    b.split = true; const sd = b.vx >= 0 ? 1 : -1;
    bodies.push({...mk(T, 0, b.rec), bs: st, x: b.x, y: b.y, vx: r1(-b.vx - sd * 30), vy: r1(b.vy * 0.8), pts: b.pts, hits: b.hits, split: true, gold: b.gold, path: [], prog: T});
  }
}
// gravity, walls, then the pegs near the pebble: returns the peg it bounced off (lit or not), or null
function collide(g, b, T, dt) {
  b.vy = Math.min(b.vy + GRAV * dt, VMAX);
  if (g.m.magnet && b.y > 150 && !g.won) b.vx += (basketX(g, g.bt0 + T) - b.x) * 0.9 * dt;
  drift(b, dt);
  if (b.y > b.maxY + 12) { b.maxY = b.y; b.prog = Math.max(b.prog, T); }
  const Ly = LAYS[g.lay], P = Ly.P, y0 = b.y - RB - 16;
  let lo = 0, hi = P.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (P[mid][1] < y0) lo = mid + 1; else hi = mid; }
  for (let n = lo; n < P.length && P[n][1] <= b.y + RB + 16; n++) {
    const k = g.pegs[n]; if (!k) continue;
    const ox = offOf(g, Ly.B[n], g.mt0 + T), br = P[n].length > 2; near(Ly, n, ox, b.x, b.y);
    const px = NR[0], py = NR[1], dx = b.x - px, dy = b.y - py, rr = RB + (br ? BRR : PR[k]), d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2), nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1;   // the surface normal (for a brick: from the nearest point of the bar)
    b.x = px + nx * rr; b.y = py + ny * rr;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= (1 + REST) * vn * nx; b.vy -= (1 + REST) * vn * ny;
      const j = ((n * 7 + b.k) % 5 - 2) * 0.015, cj = Math.cos(j), sj = Math.sin(j), vx = b.vx;   // a small spread (no random numbers: it follows the peg and the step) so a bounce is never a dead mirror
      b.vx = vx * cj - b.vy * sj; b.vy = vx * sj + b.vy * cj;
    }
    if (Math.abs(b.vx) + Math.abs(b.vy) < 12) b.vx += (n % 2 ? 1 : -1) * 25;   // never rests on a peg
    return {p: n, px: P[n][0] + ox, py, k};
  }
  return null;
}
// a pebble with no progress for 1 s: the lit pegs it touches clear early so it can fall
function unstick(g, b, T, e0) {
  let n = 0; const Ly = LAYS[g.lay], P = Ly.P;
  for (let p = 0; p < P.length; p++) {
    if (!g.lit[p] || !g.pegs[p] || Math.abs(b.y - P[p][1]) > 20) continue;
    const ox = offOf(g, Ly.B[p], g.mt0 + T); near(Ly, p, ox, b.x, b.y); const dx = b.x - NR[0], dy = b.y - NR[1];
    if (dx * dx + dy * dy < (RB + (P[p].length > 2 ? BRR : PR[g.pegs[p]]) + 4) ** 2) { b.ev.push({t: r1(T * 1000) / 1000, p, k: g.pegs[p], free: true, x: r1(P[p][0] + ox), y: P[p][1]}); g.pegs[p] = 0; g.lit[p] = 0; n++; }
  }
  if (!n) b.vx += (b.x < PX ? 1 : -1) * 40;
  b.prog = T;
}
function settle(g, b, T) {   // the basket, the bonus slots, the bottom edge
  if (!g.won && !b.chk && b.vy > 0 && b.y >= BY) {
    b.chk = true;
    if (g.catches < MAXCATCH && Math.abs(b.x - basketX(g, g.bt0 + T)) <= basketHalf(g)) { g.catches++; b.catch = true; b.done = true; b.landT = b.t0 + (b.k - 1) * H + 0.12; g.left++; return; }
  }
  if (g.won && b.y >= SLOT_Y) { b.slot = slotOf(b.x); b.bonus = slotValue(g, b.slot); b.done = true; b.landT = b.t0 + (b.k - 1) * H; return; }
  if (b.y >= EXIT) { b.done = true; b.landT = b.t0 + (b.k - 1) * H; }
}
function shoot(g, angle, rec) {
  const m = g.m;
  g.left--; g.n++; g.mt0 = g.mt; g.bt0 = g.bt; g.pt = 0; g.gf = 0; g.st = 0; g.sp = 0;
  const bodies = [mk(0, angle, rec)]; if (m.echo && g.left === 0) bodies.push(mk(0.3, angle > 0 ? angle - 0.09 : angle + 0.09, rec));
  for (let st = 0; st <= MAXSTEPS; st++) {
    const T = st * H; let any = false;
    for (let q = 0; q < bodies.length; q++) {
      const b = bodies[q]; if (b.done) continue; any = true;
      if (T < b.t0 - 1e-9 || b.bs === st) continue;
      if (!b.k) { b.k = 1; if (rec) b.path.push(r1(b.x), r1(b.y)); continue; }
      for (let u = 0; u < SUB; u++) { const c = collide(g, b, T, H / SUB); if (c && !g.lit[c.p]) hit(g, b, c.p, c.px, c.py, c.k, T, bodies, st); }
      b.k++; if (rec) b.path.push(r1(b.x), r1(b.y));
      settle(g, b, T);
      if (!b.done && T - b.prog > STUCK) unstick(g, b, T);
    }
    if (!any) break;
  }
  for (const b of bodies) {
    if (!b.done) { b.y = EXIT; b.done = true; b.landT = b.t0 + (b.k - 1) * H; }
    b.val = Math.round(b.pts * (m.overflow && b.pts >= 500 ? 1.3 : 1)) + b.bonus;
  }
  g.air = bodies; g.endT = Math.max(...bodies.map(b => b.landT)); if (g.won) { g.cb = CLEARPTS; g.rem = g.left; }
}
const aimOf = v => r1(clamp(v, -AMAX, AMAX) * 100) / 100;
export function act(g, c, what, arg, rand) {
  if (g.over) return false;
  if (what === 'aim') { g.aim = aimOf(arg); return true; }   // arg: the angle in radians from straight down
  if (what === 'aimat') { g.aim = aimOf(Math.atan2(arg[0] - PIVX, Math.max(8, arg[1] - PIVY))); return true; }   // arg: [x, y] on the board
  if (what === 'move') { g.aim = aimOf(g.aim + arg * 1.2); return true; }   // arg: seconds held x direction
  if (what === 'fire') {
    if (g.left <= 0 || g.air.length || g.cd > 0) return false;
    if (Number.isFinite(arg)) g.aim = aimOf(arg);
    shoot(g, g.aim, true); return true;
  }
  return false;
}
// the buttons under the screen: {id (the act() name), label, kind: '' | 'big' | 'go', hold: -1|1 (acts every frame while pressed), primary (Space/Enter), keys, disabled}
export const pad = g => [
  {id: 'move', label: '<', hold: -1, keys: ['arrowleft', 'a']},
  {id: 'fire', label: t('arcade.peg.pad.fire'), kind: 'big', primary: true, disabled: g.over || g.left <= 0 || g.air.length > 0 || g.cd > 0},
  {id: 'move', label: '>', hold: 1, keys: ['arrowright', 'd']},
];
// time passes: the playback clock g.pt (scaled by g.ts, the view's hit-stop / slow motion / fast-forward) pays each pebble when it lands
export function step(g, c, dt, rand) {
  if (g.over && !(g.fin > 0)) return;
  const ds = dt * (g.ts === undefined ? 1 : g.ts);
  g.t += dt; g.mt += ds; if (g.cd > 0) g.cd = Math.max(0, g.cd - ds);
  if (g.air.length) {
    g.pt += ds; g.bt = g.bt0 + g.pt; let all = true;
    for (const b of g.air) { if (!b.paid && g.pt >= b.landT) { b.paid = true; g.score += b.val; } if (!b.paid) all = false; }
    if (all && g.pt >= g.endT + SETTLE) {
      if (g.cb) { g.score += g.cb; g.cb = 0; }
      for (let p = 0; p < g.pegs.length; p++) if (g.lit[p]) { g.pegs[p] = 0; g.lit[p] = 0; }   // the lit pegs pop away
      g.air = []; g.cd = 0.05; rescue(g);
    }
  } else g.bt += ds;
  if (g.over) {
    g.fin = Math.max(0, g.fin - ds);
    if (g.won && g.left > 0) {   // the pebbles left count down into points, one every CDG s after a short hold
      g.cdt += ds; while (g.cdt >= CDG && g.left > 0) { g.cdt -= CDG; g.left--; g.score += LEFTPTS; }
      if (!(g.fin > 0) && g.left > 0) { g.score += LEFTPTS * g.left; g.left = 0; }
    }
  } else if (!g.air.length && (g.won || g.left <= 0)) { g.over = true; g.fin = g.won ? 1 + CDG * g.left : FIN; g.cdt = -0.5; }
}
// Safety net: every peg is reachable by a direct shot, so this should never fire. If, with 1 or 2 targets left, no aimed angle lights any of them on the board as it is now,
// the first of those targets counts as lit (a free hit) so the floor can never be stuck.
function rescue(g) {
  if (g.over || g.tl < 1 || g.tl > 2 || g.left < 1) return;
  for (let k = -75; k <= 75; k++) if (simulate(g, k * 0.02).tl > 0) return;
  const p = g.pegs.indexOf(6); if (p < 0) return;
  g.pegs[p] = 1; g.tl--; g.st++; if (g.tl === 0) { g.won = true; g.wonT = 0; g.cb = CLEARPTS; g.rem = g.left; }
}
// what a shot at this angle would do now, without changing the floor (for bots and tests): {tl: targets lit, pts, won, left}
export function simulate(g, angle) {
  const h = {...g, pegs: g.pegs.slice(), lit: g.lit.slice(), air: [], aim: angle}, tl0 = g.tl;
  shoot(h, aimOf(angle), false);
  let pts = 0; for (const b of h.air) pts += b.val;
  return {tl: tl0 - h.tl, pts: pts + (h.won ? h.cb + h.left * LEFTPTS : 0), won: h.won, left: h.left};
}
// ---------- the view (320 x 240) ----------
// pegs: 1 blue, 2 gold, 3 bomb, 4 bounce, 5 seed, 6 target (an acorn). Palettes: rim, dark, mid, light, spark.
const PAL = {
  1: ['#1d2a55', '#35549c', '#5a85d6', '#8fb4f0', '#e8f2ff'], 2: ['#6a4a05', '#c08a12', '#f2b83a', '#ffd98a', '#fff8d8'], 3: ['#3a0d12', '#a02a30', '#e0605a', '#ff9a8f', '#ffe0da'],
  4: ['#14401a', '#3f8f3a', '#7ed957', '#c4ff9f', '#f0ffe0'], 5: ['#123e5a', '#3f8fb8', '#7fd0ff', '#c8eeff', '#ffffff'],
};
const LITC = ['#ffffff', '#cfe0ff', '#f4f8ff', '#ffffff', '#ffffff'];
const GLOW = {1: '#8fb4f0', 2: '#ffd166', 3: '#ff8a7a', 4: '#9fff7a', 5: '#9fe0ff', 6: '#ffb347'};
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];   // the pitch of the n-th hit of one pebble, in semitones: a rising scale
const dot = (c, x, y, col) => { c.fillStyle = col; c.fillRect(x, y, 1, 1); };
function discSprite(c, pal, lit) {   // a 7 x 7 shaded round peg with a 1 px highlight (lit: pale, with a ring round it)
  for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
    const dx = x - 3, dy = y - 3, d = Math.hypot(dx, dy); if (d > 3.45) continue;
    const l = (-dx * 0.55 - dy * 0.75) / 3.4;
    dot(c, x + 1, y + 1, d > 2.7 ? pal[0] : lit ? (l > 0.3 ? '#ffffff' : '#dce8ff') : l > 0.5 ? pal[3] : l > -0.05 ? pal[2] : pal[1]);
  }
  dot(c, 3, 3, lit ? '#ffffff' : pal[4]);
  if (lit) { for (const [x, y] of [[4, 0], [3, 0], [5, 0], [4, 8], [3, 8], [5, 8], [0, 4], [0, 3], [0, 5], [8, 4], [8, 3], [8, 5]]) dot(c, x, y, '#ffffff'); }
}
function brickSprite(c, k, lit) {   // a 19 x 19 shaded bar (a rounded rod, half length BL) at angle k x 22.5 degrees: its own pixel drawing for each angle, never a rotated sprite
  const th = k * PI / 8, ux = Math.cos(th), uy = Math.sin(th), pal = PAL[1];
  for (let y = 0; y < 19; y++) for (let x = 0; x < 19; x++) {
    const dx = x + 0.5 - 9.5, dy = y + 0.5 - 9.5, s = clamp(dx * ux + dy * uy, -BL, BL), ex = dx - ux * s, ey = dy - uy * s, d = Math.hypot(ex, ey); if (d > BRR + 0.45) continue;
    const l = (-ex * 0.55 - ey * 0.75) / (BRR + 0.4);
    dot(c, x, y, d > BRR - 0.55 ? (lit ? '#ffffff' : pal[0]) : lit ? (l > 0.2 ? '#ffffff' : '#dce8ff') : l > 0.35 ? pal[3] : l > -0.2 ? pal[2] : pal[1]);
  }
}
function markSprite(c, k, lit) {   // the small mark that tells a special peg apart
  const m = lit ? '#ffffff' : '#fff';
  if (k === 2) { dot(c, 4, 3, m); dot(c, 3, 4, m); dot(c, 5, 4, m); dot(c, 4, 5, m); dot(c, 4, 4, '#fff8d8'); }
  else if (k === 3) { dot(c, 4, 4, '#3a0d12'); dot(c, 3, 4, '#3a0d12'); dot(c, 4, 5, '#3a0d12'); dot(c, 5, 2, '#ffd166'); dot(c, 4, 1, '#ff8a3c'); }
  else if (k === 4) { dot(c, 4, 3, '#14401a'); dot(c, 3, 4, '#14401a'); dot(c, 5, 4, '#14401a'); dot(c, 4, 5, '#14401a'); }
  else if (k === 5) { dot(c, 4, 3, '#123e5a'); dot(c, 3, 4, '#123e5a'); dot(c, 5, 4, '#123e5a'); dot(c, 4, 5, '#123e5a'); dot(c, 4, 4, '#ffffff'); }
}
const ACORN = ['...s...', '.ooooo.', 'occCCco', 'ocCcccd', '.ooooo.', '.obBBbo', 'obBbbdo', 'obbbddo', '.obddo.', '..ooo..'];
const ACOL = {o: '#4a1f0c', c: '#b3622c', C: '#e09a52', d: '#d4561e', b: '#ff8a3c', B: '#ffc07a', s: '#7a4a1c'}, ALIT = {o: '#ffffff', c: '#ffd166', C: '#fff6c0', d: '#ffe08a', b: '#fff0a8', B: '#ffffff', s: '#fff6c0'};
function acornSprite(c, lit) { const col = lit ? ALIT : ACOL; ACORN.forEach((row, y) => { for (let x = 0; x < 7; x++) if (row[x] !== '.') dot(c, x + 1, y + 1, col[row[x]]); }); if (lit) for (const [x, y] of [[3, 0], [4, 0], [0, 5], [0, 6], [8, 5], [8, 6], [4, 11], [5, 11]]) dot(c, x, y, '#ffffff'); }
function pebbleSprite(c) {   // 6 x 6, shaded with a 1 px highlight
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
    if ((x === 0 || x === 5) && (y === 0 || y === 5)) continue;
    const dx = x - 2.5, dy = y - 2.5, l = (-dx * 0.6 - dy * 0.8) / 3;
    dot(c, x, y, l > 0.45 ? '#ffffff' : l > 0 ? '#e8e0f5' : l > -0.4 ? '#b9acd8' : '#8a7cb0');
  }
  dot(c, 1, 1, '#ffffff');
}
const LA = 15;   // launcher frames: 15 angles, each its own pixel drawing (a sprite is never rotated)
function barrelSprite(c, a) {   // 56 x 44, the pivot at (28, 12): a steel cannon barrel with a brass breech band and a wide brass mouth the pebble sits in
  const s = Math.sin(a), co = Math.cos(a);
  for (let y = 0; y < 44; y++) for (let x = 0; x < 56; x++) {
    const dx = x - 28 + 0.5, dy = y - 12 + 0.5, al = dx * s + dy * co, pe = dx * co - dy * s;
    if (al < 1 || al > 22.5) continue;
    const w = al < 12.5 ? 4 + 0.07 * al : al < 14 ? 5.1 : 6.3;   // the barrel, a step, then the flared mouth
    if (Math.abs(pe) > w) continue;
    const t = pe / w, edge = Math.abs(pe) > w - 1, mouth = al >= 14;
    if (mouth && al > 15 && Math.abs(pe) < w - 1.9) { dot(c, x, y, '#1a1538'); continue; }   // the hollow of the mouth
    if (edge) { dot(c, x, y, '#1d2140'); continue; }
    if (mouth || (al > 2 && al < 5)) { dot(c, x, y, t < -0.4 ? '#ffe9a0' : t < 0.35 ? '#e0b248' : '#a8761a'); continue; }   // brass bands
    dot(c, x, y, t < -0.5 ? '#c4d0f0' : t < 0.1 ? '#9aa6d0' : t < 0.55 ? '#6f7aa3' : '#4a5278');
  }
}
function baseSprite(c) {   // the mount: a plate on the ceiling, a neck and the round hub the barrel turns on: 30 x 20, the hub centre at (15, 12)
  for (let y = 0; y < 20; y++) for (let x = 0; x < 30; x++) {
    const dx = x - 14.5, dy = y - 11.5, d = Math.hypot(dx, dy);
    if (y < 6 && x >= 2 && x < 28) { dot(c, x, y, y === 0 || x === 2 || x === 27 || y === 5 ? '#1d2140' : y === 1 ? '#c4d0f0' : y < 4 ? '#8f9bc8' : '#5b6590'); continue; }
    if (y >= 6 && y < 10 && Math.abs(dx) < 8 - (y - 6) * 0.5 && d > 6.2) { dot(c, x, y, Math.abs(dx) > 6.5 ? '#1d2140' : dx < 0 ? '#8f9bc8' : '#5b6590'); continue; }
    if (d > 6.4) continue;
    const l = (-dx * 0.5 - dy * 0.85) / 6; dot(c, x, y, d > 5.4 ? '#1d2140' : d > 3.6 ? (l > 0.2 ? '#c4d0f0' : l > -0.3 ? '#8f9bc8' : '#5b6590') : l > 0.1 ? '#ffe9a0' : '#e0b248');
  }
  dot(c, 14, 11, '#7a5418'); dot(c, 15, 11, '#7a5418'); dot(c, 14, 12, '#7a5418'); dot(c, 15, 12, '#7a5418');
  for (const x of [5, 24]) dot(c, x, 3, '#1d2140');
}
function basketSprite(c, w) {   // a woven basket: a rim, a weave and a shaded belly
  const h = 16;
  for (let y = 0; y < h; y++) {
    const inset = y < 3 ? 0 : Math.floor((y - 3) * 0.28), x0 = inset, x1 = w - inset;
    for (let x = x0; x < x1; x++) {
      let col;
      if (y < 2) col = y === 0 ? '#ffe9a0' : '#e0b248'; else if (y === 2) col = '#7a5418';
      else { const wv = ((x >> 1) + (y >> 1)) % 2; col = x < x0 + 2 ? '#c99a3a' : x > x1 - 3 ? '#6a4414' : wv ? '#b98a2a' : '#8f6a1e'; if (y === h - 1) col = '#4a2f0c'; }
      dot(c, x, y, col);
    }
    dot(c, x0, y, '#3a2410'); dot(c, x1 - 1, y, '#3a2410');
  }
}
function bgSprite(c) {   // the whole static back of the cabinet screen: panels, walls, the board
  c.fillStyle = '#120e22'; c.fillRect(0, 0, 320, 240);
  for (let y = 0; y < 240; y++) { c.fillStyle = y % 2 ? '#181330' : '#161129'; c.fillRect(WL, y, WR - WL, 1); }
  for (let y = 0; y < 240; y += 6) for (let x = WL + (y % 12 ? 3 : 0); x < WR; x += 6) dot(c, x, y, '#1d1838');
  for (const x0 of [WL - 4, WR]) {
    c.fillStyle = '#4b2a63'; c.fillRect(x0, 0, 4, 240);
    c.fillStyle = '#6d4388'; c.fillRect(x0 === WL - 4 ? x0 : x0 + 3, 0, 1, 240); c.fillStyle = '#35194a'; c.fillRect(x0 === WL - 4 ? x0 + 3 : x0, 0, 1, 240);
    for (let y = 4; y < 240; y += 8) { c.fillStyle = '#35194a'; c.fillRect(x0, y, 4, 1); }
  }
  c.fillStyle = '#4b2a63'; c.fillRect(WL - 4, 0, WR - WL + 8, 3); c.fillStyle = '#6d4388'; c.fillRect(WL - 4, 0, WR - WL + 8, 1);
  for (const [x0, x1] of [[0, WL - 4], [WR + 4, 320]]) { c.fillStyle = '#0d0a1a'; c.fillRect(x0, 0, x1 - x0, 240); c.fillStyle = '#241431'; c.fillRect(x0 + 1, 1, x1 - x0 - 2, 238); }
  c.fillStyle = '#0d0a1a'; c.fillRect(0, 236, 320, 4);
}
function glowSprite(c, col) { const g = c.createRadialGradient(10, 10, 1, 10, 10, 10); g.addColorStop(0, col + 'cc'); g.addColorStop(1, col + '00'); c.fillStyle = g; c.fillRect(0, 0, 20, 20); }

// the pitch of the next hit: the chain count n rises up the scale
function bestPitch(n) { return Math.pow(2, SCALE[Math.min(Math.max(1, n) - 1, SCALE.length - 1)] / 12); }
// the ball's position at playback time pt (null before it starts), interpolated between the 120 Hz records
function posAt(b, pt, o) {
  const u = (pt - b.t0) / H; if (u < 0 || !b.path.length) return null;
  const n = b.path.length / 2 - 1, k = Math.min(u, n), i0 = Math.floor(k), i1 = Math.min(n, i0 + 1), f = k - i0, p = b.path;
  o[0] = p[2 * i0] * (1 - f) + p[2 * i1] * f; o[1] = p[2 * i0 + 1] * (1 - f) + p[2 * i1 + 1] * f; return o;
}
const FILLG = 0.045, FILLT = FILLG * 13, LP = 3;   // a new floor fills its pebble dots one by one every 0.045 s; LP: the left edge of the side panel
const dotX = q => LP + 3 + (q % 4) * 9, dotY = q => 43 + Math.floor(q / 4) * 9;   // where the q-th pebble dot of the PEBBLE panel is drawn
const PA = [0, 0], PB = [0, 0];   // scratch positions for draw()
// the numbers shown in the side panels, or in the DOM strip on a small phone screen: they follow the playback, not the finished shot
export function hud(g, c, info) {
  const v = info.v, fx = info.fx;
  const pt = g.pt || 0, slots = g.won && (!g.air.length || pt >= g.wonT) || g.over && g.won;   // the bonus slot values and the boss tags are here too, for the DOM strip
  if (slots && !v.slotArr) v.slotArr = Array.from({length: SLOTN}, (_, s) => slotValue(g, s));   // the same for the whole floor: made once
  if (!v.bossArr) v.bossArr = c.bosses.map(b => BOSSTAG[b]);
  const h = v.hudObj || (v.hudObj = {});
  h.score = Math.floor(fx.val('score', g.score)); h.left = v.left === undefined ? g.left : v.left; if (v.fillT < FILLT) h.left = Math.min(h.left, Math.floor(v.fillT / FILLG)); h.tl = v.tl === undefined ? g.tl : v.tl; h.chain = v.chain || 0; h.mul = v.cmul || 1; h.shot = Math.floor(fx.val('peb', 0));
  h.slots = slots ? v.slotArr : null; h.bosses = v.bossArr; return h;
}
// pops: a hit's points show in a side panel below its text; never on the pegs
function sidePop(v, fx, hx, sy, txt, kind) {
  const mp = v.mp || (v.mp = [[], []]), side = hx < PX ? 0 : 1;
  for (const s of [side, 1 - side]) {
    mp[s] = mp[s].filter(e => fx.t - e.t < 0.55);
    const y = Math.max(sy, 150);
    if (!mp[s].some(e => Math.abs(e.y - y) < 8)) { mp[s].push({y, t: fx.t}); fx.pop(s ? 300 : 20, y, txt, kind, false, {rise: 0, dur: 0.55}); return; }
  }
}
// presentation events: fires what happened in the playback since the last frame (sounds, bursts, pops, shake) and keeps the peg states
export function juice(g, c, info, K) {
  const {fx, v, dt} = info, pt = g.pt || 0;
  if (v.gid !== g) { for (const k in v) delete v[k]; v.gid = g; }   // the view's numbers belong to one floor: a new floor never shows the last floor's count
  v.dom = !!info.dom;
  if (!v.hp) {
    v.fillT = g.n === 0 && !g.air.length ? 0 : 99; v.fillN = 0; v.cd = 0; v.ll = g.left;
    v.hp = {}; v.order = 0; v.popQ = []; v.popT = 0; v.popI = 0; v.popGap = 0.04; v.n = g.n; v.prev = g.air.length ? pt : 0; v.seen = new WeakSet(); for (const b of g.air) if (b.paid) v.seen.add(b);
    v.pend = {}; v.peb = 0; v.slot = null; v.slowed = false; v.chain = 0; v.cmul = 1;
    for (let p = 0; p < g.pegs.length; p++) if (g.lit[p] && g.pegs[p]) v.hp[p] = {t: 1, k: g.pegs[p], kk: g.pegs[p], order: v.order++};
  }
  if (v.n !== g.n) { v.n = g.n; v.prev = 0; v.chain = 0; v.cmul = 1; fx.count('peb', 0, true); v.peb = 0; K.snd('pp_arc_clunk', 0.7, 1.5); K.snd('pp_arc_slide', 0.8, 1.3); fx.ring(PIVX + Math.sin(g.aim) * MUZ, PIVY + Math.cos(g.aim) * MUZ, '#ffe9a0', 9, 0.2); }
  const prev = v.prev; v.prev = g.air.length ? pt : 0;
  fx.count('score', g.score);
  const pend = {}; let tlP = 0, leftP = 0;
  for (const b of g.air) {
    for (const h of b.ev) {
      if (h.t > pt) { if (!h.free) { pend[h.p] = h.k; for (const q of h.clr) pend[q[0]] = q[1]; if (h.kk === 6) tlP++; for (const q of h.clr) if (q[1] === 6) tlP++; if (h.seed) leftP += h.seed; if (h.gift) leftP++; } if (h.last && !v.slowed && h.t - pt < 0.4) { v.slowed = true; fx.slowmo(0.9, 0.3); } continue; }
      if (h.t <= prev) continue;
      if (h.free) { delete v.hp[h.p]; fx.burst(h.x, h.y, 3, ['#ffffff', '#cfc8e8', '#6d4388'], {speed: 18, life: 0.25}); K.snd('pp_arc_tick', 0.5, 1.8); continue; }
      const kk = h.kk, col = GLOW[kk] || '#cfc8e8', cols = ['#ffffff', col, col, '#6d4388'];
      v.hp[h.p] = {t: 0, k: h.k, kk, order: v.order++};
      v.chain = h.n; v.cmul = h.mul;
      fx.burst(h.x, h.y, kk === 6 ? 8 : 4, cols, {speed: kk === 6 ? 44 : 28, life: 0.35});
      if (!v.dom && (kk !== 1 || h.n >= 6)) sidePop(v, fx, h.x, h.y, '+' + h.pts, kk === 6 ? 'gold' : h.pts >= 60 ? 'green' : 'ink');
      K.snd(kk === 2 || kk === 6 ? 'pp_arc_ding' : 'pp_arc_tick', kk === 6 ? 0.8 : kk === 2 ? 0.5 : 1, bestPitch(h.n) * (kk === 6 ? 0.8 : 1));
      v.peb = h.tot; fx.count('peb', v.peb);
      if (h.kick) { K.snd('pp_arc_clink', 1, 1.2); fx.ring(h.x, h.y, '#7ed957', 9, 0.25); }
      if (h.seed) { K.snd('pp_arc_clink', 1, 1.4); fx.ring(h.x, h.y, '#9fe0ff', 10, 0.3); }
      if (h.gift) {   // a free pebble for a skilled shot: a green ring at the hit, a pop in the left panel and a new dot
        fx.ring(h.x, h.y, '#7ed957', 18, 0.4); fx.burst(h.x, h.y, 6, ['#ffffff', '#7ed957', '#4f9a2c'], {speed: 36, life: 0.4}); fx.shake(0.2); K.snd('pp_arc_ding', 0.9, 1.5); K.snd('pp_arc_clink', 1, 1.6);
        if (!v.dom) fx.pop(20, 134, t('arcade.peg.pop.pebble'), 'green', false, {rise: 6, dur: 0.9});
      }
      if (h.clr.length || kk === 3) {   // a bomb: a ring burst, a shake and every peg it clears lights up
        fx.ring(h.x, h.y, '#ff9a8f', 24, 0.35); fx.shake(0.55); fx.hitstop(0.05); K.snd('pp_arc_boom', 0.9, 1);
        for (const q of h.clr) { v.hp[q[0]] = {t: 0, k: q[1], kk: q[1], order: v.order++}; fx.burst(q[2], q[3], 3, ['#ffffff', '#ff9a8f', '#e0605a'], {speed: 24, life: 0.3}); }
      }
      if (h.last) { fx.hitstop(0.09); fx.shake(0.7); fx.flash(0.35); K.snd('pp_arc_goal', 1, 1); fx.ring(h.x, h.y, '#ffd166', 34, 0.5); }
    }
    if (b.catch && b.landT > pt) leftP++;
    if (b.paid && !v.seen.has(b)) {   // landed: in the basket (a free pebble), in a bonus slot, or out of the bottom
      v.seen.add(b);
      if (b.catch) { const bx = basketX(g, g.bt0 + b.landT - 0.12); fx.burst(bx, BY, 10, ['#ffffff', '#ffd166', '#7ed957'], {speed: 40, life: 0.5, up: true}); fx.ring(bx, BY, '#7ed957', 20, 0.4); K.snd('pp_arc_land', 1, 1.2); K.snd('pp_arc_ding', 0.9, 1.5); K.snd('pp_arc_clink', 1, 1.6); if (!v.dom) fx.pop(bx, BY - 10, '+1', 'green', true, {rise: 8, dur: 0.7}); }
      else if (b.slot >= 0) {
        const sx = WL + (b.slot + 0.5) * (WR - WL) / SLOTN, big = b.slot === 2; v.slot = {s: b.slot, t: 0};
        fx.burst(sx, SLOT_Y, big ? 16 : 8, ['#ffffff', '#ffd166', '#e8872b', '#6d4388'], {speed: 50, life: 0.6, up: true}); if (big) { fx.confetti(sx, SLOT_Y - 4, 22); fx.shake(0.5); }
        K.snd('pp_arc_land', 1, 1); K.snd('pp_arc_ding', 0.9, 0.9 + 0.15 * b.slot);
        if (!v.dom) fx.pop(sx, SLOT_Y - 8, '+' + b.bonus, 'gold', true, {rise: 10, dur: 0.8});
      } else K.snd('pp_arc_land', 0.5, 0.8);
      fx.count('peb', b.val); v.peb = b.val; v.pebT = fx.t;
      if (g.air.every(a => a.paid)) { v.popQ = Object.keys(v.hp).map(Number).sort((a, z) => v.hp[a].order - v.hp[z].order); v.popT = 0; v.popI = 0; v.popGap = Math.min(0.04, 0.5 / Math.max(1, v.popQ.length)); }
    }
  }
  v.pend = pend; v.tl = g.tl + tlP; v.left = Math.max(0, g.left - leftP);
  if (v.fillT < FILLT) {   // a new floor: the pebble dots fill one after another
    v.fillT += dt; const nf = Math.min(g.left, Math.floor(v.fillT / FILLG));
    if (nf > v.fillN) { v.fillN = nf; K.snd('pp_arc_tick', 0.4, 1 + 0.06 * nf); }
    if (v.fillT >= FILLT) v.fillT = 99;
  }
  if (g.over && g.won && g.left < v.ll) {   // the floor is won: every pebble left pops into points, and every second one into a chip
    for (let q = v.ll - 1; q >= g.left; q--) {
      v.cd++; if (q < 12) { fx.burst(dotX(q), dotY(q), 5, ['#ffffff', '#ffd166', '#e8872b'], {speed: 30, life: 0.3}); }
      K.snd('pp_arc_ding', 0.7, 1 + 0.06 * Math.min(v.cd, 10)); v.peb = v.cd * LEFTPTS; fx.count('peb', v.peb);
      if (v.cd % 2 === 0) { K.snd('pp_arc_clink', 1, 1.5); fx.ring(WR + 25, 176, '#7ed957', 8, 0.3); if (!v.dom) fx.pop(WR + 25, 176, t('arcade.peg.pop.chip'), 'green', false, {rise: 8, dur: 0.7}); }
    }
  }
  v.ll = g.left;
  for (const k in v.hp) v.hp[k].t += dt;
  if (v.popQ.length) {   // the lit pegs pop away one after another
    v.popT += dt;
    while (v.popQ.length && v.popT >= v.popI * v.popGap) {
      const k = v.popQ.shift(), h = v.hp[k]; delete v.hp[k]; v.popI++;
      if (h) { const px = pegX(g, k), py = pegY(g, k); fx.burst(px, py, 3, ['#ffffff', GLOW[h.kk] || '#cfc8e8', '#6d4388'], {speed: 20, life: 0.28}); K.snd('pp_arc_tick', 0.55, 1.4 + 0.04 * v.popI); }
    }
  }
  if (v.slot) { v.slot.t += dt; if (v.slot.t > 0.7) v.slot = null; }
  if (!g.air.length && v.peb !== 0 && !v.slot && !v.popQ.length && !v.cd) { v.peb = 0; fx.count('peb', 0, true); }
}
// every sprite of the board: key, size, painter (made once; the first draw or warm() builds the canvas, later draws only blit it)
const SPK = {};
const spDef = (key, w, h, paint) => SPK[key] = {key, w, h, paint};
for (const k of [1, 2, 3, 4, 5, 6]) spDef('glow' + k, 20, 20, c => glowSprite(c, GLOW[k] || '#ffffff'));
for (const lit of [false, true]) spDef('acorn' + (lit ? 'L' : ''), 9, 12, c => acornSprite(c, lit));
for (const k of [1, 2, 3, 4, 5]) for (const lit of [false, true]) spDef('peg' + k + (lit ? 'L' : ''), 9, 9, c => { discSprite(c, PAL[k], lit); markSprite(c, k, lit); });
for (let k = 0; k < 8; k++) for (const lit of [false, true]) spDef('brick' + k + (lit ? 'L' : ''), 19, 19, c => brickSprite(c, k, lit));
spDef('acornD', 9, 12, c2 => { c2.globalAlpha = 0.9; acornSprite(c2, false); });
spDef('pebble', 6, 6, pebbleSprite); spDef('mount', 30, 20, baseSprite); spDef('pegbg', 320, 240, bgSprite);
for (let f = 0; f < LA; f++) spDef('bar' + f, 56, 44, c2 => barrelSprite(c2, (f - (LA - 1) / 2) / ((LA - 1) / 2) * AMAX));
const spk = (K, g2, key, x, y, o) => { const d = SPK[key]; K.sprite(g2, key, d.w, d.h, d.paint, x, y, 1, 1, o); };
const BASKETS = new Map();   // basket sprites by half width (the Shrinking basket boss makes it smaller as pebbles are fired)
const basketDef = hw => { let d = BASKETS.get(hw); if (!d) { const w = 2 * hw + 4; d = {key: 'basket' + hw, w, h: 16, paint: c2 => basketSprite(c2, w)}; BASKETS.set(hw, d); } return d; };
const OG = {alpha: 1}, OF = {flash: 1}, OA = {alpha: 1};   // option objects reused by every call (K.sprite only reads them while it runs)
// Build every sprite and glyph the board can show now, when the cabinet opens: a canvas made the first time something appears is a hitch in play.
const WARM = () => ['hud.score', 'hud.pebble', 'hud.shot', 'hud.targets', 'hud.chain', 'hud.boss', 'tag.moving', 'tag.shrink', 'tag.fog', 'fog'].map(k => t(`arcade.peg.${k}`)).join(' ') + '0123456789+-x.%';
export function warm(K) {
  for (const key in SPK) K.warmSprite(key, SPK[key].w, SPK[key].h, SPK[key].paint, key.startsWith('peg') && key !== 'pegbg' || key.startsWith('acorn'));
  for (let hw = 7; hw <= 23; hw++) { const d = basketDef(hw); K.warmSprite(d.key, d.w, d.h, d.paint); }
  const C = K.C; for (const col of [C.ink, C.gold, C.dim, C.green, C.red]) { K.warmText('small', col, WARM()); K.warmText('body', col, '0123456789+x.'); }
  K.warmText('small', '#3a2460', '0123456789'); K.warmText('body', '#ffd166', ['clear', 'boss', 'miss'].map(k => t(`arcade.ui.stamp.${k}`)).join('') + t('arcade.ui.score', {n: ''}) + '0123456789');
}
function pegDraw(K, g2, x, y, k, lit, age, now, ph, br) {
  if (lit && !K.low && br < 0) { OG.alpha = 0.45 + 0.15 * Math.sin(now * 6 + ph); spk(K, g2, 'glow' + k, x, y, OG); }
  const o = lit && age < 0.09 ? OF : undefined;
  if (br >= 0) spk(K, g2, 'brick' + br + (lit ? 'L' : ''), x, y, o);
  else if (k === 6) spk(K, g2, 'acorn' + (lit ? 'L' : ''), x, y, o);
  else spk(K, g2, 'peg' + k + (lit ? 'L' : ''), x, y, o);
}
export function draw(g2, g, c, info, K) {
  const {R, T, TC, TR, C} = K, v = info.v, fx = info.fx, pt = g.pt || 0, hp = v.hp || {}, pend = v.pend || {}, now = fx.t, dom = !!info.dom, hd = hud(g, c, info);
  spk(K, g2, 'pegbg', 160, 120);
  // the pegs: the lit ones glow, the targets (acorns) pulse a little
  let lastT = null;
  for (let n = 0; n < g.pegs.length; n++) {
    const h = hp[n], base = g.pegs[n], k = h ? h.k : pend[n] || base; if (!k) continue;
    const px = Math.round(pegX(g, n)), py = Math.round(pegY(g, n)), lit = !!h;
    pegDraw(K, g2, px, py, k, lit, h ? h.t : 9, now, n * 3, LAYS[g.lay].P[n].length > 2 ? LAYS[g.lay].P[n][2] : -1);
    if (!lit && k === 6) { if (hd.tl === 1) lastT = [px, py]; if (Math.floor((now * 0.7 + n * 0.31 * 4) % 1 * 9) === 0) { R(g2, '#fff', px + 3, py - 5, 1, 1); R(g2, '#ffffff88', px + 4, py - 5, 1, 1); } }
    else if (!lit && k > 1 && Math.floor((now * 0.8 + n * 0.37 * 5) % 1 * 10) === 0) { R(g2, '#fff', px + 2, py - 3, 1, 1); }
  }
  if (lastT && !g.over) { const rr = 9 + Math.floor(now * 4) % 3; for (let a = 0; a < 16; a++) { const an = a / 16 * Math.PI * 2; R(g2, '#ffd166', lastT[0] + Math.cos(an) * rr, lastT[1] + Math.sin(an) * rr, 1, 1); } }
  if (g.fog) { g2.globalAlpha = 0.94; R(g2, '#181330', WL, 136, WR - WL, 82); g2.globalAlpha = 1; TC(g2, t('arcade.peg.fog'), PX, 178, C.dim); }
  // the bottom: the basket slides along it; when the last target is lit it goes and the row turns into bonus slots
  const showSlots = g.won && (!g.air.length || pt >= g.wonT), showBasket = !g.won || (g.air.length > 0 && pt < g.wonT);
  if (showBasket) { const hw = Math.round(basketHalf(g)), bx = Math.round(basketX(g, g.air.length ? g.bt0 + pt : g.bt)); const d = basketDef(hw); K.sprite(g2, d.key, d.w, d.h, d.paint, bx, BY + 6, 1, 1); }
  if (showSlots || g.over && g.won) {
    const SW = (WR - WL) / SLOTN;
    for (let s = 0; s < SLOTN; s++) {
      const a = Math.round(WL + s * SW), b2 = Math.round(WL + (s + 1) * SW), val = slotValue(g, s), hot = v.slot && v.slot.s === s, mid = s === 2, lit = hot ? 1 - v.slot.t / 0.7 : 0;
      R(g2, hot && lit > 0.5 ? C.gold : mid ? '#5c4a1a' : val > 150 ? '#2c2a55' : '#201a40', a + 1, SLOT_Y, b2 - a - 1, 12); R(g2, C.line, a, SLOT_Y - 1, 1, 13);
      if (g.air.length && !hot) { for (const b of g.air) { if (b.paid) continue; const p = posAt(b, pt, PA); if (p && p[1] > BY - 24 && slotOf(p[0]) === s) { g2.globalAlpha = 0.3 + 0.2 * Math.sin(now * 40); R(g2, C.gold, a + 1, SLOT_Y, b2 - a - 1, 12); g2.globalAlpha = 1; } } }
      if (!dom) TC(g2, String(val), (a + b2) / 2, SLOT_Y + 9, hot && lit > 0.5 ? '#3a2460' : mid ? C.gold : C.ink);
    }
    R(g2, C.line, WR - 1, SLOT_Y - 1, 1, 13);
  }
  // the launcher: the barrel frame nearest the aim, the dome over its root, the waiting pebble
  const fr = Math.round(clamp(g.aim / AMAX, -1, 1) * (LA - 1) / 2) + (LA - 1) / 2, fa = (fr - (LA - 1) / 2) / ((LA - 1) / 2) * AMAX;
  spk(K, g2, 'bar' + fr, PIVX, PIVY + 10);
  spk(K, g2, 'mount', PIVX, PIVY - 2);
  if (!g.over && g.left > 0 && !g.air.length) {
    spk(K, g2, 'pebble', PIVX + Math.sin(fa) * MUZ, PIVY + Math.cos(fa) * MUZ);
  }
  for (const b of g.air) {   // the pebbles: a short smooth trail, then the ball
    const p = posAt(b, pt, PA); if (!p || (b.paid && pt > b.landT + 0.1) || (b.catch && pt > b.landT - 0.04)) continue;
    if (!K.low) for (let k = 4; k >= 1; k--) { const q = posAt(b, pt - k * 0.025, PB); if (q && pt - k * 0.025 > b.t0) { g2.globalAlpha = 0.34 / k; R(g2, '#e8e0f5', q[0] - 2, q[1] - 2, 4, 4); g2.globalAlpha = 1; } }
    spk(K, g2, 'pebble', Math.round(p[0]), Math.round(p[1]));
  }
  // the side panels: score and pebbles on the left, targets and the chain on the right (numbers move to the DOM strip on a small phone screen)
  const L = LP, RX = WR + 6, lbl = (s, x, y) => { if (!dom) T(g2, s, x, y, C.dim); };
  lbl(t('arcade.peg.hud.score'), L, 10); if (!dom) { const s = String(hd.score); T(g2, s, L, 20, C.gold, measure('body', s).w <= 34 ? 'body' : 'small'); }
  lbl(t('arcade.peg.hud.pebble'), L, 34);
  for (let q = 0, nI = Math.min(12, Math.max(g.m.pebbles, hd.left)); q < nI; q++) { OA.alpha = q < hd.left ? 1 : 0.28; spk(K, g2, 'pebble', dotX(q), dotY(q), OA); }
  if (!dom && hd.left > 12) T(g2, '+' + (hd.left - 12), L, 71, C.ink);
  lbl(t('arcade.peg.hud.shot'), L, 90); if (!dom) { const s = String(hd.shot); T(g2, s, L, 100, hd.shot ? C.gold : C.dim, measure('body', s).w <= 34 ? 'body' : 'small'); }
  lbl(t('arcade.peg.hud.targets'), RX, 10); if (!dom) T(g2, String(hd.tl), RX, 20, hd.tl ? C.ink : C.green, 'body');
  const tot = g.tot;
  const nI = Math.min(18, tot); let litN = tot > 18 ? Math.round((tot - hd.tl) * 18 / tot) : tot - hd.tl; if (hd.tl > 0) litN = Math.min(litN, nI - 1);   // at most 18 acorns in 3 columns; each is a share of the targets
  for (let q = 0; q < nI; q++) spk(K, g2, 'acorn' + (q < litN ? 'L' : 'D'), RX + 9 + (q % 3) * 9, 36 + Math.floor(q / 3) * 13);
  lbl(t('arcade.peg.hud.chain'), RX, 124); if (!dom) T(g2, t('arcade.peg.chain', {n: hd.chain ? hd.mul.toFixed(1) : '1.0'}), RX, 134, hd.chain >= 8 ? C.gold : hd.chain ? C.green : C.dim, 'body');
  if (c.bosses.length && !dom) { lbl(t('arcade.peg.hud.boss'), L, 205); c.bosses.forEach((b, q) => T(g2, BOSSTAG[b], L, 214 + 8 * q, C.red)); }
}
const BOSSTAG = {moving: t('arcade.peg.tag.moving'), shrink: t('arcade.peg.tag.shrink'), fog: t('arcade.peg.tag.fog')};
