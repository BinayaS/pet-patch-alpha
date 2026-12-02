// Dev API for agents (no UI: the game is for people; this is for scripts and AI agents testing it).
// Loaded only when the URL has ?dev, as window.__pp.dev. `__pp.dev.help()` lists everything.
// tools/play.cjs drives it from the command line; tools/shots.cjs takes screenshot matrices with it.
// Everything here works on the live state (__pp.s) through the same sim functions the game uses (__pp.S).
import {DAY, SKILLS, HATCH_TIME, EXPEDITIONS, CRITTERS, CRITTER_ORDER, PETS, MUTATION, HIVE, isNight} from './data.js';
import {GOALS} from './goals.js';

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

  const evlog = () => s()._evlog || (s()._evlog = []);
  evlog();
  // run fn with these systems also running (even when isolated) and these rolls first in line; the old queues come back after
  const using = (systems, rolls, fn) => {
    const st = s(), iso = st._iso, q = st._rolls;
    if (iso) st._iso = new Set([...iso, ...systems]);
    st._rolls = {}; for (const [k, list] of Object.entries(rolls)) for (const v of list) S.queueRoll(st, k, v);
    try { return fn(st); } finally { st._iso = iso; st._rolls = q; }
  };
  const nudge = (systems, rolls, dt = 0) => using(systems, rolls, st => S.step(st, dt));
  const need = (v, msg) => { if (!v) throw new Error(msg); return v; };
  const plotFor = o => {
    const p = o.x !== undefined ? S.plotAt(s(), o.x, o.z) : S.plots(s())[0];
    return need(p, o.x !== undefined ? `no tilled plot at ${o.x},${o.z}` : 'no tilled plot (dev.till first)');
  };
  const GRADE_IDS = ['common', 'uncommon', 'rare', 'special'];
  // name: [opts and what happens, the function, the event type it must push]. Each one uses the real sim code path.
  const FORCE = {
    grade: ['{grade: common|uncommon|rare|special, crop?, x?, z?}: plant a crop on a plot (its old crop is cleared first) with that grade', (o, st) => {
      const p = plotFor(o), g = GRADE_IDS.indexOf(o.grade); need(g >= 0, 'grade: ' + GRADE_IDS.join(', '));
      need(S.bestGrade(st, p) >= g, `grade ${o.grade} is not open at this Farming level (best open: ${GRADE_IDS[S.bestGrade(st, p)]})`);
      if (p.crop) S.paintTile(st, p, 'clear');
      const r = using([], {grade: [g]}, () => S.paintTile(st, p, o.crop || st.crops[0]));
      need(r === true, r === 'poor' ? 'not enough coins for the seed (dev.coins())' : 'could not plant ' + (o.crop || st.crops[0]));
      return {x: p.x, z: p.z, q: p.crop.q};
    }, 'tile'],
    mutation: ['{id: giant|glowing|twin|sweet|..., x?, z?, grade?}: the crop on that plot (replanted at uncommon or better if needed) gets that mutation at its next check', (o, st) => {
      need(S.isUnlocked(st, 'sys:mutations'), 'mutations are not open yet (dev.unlockAll())');
      let p = plotFor(o); if (!p.crop || p.crop.q < 1) { dev.force('grade', {...o, grade: o.grade || 'uncommon'}); p = plotFor(o); }
      const c = p.crop, i = [0, 1, 2].find(i => !(c.r & (1 << i))), slots = c.q - c.m.length;
      need(i !== undefined, 'every mutation check of this crop has run: replant it (force grade)'); need(slots > 0, 'this crop has no free mutation slot');
      if (c.g < MUTATION.checks[i]) c.g = MUTATION.checks[i] - 1e-6;   // just before the next check
      c.wet = Math.max(c.wet, S.wetFor(c));
      nudge(['crops'], {mutation: [o.id, ...Array(slots - 1).fill('none')]}, 0.01);
      need(c.m.includes(o.id), `${o.id} did not land (is it on this crop already?)`); return {x: p.x, z: p.z, mutations: [...c.m]};
    }, 'mutation'],
    critter: ['{kind?, x?, z?}: a critter of that kind appears (on that cell if given). Night critters leave by day: dev.time("night") first', (o, st) => {
      const k = o.kind || CRITTER_ORDER[0]; need(CRITTERS[k], 'critter kinds: ' + CRITTER_ORDER.join(', '));
      const c = S.spawnCritter(st, k, o.x !== undefined ? {x: o.x, z: o.z} : undefined, true); need(c, 'no fitting cell for ' + k);
      return {id: c.id, kind: k, x: +c.x.toFixed(2), z: +c.z.toFixed(2), leavesSoon: (CRITTERS[k].when === 'night') !== isNight(st.time)};
    }, 'critter'],
    net: ['{ok = true, kind?}: you swing the net at the first critter (one is spawned if none) and catch it, or miss it (ok: false). Needs the net tool (dev.unlockAll())', (o, st) => {
      if (!S.crittersOf(st).length) dev.force('critter', {kind: o.kind});
      const c = S.crittersOf(st)[0]; st._swingCd = 0;
      let r; using([], {net: [o.ok !== false]}, () => { r = S.swingNet(st, c.x, c.z, c.id); });
      need(r, 'the bug net is not unlocked (dev.unlockAll())');
      return {id: c.id, result: r};
    }, 'critter'],
    hatch: ['{kind?}: a free egg of that pet kind is laid in a nest and hatches now', (o, st) => {
      const k = o.kind || Object.keys(PETS)[0]; need(PETS[k], 'pet kinds: ' + Object.keys(PETS).join(', '));
      const why = S.eggProblem(st, k); need(!why, `cannot get a ${k} egg: ${why}`);
      { const c = S.eggCost(st, k); st.coins += c.coins; st.food += c.food; } need(S.buyEgg(st, k), 'egg not bought');
      st.eggs.at(-1).t = HATCH_TIME; nudge(['eggs'], {}); return {pet: st.agents.at(-1).id, kind: k};
    }, 'hatch'],
    catch: ['{fish?: fish id|treasure, pet?: agent id}: a cast ends now; the farmer (or that pet) gets the catch', (o, st) => {
      const a = o.pet !== undefined ? st.agents.find(a => a.id === o.pet) : st.agents.find(a => a.kind === 'farmer'); need(a, 'no such worker');
      using([], {fish: o.fish ? [o.fish] : []}, () => S.castResult(st, a)); return {worker: a.id};
    }, 'catch'],
    order: ['{item?, bonus?: item id|none}: a task board order arrives (any orderable item; the board is not needed)', (o, st) => {
      const r = using([], {bonus: o.bonus ? [o.bonus] : []}, () => S.addOrder(st, o.item)); need(r, 'nothing is orderable yet: pass item (a crop, fish, ...)');
      return {order: r.id, item: r.item, n: r.n, bonus: r.bonus};
    }, 'order'],
    trip: ['{to?, loot?: id or [ids], crew?: [agent ids]}: the balloon trip (sent now if none is away) lands now with that loot (one id = every roll)', (o, st) => {
      if (!st.trip) { const to = o.to || Object.keys(EXPEDITIONS)[0], ids = o.crew || st.agents.filter(S.canCrew).slice(0, 1).map(a => a.id); need(S.sendTrip(st, to, ids), 'cannot send a trip: ' + S.tripProblem(st, to, ids)); }
      const loot = o.loot === undefined ? [] : [].concat(o.loot), to = st.trip.to;
      st.trip.t = EXPEDITIONS[to].time; nudge(['trips'], {loot: loot.length === 1 ? Array(60).fill(loot[0]) : loot}); return {to};
    }, 'trip'],
    hive: ['{id?}: a built hive fills one more jar of honey', (o, st) => {
      const b = S.readyOf(st, 'hive').find(b => o.id === undefined || b.id === o.id); need(b, 'no built hive (dev.place("hive",x,z), dev.build())');
      need(b.honey < HIVE.max, 'that hive is full'); b.honey = Math.floor(b.honey) + 1 - 1e-6; nudge(['hives'], {}, 0.01); return {id: b.id, honey: +b.honey.toFixed(2)};
    }, 'hive'],
    built: ['{id?, kind?}: a building site finishes now (the first one, or that id/kind)', (o, st) => {
      const b = st.buildings.find(b => b.build && (o.id === undefined || b.id === o.id) && (!o.kind || b.kind === o.kind)); need(b, 'no building site');
      b.build.t = b.build.need; nudge(['builds'], {}); return {id: b.id, kind: b.kind};
    }, 'built'],
    level: ['{skill = farming, levels = 1}: that skill gains levels through the real XP code (a level up opens the card)', (o, st) => {
      const k = o.skill || 'farming'; need(st.skills[k], 'skills: ' + Object.keys(st.skills).join(', '));
      for (let i = 0; i < (o.levels || 1); i++) { const [, , left] = S.levelInfo(st, k); need(left, k + ' is at the top level'); S.addXP(st, k, left, null); }
      return {skill: k, level: S.levelOf(st, k), total: S.totalLevel(st)};
    }, 'level'],
    arcade: ['{cab?, heat = 0, end = false}: start a run on a built cabinet (pays the price); end: give up at once (the run ends and pays). Draws come from roll("arcade", n)', (o, st) => {
      const cab = o.cab || (st.buildings.find(b => /^cab_/.test(b.kind) && !b.build) || {}).kind; need(cab, 'no built cabinet');
      const bad = S.arcadeStart(st, cab, o.heat || 0); need(!bad, bad);
      if (o.end) need(S.arcadeAct(st, 'giveup', undefined, cab), 'could not end the run'); return {cab};
    }, 'arcade'],
    spray: ['{}: a sprinkler waters a dry, growing crop in the plots around it', (o, st) => {
      for (const b of S.readyOf(st, 'sprinkler')) for (const p of S.sprinklerPlots(st, b.x, b.z)) {
        if (p.crop && p.crop.g < 1) { p.crop.wet = 0; nudge(['sprinklers'], {}); return {x: p.x, z: p.z}; }
      }
      throw new Error('no built sprinkler next to a growing crop');
    }, 'spray'],
    ground: ['{cx, cz}: buy the chunk next to your land (pays)', (o, st) => { need(S.buyChunk(st, o.cx, o.cz), 'cannot buy chunk ' + o.cx + ',' + o.cz); }, 'ground'],
    ghbay: ['{}: buy the next free bay of the greenhouse (pays coins and materials)', (o, st) => {
      const b = need(S.ghBuyable(st)[0], 'no bay left to buy (is the greenhouse built? dev.gh() builds one)'); need(S.buyBay(st, b[0], b[1]), 'cannot pay: ' + JSON.stringify(S.ghBayCost(st))); return {bay: b};
    }, 'ground'],
    milestone: ['{id}: pay a milestone (goal) reward through the real claim code (no toast, no event)', (o, st) => {
      const g = need(GOALS.find(g => g.id === o.id), 'goal ids: ' + GOALS.map(g => g.id).join(', ')); need(S.claim(st, 'g:' + g.id, g.reward), 'already paid'); return {reward: g.reward};
    }],
    // the pet battle screen (js/battle-ui.js, dev-only in phase 1). The farm's pets fight (up to 3, level o.level, kind -> PET_BATTLE); opens async: await __pp.btReady
    battle: ['{foes?: [creature kinds], level = 5, keeper = false (or a Keeper kind, level = o.level or 12), seed?, items?, route?: islet look (hollow, tidepool, ember, cloudtop, foundry, fairyring, nightwood, burrow)}: opens the battle screen with the farm\'s pets (pet level = o.level, assumed 5) against these creatures (keeper: Old Mossback alone, level 12). await __pp.btReady, then __pp.dev.battle()', (o, st) => {
      const bt = pp.bt; if (bt && bt.on) bt.close();
      const L = o.level || 5, kinds = ['frog', 'raccoon', 'hedgehog', 'snail', 'mole', 'beetle'];
      let allies = st.agents.filter(a => a.kind !== 'farmer' && kinds.includes(a.kind)).slice(0, 3).map(a => ({id: a.id, kind: a.kind, level: L, name: a.name}));
      for (let i = 0; allies.length < 3; i++) allies.push({id: 'd' + i, kind: kinds[i], level: L, name: kinds[i][0].toUpperCase() + kinds[i].slice(1)});   // no pets yet: stand-ins
      const foes = o.keeper ? [{kind: typeof o.keeper === 'string' ? o.keeper : 'mossback', level: o.level || 12}] : (o.foes || ['puffcap', 'thornet']).slice(0, 3).map(k => ({kind: k, level: L}));
      const items = o.items || {balm: {name: 'Berry Balm', heal: 0.4, n: 2}, snack: {name: 'Trail Snack', pep: 4, n: 1}, sling: {name: 'Pebble Sling', dmg: 20, type: 'stone', n: 1}};
      pp.btReady = import('./battle-ui.js').then(m => m.openBattle(pp.view.renderer, {allies, foes, seed: o.seed || 7, opts: {items}, route: o.route, onClose() { pp.bt = null; }}))
        .then(c => { pp.bt = c; return c; });
      pp.btReady.catch(e => console.error('battle:', e));
      return {allies: allies.map(a => a.kind), foes: foes.map(f => f.kind)};
    }],
    // a Sky Route run at once (js/route-ui.js): the real start code, then the map opens. party = pet ids (default: the first 3 that can fight)
    route: ['{id = first route, party?: [pet ids], seed?}: starts a Sky Route run now (id "mossy" = Mossy Hollow) and opens the map; throws with the reason when it cannot start', (o, st) => {
      const V = pp.V, id = o.id || V.routes(st).find(r => r.playable && r.unlocked).id, ids = o.party || V.candidates(st).filter(c => c.can).slice(0, 3).map(c => c.id);
      need(pp.rt.start({route: id, petIds: ids, seed: o.seed === undefined ? 5 : o.seed}), 'cannot start: ' + (V.startProblem(st, {route: id === 'mossy' ? 'hollow' : id, petIds: ids}) || '?'));
      return {route: id, party: ids};
    }],
    time: ['{part: ' + Object.keys(TIMES).join('|') + '}: jump forward to that part of the day (no event; night makes day critters leave)', o => dev.time(o.part)],
  };

  const dev = {
    help() { return Object.entries(DOC).map(([k, v]) => `${k}: ${v}`).join('\n'); },
    // ---- look ----
    cam(...names) { for (const n of names.length ? names : ['home']) { if (!ANGLES[n]) throw new Error('angles: ' + Object.keys(ANGLES)); ANGLES[n](); } view.clampCam(); },
    camSet(o) { Object.assign(cam, o); view.clampCam(); return {...cam}; },
    focus(x, z) { view.focus(x, z); },
    // gh(on = true): go inside the greenhouse (a finished one is placed for free first when there is none), gh(false) goes back to the farm
    gh(on = true) {
      const st = s();
      const site = st.buildings.find(b => b.kind === 'greenhouse' && b.build);
      if (on && site) { delete site.build; S.ghEnsure(st); redraw(); }   // a greenhouse still being built: finish it, never place a second one
      if (on && !S.ghOpen(st)) {
        dev.unlockAll(); const f = st.tiles.filter(t => S.canPlace(st, 'greenhouse', t.x, t.z)), t = need(f[Math.floor(f.length / 2)], 'no free spot for a greenhouse');
        need(S.placeBuilding(st, 'greenhouse', t.x, t.z, true), 'cannot place the greenhouse'); redraw();
      }
      if (on) pp.ghEnter(); else pp.ghLeave();
      return {place: view.place, bays: st.gh.chunks.slice()};
    },
    cine(on) { return pp.cine(on !== false); },   // cinematic orbit on/off (title menu and, once play starts, the Settings option); test pages orbit only after this
    ui(on) { document.body.classList.toggle('dev-noui', !on); },
    // visible UI and cabinet art (img, canvas, svg) that sits off the device-pixel grid. Running CSS animations are finished first (an art element mid-slide is not at
    // rest). Chrome lays out in 1/64 px, so device-px rects drift by a few hundredths (up to ~0.4 at dpr 2.625). A value (left, top, width, height) is on the grid when it is
    // within 0.15 device px of a whole one; otherwise, in the cabinet it is on the grid within 0.45; elsewhere it must be a whole CSS px of the page (within 0.3, the drift)
    // and, when one UI pixel (2 CSS px) is an odd number of device px, an even one (an odd CSS px is half a device px). Rule 1, layer 3.
    pxgrid() {
      const clipped = (e, r) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { if (getComputedStyle(p).overflow === 'visible') continue; const q = p.getBoundingClientRect(); if (r.bottom <= q.top || r.top >= q.bottom || r.right <= q.left || r.left >= q.right) return true; } return false; };
      for (const a of document.getAnimations()) { try { if (a.effect.getTiming().iterations !== Infinity) a.finish(); } catch (e) { /* not finishable */ } }
      const d = devicePixelRatio, rz = window.rectZ || 1, n = window.uiPxDev || 2, out = [], fr = v => { const dv = v * d; return Math.abs(dv - Math.round(dv)); };
      // v: the edge; base: the nearest ancestor's edge that is on the device grid (the layout's 1/64 px steps add up down a long panel, so the place is judged from there)
      const off = (v, arc, base) => { if (fr(v) <= 0.15) return false; if (arc) return fr(v) > 0.45; const c = (v - base) / rz, k = Math.round(c); return Math.abs(c - k) > 0.3 || (k * n) % 2 !== 0; };
      const baseOf = (e, side) => { for (let p = e.parentElement; p; p = p.parentElement) { const q = p.getBoundingClientRect()[side]; if (fr(q) <= 0.15) return q; } return 0; };
      for (const e of document.querySelectorAll('#hud *, #wallet *, #goal *, #toolchip *, #menu *, #tabs *, #bottom *, #info *, #guide .gin img, #guide .gtab img, #arc canvas, .arc-cab *')) {
        if (!['IMG', 'CANVAS', 'svg'].includes(e.tagName)) continue;
        const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
        const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        const v = [r.left, r.top, r.width, r.height];
        const arc = !!e.closest('#arc');
        if (clipped(e, r)) continue;   // scrolled out of its panel: not visible
        const bx = baseOf(e, 'left'), by = baseOf(e, 'top'); if (v.some((x, i) => off(x, arc, i === 0 ? bx : i === 1 ? by : 0))) out.push(`${e.tagName}.${(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className) || ''}#${e.id} ${v.map(x => (x * d).toFixed(2)).join(',')}`);
      }
      return out;
    },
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
    unlockAll() {   // every skill to its top level, so everything in UNLOCKS is open
      const st = s(); for (const k of Object.keys(SKILLS)) st.skills[k] = {xp: Math.max((st.skills[k] || {}).xp || 0, 1e9)};
      return S.totalLevel(st);
    },
    // ---- act (same rules as a player) ----
    till(x, z) { return S.paintTile(s(), tile(x, z), 'hoe'); },
    plant(crop, x, z) { return S.paintTile(s(), tile(x, z), crop); },
    road(x0, z0, x1 = x0, z1 = z0) {   // a path over every cell of the rectangle that takes one; returns how many
      let n = 0; for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) { const t = S.tileAt(s(), x, z); if (t && S.paintTile(s(), t, 'road') === true) n++; }
      redraw(); return n;
    },
    place(kind, x, z, free = true) { return S.placeBuilding(s(), kind, x, z, free); },
    grow() {   // crops and bushes/flowers ripe (orchard plants: mature, fruit ripe); trees keep the sim's rules (they may not wall anyone in)
      for (const t of s().tiles) { if (t.crop) { t.crop.g = 1; if (S.cropById[t.crop.id].orchard) t.crop.f = 1; } if (t.n && t.n.k !== 'tree' && t.n.g < 1) t.n.g = 1; }
      S.blockChanged(s()); redraw();   // rubble became rock: routes again
    },
    build() { for (const b of s().buildings) if (b.build) b.build.t = b.build.need; },
    critter() { s()._critT = 1e9; },
    wildlife(kind, x, z) { return view.wildlife(kind, x, z); },   // background critters (view only): one of rabbit, bird, squirrel, hedgehog appears now; 'clear' sends them all away
    // ---- force, roll, isolate, watch: check one event on its own (all through the real sim code, nothing is faked) ----
    // force(name, opts): make that event happen now with the outcome you choose; no args lists the names. Returns what it did + the events it pushed.
    force(name, opts = {}) {
      if (!name) return Object.fromEntries(Object.entries(FORCE).map(([k, v]) => [k, v[0]]));
      if (!FORCE[name]) throw new Error('force names: ' + Object.keys(FORCE).join(', '));
      const st = s(), log = evlog(), from = log.length, res = FORCE[name][1](opts, st), made = log.slice(from), want = FORCE[name][2];
      if (want && !made.some(e => e.type === want)) throw new Error(`force(${name}) did not push a "${want}" event (got: ${made.map(e => e.type).join(', ') || 'none'})`);
      return {...(res || {}), events: JSON.parse(JSON.stringify(made))};
    },
    // roll(name, value, times = 1): the next roll(s) of that name give value; value null clears that queue; no args = rolls()
    roll(name, value, times = 1) {
      if (!name) return dev.rolls();
      if (value === null) { if (s()._rolls) delete s()._rolls[name]; return; }
      S.queueRoll(s(), name, value, times);
    },
    rolls() { return Object.fromEntries(Object.entries(S.ROLLS).map(([k, v]) => [k, v[1] + ' [queued: ' + ((s()._rolls && s()._rolls[k]) || []).length + ']'])); },
    // isolate(on = true, keep = []): only the systems in keep keep running (names: S.SYSTEMS); isolate(false) lets everything run. Never saved.
    isolate(on = true, keep = []) { S.setIsolation(s(), on, keep); return {isolated: !!s()._iso, running: s()._iso ? [...s()._iso] : S.SYSTEMS}; },
    // events(clear = true): every sim event pushed since the last call, as plain JSON. expect(type, n?): throws unless it happened (n times)
    events(clear = true) { const log = evlog(), out = JSON.parse(JSON.stringify(log)); if (clear) log.length = 0; return out; },
    expect(type, n) {
      const got = evlog().filter(e => e.type === type);
      if (n === undefined ? !got.length : got.length !== n) throw new Error(`expected ${n === undefined ? 'a' : n} "${type}" event${n === undefined || n === 1 ? '' : 's'}, got ${got.length}; events seen: ${[...new Set(evlog().map(e => e.type))].join(', ') || 'none'}`);
      return JSON.parse(JSON.stringify(got));
    },
    // fx(type, x, z, extra): draw one visual effect at a cell now (float text, hatch, hit, ...): the view reads it like a sim event, the sim is not touched
    fx(type, x, z, extra = {}) { s().events.push({type, x, z, ...extra}); },
    grade(on) { return view.setGrade(on); },   // the cozy colour grade + vignette on/off for A/B shots (never saved); grade() reads it. The key sets: __pp.view.GRADE (day, gold, night), SKY, CLOUDC
    clock(sec = 0) { if (view.setClock) view.setClock(sec); },   // freeze the shader clocks (wind, cloud drift, sway) at sec seconds; clock(null) runs them again
    // a farm with a bit of everything, on top of the current one
    rich() {
      const st = s(); st.coins = Math.max(st.coins, 1e6); st.food = Math.max(st.food, 500); st.tut = S.TUT.DONE;
      dev.unlockAll();   // every building, tool, egg and item open
      for (const k of ['farming', 'cooking', 'catching']) if (st.skills[k]) st.skills[k].xp = Math.max(st.skills[k].xp, 2000);
      if (st.skills.beekeeping) st.skills.beekeeping.xp = Math.max(st.skills.beekeeping.xp, 4000);   // the orchard plants open with Beekeeping levels
      for (const [cx, cz] of [[-1, 0], [1, 0], [0, 1]]) if (!st.chunks.includes(cx + ',' + cz)) S.buyChunk(st, cx, cz);
      dev.items({plank: 30, stone: 40, copper: 6});
      const free = k => st.tiles.filter(t => S.canPlace(st, k, t.x, t.z));
      for (const k of ['shed', 'hive', 'lamp', 'fpot', 'seat', 'statue', 'pond', 'lamp', 'quarry']) { const f = free(k); const t = f[Math.floor(f.length / 2)]; if (t) S.placeBuilding(st, k, t.x, t.z); }
      dev.build();
      // an orchard example: four orchard plants (sapling, young, mature, fruiting) on free grass next to the hive, with their seeds owned
      const hv = st.buildings.find(b => b.kind === 'hive');
      if (hv) {
        const ids = ['dewberry', 'russetapple', 'sunpeach', 'cherrybell'], stages = [[0.2, 0], [0.6, 0], [1, 0.3], [1, 1]];
        for (const id of ids) if (!st.crops.includes(id)) st.crops.push(id);
        const spots = []; for (let ax = hv.x - 6; ax <= hv.x + 6; ax += 2) for (let az = hv.z - 6; az <= hv.z + 6; az += 2) if (S.plotCells(st, ax, az).every(c => c && !c.soil && !c.b && !c.n && !c.road)) spots.push([ax, az]);
        spots.sort((a, b) => Math.hypot(a[0] - hv.x, a[1] - hv.z) - Math.hypot(b[0] - hv.x, b[1] - hv.z));
        ids.forEach((id, i) => {
          const sp = spots[i]; if (!sp || S.paintTile(st, tile(sp[0], sp[1]), id) !== true) return;
          const c = S.plotAt(st, sp[0], sp[1]).crop; [c.g, c.f] = stages[i];
        });
      }
      for (const v of ['berry', 'herb', 'mushroom']) if (!st.cuts.includes(v)) st.cuts.push(v);   // the bush cuttings are owned
      redraw();
    },
    // stress(n, {fill}): make the farm own n chunks (square spiral out from home, no radius limit, no price), each bought through the
    // real buyChunk (so features and land types are what the generator picks). fill: ~30% of each chunk's plots tilled and planted
    // with random crops at random growth, plus a few buildings. Returns {chunks, tiles, plots, features}. For tools/claude_stress.cjs.
    stress(n, opts = {}) {
      const st = s(), coins = st.coins;
      dev.unlockAll(); st.coins = 1e18;
      try {
        let x = 0, z = 0, dx = 1, dz = 0, leg = 1, run = 0, turns = 0;
        for (let guard = 0; st.chunks.length < n && guard < n * 8 + 50; guard++) {
          if (!S.ownsChunk(st, x, z) && !S.buyChunk(st, x, z)) throw new Error(`stress: could not buy chunk ${x},${z}`);
          x += dx; z += dz;
          if (++run === leg) { run = 0; [dx, dz] = [-dz, dx]; if (++turns % 2 === 0) leg++; }
        }
      } catch (e) { st.coins = coins; throw e; }
      if (opts.fill) {
        const ids = S.cropById ? Object.keys(S.cropById).filter(id => !S.cropById[id].orchard) : [];
        for (const id of ids) if (!st.crops.includes(id)) st.crops.push(id);
        const CS = S.CHUNK.size, rnd = Math.random;
        for (const k of st.chunks) {
          const [cx, cz] = k.split(',').map(Number);
          for (let px = 0; px < CS; px += 2) for (let pz = 0; pz < CS; pz += 2) {
            if (rnd() > 0.3) continue;
            const ax = cx * CS + px, az = cz * CS + pz, t = S.tileAt(st, ax, az); if (!t) continue;
            if (S.paintTile(st, t, 'hoe') !== true) continue;
            S.paintTile(st, t, ids[Math.floor(rnd() * ids.length)]);
            const p = S.plotAt(st, ax, az); if (p && p.crop) p.crop.g = rnd();
          }
        }
        // a few buildings: one per 6th chunk, spread out
        st.chunks.forEach((k, i) => {
          if (i % 6) return;
          const [cx, cz] = k.split(',').map(Number), kind = ['lamp', 'seat', 'shed', 'hive'][(i / 6) % 4 | 0];
          for (let tries = 0; tries < 30; tries++) {
            const bx = cx * CS + Math.floor(rnd() * CS), bz = cz * CS + Math.floor(rnd() * CS);
            if (S.canPlace(st, kind, bx, bz) && S.placeBuilding(st, kind, bx, bz, true)) break;
          }
        });
        dev.build();
      }
      st.coins = coins; redraw();
      return {chunks: st.chunks.length, tiles: st.tiles.length, plots: S.plots(st).length, features: S.featTiles(st).length, buildings: st.buildings.length};
    },
    // ---- read ----
    battle() { return pp.bt && pp.bt.on ? pp.bt.state() : null; },   // the live battle state (plain JSON, js/battle.js), or null
    state() {
      const st = s();
      return {day: Math.floor(st.time / DAY) + 1, dayPart: +((st.time % DAY) / DAY).toFixed(2), coins: st.coins, food: st.food, items: {...st.items},
        chunks: [...st.chunks], buildings: st.buildings.map(b => ({kind: b.kind, x: b.x, z: b.z, site: !!b.build})),
        agents: st.agents.map(a => ({kind: a.kind, name: a.name, x: +a.x.toFixed(1), z: +a.z.toFixed(1), mode: a.mode})),
        plots: S.plots(st).map(t => [t.x, t.z, t.crop ? t.crop.id + ':' + t.crop.g.toFixed(2) : null]),   // 2x2, by their north-west cell
        roads: st.tiles.filter(t => t.road).map(t => [t.x, t.z]),
        levels: Object.fromEntries(Object.keys(st.skills).map(k => [k, S.levelOf(st, k)])), cam: {...cam}};
    },
    screen(x, z, y = 0) { return view.project(x, y, z); },   // where a world point is on screen (css px), to click it
    // ---- saves ----
    save() { return S.serialize(s()); },
    load(txt) { pp.replace(txt); },   // reloads the page with that save (the running farm is not saved over it)
    fresh() { pp.replace(S.serialize(S.newGame())); },
    // ---- sound (needs a click first: browsers block sound before a gesture) ----
    music(name) { return import('./audio.js').then(A => (name ? A.musicPlay(name) : null, A.musicInfo())); },
  };
  const DOC = {
    'cam(...names)': 'camera angles, applied in order: ' + Object.keys(ANGLES).join(', ') + ' (e.g. cam("top","near"))',
    'camSet({x,z,yaw,pitch,dist})': 'set the camera exactly (pitch 25-85, dist 6 up to maxDist: 36-100, grows with owned land)',
    'focus(x,z)': 'move the camera to a cell', 'cine(on)': 'slow cinematic orbit on/off (title menu and in play; test pages orbit only after cine(true), on stepped time)', 'ui(on)': 'show/hide the HUD (for clean screenshots)', 'grid(on)': 'grid lines',
    'pxgrid()': 'list the visible UI and cabinet art (img, canvas, svg) that is off the device-pixel grid; [] when all is on it',
    'menu(tab)': 'open the menu on a tab (crops, storage, skills, pets, farm, log, settings); no tab closes it',
    'time(part)': 'jump forward to ' + Object.keys(TIMES).join(', '), 'run(seconds)': 'run the sim that many seconds now',
    'speed(n)': 'keep the game running n times as fast (1 = normal)',
    'music(name?)': 'promise of the farm music now {name, loop, passes, left, gain}; with a track name ("~seed-song" = a loop track) it ends the current one and plays that now',
    'step(frames=1, dt=1/60) advance(seconds)': 'test mode (?dev&test) only: advance the game exactly, drawing the last frame',
    'coins(n) food(n)': 'add coins / pet food', 'items({id:n})': 'add items to storage', 'level(skill?, n?)': 'level up one or every skill',
    'till(x,z) plant(crop,x,z)': 'act on a cell like a player (till makes a 2x2 plot with that cell as its north-west corner, on any cell; plant goes on the plot holding the cell)', 'road(x0,z0,x1?,z1?)': 'lay paths over a rectangle (pays like a player)', 'place(kind,x,z,free=true)': 'place a building site',
    'grow()': 'ripen crops, bushes, flowers', 'build()': 'finish every building site', 'critter()': 'spawn a critter soon', 'wildlife(kind?, x?, z?)': 'one background wild critter (rabbit, bird, squirrel, hedgehog) appears now near the camera or at x, z (view only, not saved; works in test pages); "clear" removes them all',
    'unlockAll()': 'every skill to its top level (everything open, no level-up cards)',
    'stress(n, {fill})': 'own n chunks (spiral, no limit, free), optionally tilled and planted ~30%; returns counts. For tools/claude_stress.cjs',
    'gh(on = true)': 'go inside the greenhouse (builds one free if the farm has none); gh(false) goes back to the farm. force("ghbay") buys its next bay',
    'rich()':'a farm with a bit of everything (unlocks everything first)', 'state()': 'a plain summary of the farm', 'screen(x,z,y?)': 'world -> screen px',
    'save() load(txt) fresh()': 'read the save / load a save / start a fresh farm (both reload the page)',
    'force(name, opts)': 'make one event happen now with the outcome you pick, through the real sim code: ' + Object.keys(FORCE).join(', ') + '. force() lists each name with its opts',
    'roll(name, value, times?) rolls()': 'queue the next outcome of a named random roll (null clears); rolls() lists the names: ' + Object.keys(S.ROLLS).join(', '),
    'isolate(on, keep?)': 'freeze every system except those in keep (' + S.SYSTEMS.join(', ') + ') so only your forced event shows; never saved; isolate(false) ends it',
    'events(clear?) expect(type, n?)': 'the sim events since the last call as JSON; expect throws if that event type did not happen (n times)',
    'route': 'force("route", {id, party}) starts a Sky Route run and opens the map; __pp.rt (the screens), __pp.V (voyage.js)',
    'battle()': 'the live battle state (force("battle", {foes, level, keeper}) opens one; await __pp.btReady first; __pp.bt.info() / setSpeed(n) / close())',
    'grade(on?)': 'the cozy colour grade and vignette on/off (never saved; grade() reads it); tune live in __pp.view.GRADE / SKY / CLOUDC',
    'report(note?, {canvasOnly}) (F8)': 'save a screenshot + data snapshot to reports/<folder>/ (needs tools/claude_dev_server.mjs, else a file in Downloads); returns the path. F8 or the REPORT button does it for a person; canvasOnly skips the tab capture',
    'fx(type,x,z,extra?) clock(sec|null)': 'draw one visual effect at a cell (float, hatch, hit...) / freeze the wind and cloud clocks at sec for repeatable shots',
  };
  pp.dev = dev;
  if (!pp.test) setInterval(() => { if (speed > 1 && s()) for (let i = 0; i < speed - 1; i++) S.step(s(), 0.1); }, 100);

  if (typeof document === 'undefined') return dev;   // the node tests run this file without a page
  // report(note, {canvasOnly}): screenshot + data snapshot to reports/<folder>/ (dev server) or Downloads; F8 / the REPORT button do it for a person (js/devreport.js)
  const reporter = import('./devreport.js').then(m => m.startReport(pp, dev));
  reporter.catch(e => console.warn('dev report:', e));
  dev.report = async (note, o) => (await reporter).report(note, o);
  const css = document.createElement('style');   // ui(false): hide every HUD element
  css.textContent = ['#ui', '#menu', '#menuBtn', '#wallet', '#goal', '#clock', '#ver', '#toast', '#tip', '#toolchip', '#info', '#banner', '#tut', '#help', '#bottom']
    .map(id => 'body.dev-noui ' + id).join(',') + '{visibility:hidden!important}';
  document.head.appendChild(css);
  return dev;
}
