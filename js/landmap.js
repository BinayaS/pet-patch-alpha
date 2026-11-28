// The land map (MAP button on the hotbar, key M by default): one square per chunk on a pixel canvas, owned land coloured by its
// land, land for sale as a dim outline, buildings as dots, the farmer and the camera's view marked. A click or tap on a chunk
// moves the camera there and closes the map. Rule 1: the canvas has one canvas pixel per UI pixel (2 CSS px), drawn crisp.
// It draws only while open (a 250 ms check that skips an unchanged picture) and costs nothing when closed.
import {CHUNK} from './data.js';

const CS = CHUNK.size, M = 2, CELL_MIN = 4, CELL_MAX = 24;   // M: the empty border around the squares, in UI pixels
const LAND_COL = {meadow: 'leaf'};   // land id -> theme colour name (a new land adds one line; unknown lands use leaf)

export function initLandMap({$, S, A, show, get, isDot, onOpen, onClose}) {
  const el = $('lmap'), box = $('lmView'), cv = $('lmCv'), g = cv.getContext('2d');
  let on = false, timer = 0, key = '', geo = null, col = null, drag = null;

  const theme = () => { const st = getComputedStyle(document.documentElement), v = n => st.getPropertyValue('--' + n).trim() || '#000'; return {leaf: v('leaf'), leaf2: v('leaf2'), back: v('cream3'), wood: v('wood'), line: v('line'), gold: v('gold'), cam: '#ffffff'}; };
  const px = (x, y, w = 1, h = 1) => g.fillRect(Math.round(x), Math.round(y), w, h);
  function line(x0, y0, x1, y1) {   // a one-pixel line, pixel by pixel (never an anti-aliased canvas stroke)
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy;
    for (let n = 0; n < 4000; n++) { g.fillRect(x0, y0, 1, 1); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }

  // the world rectangle the camera shows, as four ground points (the corners of the screen that hit the ground)
  function camQuad(view) {
    const r = $('view').getBoundingClientRect(); if (!r.width) return null;
    const pts = [[0.04, 0.25], [0.96, 0.25], [0.96, 0.96], [0.04, 0.96]].map(([u, v]) => view.pick(r.left + r.width * u, r.top + r.height * v).pt);
    return pts.every(Boolean) ? pts : null;
  }

  function layout(s) {   // the grid: chunk range, cell size, canvas size (in UI pixels)
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; const buy = S.buyableChunks(s);
    for (const k of s.chunks) { const [cx, cz] = k.split(',').map(Number); x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); z0 = Math.min(z0, cz); z1 = Math.max(z1, cz); }
    for (const [cx, cz] of buy) { x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); z0 = Math.min(z0, cz); z1 = Math.max(z1, cz); }
    const gw = x1 - x0 + 1, gh = z1 - z0 + 1, aw = Math.floor(box.clientWidth / 2) - 2 * M, ah = Math.floor(box.clientHeight / 2) - 2 * M;
    const cell = Math.max(CELL_MIN, Math.min(CELL_MAX, Math.floor(aw / gw), Math.floor(ah / gh)));
    return {x0, z0, gw, gh, cell, w: gw * cell + 2 * M, h: gh * cell + 2 * M, buy};
  }

  function draw() {
    const s = get.s(), view = get.view(); if (!s || !view) return;
    const L = layout(s), fm = s.agents.find(a => a.kind === 'farmer'), quad = camQuad(view);
    const bs = s.buildings.filter(isDot);
    const k = [s.chunks.length, bs.length, L.cell, L.w, L.h, fm ? Math.round(fm.x) + ',' + Math.round(fm.z) : '', quad ? quad.map(p => Math.round(p.x) + ',' + Math.round(p.z)).join(';') : '', document.documentElement.className].join('|');
    if (k === key) return; key = k;
    if (!col) col = theme();
    if (cv.width !== L.w || cv.height !== L.h) { cv.width = L.w; cv.height = L.h; cv.style.width = L.w * 2 + 'px'; cv.style.height = L.h * 2 + 'px'; }
    geo = L; g.clearRect(0, 0, L.w, L.h);
    const at = (cx, cz) => [M + (cx - L.x0) * L.cell, M + (cz - L.z0) * L.cell], body = L.cell - 1;   // body: one pixel is left between squares
    for (const [cx, cz] of L.buy) {   // land for sale: a dim outline
      const [x, y] = at(cx, cz); g.fillStyle = col.wood; px(x, y, body, 1); px(x, y + body - 1, body, 1); px(x, y, 1, body); px(x + body - 1, y, 1, body);
    }
    for (const kk of s.chunks) {   // land you own: a square in the colour of its land, a darker edge below and to the right
      const [cx, cz] = kk.split(',').map(Number), [x, y] = at(cx, cz);
      g.fillStyle = col[LAND_COL[S.chunkLand(s, cx, cz)] || 'leaf']; px(x, y, body, body);
      g.fillStyle = col.leaf2; px(x, y + body - 1, body, 1); px(x + body - 1, y, 1, body - 1);
    }
    const sz = L.cell >= 8 ? 2 : 1, ux = L.cell / CS;   // buildings: small dots
    g.fillStyle = col.line;
    for (const b of bs) px(M + (b.x + 1 - L.x0 * CS) * ux - sz / 2, M + (b.z + 1 - L.z0 * CS) * ux - sz / 2, sz, sz);
    if (quad) {   // the camera's view
      g.fillStyle = col.cam; const q = quad.map(p => [M + (p.x - L.x0 * CS) * ux, M + (p.z - L.z0 * CS) * ux]);
      for (let i = 0; i < 4; i++) line(q[i][0], q[i][1], q[(i + 1) % 4][0], q[(i + 1) % 4][1]);
    }
    if (fm) {   // the farmer: a gold square with a dark edge
      const fx = Math.round(M + (fm.x - L.x0 * CS) * ux), fz = Math.round(M + (fm.z - L.z0 * CS) * ux);
      g.fillStyle = col.line; px(fx - 2, fz - 2, 5, 5); g.fillStyle = col.gold; px(fx - 1, fz - 1, 3, 3);
    }
    cv.dataset.cell = L.cell; cv.dataset.gw = L.gw; cv.dataset.gh = L.gh;
  }

  function centre() {   // a map larger than the box starts on the farmer
    const s = get.s(), fm = s.agents.find(a => a.kind === 'farmer'); if (!geo || !fm) return;
    const ux = geo.cell / CS; box.scrollLeft = Math.max(0, (M + (fm.x - geo.x0 * CS) * ux) * 2 - box.clientWidth / 2); box.scrollTop = Math.max(0, (M + (fm.z - geo.z0 * CS) * ux) * 2 - box.clientHeight / 2);
  }

  // the chunk under a screen point, or null when it is not land you own or can buy
  function chunkAt(clientX, clientY) {
    const r = cv.getBoundingClientRect(), s = get.s(); if (!geo || !s || !r.width) return null;
    const ux = (clientX - r.left) / r.width * cv.width - M, uz = (clientY - r.top) / r.height * cv.height - M; if (ux < 0 || uz < 0) return null;
    const cx = geo.x0 + Math.floor(ux / geo.cell), cz = geo.z0 + Math.floor(uz / geo.cell);
    return S.ownsChunk(s, cx, cz) || geo.buy.some(c => c[0] === cx && c[1] === cz) ? [cx, cz] : null;
  }
  // where a chunk is on the screen (css px), for tests
  function pt(cx, cz) {
    const r = cv.getBoundingClientRect(); if (!geo) return null;
    return {x: r.left + (M + (cx - geo.x0 + 0.5) * geo.cell) / cv.width * r.width, y: r.top + (M + (cz - geo.z0 + 0.5) * geo.cell) / cv.height * r.height};
  }

  function open() {
    if (on || !get.s() || !get.view()) return; on = true; col = theme(); key = ''; geo = null; A.ui('open'); onOpen();
    show(el, true); draw(); centre();
    timer = setInterval(draw, 250);
  }
  function close(quiet) { if (!on) return; on = false; clearInterval(timer); show(el, false); if (!quiet) A.ui('close'); onClose(); }

  box.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { drag = {x: e.clientX, y: e.clientY, sx: box.scrollLeft, sy: box.scrollTop, moved: false}; box.setPointerCapture(e.pointerId); } else drag = {moved: false}; });
  box.addEventListener('pointermove', e => { if (!drag || drag.x === undefined) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true; if (drag.moved) { box.scrollLeft = drag.sx - dx; box.scrollTop = drag.sy - dy; } });
  box.addEventListener('pointerup', e => {
    const d = drag; drag = null; if (!d || d.moved || !on) return;
    const c = chunkAt(e.clientX, e.clientY); if (!c) { A.ui('deny'); return; }
    A.ui('select'); get.view().focus((c[0] + 0.5) * CS, (c[1] + 0.5) * CS); close(true);
  });
  box.addEventListener('pointercancel', () => { drag = null; });
  $('lmapX').onclick = () => close();

  return {open, close, toggle: () => on ? close() : open(), get on() { return on; }, pt, draw};
}
