// High or Low: the push-your-luck card cabinet (see arcade.js for the cabinet interface and claude_ARCADE_DESIGN.md, "Cabinet 3").
// A floor is a deck of crop cards (ranks 1-10, three of each) and 10 guesses. A card is shown; guess if the next is HIGHER or LOWER.
// A right guess adds (the new card's rank x the streak multiplier) to the POT; a wrong guess (a tie too, unless Twin) loses the pot and
// the streak. BANK adds the pot to the score and resets the streak. The last guess banks what is left. The deck is never reshuffled, so
// the cards left (and how many are higher / lower than the shown card) are the odds a careful player plays. Cards you draft (Wild, Gold,
// Extremes) go into the deck, Thin the deck and the shop's remove take cards out; charms change the rules.
// All rolls use the `rand` passed in; the floor state `g` is plain JSON. A guess is decided at once; the card flip is only animation
// (g.fl counts down), and the floor is not done until the last flip has finished.
export const id = 'cab_hilo', name = 'High or Low', ready = true;
export const targets = [7, 11, 20, 36, 66, 115, 250, 560];   // tuned with tests/bots-cards.mjs
export const packs = ['Gambler', 'Collector', 'Showman'];
export const bosses = [
  {id: 'facedown', name: 'Face down', text: 'One card in three shows no rank.'},
  {id: 'short', name: 'Short deck', text: 'The deck is much smaller.'},
  {id: 'greedy', name: 'Greedy', text: 'A bank costs 1 guess.'},
];
export const items = [
  {id: 'hot', name: 'Hot hand', text: 'The streak starts at 2, so every right guess pays more.', rar: 'common', pack: 0, kind: 'charm'},
  {id: 'safe', name: 'Safe bank', text: 'Banking gives +20%.', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'steady', name: 'Spare guess', text: '+1 guess every floor.', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'peek', name: 'Peek', text: 'See the next card once every floor.', rar: 'common', pack: 0, kind: 'charm', stack: true},
  {id: 'wild', name: 'Wild card', text: 'A Wild card joins the deck: any guess on it is right.', rar: 'common', pack: 0, kind: 'piece', stack: true},
  {id: 'thin', name: 'Thin the deck', text: 'Two middle cards leave the deck.', rar: 'common', pack: 0, kind: 'piece', stack: true},
  {id: 'double', name: 'Double down', text: 'The first bank of every floor pays x2.', rar: 'rare', pack: 0, kind: 'charm'},
  {id: 'twin', name: 'Twin', text: 'A tie counts as a right guess.', rar: 'rare', pack: 0, kind: 'charm'},
  {id: 'second', name: 'Second chance', text: 'The first wrong guess of every floor keeps your pot.', rar: 'legendary', pack: 0, kind: 'charm'},
  {id: 'nerve', name: 'Nerve', text: 'From the 3rd right guess in a row, each one gives +3.', rar: 'common', pack: 1, kind: 'charm'},
  {id: 'longshot', name: 'Longshot', text: 'A right guess with odds under 40% pays x2.', rar: 'rare', pack: 1, kind: 'charm'},
  {id: 'allin', name: 'All in', text: 'Banking after 4 right guesses in a row pays x1.5.', rar: 'rare', pack: 1, kind: 'charm'},
  {id: 'gold', name: 'Gold card', text: 'A gold 7 joins the deck. It pays x2 when guessed right.', rar: 'common', pack: 2, kind: 'piece', stack: true},
  {id: 'extreme', name: 'Extremes', text: 'A 1 and a 10 join the deck: easy guesses.', rar: 'common', pack: 2, kind: 'piece', stack: true},
  {id: 'basket', name: 'Full basket', text: 'Right guesses on 4 different crops in a floor give +12.', rar: 'rare', pack: 2, kind: 'charm'},
  {id: 'spot', name: 'Spotlight', text: 'Every 3rd right guess in a row pays x2.', rar: 'common', pack: 3, kind: 'charm'},
  {id: 'encore', name: 'Encore', text: 'The last guess of every floor pays x2.', rar: 'rare', pack: 3, kind: 'charm'},
  {id: 'jackpot', name: 'Jackpot', text: 'A bank of 30 or more pays x1.5.', rar: 'legendary', pack: 3, kind: 'charm'},
];
export const kits = ['hot', 'peek', 'steady'];

const COPIES = 3, GUESSES = 10, SHORT = 10, FLIP = 0.5, FLIPT = 0.2, MID = [5, 6, 4, 7, 3, 8], FD = 1 / 3;
export const GEO = {COPIES, GUESSES, SHORT, FLIP, FLIPT};
const count = (list, id) => list.filter(x => x === id).length;
const rankId = r => 'Rank ' + r;
// the shop's remove: one middle card of the deck (the hard ones) for good
export const removable = c => { const out = []; for (let r = 3; r <= 8; r++) if (count(c.removed, rankId(r)) < COPIES) out.push(rankId(r)); return out; };

function mods(list) {
  const n = id => count(list, id);
  return {hot: n('hot') > 0 ? 1 : 0, safe: n('safe'), steady: n('steady'), peek: n('peek'), wild: n('wild'), thin: n('thin'), dbl: n('double') > 0, twin: n('twin') > 0, second: n('second') > 0,
    nerve: n('nerve') > 0, longshot: n('longshot') > 0, allin: n('allin') > 0, gold: n('gold'), extreme: n('extreme'), basket: n('basket') > 0, spot: n('spot') > 0, encore: n('encore') > 0, jackpot: n('jackpot') > 0};
}
function shuffle(d, rand) { for (let k = d.length - 1; k > 0; k--) { const r = Math.floor(rand() * (k + 1)); [d[k], d[r]] = [d[r], d[k]]; } }
function buildDeck(c, m, rand, short) {
  let d = [];
  for (let r = 1; r <= 10; r++) for (let k = 0; k < COPIES - count(c.removed, rankId(r)); k++) d.push({r, k: (r * 2 + k) % 5, f: 0});
  for (let t = 0; t < 2 * m.thin; t++) for (let q = 0; q < MID.length; q++) { const i = d.findIndex(x => x.r === MID[(t + q) % MID.length]); if (i >= 0) { d.splice(i, 1); break; } }
  shuffle(d, rand); if (short) d = d.slice(0, SHORT);
  for (let i = 0; i < m.wild; i++) d.push({r: 5, k: 6, f: 1});
  for (let i = 0; i < m.gold; i++) d.push({r: 7, k: (3 + i) % 5, f: 2});
  for (let i = 0; i < m.extreme; i++) d.push({r: 1, k: 0, f: 0}, {r: 10, k: 4, f: 0});
  shuffle(d, rand); return d;
}

export function newFloor(c, rand) {
  const m = mods(c.items), fd = c.bosses.includes('facedown'), short = c.bosses.includes('short'), greedy = c.bosses.includes('greedy');
  const g = {m, deck: buildDeck(c, m, rand, short), cur: null, hid: false, prev: null, prevHid: false, left: GUESSES + m.steady, pot: 0, streak: 0, score: 0, over: false,
    fl: 0, ts: 1, t: 0, res: null, fx: null, pv: null, peeks: m.peek, pk: false, dd: false, sc: false, mask: 0, bk: false, fd, short, greedy};
  g.cur = g.deck.pop(); g.hid = fd && rand() < FD;
  return g;
}
export const score = g => g.score;
export const done = g => g.over && !(g.fl > 0);
export const mult = g => g.streak + 1 + g.m.hot;   // what the next right guess multiplies the new card's rank by

// the odds of the next guess from the cards left (a Wild card is right both ways; with Twin a tie is right too). A face-down card
// cannot be read (blind = true, for bots): the odds are then the average over the cards left.
export function odds(g, blind) {
  const n = g.deck.length, tw = g.m.twin;
  const of = r => { let hi = 0, lo = 0, tie = 0, wild = 0; for (const x of g.deck) { if (x.f === 1) wild++; else if (x.r > r) hi++; else if (x.r < r) lo++; else tie++; } return {hi, lo, tie, wild}; };
  if (blind && g.hid) {
    let hi = 0, lo = 0, tie = 0, wild = 0; const seen = new Set();
    for (const x of g.deck) if (x.f !== 1 && !seen.has(x.r)) { seen.add(x.r); const o = of(x.r); hi += o.hi; lo += o.lo; tie += o.tie; wild += o.wild; }
    const k = seen.size || 1; hi /= k; lo /= k; tie /= k; wild /= k;
    return {n, hi, lo, tie, wild, ph: n ? (hi + wild + (tw ? tie : 0)) / n : 0, pl: n ? (lo + wild + (tw ? tie : 0)) / n : 0};
  }
  const o = of(g.cur.r);
  return {n, ...o, ph: n ? (o.hi + o.wild + (tw ? o.tie : 0)) / n : 0, pl: n ? (o.lo + o.wild + (tw ? o.tie : 0)) / n : 0};
}

function bank(g) {
  const m = g.m; let v = g.pot;
  if (m.safe) v *= 1 + 0.2 * m.safe;
  if (m.allin && g.streak >= 4) v *= 1.5;
  if (m.jackpot && g.pot >= 30) v *= 1.5;
  if (m.dbl && !g.dd) { v *= 2; g.dd = true; }
  v = Math.round(v); g.score += v; g.pot = 0; g.streak = 0; g.fx = {txt: '+' + v, t: 0};
  return v;
}
function guess(g, dir, rand) {
  const m = g.m, o = odds(g), p = dir === 'higher' ? o.ph : o.pl, cr = g.cur, nx = g.deck.pop();
  g.pv = {pot: g.pot, streak: g.streak, score: g.score, left: g.left, o: {n: o.n, hi: o.hi, lo: o.lo, tie: o.tie, wild: o.wild}};
  g.prev = cr; g.prevHid = g.hid; g.pk = false;
  let ok, tie = false;
  if (nx.f === 1) ok = true; else if (nx.r === cr.r) { tie = true; ok = m.twin; } else ok = dir === 'higher' ? nx.r > cr.r : nx.r < cr.r;
  let gain = 0, kept = false;
  if (ok) {
    gain = (nx.f === 1 ? 5 : nx.r) * mult(g);
    if (nx.f === 2) gain *= 2;
    if (m.longshot && p < 0.4 && nx.f !== 1) gain *= 2;
    if (m.spot && (g.streak + 1) % 3 === 0) gain *= 2;
    if (m.encore && g.left === 1) gain *= 2;
    if (m.nerve && g.streak >= 2) gain += 3;
    if (m.basket && !g.bk && nx.k < 5) { g.mask |= 1 << nx.k; if ([0, 1, 2, 3, 4].filter(b => g.mask & (1 << b)).length >= 4) { g.bk = true; gain += 12; } }
    g.pot += gain; g.streak++;
  } else if (m.second && !g.sc) { g.sc = true; g.streak = 0; kept = true; }
  else { g.pot = 0; g.streak = 0; }
  g.res = {ok, tie, gain, kept};
  g.cur = nx; g.hid = g.fd && rand() < FD; g.left--; g.fl = FLIP;
  if (g.left <= 0 || !g.deck.length) { if (g.pot > 0) bank(g); g.over = true; }
}

export function act(g, c, what, arg, rand) {
  if (g.over || g.fl > 0) return false;
  if (what === 'higher' || what === 'lower') { if (!g.deck.length) return false; guess(g, what, rand); return true; }
  if (what === 'bank') {
    if (g.pot <= 0) return false;
    bank(g); if (g.greedy) { g.left--; if (g.left <= 0) g.over = true; }
    return true;
  }
  if (what === 'peek') { if (g.peeks <= 0 || g.pk || !g.deck.length) return false; g.peeks--; g.pk = true; return true; }
  return false;
}
export function step(g, c, dt, rand) {
  g.t += dt; if (g.fl > 0) g.fl = Math.max(0, g.fl - dt * (g.ts === undefined ? 1 : g.ts));
  if (g.fx) { g.fx.t += dt; if (g.fx.t > 1) g.fx = null; }
}

// the buttons under the screen (see arcade-ui.js padSpec): HIGHER, LOWER, BANK and, with a Peek charm, PEEK
export const pad = g => {
  const off = g.over || g.fl > 0 || !g.deck.length;
  const out = [
    {id: 'higher', label: 'HIGHER', kind: 'big', keys: ['arrowup', 'w'], disabled: off},
    {id: 'lower', label: 'LOWER', kind: 'big', keys: ['arrowdown', 's'], disabled: off},
    {id: 'bank', label: 'BANK', kind: 'go', primary: true, keys: ['b'], disabled: g.over || g.fl > 0 || g.pot <= 0},
  ];
  if (g.m.peek) out.push({id: 'peek', label: g.peeks > 0 ? 'PEEK' : 'NO PEEK', keys: ['p'], disabled: off || g.peeks <= 0 || g.pk});
  return out;
};

// ---------- the view (160 x 120) ----------
// One guess plays in FLIP seconds (g.fl counts down): the next card flips (0 - FLIPT), the result lands (right guess: the card hops and the pot
// counts up; wrong: red shake, the pot bursts into coins), then the card slides to the left spot while a new deck card slides in (SLIDE - FLIP).
const CX = [24, 96], CY = 14;   // the two cards: the card shown (left) and the next one (right)
const REV = FLIPT, SLIDE = 0.36, POT = [50, 80], SCORE = [30, 9];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function face(g2, K, x, y, cd, hidden) {
  if (hidden || !cd) return K.card(g2, x, y, null);
  if (cd.f === 1) return K.card(g2, x, y, {r: 'W', k: 6}, K.C.gold);
  return K.card(g2, x, y, cd, cd.f === 2 ? K.C.gold : null);
}
function flipDraw(g2, K, x, y, fc, hid, t) {   // t 0..1: the card closes like a door and opens on its face (cropped, never scaled: the pixels stay crisp)
  const open = t < 0.5 ? 1 - t * 2 : (t - 0.5) * 2, w = Math.round(42 * open);
  if (w < 2) return;
  g2.save(); g2.beginPath(); g2.rect(x + 20 - (w >> 1), y - 1, w, 58); g2.clip();
  if (t < 0.5) K.card(g2, x, y, null); else face(g2, K, x, y, fc, hid);
  g2.restore();
}
export const busy = g => g.fl > 0;
const elapsed = g => (g.fl > 0 ? FLIP - g.fl : 9);
// presentation: what happened since the last frame (the guess result, a bank) -> sounds, pops, particles, counters
export function juice(g, c, info, K) {
  const {fx, v} = info, e = elapsed(g), rev = e >= REV, pv = g.pv && !rev;
  if (v.init === undefined) { v.init = 1; v.res = g.res; v.fx = g.fx; v.rev = true; v.hold = false; fx.count('pot', g.pot, true); fx.count('score', g.score, true); }
  if (g.res !== v.res) { v.res = g.res; v.rev = false; K.snd('click', 0.6, 1.4); }   // the card is dealt
  if (g.fx && g.fx !== v.fx && rev) {   // a bank: coins fly from the pot to the score, then the score counts up
    v.fx = g.fx; const val = Number(g.fx.txt.slice(1)) || 0, n = Math.min(8, 3 + (val / 5 | 0));
    v.hold = true; v.old = g.score - val; fx.pop(POT[0], POT[1] - 12, g.fx.txt, 'gold', true); fx.shake(0.2);
    fx.fly(POT[0], POT[1] - 2, SCORE[0], SCORE[1] + 2, n, '#ffd166', 0.4, i => { K.snd('coin', 0.5, 1 + 0.05 * i); if (i === n - 1) v.hold = false; });
  }
  fx.count('pot', pv ? g.pv.pot : g.pot); fx.count('score', pv ? g.pv.score : v.hold ? v.old : g.score);
  if (!v.rev && rev && g.res) {
    v.rev = true; const r = g.res, pr = g.pv ? g.pv.pot : 0, st = g.streak;
    if (r.ok) {
      K.snd('coin', 0.8, 1 + 0.09 * Math.min(10, st)); fx.shake(0.1 + 0.07 * st); fx.pop(CX[1] + 20, CY + 14, '+' + r.gain, 'gold', true);
      fx.burst(CX[1] + 20, CY + 28, 4 + Math.min(8, st * 2), ['#ffffff', '#ffd166', '#e8872b'], {speed: 40, life: 0.4, up: true});
      if (st > 1) { fx.pop(116, 70, 'x' + (st + 1 + g.m.hot), 'orange', true); v.sp = fx.t; }
      if (st >= 3) fx.confetti(CX[1] + 20, CY + 20, 6 + st);
    } else if (r.kept) { K.snd('place', 0.7, 1); fx.pop(CX[1] + 20, CY + 14, 'SAVED', 'gold', true); fx.shake(0.2); }
    else {
      K.snd('deny', 0.9, 1); fx.shake(0.5); fx.hitstop(0.06); fx.flash(0.25);
      if (pr > 0) { fx.burst(POT[0], POT[1] - 4, Math.min(18, 4 + (pr / 3 | 0)), ['#ffd166', '#e8a93a', '#8a5a35'], {speed: 55, up: true, life: 0.55}); fx.pop(POT[0], POT[1] - 12, '-' + pr, 'red', true); }
      fx.burst(148, 12, 8, ['#ff8fb8', '#e0605a', '#a8323f'], {speed: 36, life: 0.4}); fx.pop(146, 20, '-1', 'red');   // a guess is lost
    }
  }
}
export function draw(g2, g, c, info, K) {
  const {R, T, TC, TR, C, E} = K, fx = info.fx, e = elapsed(g), rev = e >= REV, pv = g.pv && !rev;
  const pot = Math.floor(fx.val('pot', g.pot)), streak = pv ? g.pv.streak : g.streak, sc = Math.floor(fx.val('score', g.score)), left = pv ? g.pv.left : g.left;
  T(g2, 'SCORE ' + sc + '/' + c.target, 4, 9, sc >= c.target ? C.green : C.ink);
  TR(g2, left + (left === 1 ? ' GUESS' : ' GUESSES'), 156, 9, left <= 2 ? C.red : C.dim);
  // the cards
  const animating = g.fl > 0 && g.prev, r = g.res;
  face(g2, K, CX[0], CY, animating ? g.prev : g.cur, animating ? g.prevHid : g.hid);
  if (animating) {
    if (!rev) flipDraw(g2, K, CX[1], CY, g.cur, g.hid, e / REV);
    else if (e < SLIDE) {   // the result: a right guess hops, a wrong one shakes with a red tint
      const u = clamp((e - REV) / 0.16, 0, 1), ok = r && (r.ok || r.kept), hop = ok ? -Math.round(5 * Math.sin(Math.PI * u)) : 0, sh = ok ? 0 : Math.round(2 * Math.sin((e - REV) * 70) * (1 - u));
      face(g2, K, CX[1] + sh, CY + hop, g.cur, g.hid);
      if (!ok) { g2.globalAlpha = 0.4 * (1 - u); R(g2, C.red, CX[1] + sh, CY + hop, 40, 56); g2.globalAlpha = 1; }
    } else {   // the card slides to the left spot, a new deck card slides in
      const u = E.outCubic(clamp((e - SLIDE) / (FLIP - SLIDE), 0, 1));
      face(g2, K, Math.round(CX[1] + (CX[0] - CX[1]) * u), CY, g.cur, g.hid);
      if (!g.over && g.deck.length) face(g2, K, Math.round(150 - (150 - CX[1]) * u), CY, null, true);
    }
  } else if (g.over || !g.deck.length) R(g2, C.line, CX[1], CY, 40, 56);
  else face(g2, K, CX[1], CY, g.pk ? g.deck[g.deck.length - 1] : null, !g.pk);
  if (animating && e >= REV && r) TC(g2, r.ok ? '+' + r.gain : r.kept ? 'SAVED' : r.tie ? 'TIE' : 'LOST', 80, 38, r.ok ? C.green : r.kept ? C.gold : C.red);
  else TC(g2, '>', 80, 38, C.line);
  // the pot
  TC(g2, 'POT ' + pot, POT[0], POT[1], pot ? C.gold : C.dim, 'body');
  TC(g2, 'x' + (streak + 1 + g.m.hot), 116, 80, streak ? (fx.t - (info.v.sp || -9) < 0.35 ? C.gold : C.ink) : C.dim, 'body');
  // the odds: the deck, and how many of the cards left are higher / lower than the card shown
  const o = pv ? g.pv.o : odds(g), blind = g.hid && !pv;
  TC(g2, 'DECK ' + o.n, 26, 91, C.dim); TC(g2, 'HIGHER ' + (blind ? '?' : o.hi + o.wild), 80, 91, C.green); TC(g2, 'LOWER ' + (blind ? '?' : o.lo + o.wild), 134, 91, C.blue);
  R(g2, C.line, 20, 94, 120, 4);
  if (!blind && o.n) { const a = Math.round(120 * (o.hi + o.wild) / o.n), b = Math.round(120 * (o.lo + o.wild) / o.n); R(g2, C.green, 20, 94, a, 4); R(g2, C.blue, 140 - b, 94, b, 4); }
  if (c.bosses.length) TC(g2, c.bosses.map(b => bosses.find(x => x.id === b).name.toUpperCase()).join(' + '), 80, 118, C.red);
}
