import {t} from './text.js';
// Sky Routes: the data of a run (design: claude_BATTLE_DESIGN.md sections 6.10, 7, 8, 10). Plain data only; route.js reads it.
// Player text is not in this file: it is filled at the end from public/lang/<lang>/route.json.
// Creature ids ("kind") are defined by battle-data.js. Levels are fixed per route (no scaling with the player).

// PHASE4 (release flag): routes 2-3 (Tidepool Rise, Ember Ridge), the Sky and Fire eggs and Heat. Off = players reach none of it.
// Tests and tools switch it with setPhase4(true); modules that must add or drop content register with onPhase4(fn).
export let PHASE4 = true;
const phase4Hooks = [];
export const onPhase4 = fn => { phase4Hooks.push(fn); fn(PHASE4); };
export function setPhase4(on) { PHASE4 = !!on; for (const fn of phase4Hooks) fn(PHASE4); }

// ---------- routes ----------
// pool: [{kind, w: [early, mid, late]}]  (weights for rows 1-3, 4-6, 7-9 of the map)
// sizes: group size weights [early, mid, late], each {n: weight}
// rivals: [{id, name, line, team: [creature ids]}]  (an elite = one rival at the elite level)
export const ROUTES = {
  hollow: {
    n: 1, types: ['leaf', 'bug'], badge: 'sprout',
    wild: [4, 8], elite: [8, 9], keeper: {kind: 'mossback', level: 11},
    pool: [
      {kind: 'puffcap', w: [5, 3, 2]}, {kind: 'dustmouse', w: [5, 3, 2]}, {kind: 'acornut', w: [4, 3, 2]},
      {kind: 'dewdrop', w: [3, 3, 2]}, {kind: 'sprigling', w: [2, 3, 3]}, {kind: 'glimmoth', w: [2, 3, 3]},
      {kind: 'thornet', w: [1, 3, 4]}, {kind: 'crowlet', w: [1, 2, 4]}, {kind: 'pebblit', w: [1, 2, 3]}, {kind: 'snapvine', w: [0, 2, 4]},
    ],
    sizes: [{1: 70, 2: 30}, {1: 30, 2: 50, 3: 20}, {1: 15, 2: 45, 3: 40}],
    rivals: [
      {id: 'moss', team: ['sprigling', 'snapvine']},
      {id: 'bram', team: ['thornet', 'glimmoth', 'pebblit']},
    ],
  },
  tidepool: {
    n: 2, types: ['water', 'stone'], badge: 'ripple', wild: [10, 15], elite: [16, 17], keeper: {kind: 'tideclam', level: 20},
    pool: [
      {kind: 'shellbit', w: [5, 3, 2]}, {kind: 'puddlefin', w: [5, 3, 2]}, {kind: 'kelpkin', w: [3, 3, 2]}, {kind: 'pufferpod', w: [3, 3, 2]},
      {kind: 'barnaclump', w: [2, 3, 3]}, {kind: 'coralcap', w: [2, 3, 3]}, {kind: 'skipstone', w: [1, 3, 4]}, {kind: 'geodette', w: [1, 2, 4]},
    ],
    sizes: [{1: 60, 2: 40}, {1: 25, 2: 50, 3: 25}, {1: 10, 2: 45, 3: 45}],
    rivals: [
      {id: 'coral', team: ['coralcap', 'kelpkin']},
      {id: 'pearl', team: ['skipstone', 'barnaclump', 'pufferpod']},
    ],
  },
  ember: {
    n: 3, types: ['fire', 'ground'], badge: 'kiln', wild: [16, 21], elite: [22, 23], keeper: {kind: 'kilngolem', level: 26},
    pool: [
      {kind: 'emberling', w: [5, 3, 2]}, {kind: 'ashworm', w: [5, 3, 2]}, {kind: 'dunebug', w: [3, 3, 2]}, {kind: 'scorchroot', w: [3, 3, 2]},
      {kind: 'cinderhog', w: [2, 3, 3]}, {kind: 'flintkit', w: [2, 3, 3]}, {kind: 'kilnbat', w: [1, 3, 4]}, {kind: 'magmite', w: [1, 2, 4]},
    ],
    sizes: [{1: 60, 2: 40}, {1: 25, 2: 50, 3: 25}, {1: 10, 2: 45, 3: 45}],
    rivals: [
      {id: 'cinder', team: ['cinderhog', 'emberling']},
      {id: 'flint', team: ['magmite', 'kilnbat', 'dunebug']},
    ],
  },
  cloudtop: {n: 4, types: ['sky', 'fairy'], badge: 'gust', wild: [22, 27], elite: [28, 29], keeper: {kind: 'cloudwhale', level: 32},
    pool: [
      {kind: 'cumulet', w: [5, 3, 2]}, {kind: 'windwisp', w: [5, 3, 2]}, {kind: 'pixling', w: [3, 3, 2]}, {kind: 'glintfox', w: [3, 3, 2]},
      {kind: 'swanlet', w: [2, 3, 3]}, {kind: 'kiteray', w: [2, 3, 3]}, {kind: 'crowlet', w: [1, 3, 4]}, {kind: 'glimmoth', w: [1, 2, 4]},
    ],
    sizes: [{1: 60, 2: 40}, {1: 25, 2: 50, 3: 25}, {1: 10, 2: 45, 3: 45}],
    rivals: [
      {id: 'nell', team: ['pixling', 'windwisp']},
      {id: 'gus', team: ['kiteray', 'swanlet', 'glintfox']},
    ],
  },
  foundry: {n: 5, types: ['steel', 'stone'], badge: 'anvil', wild: [28, 33], elite: [34, 35], keeper: {kind: 'ironclad', level: 38},
    pool: [
      {kind: 'gearling', w: [5, 3, 2]}, {kind: 'boltmite', w: [5, 3, 2]}, {kind: 'rivetcrab', w: [3, 3, 2]}, {kind: 'pebblit', w: [3, 3, 2]},
      {kind: 'chiselark', w: [2, 3, 3]}, {kind: 'anvilump', w: [2, 3, 3]}, {kind: 'geodette', w: [1, 3, 4]}, {kind: 'magmite', w: [1, 2, 4]},
    ],
    sizes: [{1: 60, 2: 40}, {1: 25, 2: 50, 3: 25}, {1: 10, 2: 45, 3: 45}],
    rivals: [
      {id: 'rhea', team: ['gearling', 'boltmite']},
      {id: 'sven', team: ['anvilump', 'chiselark', 'rivetcrab']},
    ],
  },
  fairyring: {n: 6, types: ['fairy', 'leaf'], badge: 'charm', wild: [34, 39], elite: [40, 41], keeper: {kind: 'ringqueen', level: 44},
    pool: [
      {kind: 'dandelo', w: [5, 3, 2]}, {kind: 'thistlet', w: [5, 3, 2]}, {kind: 'sprigling', w: [3, 3, 2]}, {kind: 'dewfawn', w: [3, 3, 2]},
      {kind: 'clovert', w: [2, 3, 3]}, {kind: 'gladewing', w: [2, 3, 3]}, {kind: 'puffcap', w: [1, 3, 4]}, {kind: 'glimmoth', w: [1, 2, 4]},
    ],
    sizes: [{1: 60, 2: 40}, {1: 25, 2: 50, 3: 25}, {1: 10, 2: 45, 3: 45}],
    rivals: [
      {id: 'posy', team: ['dewfawn', 'dandelo']},
      {id: 'thorn', team: ['thistlet', 'clovert', 'gladewing']},
    ],
  },
  nightwood: {n: 7, night: true, types: ['night', 'bug'], badge: 'moon', wild: [40, 45], elite: [46, 47], keeper: {kind: 'moonweaver', level: 50},
    pool: [
      {kind: 'glowgrub', w: [5, 3, 2]}, {kind: 'gloomoth', w: [5, 3, 2]}, {kind: 'silkspinner', w: [3, 3, 2]}, {kind: 'thornet', w: [3, 3, 2]},
      {kind: 'gloamhound', w: [2, 3, 3]}, {kind: 'hollowl', w: [2, 3, 3]}, {kind: 'crowlet', w: [1, 3, 4]}, {kind: 'glimmoth', w: [1, 2, 4]},
    ],
    sizes: [{1: 60, 2: 40}, {1: 25, 2: 50, 3: 25}, {1: 10, 2: 45, 3: 45}],
    rivals: [
      {id: 'lou', team: ['glowgrub', 'gloomoth']},
      {id: 'mags', team: ['hollowl', 'silkspinner', 'gloamhound']},
    ],
  },
  burrow: {n: 8, night: true, types: ['ground', 'night'], badge: 'root', wild: [46, 52], elite: [53, 54], keeper: {kind: 'rootmaw', level: 58},
    pool: [
      {kind: 'grubmaw', w: [5, 3, 2]}, {kind: 'dustmouse', w: [5, 3, 2]}, {kind: 'tunnelpede', w: [3, 3, 2]}, {kind: 'rootwraith', w: [3, 3, 2]},
      {kind: 'umbermole', w: [2, 3, 3]}, {kind: 'echobat', w: [2, 3, 3]}, {kind: 'ashworm', w: [1, 3, 4]}, {kind: 'dunebug', w: [1, 2, 4]},
    ],
    sizes: [{1: 60, 2: 40}, {1: 25, 2: 50, 3: 25}, {1: 10, 2: 45, 3: 45}],
    rivals: [
      {id: 'dot', team: ['grubmaw', 'tunnelpede']},
      {id: 'moss2', team: ['umbermole', 'rootwraith', 'echobat']},
    ],
  },
};
export const ROUTE_ORDER = Object.keys(ROUTES);

// ---------- the run ----------
export const RUN = {
  rows: 9, width: [2, 4], bag: 6, heatMax: 5, heatEndless: 40,   // heatEndless: the top Heat level a route with an endlessHeat Badge can reach (in practice it never ends)
  // node shares (section 7.3); elites only from row index 3 (row 4); row 1 is always a wild battle; the last row is a camp
  share: {wild: 40, elite: 10, camp: 15, shop: 10, event: 15, forage: 10},
  eliteFromRow: 3, maxBattleRun: 3,
  heat: {levels: 2, acorns: 0.2, elites: 1},   // per Heat level
  acorns: {wild: [5, 9], elite: [18, 26], keeper: [30, 40]},
  ribbons: {elite: 1, keeper: 3, keeperHeat: 1},   // keeper: 3 + 1 per Heat level
  scrollChance: 0.4, boonOffers: 3,
  camp: {heal: 0.5, train: 25}, shopSize: 4, scrollPrice: 14, scrollChanceShop: 0.5,
  wipeKeep: 0.5,   // a wipe keeps half the loot and the Ribbons
  foragePicks: [2, 3],
};

// ---------- badges (section 8): farm buffs are data, the sim reads them through mods(s) ----------
// buff: {mod, value}  mod names: growMul (crop grow speed x), wetMul (watered time x), cookMul (cook/brew speed x),
// walkMul (pet walk speed x), mineBonus (chance of +1 item mining), moodFloor (min pet mood tier), nightLuck, soilMul (soil level speed x)
export const BADGES = {
  sprout: {route: 'hollow', buff: {mod: 'growMul', value: 1.1}, cap: 25, egg: 'sparrow'},
  ripple: {route: 'tidepool', buff: {mod: 'wetMul', value: 1.5}, cap: 30, brews: true},
  kiln: {route: 'ember', buff: {mod: 'cookMul', value: 1.25}, cap: 35, egg: 'salamander'},
  gust: {route: 'cloudtop', buff: {mod: 'walkMul', value: 1.1}, cap: 40},
  anvil: {route: 'foundry', buff: {mod: 'mineBonus', value: 0.2}, cap: 45},
  charm: {route: 'fairyring', buff: {mod: 'moodFloor', value: 'okay'}, cap: 50},
  moon: {route: 'nightwood', buff: {mod: 'nightLuck', value: 0.1}, cap: 55},
  root: {route: 'burrow', buff: {mod: 'soilMul', value: 2}, cap: 60, endlessHeat: true},
};
export const BADGE_ORDER = Object.keys(BADGES);
// the top Heat level of a route: 5 for most, endless (RUN.heatEndless) for a route whose Badge says endlessHeat (Deep Burrow)
export const heatCap = route => { const r = ROUTES[route], b = r && BADGES[r.badge]; return b && b.endlessHeat ? RUN.heatEndless : RUN.heatMax; };

// ---------- run boons (about 20; lost at the end of the run) ----------
// mod keys the battle layer reads (see mods(R) in route.js): typeMul {type: x}, dmgMul, defMul, hpMul, spdMul, critAdd, shieldAdd,
// healAfter (fraction of max HP after each battle; applied by route.js), pepStart, pepGain, itemMul (items work x), acornMul (added share),
// statusResist (chance to dodge a status), reviveOnce (a KO pet gets up once per run at that HP fraction), breakMul
export const BOONS = {
  leafy: {mod: {typeMul: {leaf: 1.1}}},
  bugle: {mod: {typeMul: {bug: 1.1}}},
  wavy: {mod: {typeMul: {water: 1.1}}},
  ember: {mod: {typeMul: {fire: 1.1}}},
  pebble: {mod: {typeMul: {stone: 1.1, ground: 1.1}}},
  feather: {mod: {typeMul: {sky: 1.1}}},
  dusk: {mod: {typeMul: {night: 1.1}}},
  sparkle: {mod: {typeMul: {fairy: 1.1}}},
  sip: {mod: {healAfter: 0.05}},
  tea: {mod: {healAfter: 0.08}},
  pep: {mod: {pepStart: 2}},
  spring: {mod: {pepGain: 1}},
  claw: {mod: {dmgMul: 1.05}},
  shell: {mod: {defMul: 1.05}},
  plush: {mod: {hpMul: 1.08}},
  boots: {mod: {spdMul: 1.08}},
  clover: {mod: {critAdd: 0.05}},
  buckler: {mod: {shieldAdd: -1}},
  purse: {mod: {acornMul: 0.25}},
  gloves: {mod: {itemMul: 1.3}},
  knot: {mod: {statusResist: 0.25}},
  hammer: {mod: {breakMul: 1.1}},
  nap: {mod: {reviveOnce: 0.3}},
};
export const BOON_IDS = Object.keys(BOONS);

// ---------- run-only bag items (the Pedlar sells them) ----------
// heal = fraction of max HP, pep = Pep given, revive = HP fraction a KO pet gets up with, cure = clears a status,
// dmg + type + status = a thrown item (damage to all foes). price in Acorns. Phase 3 adds farm brews in this same shape.
export const RUN_ITEMS = {
  dew: {id: 'dew', heal: 0.25, pep: 0, revive: 0, cure: false, dmg: 0, type: null, status: null, price: 6},
  draught: {id: 'draught', heal: 0.4, pep: 0, revive: 0, cure: false, dmg: 0, type: null, status: null, price: 10},
  tonic: {id: 'tonic', heal: 0.7, pep: 0, revive: 0, cure: false, dmg: 0, type: null, status: null, price: 18},
  revive: {id: 'revive', heal: 0, pep: 0, revive: 0.5, cure: false, dmg: 0, type: null, status: null, price: 20},
  salve: {id: 'salve', heal: 0, pep: 0, revive: 0, cure: true, dmg: 0, type: null, status: null, price: 7},
  snack: {id: 'snack', heal: 0, pep: 5, revive: 0, cure: false, dmg: 0, type: null, status: null, price: 8},
  flask: {id: 'flask', heal: 0, pep: 0, revive: 0, cure: false, dmg: 12, type: 'fire', status: 'burn', price: 12},
  buzz: {id: 'buzz', heal: 0, pep: 0, revive: 0, cure: false, dmg: 10, type: 'bug', status: 'sting', price: 11},
};

// ---------- farm brews (design 9.2): made at the Cauldron, packed into the bag when a run starts ----------
// Same shape as RUN_ITEMS. The bag id is the farm item id (data.js ITEMS). Brewing skill level L makes heal, Pep, damage and revive
// strength x (1 + BREW_SKILL * L) when the run starts. A bag item that is not used goes back to storage when the run ends.
export const BREW_SKILL = 0.02;
export const BREW_ITEMS = {
  brew_heal: {id: 'brew_heal', heal: 0.4, pep: 0, revive: 0, cure: false, dmg: 0, type: null, status: null},
  brew_pep: {id: 'brew_pep', heal: 0, pep: 5, revive: 0, cure: false, dmg: 0, type: null, status: null},
  brew_revive: {id: 'brew_revive', heal: 0, pep: 0, revive: 0.5, cure: false, dmg: 0, type: null, status: null},
  brew_cure: {id: 'brew_cure', heal: 0, pep: 0, revive: 0, cure: true, dmg: 0, type: null, status: null},
  brew_flask: {id: 'brew_flask', heal: 0, pep: 0, revive: 0, cure: false, dmg: 12, type: 'fire', status: 'burn', chance: 30},
  embertonic: {id: 'embertonic', heal: 0, pep: 0, revive: 0, cure: false, dmg: 18, type: 'fire', status: 'burn', chance: 45},
};
// ---------- trail meals (design 9.3): one meal item is eaten when the run starts and works for the whole run ----------
// mod keys: hpMul (max HP x), pepGain (extra Pep at the start of every ally turn), statusLess (a status on an ally lasts this many turns less)
export const MEALS = {
  fish_pie: {mod: {hpMul: 1.1}},
  plum_tart: {mod: {pepGain: 1}},
  mushroom_soup: {mod: {statusLess: 1}},
};

// ---------- Ribbon Stall (design section 10): Ribbons buy these. Open from the first Badge. ----------
// kind 'seed' unlocks a rare crop for good, 'recipe' opens a Workbench recipe for good (s.battle.recipes), 'item' gives items to storage (repeatable).
export const RIBBON_STALL = {
  seed_moonmelon: {cost: 4, kind: 'seed', crop: 'moonmelon'},
  seed_skyplum: {cost: 5, kind: 'seed', crop: 'skyplum'},
  recipe_clover_pin: {cost: 2, kind: 'recipe', recipe: 'clover_pin'},
  recipe_fossil_charm: {cost: 3, kind: 'recipe', recipe: 'fossil_charm'},
  gem: {cost: 2, kind: 'item', item: 'gem', n: 1},
  fossil: {cost: 2, kind: 'item', item: 'fossil', n: 1},
  honey: {cost: 1, kind: 'item', item: 'honey', n: 3},
  wax: {cost: 1, kind: 'item', item: 'wax', n: 3},
};
export const RIBBON_STALL_ORDER = Object.keys(RIBBON_STALL);

export const SHOP_POOL =[['dew', 5], ['draught', 5], ['tonic', 2], ['revive', 3], ['salve', 4], ['snack', 4], ['flask', 2], ['buzz', 2]];
// the Pedlar of a route sells what the route asks for: salves against the Tidepool Soak, draughts and tonics against the Ridge's big hits
export const SHOP_POOLS = {
  tidepool: [['dew', 4], ['draught', 5], ['salve', 8], ['revive', 3], ['snack', 4], ['flask', 3], ['tonic', 2]],
  ember: [['draught', 6], ['tonic', 5], ['revive', 4], ['salve', 3], ['snack', 4], ['dew', 3], ['buzz', 2]],
  cloudtop: [['dew', 4], ['draught', 5], ['tonic', 3], ['revive', 3], ['salve', 4], ['snack', 5], ['buzz', 2], ['flask', 2]],
  foundry: [['draught', 6], ['tonic', 5], ['revive', 4], ['snack', 4], ['salve', 3], ['flask', 3], ['dew', 3]],
  fairyring: [['salve', 8], ['draught', 5], ['dew', 4], ['snack', 4], ['revive', 3], ['tonic', 3], ['buzz', 2]],   // Sleep and Daze: salves
  nightwood: [['salve', 6], ['draught', 5], ['tonic', 4], ['revive', 4], ['snack', 5], ['buzz', 3], ['dew', 3]],
  burrow: [['tonic', 6], ['draught', 5], ['revive', 5], ['salve', 4], ['snack', 5], ['flask', 2], ['dew', 2]],           // the Keeper's eruption hits hard
};

// ---------- forage: farm item ids (data.js ITEMS) [id, weight, [min, max]] ----------
export const FORAGE = {
  hollow: [['herb', 6, [1, 3]], ['berry', 6, [2, 4]], ['mushroom', 5, [1, 3]], ['wood', 5, [2, 4]], ['sapling', 3, [1, 1]], ['honey', 3, [1, 2]],
    ['wax', 2, [1, 2]], ['glowcap', 2, [1, 1]], ['stone', 3, [1, 3]], ['copper', 1, [1, 2]], ['gem', 0.5, [1, 1]], ['skyplum', 0.4, [1, 1]], ['moonmelon', 0.3, [1, 1]]],
  tidepool: [['minnow', 6, [1, 3]], ['puffer', 4, [1, 2]], ['eel', 1.5, [1, 1]], ['stone', 5, [2, 4]], ['coral', 2, [1, 1]], ['herb', 3, [1, 2]], ['sapling', 1, [1, 1]],
    ['copper', 2, [1, 2]], ['fossil', 1, [1, 1]], ['gem', 0.6, [1, 1]], ['wax', 1, [1, 2]], ['skyplum', 0.4, [1, 1]]],
  ember: [['stone', 6, [2, 4]], ['copper', 5, [1, 3]], ['iron', 4, [1, 2]], ['wood', 4, [2, 4]], ['mushroom', 3, [1, 2]], ['glowcap', 2, [1, 1]], ['honey', 2, [1, 2]],
    ['candle', 1, [1, 1]], ['fossil', 1.5, [1, 1]], ['gem', 1, [1, 1]], ['moonmelon', 0.4, [1, 1]]],
  cloudtop: [['herb', 5, [1, 3]], ['berry', 5, [2, 4]], ['honey', 4, [1, 2]], ['wax', 2, [1, 2]], ['sapling', 3, [1, 1]], ['stone', 3, [1, 3]], ['wood', 2, [1, 3]],
    ['glowcap', 1, [1, 1]], ['skyplum', 1.5, [1, 1]], ['gem', 1, [1, 1]], ['moonmelon', 0.4, [1, 1]]],
  foundry: [['stone', 6, [2, 4]], ['copper', 6, [1, 3]], ['iron', 6, [1, 3]], ['wood', 3, [2, 4]], ['mushroom', 1, [1, 2]], ['candle', 1.5, [1, 1]],
    ['fossil', 2, [1, 1]], ['gem', 1.5, [1, 1]], ['honey', 1, [1, 2]]],
  fairyring: [['mushroom', 6, [1, 3]], ['herb', 5, [1, 3]], ['berry', 5, [2, 4]], ['glowcap', 4, [1, 2]], ['honey', 3, [1, 2]], ['sapling', 3, [1, 1]],
    ['wax', 2, [1, 2]], ['skyplum', 0.8, [1, 1]], ['moonmelon', 0.8, [1, 1]], ['gem', 1, [1, 1]]],
  nightwood: [['glowcap', 5, [1, 2]], ['mushroom', 5, [1, 3]], ['wood', 3, [2, 4]], ['candle', 3, [1, 1]], ['wax', 3, [1, 2]], ['honey', 2, [1, 2]], ['herb', 2, [1, 2]],
    ['fossil', 1.5, [1, 1]], ['moonmelon', 1.2, [1, 1]], ['gem', 1.2, [1, 1]]],
  burrow: [['stone', 5, [2, 4]], ['copper', 4, [1, 3]], ['iron', 4, [1, 3]], ['fossil', 3, [1, 1]], ['mushroom', 3, [1, 2]], ['glowcap', 3, [1, 2]], ['wood', 2, [1, 3]],
    ['candle', 1, [1, 1]], ['sapling', 1, [1, 1]], ['gem', 2.5, [1, 1]], ['moonmelon', 0.8, [1, 1]]],
};
export const FORAGE_FALLBACK = 'hollow';   // a route with no table of its own forages from this one

// ---------- events ----------
// A choice: {t: label, out: [{w: weight, text, fx: [effects]}]}  (several outs = a small risk).
// effects: {heal: f} all alive pets +f of max, {hurt: f} all alive lose f of max (never KO), {acorns: n}, {item: id}, {boon: true}, {xp: n} each pet,
// {ribbons: n}, {loot: [id, n]} a farm item. An out with fx [] does nothing.
export const EVENTS = {
  well: {ch: [
    {out: [{w: 3, fx: [{heal: 0.3}]}, {w: 1, fx: [{hurt: 0.1}]}]},
    {out: [{w: 1, fx: [{acorns: 14}]}]},
    {out: [{w: 1, fx: []}]}]},
  lost: {ch: [
    {out: [{w: 1, fx: [{xp: 12}, {acorns: 6}]}]},
    {out: [{w: 1, fx: [{loot: ['stone', 2]}]}]},
    {out: [{w: 1, fx: []}]}]},
  trader: {ch: [
    {cost: 8, out: [{w: 1, fx: [{item: 'snack'}]}]},
    {cost: 10, out: [{w: 1, fx: [{item: 'draught'}]}]},
    {out: [{w: 1, fx: [{heal: 0.1}]}]}]},
  stump: {ch: [
    {out: [{w: 2, fx: [{heal: 0.25}]}, {w: 1, fx: [{item: 'dew'}]}]},
    {out: [{w: 2, fx: [{boon: true}]}, {w: 1, fx: [{hurt: 0.1}]}]},
    {out: [{w: 1, fx: []}]}]},
  shrine: {ch: [
    {cost: 10, out: [{w: 3, fx: [{boon: true}]}, {w: 1, fx: []}]},
    {out: [{w: 1, fx: [{xp: 10}]}]},
    {out: [{w: 1, fx: []}]}]},
  berries: {ch: [
    {out: [{w: 2, fx: [{heal: 0.2}, {loot: ['berry', 3]}]}, {w: 1, fx: [{hurt: 0.12}, {loot: ['honey', 1]}]}]},
    {out: [{w: 1, fx: [{loot: ['honey', 2]}]}]},
    {out: [{w: 1, fx: []}]}]},
  log: {ch: [
    {out: [{w: 2, fx: [{acorns: 12}]}, {w: 1, fx: [{hurt: 0.1}]}]},
    {out: [{w: 1, fx: []}]},
    {out: [{w: 1, fx: [{item: 'salve'}]}]}]},
  bridge: {ch: [
    {out: [{w: 1, fx: [{loot: ['gem', 1]}]}, {w: 2, fx: [{hurt: 0.1}]}]},
    {out: [{w: 1, fx: [{xp: 8}]}]},
    {out: [{w: 1, fx: [{heal: 0.15}]}]}]},
};
Object.assign(EVENTS, {
  tideglass: {ch: [
    {out: [{w: 2, fx: [{loot: ['gem', 1]}]}, {w: 1, fx: [{hurt: 0.1}]}]},
    {out: [{w: 1, fx: [{xp: 12}]}]},
    {out: [{w: 1, fx: [{item: 'salve'}]}]}]},
  crabs: {ch: [
    {cost: 7, out: [{w: 1, fx: [{item: 'salve'}]}]},
    {cost: 6, out: [{w: 1, fx: [{item: 'dew'}]}]},
    {out: [{w: 1, fx: [{acorns: 8}]}]}]},
  seacave: {ch: [
    {out: [{w: 1, fx: [{loot: ['fossil', 1]}]}, {w: 1, fx: [{hurt: 0.12}]}]},
    {out: [{w: 1, fx: [{heal: 0.2}]}]},
    {cost: 10, out: [{w: 2, fx: [{boon: true}]}, {w: 1, fx: []}]}]},
  hotspring: {ch: [
    {out: [{w: 3, fx: [{heal: 0.3}]}, {w: 1, fx: [{hurt: 0.08}]}]},
    {out: [{w: 1, fx: [{loot: ['copper', 2]}]}]},
    {out: [{w: 1, fx: []}]}]},
  forge: {ch: [
    {out: [{w: 2, fx: [{boon: true}]}, {w: 1, fx: [{hurt: 0.1}]}]},
    {out: [{w: 1, fx: [{loot: ['iron', 2]}]}]},
    {out: [{w: 1, fx: [{heal: 0.15}]}]}]},
  slag: {ch: [
    {out: [{w: 2, fx: [{acorns: 14}]}, {w: 1, fx: [{hurt: 0.1}]}]},
    {out: [{w: 1, fx: [{loot: ['gem', 1]}]}]},
    {out: [{w: 1, fx: []}]}]},
  // routes 4-8
  skymail: {ch: [
    {out: [{w: 2, fx: [{acorns: 16}]}, {w: 1, fx: [{xp: 8}]}]},
    {out: [{w: 1, fx: [{item: 'dew'}]}]},
    {out: [{w: 1, fx: []}]}]},
  updraft: {ch: [
    {out: [{w: 2, fx: [{heal: 0.25}]}, {w: 1, fx: [{hurt: 0.08}]}]},
    {out: [{w: 1, fx: [{loot: ['wood', 2]}, {loot: ['stone', 1]}]}]},
    {out: [{w: 1, fx: []}]}]},
  anvilpile: {ch: [
    {out: [{w: 2, fx: [{boon: true}]}, {w: 1, fx: [{hurt: 0.08}]}]},
    {out: [{w: 1, fx: [{loot: ['iron', 2]}]}]},
    {out: [{w: 1, fx: []}]}]},
  steamvent: {ch: [
    {out: [{w: 3, fx: [{heal: 0.2}]}, {w: 1, fx: [{hurt: 0.08}]}]},
    {out: [{w: 1, fx: [{acorns: 12}, {xp: 6}]}]},
    {out: [{w: 1, fx: []}]}]},
  mushring: {ch: [
    {out: [{w: 2, fx: [{boon: true}]}, {w: 1, fx: [{hurt: 0.1}]}]},
    {out: [{w: 1, fx: [{loot: ['mushroom', 2]}]}]},
    {out: [{w: 1, fx: []}]}]},
  dewfairy: {ch: [
    {out: [{w: 1, fx: [{xp: 14}]}]},
    {cost: 6, out: [{w: 1, fx: [{heal: 0.3}]}]},
    {out: [{w: 1, fx: []}]}]},
  owltree: {ch: [
    {out: [{w: 2, fx: [{xp: 14}]}, {w: 1, fx: []}]},
    {cost: 8, out: [{w: 2, fx: [{boon: true}]}, {w: 1, fx: []}]},
    {out: [{w: 1, fx: []}]}]},
  glowpond: {ch: [
    {out: [{w: 3, fx: [{heal: 0.25}]}, {w: 1, fx: [{hurt: 0.08}]}]},
    {out: [{w: 1, fx: [{loot: ['glowcap', 2]}]}]},
    {out: [{w: 1, fx: [{xp: 8}]}]}]},
  rootcellar: {ch: [
    {out: [{w: 2, fx: [{heal: 0.25}]}, {w: 1, fx: [{hurt: 0.1}]}]},
    {out: [{w: 1, fx: [{item: 'tonic'}]}]},
    {out: [{w: 1, fx: []}]}]},
  gemvein: {ch: [
    {out: [{w: 1, fx: [{loot: ['gem', 1]}]}, {w: 1, fx: [{hurt: 0.1}]}]},
    {out: [{w: 1, fx: [{acorns: 18}]}]},
    {out: [{w: 1, fx: [{heal: 0.15}]}]}]},
});
export const EVENT_IDS = Object.keys(EVENTS);
const COMMON_EVENTS = ['well', 'lost', 'trader', 'berries', 'bridge'];
export const EVENT_POOL = {hollow: ['well', 'lost', 'trader', 'stump', 'shrine', 'berries', 'log', 'bridge'], tidepool: [...COMMON_EVENTS, 'shrine', 'tideglass', 'crabs', 'seacave'],
  ember: [...COMMON_EVENTS, 'log', 'hotspring', 'forge', 'slag'],
  cloudtop: [...COMMON_EVENTS, 'shrine', 'skymail', 'updraft', 'hotspring'],
  foundry: [...COMMON_EVENTS, 'forge', 'slag', 'anvilpile', 'steamvent'],
  fairyring: [...COMMON_EVENTS, 'shrine', 'stump', 'mushring', 'dewfairy'],
  nightwood: [...COMMON_EVENTS, 'log', 'owltree', 'glowpond', 'shrine'],
  burrow: [...COMMON_EVENTS, 'seacave', 'rootcellar', 'gemvein', 'slag']};

// ---------- player text: filled once from public/lang/<lang>/route.json (the tables above hold no English) ----------
for (const [id, r] of Object.entries(ROUTES)) {
  r.name = t(`route.${id}.name`);
  for (const rv of r.rivals) { rv.name = t(`route.${id}.rival.${rv.id}.name`); rv.line = t(`route.${id}.rival.${rv.id}.line`); }
}
for (const [id, b] of Object.entries(BADGES)) { b.name = t(`route.badge.${id}.name`); b.text = t(`route.badge.${id}.text`); }
for (const [id, b] of Object.entries(BOONS)) { b.name = t(`route.boon.${id}.name`); b.text = t(`route.boon.${id}.text`); }
for (const [id, it] of Object.entries(RUN_ITEMS)) it.name = t(`route.item.${id}.name`);
for (const [id, it] of Object.entries(BREW_ITEMS)) it.name = t(`route.brew.${id}.name`);
for (const [id, m] of Object.entries(MEALS)) { m.name = t(`route.meal.${id}.name`); m.text = t(`route.meal.${id}.text`); }
for (const [id, s] of Object.entries(RIBBON_STALL)) s.name = t(`route.stall.${id}.name`);
for (const [id, e] of Object.entries(EVENTS)) {
  e.name = t(`route.event.${id}.name`); e.text = t(`route.event.${id}.text`);
  e.ch.forEach((c, ci) => { c.t = t(`route.event.${id}.c${ci}.t`); c.out.forEach((o, oj) => { o.text = t(`route.event.${id}.c${ci}.o${oj}`); }); });
}
