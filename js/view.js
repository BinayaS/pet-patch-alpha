// Three.js 3D view of the farm, drawn like the "Sprite scenes" artifact: a perspective camera looking down at a
// steep angle, unlit pixel textures and camera-facing sprites with soft round shadows. The land is a grid of 10x10 chunks.
// The camera eases toward where you steer it, so panning, turning and zooming are smooth. Reads the model; never changes it.
import {CHUNK, DAY, HIVE, BUILDINGS, CROPS, PETS, FARMER, HATCH_TIME, RECIPES, ITEMS, SKILLS, LANDS, BUSHES, FLOWERS, EXPEDITIONS, CRITTERS, nightness, cropStage, produceArt, toolArt, EGG_COL, ICON, GRADES, MUTATION_ORDER, GH_CX, GH_GRID} from './data.js';
import {cropById, buyableChunks, ownsChunk, ghBuyable, ghOwns, ghBounds, chunkLand, chunkLock, bounds, tileAt, plotAt, plots, recipeCount, buildingAt, footprint, landOf, needLack, featTiles, featStage, isStation, crittersOf, isUnlocked, zoneRect} from './sim.js';
import {measure, drawText} from './font.js';
import {t as txt} from './text.js';
import {CLIFF, CLIFF_W, cliffAtlas, cliffLayerCanvas, vegAtlas, VW, VH, VB, tree as vegTree, bush as vegBush, crossed as vegCrossed, rock as vegRock, smallCard as vegSmall, REG, ivy as vegIvy, edgeTuft as vegTuft} from './veg.js';
import {buildModel, buildScaffold, buildLanterns, emitAtlas, LIGHT_OFF, modelHeight, setOpacity, setClip, disposeModel, WIND, WIND_GLSL, LANTERN, SWING_GLSL} from './models.js';

// THE PIXEL RULE (CLAUDE.md, Rule 1: crisp, consistent pixels): art pixels come in a fixed set of sizes, nothing in between.
//   PX   = 1/8 of a grid cell: world art (a ground tile is 8x8 px, an 8x8 sprite is one cell wide)
//   PX_S = 1/16 of a cell: only the texel density of the 3D models (their textures, 16 px per unit); no sprite or text uses it
//   UI   = the READABLE LAYER: world text (pop-ups, Z z, HUNGRY, land signs) and status markers (drop, heart, cloud, gems,
//          tool marks, station ingredient icons, honey jar, out-box item, work bars) are drawn in screen space: one font or art
//          pixel = window.uiPxDev device pixels (one UI pixel), at every camera zoom, pinned to a world point. The vertex shader
//          (SCREEN_VS) snaps each marker to whole device pixels, so every art pixel is exactly uiPxDev x uiPxDev (no blur, no
//          uneven widths). They live on layer 1 (drawn after the night tint, on top of the world).
// World sprites are never scaled to anything else: something smaller needs smaller art.
const PX = 1 / 8, PX_S = PX / 2, UI = 'ui', CS = CHUNK.size;
const FAR_PX = 1.5;   // far camera: when one world art pixel is under this many device pixels, minor pop-ups (+12, -1 food) are hidden
const STATUS = {drop: ['status8', 8, 0, 0], heart: ['status8', 8, 1, 0], cloud: ['status8', 8, 2, 0],
  gem: [null, ['status8', 8, 3, 0], ['status8', 8, 4, 0], ['status8', 8, 5, 0]],
  shade: ['status8', 8, 6, 0], bloom: ['status8', 8, 7, 0], plus: ['plus10', 10, 0, 0], plusOn: ['plus10', 10, 1, 0]};   // shade / bloom: a growing plant that lost the tree or flowers it needs   // gem[q]: the grade gem on a ripe graded crop
// status icons (drawn at one UI pixel per art pixel, see UI above), side by side in one 48 x 8 sheet: o outline, b blue, l light, w white (drop);
// r red, R light red (heart: a Joyful pet); g grey-blue, G light grey (cloud: a Glum pet); then the 3 grade gems
const STATUS_DROP = [
  '...oo...',
  '..obbo..',
  '..obbo..',
  '.obbbbo.',
  'obwbbbbo',
  'obwlbbbo',
  '.oblbbo.',
  '..oooo..',
];
const STATUS_HEART = [
  '.oo..oo.',
  'orRoorro',
  'orrrrrro',
  'orrrrrro',
  '.orrrro.',
  '..orro..',
  '...oo...',
  '........',
];
const STATUS_CLOUD = [
  '..oooo..',
  '.oGggoo.',
  'oGggggoo',
  'oggggggo',
  '.oooooo.',
  '.b..b...',
  '...b..b.',
  '........',
];
const STATUS_ROWS = STATUS_DROP.map((r, i) => r + STATUS_HEART[i] + STATUS_CLOUD[i]);
const STATUS_PAL = {'.': 'rgba(0,0,0,0)', o: '#1b2440', b: '#3d8bff', l: '#7fb8ff', w: '#e8f4ff', r: '#e8456a', R: '#ff8fa8', g: '#8a94b8', G: '#c4cce6'};
// grade gems (cells 3-5 of the status sheet: Uncommon green, Rare blue, Special gold), 4 px wide, outlined; l light, b base, d dark
const GEM = ['........', '..oooo..', '.ollbdo.', '.olbbdo.', '..obdo..', '...oo...', '........', '........'];
const GEM_COLORS = [['#c8f5b8', '#58c850', '#2e8a3a'], ['#c4e0ff', '#4a90f0', '#2a5ab8'], ['#fff2b0', '#ffc02e', '#c27a14']];
const GEM_KEYS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']];   // digits, so they never clash with the heart/cloud letters
GEM_COLORS.forEach((cols, i) => {
  for (let y = 0; y < 8; y++) STATUS_ROWS[y] += [...GEM[y]].map(ch => ch === 'l' ? GEM_KEYS[i][0] : ch === 'b' ? GEM_KEYS[i][1] : ch === 'd' ? GEM_KEYS[i][2] : ch).join('');
  cols.forEach((c, j) => { STATUS_PAL[GEM_KEYS[i][j]] = c; });
});
// a tree (shade) and a flower (bloom): cells 6 and 7 of the status sheet
const NEED_ICONS = [
  ['..oooo..', '.oeeEEo.', 'oeeEEEEo', 'oEEEEEEo', '.oEEEEo.', '..okko..', '...ko...', '...oo...'],
  ['..oppo..', '.opPPpo.', 'oppyyppo', 'oPpyyPpo', '.oppppo.', '..oEEo..', '...Eo...', '...oo...'],
];
// the land plus (cells 8 and 9): a round gold badge with a dark plus, on the edge of land for sale; the second cell is the lighter one shown while it is aimed at
// 10 x 10 art pixels (20 CSS px with the pad, like the 8x8 status icons; Binaya 2026-11-29: the 14 px one was too big): a 1 px dark outline, gold with a 1 px darker bottom-right shade, a 2 px thick plus with 6 px arms and a 1 px gold margin round it. Own sheet (plus10): cell 0 normal, cell 1 lighter (aimed at).
const PLUS_ROWS = Array.from({length: 10}, (_, y) => [...Array(20)].map((_, i) => {
  const x = i % 10, hot = i >= 10, edge = x === 0 || x === 9 || y === 0 || y === 9, corner = (x === 0 || x === 9) && (y === 0 || y === 9);
  if (corner) return '.'; if (edge) return 'o';
  if ((x >= 4 && x <= 5 && y >= 2 && y <= 7) || (y >= 4 && y <= 5 && x >= 2 && x <= 7)) return 'o';
  return x === 8 || y === 8 ? (hot ? 'y' : 'Y') : hot ? 'f' : 'y';
}).join(''));
for (const rows of NEED_ICONS) for (let y = 0; y < 8; y++) STATUS_ROWS[y] += rows[y];
Object.assign(STATUS_PAL, {e: '#9be36f', E: '#3fa34d', k: '#8a5a2b', p: '#f06aa0', P: '#ffa3c6', y: '#ffd23f', Y: '#c27a14', f: '#fff2b0'});
const imgs = {};
const ASSET_V = new URL(import.meta.url).search;   // the ?v= tag index.html gave this file, so sprites refresh with each release
const OPTIONAL_SHEETS = ['trade8'];   // the Mastery & Workshops art (trade8.png): the game still starts without it
export function loadSheets(names) {
  return Promise.all(names.map(n => new Promise((res, rej) => {
    const i = new Image(); i.onload = () => res(imgs[n] = i); i.src = 'sprites/' + n + '.png' + ASSET_V;
    // an optional sheet that is not there yet draws as empty cells; any other missing sheet is an error
    i.onerror = () => { if (!OPTIONAL_SHEETS.includes(n)) return rej(new Error('missing sprite sheet ' + n)); const c = document.createElement('canvas'); c.width = 64; c.height = 32; res(imgs[n] = c); };
  })));
}
export function addSheet(name, canvas) { imgs[name] = canvas; }
const nearest = t => { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };
// Anti-aliased nearest sampling for pixel art at any zoom or angle (brain lesson "anti-aliased nearest-neighbour sampling"): the
// texture is LINEAR filtered and premultiplied; the shader moves the sample point to the texel centre, except in the one screen
// pixel that straddles a texel edge (width from fwidth), where it blends the two texels. Every art pixel then has the same
// width (no 9 or 10 px columns, no shimmer) and an unchanged, crisp look at whole zooms. A texel's own colour is unpremultiplied again.
const NOAA = /[?&]noaa/.test(location.search);   // dev: plain nearest sampling, to compare the anti-aliased lookup against
const AA_GLSL = `
vec4 aaTex(sampler2D s, vec2 uv) {
  vec2 ts = vec2(textureSize(s, 0)), p = uv * ts, fw = ${NOAA ? 'vec2(1e-3)' : 'max(fwidth(p), vec2(1e-3))'}, n = floor(p), g = p - n;
  vec2 c = n + 0.5 + clamp(g / fw, 0.0, 0.5) - clamp((1.0 - g) / fw, 0.0, 0.5);
  vec4 t = texture2D(s, c / ts);
  return vec4(t.a > 0.0 ? t.rgb / t.a : t.rgb, t.a);
}`;
const AA_MAP = '#ifdef USE_MAP\n diffuseColor *= aaTex(map, vUv);\n#endif';
export const aa = t => { t.magFilter = t.minFilter = 1006; t.generateMipmaps = false; t.premultiplyAlpha = true; t.isAA = true; return t; };   // 1006 = LinearFilter
const aaFrag = src => AA_GLSL + src.replace('#include <map_fragment>', AA_MAP);
function aaBC(sh) { sh.fragmentShader = aaFrag(sh.fragmentShader); }
const aaMat = m => { m.onBeforeCompile = aaBC; return m; };   // a MeshBasicMaterial whose map is an aa() texture
// Sprites face the camera, so their tops lean back into whatever stands behind them (a 3D building would cut them off).
// Every sprite's depth is corrected as if it were an upright card: a point h above the feet moves h * tan(pitch)
// toward the camera along its view ray, so it stays on the same spot on screen and only its depth changes.
// The deco shader does the same. Looking straight down, tan(pitch) is about 11, so the push is capped at 70% of the
// way to the camera: further and a close sprite's top would land behind the camera.
const spriteTilt = {value: 1.6};
// GLSL: only the depth moves (gl_Position.w stays), so the texture is not bent by perspective (it was, badly, from above)
const TILT_DEPTH = (mv, h) => `{ float z0 = ${mv}.z; vec4 tp = ${mv}; tp.z = min(z0 + ${h} * spriteTilt, z0 * 0.3); tp.xy *= tp.z / z0;
  vec4 tc = projectionMatrix * tp; gl_Position.z = clamp(tc.z / tc.w, -1.0, 1.0) * gl_Position.w; }`;
// The readable layer (see the top of this file). A screen sprite's scale is its size in ART pixels; the anchor is the world point,
// snapped to whole device pixels, and every corner lies a whole number of art pixels (x uPxS buffer pixels) from it, so each art pixel
// is exactly uPxS x uPxS pixels. uOff: an extra offset in art pixels (rising pop-ups, side-by-side markers).
const SCR = {size: {value: new THREE.Vector2(1, 1)}, px: {value: 2}};
const SCR_ZB = 1.5;   // world units a screen marker's depth is pulled toward the camera (see SCREEN_VS)
const SCREEN_VS = `vec4 mvPosition = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec4 cp = projectionMatrix * mvPosition;
  vec2 size = vec2(length(vec3(modelMatrix[0].x, modelMatrix[0].y, modelMatrix[0].z)), length(vec3(modelMatrix[1].x, modelMatrix[1].y, modelMatrix[1].z)));
  vec2 o0 = floor(-center * size + 0.5);
  vec2 a = floor((cp.xy / cp.w * 0.5 + 0.5) * uScr + uOff * uPxS + 0.5);
  vec2 q = a + (o0 + (position.xy + 0.5) * size) * uPxS;
  // depth: the anchor's own depth, pulled SCR_ZB units toward the camera, so the thing it belongs to (a crop's tilted sprite top, a
  // building's roof) never hides it, but a tree, a building or a hill well in front of it does. Every pixel of a marker has this one depth.
  vec4 zb = mvPosition; zb.z = min(zb.z + ${SCR_ZB.toFixed(2)}, zb.z * 0.3); vec4 cz = projectionMatrix * zb;
  gl_Position = vec4((q / uScr * 2.0 - 1.0) * cp.w, clamp(cz.z / cz.w, -1.0, 1.0) * cp.w, cp.w);
  if (cp.w <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  `;
// screen sprites test depth against the world (drawn in the second pass, after the world wrote its depth) but never write it
const screenMat = m => { m.userData.screen = true; m.userData.off = {value: new THREE.Vector2()}; m.depthTest = true; m.depthWrite = false; return m; };
THREE.SpriteMaterial.prototype.onBeforeCompile = function (sh) {
  if (this.userData.screen) {
    sh.uniforms.uScr = SCR.size; sh.uniforms.uPxS = SCR.px; sh.uniforms.uOff = this.userData.off;
    sh.vertexShader = 'uniform vec2 uScr; uniform float uPxS; uniform vec2 uOff;\n' + sh.vertexShader.replace(/vec4 mvPosition = modelViewMatrix[\s\S]*?(#include <logdepthbuf_vertex>)/, SCREEN_VS + '$1');
    if (this.map && this.map.isAA) sh.fragmentShader = aaFrag(sh.fragmentShader);   // the 1 texel per art pixel texture needs the aa lookup
    return;
  }
  sh.uniforms.spriteTilt = spriteTilt;
  if (this.map && this.map.isAA && !this.userData.fx) sh.fragmentShader = aaFrag(sh.fragmentShader);
  // userData.sway (crops): the sprite bends smoothly in the wind like the lawn grass, a little stiffer: the base stays put (h^1.5), it leans
  // with the gusts, a wave rolls across the field along the wind, and each plant sways a little out of phase. All in view space, so the
  // texels stay crisp (a shader effect, no art-grid snap). Reduced motion: GRASS.k makes it smaller and slower, like the grass.
  const on = this.userData.sway;
  if (on) { sh.uniforms.uWindT = WIND.time; sh.uniforms.uWindK = WIND.k; sh.uniforms.uGrassK = GRASS.k; sh.uniforms.uGT = GRASS.t; }
  const swayMove = on ? `{ vec2 wd = (viewMatrix * vec4(WDIR.x, 0.0, WDIR.y, 0.0)).xy; vec2 wp = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
    float h = max(rotatedPosition.y, 0.0), amp = windAmp(wp, uWindT), ph = fract(sin(dot(wp, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
    float wave = 0.5 + 0.5 * sin(dot(wp, WDIR) * 0.9 - uGT * 2.3 + ph * 0.3);
    mvPosition.xy += wd * (h * 0.03 * amp + pow(h, 1.5) * uGrassK * (0.05 + 0.08 * amp + 0.12 * wave + 0.05 * sin(uGT * 1.7 + ph))); } ` : '';
  sh.vertexShader = 'uniform float spriteTilt;\n' + (on ? 'uniform float uGrassK, uGT;\n' + WIND_GLSL + '\n' : '') + sh.vertexShader.replace('gl_Position = projectionMatrix * mvPosition;',
    swayMove + 'gl_Position = projectionMatrix * mvPosition; ' + TILT_DEPTH('mvPosition', 'max(rotatedPosition.y, 0.0)'));
};
const swayMat = m => { m.userData.sway = true; return m; };
const GRASS = {k: {value: 1}, t: {value: 0}};   // the grass's and crops' own wind: strength (smaller with reduced motion) and its clock (slower with reduced motion)
THREE.SpriteMaterial.prototype.customProgramCacheKey = function () { return (this.userData.screen ? 'scr' : '') + (this.userData.sway ? 'sw' : '') + (this.map && this.map.isAA && (this.userData.screen || !this.userData.fx) ? 'aa' : ''); };

// Hard black outline `out` px wide around every opaque pixel of `src`, optional soft dark glow. (HUD icons, overlays.)
function outlined(src, out, glow) {
  const Wd = src.width, Ht = src.height, a = src.getContext('2d').getImageData(0, 0, Wd, Ht).data, o = new Uint8ClampedArray(a.length);
  for (let y = 0; y < Ht; y++) for (let x = 0; x < Wd; x++) {
    const i = (y * Wd + x) * 4; if (a[i + 3] > 127) continue;
    let hit = false;
    for (let dy = -out; dy <= out && !hit; dy++) for (let dx = -out; dx <= out; dx++) {
      const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u >= Wd || v >= Ht) continue;
      if (a[(v * Wd + u) * 4 + 3] > 127) { hit = true; break; }
    }
    if (hit) o[i + 3] = 232;
  }
  const oc = document.createElement('canvas'); oc.width = Wd; oc.height = Ht; const ox = oc.getContext('2d');
  if (glow) {
    ox.filter = 'blur(' + glow + 'px)'; ox.globalAlpha = 0.65; ox.drawImage(src, 0, 0);
    ox.globalCompositeOperation = 'source-in'; ox.filter = 'none'; ox.fillStyle = '#000'; ox.fillRect(0, 0, Wd, Ht);
    ox.globalCompositeOperation = 'source-over'; ox.globalAlpha = 1;
  }
  const lc = document.createElement('canvas'); lc.width = Wd; lc.height = Ht; lc.getContext('2d').putImageData(new ImageData(o, Wd, Ht), 0, 0);
  ox.drawImage(lc, 0, 0); ox.drawImage(src, 0, 0); return oc;
}
// One cell -> canvas at `up` px per sprite px, pad 2 sprite px, optional outline.
const TALL_SHEETS = {crops8t: 16, orchard16: 24, trees16: 32};   // sheets whose cells are `cell` wide and this many px tall (tall plants; orchard plants: 16 x 24, one fills a 2x2 plot)
const cellH = (sheet, cell) => TALL_SHEETS[sheet] || cell;
const frameCache = new Map();
export function cellCanvas(sheet, cell, col, row, flip = false, up = 1, outline = true, out = 1, glow = true) {
  const key = [sheet, cell, col, row, flip, up, outline, out, glow].join('|'); if (frameCache.has(key)) return frameCache.get(key);
  const pad = 2, n = cell * up, Wd = n + pad * 2 * up, ch = cellH(sheet, cell), nh = ch * up, Ht = nh + pad * 2 * up;
  const big = document.createElement('canvas'); big.width = Wd; big.height = Ht; const bx = big.getContext('2d', {willReadFrequently: true});
  bx.imageSmoothingEnabled = false;
  if (flip) { bx.translate(Wd, 0); bx.scale(-1, 1); }
  bx.drawImage(imgs[sheet], col * cell, row * ch, cell, ch, pad * up, pad * up, n, nh); bx.setTransform(1, 0, 0, 1, 0, 0);
  const res = outline ? outlined(big, out, glow ? 0.4 * up : 0) : big;
  frameCache.set(key, res); return res;
}
// Text in the world (pop-ups, status words, land signs) uses our Bramble font (js/font.js, drawn from art/font): one
// font pixel = one canvas pixel, drawn at one UI pixel (the readable layer). o.style: 'body' (mixed case, default) or 'small' (caps); o.out: outline colour.
// The canvas has `below` px under the baseline (outline + descenders): makeText anchors the sprite on the baseline.
function worldText(text, color, bg, o = {}) {
  const st = o.style || 'body', m = measure(st, text), pad = bg ? 2 : 1;
  const c = document.createElement('canvas'); c.width = m.w + pad * 2; c.height = m.up + m.down + pad * 2; const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
  const base = pad + m.up;
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) drawText(g, st, text, pad + dx, base + dy, o.out || '#000');   // 1 px outline
  drawText(g, st, text, pad, base, color); c.below = pad + m.down; return c;
}

// ---------- textures ----------
// Sprites are drawn like the "Sprite scenes" artifact: each cell upscaled UP times with hard pixels, no outline, unlit.
const UP = 1;   // 1 canvas pixel per art pixel: every sprite shader samples with aaTex, so no upscaling is needed
const texCache = new Map();
function tex(art, col, flip) {
  const key = [art[0], art[1], col, art[3], !!flip].join('|'); if (texCache.has(key)) return texCache.get(key);
  const t = aa(new THREE.CanvasTexture(cellCanvas(art[0], art[1], col, art[3], !!flip, UP, false))); texCache.set(key, t); return t;
}
function pixCanvas(rows, pal) {
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length; const x = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((ch, xx) => { x.fillStyle = pal[ch]; x.fillRect(xx, y, 1, 1); })); return c;
}
function repTex(c) { const t = nearest(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
let shadowTexC = null;
function shadowTex() {
  if (shadowTexC) return shadowTexC;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.32)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return shadowTexC = new THREE.CanvasTexture(c);
}

// Light at night: a round glow with a smooth radial falloff (a linear-filtered gradient, so it is soft at screen resolution).
// (1006 = LinearFilter: the slim three build does not export the name.) Lamp and fire light goes into the light map (see "day and night"); a firefly's glow is added straight on top.
const glowC = new Map();
function glowTex(r, [R, G, B]) {
  const key = r + ',' + R + ',' + G + ',' + B; if (glowC.has(key)) return glowC.get(key);
  const n = 64, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n), d = im.data;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const q = Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / (n / 2), a = Math.max(0, 1 - q), f = a * a * (3 - 2 * a), o = (j * n + i) * 4;   // smoothstep falloff, 0 at the rim
    d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = Math.round(f * f * 0.95 * 255);
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = 1006; t.generateMipmaps = false; glowC.set(key, t); return t;
}
const GOLD = [255, 150, 50], WARM = [255, 196, 110], FIRE = [255, 140, 60], FLY = [200, 250, 110], TAIL = [250, 255, 150];   // TAIL: the firefly's lit tail pixels (#fdff87)

const damp = (k, dt) => 1 - Math.exp(-k * dt);   // frame-rate independent easing factor
const calmMQ = matchMedia('(prefers-reduced-motion: reduce)');   // no world animations for players who asked for less motion

// ---------- graphics tiers (Settings: GRAPHICS Auto / Low / Medium / High; main.js stores the pick in localStorage bramble.gfx) ----------
// prCap: the most device pixels per CSS pixel the canvas draws (the canvas is shown at its CSS size, so a lower ratio is upscaled by a whole number, nearest).
// light: 'flat' = one tinted multiply (no lamp light map), 'half' = light map at half size, 'full' = light map at the screen size.
// cloudStride: every Nth sky cloud is drawn; puffs: puffs per cloud (shader loop); trails: wind trail slots of 6; parts: particle cap;
// stars: star redraws per second (0 = every drawn frame); rays: sun ray layers (1 = one still layer, 2 = two that sway); smoke: chimney smoke puffs per chimney (0 = none); veg: vegetation detail (0 = no leaf clusters, few extras, 1 = fewer, 2 = all); cap: fps cap (0 = the display refresh). The cap itself is applied in main.js frame().
export const GFX_TIERS = ['low', 'medium', 'high'];
const GFX = {
  low:    {prCap: 1,   light: 'flat', cloudShadow: false, cloudStride: 4, puffs: 4, trails: 0, parts: 40,       stars: 10, rays: 1, smoke: 0, veg: 0, cap: 30},
  medium: {prCap: 1.5, light: 'half', cloudShadow: true,  cloudStride: 2, puffs: 9, trails: 3, parts: 120,      stars: 30, rays: 2, smoke: 6, veg: 1, cap: 60},
  high:   {prCap: 2,   light: 'full', cloudShadow: true,  cloudStride: 1, puffs: 9, trails: 6, parts: Infinity, stars: 0,  rays: 2, smoke: 8, veg: 2, cap: 0},
};
function detectTier(gl) {   // Auto's first guess: a software renderer is Low; a phone or 4 cores or fewer is Medium; the rest High
  let r = '';
  try { const x = gl.getExtension('WEBGL_debug_renderer_info'); r = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch (e) { /* unknown renderer: judge by the device */ }
  if (/swiftshader|llvmpipe|software|basic render/i.test(r)) return 'low';
  if (matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4) return 'medium';
  return 'high';
}
// the canvas pixel ratio for a cap: the device ratio when it is under the cap, else the device ratio over a whole number (an exact upscale), never under 1
function gfxRatio(cap, dpr) {
  if (cap >= 2) return Math.min(2, dpr);
  if (dpr <= cap) return dpr;
  let k = Math.ceil(dpr / cap - 1e-6); while (k > 1 && dpr / k < 1) k--;
  return dpr / k;
}

export function createView(canvas) {
  if (!imgs.status8) imgs.status8 = pixCanvas(STATUS_ROWS, STATUS_PAL);
  if (!imgs.plus10) imgs.plus10 = pixCanvas(PLUS_ROWS, STATUS_PAL);
  const renderer = new THREE.WebGLRenderer({canvas, antialias: false, alpha: true});   // see-through: the page's CSS gradient is the sky
  renderer.setClearColor(0x000000, 0); renderer.localClippingEnabled = true;   // sites rise out of the ground
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));   // resize() sets the tier's ratio
  let veg = 2, gfxPref = 'auto', gfxTier = 'high', gfxCeil = 'high'; const gfxDetected = detectTier(renderer.getContext());
  const GQ = () => GFX[gfxTier];
  renderer.info.autoReset = false;   // render() resets it once per frame, so info.render.calls is the whole frame (all passes)
  const scene = new THREE.Scene(); scene.fog = {isFog: true, name: '', color: new THREE.Color(0xffffff), near: 1e5, far: 2e5};   // the haze (render() sets its range and colour each frame)
  const camera = new THREE.PerspectiveCamera(24, 1, 0.5, 600);
  // cam = where the camera is heading; view = where it is now. The view eases toward cam every frame, so every
  // pan, turn and zoom glides instead of jumping.
  const HOME = {x: CS / 2, z: CS / 2, yaw: 0, pitch: 58, dist: 26};
  const cam = {...HOME}, view = {...HOME};
  const vel = {x: 0, z: 0};   // pan glide after you let go
  let lim = [0, 0, CS, CS];   // owned land bounds, for clamping the camera
  // ---------- the greenhouse as a second place (v34) ----------
  // `place` is 'farm' or 'gh'. Inside, the owned chunks are the greenhouse's bays (s.gh.chunks, far away at x >= GH_X), the camera is clamped to them,
  // the island and clouds are hidden, the sky and the night follow the time of day, and a shell (stone sill, glass, wooden frame, roof) on a lawn is drawn round the bays. setPlace() switches.
  let place = 'farm'; const GH_X = GH_CX * CS;
  const ownedKeys = s => place === 'gh' ? s.gh.chunks : s.chunks, ownsHere = (s, cx, cz) => place === 'gh' ? ghOwns(s, cx, cz) : ownsChunk(s, cx, cz);
  const root = new THREE.Group(); scene.add(root);
  const hash = (x, z) => ((x * 73856093) ^ (z * 19349663)) >>> 0;
  const E = () => imgs.farmenv8;

  // ground: one mesh per owned chunk, 8 px per cell
  const chunkV = new Map();
  // ---------- what the camera can see (Part 5a): the cost follows the view, not the size of the farm ----------
  // `want` = the owned chunks that touch the camera's view (one chunk wider) and start before the end of the haze. Only those have a ground
  // mesh, tufts, features, crop sprites and building views. A chunk 3 chunks outside the view loses them all, and gets them again (drawn from
  // the model as it is then) when it comes back. Beyond the haze nothing is drawn: the haze (scene fog, by view depth, in the sky's colour
  // at the row where it ends) hides the edge, and it starts later than the top of the screen at the normal camera angles.
  const want = new Set(), HAZE = {k0: 1.35, k1: 1.9};   // the haze runs from 1.35 to 1.9 times the camera distance, in view depth
  const fp = new Float64Array(24), pvm = camera.projectionMatrix.clone(), vTmp = new THREE.Vector3(), lastCam = new Float32Array(18);   // fp: the 6 planes of the view (a, b, c, d each)
  let gridOn = false, ownN = new Set(), nOwnN = -1, wantPending = true, camChanged = true;
  const featDirty = new Set(), featWas = new Map();   // chunks whose features must be looked at again; chunk key -> (cell key -> look) from the last sync
  const boughtKeys = new Set();   // chunks bought a moment ago: they fade in over their for-sale look
  const numKey = (cx, cz) => (cx + 4096) * 8192 + (cz + 4096);
  function chunkSeen(cx, cz, m) {   // does chunk (cx, cz), m wider on every side, touch the view and start before the end of the haze?
    const x0 = cx * CS - m, x1 = cx * CS + CS + m, z0 = cz * CS - m, z1 = cz * CS + CS + m;
    for (let i = 0; i < 24; i += 4) { const a = fp[i], b = fp[i + 1], c = fp[i + 2]; if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? 4 : -1) + c * (c > 0 ? z1 : z0) + fp[i + 3] < 0) return false; }
    vTmp.set(cx * CS + CS / 2, 0, cz * CS + CS / 2).applyMatrix4(camera.matrixWorldInverse);
    return -vTmp.z - CS * 0.8 - m < scene.fog.far;
  }
  // Cloud shadows: slow soft clouds drift over the ground. Computed in the ground shader from the world position and the
  // shared time (no per-frame CPU work): the field is smooth, at screen resolution. cloud = 0 at night, in reduced motion and when the player turned the look off.
  const groundU = {time: {value: 0}, cloud: {value: 0}};
  function groundMaterial(map, occ, landT, org) {
    const m = new THREE.MeshBasicMaterial({map});
    m.onBeforeCompile = sh => {
      sh.uniforms.gTime = groundU.time; sh.uniforms.gCloud = groundU.cloud; sh.uniforms.gOcc = {value: occ}; sh.uniforms.gCS = {value: CS}; sh.uniforms.gLand = {value: landT}; sh.uniforms.gOrg = {value: org};
      sh.vertexShader = 'varying vec2 vGp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGp = (modelMatrix * vec4(position, 1.0)).xz;');
      sh.fragmentShader = AA_GLSL + 'varying vec2 vGp; uniform float gTime; uniform float gCloud; uniform sampler2D gOcc; uniform float gCS; uniform sampler2D gLand; uniform vec2 gOrg;\n' + sh.fragmentShader.replace('#include <map_fragment>', `${AA_MAP}
        // Everything below is smooth, full-resolution shader light (not art pixels). It only touches grass-coloured pixels.
        float gw = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 9.0 + 0.15, 0.0, 1.0);
        // big meadow zones, soft-edged: deeper green, yellow-green dry, mossy blue-green
        float z1 = sin(vGp.x * 0.115 + 0.7) * sin(vGp.y * 0.095 + 2.1) + 0.5 * sin((vGp.x - vGp.y) * 0.07 + 1.0);
        float z2 = sin(vGp.x * 0.085 + vGp.y * 0.05 + 4.0) * cos(vGp.y * 0.125 + 1.0);
        float wDeep = smoothstep(0.1, 0.75, z1), wDry = smoothstep(0.1, 0.75, -z1), wMoss = smoothstep(0.25, 0.7, z2) * (1.0 - wDry);
        vec3 zt = vec3(1.0) + wDeep * vec3(-0.2, -0.07, -0.12) + wDry * vec3(0.1, 0.04, -0.22) + wMoss * vec3(-0.17, 0.0, 0.03);
        diffuseColor.rgb *= mix(vec3(1.0), zt, gw);
        // land blend: the woods tint (mossy, cooler, darker grass) fades in over the border band. gLand holds the woods weight of the
        // chunk's land (smooth ramp across chunk borders, bilinear, same world formula in every chunk so the seam is continuous); the
        // sample point is warped and the threshold jittered with smooth noise, so the edge is irregular at any border shape.
        vec2 lw = vec2(sin(vGp.y * 0.61 + 1.0) + 0.6 * sin(vGp.y * 1.37 + vGp.x * 0.4), sin(vGp.x * 0.57 + 4.0) + 0.6 * sin(vGp.x * 1.23 - vGp.y * 0.5)) * 0.45;
        float lj = 0.5 * sin(vGp.x * 0.83 + sin(vGp.y * 0.71) * 1.7) + 0.3 * sin(vGp.y * 1.09 - vGp.x * 0.47 + 2.0);
        float wl = texture2D(gLand, clamp((vGp + lw - gOrg) / (gCS + 2.0), 0.001, 0.999)).r;
        wl = smoothstep(0.12, 0.88, wl + lj * 0.4);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(diffuseColor.r * 0.74, diffuseColor.g * 0.88 + 0.008, diffuseColor.b * 0.86 + 0.055), wl * gw);
        // contact shadow: a slight darkening of the grass around 3D buildings only (cell grid blurred in JS, bilinear here)
        vec2 gl = vec2(vUv.x, 1.0 - vUv.y) * gCS;
        float ao = texture2D(gOcc, (gl + 1.0) / (gCS + 2.0)).r;
        diffuseColor.rgb *= 1.0 - smoothstep(0.04, 0.42, ao) * 0.16 * gw;
        if (gCloud > 0.0) {
          vec2 q = vGp; q.x -= gTime * 0.42; q.y -= gTime * 0.17;
          float n = sin(q.x * 0.19 + 1.3) * sin(q.y * 0.23) + 0.6 * sin((q.x + q.y * 1.7) * 0.13 + 4.0) + 0.35 * sin(q.x * 0.41 - q.y * 0.37);
          float sd = smoothstep(0.35, 1.0, n);
          diffuseColor.rgb *= 1.0 - sd * 0.26 * gCloud; diffuseColor.b += sd * 0.02 * gCloud;
        }`);
    };
    return m;
  }
  // occupancy of one chunk plus a 1-cell border (12x12): 1 where a building stands; blurred 3x3
  function updateOcc(c) {
    const N = CS + 2, raw = [], ctx = c.ocv.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
    const occ1 = (x, z) => { const t = tileAt(curS, x, z); return t && t.b ? 1 : 0; };   // buildings only: no contact shadow for plots, trees or rocks (Binaya, 2026-11-27)
    for (let j = -2; j < CS + 2; j++) for (let i = -2; i < CS + 2; i++) raw.push(occ1(c.cx * CS + i, c.cz * CS + j));
    const W = CS + 4;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let a = 0; for (let dj = 0; dj < 3; dj++) for (let di = 0; di < 3; di++) a += raw[(j + dj) * W + i + di];
      const v = Math.min(255, Math.round(a / 9 * 255 * 1.6)), o = (j * N + i) * 4; d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); c.occ.needsUpdate = true;
  }
  // ---------- land blend: where two land types touch ----------
  // landW(land, wx, wz) (world cells) = how much of the ground there belongs to `land`: each owned chunk in the 3x3 around the point
  // counts with a separable smoothstep ramp BLEND cells either side of its edges, and the sum is normalised over the owned chunks.
  // Across a straight border it is a smoothstep from 0 to 1 (0.5 on the line); corners of 3 types and the island's rim fall out of
  // the same formula. Every chunk evaluates it in world space, so the two sides agree exactly.
  const BLEND = 6;
  let landMap = new Map();
  const mixSig = (cx, cz) => { let q = ''; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) q += (landMap.get((cx + dx) + ',' + (cz + dz)) || '-')[0]; return q; };
  const mixed = c => { const m = c.sig; for (let i = 0; i < m.length; i++) if (m[i] !== '-' && m[i] !== m[4]) return true; return false; };
  const rampS = d => { const q = Math.min(1, Math.max(0, d / (2 * BLEND) + 0.5)); return q * q * (3 - 2 * q); };
  function landW(land, wx, wz) {
    const cx0 = Math.floor(wx / CS), cz0 = Math.floor(wz / CS); let a = 0, tot = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const l = landMap.get((cx0 + dx) + ',' + (cz0 + dz)); if (!l) continue;
      const x0 = (cx0 + dx) * CS, z0 = (cz0 + dz) * CS, f = rampS(wx - x0) * rampS(x0 + CS - wx) * rampS(wz - z0) * rampS(z0 + CS - wz);
      tot += f; if (l === land) a += f;
    }
    return tot > 0 ? a / tot : 0;
  }
  // the woods weight of a chunk and a 1-cell margin, 2 texels per cell (R channel), for the ground shader
  function buildLand(c) {
    const N = (CS + 2) * 2, ctx = c.lcv.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const o = (j * N + i) * 4; d[o] = Math.round(landW('woods', c.cx * CS - 1 + (i + 0.5) / 2, c.cz * CS - 1 + (j + 0.5) / 2) * 255); d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); c.landT.needsUpdate = true; c.landDirty = false;
  }
  // when land is bought, the chunks around it see a new neighbour: redraw those whose 3x3 land signature changed
  let nOwned = -1;
  function landRefresh(s) {
    const ks = ownedKeys(s), nk = place + ks.length; if (nk === nOwned) return; nOwned = nk;
    const was = landMap; landMap = new Map(ks.map(k => [k, s.lands[k] || 'meadow']));
    if (warm && was.size) for (const k of landMap.keys()) if (!was.has(k)) boughtKeys.add(k);
    for (const c of chunkV.values()) { const q = mixSig(c.cx, c.cz); if (q !== c.sig) { c.sig = q; c.keys.fill(''); c.landDirty = c.decoDirty = c.scan = true; } }
  }
  // stone weight of a pixel (X, Z: world px) with the art-pixel dither: 1 = gravel look, 0 = grass look. Ragged: a hash per 2x2
  // block and slow noise move the threshold, strongest on the border, so no straight line and no gradient at art-pixel size.
  function stonePx(c, land, X, Z) {
    if (!mixed(c)) return land === 'stone' ? 1 : 0;
    const w = landW('stone', (X + 0.5) / 8, (Z + 0.5) / 8), p = (hash((X >> 1) + 11, (Z >> 1) + 17) % 100) / 100 - 0.5 + (vnoiseP(X + 300, Z + 120, 40) - 0.5);
    return w + p * 0.7 * 4 * w * (1 - w) > 0.5 ? 1 : 0;
  }
  function chunkView(cx, cz) {
    const k = cx + ',' + cz; let c = chunkV.get(k); if (c) return c;
    const cv = document.createElement('canvas'); cv.width = cv.height = CS * 8; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    const t = aa(new THREE.CanvasTexture(cv));
    const ocv = document.createElement('canvas'); ocv.width = ocv.height = CS + 2; const occ = new THREE.CanvasTexture(ocv); occ.minFilter = occ.magFilter = 1006; occ.generateMipmaps = false; occ.flipY = false;
    const lcv = document.createElement('canvas'); lcv.width = lcv.height = (CS + 2) * 2; const landT = new THREE.CanvasTexture(lcv); landT.minFilter = landT.magFilter = 1006; landT.generateMipmaps = false; landT.flipY = false;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(CS, CS), groundMaterial(t, occ, landT, new THREE.Vector2(cx * CS - 1, cz * CS - 1)));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(cx * CS + CS / 2, 0, cz * CS + CS / 2); root.add(mesh);
    mesh.userData.am = 'xfade'; if (boughtKeys.delete(k)) appear(mesh);   // v1.3: bought land fades in over its for-sale look
    // faint grid lines over the chunk, shown while something is in your hand
    const pts = [];
    for (let i = 0; i <= CS; i++) { pts.push(cx * CS + i, 0.012, cz * CS, cx * CS + i, 0.012, cz * CS + CS, cx * CS, 0.012, cz * CS + i, cx * CS + CS, 0.012, cz * CS + i); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const grid = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false}));
    grid.visible = gridOn; root.add(grid);
    c = {g, t, occ, ocv, mesh, grid, keys: new Array(CS * CS).fill(''), dirty: false, deco: null, decoDirty: true, cx, cz, lcv, landT, landDirty: true, sig: mixSig(cx, cz), scan: true, lip: null, lipDirty: true}; chunkV.set(k, c); return c;
  }
  function dropChunk(k, c) {   // out of sight for good: everything this chunk owns in the scene goes
    root.remove(c.mesh, c.grid); c.mesh.geometry.dispose(); c.mesh.material.dispose(); c.t.dispose(); c.occ.dispose(); c.landT.dispose(); anims.delete(c.mesh);
    c.grid.geometry.dispose(); c.grid.material.dispose();
    if (c.deco) { root.remove(c.deco); c.deco.geometry.dispose(); }
    if (c.lip) { root.remove(c.lip); c.lip.geometry.dispose(); }
    const fv = featV.get(k); if (fv) { dropFeat(fv); featV.delete(k); } featWas.delete(k); featDirty.delete(k);
    for (const [cell, tr] of featTr) if (tr.k === k) { featTr.delete(cell); dropFeatObj(tr.obj); }
    for (const [cell, sp] of markSp) if (sp.userData.ck === k) { markSp.delete(cell); anims.delete(sp); unroot(sp); }
    chunkV.delete(k);
  }
  // Which chunks are near enough to have views: re-worked when the camera or the land changed (or chunk views are still waiting to be built).
  // Chunks inside the view are built at once; the margin ring is built 2 a frame, so a pan never hitches.
  function stepActive(s, force) {
    const e = camera.matrixWorld.elements, pe = camera.projectionMatrix.elements; let moved = false;
    for (let i = 0; i < 18; i++) { const v = i < 16 ? e[i] : pe[i === 16 ? 0 : 5]; if (Math.abs(v - lastCam[i]) > 1e-4) { moved = true; lastCam[i] = v; } }
    const ks = ownedKeys(s), nk = place + ks.length;
    if (nk !== nOwnN) { nOwnN = nk; ownN = new Set(ks.map(k => { const [a, b] = k.split(','); return numKey(+a, +b); })); moved = true; }
    camChanged = moved;
    if (!moved && !wantPending && !force) return;
    pvm.copy(camera.projectionMatrix).multiply(camera.matrixWorldInverse); const e2 = pvm.elements;
    for (let i = 0; i < 6; i++) {   // left, right, bottom, top, near, far: row 3 plus or minus row 0, 1, 2
      const r = i >> 1, sg = i & 1 ? -1 : 1;
      for (let k = 0; k < 4; k++) fp[i * 4 + k] = e2[k * 4 + 3] + sg * e2[k * 4 + r];
    }
    const R = Math.ceil(scene.fog.far * 1.15 / CS) + 2, fx = Math.floor(camera.position.x / CS), fz = Math.floor(camera.position.z / CS);
    const cx0 = Math.max(Math.floor(lim[0] / CS), fx - R), cx1 = Math.min(Math.ceil(lim[2] / CS) - 1, fx + R), cz0 = Math.max(Math.floor(lim[1] / CS), fz - R), cz1 = Math.min(Math.ceil(lim[3] / CS) - 1, fz + R);
    const next = new Set(), missing = [];
    for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
      if (!ownN.has(numKey(cx, cz)) || !chunkSeen(cx, cz, CS)) continue;
      const k = cx + ',' + cz; next.add(k); if (!want.has(k)) featDirty.add(k);
      if (!chunkV.has(k)) missing.push([cx, cz, chunkSeen(cx, cz, 0) ? 0 : 1, Math.hypot(cx * CS + CS / 2 - view.x, cz * CS + CS / 2 - view.z)]);
    }
    want.clear(); for (const k of next) want.add(k);
    missing.sort((a, b) => a[2] - b[2] || a[3] - b[3]);
    let made = 0; wantPending = false;
    for (const m of missing) { if (m[2] === 1 && made >= 2 && !force) { wantPending = true; continue; } chunkView(m[0], m[1]); made++; }
    if (moved) for (const [k, c] of chunkV) if (!want.has(k) && !chunkSeen(c.cx, c.cz, 3 * CS) && !landAnims.some(a => a.c === c)) dropChunk(k, c);
  }
  // Meadow look: the 4 grass shades of farmenv8 are stretched to a 6-shade ramp, and a slow value noise moves big
  // patches one shade darker (lush, a bit bluer) or lighter (sunlit, a bit yellower), so the grass is not one flat repeat.
  let envPx = null, grassIdx = null, RAMP = null;
  const GM = [0, 0, 0];   // mean colour of the sheet's grass tiles: the calm lawn is pulled toward it
  function envSetup() {
    const cv = document.createElement('canvas'); cv.width = E().width; cv.height = E().height;
    const g = cv.getContext('2d', {willReadFrequently: true}); g.drawImage(E(), 0, 0); envPx = g.getImageData(0, 0, cv.width, cv.height);
    const cols = new Map();
    for (let y = 0; y < 8; y++) for (let x = 0; x < 32; x++) { const i = (y * cv.width + x) * 4, k = (envPx.data[i] << 16) | (envPx.data[i + 1] << 8) | envPx.data[i + 2]; cols.set(k, [envPx.data[i], envPx.data[i + 1], envPx.data[i + 2]]); }
    const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const base = [...cols.values()].sort((a, b) => lum(a) - lum(b));
    grassIdx = new Map([...cols.keys()].map(k => [k, base.findIndex(c => ((c[0] << 16) | (c[1] << 8) | c[2]) === k) + 1]));
    const mix = (c, r, g, b, k) => [Math.round(c[0] * k + r), Math.round(c[1] * k + g), Math.round(c[2] * k + b)];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 32; x++) { const i = (y * cv.width + x) * 4; for (let k = 0; k < 3; k++) GM[k] += envPx.data[i + k] / 256; }
    RAMP = [mix(base[0], -6, 0, 6, 0.84), ...base, mix(base[base.length - 1], 14, 10, -6, 1.04)];
  }
  const vh = (x, z) => (hash(x + 9000, z + 7000) % 1000) / 1000;
  const vnoise = (x, z) => vnoiseP(x, z, 22);
  function vnoiseP(x, z, per) {   // smooth value noise, period per px (22 = about 3 cells)
    const sx = x / per, sz = z / per, ix = Math.floor(sx), iz = Math.floor(sz), fx = sx - ix, fz = sz - iz;
    const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    const a = vh(ix, iz), b = vh(ix + 1, iz), c = vh(ix, iz + 1), d = vh(ix + 1, iz + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const GRAVEL = [[112, 106, 118], [134, 128, 140], [150, 144, 154], [166, 160, 168], [124, 110, 92]];   // dark, mid, light, pale, a brown pebble
  const meadow = (x, z) => 0.65 * vnoise(x, z) + 0.35 * vnoise(x * 2.3 + 51, z * 2.3 + 17);
  const MOTTLE = [[[0, 0], [1, 0]], [[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0], [1, 1]], [[0, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0]]];
  let curS = null;
  const isSoil = (x, z) => { const n = curS && tileAt(curS, x, z); return !!(n && n.soil && !n.gr); };
  const isRoad = (x, z) => { const n = curS && tileAt(curS, x, z); return !!(n && n.road && !n.soil); };
  // Paths: packed dirt between soil and the sand of farmenv8, darker where they meet anything that isn't path.
  const PATH = [[112, 88, 60], [140, 113, 80], [156, 128, 92], [170, 143, 104], [184, 158, 118]];   // edge, shade, base, light, pale
  const PEBBLE = [[180, 174, 164], [150, 142, 132]];   // pebbles: pale stone, grey stone (a path-shade pixel under each)
  const CORNERS = [[1, 7, 0], [2, 7, 7], [4, 0, 7], [8, 0, 0]];
  function pathTint([r, g, b], land) {
    if (land === 'stone') { const l = (r + g + b) / 3; return [r * 0.6 + l * 0.4 - 4, g * 0.6 + l * 0.4, b * 0.6 + l * 0.4 + 6]; }   // greyer gravel on stone land
    return land === 'woods' ? [r * 0.88, g * 0.9, b * 0.94] : [r, g, b];   // in the shade of the woods
  }
  // the path colour of one pixel (X, Z: world pixel, so neighbouring path cells join up), or null to show the grass
  function pathPx(X, Z, x, y, rm, rc) {
    const e = Math.min(rm & 1 ? y : 9, rm & 2 ? 7 - x : 9, rm & 4 ? 7 - y : 9, rm & 8 ? x : 9), hh = hash(X + 77, Z + 33);
    // inner corners (NE, SE, SW, NW): how far this pixel is from the nearest one
    let c = 9; for (const [bit, cx, cy] of CORNERS) if (rc & bit) c = Math.min(c, Math.abs(x - cx) + Math.abs(y - cy));
    if (e === 0 || c === 0) return hh % 3 === 0 ? null : PATH[0];   // a ragged edge: grass bites in here and there
    if (e === 1 || c === 1) return hh % 4 === 0 ? PATH[0] : PATH[1];
    const m = vnoise(X * 1.7 + 200, Z * 1.7 + 90), q = hh % 23;
    return q === 0 ? PATH[1] : q === 1 ? PATH[4] : PATH[m < 0.4 ? 2 : m > 0.62 ? 4 : 3];
  }
  // the greenhouse floor: warm sandstone bricks, 3 px by 3 px with a 1 px mortar line, every second row shifted (8 px per cell, crisp)
  const BRICK = [[214, 184, 140], [226, 198, 154], [202, 170, 128]], MORTAR = [150, 124, 94];
  function ghFloorTile(t, c, px, pz) {
    const img = c.g.createImageData(8, 8), o = img.data;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const row = y >> 2, ry = y & 3, off = row ? 2 : 0, bx = (x + 8 - off) & 7, mortar = ry === 3 || bx === 3 || bx === 7, oi = (y * 8 + x) * 4;
      let col = MORTAR;
      if (!mortar) { const b = BRICK[hash(t.x * 2 + (bx >> 2) + row * 5, t.z * 2 + row) % 3]; col = ry === 0 ? [Math.min(255, b[0] + 10), Math.min(255, b[1] + 9), Math.min(255, b[2] + 8)] : b; }
      o[oi] = col[0]; o[oi + 1] = col[1]; o[oi + 2] = col[2]; o[oi + 3] = 255;
    }
    c.g.putImageData(img, px, pz);
  }
  function drawTile(t, ck) {
    const cx = Math.floor(t.x / CS), cz = Math.floor(t.z / CS), c = ck || chunkV.get(cx + ',' + cz); if (!c) return;
    const soil = t.soil && !t.gr;   // an orchard plant on grass has no dirt under it
    const gh = t.x >= GH_X;   // inside the greenhouse: a stone floor, and the misters keep every bed wet
    const p = soil && plotAt(curS, t.x, t.z), wet = p && (gh || (p.crop && p.crop.wet > 0 && p.crop.g < 1));   // a plot is wet as one
    // soil beds are sunken a little: which sides touch grass decides the dark rim. Plots are 2x2 beds that can start on any cell
    // (v33). v1.6: touching plots merge into one field, so only the outer edge of the field has a rim, whatever the offset between
    // them: the look reads the neighbouring soil cells, never the cell's place on a grid
    const mask = soil ? (isSoil(t.x, t.z - 1) ? 0 : 1) | (isSoil(t.x + 1, t.z) ? 0 : 2) | (isSoil(t.x, t.z + 1) ? 0 : 4)
      | (isSoil(t.x - 1, t.z) ? 0 : 8) : 0;
    const shS = !soil && isSoil(t.x, t.z - 1);   // grass just south of a bed: the bed's shadow falls on its first pixel row
    // the island's rim: a sunlit lip on grass cells at the edge, so the top reads as a slab even from straight above
    const rim = soil ? 0 : (tileAt(curS, t.x, t.z - 1) ? 0 : 1) | (tileAt(curS, t.x + 1, t.z) ? 0 : 2) | (tileAt(curS, t.x, t.z + 1) ? 0 : 4) | (tileAt(curS, t.x - 1, t.z) ? 0 : 8);
    // a path: which sides meet something else (rm), and inner corners where the diagonal cell is not path (rc)
    const road = !soil && !!t.road, R = (dx, dz) => isRoad(t.x + dx, t.z + dz);
    const rm = road ? (R(0, -1) ? 0 : 1) | (R(1, 0) ? 0 : 2) | (R(0, 1) ? 0 : 4) | (R(-1, 0) ? 0 : 8) : 0;
    const rc = road ? (!(rm & 3) && !R(1, -1) ? 1 : 0) | (!(rm & 6) && !R(1, 1) ? 2 : 0) | (!(rm & 12) && !R(-1, 1) ? 4 : 0) | (!(rm & 9) && !R(-1, -1) ? 8 : 0) : 0;
    // worn grass: sides that touch a path, a bed or a building are trampled (drier, thinner)
    const WN = (dx, dz) => { const n = tileAt(curS, t.x + dx, t.z + dz); return !!(n && ((n.soil && !n.gr) || n.road || n.b)); };
    const worn = !soil && !road ? (WN(0, -1) ? 1 : 0) | (WN(1, 0) ? 2 : 0) | (WN(0, 1) ? 4 : 0) | (WN(-1, 0) ? 8 : 0) : 0;
    const flags = (t.b ? 'b' : '') + (t.n ? 'n' : '') + (worn ? 'k' + worn : ''), key = (soil ? 's' + mask : (road ? 'r' + rm + '.' + rc + '.' : 'g') + rim + (shS ? 'z' : '')) + (wet ? 'w' : '') + '|' + flags;
    const lx = t.x - cx * CS, lz = t.z - cz * CS, i = lx * CS + lz; if (c.keys[i] === key) return;
    if (c.keys[i].split('|')[0].replace(/w$/, '') !== key.split('|')[0].replace(/w$/, '') || c.keys[i].split('|')[1] !== flags) {   // soil, a building, a tree or the rim changed
      c.decoDirty = true;   // and the chunks of the cells around it, whose tufts keep off soil
      for (const [nx, nz] of [[t.x, t.z + 1], [t.x, t.z - 1], [t.x - 1, t.z], [t.x + 1, t.z]]) { const n = chunkV.get(Math.floor(nx / CS) + ',' + Math.floor(nz / CS)); if (n) n.decoDirty = true; }
    }
    if (soil || c.keys[i][0] === 's') c.lipDirty = true;   // a bed appeared, changed, got wet or went: its raised edge is built again
    c.keys[i] = key; c.dirty = true;
    if (gh && !soil) { ghFloorTile(t, c, lx * 8, lz * 8); return; }
    if (!envPx) envSetup();
    const h = hash(t.x + 500, t.z + 500), px = lx * 8, pz = lz * 8, W = envPx.width, d = envPx.data, land = landOf(curS, t.x, t.z);
    const img = c.g.createImageData(8, 8), o = img.data;
    // grass details baked into the tile, each a small cluster (never a lone pixel): tone[] is a shade step per pixel
    // (-2 dark .. +2 light), ov[] a fixed colour. A mottle, sometimes a blade tuft, a clover or a pebble.
    let tone = null, ov = null;
    if (!soil) {
      tone = new Int8Array(64); ov = new Array(64).fill(null);
      if (!road) {
      const at = (x, y, v) => { tone[y * 8 + x] = v; }, h2 = hash(t.x * 3 + 11, t.z * 5 + 7), h3 = hash(t.x * 7 + 3, t.z * 11 + 19);
      if (h2 % 4 !== 0) {   // mottle: a 2-4 px blob a shade lighter or darker, a little more often darker
        const sh = (h2 >>> 3) % 5 < 3 ? -1 : 1, mx = 1 + (h2 >>> 6) % 5, my = 1 + (h2 >>> 9) % 5;
        for (const [dx, dy] of MOTTLE[(h2 >>> 12) % MOTTLE.length]) at(mx + dx, my + dy, sh);
      }
      if ((h3 >>> 2) % 3 === 0) {   // a blade tuft: three dark pixels with a light tip
        const bx = 1 + (h3 >>> 5) % 5, by = 2 + (h3 >>> 8) % 5;
        at(bx, by, -2); at(bx + 1, by, -2); at(bx, by - 1, -2); at(bx + 1, by - 1, 2);
      }
      if ((h3 >>> 12) % 14 === 0) {   // clover: three light leaves round a dark stem
        const cx = 1 + (h3 >>> 16) % 5, cy = 1 + (h3 >>> 19) % 5;
        at(cx, cy, 2); at(cx + 2, cy, 2); at(cx + 1, cy + 1, 2); at(cx + 1, cy + 2, -2);
      }
      // v1.11 variety: a bald dry patch (short, sun-bleached grass), a lush dark clump, a buttercup, short-grass flecks
      const h4 = hash(t.x * 13 + 5, t.z * 17 + 23), kind = h4 % 17;
      if (kind <= 1) {   // dry patch: blob of the sun-bleached tone (tone 3)
        const bx = 1 + (h4 >>> 4) % 3, by = 2 + (h4 >>> 7) % 3;
        for (const [dx, dy] of [[1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [3, 1], [1, 2], [2, 2]]) at(bx + dx, by + dy, 3);
      } else if (kind === 2 || kind === 3 || kind === 6) {   // lush clump: dark blob with two light blade tips
        const bx = 1 + (h4 >>> 4) % 3, by = 2 + (h4 >>> 7) % 3;
        for (const [dx, dy] of [[0, 1], [1, 1], [2, 1], [3, 1], [0, 2], [1, 2], [2, 2], [1, 0], [2, 0]]) at(bx + dx, by + dy, -2);
        at(bx + 1, by - 1, 2); at(bx + 2, by - 1, 2);
      } else if (kind === 4 && land !== 'woods') {   // a bluebell: 2x2, pale blue-violet (never yellow: coins are yellow)
        const bx = 1 + (h4 >>> 4) % 5, by = 1 + (h4 >>> 7) % 5;
        ov[by * 8 + bx] = [226, 232, 255]; ov[by * 8 + bx + 1] = ov[(by + 1) * 8 + bx] = ov[(by + 1) * 8 + bx + 1] = [138, 150, 226];
      } else if (kind === 5) {   // short-grass flecks: light blades with a dark foot in a loose line
        const bx = 1 + (h4 >>> 4) % 4, by = 1 + (h4 >>> 7) % 4;
        for (let q = 0; q < 3; q++) { at(bx + q * 2 - (q > 1 && bx > 2 ? 1 : 0), by + (q & 1), 2); at(bx + q * 2 - (q > 1 && bx > 2 ? 1 : 0), by + (q & 1) + 1, -1); }
      }
      if (worn) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {   // trampled edge: 1-3 px deep, ragged, with soil specks
        const dd = Math.min(worn & 1 ? y : 9, worn & 2 ? 7 - x : 9, worn & 4 ? 7 - y : 9, worn & 8 ? x : 9);
        if (dd > 2) continue;
        const q = hash(t.x * 8 + x + 41, t.z * 8 + y + 59) % 10;
        if (dd === 0 ? q < 7 : dd === 1 ? q < 4 : q < 1) tone[y * 8 + x] = 3;
        if (dd < 2 && q === 9) ov[y * 8 + x] = [140, 118, 76];
      }
      if ((h3 >>> 22) % 24 === 0 && land !== 'woods') {   // a pebble: two pale pixels over two shadow pixels
        const px2 = 1 + (h3 >>> 25) % 5, py2 = 1 + (h3 >>> 28) % 5;
        ov[py2 * 8 + px2] = ov[py2 * 8 + px2 + 1] = [178, 176, 160]; ov[(py2 + 1) * 8 + px2] = ov[(py2 + 1) * 8 + px2 + 1] = [118, 124, 104];
      }
      }
    }
    const sm = [0, 0, 0];   // soil: the tile's mean colour, so the furrows can be drawn clean over the sheet's noise
    const sx0 = soil ? (wet ? 0 : 4) * 8 + (h % 4) * 8 : (h % 4) * 8, sy0 = soil && wet ? 8 : 0;
    if (soil) { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const si = ((sy0 + y) * W + sx0 + x) * 4; sm[0] += d[si] / 64; sm[1] += d[si + 1] / 64; sm[2] += d[si + 2] / 64; } }
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const si = ((sy0 + y) * W + sx0 + x) * 4, oi = (y * 8 + x) * 4;
      let r = d[si], g = d[si + 1], b = d[si + 2];
      if (!soil) {
        const m = meadow(t.x * 8 + x, t.z * 8 + y), sh = m < 0.36 ? -1 : m > 0.64 ? 1 : 0;
        const k = grassIdx.get((r << 16) | (g << 8) | b);
        if (stonePx(c, land, t.x * 8 + x, t.z * 8 + y)) {
          // gravel, with grass only in the lush patches of the noise
          if (m < 0.6 || k === undefined) { const q = hash(((t.x * 8 + x) >> 1) + 3, ((t.z * 8 + y) >> 1) + 5) % 13; /* 2x2 px clumps, not single pixels */ [r, g, b] = GRAVEL[q === 0 ? 0 : q === 1 ? 4 : Math.min(3, (k || 2) - 1 + (m > 0.45 ? 1 : 0))]; }
          else if (sh) [r, g, b] = RAMP[Math.max(0, Math.min(RAMP.length - 1, k + sh))];
        } else {
          // calm lawn: the sheet's speckle is pulled 55% toward the mean, then big soft patches lean a little darker or lighter
          // v1.6: the sheet's speckle is nearly gone (25%); the big soft patches (noise sampled in 2x2 px blocks, so they have
          // chunky edges) carry the variation, and the baked clusters above add the small life
          r = GM[0] + (r - GM[0]) * 0.25; g = GM[1] + (g - GM[1]) * 0.25; b = GM[2] + (b - GM[2]) * 0.25;
          const X2 = ((t.x * 8 + x) >> 1) << 1, Z2 = ((t.z * 8 + y) >> 1) << 1, mp = meadow(X2, Z2), s2 = mp < 0.33 ? -2 : mp < 0.43 ? -1 : mp > 0.67 ? 2 : mp > 0.57 ? 1 : 0;
          const tn = tone[y * 8 + x], st = s2 + (tn === 3 ? 0 : tn);
          for (let q = st; q < 0; q++) { r *= 0.93; g *= 0.95; b += 3; }
          for (let q = st; q > 0; q--) { r = r * 1.04 + 3; g = g * 1.04 + 3; b *= 0.96; }
          if (tn === 3) { r = r * 1.03 + 12; g = g + 5; b = b * 0.86; }   // dry, sun-bleached
          // big zones (about 10 cells across): warm yellow-green meadow, cool blue-green meadow. The edge is ragged: the
          // threshold jitters per 2x2 px block, so the border is a dither of art pixels, never a gradient
          const zn = vnoiseP(X2 + 400, Z2 + 250, 96) * 0.7 + vnoiseP(X2 * 1.9 + 90, Z2 * 1.9 + 30, 96) * 0.3, jit = (hash((X2 >> 1) + 5, (Z2 >> 1) + 9) % 100) / 100 * 0.08 - 0.04;
          const zs = zn + jit > 0.58 ? 1 : zn + jit < 0.42 ? -1 : 0;
          if (zs > 0) { r += 8; g += 2; b -= 8; } else if (zs < 0) { r -= 8; g -= 1; b += 8; }
          // (woods: the mossy tint is added by the ground shader, so it can fade across the land border)
          const o2 = ov[y * 8 + x]; if (o2) [r, g, b] = o2;
          if (shS && y === 0) { r *= 0.8; g *= 0.84; b *= 0.86; }   // the bed's shadow
        }
        const pc = road && pathPx(t.x * 8 + x, t.z * 8 + y, x, y, rm, rc);
        if (pc) [r, g, b] = pathTint(pc, land);
        if (((rim & 1) && y === 0) || ((rim & 2) && x === 7) || ((rim & 4) && y === 7) || ((rim & 8) && x === 0)) { r = Math.min(255, r * 1.16 + 10); g = Math.min(255, g * 1.12 + 10); b = b * 1.02 + 4; }
      } else {
        // The raised edge of a bed is real geometry now (buildLip: one art pixel wide and tall along the outer edge of a merged
        // field), so the tile itself is flat earth with ridges to the very edge.
        const rim = 1, face = false;
        // ridges: rows of soil mounds, one every 4 rows (lit top-left ridge, side, dark furrow, side). The mounds end in a gap
        // every 8 px, staggered row to row. Rows and columns count from the world, so the ridges run on across merged plots.
        const py = t.z * 8 + y, X = t.x * 8 + x, mound = ((X + ((py >> 2) & 1) * 4) & 7) !== 7;
        const f = face ? 1 : [mound ? 1.42 : 1.12, mound ? 1.2 : 1.04, 0.82, 1.0][py & 3];
        r = (sm[0] + (r - sm[0]) * 0.35) * f * rim; g = (sm[1] + (g - sm[1]) * 0.35) * f * rim; b = (sm[2] + (b - sm[2]) * 0.35) * f * rim;
        if (wet) { r *= 0.74; g *= 0.8; b = b * 0.92 + 5; }   // wet earth: clearly darker and a little cooler
      }
      o[oi] = r; o[oi + 1] = g; o[oi + 2] = b; o[oi + 3] = 255;
    }
    if (road) for (let k = 0; k < 2; k++) {   // a couple of pebbles, clear of the edges
      const p = hash(t.x * 31 + k * 17, t.z * 29 + k * 11); if (p % 5 === 0) continue;
      const x = 2 + p % 4, y = 2 + (p >> 3) % 3;
      for (const [yy, [r, g, b]] of [[y, PEBBLE[(p >> 6) & 1]], [y + 1, PATH[1]]].map(([yy, c]) => [yy, pathTint(c, land)])) { const oi = (yy * 8 + x) * 4; o[oi] = r; o[oi + 1] = g; o[oi + 2] = b; }
    }
    c.g.putImageData(img, px, pz);
    if (!soil && !road && stonePx(c, land, t.x * 8 + 4, t.z * 8 + 4) === 0 && (h >> 4) % 9 === 0) c.g.drawImage(E(), ((h >> 7) % 6) * 8, 16, 8, 8, px, pz, 8, 8);
  }
  // Only the chunks that may have changed are looked at (cell by cell, against the key each cell was drawn with): the chunks an event
  // touched, every chunk after a build or a land change, and one more chunk every few frames as a safety net for anything unannounced.
  function scanChunk(c) {
    for (let lx = 0; lx < CS; lx++) for (let lz = 0; lz < CS; lz++) { const t = tileAt(curS, c.cx * CS + lx, c.cz * CS + lz); if (t) drawTile(t, c); }
  }
  function finishChunk(c) {
    if (c.dirty) { c.t.needsUpdate = true; c.dirty = false; updateOcc(c); }
    if (c.landDirty) buildLand(c);
    if (c.decoDirty) { buildDeco(c); c.decoDirty = false; }
    if (c.lipDirty) buildLip(c);
  }
  // ---------- the raised edge of soil beds ----------
  // Every soil cell is cut into 8x8 art pixels. A pixel of soil with a non-soil pixel among its 8 neighbours is raised by one art
  // pixel (LIP = 1/8): that is the outer edge of a merged field, with filled corners and no gaps or overlaps, and it works for any
  // soil cell, wherever its chunk is. Faces: a top (lit), and a side face wherever the next pixel is not raised (outer and inner).
  // Light comes from the north-west: north and west faces are lit, south and east faces dark. One merged mesh per chunk (runs of
  // equal pixels are one quad), one shared material, rebuilt only when a soil cell of the chunk changes.
  const LIP = 1 / 8;
  let lipMat = null, lipCol = null;
  function lipColors() {   // [class][face] -> [r, g, b] 0..1. class 1 dry earth, 2 wet earth, 3 grass blades on the far edge; face 0 top, 1 N, 2 E, 3 S, 4 W
    if (lipCol) return lipCol;
    if (!envPx) envSetup();
    const mean = (x0, y0) => { const m = [0, 0, 0]; for (let y = 0; y < 8; y++) for (let x = 0; x < 32; x++) { const i = ((y0 + y) * envPx.width + x0 + x) * 4; for (let k = 0; k < 3; k++) m[k] += envPx.data[i + k] / 256; } return m; };
    const dry = mean(32, 0), w = mean(0, 8), wet = [w[0] * 0.74, w[1] * 0.8, w[2] * 0.92 + 5];   // the same wet grade as the ridges
    const F = [1, 1, 0.78, 0.74, 0.94], mk = c => F.map(f => c.map(v => Math.min(255, v * f) / 255));
    const gr = mk(dry).map((c, i) => i ? c : RAMP[2].map(v => v / 255));
    return lipCol = [null, mk(dry), mk(wet), gr];
  }
  function buildLip(c) {
    c.lipDirty = false;
    if (c.lip) { root.remove(c.lip); c.lip.geometry.dispose(); c.lip = null; }
    const x0 = c.cx * CS, z0 = c.cz * CS, M = CS + 2, nz = CS * 8, K = new Uint8Array(M * M);   // soil cells of the chunk and a 1-cell margin: 0 none, 1 dry, 2 wet
    let any = false;
    for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
      const x = x0 + i - 1, z = z0 + j - 1; if (!isSoil(x, z)) continue;
      const p = plotAt(curS, x, z); K[i * M + j] = p && p.crop && p.crop.wet > 0 && p.crop.g < 1 ? 2 : 1;
      if (i > 0 && i <= CS && j > 0 && j <= CS) any = true;
    }
    if (!any) return;
    const kAt = (sx, sz) => K[((sx >> 3) + 1) * M + (sz >> 3) + 1];   // soil kind of a pixel (local pixel coordinates, -8 .. nz + 7)
    const raised = (sx, sz) => kAt(sx, sz) > 0 && !(kAt(sx - 1, sz - 1) && kAt(sx, sz - 1) && kAt(sx + 1, sz - 1) && kAt(sx - 1, sz) && kAt(sx + 1, sz) && kAt(sx - 1, sz + 1) && kAt(sx, sz + 1) && kAt(sx + 1, sz + 1));
    // top class: soil kind, or 3 for the grass blades that hang over the far edge (the same pixels the painted bed used)
    const topK = (sx, sz) => (sz & 7) === 0 && !kAt(sx, sz - 8) && hash(x0 * 8 + sx, z0 + (sz >> 3)) % 4 === 0 ? 3 : kAt(sx, sz) + 4 * (1 + hash(x0 * 8 + sx + 7, z0 * 8 + sz + 3) % 3);   // earth tops vary a little from pixel to pixel (k >> 2: 1..3), so the edge is not one flat colour
    const COL = lipColors(), pos = [], col = [], idx = [], TONE = [1, 1.1, 1.22, 1.34], topRgb = k => k === 3 ? COL[3][0] : COL[k & 3][0].map(v => Math.min(1, v * TONE[k >> 2]));
    const quad = (a, b, cc, d, rgb) => { const n = pos.length / 3; pos.push(...a, ...b, ...cc, ...d); for (let q = 0; q < 4; q++) col.push(...rgb); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    // tops: a pixel with no raised pixel to its left or right is part of a vertical strip (runs along z); the rest run along x
    const vert = (sx, sz) => raised(sx, sz) && !raised(sx - 1, sz) && !raised(sx + 1, sz);
    for (let sz = 0; sz < nz; sz++) for (let sx = 0; sx < nz;) {
      if (!raised(sx, sz) || vert(sx, sz)) { sx++; continue; }
      const k = topK(sx, sz); let e = sx + 1; while (e < nz && raised(e, sz) && !vert(e, sz) && topK(e, sz) === k) e++;
      const ax = x0 + sx / 8, bx = x0 + e / 8, az = z0 + sz / 8, bz = z0 + (sz + 1) / 8;
      quad([ax, LIP, az], [bx, LIP, az], [bx, LIP, bz], [ax, LIP, bz], topRgb(k)); sx = e;
    }
    for (let sx = 0; sx < nz; sx++) for (let sz = 0; sz < nz;) {
      if (!vert(sx, sz)) { sz++; continue; }
      const k = topK(sx, sz); let e = sz + 1; while (e < nz && vert(sx, e) && topK(sx, e) === k) e++;
      const ax = x0 + sx / 8, bx = x0 + (sx + 1) / 8, az = z0 + sz / 8, bz = z0 + e / 8;
      quad([ax, LIP, az], [bx, LIP, az], [bx, LIP, bz], [ax, LIP, bz], topRgb(k)); sz = e;
    }
    [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dz], d) => {   // sides: N, E, S, W; runs of one kind along the edge
      const alongX = dz !== 0, face = (sx, sz) => sx >= 0 && sz >= 0 && sx < nz && sz < nz && raised(sx, sz) && !raised(sx + dx, sz + dz) ? kAt(sx, sz) : 0;
      for (let a = 0; a < nz; a++) for (let b = 0; b < nz;) {
        const sx = alongX ? b : a, sz = alongX ? a : b, k = face(sx, sz); if (!k) { b++; continue; }
        let e = b + 1; while (e < nz && face(alongX ? e : a, alongX ? a : e) === k) e++;
        const rgb = COL[k][d + 1];
        if (alongX) { const z = z0 + (dz > 0 ? sz + 1 : sz) / 8, p = x0 + b / 8, q = x0 + e / 8; quad([p, 0, z], [q, 0, z], [q, LIP, z], [p, LIP, z], rgb); }
        else { const x = x0 + (dx > 0 ? sx + 1 : sx) / 8, p = z0 + b / 8, q = z0 + e / 8; quad([x, 0, p], [x, 0, q], [x, LIP, q], [x, LIP, p], rgb); }
        b = e;
      }
    });
    if (!idx.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeBoundingSphere();
    if (!lipMat) lipMat = new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide});
    c.lip = new THREE.Mesh(g, lipMat); root.add(c.lip);
  }
  function flushGround() {
    for (const c of chunkV.values()) if (c.scan) { c.scan = false; scanChunk(c); }
    for (const c of chunkV.values()) if (c.dirty || c.landDirty || c.decoDirty || c.lipDirty) finishChunk(c);
  }
  function markCell(x, z) {   // a cell changed: the chunks within 2 cells of it may draw it differently (edges, rims, tufts)
    for (let dx = -2; dx <= 2; dx += 2) for (let dz = -2; dz <= 2; dz += 2) { const c = chunkV.get(Math.floor((x + dx) / CS) + ',' + Math.floor((z + dz) / CS)); if (c) c.scan = true; }
    featDirty.add(Math.floor(x / CS) + ',' + Math.floor(z / CS));
  }
  function markAll() { for (const [k, c] of chunkV) { c.scan = true; featDirty.add(k); } }
  const GROUND_EV = new Set(['tile', 'feat', 'ground', 'build', 'built']);
  function markEvents(events) {
    for (const e of events) {
      if (e.type === 'tile' || e.type === 'feat') markCell(e.x, e.z);
      else if (e.type === 'ground' || e.type === 'build' || e.type === 'built') markAll();
    }
  }
  let sweepN = 0, sweepI = 0;
  function sweep() {   // every 6th frame one more chunk is checked from scratch
    if (sweepN++ % 6 || !chunkV.size) return;
    const ks = [...chunkV.keys()]; sweepI = (sweepI + 1) % ks.length; const k = ks[sweepI]; chunkV.get(k).scan = true; featDirty.add(k);
  }
  function redrawGround(s, force) {   // everything that has a view is looked at again (force: every cell is drawn anew)
    curS = s; landRefresh(s);
    for (const k of [...boughtKeys]) if (!chunkV.has(k)) { const [a, b] = k.split(',').map(Number); chunkView(a, b); }
    for (const [k, c] of chunkV) { if (force) c.keys.fill(''); c.scan = true; featDirty.add(k); }
    flushGround();
  }

  // ---------- grass tufts, flowers, pebbles: farmdeco8 sprites standing on grass cells, swaying in the wind ----------
  // One mesh per chunk. Each thing is a quad whose corners are pushed out in view space, like THREE.Sprite, so it
  // faces the camera with its feet on the ground; the top corners lean with the wind.
  // Every one is a card from the vegetation atlas (REG.deco, 16 px per unit: the one fine pixel size of the lawn), standing on the grass facing the camera.
  const DECO = [   // [REG.deco index, sways, weight]: tuft, small tuft, tall tuft, sprout, white flower, pink flower, dandelion, pebble, mushrooms
    [1, 1, 30], [0, 1, 22], [2, 1, 9], [3, 1, 8],
    [4, 1, 6], [5, 1, 5], [6, 1, 6], [7, 0, 4], [8, 0, 2],
  ];
  const DECO_SUM = DECO.reduce((a, d) => a + d[2], 0);
  const decoU = {time: {value: 0}, map: {value: null}, spriteTilt};
  const decoMats = {};
  // Pop-in of new land's plants: each vertex carries `grow` = (foot x, foot z, start time). Start time 0 = not growing (full size, the normal case);
  // later than uGrow = still hidden (scale 0); it then grows from scale 0 to exactly 1 over uGDur seconds (a small overshoot and squash while uGOver is 1).
  // The clock is growClock (view-side seconds that advance with every frame's dt, so the test clock and a frozen dev clock both drive it).
  let growClock = 100;   // seconds; advances with every frame dt (render). Start times above 0.5 mean growing
  const growU = {value: 0}, growDur = {value: 0.3}, growOver = {value: 1};
  function decoMaterial(sheet = 'farmdeco8') {   // one per sheet; time and tilt are shared
    if (decoMats[sheet]) return decoMats[sheet];
    if (sheet === 'feat16') featSheet(); if (sheet === 'deco16') decoSheet();
    const u = {time: decoU.time, uWindT: WIND.time, uWindK: WIND.k, uGrassK: GRASS.k, uGT: GRASS.t, uGrow: growU, uGDur: growDur, uGOver: growOver, spriteTilt, map: {value: aa(new THREE.Texture(imgs[sheet]))}, fogColor: {value: new THREE.Color()}, fogNear: {value: 1}, fogFar: {value: 2}}; u.map.value.needsUpdate = true;
    return decoMats[sheet] = new THREE.ShaderMaterial({
      uniforms: u, fog: true,
      side: THREE.DoubleSide,
      vertexShader: `attribute vec2 corner; attribute float sway; attribute vec4 vc; attribute vec3 grow; uniform float time; uniform float spriteTilt, uGrassK, uGT, uGrow, uGDur, uGOver; varying vec2 vUv; varying vec3 vShade;
        #include <fog_pars_vertex>
        ${WIND_GLSL}
        void main() {
          vUv = uv; vShade = vc.rgb;
          // new land's plants grow from nothing about their feet (grow.xy), one by one, once the land has settled
          float gs = 1.0, gy = 1.0;
          if (grow.z > 0.5) { float p = clamp((uGrow - grow.z) / uGDur, 0.0, 1.0), q = p - 1.0; if (p < 1.0) { gs = 1.0 + (1.0 + 1.2 * uGOver) * q * q * q + (1.2 * uGOver) * q * q; gy = gs * (1.0 + 0.12 * uGOver * sin(3.14159 * p)); } }
          vec3 ft = vec3(grow.x, 0.0, grow.y), pw = grow.z > 0.5 ? ft + (position - ft) * vec3(gs, gy, gs) : position;
          vec2 cr = corner * vec2(gs, gy);
          vec4 mv = modelViewMatrix * vec4(pw, 1.0);
          vec2 wd = (viewMatrix * vec4(WDIR.x, 0.0, WDIR.y, 0.0)).xy;   // the shared wind, in view space
          // h: height above the feet (a card's corner, or the lift of a solid shape). Trees and bushes (sway 0.3 to 1) lean a little with the shared wind.
          // Grass, ferns, flowers and ivy (sway above 1) bend much more: the base stays put (h to the power 1.5), a gust rolls across the field as a wave
          // (the phase follows the position along the wind), each tuft a little out of phase; all smooth, in view space (the texels stay crisp).
          float h = cr.y + vc.w * gy, amp = windAmp(position.xz, uWindT), g = clamp(sway - 1.0, 0.0, 1.5);
          float ph = fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
          float wave = 0.5 + 0.5 * sin(dot(position.xz, WDIR) * 0.9 - uGT * 2.3 + ph * 0.3);
          float bend = min(sway, 1.0) * h * 0.045 * amp + g * pow(max(h, 0.0), 1.5) * uGrassK * (0.07 + 0.11 * amp + 0.13 * wave + 0.035 * sin(uGT * 1.9 + ph));
          mv.xy += cr + wd * bend;
          vec4 mvPosition = mv;
          #include <fog_vertex>
          gl_Position = projectionMatrix * mv;
          ${TILT_DEPTH('mv', 'cr.y')}
        }`,
      fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec3 vShade;
        #include <fog_pars_fragment>
        ${AA_GLSL}
        void main() { vec4 c = aaTex(map, vUv); if (c.a < 0.5) discard; gl_FragColor = vec4(c.rgb * vShade, 1.0);
          #include <fog_fragment>
        }`,
    });
  }
  // One sheet for every wild thing standing in a chunk, so a chunk draws them in one call: trees16 on top, wild8 (bushes, flowers) below it.
  function featSheet() {
    if (imgs.feat16) return imgs.feat16;
    const a = imgs.trees16, b = imgs.wild8, c = document.createElement('canvas'); c.width = Math.max(a.width, b.width, VW); c.height = a.height + b.height + VH;
    const g = c.getContext('2d'); g.drawImage(a, 0, 0); g.drawImage(b, 0, a.height); g.drawImage(vegAtlas(), 0, a.height + b.height); return imgs.feat16 = c;
  }
  function decoSheet() {   // the lawn's sheet is the vegetation atlas itself
    return imgs.deco16 || (imgs.deco16 = vegAtlas());
  }
  const featRect = art => art[0] === 'trees16' ? [art[2] * 16, art[3] * 32, 16, 32] : [art[2] * 8, imgs.trees16.height + art[3] * 8, 8, 8];   // the cell of a feature's art on the feat16 sheet (x, y, w, h in px)
  // a merged mesh of ground-standing cards on the feat16 sheet: items [{art, x, z, sway, flip, h}] (h: draw only the bottom h px of a tall cell)
  function cardMesh(items, solids) {   // solids: [fn(vb)] low-poly trees and bushes added to the same mesh (one draw call)
    const W = featSheet().width, H = imgs.feat16.height, vb = new VB(W, H, imgs.trees16.height + imgs.wild8.height), pos = vb.pos, cor = vb.cor, uv = vb.uv, sw = vb.sw, idx = vb.idx;
    for (const it of items) {
      const [rx, ry, rw, rh] = featRect(it.art), vis = it.h || rh, i = pos.length / 3, hw = rw / 2 * PX;
      const u0 = rx / W, u1 = (rx + rw) / W, v1 = 1 - (ry + rh - vis) / H, v0 = 1 - (ry + rh) / H, f = it.flip;
      for (const [cxo, cyo, uu, vv] of [[-hw, 0, f ? u1 : u0, v0], [hw, 0, f ? u0 : u1, v0], [hw, vis * PX, f ? u0 : u1, v1], [-hw, vis * PX, f ? u1 : u0, v1]]) {
        pos.push(it.x, 0, it.z); cor.push(cxo, cyo); uv.push(uu, vv); sw.push(it.sway || 0); vb.vc.push(1, 1, 1, 0);
      }
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    for (const f of solids || []) { const n0 = vb.n; f(vb); if (f.at) anchor(vb, n0, f.at[0], f.at[1]); }
    vb.anch = true; return vegMesh(vb, 'feat16');
  }
  // which vertices of a merged vegetation mesh stand on one foot point (x, z): a solid's vertices are spread around it, and the pop-in grows them about it
  const anchor = (vb, n0, x, z) => (vb.ancR || (vb.ancR = [])).push([n0, vb.n, x, z]);
  const atFoot = (x, z, f) => (f.at = [x, z], f);   // a solid builder that remembers its foot point (see cardMesh)
  function vegMesh(vb, sheet) {
    if (!vb.idx.length) return null;
    const g = new THREE.BufferGeometry();
    // grow (see decoMaterial): foot point and start time. Zero (not growing) unless the mesh is one of a chunk's own plants; a land rise fills the start times in (stampGrow)
    const n = vb.pos.length / 3, gr = new Float32Array(n * 3);
    if (vb.anch) {
      for (let i = 0; i < n; i++) { gr[i * 3] = vb.pos[i * 3]; gr[i * 3 + 1] = vb.pos[i * 3 + 2]; }   // a card's position is its foot
      for (const [a, b, x, z] of vb.ancR || []) for (let i = a; i < b; i++) { gr[i * 3] = x; gr[i * 3 + 1] = z; }
    }
    g.setAttribute('grow', new THREE.Float32BufferAttribute(gr, 3));
    g.setAttribute('position', new THREE.Float32BufferAttribute(vb.pos, 3)); g.setAttribute('corner', new THREE.Float32BufferAttribute(vb.cor, 2));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(vb.uv, 2)); g.setAttribute('sway', new THREE.Float32BufferAttribute(vb.sw, 1)); g.setAttribute('vc', new THREE.Float32BufferAttribute(vb.vc, 4)); g.setIndex(vb.idx);
    const m = new THREE.Mesh(g, decoMaterial(sheet)); cullSphere(g); return m;
  }
  // The quads stand up and lean in view space, so the sphere of the feet is made 5 cells wider (a card is 2 cells tall at most, a rising chunk drops 4)
  function cullSphere(g) { g.computeBoundingSphere(); g.boundingSphere.radius += 5; }

  // ---------- wind trails: thin white streaks that drift across the farm with the wind, now and then ----------
  // One mesh, one draw call, nothing rebuilt: six slots (a new streak every 8 to 21 s, each alive about 6 s, so there are
  // about two on the 20 x 20 patch at any time). The shader works out where each slot's streak is from the shared wind
  // clock alone (start spot, height, length, an optional curl loop), so it is the same on every run of the virtual clock.
  // Shader effect, so it is smooth at screen resolution: no snapping to the pixel grid, a thin line whose alpha falls off softly
  // along it and across it (anti-aliased by the falloff itself).
  const TR_N = 6, TR_S = 40, trailU = {uOrg: {value: Array.from({length: TR_N}, () => new THREE.Vector2())}, uDim: {value: 1}}, trailC = new Array(TR_N).fill(NaN);
  const trailMesh = (() => {
    const tr = [], idx = [];
    for (let s = 0; s < TR_N; s++) for (let j = 0; j <= TR_S; j++) {
      const i = tr.length / 3; tr.push(s, j / TR_S, -1, s, j / TR_S, 1);
      if (j < TR_S) idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(tr.length), 3)); g.setAttribute('tr', new THREE.Float32BufferAttribute(tr, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: {uWindT: WIND.time, uWindK: WIND.k, ...trailU}, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 tr; uniform vec2 uOrg[6]; varying float vA, vX;
        ${WIND_GLSL}
        float hh(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5); }
        vec3 pathAt(float d, vec4 q, vec2 p0, float y0) {
          // One curl loop: the line enters it along its own direction, goes once round a 0.25-unit circle and leaves the same way
          // (no sharp corner), drifting a little forward so it reads as a curl. The loop lies almost flat (0.95 to the side, 0.3 up),
          // so from every camera pitch (25 to 85 degrees) it shows as an open loop; an upright loop folded into a hook from above.
          float al = d, lp = 0.0;
          if (q.y > 0.5) { float r = 0.25, e = clamp(d - q.x, 0.0, 6.2832 * r), ph = e / r; al = d - 0.7 * e + r * sin(ph); lp = r * (1.0 - cos(ph)) * q.w; }
          vec2 xz = p0 + WDIR * al + vec2(-WDIR.y, WDIR.x) * (0.18 * sin(d * 1.3 + q.z) + 0.95 * lp);
          return vec3(xz.x, y0 + 0.3 * abs(lp) + 0.08 * sin(d * 0.9 + q.z), xz.y);
        }
        void main() {
          float slot = tr.x, per = 8.0 + 2.6 * slot, life = 6.0, tt = uWindT + slot * 4.3, c = floor(tt / per), age = tt - c * per;
          float sd = slot * 31.7 + mod(c, 997.0) * 7.13;   // mod: the hash stays accurate after hours of play
          vec2 p0 = uOrg[int(slot + 0.5)] + vec2(hh(sd + 1.0), hh(sd + 2.0)) * 20.0 - WDIR * 3.0;
          float y0 = 0.45 + 0.9 * hh(sd + 3.0), speed = 0.75 + 0.35 * hh(sd + 7.0), len = 2.6 + 1.6 * hh(sd + 8.0);
          vec4 q = vec4(1.2 + 1.6 * hh(sd + 4.0), step(0.45, hh(sd + 5.0)), hh(sd + 6.0) * 6.28, hh(sd + 9.0) < 0.5 ? -1.0 : 1.0);   // w: which side the loop curls to
          float d = age * speed + 0.2 - (1.0 - tr.y) * len;
          vA = smoothstep(0.0, 0.8, age) * (1.0 - smoothstep(life - 1.0, life, age)) * smoothstep(0.0, 0.3, tr.y) * smoothstep(1.0, 0.7, tr.y) * step(age, life);
          vec3 p = pathAt(d, q, p0, y0), t3 = pathAt(d + 0.03, q, p0, y0) - pathAt(d - 0.03, q, p0, y0);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vec2 tv = (viewMatrix * vec4(t3, 0.0)).xy; tv = length(tv) < 1e-4 ? vec2(1.0, 0.0) : normalize(tv);
          mv.xy += vec2(-tv.y, tv.x) * tr.z * ${PX_S * 1.2}; vX = tr.z;   // a thin line about 0.15 of a cell wide (a shader effect, not art pixels), the soft edge is inside it
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform float uDim; varying float vA, vX;
        void main() { float x = abs(vX), a = vA * (1.0 - x * x) * (1.0 - x * x); if (a < 0.003) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, 0.9 * a * uDim); }`,
    }));
    m.frustumCulled = false; m.renderOrder = 1; return m;
  })();
  root.add(trailMesh);
  function stepWind(now) {   // the shared wind clock, and the trails' area and night dimming; reduced motion: no sway, no trails
    const calm = calmMQ.matches; WIND.time.value = now / 1000; GRASS.k.value = calm ? 0.3 : 1; GRASS.t.value = calm ? now / 2800 : now / 1000;   // reduced motion: the grass still moves, slower and smaller
     WIND.k.value = calm ? 0 : 1; LANTERN.k.value = calm ? 0.25 : 1; trailMesh.visible = !calm && GQ().trails > 0;
    // A streak starts in a 20 x 20 patch around the view (the patch moves in 10-unit steps). Each slot keeps the patch it started in
    // (uOrg) until its next streak begins, so a streak never slides with the camera and never jumps when the view crosses a step.
    // The shader's cycle number is worked out here the same way; a slot is invisible (alpha 0) when its cycle changes.
    for (let sl = 0; sl < TR_N; sl++) {
      const c = Math.floor((WIND.time.value + sl * 4.3) / (8 + 2.6 * sl));
      if (c !== trailC[sl]) { trailC[sl] = c; trailU.uOrg.value[sl].set(Math.round(view.x / 10) * 10 - 10, Math.round(view.z / 10) * 10 - 10); }
    }
    trailU.uDim.value = 1 - 0.6 * nightK;
  }

  // ---------- natural features: trees and rocks (trees16) and bushes and flowers (wild8) as sprite cards, per chunk ----------
  // Rebuilt only when something in the chunk changes (a stage, a mark, a pick), checked a few times a second.
  const ROCK_COL = {stone: 1, copper: 2, iron: 3, gem: 4, fossil: 5};   // trees16 row 3: column 0 is the empty rock (rubble)
  const TREE_PX = [[5, 11, 20, 25], [5, 11, 24, 30], [5, 11, 22, 29]];   // art px drawn per species (oak, pine, birch) by stage: stump, sapling, young, mature
  const featV = new Map();   // chunk key -> {key, cards, sh, hits}
  const featArt = n => {
    if (n.k === 'bush') { const B = BUSHES[n.v]; if (!B) return null; return n.g >= 1 ? (n.o && B.rare && B.rare.item === n.o ? B.rare.art : B.art[1]) : B.art[0]; }
    if (n.k === 'flower') return n.g >= 1 ? ['wild8', 8, Math.max(0, FLOWERS.indexOf(n.v)), 1] : null;
    if (n.k === 'tree') return ['trees16', 16, featStage(n), (n.v | 0) % 3];
    if (n.k === 'rock') return ['trees16', 16, featStage(n) ? ROCK_COL[n.v] || 1 : 0, 3];
    return null;
  };
  // height of a tree or rock in art px (a tool mark sits on top of it; picking uses it too)
  const featPx = n => n.k === 'tree' ? TREE_PX[(n.v | 0) % 3][featStage(n)] : featStage(n) ? (n.v === 'gem' ? 12 : 10) : 5;
  const featJit = (x, z) => { const j = hash(x, z) % 5 - 2; return [Math.round(j * 0.8) * PX, Math.round(((j * 7) % 5 - 2) * 0.32) * PX]; };   // a little offset inside the cell (whole art pixels) so a grove isn't a grid
  // v1.3: a cell whose feature changed (grew a stage, chopped, mined, cleared, sprouted) is drawn on its own while it
  // animates: the old look shrinks away and the new one grows in, then it joins its chunk's merged mesh again.
  const featTr = new Map();   // cell key -> {obj, until}
  const markSp = new Map();   // cell key -> the tool mark sprite over a marked tree or rock
  const featLook = t => {
    const art = featArt(t.n);
    return {art, k: t.n.k, v: t.n.v, st: featStage(t.n), mush: t.n.k === 'bush' && t.n.v === 'mushroom' ? (t.n.o ? 2 : 1) : 0, x: t.x, z: t.z, flip: t.n.k === 'flower' || t.n.k === 'bush' ? hash(t.x, t.z) & 1 : 0, sig: t.n.k + (art ? art.join() : '')};
  };
  // Soft round shadows under the trees and rocks of a chunk, one merged mesh (one draw call); the size follows the crown or
  // the stone. Same soft round look as the farmer's and the pets' shadows (Binaya, 2026-11-27: "fix the shadows on trees and rocks").
  const FEAT_SH = {tree0: 0.55, tree1: 0.9, tree2: 1.25, tree3: 1.75, rock0: 0.8, rock1: 1.3};
  let featShTex = null;
  function featShadowTex() {   // a fuller soft disc than the sprites' shadow: dark under the crown, a long soft edge
    if (featShTex) return featShTex;
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(0.45, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return featShTex = new THREE.CanvasTexture(c);
  }
  let featShMat = null;
  function featShadows(list) {   // list: [{k, stage, x, z}]; null when there is nothing to shade
    const pos = [], uv = [], idx = [], ctr = [];   // ctr: [centre x, centre z, radius, cell x, cell z] per shadow, for the land-rise pop-in
    for (const f of list) {
      const r = (FEAT_SH[f.k + f.stage] || 0) / 2; if (!r) continue;
      const [jx, jz] = featJit(f.x, f.z), cx = f.x + 0.5 + jx, cz = f.z + 0.5 + jz, n = pos.length / 3; ctr.push(cx, cz, r, f.x, f.z);
      pos.push(cx - r, 0.012, cz - r, cx + r, 0.012, cz - r, cx + r, 0.012, cz + r, cx - r, 0.012, cz + r); uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
    }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, featShMat || (featShMat = new THREE.MeshBasicMaterial({map: featShadowTex(), transparent: true, depthWrite: false}))); m.renderOrder = 1; m.userData.ctr = ctr; return m;
  }
  function featObj(f) {   // one feature on its own while it changes: a sprite drawn like its card (a rock or a flower: its own small mesh)
    if (!f.art) return null;
    if (f.k === 'rock' || f.k === 'flower' || f.mush) {
      featSheet(); const vb = new VB(imgs.feat16.width, imgs.feat16.height, imgs.trees16.height + imgs.wild8.height), seed = hash(f.x, f.z) % 997;
      if (f.k === 'rock') { const [jx, jz] = featJit(f.x, f.z); vegRock(vb, f.v, f.st, f.x + 0.5 + jx, f.z + 0.55 + jz, seed); }
      else if (f.k === 'flower') { const sd = Math.max(0, FLOWERS.indexOf(f.v)) + 6 * (hash(f.x, f.z) % 40); vegCrossed(vb, 'flower', f.x + 0.33, f.z + 0.6, sd, 1.4); vegCrossed(vb, 'flower', f.x + 0.7, f.z + 0.49, sd + 6, 1.4); }
      else vegSmall(vb, f.mush === 2 ? 9 : 8, f.x + 0.5, f.z + 0.55, seed, 0.4);
      const m = vegMesh(vb, 'feat16'); if (m) m.userData.shared = true; return m;
    }
    const sp = makeSprite(f.art); setArt(sp, f.art, undefined, !!f.flip);
    const [jx, jz] = f.k === 'tree' || f.k === 'rock' ? featJit(f.x, f.z) : [0, 0];
    sp.position.set(f.x + 0.5 + jx, 0, f.z + 0.55 + jz); return sp;
  }
  const dropFeatObj = o => { root.remove(o); if (o.userData.shared) o.geometry.dispose(); else o.material.dispose(); };   // a mesh shares the vegetation material
  function syncFeatures(s, now = vt) {
    const done = [];   // transitions that are over: their objects go once the chunk mesh holds the cell again
    for (const [c, tr] of featTr) if (now >= tr.until) { done.push(tr.obj); featTr.delete(c); featDirty.add(tr.k); }
    for (const k of featDirty) {
      if (!chunkV.has(k)) continue;   // no view yet (out of sight): looked at when it gets one
      featDirty.delete(k);
      const [cx, cz] = k.split(',').map(Number), tiles = [], look = new Map();
      for (let lx = 0; lx < CS; lx++) for (let lz = 0; lz < CS; lz++) { const t = tileAt(s, cx * CS + lx, cz * CS + lz); if (t && t.n) { tiles.push(t); look.set(t.x + ',' + t.z, featLook(t)); } }
      const prev = featWas.get(k); featWas.set(k, look);
      if (prev && !still() && !landGrow.has(k)) for (const c of new Set([...prev.keys(), ...look.keys()])) {
        const a = prev.get(c), b = look.get(c); if ((a && a.sig) === (b && b.sig)) continue;
        const tr = featTr.get(c), old = tr ? tr.obj : a && featObj(a);
        if (old) { if (!tr) root.add(old); featTr.delete(c); vanish(old, () => dropFeatObj(old)); }
        const o = b && featObj(b);
        if (o) { root.add(o); appear(o); featTr.set(c, {obj: o, until: now + 200, k}); }
      }
      let v = featV.get(k);
      if (!tiles.length) { if (v) { dropFeat(v); featV.delete(k); } }
      else {
        const list = tiles.filter(t => !featTr.has(t.x + ',' + t.z));   // cells still animating are drawn on their own
        const sig = GQ().veg + list.map(t => t.x + ':' + t.z + t.n.k[0] + featStage(t.n) + (t.n.o ? 'o' : '') + (t.n.k === 'rock' || t.n.k === 'tree' ? t.n.v : '')).join(',');
        if (!v || v.key !== sig) {
          if (v) dropFeat(v);
          v = {key: sig, hits: []}; featV.set(k, v);
          const cards = [], solids = [], q = GQ().veg;
          for (const t of list) {
            const a = featArt(t.n); if (!a) continue;
            if (t.n.k === 'tree' || t.n.k === 'rock') {
              const [jx, jz] = featJit(t.x, t.z), st = featStage(t.n), tree = t.n.k === 'tree', x = t.x + 0.5 + jx, z = t.z + 0.55 + jz;
              if (!tree) { const kind = t.n.v, seed = hash(t.x, t.z) % 997; solids.push(atFoot(x, z, vb => vegRock(vb, kind, st, x, z, seed))); }   // rocks are low-poly stones
              else if (tree && st > 1) { const kind = (t.n.v | 0) % 3, seed = hash(t.x, t.z) % 997; solids.push(atFoot(x, z, vb => vegTree(vb, kind, st, x, z, seed, q))); }   // young and mature trees are low-poly shapes
              else cards.push({art: a, x, z, sway: tree ? [0, 0.3, 0.45, 0.55][st] : 0, h: tree ? 0 : 16});
              v.hits.push({x, z, tx: t.x, tz: t.z, w: (tree && st > 1 ? 10 : 8) * PX, h: featPx(t.n) * PX});
            } else if (t.n.k === 'bush' && (t.n.v === 'berry' || t.n.v === 'herb')) { const x = t.x + 0.5, z = t.z + 0.55, herb = t.n.v === 'herb', ripe = t.n.g >= 1, seed = hash(t.x, t.z) % 997; solids.push(atFoot(x, z, vb => vegBush(vb, herb, ripe, x, z, seed, q))); }
            else if (t.n.k === 'flower') { const x = t.x + 0.5, z = t.z + 0.55, seed = Math.max(0, FLOWERS.indexOf(t.n.v)) + 6 * (hash(t.x, t.z) % 40); solids.push(atFoot(x, z, vb => { vegCrossed(vb, 'flower', x - 0.17, z + 0.05, seed, 1.4); vegCrossed(vb, 'flower', x + 0.2, z - 0.06, seed + 6, 1.4); })); }   // two flower clumps from the vegetation atlas
            else if (t.n.k === 'bush' && t.n.v === 'mushroom') { const x = t.x + 0.5, z = t.z + 0.55, glow = !!(t.n.o && BUSHES.mushroom.rare && t.n.o === BUSHES.mushroom.rare.item), seed = hash(t.x, t.z) % 997; solids.push(atFoot(x, z, vb => vegSmall(vb, glow ? 9 : 8, x, z, seed, 0.4))); }
            else cards.push({art: a, x: t.x + 0.5, z: t.z + 0.55, sway: t.n.k === 'flower' ? 1.4 : t.n.k === 'bush' ? 0.4 : 0, flip: hash(t.x, t.z) & 1});
          }
          v.cards = cardMesh(cards, solids); if (v.cards) { root.add(v.cards); stampGrow(v.cards.geometry, cx, cz); }
          v.sh = featShadows(tiles.filter(t => t.n.k === 'tree' || t.n.k === 'rock').map(t => ({k: t.n.k, stage: featStage(t.n), x: t.x, z: t.z}))); if (v.sh) root.add(v.sh);
        }
      }
      // marked trees and rocks wear the tool that will work them; a mark pops on and off
      const marked = new Set();
      for (const t of tiles) if (t.n.mark) {
        const c = t.x + ',' + t.z, tool = t.n.k === 'tree' ? 'axe' : 'pick', art = toolArt(tool, s.tools[tool] || 0); marked.add(c);
        let sp = markSp.get(c);
        if (!sp) { sp = makeSprite(art, undefined, true, UI); sp.userData.ck = k; root.add(sp); markSp.set(c, sp); appear(sp); } else swapArt(sp, art);
        const [jx, jz] = featJit(t.x, t.z); sp.userData.at = [t.x + 0.5 + jx, t.z + 0.55 + jz, featPx(t.n) * PX];   // where its card stands, and the card's height
      }
      for (const [c, sp] of markSp) if (sp.userData.ck === k && !marked.has(c)) { markSp.delete(c); vanish(sp, () => unroot(sp)); }
    }
    for (const o of done) dropFeatObj(o);
  }
  function dropFeat(v) {
    if (v.sh) { root.remove(v.sh); v.sh.geometry.dispose(); }
    if (v.cards) { root.remove(v.cards); v.cards.geometry.dispose(); }
  }
  function stepMarks(now) {
    for (const sp of markSp.values()) {
      // a tree or rock is a card facing the camera, so its top is its height along the camera's up, not straight up in the world
      // (Binaya, 2026-11-28: "Icons for things like logging are not in the right position"); the mark sits 1-3 UI px above it
      const [x, z, h] = sp.userData.at; sp.position.set(x, 0, z).addScaledVector(camUp, h); sp.material.userData.off.value.y = 1 + Math.round(Math.sin(now / 300 + x + z));
    }
  }
  // the four neighbours of a cell: N, W, S, E (index k = bit k of a tuft's blocked mask; yaw 0 looks north, so N is behind)
  const BEHIND = [[0, -1], [-1, 0], [0, 1], [1, 0]];
  function buildDeco(c) {
    if (c.deco) { root.remove(c.deco); c.deco.geometry.dispose(); c.deco = null; }
    if (!curS) return;
    const W = decoSheet().width, H = imgs.deco16.height, vb = new VB(W, H, 0), pos = vb.pos, cor = vb.cor, uv = vb.uv, sw = vb.sw, idx = vb.idx, q = GQ().veg;
    const QK = [0.3, 0.6, 1][q];   // how much of the extra growth (tall grass, ferns, flower clumps) this tier keeps
    for (let lx = 0; lx < CS; lx++) for (let lz = 0; lz < CS; lz++) {
      const x = c.cx * CS + lx, z = c.cz * CS + lz, t = tileAt(curS, x, z);
      if (!t || t.soil || t.b || t.n || t.road || x >= GH_X) continue;   // (no grass in the greenhouse)
      // A tuft is a card a cell wide and a cell tall: seen from above it covers the cell behind it (away from the camera).
      // So none beside soil, buildings, trees and rocks on any side: its place and size never depend on the camera (a turn must
      // not move or change it). Beside the rim it stands far enough in not to hang over.
      if (BEHIND.some(([bx, bz]) => { const back = tileAt(curS, x + bx, z + bz); return back && (back.b || back.soil || back.road || (back.n && (back.n.k === 'tree' || back.n.k === 'rock'))); })) continue;
      const open = (dx, dz) => { const n = tileAt(curS, x + dx, z + dz); return !n || n.soil || n.road; };
      const sf = mixed(c) ? landW('stone', x + 0.5, z + 0.5) : landOf(curS, x, z) === 'stone' ? 1 : 0;   // stone weight: tufts thin out and turn to pebbles over the border band
      // sparse, and gathered in the lush (dark) patches of the meadow noise so most of the lawn reads clean
      const lush = meadow(x * 8 + 4, z * 8 + 4) < 0.42, h = hash(x + 3000, z + 1000), p = h % 100;
      const g1 = lush ? 24 : 4, g2 = lush ? 30 : 4, n = p < g1 + (6 - g1) * sf ? 1 : p < g2 + (7 - g2) * sf ? 2 : 0;
      for (let k = 0; k < n; k++) {
        const r = hash(x * 7 + k * 131, z * 13 + k * 71);
        let w = r % DECO_SUM, d = DECO[0];
        for (const e of DECO) { if (w < e[2]) { d = e; break; } w -= e[2]; }
        if (d[2] && r % 3 && ((r >> 12) % 100) < sf * 100) d = DECO[7 + (r >> 3) % 2];   // mostly pebbles on stone land
        let sa = 0.15 + ((r >> 8) % 70) / 100, da = 0.15 + ((r >> 16) % 70) / 100;   // x and z in the cell
        if (open(-1, 0)) sa = Math.max(sa, 0.5); if (open(1, 0)) sa = Math.min(sa, 0.5);
        if (open(0, -1)) da = Math.max(da, 0.5); if (open(0, 1)) da = Math.min(da, 0.5);
        const ax = x + sa, az = z + da, i = pos.length / 3;
        const [rx, ry, rw, rh] = REG.deco(d[0]), u0 = rx / W, u1 = (rx + rw) / W, v1 = 1 - ry / H, v0 = 1 - (ry + rh) / H;
        const flip = (r >> 5) & 1, hw = rw / 2 * PX_S, hh = rh * PX_S, swy = d[1] ? (d[0] < 4 ? 2 : 1.4) : 0;   // grass tufts bend a lot, the little flowers a little
        for (const [cxo, cyo, uu, vv] of [[-hw, 0, flip ? u1 : u0, v0], [hw, 0, flip ? u0 : u1, v0], [hw, hh, flip ? u0 : u1, v1], [-hw, hh, flip ? u1 : u0, v1]]) {
          pos.push(ax, 0, az); cor.push(cxo, cyo); uv.push(uu, vv); sw.push(swy); vb.vc.push(1, 1, 1, 0);
        }
        idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
      }
      // richer cover: tall grass (thick on the rim of the island), ferns and flower clumps, as crossed cards that stand in the world (they have volume when the view turns)
      if (sf < 0.5) {
        const rim = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => !tileAt(curS, x + dx, z + dz)), e = hash(x * 5 + 77, z * 11 + 31) % 1000 / 1000;
        const pt = (rim ? 0.4 : lush ? 0.12 : 0.03) * QK, pf = (lush ? 0.07 : 0.015) * QK, pc = (lush ? 0.07 : 0.022) * QK, kind = e < pt ? 'tall' : e < pt + pf ? 'fern' : e < pt + pf + pc ? 'flower' : null;
        if (kind) for (let k = 0, m = kind === 'tall' && rim && q > 0 ? 2 : 1; k < m; k++) {
          const r = hash(x * 3 + k * 17, z * 7 + k * 29);
          let sa = 0.3 + (r % 45) / 100, da = 0.3 + ((r >> 8) % 45) / 100;
          if (open(-1, 0)) sa = Math.max(sa, 0.5); if (open(1, 0)) sa = Math.min(sa, 0.5);
          if (open(0, -1)) da = Math.max(da, 0.5); if (open(0, 1)) da = Math.min(da, 0.5);
          const n0 = vb.n; vegCrossed(vb, kind, x + sa, z + da, r >> 4, kind === 'tall' ? 2 : 1.4); anchor(vb, n0, x + sa, z + da);
        }
      }
    }
    vb.anch = true; c.deco = vegMesh(vb, 'deco16'); if (c.deco) { root.add(c.deco); stampGrow(c.deco.geometry, c.cx, c.cz); }
  }
  // land for sale next to yours: a small plus badge on the edge the chunk shares with your land (the readable layer: screen space at the UI
  // pixel size, pinned to the middle of that edge, hidden off screen, behind the camera and when the camera is so far that badges would crowd).
  // The one aimed at lights up and its chunk shows as faded grass. The price is the page's hover tip (main.js); buying is main.js too.
  let saleKey = '', saleGrass = null, saleQ = '', plusShown = true;
  const saleV = [], plusP = new THREE.Vector3(), SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]], sTan = Math.tan(camera.fov * Math.PI / 360);   // sTan: half the view height at depth 1 (also used by the pet pins)
  function syncSale(s) {
    const ks = ownedKeys(s), q = place + ks.length + ':' + ks[ks.length - 1] + ':' + isUnlocked(s, 'build:land'); if (q === saleQ) return; saleQ = q;
    const list = place === 'gh' ? ghBuyable(s) : buyableChunks(s), k = list.map(([cx, cz]) => cx + ',' + cz).join(';');
    if (k === saleKey) return; saleKey = k;
    for (const o of saleV.splice(0)) { if (o.sd === o.first) { root.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh.material.dispose(); } unroot(o.sp); }
    if (!saleGrass) {
      const cv = document.createElement('canvas'); cv.width = cv.height = CS * 8; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
      for (let x = 0; x < CS; x++) for (let z = 0; z < CS; z++) g.drawImage(E(), (hash(x, z) % 4) * 8, 0, 8, 8, x * 8, z * 8, 8, 8);
      saleGrass = aa(new THREE.CanvasTexture(cv));
    }
    for (const [cx, cz] of list) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(CS, CS), aaMat(new THREE.MeshBasicMaterial({map: saleGrass, transparent: true, opacity: 0.45, depthWrite: false})));
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(cx * CS + CS / 2, -0.002, cz * CS + CS / 2); mesh.visible = false; root.add(mesh);
      // Binaya 2026-11-29: a plus on EVERY edge where your land meets this plot (a corner plot gets two), all buying the same plot
      const sides = SIDES.map((d, i) => i).filter(i => ownsHere(s, cx + SIDES[i][0], cz + SIDES[i][1])), first = sides[0] ?? 0;
      for (const sd of sides.length ? sides : [0]) {
        const [dx, dz] = SIDES[sd];
        const ex = dx ? (cx + (dx > 0 ? 1 : 0)) * CS : cx * CS + CS / 2, ez = dz ? (cz + (dz > 0 ? 1 : 0)) * CS : cz * CS + CS / 2;
        const sp = makeSprite(STATUS.plus, undefined, true, UI); sp.userData.mid = true; sp.center.set(0.5, 0.5); sp.material.transparent = true; sp.visible = false; sp.position.set(ex, 0, ez); root.add(sp);
        saleV.push({mesh, sp, cx, cz, sd, first, ex, ez, on: false, hot: false});
      }
    }
  }
  function setPlusHot(cx, cz) {   // the plus being aimed at (or null): it lights up and its chunk shows as faded grass
    for (const o of saleV) { const hot = o.cx === cx && o.cz === cz; if (hot === o.hot) continue; o.hot = hot; setArt(o.sp, hot ? STATUS.plusOn : STATUS.plus); o.mesh.visible = hot; }   // every plus of the plot lights up
  }
  const plusXY = (o, r) => { plusP.set(o.ex, 0, o.ez).project(camera); return [r.left + (plusP.x + 1) / 2 * r.width, r.top + (1 - plusP.y) / 2 * r.height]; };
  // the plus under a screen point (css px, within rad), as {cx, cz, sd, x, y, half} (sd: which edge of the plot; x, y: its middle; half: half its size), or null
  function plusAt(px, py, rad) {
    const r = canvas.getBoundingClientRect(); let best = null, bd = rad * rad;
    for (const o of saleV) {
      if (!o.on) continue;
      const [x, y] = plusXY(o, r), d = (x - px) * (x - px) + (y - py) * (y - py);
      if (d < bd) { bd = d; best = {cx: o.cx, cz: o.cz, sd: o.sd, x, y, half: 5 * SCR.px.value / renderer.getPixelRatio()}; }
    }
    return best;
  }
  function plusOthers(cx, cz, sd) {   // the middle of every other plus that shows, [[x, y], ...] in css px (so a tip can keep clear of them)
    const r = canvas.getBoundingClientRect(), out = [];
    for (const o of saleV) if (o.on && !(o.cx === cx && o.cz === cz && o.sd === sd)) out.push(plusXY(o, r));
    return out;
  }
  function plusPos(cx, cz, sd) {   // where one plus of a plot is now (edge sd if it shows, else any that shows), or null while all are hidden
    const o = saleV.find(o => o.on && o.cx === cx && o.cz === cz && o.sd === sd) || saleV.find(o => o.on && o.cx === cx && o.cz === cz); if (!o) return null;
    const [x, y] = plusXY(o, canvas.getBoundingClientRect()); return {cx, cz, sd: o.sd, x, y, half: 5 * SCR.px.value / renderer.getPixelRatio()};
  }
  const PLUS_FADE = [1.05, 1.45];   // camera distance / focus distance: full below the first, gone past the second
  // per frame: which plus badges show (a few at most, no allocations). Far camera: when a chunk edge is shorter than 3 badges they are dropped, never shrunk (Rule 1).
  function stepPlus() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!saleV.length || !w || !h) return;
    camera.updateMatrixWorld();
    const room = plusShown && CS / perPx() >= 30 * SCR.px.value / renderer.getPixelRatio();   // css px: a badge is 10 UI px wide
    for (const o of saleV) {
      let on = room && chunkSeen(o.cx, o.cz, 0), a = 1;
      if (on) {
        // Binaya 2026-11-29: the plus badges further away fade out. Smooth by camera distance against the focus distance; the aimed-at one stays full.
        const d = Math.hypot(camera.position.x - o.ex, camera.position.y, camera.position.z - o.ez) / view.dist;
        const t = Math.min(1, Math.max(0, (d - PLUS_FADE[0]) / (PLUS_FADE[1] - PLUS_FADE[0]))); a = o.hot ? 1 : 1 - t * t * (3 - 2 * t);
        plusP.set(o.ex, 0, o.ez).project(camera); on = a > 0.04 && plusP.z < 1 && Math.abs(plusP.x) < 1.04 && Math.abs(plusP.y) < 1.04;
      }
      o.on = on; if (o.sp.visible !== on) o.sp.visible = on;
      if (on && o.sp.material.opacity !== a) o.sp.material.opacity = a;
    }
  }

  // ---------- floating island: a grass lip, a dirt band, then stone and rock stepping in toward the bottom on open edges ----------
  // The layers (veg.js CLIFF) are drawn in code into one atlas, 64 px wide = 8 units (8 px per unit everywhere), so the whole side is one mesh.
  // [height, inset from an open edge]: the lip hangs over the dirt (which sits one pixel in), each rock layer steps in a little more, so from the
  // home camera (about 58 degrees down) and a bit steeper every layer still shows below the one above it. Light is baked: warm on top, cooler below.
  const LAYERS = CLIFF.map(o => [o.h / 8, o.inset]);
  const layerTex = li => { const t = aa(new THREE.CanvasTexture(cliffLayerCanvas(li))); t.wrapS = THREE.RepeatWrapping; return t; };   // one layer alone (islets, the rising-land skirt)
  const CLIFF_U = 1 / 8;   // u runs along the edge in world units / 8
  const islandRoot = new THREE.Group(); root.add(islandRoot);

  // ---------- sky: puffy clouds drifting below the island and a few small islets floating around it ----------
  // Real 3D clouds (Binaya, 2026-11-28: "Clouds are too flat"; they were flat cards with a 2D shade, thin from low angles):
  // each cloud is one mesh of a few smooth low-poly balls (320 triangles each) with a flat bottom, so it has volume from every
  // angle. Smooth shader light at screen resolution (not art pixels): a warm lit top towards the light of the buildings (top
  // left), a cool shaded belly, a soft bright rim; far layers mix towards the sky colour instead of being see-through. Opaque,
  // so a cloud costs no blending and sorts with the island by depth.
  // The sun lights them (stepSky fills these shared uniforms, one set for every cloud mesh): uL = the light direction (the sun, lifted
  // so low sun still lights the tops), uLit / uShade = the lit side and the belly (white-gold by day, pink-peach and lilac at dusk),
  // uSunDir / uSun / uSil = where the sun is, its colour and how strong the silver lining is (a bright rim when the sun is behind the cloud).
  const sunU = {uL: {value: new THREE.Vector3(-0.5, 1, 0.45)}, uLit: {value: new THREE.Color(1, 0.99, 0.96)}, uShade: {value: new THREE.Color(0.72, 0.78, 0.9)},
    uSunDir: {value: new THREE.Vector3(0, 1, 0)}, uSun: {value: new THREE.Color(1, 0.9, 0.7)}, uSil: {value: 0}, uNt: {value: 0}};
  // Pixel-art clouds (Binaya, 2026-11-29; Rule 1): every puff is a camera-facing quad. The fragment shader snaps the quad to a grid of
  // square cells, CLOUD_K x PX world units, laid in the camera plane from the cloud's own origin (so the cells move with the cloud and
  // scale with the zoom like the ground), and draws a flat-bottomed ball at the cell centre: a crisp pixel silhouette, and a normal for
  // 5 flat light bands. The puffs of one cloud share the grid, so they line up. The depth of the ball's front is written, so puffs
  // sort among themselves and with the island.
  const CLOUD_K = 1;   // one cloud pixel = one world art pixel (Binaya, 2026-11-29: "the pixel size is too large for them")
  sunU.uCs = {value: PX * CLOUD_K};
  // Shimmer (Binaya, 2026-11-29: "pixel shimmer when they move"): measured, the cloud pixels are rigid in the world (grid and light bands
  // depend only on the cloud, not on where it drifts), but a cell edge that falls between screen pixels flips whole screen pixels at a time,
  // so cells alternate N and N+1 px wide as the cloud slides. Fix = anti-aliased nearest (see AA_GLSL): each screen pixel blends the cells its
  // footprint covers (width from fwidth), so an edge slides by sub-pixel amounts and a cell keeps its size. The silhouette gets the same
  // coverage as alpha (the material blends). The light uses the camera axis, not the view ray, so the bands never depend on the drift.
  const CLOUD_FRAG = `uniform mat4 projectionMatrix; uniform vec3 uColor, uSky, uL, uLit, uShade, uSunDir, uSun; uniform float uHaze, uSil, uCs, uNt; varying vec3 vWp, vPc, vO; varying vec2 vS;
    vec3 rt, up, bk, L2, pcO;
    vec4 cloudCell(vec2 qc, vec2 pq, out vec3 hitO) {   // one cloud pixel: rgb and coverage (1 inside the puff, 0 outside); hitO = the front of its ball, relative to the cloud origin
      vec2 d = (qc - pq) / vS.x; d.y /= 0.85;
      float s = d.x * d.x + d.y * d.y; hitO = vec3(0.0); if (s > 1.0) return vec4(0.0);
      vec3 wc = vO + rt * qc.x + up * qc.y + bk * dot(pcO, bk); if (wc.y < vS.y) return vec4(0.0);   // the flat bottom
      float z = sqrt(1.0 - s); vec3 n = normalize(rt * d.x + up * d.y + bk * z); hitO = wc - vO + bk * z * vS.x;
      float rim = 1.0 - z;   // n.bk = z: the camera-facing axis, so the bands are the same wherever the cloud drifts
      float l = dot(n, L2) - 0.9 * pow(rim, 1.5);   // the edges that face away from the camera fall into the darker bands: the cap is only a patch in the middle of each puff
      float back = clamp(-dot(uSunDir, bk) * 1.4, 0.0, 1.0) * uSil;   // the sun right behind the cloud: a bright rim
      float edge = (1.0 - sqrt(s)) * vS.x;   // world distance to the puff's own edge: one cloud pixel in is the outline
      int b = l > 0.65 ? 0 : l > 0.28 ? 1 : l > -0.05 ? 2 : l > -0.4 ? 3 : 4;   // cap, lit, mid, shade, belly
      if (d.y < -0.55) b = 4;
      if (wc.y - vS.y < uCs * 0.9) b = 5;   // the flat bottom line
      if (edge < uCs) b = d.y < 0.1 ? 5 : 6;   // lower rim: dark outline; upper rim in the shade tone separates a puff from the one behind it
      vec3 day[7] = vec3[7](mix(uLit, vec3(1.0, 1.0, 0.94), 0.7), uLit * vec3(0.97, 0.97, 0.99), mix(uShade, uLit, 0.55), uShade, uShade * vec3(0.78, 0.76, 0.96), uShade * vec3(0.6, 0.62, 0.86), uShade * vec3(0.9, 0.92, 1.0));
      vec3 ngt[7] = vec3[7](vec3(0.86, 0.93, 1.0), vec3(0.68, 0.78, 1.0), vec3(0.5, 0.6, 0.92), vec3(0.3, 0.37, 0.72), vec3(0.24, 0.3, 0.62), vec3(0.1, 0.13, 0.4), vec3(0.24, 0.3, 0.64));   // moonlit
      vec3 c = mix(day[b] * uColor, ngt[b] * (0.9 + 0.1 * uColor.b), uNt);
      if (rim > 0.5 && back > 0.3) c = mix(c, mix(uSun, vec3(1.0), 0.5), 0.85);   // the silver lining, one flat band
      return vec4(mix(c, uSky, uHaze), 1.0);
    }
    void main() {
      rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); bk = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
      L2 = normalize(normalize(uL) * 0.7 + bk * 0.55 + up * 0.35 - rt * 0.45);   // the sun, tilted towards the camera and the top left of the screen, so the bands curve across each puff
      pcO = vPc - vO;
      vec3 a = vWp - vO; vec2 q = vec2(dot(a, rt), dot(a, up)), pq = vec2(dot(pcO, rt), dot(pcO, up));
      vec2 g = q / uCs - 0.5, i0 = floor(g), t = g - i0, w = max(fwidth(g), vec2(1e-3));   // t: between the centres of cell i0 (0) and i0 + 1 (1)
      t = clamp((t - 0.5) / min(w, vec2(1.0)) + 0.5, 0.0, 1.0);   // a sharp step over one screen pixel (anti-aliased nearest)
      vec4 acc = vec4(0.0); float best = 0.0, depth = 1.0;
      for (int k = 0; k < 4; k++) {
        vec2 o = vec2(float(k & 1), float(k >> 1)), wt2 = mix(1.0 - t, t, o); float wt = wt2.x * wt2.y;
        if (wt < 0.004) continue;
        vec3 hO; vec4 cc = cloudCell((i0 + o + 0.5) * uCs, pq, hO);
        if (cc.a < 0.5) continue;
        acc += vec4(cc.rgb, 1.0) * wt;
        if (wt > best) { best = wt; vec4 cp = projectionMatrix * viewMatrix * vec4(vO + hO, 1.0); depth = cp.z / cp.w * 0.5 + 0.5; }
      }
      if (acc.a < 0.02) discard;
      gl_FragDepth = depth; gl_FragColor = vec4(acc.rgb / acc.a, acc.a);
    }`;
  // One mesh per layer. Every cloud is baked into it with aC = (its start u, its v, 0); the vertex shader drifts and wraps it from
  // uDrift (the CPU sets 3 uniforms a frame, nothing per cloud). Positions are relative to the cloud centre, rotation and height baked in.
  const CLOUD_R = 46;   // clouds drift in a square this far around the farm and wrap around
  const CLOUD_VBODY = `vec3 pc = (modelMatrix * vec4(position + o, 1.0)).xyz;
      vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      float R = aS.x * 1.06 + uCs; vec3 wp = pc + rt * aK.x * R + up * aK.y * R;
      vWp = wp; vPc = pc; vO = (modelMatrix * vec4(o, 1.0)).xyz; vS = aS; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);`;
  const CLOUD_VARY = 'uniform float uCs; attribute vec2 aC, aK, aS; varying vec3 vWp, vPc, vO; varying vec2 vS;';
  const CLOUD_VERT = `uniform float uDrift, uR; uniform vec2 uCen; ${CLOUD_VARY} void main() {
      float u = mod(aC.x + uDrift + uR, 2.0 * uR) - uR; vec3 o = vec3(uCen.x + u, 0.0, uCen.y + aC.y);
      ${CLOUD_VBODY} }`;
  // Banks around the island: each bank sits at an angle (aC.x, drifting slowly round) and is pushed out (aC.y) from the edge of the land
  // plus the plots that can be bought next (uHalf = half the bounds + one chunk), so a bank never covers the farm or a buy plus.
  const RING_VERT = `uniform float uDrift; uniform vec2 uCen, uHalf; ${CLOUD_VARY} void main() {
      float th = aC.x + uDrift; vec2 dd = vec2(cos(th), sin(th));
      vec2 c = uCen + dd * (1.0 / max(abs(dd.x) / uHalf.x, abs(dd.y) / uHalf.y) + aC.y); vec3 o = vec3(c.x, 0.0, c.y);
      ${CLOUD_VBODY} }`;
  const QK = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  function cloudParts(w, seed, rot, y, out) {   // w = the cloud's length; about 0.4 w deep. Each puff is a quad (6 vertices): its centre, its corner, its radius and the height of the flat bottom
    let q = seed * 9301 + 49297; const rnd = () => (q = (q * 9301 + 49297) % 233280) / 233280;
    const puffs = [], nb = 4 + Math.round(rnd() * 2), base = -w * 0.05;
    for (let i = 0; i < nb; i++) {   // the body: a row of round balls on the flat bottom, big in the middle, small at the ends, some in front and some behind
      const u = i / (nb - 1) - 0.5, r = w * (0.1 + 0.12 * (1 - Math.abs(u) * 2)) * (0.85 + rnd() * 0.3), zz = (i % 2 ? 1 : -1) * w * (0.04 + rnd() * 0.12);
      puffs.push([u * (w - 2 * r) * 1.0, base + r * 0.62 - w * 0.05 + w * 0.05, zz, r]);
    }
    for (let i = 0, nt = 2 + Math.round(rnd()); i < nt; i++) {   // two or three domes on top, between the big ones
      const r = w * (0.09 + rnd() * 0.06); puffs.push([(rnd() - 0.5) * w * 0.5, base + w * 0.16 + r * 0.5, (rnd() - 0.5) * w * 0.14, r]);
    }
    const cs = Math.cos(rot), sn = Math.sin(rot);
    for (const [px, py, pz, r] of puffs) for (const k of QK) out.pos.push(px * cs + pz * sn, py + y, -px * sn + pz * cs), out.k.push(k[0], k[1]), out.s.push(r, y + base);
  }
  const clouds = [];   // the three layer meshes
  // [height, count, haze (mix towards the sky), speed, size, tint]: a near layer just under the island, a big one below it, a far soft one. Their colour follows the sky.
  { let gi = 0;
    for (const [y, n, hz, speed, sc, haze] of [[-5.5, 6, 0.04, 0.7, 0.7, 1], [-9.5, 9, 0.12, 0.5, 1, 0.97], [-17, 8, 0.42, 0.3, 1.6, 0.92]]) {
      const uni = {...sunU, uColor: {value: new THREE.Color(1, 1, 1)}, uSky: {value: new THREE.Color(0.6, 0.75, 0.95)}, uHaze: {value: hz}, uDrift: {value: 0}, uR: {value: CLOUD_R}, uCen: {value: new THREE.Vector2()}};
      const mat = new THREE.ShaderMaterial({uniforms: uni, vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, side: THREE.DoubleSide, transparent: true});
      mat.color = uni.uColor.value; mat.sky = uni.uSky.value;   // stepSky tints them (one material per layer)
      const list = [];
      for (let i = 0; i < n; i++, gi++) {
        const w = Math.round((9 + Math.random() * 7) * sc), rot = (Math.random() - 0.5) * 0.5, u = (Math.random() * 2 - 1) * CLOUD_R, v = (Math.random() * 2 - 1) * CLOUD_R;
        list.push({w, rot, u, v, seed: 11 + i * 13 + (-y | 0), cls: gi % 4 === 0 ? 0 : gi % 2 === 0 ? 1 : 2, i});
      }
      list.sort((a, b) => a.cls - b.cls || a.i - b.i);   // the clouds kept by Low (every 4th) come first, then Medium's: a draw range picks the tier
      const out = {pos: [], k: [], s: []}, ac = [], upTo = [0, 0, 0];
      for (const c of list) {
        const before = out.pos.length; cloudParts(c.w, c.seed, c.rot, y, out);
        for (let k = before; k < out.pos.length; k += 3) ac.push(c.u, c.v);
        for (let k = c.cls; k < 3; k++) upTo[k] = out.pos.length / 3;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(out.k, 2)); g.setAttribute('aS', new THREE.Float32BufferAttribute(out.s, 2)); g.setAttribute('aC', new THREE.Float32BufferAttribute(ac, 2));
      const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
      m.userData = {speed, haze, t: 0, upTo, counts: [0, 1, 2].map(k => list.filter(c => c.cls <= k).length)};
      root.add(m); clouds.push(m);
    }
  }
  // Banks round the island (big puffy clouds at island level and a bit below) and far soft banks for depth. One mesh each; Low keeps every 4th, Medium every 2nd.
  { let gi = 0;
    for (const [y, n, hz, speed, w0, w1, haze, o0, o1, fine] of [[-2.5, 10, 0.05, 0.0020, 24, 32, 1, 8, 6, true], [-8, 9, 0.14, 0.0014, 28, 38, 0.97, 10, 8, true], [-34, 10, 0.5, 0.0008, 60, 90, 0.9, 12, 40, false]]) {
      const uni = {...sunU, uColor: {value: new THREE.Color(1, 1, 1)}, uSky: {value: new THREE.Color(0.6, 0.75, 0.95)}, uHaze: {value: hz}, uDrift: {value: 0}, uCen: {value: new THREE.Vector2()}, uHalf: {value: new THREE.Vector2(20, 20)}};
      const mat = new THREE.ShaderMaterial({uniforms: uni, vertexShader: RING_VERT, fragmentShader: CLOUD_FRAG, side: THREE.DoubleSide, transparent: true});
      mat.color = uni.uColor.value; mat.sky = uni.uSky.value;
      const list = [];
      for (let i = 0; i < n; i++, gi++) {
        const w = Math.round(w0 + Math.random() * (w1 - w0)), th = (i + (Math.random() - 0.5) * 0.6) / n * Math.PI * 2;   // a bank is laid along the ring
        list.push({w, th, off: o0 + w * 0.7 + Math.random() * o1, yy: y + (Math.random() - 0.5) * 2.4, seed: 71 + i * 17 + (-y | 0), cls: gi % 4 === 0 ? 0 : gi % 2 === 0 ? 1 : 2, i});
      }
      list.sort((a, b) => a.cls - b.cls || a.i - b.i);
      const out = {pos: [], k: [], s: []}, ac = [], upTo = [0, 0, 0];
      for (const c of list) {
        const before = out.pos.length; cloudParts(c.w, c.seed, -(c.th + Math.PI / 2) + (Math.random() - 0.5) * 0.4, c.yy, out);
        for (let k = before; k < out.pos.length; k += 3) ac.push(c.th, c.off);
        for (let k = c.cls; k < 3; k++) upTo[k] = out.pos.length / 3;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(out.k, 2)); g.setAttribute('aS', new THREE.Float32BufferAttribute(out.s, 2)); g.setAttribute('aC', new THREE.Float32BufferAttribute(ac, 2));
      const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
      m.userData = {speed, haze, t: 0, upTo, ring: true, far: y < -20, counts: [0, 1, 2].map(k => list.filter(c => c.cls <= k).length)};
      root.add(m); clouds.push(m);
    }
  }
  const islets = [];
  function makeIslet(w) {
    const grp = new THREE.Group();
    const top = document.createElement('canvas'); top.width = top.height = w * 8; const tg = top.getContext('2d'); tg.imageSmoothingEnabled = false;
    for (let x = 0; x < w; x++) for (let z = 0; z < w; z++) tg.drawImage(E(), (hash(x + 40, z + w) % 4) * 8, 0, 8, 8, x * 8, z * 8, 8, 8);
    const topM = aaMat(new THREE.MeshBasicMaterial({map: aa(new THREE.CanvasTexture(top))}));
    let y = 0;
    LAYERS.slice(0, 4).forEach(([h], li) => {
      const ww = w - [0, 0.25, 0.7, 1.2][li], st = layerTex(li); st.repeat.x = ww / 8;
      const side = k => aaMat(new THREE.MeshBasicMaterial({map: st, alphaTest: 0.5, color: new THREE.Color(k, k, k)}));
      const mats = [side(0.8), side(0.8), li ? side(0.4) : topM, side(0.3), side(1), side(0.62)];
      const b = new THREE.Mesh(new THREE.BoxGeometry(ww, h, ww), mats); b.position.y = y - h / 2; grp.add(b); y -= h;
    });
    root.add(grp); return grp;
  }
  let isletKey = '', skyGoal = null; const skyLim = [0, 0, CS, CS];
  // The sky is laid out round the land, but buying land must not move it (Binaya, 2026-11-29: "buying land also shifts the background and clouds"; measured: every cloud and
  // islet jumped because their anchor was the middle of the owned bounds). skyLim is the rectangle the sky uses. It stays as it was while the land grows by less than
  // SKY_SLACK (the banks stand 25+ units clear of the plots for sale, so they still clear the new land); only when the land has grown past that does skyLim glide to the new
  // bounds, slowly (a drift of the whole sky, never a jump).
  const SKY_SLACK = 1.5 * CS;
  function stepSkyLim(dt) {   // true while skyLim is on the move
    if (!skyGoal) { skyGoal = lim.slice(); skyLim.splice(0, 4, ...lim); return true; }
    if (lim.some((v, i) => Math.abs(v - skyGoal[i]) > SKY_SLACK)) skyGoal = lim.slice();
    let moving = false; const e = 1 - Math.exp(-0.45 * dt);
    for (let i = 0; i < 4; i++) { const d = skyGoal[i] - skyLim[i]; if (Math.abs(d) < 0.01) skyLim[i] = skyGoal[i]; else { skyLim[i] += d * e; moving = true; } }
    return moving;
  }
  function syncSky(s, now, dt) {
    if (place === 'gh') return;   // no clouds or islets inside
    if (clockLock !== null) dt = 0;   // dev: a frozen clock freezes the clouds too (repeatable shots)
    const moving = stepSkyLim(dt), [x0, z0, x1, z1] = skyLim, k = skyLim.join();
    if (moving || k !== isletKey) {
      isletKey = k;
      if (!islets.length && E()) for (const w of [2, 3, 2, 1]) islets.push(makeIslet(w));
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2, rz = (z1 - z0) / 2;
      [[-1.5, -0.9, -3], [1.6, -0.2, -5], [-0.7, 1.7, -8], [1.2, 1.3, -2.5]].forEach(([ax, az, y], i) => {
        if (islets[i]) islets[i].userData.base = [cx + ax * (rx + 6), y, cz + az * (rz + 6)];
      });
    }
    islets.forEach((g, i) => { const [x, y, z] = g.userData.base || [0, -50, 0]; g.position.set(x, y + Math.sin(now / 1700 + i * 2) * 0.18, z); });
    for (const c of clouds) {   // the whole drift is one number per layer; the vertex shader moves and wraps every cloud
      const d = c.userData, u = c.material.uniforms;
      if (d.ring) { d.t = (d.t + d.speed * dt) % (2 * Math.PI); u.uDrift.value = d.t; u.uCen.value.set((x0 + x1) / 2, (z0 + z1) / 2); const e = (d.far ? 60 : CS); u.uHalf.value.set((x1 - x0) / 2 + e, (z1 - z0) / 2 + e); continue; }   // a ring bank drifts round (radians a second)
      d.t = (d.t + d.speed * dt) % (2 * CLOUD_R);
      u.uDrift.value = d.t; u.uCen.value.set((x0 + x1) / 2, (z0 + z1) / 2);
    }
  }
  let islandKey = '', islandParts = [];
  const SHADE = {s: 0.78, e: 0.62, w: 0.82, n: 0.55};   // fixed light from the top left: the same numbers as the building models (models.js SIDE)
  const OUT = {s: [0, 1], n: [0, -1], e: [1, 0], w: [-1, 0]};
  let cliffMat = null;
  function syncIsland(s) {
    if (place === 'gh') return;
    const q = GQ().veg, k = s.chunks.length + ':' + s.chunks[s.chunks.length - 1] + ':' + q; if (k === islandKey) return; islandKey = k;
    for (const m of islandRoot.children.slice()) { islandRoot.remove(m); m.geometry.dispose(); if (!m.userData.shared) { if (m.material.map) m.material.map.dispose(); m.material.dispose(); } }
    const set = new Set(s.chunks), own = (cx, cz) => set.has(cx + ',' + cz);
    const rp = [], rc = [], ri = [];   // hanging roots: two crossed 1 px strips each, in one mesh
    const addRoot = (x, y, z, len, hex) => {
      const c = new THREE.Color(hex), h = PX / 2, i = rp.length / 3;
      for (const [dx, dz] of [[h, 0], [0, h]]) { rp.push(x - dx, y, z - dz, x + dx, y, z + dz, x + dx, y - len, z + dz, x - dx, y - len, z - dz); for (let q = 0; q < 4; q++) rc.push(c.r * 0.85, c.g * 0.85, c.b * 0.85); ri.push(i + (dx ? 0 : 4), i + (dx ? 1 : 5), i + (dx ? 2 : 6), i + (dx ? 0 : 4), i + (dx ? 2 : 6), i + (dx ? 3 : 7)); }
    };
    const at = cliffAtlas(), pos = [], uv = [], col = [], idx = [], ranges = new Map(), rootR = new Map(), ivyR = new Map();   // per mesh, which vertices belong to which chunk (the land-rise animation lifts them)
    const addR = (m, ck, a, b) => { if (b > a) (m.get(ck) || m.set(ck, []).get(ck)).push([a, b]); };
    featSheet(); const vb = new VB(imgs.feat16.width, imgs.feat16.height, imgs.trees16.height + imgs.wild8.height);
    const PROB = [0.2, 0.32, 0.46][q];
    let yT = 0;
    for (const ck of s.chunks) {
      const [cx, cz] = ck.split(',').map(Number); yT = 0;
      LAYERS.forEach(([h, inset], li) => {
        const yB = yT - h, v0 = pos.length / 3, r0 = rp.length / 3, vT = 1 - at.rows[li] / at.H, vB = 1 - (at.rows[li] + CLIFF[li].h) / at.H, uo = li * 0.31;
        const quad = (dir, ax, az, bx, bz, u0, u1) => {   // bottom-left, bottom-right (as seen from outside); u runs along the edge in world units / 8
          const i = pos.length / 3, sh = SHADE[dir] * (1 - li * 0.04), w = li < 2 ? [1.05, 1, 0.92] : [1 - 0.06 * (li - 2), 1 - 0.03 * (li - 2), 1 + 0.02 * (li - 2)];
          pos.push(ax, yB, az, bx, yB, bz, bx, yT, bz, ax, yT, az); uv.push(u0 + uo, vB, u1 + uo, vB, u1 + uo, vT, u0 + uo, vT);
          for (let q = 0; q < 4; q++) col.push(sh * w[0], sh * w[1], sh * w[2]);
          idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
        };
        const x0 = cx * CS + (own(cx - 1, cz) ? 0 : inset), x1 = cx * CS + CS - (own(cx + 1, cz) ? 0 : inset);
        const z0 = cz * CS + (own(cx, cz - 1) ? 0 : inset), z1 = cz * CS + CS - (own(cx, cz + 1) ? 0 : inset);
        if (!own(cx, cz + 1)) quad('s', x0, z1, x1, z1, x0 * CLIFF_U, x1 * CLIFF_U);   // only the open edges: a wall between two owned chunks is never seen
        if (!own(cx, cz - 1)) quad('n', x1, z0, x0, z0, -x1 * CLIFF_U, -x0 * CLIFF_U);
        if (!own(cx + 1, cz)) quad('e', x1, z1, x1, z0, -z1 * CLIFF_U, -z0 * CLIFF_U);
        if (!own(cx - 1, cz)) quad('w', x0, z0, x0, z1, z0 * CLIFF_U, z1 * CLIFF_U);
        if (li === 1 || li === 3 || li === 5) {   // roots hang off the bottom of the dirt and of some rock layers
          for (const [dir, nb, ax, az, bx, bz] of [['s', own(cx, cz + 1), x0, z1, x1, z1], ['n', own(cx, cz - 1), x0, z0, x1, z0], ['e', own(cx + 1, cz), x1, z0, x1, z1], ['w', own(cx - 1, cz), x0, z0, x0, z1]]) {
            if (nb) continue;
            const L = Math.hypot(bx - ax, bz - az), [nx, nz] = OUT[dir];
            for (let u = 0.4; u < L - 0.2; u += 0.9) {
              const x = Math.round((ax + (bx - ax) / L * u + nx * 0.03) / PX) * PX, z = Math.round((az + (bz - az) / L * u + nz * 0.03) / PX) * PX, hh = hash(Math.round(x * 8) + li * 101, Math.round(z * 8));
              if (hh % 3) continue;
              addRoot(x, yB, z, (li === 1 ? 6 + hh % 6 : 4 + hh % 7) * PX, li === 1 ? '#4a2c14' : '#5a4a3a');
            }
          }
        }
        addR(ranges, ck, v0, pos.length / 3); addR(rootR, ck, r0, rp.length / 3);
        yT = yB;
      });
      // The edges are overgrown (Binaya, 2026-11-29: "not enough vegetation on the edges"): ivy curtains of mixed lengths hang from the lip, shorter vines hang from
      // the rock below, ferns, grass and flower clumps lean out over the lip, and little plants poke out of the dirt band. All of it is cards in the one ivy mesh
      // (no extra draw call), seeded from the cell so it looks the same every load, and it stays clear of the lanterns (u = 3 and 7) and of the middle (the buy plus).
      const i0 = vb.n, TUFT = [0.3, 0.5, 0.72][q], LOW = [0, 0.3, 0.5][q];
      for (const [dir, nb, ex, ez, tx, tz, nx, nz] of [['s', own(cx, cz + 1), cx * CS, cz * CS + CS, 1, 0, 0, 1], ['n', own(cx, cz - 1), cx * CS, cz * CS, 1, 0, 0, -1], ['e', own(cx + 1, cz), cx * CS + CS, cz * CS, 0, 1, 1, 0], ['w', own(cx - 1, cz), cx * CS, cz * CS, 0, 1, -1, 0]]) {
        if (nb) continue;
        const dseed = dir.charCodeAt(0) << 4;
        const topOf = li => { let y = 0; for (let l = 0; l < li; l++) y -= LAYERS[l][0]; return y; }, wall = li => 0.04 - LAYERS[li][1];
        const lanternGap = u => Math.abs(u - 3) < 0.75 || Math.abs(u - 7) < 0.75 || u < 0.45 || u > CS - 0.45;
        for (const [gi, gu] of [0.155, 0.5, 0.845].entries()) {   // every gap between the lanterns gets a curtain: 3 to 4 cards, some long
          const hh = hash(Math.round(ex * 3) + gi * 97 + dseed, Math.round(ez * 3) + gi * 31), n = 3 + (hh >>> 8) % 2, u = gu * CS + (hh % 5 - 2) * 0.08;
          for (let c = 0; c < n; c++) {
            const hc = hash(hh + c * 13, c * 7 + 5), du = u + (c - (n - 1) / 2) * 0.6 + ((hc >>> 4) % 5 - 2) * 0.04;
            if (lanternGap(du)) continue;
            vegIvy(vb, ex + tx * du + nx * (0.06 + c * 0.025), ez + tz * du + nz * (0.06 + c * 0.025), tx, tz, nx, nz, -0.18 - (hc % 3) * 0.04, c % 2 ? 2 + (hc >>> 2) % 3 : 4 + (hc >>> 2) % 4, 0.95 + ((hc >>> 6) % 3) * 0.06);
            if (LOW && (hc >>> 9) % 3 < 2 + q) vegIvy(vb, ex + tx * du + nx * wall(2), ez + tz * du + nz * wall(2), tx, tz, nx, nz, topOf(2) - 0.1, 3 + (hc >>> 11) % 5, 0.95);   // a long vine goes on down the rock
          }
        }
        for (let j = 0; j < 7; j++) {   // more ivy in clumps, anywhere clear of the lanterns
          const hh = hash(Math.round(ex * 3) + j * 97 + dseed + 11, Math.round(ez * 3) + j * 31), u = 0.8 + j * 1.35 + (hh % 7) / 10;
          if (hh % 100 >= (PROB + 0.04) * 100 || lanternGap(u)) continue;
          const n = 2 + (hh >>> 8) % 2;
          for (let c = 0; c < n; c++) {
            const hc = hash(hh + c * 13, c * 7 + 5), du = u + (c - (n - 1) / 2) * 0.55;
            if (!lanternGap(du)) vegIvy(vb, ex + tx * du + nx * (0.1 + c * 0.025), ez + tz * du + nz * (0.1 + c * 0.025), tx, tz, nx, nz, -0.18 - (hc % 3) * 0.04, (hc >>> 2) % 8, 1);
          }
        }
        if (LOW) for (let j = 0; j < 7; j++) {   // vines and moss tufts on the rock layers
          const hh = hash(Math.round(ex * 5) + j * 61 + dseed, Math.round(ez * 5) + j * 43 + 7), u = 0.9 + j * 1.3 + (hh % 9) / 10, li = hh % 2 ? 3 : 5;
          if ((hh >>> 4) % 100 >= (LOW + 0.2) * 100 || lanternGap(u)) continue;
          vegIvy(vb, ex + tx * u + nx * wall(li), ez + tz * u + nz * wall(li), tx, tz, nx, nz, topOf(li) - 0.1, (hh >>> 9) % 5, 0.95);
          vegTuft(vb, (hh >>> 12) % 2 ? 'fern' : 'tall', ex + tx * (u + 0.5) + nx * wall(li - 1), topOf(li) - 0.55, ez + tz * (u + 0.5) + nz * wall(li - 1), nx, nz, tx, tz, hh >>> 4, 0.5, 0.9);
        }
        for (let j = 0; j < 21; j++) {   // ferns, grass and flowers leaning over the whole lip
          const hh = hash(Math.round(ex * 7) + j * 53 + dseed, Math.round(ez * 7) + j * 29 + 3), u = 0.3 + j * 0.47 + (hh % 5) / 12;
          if (hh % 100 >= (TUFT + 0.2) * 100 || u > CS - 0.3) continue;
          const e = (hh >>> 8) % 10, kind = e < 4 ? 'fern' : e < 8 ? 'tall' : 'flower';
          vegTuft(vb, kind, ex + tx * u + nx * 0.07, -0.02, ez + tz * u + nz * 0.07, nx, nz, tx, tz, hh >>> 4, 0.66 + ((hh >>> 12) % 4) * 0.1, 0.45 + ((hh >>> 14) % 3) * 0.14);
        }
        for (let j = 0; j < 7; j++) {   // little plants poking out of the dirt band
          const hh = hash(Math.round(ex * 11) + j * 71 + dseed, Math.round(ez * 11) + j * 37 + 5), u = 0.7 + j * 1.35 + (hh % 10) / 10;
          if (hh % 100 >= (TUFT + 0.15) * 100 || lanternGap(u)) continue;
          vegTuft(vb, (hh >>> 8) % 3 ? 'fern' : 'flower', ex + tx * u + nx * wall(1), -LAYERS[0][0] - 0.15 - ((hh >>> 10) % 4) * 0.2, ez + tz * u + nz * wall(1), nx, nz, tx, tz, hh >>> 4, 0.5, 0.85);
        }
      }
      addR(ivyR, ck, i0, vb.n);
    }
    // the roots mesh and the ivy mesh share the land-rise ranges of their chunks; the layers are one mesh
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
    const parts = [{geo, ranges}];
    if (!cliffMat) { const t = aa(new THREE.CanvasTexture(at.cv)); t.wrapS = THREE.RepeatWrapping; cliffMat = aaMat(new THREE.MeshBasicMaterial({map: t, alphaTest: 0.5, vertexColors: true})); }
    const cm = new THREE.Mesh(geo, cliffMat);   // one mesh for every layer: the side shade is a vertex colour
    cm.userData.shared = true; islandRoot.add(cm);
    if (ri.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3)); g.setIndex(ri);
      parts.push({geo: g, ranges: rootR});
      islandRoot.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide})));
    }
    const ivyM = vegMesh(vb, 'feat16');
    if (ivyM) { ivyM.userData.shared = true; ivyM.frustumCulled = false; islandRoot.add(ivyM); parts.push({geo: ivyM.geometry, ranges: ivyR}); }
    islandParts = parts;
  }

  // ---------- sprites: screen-facing, as the artifact draws them, with a soft oval shadow ----------
  function makeSprite(art, col, over = false, px = PX, sway = false) {   // px: PX (world art), or UI (a status marker in screen space: the pixel rule)
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({transparent: true, alphaTest: 0.02, depthTest: !over}));
    if (sway) swayMat(sp.material);
    sp.userData.px = px; if (over) sp.renderOrder = 10; if (px !== UI) sp.material.fog = true;   // world sprites fade into the haze with the ground
    if (px === UI) { screenMat(sp.material); sp.renderOrder = 10; sp.layers.set(1); sp.userData.pad = 2; }   // markers stay readable at night, drawn after the night tint
    setArt(sp, art, col); return sp;
  }
  function setArt(sp, art, col, flip = false) {
    const u = sp.userData, c = col ?? art[2], key = art.join() + c + flip;
    if (u.key === key) return; u.key = key;
    sp.material.map = tex(art, c, flip); sp.material.needsUpdate = true;
    const w = (art[1] + 4) * (u.px === UI ? 1 : u.px || PX), ch = cellH(art[0], art[1]), hh = (ch + 4) * (u.px === UI ? 1 : u.px || PX);   // a screen sprite's scale is its size in art pixels
    sp.center.set(0.5, u.mid ? 0.5 : 2 / (ch + 4)); sp.scale.set(w, hh, 1); u.w = w; u.h = hh;   // u.mid: the world point is the middle of the art (the land plus)
  }
  const spriteTop = art => art[1] * PX;   // top edge of the cell above the feet
  const shadowGeo = new THREE.PlaneGeometry(1, 1);   // shared by every shadow (never disposed)
  function makeShadow(art) {   // soft round shadow on the ground
    const m = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({map: shadowTex(), transparent: true, depthWrite: false}));
    const ss = art[1] * PX * 0.8;
    m.rotation.x = -Math.PI / 2; m.scale.set(0.95 * ss, 0.95 * ss, 1); m.renderOrder = 1; return m;   // round, so it looks the same from every angle
  }
  function addThing(art, x, z) {
    const sp = makeSprite(art); sp.position.set(x, 0, z); root.add(sp);
    const sh = makeShadow(art); sh.position.set(x, 0.01, z); root.add(sh); return sp;
  }
  function makeText(text, color = '#fff', bg = null, o) {   // Bramble font, one font pixel = one UI pixel, in screen space (the readable layer)
    const sp = new THREE.Sprite(screenMat(new THREE.SpriteMaterial({depthTest: false, transparent: true}))); sp.renderOrder = 11; sp.layers.set(1);   // drawn after the night tint
    const c = worldText(text, color, bg, o); sp.center.set(0.5, c.below / c.height); sp.material.map = nearest(new THREE.CanvasTexture(c));
    sp.userData.pad = bg ? 2 : 1; sp.scale.set(c.width, c.height, 1); return sp;   // scale = size in art (font) pixels
  }

  // hover cursor + "for sale" marker
  const cursor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.25, depthWrite: false}));
  cursor.rotation.x = -Math.PI / 2; cursor.visible = false; cursor.renderOrder = 2; root.add(cursor);
  // The selected pet's home: a pink outline round the footprint, a faint fill and a slow smooth pulse (opacity only). A world overlay, so smooth:
  // drawn by a shader at screen resolution. Layer 1 (after the night tint) so it stays bright at night; depth-tested, so buildings still cover it.
  const homeU = {uSize: {value: new THREE.Vector2(1, 1)}, uT: {value: 0}};
  const homeMark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({uniforms: homeU, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec2 uSize; uniform float uT; varying vec2 vUv; void main() {
      vec2 q = min(vUv, 1.0 - vUv) * uSize; float d = min(q.x, q.y), w = max(fwidth(d), 1e-4);
      float line = clamp((d - 0.05) / w + 0.5, 0.0, 1.0) * (1.0 - clamp((d - 0.4) / w + 0.5, 0.0, 1.0));
      float fill = clamp((d - 0.4) / w + 0.5, 0.0, 1.0) * 0.3, pulse = 0.78 + 0.22 * sin(uT * 2.6);
      gl_FragColor = vec4(1.0, 0.6, 0.84, (line * 0.95 + fill) * pulse); }`}));
  homeMark.rotation.x = -Math.PI / 2; homeMark.visible = false; homeMark.renderOrder = 12; homeMark.layers.set(1); root.add(homeMark);
  // a see-through building under the pointer while you place one
  let ghost = null, ghostKey = '';

  // ---------- the greenhouse shell (v34): a stone sill, a wooden frame, glass walls and a pitched glass roof round the bays you own, standing on a lawn in a garden ----------
  // Four things, every one a merged mesh with a shared material that is made once and compiled at load (see the warm-up near the end):
  //   wood (vertex colours: sill, posts, rails, rafters, ridge, lamps), glass (one shader: a pane fades where it faces the camera, so you always see in; two smooth sheen streaks per pane),
  //   the lawn (one big plane, an 8 px per unit grass texture out to the haze) and the garden (bushes, trees and flowers from the vegetation code, one mesh, rebuilt when a bay is bought).
  // The outside follows the time of day (sky, haze, night); the inside is lit by lamps that hang from the ridge: at dusk their light joins the light map (see rebuildLights).
  const ghShell = new THREE.Group(); ghShell.visible = false; root.add(ghShell); let ghShellKey = '';
  const ghLamps = []; let ghLampSig = 0;
  const GH_WOOD_MAT = new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide});
  const GH_GLASS_MAT = new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aN; attribute vec2 aUV; varying vec3 vW, vN; varying vec2 vUV;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * aN); vUV = aUV; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vW, vN; varying vec2 vUV;
      void main() {   // a pale blue-green tint; panes that face the camera nearly vanish; two soft diagonal sheen streaks (smooth, at screen resolution)
        float f = dot(normalize(vN), normalize(cameraPosition - vW)), face = smoothstep(-0.1, 0.45, f);
        float u = vUV.x * 0.8 + vUV.y * 0.6, s = min(1.0, exp(-pow((u - 0.4) / 0.07, 2.0)) + 0.7 * exp(-pow((u - 0.72) / 0.035, 2.0)));
        float a = (0.2 + 0.26 * s) * mix(1.0, 0.38, face);
        gl_FragColor = vec4(mix(vec3(0.62, 0.88, 0.82), vec3(1.0), s * 0.75), a);
      }`});
  let ghLawn = null;
  function ghLawnMesh() {   // one plane under everything: grass out to the haze. 128 px = 16 units, so 8 px per unit like the ground; 2 x 2 px clumps of the lawn's own shades
    if (ghLawn) return ghLawn;
    if (!envPx) envSetup();
    const N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d'), im = g.createImageData(N, N), d = im.data;
    for (let by = 0; by < N / 2; by++) for (let bx = 0; bx < N / 2; bx++) {
      const h = hash(bx + 41, by + 17) % 100, c = RAMP[h < 14 ? 1 : h < 32 ? 3 : h < 40 ? 4 : 2];
      for (let k = 0; k < 4; k++) { const o = ((by * 2 + (k >> 1)) * N + bx * 2 + (k & 1)) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; }
    }
    g.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.repeat.set(75, 75); t.anisotropy = 4;
    ghLawn = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshBasicMaterial({map: t, fog: true}));
    ghLawn.rotation.x = -Math.PI / 2; ghLawn.position.set(GH_X + 2.5 * CS, -0.03, 1.5 * CS); ghLawn.userData.keep = true; ghLawn.frustumCulled = false; ghShell.add(ghLawn);
    return ghLawn;
  }
  function syncGhShell(s) {
    if (place !== 'gh') return;
    const k = s.gh.chunks.join(';'); if (k === ghShellKey) return; ghShellKey = k;
    ghLawnMesh(); ghHome(s);   // (a bought bay moves the home view; the camera itself stays where you left it)
    for (const m of ghShell.children.slice()) if (!m.userData.keep) { ghShell.remove(m); m.geometry.dispose(); }   // (the materials are shared and live for the whole session)
    const own = new Set(s.gh.chunks), has = (cx, cz) => own.has(cx + ',' + cz);
    const wp = [], wc = [], wi = [], gp = [], gn = [], gu = [], gi = [], seen = new Set(); ghLamps.length = 0;
    const SHD = [1.06, 0.78, 0.55, 0.62, 0.82];
    const box = (x0, y0, z0, x1, y1, z1, hex) => {
      const c = new THREE.Color(hex);
      for (const [a, b, d, e, sh] of [[[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], SHD[0]], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], SHD[1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], SHD[2]],
        [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], SHD[3]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], SHD[4]]]) {
        const n = wp.length / 3; for (const v of [a, b, d, e]) { wp.push(v[0], v[1], v[2]); wc.push(c.r * sh, c.g * sh, c.b * sh); } wi.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
    };
    const obox = (a, b, wx, wn, hex) => {   // a slanted beam from a to b in a plane of constant x: half-width wx along x, half-thickness wn along its normal (a rafter)
      const c = new THREE.Color(hex), dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dy, dz), ny = dz / l * wn, nz = -dy / l * wn;
      const P = (e, sx, sn) => [e[0] + sx * wx, e[1] + sn * ny, e[2] + sn * nz];
      for (const [q, sh] of [[[P(a, -1, 1), P(b, -1, 1), P(b, 1, 1), P(a, 1, 1)], 1.04], [[P(a, -1, -1), P(b, -1, -1), P(b, 1, -1), P(a, 1, -1)], 0.6], [[P(a, -1, -1), P(b, -1, -1), P(b, -1, 1), P(a, -1, 1)], 0.8], [[P(a, 1, -1), P(b, 1, -1), P(b, 1, 1), P(a, 1, 1)], 0.7]]) {
        const n = wp.length / 3; for (const v of q) { wp.push(v[0], v[1], v[2]); wc.push(c.r * sh, c.g * sh, c.b * sh); } wi.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
    };
    const gq = (p0, p1, p2, p3, nrm) => {   // one glass pane: p0 bottom-left, p1 bottom-right, p2 top-right, p3 top-left; uv 0..1 so the streaks sit inside every pane
      const n = gp.length / 3, uv = [0, 0, 1, 0, 1, 1, 0, 1];
      [p0, p1, p2, p3].forEach((p, i) => { gp.push(p[0], p[1], p[2]); gn.push(nrm[0], nrm[1], nrm[2]); gu.push(uv[i * 2], uv[i * 2 + 1]); });
      gi.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    const gt = (p0, p1, p2, nrm) => {   // a gable triangle
      const n = gp.length / 3, uv = [0, 0, 1, 0, 0.5, 1];
      [p0, p1, p2].forEach((p, i) => { gp.push(p[0], p[1], p[2]); gn.push(nrm[0], nrm[1], nrm[2]); gu.push(uv[i * 2], uv[i * 2 + 1]); });
      gi.push(n, n + 1, n + 2);
    };
    const T = 0.5, W = 0.3, SILL = 0xb8a384, WOOD = 0x8a5a32, POST = 0x6e4727, LAMP = 0xffd98a, E = 2.9, H = 4.6, STEP = CS / 4, RISE = Math.hypot(CS / 2, H - E), SN = [0, (CS / 2) / RISE, -(H - E) / RISE];
    // one outer edge: alongX true = the edge runs along x at z = F; sg = which way is outside (+1 or -1); [a0, a1] its length
    const edge = (alongX, F, sg, a0, a1) => {
      const sp = (a, b, y0, y1, depth, hex) => alongX ? box(a, y0, sg > 0 ? F : F - depth, b, y1, sg > 0 ? F + depth : F, hex) : box(sg > 0 ? F : F - depth, y0, a, sg > 0 ? F + depth : F, y1, b, hex);
      sp(a0 - 0.1, a1 + 0.1, -0.7, 0.35, T, SILL);            // the stone sill (down into the lawn)
      sp(a0, a1, 1.3, 1.44, 0.2, WOOD); sp(a0, a1, E - 0.2, E, 0.2, WOOD);   // the middle rail and the eave plate
      const gpl = F + sg * 0.1, P = (a, y) => alongX ? [a, y, gpl] : [gpl, y, a], nrm = alongX ? [0, 0, sg] : [sg, 0, 0];
      for (let i = 0; i < 4; i++) { const a = a0 + i * STEP, b = a + STEP; gq(P(a, 0.35), P(b, 0.35), P(b, 1.3), P(a, 1.3), nrm); gq(P(a, 1.44), P(b, 1.44), P(b, E - 0.2), P(a, E - 0.2), nrm); }
      if (!alongX) gt(P(a0, E), P(a1, E), [gpl, H, (a0 + a1) / 2], nrm);   // the gable end under the roof
      for (let a = a0; a <= a1 + 0.01; a += STEP) {   // a post at both ends and between every pane (shared by the edges that meet); the middle one of a gable rises to the ridge
        const pk = (alongX ? 'x' : 'z') + F + ',' + a; if (seen.has(pk)) continue; seen.add(pk);
        const w = a === a0 || a >= a1 - 0.01 ? W : 0.2, top = !alongX && Math.abs(a - (a0 + a1) / 2) < 0.01 ? H - 0.1 : E;
        if (alongX) box(a - w / 2, 0.35, sg > 0 ? F : F - w, a + w / 2, top, sg > 0 ? F + w : F, POST); else box(sg > 0 ? F : F - w, 0.35, a - w / 2, sg > 0 ? F + w : F, top, a + w / 2, POST);
      }
    };
    for (const key of s.gh.chunks) {
      const [cx, cz] = key.split(',').map(Number), x0 = cx * CS, z0 = cz * CS, x1 = x0 + CS, z1 = z0 + CS, zm = z0 + CS / 2, my = (E + H) / 2;
      if (!has(cx, cz - 1)) edge(true, z0, -1, x0, x1);
      if (!has(cx, cz + 1)) edge(true, z1, 1, x0, x1);
      if (!has(cx - 1, cz)) edge(false, x0, -1, z0, z1);
      if (!has(cx + 1, cz)) edge(false, x1, 1, z0, z1);
      // the roof: a ridge along x over the middle of the bay, a slope each side (glass in two rows, a glazing bar between), a rafter at every pane line (shared with the bay next door)
      box(x0, H - 0.1, zm - 0.1, x1, H + 0.1, zm + 0.1, WOOD);
      for (const z of [z0, z1]) { const gk = 'g' + x0 + ',' + z; if (!seen.has(gk)) { seen.add(gk); box(x0, E - 0.1, z - 0.1, x1, E + 0.1, z + 0.1, WOOD); } }
      for (const [za, zb, zi] of [[z0, zm, 0.25], [z1, zm, 0.25]]) {   // a glazing bar half way up each slope
        const zz = za + (zb - za) * 0.5; box(x0, my - 0.05, zz - 0.05, x1, my + 0.05, zz + 0.05, WOOD);
      }
      for (let i = 0; i <= 4; i++) {
        const x = x0 + i * STEP, rk = 'r' + x + ',' + z0; if (seen.has(rk)) continue; seen.add(rk);
        obox([x, E, z0], [x, H, zm], 0.07, 0.07, WOOD); obox([x, H, zm], [x, E, z1], 0.07, 0.07, WOOD);
      }
      for (let i = 0; i < 4; i++) {
        const xa = x0 + i * STEP, xb = xa + STEP, zq = (z, t) => z + (zm - z) * t, yq = t => E + (H - E) * t;
        for (const [zs, nrm] of [[z0, SN], [z1, [0, SN[1], -SN[2]]]]) for (const [t0, t1] of [[0, 0.5], [0.5, 1]]) gq([xa, yq(t0), zq(zs, t0)], [xb, yq(t0), zq(zs, t0)], [xb, yq(t1), zq(zs, t1)], [xa, yq(t1), zq(zs, t1)], nrm);
      }
      for (const lx of [x0 + CS * 0.3, x0 + CS * 0.7]) {   // two hanging lamps: a chain, a warm glass lantern and a cap
        box(lx - 0.02, 3.75, zm - 0.02, lx + 0.02, H - 0.1, zm + 0.02, POST); box(lx - 0.16, 3.36, zm - 0.16, lx + 0.16, 3.72, zm + 0.16, LAMP); box(lx - 0.21, 3.72, zm - 0.21, lx + 0.21, 3.8, zm + 0.21, POST);
        ghLamps.push([lx, 3.55, zm]);
      }
    }
    const mk = (g, mat, ro) => { const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = ro; ghShell.add(m); };
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setAttribute('color', new THREE.Float32BufferAttribute(wc, 3)); wg.setIndex(wi); mk(wg, GH_WOOD_MAT, 0);
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('aN', new THREE.Float32BufferAttribute(gn, 3)); gg.setAttribute('aUV', new THREE.Float32BufferAttribute(gu, 2)); gg.setIndex(gi); mk(gg, GH_GLASS_MAT, -1);   // before the sprites, so a plant is never tinted by the glass behind it
    ghLampSig = (ghLampSig + 1) | 0;
    // the garden: bushes, flowers, tall grass, ferns and a few trees on the lawn round the shell (and over bays you have not bought yet), thinning out with the distance
    const rects = s.gh.chunks.map(q => { const [cx, cz] = q.split(',').map(Number); return [cx * CS, cz * CS, cx * CS + CS, cz * CS + CS]; });
    const dOwn = (x, z) => { let m = 1e9; for (const [a, b, c, d] of rects) m = Math.min(m, Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - z, 0, z - d))); return m; };
    const vb = new VB(decoSheet().width, imgs.deco16.height, 0), q = GQ().veg, QK = [0.4, 0.7, 1][q];
    for (let x = (GH_CX + 1) * CS - 16; x < (GH_CX + 1 + GH_GRID) * CS + 16; x++) for (let z = -16; z < GH_GRID * CS + 16; z++) {
      const d = dOwn(x + 0.5, z + 0.5); if (d < 1.3) continue;
      const p = (hash(x * 7 + 3, z * 13 + 5) % 1000) / 1000, h = hash(x * 3 + 1, z * 5 + 9), near = d < 14 ? 1 : 0.5, ax = x + 0.2 + (h % 60) / 100, az = z + 0.2 + ((h >> 8) % 60) / 100;
      const tT = 0.004 * QK, tB = tT + 0.012 * QK * near, tF = tB + 0.05 * QK * near, tG = tF + 0.04 * QK * near, tN = tG + 0.015 * QK * near;
      if (p < tT) { if (d >= 7) vegTree(vb, h % 3, 3, ax, az, h % 997, q); }
      else if (p < tB) { if (d >= 2.4) vegBush(vb, h % 4 === 0, h % 3 === 0, ax, az, h % 997, q); }
      else if (p < tN) vegCrossed(vb, p < tF ? 'flower' : p < tG ? 'tall' : 'fern', ax, az, h >> 4, p < tG && p >= tF ? 2 : 1.4);
    }
    const gm = vegMesh(vb, 'deco16'); if (gm) ghShell.add(gm);
  }
  // go inside the greenhouse ('gh') or back to the farm ('farm'): the camera jumps (the two places are far apart), the other place's views are dropped
  let homeFarm = null, farmCam = null;
  const ghHome = s => { const b = ghBounds(s), n = Math.max(b[2] - b[0], b[3] - b[1]) / CS; Object.assign(HOME, {x: (b[0] + b[2]) / 2, z: (b[1] + b[3]) / 2, yaw: 0, pitch: 55, dist: Math.min(maxDist(), (26 + 12 * n) * narrowK)}); };   // the home view frames every bay you own and some garden round it
  function setPlace(s, p) {
    if (p === place) return; place = p; const gh = p === 'gh';
    for (const [k, c] of [...chunkV]) dropChunk(k, c);
    nOwned = nOwnN = -1; saleKey = saleQ = ''; areaKey = '#'; wantPending = true; camChanged = true; ghShellKey = ''; ghLampSig = (ghLampSig + 1) | 0;
    islandRoot.visible = !gh; for (const c of clouds) c.visible = !gh; for (const g of islets) g.visible = !gh; ghShell.visible = gh;
    if (skyEl && sunG) { skyQ = -1; sunQ = -1; sOp = 0; sunG.style.display = 'none'; sx = -1e9; }
    sGold = 0; lim = gh ? ghBounds(s) : bounds(s); curS = s;
    if (gh) { homeFarm = {...HOME}; farmCam = {...cam}; ghHome(s); }
    else if (homeFarm) { Object.assign(HOME, homeFarm); }
    const to = gh ? HOME : farmCam || HOME; Object.assign(cam, to); Object.assign(view, to); vel.x = vel.z = 0; landRefresh(s);   // back on the farm the camera is where you left it
  }

  // ---------- pet work areas: a soft tint over the owned chunks of an area + a border along its edge (smooth world overlay, flat on the ground) ----------
  // Two merged vertex-colour meshes (tint, border), rebuilt only when the shown areas or the owned land change; nothing exists while none is shown.
  // One tint per chunk (areas that overlap never stack to a heavy colour); each area has its own border colour and an inset per index so shared edges stay readable.
  const AREA_COL = [0x7fe0ff, 0xc9a0ff, 0x8af0a8, 0xffe07a], AREA_OUT = 0xffa248;
  let areaIn = {rects: [], all: false}, areaGhost = null, areaKey = '', areaTint = null, areaLine = null;
  function setAreaMeshes(tg, lg) {
    for (const m of [areaTint, areaLine]) if (m) { root.remove(m); m.geometry.dispose(); m.material.dispose(); }
    const mk = (g, op, ro) => { if (!g) return null; const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide})); m.renderOrder = ro; m.frustumCulled = false; root.add(m); return m; };
    areaTint = mk(tg, 0.3, 1); areaLine = mk(lg, 0.95, 2);
  }
  function syncAreas(s) {
    if (place === 'gh') { if (areaKey) { areaKey = ''; setAreaMeshes(null, null); } return; }   // pet work areas are the farm's
    const rects = areaIn.rects.slice(); if (areaGhost && !rects.some(r => r.join() === areaGhost.join())) rects.push(areaGhost);
    const key = rects.length || areaIn.all ? rects.map(r => r.join()).join(';') + '|' + areaIn.all + '|' + s.chunks.length + ':' + s.chunks[s.chunks.length - 1] : '';
    if (key === areaKey) return; areaKey = key;
    if (!key) { setAreaMeshes(null, null); return; }
    const tp = [], tc = [], ti = [], lp = [], lc = [], li = [], own = new Set(s.chunks);
    const quad = (p, c, ix, x0, z0, x1, z1, y, hex) => {
      const col = new THREE.Color(hex), i = p.length / 3; p.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1); for (let q = 0; q < 4; q++) c.push(col.r, col.g, col.b); ix.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    const inR = (r, cx, cz) => cx >= r[0] && cx <= r[2] && cz >= r[1] && cz <= r[3], W = 0.32;
    for (const ck of s.chunks) {
      const [cx, cz] = ck.split(',').map(Number), x0 = cx * CS, z0 = cz * CS, x1 = x0 + CS, z1 = z0 + CS;
      const cov = rects.some(r => inR(r, cx, cz));
      if (cov) quad(tp, tc, ti, x0, z0, x1, z1, 0.014, 0x5fd0ff); else if (areaIn.all) quad(tp, tc, ti, x0, z0, x1, z1, 0.014, AREA_OUT);
      rects.forEach((r, i) => {
        if (!inR(r, cx, cz)) return;
        const o = i * W * 1.4, y = 0.018 + i * 0.001, hex = AREA_COL[i % AREA_COL.length];
        if (!inR(r, cx, cz - 1)) quad(lp, lc, li, x0, z0 + o, x1, z0 + o + W, y, hex);
        if (!inR(r, cx, cz + 1)) quad(lp, lc, li, x0, z1 - o - W, x1, z1 - o, y, hex);
        if (!inR(r, cx - 1, cz)) quad(lp, lc, li, x0 + o, z0, x0 + o + W, z1, y, hex);
        if (!inR(r, cx + 1, cz)) quad(lp, lc, li, x1 - o - W, z0, x1 - o, z1, y, hex);
      });
    }
    const geo = (p, c, ix) => { if (!ix.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); return g; };
    setAreaMeshes(geo(tp, tc, ti), geo(lp, lc, li));
  }

  // ---------- buildings: 3D models. A site rises out of the ground inside a scaffold while it builds itself ----------
  const bldV = new Map();
  const BAR_W = 16, barW = k => Math.max(0.001, Math.round(Math.min(1, k) * BAR_W));   // the fill is a whole number of art pixels
  let movingId = null;   // the building picked up with MOVE: it stays drawn dimmed where it was until you put it down
  const STEAM = ['#e8e4ef', '#cfcadb', '#ffffff'];
  // a kind with no 3D model yet (models.js has none) is drawn as its icon, standing upright in the middle of its cells
  function fallbackSprite(kind) {
    const d = BUILDINGS[kind], sp = makeSprite(d.art); sp.position.set(d.fw / 2, 0, d.fd / 2); return sp;
  }
  // a model is built on its unturned footprint (W x D cells, corner at 0,0). A pivot group turns it r quarter turns clockwise about its centre and
  // puts that centre on the centre of the turned footprint, so the model fills exactly the cells the sim says it covers.
  function turnPivot(pivot, model, kind, r) {
    const d = BUILDINGS[kind], [fw, fd] = footprint(kind, r);
    pivot.rotation.y = -(r || 0) * Math.PI / 2; pivot.position.set(fw / 2, 0, fd / 2); model.position.set(-d.fw / 2, 0, -d.fd / 2);
  }
  function makeBldView(b) {
    const v = {grp: new THREE.Group(), model: buildModel(b.kind), kind: b.kind, site: false, at: [b.x + b.fw / 2, b.z + b.fd / 2]};
    if (!v.model.children.length) { v.fb = fallbackSprite(b.kind); v.model.add(v.fb); }
    v.turn = new THREE.Group(); v.turn.add(v.model); turnPivot(v.turn, v.model, b.kind, b.r);
    v.grp.position.set(b.x, 0, b.z); v.grp.add(v.turn); root.add(v.grp);
    v.model.traverse(o => { if (o.isMesh) o.userData.bld = b.id; });
    const cx = b.x + b.fw / 2, top = modelHeight(b.kind);
    if (BUILDINGS[b.kind].station) {   // ingredient icons over a station (up to 3 kinds), and a work bar
      v.icons = [0, 1, 2].map(k => { const ic = makeSprite(produceArt(CROPS[0]), undefined, true, UI); ic.position.set(cx, top - 0.1, b.z + b.fd / 2 + 0.1); ic.visible = false; root.add(ic); return ic; });
    }
    v.barBg = barSprite(0x1a1418, 0.85); v.bar = barSprite(0x7ed957, 1);
    v.barBg.scale.set(BAR_W + 2, 4, 1); v.bar.scale.set(BAR_W, 2, 1); v.bar.center.set(0, 0.5); v.bar.renderOrder = 11; v.bar.material.userData.off.value.x = -BAR_W / 2;   // 16 x 2 art pixels in a 1 px frame
    root.add(v.barBg, v.bar);
    v.barY = top + 0.8; v.barBg.visible = v.bar.visible = false;
    const d = BUILDINGS[b.kind];
    if (d.hive) {   // a honey jar over a hive with a full jar (its bees are the ambient bees, see stepBees)
      v.jar = makeSprite(ITEMS.honey.art, undefined, true, UI); v.jar.position.set(cx, top + 0.1, b.z + 0.6); v.jar.visible = false; root.add(v.jar);
      v.hive = true; v.b = b;
    }
    if (b.kind === 'msign' && b.plant && cropById[b.plant]) {   // a Mastery sign shows the plant it honours
      v.plantSp = makeSprite(produceArt(cropById[b.plant]), undefined, true, UI); v.plantSp.position.set(cx, top + 0.1, b.z + 0.5); v.plantSp.visible = false; root.add(v.plantSp);
    }
    if (b.kind === 'lamp') { v.glow = makeGlow(1.5, GOLD, cx, 0.9, b.z + 0.5, 3); v.bulb = makeGlow(0.5, GOLD, cx, 1.45, b.z + 0.5); v.glow.visible = v.bulb.visible = false; }
    if (b.kind === 'pot' || b.kind === 'cauldron') { v.glow = makeGlow(1.4, FIRE, cx, 0.35, b.z + b.fd / 2, 3); v.bulb = makeGlow(0.45, FIRE, cx, 0.55, b.z + b.fd / 2, 2); v.glow.visible = v.bulb.visible = false; }
    return v;
  }
  // fire: drawn frames (models.js FLAME_FRAMES), one shown at a time, never a stretched model; a second flame layer runs a frame apart
  const flame = (an, name, on, now, shift = 0) => {
    const at = Math.floor(now / 110 + shift) % 3;
    for (let i = 0; i < 3; i++) { const m = an[name + (i || '')]; if (m) m.visible = on && i === at; }
  };
  // Station icons, the out-box item, the honey jar and the work bar are pinned above the model in screen space: on its centre line,
  // raised to the highest point of the model on screen, then a stack going up from 2 art pixels above it (icon row, then the
  // out item or jar, then the bar). At any zoom they never cover the model.
  const pinV = new THREE.Vector3();
  const pinBoxes = [];   // each pinned stack's top on screen (art px, y up): pop-ups start above it
  function modelBox(m) {   // a model's world height range and up to 64 vertices of its upper half (this three.js build has no Box3)
    m.updateWorldMatrix(true, true);
    const all = [], q = new THREE.Vector3(); let lo = 1e9, hi = -1e9;
    m.traverse(o => {
      const pa = o.isMesh && o.visible !== false && o.geometry && o.geometry.attributes.position; if (!pa) return;
      for (let i = 0; i < pa.count; i++) { q.set(pa.getX(i), pa.getY(i), pa.getZ(i)).applyMatrix4(o.matrixWorld); all.push(q.x, q.y, q.z); lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }
    });
    const up = []; for (let i = 0; i < all.length; i += 3) if (all[i + 1] >= (lo + hi) / 2) up.push(i);
    const k = Math.max(1, Math.ceil(up.length / 64)), pts = [];
    for (let j = 0; j < up.length; j += k) pts.push(all[up[j]], all[up[j] + 1], all[up[j] + 2]);
    let top = 0; for (let j = 1; j < up.length; j++) if (all[up[j] + 1] > all[up[top] + 1]) top = j;   // always keep the highest point
    if (up.length) pts.push(all[up[top]], all[up[top] + 1], all[up[top] + 2]);
    return {lo, hi, pts};
  }
  function pinBuilding(v, b, h, now) {
    if (!(v.icons || v.jar || v.outSp || v.bar.visible)) return;
    // the stack stands on the model's centre line (Binaya, 2026-11-28: "UI over 3d models are not in the right place"): anchored at
    // the top centre, then raised in screen space to the highest corner of the top rectangle, so it never covers the model
    // the model's own upper vertices (sampled once per model), not its footprint or table height: a round cauldron is narrower and lower
    const bk = b.x + ',' + b.z + ',' + (b.r | 0);   // made again when the model changes or the building moves or turns
    if (v.model && (v.bbM !== v.model || v.bbK !== bk)) { v.bbM = v.model; v.bbK = bk; v.bb = modelBox(v.model); }
    const bb = v.model && v.bb && v.bb.pts.length ? v.bb : null;
    const ax = b.x + b.fw / 2, az = b.z + b.fd / 2;
    if (bb) h = bb.hi;
    let top = -1e9;
    if (bb) for (let i = 0; i < bb.pts.length; i += 3) { pinV.set(bb.pts[i], bb.pts[i + 1], bb.pts[i + 2]).project(camera); if (pinV.y > top) top = pinV.y; }
    else for (let i = 0; i < 4; i++) { pinV.set(b.x + (i & 1) * b.fw, h, b.z + (i >> 1) * b.fd).project(camera); if (pinV.y > top) top = pinV.y; }
    pinV.set(ax, h, az).project(camera); const u = SCR.px.value, cy = pinV.y;
    const lift = Math.max(0, Math.round((top - cy) * 0.5 * SCR.size.value.y / u));   // art px from the centre up to the highest corner
    let y = 2 + lift;   // art px above the anchor where the next thing's visible bottom goes
    const put = (sp, bob = 0) => { sp.position.set(ax, h, az); sp.material.userData.off.value.y = y - 2 + bob; };   // a sprite's art starts 2 px above its anchor (its padding)
    if (v.icons) { let any = false; for (const ic of v.icons) if (ic.visible) { put(ic); any = true; } if (any) y += 10; }
    const bob = Math.round(Math.sin(now / 500 + b.id));   // a whole art pixel up and down
    if (v.outSp && v.outSp.visible) { put(v.outSp, bob); y += 10; }
    if (v.jar && v.jar.visible) { put(v.jar, bob); y += 10; }
    if (v.barBg.visible || v.bar.visible) {
      for (const sp of [v.barBg, v.bar]) { sp.position.set(ax, h, az); sp.material.userData.off.value.y = y + 2; }   // 4 px frame, centred: its bottom is at y
      y += 4;
    }
    const hw = Math.max(9, (v.icons ? v.icons.length * 5 : 0));
    const cx = (pinV.x * 0.5 + 0.5) * SCR.size.value.x / u, y0 = (cy * 0.5 + 0.5) * SCR.size.value.y / u;
    pinBoxes.push({x0: cx - hw, x1: cx + hw, y0: y0 + lift, y1: y0 + y});
  }
  function dropBldView(v) {
    v.gone = true;
    if (v.fb) v.fb.material.dispose();
    root.remove(v.grp); disposeModel(v.model); if (v.scaf) disposeModel(v.scaf);
    for (const o of [...(v.icons || []), ...(v.bees || []), v.bar, v.barBg, v.jar, v.plantSp, v.outSp, v.glow, v.bulb]) if (o) { root.remove(o); o.material.dispose(); }
  }
  // ---------- ambient bees (view only, never saved) ----------
  // Each finished hive has bees that leave it by day, fly a curved path to a mature orchard plant in reach (now and then a wild tree
  // or flower), hover round it, fly back and go in. One instanced quad batch draws them all (one draw call): a 4 px bee in an 8x8 cell,
  // 2 drawn wing frames swapped by the shader, flipped by the flight direction, never scaled. Bees stay in at night.
  const BEE_MAX = 96, BEE_HIVE = 8, BEE_IN = 0, BEE_GO = 1, BEE_HOVER = 2, BEE_BACK = 3, BEE_CIRC = 4;
  const beePool = [], beeAct = [];   // free bee records, bees in use (records are reused: no allocation per frame)
  for (let i = 0; i < BEE_MAX; i++) beePool.push({v: null, st: 0, t: 0, u: 0, dur: 1, x: 0, y: 0, z: 0, x0: 0, y0: 0, z0: 0, cx: 0, cy: 0, cz: 0, x1: 0, y1: 0, z1: 0, nx: 0, tx: 0, ty: 0, tz: 0, r: 0, a: 0, w: 0, ph: 0, dx: 1, dz: 0, tt: 0, vis: false, off: 0});
  // the slim three build has no instancing: one geometry of BEE_MAX quads (4 corners each, a draw range for the bees out), still one draw call
  const beeGeo = new THREE.BufferGeometry(), beeIdx = new Uint16Array(BEE_MAX * 6), beeC = new Float32Array(BEE_MAX * 12), beeUv = new Float32Array(BEE_MAX * 8);
  for (let i = 0; i < BEE_MAX; i++) {
    beeIdx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    for (let c = 0; c < 4; c++) { beeC[i * 12 + c * 3] = (c & 1) - 0.5; beeC[i * 12 + c * 3 + 1] = 0.5 - (c >> 1); beeUv[i * 8 + c * 2] = c & 1; beeUv[i * 8 + c * 2 + 1] = 1 - (c >> 1); }
  }
  const beeP = new THREE.BufferAttribute(new Float32Array(BEE_MAX * 12), 3).setUsage(35048);
  const beeD = new THREE.BufferAttribute(new Float32Array(BEE_MAX * 12), 3).setUsage(35048);   // x, z = flight direction, y = wing phase
  beeGeo.setIndex(new THREE.BufferAttribute(beeIdx, 1)); beeGeo.setAttribute('position', new THREE.BufferAttribute(beeC, 3)); beeGeo.setAttribute('uv', new THREE.BufferAttribute(beeUv, 2));
  beeGeo.setAttribute('aPos', beeP); beeGeo.setAttribute('aDir', beeD); beeGeo.setDrawRange(0, 0);
  const beeU = {uTime: {value: 0}, uMap: {value: null}, spriteTilt};
  const beeMesh = new THREE.Mesh(beeGeo, new THREE.ShaderMaterial({uniforms: beeU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aPos; attribute vec3 aDir; uniform float uTime; uniform float spriteTilt; varying vec2 vUv;
      void main() {
        vec3 rightW = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        float fl = dot(vec3(aDir.x, 0.0, aDir.z), rightW) < 0.0 ? 1.0 : 0.0, fr = mod(floor(uTime * 18.0 + aDir.y), 2.0);   // facing, and the wing frame (drawn frames, ~9 flaps a second)
        vUv = vec2(((fl > 0.5 ? 1.0 - uv.x : uv.x) + fr) * 0.5, uv.y);
        vec4 mvPosition = viewMatrix * vec4(aPos, 1.0); mvPosition.xy += position.xy;   // an 8 px cell = 1 world unit, always facing the camera
        gl_Position = projectionMatrix * mvPosition;
        float z0 = mvPosition.z; vec4 tp = mvPosition; tp.z = min(z0 + (aPos.y + 0.3) * spriteTilt, z0 * 0.3); tp.xy *= tp.z / z0;
        vec4 tc = projectionMatrix * tp; gl_Position.z = clamp(tc.z / tc.w, -1.0, 1.0) * gl_Position.w;
      }`,
    fragmentShader: AA_GLSL + `uniform sampler2D uMap; varying vec2 vUv;
      void main() { vec4 c = aaTex(uMap, vUv); if (c.a < 0.02) discard; gl_FragColor = c; }`}));
  beeMesh.frustumCulled = false; beeMesh.visible = false; beeMesh.renderOrder = 4; root.add(beeMesh);
  const rnd = (a, b) => a + Math.random() * (b - a);
  // where a hive's bees can go: its mature orchard plants in reach (the same rule as the honey), plus wild trees and flowers (cached 5 s of view time)
  function beeTargets(v, b, now) {
    if (v.bt && now - v.btT < 5000) return v.bt;
    const R = HIVE.reach, pl = [], wild = [], seenP = new Set(); v.btT = now;
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
      const t = tileAt(curS, b.x + dx, b.z + dz); if (!t) continue;
      if (t.soil) {
        const p = plotAt(curS, t.x, t.z);
        if (p && p.crop && !seenP.has(p) && p.crop.g >= 1 && cropById[p.crop.id].orchard) { seenP.add(p); pl.push([p.x + 1, 1.7, p.z + 1]); }
      } else if (t.n && t.n.k === 'tree') wild.push([t.x + 0.5, 1.4, t.z + 0.5]);
      else if (t.n && t.n.k === 'flower') wild.push([t.x + 0.5, 0.35, t.z + 0.5]);
    }
    v.bt = {pl, wild}; return v.bt;
  }
  function beeGo(b, x1, y1, z1, nx) {   // start a curved flight from where the bee is to (x1, y1, z1)
    b.x0 = b.x; b.y0 = b.y; b.z0 = b.z; b.x1 = x1; b.y1 = y1; b.z1 = z1; b.nx = nx; b.u = 0;
    const dx = x1 - b.x, dz = z1 - b.z, d = Math.hypot(dx, dz) + Math.abs(y1 - b.y), side = rnd(-0.35, 0.35) * d;   // the bend sits to one side and a bit above the line
    b.cx = (b.x + x1) / 2 - dz / (d + 1e-3) * side; b.cz = (b.z + z1) / 2 + dx / (d + 1e-3) * side; b.cy = (b.y + y1) / 2 + rnd(0.1, 0.5) + d * 0.08;
    b.dur = Math.max(0.9, d / rnd(1.0, 1.5));
  }
  function beeFree(b) { const i = beeAct.indexOf(b); if (i >= 0) beeAct.splice(i, 1); b.v = null; beePool.push(b); }
  function stepBees(s, now, dt) {
    if (clockLock !== null) dt = 0;   // dev: a frozen clock freezes the bees too (repeatable shots)
    dt = Math.min(dt, 0.1);
    if (!beeU.uMap.value && imgs.bees8) beeU.uMap.value = aa(new THREE.CanvasTexture(imgs.bees8));
    if (!beeU.uMap.value) return;
    const out = nightK < 0.6 && !calmMQ.matches;
    for (const v of bldV.values()) {   // hives with a view: bring each one's bee count to what its plants feed
      if (!v.hive) continue;
      const b = v.b;
      if (!v.hiveOk) { if (v.bees2) { for (const e of v.bees2) e.v = null; v.bees2.length = 0; } continue; }
      const tg = beeTargets(v, b, now), want = tg.pl.length ? Math.min(BEE_HIVE, 2 + tg.pl.length) : 2;
      const have = v.bees2 || (v.bees2 = []);
      while (have.length < want && beePool.length) { const e = beePool.pop(); e.v = v; e.st = BEE_IN; e.t = rnd(0.2, 3); e.ph = rnd(0, 6.28); e.vis = false; e.off = 0; e.dx = 1; e.dz = 0; e.tt = rnd(0, 100); have.push(e); beeAct.push(e); }
      while (have.length > want) { const e = have.pop(); if (e.st === BEE_IN) beeFree(e); else e.off = 1; }   // a bee that is out finishes its trip, then goes
    }
    let n = 0;
    for (let i = beeAct.length - 1; i >= 0; i--) {
      const e = beeAct[i], v = e.v;
      if (!v || v.gone) { beeFree(e); continue; }
      const b = v.b, tg = v.bt, cx = b.x + b.fw / 2, cz = b.z + b.fd / 2, cy = Math.min(v.top, 0.9) * 0.85;
      e.t -= dt; e.tt += dt;
      const px = e.x, pz = e.z;
      if (e.st === BEE_IN) {
        e.vis = false; e.x = cx; e.y = cy; e.z = cz;
        if (e.t <= 0) {
          if (e.off) { beeFree(e); continue; }
          if (!out) e.t = rnd(0.5, 2);
          else if (tg && tg.pl.length) {   // a mature orchard plant most of the time, a wild tree or flowers now and then
            const wild = tg.wild.length && Math.random() < 0.2, L = wild ? tg.wild : tg.pl, T = L[Math.floor(Math.random() * L.length)];
            e.tx = T[0]; e.ty = T[1]; e.tz = T[2]; e.r = rnd(0.2, 0.4); e.a = rnd(0, 6.28); e.w = rnd(1.6, 2.6) * (Math.random() < 0.5 ? -1 : 1);
            beeGo(e, e.tx + Math.cos(e.a) * e.r, e.ty, e.tz + Math.sin(e.a) * e.r, BEE_HOVER);
            e.st = BEE_GO; e.vis = true;
          } else {   // no plant in reach: just circle the hive for a while
            e.r = rnd(0.45, 0.8); e.a = rnd(0, 6.28); e.w = rnd(1.2, 2) * (Math.random() < 0.5 ? -1 : 1);
            beeGo(e, cx + Math.cos(e.a) * e.r, 0.9 + rnd(0, 0.3), cz + Math.sin(e.a) * e.r, BEE_CIRC); e.tx = cx; e.ty = 0.9; e.tz = cz;
            e.st = BEE_GO; e.vis = true;
          }
        }
      } else if (e.st === BEE_GO || e.st === BEE_BACK) {
        e.u += dt / e.dur; const u = Math.min(1, e.u), k = u * u * (3 - 2 * u), m = 1 - k;
        e.x = m * m * e.x0 + 2 * m * k * e.cx + k * k * e.x1; e.y = m * m * e.y0 + 2 * m * k * e.cy + k * k * e.y1; e.z = m * m * e.z0 + 2 * m * k * e.cz + k * k * e.z1;
        e.x += Math.sin(e.tt * 5.1 + e.ph) * 0.05; e.z += Math.cos(e.tt * 4.3 + e.ph * 2) * 0.05; e.y += Math.sin(e.tt * 7.3 + e.ph * 1.7) * 0.05;   // a little wobble
        e.vis = !(e.st === BEE_BACK && u > 0.94);
        if (e.u >= 1) {
          if (e.st === BEE_BACK) { e.st = BEE_IN; e.t = rnd(1, 5); }
          else if (e.nx === BEE_HOVER) { e.st = BEE_HOVER; e.t = rnd(1.5, 3.5); }
          else { e.st = BEE_CIRC; e.t = rnd(5, 9); }
        }
      } else {   // hovering round the blossoms (or circling the hive)
        e.a += e.w * dt;
        const circ = e.st === BEE_CIRC, r = e.r * (1 + 0.25 * Math.sin(e.tt * 1.7 + e.ph));
        e.x = e.tx + Math.cos(e.a) * r + Math.sin(e.tt * 5.1 + e.ph) * 0.05; e.z = e.tz + Math.sin(e.a) * r + Math.cos(e.tt * 4.3 + e.ph * 2) * 0.05;
        e.y = e.ty + (circ ? 0 : 0.12 * Math.sin(e.tt * 2.3 + e.ph)) + Math.sin(e.tt * 7.3 + e.ph * 1.7) * 0.05;
        if (e.t <= 0) { beeGo(e, cx, cy, cz, 0); e.st = BEE_BACK; }
      }
      if (dt > 1e-4 && e.vis) {   // facing follows the flight, smoothed
        const k = 1 - Math.exp(-10 * dt), vx = (e.x - px) / dt, vz = (e.z - pz) / dt;
        if (Math.hypot(vx, vz) > 0.05) { e.dx += (vx - e.dx) * k; e.dz += (vz - e.dz) * k; }
      }
      if (e.vis && n < BEE_MAX) {
        for (let c = 0, o = n * 12; c < 4; c++, o += 3) { beeP.array[o] = e.x; beeP.array[o + 1] = e.y; beeP.array[o + 2] = e.z; beeD.array[o] = e.dx; beeD.array[o + 1] = e.ph * 2.9; beeD.array[o + 2] = e.dz; }
        n++;
      }
    }
    beeMesh.visible = n > 0; beeGeo.setDrawRange(0, n * 6);
    if (n) { beeP.needsUpdate = beeD.needsUpdate = true; beeU.uTime.value = now / 1000; }
  }
  function syncBuildings(s, now, dt) {
    const seen = new Set();
    for (const b of s.buildings) {
      seen.add(b.id);
      let v = bldV.get(b.id);
      const bk = Math.floor((b.x + b.fw / 2) / CS) + ',' + Math.floor((b.z + b.fd / 2) / CS);
      if (!want.has(bk)) { if (v && !chunkV.has(bk)) { dropBldView(v); bldV.delete(b.id); } continue; }   // out of sight: no work, and no view once its chunk has none
      if (v && (v.px !== b.x || v.pz !== b.z || v.pr !== (b.r || 0))) {   // moved or turned: it stands at its new spot at once (the old view goes, the new one is built where it is now)
        if (!still()) burst(v.at[0], 0.1, v.at[1], ['#d8cfae', '#bfb48e', '#a87547'], 8, {up: 1.2, spread: 1, life: 0.45});
        dropBldView(v); v = null; bldV.delete(b.id);
      }
      if (!v) {   // a new site rises out of the ground in a puff of dust
        v = makeBldView(b); bldV.set(b.id, v); v.px = b.x; v.pz = b.z; v.pr = b.r || 0;
        if (!landHold(bk, v, b) && !still()) { appear(v.grp); burst(v.at[0], 0.05, v.at[1], ['#d8cfae', '#bfb48e', '#a87547'], 10, {up: 1.4, spread: 1.1, life: 0.5}); }   // on land that is still rising: it waits for the plants' pop-in
      }
      if (movingId !== null && (movingId === b.id) !== !!v.dim) { v.dim = movingId === b.id; setOpacity(v.model, v.dim ? 0.45 : 1); }
      else if (movingId === null && v.dim) { v.dim = false; setOpacity(v.model, 1); }
      const cx = b.x + b.fw / 2, cz = b.z + b.fd / 2, h = modelHeight(b.kind);
      // construction: clip the model at the built height, show the scaffold and a progress bar
      const sb = b.build || (b.rb ? {t: b.rb.total - b.rb.t, need: b.rb.total} : null);   // a rebuilding building looks like a site: scaffold and progress bar
      if (sb && !v.site) {
        v.site = true; v.clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0); setClip(v.model, v.clip);
        v.scaf = buildScaffold(b.fw, b.fd, b.kind); v.grp.add(v.scaf);
      }
      if (sb) {
        const k = Math.min(1, sb.t / sb.need);
        v.clip.constant = -0.4 + k * (h + 0.6);   // keeps y < constant (a little under 0 so low parts show from the start)
        show(v.bar, true); show(v.barBg, true); v.bar.scale.x = barW(k);
        v.barBg.position.set(cx, v.barY, cz); v.bar.position.set(cx, v.barY, cz);
        if (now - (v.dustT || 0) > 700) { v.dustT = now; burst(cx + (Math.random() - 0.5) * b.fw * 0.6, Math.min(h, k * h) + 0.05, cz + b.fd * 0.3, ['#d8cfae', '#bfb48e', '#a87547'], 3, {up: 1, spread: 0.5, life: 0.5}); }
      } else if (v.site) {   // just finished: drop the scaffold, pop
        const sc = v.scaf; v.site = false; setClip(v.model, null); v.scaf = null; v.popT = now;
        vanish(sc, () => { v.grp.remove(sc); disposeModel(sc); });   // the scaffold folds down
        show(v.bar, false); show(v.barBg, false);
        burst(cx, 0.1, cz, ['#d8cfae', '#bfb48e', '#fff3b0', '#ffd166'], 22, {up: 2.6, spread: 1.6, life: 0.8});
      }
      if (v.popT !== undefined) {   // a little squash-and-stretch when a building is done (whole pixels stay square)
        const k = (now - v.popT) / 300;   // 0.3 s, ends at exactly scale 1
        const f = k >= 1 ? 1 : 1 + Math.sin(k * Math.PI) * 0.08;
        v.model.scale.set(1 / Math.sqrt(f), f, 1 / Math.sqrt(f)); { const d = BUILDINGS[b.kind], q = 1 - 1 / Math.sqrt(f); v.model.position.set(-d.fw / 2 + d.fw / 2 * q, 0, -d.fd / 2 + d.fd / 2 * q); }
        if (k >= 1) delete v.popT;
      }
      if (b.kind === 'fence') {   // rails reach toward the fences next to it
        const f = (dx, dz) => { const o = buildingAt(s, b.x + dx, b.z + dz); return !!o && o.kind === 'fence'; };
        const m = (f(1, 0) ? 1 : 0) | (f(-1, 0) ? 2 : 0) | (f(0, 1) ? 4 : 0) | (f(0, -1) ? 8 : 0);
        if (m !== v.mask) {
          if (v.mask !== undefined && !still()) v.popT = now;   // new rails: a little squash
          v.mask = m; v.turn.remove(v.model); disposeModel(v.model); v.model = buildModel('fence', m); v.turn.add(v.model); turnPivot(v.turn, v.model, 'fence', b.r);
          v.model.traverse(o => { if (o.isMesh) o.userData.bld = b.id; }); if (v.site) setClip(v.model, v.clip);
        }
      }
      const an = v.model.userData.anim;
      let cooking = false;
      if (v.icons) {
        // what is in it: one icon per kind of item (a tool needs 7 things; 3 icons read better than 7)
        const r = RECIPES[b.recipe], need = r ? recipeCount(r) : 3; cooking = !sb && !!r && b.items.length >= need;
        const kinds = [...new Set(b.items)].slice(0, 3);
        v.icons.forEach((ic, j) => { const id = kinds[j], on = !!id && !!ITEMS[id]; show(ic, on); if (on) { swapArt(ic, ITEMS[id].art); ic.material.userData.off.value.x = (j - (kinds.length - 1) / 2) * 10; } });   // side by side on screen, 10 art px apart
        if (!sb) {
          show(v.bar, cooking); show(v.barBg, cooking); v.bar.scale.x = barW(cooking ? b.t / r.time : 0);
          v.barBg.position.set(cx, v.barY, cz); v.bar.position.set(cx, v.barY, cz);
        }
      }
      if (b.kind === 'bench' && cooking && now - (v.chipT || 0) > 420) { v.chipT = now; burst(cx + 0.1, 0.95, cz, ['#c08f5c', '#a87547', '#e8d2a8'], 3, {up: 1.4, spread: 0.6, life: 0.5}); }
      if (b.kind === 'cauldron') {
        show(an.brew, b.items.length > 0); flame(an, 'fire', cooking, now);
        if (cooking) {
          an.brew.position.y = Math.sin(now / 180) * 0.01;
          if (now - (v.steamT || 0) > 300) { v.steamT = now; burst(cx + (Math.random() - 0.5) * 0.7, 1.3, cz + 0.1, ['#8ae06a', '#c8f5b0', '#5fbf4a'], 1, {up: 0.8, spread: 0.2, life: 1, grav: -0.5}); }
        } else an.brew.position.y = 0;   // at rest on the exact art pixel
      }
      if (b.kind === 'sprinkler' && !b.build) {
        const on = now - (v.sprayT || -1e9) < 1500; an.head.rotation.y = on ? now / 120 : an.head.rotation.y;
        const ca = Math.cos(an.head.rotation.y), sa = Math.sin(an.head.rotation.y);   // turn about the footprint centre (1, 1)
        an.head.position.set(1 - ca - sa, 0, 1 + sa - ca);
        if (on && now - (v.dropT || 0) > 90) { v.dropT = now; const a = now / 120; burst(b.x + 1 + Math.cos(a) * 0.8, 1.1, b.z + 1 + Math.sin(a) * 0.8, SPLASH, 3, {up: 1.6, spread: 3.2, life: 0.7}); }   // drops fly out to the ring of plots (about 2.5 cells)
      }
      if (b.kind === 'balloon' && !b.build) {
        // the balloon lifts off when pets go, is away for the trip, and drifts back down before they land
        const tr = s.trip, T = tr ? EXPEDITIONS[tr.to].time : 0, up = tr ? Math.min(Math.max(0, tr.t / 5), Math.max(0, (T - tr.t) / 5), 1) : 0;
        const e = up * up * (3 - 2 * up);
        an.ship.position.set(Math.sin(now / 1500) * 0.05 + e * 3, e * 14 + (tr ? 0 : Math.sin(now / 900) * 0.04), -e * 2);
        an.ship.visible = e < 0.999;
      }
      if (b.kind === 'pot') {
        show(an.stew, b.items.length > 0); flame(an, 'fire', !!cooking, now); flame(an, 'fireY', !!cooking, now, 2); show(an.ember, !cooking && !b.build);
        if (cooking) {
          an.stew.position.y = Math.sin(now / 200) * 0.01;
          if (now - (v.steamT || 0) > 350) { v.steamT = now; burst(cx + (Math.random() - 0.5) * 0.6, 1.2, cz + 0.1, STEAM, 1, {up: 0.9, spread: 0.15, life: 1.1, grav: -0.4}); }
        } else an.stew.position.y = 0;
      }
      if (b.kind === 'kennel') show(an.food, s.food > 0);
      // the well's water top lies on the cap course's top face: a bob took it below that face and it blinked out (Binaya,
      // 2026-11-28: "The well should always show water"). It sits still, a hair above the cap, so it always wins the depth test.
      if (b.kind === 'well') an.water.position.y = 0.02;
      if (b.kind === 'pond') an.water.position.y = Math.sin(now / 900) * 0.006;
      if (b.kind === 'fishpond' && an.water) an.water.position.y = Math.sin(now / 800 + b.id) * 0.006;
      // made items waiting in the out box: the first one floats over the building until a pet carries them to storage
      const outId = b.out && b.out.length && !b.build && ITEMS[b.out[0]] ? b.out[0] : null;
      if (outId && !v.outSp) { v.outSp = makeSprite(ITEMS[outId].art, undefined, true, UI); v.outSp.visible = false; root.add(v.outSp); }
      if (v.outSp) {
        show(v.outSp, !!outId);
        if (outId) { swapArt(v.outSp, ITEMS[outId].art); v.outSp.position.set(cx, h + 0.1 + Math.sin(now / 500 + b.id) * 0.04, cz); }
      }
      if (v.jar) {
        const full = !b.build && b.honey >= 1; show(an.honey, full);
        show(v.jar, full); v.jar.position.y = h + 0.1 + Math.sin(now / 500 + b.id) * 0.04;
        v.hiveOk = !b.build && !b.rb; v.top = h; v.b = b;
      }
      if (v.plantSp) show(v.plantSp, !b.build);
      pinBuilding(v, b, h, now);
      v.ok = !sb && !v.dim && v.popT === undefined && !anims.has(v.grp);   // finished and at rest: its windows and chimney light up (stepLights)
      if (b.kind === 'lamp') { const lit = !b.build && lightK > 0.02; an.lit.visible = lit; an.off.visible = !lit; v.glow.visible = v.bulb.visible = lit; v.glow.material.opacity = lit ? lightK * (0.92 + 0.08 * Math.sin(now / 230 + b.id)) : 0; v.bulb.material.opacity = lit ? lightK * 0.7 : 0; }
      if (v.glow && b.kind !== 'lamp') { const f = cooking && lightK > 0.02 ? lightK * (0.8 + 0.2 * Math.sin(now / 90)) : 0; v.glow.visible = v.bulb.visible = f > 0; v.glow.material.opacity = f; v.bulb.material.opacity = f * 0.7; }
    }
    for (const [id, v] of bldV) if (!seen.has(id)) {   // cancelled or removed: sinks into the ground in a puff of dust
      bldV.delete(id); burst(v.at[0], 0.1, v.at[1], ['#d8cfae', '#bfb48e', '#a87547'], 12, {up: 1.6, spread: 1.2, life: 0.55});
      for (const o of [v.glow, v.bulb]) if (o) o.userData.am = 'fade';
      for (const o of [...(v.icons || []), ...(v.bees || []), v.bar, v.barBg, v.jar, v.plantSp, v.outSp, v.glow, v.bulb]) if (o) show(o, false);
      vanish(v.grp, () => dropBldView(v));
    }
  }
  // ---------- warm lights: lit windows, lanterns on the cliffs, glows, chimney smoke ----------
  // lightK (0..1) follows the sun: it rises as the sun gets low, is full at night and fades at dawn. At 0 nothing here is drawn or updated, except the chimney smoke.
  // Every batch is ONE mesh with its own small shader (no per-light draw call): the emissive faces (layer 2, drawn over the night tint so it cannot
  // darken them; every tile with an emit map in models.js gives its lit texels, read from the emissive atlas on the model's own texel grid, depth-tested so
  // a flower box still covers the sill; fire and embers are the models' own meshes drawn again in this layer), halos (layer 2, additive: a bloom without a
  // bloom pass), light spill (layer 3: the light map, so the light falls on the ground), chimney smoke (layer 0), and the lantern scenery (layer 0).
  // The batches are rebuilt only when the set of finished lit buildings (or the owned land) changes.
  const LU = {uK: {value: 0}, uFog: {value: new THREE.Vector2(1e5, 2e5)}, uT: {value: 0}, uCol: {value: new THREE.Color(1, 1, 1)}, uSpeed: {value: 1}, uFew: {value: 1}};
  const FOGF = 'varying float vFog; uniform vec2 uFog;';
  const EA = emitAtlas();   // the emissive atlas (models.js): palette indices laid out like the model atlas, read through the same colour table
  const EMIT_MAT = new THREE.ShaderMaterial({   // aPv: the hook of a swinging lantern (flag 0 = still)
    uniforms: {uK: LU.uK, uFog: LU.uFog, uE: {value: EA.tex}, uLut: {value: EA.lut}, uES: {value: EA.size}, uWindT: WIND.time, uWindK: WIND.k, uLanK: LANTERN.k}, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aLoc, aTile, aPv; varying vec4 vLoc, vTile; ${FOGF} ${WIND_GLSL} ${SWING_GLSL}
      void main() { vec4 mv = modelViewMatrix * vec4(lanternSway(position, aPv, uWindT), 1.0); vLoc = aLoc; vTile = aTile; vFog = smoothstep(uFog.x, uFog.y, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uK; uniform sampler2D uE, uLut; uniform vec2 uES; varying vec4 vLoc, vTile; ${FOGF}
      void main() {   // whole texels of the emissive map, on the same grid as the model's own art (a local tile: its texel = the face texel, wrapped)
        vec2 sz = floor(vLoc.zw + 0.5), t = clamp(floor(vLoc.xy), vec2(0.0), sz - 1.0), tsz = floor(abs(vTile.zw) + 0.5), tm = mod(t, tsz);
        float idx = floor(texture2D(uE, (vec2(floor(vTile.x + 0.5) + tm.x, floor(vTile.y + 0.5) + tsz.y - 1.0 - tm.y) + 0.5) / uES).r * 255.0 + 0.5);
        float a = uK * (1.0 - vFog); if (idx < 0.5 || a < 0.003) discard;
        gl_FragColor = vec4(texture2D(uLut, vec2((idx + 0.5) / 256.0, 0.5625)).rgb, a);
      }`,
  });
  const HALO_VS = `attribute vec3 aC, aCol; attribute vec2 aQ; attribute vec4 aP; uniform float uT, uBias; varying vec2 vQ; varying vec3 vCol; varying float vA; ${FOGF}
    void main() {   // a camera-facing quad of radius aP.x round aC, pulled toward the camera so a wall next to it does not cut the glow; aP.y strength, aP.z flicker, aP.w phase
      vec4 mv = modelViewMatrix * vec4(aC, 1.0); float fg = smoothstep(uFog.x, uFog.y, -mv.z);
      mv.xy += aQ * aP.x; mv.z += aP.x * uBias; vQ = aQ; vCol = aCol;
      vA = aP.y * (1.0 - aP.z * (0.5 + 0.5 * sin(uT * (7.0 + aP.w) + aP.w * 6.3))) * (1.0 - fg); gl_Position = projectionMatrix * mv;
    }`;
  const HALO_FS = `uniform float uK; varying vec2 vQ; varying vec3 vCol; varying float vA;
    void main() { float a = max(0.0, 1.0 - length(vQ)), f = a * a * (3.0 - 2.0 * a), al = f * f * 0.95 * vA * uK; if (al < 0.002) discard; gl_FragColor = vec4(vCol, al); }`;   // the same smooth fall-off as glowTex
  const mkHalo = (bias, depth) => new THREE.ShaderMaterial({uniforms: {uK: LU.uK, uFog: LU.uFog, uT: LU.uT, uBias: {value: bias}}, vertexShader: HALO_VS, fragmentShader: HALO_FS, transparent: true, depthWrite: false, depthTest: depth, blending: THREE.AdditiveBlending});
  const SMOKE_MAT = new THREE.ShaderMaterial({
    uniforms: {uFog: LU.uFog, uT: LU.uT, uCol: LU.uCol, uSpeed: LU.uSpeed, uFew: LU.uFew, uWindT: WIND.time, uWindK: WIND.k}, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aC; attribute vec2 aQ; attribute vec4 aS; uniform float uT, uSpeed, uFew; varying vec2 vQ; varying float vA, vSeed; ${FOGF} ${WIND_GLSL}
      void main() {   // aS: phase, seed, speed, share (which puffs reduced motion drops). A puff rises, drifts with the wind, swells and thins out.
        float age = fract(uT * uSpeed * aS.z / 5.5 + aS.x), w = windAmp(aC.xz, uWindT);
        vec3 p = aC; p.y += age * 1.5; p.xz += WDIR * (w * 0.5 * age * age + 0.04 * age) + vec2(-WDIR.y, WDIR.x) * sin(age * 4.0 + aS.y * 6.0) * 0.06 * age;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vFog = smoothstep(uFog.x, uFog.y, -mv.z);
        mv.xy += aQ * (0.1 + 0.34 * sqrt(age)); vQ = aQ; vSeed = aS.y;
        vA = smoothstep(0.0, 0.1, age) * pow(1.0 - age, 1.4) * 1.15 * (1.0 - vFog) * step(aS.w, uFew);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uCol; varying vec2 vQ; varying float vA, vSeed;
      void main() {   // a soft puff with an uneven rim, a little lighter on its upper left
        float q = length(vQ), ang = atan(vQ.y, vQ.x), edge = 0.82 + 0.1 * sin(ang * 3.0 + vSeed * 6.0) + 0.06 * sin(ang * 5.0 - vSeed * 11.0);
        float f = 1.0 - smoothstep(0.15, 1.0, q / edge), al = f * vA; if (al < 0.002) discard;
        gl_FragColor = vec4(uCol * (0.9 + 0.12 * clamp(dot(vQ, vec2(-0.5, 0.8)), -1.0, 1.0)), al);
      }`,
  });
  const lightMat = {halo: mkHalo(0.9, true), spill: mkHalo(0, false)};
  const mkLightMesh = (mat, layer, order) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.layers.set(layer); m.frustumCulled = false; m.visible = false; m.renderOrder = order; root.add(m); return m; };
  const emitM = mkLightMesh(EMIT_MAT, 2, 1), haloM = mkLightMesh(lightMat.halo, 2, 2), spillM = mkLightMesh(lightMat.spill, 3, 0), smokeM = mkLightMesh(SMOKE_MAT, 0, 4);
  const lanM = {grp: null, emits: [], lamps: [], cnt: -1, last: '', n: 0};   // the lantern scenery
  const LQ = [[-1, -1], [1, -1], [1, 1], [-1, 1]], SMK = {day: [0.95, 0.95, 0.97], gold: [1, 0.8, 0.58], night: [0.8, 0.84, 0.92]};
  function setGeo(m, attrs, count) {   // attrs: [[name, floats per vertex, array]]; every quad is 4 vertices and 6 indices
    const g = new THREE.BufferGeometry(), idx = [];
    for (const [nm, sz, arr] of attrs) g.setAttribute(nm, new THREE.BufferAttribute(new Float32Array(arr), sz));
    for (let i = 0; i < count; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    g.setIndex(idx); m.geometry.dispose(); m.geometry = g; m.visible = count > 0;
  }
  function bbGeo(m, list) {   // list: [x, y, z, radius, strength, flicker, phase, r, g, b]
    const c = [], q = [], p = [], col = [];
    for (const s of list) for (let k = 0; k < 4; k++) { c.push(s[0], s[1], s[2]); q.push(LQ[k][0], LQ[k][1]); p.push(s[3], s[4], s[5], s[6]); col.push(s[7], s[8], s[9]); }
    setGeo(m, [['position', 3, c], ['aC', 3, c], ['aQ', 2, q], ['aP', 4, p], ['aCol', 3, col]], list.length);
  }
  let lightSig = 0, lightBuilt = false, smokeKey = '';
  function lightsSig() {   // what the batches depend on: each finished lit building (its place and turn) and the lantern set
    let h = lanM.n + ghLampSig * 3 + (place === 'gh' ? 1 : 0);
    for (const [id, v] of bldV) {
      const u = v.model.userData;
      if (!v.ok || !((u.emits && u.emits.length) || (u.smoke && u.smoke.length))) continue;
      h = (Math.imul(h, 31) + id * 7 + v.px * 13 + v.pz * 17 + v.pr * 5 + 1) | 0;
    }
    return h;
  }
  const eV = new THREE.Vector3(), eN = new THREE.Vector3();
  function rebuildLights() {   // the emissive faces, halos and spill for every finished lit building and every lantern
    const pos = [], loc = [], til = [], pvs = [], halo = [], spill = [], WC = [1, 0.76, 0.4];
    const addEmit = (e, M) => {   // one part's light faces: world positions, each pushed a hair out along its normal so they sit in front of the glass
      for (let i = 0; i < e.pos.length; i += 3) {
        eV.set(e.pos[i], e.pos[i + 1], e.pos[i + 2]); eN.set(e.nor[i], e.nor[i + 1], e.nor[i + 2]);
        if (M) { eV.applyMatrix4(M); eN.transformDirection(M); }
        pos.push(eV.x + eN.x * LIGHT_OFF, eV.y + eN.y * LIGHT_OFF, eV.z + eN.z * LIGHT_OFF);
        const k = i / 3 * 4; if (e.pv) pvs.push(e.pv[k], e.pv[k + 1], e.pv[k + 2], e.pv[k + 3]); else pvs.push(0, 0, 0, 0);
        loc.push(e.fpx[k], e.fpx[k + 1], e.fpx[k + 2], e.fpx[k + 3]); til.push(e.ftile[k], e.ftile[k + 1], e.ftile[k + 2], e.ftile[k + 3]);
      }
    };
    for (const v of bldV.values()) {
      const u = v.model.userData; if (!v.ok || !u.emits || !u.emits.length) continue;
      v.model.updateWorldMatrix(true, false); const M = v.model.matrixWorld;
      for (const e of u.emits) addEmit(e, M);
      for (const q of u.lights) {   // a halo on the light and a pool of light on the ground in front of it
        eV.set(q.c[0] * PX, q.c[1] * PX, q.c[2] * PX).applyMatrix4(M); eN.set(q.n[0], 0, q.n[1]).transformDirection(M);
        const sp = q.spill || [0.8, 0.3], col = q.col || WC;
        halo.push([eV.x + eN.x * 0.08, eV.y, eV.z + eN.z * 0.08, q.r || 0.5, q.s || 0.5, 0, 0, col[0], col[1], col[2]]);
        spill.push([eV.x + eN.x * 0.4, eV.y - 0.2, eV.z + eN.z * 0.4, sp[0], sp[1], 0, 0, col[0], col[1] * 0.8, col[2] * 0.5]);
      }
    }
    if (place === 'gh') for (const [x, y, z] of ghLamps) {   // the greenhouse lamps: a halo on each lantern and a warm pool of light on the floor and plants
      halo.push([x, y + 0.1, z, 1.1, 0.95, 0.06, x * 0.7, 1, 0.78, 0.42]); spill.push([x, 1.1, z, 5.4, 0.6, 0.06, x * 0.7, 1, 0.62, 0.26]);
    }
    for (const e of lanM.emits) addEmit(e, null);
    lanM.lamps.forEach(([x, y, z, ox, oz], i) => {   // each lantern: a halo on the bulb and light on the ground below
      halo.push([x * PX + ox * 0.14, y * PX, z * PX + oz * 0.14, 0.85, 0.95, 0.07, i * 1.7 + 1, 1, 0.74, 0.36]);
      if (oz >= 0) spill.push([x * PX + ox * 0.5, y * PX - 0.2, z * PX + oz * 0.5, 1.3, 0.55, 0.07, i * 1.7 + 1, 1, 0.58, 0.18]);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aLoc', new THREE.BufferAttribute(new Float32Array(loc), 4)); g.setAttribute('aTile', new THREE.BufferAttribute(new Float32Array(til), 4)); g.setAttribute('aPv', new THREE.BufferAttribute(new Float32Array(pvs), 4));
    emitM.geometry.dispose(); emitM.geometry = g; emitM.visible = pos.length > 0;
    bbGeo(haloM, halo); bbGeo(spillM, spill);
  }
  function rebuildSmoke(per) {   // per: puffs per chimney (0 = none)
    const c = [], q = [], sp = [], p = new THREE.Vector3(); let n = 0;
    if (per) for (const [id, v] of bldV) {
      const u = v.model.userData; if (!v.ok || !u.smoke || !u.smoke.length) continue;
      v.model.updateWorldMatrix(true, false);
      for (const [x, y, z] of u.smoke) {
        p.set(x * PX, y * PX, z * PX).applyMatrix4(v.model.matrixWorld);
        for (let i = 0; i < per; i++, n++) {
          const sd = ((id * 53 + i * 31 + x * 7) % 97) / 97, ph = (i + sd * 0.4) / per;
          for (let k = 0; k < 4; k++) { c.push(p.x, p.y, p.z); q.push(LQ[k][0], LQ[k][1]); sp.push(ph % 1, sd, 0.88 + 0.24 * sd, ((i * 5) % per) / per); }
        }
      }
    }
    setGeo(smokeM, [['position', 3, c], ['aC', 3, c], ['aQ', 2, q], ['aS', 4, sp]], n);
  }
  // the lantern scenery: on the outer face of the owned land's top layer, two on each open side (never at the middle, where the buy plus sits)
  // and one near each outer corner. It waits until a bought chunk has finished rising.
  function syncLanterns(s) {
    const ch = s.chunks, last = ch[ch.length - 1];
    if ((ch.length === lanM.cnt && last === lanM.last) || landAnims.length) return;
    lanM.cnt = ch.length; lanM.last = last;
    const set = new Set(ch), own = (cx, cz) => set.has(cx + ',' + cz), list = [];
    for (const ck of ch) {
      const [cx, cz] = ck.split(',').map(Number), x0 = cx * CS, z0 = cz * CS;
      for (const [dz, z] of [[1, z0 + CS], [-1, z0]]) if (!own(cx, cz + dz)) {
        for (const u of [3, 7]) list.push({x: x0 + u, z, dir: dz > 0 ? 's' : 'n'});
        if (!own(cx - 1, cz)) list.push({x: x0 + 0.6, z, dir: dz > 0 ? 's' : 'n'});
        if (!own(cx + 1, cz)) list.push({x: x0 + CS - 0.6, z, dir: dz > 0 ? 's' : 'n'});
      }
      if (!own(cx + 1, cz)) for (const u of [3, 7]) list.push({x: x0 + CS, z: z0 + u, dir: 'e'});
      if (!own(cx - 1, cz)) for (const u of [3, 7]) list.push({x: x0, z: z0 + u, dir: 'w'});
    }
    if (lanM.grp) { root.remove(lanM.grp); disposeModel(lanM.grp); lanM.grp = null; }
    lanM.emits = []; lanM.lamps = []; lanM.n++;
    if (list.length) { const r = buildLanterns(list); lanM.grp = r.grp; lanM.emits = r.emits; lanM.lamps = r.lamps; root.add(r.grp); }
  }
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  function stepLights(s, now) {   // every drawn frame: uniforms only, unless the set of lights changed
    syncLanterns(s);
    const per = GQ().smoke, calm = calmMQ.matches, sig = lightsSig(), on = lightK > 0.003;
    if (on) { if (!lightBuilt || sig !== lightSig) { lightSig = sig; lightBuilt = true; rebuildLights(); } }
    else if (lightBuilt) { lightBuilt = false; emitM.visible = haloM.visible = spillM.visible = false; }
    const key = sig + ':' + per + ':' + calm;
    if (key !== smokeKey) { smokeKey = key; rebuildSmoke(per ? (calm ? Math.max(2, per >> 1) : per) : 0); }
    LU.uK.value = lightK; LU.uT.value = now / 1000; LU.uSpeed.value = calm ? 0.4 : 1; LU.uFew.value = calm ? 0.55 : 1;
    LU.uFog.value.set(scene.fog.near, scene.fog.far);
    const g = sstep(0.1, 0.9, sGold); LU.uCol.value.setRGB(...SMK.day.map((d, i) => lerpN(lerpN(d, SMK.gold[i], g), SMK.night[i], nightK)));
  }
  // per-tile crop sprites
  const cropSp = new Map(), signSp = new Map(), dropSp = new Map(), gemSp = new Map(), needSp = new Map();
  // last seen state of each soil cell, so planting, watering and harvesting can puff a few particles
  const tileWas = new Map(), popT = new Map();
  const DIRT = ['#a3794a', '#c49a62', '#86603a'], LEAF = ['#62a83a', '#9cc55a', '#3f7a2a'], SPLASH = ['#78c4ff', '#b8e2ff', '#4f9be0'];
  const artCol = new Map();
  function artColor(art) {   // the most colorful pixel of a sprite: the crop's own color for its harvest burst
    const k = art.join(); if (artCol.has(k)) return artCol.get(k);
    const cv = cellCanvas(art[0], art[1], art[2], art[3], false, 1, false), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let best = '#e0463a', bs = -1;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) {
      const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]), sat = (mx - mn) * (d[i] > d[i + 1] ? 1.3 : 1);
      if (sat > bs) { bs = sat; best = `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`; }
    }
    artCol.set(k, best); return best;
  }
  // ---- crop grade + mutation effects: ONE shared program (per-material uniforms), only for crops that have a grade or a mutation ----
  // The art texels (colours, outline, edge pixels) stay on the sprite's own grid (the card is the art plus 2 art px of pad each side).
  // The effects are made of LIGHT, not paint, and they all start at the plant itself:
  //  - a lit rim on the inside of the silhouette (smooth across the edge texel, from a per-art field texture), a slow highlight orbits it
  //  - a few soft sparkles / motes / hearts / drops that swell and fade (smooth in time, smooth in space)
  //  - a little emission at night (the plant's own light is not dimmed as much as the rest of the scene)
  //  - a pool of light on the soil under the plant: one merged mesh for all crops (cropPool): a flat disc on the soil by day (subtle) and a
  //    light-map entry at night, exactly like the lamps (it also lights the plant and its neighbours)
  // The field texture (cropField, once per art): R = blurred silhouette, G = blurred highlights (light spots bleed outward), B = wide blur.
  // The card of a crop with an effect is drawn FX_M art px bigger on every side (vertex shader below; the art stays where it is), and the
  // field texture covers the same margin, so a glow, a ghost or a streak fades out in the air and is never cut by a straight edge.
  const FX_M = 3;
  const cropFxT = {value: 0}, cropFxNight = {value: 0};
  const CROP_FX_FRAG = `
uniform float cfT, cfNight, cfQ, cfSeed, cfMut; uniform vec3 cfCol, cfTint; uniform vec2 cfSz; uniform sampler2D cfF;
const float CF_PI = 3.14159265, CF_M = ${FX_M}.0;
// the field of the art (card UV in; the field texture has CF_M extra art px of margin on every side, so a glow is never cut by the card)
vec3 cfFt(vec2 u) { return texture2D(cfF, (u * cfSz + CF_M) / (cfSz + 2.0 * CF_M)).rgb; }
float cfH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
bool cfM(float b) { return mod(floor(cfMut / b), 2.0) >= 1.0; }
float cfA(vec2 p) { return texture2D(map, (floor(p * cfSz) + 0.5) / cfSz).a > 0.5 ? 1.0 : 0.0; }   // snapped to the art pixel
// smooth colour of the art at any point (bilinear over the art texels only, weighted by their alpha)
vec3 cfCs(vec2 u) { vec2 p = u * cfSz - 0.5, i = floor(p), f = fract(p); vec4 s = vec4(0.0);
  vec2 o[4]; o[0] = vec2(0.5); o[1] = vec2(1.5, 0.5); o[2] = vec2(0.5, 1.5); o[3] = vec2(1.5);
  for (int k = 0; k < 4; k++) { vec2 q = (i + o[k]) / cfSz; float w = (k == 0 || k == 2 ? 1.0 - f.x : f.x) * (k < 2 ? 1.0 - f.y : f.y) * cfA(q);
    s += vec4(texture2D(map, (floor(q * cfSz) + 0.5) / cfSz).rgb * w, w); }
  return s.rgb / max(s.a, 1e-3); }
void cfOver(inout vec4 acc, vec3 rgb, float a) { a = clamp(a, 0.0, 1.0); acc.rgb = rgb * a + acc.rgb * (1.0 - a); acc.a = a + acc.a * (1.0 - a); }
// a soft four-point star (a round core and two thin arms), d in art px from its centre
float cfStar(vec2 d, float r) { d = abs(d); float core = smoothstep(r, 0.0, length(d));
  float arms = max(smoothstep(r * 2.8, 0.0, d.x) * smoothstep(r * 0.32, 0.0, d.y), smoothstep(r * 2.8, 0.0, d.y) * smoothstep(r * 0.32, 0.0, d.x));
  return min(core + arms * 0.85, 1.0); }
// a twinkle: a star that swells and fades at a new random spot near the plant each cycle (k: which one, per: seconds a cycle)
float cfTw(vec2 sc, float k, float per, float r) {
  float cyc = cfT / per + cfSeed * 0.37 + k * 0.41, st = floor(cyc), env = sin(fract(cyc) * CF_PI);
  vec2 p = vec2(cfH(vec2(k + 1.3, st + cfSeed)), cfH(vec2(st * 1.7 + 2.1, k * 5.3 + cfSeed))) * (cfSz - 3.0) + 1.5;
  float near = step(0.38, cfFt(p / cfSz).b);
  return near * env * env * cfStar(sc - p, r); }
// a small soft heart, d in art px from its middle, s its width
float cfHeart(vec2 d, float s) { vec2 p = vec2(abs(d.x), d.y) / s; p.y += 0.5; float sdf;
  if (p.y + p.x > 1.0) sdf = length(p - vec2(0.25, 0.75)) - 0.35355339;
  else sdf = sqrt(min(dot(p - vec2(0.0, 1.0), p - vec2(0.0, 1.0)), dot(p - 0.5 * max(p.x + p.y, 0.0), p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
  return smoothstep(0.08, -0.08, sdf); }
vec4 cropFx() {
  vec2 sc = vUv * cfSz, g = floor(sc);
  vec4 c = texture2D(map, (g + 0.5) / cfSz);
  vec3 f = cfFt(vUv);   // x: silhouette (sharp), y: light spots (soft), z: silhouette (wide)
  float t = cfT, sd = cfSeed, q = cfQ, n = cfNight, W = cfSz.x, H = cfSz.y;
  bool gi = cfM(1.0), go = cfM(2.0), qu = cfM(4.0), ha = cfM(8.0), he = cfM(16.0), gl = cfM(32.0), sw = cfM(64.0), tw = cfM(128.0);
  vec3 gc = mix(cfCol, vec3(1.0), 0.18), GLC = vec3(0.5, 1.0, 0.7), GOLD = vec3(1.0, 0.82, 0.38);
  float gp = 0.5 + 0.5 * sin(t * 1.9 + sd), em = 0.35 + 0.25 * gp + 0.2 * n;
  // ---- light dots, stars, hearts and streaks on top (shared by the art and the air) ----
  vec4 ov = vec4(0.0);
  if (q > 1.5) { cfOver(ov, mix(vec3(1.0), gc, 0.3), cfTw(sc, 0.0, q > 2.5 ? 2.6 : 4.2, 0.8) * 0.95);
    if (q > 2.5) cfOver(ov, vec3(1.0, 0.97, 0.84), cfTw(sc, 1.0, 3.4, 0.65) * 0.9); }
  if (go) cfOver(ov, vec3(1.0, 0.92, 0.6), cfTw(sc, 2.0, 3.0, 0.7) * 0.9);
  if (sw) { cfOver(ov, vec3(1.0, 0.62, 0.84), cfTw(sc, 3.0, 2.2, 0.85) * 0.95); cfOver(ov, vec3(1.0, 0.86, 0.95), cfTw(sc, 4.0, 2.7, 0.7) * 0.9); }
  if (gl) for (int k = 0; k < 4; k++) { float fk = float(k), per = 4.8 + fk * 0.9, cyc = t / per + sd * 0.31 + fk * 0.27, st = floor(cyc), fr = fract(cyc);
    vec2 p = vec2(W * 0.5 + (cfH(vec2(fk + 7.0, st + sd)) - 0.5) * (W - 6.0) + sin(t * 0.9 + fk * 2.0 + sd) * 0.5, H * 0.3 + fr * H * 0.5);
    float on = step(0.38, cfFt(p / cfSz).b), a = on * sin(fr * CF_PI);
    cfOver(ov, GLC * 0.7 + 0.3, a * (smoothstep(0.42, 0.0, length(sc - p)) + 0.25 * smoothstep(1.2, 0.0, length(sc - p)))); }
  if (he) { float cyc = t / 3.0 + sd * 0.2, st = floor(cyc), fr = fract(cyc);
    vec2 p = vec2(W * 0.5 + (cfH(vec2(st, sd)) - 0.5) * 3.0 + sin(fr * 5.0) * 0.7, H * 0.4 + fr * H * 0.45);
    cfOver(ov, vec3(1.0, 0.5, 0.6), cfHeart(sc - p, 2.1) * sin(fr * CF_PI) * 0.92); }
  if (qu) for (int k = 0; k < 5; k++) { float fk = float(k), v = 9.0 + fk * 2.7, span = H + 5.0, cyc = (t * v + fk * 5.3 + sd * 3.0) / span, st = floor(cyc);
    float yh = fract(cyc) * span - 1.5, x = cfH(vec2(fk + 3.0, st + sd)) * (W - 3.0) + 1.5, dy = yh - sc.y;
    float a = smoothstep(0.6, 0.2, abs(sc.x - x)) * smoothstep(5.0, 0.0, dy) * smoothstep(-0.5, 0.0, dy) * step(0.3, cfFt(vec2(x, clamp(yh, 1.0, H - 1.0)) / cfSz).b) * smoothstep(0.08, 0.4, f.z);
    cfOver(ov, vec3(0.9, 1.0, 0.55), a * (0.3 + 0.65 * (1.0 - c.a))); }   // over the art the streak is only a hint, so the texels keep their colour
  bool art = c.a > 0.5;
  vec3 col = c.rgb; float lum = dot(col, vec3(0.299, 0.587, 0.114)), emis = 0.0;
  // the way the nearest edge faces, from the wide field (it works on the art and in the air around it)
  vec2 d = vec2(1.0) / cfSz;
  vec2 gr = vec2(cfFt(vUv + vec2(d.x, 0.0)).z - cfFt(vUv - vec2(d.x, 0.0)).z, cfFt(vUv + vec2(0.0, d.y)).z - cfFt(vUv - vec2(0.0, d.y)).z);
  float ang = atan(-gr.y, -gr.x + 1e-4);
  // ---- the lit edge: the colour and strength of the light that hugs the silhouette (drawn in the air around the art; the art's own edge texels only get a faint tint) ----
  vec3 rimC = vec3(0.0); float rimA = 0.0;
  if (q > 0.5) {   // grade: a slow highlight orbits the silhouette (two for Special); Rare and Special also get a soft sheen sweeping over the body
    float lobes = q > 2.5 ? 2.0 : 1.0, b = 0.5 + 0.5 * cos((ang - t * (0.5 + 0.1 * q) - sd) * lobes); b = b * b * b;
    float a = (q < 1.5 ? 0.6 : q < 2.5 ? 0.72 : 0.85) * (0.3 + 0.7 * b); rimC += gc * a; rimA += a;
    if (art && q > 1.5) { float per = q > 2.5 ? 3.6 : 4.8, pos = fract(t / per + sd * 0.13) * (W + H * 0.7 + 8.0) - 4.0, dg = sc.x + sc.y * 0.7;
      col += gc * smoothstep(2.1, 0.0, abs(dg - pos)) * (q > 2.5 ? 0.12 : 0.08); } }
  if (gi && art) { float yy = sc.y / H; col *= 0.82 + 0.4 * yy + 0.12 * smoothstep(0.6, 1.0, yy) * (0.8 + 0.2 * sin(t * 0.8 + sd)); emis += 0.05; }   // heavy and healthy: shaded underneath, lit from the top, a slow swell of light
  if (go) { rimC += GOLD * 0.6; rimA += 0.6;
    if (art) { float gl2 = clamp((lum - 0.08) / 0.78, 0.0, 1.0);   // the art's own light and dark pushed toward a gold ramp (dark amber, gold, pale gold); the texels keep their own contrast
      vec3 ramp = gl2 < 0.5 ? mix(vec3(0.32, 0.15, 0.02), vec3(1.0, 0.76, 0.18), gl2 * 2.0) : mix(vec3(1.0, 0.76, 0.18), vec3(1.0, 0.95, 0.62), gl2 * 2.0 - 1.0);
      col = mix(col, ramp, 0.5);   // half way: clearly golden at a glance, the art still reads
      float pos = fract(t / 3.8 + sd * 0.11) * (W + H * 0.7 + 8.0) - 4.0, dg = sc.x + sc.y * 0.7;
      col += vec3(1.0, 0.86, 0.5) * (smoothstep(1.5, 0.0, abs(dg - pos)) * 0.14 + smoothstep(0.7, 0.0, abs(dg - pos + 2.8)) * 0.1); emis += 0.2; } }
  if (ha) { rimC += vec3(0.6, 0.85, 1.0) * 0.5; rimA += 0.5;
    if (art) { col = mix(col, vec3(lum) * vec3(0.8, 1.0, 1.25), 0.1); emis += 0.1;
      for (int k = 0; k < 3; k++) { float fk = float(k);
        vec2 p = vec2(cfH(vec2(fk + 0.3, sd)), cfH(vec2(sd, fk + 2.7))) * (cfSz - 5.0) + 2.5;
        float on = cfA(p / cfSz), tw2 = 0.5 + 0.5 * sin(t * 1.25 + fk * 2.2 + sd), dd = length(sc - p);
        col = mix(col, vec3(0.72, 0.92, 1.0), smoothstep(0.46, 0.3, dd) * 0.6 * on);
        col += vec3(1.0) * smoothstep(0.17, 0.0, length(sc - p - vec2(-0.14, 0.15))) * (0.3 + 0.5 * tw2) * on; } } }
  if (he) { float b = fract(t / 1.5 + sd * 0.1); float p = smoothstep(0.0, 0.05, b) * smoothstep(0.2, 0.09, b) + 0.6 * smoothstep(0.22, 0.28, b) * smoothstep(0.42, 0.32, b);
    rimC += vec3(1.0, 0.42, 0.5) * (0.2 + 0.55 * p); rimA += 0.2 + 0.55 * p;
    if (art) { col = mix(col, vec3(1.0, 0.42, 0.45), 0.05 * p); emis += 0.25 * p; } }
  if (sw) { rimC += vec3(1.0, 0.72, 0.9) * 0.45; rimA += 0.45; }
  if (qu && art) { float bd = fract(t / 1.5 + sd * 0.1) * (H + 4.0) - 2.0; col += vec3(0.85, 1.0, 0.6) * smoothstep(1.4, 0.0, abs(sc.y - bd)) * 0.2; }
  if (gl) { float ew = art ? 1.0 - 0.8 * smoothstep(0.4, 0.8, lum) : 1.0;   // the cap and darker parts emit; the pale stalk keeps its value
    rimC += GLC * (0.45 * em * ew); rimA += 0.45 * em * ew;
    if (art) { col = col * (1.0 + 0.14 * em * ew) + GLC * (0.02 + 0.3 * f.y) * em * 0.4 * ew; emis += 0.2 * em * ew; } }
  if (art) {
    float ri = clamp((0.93 - f.x) / 0.42, 0.0, 1.0); ri = ri * ri * (3.0 - 2.0 * ri);   // 0 inside the art, 1 on its very edge
    if (rimA > 0.001) { float a = min(rimA, 0.88) * ri; col = col * (1.0 + 0.25 * a) + rimC / rimA * 0.08 * a; emis += a * 0.3; }   // a faint tint only: the edge texels keep their own colour
    col *= 1.0 + n * min(emis, 0.6) * 0.6;
    col = col * (1.0 - ov.a) + ov.rgb;
    return vec4(min(col, 1.0), 1.0);
  }
  // ---- the air around the plant: soft light and echoes, alpha from the smooth field (never whole-texel squares) ----
  vec4 acc = vec4(0.0);
  if (gl) cfOver(acc, GLC, (f.y * 0.5 + smoothstep(0.08, 0.5, f.z) * 0.1) * em * (0.1 + 0.9 * n));
  if (q > 1.5) cfOver(acc, gc, smoothstep(0.1, 0.7, f.z) * (q > 2.5 ? 0.16 : 0.1) * (1.0 + n));   // Rare and Special: a faint aura
  if (tw) { float off = 1.8 + 0.25 * sin(t * 0.9 + sd); vec2 gu = vUv - vec2(off, 0.0) / cfSz; vec3 gf = cfFt(gu);
    float ga = smoothstep(0.4, 0.55, gf.x) * (1.0 - smoothstep(0.3, 0.6, f.x)) * (0.5 + 0.1 * sin(t * 1.7 + sd));
    cfOver(acc, mix(cfCs(gu), vec3(0.8, 0.84, 1.0), 0.3), ga); }
  if (rimA > 0.001) cfOver(acc, rimC / rimA * (1.0 + 0.3 * n), min(rimA, 0.9) * clamp(f.x * 3.0, 0.0, 1.0));   // a thin soft outline in the light's colour, hugging the silhouette
  if (gi) cfOver(acc, cfTint * 0.35, smoothstep(0.04, 0.4, f.x) * 0.9);   // Giant: a thin outline that hugs the real silhouette in the plant's own darkest shade, smooth like the rest
  acc.rgb = ov.rgb + acc.rgb * (1.0 - ov.a); acc.a = ov.a + acc.a * (1.0 - ov.a);
  if (acc.a < 0.004) return vec4(0.0);
  return vec4(acc.rgb / acc.a, acc.a);
}`;
  const fxMats = new Set();
  function cropFxMat(plain, seed) {
    const m = new THREE.SpriteMaterial({transparent: true, alphaTest: 0.02, map: plain.map}); m.userData.sway = true;
    const u = {cfT: cropFxT, cfNight: cropFxNight, cfQ: {value: 0}, cfSeed: {value: seed}, cfMut: {value: 0}, cfCol: {value: new THREE.Color()}, cfTint: {value: new THREE.Color()}, cfSz: {value: new THREE.Vector2(12, 12)}, cfK: {value: new THREE.Vector2(1, 1)}, cfF: {value: null}};
    m.userData.fx = u;
    m.onBeforeCompile = function (sh) {
      THREE.SpriteMaterial.prototype.onBeforeCompile.call(this, sh);
      Object.assign(sh.uniforms, u);
      // the quad grows by cfK around its middle (the feet anchor and the wind lean stay as they were); vUv follows, so it runs outside 0..1 in the margin
      sh.vertexShader = 'uniform vec2 cfK;\n' + sh.vertexShader.replace('vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;', 'vec2 alignedPosition = ( position.xy * cfK - ( center - vec2( 0.5 ) ) ) * scale;')
        .replace('mvPosition.xy += rotatedPosition;', 'mvPosition.xy += rotatedPosition; vUv = (vUv - 0.5) * cfK + 0.5;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', CROP_FX_FRAG + '\nvoid main() {').replace('#include <map_fragment>', 'diffuseColor *= cropFx();');
    };
    m.customProgramCacheKey = () => 'cropfxsway2';
    return m;
  }
  // The field texture of one art (made once, on first use): 4 texels per art px, the same card as the sprite. R: the silhouette blurred (sigma 0.4 art px;
  // 1 deep inside, about 0.7 on an edge texel, 0 away), G: the light spots (the bright texels) blurred, B: the silhouette blurred wide (sigma 1.7).
  // `tint` is the plant's own main colour (the most saturated texels). Alpha is always 255 (a canvas keeps colour only for opaque pixels).
  const fieldOf = new WeakMap();
  function blur(src, w, h, sigma) {
    const r = Math.ceil(sigma * 3), k = new Float32Array(2 * r + 1); let ks = 0;
    for (let i = -r; i <= r; i++) ks += k[i + r] = Math.exp(-i * i / (2 * sigma * sigma));
    for (let i = 0; i < k.length; i++) k[i] /= ks;
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) { const xx = x + i; if (xx >= 0 && xx < w) s += src[y * w + xx] * k[i + r]; } tmp[y * w + x] = s; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) { const yy = y + i; if (yy >= 0 && yy < h) s += tmp[yy * w + x] * k[i + r]; } out[y * w + x] = s; }
    return out;
  }
  function cropField(tx) {
    let r = fieldOf.get(tx); if (r) return r;
    const src = tx.image, W = src.width, H = src.height, S = 4, GW = (W + 2 * FX_M) * S, GH = (H + 2 * FX_M) * S, a = src.getContext('2d').getImageData(0, 0, W, H).data;   // the field has FX_M art px of margin on every side
    const m = new Float32Array(GW * GH), h = new Float32Array(GW * GH); let tr = 0, tg = 0, tb = 0, tw = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4; if (a[o + 3] < 128) continue;
      const R = a[o] / 255, G = a[o + 1] / 255, B = a[o + 2] / 255, lum = 0.299 * R + 0.587 * G + 0.114 * B, sat = Math.max(R, G, B) - Math.min(R, G, B), hl = Math.max(0, Math.min(1, (lum - 0.5) / 0.35)), wt = sat * sat + 0.01;
      tr += R * wt; tg += G * wt; tb += B * wt; tw += wt;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const p = ((y + FX_M) * S + j) * GW + (x + FX_M) * S + i; m[p] = 1; h[p] = hl; }
    }
    const R1 = blur(m, GW, GH, 0.4 * S), G1 = blur(h, GW, GH, 1.0 * S), B1 = blur(m, GW, GH, 1.7 * S);
    const cv = document.createElement('canvas'); cv.width = GW; cv.height = GH;
    const cx = cv.getContext('2d'), im = cx.createImageData(GW, GH), d = im.data;
    for (let p = 0; p < GW * GH; p++) { d[p * 4] = Math.round(255 * Math.min(1, R1[p])); d[p * 4 + 1] = Math.round(255 * Math.min(1, G1[p] * 2.4)); d[p * 4 + 2] = Math.round(255 * Math.min(1, B1[p])); d[p * 4 + 3] = 255; }
    cx.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.magFilter = t.minFilter = 1006; t.generateMipmaps = false;   // 1006 = LinearFilter
    r = {t, w: W, h: H, tint: tw ? new THREE.Color(tr / tw, tg / tw, tb / tw) : new THREE.Color(0.6, 0.6, 0.6)}; fieldOf.set(tx, r); return r;
  }
  // ---- the light pools: ONE merged mesh of quads (4 vertices per lit crop), drawn twice from the same buffers ----
  // by day: a flat soft disc on the soil (layer 0, subtle); at night: a screen-facing light in the light map (layer 3, like a lamp), which also
  // lights the plant standing in it. Colours are premultiplied by their strength; the pulse is in the vertex shader (no per-frame JS work).
  const POOL_MAX = 700, poolPos = new Float32Array(POOL_MAX * 12), poolK = new Float32Array(POOL_MAX * 8), poolCol = new Float32Array(POOL_MAX * 12), poolP = new Float32Array(POOL_MAX * 12);
  const poolGeo = new THREE.BufferGeometry(), poolIdx = new Uint16Array(POOL_MAX * 6);
  for (let i = 0; i < POOL_MAX; i++) poolIdx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  const poolAttrs = [['position', poolPos, 3], ['aK', poolK, 2], ['aCol', poolCol, 3], ['aP', poolP, 3]].map(([n, arr, k]) => { const at = new THREE.BufferAttribute(arr, k); poolGeo.setAttribute(n, at); return at; });
  poolGeo.setIndex(new THREE.BufferAttribute(poolIdx, 1)); poolGeo.setDrawRange(0, 0);
  const POOL_HEAD = 'attribute vec2 aK; attribute vec3 aCol; attribute vec3 aP; uniform float uT, uAmt; varying vec2 vK; varying vec3 vC;\n';
  const POOL_VS = 'vK = aK; vC = aCol * uAmt * (0.84 + 0.16 * sin(uT * aP.z + aP.y));\n';
  const POOL_FS = sq => 'varying vec2 vK; varying vec3 vC; void main() { float d = length(vK); if (d >= 1.0) discard; float f = 1.0 - d; f = f * f * (3.0 - 2.0 * f); gl_FragColor = vec4(vC * ' + (sq ? 'f * f' : 'f') + ', 1.0); }';
  const poolDay = new THREE.Mesh(poolGeo, new THREE.ShaderMaterial({uniforms: {uT: cropFxT, uAmt: {value: 0}}, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: POOL_HEAD + 'void main() { ' + POOL_VS + 'gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0.0, 0.02, 0.0) + vec3(aK.x, 0.0, aK.y) * aP.x, 1.0); }', fragmentShader: POOL_FS(false)}));
  const poolLight = new THREE.Mesh(poolGeo, new THREE.ShaderMaterial({uniforms: {uT: cropFxT, uAmt: {value: 0}}, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: POOL_HEAD + 'void main() { ' + POOL_VS + 'vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, 0.45, 0.0), 1.0); mv.xy += aK * aP.x * 1.5; gl_Position = projectionMatrix * mv; }', fragmentShader: POOL_FS(true)}));
  poolDay.frustumCulled = poolLight.frustumCulled = false; poolDay.renderOrder = -0.5; poolLight.layers.set(3); root.add(poolDay, poolLight);
  let poolN = 0, poolSig = 0, poolSigWas = -1;
  const POOL_CORNER = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  function poolAdd(x, z, r, g, b, rad, ph, sp) {   // a light of colour (r, g, b) (already scaled by its strength) and radius rad cells, centred on the plot
    if (poolN >= POOL_MAX) return; const n = poolN++;
    for (let v = 0; v < 4; v++) {
      const o = n * 4 + v; poolPos[o * 3] = x; poolPos[o * 3 + 1] = 0; poolPos[o * 3 + 2] = z; poolK[o * 2] = POOL_CORNER[v][0]; poolK[o * 2 + 1] = POOL_CORNER[v][1];
      poolCol[o * 3] = r; poolCol[o * 3 + 1] = g; poolCol[o * 3 + 2] = b; poolP[o * 3] = rad; poolP[o * 3 + 1] = ph; poolP[o * 3 + 2] = sp;
    }
    poolSig = (poolSig * 31 + Math.round(x * 7 + z * 13 + (r + g + b) * 100 + rad * 10)) | 0;
  }
  function poolFlush() {
    if (poolSig !== poolSigWas || poolN !== poolDay.userData.n) {
      poolSigWas = poolSig; poolDay.userData.n = poolN; for (const at of poolAttrs) at.needsUpdate = true;
      poolGeo.setDrawRange(0, poolN * 6);
    }
    const flat = GQ().light === 'flat', nk = cropFxNight.value;
    const dayAmt = poolN ? (flat ? 0.5 + 0.5 * nk : (1 - nk) * (1 - nk)) * 0.9 : 0, lightAmt = poolN && !flat ? nk : 0;
    poolDay.material.uniforms.uAmt.value = dayAmt; poolDay.visible = dayAmt > 0.003;
    poolLight.material.uniforms.uAmt.value = lightAmt; poolLight.visible = lightAmt > 0.003;
  }
  // light by grade and mutation: [r, g, b] x strength, radius in cells. Rare and Special pool a little; Glowing, Golden, Hearty and Sweet more.
  const POOL_Q = [null, [0.5, 0.9, 0.4, 0.22], [0.35, 0.62, 1.0, 0.42], [1.0, 0.8, 0.34, 0.62]];
  const POOL_M = {golden: [1.0, 0.78, 0.3, 0.32], glowing: [0.7, 1.0, 0.82, 0.34], hearty: [1.0, 0.42, 0.5, 0.24], sweet: [1.0, 0.6, 0.85, 0.24], hardy: [0.5, 0.8, 1.0, 0.16]};
  const FXQ = GRADES.map(g => new THREE.Color(g.col));
  function cropFxApply(sp, c, i, cx, cz) {
    const u = sp.userData, ms = c.m || [], q = Math.min(3, c.q | 0), want = q > 0 || ms.length > 0;
    if (want) {
      if (!u.fxMat) u.fxMat = cropFxMat(sp.material, (i * 0.6180339) % 1 * 9);
      if (sp.material !== u.fxMat) { if (!u.plainMat) u.plainMat = sp.material; u.fxMat.map = u.plainMat.map; u.fxMat.opacity = u.plainMat.opacity; sp.material = u.fxMat; }
      const f = u.fxMat.userData.fx, tx = u.fxMat.map; let mask = 0;
      if (tx && u.fxTex !== tx) { u.fxTex = tx; const fd = cropField(tx); f.cfF.value = fd.t; f.cfTint.value.copy(fd.tint); f.cfSz.value.set(fd.w, fd.h); f.cfK.value.set((fd.w + 2 * FX_M) / fd.w, (fd.h + 2 * FX_M) / fd.h); }
      for (const id of ms) { const k = MUTATION_ORDER.indexOf(id); if (k >= 0) mask += 1 << k; }
      f.cfQ.value = q; f.cfMut.value = mask; f.cfCol.value.copy(FXQ[q]);
      let r = 0, g = 0, b = 0, big = 0, sp2 = 1.4; const pq = POOL_Q[q];
      if (pq) { r += pq[0] * pq[3]; g += pq[1] * pq[3]; b += pq[2] * pq[3]; big = pq[3]; }
      for (const id of ms) { const pm = POOL_M[id]; if (pm) { r += pm[0] * pm[3]; g += pm[1] * pm[3]; b += pm[2] * pm[3]; big = Math.max(big, pm[3]); if (id === 'glowing') sp2 = 2.0; } }
      const mx = Math.max(r, g, b, 1e-3), kc = Math.min(1, 0.7 / mx);   // stacked lights never pass 0.8, so a graded and mutated plant is not blown out
      if (big > 0) poolAdd(cx, cz, r * kc, g * kc, b * kc, 0.9 + 0.7 * big, (i * 0.6180339) % 1 * 9, sp2);
    } else if (u.plainMat && sp.material !== u.plainMat) {
      u.plainMat.map = sp.material.map; u.plainMat.opacity = sp.material.opacity; sp.material = u.plainMat; u.fxTex = null;
    }
  }
  // one crop per plot at the plot's middle, its feet a little toward the camera so the standing sprite looks centred
  let plotSrc = null, plotPer = new Map(); const wantP = [];
  function wantPlots(s) {   // the plots of the chunks that are in view (the per-chunk lists are made again only when the plot list changes)
    const all = plots(s);
    if (all !== plotSrc) { plotSrc = all; plotPer = new Map(); for (const t of all) { const k = Math.floor(t.x / CS) + ',' + Math.floor(t.z / CS); (plotPer.get(k) || plotPer.set(k, []).get(k)).push(t); } }
    wantP.length = 0; for (const k of want) { const l = plotPer.get(k); if (l) for (const t of l) wantP.push(t); }
    return wantP;
  }
  // Orchard plants get the same soft round ground shadow as wild trees (Binaya, 2026-11-29: "our orchard trees are missing
  // that base fake shadow"): one merged mesh for all of them in sight, rebuilt only when a plant, its stage or the view's chunks change.
  const ORCH_SH = [0.6, 1.0, 1.45, 1.45];   // shadow width (world units) by stage: sapling, young, mature, fruiting
  const orchShL = []; let orchShMesh = null, orchShSig = -1;
  function orchShadows(bx, bz) {   // bx, bz: the camera's forward on the ground; the plants stand 0.3 toward the camera, so the shadow follows by moving the mesh (no rebuild)
    if (orchShMesh) orchShMesh.position.set(-bx * 0.3, 0, -bz * 0.3);
    let sig = orchShL.length;
    for (let j = 0; j < orchShL.length; j++) sig = (sig * 31 + Math.round(orchShL[j] * 64)) % 2147483647;
    if (sig === orchShSig) return; orchShSig = sig;
    if (orchShMesh) { root.remove(orchShMesh); orchShMesh.geometry.dispose(); orchShMesh = null; }
    if (!orchShL.length) return;
    const pos = [], uv = [], idx = [];
    for (let j = 0; j < orchShL.length; j += 3) {
      const cx = orchShL[j], cz = orchShL[j + 1], r = orchShL[j + 2] / 2, n = pos.length / 3;
      pos.push(cx - r, 0.012, cz - r, cx + r, 0.012, cz - r, cx + r, 0.012, cz + r, cx - r, 0.012, cz + r); uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    orchShMesh = new THREE.Mesh(g, featShMat || (featShMat = new THREE.MeshBasicMaterial({map: featShadowTex(), transparent: true, depthWrite: false}))); orchShMesh.renderOrder = 1; orchShMesh.position.set(-bx * 0.3, 0, -bz * 0.3); root.add(orchShMesh);
  }
  function syncTiles(s, now) {
    orchShL.length = 0;
    const seen = new Set(), yr = view.yaw * Math.PI / 180, bx = -Math.sin(yr), bz = -Math.cos(yr);   // bx, bz: the camera's real forward on the ground (continuous, no quarter-turn steps)
    camUp.setFromMatrixColumn(camera.matrixWorld, 1);
    cropFxT.value = calmMQ.matches ? 2.5 : now / 1000; cropFxNight.value = nightK; poolN = 0; poolSig = 0;   // the view clock (virtual in tests), never the wall clock; reduced motion: the effects stand still
    for (const t of wantPlots(s)) {
      const i = t.x * 1000 + t.z, c = t.crop; seen.add(i);
      const was = tileWas.get(i), wet = !!(c && c.wet > 0), cx = t.x + 1 - bx * 0.3, cz = t.z + 1 - bz * 0.3;
      if (was) {
        if (!was.id && c) { burst(cx, 0.05, cz, DIRT, 10, {up: 1.5, spread: 1.3}); popT.set(i, now); }
        else if (was.id && !c) {
          if (was.ripe) burst(cx, 0.35, cz, [...LEAF, artColor(produceArt(cropById[was.id])), '#fff3b0'], 16, {up: 2.4, spread: 1.4});
          else burst(cx, 0.05, cz, DIRT, 8, {up: 1.2, spread: 1.2});
        } else if (c && !was.wet && wet) burst(cx, 0.15, cz, SPLASH, 12, {up: 1.5, spread: 1.5, life: 0.45});   // the whole bed gets wet
      }
      tileWas.set(i, {id: c ? c.id : null, ripe: !!(c && c.g >= 1), wet});
      let sp = cropSp.get(i), sg = signSp.get(i);
      if (c) {
        const crop = cropById[c.id], orch = !!crop.orchard, ripe = c.g >= 1 && (!orch || c.f >= 1);   // an orchard plant is ripe when its fruit is
        const ost = ripe ? 3 : c.g >= 1 ? 2 : c.g < 0.4 ? 0 : 1;
        const art = cropStage(crop, orch ? ost : ripe ? 3 : c.g < 0.2 ? 0 : c.g < 0.55 ? 1 : 2);   // orchard: sapling, young, mature (blossoms), fruiting
        if (orch) orchShL.push(t.x + 1, t.z + 1, ORCH_SH[ost]);   // under the trunk, the middle of the 2x2 plot
        if (!sp) { sp = makeSprite(art, undefined, false, PX, true); root.add(sp); cropSp.set(i, sp); }
        swapArt(sp, art); cropFxApply(sp, c, i, cx, cz); show(sp, true, false);   // v1.3: a new stage pops (planting pops below)
        sp.position.set(cx, 0, cz);
        // a new crop pops up out of the soil; every stage, ripe ones too, leans smoothly in the shared wind (sprite shader), rooted, never hops
        const pt = popT.get(i), k = pt === undefined ? 1 : Math.min(1, (now - pt) / 280);   // under 0.3 s, ends at exactly scale 1
        if (k >= 1 && pt !== undefined) popT.delete(i);
        const f = k < 1 ? 0.3 + 0.7 * k + 0.3 * Math.sin(k * Math.PI) : 1;
        sp.scale.set(sp.userData.w * f, sp.userData.h * f, 1);
      } else if (sp) show(sp, false);   // picked or cleared: shrinks away
      if (!c && t.sign) {
        const art = produceArt(cropById[t.sign]);
        if (!sg) { sg = makeSprite(art); sg.material.opacity = 0.4; sg.material.depthWrite = false; sg.visible = false; root.add(sg); signSp.set(i, sg); }
        swapArt(sg, art); show(sg, true); sg.position.set(cx, 0, cz);
      } else if (sg) show(sg, false);
      let dp = dropSp.get(i);
      const dry = c && c.g < 1 && c.wet <= 0 && !cropById[c.id].orchard && t.x < GH_X;   // an orchard plant never needs water
      if (dry && !dp) { dp = makeSprite(STATUS.drop, undefined, true, UI); dp.material.transparent = true; dp.visible = false; root.add(dp); dropSp.set(i, dp); }
      if (dp) {
        show(dp, !!dry);
        if (dry) { dp.position.set(cx - bz * 0.28, 0, cz + bx * 0.28).addScaledVector(camUp, 0.5 + Math.sin(now / 250 + i) * 0.04); dp.material.opacity = 0.7 + 0.3 * Math.sin(now / 400 + i); }
      }
      let np = needSp.get(i); const lack = c ? needLack(curS, t) : null;   // shade or bloom missing: the plant waits
      if (lack && !np) { np = makeSprite(STATUS[lack], undefined, true, UI); np.material.transparent = true; np.visible = false; root.add(np); needSp.set(i, np); }
      if (np) {
        if (lack) swapArt(np, STATUS[lack]);
        show(np, !!lack);
        if (lack) { np.position.set(cx, 0, cz).addScaledVector(camUp, 0.5 + Math.sin(now / 350 + i) * 0.03); np.material.opacity = 0.75 + 0.25 * Math.sin(now / 500 + i); }
      }
      let gp = gemSp.get(i); const gem = c && c.g >= 1 && c.q > 0;
      if (gem && !gp) { gp = makeSprite(STATUS.gem[c.q], undefined, true, UI); gp.material.transparent = true; gp.visible = false; root.add(gp); gemSp.set(i, gp); }
      if (gp) {
        if (gem) swapArt(gp, STATUS.gem[c.q]);
        show(gp, !!gem);
        if (gem) gp.position.set(cx + bz * 0.28, 0, cz - bx * 0.28).addScaledVector(camUp, 0.5 + Math.sin(now / 300 + i) * 0.03);
      }
    }
    // a plot that went back to grass (or a new save) leaves nothing behind
    for (const m of [cropSp, signSp, dropSp, gemSp, needSp]) for (const [i, sp] of m) if (!seen.has(i)) {
      if (!want.has(Math.floor(sp.position.x / CS) + ',' + Math.floor(sp.position.z / CS))) {   // out of sight: the sprite leaves the scene (it is made again when the plot comes back)
        m.delete(i); anims.delete(sp); root.remove(sp); sp.material.dispose(); const pm = sp.userData.plainMat; if (pm && pm !== sp.material) pm.dispose();
      } else show(sp, false);
    }
    for (const i of tileWas.keys()) if (!seen.has(i)) tileWas.delete(i);
    orchShadows(bx, bz);
    poolFlush();
  }
  const barSprite = (color, op) => { const sp = new THREE.Sprite(screenMat(new THREE.SpriteMaterial({color, transparent: true, opacity: op, depthTest: false}))); sp.renderOrder = 10; sp.layers.set(1); sp.userData.am = 'fade'; return sp; };   // screen space: scale = art pixels   // fades: its width is the progress
  // eggs
  // one sprite per egg (keyed by the egg itself, so a hatch takes that egg's sprite away, not the last one's)
  const eggV = new Map(), NEST_Y = 2 * PX;   // a whole art pixel above the ground
  function syncEggs(s, now) {
    const seen = new Set(), per = new Map(), cnt = new Map();   // per nest: eggs drawn so far, eggs in all
    for (const e of s.eggs) cnt.set(e.nest, (cnt.get(e.nest) || 0) + 1);
    for (const e of s.eggs) {
      // the eggs of a nest sit in rows of 3 centred on the nest (Binaya, 2026-11-28: "Pet egg not in the center"). The saved
      // e.x/e.z put a lone egg 0.45 to the left, so the view places them from the nest itself.
      const nb = e.nest != null ? s.buildings.find(b => b.id === e.nest) : null;
      let ex = e.x, ez = e.z;
      if (nb) {
        const all = cnt.get(e.nest), j = per.get(e.nest) || 0, row = Math.floor(j / 3), cols = Math.min(3, all - row * 3);
        per.set(e.nest, j + 1); ex = nb.x + nb.fw / 2 + (j % 3 - (cols - 1) / 2) * 0.45; ez = nb.z + nb.fd / 2 + 0.1 + row * 0.2;
      }
      seen.add(e); let sp = eggV.get(e);
      if (!sp) { sp = makeSprite(['items8', 8, 0, 0]); root.add(sp); eggV.set(e, sp); appear(sp); }
      swapArt(sp, ['items8', 8, EGG_COL[e.kind] ?? 0, e.t > HATCH_TIME * 0.6 ? 1 : 0]);   // cracks: pops
      const wob = e.t > HATCH_TIME * 0.6 ? Math.round(Math.sin(now / 60) * 1.2 * (e.t / HATCH_TIME)) * PX : 0;   // a whole art pixel left or right
      sp.position.set(ex + wob, NEST_Y, ez);
    }
    for (const [e, sp] of eggV) if (!seen.has(e)) { eggV.delete(e); vanish(sp, () => unroot(sp)); }
  }
  // agents
  const agV = new Map();
  // farmer frames on farmer8: [row, frame A, frame B, ms per frame]
  const FARMER_ANIM = {
    stand: [0, 0, 0, 170], walk: [0, 1, 2, 170], work: [0, 4, 5, 200],
    pump: [3, 0, 1, 200], water: [3, 2, 3, 220], canStand: [3, 4, 4, 170], canWalk: [3, 5, 4, 170],
    pick: [4, 0, 1, 220], lift: [4, 2, 2, 170], liftWalk: [4, 3, 2, 170], plant: [4, 4, 5, 150],
    fish: [5, 0, 1, 520], cast: [5, 2, 3, 250],
  };
  function artFor(a) { if (a.kind === 'farmer') return FARMER.art; const r = PETS[a.kind].art; return a.baby ? [r[0], r[1], r[2], r[3] + 1] : r; }
  const camUp = new THREE.Vector3(), camRight = new THREE.Vector3(), tmpA = new THREE.Vector3();
  // walk frames step with the distance walked, not the clock, so feet keep pace at any speed (paths, trained pets):
  // one frame per this many cells, the 170 ms step at the walker's base speed
  const strideOf = a => (a.kind === 'farmer' ? FARMER.speed : PETS[a.kind].speed) * 0.17;
  function syncAgents(s, now, selected) {
    const seen = new Set(); camUp.setFromMatrixColumn(camera.matrixWorld, 1); camRight.setFromMatrixColumn(camera.matrixWorld, 0);
    const rx = camRight.x, rz = camRight.z, rl = Math.hypot(rx, rz) || 1;
    for (const a of s.agents) {
      seen.add(a.id);
      let v = agV.get(a.id);
      if (a.mode === 'away') { if (v) for (const o of Object.values(v)) if (o && o.isObject3D) show(o, false); continue; }   // off on an expedition: boards the balloon
      if (v) { show(v.sp, true); show(v.sh, true); }   // back from a trip
      if (!v) {
        const art = artFor(a), sp = makeSprite(art); sp.userData.agent = a.id; root.add(sp);
        const sh = makeShadow(art);
        const carry = makeSprite(produceArt(CROPS[0]), undefined, true), drop = makeSprite(STATUS.drop, undefined, true, UI);
        const zz = makeText(txt('view.status.sleep'), '#fff', null), hungry = makeText(txt('view.status.hungry'), '#ffb36b', null);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 32), new THREE.MeshBasicMaterial({color: 0xffd166, transparent: true, opacity: 0.95, depthWrite: false}));
        ring.rotation.x = -Math.PI / 2; ring.renderOrder = 2;
        const heart = makeSprite(STATUS.heart, undefined, true, UI), cloud = makeSprite(STATUS.cloud, undefined, true, UI);   // mood: Joyful / Glum
        root.add(sh, carry, drop, zz, hungry, ring, heart, cloud);
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]),
          new THREE.LineBasicMaterial({color: 0xf4f0e8, transparent: true, opacity: 0.8}));
        line.frustumCulled = false; const bob = makeSprite(['fish8', 8, 6, 0]);
        root.add(line, bob);
        for (const o of [carry, drop, zz, hungry, ring, line, bob, heart, cloud]) o.visible = false;   // markers pop in when needed
        v = {sp, sh, carry, drop, zz, hungry, ring, line, bob, heart, cloud}; agV.set(a.id, v); appear(sp); appear(sh);   // a pet hatching pops in
      }
      // which way the sprite faces on screen: while walking, the way it moves as seen from the camera (at any turn);
      // otherwise the sim's facing (east or west). Nearly straight up or down the screen keeps the last look.
      const mx = a.x - (v.px ?? a.x), mz = a.z - (v.pz ?? a.z), moved = Math.hypot(mx, mz); v.px = a.x; v.pz = a.z;
      const walking = a.anim === 'walk' && moved > 1e-4 && moved < 1;
      const sx = walking ? (mx * rx + mz * rz) / (moved * rl) : a.facing * rx / rl;
      if (Math.abs(sx) > 0.2 || v.flip == null) v.flip = sx < 0;
      if (walking) v.step = (v.step || 0) + moved / strideOf(a);
      const wf = Math.floor(v.step || 0) % 2;   // walk frame
      let art = artFor(a), col, overhead = false;
      const cid = a.held || a.carry[a.carry.length - 1], citem = cid && ITEMS[cid];
      if (a.kind === 'farmer') {
        // the farmer swaps tools: hoe by default, the watering can while he has water, arms up while holding a crop
        let k = a.anim;
        if (k === 'stand' || k === 'walk') k = cid ? (k === 'walk' ? 'liftWalk' : 'lift') : a.water > 0 ? (k === 'walk' ? 'canWalk' : 'canStand') : k;
        const [row, c0, c1, ms] = FARMER_ANIM[k] || FARMER_ANIM.work;
        art = [art[0], art[1], 0, row]; col = (a.anim === 'walk' ? wf : Math.floor(now / ms) % 2) ? c0 : c1; overhead = k === 'lift' || k === 'liftWalk';
        if (k === 'cast') col = Math.min(1, Math.floor((now - (v.castT || now)) / ms)) ? c1 : c0;
      } else {
        const fr = Math.floor(now / 170) % 2;
        col = a.anim === 'walk' ? (wf ? 1 : 2) : a.anim === 'stand' ? 0 : (fr ? 4 : 5);
      }
      setArt(v.sp, art, col, v.flip);   // sprites face right
      if (a.anim === 'cast' && v.lastAnim !== 'cast') v.castT = now;
      v.lastAnim = a.anim;
      // standing on a fishing pond's jetty: up on its planks (3 px high), climbing on over the first half cell
      const under = buildingAt(s, Math.floor(a.x), Math.floor(a.z)), onPond = under && under.kind === 'fishpond' && !under.build,
        y0 = onPond ? 0.375 * Math.max(0, Math.min(1, (a.x - under.x) / 0.4)) : 0;
      v.sp.position.set(a.x, y0, a.z); v.sh.position.set(a.x, 0.01 + y0, a.z);
      // fishing: a line from the rod tip out over the pond (east of the jetty), with a bobbing float
      const fishing = (a.anim === 'fish' || a.anim === 'cast') && onPond;
      const lineOn = !!fishing && (a.anim === 'fish' || now - (v.castT || 0) > 220); show(v.line, lineOn); show(v.bob, lineOn);
      if (lineOn) {
        const flip = v.flip;
        const tip = tmpA.set(a.x, y0, a.z).addScaledVector(camUp, a.kind === 'farmer' ? 0.95 : 0.5).addScaledVector(camRight, (flip ? -1 : 1) * (a.kind === 'farmer' ? 0.5 : 0.2));
        const bx = under.x + 1.45, bz = under.z + 1 + Math.sin(now / 1300 + a.id) * 0.04, by = 0.14 + Math.sin(now / 420 + a.id) * 0.012;
        const pos = v.line.geometry.attributes.position;
        pos.setXYZ(0, tip.x, tip.y, tip.z);
        pos.setXYZ(1, tip.x + (bx - tip.x) * 0.45, tip.y + 0.15, tip.z + (bz - tip.z) * 0.45);
        pos.setXYZ(2, tip.x + (bx - tip.x) * 0.8, (tip.y + by) / 2, tip.z + (bz - tip.z) * 0.8);
        pos.setXYZ(3, bx, by + 0.25 * PX, bz); pos.needsUpdate = true;
        v.bob.position.set(bx, by, bz); v.bobAt = [bx, by, bz];
      }
      if (a.anim === 'walk' && now - (v.dustT || 0) > 260) { v.dustT = now; burst(a.x, 0.04, a.z + 0.05, ['#d8cfae', '#bfb48e'], 2, {up: 0.5, spread: 0.35, life: 0.35, grav: 1.5}); }
      const headY = spriteTop(art) + PX;
      // offset along the camera's up axis so the crop sits on the hands or head on screen at any camera tilt
      if (citem) { swapArt(v.carry, citem.art); v.carry.position.set(a.x, y0, a.z).addScaledVector(camUp, overhead ? spriteTop(art) - PX : headY); }
      show(v.carry, !!citem);   // put down: it shrinks where it was let go
      // status markers float over the head on screen at any camera tilt and turn (world up is into the screen from above)
      const at = (o, up, right = 0) => { o.position.set(a.x, y0, a.z).addScaledVector(camUp, up); o.material.userData.off.value.x = right; };   // right: art pixels on screen
      show(v.drop, a.water > 0 && !cid && a.kind !== 'farmer'); at(v.drop, headY + (a.mode === 'hungry' ? 0.45 : 0));
      show(v.zz, a.mode === 'rest'); at(v.zz, headY + 0.1 + Math.sin(now / 400 + a.id * 2) * 0.06, 10);   // sleepers side by side bob out of step
      show(v.hungry, a.mode === 'hungry'); at(v.hungry, headY + 0.1);
      show(v.heart, a._mt === 'joyful'); at(v.heart, headY + 0.08 + Math.sin(now / 500 + a.id) * 0.03, -10);   // only the two extremes get a marker
      show(v.cloud, a._mt === 'glum'); at(v.cloud, headY + 0.08, -10);
      show(v.ring, selected === a.id); v.ring.position.set(a.x, 0.015, a.z);
    }
    for (const [id, v] of agV) if (!seen.has(id)) { for (const o of Object.values(v)) if (o && o.isObject3D) vanish(o, () => root.remove(o)); agV.delete(id); }
  }
  // ---------- declutter of the readable layer (screen space, every frame) ----------
  // Markers of things that stand close together can overlap on screen. In order of importance (HUNGRY and needs water, the crop's
  // water drop, a tool mark, a grade gem, then Zz and moods) each marker keeps its place if its art box (padding cut off) clears the
  // ones already placed by at least 1 art pixel; otherwise it moves up by its own height plus 1; if it still overlaps it is hidden.
  // Pop-ups are never moved. A handful of markers, so a sort and an O(n^2) pass cost nothing.
  const dcList = [], dcPlaced = [], dcV = new THREE.Vector3();
  function declutter() {
    dcList.length = 0; dcPlaced.length = 0;
    for (const b of pinBoxes) dcPlaced.push({kind: 'station', x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1});   // station stacks (icons, out item, jar, bar) are placed first: pet markers next to a station move clear of them
    const add = (sp, pr, kind) => { if (sp && sp.visible && sp.parent) dcList.push({sp, pr, kind}); };
    for (const v of agV.values()) { add(v.hungry, 0, 'hungry'); add(v.drop, 0, 'water'); add(v.zz, 4, 'zz'); add(v.heart, 4, 'heart'); add(v.cloud, 4, 'cloud'); }
    for (const sp of dropSp.values()) add(sp, 1, 'cropdrop');
    for (const sp of needSp.values()) add(sp, 1, 'cropdrop');
    for (const sp of markSp.values()) add(sp, 2, 'mark');
    for (const sp of gemSp.values()) add(sp, 3, 'gem');
    for (const m of dcList) m.sp.material.userData.off.value.y = 0;
    if (dcList.length < 2 && !dcPlaced.length) { for (const m of dcList) dcPlaced.push(dcBox(m, 0)); return; }
    dcList.sort((a, b) => a.pr - b.pr);
    const hit = b => dcPlaced.some(p => b.x0 < p.x1 + 1 && p.x0 < b.x1 + 1 && b.y0 < p.y1 + 1 && p.y0 < b.y1 + 1);
    for (const m of dcList) {
      let b = dcBox(m, 0); if (!b) continue;
      if (hit(b)) { b = dcBox(m, b.y1 - b.y0 + 1); if (hit(b)) { m.sp.material.userData.off.value.y = -1e4; continue; } }   // still overlapping: hidden
      dcPlaced.push(b);
    }
  }
  function dcBox(m, dy) {   // the marker's art box on screen in art pixels (y up), padding cut off; dy moves it up
    const sp = m.sp, u = SCR.px.value, o = sp.material.userData.off.value, pad = sp.userData.pad || 0;
    dcV.copy(sp.position).project(camera); if (dcV.z > 1 || dcV.z < -1 || Math.abs(dcV.x) > 1.3 || Math.abs(dcV.y) > 1.3) return null;
    const ax = (dcV.x * 0.5 + 0.5) * SCR.size.value.x / u, ay = (dcV.y * 0.5 + 0.5) * SCR.size.value.y / u, w = sp.scale.x, h = sp.scale.y;
    const x0 = ax + o.x + Math.floor(-sp.center.x * w + 0.5) + pad, y0 = ay + dy + Math.floor(-sp.center.y * h + 0.5) + pad;
    if (dy) o.y = dy;
    return {kind: m.kind, x0, y0, x1: x0 + w - 2 * pad, y1: y0 + h - 2 * pad};
  }

  // ---------- critters: they flutter from spot to spot; a ladybug walks. Fireflies glow at night ----------
  const critV = new Map(), critOut = [], FLY_MS = 900, FLY_TAIL = [-2.5 * PX, 4 * PX];   // the tail's centre in the 8 px firefly art: 2.5 px left of the middle, 4 px above the feet
  // layer 3: a light (lamp, fire) drawn into the light map; layer 2: a glow added on top (fireflies)
  function makeGlow(r, rgb, x = 0, y = 0, z = 0, layer = 2) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({map: glowTex(r, rgb), transparent: true, depthWrite: false, depthTest: layer === 2, blending: THREE.AdditiveBlending, opacity: 0}));
    sp.scale.set(r * 2, r * 2, 1); sp.layers.set(layer); sp.position.set(x, y, z); root.add(sp); return sp;
  }
  function dropCritter(v) { for (const o of [v.sp, v.sh, v.glow, v.light]) if (o) { root.remove(o); o.material.dispose(); } }
  // a firefly's tail glows like a real one: a small bright glow sits on the yellow tail pixels (left in the art, right when
  // flipped) and a soft light of the same colour falls on the ground around it through the light map. Both follow one
  // blink: a short flash, then mostly dark (each firefly has its own timing).
  const flyBlink = (now, ph) => { const k = Math.max(0, Math.sin(now / 520 + ph * 7)); return 0.12 + 0.88 * k * k * k; };
  function placeFly(v, op) {
    v.glow.position.copy(v.sp.position).addScaledVector(camUp, FLY_TAIL[1]).addScaledVector(camRight, v.face < 0 ? -FLY_TAIL[0] : FLY_TAIL[0]);
    v.glow.material.opacity = op; v.light.position.copy(v.glow.position); v.light.material.opacity = op * 0.8;
  }
  function syncCritters(s, now, dt) {
    const list = crittersOf(s), seen = new Set(); camRight.setFromMatrixColumn(camera.matrixWorld, 0); camUp.setFromMatrixColumn(camera.matrixWorld, 1);
    for (const c of list) {
      seen.add(c.id); const C = CRITTERS[c.k]; let v = critV.get(c.id);
      if (!v) {
        const sp = makeSprite(C.art[0]); sp.userData.critter = c.id; root.add(sp);
        const sh = makeShadow(C.art[0]); sh.scale.set(0.3, 0.3, 1); root.add(sh);
        v = {sp, sh, C, x: c.x, z: c.z, fx: c.x, fz: c.z, tx: c.x, tz: c.z, t0: -1e9, born: now, face: 1, ph: Math.random() * 6.3, y: 0};
        if (C.glow) { v.glow = makeGlow(0.42, TAIL); v.light = makeGlow(1.7, FLY, 0, 0, 0, 3); }
        critV.set(c.id, v);
      }
      if (c.x !== v.tx || c.z !== v.tz) { v.fx = v.x; v.fz = v.z; v.tx = c.x; v.tz = c.z; v.t0 = now; if (Math.hypot(v.tx - v.fx, v.tz - v.fz) > 0.05) v.fd = [v.tx - v.fx, v.tz - v.fz]; }
      const k = Math.min(1, (now - v.t0) / FLY_MS), e = k * k * (3 - 2 * k), moving = k < 1, b = Math.min(1, (now - v.born) / 700);
      v.x = v.fx + (v.tx - v.fx) * e; v.z = v.fz + (v.tz - v.fz) * e;
      if (C.walk && !moving) { v.x = Math.round(v.tx / PX) * PX; v.z = Math.round(v.tz / PX) * PX; }   // a walker at rest sits on a whole art pixel
      v.y = C.walk ? 0 : 0.3 + Math.sin(now / 350 + v.ph) * 0.06 + Math.sin(k * Math.PI) * 0.45 + (1 - b) * (1 - b) * 1.5;   // flies in from above
      const fr = C.walk ? (moving ? Math.floor(now / 140) % 2 : 0) : Math.floor(now / (moving ? 90 : 260)) % 2;
      if (v.fd) {   // faces the way it last flew or walked, as seen from the camera (any turn)
        const fs = (v.fd[0] * camRight.x + v.fd[1] * camRight.z) / (Math.hypot(...v.fd) * (Math.hypot(camRight.x, camRight.z) || 1));
        if (Math.abs(fs) > 0.2) v.face = fs < 0 ? -1 : 1;
      }
      setArt(v.sp, C.art[fr], undefined, v.face < 0);
      v.sp.position.set(v.x, v.y, v.z); v.sp.material.opacity = b;
      v.sh.visible = !C.walk; v.sh.position.set(v.x, 0.012, v.z); v.sh.material.opacity = b;
      if (v.glow) placeFly(v, nightK * b * flyBlink(now, v.ph));
    }
    for (const [id, v] of critV) if (!seen.has(id)) {   // gone: caught ones sparkle, the rest fly off and fade
      critV.delete(id);
      if (v.caught) { burst(v.x, v.y + 0.2, v.z, ['#fff3b0', '#ffd166', '#ffffff'], 14, {up: 2, spread: 1, life: 0.7}); vanish(v.sp, () => dropCritter(v)); show(v.sh, false); if (v.glow) { show(v.glow, false); show(v.light, false); } }
      else { v.out = now; critOut.push(v); }
    }
    for (let i = critOut.length - 1; i >= 0; i--) {
      const v = critOut[i], k = (now - v.out) / 900;
      if (k >= 1) { dropCritter(v); critOut.splice(i, 1); continue; }
      v.y += dt * 2.2; v.x += dt * v.face * 1.2 * camRight.x; v.z += dt * v.face * 1.2 * camRight.z;   // off the way it faces on screen
      const fr = Math.floor(now / 80) % 2; setArt(v.sp, v.C.art[fr], undefined, v.face < 0);
      v.sp.position.set(v.x, v.y, v.z); v.sp.material.opacity = 1 - k; v.sh.material.opacity = 1 - k;
      if (v.glow) placeFly(v, nightK * (1 - k) * flyBlink(now, v.ph));
    }
  }

  // ---------- the sky behind the see-through canvas: a CSS gradient by time of day, and sparse pixel stars at night ----------
  // Our own layer sits just under #desk (which is made see-through), so the page's night dimming of #desk cannot crush it. The
  // gradient string is rebuilt only when the time of day moved by 1/240 (under one colour step); the stars are redrawn every frame, only at night.
  // Warm, saturated grade (Binaya, 2026-11-29: a sunset sky island): day a little warmer; dawn and dusk a golden hour (purple-blue top, pink middle, gold-orange horizon).
  const SKY = {day: [[98, 170, 234], [184, 218, 238], [255, 236, 206]], dusk: [[92, 84, 176], [238, 124, 162], [255, 172, 92]], night: [[22, 28, 80], [38, 44, 110], [76, 70, 138]]};
  const CLOUDC = {day: [255, 255, 255], dusk: [255, 240, 234], night: [118, 130, 184]};
  const deskEl = document.getElementById('desk');
  let skyEl = null, starC = null, starG = null, skyQ = -1, starT = -1e9, starW = 0, starH = 0, stars = null, starK = '';
  if (deskEl && deskEl.parentNode) {
    deskEl.style.background = 'transparent';
    skyEl = document.createElement('div'); skyEl.style.cssText = 'position:fixed;inset:0;pointer-events:none'; deskEl.parentNode.insertBefore(skyEl, deskEl);
    starC = document.createElement('canvas'); starC.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;opacity:0'; skyEl.appendChild(starC);
    starG = starC.getContext('2d');
  }
  const skyMix = (a, b, c, n, w, k) => { const base = a[k] + (b[k] - a[k]) * n; return Math.round(base + (c[k] - base) * w); };   // day -> night by n, then toward dusk by w
  const rgbs = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  // The stars hang on a sky band around the camera (Binaya, 2026-11-29: "as we rotate or move the camera, the stars don't move"): the same
  // stylised projection as the sun (90 degrees of yaw = one screen width, so the band is 4 screens wide; a higher pitch lifts the sky),
  // plus a small parallax when the camera pans sideways. Whole CSS px offsets, so every star stays a crisp 2 x 2 square.
  const STAR_PAN = 0.5;   // CSS px of star drift per grid cell the camera pans sideways
  function starOff() {
    const y = view.yaw * Math.PI / 180, yw = ((view.yaw % 360) + 360) % 360, lat = view.x * Math.cos(y) - view.z * Math.sin(y);
    return [Math.round(yw / 90 * starW - lat * STAR_PAN), Math.round(-(view.pitch - 25) * 0.0065 * starH)];
  }
  function drawStars(now) {
    const W = Math.ceil(innerWidth / (window.uiZ || 1)), H = Math.ceil(innerHeight / (window.uiZ || 1));   // 1 canvas px = 1 CSS px, stars are 2x2
    if (!stars || W !== starW || H !== starH) {   // !stars: a first call at 0 x 0 (a hidden or minimised tab) still builds the list
      starW = starC.width = W; starH = starC.height = H; stars = [];
      if (W < 2 || H < 2) return;
      const BW = 4 * W, BH = Math.round(H * 1.09), n = Math.max(96, Math.round(BW * BH / 12000));   // about one in 12000 px: sparse; BH: still full to 0.7 H at the highest pitch
      for (let i = 0; i < n; i++) { const h = hash(i * 7 + 3, 91), h2 = hash(i * 13 + 5, 17); stars.push([(h % BW) & ~1, (h2 % BH) & ~1, (h >> 9) % 628 / 100, 0.4 + (h2 >> 9) % 60 / 100]); }
    }
    starG.clearRect(0, 0, W, H);
    const BW = 4 * W, [ox, oy] = starOff(), y0 = H * 0.6, y1 = H * 0.72;
    for (const [x, y, ph, sp] of stars) {
      const sx = ((x + ox) % BW + BW) % BW, sy = y + oy; if (sx >= W || sy < -2 || sy >= y1) continue;
      const v = Math.sin(calmMQ.matches ? ph : now / 1000 * sp + ph);   // each star at its own slow pace
      const k = Math.max(0, Math.min(1, (v + 0.5) / 1.2)), f = sy > y0 ? 1 - (sy - y0) / (y1 - y0) : 1, a = (0.25 + 0.75 * k * k * (3 - 2 * k)) * f;   // the twinkle is a smooth alpha, not three steps; fades out above the horizon haze
      starG.fillStyle = 'rgba(' + Math.round(200 + 55 * k) + ',' + Math.round(208 + 47 * k) + ',255,' + a.toFixed(3) + ')'; starG.fillRect(sx, sy, 2, 2);
    }
    starK = ox + ',' + oy;
  }
  // ---------- the sun: a disc and halo, and god rays, in the sky layer (behind the canvas, so the island and clouds hide them) ----------
  // Cheapest way that looks right (brain: god rays and light shafts by cost): no raymarch and no extra 3D pass. The rays are two small (256 px)
  // canvases with soft conic stripes, drawn when the sun's colour changes (a few times a minute) and stretched over the screen by the
  // compositor; they sway by CSS animation (no JS per frame). The sun's place moves with the time of day and the camera yaw and pitch:
  // a stylised projection (the real camera looks down, so the real horizon is never on screen), set only when it moved 0.3 px.
  const wrap180 = a => ((a % 360) + 540) % 360 - 180, clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x, lerpN = (a, b, t) => a + (b - a) * t;
  const SKYSTYLE = '@keyframes ppRayA{from{transform:translate(-50%,-50%) rotate(-3.5deg);opacity:.7}to{transform:translate(-50%,-50%) rotate(3.5deg);opacity:1}}' +
    '@keyframes ppRayB{from{transform:translate(-50%,-50%) rotate(4.5deg);opacity:1}to{transform:translate(-50%,-50%) rotate(-4.5deg);opacity:.62}}@media (prefers-reduced-motion:reduce){.ppRay{animation:none!important}}';
  let sunG = null, haloC = null, discEl = null; const rayW = [null, null], rayC = [null, null];
  const RAYMASK = (m => '-webkit-mask-image:' + m + ';mask-image:' + m + ';')('radial-gradient(circle closest-side,#000 0%,rgba(0,0,0,.8) 18%,rgba(0,0,0,.3) 50%,rgba(0,0,0,.08) 78%,transparent 100%)');
  if (skyEl) {
    const st = document.createElement('style'); st.textContent = SKYSTYLE; document.head.appendChild(st);
    const mk = (tag, css) => { const e = document.createElement(tag); e.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;' + css; return e; };
    sunG = mk('div', 'width:0;height:0;display:none;will-change:transform'); skyEl.appendChild(sunG);
    haloC = mk('div', 'transform:translate(-50%,-50%)'); sunG.appendChild(haloC);   // CSS gradients, drawn at the screen's resolution (a stretched small canvas showed blocky steps)
    for (let i = 0; i < 2; i++) {
      rayW[i] = mk('div', 'width:0;height:0;display:none'); sunG.appendChild(rayW[i]);
      rayC[i] = mk('div', 'transform:translate(-50%,-50%);will-change:transform,opacity;' + RAYMASK); rayC[i].className = 'ppRay'; rayW[i].appendChild(rayC[i]);
    }
    discEl = mk('div', 'transform:translate(-50%,-50%)'); sunG.appendChild(discEl);
  }
  let sunQ = -1, sEl = -10, sDelta = 0, sRays = 0, sHalo = 0, sVisEl = 0, sx = -1e9, sy = -1e9, sOp = 0, sW = 0, sH = 0, rayMode = -1, rayPause = null;
  const sCol = [255, 240, 210], rOp = ['', ''];
  // the rays: soft conic stripes (a CSS conic gradient) that fade out with the distance from the sun (a radial mask)
  function drawRays(c, seed, col) {
    const N = 22; let q = seed * 9301 + 49297; const rnd = () => (q = (q * 9301 + 49297) % 233280) / 233280;
    const rgb = col[0] + ',' + col[1] + ',' + col[2], at = (a, p) => 'rgba(' + rgb + ',' + a.toFixed(3) + ') ' + (p * 100).toFixed(3) + '%', st = [at(0, 0)];
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5 + (rnd() - 0.5) * 0.7) / N, hw = (0.003 + rnd() * 0.011) * (22 / N), a = 0.3 + rnd() * 0.7;
      st.push(at(0, Math.max(0.0001, t - hw)), at(a * 0.3, t - hw * 0.5), at(a, t), at(a * 0.3, t + hw * 0.5), at(0, Math.min(0.9999, t + hw)));
    }
    st.push(at(0, 1)); c.style.background = 'conic-gradient(' + st.join(',') + ')';
  }
  function sunLook(nn, w) {   // the sun's colour, the cloud light, and the sun's pictures: runs when the time of day moved a little
    const el = sEl, k = Math.pow(clamp01(1 - el / 32), 1.3), sunVis = clamp01((el + 2) / 8), g = clamp01(1 - el / 30) * sunVis;
    sCol[0] = 255; sCol[1] = Math.round(lerpN(248, 142, k)); sCol[2] = Math.round(lerpN(228, 72, k));
    sVisEl = clamp01((el + 1) / 5); sGold = clamp01(1 - el / 42) * sunVis;
    sRays = sVisEl * (0.12 + 0.6 * Math.pow(clamp01(1 - el / 40), 1.4) + 0.28 * w); sHalo = 0.5 + 0.5 * g;
    // cloud light: the sun's direction (lifted, so a low sun still lights the tops), white-gold by day, pink-peach at dawn and dusk, a lilac belly
    const ce = Math.cos(el * Math.PI / 180), sa = (180 + sDelta) * Math.PI / 180, sx_ = Math.sin(sa) * ce, sy_ = Math.sin(el * Math.PI / 180), sz_ = Math.cos(sa) * ce;
    sunU.uSunDir.value.set(sx_, sy_, sz_);
    const lx = sx_, ly = Math.max(sy_, 0) + 0.7, lz = sz_, ll = Math.hypot(lx, ly, lz);
    sunU.uL.value.set(lerpN(-0.5, lx / ll, sunVis), lerpN(1, ly / ll, sunVis), lerpN(0.45, lz / ll, sunVis));
    const L = sunU.uLit.value, S = sunU.uShade.value;
    L.setRGB(1, lerpN(0.99, 0.84, g * 0.9), lerpN(0.96, 0.58, g * 0.9)); L.g = lerpN(L.g, 0.74, w * 0.8); L.b = lerpN(L.b, 0.7, w * 0.8);
    S.setRGB(lerpN(0.5, 0.66, g * 0.6), lerpN(0.6, 0.58, g * 0.6), lerpN(0.82, 0.82, g * 0.6)); S.r = lerpN(S.r, 0.56, w * 0.85); S.g = lerpN(S.g, 0.44, w * 0.85); S.b = lerpN(S.b, 0.76, w * 0.85);
    sunU.uNt.value = Math.min(1, nn * 1.4);
    sunU.uSun.value.setRGB(sCol[0] / 255, sCol[1] / 255, sCol[2] / 255); sunU.uSil.value = sunVis * (0.5 + 0.5 * g) * (1 - nn);
    if (sVisEl <= 0) return;   // the pictures only while the sun is up
    const c = sCol, rgb = c[0] + ',' + c[1] + ',' + c[2];
    haloC.style.background = 'radial-gradient(circle closest-side,' + [[0.95, 0], [0.84, 4], [0.7, 8], [0.5, 14], [0.3, 22], [0.17, 33], [0.09, 50], [0.035, 70], [0.01, 86], [0, 100]].map(([a, p]) => 'rgba(' + rgb + ',' + a + ') ' + p + '%').join(',') + ')';   // more stops: a smooth falloff with no kinks
    const rc = [255, Math.round(lerpN(c[1], 255, 0.5)), Math.round(lerpN(c[2], 255, 0.35))];
    drawRays(rayC[0], 3, rc); if (rayMode >= 2) drawRays(rayC[1], 11, rc);
    const dw = Math.round(Math.max(40, Math.min(sW, sH) * 0.075) * (1 + 0.35 * g)), dc = 'rgb(' + Math.round(lerpN(c[0], 255, 0.7)) + ',' + Math.round(lerpN(c[1], 255, 0.7)) + ',' + Math.round(lerpN(c[2], 255, 0.7)) + ')';
    discEl.style.width = discEl.style.height = dw + 'px'; discEl.style.background = 'radial-gradient(circle closest-side,' + dc + ' 0%,' + dc + ' 68%,rgba(' + rgb + ',0) 100%)';
  }
  function sunMove() {   // every drawn frame: only numbers (a style is written when something moved)
    const W = Math.round(innerWidth / (window.uiZ || 1)), H = Math.round(innerHeight / (window.uiZ || 1)), M = Math.max(W, H);
    if (W !== sW || H !== sH) {
      sW = W; sH = H; haloC.style.width = haloC.style.height = Math.round(M * 1.5) + 'px'; for (const c of rayC) c.style.width = c.style.height = Math.round(M * 2.4) + 'px'; sx = -1e9;
    }
    const R = GQ().rays;
    if (R !== rayMode) {   // quality tier: Low = one still layer; Medium and High = two layers that sway
      rayMode = R; rayW[1].style.display = R >= 2 ? '' : 'none'; rayPause = null; sunQ = -1; rOp[0] = rOp[1] = '';
      rayC[0].style.animation = R >= 2 ? 'ppRayA 43s ease-in-out infinite alternate' : 'none'; rayC[1].style.animation = R >= 2 ? 'ppRayB 59s ease-in-out infinite alternate' : 'none';
    }
    const paused = clockLock !== null; if (paused !== rayPause) { rayPause = paused; rayC[0].style.animationPlayState = rayC[1].style.animationPlayState = paused ? 'paused' : 'running'; }
    const rel = wrap180(view.yaw - sDelta), vis = sVisEl * (1 - clamp01((Math.abs(rel) - 62) / 38));
    if (vis < 0.004) { if (sOp !== 0) { sOp = 0; sunG.style.display = 'none'; } return; }
    const px = W * (0.5 + rel / 90), horizon = 0.4 - (view.pitch - 25) * 0.0065, py = H * (horizon - sEl / 80);
    if (sOp === 0) { sunG.style.display = ''; sOp = -1; sx = -1e9; }
    if (Math.abs(px - sx) > 0.02 || Math.abs(py - sy) > 0.02) { sx = px; sy = py; sunG.style.transform = 'translate3d(' + px.toFixed(2) + 'px,' + py.toFixed(2) + 'px,0)'; }   // a compositor-only write: smooth sub-pixel motion
    const op = Math.round(vis * 50);
    if (op !== sOp) {
      sOp = op; const v = op / 50; haloC.style.opacity = (sHalo * v).toFixed(2); discEl.style.opacity = Math.min(1, v * 1.4).toFixed(2);
      for (let i = 0; i < 2; i++) { const o = (sRays * v * (i ? 0.8 : 1)).toFixed(2); if (o !== rOp[i]) { rOp[i] = o; rayW[i].style.opacity = o; rayW[i].style.display = +o < 0.01 || (i && rayMode < 2) ? 'none' : ''; } }
    }
  }
  function stepSky(n, now, p) {   // p: the time of day, 0..1 of a day
    if (!skyEl) return;
    const q = Math.round(n * 240); let dirty = false;
    if (q !== skyQ) {
      skyQ = q; const nn = q / 240, w = Math.sin(Math.min(1, nn) * Math.PI); dirty = true;
      for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) rgbs[r * 3 + k] = skyMix(SKY.day[r], SKY.night[r], SKY.dusk[r], nn, w, k);
      skyEl.style.background = `linear-gradient(rgb(${rgbs[0]},${rgbs[1]},${rgbs[2]}),rgb(${rgbs[3]},${rgbs[4]},${rgbs[5]}) 55%,rgb(${rgbs[6]},${rgbs[7]},${rgbs[8]}))`;
      starC.style.opacity = Math.max(0, Math.min(1, (nn - 0.3) / 0.5)).toFixed(2);
      for (const c of clouds) {   // clouds: white by day, peach at dusk, blue-grey at night (the far layers a bit hazier)
        const hz = c.userData.haze, m = c.material.color;
        m.setRGB(skyMix(CLOUDC.day, CLOUDC.night, CLOUDC.dusk, nn, w, 0) / 255 * hz, skyMix(CLOUDC.day, CLOUDC.night, CLOUDC.dusk, nn, w, 1) / 255 * hz, skyMix(CLOUDC.day, CLOUDC.night, CLOUDC.dusk, nn, w, 2) / 255 * Math.min(1, hz + 0.04));
        c.material.sky.setRGB(rgbs[3] / 255, rgbs[4] / 255, rgbs[5] / 255);   // far clouds fade into the sky's middle colour
      }
    }
    // the sun: up from p 0.94 to 0.64 (a day of 0.70), highest at noon; from a dawn side to a dusk side 68 degrees apart round the home view.
    // Its place is worked out every drawn frame, so it moves smoothly (Binaya, 2026-11-29: "the sun does not move smoothly"; it moved in 1/480-day
    // steps of a few pixels); its colours and pictures (sunLook, the costly part) still change only every 1/480 of a day.
    const d = ((p - 0.94 + 1) % 1) / 0.7, tt = d > 1 ? 1 : d; sEl = d > 1 ? -8 : 52 * Math.sin(Math.PI * tt); sDelta = 34 * (1 - 2 * tt);
    const sq = Math.round(p * 480);
    if (sq !== sunQ) { sunQ = sq; dirty = true; }
    if (dirty) sunLook(skyQ / 240, Math.sin(Math.min(1, skyQ / 240) * Math.PI));
    sunMove();
    if (n > 0.3 && now !== starT && (now - starT >= (GQ().stars ? 1000 / GQ().stars : 0) || (starW && starOff().join() !== starK))) { starT = now; drawStars(now); }   // High: every drawn frame (about 170 two-pixel rects), so the twinkle is continuous; Low and Medium redraw 10 and 30 times a second
  }

  // ---------- day and night ----------
  // The scene is drawn, then multiplied by the light map: the sky colour plus the lamp and fire light (layer 3), drawn
  // into a screen-sized texture. Light can only brighten what is there, so the see-through sky stays dark. Then the
  // firefly glows are added on top (layer 2), then the pixel text (layer 1).
  // nightK: 0 by day, 1 at night (0 always when the player turned the look off).
  let nightK = 0, lightK = 0, nightOn = true, lightRT = null, lightKey = '';
  const tintScene = new THREE.Scene(), tintCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tintMat = new THREE.MeshBasicMaterial({color: 0xffffff, blending: THREE.MultiplyBlending, transparent: true, depthTest: false, depthWrite: false});
  tintScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), tintMat));
  // Low: the simple night look, one multiply by the sky tint (no light map, no lamp pass)
  const flatScene = new THREE.Scene(), flatMat = new THREE.MeshBasicMaterial({color: 0xffffff, blending: THREE.MultiplyBlending, transparent: true, depthTest: false, depthWrite: false});
  flatScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), flatMat));
  const NIGHT = new THREE.Color(0.5, 0.55, 0.84), DUSK = new THREE.Color(1, 0.84, 0.7), WHITE = new THREE.Color(1, 1, 1), tmpC = new THREE.Color();
  const sky = new THREE.Color(), bufSize = new THREE.Vector2();
  let sGold = 0;   // 0..1: how low and golden the sun is (set by sunLook); the warm tint follows it, so the evening is golden before the night dimming starts
  function tintFor(n) {   // golden hour: warm and light (grass turns yellow-green, not dull); the darkening into night comes later, after dusk
    const nk = Math.min(1, Math.max(0, (n - 0.4) / 0.6)); sky.copy(WHITE).lerp(NIGHT, nk * nk * (3 - 2 * nk));
    sky.multiply(tmpC.copy(WHITE).lerp(DUSK, Math.max(Math.sin(Math.min(1, n) * Math.PI), sGold)));
  }
  function drawNight() {
    tintFor(nightK); renderer.getDrawingBufferSize(bufSize);
    if (!bufSize.x || !bufSize.y) return;   // hidden canvas: nothing to light
    const L = GQ().light;
    if (L === 'flat') { flatMat.color.copy(sky); renderer.render(flatScene, tintCam); }
    else {
      const k = L === 'half' ? 0.5 : 1, w = Math.max(1, Math.round(bufSize.x * k)), h = Math.max(1, Math.round(bufSize.y * k)), key = w + 'x' + h + L;
      if (!lightRT || lightKey !== key) {   // the smooth glows may be magnified (linear) at half size; at full size it is 1:1 (nearest)
        if (lightRT) lightRT.dispose(); lightKey = key;
        const f = L === 'half' ? THREE.LinearFilter : THREE.NearestFilter;
        lightRT = new THREE.WebGLRenderTarget(w, h, {minFilter: f, magFilter: f, depthBuffer: false});
        tintMat.map = lightRT.texture; tintMat.needsUpdate = true;
      }
      renderer.setRenderTarget(lightRT); renderer.setClearColor(sky, 1); renderer.clear();
      camera.layers.set(3); renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 0);
      renderer.render(tintScene, tintCam);
    }
    camera.layers.set(2); renderer.render(scene, camera);
  }

  // floating numbers: white pixel font, drift up and fade
  const floats = [], FLOATSTYLE = {out: '#2e2018'};   // light letters, a 1 px dark brown outline
  // A pop-up is pinned to a world point and rises by a screen offset (art pixels, snapped to whole device pixels by the shader), so it
  // rises the same at every zoom. `minor` ones (+12, -1 food, +1 Carrot: a sign and a number) are hidden while the camera is far.
  const MINOR = /^[+-]\d/;
  function addFloat(e, color, up = 1.3, life = 1.1) {
    const sp = makeText(e.text, color || e.color, null, FLOATSTYLE); sp.position.set(e.x, 0, e.z).addScaledVector(camUp, 0.3); root.add(sp);   // pinned just over the spot; the height is a screen offset
    const base = Math.round(up * 11);   // art px above the pinned point at the start (1.3 -> 14): the same height at every zoom
    sp.material.userData.off.value.y = base;
    floats.push({sp, t: 0, life, base, rise: 0, minor: MINOR.test(e.text)});
  }
  function onEvent(s, e) {
    if (e.type === 'float') addFloat(e, e.color || '#fff3c8');
    else if (e.type === 'hatch') { addFloat(e, '#fff3c8'); burst(e.x, NEST_Y + 0.25, e.z, ['#f4efe2', '#e0d6bf', '#ffffff'], 10, {up: 1.8, spread: 0.8, life: 0.5}); }   // eggshell
    else if (e.type === 'release') burst(e.x, 0.4, e.z, ['#f4efe2', '#e0d6bf', '#ffffff'], 8, {up: 1.2, spread: 0.7, life: 0.45});   // a small puff; the sprite then pops out (agent sweep below)
    else if (e.type === 'level' && e.skill) {   // (a pet's level from a Sky Route run has no skill and no place)
      addFloat({x: e.x, z: e.z, text: txt('view.float.skill_level', {skill: SKILLS[e.skill].name, lv: e.lv})}, '#ffd166', 1.6, 2.6);
      burst(e.x, 0.8, e.z, ['#ffd166', '#fff3b0', '#7ed957', '#78c4ff'], 28, {up: 3, spread: 1.6, life: 1.1, grav: 4});
    } else if (e.type === 'spray') { const v = bldV.get(e.id); if (v) v.sprayT = vt; }
    else if (e.type === 'hit') {
      const tree = e.k === 'tree', cols = tree ? ['#4f9a3a', '#7cc45a', '#6b4425', '#356f28'] : ['#8f8a96', '#a29da9', '#6f6a76', '#d8cfae'];
      burst(e.x + 0.5, tree ? 0.9 : 0.4, e.z + 0.5, cols, e.last ? 18 : 6, {up: e.last ? 2.6 : 1.6, spread: e.last ? 1.4 : 0.8, life: e.last ? 0.8 : 0.45});
    } else if (e.type === 'tool') {
      addFloat({x: e.x, z: e.z, text: txt('view.float.new_tool')}, '#ffd166', 1.6, 2.4);
      burst(e.x, 0.8, e.z, ['#ffd166', '#fff3b0', '#e08a44'], 20, {up: 2.6, spread: 1.2, life: 0.9, grav: 4});
    } else if (e.type === 'critter' && e.caught) {
      const v = critV.get(e.id); if (v) v.caught = e.ok;
      if (!e.ok) addFloat({x: e.x, z: e.z, text: txt('view.float.missed')}, '#c9c2d6', 1.1, 1.4);
    } else if (e.type === 'catch') {
      const v = agV.get(e.id); if (v && v.bobAt) burst(v.bobAt[0], v.bobAt[1] + 0.1, v.bobAt[2], ['#ffffff', '#cfe8ff', '#9fd0ff'], 10, {up: 1.8, spread: 0.7, life: 0.6});
    }
  }

  // ---------- particles: little pixel squares for planting, watering, harvesting and footsteps ----------
  const parts = [], partPool = [], partMat = new Map(), fadePool = [];
  // Materials are shared by colour while a particle is solid; only the short fade at the end borrows a material of its own (opacity differs per particle).
  const matFor = hex => { let m = partMat.get(hex); if (!m) partMat.set(hex, m = new THREE.SpriteMaterial({color: hex, transparent: true, depthWrite: false})); return m; };
  function burst(x, y, z, colors, n, {up = 1.6, spread = 0.9, life = 0.6, grav = 6} = {}) {   // one art pixel each
    n = Math.min(n, Math.max(0, GQ().parts - parts.length));   // the tier's particle cap
    for (let i = 0; i < n; i++) {
      const sp = partPool.pop() || new THREE.Sprite();
      sp.material = matFor(colors[i % colors.length]); sp.scale.set(PX, PX, 1); sp.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2, r = (0.3 + Math.random() * 0.7) * spread;
      root.add(sp); parts.push({sp, vx: Math.cos(a) * r, vz: Math.sin(a) * r, vy: up * (0.5 + Math.random() * 0.7), t: 0, life: life * (0.7 + Math.random() * 0.6), grav, solid: sp.material, fm: null});
    }
  }
  function stepParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.t += dt; p.vy -= p.grav * dt;
      p.sp.position.x += p.vx * dt; p.sp.position.z += p.vz * dt; p.sp.position.y = Math.max(0.03, p.sp.position.y + p.vy * dt);
      if (p.sp.position.y <= 0.03) { p.vx *= 0.8; p.vz *= 0.8; }
      const op = Math.min(1, 2.5 * (1 - p.t / p.life));
      if (op < 1 && p.t < p.life) { if (!p.fm) { p.fm = fadePool.pop() || new THREE.SpriteMaterial({transparent: true, depthWrite: false}); p.fm.color.copy(p.solid.color); p.sp.material = p.fm; } p.fm.opacity = op; }
      if (p.t >= p.life) { if (p.fm) fadePool.push(p.fm); root.remove(p.sp); partPool.push(p.sp); parts.splice(i, 1); }
    }
  }
  function stepFloats(dt) {
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      { // start above the top of the markers / the station stack it stands on, plus 2 art px (pop-ups never move each other)
        dcV.copy(f.sp.position).project(camera); const u = SCR.px.value, ax = (dcV.x * 0.5 + 0.5) * SCR.size.value.x / u, ay = (dcV.y * 0.5 + 0.5) * SCR.size.value.y / u, hw = f.sp.scale.x / 2;
        let need = 0; for (const list of [pinBoxes, dcPlaced]) for (const b of list) if (b && b.x0 < ax + hw && ax - hw < b.x1 && b.y1 > ay && b.y0 < ay + 40) need = Math.max(need, b.y1 + 2 - ay);
        f.base = Math.max(f.base0 || (f.base0 = f.base), Math.round(need));
      }
      f.t += dt; f.rise += dt * 24 * Math.max(0.15, 1 - f.t / f.life); f.sp.material.userData.off.value.y = f.base + f.rise; f.sp.visible = !(f.minor && farCam); f.sp.material.opacity = f.t < f.life - 0.4 ? 1 : Math.max(0, (f.life - f.t) / 0.4);
      if (f.t > f.life) { root.remove(f.sp); f.sp.material.map.dispose(); f.sp.material.dispose(); floats.splice(i, 1); }
    }
    pinBoxes.length = 0;
  }

  // ---------- v1.3 animations: nothing in the world pops in or out ----------
  // show(o, on) is o.visible = on, animated: things grow in and shrink or fade out in a few 50 ms steps, the same
  // stepped snap as the UI's steps() easing (pixel art only: sprites and models pop and rise in 50 ms steps; rings, soft shadows, lines, glows
  // and ground fades are smooth things and ease continuously every frame instead). appear(o) / vanish(o, done) do it for things added or removed (done runs
  // after the out-animation: remove and dispose there). swapArt pops a sprite when its art changes (a growth stage).
  // A tween only touches scale, opacity and visible and always ends on the exact resting values, so a sprite rests at
  // its true pixel size (the pixel rule). Off until the first frame is drawn (a loaded farm is just there) and with
  // reduced motion. How a thing moves (o.userData.am, else by type): pop = sprites grow from small with a little
  // overshoot; rise = models grow up out of the ground (scale y); flat = rings and shadows on the ground;
  // fade = opacity only (lines, bars); xfade = a slower fade for ground pixels.
  const STEP = 50, CURVE = {   // [in, out] multipliers, one per step; the resting value comes after the last
    pop: [[0.45, 0.8, 1.12], [0.8, 0.5, 0.2]], rise: [[0.3, 0.7, 1.08], [0.7, 0.4, 0.15]], flat: [[0.5, 0.85, 1.08], [0.75, 0.45, 0.15]],
    fade: [[0.33, 0.66], [0.66, 0.33]], xfade: [[0.25, 0.5, 0.75], [0.75, 0.5, 0.25]], swap: [[0.8, 1.12]],
  };
  const anims = new Map();   // object -> {kind: in | out | swap, t0, mode, rest scale and opacity, done}
  let warm = false;
  const still = () => !warm || calmMQ.matches;
  const modeOf = o => o.userData.am || (o.isSprite ? 'pop' : o.isLine ? 'fade' : o.isMesh && o.rotation.x ? 'flat' : 'rise');
  function tween(o, kind, done) {
    const m = o.material && !Array.isArray(o.material) ? o.material : null;
    const a = anims.get(o) || {sx: o.scale.x, sy: o.scale.y, sz: o.scale.z, op: m ? m.opacity : 1, tr: m ? m.transparent : false, m};
    a.kind = kind; a.t0 = vt; a.mode = kind === 'swap' ? 'swap' : modeOf(o); a.done = done; anims.set(o, a);
  }
  function settle(o, a) {   // back to the resting values
    anims.delete(o);
    if (a.mode !== 'fade' && a.mode !== 'xfade') { const w = o.userData.w, h = o.userData.h || w; o.scale.set(w || a.sx, h || a.sy, a.sz); }
    if (a.m) { a.m.opacity = a.op; a.m.transparent = a.tr; }
  }
  function stepAnims(now) {
    for (const [o, a] of anims) {
      const c = CURVE[a.mode][a.kind === 'out' ? 1 : 0], sm = a.mode === 'fade' || a.mode === 'xfade' || a.mode === 'flat', i = sm ? Math.floor((now - a.t0) / (STEP * (a.mode === 'xfade' ? 1.6 : 1))) : Math.floor((now - a.t0) / STEP);
      if (i >= c.length || calmMQ.matches) { settle(o, a); if (a.kind === 'out') o.visible = false; if (a.done) a.done(); continue; }
      const m = a.mode, w = o.userData.w, sx = w || a.sx, sy = o.userData.h || w || a.sy;
      let f = c[i];
      if (m === 'fade' || m === 'xfade' || m === 'flat') {   // smooth things (rings, soft shadows, lines, ground pixels, glows) ease continuously every frame
        const p = (now - a.t0) / (STEP * c.length * (m === 'xfade' ? 1.6 : 1)), e = p * p * (3 - 2 * p);
        f = a.kind === 'out' ? (m === 'flat' ? 0.75 * (1 - e) : 1 - e) : (m === 'flat' ? 0.5 + 0.5 * backOut(p) : e);
      }
      if (m === 'pop' || m === 'swap' || m === 'flat') o.scale.set(sx * f, sy * f, a.sz);
      else if (m === 'rise') o.scale.set(a.sx, a.sy * f, a.sz);
      if (a.m && (m === 'fade' || m === 'xfade' || (a.kind === 'out' && m !== 'rise'))) { a.m.transparent = true; a.m.opacity = a.op * f; }
    }
  }
  function show(o, on, pop = true) {   // pop = false: shows at once (the caller animates it itself)
    const a = anims.get(o), going = !!a && a.kind === 'out';
    if (on) {
      if (o.visible && !going) return;
      o.visible = true;
      if (pop && !still()) tween(o, 'in'); else if (a) settle(o, a);
    } else {
      if (!o.visible || going) return;
      if (!still()) tween(o, 'out'); else { if (a) settle(o, a); o.visible = false; }
    }
  }
  function appear(o) { o.visible = false; show(o, true); }
  function vanish(o, done) {
    if (o.visible && !still()) { tween(o, 'out', done); return; }
    const a = anims.get(o); if (a) settle(o, a); o.visible = false; if (done) done();
  }
  function swapArt(sp, art, col, flip) {
    const k = sp.userData.key; setArt(sp, art, col, flip);
    if (k && k !== sp.userData.key && sp.visible && !anims.has(sp) && !still()) tween(sp, 'swap');
  }
  const unroot = o => { root.remove(o); if (o.material) o.material.dispose(); };

  // ground cells that change (tilled, back to grass, watered, dried out) change at once. The old crossfade laid an
  // unlit copy of the old pixels on top, which flashed bright (Binaya, 2026-11-28: "Get rid of that flashing").

  // ---------- new land grows into place (Binaya, 2026-11-29: "the land should grow from nothing as it moves into place; the trees and things on top should pop in afterwards") ----------
  // Bought land (or any chunk that calls landRise) does not just appear. For about a second the whole chunk (its ground, cliffs, roots and ivy: one rigid
  // body) grows from nothing about its own centre while it rises into place, the rows landing in a wave from the edge that touches your land. Only when it
  // has settled do its plants, trees, rocks and anything standing on it pop in, one by one in a quick wave across the chunk (each at most 0.3 s, from scale 0
  // to exactly 1). Ground, cliffs and ivy are moved by vertex position (the chunk's own temporary ground mesh plus the chunk's ranges in the merged island
  // meshes); the plants grow in the vegetation shader (see decoMaterial: a per-vertex foot point and start time), so no mesh is split or rebuilt.
  // It runs inside render(dt) (so the test clock drives it), costs nothing once it is over. Reduced motion: a short plain grow and fade, no overshoot, no dust.
  const LAND = {drop: 2.5, dur: 0.5, step: 0.04, grow: 0.9, end: 1.0, pop: 1.05, span: 0.6, jit: 0.15, dDur: 0.3};   // times in seconds
  const LAND_CALM = {drop: 0, dur: 0.01, step: 0, grow: 0.35, end: 0.4, pop: 0.45, span: 0.15, jit: 0.05, dDur: 0.25};
  const landAnims = [], landGrow = new Map(), baseP = new WeakMap(), DUST = ['#d8cfae', '#bfb48e', '#a87547'], SPARK = ['#fff3b0', '#ffd166', '#ffffff', '#7ed957'];
  const backOut = p => { const q = p - 1; return 1 + 2.2 * q * q * q + 1.2 * q * q; };   // ease-out-back, a small overshoot
  const smooth01 = p => p * p * (3 - 2 * p);
  const popEase = (p, over) => { if (p <= 0) return 0; if (p >= 1) return 1; const q = p - 1, c = 1.2 * over; return 1 + (1 + c) * q * q * q + c * q * q; };   // the shader's growth curve
  const cellOf = (v, o) => Math.max(0, Math.min(CS - 1, Math.floor(v - o)));
  const riseOff = (an, T, tx, tz) => -an.P.drop * (1 - backOut(Math.max(0, Math.min(1, (T - an.del[tx * CS + tz]) / an.P.dur))));   // the row's height below its place
  // when the plant standing in cell (tx, tz) of a rising chunk starts to grow (growClock seconds): a wave from the touching edge, a little jitter per cell
  const popAt = (g, tx, tz) => g.B + (g.dir === 0 ? tx : g.dir === 1 ? CS - 1 - tx : g.dir === 2 ? tz : CS - 1 - tz) / (CS - 1) * g.P.span + (hash(tx * 13 + g.cx * 7, tz * 17 + g.cz * 3) % 100) / 100 * g.P.jit;
  function stampGrow(geo, cx, cz) {   // a chunk's plant mesh: each vertex gets the start time of the cell its plant stands in (nothing happens when the chunk is not rising)
    const g = landGrow.get(cx + ',' + cz), a = geo.attributes.grow; if (!g || !a) return;
    const arr = a.array; for (let i = 0; i < arr.length; i += 3) arr[i + 2] = popAt(g, cellOf(arr[i], g.x0), cellOf(arr[i + 1], g.z0));
    a.needsUpdate = true;
  }
  // geometry vertices a..b in world space: grown about the chunk's centre by G, and the row's rise added (the offset scales with the chunk)
  function liftGeo(geo, a, b, an, T, G) {
    const pos = geo.attributes.position; if (!pos) return;
    const arr = pos.array; let base = baseP.get(geo);
    if (!base) { base = Float32Array.from(arr); baseP.set(geo, base); }
    const mx = an.x0 + CS / 2, mz = an.z0 + CS / 2;
    for (let i = a; i < b; i++) {
      const bx = base[i * 3], bz = base[i * 3 + 2];
      arr[i * 3] = mx + (bx - mx) * G; arr[i * 3 + 1] = (base[i * 3 + 1] + riseOff(an, T, cellOf(bx, an.x0), cellOf(bz, an.z0))) * G; arr[i * 3 + 2] = mz + (bz - mz) * G;
    }
    pos.needsUpdate = true;
  }
  function liftChunk(an, T) {
    const k = an.cx + ',' + an.cz, P = an.P, G = T >= P.grow ? 1 : smooth01(Math.max(0, T / P.grow)), mx = an.x0 + CS / 2, mz = an.z0 + CS / 2;
    const g = an.mesh.geometry, arr = g.attributes.position.array, gb = an.gb, yt = an.yt;
    for (let tx = 0; tx < CS; tx++) for (let tz = 0; tz < CS; tz++) {
      const t = tx * CS + tz, y = riseOff(an, T, tx, tz); yt[t] = y;
      for (let q = 0; q < 4; q++) { const i = (t * 4 + q) * 3; arr[i] = mx + (gb[i] - mx) * G; arr[i + 1] = y * G; arr[i + 2] = mz + (gb[i + 2] - mz) * G; }
    }
    g.attributes.position.needsUpdate = true;
    // side walls of every tile, as deep as the step down to the tile beside it: a row above its neighbour shows earth, not sky.
    // Landed tiles have no wall, so the real cliffs show the whole time.
    const sk = an.skirt.attributes.position.array, sb = an.sb, yAt = (tx, tz) => tx < 0 || tz < 0 || tx >= CS || tz >= CS ? null : yt[tx * CS + tz];
    for (let tx = 0; tx < CS; tx++) for (let tz = 0; tz < CS; tz++) {
      const t = tx * CS + tz, y = yt[t];
      [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dz], w) => {   // the wall order of landRise: north, east, south, west
        const yn = yAt(tx + dx, tz + dz), o = (t * 4 + w) * 12, lo = y - (yn === null ? 0 : Math.max(0, y - yn));
        for (let q = 0; q < 4; q++) { sk[o + q * 3] = mx + (sb[o + q * 3] - mx) * G; sk[o + q * 3 + 1] = (q === 0 || q === 1 ? lo : y) * G; sk[o + q * 3 + 2] = mz + (sb[o + q * 3 + 2] - mz) * G; }
      });
    }
    an.skirt.attributes.position.needsUpdate = true;
    for (const P2 of islandParts) { const r = P2.ranges.get(k); if (r) for (const [a, b] of r) liftGeo(P2.geo, a, b, an, T, G); }
  }
  const bldKey = b => Math.floor((b.x + b.fw / 2) / CS) + ',' + Math.floor((b.z + b.fd / 2) / CS);
  function popBld(v) {   // a building that stood on the rising land comes in with the plants
    if (!v.grp.parent) return;
    appear(v.grp); if (!still()) burst(v.at[0], 0.05, v.at[1], DUST, 8, {up: 1.2, spread: 1, life: 0.45});
  }
  function landHold(k, v, b) {   // a building view made while its chunk is rising waits for the pop-in wave; false = nothing to wait for
    const g = landGrow.get(k); if (!g) return false;
    v.grp.visible = false; g.bld.push({v, t: popAt(g, cellOf(b.x + b.fw / 2, g.x0), cellOf(b.z + b.fd / 2, g.z0))}); return true;
  }
  function landRise(s, cx, cz, sound) {
    if (!warm) return;
    curS = s; const k = cx + ',' + cz, c = chunkV.get(k); if (!c || landAnims.some(a => a.c === c)) return;
    const calm = calmMQ.matches, P = calm ? LAND_CALM : LAND, x0 = cx * CS, z0 = cz * CS;
    const dir = Math.max(0, [[-1, 0], [1, 0], [0, -1], [0, 1]].findIndex(([dx, dz]) => ownedKeys(s).includes((cx + dx) + ',' + (cz + dz))));   // the edge the wave starts at
    const gr = {cx, cz, x0, z0, dir, P, B: growClock + P.pop, bld: [], lip: false}; gr.end = gr.B + P.span + P.jit + P.dDur + 0.05; landGrow.set(k, gr);
    growDur.value = P.dDur; growOver.value = calm ? 0 : 1;
    featWas.delete(k); featDirty.add(k); syncFeatures(s);   // this chunk's trees and rocks are built now (with no per-cell grow-in); the pop-in holds them back until the land has settled
    const fv = featV.get(k);
    if (c.deco) stampGrow(c.deco.geometry, cx, cz);
    if (fv && fv.cards) stampGrow(fv.cards.geometry, cx, cz);
    for (const b of s.buildings) { const v = bldV.get(b.id); if (v && bldKey(b) === k) landHold(k, v, b); }
    const g = new THREE.BufferGeometry(), pos = new Float32Array(CS * CS * 12), uv = new Float32Array(CS * CS * 8), idx = [];
    const depth = (tx, tz) => dir === 0 ? tx : dir === 1 ? CS - 1 - tx : dir === 2 ? tz : CS - 1 - tz;
    const del = new Float32Array(CS * CS);
    for (let tx = 0; tx < CS; tx++) for (let tz = 0; tz < CS; tz++) {
      const t = tx * CS + tz, i = t * 4; del[t] = depth(tx, tz) * P.step + (hash(tx * 7 + cx * 31, tz * 5 + cz * 17) % 100) / 100 * P.step;
      [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([a, b], q) => { pos.set([x0 + tx + a, 0, z0 + tz + b], (i + q) * 3); uv.set([(tx + a) / CS, 1 - (tz + b) / CS], (i + q) * 2); });
      idx.push(i, i + 3, i + 2, i, i + 2, i + 1);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    // the same ground shader as the chunk (meadow zones, woods tint, contact shade, cloud shadows), so nothing changes when the
    // chunk's own mesh takes over at the end (Binaya, 2026-11-28: it "doesn't look right for a little bit then snaps")
    const mesh = new THREE.Mesh(g, groundMaterial(c.t, c.occ, c.landT, new THREE.Vector2(x0 - 1, z0 - 1))); mesh.frustumCulled = false; root.add(mesh);
    c.mesh.visible = false;
    const sp = new Float32Array(CS * CS * 48), su = new Float32Array(CS * CS * 32), si = [], e = 0.003;
    for (let tx = 0; tx < CS; tx++) for (let tz = 0; tz < CS; tz++) {
      const X = x0 + tx, Z = z0 + tz;
      [[X, Z + e, X + 1, Z + e], [X + 1 - e, Z, X + 1 - e, Z + 1], [X + 1, Z + 1 - e, X, Z + 1 - e], [X + e, Z + 1, X + e, Z]].forEach(([ax, az, bx, bz], w) => {
        const j = ((tx * CS + tz) * 4 + w) * 4;
        sp.set([ax, 0, az, bx, 0, bz, bx, 0, bz, ax, 0, az], j * 3);
        su.set([(ax + az) / 8, 0, (bx + bz) / 8, 0, (bx + bz) / 8, 4, (ax + az) / 8, 4], j * 2);
        si.push(j, j + 1, j + 2, j, j + 2, j + 3);
      });
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('uv', new THREE.BufferAttribute(su, 2)); sg.setIndex(si);
    const stex = layerTex(1); stex.wrapT = THREE.RepeatWrapping;
    const skirt = new THREE.Mesh(sg, aaMat(new THREE.MeshBasicMaterial({map: stex, side: THREE.DoubleSide}))); skirt.frustumCulled = false; root.add(skirt);
    const an = {cx, cz, x0, z0, c, mesh, skirt: sg, skirtMesh: skirt, del, P, gb: Float32Array.from(pos), sb: Float32Array.from(sp), yt: new Float32Array(CS * CS), t: 0, cues: []};
    if (!calm) {
      for (let d = 0; d < CS; d += 2) {   // dust and a rising pluck where a row lands (one tile per row, every other row)
        const along = hash(d * 13 + cx, d * 7 + cz) % CS, tx = dir < 2 ? (dir === 0 ? d : CS - 1 - d) : along, tz = dir < 2 ? along : (dir === 2 ? d : CS - 1 - d);
        an.cues.push({t: del[tx * CS + tz] + P.dur * 0.75, f: () => { burst(x0 + tx + 0.5, 0.05, z0 + tz + 0.5, DUST, 3, {up: 0.9, spread: 0.5, life: 0.4, grav: 3}); if (sound) sound('plant', 0.5, 0.8 + d * 0.06); }});
      }
      an.cues.sort((a, b) => a.t - b.t);
      an.cues.push({t: P.grow, f: () => { burst(x0 + CS / 2, 0.3, z0 + CS / 2, SPARK, 14, {up: 2.4, spread: 2.2, life: 0.8, grav: 4}); if (sound) { sound('place', 0.9, 0.7); sound('coin', 0.8, 1.3); } }});
    }
    landAnims.push(an); liftChunk(an, 0);
  }
  function stepLand(dt) {
    for (let i = landAnims.length - 1; i >= 0; i--) {
      const an = landAnims[i]; an.t += dt;
      while (an.cues.length && an.cues[0].t <= an.t) an.cues.shift().f();
      const done = an.t >= an.P.end; liftChunk(an, done ? Infinity : an.t);
      if (done) { root.remove(an.mesh, an.skirtMesh); an.skirt.dispose(); an.skirtMesh.material.map.dispose(); an.skirtMesh.material.dispose(); an.mesh.geometry.dispose(); an.mesh.material.dispose(); an.c.mesh.visible = true; landAnims.splice(i, 1); }
    }
    // the pop-in phase: plants grow in the shader; the soft shadows (one merged mesh of quads), the soil edge and any building follow the same clock
    for (const [k, g] of landGrow) {
      const c = chunkV.get(k), fv = featV.get(k), over = g.P === LAND ? 1 : 0;
      if (c && c.lip) { if (growClock < g.B) c.lip.visible = false; else if (!g.lip) { g.lip = true; appear(c.lip); } }
      if (fv && fv.sh) {
        const ctr = fv.sh.userData.ctr, arr = fv.sh.geometry.attributes.position.array, fin = growClock >= g.end;
        for (let i = 0; i < ctr.length; i += 5) {
          const f = fin ? 1 : popEase((growClock - popAt(g, ctr[i + 3] - g.x0, ctr[i + 4] - g.z0)) / g.P.dDur, over), r = ctr[i + 2] * f, cx = ctr[i], cz = ctr[i + 1], o = i / 5 * 12;
          arr[o] = cx - r; arr[o + 2] = cz - r; arr[o + 3] = cx + r; arr[o + 5] = cz - r; arr[o + 6] = cx + r; arr[o + 8] = cz + r; arr[o + 9] = cx - r; arr[o + 11] = cz + r;
        }
        fv.sh.geometry.attributes.position.needsUpdate = true;
      }
      for (let j = g.bld.length - 1; j >= 0; j--) if (growClock >= g.bld[j].t) { popBld(g.bld[j].v); g.bld.splice(j, 1); }
      if (growClock >= g.end && !g.bld.length && !landAnims.some(a => a.c === c)) landGrow.delete(k);
    }
  }

  // ---------- camera ----------
  let started = false, farCam = false;
  // How far the camera may zoom out grows with the owned land (Binaya, 2026-11-28): ZOOM.base frames one chunk plus a margin,
  // each extra chunk of the land's longer side adds ZOOM.step, and ZOOM.cap is the one hard limit. Narrow screens get the same factor
  // as HOME. cam.dist is clamped at once, view.dist follows it smoothly, so a bigger or smaller limit never jumps the picture.
  let narrowK = 1;
  const ZOOM = {base: 36, step: 9, cap: 100};
  const maxDist = () => Math.min(ZOOM.cap, (ZOOM.base + ZOOM.step * (Math.max(lim[2] - lim[0], lim[3] - lim[1]) / CS - 1)) * narrowK);
  // the readable layer's scale: one UI pixel = window.uiPxDev device pixels, as drawing-buffer pixels (the buffer may be a lower ratio than the screen); read every frame (the UI size can change)
  function updScreen() {
    const dpr = window.devicePixelRatio || 1, pr = renderer.getPixelRatio(), dev = window.uiPxDev || Math.max(1, Math.round(2 * dpr));
    SCR.px.value = Math.max(1, Math.round(dev * pr / dpr)); renderer.getDrawingBufferSize(SCR.size.value);
    farCam = canvas.clientHeight > 0 && PX / perPx() * dpr < FAR_PX;
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1, pr = gfxRatio(GQ().prCap, dpr);
    if (pr !== renderer.getPixelRatio()) renderer.setPixelRatio(pr);
    canvas.style.imageRendering = pr < dpr - 1e-3 ? 'pixelated' : '';   // a lower ratio is shown magnified by a whole number: square pixels, no blur
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); updScreen();
    narrowK = 1 / Math.min(1, camera.aspect * 1.2);
    HOME.dist = Math.min(60, 26 * narrowK, maxDist());   // narrow screens start further back
    if (!started) { cam.dist = view.dist = HOME.dist; started = true; }
  }
  const clampCam = () => {
    cam.x = Math.max(lim[0] - 2, Math.min(lim[2] + 2, cam.x)); cam.z = Math.max(lim[1] - 2, Math.min(lim[3] + 2, cam.z));
    cam.pitch = Math.max(25, Math.min(85, cam.pitch)); cam.dist = Math.max(6, Math.min(maxDist(), cam.dist));
  };
  // world units per screen px at the point the camera looks at
  const perPx = () => 2 * view.dist * Math.tan(camera.fov * Math.PI / 360) / canvas.clientHeight;
  function panBy(dx, dy) {   // screen px: the ground under the pointer follows it
    const y = cam.yaw * Math.PI / 180, k = perPx(), sp = 1 / Math.max(0.4, Math.sin(cam.pitch * Math.PI / 180));
    const wx = -(dx * Math.cos(y) + dy * sp * Math.sin(y)) * k, wz = -(-dx * Math.sin(y) + dy * sp * Math.cos(y)) * k;
    cam.x += wx; cam.z += wz; clampCam(); return [wx, wz];
  }
  const keys = {};
  // Cinematic orbit (title menu, and the Settings option in play). The yaw target (cam.yaw) advances at a steady rate while
  // k (0..1, eased in) says how much of it applies; the slow pitch / zoom sine is a pure offset on the drawn view, weighted by ko.
  // Time comes only from the frame dt. Any camera input sets idle = 0; in play the orbit resumes after CINE.idleS seconds with no input.
  const CINE = {rate: 360 / 105, idleS: 90};   // idleS 90 (Binaya, 2026-11-28: "after a longer wait"; was 20)   // degrees per second (one turn in 105 s)
  const cine = {mode: null, idle: 0, k: 0, ko: 0, t: 0, enter: false, ret: 0};
  function stepCine(dt) {
    const calm = calmMQ.matches, active = !!cine.mode && (cine.mode === 'title' || cine.idle >= CINE.idleS);
    cine.idle += dt;
    if (cine.ret > 0) cine.ret -= dt;
    if (cine.mode === 'title' && cine.enter) {   // aim at the middle of the owned land, a little further back so the menu can sit over it
      cine.enter = false;
      cam.x = (lim[0] + lim[2]) / 2; cam.z = (lim[1] + lim[3]) / 2; cam.pitch = 52; cam.dist = Math.min(maxDist(), HOME.dist * 1.15); vel.x = vel.z = 0;
      if (!warm) { view.x = cam.x; view.z = cam.z; view.pitch = cam.pitch; view.dist = cam.dist; }
    }
    cine.k = active ? cine.k + (1 - cine.k) * damp(1.2, dt) : 0;   // eases in; stops at once on input
    cine.ko += ((active ? 1 : 0) - cine.ko) * damp(active ? 1 : 3, dt);
    if (active) { cine.t += dt; cam.yaw += CINE.rate * (calm ? 0.5 : 1) * cine.k * dt; }
  }
  function stepCam(dt) {
    stepCine(dt);
    // held keys move smoothly, and a pan keeps gliding a moment after you let go
    let fx = 0, fz = 0;
    if (keys.w || keys.arrowup) fz -= 1; if (keys.s || keys.arrowdown) fz += 1; if (keys.a || keys.arrowleft) fx -= 1; if (keys.d || keys.arrowright) fx += 1;
    if (fx || fz) cine.idle = 0;
    if (fx || fz) { const y = cam.yaw * Math.PI / 180, m = 0.45 * cam.dist * dt; cam.x += (fx * Math.cos(y) + fz * Math.sin(y)) * m; cam.z += (-fx * Math.sin(y) + fz * Math.cos(y)) * m; }
    if (!dragging) { cam.x += vel.x * dt; cam.z += vel.z * dt; const f = Math.exp(-5 * dt); vel.x *= f; vel.z *= f; }
    clampCam();
    const slow = cine.ret > 0, a = damp(slow ? 5 : 14, dt), r = damp(slow ? 4.5 : 10, dt);   // slow: the glide back to the play view after the title
    view.x += (cam.x - view.x) * a; view.z += (cam.z - view.z) * a;
    view.yaw += (cam.yaw - view.yaw) * r; view.pitch += (cam.pitch - view.pitch) * r;
    view.dist *= Math.pow(cam.dist / view.dist, r);
    const calm = calmMQ.matches, sw = calm ? 0 : cine.ko;   // the filmed sway: pitch and zoom drift on slow, unequal periods
    const dPitch = sw * 3 * Math.sin(cine.t * 2 * Math.PI / 37), dDist = Math.exp(sw * 0.05 * Math.sin(cine.t * 2 * Math.PI / 53 + 1));
    const y = view.yaw * Math.PI / 180, p = (view.pitch + dPitch) * Math.PI / 180, dd = view.dist * dDist;
    camera.position.set(view.x + Math.sin(y) * Math.cos(p) * dd, Math.sin(p) * dd, view.z + Math.cos(y) * Math.cos(p) * dd);
    camera.lookAt(view.x, 0, view.z); camera.updateMatrixWorld();   // so camUp / camRight (read by the sprite syncs) are this frame's, not last frame's
  }
  let dragging = false, lastPan = [0, 0, 0];
  const ray = new THREE.Raycaster(), mv = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  const fpV = new THREE.Vector3();
  function featHit(nx, ny) {   // the nearest tree or rock sprite under the pointer (NDC), or null
    camera.updateMatrixWorld(); let best = null;
    for (const v of featV.values()) for (const h of v.hits) {
      fpV.set(h.x, 0, h.z).applyMatrix4(camera.matrixWorldInverse); const d = -fpV.z; if (d < 0.2 || (best && d >= best.d)) continue;
      const k = 1 / (d * sTan), fy = fpV.y * k;   // k: NDC height of one world unit at this depth; fy: the feet
      if (Math.abs(nx - fpV.x * k / camera.aspect) <= h.w / 2 * k / camera.aspect && ny >= fy - 0.01 && ny <= fy + h.h * k) best = {d, tx: h.tx, tz: h.tz};
    }
    return best;
  }
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    mv.set((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(mv, camera);
    const ah = ray.intersectObjects([...agV.values()].filter(v => v.sp.visible).map(v => v.sp))[0];
    const ch = ray.intersectObjects([...critV.values()].map(v => v.sp))[0];
    const bh = ray.intersectObjects([...bldV.values()].map(v => v.model), true)[0];
    const onGround = ray.ray.intersectPlane(plane, hit), pt = onGround ? {x: hit.x, z: hit.z} : null;
    let tile = onGround ? {x: Math.floor(hit.x), z: Math.floor(hit.z)} : null;
    // a tree or rock in front of the ground: its own cell. The sprite stands up in view space, so its box is tested on the screen.
    const fh = featHit(mv.x, mv.y);
    if (fh && (!bh || fh.d < bh.distance)) tile = {x: fh.tx, z: fh.tz};
    // the nearer of a pet and a building wins; a roof in front of the ground hides the cell behind it
    const agent = ah && (!bh || ah.distance <= bh.distance + 0.3) ? ah.object.userData.agent : null;
    return {agent, building: !agent && bh ? bh.object.userData.bld : null, tile, pt, critter: ch ? ch.object.userData.critter : null};
  }

  function ghWarm() {   // one tiny mesh for each greenhouse material (the same instances the shell uses), made only to compile their programs
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)); g.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
    g.setAttribute('aN', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('aUV', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)); g.setIndex([0, 1, 2]);
    return [GH_WOOD_MAT, GH_GLASS_MAT, ghLawnMesh().material].map(m => { const o = new THREE.Mesh(g.clone(), m); o.frustumCulled = false; return o; });
  }
  let warmKeep = null;
  {   // compile the crop fx program now, so the first graded crop does not hitch (a shader that compiles in play is a bug)
    const w = makeSprite(['crops8', 8, 3, 0]), plain = w.material; w.material = cropFxMat(plain, 0); root.add(w);
    const w2 = makeSprite(['crops8', 8, 3, 0], undefined, false, PX, true); root.add(w2);   // the plain swaying crop program
    const w3 = makeSprite(['crops8', 8, 3, 0], undefined, true, UI), w4 = barSprite(0xffffff, 1), w5 = makeText('A');   // the readable layer's programs (with and without a texture)
    // every other program the game draws with: the plain textured sprite (pot fire, firefly, crops), the untextured particle (a burst, a bee),
    // the additive glows (layers 2 and 3) and the night pass (its light-map texture stands in until the first night draws one)
    const w6 = makeSprite(['crops8', 8, 3, 0]), w7 = new THREE.Sprite(new THREE.SpriteMaterial({transparent: true, depthWrite: false})), w8 = makeGlow(1, WARM, 0, 0, 0, 2), w9 = makeGlow(1, WARM, 0, 0, 0, 3);
    root.add(w3, w4, w5, w6, w7); updScreen();
    const rt0 = new THREE.WebGLRenderTarget(4, 4, {depthBuffer: false}); tintMat.map = rt0.texture;
    const lightMs = [emitM, haloM, spillM, smokeM]; for (const m of lightMs) m.visible = true; if (renderer.initTexture) { renderer.initTexture(EA.tex); renderer.initTexture(EA.lut); }   // the warm-light batches' programs too (they first show at golden hour)
    const ghW = ghWarm(); root.add(...ghW);   // the greenhouse's wood, glass and lawn programs (the first ENTER must not compile anything)
    renderer.compile(scene, camera); root.remove(...ghW); for (const m of ghW) m.geometry.dispose(); renderer.compile(tintScene, tintCam); renderer.compile(flatScene, tintCam); tintMat.map = null; rt0.dispose(); for (const m of lightMs) m.visible = false;
    // The warm-up sprites leave the scene but their materials are NOT disposed: disposing a material releases its program (three frees a
    // program when its last material goes), which would throw the warm-up away. They stay referenced here for the whole session.
    warmKeep = [w, w2, w3, w4, w5, w6, w7, w8, w9]; root.remove(...warmKeep);
  }
  function applyGfx() {   // every tier switch lives here or in a GQ() read: pixel ratio (resize), light pass (drawNight), clouds, trails, particles (burst), stars (stepSky), cloud shadow (render)
    gfxTier = gfxPref === 'auto' ? (GFX_TIERS.indexOf(gfxCeil) < GFX_TIERS.indexOf(gfxDetected) ? gfxCeil : gfxDetected) : gfxPref;
    const G = GQ();
    const ti = G.cloudStride >= 4 ? 0 : G.cloudStride >= 2 ? 1 : 2; clouds.forEach(c => c.geometry.setDrawRange(0, c.userData.upTo[ti]));   // stride 4 / 2 / 1 = the first clouds of each layer (see the sort above)
    trailMesh.geometry.setDrawRange(0, G.trails * TR_S * 6);
    while (parts.length > G.parts) { const p = parts.pop(); if (p.fm) fadePool.push(p.fm); root.remove(p.sp); partPool.push(p.sp); }
    if (lightRT) { lightRT.dispose(); lightRT = null; lightKey = ''; }
    if (veg !== G.veg) { veg = G.veg; for (const [k, c] of chunkV) { c.decoDirty = true; featDirty.add(k); } islandKey = ''; }   // vegetation detail changed: build it again
    resize();
  }
  applyGfx();
  let vt = performance.now(), groundT = 0, clockLock = null, marksOn = true;   // view time (ms): advances by the frame dt the loop gives, never by the wall clock
  return {
    cam, camera, scene, renderer, resize, pick, clampCam, keys, maxDist,
    setCursor(t, ok, w = 1, d = 1) {
      cursor.visible = !!t; if (!t) return;
      cursor.scale.set(w, d, 1); cursor.position.set(t.x + w / 2, curS && isSoil(t.x, t.z) ? LIP + 0.01 : 0.02, t.z + d / 2);   // over a bed: above its raised edge cursor.material.color.set(ok ? 0xffffff : 0xff6b6b);
    },
    setHomeMark(b) {   // b: a building or null
      homeMark.visible = !!b; if (!b) return;
      const W = b.fw + 0.8, D = b.fd + 0.8; homeU.uSize.value.set(W, D); homeMark.scale.set(W, D, 1); homeMark.position.set(b.x + b.fw / 2, 0.04, b.z + b.fd / 2);
    },
    // a building in your hand: show it see-through on the cell it would go on
    setGhost(kind, t, ok, r = 0) {
      const on = !!(kind && t);
      areaGhost = on && (kind === 'kennel' || kind === 'nest') ? zoneRect(t) : null;   // the work area this spot would give
      const k = on ? kind + ok : '';
      if (k !== ghostKey) {
        ghostKey = k; if (ghost) { root.remove(ghost); disposeModel(ghost); ghost = null; }
        if (on) {
          const m = buildModel(kind); if (!m.children.length) m.add(fallbackSprite(kind)); setOpacity(m, 0.6, ok ? 0xffffff : 0xff7070); m.renderOrder = 3;
          ghost = new THREE.Group(); ghost.userData.m = m; ghost.add(m); root.add(ghost);
        }
      }
      if (ghost) { turnPivot(ghost, ghost.userData.m, kind, r); ghost.position.set(t.x + ghost.position.x, 0, t.z + ghost.position.z); }
    },
    get areaMeshes() { return (areaTint ? 1 : 0) + (areaLine ? 1 : 0); },
    setAreas(rects, all) { areaIn = {rects, all: !!all}; },   // rects: zone squares in chunks [cx0, cz0, cx1, cz1]; all: also mark the owned land outside every area
    setMoving(id) { movingId = id == null ? null : id; },
    showGrid(on) { gridOn = on; for (const c of chunkV.values()) show(c.grid, on); },
    plusAt, plusPos, plusOthers, setPlusHot, showPlus(on) { plusShown = !!on; },
    // world point -> css px on the page
    project(x, y, z) { const v = new THREE.Vector3(x, y, z).project(camera), r = canvas.getBoundingClientRect(); return {x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, ok: v.z < 1}; },
    // drags, in css px
    // cinematic orbit: mode 'title' | 'play' | null (main.js decides each frame); touch() = the player did something with the camera or a tool
    setCine(m) {
      m = m || null; if (m === cine.mode) return; const was = cine.mode; cine.mode = m;
      if (m === 'title') cine.enter = true;
      else if (was === 'title') { Object.assign(cam, HOME, {yaw: Math.round(view.yaw / 360) * 360}); vel.x = vel.z = 0; cine.ret = 1.2; cine.idle = 0; }   // glide back to the play view
      else if (m === 'play') cine.idle = CINE.idleS;
    },
    cineTouch() { cine.idle = 0; },
    get cine() { return {mode: cine.mode, idle: cine.idle, k: cine.k, ko: cine.ko}; },
    pan(dx, dy) { cine.idle = 0; const [wx, wz] = panBy(dx, dy), now = performance.now(), t = Math.max(8, now - lastPan[2]) / 1000; lastPan = [wx / t, wz / t, now]; },   // frame-pacing-ok: input speed, real time
    startDrag() { cine.idle = 0; dragging = true; vel.x = vel.z = 0; lastPan = [0, 0, performance.now()]; },   // frame-pacing-ok: input speed, real time
    endDrag() { dragging = false; if (performance.now() - lastPan[2] < 80) { vel.x = lastPan[0] * 0.6; vel.z = lastPan[1] * 0.6; } },   // frame-pacing-ok: input speed, real time
    orbit(dx, dy) { cine.idle = 0; cam.yaw -= dx * 0.35; cam.pitch += dy * 0.25; clampCam(); },
    zoomBy(f) { cine.idle = 0; cam.dist *= f; clampCam(); },
    reset() { cine.idle = 0; Object.assign(cam, HOME); if (cine.t > 0) cam.yaw = Math.round(view.yaw / 360) * 360; },   // nearest whole turn, so the orbit never spins back
    showMarks(on) { marksOn = on; },   // the hide-UI key: the readable layer (status markers, bars, world text) on or off
    setClock(sec) { clockLock = sec == null ? null : sec * 1000; if (clockLock !== null) vt = clockLock; },   // dev: freeze the view clock (wind, clouds, sway) at sec; null = run again
    focus(x, z) { cine.idle = 0; cam.x = x; cam.z = z; clampCam(); },
    // graphics tier: setGfx('auto' | 'low' | 'medium' | 'high', autoCeil) (autoCeil = the tier Auto stepped down to earlier); stepDown() lowers Auto by one tier
    setGfx(p, ceil) { gfxPref = p === 'low' || p === 'medium' || p === 'high' ? p : 'auto'; if (ceil !== undefined) gfxCeil = GFX[ceil] ? ceil : 'high'; applyGfx(); },
    stepDown() { if (gfxPref !== 'auto') return null; const i = GFX_TIERS.indexOf(gfxTier); if (i <= 0) return null; gfxCeil = gfxTier = GFX_TIERS[i - 1]; applyGfx(); return gfxTier; },
    get gfxCap() { return GQ().cap; },
    get gfx() { const G = GQ(); return {pref: gfxPref, tier: gfxTier, detected: gfxDetected, cap: G.cap, light: G.light, pixelRatio: renderer.getPixelRatio(), parts: G.parts, clouds: clouds.reduce((n, c) => n + c.userData.counts[G.cloudStride >= 4 ? 0 : G.cloudStride >= 2 ? 1 : 2], 0), trails: G.trails}; },
    setNight(on) { nightOn = on; }, get night() { return nightK; }, get drawCalls() { return renderer.info.render.calls; }, get triangles() { return renderer.info.render.triangles; },
    get bees() { return {all: beeAct.length, out: beeGeo.drawRange.count / 6}; },   // dev: ambient bees in use / drawn now
    // where a critter is drawn right now (its sprite glides between the spots the model gives)
    // the readable markers placed last frame, in css px of the canvas (dev: for crops and checks)
    get markerBoxes() { const u = SCR.px.value, pr = renderer.getPixelRatio(); return dcPlaced.filter(Boolean).map(b => ({kind: b.kind, x0: b.x0 * u / pr, x1: b.x1 * u / pr, y0: (SCR.size.value.y - b.y1 * u) / pr, y1: (SCR.size.value.y - b.y0 * u) / pr})); },
    get scene3() { return scene; }, get texKeys() { return [...texCache.keys()]; },   // dev: the three.js scene (leak checks)
    get mem() { let n = 0; scene.traverse(() => n++); return {...renderer.info.memory, objs: n}; },   // dev: live geometries, textures and scene objects (leak checks)
    get programs() { return renderer.info.programs.length; },   // dev: compiled shader programs (must stay flat in play)
    get gl() { return renderer.getContext(); },
    get programList() { return renderer.info.programs.map(p => p.name + ' ' + p.cacheKey.length); },
    get artPx() { return PX / perPx() * (window.devicePixelRatio || 1); },   // device px per world art pixel at the camera target (the far-camera rule hides minor pop-ups under FAR_PX)
    critterAt(id) { const v = critV.get(id); return v ? {x: v.x, z: v.z} : null; },
    redrawGround, landRise, get landBusy() { return landAnims.length; },
    setPlace, get place() { return place; },
    render(s, selected, draw = true, dt = 0) {
      if (clockLock === null) vt += dt * 1000; growClock += dt; growU.value = growClock; const now = vt; decoU.time.value = now / 1000; homeU.uT.value = now / 1000; groundU.time.value = now / 1000;
      for (const e of s.events) onEvent(s, e);
      curS = s; lim = place === 'gh' ? ghBounds(s) : bounds(s); landRefresh(s); updScreen();
      scene.fog.near = view.dist * HAZE.k0; scene.fog.far = view.dist * HAZE.k1;
      stepCam(dt); stepActive(s);   // the camera first: what is in view decides which chunks have views
      markEvents(s.events); sweep(); flushGround(); syncFeatures(s, now);
      s.events.length = 0; renderer.info.reset();
      syncSale(s); syncIsland(s); syncAreas(s); syncGhShell(s); syncSky(s, now, dt); stepPlus();
      spriteTilt.value = Math.tan(view.pitch * Math.PI / 180);      nightK = nightOn ? nightness(s.time) : 0; stepSky(nightK, now, nightOn ? (s.time % DAY) / DAY : 0.25); stepWind(now); lightK = Math.max(sstep(0.3, 0.9, sGold), sstep(0, 0.55, nightK)); groundU.cloud.value = calmMQ.matches || !GQ().cloudShadow || place === 'gh' ? 0 : Math.max(0, 1 - nightK * 1.6);
      {   // the haze is the sky's top colour; the night multiply darkens the drawing, so the haze starts brighter by the same factor and lands on the sky
        tintFor(nightK); const c = skyEl ? rgbs : SKY.day[0], n = nightK > 0.002;
        scene.fog.color.setRGB(Math.min(1, c[0] / 255 / (n ? sky.r : 1)), Math.min(1, c[1] / 255 / (n ? sky.g : 1)), Math.min(1, c[2] / 255 / (n ? sky.b : 1)));
      }
      syncTiles(s, now); syncBuildings(s, now, dt); stepLights(s, now); syncEggs(s, now); syncAgents(s, now, selected); syncCritters(s, now, dt); stepBees(s, now, dt); stepMarks(now); declutter(); stepFloats(dt); stepParts(dt); stepAnims(now); stepLand(dt); warm = true;
      if (!draw) return;   // test mode steps many frames and draws only the last
      renderer.autoClear = false;
      renderer.clear();
      camera.layers.set(0); renderer.render(scene, camera);
      if (nightK > 0.002 || sGold > 0.01) drawNight();
      if (marksOn) { camera.layers.set(1); renderer.render(scene, camera); camera.layers.set(0); }
    },
  };
}

// HUD icon: the cell with a 1 px outline, at a whole-number scale, sized in CSS px so it stays crisp
// THE PIXEL RULE (UI): every icon draws at UI_PX CSS px per art pixel, whatever its cell size, with a 1 art pixel
// outline. `cssPx` is ignored (kept so old calls still work): an 8x8 icon is always 20 CSS px, a 16x16 one 36.
export const UI_PX = 2;
// k: one art pixel is k UI pixels wide (1 = a normal icon; 2 = a hero icon, such as a picture in the Guide). Always a whole number.
export function iconCanvas(art, cssPx, outline = true, k = 1) {
  const dpr = window.devicePixelRatio || 1, cell = art[1], up = (window.uiPxDev || Math.max(1, Math.round(UI_PX * dpr))) * k;   // device px per art px = k UI pixels
  const src = cellCanvas(art[0], cell, art[2], art[3], false, up, outline, up, false);   // cellCanvas caches by `up`, so a new uiPxDev builds new canvases
  const ch = cellH(art[0], cell), c = document.createElement('canvas'); c.width = (cell + 2) * up; c.height = (ch + 2) * up;   // a tall sheet (tall plants, orchard plants) is taller than wide
  c.getContext('2d').drawImage(src, up, up, c.width, c.height, 0, 0, c.width, c.height);
  c.style.width = ((cell + 2) * UI_PX * k) + 'px'; c.style.height = ((ch + 2) * UI_PX * k) + 'px'; c.style.imageRendering = 'pixelated'; return c;
}


