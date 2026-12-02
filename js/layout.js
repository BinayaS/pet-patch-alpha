// Movable and resizable panels (Binaya, 2026-12-02: "Allow the user to resize and move around UI.").
// The drawer (#menu), the world panel (#info), the task panel (#tasks) and the welcome card (#help) can be moved by their header and
// resized by a grip in the bottom-right corner, on a desktop with a mouse (not on a phone or on touch). Every saved and shown
// left / top / width / height is a whole number of UI pixels (2 CSS px). The layout is one UI preference, `bramble.pref.layout`
// (not in the game save): {menu: {x, y, r, b, w, h}, ...}. x and y are UI pixels from the nearest screen edge per axis (r = 1: x is
// from the right edge, b = 1: y is from the bottom edge); w and h exist only when the player resized. Only changed panels are in it.
// The saved layout is never changed by clamping: a layout made on a big screen is only shown clamped on a small one.
const IDS = ['menu', 'info', 'tasks', 'help'], M = 8, GRIP = 20;
const PROPS = ['left', 'right', 'top', 'bottom', 'width', 'height', 'maxHeight', 'minHeight'];
const g2 = v => Math.round(v / 2) * 2;
const lim = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
const minOf = id => id === 'menu' ? [560, 200] : [220, 140];   // 560: the card list beside the 260px detail pane keeps room for a title and its switch

export function initLayout({$, pref, utipHide, onChange}) {
  const root = document.documentElement;
  let L = {}, drag = null, lastDown = null;
  const num = v => Number.isFinite(v) ? Math.round(v) : null;
  try {
    const o = JSON.parse(pref.get('layout', '') || '{}') || {};
    for (const id of IDS) {
      const a = o[id]; if (!a || typeof a !== 'object') continue;
      const e = {x: num(a.x), y: num(a.y), r: a.r ? 1 : 0, b: a.b ? 1 : 0};
      if (e.x === null || e.y === null || e.x < 0 || e.y < 0) continue;
      if (num(a.w) > 0) e.w = num(a.w);
      if (num(a.h) > 0) e.h = num(a.h);
      L[id] = e;
    }
  } catch (err) { L = {}; }
  const save = () => pref.set('layout', Object.keys(L).length ? JSON.stringify(L) : '');

  const css = name => parseFloat(getComputedStyle(root).getPropertyValue(name)) || 0;
  const cssW = () => css('--W') || innerWidth / (window.uiZ || 1), cssH = () => css('--H') || innerHeight / (window.uiZ || 1);
  const pageW = () => css('--sw') || cssW(), pageH = () => css('--sh') || cssH();   // the page in CSS px: right and bottom distances count from its edges
  const available = () => matchMedia('(pointer: fine)').matches && !root.classList.contains('mq-narrow') && !root.classList.contains('mq-land');
  const frozen = id => id === 'menu' && root.classList.contains('titled') && $('menu').dataset.tab === 'settings';   // the title screen's Settings panel is never moved
  const visible = el => getComputedStyle(el).display !== 'none' && !el.classList.contains('a-out') && !el.classList.contains('closing');
  const custom = id => !!L[id] && available() && !frozen(id);

  function wipe(el) { if (!el._lay) return; el._lay = false; for (const p of PROPS) el.style[p] = ''; }
  function put(el, o) { el._lay = true; for (const p of PROPS) el.style[p] = o[p] ?? ''; }
  const rectOf = el => ({l: el.offsetLeft, t: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight});
  const abs = r => ({left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px', right: 'auto', bottom: 'auto', maxHeight: 'none'});

  // show a saved entry, then keep the panel on screen (only the shown panel moves, the saved entry stays)
  function apply(id) {
    const el = $(id), e = L[id];
    if (el.classList.contains('lay-glide')) return;
    if (!e || !custom(id)) { wipe(el); return; }
    const px = n => n + 'px', o = {};
    if (e.r) { o.right = px(e.x * 2); o.left = 'auto'; } else { o.left = px(e.x * 2); o.right = 'auto'; }
    if (e.b) { o.bottom = px(e.y * 2); o.top = 'auto'; } else { o.top = px(e.y * 2); o.bottom = 'auto'; }
    if (e.w) o.width = px(e.w * 2);
    if (e.h) { o.height = px(e.h * 2); o.maxHeight = 'none'; }
    put(el, o);
    if (!visible(el)) return;
    const W = cssW(), H = cssH(), [mw, mh] = minOf(id);
    let w = el.offsetWidth, h = el.offsetHeight;
    if (e.w) { const nw = lim(e.w * 2, mw, W - 2 * M); if (nw !== e.w * 2) { el.style.width = nw + 'px'; w = el.offsetWidth; } }
    if (e.h) { const nh = lim(e.h * 2, mh, H - 2 * M); if (nh !== e.h * 2) { el.style.height = nh + 'px'; h = el.offsetHeight; } }
    const l = el.offsetLeft, t = el.offsetTop;
    let dx = 0, dy = 0;
    if (w <= W - 2 * M) { if (l < M) dx = M - l; else if (l + w > W - M) dx = W - M - (l + w); }
    if (h <= H - 2 * M) { if (t < M) dy = M - t; else if (t + h > H - M) dy = H - M - (t + h); }
    dx = dx > 0 ? Math.ceil(dx / 2) * 2 : Math.floor(dx / 2) * 2; dy = dy > 0 ? Math.ceil(dy / 2) * 2 : Math.floor(dy / 2) * 2;
    const hb = $('bottom');   // never cover the whole hotbar: lift the panel above it
    if (hb && hb.offsetWidth) {
      const bl = hb.offsetLeft, bt = hb.offsetTop, L2 = l + dx, T2 = t + dy;
      if (L2 <= bl && L2 + w >= bl + hb.offsetWidth && T2 <= bt && T2 + h >= bt + hb.offsetHeight) { const up = Math.floor((bt - M - (T2 + h)) / 2) * 2; if (T2 + up >= M) dy += up; }
    }
    if (dx) { if (e.r) el.style.right = (e.x * 2 - dx) + 'px'; else el.style.left = (e.x * 2 + dx) + 'px'; }
    if (dy) { if (e.b) el.style.bottom = (e.y * 2 - dy) + 'px'; else el.style.top = (e.y * 2 + dy) + 'px'; }
    if (id === 'info') { const nb = el.querySelector('.ibody'); if (nb && nb.scrollHeight > nb.clientHeight + 1) nb.classList.add('sc'); }   // text that now scrolls starts under the X
  }

  // the grips: one small corner mark per panel, drawn with CSS (index.html .grip)
  const grips = {}, edges = {}, box = document.createElement('div'); box.id = 'grips'; document.body.appendChild(box);   // one click-through layer; each grip and edge zone takes clicks itself
  // the side and corner zones (8 CSS px strips and 12 px squares on the panel border, mostly outside it) come first, so the grip stays on top
  const CUR = {n: 'ns', s: 'ns', e: 'ew', w: 'ew', nw: 'nwse', se: 'nwse', ne: 'nesw', sw: 'nesw'};
  for (const id of IDS) {
    edges[id] = {};
    for (const d of Object.keys(CUR)) {
      const z = document.createElement('i'); z.className = 'edge ' + CUR[d]; z.dataset.g = id; z.dataset.e = d; z.setAttribute('aria-hidden', 'true');
      z.addEventListener('pointerdown', e => start(id, e, 'size', d));
      box.appendChild(z); edges[id][d] = z;
    }
  }
  for (const id of IDS) {
    const g = document.createElement('i'); g.className = 'grip'; g.dataset.g = id; g.setAttribute('aria-hidden', 'true');
    g.addEventListener('pointerdown', e => start(id, e, 'size'));
    box.appendChild(g); grips[id] = g;
  }
  function sync() {
    for (const id of IDS) {
      const g = grips[id], el = $(id), show = available() && !frozen(id) && visible(el);
      if (g.classList.contains('on') !== show) g.classList.toggle('on', show);
      for (const d in edges[id]) { const z = edges[id][d]; if (z.classList.contains('on') !== show) z.classList.toggle('on', show); }
      if (!show) continue;
      const L0 = el.offsetLeft, T0 = el.offsetTop, w0 = el.offsetWidth, h0 = el.offsetHeight, Z = {
        n: [L0 + 4, T0 - 6, w0 - 8, 8], s: [L0 + 4, T0 + h0 - 2, w0 - 8, 8], w: [L0 - 6, T0 + 4, 8, h0 - 8], e: [L0 + w0 - 2, T0 + 4, 8, h0 - 8],
        nw: [L0 - 8, T0 - 8, 12, 12], ne: [L0 + w0 - 4, T0 - 8, 12, 12], sw: [L0 - 8, T0 + h0 - 4, 12, 12], se: [L0 + w0 - 4, T0 + h0 - 4, 12, 12]};
      for (const d in Z) { const s = edges[id][d].style, a = Z[d]; s.left = a[0] + 'px'; s.top = a[1] + 'px'; s.width = Math.max(0, a[2]) + 'px'; s.height = Math.max(0, a[3]) + 'px'; }
      g.style.left = (el.offsetLeft + el.offsetWidth - GRIP) + 'px'; g.style.top = (el.offsetTop + el.offsetHeight - GRIP) + 'px';
    }
  }
  function relayout() {
    if (drag) return;
    const on = available(); if (root.classList.contains('lay') !== on) root.classList.toggle('lay', on);
    for (const id of IDS) apply(id);
    sync();
  }

  // dragging: the header moves the panel, the grip resizes it
  function zone(id, e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return false;
    const t = e.target; if (!(t instanceof Element) || t.closest('button,input,textarea,select,a,[contenteditable]')) return false;
    if (id === 'menu') return !!t.closest('#mhead');
    if (id === 'tasks') return !!t.closest('.thead');
    const k = window.rectZ || 1; return (e.clientY - $(id).getBoundingClientRect().top) / k < 36;   // info and help: the top row
  }
  function start(id, e, mode, dir = 'se') {
    if (!available() || frozen(id) || drag) return;
    const el = $(id); if (!visible(el)) return;
    e.preventDefault(); e.stopPropagation();
    drag = {id, el, mode, dir, pid: e.pointerId, x0: e.clientX, y0: e.clientY, r: rectOf(el), moved: false};
    (mode === 'size' ? e.currentTarget : el).setPointerCapture?.(e.pointerId);
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const k = window.rectZ || 1, dx = (e.clientX - drag.x0) / k, dy = (e.clientY - drag.y0) / k, {el, r, id} = drag, W = cssW(), H = cssH();
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 3) return;
      drag.moved = true; utipHide(); root.classList.add(drag.mode === 'size' ? 'lay-size' : 'lay-drag'); if (drag.mode === 'size') root.dataset.lay = CUR[drag.dir]; el._lay = true;
      el.style.right = 'auto'; el.style.bottom = 'auto';
    }
    if (drag.mode === 'move') {
      el.style.left = lim(g2(r.l + dx), M, W - M - r.w) + 'px'; el.style.top = lim(g2(r.t + dy), M, H - M - r.h) + 'px';
    } else {
      const [mw, mh] = minOf(id);
      const d = drag.dir, re = g2(r.l + r.w), be = g2(r.t + r.h);   // the edge opposite to the one dragged stays where it is
      let l = r.l, t = r.t, w = r.w, h = r.h;
      if (d.includes('e')) w = lim(g2(r.w + dx), mw, W - M - r.l);
      if (d.includes('s')) h = lim(g2(r.h + dy), mh, H - M - r.t);
      if (d.includes('w')) { l = lim(g2(r.l + dx), M, re - mw); w = re - l; }
      if (d.includes('n')) { t = lim(g2(r.t + dy), M, be - mh); h = be - t; }
      el.style.left = l + 'px'; el.style.top = t + 'px'; el.style.maxHeight = 'none';
      el.style.width = w + 'px'; el.style.height = h + 'px';
    }
    sync();
  }
  function end(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    const {id, el, mode, moved} = drag, old = L[id] || {}; drag = null;
    if (moved && e.type !== 'pointercancel') {
      const {l, t, w, h} = rectOf(el), xr = Math.max(0, pageW() - (l + w)), yb = Math.max(0, pageH() - (t + h));
      const rr = xr < l ? 1 : 0, bb = yb < t ? 1 : 0, n = {x: Math.round((rr ? xr : l) / 2), y: Math.round((bb ? yb : t) / 2), r: rr, b: bb};
      if (mode === 'size') { n.w = Math.round(w / 2); n.h = Math.round(h / 2); } else { if (old.w) n.w = old.w; if (old.h) n.h = old.h; }
      L[id] = n; save();
    }
    root.classList.remove('lay-drag', 'lay-size'); delete root.dataset.lay;
    if (moved) { apply(id); sync(); onChange(); }
  }
  for (const id of IDS) {
    const el = $(id);
    el.addEventListener('pointerdown', e => {
      if (!available() || frozen(id) || !zone(id, e)) return;
      const now = performance.now(), d = lastDown;
      lastDown = {id, t: now, x: e.clientX, y: e.clientY};
      if (d && d.id === id && now - d.t < 400 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) { lastDown = null; e.preventDefault(); e.stopPropagation(); reset(id); return; }   // double-click on the header: this panel back to its place
      start(id, e, 'move');
    }, true);
    el.addEventListener('pointermove', e => {   // the header shows the grab hand
      if (drag || e.pointerType !== 'mouse') return;
      const c = available() && !frozen(id) && zone(id, {target: e.target, button: 0, pointerType: 'mouse', clientY: e.clientY}) ? 'grab' : '';
      if (el.style.cursor !== c) el.style.cursor = c;
    });
  }

  // back to the default place with a short glide (left, top, width and height only)
  function glide(el) {
    if (!visible(el) || !available()) { wipe(el); return; }
    const cur = rectOf(el); wipe(el); const def = rectOf(el);
    if (cur.l === def.l && cur.t === def.t && cur.w === def.w && cur.h === def.h) return;
    put(el, abs(cur)); void el.offsetWidth; el.classList.add('lay-glide'); put(el, abs(def));
    clearTimeout(el._gT); el._gT = setTimeout(() => { el.classList.remove('lay-glide'); wipe(el); relayout(); onChange(); }, 260);
  }
  function reset(id) {
    const ids = id ? [id] : Object.keys(L);
    for (const i of ids) { if (!L[i]) continue; delete L[i]; glide($(i)); }
    save(); sync(); onChange();
  }

  const ro = new ResizeObserver(() => { if (!drag) relayout(); });
  const mo = new MutationObserver(() => relayout());
  for (const id of IDS) { ro.observe($(id)); mo.observe($(id), {attributes: true, attributeFilter: ['class', 'data-tab']}); }
  mo.observe(root, {attributes: true, attributeFilter: ['class']});
  relayout();
  return {relayout, reset: () => reset(), changed: () => Object.keys(L).length > 0, available, custom};
}
