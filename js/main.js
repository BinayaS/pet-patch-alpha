// Wires the model, the view and the UI together. The sim runs while the game is open (in front or in a background
// tab), never while it is closed. The UI copies the layout of Rusty's Retirement: a 3D farm diorama on the "desktop", a
// blue wallet bar, a right-docked menu with a stamped tab column, a vertical tab label, a grid of slots and a dark INFO panel.
import {SHEETS, CROPS, ORCHARD, FISH, PETS, TRAIN, ICON, produceArt, EGG_COL, BUILDINGS, BUILD_ORDER, UPGRADES, FOOD_PRICE, WET_FOR,
  MAX_GAP, ITEMS, SKILLS, SKILL_ORDER, PERKS, RECIPES, WORKS, WORK_LABELS, SUB_LABELS, FARMER, LANDS, NEEDS, QUARRY, SAPLING_COST, BUSH_PLANT, TOOLS, TOOL_ORDER, TIERS, toolArt, USES, ITEM_DESC, EXPEDITIONS,
  EXPEDITION_ORDER, MAX_CREW, PET_LV, recipesFor, ORES, BUSHES, FEATURES, CRITTERS, CRITTER_ORDER, DECOR_ORDER, BUILD_TABS, buildCat, ITEM_TABS, itemTab, CHARM, HIVE, FLOWER_COST, CLEAR_COST,
  NET_ART, FLOWER_ART, DAY, nightness, isNight, ROAD, PLOT_YIELD, CHUNK, UNLOCKS, GRADES, MUTATIONS, MUTATION_ORDER, GREENHOUSE, SOIL, MOOD, STATS, STAT_ORDER, TRAITS, REGROW_G,
  MASTERY, MASTERY_MARKS, STAR_ART, WS_MADE, WS_MAX, wsSlots, wsSpeed, WAGON, TRADE, TRADE_BY_ID} from './data.js';
import {GOALS, LOG_PAGES, logEntry, checkGoals, goalDone, pageDone, nextGoals} from './goals.js';
import * as S from './sim.js';
import * as A from './audio.js';
import {loadSheets, createView, iconCanvas, addSheet} from './view.js';
import {CABS, CAB, ARCADE_BONUS, ARCADE} from './arcade.js';
import {initRouteUI} from './route-ui.js';
import {BADGES, RIBBON_STALL, ROUTES} from './route-data.js';
import * as V from './voyage.js';
let RUI = null;   // Sky Routes (js/route-ui.js): the Battle Ring's VOYAGE section, the route map, the Journal's Badges and Field Guide pages
import {initArcadeUI} from './arcade-ui.js';
import {createFrameClock} from './frame_clock.js';
import {CHANGELOG} from './changelog.js';
import {initLandMap} from './landmap.js';

if (typeof THREE === 'undefined') { document.getElementById('err').style.display = 'block'; throw new Error('three.js missing'); }

// Test mode (?dev&test, tests only, players never load it): the game does not run by itself. Its clock is virtual, no timer or
// animation frame moves it, and __pp.step(frames, dt) advances it exactly (the same tick() the real loop runs). New farm = fixed seed.
const TEST = (q => q.has('dev') && q.has('test'))(new URLSearchParams(location.search));
let vclock = 0;   // virtual seconds, TEST only
if (TEST) { const p0 = performance.now(), d0 = Date.now(); performance.now = () => p0 + vclock * 1000; Date.now = () => d0 + vclock * 1000; }

const VERSION = 'v1.29.2';
const VER_LABEL = 'PRE-ALPHA ' + VERSION;   // what the player sees (HUD and title); VERSION itself stays a plain version string
// the title menu shows on page load, never for the agent tools (?dev or ?test); ?title forces it
const ss = {get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }, del(k) { try { sessionStorage.removeItem(k); } catch (e) {} }};
const QS = new URLSearchParams(location.search), agentPage = QS.has('dev') || QS.has('test');
const skipTitle = ss.get('bramble.skiptitle') === '1', newFarmFlag = ss.get('bramble.newfarm') === '1';   // set when a slot switch reloads the page
ss.del('bramble.skiptitle'); ss.del('bramble.newfarm');
let titled = !skipTitle && (QS.has('title') || !agentPage);
const $ = id => document.getElementById(id);
// a phone or tablet (no mouse): the game says "tap" instead of "click"
const coarse = matchMedia('(pointer: coarse)').matches;
const say = t => coarse ? t.replace(/\bClick/g, 'Tap').replace(/\bclick/g, 'tap').replace(/\bCLICK/g, 'TAP') : t;
let s = null, view = null, tool = null, selected = null, tab = 'crops', menuOpen = false, hover = null, qtyI = 0;
let selP = null;   // the planted plot clicked in the world ('x,z'): its plant panel
let wDrag = null, wSwallow = false;   // the work card being dragged (see wDown); true for the click that ends a drag
let relAsk = null;  // the pet id whose RELEASE question is open
let selB = null, selCard = null;   // the building clicked in the world (info panel), and the card picked in the drawer (detail pane)
let tripTo = 'grove', tripCrew = new Set();          // the balloon panel's picks (not saved)
let petView = 'cards', petSort = {col: 'name', dir: 1}, taskPick = null, taskOpen = null;   // Pets tab: cards, the SHEET table or the TASKS list (the view is remembered, set once pref is ready); taskPick: the agent whose work picker is open; taskOpen: the one row whose chips are open on a phone
let markOn = true;                                  // axe / pick drag: the first cell decides mark or unmark
const QTY = [1, 10, 100];

// ---------- saves ----------
// bramble.save is the game. Older saves (petpatch.v2) are migrated and their raw text is kept in bramble.backup.v2.
// bramble.save.bak is a known-good copy (refreshed every 5 minutes); bramble.save.broken keeps text that failed to load.
// A save from a newer version is never loaded or overwritten: the game runs read-only and says so.
const OLD = 'petpatch.v2', OLD_BAK = 'bramble.backup.v2';
let readOnly = false, saveBlocked = false, lastSaved = 0;
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return e; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const pref = {get(k, d) { return ls.get('bramble.pref.' + k) ?? d; }, set(k, v) { ls.set('bramble.pref.' + k, v); }};
let tasksPop = pref.get('tasks', '') === '1';   // the TASKS popover beside the pet panel: open or closed, remembered across pets and visits
// colour theme (Settings: light / dark / auto), a UI preference kept in localStorage like the volumes, not in the save
const THEMES = ['light', 'dark', 'auto'];
const theme = () => { const m = pref.get('theme', 'light'); return THEMES.includes(m) ? m : 'light'; };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => window.applyTheme());
// ---------- keyboard bindings (Settings > CONTROLS) ----------
// One table of the rebindable actions, two slots each (primary, alt), kept per player in the prefs (`bramble.pref.keys`, JSON
// {action: [key, key]}, key = KeyboardEvent.key lowercased), never in the farm save. Escape and the seed slots 1-9 are fixed.
// A missing or broken pref falls back to the defaults per action.
const KEYBINDS = [
  {id: 'up', name: 'MOVE UP', def: ['w', 'arrowup']}, {id: 'down', name: 'MOVE DOWN', def: ['s', 'arrowdown']},
  {id: 'left', name: 'MOVE LEFT', def: ['a', 'arrowleft']}, {id: 'right', name: 'MOVE RIGHT', def: ['d', 'arrowright']},
  {id: 'menu', name: 'MENU', def: ['m', '']}, {id: 'rotate', name: 'ROTATE / RESET VIEW', def: ['r', '']},
  {id: 'zin', name: 'ZOOM IN', def: ['=', '+']}, {id: 'zout', name: 'ZOOM OUT', def: ['-', '_']},
  {id: 'hoe', name: 'HOE', def: ['h', '']}, {id: 'axe', name: 'AXE', def: ['x', '']}, {id: 'pick', name: 'PICKAXE', def: ['p', '']},
  {id: 'net', name: 'NET', def: ['n', '']}, {id: 'flower', name: 'FLOWERS', def: ['f', '']}, {id: 'road', name: 'ROAD', def: ['t', '']},
  {id: 'look', name: 'LOOK', def: ['l', '']}, {id: 'map', name: 'LAND MAP', def: ['k', '']},
];
const KEY_DIR = {up: 'w', down: 's', left: 'a', right: 'd'};   // the names view.js reads in view.keys
const KEY_TOOL = ['hoe', 'axe', 'pick', 'net', 'flower', 'road', 'look'];
let keyMap = new Map();   // key -> action id
const kbGet = () => { let p = {}; try { p = JSON.parse(pref.get('keys', '{}')) || {}; } catch (err) {} return Object.fromEntries(KEYBINDS.map(a => [a.id, [0, 1].map(i => typeof p[a.id]?.[i] === 'string' ? p[a.id][i] : a.def[i])])); };
let kbNow = kbGet();
const kbRebuild = () => { keyMap = new Map(); for (const a of KEYBINDS) for (const k of kbNow[a.id]) if (k && !keyMap.has(k)) keyMap.set(k, a.id); };
const kbSave = () => { pref.set('keys', JSON.stringify(kbNow)); kbRebuild(); };
kbRebuild();
const KEY_NAMES = {arrowup: 'UP', arrowdown: 'DOWN', arrowleft: 'LEFT', arrowright: 'RIGHT', ' ': 'SPACE', enter: 'ENTER', tab: 'TAB', backspace: 'BACKSPACE', delete: 'DELETE', pageup: 'PAGEUP', pagedown: 'PAGEDOWN', home: 'HOME', end: 'END', insert: 'INSERT'};
const keyName = k => k ? (KEY_NAMES[k] || k.toUpperCase()) : 'NONE';
const KEY_MODS = ['shift', 'control', 'alt', 'meta', 'altgraph', 'capslock', 'os', 'dead', 'unidentified'];
let keysOpen = false;   // Settings shows the key list instead of the settings
let kbWait = null;   // {at: 'action:slot', act, slot} while a slot waits for its key
function kbPaint() {
  for (const b of document.querySelectorAll('#grid [data-kb]')) {
    const [id, i] = b.dataset.kb.split(':'), w = kbWait && kbWait.at === b.dataset.kb;
    b.textContent = w ? '...' : keyName(kbNow[id][+i]); b.classList.toggle('on', !!w);
  }
}
const kbStop = () => { if (kbWait) { kbWait = null; kbPaint(); } };
function kbHtml() {
  return `<div class="set"><button class="sb" data-act="keyback">BACK</button><button class="sb" data-act="keyreset">RESET KEYS</button></div>
    <div class="kbp">${KEYBINDS.map(a => `<div class="kr"><span>${a.name}</span>${[0, 1].map(i => `<button class="sb kb" data-kb="${a.id}:${i}" aria-label="${a.name} key ${i + 1}">${keyName(kbNow[a.id][i])}</button>`).join('')}</div>`).join('')}</div>`;
}
addEventListener('keydown', e => {   // capture phase: while a slot waits, this key is the answer and the game's own hotkeys stay off
  if (!kbWait) return;
  if (!document.querySelector('#grid [data-kb]')) { kbWait = null; return; }
  e.preventDefault(); e.stopPropagation(); if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (KEY_MODS.includes(k)) return;
  const {act, slot} = kbWait;
  if (k === 'escape') { kbStop(); return; }
  if (k === 'backspace' || k === 'delete') kbNow[act][slot] = '';
  else if (/^[1-9]$/.test(k)) { A.ui('deny'); return; }   // the seed slots are fixed
  else { for (const a of KEYBINDS) for (const i of [0, 1]) if (kbNow[a.id][i] === k) kbNow[a.id][i] = ''; kbNow[act][slot] = k; }
  kbWait = null; kbSave(); kbPaint(); A.ui('click');
}, true);
// ---------- save slots ----------
// Up to 99 farms. The farm you are playing lives in localStorage (bramble.save.<id>, written at once, so closing the tab never loses
// progress) and is copied to IndexedDB on every save; every other farm lives only in IndexedDB (localStorage holds about 5 MB).
// A small list in localStorage (bramble.slots) holds each farm's name and summary, so the picker never opens a whole save.
// The old single save (bramble.save) becomes slot 1; its keys stay until slot 1 has saved once. ?dev and ?test pages use slot 1.
const SLOT_MAX = 99, IDX = 'bramble.slots', LEGACY = ['bramble.save', 'bramble.save.bak', 'bramble.save.broken'];
const metaOf = st => ({day: Math.floor(st.time / DAY) + 1, fl: S.farmLevel(st), coins: Math.floor(st.coins), pets: st.agents.filter(a => a.kind !== 'farmer').length, play: Math.floor(st.time)});
const readIdx = () => { try { const j = JSON.parse(ls.get(IDX)); if (j && Array.isArray(j.list)) return j; } catch (e) {} return null; };
let idx = readIdx();
const writeIdx = () => { const r = ls.set(IDX, JSON.stringify(idx)); if (r !== true && !writeIdx.w) { writeIdx.w = 1; toast('Could not write the farm list: the browser storage is full or blocked.', 7000, 3); } };
// Several tabs write the list. Never write an old copy: read the list again, apply this tab's change, write it, all in one step.
function updIdx(fn) { const f = readIdx(); if (f) idx = f; fn(idx); writeIdx(); }
if (!idx) {
  idx = {cur: null, next: 1, list: []};
  const lg = ls.get(LEGACY[0]);
  if (lg || ls.get(OLD) || agentPage) {
    const e = {id: 1, name: 'FARM 1', made: Date.now(), at: 0}; idx.list.push(e); idx.next = 2; idx.cur = 1;
    if (lg) { ls.set('bramble.save.1', lg); for (const k of ['.bak', '.broken']) { const v = ls.get('bramble.save' + k); if (v) ls.set('bramble.save.1' + k, v); } try { Object.assign(e, metaOf(S.deserialize(lg))); } catch (err) {} }
  }
  writeIdx();
}
if (agentPage && !idx.list.some(e => e.id === 1)) { idx.list.push({id: 1, name: 'FARM 1', made: Date.now(), at: 0}); idx.next = Math.max(idx.next, 2); }
const entryOf = id => idx.list.find(e => e.id === id);
const byPlayed = () => [...idx.list].sort((a, b) => (b.at || b.made || 0) - (a.at || a.made || 0));
// the farm in memory (null: a new farm nobody has picked yet). Each tab keeps its own farm in sessionStorage (a reload stays on it);
// a new tab starts on the farm played last.
let curId = agentPage && !QS.has('title') ? 1 : entryOf(+ss.get('bramble.tab')) ? +ss.get('bramble.tab') : entryOf(idx.cur) ? idx.cur : (byPlayed()[0] || {}).id ?? null;
if (curId != null && !agentPage) ss.set('bramble.tab', String(curId));
let KEY, BAK, BROKEN, memClean = true, lostSlot = false;
const setKeys = () => { KEY = 'bramble.save.' + (curId ?? 'none'); BAK = KEY + '.bak'; BROKEN = KEY + '.broken'; };
setKeys();
const backupKey = v => 'bramble.backup.' + (curId === 1 ? '' : 's' + curId + '.') + 'v' + v;
// IndexedDB: one store, key = slot id (a number) for a save, 'b' + id for its backup; each value is {txt, at}
let dbp = null;
const idb = () => dbp || (dbp = new Promise((res, rej) => { try { const r = indexedDB.open('bramble', 1); r.onupgradeneeded = () => r.result.createObjectStore('saves'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
const idbDo = (mode, fn) => idb().then(db => new Promise((res, rej) => { const tx = db.transaction('saves', mode), r = fn(tx.objectStore('saves')); tx.oncomplete = () => res(r && r.result); tx.onerror = tx.onabort = () => rej(tx.error); }));
const idbGet = k => idbDo('readonly', st => st.get(k)), idbPut = (k, v) => idbDo('readwrite', st => st.put(v, k)), idbDel = k => idbDo('readwrite', st => st.delete(k));
function idbFail(e) { console.warn('IndexedDB:', e); if (!idbFail.w) { idbFail.w = 1; toast('Extra farm slots could not be stored: the browser storage failed. Your current farm is still saved.', 8000, 3); } }
const idbLast = {};
function idbSave(id, txt, at) { if (idbLast[id] === txt) return; idbLast[id] = txt; idbPut(id, {txt, at}).catch(e => { idbLast[id] = null; idbFail(e); }); }
// before the first load: if IndexedDB holds a newer copy of this farm than localStorage (or localStorage has none), use it
async function prepareSlot() {
  if (curId == null) return;
  const e = entryOf(curId);
  try {
    const rec = await idbGet(curId), have = ls.get(KEY);
    if (rec && rec.txt && (!have || (e && rec.at > (e.at || 0)))) { ls.set(KEY, rec.txt); const b = await idbGet('b' + curId); if (b && b.txt && !ls.get(BAK)) ls.set(BAK, b.txt); }
    else if (!rec && !have && e && e.at && !(curId === 1 && ls.get(OLD))) lostSlot = true;
  } catch (err) { idbFail(err); if (!ls.get(KEY) && e && e.at) lostSlot = true; }
}
petView = ['sheet', 'tasks'].includes(pref.get('petview', 'cards')) ? pref.get('petview', 'cards') : 'cards';
let areasOn = pref.get('areas', '0') === '1';   // Pets tab AREAS: show every home's work area in the world (a view setting, not in the save)
let areasKey = '';
function syncAreas() {   // the work areas the world shows: the open pet's, every home's while AREAS is on (the placing ghost adds its own in view.js)
  if (!s) return;
  const rects = [], seen = new Set(), add = h => { if (!h) return; const r = S.zoneRect(h), k = r.join(); if (!seen.has(k)) { seen.add(k); rects.push(r); } };
  const pid = menuOpen && tab === 'pets' ? (selCard && selCard.startsWith('pet:') ? +selCard.slice(4) : null) : selected;
  const pa = pid != null ? s.agents.find(a => a.id === pid && a.kind !== 'farmer') : null; if (pa) add(S.homeOf(s, pa));
  if (areasOn) for (const h of S.areaHomes(s)) add(h);
  const k = areasOn + '|' + rects.join(';'); if (k === areasKey) return; areasKey = k; view.setAreas(rects, areasOn);
}
function load() {
  const cur = ls.get(KEY), old = !cur && curId === 1 && ls.get(OLD), bak = ls.get(BAK);
  for (const [src, txt] of [[KEY, cur], [OLD, old], [BAK, bak]]) {
    if (!txt) continue;
    try {
      // an older save is migrated: keep its raw text once (bramble.backup.v<version>) in case a migration is wrong
      if (src !== OLD) { let v = null; try { v = JSON.parse(txt).v; } catch (e) {} if (Number.isInteger(v) && v < S.SAVE_VERSION && !ls.get(backupKey(v))) ls.set(backupKey(v), txt); }
      const st = S.deserialize(txt);
      if (src === OLD) { if (!ls.get(OLD_BAK)) ls.set(OLD_BAK, txt); toast('Your farm moved to the new version. Crops now go into storage, and buildings build themselves.', 8000); }
      if (src === BAK) { if (cur) ls.set(BROKEN, cur); toast('Your last save could not be read, so the backup from a few minutes earlier was loaded.', 8000); }
      if (src === KEY) ls.set(BAK, txt);   // it loaded fine: keep it as the backup
      for (const msg of st._news || []) toast(msg, 9000, 2);   // what a migration wants said once (the Dewberry bush for hive farms)
      delete st._news;
      return st;
    } catch (e) {
      if (e.code === 'newer') {
        readOnly = true;
        banner('This farm was saved by a newer version of the game. Reload the page to get it. Until then nothing here is saved.');
        return S.newGame();
      }
      console.warn('save from', src, 'not loaded:', e.message);
    }
  }
  if (cur) { ls.set(BROKEN, cur); toast('Your save could not be read. It was kept aside, and a new farm started.', 8000); }
  return S.newGame(TEST ? 1234 : undefined);
}
function save(force) {
  if (!s || readOnly || !active || saveBlocked || curId == null) return false;
  const bad = S.checkSave(s);
  if (bad.length) {   // never write broken state over a good save
    saveBlocked = true; console.error('save blocked:', bad);
    banner('Something went wrong, so the game stopped saving to protect your farm. Reload the page to continue.');
    return false;
  }
  const txt = S.serialize(s), r = ls.set(KEY, txt);
  if (r !== true) { if (!save.warned) { save.warned = true; toast('Could not save: the browser storage is full or blocked.', 7000); } return false; }
  lastSaved = Date.now();
  updIdx(i => { const e = i.list.find(x => x.id === curId); if (e) Object.assign(e, metaOf(s), {at: lastSaved}); });
  if (curId === 1 && ls.get(LEGACY[0]) !== null) for (const k of LEGACY) ls.del(k);   // slot 1 has saved: the old single-save keys can go
  idbSave(curId, txt, lastSaved);
  return true;
}
function backup() { if (save()) { const b = ls.get(KEY); ls.set(BAK, b); idbPut('b' + curId, {txt: b, at: Date.now()}).catch(idbFail); } }
function exportSave() {
  save(); const txt = S.serialize(s);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], {type: 'application/json'}));
  a.download = 'bramble-farm-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
  toast('Save downloaded (and copied).');
}
async function importSave(txt) {
  let st; try { st = S.deserialize(txt); } catch (e) { toast(e.code === 'newer' ? 'That save is from a newer version of the game.' : 'That is not a farm save.'); return; }
  if (!await askBox(`Load this farm (${Math.floor(st.coins)} coins, ${st.agents.length - 1} pets)? It replaces your current farm: export that first to keep it.`)) return;
  backup(); ls.set(KEY, S.serialize(st)); location.reload();
}

// ---------- one tab at a time ----------
// The lock is per farm: two tabs running the same farm would overwrite each other's saves, two tabs on two farms do not.
// The first tab plays a farm; another tab on that farm shows a button to move it there (the first one saves and stops),
// and a button to open a different farm here. Every channel message carries the farm id.
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('bramble') : null;
let active = true;
const probes = new Set(), claims = new Set();
if (bc) bc.onmessage = ({data: m}) => {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hello') { if (active && curId != null) bc.postMessage({t: 'here', id: curId}); }   // every playing tab says which farm it holds
  else if (m.t === 'here') { for (const w of [...probes]) { w.found.add(m.id); if (w.want === m.id) w.done(); } }
  else if (m.t === 'takeover') { if (active && curId === m.id) { save(); pause(); bc.postMessage({t: 'released', id: m.id}); } }
  else if (m.t === 'released') { for (const c of [...claims]) if (c.id === m.id) c.done(); }
};
// which farms are open in other tabs: a Set of ids; a farm with no answer within 300 ms is free (`want`: stop early when it answers)
const probe = want => !bc ? Promise.resolve(new Set()) : new Promise(res => {
  const w = {want, found: new Set(), done() { if (probes.delete(w)) res(w.found); }}; probes.add(w); setTimeout(w.done, 300); bc.postMessage({t: 'hello'});
});
// ask the tab that plays farm `id` to save and stop; resolves when it has (or after 1.2 s)
const claim = id => new Promise(res => { const c = {id, done() { if (claims.delete(c)) res(); }}; claims.add(c); setTimeout(c.done, 1200); bc.postMessage({t: 'takeover', id}); });
function pause() {
  active = false;
  banner('Your farm is open in another tab, so it is paused here.', 'PLAY HERE', () => { claim(curId).then(() => location.reload()); }, 'OTHER FARM', () => { showTitle(); setPick(true); });
}
// best effort when the tab closes: the farm is in localStorage (written at once), and its IndexedDB copy is brought up to date
addEventListener('pagehide', () => { if (!TEST) try { save(); } catch (e) {} });
// the list is shared: another tab made, renamed or deleted a farm
addEventListener('storage', e => {
  if (e.key !== IDX) return;
  const f = readIdx(); if (!f) return; idx = f;
  if ($('tCard').classList.contains('pick') && !pk.mode) renderSlots();
});
// show or hide a piece of UI with a short eased slide and fade (.a-in / .a-out); shown means it has the class `on`.
// replay: play the slide again even if it is already showing (a new toast).
function showUI(el, on, replay) {
  const vis = el.classList.contains('on') && !el.classList.contains('a-out');
  if (on === vis && !(on && replay)) return;
  clearTimeout(el._aT); el.classList.remove('a-in', 'a-out');
  if (on) { el.classList.add('on'); void el.offsetWidth; el.classList.add('a-in'); el._aT = setTimeout(() => el.classList.remove('a-in'), 250); }
  else { el.classList.add('a-out'); el._aT = setTimeout(() => el.classList.remove('on', 'a-out'), 150); }
}
const shownUI = el => el.classList.contains('on') && !el.classList.contains('a-out');
// v1.3: play a one-shot CSS animation again (a-hop: a number changed, a-pick: a slot was picked, a-swap: a new tab)
function replay(el, cls) {
  if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  clearTimeout(el['_' + cls]); el['_' + cls] = setTimeout(() => el.classList.remove(cls), 400);
}
function banner(text, btn, fn, btn2, fn2) {
  const b = $('banner'); b.innerHTML = ''; b.append(text);
  for (const [t, f] of [[btn, fn], [btn2, fn2]]) if (t) { const x = document.createElement('button'); x.className = 'sb'; x.textContent = t; x.onclick = f; b.append(x); }
  showUI(b, true);
}
// whole UI pixels: a CSS position or size is a multiple of 2 (one UI pixel = 2 CSS px = a whole number of device px)
function g2(v) { return Math.round(v / 2) * 2; }
// the game's own ask box: replaces confirm() and prompt() (they draw in the system font). Returns a Promise:
// a confirm gives true/false, a prompt (opts.input) gives the text or null. Enter accepts, Esc cancels; the page behind gets no keys.
let askNode = null;
function askBox(text, opts = {}) {
  if (!askNode) {
    askNode = document.createElement('div'); askNode.id = 'askm'; askNode.setAttribute('role', 'dialog'); askNode.setAttribute('aria-modal', 'true');
    askNode.innerHTML = '<div class="am-p panel"><p class="am-t"></p><input class="sin am-in" type="text" autocomplete="off" spellcheck="false"><div class="am-b"><button class="tbtn go am-ok"><span>OK</span></button><button class="tbtn am-no"><span>CANCEL</span></button></div></div>';
    document.body.appendChild(askNode);
  }
  const n = askNode, pan = n.firstChild, inp = n.querySelector('.am-in'), ok = n.querySelector('.am-ok'), no = n.querySelector('.am-no');
  n.querySelector('.am-t').textContent = text; inp.style.display = opts.input ? '' : 'none'; inp.value = '';
  n.classList.add('on');
  pan.style.top = g2(Math.max(8, (innerHeight / uiZ() - pan.offsetHeight) / 2)) + 'px';
  return new Promise(res => {
    const done = v => { removeEventListener('keydown', key, true); ok.onclick = no.onclick = null; n.classList.remove('on'); res(v); };
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); done(opts.input ? null : false); }
      else if (e.key === 'Enter' && e.target !== no) { e.preventDefault(); done(opts.input ? inp.value : true); }
      e.stopPropagation();   // no game shortcuts while the box is open
    };
    addEventListener('keydown', key, true);
    ok.onclick = () => done(opts.input ? inp.value : true); no.onclick = () => done(opts.input ? null : false);
    (opts.input ? inp : ok).focus();
  });
}

// ---------- formatting, toasts ----------
const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : String(Math.floor(n));
const clock = sec => `${Math.floor(sec / 60)}m:${String(Math.round(sec % 60)).padStart(2, '0')}s`;
const NEAR_NAME = {flower: 'wild flowers', fpot: 'flower pots', bush: 'bushes', crop: 'crops', orchard: 'orchard plants', tree: 'trees', fishpond: 'fish ponds', pond: 'ponds', rock: 'rocks', lamp: 'lamps'};
const secs = sec => sec >= 60 ? clock(sec) : Math.ceil(sec) + 's';
let toastT = 0, toastUntil = 0, toastPri = 0;
function toast(msg, ms = 2600, pri = 0) {
  if (titled) { if (pri >= 2) setTimeout(() => toast(msg, ms, pri), 500); return; }   // the title menu is up (the sign hangs over the toast): a milestone or level-up waits for the game, small hints are dropped
  if (pri < toastPri && Date.now() < toastUntil) {   // a level-up isn't hidden by a small hint
    if (pri >= 2) setTimeout(() => toast(msg, ms, pri), toastUntil - Date.now() + 300);   // a milestone or level-up waits its turn instead
    return;
  }
  const t = $('toast'), same = t.textContent === say(msg); if (!same) A.ui('toast'); t.textContent = say(msg); showUI(t, true, !same); clearTimeout(toastT);
  t.classList.toggle('gold', pri >= 2); if (pri >= 2 && !same) replay(t, 'a-glint');   // level-ups and milestones: a gold frame snaps in
  ms = Math.max(1800, Math.min(ms, 1500 + t.textContent.length * 40));   // reading time: about 25 characters a second, never longer than the caller asked
  toastPri = pri; toastUntil = Date.now() + ms; toastT = setTimeout(() => showUI(t, false), ms);
}
$('toast').addEventListener('click', () => { clearTimeout(toastT); toastUntil = 0; toastPri = 0; showUI($('toast'), false); });   // a tap puts it away

// ---------- little UI icons (our own 8x8 pixel art) ----------
const UI_CELLS = [
  ['..kkkk..', '.k....k.', '.k....k.', 'oooooooo', 'oooddooo', 'oooddooo', 'oooooooo', 'dddddddd'],   // 0 padlock
  ['...gg...', '.g.gg.g.', '..gggg..', 'ggg..ggg', 'ggg..ggg', '..gggg..', '.g.gg.g.', '...gg...'],   // 1 gear
  ['.....g.g', '.....ggg', '....ggg.', '...gg...', '..gg....', '.gg.....', 'gg......', 'g.......'],   // 2 wrench
  ['..kkkk..', '.kyyyyk.', 'kyykyyyk', 'kyykyyyk', 'kyykkkyk', 'kyyyyyyk', '.kyyyyk.', '..kkkk..'],   // 3 clock
  ['........', '.gg.gg..', '.gg.gg..', '........', '.gg.gg..', '.gg.gg..', '........', '........'],   // 4 menu
  ['........', '..ww....', '..wwww..', 'wwwwwww.', '..wwww..', '..ww....', '........', '........'],   // 5 arrow
  ['........', '.dddddd.', 'dooooood', 'dkkkkkkd', 'dooooood', 'dooooood', 'dooooood', '.dddddd.'],   // 6 box (storage)
  ['...y....', '..yyy...', 'yyyyyyy.', '.yyyyy..', '.yy.yy..', 'yy...yy.', '........', '........'],   // 7 star (skills)
  ['.kkkkkk.', 'k......k', 'k.gggg.k', 'k......k', 'k.ggg..k', 'k......k', 'k.gggg.k', '.kkkkkk.'],   // 8 page (goal)
  ['.gg..gg.', '.gg..gg.', '........', '.gg..gg.', '.gg..gg.', '........', '.gg..gg.', '.gg..gg.'],   // 9 grip (drag handle)
  ['........', '........', '...g.g..', '........', '...g.g..', '........', '...g.g..', '........'],   // 10 small grip (sub-task cards)
  ['.kkkkkk.', 'kdooooyk', 'kdoyyoyk', 'kdooooyk', 'kdoyyoyk', 'kdooooyk', '.kkkkkk.', '........'],   // 11 book (the Guide)
  ['..kkkk..', '.kbbbbk.', '.kbhbbk.', '.kbbbbk.', '..kkkkk.', '.....kdk', '......kk', '........'],   // 12 magnifier (the LOOK tool)
  ['kkkkkkkk', 'kyydydyk', 'kybdydyk', 'kbbdydyk', 'kybdyoyk', 'kyydyoyk', 'kyydydyk', 'kkkkkkkk'],   // 13 folded map (the land map)
];
const UI_PAL = {b: '#8ed0e8', h: '#ffffff', k: '#3b3435', o: '#ec8b2e', d: '#9c4a1c', g: '#6f6861', y: '#f2c14e', w: '#4b4446'};
function uiSheet() {
  const c = document.createElement('canvas'); c.width = UI_CELLS.length * 8; c.height = 8; const x = c.getContext('2d');
  UI_CELLS.forEach((rows, i) => rows.forEach((r, y) => [...r].forEach((ch, xx) => { if (UI_PAL[ch]) { x.fillStyle = UI_PAL[ch]; x.fillRect(i * 8 + xx, y, 1, 1); } })));
  return c;
}
const UI = {lock: ['ui8', 8, 0, 0], gear: ['ui8', 8, 1, 0], wrench: ['ui8', 8, 2, 0], clock: ['ui8', 8, 3, 0], menu: ['ui8', 8, 4, 0], arrow: ['ui8', 8, 5, 0],
  box: ['ui8', 8, 6, 0], star: ['ui8', 8, 7, 0], page: ['ui8', 8, 8, 0], grip: ['ui8', 8, 9, 0], grip2: ['ui8', 8, 10, 0], book: ['ui8', 8, 11, 0], mag: ['ui8', 8, 12, 0], map: ['ui8', 8, 13, 0]};
const icoMemo = new Map();
// icon names for the hover tooltip: art key -> name, filled once from the data tables (the first name set for a key wins, so hand names come first)
const artNames = new Map();
function artName(art) {
  if (!artNames.size) {
    const add = (a, n) => { if (a && n) { const k = a.join(','); if (!artNames.has(k)) artNames.set(k, n); } };
    for (const [k, n] of Object.entries({coin: 'Coins', food: 'Pet food', drop: 'Water', seeds: 'Seeds', sign: 'Clear', heart: 'Mood', star: 'Star'})) add(ICON[k], n);
    for (const [k, n] of Object.entries({lock: 'Locked', gear: 'Settings', wrench: 'Tools', clock: 'Time', box: 'Storage', star: 'Skills', page: 'Journal', book: 'Guide', mag: 'Look', map: 'Land map'})) add(UI[k], n);
    add(LAND_ART, 'Land'); add(PATH_ART, 'Path'); add(SOIL_ART, 'Plot'); add(FLOWER_ART, 'Flowers'); add(NET_ART, 'Bug net');
    for (const t of TOOL_ORDER) TIERS.forEach((tr, i) => add(toolArt(t, i), tr + ' ' + TOOLS[t].name.toLowerCase()));
    for (const b of Object.values(BUILDINGS)) add(b.art, b.label);
    for (const m of Object.values(MUTATIONS)) add(m.art, m.name);
    for (const it of Object.values(ITEMS)) add(it.art, it.name);
    for (const [k, d] of Object.entries(PETS)) { add(d.art, d.name); add([d.art[0], d.art[1], d.art[2], d.art[3] + 1], 'Baby ' + d.name.toLowerCase()); add(['items8', 8, EGG_COL[k], 0], d.name + ' egg'); add(['items8', 8, EGG_COL[k], 1], d.name + ' egg'); }
    add(FARMER.art, 'Farmer');
    for (const c of Object.values(CRITTERS)) c.art.forEach(a => add(a, c.name));
    for (const sk of Object.values(SKILLS)) add(sk.icon, sk.name);
  }
  return artNames.get(art.join(',')) || '';
}
const tipAttr = n => n ? ' data-tip="' + String(n).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') + '"' : '';
// name: the tooltip text; left out, the art key is looked up; '' shows none
function ico(art, css = 32, outline = true, name) {
  const k = art.join(',') + '|' + css + outline + '|' + (window.uiPxDev || 0) + '|' + (window.devicePixelRatio || 1); let u = icoMemo.get(k);   // the key holds the UI pixel size and dpr, so a new UI size or screen rebuilds the icons sharp
  if (!u) { const c = iconCanvas(art, css, outline); u = {src: c.toDataURL(), w: c.style.width}; icoMemo.set(k, u); }
  return `<img class="px" alt=""${tipAttr(name === undefined ? artName(art) : name)} src="${u.src}" style="width:${u.w};height:${u.w}">`;
}
const coinI = () => ico(ICON.coin, 18), foodI = () => ico(ICON.food, 18);
// Plant Mastery: three star icons (a gold star row once all three are earned); a star not earned yet is an empty outline
const starsHtml = n => [0, 1, 2].map(i => ico(i >= n ? STAR_ART.empty : n >= 3 ? STAR_ART.gold : STAR_ART.full, 18, false, '')).join('');
// each part (icon + number) is one .cp piece, so a long cost wraps between parts, never inside one
const costHtml = c => (c.coins ? `<span class="cp">${coinI()}${fmt(c.coins)}</span>` : '') + (c.food ? `<span class="cp">${foodI()}${fmt(c.food)}</span>` : '') +
  Object.entries(c.items || {}).map(([id, n]) => `<span class="cp">${itemIco(id, 18)}${n}</span>`).join('') || 'FREE';
const petArt = a => { if (a.kind === 'farmer') return FARMER.art; const r = PETS[a.kind].art; return a.baby ? [r[0], r[1], r[2], r[3] + 1] : r; };
function itemIco(id, css = 24) { return ITEMS[id] ? ico(ITEMS[id].art, css) : ''; }
const bar = (k, cls = '') => `<div class="gbar ${cls}"><i style="width:${Math.round(100 * Math.max(0, Math.min(1, k)))}%"></i></div>`;

// ---------- tools ----------
// In your hand: a crop id (plant it), 'hoe' (till grass), 'road' (lay a path), 'clear', 'axe' / 'pick' (mark trees / rocks for work),
// 'use:<item>' (use a stored item on a cell), 'land' (buy land) or 'build:<kind>' (place a building)
const buildKind = t => t && t.startsWith('build:') ? t.slice(6) : null;
// every building snaps to single cells (v1.29.2, Binaya 2026-11-28: "We want everything to snap to increments of 1x1");
// the sprinkler no longer sits on the even plot grid, so nothing snaps by 2 cells any more
const snapTile = (kind, tile) => tile;
const useKind = t => t && t.startsWith('use:') ? t.slice(4) : null;
// 'move:<building id>': a building picked up with MOVE, held until you put it down on a free spot (STOP / Esc / right-click: it stays)
const moveId = t => t && t.startsWith('move:') ? +t.slice(5) : null;
const movingB = t => { const id = moveId(t); return id == null ? null : s.buildings.find(b => b.id === id) || null; };
// the turn of the building in your hand (quarter turns clockwise): a new building keeps its kind's last turn this session; a moved one starts as it stands
const buildRot = {};
let moveR = 0;
const heldRot = t => { const bk = buildKind(t); return bk ? buildRot[bk] || 0 : movingB(t) ? moveR : 0; };
const ghostKind = t => buildKind(t) || (movingB(t) ? movingB(t).kind : null);   // the building a see-through ghost shows for this tool
const SOIL_ART = ['farmenv8', 8, 4, 0], LAND_ART = ['farmenv8', 8, 0, 0], PATH_ART = ['farmenv8', 8, 4, 1];
const hoeArt = () => toolArt('hoe', s ? s.tools.hoe : 0);
// what the held-tool panel shows: [art, name, (no hint line), facts html]
function toolInfo(t) {
  const c = S.cropById[t], bk = buildKind(t), uk = useKind(t);
  if (c) return [produceArt(c), c.name.toUpperCase(), '',
    `<span>${ico(ICON.seeds, 18)}${S.seedCost(s, c) || 'FREE'}</span><span>${ico(UI.clock, 18, false)}${secs(c.grow)}</span>`];
  if (bk) { const d = BUILDINGS[bk], cost = S.buildCost(s, bk);
    return [d.art, d.label.toUpperCase(), '', `<span>${costHtml(cost)}</span>`]; }
  const mb = movingB(t);
  if (mb) return [BUILDINGS[mb.kind].art, 'MOVE · ' + BUILDINGS[mb.kind].label.toUpperCase(), '', ''];
  if (uk) return [ITEMS[uk].art, USES[uk].name.toUpperCase() + ' x' + (s.items[uk] || 0), '', ''];
  if (t === 'sapling') return [ITEMS.sapling.art, 'SAPLING', '', `<span>${s.items.sapling > 0 ? 'x' + s.items.sapling : coinI() + SAPLING_COST}</span>`];
  if (t && t.startsWith('bush:')) return [ITEMS[BUSHES[t.slice(5)].item].art, BUSHES[t.slice(5)].name.toUpperCase(), '', `<span>${coinI()}${BUSH_PLANT}</span>`];
  if (t === 'hoe') return [hoeArt(), 'HOE', '', `<span>${coinI()}${S.hoeCost(s)}</span>`];
  if (t === 'road') return [PATH_ART, 'PATH', '', `<span>${coinI()}${ROAD.cost}</span>`];
  if (t === 'axe') return [toolArt('axe', s.tools.axe), 'AXE', '', ''];
  if (t === 'pick') return [toolArt('pick', s.tools.pick), 'PICKAXE', '', ''];
  if (t === 'land') return [LAND_ART, 'BUY LAND', '', ''];
  if (t === 'flower') return [FLOWER_ART, 'FLOWER', '', `<span>${coinI()}${FLOWER_COST}</span>`];
  if (t === 'net') return [NET_ART, 'BUG NET', '', ''];
  if (t === 'look') return [UI.mag, 'MAGNIFIER', '', ''];
  return [ICON.sign, 'CLEAR', '', `<span>TREE ${coinI()}${CLEAR_COST.tree}</span><span>ROCK ${coinI()}${CLEAR_COST.rock}</span>`];
}
// the panel's pieces are built once; changing tools or numbers patches text and icons in place (a tap is never lost to a re-render)
const chip = $('toolchip');
chip.innerHTML = `<div class="tc-main"><span class="tc-ic"></span><span class="tc-tx"><b class="tc-nm"></b><span class="tc-facts"></span></span>` +
  `<button class="tc-rot" aria-label="Rotate" hidden><svg viewBox="0 0 7 7" fill="#fff">${['.XXXX..', 'X....X.', 'X...XXX', 'X....X.', 'X......', '.X.....', '..XXXX.'].map((row, y) => [...row].map((c, x) => c === 'X' ? `<path d="M${x} ${y}h1v1H${x}z"/>` : '').join('')).join('')}</svg></button>` +
  `<button class="tc-stop" aria-label="Stop"><svg viewBox="0 0 7 7" fill="#fff"><path d="M0 0h1v1H0zM1 1h1v1H1zM2 2h1v1H2zM3 3h1v1H3zM4 4h1v1H4zM5 5h1v1H5zM6 6h1v1H6zM6 0h1v1H6zM5 1h1v1H5zM4 2h1v1H4zM2 4h1v1H2zM1 5h1v1H1zM0 6h1v1H0z"/></svg></button></div>`;
const tcRot = chip.querySelector('.tc-rot'), tcIc = chip.querySelector('.tc-ic'), tcNm = chip.querySelector('.tc-nm'), tcFacts = chip.querySelector('.tc-facts');
function updateChip() {
  if (!s) return;
  const pt = document.querySelector('.tab[data-tab="crops"]'), held = S.cropById[tool] ? tool : '';   // the Plant tab shows the seed in your hand
  if (pt && pt._held !== held) {
    pt._held = held; pt.classList.toggle('held', !!held);
    pt.querySelector('.ti').innerHTML = ico(produceArt(held ? S.cropById[held] : CROPS[0]), 30, false);
  }
  if (!tool) { chip._tool = null; return; }
  tcRot.hidden = !ghostKind(tool);   // a building in your hand can be turned
  const [art, name, hint, facts] = toolInfo(tool), k = tool + '|' + name + '|' + hint + '|' + facts;
  if (chip._k !== k) {
    if (chip._tool !== tool) { chip._tool = tool; tcIc.innerHTML = ico(art, 32); }
    tcNm.textContent = name;   // no hint line (no control-hint text)
    if (chip._f !== facts) { chip._f = facts; tcFacts.innerHTML = facts; }
    chip._k = k;
  }
}
function syncChip() { showUI(chip, !!tool && !menuOpen); }   // the open drawer already shows the pick, so the panel waits
// the LOOK tool (magnifier): world popup text shows only while it is in hand. A click acts as with no tool (pan, open a panel), never paints.
const look = () => tool === 'look', idle = () => !tool || tool === 'look';
let lookCur = '';
function lookCursor() {   // the cursor is the magnifier icon at 2 CSS px per art pixel (one UI pixel), the lens centre as hot spot
  if (!lookCur) { const c = document.createElement('canvas'); c.width = c.height = 16; c.getContext('2d').drawImage(uiSheet(), 12 * 8, 0, 8, 8, 0, 0, 8, 8); const x = c.getContext('2d'); x.imageSmoothingEnabled = false; const d = x.getImageData(0, 0, 8, 8); x.clearRect(0, 0, 16, 16); for (let i = 0; i < 64; i++) { const o = i * 4; if (d.data[o + 3]) { x.fillStyle = `rgb(${d.data[o]},${d.data[o + 1]},${d.data[o + 2]})`; x.fillRect((i % 8) * 2, (i >> 3) * 2, 2, 2); } } lookCur = `url(${c.toDataURL()}) 6 6, zoom-in`; }
  $('view').style.setProperty('--lookcur', lookCur);
}
function setTool(t) {
  if (t !== tool && moveId(t) != null) { const mb = s.buildings.find(b => b.id === moveId(t)); moveR = mb ? mb.r || 0 : 0; }
  tool = t || null;
  $('view').classList.toggle('paint', !!tool && !look()); $('view').classList.toggle('look', look()); if (look()) lookCursor();
  chip._k = null; updateChip(); syncChip();
  if (view) { view.showGrid(!!tool && tool !== 'land' && !look()); view.showSale(tool === 'land'); view.setMoving(movingB(tool) ? moveId(tool) : null); if (!ghostKind(tool)) view.setGhost(null); }
  menuKey = ''; infoKey = '';
}
chip.addEventListener('click', e => {
  e.stopPropagation();
  if (e.target.closest('.tc-stop')) { A.ui('click'); setTool(null); }
  else if (e.target.closest('.tc-rot')) rotateHeld();
});
// turns the building in your hand a quarter turn clockwise (the R key and the chip's rotate button)
let lastHover = null;
function rotateHeld() {
  const bk = buildKind(tool);
  if (bk) buildRot[bk] = ((buildRot[bk] || 0) + 1) % 4; else if (movingB(tool)) moveR = (moveR + 1) % 4; else return;
  A.ui('click'); if (lastHover) hoverCell(lastHover.tile, lastHover.building); else view.setGhost(null);
}

// ---------- menu: a hotbar at the bottom, a drawer above it ----------
// UI look: the farm's own palette and shapes (Hades: UI drawn in the world's art) as a Stardew-style hotbar.
// Only what is open shows (S.isUnlocked); each tab ends with ONE dim teaser card for the next locked thing.
// ids are kept from v1.0 ('crops' is the Plant tab) so old links in the code and tutorial still work
const TABS = [
  {id: 'crops', label: 'Plant', bar: 'PLANT', icon: () => produceArt(CROPS[0])},
  {id: 'storage', label: 'Storage', bar: 'STORAGE', icon: () => UI.box},
  {id: 'skills', label: 'Skills', bar: 'SKILLS', icon: () => UI.star},
  {id: 'pets', label: 'Pets', bar: 'PETS', icon: () => ['items8', 8, 0, 0]},
  {id: 'farm', label: 'Build', bar: 'BUILD', icon: () => ['farmprops16', 16, 0, 0]},
  {id: 'ledger', label: 'Ledger', bar: 'LEDGER', icon: () => ['goods8', 8, 3, 1]},
  {id: 'log', label: 'Journal', bar: 'JOURNAL', icon: () => UI.page},
  {id: 'map', label: 'Land map', bar: 'MAP', icon: () => UI.map},   // not a drawer tab: it opens the land map (js/landmap.js)
  {id: 'guide', label: 'Guide', bar: 'GUIDE', icon: () => UI.book},   // not a drawer tab: it opens the Guide book (js/guide.js)
  {id: 'look', label: 'Magnifier', bar: 'LOOK', icon: () => UI.mag},   // not a drawer tab: it picks the LOOK tool (hover or tap a thing to read its popup)
  {id: 'settings', label: 'Settings', bar: '', icon: () => UI.gear},
];
const tabOpen = id => id === 'settings' || id === 'guide' || id === 'look' || !s || (id === 'map' ? S.isUnlocked(s, 'build:land') : S.isUnlocked(s, 'tab:' + id));
// ids (as in UNLOCKS) that just opened: they carry a NEW badge until their tab has been looked at (in memory only)
const newSet = new Set();
const tabOfId = id => { const [k, v] = id.split(':'); return k === 'tab' ? v : k === 'skill' ? 'skills' : k === 'build' || k === 'rec' || k === 'ws' ? 'farm' : k === 'egg' ? 'pets' : k === 'sys' ? (['mood', 'fun', 'traits'].includes(v) ? 'pets' : ['mastery', 'prizes', 'gold'].includes(v) ? 'log' : 'ledger') : 'crops'; };
function clearNew(t) { let any = false; for (const id of [...newSet]) if (tabOfId(id) === t) { newSet.delete(id); any = true; } if (any) { tabsKey = ''; menuKey = ''; } }
// what an unlock id is called and looks like: {name, art, tab}
function unlockInfo(id) {
  const [k, v] = id.split(':');
  if (k === 'tab') { const t = TABS.find(t => t.id === v); return {name: t.label, art: t.icon()}; }
  if (k === 'sys' && v === 'soil') return {name: 'Soil levels', art: ['goods8', 8, 3, 1]};
  if (k === 'sys' && (v === 'grades' || v === 'mutations')) return {name: {grades: 'Plant grades', mutations: 'Mutations'}[v], art: v === 'grades' ? ['goods8', 8, 3, 1] : MUTATIONS.golden.art};
  if (k === 'skill') return {name: SKILLS[v].name, art: SKILLS[v].icon};
  if (k === 'build') return v === 'land' ? {name: 'Land', art: LAND_ART} : {name: BUILDINGS[v].label, art: BUILDINGS[v].art};
  if (k === 'tool') return {name: {path: 'Path', clear: 'Clear', axe: 'Axe', pick: 'Pickaxe', flower: 'Flowers', net: 'Bug net'}[v],
    art: {path: PATH_ART, clear: ICON.sign, axe: toolArt('axe', s.tools.axe), pick: toolArt('pick', s.tools.pick), flower: FLOWER_ART, net: NET_ART}[v]};
  if (k === 'item') return {name: USES[v].name, art: ITEMS[v].art};
  if (k === 'egg') return {name: PETS[v].name + ' egg', art: ['items8', 8, EGG_COL[v], 0]};
  if (k === 'rec') return {name: ITEMS[v] ? ITEMS[v].name : id, art: ITEMS[v] ? ITEMS[v].art : ICON.star};   // a workshop recipe opens
  if (k === 'ws') return {name: 'Workshop level ' + v, art: BUILDINGS.mill.art};
  if (k === 'sys' && v === 'mastery') return {name: 'Plant Mastery', art: STAR_ART.full};
  if (k === 'sys' && v === 'prizes') return {name: 'Wagon prizes', art: BUILDINGS.wagon.art};
  if (k === 'sys' && v === 'gold') return {name: 'Gold contracts', art: STAR_ART.gold};
  if (k === 'sys') return {name: {mood: 'Pet moods', fun: 'Fun and Social', traits: 'Pet traits'}[v] || id, art: ICON.heart};
  return {name: id, art: ICON.star};
}
// the next locked thing a tab hides: the lowest Farm level above yours among the ids `test` accepts
function teaserId(test) {
  const fl = S.farmLevel(s); let best = null;
  for (const id in UNLOCKS) if (test(id) && UNLOCKS[id] > fl && (!best || UNLOCKS[id] < UNLOCKS[best])) best = id;
  return best;
}
const teaserCard = id => { const u = unlockInfo(id);
  return card({id: 'tease:' + id, icon: ico(u.art, 36), name: u.name.toUpperCase(), sub: `<span class="lk">${ico(UI.lock, 20, false)}FARM LV ${S.unlockLevel(id)}</span>`, state: 'tease'}); };
function openMenu(open, t) {
  if (t && !tabOpen(t)) t = 'crops';
  const wasOpen = menuOpen; if (wasOpen && t && t !== tab) { clearNew(tab); if (tab === 'pets' && selCard && /^(pet|farmer):/.test(selCard)) selected = null; }
  menuOpen = open; if (t) tab = t; if (!open || tab !== 'settings') { keysOpen = false; kbStop(); }
  if (!open && wasOpen) { clearNew(tab); if (tab === 'pets' && selCard && /^(pet|farmer):/.test(selCard)) selected = null; }
  if (open !== wasOpen) { A.ui(open ? 'open' : 'close'); utipHide(); }
  // the drawer slides in and out of the hotbar; the hotbar stays and closes it again
  const m = $('menu'); clearTimeout(openMenu.t);
  if (menuOpen) { m.classList.remove('closing'); m.classList.add('open'); }
  else if (m.classList.contains('open')) { m.classList.add('closing'); openMenu.t = setTimeout(() => m.classList.remove('open', 'closing'), 160); }
  if (!menuOpen || (t && t !== openMenu.last)) { selCard = null; hover = null; renderMenu.tab = null; }
  openMenu.last = menuOpen ? tab : null;
  if (!menuOpen) { selCard = null; hover = null; renderMenu.tab = null; }
  menuKey = ''; infoKey = ''; tabsKey = ''; renderMenu(); renderInfo(); updateTabs(); syncChip(); gridMore();
}
function buildTabs() {
  $('tabs').innerHTML = TABS.map(t => `<button class="tab${t.id === 'settings' ? ' gear' : ''}" data-tab="${t.id}" data-tip="${t.label}" aria-label="${t.label}"><span class="ti">${ico(t.icon(), 30, false, '')}</span>${t.bar ? `<span class="tl">${t.bar}</span>` : ''}<i class="new" hidden>NEW</i></button>`).join('');
}
// patch the hotbar in place: which tabs are open, which is on, which carry a NEW badge
let tabsKey = '';
function updateTabs() {
  if (!s) return;
  const key = TABS.map(t => tabOpen(t.id) + ':' + newSet.has('tab:' + t.id)).join() + menuOpen + tab + tool + logNew();
  if (key === tabsKey) return; tabsKey = key;
  for (const b of $('tabs').children) {
    const id = b.dataset.tab; b.hidden = !tabOpen(id); b.classList.toggle('on', id === 'look' ? tool === 'look' : menuOpen && tab === id);
    b.querySelector('.new').hidden = id === 'settings' ? !logNew() : !newSet.has('tab:' + id) || (menuOpen && tab === id);
  }
}
// one card of the drawer: icon, name, price or state. sub = price / state html; lvb = a small count at the right edge
function card({id, icon, name, sub = '', bar = null, state = '', act = false, lvb = '', title = '', extra = ''}) {
  const u = id.startsWith('tease:') ? null : id;
  return `<button class="card${state ? ' ' + state : ''}${selCard === id ? ' sel' : ''}${act ? ' act' : ''}" data-slot="${id}"${tipAttr(title)}>
    <span class="ic">${icon}</span><span class="nm">${name}</span>${lvb !== '' ? `<i class="lvb">${lvb}</i>` : ''}${bar === null ? '' : `<span class="cbar"><i style="width:${Math.round(Math.min(1, Math.max(0, bar)) * 100)}%"></i></span>`}<span class="sub">${sub}</span>${extra}${u && newCard.has(u) ? '<i class="new">NEW</i>' : ''}</button>`;
}
let newCard = new Set();   // slot ids that show a NEW badge in the open tab (filled by renderMenu from newSet)
const priceSub = (c, can = S.canPay(s, c)) => `<span class="${can ? 'ok' : 'no'}">${costHtml(c)}</span>`;
const hd = (text, extra = '') => `<div class="hd"><span>${text}</span>${extra}</div>`;
// drawer tabs (Plant, Build, Storage): one row pinned at the top of the card list, the last pick of each drawer kept (session + pref store).
// list = the tabs that hold something: [{id, label, fresh}]; fresh shows the NEW mark. One tab alone needs no row.
const dtabSel = {};
const dtabPick = (d, list) => { const want = dtabSel[d] ?? (dtabSel[d] = pref.get('dtab.' + d, '')); return (list.find(t => t.id === want) || list[0] || {}).id; };
const dtabHtml = (d, list, cur) => list.length < 2 ? '' : `<div class="dtabs">${list.map(t => `<button class="sb${t.id === cur ? ' on' : ''}" data-act="dtab" data-d="${d}" data-v="${t.id}">${t.label}${t.fresh && t.id !== cur ? '<i class="new">NEW</i>' : ''}</button>`).join('')}</div>`;
function dtabSet(d, v) { dtabSel[d] = v; pref.set('dtab.' + d, v); renderMenu.tab = null; menuKey = ''; }   // renderMenu.tab = null: the new tab starts at the top of its list
function plantedCounts() { const m = {}; let soil = 0; for (const t of S.plots(s)) { soil++; if (t.crop) m[t.crop.id] = (m[t.crop.id] || 0) + 1; } return {m, soil}; }
const lv = k => S.levelOf(s, k);
let menuKey = '';
function renderMenu() {
  if (!menuOpen || !s) return;
  const pets = s.agents.filter(a => a.kind !== 'farmer'), fl = S.farmLevel(s), nk = [...newSet].join();
  let key, html = '';
  $('menu').dataset.tab = tab; $('menu').classList.toggle('tbl', tab === 'pets' && petView !== 'cards' && pets.length > 0); $('menu').classList.toggle('tsk', tab === 'pets' && petView === 'tasks' && pets.length > 0);   // the sheet needs a wider drawer
  $('menu').classList.toggle('nofood', !(S.isUnlocked(s, 'tab:pets') || s.food >= 1));
  newCard = new Set([...newSet].map(id => { const [k, v] = id.split(':'); return k === 'tool' ? (v === 'path' ? 'tool:road' : 'tool:' + v) : k === 'item' ? 'use:' + v : k === 'build' && v === 'land' ? 'tool:land' : id; }));
  if (tab === 'ledger') {   // patched in place, never redrawn (see renderLedger)
    menuKey = 'ledger'; renderLedger(); renderMenu.tab = tab; $('vlabel').textContent = 'Ledger'; updateTabs(); return;
  }
  if (tab === 'crops') {
    const {m} = plantedCounts();
    const ALL = [...CROPS, ...ORCHARD], mOn = S.isUnlocked(s, 'sys:mastery');
    // the drawer's tabs: SEEDS (the 50 crops), ORCHARD (once bees open), TREES (sapling and bushes), TOOLS, ITEMS; an empty one is hidden
    const toolsOn = ['hoe', 'road', 'clear', 'axe', 'pick', 'flower', 'net'].some(t => S.toolUnlocked(s, t)), ups = Object.keys(USES).filter(id => S.isUnlocked(s, 'item:' + id));
    const tz = teaserId(id => id.startsWith('tool:') || id.startsWith('item:'));
    const tabsVis = [['seeds', 'SEEDS', 1, 0], ['orchard', 'ORCHARD', S.isUnlocked(s, 'build:hive'), 0], ['trees', 'TREES', S.isUnlocked(s, 'item:sapling'), 0],
      ['tools', 'TOOLS', toolsOn, [...newCard].some(id => id.startsWith('tool:'))], ['items', 'ITEMS', ups.length, [...newCard].some(id => id.startsWith('use:'))]]
      .filter(t => t[2]).map(([id, label, , fresh]) => ({id, label, fresh}));
    const cur = dtabPick('crops', tabsVis);
    key = JSON.stringify([mOn && ALL.map(c => S.masteryStars(s, c.id)).join(''), tab, cur, tabsVis.map(t => t.id + t.fresh), tool, s.crops, m, lv('farming'), lv('beekeeping'), fl, selCard, ALL.map(c => S.canPay(s, {coins: c.unlock})), plantFilter, plantSort, Object.keys(s.cropsFound), s.cuts, s.items.sapling | 0, s.coins >= SAPLING_COST, Object.values(BUSHES).map(B => s.coins >= B.cut), ALL.map(c => S.cropAvailable(s, c).reason), s.coins >= S.hoeCost(s), s.coins >= ROAD.cost, s.coins >= FLOWER_COST, s.tools, Object.keys(USES).map(id => s.items[id] || 0), nk]);
    if (key === menuKey) return;
    html += dtabHtml('crops', tabsVis, cur);
    // the plants the player can plant or unlock now (rare seeds once found, land crops once that land is owned); a locked one only teases
    const inList = c => c.orchard ? S.isUnlocked(s, 'build:hive') : s.crops.includes(c.id) || !c.rare, cat = c => c.group;   // the orchard shows once bees open
    const sortBtn = `<button class="sb" data-act="csort">SORT: ${plantSort.toUpperCase()}</button>`;
    if (cur === 'seeds') {
      const tabsOn = ['shop', 'woods', 'flowers', 'rare'].filter(g => ALL.some(c => cat(c) === g && (inList(c) || s.cropsFound[c.id])));
      if (plantFilter !== 'all' && plantFilter !== 'new' && !tabsOn.includes(plantFilter)) plantFilter = 'all';
      html += `<div class="cfil">${[['all', 'ALL'], ['new', 'NEW'], ...tabsOn.map(g => [g, ({woods: NEEDS.shade.tab, flowers: NEEDS.bloom.tab})[g] || g.toUpperCase()])].map(([v, n]) => `<button class="sb${plantFilter === v ? ' on' : ''}" data-act="cfilter" data-v="${v}">${n}</button>`).join('')}${sortBtn}</div>`;
    } else if (cur === 'orchard') html += `<div class="cfil">${sortBtn}</div>`;
    const lvOf = c => c.orchard ? c.lvl + c.ord / 10 : c.tier ?? c.lvl, shown = c => plantFilter === 'all' || (plantFilter === 'new' ? !s.cropsFound[c.id] : cat(c) === plantFilter);
    const list = cur !== 'seeds' && cur !== 'orchard' ? [] : ALL.filter(c => !!c.orchard === (cur === 'orchard') && inList(c) && (cur === 'orchard' || shown(c))).sort((a, b) => plantSort === 'value' ? b.sell - a.sell || lvOf(a) - lvOf(b) : lvOf(a) - lvOf(b) || ALL.indexOf(a) - ALL.indexOf(b));
    // every plant shows; one not bought yet is greyed, one that cannot be bought now is only a silhouette
    for (const c of list) {
      const have = s.crops.includes(c.id), tr = `<span class="tr">${traitWord(c)}</span>`, why = have ? null : S.cropAvailable(s, c).reason;
      // a plant that cannot be bought yet shows only its silhouette: no name, reason or goal (Binaya, 2026-11-28: "Make locked plants not show any information. only an Silhouette.")
      if (why) { html += card({id: 'crop:' + c.id, icon: ico(produceArt(c), 32), name: '', state: 'locked sil'}); continue; }
      html += card({id: 'crop:' + c.id, icon: ico(produceArt(c), 32), name: c.name.toUpperCase(), lvb: have && m[c.id] ? m[c.id] : '', extra: (have && mOn ? `<span class="sts">${starsHtml(S.masteryStars(s, c.id))}</span>` : ''),
        sub: have ? tr + (c.seed ? priceSub({coins: S.seedCost(s, c)}) : 'FREE') : tr + `<span class="${S.canPay(s, {coins: c.unlock}) ? 'ok' : 'no'}">BUY ${coinI()}${fmt(c.unlock)}</span>`,
        act: tool === c.id, state: have ? '' : 'grey', title: have ? `${c.name}: plots planted now / share of your fields` : `${c.name}: unlock for ${c.unlock} coins`});
    }
    if (cur === 'trees') {   // a sapling grows into a wild tree; a bush cutting is bought once, then each bush plants on grass
      html += card({id: 'tree:sapling', icon: itemIco('sapling', 32), name: 'SAPLING', lvb: s.items.sapling || '', sub: s.items.sapling ? 'x' + fmt(s.items.sapling) : priceSub({coins: SAPLING_COST}), act: tool === 'sapling', title: 'Grows into a tree on grass'});
      for (const [v, B] of Object.entries(BUSHES)) { if (!B.cut) continue; const own = s.cuts.includes(v), ok = lv('foraging') >= 1;
        html += card({id: 'tree:' + v, icon: itemIco(B.item, 32), name: B.name.toUpperCase(), state: own ? '' : 'grey', sub: own ? priceSub({coins: BUSH_PLANT}) : `<span class="${S.canPay(s, {coins: B.cut}) ? 'ok' : 'no'}">BUY ${coinI()}${fmt(B.cut)}</span>`, act: tool === 'bush:' + v, title: own ? B.name + ' on grass' : B.name + ' cutting'}); }
    } else if (cur === 'tools') {
      const T = (t, id, icon, name, sub, title) => { if (S.toolUnlocked(s, t)) html += card({id, icon, name, sub, act: tool === t, title}); };
      T('hoe', 'tool:hoe', ico(hoeArt(), 32), 'HOE', priceSub({coins: S.hoeCost(s)}), 'Tills grass into plots');
      T('road', 'tool:road', ico(PATH_ART, 32), 'PATH', priceSub({coins: ROAD.cost}), 'Lay paths: everyone walks faster on them');
      T('clear', 'tool:clear', ico(ICON.sign, 32), 'CLEAR', 'FREE', `Clears crops, plots, paths, bushes and flowers. Trees and rocks go for ${CLEAR_COST.tree} coins`);
      T('axe', 'tool:axe', ico(toolArt('axe', s.tools.axe), 32), 'AXE', TIERS[s.tools.axe].toUpperCase(), 'Marks trees for chopping');
      T('pick', 'tool:pick', ico(toolArt('pick', s.tools.pick), 32), 'PICKAXE', TIERS[s.tools.pick].toUpperCase(), 'Marks rocks for mining');
      T('flower', 'tool:flower', ico(FLOWER_ART, 32), 'FLOWERS', priceSub({coins: FLOWER_COST}), 'Wild flowers for the grass');
      T('net', 'tool:net', ico(NET_ART, 32), 'BUG NET', 'CATCHING ' + lv('catching'), 'Catches critters');
    } else if (cur === 'items') {
      for (const id of ups) html += card({id: 'use:' + id, icon: itemIco(id, 32), name: USES[id].name.toUpperCase(), sub: 'x' + fmt(s.items[id] || 0), state: s.items[id] ? '' : 'dim', act: tool === 'use:' + id, title: USES[id].name});
    } else if (!list.length) html += `<div class="note">No plants here yet.</div>`;
    // the dim teaser for the next locked tool or item sits in the tab it belongs to (the first tab when that one is hidden)
    if (tz && (tabsVis.some(t => t.id === (tz.startsWith('tool:') ? 'tools' : 'items')) ? cur === (tz.startsWith('tool:') ? 'tools' : 'items') : cur === 'seeds')) html += teaserCard(tz);
  } else if (tab === 'storage') {
    const ids = Object.keys(ITEMS).filter(id => s.items[id]), used = S.storedCount(s);
    const gone = Object.keys(s.sell).filter(id => ITEMS[id] && !s.items[id]);   // "don't keep" items you have none of: still listed, so the mark can be undone
    const all = [...ids, ...gone], tabsVis = ITEM_TABS.filter(([t]) => all.some(id => itemTab(id) === t)).map(([id, label]) => ({id, label, fresh: false})), cur = dtabPick('storage', tabsVis);
    key = JSON.stringify([tab, cur, tabsVis.length, s.items, selCard, s.sell, nk]);
    if (key === menuKey) return;
    html = dtabHtml('storage', tabsVis, cur) + hd(`${ico(UI.box, 20, false)} STORED ${fmt(used)}`, '<span class="rw">NO LIMIT</span>');
    for (const id of all.filter(id => itemTab(id) === cur)) html += card({id: 'item:' + id, icon: itemIco(id, 32), name: ITEMS[id].name.toUpperCase(), lvb: s.items[id] ? fmt(s.items[id]) : '', state: s.sell[id] ? 'dim' : '',
      sub: s.sell[id] ? 'SOLD ON PICK' : coinI() + S.sellPrice(id), title: ITEMS[id].name + (s.sell[id] ? ': not kept (sold when picked)' : '')});
    if (!ids.length && !gone.length) html += `<div class="note">Empty. What your workers pick, chop, mine and catch is stored here; stations take what they need from here.</div>`;
  } else if (tab === 'skills') {
    key = JSON.stringify([tab, SKILL_ORDER.map(k => Math.floor(s.skills[k].xp)), selCard, s.tools, fl, nk]);
    if (key === menuKey) return;
    html += card({id: 'skill:farm', icon: ico(['farmprops16', 16, 0, 0], 32), name: 'FARM LEVEL', sub: 'LV ' + fl});
    html += card({id: 'skill:tools', icon: ico(toolArt('axe', s.tools.axe), 32), name: 'TOOLS', sub: TOOL_ORDER.filter(t => S.toolUnlocked(s, t)).map(t => ico(toolArt(t, s.tools[t]), 18)).join('')});
    for (const k of SKILL_ORDER) {
      if (!S.isUnlocked(s, 'skill:' + k)) continue;
      const [L, xp, need] = S.levelInfo(s, k);
      html += card({id: 'skill:' + k, icon: ico(SKILLS[k].icon, 32, true, SKILLS[k].name), name: SKILLS[k].name.toUpperCase(), sub: 'LV ' + L, bar: need ? xp / need : 1, title: SKILLS[k].about});
    }
    const tz = teaserId(id => id.startsWith('skill:')); if (tz) html += teaserCard(tz);
  } else if (tab === 'pets') {
    const farmer = s.agents.find(a => a.kind === 'farmer');
    const nests = S.builtOf(s, 'nest').length, kinds =Object.keys(PETS).filter(k => S.isUnlocked(s, 'egg:' + k));
    const homeFull = nests > 0 && S.homesFree(s) <= 0;
    key = JSON.stringify([tab, selCard, nests, S.homesUsed(s), fl, kinds.map(k => [S.eggCost(s, k), S.canPay(s, S.eggCost(s, k)), S.eggLocked(s, k)]), s.eggs.length,
      petView === 'tasks' ? [taskPick, taskOpen, pets.map(taskStruct), farmer ? taskStruct(farmer) : 0] :   // the TASKS list patches energy, status and switches in place, so only its shape is in the key
      [pets.map(a => [a.name, a.baby, a.energy, a.speedLv, a.carryLv, a.mode, worksKey(a), S.petLevel(a), S.combatLevel(a)]), farmer ? [farmer.mode, worksKey(farmer)] : 0], nk, petView, areasOn, petView === 'sheet' ? [petSort, petRows(s, petSort).map(a => a.id)] : 0]);
    if (key === menuKey) return;
    let eggs = hd(`${ico(['items8', 8, 0, 0], 20)} EGGS`, nests ? `<span class="rw">HOMES ${S.homesUsed(s)}/${nests}</span>` : '<span class="rw">BUILD A NEST FIRST</span>');
    if (homeFull) eggs += `<div class="note sm">EVERY PET NEEDS A HOME, AND EVERY NEST IS TAKEN.</div>`;
    for (const k of kinds) {
      const c = S.eggCost(s, k), n = pets.filter(a => a.kind === k).length, locked = S.eggLocked(s, k);
      eggs += card({id: 'egg:' + k, icon: ico(['items8', 8, EGG_COL[k], 0], 32), name: PETS[k].name.toUpperCase(), lvb: n || '', state: locked ? 'locked' : (!nests || homeFull || !S.canPay(s, c)) ? 'dim' : '',
        sub: locked ? (PETS[k].badge ? 'NEEDS BADGE' : 'NOT FOUND') : priceSub(c), title: locked ? (PETS[k].badge ? `${PETS[k].name}: needs the ${BADGES[PETS[k].badge].name}` : `${PETS[k].name}: not found yet`) : `${PETS[k].name} egg`});
    }
    const tz = teaserId(id => id.startsWith('egg:')); if (tz) eggs += teaserCard(tz);
    let mine = hd(`${ico(ICON.heart, 20)} PETS ${pets.length}`, pets.length ? `<span class="pv"><button class="sb${areasOn ? ' on' : ''}" data-act="areas" data-tip="Show where each home's pets work">AREAS</button><button class="sb${petView === 'cards' ? ' on' : ''}" data-act="pview" data-v="cards">CARDS</button><button class="sb${petView === 'sheet' ? ' on' : ''}" data-act="pview" data-v="sheet">SHEET</button><button class="sb${petView === 'tasks' ? ' on' : ''}" data-act="pview" data-v="tasks">TASKS</button></span>` : '');
    if (petView === 'tasks' && pets.length) mine += taskListHtml(s, farmer, pets);
    else if (farmer && (petView === 'cards' || !pets.length)) mine += card({id: 'farmer:' + farmer.id, icon: ico(FARMER.art, 32), name: 'YOU', sub: workLabel(farmer).toUpperCase(), title: 'You, the farmer'});
    if (!pets.length) mine += `<div class="note">No pets yet. Pets live in Nests and take on the work the farm needs.</div>`;
    else if (petView === 'sheet') mine += petTableHtml(s, petSort);
    else if (petView === 'cards') for (const a of pets) {   // the TASKS view has its own card per pet (no second pet card under it)
      const d = PETS[a.kind];
      mine += card({id: 'pet:' + a.id, icon: ico(petArt(a), 32), lvb: S.petLevel(a), name: a.name.toUpperCase(), bar: Math.max(0, a.energy) / S.cyclesOf(a, s),
        sub: workLabel(a).toUpperCase(), title: `${a.name} the ${d.name.toLowerCase()}, farm level ${S.petLevel(a)}, fight level ${S.combatLevel(a)}`});
    }
    html = pets.length ? mine + eggs : eggs + mine;   // your pets first once you have some: they are what you come back to
  } else if (tab === 'farm') {
    const decor = DECOR_ORDER.filter(k => S.isUnlocked(s, 'build:' + k)), blds = BUILD_ORDER.filter(k => S.isUnlocked(s, 'build:' + k));
    // tabs by purpose (BUILD_TABS in data.js); a tab with nothing open is hidden, and the dim teaser sits in the tab of the building it shows
    const landOn = S.isUnlocked(s, 'build:land'), tz = teaserId(id => id.startsWith('build:')), tzCat = tz ? (tz === 'build:land' ? BUILD_TABS[0][0] : buildCat(tz.slice(6))) : '';
    const hasIn = c => (landOn || Object.keys(UPGRADES).length) && c === BUILD_TABS[0][0] || [...blds, ...decor].some(k => buildCat(k) === c);
    const tabsVis = BUILD_TABS.filter(([c]) => hasIn(c) || c === tzCat && !BUILD_TABS.some(([o]) => hasIn(o))).map(([id, label]) => ({id, label, fresh: [...blds, ...decor].some(k => buildCat(k) === id && newCard.has('build:' + k)) || (id === BUILD_TABS[0][0] && newCard.has('tool:land'))}));
    const cur = dtabPick('farm', tabsVis);
    key = JSON.stringify([tab, cur, tabsVis.map(t => t.id + t.fresh), tool, s.chunks.length, s.upgrades, fl, selCard, [...blds, ...decor].map(k => [S.buildingsOf(s, k).length, S.canPay(s, S.buildCost(s, k))]), s.coins >= 1, S.charmOf(s), nk, S.nextSignPlant(s), S.masteryPerk(s, 'gold')]);
    if (key === menuKey) return;
    html += dtabHtml('farm', tabsVis, cur);
    for (const k of blds.filter(k => buildCat(k) === cur)) {
      const d = BUILDINGS[k], n = S.buildingsOf(s, k).length, max = S.atBuildMax(s, k), c = S.buildCost(s, k);
      html += card({id: 'build:' + k, icon: ico(d.art, 36), name: d.label.toUpperCase(), lvb: n ? (d.max ? `${n}/${d.max}` : `${n}`) : '', sub: max ? 'MAX' : priceSub(c),
        state: !max && !S.canPay(s, c) ? 'dim' : '', act: tool === 'build:' + k, title: d.label});
    }
    if (cur === BUILD_TABS[0][0] && landOn) html += card({id: 'tool:land', icon: ico(LAND_ART, 32), name: 'LAND', lvb: s.chunks.length, sub: 'BUY', act: tool === 'land', title: 'More land for the farm'});
    if (cur === BUILD_TABS[0][0]) for (const [k, u] of Object.entries(UPGRADES)) html += card({id: 'up:' + k, icon: ico(u.art, 32), name: u.label.toUpperCase(), sub: s.upgrades[k] ? 'OWNED' : priceSub(u.cost), act: !!s.upgrades[k], state: !s.upgrades[k] && !S.canPay(s, u.cost) ? 'dim' : '', title: u.label});
    if (decor.some(k => buildCat(k) === cur)) {
      const ch = S.charmOf(s), cb = S.charmBonus(s);
      if (cur === 'decor') html += hd(`${ico(BUILDINGS.statue.art, 20)} CHARM ${ch}`, `<span class="gbar"><i style="width:${Math.round(100 * (cb >= CHARM.max ? 1 : (ch % CHARM.per) / CHARM.per))}%"></i></span><span class="rw">+${cb} WORK</span>`);
      for (const k of decor.filter(k => buildCat(k) === cur)) {
        const d = BUILDINGS[k], n = S.buildingsOf(s, k).length, max = S.atBuildMax(s, k), c = S.buildCost(s, k), no = (k === 'msign' && !S.nextSignPlant(s)) || (k === 'msign_gold' && !S.masteryPerk(s, 'gold'));   // a Mastery sign needs a plant with 3 stars (the gold one, 150 stars)
        html += card({id: 'build:' + k, icon: ico(d.art, 32), name: d.label.toUpperCase(), lvb: n ? (d.max ? `${n}/${d.max}` : `${n}`) : '', sub: max ? 'MAX' : no ? (k === 'msign' ? '3 STARS' : '150 STARS') : priceSub(c),
          state: no || (!max && !S.canPay(s, c)) ? 'dim' : '', act: tool === 'build:' + k, title: `${d.label}: ${d.decor} charm`});
      }
    }
    if (tz && (tabsVis.some(t => t.id === tzCat) ? cur === tzCat : cur === tabsVis[0]?.id)) html += teaserCard(tz);
  } else if (tab === 'log') {
    const done = GOALS.map(g => goalDone(s, g)), nDone = done.filter(Boolean).length, next = nextGoals(s, 3);
    const jr = RUI.journal(s, openPage);
    const mOn = S.isUnlocked(s, 'sys:mastery'), mTot = mOn ? S.masteryTotal(s) : 0;
    key = JSON.stringify([tab, done, s.log, selCard, s.claimed, showDone, openPage, fl, nk, jr.key, s.cropsFound, mTot, mOn && openPage === 'mastery' && Object.values(s.almanac).map(a => a.n).join()]);
    if (key === menuKey) return;
    const goalRow = (g, i, tag) => `<button class="card goalrow${done[GOALS.indexOf(g)] ? ' got' : ''}" data-gotab="${tabOpen(g.tab) ? g.tab : ''}"><b>${tag}</b><span>${g.text}</span><span class="rw">${rewardHtml(g.reward)}</span></button>`;
    html = hd(`${ico(UI.page, 20, false)} NEXT UP`, `<span class="rw">${nDone}/${GOALS.length} DONE</span>`);
    html += next.length ? next.map((g, i) => goalRow(g, i, i ? '' : 'NEXT')).join('') : '<div class="note">Every open goal is done. New ones appear as the farm grows.</div>';
    html += `<button class="card goalrow" data-guide="journal"><b>${ico(UI.book, 20, false, '')}</b><span>The Guide book explains every part of the farm.</span></button>`;
    if (nDone) html += `<button class="card goalrow more" data-slot="goals:done"><span>${showDone ? 'HIDE' : 'SHOW'} ${nDone} DONE</span></button>` + (showDone ? GOALS.map((g, i) => done[i] ? goalRow(g, i, 'DONE') : '').join('') : '');
    // collection pages: a row each (once something of it is open or found); each opens to its cards
    const pageOpen = {crops: 1, fish: S.isUnlocked(s, 'skill:fishing'), forage: S.isUnlocked(s, 'skill:foraging'), ores: S.isUnlocked(s, 'skill:mining'), made: S.isUnlocked(s, 'skill:crafting'),
      critters: S.isUnlocked(s, 'skill:catching'), pets: S.isUnlocked(s, 'tab:pets'), trade: S.isUnlocked(s, 'build:mill')};
    html += hd('COLLECTION');
    for (const p of LOG_PAGES) {
      const got = p.ids.filter(id => s.log[id]).length, full = !!s.claimed['log:' + p.id] || pageDone(s, p);
      if (!got && !pageOpen[p.id]) continue;
      html += `<button class="hd" data-slot="page:${p.id}" data-tip="A full page pays ${rewardText(p.reward)}"><span>${openPage === p.id ? '- ' : '+ '}${p.name.toUpperCase()} ${got}/${p.ids.length}</span>${bar(got / p.ids.length)}<span>${full ? 'DONE' : rewardHtml(p.reward)}</span></button>`;
      if (openPage === p.id) for (const id of p.ids) { const e = logEntry(id);
        html += card({id: 'log:' + id, icon: s.log[id] ? ico(e.art, 32) : ico(UI.lock, 20, false), name: s.log[id] ? e.name.toUpperCase() : '???', lvb: s.log[id] ? fmt(s.log[id]) : '', state: s.log[id] ? '' : 'dim', title: s.log[id] ? e.name : 'Not found yet'}); }
    }
    // PLANTS n/50: every plant in roster order; the ones not picked yet are a dark shape with a ?
    const nFound = S.plantsFound(s);
    html += `<button class="hd" data-slot="page:plants" data-tip="Every plant you have picked"><span>${openPage === 'plants' ? '- ' : '+ '}PLANTS ${nFound}/${CROPS.length}</span>${bar(nFound / CROPS.length)}</button>`;
    if (openPage === 'plants') for (const c of CROPS) {
      const got = !!s.cropsFound[c.id];
      html += card({id: 'plant:' + c.id, icon: ico(produceArt(c), 32) + (got ? '' : '<i class="qm">?</i>'), name: got ? c.name.toUpperCase() : '???', state: got ? '' : 'locked',
        sub: got ? `<span class="tr">${traitWord(c)}</span><span class="tr">${CWHERE[c.group]}</span><span>${coinI()}${fmt(c.sell)}</span>` : '', title: got ? `${c.name}: ${c.desc}` : 'Not picked yet'});
    }
    // ORCHARD n/8: the orchard plants whose fruit has been picked once (shown once bees open)
    if (S.isUnlocked(s, 'build:hive')) {
      const nOrch = ORCHARD.filter(c => s.cropsFound[c.id]).length;
      html += `<button class="hd" data-slot="page:orchard" title="Every orchard plant you have picked"><span>${openPage === 'orchard' ? '- ' : '+ '}ORCHARD ${nOrch}/${ORCHARD.length}</span>${bar(nOrch / ORCHARD.length)}</button>`;
      if (openPage === 'orchard') for (const c of ORCHARD) {
        const got = !!s.cropsFound[c.id];
        html += card({id: 'plant:' + c.id, icon: ico(produceArt(c), 32) + (got ? '' : '<i class="qm">?</i>'), name: got ? c.name.toUpperCase() : '???', state: got ? '' : 'locked',
          sub: got ? `<span class="tr">${itemIco(c.honey, 18)}${ITEMS[c.honey].name.toUpperCase()}</span><span>${coinI()}${fmt(c.sell)}</span>` : '', title: got ? `${c.name}: ${c.desc}` : 'Not picked yet'});
      }
    }
    // MASTERY n/174: the star marks (rewards), then every plant with its stars (open from the Mastery level)
    if (mOn) {
      const title = S.masteryTitle(s);
      html += `<button class="hd" data-slot="page:mastery" data-tip="3 stars for every plant, from how many you have picked"><span>${openPage === 'mastery' ? '- ' : '+ '}MASTERY ${mTot}/${S.MASTERY_TOTAL}</span>${bar(mTot / S.MASTERY_TOTAL)}<span>${title ? title.toUpperCase() : ico(STAR_ART.full, 18, false, '')}</span></button>`;
      if (openPage === 'mastery') {
        for (const mk of MASTERY_MARKS) html += `<div class="note mk${mTot >= mk.n ? ' got' : ''}">${ico(mTot >= mk.n ? STAR_ART.gold : STAR_ART.empty, 18, false, '')}<b>${mk.n}</b><span>${mk.text}</span>${mk.reward.coins ? `<span class="cp">${coinI()}${fmt(mk.reward.coins)}</span>` : ''}</div>`;
        for (const c of [...CROPS, ...ORCHARD]) {
          const got = !!s.cropsFound[c.id], st = S.masteryStars(s, c.id), n = S.pickedOf(s, c.id);
          html += card({id: 'mast:' + c.id, icon: ico(produceArt(c), 32) + (got ? '' : '<i class="qm">?</i>'), name: got ? c.name.toUpperCase() : '???', state: got ? '' : 'locked',
            sub: got ? `<span class="sts">${starsHtml(st)}</span>${st >= 3 ? '' : `<span>${fmt(n)}/${fmt(S.masteryNeedsOf(c.id)[st])}</span>`}` : '', title: got ? `${c.name}: ${st} of 3 stars` : 'Not picked yet'});
        }
      }
    }
    html += jr.html;   // Sky Routes: Badges and Field Guide
  } else {
    key = JSON.stringify([tab, keysOpen, s.stats, Math.floor((Date.now() - lastSaved) / 10000), readOnly, nightLook, cinePref, dayPart(), uiZ(), pref.get('ui', '1'), theme(), gfxPref(), view ? view.gfx.tier : '', logNew()]);
    if (key === menuKey) return;
    if (keysOpen) html = kbHtml(); else
    html = `<div class="set"><button class="sb" data-act="title">TITLE MENU</button><button class="sb" data-act="cam">RESET CAMERA</button><button class="sb" data-act="guide">GUIDE</button><button class="sb wn" data-act="wnew">WHAT'S NEW${logNew() ? '<i class="new">NEW</i>' : ''}</button><button class="sb" data-act="keys">CONTROLS</button></div>
      <div class="set"><span>SOUND</span>${[['master', 'MASTER'], ['music', 'MUSIC'], ['sfx', 'EFFECTS']].map(([k, n]) => `<div class="vol" data-vol="${k}"><span>${n}</span><div class="vtrack" role="slider" aria-label="${n} volume" aria-valuemin="0" aria-valuemax="100"><i></i><u></u></div><b></b></div>`).join('')}</div>
      <div class="set"><button class="sb" data-act="export">EXPORT SAVE</button><button class="sb" data-act="import">IMPORT FILE</button><button class="sb" data-act="paste">PASTE SAVE</button><button class="sb" data-act="reset">NEW FARM</button>
        <p>${readOnly ? 'Not saving (see the message at the top).' : lastSaved ? 'Saved ' + secs((Date.now() - lastSaved) / 1000) + ' ago. ' : ''}Saves stay in this browser; export one to keep a copy or move it.</p></div>
      <div class="set"><span>DISPLAY</span>${[['bright', 'BRIGHTNESS', 'Brightness'], ['ui', 'UI SIZE', 'UI size']].map(([k, n, a]) => { const L = slideVals(k); return `<div class="vol vw"><span>${n}</span><div class="vtrack" data-slide="${k}" tabindex="0" role="slider" aria-label="${a}" aria-valuemin="${Math.round(L[0] * 100)}" aria-valuemax="${Math.round(L[L.length - 1] * 100)}"><i></i><u></u></div><b></b></div>`; }).join('')}<p>Brightness changes only the farm view. UI size is the size of buttons, panels and text. ${UI_SIZES.filter(uiFits).length < UI_SIZES.length ? 'Sizes that would not fit this screen are skipped.' : ''}</p></div>
      <div class="set"><button class="sb" data-act="theme">THEME: ${theme().toUpperCase()}</button><button class="sb${nightLook ? ' on' : ''}" data-act="night">NIGHT LOOK: ${nightLook ? 'ON' : 'OFF'}</button><p>${dayPart()}. A day is ${DAY / 60} minutes of play; some critters only come out at night. Turning the look off keeps the clock.</p></div>
      <div class="set"><button class="sb" data-act="gfx">GRAPHICS: ${gfxPref().toUpperCase()}</button><p>${gfxPref() === 'auto' ? 'Auto picks the look for this device and lowers it if the game runs slowly. Now: ' + (view ? view.gfx.tier : 'high').toUpperCase() + '.' : 'Low draws the least and saves power. High draws everything.'}</p></div>
      <div class="set"><button class="sb${cinePref ? ' on' : ''}" data-act="cine">CINEMATIC CAMERA: ${cinePref ? 'ON' : 'OFF'}</button><p>When you rest, the camera drifts slowly around your farm.</p></div>
      <div class="set"><p>Crops picked: ${fmt(s.stats.harvested)} · fish caught: ${fmt(s.stats.caught)} · trees chopped: ${fmt(s.stats.chopped || 0)} · rocks mined: ${fmt(s.stats.mined || 0)} · orders: ${fmt(s.stats.orders || 0)} · trips: ${fmt(s.stats.trips || 0)} · honey: ${fmt(s.stats.honey || 0)} · critters caught: ${fmt(s.stats.critters || 0)} · flowers planted: ${fmt(s.stats.flowers || 0)} · coins earned: ${fmt(s.stats.earned)} · food cooked: ${fmt(s.stats.cooked)} · ${VERSION}</p></div>`;
  }
  menuKey = key;
  const g = $('grid'), st = renderMenu.tab === tab ? g.scrollTop : 0, fk = document.activeElement && g.contains(document.activeElement) && document.activeElement.dataset.slide;
  g.innerHTML = html; g.scrollTop = st; snapGrid();
  if (fk) { const f = g.querySelector(`[data-slide="${fk}"]`); if (f) f.focus({preventScroll: true}); }   // a slider keeps its focus when the menu redraws
  if (tab === 'settings') { if (keysOpen) kbPaint(); else syncVol(); }
  // a new tab's cards step in; a newly picked card snaps its frame in (not on every redraw of the same pick)
  if (renderMenu.tab && renderMenu.tab !== tab) replay(g, 'a-swap');
  const pk = g.querySelector('.sel'), pid = pk ? tab + pk.dataset.slot : '';
  if (pk && renderMenu.tab === tab && pid !== renderMenu.pick) replay(pk, 'a-pick');
  renderMenu.tab = tab; renderMenu.pick = pid;
  $('vlabel').textContent = TABS.find(t => t.id === tab).label;
  updateTabs();
}
let openPage = null;   // Journal: the collection page whose cards are showing
let plantFilter = 'all', plantSort = 'level';   // the seed drawer: group tab and sort
const CWHERE = {shop: 'SEED SHOP', woods: 'MOSSY WOODS', flowers: 'FLOWER MEADOW', rare: 'EXPEDITIONS', orchard: 'ORCHARD'};
const TRAIT_WORD = {orchard: 'NO WATER', classic: 'CLASSIC', fast: 'FAST', big: 'SLOW AND BIG', regrows: 'REGROWS', night: 'NIGHT BLOOM', thirsty: 'THIRSTY', dry: 'DRY', bee: 'BEE FLOWER', pet: 'PET TREAT'};
// cards are narrow: a key plant says INGREDIENT there, and the info pane names the recipe (long)
const traitWord = (c, long) => c.trait === 'lucky' ? 'LUCKY ' + MUTATIONS[c.arg].name.toUpperCase() : c.trait === 'key' ? (long ? 'INGREDIENT OF ' + RECIPES[c.arg].name.toUpperCase() : 'INGREDIENT') : TRAIT_WORD[c.trait];
// volume sliders (Settings): patched in place, so a drag is never interrupted by a redraw
function syncVol() {
  for (const v of document.querySelectorAll('.vol')) {
    const x = A.getVolume(v.dataset.vol), p = Math.round(x * 100);
    v.querySelector('i').style.width = p + '%'; v.querySelector('u').style.left = p + '%'; v.querySelector('b').textContent = p + '%'; v.querySelector('.vtrack').setAttribute('aria-valuenow', p);
  }
  for (const t of document.querySelectorAll('.vtrack[data-slide]')) {   // brightness and UI size: stepped sliders
    const k = t.dataset.slide, L = slideVals(k), i = slideDrag && slideDrag.t === t ? slideDrag.i : slideIdx(k), p = L.length > 1 ? Math.round(100 * i / (L.length - 1)) : 0, row = t.parentNode;
    row.querySelector('i').style.width = p + '%'; row.querySelector('u').style.left = p + '%'; row.querySelector('b').textContent = Math.round(L[i] * 100) + '%'; t.setAttribute('aria-valuenow', Math.round(L[i] * 100));
  }
}
// stepped sliders (Settings > DISPLAY). bright: 50-150% in 5% steps, a CSS filter on the farm canvas (nothing set at 100%).
// ui: only the sizes that fit this screen (uiFits); a drag shows the step and applies it on release, because applyUI rebuilds every icon.
const briPref = () => { const v = +pref.get('bright', '1'); return v >= 0.5 && v <= 1.5 ? v : 1; };
const applyBright = () => { const b = briPref(), c = $('view'); if (c) c.style.filter = Math.abs(b - 1) < 1e-6 ? '' : `brightness(${b})`; };
const slideVals = k => k === 'ui' ? UI_SIZES.filter(uiFits) : Array.from({length: 21}, (_, i) => Math.round((0.5 + i * 0.05) * 100) / 100);
const slideIdx = (k, v = k === 'ui' ? window.uiSize || 1 : briPref()) => { const L = slideVals(k); let b = 0; L.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(L[b] - v)) b = i; }); return b; };
let slideDrag = null;
function slideSet(k, i, commit) {   // pick step i; bright applies at once, ui only on commit
  const v = slideVals(k)[i];
  if (k === 'bright') { pref.set('bright', String(v)); applyBright(); }
  else if (commit && v !== (window.uiSize || 1)) { window.uiWant = v; pref.set('ui', String(v)); onResize(); menuKey = ''; }
  syncVol();
}
applyBright();
// everything a skill unlocks, by level: [level, name, kind]
function unlocksOf(k) {
  const out = PERKS[k].map(([L, text]) => [L, text.split(':')[0], 'perk', text]);
  if (k === 'farming') for (const c of CROPS) if (c.lvl > 1 && !c.rare) out.push([c.lvl, c.name, 'crop', `New crop: ${c.name}`]);
  if (k === 'beekeeping') for (const c of ORCHARD) if (c.bk > 1) out.push([c.bk, c.name, 'crop', `New orchard plant: ${c.name}`]);
  if (k === 'fishing') for (const f of FISH) if (f.lvl > 1) out.push([f.lvl, f.name, 'fish', `New fish: ${f.name}`]);
  if (k === 'foraging') { for (const B of Object.values(BUSHES)) { if (B.lvl > 1) out.push([B.lvl, ITEMS[B.item].name, 'item', `Pick ${ITEMS[B.item].name.toLowerCase()}s`]); if (B.rare) out.push([B.rare.lvl, ITEMS[B.rare.item].name, 'item', `Rare find: ${ITEMS[B.rare.item].name}`]); } }
  if (k === 'mining') for (const o of ORES) if (o.lvl > 1) out.push([o.lvl, ITEMS[o.id].name, 'item', `Rocks can hold ${ITEMS[o.id].name.toLowerCase()}`]);
  const tools = new Set();
  for (const [id, r] of Object.entries(RECIPES)) if (r.station === k && r.lvl > 1) {
    if (r.out.tool) { const t = TIERS[r.out.tool[1]]; if (!tools.has(t)) { tools.add(t); out.push([r.lvl, t + ' tools', 'recipe', `${t} tools at the Workbench`]); } }
    else out.push([r.lvl, r.name, 'recipe', `New recipe: ${r.name}`]);
  }
  if (k === 'catching') for (const id of CRITTER_ORDER) { const C = CRITTERS[id]; if (C.lvl > 1) out.push([C.lvl, C.name, 'critter', `New critter: ${C.name}${C.when === 'night' ? ' (at night)' : ''}`]); }
  if (k === 'mining') out.push([PETS.mole.found[1], 'Mole', 'pet', 'Mole eggs in the Pets tab']);
  if (k === 'brewing') out.push([PETS.beetle.found[1], 'Beetle', 'pet', 'Beetle eggs in the Pets tab']);
  return out.sort((a, b) => a[0] - b[0]);
}
// what Farm levels open: land types and expeditions
const farmUnlocks = () => [
  [LANDS.meadow.fl, 'Land', 'Buy more land'],
  ...EXPEDITION_ORDER.map(id => [EXPEDITIONS[id].fl, EXPEDITIONS[id].name, `Expedition: ${EXPEDITIONS[id].name}`]),
].sort((a, b) => a[0] - b[0]);
// one-time rewards, as icons (Journal tab) or words (toasts)
const rewardHtml = r => [r.coins ? coinI() + fmt(r.coins) : '', r.food ? foodI() + r.food : '', ...Object.entries(r.items || {}).map(([id, n]) => itemIco(id, 16) + n)].filter(Boolean).join(' ');
const rewardText = r => [r.coins ? fmt(r.coins) + ' coins' : '', r.food ? r.food + ' food' : '', ...Object.entries(r.items || {}).map(([id, n]) => ITEMS[id].name.toLowerCase() + ' x' + n)].filter(Boolean).join(', ');
// a toast's reward: coins and food, and the items folded into one count when there are several kinds ("11 items")
const rewardShort = r => { const it = Object.entries(r.items || {}), n = it.reduce((a, [, k]) => a + k, 0);
  return [r.coins ? fmt(r.coins) + ' coins' : '', r.food ? r.food + ' food' : '', it.length > 1 ? n + ' items' : it.length ? ITEMS[it[0][0]].name.toLowerCase() + ' x' + n : ''].filter(Boolean).join(', '); };
// time of day, for Settings and the clock
function dayPart() {
  const d = Math.floor(s.time / DAY) + 1, p = (s.time % DAY) / DAY, n = nightness(s.time);
  return `Day ${d}, ${n >= 1 ? 'night' : n > 0 ? (p < 0.75 ? 'evening' : 'dawn') : p < 0.29 ? 'morning' : 'afternoon'}`;
}
let nightLook = pref.get('night', '1') !== '0';
// graphics tier: bramble.gfx = auto | low | medium | high (per device, not in the farm save); bramble.gfx.auto = the tier Auto stepped down to; ?gfx=low|medium|high forces one for tests
const GFX_PICKS = ['auto', 'low', 'medium', 'high'], gfxQuery = new URLSearchParams(location.search).get('gfx');
const gfxPref = () => { const v = ls.get('bramble.gfx'); return GFX_PICKS.includes(v) ? v : 'auto'; };
let cinePref = pref.get('cine', '0') === '1', cineForce = false;   // cineForce: a test turned the orbit on (test pages never orbit by themselves)
// UI size: index.html's applyUI() zooms the page by uiZ (the 3D view is zoomed back). Screen points (mouse, projected
// world points, getBoundingClientRect) are real px: divide by uiZ before using them as CSS positions.
// The choices are the wanted size; applyUI picks the real zoom so one UI pixel is a whole number of device pixels (window.uiPxDev).
const UI_SIZES = [0.5, 1, 1.5, 2];   // no 75%: on a 1x screen it gives 1.5 device px per UI pixel
const uiZ = () => window.uiZ || 1, scrW = () => innerWidth / uiZ();
const uiFits = v => v <= 1 || Math.round(2 * v * (devicePixelRatio || 1)) <= (window.uiMaxN || 1e9);   // a size is skipped when its device px per UI pixel is more than the screen takes
let showDone = false;   // Log tab: finished milestones folded away
const nextUnlock = (k, L) => unlocksOf(k).find(u => u[0] > L);
// the status plate (top left): coins, pet food once pets are open, the Farm level bar and what opens next
function updateWallet() {
  const pf = S.isUnlocked(s, 'tab:pets'), f = pf ? `${foodI()}${fmt(s.food)}` : '', c = `${coinI()}${fmt(s.coins)}`, [fl, fxp, fneed] = S.farmLevelInfo(s), nu = S.nextUnlock(s);
  const k = f + c + '|' + fl + '|' + (nu ? nu.fl : 0) + '|' + (fneed ? Math.round(100 * fxp / fneed) : 100);
  if (updateWallet.k !== k) {
    updateWallet.k = k;
    $('wFood').innerHTML = f; $('wCoins').innerHTML = c;
    // a number that changed hops
    if (updateWallet.f !== undefined && updateWallet.f !== f) replay($('wFood'), 'a-hop');
    if (updateWallet.c !== undefined && updateWallet.c !== c) replay($('wCoins'), 'a-hop');
    updateWallet.f = f; updateWallet.c = c;
    // what the next level opens, by name ("SKILLS AT LV 2"); the phone plate drops the "+N"
    const names = nu ? nu.ids.map(id => unlockInfo(id).name.toUpperCase()) : [];
    $('fl').querySelector('.ft').innerHTML = `<span>FARM LV ${fl}</span><span class="rw">${nu ? `<span class="on1">${names[0]}</span>${names.length > 1 ? `<i class="mo"> +${names.length - 1}</i>` : ''} AT LV ${nu.fl}` : 'ALL OPEN'}</span>`;
    $('fl').querySelector('.gbar i').style.width = (fneed ? Math.round(100 * fxp / fneed) : 100) + '%';
    $('fl').querySelector('.nx').innerHTML = nu ? nu.ids.slice(0, 4).map(id => ico(unlockInfo(id).art, 36, false)).join('') : '';
    $('fl').title = nu ? `Farm level ${fl}. At level ${nu.fl}: ${nu.ids.map(id => unlockInfo(id).name).join(', ')}. All skill XP fills the Farm level bar.` : `Farm level ${fl}: everything is open.`;
  }
  const q = QTY[qtyI]; $('sell').disabled = s.food < 1;
  const sk = `${s.food < 1}|${q}`; if (updateWallet.s !== sk) { updateWallet.s = sk;
    $('sell').innerHTML = `SELL ${foodI()}<span class="to">${ico(UI.arrow, 14, false)}${coinI()}</span>`; $('sell').title = `Sell ${q} pet food for ${q * FOOD_PRICE} coins`; snapSell(); }
}

function missing(c) {
  const out = [];
  if (s.coins < (c.coins || 0)) out.push(fmt(c.coins - s.coins) + ' coins');
  if (s.food < (c.food || 0)) out.push(fmt(c.food - s.food) + ' food');
  for (const [id, n] of Object.entries(c.items || {})) if ((s.items[id] || 0) < n) out.push((n - (s.items[id] || 0)) + ' ' + ITEMS[id].name.toLowerCase());
  return out.length ? 'You need ' + out.join(', ') + ' more.' : '';
}

// ---------- INFO panel ----------
let infoKey = '';
const bbtn = (attrs, label, on = false, dis = false) => `<button class="tbtn${on ? ' on' : ''}" ${attrs} ${dis ? 'disabled' : ''}>${label}</button>`;
// MOVE and SELL sit at the bottom of every building's panel. SELL needs a second tap within SELL_ARM_MS: the button turns into
// "SELL FOR <refund>? CONFIRM" (patched in place, so the tap that follows is never lost to a redraw).
const SELL_ARM_MS = 4000;
let sellArm = null;   // {id, until}
const sellArmed = b => !!sellArm && sellArm.id === b.id && performance.now() < sellArm.until;
const refundHtml = r => costHtml(r).replace('FREE', coinI() + '0');
const SELL_NO = {house: 'YOUR HOME', away: 'AWAY ON A TRIP', homes: 'PETS NEED IT'};
function sellBtn(b) {
  const why = S.sellProblem(s, b), r = S.sellRefund(s, b), site = !!b.build;
  if (why) return `<button class="tbtn sl" data-sellb="${b.id}" disabled><span>SELL</span><span class="c">${SELL_NO[why]}</span></button>`;
  if (sellArmed(b)) return `<button class="tbtn sl arm" data-sellb="${b.id}"><span>${site ? 'CANCEL FOR' : 'SELL FOR'} ${refundHtml(r)}?</span><span>CONFIRM</span></button>`;
  return `<button class="tbtn sl" data-sellb="${b.id}"><span>${site ? 'CANCEL BUILD' : 'SELL'}</span><span class="c">${refundHtml(r)}</span></button>`;
}
const actsRow = b => `<div class="acts"><div class="two"><button class="tbtn mv" data-move="${b.id}"><span>MOVE</span></button><button class="tbtn mv" data-rot="${b.id}"><span>ROTATE</span></button></div>${sellBtn(b)}</div>`;
// the SELL button's look follows the arm timer without redrawing the panel
function syncSell() {
  const el = $('info').querySelector('[data-sellb]'); if (!el || !s) return;
  const b = s.buildings.find(x => x.id === +el.dataset.sellb); if (!b) return;
  if (el.classList.contains('arm') !== sellArmed(b)) el.outerHTML = sellBtn(b);
}
function buildingInfo(b) {
  const r = buildingBody(b), i = r.indexOf('|'), rf = S.sellRefund(s, b);
  return r.slice(0, i) + ',' + [b.x, b.z, b.r || 0, S.sellProblem(s, b), rf.coins, !!b.build].join('') + r.slice(i) + actsRow(b);
}
function buildingBody(b) {
  const d = BUILDINGS[b.kind], head = `<div class="itext"><b>${ico(d.art, 28)}${d.label.toUpperCase()}</b>`;
  if (b.build) {
    const left = b.build.need - b.build.t;
    return [b.id, 'site', Math.ceil(left)].join() + `|${head}Being built. It builds itself: nobody has to work on it.</div>
      <div class="irow"><span>${ico(UI.clock, 18, false)}</span>${bar(b.build.t / b.build.need)}</div>
      <div class="cells"><span class="w">${secs(left)} LEFT</span></div>`;
  }
  if (b.rb) {   // moved: it does no work until it is rebuilt (storage and homes still count)
    const left = b.rb.t;
    return [b.id, 'rb', Math.ceil(left)].join() + `|${head}Rebuilding at its new spot. It does no work until it is done.</div>
      <div class="irow"><span>${ico(UI.clock, 18, false)}</span>${bar(1 - b.rb.t / b.rb.total)}</div>
      <div class="cells"><span class="w">Rebuilding ${secs(left)}</span></div>`;
  }
  if (b.kind === 'greenhouse') {
    const n = S.plots(s).filter(t => S.greenhouseNear(s, t)).length;
    return [b.id, 'gh', n].join() + `|${head}${d.blurb}</div>
      <div class="cells"><span class="w">RANGE ${GREENHOUSE.range} CELLS</span><span class="w">PLOTS IN RANGE ${n}</span><span class="w">LUCK +${GREENHOUSE.luck}</span></div>`;
  }
  if (d.store) {
    const used = S.storedCount(s);
    return [b.id, used].join() + `|${head}${d.blurb}</div>
      <div class="cells"><span class="w">${ico(UI.box, 18, false)} STORED ${fmt(used)}</span></div>${bbtn('data-goto="storage"', '<span>OPEN STORAGE</span>')}`;
  }
  if (S.isWorkshop(b)) {   // Mill, Jam house, Press, Loom: a queue of goods, a level, an upgrade
    const L = b.lv, r = RECIPES[b.recipe], need = r ? S.recipeCount(r) : 0, working = !!r && b.items.length >= need, pick = r && S.recipePick(s, r), out = b.out || [];
    const pct = working ? Math.round(100 * b.t / r.time) : 0, full = !!r && out.length >= S.OUT_CAP, up = S.wsUpgradeCost(b), why = S.wsUpgradeProblem(s, b), at = L < WS_MAX ? WS_MADE[L] : 0, slots = wsSlots(L);
    const status = !r ? 'Idle: add goods to the queue' : full ? 'Out box full: waiting for a pet to carry it to storage' : working ? `Making ${ITEMS[b.recipe].name.toLowerCase()}: ${pct}%` : b.reserved.length ? 'Ingredients on the way' : pick ? 'Waiting for a hauler' : 'Waiting for ingredients in storage';
    const goods = TRADE.filter(g => g.ws === b.kind), probs = goods.map(g => S.recipeProblem(s, b, g.id));
    const needsOf = g => g.needs.map(([id, n]) => `<span class="cp">${itemIco(id, 16)}${n}</span>`).join('');
    return [b.id, b.queue.join('.'), b.items.length, b.reserved.length, Math.round(20 * b.t / (r ? r.time : 1)), L, b.made, b.loop, !!pick, out.length, why, probs.join('.')].join() + `|${head}${status}.</div>
      <div class="irow"><span>${ico(SKILLS.crafting.icon, 18)}</span>${bar(working ? b.t / r.time : 0)}</div>
      <div class="cells"><span title="Workshop level">LEVEL ${L}/${WS_MAX}</span><span title="Goods made here">MADE ${fmt(b.made)}</span><span>QUEUE ${b.queue.length}/${slots}</span><span>SPEED x${wsSpeed(L).toFixed(2)}</span>${out.length ? `<span class="w">OUT BOX ${itemIco(out[0], 18)}${out.length}/${S.OUT_CAP}</span>` : ''}</div>
      ${L < WS_MAX ? `<div class="irow"><span>${ico(UI.star, 18, false)}</span>${bar(Math.min(1, b.made / at))}</div>` : ''}
      ${b.queue.map((id, i) => bbtn(`data-wunq="${i}" data-id="${b.id}"`, `<span>${itemIco(id, 16)}${ITEMS[id].name.toUpperCase()}</span><span class="c">REMOVE</span>`, i === 0)).join('')}
      ${b.queue.length ? bbtn(`data-wloop="${b.id}"`, `<span>REPEAT QUEUE</span><span class="c">${b.loop ? 'ON' : 'OFF'}</span>`, b.loop) : ''}
      ${goods.map((g, i) => { const p = probs[i], tag = p === 'locked' ? ico(UI.lock, 16, false) + 'FARM LV ' + S.unlockLevel('rec:' + g.id) : p === 'level' ? ico(UI.lock, 16, false) + 'WORKSHOP LV ' + g.wl : needsOf(g);
        return bbtn(`data-wq="${g.id}" data-id="${b.id}"`, `<span>${ico(g.art, 16)}${g.name.toUpperCase()}</span><span class="c">${tag}</span>`, false, !!p || b.queue.length >= slots); }).join('')}
      ${L < WS_MAX ? bbtn(`data-wup="${b.id}"`, `<span>UPGRADE TO LV ${L + 1}</span><span class="c">${why === 'made' ? `${fmt(b.made)}/${at} GOODS` : why === 'locked' ? ico(UI.lock, 16, false) + 'FARM LV ' + S.unlockLevel('ws:' + (L + 1)) : costHtml({coins: up.coins, items: up.items})}</span>`, false, !!why) : ''}
      <div class="itext small">A level adds a queue slot, cuts the time by 10% and opens more goods. Upgrades need planks and bricks. The farmer, or a pet on Hauling, carries the ingredients in and the goods out.</div>`;
  }
  if (d.wagon) {   // Market wagon: 3 contracts of goods and crops
    const w = s.wagon, mk = S.makeableGoods(s).length;
    const prizeOf = p => !p ? '' : p.kind === 'part' ? `<span class="w">PRIZE ${Object.entries(p.items).map(([id, n]) => itemIco(id, 16) + n).join('')}</span>` : p.kind === 'seed' ? `<span class="w">PRIZE ${S.cropById[p.id].name.toUpperCase()} SEED</span>` : `<span class="w">PRIZE FREE ${BUILDINGS[p.id].label.toUpperCase()}</span>`;
    const rows = w.c.map(c => `<div class="order"><div class="cells">${c.gold ? '<span class="w">GOLD</span>' : ''}${c.lines.map(l => `<span class="w">${itemIco(l.item, 20)}${l.n} ${ITEMS[l.item].name.toUpperCase()} · HAVE ${fmt(s.items[l.item] || 0)}</span>`).join('')}</div>
      <div class="cells"><span class="w">PAYS ${coinI()}${fmt(c.coins)}${c.xp ? ` · ${fmt(c.xp)} FARMING XP` : ''}</span>${prizeOf(c.prize)}<span class="w">${ico(UI.clock, 18, false)} ${secs(c.left)} LEFT</span></div>
      ${bbtn(`data-wdeliver="${c.id}"`, '<span>DELIVER</span>', false, !!S.wagonProblem(s, c.id))}</div>`).join('');
    return [b.id, w.c.map(c => [c.id, Math.ceil(c.left / 5), c.lines.map(l => Math.min(l.n, s.items[l.item] || 0)).join('/')].join(':')).join(';'), mk, Math.ceil(w.gap / 5), w.c.length].join() + `|${head}${d.blurb}</div>
      ${rows || `<div class="itext">${mk ? `No contracts now. The next one comes in about ${secs(Math.max(0, w.gap))}.` : 'No contracts yet. Build a Mill (or another workshop) and open a good to make: contracts only ask for goods you can make.'}</div>`}
      <div class="itext small">A contract pays more than selling the goods and gives a lot of Farm XP. It leaves when its time runs out. Deliver from storage at once.</div>`;
  }
  if (S.isStation(b)) {
    const r = RECIPES[b.recipe], need = r ? S.recipeCount(r) : 0, working = !!r && b.items.length >= need, sk = d.station, L = lv(sk);
    const verb = {cooking: 'Cooking', crafting: 'Making', brewing: 'Brewing'}[sk];
    const pick = r && S.recipePick(s, r);
    const out = b.out || [], full = !!r && !!r.out.items && out.length >= S.OUT_CAP;
    const status = !r ? (b.kind === 'bench' ? 'Idle: nothing to make' : 'Stopped: no recipe')
      : full ? 'Out box full: waiting for a pet to carry it to storage' : working ? `${verb}: ${Math.round(100 * b.t / r.time)}%` : b.reserved.length ? 'Ingredients on the way' : pick ? 'Waiting for a hauler' : 'Waiting for ingredients in storage';
    // tool recipes: only the next tier of each tool shows (a tool is made once); recipes with fish wait for Fishing
    const fishOpen = S.isUnlocked(s, 'skill:fishing');
    const list = S.isStation(b) ? recipesFor(b.kind).filter(id => { const q = RECIPES[id]; return b.recipe === id || ((!q.out.tool || s.tools[q.out.tool[0]] === q.out.tool[1] - 1) && (fishOpen || !q.needs.some(n => n.kind === 'fish'))); }) : [];
    const needs = r ? r.needs.map(q => `${q.id ? itemIco(q.id, 18) : ''}${q.n} ${q.id ? '' : (q.distinct ? 'different ' : '') + q.kind + (q.n > 1 ? 's' : '')}`).join(' + ') : '';
    return [b.id, b.recipe, b.items.join(), b.reserved.length, r ? Math.round(20 * b.t / r.time) : 0, L, !!pick, list.join(), JSON.stringify(s.tools), out.length, s.battle.recipes.join()].join() + `|${head}${status}.</div>
      <div class="irow"><span>${ico(SKILLS[sk].icon, 18)}</span>${bar(working ? b.t / r.time : need ? b.items.length / need : 0)}</div>
      <div class="cells"><span class="w">${b.items.map(id => itemIco(id, 20)).join('') || 'EMPTY'}</span>${needs ? `<span class="w">NEEDS ${needs}</span>` : ''}${out.length ? `<span class="w">OUT BOX ${itemIco(out[0], 18)}${out.length}/${S.OUT_CAP}</span>` : ''}</div>
      ${list.map(id => { const q = RECIPES[id], why = S.recipeProblem(s, b, id);
        const tag = why === 'level' ? ico(UI.lock, 16, false) + 'LV ' + q.lvl : why === 'tool' ? 'OTHER BENCH' : why === 'ribbons' ? ico(UI.lock, 16, false) + 'RIBBONS' : q.time + 'S';
        return bbtn(`data-recipe="${id}" data-id="${b.id}"`, `<span>${q.out.tool ? ico(toolArt(...q.out.tool), 16) : ''}${q.name.toUpperCase()}</span><span class="c">${tag}</span>`, b.recipe === id, !!why); }).join('')}
      ${list.some(id => S.recipeProblem(s, b, id) === 'ribbons') ? '<div class="itext small">Sold at the Ribbon Stall.</div>' : ''}
      ${r ? bbtn(`data-recipe="-" data-id="${b.id}"`, '<span>STOP</span><span class="c">ITEMS GO BACK</span>') : ''}
      <div class="itext small">${r ? r.blurb : d.blurb}</div>`;
  }
  if (b.kind === 'board') {
    const rows = s.orders.map(o => {
      const have = s.items[o.item] || 0, it = ITEMS[o.item];
      const reward = `${coinI()}${fmt(o.coins)}${o.bonus ? ' + ' + (o.bonus[0] === 'food' ? foodI() : itemIco(o.bonus[0], 18)) + o.bonus[1] : ''}`;
      return `<div class="order"><div class="cells"><span class="w">${itemIco(o.item, 20)}${o.n} ${it.name.toUpperCase()} · YOU HAVE ${fmt(have)}</span><span class="w">PAYS ${reward} · ${o.xp} ${SKILLS[o.skill].name.toUpperCase()} XP</span></div>
        ${o.state === 'deliver' ? `<div class="cells"><span class="w">A HAULER IS CARRYING IT (${o.items.length}/${o.n})</span></div>`
          : bbtn(`data-deliver="${o.id}"`, `<span>DELIVER</span><span class="c">${itemIco(o.item, 16)}${o.n}</span>`, false, have < o.n)}
        ${bbtn(`data-skip="${o.id}"`, '<span>SKIP</span>')}</div>`;
    }).join('');
    return [b.id, JSON.stringify(s.orders.map(o => [o.id, o.state, o.items.length, s.items[o.item] || 0]))].join() + `|${head}${d.blurb}</div>
      ${rows || '<div class="itext">No orders yet. Traders ask for things you have gathered or made before; a new order comes once a minute (up to 3).</div>'}
      <div class="itext small">Haulers carry deliveries over (any pet on Hauling, or the farmer).</div>`;
  }
  if (b.kind === 'ring') {   // the Battle Ring: every Sky Route run starts here (route, party, bag, meal, START), with the badges and the run status
    const vp = RUI.panel(s), bt = s.battle;
    return [b.id, bt.badges.length, bt.ribbons, vp.key].join() + `|${head}${d.blurb}</div>
      <div class="cells"><span class="w">BADGES ${bt.badges.length}/${Object.keys(BADGES).length}</span><span class="w">RIBBONS ${fmt(bt.ribbons)}</span>${bt.run ? '<span class="w">A RUN IS ON</span>' : ''}</div>` + vp.html;
  }
  if (b.kind === 'balloon') {
    if (s.trip) {
      const e = EXPEDITIONS[s.trip.to], crew = s.trip.crew.map(id => s.agents.find(a => a.id === id)).filter(Boolean);
      return [b.id, 'trip', Math.ceil(e.time - s.trip.t)].join() + `|${head}Away at the ${e.name.toLowerCase()}.</div>
        <div class="irow"><span>${ico(UI.clock, 18, false)}</span>${bar(s.trip.t / e.time)}</div>
        <div class="cells"><span class="w">BACK IN ${secs(e.time - s.trip.t)}</span><span class="w">${crew.map(a => ico(petArt(a), 18) + a.name.toUpperCase()).join(' ')}</span></div>
        <div class="itext small">The trip only moves on while the game is open.</div>`;
    }
    const fl = S.farmLevel(s), dest = EXPEDITIONS[tripTo] ? tripTo : EXPEDITION_ORDER[0], e = EXPEDITIONS[dest];
    const pets = s.agents.filter(a => a.kind !== 'farmer'), crew = [...tripCrew].filter(id => pets.some(a => a.id === id && S.canCrew(a)));
    const why = S.tripProblem(s, dest, crew);
    const msg = {level: `Needs Farm level ${e.fl} (you are ${fl}).`, crew: crew.length ? `Up to ${MAX_CREW} pets.` : 'A trip takes 1 to 3 pets.', food: `Needs ${e.food * crew.length} food.`}[why] || `${e.food * crew.length} food for the trip.`;
    return [b.id, dest, crew.join(), fl, s.food >= e.food * Math.max(1, crew.length), pets.map(a => a.mode + S.canCrew(a)).join(), (b.out || []).length].join() + `|${head}${d.blurb}</div>
      ${(b.out || []).length ? `<div class="cells"><span class="w">LOOT TO CARRY ${b.out.slice(0, 6).map(id => itemIco(id, 18)).join('')} ${b.out.length}</span></div>` : ''}
      ${EXPEDITION_ORDER.map(id => { const x = EXPEDITIONS[id], lock = fl < x.fl;
        return bbtn(`data-dest="${id}"`, `<span>${x.name.toUpperCase()}</span><span class="c">${lock ? ico(UI.lock, 16, false) + 'FL ' + x.fl : clock(x.time)}</span>`, dest === id); }).join('')}
      <div class="itext small">${lootText(e)}</div>
      <div class="jobs">${pets.map(a => bbtn(`data-crew="${a.id}"`, `<span>${ico(petArt(a), 16)}${a.name.toUpperCase()}</span>`, crew.includes(a.id), !S.canCrew(a))).join('') || '<div class="itext">No pets yet.</div>'}</div>
      ${bbtn('data-send="1"', `<span>SEND</span><span class="c">${foodI()}${e.food * crew.length}</span>`, false, !!why)}
      <div class="itext small">${msg} Pets that are babies, tired or hungry can't go.</div>`;
  }
  if (b.kind === 'yard') {
    const tr = s.agents.filter(a => a.kind !== 'farmer' && S.enabledWorks(a).includes('training'));
    return [b.id, tr.map(a => a.id + ':' + S.petLevel(a)).join()].join() + `|${head}${d.blurb}</div>
      <div class="cells"><span class="w">${tr.length ? 'TRAINING: ' + tr.map(a => a.name.toUpperCase() + ' LV ' + S.petLevel(a)).join(', ') : 'NOBODY TRAINING'}</span></div>
      <div class="itext small">Pets with the Training job practise here. Every ${PET_LV.yardTime} s of training is worth ${PET_LV.yard} pet XP.</div>${bbtn('data-goto="pets"', '<span>OPEN PETS</span>')}`;
  }
  if (b.kind === 'fishpond') {
    const who = s.agents.find(a => a.job && a.job.pond === b);
    return [b.id, b.farmer, who && who.id].join() + `|${head}${d.blurb}</div>
      <div class="cells"><span class="w">${who ? (who.kind === 'farmer' ? 'YOU ARE' : who.name.toUpperCase() + ' IS') + ' FISHING' : 'NOBODY FISHING'}</span></div>
      ${bbtn(`data-pondfarmer="${b.id}"`, `<span>FARMER FISHES HERE</span><span class="c">${b.farmer !== false ? 'ON' : 'OFF'}</span>`, b.farmer !== false)}
      <div class="itext small">Pets with the Fishing job always fish. The farmer fishes when there is no farm work to do.</div>`;
  }
  if (d.hive) {
    const fd = S.hiveFeed(s, b), rate = S.hiveRate(s, b), jars = Math.floor(b.honey), none = fd.n <= 0, hid = fd.honey, left = jars >= HIVE.max || none ? 0 : (Math.ceil(b.honey + 1e-9) - b.honey) / rate;
    return [b.id, jars, Math.round(fd.n * 4), hid, Math.round(left / 5)].join() + `|${head}${d.blurb}</div>
      <div class="irow"><span>${itemIco(hid, 18)}</span>${bar(b.honey / HIVE.max)}</div>
      <div class="cells"><span class="w">${none ? 'NO ORCHARD IN REACH' : jars >= HIVE.max ? 'FULL' : 'NEXT JAR IN ' + secs(left)}</span><span class="w">${itemIco(hid, 16)}${ITEMS[hid].name.toUpperCase()}</span><span class="w">JARS ${jars}/${HIVE.max}</span></div>
      <div class="itext small">${none ? `Plant an orchard plant on free grass within ${HIVE.reach} cells (Plant tab, ORCHARD). Bees only work on mature plants.` : `Mature orchard plants nearby feed it: more and better plants fill it faster, and the best one sets the honey (nectar ${+fd.n.toFixed(2)}, up to ${HIVE.flowers}).`} The farmer, or a pet on Foraging, collects the jars.</div>`;
  }
  if (d.quarry) {
    const lvl = b.lv | 0, up = S.quarryUpCost(b), loads = Math.floor(b.ore), left = loads >= QUARRY.max ? 0 : (Math.ceil(b.ore + 1e-9) - b.ore) * S.quarryTime(s, b), can = !!up && S.canPay(s, up) && !S.quarryUpProblem(s, b);
    return [b.id, loads, lvl, Math.round(left / 5), can].join() + `|${head}${d.blurb}</div>
      <div class="irow"><span>${itemIco('stone', 18)}</span>${bar(b.ore / QUARRY.max)}</div>
      <div class="cells"><span class="w">${loads >= QUARRY.max ? 'FULL' : 'NEXT LOAD IN ' + secs(left)}</span><span class="w">LOADS ${loads}/${QUARRY.max}</span><span class="w">LEVEL ${lvl}/${QUARRY.up.length}</span></div>
      ${up ? bbtn(`data-qup="${b.id}"`, `<span>UPGRADE</span><span class="c">${costHtml(up)}</span>`, false, !can) : '<div class="itext small">Fully upgraded.</div>'}
      <div class="itext small">Each load is ${QUARRY.stone} stone and one roll for ore: iron, gems and fossils get likelier with Mining and with every upgrade. The farmer, or a pet on Mining, empties it.</div>`;
  }
  if (d.decor) return [b.id, S.charmOf(s)].join() + `|${head}${d.blurb}</div>
    <div class="cells"><span class="w">CHARM +${d.decor}</span><span class="w">FARM CHARM ${S.charmOf(s)}</span><span class="w">PETS +${S.charmBonus(s)} WORK</span></div>
    <div class="itext small">Every ${CHARM.per} charm, pets do one more job before they nap (up to +${CHARM.max}).</div>`;
  if (d.arcade) {   // arcade cabinet: PLAY, best score and the bonus for beating it
    const cost = S.arcadeCost(s), ar = s.arcade, bn = ARCADE_BONUS[b.kind], run = ar.run, mine = run && run.cab === b.kind, can = mine || (s.coins >= cost && !run), got = ar.beat[b.kind], fixed = !CAB[b.kind].ready;
    return [b.id, ar.best[b.kind], got, ar.plays[b.kind], cost, can, mine, ar.tickets, fixed].join() + `|${head}${d.blurb}</div>
      <div class="cells"><span class="w">BEST FLOOR ${ar.best[b.kind]}/${ARCADE.floors}</span><span class="w">RUNS ${fmt(ar.plays[b.kind])}</span><span class="w">TICKETS ${fmt(ar.tickets)}</span></div>
      <div class="unl${got ? ' got' : ''}"><b>${got ? 'GOT' : 'BONUS'}</b>${bn.text}</div>
      ${fixed ? '<div class="itext small">This cabinet is under repair. Come back soon.</div>' : bbtn(`data-play="${b.kind}"`, mine ? '<span>CONTINUE RUN</span>' : `<span>PLAY</span><span class="c">${coinI()}${fmt(cost)}</span>`, false, !can)}
      <div class="itext small">A run is ${ARCADE.floors} floors. ${got ? 'You cleared it: the bonus is yours for good.' : 'Clear all ' + ARCADE.floors + ' floors and the bonus is yours for good.'} Floors you clear pay coins and tickets; tickets buy prizes at the Prize Counter.</div>`;
  }
  if (b.kind === 'nest') return [b.id, s.eggs.length, S.homesUsed(s), S.homesTotal(s)].join() + `|${head}${d.blurb}</div><div class="cells"><span class="w">HOMES ${S.homesUsed(s)}/${S.homesTotal(s)}</span><span class="w">EGGS: ${s.eggs.length}</span></div>${bbtn('data-goto="pets"', '<span>OPEN PETS</span>')}`;
  return b.id + `|${head}${d.blurb}</div>`;
}
// Plant Mastery in a plant's info: its stars, the picks to the next star and what that star gives (open from the Mastery level)
const STAR_GIVES = [`+${Math.round(MASTERY.xp * 100)}% FARMING XP`, `+${Math.round(MASTERY.coin * 100)}% COINS`, 'A SIGN AND XP'];
function masteryRow(c, have) {
  if (!have || !S.isUnlocked(s, 'sys:mastery')) return '';
  const st = S.masteryStars(s, c.id), n = S.pickedOf(s, c.id);
  return `<div class="stl"><span>${starsHtml(st)}</span><b>${st >= 3 ? 'MASTERED' : fmt(n) + '/' + fmt(S.masteryNeedsOf(c.id)[st])}</b>${st < 3 ? `<span>STAR ${st + 1}</span><b>${STAR_GIVES[st]}</b>` : ''}</div>`;
}
const RUI_BADGE = id => { const t = BADGES[id].text; return t + '.'; };
const lootText = e => 'Brings back: ' + [...new Set(e.loot.map(([id]) => id.startsWith('seed:') ? 'rare seeds' : id.startsWith('egg:') ? PETS[id.slice(4)].name.toLowerCase() + ' eggs' : id === 'coins' ? 'coins' : ITEMS[id].name.toLowerCase()))].join(', ') + '.';
// the work-priority list of one pet or the farmer (ON/OFF, drag grips, sub-tasks): in the drawer's detail pane, and in the #tasks popover
function worksHtml(a) {
  const d = PETS[a.kind], away = a.mode === 'away';
  const subHtml = e => e.subs.length < 2 ? '' : `<div class="wsubs">${e.subs.map(x => `<div class="srow${x.on ? '' : ' off'}" data-w="${e.w}" data-j="${x.j}" data-id="${a.id}"><span class="wgrip" ${away ? '' : 'tabindex="0" role="button"'} aria-label="Move ${SUB_LABELS[x.j]}">${ico(UI.grip2, 16, false)}</span>${bbtn(`data-stog="${x.j}" data-w="${e.w}" data-id="${a.id}"`, `<span>${x.on ? 'ON' : 'OFF'}</span>`, x.on, away)}<span class="wn">${SUB_LABELS[x.j].toUpperCase()}</span></div>`).join('')}</div>`;
  return a.works.map((e, i) => `<div class="wrow${e.on ? '' : ' off'}${away ? ' away' : ''}" data-w="${e.w}" data-id="${a.id}"><div class="wtop"><span class="wgrip" ${away ? '' : 'tabindex="0" role="button"'} aria-label="Move ${WORK_LABELS[e.w]}">${ico(UI.grip, 16, false)}</span>${bbtn(`data-tog="${e.w}" data-id="${a.id}"`, `<span>${e.on ? 'ON' : 'OFF'}</span>`, e.on, away)}<span class="wn"><span class="wk">${i + 1}</span>${WORK_LABELS[e.w].toUpperCase()}${d && e.w === d.fav ? ' ' + ico(ICON.heart, 14) : ''}</span></div>${subHtml(e)}</div>`).join('');
}
function infoFor(id, split = false) {
  if (!id) return null;
  if (id.startsWith('tease:')) { const u = id.slice(6), a = unlockInfo(u); return [id, S.farmLevel(s)].join() + `|<div class="itext"><b>${ico(UI.lock, 20, false)}${a.name.toUpperCase()}</b>Opens at Farm level ${S.unlockLevel(u)} (you are ${S.farmLevel(s)}). All skill XP fills the Farm level bar.</div>`; }
  const [kind, v] = id.split(':');
  if (kind === 'tree') {
    if (v === 'sapling') return [id, s.items.sapling | 0, tool === 'sapling'].join() + `|<div class="itext"><b>${itemIco('sapling', 24)}SAPLING</b>Grows into a wild tree on any free grass cell. Workers chop it for wood, and the stump grows back. A stored sapling is used first, else it costs ${SAPLING_COST} coins.</div>`;
    const B = BUSHES[v], own = s.cuts.includes(v);
    return [id, own, tool === 'bush:' + v].join() + `|<div class="itext"><b>${itemIco(B.item, 24)}${B.name.toUpperCase()}</b>${own ? `Plants on any free grass cell for ${BUSH_PLANT} coins. It gives ${ITEMS[B.item].name.toLowerCase()} on a timer, and foragers pick it.` : `Buy a cutting once (${fmt(B.cut)} coins), then plant this bush on grass for ${BUSH_PLANT} coins each.`}</div>`;
  }
  if (kind === 'crop' || ((kind === 'plant' || kind === 'mast') && s.cropsFound[v])) {
    const c = S.cropById[v], have = s.crops.includes(v), lvLock = S.cropLocked(s, c), gl = !have && !lvLock ? S.cropAvailable(s, c) : null;
    if (kind === 'crop' && !have && S.cropAvailable(s, c).reason) return id + '|<div class="isil">' + ico(produceArt(c), 48) + '</div>';   // locked: only the silhouette
    if (c.orchard) {   // an orchard plant: grows, then fruits on a timer, never watered; its honey type is its own
      const bkLock = !!gl && gl.reason === 'skill';
      return [id, have, tool === v, S.canPay(s, {coins: c.unlock}), lvLock, bkLock, lv('beekeeping'), S.canReplant(s), S.masteryStars(s, v), S.pickedOf(s, v)].join() + `|<div class="itext"><b>${ico(produceArt(c), 24)}${c.name.toUpperCase()} · ORCHARD</b>${c.desc} Feeds hives when mature.${have ? '' : lvLock ? ` Opens at Farm level ${c.lvl}.` : bkLock ? ` Needs Beekeeping level ${c.bk} (you are ${lv('beekeeping')}).` : ` Seeds unlock for ${fmt(c.unlock)} coins.`}</div><div class="stl">
        <span>${ico(UI.clock, 18, false)}GROWS IN</span><b>${clock(c.grow)}</b><span>${ico(UI.clock, 18, false)}FRUIT EVERY</span><b>${clock(c.fruitEvery)}</b>
        <span>${ico(ICON.drop, 18)}WATERING</span><b>NONE</b><span>${itemIco(c.honey, 18)}HONEY</span><b>${ITEMS[c.honey].name.toUpperCase()}</b>
        <span>${ico(ICON.seeds, 18)}SEED COST</span><b>${S.seedCost(s, c) || 'FREE'}</b><span>${ico(produceArt(c), 18)}PICK GIVES</span><b>x${PLOT_YIELD}</b>
        ${have && !S.canReplant(s) ? `<span>${ico(ICON.sign, 18)}REPLANTING</span><b>SEED SHED</b>` : ''}<span>${coinI()}SELLS FOR</span><b>${c.sell} each</b><span>${ico(UI.star, 18, false)}FARMING XP</span><b>${c.xp}</b><span>${foodI()}PET FOOD</span><b>${c.food}</b></div>${masteryRow(c, have)}`;
    }
    const gLock = !!gl && gl.reason === 'harvest';
    const n = c.regrow || 1, cyc = c.grow * (1 + (n - 1) * (1 - REGROW_G)), cpm = Math.round((c.sell * PLOT_YIELD * n - (S.seedCost(s, c) || 0)) / cyc * 60);   // a plot's coins a minute: n harvests (a regrower regrows from 60%) minus one seed
    const top = `<div class="itext"><b>${ico(produceArt(c), 24)}${c.name.toUpperCase()} · ${traitWord(c, true)}</b>${c.desc}${c.need ? ` Needs ${NEEDS[c.need].text}.` : ''}${have ? '' : lvLock ? ` Needs Farming level ${c.lvl} (you are ${lv('farming')}).` : gLock ? ' Harvest ' + gl.goal.map(g => `${g.n} ${S.cropById[g.id].name}`).join(' and ') + ' first.' : gl && gl.reason === 'rare' ? ' Found on expeditions.' : ` Seeds unlock for ${fmt(c.unlock)} coins.`}</div>`;
    return [id, have, tool === v, S.canPay(s, {coins: c.unlock}), lvLock, gLock && gl.goal.map(g => g.have).join('/'), S.canReplant(s), S.masteryStars(s, v), S.pickedOf(s, v)].join() + '|' + top + `<div class="stl">
      <span>${ico(UI.clock, 18, false)}GROWS IN</span><b>${clock(c.grow)}</b><span>${ico(ICON.drop, 18)}WATERINGS</span><b>x${Math.ceil(1 / WET_FOR)}</b>
      <span>${ico(ICON.seeds, 18)}SEED COST</span><b>${S.seedCost(s, c) || 'FREE'}</b><span>${ico(produceArt(c), 18)}PICK GIVES</span><b>x${PLOT_YIELD}</b>
      ${have && !S.canReplant(s) ? `<span>${ico(ICON.sign, 18)}REPLANTING</span><b>SEED SHED</b>` : ''}<span>${coinI()}SELLS FOR</span><b>${c.sell} each</b><span>${ico(UI.star, 18, false)}FARMING XP</span><b>${c.xp}</b><span>${foodI()}PET FOOD</span><b>${c.food}</b><span>${coinI()}PLOT EARNS</span><b>${cpm}/MIN</b></div>${masteryRow(c, have)}`;
  }
  if (kind === 'tool' && (v === 'axe' || v === 'pick')) {
    const t = v === 'axe' ? 'axe' : 'pick', f = v === 'axe' ? 'trees' : 'rocks';
    return [id, s.tools[t]].join() + `|<div class="itext"><b>${ico(toolArt(t, s.tools[t]), 24)}${TOOLS[t].name.toUpperCase()} (${TIERS[s.tools[t]].toUpperCase()})</b>Workers ${v === 'axe' ? 'chop the marked trees (Foraging)' : 'break the marked rocks (Mining)'}, and ${f} keep growing back for more. ${TOOLS[t].about}</div>`;
  }
  if (kind === 'use') return [id, s.items[v] || 0].join() + `|<div class="itext"><b>${itemIco(v, 24)}${USES[v].name.toUpperCase()} x${fmt(s.items[v] || 0)}</b>${USES[v].about}</div>`;
  if (kind === 'tool') return id + (v === 'hoe' ? `|<div class="itext"><b>${ico(hoeArt(), 24)}HOE</b>Turns grass on your land into plots: 2×2 cells of soil, one crop each, giving ${PLOT_YIELD} when picked. ${S.hoeCost(s)} coins a plot. Stone land can't be tilled.</div>`
    : v === 'road' ? `|<div class="itext"><b>${ico(PATH_ART, 24)}PATH</b>Packed earth over empty grass or stone, ${ROAD.cost} coins a cell. Everyone walks ${ROAD.speed}x as fast on paths and takes them when that's quicker, so paths between fields, storage and wells pay off. Plots stay clear of them. The Clear tool removes a path.</div>`
    : v === 'flower' ? `|<div class="itext"><b>${ico(FLOWER_ART, 24)}FLOWERS</b>Wild flowers for the grass, ${FLOWER_COST} coins a cell. They are pretty and pets walk over them. They do not grow on stone land or plots, and the hoe tills over them.</div>`
    : v === 'net' ? `|<div class="itext"><b>${ico(NET_ART, 24)}BUG NET</b>Critters flutter around your farm while the game runs. When one is netted, the farmer walks over and swings. Catches pay coins and go in the Log. Catching ${lv('catching')}: some critters need a higher level, and some only come out at night.</div>`
    : v === 'land' ? `|<div class="itext"><b>${ico(LAND_ART, 24)}LAND</b>Your farm grows in ${CHUNK.size}×${CHUNK.size} chunks. The faded land next to yours is for sale, and every new chunk costs more than the last.</div>`
    : `|<div class="itext"><b>${ico(ICON.sign, 24)}CLEAR</b>Takes the crop off a plot; an empty plot goes back to grass. Also clears paths, bushes, flowers, stumps and rubble. Trees and rocks cost ${CLEAR_COST.tree} coins and go for good: no wood or stone, and they do not grow back.</div>`);
  if (kind === 'build') {
    const d = BUILDINGS[v], n = S.buildingsOf(s, v).length;
    return [id, n, S.canPay(s, S.buildCost(s, v))].join() + `|<div class="itext"><b>${ico(d.art, 28)}${d.label.toUpperCase()}</b>${d.blurb}</div>
      <div class="cells"><span class="w">${S.atBuildMax(s, v) ? 'MAX BUILT' : costHtml(S.buildCost(s, v))}</span><span class="w">${ico(UI.clock, 18, false)} BUILDS IN ${secs(S.buildTime(s, v))}</span><span class="w">BUILT: ${d.max ? `${n}/${d.max}` : n}</span>${d.decor ? `<span class="w">CHARM +${d.decor}</span>` : ''}</div>`;
  }
  if (kind === 'bld') { const b = s.buildings.find(b => b.id === +v); return b ? buildingInfo(b) : null; }
  if (kind === 'plot') { const r = plotInfo(v); if (!r) selP = null; return r; }
  if (kind === 'log') {
    const lid = id.slice(4), e = logEntry(lid); if (!e) return null;
    const C = e.kind === 'critter' && CRITTERS[lid.slice(2)], n = s.log[lid] || 0;
    const about = C ? `Seen ${C.when === 'night' ? 'at night' : 'by day'} near ${C.near[0].map(k => NEAR_NAME[k] || k).join(', ')}. Needs Catching ${C.lvl}. Pays ${C.coins} coins.`
      : e.kind === 'pet' ? PETS[lid.slice(2)].blurb : ITEM_DESC[lid] || '';
    return [id, n].join() + `|<div class="itext"><b>${n ? ico(e.art, 24) : ico(UI.lock, 20, false)}${n ? e.name.toUpperCase() : '???'}</b>${n ? `${e.kind === 'critter' ? 'Caught' : e.kind === 'pet' ? 'Hatched' : 'Found'} ${fmt(n)} so far. ${about}` : C ? 'Not caught yet. ' + about : 'Not found yet.'}</div>`;
  }
  if (kind === 'item') {
    const it = ITEMS[v], n = s.items[v] || 0; if (!it) return null;
    const gathered = ['crop', 'fish', 'forage', 'fungus', 'wood', 'ore', 'gem'].includes(it.kind);
    return [id, n, !!s.sell[v]].join() + `|<div class="itext"><b>${itemIco(v, 24)}${it.name.toUpperCase()}</b>${ITEM_DESC[v] || ''} ${gathered ? 'Selling pays half its value: you were paid in full when it came in.' : ''}</div>
      <div class="stl"><span>YOU HAVE</span><b>x${fmt(n)}</b>${it.food ? `<span>${foodI()}PET FOOD EACH</span><b>${it.food}</b>` : ''}</div>
      ${gathered ? bbtn(`data-keep="${v}"`, `<span>KEEP NEW ONES</span><span class="c">${s.sell[v] ? 'NO: SOLD WHEN PICKED' : 'YES'}</span>`, !s.sell[v]) : ''}`;
  }
  if (kind === 'skill' && v === 'farm') {
    const [fl, fxp, fneed] = S.farmLevelInfo(s), all = [...new Set(Object.values(UNLOCKS))].sort((a, b) => a - b);
    const lvls = [...all.filter(l => l <= fl), ...all.filter(l => l > fl).slice(0, 2)];   // what is open, and only the next two levels
    return [id, fl, fneed ? Math.round(fxp / 10) : 0].join() + `|<div class="itext"><b>${ico(['farmprops16', 16, 0, 0], 24)}FARM LEVEL ${fl}</b>All skill XP fills the Farm level bar. Each level opens new things${fneed ? ` (${fmt(fneed - fxp)} XP to level ${fl + 1})` : ''}.</div>${bar(fneed ? fxp / fneed : 1)}` +
      lvls.map(l => `<div class="unl${l <= fl ? ' got' : ''}"><b>LV ${l}</b>${S.unlocksAt(l).map(id => unlockInfo(id).name).join(', ')}</div>`).join('') +
      farmUnlocks().filter(u => u[0] <= fl).map(([ul, , text]) => `<div class="unl got"><b>LV ${ul}</b>${text}</div>`).join('');
  }
  if (kind === 'skill' && v === 'tools') return [id, JSON.stringify(s.tools)].join() + `|<div class="itext"><b>${ico(toolArt('axe', s.tools.axe), 24)}TOOLS</b>Everyone shares your tools, so a better tier helps the farmer and every pet. Workbenches make the next tier.</div>` +
    TOOL_ORDER.map(t => `<div class="unl got"><b>${ico(toolArt(t, s.tools[t]), 18)}</b>${TOOLS[t].name}: ${TIERS[s.tools[t]]}. ${TOOLS[t].about}</div>`).join('');
  if (kind === 'skill') {
    const L = lv(v);
    return [id, L].join() + `|<div class="itext"><b>${ico(SKILLS[v].icon, 24)}${SKILLS[v].name.toUpperCase()} ${L}</b>${SKILLS[v].about} Pets earn half XP.</div>` +
      unlocksOf(v).map(([ul, , , text]) => `<div class="unl${ul <= L ? ' got' : ''}"><b>LV ${ul}</b>${text}</div>`).join('');
  }
  if (kind === 'up') { const u = UPGRADES[v]; return [id, s.upgrades[v], S.canPay(s, u.cost)].join() + `|<div class="itext"><b>${ico(u.art, 24)}${u.label.toUpperCase()}</b>${u.blurb}</div>
      <div class="cells"><span class="w">${s.upgrades[v] ? 'OWNED' : costHtml(u.cost)}</span></div>`; }
  if (kind === 'egg' && S.eggLocked(s, v)) {
    const d = PETS[v];
    if (d.badge) return [id, s.battle.badges.join()].join() + `|<div class="itext"><b>${ico(UI.lock, 20, false)}${d.name.toUpperCase()}</b>${d.blurb}</div>
      <div class="itext">Needs the ${BADGES[d.badge].name}, won from the Keeper of a Sky Route.</div>`;
    const [sk, L] = d.found;
    return [id, lv(sk)].join() + `|<div class="itext"><b>${ico(UI.lock, 20, false)}${d.name.toUpperCase()}</b>${d.blurb}</div>
      <div class="itext">Not found yet. Its egg turns up on expeditions, or reach ${SKILLS[sk].name} ${L} (you are ${lv(sk)}).</div>`;
  }
  if (kind === 'egg') {
    const d = PETS[v], c = S.eggCost(s, v), n = s.agents.filter(a => a.kind === v).length;
    return [id, n, s.eggs.length, S.canPay(s, c), c.coins, S.homesTotal(s)].join() + `|<div class="itext"><b>${ico(d.art, 24)}${d.name.toUpperCase()}</b>${d.blurb}</div>
      ${S.builtOf(s, 'nest').length ? (S.homesFree(s) > 0 ? '' : '<div class="itext">Every pet needs a home, and every Nest is taken.</div>') : '<div class="itext">Eggs hatch in a Nest, and the farm has none yet.</div>'}
      <div class="cells"><span class="w">LOVES: ${WORKS[d.fav].toUpperCase()}</span><span class="w">${costHtml(c)}</span><span class="w">OWNED: ${n}${s.eggs.length ? ` · NEST: ${s.eggs.length}` : ''}</span><span class="w">HOMES ${S.homesUsed(s)}/${S.homesTotal(s)}</span></div>`;
  }
  if (kind === 'pet' || kind === 'farmer') {
    const a = s.agents.find(a => a.id === +v); if (!a) return null;
    const d = PETS[a.kind], sc = d && S.trainCost(a.speedLv), cc = d && S.trainCost(a.carryLv);
    const tb = (stat, lvl, c, label) => bbtn(`data-train="${stat}" data-id="${a.id}"`, `<span>${label} ${lvl}/${TRAIN.max}</span><span class="c">${lvl < TRAIN.max ? costHtml(c) : 'MAX'}</span>`, false, lvl >= TRAIN.max || !S.canPay(s, c));
    const away = a.mode === 'away';
    // the world panel (split) keeps the pet's own info and a TASKS button; the work list lives in the #tasks popover (patchTasks)
    const jobs = split ? `<div class="tsrow"><button class="tbtn tsk${tasksPop ? ' on' : ''}" data-tasks="tog" aria-pressed="${tasksPop}">${ico(UI.page, 16, false)}<span>TASKS</span></button></div>` : `<div class="works">${worksHtml(a)}</div>`;
    if (!d) return [id, statusOf(a), worksKey(a), split && tasksPop].join() + `|<div class="itext"><b>${ico(petArt(a), 24)}YOU</b>The farmer · ${statusOf(a)}</div>
      ${jobs}`;
    const [pl, pxp, pneed] = S.petLevelInfo(a);
    const moodOn = S.isUnlocked(s, 'sys:mood'), funOn = S.isUnlocked(s, 'sys:fun'), trOn = S.isUnlocked(s, 'sys:traits');
    const mv = moodOn ? (a._mv ?? S.moodValue(s, a)) : null, tier = mv == null ? '' : S.moodTier(mv), shown = (a.traits || []).filter(t => TRAITS[t] && !TRAITS[t].later);
    const bonus = moodOn ? S.petBonuses(s, a) : [];
    const pk = RUI.pet(s, a);
    return [pk.key, id, relAsk === a.id, away, statusOf(a), moodOn ? 'm' : a.energy, a.speedLv, a.carryLv, a.baby, worksKey(a), S.canPay(s, sc), S.canPay(s, cc), pl, Math.floor(pxp), tier, funOn, trOn, shown.join('+'), S.arcadeXpBonus(s), split && tasksPop].join() + `|<div class="itext"><b>${ico(petArt(a), 24)}${a.name.toUpperCase()}</b>
      <div class="psub"><span>${d.name.toUpperCase()}${a.baby ? ' BABY' : ''}</span><span>${statusOf(a).toUpperCase()}</span></div></div>
      ${jobs}
      ${moodOn ? petStatsHtml(a, funOn) : `<div class="irow"><span>${ico(ICON.heart, 18)}</span>${bar(Math.max(0, a.energy) / S.cyclesOf(a, s))}</div>`}
      ${bonus.map(b => `<div class="pb"><span>${b.text}</span><i>${b.src}</i></div>`).join('')}
      ${trOn ? shown.map(t => `<div class="pb tr"><b>${TRAITS[t].label.toUpperCase()}</b><span>${TRAITS[t].text}</span></div>`).join('') : ''}
      ${moodOn && !funOn ? '<div class="pb dim">Fun and Social open at Farm level ' + S.unlockLevel('sys:fun') + '.</div>' : ''}
      ${moodOn && !trOn ? '<div class="pb dim">Traits open at Farm level ' + S.unlockLevel('sys:traits') + '.</div>' : ''}
      <div class="hd"><span>FARM LV ${pl}</span><i class="hn">${pneed ? `${fmt(Math.floor(pxp))}/${fmt(pneed)} XP` : 'MAX'}</i></div>
      <div class="irow"><span>${ico(UI.star, 18, false)}</span>${bar(pneed ? pxp / pneed : 1)}</div>
      <div class="cells"><span class="w">${ico(ICON.heart, 16)}${d.fav && WORKS[d.fav] ? `LOVES ${WORKS[d.fav].toUpperCase()}: +30% SPEED` : 'FAVOURITE WORK +30% SPEED'}</span><span class="w">${foodI()}EATS ${S.upkeepOf(a)} PER REST</span></div>
      ${pk.html}
      ${away ? '' : tb('speed', a.speedLv, sc, 'SPEED') + tb('carry', a.carryLv, cc, 'CARRY ' + S.capOf(a))}
      ${PET_LV.perks.map(([L, text]) => `<div class="unl${pl >= L ? ' got' : ''}"><b>LV ${L}</b>${text}</div>`).join('')}`;
  }
  return null;
}
// ---------- plant panel (a planted plot clicked in the world) ----------
function plotInfo(key) {
  const [x, z] = key.split(',').map(Number), t = S.tileAt(s, x, z);
  if (!t || !t.crop) return null;
  if (S.cropById[t.crop.id].orchard) return orchardInfo(key, t);
  const c = t.crop, C = S.cropById[c.id], q = c.q | 0, G = GRADES[q], m = c.m || [], v = S.harvestValue(s, t), L = S.luckOf(s, t), ripe = c.g >= 1, pct = Math.floor(c.g * 100);
  const sl = S.soilOf(t), soilRow = S.isUnlocked(s, 'sys:soil') ? (sl >= SOIL.max ? `<div class="itext small">SOIL Lv ${sl} (best)</div>` : `<button class="sb soilb${s.coins >= S.soilCost(sl) ? '' : ' dim'}" data-soil="${key}"><span>SOIL LV ${sl} -> ${Math.min(SOIL.max, sl + Math.floor(V.mods(s).soilMul))}</span><span>${coinI()}${fmt(S.soilCost(sl))}</span></button>`) : '';
  const left = S.timeLeft(s, t), lg = S.canReplant(s) ? t.lg | 0 : 0;
  const slots = Array.from({length: q}, (_, i) => m[i] ? `<div class="unl got"><b>${ico(MUTATIONS[m[i]].art, 18)}</b>${MUTATIONS[m[i]].name}: ${MUTATIONS[m[i]].text}</div>` : '<div class="unl"><b>-</b>Empty mutation slot</div>').join('');
  const k = [key, c.id, q, m.join('.'), pct, Math.ceil(c.wet), t.fert, t.lg, S.canReplant(s), Math.round(L.total * 100), S.arcadeCoinMul(s), Math.ceil(left / 5), S.soilOf(t), s.coins >= S.soilCost(S.soilOf(t))].join();
  return k + `|<div class="itext"><b>${ico(produceArt(C), 28)}${C.name.toUpperCase()}</b><span style="color:${q ? G.col : 'inherit'}">${G.name.toUpperCase()}</span> · ${ripe ? 'ripe, ready to pick' : 'growing'}</div>
    <div class="irow"><span>${ico(UI.clock, 18, false)}</span>${bar(c.g)}</div>
    <div class="cells"><span class="w">${pct}%${ripe ? '' : ' · ' + secs(left) + ' LEFT'}</span><span class="w">${ico(ICON.drop, 18)} ${ripe ? 'GROWN' : c.wet > 0 ? 'WET ' + secs(c.wet) : 'DRY'}</span></div>
    ${slots}
    <div class="itext small"><b>LUCK x${L.total.toFixed(2)}</b>${L.parts.map(p => `${p[0]} +${p[1].toFixed(2)}`).join(', ')}. A Joyful pet adds +${MOOD.joyfulLuck} and a Green paw +${TRAITS.greenpaw.luck} when it plants. LINEAGE: ${lg ? GRADES[lg].name : 'none'}${S.canReplant(s) ? '' : ' (a Seed Shed keeps it)'}.</div>
    <div class="itext"><b>IF PICKED NOW</b></div><div class="stl"><span>${ico(produceArt(C), 18)}CROPS</span><b>x${v.items}</b><span>${coinI()}COINS</span><b>${fmt(v.coins)}</b><span>${ico(UI.star, 18, false)}FARMING XP</span><b>${v.xp}</b>${v.food ? `<span>${foodI()}PET FOOD</span><b>+${v.food}</b>` : ''}${v.treats ? `<span>${itemIco('treat', 18)}TREATS</span><b>+${v.treats}</b>` : ''}</div>
    ${soilRow}
    <div class="itext small">Picking pays crop price x${+v.coinMul.toFixed(2)} (grade${v.soilMul > 1 ? ', Soil +' + Math.round((v.soilMul - 1) * 100) + '%' : ''}${m.includes('golden') ? ', Golden' : ''}${S.arcadeCoinMul(s) > 1 ? ', ' + ARCADE_BONUS.cab_reels.part + ' +' + Math.round((S.arcadeCoinMul(s) - 1) * 100) + '%' : ''}${v.almanacMul > 1 ? ', Almanac complete +' + Math.round((v.almanacMul - 1) * 100) + '%' : ''}) and Farming XP x${+v.xpMul.toFixed(2)}.</div>`;
}
// an orchard plant's panel: growing to mature, then the fruit timer; no water, no grade
function orchardInfo(key, t) {
  const c = t.crop, C = S.cropById[c.id], mature = c.g >= 1, ripe = S.cropRipe(c), prog = mature ? c.f : c.g, left = S.timeLeft(s, t);
  return [key, c.id, Math.floor(prog * 100), mature, ripe, Math.ceil(left / 5)].join() + `|<div class="itext"><b>${ico(produceArt(C), 28)}${C.name.toUpperCase()}</b>${!mature ? 'growing' : ripe ? 'fruit ripe, ready to pick' : 'mature: it feeds hives. The next fruit is growing'}</div>
    <div class="irow"><span>${ico(UI.clock, 18, false)}</span>${bar(prog)}</div>
    <div class="cells"><span class="w">${Math.floor(prog * 100)}%${ripe ? '' : ' · ' + secs(left) + ' LEFT'}</span><span class="w">${ico(ICON.drop, 18)} NO WATER NEEDED</span></div>
    <div class="stl"><span>${itemIco(C.honey, 18)}HONEY</span><b>${ITEMS[C.honey].name.toUpperCase()}</b><span>${ico(produceArt(C), 18)}PICK GIVES</span><b>x${PLOT_YIELD}</b><span>${coinI()}FRUIT SELLS</span><b>${C.sell} each</b></div>
    <div class="itext small">It stays after every pick and ripens its next fruit. Hives within ${HIVE.reach} cells make honey from it once it is mature.</div>`;
}
// a tap on a planted plot (no tool in hand) opens its plant panel
function plotTap(e) {
  const {tile} = view.pick(e.clientX, e.clientY), p = tile && S.plotAt(s, tile.x, tile.z);
  if (!p || !p.crop) return false;
  if (menuOpen) openMenu(false);
  selP = p.x + ',' + p.z; selB = null; selected = null; A.ui('select'); infoKey = ''; renderInfo(); return true;
}
// ---------- Ledger tab: Fields (every planted plot) and Almanac (every crop), one pixel table each ----------
// The table is built once per page; every refresh only patches the cells that changed and moves rows, so a click is never lost.
let lgPage = 'fields';
const lgSort = {fields: ['value', -1], almanac: ['crop', 1], arcade: ['cab', 1]};
const LG_COLS = {
  fields: [['crop', 'CROP'], ['grade', 'GRADE', 'GR'], ['mut', 'MUT'], ['grow', 'GROWN', 'GRO'], ['water', 'WATER'], ['time', 'LEFT'], ['value', 'VALUE', 'COIN'], ['soil', 'SOIL', 'SL']],
  almanac: [['crop', 'CROP'], ['n', 'PICKED', 'PICK'], ['grade', 'BEST'], ['mut', 'MUT'], ['vpm', 'COINS/MIN', 'C/MIN']],
  arcade: [['cab', 'CABINET', 'CAB'], ['plays', 'RUNS', 'RUN'], ['best', 'BEST'], ['beat', 'CLEARED', 'WON'], ['bonus', 'BONUS']],
};
const gemI = q => `<i class="gem" style="--gc:${GRADES[q].col}"></i>`;
const cropCell = C => `${ico(produceArt(C), 24, false)}<b>${C.name.toUpperCase()}</b>`;
const lgCols = () => LG_COLS[lgPage].filter(c => c[0] !== 'soil' || S.isUnlocked(s, 'sys:soil'));
function lgRows() {
  const out = [];
  if (lgPage === 'fields') {
    for (const t of S.plots(s)) {
      if (!t.crop) continue;
      const c = t.crop, C = S.cropById[c.id], q = c.q | 0, m = c.m || [], v = S.harvestValue(s, t), ripe = S.cropRipe(c), left = ripe ? 0 : S.timeLeft(s, t), gp = C.orchard && c.g >= 1 ? c.f : c.g;   // an orchard plant: its fruit timer once mature
      out.push({key: t.x + ',' + t.z, cells: {
        crop: cropCell(C), grade: q ? `${gemI(q)}<b class="gn">${GRADES[q].name.toUpperCase()}</b>` : '<b class="dim">-</b>',
        mut: q ? Array.from({length: q}, (_, i) => m[i] ? ico(MUTATIONS[m[i]].art, 18, false) : '<i class="slot"></i>').join('') : '<b class="dim">-</b>',
        grow: ripe ? 'RIPE' : Math.floor(gp * 100) + '%', water: ripe || C.orchard ? '-' : c.wet > 0 ? secs(c.wet) : 'DRY', time: ripe ? '-' : secs(left), value: `${coinI()}${fmt(v.coins)}`, soil: S.soilOf(t) ? '<i class="sl-l">SOIL </i>' + S.soilOf(t) : '<b class="dim">-</b>'},
        sort: {crop: C.name, grade: q, mut: m.length, grow: gp, water: ripe ? -1 : c.wet, time: left, value: v.coins, soil: S.soilOf(t)}});
    }
  } else if (lgPage === 'arcade') {
    CABS.forEach((c, i) => {
      const d = BUILDINGS[c], ar = s.arcade, got = ar.beat[c], built = S.readyOf(s, c).length > 0;
      out.push({key: c, cells: {cab: `${ico(d.art, 24, false)}<b${built ? '' : ' class="dim"'}>${d.label.toUpperCase()}</b>`, plays: fmt(ar.plays[c]), best: ar.best[c] + '/' + ARCADE.floors, beat: got ? '<b class="yes">YES</b>' : '<b class="dim">NO</b>',
        bonus: got ? `<b>${ARCADE_BONUS[c].text.toUpperCase()}</b>` : `<b class="dim">${ARCADE_BONUS[c].text.toUpperCase()}</b>`}, sort: {cab: i, plays: ar.plays[c], best: ar.best[c], beat: +got, bonus: +got}});
    });
  } else {
    for (const C of CROPS) {
      const al = s.almanac[C.id]; if (!al && !s.crops.includes(C.id)) continue;
      const q = al ? al.q : 0, n = al ? al.n : 0, f = al ? al.m.length : 0, vpm = Math.round(C.sell * PLOT_YIELD * GRADES[q].coin / (C.grow / 60));
      out.push({key: C.id, cells: {crop: cropCell(C), n: fmt(n), grade: n ? `${gemI(q)}<b class="gn">${GRADES[q].name.toUpperCase()}</b>` : '<b class="dim">-</b>', mut: `${f}/${MUTATION_ORDER.length}`, vpm: `${coinI()}${fmt(vpm)}`},
        sort: {crop: C.name, n, grade: q, mut: f, vpm}});
    }
  }
  const [sc, sd] = lgSort[lgPage];
  return out.sort((a, b) => { const x = a.sort[sc], y = b.sort[sc]; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sd || a.key.localeCompare(b.key) * sd; });
}
function renderLedger() {
  const g = $('grid'), cols = lgCols(), soilOn = lgPage === 'fields' && S.isUnlocked(s, 'sys:soil');
  let root = g.firstElementChild && g.firstElementChild.id === 'ledger' && g.firstElementChild.dataset.page === lgPage && !!g.firstElementChild.dataset.soil === soilOn ? g.firstElementChild : null;
  if (!root) {
    g.innerHTML = `<div class="lg lg-${lgPage}${soilOn ? ' lg-soil' : ''}" id="ledger" data-page="${lgPage}"${soilOn ? ' data-soil="1"' : ''}><div class="lg-pages">${['fields', 'almanac', 'arcade'].map(p => `<button class="sb${lgPage === p ? ' on' : ''}" data-lpage="${p}">${p.toUpperCase()}</button>`).join('')}${soilOn ? '<button class="sb" data-lsoil="1">ALL PLOTS +1 SOIL</button>' : ''}</div>
      <div class="lg-row lg-head">${cols.map(([id, label, short]) => `<span class="c-${id}"><button data-lsort="${id}"><span class="l-long">${label}</span><span class="l-short">${short || label}</span><i class="ar"></i></button></span>`).join("")}</div><div class="lg-body"></div><div class="lg-empty"></div></div>`;
    root = g.firstElementChild; root._rows = new Map(); g.scrollTop = 0;
  }
  const [sc, sd] = lgSort[lgPage];
  for (const b of root.querySelectorAll('[data-lsort]')) { const on = b.dataset.lsort === sc, cls = 'ar' + (on ? (sd > 0 ? ' up' : ' dn') : ''), ar = b.lastElementChild; b.classList.toggle('on', on); if (ar.className !== cls) ar.className = cls; }
  const rows = lgRows(), body = root.querySelector('.lg-body'), seen = new Set();
  rows.forEach((r, i) => {
    seen.add(r.key); let el = root._rows.get(r.key);
    if (!el) {
      el = document.createElement(lgPage === 'fields' ? 'button' : 'div'); el.className = 'lg-row';
      if (lgPage === 'fields') el.dataset.lfocus = r.key;
      el.innerHTML = cols.map(([id]) => `<span class="c-${id}"></span>`).join(''); el._c = [...el.children]; el._h = []; root._rows.set(r.key, el);
    }
    cols.forEach(([id], j) => { if (el._h[j] !== r.cells[id]) { el._h[j] = r.cells[id]; el._c[j].innerHTML = r.cells[id]; } });
    if (body.children[i] !== el) body.insertBefore(el, body.children[i] || null);
  });
  for (const [k, el] of root._rows) if (!seen.has(k)) { el.remove(); root._rows.delete(k); }
  const em = root.querySelector('.lg-empty'), msg = rows.length ? '' : lgPage === 'fields' ? 'Nothing planted. Plant a seed and it shows here.' : 'No crops yet.';
  if (em.textContent !== msg) em.textContent = msg;
}
$('grid').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !s) return;
  if (b.dataset.lpage) { lgPage = b.dataset.lpage; A.ui('click'); renderLedger(); }
  else if (b.dataset.lsoil) { const n = S.buySoilAll(s); if (n) { toast(`Soil +1 on ${n} plot${n > 1 ? 's' : ''}.`); A.ui('buy'); renderLedger(); } else { toast('No plot you can upgrade now.'); A.ui('deny'); } }
  else if (b.dataset.lsort) { const k = b.dataset.lsort, cur = lgSort[lgPage]; lgSort[lgPage] = cur[0] === k ? [k, -cur[1]] : [k, k === 'crop' || k === 'cab' ? 1 : -1]; A.ui('click'); renderLedger(); }
  else if (b.dataset.lfocus) { const [x, z] = b.dataset.lfocus.split(',').map(Number); selP = b.dataset.lfocus; selB = null; selected = null; view.focus(x + 1, z + 1); A.ui('select'); openMenu(false); }
});
// the reach of a Greenhouse: while you place or move one, and while it is selected
let hoverRange = null;
const rangeFor = (kind, x, z, r = 0) => { const [w, d] = S.footprint(kind, r); return BUILDINGS[kind].range ? {x, z, w, d, range: BUILDINGS[kind].range} : null; };
function syncRange() {
  if (!view || !s) return;
  if (!ghostKind(tool)) hoverRange = null;
  const b = selB && s.buildings.find(b => b.id === selB);
  view.setRange(hoverRange || (b && rangeFor(b.kind, b.x, b.z, b.r)) || null);
}
// with nothing hovered on the seeds tab: a field summary like Rusty's INFO (ripe / planted per crop, average growth)
function fieldSummary() {
  const rows = {};
  for (const t of S.plots(s)) if (t.crop) { const r = rows[t.crop.id] ||= {n: 0, ripe: 0, g: 0}; r.n++; r.g += Math.min(1, t.crop.g); if (t.crop.g >= 1) r.ripe++; }
  const ids = CROPS.filter(c => rows[c.id]).map(c => c.id);
  const k = ids.map(id => [id, rows[id].ripe, rows[id].n, Math.round(rows[id].g / rows[id].n * 20)].join()).join(';') + s.stats.harvested + s.agents.length + fmt(s.stats.earned) + fmt(s.stats.cooked);
  return k + '|' + (ids.length ? ids.map(id => { const r = rows[id];
    return `<div class="irow">${ico(produceArt(S.cropById[id]), 30)}<div><div class="n">${r.ripe}/${r.n} RIPE</div>${bar(r.g / r.n)}</div></div>`; }).join('')
    : '<div class="itext">Nothing is growing yet. Planted crops show here.</div>') +
    (s.stats.harvested || s.stats.earned > 50 ? `<div class="sumb"><div class="stl"><span>${ico(ICON.star, 18)}CROPS PICKED</span><b>${fmt(s.stats.harvested)}</b><span>${ico(ICON.heart, 18)}PETS</span><b>${s.agents.length - 1}</b>
      <span>${coinI()}COINS EARNED</span><b>${fmt(s.stats.earned)}</b><span>${foodI()}FOOD COOKED</span><b>${fmt(s.stats.cooked)}</b></div></div>` : '');
}
// fill a panel only when its key changes (a button is never rebuilt while nothing changed)
function patchPanel(el, r, pre = '', post = '') {
  if (!r) { if (el._k !== '') { el._k = ''; if (el.id === 'info') showUI(el, false); else el.innerHTML = ''; } return; }
  const i = r.indexOf('|'), key = r.slice(0, i) + post.length + pre;
  if (key === el._k) return; el._k = key;
  el.innerHTML = pre + say(r.slice(i + 1)) + post; if (el.id === 'info') showUI(el, true);
}
// the TASKS popover: the work list of the selected pet or farmer, beside the world panel (top aligned, to its right). Where there is no room to the
// right (phones, narrow windows) it covers the panel's area instead; its own X and the TASKS button close it. Rebuilt only when its key changes.
function patchTasks(a) {
  const el = $('tasks'), inf = $('info');
  if (!a || !tasksPop) { if (shownUI(el)) showUI(el, false); el._k = null; return; }
  const key = [a.id, a.name, a.mode === 'away', worksKey(a)].join();
  if (key !== el._k) {
    el._k = key; const st = el.scrollTop;
    el.innerHTML = say(`<div class="thead"><span>TASKS</span><button class="xbtn" data-tasks="x" aria-label="Close tasks">X</button></div><div class="works">${worksHtml(a)}</div>`);
    el.scrollTop = st;
  }
  showUI(el, true);
  const rc = document.documentElement.classList, cover = rc.contains('mq-narrow') || rc.contains('mq-land') || (inf.offsetParent ? inf.offsetParent.clientWidth : 9999) < inf.offsetLeft + 2 * inf.offsetWidth + 40;
  el.classList.toggle('cover', cover);
  if (cover) { el.style.top = ''; el.style.minHeight = inf.offsetHeight + 'px'; }
  else { el.style.minHeight = ''; el.style.top = g2(Math.max(0, Math.min(inf.offsetTop, inf.offsetTop + inf.offsetHeight - el.offsetHeight))) + 'px'; }
}
// the action button under a selected card (the card click does the same; this one also works on a touch screen)
function actionFor(id) {
  const [kind, ...rest] = id.split(':'), v = rest.join(':'), go = (label, cost, can = true, dis = false) => `<button class="tbtn go${can ? '' : ' no'}" data-do="${id}" ${dis ? 'disabled' : ''}><span>${label}</span><span class="c">${cost || ''}</span></button>`;
  if (kind === 'tree') { if (v === 'sapling') return go(tool === 'sapling' ? 'PUT AWAY' : 'PLANT TREES'); return s.cuts.includes(v) ? go(tool === 'bush:' + v ? 'PUT AWAY' : 'PLANT BUSHES') : go('BUY CUTTING', costHtml({coins: BUSHES[v].cut}), S.canPay(s, {coins: BUSHES[v].cut})); }
  if (kind === 'crop') { const c = S.cropById[v]; if (s.crops.includes(v)) return go(tool === v ? 'PUT AWAY' : 'USE THIS SEED'); if (S.cropAvailable(s, c).reason) return ''; return go('UNLOCK SEEDS', costHtml({coins: c.unlock}), S.canPay(s, {coins: c.unlock})); }
  if (kind === 'item') { const n = s.items[v] || 0; return ITEMS[v] ? `<div class="jobs">${bbtn(`data-sell="${v}" data-n="1"`, `<span>SELL 1</span><span class="c">${coinI()}${S.sellPrice(v)}</span>`, false, !n)}${bbtn(`data-sell="${v}" data-n="all"`, `<span>SELL ALL</span><span class="c">${coinI()}${fmt(S.sellPrice(v) * n)}</span>`, false, !n)}</div>` : ''; }
  if (kind === 'tool' || kind === 'use') return go((kind === 'tool' ? tool === v : tool === 'use:' + v) ? 'PUT AWAY' : 'USE');
  if (kind === 'build') { const d = BUILDINGS[v], max = S.atBuildMax(s, v), c = S.buildCost(s, v); return go(tool === 'build:' + v ? 'PUT AWAY' : 'PLACE IT', max ? 'MAX' : costHtml(c), S.canPay(s, c), max); }
  if (kind === 'egg') { if (S.eggLocked(s, v)) return ''; const c = S.eggCost(s, v); return go('HATCH AN EGG', costHtml(c), S.canPay(s, c) && !S.eggProblem(s, v)); }
  if (kind === 'pet') {   // letting a pet go is for good: RELEASE turns into a small question (YES / NO)
    const a = s.agents.find(a => a.id === +v); if (!a) return '';
    if (relAsk === a.id && a.mode !== 'away') return `<div class="relq"><div class="itext"><b>RELEASE ${a.name.toUpperCase()}?</b></div><div class="rel2"><button class="tbtn sl" data-rel="yes" data-id="${a.id}"><span>YES</span></button><button class="tbtn" data-rel="no" data-id="${a.id}"><span>NO</span></button></div></div>`;
    return `<button class="tbtn sl" data-rel="ask" data-id="${a.id}" ${a.mode === 'away' ? 'disabled' : ''}><span>RELEASE</span></button>`;
  }
  if (kind === 'up') return s.upgrades[v] ? '' : go('BUY', costHtml(UPGRADES[v].cost), S.canPay(s, UPGRADES[v].cost));
  return '';
}
function renderInfo() {
  if (infoKey === '') { $('info')._k = $('detail')._k = null; infoKey = 'x'; }
  if (!s) return;
  // a building or pet clicked in the world: its panel sits above the hotbar, at the left
  if (selB) selP = null;
  const w = selB ? infoFor('bld:' + selB) : selP ? infoFor('plot:' + selP) : (selected && !(menuOpen && tab === 'pets') ? infoFor('pet:' + selected, true) : null);
  const wLive = !!(wDrag && wDrag.live);
  if (!wLive) patchPanel($('info'), w, '<button class="xbtn ix" data-closeinfo="1" aria-label="Close">X</button>' + guideBtn(selB ? 'bld:' + selB : selP ? 'plot:' + selP : selected ? 'pet:' + selected : ''));   // never rebuilt under a dragged work card
  if (!wLive) patchTasks(w && !selB && !selP && selected ? s.agents.find(a => a.id === selected) : null);
  syncRange();
  if (!menuOpen || wLive) return;
  // the drawer's detail pane: the hovered card, else the picked one, else the tool in hand
  if (relAsk !== null && selCard !== 'pet:' + relAsk) relAsk = null;   // picking another card puts the RELEASE button back
  const id = hover || selCard, shown = infoFor(id);
  let r = shown, act = '';
  if (shown && id === selCard) act = actionFor(id);   // the action sits in a bar that stays at the foot of the pane
  if (act) act = `<div class="dact">${act}</div>`;
  if (!r) {
    r = tool && moveId(tool) == null ? infoFor(S.cropById[tool] ? 'crop:' + tool : buildKind(tool) ? 'build:' + buildKind(tool) : useKind(tool) ? 'use:' + useKind(tool) : 'tool:' + tool) : null;
  }
  if (!r && tab === 'crops') r = fieldSummary();
  if (!r && tab === 'skills' && scrW() >= 700) r = infoFor('skill:farm');
  if (!r) r = tabSummary();
  const shownId = shown ? id : !shown && tool && moveId(tool) == null ? (S.cropById[tool] ? 'crop:' + tool : buildKind(tool) ? 'build:' + buildKind(tool) : useKind(tool) ? 'use:' + useKind(tool) : 'tool:' + tool) : null;
  patchPanel($('detail'), r, guideBtn(shownId), act);
  $('menu').classList.toggle('picked', !!(shown && id === selCard));   // phones: a picked card gets a taller detail pane
}
// the detail pane with nothing picked: a short summary of the tab and what a pick does (so the pane is never a blank)
const stRow = (label, v) => `<span>${label}</span><b>${v}</b>`;
function tabSummary() {
  const hint = t => `<div class="itext small">${t}</div>`, box = (title, rows) => `<div class="sumb"><div class="itext"><b>${title}</b></div><div class="stl">${rows.join('')}</div></div>`;
  if (tab === 'storage') {
    const ids = Object.keys(ITEMS).filter(id => s.items[id]), worth = ids.reduce((a, id) => a + s.items[id] * S.sellPrice(id), 0);
    return [tab, ids.length, S.storedCount(s), worth].join() + '|' + box(`${ico(UI.box, 20, false)}STORAGE`, [stRow('KINDS', ids.length), stRow('STORED', fmt(S.storedCount(s))), stRow(coinI() + 'ALL WORTH', fmt(worth))]) +
      hint('Everything the workers bring home waits here until it is sold or used.');
  }
  if (tab === 'pets') {
    const pets = s.agents.filter(a => a.kind !== 'farmer'), nests = S.readyOf(s, 'nest').length;
    return [tab, pets.length, s.eggs.length, S.homesUsed(s), nests, Math.floor(s.food)].join() + '|' + box(`${ico(ICON.heart, 20)}YOUR PETS`, [stRow('PETS', pets.length), stRow('HOMES', nests ? `${S.homesUsed(s)}/${S.homesTotal(s)}` : '-'), stRow('EGGS IN NEST', s.eggs.length), stRow(foodI() + 'PET FOOD', fmt(s.food))]) +
      hint(nests ? 'Eggs hatch into pets, and each pet works the jobs it likes best.' : 'Eggs hatch in a Nest, and the farm has none yet.');
  }
  if (tab === 'farm') {
    const built = s.buildings.filter(b => !b.build).length, sites = s.buildings.length - built;
    return [tab, built, sites, s.chunks.length, S.charmOf(s)].join() + '|' + box(`${ico(['farmprops16', 16, 0, 0], 20)}YOUR FARM`, [stRow('BUILDINGS', built), sites ? stRow('BEING BUILT', sites) : '', stRow('LAND CHUNKS', s.chunks.length), S.isUnlocked(s, 'build:seat') ? stRow('CHARM', S.charmOf(s)) : ''].filter(Boolean)) +
      hint('Buildings go up on empty grass and build themselves.');
  }
  if (tab === 'log') {
    const done = GOALS.filter(g => goalDone(s, g)).length, pages = LOG_PAGES.filter(p => s.claimed['log:' + p.id] || pageDone(s, p)).length, found = LOG_PAGES.reduce((a, p) => a + p.ids.filter(id => s.log[id]).length, 0), all = LOG_PAGES.reduce((a, p) => a + p.ids.length, 0);
    return [tab, done, pages, found].join() + '|' + box(`${ico(UI.page, 20, false)}PROGRESS`, [stRow('MILESTONES', `${done}/${GOALS.length}`), stRow('PAGES FULL', `${pages}/${LOG_PAGES.length}`), stRow('FOUND', `${found}/${all}`)]) +
      hint('Each goal pays once, in coins or items. A full collection page pays too.');
  }
  return tab + '|' + hint({skills: 'Every skill levels up with work and opens new crops, tools and recipes.'}[tab] || '');
}
// ---------- pet stats: the pet sheet panel and the Pets tab SHEET view ----------
// The numbers are not in any panel key: render once, then syncPetStats / syncPetTable patch widths, numbers and colours in
// place every refresh, so a button is never rebuilt while a stat ticks.
const moodCol = v => MOOD.tiers[S.moodTier(v)].col;
function petStatsHtml(a, funOn) {
  const mv = a._mv ?? S.moodValue(s, a), t = MOOD.tiers[S.moodTier(mv)];
  const row = id => { const v = Math.round(S.statValue(s, a, id)); return `<div class="ps" data-st="${id}"><span>${STATS[id].label.toUpperCase()}</span><div class="gbar${v < MOOD.glum ? ' red' : ''}"><i style="width:${v}%"></i></div><b>${v}</b></div>`; };
  return `<div class="pst" data-pid="${a.id}"><div class="pm"><span>MOOD</span><span data-mw style="color:${t.col}">${t.label.toUpperCase()}</span><b data-mv>${Math.round(mv)}</b></div>
    ${STAT_ORDER.filter(id => S.isUnlocked(s, STATS[id].unlock)).map(row).join('')}</div>`;
}
function syncPetStats() {
  if (!s) return;
  for (const el of document.querySelectorAll('.pst[data-pid]')) {
    const a = s.agents.find(x => x.id === +el.dataset.pid); if (!a) continue;
    for (const r of el.querySelectorAll('[data-st]')) {
      const v = Math.round(S.statValue(s, a, r.dataset.st)); if (r._v === v) continue; r._v = v;
      const g = r.querySelector('.gbar'); g.firstChild.style.width = v + '%'; g.classList.toggle('red', v < MOOD.glum); r.querySelector('b').textContent = v;
    }
    const mv = a._mv ?? S.moodValue(s, a), w = el.querySelector('[data-mw]'), n = el.querySelector('[data-mv]');
    if (mv != null && w) { const t = MOOD.tiers[S.moodTier(mv)]; if (w.textContent !== t.label.toUpperCase()) { w.textContent = t.label.toUpperCase(); w.style.color = t.col; } const r = String(Math.round(mv)); if (n.textContent !== r) n.textContent = r; }
  }
}
// One row per pet, sortable columns. Pure (state in, html out) so it can move to the Ledger later.
const PCOLS = [
  {id: 'name', label: 'NAME', w: 84, text: true}, {id: 'kind', label: 'KIND', w: 100, text: true}, {id: 'lv', label: 'FARM LV', w: 92}, {id: 'clv', label: 'FIGHT LV', w: 100},
  {id: 'mood', label: 'MOOD', w: 76, open: 'sys:mood'}, {id: 'energy', label: 'ENERGY', w: 80},
  {id: 'belly', label: 'BELLY', w: 66, open: 'sys:mood'}, {id: 'comfort', label: 'COMFORT', w: 90, open: 'sys:mood'},
  {id: 'fun', label: 'FUN', w: 52, open: 'sys:fun'}, {id: 'social', label: 'SOCIAL', w: 72, open: 'sys:fun'},
  {id: 'traits', label: 'TRAITS', w: 140, text: true, open: 'sys:traits'}, {id: 'job', label: 'JOB', w: 72, text: true},
];
function petCell(s, a, id) {
  if (id === 'name') return {t: a.name};
  if (id === 'kind') return {t: PETS[a.kind].name};
  if (id === 'lv') return {t: String(S.petLevel(a)), n: S.petLevel(a)};
  if (id === 'clv') return {t: S.combatLevel(a) ? String(S.combatLevel(a)) : '-', n: S.combatLevel(a)};
  if (id === 'mood') { const v = a._mv ?? S.moodValue(s, a); if (v == null) return {t: '-', n: -1}; const t = MOOD.tiers[S.moodTier(v)]; return {t: t.label.toUpperCase(), n: v, col: t.col}; }
  if (id === 'traits') return {t: (a.traits || []).filter(x => TRAITS[x] && !TRAITS[x].later).map(x => TRAITS[x].label).join(', ') || '-'};
  if (id === 'job') return {t: workLabel(a)};
  const v = Math.round(S.statValue(s, a, id)); return {t: String(v), n: v, pct: v};
}
const petCols = s => PCOLS.filter(c => !c.open || S.isUnlocked(s, c.open));
function petRows(s, sort) {
  const col = petCols(s).find(c => c.id === sort.col) || PCOLS[0], pets = s.agents.filter(a => a.kind !== 'farmer');
  return pets.map(a => [a, petCell(s, a, col.id)]).sort(([a, x], [b, y]) => ((col.text ? x.t.localeCompare(y.t) : x.n - y.n) * sort.dir) || a.id - b.id).map(r => r[0]);
}
function petTableHtml(s, sort) {
  const cols = petCols(s), tc = cols.map(c => c.w + 'px').join(' ');
  const head = cols.map(c => `<button class="ph${sort.col === c.id ? (sort.dir > 0 ? ' on asc' : ' on desc') : ''}" data-act="psort" data-col="${c.id}">${c.label}</button>`).join('');
  const rows = petRows(s, sort).map(a => `<button class="pr${selCard === 'pet:' + a.id ? ' sel' : ''}" data-slot="pet:${a.id}" data-pid="${a.id}">` + cols.map(c => {
    const v = petCell(s, a, c.id);
    return `<span data-c="${c.id}"${v.pct != null ? ` class="pc" style="--v:${v.pct}%"` : v.col ? ` style="color:${v.col}"` : ''}>${v.t}</span>`;
  }).join('') + '</button>').join('');
  return `<div class="ptab" style="--tc:${tc}"><i class="pmore"></i><div class="phr">${head}</div>${rows}</div>`;
}
function petMore() {   // a gold arrow at the right edge of the header while more columns wait off screen (phones)
  const t = menuOpen && tab === 'pets' ? $('grid').querySelector('.ptab') : null;
  if (t) t.classList.toggle('more', t.scrollLeft + t.clientWidth < t.scrollWidth - 2);
}
$('grid').addEventListener('scroll', petMore, true); addEventListener('resize', petMore);
// a fade and arrow show while the card area scrolls and more waits below (patched as a class, never a redraw)
function gridMore() {
  const g = $('grid'), on = menuOpen && g.scrollHeight - g.scrollTop - g.clientHeight > 8, m = $('menu');
  if (m.classList.contains('more') !== on) m.classList.toggle('more', on);
}
$('grid').addEventListener('scroll', gridMore); addEventListener('resize', gridMore);
// the card grid's columns in whole UI pixels: auto-fill with 1fr would give fractions (177.5 px), so the art in the cards would sit between device pixels.
// The number of columns and an even width come from the rule's --gmin (the least card width); any space left over stays at the right.
function snapGrid() {
  const g = $('grid'), cs = getComputedStyle(g); if (cs.display !== 'grid' || !g.offsetWidth) return;
  const min = parseFloat(cs.getPropertyValue('--gmin')) || 120, gap = parseFloat(cs.columnGap) || 0, bw = parseFloat(cs.width) * g.clientWidth / g.offsetWidth;   // bw: the width without the scrollbar, in CSS px of the page
  const w = bw - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), n = Math.max(1, Math.floor((w + gap + 1e-6) / (min + gap))), col = Math.max(2, Math.floor((w - (n - 1) * gap) / n / 2) * 2);
  const v = `repeat(${n}, ${col}px)`; if (g.style.gridTemplateColumns !== v) g.style.gridTemplateColumns = v;
}
new ResizeObserver(snapGrid).observe($('grid'));
// bars centred at the bottom or top: left:50% with translate(-50%) gives half pixels, so the bar's left edge is set here to an even number of CSS px (a whole UI pixel)
// the SELL button centres its content: when the free space is not a multiple of 4 CSS px the icons land on half UI pixels, so --cx adds the 0 or 2 px that makes it whole
function snapSell() {
  const b = $('sell'); if (!b.offsetWidth) return; b.style.setProperty('--cx', '0px');
  const rz = window.rectZ || 1, cs = getComputedStyle(b), rg = document.createRange(); rg.selectNodeContents(b);
  const free = Math.round((b.getBoundingClientRect().width - rg.getBoundingClientRect().width) / rz - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
  b.style.setProperty('--cx', (((4 - free % 4) % 4 + 4) % 4) + 'px');
}
new ResizeObserver(snapSell).observe($('sell'));
const CENTRED = ['bottom', 'toolchip', 'goal', 'banner'].map($);
function snapCentred() {
  const W = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--W')); if (!W) return;
  for (const el of CENTRED) { const w = parseFloat(getComputedStyle(el).width); if (!w) continue; const x = Math.max(0, Math.floor((W - w) / 4) * 2) + 'px'; if (el.style.left !== x) el.style.left = x; }
}
{ const ro = new ResizeObserver(snapCentred); for (const el of CENTRED) ro.observe(el); }
function syncPetTable() {
  const root = s && menuOpen && tab === 'pets' ? $('grid').querySelector('.ptab') : null; if (!root) return;
  petMore();
  for (const row of root.querySelectorAll('.pr')) {
    const a = s.agents.find(x => x.id === +row.dataset.pid); if (!a) continue;
    for (const el of row.children) {
      const v = petCell(s, a, el.dataset.c), k = v.t + '|' + (v.pct ?? '') + (v.col || ''); if (el._k === k) continue; el._k = k;
      el.textContent = v.t; if (v.pct != null) el.style.setProperty('--v', v.pct + '%'); if (v.col) el.style.color = v.col;
    }
  }
}
// ---------- Pets tab TASKS view: every pet's work and sub-tasks in one list (the same sim calls as the pet panel) ----------
// Rendered once per shape (taskStruct); syncPetTasks patches energy, status, switches and counts in place, so a button is never rebuilt under the cursor.
const taskStruct = a => [a.id, a.name, a.baby, a.mode === 'away', a.works.map(e => e.w + (e.on ? '+' : '-') + e.subs.map(x => x.j).join('.')).join()];
function pickWork(a, w) {   // the work becomes the top enabled one (on, first in the list); the others keep their place as fall-backs. DAY OFF turns every work off.
  if (a.mode === 'away') return;
  if (w === 'off') { for (const e of a.works.filter(e => e.on)) S.toggleWork(s, a.id, e.w, false); toast(`${a.name}: day off.`); return; }
  const e = a.works.find(e => e.w === w); if (!e) return;
  if (!e.on) S.toggleWork(s, a.id, w, true);
  S.orderWorks(s, a.id, w, 0); toast(`${a.name}: ${WORK_LABELS[w].toLowerCase()} first.`);
}
// the one-line "what the pets do now" pills above the cards: only with two or more pets (with one the card says it all)
function taskSummary() {
  const n = new Map(), add = k => n.set(k, (n.get(k) || 0) + 1), pets = s.agents.filter(a => a.kind !== 'farmer');
  if (pets.length < 2) return '';
  for (const a of pets) add(a.mode === 'away' ? 'AWAY' : a.mode === 'rest' || a.mode === 'tohome' ? 'RESTING' : S.workNow(a) ? WORK_LABELS[S.workNow(a)].toUpperCase() : 'DAY OFF');
  return '<span class="tsl">PETS NOW</span>' + [...n].map(([k, v]) => `<span class="tc"><b>${v}</b>${k}</span>`).join('');
}
// one card per worker. Header: icon, name, level, energy, what it does now. Body: one line per work in priority order (number, label button that puts the work first, its sub-task chips), then DAY OFF.
// The label buttons use the same calls as the old work picker (pickWork), so the order and DAY OFF behave as before.
function taskRowHtml(a) {
  const away = a.mode === 'away', me = a.kind === 'farmer', id = (me ? 'farmer:' : 'pet:') + a.id, main = a.works.find(e => e.on);
  const lbl = (w, n, text, on) => `<button class="tbtn tgl${on ? ' on' : ''}" data-act="tpick" data-id="${a.id}" data-w="${w}" aria-pressed="${on}" ${away ? 'disabled' : ''}><b class="tno${n ? '' : ' nil'}">${n}</b><span>${text}</span></button>`;
  let rank = 0;
  const groups = [...a.works.filter(e => e.on), ...a.works.filter(e => !e.on)].map(e => `<div class="tgrp${e.on ? '' : ' off'}">${lbl(e.w, e.on ? ++rank : '-', WORK_LABELS[e.w].toUpperCase(), e === main)}${e.subs.length > 1 ? `<div class="tch">${e.subs.map(x =>
    `<button class="tchip${x.on ? ' on' : ''}" data-act="tsub" data-id="${a.id}" data-w="${e.w}" data-j="${x.j}" aria-pressed="${x.on}" ${away ? 'disabled' : ''}>${SUB_LABELS[x.j].toUpperCase()}</button>`).join('')}</div>` : ''}</div>`).join('');
  const dayOff = `<div class="tgrp${main ? ' off' : ''}">${lbl('off', '', 'DAY OFF', !main)}</div>`;
  return `<div class="trow${selCard === id ? ' sel' : ''}${taskOpen === a.id ? ' open' : ''}" data-pid="${a.id}"><div class="tl1">
    <button class="tname" data-slot="${id}" data-tip="${me ? 'You, the farmer' : a.name}">${ico(petArt(a), 32)}<span>${me ? 'YOU' : a.name.toUpperCase()}</span><b data-tlv>${me ? 'FARM ' : ''}LV ${me ? S.farmLevel(s) : S.petLevel(a)}</b></button>
    ${me ? '<span class="ten"></span>' : `<div class="ten">${bar(Math.max(0, a.energy) / S.cyclesOf(a, s))}</div>`}
    <span class="tst" data-tst>${statusOf(a)}</span><button class="tbtn tmore${taskOpen === a.id ? ' on' : ''}" data-act="tmore" data-id="${a.id}" aria-expanded="${taskOpen === a.id}">TASKS</button></div>
    <div class="tl2">${groups}${dayOff}</div></div>`;
}
function taskListHtml(s, farmer, pets) {
  return `<div class="tasks"><div class="tsum">${taskSummary()}</div>${[...(farmer ? [farmer] : []), ...pets].map(taskRowHtml).join('')}</div>`;
}
function syncPetTasks() {
  const root = s && menuOpen && tab === 'pets' && petView === 'tasks' ? $('grid').querySelector('.tasks') : null; if (!root) return;
  const put = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  const sum = root.querySelector('.tsum'), h = taskSummary(); if (sum._k !== h) { sum._k = h; sum.innerHTML = h; }
  for (const row of root.querySelectorAll('.trow')) {
    const a = s.agents.find(x => x.id === +row.dataset.pid); if (!a) continue;
    if (a.kind !== 'farmer') {
      put(row.querySelector('[data-tlv]'), 'LV ' + S.petLevel(a));
      const f = row.querySelector('.ten .gbar i'), w = Math.round(100 * Math.max(0, Math.min(1, a.energy / S.cyclesOf(a, s)))) + '%'; if (f && f.style.width !== w) f.style.width = w;
    } else put(row.querySelector('[data-tlv]'), 'FARM LV ' + S.farmLevel(s));
    put(row.querySelector('[data-tst]'), statusOf(a));
    for (const c of row.querySelectorAll('.tchip')) {
      const e = a.works.find(e => e.w === c.dataset.w), x = e && e.subs.find(x => x.j === c.dataset.j), on = !!(x && x.on);
      if (c.classList.contains('on') !== on) { c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); }
    }
  }
}
const worksKey = a => S.workNow(a) + ':' + a.works.map(e => e.w + (e.on ? '+' : '-') + e.subs.map(x => x.j[0] + (x.on ? '+' : '-')).join('')).join();
const workLabel = a => a.mode === 'away' ? 'Away' : S.workNow(a) ? WORK_LABELS[S.workNow(a)] : 'Day off';
function statusOf(a) {
  if (a.mode === 'rest') return 'resting';
  if (a.mode === 'hungry') return s.food >= S.upkeepOf(a) ? 'going to eat' : 'hungry: needs ' + S.upkeepOf(a) + ' food';
  if (a.mode === 'tohome') return 'tired, heading to bed';
  if (!S.enabledWorks(a).length) return a.kind === 'farmer' ? 'idle: all work off' : 'day off';
  if (a.mode === 'away') return 'away on an expedition';
  if (a.mode === 'work') return a.job ? {harvest: 'harvesting', water: 'watering', plant: 'planting', haul: 'hauling', fish: 'fishing', store: 'storing',
    chop: 'chopping a tree', mine: 'mining a rock', quarry: 'emptying the quarry', forage: 'foraging', train: 'training', play: 'playing', honey: 'collecting honey', collect: 'carrying made things to storage', net: 'catching a critter'}[a.job.kind] || 'working' : 'working';
  return 'idle: nothing to do';
}

// ---------- the Guide book (js/guide.js, loaded on the first open) ----------
let GUI = null, guideP = null;
function guideOpen(id) {
  guideP = guideP || import('./guide.js').then(m => GUI = m.initGuide({S, A, toast, get s() { return s; }, onClose() { utipHide(); }})).catch(e => { guideP = null; throw e; });
  return guideP.then(gd => { utipHide(); return gd.open(id); });
}
// which Guide entry explains what an info pane shows (null: nothing to open). Ids are in js/guide-data.js.
const GUIDE_TOOL = {hoe: 'hoe', road: 'hoe', clear: 'clear', axe: 'trees', pick: 'rocks', net: 'net', flower: 'flowers', land: 'buy-land', look: 'look'};
function guideBld(k) { const d = BUILDINGS[k]; return !d ? null : k === 'hive' ? 'hive' : /^cab_/.test(k) ? 'cab-' + k.slice(4) : d.decor ? 'decor' : 'b-' + k; }
function guideFor(id) {
  if (!id || !s) return null;
  const [k, ...r] = id.split(':'), v = r.join(':');
  if (k === 'bld') { const b = s.buildings.find(b => b.id === +v); return b ? guideBld(b.kind) : null; }
  if (k === 'build') return guideBld(v);
  if (k === 'crop' || k === 'plant') { const c = S.cropById[v]; return !c ? null : c.orchard ? 'orchard' : c.regrow ? 'regrow' : c.trait === 'night' ? 'night' : 'plant'; }
  if (k === 'plot') return 'plant';
  if (k === 'tool') return GUIDE_TOOL[v] || null;
  if (k === 'use') return 'brewing';
  if (k === 'egg') return 'hatching';
  if (k === 'pet' || k === 'farmer') return 'jobs';
  if (k === 'skill') return v === 'farm' ? 'skills' : 'skill-' + v;
  if (k === 'log') return 'journal';
  return null;
}
const guideBtn = id => { const g = guideFor(id); return g ? `<button class="gbk" data-guide="${g}" data-tip="Open in the Guide" aria-label="Open in the Guide">${ico(UI.book, 20, false, '')}</button>` : ''; };

// ---------- menu input ----------
// the land map: one pixel canvas of chunks; a click on a chunk moves the camera there (js/landmap.js)
const LM = initLandMap({$, S, A, show: showUI, get: {s: () => s, view: () => view}, isDot: b => buildCat(b.kind) !== 'decor', onOpen: () => { utipHide(); }, onClose: () => { utipHide(); }});
$('menuX').onclick = () => { A.ui('click'); openMenu(false); };
$('bottom').addEventListener('click', e => {
  const b = e.target.closest('.tab'); if (!b) return;
  A.ui('click'); const id = b.dataset.tab;
  if (id === 'guide') { guideOpen(); return; }
  if (id === 'map') { if (!LM.on) openMenu(false); LM.toggle(); return; }
  LM.close(true);
  if (id === 'look') { setTool(tool === 'look' ? null : 'look'); if (tool && scrW() < 700) openMenu(false); return; }
  if (menuOpen && tab === id) openMenu(false); else openMenu(true, id);
});
$('menu').addEventListener('pointerover', e => { const b = e.target.closest('#grid [data-slot]'); const h = b ? b.dataset.slot : null; if (h !== hover) { hover = h; renderInfo(); } });
$('menu').addEventListener('pointerleave', () => { hover = null; renderInfo(); });
// one card was picked. Spending cards (eggs, upgrades, new seeds) need a second click or the button in the detail pane.
function pickSlot(id, sure) {
  const [kind, ...rest] = id.split(':'), v = rest.join(':');   // log ids can hold a colon ('c:moth')
  const spend = kind === 'egg' || kind === 'up' || (kind === 'tree' && v !== 'sapling' && !s.cuts.includes(v)) || (kind === 'crop' && !s.crops.includes(v) && S.cropAvailable(s, S.cropById[v]).reason === null);
  const again = selCard === id; selCard = id;
  if (kind === 'goals') { showDone = !showDone; A.ui('click'); return; }
  if (kind === 'page') { openPage = openPage === v ? null : v; A.ui('click'); return; }
  if (kind === 'tease') { A.ui('select'); return; }
  if (spend && !sure && !again) { A.ui('select'); return; }
  selB = null;
  if (kind === 'crop') {
    const c = S.cropById[v];
    if (s.crops.includes(v)) { setTool(tool === v ? null : v); A.ui('select'); }
    else if (S.cropAvailable(s, c).reason) A.ui('deny');   // locked: a silhouette that tells nothing
    else if (S.unlockCrop(s, v)) { toast(c.name + ' seeds unlocked.'); setTool(v); A.ui('buy'); }
    else { toast(`Unlocks for ${fmt(c.unlock)} coins.`); A.ui('deny'); }
    if (tool && s.tut < 2) openMenu(false);   // tutorial: get the menu out of the way of the field
    else if (tool && scrW() < 700) openMenu(false);
  } else if (kind === 'tree') {
    if (v === 'sapling') { setTool(tool === 'sapling' ? null : 'sapling'); A.ui('select'); }
    else if (s.cuts.includes(v)) { setTool(tool === 'bush:' + v ? null : 'bush:' + v); A.ui('select'); }
    else if (S.cuttingProblem(s, v)) { toast(`${BUSHES[v].name} cuttings need Foraging.`); A.ui('deny'); }
    else if (S.buyCutting(s, v)) { toast(`${BUSHES[v].name} cutting bought.`); setTool('bush:' + v); A.ui('buy'); }
    else { toast(`A cutting costs ${fmt(BUSHES[v].cut)} coins.`); A.ui('deny'); }
    if (tool && scrW() < 700) openMenu(false);
  } else if (kind === 'tool') {
    const locked = v === 'land' ? !S.isUnlocked(s, 'build:land') : !S.toolUnlocked(s, v);
    if (locked) { toast('That opens at a higher Farm level.'); A.ui('deny'); }
    else { setTool(tool === v ? null : v); A.ui('select'); if (tool && (scrW() < 700 || v === 'land')) openMenu(false); }
  }
  else if (kind === 'use') {
    if (!s.items[v]) { toast(`You have no ${USES[v].name.toLowerCase()}. ${v === 'sapling' ? 'Chopped trees sometimes drop one.' : 'It is brewed in a Cauldron.'}`); A.ui('deny'); }
    else { setTool(tool === 'use:' + v ? null : 'use:' + v); A.ui('select'); if (tool && scrW() < 700) openMenu(false); }
  }
  else if (kind === 'build') {
    const d = BUILDINGS[v];
    if (!S.isUnlocked(s, 'build:' + v)) { toast(`${d.label} opens at Farm level ${S.unlockLevel('build:' + v)}.`); A.ui('deny'); }
    else if (S.atBuildMax(s, v)) { toast(`${d.label}: ${d.max} is the most you can build.`); A.ui('deny'); }
    else if (!S.canPay(s, S.buildCost(s, v))) { toast(missing(S.buildCost(s, v))); A.ui('deny'); }
    else { setTool(tool === 'build:' + v ? null : 'build:' + v); A.ui('select'); if (tool && scrW() < 700) openMenu(false); }
  }
  else if (kind === 'up') {
    if (s.upgrades[v]) { toast('Already owned.'); A.ui('deny'); }
    else if (S.buyUpgrade(s, v)) { toast(`${UPGRADES[v].label} unlocked!`); A.ui('buy'); } else { toast('Not enough coins yet.'); A.ui('deny'); }
  }
  else if (kind === 'egg') {
    if (S.eggLocked(s, v)) { toast(PETS[v].badge ? `${PETS[v].name} eggs need the ${BADGES[PETS[v].badge].name}.` : `${PETS[v].name} eggs aren't found yet: try an expedition, or reach ${SKILLS[PETS[v].found[0]].name} ${PETS[v].found[1]}.`); A.ui('deny'); }
    else if (!S.builtOf(s, 'nest').length) { toast(S.buildingsOf(s, 'nest').length ? 'Your nest is still being built.' : 'Eggs need a nest, and the farm has none yet.'); A.ui('deny'); }
    else if (S.eggProblem(s, v) === 'home') { toast('Every pet needs a home, and every Nest is taken.'); A.ui('deny'); }
    else if (S.buyEgg(s, v)) { toast('Egg in the nest! It hatches soon.'); A.ui('buy'); } else { toast('Not enough coins or food yet.'); A.ui('deny'); }
  }
  else if (kind === 'pet' || kind === 'farmer') { selected = +v; const a = s.agents.find(a => a.id === selected); if (a) view.focus(a.x, a.z); A.ui('select'); }
  else A.ui('select');   // item, log, skill: just shows its details
}
$('menu').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled || e.target.closest('#detail') || b.id === 'menuX') return;
  if (b.dataset.guide) { A.ui('click'); guideOpen(b.dataset.guide); return; }
  if (b.dataset.gotab !== undefined) { A.ui('click'); if (b.dataset.gotab) openMenu(true, b.dataset.gotab); return; }
  if (b.dataset.slot) pickSlot(b.dataset.slot, false);
  else if (b.dataset.act === 'topen') { const id = +b.dataset.id; taskPick = taskPick === id ? null : id; A.ui('click'); }
  else if (b.dataset.act === 'tmore') { const id = +b.dataset.id; taskOpen = taskOpen === id ? null : id; A.ui('click'); }
  else if (b.dataset.act === 'tpick') { taskPick = null; const a = s.agents.find(a => a.id === +b.dataset.id); if (a) pickWork(a, b.dataset.w); A.ui('click'); }
  else if (b.dataset.act === 'tsub') { const a = s.agents.find(a => a.id === +b.dataset.id); if (a) S.toggleSub(s, a.id, b.dataset.w, b.dataset.j); A.ui('click'); }
  else if (b.dataset.act === 'pview') { petView = ['sheet', 'tasks'].includes(b.dataset.v) ? b.dataset.v : 'cards'; taskPick = null; pref.set('petview', petView); A.ui('click');
    if (petView === 'sheet') queueMicrotask(() => { const g = $('grid'), t = g.querySelector('.ptab'); if (t) g.scrollTop += t.getBoundingClientRect().top - g.getBoundingClientRect().top - 44; }); }   // after the redraw: bring the table into view
  else if (b.dataset.act === 'areas') { areasOn = !areasOn; pref.set('areas', areasOn ? '1' : '0'); A.ui('click'); }
  else if (b.dataset.act === 'psort') { const c = b.dataset.col; petSort = petSort.col === c ? {col: c, dir: -petSort.dir} : {col: c, dir: PCOLS.find(x => x.id === c).text ? 1 : -1}; A.ui('click'); }
  else if (b.dataset.act === 'dtab') { dtabSet(b.dataset.d, b.dataset.v); A.ui('click'); }
  else if (b.dataset.act === 'cfilter') { plantFilter = b.dataset.v; A.ui('click'); }
  else if (b.dataset.act === 'csort') { plantSort = plantSort === 'level' ? 'value' : 'level'; A.ui('click'); }
  else if (b.dataset.act === 'title') { save(); A.ui('click'); showTitle(); }
  else if (b.dataset.act === 'cam') { view.reset(); A.ui('click'); }
  else if (b.dataset.act === 'wnew') openLog();
  else if (b.dataset.act === 'keys') { keysOpen = true; A.ui('click'); }
  else if (b.dataset.act === 'keyback') { keysOpen = false; kbStop(); A.ui('click'); }
  else if (b.dataset.act === 'keyreset') { kbStop(); kbNow = Object.fromEntries(KEYBINDS.map(a => [a.id, [...a.def]])); kbSave(); A.ui('click'); }
  else if (b.dataset.act === 'guide') { A.ui('click'); guideOpen(); }
  else if (b.dataset.act === 'theme') { pref.set('theme', THEMES[(THEMES.indexOf(theme()) + 1) % THEMES.length]); window.applyTheme(); A.ui('click'); }
  else if (b.dataset.act === 'cine') { cinePref = !cinePref; pref.set('cine', cinePref ? '1' : '0'); A.ui('click'); }
  else if (b.dataset.act === 'gfx') { const L = GFX_PICKS, n = L[(L.indexOf(gfxPref()) + 1) % L.length]; ls.set('bramble.gfx', n); ls.del('bramble.gfx.auto'); view.setGfx(n, 'high'); gfxMon.reset(); A.ui('click'); }   // a new pick forgets what Auto stepped down to
  else if (b.dataset.act === 'night') { nightLook = !nightLook; pref.set('night', nightLook ? '1' : '0'); view.setNight(nightLook); A.ui('click'); }
  else if (b.dataset.act === 'export') exportSave();
  else if (b.dataset.act === 'import') $('importFile').click();
  else if (b.dataset.act === 'paste') { askBox('Paste a farm save:', {input: true}).then(t => { if (t) importSave(t.trim()); }); }
  else if (b.dataset.act === 'reset') { askBox('Start a new farm? It replaces this one: export it first (EXPORT SAVE) to keep it.').then(ok => { if (ok) { backup(); s = S.newGame(); save(); location.reload(); } }); return; }
  else if (b.id === 'sell') { const n = S.sellFood(s, QTY[qtyI]); if (n) { toast(`Sold ${n} food for ${n * FOOD_PRICE} coins.`); updateWallet.k = ''; A.ui('buy'); } else A.ui('deny'); }
  else if (b.id === 'qUp' || b.id === 'qDn') { qtyI = Math.max(0, Math.min(QTY.length - 1, qtyI + (b.id === 'qUp' ? 1 : -1))); $('qn').textContent = QTY[qtyI]; updateWallet.k = ''; A.ui('click'); }
  else return;
  save(); menuKey = ''; infoKey = ''; renderMenu(); renderInfo(); petMore(); gridMore();
});
// key slots (Settings > CONTROLS): a click picks the slot and shows "..."; the capture handler near KEYBINDS takes the next key. Patched in place.
$('grid').addEventListener('click', e => {
  const b = e.target.closest('[data-kb]'); if (!b) return;
  const [act, slot] = b.dataset.kb.split(':'); kbWait = kbWait && kbWait.at === b.dataset.kb ? null : {at: b.dataset.kb, act, slot: +slot}; kbPaint(); A.ui('click');
});
// volume sliders: drag on the track (patched in place, never redrawn while held)
let volDrag = null;
const volSet = (e, t) => { const r = t.getBoundingClientRect(), k = Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))); A.setVolume(t.parentNode.dataset.vol, Math.round(k * 20) / 20); syncVol(); };
// stepped sliders (brightness, UI size): the same track; the drag snaps to the nearest allowed step, UI size applies on release
const slideAt = (e, t) => { const r = t.getBoundingClientRect(), n = slideVals(t.dataset.slide).length; return Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))) * (n - 1)); };
$('grid').addEventListener('pointerdown', e => {
  const t = e.target.closest('.vtrack'); if (!t) return;
  if (t.dataset.slide) { slideDrag = {t, i: slideAt(e, t)}; t.setPointerCapture(e.pointerId); t.focus({preventScroll: true}); slideSet(t.dataset.slide, slideDrag.i, false); return; }
  volDrag = t; t.setPointerCapture(e.pointerId); volSet(e, t);
});
$('grid').addEventListener('pointermove', e => { if (volDrag) volSet(e, volDrag); else if (slideDrag) { slideDrag.i = slideAt(e, slideDrag.t); slideSet(slideDrag.t.dataset.slide, slideDrag.i, false); } });
const volEnd = () => { if (slideDrag) { const d = slideDrag; slideDrag = null; slideSet(d.t.dataset.slide, d.i, true); A.ui('click'); } else if (volDrag) { volDrag = null; A.ui('click'); } };
$('grid').addEventListener('pointerup', volEnd); $('grid').addEventListener('pointercancel', volEnd);
$('grid').addEventListener('keydown', e => {   // arrow keys step a focused stepped slider (Home / End jump to the ends)
  const t = e.target.closest && e.target.closest('.vtrack[data-slide]'); if (!t) return;
  const k = t.dataset.slide, n = slideVals(k).length, d = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1}[e.key];
  const i = d ? Math.max(0, Math.min(n - 1, slideIdx(k) + d)) : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
  if (i < 0) return; e.preventDefault(); slideSet(k, i, true); A.ui('click');
});
$('importFile').addEventListener('change', e => { const f = e.target.files[0]; if (f) f.text().then(importSave); e.target.value = ''; });
// the buttons inside the detail pane and the world info panel
function panelClick(e) {
  if (wSwallow) return;
  const b =e.target.closest('button'); if (!b || b.disabled) return;
  const d = b.dataset, a = d.id && s.agents.find(a => a.id === +d.id);
  if (d.guide) { A.ui('click'); guideOpen(d.guide); }
  else if (d.closeinfo) { selB = null; selP = null; if (!(menuOpen && tab === 'pets')) selected = null; A.ui('click'); }
  else if (d.tasks) { tasksPop = d.tasks === 'tog' ? !tasksPop : false; pref.set('tasks', tasksPop ? '1' : ''); A.ui('click'); }
  else if (d.soil) { const [x, z] = d.soil.split(',').map(Number), t = S.tileAt(s, x, z); if (t && S.buySoil(s, t)) { toast(`Soil level ${S.soilOf(t)}.`); A.ui('buy'); } else { toast('Not enough coins.'); A.ui('deny'); } }
  else if (d.do) { pickSlot(d.do, true); }
  else if (d.train) { if (a && S.train(s, a, d.train)) { toast(`${a.name} trained!`); A.ui('buy'); } else A.ui('deny'); }
  else if (d.tog) { if (a && S.toggleWork(s, a.id, d.tog)) toast(`${a.name}: ${WORK_LABELS[d.tog].toLowerCase()} ${a.works.find(e => e.w === d.tog).on ? 'on' : 'off'}.`); A.ui('click'); }
  else if (d.stog) { if (a) S.toggleSub(s, a.id, d.w, d.stog); A.ui('click'); }
  else if (d.rel) {
    if (d.rel === 'ask') { if (a && a.kind !== 'farmer' && a.mode !== 'away') { relAsk = a.id; A.ui('click'); } else A.ui('deny'); }
    else if (d.rel === 'no') { relAsk = null; A.ui('click'); }
    else if (a && S.releasePet(s, a.id)) { relAsk = null; selCard = null; if (selected === a.id) selected = null; menuKey = ''; infoKey = ''; toast(`${a.name} waves goodbye and hops off.`); A.ui('click'); }
    else { relAsk = null; A.ui('deny'); }
  }
  else if (d.recipe) {
    const bd = s.buildings.find(x => x.id === +d.id), r = d.recipe === '-' ? null : d.recipe;
    if (bd && S.setRecipe(s, bd.id, r)) toast(r ? `${BUILDINGS[bd.kind].label}: ${RECIPES[r].name.toLowerCase()}.` : `${BUILDINGS[bd.kind].label} stopped.`);
    A.ui('click');
  }
  else if (d.wq) { if (S.queueRecipe(s, +d.id, d.wq)) { toast(`${ITEMS[d.wq].name} queued.`); A.ui('click'); } else A.ui('deny'); }
  else if (d.wunq) { A.ui(S.unqueueRecipe(s, +d.id, +d.wunq) ? 'click' : 'deny'); }
  else if (d.wloop) { const bd = s.buildings.find(x => x.id === +d.wloop); if (bd) S.setLoop(s, bd.id, !bd.loop); A.ui('click'); }
  else if (d.wup) { const bd = s.buildings.find(x => x.id === +d.wup); if (bd && S.upgradeWorkshop(s, bd.id)) { toast(`${BUILDINGS[bd.kind].label} is level ${bd.lv}.`); A.ui('buy'); } else A.ui('deny'); }
  else if (d.wdeliver) { if (S.deliverContract(s, +d.wdeliver)) { toast('Contract done.'); A.ui('buy'); } else A.ui('deny'); }
  else if (d.keep) { S.setSell(s, d.keep, !s.sell[d.keep]); toast(s.sell[d.keep] ? `New ${ITEMS[d.keep].name.toLowerCase()} is sold when picked.` : `New ${ITEMS[d.keep].name.toLowerCase()} goes into storage.`); A.ui('click'); }
  else if (d.deliver) { if (S.deliverOrder(s, +d.deliver)) { toast('A hauler will carry it to the board.'); A.ui('buy'); } else A.ui('deny'); }
  else if (d.skip) { S.skipOrder(s, +d.skip); A.ui('click'); }
  else if (RUI.panelClick(d)) { /* the VOYAGE section (js/route-ui.js) did it */ }
  else if (d.dest) { tripTo = d.dest; A.ui('click'); }
  else if (d.crew) { const id = +d.crew; A.ui('click'); if (tripCrew.has(id)) tripCrew.delete(id); else if (tripCrew.size < MAX_CREW) tripCrew.add(id); else toast(`Up to ${MAX_CREW} pets per trip.`); }
  else if (d.send) {
    const crew = [...tripCrew], why = S.tripProblem(s, tripTo, crew);
    if (!why && S.sendTrip(s, tripTo, crew)) { tripCrew.clear(); A.ui('buy'); }
    else { A.ui('deny'); toast({balloon: 'Build the balloon first.', away: 'The balloon is already away.', level: `Needs Farm level ${EXPEDITIONS[tripTo].fl}.`, crew: 'Pick 1 to 3 pets that can go.', food: `Needs ${EXPEDITIONS[tripTo].food * crew.length} food.`}[why] || 'Can\'t go yet.'); }
  }
  else if (d.move) { const bd = s.buildings.find(x => x.id === +d.move); if (bd) { setTool('move:' + bd.id); selB = null; selP = null; selected = null; A.ui('select'); if (menuOpen) openMenu(false); } }
  else if (d.rot) { const bd = s.buildings.find(x => x.id === +d.rot); if (bd && S.rotateBuilding(s, bd.id)) { A.ui('place'); infoKey = ''; renderInfo(); save(); } else { A.ui('deny'); toast('No room to turn it here.'); } }
  else if (d.sellb) {
    const bd = s.buildings.find(x => x.id === +d.sellb);
    if (!bd || S.sellProblem(s, bd)) A.ui('deny');
    else if (!sellArmed(bd)) { sellArm = {id: bd.id, until: performance.now() + SELL_ARM_MS}; A.ui('click'); }
    else {
      const label = BUILDINGS[bd.kind].label, site = !!bd.build, r = S.sellBuilding(s, bd.id);
      sellArm = null;
      if (r) { toast(site ? `${label} cancelled, cost refunded.` : `${label} sold.`); selB = null; A.ui('buy'); } else A.ui('deny');
    }
  }
  else if (d.cancel) { const bd = s.buildings.find(x => x.id === +d.cancel); if (bd && S.cancelBuild(s, bd.id)) { toast(`${BUILDINGS[bd.kind].label} cancelled, cost refunded.`); selB = null; } A.ui('click'); }
  else if (d.qup) { if (S.upgradeQuarry(s, +d.qup)) { toast('Quarry upgraded!'); A.ui('buy'); } else { toast('Not enough coins, stone or planks yet.'); A.ui('deny'); } }
  else if (d.pondfarmer) { const bd = s.buildings.find(x => x.id === +d.pondfarmer); if (bd) S.setPondFarmer(s, bd.id, bd.farmer === false); A.ui('click'); }
  else if (d.sell) { const n = S.sellItem(s, d.sell, d.n === 'all' ? Infinity : +d.n); if (n) { toast(`Sold for ${n} coins.`); A.ui('buy'); } else A.ui('deny'); }
  else if (d.goto) { A.ui('click'); openMenu(true, d.goto); return; }
  else if (d.play) { arcUI.open(d.play); return; }
  else return;
  save(); menuKey = ''; infoKey = ''; renderMenu(); renderInfo();
}
$('info').addEventListener('click', panelClick); $('tasks').addEventListener('click', panelClick); $('detail').addEventListener('click', panelClick);
// work cards: drag to reorder with pointer events. Touch drags from the grip only (the list still scrolls); the mouse drags from the grip
// or the card body. A press that moves under 4 px stays a click. The panel is not rebuilt while wDrag is set (renderInfo skips it).
const W_SLOP = 4, W_EDGE = 28, W_SCROLL = 10;
const wClear = d => d.rows.forEach(r => { r.style.transform = ''; r.style.transition = ''; r.style.zIndex = ''; r.classList.remove('lift'); });
const wScroller = el => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p; } return null; };
function wLay(d) {   // the lifted card follows the pointer; the cards between its old and new place slide one step
  const dy = d.y - d.y0 + (d.sc ? d.sc.scrollTop - d.sc0 : 0);
  d.to = Math.max(0, Math.min(d.rows.length - 1, Math.round(d.from + dy / d.step)));
  d.rows.forEach((r, i) => {
    if (i === d.from) { r.style.transform = `translateY(${dy}px)`; return; }
    r.style.transform = d.from < d.to && i > d.from && i <= d.to ? `translateY(${-d.step}px)` : d.from > d.to && i >= d.to && i < d.from ? `translateY(${d.step}px)` : '';
  });
}
function wTick() {   // frame-pacing-ok: UI auto-scroll at the list edge, not game motion
  const d = wDrag; if (!d || !d.live) return;
  if (d.sc) { const r = d.sc.getBoundingClientRect(), up = d.y < r.top + W_EDGE, dn = d.y > r.bottom - W_EDGE; if (up || dn) { d.sc.scrollTop += up ? -W_SCROLL : W_SCROLL; wLay(d); } }
  d.raf = requestAnimationFrame(wTick);
}
function wEnd(commit) {
  const d = wDrag; if (!d) return;
  wDrag = null; cancelAnimationFrame(d.raf); removeEventListener('keydown', wKey, true);
  if (!d.live) return;
  try { d.row.releasePointerCapture(d.pid); } catch (_) {}
  wClear(d); d.row.classList.remove('drag');
  wSwallow = true; setTimeout(() => { wSwallow = false; }, 0);   // the click that ends a drag is not a press on the switch
  const dd = d.row.dataset;
  if (commit && d.to !== d.from && (dd.j ? S.orderSub(s, +dd.id, dd.w, dd.j, d.to) : S.orderWorks(s, +dd.id, dd.w, d.to))) { A.ui('click'); save(); }
  menuKey = ''; infoKey = ''; renderMenu(); renderInfo();
}
function wKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); wEnd(false); } }
function wDown(e) {
  if ((wDrag && wDrag.live) || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const row = e.target.closest('.srow') || e.target.closest('.wrow'); if (!row || row.closest('.wrow').classList.contains('away')) return;   // a sub-card inside a work card drags only inside it
  const grip = e.target.closest('.wgrip'); if (e.pointerType !== 'mouse' && !grip) return;
  const rows = [...row.parentNode.children].filter(r => r.classList.contains(row.classList.contains('srow') ? 'srow' : 'wrow'));
  wDrag = {row, rows, from: rows.indexOf(row), to: rows.indexOf(row), pid: e.pointerId, x0: e.clientX, y0: e.clientY, y: e.clientY, live: false, sc: null, sc0: 0, step: 0, raf: 0};
}
function wMove(e) {
  const d = wDrag; if (!d || e.pointerId !== d.pid) return;
  d.y = e.clientY;
  if (!d.live) {
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < W_SLOP) return;
    d.live = true; d.sc = wScroller(d.row); d.sc0 = d.sc ? d.sc.scrollTop : 0;
    d.step = d.rows.length > 1 ? d.rows[1].offsetTop - d.rows[0].offsetTop : d.row.offsetHeight;
    try { d.row.setPointerCapture(d.pid); } catch (_) {}
    d.rows.forEach(r => { r.style.transition = r === d.row ? 'none' : 'transform .12s'; });
    d.row.classList.add('drag'); d.row.style.zIndex = 2; addEventListener('keydown', wKey, true); d.raf = requestAnimationFrame(wTick);
  }
  e.preventDefault(); wLay(d);
}
for (const id of ['info', 'tasks', 'detail']) {
  const el = $(id);
  el.addEventListener('pointerdown', wDown);
  el.addEventListener('pointermove', wMove);
  el.addEventListener('pointerup', e => { if (wDrag && e.pointerId === wDrag.pid) wEnd(true); });
  el.addEventListener('pointercancel', e => { if (wDrag && e.pointerId === wDrag.pid) wEnd(false); });
  el.addEventListener('keydown', e => {   // keyboard: focus a grip, ArrowUp / ArrowDown moves the card one place
    const g = e.target.closest && e.target.closest('.wgrip'); if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault(); const row = g.closest('.srow') || g.closest('.wrow'), dd = row.dataset, i = [...row.parentNode.children].indexOf(row), to = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (dd.j ? S.orderSub(s, +dd.id, dd.w, dd.j, to) : S.orderWorks(s, +dd.id, dd.w, to)) {
      A.ui('click'); save(); menuKey = ''; infoKey = ''; renderMenu(); renderInfo();
      const f = el.querySelector(dd.j ? `.srow[data-w="${dd.w}"][data-j="${dd.j}"] .wgrip` : `.wrow[data-w="${dd.w}"] > .wtop .wgrip`); if (f) f.focus();
    }
  });
}
if (coarse) for (const el of $('help').querySelectorAll('p')) el.innerHTML = say(el.innerHTML);
$('helpX').onclick = $('helpOk').onclick = () => { showUI($('help'), false); pref.set('help', '0'); A.ui('click'); };
const helpWanted = () => pref.get('help', ls.get('petpatch.v2.help') ?? '1') !== '0';
if (titled || (!helpWanted() && !newFarmFlag)) $('help').classList.remove('on');   // with the title menu, the WELCOME card waits for the farm pick
else if (newFarmFlag) $('help').classList.add('on');
// WHAT'S NEW: the CHANGELOG list. The NEW marker shows until the panel is opened once after an update (no pop-up on load).
const verNum = v => String(v).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
const verLess = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
function logNew() { const seen = pref.get('seenver', null); return seen !== null && verLess(seen, VERSION); }
function syncLogNew() { $('tWn').querySelector('.new').hidden = !logNew(); tabsKey = ''; menuKey = ''; if (s) { updateTabs(); renderMenu(); } }
function openLog() {
  const el = $('wnew'); A.ui('click');
  if (!el._built) { el._built = true; $('wnList').innerHTML = CHANGELOG.map(c => `<section class="wnv"><h3><b>${/^\d/.test(c.v) ? 'V' : ''}${esc(c.v).toUpperCase()}</b><span>${esc(c.title).toUpperCase()}</span><i>${esc(c.date)}</i></h3><ul>${c.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join(''); }
  showUI(el, true); $('wnList').scrollTop = 0; pref.set('seenver', VERSION); syncLogNew();
}
function closeLog() { showUI($('wnew'), false); A.ui('click'); }
$('wnewX').onclick = closeLog;
// a brand-new player has seen everything; a player with older farms sees the marker once
if (pref.get('seenver', null) === null) pref.set('seenver', idx.list.length ? '0' : VERSION);
$('tWn').querySelector('.new').hidden = !logNew();
// title menu: the live farm shows behind it; PLAY opens the farm list, a pick closes the menu (and opens the WELCOME card on a new farm)
const esc = x => String(x).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ago = at => { if (!at) return 'NEW'; const m = Math.max(0, (Date.now() - at) / 60000); return m < 1 ? 'JUST NOW' : m < 60 ? Math.floor(m) + ' MIN AGO' : m < 1440 ? Math.floor(m / 60) + ' H AGO' : Math.floor(m / 1440) + ' D AGO'; };
const playT = sec => { const m = Math.floor(sec / 60); return m >= 60 ? Math.floor(m / 60) + ' H ' + (m % 60) + ' MIN' : m + ' MIN'; };
let pk = {};   // the picker's one open card: {mode: 'ren' | 'del' | 'busy', id}
let openEl = new Set();   // farms open in other tabs (asked when the picker opens)
function showTitle() {
  syncLogNew(); titled = true; const html = document.documentElement; html.classList.add('titled'); $('title').classList.remove('out');
  if (menuOpen) openMenu(false);
  $('tPlay').firstChild.textContent = idx.list.length ? 'CONTINUE' : 'PLAY'; $('tVer').textContent = VER_LABEL;
  setPick(false);
}
function setPick(on) {
  $('tCard').classList.toggle('pick', on); $('title').classList.toggle('pickmode', on); pk = {};
  if (on) {
    openEl = new Set(); renderSlots(); $('tList').scrollTop = 0;
    probe().then(f => { openEl = f; if ($('tCard').classList.contains('pick') && !pk.mode) renderSlots(); });
  }
}
function renderSlots() {
  const L = $('tList'), top = L.scrollTop, list = byPlayed();
  L.innerHTML = list.length ? list.map(e => {
    const id = e.id, nm = esc(e.name);
    if (pk.id === id && pk.mode === 'del') return `<div class="slot"><div class="slotc pf"><span>DELETE ${nm}? THIS CANNOT BE UNDONE.</span><div class="slotr"><button class="tbtn" data-a="keep">KEEP</button><button class="tbtn del" data-a="yes" data-id="${id}">DELETE</button></div></div></div>`;
    if (pk.id === id && pk.mode === 'busy') return `<div class="slot"><div class="slotc pf"><span>${nm} IS OPEN IN ANOTHER TAB. CLOSE IT THERE FIRST.</span><div class="slotr"><button class="tbtn" data-a="keep">OK</button></div></div></div>`;
    if (pk.id === id && pk.mode === 'ren') return `<div class="slot"><div class="slotc pf"><input class="sin" maxlength="20" value="${nm}" aria-label="Farm name"><div class="slotr"><button class="tbtn" data-a="keep">CANCEL</button><button class="tbtn go" data-a="ok" data-id="${id}">SAVE NAME</button></div></div></div>`;
    const info = e.day ? `<span>DAY ${e.day} · LEVEL ${e.fl} · ${e.pets} PET${e.pets === 1 ? '' : 'S'}</span><span>${fmt(e.coins)} COINS · ${playT(e.play || 0)}</span>` : '<span>NO DETAILS YET</span>';
    return `<div class="slot"><button class="tbtn slotb${id === curId ? ' cur' : ''}" data-a="pick" data-id="${id}"><b>${nm}</b>${info}<span class="ago">${openEl.has(id) ? 'OPEN IN ANOTHER TAB' : (e.at ? 'PLAYED ' : '') + ago(e.at)}</span></button><div class="sact"><button class="tbtn" data-a="ren" data-id="${id}" aria-label="Rename ${nm}">NAME</button><button class="tbtn del" data-a="del" data-id="${id}" aria-label="Delete ${nm}">DEL</button></div></div>`;
  }).join('') : '<p class="slotnone">NO FARMS YET</p>';
  L.scrollTop = top; $('tNew').disabled = idx.list.length >= SLOT_MAX;
  const inp = L.querySelector('.sin'); if (inp) { inp.focus(); inp.select(); }
}
function deleteSlot(id) {
  const k = 'bramble.save.' + id;
  for (const x of [k, k + '.bak', k + '.broken']) ls.del(x);
  for (let v = 2; v <= S.SAVE_VERSION; v++) ls.del('bramble.backup.' + (id === 1 ? '' : 's' + id + '.') + 'v' + v);
  if (id === 1) for (const x of [...LEGACY, OLD, OLD_BAK]) ls.del(x);
  delete idbLast[id]; idbDel(id).catch(idbFail); idbDel('b' + id).catch(idbFail);
  updIdx(i => { i.list = i.list.filter(e => e.id !== id); if (i.cur === id) i.cur = null; });
  if (id === curId) { curId = null; memClean = false; setKeys(); ss.del('bramble.tab'); }   // what is in memory is now nobody's farm: it is never saved
}
function beginPlay(fresh) {
  titled = false; A.ui('click'); if (menuOpen) openMenu(false);
  $('title').classList.add('out'); document.documentElement.classList.remove('titled');
  setTimeout(() => { $('title').classList.remove('out'); }, 200);
  if (fresh || helpWanted()) showUI($('help'), true);
  save(true);
  if (curId != null && idx.cur !== curId) updIdx(i => { i.cur = curId; });   // the farm played last
}
// leave this farm (saved, and copied to IndexedDB before it leaves localStorage) and reload into another one
let switching = false;
async function switchTo(id) {
  if (switching) return; switching = true;
  try {
    if (curId != null && active) {   // a paused tab does not own its farm any more: it must not copy or remove it
      save(); const txt = ls.get(KEY);
      if (txt) try {
        await idbPut(curId, {txt, at: lastSaved || Date.now()}); const bk = ls.get(BAK); if (bk) await idbPut('b' + curId, {txt: bk, at: Date.now()});
        for (const x of [KEY, BAK, BROKEN]) ls.del(x);   // only after IndexedDB has it: a failed copy keeps the localStorage one
      } catch (e) { idbFail(e); }
    }
    updIdx(i => { i.cur = id; }); saveBlocked = true; ss.set('bramble.tab', String(id)); ss.set('bramble.skiptitle', '1'); location.reload();
  } catch (e) { switching = false; toast('Could not switch farms. Your farm is still saved.', 6000, 3); }
}
// a farm picked in the list: play it here. If another tab plays it, that tab saves and stops first.
let picking = false;
async function pickFarm(id) {
  if (id === curId && active) { beginPlay(false); return; }
  if (picking) return; picking = true;
  try {
    if ((await probe(id)).has(id)) await claim(id);
    if (id === curId) { ss.set('bramble.skiptitle', '1'); location.reload(); }   // this tab's own (paused) farm: reload and play it
    else await switchTo(id);
  } finally { picking = false; }
}
function newFarm() {
  let id = null;
  updIdx(i => { if (i.list.length < SLOT_MAX) { id = i.next++; i.list.push({id, name: 'FARM ' + id, made: Date.now(), at: 0}); } });
  if (id == null) { toast(`${SLOT_MAX} farms is the most. Delete one first.`); return; }
  if (curId == null && memClean) { curId = id; updIdx(i => { i.cur = id; }); ss.set('bramble.tab', String(id)); setKeys(); beginPlay(true); }   // the new farm already in memory is this farm
  else { ss.set('bramble.newfarm', '1'); switchTo(id); }
}
$('tPlay').onclick = () => { A.ui('click'); setPick(true); };
$('tSet').onclick = () => { A.ui('click'); openMenu(true, 'settings'); };
$('tWn').onclick = () => openLog();
$('tBack').onclick = () => { A.ui('click'); setPick(false); };
$('tNew').onclick = () => { A.ui('click'); newFarm(); };
$('tList').addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b || b.disabled) return;
  const a = b.dataset.a, id = +b.dataset.id; A.ui('click');
  if (a === 'pick') { pickFarm(id); return; }
  if (a === 'ren' || a === 'del') pk = {mode: a, id};
  else if (a === 'keep') pk = {};
  else if (a === 'yes') {   // a farm open in another tab cannot be deleted
    probe(id).then(f => { if (f.has(id)) pk = {mode: 'busy', id}; else { deleteSlot(id); pk = {}; } renderSlots(); });
    return;
  }
  else if (a === 'ok') { const v = b.closest('.slotc').querySelector('.sin').value.trim().slice(0, 20); if (v) updIdx(i => { const e = i.list.find(x => x.id === id); if (e) e.name = v; }); pk = {}; }
  renderSlots();
});
$('tList').addEventListener('keydown', ev => {
  if (!ev.target.classList.contains('sin')) return;
  if (ev.key === 'Enter') ev.target.closest('.slotc').querySelector('[data-a="ok"]').click();
  else if (ev.key === 'Escape') { ev.stopPropagation(); ev.target.closest('.slotc').querySelector('[data-a="keep"]').click(); }
});
if (titled) showTitle();

// ---------- next goal: one hint at a time for what to try next (the list and rewards live in goals.js) ----------
// Finished goals and full log pages pay once; an old save is paid for what it already did, in one toast.
function payGoals() {
  if (!s || readOnly) return;
  const got = checkGoals(s); if (!got.length) return;
  const sum = {coins: 0, food: 0, items: {}};
  for (const g of got) { sum.coins += g.reward.coins || 0; sum.food += g.reward.food || 0; for (const [id, n] of Object.entries(g.reward.items || {})) sum.items[id] = (sum.items[id] || 0) + n; }
  toast(got.length === 1 ? `Milestone: ${got[0].text}! +${rewardShort(got[0].reward)}` : `${got.length} milestones done! +${rewardShort(sum)}`, 4500, 2);
  menuKey = ''; infoKey = ''; updateWallet.k = ''; save(); A.ui('goal');
}
// the goal chip (top centre): the next open goal and what it pays; a click opens the Journal
function updateGoal() {
  const g = s && s.tut >= 2 ? nextGoals(s, 1)[0] : null, el = $('goal');
  const k = g ? g.id : '';
  if (updateGoal.k === k) return; updateGoal.k = k;
  if (!g) { showUI(el, false); return; }
  el.innerHTML = `${ico(UI.page, 18, false)}<span><span class="nx">NEXT: </span>${g.text.toUpperCase()}</span><span class="rw">${rewardHtml(g.reward)}</span>`; showUI(el, true, true);   // a new goal slides in again
}
$('goal').onclick = () => { A.ui('click'); if (menuOpen && tab === 'log') openMenu(false); else openMenu(true, 'log'); };

// the Farm level card: shown when the Farm level passed the last one seen and something opened. It never pauses the game.
let lvlShown = 0;
function updateLevelUp() {
  const el = $('lvl'); if (!s || readOnly) return;
  const fl = S.farmLevel(s);
  if (s.seenFL === undefined) s.seenFL = fl;
  if (fl <= s.seenFL) { if (shownUI(el)) showUI(el, false); lvlShown = 0; return; }
  if (lvlShown === fl) return;
  const rows = [];
  for (let L = s.seenFL + 1; L <= fl; L++) { const ids = S.unlocksAt(L); if (ids.length) rows.push([L, ids]); }
  if (!rows.length) { s.seenFL = fl; save(); return; }   // a level that opens nothing: no card
  lvlShown = fl;
  for (const [, ids] of rows) for (const id of ids) newSet.add(id);
  tabsKey = ''; menuKey = '';
  const where = id => { if (id.startsWith('tab:')) return 'NEW TAB'; const tb = TABS.find(x => x.id === tabOfId(id)); return tb ? 'IN ' + tb.label.toUpperCase() : ''; };   // where the player finds it
  const tile = id => { const u = unlockInfo(id); return `<div class="lu"><span class="ic">${ico(u.art, 36)}</span><span><b>${u.name.toUpperCase()}</b><i>${where(id)}</i></span></div>`; };
  el.innerHTML = `<div class="lk0">LEVEL UP</div><div class="lh">${ico(UI.star, 20)}<span>FARM LEVEL ${fl}</span>${ico(UI.star, 20)}</div>` +
    `<div class="ll">${rows.map(([L, ids]) => (rows.length > 1 ? `<div class="lv">LV ${L}</div>` : '') + ids.map(tile).join('')).join('')}</div><button class="tbtn go" id="lvlOk"><span>OK</span></button>`;
  showUI(el, true, true); A.ui('levelup');
}
$('lvl').addEventListener('click', e => { if (!e.target.closest('#lvlOk')) return; A.ui('click'); s.seenFL = S.farmLevel(s); lvlShown = 0; save(); showUI($('lvl'), false); });

function onResize() {
  if (window.applyUI && window.applyUI() !== onResize.z) {
    const first = onResize.z === undefined; onResize.z = uiZ(); menuKey = '';
    if (!first && s) { infoKey = ''; updateGoal.k = ''; updateWallet.k = ''; updateWallet.s = ''; buildTabs(); tabsKey = ''; updateTabs(); }   // the UI pixel size changed: every icon is rebuilt at the new size (icoMemo is keyed by uiPxDev)
  }
  snapCentred(); snapGrid(); view.resize();
}
// browser zoom or another monitor changes devicePixelRatio: redo the UI size (a resolution query fires once per change, then re-arm it)
(function watchDpr() {
  const mq = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
  mq.addEventListener('change', () => { onResize(); watchDpr(); }, {once: true});
})();

// ---------- icon tooltips ----------
// One delegated handler: a mouse resting ~250 ms on an element with data-tip shows its text in #utip (below right of the pointer, never on the
// element). A native title= is turned into data-tip on the first hover, so the browser's own tooltip never shows. Touch shows none. The farm's
// own hover text (#tip) is for the canvas; over the canvas this one stays hidden.
var utip = null, utipEl = null, utipT = 0, utipX = 0, utipY = 0;   // var: openMenu may call utipHide before this line runs
function utipHide() { clearTimeout(utipT); utipEl = null; if (!utip) utip = $('utip'); showUI(utip, false); }
function utipPlace() {
  const z = uiZ(), w = utip.offsetWidth, h = utip.offsetHeight, W = scrW(), H = innerHeight / z, r = utipEl.getBoundingClientRect();
  const R = {l: r.left / z, t: r.top / z, r: r.right / z, b: r.bottom / z}, cx = utipX / z, cy = utipY / z;
  let x = cx + 16, y = cy + 24;
  if (x + w > W - 8) x = cx - 16 - w;
  if (y + h > H - 8) y = cy - 12 - h;
  if (x < R.r + 4 && x + w > R.l - 4 && y < R.b + 4 && y + h > R.t - 4) {   // would sit on the element: put it just below it, or above at the bottom edge
    if (R.b + 4 + h <= H - 8) y = R.b + 4; else y = R.t - 4 - h;
  }
  utip.style.left = g2(Math.max(4, x)) + 'px'; utip.style.top = g2(Math.max(4, y)) + 'px';
}
function utipShow() {
  if (!utipEl || !utipEl.isConnected) { utipHide(); return; }
  const t = utipEl.dataset.tip; if (!t) { utipHide(); return; }
  utip.textContent = t.toUpperCase(); showUI(utip, true); utipPlace();
}
document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse') return;
  let el = e.target.closest ? e.target.closest('[title],[data-tip]') : null;
  if (e.target === $('view')) el = null;
  if (el && el.hasAttribute('title')) { const t = el.getAttribute('title'); el.removeAttribute('title'); if (t) el.dataset.tip = t; }
  if (el && !el.dataset.tip) el = null;
  utipX = e.clientX; utipY = e.clientY;
  if (el === utipEl) return;
  utipHide(); utipEl = el;
  if (el) utipT = setTimeout(utipShow, 250);
});
document.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || !utipEl) return;
  utipX = e.clientX; utipY = e.clientY;
  if (shownUI(utip)) { if (utipEl.isConnected && utipEl.dataset.tip) { const t = utipEl.dataset.tip.toUpperCase(); if (utip.textContent !== t) utip.textContent = t; utipPlace(); } else utipHide(); }
});
document.addEventListener('pointerout', e => { if (!e.relatedTarget) utipHide(); });
document.addEventListener('pointerdown', utipHide, true);
document.addEventListener('wheel', utipHide, {passive: true, capture: true});
document.addEventListener('scroll', utipHide, true);

// ---------- pointer on the farm ----------
const cv = $('view'), tip = $('tip');
let drag = null, painted = new Set();
function buildingTip(b) {
  const d = BUILDINGS[b.kind];
  if (b.build) return `${d.label}: building, ${secs(b.build.need - b.build.t)} left`;
  if (b.rb) return `${d.label}: rebuilding, ${secs(b.rb.t)} left`;
  if (S.isStation(b)) return `${d.label}: ${b.recipe ? RECIPES[b.recipe].name.toLowerCase() : 'idle'}`;
  if (b.kind === 'board') return `${d.label}: ${s.orders.length} order${s.orders.length === 1 ? '' : 's'}`;
  if (b.kind === 'ring') return s.battle.run ? `${d.label}: a run is on` : `${d.label}: ready for a run`;
  if (b.kind === 'balloon') return s.trip ? `${d.label}: away, back in ${secs(EXPEDITIONS[s.trip.to].time - s.trip.t)}` : `${d.label}: ready for a trip`;
  if (d.store) return `${d.label}: ${S.storedCount(s)} stored`;
  if (b.kind === 'fishpond') return `${d.label}: fishing spot`;
  return d.label;
}
function tileInfo(tile, t) {
  if (!tile) return '';
  if (!t) {
    const [cx, cz] = S.chunkOf(tile.x, tile.z);
    if (tool !== 'land' || !S.buyableChunks(s).some(c => c[0] === cx && c[1] === cz)) return '';
    return `Land for sale: ${fmt(S.chunkCost(s).coins)} coins.`;
  }
  const bk = buildKind(tool), mb = movingB(tool);
  if (bk) { const g = snapTile(bk, t), why = S.placeProblem(s, bk, g.x, g.z, heldRot(tool)); return why ? placeText(bk, why) : `A free spot for the ${BUILDINGS[bk].label.toLowerCase()}`; }
  if (mb) { const why = S.moveProblem(s, mb, t.x, t.z, moveR); return why ? placeText(mb.kind, why) : `A free spot for the ${BUILDINGS[mb.kind].label.toLowerCase()}`; }
  const b = S.buildingAt(s, t.x, t.z);
  if (b) return buildingTip(b);
  if (t.n) return featText(t);
  if (t.road) return `Path: everyone walks ${ROAD.speed}x as fast here` + (tool === 'hoe' ? ' · no tilling under a path' : '');
  if (!t.soil && tool === 'road') return `Grass: a path costs ${ROAD.cost} coins a cell`;
  if (!t.soil && tool === 'flower') return `Grass: flowers cost ${FLOWER_COST} coins a cell`;
  if (!t.soil) return useKind(tool) === 'sapling' || tool === 'sapling' ? `Grass: a sapling grows into a tree here${s.items.sapling > 0 ? '' : ` (${SAPLING_COST} coins)`}` : tool && tool.startsWith('bush:') ? `Grass: a ${BUSHES[tool.slice(5)].name.toLowerCase()} for ${BUSH_PLANT} coins` : S.cropById[tool] && S.cropById[tool].orchard ? 'Grass: room for an orchard plant (2 by 2)'
    : tool === 'hoe' ? (S.canTill(s, t.x, t.z) ? `Grass: a plot costs ${S.hoeCost(s)} coins to till` : tillWhy(t)) : 'Grass: room for a plot';
  const p = S.plotAt(s, t.x, t.z) || t, c = p.crop;   // the plot's crop, sign and fertilizer live on its corner cell
  if (!c) return S.cropById[tool] ? `Empty plot: ready for ${S.cropById[tool].name}` : p.sign ? (S.canReplant(s) ? `Empty: ${S.cropById[p.sign].name} gets replanted here` : `Empty: replanting ${S.cropById[p.sign].name} needs a Seed Shed`) : 'Empty plot';
  const cr = S.cropById[c.id];
  const fert = p.fert > 0 ? ` · fertilized (${p.fert})` : '';
  if (cr.orchard) return c.g < 1 ? `${cr.name}: growing ${Math.round(c.g * 100)}% · no water needed` : S.cropRipe(c) ? `${cr.name}: fruit ripe! (${PLOT_YIELD} for ${cr.sell * PLOT_YIELD} coins)` : `${cr.name}: mature, feeds hives · fruit ${Math.round(c.f * 100)}%`;
  if (c.g >= 1) return `${cr.name}: ripe! (${PLOT_YIELD} for ${cr.sell * PLOT_YIELD} coins)`;
  return `${cr.name}: ${Math.round(c.g * 100)}% · ${c.wet > 0 ? 'watered' : 'needs water'}${fert}`;
}
// why the hoe can't make a plot on the 2x2 block holding this grass cell
function tillWhy(t) {
  const cells = S.plotCells(s, t.x, t.z);
  if (cells.some(c => !c)) return 'The land next to it is not bought yet';
  if (cells.some(c => c.soil)) return 'Part of a plot already';
  if (cells.some(c => c.b)) return 'A plot is 2×2 cells: a building is in the way';
  if (cells.some(c => c.road)) return 'A plot is 2×2 cells: a path is in the way';
  if (cells.some(c => c.n && c.n.k === 'bush')) return 'A plot is 2×2 cells: a bush is in the way';
  if (cells.some(c => c.n && c.n.k !== 'flower')) return 'A plot is 2×2 cells: a tree or rock is in the way';
  return 'Stone land can\'t be tilled';
}
const PLACE_TEXT = {locked: 'Not open yet: it needs a higher Farm level', land: 'This land is not bought yet', busy: 'Needs empty grass (no plot, path, building, bush or tree)', tree: 'Too close to a tree or rock',
  nosign: 'No Mastery sign to place: a plant needs 3 stars first', soil: 'A sprinkler needs a plot next to it', grid: 'A sprinkler takes one plot space: it goes on the plot grid'};
const placeText = (bk, why) => PLACE_TEXT[why] || 'Needs empty grass here';
function featText(t) {
  if (tool === 'clear' && (t.n.k === 'tree' || t.n.k === 'rock') && S.featStage(t.n) > 0) return `${t.n.k === 'tree' ? 'Tree' : 'Rock'}: clear it for ${CLEAR_COST[t.n.k]} coins`;
  const n = t.n, st = S.featStage(n), mark = n.mark ? ' · marked' : '';
  if (n.k === 'tree') return ['Tree stump', 'Sapling', 'Young tree', 'Tree'][S.treeStage(n)] + mark + (st >= 3 ? (n.mark ? ': workers will chop it' : ': ready for the axe') : ': growing');
  if (n.k === 'rock') return (st ? `Rock (${ITEMS[n.v] ? ITEMS[n.v].name.toLowerCase() : 'stone'})` : 'Rubble') + mark + (st ? (n.mark ? ': workers will mine it' : ': ready for the pickaxe') : ': a rock forms here again');
  if (n.k === 'bush') { const B = BUSHES[n.v]; return `${B.name}: ${n.g >= 1 ? (n.o ? 'something rare! ' : '') + 'ripe, foragers pick it' : 'growing'}${B.lvl > lv('foraging') ? ` (needs Foraging ${B.lvl})` : ''}`; }
  if (n.k === 'flower') return 'Wild flowers: bees love them';
  return FEATURES[n.k] ? FEATURES[n.k].name : '';
}
let warned = '';
const warnOnce = msg => { if (warned !== msg) { warned = msg; toast(msg); } };
let placedRun = null;   // buildings placed in this press, for one combined toast
function paintAt(e) {
  if (!tool || look()) return;
  const picked = view.pick(e.clientX, e.clientY).tile; if (!picked) return;
  const tile = snapTile((buildKind(tool) || (movingB(tool) || {}).kind), picked);
  const t = S.tileAt(s, tile.x, tile.z), bk = buildKind(tool);
  // seeds, clear, fertilizer and tonic act on a whole plot: once per plot in a drag, like one cell before (the hoe starts a new plot on each free cell)
  const po = plotTool(t) && S.plotAt(s, tile.x, tile.z), k = po ? 'p' + po.x + ',' + po.z : tile.x + ',' + tile.z; if (painted.has(k)) return; painted.add(k);
  const mb = movingB(tool);
  if (moveId(tool) != null) {   // putting a held building down
    if (painted.size > 1) return;
    if (!mb) { setTool(null); return; }
    const d = BUILDINGS[mb.kind], why = t ? S.moveProblem(s, mb, tile.x, tile.z, moveR) : 'land';
    if (!why && mb.x === tile.x && mb.z === tile.z && moveR === (mb.r || 0)) { setTool(null); selB = mb.id; infoKey = ''; renderInfo(); }
    else if (!why && S.moveBuilding(s, mb.id, tile.x, tile.z, moveR)) { toast(`${d.label} moved.`); A.ui('place'); setTool(null); selB = mb.id; infoKey = ''; renderInfo(); save(); }
    else { A.ui('deny'); toast(!t ? 'This land is not bought yet.' : placeText(mb.kind, why) + '.'); }
    return;
  }
  if (bk) {   // the tool stays in hand while another one can be built; a drag places 1x1 buildings on each new free tile
    const d = BUILDINGS[bk], small = d.fw === 1 && d.fd === 1;
    if (painted.size > 1 && !small) return;
    const r = heldRot(tool), why = S.placeProblem(s, bk, tile.x, tile.z, r);
    if (!why && S.placeBuilding(s, bk, tile.x, tile.z, false, r)) {
      placedRun = placedRun && placedRun.bk === bk ? placedRun : {bk, n: 0}; placedRun.n++;
      A.ui('place');
      const max = S.atBuildMax(s, bk), cost = S.buildCost(s, bk), poor = !S.canPay(s, cost);
      const done = placedRun.n === 1 ? `${d.label} placed. It builds itself in ${secs(s.buildings.at(-1).build ? s.buildings.at(-1).build.need : 0)}.` : `${placedRun.n} ${d.label}s placed.`;
      if (max || poor) { setTool(null); toast(done + ' ' + (max ? `${d.max} is the most you can build.` : missing(cost))); }
      else { toast(done); updateChip(); renderMenu(); }
    } else if (painted.size === 1) { A.ui('deny'); toast(!t ? 'This land is not bought yet.' : !S.canPay(s, S.buildCost(s, bk)) ? missing(S.buildCost(s, bk)) : placeText(bk, why) + '.'); }
    return;
  }
  if (tool === 'net') {
    if (painted.size > 1) return;
    const id = critterNear(e);
    if (!id) { warnOnce(S.crittersOf(s).length ? 'No critter within reach of the net.' : 'No critters around right now. They come and go while the game runs.'); return; }
    S.netCritter(s, id); const c = S.crittersOf(s).find(c => c.id === id);
    toast(`The farmer goes after the ${CRITTERS[c.k].name.toLowerCase()}...`, 2000); return;
  }
  if (!t) { warnOnce('This land is not bought yet.'); return; }
  if (tool === 'axe' || tool === 'pick') {
    const k = tool === 'axe' ? 'tree' : 'rock';
    if (!t.n || t.n.k !== k) { if (painted.size === 1) warnOnce(tool === 'axe' ? 'The axe marks trees.' : 'The pickaxe marks rocks.'); return; }
    if (painted.size === 1 || markOn === undefined) markOn = !t.n.mark;
    S.markTile(s, t, tool, markOn); return;
  }
  const uk = useKind(tool);
  if (uk) {
    const r = S.useItem(s, uk, t);
    if (r === 'none') { warnOnce(`No ${USES[uk].name.toLowerCase()} left.`); setTool(null); }
    else if (!r) warnOnce(uk === 'fertilizer' ? (t.soil ? 'This plot is already fertilized.' : 'Fertilizer goes on a plot.') : uk === 'tonic' ? 'Tonic works on a growing crop or a young tree.'
      : 'Saplings need empty grass, with no tree, rock or building right next to it.');
    else if (!s.items[uk]) setTool(null);
    return;
  }
  const r = S.paintTile(s, t, tool);
  if (tool === 'road') { if (r === 'poor') warnOnce('Not enough coins for a path.'); else if (!r && painted.size === 1 && !t.road) warnOnce(t.soil ? 'Paths don\'t go on plots: clear the plot first.' : 'Paths go on empty grass or stone.'); return; }
  if (tool === 'flower') { if (r === 'poor') warnOnce('Not enough coins for flowers.'); else if (!r && painted.size === 1) warnOnce('Flowers go on empty grass.'); return; }
  if (tool === 'sapling' || (tool && tool.startsWith('bush:'))) { if (r === 'poor') warnOnce('Not enough coins for that.'); else if (!r && painted.size === 1) warnOnce(tool === 'sapling' ? 'Saplings need empty grass, with no tree, rock or building right next to it.' : 'Bushes go on empty grass.'); return; }
  if (r === 'poor') warnOnce(tool === 'clear' ? 'Not enough coins to clear that.' : tool === 'hoe' ? 'Not enough coins to till.' : 'Not enough coins for that seed.');
  else if (!r && tool === 'hoe' && !t.soil && !t.b && painted.size === 1) warnOnce(tillWhy(t) + '.');
  else if (!r && tool === 'clear' && t.n && t.res) warnOnce('A pet is working on it.');
  else if (!r && S.cropById[tool] && S.cropById[tool].orchard) warnOnce(t.soil && !t.gr ? 'Orchard plants grow on free grass, not on a plot.' : 'An orchard plant needs a free 2 by 2 patch of grass.');
  else if (!r && S.cropById[tool] && S.cropById[tool].need && t.soil && !S.needMet(s, S.plotAt(s, t.x, t.z), S.cropById[tool])) warnOnce(NEEDS[S.cropById[tool].need].short + ': ' + NEEDS[S.cropById[tool].need].text);
  else if (!r && S.cropById[tool] && !t.soil && !t.b) warnOnce('Seeds need a plot. Use the hoe (Plant tab) on grass first.');
  if (r === true && S.cropById[tool] && s.tut < 2) { s.tut = 2; toast('Planted! Your farmer waters it and picks it when ripe: coins right away, and the crops go into storage.', 7500); }
}
// the critter under the pointer, or the nearest one within a cell of it (they are small)
function critterNear(e) {
  const {critter, pt} = view.pick(e.clientX, e.clientY); if (critter && S.crittersOf(s).some(c => c.id === critter)) return critter;
  if (!pt) return null;
  let best = null, bd = 1.1;
  for (const c of S.crittersOf(s)) { const p = view.critterAt(c.id) || c, d = Math.hypot(p.x - pt.x, p.z - pt.z); if (d < bd) { bd = d; best = c.id; } }
  return best;
}
cv.addEventListener('contextmenu', e => e.preventDefault());
// Mouse: left-drag pans (or paints, with a tool picked; hold Shift to pan anyway). Right-drag turns and tilts.
// Touch: one finger pans, or uses the tool in your hand; two fingers pinch to zoom, move together to pan and twist
// to turn (only once the twist is clearly meant, so a zoom doesn't wobble the view). Two fingers sliding straight
// up or down together, without pinching, tilt the view instead (like a map app). With a tool, the tool waits
// until the finger moves or lifts, so the first finger of a pinch never plants or builds anything. A building
// follows the finger and is placed where it lifts. A tap shows what is under it (there's no hover on a phone).
const pts = new Map(); let pinch = null, tipT = 0;
const TAP_PX = {mouse: 6, touch: 14};   // how far a press may wander and still count as a click / tap
const pinchInfo = () => { const [a, b] = [...pts.values()]; return {d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}; };
const isTap = d => d && d.far < (d.touch ? TAP_PX.touch : TAP_PX.mouse);
// the cell under a finger: highlight it (and the building in your hand) while the finger is down
function aimAt(e) { const {tile, building} = view.pick(e.clientX, e.clientY); hoverCell(tile, building); }
cv.addEventListener('pointerdown', e => {
  if (!view) return;
  cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (pts.size === 2) {   // a second finger: pinch. What the first finger was about to do is dropped.
    if (drag && drag.mode === 'pan') view.endDrag();
    drag = null; pinch = {...pinchInfo(), turn: 0, turning: false, mx: 0, my: 0, zoom: 0, tilt: null}; view.startDrag();
    view.setCursor(null); if (!ghostKind(tool)) view.setGhost(null); hideTip(); return;
  }
  if (pts.size > 2) return;
  const touch = e.pointerType !== 'mouse';
  const {agent, building} = view.pick(e.clientX, e.clientY);
  const mode = e.button === 2 ? 'orbit' : (e.button === 1 || e.shiftKey || idle() || tool === 'land') ? 'pan' : 'paint';
  drag = {x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, far: 0, mode, agent, building, touch, wait: touch && mode === 'paint'};
  painted = new Set(); placedRun = null; warned = ''; hideTip();
  cv.classList.toggle('drag', mode !== 'paint');
  if (mode === 'pan') view.startDrag();
  if (mode === 'paint') { if (drag.wait) aimAt(e); else { minimizeSeed(); paintAt(e); } }
});
// a world click with a seed in hand folds the Plant drawer away (the crop stays held, its slim panel shows); the Plant tab brings it back
function minimizeSeed() { if (menuOpen && tab === 'crops' && S.cropById[tool]) openMenu(false); }
cv.addEventListener('pointermove', e => {
  if (!view) return;
  if (pts.has(e.pointerId)) pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (pinch && pts.size === 2) {
    const p = pinchInfo(); let da = p.a - pinch.a; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
    const dx = p.x - pinch.x, dy = p.y - pinch.y, f = pinch.d / Math.max(1, p.d);
    pinch.turn += da; pinch.mx += dx; pinch.my += dy; pinch.zoom += Math.log(f);
    if (pinch.tilt === null && Math.hypot(pinch.mx, pinch.my) > 24)   // decide once: tilt, or the usual pinch/pan/twist
      pinch.tilt = Math.abs(pinch.my) > 2 * Math.abs(pinch.mx) && Math.abs(pinch.zoom) < 0.12 && Math.abs(pinch.turn) < 0.1;
    if (pinch.tilt) view.orbit(0, dy);
    else {
      if (!pinch.turning && Math.abs(pinch.turn) > 0.2) pinch.turning = true;   // about 11 degrees
      view.zoomBy(f); if (pinch.turning) view.orbit(-da * 180 / Math.PI / 0.35, 0); view.pan(dx, dy);
    }
    Object.assign(pinch, p); return;
  }
  if (drag) {
    if (!pts.has(e.pointerId) && e.pointerType !== 'mouse') return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    drag.far = Math.max(drag.far, Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0));
    if (drag.mode === 'orbit') view.orbit(dx, dy); else if (drag.mode === 'pan') view.pan(dx, dy);
    else if (drag.wait) {   // touch with a tool: a building or the net waits for the lift; other tools start painting
      aimAt(e);
      if (drag.far >= TAP_PX.touch && !buildKind(tool) && tool !== 'net') { drag.wait = false; minimizeSeed(); paintAt({clientX: drag.x0, clientY: drag.y0}); paintAt(e); }
      return;
    } else paintAt(e);
    showUI(tip, false); view.setCursor(null); return;
  }
  if (e.pointerType === 'touch') return;   // a mouse or a hovering pen shows hover tips
  const {tile, building} = view.pick(e.clientX, e.clientY);
  hoverCell(tile, building);
  if (!look()) { showUI(tip, false); return; }   // popup text comes only from the magnifier
  const text = say(tipText(e));
  if (text) tip.textContent = text; showUI(tip, !!text);
  tip.style.left = g2(Math.min(scrW() - tip.offsetWidth - 8, e.clientX / uiZ() + 14)) + 'px'; tip.style.top = g2(e.clientY / uiZ() - 34) + 'px';   // whole UI pixels
});
// what's under the pointer, in words
function tipText(e) {
  const {tile, agent, building, critter} = view.pick(e.clientX, e.clientY), t = tile && S.tileAt(s, tile.x, tile.z);
  const cr = critter ? S.crittersOf(s).find(c => c.id === critter) : tool === 'net' || coarse ? S.crittersOf(s).find(c => c.id === critterNear(e)) : null;
  if (cr) { const C = CRITTERS[cr.k]; return s._net === cr.id ? `${C.name}: the farmer is on the way` : tool === 'net' ? `${C.name}: the farmer can net it` : `${C.name} · flutters about the farm`; }
  if (agent) { const a = s.agents.find(a => a.id === agent); if (a) return a.kind === 'farmer' ? 'You, the farmer' : `${a.name} the ${PETS[a.kind].name.toLowerCase()} · ${statusOf(a)}`; }
  if (building && idle()) { const b = s.buildings.find(b => b.id === building); if (b) return buildingTip(b); }
  return tileInfo(tile, t);
}
// touch: a tap shows what's under the finger for a moment, above the finger so it isn't hidden
function tapTip(e) {
  const text = say(tipText(e)); if (!text) return;
  const {tile, building} = view.pick(e.clientX, e.clientY); hoverCell(tile, building);
  tip.textContent = text; showUI(tip, true); tip.style.whiteSpace = 'normal'; tip.style.maxWidth = (scrW() - 16) + 'px';
  tip.style.left = g2(Math.max(8, Math.min(scrW() - tip.offsetWidth - 8, e.clientX / uiZ() - tip.offsetWidth / 2))) + 'px';
  tip.style.top = g2(Math.max(8, e.clientY / uiZ() - tip.offsetHeight - 44)) + 'px';
  clearTimeout(tipT); tipT = setTimeout(hideTip, 2600);
}
function hideTip() { clearTimeout(tipT); showUI(tip, false); tip.style.whiteSpace = ''; tip.style.maxWidth = ''; if (view && idle()) view.setCursor(null); }
cv.addEventListener('pointerleave', e => { if (e.pointerType === 'touch') return; showUI(tip, false); if (view) { view.setCursor(null); view.setGhost(null); view.highlightSale(null); hoverRange = null; syncRange(); } });
// what the cell under the pointer would do with what's in your hand
function hoverCell(tile, building) {   // (a building that sits on the plot grid snaps to it: snapTile)
  lastHover = {tile, building};
  const t = tile && S.tileAt(s, tile.x, tile.z), bk = buildKind(tool);
  { const gk = ghostKind(tool); hoverRange = gk && tile ? rangeFor(gk, tile.x, tile.z, heldRot(tool)) : null; syncRange(); }
  const [cx, cz] = tile ? S.chunkOf(tile.x, tile.z) : [null, null];
  const sale = tile && !t && tool === 'land' && S.buyableChunks(s).some(c => c[0] === cx && c[1] === cz);
  view.highlightSale(sale ? cx : null, sale ? cz : null);
  if (bk) { const r = heldRot(tool), [fw, fd] = S.footprint(bk, r), g = snapTile(bk, tile), ok = !!g && S.canPlace(s, bk, g.x, g.z, r); view.setGhost(bk, g, ok, r); view.setCursor(g, ok, fw, fd); return; }
  const mb = movingB(tool);
  if (mb) { const [fw, fd] = S.footprint(mb.kind, moveR), g = snapTile(mb.kind, tile), ok = !!g && !S.moveProblem(s, mb, g.x, g.z, moveR); view.setGhost(mb.kind, g, ok, moveR); view.setCursor(g, ok, fw, fd); return; }
  view.setGhost(null);
  if (idle() && building) { const b = s.buildings.find(b => b.id === building); if (b) { view.setCursor({x: b.x, z: b.z}, true, b.fw, b.fd); return; } }
  if (!t || tool === 'land') { view.setCursor(null); return; }
  const uk = useKind(tool), p = S.plotAt(s, t.x, t.z), oc = S.cropById[tool] && S.cropById[tool].orchard;
  const empty = !t.soil && !t.b && !t.n && !t.road;
  const ok = idle() ? true : tool === 'hoe' ? S.canTill(s, t.x, t.z) : tool === 'road' ? empty : tool === 'clear' ? !!p || !!t.road || !!t.n
    : tool === 'axe' ? !!t.n && t.n.k === 'tree' : tool === 'pick' ? !!t.n && t.n.k === 'rock'
    : uk === 'fertilizer' ? !!p && !(p.fert >= USES.fertilizer.fert) : uk === 'tonic' ? !!(p && p.crop && p.crop.g < 1) || !!(t.n && t.n.k === 'tree' && t.n.g < 1)
    : uk === 'sapling' || tool === 'sapling' || (tool && tool.startsWith('bush:')) || tool === 'flower' ? empty : tool === 'net' ? true : oc ? orchardRoom(t) : !!p && !p.crop;
  // a plot tool (or no tool over soil) outlines the whole 2x2 plot the click would act on; the hoe and an orchard plant over grass
  // outline the new 2x2 patch with the hovered cell as its north-west corner
  if (p && (plotTool(t) || idle())) view.setCursor({x: p.x, z: p.z}, ok, 2, 2);
  else if (!t.soil && (tool === 'hoe' || oc)) view.setCursor({x: t.x, z: t.z}, ok, 2, 2);
  else view.setCursor(tool ? tile : null, ok);
}
// an orchard plant stands on a free 2x2 of grass (no plot under it), the hovered cell is its north-west corner
const orchardRoom = t => S.plotCells(s, t.x, t.z).every(c => c && !c.soil && !c.b && !c.n && !c.road);
// tools that act on the plot holding the cell: the hoe and seeds always, clear, fertilizer and tonic on soil
const plotTool = t => tool === 'hoe' || !!S.cropById[tool] || (!!t && t.soil && (tool === 'clear' || useKind(tool) === 'fertilizer' || useKind(tool) === 'tonic'));
function endPointer(e) {
  if (!view) return;
  const was = pts.delete(e.pointerId);
  if (pinch && pts.size === 2) { Object.assign(pinch, pinchInfo(), {turn: 0, mx: 0, my: 0, zoom: 0}); return; }   // 3 fingers back to 2: measure afresh
  if (pinch && pts.size < 2) {   // a pinch ends: a finger still down carries on as a one-finger pan
    pinch = null; view.endDrag(); view.setGhost(null);
    if (pts.size === 1) { const [q] = pts.values(); drag = {x: q.x, y: q.y, x0: q.x, y0: q.y, far: 99, mode: 'pan', touch: true}; view.startDrag(); cv.classList.add('drag'); }
    return;
  }
  if (!drag || (!was && e.pointerType !== 'mouse') || pts.size) return;
  if (drag.mode === 'pan') view.endDrag();
  if (e.type === 'pointercancel') {   // the system took the touch (edge swipe, palm): tidy up, do nothing
    view.setCursor(null); view.setGhost(null); drag = null; cv.classList.remove('drag'); return;
  }
  const tap = isTap(drag);
  if (tap && e.button === 2 && moveId(tool) != null) { setTool(null); A.ui('click'); }   // right-click puts a held building back
  else if (drag.wait) {   // touch with a tool, never started painting: it acts where the finger lifts
    if (tap || ghostKind(tool)) { if (tap) minimizeSeed(); paintAt(e); }
    view.setCursor(null); view.setGhost(null);
  } else if (drag.touch && drag.mode === 'paint') view.setCursor(null);
  if (tap && drag.agent) {
    const a = s.agents.find(a => a.id === drag.agent);
    if (a) { selected = a.id; selB = null; selP = null; A.ui('select'); infoKey = ''; renderInfo(); }
    else if (drag.touch && look()) tapTip(e);
  } else if (tap && drag.building && idle() && e.button === 0) {
    if (menuOpen) openMenu(false);
    selB = drag.building; selected = null; A.ui('select'); infoKey = ''; renderInfo();
  } else if (tap && idle() && e.button === 0 && !drag.agent && plotTap(e)) {
    // a planted plot was tapped: its plant panel is open
  } else if (tap && drag.touch && idle()) { if (look()) tapTip(e); if (selB || selP || selected) { selB = null; selP = null; selected = null; infoKey = ''; renderInfo(); } }
  else if (tap && idle() && e.button === 0 && (selB || selP || selected)) { selB = null; selP = null; selected = null; infoKey = ''; renderInfo(); }
  else if (tap && tool === 'land' && e.button === 0) {
    // with the land tool, a click on land for sale buys it
    const {tile} = view.pick(e.clientX, e.clientY);
    if (tile && !S.tileAt(s, tile.x, tile.z)) {
      const [cx, cz] = S.chunkOf(tile.x, tile.z);
      if (S.buyableChunks(s).some(c => c[0] === cx && c[1] === cz)) {
        if (S.buyChunk(s, cx, cz)) {
          toast('New land! Till it with the hoe and plant.', 6000);
          view.redrawGround(s); view.landRise(s, cx, cz, A.fx); setTool(null); showUI(tip, false);
        } else toast(`This land costs ${fmt(S.chunkCost(s).coins)} coins.`);
      }
    }
  }
  drag = null; cv.classList.remove('drag'); save();
}
cv.addEventListener('pointerup', endPointer); cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('wheel', e => {
  e.preventDefault(); if (!view) return;
  if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) view.pan(-e.deltaX, 0);
  else view.zoomBy(Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
}, {passive: false});
// the page itself never zooms (Binaya, 2026-11-27): a touchpad pinch or Ctrl+wheel over the HUD and panels, Safari's pinch gesture,
// and a two-finger pinch outside the play area are stopped; the play area zooms the camera instead (above)
addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, {passive: false});
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) addEventListener(g, e => e.preventDefault(), {passive: false});
addEventListener('touchmove', e => { if (e.touches.length > 1 && e.target !== cv) e.preventDefault(); }, {passive: false});
const heldKeys = new Set();   // movement keys now down; view.keys[w/a/s/d] is on while any key bound to that direction is held
const moveOn = id => kbNow[id].some(k => k && heldKeys.has(k));
addEventListener('keydown', e => {
  if (kbWait || !view || e.target.closest('input,textarea') || (RUI && RUI.on) || (GUI && GUI.on)) return;
  if (e.key === 'Escape' && LM.on) { e.preventDefault(); e.stopPropagation(); LM.close(); return; }
  if (e.key === 'Escape' && shownUI($('wnew'))) { e.preventDefault(); e.stopPropagation(); closeLog(); return; }
  if (titled) { if (e.key === 'Escape' && !menuOpen && $('tCard').classList.contains('pick')) setPick(false); if (e.key !== 'Escape') return; }
  const k = e.key.toLowerCase(), act = keyMap.get(k);
  if (KEY_DIR[act]) { heldKeys.add(k); view.keys[KEY_DIR[act]] = true; e.preventDefault(); }
  if (e.key === 'Escape') { if (tool) setTool(null); else if (shownUI($('tasks'))) { tasksPop = false; pref.set('tasks', ''); infoKey = ''; renderInfo(); } else if (selB || selP || (selected && !menuOpen)) { selB = null; selP = null; selected = null; infoKey = ''; renderInfo(); } else if (menuOpen) openMenu(false); }
  if (act === 'menu') openMenu(!menuOpen);
  if (act === 'map' && S.isUnlocked(s, 'build:land')) { if (!LM.on) openMenu(false); LM.toggle(); }
  if (act === 'rotate') { if (ghostKind(tool)) rotateHeld(); else view.reset(); }
  if (act === 'zin') view.zoomBy(0.85);
  if (act === 'zout') view.zoomBy(1 / 0.85);
  if (KEY_TOOL.includes(act) && (act === 'hoe' || act === 'look' || S.toolUnlocked(s, act))) setTool(tool === act ? null : act);
  const n = +e.key; if (n >= 1 && n <= 9) { const ids = [...CROPS.filter(c => s.crops.includes(c.id)).map(c => c.id), ...(S.toolUnlocked(s, 'clear') ? ['clear'] : [])]; if (n - 1 < ids.length) setTool(ids[n - 1]); }
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); heldKeys.delete(k); if (view) for (const d in KEY_DIR) view.keys[KEY_DIR[d]] = moveOn(d); });
addEventListener('blur', () => { heldKeys.clear(); kbStop(); if (view) for (const k in view.keys) view.keys[k] = false; });

// ---------- arcade cabinet (the run engine and games live in arcade*.js and run inside S.step; arcade-ui.js is the overlay) ----------
const arcUI = initArcadeUI({$, S, A, toast, fmt, say, BUILDINGS, get s() { return s; }, readOnly: () => readOnly, save: () => save(),
  onOpen: () => { if (menuOpen) openMenu(false); menuKey = ''; infoKey = ''; }, onClose: () => { menuKey = ''; infoKey = ''; }});
const arcEvent = e => { arcUI.event(e); menuKey = ''; infoKey = ''; };

// ---------- time: progress only while the game runs ----------
// Each tick catches up the real time since the last one. A gap longer than MAX_GAP (computer asleep, tab frozen or
// discarded) doesn't count. While visible the catch-up is spread over frames so the page never stalls; while hidden
// it runs in coarser 0.5 s steps. Loading a save never adds time.
let lastSim = Date.now(), owed = 0;
function simTick(maxSteps) {
  if (!s || !active) { lastSim = Date.now(); return; }
  const now = Date.now(); let gap = (now - lastSim) / 1000; lastSim = now;
  if (!(gap >= 0) || gap > MAX_GAP) gap = 0;
  owed = Math.min(MAX_GAP, owed + gap);
  const h = document.hidden ? 0.5 : 0.1;
  for (let n = 0; owed > 1e-4 && n < maxSteps; n++) { const d = Math.min(h, owed); S.step(s, d); owed -= d; }
  if (document.hidden) { handleEvents(); A.onEvents(s.events); s.events.length = 0; }   // nothing draws them while hidden
}
// events the UI cares about (the view draws the rest)
function handleEvents() {
  for (const e of s.events) {
    if (e.type === 'built') { const d = BUILDINGS[e.kind]; toast(`${d.label} is built!`, 3500, 1); menuKey = ''; infoKey = ''; }
    else if (e.type === 'level' && !e.skill) { toast(`${e.name} is fight level ${e.level}!`, 4000, 1); menuKey = ''; infoKey = ''; }   // a pet's level from a Sky Route run
    else if (e.type === 'heat') { toast(`${ROUTES[e.route] ? ROUTES[e.route].name : 'Route'}: Heat ${e.heat} is open.`, 6000, 2); menuKey = ''; infoKey = ''; }
    else if (e.type === 'badge') { toast(`${e.name} earned! ${RUI_BADGE(e.id)}`, 7000, 2); menuKey = ''; infoKey = ''; }
    else if (e.type === 'voyage') { menuKey = ''; infoKey = ''; }
    else if (e.type === 'ribbonBuy') { toast(`${RIBBON_STALL[e.id] ? RIBBON_STALL[e.id].name : 'Item'} bought.`); menuKey = ''; infoKey = ''; }
    else if (e.type === 'level') {
      const news = unlocksOf(e.skill).filter(u => u[0] === e.lv).map(u => u[3]);
      const fl = e.fl ? farmUnlocks().filter(u => u[0] === e.fl).map(u => u[2]) : [];
      toast(`${SKILLS[e.skill].name} level ${e.lv}!${news.length ? ' ' + news.join('. ') + '.' : ''}${e.fl ? ` Farm level ${e.fl}!${fl.length ? ' ' + fl.join('. ') + '.' : ''}` : ''}`, 6000, 2); menuKey = ''; infoKey = '';
    } else if (e.type === 'hatch' || e.type === 'release') { menuKey = ''; infoKey = ''; }
    else if (e.type === 'tool') { toast(`New tool: ${RECIPES[e.tool + e.tier] ? RECIPES[e.tool + e.tier].name : TIERS[e.tier] + ' ' + e.tool}! ${TOOLS[e.tool].about}`, 6000, 2); menuKey = ''; infoKey = ''; }
    else if (e.type === 'order') { menuKey = ''; infoKey = ''; if (e.done) toast(`Order done: ${ITEMS[e.done] ? ITEMS[e.done].name.toLowerCase() : 'delivered'}!`, 3000, 1); }
    else if (e.type === 'trip') {
      menuKey = ''; infoKey = '';
      if (e.go) toast('Up and away! The trip only moves on while the game is open.', 4000, 1);
      else {
        const got = Object.entries(e.loot || {}).map(([id, n]) => id === 'coins' ? n + ' coins' : id.startsWith('seed:') ? 'RARE SEED: ' + S.cropById[id.slice(5)].name : id.startsWith('egg:') ? PETS[id.slice(4)].name + ' egg' : ITEMS[id].name.toLowerCase() + ' x' + n);
        toast(`The balloon is back from the ${EXPEDITIONS[e.to].name.toLowerCase()}: ${got.join(', ') || 'nothing this time'}.`, 9000, 2);
      }
    }
    else if (e.type === 'star') { toast(`${S.cropById[e.id].name}: Mastery star ${e.n}!`, 3500, 1); menuKey = ''; infoKey = ''; }
    else if (e.type === 'mark') { toast(`${e.n} Mastery stars: ${e.text}!`, 5000, 2); menuKey = ''; infoKey = ''; }
    else if (e.type === 'wagon' || e.type === 'wsup' || e.type === 'contract') { menuKey = ''; infoKey = ''; }
    else if (e.type === 'arcade') arcEvent(e);
    else if (e.type === 'new') { const en = logEntry(e.id); if (en) toast(`${en.kind === 'critter' ? 'New critter' : en.kind === 'pet' ? 'New pet' : 'New find'}: ${en.name}!`, 3000, 0); }
  }
}
addEventListener('pagehide', () => save());
document.addEventListener('visibilitychange', () => { A.setHidden(document.hidden); if (document.hidden) save(); });
document.addEventListener('freeze', () => save());
document.addEventListener('resume', () => { lastSim = Date.now(); });   // frozen time doesn't count
addEventListener('pageshow', e => { if (e.persisted) lastSim = Date.now(); });

// ---------- tutorial: a yellow arrow points at the next thing to click ----------
function tutTarget() {
  if (!s || s.tut >= 2 || titled || shownUI($('help'))) return null;   // wait until the welcome card is closed
  if (S.cropById[tool]) {
    const t = S.plots(s).find(t => !t.crop); if (!t) return null;
    const p = view.project(t.x + 1, 0.1, t.z + 1); return {x: p.x, y: p.y, text: 'EMPTY PLOT'};
  }
  if (menuOpen && tab === 'crops' && (dtabSel.crops || 'seeds') !== 'seeds' && !document.querySelector('[data-slot="crop:turnip"]')) { dtabSet('crops', 'seeds'); renderMenu(); }   // the first seed card lives in the SEEDS tab: switch to it
  const [el, text] = !menuOpen ? [document.querySelector('.tab[data-tab="crops"]'), 'PLANT'] : tab !== 'crops' ? [document.querySelector('.tab[data-tab="crops"]'), 'PLANT']
    : [document.querySelector('[data-slot="crop:turnip"]'), 'REDCAP, FREE'];
  if (!el) return null;
  const r = el.getBoundingClientRect(), k = (window.rectZ || 1) / uiZ();   // updateTutorial divides by uiZ
  return {x: (r.left + r.width / 2) / k, y: (r.top + 2) / k, text};
}
function updateTutorial() {
  const el = $('tut'), t = tutTarget();
  if (!t) { showUI(el, false); return; }
  t.x /= uiZ(); t.y /= uiZ();   // real screen px -> CSS px of the zoomed page
  showUI(el, true); el.style.left = g2(t.x) + 'px'; el.style.top = g2(t.y) + 'px';   // whole UI pixels
  const lab = $('tutText'), text = say(t.text); if (lab.textContent !== text) lab.textContent = text;
  // the arrow + label column is centred on the point by a measured, snapped left (no translateX(-50%))
  const inn = el.firstElementChild; inn.style.left = -g2(inn.offsetWidth / 2) + 'px';
  // keep the label on screen; the arrow still points at the target
  const w = lab.offsetWidth, cx = Math.max(w / 2 + 8, Math.min(scrW() - w / 2 - 8, t.x));
  lab.style.transform = `translateX(${g2(cx - t.x)}px)`;
}

// the clock under the version: day number and time of day; the desk behind the island darkens at night too
function updateClock() {
  const night = isNight(s.time), k = dayPart() + nightLook + night; if (updateClock.k === k) return; updateClock.k = k;
  $('clock').textContent = dayPart().toUpperCase();
  if (updateClock.n !== night) { updateClock.n = night; A.setNight(night); }
}
// One frame of work. The real loop calls tick() and the sim catches up on real time inside it; test mode calls tick(dt)
// and the sim moves exactly dt (draw = false skips only the GPU draw, never the scene update).
function tick(dt, draw = true, frameDt = 0) {
  if (dt === undefined) simTick(40);   // up to 4 s of game per frame, so a catch-up never freezes the page
  else { vclock += dt; if (s && active) S.step(s, dt); testTimers(dt, draw); }
  updateTutorial(); updateWallet(); updateGoal(); updateClock(); updateLevelUp(); updateTabs();
  handleEvents(); A.onEvents(s.events);
  if (arcUI.on && draw) arcUI.frame(dt === undefined ? frameDt : dt);   // the cabinet runs on the game loop's snapped frame dt (one clock)
  const vdt = dt === undefined ? frameDt : Math.min(0.1, dt), bt = window.__pp && window.__pp.bt;
  if (bt && bt.on) bt.frame(vdt, draw);   // a battle (js/battle-ui.js, dev-only for now) is drawn INSTEAD of the farm: the farm draws nothing extra
  else { syncAreas(); view.setCine(TEST && !cineForce ? null : titled ? 'title' : cinePref ? 'play' : null); const wd = draw && !(RUI && RUI.on) && !(GUI && GUI.on) && (dt !== undefined || arcUI.worldFrame()); view.render(s, selected, wd, vdt); if (wd && dt === undefined) arcUI.snapWorld(); }   // the Sky Route map covers the farm: nothing is drawn under it; the cabinet takes one picture of the farm and then the farm is not drawn while it is open (js/arcade-ui.js, arcFx)
}
// the view moves by the frame's own time (rAF timestamp snapped to the display refresh), so a pan glides evenly
const frameClock = createFrameClock({maxDt: 0.1});
// The fps cap (whole display refreshes per drawn frame: Low 30, Medium 60, High the display) and Auto's step-down watch. A hidden tab draws nothing;
// a farm paused by another tab redraws once a second. Time that a skipped frame did not simulate is added to the next drawn frame, so motion stays even.
let capAcc = 0, pausedDrawT = -1e9;
const gfxMon = {   // Auto: when the median gap between drawn frames is over 1.5 targets for 3 windows of 2 s in a row, drop one tier (never back up)
  from: 0, t0: 0, last: 0, gaps: [], bad: 0,
  reset() { this.from = 0; this.t0 = 0; this.last = 0; this.gaps.length = 0; this.bad = 0; },
  drew(t, n, rf) {
    const gap = t - this.last; this.last = t;
    if (!this.from) this.from = t;
    const busy = document.hidden || !active || arcUI.on || (RUI && RUI.on) || (GUI && GUI.on) || (window.__pp && window.__pp.bt && window.__pp.bt.on);   // only the farm's own frames count
    if (busy || t - this.from < 4000 || gap > 500) { this.gaps.length = 0; this.t0 = 0; return; }   // not the farm, shaders still settling, or a stall (a dialog, a focus change)
    if (!this.t0) { this.t0 = t; return; }
    this.gaps.push(gap / (n * rf * 1000));
    if (t - this.t0 < 2000) return;
    const g = this.gaps.sort((a, b) => a - b), med = g[g.length >> 1]; g.length = 0; this.t0 = t;
    this.bad = med > 1.5 ? this.bad + 1 : 0;
    if (this.bad >= 3 && view.gfx.pref === 'auto') { const to = view.stepDown(); this.reset(); if (to) { ls.set('bramble.gfx.auto', to); menuKey = ''; } }
  },
};
document.addEventListener('visibilitychange', () => gfxMon.reset());
function frame(t) {
  const dt = frameClock.tick(t), cap = view.gfxCap, rf = frameClock.refresh, n = cap ? Math.max(1, Math.round(1 / (rf * cap))) : 1;
  capAcc += dt;
  if (capAcc >= (n - 0.5) * rf && !document.hidden) {
    const d = capAcc; capAcc = 0;
    const live = active || t - pausedDrawT >= 1000; if (!active && live) pausedDrawT = t;
    tick(undefined, live, d); gfxMon.drew(t, n, rf);
  }
  requestAnimationFrame(frame);
}
// test mode: the timers the real game runs with setInterval, on the virtual clock
let goalT = 0, uiT = 0;
function refreshUI() { if (RUI) RUI.chip(); renderMenu(); renderInfo(); updateChip(); syncSell(); syncPetStats(); syncPetTable(); syncPetTasks(); gridMore(); }
function testTimers(dt, last) {
  if ((goalT += dt) >= 1) { goalT = 0; payGoals(); }
  if ((uiT += dt) >= 0.2 || last) { uiT = 0; refreshUI(); }
}

$('ver').textContent = VER_LABEL;
Promise.all([loadSheets([...SHEETS, 'battleui8', 'battle16', 'battle32']), document.fonts.load('16px Bramble').catch(() => {}), document.fonts.load('16px "Bramble Small"').catch(() => {}), curId != null ? probe(curId) : new Set(), prepareSlot()]).then(([, , , open]) => {
  addSheet('ui8', uiSheet());
  if (curId != null && open.has(curId)) pause();
  s = load(); lastSim = Date.now(); owed = 0;
  RUI = initRouteUI({S, A, toast, secs, itemIco, itemName: id => ITEMS[id] ? ITEMS[id].name : id, save: () => save(), refresh() { menuKey = ''; infoKey = ''; },
    get s() { return s; }, get view() { return view; }});
  if (lostSlot) { saveBlocked = true; banner('This farm could not be read from the browser storage. Reload the page to try again. Until then nothing here is saved.'); }
  if (!agentPage && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // ask the browser not to clear the saved farms
  if (s.notice && s.notice.ring) { const r = s.notice.ring; delete s.notice.ring; toast(r === 'built' ? 'Sky Route runs now start at the Battle Ring. A free one stands near the balloon.' : `Sky Route runs now start at the Battle Ring. You got ${fmt(r)} coins to build one.`, 9000, 3); save(true); }
  if (s.notice && s.notice.dockRefund) { const n = s.notice.dockRefund; delete s.notice.dockRefund; toast(`Docks are now Fishing ponds: your ${n} coins for the docks were refunded.`, 7000, 3); save(true); }   // pri 3: shown first, milestones wait their turn
  view = createView(cv);
  { const q = GFX_PICKS.includes(gfxQuery) && gfxQuery !== 'auto' ? gfxQuery : null, c = ls.get('bramble.gfx.auto'); view.setGfx(q || (TEST && gfxPref() === 'auto' ? 'high' : gfxPref()), q || TEST ? 'high' : c || 'high'); }   // tests draw the same on every machine: High unless ?gfx= says otherwise
  for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, () => view.cineTouch(), {capture: true, passive: true});   // any input (the farm, a panel, a key, the wheel) pauses the cinematic orbit and restarts its wait
  addEventListener('resize', onResize); new ResizeObserver(onResize).observe(cv);
  onResize(); view.redrawGround(s, true);
  buildTabs(); setTool(null); openMenu(false);
  // sound starts on the first click, tap or key (browsers block it before); ?mute never starts it, so tests stay silent
  if (!new URLSearchParams(location.search).has('mute')) { const go = () => { removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); A.init(); }; addEventListener('pointerdown', go, true); addEventListener('keydown', go, true); }
  window.__pp = {get s() { return s; }, view, rt: RUI, lm: () => LM, guideOpen, get guide() { return GUI; }, guideFor, V, openMenu, dtab(d, v) { dtabSet(d, v); renderMenu(); }, setTool, get tool() { return tool; }, save, S, selB(id) { selB = id; infoKey = ''; renderInfo(); }, selA(id) { selected = id; selB = null; selP = null; infoKey = ''; renderInfo(); },
    cine(on) { cineForce = !!on; cinePref = !!on; return {title: titled, pref: cinePref}; },   // dev: switch the cinematic orbit on (also lets it run in a ?test page)
    get titled() { return titled; }, beginPlay,
    replace(txt) { saveBlocked = true; ls.set(KEY, txt); location.reload(); }};   // dev: load another save
  // agent dev API (js/dev.js, no UI): only with ?dev in the address, never for players
  if (new URLSearchParams(location.search).has('dev')) import('./dev.js').then(m => m.startDev(window.__pp)).catch(e => console.warn('dev tools:', e));
  view.setNight(nightLook);
  if (TEST) {   // no timers, no frame loop: tests call __pp.step()
    window.__pp.step = (frames = 1, dt = 1 / 60) => { for (let i = 1; i <= frames; i++) tick(dt, i === frames); };   // only the last frame is drawn
    window.__pp.test = true; tick(0);
    return;
  }
  setInterval(() => simTick(document.hidden ? 1e4 : 40), 100);
  setInterval(payGoals, 1000);
  setInterval(() => { if (!(s._iso && !s._iso.has("autosave"))) save(); }, 5000); setInterval(backup, 5 * 60000); setInterval(refreshUI, 200);
  requestAnimationFrame(frame);
}).catch(err => { $('err').textContent = 'Could not load the game: ' + err; $('err').style.display = 'block'; console.error(err); });
