// Battle arena (Sky Routes, phase 1): a small 3D islet with the battlers on it. It has its OWN scene and camera and is drawn
// INSTEAD of the farm scene while a battle is open (battle-ui.js calls update/render from the main loop), on the farm's renderer.
// Rules it follows: Rule 1 (battlers are world sprites at PX = 1/8 cell: a 16x16 sprite is 2 cells wide, the Keeper's 32x32 is 4;
// never scaled), frame clock dt for every motion, smoothing with 1 - exp(-k * dt), every material and texture made when the battle
// opens (one compile + one render), so nothing compiles or uploads in the middle of a fight.
//
//   const arena = createArena(renderer);  await arena.ready;  arena.open(B);
//   arena.update(dt)  arena.render()  arena.close()
//   arena.lunge(id, toId, far)  hurt(id, fromId)  ko(id)  revive(id)  bounce(id)  setActive(id)     (what the battle events show)
//   arena.anchor(id) -> {x, y} of the head, arena.box(id) -> {x, y, w, h} of the sprite: both 0..1 of the canvas (the UI places things in %)
import {cellCanvas, loadSheets, aa} from './view.js';
import {buildFeatures} from './models.js';

const PX = 1 / 8;   // the world pixel (the same value as view.js PX: 1 art pixel = 1/8 of a grid cell)
const UP = 1;       // texture pixels per art pixel (as view.js)
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const hash = (x, z) => (Math.imul(x + 9001, 73856093) ^ Math.imul(z + 7001, 19349663)) >>> 0;

// sprite rows: battle16 rows 0-5 are our pets, 6-59 the creatures of Routes 1-8; battle32 rows 0-7 are the Keepers
export const ROW = {frog: 0, raccoon: 1, hedgehog: 2, snail: 3, mole: 4, beetle: 5, puffcap: 6, thornet: 7, pebblit: 8, dustmouse: 9,
  glimmoth: 10, sprigling: 11, snapvine: 12, dewdrop: 13, acornut: 14, crowlet: 15,
  shellbit: 16, puddlefin: 17, barnaclump: 18, geodette: 19, kelpkin: 20, pufferpod: 21, skipstone: 22, coralcap: 23,
  emberling: 24, cinderhog: 25, ashworm: 26, kilnbat: 27, magmite: 28, dunebug: 29, scorchroot: 30, flintkit: 31, sparrow: 32, salamander: 33,
  cumulet: 34, kiteray: 35, pixling: 36, glintfox: 37,
  windwisp: 38, swanlet: 39, gearling: 40, rivetcrab: 41, chiselark: 42, anvilump: 43, boltmite: 44,
  dandelo: 45, thistlet: 46, dewfawn: 47, gladewing: 48, clovert: 49,
  gloomoth: 50, gloamhound: 51, silkspinner: 52, hollowl: 53, glowgrub: 54, grubmaw: 55,
  tunnelpede: 56, umbermole: 57, rootwraith: 58, echobat: 59,
  mossback: 0, tideclam: 1, kilngolem: 2, cloudwhale: 3, ironclad: 4, ringqueen: 5, moonweaver: 6, rootmaw: 7};   // the Keepers are battle32 rows
const KEEPERS = ['mossback', 'tideclam', 'kilngolem', 'cloudwhale', 'ironclad', 'ringqueen', 'moonweaver', 'rootmaw'];
export const sheetOf = (kind, boss) => boss || KEEPERS.includes(kind) ? ['battle32', 32] : ['battle16', 16];
export const FRAME = {idleA: 0, idleB: 1, attack: 2, hurt: 3, ko: 4};

let sheetsP = null;
export const ready = () => sheetsP || (sheetsP = loadSheets(['battle16', 'battle32', 'battleui8']));

// where the battlers stand (world cells, x right, z toward the camera): allies near and low left, foes far and up right
const SLOTS = {ally: [[-2.2, 3.0], [-4.7, 1.6], [-7.2, 0.2]], foe: [[2.4, -1.2], [4.9, -2.6], [7.2, -4.0]]};
const BOSS = [4.4, -1.8];
// portrait phones: the battlers stand close together in two staggered rows (foes behind, pets in front) and the camera comes in, so they
// fill the free space between the foe plates and the command panel (no sprite is scaled: only the camera moves)
const SLOTS_P = {ally: [[-3.2, 3.6], [0, 2.4], [3.2, 3.6]], foe: [[-3.2, -2.0], [0, -3.2], [3.2, -2.0]]};
const BOSS_P = [0, -2.4];
const isPhone = aspect => aspect < 0.8;
const W = 16, D = 12;   // the islet's top, in cells

export function createArena(renderer) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, 0.5, 600);
  const size = new THREE.Vector2(), tmp = new THREE.Vector3();
  const root = new THREE.Group(); scene.add(root);
  const texs = [], mats = [], geos = [];
  const track = (o, list) => { list.push(o); return o; };
  const nearest = t => { t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return track(t, texs); };
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const T = {on: false, bs: new Map(), active: null, w: 0, h: 0, phase: 0, sky: null};

  // ---- ground textures, from the farm's own tile sheet (grass row 0 x 0-31, dry soil row 0 x 32-63) ----
  const tile = (g, col, x, y) => g.drawImage(cellCanvas('farmenv8', 8, col, 0, false, 1, false), 2, 2, 8, 8, x, y, 8, 8);
  function grassTexture() {
    const c = canvas(W * 8, D * 8), g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const h = hash(x, z); tile(g, h % 4, x * 8, z * 8);
      if (h % 4) {   // a 2-4 px mottle, a shade lighter or darker, like the farm's grass
        const bx = x * 8 + 1 + (h >>> 3) % 5, bz = z * 8 + 1 + (h >>> 6) % 5; g.fillStyle = (h >>> 9) % 5 < 3 ? 'rgba(20,50,20,0.16)' : 'rgba(255,255,170,0.14)';
        g.fillRect(bx, bz, 2, 1); g.fillRect(bx, bz + 1, 1 + (h >>> 12) % 2, 1);
      }
      if ((h >>> 14) % 5 === 0) { const bx = x * 8 + 1 + (h >>> 17) % 5, bz = z * 8 + 2 + (h >>> 20) % 5; g.fillStyle = 'rgba(25,60,25,0.5)'; g.fillRect(bx, bz, 1, 2); g.fillRect(bx + 2, bz, 1, 2); g.fillStyle = 'rgba(190,235,110,0.7)'; g.fillRect(bx + 1, bz - 1, 1, 1); }
    }
    return c;
  }
  // a worn patch of path under every battle spot (3 x 2 cells, ragged edge): where each one stands
  function paths(c, spots, pal) {
    const g = c.getContext('2d'), PATH = pal || ['#70583c', '#8c7150', '#9c8060', '#aa8f68'];
    for (const [sx, sz] of spots) {
      const cx = (sx + W / 2) * 8, cz = (sz + D / 2) * 8;
      for (let y = -12; y <= 12; y++) for (let x = -20; x <= 20; x++) {
        const d = (x * x) / 400 + (y * y) / 144; if (d > 1) continue;
        const px = Math.round(cx + x), pz = Math.round(cz + y), h = hash(px, pz);
        if (d > 0.7 && h % 3 === 0) continue;   // the ground bites in at the edge
        g.fillStyle = d > 0.85 ? PATH[0] : PATH[1 + (h >>> 4) % 3]; g.fillRect(px, pz, 1, 1);
      }
    }
  }
  function dirtTexture() {   // 32 x 32 px = 4 x 4 cells of the farm's soil tiles; repeats at exactly 8 px per cell
    const c = canvas(32, 32), g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) tile(g, 4 + hash(x + 3, z + 5) % 4, x * 8, z * 8);
    return c;
  }
  // ---- islet looks by route id (hollow = the grass look above). Textures are pixel art at 8 px per cell like the grass; the lava glow is a shader ----
  const fillPx = (g, c, x, y, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const noisy = (g, base, alts, hs) => {   // every pixel a base colour with a few lighter / darker specks
    for (let z = 0; z < D * 8; z++) for (let x = 0; x < W * 8; x++) { const h = hash(x + hs, z); fillPx(g, h % 9 === 0 ? alts[(h >>> 5) % alts.length] : base, x, z); }
  };
  function sandTexture() {   // pale dry sand, wet darker sand along the rim, shallow pools, shells and pebbles
    const c = canvas(W * 8, D * 8), g = c.getContext('2d'); noisy(g, '#e6d8a8', ['#efe3b8', '#d9c995', '#f3ead0'], 11);
    for (let z = 0; z < D * 8; z++) for (let x = 0; x < W * 8; x++) {   // the wet rim: 1-2 cells in, ragged
      const e = Math.min(x, z, W * 8 - 1 - x, D * 8 - 1 - z), h = hash(x, z + 77);
      if (e < 6 || (e < 12 && h % 3 === 0)) fillPx(g, e < 3 ? '#a8925c' : h % 2 ? '#c2ab74' : '#b9a26a', x, z);
    }
    for (const [cx, cz, w, d] of [[2, 2, 3, 2], [11, 3, 2, 2], [4, 8, 2, 2], [12, 8, 3, 2], [8, 1, 2, 1]]) {   // shallow water: a wet rim, blue inside, lighter ripples
      fillPx(g, '#b9a26a', cx * 8 - 2, cz * 8 - 2, w * 8 + 4, d * 8 + 4); fillPx(g, '#8c7a50', cx * 8 - 1, cz * 8 - 1, w * 8 + 2, d * 8 + 2);
      for (let z = 0; z < d * 8; z++) for (let x = 0; x < w * 8; x++) { const h = hash(x + cx * 8, z + cz * 8); fillPx(g, h % 11 === 0 ? '#bfe6f2' : z < 2 ? '#5aa6c8' : '#6fbbd8', cx * 8 + x, cz * 8 + z); }
    }
    for (let i = 0; i < 26; i++) {   // shells (white / pink, 3 x 2) and pebbles (grey, 2 x 1)
      const h = hash(i, 5), x = 8 + h % (W * 8 - 16), z = 8 + (h >>> 8) % (D * 8 - 16), shell = i % 3 !== 0;
      if (shell) { fillPx(g, i % 2 ? '#fbf3e6' : '#f2b9b0', x, z, 3, 2); fillPx(g, '#b98a78', x, z + 2, 3, 1); } else { fillPx(g, '#8a8f98', x, z, 2, 1); fillPx(g, '#6c7078', x, z + 1, 2, 1); }
    }
    return c;
  }
  function ashTexture() {   // dark ash-grey rock; the cracks are drawn by the glow shader on top
    const c = canvas(W * 8, D * 8), g = c.getContext('2d'); noisy(g, '#3c3a41', ['#47444c', '#322f36', '#54505a'], 23);
    for (let z = 0; z < D * 8; z++) for (let x = 0; x < W * 8; x++) { const e = Math.min(x, z, W * 8 - 1 - x, D * 8 - 1 - z); if (e < 4) fillPx(g, e < 2 ? '#1f1d24' : '#2a272e', x, z); }
    return c;
  }
  function sideTexture(base, alts, lines) {   // 32 x 32 px, repeats at 8 px per cell
    const c = canvas(32, 32), g = c.getContext('2d');
    for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) { const h = hash(x, z + 301); fillPx(g, h % 7 === 0 ? alts[(h >>> 4) % alts.length] : base, x, z); }
    for (const y of lines) fillPx(g, alts[0], 0, y, 32, 1);
    return c;
  }
  // Routes 4-8: each islet is one base colour with specks plus a few hand-placed marks (all 8 px per cell pixel art, rim darker like the others)
  const rimShade = (g, c1, c2) => { for (let z = 0; z < D * 8; z++) for (let x = 0; x < W * 8; x++) { const e = Math.min(x, z, W * 8 - 1 - x, D * 8 - 1 - z); if (e < 4) fillPx(g, e < 2 ? c1 : c2, x, z); } };
  function cloudTexture() {   // pale cloud-top: soft white puffs on blue-white, a blue shadow rim
    const c = canvas(W * 8, D * 8), g = c.getContext('2d'); noisy(g, '#dbe9f4', ['#e9f3fa', '#c9dcec', '#f6fbff'], 31);
    for (let i = 0; i < 14; i++) { const h = hash(i, 41), x = 6 + h % (W * 8 - 22), z = 6 + (h >>> 8) % (D * 8 - 18); fillPx(g, '#f6fbff', x, z, 10, 3); fillPx(g, '#f6fbff', x + 2, z - 2, 6, 2); fillPx(g, '#b9cfe2', x + 1, z + 3, 9, 1); }
    rimShade(g, '#9fb8d0', '#b9cfe2'); return c;
  }
  function foundryTexture() {   // riveted steel plates, 2 x 2 cells each, an orange-lit rim
    const c = canvas(W * 8, D * 8), g = c.getContext('2d'); noisy(g, '#5d636c', ['#6a7079', '#50565f', '#767d86'], 37);
    for (let z = 0; z < D * 8; z++) for (let x = 0; x < W * 8; x++) {
      if (x % 16 === 0 || z % 16 === 0) fillPx(g, '#3a3e45', x, z); else if (x % 16 === 1 || z % 16 === 1) fillPx(g, '#7e858e', x, z);
      if ((x % 16 === 3 || x % 16 === 12) && (z % 16 === 3 || z % 16 === 12)) fillPx(g, '#9aa1aa', x, z);
    }
    for (const [x, z] of [[40, 24], [88, 60], [20, 70]]) { fillPx(g, '#d36a2a', x, z, 8, 2); fillPx(g, '#f0a04a', x + 1, z, 5, 1); }   // soot and ember streaks
    rimShade(g, '#2a2d33', '#3a3e45'); return c;
  }
  function fairyTexture() {   // lush deep-green grass with pink and lilac flowers and a few toadstools
    const c = canvas(W * 8, D * 8), g = c.getContext('2d'); noisy(g, '#5a9a58', ['#4a8649', '#6bae66', '#7cc274'], 43);
    for (let i = 0; i < 34; i++) { const h = hash(i, 47), x = 5 + h % (W * 8 - 10), z = 5 + (h >>> 8) % (D * 8 - 10), cols = ['#f4a8cc', '#d9b8f2', '#fff0a8']; fillPx(g, cols[i % 3], x, z, 2, 1); fillPx(g, cols[i % 3], x, z + 1, 1, 1); fillPx(g, '#fff6d8', x + 1, z + 1, 1, 1); }
    for (const [x, z] of [[20, 20], [100, 24], [60, 76], [112, 70]]) { fillPx(g, '#e8d8c0', x + 1, z + 2, 2, 2); fillPx(g, '#d85a78', x - 1, z, 6, 2); fillPx(g, '#f6e8ee', x + 1, z, 1, 1); fillPx(g, '#f6e8ee', x + 3, z + 1, 1, 1); }
    rimShade(g, '#2f5a30', '#3d7040'); return c;
  }
  function nightTexture() {   // dark blue-green forest floor with fallen leaves and a few glowing spores
    const c = canvas(W * 8, D * 8), g = c.getContext('2d'); noisy(g, '#2b3a44', ['#223038', '#34464f', '#3a2f4a'], 53);
    for (let i = 0; i < 16; i++) { const h = hash(i, 59), x = 4 + h % (W * 8 - 8), z = 4 + (h >>> 8) % (D * 8 - 8); fillPx(g, '#46365a', x, z, 3, 2); fillPx(g, '#5a4672', x, z, 1, 1); }
    for (let i = 0; i < 12; i++) { const h = hash(i, 61), x = 6 + h % (W * 8 - 12), z = 6 + (h >>> 8) % (D * 8 - 12); fillPx(g, i % 2 ? '#7fe0c8' : '#c8a8ff', x, z); fillPx(g, i % 2 ? '#3a7a74' : '#6a5a9a', x + 1, z); fillPx(g, i % 2 ? '#3a7a74' : '#6a5a9a', x, z + 1); }
    rimShade(g, '#161e24', '#1f2a31'); return c;
  }
  function burrowTexture() {   // packed brown earth with pebbles, root lines and dark tunnel holes
    const c = canvas(W * 8, D * 8), g = c.getContext('2d'); noisy(g, '#6d4c32', ['#5c3f29', '#7d5a3c', '#8a6847'], 67);
    for (let i = 0; i < 22; i++) { const h = hash(i, 71), x = 5 + h % (W * 8 - 10), z = 5 + (h >>> 8) % (D * 8 - 10); fillPx(g, '#9a8a78', x, z, 2, 1); fillPx(g, '#6e6458', x, z + 1, 2, 1); }
    for (const [x, z, l] of [[10, 20, 14], [70, 40, 18], [30, 76, 12], [100, 70, 14]]) for (let k = 0; k < l; k++) { fillPx(g, '#a08050', x + k, z + (k >> 2), 1, 1); fillPx(g, '#4a3220', x + k, z + (k >> 2) + 1, 1, 1); }
    for (const [x, z] of [[24, 40], [92, 22], [60, 84]]) { fillPx(g, '#2a1a10', x, z, 8, 4); fillPx(g, '#1a1008', x + 1, z + 1, 6, 2); fillPx(g, '#8a6847', x, z - 1, 8, 1); }
    rimShade(g, '#3a2818', '#4a3220'); return c;
  }
  const LOOKS = {
    tidepool: {top: sandTexture, side: () => sideTexture('#b39b62', ['#9d8650', '#c4ad78'], [7, 20]), sky: ['#7cc4ea', '#b8e2ee', '#f3eed8'], paths: ['#a8925c', '#bfa874', '#c9b482', '#d3c08f']},
    ember: {top: ashTexture, side: () => sideTexture('#2b2930', ['#1e1c22', '#3a3740'], [9, 22]), sky: ['#4a3446', '#a85a48', '#e8a468'], paths: ['#2a272e', '#34313a', '#3c3a41', '#47444c'], lava: true},
    cloudtop: {top: cloudTexture, side: () => sideTexture('#c3d6e8', ['#aac2da', '#d8e6f2'], [8, 21]), sky: ['#4f9ae6', '#9ccdf4', '#f4f9ff'], paths: ['#b4c9de', '#c6d8ea', '#d2e2f0', '#e0ecf6']},
    foundry: {top: foundryTexture, side: () => sideTexture('#454a52', ['#363a41', '#565c65'], [9, 22]), sky: ['#2f2a2c', '#7a4a38', '#d88a48'], paths: ['#3a3e45', '#4a4f57', '#555b64', '#656c75']},
    fairyring: {top: fairyTexture, side: () => sideTexture('#6a5238', ['#574229', '#7c6244'], [8, 20]), sky: ['#9a7ad8', '#e0a8e0', '#fbe2ea'], trees: true, paths: ['#9a8660', '#b09a70', '#bca67c', '#c8b488']},
    nightwood: {top: nightTexture, side: () => sideTexture('#2a2c3a', ['#1f2130', '#383a4c'], [9, 22]), sky: ['#0e1430', '#242e58', '#4a5a86'], trees: true, paths: ['#3a3446', '#463f54', '#524a62', '#5e5670']},
    burrow: {top: burrowTexture, side: () => sideTexture('#4e3622', ['#3c2818', '#5f4630'], [7, 20]), sky: ['#2a2420', '#5a4636', '#8e6c4a'], paths: ['#4a3220', '#5a402a', '#664a30', '#745638']},
  };
  // the glow of the lava cracks: Voronoi cell edges, kept in patches, pulsing smoothly; additive, screen resolution (not stepped to the art grid)
  const LAVA_VS = 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const LAVA_FS = `varying vec2 vP; uniform float uT; uniform vec2 uHalf;
    vec2 h2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
    float h1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }
    void main() {
      vec2 p = vP * 0.62 + vec2(3.0, 7.0), ip = floor(p), fp = fract(p); float d1 = 9.0, d2 = 9.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); vec2 o = h2(ip + g); o = 0.5 + 0.42 * sin(uT * 0.25 + 6.2831 * o); float d = length(g + o - fp); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
      float edge = d2 - d1, w = fwidth(edge) + 0.0001;
      float line = 1.0 - smoothstep(0.010, 0.036 + w, edge), core = 1.0 - smoothstep(0.0, 0.010 + w, edge);
      float keep = smoothstep(0.58, 0.72, vn(vP * 0.42 + 5.0));
      float pulse = 0.72 + 0.28 * sin(uT * 1.4 + vn(vP * 0.6) * 9.0);
      vec2 q = abs(vP) / uHalf; float rim = 1.0 - smoothstep(0.82, 0.97, max(q.x, q.y));
      vec3 col = mix(vec3(0.95, 0.28, 0.04), vec3(1.0, 0.78, 0.32), core) * (line * 0.9) * keep * pulse * rim;
      gl_FragColor = vec4(col, 1.0);
    }`;
  function addLava() {
    const u = {uT: {value: 0}, uHalf: {value: new THREE.Vector2(W / 2, D / 2)}};
    const m = track(new THREE.ShaderMaterial({uniforms: u, vertexShader: LAVA_VS, fragmentShader: LAVA_FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false}), mats);
    const mesh = new THREE.Mesh(geo(new THREE.PlaneGeometry(W, D)), m); mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.02; mesh.renderOrder = 1; root.add(mesh); T.lava = u;
  }
  const mat = o => track(new THREE.MeshBasicMaterial(o), mats);
  const geo = g => track(g, geos);

  // ---- the islet: a grass top, dirt sides in stepped layers (one mesh of vertex-shaded quads, one top plane) ----
  function addIslet(x0, y0, z0, w, d, grass, dirtMap, dim = 1, layers) {
    const g = new THREE.Group(); g.position.set(x0, y0, z0); root.add(g);
    const top = new THREE.Mesh(geo(new THREE.PlaneGeometry(w, d)), mat({map: grass, color: new THREE.Color(dim, dim, dim)}));
    top.rotation.x = -Math.PI / 2; g.add(top);
    const pos = [], uv = [], col = [], idx = [];
    const SH = {s: 0.86, n: 0.7, e: 0.78, w: 0.62};
    let yT = 0;
    layers.forEach(([h, inset], li) => {
      const yB = yT - h, x0 = -w / 2 + inset, x1 = w / 2 - inset, z0 = -d / 2 + inset, z1 = d / 2 - inset;
      const quad = (dir, ax, az, bx, bz, u0, u1) => {
        const i = pos.length / 3, sh = SH[dir] * (1 - li * 0.06) * dim;
        pos.push(ax, yB, az, bx, yB, bz, bx, yT, bz, ax, yT, az); uv.push(u0, yB / 4, u1, yB / 4, u1, yT / 4, u0, yT / 4);
        for (let q = 0; q < 4; q++) col.push(sh, sh, sh);
        idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
      };
      quad('s', x0, z1, x1, z1, x0 / 4, x1 / 4); quad('n', x1, z0, x0, z0, -x1 / 4, -x0 / 4);
      quad('e', x1, z1, x1, z0, -z1 / 4, -z0 / 4); quad('w', x0, z0, x0, z1, z0 / 4, z1 / 4);
      yT = yB;
    });
    const bg = geo(new THREE.BufferGeometry());
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); bg.setIndex(idx);
    g.add(new THREE.Mesh(bg, mat({map: dirtMap, vertexColors: true})));
    return g;
  }

  function sky(st = ['#6fb6ea', '#a9d8f2', '#e6f3ee']) {   // a smooth vertical gradient behind everything (shader-free, drawn with the background)
    const c = canvas(2, 128), g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, st[0]); gr.addColorStop(0.55, st[1]); gr.addColorStop(1, st[2]); g.fillStyle = gr; g.fillRect(0, 0, 2, 128);
    const t = track(new THREE.CanvasTexture(c), texs); return t;
  }
  let shadowT = null;
  function shadowTex() {
    if (shadowT) return shadowT;
    const c = canvas(64, 64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return shadowT = track(new THREE.CanvasTexture(c), texs);
  }
  const frameCache = new Map();
  function frameTex(sheet, cell, f, row, flip) {
    const k = [sheet, f, row, flip].join();
    if (!frameCache.has(k)) frameCache.set(k, aa(new THREE.CanvasTexture(cellCanvas(sheet, cell, f, row, flip, UP, false))));   // aa: the sprite shader's anti-aliased nearest lookup (view.js)
    return frameCache.get(k);
  }

  // ---- open / close ----
  function open(B, route) {
    close();
    renderer.getSize(size); T.phone = isPhone(size.x / (size.y || 1));
    const SL = T.phone ? SLOTS_P : SLOTS, BS = T.phone ? BOSS_P : BOSS;
    const look = LOOKS[route] || null, spots = [...SL.ally, ...SL.foe, BS], grassC = look ? look.top() : grassTexture(); paths(grassC, spots, look && look.paths);
    const grass = nearest(new THREE.CanvasTexture(grassC)), dirt = nearest(new THREE.CanvasTexture(look ? look.side() : dirtTexture())); dirt.wrapS = dirt.wrapT = THREE.RepeatWrapping;
    T.sky = scene.background = sky(look ? look.sky : undefined); T.lava = null;
    addIslet(0, 0, 0, W, D, grass, dirt, 1, [[1.1, 0], [0.9, 0.9], [0.8, 2.0], [0.7, 3.4], [0.6, 4.8]]);
    // two small far islets (Sky Routes), hazy: the same grass and dirt, dimmed
    for (const [x, y, z, w, d] of [[-12, -2.5, -9, 6, 4], [13, -4, -12, 7, 4]]) addIslet(x, y, z, w, d, grass, dirt, 0.82, [[0.9, 0], [0.8, 0.8], [0.7, 1.8]]);
    // trees and rocks from the farm's own models, round the back and the sides of the islet (cells)
    if (look && look.lava) addLava();
    const props = buildFeatures(look && !look.trees ? [{k: 'rock', stage: 1, x: -2, z: -5, v: 'stone', j: 0}, {k: 'rock', stage: 0, x: 7, z: 3, j: 1}, {k: 'rock', stage: 0, x: -8, z: 4, j: 2}, {k: 'rock', stage: 1, x: 6, z: -5, v: 'stone', j: 3}] : [{k: 'tree', stage: 3, x: -8, z: -6, j: 0}, {k: 'tree', stage: 2, x: -5, z: -5, j: 1}, {k: 'tree', stage: 3, x: 6, z: -6, j: 2},
      {k: 'rock', stage: 1, x: -2, z: -5, v: 'stone', j: 0}, {k: 'rock', stage: 0, x: 7, z: 3, j: 1}, {k: 'rock', stage: 0, x: -8, z: 4, j: 2}, {k: 'tree', stage: 1, x: 3, z: -6, j: 1}]);
    props.position.set(0, 0, 0); root.add(props);
    props.traverse(o => { if (o.isMesh) { geos.push(o.geometry); mats.push(o.material); if (o.material.map) texs.push(o.material.map); } });
    // the battlers
    const shGeo = geo(new THREE.PlaneGeometry(1, 1));
    for (const a of B.actors) {
      const pet = a.side === 'ally', [sheet, cell] = sheetOf(a.kind, a.boss), row = ROW[a.kind] || 0;
      const slot = a.boss ? BS : (SL[a.side][a.idx] || SL[a.side][0]), flip = !pet;
      const frames = [0, 1, 2, 3, 4].map(f => frameTex(sheet, cell, f, row, flip));
      const sp = new THREE.Sprite(track(new THREE.SpriteMaterial({map: frames[0], transparent: true, alphaTest: 0.02, depthTest: false}), mats));
      const w = (cell + 4) * PX; sp.center.set(0.5, 2 / (cell + 4)); sp.scale.set(w, w, 1);
      const sh = new THREE.Mesh(shGeo, mat({map: shadowTex(), transparent: true, depthWrite: false})), ss = cell * PX * 0.8 * 0.95;
      sh.rotation.x = -Math.PI / 2; sh.scale.set(ss, ss * 0.75, 1); sh.renderOrder = 1; sh.position.set(slot[0], 0.02, slot[1]);
      root.add(sh, sp);
      T.bs.set(a.id, {id: a.id, pet, cell, frames, sp, sh, hx: slot[0], hz: slot[1], ox: 0, oz: 0, oy: 0, tx: 0, tz: 0, ph: (a.idx + (pet ? 0 : 3)) * 0.37,
        atk: 0, hurt: 0, bk: false, ko: a.hp <= 0, koT: 0, alpha: 1, bounce: 0, far: 1.4, dx: 0, dz: 0});
    }
    T.on = true; T.active = null; T.w = T.h = 0;
    fit(true); update(0);
    for (const b of T.bs.values()) b.frames.forEach(t => renderer.initTexture && renderer.initTexture(t));   // uploaded now, not at the first hit
    renderer.compile(scene, camera); render();   // every program is built and every texture is on the GPU before the first turn
  }
  function close() {
    T.on = false;
    for (const c of root.children.slice()) root.remove(c);
    for (const t of texs) t.dispose(); for (const m of mats) m.dispose(); for (const g of geos) g.dispose();
    texs.length = mats.length = geos.length = 0; T.bs.clear(); frameCache.clear(); shadowT = null; scene.background = null;
  }

  // ---- camera: a fixed side angle; the islet's width always fits (narrow phones go further back) ----
  function fit(force) {
    renderer.getSize(size); const w = size.x, h = size.y; if (!w || !h) return;
    if (!force && w === T.w && h === T.h) return; T.w = w; T.h = h;
    const aspect = w / h, ph = isPhone(aspect), tan = Math.tan(camera.fov * Math.PI / 360), dist = Math.max((ph ? 11.2 : 21) / aspect, 11.5) / (2 * tan), p = (ph ? 38 : 30) * Math.PI / 180;
    camera.aspect = aspect; camera.position.set(0, 0.6 + Math.sin(p) * dist, 0.8 + Math.cos(p) * dist); camera.lookAt(0, 0.6, 0.8);
    const shift = ph ? 0.055 : 0.03;   // phones: the arena sits in the part the panels leave free
    camera.setViewOffset(w, h, 0, shift * h, w, h); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  }

  // ---- what the battle shows ----
  const get = id => T.bs.get(id);
  function lunge(id, toId, far = 1.4) { const b = get(id), t = get(toId); if (!b) return; b.atk = 0.42; b.far = far; const dx = t ? t.hx - b.hx : b.pet ? 1 : -1, dz = t ? t.hz - b.hz : 0, n = Math.hypot(dx, dz) || 1; b.dx = dx / n; b.dz = dz / n; }
  function hurt(id, fromId) { const b = get(id), f = get(fromId); if (!b) return; b.hurt = 0.4; const dx = f ? b.hx - f.hx : b.pet ? -1 : 1, dz = f ? b.hz - f.hz : 0, n = Math.hypot(dx, dz) || 1; b.kx = dx / n; b.kz = dz / n; }
  function ko(id) { const b = get(id); if (b) { b.ko = true; b.koT = 0; } }
  function revive(id) { const b = get(id); if (b) { b.ko = false; b.alpha = 1; b.hurt = 0; } }
  function bounce(id) { const b = get(id); if (b) b.bounce = 0.35; }
  // the UI tells the arena what the engine says: KO (toppled, grey, stays so) and Broken (slumped in the hurt frame, until the shield regrows)
  function mark(id, isKo, isBk) { const b = get(id); if (!b) return; if (isKo && !b.ko) ko(id); else if (!isKo && b.ko) revive(id); b.bk = !!isBk && !isKo; }
  function hide(id, on) { const b = get(id); if (b) b.hid = !!on; }   // a burrowed foe: nearly gone until it comes up
  function setActive(id) { T.active = id; }

  function update(dt) {
    fit(false); T.phase += dt; if (T.lava) T.lava.uT.value = T.phase;
    for (const b of T.bs.values()) {
      b.ph += dt * 1.6; b.atk = Math.max(0, b.atk - dt); b.hurt = Math.max(0, b.hurt - dt); b.bounce = Math.max(0, b.bounce - dt); if (b.ko) b.koT += dt;
      // lunge toward the target for the first part of the beat, knock-back while hurt; both ease with 1 - exp(-k dt)
      let tx = 0, tz = 0, ty = 0;
      if (b.atk > 0.12) { tx = b.dx * b.far; tz = b.dz * b.far; }
      if (b.hurt > 0 && !b.ko) { tx += b.kx * 0.3; tz += b.kz * 0.3; }
      if (b.bounce > 0) ty = 0.35 * Math.sin((1 - b.bounce / 0.35) * Math.PI);
      else if (T.active === b.id && !b.ko) ty = 0.09 * (0.5 - 0.5 * Math.cos(T.phase * 6));   // the one whose turn it is hops a little
      const k = damp(18, dt); b.ox += (tx - b.ox) * k; b.oz += (tz - b.oz) * k; b.oy += (ty - b.oy) * damp(22, dt);
      const f = b.ko ? 4 : b.hurt > 0 || b.bk ? 3 : b.atk > 0.06 && b.atk < 0.34 ? 2 : Math.floor(b.ph) & 1;
      if (b.sp.material.map !== b.frames[f]) { b.sp.material.map = b.frames[f]; b.sp.material.needsUpdate = false; }
      // KO: belly up (a half turn keeps the pixels crisp) and grey; Broken: slumped and dull
      const m = b.sp.material, dim = b.ko ? 0.5 : b.bk ? 0.72 : 1, rot = b.ko ? Math.PI : 0;
      if (m.rotation !== rot) m.rotation = rot; if (b.dim !== dim) { b.dim = dim; m.color.setRGB(dim, dim, dim); }
      const lying = b.ko ? 1 : 0; if (b.lying !== lying) { b.lying = lying; b.sp.center.set(0.5, lying ? 0.5 : 2 / (b.cell + 4)); }   // KO: turns about its middle and lies on the ground
      // a beaten foe fades away; a hurt one blinks
      const fade = b.ko && !b.pet && b.koT > 0.5 ? 0 : b.hid ? 0.18 : 1; b.alpha += (fade - b.alpha) * damp(7, dt);
      b.sp.material.opacity = b.alpha * (b.hurt > 0 && !b.ko ? 0.55 + 0.45 * Math.cos(b.hurt * 50) ** 2 : 1);
      b.sh.material.opacity = b.alpha; b.sp.visible = b.sh.visible = b.alpha > 0.02;
      const x = b.hx + b.ox, z = b.hz + b.oz; b.sp.position.set(x, b.oy + (b.ko ? b.cell * PX * 0.3 : 0), z); b.sh.position.set(x, 0.02, z);
      b.sp.renderOrder = 10 + Math.round((z + 10) * 10);   // far ones first; sprites ignore depth, so this orders them
    }
  }
  function render() {
    if (!T.on) return;
    renderer.info.reset(); renderer.autoClear = false; renderer.clear(); renderer.render(scene, camera);
  }
  const norm = (x, y, z) => { tmp.set(x, y, z).project(camera); return {x: (tmp.x + 1) / 2, y: (1 - tmp.y) / 2}; };
  function anchor(id) { const b = get(id); if (!b) return null; return norm(b.hx + b.ox, b.oy + b.cell * PX * 0.85, b.hz + b.oz); }
  function box(id) {   // the sprite's body on screen (the content is about 12 px wide, 11 tall in a 16 cell)
    const b = get(id); if (!b) return null;
    const x = b.hx + b.ox, z = b.hz + b.oz, hw = b.cell * PX * 0.5, h = b.cell * PX * 0.8, f = norm(x, b.oy, z), t = norm(x, b.oy + h, z), l = norm(x - hw, b.oy, z), r = norm(x + hw, b.oy, z);
    return {x: l.x, y: t.y, w: r.x - l.x, h: f.y - t.y};
  }
  return {open, close, update, render, anchor, box, lunge, hurt, ko, revive, mark, bounce, hide, setActive, get on() { return T.on; }, ready,
    get calls() { return renderer.info.render.calls; }, get triangles() { return renderer.info.render.triangles; }};
}
