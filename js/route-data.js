// Sky Routes: the data of a run (design: claude_BATTLE_DESIGN.md sections 6.10, 7, 8, 10). Plain data only; route.js reads it.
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
    n: 1, name: 'Mossy Hollow', types: ['leaf', 'bug'], badge: 'sprout',
    wild: [4, 8], elite: [8, 9], keeper: {kind: 'mossback', level: 11},
    pool: [
      {kind: 'puffcap', w: [5, 3, 2]}, {kind: 'dustmouse', w: [5, 3, 2]}, {kind: 'acornut', w: [4, 3, 2]},
      {kind: 'dewdrop', w: [3, 3, 2]}, {kind: 'sprigling', w: [2, 3, 3]}, {kind: 'glimmoth', w: [2, 3, 3]},
      {kind: 'thornet', w: [1, 3, 4]}, {kind: 'crowlet', w: [1, 2, 4]}, {kind: 'pebblit', w: [1, 2, 3]}, {kind: 'snapvine', w: [0, 2, 4]},
    ],
    sizes: [{1: 70, 2: 30}, {1: 30, 2: 50, 3: 20}, {1: 15, 2: 45, 3: 40}],
    rivals: [
      {id: 'moss', name: 'Mossy Mabel', line: 'My little ones love a good tangle!', team: ['sprigling', 'snapvine']},
      {id: 'bram', name: 'Brindle the Bug Boy', line: 'Bugs beat everything. Probably.', team: ['thornet', 'glimmoth', 'pebblit']},
    ],
  },
  tidepool: {
    n: 2, name: 'Tidepool Rise', types: ['water', 'stone'], badge: 'ripple', wild: [10, 15], elite: [16, 17], keeper: {kind: 'tideclam', level: 20},
    pool: [
      {kind: 'shellbit', w: [5, 3, 2]}, {kind: 'puddlefin', w: [5, 3, 2]}, {kind: 'kelpkin', w: [3, 3, 2]}, {kind: 'pufferpod', w: [3, 3, 2]},
      {kind: 'barnaclump', w: [2, 3, 3]}, {kind: 'coralcap', w: [2, 3, 3]}, {kind: 'skipstone', w: [1, 3, 4]}, {kind: 'geodette', w: [1, 2, 4]},
    ],
    sizes: [{1: 60, 2: 40}, {1: 25, 2: 50, 3: 25}, {1: 10, 2: 45, 3: 45}],
    rivals: [
      {id: 'coral', name: 'Coral Cora', line: 'The tide brings me only the best friends!', team: ['coralcap', 'kelpkin']},
      {id: 'pearl', name: 'Pearl the Diver', line: 'Mind the rocks. They bite back.', team: ['skipstone', 'barnaclump', 'pufferpod']},
    ],
  },
  ember: {
    n: 3, name: 'Ember Ridge', types: ['fire', 'ground'], badge: 'kiln', wild: [16, 21], elite: [22, 23], keeper: {kind: 'kilngolem', level: 26},
    pool: [
      {kind: 'emberling', w: [5, 3, 2]}, {kind: 'ashworm', w: [5, 3, 2]}, {kind: 'dunebug', w: [3, 3, 2]}, {kind: 'scorchroot', w: [3, 3, 2]},
      {kind: 'cinderhog', w: [2, 3, 3]}, {kind: 'flintkit', w: [2, 3, 3]}, {kind: 'kilnbat', w: [1, 3, 4]}, {kind: 'magmite', w: [1, 2, 4]},
    ],
    sizes: [{1: 60, 2: 40}, {1: 25, 2: 50, 3: 25}, {1: 10, 2: 45, 3: 45}],
    rivals: [
      {id: 'cinder', name: 'Cinder Cal', line: 'Warm hands, warm hearts, warm pets!', team: ['cinderhog', 'emberling']},
      {id: 'flint', name: 'Old Flint', line: 'I have baked a lot of bread on this ridge.', team: ['magmite', 'kilnbat', 'dunebug']},
    ],
  },
  cloudtop: {n: 4, name: 'Cloudtop', types: ['sky', 'fairy'], badge: 'gust', wild: [22, 27], elite: [28, 29], keeper: {kind: null, level: 32}, pool: [], sizes: [], rivals: []},
  foundry: {n: 5, name: 'Old Foundry', types: ['steel', 'stone'], badge: 'anvil', wild: [28, 33], elite: [34, 35], keeper: {kind: null, level: 38}, pool: [], sizes: [], rivals: []},
  fairyring: {n: 6, name: 'Fairy Ring', types: ['fairy', 'leaf'], badge: 'charm', wild: [34, 39], elite: [40, 41], keeper: {kind: null, level: 44}, pool: [], sizes: [], rivals: []},
  nightwood: {n: 7, name: 'Nightwood', night: true, types: ['night', 'bug'], badge: 'moon', wild: [40, 45], elite: [46, 47], keeper: {kind: null, level: 50}, pool: [], sizes: [], rivals: []},
  burrow: {n: 8, name: 'Deep Burrow', night: true, types: ['ground', 'night'], badge: 'root', wild: [46, 52], elite: [53, 54], keeper: {kind: null, level: 58}, pool: [], sizes: [], rivals: []},
};
export const ROUTE_ORDER = Object.keys(ROUTES);

// ---------- the run ----------
export const RUN = {
  rows: 9, width: [2, 4], bag: 6, heatMax: 5,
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
  sprout: {name: 'Sprout Badge', route: 'hollow', buff: {mod: 'growMul', value: 1.1}, text: 'Crops grow 10% faster', cap: 25, egg: 'sparrow'},
  ripple: {name: 'Ripple Badge', route: 'tidepool', buff: {mod: 'wetMul', value: 1.5}, text: 'Watered plots stay wet 50% longer', cap: 30, brews: true},
  kiln: {name: 'Kiln Badge', route: 'ember', buff: {mod: 'cookMul', value: 1.25}, text: 'Cooking and brewing 25% faster', cap: 35, egg: 'salamander'},
  gust: {name: 'Gust Badge', route: 'cloudtop', buff: {mod: 'walkMul', value: 1.1}, text: 'Pets walk 10% faster', cap: 40},
  anvil: {name: 'Anvil Badge', route: 'foundry', buff: {mod: 'mineBonus', value: 0.2}, text: 'Mining gives +1 item 20% of the time', cap: 45},
  charm: {name: 'Charm Badge', route: 'fairyring', buff: {mod: 'moodFloor', value: 'okay'}, text: 'Pet mood never falls below Okay', cap: 50},
  moon: {name: 'Moon Badge', route: 'nightwood', buff: {mod: 'nightLuck', value: 0.1}, text: 'Night crops and night fishing luck', cap: 55},
  root: {name: 'Root Badge', route: 'burrow', buff: {mod: 'soilMul', value: 2}, text: 'Soil levels rise 2x faster', cap: 60, endlessHeat: true},
};
export const BADGE_ORDER = Object.keys(BADGES);

// ---------- run boons (about 20; lost at the end of the run) ----------
// mod keys the battle layer reads (see mods(R) in route.js): typeMul {type: x}, dmgMul, defMul, hpMul, spdMul, critAdd, shieldAdd,
// healAfter (fraction of max HP after each battle; applied by route.js), pepStart, pepGain, itemMul (items work x), acornMul (added share),
// statusResist (chance to dodge a status), reviveOnce (a KO pet gets up once per run at that HP fraction), breakMul
export const BOONS = {
  leafy: {name: 'Leaf Charm', text: 'Leaf moves +10%', mod: {typeMul: {leaf: 1.1}}},
  bugle: {name: 'Bug Bell', text: 'Bug moves +10%', mod: {typeMul: {bug: 1.1}}},
  wavy: {name: 'Wave Shell', text: 'Water moves +10%', mod: {typeMul: {water: 1.1}}},
  ember: {name: 'Warm Ember', text: 'Fire moves +10%', mod: {typeMul: {fire: 1.1}}},
  pebble: {name: 'Lucky Pebble', text: 'Stone and Ground moves +10%', mod: {typeMul: {stone: 1.1, ground: 1.1}}},
  feather: {name: 'Sky Feather', text: 'Sky moves +10%', mod: {typeMul: {sky: 1.1}}},
  dusk: {name: 'Dusk Dust', text: 'Night moves +10%', mod: {typeMul: {night: 1.1}}},
  sparkle: {name: 'Fairy Sparkle', text: 'Fairy moves +10%', mod: {typeMul: {fairy: 1.1}}},
  sip: {name: 'Dew Flask', text: 'Heal 5% after each battle', mod: {healAfter: 0.05}},
  tea: {name: 'Warm Tea', text: 'Heal 8% after each battle', mod: {healAfter: 0.08}},
  pep: {name: 'Pep Ribbon', text: 'Start each battle with 2 more Pep', mod: {pepStart: 2}},
  spring: {name: 'Spring Boots', text: 'Gain +1 Pep each turn', mod: {pepGain: 1}},
  claw: {name: 'Sharp Claw', text: 'All moves +5%', mod: {dmgMul: 1.05}},
  shell: {name: 'Tough Shell', text: 'Take 5% less damage', mod: {defMul: 1.05}},
  plush: {name: 'Plump Cushion', text: 'Max HP +8%', mod: {hpMul: 1.08}},
  boots: {name: 'Quick Boots', text: 'Wait 8% less on the timeline', mod: {spdMul: 1.08}},
  clover: {name: 'Four-leaf Clover', text: 'Crits +5%', mod: {critAdd: 0.05}},
  buckler: {name: 'Little Buckler', text: 'Foes start with 1 shield pip less', mod: {shieldAdd: -1}},
  purse: {name: 'Acorn Purse', text: 'Find 25% more Acorns', mod: {acornMul: 0.25}},
  gloves: {name: 'Healer Gloves', text: 'Items work 30% better', mod: {itemMul: 1.3}},
  knot: {name: 'Calm Knot', text: 'Dodge 25% of statuses', mod: {statusResist: 0.25}},
  hammer: {name: 'Break Hammer', text: 'Shields break 10% easier', mod: {breakMul: 1.1}},
  nap: {name: 'Second Wind', text: 'The first KO pet gets up with 30% HP', mod: {reviveOnce: 0.3}},
};
export const BOON_IDS = Object.keys(BOONS);

// ---------- run-only bag items (the Pedlar sells them) ----------
// heal = fraction of max HP, pep = Pep given, revive = HP fraction a KO pet gets up with, cure = clears a status,
// dmg + type + status = a thrown item (damage to all foes). price in Acorns. Phase 3 adds farm brews in this same shape.
export const RUN_ITEMS = {
  dew: {id: 'dew', name: 'Dewdrop Sip', heal: 0.25, pep: 0, revive: 0, cure: false, dmg: 0, type: null, status: null, price: 6},
  draught: {id: 'draught', name: 'Heal Draught', heal: 0.4, pep: 0, revive: 0, cure: false, dmg: 0, type: null, status: null, price: 10},
  tonic: {id: 'tonic', name: 'Big Tonic', heal: 0.7, pep: 0, revive: 0, cure: false, dmg: 0, type: null, status: null, price: 18},
  revive: {id: 'revive', name: 'Revive Brew', heal: 0, pep: 0, revive: 0.5, cure: false, dmg: 0, type: null, status: null, price: 20},
  salve: {id: 'salve', name: 'Cure Salve', heal: 0, pep: 0, revive: 0, cure: true, dmg: 0, type: null, status: null, price: 7},
  snack: {id: 'snack', name: 'Pep Snack', heal: 0, pep: 5, revive: 0, cure: false, dmg: 0, type: null, status: null, price: 8},
  flask: {id: 'flask', name: 'Ember Flask', heal: 0, pep: 0, revive: 0, cure: false, dmg: 12, type: 'fire', status: 'burn', price: 12},
  buzz: {id: 'buzz', name: 'Buzz Bomb', heal: 0, pep: 0, revive: 0, cure: false, dmg: 10, type: 'bug', status: 'sting', price: 11},
};

// ---------- farm brews (design 9.2): made at the Cauldron, packed into the bag when a run starts ----------
// Same shape as RUN_ITEMS. The bag id is the farm item id (data.js ITEMS). Brewing skill level L makes heal, Pep, damage and revive
// strength x (1 + BREW_SKILL * L) when the run starts. A bag item that is not used goes back to storage when the run ends.
export const BREW_SKILL = 0.02;
export const BREW_ITEMS = {
  brew_heal: {id: 'brew_heal', name: 'Heal Draught', heal: 0.4, pep: 0, revive: 0, cure: false, dmg: 0, type: null, status: null},
  brew_pep: {id: 'brew_pep', name: 'Pep Tonic', heal: 0, pep: 5, revive: 0, cure: false, dmg: 0, type: null, status: null},
  brew_revive: {id: 'brew_revive', name: 'Revive Brew', heal: 0, pep: 0, revive: 0.5, cure: false, dmg: 0, type: null, status: null},
  brew_cure: {id: 'brew_cure', name: 'Cure Salve', heal: 0, pep: 0, revive: 0, cure: true, dmg: 0, type: null, status: null},
  brew_flask: {id: 'brew_flask', name: 'Ember Flask', heal: 0, pep: 0, revive: 0, cure: false, dmg: 12, type: 'fire', status: 'burn', chance: 30},
  embertonic: {id: 'embertonic', name: 'Ember tonic', heal: 0, pep: 0, revive: 0, cure: false, dmg: 18, type: 'fire', status: 'burn', chance: 45},
};
// ---------- trail meals (design 9.3): one meal item is eaten when the run starts and works for the whole run ----------
// mod keys: hpMul (max HP x), pepGain (extra Pep at the start of every ally turn), statusLess (a status on an ally lasts this many turns less)
export const MEALS = {
  fish_pie: {name: 'Fish pie', text: 'Max HP +10%', mod: {hpMul: 1.1}},
  plum_tart: {name: 'Plum tart', text: '+1 Pep each turn', mod: {pepGain: 1}},
  mushroom_soup: {name: 'Mushroom soup', text: 'Statuses last 1 turn less', mod: {statusLess: 1}},
};

// ---------- Ribbon Stall (design section 10): Ribbons buy these. Open from the first Badge. ----------
// kind 'seed' unlocks a rare crop for good, 'recipe' opens a Workbench recipe for good (s.battle.recipes), 'item' gives items to storage (repeatable).
export const RIBBON_STALL = {
  seed_moonmelon: {name: 'Moonmelon seeds', cost: 4, kind: 'seed', crop: 'moonmelon'},
  seed_skyplum: {name: 'Skyplum seeds', cost: 5, kind: 'seed', crop: 'skyplum'},
  recipe_clover_pin: {name: 'Clover Pin recipe', cost: 2, kind: 'recipe', recipe: 'clover_pin'},
  recipe_fossil_charm: {name: 'Fossil Charm recipe', cost: 3, kind: 'recipe', recipe: 'fossil_charm'},
  gem: {name: 'Gem', cost: 2, kind: 'item', item: 'gem', n: 1},
  fossil: {name: 'Fossil', cost: 2, kind: 'item', item: 'fossil', n: 1},
  honey: {name: 'Honey (3)', cost: 1, kind: 'item', item: 'honey', n: 3},
  wax: {name: 'Wax (3)', cost: 1, kind: 'item', item: 'wax', n: 3},
};
export const RIBBON_STALL_ORDER = Object.keys(RIBBON_STALL);

export const SHOP_POOL =[['dew', 5], ['draught', 5], ['tonic', 2], ['revive', 3], ['salve', 4], ['snack', 4], ['flask', 2], ['buzz', 2]];
// the Pedlar of a route sells what the route asks for: salves against the Tidepool Soak, draughts and tonics against the Ridge's big hits
export const SHOP_POOLS = {
  tidepool: [['dew', 4], ['draught', 5], ['salve', 8], ['revive', 3], ['snack', 4], ['flask', 3], ['tonic', 2]],
  ember: [['draught', 6], ['tonic', 5], ['revive', 4], ['salve', 3], ['snack', 4], ['dew', 3], ['buzz', 2]],
};

// ---------- forage: farm item ids (data.js ITEMS) [id, weight, [min, max]] ----------
export const FORAGE = {
  hollow: [['herb', 6, [1, 3]], ['berry', 6, [2, 4]], ['mushroom', 5, [1, 3]], ['wood', 5, [2, 4]], ['sapling', 3, [1, 1]], ['honey', 3, [1, 2]],
    ['wax', 2, [1, 2]], ['glowcap', 2, [1, 1]], ['stone', 3, [1, 3]], ['copper', 1, [1, 2]], ['gem', 0.5, [1, 1]], ['skyplum', 0.4, [1, 1]], ['moonmelon', 0.3, [1, 1]]],
  tidepool: [['minnow', 6, [1, 3]], ['puffer', 4, [1, 2]], ['eel', 1.5, [1, 1]], ['stone', 5, [2, 4]], ['coral', 2, [1, 1]], ['herb', 3, [1, 2]], ['sapling', 1, [1, 1]],
    ['copper', 2, [1, 2]], ['fossil', 1, [1, 1]], ['gem', 0.6, [1, 1]], ['wax', 1, [1, 2]], ['skyplum', 0.4, [1, 1]]],
  ember: [['stone', 6, [2, 4]], ['copper', 5, [1, 3]], ['iron', 4, [1, 2]], ['wood', 4, [2, 4]], ['mushroom', 3, [1, 2]], ['glowcap', 2, [1, 1]], ['honey', 2, [1, 2]],
    ['candle', 1, [1, 1]], ['fossil', 1.5, [1, 1]], ['gem', 1, [1, 1]], ['moonmelon', 0.4, [1, 1]]],
  cloudtop: [], foundry: [], fairyring: [], nightwood: [], burrow: [],
};
export const FORAGE_FALLBACK = 'hollow';   // a stub route forages from this table until its own is filled

// ---------- events ----------
// A choice: {t: label, out: [{w: weight, text, fx: [effects]}]}  (several outs = a small risk).
// effects: {heal: f} all alive pets +f of max, {hurt: f} all alive lose f of max (never KO), {acorns: n}, {item: id}, {boon: true}, {xp: n} each pet,
// {ribbons: n}, {loot: [id, n]} a farm item. An out with fx [] does nothing.
export const EVENTS = {
  well: {name: 'The Strange Well', text: 'A mossy well hums softly. Something glints at the bottom.', ch: [
    {t: 'Drink', out: [{w: 3, text: 'Cool and sweet. Everyone feels better.', fx: [{heal: 0.3}]}, {w: 1, text: 'It tastes of old pennies. Tummies grumble.', fx: [{hurt: 0.1}]}]},
    {t: 'Reach in', out: [{w: 1, text: 'You pull out a handful of Acorns.', fx: [{acorns: 14}]}]},
    {t: 'Walk on', out: [{w: 1, text: 'The well hums a goodbye.', fx: []}]}]},
  lost: {name: 'A Lost Critter', text: 'A tiny critter sits in the path and sniffs. It looks lost.', ch: [
    {t: 'Help it home', out: [{w: 1, text: 'It squeaks thanks and leaves a little gift.', fx: [{xp: 12}, {acorns: 6}]}]},
    {t: 'Share a berry', out: [{w: 1, text: 'It nibbles happily and gives you a shiny stone.', fx: [{loot: ['stone', 2]}]}]},
    {t: 'Ignore it', out: [{w: 1, text: 'It watches you go.', fx: []}]}]},
  trader: {name: 'The Mossy Trader', text: 'A beetle with a huge backpack waves at you.', ch: [
    {t: 'Buy a snack (8 Acorns)', cost: 8, out: [{w: 1, text: 'A fresh Pep Snack for the bag.', fx: [{item: 'snack'}]}]},
    {t: 'Buy a draught (10 Acorns)', cost: 10, out: [{w: 1, text: 'A Heal Draught for the bag.', fx: [{item: 'draught'}]}]},
    {t: 'Chat', out: [{w: 1, text: 'You swap stories and rest a while.', fx: [{heal: 0.1}]}]}]},
  stump: {name: 'The Hollow Stump', text: 'A giant stump with a door. A tiny sign says "Knock".', ch: [
    {t: 'Knock', out: [{w: 2, text: 'A grandmother mouse gives you tea.', fx: [{heal: 0.25}]}, {w: 1, text: 'Nobody home, but a bag sits on the step.', fx: [{item: 'dew'}]}]},
    {t: 'Peek in the window', out: [{w: 2, text: 'You see a nice boon on a shelf. You borrow it.', fx: [{boon: true}]}, {w: 1, text: 'A broom swats you away.', fx: [{hurt: 0.1}]}]},
    {t: 'Move on', out: [{w: 1, text: 'You tiptoe away.', fx: []}]}]},
  shrine: {name: 'A Mossy Shrine', text: 'A small stone shrine, covered in green. A dish waits for an offering.', ch: [
    {t: 'Offer 10 Acorns', cost: 10, out: [{w: 3, text: 'The moss glows. You feel stronger.', fx: [{boon: true}]}, {w: 1, text: 'The dish stays empty. Nothing happens.', fx: []}]},
    {t: 'Pray a bit', out: [{w: 1, text: 'A calm feeling settles over the team.', fx: [{xp: 10}]}]},
    {t: 'Leave', out: [{w: 1, text: 'You leave the shrine in peace.', fx: []}]}]},
  berries: {name: 'Berry Thicket', text: 'A thicket of ripe berries, guarded by angry bees.', ch: [
    {t: 'Pick them', out: [{w: 2, text: 'A feast of berries!', fx: [{heal: 0.2}, {loot: ['berry', 3]}]}, {w: 1, text: 'The bees chase you. Ouch.', fx: [{hurt: 0.12}, {loot: ['honey', 1]}]}]},
    {t: 'Smoke the bees', out: [{w: 1, text: 'The bees nap. You take a little honey.', fx: [{loot: ['honey', 2]}]}]},
    {t: 'Skip it', out: [{w: 1, text: 'You wave at the bees.', fx: []}]}]},
  log: {name: 'The Hollow Log', text: 'A big log lies across the path. Something rustles inside.', ch: [
    {t: 'Look inside', out: [{w: 2, text: 'A stash of Acorns!', fx: [{acorns: 12}]}, {w: 1, text: 'A grumpy badger! You back off in a hurry.', fx: [{hurt: 0.1}]}]},
    {t: 'Climb over', out: [{w: 1, text: 'A good stretch. Nothing else.', fx: []}]},
    {t: 'Knock twice', out: [{w: 1, text: 'A friendly mole peeks out and gives you a gift.', fx: [{item: 'salve'}]}]}]},
  bridge: {name: 'The Wobbly Bridge', text: 'A rope bridge sways over a green gap. A shiny gem hangs below.', ch: [
    {t: 'Go for the gem', out: [{w: 1, text: 'You snag it!', fx: [{loot: ['gem', 1]}]}, {w: 2, text: 'Slip! The gem slides away and you bump your knees.', fx: [{hurt: 0.1}]}]},
    {t: 'Cross carefully', out: [{w: 1, text: 'A calm crossing. The team feels brave.', fx: [{xp: 8}]}]},
    {t: 'Rest first', out: [{w: 1, text: 'A nap in the sun.', fx: [{heal: 0.15}]}]}]},
};
Object.assign(EVENTS, {
  tideglass: {name: 'The Glass Pool', text: 'A still pool shows the sky upside down. Something shiny rests on the bottom.', ch: [
    {t: 'Wade in', out: [{w: 2, text: 'Cold toes, bright gem.', fx: [{loot: ['gem', 1]}]}, {w: 1, text: 'A crab pinches every toe. Ouch.', fx: [{hurt: 0.1}]}]},
    {t: 'Skip a stone', out: [{w: 1, text: 'The ripples hum a happy tune.', fx: [{xp: 12}]}]},
    {t: 'Walk around', out: [{w: 1, text: 'You find a dry path and a small gift.', fx: [{item: 'salve'}]}]}]},
  crabs: {name: 'The Crab Market', text: 'Crabs have set up stalls on a flat rock. They wave their claws at you.', ch: [
    {t: 'Buy a salve (7 Acorns)', cost: 7, out: [{w: 1, text: 'A Cure Salve, wrapped in kelp.', fx: [{item: 'salve'}]}]},
    {t: 'Buy a sip (6 Acorns)', cost: 6, out: [{w: 1, text: 'A Dewdrop Sip for the bag.', fx: [{item: 'dew'}]}]},
    {t: 'Trade stories', out: [{w: 1, text: 'A crab shares a fishy tip and a few Acorns.', fx: [{acorns: 8}]}]}]},
  seacave: {name: 'The Sea Cave', text: 'A cave mouth breathes cool, salty air. Pearls glow deep inside.', ch: [
    {t: 'Go deep', out: [{w: 1, text: 'You carry out a fossil from the wall.', fx: [{loot: ['fossil', 1]}]}, {w: 1, text: 'The tide rushes in. Everyone gets soaked.', fx: [{hurt: 0.12}]}]},
    {t: 'Rest at the mouth', out: [{w: 1, text: 'The sea air does everyone good.', fx: [{heal: 0.2}]}]},
    {t: 'Leave a gift (10 Acorns)', cost: 10, out: [{w: 2, text: 'The pearls glow brighter. A boon floats up.', fx: [{boon: true}]}, {w: 1, text: 'The cave is quiet.', fx: []}]}]},
  hotspring: {name: 'The Hot Spring', text: 'A steaming pool sits between warm rocks. It smells of eggs and minerals.', ch: [
    {t: 'Soak a while', out: [{w: 3, text: 'Everyone melts. Tired legs feel new.', fx: [{heal: 0.3}]}, {w: 1, text: 'Too hot! A few tails get singed.', fx: [{hurt: 0.08}]}]},
    {t: 'Dig around it', out: [{w: 1, text: 'Warm stones and a bit of copper.', fx: [{loot: ['copper', 2]}]}]},
    {t: 'Move on', out: [{w: 1, text: 'You wave goodbye to the steam.', fx: []}]}]},
  forge: {name: 'The Lonely Forge', text: 'An old kiln still glows on a ledge. A hammer leans on the wall.', ch: [
    {t: 'Fan the coals', out: [{w: 2, text: 'The kiln roars. A boon pops out of the ash.', fx: [{boon: true}]}, {w: 1, text: 'A spark lands on a tail. Yelp!', fx: [{hurt: 0.1}]}]},
    {t: 'Take the iron scraps', out: [{w: 1, text: 'A handful of iron ore.', fx: [{loot: ['iron', 2]}]}]},
    {t: 'Warm up', out: [{w: 1, text: 'A quiet moment by the fire.', fx: [{heal: 0.15}]}]}]},
  slag: {name: 'The Slag Heap', text: 'A hill of cooled slag glitters in the dusk. Something clinks inside.', ch: [
    {t: 'Sift it', out: [{w: 2, text: 'You find Acorns hidden in the cinders.', fx: [{acorns: 14}]}, {w: 1, text: 'The pile slides. Everyone gets scuffed.', fx: [{hurt: 0.1}]}]},
    {t: 'Look for a gem', out: [{w: 1, text: 'A gem, still warm.', fx: [{loot: ['gem', 1]}]}]},
    {t: 'Leave it', out: [{w: 1, text: 'The slag clinks goodbye.', fx: []}]}]},
});
export const EVENT_IDS = Object.keys(EVENTS);
const COMMON_EVENTS = ['well', 'lost', 'trader', 'berries', 'bridge'];
export const EVENT_POOL = {hollow: ['well', 'lost', 'trader', 'stump', 'shrine', 'berries', 'log', 'bridge'], tidepool: [...COMMON_EVENTS, 'shrine', 'tideglass', 'crabs', 'seacave'],
  ember: [...COMMON_EVENTS, 'log', 'hotspring', 'forge', 'slag'],
  cloudtop: EVENT_IDS, foundry: EVENT_IDS, fairyring: EVENT_IDS, nightwood: EVENT_IDS, burrow: EVENT_IDS};
