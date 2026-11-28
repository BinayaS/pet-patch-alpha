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
import {cellCanvas, loadSheets} from './view.js';
import {buildFeatures} from './models.js';

const PX = 1 / 8;   // the world pixel (the same value as view.js PX: 1 art pixel = 1/8 of a grid cell)
const UP = 5;       // texture pixels per art pixel (as view.js)
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const hash = (x, z) => (Math.imul(x + 9001, 73856093) ^ Math.imul(z + 7001, 19349663)) >>> 0;

// sprite rows: battle16 rows 0-5 are our pets, 6-15 the Route 1 creatures; battle32 row 0 is the Keeper
export const ROW = {frog: 0, raccoon: 1, hedgehog: 2, snail: 3, mole: 4, beetle: 5, puffcap: 6, thornet: 7, pebblit: 8, dustmouse: 9,
  glimmoth: 10, sprigling: 11, snapvine: 12, dewdrop: 13, acornut: 14, crowlet: 15, mossback: 0};
export const sheetOf = (kind, boss) => boss || kind === 'mossback' ? ['battle32', 32] : ['battle16', 16];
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
  function paths(c, spots) {
    const g = c.getContext('2d'), PATH = ['#70583c', '#8c7150', '#9c8060', '#aa8f68'];
    for (const [sx, sz] of spots) {
      const cx = (sx + W / 2) * 8, cz = (sz + D / 2) * 8;
      for (let y = -12; y <= 12; y++) for (let x = -20; x <= 20; x++) {
        const d = (x * x) / 400 + (y * y) / 144; if (d > 1) continue;
        const px = Math.round(cx + x), pz = Math.round(cz + y), h = hash(px, pz);
        if (d > 0.7 && h % 3 === 0) continue;   // grass bites in at the edge
        g.fillStyle = d > 0.85 ? PATH[0] : PATH[1 + (h >>> 4) % 3]; g.fillRect(px, pz, 1, 1);
      }
    }
  }
  function dirtTexture() {   // 32 x 32 px = 4 x 4 cells of the farm's soil tiles; repeats at exactly 8 px per cell
    const c = canvas(32, 32), g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) tile(g, 4 + hash(x + 3, z + 5) % 4, x * 8, z * 8);
    return c;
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

  function sky() {   // a smooth vertical gradient behind everything (shader-free, drawn with the background)
    const c = canvas(2, 128), g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, '#6fb6ea'); gr.addColorStop(0.55, '#a9d8f2'); gr.addColorStop(1, '#e6f3ee'); g.fillStyle = gr; g.fillRect(0, 0, 2, 128);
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
    if (!frameCache.has(k)) frameCache.set(k, nearest(new THREE.CanvasTexture(cellCanvas(sheet, cell, f, row, flip, UP, false))));
    return frameCache.get(k);
  }

  // ---- open / close ----
  function open(B) {
    close();
    renderer.getSize(size); T.phone = isPhone(size.x / (size.y || 1));
    const SL = T.phone ? SLOTS_P : SLOTS, BS = T.phone ? BOSS_P : BOSS;
    const grassC = grassTexture(), spots = [...SL.ally, ...SL.foe, BS]; paths(grassC, spots);
    const grass = nearest(new THREE.CanvasTexture(grassC)), dirt = nearest(new THREE.CanvasTexture(dirtTexture())); dirt.wrapS = dirt.wrapT = THREE.RepeatWrapping;
    T.sky = scene.background = sky();
    addIslet(0, 0, 0, W, D, grass, dirt, 1, [[1.1, 0], [0.9, 0.9], [0.8, 2.0], [0.7, 3.4], [0.6, 4.8]]);
    // two small far islets (Sky Routes), hazy: the same grass and dirt, dimmed
    for (const [x, y, z, w, d] of [[-12, -2.5, -9, 6, 4], [13, -4, -12, 7, 4]]) addIslet(x, y, z, w, d, grass, dirt, 0.82, [[0.9, 0], [0.8, 0.8], [0.7, 1.8]]);
    // trees and rocks from the farm's own models, round the back and the sides of the islet (cells)
    const props = buildFeatures([{k: 'tree', stage: 3, x: -8, z: -6, j: 0}, {k: 'tree', stage: 2, x: -5, z: -5, j: 1}, {k: 'tree', stage: 3, x: 6, z: -6, j: 2},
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
  function setActive(id) { T.active = id; }

  function update(dt) {
    fit(false); T.phase += dt;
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
      const fade = b.ko && !b.pet && b.koT > 0.5 ? 0 : 1; b.alpha += (fade - b.alpha) * damp(7, dt);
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
  return {open, close, update, render, anchor, box, lunge, hurt, ko, revive, mark, bounce, setActive, get on() { return T.on; }, ready,
    get calls() { return renderer.info.render.calls; }, get triangles() { return renderer.info.render.triangles; }};
}
