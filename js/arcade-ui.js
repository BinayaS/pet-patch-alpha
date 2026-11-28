// The arcade cabinet overlay: a purple pixel cabinet round a 160x120 screen drawn at a whole-number scale F (CSS var --af; the largest that fits the page, nearest, never smoothed). 1 art pixel = F CSS px, also in the DOM screens (the Bramble pixel font only).
// The cabinets' floor games draw on the canvas (each cabinet module has its own draw(), using the drawing kit K below); every other
// screen (lobby, Prize Counter, Codex, starting kit, floor result, draft, shop, run summary) is DOM inside the same frame. Pad buttons
// and panes are rebuilt only when their state key changes and patched in place while values tick, so a click is never lost.
// No hint lines on screen (owner, 2026-11-27): the buttons say what to do.
import {drawText, measure} from './font.js';
import {CAB, ARCADE, PRIZES, ARCADE_BONUS, ctxOfRun, itemOf} from './arcade.js';

export const W = 160, H = 120;
const C = {bg: '#1b1730', bg2: '#120e22', ink: '#f4ecd8', dim: '#8f86b0', gold: '#ffd166', red: '#e0605a', green: '#7ed957', blue: '#5aa9e6', peg: '#8f86b0', line: '#3a3257', purple: '#6d4388'};
const R = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
const T = (g, s, x, y, c, st = 'small') => drawText(g, st, String(s), Math.round(x), Math.round(y), c);
const TC = (g, s, cx, y, c, st = 'small') => T(g, s, cx - (measure(st, String(s)).w >> 1), y, c, st);
const TR = (g, s, rx, y, c, st = 'small') => T(g, s, rx - measure(st, String(s)).w, y, c, st);
function disc(g, c, cx, cy, r) { g.fillStyle = c; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) g.fillRect(Math.round(cx) + x, Math.round(cy) + y, 1, 1); }
const ball = (g, x, y, c = C.ink) => { R(g, c, x - 1, y - 2, 3, 1); R(g, c, x - 2, y - 1, 5, 3); R(g, c, x - 1, y + 2, 3, 1); R(g, '#fff', x - 1, y - 1, 1, 1); };

// ---------- 16x16 symbols: 0-4 crops, 5 coin, 6 gem, 7 weed (also the four card suits: 0-3) ----------
export function drawSymbol(g, id, cx, cy) {
  const x = cx - 8, y = cy - 8, r = (a, b, w, h, c) => R(g, c, x + a, y + b, w, h);
  if (id === 0) {   // carrot
    for (let j = 0; j < 11; j++) r(8 - Math.round(4.5 - j * 0.4), 4 + j, 2 * Math.round(4.5 - j * 0.4) + 1 - (j > 8 ? 1 : 0), 1, j % 3 ? '#e8872b' : '#f2a14a');
    r(6, 1, 2, 4, '#4f9a2c'); r(9, 0, 2, 5, '#6fae4a'); r(8, 2, 1, 3, '#3f7a2c');
  } else if (id === 1) {   // berry
    disc(g, '#c8344f', x + 8, y + 9, 5); r(5, 7, 2, 2, '#ff9aa8'); r(7, 1, 2, 4, '#4f9a2c'); r(9, 2, 3, 2, '#6fae4a');
  } else if (id === 2) {   // turnip
    disc(g, '#a66bd8', x + 8, y + 8, 5); r(6, 11, 4, 3, '#e8dff5'); r(7, 14, 2, 1, '#e8dff5'); r(5, 6, 2, 2, '#d3b4f0'); r(6, 0, 2, 4, '#4f9a2c'); r(9, 1, 2, 3, '#6fae4a');
  } else if (id === 3) {   // corn
    r(6, 1, 4, 12, '#f2c14e'); r(5, 3, 6, 8, '#f2c14e'); r(7, 2, 1, 10, '#ffe08a'); r(10, 3, 1, 8, '#d19a2a'); r(3, 8, 4, 6, '#4f9a2c'); r(9, 8, 4, 6, '#6fae4a'); r(7, 11, 2, 4, '#3f7a2c');
  } else if (id === 4) {   // pumpkin
    disc(g, '#e8872b', x + 8, y + 9, 6); r(6, 4, 1, 11, '#c46a1c'); r(10, 4, 1, 11, '#c46a1c'); r(4, 7, 2, 2, '#f6b36a'); r(7, 1, 2, 4, '#4f7a2c'); r(9, 2, 3, 1, '#6fae4a');
  } else if (id === 5) {   // coin
    disc(g, '#b8860b', x + 8, y + 8, 7); disc(g, '#ffd166', x + 8, y + 8, 6); disc(g, '#f2b83a', x + 8, y + 8, 4); r(7, 4, 2, 8, '#b8860b'); r(4, 4, 2, 2, '#fff3b0');
  } else if (id === 6) {   // gem
    for (let j = 0; j < 14; j++) { const half = j < 4 ? 3 + j : Math.round(7 - (j - 4) * 0.75); r(8 - half, 1 + j, half * 2, 1, j < 4 ? '#5ee6f0' : '#3cc5d4'); }
    r(4, 3, 2, 2, '#e4fdff'); r(6, 2, 3, 1, '#bff7fb'); r(9, 6, 2, 5, '#2aa3b0'); r(7, 8, 1, 4, '#7beef7');
  } else {   // weed
    r(7, 6, 2, 9, '#3f7a2c'); r(3, 3, 2, 8, '#4f9a2c'); r(11, 3, 2, 8, '#4f9a2c'); r(5, 8, 2, 6, '#6fae4a'); r(9, 8, 2, 6, '#6fae4a'); r(2, 1, 2, 3, '#6fae4a'); r(12, 1, 2, 3, '#6fae4a'); r(6, 13, 4, 2, '#6b4129');
  }
}
const RANK = r => r === 1 ? 'A' : r === 11 ? 'J' : r === 12 ? 'Q' : r === 13 ? 'K' : String(r);
export const CARD = {w: 48, h: 64};   // a playing card in art pixels; its symbol is drawn at 2x (a whole number: still crisp)
function card(g, x, y, c, border) {   // c = {r, k} (face) or null (back)
  R(g, border || C.ink, x - 1, y - 1, CARD.w + 2, CARD.h + 2); R(g, c ? '#f3e9d2' : '#5a3b8a', x, y, CARD.w, CARD.h);
  if (!c) { for (let j = 0; j < 15; j++) for (let i = 0; i < 11; i++) if ((i + j) % 2) R(g, '#7a5aa8', x + 2 + i * 4, y + 2 + j * 4, 4, 4); R(g, '#5a3b8a', x + 9, y + 14, 30, 36); TC(g, '?', x + 24, y + 36, C.gold, 'body'); return; }
  const col = c.k === 1 || c.k === 2 ? '#a8323f' : '#3e2a1f';
  T(g, RANK(c.r), x + 4, y + 11, col, 'body'); TR(g, RANK(c.r), x + CARD.w - 4, y + CARD.h - 4, col, 'body'); symSprite(g, c.k, x + 24, y + 34, 2, 2);
}
// ---------- the juice kit (presentation only: the rules never read it) ----------
// Every motion here runs on dt from the frame clock (never performance.now/Date for motion); smoothing uses 1 - exp(-k dt).
export const E = {
  lin: t => t, outQuad: t => 1 - (1 - t) * (1 - t), outCubic: t => 1 - Math.pow(1 - t, 3),
  outBack: t => { const c1 = 1.70158, u = t - 1; return 1 + (c1 + 1) * u * u * u + c1 * u * u; },
  outElastic: t => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1),
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const ease = (cur, tgt, k, dt) => cur + (tgt - cur) * (1 - Math.exp(-k * dt));
export const popScale = (age, dur, peak = 1.4) => (age >= dur ? 1 : 1 + (peak - 1) * (1 - E.outCubic(age / dur)));   // 1.4 -> 1
export const squash = (age, dur, amt = 0.3) => { if (age >= dur) return [1, 1]; const k = (1 - E.outElastic(age / dur)) * amt; return [1 + k, 1 - k]; };   // [sx, sy]: wide and flat, then springs back
const SPR = new Map();   // cached 1:1 sprites, drawn scaled with nearest neighbour (crisp)
export function sprite(g2, key, w, h, paint, cx, cy, sx = 1, sy = 1, o = {}) {
  let cv = SPR.get(key);
  if (!cv) { cv = document.createElement('canvas'); cv.width = w; cv.height = h; paint(cv.getContext('2d')); SPR.set(key, cv); }
  const dw = Math.round(w * sx), dh = Math.round(h * sy); if (dw < 1 || dh < 1) return;
  const put = img => {
    g2.imageSmoothingEnabled = false;
    if (o.rot) { g2.save(); g2.translate(Math.round(cx), Math.round(cy)); g2.rotate(o.rot); g2.drawImage(img, -(dw >> 1), -(dh >> 1), dw, dh); g2.restore(); }
    else g2.drawImage(img, Math.round(cx) - (dw >> 1), Math.round(cy) - (dh >> 1), dw, dh);
  };
  if (o.alpha !== undefined) g2.globalAlpha = o.alpha;
  put(cv);
  if (o.flash > 0) {   // a white flash on the thing that was hit
    let wv = SPR.get(key + '|w');
    if (!wv) { wv = document.createElement('canvas'); wv.width = w; wv.height = h; const c = wv.getContext('2d'); c.drawImage(cv, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); SPR.set(key + '|w', wv); }
    g2.globalAlpha = (o.alpha === undefined ? 1 : o.alpha) * Math.min(1, o.flash); put(wv);
  }
  g2.globalAlpha = 1;
}
export function line(g2, x0, y0, x1, y1, col, dash = 0) {   // a 1 px line on the art grid
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let err = dx - dy, n = 0;
  g2.fillStyle = col;
  for (let guard = 0; guard < 400; guard++) {
    if (!dash || Math.floor(n / dash) % 2 === 0) g2.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err; if (e2 > -dy) { err -= dy; x0 += sx; } if (e2 < dx) { err += dx; y0 += sy; } n++;
  }
}
const POPCOL = {ink: '#f4ecd8', green: '#7ed957', gold: '#ffd166', orange: '#ff8a5a', red: '#e0605a'};
// one effects object per open cabinet: shake (trauma), hit-stop, slow motion, flash, particles, rings, pops, flying coins, counters, the stamp
export function makeFx(snd) {
  let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const f = {rnd, parts: [], pops: [], rings: [], flies: [], tws: [], ctr: new Map(), st: null, trauma: 0, hs: 0, slow: 0, slowK: 0.4, fast: false, white: 0, t: 0};
  f.reset = () => { f.parts.length = f.pops.length = f.rings.length = f.flies.length = f.tws.length = 0; f.ctr.clear(); f.st = null; f.trauma = f.hs = f.slow = f.white = 0; };
  f.timeScale = () => (f.hs > 0 ? 0 : (f.slow > 0 ? f.slowK : 1) * (f.fast ? 3 : 1));
  f.shake = a => { f.trauma = Math.min(1, f.trauma + a); };   // offset = 3 px x trauma^2, trauma decays 1.5/s
  f.hitstop = s => { f.hs = Math.max(f.hs, s); };
  f.slowmo = (s, k = 0.4) => { f.slow = Math.max(f.slow, s); f.slowK = k; };
  f.flash = a => { f.white = Math.max(f.white, a); };
  f.burst = (x, y, n, cols, o = {}) => {   // 1-2 px squares with gravity; the colour steps through `cols` as they fade
    const sp = o.speed || 30, life = o.life || 0.4;
    for (let i = 0; i < n; i++) { const a = o.up ? -Math.PI * (0.15 + 0.7 * rnd()) : rnd() * Math.PI * 2, v = sp * (0.4 + 0.6 * rnd()); f.parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.up ? 0 : sp * 0.25), g: o.g === undefined ? 120 : o.g, life, max: life, s: rnd() < 0.3 ? 2 : 1, cols}); }
    if (f.parts.length > 320) f.parts.splice(0, f.parts.length - 320);
  };
  f.confetti = (x, y, n = 16) => {
    const set = [['#ffd166', '#e8a93a'], ['#7ed957', '#4f9a2c'], ['#5aa9e6', '#2f6da0'], ['#ff8fb8', '#d95c8a'], ['#ffffff', '#cfc8e8']];
    for (let i = 0; i < n; i++) { const a = -Math.PI * (0.1 + 0.8 * rnd()), v = 40 + 60 * rnd(), l = 0.9 + 0.5 * rnd(); f.parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 110, life: l, max: l, s: rnd() < 0.5 ? 2 : 1, cols: set[i % 5]}); }
  };
  f.pop = (x, y, txt, kind = 'ink', big = false, o = {}) => f.pops.push({x, y, txt: String(txt), kind, t: 0, dur: o.dur || 0.6, big, rise: o.rise === undefined ? 10 : o.rise});   // a number that rises (default ~10 px) over 0.6 s (outCubic) and fades; always in clear space (the caller picks the spot)
  f.ring = (x, y, col, r, dur = 0.3) => f.rings.push({x, y, col, r, t: 0, dur});
  f.fly = (x0, y0, x1, y1, n, col, dur, on, via) => { for (let i = 0; i < n; i++) f.flies.push({x0, y0, x1, y1, t: -i * 0.035, dur, col, on, i, via, arc: via ? 0 : 10 + rnd() * 8}); };   // via [x, y]: a curve that bends through that point
  f.tween = (dur, fn, ease = E.outCubic, done) => f.tws.push({t: 0, dur, ease, fn, done});
  f.count = (id, tgt, snap) => {   // a number that ticks up to `tgt` (big totals tick faster, the pitch rises)
    let c = f.ctr.get(id); if (!c) { c = {v: tgt, t: tgt, from: tgt, tk: 0, last: Math.floor(tgt)}; f.ctr.set(id, c); }
    if (snap) { c.v = c.from = tgt; c.last = Math.floor(tgt); } else if (tgt !== c.t) c.from = c.v;
    c.t = tgt; return c.v;
  };
  f.countFrom = (id, from, tgt) => { f.ctr.set(id, {v: from, t: tgt, from, tk: 0, last: Math.floor(from)}); };
  f.val = (id, d = 0) => { const c = f.ctr.get(id); return c ? c.v : d; };
  f.stamp = (text, col, sub) => { f.st = {text, col, sub, t: 0}; };
  f.off = () => { const a = f.trauma * f.trauma * 3; return a < 0.35 ? [0, 0] : [Math.round(a * Math.sin(f.t * 83.1)), Math.round(a * Math.sin(f.t * 71.3 + 1.7))]; };
  f.update = dt => {
    dt = Math.min(dt, 2); f.t += dt; f.trauma = Math.max(0, f.trauma - 1.5 * dt); f.white = Math.max(0, f.white - dt / 0.12);
    if (f.st) f.st.t += dt;
    for (const c of f.ctr.values()) {
      if (c.v < c.t) {
        const rate = Math.max(30, (c.t - c.from) / 0.35); c.v = Math.min(c.t, c.v + rate * dt);
        c.tk -= dt; if (Math.floor(c.v) > c.last) { c.last = Math.floor(c.v); if (c.tk <= 0) { c.tk = clamp(0.06 / (1 + (c.t - c.from) / 150), 0.025, 0.06); snd('hover', 0.35, 1 + 0.6 * clamp((c.v - c.from) / Math.max(1, c.t - c.from), 0, 1)); } }
      } else if (c.v > c.t) { c.v = Math.max(c.t, c.v - Math.max(60, (c.v - c.t) / 0.3) * dt); c.last = Math.floor(c.v); }
    }
    if (f.hs > 0) { f.hs = Math.max(0, f.hs - dt); return; }   // hit-stop: the picture holds still
    if (f.slow > 0) f.slow = Math.max(0, f.slow - dt);
    let left = (f.slow > 0 ? f.slowK : 1) * dt;
    while (left > 1e-6) {   // sub-steps so a long frame never tunnels
      const d = Math.min(left, 1 / 60); left -= d;
      for (const p of f.parts) { p.life -= d; p.vy += p.g * d; p.x += p.vx * d; p.y += p.vy * d; }
      for (const p of f.pops) p.t += d;
      for (const r of f.rings) r.t += d;
      for (const y of f.flies) { y.t += d; if (y.t >= y.dur && !y.done) { y.done = true; if (y.on) y.on(y.i); } }
      for (const w of f.tws) { w.t += d; w.fn(w.ease(clamp(w.t / w.dur, 0, 1))); if (w.t >= w.dur) { w.dead = true; if (w.done) w.done(); } }
    }
    f.parts = f.parts.filter(p => p.life > 0); f.pops = f.pops.filter(p => p.t < p.dur); f.rings = f.rings.filter(r => r.t < r.dur); f.flies = f.flies.filter(y => !y.done); f.tws = f.tws.filter(w => !w.dead);
  };
  f.draw = g2 => {
    for (const p of f.parts) { const k = clamp(Math.floor((1 - p.life / p.max) * p.cols.length), 0, p.cols.length - 1); R(g2, p.cols[k], p.x, p.y, p.s, p.s); }
    for (const r of f.rings) {
      const u = r.t / r.dur, rad = r.r * E.outCubic(u), n = Math.max(8, Math.round(rad * 3));
      g2.globalAlpha = 1 - u; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; R(g2, r.col, r.x + Math.cos(a) * rad, r.y + Math.sin(a) * rad, 1, 1); } g2.globalAlpha = 1;
    }
    for (const y of f.flies) { if (y.t < 0) continue; const e = E.outCubic(clamp(y.t / y.dur, 0, 1)); let x = y.x0 + (y.x1 - y.x0) * e, yy = y.y0 + (y.y1 - y.y0) * e - Math.sin(Math.PI * e) * y.arc; if (y.via) { const m = 1 - e; x = m * m * y.x0 + 2 * m * e * y.via[0] + e * e * y.x1; yy = m * m * y.y0 + 2 * m * e * y.via[1] + e * e * y.y1; } R(g2, y.col, x - 1, yy - 1, 2, 2); R(g2, '#fff', x - 1, yy - 1, 1, 1); }
    for (const p of f.pops) {
      const u = p.t / p.dur, y = p.y - p.rise * E.outCubic(Math.min(1, u)), a = u > 0.75 ? (1 - u) / 0.25 : 1, st = p.big ? 'body' : 'small', hw = measure(st, p.txt).w >> 1, x = clamp(p.x, hw + 2, W - hw - 3);
      g2.globalAlpha = a; TC(g2, p.txt, x + 1, y + 1, '#120e22', st); TC(g2, p.txt, x, y, POPCOL[p.kind] || p.kind, st); g2.globalAlpha = 1;
    }
    if (f.st) {   // the stamp slams in: scale 1.9x -> 1x (outBack) of its 3x size
      const s = f.st, u = clamp(s.t / 0.28, 0, 1), sc = 3 * (1.9 - 0.9 * E.outBack(u));
      g2.globalAlpha = 0.97 * Math.min(1, s.t / 0.12); R(g2, '#120e22', 0, 34, 160, 52); g2.globalAlpha = 1;   // the band holds the letters (rows 38-70) and, 4 px below them, the sub line
      const w = measure('body', s.text).w + 3;
      sprite(g2, 'stamp:' + s.text + s.col, w, 11, c => { drawText(c, 'body', s.text, 1, 9, '#120e22'); drawText(c, 'body', s.text, 0, 8, s.col); }, 80, 54, sc, sc);
      if (s.sub && s.t > 0.3) TC(g2, s.sub, 80, 80, '#cdb8e8');
    }
    if (f.white > 0.01) { g2.globalAlpha = Math.min(0.7, f.white); R(g2, '#fff', 0, 0, W, H); g2.globalAlpha = 1; }
  };
  return f;
}

// the score readout every cabinet shares: "SCORE n/target" and a bar that fills toward the target; reaching it fires a burst, a ring and a check mark.
// hudTick runs in juice (events), hudDraw in draw. The text sits in rows 1-5, the bar in rows 7-9 and ends at x 76; nothing else is drawn in that corner.
const BAR = {x: 4, y: 7, w: 72, h: 3};
function hudTick(info, K, target) {
  const {fx, v} = info, sc = fx.val('score', 0);
  if (v.hudOk === undefined) { v.hudOk = sc >= target; v.hudT = -9; return; }
  if (!v.hudOk && sc >= target && target > 0) {
    v.hudOk = true; v.hudT = fx.t; fx.burst(BAR.x + BAR.w, BAR.y + 1, 16, ['#ffffff', '#ffd166', '#e8a93a', '#6d4388'], {speed: 50, life: 0.5, up: true}); fx.ring(BAR.x + BAR.w, BAR.y + 1, '#ffd166', 9, 0.35); K.snd('pp_arc_goal', 1, 1);
  }
}
function hudDraw(g2, info, K, sc, target) {
  const {fx, v} = info, p = clamp(sc / Math.max(1, target), 0, 1), done = sc >= target, age = fx.t - (v.hudT === undefined ? -9 : v.hudT);
  T(g2, 'SCORE ' + sc + '/' + target, BAR.x, 6, done ? C.green : C.ink);
  R(g2, C.line, BAR.x, BAR.y, BAR.w, BAR.h);
  const w = Math.round(BAR.w * p), flash = age < 0.4 && Math.floor(age * 20) % 2 === 0;
  if (w > 0) { const col = flash ? '#fff' : done ? C.gold : p > 0.66 ? C.green : C.blue; R(g2, col, BAR.x, BAR.y, w, BAR.h); R(g2, flash ? '#fff' : done ? '#fff0b0' : p > 0.66 ? '#c4ff9f' : '#c8eeff', BAR.x, BAR.y, w, 1); }
  if (done) {   // a shine runs along the full bar, and the check mark pops in beside it
    const sx = BAR.x + ((fx.t * 40) % (BAR.w + 24)) - 12; g2.save(); g2.beginPath(); g2.rect(BAR.x, BAR.y, BAR.w, BAR.h); g2.clip(); g2.globalAlpha = 0.55; R(g2, '#fff', sx, BAR.y, 3, BAR.h); g2.restore(); g2.globalAlpha = 1;
    const k = age < 0.2 ? 1 : 0; R(g2, C.green, BAR.x + BAR.w + 4, BAR.y + 1 - k, 1, 1); R(g2, C.green, BAR.x + BAR.w + 5, BAR.y + 2 - k, 1, 1); R(g2, C.green, BAR.x + BAR.w + 6, BAR.y + 1 - k, 1, 1); R(g2, C.green, BAR.x + BAR.w + 7, BAR.y - k, 1, 1); R(g2, C.green, BAR.x + BAR.w + 8, BAR.y - 1 - k, 1, 1);
  }
}

const symSprite = (g2, id, cx, cy, sx = 1, sy = 1, o) => sprite(g2, 'sym' + id, 16, 16, c => drawSymbol(c, id, 8, 8), cx, cy, sx, sy, o);
// the drawing kit handed to every cabinet's draw(g2, g, c, info, K) and juice(g, c, info, K); info = {now, cost, v (view scratch of this floor), fx, dt}
export const K = {W, H, C, R, T, TC, TR, ball, disc, symbol: drawSymbol, card, rank: RANK, E, sprite, line, popScale, squash, ease, sym: symSprite, hudTick, hud: hudDraw, CARD, snd: () => {}};


// ---------- small pixel icons for the run strip (1 art px = 2 CSS px) ----------
const ico = (w, h, fill, d) => `<svg class="ai" style="width:calc(var(--u)*${w});height:calc(var(--u)*${h})" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges"><path fill="${fill}" d="${d}"/></svg>`;
const ICON = {
  heart: ico(7, 6, '#e0605a', 'M1 0h2v1H1zM4 0h2v1H4zM0 1h7v2H0zM1 3h5v1H1zM2 4h3v1H2zM3 5h1v1H3z'),
  chip: ico(6, 6, '#5aa9e6', 'M2 0h2v1H2zM1 1h4v4H1zM0 2h6v2H0zM2 5h2v1H2z'),
  ticket: ico(8, 5, '#ffd166', 'M0 0h8v2H7v1h1v2H0V3h1V2H0z'),
};
const RARITY = {common: 'COMMON', rare: 'RARE', legendary: 'LEGENDARY'};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ---------- the overlay ----------
// env: {$, s () -> the game state, S (sim.js), A (audio), toast, fmt, say, BUILDINGS, readOnly () -> bool, save, onOpen, onClose}
export function initArcadeUI(env) {
  const {$, S, A, toast, fmt, say, BUILDINGS} = env, cv = $('arcCv'), g2 = cv.getContext('2d'), root = $('arc'), pane = $('arcPane'), padEl = $('arcPad'), strip = $('arcStrip');
  const own = document.createElement('div'); own.id = 'arcOwn'; own.className = 'arc-own'; padEl.before(own);   // the run's charms and pieces, under the screen
  const scr = cv.parentElement, vp = document.createElement('div'), sh = document.createElement('div');   // screen > clip > shaken layer > canvas + pane
  vp.className = 'arc-vp'; sh.className = 'arc-sh'; scr.appendChild(vp); vp.appendChild(sh); sh.append(cv, pane);
  const TEST = new URLSearchParams(location.search).has('test');
  const cuItem = el => { const f = el.dataset.from === undefined ? 0 : Number(el.dataset.from); return {el, to: Number(el.dataset.count), v: f, shown: f, from: f}; };
  const tix = () => { const t = st().arcade.tickets || 0, f = ui.tixSeen === undefined ? t : ui.tixSeen; return `<i data-count="${t}" data-from="${f}">${fmt(f)}</i>`; };
  const lastSnd = {}, MINGAP = {pp_arc_tick: 0.04, pp_arc_clink: 0.05, pp_arc_ding: 0.06, pp_arc_flip: 0.1};   // seconds between two plays of the quiet repeat sounds: a few per frame at most, never a rattle
  const snd = (name, vol = 1, rate = 1) => { const n = performance.now() / 1000; if (MINGAP[name] && n - (lastSnd[name] || -9) < MINGAP[name]) return; lastSnd[name] = n; if (env.A.fx) env.A.fx(name, vol, rate); };
  K.snd = snd;
  const fx = makeFx(snd), HOLD = 0.9;   // HOLD: seconds the floor stays on screen under the stamp before the next screen
  const ui = {on: false, cab: null, tab: 'play', heat: 0, held: [], fc: null, keyPane: '', keyPad: '', keyStrip: '', keyOwn: '', tip: '', sure: false, f: 2, lw: 0, lh: 0, lay: true, ph: '', endT: -1, auto: false, vG: null, v: {}, cu: [], shake: ''};
  const st = () => env.s, runOf = () => { const r = st().arcade.run; return r && r.cab === ui.cab ? r : null; };
  const mod = () => CAB[ui.cab];

  function open(kind) {
    const s = st(), why = env.readOnly() ? 'This save is read-only' : S.arcadeProblem(s, kind);
    if (why) { A.ui('deny'); toast(why + '.'); return false; }
    ui.on = true; fx.reset(); fx.fast = false; ui.vG = null; ui.ph = ''; ui.endT = -1; ui.auto = false; ui.lay = true; ui.cab = kind; ui.tab = 'play'; ui.heat = Math.min(ui.heat, s.arcade.heat[kind]); ui.held = []; ui.keyPane = ui.keyPad = ui.keyStrip = ui.keyOwn = ''; ui.tip = ''; ui.sure = false;
    S.arcadeOpen(s, true); root.classList.add('on'); $('arcTitle').textContent = BUILDINGS[kind].label.toUpperCase(); A.ui('open');
    layout(); if (env.onOpen) env.onOpen(); frame(); return true;
  }
  function close() {
    if (!ui.on) return;
    const r0 = st().arcade.run; if (r0 && r0.g) r0.g.ts = 1;
    ui.on = false; S.arcadeOpen(st(), false); root.classList.remove('on'); A.ui('close'); env.save(); if (env.onClose) env.onClose();
  }
  const act = (what, arg) => S.arcadeAct(st(), what, arg);

  // the largest whole-number scale F whose cabinet still fits the page (recomputed on resize and when the charm row changes)
  function layout() {
    const cab = root.firstElementChild, r0 = root.getBoundingClientRect(); if (!r0.width) return;
    let f = 1; cab.style.maxWidth = 'none';   // measure the natural size
    for (let k = 8; k >= 1; k--) { root.style.setProperty('--af', k); const r = cab.getBoundingClientRect(); if (r.width <= r0.width - 8 - 4 * k && r.height <= r0.height - 8 - 8 * k) { f = k; break; } }
    cab.style.maxWidth = ''; root.style.setProperty('--af', f); ui.f = f; ui.lw = r0.width; ui.lh = r0.height; ui.lay = false;
  }
  const sq = n => { n.classList.remove('sq'); void n.offsetWidth; n.classList.add('sq'); };
  const busy = () => { const run = runOf(); return !!run && ((run.phase === 'floor' && mod().busy && mod().busy(run.g)) || (run.phase === 'floorend' && ui.endT >= 0 && ui.endT < HOLD)); };

  // ---------- the bar under the title: tabs in the lobby, the 8-floor map and the run's purse during a run ----------
  function buildStrip(run) {
    const s = st(), A_ = s.arcade;
    if (!run) return `<div class="arc-tabs">${[['play', 'PLAY'], ['prizes', 'PRIZES'], ['codex', 'CODEX']].map(([k, n]) => `<button class="arc-tab${ui.tab === k ? ' on' : ''}" data-a="tab" data-i="${k}">${n}</button>`).join('')}<span class="arc-st">${ICON.ticket}${fmt(A_.tickets)}</span></div>`;
    let pips = ''; for (let f = 1; f <= ARCADE.floors; f++) pips += `<i class="arc-pip${f <= run.cleared ? ' done' : f === run.floor && run.phase !== 'won' ? ' cur' : ''}${f === ARCADE.floors ? ' boss' : ''}">${f === ARCADE.floors ? 'B' : f}</i>`;
    return `<div class="arc-map">${pips}</div><span class="arc-st">${ICON.heart}${run.hearts}</span><span class="arc-st">${ICON.chip}${run.chips}</span><span class="arc-st">${ICON.ticket}${tix()}</span>${run.heat ? `<span class="arc-st heat">H${run.heat}</span>` : ''}`;
  }
  // ---------- the panes (DOM inside the screen) ----------
  const card = (i, id, extra = '') => { const it = itemOf(ui.cab, id); return `<button class="arc-card r-${it.rar}" data-a="pick" data-i="${i}"><b>${esc(it.name)}<i>${RARITY[it.rar]}${it.stack ? ' - STACKS' : ''}</i></b><span>${esc(it.text)}</span>${extra}</button>`; };
  function paneHtml(run) {
    const s = st(), A_ = s.arcade, m = mod();
    if (!run) {
      if (ui.tab === 'prizes') {
        const rows = PRIZES.filter(p => !p.cab || p.cab === ui.cab).map(p => {
          const own = A_.unlocks[p.id];
          return `<div class="arc-row${own ? ' own' : ''}"><span><b>${esc(p.name)}</b>${esc(p.text)}</span>${own ? '<em>OWNED</em>' : `<button class="arc-mini" data-a="prize" data-i="${p.id}"${A_.tickets < p.cost ? ' disabled' : ''}>${ICON.ticket}${p.cost}</button>`}</div>`;
        }).join('');
        return `<div class="arc-h">PRIZE COUNTER<span>${ICON.ticket}${tix()}</span></div>${rows}`;
      }
      if (ui.tab === 'codex') {
        const cx = A_.codex[ui.cab];
        const seenIt = m.items.filter(it => cx[it.id] && cx[it.id].seen), left = m.items.length - seenIt.length;
        const rows = seenIt.map(it => { const e = cx[it.id]; return `<div class="arc-row"><span><b class="r-${it.rar}">${esc(it.name)}</b>${esc(it.text)}</span><em>${e.runs} ${e.runs === 1 ? 'RUN' : 'RUNS'}<br>BEST F${e.best}</em></div>`; }).join('');
        const locks = left ? `<div class="arc-locks"><span>${left} NOT SEEN YET</span>${'<i>?</i>'.repeat(left)}</div>` : '';
        return `<div class="arc-h">CODEX<span>${seenIt.length}/${m.items.length}</span></div>${rows}${locks}`;
      }
      const bn = ARCADE_BONUS[ui.cab], got = A_.beat[ui.cab], h = ui.heat, hmax = A_.heat[ui.cab];
      const rules = ['', 'Shops cost 1 chip more.', 'One fewer draft offer.', 'Bosses get a second twist.', 'No free reroll.'];
      const heatRules = [1, 2, 3, 4, 5].filter(n => n <= h).map(n => rules[n - 1] ? '' : '').join('');
      return `<div class="arc-lobby"><div class="arc-stat"><span>BEST</span><b>${A_.best[ui.cab]}/${ARCADE.floors}</b></div>
        <div class="arc-stat"><span>CLEARS</span><b>${A_.clears[ui.cab].reduce((a, b) => a + b, 0)}</b></div>
        <div class="arc-stat"><span>RUNS</span><b>${A_.plays[ui.cab]}</b></div>
        <div class="arc-stat bonus${got ? ' got' : ''}"><span>${got ? 'BONUS' : 'CLEAR ALL 8 FOR'}</span><b>${esc(bn.text.toUpperCase())}</b></div>
        <div class="arc-heat"><button class="arc-mini" data-a="heat" data-i="-1"${h <= 0 ? ' disabled' : ''}>-</button><b>HEAT ${h}</b><button class="arc-mini" data-a="heat" data-i="1"${h >= hmax ? ' disabled' : ''}>+</button></div>
        <div class="arc-note">${h ? `Targets +${Math.round((Math.pow(1 + ARCADE.heat.target * h, 2) - 1) * 100)}%, coin prizes +${Math.round(ARCADE.heat.coin * h * 100)}%.${h >= 2 ? ' Shops cost 1 chip more.' : ''}${h >= 3 ? ' One fewer draft offer.' : ''}${h >= 4 ? ' Bosses get a second twist.' : ''}${h >= 5 ? ' No free reroll.' : ''}` : 'Clear all 8 floors to unlock Heat 1.'}${heatRules}</div></div>`;
    }
    if (run.phase === 'kit') return `<div class="arc-h">STARTING KIT</div><div class="arc-cards">${run.offers.map((id, i) => card(i, id)).join('')}</div>`;
    if (run.phase === 'floorend') {
      const r = run.res, boss = run.floor === ARCADE.floors;
      return `<div class="arc-end ${r.ok ? 'ok' : 'bad'}"><div class="arc-big">${r.ok ? (boss ? 'BOSS BEATEN!' : 'FLOOR ' + run.floor + ' CLEARED') : 'FLOOR ' + run.floor + ' MISSED'}</div>
        <div class="arc-line">SCORE <i data-count="${r.score}">0</i> / ${fmt(r.target)}</div>
        ${r.ok ? `<div class="arc-line">${ICON.chip} +${r.chips} CHIPS &nbsp; ${ICON.ticket} +${r.tickets} TICKETS</div>` : `<div class="arc-line">${ICON.heart} ${run.hearts} ${run.hearts === 1 ? 'HEART' : 'HEARTS'} LEFT${run.hearts <= 0 ? ' - RUN OVER' : ' - TRY THE FLOOR AGAIN'}</div>`}</div>`;
    }
    if (run.phase === 'draft') return `${run.res && run.res.ok ? `<div class="arc-h"><span>FLOOR ${run.floor} CLEARED</span><span>${ICON.chip}+<i data-count="${run.res.chips}">0</i> ${ICON.ticket}+<i data-count="${run.res.tickets}">0</i></span></div><div class="arc-sub">SCORE <i data-count="${run.res.score}">0</i> / ${fmt(run.res.target)} - PICK ONE</div>` : '<div class="arc-h">DRAFT<span>PICK ONE</span></div>'}<div class="arc-cards">${run.offers.map((id, i) => card(i, id)).join('')}</div>`;
    if (run.phase === 'shop') {
      const items = run.shop.items.map((it, i) => { const d = itemOf(ui.cab, it.id); return `<div class="arc-row${it.sold ? ' own' : ''}"><span><b class="r-${d.rar}">${esc(d.name)}</b>${esc(d.text)}</span>${it.sold ? '<em>SOLD</em>' : `<button class="arc-mini" data-a="buy" data-i="${i}"${run.chips < it.price ? ' disabled' : ''}>${ICON.chip}${it.price}</button>`}</div>`; }).join('');
      const rem = run.shop.removed ? [] : m.removable(ctxOfRun(run));
      const rr = rem.map(id => { const d = itemOf(ui.cab, id); return `<div class="arc-row"><span><b>REMOVE ${esc(d ? d.name : id)}</b>Take it out for good.</span><button class="arc-mini" data-a="remove" data-i="${id}"${run.chips < ARCADE.removeCost ? ' disabled' : ''}>${ICON.chip}${ARCADE.removeCost}</button></div>`; }).join('');
      return `<div class="arc-h">SHOP<span>${ICON.chip}${run.chips}</span></div>${items}${rr}`;
    }
    // won / lost
    const won = run.phase === 'won', bn = ARCADE_BONUS[ui.cab];
    return `<div class="arc-end ${won ? 'ok' : 'bad'}"><div class="arc-big">${won ? 'CABINET CLEARED!' : 'RUN OVER'}</div>
      <div class="arc-line">FLOORS ${run.cleared}/${ARCADE.floors}${run.heat ? ' - HEAT ' + run.heat : ''}</div>
      <div class="arc-line">${run.payout ? `PAID ${fmt(run.payout)} COINS` : 'PAID NOTHING'}</div>
      <div class="arc-line">${ICON.ticket} +${run.tickets} TICKETS THIS RUN</div>
      ${run.first ? `<div class="arc-line gold">BONUS FOR GOOD: ${esc(bn.text.toUpperCase())}</div>` : ''}</div>`;
  }
  // the run's charms and pieces: one chip each with its name (x2 when you own two); a tap shows what it does
  function ownHtml(items) {
    if (!items.length) return '';
    const n = new Map(); for (const id of items) n.set(id, (n.get(id) || 0) + 1);
    const chips = [...n].map(([id, k]) => { const it = itemOf(ui.cab, id); return it ? `<button class="arc-chip r-${it.rar}${ui.tip === id ? ' on' : ''}" data-a="tip" data-i="${id}" title="${esc(it.text)}">${esc(it.name.toUpperCase())}${k > 1 ? ' x' + k : ''}</button>` : ''; }).join('');
    const tip = ui.tip && n.has(ui.tip) ? itemOf(ui.cab, ui.tip) : null;
    return `<div class="arc-chips">${chips}</div>` + (tip ? `<div class="arc-tip"><b>${esc(tip.name)}</b> ${esc(tip.text)}</div>` : '');
  }
  function padSpec(run) {   // [{id, label, kind, hold, primary, disabled, arg}]
    const s = st();
    if (!run) { const cost = S.arcadeCost(s); return [{id: 'start', label: `START RUN ${fmt(cost)}`, kind: 'go', primary: ui.tab === 'play', disabled: s.coins < cost || !mod().ready}, {id: 'close', label: 'CLOSE'}]; }
    switch (run.phase) {
      case 'kit': return [{id: 'skip', label: 'SKIP'}];
      case 'floor': return mod().pad(run.g, ctxOfRun(run));
      case 'floorend': return [{id: 'next', label: run.res.ok ? 'CONTINUE' : run.hearts <= 0 ? 'SEE RESULT' : 'TRY AGAIN', kind: 'go', primary: true}];
      case 'draft': return [{id: 'reroll', label: run.rerolls > 0 ? `REROLL (${run.rerolls} FREE)` : `REROLL ${ARCADE.rerollCost}`, disabled: run.rerolls <= 0 && run.chips < ARCADE.rerollCost}, {id: 'skip', label: 'SKIP'}];
      case 'shop': return [{id: 'leave', label: 'LEAVE SHOP', kind: 'go', primary: true}];
      default: return [{id: 'finish', label: 'DONE', kind: 'go', primary: true}];
    }
  }
  function buildPad(run) {
    const spec = padSpec(run);
    padEl.innerHTML = spec.map((b, i) => `<button class="arc-b${b.kind ? ' ' + b.kind : ''}" data-a="${b.id}" data-p="${i}"${b.hold ? ` data-hold="${b.hold}"` : ''}${b.primary ? ' data-primary="1"' : ''}></button>`).join('');
    ui.spec = spec; patchPad(spec);
  }
  function patchPad(spec) {   // text and disabled flags only: the buttons themselves stay
    const nodes = padEl.children;
    spec.forEach((b, i) => { const n = nodes[i]; if (!n) return; if (n.textContent !== b.label) n.textContent = b.label; if (n.disabled !== !!b.disabled) n.disabled = !!b.disabled; });
    ui.spec = spec;
  }

  // ---------- one frame: the state may have changed (the sim ticks), so sync the DOM and draw the floor ----------
  function frame(fdt) {   // fdt = the game loop's frame dt (seconds); none when the cabinet opens
    if (!ui.on) return;
    const s = st(), run = runOf(), other = s.arcade.run && !run;
    if (other || !s.arcade.run && ui.cab && !CAB[ui.cab]) { close(); return; }
    const raw = fdt > 0 ? Math.min(TEST ? 5 : 0.1, fdt) : 0, dt = raw * (fx.fast ? 3 : 1);   // the frame clock's even dt; a tap runs everything at 3x
    const phase = run ? run.phase : '';
    if (phase !== ui.ph) {   // a floor just ended: the stamp slams in over the frozen floor
      ui.ph = phase; ui.endT = phase === 'floorend' ? 0 : -1; ui.auto = false;
      if (phase === 'floorend') {
        const r = run.res, boss = run.floor === ARCADE.floors;
        fx.stamp(r.ok ? (boss ? 'BOSS' : 'CLEAR') : 'MISS', r.ok ? C.gold : C.red, `SCORE ${r.score} / ${r.target}`);
        fx.shake(0.7); fx.flash(0.45); fx.hitstop(0.05); snd(r.ok ? (boss ? 'pp_arc_boss' : 'pp_arc_stamp') : 'pp_arc_crack', 1, 1); A.ui(r.ok ? 'goal' : 'deny'); if (r.ok) fx.confetti(80, 60, boss ? 44 : 26);
      }
    }
    if (ui.endT >= 0) ui.endT += dt;
    const floor = phase === 'floor', inGame = floor || (phase === 'floorend' && ui.endT < HOLD);
    if (fx.fast && !busy()) fx.fast = false;
    fx.update(dt);
    if (phase === 'floorend' && ui.endT >= HOLD && run.res.ok && !ui.auto) { ui.auto = true; press('next'); return; }   // a cleared floor goes straight on to the draft
    if (floor && ui.held.length) for (const h of ui.held) S.arcadeAct(s, 'move', h * dt);
    const ks = (run ? 'r' : 'l') + JSON.stringify([ui.tab, run && [run.cleared, run.floor, run.hearts, run.chips, run.tickets, run.phase === 'won']]) + s.arcade.tickets;
    if (ks !== ui.keyStrip) { ui.keyStrip = ks; strip.innerHTML = buildStrip(run); ui.cuS = [...strip.querySelectorAll('[data-count]')].map(cuItem); }
    $('arcGive').style.display = run && run.phase !== 'won' && run.phase !== 'lost' ? '' : 'none';
    const sure = ui.sure ? 'SURE?' : 'GIVE UP'; if ($('arcGive').textContent !== sure) $('arcGive').textContent = sure;
    const kp = inGame ? 'floor' : JSON.stringify([ui.cab, ui.tab, ui.heat, run && [run.phase, run.floor, run.hearts, run.chips, run.rerolls, run.offers, run.shop && [run.shop.items.map(i => i.sold), run.shop.removed], run.res, run.payout]]) + (run ? '' : [s.arcade.tickets, Object.keys(s.arcade.unlocks).length, s.arcade.plays[ui.cab]].join());
    if (kp !== ui.keyPane) {
      const top = pane.scrollTop; ui.keyPane = kp; cv.style.display = inGame ? 'block' : 'none'; pane.style.display = inGame ? 'none' : 'block';
      if (!inGame) {
        pane.innerHTML = paneHtml(run); pane.scrollTop = ui.keyPane === ui.lastPaneKey ? top : 0; ui.lastPaneKey = kp;
        pane.classList.remove('in'); void pane.offsetWidth; pane.classList.add('in');   // screen change: a 0.2 s slide-in
        ui.cu = [...pane.querySelectorAll('[data-count]')].map(cuItem);
        if (ui.landed) { ui.landed = false; pane.classList.add('land'); } else pane.classList.remove('land');   // after a pick or a buy the new screen's chips and pips pop once
      }
    }
    for (const c of ui.cu.concat(ui.cuS || [])) {   // numbers on the result screens and the ticket totals tick up (big ones faster)
      if (c.v >= c.to) { if (c.shown !== c.to) { c.shown = c.to; c.el.textContent = c.to; } continue; }
      c.v = Math.min(c.to, c.v + Math.max(25, c.to / 0.4) * dt); const n = Math.floor(c.v);
      if (n !== c.shown) { c.shown = n; c.el.textContent = n; if (!c.tk || fx.t - c.tk > 0.05) { c.tk = fx.t; snd('pp_arc_clink', 1, 1 + 0.5 * c.v / Math.max(1, c.to)); } }
    }
    ui.tixSeen = st().arcade.tickets;
    const pk = floor ? 'floor:' + ui.cab + ':' + run.floor : run ? run.phase + ':' + (run.offers ? run.offers.join() : '') : 'lobby:' + ui.tab;
    if (pk !== ui.keyPad) { ui.keyPad = pk; buildPad(run); } else patchPad(padSpec(run));
    const owned = run && run.phase !== 'won' && run.phase !== 'lost' ? run.items : [], ok = owned.join() + '|' + (owned.includes(ui.tip) ? ui.tip : '');
    if (ok !== ui.keyOwn) { ui.keyOwn = ok; own.innerHTML = ownHtml(owned); ui.lay = true; }
    const rr = root.getBoundingClientRect(); if (ui.lay || rr.width !== ui.lw || rr.height !== ui.lh) layout();
    if (inGame) {
      const g = run.g, m = mod(), cx = ctxOfRun(run);
      if (ui.vG !== g) { ui.vG = g; ui.v = {}; fx.reset(); fx.fast = false; }
      g.ts = fx.timeScale();
      const info = {now: fx.t, cost: run.cost, v: ui.v, fx, dt};
      if (m.juice) m.juice(g, cx, info, K);
      g2.imageSmoothingEnabled = false; R(g2, C.bg, 0, 0, W, H);
      m.draw(g2, g, cx, info, K); fx.draw(g2);
      const o = fx.off(), t = o[0] * ui.f + 'px,' + o[1] * ui.f + 'px'; if (t !== ui.shake) { ui.shake = t; sh.style.transform = `translate(${t})`; }
    } else if (ui.shake !== '0px,0px') { ui.shake = '0px,0px'; sh.style.transform = ''; }
    if (!run && ui.tab === 'play') { const b = padEl.querySelector('[data-a="start"]'); if (b && b.textContent !== ui.spec[0].label) b.textContent = ui.spec[0].label; }
  }
  function flash() { const el = root.firstElementChild; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }

  // ---------- input ----------
  function press(id, arg, node) {
    const s = st(), run = runOf();
    switch (id) {
      case 'close': close(); return;
      case 'tab': ui.tab = arg; A.ui('click'); return;
      case 'heat': ui.heat = Math.max(0, Math.min(s.arcade.heat[ui.cab], ui.heat + Number(arg))); A.ui('click'); return;
      case 'start': { const why = S.arcadeStart(s, ui.cab, ui.heat); if (why) { A.ui('deny'); toast(why === 'Not enough coins' ? `A run costs ${fmt(S.arcadeCost(s))} coins.` : why + '.'); } else { A.ui('buy'); env.save(); ui.keyPane = ''; } return; }
      case 'tip': ui.tip = ui.tip === arg ? '' : arg; A.ui('click'); return;
      case 'prize': if (act('prize', arg)) { A.ui('buy'); env.save(); } else A.ui('deny'); return;
      case 'giveup': if (!ui.sure) { ui.sure = true; A.ui('click'); } else { ui.sure = false; act('giveup'); env.save(); } return;
      default: break;
    }
    if (!run) return;
    const i = arg === undefined ? undefined : /^\d+$/.test(String(arg)) ? Number(arg) : arg;
    if (id === 'pick' || id === 'buy') ui.landed = true;
    if (act(id, id === 'pick' || id === 'buy' ? i : id === 'remove' ? arg : 0)) { A.ui(id === 'drop' ? 'place' : id === 'buy' || id === 'pick' ? 'buy' : 'click'); if (id !== 'drop') env.save(); } else if (id !== 'drop') A.ui('deny');
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled || b.dataset.hold || (b.dataset.a === 'drop')) return;
    if (b.id !== 'arcGive') ui.sure = false;
    press(b.dataset.a, b.dataset.i, b);
  });
  root.addEventListener('pointerdown', e => {
    const b = e.target.closest('[data-a]');
    if (b && !b.disabled) sq(b);   // pressed buttons squash
    if (e.target === cv && busy()) { e.preventDefault(); fx.fast = true; return; }   // a tap while it animates plays it at 3x
    if (b && b.id === 'arcGive') return;
    if (b && !b.disabled && b.dataset.hold) { e.preventDefault(); ui.held.push(Number(b.dataset.hold)); return; }
    if (b && !b.disabled && b.dataset.a === 'drop') { e.preventDefault(); press('drop', undefined, b); return; }   // acts on pointerdown: a drop is never late
    if (e.target === cv) { e.preventDefault(); ui.drag = true; point(e); }
  });
  const point = e => { const r = cv.getBoundingClientRect(), run = runOf(); if (run && run.phase === 'floor') S.arcadeAct(st(), 'point', (e.clientX - r.left) / r.width * W - W / 2); };
  addEventListener('pointermove', e => { if (ui.drag && ui.on) point(e); });
  const up = () => { ui.drag = false; ui.held = []; };
  addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('blur', up);
  root.addEventListener('mousedown', e => { if (e.target.closest('.arc-b, .arc-mini, .arc-card, .arc-tab, .arc-chip')) e.preventDefault(); });   // a pressed button never takes keyboard focus
  $('arcX').onclick = () => close();
  root.addEventListener('animationend', e => e.target.classList.remove('sq'));
  addEventListener('resize', () => { ui.lay = true; });
  addEventListener('keydown', e => {   // capture phase: while the cabinet is open the game's own hotkeys are off
    if (!ui.on || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const k = e.key.toLowerCase(); if (k === 'escape') { if (!e.repeat) close(); return; }
    const spec = ui.spec || [], hold = spec.find(b => b.hold && b.keys && b.keys.includes(k));
    if (hold) { const d = hold.hold; if (!ui.held.includes(d)) ui.held.push(d); return; }
    if (e.repeat) return;
    if (k === ' ' || k === 'enter') { const b = spec.find(b => b.primary && !b.disabled); if (b) { press(b.id, undefined); const n = padEl.children[spec.indexOf(b)]; if (n) sq(n); } return; }
    const b = spec.find(b => b.keys && b.keys.includes(k) && !b.disabled); if (b) { press(b.id, undefined); const n = padEl.children[spec.indexOf(b)]; if (n) sq(n); }
  }, true);
  addEventListener('keyup', e => {
    if (!ui.on) return; const k = e.key.toLowerCase(), hold = (ui.spec || []).find(b => b.hold && b.keys && b.keys.includes(k));
    if (hold) { const i = ui.held.indexOf(hold.hold); if (i >= 0) ui.held.splice(i, 1); }
  });

  // ---------- events from the sim ----------
  function event(e) {
    if (e.what === 'prize') return;
    env.save();
    if (e.what === 'end') {
      if (e.first) { toast(`${BUILDINGS[e.cab].label} cleared! Bonus for good: ${ARCADE_BONUS[e.cab].text}.`, 7000, 3); A.ui('levelup'); flash(); }
      else if (e.won) { A.ui('goal'); snd('pp_arc_boss', 1, 1); flash(); } else A.ui(e.payout > 0 ? 'buy' : 'deny');
      if (e.payout > 0) toast(`The cabinet paid ${fmt(e.payout)} coins.`);
    }
  }
  return {open, close, frame, event, get on() { return ui.on; }};
}
