// Sound and music (v1.4). API used by main.js: init() on the first click/tap/key (browsers block sound before a
// gesture), onEvents(s.events) every frame before the view clears them, ui(name) for interface sounds, setNight(bool),
// setHidden(bool), setVolume(kind, v) / getVolume(kind) with kind 'master' | 'music' | 'sfx' (0..1, kept in localStorage).
// Web Audio: master -> hidden fade -> [music bus | sfx bus (also carries the ambience)]. Nothing loads before init().
// Scenes (v1.20): setScene('farm' | 'route' | 'battle') from route-ui.js / battle-ui.js. Off the farm the farm's event sounds are ignored,
// the ambience ducks to 25% and the farm music fades out (it resumes on return); a battle plays battle.ogg as a seamless loop instead.
// Music streams through an <audio> element (no full decode). Every failure is swallowed: the game then runs silent.
// Sound sources and licences: public/audio/LICENSE.md.

const BASE = './audio/';
const PREF = 'bramble.pref.vol';
const MUTED = /[?&]mute\b/.test(location.search);

// name -> number of variants (files sfx/<name>.ogg or sfx/<name>_1.ogg ...), and a level trim (files are peak-normalised
// to -6 dBFS, so this is the mix: quiet things are small numbers).
const SFX = {
  dig: [3, 0.55], plant: [2, 0.5], water: [3, 0.5], pick: [3, 0.5], coin: [2, 0.35], chop: [3, 0.7], mine: [3, 0.6],
  rockbreak: [2, 0.7], hammer: [3, 0.5], place: [1, 0.8], click: [3, 0.5], hover: [2, 0.25], open: [1, 0.45], close: [1, 0.45],
  select: [1, 0.5], buy: [1, 0.55], deny: [1, 0.5], toast: [1, 0.3], net: [1, 0.55], cook: [1, 0.55], hatch: [2, 0.6],
  eat: [2, 0.35], treefall: [1, 0.6], catch: [1, 0.6], honey: [1, 0.5], levelup: [1, 0.6], goal: [1, 0.6], built: [1, 0.6],
  // the arcade cabinet (synthesised in Sound Forge, loudness -11 to -26 LUFS: the trims are the mix; ticks and clinks are quiet on purpose)
  pp_arc_tick: [3, 0.25], pp_arc_land: [2, 0.35], pp_arc_whir: [1, 0.25], pp_arc_clunk: [2, 0.45], pp_arc_ding: [3, 0.35], pp_arc_goal: [1, 0.4],
  pp_arc_stamp: [1, 0.4], pp_arc_boss: [1, 0.45], pp_arc_flip: [2, 0.35], pp_arc_slide: [1, 0.3], pp_arc_clink: [3, 0.3], pp_arc_crack: [1, 0.4], pp_arc_boom: [1, 0.5],
  // the pet battle (Sound Forge, pp_bt_*, loudness -14 to -23 LUFS like the arcade ones)
  pp_bt_whoosh: [2, 0.4], pp_bt_hit: [3, 0.5], pp_bt_hit_super: [2, 0.55], pp_bt_hit_weak: [2, 0.5], pp_bt_miss: [1, 0.35], pp_bt_ko: [1, 0.5],
  pp_bt_heal: [1, 0.45], pp_bt_status: [1, 0.45], pp_bt_break: [1, 0.5], pp_bt_revive: [1, 0.45], pp_bt_win: [1, 0.55], pp_bt_lose: [1, 0.55],
};
const DAY_TRACKS = ['sunny-rows', 'morning-patch', 'sky-daydream', 'lazy-afternoon'], NIGHT_TRACK = 'night-lullaby';
const TRACK_SEC = 150;   // every music track is 150 s long (used when the browser cannot tell the length)
const UI_MAP = {click: 'click', hover: 'hover', open: 'open', close: 'close', select: 'select', buy: 'buy', deny: 'deny',
  levelup: 'levelup', goal: 'goal', place: 'place', toast: 'toast'};
const PET = 0.7;   // events carry no actor; most tile/hit events come from the pets, so they stay a bit quieter

let vols = {master: 0.8, music: 0.55, sfx: 0.8};
try { const v = JSON.parse(localStorage.getItem(PREF) || 'null'); if (v) for (const k in vols) if (typeof v[k] === 'number') vols[k] = Math.min(1, Math.max(0, v[k])); } catch (e) {}

let ctx = null, started = false, night = false, hidden = false, scene = 'farm';
let master = null, hid = null, musicBus = null, sfxBus = null;
const bufs = {};                       // name -> [AudioBuffer]
const last = {};                       // name -> [t0, t1, t2] last start times (rate limit)
const amb = {day: null, night: null};  // {buf, src, g}
const curve = v => v * v;              // perceived loudness: sliders feel even

function save() { try { localStorage.setItem(PREF, JSON.stringify(vols)); } catch (e) {} }
function applyVolumes() {
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(curve(vols.master), t, 0.03);
  musicBus.gain.setTargetAtTime(curve(vols.music), t, 0.03);
  sfxBus.gain.setTargetAtTime(curve(vols.sfx), t, 0.03);
}

export function init() {
  if (started || MUTED) return;
  started = true;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); hid = ctx.createGain(); musicBus = ctx.createGain(); sfxBus = ctx.createGain();
    musicBus.connect(hid); sfxBus.connect(hid); hid.connect(master); master.connect(ctx.destination);
    hid.gain.value = hidden ? 0 : 1; applyVolumes();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    loadAll(); setInterval(tick, 1000);
    if (!hidden) scheduleMusic(1.5);
  } catch (e) { ctx = null; }
}

function decode(url) {
  return fetch(url).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); })
    .then(ab => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej))).catch(() => null);
}
function loadAll() {
  for (const name in SFX) {
    const n = SFX[name][0]; bufs[name] = []; last[name] = [-9, -9, -9];
    for (let i = 1; i <= n; i++) decode(BASE + 'sfx/' + name + (n > 1 ? '_' + i : '') + '.ogg').then(b => { if (b) bufs[name].push(b); });
  }
  for (const k of ['day', 'night']) decode(BASE + 'ambience/' + k + '.ogg').then(b => { if (b) { amb[k] = {buf: b, src: null, g: null}; startAmb(k); } });
}

// ---------- ambience: two seamless loops, one audible at a time (slow crossfade) ----------
function startAmb(k) {
  const a = amb[k]; if (!ctx || !a || a.src) return;
  a.g = ctx.createGain(); a.g.gain.value = 0; a.g.connect(sfxBus);
  a.src = ctx.createBufferSource(); a.src.buffer = a.buf; a.src.loop = true; a.src.connect(a.g); a.src.start();
  fadeAmb();
}
function fadeAmb(tc = 2.5) {
  if (!ctx) return;
  const duck = scene === 'farm' ? 1 : 0.25;
  for (const k of ['day', 'night']) { const a = amb[k]; if (a && a.g) a.g.gain.setTargetAtTime((k === 'night') === night ? duck : 0, ctx.currentTime, tc); }   // ~6 s crossfade (about 1 s when the scene changes)
}

// ---------- one-shot sounds ----------
function play(name, vol = 1, rate = 1) {
  if (!ctx || hidden) return;
  const list = bufs[name]; if (!list || !list.length) return;
  const now = ctx.currentTime, l = last[name];
  if (now - l[0] < 0.15) return;               // at most 3 per 150 ms
  l[0] = l[1]; l[1] = l[2]; l[2] = now;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = list[list.length > 1 ? (Math.random() * list.length) | 0 : 0];
  src.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
  g.gain.value = vol * SFX[name][1] * (0.9 + Math.random() * 0.2);
  src.connect(g); g.connect(sfxBus); src.start();
}
function playLater(name, vol, ms) { setTimeout(() => play(name, vol), ms); }

export function fx(name, vol = 1, rate = 1) { if (name in SFX) play(name, vol, rate); }   // a named one-shot at a pitch (the land-rise wave)
export function ui(name) { const s = UI_MAP[name]; if (s) play(s); }

const GOLD = /^\+\d+$/;
export function onEvents(events) {
  if (!ctx || scene !== 'farm' || !events || !events.length) return;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    switch (e.type) {
      case 'tile': {
        // sim.js tags each tile change with what happened (what: pick | plant | water | till | clear | path | item | grow | sprinkle)
        const w = e.what;
        if (w === 'pick') play('pick', PET);
        else if (w === 'plant' || w === 'item') play('plant', PET);
        else if (w === 'water') play('water', 0.35);
        else if (w === 'path') play('place', 0.6);
        else if (w === 'till' || w === 'clear') play('dig', PET);   // grow and sprinkle stay silent (spray has its own sound)
        break;
      }
      case 'float': {
        const t = e.text;
        if (typeof t !== 'string') break;
        if (GOLD.test(t) || t.startsWith('treasure')) play('coin', 0.8);
        else if (t.startsWith('-') && t.endsWith(' food')) play('eat', PET);
        else if (t.startsWith('+') && t.endsWith(' food')) play('cook', PET);
        break;
      }
      case 'hit':
        if (e.k === 'tree') { play('chop', PET); if (e.last) playLater('treefall', 0.8, 160); }
        else { play('mine', PET); if (e.last) playLater('rockbreak', 0.8, 60); }
        break;
      case 'spray': play('water', 0.5); break;
      case 'hatch': play('hatch'); break;
      case 'level': play('levelup'); break;
      case 'tool': play('goal'); break;
      case 'order': if (e.done) play('goal'); break;
      case 'build': play('place'); playLater('hammer', 0.8, 220); playLater('hammer', 0.6, 560); break;
      case 'built': play('built'); break;
      case 'catch': play('catch', PET); break;
      case 'critter': if (e.caught) play(e.ok ? 'net' : 'deny', e.ok ? 1 : 0.6); break;
      case 'hive': play('honey', PET); break;
      case 'ground': play('place', 0.7); break;
      default: break;
    }
  }
}

// ---------- music: stream one track at a time, with gaps of ambience only ----------
let mus = null;            // {el, node, g, isNight}
let gapUntil = 0, lastTrack = '', timer = 0, bag = [];
function nextDay() {
  if (!bag.length) { bag = DAY_TRACKS.slice().sort(() => Math.random() - 0.5); if (bag[0] === lastTrack) bag.push(bag.shift()); }
  return bag.shift();
}
function scheduleMusic(sec) { gapUntil = performance.now() + sec * 1000; }
function startTrack() {
  if (!ctx || mus) return;
  const isNight = night, name = isNight ? NIGHT_TRACK : nextDay();
  try {
    const el = new Audio(BASE + 'music/' + name + '.ogg'); el.preload = 'auto';
    const node = ctx.createMediaElementSource(el), g = ctx.createGain();
    node.connect(g); g.connect(musicBus);
    const m = {el, node, g, isNight, fading: false};
    el.addEventListener('ended', () => endTrack(m, 20 + Math.random() * 40));
    el.addEventListener('error', () => endTrack(m, 30));
    mus = m; lastTrack = name;
    el.play().catch(() => endTrack(m, 30));
  } catch (e) { mus = null; scheduleMusic(30); }
}
function endTrack(m, gap) {
  if (mus !== m) return;
  mus = null;
  try { m.el.pause(); m.el.removeAttribute('src'); m.el.load(); m.node.disconnect(); m.g.disconnect(); } catch (e) {}
  scheduleMusic(gap);
}
function tick() {
  if (!ctx) return;
  if (ctx.state === 'suspended' && !hidden) ctx.resume().catch(() => {});
  if (hidden || scene !== 'farm') return;
  if (!mus) { if (performance.now() >= gapUntil) startTrack(); return; }
  const m = mus;
  const dur = isFinite(m.el.duration) ? m.el.duration : TRACK_SEC;   // Chrome reports Infinity for streamed Ogg Opus
  if (m.isNight !== night && !m.fading && dur - m.el.currentTime > 60) {   // the day turned: fade the old track out
    m.fading = true; m.g.gain.setTargetAtTime(0, ctx.currentTime, 1.8);   // ~6 s
    setTimeout(() => endTrack(m, 2 + Math.random() * 3), 6500);
  }
}

// ---------- scenes and the battle music ----------
const BM_LEVEL = 0.8;   // battle.ogg is -14 LUFS, the farm tracks about -16
let bm = null, bmBuf = null, bmTry = false;   // bm: {src, g}, the battle loop being played
function loadBattleMusic() {
  if (!ctx || bmBuf || bmTry) return; bmTry = true;
  decode(BASE + 'music/battle.ogg').then(b => { bmTry = false; if (!b) return; bmBuf = b; if (scene === 'battle') startBattleMusic(); });   // the whole file is one seamless loop
}
function startBattleMusic() {
  if (!ctx || bm || !bmBuf) return;
  const g = ctx.createGain(); g.gain.value = 0; g.connect(musicBus);
  const src = ctx.createBufferSource(); src.buffer = bmBuf; src.loop = true;
  src.connect(g); src.start(); g.gain.setTargetAtTime(BM_LEVEL, ctx.currentTime, 0.35);
  bm = {src, g};
}
function stopBattleMusic(tc = 0.35) {
  const m = bm; if (!m) return; bm = null;
  try { m.g.gain.setTargetAtTime(0, ctx.currentTime, tc); } catch (e) {}
  setTimeout(() => { try { m.src.stop(); m.src.disconnect(); m.g.disconnect(); } catch (e) {} }, 2000);
}
export function battleEnd() { stopBattleMusic(0.25); }   // the result shows: the loop gives way to the sting

export function setScene(v) {
  if (v !== 'route' && v !== 'battle') v = 'farm';
  if (v === scene) return;
  const was = scene; scene = v;
  if (!ctx) return;
  fadeAmb(0.35);
  if (v !== 'battle') stopBattleMusic();
  if (v === 'battle') { loadBattleMusic(); startBattleMusic(); }
  if (v === 'farm') {   // back home: the paused track fades in again (or the next one starts after a short gap)
    if (mus && mus.paused) { const m = mus; m.paused = false; m.el.play().catch(() => endTrack(m, 3)); m.g.gain.cancelScheduledValues(ctx.currentTime); m.g.gain.setTargetAtTime(1, ctx.currentTime, 0.35); }
    else if (!mus) scheduleMusic(1.5);
  } else if (was === 'farm' && mus && !mus.paused) {   // leaving: about 1 s fade, then the track waits
    const m = mus; m.g.gain.cancelScheduledValues(ctx.currentTime); m.g.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
    setTimeout(() => { if (mus === m && scene !== 'farm') { m.paused = true; try { m.el.pause(); } catch (e) {} } }, 1200);
  }
}

export function setNight(v) {
  v = !!v; if (v === night) return;
  night = v; fadeAmb();
}
export function setHidden(v) {
  v = !!v; if (v === hidden) return;
  hidden = v;
  if (!ctx) return;
  hid.gain.cancelScheduledValues(ctx.currentTime);
  hid.gain.setTargetAtTime(v ? 0 : 1, ctx.currentTime, 0.2);   // ~0.8 s
  if (!v && ctx.state === 'suspended') ctx.resume().catch(() => {});
}
export function setVolume(kind, v) {
  if (!(kind in vols) || typeof v !== 'number' || isNaN(v)) return;
  vols[kind] = Math.min(1, Math.max(0, v)); save(); applyVolumes();
}
export function getVolume(kind) { return kind in vols ? vols[kind] : 0; }
