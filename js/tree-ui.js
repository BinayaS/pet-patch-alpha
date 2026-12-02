// Unified PoE 2-style Farm Passive Skill Tree screen (103 nodes, 6 radial sectors, outer highway, 12 notable wheels, 6 keystones).
// 100% crisp pixel-art canvas (TREE_SIZE art pixels square, image-rendering: pixelated) matching Pet Patch's cozy pixel-art menus.
import {FARM_TREE, TREE_SECTORS, TREE_SIZE, TREE_NODE_R, WORK_LABELS} from './data.js';
import {t} from './text.js';

const W = TREE_SIZE, C = W / 2;
const COL = {
  out: '#160e1c',
  star: ['#4b3d6b', '#74629c', '#c8b8eb'],
  dimLine: '#4a3d66', dimHov: '#8878b0',
  readyLine: '#c9daf8', readyHov: '#eef5ff',
  pathLine: '#a8e4ff',
  goldOut: '#54310c', goldMid: '#e8b030', goldHi: '#fff4c2', goldLo: '#8c5310', goldFill: '#331d07',
  ironHi: '#8a7ca8', ironMid: '#594d75', ironLo: '#2f2642', ironFill: '#1a1329',
  silvHi: '#f0f6ff', silvMid: '#a9c2eb', silvLo: '#5a72a0', silvFill: '#24305c',
};
const SEC_BY_ID = Object.fromEntries(TREE_SECTORS.map(s => [s.id, s]));

// Crisp hand-pixeled 7x7 / 7x6 sector emblems (exact same pixel density as Pet Patch's 8x8 UI icons)
const GLYPHS = {
  farming: [
    '.##.##.',
    '#######',
    '.##.##.',
    '...#...',
    '..###..',
  ],
  pets: [
    '.##.##.',
    '#######',
    '#######',
    '.#####.',
    '..###..',
    '...#...',
  ],
  wild: [
    '...#...',
    '..###..',
    '.#####.',
    '#######',
    '.#####.',
    '..###..',
    '...#...',
  ],
  water: [
    '...#...',
    '..###..',
    '.#####.',
    '.#####.',
    '.#####.',
    '..###..',
  ],
  craft: [
    '#######',
    '.#####.',
    '..###..',
    '.#####.',
    '#######',
  ],
  economy: [
    '...#...',
    '...#...',
    '..###..',
    '#######',
    '..###..',
    '...#...',
    '...#...',
  ],
};

export function fxLines(fx) {
  const out = [], pct = v => Math.round(v * 100), work = WORK_LABELS[fx.work] ? WORK_LABELS[fx.work].toUpperCase() : '';
  if (fx.carry) out.push(fx.carry > 0 ? t('ui.tree.fx.carry', {n: fx.carry}) : t('ui.tree.fx.carryNeg', {n: fx.carry}));
  if (fx.speed) out.push(fx.speed > 0 ? t('ui.tree.fx.speed', {n: pct(fx.speed)}) : t('ui.tree.fx.speedNeg', {n: pct(fx.speed)}));
  if (fx.trips) out.push(t('ui.tree.fx.trips', {n: fx.trips}));
  if (fx.water) out.push(t('ui.tree.fx.water', {n: fx.water}));
  if (fx.fast) out.push(fx.work ? t('ui.tree.fx.fast', {work, n: pct(fx.fast)}) : t('ui.tree.fx.fastAll', {n: pct(fx.fast)}));
  if (fx.yield) out.push(t('ui.tree.fx.yield', {work, n: fx.yield}));
  if (fx.xp) out.push(t('ui.tree.fx.xp', {n: pct(fx.xp)}));
  if (fx.grow) out.push(t('ui.tree.fx.grow', {n: pct(fx.grow)}));
  if (fx.coin) out.push(t('ui.tree.fx.coin', {n: pct(fx.coin)}));
  if (fx.luck) out.push(t('ui.tree.fx.luck', {n: fx.luck.toFixed(2)}));
  if (fx.station) out.push(t('ui.tree.fx.station', {n: pct(fx.station)}));
  if (fx.petxp) out.push(t('ui.tree.fx.petxp', {n: pct(fx.petxp)}));
  if (fx.bondxp) out.push(t('ui.tree.fx.bondxp', {n: pct(fx.bondxp)}));
  if (fx.key === 'sprinter') out.push(t('ui.tree.fx.sprinter'));
  if (fx.luckypaw) out.push(t('ui.tree.fx.luckypaw', {n: pct(fx.luckypaw)}));
  if (fx.forager) out.push(t('ui.tree.fx.forager', {n: pct(fx.forager)}));
  if (fx.cheer) out.push(t('ui.tree.fx.cheer', {n: pct(fx.cheer)}));
  return out;
}

export function initTreeUI({$, S, A, ico, art, show, get, onChange, onOpen, onClose}) {
  const el = $('tree'), view = $('trView'), wrap = $('trWrap'), cv = $('trCv'), gl = $('trGlow'), g = cv.getContext('2d'), gg = gl.getContext('2d'), por = $('trPortrait');
  cv.width = W; cv.height = W;
  const baseCv = document.createElement('canvas'); baseCv.width = W; baseCv.height = W;
  const bg = baseCv.getContext('2d');
  let on = false, sel = null, k = 1, glK = 1, ox = 0, oy = 0, drag = null, stars = null;
  let baseDirty = true, plaqueDirty = true, hadFloats = false, porK = 0;

  const treeList = s => (s && s.tree) || ['start'];
  const farmerOf = s => s && s.agents && s.agents[0];
  const at = n => [C + n.x, C + n.y];
  const cKey = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  const qPt = (x0, y0, cx, cy, x1, y1, u) => {
    const m = 1 - u;
    return [m * m * x0 + 2 * m * u * cx + u * u * x1, m * m * y0 + 2 * m * u * cy + u * u * y1];
  };
  function edgeCtrl(n0, n1) {
    const [x0, y0] = at(n0), [x1, y1] = at(n1);
    const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5;
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1;
    const bend = (FARM_TREE.curves && FARM_TREE.curves[cKey(n0.id, n1.id)]) || 0;
    if (!bend) return [mx, my];
    const isArc = (n0.id[0] === 'r' && n1.id[0] === 'r') || n0.id[0] === 'h' || n1.id[0] === 'h';
    let nx = -dy / d, ny = dx / d;
    if (isArc) {
      const ox2 = mx - C, oy2 = my - C;
      if (nx * ox2 + ny * oy2 < 0) { nx = -nx; ny = -ny; }
      return [mx + nx * Math.abs(bend) * d, my + ny * Math.abs(bend) * d];
    }
    const sign = n0.id < n1.id ? 1 : -1;
    return [mx + nx * bend * sign * d, my + ny * bend * sign * d];
  }

  // ---- Pure pixel-art drawing primitives (target defaults to live g, or offscreen bg when baking) ----
  let ctx = g;
  const px = (x, y, w = 1, h = 1) => ctx.fillRect(x, y, w, h);
  const inD = (x, y, r) => x * x + y * y <= r * r + r * 0.7;

  // Bresenham pixel line (1px or crisp 3px cross-brush for outlines)
  function pxLine(x0, y0, x1, y1, thick) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (let n = 0; n < 1200; n++) {
      if (thick) { px(x0 - 1, y0, 3, 1); px(x0, y0 - 1, 1, 3); }
      else px(x0, y0, 1, 1);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  }
  function pxCurve(x0, y0, cx, cy, x1, y1, col, thick = false, t0 = 0, t1 = 1) {
    ctx.fillStyle = col;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(8, Math.ceil(len / 4));
    let [ax, ay] = qPt(x0, y0, cx, cy, x1, y1, t0);
    for (let i = 1; i <= steps; i++) {
      const u = t0 + (t1 - t0) * (i / steps);
      const [bx, by] = qPt(x0, y0, cx, cy, x1, y1, u);
      pxLine(ax, ay, bx, by, thick);
      ax = bx; ay = by;
    }
  }
  // Crisp 1px dotted celestial circle
  function pxDottedRing(cx, cy, r, stepDeg, col) {
    ctx.fillStyle = col;
    for (let a = 0; a < 360; a += stepDeg) {
      const rad = a * Math.PI / 180;
      px(Math.round(cx + Math.cos(rad) * r), Math.round(cy + Math.sin(rad) * r), 1, 1);
    }
  }
  // Crisp 1px pixel circle outline (for shockwaves & selection rings)
  function pxRing(cx, cy, r, col) {
    ctx.fillStyle = col;
    const steps = Math.max(24, Math.ceil(r * 6.5));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      px(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
    }
  }
  // Proper 3-tone directional beveled pixel socket (1px dark outline + lit top-left + shaded bottom-right + recessed interior)
  function pxSocket(cx, cy, r, rimHi, rimMid, rimLo, fillIn, rimThick = 1) {
    cx = Math.round(cx); cy = Math.round(cy);
    const ro = r + 1;
    for (let y = -ro; y <= ro; y++) for (let x = -ro; x <= ro; x++) {
      if (!inD(x, y, ro)) continue;
      if (!inD(x, y, r)) { ctx.fillStyle = COL.out; px(cx + x, cy + y); continue; }
      const inner = inD(x, y, r - rimThick);
      if (inner) {
        ctx.fillStyle = fillIn;
      } else {
        const d = x + y;
        ctx.fillStyle = d < -1 ? rimHi : d > 1 ? rimLo : rimMid;
      }
      px(cx + x, cy + y);
    }
  }
  function pxGlyph(secId, cx, cy, col, hiCol) {
    const bmp = GLYPHS[secId] || GLYPHS.economy;
    const h = bmp.length, w = bmp[0].length;
    const x0 = Math.round(cx - Math.floor(w / 2)), y0 = Math.round(cy - Math.floor(h / 2));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (bmp[y][x] !== '#') continue;
      const isHi = (y === 0 || bmp[y - 1][x] !== '#') && (x === 0 || bmp[y][x - 1] !== '#');
      ctx.fillStyle = isHi && hiCol ? hiCol : col;
      px(x0 + x, y0 + y);
    }
  }

  const state = (n, list) => list.includes(n.id) ? 'learned' : n.links.some(l => list.includes(l)) ? 'ready' : 'far';
  const litState = (n, lit) => lit.has(n.id) ? 'learned' : n.links.some(l => lit.has(l)) ? 'ready' : 'far';

  const rbtn = $('trReset');
  let raf = 0, last = 0, now = 0, hovAmt = {}, hovId = null, anims = [], ghosts = [], resetT = 0;
  let sparks = [], floats = [], denyAt = {}, shakeT = 0, shakeMag = 0, velX = 0, velY = 0;
  const keep = new Map(); let unwindT0 = -1;
  const E = (x, k2) => 1 - Math.exp(-k2 * x);

  function spawnSparks(x, y, count, secCol, speedMul = 1) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = (24 + Math.random() * 50) * speedMul;
      sparks.push({
        x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.4, age: 0,
        big: i % 3 === 0,
        col: i % 3 === 0 ? secCol : (i % 2 === 0 ? COL.goldHi : COL.goldMid),
      });
    }
  }

  function drawNodePx(n, st, isHov, popAdd = 0, shakeX = 0) {
    const [bx, by] = at(n), x = Math.round(bx + shakeX), y = Math.round(by);
    const r = TREE_NODE_R[n.size] + popAdd + (isHov ? 1 : 0);
    const secCol = (n.sec && SEC_BY_ID[n.sec] && SEC_BY_ID[n.sec].col) || COL.goldMid;
    const isL = st === 'learned', isR = st === 'ready';

    if (n.size === 'start') {
      for (let i = 0; i < 6; i++) {
        const ang = -Math.PI / 2 + i * Math.PI / 3;
        const px1 = Math.round(x + Math.cos(ang) * (r + 3)), py1 = Math.round(y + Math.sin(ang) * (r + 3));
        ctx.fillStyle = COL.out; px(px1 - 1, py1 - 1, 3, 3);
        ctx.fillStyle = COL.goldHi; px(px1, py1, 1, 1);
      }
      pxSocket(x, y, r, COL.goldHi, COL.goldMid, COL.goldLo, '#140e22', 2);
      return;
    }

    if (n.size === 'key') {
      for (let i = 0; i < 8; i++) {
        const ang = i * Math.PI / 4, maj = i % 2 === 0;
        const dist = r + (maj ? 4 : 3);
        const px1 = Math.round(x + Math.cos(ang) * dist), py1 = Math.round(y + Math.sin(ang) * dist);
        ctx.fillStyle = COL.out; px(px1 - 1, py1 - 1, 3, 3);
        ctx.fillStyle = isL ? COL.goldHi : isR ? COL.silvHi : secCol;
        px(px1, py1, 1, 1);
      }
      if (isL) pxSocket(x, y, r, COL.goldHi, COL.goldMid, COL.goldLo, COL.goldFill, 2);
      else if (isR) pxSocket(x, y, r, COL.silvHi, COL.silvMid, COL.silvLo, COL.silvFill, 2);
      else pxSocket(x, y, r, secCol, COL.ironMid, COL.ironLo, COL.ironFill, 2);
      pxGlyph(n.sec, x, y, isL ? COL.goldMid : isR ? COL.silvHi : secCol, isL ? COL.goldHi : '#ffffff');
    } else if (n.size === 'notable') {
      const studCol = isL ? COL.goldHi : isR ? COL.silvHi : secCol;
      for (const [dx, dy] of [[0, -(r + 2)], [0, r + 2], [-(r + 2), 0], [r + 2, 0]]) {
        ctx.fillStyle = COL.out; px(x + dx - 1, y + dy - 1, 3, 3);
        ctx.fillStyle = studCol; px(x + dx, y + dy, 1, 1);
      }
      if (isL) pxSocket(x, y, r, COL.goldHi, COL.goldMid, COL.goldLo, COL.goldFill, 2);
      else if (isR) pxSocket(x, y, r, COL.silvHi, COL.silvMid, COL.silvLo, COL.silvFill, 2);
      else pxSocket(x, y, r, secCol, COL.ironMid, COL.ironLo, COL.ironFill, 1);
      pxGlyph(n.sec, x, y, isL ? COL.goldMid : isR ? COL.silvHi : secCol, isL ? COL.goldHi : '#ffffff');
    } else {
      if (isL) {
        pxSocket(x, y, r, COL.goldHi, COL.goldMid, COL.goldLo, COL.goldFill, 1);
        ctx.fillStyle = COL.goldMid; px(x - 1, y - 1, 3, 3);
        ctx.fillStyle = COL.goldHi; px(x - 1, y - 1, 1, 1); px(x, y, 1, 1);
      } else if (isR) {
        pxSocket(x, y, r, COL.silvHi, COL.silvMid, COL.silvLo, COL.silvFill, 1);
        ctx.fillStyle = COL.silvHi; px(x, y, 1, 1);
      } else {
        pxSocket(x, y, r, COL.ironHi, COL.ironMid, COL.ironLo, COL.ironFill, 1);
        ctx.fillStyle = secCol; px(x, y, 1, 1);
      }
    }
  }

  // Bake the static constellation (dotted rings, all edges, all 103 beveled sockets) to offscreen baseCv ONLY when tree state or hover changes.
  function bakeBase(lit) {
    baseDirty = false;
    ctx = bg;
    bg.clearRect(0, 0, W, W);
    pxDottedRing(C, C, 39, 6, '#362a4d');
    pxDottedRing(C, C, 138, 3, '#33274a');
    pxDottedRing(C, C, 248, 2, '#3a2d54');
    for (const n of FARM_TREE.nodes) for (const l of n.links) {
      if (l < n.id) continue;
      if (lit.has(n.id) && lit.has(l)) continue;
      const nb = FARM_TREE.by[l]; if (!nb) continue;
      const one = lit.has(n.id) || lit.has(l), isHov = n.id === hovId || l === hovId;
      const [x0, y0] = at(n), [x1, y1] = at(nb), [cx, cy] = edgeCtrl(n, nb);
      if (one) pxCurve(x0, y0, cx, cy, x1, y1, isHov ? COL.readyHov : COL.readyLine, false);
      else pxCurve(x0, y0, cx, cy, x1, y1, isHov ? COL.dimHov : COL.dimLine, false);
    }
    for (const n of FARM_TREE.nodes) for (const l of n.links) {
      if (l < n.id || !lit.has(n.id) || !lit.has(l)) continue;
      const nb = FARM_TREE.by[l]; if (!nb) continue;
      const [x0, y0] = at(n), [x1, y1] = at(nb), [cx, cy] = edgeCtrl(n, nb);
      pxCurve(x0, y0, cx, cy, x1, y1, COL.goldOut, true);
      pxCurve(x0, y0, cx, cy, x1, y1, COL.goldMid, false);
    }
    for (const n of FARM_TREE.nodes) drawNodePx(n, litState(n, lit), n.id === hovId, 0, 0);
    ctx = g;
  }

  function renderFrame(ts) {
    const s = get.s(); if (!s) return;
    const list = treeList(s), lit = new Set([...list, ...keep.keys()]), sec = ts / 1000;
    if (baseDirty) bakeBase(lit);
    ctx = g;
    g.clearRect(0, 0, W, W);

    // 1. Lightweight pixel-art twinkling starfield
    if (!stars) {
      stars = []; let r = 12345;
      for (let i = 0; i < 160; i++) {
        r = (r * 1103515245 + 12345) & 0x7fffffff; const sx = r % W;
        r = (r * 1103515245 + 12345) & 0x7fffffff; const sy = r % W;
        r = (r * 1103515245 + 12345) & 0x7fffffff; const ph = (r % 628) / 100;
        stars.push([sx, sy, i % 3, ph, i % 23 === 0]);
      }
    }
    for (const [sx, sy, ci, ph, big] of stars) {
      const tw = Math.sin(sec * (1.2 + ci * 0.4) + ph);
      if (tw < -0.55) continue;
      g.fillStyle = COL.star[tw > 0.5 ? Math.min(2, ci + 1) : ci];
      if (big && tw > 0.1) { px(sx - 1, sy, 3, 1); px(sx, sy - 1, 1, 3); }
      else px(sx, sy, 1, 1);
    }

    // 2. Single fast blit of the pre-baked static constellation (replaces ~35,000 fillRects/frame!)
    g.drawImage(baseCv, 0, 0);

    // 3. Gliding 1px ivory glints along learned gold cords
    let edgeIdx = 0;
    g.fillStyle = COL.goldHi;
    for (const n of FARM_TREE.nodes) for (const l of n.links) {
      if (l < n.id || !lit.has(n.id) || !lit.has(l)) continue;
      edgeIdx++;
      const nb = FARM_TREE.by[l]; if (!nb) continue;
      const [x0, y0] = at(n), [x1, y1] = at(nb), [cx, cy] = edgeCtrl(n, nb), ph = (edgeIdx * 0.37) % 1;
      const [mx, my] = qPt(x0, y0, cx, cy, x1, y1, (sec * 0.28 + ph) % 1);
      px(Math.round(mx), Math.round(my), 1, 1);
    }

    // 4. Crisp pixel corner brackets around selected node
    if (sel && FARM_TREE.by[sel]) {
      const sn = FARM_TREE.by[sel], [sx, sy] = at(sn), b = TREE_NODE_R[sn.size] + 3 + (Math.floor(sec * 3) % 2);
      g.fillStyle = COL.goldHi;
      px(sx - b, sy - b, 3, 1); px(sx - b, sy - b, 1, 3);
      px(sx + b - 2, sy - b, 3, 1); px(sx + b, sy - b, 1, 3);
      px(sx - b, sy + b, 3, 1); px(sx - b, sy + b - 2, 1, 3);
      px(sx + b - 2, sy + b, 3, 1); px(sx + b, sy + b - 2, 1, 3);
    }

    // 5. Reset unwind rings
    for (const gh of ghosts) {
      const f = 1 - (now - gh.t0) / 450; if (f <= 0) continue;
      for (const nid of gh.ids) {
        const n = FARM_TREE.by[nid]; if (!n) continue; const [x, y] = at(n), r = TREE_NODE_R[n.size];
        pxRing(x, y, r + Math.round(10 * (1 - f)), f > 0.5 ? COL.goldHi : COL.goldMid);
      }
    }

    // 6. Active node bounce / deny-shake / comet surge / shockwaves (only for currently animating nodes)
    for (const nid in denyAt) {
      const n = FARM_TREE.by[nid], dv = (now - denyAt[nid]) / 1000;
      if (!n || dv >= 0.32) { delete denyAt[nid]; continue; }
      drawNodePx(n, litState(n, lit), nid === hovId, 0, Math.round(Math.sin(dv * 52) * 3 * (1 - dv / 0.32)));
    }
    for (const m of anims) {
      const n = FARM_TREE.by[m.id]; if (!n) continue; const [x, y] = at(n), r = TREE_NODE_R[n.size], u = (now - m.t0) / 1000;
      const secCol = (n.sec && SEC_BY_ID[n.sec] && SEC_BY_ID[n.sec].col) || COL.goldMid;
      if (m.from && FARM_TREE.by[m.from]) {
        const fn = FARM_TREE.by[m.from], [fx, fy] = at(fn), [cx, cy] = edgeCtrl(fn, n), p = Math.min(1, u / 0.26), q = Math.max(0, p - 0.3);
        if (u < 0.28) {
          pxCurve(fx, fy, cx, cy, x, y, COL.goldHi, false, q, p);
          const [hx, hy] = qPt(fx, fy, cx, cy, x, y, p);
          g.fillStyle = COL.goldHi; px(Math.round(hx) - 1, Math.round(hy) - 1, 3, 3);
        }
      }
      const v = u - (m.from ? 0.26 : 0);
      if (v >= 0 && !m.burst) {
        m.burst = true;
        const cnt = n.size === 'key' ? 24 : n.size === 'notable' ? 16 : 10;
        spawnSparks(x, y, cnt, secCol, n.size === 'key' ? 1.35 : n.size === 'notable' ? 1.15 : 0.9);
        shakeMag = Math.max(shakeMag, n.size === 'key' ? 4 : n.size === 'notable' ? 2.5 : 1.5);
        shakeT = 0.2;
      }
      if (v > 0 && v < 0.45) {
        const amp = n.size === 'key' ? 3 : n.size === 'notable' ? 2.5 : 2;
        const popAdd = Math.max(0, Math.round(amp * Math.exp(-v * 6) * Math.cos(v * 18)));
        if (popAdd > 0) drawNodePx(n, litState(n, lit), n.id === hovId, popAdd, 0);
      }
      if (v > 0 && v < 0.48) {
        const rr1 = r + Math.round((n.size === 'key' ? 24 : n.size === 'notable' ? 18 : 13) * (1 - Math.pow(1 - v / 0.48, 2)));
        pxRing(x, y, rr1, v < 0.2 ? COL.goldHi : COL.goldMid);
        if (v > 0.06 && v < 0.42) {
          const rr2 = r + Math.round((n.size === 'key' ? 16 : 10) * (1 - Math.pow(1 - (v - 0.06) / 0.36, 2)));
          pxRing(x, y, rr2, n.size === 'small' ? COL.goldHi : secCol);
        }
      }
    }

    // 7. Crisp square pixel sparks
    for (const sp of sparks) {
      const f = Math.max(0, 1 - sp.age / sp.life);
      if (f <= 0) continue;
      g.fillStyle = sp.col;
      const sx = Math.round(sp.x), sy = Math.round(sp.y);
      if (sp.big && f > 0.4) px(sx, sy, 2, 2);
      else px(sx, sy, 1, 1);
    }

    // 8. Sector plaques & floating +STAT text on trGlow (only redrawn when zoom changes or floats are active!)
    if (plaqueDirty || floats.length > 0 || hadFloats) {
      plaqueDirty = false;
      hadFloats = floats.length > 0;
      gg.clearRect(0, 0, gl.width, gl.height);
      gg.imageSmoothingEnabled = false;
      gg.save();
      const fsz = Math.max(10, Math.round(8 * glK));
      gg.font = `${fsz}px "Bramble Small", monospace`;
      gg.textAlign = 'center'; gg.textBaseline = 'middle';
      TREE_SECTORS.forEach((sc, i) => {
        const kn = FARM_TREE.by[`k${i}_key`];
        const ca = Math.cos(sc.angle), sa = Math.sin(sc.angle);
        const isDiag = Math.abs(ca) > 0.2;
        const kx = kn ? C + kn.x : C + ca * 236, ky = kn ? C + kn.y : C + sa * 236;
        const lx = Math.round((isDiag ? kx + (ca > 0 ? 14 : -14) : kx) * glK);
        const ly = Math.round((isDiag ? ky + (sa < 0 ? -30 : 30) : ky + (sa < 0 ? -28 : 28)) * glK);
        const label = t(`ui.tree.sec.${sc.id}`);
        const tw = Math.ceil(gg.measureText(label).width), padX = Math.round(7 * glK), padY = Math.round(4 * glK), bh = fsz + padY * 2;
        const bx = Math.round(lx - tw / 2 - padX), by = Math.round(ly - bh / 2), bw = tw + padX * 2;
        gg.fillStyle = '#2b1a10'; gg.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
        gg.fillStyle = '#8a5a3b'; gg.fillRect(bx, by, bw, bh);
        gg.fillStyle = '#362319'; gg.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
        gg.fillStyle = sc.col; gg.fillRect(bx + 2, by + 2, bw - 4, 2);
        gg.fillStyle = '#f3e9d2';
        gg.fillText(label, lx, ly + 1);
      });
      if (floats.length) {
        for (const fl of floats) {
          const f = Math.max(0, 1 - fl.age / fl.life);
          const fx = Math.round((fl.x + 0.5) * glK), fy = Math.round((fl.y - fl.age * 22) * glK);
          gg.globalAlpha = f < 0.3 ? f / 0.3 : 1;
          gg.fillStyle = '#160e1c'; gg.fillText(fl.text, fx + 2, fy + 2);
          gg.fillStyle = fl.col; gg.fillText(fl.text, fx, fy);
        }
        gg.globalAlpha = 1;
      }
      gg.restore();
    }
  }

  function draw() {
    const s = get.s(); if (!s) return;
    const list = treeList(s);
    baseDirty = true;
    const fm = farmerOf(s);
    if (fm) {
      const sz = Math.max(12, Math.round(12 * k));
      if (porK !== sz || !por.firstChild) {
        porK = sz;
        por.innerHTML = ico(art(fm), sz, true);
      }
      const pi = por.firstChild;
      por.style.cssText = `position:absolute;left:${Math.round((C + 0.5) * k - sz / 2)}px;top:${Math.round((C + 0.5) * k - sz / 2)}px;width:${sz}px;height:${sz}px;pointer-events:none;z-index:2`;
      if (pi) pi.style.cssText = `width:${sz}px;height:${sz}px;image-rendering:pixelated`;
    }
    info(s);
    $('trName').textContent = t('ui.tree.farmTitle');
    const left = S.treePoints(s), gap = S.treeNextGap(s);
    const ptsEl = $('trPts');
    ptsEl.textContent = t('ui.tree.pointsNext', {n: left, g: gap});
    ptsEl.classList.toggle('has', left > 0);
    const cntEl = $('trCount');
    if (cntEl) cntEl.textContent = `${list.length - 1}/${FARM_TREE.nodes.length - 1}`;
    if (list.length <= 1) armReset(false);
    rbtn.disabled = list.length <= 1;
    renderFrame(now || performance.now());
  }

  function frame(ts) {
    raf = 0; if (!on) return;
    const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0; last = ts; now = ts;
    for (const m of anims) if (m.t0 < 0) m.t0 = ts;
    for (const gh of ghosts) if (gh.t0 < 0) gh.t0 = ts;
    if (keep.size) {
      if (unwindT0 < 0) unwindT0 = ts; let changed = false;
      for (const [nid, q] of keep) if (ts - unwindT0 >= q.d) {
        keep.delete(nid); changed = true; ghosts.push({ids: [nid], t0: ts});
        const nd = FARM_TREE.by[nid];
        if (nd) { const [nx, ny] = at(nd); spawnSparks(nx, ny, 6, (nd.sec && SEC_BY_ID[nd.sec] && SEC_BY_ID[nd.sec].col) || COL.goldMid, 0.65); }
        A.ui('unlearn', 1.5 - 0.6 * (q.n > 1 ? q.i / (q.n - 1) : 1)); if (!keep.size) A.ui('reset');
      }
      if (changed) draw();
    }
    if (!drag && (Math.abs(velX) > 0.2 || Math.abs(velY) > 0.2)) {
      ox += velX * dt; oy += velY * dt;
      const damp = Math.exp(-dt * 9); velX *= damp; velY *= damp;
      place();
    }
    if (shakeT > 0) {
      shakeT = Math.max(0, shakeT - dt);
      const sm = shakeMag * (shakeT / 0.2);
      wrap.style.transform = shakeT > 0 ? `translate(${Math.round((Math.random() - 0.5) * 2 * sm)}px,${Math.round((Math.random() - 0.5) * 2 * sm)}px)` : '';
    }
    const dragF = Math.exp(-dt * 3.8);
    for (const sp of sparks) { sp.age += dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.vx *= dragF; sp.vy *= dragF; }
    sparks = sparks.filter(sp => sp.age < sp.life);
    for (const fl of floats) fl.age += dt;
    floats = floats.filter(fl => fl.age < fl.life);
    for (const n of FARM_TREE.nodes) { const tgt = n.id === hovId ? 1 : 0, c = hovAmt[n.id] || 0; hovAmt[n.id] = Math.abs(tgt - c) < 0.003 ? tgt : c + (tgt - c) * E(dt, 18); }
    anims = anims.filter(m => now - m.t0 < 1000); ghosts = ghosts.filter(gh => now - gh.t0 < 480);
    renderFrame(ts); raf = requestAnimationFrame(frame);
  }
  function startLoop() { if (!raf && on) { last = 0; raf = requestAnimationFrame(frame); } }
  function armReset(v) { clearTimeout(resetT); rbtn.classList.toggle('sure', v); rbtn.textContent = t(v ? 'ui.tree.resetSure' : 'ui.tree.reset'); if (v) resetT = setTimeout(() => armReset(false), 3000); }
  rbtn.addEventListener('click', () => {
    const s = get.s(); if (!s || treeList(s).length <= 1) return;
    if (!rbtn.classList.contains('sure')) { armReset(true); A.ui('click'); return; }
    armReset(false); const far = nid => { const nd = FARM_TREE.by[nid]; return nd ? Math.hypot(nd.x, nd.y) : 0; };
    const ids = treeList(s).filter(i => i !== 'start' && FARM_TREE.by[i]).sort((p, q) => far(q) - far(p) || (p < q ? -1 : 1));
    if (S.resetTree(s)) {
      const step = ids.length ? Math.min(90, 900 / ids.length) : 0; keep.clear(); unwindT0 = -1;
      ids.forEach((nid, i) => keep.set(nid, {d: i * step, i, n: ids.length}));
      A.ui('click'); onChange(); draw(); startLoop(); if (hov) tipFor(hov);
    }
  });

  function nodeSub(n, fx) {
    const parts = n.name ? fx.slice() : fx.slice(1);
    if (n.sec) parts.push(t(`ui.tree.sec.${n.sec}`));
    return parts.join(' · ');
  }
  function info(s) {
    const n = sel && FARM_TREE.by[sel], btn = $('trLearn'), tag = $('trTag');
    if (!n) {
      if (tag) tag.hidden = true;
      $('trTitle').textContent = t('ui.tree.farmTitle');
      $('trFx').textContent = t('ui.tree.hint');
      btn.disabled = true; btn.style.visibility = 'hidden'; return;
    }
    btn.style.visibility = 'visible';
    const fx = n.size === 'start' ? [] : fxLines(n.fx), st = n.size === 'start' ? 'learned' : state(n, treeList(s)), pts = S.treePoints(s);
    const secCol = n.sec && SEC_BY_ID[n.sec] ? SEC_BY_ID[n.sec].col : '#e8b53a';
    if (tag) {
      tag.hidden = false;
      tag.textContent = t(`ui.tree.tier.${n.size}`);
      tag.style.borderLeft = `4px solid ${secCol}`;
    }
    $('trTitle').textContent = (n.name || (fx[0] || t('ui.tree.start'))).toUpperCase();
    $('trFx').textContent = nodeSub(n, fx);
    btn.disabled = !(st === 'ready' && pts >= 1);
  }

  function applyScale(newK, cx, cy) {
    const vw = view.clientWidth, vh = view.clientHeight;
    const clamped = Math.max(1, Math.min(4, newK));
    const ax = cx != null ? (cx - ox) / k : C, ay = cy != null ? (cy - oy) / k : C;
    k = clamped;
    const nextGlK = Math.min(2, k);
    for (const c of [cv, gl]) { c.style.width = W * k + 'px'; c.style.height = W * k + 'px'; }
    if (glK !== nextGlK || gl.width !== Math.round(W * nextGlK)) {
      glK = nextGlK;
      gl.width = Math.round(W * glK); gl.height = Math.round(W * glK);
      plaqueDirty = true;
    }
    cv.style.zIndex = '0'; gl.style.zIndex = '1';
    wrap.style.width = W * k + 'px'; wrap.style.height = W * k + 'px';
    ox = (cx != null ? cx : vw / 2) - ax * k;
    oy = (cy != null ? cy : vh / 2) - ay * k;
    const zl = $('trZLbl'); if (zl) zl.textContent = Math.round(k * 100) + '%';
    place();
  }
  function layout() {
    const vw = view.clientWidth, vh = view.clientHeight;
    const fitK = Math.max(1, Math.min(3, Math.floor(Math.min(vw, vh) / (W * 0.96) * 2) / 2));
    applyScale(fitK);
  }
  function place() {
    const vw = view.clientWidth, vh = view.clientHeight, wpx = W * k;
    ox = wpx <= vw ? (vw - wpx) / 2 : Math.min(40, Math.max(vw - wpx - 40, ox));
    oy = wpx <= vh ? (vh - wpx) / 2 : Math.min(40, Math.max(vh - wpx - 40, oy));
    wrap.style.left = Math.round(ox) + 'px'; wrap.style.top = Math.round(oy) + 'px';
  }
  function nodeAt(cx, cy) {
    const r = wrap.getBoundingClientRect(), sc = r.width / W || k * (window.rectZ || 1);
    const ax = (cx - r.left) / sc, ay = (cy - r.top) / sc; let best = null, bd = 1e9;
    for (const n of FARM_TREE.nodes) { const d = Math.hypot(C + n.x - ax, C + n.y - ay); if (d <= TREE_NODE_R[n.size] + 6 && d < bd) { bd = d; best = n; } }
    return best;
  }

  let touchy = false;
  function pick(n, quiet) { if (!n || sel === n.id) return; sel = n.id; if (!quiet) A.ui('select'); if (touchy) hovId = sel; draw(); }
  const tipEl = $('trTip');
  let tipAt = null;
  function tipFor(n, cx, cy) {
    const s = get.s(); if (!n || !s) { tipEl.classList.remove('on'); return; }
    const fx = n.size === 'start' ? [] : fxLines(n.fx), st = n.size === 'start' ? 'learned' : state(n, treeList(s));
    tipEl.children[0].textContent = (n.name || fx[0] || t('ui.tree.start')).toUpperCase();
    tipEl.children[1].textContent = nodeSub(n, fx);
    tipEl.children[1].style.display = tipEl.children[1].textContent ? '' : 'none';
    const secCol = n.sec && SEC_BY_ID[n.sec] ? SEC_BY_ID[n.sec].col : '#e8b53a';
    tipEl.style.setProperty('--tip-col', secCol);
    tipEl.dataset.st = st; tipEl.classList.add('on');
    if (cx != null) tipAt = [cx, cy]; tipPos();
  }
  function tipPos() {
    if (!tipAt || !tipEl.classList.contains('on')) return;
    const z = window.rectZ || 1, vr = view.getBoundingClientRect(), tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    const mx = (tipAt[0] - vr.left) / z, my = (tipAt[1] - vr.top) / z, vw = view.clientWidth, vh = view.clientHeight;
    let lx = mx + 16, ty = my + 20;
    if (lx + tw > vw - 4) lx = mx - tw - 12;
    if (ty + th > vh - 4) ty = my - th - 12;
    tipEl.style.left = Math.round(Math.max(4, lx) / 2) * 2 + 'px'; tipEl.style.top = Math.round(Math.max(4, ty) / 2) * 2 + 'px';
  }
  let hov = null;
  function learn() {
    const s = get.s(); if (!s || !sel) return;
    const prev = treeList(s).slice(), id0 = sel, nd = FARM_TREE.by[id0];
    if (!nd) return;
    if (S.learnNode(s, sel)) {
      const from = nd.links.find(l => prev.includes(l)) || null;
      keep.delete(id0); anims.push({id: id0, from, t0: -1, burst: false}); startLoop();
      const [nx, ny] = at(nd), fx = fxLines(nd.fx);
      const label = nd.name ? nd.name.toUpperCase() + '!' : (fx[0] || '+1');
      floats.push({x: nx, y: ny - TREE_NODE_R[nd.size] - 6, text: label, col: nd.size === 'small' ? COL.goldHi : ((nd.sec && SEC_BY_ID[nd.sec] && SEC_BY_ID[nd.sec].col) || COL.goldMid), age: 0, life: 1.15});
      const ptsEl = $('trPts');
      if (ptsEl) { ptsEl.classList.remove('a-hop'); void ptsEl.offsetWidth; ptsEl.classList.add('a-hop'); }
      A.ui('learn'); onChange(); draw(); if (hov) tipFor(hov);
    } else {
      denyAt[id0] = now || performance.now();
      startLoop();
      A.ui('deny');
    }
  }

  view.addEventListener('wheel', e => {
    e.preventDefault();
    velX = 0; velY = 0;
    const vr = view.getBoundingClientRect();
    const step = e.deltaY < 0 ? 0.5 : -0.5;
    applyScale(Math.round((k + step) * 2) / 2, e.clientX - vr.left, e.clientY - vr.top);
    draw();
  }, {passive: false});
  view.addEventListener('pointerdown', e => { if (e.target.closest('#trZoom')) return; velX = 0; velY = 0; drag = {x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, lt: performance.now(), ox, oy, moved: false, touch: e.pointerType !== 'mouse'}; touchy = drag.touch; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', e => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 8) drag.moved = true;
      if (drag.moved) {
        const t1 = performance.now(), dt = Math.max(8, t1 - drag.lt) / 1000;
        velX = Math.max(-2000, Math.min(2000, (e.clientX - drag.lx) / dt));
        velY = Math.max(-2000, Math.min(2000, (e.clientY - drag.ly) / dt));
        drag.lx = e.clientX; drag.ly = e.clientY; drag.lt = t1;
        ox = drag.ox + dx; oy = drag.oy + dy; place();
      }
      return;
    }
    if (e.pointerType === 'mouse') { const n = nodeAt(e.clientX, e.clientY); touchy = false; pick(n, true); if (n !== hov) { hov = n; hovId = n ? n.id : null; baseDirty = true; if (n) A.ui('hover'); tipFor(n, e.clientX, e.clientY); } else if (n) { tipAt = [e.clientX, e.clientY]; tipPos(); } }
  });
  view.addEventListener('pointerleave', () => { hov = null; if (!touchy && hovId) { hovId = null; baseDirty = true; } tipFor(null); });
  let lastUp = {t: 0, id: null};
  view.addEventListener('pointerup', e => {
    const d = drag; drag = null;
    if (!d) return;
    if (d.moved) {
      if (performance.now() - d.lt > 80) { velX = 0; velY = 0; }
      return;
    }
    velX = 0; velY = 0;
    const n = nodeAt(e.clientX, e.clientY); pick(n);
    const tNow = performance.now();
    if (n && lastUp.id === n.id && tNow - lastUp.t < 400) { lastUp = {t: 0, id: null}; learn(); } else lastUp = {t: tNow, id: n ? n.id : null};
  });
  view.addEventListener('pointercancel', () => { drag = null; });
  $('trLearn').addEventListener('click', learn);
  $('trZIn')?.addEventListener('click', () => { A.ui('click'); applyScale(Math.round((k + 0.5) * 2) / 2); draw(); });
  $('trZOut')?.addEventListener('click', () => { A.ui('click'); applyScale(Math.round((k - 0.5) * 2) / 2); draw(); });
  $('trZFit')?.addEventListener('click', () => { A.ui('click'); layout(); draw(); });
  $('treeX').onclick = () => close();

  function open() {
    const s = get.s(); if (!s) return;
    if (!on) { on = true; show(el, true, 'fd'); if (onOpen) onOpen(); }
    sel = null; hov = null; hovId = null; hovAmt = {}; anims = []; ghosts = []; sparks = []; floats = []; denyAt = {};
    velX = 0; velY = 0; shakeT = 0; wrap.style.transform = '';
    baseDirty = true; plaqueDirty = true; hadFloats = false;
    keep.clear(); armReset(false); tipFor(null);
    layout(); draw(); startLoop();
  }
  function close(quiet) {
    if (!on) return; on = false; cancelAnimationFrame(raf); raf = 0; hov = null; hovId = null; keep.clear(); armReset(false); tipFor(null);
    show(el, false, 'fd'); if (!quiet) A.ui('close'); if (onClose) onClose();
  }
  addEventListener('resize', () => { if (on) { layout(); draw(); } });
  return {
    open, close, draw, get on() { return on; }, get sel() { return sel; },
    pt(id) { const n = FARM_TREE.by[id], r = wrap.getBoundingClientRect(), sc = r.width / W || k * (window.rectZ || 1); return n ? {x: r.left + (C + n.x + 0.5) * sc, y: r.top + (C + n.y + 0.5) * sc} : null; },
  };
}
