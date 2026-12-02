// Wires the model, the view and the UI together. The sim runs while the game is open (in front or in a background
// tab), never while it is closed. The UI copies the layout of Rusty's Retirement: a 3D farm diorama on the "desktop", a
// blue wallet bar, a right-docked menu with a stamped tab column, a vertical tab label, a grid of slots and a dark INFO panel.
import {SHEETS, CROPS, ORCHARD, FISH, PETS, ICON, produceArt, EGG_COL, BUILDINGS, BUILD_ORDER, UPGRADES, FOOD_PRICE, WET_FOR,
  MAX_GAP, ITEMS, SKILLS, SKILL_ORDER, PERKS, RECIPES, WORKS, WORK_LABELS, SUB_LABELS, FARMER,LANDS, NEEDS, QUARRY, SAPLING_COST, BUSH_PLANT, TOOLS, TOOL_ORDER, TIERS, toolArt, USES, ITEM_DESC, EXPEDITIONS,
  EXPEDITION_ORDER, MAX_CREW, PET_LV, recipesFor, ORES, BUSHES, FEATURES, CRITTERS, CRITTER_ORDER, DECOR_ORDER, BUILD_TABS, buildCat, ITEM_TABS, itemTab, CHARM, HIVE, FLOWER_COST,
  NET_ART, FLOWER_ART, DAY, nightness, isNight, ROAD, PLOT_YIELD, CHUNK, UNLOCKS, GRADES, MUTATIONS, MUTATION_ORDER, GREENHOUSE, GH_GRID, SOIL, soilTier, MOOD, STATS, STAT_ORDER, TRAITS, REGROW_G, pickN, traitWord, traitText, BOND,
  MASTERY, MASTERY_MARKS, STAR_ART, WS_MADE, WS_MAX, wsSlots, wsSpeed, WAGON, TRADE, TRADE_BY_ID, MAX_LEVEL} from './data.js';
import {GOALS, LOG_PAGES, logEntry, checkGoals, goalDone, pageDone, nextGoals} from './goals.js';
import * as S from './sim.js';
import * as A from './audio.js';
import {loadSheets, createView, iconCanvas, addSheet} from './view.js';
if (window.bootP) bootP(0.5);   // the game code is in: the loading bar (index.html)
import {CABS, CAB, ARCADE_BONUS, ARCADE} from './arcade.js';
import {initRouteUI} from './route-ui.js';
import {BADGES, RIBBON_STALL, ROUTES} from './route-data.js';
import * as V from './voyage.js';
let RUI = null;   // Sky Routes (js/route-ui.js): the Battle Ring's VOYAGE section, the route map, the Journal's Badges and Field Guide pages
import {initArcadeUI} from './arcade-ui.js';
import {createFrameClock} from './frame_clock.js';
import {t, has} from './text.js';
const td = (prefix, key, vars) => t(prefix + key, vars);   // a key made from a prefix and a variable part (the key check reads only whole literal keys)
import {CHANGELOG} from './changelog.js';
import {initLandMap} from './landmap.js';
import {initTreeUI} from './tree-ui.js';
import {initLayout} from './layout.js';

if (typeof THREE === 'undefined') { document.getElementById('err').style.display = 'block'; throw new Error('three.js missing'); }

// Test mode (?dev&test, tests only, players never load it): the game does not run by itself. Its clock is virtual, no timer or
// animation frame moves it, and __pp.step(frames, dt) advances it exactly (the same tick() the real loop runs). New farm = fixed seed.
const TEST = (q => q.has('dev') && q.has('test'))(new URLSearchParams(location.search));
let vclock = 0;   // virtual seconds, TEST only
if (TEST) { const p0 = performance.now(), d0 = Date.now(); performance.now = () => p0 + vclock * 1000; Date.now = () => d0 + vclock * 1000; }

const VERSION = 'v1.40.0';
const VER_LABEL = t('ui.ver', {v: VERSION});   // what the player sees (HUD and title); VERSION itself stays a plain version string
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
let s = null, view = null, tool = null, selected = null, tab = 'crops', menuOpen = false, hover = null;
let selP = null;   // the planted plot clicked in the world ('x,z'): its plant panel
let wDrag = null, wSwallow = false;   // the work card being dragged (see wDown); true for the click that ends a drag
let relAsk = null;  // the pet id whose RELEASE question is open
let selB = null, selCard = null;   // the building clicked in the world (info panel), and the card picked in the drawer (detail pane)
let tripTo = 'grove', tripCrew = new Set();          // the balloon panel's picks (not saved)
let petView = 'cards', petSort = {col: 'name', dir: 1}, taskPick = null, taskOpen = null;   // Pets tab: cards, the SHEET table or the TASKS list (the view is remembered, set once pref is ready); taskPick: the agent whose work picker is open; taskOpen: the one row whose chips are open on a phone
let markOn = true;                                  // axe / pick drag: the first cell decides mark or unmark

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
// movable and resizable panels (desktop with a mouse): the saved layout is the UI preference `layout` (layout.js)
const LAYO = initLayout({$, pref, utipHide: () => utipHide(), onChange: () => { infoKey = ''; menuKey = ''; }});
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
  {id: 'up', name: t('ui.key.up'), def: ['w', 'arrowup']}, {id: 'down', name: t('ui.key.down'), def: ['s', 'arrowdown']},
  {id: 'left', name: t('ui.key.left'), def: ['a', 'arrowleft']}, {id: 'right', name: t('ui.key.right'), def: ['d', 'arrowright']},
  {id: 'menu', name: t('ui.key.menu'), def: ['m', '']}, {id: 'rotate', name: t('ui.key.rotate'), def: ['r', '']},
  {id: 'zin', name: t('ui.key.zin'), def: ['=', '+']}, {id: 'zout', name: t('ui.key.zout'), def: ['-', '_']},
  {id: 'hoe', name: t('ui.key.hoe'), def: ['h', '']}, {id: 'axe', name: t('ui.key.axe'), def: ['x', '']}, {id: 'pick', name: t('ui.key.pick'), def: ['p', '']},
  {id: 'net', name: t('ui.key.net'), def: ['n', '']}, {id: 'flower', name: t('ui.key.flower'), def: ['f', '']}, {id: 'road', name: t('ui.key.road'), def: ['t', '']},
  {id: 'look', name: t('ui.key.look'), def: ['l', '']}, {id: 'mover', name: t('ui.key.mover'), def: ['v', '']}, {id: 'map', name: t('ui.key.map'), def: ['k', '']},
  {id: 'hideui', name: t('ui.key.hideui'), def: ['u', 'f1']},
  {id: 'home', name: t('ui.key.home'), def: ['c', 'home']}, {id: 'turnl', name: t('ui.key.turnl'), def: ['q', '']}, {id: 'turnr', name: t('ui.key.turnr'), def: ['e', '']},
];
// The default W A S D Q E slots match the physical key (KeyboardEvent.code), so they sit in the same place on AZERTY and other layouts. They are stored
// as the letter like any key (old saved prefs stay valid); a slot still holding its default letter is physical, a slot the player rebound is matched by character.
const PHYS = {w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD', q: 'KeyQ', e: 'KeyE'};
const isPhys = (a, i, k) => !!PHYS[k] && a.def[i] === k;
const KEY_DIR = {up: 'w', down: 's', left: 'a', right: 'd'};   // the names view.js reads in view.keys
const KEY_TOOL = ['hoe', 'axe', 'pick', 'net', 'flower', 'road', 'look', 'mover'];
let keyMap = new Map();   // key (character) -> action id
let codeMap = new Map();   // KeyboardEvent.code -> action id, for the physical default slots
const kbGet = () => { let p = {}; try { p = JSON.parse(pref.get('keys', '{}')) || {}; } catch (err) {} return Object.fromEntries(KEYBINDS.map(a => [a.id, [0, 1].map(i => typeof p[a.id]?.[i] === 'string' ? p[a.id][i] : a.def[i])])); };
let kbNow = kbGet();
const kbRebuild = () => {   // a key the player bound by character wins over a default physical slot with the same letter
  keyMap = new Map(); codeMap = new Map();
  for (const a of KEYBINDS) kbNow[a.id].forEach((k, i) => { if (k && !isPhys(a, i, k) && !keyMap.has(k)) keyMap.set(k, a.id); });
  for (const a of KEYBINDS) kbNow[a.id].forEach((k, i) => { if (k && isPhys(a, i, k) && !keyMap.has(k) && !codeMap.has(PHYS[k])) codeMap.set(PHYS[k], a.id); });
};
// what the key at this physical place prints on this layout (Chromium only), so CONTROLS shows Z where an AZERTY player presses it
let layoutMap = null;
try { navigator.keyboard?.getLayoutMap?.().then(m => { layoutMap = m; if (typeof kbPaint === 'function') kbPaint(); }, () => {}); } catch (err) {}
const physName = k => { const c = layoutMap && layoutMap.get(PHYS[k]); return c ? c.toUpperCase() : k.toUpperCase(); };
// the action an event triggers and a token naming the held key (the same for its keydown and keyup)
const keyAct = e => { const c = codeMap.get(e.code); if (c) return [c, 'c:' + e.code]; const k = (e.key || '').toLowerCase(); return [keyMap.get(k), 'k:' + k]; };
const kbSave = () => { pref.set('keys', JSON.stringify(kbNow)); kbRebuild(); };
kbRebuild();
const KEY_NAMES = {arrowup: t('ui.keyname.up'), arrowdown: t('ui.keyname.down'), arrowleft: t('ui.keyname.left'), arrowright: t('ui.keyname.right'), ' ': t('ui.keyname.space'), enter: t('ui.keyname.enter'), tab: t('ui.keyname.tab'), backspace: t('ui.keyname.backspace'), delete: t('ui.keyname.delete'), pageup: t('ui.keyname.pageup'), pagedown: t('ui.keyname.pagedown'), home: t('ui.keyname.home'), end: t('ui.keyname.end'), insert: t('ui.keyname.insert')};
const keyName = (k, id, i) => k ? (KEY_NAMES[k] || (id && isPhys(KEYBINDS.find(a => a.id === id), i, k) ? physName(k) : k.toUpperCase())) : t('ui.key.none');
const KEY_MODS = ['shift', 'control', 'alt', 'meta', 'altgraph', 'capslock', 'os', 'dead', 'unidentified'];
let keysOpen = false;   // Settings shows the key list instead of the settings
let kbWait = null;   // {at: 'action:slot', act, slot} while a slot waits for its key
function kbPaint() {
  for (const b of document.querySelectorAll('#grid [data-kb]')) {
    const [id, i] = b.dataset.kb.split(':'), w = kbWait && kbWait.at === b.dataset.kb;
    b.textContent = w ? '...' : keyName(kbNow[id][+i], id, +i); b.classList.toggle('on', !!w);
  }
}
const kbStop = () => { if (kbWait) { kbWait = null; kbPaint(); } };
function kbHtml() {
  return `<div class="set"><button class="sb" data-act="keyback">${t('ui.key.back')}</button><button class="sb" data-act="keyreset">${t('ui.key.reset')}</button></div>
    <div class="kbp">${KEYBINDS.map(a => `<div class="kr"><span>${a.name}</span>${[0, 1].map(i => `<button class="sb kb" data-kb="${a.id}:${i}" aria-label="${t('ui.key.slot', {name: a.name, n: i + 1})}">${keyName(kbNow[a.id][i], a.id, i)}</button>`).join('')}</div>`).join('')}</div>`;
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
const metaOf = st => ({day: Math.floor(st.time / DAY) + 1, fl: S.totalLevel(st), coins: Math.floor(st.coins), pets: st.agents.filter(a => a.kind !== 'farmer').length, play: Math.floor(st.time)});
const readIdx = () => { try { const j = JSON.parse(ls.get(IDX)); if (j && Array.isArray(j.list)) return j; } catch (e) {} return null; };
let idx = readIdx();
const writeIdx = () => { const r = ls.set(IDX, JSON.stringify(idx)); if (r !== true && !writeIdx.w) { writeIdx.w = 1; toast(t('ui.save.listFail'), 7000, 3); } };
// Several tabs write the list. Never write an old copy: read the list again, apply this tab's change, write it, all in one step.
function updIdx(fn) { const f = readIdx(); if (f) idx = f; fn(idx); writeIdx(); }
if (!idx) {
  idx = {cur: null, next: 1, list: []};
  const lg = ls.get(LEGACY[0]);
  if (lg || ls.get(OLD) || agentPage) {
    const e = {id: 1, name: t('ui.farm.default', {n: 1}), made: Date.now(), at: 0}; idx.list.push(e); idx.next = 2; idx.cur = 1;
    if (lg) { ls.set('bramble.save.1', lg); for (const k of ['.bak', '.broken']) { const v = ls.get('bramble.save' + k); if (v) ls.set('bramble.save.1' + k, v); } try { Object.assign(e, metaOf(S.deserialize(lg))); } catch (err) {} }
  }
  writeIdx();
}
if (agentPage && !idx.list.some(e => e.id === 1)) { idx.list.push({id: 1, name: t('ui.farm.default', {n: 1}), made: Date.now(), at: 0}); idx.next = Math.max(idx.next, 2); }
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
function idbFail(e) { console.warn('IndexedDB:', e); if (!idbFail.w) { idbFail.w = 1; toast(t('ui.save.slotFail'), 8000, 3); } }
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
  const pid = menuOpen && tab === 'pets' ? (selCard && selCard.startsWith('pet:') ? +selCard.slice(4) : null) : selected;
  if (!areasOn && pid == null) {
    if (areasKey !== 'false|') { areasKey = 'false|'; view.setHomeMark(null); view.setAreas([], false); }
    return;
  }
  const rects = [], seen = new Set(), add = h => { if (!h) return; const r = S.zoneRect(h), k = r.join(); if (!seen.has(k)) { seen.add(k); rects.push(r); } };
  const pa = pid != null ? s.agents.find(a => a.id === pid) : null; if (pa) add(S.homeOf(s, pa));
  const hb = pa && S.homeOf(s, pa); view.setHomeMark(hb && hb.kind !== 'house' ? hb : null);   // the selected pet's nest (or bed) is marked like a hovered building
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
      if (src === OLD) { if (!ls.get(OLD_BAK)) ls.set(OLD_BAK, txt); toast(t('ui.save.moved'), 8000); }
      if (src === BAK) { if (cur) ls.set(BROKEN, cur); toast(t('ui.save.backupLoaded'), 8000); }
      if (src === KEY) ls.set(BAK, txt);   // it loaded fine: keep it as the backup
      for (const msg of st._news || []) toast(msg, 9000, 2);   // what a migration wants said once (the Dewberry bush for hive farms)
      delete st._news;
      return st;
    } catch (e) {
      if (e.code === 'newer') {
        readOnly = true;
        banner(t('ui.save.newer'));
        return S.newGame();
      }
      console.warn('save from', src, 'not loaded:', e.message);
    }
  }
  if (cur) { ls.set(BROKEN, cur); toast(t('ui.save.unreadable'), 8000); }
  return S.newGame(TEST ? 1234 : undefined);
}
function save(force) {
  if (!s || readOnly || !active || saveBlocked || curId == null) return false;
  const bad = S.checkSave(s);
  if (bad.length) {   // never write broken state over a good save
    saveBlocked = true; console.error('save blocked:', bad);
    banner(t('ui.save.stopped'));
    return false;
  }
  const txt = S.serialize(s), r = ls.set(KEY, txt);
  if (r !== true) { if (!save.warned) { save.warned = true; toast(t('ui.save.full'), 7000); } return false; }
  lastSaved = Date.now();
  updIdx(i => { const e = i.list.find(x => x.id === curId); if (e) Object.assign(e, metaOf(s), {at: lastSaved}); });
  if (curId === 1 && ls.get(LEGACY[0]) !== null) for (const k of LEGACY) ls.del(k);   // slot 1 has saved: the old single-save keys can go
  idbSave(curId, txt, lastSaved);
  return true;
}
// the timed autosave (every minute): a small floppy disk fades in at the bottom right for 1.5 s (opacity only), then fades out
let saveIcT = 0;
function flashSave() {
  const el = $('saveic'); if (!el) return;
  if (!el.firstChild) el.innerHTML = ico(UI.save, 18, false, '');
  el.classList.add('on'); clearTimeout(saveIcT); saveIcT = setTimeout(() => el.classList.remove('on'), 1500);
}
function autosave() { if (!(s._iso && !s._iso.has("autosave")) && save()) flashSave(); }
function backup() { if (save()) { const b = ls.get(KEY); ls.set(BAK, b); idbPut('b' + curId, {txt: b, at: Date.now()}).catch(idbFail); } }
function exportSave() {
  save(); const txt = S.serialize(s);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], {type: 'application/json'}));
  a.download = 'bramble-farm-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
  toast(t('ui.save.downloaded'));
}
async function importSave(txt) {
  let st; try { st = S.deserialize(txt); } catch (e) { toast(e.code === 'newer' ? t('ui.save.importNewer') : t('ui.save.importBad')); return; }
  if (!await askBox(t('ui.save.importAsk', {coins: Math.floor(st.coins), pets: st.agents.length - 1}))) return;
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
  banner(t('ui.tab.paused'), t('ui.tab.playHere'), () => { claim(curId).then(() => location.reload()); }, t('ui.tab.otherFarm'), () => { showTitle(); setPick(true); });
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
    askNode.innerHTML = '<div class="am-p panel"><p class="am-t"></p><input class="sin am-in" type="text" autocomplete="off" spellcheck="false"><div class="am-b"><button class="tbtn go am-ok"><span>' + t('ui.ask.ok') + '</span></button><button class="tbtn am-no"><span>' + t('ui.ask.cancel') + '</span></button></div></div>';
    document.body.appendChild(askNode);
  }
  const n = askNode, pan = n.firstChild, inp = n.querySelector('.am-in'), ok = n.querySelector('.am-ok'), no = n.querySelector('.am-no');
  n.querySelector('.am-t').textContent = text; inp.style.display = opts.input ? '' : 'none'; inp.value = '';
  clearTimeout(n._aT); n.classList.remove('out'); n.classList.add('on');   // CSS: fade in, the panel pops (index.html #askm)
  pan.style.top = g2(Math.max(8, (innerHeight / uiZ() - pan.offsetHeight) / 2)) + 'px';
  return new Promise(res => {
    const done = v => { removeEventListener('keydown', key, true); ok.onclick = no.onclick = null; n.classList.add('out'); n._aT = setTimeout(() => n.classList.remove('on', 'out'), 140); res(v); };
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
const clock = sec => t('ui.time.minsec', {m: Math.floor(sec / 60), s: String(Math.round(sec % 60)).padStart(2, '0')});
const NEAR_NAME = {flower: t('ui.near.flower'), fpot: t('ui.near.fpot'), bush: t('ui.near.bush'), crop: t('ui.near.crop'), orchard: t('ui.near.orchard'), tree: t('ui.near.tree'), fishpond: t('ui.near.fishpond'), pond: t('ui.near.pond'), rock: t('ui.near.rock'), lamp: t('ui.near.lamp')};
const secs = sec => sec >= 60 ? clock(sec) : t('ui.time.sec', {n: Math.ceil(sec)});
let toastT = 0, toastUntil = 0, toastPri = 0;
function toast(msg, ms = 2600, pri = 0) {
  if (titled) { if (pri >= 2) setTimeout(() => toast(msg, ms, pri), 500); return; }   // the title menu is up (the sign hangs over the toast): a milestone or level-up waits for the game, small hints are dropped
  if (pri < toastPri && Date.now() < toastUntil) {   // a level-up isn't hidden by a small hint
    if (pri >= 2) setTimeout(() => toast(msg, ms, pri), toastUntil - Date.now() + 300);   // a milestone or level-up waits its turn instead
    return;
  }
  const t = $('toast'), same = t.textContent === say(msg); if (!same) A.ui('toast');
  t.textContent = say(msg); showUI(t, true, !same); placeToast(t); clearTimeout(toastT);
  t.classList.toggle('gold', pri >= 2); if (pri >= 2 && !same) replay(t, 'a-glint');   // level-ups and milestones: a gold frame snaps in
  ms = Math.max(1800, Math.min(ms, 1500 + t.textContent.length * 40));   // reading time: about 25 characters a second, never longer than the caller asked
  toastPri = pri; toastUntil = Date.now() + ms; toastT = setTimeout(() => showUI(t, false), ms);
}
// the toast never covers an open panel (Binaya, 2026-12-01: "There's a bunch of ui issues where things overlap"): it takes the first free spot
function placeToast(t) {
  const r0 = el => el && el.checkVisibility() ? el.getBoundingClientRect() : null;
  const hit = () => { const r = t.getBoundingClientRect(); return ['menu', 'info', 'help', 'lvl', 'wnew', 'toolchip', 'bottom'].some(id => { const q = r0($(id)); return q && q.width && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top; }); };
  t.classList.remove('alt'); if (hit()) { t.classList.add('alt'); if (hit()) t.classList.remove('alt'); }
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
  ['........', '......ee', '.....ee.', 'e...ee..', 'ee.ee...', '.eee....', '..e.....', '........'],   // 14 check mark (an unlock you have)
  ['kkkkkkkk', 'kogggook', 'kogggook', 'kooooook', 'kohhhhok', 'kohhhhok', 'kohhhhok', 'kkkkkkkk'],   // 15 floppy disk (the autosave mark)
  ['...w....', '...w....', '.wwwww..', '.wwwww..', '..www...', '..www...', '...w....', '........'],   // 16 arrow pointing down (an open work group; cell 5 points right for a folded one)
  ['.....kk.', '....kyyk', '...kyyk.', '..kyyk..', '.kyyk...', 'kookk...', 'kokk....', 'kkk.....'],   // 17 pencil (rename)
  ['...oo...', '..oooo..', '.o.dd.o.', 'ooddddoo', 'ooddddoo', '.o.dd.o.', '..oooo..', '...oo...'],   // 18 four arrows (the MOVE tool)
  ['...kk...', '..krrk..', '.krrrrk.', 'kRRRRRRk', '.kcccck.', '.kbcdck.', '.kccdck.', '.kkkkkk.'],   // 19 little house (the Build tab; 8x8 like the other tab icons)
];
const UI_PAL = {e: '#4f9d4a', b: '#8ed0e8', h: '#ffffff', k: '#3b3435', o: '#ec8b2e', d: '#9c4a1c', g: '#6f6861', y: '#f2c14e', w: '#4b4446', r: '#d8483a', R: '#9c3028', c: '#f3e3c3'};
function uiSheet() {
  const c = document.createElement('canvas'); c.width = UI_CELLS.length * 8; c.height = 8; const x = c.getContext('2d');
  UI_CELLS.forEach((rows, i) => rows.forEach((r, y) => [...r].forEach((ch, xx) => { if (UI_PAL[ch]) { x.fillStyle = UI_PAL[ch]; x.fillRect(i * 8 + xx, y, 1, 1); } })));
  return c;
}
const UI = {lock: ['ui8', 8, 0, 0], gear: ['ui8', 8, 1, 0], wrench: ['ui8', 8, 2, 0], clock: ['ui8', 8, 3, 0], menu: ['ui8', 8, 4, 0], arrow: ['ui8', 8, 5, 0],
  box: ['ui8', 8, 6, 0], star: ['ui8', 8, 7, 0], page: ['ui8', 8, 8, 0], grip: ['ui8', 8, 9, 0], grip2: ['ui8', 8, 10, 0], book: ['ui8', 8, 11, 0], mag: ['ui8', 8, 12, 0], map: ['ui8', 8, 13, 0], check: ['ui8', 8, 14, 0], save: ['ui8', 8, 15, 0], arrowDown: ['ui8', 8, 16, 0], pencil: ['ui8', 8, 17, 0], move: ['ui8', 8, 18, 0], build: ['ui8', 8, 19, 0]};
const icoMemo = new Map();
// icon names for the hover tooltip: art key -> name, filled once from the data tables (the first name set for a key wins, so hand names come first)
const artNames = new Map();
function artName(art) {
  if (!artNames.size) {
    const add = (a, n) => { if (a && n) { const k = a.join(','); if (!artNames.has(k)) artNames.set(k, n); } };
    for (const [k, n] of Object.entries({coin: t('ui.art.coin'), food: t('ui.art.food'), drop: t('ui.art.drop'), seeds: t('ui.art.seeds'), sign: t('ui.art.sign'), heart: t('ui.art.heart'), star: t('ui.art.star')})) add(ICON[k], n);
    for (const [k, n] of Object.entries({lock: t('ui.art.ui_lock'), gear: t('ui.art.ui_gear'), wrench: t('ui.art.ui_wrench'), clock: t('ui.art.ui_clock'), box: t('ui.art.ui_box'), star: t('ui.art.ui_star'), page: t('ui.art.ui_page'), book: t('ui.art.ui_book'), mag: t('ui.art.ui_mag'), map: t('ui.art.ui_map')})) add(UI[k], n);
    add(LAND_ART, t('ui.art.land')); add(PATH_ART, t('ui.art.path')); add(SOIL_ART, t('ui.art.plot')); add(FLOWER_ART, t('ui.art.flowers')); add(NET_ART, t('ui.art.net'));
    for (const tl of TOOL_ORDER) TIERS.forEach((tr, i) => add(toolArt(tl, i), t('ui.art.tool', {tier: tr, name: TOOLS[tl].name.toLowerCase()})));
    for (const b of Object.values(BUILDINGS)) add(b.art, b.label);
    for (const m of Object.values(MUTATIONS)) add(m.art, m.name);
    for (const it of Object.values(ITEMS)) add(it.art, it.name);
    for (const [k, d] of Object.entries(PETS)) { add(d.art, d.name); add([d.art[0], d.art[1], d.art[2], d.art[3] + 1], t('ui.art.baby', {name: d.name.toLowerCase()})); add(['items8', 8, EGG_COL[k], 0], t('ui.art.egg', {name: d.name})); add(['items8', 8, EGG_COL[k], 1], t('ui.art.egg', {name: d.name})); }
    add(FARMER.art, t('ui.art.farmer'));
    for (const c of Object.values(CRITTERS)) c.art.forEach(a => add(a, c.name));
    for (const sk of Object.values(SKILLS)) add(sk.icon, sk.name);
  }
  return artNames.get(art.join(',')) || '';
}
const tipAttr = n => n ? ' data-tip="' + String(n).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') + '"' : '';
// name: the tooltip text; left out, the art key is looked up; '' shows none
function ico(art, css = 32, outline = true, name, big = 1) {   // big = 2: a hero icon (2 UI pixels per art pixel)
  const k = art.join(',') + '|' + css + outline + big + '|' + (window.uiPxDev || 0) + '|' + (window.devicePixelRatio || 1); let u = icoMemo.get(k);   // the key holds the UI pixel size and dpr, so a new UI size or screen rebuilds the icons sharp
  if (!u) { const c = iconCanvas(art, css, outline, big); u = {src: c.toDataURL(), w: c.style.width}; icoMemo.set(k, u); }
  return `<img class="px" alt=""${tipAttr(name === undefined ? artName(art) : name)} src="${u.src}" style="width:${u.w};height:${u.w}">`;
}
const coinI = () => ico(ICON.coin, 18), foodI = () => ico(ICON.food, 18);
// Plant Mastery: three star icons (a gold star row once all three are earned); a star not earned yet is an empty outline
const starsHtml = n => [0, 1, 2].map(i => ico(i >= n ? STAR_ART.empty : n >= 3 ? STAR_ART.gold : STAR_ART.full, 18, false, '')).join('');
// each part (icon + number) is one .cp piece, so a long cost wraps between parts, never inside one
// with pay=true each part is green when the player has enough of it now and red when not (same test as S.canPay, per part); refunds stay neutral
const payOf = c => [[c.coins, s.coins], [c.food, s.food], ...Object.entries(c.items || {}).map(([id, n]) => [n, s.items[id] || 0])].map(([need, have]) => have >= (need || 0));
const payK = c => payOf(c).map(b => b ? 1 : 0).join('');   // goes in a drawer key: it changes when one part flips, so the cost redraws
const costHtml = (c, pay = false) => {
  const cls = ok => 'cp' + (pay ? (ok ? ' ok' : ' no') : ''), parts = [];
  if (c.coins) parts.push(`<span class="${cls(s.coins >= c.coins)}">${coinI()}${fmt(c.coins)}</span>`);
  if (c.food) parts.push(`<span class="${cls(s.food >= c.food)}">${foodI()}${fmt(c.food)}</span>`);
  for (const [id, n] of Object.entries(c.items || {})) parts.push(`<span class="${cls((s.items[id] || 0) >= n)}">${itemIco(id, 18)}${n}</span>`);
  return parts.join('') || t('ui.cost.free');
};
const petArt = a => { if (a.kind === 'farmer') return FARMER.art; const r = PETS[a.kind].art; return a.baby ? [r[0], r[1], r[2], r[3] + 1] : r; };
function itemIco(id, css = 24) { return ITEMS[id] ? ico(ITEMS[id].art, css, true, ITEMS[id].name) : ''; }   // the item's own name as the tooltip (a lookup by art found the Quarry for stone)
// Storage lists pet food as the item 'food' (the store stays s.food); these read any storage id
const storeN = id => id === 'food' ? Math.floor(s.food) : s.items[id] || 0;
const storeName = id => id === 'food' ? t('ui.art.food') : ITEMS[id].name;
const storeIco = (id, css) => id === 'food' ? ico(ICON.food, css) : itemIco(id, css);
const storeTab = id => id === 'food' ? 'goods' : itemTab(id);
const bar = (k, cls = '') => `<div class="gbar ${cls}"><i style="width:${Math.round(100 * Math.max(0, Math.min(1, k)))}%"></i></div>`;

// ---------- tools ----------
// In your hand: a crop id (plant it), 'hoe' (till grass), 'road' (lay a path), 'clear', 'axe' / 'pick' (mark trees / rocks for work),
// 'use:<item>' (use a stored item on a cell) or 'build:<kind>' (place a building). Land is not a tool: it is bought at the plus on the edge of a chunk for sale.
const buildKind = t => t && t.startsWith('build:') ? t.slice(6) : null;
// every building snaps to single cells (v1.29.2, Binaya 2026-11-28: "We want everything to snap to increments of 1x1");
// the sprinkler no longer sits on the even plot grid, so nothing snaps by 2 cells any more
const snapTile = (kind, tile) => tile;
// Placement is centred on the pointer (Binaya, 2026-11-29: "Make the placement position be based off of the center and not the top
// left corner"): a w x d footprint goes where its centre is nearest the ground point under the pointer, so a 2x2 lands on the grid
// corner nearest the pointer. Without a ground point the hovered cell is the centre cell. Returns the footprint's north-west cell.
const centred = (tile, pt, w, d) => !tile ? null : pt ? {x: Math.round(pt.x - w / 2), z: Math.round(pt.z - d / 2)} : {x: tile.x - ((w - 1) >> 1), z: tile.z - ((d - 1) >> 1)};
const placeAt = (kind, tile, pt, r) => { if (!tile) return null; const [w, d] = S.footprint(kind, r); return snapTile(kind, centred(tile, pt, w, d)); };
const useKind = t => t && t.startsWith('use:') ? t.slice(4) : null;
const saplingTool = () => tool === 'sapling' || useKind(tool) === 'sapling';   // the sapling is a 2x2 footprint, centred on the pointer
// 'move:<building id>': a building picked up with MOVE, held until you put it down on a free spot (STOP / Esc / right-click: it stays)
const moveId = t => t && t.startsWith('move:') ? +t.slice(5) : null;
// 'mover': the MOVE tool in hand (nothing held yet): hovering marks a building, a click picks it up as 'move:<id>'. moveVia = the held building came from the MOVE tool, so
// putting it down or back (click, Esc, right-click) returns to the MOVE tool and not to an empty hand.
const mover = () => tool === 'mover';
let moveVia = false;
const movingB = t => { const id = moveId(t); return id == null ? null : s.buildings.find(b => b.id === id) || null; };
// the turn of the building in your hand (quarter turns clockwise): a new building keeps its kind's last turn this session; a moved one starts as it stands
const buildRot = {};
let moveR = 0;
const heldRot = t => { const bk = buildKind(t); return bk ? buildRot[bk] || 0 : movingB(t) ? moveR : 0; };
const ghostKind = t => buildKind(t) || (movingB(t) ? movingB(t).kind : null);   // the building a see-through ghost shows for this tool
const SOIL_ART = ['farmenv8', 8, 4, 0], LAND_ART = ['farmenv8', 8, 0, 0], PATH_ART = ['farmenv8', 8, 4, 1];
const hoeArt = () => toolArt('hoe', s ? s.tools.hoe : 0);
// what the held-tool panel shows: [art, name, (no hint line), facts html]
function toolInfo(tl) {
  const c = S.cropById[tl], bk = buildKind(tl), uk = useKind(tl);
  if (c) return [produceArt(c), c.name.toUpperCase(), '',
    `<span>${ico(ICON.seeds, 18)}${S.seedCost(s, c) || t('ui.cost.free')}</span><span>${ico(UI.clock, 18, false)}${secs(c.grow)}</span>`];
  if (bk) { const d = BUILDINGS[bk], cost = S.buildCost(s, bk);
    return [d.art, d.label.toUpperCase(), '', `<span>${costHtml(cost, true)}</span>`]; }
  const mb = movingB(tl);
  if (mb) return [BUILDINGS[mb.kind].art, t('ui.tool.move', {name: BUILDINGS[mb.kind].label.toUpperCase()}), '', ''];
  if (uk) return [ITEMS[uk].art, t('ui.tool.use', {name: USES[uk].name.toUpperCase(), n: s.items[uk] || 0}), '', ''];
  if (tl === 'sapling') return [ITEMS.sapling.art, t('ui.tool.sapling'), '', `<span>${s.items.sapling > 0 ? t('ui.tool.count', {n: s.items.sapling}) : coinI() + SAPLING_COST}</span>`];
  if (tl && tl.startsWith('bush:')) return [ITEMS[BUSHES[tl.slice(5)].item].art, BUSHES[tl.slice(5)].name.toUpperCase(), '', `<span>${coinI()}${BUSH_PLANT}</span>`];
  if (tl === 'hoe') return [hoeArt(), t('ui.tool.hoe'), '', `<span>${coinI()}${S.hoeCost(s)}</span>`];
  if (tl === 'road') return [PATH_ART, t('ui.tool.path'), '', `<span>${coinI()}${ROAD.cost}</span>`];
  if (tl === 'axe') return [toolArt('axe', s.tools.axe), t('ui.tool.axe'), '', ''];
  if (tl === 'pick') return [toolArt('pick', s.tools.pick), t('ui.tool.pick'), '', ''];
  if (tl === 'flower') return [FLOWER_ART, t('ui.tool.flower'), '', `<span>${coinI()}${FLOWER_COST}</span>`];
  if (tl === 'net') return [NET_ART, t('ui.tool.net'), '', ''];
  if (tl === 'look') return [UI.mag, t('ui.tool.look'), '', ''];
  if (tl === 'mover') return [UI.move, t('ui.tool.mover'), '', ''];
  return [ICON.sign, t('ui.tool.clear'), '', ''];
}
// the panel's pieces are built once; changing tools or numbers patches text and icons in place (a tap is never lost to a re-render)
const chip = $('toolchip');
chip.innerHTML = `<div class="tc-main"><span class="tc-ic"></span><span class="tc-tx"><b class="tc-nm"></b><span class="tc-facts"></span></span>` +
  `<button class="tc-rot" aria-label="${t('ui.tool.rotate')}" hidden><svg viewBox="0 0 7 7" fill="#fff">${['.XXXX..', 'X....X.', 'X...XXX', 'X....X.', 'X......', '.X.....', '..XXXX.'].map((row, y) => [...row].map((c, x) => c === 'X' ? `<path d="M${x} ${y}h1v1H${x}z"/>` : '').join('')).join('')}</svg></button>` +
  `<button class="tc-stop" aria-label="${t('ui.tool.stop')}"><svg viewBox="0 0 7 7" fill="#fff"><path d="M0 0h1v1H0zM1 1h1v1H1zM2 2h1v1H2zM3 3h1v1H3zM4 4h1v1H4zM5 5h1v1H5zM6 6h1v1H6zM6 0h1v1H6zM5 1h1v1H5zM4 2h1v1H4zM2 4h1v1H2zM1 5h1v1H1zM0 6h1v1H0z"/></svg></button></div>`;
const tcRot = chip.querySelector('.tc-rot'), tcIc = chip.querySelector('.tc-ic'), tcNm = chip.querySelector('.tc-nm'), tcFacts = chip.querySelector('.tc-facts');
function updateChip() {
  if (!s) return;
  const pt = document.querySelector('.tab[data-tab="crops"]'), held = S.cropById[tool] ? tool : '';   // the Plant tab shows the seed in your hand
  if (pt && pt._held !== held) {
    pt._held = held; pt.classList.toggle('held', !!held);
    pt.querySelector('.ti').innerHTML = ico(held ? produceArt(S.cropById[held]) : SKILLS.farming.icon, 30, false);   // the Farming icon, not a crop's (Binaya, 2026-11-30: "This should be using the new farming icon")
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
const look = () => tool === 'look', idle = () => !tool || tool === 'look' || tool === 'mover';   // the MOVE tool pans, hovers and selects like an empty hand until a building is picked
let lookCur = '';
function lookCursor() {   // the cursor is the magnifier icon at 2 CSS px per art pixel (one UI pixel), the lens centre as hot spot
  if (!lookCur) { const c = document.createElement('canvas'); c.width = c.height = 16; c.getContext('2d').drawImage(uiSheet(), 12 * 8, 0, 8, 8, 0, 0, 8, 8); const x = c.getContext('2d'); x.imageSmoothingEnabled = false; const d = x.getImageData(0, 0, 8, 8); x.clearRect(0, 0, 16, 16); for (let i = 0; i < 64; i++) { const o = i * 4; if (d.data[o + 3]) { x.fillStyle = `rgb(${d.data[o]},${d.data[o + 1]},${d.data[o + 2]})`; x.fillRect((i % 8) * 2, (i >> 3) * 2, 2, 2); } } lookCur = `url(${c.toDataURL()}) 6 6, zoom-in`; }
  $('view').style.setProperty('--lookcur', lookCur);
}
function setTool(t) {
  if (t !== tool && moveId(t) != null) { const mb = s.buildings.find(b => b.id === moveId(t)); moveR = mb ? mb.r || 0 : 0; moveVia = tool === 'mover' || (moveId(tool) != null && moveVia); }
  tool = t || null;
  $('view').classList.toggle('paint', !!tool && !look() && !mover()); $('view').classList.toggle('look', look()); if (look()) lookCursor();
  chip._k = null; updateChip(); syncChip();
  if (view) { view.showGrid(!!tool && !look()); view.setMoving(movingB(tool) ? moveId(tool) : null); if (!ghostKind(tool)) view.setGhost(null); }
  menuKey = ''; infoKey = '';
  // The drawer steps aside while you work (Binaya, 2026-11-30: "the menu doesn't keep getting in the way when the player is trying to place
  // things in the world"): picking a tool that acts on the world tucks the drawer away. When the tool runs out (the last seed planted) the
  // drawer comes back on the same tab and scroll, ready for the next pick. Putting the tool down yourself (the pill's X, Esc, right-click)
  // leaves it closed (Binaya, 2026-12-02: "hitting the x button to deselect should not pop open the menu again"). Opening or closing a tab
  // yourself ends this too.
  // On touch the drawer stays open at the pick, so a tap can just read a card's details (Binaya, 2026-11-30: "Having the menu hide when
  // I single tap a plant is going to be frustrating if I want to just look at the details"); the first press on the world tucks it away.
  if (tool && !look() && menuOpen && !touchPick) { stow = {tab, sc: $('grid').scrollTop}; openMenu(false, undefined, true); }
  else if (!tool && stow) { const st = stow; stow = null; openMenu(true, st.tab, true); $('grid').scrollTop = st.sc; }
}
// Esc, right-click: a building held by the MOVE tool goes back to the MOVE tool, anything else puts the tool away
const putAway = () => setTool(moveId(tool) != null && moveVia ? 'mover' : null);
// the MOVE tool picked a building: it is held like 'move:<id>' (its ghost follows the pointer at once)
function pickMove(id) {
  if (!id || !s.buildings.some(b => b.id === id)) return;
  setTool('move:' + id); selB = null; selP = null; selected = null; infoKey = ''; renderInfo(); A.ui('select');
  if (lastHover) hoverCell(lastHover.tile, lastHover.building, lastHover.pt);
}
let stow = null;   // {tab, sc}: the drawer was tucked away for a held tool; null otherwise
let touchPick = false;   // the last press was a finger or pen (not a mouse): picking a tool then leaves the drawer open
addEventListener('pointerdown', e => { touchPick = e.pointerType !== 'mouse'; }, true);
chip.addEventListener('click', e => {
  e.stopPropagation();
  if (e.target.closest('.tc-stop')) { A.ui('click'); stow = null; setTool(null); }   // the X: done with the tool, the drawer stays closed
  else if (e.target.closest('.tc-rot')) rotateHeld();
});
// turns the building in your hand a quarter turn clockwise (the R key and the chip's rotate button)
let lastHover = null;
function rotateHeld(dir = 1) {   // dir 1 clockwise (R, E), -1 counter-clockwise (Q)
  const bk = buildKind(tool);
  if (bk) buildRot[bk] = ((buildRot[bk] || 0) + dir + 4) % 4; else if (movingB(tool)) moveR = (moveR + dir + 4) % 4; else return;
  A.ui('click'); if (lastHover) hoverCell(lastHover.tile, lastHover.building, lastHover.pt); else view.setGhost(null);
}

// ---------- menu: a hotbar at the bottom, a drawer above it ----------
// UI look: the farm's own palette and shapes (Hades: UI drawn in the world's art) as a Stardew-style hotbar.
// Only what is open shows (S.isUnlocked); each tab ends with ONE dim teaser card for the next locked thing.
// ids are kept from v1.0 ('crops' is the Plant tab) so old links in the code and tutorial still work
const TABS = [
  {id: 'crops', label: t('ui.tab.crops.label'), bar: t('ui.tab.crops.bar'), icon: () => SKILLS.farming.icon},
  {id: 'farm', label: t('ui.tab.farm.label'), bar: t('ui.tab.farm.bar'), icon: () => UI.build},
  {id: 'pets', label: t('ui.tab.pets.label'), bar: t('ui.tab.pets.bar'), icon: () => ['items8', 8, 0, 0]},
  {id: 'storage', label: t('ui.tab.storage.label'), bar: t('ui.tab.storage.btn'), icon: () => UI.box},
  {id: 'skills', label: t('ui.tab.skills.label'), bar: t('ui.tab.skills.bar'), icon: () => UI.star},
  {id: 'tree', label: t('ui.tab.tree.label'), bar: t('ui.tab.tree.bar'), icon: () => STAR_ART.gold},   // not a drawer tab: it opens the unified Farm Skill Tree (js/tree-ui.js)
  {id: 'log', label: t('ui.tab.log.label'), bar: t('ui.tab.log.bar'), icon: () => UI.page},
  {id: 'map', label: t('ui.tab.map.label'), bar: t('ui.tab.map.bar'), icon: () => UI.map},   // not a drawer tab: it opens the land map (js/landmap.js)
  {id: 'guide', label: t('ui.tab.guide.label'), bar: t('ui.tab.guide.bar'), icon: () => UI.book},   // not a drawer tab: it opens the Guide book (js/guide.js)
  {id: 'look', label: t('ui.tab.look.label'), bar: t('ui.tab.look.bar'), icon: () => UI.mag},   // not a drawer tab: it picks the LOOK tool (hover or tap a thing to read its popup)
  {id: 'settings', label: t('ui.tab.settings.label'), bar: t('ui.tab.settings.bar'), icon: () => UI.gear},
];
const tabOpen = id => id === 'settings' || id === 'guide' || id === 'look' || !s || (id === 'map' ? S.isUnlocked(s, 'build:land') : id === 'tree' ? S.isUnlocked(s, 'tab:skills') : S.isUnlocked(s, 'tab:' + id));
// ids (as in UNLOCKS) that just opened: they carry a NEW badge until their tab has been looked at (in memory only)
const newSet = new Set();
const tabOfId = id => { const [k, v] = id.split(':'); return k === 'tab' ? v : k === 'skill' ? 'skills' : k === 'build' || k === 'rec' || k === 'ws' || k === 'tool' ? 'farm' : k === 'egg' ? 'pets' : k === 'sys' ? (['mood', 'fun', 'traits'].includes(v) ? 'pets' : ['mastery', 'prizes', 'gold'].includes(v) ? 'log' : v === 'soil' ? 'farm' : 'crops') : 'crops'; };
function clearNew(t) { let any = false; for (const id of [...newSet]) if (tabOfId(id) === t) { newSet.delete(id); any = true; } if (any) { tabsKey = ''; menuKey = ''; } }
// what an unlock id is called and looks like: {name, art, tab}
function unlockInfo(id) {
  const [k, v] = id.split(':');
  if (k === 'tab') { const t = TABS.find(t => t.id === v); return {name: t.label, art: t.icon()}; }
  if (k === 'sys' && v === 'soil') return {name: t('ui.unlock.soil'), art: ['goods8', 8, 3, 1]};
  if (k === 'sys' && (v === 'grades' || v === 'mutations')) return {name: {grades: t('ui.unlock.grades'), mutations: t('ui.unlock.mutations')}[v], art: v === 'grades' ? ['goods8', 8, 3, 1] : MUTATIONS.golden.art};
  if (k === 'skill') return {name: SKILLS[v].name, art: SKILLS[v].icon};
  if (k === 'build') return v === 'land' ? {name: t('ui.unlock.land'), art: LAND_ART} : {name: BUILDINGS[v].label, art: BUILDINGS[v].art};
  if (k === 'tool') return {name: {path: t('ui.unlock.path'), clear: t('ui.unlock.clear'), axe: t('ui.unlock.axe'), pick: t('ui.unlock.pick'), flower: t('ui.unlock.flower'), net: t('ui.unlock.net')}[v],
    art: {path: PATH_ART, clear: ICON.sign, axe: toolArt('axe', s.tools.axe), pick: toolArt('pick', s.tools.pick), flower: FLOWER_ART, net: NET_ART}[v]};
  if (k === 'item') return {name: USES[v].name, art: ITEMS[v].art};
  if (k === 'egg') return {name: t('ui.art.egg', {name: PETS[v].name}), art: ['items8', 8, EGG_COL[v], 0]};
  if (k === 'rec') return {name: ITEMS[v] ? ITEMS[v].name : id, art: ITEMS[v] ? ITEMS[v].art : ICON.star};   // a workshop recipe opens
  if (k === 'ws') return {name: t('ui.unlock.workshop', {n: v}), art: BUILDINGS.mill.art};
  if (k === 'sys' && v === 'mastery') return {name: t('ui.unlock.mastery'), art: STAR_ART.full};
  if (k === 'sys' && v === 'prizes') return {name: t('ui.unlock.prizes'), art: BUILDINGS.wagon.art};
  if (k === 'sys' && v === 'gold') return {name: t('ui.unlock.gold'), art: STAR_ART.gold};
  if (k === 'sys') return {name: {mood: t('ui.unlock.mood'), fun: t('ui.unlock.fun'), traits: t('ui.unlock.traits')}[v] || id, art: ICON.heart};
  return {name: id, art: ICON.star};
}
// what a locked thing needs. reqText: plain words for toasts and tooltips ("FARMING LV 15", plus " + CRAFTING LV 47" for a second skill).
// lvTag / reqHtml: the same as the skill icon + "LV 15" (full: "FARMING LV 15"). Every lock in the game is made here, never by hand.
const reqText = id => { const r = S.unlockReq(id); if (!r) return ''; const one = q => t('ui.skill.lv', {skill: SKILLS[q.skill].name.toUpperCase(), n: q.lvl}); return one(r) + (r.also ? ' + ' + one(r.also) : ''); };
const lvTag = (skill, n, full = false) => `<span class="rq">${ico(SKILLS[skill].icon, 16, false, '')}${full ? t('ui.skill.lv', {skill: SKILLS[skill].name.toUpperCase(), n}) : t('ui.skills.lv', {n})}</span>`;
// a level need on a card, in two lines: the skill icon and name, then LV n (Binaya, 2026-11-30: an icon alone "doesn't explain that it means farming level")
const lvTwo = (skill, n) => `<span class="lvc"><span class="rq">${ico(SKILLS[skill].icon, 16, false, '')}${SKILLS[skill].name.toUpperCase()}</span><span>${t('ui.skills.lv', {n})}</span></span>`;
const reqHtml = (id, full = false) => { const r = S.unlockReq(id); return r ? `<span class="rqs">${lvTag(r.skill, r.lvl, full)}${r.also ? lvTag(r.also.skill, r.also.lvl, full) : ''}</span>` : ''; };
// How to unlock a plant (Binaya, 2026-11-30: "Show some info or details on how to unlock plants. If what's needed is hidden then show
// the hidden version."): every requirement with its progress, [{lbl, short, prog, done}]. A plant named in a harvest goal that is itself
// still a silhouette in the drawer is shown the same way: its silhouette and ???.
const plantSeen = id => s.crops.includes(id) || !S.cropAvailable(s, S.cropById[id]).reason;
const silIco = (art, n) => `<i class="silI">${ico(art, n)}</i>`;
function cropReqs(c) {
  const out = [], lvReq = (skill, n) => { const h = lv(skill); out.push({lbl: lvTag(skill, n, true), top: `<span class="rq">${ico(SKILLS[skill].icon, 16, false, '')}${SKILLS[skill].name.toUpperCase()}</span>`, bot: t('ui.skills.lv', {n}), card: `<span class="rq">${ico(UI.lock, 16, false, '')}${ico(SKILLS[skill].icon, 16, false, '')}${t('ui.skills.lv', {n})}</span>`, prog: `${Math.min(h, n)}/${n}`, done: h >= n}); };
  if (c.rare) out.push({lbl: `<span class="rq">${ico(UI.map, 16, false, '')}${t('ui.info.reqTrip')}</span>`, top: `<span class="rq">${ico(UI.map, 16, false, '')}${t('ui.info.reqTrip')}</span>`, bot: '', prog: '', done: false});
  else if (c.orchard) { const r = S.unlockReq('build:hive'); if (r) lvReq(r.skill, r.lvl); if (r && r.also) lvReq(r.also.skill, r.also.lvl); if (c.bk) lvReq('beekeeping', c.bk); }
  // a goal plant: "PICK CURLFERN" over "8/10"; its name alone read as this card's own name (Binaya, 2026-11-30: "this saying curlfern too is confusing").
  // The picks come before the Farming level, so a locked card names the plant before it in the line (Binaya, 2026-11-30: "linear unlock").
  for (const g of S.cropGoal(s, c)) {
    const G = S.cropById[g.id], seen = plantSeen(g.id), ic = seen ? ico(produceArt(G), 16) : silIco(produceArt(G), 16);
    out.push({lbl: `<span class="rq">${ic}${t('ui.info.reqPick', {name: seen ? G.name.toUpperCase() : t('ui.unknown')})}</span>`, top: `<span class="rq">${ic}${t('ui.info.reqPick', {name: seen ? G.name.toUpperCase() : t('ui.unknown')})}</span>`, bot: `${g.have}/${g.n}`, card: `<span class="rq">${ico(UI.lock, 16, false, '')}${ic}${g.have}/${g.n}</span>`, prog: `${g.have}/${g.n}`, done: g.done});
  }
  if (S.cropTypeLv(c)) lvReq('farming', S.cropTypeLv(c));   // only a plant type has a level (shade, bloom, glass); a shop seed opens by its picks
  return out;
}
// the next locked thing a tab hides: among the ids `test` accepts whose skill is open, the one fewest levels away
function teaserId(test) {
  let best = null, bd = 1e9;
  for (const id in UNLOCKS) {
    if (!test(id) || S.isUnlocked(s, id)) continue;
    const r = S.unlockReq(id); if (!S.skillOpen(s, r.skill)) continue;
    const d = r.lvl - S.levelOf(s, r.skill); if (d < bd) { bd = d; best = id; }
  }
  return best;
}
const teaserCard = id => { const u = unlockInfo(id);
  return card({id: 'tease:' + id, icon: ico(u.art, 36), name: u.name.toUpperCase(), sub: (r => r ? `<span class="lk">${lvTwo(r.skill, r.lvl)}${r.also ? lvTwo(r.also.skill, r.also.lvl) : ''}</span>` : '')(S.unlockReq(id)), state: 'tease'}); };
function openMenu(open, t, auto) {
  if (!auto) stow = null;   // you opened or closed a tab yourself: the drawer stays as you left it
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
// The hotbar is one row: PLANT, BUILD, PETS, BAG and MORE. MORE opens a small pop-up above it with the other buttons (Binaya, 2026-12-02:
// "make this be 5 buttons. plant, build, pets, bag, more. More will have a pop up to show the rest of the buttons."). Reference: Stardew's
// hotbar plus a small pop-up of the same game buttons. A NEW badge on a button in the pop-up also shows on MORE.
const BAR_IDS = ['crops', 'farm', 'pets', 'storage'];
const MORE_IDS = TABS.map(t => t.id).filter(id => !BAR_IDS.includes(id));
const MORE_DRAWER = ['skills', 'log', 'settings'];   // the MORE buttons that open the drawer (map, guide and look do not)
const moreShown = () => shownUI($('more'));
function setMore(on) {
  const m = $('more'); if (!m || on === moreShown()) return;
  showUI(m, on);
  if (on) {   // keep the pop-up on screen: it hangs from MORE's right edge, so only the left edge can leave the screen
    m.style.marginRight = '0px';
    const r = m.getBoundingClientRect(), sc = m.offsetWidth ? r.width / m.offsetWidth : 1, over = 8 - r.left;
    if (over > 0) m.style.marginRight = -Math.ceil(over / sc / 2) * 2 + 'px';
  }
  tabsKey = ''; updateTabs();
}
function buildTabs() {
  const btn = tb => `<button class="tab" data-tab="${tb.id}" data-tip="${tb.label}" aria-label="${tb.label}"><span class="ti">${ico(tb.icon(), 30, false, '')}</span>${tb.bar ? `<span class="tl">${tb.bar}</span>` : ''}<i class="new" hidden>${t('ui.new')}</i></button>`;
  const more = `<button class="tab" data-tab="more" data-tip="${t('ui.tab.more.label')}" aria-label="${t('ui.tab.more.label')}" aria-haspopup="true"><span class="ti">${ico(UI.menu, 30, false, '')}</span><span class="tl">${t('ui.tab.more.bar')}</span><i class="new" hidden>${t('ui.new')}</i></button>`;
  const pop = `<div id="more" class="panel" role="menu">${TABS.filter(tb => MORE_IDS.includes(tb.id)).map(btn).join('')}</div>`;
  $('tabs').innerHTML = `<div class="hrow">${TABS.filter(tb => BAR_IDS.includes(tb.id)).map(btn).join('')}<div class="morewrap">${more}${pop}</div></div>`;
}
// patch the hotbar in place: which tabs are open, which is on, which carry a NEW badge
let tabsKey = '';
function updateTabs() {
  if (!s) return;
  const tpts = S.treePoints(s), mo = moreShown(), key = TABS.map(t => tabOpen(t.id) + ':' + newSet.has('tab:' + t.id)).join() + menuOpen + tab + tool + logNew() + ':' + tpts + mo;
  if (key === tabsKey) return; tabsKey = key;
  let moreNew = false;
  for (const b of $('tabs').querySelectorAll('.tab')) {
    const id = b.dataset.tab; if (id === 'more') continue;
    const shown = tabOpen(id), was = !b.hidden; b.hidden = !shown; if (shown && !was) replay(b, 'a-tabin');   // a tab that just opened pops in
    b.classList.toggle('on', id === 'look' ? tool === 'look' : menuOpen && tab === id);
    const nb = b.querySelector('.new');
    let nw = false;
    if (id === 'tree') { nw = shown && tpts > 0; nb.textContent = nw ? String(tpts) : ''; nb.hidden = !nw; }
    else { nw = shown && (id === 'settings' ? logNew() : newSet.has('tab:' + id) && !(menuOpen && tab === id)); nb.hidden = !nw; }
    if (nw && MORE_IDS.includes(id)) moreNew = true;
  }
  const mb = $('tabs').querySelector('.tab[data-tab="more"]');
  mb.classList.toggle('on', mo || (menuOpen && MORE_DRAWER.includes(tab)) || tool === 'look');
  mb.querySelector('.new').hidden = !moreNew || mo;   // while the pop-up is open the badge shows on the button inside it
  mb.setAttribute('aria-expanded', mo);
}
// Skill trees (one per pet and one for the farmer) are found through badges: a tree is "new" while it has a point to spend that the player
// has not looked at yet. The seen mark is the points earned when the tree was last opened (pref `tree.<agent id>`); it never goes backwards for a
// new game (earned below the mark counts as unseen). The badge shows on the Pets hotbar tab, the pet or farmer card and the SKILL TREE button.
const treeSeenMem = new Map();   // read the pref once per agent, not every frame
const treeSeen = a => { if (!treeSeenMem.has(a.id)) treeSeenMem.set(a.id, +pref.get('tree.' + a.id, 0) || 0); return treeSeenMem.get(a.id); };
const treeNew = a => !!a && !!a.tree && S.treePoints(s, a) > 0 && (S.treeEarned(s, a) > treeSeen(a) || S.treeEarned(s, a) < treeSeen(a));
const treeNewAny = () => !!s && s.agents.some(treeNew);
const treeBadge = () => `<i class="new tn">${t('ui.new')}</i>`;
function openTree(aid) {
  const a = s.agents.find(a => a.id === aid); if (!a) return;
  pref.set('tree.' + a.id, String(S.treeEarned(s, a))); treeSeenMem.set(a.id, S.treeEarned(s, a));
  tabsKey = ''; menuKey = ''; infoKey = ''; updateTabs();
  TUI.open(aid);
}
// one card of the drawer: icon, name, price or state. sub = price / state html; lvb = a small count at the right edge
function card({id, icon, name, sub = '', bar = null, state = '', act = false, lvb = '', title = '', extra = ''}) {
  const u = id.startsWith('tease:') ? null : id;
  return `<button class="card${state ? ' ' + state : ''}${selCard === id ? ' sel' : ''}${act ? ' act' : ''}" data-slot="${id}"${tipAttr(title)}>
    <span class="ic">${icon}</span><span class="nm">${name}</span>${lvb !== '' ? `<i class="lvb">${lvb}</i>` : ''}${bar === null ? '' : `<span class="cbar"><i style="width:${Math.round(Math.min(1, Math.max(0, bar)) * 100)}%"></i></span>`}<span class="sub">${sub}</span>${extra}${u && newCard.has(u) ? `<i class="new">${t('ui.new')}</i>` : ''}</button>`;
}
let newCard = new Set();   // slot ids that show a NEW badge in the open tab (filled by renderMenu from newSet)
const priceSub = c => `<span>${costHtml(c, true)}</span>`;
// a building card shows how long it takes to build, next to its price (Binaya, 2026-11-28: "Move the build time into the building's card")
const buildT = k => `<span class="btime">${ico(UI.clock, 18, false)}${secs(S.buildTime(s, k))}</span>`;
const hd = (text, extra = '') => `<div class="hd"><span>${text}</span>${extra}</div>`;
// drawer tabs (Plant, Build, Storage): one row pinned at the top of the card list, the last pick of each drawer kept (session + pref store).
// list = the tabs that hold something: [{id, label, fresh}]; fresh shows the NEW mark. One tab alone needs no row.
const dtabSel = {};
const dtabPick = (d, list) => { const want = dtabSel[d] ?? (dtabSel[d] = pref.get('dtab.' + d, '')); return (list.find(t => t.id === want) || list[0] || {}).id; };
const dtabHtml = (d, list, cur) => list.length < 2 ? '' : `<div class="dtabs">${list.map(dt => `<button class="sb${dt.id === cur ? ' on' : ''}" data-act="dtab" data-d="${d}" data-v="${dt.id}">${dt.label}${dt.fresh && dt.id !== cur ? `<i class="new">${t('ui.new')}</i>` : ''}</button>`).join('')}</div>`;
function dtabSet(d, v) { dtabSel[d] = v; pref.set('dtab.' + d, v); renderMenu.tab = null; menuKey = ''; }   // renderMenu.tab = null: the new tab starts at the top of its list
function plantedCounts() { const m = {}; let soil = 0; for (const t of S.plots(s)) { soil++; if (t.crop) m[t.crop.id] = (m[t.crop.id] || 0) + 1; } return {m, soil}; }
const lv = k => S.levelOf(s, k);
let menuKey = '';
// the Skills tab: the numbers of one entry ('farm', 'tools' or a skill id): level, its top, XP into the level and XP the level takes (0 at the top)
const TOTAL_ART = ['goods8', 8, 3, 7];   // the trophy: the Total level tile (the house reads like a building)
const TOTAL_MAX = SKILL_ORDER.length * MAX_LEVEL, TOOLS_MAX = TOOL_ORDER.length * (TIERS.length - 1);
function skNums(k) {
  if (k === 'farm') { const L = S.totalLevel(s); return {L, max: TOTAL_MAX, xp: L, need: TOTAL_MAX}; }   // the Total level: shown only, it opens nothing
  if (k === 'tools') { const L = TOOL_ORDER.reduce((a, t) => a + s.tools[t], 0); return {L, max: TOOLS_MAX, xp: L, need: TOOLS_MAX}; }
  const [L, xp, need] = S.levelInfo(s, k); return {L, max: MAX_LEVEL, xp, need};
}
const skText = n => `${n.L}/${n.max}`, skFrac = n => n.need ? n.xp / n.need : 1;
// patch the tiles, and the open pane's level / XP / bar, in place
function syncSkills() {
  if (!s || !menuOpen || tab !== 'skills') return;
  for (const el of $('grid').querySelectorAll('.skt[data-slot]')) {
    const i = el.querySelector('.skn'); if (!i) continue;
    const n = skNums(el.dataset.slot.slice(6)), k = skText(n) + '|' + Math.round(skFrac(n) * 100); if (el._k === k) continue; el._k = k;
    i.textContent = skText(n); const b = el.querySelector('.cbar i'); if (b) b.style.width = Math.round(skFrac(n) * 100) + '%';
  }
  const p = $('detail').querySelector('[data-skp]'); if (!p) return;
  const n = skNums(p.dataset.skp), k = skText(n) + '|' + Math.floor(n.xp) + '|' + n.need; if (p._k === k) return; p._k = k;
  p.querySelector('[data-skl]').textContent = t('ui.skills.level', {lv: skText(n)});
  p.querySelector('[data-skx]').textContent = n.need ? t('ui.skills.xp', {a: fmt(Math.floor(n.xp)), b: fmt(n.need)}) : t('ui.skills.max');
  p.querySelector('.gbar i').style.width = Math.round(skFrac(n) * 100) + '%';
}
function renderMenu() {
  if (!menuOpen || !s) return;
  if (volDrag || slideDrag) return;   // a redraw would detach the held track; volEnd clears menuKey so it redraws after release
  const pets = s.agents.filter(a => a.kind !== 'farmer'), fl = S.totalLevel(s), nk = [...newSet].join();
  let key, html = '';
  $('menu').dataset.tab = tab; $('menu').classList.toggle('tbl', tab === 'pets' && petView !== 'cards' && pets.length > 0); $('menu').classList.toggle('tsk', tab === 'pets' && petView === 'tasks' && pets.length > 0);   // the sheet needs a wider drawer
  newCard = new Set([...newSet].map(id => { const [k, v] = id.split(':'); return k === 'tool' ? (v === 'path' ? 'tool:road' : 'tool:' + v) : k === 'item' ? 'use:' + v : id; }));
  if (tab === 'crops') {
    const {m} = plantedCounts();
    const ALL = [...CROPS, ...ORCHARD], mOn = S.isUnlocked(s, 'sys:mastery');
    // the drawer's tabs: SEEDS (the 50 crops), ORCHARD (once bees open), TREES (sapling and bushes), ITEMS; an empty one is hidden (the tools are in the Build drawer)
    const ups = Object.keys(USES).filter(id => S.isUnlocked(s, 'item:' + id));
    const tz = teaserId(id => id.startsWith('item:'));
    const tabsVis = [['seeds', t('ui.plant.seeds'), 1, 0], ['orchard', t('ui.plant.orchard'), S.isUnlocked(s, 'build:hive'), 0], ['trees', t('ui.plant.trees'), S.isUnlocked(s, 'item:sapling'), 0],
      ['items', t('ui.plant.items'), ups.length, [...newCard].some(id => id.startsWith('use:'))]]
      .filter(t => t[2]).map(([id, label, , fresh]) => ({id, label, fresh}));
    const cur = dtabPick('crops', tabsVis);
    key = JSON.stringify([mOn && ALL.map(c => S.masteryStars(s, c.id)).join(''), tab, cur, tabsVis.map(t => t.id + t.fresh), tool, s.crops, m, lv('farming'), lv('beekeeping'), fl, selCard, ALL.map(c => S.canPay(s, {coins: c.unlock})), plantFilter, plantSort, Object.keys(s.cropsFound), s.cuts, s.items.sapling | 0, s.coins >= SAPLING_COST, Object.values(BUSHES).map(B => s.coins >= B.cut), ALL.map(c => S.cropAvailable(s, c).reason), S.hoeCost(s), s.coins >= S.hoeCost(s), s.coins >= ROAD.cost, s.coins >= FLOWER_COST, s.tools, Object.keys(USES).map(id => s.items[id] || 0), nk]);
    if (key === menuKey) return;
    html += dtabHtml('crops', tabsVis, cur);
    // the plants the player can plant or unlock now (rare seeds once found, land crops once that land is owned); a locked one only teases
    const inList = c => c.orchard ? S.isUnlocked(s, 'build:hive') : s.crops.includes(c.id) || !c.rare, cat = c => c.group;   // the orchard shows once bees open
    const sortBtn = `<button class="sb" data-act="csort">${t('ui.plant.sort', {by: td('ui.plant.sort_', plantSort).toUpperCase()})}</button>`;
    if (cur === 'seeds') {
      const tabsOn = ['shop', 'woods', 'flowers', 'rare', 'glass'].filter(g => ALL.some(c => cat(c) === g && (inList(c) || s.cropsFound[c.id])));
      if (plantFilter !== 'all' && plantFilter !== 'new' && !tabsOn.includes(plantFilter)) plantFilter = 'all';
      html += `<div class="cfil">${[['all', t('ui.plant.all')], ['new', t('ui.new')], ...tabsOn.map(g => [g, ({woods: NEEDS.shade.tab, flowers: NEEDS.bloom.tab})[g] || td('ui.plant.group_', g)])].map(([v, n]) => `<button class="sb${plantFilter === v ? ' on' : ''}" data-act="cfilter" data-v="${v}">${n}</button>`).join('')}${sortBtn}</div>`;
    } else if (cur === 'orchard') html += `<div class="cfil">${sortBtn}</div>`;
    const lvOf = c => c.orchard ? c.lvl + c.ord / 10 : c.tier ?? c.lvl, shown = c => plantFilter === 'all' || (plantFilter === 'new' ? !s.cropsFound[c.id] : cat(c) === plantFilter);
    const list = cur !== 'seeds' && cur !== 'orchard' ? [] : ALL.filter(c => !!c.orchard === (cur === 'orchard') && inList(c) && (cur === 'orchard' || shown(c))).sort((a, b) => plantSort === 'value' ? b.sell - a.sell || lvOf(a) - lvOf(b) : lvOf(a) - lvOf(b) || ALL.indexOf(a) - ALL.indexOf(b));
    // every plant shows; one not bought yet is greyed, one that cannot be bought now is only a silhouette
    for (const c of list) {
      const have = s.crops.includes(c.id), tr = `<span class="tr">${traitWord(c)}</span>` + (c.gh ? `<span class="tr" title="${t('ui.gh.glassTip')}">${ico(BUILDINGS.greenhouse.art, 16, false, '')}</span>` : ''), why = have ? null : S.cropAvailable(s, c).reason;
      // a plant that cannot be bought yet: its silhouette, no name (Binaya, 2026-11-28), and the first thing still needed to unlock it (Binaya, 2026-11-30)
      // a locked card shows a lock, the icon and the number only (Binaya, 2026-11-30: "Just use the icon with numbers and a lock symbol"); the info pane keeps the words
      if (why) { const nx = cropReqs(c).find(r => !r.done); html += card({id: 'crop:' + c.id, icon: ico(produceArt(c), 32), name: nx ? nx.card || nx.top : '', sub: nx && !nx.card ? nx.bot : '', state: 'locked sil'}); continue; }
      html += card({id: 'crop:' + c.id, icon: ico(produceArt(c), 32), name: c.name.toUpperCase(), lvb: have && m[c.id] ? m[c.id] : '', extra: (have && mOn ? `<span class="sts">${starsHtml(S.masteryStars(s, c.id))}</span>` : ''),
        sub: have ? tr + (c.seed ? priceSub({coins: S.seedCost(s, c)}) : t('ui.cost.free')) : tr + `<span>${t('ui.buy')} ${costHtml({coins: c.unlock}, true)}</span>`,
        act: tool === c.id, state: have ? '' : 'grey', title: have ? t('ui.plant.titleHave', {name: c.name}) : t('ui.plant.titleBuy', {name: c.name, n: c.unlock})});
    }
    if (cur === 'trees') {   // a sapling grows into a wild tree; a bush cutting is bought once, then each bush plants on grass
      html += card({id: 'tree:sapling', icon: itemIco('sapling', 32), name: t('ui.tool.sapling'), lvb: s.items.sapling || '', sub: s.items.sapling ? t('ui.tool.count', {n: fmt(s.items.sapling)}) : priceSub({coins: SAPLING_COST}), act: tool === 'sapling', title: t('ui.plant.sapling')});
      for (const [v, B] of Object.entries(BUSHES)) { if (!B.cut) continue; const own = s.cuts.includes(v), ok = lv('foraging') >= 1;
        html += card({id: 'tree:' + v, icon: itemIco(B.item, 32), name: B.name.toUpperCase(), state: own ? '' : 'grey', sub: own ? priceSub({coins: BUSH_PLANT}) : `<span>${t('ui.buy')} ${costHtml({coins: B.cut}, true)}</span>`, act: tool === 'bush:' + v, title: own ? t('ui.plant.bushOwn', {name: B.name}) : t('ui.plant.bushCut', {name: B.name})}); }
    } else if (cur === 'items') {
      for (const id of ups) html += card({id: 'use:' + id, icon: itemIco(id, 32), name: USES[id].name.toUpperCase(), sub: t('ui.tool.count', {n: fmt(s.items[id] || 0)}), state: s.items[id] ? '' : 'dim', act: tool === 'use:' + id, title: USES[id].name});
    } else if (!list.length) html += `<div class="note">${t('ui.plant.none')}</div>`;
    // the dim teaser for the next locked item sits in the ITEMS tab (the first tab when that one is hidden)
    if (tz && (tabsVis.some(t => t.id === 'items') ? cur === 'items' : cur === 'seeds')) html += teaserCard(tz);
  } else if (tab === 'storage') {
    const ids = Object.keys(ITEMS).filter(id => s.items[id]), used = S.storedCount(s), food = Math.floor(s.food) >= 1;   // pet food is listed as the item 'food' (it stays the number s.food)
    const gone = Object.keys(s.sell).filter(id => ITEMS[id] && !s.items[id]);   // "don't keep" items you have none of: still listed, so the mark can be undone
    const all = [...(food ? ['food'] : []), ...ids, ...gone], tabsVis = ITEM_TABS.filter(([t]) => all.some(id => storeTab(id) === t)).map(([id, label]) => ({id, label, fresh: false})), cur = dtabPick('storage', tabsVis);
    key = JSON.stringify([tab, cur, tabsVis.length, s.items, Math.floor(s.food), selCard, s.sell, nk]);
    if (key === menuKey) return;
    html = dtabHtml('storage', tabsVis, cur) + hd(`${ico(UI.box, 20, false)} ${t('ui.storage.stored', {n: fmt(used)})}`, `<span class="rw">${t('ui.storage.nolimit')}</span>`);
    for (const id of all.filter(id => storeTab(id) === cur)) html += card({id: 'item:' + id, icon: storeIco(id, 32), name: storeName(id).toUpperCase(), lvb: storeN(id) ? fmt(storeN(id)) : '', state: s.sell[id] ? 'dim' : '',
      sub: s.sell[id] ? t('ui.storage.soldOnPick') : coinI() + S.sellPrice(id), title: s.sell[id] ? t('ui.storage.notKept', {name: storeName(id)}) : storeName(id)});
    if (!ids.length && !gone.length) html += `<div class="note">${t('ui.storage.empty')}</div>`;
  } else if (tab === 'skills') {
    // a grid of icon tiles (Binaya, 2026-11-28): Total level, Tools, then every skill; a locked skill is grey with the skill level that opens it.
    // The numbers and bars are patched in place by syncSkills (XP ticks never redraw the grid), so a click is never lost.
    key = JSON.stringify([tab, selCard, fl, nk, TOOL_ORDER.map(t => s.tools[t])]);
    if (key === menuKey) return;
    const tile = (id, art, big, title, nums) => card({id, icon: ico(art, 32, true, '', big), name: '', state: 'skt', title, bar: skFrac(nums), sub: `<span class="skn">${skText(nums)}</span>`});
    html += tile('skill:farm', TOTAL_ART, 2, t('ui.skills.farm'), skNums('farm'));
    html += tile('skill:tools', toolArt('axe', s.tools.axe), 2, t('ui.skills.tools'), skNums('tools'));
    for (const k of SKILL_ORDER) {
      const at = reqText('skill:' + k);
      html += S.isUnlocked(s, 'skill:' + k) ? tile('skill:' + k, SKILLS[k].icon, 2, SKILLS[k].name, skNums(k))
        : card({id: 'skill:' + k, icon: ico(SKILLS[k].icon, 32, true, '', 2), name: '', state: 'skt grey', title: t('ui.skills.opens', {name: SKILLS[k].name, req: at}), sub: (r => r ? `<span class="lk">${lvTwo(r.skill, r.lvl)}${r.also ? lvTwo(r.also.skill, r.also.lvl) : ''}</span>` : '')(S.unlockReq('skill:' + k))});
    }
  } else if (tab === 'pets') {
    const farmer = s.agents.find(a => a.kind === 'farmer');
    const nests = S.builtOf(s, 'nest').length, kinds =Object.keys(PETS).filter(k => S.isUnlocked(s, 'egg:' + k));
    const homeFull = nests > 0 && S.homesFree(s) <= 0;
    key = JSON.stringify([tab, selCard, nests, S.homesUsed(s), fl, kinds.map(k => [S.eggCost(s, k), payK(S.eggCost(s, k)), S.eggLocked(s, k)]), s.eggs.length,
      petView === 'tasks' ? [taskPick, taskOpen, pets.map(taskStruct), farmer ? taskStruct(farmer) : 0] :   // the TASKS list patches energy, status and switches in place, so only its shape is in the key
      [pets.map(a => [a.name, a.baby, a.energy, a.speedLv, a.carryLv, a.mode, worksKey(a), S.petLevel(a), S.combatLevel(a), treeNew(a)]), farmer ? [farmer.mode, worksKey(farmer), treeNew(farmer)] : 0], nk, petView, areasOn, petView === 'sheet' ? [petSort, petRows(s, petSort).map(a => a.id)] : 0]);
    if (key === menuKey) return;
    let eggs = hd(`${ico(['items8', 8, 0, 0], 20)} ${t('ui.pets.eggs')}`, nests ? `<span class="rw">${t('ui.pets.homes', {a: S.homesUsed(s), b: nests})}</span>` : `<span class="rw">${t('ui.pets.nestFirst')}</span>`);
    if (homeFull) eggs += `<div class="note sm">${t('ui.pets.homeFull')}</div>`;
    for (const k of kinds) {
      const c = S.eggCost(s, k), n = pets.filter(a => a.kind === k).length, locked = S.eggLocked(s, k);
      eggs += card({id: 'egg:' + k, icon: ico(['items8', 8, EGG_COL[k], 0], 32), name: PETS[k].name.toUpperCase(), lvb: n || '', state: locked ? 'locked' : (!nests || homeFull || !S.canPay(s, c)) ? 'dim' : '',
        sub: locked ? (PETS[k].badge ? t('ui.pets.needsBadge') : lvTwo(PETS[k].found[0], PETS[k].found[1])) : priceSub(c), title: locked ? (PETS[k].badge ? t('ui.pets.titleBadge', {name: PETS[k].name, badge: BADGES[PETS[k].badge].name}) : t('ui.pets.titleNotFound', {name: PETS[k].name})) : t('ui.art.egg', {name: PETS[k].name})});
    }
    const tz = teaserId(id => id.startsWith('egg:')); if (tz) eggs += teaserCard(tz);
    let mine = hd(`${ico(ICON.heart, 20)} ${t('ui.pets.count', {n: pets.length})}`, pets.length ? `<span class="pv"><button class="sb${areasOn ? ' on' : ''}" data-act="areas" data-tip="${t('ui.pets.areasTip')}">${t('ui.pets.areas')}</button><button class="sb${petView === 'cards' ? ' on' : ''}" data-act="pview" data-v="cards">${t('ui.pets.cards')}</button><button class="sb${petView === 'sheet' ? ' on' : ''}" data-act="pview" data-v="sheet">${t('ui.pets.sheet')}</button><button class="sb${petView === 'tasks' ? ' on' : ''}" data-act="pview" data-v="tasks">${t('ui.pets.tasks')}</button></span>` : '');
    if (petView === 'tasks' && pets.length) mine += taskListHtml(s, farmer, pets);
    else if (farmer && (petView === 'cards' || !pets.length)) mine += card({id: 'farmer:' + farmer.id, icon: ico(FARMER.art, 32), name: t('ui.pets.you'), sub: workLabel(farmer).toUpperCase(), title: t('ui.pets.youTip'), extra: treeNew(farmer) ? treeBadge() : ''});
    if (!pets.length) mine += `<div class="note">${t('ui.pets.none')}</div>`;
    else if (petView === 'sheet') mine += petTableHtml(s, petSort);
    else if (petView === 'cards') for (const a of pets) {   // the TASKS view has its own card per pet (no second pet card under it)
      const d = PETS[a.kind];
      mine += card({id: 'pet:' + a.id, icon: ico(petArt(a), 32), lvb: S.petLevel(a), name: a.name.toUpperCase(), bar: Math.max(0, a.energy) / S.cyclesOf(a, s),
        sub: workLabel(a).toUpperCase(), title: t('ui.pets.cardTip', {name: a.name, kind: d.name.toLowerCase(), farm: S.petLevel(a), fight: S.combatLevel(a)}), extra: treeNew(a) ? treeBadge() : ''});
    }
    html = pets.length ? mine + eggs : eggs + mine;   // your pets first once you have some: they are what you come back to
  } else if (tab === 'farm') {
    const decor = DECOR_ORDER.filter(k => S.isUnlocked(s, 'build:' + k)), blds = BUILD_ORDER.filter(k => S.isUnlocked(s, 'build:' + k));
    // tabs by purpose (BUILD_TABS in data.js); a tab with nothing open is hidden, and the dim teaser sits in the tab of the building it shows
    const tz = teaserId(id => id.startsWith('build:') && id !== 'build:land'), tzCat = tz ? buildCat(tz.slice(6)) : '';   // land is not in this drawer: it is bought at the plus on a chunk edge
    const hasIn = c => Object.keys(UPGRADES).length && c === BUILD_TABS[0][0] || [...blds, ...decor].some(k => buildCat(k) === c);
    // the TOOLS tab comes last (hoe, path, clear, axe, pickaxe, flowers, bug net); the dim teaser of the next locked tool sits in it
    const toolsOn = ['hoe', 'road', 'clear', 'axe', 'pick', 'flower', 'net'].some(t => S.toolUnlocked(s, t)), tzTool = teaserId(id => id.startsWith('tool:'));
    const tabsVis = BUILD_TABS.filter(([c]) => hasIn(c) || c === tzCat && !toolsOn && !BUILD_TABS.some(([o]) => hasIn(o))).map(([id, label]) => ({id, label, fresh: [...blds, ...decor].some(k => buildCat(k) === id && newCard.has('build:' + k))}));
    if (toolsOn) tabsVis.push({id: 'tools', label: t('ui.build.tools'), fresh: [...newCard].some(id => id.startsWith('tool:'))});
    const cur = dtabPick('farm', tabsVis);
    key = JSON.stringify([tab, cur, tabsVis.map(t => t.id + t.fresh), tool, s.chunks.length, s.upgrades, fl, selCard, [...blds, ...decor].map(k => [S.buildingsOf(s, k).length, payK(S.buildCost(s, k))]), Object.entries(UPGRADES).map(([k, u]) => payK(u.cost)), s.coins >= 1, S.charmOf(s), nk,
      cur === 'tools' && [s.tools, s.buildings.length > 0, moveVia, S.hoeCost(s), s.coins >= S.hoeCost(s), s.coins >= ROAD.cost, s.coins >= FLOWER_COST, lv('catching'), tzTool, S.isUnlocked(s, 'sys:soil'), S.soilLevel(s), s.coins >= S.soilCost(S.soilLevel(s))]]);
    if (key === menuKey) return;
    html += dtabHtml('farm', tabsVis, cur);
    if (cur === 'tools') {
      const T = (t, id, icon, name, sub, title) => { if (S.toolUnlocked(s, t)) html += card({id, icon, name, sub, act: tool === t, title}); };
      T('hoe', 'tool:hoe', ico(hoeArt(), 32), t('ui.tool.hoe'), priceSub({coins: S.hoeCost(s)}), t('ui.build.hoeTip'));
      if (S.isUnlocked(s, 'sys:soil')) {
        const sl = S.soilLevel(s), st = soilTier(sl), max = sl >= SOIL.max, c = S.soilCost(sl);
        html += card({id: 'up:soil', icon: ico(['farmenv8', 8, 4, 0], 32), name: st.name.toUpperCase(), lvb: `LV ${sl}/${SOIL.max}`, sub: max ? t('ui.max') : priceSub({coins: c}), state: !max && s.coins < c ? 'dim' : '', title: st.name});
      } else {
        html += teaserCard('sys:soil');
      }
      T('road', 'tool:road', ico(PATH_ART, 32), t('ui.tool.path'), priceSub({coins: ROAD.cost}), t('ui.build.pathTip'));
      T('clear', 'tool:clear', ico(ICON.sign, 32), t('ui.tool.clear'), t('ui.cost.free'), t('ui.build.clearTip'));
      T('axe', 'tool:axe', ico(toolArt('axe', s.tools.axe), 32), t('ui.tool.axe'), TIERS[s.tools.axe].toUpperCase(), t('ui.build.axeTip'));
      T('pick', 'tool:pick', ico(toolArt('pick', s.tools.pick), 32), t('ui.tool.pick'), TIERS[s.tools.pick].toUpperCase(), t('ui.build.pickTip'));
      T('flower', 'tool:flower', ico(FLOWER_ART, 32), t('ui.build.flowers'), priceSub({coins: FLOWER_COST}), t('ui.build.flowerTip'));
      T('net', 'tool:net', ico(NET_ART, 32), t('ui.tool.net'), t('ui.build.catching', {n: lv('catching')}), t('ui.build.netTip'));
      if (s.buildings.length) html += card({id: 'tool:mover', icon: ico(UI.move, 32, false), name: t('ui.tool.mover'), sub: t('ui.cost.free'), act: tool === 'mover' || moveId(tool) != null && moveVia, title: t('ui.build.moverTip')});
      if (tzTool) html += teaserCard(tzTool);
    }
    for (const k of blds.filter(k => buildCat(k) === cur)) {
      const d = BUILDINGS[k], n = S.buildingsOf(s, k).length, max = S.atBuildMax(s, k), c = S.buildCost(s, k);
      html += card({id: 'build:' + k, icon: ico(d.art, 36), name: d.label.toUpperCase(), lvb: n ? (d.max ? `${n}/${d.max}` : `${n}`) : '', sub: max ? t('ui.max') : priceSub(c) + buildT(k),
        state: !max && !S.canPay(s, c) ? 'dim' : '', act: tool === 'build:' + k, title: d.label});
    }
    if (cur === BUILD_TABS[0][0]) for (const [k, u] of Object.entries(UPGRADES)) html += card({id: 'up:' + k, icon: ico(u.art, 32), name: u.label.toUpperCase(), sub: s.upgrades[k] ? t('ui.build.owned') : priceSub(u.cost), act: !!s.upgrades[k], state: !s.upgrades[k] && !S.canPay(s, u.cost) ? 'dim' : '', title: u.label});
    if (decor.some(k => buildCat(k) === cur)) {
      const ch = S.charmOf(s), cb = S.charmBonus(s);
      if (cur === 'decor') html += hd(`${ico(BUILDINGS.statue.art, 20)} ${t('ui.build.charm', {n: ch})}`, `<span class="gbar"><i style="width:${Math.round(100 * (cb >= CHARM.max ? 1 : (ch % CHARM.per) / CHARM.per))}%"></i></span><span class="rw">${t('ui.build.work', {n: cb})}</span>`);
      for (const k of decor.filter(k => buildCat(k) === cur)) {
        const d = BUILDINGS[k], n = S.buildingsOf(s, k).length, max = S.atBuildMax(s, k), c = S.buildCost(s, k);
        html += card({id: 'build:' + k, icon: ico(d.art, 32), name: d.label.toUpperCase(), lvb: n ? (d.max ? `${n}/${d.max}` : `${n}`) : '', sub: max ? t('ui.max') : priceSub(c) + buildT(k),
          state: (!max && !S.canPay(s, c)) ? 'dim' : '', act: tool === 'build:' + k, title: t('ui.build.charmTip', {name: d.label, n: d.decor})});
      }
    }
    if (tz && (tabsVis.some(t => t.id === tzCat) ? cur === tzCat : cur === tabsVis[0]?.id)) html += teaserCard(tz);
  } else if (tab === 'log') {
    const done = GOALS.map(g => goalDone(s, g)), nDone = done.filter(Boolean).length, next = nextGoals(s, 3);
    const jr = RUI.journal(s, openPage);
    const mOn = S.isUnlocked(s, 'sys:mastery'), mTot = mOn ? S.masteryTotal(s) : 0;
    key = JSON.stringify([tab, done, s.log, selCard, s.claimed, showDone, openPage, fl, nk, jr.key, s.cropsFound, mTot, mOn && openPage === 'mastery' && Object.values(s.almanac).map(a => a.n).join()]);
    if (key === menuKey) return;
    const goalRow = (g, i, tag) => `<button class="card goalrow${done[GOALS.indexOf(g)] ? ' got' : ''}" data-gotab="${g.tab && tabOpen(g.tab) ? g.tab : ''}"${(g.unlock || '').startsWith('tool:') ? ' data-dtab="tools"' : ''}><b>${tag}</b><span>${g.text}</span><span class="rw">${rewardHtml(g.reward)}</span></button>`;
    html = hd(`${ico(UI.page, 20, false)} ${t('ui.log.nextUp')}`, `<span class="rw">${t('ui.log.doneOf', {a: nDone, b: GOALS.length})}</span>`);
    html += next.length ? next.map((g, i) => goalRow(g, i, i ? '' : t('ui.log.next'))).join('') : `<div class="note">${t('ui.log.allDone')}</div>`;
    html += `<button class="card goalrow" data-guide="journal"><b>${ico(UI.book, 20, false, '')}</b><span>${t('ui.log.guide')}</span></button>`;
    if (nDone) html += `<button class="card goalrow more" data-slot="goals:done"><span>${showDone ? t('ui.log.hide', {n: nDone}) : t('ui.log.show', {n: nDone})}</span></button>` + (showDone ? GOALS.map((g, i) => done[i] ? goalRow(g, i, t('ui.done')) : '').join('') : '');
    // collection pages: a row each (once something of it is open or found); each opens to its cards
    const pageOpen = {crops: 1, fish: S.isUnlocked(s, 'skill:fishing'), forage: S.isUnlocked(s, 'skill:foraging'), ores: S.isUnlocked(s, 'skill:mining'), made: S.isUnlocked(s, 'skill:crafting'),
      critters: S.isUnlocked(s, 'skill:catching'), pets: S.isUnlocked(s, 'tab:pets'), trade: S.isUnlocked(s, 'build:mill')};
    html += hd(t('ui.log.collection'));
    for (const p of LOG_PAGES) {
      const got = p.ids.filter(id => s.log[id]).length, full = !!s.claimed['log:' + p.id] || pageDone(s, p);
      if (!got && !pageOpen[p.id]) continue;
      html += `<button class="hd" data-slot="page:${p.id}" data-tip="${t('ui.log.pagePays', {reward: rewardText(p.reward)})}"><span>${openPage === p.id ? '- ' : '+ '}${p.name.toUpperCase()} ${got}/${p.ids.length}</span>${bar(got / p.ids.length)}<span>${full ? t('ui.done') : rewardHtml(p.reward)}</span></button>`;
      if (openPage === p.id) for (const id of p.ids) { const e = logEntry(id);
        html += card({id: 'log:' + id, icon: s.log[id] ? ico(e.art, 32) : ico(UI.lock, 20, false), name: s.log[id] ? e.name.toUpperCase() : t('ui.unknown'), lvb: s.log[id] ? fmt(s.log[id]) : '', state: s.log[id] ? '' : 'dim', title: s.log[id] ? e.name : t('ui.log.notFound')}); }
    }
    // PLANTS n/50: every plant in roster order; the ones not picked yet are a dark shape with a ?
    const nFound = S.plantsFound(s);
    html += `<button class="hd" data-slot="page:plants" data-tip="${t('ui.log.plantsTip')}"><span>${openPage === 'plants' ? '- ' : '+ '}${t('ui.log.plants', {a: nFound, b: CROPS.length})}</span>${bar(nFound / CROPS.length)}</button>`;
    if (openPage === 'plants') for (const c of CROPS) {
      const got = !!s.cropsFound[c.id];
      html += card({id: 'plant:' + c.id, icon: ico(produceArt(c), 32) + (got ? '' : '<i class="qm">?</i>'), name: got ? c.name.toUpperCase() : t('ui.unknown'), state: got ? '' : 'locked',
        sub: got ? `<span class="tr">${traitWord(c)}</span><span class="tr">${CWHERE[c.group]}</span><span>${coinI()}${fmt(c.sell)}</span>` : '', title: got ? `${c.name}: ${c.desc}` : t('ui.log.notPicked')});
    }
    // ORCHARD n/8: the orchard plants whose fruit has been picked once (shown once bees open)
    if (S.isUnlocked(s, 'build:hive')) {
      const nOrch = ORCHARD.filter(c => s.cropsFound[c.id]).length;
      html += `<button class="hd" data-slot="page:orchard" title="${t('ui.log.orchardTip')}"><span>${openPage === 'orchard' ? '- ' : '+ '}${t('ui.log.orchard', {a: nOrch, b: ORCHARD.length})}</span>${bar(nOrch / ORCHARD.length)}</button>`;
      if (openPage === 'orchard') for (const c of ORCHARD) {
        const got = !!s.cropsFound[c.id];
        html += card({id: 'plant:' + c.id, icon: ico(produceArt(c), 32) + (got ? '' : '<i class="qm">?</i>'), name: got ? c.name.toUpperCase() : t('ui.unknown'), state: got ? '' : 'locked',
          sub: got ? `<span class="tr">${itemIco(c.honey, 18)}${ITEMS[c.honey].name.toUpperCase()}</span><span>${coinI()}${fmt(c.sell)}</span>` : '', title: got ? `${c.name}: ${c.desc}` : t('ui.log.notPicked')});
      }
    }
    // MASTERY n/174: the star marks (rewards), then every plant with its stars (open from the Mastery level)
    if (mOn) {
      const title = S.masteryTitle(s);
      html += `<button class="hd" data-slot="page:mastery" data-tip="${t('ui.log.masteryTip')}"><span>${openPage === 'mastery' ? '- ' : '+ '}${t('ui.log.mastery', {a: mTot, b: S.MASTERY_TOTAL})}</span>${bar(mTot / S.MASTERY_TOTAL)}<span>${title ? title.toUpperCase() : ico(STAR_ART.full, 18, false, '')}</span></button>`;
      if (openPage === 'mastery') {
        for (const mk of MASTERY_MARKS) html += `<div class="note mk${mTot >= mk.n ? ' got' : ''}">${ico(mTot >= mk.n ? STAR_ART.gold : STAR_ART.empty, 18, false, '')}<b>${mk.n}</b><span>${mk.text}</span>${mk.reward.coins ? `<span class="cp">${coinI()}${fmt(mk.reward.coins)}</span>` : ''}</div>`;
        for (const c of [...CROPS, ...ORCHARD]) {
          const got = !!s.cropsFound[c.id], st = S.masteryStars(s, c.id), n = S.pickedOf(s, c.id);
          html += card({id: 'mast:' + c.id, icon: ico(produceArt(c), 32) + (got ? '' : '<i class="qm">?</i>'), name: got ? c.name.toUpperCase() : t('ui.unknown'), state: got ? '' : 'locked',
            sub: got ? `<span class="sts">${starsHtml(st)}</span>${st >= 3 ? '' : `<span>${fmt(n)}/${fmt(S.masteryNeedsOf(c.id)[st])}</span>`}` : '', title: got ? t('ui.log.starsTip', {name: c.name, n: st}) : t('ui.log.notPicked')});
        }
      }
    }
    html += jr.html;   // Sky Routes: Badges and Field Guide
  } else {
    key = JSON.stringify([tab, keysOpen, s.stats, Math.floor((Date.now() - lastSaved) / 10000), readOnly, nightLook, cinePref, dayPart(), uiZ(), pref.get('ui', '1'), window.uiMaxZ, theme(), gfxPref(), view ? view.gfx.tier : '', logNew(), LAYO.available(), LAYO.changed()]);
    if (key === menuKey) return;
    if (keysOpen) html = kbHtml(); else
    html = `<div class="set"><button class="sb" data-act="title">${t('ui.set.title')}</button><button class="sb" data-act="cam">${t('ui.set.cam')}</button><button class="sb" data-act="guide">${t('ui.set.guide')}</button><button class="sb wn" data-act="wnew">${t('ui.wn')}${logNew() ? `<i class="new">${t('ui.new')}</i>` : ''}</button><button class="sb" data-act="keys">${t('ui.set.controls')}</button></div>
      <div class="set"><span>${t('ui.set.sound')}</span>${[['master', t('ui.set.master')], ['music', t('ui.set.music')], ['sfx', t('ui.set.effects')]].map(([k, n]) => `<div class="vol" data-vol="${k}"><span>${n}</span><div class="vtrack" role="slider" aria-label="${t('ui.set.volume', {name: n})}" aria-valuemin="0" aria-valuemax="100"><i></i><u></u></div><b></b></div>`).join('')}</div>
      <div class="set"><button class="sb" data-act="export">${t('ui.set.export')}</button><button class="sb" data-act="import">${t('ui.set.import')}</button><button class="sb" data-act="paste">${t('ui.set.paste')}</button><button class="sb" data-act="reset">${t('ui.set.newFarm')}</button>
        <p>${readOnly ? t('ui.set.notSaving') : lastSaved ? t('ui.set.savedAgo', {ago: secs((Date.now() - lastSaved) / 1000)}) : ''}${t('ui.set.savesStay')}</p></div>
      <div class="set"><span>${t('ui.set.display')}</span>${[['bright', t('ui.set.bright'), t('ui.set.brightAria')], ['ui', t('ui.set.uiSize'), t('ui.set.uiSizeAria')]].map(([k, n, a]) => { const L = slideVals(k); return `<div class="vol vw"><span>${n}</span><div class="vtrack" data-slide="${k}" tabindex="0" role="slider" aria-label="${a}" aria-valuemin="${Math.round(L[0] * 100)}" aria-valuemax="${Math.round(L[L.length - 1] * 100)}"><i></i><u></u>${k === 'ui' ? uiCrisp().map(c => `<s style="left:${Math.round(1000 * (c - L[0]) / (L[L.length - 1] - L[0] || 1)) / 10}%"></s>`).join('') : ''}</div><b></b></div>`; }).join('')}<button class="sb${window.uiAuto ? ' on' : ''}" data-act="uiauto">${t('ui.set.uiAuto', {state: window.uiAuto ? t('ui.on') : t('ui.off')})}</button>${LAYO.available() ? `<button class="sb" data-act="rlayout"${LAYO.changed() ? '' : ' disabled'}>${t('ui.set.resetLayout')}</button>` : ''}<p>${t('ui.set.displayNote')}</p></div>
      <div class="set"><button class="sb" data-act="theme">${t('ui.set.theme', {mode: td('ui.set.theme_', theme()).toUpperCase()})}</button><button class="sb${nightLook ? ' on' : ''}" data-act="night">${t('ui.set.night', {state: nightLook ? t('ui.on') : t('ui.off')})}</button><p>${t('ui.set.dayNote', {part: dayPart(), min: DAY / 60})}</p></div>
      <div class="set"><button class="sb" data-act="gfx">${t('ui.set.gfx', {mode: td('ui.set.gfx_', gfxPref()).toUpperCase()})}</button><p>${gfxPref() === 'auto' ? t('ui.set.gfxAuto', {tier: td('ui.set.gfx_', (view ? view.gfx.tier : 'high')).toUpperCase()}) : t('ui.set.gfxFixed')}</p></div>
      <div class="set"><button class="sb${cinePref ? ' on' : ''}" data-act="cine">${t('ui.set.cine', {state: cinePref ? t('ui.on') : t('ui.off')})}</button><p>${t('ui.set.cineNote')}</p></div>
      <div class="set"><p>${t('ui.set.stats', {harvested: fmt(s.stats.harvested), caught: fmt(s.stats.caught), chopped: fmt(s.stats.chopped || 0), mined: fmt(s.stats.mined || 0), orders: fmt(s.stats.orders || 0), trips: fmt(s.stats.trips || 0), honey: fmt(s.stats.honey || 0), critters: fmt(s.stats.critters || 0), flowers: fmt(s.stats.flowers || 0), earned: fmt(s.stats.earned), cooked: fmt(s.stats.cooked), version: VERSION})}</p></div>`;
  }
  menuKey = key;
  const g = $('grid'), st = renderMenu.tab === tab ? g.scrollTop : 0, fk = document.activeElement && g.contains(document.activeElement) && document.activeElement.dataset.slide;
  if (renderMenu.tab === tab && isScrolling(g)) { menuKey = ''; return; }   // never wipe innerHTML mid-scroll (kills momentum); catch up once scroll settles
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
const CWHERE = {shop: t('ui.where.shop'), woods: t('ui.where.woods'), flowers: t('ui.where.flowers'), rare: t('ui.where.rare'), orchard: t('ui.where.orchard'), glass: t('ui.where.glass')};
// trait names and their one line (traitWord, traitText) live in data.js, shared with the Guide: cards are narrow, so a key plant says INGREDIENT there
// volume sliders (Settings): patched in place, so a drag is never interrupted by a redraw
function syncVol() {
  for (const v of document.querySelectorAll('.vol[data-vol]')) {   // the sound rows only: the DISPLAY rows below keep their own label (a cached UI size label once showed "0%")
    const x = A.getVolume(v.dataset.vol), p = Math.round(x * 100);
    v.querySelector('i').style.width = p + '%'; v.querySelector('u').style.left = p + '%'; v.querySelector('b').textContent = p + '%'; v.querySelector('.vtrack').setAttribute('aria-valuenow', p);
  }
  for (const tk of document.querySelectorAll('.vtrack[data-slide]')) {   // brightness and UI size: stepped sliders
    const k = tk.dataset.slide, L = slideVals(k), drag = slideDrag && slideDrag.t === tk, i = drag ? slideDrag.i : slideIdx(k), row = tk.parentNode;
    const val = k === 'ui' && !drag ? window.uiSize || 1 : L[i], span = L[L.length - 1] - L[0], p = span > 0 ? Math.max(0, Math.min(100, Math.round(1000 * (val - L[0]) / span) / 10)) : 0, b = row.querySelector('b');   // the real size when it is not 5%-aligned (a crisp snap)
    row.querySelector('i').style.width = p + '%'; row.querySelector('u').style.left = p + '%'; tk.setAttribute('aria-valuenow', Math.round(val * 100));
    if (k === 'ui') { const c = uiIsCrisp(val), txt = Math.round(val * 100) + '%', key = (c ? 'c' : 'n') + txt; if (b.dataset.k !== key) { b.dataset.k = key; b.className = 'vb2'; b.innerHTML = (c ? `<small>${t('ui.set.crisp')}</small>` : '') + txt; } }
    else b.textContent = Math.round(L[i] * 100) + '%';
  }
}
// stepped sliders (Settings > DISPLAY). bright: 50-150% in 5% steps, a CSS filter on the farm canvas (nothing set at 100%).
// ui: only the sizes that fit this screen (uiSizes); a drag shows the step and applies it on release, because applyUI rebuilds every icon.
const briPref = () => { const v = +pref.get('bright', '1'); return v >= 0.5 && v <= 1.5 ? v : 1; };
const applyBright = () => { const b = briPref(), c = $('view'); if (c) c.style.filter = Math.abs(b - 1) < 1e-6 ? '' : `brightness(${b})`; };
const slideVals = k => k === 'ui' ? uiSizes() : Array.from({length: 21}, (_, i) => Math.round((0.5 + i * 0.05) * 100) / 100);
const slideIdx = (k, v = k === 'ui' ? window.uiSize || 1 : briPref()) => { const L = slideVals(k); let b = 0; L.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(L[b] - v)) b = i; }); return b; };
let slideDrag = null, volDrag = null;
function slideSet(k, i, commit) {   // pick step i; bright applies at once, ui only on commit
  const v = slideVals(k)[i];
  if (k === 'bright') { pref.set('bright', String(v)); applyBright(); }
  else if (commit) {   // a picked size turns AUTO off; a pick within 3% of a crisp size lands on it
    const c = uiCrisp().find(x => Math.abs(x - v) <= 0.03 + 1e-9), w = c || v;
    if (Math.abs(w - (window.uiSize || 1)) > 1e-6 || window.uiAuto) { window.uiWant = w; pref.set('ui', String(Math.round(w * 10000) / 10000)); onResize(); menuKey = ''; }
  }
  syncVol();
}
applyBright();
// everything a skill unlocks, by level: [level, name, kind, text, art]
function unlocksOf(k) {
  const star = UI.star, out = PERKS[k].map(([L, text]) => [L, text.split(':')[0], 'perk', text, star]);
  for (const u of S.skillUnlocks(k)) { if (u.kind !== 'unlock') continue; const i = unlockInfo(u.id); out.push([u.lvl, i.name, 'unlock', t('ui.perk.unlock', {name: i.name}), i.art]); }   // what UNLOCKS (data.js) opens at each level
  if (k === 'petcare') for (const id of EXPEDITION_ORDER) out.push([EXPEDITIONS[id].fl, EXPEDITIONS[id].name, 'unlock', t('ui.perk.expedition', {name: EXPEDITIONS[id].name}), ICON.star]);
  if (k === 'farming') for (const u of S.skillUnlocks('farming')) if (u.kind === 'crop') { const c = S.cropById[u.id.slice(5)], n = td('ui.perk.type_', c.group); out.push([u.lvl, n, 'crop', t('ui.perk.cropType', {name: n}), produceArt(c)]); }   // plant types, not single seeds
  if (k === 'beekeeping') for (const c of ORCHARD) if (c.bk > 1) out.push([c.bk, c.name, 'crop', t('ui.perk.orchard', {name: c.name}), produceArt(c)]);
  if (k === 'fishing') for (const f of FISH) if (f.lvl > 1) out.push([f.lvl, f.name, 'fish', t('ui.perk.fish', {name: f.name}), f.art]);
  if (k === 'foraging') { for (const B of Object.values(BUSHES)) { if (B.lvl > 1) out.push([B.lvl, ITEMS[B.item].name, 'item', t('ui.perk.pick', {name: ITEMS[B.item].name.toLowerCase()}), ITEMS[B.item].art]); if (B.rare) out.push([B.rare.lvl, ITEMS[B.rare.item].name, 'item', t('ui.perk.rare', {name: ITEMS[B.rare.item].name}), ITEMS[B.rare.item].art]); } }
  if (k === 'mining') for (const o of ORES) if (o.lvl > 1) out.push([o.lvl, ITEMS[o.id].name, 'item', t('ui.perk.rock', {name: ITEMS[o.id].name.toLowerCase()}), ITEMS[o.id].art]);
  const tools = new Set();
  for (const [id, r] of Object.entries(RECIPES)) if (r.station === k && r.lvl > 1) {
    if (r.out.tool) { const tier = TIERS[r.out.tool[1]]; if (!tools.has(tier)) { tools.add(tier); out.push([r.lvl, t('ui.perk.tools', {tier}), 'recipe', t('ui.perk.toolsAt', {tier}), toolArt(r.out.tool[0], r.out.tool[1])]); } }
    else { const it = r.out.items && ITEMS[Object.keys(r.out.items)[0]]; out.push([r.lvl, r.name, 'recipe', t('ui.perk.recipe', {name: r.name}), it ? it.art : r.out.food ? ICON.food : star]); }
  }
  if (k === 'catching') for (const id of CRITTER_ORDER) { const C = CRITTERS[id]; if (C.lvl > 1) out.push([C.lvl, C.name, 'critter', C.when === 'night' ? t('ui.perk.critterNight', {name: C.name}) : t('ui.perk.critter', {name: C.name}), C.art[0]]); }
  if (k === 'mining') out.push([PETS.mole.found[1], t('ui.perk.mole'), 'pet', t('ui.perk.moleEggs'), ['items8', 8, EGG_COL.mole, 0]]);
  if (k === 'brewing') out.push([PETS.beetle.found[1], t('ui.perk.beetle'), 'pet', t('ui.perk.beetleEggs'), ['items8', 8, EGG_COL.beetle, 0]]);
  return out.sort((a, b) => a[0] - b[0]);
}
// one-time rewards, as icons (Journal tab) or words (toasts)
const rewardHtml = r => [r.coins ? coinI() + fmt(r.coins) : '', r.food ? foodI() + r.food : '', ...Object.entries(r.items || {}).map(([id, n]) => itemIco(id, 16) + n)].filter(Boolean).join(' ');
const rewardText = r => [r.coins ? t('ui.reward.coins', {n: fmt(r.coins)}) : '', r.food ? t('ui.reward.food', {n: r.food}) : '', ...Object.entries(r.items || {}).map(([id, n]) => t('ui.reward.item', {name: ITEMS[id].name.toLowerCase(), n}))].filter(Boolean).join(', ');
// a toast's reward: coins and food, and the items folded into one count when there are several kinds ("11 items")
const rewardShort = r => { const it = Object.entries(r.items || {}), n = it.reduce((a, [, k]) => a + k, 0);
  return [r.coins ? t('ui.reward.coins', {n: fmt(r.coins)}) : '', r.food ? t('ui.reward.food', {n: r.food}) : '', it.length > 1 ? t('ui.reward.items', {n}) : it.length ? t('ui.reward.item', {name: ITEMS[it[0][0]].name.toLowerCase(), n}) : ''].filter(Boolean).join(', '); };
// time of day, for Settings and the clock
function dayPart() {
  const d = Math.floor(s.time / DAY) + 1, p = (s.time % DAY) / DAY, n = nightness(s.time);
  return t('ui.day', {n: d, part: td('ui.part.', (n >= 1 ? 'night' : n > 0 ? (p < 0.75 ? 'evening' : 'dawn') : p < 0.29 ? 'morning' : 'afternoon'))});
}
let nightLook = pref.get('night', '1') !== '0';
// graphics tier: bramble.gfx = auto | low | medium | high (per device, not in the farm save); bramble.gfx.auto = the tier Auto stepped down to; ?gfx=low|medium|high forces one for tests
const GFX_PICKS = ['auto', 'low', 'medium', 'high'], gfxQuery = new URLSearchParams(location.search).get('gfx');
const gfxPref = () => { const v = ls.get('bramble.gfx'); return GFX_PICKS.includes(v) ? v : 'auto'; };
let cinePref = pref.get('cine', '0') === '1', cineForce = false;   // cineForce: a test turned the orbit on (test pages never orbit by themselves)
// UI size: index.html's applyUI() zooms the page by uiZ (the 3D view is zoomed back). Screen points (mouse, projected
// world points, getBoundingClientRect) are real px: divide by uiZ before using them as CSS positions.
// The choices are the wanted size; applyUI picks the real zoom so one UI pixel is a whole number of device pixels (window.uiPxDev).
// every UI size this screen takes: one UI pixel = n whole device px (n = 1, 2, 3 ...), from 50% (or the smallest step above it) to 400%
const uiZ = () => window.uiZ || 1, scrW = () => innerWidth / uiZ();
// the UI SIZE slider: every 5% from 50% to the biggest size that fits (applyUI: uiMaxZ); the crisp sizes (one UI pixel = whole device px) get ticks
const uiSizes = () => { const L = [], mx = window.uiMaxZ || 1; for (let v = 0.5; v < mx + 1e-6; v += 0.05) L.push(Math.round(v * 100) / 100); return L; };
const uiCrisp = () => { const d = devicePixelRatio || 1, mx = window.uiMaxZ || 1, L = []; for (let n = 1; n / (2 * d) <= mx + 0.003; n++) { const v = n / (2 * d); if (v > 0.497) L.push(v); } return L; };
const uiIsCrisp = v => uiCrisp().some(c => Math.abs(c - v) < 0.0051);
let showDone = false;   // Log tab: finished milestones folded away
// the status plate (top left): coins, pet food once pets are open, and the quest list under them (updateQuests)
// a wallet number counts to its new value (about .4 s, ease-out, a bigger jump takes a little longer up to .5 s); only the text node
// changes, the icon markup is written once, so nothing under the pointer is replaced. Test pages and reduced motion jump at once.
const wCnt = [], calmNum = matchMedia('(prefers-reduced-motion: reduce)');
let walletRaf = 0;
function wCount(el, icon, to) {
  let c = wCnt.find(x => x.el === el);
  if (!icon) { el.textContent = ''; if (c) c.n = null; return; }
  if (!c) wCnt.push(c = {el, icon: '', n: null, cur: to, from: to, to, t0: 0});
  if (c.icon !== icon || !c.n) { c.icon = icon; el.innerHTML = icon; c.n = document.createTextNode(fmt(to)); el.append(c.n); c.cur = c.from = c.to = to; return; }
  if (c.to === to) return;
  if (TEST || calmNum.matches) { c.cur = c.from = c.to = to; c.n.nodeValue = fmt(to); return; }
  c.from = c.cur; c.to = to; c.t0 = 0; c.dur = Math.min(500, 350 + Math.log10(1 + Math.abs(to - c.cur)) * 30);
  if (!walletRaf) walletRaf = requestAnimationFrame(walletNumTick);
}
function walletNumTick(now) {
  walletRaf = 0; let more = false;
  for (const c of wCnt) {
    if (!c.n || c.cur === c.to) continue;
    if (!c.t0) c.t0 = now;
    const p = Math.min(1, (now - c.t0) / c.dur), e = 1 - (1 - p) * (1 - p) * (1 - p);   // ease-out (cubic)
    c.cur = p >= 1 ? c.to : Math.floor(c.from + (c.to - c.from) * e + (c.to > c.from ? 0 : 0.999));
    const txt = fmt(c.cur); if (c.n.nodeValue !== txt) c.n.nodeValue = txt;
    if (p < 1) more = true;
  }
  if (more) walletRaf = requestAnimationFrame(walletNumTick);
}
function updateWallet() {
  const pf = S.isUnlocked(s, 'tab:pets'), f = pf ? `${foodI()}${fmt(s.food)}` : '', c = `${coinI()}${fmt(s.coins)}`, k = f + c;
  if (updateWallet.k === k) return; updateWallet.k = k;
  wCount($('wFood'), pf ? foodI() : '', s.food); wCount($('wCoins'), coinI(), s.coins);
  // a number that changed hops
  if (updateWallet.f !== undefined && updateWallet.f !== f) replay($('wFood'), 'a-hop');
  if (updateWallet.c !== undefined && updateWallet.c !== c) replay($('wCoins'), 'a-hop');
  updateWallet.f = f; updateWallet.c = c;
}

function missing(c) {
  const out = [];
  if (s.coins < (c.coins || 0)) out.push(t('ui.reward.coins', {n: fmt(c.coins - s.coins)}));
  if (s.food < (c.food || 0)) out.push(t('ui.reward.food', {n: fmt(c.food - s.food)}));
  for (const [id, n] of Object.entries(c.items || {})) if ((s.items[id] || 0) < n) out.push(t('ui.need.item', {n: n - (s.items[id] || 0), name: ITEMS[id].name.toLowerCase()}));
  return out.length ? t('ui.need.more', {list: out.join(', ')}) : '';
}

// ---------- INFO panel ----------
let infoKey = '';
const bbtn = (attrs, label, on = false, dis = false) => `<button class="tbtn${on ? ' on' : ''}" ${attrs} ${dis ? 'disabled' : ''}>${label}</button>`;
// MOVE and SELL sit at the bottom of every building's panel. SELL needs a second tap within SELL_ARM_MS: the button turns into
// "SELL FOR <refund>? CONFIRM" (patched in place, so the tap that follows is never lost to a redraw).
const SELL_ARM_MS = 4000;
let sellArm = null;   // {id, until}
const sellArmed = b => !!sellArm && sellArm.id === b.id && performance.now() < sellArm.until;
const refundHtml = r => costHtml(r).replace(t('ui.cost.free'), coinI() + '0');
const SELL_NO = {house: t('ui.sell.house'), away: t('ui.sell.away'), homes: t('ui.sell.homes')};
function sellBtn(b) {
  const why = S.sellProblem(s, b), r = S.sellRefund(s, b), site = !!b.build;
  if (why) return `<button class="tbtn sl" data-sellb="${b.id}" disabled><span>${t('ui.sell.sell')}</span><span class="c">${SELL_NO[why]}</span></button>`;
  if (sellArmed(b)) return `<button class="tbtn sl arm" data-sellb="${b.id}"><span>${site ? t('ui.sell.cancelFor') : t('ui.sell.sellFor')} ${refundHtml(r)}?</span><span>${t('ui.sell.confirm')}</span></button>`;
  return `<button class="tbtn sl" data-sellb="${b.id}"><span>${site ? t('ui.sell.cancelBuild') : t('ui.sell.sell')}</span><span class="c">${refundHtml(r)}</span></button>`;
}
const actsRow = b => `<div class="acts"><div class="two"><button class="tbtn mv" data-move="${b.id}"><span>${t('ui.b.move')}</span></button><button class="tbtn mv" data-rot="${b.id}"><span>${t('ui.b.rotate')}</span></button></div>${sellBtn(b)}</div>`;
// the SELL button's look follows the arm timer without redrawing the panel
function syncSell() {
  const el = $('info').querySelector('[data-sellb]'); if (!el || !s) return;
  const b = s.buildings.find(x => x.id === +el.dataset.sellb); if (!b) return;
  if (el.classList.contains('arm') !== sellArmed(b)) el.outerHTML = sellBtn(b);
}
// the nest section of a pet's panel: a nest with a pet shows the pet AND its nest (Binaya, 2026-11-30: "When we click on a nest with a pet, we don't
// get nest details and pet details, we only get pet details."): the nest's own text, homes and eggs, and its MOVE / ROTATE / SELL row
function nestSec(b) {
  const r = buildingBody(b), i = r.indexOf('|'), rf = S.sellRefund(s, b);
  const body = r.slice(i + 1).replace(/<b>[\s\S]*?<\/b>/, '');   // the section title already names it
  return {key: r.slice(0, i) + ':' + [b.x, b.z, b.r || 0, S.sellProblem(s, b), rf.coins, sellArmed(b)].join(':'), html: isec(BUILDINGS[b.kind].label.toUpperCase(), '', body + actsRow(b))};
}
function buildingInfo(b) {
  const r = buildingBody(b), i = r.indexOf('|'), rf = S.sellRefund(s, b);
  return r.slice(0, i) + ',' + [b.x, b.z, b.r || 0, S.sellProblem(s, b), rf.coins, !!b.build].join('') + r.slice(i) + actsRow(b);
}
function buildingBody(b) {
  const d = BUILDINGS[b.kind], head = `<div class="itext"><b>${ico(d.art, 28)}${d.label.toUpperCase()}</b>`;
  if (b.build) {
    const left = b.build.need - b.build.t;
    return [b.id, 'site', Math.ceil(left)].join() + `|${head}${t('ui.b.building')}</div>
      <div class="irow"><span>${ico(UI.clock, 18, false)}</span>${bar(b.build.t / b.build.need)}</div>
      <div class="cells"><span class="w">${t('ui.b.left', {time: secs(left)})}</span></div>`;
  }
  if (b.rb) {   // moved: it does no work until it is rebuilt (storage and homes still count)
    const left = b.rb.t;
    return [b.id, 'rb', Math.ceil(left)].join() + `|${head}${t('ui.b.rebuildNote')}</div>
      <div class="irow"><span>${ico(UI.clock, 18, false)}</span>${bar(1 - b.rb.t / b.rb.total)}</div>
      <div class="cells"><span class="w">${t('ui.b.rebuilding', {time: secs(left)})}</span></div>`;
  }
  if (b.kind === 'greenhouse') {
    // one greenhouse: its inside is its own place (ENTER). The short lines are what it gives to every plant inside.
    const n = s.gh.chunks.length;
    return [b.id, 'gh', n].join() + `|${head}${d.blurb}</div>
      ${bbtn('data-ghenter="1"', `<span>${t('ui.b.enter')}</span>`)}
      <div class="cells"><span class="w">${t('ui.gh.size', {n, m: GH_GRID * GH_GRID})}</span></div>
      <div class="cells"><span class="w">${t('ui.gh.grow', {n: Math.round((GREENHOUSE.growMul - 1) * 100)})}</span><span class="w">${t('ui.gh.dry')}</span><span class="w">${t('ui.gh.day')}</span><span class="w">${t('ui.b.luck', {n: GREENHOUSE.luck})}</span><span class="w">${t('ui.gh.special')}</span><span class="w">${t('ui.gh.only')}</span></div>`;
  }
  if (d.store) {
    const used = S.storedCount(s);
    return [b.id, used].join() + `|${head}${d.blurb}</div>
      <div class="cells"><span class="w">${ico(UI.box, 18, false)} ${t('ui.storage.stored', {n: fmt(used)})}</span></div>${bbtn('data-goto="storage"', `<span>${t('ui.b.openStorage')}</span>`)}`;
  }
  if (S.isWorkshop(b)) {   // Mill, Jam house, Press, Loom: a queue of goods, a level, an upgrade
    const L = b.lv, r = RECIPES[b.recipe], need = r ? S.recipeCount(r) : 0, working = !!r && b.items.length >= need, pick = r && S.recipePick(s, r), out = b.out || [];
    const pct = working ? Math.round(100 * b.t / r.time) : 0, full = !!r && out.length >= S.OUT_CAP, up = S.wsUpgradeCost(b), why = S.wsUpgradeProblem(s, b), at = L < WS_MAX ? WS_MADE[L] : 0, slots = wsSlots(L);
    const status = !r ? t('ui.status.idleWs') : full ? t('ui.status.outFull') : working ? t('ui.status.making', {name: ITEMS[b.recipe].name.toLowerCase(), pct}) : b.reserved.length ? t('ui.status.onWay') : pick ? t('ui.status.hauler') : t('ui.status.waitIng');
    const goods = TRADE.filter(g => g.ws === b.kind), probs = goods.map(g => S.recipeProblem(s, b, g.id));
    const needsOf = g => g.needs.map(([id, n]) => `<span class="cp">${itemIco(id, 16)}${n}</span>`).join('');
    return [b.id, b.queue.join('.'), b.items.length, b.reserved.length, Math.round(20 * b.t / (r ? r.time : 1)), L, b.made, b.loop, !!pick, out.length, why, up ? payK({coins: up.coins, items: up.items}) : 0, probs.join('.')].join() + `|${head}${status}.</div>
      <div class="irow"><span>${ico(SKILLS.crafting.icon, 18)}</span>${bar(working ? b.t / r.time : 0)}</div>
      <div class="cells"><span title="${t('ui.ws.levelTip')}">${t('ui.ws.level', {a: L, b: WS_MAX})}</span><span title="${t('ui.ws.madeTip')}">${t('ui.ws.made', {n: fmt(b.made)})}</span><span>${t('ui.ws.queue', {a: b.queue.length, b: slots})}</span><span>${t('ui.ws.speed', {n: wsSpeed(L).toFixed(2)})}</span>${out.length ? `<span class="w">${t('ui.ws.outBox')} ${itemIco(out[0], 18)}${out.length}/${S.OUT_CAP}</span>` : ''}</div>
      ${L < WS_MAX ? `<div class="irow"><span>${ico(UI.star, 18, false)}</span>${bar(Math.min(1, b.made / at))}</div>` : ''}
      ${b.queue.map((id, i) => bbtn(`data-wunq="${i}" data-id="${b.id}"`, `<span>${itemIco(id, 16)}${ITEMS[id].name.toUpperCase()}</span><span class="c">${t('ui.ws.remove')}</span>`, i === 0)).join('')}
      ${b.queue.length ? bbtn(`data-wloop="${b.id}"`, `<span>${t('ui.ws.repeat')}</span><span class="c">${b.loop ? t('ui.on') : t('ui.off')}</span>`, b.loop) : ''}
      ${goods.map((g, i) => { const p = probs[i], tag = p === 'locked' ? reqHtml('rec:' + g.id) : p === 'level' ? ico(UI.lock, 16, false) + t('ui.ws.lv', {n: g.wl}) : needsOf(g);
        return bbtn(`data-wq="${g.id}" data-id="${b.id}"`, `<span>${ico(g.art, 16)}${g.name.toUpperCase()}</span><span class="c">${tag}</span>`, false, !!p || b.queue.length >= slots); }).join('')}
      ${L < WS_MAX ? bbtn(`data-wup="${b.id}"`, `<span>${t('ui.ws.upgrade', {n: L + 1})}</span><span class="c">${why === 'made' ? t('ui.ws.goods', {a: fmt(b.made), b: at}) : why === 'locked' ? reqHtml('ws:' + (L + 1)) : costHtml({coins: up.coins, items: up.items}, true)}</span>`, false, !!why) : ''}
      <div class="itext small">${t('ui.ws.note')}</div>`;
  }
  if (d.wagon) {   // Market wagon: 3 contracts of goods and crops
    const w = s.wagon, mk = S.makeableGoods(s).length;
    const prizeOf = p => !p ? '' : p.kind === 'part' ? `<span class="w">${t('ui.wagon.prize')} ${Object.entries(p.items).map(([id, n]) => itemIco(id, 16) + n).join('')}</span>` : p.kind === 'seed' ? `<span class="w">${t('ui.wagon.prizeSeed', {name: S.cropById[p.id].name.toUpperCase()})}</span>` : `<span class="w">${t('ui.wagon.prizeFree', {name: BUILDINGS[p.id].label.toUpperCase()})}</span>`;
    const rows = w.c.map(c => `<div class="order"><div class="cells">${c.gold ? `<span class="w">${t('ui.wagon.gold')}</span>` : ''}${c.lines.map(l => `<span class="w">${itemIco(l.item, 20)}${t('ui.wagon.line', {n: l.n, name: ITEMS[l.item].name.toUpperCase(), have: fmt(s.items[l.item] || 0)})}</span>`).join('')}</div>
      <div class="cells"><span class="w">${t('ui.wagon.pays')} ${coinI()}${fmt(c.coins)}${c.xp ? ` · ${t('ui.wagon.xp', {n: fmt(c.xp)})}` : ''}</span>${prizeOf(c.prize)}<span class="w">${ico(UI.clock, 18, false)} ${t('ui.b.left', {time: secs(c.left)})}</span></div>
      ${bbtn(`data-wdeliver="${c.id}"`, `<span>${t('ui.deliver')}</span>`, false, !!S.wagonProblem(s, c.id))}</div>`).join('');
    return [b.id, w.c.map(c => [c.id, Math.ceil(c.left / 5), c.lines.map(l => Math.min(l.n, s.items[l.item] || 0)).join('/')].join(':')).join(';'), mk, Math.ceil(w.gap / 5), w.c.length].join() + `|${head}${d.blurb}</div>
      ${rows || `<div class="itext">${mk ? t('ui.wagon.noneNow', {time: secs(Math.max(0, w.gap))}) : t('ui.wagon.noneYet')}</div>`}
      <div class="itext small">${t('ui.wagon.note')}</div>`;
  }
  if (S.isStation(b)) {
    const r = RECIPES[b.recipe], need = r ? S.recipeCount(r) : 0, working = !!r && b.items.length >= need, sk = d.station, L = lv(sk);
    const verb = {cooking: t('ui.verb.cooking'), crafting: t('ui.verb.crafting'), brewing: t('ui.verb.brewing')}[sk];
    const pick = r && S.recipePick(s, r);
    const out = b.out || [], full = !!r && !!r.out.items && out.length >= S.OUT_CAP;
    const status = !r ? (b.kind === 'bench' ? t('ui.status.idleBench') : t('ui.status.stopped'))
      : full ? t('ui.status.outFull') : working ? t('ui.status.verb', {verb, pct: Math.round(100 * b.t / r.time)}) : b.reserved.length ? t('ui.status.onWay') : pick ? t('ui.status.hauler') : t('ui.status.waitIng');
    // tool recipes: only the next tier of each tool shows (a tool is made once); recipes with fish wait for Fishing
    const fishOpen = S.isUnlocked(s, 'skill:fishing');
    const list = S.isStation(b) ? recipesFor(b.kind).filter(id => { const q = RECIPES[id]; return b.recipe === id || ((!q.out.tool || s.tools[q.out.tool[0]] === q.out.tool[1] - 1) && (fishOpen || !q.needs.some(n => n.kind === 'fish'))); }) : [];
    const needs = r ? r.needs.map(q => q.id ? `${itemIco(q.id, 18)}${q.n} ` : td('ui.need.', (q.distinct ? 'diff' : 'any') + (q.n > 1 ? 'Many' : 'One'), {n: q.n, kind: q.kind})).join(' + ') : '';
    return [b.id, b.recipe, b.items.join(), b.reserved.length, r ? Math.round(20 * b.t / r.time) : 0, L, !!pick, list.join(), JSON.stringify(s.tools), out.length, s.battle.recipes.join()].join() + `|${head}${status}.</div>
      <div class="irow"><span>${ico(SKILLS[sk].icon, 18)}</span>${bar(working ? b.t / r.time : need ? b.items.length / need : 0)}</div>
      <div class="cells"><span class="w">${b.items.map(id => itemIco(id, 20)).join('') || t('ui.station.empty')}</span>${needs ? `<span class="w">${t('ui.station.needs')} ${needs}</span>` : ''}${out.length ? `<span class="w">${t('ui.ws.outBox')} ${itemIco(out[0], 18)}${out.length}/${S.OUT_CAP}</span>` : ''}</div>
      ${list.map(id => { const q = RECIPES[id], why = S.recipeProblem(s, b, id);
        const tag = why === 'level' ? lvTag(sk, q.lvl) : why === 'tool' ? t('ui.station.otherBench') : why === 'ribbons' ? ico(UI.lock, 16, false) + t('ui.station.ribbons') : t('ui.station.secs', {n: q.time});
        return bbtn(`data-recipe="${id}" data-id="${b.id}"`, `<span>${q.out.tool ? ico(toolArt(...q.out.tool), 16) : ''}${q.name.toUpperCase()}</span><span class="c">${tag}</span>`, b.recipe === id, !!why); }).join('')}
      ${list.some(id => S.recipeProblem(s, b, id) === 'ribbons') ? `<div class="itext small">${t('ui.station.ribbonStall')}</div>` : ''}
      ${r ? bbtn(`data-recipe="-" data-id="${b.id}"`, `<span>${t('ui.station.stop')}</span><span class="c">${t('ui.station.itemsBack')}</span>`) : ''}
      <div class="itext small">${r ? r.blurb : d.blurb}</div>`;
  }
  if (b.kind === 'board') {
    const rows = s.orders.map(o => {
      const have = s.items[o.item] || 0, it = ITEMS[o.item];
      const reward = `${coinI()}${fmt(o.coins)}${o.bonus ? ' + ' + (o.bonus[0] === 'food' ? foodI() : itemIco(o.bonus[0], 18)) + o.bonus[1] : ''}`;
      return `<div class="order"><div class="cells"><span class="w">${itemIco(o.item, 20)}${t('ui.order.line', {n: o.n, name: it.name.toUpperCase(), have: fmt(have)})}</span><span class="w">${t('ui.wagon.pays')} ${reward} · ${t('ui.order.xp', {n: o.xp, skill: SKILLS[o.skill].name.toUpperCase()})}</span></div>
        ${o.state === 'deliver' ? `<div class="cells"><span class="w">${t('ui.order.carrying', {a: o.items.length, b: o.n})}</span></div>`
          : bbtn(`data-deliver="${o.id}"`, `<span>${t('ui.deliver')}</span><span class="c">${itemIco(o.item, 16)}${o.n}</span>`, false, have < o.n)}
        ${bbtn(`data-skip="${o.id}"`, `<span>${t('ui.order.skip')}</span>`)}</div>`;
    }).join('');
    return [b.id, JSON.stringify(s.orders.map(o => [o.id, o.state, o.items.length, s.items[o.item] || 0]))].join() + `|${head}${d.blurb}</div>
      ${rows || `<div class="itext">${t('ui.order.none')}</div>`}
      <div class="itext small">${t('ui.order.note')}</div>`;
  }
  if (b.kind === 'ring') {   // the Battle Ring: every Sky Route run starts here (route, party, bag, meal, START), with the badges and the run status
    const vp = RUI.panel(s), bt = s.battle;
    return [b.id, bt.badges.length, bt.ribbons, vp.key].join() + `|${head}${d.blurb}</div>
      <div class="cells"><span class="w">${t('ui.ring.badges', {a: bt.badges.length, b: Object.keys(BADGES).length})}</span><span class="w">${t('ui.ring.ribbons', {n: fmt(bt.ribbons)})}</span>${bt.run ? `<span class="w">${t('ui.ring.run')}</span>` : ''}</div>` + vp.html;
  }
  if (b.kind === 'balloon') {
    if (s.trip) {
      const e = EXPEDITIONS[s.trip.to], crew = s.trip.crew.map(id => s.agents.find(a => a.id === id)).filter(Boolean);
      return [b.id, 'trip', Math.ceil(e.time - s.trip.t)].join() + `|${head}${t('ui.balloon.away', {name: e.name.toLowerCase()})}</div>
        <div class="irow"><span>${ico(UI.clock, 18, false)}</span>${bar(s.trip.t / e.time)}</div>
        <div class="cells"><span class="w">${t('ui.balloon.backIn', {time: secs(e.time - s.trip.t)})}</span><span class="w">${crew.map(a => ico(petArt(a), 18) + a.name.toUpperCase()).join(' ')}</span></div>
        <div class="itext small">${t('ui.balloon.openNote')}</div>`;
    }
    const fl = S.levelOf(s, 'petcare'), dest = EXPEDITIONS[tripTo] ? tripTo : EXPEDITION_ORDER[0], e = EXPEDITIONS[dest];
    const pets = s.agents.filter(a => a.kind !== 'farmer'), crew = [...tripCrew].filter(id => pets.some(a => a.id === id && S.canCrew(a)));
    const why = S.tripProblem(s, dest, crew);
    const msg = {level: t('ui.balloon.level', {n: e.fl, you: fl}), crew: crew.length ? t('ui.balloon.upTo', {n: MAX_CREW}) : t('ui.balloon.takes'), food: t('ui.balloon.needsFood', {n: e.food * crew.length})}[why] || t('ui.balloon.foodFor', {n: e.food * crew.length});
    return [b.id, dest, crew.join(), fl, s.food >= e.food * Math.max(1, crew.length), pets.map(a => a.mode + S.canCrew(a)).join(), (b.out || []).length].join() + `|${head}${d.blurb}</div>
      ${(b.out || []).length ? `<div class="cells"><span class="w">${t('ui.balloon.loot')} ${b.out.slice(0, 6).map(id => itemIco(id, 18)).join('')} ${b.out.length}</span></div>` : ''}
      ${EXPEDITION_ORDER.map(id => { const x = EXPEDITIONS[id], lock = fl < x.fl;
        return bbtn(`data-dest="${id}"`, `<span>${x.name.toUpperCase()}</span><span class="c">${lock ? lvTag('petcare', x.fl) : clock(x.time)}</span>`, dest === id); }).join('')}
      <div class="itext small">${lootText(e)}</div>
      <div class="jobs">${pets.map(a => bbtn(`data-crew="${a.id}"`, `<span>${ico(petArt(a), 16)}${a.name.toUpperCase()}</span>`, crew.includes(a.id), !S.canCrew(a))).join('') || `<div class="itext">${t('ui.balloon.noPets')}</div>`}</div>
      ${bbtn('data-send="1"', `<span>${t('ui.balloon.send')}</span><span class="c">${foodI()}${e.food * crew.length}</span>`, false, !!why)}
      <div class="itext small">${msg} ${t('ui.balloon.cant')}</div>`;
  }
  if (b.kind === 'yard') {
    const tr = s.agents.filter(a => a.kind !== 'farmer' && S.enabledWorks(a).includes('training'));
    return [b.id, tr.map(a => a.id + ':' + S.petLevel(a)).join()].join() + `|${head}${d.blurb}</div>
      <div class="cells"><span class="w">${tr.length ? t('ui.yard.training', {list: tr.map(a => a.name.toUpperCase() + ' ' + t('ui.skills.lv', {n: S.petLevel(a)})).join(', ')}) : t('ui.yard.nobody')}</span></div>
      <div class="itext small">${t('ui.yard.note', {time: PET_LV.yardTime, xp: PET_LV.yard})}</div>${bbtn('data-goto="pets"', `<span>${t('ui.yard.openPets')}</span>`)}`;
  }
  if (b.kind === 'fishpond') {
    const who = s.agents.find(a => a.job && a.job.pond === b);
    return [b.id, b.farmer, who && who.id].join() + `|${head}${d.blurb}</div>
      <div class="cells"><span class="w">${who ? (who.kind === 'farmer' ? t('ui.pond.you') : t('ui.pond.pet', {name: who.name.toUpperCase()})) : t('ui.pond.nobody')}</span></div>
      ${bbtn(`data-pondfarmer="${b.id}"`, `<span>${t('ui.pond.farmer')}</span><span class="c">${b.farmer !== false ? t('ui.on') : t('ui.off')}</span>`, b.farmer !== false)}
      <div class="itext small">${t('ui.pond.note')}</div>`;
  }
  if (d.hive) {
    const fd = S.hiveFeed(s, b), rate = S.hiveRate(s, b), jars = Math.floor(b.honey), none = fd.n <= 0, hid = fd.honey, left = jars >= HIVE.max || none ? 0 : (Math.ceil(b.honey + 1e-9) - b.honey) / rate;
    return [b.id, jars, Math.round(fd.n * 4), hid, Math.round(left / 5)].join() + `|${head}${d.blurb}</div>
      <div class="irow"><span>${itemIco(hid, 18)}</span>${bar(b.honey / HIVE.max)}</div>
      <div class="cells"><span class="w">${none ? t('ui.hive.none') : jars >= HIVE.max ? t('ui.full') : t('ui.hive.next', {time: secs(left)})}</span><span class="w">${itemIco(hid, 16)}${ITEMS[hid].name.toUpperCase()}</span><span class="w">${t('ui.hive.jars', {a: jars, b: HIVE.max})}</span></div>
      <div class="itext small">${none ? t('ui.hive.noneNote', {n: HIVE.reach}) : t('ui.hive.note', {nectar: +fd.n.toFixed(2), max: HIVE.flowers})} ${t('ui.hive.collect')}</div>`;
  }
  if (d.quarry) {
    const lvl = b.lv | 0, up = S.quarryUpCost(b), loads = Math.floor(b.ore), left = loads >= QUARRY.max ? 0 : (Math.ceil(b.ore + 1e-9) - b.ore) * S.quarryTime(s, b), can = !!up && S.canPay(s, up) && !S.quarryUpProblem(s, b);
    return [b.id, loads, lvl, Math.round(left / 5), can, up ? payK(up) : 0].join() + `|${head}${d.blurb}</div>
      <div class="irow"><span>${itemIco('stone', 18)}</span>${bar(b.ore / QUARRY.max)}</div>
      <div class="cells"><span class="w">${loads >= QUARRY.max ? t('ui.full') : t('ui.quarry.next', {time: secs(left)})}</span><span class="w">${t('ui.quarry.loads', {a: loads, b: QUARRY.max})}</span><span class="w">${t('ui.ws.level', {a: lvl, b: QUARRY.up.length})}</span></div>
      ${up ? bbtn(`data-qup="${b.id}"`, `<span>${t('ui.quarry.upgrade')}</span><span class="c">${costHtml(up, true)}</span>`, false, !can) : `<div class="itext small">${t('ui.quarry.maxed')}</div>`}
      <div class="itext small">${t('ui.quarry.note', {n: QUARRY.stone})}</div>`;
  }
  if (d.decor) return [b.id, S.charmOf(s)].join() + `|${head}${d.blurb}</div>
    <div class="cells"><span class="w">${t('ui.b.charmPlus', {n: d.decor})}</span><span class="w">${t('ui.b.farmCharm', {n: S.charmOf(s)})}</span><span class="w">${t('ui.b.petsWork', {n: S.charmBonus(s)})}</span></div>
    <div class="itext small">${t('ui.b.charmNote', {per: CHARM.per, max: CHARM.max})}</div>`;
  if (d.arcade) {   // arcade cabinet: PLAY, best score and the bonus for beating it
    const cost = S.arcadeCost(s), ar = s.arcade, bn = ARCADE_BONUS[b.kind], run = ar.runs[b.kind], mine = !!run, can = mine || s.coins >= cost, got = ar.beat[b.kind], fixed = !CAB[b.kind].ready;
    return [b.id, ar.best[b.kind], got, ar.plays[b.kind], cost, can, mine, ar.tickets, fixed, mine ? run.floor : 0].join() + `|${head}${d.blurb}</div>
      <div class="cells"><span class="w">${t('ui.arcade.best', {a: ar.best[b.kind], b: ARCADE.floors})}</span><span class="w">${t('ui.arcade.runs', {n: fmt(ar.plays[b.kind])})}</span><span class="w">${t('ui.arcade.tickets', {n: fmt(ar.tickets)})}</span></div>
      <div class="unl${got ? ' got' : ''}"><b>${got ? t('ui.arcade.got') : t('ui.arcade.bonus')}</b>${bn.text}</div>
      ${fixed ? `<div class="itext small">${t('ui.arcade.repair')}</div>` : `<div class="prim">${bbtn(`data-play="${b.kind}"`, mine ? `<span>${t('ui.arcade.continue')}</span><span class="c">${t('ui.arcade.runOn', {n: run.floor})}</span>` : `<span>${t('ui.arcade.play')}</span><span class="c">${coinI()}${fmt(cost)}</span>`, false, !can)}</div>`}
      <div class="itext small">${t('ui.arcade.run', {n: ARCADE.floors})} ${got ? t('ui.arcade.cleared') : t('ui.arcade.clearAll', {n: ARCADE.floors})} ${t('ui.arcade.pays')}</div>`;
  }
  if (b.kind === 'nest') return [b.id, s.eggs.length, S.homesUsed(s), S.homesTotal(s)].join() + `|${head}${d.blurb}</div><div class="cells"><span class="w">${t('ui.pets.homes', {a: S.homesUsed(s), b: S.homesTotal(s)})}</span><span class="w">${t('ui.nest.eggs', {n: s.eggs.length})}</span></div>${bbtn('data-goto="pets"', `<span>${t('ui.yard.openPets')}</span>`)}`;
  return b.id + `|${head}${d.blurb}</div>`;
}
// Plant Mastery in a plant's info: its stars, the picks to the next star and what that star gives (open from the Mastery level)
const STAR_GIVES = [t('ui.star.xp', {n: Math.round(MASTERY.xp * 100)}), t('ui.star.coins', {n: Math.round(MASTERY.coin * 100)}), t('ui.star.sign')];
function masteryRow(c, have) {
  if (!have || !S.isUnlocked(s, 'sys:mastery')) return '';
  const st = S.masteryStars(s, c.id), n = S.pickedOf(s, c.id);
  return `<div class="stl"><span>${starsHtml(st)}</span><b>${st >= 3 ? t('ui.star.mastered') : fmt(n) + '/' + fmt(S.masteryNeedsOf(c.id)[st])}</b>${st < 3 ? `<span>${t('ui.star.n', {n: st + 1})}</span><b>${STAR_GIVES[st]}</b>` : ''}</div>`;
}
const RUI_BADGE = id => { const t = BADGES[id].text; return t + '.'; };
const lootText = e => t('ui.loot.brings', {list: [...new Set(e.loot.map(([id]) => id.startsWith('seed:') ? t('ui.loot.seeds') : id.startsWith('egg:') ? t('ui.loot.eggs', {name: PETS[id.slice(4)].name.toLowerCase()}) : id === 'coins' ? t('ui.loot.coins') : ITEMS[id].name.toLowerCase()))].join(', ')});
// the work-priority list of one pet or the farmer (ON/OFF, drag grips, sub-tasks): in the drawer's detail pane, and in the #tasks popover
// which work groups show their sub-tasks: one set for every pet and the farmer, a UI preference in localStorage (not in the save). A group is folded unless its id is in the set.
const taskUnfold = new Set((() => { try { const v = JSON.parse(ls.get('bramble.ui.taskFold') || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch (e) { return []; } })());
function taskFoldToggle(w) {
  if (taskUnfold.has(w)) taskUnfold.delete(w); else taskUnfold.add(w);
  try { localStorage.setItem('bramble.ui.taskFold', JSON.stringify([...taskUnfold])); } catch (e) {}
}
const foldable = e => e.subs.length >= 2;
function worksHtml(a) {
  const d = PETS[a.kind], away = a.mode === 'away';
  const subHtml = e => !foldable(e) || !taskUnfold.has(e.w) ? '' : `<div class="wsubs">${e.subs.map(x => `<div class="srow${x.on ? '' : ' off'}" data-w="${e.w}" data-j="${x.j}" data-id="${a.id}"><span class="wgrip" ${away ? '' : 'tabindex="0" role="button"'} aria-label="${t('ui.works.move', {name: SUB_LABELS[x.j]})}">${ico(UI.grip2, 16, false)}</span>${bbtn(`data-stog="${x.j}" data-w="${e.w}" data-id="${a.id}"`, `<span>${x.on ? t('ui.on') : t('ui.off')}</span>`, x.on, away)}<span class="wn">${SUB_LABELS[x.j].toUpperCase()}</span></div>`).join('')}</div>`;
  const foldHtml = e => {
    if (!foldable(e)) return '';
    const open = taskUnfold.has(e.w), n = e.subs.filter(x => x.on).length;
    return `<span class="wfold" data-fold="${e.w}" role="button" aria-expanded="${open}">${!open && n < e.subs.length ? `<span class="wcnt">${n}/${e.subs.length}</span>` : ''}${ico(open ? UI.arrowDown : UI.arrow, 16, false)}</span>`;
  };
  return a.works.map((e, i) => `<div class="wrow${e.on ? '' : ' off'}${away ? ' away' : ''}" data-w="${e.w}" data-id="${a.id}"><div class="wtop"><span class="wgrip" ${away ? '' : 'tabindex="0" role="button"'} aria-label="${t('ui.works.move', {name: WORK_LABELS[e.w]})}">${ico(UI.grip, 16, false)}</span>${bbtn(`data-tog="${e.w}" data-id="${a.id}"`, `<span>${e.on ? t('ui.on') : t('ui.off')}</span>`, e.on, away)}<span class="wn"${foldable(e) ? ` data-fold="${e.w}"` : ''}><span class="wk">${i + 1}</span>${WORK_LABELS[e.w].toUpperCase()}${d && e.w === d.fav ? ' ' + ico(ICON.heart, 14) : ''}</span>${foldHtml(e)}</div>${subHtml(e)}</div>`).join('');
}
// a skill's pane: the level line, the XP bar (patched in place by syncSkills) and the rows "level -> what it opens": the ones you have are dim with a check, the next one is lit
function skBlock(k) {
  const n = skNums(k);
  return `<div data-skp="${k}"><div class="hd"><span data-skl>${t('ui.skills.level', {lv: skText(n)})}</span><i class="hn" data-skx>${n.need ? t('ui.skills.xp', {a: fmt(Math.floor(n.xp)), b: fmt(n.need)}) : t('ui.skills.max')}</i></div><div class="irow"><span>${ico(UI.star, 18, false, '')}</span>${bar(skFrac(n))}</div></div>`;
}
function skRows(list, L, locked) {
  const nx = locked ? null : list.find(u => u[0] > L);   // every row of the next level is lit
  return list.map(u => { const got = !locked && u[0] <= L;
    return `<div class="unl skr${got ? ' done' : nx && u[0] === nx[0] ? ' next' : ''}"><b>${t('ui.skills.lv', {n: u[0]})}</b><span class="uic">${ico(u[4], 20, false, '')}</span><span class="utx">${u[3]}</span><span class="uck">${got ? ico(UI.check, 20, false, '') : ''}</span></div>`; }).join('');
}
function infoFor(id, split = false) {
  if (!id) return null;
  if (id.startsWith('tease:')) { const u = id.slice(6), a = unlockInfo(u), r = S.unlockReq(u); return [id, S.totalLevel(s)].join() + `|<div class="itext"><b>${ico(UI.lock, 20, false)}${a.name.toUpperCase()}</b>${t('ui.info.opensAt', {req: reqHtml(u, true), you: S.levelOf(s, r.skill)})}</div>`; }
  const [kind, v] = id.split(':');
  if (kind === 'tree') {
    if (v === 'sapling') return [id, s.items.sapling | 0, tool === 'sapling'].join() + `|<div class="itext"><b>${itemIco('sapling', 24)}${t('ui.tool.sapling')}</b>${t('ui.info.sapling', {n: SAPLING_COST})}</div>`;
    const B = BUSHES[v], own = s.cuts.includes(v);
    return [id, own, tool === 'bush:' + v].join() + `|<div class="itext"><b>${itemIco(B.item, 24)}${B.name.toUpperCase()}</b>${own ? t('ui.info.bushOwn', {n: BUSH_PLANT, name: ITEMS[B.item].name.toLowerCase()}) : t('ui.info.bushBuy', {cut: fmt(B.cut), n: BUSH_PLANT})}</div>`;
  }
  if (kind === 'crop' || ((kind === 'plant' || kind === 'mast') && s.cropsFound[v])) {
    const c = S.cropById[v], have = s.crops.includes(v), lvLock = S.cropLocked(s, c), gl = !have && !lvLock ? S.cropAvailable(s, c) : null;
    if (kind === 'crop' && !have && S.cropAvailable(s, c).reason) {   // locked: the silhouette and how to unlock it
      const rq = cropReqs(c), buy = !c.rare && c.unlock ? `<span>${coinI()}${t('ui.info.reqBuy')}</span><b>${costHtml({coins: c.unlock}, true)}</b>` : '';
      return [id, ...rq.map(r => r.prog + (r.done ? '+' : ''))].join() + `|<div class="isil">${ico(produceArt(c), 48)}</div><div class="itext"><b>${t('ui.unknown')}</b>${t('ui.info.toUnlock')}</div><div class="stl ureq">` +
        rq.map(r => `<span>${r.lbl}</span><b>${r.done ? ico(UI.check, 16, false, '') : r.prog}</b>`).join('') + buy + '</div>';
    }
    if (c.orchard) {   // an orchard plant: grows, then fruits on a timer, never watered; its honey type is its own
      const bkLock = !!gl && gl.reason === 'skill';
      return [id, have, tool === v, S.canPay(s, {coins: c.unlock}), lvLock, bkLock, lv('beekeeping'), S.canReplant(s), S.masteryStars(s, v), S.pickedOf(s, v)].join() + `|<div class="itext"><b>${ico(produceArt(c), 24)}${t('ui.info.orchardName', {name: c.name.toUpperCase()})}</b>${c.desc} ${t('ui.info.feeds')}${have ? '' : lvLock ? ' ' + t('ui.info.opensFl', {n: c.lvl}) : bkLock ? ' ' + t('ui.info.needsBk', {n: c.bk, you: lv('beekeeping')}) : ' ' + t('ui.info.seedsUnlock', {n: fmt(c.unlock)})}</div><div class="stl">
        <span>${ico(UI.clock, 18, false)}${t('ui.info.growsIn')}</span><b>${clock(c.grow)}</b><span>${ico(UI.clock, 18, false)}${t('ui.info.fruitEvery')}</span><b>${clock(c.fruitEvery)}</b>
        <span>${ico(ICON.drop, 18)}${t('ui.info.watering')}</span><b>${t('ui.info.none')}</b><span>${itemIco(c.honey, 18)}${t('ui.info.honey')}</span><b>${ITEMS[c.honey].name.toUpperCase()}</b>
        <span>${ico(ICON.seeds, 18)}${t('ui.info.seedCost')}</span><b>${S.seedCost(s, c) || t('ui.cost.free')}</b><span>${ico(produceArt(c), 18)}${t('ui.info.pickGives')}</span><b>x${PLOT_YIELD}</b>
        ${have && !S.canReplant(s) ? `<span>${ico(ICON.sign, 18)}${t('ui.info.replanting')}</span><b>${t('ui.info.seedShed')}</b>` : ''}<span>${coinI()}${t('ui.info.sellsFor')}</span><b>${t('ui.info.each', {n: c.sell})}</b><span>${ico(UI.star, 18, false)}${t('ui.info.farmingXp')}</span><b>${c.xp}</b><span>${foodI()}${t('ui.info.petFood')}</span><b>${c.food}</b></div>${masteryRow(c, have)}`;
    }
    const gLock = !!gl && gl.reason === 'harvest';
    const n = c.regrow || 1, cyc = c.grow * (1 + (n - 1) * (1 - REGROW_G)), cpm = Math.round((c.sell * pickN(c) * n -(S.seedCost(s, c) || 0)) / cyc * 60);   // a plot's coins a minute: n harvests (a regrower regrows from 60%) minus one seed
    const top = `<div class="itext"><b>${ico(produceArt(c), 24)}${c.name.toUpperCase()} · ${traitWord(c, true)}</b>${c.desc} ${traitText(c)}${c.need ? ' ' + t('ui.info.needs', {what: NEEDS[c.need].text}) : ''}${have ? (S.rareHeld(s, c) ? ' ' + t('ui.info.rareAfter', {name: S.cropById[c.after].name}) : '') : lvLock ? ' ' + t('ui.info.needsFarming', {n: c.lvl, you: lv('farming')}) : gLock ? ' ' + t('ui.info.harvestFirst', {list: gl.goal.map(g => `${g.n} ${S.cropById[g.id].name}`).join(t('ui.info.and'))}) : gl && gl.reason === 'rare' ? ' ' + t('ui.info.rare') : ' ' + t('ui.info.seedsUnlock', {n: fmt(c.unlock)})}</div>`;
    return [id, have, S.rareHeld(s, c), tool === v, S.canPay(s, {coins: c.unlock}), lvLock, gLock && gl.goal.map(g => g.have).join('/'), S.canReplant(s), S.masteryStars(s, v), S.pickedOf(s, v)].join() + '|' + top + `<div class="stl">
      <span>${ico(UI.clock, 18, false)}${t('ui.info.growsIn')}</span><b>${clock(c.grow)}</b><span>${ico(ICON.drop, 18)}${t('ui.info.waterings')}</span><b>${c.dry ? t('ui.info.none') : t('ui.tool.count', {n: Math.ceil(1 / (WET_FOR * (c.wetMul ?? 1)))})}</b>
      <span>${ico(ICON.seeds, 18)}${t('ui.info.seedCost')}</span><b>${S.seedCost(s, c) || t('ui.cost.free')}</b><span>${ico(produceArt(c), 18)}${t('ui.info.pickGives')}</span><b>x${pickN(c)}</b>
      ${have && !S.canReplant(s) ? `<span>${ico(ICON.sign, 18)}${t('ui.info.replanting')}</span><b>${t('ui.info.seedShed')}</b>` : ''}<span>${coinI()}${t('ui.info.sellsFor')}</span><b>${t('ui.info.each', {n: c.sell})}</b><span>${ico(UI.star, 18, false)}${t('ui.info.farmingXp')}</span><b>${c.xp}</b><span>${foodI()}${t('ui.info.petFood')}</span><b>${c.food}</b><span>${coinI()}${t('ui.info.plotEarns')}</span><b>${t('ui.info.perMin', {n: cpm})}</b></div>${masteryRow(c, have)}`;
  }
  if (kind === 'tool' && (v === 'axe' || v === 'pick')) {
    const tk = v === 'axe' ? 'axe' : 'pick', f = v === 'axe' ? 'trees' : 'rocks';
    return [id, s.tools[tk]].join() + `|<div class="itext"><b>${ico(toolArt(tk, s.tools[tk]), 24)}${TOOLS[tk].name.toUpperCase()} (${TIERS[s.tools[tk]].toUpperCase()})</b>${t(v === 'axe' ? 'ui.info.axe' : 'ui.info.pick', {about: TOOLS[tk].about})}</div>`;
  }
  if (kind === 'use') return [id, s.items[v] || 0].join() + `|<div class="itext"><b>${itemIco(v, 24)}${t('ui.tool.use', {name: USES[v].name.toUpperCase(), n: fmt(s.items[v] || 0)})}</b>${USES[v].about}</div>`;
  if (kind === 'tool') return id + (v === 'hoe' ? `|<div class="itext"><b>${ico(hoeArt(), 24)}${t('ui.tool.hoe')}</b>${t('ui.info.hoe', {yield: PLOT_YIELD, cost: S.hoeCost(s)})}</div>`
    : v === 'road' ? `|<div class="itext"><b>${ico(PATH_ART, 24)}${t('ui.tool.path')}</b>${t('ui.info.road', {cost: ROAD.cost, speed: ROAD.speed})}</div>`
    : v === 'flower' ? `|<div class="itext"><b>${ico(FLOWER_ART, 24)}${t('ui.build.flowers')}</b>${t('ui.info.flower', {cost: FLOWER_COST})}</div>`
    : v === 'net' ? `|<div class="itext"><b>${ico(NET_ART, 24)}${t('ui.tool.net')}</b>${t('ui.info.net', {lv: lv('catching')})}</div>`
    : v === 'mover' ? `|<div class="itext"><b>${ico(UI.move, 24, false)}${t('ui.tool.mover')}</b>${t('ui.info.mover')}</div>`
    : `|<div class="itext"><b>${ico(ICON.sign, 24)}${t('ui.tool.clear')}</b>${t('ui.info.clear')}</div>`);
  if (kind === 'build') {
    const d = BUILDINGS[v], n = S.buildingsOf(s, v).length;
    return [id, n, payK(S.buildCost(s, v))].join() + `|<div class="itext"><b>${ico(d.art, 28)}${d.label.toUpperCase()}</b>${d.blurb}</div>
      <div class="cells"><span class="w">${S.atBuildMax(s, v) ? t('ui.info.maxBuilt') : costHtml(S.buildCost(s, v), true)}</span>${d.decor ? `<span class="w">${t('ui.b.charmPlus', {n: d.decor})}</span>` : ''}</div>`;
  }
  if (kind === 'bld') { const b = s.buildings.find(b => b.id === +v); return b ? buildingInfo(b) : null; }
  if (kind === 'plot') { const r = plotInfo(v); if (!r) selP = null; return r; }
  if (kind === 'log') {
    const lid = id.slice(4), e = logEntry(lid); if (!e) return null;
    const C = e.kind === 'critter' && CRITTERS[lid.slice(2)], n = s.log[lid] || 0;
    const about = C ? t('ui.info.seen', {when: C.when === 'night' ? t('ui.info.atNight') : t('ui.info.byDay'), list: C.near[0].map(k => NEAR_NAME[k] || k).join(', '), lv: C.lvl, n: C.coins})
      : e.kind === 'pet' ? PETS[lid.slice(2)].blurb : ITEM_DESC[lid] || '';
    return [id, n].join() + `|<div class="itext"><b>${n ? ico(e.art, 24) : ico(UI.lock, 20, false)}${n ? e.name.toUpperCase() : t('ui.unknown')}</b>${n ? td('ui.info.soFar.', (e.kind === 'critter' ? 'critter' : e.kind === 'pet' ? 'pet' : 'other'), {n: fmt(n)}) + ' ' + about : C ? t('ui.info.notCaught') + ' ' + about : t('ui.log.notFound') + '.'}</div>`;
  }
  if (kind === 'item' && v === 'food') {   // no "keep new ones" mark: pets need it, and it is never picked up
    const n = Math.floor(s.food);
    return [id, n].join() + `|<div class="itext"><b>${foodI()}${t('ui.info.petFood')}</b>${t('ui.info.eatRest')}</div>
      <div class="stl"><span>${t('ui.info.youHave')}</span><b>${t('ui.tool.count', {n: fmt(n)})}</b></div>`;
  }
  if (kind === 'item') {
    const it = ITEMS[v], n = s.items[v] || 0; if (!it) return null;
    const gathered = ['crop', 'fish', 'forage', 'fungus', 'wood', 'ore', 'gem'].includes(it.kind);
    return [id, n, !!s.sell[v]].join() + `|<div class="itext"><b>${itemIco(v, 24)}${it.name.toUpperCase()}</b>${ITEM_DESC[v] || ''} ${gathered ? t('ui.info.sellHalf') : ''}</div>
      <div class="stl"><span>${t('ui.info.youHave')}</span><b>${t('ui.tool.count', {n: fmt(n)})}</b>${it.food ? `<span>${foodI()}${t('ui.info.foodEach')}</span><b>${it.food}</b>` : ''}</div>
      ${gathered ? bbtn(`data-keep="${v}"`, `<span>${t('ui.info.keep')}</span><span class="c">${s.sell[v] ? t('ui.info.keepNo') : t('ui.info.keepYes')}</span>`, !s.sell[v]) : ''}`;
  }
  if (kind === 'skill' && v === 'farm') {
    const pts = S.treePoints(s), gap = S.treeNextGap(s);
    const treeBtn = bbtn('data-tree="1"', `<span>${ico(UI.star, 18, false)}${t('ui.tree.btn')}</span><span class="c">${t('ui.tree.pointsNext', {n: pts, g: gap})}</span>`, false, false);
    return [id, S.totalLevel(s), pts, s.tree ? s.tree.length : 1].join() + `|<div class="skhead"><div class="itext"><b>${ico(TOTAL_ART, 24)}${t('ui.info.farmLevel')}</b></div>${skBlock('farm')}</div>${treeBtn}<div class="itext">${t('ui.info.farmNote')}</div>`;
  }
  if (kind === 'skill' && v === 'tools') return [id, JSON.stringify(s.tools)].join() + `|<div class="itext"><b>${ico(toolArt('axe', s.tools.axe), 24)}${t('ui.skills.tools').toUpperCase()}</b>${t('ui.info.toolsNote')}</div>` +
    TOOL_ORDER.map(tk => `<div class="unl got"><b>${ico(toolArt(tk, s.tools[tk]), 18)}</b>${t('ui.info.toolLine', {name: TOOLS[tk].name, tier: TIERS[s.tools[tk]], about: TOOLS[tk].about})}</div>`).join('');
  if (kind === 'skill') {
    const L = lv(v), on = S.isUnlocked(s, 'skill:' + v), at = S.unlockReq('skill:' + v), you = at ? S.levelOf(s, at.skill) : 0;
    return [id, on ? L : 'x', on ? 0 : you].join() + `|<div class="skhead"><div class="itext"><b>${on ? ico(SKILLS[v].icon, 24) : ico(UI.lock, 20, false)}${SKILLS[v].name.toUpperCase()}</b></div>${on ? skBlock(v) : ''}</div><div class="itext">${SKILLS[v].about}${on ? ' ' + t('ui.info.petsHalf') : ' ' + t('ui.info.opensAt', {req: reqHtml('skill:' + v, true), you})}</div>` +
      `<div class="hd"><span>${t('ui.info.unlocks')}</span></div>` + skRows(unlocksOf(v), L, !on);
  }
  if (kind === 'up' && v === 'soil') {
    const sl = S.soilLevel(s), st = soilTier(sl), max = sl >= SOIL.max, step = Math.floor(V.mods(s).soilMul), next = Math.min(SOIL.max, sl + step), nst = soilTier(next), c = S.soilCost(sl);
    return [id, sl, s.coins >= c, step].join() + `|<div class="itext"><b>${ico(['farmenv8', 8, 4, 0], 24)}${st.name.toUpperCase()} (LV ${sl}/${SOIL.max})</b>Upgrades every plot on your farm at once. Each level adds +${Math.round(SOIL.luck * 100)}% grade luck and +${Math.round(SOIL.coin * 100)}% harvest coins.${max ? '' : ` Next: ${nst.name} (LV ${next}).`}</div>
      <div class="cells"><span class="w">${max ? t('ui.max') : costHtml({coins: c}, true)}</span><span class="w">+${Math.round(SOIL.luck * sl * 100)}% LUCK · +${Math.round(SOIL.coin * sl * 100)}% COINS</span></div>`;
  }
  if (kind === 'up') { const u = UPGRADES[v]; return [id, s.upgrades[v], payK(u.cost)].join() + `|<div class="itext"><b>${ico(u.art, 24)}${u.label.toUpperCase()}</b>${u.blurb}</div>
      <div class="cells"><span class="w">${s.upgrades[v] ? t('ui.build.owned') : costHtml(u.cost, true)}</span></div>`; }
  if (kind === 'egg' && S.eggLocked(s, v)) {
    const d = PETS[v];
    if (d.badge) return [id, s.battle.badges.join()].join() + `|<div class="itext"><b>${ico(UI.lock, 20, false)}${d.name.toUpperCase()}</b>${d.blurb}</div>
      <div class="itext">${t('ui.egg.needsBadge', {name: BADGES[d.badge].name})}</div>`;
    const [sk, L] = d.found;
    return [id, lv(sk)].join() + `|<div class="itext"><b>${ico(UI.lock, 20, false)}${d.name.toUpperCase()}</b>${d.blurb}</div>
      <div class="itext">${t('ui.egg.notFound', {skill: SKILLS[sk].name, n: L, you: lv(sk)})}</div>`;
  }
  if (kind === 'egg') {
    const d = PETS[v], c = S.eggCost(s, v), n = s.agents.filter(a => a.kind === v).length;
    return [id, n, s.eggs.length, payK(c), c.coins, S.homesTotal(s)].join() + `|<div class="itext"><b>${ico(d.art, 24)}${d.name.toUpperCase()}</b>${d.blurb}</div>
      ${S.builtOf(s, 'nest').length ? (S.homesFree(s) > 0 ? '' : `<div class="itext">${t('ui.egg.full')}</div>`) : `<div class="itext">${t('ui.egg.noNest')}</div>`}
      <div class="cells"><span class="w">${t('ui.egg.loves', {name: WORKS[d.fav].toUpperCase()})}</span><span class="w">${costHtml(c, true)}</span><span class="w">${t('ui.egg.owned', {n})}${s.eggs.length ? ` · ${t('ui.egg.nest', {n: s.eggs.length})}` : ''}</span><span class="w">${t('ui.pets.homes', {a: S.homesUsed(s), b: S.homesTotal(s)})}</span></div>`;
  }
  if (kind === 'pet' || kind === 'farmer') {
    const a = s.agents.find(a => a.id === +v); if (!a) return null;
    const d = PETS[a.kind];
    const away = a.mode === 'away';
    // the world panel (split) keeps the pet's own info and a TASKS button; the work list lives in the #tasks popover (patchTasks)
    const jobs = split ? `<div class="tsrow"><button class="tbtn tsk${tasksPop ? ' on' : ''}" data-tasks="tog" aria-pressed="${tasksPop}">${ico(UI.page, 16, false)}<span>${t('ui.pets.tasks')}</span></button></div>` : `<div class="works">${worksHtml(a)}</div>`;
    if (!d) return [id, statusOf(a), worksKey(a), split && tasksPop, S.carryCap(a)].join() + `|<div class="itext"><b>${ico(petArt(a), 24)}${t('ui.pets.you')}</b>${t('ui.pet.farmer', {status: statusOf(a)})}</div>
      ${jobs}
      <div class="cells"><span class="w">${t('ui.pet.carry', {n: S.carryCap(a)})}</span></div>`;
    const [pl, pxp, pneed] = S.petLevelInfo(a);
    const [br, bxp, bneed] = S.bondInfo(a), favId = S.favSnackOf(a), favIt = ITEMS[favId], favN = s.items[favId] || 0, trN = s.items.treat || 0;
    const pcd = Math.ceil(a.petCd || 0), tcd = Math.ceil(s._toyCd || 0), zt = Math.ceil(a.zoomT || 0), rt = Math.ceil(a.rushT || 0);
    const unlockedHats = BOND.hats.filter(h => br >= h.rank);
    const hatName = t(`ui.pet.hat.${a.hat || 'none'}`);
    const wantHtml = a.want ? (() => {
      if (a.want.kind === 'pet') return `<div class="pb tr"><b>${t('ui.pet.wantPet')}</b><button class="tbtn" data-petact="want" data-id="${a.id}">${t('ui.pet.petBtn')}</button></div>`;
      if (a.want.kind === 'gift') return `<div class="pb tr"><b>${t('ui.pet.wantGift')}</b><button class="tbtn" data-petact="want" data-id="${a.id}">${t('ui.pet.claim')}</button></div>`;
      const wi = ITEMS[a.want.item], have = (s.items[a.want.item] || 0) > 0;
      return `<div class="pb tr"><b>${t('ui.pet.wantItem', {name: (wi ? wi.name : a.want.item).toUpperCase()})}</b><button class="tbtn${have ? '' : ' dim'}" data-petact="want" data-id="${a.id}"${have ? '' : ' disabled'}>${t('ui.pet.give')}</button></div>`;
    })() : '';
    const careHtml = !away ? isec(t('ui.pet.sec.care'), bneed ? `${t('ui.pet.bond', {n: br})} · ${Math.floor(bxp)}/${bneed}` : `${t('ui.pet.bond', {n: br})} · ${t('ui.pet.bondMax')}`,
      `<div class="irow"><span>${ico(ICON.heart, 18)}</span>${bar(bneed ? bxp / bneed : 1)}</div>
      ${wantHtml}
      <div class="tsrow" style="flex-wrap:wrap;gap:4px">
        <button class="tbtn${pcd > 0 && !(a.want && a.want.kind === 'pet') ? ' dim' : ''}" data-petact="pet" data-id="${a.id}">${pcd > 0 && !(a.want && a.want.kind === 'pet') ? t('ui.pet.petCd', {n: pcd}) : t('ui.pet.petBtn')}</button>
        <button class="tbtn${trN > 0 ? '' : ' dim'}" data-petact="treat" data-id="${a.id}"${trN > 0 ? '' : ' disabled'}>${t('ui.pet.treatBtn', {n: trN})}</button>
        <button class="tbtn${favN > 0 ? '' : ' dim'}" data-petact="snack" data-id="${a.id}"${favN > 0 ? '' : ' disabled'}>${t('ui.pet.snackBtn', {name: (favIt ? favIt.name : favId).toUpperCase(), n: favN})}</button>
        <button class="tbtn${tcd > 0 ? ' dim' : ''}" data-petact="toy" data-id="${a.id}">${tcd > 0 ? t('ui.pet.toyCd', {n: tcd}) : t('ui.pet.toyBtn')}</button>
        ${unlockedHats.length > 1 ? `<button class="tbtn" data-petact="hat" data-id="${a.id}">${t('ui.pet.hat', {name: hatName})}</button>` : ''}
      </div>
      ${zt > 0 || rt > 0 ? `<div class="cells">${zt > 0 ? `<span class="w">${t('ui.pet.zoomies', {n: zt})}</span>` : ''}${rt > 0 ? `<span class="w">${t('ui.pet.rush', {n: rt})}</span>` : ''}</div>` : ''}`) : '';
    const moodOn = S.isUnlocked(s, 'sys:mood'), funOn = S.isUnlocked(s, 'sys:fun'), trOn = S.isUnlocked(s, 'sys:traits');
    const mv = moodOn ? (a._mv ?? S.moodValue(s, a)) : null, tier = mv == null ? '' : S.moodTier(mv), shown = (a.traits || []).filter(t => TRAITS[t] && !TRAITS[t].later);
    const bonus = moodOn ? S.petBonuses(s, a) : [];
    const pk = RUI.pet(s, a), nestB = a.nest != null ? s.buildings.find(b => b.id === a.nest && b.kind === 'nest') : null;
    return [pk.key, id, a.name, relAsk === a.id, away, statusOf(a), moodOn ? 'm' : a.energy, a.baby, worksKey(a), S.carryCap(a), pl, Math.floor(pxp), tier, funOn, trOn, shown.join('+'), S.arcadeXpBonus(s), split && tasksPop, split && nestB ? nestSec(nestB).key : '', br, Math.floor(bxp), pcd, tcd, zt, rt, trN, favN, a.hat || '', a.want ? a.want.kind + ':' + (a.want.item || '') : ''].join() + `|<div class="itext"><b>${ico(petArt(a), 24)}<button class="rnb" data-rename="${a.id}" aria-label="${t('ui.pet.rename')}"><span>${a.name.toUpperCase()}</span>${ico(UI.pencil, 16, false, '')}</button></b>
      <div class="psub"><span>${a.baby ? t('ui.pet.baby', {name: d.name.toUpperCase()}) : d.name.toUpperCase()}</span><span>${statusOf(a).toUpperCase()}</span></div></div>
      ${jobs}
      ${careHtml}
      <div class="isec"><div class="hd sh"><span>${t('ui.pet.sec.cond')}</span></div>
      ${moodOn ? petStatsHtml(a, funOn) : `<div class="irow"><span>${ico(ICON.heart, 18)}</span>${bar(Math.max(0, a.energy) / S.cyclesOf(a, s))}</div>`}
      ${bonus.map(b => `<div class="pb"><span>${b.text}</span><i>${b.src}</i></div>`).join('')}
      ${trOn ? shown.map(t => `<div class="pb tr"><b>${TRAITS[t].label.toUpperCase()}</b><span>${TRAITS[t].text}</span></div>`).join('') : ''}
      ${moodOn && !funOn ? `<div class="pb dim">${t('ui.pet.funOpens', {req: reqHtml('sys:fun', true)})}</div>` : ''}
      ${moodOn && !trOn ? `<div class="pb dim">${t('ui.pet.traitsOpen', {req: reqHtml('sys:traits', true)})}</div>` : ''}
      <div class="cells"><span class="w">${ico(ICON.heart, 16)}${d.fav && WORKS[d.fav] ? t('ui.pet.lovesSpeed', {name: WORKS[d.fav].toUpperCase()}) : t('ui.pet.favSpeed')}</span><span class="w">${foodI()}${t('ui.pet.eats', {n: S.upkeepOf(a)})}</span></div></div>
      ${isec(t('ui.skills.lv', {n: pl}), pneed ? t('ui.skills.xp', {a: fmt(Math.floor(pxp)), b: fmt(pneed)}) : t('ui.skills.max'), `<div class="irow"><span>${ico(UI.star, 18, false)}</span>${bar(pneed ? pxp / pneed : 1)}</div>
      <div class="cells"><span class="w">${t('ui.pet.carry', {n: S.capOf(a)})}</span></div>
      ${PET_LV.perks.map(([L, text]) => `<div class="unl${pl >= L ? ' got' : ''}"><b>${t('ui.skills.lv', {n: L})}</b>${text}</div>`).join('')}`)}
      ${pk.html}${split && nestB ? nestSec(nestB).html : ''}`;
  }
  return null;
}
// ---------- plant panel (a planted plot clicked in the world) ----------
function plotInfo(key) {
  const [x, z] = key.split(',').map(Number), tl = S.tileAt(s, x, z);
  if (!tl || !tl.crop) return null;
  if (S.cropById[tl.crop.id].orchard) return orchardInfo(key, tl);
  const c = tl.crop, C = S.cropById[c.id], q = c.q | 0, G = GRADES[q], m = c.m || [], v = S.harvestValue(s, tl), L = S.luckOf(s, tl, null, C), ripe = c.g >= 1, pct = Math.floor(c.g * 100);
  const sl = S.soilLevel(s), st = soilTier(sl), soilRow = S.isUnlocked(s, 'sys:soil') ? `<div class="stl"><span>${st.name.toUpperCase()}</span><b>${t('ui.skills.lv', {n: sl})}</b></div>` + (sl >= SOIL.max ? `<div class="itext small">${t('ui.plot.soilBest')}</div>` : `<button class="sb soilb${s.coins >= S.soilCost(sl) ? '' : ' dim'}" data-soil="farm"><span>${t('ui.plot.soilUp', {b: Math.min(SOIL.max, sl + Math.floor(V.mods(s).soilMul))})}</span><span>${coinI()}${fmt(S.soilCost(sl))}</span></button>`) : '';
  const left = S.timeLeft(s, tl), lg = S.canReplant(s) ? tl.lg | 0 : 0;
  const slots = Array.from({length: q}, (_, i) => m[i] ? `<div class="unl got"><b>${ico(MUTATIONS[m[i]].art, 18)}</b>${MUTATIONS[m[i]].name}: ${MUTATIONS[m[i]].text}</div>` : `<div class="unl"><b>-</b>${t('ui.plot.emptySlot')}</div>`).join('');
  const k = [key, c.id, q, m.join('.'), pct, Math.ceil(c.wet), tl.fert, tl.lg, S.canReplant(s), Math.round(L.total * 100), S.arcadeCoinMul(s), Math.ceil(left / 5), sl, s.coins >= S.soilCost(sl)].join();
  const row = (label, val) => `<span>${label}</span><b>${val}</b>`, mul = n => 'x' + (+n.toFixed(2));
  const from = [q ? t('ui.plot.fromGrade', {grade: G.name}) : '', m.includes('golden') ? t('ui.plot.golden') : '', v.soilMul > 1 ? t('ui.plot.soilPlus', {n: Math.round((v.soilMul - 1) * 100)}) : '', S.arcadeCoinMul(s) > 1 ? t('ui.plot.arcadePlus', {part: ARCADE_BONUS.cab_reels.part, n: Math.round((S.arcadeCoinMul(s) - 1) * 100)}) : '', v.almanacMul > 1 ? t('ui.plot.almanacPlus', {n: Math.round((v.almanacMul - 1) * 100)}) : ''].filter(Boolean);
  const pick = `<div class="stl">${row(ico(produceArt(C), 18) + t('ui.plot.crops'), t('ui.tool.count', {n: v.items}))}${row(coinI() + t('ui.plot.coins'), fmt(v.coins))}${row(ico(UI.star, 18, false) + t('ui.info.farmingXp'), v.xp)}${v.food ? row(foodI() + t('ui.info.petFood'), '+' + v.food) : ''}${v.treats ? row(itemIco('treat', 18) + t('ui.plot.treats'), '+' + v.treats) : ''}</div>`
    + (v.coinMul > 1.001 || v.xpMul > 1.001 ? `<div class="stl">${v.coinMul > 1.001 ? row(t('ui.plot.priceMul'), mul(v.coinMul)) : ''}${v.xpMul > 1.001 ? row(t('ui.plot.xpMul'), mul(v.xpMul)) : ''}</div>` : '')
    + (from.length ? `<div class="itext small">${t('ui.plot.from', {list: from.join(', ')})}</div>` : '');
  const luck = S.bestGrade(s, tl) > 0 ? isec(t('ui.plot.secLuck'), mul(L.total), `<div class="itext small">${t('ui.plot.luckWhat')}</div>
    <div class="stl">${row(t('ui.plot.luckBase'), '1.00')}${L.parts.map(p => row(p[0].toUpperCase(), '+' + p[1].toFixed(2))).join('')}</div>
    <div class="itext small">${t('ui.plot.luckPets', {joy: MOOD.joyfulLuck, paw: TRAITS.greenpaw.luck})}${!S.canReplant(s) && q ? ' ' + t('ui.plot.shedKeeps') : ''}</div>`) : '';
  return k + `|<div class="itext"><b>${ico(produceArt(C), 28)}${C.name.toUpperCase()}</b><span style="color:${q ? G.col : 'inherit'}">${G.name.toUpperCase()}</span> · ${ripe ? t('ui.plot.ripe') : t('ui.plot.growing')}</div>
    ${isec(t('ui.plot.secGrowth'), '', `<div class="irow"><span>${ico(UI.clock, 18, false)}</span>${bar(c.g)}</div>
    <div class="cells"><span class="w">${pct}%${ripe ? '' : ' · ' + t('ui.b.left', {time: secs(left)})}</span><span class="w">${ico(ICON.drop, 18)} ${ripe ? t('ui.plot.grown') : S.inGh(tl.x) ? t('ui.gh.dry') : c.wet > 0 ? t('ui.plot.wet', {time: secs(c.wet)}) : t('ui.plot.dry')}</span></div>`)}
    ${q ? isec(t('ui.plot.secMut'), `${m.length}/${q}`, slots) : ''}
    ${isec(t('ui.plot.ifPicked'), '', pick)}
    ${luck}
    ${soilRow ? isec(t('ui.plot.secSoil'), '', soilRow) : ''}`;
}
// an orchard plant's panel: growing to mature, then the fruit timer; no water, no grade
function orchardInfo(key, tl) {
  const c = tl.crop, C = S.cropById[c.id], mature = c.g >= 1, ripe = S.cropRipe(c), prog = mature ? c.f : c.g, left = S.timeLeft(s, tl);
  return [key, c.id, Math.floor(prog * 100), mature, ripe, Math.ceil(left / 5)].join() + `|<div class="itext"><b>${ico(produceArt(C), 28)}${C.name.toUpperCase()}</b>${!mature ? t('ui.plot.growing') : ripe ? t('ui.plot.fruitRipe') : t('ui.plot.mature')}</div>
    <div class="irow"><span>${ico(UI.clock, 18, false)}</span>${bar(prog)}</div>
    <div class="cells"><span class="w">${Math.floor(prog * 100)}%${ripe ? '' : ' · ' + t('ui.b.left', {time: secs(left)})}</span><span class="w">${ico(ICON.drop, 18)} ${t('ui.plot.noWater')}</span></div>
    <div class="stl"><span>${itemIco(C.honey, 18)}${t('ui.info.honey')}</span><b>${ITEMS[C.honey].name.toUpperCase()}</b><span>${ico(produceArt(C), 18)}${t('ui.info.pickGives')}</span><b>${t('ui.tool.count', {n: PLOT_YIELD})}</b><span>${coinI()}${t('ui.plot.fruitSells')}</span><b>${t('ui.info.each', {n: C.sell})}</b></div>
    <div class="itext small">${t('ui.plot.orchardNote', {n: HIVE.reach})}</div>`;
}
// a tap on a planted plot (no tool in hand) opens its panel (inside the greenhouse it picks a ripe plant); an empty plot quick-replants; a grass tap collects a sparkle spot
function plotTap(e) {
  const {tile} = view.pick(e.clientX, e.clientY);
  if (!tile) return false;
  if (S.tapSpotAt(s, tile.x, tile.z)) { A.ui('buy'); save(); return true; }
  const p = S.plotAt(s, tile.x, tile.z);
  if (!p) return false;
  if (!p.crop) return false;   // an empty plot plants only with a seed in hand (Binaya, 2026-12-02: no tap-to-replant)
  const key = p.x + ',' + p.z;
  if (view.place === 'gh' && S.cropRipe(p.crop) && S.harvestPlot(s, p)) { A.ui('buy'); selP = null; infoKey = ''; renderInfo(); save(); return true; }
  if (menuOpen) openMenu(false);
  selP = key; selB = null; selected = null; A.ui('select'); infoKey = ''; renderInfo(); return true;
}
// ---------- the greenhouse as a place (v34): ENTER in its info panel, LEAVE on the screen. The farm keeps running while you are inside. ----------
const ghLeaveBtn = $('ghLeave');
function ghEnter() {
  if (!view || !s || view.place === 'gh' || !S.ghOpen(s)) return;
  stow = null; setTool(null); selB = null; selP = null; selected = null; if (menuOpen) openMenu(false);
  view.setPlace(s, 'gh'); landClear(); hideTip(); A.ui('select'); infoKey = ''; renderInfo(); showUI(ghLeaveBtn, true); document.documentElement.classList.add('gh');
}
function ghLeave() {
  if (!view || !s || view.place !== 'gh') return;
  stow = null; setTool(null); selB = null; selP = null; selected = null; if (menuOpen) openMenu(false);
  view.setPlace(s, 'farm'); landClear(); hideTip(); A.ui('select'); infoKey = ''; renderInfo(); showUI(ghLeaveBtn, false); document.documentElement.classList.remove('gh');
}
ghLeaveBtn.addEventListener('click', ghLeave);
// with nothing hovered on the seeds tab: a field summary like Rusty's INFO (ripe / planted per crop, average growth)
function fieldSummary() {
  const rows = {};
  for (const t of S.plots(s)) if (t.crop) { const r = rows[t.crop.id] ||= {n: 0, ripe: 0, g: 0}; r.n++; r.g += Math.min(1, t.crop.g); if (t.crop.g >= 1) r.ripe++; }
  const ids = CROPS.filter(c => rows[c.id]).map(c => c.id);
  const k = ids.map(id => [id, rows[id].ripe, rows[id].n, Math.round(rows[id].g / rows[id].n * 20)].join()).join(';') + s.stats.harvested + s.agents.length + fmt(s.stats.earned) + fmt(s.stats.cooked);
  return k + '|' + (ids.length ? ids.map(id => { const r = rows[id];
    return `<div class="irow">${ico(produceArt(S.cropById[id]), 30)}<div><div class="n">${t('ui.sum.ripe', {a: r.ripe, b: r.n})}</div>${bar(r.g / r.n)}</div></div>`; }).join('')
    : `<div class="itext">${t('ui.sum.nothing')}</div>`) +
    (s.stats.harvested || s.stats.earned > 50 ? `<div class="sumb"><div class="stl"><span>${ico(ICON.star, 18)}${t('ui.sum.picked')}</span><b>${fmt(s.stats.harvested)}</b><span>${ico(ICON.heart, 18)}${t('ui.sum.pets')}</span><b>${s.agents.length - 1}</b>
      <span>${coinI()}${t('ui.sum.earned')}</span><b>${fmt(s.stats.earned)}</b><span>${foodI()}${t('ui.sum.cooked')}</span><b>${fmt(s.stats.cooked)}</b></div></div>` : '');
}
// fill a panel only when its key changes (a button is never rebuilt while nothing changed)
function patchPanel(el, r, pre = '', post = '') {
  if (el.querySelector('.rnin, .sellin:focus')) return;   // a pet's name is being typed: the panel is not redrawn under the text box
  if (!r) { if (el._k !== '') { el._k = ''; if (el.id === 'info') showUI(el, false); else el.innerHTML = ''; } return; }
  const i = r.indexOf('|'), key = r.slice(0, i) + post + pre;   // the whole action bar is in the key: a cost part that turns green or red redraws it
  if (key === el._k) return;
  if (el._k && isScrolling(el)) return;   // defer live-tick innerHTML rebuilds while the user is actively scrolling this panel
  el._k = key;
  if (el.id === 'info') {   // the text scrolls in .ibody; a building's button bar (.acts, last) sits under it, never over the text
    let html = say(r.slice(i + 1)) + post; const pm = /<div class="prim">[\s\S]*?<\/button><\/div>/.exec(html);   // the main action (PLAY) moves into the fixed bar, above MOVE and ROTATE
    if (pm && html.includes('<div class="acts">')) html = html.replace(pm[0], '').replace('<div class="acts">', '<div class="acts">' + pm[0]);
    const k = html.lastIndexOf('<div class="acts">'), old = el.querySelector('.ibody'), st = old ? old.scrollTop : 0;
    el.innerHTML = pre + '<div class="ibody">' + (k < 0 ? html : html.slice(0, k)) + '</div>' + (k < 0 ? '' : html.slice(k));
    const nb = el.querySelector('.ibody'); if (nb.scrollHeight > nb.clientHeight + 1) nb.classList.add('sc'); if (st) nb.scrollTop = st; showUI(el, true); return;
  }
  if (el.id === 'detail') {   // the text scrolls in .dbody; the action bar (.dact) sits under it, never over the text
    const old = el.querySelector('.dbody'), st = old ? old.scrollTop : 0;
    el.innerHTML = '<div class="dbody">' + pre + say(r.slice(i + 1)) + '</div>' + post;
    if (st) el.querySelector('.dbody').scrollTop = st; return;
  }
  el.innerHTML = pre + say(r.slice(i + 1)) + post;
}
// the TASKS popover: the work list of the selected pet or farmer, beside the world panel (top aligned, to its right). Where there is no room to the
// right (phones, narrow windows) it covers the panel's area instead; its own X and the TASKS button close it. Rebuilt only when its key changes.
function patchTasks(a) {
  const el = $('tasks'), inf = $('info');
  if (!a || !tasksPop) { if (shownUI(el)) showUI(el, false); el._k = null; return; }
  const key = [a.id, a.name, a.mode === 'away', worksKey(a)].join();
  if (key !== el._k) {
    if (el._k && isScrolling(el)) { showUI(el, true); return; }
    el._k = key; const st = el.scrollTop;
    el.innerHTML = say(`<div class="thead"><span>${t('ui.pets.tasks')}</span><button class="xbtn" data-tasks="x" aria-label="${t('ui.tasks.close')}">X</button></div><div class="works">${worksHtml(a)}</div>`);
    el.scrollTop = st;
  }
  showUI(el, true);
  const rc = document.documentElement.classList, cover = rc.contains('mq-narrow') || rc.contains('mq-land') || (inf.offsetParent ? inf.offsetParent.clientWidth : 9999) < inf.offsetLeft + 2 * inf.offsetWidth + 40;
  if (LAYO.custom('tasks')) { el.classList.remove('cover'); return; }   // the player put it somewhere (layout.js): its place and size are theirs
  const beside = LAYO.custom('info') && inf.offsetWidth ? (inf.offsetLeft + inf.offsetWidth + 16 + el.offsetWidth <= scrW() - 8 ? inf.offsetLeft + inf.offsetWidth + 16 : inf.offsetLeft - 16 - el.offsetWidth >= 8 ? inf.offsetLeft - 16 - el.offsetWidth : -1) : -1;   // a moved world panel: the tasks sit at its right, else at its left
  el.classList.toggle('cover', beside < 0 && cover);
  el.style.left = beside >= 0 ? g2(beside) + 'px' : '';
  if (beside < 0 && cover) { el.style.top = ''; el.style.minHeight = inf.offsetHeight + 'px'; }
  else { el.style.minHeight = ''; el.style.top = g2(Math.max(0, Math.min(inf.offsetTop, inf.offsetTop + inf.offsetHeight - el.offsetHeight))) + 'px'; }
}
// the action button under a selected card: it names what the held thing does (PLANT, USE, PLACE IT), picks it up and tucks the drawer
// away so the player can act on the world (Binaya, 2026-12-01: "That should instead be something like plant or use or place and should
// minimize the menu"). Putting a tool down stays with Esc, right-click and the pill's X.
// the tool a card's action button holds (null: the button buys or hatches instead)
function holdOf(id) {
  const [kind, ...rest] = id.split(':'), v = rest.join(':');
  if (kind === 'crop') return v; if (kind === 'tool') return v; if (kind === 'use' || kind === 'build') return kind + ':' + v;
  if (kind === 'tree') return v === 'sapling' ? 'sapling' : 'bush:' + v;
  return null;
}
function actionFor(id) {
  const [kind, ...rest] = id.split(':'), v = rest.join(':'), go = (label, cost, can = true, dis = false) => `<button class="tbtn go${can ? '' : ' no'}" data-do="${id}" ${dis ? 'disabled' : ''}><span>${label}</span><span class="c">${cost || ''}</span></button>`;
  if (kind === 'tree') { if (v === 'sapling') return go(t('ui.act.plantTrees')); return s.cuts.includes(v) ? go(t('ui.act.plantBushes')) : go(t('ui.act.buyCutting'), costHtml({coins: BUSHES[v].cut}, true), S.canPay(s, {coins: BUSHES[v].cut})); }
  if (kind === 'crop') { const c = S.cropById[v]; if (s.crops.includes(v)) return go(t('ui.act.plant')); if (S.cropAvailable(s, c).reason) return ''; return go(t('ui.act.unlockSeeds'), costHtml({coins: c.unlock}, true), S.canPay(s, {coins: c.unlock})); }
  if (kind === 'item') { const n = storeN(v); return v === 'food' || ITEMS[v] ?`<div class="jobs"><div class="sellrow" data-sellrow="${v}"><button class="tbtn stp" data-step="-1" aria-label="${t('ui.act.less')}" ${n ? '' : 'disabled'}><span>-</span></button><input class="sin sellin" type="text" inputmode="numeric" autocomplete="off" maxlength="9" value="1" aria-label="${t('ui.act.amount')}" ${n ? '' : 'disabled'}><button class="tbtn stp" data-step="1" aria-label="${t('ui.act.more')}" ${n ? '' : 'disabled'}><span>+</span></button></div>${bbtn(`data-sell="${v}" data-n="sel"`, `<span>${t('ui.act.sell')}<span class="sn">1</span></span><span class="c">${coinI()}<span class="st">${S.sellPrice(v)}</span></span>`, false, !n)}${bbtn(`data-sell="${v}" data-n="all"`, `<span>${t('ui.act.sellAll')}</span><span class="c">${coinI()}${fmt(S.sellPrice(v) * n)}</span>`, false, !n)}</div>` : ''; }
  if (kind === 'tool' || kind === 'use') return go(t('ui.act.use'));
  if (kind === 'build') { const d = BUILDINGS[v], max = S.atBuildMax(s, v), c = S.buildCost(s, v); return go(t('ui.act.place'), max ? t('ui.max') : costHtml(c, true), S.canPay(s, c), max); }
  if (kind === 'egg') { if (S.eggLocked(s, v)) return ''; const c = S.eggCost(s, v); return go(t('ui.act.hatch'), costHtml(c, true), S.canPay(s, c) && !S.eggProblem(s, v)); }
  if (kind === 'pet') {   // letting a pet go is for good: RELEASE turns into a small question (YES / NO)
    const a = s.agents.find(a => a.id === +v); if (!a) return '';
    if (relAsk === a.id && a.mode !== 'away') return `<div class="relq"><div class="itext"><b>${t('ui.act.releaseAsk', {name: a.name.toUpperCase()})}</b></div><div class="rel2"><button class="tbtn sl" data-rel="yes" data-id="${a.id}"><span>${t('ui.lg.yes')}</span></button><button class="tbtn" data-rel="no" data-id="${a.id}"><span>${t('ui.lg.no')}</span></button></div></div>`;
    return `<button class="tbtn sl" data-rel="ask" data-id="${a.id}" ${a.mode === 'away' ? 'disabled' : ''}><span>${t('ui.act.release')}</span></button>`;
  }
  if (kind === 'up') return s.upgrades[v] ? '' : go(t('ui.buy'), costHtml(UPGRADES[v].cost, true), S.canPay(s, UPGRADES[v].cost));
  return '';
}
function renderInfo() {
  if (infoKey === '') { $('info')._k = $('detail')._k = null; infoKey = 'x'; }
  if (!s) return;
  // a building or pet clicked in the world: its panel sits above the hotbar, at the left
  if (selB) selP = null;
  const w = selB ? infoFor('bld:' + selB) : selP ? infoFor('plot:' + selP) : (selected && !(menuOpen && tab === 'pets') ? infoFor('pet:' + selected, true) : null);
  const wLive = !!(wDrag && wDrag.live);
  if (!wLive) patchPanel($('info'), w, `<button class="xbtn ix" data-closeinfo="1" aria-label="${t('ui.close')}">X</button>` + guideBtn(selB ? 'bld:' + selB : selP ? 'plot:' + selP : selected ? 'pet:' + selected : ''));   // never rebuilt under a dragged work card
  if (!wLive) patchTasks(w && !selB && !selP && selected ? s.agents.find(a => a.id === selected) : null);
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
  patchPanel($('detail'), r, guideBtn(shownId), act); sellSync();
  const dd = $('detail'), dt = dd.querySelector('.dbody') || dd, sk = shownId && /^skill:/.test(shownId) ? shownId : null;   // a newly shown skill pane opens scrolled to its next unlock
  if (dd._sk !== sk) { dd._sk = sk; const nx = sk && dt.querySelector('.skr.next'), hh = nx ? dt.querySelector('.skhead').offsetHeight : 0; dt.scrollTop = nx && !document.documentElement.classList.contains('mq-narrow') ? Math.max(0, Math.round((nx.getBoundingClientRect().top - dt.getBoundingClientRect().top) / uiZ()) + dt.scrollTop - hh - 4) : 0; }
  $('menu').classList.toggle('picked', !!(shown && id === selCard));   // phones: a picked card gets a taller detail pane
}
// the detail pane with nothing picked: a short summary of the tab and what a pick does (so the pane is never a blank)
const stRow = (label, v) => `<span>${label}</span><b>${v}</b>`;
function tabSummary() {
  const hint = t => `<div class="itext small">${t}</div>`, box = (title, rows) => `<div class="sumb"><div class="itext"><b>${title}</b></div><div class="stl">${rows.join('')}</div></div>`;
  if (tab === 'storage') {
    const ids = Object.keys(ITEMS).filter(id => s.items[id]), worth = ids.reduce((a, id) => a + s.items[id] * S.sellPrice(id), 0);   // pet food is not counted here (it is not stored stock)
    return [tab, ids.length, S.storedCount(s), worth].join() + '|' + box(`${ico(UI.box, 20, false)}${t('ui.tab.storage.bar')}`, [stRow(t('ui.sum.kinds'), ids.length), stRow(t('ui.sum.stored'), fmt(S.storedCount(s))), stRow(coinI() + t('ui.sum.allWorth'), fmt(worth))]) +
      hint(t('ui.sum.storageNote'));
  }
  if (tab === 'pets') {
    const pets = s.agents.filter(a => a.kind !== 'farmer'), nests = S.readyOf(s, 'nest').length;
    return [tab, pets.length, s.eggs.length, S.homesUsed(s), nests, Math.floor(s.food)].join() + '|' + box(`${ico(ICON.heart, 20)}${t('ui.sum.yourPets')}`, [stRow(t('ui.sum.pets'), pets.length), stRow(t('ui.sum.homes'), nests ? `${S.homesUsed(s)}/${S.homesTotal(s)}` : '-'), stRow(t('ui.sum.eggsInNest'), s.eggs.length), stRow(foodI() + t('ui.info.petFood'), fmt(s.food))]) +
      hint(nests ? t('ui.sum.petsNote') : t('ui.egg.noNest'));
  }
  if (tab === 'farm') {
    const built = s.buildings.filter(b => !b.build).length, sites = s.buildings.length - built;
    return [tab, built, sites, s.chunks.length, S.charmOf(s)].join() + '|' + box(`${ico(['farmprops16', 16, 0, 0], 20)}${t('ui.sum.yourFarm')}`, [stRow(t('ui.sum.buildings'), built), sites ? stRow(t('ui.sum.beingBuilt'), sites) : '', stRow(t('ui.sum.chunks'), s.chunks.length), S.isUnlocked(s, 'build:seat') ? stRow(t('ui.sum.charm'), S.charmOf(s)) : ''].filter(Boolean)) +
      hint(t('ui.sum.farmNote'));
  }
  if (tab === 'log') {
    const done = GOALS.filter(g => goalDone(s, g)).length, pages = LOG_PAGES.filter(p => s.claimed['log:' + p.id] || pageDone(s, p)).length, found = LOG_PAGES.reduce((a, p) => a + p.ids.filter(id => s.log[id]).length, 0), all = LOG_PAGES.reduce((a, p) => a + p.ids.length, 0);
    return [tab, done, pages, found].join() + '|' + box(`${ico(UI.page, 20, false)}${t('ui.sum.progress')}`, [stRow(t('ui.sum.milestones'), `${done}/${GOALS.length}`), stRow(t('ui.sum.pagesFull'), `${pages}/${LOG_PAGES.length}`), stRow(t('ui.sum.found'), `${found}/${all}`)]) +
      hint(t('ui.sum.logNote'));
  }
  return tab + '|' + hint({skills: t('ui.sum.skillsNote')}[tab] || '');
}
// ---------- pet stats: the pet sheet panel and the Pets tab SHEET view ----------
// The numbers are not in any panel key: render once, then syncPetStats / syncPetTable patch widths, numbers and colours in
// place every refresh, so a button is never rebuilt while a stat ticks.
const moodCol = v => MOOD.tiers[S.moodTier(v)].col;
// a titled section of a long details pane (pet sheet, farmer, plant...): title, an optional note on the right, then the rows.
// Binaya, 2026-11-30: "line breaks, some gaps, and headers so that this detailed information is more easily readable and grouped"
function isec(title, note, body) { return `<div class="isec"><div class="hd sh"><span>${title}</span>${note ? `<i class="hn">${note}</i>` : ''}</div>${body}</div>`; }
function petStatsHtml(a, funOn) {
  const mv = a._mv ?? S.moodValue(s, a), tr = MOOD.tiers[S.moodTier(mv)];
  const row = id => { const v = Math.round(S.statValue(s, a, id)); return `<div class="ps" data-st="${id}"><span>${STATS[id].label.toUpperCase()}</span><div class="gbar${v < MOOD.glum ? ' red' : ''}"><i style="width:${v}%"></i></div><b>${v}</b></div>`; };
  return `<div class="pst" data-pid="${a.id}"><div class="pm"><span>${t('ui.pets.mood')}</span><span data-mw style="color:${tr.col}">${tr.label.toUpperCase()}</span><b data-mv>${Math.round(mv)}</b></div>
    ${STAT_ORDER.filter(id => S.isUnlocked(s, STATS[id].unlock)).map(row).join('')}</div>`;
}
function syncPetStats() {
  if (!s) return;
  for (const el of document.querySelectorAll('.pst[data-pid]')) {
    const a = s.agents.find(x => x.id === +el.dataset.pid); if (!a) continue;
    for (const r of el.querySelectorAll('[data-st]')) {
      const x = S.statValue(s, a, r.dataset.st), w = Math.round(x * 10) / 10, v = Math.round(x); if (r._w === w) continue; r._w = w;   // the bar takes the exact value (it glides, see .ps .gbar i), the number the whole one
      const g = r.querySelector('.gbar'); g.firstChild.style.width = w + '%'; g.classList.toggle('red', v < MOOD.glum); if (r._v !== v) { r._v = v; r.querySelector('b').textContent = v; }
    }
    const mv = a._mv ?? S.moodValue(s, a), w = el.querySelector('[data-mw]'), n = el.querySelector('[data-mv]');
    if (mv != null && w) { const t = MOOD.tiers[S.moodTier(mv)]; if (w.textContent !== t.label.toUpperCase()) { w.textContent = t.label.toUpperCase(); w.style.color = t.col; } const r = String(Math.round(mv)); if (n.textContent !== r) n.textContent = r; }
  }
}
// One row per pet, sortable columns. Pure (state in, html out) so it can move elsewhere later.
const PCOLS = [
  {id: 'name', label: t('ui.pcol.name'), w: 84, text: true}, {id: 'kind', label: t('ui.pcol.kind'), w: 100, text: true}, {id: 'lv', label: t('ui.pcol.lv'), w: 92}, {id: 'clv', label: t('ui.pcol.clv'), w: 100},
  {id: 'mood', label: t('ui.pcol.mood'), w: 76, open: 'sys:mood'}, {id: 'energy', label: t('ui.pcol.energy'), w: 80},
  {id: 'belly', label: t('ui.pcol.belly'), w: 66, open: 'sys:mood'}, {id: 'comfort', label: t('ui.pcol.comfort'), w: 90, open: 'sys:mood'},
  {id: 'fun', label: t('ui.pcol.fun'), w: 52, open: 'sys:fun'}, {id: 'social', label: t('ui.pcol.social'), w: 72, open: 'sys:fun'},
  {id: 'traits', label: t('ui.pcol.traits'), w: 140, text: true, open: 'sys:traits'}, {id: 'job', label: t('ui.pcol.job'), w: 72, text: true},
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
// Active-scroll tracker: defers 200 ms innerHTML rebuilds & hover spam while a UI panel is actively scrolling so native wheel/touch momentum stays silky smooth.
const scrollUntil = new WeakMap();
let scrollFlushT = 0;
const scrollOwner = el => el && el.closest && el.closest('#grid, #detail, #info, #tasks');
const isScrolling = el => !TEST && (scrollUntil.get(el) || 0) > performance.now();
function markScroll(e) {
  const host = scrollOwner(e.target);
  if (!host) return;
  scrollUntil.set(host, performance.now() + 260);
  if (!TEST) { clearTimeout(scrollFlushT); scrollFlushT = setTimeout(() => { if (!document.hidden) refreshUI(); }, 280); }
}
document.addEventListener('scroll', markScroll, {capture: true, passive: true});
document.addEventListener('wheel', markScroll, {capture: true, passive: true});
let gmRaf = 0;
function onGridScroll() {
  if (gmRaf) return;
  gmRaf = requestAnimationFrame(() => { gmRaf = 0; gridMore(); petMore(); });
}
function petMore() {   // a gold arrow at the right edge of the header while more columns wait off screen (phones)
  const t = menuOpen && tab === 'pets' ? $('grid').querySelector('.ptab') : null;
  if (t) t.classList.toggle('more', t.scrollLeft + t.clientWidth < t.scrollWidth - 2);
}
$('grid').addEventListener('scroll', onGridScroll, {capture: true, passive: true}); addEventListener('resize', petMore);
// a fade and arrow show while the card area scrolls and more waits below (patched as a class, never a redraw)
function gridMore() {
  const g = $('grid'), on = menuOpen && g.scrollHeight - g.scrollTop - g.clientHeight > 8, m = $('menu');
  if (m.classList.contains('more') !== on) m.classList.toggle('more', on);
}
addEventListener('resize', gridMore);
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
const CENTRED = ['bottom', 'toolchip', 'banner'].map($);
function snapCentred() {
  const W = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--W')); if (!W) return;
  { const w = $('wallet'), wb = Math.ceil((w.offsetTop + w.offsetHeight + 8) / 2) * 2 + 'px';   // the wallet grows with the quest list: the toast and the left panel keep 8 px under it
    if (document.documentElement.style.getPropertyValue('--wb') !== wb) document.documentElement.style.setProperty('--wb', wb); }
  for (const el of CENTRED) {
    const w = parseFloat(getComputedStyle(el).width); if (!w) continue;
    let x = Math.max(0, Math.floor((W - w) / 4) * 2);
    const px = x + 'px'; if (el.style.left !== px) el.style.left = px;
  }
}
{ const ro = new ResizeObserver(snapCentred); for (const el of CENTRED) ro.observe(el); ro.observe($('wallet')); }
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
  if (w === 'off') { for (const e of a.works.filter(e => e.on)) S.toggleWork(s, a.id, e.w, false); toast(t('ui.work.dayOffToast', {name: a.name})); return; }
  const e = a.works.find(e => e.w === w); if (!e) return;
  if (!e.on) S.toggleWork(s, a.id, w, true);
  S.orderWorks(s, a.id, w, 0); toast(t('ui.work.first', {name: a.name, work: WORK_LABELS[w].toLowerCase()}));
}
// the one-line "what the pets do now" pills above the cards: only with two or more pets (with one the card says it all)
function taskSummary() {
  const n = new Map(), add = k => n.set(k, (n.get(k) || 0) + 1), pets = s.agents.filter(a => a.kind !== 'farmer');
  if (pets.length < 2) return '';
  for (const a of pets) add(a.mode === 'away' ? t('ui.task.away') : a.mode === 'rest' || a.mode === 'tohome' ? t('ui.task.resting') : S.workNow(a) ? WORK_LABELS[S.workNow(a)].toUpperCase() : t('ui.task.dayOff'));
  return `<span class="tsl">${t('ui.task.petsNow')}</span>` + [...n].map(([k, v]) => `<span class="tc"><b>${v}</b>${k}</span>`).join('');
}
// one card per worker. Header: icon, name, level, energy, what it does now. Body: one line per work in priority order (number, label button that puts the work first, its sub-task chips), then DAY OFF.
// The label buttons use the same calls as the old work picker (pickWork), so the order and DAY OFF behave as before.
function taskRowHtml(a) {
  const away = a.mode === 'away', me = a.kind === 'farmer', id = (me ? 'farmer:' : 'pet:') + a.id, main = a.works.find(e => e.on);
  const lbl = (w, n, text, on) => `<button class="tbtn tgl${on ? ' on' : ''}" data-act="tpick" data-id="${a.id}" data-w="${w}" aria-pressed="${on}" ${away ? 'disabled' : ''}><b class="tno${n ? '' : ' nil'}">${n}</b><span>${text}</span></button>`;
  let rank = 0;
  const groups = [...a.works.filter(e => e.on), ...a.works.filter(e => !e.on)].map(e => `<div class="tgrp${e.on ? '' : ' off'}">${lbl(e.w, e.on ? ++rank : '-', WORK_LABELS[e.w].toUpperCase(), e === main)}${e.subs.length > 1 ? `<div class="tch">${e.subs.map(x =>
    `<button class="tchip${x.on ? ' on' : ''}" data-act="tsub" data-id="${a.id}" data-w="${e.w}" data-j="${x.j}" aria-pressed="${x.on}" ${away ? 'disabled' : ''}>${SUB_LABELS[x.j].toUpperCase()}</button>`).join('')}</div>` : ''}</div>`).join('');
  const dayOff = `<div class="tgrp${main ? ' off' : ''}">${lbl('off', '', t('ui.task.dayOff'), !main)}</div>`;
  return `<div class="trow${selCard === id ? ' sel' : ''}${taskOpen === a.id ? ' open' : ''}" data-pid="${a.id}"><div class="tl1">
    <button class="tname" data-slot="${id}" data-tip="${me ? t('ui.pets.youTip') : a.name}">${ico(petArt(a), 32)}<span>${me ? t('ui.pets.you') : a.name.toUpperCase()}</span><b data-tlv>${me ? t('ui.skills.lv', {n: S.levelOf(s, 'farming')}) : t('ui.skills.lv', {n: S.petLevel(a)})}</b></button>
    ${me ? '<span class="ten"></span>' : `<div class="ten">${bar(Math.max(0, a.energy) / S.cyclesOf(a, s))}</div>`}
    <span class="tst" data-tst>${statusOf(a)}</span><button class="tbtn tmore${taskOpen === a.id ? ' on' : ''}" data-act="tmore" data-id="${a.id}" aria-expanded="${taskOpen === a.id}">${t('ui.pets.tasks')}</button></div>
    <div class="tl2">${groups}${dayOff}</div></div>`;
}
function taskListHtml(s, farmer, pets) {
  return `<div class="tasks"><div class="tsum">${taskSummary()}</div>${[...(farmer ? [farmer] : []), ...pets].map(taskRowHtml).join('')}</div>`;
}
function syncPetTasks() {
  const root = s && menuOpen && tab === 'pets' && petView === 'tasks' ? $('grid').querySelector('.tasks') : null; if (!root) return;
  const put = (el, tx) => { if (el && el.textContent !== tx) el.textContent = tx; };
  const sum = root.querySelector('.tsum'), h = taskSummary(); if (sum._k !== h) { sum._k = h; sum.innerHTML = h; }
  for (const row of root.querySelectorAll('.trow')) {
    const a = s.agents.find(x => x.id === +row.dataset.pid); if (!a) continue;
    if (a.kind !== 'farmer') {
      put(row.querySelector('[data-tlv]'), t('ui.skills.lv', {n: S.petLevel(a)}));
      const f = row.querySelector('.ten .gbar i'), w = Math.round(100 * Math.max(0, Math.min(1, a.energy / S.cyclesOf(a, s)))) + '%'; if (f && f.style.width !== w) f.style.width = w;
    } else put(row.querySelector('[data-tlv]'), t('ui.skills.lv', {n: S.levelOf(s, 'farming')}));
    put(row.querySelector('[data-tst]'), statusOf(a));
    for (const c of row.querySelectorAll('.tchip')) {
      const e = a.works.find(e => e.w === c.dataset.w), x = e && e.subs.find(x => x.j === c.dataset.j), on = !!(x && x.on);
      if (c.classList.contains('on') !== on) { c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); }
    }
  }
}
const worksKey = a => S.workNow(a) + ':' + [...taskUnfold].sort().join('.') + ':' +a.works.map(e => e.w + (e.on ? '+' : '-') + e.subs.map(x => x.j[0] + (x.on ? '+' : '-')).join('')).join();
const workLabel = a => a.mode === 'away' ? t('ui.work.away') : S.workNow(a) ? WORK_LABELS[S.workNow(a)] : t('ui.work.dayOff');
function statusOf(a) {
  if (a.mode === 'rest') return t('ui.status.resting');
  if (a.mode === 'hungry') return s.food >= S.upkeepOf(a) ? t('ui.status.toEat') : t('ui.status.hungry', {n: S.upkeepOf(a)});
  if (a.mode === 'tohome') return t('ui.status.toBed');
  if (!S.enabledWorks(a).length) return a.kind === 'farmer' ? t('ui.status.allOff') : t('ui.status.dayOff');
  if (a.mode === 'away') return t('ui.status.away');
  if (a.mode === 'work') return a.job ? (has('ui.job.' + a.job.kind) ? td('ui.job.', a.job.kind) : t('ui.job.working')) : t('ui.job.working');
  return t('ui.status.nothing');
}

// ---------- the Guide book (js/guide.js, loaded on the first open) ----------
let GUI = null, guideP = null;
function guideOpen(id) {
  guideP = guideP || import('./guide.js').then(m => GUI = m.initGuide({S, A, toast, get s() { return s; }, onClose() { utipHide(); }})).catch(e => { guideP = null; throw e; });
  return guideP.then(gd => { utipHide(); return gd.open(id); });
}
// which Guide entry explains what an info pane shows (null: nothing to open). Ids are in js/guide-data.js.
const GUIDE_TOOL = {hoe: 'hoe', road: 'hoe', clear: 'clear', axe: 'trees', pick: 'rocks', net: 'net', flower: 'flowers', look: 'look'};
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
const guideBtn = id => { const g = guideFor(id); return g ? `<button class="gbk" data-guide="${g}" data-tip="${t('ui.guide.open')}" aria-label="${t('ui.guide.open')}">${ico(UI.book, 20, false, '')}</button>` : ''; };

// ---------- menu input ----------
// the land map: one pixel canvas of chunks; a click on a chunk moves the camera there (js/landmap.js)
const TUI = initTreeUI({$, S, A, ico, art: petArt, show: showUI, get: {s: () => s}, onChange() { menuKey = ''; infoKey = ''; }, onOpen() { utipHide(); }, onClose() { utipHide(); menuKey = ''; infoKey = ''; }});
const LM = initLandMap({$, S, A, show: showUI, get: {s: () => s, view: () => view}, isDot: b => buildCat(b.kind) !== 'decor', onOpen: () => { utipHide(); }, onClose: () => { utipHide(); }});
// Closing the drawer yourself (its X, its hotbar tab, the menu key) puts the held seed or build down too (Binaya, 2026-12-02: "we can get
// out of the planting menu but we still are holding a plant and are able to plant crops"). The drawer that steps aside by itself keeps it.
// On touch the drawer stays open at the pick (see setTool), and closing it is how you go and use the tool (the tutorial points at the X),
// so a finger keeps the tool.
function closeMenu() { openMenu(false); if (tool && !look() && !touchPick) { stow = null; setTool(null); } }
$('menuX').onclick = () => { A.ui('click'); closeMenu(); };
$('bottom').addEventListener('click', e => {
  const b = e.target.closest('.tab'); if (!b) return;
  A.ui('click'); const id = b.dataset.tab;
  if (id === 'more') { setMore(!moreShown()); return; }
  if (MORE_IDS.includes(id)) setMore(false);
  if (id === 'guide') { guideOpen(); return; }
  if (id === 'tree') { openMenu(false); LM.close(true); TUI.open(); return; }
  if (id === 'map') { if (!LM.on) openMenu(false); LM.toggle(); return; }
  LM.close(true);
  if (id === 'look') { setTool(tool === 'look' ? null : 'look'); if (tool && scrW() < 700) openMenu(false); return; }
  if (menuOpen && tab === id) closeMenu(); else openMenu(true, id);
});
document.addEventListener('pointerdown', e => { if (moreShown() && !e.target.closest('.morewrap')) setMore(false); }, true);   // a press anywhere else closes the pop-up
addEventListener('resize', () => setMore(false));
// a small soft tick when the mouse moves onto a button, a card or a tab (Binaya, 2026-11-30: "Hovering a button should play a
// simple small sound."). Mouse only: a tap on a phone already plays the click sound. Once per entry, not again while the mouse moves inside.
let hovEl = null;
document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse' || isScrolling($('grid'))) return;
  const b = e.target.closest('button, [data-slot], .tab, .sb, [role="button"]');
  if (b === hovEl) return; hovEl = b;
  if (b && !b.disabled) A.ui('hover');
});
$('menu').addEventListener('pointerover', e => { if (isScrolling($('grid'))) return; const b = e.target.closest('#grid [data-slot]'); const h = b ? b.dataset.slot : null; if (h !== hover) { hover = h; renderInfo(); } });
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
    else if (S.cropAvailable(s, c).reason) A.ui('deny');   // locked: the info pane says what it needs
    else if (S.unlockCrop(s, v)) { toast(t('ui.toast.seedsUnlocked', {name: c.name})); setTool(v); A.ui('buy'); }
    else { toast(t('ui.toast.unlocksFor', {n: fmt(c.unlock)})); A.ui('deny'); }
  } else if (kind === 'tree') {
    if (v === 'sapling') { setTool(tool === 'sapling' ? null : 'sapling'); A.ui('select'); }
    else if (s.cuts.includes(v)) { setTool(tool === 'bush:' + v ? null : 'bush:' + v); A.ui('select'); }
    else if (S.cuttingProblem(s, v)) { toast(t('ui.toast.cuttingForaging', {name: BUSHES[v].name})); A.ui('deny'); }
    else if (S.buyCutting(s, v)) { toast(t('ui.toast.cuttingBought', {name: BUSHES[v].name})); setTool('bush:' + v); A.ui('buy'); }
    else { toast(t('ui.toast.cuttingCost', {n: fmt(BUSHES[v].cut)})); A.ui('deny'); }
  } else if (kind === 'tool') {
    if (!S.toolUnlocked(s, v)) { toast(t('ui.toast.higherLevel')); A.ui('deny'); }
    else { setTool(tool === v ? null : v); A.ui('select'); }
  }
  else if (kind === 'use') {
    if (!s.items[v]) { toast(t(v === 'sapling' ? 'ui.toast.noUseSapling' : 'ui.toast.noUse', {name: USES[v].name.toLowerCase()})); A.ui('deny'); }
    else { setTool(tool === 'use:' + v ? null : 'use:' + v); A.ui('select'); }
  }
  else if (kind === 'build') {
    const d = BUILDINGS[v];
    if (!S.isUnlocked(s, 'build:' + v)) { toast(t('ui.toast.opensAt', {name: d.label, req: reqText('build:' + v)})); A.ui('deny'); }
    else if (S.atBuildMax(s, v)) { toast(t('ui.toast.mostBuild', {name: d.label, n: d.max})); A.ui('deny'); }
    else if (!S.canPay(s, S.buildCost(s, v))) { toast(missing(S.buildCost(s, v))); A.ui('deny'); }
    else { setTool(tool === 'build:' + v ? null : 'build:' + v); A.ui('select'); }
  }
  else if (kind === 'up' && v === 'soil') {
    if (S.soilLevel(s) >= SOIL.max) { toast(t('ui.max')); A.ui('deny'); }
    else if (S.buySoil(s)) { const sl = S.soilLevel(s); toast(`${soilTier(sl).name} · ${t('ui.toast.soilLevel', {n: sl})}`); A.ui('buy'); }
    else { toast(t('ui.toast.noCoins')); A.ui('deny'); }
  }
  else if (kind === 'up') {
    if (s.upgrades[v]) { toast(t('ui.toast.owned')); A.ui('deny'); }
    else if (S.buyUpgrade(s, v)) { toast(t('ui.toast.upgraded', {name: UPGRADES[v].label})); A.ui('buy'); } else { toast(t('ui.toast.noCoins')); A.ui('deny'); }
  }
  else if (kind === 'egg') {
    if (S.eggLocked(s, v)) { toast(PETS[v].badge ? t('ui.toast.eggBadge', {name: PETS[v].name, badge: BADGES[PETS[v].badge].name}) : t('ui.toast.eggNotFound', {name: PETS[v].name, skill: SKILLS[PETS[v].found[0]].name, n: PETS[v].found[1]})); A.ui('deny'); }
    else if (!S.builtOf(s, 'nest').length) { toast(S.buildingsOf(s, 'nest').length ? t('ui.toast.nestBuilding') : t('ui.toast.nestNone')); A.ui('deny'); }
    else if (S.eggProblem(s, v) === 'home') { toast(t('ui.egg.full')); A.ui('deny'); }
    else if (S.buyEgg(s, v)) { toast(t('ui.toast.egg')); A.ui('buy'); } else { toast(t('ui.toast.noCoinsFood')); A.ui('deny'); }
  }
  else if (kind === 'pet' || kind === 'farmer') { selected = +v; const a = s.agents.find(a => a.id === selected); if (a) view.focus(a.x, a.z); A.ui('select'); }
  else A.ui('select');   // item, log, skill: just shows its details
}
let dblSlot = {id: null, t: 0, tool: null, pick: 0};
$('menu').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled || e.target.closest('#detail') || b.id === 'menuX') return;
  if (b.dataset.guide) { A.ui('click'); guideOpen(b.dataset.guide); return; }
  if (b.dataset.gotab !== undefined) { A.ui('click'); if (b.dataset.gotab) { if (b.dataset.dtab) dtabSet(b.dataset.gotab, b.dataset.dtab); openMenu(true, b.dataset.gotab); } return; }   // a tool goal opens the Build drawer on TOOLS
  if (b.dataset.slot) {
    // a second pick of the same card within 450 ms (touch) or 350 ms (mouse) stows the drawer and keeps the tool held —
    // even if the card was already selected before the double-tap (Tap 1 toggled it off, Tap 2 restores it and stows the drawer).
    const id = b.dataset.slot, now = performance.now(), win = touchPick ? 450 : 350;
    const dbl = dblSlot.id === id && now - dblSlot.t < win && !!dblSlot.tool;
    if (dbl) {
      const keep = dblSlot.tool;
      dblSlot = {id: null, t: 0, tool: null, pick: now};
      if (tool !== keep) setTool(keep);
      A.ui('select');
      if (menuOpen) { stow = {tab, sc: $('grid').scrollTop}; openMenu(false, undefined, true); }
      return;
    }
    const before = tool; pickSlot(id, false);
    const cardTool = tool && tool !== before ? tool : (!tool && before ? before : null);
    dblSlot = {id, t: now, tool: cardTool, pick: cardTool ? now : dblSlot.pick};
  }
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
  else if (b.dataset.act === 'cam') { view.resetAngle(); A.ui('click'); }
  else if (b.dataset.act === 'wnew') openLog();
  else if (b.dataset.act === 'keys') { keysOpen = true; A.ui('click'); }
  else if (b.dataset.act === 'keyback') { keysOpen = false; kbStop(); A.ui('click'); }
  else if (b.dataset.act === 'keyreset') { kbStop(); kbNow = Object.fromEntries(KEYBINDS.map(a => [a.id, [...a.def]])); kbSave(); A.ui('click'); }
  else if (b.dataset.act === 'guide') { A.ui('click'); guideOpen(); }
  else if (b.dataset.act === 'theme') { pref.set('theme', THEMES[(THEMES.indexOf(theme()) + 1) % THEMES.length]); window.applyTheme(); A.ui('click'); }
  else if (b.dataset.act === 'uiauto') { pref.set('ui', window.uiAuto ? String(window.uiSize || 1) : 'auto'); window.uiWant = undefined; A.ui('click'); onResize(); menuKey = ''; }   // AUTO off keeps the size it had picked
  else if (b.dataset.act === 'rlayout') { LAYO.reset(); A.ui('click'); menuKey = ''; }
  else if (b.dataset.act === 'cine') { cinePref = !cinePref; pref.set('cine', cinePref ? '1' : '0'); A.ui('click'); }
  else if (b.dataset.act === 'gfx') { const L = GFX_PICKS, n = L[(L.indexOf(gfxPref()) + 1) % L.length]; ls.set('bramble.gfx', n); ls.del('bramble.gfx.auto'); view.setGfx(n, 'high'); gfxMon.reset(); A.ui('click'); }   // a new pick forgets what Auto stepped down to
  else if (b.dataset.act === 'night') { nightLook = !nightLook; pref.set('night', nightLook ? '1' : '0'); view.setNight(nightLook); A.ui('click'); }
  else if (b.dataset.act === 'export') exportSave();
  else if (b.dataset.act === 'import') $('importFile').click();
  else if (b.dataset.act === 'paste') { askBox(t('ui.ask.paste'), {input: true}).then(t => { if (t) importSave(t.trim()); }); }
  else if (b.dataset.act === 'reset') { askBox(t('ui.ask.reset')).then(ok => { if (ok) { backup(); s = S.newGame(); save(); location.reload(); } }); return; }
  else return;
  save(); menuKey = ''; infoKey = ''; renderMenu(); renderInfo(); petMore(); gridMore();
});
// key slots (Settings > CONTROLS): a click picks the slot and shows "..."; the capture handler near KEYBINDS takes the next key. Patched in place.
$('grid').addEventListener('click', e => {
  const b = e.target.closest('[data-kb]'); if (!b) return;
  const [act, slot] = b.dataset.kb.split(':'); kbWait = kbWait && kbWait.at === b.dataset.kb ? null : {at: b.dataset.kb, act, slot: +slot}; kbPaint(); A.ui('click');
});
// volume sliders: drag on the track (patched in place, never redrawn while held)
const volSet = (e, t) => { const r = t.getBoundingClientRect(), k = Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))); A.setVolume(t.parentNode.dataset.vol, Math.round(k * 20) / 20); syncVol(); };
// stepped sliders (brightness, UI size): the same track; the drag snaps to the nearest allowed step, UI size applies on release
const slideAt = (e, t) => { const r = t.getBoundingClientRect(), n = slideVals(t.dataset.slide).length; return Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))) * (n - 1)); };
$('grid').addEventListener('pointerdown', e => {
  const t = e.target.closest('.vtrack'); if (!t) return;
  if (t.dataset.slide) { slideDrag = {t, i: slideAt(e, t)}; t.setPointerCapture(e.pointerId); t.focus({preventScroll: true}); slideSet(t.dataset.slide, slideDrag.i, false); return; }
  volDrag = t; t.setPointerCapture(e.pointerId); volSet(e, t);
});
const volEnd = () => { menuKey = ''; if (slideDrag) { const d = slideDrag; slideDrag = null; slideSet(d.t.dataset.slide, d.i, true); A.ui('click'); } else if (volDrag) { volDrag = null; A.ui('click'); } };
$('grid').addEventListener('pointermove', e => { if ((volDrag || slideDrag) && e.buttons === 0) { volEnd(); return; } if (volDrag) volSet(e, volDrag); else if (slideDrag) { slideDrag.i = slideAt(e, slideDrag.t); slideSet(slideDrag.t.dataset.slide, slideDrag.i, false); } });
$('grid').addEventListener('pointerup', volEnd); $('grid').addEventListener('pointercancel', volEnd); $('grid').addEventListener('lostpointercapture', e => { if (e.target.closest && e.target.closest('.vtrack')) volEnd(); });
$('grid').addEventListener('keydown', e => {   // arrow keys step a focused stepped slider (Home / End jump to the ends)
  const t = e.target.closest && e.target.closest('.vtrack[data-slide]'); if (!t) return;
  const k = t.dataset.slide, n = slideVals(k).length, d = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1}[e.key];
  const i = d ? Math.max(0, Math.min(n - 1, slideIdx(k) + d)) : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
  if (i < 0) return; e.preventDefault(); slideSet(k, i, true); A.ui('click');
});
$('importFile').addEventListener('change', e => { const f = e.target.files[0]; if (f) f.text().then(importSave); e.target.value = ''; });
// the buttons inside the detail pane and the world info panel
// Rename a pet: its name button turns into a text box in place (the panel is not redrawn while it is open, see patchPanel).
// ENTER or leaving the box saves, ESC cancels; S.renamePet cleans the name (font characters only, 1-12 long).
function renameStart(btn, a) {
  const inp = document.createElement('input'); let done = false;
  inp.className = 'rnin'; inp.type = 'text'; inp.value = a.name; inp.maxLength = S.NAME_MAX; inp.autocomplete = 'off'; inp.spellcheck = false; inp.enterKeyHint = 'done';
  inp.setAttribute('aria-label', t('ui.pet.nameField'));
  const finish = ok => {
    if (done) return; done = true;
    if (ok && S.renamePet(s, a, inp.value)) { A.ui('buy'); save(); }
    menuKey = ''; infoKey = ''; inp.remove(); renderMenu(); renderInfo();
  };
  inp.addEventListener('input', () => { const v = [...inp.value].filter(S.nameChar).join(''); if (v !== inp.value) inp.value = v; });   // a character the font lacks never gets in
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
  inp.addEventListener('blur', () => finish(true));
  btn.replaceWith(inp); inp.focus(); inp.select();
}
addEventListener('pointerdown', e => { const f = document.activeElement; if (f && f.classList && f.classList.contains('rnin') && e.target !== f) f.blur(); }, true);   // the canvas keeps focus where it is: a tap elsewhere ends the typing
// the SELL amount (storage item pane): remembered per item while the game runs, never saved. The pane's key does not hold it:
// a changed amount patches the field and the SELL button in place, so holding + or typing never redraws (and never loses a click).
const sellAmts = new Map();
const sellAmt = id => Math.max(1, Math.min(storeN(id) || 1, sellAmts.get(id) || 1));
function sellSync(skipField) {
  const row = $('detail').querySelector('[data-sellrow]'); if (!row) return;
  const id = row.dataset.sellrow, n = sellAmt(id), inp = row.querySelector('.sellin'), b = $('detail').querySelector('[data-sell][data-n="sel"]');
  sellAmts.set(id, n);
  if (inp !== skipField && inp !== document.activeElement && inp.value !== String(n)) inp.value = n;
  if (!b) return; const a = b.querySelector('.sn'), c = b.querySelector('.st'), tot = fmt(S.sellPrice(id) * n);
  if (a.textContent !== String(n)) a.textContent = n; if (c.textContent !== tot) c.textContent = tot;
}
function sellSet(id, v, skipField) { sellAmts.set(id, Math.max(1, Math.min(storeN(id) || 1, Math.floor(v) || 1))); sellSync(skipField); }
let stepT = 0;
function stepStop() { clearTimeout(stepT); stepT = 0; }
function stepStart(btn) {   // hold: one step at once, then a repeat that speeds up (1, then 10s, 100s, ... so thousands are quick)
  const id = btn.closest('[data-sellrow]').dataset.sellrow, dir = +btn.dataset.step; let reps = 0; stepStop();
  const go = () => { const st = reps < 8 ? 1 : reps < 16 ? 10 : reps < 24 ? 100 : 1000; sellSet(id, sellAmt(id) + dir * st); reps++; stepT = setTimeout(go, reps < 8 ? 140 : 90); };
  sellSet(id, sellAmt(id) + dir); reps = 1; stepT = setTimeout(go, 400);
}
{ const d = $('detail'), isIn = e => e.target.classList && e.target.classList.contains('sellin'), rowId = e => e.target.closest('[data-sellrow]').dataset.sellrow;
  d.addEventListener('pointerdown', e => { const b = e.target.closest('[data-step]'); if (b && !b.disabled && e.button === 0) { A.ui('click'); stepStart(b); } });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) d.addEventListener(ev, stepStop);
  d.addEventListener('wheel', e => { if (!isIn(e) || e.target.disabled) return; e.preventDefault(); const id = rowId(e); sellSet(id, sellAmt(id) + (e.deltaY < 0 ? 1 : -1)); e.target.value = sellAmt(id); }, {passive: false});
  d.addEventListener('input', e => { if (!isIn(e)) return; const inp = e.target, dg = inp.value.replace(/\D/g, ''); if (dg !== inp.value) inp.value = dg; if (dg !== '') sellSet(rowId(e), +dg, inp); });
  d.addEventListener('keydown', e => { if (!isIn(e)) return; e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.target.blur(); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const id = rowId(e); sellSet(id, sellAmt(id) + (e.key === 'ArrowUp' ? 1 : -1), e.target); e.target.value = sellAmt(id); } });
  d.addEventListener('focusout', e => { if (isIn(e)) e.target.value = sellAmt(rowId(e)); });
}
function panelClick(e) {
  if (wSwallow) return;
  const fo = e.target.closest('[data-fold]');   // the name area or arrow of a work group folds / unfolds its sub-tasks (the switch and the grip are not in it)
  if (fo) { taskFoldToggle(fo.dataset.fold); A.ui('click'); menuKey = ''; infoKey = ''; renderMenu(); renderInfo(); return; }
  const b =e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.step) { if (e.detail === 0) { const id = b.closest('[data-sellrow]').dataset.sellrow; sellSet(id, sellAmt(id) + +b.dataset.step); } return; }   // a mouse or touch press already stepped on pointerdown
  const d = b.dataset, a = d.id && s.agents.find(a => a.id === +d.id);
  if (d.guide) { A.ui('click'); guideOpen(d.guide); }
  else if (d.closeinfo) { selB = null; selP = null; if (!(menuOpen && tab === 'pets')) selected = null; A.ui('click'); }
  else if (d.tasks) { tasksPop = d.tasks === 'tog' ? !tasksPop : false; pref.set('tasks', tasksPop ? '1' : ''); A.ui('click'); }
  else if (d.soil) { if (S.buySoil(s)) { const sl = S.soilLevel(s); toast(`${soilTier(sl).name} · ${t('ui.toast.soilLevel', {n: sl})}`); A.ui('buy'); } else { toast(t('ui.toast.noCoinsShort')); A.ui('deny'); } }
  else if (d.do) { const want = holdOf(d.do); if (!want || tool !== want) pickSlot(d.do, true); if (want && tool === want && menuOpen) { stow = {tab, sc: $('grid').scrollTop}; openMenu(false, undefined, true); } }
  else if (d.tree) { TUI.open(); }
  else if (d.petact && a) {
    let ok = false;
    if (d.petact === 'pet') ok = S.petAgent(s, a);
    else if (d.petact === 'treat') ok = S.feedPet(s, a, 'treat');
    else if (d.petact === 'snack') ok = S.feedPet(s, a, S.favSnackOf(a));
    else if (d.petact === 'want') ok = S.claimPetWant(s, a);
    else if (d.petact === 'toy') ok = S.tossToy(s, a.x, a.z);
    else if (d.petact === 'hat') {
      const unlocked = BOND.hats.filter(h => S.bondRank(a) >= h.rank);
      const idx = unlocked.findIndex(h => h.id === (a.hat || 'none'));
      ok = S.setPetHat(s, a, unlocked[(idx + 1) % unlocked.length].id);
    }
    A.ui(ok ? 'buy' : 'deny');
    if (ok) { infoKey = ''; renderInfo(); save(); }
  }
  else if (d.rename) { const pa = s.agents.find(q => q.id === +d.rename); if (pa && pa.kind !== 'farmer') { A.ui('click'); renameStart(b, pa); } }
  else if (d.tog) { if (a && S.toggleWork(s, a.id, d.tog)) toast(t(a.works.find(e => e.w === d.tog).on ? 'ui.toast.workOn' : 'ui.toast.workOff', {name: a.name, work: WORK_LABELS[d.tog].toLowerCase()})); A.ui('click'); }
  else if (d.stog) { if (a) S.toggleSub(s, a.id, d.w, d.stog); A.ui('click'); }
  else if (d.rel) {
    if (d.rel === 'ask') { if (a && a.kind !== 'farmer' && a.mode !== 'away') { relAsk = a.id; A.ui('click'); } else A.ui('deny'); }
    else if (d.rel === 'no') { relAsk = null; A.ui('click'); }
    else if (a && S.releasePet(s, a.id)) { relAsk = null; selCard = null; if (selected === a.id) selected = null; menuKey = ''; infoKey = ''; toast(t('ui.toast.released', {name: a.name})); A.ui('click'); }
    else { relAsk = null; A.ui('deny'); }
  }
  else if (d.recipe) {
    const bd = s.buildings.find(x => x.id === +d.id), r = d.recipe === '-' ? null : d.recipe;
    if (bd && (S.setRecipe(s, bd.id, r) || (bd.recipe === r && r))) toast(r ? t('ui.toast.recipe', {name: BUILDINGS[bd.kind].label, recipe: RECIPES[r].name.toLowerCase()}) : t('ui.toast.stopped', {name: BUILDINGS[bd.kind].label}));
    A.ui('click');
  }
  else if (d.wq) { if (S.queueRecipe(s, +d.id, d.wq)) { toast(t('ui.toast.queued', {name: ITEMS[d.wq].name})); A.ui('click'); } else A.ui('deny'); }
  else if (d.wunq) { A.ui(S.unqueueRecipe(s, +d.id, +d.wunq) ? 'click' : 'deny'); }
  else if (d.wloop) { const bd = s.buildings.find(x => x.id === +d.wloop); if (bd) S.setLoop(s, bd.id, !bd.loop); A.ui('click'); }
  else if (d.wup) { const bd = s.buildings.find(x => x.id === +d.wup); if (bd && S.upgradeWorkshop(s, bd.id)) { toast(t('ui.toast.wsLevel', {name: BUILDINGS[bd.kind].label, n: bd.lv})); A.ui('buy'); } else A.ui('deny'); }
  else if (d.wdeliver) { if (S.deliverContract(s, +d.wdeliver)) { toast(t('ui.toast.contract')); A.ui('buy'); } else A.ui('deny'); }
  else if (d.keep) { S.setSell(s, d.keep, !s.sell[d.keep]); toast(t(s.sell[d.keep] ? 'ui.toast.keepNo' : 'ui.toast.keepYes', {name: ITEMS[d.keep].name.toLowerCase()})); A.ui('click'); }
  else if (d.deliver) { if (S.deliverOrder(s, +d.deliver)) { toast(t('ui.toast.hauler')); A.ui('buy'); } else A.ui('deny'); }
  else if (d.skip) { S.skipOrder(s, +d.skip); A.ui('click'); }
  else if (RUI.panelClick(d)) { /* the VOYAGE section (js/route-ui.js) did it */ }
  else if (d.dest) { tripTo = d.dest; A.ui('click'); }
  else if (d.crew) { const id = +d.crew; A.ui('click'); if (tripCrew.has(id)) tripCrew.delete(id); else if (tripCrew.size < MAX_CREW) tripCrew.add(id); else toast(t('ui.toast.crewMax', {n: MAX_CREW})); }
  else if (d.send) {
    const crew = [...tripCrew], why = S.tripProblem(s, tripTo, crew);
    if (!why && S.sendTrip(s, tripTo, crew)) { tripCrew.clear(); A.ui('buy'); }
    else { A.ui('deny'); toast({balloon: t('ui.toast.tripBalloon'), away: t('ui.toast.tripAway'), level: t('ui.toast.tripLevel', {n: EXPEDITIONS[tripTo].fl}), crew: t('ui.toast.tripCrew'), food: t('ui.balloon.needsFood', {n: EXPEDITIONS[tripTo].food * crew.length})}[why] || t('ui.toast.tripNo')); }
  }
  else if (d.move) { const bd = s.buildings.find(x => x.id === +d.move); if (bd) { setTool('move:' + bd.id); selB = null; selP = null; selected = null; A.ui('select'); if (menuOpen) openMenu(false); } }
  else if (d.rot) { const bd = s.buildings.find(x => x.id === +d.rot); if (bd && S.rotateBuilding(s, bd.id)) { A.ui('place'); infoKey = ''; renderInfo(); save(); } else { A.ui('deny'); toast(t('ui.toast.noRoomTurn')); } }
  else if (d.sellb) {
    const bd = s.buildings.find(x => x.id === +d.sellb);
    if (!bd || S.sellProblem(s, bd)) A.ui('deny');
    else if (!sellArmed(bd)) { sellArm = {id: bd.id, until: performance.now() + SELL_ARM_MS}; A.ui('click'); }
    else {
      const label = BUILDINGS[bd.kind].label, site = !!bd.build, r = S.sellBuilding(s, bd.id);
      sellArm = null;
      if (r) { toast(site ? t('ui.toast.cancelled', {name: label}) : t('ui.toast.sold', {name: label})); selB = null; A.ui('buy'); } else A.ui('deny');
    }
  }
  else if (d.cancel) { const bd = s.buildings.find(x => x.id === +d.cancel); if (bd && S.cancelBuild(s, bd.id)) { toast(t('ui.toast.cancelled', {name: BUILDINGS[bd.kind].label})); selB = null; } A.ui('click'); }
  else if (d.qup) { if (S.upgradeQuarry(s, +d.qup)) { toast(t('ui.toast.quarryUp')); A.ui('buy'); } else { toast(t('ui.toast.quarryNo')); A.ui('deny'); } }
  else if (d.pondfarmer) { const bd = s.buildings.find(x => x.id === +d.pondfarmer); if (bd) S.setPondFarmer(s, bd.id, bd.farmer === false); A.ui('click'); }
  else if (d.sell) { const n = S.sellItem(s, d.sell, d.n === 'all' ? Infinity : sellAmt(d.sell)); if (n) { toast(t('ui.toast.soldFor', {n})); A.ui('buy'); sellSync(); } else A.ui('deny'); }
  else if (d.ghenter) { ghEnter(); return; }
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
if (titled || (!helpWanted() && !newFarmFlag)) showUI($('help'), false);   // with the title menu, the WELCOME card waits for the farm pick
else if (newFarmFlag) showUI($('help'), true);
// WHAT'S NEW: the CHANGELOG list. The NEW marker shows until the panel is opened once after an update (no pop-up on load).
const verNum = v => String(v).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
const verLess = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
function logNew() { const seen = pref.get('seenver', null); return seen !== null && verLess(seen, VERSION); }
function syncLogNew() { $('tWn').querySelector('.new').hidden = !logNew(); tabsKey = ''; menuKey = ''; if (s) { updateTabs(); renderMenu(); } }
function openLog() {
  const el = $('wnew'); A.ui('click');
  if (!el._built) { el._built = true; $('wnList').innerHTML = CHANGELOG.map(c => `<section class="wnv"><h3><b>${/^\d/.test(c.v) ? t('ui.wn.v') : ''}${esc(c.v).toUpperCase()}</b><span>${esc(c.title).toUpperCase()}</span><i>${esc(c.date)}</i></h3><ul>${c.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join(''); }
  showUI(el, true); $('wnList').scrollTop = 0; pref.set('seenver', VERSION); syncLogNew();
}
function closeLog() { showUI($('wnew'), false); A.ui('click'); }
$('wnewX').onclick = closeLog;
// a brand-new player has seen everything; a player with older farms sees the marker once
if (pref.get('seenver', null) === null) pref.set('seenver', idx.list.length ? '0' : VERSION);
$('tWn').querySelector('.new').hidden = !logNew();
// title menu: the live farm shows behind it; PLAY opens the farm list, a pick closes the menu (and opens the WELCOME card on a new farm)
const esc = x => String(x).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ago = at => { if (!at) return t('ui.new'); const m = Math.max(0, (Date.now() - at) / 60000); return m < 1 ? t('ui.ago.now') : m < 60 ? t('ui.ago.min', {n: Math.floor(m)}) : m < 1440 ? t('ui.ago.h', {n: Math.floor(m / 60)}) : t('ui.ago.d', {n: Math.floor(m / 1440)}); };
const playT = sec => { const m = Math.floor(sec / 60); return m >= 60 ? t('ui.play.hm', {h: Math.floor(m / 60), m: m % 60}) : t('ui.play.m', {m}); };
let pk = {};   // the picker's one open card: {mode: 'ren' | 'del' | 'busy', id}
let openEl = new Set();   // farms open in other tabs (asked when the picker opens)
function showTitle() {
  syncLogNew(); titled = true; const html = document.documentElement; html.classList.add('titled'); $('title').classList.remove('out');
  if (menuOpen) openMenu(false);
  $('tPlay').firstChild.textContent = idx.list.length ? t('ui.title.continue') : t('ui.title.play'); $('tVer').textContent = VER_LABEL;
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
    if (pk.id === id && pk.mode === 'del') return `<div class="slot"><div class="slotc pf"><span>${t('ui.slot.deleteAsk', {name: nm})}</span><div class="slotr"><button class="tbtn" data-a="keep">${t('ui.slot.keep')}</button><button class="tbtn del" data-a="yes" data-id="${id}">${t('ui.slot.delete')}</button></div></div></div>`;
    if (pk.id === id && pk.mode === 'busy') return `<div class="slot"><div class="slotc pf"><span>${t('ui.slot.busy', {name: nm})}</span><div class="slotr"><button class="tbtn" data-a="keep">${t('ui.ask.ok')}</button></div></div></div>`;
    if (pk.id === id && pk.mode === 'ren') return `<div class="slot"><div class="slotc pf"><input class="sin" maxlength="20" value="${nm}" aria-label="${t('ui.slot.farmName')}"><div class="slotr"><button class="tbtn" data-a="keep">${t('ui.ask.cancel')}</button><button class="tbtn go" data-a="ok" data-id="${id}">${t('ui.slot.saveName')}</button></div></div></div>`;
    const info = e.day ? `<span>${t(e.pets === 1 ? 'ui.slot.infoOne' : 'ui.slot.infoMany', {day: e.day, lv: e.fl, pets: e.pets})}</span><span>${t('ui.slot.coins', {n: fmt(e.coins), time: playT(e.play || 0)})}</span>` : `<span>${t('ui.slot.noDetails')}</span>`;
    return `<div class="slot"><button class="tbtn slotb${id === curId ? ' cur' : ''}" data-a="pick" data-id="${id}"><b>${nm}</b>${info}<span class="ago">${openEl.has(id) ? t('ui.slot.otherTab') : e.at ? t('ui.slot.played', {ago: ago(e.at)}) : ago(e.at)}</span></button><div class="sact"><button class="tbtn" data-a="ren" data-id="${id}" aria-label="${t('ui.slot.renameAria', {name: nm})}">${t('ui.slot.name')}</button><button class="tbtn del" data-a="del" data-id="${id}" aria-label="${t('ui.slot.deleteAria', {name: nm})}">${t('ui.slot.del')}</button></div></div>`;
  }).join('') : `<p class="slotnone">${t('ui.slot.none')}</p>`;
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
  } catch (e) { switching = false; toast(t('ui.toast.switchFail'), 6000, 3); }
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
  updIdx(i => { if (i.list.length < SLOT_MAX) { id = i.next++; i.list.push({id, name: t('ui.farm.default', {n: id}), made: Date.now(), at: 0}); } });
  if (id == null) { toast(t('ui.toast.farmsMax', {n: SLOT_MAX})); return; }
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
  toast(got.length === 1 ? t('ui.goal.one', {text: got[0].text, reward: rewardShort(got[0].reward)}) : t('ui.goal.many', {n: got.length, reward: rewardShort(sum)}), 4500, 2);
  menuKey = ''; infoKey = ''; save(); A.ui('goal');
}
// the quest list (top left, under the wallet; Binaya, 2026-12-02: "a quest list that guides the player on what they can work on at their
// current moment ... like a goal sheet"): the next open goals of goals.js in list order, 3 rows (2 on a phone, 1 on a short landscape screen).
// Rows are kept as nodes and only their counts and bars are patched while values tick, so a click is never lost. A goal that gets done ticks
// its box and slides out; a new goal slides in. The header opens the Journal; a row opens the tab where the goal is worked on.
const QOUT_MS = 800;   // the tick shows, then the row slides out (.q-out: .45 s wait + .3 s)
function updateQuests() {
  const el = $('quests'), on = !!s && s.tut >= S.TUT.CLEAR;
  if (!on) { if (shownUI(el)) showUI(el, false); updateQuests.k = ''; return; }
  const H = document.documentElement.classList, n = H.contains('mq-land') ? 1 : H.contains('mq-narrow') ? 2 : 3;
  const list = nextGoals(s, n), nDone = GOALS.filter(g => goalDone(s, g)).length, k = list.map(g => g.id).join() + '|' + nDone + '|' + uiZ();
  const ql = el.querySelector('.ql');
  if (updateQuests.k !== k) {
    const first = !updateQuests.k; updateQuests.k = k;
    el.querySelector('.qh').innerHTML = `${ico(UI.page, 16, false, '')}<span>${t('ui.quest.title')}</span><span class="rw">${t('ui.log.doneOf', {a: nDone, b: GOALS.length})}</span>`;
    const calm = TEST || calmNum.matches, ids = new Set(list.map(g => g.id));
    for (const r of [...ql.children]) if (!ids.has(r.dataset.q) && !r.classList.contains('q-out')) {   // done (or no longer first in line): tick, then slide out
      const g = GOALS.find(x => x.id === r.dataset.q), got = g && goalDone(s, g);
      if (calm || !got) { r.remove(); continue; }
      r.classList.add('got', 'q-out'); r.querySelector('.qb').innerHTML = ico(UI.check, 16, false, '');
      if (g.need) { r.querySelector('.qp b').textContent = `${fmt(g.need)}/${fmt(g.need)}`; r.querySelector('.gbar i').style.width = '100%'; } setTimeout(() => r.remove(), QOUT_MS);
    }
    for (const g of list) {
      let r = ql.querySelector(`.qrow[data-q="${g.id}"]:not(.q-out)`);
      if (!r) {
        r = document.createElement('button'); r.className = 'qrow'; r.dataset.q = g.id;
        r.innerHTML = `<span class="qb"></span><span class="qt">${g.text.toUpperCase()}</span><span class="rw">${rewardHtml(g.reward)}</span>${g.need ? '<span class="qp"><span class="gbar"><i></i></span><b></b></span>' : ''}`;
        if (!first && !calm) { r.classList.add('q-in'); setTimeout(() => r.classList.remove('q-in'), 300); }
      } else if (updateQuests.z !== uiZ()) r.querySelector('.rw').innerHTML = rewardHtml(g.reward);   // a new UI size rebuilds the icons sharp
      ql.append(r);   // list order (a row that is sliding out stays where it was)
    }
    for (const r of [...ql.querySelectorAll('.q-out')]) ql.prepend(r);
    updateQuests.z = uiZ();
    if (!shownUI(el)) showUI(el, true);
  }
  for (const g of list) if (g.need) {   // the counts tick: patch the bar and the number only
    const r = ql.querySelector(`.qrow[data-q="${g.id}"]:not(.q-out)`); if (!r) continue;
    const cur = Math.min(g.need, g.cur(s)), txt = `${fmt(cur)}/${fmt(g.need)}`, b = r.querySelector('.qp b');
    if (b.textContent !== txt) { b.textContent = txt; r.querySelector('.gbar i').style.width = Math.round(100 * cur / g.need) + '%'; }
  }
}
const questTab = id => { const g = GOALS.find(x => x.id === id); return g && g.tab && tabOpen(g.tab) ? g.tab : 'log'; };   // the drawer tab a quest row opens
$('quests').onclick = e => {
  const h = e.target.closest('.qh'), r = e.target.closest('.qrow'); if (!h && !r) return;
  A.ui('click');
  if (h) { if (menuOpen && tab === 'log') openMenu(false); else openMenu(true, 'log'); return; }
  const g = GOALS.find(x => x.id === r.dataset.q); if (!g) return;
  const fm = g.id === 'tree1' && s.agents.find(a => a.kind === 'farmer');   // the "spend a tree point" goal opens the tree itself
  if (fm) { if (menuOpen) openMenu(false); openTree(fm.id); return; }
  const to = questTab(g.id);
  if (to === 'farm' && (g.unlock || '').startsWith('tool:')) dtabSet('farm', 'tools');   // a tool goal opens the Build drawer on TOOLS
  if (menuOpen && tab === to) openMenu(false); else openMenu(true, to);
};

// the level-up card: one card at a time, never a stack. A skill level that opened something queues one entry (the sim's 'level' event lists the ids);
// level-ups of the same skill that wait together merge into one entry, and the card shows at most 3 of the things with "+n more".
const lvlQueue = []; let lvlShown = 0;
const LVL_SHOW = 3;
function lvlPush(skill, lv, opens) {
  const at = lvlQueue.findIndex(q => q.skill === skill);
  if (at < 0) { lvlQueue.push({skill, lv, opens: [...opens]}); return; }
  const q = lvlQueue[at]; q.lv = Math.max(q.lv, lv); q.opens.push(...opens);
  if (at === 0 && lvlShown) lvlShown = 0;   // the card on screen shows the merged list at once
}
function updateLevelUp() {
  const el = $('lvl'); if (!s || readOnly) return;
  if (titled) { if (shownUI(el)) showUI(el, false); lvlShown = 0; return; }   // a waiting card shows when the game starts, never over the title menu
  if (!lvlQueue.length) { if (shownUI(el)) showUI(el, false); lvlShown = 0; return; }
  if (lvlShown) return;
  const {skill: sk, lv: fl, opens} = lvlQueue[0], was = shownUI(el);
  lvlShown = 1;
  for (const id of opens) if (id !== 'build:land') newSet.add(id);   // land has no card to mark NEW: its plus badges show on the farm
  tabsKey = ''; menuKey = '';
  const where = id => { if (id === 'build:land') return t('ui.lvl.plus'); if (id.startsWith('tab:')) return t('ui.lvl.tab'); const tb = TABS.find(x => x.id === tabOfId(id)); return tb ? t('ui.lvl.in', {name: tb.label.toUpperCase()}) : ''; };   // where the player finds it
  const tile = id => { const u = unlockInfo(id); return `<div class="lu"><span class="ic">${ico(u.art, 36)}</span><span><b>${u.name.toUpperCase()}</b><i>${where(id)}</i></span></div>`; };
  const more = opens.length - LVL_SHOW;
  const fm = sk === 'farming' && s.agents.find(a => a.kind === 'farmer'), tp = fm ? S.treePoints(s, fm) : 0;   // a Farming level-up gave the farmer a skill tree point: say so and open the tree from here
  const treeTile = tp > 0 ? `<div class="lu lt"><span class="ic">${ico(UI.star, 36)}</span><span><b>${t('ui.lvl.treeName')}</b><i>${t('ui.tree.points', {n: tp})}</i></span></div>` : '';
  el.innerHTML = `<div class="lk0">${t('ui.lvl.up')}</div><div class="lh">${ico(SKILLS[sk].icon, 32, false, '', 2)}<span>${SKILLS[sk].name.toUpperCase()}<br>${t('ui.lvl.level', {n: fl})}</span></div>` +
    `<div class="ll">${treeTile}${opens.slice(0, treeTile ? LVL_SHOW - 1 : LVL_SHOW).map(tile).join('')}</div>${more + (treeTile ? 1 : 0) > 0 ? `<div class="lmore on">${t('ui.lvl.more', {n: more + (treeTile ? 1 : 0)})}</div>` : ''}<div class="lbs">${tp > 0 ? `<button class="tbtn" id="lvlTree" data-id="${fm.id}"><span>${ico(UI.star, 18, false)}${t('ui.tree.btn')}</span></button>` : ''}<button class="tbtn go" id="lvlOk"><span>${t('ui.ask.ok')}</span></button></div>`;
  showUI(el, true, !was); if (!was) A.ui('levelup');
}
$('lvl').addEventListener('click', e => {
  const tb = e.target.closest('#lvlTree'); if (tb) { A.ui('click'); const id = +tb.dataset.id; lvlQueue.shift(); lvlShown = 0; showUI($('lvl'), false); openTree(id); return; }
  if (!e.target.closest('#lvlOk')) return; A.ui('click'); lvlQueue.shift(); lvlShown = 0; showUI($('lvl'), false); });

function onResize() {
  if (window.applyUI && window.applyUI() !== onResize.z) {
    const first = onResize.z === undefined; onResize.z = uiZ(); menuKey = '';
    if (!first && s) { infoKey = ''; updateQuests.k = ''; updateWallet.k = ''; updateWallet.s = ''; buildTabs(); tabsKey = ''; updateTabs(); }   // the UI pixel size changed: every icon is rebuilt at the new size (icoMemo is keyed by uiPxDev)
  }
  snapCentred(); snapGrid(); LAYO.relayout(); view.resize();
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
  if (b.build) return t('ui.tip.building', {name: d.label, time: secs(b.build.need - b.build.t)});
  if (b.rb) return t('ui.tip.rebuilding', {name: d.label, time: secs(b.rb.t)});
  if (S.isStation(b)) return t('ui.tip.station', {name: d.label, what: b.recipe ? RECIPES[b.recipe].name.toLowerCase() : t('ui.tip.idle')});
  if (b.kind === 'board') return t(s.orders.length === 1 ? 'ui.tip.orders.one' : 'ui.tip.orders.other', {name: d.label, n: s.orders.length});
  if (b.kind === 'ring') return t(s.battle.run ? 'ui.tip.runOn' : 'ui.tip.runReady', {name: d.label});
  if (b.kind === 'balloon') return s.trip ? t('ui.tip.tripAway', {name: d.label, time: secs(EXPEDITIONS[s.trip.to].time - s.trip.t)}) : t('ui.tip.tripReady', {name: d.label});
  if (d.store) return t('ui.tip.stored', {name: d.label, n: S.storedCount(s)});
  if (b.kind === 'fishpond') return t('ui.tip.fishing', {name: d.label});
  return d.label;
}
function tileInfo(tile, tl, pt) {
  if (!tile) return '';
  if (!tl) return '';
  const bk = buildKind(tool), mb = movingB(tool);
  if (bk) { const g = placeAt(bk, tl, pt, heldRot(tool)), why = S.placeProblem(s, bk, g.x, g.z, heldRot(tool)); return why ? placeText(bk, why) : t('ui.tip.freeSpot', {name: BUILDINGS[bk].label.toLowerCase()}); }
  if (mb) { const g = placeAt(mb.kind, tl, pt, moveR), why = S.moveProblem(s, mb, g.x, g.z, moveR); return why ? placeText(mb.kind, why) : t('ui.tip.freeSpot', {name: BUILDINGS[mb.kind].label.toLowerCase()}); }
  const b = S.buildingAt(s, tl.x, tl.z);
  if (b) return buildingTip(b);
  if (tl.n) return featText(tl);
  if (tl.road) return t('ui.tip.path', {n: ROAD.speed}) + (tool === 'hoe' ? t('ui.tip.pathHoe') : '');
  if (!tl.soil && tool === 'road') return t('ui.tip.grassPath', {n: ROAD.cost});
  if (!tl.soil && tool === 'flower') return t('ui.tip.grassFlower', {n: FLOWER_COST});
  if (!tl.soil) return useKind(tool) === 'sapling' || tool === 'sapling' ? t(s.items.sapling > 0 ? 'ui.tip.grassSapling' : 'ui.tip.grassSaplingCost', {n: SAPLING_COST}) : tool && tool.startsWith('bush:') ? t('ui.tip.grassBush', {name: BUSHES[tool.slice(5)].name.toLowerCase(), n: BUSH_PLANT}) : S.cropById[tool] && S.cropById[tool].orchard ? t('ui.tip.grassOrchard')
    : tool === 'hoe' ? (S.canTill(s, tl.x, tl.z) ? t('ui.tip.grassTill', {n: S.hoeCost(s)}) : tillWhy(tl)) : t('ui.tip.grassPlot');
  const p = S.plotAt(s, tl.x, tl.z) || tl, c = p.crop;   // the plot's crop, sign and fertilizer live on its corner cell
  if (!c) return S.cropById[tool] ? t('ui.tip.emptyReady', {name: S.cropById[tool].name}) : p.sign ? (S.canReplant(s) ? t('ui.tip.emptyReplant', {name: S.cropById[p.sign].name}) : t('ui.tip.emptyShed', {name: S.cropById[p.sign].name})) : t('ui.tip.empty');
  const cr = S.cropById[c.id];
  const fert = p.fert > 0 ? t('ui.tip.fert', {n: p.fert}) : '';
  if (cr.orchard) return c.g < 1 ? t('ui.tip.orGrow', {name: cr.name, pct: Math.round(c.g * 100)}) : S.cropRipe(c) ? t('ui.tip.orRipe', {name: cr.name, n: PLOT_YIELD, coins: cr.sell * PLOT_YIELD}) : t('ui.tip.orMature', {name: cr.name, pct: Math.round(c.f * 100)});
  if (c.g >= 1) return t('ui.tip.ripe', {name: cr.name, n: pickN(cr), coins: cr.sell * pickN(cr)});
  return t('ui.tip.growing', {name: cr.name, pct: Math.round(c.g * 100), wet: c.wet > 0 ? t('ui.tip.watered') : t('ui.tip.needsWater'), fert});
}
// why the hoe can't make a plot on the 2x2 block holding this grass cell
function tillWhy(tl) {
  const cells = S.plotCells(s, tl.x, tl.z);
  if (cells.some(c => !c)) return t('ui.till.next');
  if (cells.some(c => c.soil)) return t('ui.till.part');
  if (cells.some(c => c.b)) return t('ui.till.bld');
  if (cells.some(c => c.road)) return t('ui.till.road');
  if (cells.some(c => c.n && c.n.k === 'bush')) return t('ui.till.bush');
  if (cells.some(c => c.n && c.n.k !== 'flower')) return t('ui.till.tree');
  return t('ui.till.stone');
}
const PLACE_KEYS = {locked: 'ui.place.locked', land: 'ui.place.land', busy: 'ui.place.busy', tree: 'ui.place.tree', soil: 'ui.place.soil', grid: 'ui.place.grid'};
const placeText = (bk, why) => t(PLACE_KEYS[why] || 'ui.place.default');
const sentence = text => t('ui.sentence', {text});
function featText(tl) {
  if (tool === 'clear' && tl.n.k === 'flower') return t('ui.feat.flowerClear');
  if (tl.n.clr || tool === 'clear') { const k = tl.n.k, what = k === 'tree' ? t('ui.feat.tree') : k === 'rock' ? t('ui.feat.rock') : k === 'bush' ? BUSHES[tl.n.v].name : t('ui.feat.flowers'); return t(tl.n.clr ? 'ui.feat.clearing' : 'ui.feat.clear', {what}); }
  const n = tl.n, st = S.featStage(n), mark = n.mark ? t('ui.feat.marked') : '';
  if (n.k === 'tree') return td('ui.feat.stage', S.treeStage(n)) + mark + (st >= 3 ? (n.mark ? t('ui.feat.chop') : t('ui.feat.axe')) : t('ui.feat.growing'));
  if (n.k === 'rock') return (st ? t('ui.feat.rockOf', {name: ITEMS[n.v] ? ITEMS[n.v].name.toLowerCase() : t('ui.feat.stone')}) : t('ui.feat.rubble')) + mark + (st ? (n.mark ? t('ui.feat.mine') : t('ui.feat.pick')) : t('ui.feat.forms'));
  if (n.k === 'bush') { const B = BUSHES[n.v]; return t('ui.feat.bush', {name: B.name, what: n.g >= 1 ? (n.o ? t('ui.feat.bushRare') : '') + t('ui.feat.bushRipe') : t('ui.feat.bushGrow'), need: B.lvl > lv('foraging') ? t('ui.feat.bushNeeds', {n: B.lvl}) : ''}); }
  if (n.k === 'flower') return t('ui.feat.flower');
  return FEATURES[n.k] ? FEATURES[n.k].name : '';
}
let warned = '';
const warnOnce = msg => { if (warned !== msg) { warned = msg; toast(msg); } };
let placedRun = null;   // buildings placed in this press, for one combined toast
function paintAt(e) {
  if (!tool || look()) return;
  const {tile: picked, pt} = view.pick(e.clientX, e.clientY); if (!picked) return;
  const pk = buildKind(tool) || (movingB(tool) || {}).kind, ht = S.tileAt(s, picked.x, picked.z);
  const oc = S.cropById[tool] && S.cropById[tool].orchard;
  // a footprint (a building, or a new 2x2 patch of the hoe or an orchard plant on grass) is centred on the pointer
  const tile = pk ? placeAt(pk, picked, pt, movingB(tool) ? moveR : heldRot(tool)) : ht && (saplingTool() ? true : !ht.soil && (tool === 'hoe' || oc)) ? centred(picked, pt, 2, 2) : picked;   // (a sapling's 2x2 window too)
  const tl = S.tileAt(s, tile.x, tile.z), bk = buildKind(tool);
  // seeds, clear, fertilizer and tonic act on a whole plot: once per plot in a drag, like one cell before (the hoe starts a new plot on each free cell)
  // a tree is one thing on its 4 cells: a drag over them acts once
  const po = plotTool(tl) && S.plotAt(s, tile.x, tile.z), ft = tl && tl.nc ? S.featTile(s, tl) : tile, k = po ? 'p' + po.x + ',' + po.z : ft.x + ',' + ft.z; if (painted.has(k)) return; painted.add(k);
  const mb = movingB(tool);
  if (moveId(tool) != null) {   // putting a held building down
    if (painted.size > 1) return;
    if (!mb) { setTool(null); return; }
    const d = BUILDINGS[mb.kind], why = tl ? S.moveProblem(s, mb, tile.x, tile.z, moveR) : 'land';
    const done = () => { if (moveVia) setTool('mover'); else { setTool(null); selB = mb.id; infoKey = ''; renderInfo(); } };   // from the MOVE tool: back to it, ready for the next one
    if (!why && mb.x === tile.x && mb.z === tile.z && moveR === (mb.r || 0)) done();
    else if (!why && S.moveBuilding(s, mb.id, tile.x, tile.z, moveR)) { toast(t('ui.place.moved', {name: d.label})); A.ui('place'); done(); save(); }
    else { A.ui('deny'); toast(!tl ? t('ui.place.landDot') : sentence(placeText(mb.kind, why))); }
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
      const done = placedRun.n === 1 ? t('ui.place.placed', {name: d.label, time: secs(s.buildings.at(-1).build ? s.buildings.at(-1).build.need : 0)}) : t('ui.place.placedMany', {n: placedRun.n, name: d.label});
      if (max || poor) { setTool(null); toast(t('ui.join', {a: done, b: max ? t('ui.place.most', {n: d.max}) : missing(cost)})); }
      else { toast(done); updateChip(); renderMenu(); }
    } else if (painted.size === 1) { A.ui('deny'); toast(!tl ? t('ui.place.landDot') : !S.canPay(s, S.buildCost(s, bk)) ? missing(S.buildCost(s, bk)) : sentence(placeText(bk, why))); }
    return;
  }
  if (tool === 'net') {
    if (painted.size > 1) return;
    const id = critterNear(e), pk = view.pick(e.clientX, e.clientY), vp = id ? view.critterAt(id) : null, at = vp || pk.pt;   // your own swing, at once: at the critter, or at the spot you clicked
    if (at) S.swingNet(s, at.x, at.z, id || undefined);
    return;
  }
  if (!tl) { warnOnce(t('ui.place.landDot')); return; }
  if (tool === 'clear' && tl.n && tl.n.k !== 'flower') {   // trees, rocks and bushes are marked for the farmer or a pet to clear (a flower goes at once, below); a drag keeps the first cell's choice
    if (painted.size === 1 || markOn === undefined) markOn = !tl.n.clr;
    if (!S.markClear(s, tl, markOn) && painted.size === 1 && tl.res) warnOnce(t('ui.warn.petWorking'));
    return;
  }
  if (tool === 'axe' || tool === 'pick') {
    const k = tool === 'axe' ? 'tree' : 'rock';
    if (!tl.n || tl.n.k !== k) { if (painted.size === 1) warnOnce(tool === 'axe' ? t('ui.warn.axe') : t('ui.warn.pick')); return; }
    if (painted.size === 1 || markOn === undefined) markOn = !tl.n.mark;
    S.markTile(s, tl, tool, markOn); return;
  }
  const uk = useKind(tool);
  if (uk) {
    const r = S.useItem(s, uk, tl);
    if (r === 'none') { warnOnce(t('ui.warn.noUse', {name: USES[uk].name.toLowerCase()})); setTool(null); }
    else if (!r) warnOnce(uk === 'fertilizer' ? (tl.soil ? t('ui.warn.fertDone') : t('ui.warn.fertPlot')) : uk === 'tonic' ? t('ui.warn.tonic')
      : t('ui.warn.sapling'));
    else if (!s.items[uk]) setTool(null);
    return;
  }
  const r = S.paintTile(s, tl, tool);
  if (r === 'gh') { A.ui('deny'); warnOnce(t('ui.gh.glassOnly')); return; }   // a glass plant planted outdoors
  if (tool === 'road') { if (r === 'poor') warnOnce(t('ui.warn.pathPoor')); else if (!r && painted.size === 1 && !tl.road) warnOnce(tl.soil ? t('ui.warn.pathPlot') : t('ui.warn.pathGrass')); return; }
  if (tool === 'flower') { if (r === 'poor') warnOnce(t('ui.warn.flowerPoor')); else if (!r && painted.size === 1) warnOnce(t('ui.warn.flowerGrass')); return; }
  if (tool === 'sapling' || (tool && tool.startsWith('bush:'))) { if (r === 'poor') warnOnce(t('ui.warn.thatPoor')); else if (!r && painted.size === 1) warnOnce(tool === 'sapling' ? t('ui.warn.sapling') : t('ui.warn.bush')); return; }
  if (r === 'poor') warnOnce(tool === 'hoe' ? t('ui.warn.tillPoor') : t('ui.warn.seedPoor'));
  else if (!r && tool === 'hoe' && !tl.soil && !tl.b && painted.size === 1) warnOnce(sentence(tillWhy(tl)));
  else if (!r && S.cropById[tool] && S.cropById[tool].orchard) warnOnce(tl.soil && !tl.gr ? t('ui.warn.orchardPlot') : t('ui.warn.orchardRoom'));
  else if (!r && S.cropById[tool] && S.cropById[tool].need && tl.soil && !S.needMet(s, S.plotAt(s, tl.x, tl.z), S.cropById[tool])) warnOnce(t('ui.warn.need', {short: NEEDS[S.cropById[tool].need].short, text: NEEDS[S.cropById[tool].need].text}));
  else if (!r && S.cropById[tool] && S.rareHeld(s, S.cropById[tool])) warnOnce(t('ui.warn.rareHeld', {name: S.cropById[S.cropById[tool].after].name}));
  else if (!r && S.cropById[tool] && !tl.soil && !tl.b) warnOnce(t('ui.warn.seedPlot'));
  if (r === true && S.cropById[tool] && s.tut < S.TUT.CLEAR) { s.tut = S.TUT.CLEAR; toast(t('ui.toast.planted'), 7500); }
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
let uiHidden = false;   // the hide-UI key (hideUI below): while true the world is only for looking at: the camera moves, nothing else answers a click or a key
const TAP_PX = {mouse: 6, touch: 14};   // how far a press may wander and still count as a click / tap
const pinchInfo = () => { const [a, b] = [...pts.values()]; return {d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}; };
const isTap = d => d && d.far < (d.touch ? TAP_PX.touch : TAP_PX.mouse);
// the cell under a finger: highlight it (and the building in your hand) while the finger is down
function aimAt(e) { const {tile, building, pt} = view.pick(e.clientX, e.clientY); hoverCell(tile, building, pt); }
cv.addEventListener('pointerdown', e => {
  if (!view) return;
  cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (pts.size === 2) {   // a second finger: pinch. What the first finger was about to do is dropped.
    if (drag && drag.mode === 'pan') view.endDrag();
    drag = null; pinch = {...pinchInfo(), turn: 0, turning: false, mx: 0, my: 0, zoom: 0, tilt: null}; view.startDrag();
    view.setCursor(null); if (!ghostKind(tool)) view.setGhost(null); hideTip(); landClear(); return;
  }
  if (pts.size > 2) return;
  const wasMenuOpen = menuOpen;
  if (tool && !look() && menuOpen && e.button === 0 && !uiHidden) { stow = {tab, sc: $('grid').scrollTop}; openMenu(false, undefined, true); }   // working in the world again: the drawer steps aside
  const touch = e.pointerType !== 'mouse';
  const {agent, building} = view.pick(e.clientX, e.clientY);
  const plus = e.button === 0 && !uiHidden ? view.plusAt(e.clientX, e.clientY, touch ? 32 : 20) : null;   // a land plus under the pointer: a tap on it buys, a drag from it pans
  const mode = e.button === 2 ? 'orbit' : (e.button === 1 || e.shiftKey || idle() || plus || uiHidden) ? 'pan' : 'paint';
  drag = {x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, far: 0, mode, agent, building, touch, plus, wait: touch && mode === 'paint'};
  if (mode === 'paint' && touch && (wasMenuOpen || performance.now() - dblSlot.pick < 400)) { drag.wait = drag.hold = true; }   // a touch tap that just stowed the drawer (or the tail of a double-tap) aims the ghost, never accidentally places
  painted = new Set(); placedRun = null; warned = ''; if (!plus) { hideTip(); if (touch) landClear(); }   // a tap elsewhere hides the price on a phone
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
      if (!drag.hold && drag.far >= TAP_PX.touch && !buildKind(tool) && tool !== 'net') { drag.wait = false; minimizeSeed(); paintAt({clientX: drag.x0, clientY: drag.y0}); paintAt(e); }
      return;
    } else paintAt(e);
    if (!isTap(drag)) landClear();
    showUI(tip, false); view.setCursor(null); return;
  }
  if (e.pointerType === 'touch' || uiHidden) return;   // a mouse or a hovering pen shows hover tips (none while the UI is hidden)
  const {tile, building, pt} = view.pick(e.clientX, e.clientY);
  hoverCell(tile, building, pt);
  const pl = view.plusAt(e.clientX, e.clientY, 20);   // resting on a land plus: the price shows above it
  if (pl) { if (!landSel || landSel.cx !== pl.cx || landSel.cz !== pl.cz || landSel.sd !== pl.sd) landShow(pl); return; }
  landClear();
  if (!look()) { showUI(tip, false); return; }   // popup text comes only from the magnifier
  const text = say(tipText(e));
  if (text) tip.textContent = text; showUI(tip, !!text);
  tip.style.left = g2(Math.min(scrW() - tip.offsetWidth - 8, e.clientX / uiZ() + 14)) + 'px'; tip.style.top = g2(e.clientY / uiZ() - 34) + 'px';   // whole UI pixels
});
// what's under the pointer, in words
function tipText(e) {
  const {tile, agent, building, critter, pt} = view.pick(e.clientX, e.clientY), tl = tile && S.tileAt(s, tile.x, tile.z);
  const cr = critter ? S.crittersOf(s).find(c => c.id === critter) : tool === 'net' || coarse ? S.crittersOf(s).find(c => c.id === critterNear(e)) : null;
  if (cr) { const C = CRITTERS[cr.k]; return tool === 'net' ? t('ui.tip.netCan', {name: C.name}) : t('ui.tip.flutter', {name: C.name}); }
  if (agent) { const a = s.agents.find(a => a.id === agent); if (a) return a.kind === 'farmer' ? t('ui.pets.youTip') : t('ui.tip.pet', {name: a.name, kind: PETS[a.kind].name.toLowerCase(), status: statusOf(a)}); }
  if (building && idle()) { const b = s.buildings.find(b => b.id === building); if (b) return buildingTip(b); }
  return tileInfo(tile, tl, pt);
}
// touch: a tap shows what's under the finger for a moment, above the finger so it isn't hidden
function tapTip(e) {
  const text = say(tipText(e)); if (!text) return;
  const {tile, building, pt} = view.pick(e.clientX, e.clientY); hoverCell(tile, building, pt);
  tip.textContent = text; showUI(tip, true); tip.style.whiteSpace = 'normal'; tip.style.maxWidth = (scrW() - 16) + 'px';
  tip.style.left = g2(Math.max(8, Math.min(scrW() - tip.offsetWidth - 8, e.clientX / uiZ() - tip.offsetWidth / 2))) + 'px';
  tip.style.top = g2(Math.max(8, e.clientY / uiZ() - tip.offsetHeight - 44)) + 'px';
  clearTimeout(tipT); tipT = setTimeout(hideTip, 2600);
}
function hideTip() { clearTimeout(tipT); showUI(tip, false); tip.style.whiteSpace = ''; tip.style.maxWidth = ''; if (view && idle()) view.setCursor(null); }
// ---------- land for sale: the plus on the edge of a chunk (drawn by the view, see view.js plusAt) ----------
// Hover (mouse) or a first tap (phone) shows the price above the plus; a click, or a second tap on the same plus, buys the chunk. The tip is
// patched only when the price or the plus's place on screen changes.
let landSel = null, landKey = '';   // landSel: {cx, cz, sd}, the plus whose price is showing (sd: which edge of the plot)
function landShow(pl) { landSel = {cx: pl.cx, cz: pl.cz, sd: pl.sd}; landKey = ''; view.setPlusHot(pl.cx, pl.cz); landTip(pl); }
function landClear() { if (!landSel) return; landSel = null; landKey = ''; view.setPlusHot(null, null); showUI(tip, false); }
function landTip(pl) {
  const c = view.place === 'gh' ? S.ghBayCost(s) : S.chunkCost(s), k = JSON.stringify(c) + ':' + payK(c) + ':' + g2(pl.x) + ':' + g2(pl.y) + ':' + uiZ();
  if (k === landKey) return; landKey = k;
  tip.innerHTML = `<span class="land"><span>${view.place === 'gh' ? t('ui.gh.bay') : t('ui.land.new')}</span>${priceSub(c)}</span>`;
  tip.style.whiteSpace = ''; tip.style.maxWidth = ''; showUI(tip, true);
  // the tip keeps 10 css px clear of the badge and 6 clear of every other plus: above, else below, else beside it
  const z = uiZ(), wc = tip.offsetWidth * z, hc = tip.offsetHeight * z, G = 10, M = 8, W = innerWidth, H = innerHeight, others = view.plusOthers(pl.cx, pl.cz, pl.sd), hb = pl.half + 6;
  const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const spots = [[cl(pl.x - wc / 2, M, W - wc - M), pl.y - pl.half - G - hc], [cl(pl.x - wc / 2, M, W - wc - M), pl.y + pl.half + G], [pl.x + pl.half + G, pl.y - hc / 2], [pl.x - pl.half - G - wc, pl.y - hc / 2]];
  const free = ([x, y]) => x >= M && y >= M && x + wc <= W - M && y + hc <= H - M && others.every(([ox, oy]) => ox + hb < x || ox - hb > x + wc || oy + hb < y || oy - hb > y + hc);
  const [tx, ty] = spots.find(free) || spots[0];
  tip.style.left = g2(tx / z) + 'px'; tip.style.top = g2(ty / z) + 'px';
}
function landTick() {   // each frame while a price shows: follow the plus; drop it when the chunk is bought or the plus is hidden (far camera, off screen)
  if (!landSel) return;
  const pos = !(view.place === 'gh' ? S.ghOwns(s, landSel.cx, landSel.cz) : S.ownsChunk(s, landSel.cx, landSel.cz)) && view.plusPos(landSel.cx, landSel.cz, landSel.sd);
  if (pos) landTip(pos); else landClear();
}
function landBuy(cx, cz) {
  if (view.place === 'gh') {   // a new bay inside the greenhouse: coins and materials
    if (S.buyBay(s, cx, cz)) { toast(t('ui.gh.bayBought'), 6000); A.ui('buy'); view.redrawGround(s); view.landRise(s, cx, cz, A.fx); landClear(); save(); }
    else { A.ui('deny'); toast(missing(S.ghBayCost(s))); landKey = ''; }
    return;
  }
  if (S.buyChunk(s, cx, cz)) {
    toast(t('ui.land.bought'), 6000);
    view.redrawGround(s); view.landRise(s, cx, cz, A.fx); landClear();
  } else { toast(t('ui.land.costs', {n: fmt(S.chunkCost(s).coins)})); landKey = ''; }
}
cv.addEventListener('pointerleave', e => { if (e.pointerType === 'touch') return; showUI(tip, false); if (view) { view.setCursor(null); view.setGhost(null); landClear(); } });
// what the cell under the pointer would do with what's in your hand
function hoverCell(tile, building, pt) {   // (a footprint is centred on the pointer: placeAt; pt = the ground point under it)
  if (uiHidden) { view.setCursor(null); view.setGhost(null); return; }
  lastHover = {tile, building, pt};
  const t = tile && S.tileAt(s, tile.x, tile.z), bk = buildKind(tool);
  if (bk) { const r = heldRot(tool), [fw, fd] = S.footprint(bk, r), g = placeAt(bk, tile, pt, r), ok = !!g && S.canPlace(s, bk, g.x, g.z, r); view.setGhost(bk, g, ok, r); view.setCursor(g, ok, fw, fd); return; }
  const mb = movingB(tool);
  if (mb) { const [fw, fd] = S.footprint(mb.kind, moveR), g = placeAt(mb.kind, tile, pt, moveR), ok = !!g && !S.moveProblem(s, mb, g.x, g.z, moveR); view.setGhost(mb.kind, g, ok, moveR); view.setCursor(g, ok, fw, fd); return; }
  view.setGhost(null);
  const hb = building || (mover() && t && t.b);   // the MOVE tool also takes a building by any cell of its footprint (an arch's gap, a hole in the model)
  if (idle() && hb) { const b = s.buildings.find(b => b.id === hb); if (b) { view.setCursor({x: b.x, z: b.z}, true, b.fw, b.fd); return; } }
  if (!t) { view.setCursor(null); return; }
  const uk = useKind(tool), p = S.plotAt(s, t.x, t.z), oc = S.cropById[tool] && S.cropById[tool].orchard;
  // red = the click would be refused: the cursor asks the sim's own checks (paintProblem, useProblem), never a copy of the rule. Not enough coins is not red (the click says so).
  if (saplingTool()) { const g = centred(tile, pt, 2, 2), gt = S.tileAt(s, g.x, g.z); view.setCursor(g, !(uk ? S.useProblem(s, uk, gt) : S.paintProblem(s, gt, tool)), 2, 2); return; }   // the sapling's 2x2 window
  const ft = t.n && t.n.k === 'tree' ? S.featTile(s, t) : null;   // a tree is outlined whole, from any of its 4 cells
  const nw = !t.soil && (tool === 'hoe' || oc) ? centred(tile, pt, 2, 2) : null;   // a new 2x2 patch on grass, centred on the pointer
  const ok = idle() || tool === 'net' ? true : tool === 'axe' ? !!t.n && t.n.k === 'tree' : tool === 'pick' ? !!t.n && t.n.k === 'rock'
    : uk ? !S.useProblem(s, uk, t) : !S.paintProblem(s, nw ? S.tileAt(s, nw.x, nw.z) : t, tool);   // a new 2x2 patch (the hoe, an orchard plant) is judged on its north-west cell, like the click
  // a plot tool (or no tool over soil) outlines the whole 2x2 plot the click would act on; the hoe and an orchard plant over grass
  // outline the new 2x2 patch centred on the pointer
  if (p && (plotTool(t) || idle())) view.setCursor({x: p.x, z: p.z}, ok, 2, 2);
  else if (nw) view.setCursor(nw, ok, 2, 2);
  else if (ft && (tool || idle() && !mover())) view.setCursor(ft, ok, 2, 2);   // a tree is outlined whole (2x2), also with an empty hand
  else view.setCursor(tool ? tile : null, ok);
}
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
  if (uiHidden) { drag = null; cv.classList.remove('drag'); return; }   // hidden UI: a click only ended a camera drag
  const tap = isTap(drag);
  if (tap && e.button === 0 && idle() && menuOpen) openMenu(false);   // a normal click in the world hides the drawer (Binaya, 2026-11-30: "Normal clicking outside of a menu should hide the menu.")
  if (tap && e.button === 2 && (moveId(tool) != null || mover())) { stow = null; putAway(); A.ui('click'); }   // right-click puts a held building back (to the MOVE tool if it came from there), or puts the MOVE tool away
  else if (drag.wait) {   // touch with a tool, never started painting: it acts where the finger lifts
    if (!drag.hold && (tap || ghostKind(tool))) { if (tap) minimizeSeed(); paintAt(e); }
    view.setCursor(null); view.setGhost(null);
  } else if (drag.touch && drag.mode === 'paint') view.setCursor(null);
  if (tap && drag.plus) {   // the plus on the edge of land for sale: a click buys; on a phone the first tap shows the price and the second tap on the same plus buys
    const pl = drag.plus;
    if (drag.touch && !(landSel && landSel.cx === pl.cx && landSel.cz === pl.cz)) { A.ui('select'); landShow(pl); }
    else landBuy(pl.cx, pl.cz);
  } else if (mover()) {   // the MOVE tool: a click (not a drag) that began as a pan picks up the building under it; a press that just put one down is ignored
    if (tap && e.button === 0 && drag.mode === 'pan') { const pk = view.pick(e.clientX, e.clientY), tb = pk.tile && S.tileAt(s, pk.tile.x, pk.tile.z); pickMove(drag.building || (tb && tb.b)); }
  } else if (tap && drag.agent) {
    const a = s.agents.find(a => a.id === drag.agent);
    if (a) {
      if (a.kind !== 'farmer' && a.mode !== 'away') {
        if (a.want && (a.want.kind === 'pet' || a.want.kind === 'gift')) S.claimPetWant(s, a);
        else S.petAgent(s, a);
      }
      selected = a.id; selB = null; selP = null; A.ui('select'); infoKey = ''; renderInfo();
    }
    else if (drag.touch && look()) tapTip(e);
  } else if (tap && drag.building && idle() && e.button === 0) {
    if (menuOpen) openMenu(false);
    // a nest with a pet in it selects that pet: its ring, its panel and its work area show (Binaya, 2026-11-30: "Clicking on a nest that has a pet assigned
    // to it should also highlight the pet, show it's information, and show the pet's work range."); an empty nest shows the nest panel as before
    const bd = s.buildings.find(b => b.id === drag.building), owner = bd && bd.kind === 'nest' && s.agents.find(a => a.nest === bd.id);
    if (bd && bd.kind === 'playmat' && !bd.build) S.tossToy(s, bd.x + bd.fw / 2, bd.z + bd.fd / 2);
    if (owner) { selected = owner.id; selB = null; selP = null; } else { selB = drag.building; selected = null; }
    A.ui('select'); infoKey = ''; renderInfo();
  } else if (tap && idle() && e.button === 0 && !drag.agent && plotTap(e)) {
    // a planted plot was tapped: its plant panel is open
  } else if (tap && drag.touch && idle()) { if (look()) tapTip(e); if (selB || selP || selected) { selB = null; selP = null; selected = null; infoKey = ''; renderInfo(); } }
  else if (tap && idle() && e.button === 0 && (selB || selP || selected)) { selB = null; selP = null; selected = null; infoKey = ''; renderInfo(); }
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
// Smooth wheel scrolling in the panels (Binaya, 2026-12-02: "Scrolling is not smooth. It's very jumpy and scrolls in large increments"):
// a mouse-wheel notch (line or page deltas, or a big whole pixel delta) is caught and the panel glides to its target with 1 - exp(-k*dt);
// a notch moves about a fifth of the panel (never more than the browser's own step), and fast spins add up. A touchpad (small pixel
// deltas) keeps the browser's own scrolling. Reduced motion: the glide is just much shorter.
const sw = {el: null, to: 0, raf: 0, t: 0, last: 0};
function swScroller(t, dy) {
  for (let el = t; el && el !== document.body && el !== cv; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1) continue;
    const oy = getComputedStyle(el).overflowY; if (oy !== 'auto' && oy !== 'scroll') continue;
    return (dy < 0 ? el.scrollTop > 0 : el.scrollTop < el.scrollHeight - el.clientHeight - 1) ? el : null;
  }
  return null;
}
function swStep(ts) {
  const el = sw.el; sw.raf = 0; if (!el || !el.isConnected) { sw.el = null; return; }
  if (Math.abs(el.scrollTop - sw.last) > 2) { sw.el = null; return; }   // the player dragged the bar or a script moved it: stop gliding
  const dt = Math.min(0.05, Math.max(0, (ts - (sw.t || ts)) / 1000)); sw.t = ts;
  const k = calmNum.matches ? 60 : 18, d = sw.to - el.scrollTop, v = Math.abs(d) < 1.5 ? sw.to : el.scrollTop + d * (1 - Math.exp(-k * dt));
  const before = el.scrollTop; el.scrollTop = v; sw.last = el.scrollTop;
  if (Math.abs(sw.to - el.scrollTop) >= 0.5 && (el.scrollTop !== before || v === before)) sw.raf = requestAnimationFrame(swStep);   // a frame with dt 0 moves nothing; a step the browser rounds away ends the glide
  else sw.el = null;
}
addEventListener('wheel', e => {
  if (e.ctrlKey) { e.preventDefault(); return; }
  if (e.defaultPrevented || TEST || e.target === cv || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  const notch = e.deltaMode !== 0 || (Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY)); if (!notch) { sw.el = null; return; }
  const el = swScroller(e.target, e.deltaY); if (!el) return;
  e.preventDefault();
  const raw = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * el.clientHeight : e.deltaY;
  const step = Math.sign(raw) * Math.min(Math.abs(raw), Math.max(32, el.clientHeight * 0.2)), max = el.scrollHeight - el.clientHeight;
  if (sw.el !== el) { sw.el = el; sw.to = el.scrollTop; sw.t = 0; }
  sw.to = Math.max(0, Math.min(max, sw.to + step)); sw.last = el.scrollTop;
  if (!sw.raf) sw.raf = requestAnimationFrame(swStep);
}, {passive: false});
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) addEventListener(g, e => e.preventDefault(), {passive: false});
addEventListener('touchmove', e => { if (e.touches.length > 1 && e.target !== cv) e.preventDefault(); }, {passive: false});
const heldKeys = new Map();   // movement keys now down (token -> action); view.keys[w/a/s/d] is on while any key bound to that direction is held
const moveOn = id => { for (const a of heldKeys.values()) if (a === id) return true; return false; };   // heldKeys: token -> action id
addEventListener('keydown', e => {
  if (kbWait || !view || e.target.closest('input,textarea') || (RUI && RUI.on) || (GUI && GUI.on)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;   // browser shortcuts (Ctrl+R, Ctrl+F, Alt+Left...) never act on the farm
  if (e.key.startsWith('Arrow') && e.target.closest('[data-slide],.wgrip')) return;   // arrows on a focused slider or work-order grip move that, not the camera
  const [act0, tok] = keyAct(e);
  if (e.repeat && act0 !== 'zin' && act0 !== 'zout' && !KEY_DIR[act0]) return;   // holding a key repeats only the pan and the zoom; every toggle answers once per press
  if (e.key === 'Escape' && TUI.on) { e.preventDefault(); e.stopPropagation(); TUI.close(); return; }
  if (e.key === 'Escape' && LM.on) { e.preventDefault(); e.stopPropagation(); LM.close(); return; }
  if (e.key === 'Escape' && shownUI($('wnew'))) { e.preventDefault(); e.stopPropagation(); closeLog(); return; }
  if (titled) { if (e.key === 'Escape' && !menuOpen && $('tCard').classList.contains('pick')) setPick(false); if (e.key !== 'Escape') return; }
  const act = act0;
  if (uiHidden && !KEY_DIR[act] && act !== 'hideui' && e.key !== 'Escape' && act !== 'rotate' && act !== 'zin' && act !== 'zout' && act !== 'home' && act !== 'turnl' && act !== 'turnr') return;   // hidden UI: only the hide key, Esc and the camera keys answer
  if (KEY_DIR[act]) { heldKeys.set(tok, act); view.keys[KEY_DIR[act]] = true; e.preventDefault(); }
  if (act === 'hideui' || (e.key === 'Escape' && uiHidden)) { e.preventDefault(); hideUI(e.key === 'Escape' ? false : !uiHidden); if (e.key === 'Escape') return; }   // Esc while hidden only brings the UI back
  if (e.key === 'Escape') { if (moreShown()) setMore(false); else if (tool) { stow = null; putAway(); } else if (shownUI($('tasks'))) { tasksPop = false; pref.set('tasks', ''); infoKey = ''; renderInfo(); } else if (selB || selP || (selected && !menuOpen)) { selB = null; selP = null; selected = null; infoKey = ''; renderInfo(); } else if (menuOpen) openMenu(false); else if (view.place === 'gh') ghLeave(); }   // Esc with nothing open steps back out of the greenhouse
  if (act === 'menu') { if (menuOpen) closeMenu(); else openMenu(true); }
  if (act === 'map' && S.isUnlocked(s, 'build:land')) { if (!LM.on) openMenu(false); LM.toggle(); }
  if (act === 'rotate') { if (ghostKind(tool) && !uiHidden) rotateHeld(); else view.resetAngle(); }
  if (act === 'home') view.home();
  if (act === 'turnl' || act === 'turnr') { const dir = act === 'turnr' ? 1 : -1; if (ghostKind(tool) && !uiHidden) rotateHeld(dir); else view.turn(-45 * dir); }   // a held building turns by a quarter; otherwise the camera swings 45 degrees (E clockwise seen from above)
  if (act === 'zin') view.zoomBy(0.85);
  if (act === 'zout') view.zoomBy(1 / 0.85);
  if (KEY_TOOL.includes(act) && (act === 'hoe' || act === 'look' || act === 'mover' || S.toolUnlocked(s, act))) setTool(tool === act ? null : act);
  // seed slots by physical key, so the number row works on AZERTY (where it prints symbols); e.key is the fallback
  const dg = /^(?:Digit|Numpad)([1-9])$/.exec(e.code), n = dg ? +dg[1] : +e.key; if (n >= 1 && n <= 9) { const ids = [...CROPS.filter(c => s.crops.includes(c.id)).map(c => c.id), ...(S.toolUnlocked(s, 'clear') ? ['clear'] : [])]; if (n - 1 < ids.length) setTool(ids[n - 1]); }
});
// The hide-UI key (for clean shots of the farm): the whole HUD and the readable layer go away until the key or Escape again.
// While hidden (Binaya, 2026-11-30: "make sure the player can't accidentally click on UI"): the CSS hides every overlay (visibility:hidden also stops clicks),
// the land pluses are not drawn or hit, and the pointer and key handlers only move the camera (one guard each: uiHidden).
const hideUI = on => { uiHidden = on; document.body.classList.toggle('noui', on); if (view) { view.showMarks(!on); view.showPlus(!on); if (on) { view.setCursor(null); view.setGhost(null); landClear(); hideTip(); } } };
addEventListener('keyup', e => { heldKeys.delete(keyAct(e)[1]); if (view) for (const d in KEY_DIR) view.keys[KEY_DIR[d]] = moveOn(d); });
addEventListener('blur', () => { heldKeys.clear(); kbStop(); if (view) for (const k in view.keys) view.keys[k] = false; });

// ---------- arcade cabinet (the run engine and games live in arcade*.js and run inside S.step; arcade-ui.js is the overlay) ----------
const arcUI = initArcadeUI({$, S, A, toast, fmt, say, BUILDINGS, get s() { return s; }, readOnly: () => readOnly, save: () => save(),
  onOpen: () => { if (menuOpen) openMenu(false); menuKey = ''; infoKey = ''; }, onClose: () => { menuKey = ''; infoKey = ''; }});
const arcEvent = e => { arcUI.event(e); menuKey = ''; infoKey = ''; };

// ---------- time: progress only while the game runs ----------
// Each tick catches up the real time since the last one. A gap longer than MAX_GAP (computer asleep, tab frozen or
// discarded) doesn't count. While visible the catch-up is spread over frames so the page never stalls; while hidden
// it runs in coarser 0.5 s steps. Loading a save never adds time.
// Even steps (Binaya, 2026-11-28: stutter when idle): Date.now() gaps wander 1-3 ms from frame to frame, and walkers move by the step they
// are given, so a pet's step was 3-5% uneven (stepCV 0.03-0.05; visible judder starts at 0.03). A drawn frame therefore steps the sim by
// frameDt, the frame clock's dt (rAF timestamp snapped to the display refresh), the same dt the view uses. The real time stays in `owed` as the
// budget: it is paid back at once only when it is more than SIM_CATCH ahead (a hitch, or the part of a long frame the clock's 0.1 s cap dropped).
const SIM_SLACK = 0.03, SIM_CATCH = 0.06;
let lastSim = Date.now(), owed = 0, lastFrameAt = 0;
function simTick(maxSteps, frameDt = 0, fromTimer = false) {
  if (!s || !active || titled) { lastSim = Date.now(); owed = 0; return; }   // the title menu shows the farm frozen: no game time passes and none is owed afterwards
  const now = Date.now(); let gap = (now - lastSim) / 1000; lastSim = now;
  if (!(gap >= 0) || gap > MAX_GAP) gap = 0;
  owed = Math.min(MAX_GAP, owed + gap);
  const h = document.hidden || fromTimer ? 0.5 : 0.1;
  if (frameDt > 0 && !document.hidden) {
    const d = Math.min(frameDt, Math.max(0, owed + SIM_SLACK));   // never more than 30 ms ahead of the real time
    if (d > 0) { S.step(s, d); owed -= d; }
    if (owed < SIM_CATCH) return;
  }
  for (let n = 0; owed > 1e-4 && n < maxSteps; n++) { const d = Math.min(h, owed); S.step(s, d); owed -= d; }
  // Drain events when hidden OR when stepped by the fallback timer (e.g. occluded window where rAF paused while document.hidden is false), so s.events never accumulates into tens of thousands of queued events.
  if (document.hidden || fromTimer) { handleEvents(); if (!document.hidden && s.events.length <= 24) A.onEvents(s.events); s.events.length = 0; }
}
// events the UI cares about (the view draws the rest)
function handleEvents() {
  for (const e of s.events) {
    if (e.type === 'built') { const d = BUILDINGS[e.kind]; toast(t('ui.ev.built', {name: d.label}), 3500, 1); menuKey = ''; infoKey = ''; }
    else if (e.type === 'level' && !e.skill) { toast(t('ui.ev.fight', {name: e.name, n: e.level}), 4000, 1); menuKey = ''; infoKey = ''; }   // a pet's level from a Sky Route run
    else if (e.type === 'heat') { toast(t('ui.ev.heat', {name: ROUTES[e.route] ? ROUTES[e.route].name : t('ui.ev.route'), n: e.heat}), 6000, 2); menuKey = ''; infoKey = ''; }
    else if (e.type === 'badge') { toast(t('ui.ev.badge', {name: e.name, text: RUI_BADGE(e.id)}), 7000, 2); menuKey = ''; infoKey = ''; }
    else if (e.type === 'voyage') { menuKey = ''; infoKey = ''; }
    else if (e.type === 'ribbonBuy') { toast(t('ui.ev.bought', {name: RIBBON_STALL[e.id] ? RIBBON_STALL[e.id].name : t('ui.ev.item')})); menuKey = ''; infoKey = ''; }
    else if (e.type === 'level') {
      const news = unlocksOf(e.skill).filter(u => u[0] === e.lv && u[2] !== 'unlock').map(u => u[3]);
      toast(t('ui.ev.level', {name: SKILLS[e.skill].name, n: e.lv}) + (news.length ? ' ' + news.join('. ') + '.' : ''), 6000, 2); menuKey = ''; infoKey = '';
      const fm = e.skill === 'farming' && s.agents.find(a => a.kind === 'farmer');   // each Farming level above 1 gives the farmer one skill tree point: that level-up always gets a card
      if ((e.opens && e.opens.length) || (fm && S.treeEarned(s, fm) >= e.lv - 1 && e.lv >= 2 && S.treePoints(s, fm) > 0)) lvlPush(e.skill, e.lv, e.opens || []);
    } else if (e.type === 'hatch' || e.type === 'release') { menuKey = ''; infoKey = ''; }
    else if (e.type === 'tool') { toast(t('ui.ev.tool', {name: RECIPES[e.tool + e.tier] ? RECIPES[e.tool + e.tier].name : TIERS[e.tier] + ' ' + e.tool, about: TOOLS[e.tool].about}), 6000, 2); menuKey = ''; infoKey = ''; }
    else if (e.type === 'order') { menuKey = ''; infoKey = ''; if (e.done) toast(t('ui.ev.order', {name: ITEMS[e.done] ? ITEMS[e.done].name.toLowerCase() : t('ui.ev.delivered')}), 3000, 1); }
    else if (e.type === 'trip') {
      menuKey = ''; infoKey = '';
      if (e.go) toast(t('ui.ev.tripGo'), 4000, 1);
      else {
        const got = Object.entries(e.loot || {}).map(([id, n]) => id === 'coins' ? t('ui.ev.lootCoins', {n}) : id.startsWith('seed:') ? t('ui.ev.lootSeed', {name: S.cropById[id.slice(5)].name}) : id.startsWith('egg:') ? t('ui.ev.lootEgg', {name: PETS[id.slice(4)].name}) : t('ui.ev.lootItem', {name: ITEMS[id].name.toLowerCase(), n}));
        toast(t('ui.ev.tripBack', {name: EXPEDITIONS[e.to].name.toLowerCase(), list: got.join(', ') || t('ui.ev.nothing')}), 9000, 2);
      }
    }
    else if (e.type === 'star') { toast(t('ui.ev.star', {name: S.cropById[e.id].name, n: e.n}), 3500, 1); menuKey = ''; infoKey = ''; }
    else if (e.type === 'mark') { toast(t('ui.ev.mark', {n: e.n, text: e.text}), 5000, 2); menuKey = ''; infoKey = ''; }
    else if (e.type === 'wagon' || e.type === 'wsup' || e.type === 'contract') { menuKey = ''; infoKey = ''; }
    else if (e.type === 'arcade') arcEvent(e);
    else if (e.type === 'new') { const en = logEntry(e.id); if (en) toast(t('ui.ev.new', {kind: t(en.kind === 'critter' ? 'ui.ev.newCritter' : en.kind === 'pet' ? 'ui.ev.newPet' : 'ui.ev.newFind'), name: en.name}), 3000, 0); }
  }
}
addEventListener('pagehide', () => save());
document.addEventListener('visibilitychange', () => { A.setHidden(document.hidden); if (document.hidden) save(); });
document.addEventListener('freeze', () => save());
document.addEventListener('resume', () => { lastSim = Date.now(); });   // frozen time doesn't count
addEventListener('pageshow', e => { if (e.persisted) lastSim = Date.now(); });

// ---------- tutorial: a yellow arrow points at the next thing to click ----------
// a tutorial step is done when the player has done it, in any order; the tutorial never blocks play
function tutAdvance() {
  const T = S.TUT;
  const wild = t => t.n && FEATURES[t.n.k] && t.n.k !== 'flower';
  for (let guard = 0; guard < 4 && s.tut < T.DONE; guard++) {
    const was = s.tut;
    if (s.tut === T.HOE && S.plots(s).length) s.tut = T.SEED;   // the first plot is made (by the hoe or any other way)
    else if (s.tut === T.SEED && s.stats.planted > 0) s.tut = T.CLEAR;
    else if (s.tut === T.CLEAR) {
      if (s.tiles.some(t => wild(t) && (t.n.clr || t.n.mark))) { s.tut = T.LAND; toast(t('ui.tut.cleared') + landNote(), 7500); }
      else if (!S.toolUnlocked(s, 'clear') || !s.tiles.some(wild)) { s.tut = T.LAND; if (landNote()) toast(landNote().trim(), 7500); }   // nothing to clear: go on
    } else if (s.tut === T.LAND && s.chunks.length > 1) s.tut = T.DONE;
    if (s.tut === was) break;
  }
}
// the LAND step waits for the Farming level that opens land: say which one ("Land opens at FARMING LV 10.")
const landNote = () => S.isUnlocked(s, 'build:land') ? '' : ' ' + t('ui.tut.landAt', {req: reqText('build:land')});
function tutWorld(x, z, text) {
  if (menuOpen) return null;   // never draw a world arrow on top of an open drawer
  const p = view.project(x, 0.1, z);
  return p && p.x > 0 && p.y > 0 && p.x < innerWidth && p.y < innerHeight ? {x: p.x, y: p.y, text} : null;
}
function tutCloseMenu() {
  const el = $('menuX'); if (!el || !el.offsetWidth) return null;
  const r = el.getBoundingClientRect(), k = (window.rectZ || 1) / uiZ();
  return {el, x: (r.left + r.width / 2) / k, y: (r.top + 2) / k, text: t('ui.tut.closeMenu')};
}
// The arrow on a card (Binaya, 2026-12-02: "The tutorial arrow should be pointing from the top of the card"): it stands above the card,
// centred on it, and points down at its top edge, like the arrow on a hotbar tab. A card scrolled out of the drawer's grid is scrolled
// into view once per card, so the arrow never points at a hidden card (the player can scroll away again).
const TUT_W = 24, TUT_H = 28, TUT_BOB = 10;
let tutSeen = null;
function cardPoint(el, k, text) {
  let r = el.getBoundingClientRect();
  const g = el.closest('#grid'), gr = g && g.getBoundingClientRect();
  if (gr && (r.top < gr.top || r.bottom > gr.bottom)) {
    if (tutSeen !== el.dataset.slot) { tutSeen = el.dataset.slot; el.scrollIntoView({block: 'nearest'}); r = el.getBoundingClientRect(); }
    if (r.top < gr.top || r.bottom > gr.bottom) return null;   // the player scrolled it away: no arrow on a hidden card
  }
  return {el, x: (r.left + r.width / 2) / k, y: (r.top + 2) / k, text};
}
// A hotbar tab with another drawer open above it (Settings, Storage...): the arrow and its label would stand on the drawer's edge
// (Binaya, 2026-12-02: "Tutorial arrow can get in a weird state"), so the arrow waits until the drawer closes.
function tabUnderMenu(r) {
  if (!menuOpen) return false;
  const m = $('menu').getBoundingClientRect(), rz = window.rectZ || 1;
  return m.width > 0 && m.bottom > r.top - (TUT_H + TUT_BOB + 8) * rz && m.top < r.bottom && m.left < r.right && m.right > r.left;
}
function tutTarget() {
  if (!s || s.tut >= S.TUT.DONE || titled || shownUI($('help'))) return null;   // wait until the welcome card is closed
  const T = S.TUT, step = s.tut;
  if (step === T.LAND) {   // the nearest buy plus on screen, followed as the camera moves
    if (!S.isUnlocked(s, 'build:land') || view.place === 'gh') return null;
    const pl = view.plusAt(innerWidth / 2, innerHeight / 2, 1e4);
    if (!pl) return null;
    if (menuOpen) {
      const mr = $('menu').getBoundingClientRect();
      if (pl.x >= mr.left && pl.x <= mr.right && pl.y >= mr.top && pl.y <= mr.bottom) return tutCloseMenu();
    }
    return {x: pl.x, y: pl.y - pl.half - 4, text: t('ui.tut.land')};
  }
  if (step === T.HOE || step === T.CLEAR) {
    if (!tabOpen('farm')) return null;   // the hoe and Clear cards live in the Farm tab (TOOLS tab)
    const hoe = step === T.HOE;
    if (tool === (hoe ? 'hoe' : 'clear')) {
      if (menuOpen) return tutCloseMenu();   // on touch, picking a tool leaves the drawer open to read its details: point at X to close it before pointing at the world
      if (hoe) {   // the free 2x2 of grass nearest to the old starting field in front of the house (clear of wild things and buildings)
        const c = s.tiles.filter(t => S.canTill(s, t.x, t.z)).sort((a, b) => (a.x - 5) ** 2 + (a.z - 5) ** 2 - (b.x - 5) ** 2 - (b.z - 5) ** 2)[0];
        return c ? tutWorld(c.x + 1, c.z + 1, t('ui.tut.till')) : null;
      }
      const ps = S.plots(s), cx = ps.length ? ps.reduce((a, p) => a + p.x, 0) / ps.length : 5, cz = ps.length ? ps.reduce((a, p) => a + p.z, 0) / ps.length : 5;
      const w = s.tiles.filter(t => t.n && !t.nc && FEATURES[t.n.k] && t.n.k !== 'flower' && !t.n.clr && !t.n.mark).sort((a, b) => (a.x - cx) ** 2 + (a.z - cz) ** 2 - (b.x - cx) ** 2 - (b.z - cz) ** 2);
      for (const n of w.slice(0, 12)) { const m = n.n.k === 'tree' ? 1 : 0.5, r = tutWorld(n.x + m, n.z + m, t('ui.tut.mark')); if (r) return r; }
      return null;
    }
    if (menuOpen && tab === 'farm' && (dtabSel.farm || '') !== 'tools') { dtabSet('farm', 'tools'); renderMenu(); }   // the tool cards live in the TOOLS tab
    const el = !menuOpen || tab !== 'farm' ? document.querySelector('.tab[data-tab="farm"]') : document.querySelector(`[data-slot="tool:${hoe ? 'hoe' : 'clear'}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect(), k = (window.rectZ || 1) / uiZ();
    const tc = $('toolchip'), tr = tc.classList.contains('on') && !tc.classList.contains('a-out') && tc.getBoundingClientRect();
    if (tr && !menuOpen && r.left < tr.right + 4 && r.right > tr.left - 4) return null;   // a tool pill sits right over this tab: the arrow would land on it
    const card = menuOpen && tab === 'farm', cx = r.left + r.width / 2;   // a card: the arrow stands above it, pointing down at its top edge
    if (card) return cardPoint(el, k, t(hoe ? 'ui.tut.hoePick' : 'ui.tut.clearPick'));
    if (tabUnderMenu(r)) return null;
    return {el, x: cx / k, y: (r.top + 2) / k, text: !menuOpen || tab !== 'farm' ? t(hoe ? 'ui.tut.hoe' : 'ui.tut.clear') : t(hoe ? 'ui.tut.hoePick' : 'ui.tut.clearPick')};
  }
  if (S.cropById[tool]) {
    if (menuOpen) return tutCloseMenu();   // on touch, picking a seed leaves the Plant drawer open: point at X to close it before pointing at the plot
    const tl = S.plots(s).find(tl => !tl.crop); if (!tl) return null;
    return tutWorld(tl.x + 1, tl.z + 1, t('ui.tut.plot'));
  }
  if (menuOpen && tab === 'crops' && (dtabSel.crops || 'seeds') !== 'seeds' && !document.querySelector('[data-slot="crop:turnip"]')) { dtabSet('crops', 'seeds'); renderMenu(); }   // the first seed card lives in the SEEDS tab: switch to it
  const [el, text] = !menuOpen ? [document.querySelector('.tab[data-tab="crops"]'), t('ui.tut.plant')] : tab !== 'crops' ? [document.querySelector('.tab[data-tab="crops"]'), t('ui.tut.plant')]
    : [document.querySelector('[data-slot="crop:turnip"]'), t('ui.tut.redcap')];
  if (!el) return null;
  const r = el.getBoundingClientRect(), k = (window.rectZ || 1) / uiZ();   // updateTutorial divides by uiZ
  if (el.dataset.slot) return cardPoint(el, k, text);
  if (tabUnderMenu(r)) return null;   // the seed card: the arrow stands above it (cardPoint); the label goes wherever updateTutorial finds it free, or is left out (the card says REDCAP, FREE itself)
  return {el, x: (r.left + r.width / 2) / k, y: (r.top + 2) / k, text};
}
function updateTutorial() {
  if (s && s.tut < S.TUT.DONE) tutAdvance();
  // the next step opens the drawer: put the seed from the first planting away once, so its pill is not in the arrow's way
  if (s && s.tut === S.TUT.CLEAR && !s._tutPut && S.cropById[tool] && !pts.size && !menuOpen && tabOpen('farm')) { s._tutPut = 1; stow = null; setTool(null); }
  const el = $('tut'), t = tutTarget();
  if (!t) { showUI(el, false); return; }
  t.x /= uiZ(); t.y /= uiZ();   // real screen px -> CSS px of the zoomed page
  showUI(el, true); el.style.left = g2(t.x) + 'px'; el.style.top = g2(t.y) + 'px';   // whole UI pixels
  const lab = $('tutText'), text = say(t.text); if (lab.textContent !== text) lab.textContent = text;
  lab.style.display = text ? '' : 'none';
  const inn = el.firstElementChild, rz = window.rectZ || 1, gap = 4 * rz, wob = 8 * rz, tel = t.el, sw = scrW() * rz;
  const els = [...document.querySelectorAll('#menu, #mhead, #menu button, #menu .card, #menu .dtabs, #detail, #bottom button, #wallet, #goal, #toolchip, #clock, #ver, #info, #toast, #lvl, #help, #banner')]
    .filter(e => e.offsetWidth && !e.classList.contains('a-out') && getComputedStyle(e).visibility !== 'hidden' && !(tel && (e === tel || e.contains(tel) || tel.contains(e))));
  const hit = els.map(e => e.getBoundingClientRect());
  // the arrow + label column is centred on the point by a measured, snapped left (no translateX(-50%))
  inn.style.left = -g2(inn.offsetWidth / 2) + 'px';
  // The label never lands on any UI (drawer header, X, chips, cards, HUD, tool pill, bar buttons; the target itself is allowed): try above the arrow, then right, left and below it, each
  // keeping 4 css px clear of every element; when no place is free the arrow shows without its label.
  if (!text) { lab.style.transform = ''; return; }
  lab.style.transform = '';
  if (tel && tel.dataset.slot) hit.push(tel.getBoundingClientRect());   // the label never covers the target card's own name or price
  const lr = lab.getBoundingClientRect(), ar = inn.querySelector('svg').getBoundingClientRect();
  const lcx = (lr.left + lr.right) / 2, lcy = (lr.top + lr.bottom) / 2, acx = (ar.left + ar.right) / 2, acy = (ar.top + ar.bottom) / 2;
  const above = Math.max(8 * rz + (lr.right - lr.left) / 2, Math.min(sw - 8 * rz - (lr.right - lr.left) / 2, acx)) - lcx;   // centred over the arrow, kept on screen
  const tries = [[above, 0], [ar.right + gap - lr.left, acy - lcy], [ar.left - gap - lr.right, acy - lcy], [acx - lcx, ar.bottom + gap - lr.top]];
  const free = ([dx, dy]) => { const l = lr.left + dx, r = lr.right + dx, tp = lr.top + dy - wob, b = lr.bottom + dy + wob; return l >= 8 * rz && r <= sw - 8 * rz && !hit.some(h => r + gap > h.left && l - gap < h.right && b + gap > h.top && tp - gap < h.bottom); };
  const pick = tries.find(free);
  if (!pick) { lab.style.display = 'none'; inn.style.left = -g2(inn.offsetWidth / 2) + 'px'; return; }   // no free place: the arrow alone, centred on its own width
  lab.style.transform = `translate(${g2(pick[0] / rz)}px, ${g2(pick[1] / rz)}px)`;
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
  if (dt === undefined) { lastFrameAt = performance.now(); simTick(40, frameDt); }   // frame-pacing-ok: only says when the last frame ran. Up to 4 s of game per frame, so a catch-up never freezes the page
  else { vclock += dt; if (s && active && !titled) S.step(s, dt); testTimers(dt, draw); }
  updateTutorial(); updateWallet(); updateQuests(); updateClock(); updateLevelUp(); updateTabs();
  handleEvents(); A.onEvents(s.events);
  if (arcUI.on && draw) arcUI.frame(dt === undefined ? frameDt : dt);   // the cabinet runs on the game loop's snapped frame dt (one clock)
  const vdt = dt === undefined ? frameDt : Math.min(0.1, dt), bt = window.__pp && window.__pp.bt;
  if (bt && bt.on) bt.frame(vdt, draw);   // a battle (js/battle-ui.js, dev-only for now) is drawn INSTEAD of the farm: the farm draws nothing extra
  else { syncAreas(); view.setCine(TEST && !cineForce ? null : titled ? 'title' : cinePref ? 'play' : null); const wd = draw && !(RUI && RUI.on) && !(GUI && GUI.on) && (dt !== undefined || arcUI.worldFrame()); view.showPlus(!titled); view.render(s, selected, wd, vdt); landTick(); if (wd && dt === undefined) arcUI.snapWorld(); }   // the Sky Route map covers the farm: nothing is drawn under it; the cabinet takes one picture of the farm and then the farm is not drawn while it is open (js/arcade-ui.js, arcFx)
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
let bootShown = false;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = frameClock.tick(t), cap = view.gfxCap, rf = frameClock.refresh, n = cap ? Math.max(1, Math.round(1 / (rf * cap))) : 1;
  capAcc += dt;
  if (capAcc >= (n - 0.5) * rf && !document.hidden) {
    const d = capAcc; capAcc = 0;
    const live = active || t - pausedDrawT >= 1000; if (!active && live) pausedDrawT = t;
    try {
      tick(undefined, live, d); gfxMon.drew(t, n, rf);
    } catch (err) {
      console.error('frame error:', err);
      if (s && s.events) s.events.length = 0;
    }
    if (!bootShown) { bootShown = true; if (window.bootDone) bootDone(); }   // the first frame is drawn: the loading screen goes
  }
}
// test mode: the timers the real game runs with setInterval, on the virtual clock
let goalT = 0, uiT = 0;
function refreshUI() {
  if (document.hidden) return;
  if (RUI) RUI.chip();
  renderInfo(); updateChip(); syncPetStats();
  if (menuOpen) { renderMenu(); syncSell(); syncPetTable(); syncSkills(); gridMore(); }
  if (menuOpen || tasksPop) syncPetTasks();
}
function testTimers(dt, last) {
  if ((goalT += dt) >= 1) { goalT = 0; payGoals(); }
  if ((uiT += dt) >= 0.2 || last) { uiT = 0; refreshUI(); }
}

// static text of index.html: data-t fills the text, data-t-title the tooltip, data-t-aria the aria-label (every key is in lang/<lang>/ui.json)
for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
for (const el of document.querySelectorAll('[data-t-title]')) el.title = t(el.dataset.tTitle);
for (const el of document.querySelectorAll('[data-t-aria]')) el.setAttribute('aria-label', t(el.dataset.tAria));
$('ver').textContent = VER_LABEL;
const BOOT_SHEETS = [...SHEETS, 'battleui8', 'battle16', 'battle32']; let bootSh = 0;
Promise.all([loadSheets(BOOT_SHEETS, () => { if (window.bootP) bootP(0.5 + 0.4 * ++bootSh / BOOT_SHEETS.length); }), document.fonts.load('16px Bramble').catch(() => {}), document.fonts.load('16px "Bramble Small"').catch(() => {}), curId != null ? probe(curId) : new Set(), prepareSlot()]).then(([, , , open]) => {
  addSheet('ui8', uiSheet());
  if (curId != null && open.has(curId)) pause();
  s = load(); lastSim = Date.now(); owed = 0;
  RUI = initRouteUI({S, A, toast, secs, itemIco, itemName: id => ITEMS[id] ? ITEMS[id].name : id, save: () => save(), refresh() { menuKey = ''; infoKey = ''; },
    get s() { return s; }, get view() { return view; }});
  if (lostSlot) { saveBlocked = true; banner(t('ui.banner.lost')); }
  if (!agentPage && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // ask the browser not to clear the saved farms
  if (s.notice && s.notice.ring) { const r = s.notice.ring; delete s.notice.ring; toast(r === 'built' ? t('ui.notice.ringBuilt') : t('ui.notice.ringCoins', {n: fmt(r)}), 9000, 3); save(true); }
  if (s.notice && s.notice.greenhouse) { const g = s.notice.greenhouse; delete s.notice.greenhouse; toast(t('ui.notice.greenhouse', {n: g.n, coins: fmt(g.coins)}), 9000, 3); save(true); }
  if (s.notice && s.notice.dockRefund) { const n = s.notice.dockRefund; delete s.notice.dockRefund; toast(t('ui.notice.dock', {n}), 7000, 3); save(true); }   // pri 3: shown first, milestones wait their turn
  view = createView(cv);
  view.itemSound = A.item;
  { const q = GFX_PICKS.includes(gfxQuery) && gfxQuery !== 'auto' ? gfxQuery : null, c = ls.get('bramble.gfx.auto'); view.setGfx(q || (TEST && gfxPref() === 'auto' ? 'high' : gfxPref()), q || TEST ? 'high' : c || 'high'); }   // tests draw the same on every machine: High unless ?gfx= says otherwise
  for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, () => view.cineTouch(), {capture: true, passive: true});   // any input (the farm, a panel, a key, the wheel) pauses the cinematic orbit and restarts its wait
  addEventListener('resize', onResize); new ResizeObserver(onResize).observe(cv);
  onResize(); view.redrawGround(s, true);
  buildTabs(); setTool(null); openMenu(false);
  // sound starts on the first click, tap or key (browsers block it before); ?mute never starts it, so tests stay silent
  if (!new URLSearchParams(location.search).has('mute')) { const go = () => { removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); A.init(); }; addEventListener('pointerdown', go, true); addEventListener('keydown', go, true); }
  window.__pp = {get s() { return s; }, view, questTab, ghEnter, ghLeave, rt: RUI, lm: () => LM, tree: () => TUI, guideOpen, get guide() { return GUI; }, guideFor, V, openMenu, dtab(d, v) { dtabSet(d, v); renderMenu(); }, setTool, get tool() { return tool; }, save, autosave, S, selB(id) { selB = id; infoKey = ''; renderInfo(); }, selA(id) { selected = id; selB = null; selP = null; infoKey = ''; renderInfo(); },
    cine(on) { cineForce = !!on; cinePref = !!on; return {title: titled, pref: cinePref}; },   // dev: switch the cinematic orbit on (also lets it run in a ?test page)
    get titled() { return titled; }, beginPlay,
    get devUi() { return {titled, uiHidden, menuOpen, tab, dtab: {...dtabSel}, gridScroll: $('grid').scrollTop, tool, selected, selB, selP, selCard, hover}; },   // dev: read-only UI state for js/devreport.js
    replace(txt) { saveBlocked = true; ls.set(KEY, txt); location.reload(); }};   // dev: load another save
  // agent dev API (js/dev.js, no UI): only with ?dev in the address, never for players
  if (new URLSearchParams(location.search).has('dev')) import('./dev.js').then(m => m.startDev(window.__pp)).catch(e => console.warn('dev tools:', e));
  view.setNight(nightLook);
  if (TEST) {   // no timers, no frame loop: tests call __pp.step()
    window.__pp.step = (frames = 1, dt = 1 / 60) => { for (let i = 1; i <= frames; i++) tick(dt, i === frames); };   // only the last frame is drawn
    window.__pp.test = true; tick(0); if (window.bootDone) bootDone(true);
    return;
  }
  setInterval(() => { if (document.hidden || performance.now() - lastFrameAt > 300) simTick(document.hidden ? 80 : 40, 0, true); }, 100);   // frame-pacing-ok: a visible page steps the sim in its frames (even steps); this only covers a hidden page or stalled frames (capped at 80 steps so a single wake-up tick never freezes the tab)
  setInterval(payGoals, 1000);
  setInterval(autosave, 60000); setInterval(backup, 5 * 60000); setInterval(refreshUI, 200);
  requestAnimationFrame(frame);
}).catch(err => { $('err').textContent = t('ui.err.load', {err}); $('err').style.display = 'block'; if (window.bootDone) bootDone(true); console.error(err); });
