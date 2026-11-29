// Island sides and vegetation (Binaya, 2026-11-29: "work on the textures for the island sides and add in better vegetation. Keep it pixel
// art but you can make the vegetation 3d pixel art but try not to use voxel art").
// Everything here is drawn in code at load (no png): the cliff atlas (64 px wide, 8 px per unit) and the vegetation atlas (128 x 96,
// appended under the feat16 and deco16 sheets), plus the low-poly shapes (tree crowns, bushes, ferns, grass, ivy). The shapes are
// a few triangles carrying pixel-art textures at the world density (8 px per unit); light is baked into vertex colours. No cubes.
// Plain arrays only (no THREE here): view.js turns them into one BufferGeometry per chunk.

const mk = seed => { let r = (seed * 9301 + 49297) % 233280 || 1; return () => (r = (r * 9301 + 49297) % 233280) / 233280; };
const px = g => (x, y, c) => { g.fillStyle = c; g.fillRect(x, y, 1, 1); };
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
const mul = (c, k) => c.map(v => Math.max(0, Math.min(255, Math.round(v * k))));
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// ---------------- island sides: one atlas, 64 px wide (8 units), layers stacked, each padded with a copy of its first and last row ----------------
// h: rows (8 per unit), inset: how far it steps in from an open edge (units).
export const CLIFF = [
  {h: 7, inset: 0}, {h: 10, inset: 0.125}, {h: 12, inset: 0.4}, {h: 12, inset: 0.8}, {h: 12, inset: 1.3}, {h: 12, inset: 1.9}, {h: 12, inset: 2.6},
];
export const CLIFF_W = 64;
const ROCK_A = [142, 132, 140], ROCK_B = [74, 84, 116];   // warm grey-brown near the dirt, cool blue-grey at the bottom

function drawLip(g, rnd) {   // 64 x 7: the grass lip, with irregular drips of grass hanging over the dirt
  const P = px(g), W = CLIFF_W, p1 = rnd() * 6.28, p2 = rnd() * 6.28, p3 = rnd() * 6.28;
  for (let x = 0; x < W; x++) for (let y = 3; y < 7; y++) P(x, y, ['#4a2c16', '#573419', '#684020', '#774a26'][y - 3]);   // dirt in the shade of the lip behind the drips
  for (let x = 0; x < W; x++) {
    const a = Math.sin(6.283 * 3 * x / W + p1) * 0.5 + Math.sin(6.283 * 7 * x / W + p2) * 0.3 + Math.sin(6.283 * 13 * x / W + p3) * 0.2;
    let len = 3 + (a > 0.2 ? Math.round((a - 0.2) / 0.8 * 3.4 + rnd() * 1.0) : 0);
    if (rnd() < 0.07) len = 4 + Math.floor(rnd() * 3);   // a thin strand
    len = Math.min(7, len);
    for (let y = 0; y < len; y++) P(x, y, y === 0 ? '#9cc25a' : y === 1 ? '#86aa4e' : y === 2 ? '#699841' : y === len - 1 ? '#3f6a2a' : '#557f35');
    if (len >= 5 && rnd() < 0.6) P(x === W - 1 ? 0 : x + 1, len - 1, '#4a7530');   // a leaf at the tip of a drip
    if (rnd() < 0.05) P(x, 0, rnd() < 0.5 ? '#fff1f4' : '#f6c453');   // a tiny flower
  }
}
function drawDirt(g, rnd) {   // 64 x 10: dirt with strata, pebbles, buried stones and roots; the top rows are in the shade of the lip
  const P = px(g), W = CLIFF_W, H = 10;
  g.fillStyle = '#7a4c27'; g.fillRect(0, 0, W, H);
  for (let k = 0; k < 150; k++) { const x = Math.floor(rnd() * W), y = Math.floor(rnd() * H), n = 2 + Math.floor(rnd() * 3), c = rnd() < 0.55 ? '#6a4122' : '#8c5a2e'; for (let i = 0; i < n; i++) P((x + i) % W, y, c); }
  for (let x = 0; x < W; x++) { P(x, 0, '#46281200'.slice(0, 7)); P(x, 1, x % 3 ? '#5a3719' : '#4f301a'); P(x, H - 1, '#4a2c14'); }
  const stone = (x, y, w, h) => {   // a pebble: grey body, light top-left, dark bottom
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if ((i === 0 || i === w - 1) && (j === 0 || j === h - 1)) continue;
      P((x + i) % W, y + j, j === 0 ? '#cfc7b6' : j === h - 1 || i === w - 1 ? '#6d675f' : '#a8a095');
    }
  };
  for (let k = 0; k < 6; k++) stone(Math.floor(rnd() * W), 3 + Math.floor(rnd() * 5), 3, 2);
  for (let k = 0; k < 2; k++) stone(Math.floor(rnd() * W), 3 + Math.floor(rnd() * 3), 5, 4);
  for (let k = 0; k < 7; k++) {   // roots: wavy, dark, with a lighter edge and a side branch
    let x = Math.floor(rnd() * W); const n = 4 + Math.floor(rnd() * 5);
    for (let y = 1; y < 1 + n && y < H - 1; y++) {
      P(x % W, y, y % 2 ? '#3d2410' : '#4a2c14'); if (y > 2 && y % 3 === 0 && rnd() < 0.5) P((x + 1) % W, y, '#5a3a1c');
      if (rnd() < 0.3) x += rnd() < 0.5 ? 1 : -1; x = (x + W) % W;
    }
    if (rnd() < 0.5) { const y = 3 + Math.floor(rnd() * 3); for (let i = 1; i < 4; i++) P((x + i) % W, y + (i > 1 ? 1 : 0), '#3d2410'); }
  }
  for (let x = 0; x < W; x++) if (rnd() < 0.35) P(x, H - 2, '#8b8277');   // grit towards the rock
}
function drawRock(g, rnd, r) {   // 64 x 12: stone bricks in the first two rock layers, rough cut rock below; cooler towards the bottom
  const P = px(g), W = CLIFF_W, H = 12, base = mix(ROCK_A, ROCK_B, r / 4);
  const tone = k => hex(mul(base, k));
  if (r < 2) {
    for (let c = 0; c < 2; c++) {   // two courses of 6 rows
      const ws = []; let sum = 0; while (sum < W) { let w = 11 + Math.floor(rnd() * 5); if (W - sum - w < 8) w = W - sum; ws.push(w); sum += w; }
      let x0 = Math.floor(rnd() * 8);
      for (const w of ws) {
        const t = 0.9 + rnd() * 0.2, y0 = c * 6;
        for (let j = 0; j < 6; j++) for (let i = 0; i < w; i++) {
          const x = (x0 + i) % W, y = y0 + j;
          let k = t; if (j === 0) k *= 1.22; else if (j === 4) k *= 0.88; if (i === 0) k *= 1.1; if (i === w - 1) k *= 0.85;
          if (j === 5 || i === w - 1) k = 0.58 + 0.04 * (j & 1);   // mortar
          if (rnd() < 0.08 && j > 0 && j < 5) k *= 0.93;
          P(x, y, tone(k));
        }
        if (rnd() < 0.3) { const x = (x0 + 1 + Math.floor(rnd() * (w - 3))) % W, y = c * 6 + 1; P(x, y + 1, tone(0.6)); P(x, y + 2, tone(0.6)); }   // a crack
        if (r === 0 && c === 0 && rnd() < 0.5) for (let i = 1; i < w - 1; i++) if (rnd() < 0.5) P((x0 + i) % W, 0, rnd() < 0.5 ? '#6f9a45' : '#587f38');   // moss on top
        x0 = (x0 + w) % W;
      }
    }
  } else {
    const n = 9, sx = [], sy = [], st = [];
    for (let i = 0; i < n; i++) { sx.push((i + rnd() * 0.8) * W / n); sy.push(rnd() * H); st.push(0.88 + rnd() * 0.24); }
    const cell = new Array(W * H), edge = new Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let b1 = 1e9, b2 = 1e9, bi = 0;
      for (let i = 0; i < n; i++) {
        let dx = Math.abs(x - sx[i]); dx = Math.min(dx, W - dx); const d = Math.hypot(dx * 1.0, (y - sy[i]) * 1.5);
        if (d < b1) { b2 = b1; b1 = d; bi = i; } else if (d < b2) b2 = d;
      }
      cell[y * W + x] = bi; edge[y * W + x] = b2 - b1 < 1.3;
    }
    const at = (x, y) => y < 0 ? -1 : cell[Math.min(H - 1, y) * W + ((x + W) % W)];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = at(x, y); let k = st[i];
      if (edge[y * W + x]) k = 0.55; else {
        if (at(x - 1, y) !== i || at(x, y - 1) !== i) k *= 1.2; else if (at(x + 1, y) !== i || at(x, y + 1) !== i) k *= 0.82;
        if (rnd() < 0.07) k *= rnd() < 0.5 ? 0.9 : 1.1;
      }
      P(x, y, tone(k));
    }
    if (r === 2) for (let k = 0; k < 5; k++) { const x = Math.floor(rnd() * W); P(x, 0, '#587f38'); if (rnd() < 0.6) P((x + 1) % W, 0, '#6f9a45'); }   // a little moss
  }
  for (let x = 0; x < W; x++) P(x, H - 1, tone(0.5));   // the dark bottom edge
  if (r === 4) {   // the tip: stalactite points, the rest is cut away
    g.globalCompositeOperation = 'destination-out'; const ph = rnd() * 6;
    for (let x = 0; x < W; x++) { const t = Math.abs(((x / W * 6 + ph) % 1) - 0.5) * 2, d = Math.round(1 + t * 6 + (rnd() < 0.3 ? 1 : 0)); g.fillRect(x, H - d, 1, d); }
    g.globalCompositeOperation = 'source-over';
  }
}
function cliffLayer(li) {   // one layer's texture (64 x h)
  const o = CLIFF[li], c = cv(CLIFF_W, o.h), g = c.getContext('2d'), rnd = mk(1234 + li * 77);
  if (li === 0) drawLip(g, rnd); else if (li === 1) drawDirt(g, rnd); else drawRock(g, rnd, li - 2);
  return c;
}
let atlasCache = null;
export function cliffAtlas() {   // {cv, rows: first row of each layer in the atlas, H}
  if (atlasCache) return atlasCache;
  let H = 0; for (const o of CLIFF) H += o.h + 2;
  const c = cv(CLIFF_W, H), g = c.getContext('2d'), rows = []; let y = 0;
  CLIFF.forEach((o, li) => {
    const l = cliffLayer(li);
    g.drawImage(l, 0, 0, CLIFF_W, 1, 0, y, CLIFF_W, 1); g.drawImage(l, 0, 0, CLIFF_W, o.h, 0, y + 1, CLIFF_W, o.h);
    g.drawImage(l, 0, o.h - 1, CLIFF_W, 1, 0, y + 1 + o.h, CLIFF_W, 1); rows.push(y + 1); y += o.h + 2;
  });
  return atlasCache = {cv: c, rows, H};
}
export const cliffLayerCanvas = cliffLayer;   // for the small islets and the rising-land skirt

// ---------------- vegetation atlas (128 x 96; view.js puts it under feat16 and deco16) ----------------
export const VW = 128, VH = 96;
export const REG = {   // [x, y, w, h] in the vegetation atlas
  tile: i => [i * 16 + 1, 1, 14, 14],          // opaque leaf tiles: 0 oak, 1 pine, 2 birch, 3 bush, 4 berry bush, 5 herb, 6 herb in flower
  bark: i => [i * 16 + 3, 17, 10, 14],         // 0 oak, 1 pine, 2 birch
  card: i => [i * 16 + 1, 33, 14, 14],         // 0 oak cluster, 1 pine bough, 2 birch cluster, 3 bush cluster, 4 fern, 5 tall grass, 6 tall grass B, 7 fern B
  flower: i => [i * 16 + 1, 49, 14, 14],       // flower clumps: 0 red, 1 yellow, 2 white, 3 blue, 4 pink, 5 lilac
  berry: i => [97 + i * 8, 50, 4, 4],         // a berry (0) or a bloom (1), 4 x 4 px, on the bushes
  ivy: i => [i * 10, 64, 8, IVY_LEN[i]],       // hanging ivy strips, 8 px wide
};
export const IVY_LEN = [16, 20, 24, 24, 28, 32, 32, 32];
const OAK = [[106, 168, 70], [150, 200, 90], [72, 130, 58], [54, 102, 52]], PINE = [[70, 142, 104], [112, 180, 130], [44, 104, 86], [30, 76, 68]], BIRCH = [[172, 206, 84], [208, 232, 108], [128, 172, 70], [92, 136, 56]];
const BUSH = [[96, 164, 66], [136, 196, 86], [68, 126, 56], [52, 98, 52]], HERB = [[100, 176, 138], [146, 210, 166], [70, 134, 108], [52, 100, 88]];

function leafTile(g, x0, rnd, pal, extra) {
  const P = px(g); g.fillStyle = hex(pal[0]); g.fillRect(x0, 0, 16, 16);
  for (let k = 0; k < 34; k++) {
    const x = x0 + Math.floor(rnd() * 15), y = Math.floor(rnd() * 15), q = rnd(), c = hex(q < 0.4 ? pal[1] : q < 0.8 ? pal[2] : pal[3]), w = 2 + (rnd() < 0.4 ? 1 : 0);
    for (let i = 0; i < w; i++) P(x + i, y, c); P(x + (rnd() < 0.5 ? 0 : 1), y + 1, c);
  }
  if (extra) for (const [x, y] of [[2, 3], [9, 2], [5, 8], [11, 9], [1, 11]]) { P(x0 + x, y, extra[1]); P(x0 + x + 1, y, extra[0]); P(x0 + x, y + 1, extra[0]); P(x0 + x + 1, y + 1, extra[2]); }   // five berries (or blooms): 2 x 2 px
}
function barkTile(g, x0, y0, rnd, c0, c1, marks) {   // vertical bark, 16 x 16 (10 px used)
  const P = px(g); g.fillStyle = c0; g.fillRect(x0, y0, 16, 16);
  for (let x = 0; x < 16; x++) { if (x % 4 === 1) for (let y = 0; y < 16; y++) if (rnd() < 0.85) P(x0 + x, y0 + y, c1); }
  if (marks) for (let k = 0; k < 7; k++) { const x = x0 + 3 + Math.floor(rnd() * 8), y = y0 + Math.floor(rnd() * 15); P(x, y, marks); P(x + 1, y, marks); }
}
function blobCard(g, x0, y0, w, h, pal, rnd, drop) {   // a ragged leaf cluster, lit from the top left; drop: hangs longer at the bottom (pine boughs)
  const P = px(g);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const nx = (x + 0.5 - w / 2) / (w / 2), ny = (y + 0.5 - h / 2) / (h / 2), r = Math.hypot(nx, ny + (drop ? -0.15 * ny : 0)), edge = (rnd() * 0.35), ok = drop ? (Math.abs(nx) < 0.15 + (y / h) * 0.95 - edge * 0.5 && !((x + y) % 3 === 0 && Math.abs(nx) > 0.5 * (y / h) + 0.2)) : r < 1 - edge * 0.7;
    if (!ok) continue;
    const l = -(0.6 * nx + 0.8 * ny); let c = pal[1]; c = l > 0.4 ? pal[1] : l < -0.25 ? pal[2] : pal[0];
    if (rnd() < 0.12) c = rnd() < 0.5 ? pal[1] : pal[3];
    if (drop && (x + Math.floor(y / 2)) % 4 === 0) c = pal[2];
    P(x0 + x, y0 + y, hex(c));
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {   // a darker rim on the bottom and right
    const d = g.getImageData(x0 + x, y0 + y, 1, 1).data; if (!d[3]) continue;
    const below = y === h - 1 ? 0 : g.getImageData(x0 + x, y0 + y + 1, 1, 1).data[3];
    if (!below && rnd() < 0.8) P(x0 + x, y0 + y, hex(pal[3]));
  }
}
function fernCard(g, x0, y0, rnd, big) {   // a fan of fronds: a stem with leaflets, arching out
  const P = px(g), L = [hex([112, 176, 80]), hex([74, 138, 64]), hex([48, 100, 52])];
  for (const [dx, lean] of big ? [[7, -0.5], [7, 0.5], [7, 0]] : [[7, -0.35], [7, 0.35], [7, 0]]) {
    const n = lean ? 11 : 12;
    for (let s = 0; s < n; s++) {
      const x = Math.round(dx + lean * s * 1.1), y = 13 - s; if (x < 0 || x > 13 || y < 0) continue;
      P(x0 + x, y0 + y, L[2]);
      const ln = Math.max(1, Math.round((s < 3 ? s : n - s) * 0.5 + (big ? 1 : 0.5)));
      for (let k = 1; k <= ln; k++) { P(x0 + x - k, y0 + y - (k > 1 ? 1 : 0), k % 2 ? L[1] : L[0]); P(x0 + x + k, y0 + y - (k > 1 ? 1 : 0), k % 2 ? L[0] : L[1]); }
    }
  }
}
function tallGrass(g, x0, y0, rnd, tint) {
  const P = px(g), low = tint ? [70, 124, 52] : [58, 112, 48], high = tint ? [160, 196, 84] : [128, 184, 80];
  for (let b = 0; b < 6; b++) {
    const bx = 2 + b * 2 + (rnd() < 0.4 ? 1 : 0), hh = 8 + Math.floor(rnd() * 6), lean = (rnd() - 0.5) * 0.7;
    for (let y = 0; y < hh; y++) { const x = Math.round(bx + lean * y * (y / hh)), t = y / hh; if (x < 0 || x > 13) continue; P(x0 + x, y0 + 13 - y, hex(mix(low, high, t))); if (y > 2 && y < hh - 2 && rnd() < 0.2) P(x0 + x + 1, y0 + 13 - y, hex(mix(low, high, t * 0.6))); }
  }
}
const BLOOMS = [[[222, 64, 64], [255, 150, 130]], [[246, 200, 60], [255, 238, 150]], [[250, 248, 240], [255, 210, 70]], [[84, 130, 240], [190, 214, 255]], [[240, 110, 170], [255, 190, 215]], [[172, 120, 226], [226, 204, 255]]];
function flowerClump(g, x0, y0, rnd, bl) {
  const P = px(g); tallGrass(g, x0, y0 + 3, rnd, false);
  g.clearRect(x0, y0, 14, 3);
  for (let k = 0; k < 4; k++) {
    const x = 2 + Math.floor((k * 3 + rnd() * 2)), y = 1 + Math.floor(rnd() * 4) + (k % 2) * 2;
    for (let yy = y + 1; yy < 12; yy++) P(x0 + x, y0 + yy, '#3f7a34');
    const [c, c2] = bl; P(x0 + x, y0 + y, hex(c2)); P(x0 + x - 1, y0 + y, hex(c)); P(x0 + x + 1, y0 + y, hex(c)); P(x0 + x, y0 + y - 1, hex(c)); P(x0 + x, y0 + y + 1, hex(c));
  }
}
function ivyStrip(g, x0, y0, len, rnd, flower) {   // 8 wide: a wiggling vine with alternate leaves and tiny flowers, tapering at the end
  const P = px(g), D = ['#2f5a2a', '#44823a', '#68b048', '#98d468'], FL = flower === 0 ? ['#fff1f4', '#f6c453'] : flower === 1 ? ['#f6a0c4', '#fff1f4'] : ['#c8a0ee', '#fff1f4'];
  let sx = 3 + (rnd() < 0.5 ? 1 : 0);
  for (let y = 0; y < len; y++) {
    if (y > 2 && rnd() < 0.25) sx = Math.max(2, Math.min(5, sx + (rnd() < 0.5 ? 1 : -1)));
    const taper = len - y < 5;
    P(x0 + sx, y0 + y, y % 2 ? D[0] : D[1]);
    if (y % 3 === 1 && !(taper && rnd() < 0.5)) {   // a leaf: 3 px, alternating sides
      const side = (y / 3 | 0) % 2 ? 1 : -1, lx = sx + side;
      P(x0 + lx, y0 + y, D[2]); P(x0 + lx + side, y0 + y, D[1]); P(x0 + lx, y0 + y + 1, D[1]); P(x0 + lx, y0 + y - 1, D[3]); if (!taper) P(x0 + lx + side, y0 + y - 1, D[2]);
    }
    if (y % 5 === 3 && y > 3 && !taper && rnd() < 0.8) { const fx = sx + (rnd() < 0.5 ? -2 : 2); P(x0 + fx, y0 + y, FL[0]); P(x0 + fx, y0 + y + 1, FL[1]); }
    if (y % 4 === 0 && y > 0) { const bx = sx + (rnd() < 0.5 ? -1 : 1) * 2; if (bx >= 0 && bx <= 7 && !taper) { P(x0 + bx, y0 + y, D[1]); P(x0 + bx, y0 + y + 1, D[0]); } }
  }
}
let vegCache = null;
export function vegAtlas() {
  if (vegCache) return vegCache;
  const c = cv(VW, VH), g = c.getContext('2d'), rnd = mk(77);
  [[OAK], [PINE], [BIRCH], [BUSH], [BUSH], [HERB], [HERB]].forEach(([pal, ex], i) => leafTile(g, i * 16, rnd, pal, ex));
  barkTile(g, 0, 16, rnd, '#a8683a', '#8a5226'); barkTile(g, 16, 16, rnd, '#946a48', '#70482e'); barkTile(g, 32, 16, rnd, '#e6e1d2', '#c8c2b0', '#3c3a38');
  blobCard(g, 1, 33, 14, 14, OAK, rnd); blobCard(g, 17, 33, 14, 14, PINE, rnd, true); blobCard(g, 33, 33, 14, 14, BIRCH, rnd); blobCard(g, 49, 33, 14, 14, BUSH, rnd);
  fernCard(g, 65, 33, rnd, true); tallGrass(g, 81, 33, rnd, false); tallGrass(g, 97, 33, rnd, true); fernCard(g, 113, 33, rnd, false);
  BLOOMS.forEach((b, i) => flowerClump(g, i * 16 + 1, 49, rnd, b));
  for (const [i, c] of [['#e8453c', '#ffb0a0', '#a02424'], ['#b58be0', '#f4e8ff', '#7a54b0']].entries()) {   // berry and bloom: round 4 x 4
    const P = px(g), x0 = 97 + i * 8; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (!((x === 0 || x === 3) && (y === 0 || y === 3))) P(x0 + x, 50 + y, x + y > 3 ? c[2] : c[0]);
    P(x0 + 1, 51, c[1]);
  }
  IVY_LEN.forEach((l, i) => ivyStrip(g, i * 10, 64, l, rnd, i % 3));
  return vegCache = c;
}

// ---------------- shapes ----------------
const LDIR = (() => { const v = [-0.45, 0.8, 0.4], l = Math.hypot(...v); return v.map(c => c / l); })();   // light from the top left, like the buildings
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const shadeOf = (n, ao = 1) => { const d = dot(n, LDIR), s = (0.62 + 0.42 * Math.max(0, d)) * ao, w = Math.max(0, d); return [s * (0.95 + 0.1 * w), s, s * (1.05 - 0.1 * w)]; };
const hash3 = (x, y, z) => { let h = Math.imul(Math.round(x * 53) + 1013, 73856093) ^ Math.imul(Math.round(y * 53) + 77, 19349663) ^ Math.imul(Math.round(z * 53) + 311, 83492791); h ^= h >>> 13; h = Math.imul(h, 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class VB {   // a merged vegetation mesh: world positions, a view-space corner (0 for solids), uv, sway, vertex colour + height (vc)
  constructor(W, H, ay) { this.W = W; this.H = H; this.ay = ay; this.pos = []; this.cor = []; this.uv = []; this.sw = []; this.vc = []; this.idx = []; this.tris = 0; }
  get n() { return this.pos.length / 3; }
  vert(p, u, v, sw, c, lift) { this.pos.push(p[0], p[1], p[2]); this.cor.push(0, 0); this.uv.push(u / this.W, 1 - (this.ay + v) / this.H); this.sw.push(sw); this.vc.push(c[0], c[1], c[2], lift); }
  tri3(a, b, c) { this.idx.push(a, b, c); this.tris++; }
  // a convex polygon with a flat texture patch at 8 px per unit (the patch is moved to sit inside the region)
  poly(pts, reg, sw, out, ao, lift0 = 0) {
    let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))); if (dot(n, sub(pts[0], out)) < 0) n = [-n[0], -n[1], -n[2]];
    const e1 = norm(sub(pts[1], pts[0])), e2 = cross(n, e1), ab = pts.map(p => { const d = sub(p, pts[0]); return [dot(d, e1) * 8, dot(d, e2) * 8]; });
    const x0 = Math.min(...ab.map(a => a[0])), x1 = Math.max(...ab.map(a => a[0])), y0 = Math.min(...ab.map(a => a[1])), y1 = Math.max(...ab.map(a => a[1]));
    const k = Math.min(1, reg[2] / Math.max(1e-6, x1 - x0), reg[3] / Math.max(1e-6, y1 - y0)), cu = reg[0] + reg[2] / 2, cvv = reg[1] + reg[3] / 2, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, i0 = this.n;
    pts.forEach((p, i) => this.vert(p, cu + (ab[i][0] - mx) * k, cvv - (ab[i][1] - my) * k, sw, shadeOf(n, ao ? ao(p) : 1), p[1] + lift0));
    for (let i = 1; i < pts.length - 1; i++) this.tri3(i0, i0 + i, i0 + i + 1);
  }
  // a card: width w along `right`, height h along `up` from the point `at` (the middle of the bottom edge); the whole art region fills it
  card(at, right, up, w, h, reg, sw, out, ao, flip) {
    const a = [at[0] - right[0] * w / 2, at[1] - right[1] * w / 2, at[2] - right[2] * w / 2], b = [at[0] + right[0] * w / 2, at[1] + right[1] * w / 2, at[2] + right[2] * w / 2];
    const c = [b[0] + up[0] * h, b[1] + up[1] * h, b[2] + up[2] * h], d = [a[0] + up[0] * h, a[1] + up[1] * h, a[2] + up[2] * h];
    let n = norm(cross(sub(b, a), sub(d, a))); if (dot(n, sub(at, out)) < 0) n = [-n[0], -n[1], -n[2]];
    const [rx, ry, rw, rh] = reg, i0 = this.n, f = flip ? 1 : 0;
    [[a, f ? rx + rw : rx, ry + rh], [b, f ? rx : rx + rw, ry + rh], [c, f ? rx : rx + rw, ry], [d, f ? rx + rw : rx, ry]].forEach(([p, u, v]) => this.vert(p, u, v, sw, shadeOf(n, ao ? ao(p) : 1), p[1]));
    this.tri3(i0, i0 + 1, i0 + 2); this.tri3(i0, i0 + 2, i0 + 3);
  }
  card2(at, right, up, w, h, reg, sw, out, ao, flip, liftBase, mult) {   // like card, but the lift (sway height) counts from liftBase and ao is a vertical ramp
    const a = [at[0] - right[0] * w / 2, at[1] - right[1] * w / 2, at[2] - right[2] * w / 2], b = [at[0] + right[0] * w / 2, at[1] + right[1] * w / 2, at[2] + right[2] * w / 2];
    const c = [b[0] + up[0] * h, b[1] + up[1] * h, b[2] + up[2] * h], d = [a[0] + up[0] * h, a[1] + up[1] * h, a[2] + up[2] * h];
    const [rx, ry, rw, rh] = reg, i0 = this.n, f = flip ? 1 : 0, n = norm(out);
    [[a, f ? rx + rw : rx, ry + rh, 0], [b, f ? rx : rx + rw, ry + rh, 0], [c, f ? rx : rx + rw, ry, 1], [d, f ? rx + rw : rx, ry, 1]].forEach(([p, u, v, t]) => this.vert(p, u, v, sw, shadeOf(n, ao(t) * (mult || 1)), liftBase(t)));
    this.tri3(i0, i0 + 1, i0 + 2); this.tri3(i0, i0 + 2, i0 + 3);
  }
}
const ICO = [0, 1].map(sd => {   // unit icospheres: 20 and 80 triangles
  const t = (1 + Math.sqrt(5)) / 2, v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const nm = p => { const l = Math.hypot(...p); return p.map(c => c / l); }, mid = (a, b) => nm([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
  let tri = f.map(([i, j, k]) => [nm(v[i]), nm(v[j]), nm(v[k])]);
  for (let d = 0; d < sd; d++) tri = tri.flatMap(([a, b, c]) => { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  return tri;
});
// a lumpy low-poly ball; the lower faces are left out (the camera never looks from below). ao runs 0.74 at the bottom to 1 at the top.
function blob(vb, cx, cy, cz, rx, ry, rz, fine, reg, sw, seed, jit = 0.14, aoMin = 0.76) {
  const lo = cy - ry, hi = cy + ry, ao = p => aoMin + (1 - aoMin) * Math.max(0, Math.min(1, (p[1] - lo) / (hi - lo)));
  const P = u => { const j = 1 + jit * (hash3(u[0] + seed, u[1], u[2]) - 0.5) * 2; return [cx + u[0] * rx * j, cy + u[1] * ry * j, cz + u[2] * rz * j]; };
  for (const t of ICO[fine ? 1 : 0]) {
    if ((t[0][1] + t[1][1] + t[2][1]) / 3 < -0.55) continue;
    vb.poly(t.map(P), reg, sw, [cx, cy, cz], ao);
  }
}
// leaf clusters stuck on a ball (ragged outline), facing out
function clusters(vb, cx, cy, cz, rx, ry, rz, n, size, reg, sw, seed, up = 0.3) {
  const lo = cy - ry, hi = cy + ry, ao = p => 0.8 + 0.2 * Math.max(0, Math.min(1, (p[1] - lo) / (hi - lo)));
  for (let i = 0; i < n; i++) {
    const a = hash3(seed, i, 1) * 6.283, y = -0.15 + hash3(seed, i, 2) * (1.15 - up) + up * 0.5, r = Math.sqrt(Math.max(0, 1 - y * y)), d = [Math.cos(a) * r, y, Math.sin(a) * r];
    const at = [cx + d[0] * rx * 0.97, cy + d[1] * ry * 0.97, cz + d[2] * rz * 0.97], right = norm(cross([0, 1, 0], d)), upv = norm(cross(d, right)), s = size * (0.85 + hash3(seed, i, 3) * 0.3);
    vb.card([at[0] - upv[0] * s * 0.5, at[1] - upv[1] * s * 0.5, at[2] - upv[2] * s * 0.5], right, upv, s, s, reg, sw, [cx, cy, cz], ao, hash3(seed, i, 4) < 0.5);
  }
}
function prism(vb, x, z, y0, y1, r0, r1, n, reg, sw, rot = 0.4) {   // a trunk
  const ring = (y, r) => Array.from({length: n}, (_, i) => { const a = rot + i / n * 6.283; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; }), A = ring(y0, r0), B = ring(y1, r1);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; vb.poly([A[i], A[j], B[j], B[i]], reg, sw, [x, (y0 + y1) / 2, z], p => 0.7 + 0.3 * Math.min(1, p[1] / 1.2)); }
}
// pine tier: a cone of `n` sides with leaf boughs drooping off its rim
function tier(vb, x, z, y0, y1, r, n, reg, bough, sw, seed, boughs) {
  const ring = Array.from({length: n}, (_, i) => { const a = i / n * 6.283 + seed * 0.7; return [x + Math.cos(a) * r, y0, z + Math.sin(a) * r, a]; }), apex = [x, y1, z], ao = p => 0.72 + 0.28 * Math.min(1, (p[1] - y0) / (y1 - y0 + 0.001));
  for (let i = 0; i < n; i++) vb.poly([ring[i].slice(0, 3), ring[(i + 1) % n].slice(0, 3), apex], reg, sw, [x, y0 - 0.5, z], ao);
  if (boughs) for (let i = 0; i < n; i++) {
    const a = ring[i][3] + 3.1416 / n, d = [Math.cos(a), 0, Math.sin(a)], at = [x + d[0] * r * 0.55, y0 + 0.28, z + d[2] * r * 0.55], right = [-d[1] * 0 - d[2], 0, d[0]], up = norm([d[0] * 0.8, -0.75, d[2] * 0.8]);
    vb.card(at, right, up, r * 0.95, r * 0.8 + 0.2, bough, sw, [x, y0 - 0.2, z], () => 0.86, hash3(seed, i, 5) < 0.5);
  }
}
export const TREE_H = [[0, 0, 2.5, 3.1], [0, 0, 3, 3.75], [0, 0, 2.75, 3.6]];   // reference heights (units) by species and stage
// oak 0, pine 1, birch 2; stage 2 = young, 3 = mature; q = 0 low (no leaf clusters), 1, 2 high
export function tree(vb, kind, stage, x, z, seed, q) {
  const s = stage >= 3 ? 1 : 0.76, sw = stage >= 3 ? 0.45 : 0.3, T = REG.tile(kind);
  if (kind === 0) {
    prism(vb, x, z, 0, 1.15 * s, 0.17 * s, 0.12 * s, 4, REG.bark(0), sw);
    blob(vb, x, 1.95 * s, z, 0.95 * s, 0.95 * s, 0.95 * s, stage >= 3 && q > 0, T, sw, seed);
    blob(vb, x - 0.55 * s, 1.55 * s, z + 0.15 * s, 0.6 * s, 0.5 * s, 0.6 * s, false, T, sw, seed + 1); blob(vb, x + 0.5 * s, 1.6 * s, z - 0.2 * s, 0.55 * s, 0.5 * s, 0.55 * s, false, T, sw, seed + 2);
    if (stage >= 3) blob(vb, x + 0.05, 2.85 * s, z - 0.05, 0.55 * s, 0.5 * s, 0.55 * s, false, T, sw, seed + 3);
    if (q > 0) { clusters(vb, x, 1.95 * s, z, 0.95 * s, 0.95 * s, 0.95 * s, stage >= 3 ? 11 : 7, 0.75 * s, REG.card(0), sw, seed, 0.2); if (stage >= 3) clusters(vb, x, 2.85 * s, z, 0.55 * s, 0.5 * s, 0.55 * s, 4, 0.6, REG.card(0), sw, seed + 9, 0.5); }
  } else if (kind === 1) {
    prism(vb, x, z, 0, 0.95 * s, 0.14 * s, 0.1 * s, 4, REG.bark(1), sw, 0.2);
    const tiers = stage >= 3 ? [[0.7, 1.75, 1.0], [1.4, 2.45, 0.8], [2.1, 3.15, 0.6], [2.7, 3.75, 0.4]] : [[0.55, 1.45, 0.78], [1.1, 2.0, 0.58], [1.6, 2.55, 0.38]];
    tiers.forEach(([a, b, r], i) => tier(vb, x, z, a, b, r, 7, T, REG.card(1), sw, seed + i, q > 0));
  } else {
    prism(vb, x, z, 0, 1.4 * s, 0.1 * s, 0.08 * s, 4, REG.bark(2), sw, 0.5);
    blob(vb, x, 2.25 * s, z, 0.55 * s, 0.95 * s, 0.55 * s, false, T, sw, seed); blob(vb, x + 0.12 * s, 1.65 * s, z - 0.08, 0.5 * s, 0.5 * s, 0.5 * s, false, T, sw, seed + 1);
    if (stage >= 3) blob(vb, x - 0.1, 3.05 * s, z + 0.05, 0.38, 0.42, 0.38, false, T, sw, seed + 2);
    if (q > 0) clusters(vb, x, 2.25 * s, z, 0.55 * s, 0.95 * s, 0.55 * s, stage >= 3 ? 10 : 6, 0.62 * s, REG.card(2), sw, seed, 0.1);
  }
}
// a bush: a flat lumpy ball with leaf clusters; ripe = berries (or flowers for herbs)
export function bush(vb, herb, ripe, x, z, seed, q) {
  const T = REG.tile(herb ? (ripe ? 6 : 5) : ripe ? 4 : 3), sw = 0.4;
  blob(vb, x, 0.32, z, 0.55, 0.38, 0.5, true, T, sw, seed, 0.14, 0.9);
  if (q > 0) clusters(vb, x, 0.32, z, 0.55, 0.38, 0.5, 5, 0.5, REG.card(3), sw, seed, 0.2);
  if (ripe) for (let i = 0; i < 9; i++) {   // berries (or blooms) stuck on the surface, facing out
    const a = hash3(seed, i, 7) * 6.283, y = 0.1 + hash3(seed, i, 8) * 0.7, r = Math.sqrt(1 - y * y), d = [Math.cos(a) * r, y, Math.sin(a) * r], right = norm(cross([0, 1, 0], d)), up = norm(cross(d, right));
    vb.card([x + d[0] * 0.56, 0.32 + d[1] * 0.38 + 0.0, z + d[2] * 0.5], right, up, 0.3, 0.3, REG.berry(herb ? 1 : 0), sw, [x, 0.32, z], () => 1.1, false);
  }
}
// small ground growth: crossed cards standing in the world (volume when the camera turns). kind: 'fern', 'tall', 'flower'; sway: 1.4 flowers and ferns, 2 grass
export function crossed(vb, kind, x, z, seed, sw) {
  const reg = kind === 'fern' ? REG.card(seed % 2 ? 4 : 7) : kind === 'tall' ? REG.card(seed % 2 ? 5 : 6) : REG.flower(seed % 6), w = kind === 'fern' ? 0.95 : kind === 'tall' ? 0.7 : 0.8, h = kind === 'fern' ? 0.95 : kind === 'tall' ? 0.9 : 0.85;
  const a0 = (seed % 7) * 0.45, ao = t => 0.7 + 0.3 * t;
  for (let k = 0; k < 2; k++) {
    const a = a0 + k * 1.5708, r = [Math.cos(a), 0, Math.sin(a)];
    vb.card2([x, 0, z], r, [0, 1, 0], w, h, reg, sw, [0.3, 1, 0.2], ao, (seed >> 3) & 1, t => t * h, 1);
  }
}
// ivy: one hanging card. (x, z) the middle of its top edge, (tx, tz) along the wall, y0 the top; len in units from the variant
export function ivy(vb, x, z, tx, tz, nx, nz, y0, variant, w) {
  const reg = REG.ivy(variant), len = reg[3] / 8, ao = t => 0.55 + 0.45 * t;
  vb.card2([x, y0 - len, z], [tx, 0, tz], [0, 1, 0], w, len, reg, 1.15, [nx, 0.15, nz], ao, 0, t => (1 - t) * len, 1);
}
