// 3D building models: boxes, prisms and 8-sided cylinders with procedural pixel textures.
// Rule 1 (one pixel size): every texture pixel is exactly one sprite pixel (8 per world unit along every face). Sizes below are
// in those pixels (8 to a cell); every part is a whole number of pixels at least 1 px thick (only roof slopes, cylinder radii and
// turned parts may fall between). Unlit, like the sprites: light from the top left, so each face gets a fixed shade from its
// direction (top brightest, then west, south, east, north), shadows lean cool and tops lean warm.
//
// v1.10 texturing: ONE 8-bit atlas of palette indices (every material is a hand-painted tile, 4-5 tones, see "tiles") and a
// colour table (palette index x shade step) that makes every step darker (toward blue-purple) or lighter (toward warm yellow).
// The fragment shader works per texel, in the world's pixel grid:
//   - tile lookup: world-anchored tiles (planks, stone... continuous over neighbouring parts) or part-anchored decals (doors,
//     windows, roofs, screens: tile pixel 0,0 sits on the part face's corner), nearest filtering, no scaling;
//   - baked ambient occlusion: each model gets a small voxel volume (1 voxel = 1 art pixel, built from its own parts, ground
//     counts as solid, blurred 7x7x7). LIGHTING IS SMOOTH, not pixel art (owner, 2026-11-27: high-res shaders are not pixel art):
//     the shader reads the volume filtered at the true screen position and darkens/cools the texel colour by a continuous
//     amount (no dither, no per-texel steps), so contact shadows under eaves, at inner corners and at the foot of walls are
//     soft gradients. Face-direction light and its cool/warm lean are vertex-colour multipliers, also continuous;
//   - grime: stone, wood and plaster take moss or mud in the bottom 3 rows of a face that stands on the ground;
//   - the 1 px light (top, left) / dark (bottom, right) edge of every face, as colour steps.
// A model's origin is the building's corner cell (x, z); its front faces +z (toward the default camera).
const V3 = THREE.Vector3;
// The game's three.js build is tree-shaken (tools/build-three.mjs) and has no DataTexture: a Texture holding raw bytes is the same thing.
const L8 = 1024, LA8 = 1025, RGBA8 = 1023;   // THREE.LuminanceFormat, LuminanceAlphaFormat, RGBAFormat
function dataTex(data, w, h, format, smooth) {
  const t = new THREE.Texture(); t.image = {data, width: w, height: h}; t.isDataTexture = true; t.format = format;
  t.magFilter = t.minFilter = smooth ? 1006 : THREE.NearestFilter; t.generateMipmaps = false; t.flipY = false; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
const S8 = 1 / 8;

// ---------- palette and tiles ----------
// A tile is painted once into the atlas: paint(c) with c.px(x, y, '#rrggbb') (wraps), c.rect, c.fill, c.r() (seeded), c.ri(n).
// y runs down like a canvas. Colours come from the sprite sheets (farmprops16, goods8, wild8): wood #633d1e/#ac6a34/#e09a46,
// stone #484a68/#686c8e/#aab2d6, roof #7f170a/#b8301c/#e86e5a, greens #216628/#3b9037/#84c846.
const PALX = [[255, 0, 255]], PALM = new Map();
const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function pal(hex) {
  let i = PALM.get(hex); if (i !== undefined) return i;
  const [r, g, b] = hexRGB(hex);
  if (PALX.length < 256) { i = PALX.length; PALX.push([r, g, b]); }
  else { let bd = 1e9; i = 1; for (let k = 1; k < 256; k++) { const d = (PALX[k][0] - r) ** 2 + (PALX[k][1] - g) ** 2 + (PALX[k][2] - b) ** 2; if (d < bd) { bd = d; i = k; } } }
  PALM.set(hex, i); return i;
}
function pal2(a, b) { if (PALX.length > 254) return pal(a); const i = PALX.length; PALX.push(hexRGB(a), hexRGB(b)); return i; }   // two neighbours (the grime pair)
const at = (R, i) => R[Math.max(0, Math.min(4, i))];
const RAMP = {   // dark, shade, base, light, highlight: shadows lean purple, highlights lean warm
  wood: ['#42261c', '#7b4a28', '#a96a33', '#d28d47', '#f0c36e'], woodD: ['#2e1b1a', '#573420', '#7e4d2a', '#a46c3a', '#c9924f'],
  sage: ['#1d4535', '#2f6a3a', '#4f9150', '#78b868', '#a8dc88'], redw: ['#4e1424', '#82201f', '#b8402a', '#e0704e', '#ff9e78'],
  stone: ['#26283f', '#484a68', '#686c8e', '#8c94b8', '#b8c0de'], roofR: ['#52162a', '#9a2224', '#cf4630', '#ee7450', '#ffa878'],
  roofB: ['#1c2764', '#2f4c92', '#4872c4', '#6a9ae0', '#9cc4f4'], plaster: ['#a8846c', '#d4ac88', '#eed0a0', '#f9e4ba', '#fff6dc'],
  straw: ['#6e4420', '#a87c2c', '#d4a540', '#eccb66', '#faeaa4'], iron: ['#24243a', '#4c4c68', '#7a7a94', '#a4a6c0', '#d6d8ec'],
  bark: ['#2a1814', '#48281c', '#6c4220', '#8e5c30', '#b8844c'], leaf: ['#123f1c', '#216628', '#3b9037', '#62b848', '#9ad868'],
  leafM: ['#16403a', '#286854', '#3b8a5e', '#5cb27c', '#8cd8a4'], rock: ['#38385a', '#5e6288', '#8c90ac', '#b0b6d2', '#dce2f2'],
  terra: ['#6e2e2a', '#a55822', '#d0703a', '#ea9858', '#f8c88c'], marble: ['#7a82a6', '#a4aac8', '#d0d4e6', '#eceef8', '#ffffff'],
  copper: ['#5e3022', '#a55822', '#d0803a', '#f0b060', '#ffdc98'], gravel: ['#5e4a38', '#8c7452', '#b49a6e', '#d8c496', '#f2e6bc'],
  dirt: ['#2e1c16', '#4f3118', '#6a4220', '#8a5a2c', '#aa7a46'], burlap: ['#7e5a3a', '#b0844c', '#d2a870', '#e8c98e', '#f8e4b8'],
  water: ['#1f3a7a', '#2f5cb0', '#3a76d0', '#5aa0ec', '#b4e2ff'], trim: ['#8a6a58', '#c8a888', '#e8d0a8', '#f6e6c4', '#fffaea'],
  glassR: ['#3a6cb8', '#5c9ed4', '#8cc8f0', '#c0e8ff', '#f4fcff'], skep: ['#7e5418', '#a87a24', '#d4a43c', '#f2d46a', '#fff0a8'],
  teal: ['#0c3a48', '#14606a', '#1f8e8a', '#35c4b8', '#8cf0dc'], cred: ['#4a1020', '#8c1c24', '#c8302a', '#e85a48', '#ff9a80'],
  purple: ['#221048', '#42257a', '#6a3ca8', '#9468d0', '#c8a4f4'], gold: ['#6a4414', '#b4781c', '#e0a830', '#f8d050', '#fff0a0'],
  plum: ['#2a1038', '#512058', '#7e3a80', '#a85ea8', '#d890d0'], orange: ['#5e2a10', '#a84a14', '#e0782a', '#f8a050', '#ffd090'],
  cream: ['#a88a78', '#d8bc9c', '#f4e4c4', '#fff4dc', '#ffffff'],
};
const TILES = {}, VARS = {};
// o.emit = the tile's EMISSIVE map: a painter like `paint` (c.px / c.rect ...) that paints only the texels that give light, with the colour
// they glow, or `true` = the art itself glows. It is painted into a second small atlas laid out texel for texel like the main one (emit tiles
// come first, so it is only a few rows tall) and read through the same colour table. Parts built from an emit tile are collected by the Kit
// (Kit.emits) for the view's one emissive batch, which draws them over the night tint (see view.js "warm lights").
function def(name, w, h, paint, o = {}) {
  const nv = o.variants || 1; VARS[name] = nv;
  for (let v = 0; v < nv; v++) TILES[v ? name + '~' + v : name] = {name, w, h, paint, v, local: !!o.local, glow: !!o.glow, grime: o.grime || null, hi: !!o.hi, emit: o.emit || null};
}
const solid = (name, hex, o) => def(name, 1, 1, c => c.fill(hex), o);
const MOSS = ['#52823c', '#3a6030'], MUD = ['#5c4228', '#463220'], SOOT = ['#3c3a4c', '#2c2a3c'];

function boards(c, R, o = {}) {   // boards bh px thick: lit top row, seam below, staggered joints with nails, grain, knots; vert = turned a quarter
  const vert = !!o.vert, bh = o.bh || 4, L = vert ? c.h : c.w, N = (vert ? c.w : c.h) / bh;
  const P = (a, b, col) => vert ? c.px(b, a, col) : c.px(a, b, col);
  let jPrev = c.ri(L);
  for (let b = 0; b < N; b++) {
    const y0 = b * bh, jA = (jPrev + 13 + c.ri(Math.max(1, L - 26))) % L, jB = (jA + (L >> 2) + c.ri(L >> 1)) % L, lenA = (jB - jA + L) % L;
    const tn = () => { const r = c.r(); return r < 0.18 ? 1 : r < 0.62 ? 2 : r < 0.9 ? 3 : 4; };
    const tA = tn(); let tB = tn(); if (tB === tA) tB = tA === 2 ? 3 : 2;
    jPrev = jA;
    for (let x = 0; x < L; x++) {
      const u = (x - jA + L) % L, tb = u < lenA ? tA : tB;
      for (let k = 0; k < bh - 1; k++) P(x, y0 + k, k === 0 ? at(R, tb + 1) : k === bh - 2 && bh > 4 ? at(R, tb - 1) : at(R, tb));
      P(x, y0 + bh - 1, R[0]);
    }
    for (const jx of [jA, jB]) { for (let k = 0; k < bh - 1; k++) P(jx, y0 + k, R[0]); P(jx + 2, y0 + 1, R[4]); P(jx - 2, y0 + 1, at(R, 3)); }
    for (let g = 0; g < (o.grain || 3); g++) {   // grain strokes
      const gx = c.ri(L), gl = (o.hi ? 6 : 3) + c.ri(o.hi ? 14 : 6), gy = y0 + 1 + c.ri(bh - 2), u = (gx - jA + L) % L, tb = u < lenA ? tA : tB, col = c.r() < 0.6 ? at(R, tb - 1) : at(R, tb + 1);
      for (let k = 0; k < gl; k++) P(gx + k, gy, col);
    }
  }
  for (let n = 0; n < (o.knots === undefined ? 3 : o.knots); n++) {   // knots: a dark ring
    const b = c.ri(N), x = c.ri(L), y0 = b * bh;
    if (o.hi) { P(x + 1, y0 + 1, R[1]); P(x + 2, y0 + 1, R[1]); P(x + 3, y0 + 1, R[1]); P(x, y0 + 2, R[1]); P(x + 1, y0 + 2, R[0]); P(x + 2, y0 + 2, R[0]); P(x + 3, y0 + 2, R[0]); P(x + 4, y0 + 2, R[1]); P(x + 1, y0 + 3, R[1]); P(x + 2, y0 + 3, R[1]); P(x + 3, y0 + 3, R[1]); P(x + 5, y0 + 2, at(R, 3)); continue; }
    P(x, y0 + 1, R[1]); P(x + 1, y0 + 1, R[0]); P(x + 2, y0 + 1, R[1]); P(x, y0 + 2, R[0]); P(x + 1, y0 + 2, R[1]); P(x + 2, y0 + 2, R[0]);
  }
}
function blocks(c, R, o = {}) {   // stone: blocks of varied size, tone, chips and cracks; mortar dark, lit top-left edge, shaded bottom-right
  const rows = o.rows || [5, 6, 5, 6, 5, 5], W = c.w; c.fill(R[0]);
  let y = 0;
  rows.forEach((h, r) => {
    let x = -c.ri(8); const ws = [];
    while (x < W) { const w = o.min + c.ri(o.max - o.min + 1); ws.push([x, w]); x += w; }
    const over = x - W; if (over > 0) ws[ws.length - 1][1] -= over; if (ws[ws.length - 1][1] < 4) { ws.pop(); ws[ws.length - 1][1] += 0; }
    ws.forEach(([x0, w0], n) => {
      let w = w0; if (n === ws.length - 1) w = W - x0 + (ws[0][0] < 0 ? ws[0][0] : 0) + 0; w = Math.max(4, Math.min(w0, w));
      const rr = c.r(), tb = rr < 0.22 ? 1 : rr < 0.7 ? 2 : 3;
      for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
        let t = tb; if (j === 0 || i === 0) t = tb + 1; else if (j === h - 2 || i === w - 2) t = tb - 1;
        c.px(x0 + i, y + j, at(R, t));
      }
      c.px(x0 + w - 2, y, R[0]); c.px(x0, y + h - 2, R[0]);   // rounded corners
      if (c.r() < 0.5) { const sx = x0 + 1 + c.ri(Math.max(1, w - 4)), sy = y + 1 + c.ri(Math.max(1, h - 3)); c.px(sx, sy, at(R, tb + 1)); c.px(sx + 1, sy, at(R, tb + 1)); }
      if (c.r() < 0.4) { const sx = x0 + 1 + c.ri(Math.max(1, w - 4)), sy = y + 1 + c.ri(Math.max(1, h - 3)); c.px(sx, sy, at(R, tb - 1)); c.px(sx + 1, sy, at(R, tb - 1)); }
      if (c.r() < 0.12) { c.px(x0 + w - 3, y + h - 3, R[0]); c.px(x0 + w - 2, y + h - 3, R[1]); c.px(x0 + w - 3, y + h - 4, R[1]); }   // a chipped corner
    });
    y += h;
  });
  for (let n = 0; n < (o.cracks === undefined ? 2 : o.cracks); n++) { let x = c.ri(W), yy = c.ri(c.h - 6); for (let k = 0; k < 5; k++) { c.px(x, yy, R[1]); c.px(x, yy + 1, R[1]); x += k % 2 ? 1 : 0; yy += 1; } }
}
function cobbles(c, R) {   // rounded stones, jittered on an 8 px grid
  c.fill(R[0]);
  for (let gy = 0; gy < c.h / 8; gy++) for (let gx = 0; gx < c.w / 8; gx++) {
    const x0 = gx * 8 + c.ri(2), y0 = gy * 8 + c.ri(2), w = 6 + c.ri(2), h = 6 + c.ri(2), tb = c.r() < 0.3 ? 1 : c.r() < 0.5 ? 3 : 2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if ((i === 0 || i === w - 1) && (j === 0 || j === h - 1)) continue;
      let t = tb; if (j === 0 || i === 0) t = tb + 1; else if (j >= h - 2 || i >= w - 2) t = tb - 1;
      c.px(x0 + i, y0 + j, at(R, t));
    }
    c.px(x0 + 2, y0 + 2, at(R, tb + 1)); c.px(x0 + 3, y0 + 2, at(R, tb + 1));
  }
}
function cobblesHi(c, R) {   // 16 px per unit: rounded stones on a 16 px jittered grid, a 2 px lit top-left rim, a 2 px shaded foot, chips and pits
  c.fill(R[0]);
  for (let gy = 0; gy < c.h / 16; gy++) for (let gx = 0; gx < c.w / 16; gx++) {
    const x0 = gx * 16 + c.ri(3), y0 = gy * 16 + c.ri(3), w = 12 + c.ri(3), h = 12 + c.ri(3), tb = c.r() < 0.3 ? 1 : c.r() < 0.5 ? 3 : 2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const cx = (i === 0 || i === w - 1) && (j === 0 || j === h - 1), cx2 = (i <= 1 || i >= w - 2) && (j <= 1 || j >= h - 2) && !(i === 1 && j === 1) && i + j !== 2;
      if (cx || (cx2 && (i + j) % 3 === 0)) continue;
      let t = tb; if (j <= 1 || i <= 1) t = tb + 1; else if (j >= h - 3 || i >= w - 3) t = tb - 1;
      c.px(x0 + i, y0 + j, at(R, t));
    }
    for (let k = 0; k < 4; k++) { const sx = x0 + 3 + c.ri(w - 7), sy = y0 + 3 + c.ri(h - 7); c.px(sx, sy, at(R, tb + (k % 2 ? 1 : -1))); c.px(sx + 1, sy, at(R, tb + (k % 2 ? 1 : -1))); }
    c.px(x0 + 3, y0 + 3, at(R, tb + 1)); c.px(x0 + 4, y0 + 3, at(R, tb + 1)); c.px(x0 + 3, y0 + 4, at(R, tb + 1));
  }
}
function shingles(c, R, o = {}) {   // local: row 0 is at the eave (the bottom of the tile). Shingles 8 x 4, a lit top row, a shaded lower edge, a dark seam
  const rh = 4, rows = c.h / rh;
  for (let row = 0; row < rows; row++) {
    const y0 = c.h - (row + 1) * rh, off = row % 2 ? 4 : 0;
    for (let t = 0; t < c.w / 8; t++) {
      const x0 = t * 8 + off, rr = c.r(), tb = rr < 0.2 ? 3 : rr < 0.7 ? 2 : 1;
      for (let i = 0; i < 8; i++) {
        c.px(x0 + i, y0, at(R, tb + 1)); c.px(x0 + i, y0 + 1, at(R, tb)); c.px(x0 + i, y0 + 2, at(R, tb)); c.px(x0 + i, y0 + 3, i === 0 || i === 7 ? R[0] : R[1]);
      }
      for (let k = 0; k < 3; k++) c.px(x0 + 7, y0 + k, R[1]);
      if (c.r() < 0.5) { c.px(x0 + 2 + c.ri(3), y0 + 1, at(R, tb + 1)); c.px(x0 + 3 + c.ri(3), y0 + 2, at(R, tb - 1)); }
      if (o.moss && c.r() < 0.12) { c.px(x0 + 1, y0 + 2, RAMP.leaf[2]); c.px(x0 + 2, y0 + 2, RAMP.leaf[2]); c.px(x0 + 1, y0 + 1, RAMP.leaf[3]); }
    }
  }
}
function shinglesHi(c, R, o = {}) {   // 16 px per unit: row 0 is at the eave. Shingles 16 x 8 texels with a lit top, rounded shaded foot, grain, a dark seam
  const rh = 8, rows = c.h / rh;
  for (let row = 0; row < rows; row++) {
    const y0 = c.h - (row + 1) * rh, off = row % 2 ? 8 : 0;
    for (let t = 0; t < c.w / 16; t++) {
      const x0 = t * 16 + off, rr = c.r(), tb = rr < 0.2 ? 3 : rr < 0.7 ? 2 : 1;
      for (let i = 0; i < 16; i++) {
        const edge = i === 0 ? 1 : i === 15 ? -1 : 0;
        c.px(x0 + i, y0, at(R, tb + 1)); c.px(x0 + i, y0 + 1, at(R, tb + 1));
        for (let j = 2; j <= 5; j++) c.px(x0 + i, y0 + j, at(R, tb + (edge > 0 ? 1 : edge < 0 ? -1 : 0)));
        c.px(x0 + i, y0 + 6, at(R, tb - 1)); c.px(x0 + i, y0 + 7, i < 1 || i > 14 ? R[0] : R[1]);
      }
      for (let j = 0; j < 7; j++) c.px(x0 + 15, y0 + j, j < 6 ? R[1] : R[0]);
      c.px(x0 + 1, y0 + 6, R[1]); c.px(x0 + 14, y0 + 6, R[0]);   // rounded foot
      for (let g = 0; g < 2; g++) { const gx = x0 + 2 + c.ri(11), gl = 2 + c.ri(4), col = c.r() < 0.5 ? at(R, tb - 1) : at(R, tb + 1); for (let k = 0; k < gl; k++) c.px(gx, y0 + 2 + k, col); }
      if (c.r() < 0.5) { c.px(x0 + 4 + c.ri(8), y0 + 2, R[4]); c.px(x0 + 3 + c.ri(8), y0 + 5, R[0]); }
      if (o.moss && c.r() < 0.14) { const mx = x0 + 2 + c.ri(8); for (let k = 0; k < 4; k++) c.px(mx + k, y0 + 5, RAMP.leaf[2]); c.px(mx + 1, y0 + 4, RAMP.leaf[3]); c.px(mx + 2, y0 + 4, RAMP.leaf[2]); c.px(mx + 1, y0 + 3, RAMP.leaf[3]); }
    }
  }
}
function speckle(c, R, n) { for (let i = 0; i < n; i++) c.px(c.ri(c.w), c.ri(c.h), c.r() < 0.5 ? R[3] : R[1]); }
function foliage(c, R, o = {}) {   // clumps of leaves 4 x 3: lit top, dark underside
  c.fill(R[2]);
  const n = o.n || 14;
  for (let i = 0; i < n; i++) {
    const x = c.ri(c.w), y = c.ri(c.h);
    c.rect(x, y + 2, 4, 1, R[1]); c.rect(x + 1, y + 3, 2, 1, R[0]);
    c.rect(x, y + 1, 4, 1, R[2]); c.rect(x + 1, y, 2, 1, R[3]); c.px(x + 1, y, R[4]); c.px(x, y + 1, R[3]);
  }
  if (o.flowers) o.flowers.forEach((col, i) => { for (let k = 0; k < 2; k++) { const x = c.ri(c.w), y = c.ri(c.h); c.px(x, y, col); c.px(x + 1, y, col); c.px(x, y + 1, col); } });
}
function strawy(c, R) {
  c.fill(R[2]);
  for (let i = 0; i < c.w * c.h / 14; i++) { const x = c.ri(c.w), y = c.ri(c.h), l = 3 + c.ri(4), col = i % 3 === 0 ? R[3] : i % 3 === 1 ? R[1] : R[4]; for (let k = 0; k < l; k++) c.px(x + k, y + (k > 3 ? 1 : 0), col); }
}
function metal(c, R, o = {}) {
  c.fill(R[2]);
  for (let i = 0; i < 6; i++) { const x = c.ri(c.w), y = c.ri(c.h); c.rect(x, y, 3, 1, R[3]); c.px(x + 3, y + 1, R[3]); c.rect(x - 1, y + 2, 2, 1, R[1]); }
  for (let y = 0; y < c.h; y += 8) { for (let x = 0; x < c.w; x++) { c.px(x, y, R[1]); c.px(x, y + 1, R[3]); } if (o.rivets) for (let x = 2; x < c.w; x += 8) { c.px(x, y + 3, R[4]); c.px(x + 1, y + 3, R[0]); } }
}
function weave(c, R, o = {}) {   // woven cloth/wicker: 2 x 2 checks with a lit top-left and shaded bottom-right
  c.fill(R[2]);
  for (let y = 0; y < c.h; y += 2) for (let x = 0; x < c.w; x += 2) {
    const a = ((x >> 1) + (y >> 1)) % 2;
    c.px(x, y, a ? R[3] : R[2]); c.px(x + 1, y, a ? R[2] : R[3]); c.px(x, y + 1, a ? R[2] : R[1]); c.px(x + 1, y + 1, a ? R[1] : R[2]);
  }
}
function waterTex(c, R, o = {}) {
  c.fill(R[2]);
  for (let i = 0; i < 9; i++) { const x = c.ri(c.w), y = c.ri(c.h); c.rect(x, y, 4, 1, R[3]); c.rect(x + 1, y + 1, 2, 1, R[1]); }
  for (let i = 0; i < 4; i++) { const x = c.ri(c.w), y = c.ri(c.h); c.rect(x, y, 2, 1, R[4]); }
}

// ---- the tiles ----
def('planks', 128, 64, c => boards(c, RAMP.wood, {bh: 8, grain: 7, knots: 4, hi: true}), {variants: 2, grime: MUD, hi: true});
def('planksD', 128, 64, c => boards(c, RAMP.woodD, {bh: 8, grain: 5, knots: 3, hi: true}), {variants: 2, grime: MUD, hi: true});
def('planksV', 32, 32, c => boards(c, RAMP.wood, {vert: true}), {grime: MUD});
def('sage', 64, 32, c => boards(c, RAMP.sage, {knots: 2}), {grime: MOSS});
def('planksR', 64, 32, c => boards(c, RAMP.redw, {knots: 2}), {grime: MUD});
def('beam', 16, 16, c => { const R = RAMP.woodD; c.fill(R[2]); for (let i = 0; i < 7; i++) { const x = c.ri(16), y = c.ri(16); c.rect(x, y, 1, 3, R[1]); c.rect(x + 1, y + 1, 1, 2, R[3]); } c.px(3, 3, R[4]); c.px(10, 9, R[4]); c.px(4, 4, R[0]); c.px(11, 10, R[0]); }, {grime: MUD, variants: 2});
def('sageH', 128, 64, c => boards(c, RAMP.sage, {bh: 8, grain: 5, knots: 3, hi: true}), {variants: 2, grime: MOSS, hi: true});
def('planksRH', 128, 64, c => boards(c, RAMP.redw, {bh: 8, grain: 5, knots: 2, hi: true}), {variants: 2, grime: MUD, hi: true});
def('planksVH', 64, 64, c => boards(c, RAMP.wood, {vert: true, bh: 8, grain: 4, knots: 2, hi: true}), {grime: MUD, hi: true});
def('cobbleH', 64, 64, c => cobblesHi(c, RAMP.stone), {variants: 2, grime: MOSS, hi: true});
def('beamH', 32, 32, c => {   // 16 px per unit: long grain strokes, a lit and a shaded edge, two knots
  const R = RAMP.woodD; c.fill(R[2]);
  for (let i = 0; i < 16; i++) { const x = c.ri(32), y = c.ri(32), l = 3 + c.ri(5); c.rect(x, y, 1, l, R[1]); c.rect(x + 1, y + 1, 1, Math.max(1, l - 2), R[3]); }
  for (let y = 0; y < 32; y++) { c.px(0, y, R[3]); c.px(1, y, R[3]); c.px(30, y, R[1]); c.px(31, y, R[0]); }
  for (const [x, y] of [[8, 6], [21, 20]]) { c.rect(x, y, 3, 2, R[1]); c.rect(x + 1, y + 1, 2, 2, R[0]); c.px(x, y + 1, R[0]); c.px(x + 3, y + 2, R[1]); c.px(x - 1, y - 1, R[4]); }
}, {grime: MUD, variants: 2, hi: true});
def('trimH', 16, 8, c => {   // 16 px per unit: a lit bead on top, a shaded foot, grain flecks
  const R = RAMP.trim; c.fill(R[3]);
  for (let x = 0; x < 16; x++) { c.px(x, 0, R[4]); c.px(x, 1, R[4]); c.px(x, 6, R[1]); c.px(x, 7, R[0]); c.px(x, 2, at(R, 3 + (x % 5 === 0 ? 1 : 0))); }
  for (const [x, y] of [[3, 3], [4, 3], [11, 4], [12, 4], [7, 5]]) c.px(x, y, R[2]);
  c.px(9, 3, R[4]); c.px(1, 5, R[1]);
}, {hi: true});
def('pondWH', 64, 64, c => {   // 16 px per unit water: long lit ripples with shaded undersides, a few bright sparkles
  const R = ['#16306a', '#244a96', '#2f62b8', '#4a8ae0', '#a4d4ff']; c.fill(R[2]);
  for (let i = 0; i < 24; i++) { const x = c.ri(64), y = c.ri(64), l = 6 + c.ri(6); c.rect(x, y, l, 1, R[3]); c.rect(x + 1, y + 1, l - 3, 1, R[1]); }
  for (let i = 0; i < 9; i++) { const x = c.ri(64), y = c.ri(64); c.rect(x, y, 3, 1, R[4]); c.px(x + 1, y + 1, R[3]); }
}, {hi: true});
def('stone', 128, 64, c => { blocks(c, RAMP.stone, {rows: [10, 12, 10, 12, 10, 10], min: 14, max: 26, cracks: 3}); speckle(c, RAMP.stone, 90); }, {variants: 2, grime: MOSS, hi: true});
def('cobble', 32, 32, c => cobbles(c, RAMP.stone), {variants: 2, grime: MOSS});
def('plaster', 64, 64, c => {   // 16 px per unit: trowel swirls, speckle, hairline cracks
  const R = RAMP.plaster; c.fill(R[2]);
  for (let i = 0; i < 34; i++) { const x = c.ri(64), y = c.ri(64), w = 5 + c.ri(8); c.rect(x, y, w, 2, R[3]); c.rect(x + 1, y + 2, w - 2, 1, R[1]); c.px(x, y + 1, R[4]); }
  for (let i = 0; i < 12; i++) { const x = c.ri(64), y = c.ri(64), w = 3 + c.ri(4); c.rect(x, y, w, 2, R[1]); c.px(x + w, y + 1, R[1]); }
  speckle(c, R, 110);
  for (let i = 0; i < 10; i++) { c.px(c.ri(64), c.ri(64), R[4]); }
  for (let n = 0; n < 3; n++) { let x = c.ri(64), y = c.ri(50); for (let k = 0; k < 11; k++) { c.px(x, y, R[0]); if (k % 3 === 1) x += c.ri(2) ? 1 : -1; y++; } }
}, {variants: 2, grime: MUD, hi: true});
def('roofR', 32, 96, c => shinglesHi(c, RAMP.roofR, {moss: true}), {local: true, variants: 2, hi: true});
def('roofB', 32, 96, c => shinglesHi(c, RAMP.roofB, {moss: true}), {local: true, variants: 2, hi: true});
def('roofP', 32, 96, c => shinglesHi(c, RAMP.plum, {moss: true}), {local: true, variants: 2, hi: true});
def('roofO', 32, 96, c => shinglesHi(c, RAMP.orange, {}), {local: true, variants: 2, hi: true});
for (const [n, Rm] of [['ridgeP', RAMP.plum], ['ridgeO', RAMP.orange]]) def(n, 16, 2, c => { const R = Rm; for (let x = 0; x < 16; x++) { const k = x % 4; c.px(x, 0, k === 0 ? R[4] : k === 3 ? R[1] : R[3]); c.px(x, 1, k === 3 ? R[0] : k === 0 ? R[3] : R[2]); } }, {local: true});
def('ridge', 16, 2, c => { const R = RAMP.roofR; for (let x = 0; x < 16; x++) { const k = x % 4; c.px(x, 0, k === 0 ? R[4] : k === 3 ? R[1] : R[3]); c.px(x, 1, k === 3 ? R[0] : k === 0 ? R[3] : R[2]); } }, {local: true});
def('ridgeB', 16, 2, c => { const R = RAMP.roofB; for (let x = 0; x < 16; x++) { const k = x % 4; c.px(x, 0, k === 0 ? R[4] : k === 3 ? R[1] : R[3]); c.px(x, 1, k === 3 ? R[0] : k === 0 ? R[3] : R[2]); } }, {local: true});
def('straw', 32, 32, c => strawy(c, RAMP.straw));
def('lining', 16, 16, c => { const R = ['#5e4128', '#8a6a44', '#a88858', '#c8a878', '#f4ecd8']; c.fill(R[1]); for (let i = 0; i < 40; i++) { const x = c.ri(16), y = c.ri(16); c.px(x, y, i % 4 ? R[2] : i % 8 === 0 ? R[4] : R[3]); c.px(x + 1, y, R[0]); } });
def('strawD', 32, 32, c => { const R = RAMP.straw; c.fill(R[1]); for (let i = 0; i < 70; i++) { const x = c.ri(32), y = c.ri(32), l = 3 + c.ri(3), col = i % 2 ? R[2] : R[0]; for (let k = 0; k < l; k++) c.px(x + k, y, col); } });
def('ironL', 32, 32, c => metal(c, RAMP.iron.map((h, i, a) => a[Math.min(4, i + 1)])));
def('iron', 32, 32, c => metal(c, RAMP.iron, {rivets: true}));
def('bark', 32, 32, c => {
  const R = RAMP.bark; c.fill(R[2]);
  for (let s = 0; s < 8; s++) {
    const x = s * 4 + (s % 2); let y = c.ri(32);
    for (let n = 0; n < 2; n++) { const l = 5 + c.ri(5); for (let k = 0; k < l; k++) { c.px(x + (k % 7 === 3 ? 1 : 0), y + k, R[0]); c.px(x + 1 + (k % 7 === 3 ? 1 : 0), y + k, R[1]); c.px(x - 1, y + k, R[3]); } y += l + 3 + c.ri(6); }
  }
  for (let i = 0; i < 5; i++) { const x = c.ri(32), y = c.ri(32); c.px(x, y, R[4]); c.px(x, y + 1, R[4]); }
}, {grime: MOSS});
def('produce', 32, 32, c => {   // the top of a full crate: a heap of crops 5 x 4 px each with a lit top-left and a dark bottom row
  c.fill('#4a2c1c');
  const cols = [['#e8454a', '#b02a2a', '#ff8a82'], ['#f5a83c', '#c27a22', '#ffd47a'], ['#84c846', '#3b9037', '#c4ec84'], ['#a85cd0', '#743d94', '#d4a0f0'], ['#f7d65a', '#c9a634', '#fff09c']];
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
    const k = cols[(gx * 3 + gy * 2) % cols.length], ox = gx * 8 + (gy % 2) * 3, oy = gy * 8 + 1;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) { if ((i === 0 || i === 4) && (j === 0 || j === 3)) continue; c.px(ox + i, oy + j, j === 3 ? k[1] : k[0]); }
    c.px(ox + 1, oy, k[2]); c.px(ox + 1, oy + 1, k[2]); c.px(ox + 3, oy - 1, '#3b9037');
  }
});
def('burlap', 16, 16, c => { weave(c, RAMP.burlap); for (let x = 1; x < 16; x += 3) c.px(x, 9, RAMP.burlap[0]); });
def('rug', 16, 16, c => {   // blue wool with a cream diamond lattice
  const R = [ '#233e78', '#3f78b0', '#5c9ed4', '#8cc4ec', '#eaf6ff']; c.fill(R[2]);
  for (let y = 0; y < 16; y += 2) for (let x = 0; x < 16; x += 2) { c.px(x, y, R[3]); c.px(x + 1, y + 1, R[1]); }
  for (let i = 0; i < 4; i++) { const cx = (i % 2) * 8 + 4, cy = (i >> 1) * 8 + 4; for (const [dx, dy] of [[0, -2], [-2, 0], [2, 0], [0, 2], [0, 0]]) c.px(cx + dx, cy + dy, dx || dy ? R[4] : '#f2c14e'); for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.px(cx + dx, cy + dy, R[0]); }
});
def('cushion', 16, 16, c => {
  const R = ['#8a3a56', '#b8505c', '#e0707a', '#f4a0a8', '#ffd0d4']; c.fill(R[2]);
  for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x += 4) { c.px(x, y, R[4]); c.px(x + 1, y, R[3]); c.px(x, y + 1, R[3]); c.px(x + 2, y + 2, R[1]); c.px(x + 3, y + 3, R[0]); c.px(x + 3, y + 2, R[1]); c.px(x + 2, y + 3, R[1]); }
});
def('pondW', 32, 32, c => waterTex(c, ['#16306a', '#244a96', '#2f62b8', '#4a8ae0', '#a4d4ff']));
def('water', 32, 32, c => waterTex(c, RAMP.water));
def('stew', 32, 32, c => {
  const R = ['#7a3a1c', '#a55822', '#c4701f', '#e09a46', '#ffd080']; c.fill(R[2]);
  for (let i = 0; i < 6; i++) { const x = c.ri(32), y = c.ri(32); c.rect(x, y, 3, 1, R[3]); c.rect(x + 1, y + 1, 2, 1, R[1]); }
  for (const [x, y, col] of [[4, 4, '#84c846'], [22, 18, '#84c846'], [14, 12, '#e8454a'], [26, 6, '#e8454a'], [6, 24, '#f7d65a'], [18, 28, '#e8454a']]) { c.rect(x, y, 2, 2, col); c.px(x + 1, y + 1, R[1]); }
});
def('glass', 3, 4, c => {   // a small window: two panes with a white bar, a glint, a darker sill row
  const g = '#8cc8f0', l = '#c8ecff', f = '#f4fbff', d = '#5f9ad0';
  [[l, f, g], [g, f, g], [g, f, g], [d, f, d]].forEach((row, y) => row.forEach((col, x) => c.px(x, y, col))); c.px(0, 1, '#e4f6ff'); c.px(2, 2, '#b4e0fa');
}, {local: true, emit: c => {   // lit at dusk and night: warm panes, a bright glint row, a darker bar and sill row
  const w = '#ffc761', gl = '#ffeda3', bar = '#d68033', sill = '#e6943d';
  [[w, bar, w], [gl, bar, gl], [w, bar, w], [sill, sill, sill]].forEach((row, y) => row.forEach((col, x) => c.px(x, y, col)));
}});
def('pane', 6, 6, c => {   // greenhouse glass: a white frame on the left and top, a diagonal glint, a darker lower edge
  c.fill('#9ed4f0');
  for (let i = 0; i < 6; i++) { c.px(0, i, '#eef6fc'); c.px(i, 0, '#eef6fc'); c.px(i, 5, '#74b4de'); c.px(5, i, '#82bee6'); }
  c.px(2, 3, '#d4f0ff'); c.px(3, 2, '#d4f0ff'); c.px(2, 4, '#c0e6fa'); c.px(4, 2, '#c0e6fa');
}, {local: true});
solid('frameW', '#e6ecf2');
solid('berryR', '#e03c5a');
solid('dewB', '#58b4ff');
solid('sproutG', '#7ed957');
def('flowers', 32, 32, c => foliage(c, RAMP.leaf, {n: 12, flowers: ['#e8454a', '#ffd438', '#f4f0f0', '#fb75ac']}));
def('fbox', 3, 1, c => { c.px(0, 0, '#e8454a'); c.px(1, 0, '#ffd438'); c.px(2, 0, '#fb75ac'); }, {local: true});
def('dirt', 32, 32, c => {
  const R = RAMP.dirt; c.fill(R[2]);
  for (let i = 0; i < 8; i++) { const x = c.ri(32), y = c.ri(32); c.rect(x, y, 3, 2, R[1]); c.rect(x + 1, y + 2, 2, 1, R[0]); }
  for (let i = 0; i < 8; i++) { const x = c.ri(32), y = c.ri(32); c.rect(x, y, 2, 1, R[3]); c.px(x + 2, y, R[4]); }
});
def('leaves', 32, 32, c => foliage(c, RAMP.leaf), {variants: 2});
def('leavesM', 32, 32, c => foliage(c, RAMP.leafM));
def('copperM', 16, 16, c => metal(c, RAMP.copper));
def('goldM', 16, 16, c => metal(c, RAMP.gold));   // landmarks: gilded stone
def('brew', 32, 32, c => { const R = ['#2a7a2c', '#3b9037', '#5fbf4a', '#8ee070', '#d4ff9c']; waterTex(c, R); for (const [x, y] of [[4, 4], [20, 12], [10, 22]]) c.rect(x, y, 2, 2, R[4]); });
def('canvasR', 8, 8, c => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const red = x < 4; const e = x % 4; c.px(x, y, red ? (e === 0 ? '#e85a48' : e === 3 ? '#9a1c24' : '#cf3a2c') : (e === 0 ? '#fff6e0' : e === 3 ? '#d8c0a0' : '#f6e4c4')); } });
def('wicker', 16, 16, c => weave(c, ['#6e421c', '#9a6428', '#c98f3e', '#e2b060', '#f6d088']));
def('paper', 8, 8, c => { c.fill('#f4ecd8'); for (let y = 1; y < 8; y += 2) for (let x = 1; x < 6; x++) if ((x + y) % 5) c.px(x, y, '#b8a888'); c.px(0, 0, '#fff8e8'); });
def('gravel', 32, 32, c => {
  const R = RAMP.gravel; c.fill(R[2]);
  for (let i = 0; i < 12; i++) { const x = c.ri(32), y = c.ri(32); c.rect(x, y, 3, 2, R[i % 2 ? 1 : 3]); c.px(x, y + 1, R[0]); c.px(x + 2, y + 1, R[0]); c.px(x + 1, y, R[4]); }
});
def('rock', 32, 32, c => {
  const R = RAMP.rock; c.fill(R[2]);
  for (let i = 0; i < 6; i++) { const x = c.ri(32), y = c.ri(32); c.rect(x, y, 4, 2, R[3]); c.rect(x + 1, y - 1, 2, 1, R[4]); c.rect(x + 2, y + 2, 4, 1, R[1]); c.rect(x + 3, y + 3, 2, 1, R[0]); }
  for (let n = 0; n < 2; n++) { let x = c.ri(32), y = c.ri(28); for (let k = 0; k < 4; k++) { c.px(x, y, R[0]); x += k % 2; y++; } }
}, {grime: MOSS, variants: 2});
def('terra', 16, 16, c => { const R = RAMP.terra; c.fill(R[2]); for (let i = 0; i < 4; i++) { const x = c.ri(16), y = c.ri(16); c.rect(x, y, 2, 5, i % 2 ? R[3] : R[1]); } });
def('terraL', 16, 16, c => { const R = RAMP.terra; c.fill(R[3]); for (let i = 0; i < 3; i++) { const x = c.ri(16), y = c.ri(16); c.rect(x, y, 4, 1, R[4]); c.rect(x + 2, y + 5, 3, 1, R[2]); } });
def('marble', 32, 32, c => {
  const R = RAMP.marble; c.fill(R[2]);
  for (let i = 0; i < 5; i++) { const x = c.ri(32), y = c.ri(32); c.rect(x, y, 3, 1, R[3]); c.rect(x + 1, y + 1, 2, 1, R[4]); c.rect(x - 2, y + 3, 3, 1, R[1]); }
  for (let n = 0; n < 2; n++) { let x = c.ri(32), y = c.ri(26); for (let k = 0; k < 6; k++) { c.px(x, y, R[1]); x += k % 3 ? 0 : 1; y++; } }
}, {grime: MOSS});
def('marbleL', 16, 16, c => { const R = RAMP.marble.map((h, i, a) => a[Math.min(4, i + 1)]); c.fill(R[2]); for (let i = 0; i < 4; i++) { const x = c.ri(16), y = c.ri(16); c.rect(x, y, 3, 1, R[3]); c.rect(x - 1, y + 2, 2, 1, R[1]); } });
def('skep', 16, 16, c => { const R = RAMP.skep; c.fill(R[2]); for (let y = 3; y < 16; y += 4) for (let x = 0; x < 16; x++) { c.px(x, y, R[1]); c.px(x, y - 1, R[3]); } for (let r = 0; r < 4; r++) for (let i = 0; i < 3; i++) c.px(r * 5 + i, r * 4, R[4]); });
def('trim', 8, 4, c => { const R = RAMP.trim; c.fill(R[3]); for (let x = 0; x < 8; x++) { c.px(x, 0, R[4]); c.px(x, 3, R[1]); } c.px(2, 1, R[2]); c.px(6, 2, R[2]); });
def('door', 4, 6, c => {   // vertical boards, two dark iron straps, a brass knob
  const R = RAMP.wood;
  for (let y = 0; y < 6; y++) { c.px(0, y, R[3]); c.px(1, y, R[2]); c.px(2, y, R[1]); c.px(3, y, R[3]); }
  for (const y of [1, 4]) for (let x = 0; x < 4; x++) c.px(x, y, x === 0 ? RAMP.iron[3] : RAMP.iron[1]);
  c.px(3, 3, '#f8d050'); c.px(2, 3, R[1]);
}, {local: true});
def('shutter', 2, 4, c => { const R = RAMP.sage; for (let y = 0; y < 4; y++) { c.px(0, y, R[3]); c.px(1, y, R[1]); } c.px(0, 1, R[1]); c.px(1, 1, R[0]); }, {local: true});
// plain colours
for (const [n, h] of Object.entries({oreCopper: '#e08a44', oreIron: '#d9d4c8', oreGem: '#5fd0e8', oreFossil: '#efe4cf', pinR: '#d8443a', pinB: '#4a78c8', red: '#c2412f',
  gold: '#f2c14e', pink: '#f08ab0', honey: '#f2a93a', dark: '#241e22', white: '#f4f0e8', egg: '#efe4cf', ember: '#a83a22'})) solid(n, h);
solid('lampOff', '#e8d078', {glow: true});
def('lamp', 4, 4, c => { c.fill('#f0a828'); c.rect(1, 1, 2, 2, '#ffe46a'); c.px(1, 1, '#fffbe0'); }, {local: true, glow: true, emit: true});   // the lamp's bulb: a warm rim, a bright middle, a white-hot core
def('lantern', 3, 4, c => { for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) c.px(x, y, y === 0 || y === 3 ? '#b09040' : x === 1 ? '#f4e4a0' : '#e8d078'); }, {local: true, glow: true,
  emit: c => { for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) c.px(x, y, y === 0 || y === 3 ? '#995c29' : x === 1 ? '#fff2b3' : '#ffcc66'); }});   // the cliff lantern's glass: dark cap and foot rows, a bright core column
 solid('flame', '#ff9a3c', {glow: true}); solid('flameY', '#ffe066', {glow: true});
def('rope', 2, 2, c => { c.px(0, 0, '#c9a46a'); c.px(1, 0, '#a8844c'); c.px(0, 1, '#a8844c'); c.px(1, 1, '#e4c88a'); });
// v1.10: arcade cabinets, decor
solid('skin', '#f0b88c'); solid('cream', '#f4e4c4'); solid('lime', '#84c846'); solid('spray', '#cfeaff');
const cabTile = (name, R) => def(name, 8, 8, c => { c.fill(R[2]); for (let i = 0; i < 5; i++) { const x = c.ri(8), y = c.ri(8); c.rect(x, y, 2, 1, R[3]); c.rect(x + 1, y + 2, 2, 1, R[1]); } });
cabTile('cabT', RAMP.teal); cabTile('cabR', RAMP.cred); cabTile('cabP', RAMP.purple);
const grid = (c, rows, key) => rows.forEach((row, y) => [...row].forEach((ch, x) => c.px(x, y, key[ch])));
def('coinD', 4, 3, c => grid(c, ['dddd', 'dggd', 'dsmd'], {d: '#241e22', g: '#f8d050', s: '#3a3448', m: '#6a6a88'}), {local: true});
def('scrT', 4, 5, c => grid(c, ['bbcb', 'bggb', 'bggb', 'tcdt', 'dtcd'], {b: '#0e3844', c: '#8cf0dc', g: '#f8d050', t: '#35c4b8', d: '#1f8e8a'}), {local: true, glow: true, emit: true});
def('scrR', 4, 5, c => grid(c, ['gege', 'cccd', 'rgld', 'cccd', 'gggd'], {g: '#f8d050', e: '#e85a48', c: '#f4e4c4', d: '#2a1218', r: '#e85a48', l: '#84c846'}), {local: true, glow: true, emit: true});
def('scrP', 4, 5, c => grid(c, ['pggp', 'gggg', 'wwww', 'oooo', 'poop'], {p: '#42257a', g: '#84c846', w: '#f4f0e8', o: '#f8d050'}), {local: true, glow: true, emit: true});
def('mqT', 6, 2, c => grid(c, ['gtgtgt', 'tyyyyt'], {g: '#f8d050', t: '#35c4b8', y: '#fff0a0'}), {local: true, glow: true, emit: true});
def('mqR', 6, 2, c => grid(c, ['cecece', 'eccccc'], {c: '#fff4dc', e: '#e85a48'}), {local: true, glow: true, emit: true});
def('mqP', 6, 2, c => grid(c, ['lplplp', 'pllllp'], {l: '#84c846', p: '#9468d0'}), {local: true, glow: true, emit: true});
def('dial', 7, 7, c => {
  const R = RAMP.marble; c.fill(R[3]);
  for (const [x, y] of [[3, 0], [3, 6], [0, 3], [6, 3]]) c.px(x, y, R[0]);
  for (const [x, y] of [[1, 1], [5, 1], [1, 5], [5, 5], [2, 0], [4, 0], [2, 6], [4, 6], [0, 2], [0, 4], [6, 2], [6, 4]]) c.px(x, y, R[1]);
  c.px(3, 3, '#e0a830'); c.px(2, 3, R[2]); c.px(4, 3, R[4]);
}, {local: true});
def('sail', 8, 8, c => { c.fill('#f4e4c4'); for (let i = 0; i < 8; i++) { c.px(i, 0, '#a96a33'); c.px(0, i, '#a96a33'); c.px(i, 4, '#d8bc9c'); c.px(4, i, '#d8bc9c'); } c.px(2, 2, '#fff4dc'); c.px(6, 6, '#fff4dc'); });
def('clockF', 6, 6, c => grid(c, ['dddddd', 'dwwgwd', 'dwwdwd', 'dwddwd', 'dwwwwd', 'dddddd'], {d: '#241e22', w: '#f4ecd8', g: '#e0a830'}), {local: true});   // clock tower face: a dark rim, a gold 12, two hands

// ---------- the atlas and the colour table ----------
let ATLAS = null;
function atlas() {
  if (ATLAS) return ATLAS;
  const list = Object.values(TILES).sort((a, b) => (b.emit ? 1 : 0) - (a.emit ? 1 : 0) || b.h - a.h || b.w - a.w), AW = 256;   // emit tiles first: the emissive atlas only needs the rows they sit in
  let x = 0, y = 0, rowH = 0;
  for (const t of list) { if (x + t.w > AW) { x = 0; y += rowH; rowH = 0; } t.x = x; t.y = y; x += t.w; rowH = Math.max(rowH, t.h); }
  const AH = y + rowH, data = new Uint8Array(AW * AH), gr = new Map();
  const mkC = (t, arr) => {   // the painter's canvas for one tile, writing into `arr` (the atlas or the emissive atlas), seeded by the tile
    let s = t.v * 977 + 13; for (const ch of t.name) s = (s * 31 + ch.charCodeAt(0)) % 2147483000;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647, w = t.w, h = t.h;
    const put = (px, py, col) => { px = ((Math.floor(px) % w) + w) % w; py = ((Math.floor(py) % h) + h) % h; arr[(t.y + py) * AW + t.x + px] = pal(col); };
    const c = {w, h, r, ri: n => Math.floor(r() * n), px: put, rect: (rx, ry, rw, rh, col) => { for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) put(rx + i, ry + j, col); }, fill: col => c.rect(0, 0, w, h, col)};
    return c;
  };
  for (const t of list) {
    t.paint(mkC(t, data));
    if (t.grime) { const key = t.grime.join(); if (!gr.has(key)) gr.set(key, pal2(t.grime[0], t.grime[1])); t.gr = gr.get(key); } else t.gr = 0;
  }
  // the emissive atlas: the same layout and the same palette indices (0 = gives no light), only the rows the emit tiles sit in
  let EH = 1; for (const t of list) if (t.emit) EH = Math.max(EH, t.y + t.h);
  const edata = new Uint8Array(AW * EH);
  for (const t of list) if (t.emit) (t.emit === true ? t.paint : t.emit)(mkC(t, edata));
  const mk = dataTex;
  // the colour table: palette index x step (-4 .. +3). Darker steps lean toward blue-purple, lighter steps toward warm yellow.
  const lut = new Uint8Array(256 * 8 * 4);
  for (let k = 0; k < 8; k++) for (let i = 0; i < 256; i++) {
    const [r, g, b] = PALX[i] || [255, 0, 255], st = k - 4, o = (k * 256 + i) * 4;
    let out;
    if (st < 0) { const t = -st, m = 0.12 * t, f = Math.pow(0.9, t), sc = [58, 40, 112]; out = [(r * (1 - m) + sc[0] * m) * f, (g * (1 - m) + sc[1] * m) * f, (b * (1 - m) + sc[2] * m) * f]; }
    else if (st > 0) { const m = 0.14 * st, f = Math.pow(1.04, st), wm = [255, 226, 140]; out = [(r * (1 - m) + wm[0] * m) * f, (g * (1 - m) + wm[1] * m) * f, (b * (1 - m) + wm[2] * m) * f]; }
    else out = [r, g, b];
    lut[o] = Math.min(255, Math.round(out[0])); lut[o + 1] = Math.min(255, Math.round(out[1])); lut[o + 2] = Math.min(255, Math.round(out[2])); lut[o + 3] = 255;
  }
  ATLAS = {w: AW, h: AH, tex: mk(data, AW, AH, L8), lut: mk(lut, 256, 8, RGBA8), etex: mk(edata, AW, EH, L8), eh: EH, bytes: AW * AH + 256 * 8 * 4 + AW * EH};
  return ATLAS;
}
export function emitAtlas() { const a = atlas(); return {tex: a.etex, lut: a.lut, size: [a.w, a.eh]}; }   // for the view's emissive batch
// The faces of a part that give light, cut out of its prepared geometry: `ed` = null (every face that does not look down), 'h' (side faces only)
// or [nx, nz] (the one side that looks that way). Returns flat arrays for the view: position and normal (model units), face texel place and size
// (fpx) and the tile rectangle (ftile).
function emitOf(g, ed) {
  const p = g.attributes.position.array, nr = g.attributes.normal.array, fp = g.attributes.fpx.array, ft = g.attributes.ftile.array, keep = [];
  for (let i = 0; i < p.length / 3; i += 3) {
    const nx = nr[i * 3], ny = nr[i * 3 + 1], nz = nr[i * 3 + 2];
    if (ed === 'h' ? Math.abs(ny) < 0.5 : ed ? Math.abs(ny) < 0.5 && nx * ed[0] + nz * ed[1] > 0.9 : ny > -0.5) keep.push(i);
  }
  const o = {pos: new Float32Array(keep.length * 9), nor: new Float32Array(keep.length * 9), fpx: new Float32Array(keep.length * 12), ftile: new Float32Array(keep.length * 12)};
  keep.forEach((i, k) => { o.pos.set(p.subarray(i * 3, i * 3 + 9), k * 9); o.nor.set(nr.subarray(i * 3, i * 3 + 9), k * 9); o.fpx.set(fp.subarray(i * 4, i * 4 + 12), k * 12); o.ftile.set(ft.subarray(i * 4, i * 4 + 12), k * 12); });
  return o;
}
function tileOf(name, seed) {
  const nv = VARS[name]; if (nv === undefined) throw new Error('models: no tile ' + name);
  const v = nv > 1 ? (seed * 7 + name.length) % nv : 0, t = TILES[v ? name + '~' + v : name]; atlas(); return t;
}

// ---------- baked ambient occlusion: a voxel volume per model ----------
// parts: Float32Arrays of triangles (9 floats each) in art pixels. A voxel is inside when a ray up through its middle has crossed an
// odd number of faces. The ground (y < 0) is solid. Each voxel stores how full its 7 x 7 x 7 neighbourhood is (R) and how
// close to the ground it stands with nothing under it (A, for moss and mud).
function makeVolume(parts) {
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const q of parts) for (let i = 0; i < q.length; i += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], q[i + a]); mx[a] = Math.max(mx[a], q[i + a]); }
  if (!parts.length) return null;
  const org = mn.map(v => Math.floor(v) - 4), dim = mx.map((v, a) => Math.ceil(v) + 4 - org[a]), [DX, DY, DZ] = dim, N = DX * DY * DZ;
  const id = (x, y, z) => x + DX * (y + DY * z), occ = new Uint8Array(N);
  for (const q of parts) {
    const nt = q.length / 9, tri = [];
    for (let t = 0; t < nt; t++) {
      const o = t * 9, x0 = q[o], y0 = q[o + 1], z0 = q[o + 2], x1 = q[o + 3], y1 = q[o + 4], z1 = q[o + 5], x2 = q[o + 6], y2 = q[o + 7], z2 = q[o + 8];
      const den = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2); if (Math.abs(den) < 1e-9) continue;
      tri.push([x0, y0, z0, x1, y1, z1, x2, y2, z2, den]);
    }
    let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9;
    for (let i = 0; i < q.length; i += 3) { a0 = Math.min(a0, q[i]); a1 = Math.max(a1, q[i]); c0 = Math.min(c0, q[i + 2]); c1 = Math.max(c1, q[i + 2]); }
    const ys = [];
    for (let z = Math.floor(c0); z < Math.ceil(c1); z++) for (let x = Math.floor(a0); x < Math.ceil(a1); x++) {
      const px = x + 0.5013, pz = z + 0.4987; ys.length = 0;
      for (const [x0, y0, z0, x1, y1, z1, x2, y2, z2, den] of tri) {
        const l1 = ((z1 - z2) * (px - x2) + (x2 - x1) * (pz - z2)) / den, l2 = ((z2 - z0) * (px - x2) + (x0 - x2) * (pz - z2)) / den, l3 = 1 - l1 - l2;
        if (l1 >= 0 && l2 >= 0 && l3 >= 0) ys.push(l1 * y0 + l2 * y1 + l3 * y2);
      }
      ys.sort((p, r) => p - r);
      for (let k = 0; k + 1 < ys.length; k += 2) for (let y = Math.ceil(ys[k] - 0.5); y <= Math.floor(ys[k + 1] - 0.5); y++) {
        const vx = x - org[0], vy = y - org[1], vz = z - org[2];
        if (vx >= 0 && vx < DX && vy >= 0 && vy < DY && vz >= 0 && vz < DZ) occ[id(vx, vy, vz)] = 1;
      }
    }
  }
  for (let z = 0; z < DZ; z++) for (let y = 0; y < DY; y++) if (y + org[1] < 0) for (let x = 0; x < DX; x++) occ[id(x, y, z)] = 1;   // the ground
  // grime: a voxel in the lowest 3 rows with nothing solid under it down to the ground
  const gri = new Uint8Array(N);
  for (let z = 0; z < DZ; z++) for (let x = 0; x < DX; x++) {
    let clear = true;
    for (let y = -org[1]; y < -org[1] + 3 && y < DY; y++) {
      if (occ[id(x, y, z)]) { clear = false; continue; }
      if (clear) gri[id(x, y, z)] = Math.round(255 * (3 - (y + org[1])) / 3);
    }
  }
  // blur: a 7 x 7 x 7 box mean, one axis at a time
  let f = Float32Array.from(occ), g = new Float32Array(N);
  const axis = (len, stride, outer) => {
    for (const base of outer) {
      for (let i = 0; i < len; i++) { let s = 0; for (let d = -3; d <= 3; d++) { const j = i + d; if (j >= 0 && j < len) s += f[base + j * stride]; } g[base + i * stride] = s / 7; }
    }
  };
  const bx = [], by = [], bz = [];
  for (let z = 0; z < DZ; z++) for (let y = 0; y < DY; y++) bx.push(id(0, y, z));
  for (let z = 0; z < DZ; z++) for (let x = 0; x < DX; x++) by.push(id(x, 0, z));
  for (let y = 0; y < DY; y++) for (let x = 0; x < DX; x++) bz.push(id(x, y, 0));
  axis(DX, 1, bx); [f, g] = [g, f]; axis(DY, DX, by); [f, g] = [g, f]; axis(DZ, DX * DY, bz); [f, g] = [g, f];
  const cols = Math.ceil(Math.sqrt(DY)), rows = Math.ceil(DY / cols), W = DX * cols, H = DZ * rows, out = new Uint8Array(W * H * 2);
  for (let z = 0; z < DZ; z++) for (let y = 0; y < DY; y++) for (let x = 0; x < DX; x++) {
    const o = ((z + DZ * Math.floor(y / cols)) * W + x + DX * (y % cols)) * 2, i = id(x, y, z);
    out[o] = Math.round(Math.min(1, f[i]) * 255); out[o + 1] = gri[i];
  }
  const tex = dataTex(out, W, H, LA8, true);   // filtered: the shader reads the volume smoothly
  return {tex, org, dim, cols, size: [W, H], bytes: W * H * 2};
}

// ---------- geometry ----------
// fixed light from the top left: top 1, west .82, south .78, east .62, north .55 (view.js SHADE gives the cliffs the same numbers);
// a face between two directions blends them; slopes blend toward the top shade
const SIDE = {w: 0.82, s: 0.78, e: 0.62, n: 0.55};
function shadeOf(n) {
  const S = Math.max(0, n.z), N = Math.max(0, -n.z), E = Math.max(0, n.x), W = Math.max(0, -n.x), tot = S + N + E + W;
  const side = tot > 1e-6 ? (S * SIDE.s + N * SIDE.n + E * SIDE.e + W * SIDE.w) / tot : SIDE.s;
  return n.y >= 0 ? side + (1 - side) * n.y * n.y : side * (1 + n.y) - 0.45 * n.y;
}
// Flat normals, the shade as vertex colours (cool in the shadow, warm on top), the tile, and for the edge pass each vertex's
// position inside its face (px from the face's min corner along the same t / bt the shader uses) plus the face size.
function prep(geo, tile) {
  const glow = tile.glow;
  if (geo.index) geo = geo.toNonIndexed();
  const p = geo.attributes.position, n = p.count, nor = new Float32Array(n * 3), col = new Float32Array(n * 3), fpx = new Float32Array(n * 4), ftl = new Float32Array(n * 4), fgr = new Float32Array(n), fhi = new Float32Array(n);
  const a = new V3(), b = new V3(), c = new V3(), e1 = new V3(), e2 = new V3(), nn = new V3(), t = new V3(), bt = new V3(), v = new V3();
  const faces = new Map(), tri = [];
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    nn.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize();
    if (Math.abs(nn.y) > 0.999) { t.set(1, 0, 0); bt.set(0, 0, -1); }
    else { t.set(nn.z, 0, -nn.x).normalize(); bt.crossVectors(nn, t); }
    const sh = glow ? 1 : shadeOf(nn), key = [nn.x, nn.y, nn.z].map(q => Math.round(q * 400)).join() + ',' + Math.round(a.dot(nn) * 16);
    let f = faces.get(key); if (!f) faces.set(key, f = {t: t.clone(), bt: bt.clone(), u0: 1e9, u1: -1e9, v0: 1e9, v1: -1e9});
    tri.push(f);
    const w = glow ? 0 : Math.min(1, (1 - sh) / 0.45), up = glow ? 0 : Math.max(0, nn.y) ** 2;
    [a, b, c].forEach((q, j) => {
      nor.set([nn.x, nn.y, nn.z], (i + j) * 3);
      col.set([sh * (1 - 0.07 * w + 0.04 * up), sh * (1 - 0.02 * w + 0.01 * up), sh * (1 + 0.1 * w - 0.07 * up)], (i + j) * 3);
      ftl.set([tile.x, tile.y, tile.local ? -tile.w : tile.w, tile.h], (i + j) * 4); fgr[i + j] = tile.gr; fhi[i + j] = tile.hi ? 1 : 0;
      const u = q.dot(t) / S8, w2 = q.dot(bt) / S8; f.u0 = Math.min(f.u0, u); f.u1 = Math.max(f.u1, u); f.v0 = Math.min(f.v0, w2); f.v1 = Math.max(f.v1, w2);
    });
  }
  for (let i = 0; i < n; i += 3) {
    const f = tri[i / 3];
    for (let j = 0; j < 3; j++) { v.fromBufferAttribute(p, i + j); fpx.set([v.dot(f.t) / S8 - f.u0, v.dot(f.bt) / S8 - f.v0, f.u1 - f.u0, f.v1 - f.v0], (i + j) * 4); }
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('fpx', new THREE.BufferAttribute(fpx, 4));
  geo.setAttribute('ftile', new THREE.BufferAttribute(ftl, 4)); geo.setAttribute('fgr', new THREE.BufferAttribute(fgr, 1)); geo.setAttribute('fhi', new THREE.BufferAttribute(fhi, 1));
  return geo;
}
const ZF = 0.0006;   // sixteen sizes, 0.0006 to 0.0096 of a unit (under 1/12 px)
function grow(geo, d) {   // scale about its own middle so each side moves out by d
  geo.computeBoundingBox(); const b = geo.boundingBox, c = new V3(), e = new V3(); b.getCenter(c); b.getSize(e);
  const f = v => v > 1e-6 ? (v + 2 * d) / v : 1;
  geo.translate(-c.x, -c.y, -c.z).scale(f(e.x), f(e.y), f(e.z)).translate(c.x, c.y, c.z);
}
const ATTRS = [['position', 3], ['normal', 3], ['color', 3], ['fpx', 4], ['ftile', 4], ['fgr', 1], ['fhi', 1]];
function merge(geos) {
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const m = new THREE.BufferGeometry();
  for (const [name, sz] of geos[0].attributes.aPv ? [...ATTRS, ['aPv', 4]] : ATTRS) {
    const arr = new Float32Array(n * sz); let o = 0;
    for (const g of geos) { arr.set(g.attributes[name].array, o * sz); o += g.attributes.position.count; }
    m.setAttribute(name, new THREE.BufferAttribute(arr, sz));
  }
  for (const g of geos) g.dispose();
  m.computeBoundingSphere(); m.computeBoundingBox(); return m;
}

// ---------- the shader ----------
const PP_VERT = '#include <begin_vertex>\nvMp = position * 8.0; vN = normal; vFpx = fpx; vTile = ftile; vGr = fgr; vHi = fhi;';
const PP_DECL = `
  uniform sampler2D uAtlas, uLut, uVol; uniform vec2 uAtlasSize, uVolSize; uniform vec4 uVolOrg; uniform vec3 uVolDim; uniform float uAO;
  varying vec3 vMp, vN; varying vec4 vFpx, vTile; varying float vGr, vHi;
  vec2 volAt(vec3 S) {   // filtered read: bilinear in the slice (hardware), linear between two slices; x = fullness, y = grime
    vec3 v = S - uVolOrg.xyz; if (v.x < 0.0 || v.y < 0.0 || v.z < 0.0 || v.x > uVolDim.x || v.y > uVolDim.y || v.z > uVolDim.z) return vec2(0.0);
    float yy = clamp(v.y - 0.5, 0.0, uVolDim.y - 1.0), y0 = floor(yy), y1 = min(y0 + 1.0, uVolDim.y - 1.0), fy = yy - y0;
    vec2 xz = clamp(v.xz, vec2(0.5), uVolDim.xz - 0.5);
    vec2 a = texture2D(uVol, (xz + vec2(mod(y0, uVolOrg.w) * uVolDim.x, floor(y0 / uVolOrg.w) * uVolDim.z)) / uVolSize).ra;
    vec2 b = texture2D(uVol, (xz + vec2(mod(y1, uVolOrg.w) * uVolDim.x, floor(y1 / uVolOrg.w) * uVolDim.z)) / uVolSize).ra;
    return mix(a, b, fy);
  }
  float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  // the colour of ONE texel (palette index through the colour table, edge steps, per-texel grime): fqk = its place in the face's texel grid
  // (hk texels per 1/8 unit), txk = its place on the wall; the neighbour taps of the anti-aliased lookup below call this too
  vec3 ppTexel(vec2 fqk, vec2 txk, vec2 fs, float hk, vec3 N, vec3 T, vec3 B) {
    vec2 fq = floor(fqk / hk), tsz = floor(abs(vTile.zw) + 0.5), tm = vTile.z < 0.0 ? mod(fqk, tsz) : mod(txk, tsz);   // varyings are rounded: interpolation is off by a hair
    float idx = floor(texture2D(uAtlas, (vec2(floor(vTile.x + 0.5) + tm.x, floor(vTile.y + 0.5) + tsz.y - 1.0 - tm.y) + 0.5) / uAtlasSize).r * 255.0 + 0.5);
    float gm = 0.0;
    if (uAO > 1.5) { if (abs(N.y) < 0.5) gm = clamp((3.0 - txk.y / hk) / 3.0, 0.0, 1.0); }
    else if (uAO > 0.5) { if (abs(N.y) < 0.5 && vGr > 0.5) gm = volAt(T * ((txk.x + 0.5) / hk) + B * ((txk.y + 0.5) / hk) + N * (dot(vMp, N) + 0.6)).y; }   // grime stays per texel (art)
    if (vGr > 0.5 && gm > 0.01 && gm * 1.2 > h2(floor(txk * 0.5 / hk) + 7.0)) idx = floor(vGr + 0.5) + (h2(txk) > 0.55 ? 1.0 : 0.0);
    float stp = 0.0;
    if (fs.x >= 3.0) { if (fq.x < 1.0) stp += 1.0; else if (fq.x >= fs.x - 1.0) stp -= 1.0; }
    if (fs.y >= 3.0) { if (fq.y >= fs.y - 1.0) stp += 1.0; else if (fq.y < 1.0) stp -= 1.0; }
    return texture2D(uLut, vec2((idx + 0.5) / 256.0, (clamp(stp, -4.0, 3.0) + 4.5) / 8.0)).rgb;
  }`;
const NOAA = /[?&]noaa/.test(location.search);   // dev: plain nearest sampling (see view.js)
const PP_FRAG = `
  vec3 N = normalize(vN);
  bool isTop = abs(N.y) > 0.999;
  vec3 T = isTop ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N.z, 0.0, -N.x));
  vec3 B = isTop ? vec3(0.0, 0.0, -1.0) : cross(N, T);
  vec2 loc = vFpx.xy, fs = floor(vFpx.zw + 0.5);
  float hk = vHi > 0.5 ? 2.0 : 1.0;   // 16 px per unit tiles: the tile lookup runs at twice the pixel grid (texels stay crisp)
  vec2 lk = clamp(loc * hk, vec2(0.001), fs * hk - 0.001), fqk = floor(lk), g = lk - fqk, fw = ${NOAA ? 'vec2(1e-3)' : 'max(fwidth(loc * hk), vec2(1e-3))'};
  vec2 txk = floor(hk * (vec2(dot(vMp, T), dot(vMp, B)) - loc) + 0.5) + fqk;
  float lv = 0.0;
  if (uAO > 1.5) { if (abs(N.y) < 0.5) lv = pow(clamp(1.0 - vMp.y / 3.6, 0.0, 1.0), 1.6) * 2.4; }
  else if (uAO > 0.5) { vec2 sm = volAt(vMp + N * 0.6); lv = smoothstep(0.42, 0.68, sm.x) * 3.0; }   // lighting is smooth: the occlusion is read at the true screen position, filtered (no texel steps, no dither)
  // anti-aliased nearest: the texel's own colour, blended with the neighbour only in the one screen pixel that straddles a texel edge
  // (weight 0 to 0.5 from fwidth), so every art pixel is the same width at any zoom and angle (brain lesson: anti-aliased nearest sampling)
  vec2 wl = 0.5 - clamp(g / fw, 0.0, 0.5), wr = 0.5 - clamp((1.0 - g) / fw, 0.0, 0.5);
  vec2 bw = max(wl, wr), dn = vec2(wl.x >= wr.x ? -1.0 : 1.0, wl.y >= wr.y ? -1.0 : 1.0);
  dn = clamp(fqk + dn, vec2(0.0), fs * hk - 1.0) - fqk;
  vec3 tc = ppTexel(fqk, txk, fs, hk, N, T, B);
  bool bx = bw.x > 0.002 && dn.x != 0.0, by = bw.y > 0.002 && dn.y != 0.0;
  if (bx || by) {
    vec3 c10 = bx ? ppTexel(fqk + vec2(dn.x, 0.0), txk + vec2(dn.x, 0.0), fs, hk, N, T, B) : tc;
    vec3 c01 = by ? ppTexel(fqk + vec2(0.0, dn.y), txk + vec2(0.0, dn.y), fs, hk, N, T, B) : tc;
    vec3 c11 = (bx && by) ? ppTexel(fqk + dn, txk + dn, fs, hk, N, T, B) : (by ? c01 : c10);
    tc = mix(mix(tc, c10, bx ? bw.x : 0.0), mix(c01, c11, bx ? bw.x : 0.0), by ? bw.y : 0.0);
  }
  tc = mix(tc, vec3(0.227, 0.157, 0.439), 0.12 * lv) * pow(0.9, lv);   // the same cool darkening as the colour table, as a continuous amount
  diffuseColor.rgb *= tc;
`;
// One wind for the whole world: trees, bushes, grass and the wind trails all read this field (view.js sets WIND.time from the
// view clock). A gust rolls across the land along WDIR; windAmp is 0.3 to 0.9 in a normal breeze and up to about 2.2 in a gust.
export const WIND = {time: {value: 0}, k: {value: 1}};
export const WIND_GLSL = `
  uniform float uWindT, uWindK;
  const vec2 WDIR = vec2(0.894, 0.447);
  float windAmp(vec2 p, float t) {
    float ph = dot(p, WDIR);
    float w = 0.5 + 0.5 * sin(ph * 0.35 - t * 0.9 + sin(p.x * 0.11 - p.y * 0.07) * 1.2);
    float g = max(0.0, sin(ph * 0.13 - t * 0.5)); g = g * g * g;
    float f = 0.5 + 0.5 * sin(t * 2.3 + p.x * 0.8 + p.y * 0.6);
    return uWindK * (0.3 + 0.55 * w + 0.15 * f * w + 1.2 * g * (0.4 + 0.6 * w));
  }`;
// A swinging part (the lantern scenery): a pendulum about its hook, in the vertex shader. aPv = the hook (world units) and a flag (w = 1 swings, 0 stays still).
// It leans downwind with the shared wind field and rocks slowly (each lantern out of phase); LANTERN.k scales it (smaller with reduced motion). A true rotation
// in the plane of the wind and the up axis, so the part keeps its size; about 3 to 8 degrees. The art stays on its own texel grid (vMp is not moved).
export const LANTERN = {k: {value: 1}};
export const SWING_GLSL = `
  uniform float uLanK;
  vec3 lanternSway(vec3 p, vec4 pv, float t) {
    if (pv.w < 0.5) return p;
    float ph = fract(sin(dot(pv.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832, amp = windAmp(pv.xz, t);
    float a = uLanK * (0.03 + 0.038 * amp + (0.028 + 0.012 * amp) * sin(t * 1.7 + ph) + 0.01 * sin(t * 2.9 + ph * 2.3));
    vec3 r = p - pv.xyz; float al = dot(r.xz, WDIR), c = cos(a), s = sin(a), al2 = al * c - r.y * s, y2 = r.y * c + al * s;
    return pv.xyz + vec3(r.x + WDIR.x * (al2 - al), y2, r.z + WDIR.y * (al2 - al));
  }`;
function ppMaterial(ao, sway) {   // ao: {tex, org, dim, cols, size} | 'ground' | null; sway: the part may swing (aPv)
  const mat = new THREE.MeshBasicMaterial({vertexColors: true});
  mat.onBeforeCompile = sh => {
    const A = atlas(), U = sh.uniforms, vol = ao && ao.tex ? ao : null;
    U.uAtlas = {value: A.tex}; U.uAtlasSize = {value: [A.w, A.h]}; U.uLut = {value: A.lut};
    U.uAO = {value: vol ? 1 : ao === 'ground' ? 2 : 0}; U.uVol = {value: vol ? vol.tex : A.lut};
    U.uVolOrg = {value: vol ? [vol.org[0], vol.org[1], vol.org[2], vol.cols] : [0, 0, 0, 1]};
    U.uVolDim = {value: vol ? vol.dim : [0, 0, 0]}; U.uVolSize = {value: vol ? vol.size : [1, 1]};
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 fpx, ftile; attribute float fgr, fhi; varying vec3 vMp, vN; varying vec4 vFpx, vTile; varying float vGr, vHi;' + (sway ? '\nattribute vec4 aPv;' + WIND_GLSL + SWING_GLSL : '')).replace('#include <begin_vertex>', PP_VERT + (sway ? '\ntransformed = lanternSway(transformed, aPv, uWindT);' : ''));
    if (sway) { U.uWindT = WIND.time; U.uWindK = WIND.k; U.uLanK = LANTERN.k; }
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + PP_DECL).replace('#include <map_fragment>', PP_FRAG);
  };
  mat.customProgramCacheKey = () => sway ? 'ppTex4S' : 'ppTex4';
  return mat;
}
// A model under construction: parts merged into one mesh.
class Kit {
  constructor(seed = 0) { this.parts = []; this.solids = []; this.xf = null; this.anim = []; this.seed = seed; this.noAO = false; this.lights = []; this.emits = []; this.ed = null; this.smoke = []; }
  // Every part grows a hair (one of sixteen steps, under 1/12 of a pixel), the next part by a different step, so two parts with
  // faces in the same plane never z-fight: one of them is always a little in front.
  add(tex, geo) {
    if (this.xf) this.xf(geo);
    const tile = tileOf(tex, this.seed); if (geo.index) geo = geo.toNonIndexed();
    if (!this.noAO) { const a = geo.attributes.position.array, q = new Float32Array(a.length); for (let i = 0; i < a.length; i++) q[i] = a[i] * 8; this.solids.push(q); }
    grow(geo, ZF * (1 + ((this.n = (this.n || 0) + 1) * 5) % 16)); const g = prep(geo, tile); this.parts.push(g); if (tile.emit) this.emits.push(emitOf(g, this.ed)); return this;
  }
  // box from its min corner, in pixels
  box(tex, x, y, z, w, h, d) { return this.add(tex, new THREE.BoxGeometry(w * S8, h * S8, d * S8).translate((x + w / 2) * S8, (y + h / 2) * S8, (z + d / 2) * S8)); }
  // a window: the glass box (its tile is emissive; only the face looking out (face 's' = +z, 'e' = +x, 'w' = -x) gives light) and a halo on that face
  win(x, y, z, w, h, d, face) {
    const s = face === 's', e = face === 'e', n = s ? [0, 1] : e ? [1, 0] : [-1, 0];
    this.ed = n; this.box('glass', x, y, z, w, h, d); this.ed = null;
    return this.glow([s ? x + w / 2 : e ? x + w : x, y + h / 2, s ? z + d : z + d / 2], n);
  }
  // a halo (and a pool of light on the ground) for a light: c = its middle (model px), n = the way out [nx, nz]; o = {r, s, col, spill: [r, s]}
  glow(c, n, o = {}) { this.lights.push({c, n, ...o}); return this; }
  // box centred at (cx, cy, cz) px, turned rx about x (radians) then ry about y
  rbox(tex, cx, cy, cz, w, h, d, rx = 0, ry = 0) { return this.add(tex, new THREE.BoxGeometry(w * S8, h * S8, d * S8).rotateX(rx).rotateY(ry).translate(cx * S8, cy * S8, cz * S8)); }
  // upright 8-sided cylinder (flat faces toward the axes) standing on y
  cyl(tex, cx, y, cz, rTop, rBot, h, seg = 8, open = false) {
    return this.add(tex, new THREE.CylinderGeometry(rTop * S8, rBot * S8, h * S8, seg, 1, open).rotateY(Math.PI / seg).translate(cx * S8, (y + h / 2) * S8, cz * S8));
  }
  // a polygon in the z/y plane (px, CCW in z/y), extruded from x0 to x1: gable ends & covers (outward-facing normals)
  prismX(tex, poly, x0, x1) {
    const pos = [], P = (x, [z, y]) => pos.push(x * S8, y * S8, z * S8);
    for (let i = 1; i < poly.length - 1; i++) { P(x1, poly[0]); P(x1, poly[i + 1]); P(x1, poly[i]); P(x0, poly[0]); P(x0, poly[i]); P(x0, poly[i + 1]); }
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; P(x0, a); P(x1, a); P(x1, b); P(x0, a); P(x1, b); P(x0, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return this.add(tex, g);
  }
  // gable roof along x: eaves at z0 / z1 (height yE), ridge at the middle (height yR), boards `th` thick, a 2 x 2 px ridge cap
  roof(tex, ridgeTex, x0, x1, z0, z1, yE, yR, th = 2) {
    const zm = (z0 + z1) / 2, run = zm - z0, rise = yR - yE, L = Math.hypot(run, rise), a = Math.atan2(rise, run), w = x1 - x0, xm = (x0 + x1) / 2;
    this.rbox(tex, xm, yE + rise / 2, z0 + run / 2, w, th, L, -a);   // north slope
    this.rbox(tex, xm, yE + rise / 2, zm + run / 2, w, th, L, a);    // south slope
    if (ridgeTex) this.box(ridgeTex, x0, yR, zm - 1, w, 2, 2);
    return this;
  }
  build(o = {}) { const m = new THREE.Mesh(merge(this.parts), ppMaterial(o.ao === undefined ? null : o.ao, o.sway)); const grp = new THREE.Group(); grp.add(m); return grp; }
}

// ---------- the buildings ----------
// Each returns a Kit; `anim` parts are separate meshes the view animates. h = height in px (for the scaffold).
const R = Math.round;
const MODELS = {
  house: {h: 21, make(k) {
    k.box('stone', 1, 0, 2, 14, 2, 12);                          // foundation (1..15 x 2..14)
    k.box('plaster', 2, 2, 3, 12, 8, 10);                        // main plaster walls (2..14 x 3..13)
    for (const [x, z] of [[1, 2], [14, 2], [1, 13], [14, 13]]) k.box('beam', x, 2, z, 1, 8, 1);   // 4 corner timber posts
    // wall-plate beams along the 4 walls (flush with posts, inside the roof overhang)
    k.box('beam', 1, 9, 2, 14, 1, 1); k.box('beam', 1, 9, 13, 14, 1, 1);
    k.box('beam', 1, 9, 3, 1, 1, 10); k.box('beam', 14, 9, 3, 1, 1, 10);
    k.prismX('plaster', [[2, 9.5], [14, 9.5], [14, 10.3], [8, 15], [2, 10.3]], 2, 14);   // watertight gable matching roof slope
    k.roof('roofR', 'ridge', 0, 16, 1, 15, 9.5, 15);            // overhanging pitched shingle roof on all 4 sides
    // grounded stone chimney stack running up the back-right wall, with cozy cap and short pot
    k.box('stone', 10, 0, 2, 3, 17, 3);
    k.box('cobble', 9.5, 17, 1.5, 4, 1, 4);
    k.cyl('iron', 11.5, 18, 3.5, 1.1, 1.2, 2, 8);
    k.cyl('ironL', 11.5, 20, 3.5, 1.4, 1.4, 1, 8);
    k.smoke.push([11.5, 21, 3.5]);
    // front door (+z): clean centered trim frame and two-tier stone stoop
    k.box('door', 6, 2, 13, 4, 6, 1);
    k.box('trim', 5, 2, 13, 1, 6, 1.4); k.box('trim', 10, 2, 13, 1, 6, 1.4);
    k.box('trim', 5, 8, 13, 6, 1, 1.6);
    k.box('stone', 5, 0, 14, 6, 1, 2); k.box('cobble', 6, 1, 14, 4, 1, 1);
    // symmetrical front windows: clean sills, compact flower boxes below the glass, no overlapping lintel
    for (const x of [2, 11]) {
      k.win(x, 4, 13, 3, 4, 1, 's');
      k.box('trim', x, 8, 13, 3, 1, 1.2);
      k.box('planks', x, 3, 13.5, 3, 1, 1.2);
      k.box('fbox', x, 4, 14, 3, 1, 1);
    }
    // left and right side windows with matching sills, lintels and timber side trim
    for (const x of [1, 14]) {
      k.win(x, 4, 6, 1, 4, 3, x < 8 ? 'w' : 'e');
      k.box('trim', x, 3, 5, 1, 1, 5);
      k.box('trim', x, 8, 5, 1, 1, 5);
    }
    // back facade (-z): cozy back window and stacked firewood under it beside the chimney
    k.win(4, 4, 2, 3, 4, 1, 'n');
    k.box('trim', 4, 3, 1.8, 3, 1, 1.2); k.box('trim', 4, 8, 1.8, 3, 1, 1.2);
    k.box('bark', 3, 0, 1, 5, 2, 1); k.box('planksD', 4, 2, 1, 3, 1, 1);
    // compact water pump tucked beside the right side wall (clear of front window & inside footprint)
    k.box('stone', 15, 0, 10, 1, 1, 3);
    k.box('iron', 15, 1, 11, 1, 4, 1); k.box('ironL', 15, 5, 11, 1, 1, 2); k.box('iron', 15, 3, 12, 1, 1, 1);
  }},
  crate: {h: 8, make(k) {
    crateBox(k, 1, 0, 2, 8, 7, 8, true);
    crateBox(k, 10, 0, 5, 6, 6, 6, true);
    crateBox(k, 2, 0, 11, 5, 4, 4, false);
    k.box('burlap', 10, 0, 11, 4, 3, 4); k.box('burlap', 11, 3, 12, 2, 2, 2); k.box('rope', 11, 3, 12, 2, 1, 2);   // a sack
  }},
  well: {h: 17, make(k) {
    k.cyl('stone', 8, 0, 8, 6, 6, 4);                             // stone ring
    k.cyl('cobbleH', 8, 4, 8, 6.5, 6.5, 1);                       // a cap course on the ring
    k.anim.push(['water', g => g.cyl('water', 8, 4, 8, 4, 4, 1)]);
    k.box('beamH', 2, 0, 7, 1, 13, 1); k.box('beamH', 13, 0, 7, 1, 13, 1); k.box('beamH', 2, 10, 7, 12, 1, 1);
    k.roof('roofR', 'ridge', 1, 15, 3, 13, 11, 15);
    k.box('rope', 8, 7, 7, 1, 3, 1);
    k.box('planks', 7, 4, 6, 3, 2, 3); k.box('iron', 7, 6, 6, 3, 1, 3); k.box('iron', 7, 7, 7, 1, 1, 1); k.box('iron', 9, 7, 7, 1, 1, 1);   // bucket and its handle
    k.box('iron', 14, 9, 7, 2, 1, 1); k.box('iron', 15, 8, 7, 1, 2, 1);   // crank
  }},
  fishpond: {h: 7, make(k) {   // 2 x 2 cells: mossy stone-and-earth bank, dark water, west jetty (top at 3 px for fisher), fishing rod, bucket, lily pad & reeds
    k.box('dirt', 0, 0, 0, 16, 2, 2); k.box('dirt', 0, 0, 14, 16, 2, 2); k.box('dirt', 0, 0, 2, 2, 2, 12); k.box('dirt', 14, 0, 2, 2, 2, 12);   // bank rim
    // natural border stones along the bank edges and corners
    for (const [x, z, w, h, d] of [[0, 0, 4, 3, 3], [5, 0, 3, 2, 2], [10, 0, 4, 3, 2], [13, 1, 3, 3, 3], [14, 6, 2, 2, 3], [13, 12, 3, 3, 4], [8, 14, 3, 2, 2], [1, 13, 4, 3, 3], [0, 10, 2, 2, 3]]) {
      k.box('cobble', x, 0, z, w, h, d);
    }
    k.anim.push(['water', g => g.box('pondWH', 2, 0, 2, 12, 1, 12)]);
    k.cyl('leaves', 10, 1, 11, 1.8, 1.8, 1); k.box('pink', 10, 2, 11, 1, 1, 1);   // lily pad with a blossom
    k.box('planks', 0, 2, 6, 9, 1, 4);                                      // the jetty, top at 3 px (view.js lifts the fisher to match)
    k.box('planksD', 0, 2, 6, 9, 1, 1); k.box('planksD', 0, 2, 9, 9, 1, 1); // dark edge planks on the jetty
    k.box('beamH', 8, 0, 6, 1, 3, 1); k.box('beamH', 8, 0, 9, 1, 3, 1);      // posts at the water end
    k.box('beamH', 0, 3, 6, 1, 3, 1); k.box('rope', 0, 5, 6, 1, 1, 1);        // mooring post at the land end
    k.rbox('beamH', 2.8, 4.8, 6.2, 1, 5, 1, 0.55, 1.57); k.box('white', 6, 3, 6, 1, 1, 1);  // leaning fishing pole & bobber
    k.box('planksD', 2, 3, 8, 2, 2, 2); k.box('ironL', 2, 5, 8, 2, 1, 2);     // catch bucket with rim
    for (const [x, z, h] of [[13, 1, 4], [14, 3, 3], [13, 13, 4], [11, 14, 3], [2, 1, 3]]) { k.box('leaves', x, 2, z, 1, h, 1); k.box('dirt', x, 2 + h, z, 1, 2, 1); }   // reeds with cattail heads
  }},
  pot: {h: 14, make(k) {
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.3; k.rbox('cobble', R(8 + Math.cos(a) * 6), 1, R(8 + Math.sin(a) * 6), 3, 2, 3, 0, -a); }   // the whole fire pit is at 8 px per unit (the cauldron too); only the ladle is finer
    k.rbox('bark', 8, 1, 8, 9, 2, 2, 0, 0.5); k.rbox('bark', 8, 1, 8, 9, 2, 2, 0, -0.5);   // crossed logs
    for (const [x, z] of [[4, 6], [11, 6], [8, 12]]) k.box('iron', x, 0, z, 1, 3, 1);
    k.cyl('iron', 8, 3, 8, 5, 4, 6); k.cyl('ironL', 8, 9, 8, 6, 6, 1);   // cauldron and its rim
    k.cyl('dark', 8, 10, 8, 5, 5, 1);                                      // the inside
    k.box('planks', 11, 8, 9, 1, 5, 1); k.box('planksD', 10, 13, 9, 2, 1, 1);   // ladle
    k.anim.push(['stew', g => g.cyl('stew', 8, 10, 8, 4, 4, 2)]);
    // flame frames (the view shows one at a time, about 9 a second): the tongues change by whole pixels, nothing is stretched
    FLAME_FRAMES.forEach(([a, b, c], i) => {
      k.anim.push(['fire' + (i || ''), g => { g.box('flame', 5, 1, 10, 2, a + 1, 2); g.box('flame', 9, 1, 11, 2, b + 1, 2); g.box('flame', 7, 1, 11, 2, c + 1, 2); }]);
      k.anim.push(['fireY' + (i || ''), g => { g.box('flameY', 5, 1, 12, 1, a, 1); g.box('flameY', 9, 1, 13, 1, b, 1); g.box('flameY', 7, 1, 13, 1, c, 1); }]);
    });
    k.anim.push(['ember', g => { g.box('ember', 5, 1, 7, 5, 1, 5); }]);
  }},
  kennel: {h: 14, make(k) {
    k.box('planksRH', 3, 0, 3, 10, 7, 10);
    k.prismX('planksRH', [[3, 7], [13, 7], [8, 11]], 3, 13);
    k.roof('roofB', 'ridgeB', 2, 14, 2, 14, 7, 12);
    k.box('trimH', 5, 0, 13, 1, 5, 1); k.box('trimH', 10, 0, 13, 1, 5, 1); k.box('trimH', 5, 5, 13, 6, 1, 1);   // a frame round the door
    k.box('dark', 6, 0, 13, 4, 4, 1); k.box('dark', 7, 4, 13, 2, 1, 1);   // round-ish door
    k.box('planks', 6, 6, 13, 4, 1, 1);                                    // name board
    k.box('cushion', 10, 0, 13, 5, 1, 3); k.box('cushion', 10, 1, 13, 5, 1, 1);   // a pet bed
    k.cyl('iron', 4, 0, 14, 2, 2, 1); k.anim.push(['food', g => g.cyl('produce', 4, 1, 14, 1.5, 1.5, 1)]);   // food bowl
  }},
  greenhouse: {h: 13, make(k) {   // glass house: white frame, 6 px glass panes, a gabled glass roof, planter beds by the door
    k.box('stone', 1, 0, 2, 14, 1, 12);                                                    // base
    k.box('pane', 2, 1, 3, 12, 6, 10);                                                     // glass walls
    for (const [x, z] of [[1, 2], [14, 2], [1, 13], [14, 13]]) k.box('frameW', x, 1, z, 1, 7, 1);   // corner posts
    k.box('frameW', 1, 7, 2, 14, 1, 12);                                                   // wall top
    k.prismX('pane', [[3, 8], [13, 8], [8, 11]], 2, 14);                                   // gable ends
    k.roof('pane', 'frameW', 1, 15, 2, 14, 8, 12);
    k.box('frameW', 6, 1, 13, 4, 6, 1); k.box('pane', 7, 2, 14, 2, 4, 1); k.box('iron', 9, 4, 14, 1, 1, 1);   // door with a window and handle
    k.box('planksD', 2, 1, 14, 3, 2, 2); k.box('leaves', 2, 3, 14, 3, 2, 2); k.box('planksD', 11, 1, 14, 3, 2, 2); k.box('flowers', 11, 3, 14, 3, 2, 2);   // planter beds
  }},
  playmat: {h: 6, make(k) {   // a woven mat with a striped border, corner tassels, a rounded striped ball, a plush pillow and a knotted tug-rope
    k.box('canvasR', 1, 0, 1, 14, 1, 14);                                       // border
    k.box('rug', 2, 1, 2, 12, 1, 12);                                           // the mat (the border is a pixel wider on every side)
    for (const [x, z] of [[0, 1], [15, 1], [0, 14], [15, 14]]) k.box('gold', x, 0, z, 1, 1, 1);   // corner tassels
    // rounded ball (layered octagonal/stepped sphere with bright white stripe)
    k.cyl('red', 5, 2, 5, 2.2, 1.5, 1, 8); k.cyl('white', 5, 3, 5, 2.4, 2.4, 1, 8); k.cyl('red', 5, 4, 5, 1.5, 2.2, 1, 8);
    // plush corner cushion
    k.box('cushion', 9, 2, 3, 4, 2, 4); k.box('pink', 10, 4, 4, 2, 1, 2);
    // knotted tug-rope ring
    k.box('rope', 8, 2, 10, 4, 1, 1); k.box('rope', 8, 2, 12, 4, 1, 1); k.box('rope', 8, 2, 11, 1, 1, 1); k.box('rope', 11, 2, 11, 1, 1, 1);
    k.box('gold', 7, 2, 11, 1, 1, 1); k.box('gold', 12, 2, 11, 1, 1, 1);        // frayed ends
  }},
  shed: {h: 14, make(k) {   // open-front seed shed: sage walls, brown plank roof, a rack of bright packets on the back wall
    k.box('planks', 2, 0, 2, 12, 1, 9);                                                    // floor
    k.box('sageH', 2, 1, 2, 12, 8, 1); k.box('sageH', 2, 1, 2, 1, 8, 9); k.box('sageH', 13, 1, 2, 1, 8, 9);   // back and side walls
    k.box('beamH', 2, 0, 10, 2, 7, 1); k.box('beamH', 12, 0, 10, 2, 7, 1); k.box('planks', 2, 7, 10, 12, 2, 1);   // posts and lintel
    k.prismX('sageH', [[2, 9], [12, 9], [7, 11]], 2, 14);                                   // under the roof
    k.roof('planksD', null, 1, 15, 1, 13, 9, 12);
    k.box('beamH', 4, 3, 3, 8, 1, 2); k.box('beamH', 4, 6, 3, 8, 1, 2);                    // shelves
    for (const [x, tex] of [[4, 'pinR'], [7, 'gold'], [10, 'pinB']]) k.box(tex, x, 4, 3, 2, 2, 1);        // packets, bottom shelf
    for (const [x, tex] of [[4, 'pink'], [7, 'flowers'], [10, 'pinR']]) k.box(tex, x, 7, 3, 2, 2, 1);      // top shelf
    k.box('planksD', 6, 4, 11, 4, 3, 1); k.box('leaves', 7, 4, 12, 2, 2, 1); k.box('leaves', 6, 6, 12, 1, 1, 1); k.box('leaves', 9, 6, 12, 1, 1, 1);   // hanging sign with a sprout
    k.box('burlap', 0, 0, 11, 4, 3, 4); k.box('burlap', 1, 3, 12, 2, 2, 2); k.box('rope', 1, 3, 12, 2, 1, 2);   // a seed sack
  }},
  nest: {h: 7, make(k) {   // a woven bowl: wicker wall, a straw rim, a dark downy lining (the egg and pet sit at 2 px), twigs and wisps poking out, a feather
    k.cyl('strawD', 8, 0, 8, 7.4, 7.4, 1, 12);                                                // a dark base ring the wall sits on
    k.cyl('lining', 8, 0, 8, 5.5, 5.5, 2, 12);                                                // the lining
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, x = 8 + Math.cos(a) * 6, z = 8 + Math.sin(a) * 6;
      k.rbox('wicker', x, 1.5, z, 4, 3, 2, 0, -a - Math.PI / 2);                              // the woven wall
      k.rbox(i % 3 ? 'straw' : 'strawD', 8 + Math.cos(a + 0.13) * 6.2, 3.5, 8 + Math.sin(a + 0.13) * 6.2, 4, 1, 3, 0, -a - Math.PI / 2); }   // the rim, a little off the wall's joints
    for (const [a, o, l, t] of [[0.3, 0.5, 6, 0.25], [1.5, -0.4, 5, 0.2], [2.5, 0.3, 6, 0.3], [3.6, -0.5, 5, 0.2], [4.6, 0.4, 6, 0.25]])   // twigs lie across the rim and poke out, off the radial
      k.rbox('bark', 8 + Math.cos(a) * 6.6, 4.2, 8 + Math.sin(a) * 6.6, 1, 1, l, -t, Math.PI / 2 - a + o);
    for (const [a, r] of [[0.9, 6.5], [2, 6.8], [4, 6.6], [5.6, 6.8]]) k.rbox('straw', 8 + Math.cos(a) * r, 4.8, 8 + Math.sin(a) * r, 1, 1, 3, -0.7, Math.PI / 2 - a);   // wisps
    k.rbox('white', 6, 2.4, 9, 1, 1, 3, 0, 0.6); k.box('pink', 5, 2, 10, 1, 1, 1);             // a feather and its tip
  }},
  bench: {h: 14, make(k) {
    k.box('planks', 1, 6, 4, 14, 2, 8);                                       // top
    for (const [x, z] of [[1, 4], [14, 4], [1, 11], [14, 11]]) k.box('beamH', x, 0, z, 1, 6, 1);
    k.box('planksD', 2, 2, 5, 12, 1, 6);                                      // shelf
    k.box('bark', 3, 3, 6, 4, 2, 2); k.box('bark', 3, 3, 8, 4, 2, 2);         // logs on the shelf
    k.box('iron', 11, 8, 9, 3, 2, 2); k.box('iron', 12, 10, 10, 1, 1, 1);     // vise
    k.box('ironL', 3, 8, 10, 5, 1, 2); k.box('planksD', 8, 8, 10, 2, 1, 2);   // a saw
    k.box('planks', 6, 8, 5, 4, 1, 3);                                        // a plank being worked
    k.box('beamH', 1, 0, 3, 1, 14, 1); k.box('beamH', 14, 0, 3, 1, 14, 1); k.box('planksVH', 2, 8, 3, 12, 6, 1);   // tool rack
    k.box('beamH', 4, 9, 4, 1, 2, 1); k.box('ironL', 3, 11, 4, 3, 2, 1);      // a hammer
    k.box('beamH', 9, 9, 4, 1, 4, 1); k.box('ironL', 10, 11, 4, 2, 2, 1);     // an axe
  }},
  board: {h: 16, make(k) {
    k.box('beam', 2, 0, 7, 1, 13, 1); k.box('beam', 13, 0, 7, 1, 13, 1);      // posts
    k.box('planks', 1, 4, 7, 14, 8, 1);                                        // the board
    k.box('beam', 1, 12, 6, 14, 1, 3); k.roof('roofB', 'ridgeB', 0, 16, 5, 11, 13, 15, 1);   // little roof
    for (const [x, y, w, h, pin] of [[3, 7, 3, 4, 'pinR'], [7, 6, 3, 3, 'pinB'], [11, 7, 3, 3, 'pinR'], [7, 10, 3, 2, 'gold']]) {
      k.box('paper', x, y, 8, w, h, 1); k.box(pin, x + 1, y + h - 1, 9, 1, 1, 1);
    }
    k.box('cobble', 1, 0, 6, 3, 1, 3); k.box('cobble', 12, 0, 6, 3, 1, 3);
  }},
  cauldron: {h: 14, make(k) {
    k.cyl('cobble', 8, 0, 8, 7, 7, 2);                                         // stone hearth
    for (const a of [0.5, 2.6, 4.7]) k.box('iron', R(8 + Math.cos(a) * 4), 2, R(8 + Math.sin(a) * 4), 1, 3, 1);
    k.cyl('iron', 8, 3, 8, 6, 4, 6); k.cyl('ironL', 8, 9, 8, 6, 6, 1);
    k.cyl('dark', 8, 10, 8, 5, 5, 1);
    k.rbox('bark', 11, 11, 8, 1, 7, 1, 0.5, 0.3);                              // stirring stick
    k.box('wicker', 13, 0, 13, 3, 3, 3); k.box('leaves', 13, 3, 13, 3, 1, 3);  // a basket of herbs
    k.anim.push(['brew', g => g.cyl('brew', 8, 10, 8, 4, 4, 2)]);
    FLAME_FRAMES.forEach(([a, b], i) => k.anim.push(['fire' + (i || ''), g => { g.box('flame', 5, 2, 10, 2, a, 2); g.box('flame', 9, 2, 11, 2, b, 2); }]));
  }},
  sprinkler: {h: 10, make(k) {   // a copper standpipe on a stone pad: bolted collar, braced pipe, gold valve with red wheel, and spinning four-armed head
    // 2x2 cells (16 art px), centred on (8, 8): the head turns about that point
    k.box('cobble', 1, 0, 1, 14, 1, 14); k.box('stone', 3, 1, 3, 10, 1, 10);
    for (const [x, z] of [[2, 2], [13, 2], [2, 13], [13, 13]]) k.box('ironL', x, 1, z, 1, 1, 1);   // corner bolts
    k.box('copperM', 7, 2, 7, 2, 6, 2); k.box('iron', 6, 2, 6, 4, 1, 4); k.box('iron', 6, 7, 6, 4, 1, 4);   // a tall standpipe with collars
    for (const [x, z] of [[5, 7], [10, 7], [7, 5], [7, 10]]) k.box('ironL', x, 2, z, 1, 2, 1);    // base flange braces
    k.box('gold', 9, 4, 7, 2, 1, 2); k.box('red', 11, 3, 7, 1, 3, 2);                           // valve and its wheel
    k.box('rope', 1, 1, 1, 3, 1, 1); k.box('rope', 1, 1, 2, 1, 1, 2); k.box('rope', 2, 1, 3, 1, 1, 1);   // a coil of hose on the pad
    k.anim.push(['head', g => { g.box('copperM', 2, 8, 7, 12, 1, 2); g.box('copperM', 7, 8, 2, 2, 1, 12); g.box('oreCopper', 7, 9, 7, 2, 1, 2);
      g.box('spray', 1, 8, 7, 1, 1, 2); g.box('spray', 14, 8, 7, 1, 1, 2); g.box('spray', 7, 8, 1, 2, 1, 1); g.box('spray', 7, 8, 14, 2, 1, 1); }]);
  }},
  balloon: {h: 35, make(k) {
    k.box('planks', 1, 0, 1, 14, 1, 14);                                       // landing deck
    for (const [x, z] of [[1, 1], [13, 1], [1, 13], [13, 13]]) k.box('beam', x, 0, z, 2, 3, 2);
    k.box('rope', 1, 2, 3, 1, 1, 10); k.box('rope', 14, 2, 3, 1, 1, 10);
    k.anim.push(['ship', g => {
      g.box('wicker', 4, 1, 4, 8, 5, 8); g.box('planksD', 3, 6, 3, 10, 1, 10);   // basket and rim
      for (const [x, z] of [[4, 4], [11, 4], [4, 11], [11, 11]]) g.box('rope', x, 7, z, 1, 7, 1);
      g.box('iron', 6, 9, 6, 4, 1, 4); g.box('flame', 7, 10, 7, 2, 3, 2);   // burner
      g.cyl('canvasR', 8, 14, 8, 5, 3, 3, 12); g.cyl('canvasR', 8, 17, 8, 7, 5, 4, 12); g.cyl('canvasR', 8, 21, 8, 7.5, 7, 6, 12);
      g.cyl('canvasR', 8, 27, 8, 6, 7.5, 4, 12); g.cyl('canvasR', 8, 31, 8, 3, 6, 3, 12); g.cyl('red', 8, 34, 8, 1.5, 3, 1, 12);
    }]);
  }},
  ring: {h: 17, make(k) {   // a low sparring platform: plank sides, a red and a blue half on the mat, four corner posts with two ropes, steps at the front and a pennant
    k.box('planksD', 1, 0, 1, 14, 3, 14);                                      // raised stage, 3 px high
    k.box('red', 2, 3, 2, 5, 1, 12); k.box('pinB', 9, 3, 2, 5, 1, 12);        // the mat: red corner and blue corner
    k.box('planks', 7, 3, 2, 2, 1, 12);                                        // a white-wood line down the middle
    k.box('planksD', 6, 0, 15, 4, 1, 1); k.box('planksD', 7, 1, 14, 2, 1, 1);  // two steps at the front
    for (const [x, z] of [[1, 1], [13, 1], [1, 13], [13, 13]]) k.box('beam', x, 3, z, 2, 8, 2);   // corner posts
    for (const y of [6, 9]) {                                                  // ropes (a gap at the front for the steps)
      k.box('rope', 3, y, 1, 10, 1, 1); k.box('rope', 3, y, 14, 3, 1, 1); k.box('rope', 10, y, 14, 3, 1, 1);
      k.box('rope', 1, y, 3, 1, 1, 10); k.box('rope', 14, y, 3, 1, 1, 10);
    }
    k.box('red', 1, 11, 1, 2, 1, 2); k.box('pinB', 13, 11, 1, 2, 1, 2);       // post caps in the two corner colours
    k.box('beam', 13, 12, 13, 1, 5, 1); k.box('pinR', 14, 14, 13, 2, 2, 1);   // a pennant on the front right post
  }},
  yard: {h: 10, make(k) {
    k.box('gravel', 1, 0, 1, 14, 1, 14);
    for (let i = 0; i < 4; i++) { const t = i * 5; k.box('beam', t, 0, 0, 1, 4, 1); k.box('beam', t, 0, 15, 1, 4, 1); if (i % 3) { k.box('beam', 0, 0, t, 1, 4, 1); k.box('beam', 15, 0, t, 1, 4, 1); } }   // corners once
    k.box('planks', 0, 2, 0, 16, 1, 1); k.box('planks', 0, 2, 0, 1, 1, 16); k.box('planks', 15, 2, 0, 1, 1, 16);
    k.box('planks', 0, 2, 15, 5, 1, 1); k.box('planks', 11, 2, 15, 5, 1, 1);   // gap at the front
    k.box('beam', 4, 0, 6, 1, 3, 1); k.box('beam', 9, 0, 6, 1, 3, 1); k.box('planksR', 4, 2, 6, 6, 1, 1);   // a hurdle
    k.box('beam', 12, 0, 3, 1, 9, 1); k.box('pinR', 13, 6, 3, 3, 2, 1);                                      // a flag
    k.cyl('straw', 4, 0, 11, 3, 3, 3);                                                                       // a hay bale target
  }},
  // v1.2: the beehive and decor (1x1 except the pond)
  hive: {h: 11, make(k) {
    for (const [x, z] of [[0, 0], [7, 0], [0, 7], [7, 7]]) k.box('beamH', x, 0, z, 1, 2, 1);   // raised stand legs
    k.box('planksD', 0, 2, 0, 8, 1, 8);                                         // table top
    k.cyl('skep', 4, 3, 4, 3.5, 3.5, 2); k.cyl('skep', 4, 5, 4, 3, 3.5, 2); k.cyl('skep', 4, 7, 4, 2.5, 3, 2);
    k.cyl('skep', 4, 9, 4, 1.5, 2.5, 1); k.cyl('strawD', 4, 10, 4, 1, 1.5, 1);
    k.box('planks', 2, 3, 7, 4, 1, 1); k.box('dark', 3, 4, 7, 2, 2, 1);         // landing ledge & entrance
    k.box('leaves', 0, 0, 6, 1, 1, 1); k.box('gold', 0, 1, 6, 1, 1, 1);         // wildflower tuft by the leg
    k.anim.push(['honey', g => { g.box('honey', 2, 5, 7, 4, 1, 1); g.box('honey', 5, 4, 7, 1, 1, 1); }]);
  }},
  // mid-game buildings (2x2 = 16 px each way; ids are the building ids the sim uses)
  quarry: {h: 12, make(k) {   // a rock face with copper and iron flecks, a wooden hoist frame over the pit, a pick and an ore cart
    k.box('gravel', 0, 0, 0, 16, 1, 16);
    k.box('rock', 1, 1, 1, 14, 4, 5); k.box('rock', 2, 5, 1, 11, 3, 4); k.box('rock', 4, 8, 1, 6, 3, 3);   // the rock face, stepped
    for (const [x, y, z, t] of [[3, 3, 6, 'oreCopper'], [9, 2, 6, 'oreCopper'], [12, 3, 6, 'oreCopper'], [6, 3, 6, 'oreIron'], [11, 2, 6, 'oreIron'], [5, 6, 5, 'oreCopper'], [9, 7, 5, 'oreIron'], [6, 9, 4, 'oreCopper']]) k.box(t, x, y, z, 1, 1, 1);
    k.box('dirt', 2, 1, 7, 7, 1, 5);                                                          // the pit floor
    k.box('beamH', 2, 1, 7, 1, 8, 1); k.box('beamH', 8, 1, 7, 1, 8, 1); k.box('beamH', 2, 9, 7, 7, 1, 1);   // hoist posts and crossbeam
    k.box('rope', 5, 5, 7, 1, 4, 1); k.box('planksD', 4, 3, 7, 3, 2, 2);                       // rope and bucket
    k.box('beamH', 13, 1, 6, 1, 5, 1); k.box('iron', 12, 6, 6, 3, 1, 1);                       // a pick leaning on the rock
    k.box('planks', 10, 2, 9, 5, 3, 5); k.box('planksD', 10, 5, 9, 5, 1, 5);                    // the cart
    k.box('rock', 11, 6, 10, 3, 1, 3); k.box('oreCopper', 11, 7, 11, 1, 1, 1); k.box('oreIron', 13, 7, 12, 1, 1, 1);
    k.box('iron', 9, 0, 10, 1, 3, 3); k.box('iron', 15, 0, 10, 1, 3, 3); k.box('beamH', 12, 3, 14, 1, 1, 2);   // wheels and handle
  }},
  mill: {h: 16, make(k) {   // a stone base and plaster top under a brown plank roof, a big water wheel on the front that stands taller than the roof, flour sacks beside it
    k.box('stone', 1, 0, 1, 12, 5, 9); k.box('plaster', 1, 5, 1, 12, 5, 9);
    for (const [x, z] of [[1, 1], [12, 1], [1, 9], [12, 9]]) k.box('beam', x, 5, z, 1, 5, 1);
    k.prismX('plaster', [[1, 10], [10, 10], [5, 14]], 2, 12);
    k.roof('planksD', 'beamH', 0, 14, 0, 10, 10, 14);
    k.box('door', 10, 0, 10, 3, 6, 1); k.box('trim', 9, 0, 10, 1, 7, 1); k.box('trim', 13, 0, 10, 1, 7, 1);
    k.win(4, 6, 10, 3, 3, 1, 's');
    k.box('water', 0, 0, 10, 11, 1, 4);                                                          // the mill race under the wheel
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; k.add('planks', new THREE.BoxGeometry(4 * S8, 1 * S8, 2 * S8).rotateZ(a + Math.PI / 2).translate((5 + Math.cos(a) * 5) * S8, (6.5 + Math.sin(a) * 5) * S8, 12 * S8)); }   // paddles
    for (let i = 0; i < 4; i++) k.add('beamH', new THREE.BoxGeometry(10 * S8, 1 * S8, 1 * S8).rotateZ(i * Math.PI / 4).translate(5 * S8, 6.5 * S8, 12 * S8));   // spokes
    k.box('iron', 4, 5, 11, 2, 3, 2); k.box('beamH', 5, 6, 10, 1, 1, 1);
    k.box('burlap', 11, 0, 11, 4, 3, 3); k.box('burlap', 12, 3, 12, 2, 2, 2); k.box('rope', 12, 3, 12, 2, 1, 2);   // flour sacks
    k.box('burlap', 11, 0, 14, 3, 3, 2); k.box('rope', 11, 3, 14, 3, 1, 2); k.box('white', 14, 0, 14, 2, 1, 2);
  }},
  jamhouse: {h: 18, make(k) {   // a plaster cottage under an orange roof with a striped awning; a table of jars and a copper pot of jam out in front
    k.box('stone', 2, 0, 1, 10, 2, 8); k.box('plaster', 3, 2, 2, 8, 7, 6);
    for (const [x, z] of [[2, 1], [11, 1], [2, 8], [11, 8]]) k.box('beam', x, 2, z, 1, 7, 1);
    k.box('beam', 2, 9, 1, 10, 1, 8);
    k.prismX('plaster', [[2, 10], [8, 10], [5, 14]], 3, 11);
    k.roof('roofO', 'ridgeO', 1, 13, 0, 10, 10, 14);
    k.box('stone', 9, 9, 2, 2, 8, 2); k.box('cobble', 8, 17, 1, 4, 1, 4); k.smoke.push([10, 18, 3]);   // chimney
    k.box('door', 3, 2, 8, 4, 6, 1); k.box('trim', 7, 2, 8, 1, 7, 1); k.box('trim', 3, 8, 8, 4, 1, 1);
    k.win(8, 5, 8, 3, 3, 1, 's');
    k.box('beamH', 2, 1, 10, 1, 7, 1); k.box('beamH', 11, 1, 10, 1, 7, 1); k.rbox('canvasR', 7, 8.5, 9.5, 10, 1, 4, 0.4);   // awning
    k.box('planks', 2, 3, 12, 7, 1, 3); for (const [x, z] of [[2, 12], [8, 12], [2, 14], [8, 14]]) k.box('beamH', x, 0, z, 1, 3, 1);   // the jar table
    for (const [x, z, t] of [[2, 12, 'pinR'], [4, 12, 'honey'], [6, 12, 'lime'], [3, 14, 'pink'], [6, 14, 'pinR']]) { k.box(t, x, 4, z, 2, 3, 2); k.box('gold', x, 7, z, 2, 1, 2); }   // jars with lids
    k.cyl('stone', 13, 0, 13, 3.5, 3.5, 1); k.cyl('copperM', 13, 1, 13, 3, 2.5, 3); k.cyl('copperM', 13, 4, 13, 3.5, 3.3, 1); k.cyl('red', 13, 4.5, 13, 2.5, 2.5, 1);   // hearth and the copper pot of jam
    k.box('beamH', 15, 5, 12, 1, 1, 4);                                                         // a spoon
  }},
  press: {h: 14, make(k) {   // a wooden screw press: a slatted tub under a screw and a bar, a juice bucket, a barrel and bottles
    k.box('planksD', 2, 0, 3, 12, 2, 9);
    k.cyl('planks', 8, 2, 7, 4.5, 4.5, 5); k.cyl('ironL', 8, 3, 7, 4.8, 4.8, 1); k.cyl('ironL', 8, 6, 7, 4.8, 4.8, 1);   // the tub and its hoops
    k.cyl('red', 8, 7, 7, 3.5, 3.5, 1); k.cyl('planksD', 8, 8, 7, 3.8, 3.8, 1);                    // the fruit and the pressing plate
    k.box('beamH', 1, 2, 6, 2, 12, 2); k.box('beamH', 13, 2, 6, 2, 12, 2); k.box('beamH', 1, 12, 6, 14, 2, 2);   // the frame
    k.cyl('ironL', 8, 9, 7, 1, 1, 3); k.box('beamH', 3, 10, 7, 10, 1, 1); k.box('ironL', 7, 12, 7, 2, 1, 1);    // the screw and the bar
    k.cyl('planks', 8, 0, 13, 2, 2, 3); k.cyl('stew', 8, 3, 13, 1.6, 1.6, 1);                      // juice bucket
    k.cyl('planks', 3.5, 0, 12.5, 2.6, 2.6, 5); k.cyl('ironL', 3.5, 1, 12.5, 2.9, 2.9, 1); k.cyl('ironL', 3.5, 3, 12.5, 2.9, 2.9, 1);   // barrel
    for (const [x, t] of [[10, 'pinR'], [13, 'honey']]) { k.box(t, x, 0, 12, 3, 3, 3); k.box('glass', x + 1, 3, 13, 1, 2, 1); k.box('dark', x + 1, 5, 13, 1, 1, 1); }   // bottles
  }},
  loom: {h: 14, make(k) {   // an open shed: a plum roof on four posts over the back half, no walls; the loom frame and three bright yarn baskets stand out in front
    k.box('planks', 1, 0, 1, 14, 1, 14);
    for (const [x, z] of [[1, 1], [14, 1], [1, 8], [14, 8]]) k.box('beamH', x, 1, z, 1, 10, 1);
    k.prismX('planksRH', [[2, 11], [8, 11], [5, 13]], 2, 14);
    k.roof('roofP', 'ridgeP', 0, 16, 0, 10, 11, 14);
    k.box('beamH', 2, 9, 2, 12, 1, 1); for (const [x, t] of [[3, 'pinR'], [5, 'lime'], [7, 'pinB'], [9, 'gold'], [11, 'pink']]) k.box(t, x, 4, 2, 1, 5, 1);   // skeins hang from a rail under the roof
    k.box('beamH', 4, 1, 10, 1, 10, 1); k.box('beamH', 11, 1, 10, 1, 10, 1); k.box('beamH', 4, 10, 10, 8, 1, 1); k.box('beamH', 4, 3, 10, 8, 1, 1);   // loom frame
    k.box('rug', 5, 3, 10, 6, 2, 1); k.box('pinR', 5, 5, 10, 6, 1, 1); k.box('gold', 5, 6, 10, 6, 1, 1);   // woven cloth
    k.box('cream', 5, 7, 10, 6, 3, 1); k.box('beamH', 4, 7, 11, 8, 1, 1); k.box('planksD', 6, 5, 11, 3, 1, 1);
    k.box('planks', 5, 3, 13, 6, 1, 2); for (const [x, z] of [[5, 13], [10, 13]]) k.box('beamH', x, 1, z, 1, 2, 1);   // bench
    for (const [x, t] of [[12, 'pinR'], [1, 'lime'], [13, 'pinB']]) { k.box('wicker', x, 1, x === 1 ? 11 : 12, 3, 2, 3); k.box(t, x, 3, x === 1 ? 11 : 12, 3, 2, 3); }   // baskets of bright yarn
  }},
  wagon: {h: 14, make(k) {   // a market wagon: striped canvas cover, produce crates, a drawbar, an awning on the front
    k.box('planksRH', 2, 3, 5, 12, 3, 6);
    for (const [x, z] of [[3, 11], [9, 11], [3, 4], [9, 4]]) { k.box('beamH', x + 1, 0, z, 4, 6, 1); k.box('beamH', x, 1, z, 6, 4, 1); k.box('iron', x + 2, 2, z, 2, 2, 1); }   // four wheels
    k.prismX('canvasR', [[5, 6], [11, 6], [11, 8], [10, 10], [8, 11], [6, 10], [5, 8]], 2, 9);   // the cover
    crateBox(k, 9, 6, 5, 5, 4, 5, true); crateBox(k, 10, 10, 6, 3, 3, 3, true);                   // crates of produce
    k.box('beamH', 0, 2, 8, 3, 1, 1);                                                             // drawbar
    k.box('beamH', 3, 0, 15, 1, 8, 1); k.box('beamH', 12, 0, 15, 1, 8, 1);                       // awning posts
    k.rbox('canvasR', 7.5, 8, 13.5, 10, 1, 6, 0.33);                                              // the awning
  }},
  // fence: a post, with rails toward the fences next to it (mask: 1 +x, 2 -x, 4 +z, 8 -z; none = rails along x)
  fence: {h: 7, make(k, m = 0) {
    k.box('beamH', 3, 0, 3, 2, 6, 2); k.box('beamH', 3, 6, 3, 2, 1, 2);
    if (!m) m = 3;
    for (const y of [2, 4]) {
      if (m & 1) k.box('planks', 5, y, 3, 3, 1, 2);
      if (m & 2) k.box('planks', 0, y, 3, 3, 1, 2);
      if (m & 4) k.box('planks', 3, y, 5, 2, 1, 3);
      if (m & 8) k.box('planks', 3, y, 0, 2, 1, 3);
    }
  }},
  fpot: {h: 10, make(k) {
    k.cyl('terra', 4, 0, 4, 2.8, 2.8, 1);                                        // saucer
    k.cyl('terra', 4, 1, 4, 2.6, 2.1, 3); k.cyl('terraL', 4, 4, 4, 3.1, 3.1, 1); k.cyl('dirt', 4, 5, 4, 2.4, 2.4, 1);
    k.box('leaves', 2, 6, 2, 4, 1, 4); k.box('leavesM', 3, 7, 3, 2, 1, 2); k.box('leaves', 1, 5, 3, 1, 1, 2); k.box('leaves', 6, 5, 3, 1, 1, 2);   // lush tiered leaves
    k.box('leaves', 2, 7, 3, 1, 1, 1); k.box('pink', 1, 8, 2, 2, 1, 2); k.box('gold', 2, 9, 3, 1, 1, 1);   // tall pink bloom
    k.box('white', 4, 7, 2, 2, 1, 2); k.box('gold', 5, 8, 2, 1, 1, 1);                                     // white bloom
    k.box('pink', 3, 7, 5, 2, 1, 1); k.box('gold', 4, 8, 5, 1, 1, 1);                                      // front bud
  }},
  lamp: {h: 16, make(k) {
    k.box('stone', 2, 0, 2, 4, 1, 4); k.box('iron', 3, 1, 3, 2, 8, 2);   // small base, thin post
    k.box('iron', 2, 9, 2, 4, 1, 4); k.box('iron', 2, 14, 2, 4, 1, 4); k.box('iron', 3, 15, 3, 2, 1, 2);   // plate, cap, finial
    k.anim.push(['lit', g => g.box('lamp', 2, 10, 2, 4, 4, 4)]);
    k.anim.push(['off', g => g.box('lampOff', 2, 10, 2, 4, 4, 4)]);
  }},
  seat: {h: 8, make(k) {
    for (const [x, z] of [[1, 5], [6, 5]]) k.box('beam', x, 0, z, 1, 3, 1);
    for (const x of [1, 6]) k.box('beam', x, 0, 2, 1, 8, 1);                   // back legs run up into the backrest
    k.box('planks', 0, 3, 2, 8, 1, 4); k.box('planks', 0, 5, 2, 8, 1, 1); k.box('planks', 0, 7, 2, 8, 1, 1);
  }},
  pond: {h: 6, make(k) {   // a stone rim of mixed heights with a dirt bank, water with two lily pads (one flowering, one with a frog), reeds with cattail heads
    k.cyl('dirt', 8, 0, 8, 7.4, 7.4, 1, 14);                                                   // the bank under the stones
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, tall = i % 4 === 1; k.rbox('cobble', R(8 + Math.cos(a) * 6.5), tall ? 1.5 : 1, R(8 + Math.sin(a) * 6.5), 3, tall ? 3 : 2, 3, 0, -a); }
    k.anim.push(['water', g => g.cyl('water', 8, 0.5, 8, 6, 6, 1, 12)]);
    k.cyl('leaves', 5, 1, 10, 2, 2, 1); k.cyl('leaves', 10, 1, 6, 2, 2, 1);
    k.box('pink', 4, 2, 9, 2, 1, 2); k.box('white', 5, 3, 10, 1, 1, 1);                          // the flowering pad
    k.box('lime', 9, 2, 6, 2, 1, 2); k.box('white', 9, 3, 6, 1, 1, 1); k.box('dark', 10, 3, 6, 1, 1, 1);   // the frog and its eyes (no Z-fight)
    for (const [x, z, h] of [[12, 3, 4], [13, 4, 3], [2, 12, 4]]) { k.box('leaves', x, 0, z, 1, h, 1); k.box('dirt', x, h, z, 1, 2, 1); }   // reeds with cattail heads
  }},
  // v1.10: arcade cabinets (1x1): lit screen and marquee, a stick and two buttons on the panel, a coin door
  cab_drop: {h: 16, make(k) { cabinet(k, 'cabT', 'gold', 'scrT', 'mqT', 'pinR', 'gold'); }},
  cab_reels: {h: 16, make(k) { cabinet(k, 'cabR', 'cream', 'scrR', 'mqR', 'gold', 'pinB'); }},
  cab_hilo: {h: 16, make(k) { cabinet(k, 'cabP', 'lime', 'scrP', 'mqP', 'pinR', 'gold'); }},
  // v1.10: decor
  gnome: {h: 13, make(k) {
    k.cyl('cobble', 4, 0, 4, 3.2, 3.5, 1);                                                  // stone plinth
    k.box('dark', 2, 1, 3, 4, 1, 3);                                                        // boots
    k.box('pinB', 2, 2, 3, 4, 1, 3); k.box('dark', 2, 3, 3, 4, 1, 3); k.box('gold', 3, 3, 6, 2, 1, 1); k.box('pinB', 2, 4, 3, 4, 1, 3);   // coat, belt, buckle
    k.box('pinB', 1, 3, 4, 1, 2, 2); k.box('pinB', 6, 3, 4, 1, 2, 2); k.box('pink', 1, 2, 4, 1, 1, 2); k.box('pink', 6, 2, 4, 1, 1, 2);   // arms and hands
    k.box('gold', 0, 2, 5, 1, 2, 1); k.box('iron', 0, 4, 5, 1, 1, 1);                       // tiny lantern in hand
    k.box('skin', 2, 5, 3, 4, 3, 3);                                                        // head
    k.box('white', 2, 4, 6, 4, 2, 1); k.box('white', 3, 3, 6, 2, 1, 1); k.box('white', 1, 5, 4, 1, 2, 2); k.box('white', 6, 5, 4, 1, 2, 2);   // bushy beard
    k.box('dark', 2, 6, 6, 1, 1, 1); k.box('dark', 5, 6, 6, 1, 1, 1); k.box('pink', 3, 6, 6, 2, 1, 2);   // eyes and round nose
    k.box('red', 1, 8, 2, 6, 1, 5); k.box('red', 2, 9, 3, 4, 1, 3); k.box('red', 3, 10, 3, 3, 1, 2); k.box('red', 4, 11, 3, 2, 1, 2); k.box('red', 5, 12, 3, 1, 1, 1);   // brimmed tilted pointed hat
  }},
  birdbath: {h: 10, make(k) {
    k.cyl('stone', 4, 0, 4, 3.2, 3.6, 1); k.cyl('marble', 4, 1, 4, 2.2, 2.8, 1);           // stepped foot
    k.cyl('stone', 4, 2, 4, 1.1, 1.5, 3);                                                   // stem
    k.cyl('marble', 4, 5, 4, 3.6, 1.6, 1.5);                                                // sculpted bowl
    // hollow stone rim ring around visible blue water
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; k.rbox('marbleL', 4 + Math.cos(a) * 3.1, 7, 4 + Math.sin(a) * 3.1, 1.1, 1, 1.9, 0, -a); }
    k.cyl('water', 4, 6.2, 4, 2.8, 2.8, 0.85);                                              // visible blue water inside the rim
    k.box('pinB', 5, 7.5, 3, 2, 1, 1); k.box('white', 5, 8.5, 3, 1, 1, 1); k.box('gold', 7, 7.5, 3, 1, 1, 1); k.box('pinB', 4, 8, 3, 1, 1, 1);   // blue bird with tail & beak
  }},
  sundial: {h: 10, make(k) {   // two stone steps, a marble drum under a shaped octagon face, a copper gnomon (a triangle, with a gold tip) and flower tufts in the corners
    k.box('stone', 0, 0, 0, 8, 1, 8); k.box('cobble', 1, 1, 1, 6, 1, 6);
    k.cyl('marble', 4, 2, 4, 3.8, 3.8, 2);
    k.add('dial', octagon(4, 4.02, 4, 3.8));   // the face
    k.prismX('copperM', [[4, 4], [7, 4], [4, 8]], 3, 5); k.box('gold', 4, 8, 3, 2, 1, 1);   // the gnomon: a wedge that points at the pole
    for (const [x, z, t] of [[0, 0, 'pink'], [7, 0, 'white'], [0, 7, 'white'], [7, 7, 'pink']]) { k.box('leaves', x, 1, z, 1, 1, 1); k.box(t, x, 2, z, 1, 1, 1); }
  }},
  topiary: {h: 14, make(k) {
    k.cyl('terra', 4, 0, 4, 2.5, 2, 3); k.cyl('terraL', 4, 3, 4, 3, 3, 1);                // pot
    k.box('bark', 3, 4, 3, 2, 2, 2);                                                       // trunk
    k.cyl('leavesM', 4, 6, 4, 2.5, 3, 1); k.cyl('leavesM', 4, 7, 4, 3.5, 3.5, 3); k.cyl('leavesM', 4, 10, 4, 2.5, 3.5, 1); k.cyl('leavesM', 4, 11, 4, 1.5, 2.5, 1);   // a clipped ball
    k.box('pink', 5, 8, 7, 1, 1, 1); k.box('white', 2, 9, 7, 1, 1, 1); k.box('gold', 6, 11, 6, 1, 1, 1);   // a few blossoms
  }},
  arch: {h: 14, make(k) {   // a flower arch, 2 wide x 1 deep
    for (const x of [1, 13]) { k.box('trim', x, 0, 3, 2, 9, 2); k.box('leaves', x - 1, 1, 2, 4, 3, 4); k.box('leaves', x, 5, 2, 2, 3, 4); }   // posts wrapped in leaves
    for (const [x, y, w] of [[1, 9, 3], [12, 9, 3], [2, 10, 4], [10, 10, 4], [4, 11, 8], [6, 12, 4]]) { k.box('trim', x, y, 3, w, 1, 2); }   // the curve
    for (const [x, y, w] of [[0, 9, 4], [12, 9, 4], [3, 10, 3], [10, 10, 3], [5, 11, 6]]) k.box('leaves', x, y, 2, w, 1, 4);
    for (const [x, y, z, t] of [[0, 3, 5, 'pink'], [2, 6, 2, 'white'], [14, 4, 2, 'pink'], [15, 7, 5, 'gold'], [3, 10, 6, 'white'], [11, 10, 2, 'pink'], [7, 12, 6, 'gold'], [5, 11, 2, 'pink'], [9, 11, 6, 'white']]) k.box(t, x, y, z, 1, 1, 1);
  }},
  statue: {h: 13, make(k) { catStatue(k, 0, 0, 0, 'marble', 'marbleL', 'stone'); }},
  fountain: {h: 16, make(k) { fountainOf(k, 'marble'); }},
  windmill: {h: 22, make(k) { windmillOf(k, 'plaster'); }},
  // landmarks (data.js LANDMARKS): the gilded versions and three new pieces
  gold_cat: {h: 13, make(k) { catStatue(k, 0, 0, 0, 'goldM', 'gold', 'stone'); }},
  gold_fountain: {h: 16, make(k) { fountainOf(k, 'goldM'); }},
  gold_windmill: {h: 22, make(k) { windmillOf(k, 'goldM'); }},
  scarecrow: {h: 21, make(k) {   // classic T-pose scarecrow: stone foot, stake + crossbar, patched blue shirt with outstretched straw sleeves, burlap head, wide straw hat + perched crow
    k.box('stone', 2, 0, 2, 4, 1, 4); k.box('beamH', 3, 1, 3, 2, 10, 2);                   // foot and vertical stake
    k.box('beamH', -1, 9, 3, 10, 1, 1);                                                     // horizontal crossbar
    k.box('straw', 2, 4, 2, 4, 1, 3);                                                       // straw hem peeking under shirt
    k.box('pinB', 2, 5, 2, 4, 6, 3); k.box('red', 3, 7, 5, 2, 2, 1); k.box('rope', 2, 6, 2, 4, 1, 3);   // shirt, red patch, rope belt
    k.box('pinB', 0, 8, 3, 2, 2, 2); k.box('pinB', 6, 8, 3, 2, 2, 2);                       // outstretched sleeves
    k.box('straw', -2, 8, 3, 2, 2, 2); k.box('straw', 8, 8, 3, 2, 2, 2);                    // straw tufts at the cuffs
    k.box('burlap', 1, 11, 1, 6, 5, 5); k.box('dark', 2, 13, 6, 1, 1, 1); k.box('dark', 5, 13, 6, 1, 1, 1); k.box('pink', 3, 12, 6, 2, 1, 1);   // sack head, eyes, nose
    k.box('dark', 2, 11, 6, 4, 1, 1);                                                       // stitched mouth
    k.box('gold', -1, 16, -1, 10, 1, 9); k.box('red', 2, 17, 2, 4, 1, 4); k.box('goldM', 2, 18, 2, 4, 2, 4);   // wide hat: brim, red band, crown
    k.box('dark', 6, 17, 1, 2, 2, 2); k.box('gold', 7, 17, 3, 1, 1, 1);                     // tiny crow perched on the brim
  }},
  clocktower: {h: 30, make(k) {   // stepped stone base with arched door, stone-framed lower shaft, full 6x6 clock faces on all 4 sides, overhanging cornice, blue pyramid roof & gold spire
    k.box('stone', 0, 0, 0, 8, 3, 8); k.box('cobble', 0, 3, 0, 8, 1, 8);                    // stepped stone base
    k.box('door', 3, 0, 7, 2, 3, 2); k.box('trim', 2, 0, 7, 1, 3, 2); k.box('trim', 5, 0, 7, 1, 3, 2);   // small arched door at the base
    k.box('plaster', 1, 4, 1, 6, 16, 6);
    for (const [x, z] of [[1, 1], [6, 1], [1, 6], [6, 6]]) k.box('stone', x, 4, z, 1, 7, 1);   // corner stone pilasters on lower shaft
    k.box('trim', 0, 11, 0, 8, 1, 8); k.box('trim', 0, 18, 0, 8, 1, 8);                     // projecting belt course & belfry cornice framing the 6x6 clock faces
    k.box('clockF', 1, 12, 7, 6, 6, 1); k.box('clockF', 1, 12, 0, 6, 6, 1); k.box('clockF', 7, 12, 1, 1, 6, 6); k.box('clockF', 0, 12, 1, 1, 6, 6);   // full 6x6 clock faces (matches clockF tile)
    k.box('roofB', 0, 19, 0, 8, 1, 8);                                                      // wide overhanging eaves
    k.cyl('roofB', 4, 20, 4, 0.8, 5.4, 5); k.box('goldM', 3, 25, 3, 2, 2, 2); k.box('gold', 3.5, 27, 3.5, 1, 2, 1);   // spire & finial
  }},
  monument: {h: 29, make(k) {   // three stone steps with linked gold corner posts & braziers, stepped marble pedestal, ornate capital & gold cat
    k.box('stone', 1, 0, 1, 14, 1, 14); k.box('stone', 2, 1, 2, 12, 1, 12); k.box('cobble', 3, 2, 3, 10, 1, 10);
    for (const [x, z] of [[2, 2], [12, 2], [2, 12], [12, 12]]) { k.box('goldM', x, 2, z, 2, 3, 2); k.box('gold', x, 5, z, 2, 1, 2); }   // corner posts with gold caps
    k.box('gold', 4, 4, 2, 8, 1, 1); k.box('gold', 4, 4, 13, 8, 1, 1); k.box('gold', 2, 4, 4, 1, 1, 8); k.box('gold', 13, 4, 4, 1, 1, 8);   // golden railings
    k.box('marbleL', 4, 3, 4, 8, 2, 8); k.box('marble', 5, 5, 5, 6, 2, 6);                 // stepped pedestal base
    k.box('marble', 6, 7, 6, 4, 9, 4);                                                      // main shaft
    k.box('marbleL', 5, 16, 5, 6, 1, 6); k.box('gold', 4, 17, 4, 8, 1, 8);                 // ornate capital
    catStatue(k, 4, 15, 4, 'goldM', 'gold', 'goldM', true);
  }},
  gazebo: {h: 20, make(k) {   // open sides: deck, six posts, a low rail, a stepped pagoda roof
    k.box('planks', 1, 0, 1, 14, 1, 14); k.box('planksD', 6, 0, 15, 4, 1, 1);
    for (const [x, z] of [[1, 1], [13, 1], [1, 13], [13, 13], [1, 7], [13, 7]]) { k.box('trimH', x, 1, z, 2, 9, 2); }
    for (const y of [3, 6]) { k.box('trimH', 1, y, 1, 14, 1, 1); k.box('trimH', 1, y, 14, 4, 1, 1); k.box('trimH', 11, y, 14, 4, 1, 1); k.box('trimH', 1, y, 1, 1, 1, 14); k.box('trimH', 14, y, 1, 1, 1, 14); }
    k.box('beamH', 1, 10, 1, 14, 1, 2); k.box('beamH', 1, 10, 13, 14, 1, 2); k.box('beamH', 1, 10, 3, 2, 1, 10); k.box('beamH', 13, 10, 3, 2, 1, 10);
    k.cyl('roofB', 8, 11, 8, 7.5, 9, 2); k.cyl('roofB', 8, 13, 8, 5, 7, 2); k.cyl('roofB', 8, 15, 8, 2.5, 5, 2); k.cyl('gold', 8, 17, 8, 0.7, 1, 2);
    k.box('planks', 5, 1, 5, 6, 3, 6); k.box('leaves', 6, 4, 6, 4, 1, 4); k.box('flowers', 6, 5, 6, 4, 1, 4);                 // a table with a flower bowl (no Z-fight)
  }},
  // natural features: one cell, models by stage
  tree0: {h: 3, make(k) { k.cyl('bark', 4, 0, 4, 2, 2, 2); k.cyl('planks', 4, 2, 4, 2, 2, 1); }},
  tree1: {h: 6, make(k) { k.box('bark', 3, 0, 3, 2, 3, 2); k.box('leaves', 2, 3, 2, 4, 3, 4); }},
  tree2: {h: 12, make(k) { k.box('bark', 3, 0, 3, 2, 5, 2); k.box('leaves', 1, 4, 1, 6, 5, 6); k.box('leaves', 2, 9, 2, 4, 3, 4); }},
  tree3: {h: 19, make(k) {
    k.box('bark', 3, 0, 3, 2, 7, 2); k.box('bark', 2, 0, 2, 4, 1, 4);
    k.box('leaves', -1, 6, -1, 10, 6, 10); k.box('leaves', 1, 12, 1, 6, 4, 6); k.box('leaves', 2, 16, 2, 4, 3, 4);
  }},
  rock0: {h: 2, make(k) { k.box('rock', 1, 0, 2, 3, 2, 2); k.box('rock', 4, 0, 4, 2, 1, 3); k.box('rock', 2, 0, 5, 2, 1, 2); }},
  rock1: {h: 7, make(k) {
    k.box('rock', 1, 0, 1, 6, 4, 6); k.box('rock', 2, 4, 2, 4, 2, 4); k.box('rock', 5, 0, 0, 3, 3, 3); k.box('rock', 3, 6, 3, 2, 1, 2);
  }},
};
function catStatue(k, ox, oy, oz, M, ML, PL, bare) {   // a marble cat sitting on a two-step plinth: haunches, an upright chest, collar, front legs, framed face with muzzle/ears, curling tail
  const b = (t, x, y, z, w, h, d) => k.box(t, x + ox, y + oy, z + oz, w, h, d);   // M the body, ML its light parts, PL the plinth steps (bare: no plinth, the cat sits at oy + 3)
  if (!bare) { b(PL, 0, 0, 0, 8, 1, 8); b(PL, 1, 1, 1, 6, 1, 6); b(M, 1, 2, 1, 6, 1, 6); }   // plinth
  b(M, 2, 3, 1, 4, 3, 4);                                                       // haunches
  b(M, 3, 3, 4, 2, 5, 2); b(ML, 3, 3, 6, 2, 3, 1);                              // chest and lighter bib
  b('red', 2, 7, 3, 4, 1, 3); b('gold', 3, 6, 6, 2, 1, 1);                      // collar and small bell
  b(ML, 2, 3, 5, 1, 3, 1); b(ML, 5, 3, 5, 1, 3, 1); b(M, 2, 3, 6, 1, 1, 1); b(M, 5, 3, 6, 1, 1, 1);   // front legs and paws
  b(M, 2, 8, 3, 4, 3, 4); b(ML, 3, 8, 6, 2, 1, 2);                              // head and subtle muzzle
  b(M, 2, 11, 4, 1, 2, 2); b(M, 5, 11, 4, 1, 2, 2); b('pink', 2, 11, 6, 1, 1, 1); b('pink', 5, 11, 6, 1, 1, 1);   // pointed ears, pink in front
  b('dark', 2, 9, 6.4, 1, 1, 1); b('dark', 5, 9, 6.4, 1, 1, 1); b('pink', 3, 9, 7, 2, 1, 1);   // recessed eyes and nose
  b(M, 6, 3, 1, 1, 1, 4); b(M, 6, 4, 1, 1, 3, 1); b(ML, 6, 7, 1, 1, 1, 1);     // tail along the side, then up
}
function fountainOf(k, M) {   // M = the stone of the pedestal and bowl
  for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; k.rbox('cobble', 8 + Math.cos(a) * 6.6, 1.5, 8 + Math.sin(a) * 6.6, 2, 3, 3.4, 0, -a); }   // the basin wall
  k.cyl('cobble', 8, 0, 8, 6, 6, 1); k.cyl('water', 8, 1, 8, 6, 6, 1);
  k.cyl(M, 8, 2, 8, 2.5, 3, 3);                                                    // pedestal
  k.cyl(M, 8, 5, 8, 5, 2.5, 1); k.cyl('water', 8, 6, 8, 4, 4, 1);                  // upper bowl and its water
  k.cyl(M, 8, 7, 8, 1, 1.5, 3); k.box('white', 7, 10, 7, 2, 1, 2); k.box('spray', 7, 11, 7, 2, 2, 2);   // spout and the jet
  for (const [x, z] of [[3, 7], [12, 7], [7, 3], [7, 12]]) k.box('spray', x, 2, z, 1, 3, 1);   // water falling from the bowl
}
function windmillOf(k, T) {   // T = the tower
  k.cyl('cobble', 8, 0, 8, 7, 7.2, 1);                                                    // stone base lip
  k.cyl('stone', 8, 1, 8, 6.5, 6.5, 2);                                                   // foundation
  k.cyl(T, 8, 3, 8, 4.5, 5.5, 10);                                                        // tower
  k.cyl('roofR', 8, 13, 8, 1, 5.8, 5); k.cyl('gold', 8, 18, 8, 0.7, 1.1, 1.5);            // cap and finial
  k.box('door', 6, 3, 12, 4, 6, 2); k.box('trim', 5, 3, 12, 1, 7, 2); k.box('trim', 10, 3, 12, 1, 7, 2); k.box('trim', 6, 9, 12, 4, 1, 2);
  k.win(6, 10, 12, 3, 4, 2, 's'); k.box('trim', 5, 9, 12, 5, 1, 2);
  k.box('beam', 7, 13, 9, 2, 2, 7);                                                       // the axle: from inside the cap (z 9) out into the hub (z 16)
  k.anim.push(['sails', g => {   // built round the hub (0, 0), the mesh sits on the hub and turns
    g.hub = [8, 14, 15];
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      g.add('beam', new THREE.BoxGeometry(1 * S8, 9 * S8, 1 * S8).translate(0, 5.5 * S8, 0).rotateZ(a));
      g.add('sail', new THREE.BoxGeometry(3 * S8, 6 * S8, 1 * S8).translate(2 * S8, 5 * S8, 0).rotateZ(a));
      g.add('beamH', new THREE.BoxGeometry(3 * S8, 0.7 * S8, 1.2 * S8).translate(2 * S8, 8 * S8, 0).rotateZ(a));   // top sail spar
    }
    g.add('beam', new THREE.BoxGeometry(2 * S8, 2 * S8, 4 * S8).translate(0, 0, -1.5 * S8));   // hub with a shaft running back into the cap (z 12.5-16.5)
  }]);
}
function octagon(cx, y, cz, r) {   // a flat 8-sided disc facing up, flat edges toward the axes (the sundial face)
  const pos = [], P = i => { const a = Math.PI / 8 + i * Math.PI / 4; return [(cx + Math.cos(a) * r) * S8, y * S8, (cz + Math.sin(a) * r) * S8]; };
  for (let i = 0; i < 8; i++) pos.push(cx * S8, y * S8, cz * S8, ...P(i + 1), ...P(i));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
}
function cabinet(k, body, trim, scr, mq, stick, btn) {   // one arcade cabinet, 6 px wide, 16 tall; the screen and marquee glow
  k.box(body, 1, 0, 1, 6, 6, 6);                                  // lower cabinet
  k.box('coinD', 2, 1, 7, 4, 3, 1); k.box(trim, 1, 0, 7, 6, 1, 1);   // coin door and a kick plate
  k.box(body, 1, 6, 1, 6, 1, 7);                                  // control deck, 1 px out front
  k.box('iron', 2, 7, 6, 1, 2, 1); k.box(stick, 2, 9, 6, 1, 1, 1);   // stick and ball
  k.box(btn, 4, 7, 6, 1, 1, 1); k.box(stick, 5, 7, 7, 1, 1, 1);     // two buttons
  k.box(body, 1, 7, 1, 6, 7, 5);                                  // upper cabinet
  k.ed = [0, 1]; k.box(scr, 2, 8, 6, 4, 5, 1);                    // the screen, in a dark bezel drawn into the tile (it gives light)
  k.ed = 'h'; k.box(mq, 1, 14, 1, 6, 2, 6); k.ed = null;          // the marquee (lit on every side)
  k.glow([4, 10.5, 7], [0, 1], {r: 0.42, s: 0.5, col: scr === 'scrT' ? [0.5, 0.95, 0.85] : scr === 'scrR' ? [1, 0.8, 0.45] : [0.72, 0.6, 1], spill: [0.7, 0.26]});
  k.box(trim, 0, 3, 2, 1, 1, 4); k.box(trim, 7, 3, 2, 1, 1, 4); k.box(trim, 0, 10, 2, 1, 1, 3); k.box(trim, 7, 10, 2, 1, 1, 3);   // side stripes
}
// Trees and rocks as one merged mesh. The farm draws them as sprites now (trees16); only the battle arena still uses these models.
// list: [{k: 'tree' | 'rock', stage, x, z, j}] with x, z the cell. Returns a Group.
export function buildFeatures(list) {
  const k = new Kit(); k.noAO = true;
  for (const f of list) {
    const def = MODELS[f.k + f.stage]; if (!def) continue;
    const ox = f.x, oz = f.z, j = f.j || 0;   // j: a little offset inside the cell (whole pixels) so a grove isn't a grid
    k.seed = (f.x * 7 + f.z * 13) & 255;
    k.xf = geo => geo.translate(ox + R(j * 0.8) * S8, 0, oz + R(((j * 7) % 5 - 2) * 0.32) * S8);
    def.make(k);
  }
  k.xf = null; return k.build({ao: 'ground'});
}
function crateBox(k, x, y, z, w, h, d, open) {   // a slatted crate with dark corner posts; open ones show crops on top
  const bh = open ? h - 2 : h - 1;
  k.box('planks', x + 1, y, z + 1, w - 2, bh, d - 2);
  for (const [px, pz] of [[x, z], [x + w - 1, z], [x, z + d - 1], [x + w - 1, z + d - 1]]) k.box('planksD', px, y, pz, 1, h, 1);
  if (open) {
    k.box('planksD', x + 1, y + h - 2, z, w - 2, 2, 1); k.box('planksD', x + 1, y + h - 2, z + d - 1, w - 2, 2, 1);
    k.box('planksD', x, y + h - 2, z + 1, 1, 2, d - 2); k.box('planksD', x + w - 1, y + h - 2, z + 1, 1, 2, d - 2);
    k.box('produce', x + 1, y + h - 2, z + 1, w - 2, 1, d - 2);
  } else k.box('planksD', x + 1, y + h - 1, z + 1, w - 2, 1, d - 2);
  k.box('planksD', x + 1, y + R(h * 0.45), z + d - 1, w - 2, 1, 1);   // a slat across the front
}
const FLAME_FRAMES = [[2, 1, 2], [1, 2, 1], [2, 2, 1]];   // flame tongue heights in pixels per frame (cauldron: first two; pot: yellow core, the orange layer is one pixel taller)
export const modelHeight = kind => (MODELS[kind] ? MODELS[kind].h : 8) / 8;

// The model for a building (or a ghost of one); `mask` is only for fences (which sides join). Returns a Group with userData.anim = {name: mesh}.
// Each model gets its own occlusion volume, built once per kind.
const VOLS = new Map(); let made = 0;
export function buildModel(kind, mask = 0, seed) {
  const def = MODELS[kind]; if (!def) return new THREE.Group();
  const k = new Kit(seed === undefined ? (kind === 'fence' ? 0 : ++made) : seed); def.make(k, mask);
  const key = kind + ':' + mask; let vol = VOLS.get(key); if (vol === undefined) VOLS.set(key, vol = makeVolume(k.solids));
  const grp = k.build({ao: vol}); grp.userData.anim = {}; grp.userData.lights = k.lights; grp.userData.emits = k.emits; grp.userData.smoke = k.smoke;   // light faces, halos and chimney tops, for the view's warm-light pass
  for (const [name, fn] of k.anim) {
    const a = new Kit(k.seed); a.n = k.n; a.noAO = true; fn(a); k.n = a.n; const m = a.build({ao: null}).children[0];
    if (a.hub) { m.position.set(a.hub[0] * S8, a.hub[1] * S8, a.hub[2] * S8); m.frustumCulled = false; m.onBeforeRender = function () { this.rotation.z = -WIND.time.value * 0.45; }; }   // sails turn slowly on the game's clock (the wind clock): deterministic in ?test, stopped when the game is paused
    if (/\d$/.test(name)) m.visible = false;   // the extra flame frames: the view shows them one at a time
    if (/^(fire|ember)/.test(name)) m.layers.enable(2);   // fire and embers glow: they are drawn again in the glow pass, over the night tint (only visible frames cost; by day that pass is off)
    if (a.emits.length && !a.hub) k.emits.push(...a.emits);   // a lit part that is its own mesh (the lamp's bulb)
    grp.add(m); grp.userData.anim[name] = m;
  }
  return grp;
}
// Lanterns on the cliff sides: scenery hung from a bracket on the wall of the top (dirt) layer, one merged mesh (the wall's own pixels, 8 px per cell).
// list: [{x, z, dir}] = a point on the wall in world cells and the way out ('s' +z, 'n' -z, 'e' +x, 'w' -x). Returns {grp, emits, lamps}: the mesh, the light faces of
// the lantern glass (emissive, like Kit.emits) and each bulb's world px position and outward direction (for the glows).
export const LIGHT_OFF = 0.016;   // the emissive faces sit this far (world units, a seventh of a pixel) in front of the glass they light
function lanternAt(k, X, Z, dir, lamps) {
  const ox = dir === 'e' ? 1 : dir === 'w' ? -1 : 0, oz = dir === 's' ? 1 : dir === 'n' ? -1 : 0, ax = oz !== 0;   // ax: the wall runs along x
  const b = (tex, u0, a, v0, L, y, h) => {   // a box: u0..u0+a along the wall, v0..v0+L out from it, y..y+h
    const xs = ax ? [X + u0, a] : [ox > 0 ? X + v0 : X - v0 - L, L], zs = ax ? [oz > 0 ? Z + v0 : Z - v0 - L, L] : [Z + u0, a];
    k.box(tex, xs[0], y, zs[0], xs[1], h, zs[1]);
  };
  b('beamH', -1, 3, 0, 1, -8, 7);   // the plate on the wall
  b('beamH', 0, 1, 1, 5, -3, 1);    // the arm
  const P = (u, v) => ax ? [X + u, Z + oz * v] : [X + ox * v, Z + u];
  const [bx, bz] = P(0.5, 5.5), n0 = k.parts.length;
  b('iron', 0, 1, 5, 1, -5, 2);     // the chain
  b('iron', -1, 3, 4, 3, -6, 1); k.ed = 'h'; b('lantern', -1, 3, 4, 3, -10, 4); k.ed = null; b('iron', -1, 3, 4, 3, -11, 1);   // cap, glass (emissive), foot
  lamps.push([bx, -8, bz, ox, oz]);
  const pv = [bx * S8, -3 * S8, bz * S8, 1];   // the hook: the top of the chain, under the arm end. The chain, cap, glass and foot swing about it.
  for (const g of k.parts.slice(n0)) { const n = g.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set(pv, i * 4); g.setAttribute('aPv', new THREE.BufferAttribute(a, 4)); }
  const e = k.emits[k.emits.length - 1], m = e.pos.length / 3, ea = new Float32Array(m * 4); for (let i = 0; i < m; i++) ea.set(pv, i * 4); e.pv = ea;   // the glass's light faces swing with it
}
export function buildLanterns(list) {
  const k = new Kit(3), lamps = []; k.noAO = true;
  for (const q of list) lanternAt(k, Math.round(q.x * 8), Math.round(q.z * 8), q.dir, lamps);
  for (const g of k.parts) if (!g.attributes.aPv) g.setAttribute('aPv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4), 4));   // the wall plates and arms stay still: no flag
  return {grp: k.build({ao: null, sway: true}), emits: k.emits, lamps};
}
// Wooden scaffold around a construction site: poles, planks and a brace, plus a patch of dug-up dirt.
export function buildScaffold(fw, fd, kind) {
  const W = fw * 8, D = fd * 8, H = Math.max(6, (MODELS[kind] ? MODELS[kind].h : 8) + 1), k = new Kit(); k.noAO = true;
  k.box('dirt', 1, 0, 1, W - 2, 1, D - 2);
  for (const [x, z] of [[0, 0], [W - 1, 0], [0, D - 1], [W - 1, D - 1]]) k.box('beam', x, 0, z, 1, H, 1);
  for (const y of [R(H * 0.45), H - 1]) { k.box('planks', 0, y, D - 1, W, 1, 1); k.box('planks', 0, y, 0, W, 1, 1); k.box('planks', 0, y, 0, 1, 1, D); k.box('planks', W - 1, y, 0, 1, 1, D); }
  const hb = H * 0.45, L = Math.hypot(W - 1, hb);   // a diagonal brace across the front
  k.add('beam', new THREE.BoxGeometry(L * S8, S8, S8).rotateZ(Math.atan2(hb, W - 1)).translate(W / 2 * S8, (hb / 2 + 1) * S8, (D - 0.5) * S8));
  return k.build({ao: 'ground'});
}
export function setOpacity(grp, op, tint) {
  grp.traverse(o => {
    if (!o.isMesh) return;
    const m = o.material;
    if (o.userData.sh) { m.opacity = o.userData.sh * op; return; }   // a soft shadow stays see-through, it only fades with its model
    m.transparent = op < 1; m.opacity = op; m.depthWrite = op >= 1; if (tint) m.color.set(tint);
  });
}
export function setClip(grp, plane) {
  grp.traverse(o => { if (o.isMesh) { o.material.clippingPlanes = plane ? [plane] : null; o.material.side = plane ? THREE.DoubleSide : THREE.FrontSide; o.material.needsUpdate = true; } });
}
export function disposeModel(grp) { grp.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); }
// Grounded 3D forage spots on open grass (coin, berry, dew, xp): built with Kit so they match the world's pixel scale, lighting & ground AO.
const SPOT_CACHE = new Map();
export function buildForageSpot(kind) {
  let cached = SPOT_CACHE.get(kind);
  if (!cached) {
    const k = new Kit(); k.noAO = true;
    const addBox = (tex, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const g = new THREE.BoxGeometry(w * S8, h * S8, d * S8);
      if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz);
      g.translate(x * S8, y * S8, z * S8);
      k.add(tex, g);
    };
    const addCyl = (tex, rt, rb, h, x, y, z, rx = 0, ry = 0, rz = 0, seg = 8) => {
      const g = new THREE.CylinderGeometry(rt * S8, rb * S8, h * S8, seg);
      if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz);
      g.translate(x * S8, y * S8, z * S8);
      k.add(tex, g);
    };
    if (kind === 'coin') {
      // Grounded dirt mound + pebble + 3 half-buried tilted gold coins
      k.box('dirt', -2.4, 0, -2.1, 4.8, 0.9, 4.2);
      k.box('dirt', -1.7, 0.9, -1.5, 3.4, 0.7, 3.0);
      addBox('rock', 1.3, 1.0, 1.2, -2.2, 0.5, 1.1, 0, 0.4, 0);
      addCyl('goldM', 1.25, 1.25, 0.45, -0.2, 1.75, -0.1, 1.22, 0.25, 0.18);
      addCyl('goldM', 1.05, 1.05, 0.42, 1.3, 1.35, 0.5, 0.95, -0.5, -0.35);
      addCyl('goldM', 1.0, 1.0, 0.4, -1.0, 1.1, -0.9, 0.45, 0.3, 0.45);
    } else if (kind === 'berry') {
      // Grounded wild berry bramble tuft: overlapping dark/bright leaves + 5 plump 3D berries
      k.box('leavesM', -2.0, 0, -1.8, 4.0, 0.8, 3.6);
      for (let i = 0; i < 5; i++) {
        const a = i * 1.256 + 0.2;
        addBox(i % 2 ? 'leaves' : 'leavesM', 2.4, 0.55, 1.6, Math.cos(a) * 1.4, 1.1 + (i % 2) * 0.25, Math.sin(a) * 1.4, 0, -a, 0.38);
      }
      addBox('leaves', 2.2, 1.1, 2.2, 0, 1.25, 0, 0, 0.6, 0);
      addBox('berryR', 1.15, 1.15, 1.15, -0.7, 2.05, 0.4, 0.2, 0.4, 0.15);
      addBox('berryR', 1.05, 1.05, 1.05, 0.75, 1.95, -0.35, -0.15, 0.2, -0.2);
      addBox('berryR', 1.0, 1.0, 1.0, 0.15, 2.35, 0.1, 0.1, 0.7, 0.1);
      addBox('berryR', 0.95, 0.95, 0.95, -1.1, 1.45, -0.8, 0.2, 0.1, 0.3);
      addBox('berryR', 0.95, 0.95, 0.95, 1.05, 1.4, 0.85, -0.2, 0.5, 0.1);
    } else if (kind === 'dew') {
      // Grounded wide clover/lily leaf pad + glossy 3D raindrop + 2 side droplets
      k.box('leavesM', -1.5, 0, -1.5, 3.0, 0.55, 3.0);
      addBox('leaves', 3.4, 0.5, 2.6, -0.8, 0.65, -0.5, 0.12, 0.35, -0.1);
      addBox('leaves', 3.2, 0.5, 2.5, 0.9, 0.65, 0.6, -0.1, -0.45, 0.12);
      addBox('leavesM', 2.8, 0.45, 2.4, 0.4, 0.6, -1.0, 0.14, 1.1, -0.08);
      addCyl('water', 1.25, 1.55, 1.15, 0, 1.4, 0, 0, 0, 0, 8);
      addCyl('dewB', 0.55, 1.2, 0.75, 0, 2.3, 0, 0, 0, 0, 8);
      addBox('frameW', 0.45, 0.45, 0.45, -0.35, 2.25, 0.45, 0, 0.4, 0);
      addBox('dewB', 0.65, 0.55, 0.65, 1.4, 1.05, 0.9, 0, 0.3, 0);
      addBox('dewB', 0.55, 0.5, 0.55, -1.35, 1.0, -0.85, 0, 0.6, 0);
    } else {
      // Wild glowing sprout: rich dirt clod + sturdy curved stem + 2 bright tilted leaves + golden bud
      k.box('dirt', -1.9, 0, -1.9, 3.8, 0.85, 3.8);
      k.box('dirt', -1.2, 0.85, -1.2, 2.4, 0.55, 2.4);
      addBox('leaves', 0.95, 2.2, 0.95, 0, 2.1, 0, 0, 0.2, 0.08);
      addBox('sproutG', 2.5, 0.55, 1.55, -1.3, 3.15, 0.1, 0.12, 0.2, 0.42);
      addBox('sproutG', 2.4, 0.55, 1.5, 1.3, 3.1, -0.1, -0.1, -0.25, -0.42);
      addBox('goldM', 0.85, 0.95, 0.85, 0, 3.45, 0, 0, 0.78, 0);
    }
    cached = k.build({ao: 'ground'});
    SPOT_CACHE.set(kind, cached);
  }
  return cached.clone();
}
// what the model textures cost: atlas + colour table + the volumes built so far (bytes), for ?stats
export function modelStats() { const a = atlas(); let v = 0; for (const x of VOLS.values()) if (x) v += x.bytes; return {atlas: a.bytes, volumes: v, volumeCount: VOLS.size, tiles: Object.keys(TILES).length, colours: PALX.length}; }
