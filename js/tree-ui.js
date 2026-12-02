// The skill tree screen (SKILL TREE button in the pet and farmer panels): a screen of its own, like the arcade. The look follows the idea of a
// passive tree (Path of Exile 2): a night sky, the start node in the middle with the agent's portrait, branches growing outward, small round
// nodes, bigger notables, one big key node; learned nodes and the links between them lit gold, the nodes you can learn next outlined, the rest dim.
// Rule 1 (separate-screen game): the tree is drawn on ONE canvas at a low art resolution (TREE_SIZE art pixels square) and shown at one whole-number
// factor with nearest scaling, so every art pixel is square and the same size. The glow under it is a second, smooth canvas (effects may be smooth).
// The text is in the UI around the canvas. Hover (mouse) or tap (touch) a node to see it; the LEARN button spends the point. Drag pans a tree that is
// bigger than the screen. It draws only while open.
import {TREES, TREE_SIZE, TREE_NODE_R, WORK_LABELS} from './data.js';
import {t} from './text.js';

const W = TREE_SIZE, C = W / 2;
// learned = solid gold (lit), ready to learn = a pale blue-white ring, out of reach = dim blue (Binaya, 2026-11-30: "learned nodes should have a different color")
const COL = {sky: '#0b0d24', star: ['#3a3f78', '#5a60a0', '#8f95d0'], dim: '#5d64a8', dimFill: '#1a1e46', gold: '#ffd166', goldHi: '#fff3b8', goldLo: '#a8741a', ready: '#bcd2ff', readyFill: '#2a3270', locked: '#a84a62', lockedFill: '#3b1c2a', sel: '#ffffff'};
// every effect line of a node, as text (static keys, so the text scan sees them)
export function fxLines(fx) {
  const out = [], pct = v => Math.round(v * 100), work = WORK_LABELS[fx.work] ? WORK_LABELS[fx.work].toUpperCase() : '';
  if (fx.carry) out.push(fx.carry > 0 ? t('ui.tree.fx.carry', {n: fx.carry}) : t('ui.tree.fx.carryNeg', {n: fx.carry}));
  if (fx.speed) out.push(fx.speed > 0 ? t('ui.tree.fx.speed', {n: pct(fx.speed)}) : t('ui.tree.fx.speedNeg', {n: pct(fx.speed)}));
  if (fx.trips) out.push(t('ui.tree.fx.trips', {n: fx.trips}));
  if (fx.water) out.push(t('ui.tree.fx.water', {n: fx.water}));
  if (fx.fast) out.push(fx.work ? t('ui.tree.fx.fast', {work, n: pct(fx.fast)}) : t('ui.tree.fx.fastAll', {n: pct(fx.fast)}));
  if (fx.yield) out.push(t('ui.tree.fx.yield', {work, n: fx.yield}));
  if (fx.xp) out.push(t('ui.tree.fx.xp', {n: pct(fx.xp)}));
  if (fx.key === 'sprinter') out.push(t('ui.tree.fx.sprinter'));
  if (fx.luckypaw) out.push(t('ui.tree.fx.luckypaw', {n: pct(fx.luckypaw)}));
  if (fx.forager) out.push(t('ui.tree.fx.forager', {n: pct(fx.forager)}));
  if (fx.cheer) out.push(t('ui.tree.fx.cheer', {n: pct(fx.cheer)}));
  return out;
}

export function initTreeUI({$, S, A, ico, art, show, get, onChange, onOpen, onClose}) {
  const el = $('tree'), view = $('trView'), wrap = $('trWrap'), cv = $('trCv'), gl = $('trGlow'), g = cv.getContext('2d'), gg = gl.getContext('2d'), por = $('trPortrait');
  let on = false, id = 0, sel = null, k = 1, ox = 0, oy = 0, drag = null, stars = null;

  const agent = () => { const s = get.s(); return s && s.agents.find(a => a.id === id); };
  const px = (x, y, w = 1, h = 1) => g.fillRect(x, y, w, h);
  function line(x0, y0, x1, y1, w) {   // a pixel line (Bresenham; links run straight or at exactly 2:1, so the steps are even); w = 1 or 3 pixels thick, centred
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, steep = -dy > dx, h = (w - 1) / 2; let e = dx + dy;
    for (let n = 0; n < 2000; n++) { if (steep) px(x0 - h, y0, w, 1); else px(x0, y0 - h, 1, w); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
  // a round node: a clean pixel circle (x*x + y*y <= r*r + r); its rim = the pixels with a side neighbour outside (t rims deep), so every rim is even
  const inD = (x, y, r) => x * x + y * y <= r * r + r;
  function disc(cx, cy, r, fill, edge, t = 1) {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      if (!inD(x, y, r)) continue;
      let rim = false; for (let q = 1; q <= t && !rim; q++) rim = !inD(x + q, y, r) || !inD(x - q, y, r) || !inD(x, y + q, r) || !inD(x, y - q, r);
      g.fillStyle = rim ? edge : fill; px(cx + x, cy + y);
    }
  }
  const at = n => [C + n.x, C + n.y];

  function state(n, a) {   // 'learned' | 'locked' (blocked by exclusive keystone) | 'ready' (touches a learned node) | 'far'
    if (a.tree.includes(n.id)) return 'learned';
    if (S.treeLockedBy(a, n.id)) return 'locked';
    return n.links.some(l => a.tree.includes(l)) ? 'ready' : 'far';
  }
  const litState = (n, lit, a) => lit.has(n.id) ? 'learned' : (a && S.treeLockedBy(a, n.id)) ? 'locked' : n.links.some(l => lit.has(l)) ? 'ready' : 'far';   // the same, for what is drawn

  function draw() {
    const s = get.s(), a = agent(); if (!s || !a) return;
    const T = TREES[a.kind];
    g.clearRect(0, 0, W, W);
    if (!stars) { stars = []; let r = 12345; for (let i = 0; i < 110; i++) { r = (r * 1103515245 + 12345) & 0x7fffffff; const x = r % W; r = (r * 1103515245 + 12345) & 0x7fffffff; stars.push([x, r % W, i % 3]); } }
    for (const [x, y, c] of stars) { g.fillStyle = COL.star[c]; px(x, y); }
    const lit = new Set([...a.tree, ...keep.keys()]);   // + the nodes a reset has not reached yet
    // links: both ends learned = lit gold (2 pixels wide), one end learned = a dim gold, else dim
    for (const n of T.nodes) for (const l of n.links) {
      if (l < n.id) continue; const m = T.by[l], both = lit.has(n.id) && lit.has(l), one = lit.has(n.id) || lit.has(l), [x0, y0] = at(n), [x1, y1] = at(m);
      g.fillStyle = both ? COL.gold : one ? COL.ready : COL.dim; line(x0, y0, x1, y1, both ? 3 : 1);
    }
    for (const n of T.nodes) {
      // the hovered or selected node grows by whole art pixels (1, the big ones 2) instead of getting a ring (Binaya, 2026-11-30: "get rid of this
      // outline, make the node grow a bit when hovered"); the selected one stays grown so LEARN's target is clear
      const t2 = n.size === 'start' || n.size === 'key' ? 2 : 1, up = sel === n.id || hovId === n.id;
      const [x, y] = at(n), r = TREE_NODE_R[n.size] + (up ? t2 : 0), st = litState(n, lit, a);
      if (n.size === 'start') disc(x, y, r, COL.sky, COL.gold, 2);
      else if (st === 'learned') disc(x, y, r, COL.gold, COL.goldHi, t2);
      else if (st === 'locked') disc(x, y, r, COL.lockedFill, COL.locked, t2);
      else if (st === 'ready') disc(x, y, r, COL.readyFill, COL.ready, t2);
      else disc(x, y, r, COL.dimFill, COL.dim, t2);
      if (n.size !== 'start') {   // the mark inside: a dot for a small node, a plus for a notable, a star for the key (or X when locked)
        g.fillStyle = st === 'learned' ? COL.goldLo : st === 'locked' ? COL.locked : st === 'ready' ? COL.ready : COL.dim;
        if (st === 'locked') { for (let q = -3; q <= 3; q++) { px(x + q, y + q, 1, 1); px(x + q, y - q, 1, 1); } }
        else if (n.size === 'small') px(x, y, 1, 1);
        else if (n.size === 'notable') { px(x - 2, y, 5, 1); px(x, y - 2, 1, 5); px(x - 1, y - 1, 3, 3); }
        else { px(x - 5, y, 11, 1); px(x, y - 5, 1, 11); px(x - 3, y - 3, 7, 7); g.fillStyle = st === 'learned' ? COL.goldHi : st === 'ready' ? COL.ready : COL.dim; px(x - 1, y - 1, 3, 3); }
      }
    }
    // the start node's portrait
    por.innerHTML = ico(art(a), 10 * k, true); const pi = por.firstChild;
    por.style.cssText = `position:absolute;left:${C * k - 5 * k}px;top:${C * k - 5 * k}px;width:${10 * k}px;height:${10 * k}px;pointer-events:none`;
    if (pi) pi.style.cssText = `width:${10 * k}px;height:${10 * k}px;image-rendering:pixelated`;
    info(a);
    $('trName').textContent = a.name.toUpperCase();
    const left = S.treePoints(s, a); $('trPts').textContent = t('ui.tree.points', {n: left});
    if (a.tree.length <= 1) armReset(false);
    rbtn.disabled = a.tree.length <= 1;
  }

  // ---- the glow canvas: everything smooth lives here (halos, hover, pulse, learn and reset effects), drawn by one rAF loop that runs only while the screen is open ----
  const rbtn = $('trReset');
  let raf = 0, last = 0, now = 0, hovAmt = {}, hovId = null, anims = [], ghosts = [], resetT = 0;
  const keep = new Map(); let unwindT0 = -1;   // reset: node id -> {d: delay ms, i, n}; each goes dark at its turn, the furthest first
  const E = (x, k2) => 1 - Math.exp(-k2 * x);
  const rgba = (c, al) => `rgba(${c},${Math.max(0, Math.min(1, al)).toFixed(3)})`;
  function halo(x, y, r0, r1, c, al) {   // a soft round light at a node (art px coordinates)
    if (al <= 0.003) return;
    const X = (x + 0.5) * k, Y = (y + 0.5) * k, gr = gg.createRadialGradient(X, Y, r0 * k, X, Y, r1 * k);
    gr.addColorStop(0, rgba(c, al)); gr.addColorStop(1, rgba(c, 0)); gg.fillStyle = gr; gg.beginPath(); gg.arc(X, Y, r1 * k, 0, 7); gg.fill();
  }
  function seg(x0, y0, x1, y1, w, col) { gg.strokeStyle = col; gg.lineWidth = w * k; gg.lineCap = 'round'; gg.beginPath(); gg.moveTo((x0 + 0.5) * k, (y0 + 0.5) * k); gg.lineTo((x1 + 0.5) * k, (y1 + 0.5) * k); gg.stroke(); }
  function drawGlow(ts) {
    const s = get.s(), a = agent(); gg.clearRect(0, 0, gl.width, gl.height); if (!s || !a) return;
    const T = TREES[a.kind], lit = new Set([...a.tree, ...keep.keys()]), sec = ts / 1000, pulse = 0.5 + 0.5 * Math.sin(sec * 2.2);
    const run = id => anims.find(m => m.id === id);   // a node whose learn light is still running along its link
    for (const n of T.nodes) for (const l of n.links) {   // lit links: a gold glow; a freshly learned one fills in as the light runs
      if (l < n.id || !lit.has(n.id) || !lit.has(l)) continue;
      const [x0, y0] = at(n), [x1, y1] = at(T.by[l]); let p = 1;
      const m = run(n.id) && run(n.id).from === l ? run(n.id) : run(l) && run(l).from === n.id ? run(l) : null;
      if (m) { p = Math.min(1, (now - m.t0) / 300); if (m.id === l) { seg(x1, y1, x1 + (x0 - x1) * p, y1 + (y0 - y1) * p, 7, 'rgba(255,209,102,.5)'); continue; } }
      seg(x0, y0, x0 + (x1 - x0) * p, y0 + (y1 - y0) * p, 7, 'rgba(255,209,102,.5)');
    }
    for (const gh of ghosts) {   // what a reset switched off: its light fades out
      const f = 1 - (now - gh.t0) / 500; if (f <= 0) continue;
      for (const id of gh.ids) {   // its gold light fades and a gold ring closes in on it
        const n = T.by[id]; if (!n) continue; const [x, y] = at(n), r = TREE_NODE_R[n.size];
        halo(x, y, r * 0.5, r + 12, '255,209,102', 0.75 * f);
        gg.strokeStyle = rgba('255,230,140', 0.85 * f); gg.lineWidth = 2 * k; gg.beginPath(); gg.arc((x + 0.5) * k, (y + 0.5) * k, (r + 1 + 9 * f) * k, 0, 7); gg.stroke();
      }
    }
    for (const n of T.nodes) {
      const [x, y] = at(n), r = TREE_NODE_R[n.size], st = litState(n, lit, a), h = hovAmt[n.id] || 0;
      if (st === 'learned') halo(x, y, r * 0.5, r + 12, '255,209,102', 0.75 + 0.2 * h);
      else if (st === 'ready') halo(x, y, r * 0.6, r + 7, '188,210,255', 0.1 + 0.12 * pulse + 0.5 * h);   // ready: a slow pulse, and brighter under the mouse
      else if (h > 0.01) halo(x, y, r * 0.6, r + 6, st === 'locked' ? '168,74,98' : '143,149,208', 0.3 * h);
    }
    for (const m of anims) {   // learn: a light along the link, then a flash, a ring and sparks at the node
      const n = T.by[m.id]; if (!n) continue; const [x, y] = at(n), r = TREE_NODE_R[n.size], u = (now - m.t0) / 1000;   // frame-pacing-ok: effect timing on a UI glow, not motion
      if (m.from) {
        const [fx, fy] = at(T.by[m.from]), p = Math.min(1, u / 0.3), q = Math.max(0, p - 0.25);
        if (u < 0.32) seg(fx + (x - fx) * q, fy + (y - fy) * q, fx + (x - fx) * p, fy + (y - fy) * p, 4, 'rgba(255,243,184,.95)');
      }
      const v = u - (m.from ? 0.3 : 0);
      if (v > 0 && v < 0.4) {
        halo(x, y, 0, r + 10, '255,243,184', 0.9 * (1 - v / 0.2 > 0 ? 1 - v / 0.2 : 0));   // the flash (0.2 s)
        const rr = r + 14 * (1 - Math.pow(1 - v / 0.4, 2));   // the ring: widens and fades (0.4 s)
        gg.strokeStyle = rgba('255,230,140', 0.9 * (1 - v / 0.4)); gg.lineWidth = 2 * k; gg.beginPath(); gg.arc((x + 0.5) * k, (y + 0.5) * k, rr * k, 0, 7); gg.stroke();
        for (let i = 0; i < 7; i++) {   // sparks
          const an = i * 0.9 + m.seed, d = (r + 4 + (10 + 7 * ((i * 5) % 3)) * (1 - Math.pow(1 - v / 0.4, 2)));
          halo(x + Math.cos(an) * d, y + Math.sin(an) * d, 0, 2.5, '255,243,184', 0.9 * (1 - v / 0.4));
        }
      }
    }
  }
  function frame(ts) {
    raf = 0; if (!on) return;
    const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0; last = ts; now = ts;   // frame-pacing-ok: a UI glow, not game motion
    for (const m of anims) if (m.t0 < 0) m.t0 = ts;
    for (const gh of ghosts) if (gh.t0 < 0) gh.t0 = ts;
    if (keep.size) {   // the reset unwind: each node goes dark at its turn, with a soft note that falls toward the centre; the reset chord ends it
      if (unwindT0 < 0) unwindT0 = ts; let changed = false;
      for (const [nid, q] of keep) if (ts - unwindT0 >= q.d) {
        keep.delete(nid); changed = true; ghosts.push({ids: [nid], t0: ts});
        A.ui('unlearn', 1.5 - 0.6 * (q.n > 1 ? q.i / (q.n - 1) : 1)); if (!keep.size) A.ui('reset');
      }
      if (changed) draw();
    }
    const a = agent();
    if (a) for (const n of TREES[a.kind].nodes) { const tgt = n.id === hovId ? 1 : 0, c = hovAmt[n.id] || 0; hovAmt[n.id] = Math.abs(tgt - c) < 0.003 ? tgt : c + (tgt - c) * E(dt, 16); }   // ~0.15 s
    anims = anims.filter(m => now - m.t0 < 1100); ghosts = ghosts.filter(gh => now - gh.t0 < 520);
    drawGlow(ts); raf = requestAnimationFrame(frame);
  }
  function startLoop() { if (!raf && on) { last = 0; raf = requestAnimationFrame(frame); } }
  function armReset(v) { clearTimeout(resetT); rbtn.classList.toggle('sure', v); rbtn.textContent = t(v ? 'ui.tree.resetSure' : 'ui.tree.reset'); if (v) resetT = setTimeout(() => armReset(false), 3000); }
  rbtn.addEventListener('click', () => {
    const s = get.s(), a = agent(); if (!a || a.tree.length <= 1) return;
    if (!rbtn.classList.contains('sure')) { armReset(true); A.ui('click'); return; }
    // the reset plays out: the learned nodes go dark one by one, the furthest from the centre first (Binaya, 2026-11-30: "resetting nodes should have
    // a nice animation of the nodes getting reset in order from furthest away from center"); the save is reset at once, only the look waits
    armReset(false); const T = TREES[a.kind], far = id => Math.hypot(T.by[id].x, T.by[id].y);
    const ids = a.tree.filter(i => i !== 'start').sort((p, q) => far(q) - far(p) || (p < q ? -1 : 1));
    if (S.resetTree(s, a)) {
      const step = Math.min(110, 900 / ids.length); keep.clear(); unwindT0 = -1;
      ids.forEach((nid, i) => keep.set(nid, {d: i * step, i, n: ids.length}));
      A.ui('click'); onChange(); draw(); startLoop(); if (hov) tipFor(hov);
    }
  });

  // the info box: patched in place (the LEARN button is never replaced while the screen is open)
  function nodeSub(n, a, fx) {
    const parts = n.name ? fx.slice() : fx.slice(1);
    const blk = S.treeLockedBy(a, n.id);
    if (blk) parts.push(t('ui.tree.lockedBy', {name: (blk.name || blk.id).toUpperCase()}));
    else if (n.excl === 'keystone' && !a.tree.includes(n.id)) parts.push(t('ui.tree.keyNote'));
    return parts.join(' · ');
  }
  function info(a) {
    const s = get.s(), T = TREES[a.kind], n = sel && T.by[sel], btn = $('trLearn');
    if (!n) { $('trTitle').textContent = a.name.toUpperCase(); $('trFx').textContent = ''; btn.disabled = true; btn.style.visibility = 'hidden'; return; }
    btn.style.visibility = 'visible';
    const fx = n.size === 'start' ? [] : fxLines(n.fx), st = n.size === 'start' ? 'learned' : state(n, a), pts = S.treePoints(s, a);
    $('trTitle').textContent = (n.name || (fx[0] || t('ui.tree.start'))).toUpperCase();
    $('trFx').textContent = nodeSub(n, a, fx);
    // no status line here either: LEARN lit or greyed and POINTS already say it (Binaya, 2026-11-30: "Don't put in extra text ... stating the obvious")
    btn.disabled = !(st === 'ready' && pts >= 1);
  }

  function bounds(a) {   // the tree's own outline in art px round the start (nodes + 4 px), so a wide flat tree is not fitted as a square
    let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
    for (const n of TREES[a.kind].nodes) { const r = TREE_NODE_R[n.size] + 4; x0 = Math.min(x0, n.x - r); x1 = Math.max(x1, n.x + r); y0 = Math.min(y0, n.y - r); y1 = Math.max(y1, n.y + r); }
    return [x0, x1, y0, y1];
  }
  function layout() {   // the whole-number factor: as big as lets this tree's outline fit the view, 2 to 5 (a small screen pans), centred on the outline
    const vw = view.clientWidth, vh = view.clientHeight, a = agent(), [x0, x1, y0, y1] = a ? bounds(a) : [-C, C, -C, C];
    k = Math.max(2, Math.min(5, Math.floor(Math.min(vw / (x1 - x0), vh / (y1 - y0)))));
    for (const c of [cv, gl]) { c.style.width = W * k + 'px'; c.style.height = W * k + 'px'; }
    cv.width = W; cv.height = W; gl.width = W * k; gl.height = W * k;
    wrap.style.width = W * k + 'px'; wrap.style.height = W * k + 'px';
    ox = vw / 2 - (C + (x0 + x1) / 2) * k; oy = vh / 2 - (C + (y0 + y1) / 2) * k;
    place();
  }
  function place() {   // keep the canvas covering the view (or inside it, when it is smaller)
    const vw = view.clientWidth, vh = view.clientHeight, wpx = W * k;
    ox = Math.min(Math.max(0, vw - wpx), Math.max(Math.min(0, vw - wpx), ox));
    oy = Math.min(Math.max(0, vh - wpx), Math.max(Math.min(0, vh - wpx), oy));
    wrap.style.left = Math.round(ox) + 'px'; wrap.style.top = Math.round(oy) + 'px';
  }
  function nodeAt(cx, cy) {   // the nearest node under a screen point (the hit radius is a little wider than the node, for a finger)
    const a = agent(); if (!a) return null; const r = wrap.getBoundingClientRect();
    const ax = (cx - r.left) / k, ay = (cy - r.top) / k; let best = null, bd = 1e9;
    for (const n of TREES[a.kind].nodes) { const d = Math.hypot(C + n.x - ax, C + n.y - ay); if (d <= TREE_NODE_R[n.size] + 5 && d < bd) { bd = d; best = n; } }
    return best;
  }
  let touchy = false;   // the last pointer was a finger: the selected node takes the hover light
  function pick(n, quiet) { if (!n || sel === n.id) return; sel = n.id; if (!quiet) A.ui('select'); if (touchy) hovId = sel; draw(); }
  // the hover tooltip (mouse): the node's name, what it gives and whether it can be learned, pinned above the node (Binaya, 2026-11-30)
  const tipEl = $('trTip');
  let tipAt = null;   // the last cursor point (client px) over a node
  function tipFor(n, cx, cy) {
    const a = agent(); if (!n || !a) { tipEl.classList.remove('on'); return; }
    const fx = n.size === 'start' ? [] : fxLines(n.fx), st = n.size === 'start' ? 'learned' : state(n, a);
    tipEl.children[0].textContent = (n.name || fx[0] || t('ui.tree.start')).toUpperCase();
    tipEl.children[1].textContent = nodeSub(n, a, fx);
    tipEl.children[1].style.display = tipEl.children[1].textContent ? '' : 'none';
    // no status line ("READY TO LEARN", "learn a node next to it"): the node's look and the frame colour already say it, the tip only adds detail
    // (Binaya, 2026-11-30: "Only add in sub-text for more details on the node")
    tipEl.dataset.st = st; tipEl.classList.add('on');
    if (cx != null) tipAt = [cx, cy]; tipPos();
  }
  // the tooltip sits by the cursor (Binaya, 2026-11-30: "Make the tooltip be positioned from the cursor's position"): below right of it, flipped
  // to the other side near the view's edge, on whole UI pixels
  function tipPos() {
    if (!tipAt || !tipEl.classList.contains('on')) return;
    const vr = view.getBoundingClientRect(), tw = tipEl.offsetWidth, th = tipEl.offsetHeight, mx = tipAt[0] - vr.left, my = tipAt[1] - vr.top;
    let lx = mx + 16, ty = my + 20;
    if (lx + tw > vr.width - 4) lx = mx - tw - 12;
    if (ty + th > vr.height - 4) ty = my - th - 12;
    tipEl.style.left = Math.round(Math.max(4, lx) / 2) * 2 + 'px'; tipEl.style.top = Math.round(Math.max(4, ty) / 2) * 2 + 'px';
  }
  let hov = null;
  function learn() {
    const s = get.s(), a = agent(); if (!a || !sel) return;
    const prev = a.tree.slice(), id0 = sel;
    if (S.learnNode(s, a, sel)) {
      const from = TREES[a.kind].by[id0].links.find(l => prev.includes(l)) || null;
      keep.delete(id0); anims.push({id: id0, from, t0: -1, seed: Math.random() * 6.28}); startLoop();
      A.ui('learn'); onChange(); draw(); if (hov) tipFor(hov);
    } else A.ui('deny');
  }

  view.addEventListener('pointerdown', e => { drag = {x: e.clientX, y: e.clientY, ox, oy, moved: false, touch: e.pointerType !== 'mouse'}; touchy = drag.touch; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', e => {
    if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 8) drag.moved = true; if (drag.moved) { ox = drag.ox + dx; oy = drag.oy + dy; place(); } return; }
    if (e.pointerType === 'mouse') { const n = nodeAt(e.clientX, e.clientY); touchy = false; pick(n, true); if (n !== hov) { hov = n; hovId = n ? n.id : null; if (n) A.ui('hover'); tipFor(n, e.clientX, e.clientY); } else if (n) { tipAt = [e.clientX, e.clientY]; tipPos(); } }   // hover shows a node and its tooltip
  });
  view.addEventListener('pointerleave', () => { hov = null; if (!touchy) hovId = null; tipFor(null); });
  // a double click (or double tap) on a node learns it (Binaya, 2026-11-30: "Let double clicking on a node also learn it.")
  let lastUp = {t: 0, id: null};
  view.addEventListener('pointerup', e => {
    const d = drag; drag = null; if (!d || d.moved) return;
    const n = nodeAt(e.clientX, e.clientY); pick(n);
    const now = performance.now();
    if (n && lastUp.id === n.id && now - lastUp.t < 400) { lastUp = {t: 0, id: null}; learn(); } else lastUp = {t: now, id: n ? n.id : null};
  });
  view.addEventListener('pointercancel', () => { drag = null; });
  $('trLearn').addEventListener('click', learn);
  $('treeX').onclick = () => close();

  function open(aid) {
    const s = get.s(); if (on || !s || !s.agents.some(a => a.id === aid)) return;
    on = true; id = aid; sel = null; hov = null; hovId = null; hovAmt = {}; anims = []; ghosts = []; keep.clear(); unwindT0 = -1; tipAt = null; tipFor(null); armReset(false); A.ui('open'); onOpen(); show(el, true); layout(); draw(); startLoop();
  }
  function close(quiet) { if (!on) return; on = false; cancelAnimationFrame(raf); raf = 0; armReset(false); show(el, false); if (!quiet) A.ui('close'); onClose(); }
  window.addEventListener('resize', () => { if (on) { layout(); draw(); } });

  // where a node is on the screen (css px), for tests
  const pt = nid => { const a = agent(), n = a && TREES[a.kind].by[nid]; if (!n) return null; const r = wrap.getBoundingClientRect(); return {x: r.left + (C + n.x + 0.5) * k, y: r.top + (C + n.y + 0.5) * k}; };
  return {open, close, draw, pt, get on() { return on; }, get sel() { return sel; }};
}
