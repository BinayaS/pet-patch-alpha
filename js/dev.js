// Dev API for agents (no UI: the game is for people; this is for scripts and AI agents testing it).
// Loaded only when the URL has ?dev, as window.__pp.dev. `__pp.dev.help()` lists everything.
// tools/play.cjs drives it from the command line; tools/shots.cjs takes screenshot matrices with it.
// Everything here works on the live state (__pp.s) through the same sim functions the game uses (__pp.S).
import {DAY, UNLOCKS} from './data.js';

export function startDev(pp) {
  const {S, view} = pp, cam = view.cam;
  const s = () => pp.s;
  const tile = (x, z) => { const t = S.tileAt(s(), x, z); if (!t) throw new Error(`no cell at ${x},${z} (outside your land)`); return t; };
  const redraw = () => view.redrawGround(s(), true);
  let speed = 1;

  const ANGLES = {
    home: () => view.reset(), top: () => { cam.pitch = 85; }, high: () => { cam.pitch = 70; }, mid: () => { cam.pitch = 58; },
    low: () => { cam.pitch = 25; }, near: () => { cam.dist = 10; }, far: () => { cam.dist = 50; },
    turn: () => { cam.yaw += 90; }, diag: () => { cam.yaw += 45; },
  };
  const TIMES = {morning: 0.08, noon: 0.25, evening: 0.55, dusk: 0.62, night: 0.8, dawn: 0.95};

  const dev = {
    help() { return Object.entries(DOC).map(([k, v]) => `${k}: ${v}`).join('\n'); },
    // ---- look ----
    cam(...names) { for (const n of names.length ? names : ['home']) { if (!ANGLES[n]) throw new Error('angles: ' + Object.keys(ANGLES)); ANGLES[n](); } view.clampCam(); },
    camSet(o) { Object.assign(cam, o); view.clampCam(); return {...cam}; },
    focus(x, z) { view.focus(x, z); },
    ui(on) { document.body.classList.toggle('dev-noui', !on); },
    grid(on) { view.showGrid(!!on); },
    menu(tab) { pp.openMenu(!!tab, tab || undefined); },
    // ---- time ----
    time(part) {   // jumps forward (never back) to that part of the day
      if (!(part in TIMES)) throw new Error('times: ' + Object.keys(TIMES));
      const st = s(); let t = Math.floor(st.time / DAY) * DAY + TIMES[part] * DAY; if (t < st.time) t += DAY; st.time = t;
    },
    run(seconds) { const st = s(); for (let t = 0; t < seconds; t += 0.1) S.step(st, 0.1); },   // the sim, fast, right now
    speed(n) { speed = Math.max(1, n | 0); },   // keep running n times as fast
    // test mode only (?dev&test): the game never runs by itself; these move it exactly, through the real frame code
    step(frames = 1, dt = 1 / 60) { if (!pp.step) throw new Error('step() needs ?dev&test'); pp.step(frames, dt); },
    advance(seconds) { dev.step(Math.round(seconds * 60)); },
    // ---- give ----
    coins(n = 1000) { s().coins += n; },
    food(n = 100) { s().food += n; },
    items(obj) { const it = s().items; for (const [k, n] of Object.entries(obj)) it[k] = (it[k] || 0) + n; },
    level(skill, levels = 1) {
      const st = s();
      for (const k of skill ? [skill] : Object.keys(st.skills)) for (let i = 0; i < levels; i++) { const [, , need] = S.levelInfo(st, k); if (need) st.skills[k].xp += need; }
    },
    unlockAll() {   // raise Farming until the Farm level is at the top of the unlock ladder (UNLOCKS), and mark it all seen
      const st = s(), top = Math.max(...Object.values(UNLOCKS));
      while (S.farmLevel(st) < top) { const [, , need] = S.levelInfo(st, 'farming'); if (!need) break; st.skills.farming.xp += need; }
      st.seenFL = S.farmLevel(st); return st.seenFL;
    },
    // ---- act (same rules as a player) ----
    till(x, z) { return S.paintTile(s(), tile(x, z), 'hoe'); },
    plant(crop, x, z) { return S.paintTile(s(), tile(x, z), crop); },
    road(x0, z0, x1 = x0, z1 = z0) {   // a path over every cell of the rectangle that takes one; returns how many
      let n = 0; for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) { const t = S.tileAt(s(), x, z); if (t && S.paintTile(s(), t, 'road') === true) n++; }
      redraw(); return n;
    },
    place(kind, x, z, free = true) { return S.placeBuilding(s(), kind, x, z, free); },
    grow() {   // crops and bushes/flowers ripe; trees keep the sim's rules (they may not wall anyone in)
      for (const t of s().tiles) { if (t.crop) t.crop.g = 1; if (t.n && t.n.k !== 'tree' && t.n.g < 1) t.n.g = 1; }
      S.blockChanged(s()); redraw();   // rubble became rock: routes again
    },
    build() { for (const b of s().buildings) if (b.build) b.build.t = b.build.need; },
    critter() { s()._critT = 1e9; },
    // a farm with a bit of everything, on top of the current one
    rich() {
      const st = s(); st.coins = Math.max(st.coins, 1e6); st.food = Math.max(st.food, 500); st.tut = 2;
      dev.unlockAll();   // every building, tool, egg and item open
      for (const k of ['farming', 'cooking', 'catching']) if (st.skills[k]) st.skills[k].xp = Math.max(st.skills[k].xp, 2000);
      for (const [cx, cz] of [[-1, 0], [1, 0], [0, 1]]) if (!st.chunks.includes(cx + ',' + cz)) S.buyChunk(st, cx, cz);
      dev.items({plank: 30, stone: 40, copper: 6});
      const free = k => st.tiles.filter(t => S.canPlace(st, k, t.x, t.z));
      for (const k of ['shed', 'hive', 'lamp', 'fpot', 'seat', 'statue', 'pond', 'lamp']) { const f = free(k); const t = f[Math.floor(f.length / 2)]; if (t) S.placeBuilding(st, k, t.x, t.z); }
      dev.build(); redraw();
    },
    // ---- read ----
    state() {
      const st = s();
      return {day: Math.floor(st.time / DAY) + 1, dayPart: +((st.time % DAY) / DAY).toFixed(2), coins: st.coins, food: st.food, items: {...st.items},
        chunks: [...st.chunks], buildings: st.buildings.map(b => ({kind: b.kind, x: b.x, z: b.z, site: !!b.build})),
        agents: st.agents.map(a => ({kind: a.kind, name: a.name, x: +a.x.toFixed(1), z: +a.z.toFixed(1), mode: a.mode})),
        plots: S.plots(st).map(t => [t.x, t.z, t.crop ? t.crop.id + ':' + t.crop.g.toFixed(2) : null]),   // 2x2, by their even corner cell
        roads: st.tiles.filter(t => t.road).map(t => [t.x, t.z]),
        levels: Object.fromEntries(Object.keys(st.skills).map(k => [k, S.levelOf(st, k)])), cam: {...cam}};
    },
    screen(x, z, y = 0) { return view.project(x, y, z); },   // where a world point is on screen (css px), to click it
    // ---- saves ----
    save() { return S.serialize(s()); },
    load(txt) { pp.replace(txt); },   // reloads the page with that save (the running farm is not saved over it)
    fresh() { pp.replace(S.serialize(S.newGame())); },
  };
  const DOC = {
    'cam(...names)': 'camera angles, applied in order: ' + Object.keys(ANGLES).join(', ') + ' (e.g. cam("top","near"))',
    'camSet({x,z,yaw,pitch,dist})': 'set the camera exactly (pitch 25-85, dist 6-70)',
    'focus(x,z)': 'move the camera to a cell', 'ui(on)': 'show/hide the HUD (for clean screenshots)', 'grid(on)': 'grid lines',
    'menu(tab)': 'open the menu on a tab (crops, storage, skills, eggs, pets, farm, settings); no tab closes it',
    'time(part)': 'jump forward to ' + Object.keys(TIMES).join(', '), 'run(seconds)': 'run the sim that many seconds now',
    'speed(n)': 'keep the game running n times as fast (1 = normal)',
    'step(frames=1, dt=1/60) advance(seconds)': 'test mode (?dev&test) only: advance the game exactly, drawing the last frame',
    'coins(n) food(n)': 'add coins / pet food', 'items({id:n})': 'add items to storage', 'level(skill?, n?)': 'level up one or every skill',
    'till(x,z) plant(crop,x,z)': 'act on a cell like a player (the hoe tills the 2x2 plot holding it)', 'road(x0,z0,x1?,z1?)': 'lay paths over a rectangle (pays like a player)', 'place(kind,x,z,free=true)': 'place a building site',
    'grow()': 'ripen crops, bushes, flowers', 'build()': 'finish every building site', 'critter()': 'spawn a critter soon',
    'unlockAll()': 'raise the Farm level to the top of the unlock ladder (everything open, no level-up cards)',
    'rich()': 'a farm with a bit of everything (unlocks everything first)', 'state()': 'a plain summary of the farm', 'screen(x,z,y?)': 'world -> screen px',
    'save() load(txt) fresh()': 'read the save / load a save / start a fresh farm (both reload the page)',
  };
  pp.dev = dev;
  if (!pp.test) setInterval(() => { if (speed > 1 && s()) for (let i = 0; i < speed - 1; i++) S.step(s(), 0.1); }, 100);

  const css = document.createElement('style');   // ui(false): hide every HUD element
  css.textContent = ['#ui', '#menu', '#menuBtn', '#wallet', '#goal', '#clock', '#ver', '#toast', '#tip', '#toolchip', '#info', '#banner', '#tut', '#help', '#bottom']
    .map(id => 'body.dev-noui ' + id).join(',') + '{visibility:hidden!important}';
  document.head.appendChild(css);
  return dev;
}
