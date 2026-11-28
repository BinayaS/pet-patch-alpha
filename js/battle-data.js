// Battle data (Sky Routes, phase 1): types, chart, statuses, pet stats and moves, creatures, routes, held items.
// Pure data plus tiny helpers, no DOM. Content ids (types, moves, creatures, routes, held items) are saved: never rename.
// Design: claude_BATTLE_DESIGN.md. Engine: battle.js.

export const TYPES = ['leaf', 'water', 'fire', 'ground', 'stone', 'sky', 'steel', 'bug', 'fairy', 'night'];
export const STRONG = 1.5, WEAK = 0.67, STAB = 1.25, STAGE = 0.25, BREAK_BONUS = 1.5;

// attacker -> {strong: [3 types it hits x1.5], weak: [3 types it hits x0.67]}   (section 4.3, no immunities)
export const CHART = {
  leaf:   {strong: ['water', 'ground', 'stone'], weak: ['fire', 'sky', 'steel']},
  water:  {strong: ['fire', 'ground', 'stone'],  weak: ['leaf', 'water', 'sky']},
  fire:   {strong: ['leaf', 'bug', 'steel'],     weak: ['water', 'stone', 'fire']},
  ground: {strong: ['fire', 'steel', 'stone'],   weak: ['leaf', 'sky', 'bug']},
  stone:  {strong: ['fire', 'sky', 'bug'],       weak: ['ground', 'steel', 'water']},
  sky:    {strong: ['leaf', 'bug', 'ground'],    weak: ['stone', 'steel', 'sky']},
  steel:  {strong: ['stone', 'fairy', 'sky'],    weak: ['fire', 'water', 'steel']},
  bug:    {strong: ['leaf', 'night', 'fairy'],   weak: ['fire', 'sky', 'steel']},
  fairy:  {strong: ['night', 'ground', 'stone'], weak: ['steel', 'fire', 'fairy']},
  night:  {strong: ['fairy', 'sky', 'night'],    weak: ['bug', 'fire', 'steel']},
};
// multiplier of one attack type against a list of defender types (two types multiply)
export function eff(atk, defTypes) {
  const c = CHART[atk]; let m = 1;
  for (const t of defTypes) m *= c.strong.includes(t) ? STRONG : c.weak.includes(t) ? WEAK : 1;
  return m;
}
export const isWeak = m => m > 1.1;         // a mixed strong+weak pair (1.005) is not a weakness
// the types that hit a defender hard (derived from the chart)
export const weaknesses = defTypes => TYPES.filter(t => isWeak(eff(t, defTypes)));

// one status at a time (section 6.6). turns = how many of the actor's own turns it lasts.
export const STATUS = {
  burn:  {name: 'Burn',  turns: 3, tick: 0.06, power: 0.75},                // -6% max HP per turn, Power -25%
  sting: {name: 'Sting', turns: 3, ticks: [0.03, 0.06, 0.09]},              // 3%, 6%, 9%
  sleep: {name: 'Sleep', turns: 2, wakeOnHit: true},                        // skips turns; bosses 1 turn
  slow:  {name: 'Slow',  turns: 3, wait: 1.5},                              // waits 50% longer
  soak:  {name: 'Soak',  turns: 3, guard: 0.75, blocks: 'burn'},            // Guard -25%, cannot be Burned
  daze:  {name: 'Daze',  turns: 2, pep: 2},                                 // moves cost +2 Pep
};

// type reactions on a Soaked target (design 6.6): Fire makes Steam (the Soak ends, the target is blind for steamTurns turns and its attacks
// hit only blindAcc%); Leaf drinks (the attacker heals sap of the damage dealt); a Soaked Leaf actor heals drink of its max HP each turn.
export const REACT = {steamTurns: 2, blindAcc: 60, sap: 0.25, drink: 0.06};

export const MOOD ={glum: 0.9, okay: 1, happy: 1.05, joyful: 1.1};
export const WAIT = {quick: 0.6, normal: 1, heavy: 1.4};

// held items (section 9.1) as data. Phase 3 only crafts them.
//   charm: that type's moves +20%   guard/speed: stat multipliers   pips2: first weakness hit removes 2 pips
//   survive: once per battle live at 1 HP instead of a KO          crop: heal this share once at half HP, then used up
export const HELD = {
  iron_shell:  {name: 'Iron Shell',  guard: 1.15},
  wind_chime:  {name: 'Wind Chime',  speed: 1.1},
  clover_pin:  {name: 'Clover Pin',  pips2: true},
  fossil_charm: {name: 'Fossil Charm', survive: true},
  plum:        {name: 'Plum',        crop: 0.3},
  berry:       {name: 'Berry',       crop: 0.3},
};
for (const t of TYPES) HELD['charm_' + t] = {name: t[0].toUpperCase() + t.slice(1) + ' Charm', charm: t};

// trait battle effects (section 9.4) are coded in battle.js by id: foodie social homebody playful tireless sunny nightowl greenpaw

// ---- moves -------------------------------------------------------------------------------------------------------
// kind 'strike' uses Power/Guard, 'knack' uses Spirit/Spirit. target: foe | foes | ally | allies | self.
// effect keys: status+chance, stage:[stat,n]+chance, self (effect lands on the user), heal (share of max HP), pep, ward:[share,turns],
//   cure, drain (share of damage healed to the user).  acc 100 unless set.
export const MOVES = {};
const mv = (id, name, type, kind, power, pep, o = {}) => { MOVES[id] = {id, name, type, kind, power, pep, target: 'foe', weight: 'normal', hits: 1, acc: 100, effect: null, ...o}; };

// Frog (healer, caster)
mv('ripple',     'Ripple',       'water', 'knack', 9, 0, {weight: 'quick'});
mv('lilybalm',   'Lily Balm',    'fairy', 'knack', 0,  2, {target: 'ally', effect: {heal: 0.3}});
mv('bubblepop',  'Bubble Pop',   'water', 'knack', 13, 2, {effect: {status: 'soak', chance: 30}});
mv('glitterdust', 'Glitter Dust', 'fairy', 'knack', 13, 4, {target: 'foes'});
mv('tidesong',   'Tide Song',    'water', 'knack', 0,  5, {target: 'allies', effect: {heal: 0.2}});
mv('starpond',   'Star Pond',    'fairy', 'knack', 23, 5, {weight: 'heavy', acc: 90});
// Raccoon (fast trickster)
mv('swipe',      'Swipe',        'night', 'strike', 11, 0, {weight: 'quick'});
mv('pilfer',     'Pilfer',       'night', 'strike', 16, 2, {effect: {stage: ['guard', -1], chance: 60}});
mv('hiss',       'Hiss',         'night', 'knack', 0,  2, {target: 'foes', effect: {stage: ['power', -1], chance: 100}});
mv('nightsnack', 'Night Snack',  'night', 'strike', 18, 3, {effect: {drain: 0.4}});
mv('embertoss',  'Ember Toss',   'fire',  'knack', 18, 3, {effect: {status: 'burn', chance: 25}});
mv('moonpounce', 'Moon Pounce',  'night', 'strike', 26, 5, {weight: 'heavy'});
// Hedgehog (spiky counter-hitter)
mv('quillpoke',  'Quill Poke',   'leaf',  'strike', 11, 0, {weight: 'quick'});
mv('curlup',     'Curl Up',      'leaf',  'knack', 0,  1, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('thornroll',  'Thorn Roll',   'leaf',  'strike', 11, 3, {hits: 2});
mv('digjab',     'Dig Jab',      'ground', 'strike', 18, 3);
mv('quillspray', 'Quill Spray',  'leaf',  'strike', 8, 4, {hits: 3});
mv('mossyslam',  'Mossy Slam',   'leaf',  'strike', 26, 5, {weight: 'heavy'});
// Snail (slow tank, shields allies)
mv('shellbump',  'Shell Bump',   'stone', 'strike', 42, 0);
mv('shellward',  'Shell Ward',   'stone', 'knack', 0,  3, {target: 'ally', effect: {ward: [0.3, 2]}});
mv('slimetrail', 'Slime Trail',  'water', 'knack', 51, 2, {effect: {status: 'slow', chance: 70}});
mv('mudwall',    'Mud Wall',     'stone', 'knack', 0,  4, {target: 'allies', effect: {ward: [0.2, 2]}});
mv('mosspress',  'Moss Press',   'leaf',  'strike', 63, 3, {weight: 'heavy'});
mv('rockroll',   'Rock Roll',    'stone', 'strike', 84, 5, {weight: 'heavy'});
// Mole (heavy hitter)
mv('scratch',    'Scratch',      'ground', 'strike', 19, 0, {weight: 'quick'});
mv('clawdig',    'Claw Dig',     'ground', 'strike', 31, 3);
mv('boulder',    'Boulder Toss', 'stone', 'strike', 34, 3, {weight: 'heavy'});
mv('tremor',     'Tremor',       'ground', 'strike', 27, 4, {target: 'foes'});
mv('burrowbonk', 'Burrow Bonk',  'ground', 'strike', 49, 5, {weight: 'heavy', acc: 90});
mv('rootyank',   'Root Yank',    'leaf',  'strike', 27, 2, {effect: {status: 'daze', chance: 40}});
// Beetle (armoured bruiser)
mv('hornpoke',   'Horn Poke',    'bug',   'strike', 9, 0);
mv('shellplate', 'Shell Plate',  'steel', 'knack', 0,  1, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('steelhorn',  'Steel Horn',   'steel', 'strike', 12, 3);
mv('pindown',    'Pin Down',     'bug',   'strike', 11, 2, {effect: {stage: ['speed', -1], chance: 100}});
mv('leafcutter', 'Leaf Cutter',  'leaf',  'strike', 12, 3);
mv('crashcharge', 'Crash Charge', 'steel', 'strike', 18, 5, {weight: 'heavy'});

// Route 1 creatures' moves
mv('puffbump',   'Puff Bump',    'leaf',  'strike', 17, 0);
mv('sporepuff',  'Spore Puff',   'leaf',  'knack', 18, 3, {effect: {status: 'sleep', chance: 30}});
mv('glowdust',   'Glow Dust',    'fairy', 'knack', 0,  3, {target: 'ally', effect: {heal: 0.2}});
mv('thornjab',   'Thorn Jab',    'leaf',  'strike', 11, 0, {weight: 'quick'});
mv('stinger',    'Stinger',      'bug',   'strike', 16, 2, {effect: {status: 'sting', chance: 40}});
mv('buzzup',     'Buzz Up',      'bug',   'knack', 0,  1, {target: 'self', effect: {stage: ['speed', 1], chance: 100}});
mv('pebbletoss', 'Pebble Toss',  'stone', 'strike', 43, 0);
mv('hunker',     'Hunker',       'stone', 'knack', 0,  2, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('rockdrop',   'Rock Drop',    'stone', 'strike', 104, 4, {weight: 'heavy'});
mv('dustdash',   'Dust Dash',    'ground', 'strike', 20, 0, {weight: 'quick'});
mv('sandtoss',   'Sand Toss',    'ground', 'knack', 20, 2, {effect: {status: 'daze', chance: 50}});
mv('nibble',     'Nibble',       'ground', 'strike', 25, 2);
mv('flutter',    'Flutter',      'bug',   'knack', 14, 0, {weight: 'quick'});
mv('lulldust',   'Lull Dust',    'bug',   'knack', 0,  3, {effect: {status: 'sleep', chance: 45}});
mv('glowflash',  'Glow Flash',   'fairy', 'knack', 15, 3, {target: 'foes'});
mv('vinetap',    'Vine Tap',     'leaf',  'strike', 22, 0);
mv('sproutmend', 'Sprout Mend',  'leaf',  'knack', 0,  3, {target: 'self', effect: {heal: 0.2}});
mv('leafwhip',   'Leaf Whip',    'leaf',  'strike', 36, 2);
mv('snaplash',   'Snap Lash',    'leaf',  'strike', 19, 0);
mv('chompdown',  'Chomp Down',   'leaf',  'strike', 30, 2);
mv('bigchomp',   'Big Chomp',    'leaf',  'strike', 48, 4, {weight: 'heavy'});
mv('skate',      'Skate',        'water', 'knack', 11, 0, {weight: 'quick'});
mv('splash',     'Splash',       'water', 'knack', 15, 2, {effect: {status: 'soak', chance: 40}});
mv('waterjab',   'Water Jab',    'bug',   'strike', 18, 2);
mv('acorntoss',  'Acorn Toss',   'leaf',  'strike', 22, 0);
mv('helmcharge', 'Helm Charge',  'steel', 'strike', 41, 3, {weight: 'heavy'});
mv('brace',      'Brace',        'steel', 'knack', 0,  2, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('peck',       'Peck',         'sky',   'strike', 15, 0, {weight: 'quick'});
mv('divepeck',   'Dive Peck',    'sky',   'strike', 33, 4, {weight: 'heavy'});
mv('caw',        'Caw',          'night', 'knack', 0,  2, {target: 'foes', effect: {stage: ['power', -1], chance: 100}});
// Old Mossback (Keeper)
mv('mossstomp',  'Moss Stomp',   'stone', 'strike', 23, 0);
mv('shellslam',  'Shell Slam',   'stone', 'strike', 30, 4, {target: 'foes', weight: 'heavy'});
mv('sporedrift', 'Spore Drift',  'leaf',  'knack', 19, 3, {target: 'foes', effect: {status: 'sleep', chance: 25}});
mv('mossmend',   'Moss Mend',    'leaf',  'knack', 0,  3, {target: 'self', effect: {heal: 0.15}});
mv('vinelash',   'Vine Lash',    'leaf',  'strike', 26, 2);

// Route 2 (Tidepool Rise) creatures' moves
mv('shellpinch', 'Shell Pinch',  'stone', 'strike', 14, 0);
mv('bubblejet',  'Bubble Jet',   'water', 'knack', 28, 2, {effect: {status: 'soak', chance: 30}});
mv('riptide',    'Riptide',      'water', 'knack', 26, 4, {weight: 'heavy'});
mv('barnaclebump', 'Barnacle Nip', 'stone', 'strike', 15, 0);
mv('clampdown',  'Clamp Down',   'stone', 'strike', 40, 4, {weight: 'heavy'});
mv('crystaljab', 'Crystal Jab',  'stone', 'strike', 12, 0);
mv('geodesmash', 'Geode Smash',  'stone', 'strike', 33, 4, {weight: 'heavy'});
mv('kelpflick',  'Kelp Flick',   'leaf',  'knack', 11, 0);
mv('kelpwrap',   'Kelp Wrap',    'water', 'knack', 17, 3, {effect: {status: 'slow', chance: 50}});
mv('puffjab',    'Puff Jab',     'water', 'strike', 12, 0);
mv('spinevolley', 'Spine Volley', 'water', 'strike', 7, 3, {hits: 3});
mv('inflate',    'Inflate',      'water', 'knack', 0,  2, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('skipjab',    'Skip Jab',     'sky',   'strike', 12, 0, {weight: 'quick'});
mv('stoneskip',  'Stone Skip',   'stone', 'strike', 9,  2, {hits: 2});
mv('sparklepop', 'Sparkle Pop',  'fairy', 'knack', 11, 0);
mv('reefburst',  'Reef Burst',   'stone', 'knack', 15, 4, {target: 'foes'});
// Tideclam (Keeper): its forced move every 4th turn soaks the whole party
mv('clamsnap',   'Clam Snap',    'stone', 'strike', 22, 0);
mv('tidalwash',  'Tidal Wash',   'water', 'knack', 15, 3, {target: 'foes', effect: {status: 'soak', chance: 100}});
mv('pearlbeam',  'Pearl Beam',   'water', 'knack', 36, 4, {weight: 'heavy'});
mv('brinemend',  'Brine Mend',   'water', 'knack', 0,  3, {target: 'self', effect: {heal: 0.15}});
// Route 3 (Ember Ridge) creatures' moves
mv('sparkflick', 'Spark Flick',  'fire',  'knack', 10, 0, {weight: 'quick'});
mv('flareup',    'Flare Up',     'fire',  'knack', 0,  1, {target: 'self', effect: {stage: ['spirit', 1], chance: 100}});
mv('snoutbump',  'Snout Bump',   'ground', 'strike', 11, 0);
mv('cindercharge', 'Cinder Rush', 'fire', 'strike', 28, 4, {weight: 'heavy'});
mv('stoke',      'Stoke',        'fire',  'knack', 0,  1, {target: 'self', effect: {stage: ['power', 1], chance: 100}});
mv('ashnip',     'Ash Nip',      'ground', 'strike', 13, 0);
mv('wormslam',   'Worm Slam',    'ground', 'strike', 28, 3, {weight: 'heavy'});
mv('flitbite',   'Flit Bite',    'sky',   'strike', 10, 0, {weight: 'quick'});
mv('emberwing',  'Ember Wing',   'fire',  'strike', 17, 2);
mv('sootcloud',  'Soot Cloud',   'sky',   'knack', 0,  3, {target: 'foes', effect: {stage: ['speed', -1], chance: 100}});
mv('magmapunch', 'Magma Punch',  'stone', 'strike', 11, 0);
mv('slagbump',   'Slag Bump',    'fire',  'strike', 17, 2, {effect: {status: 'burn', chance: 30}});
mv('moltenslam', 'Molten Slam',  'fire',  'strike', 30, 4, {weight: 'heavy'});
mv('sandjab',    'Sand Jab',     'ground', 'strike', 11, 0, {weight: 'quick'});
mv('singevine',  'Singe Vine',   'leaf',  'knack', 11, 0);
mv('cinderbloom', 'Cinder Bloom', 'fire', 'knack', 15, 4, {target: 'foes', effect: {status: 'burn', chance: 20}});
mv('flintnip',   'Flint Nip',    'ground', 'strike', 11, 0, {weight: 'quick'});
mv('sparkdash',  'Spark Dash',   'fire',  'strike', 17, 2);
mv('rubblepounce', 'Rubble Leap', 'ground', 'strike', 28, 4, {weight: 'heavy'});
// Kiln Golem (Keeper): builds heat; its forced move at full heat hits the whole party
mv('slagfist',   'Slag Fist',    'ground', 'strike', 20, 0);
mv('embersmash', 'Ember Smash',  'fire',  'strike', 26, 3);
mv('ashcloud',   'Ash Cloud',    'ground', 'knack', 10, 3, {target: 'foes', effect: {status: 'daze', chance: 50}});
mv('cinderburst', 'Cinder Burst', 'fire', 'strike', 24, 3, {target: 'foes', weight: 'heavy'});
// the Sky and Fire egg pets
mv('wingtap',    'Wing Tap',     'sky',   'strike', 14, 0, {weight: 'quick'});
mv('songbalm',   'Song Balm',    'fairy', 'knack', 0,  2, {target: 'ally', effect: {heal: 0.25}});
mv('gustcut',    'Gust Cut',     'sky',   'knack', 14, 3, {target: 'foes'});
mv('sunbeam',    'Sun Beam',     'fairy', 'knack', 20, 3, {effect: {status: 'daze', chance: 40}});
mv('tailwind',   'Tailwind',     'sky',   'knack', 0,  4, {target: 'allies', effect: {stage: ['speed', 1], chance: 100}});
mv('skydive',    'Sky Dive',     'sky',   'strike', 30, 5, {weight: 'heavy'});
mv('tailflick',  'Tail Flick',   'ground', 'strike', 15, 0, {weight: 'quick'});
mv('emberclaw',  'Ember Claw',   'fire',  'strike', 17, 2, {effect: {status: 'burn', chance: 25}});
mv('mudslap',    'Mud Slap',     'ground', 'strike', 20, 3);
mv('warmup',     'Warm Up',      'fire',  'knack', 0,  1, {target: 'self', effect: {stage: ['power', 1], chance: 100}});
mv('sunbathe',   'Sun Bathe',    'fire',  'knack', 0,  3, {target: 'self', effect: {heal: 0.25}});
mv('blazerush',  'Blaze Rush',   'fire',  'strike', 36, 5, {weight: 'heavy'});

// ---- our pets ----------------------------------------------------------------------------------------------------
// learn: [level, move]. The first two are known at level 1 (the first is the 0-Pep basic move).
const learn = (...ids) => ids.map((id, i) => [[1, 1, 4, 8, 11, 15][i], id]);
export const PET_BATTLE = {
  frog:     {types: ['water', 'fairy'],  base: {hp: 50, power: 40, guard: 40, spirit: 65, speed: 55}, learn: learn('ripple', 'lilybalm', 'bubblepop', 'glitterdust', 'tidesong', 'starpond')},
  raccoon:  {types: ['night'],           base: {hp: 50, power: 60, guard: 40, spirit: 45, speed: 55}, learn: learn('swipe', 'pilfer', 'hiss', 'nightsnack', 'embertoss', 'moonpounce')},
  hedgehog: {types: ['leaf', 'ground'],  base: {hp: 55, power: 55, guard: 65, spirit: 40, speed: 35}, learn: learn('quillpoke', 'curlup', 'thornroll', 'digjab', 'quillspray', 'mossyslam')},
  snail:    {types: ['water', 'stone'],  base: {hp: 70, power: 35, guard: 80, spirit: 50, speed: 15}, learn: learn('shellbump', 'shellward', 'slimetrail', 'mudwall', 'mosspress', 'rockroll')},
  mole:     {types: ['ground'],          base: {hp: 60, power: 75, guard: 50, spirit: 35, speed: 30}, learn: learn('scratch', 'clawdig', 'boulder', 'tremor', 'burrowbonk', 'rootyank')},
  beetle:   {types: ['bug', 'steel'],    base: {hp: 60, power: 70, guard: 65, spirit: 30, speed: 25}, learn: learn('hornpoke', 'shellplate', 'steelhorn', 'pindown', 'leafcutter', 'crashcharge')},
  sparrow:  {types: ['sky', 'fairy'],    base: {hp: 45, power: 45, guard: 35, spirit: 55, speed: 70}, learn: learn('wingtap', 'songbalm', 'gustcut', 'sunbeam', 'tailwind', 'skydive')},
  salamander: {types: ['fire', 'ground'], base: {hp: 60, power: 65, guard: 45, spirit: 30, speed: 50}, learn: learn('tailflick', 'emberclaw', 'mudslap', 'warmup', 'sunbathe', 'blazerush')},
};
// the moves a pet of this kind and level knows by default: the last 4 learned, with a 0-Pep move always kept
export function movesAt(kind, level) {
  const known = PET_BATTLE[kind].learn.filter(([l]) => l <= level).map(([, id]) => id);
  const out = known.slice(-4);
  if (!out.some(id => MOVES[id].pep === 0)) out[0] = known[0];
  return out;
}

// ---- creatures ---------------------------------------------------------------------------------------------------
// base: hp/power/guard/spirit/speed. pips: shield pips. ai: rules in order; a rule with `first` that matches is chosen at once,
// else a weighted pick among matching rules. if: hpBelow, hpAbove (own HP share), everyNth (this is the Nth turn, N, 2N...),
// fromTurn, allyHpBelow (some friend, self included), noBuff (stat id: own stage of it is 0 or less).
// target: 'random' | 'lowest' (lowest HP share) | 'best' (hits hardest). gimmick: regrow {pips, every, unless: status} | wave {every, move} | heat {max, move}.
// xp: reward per foe at level 6 (scales with level). acorns: run currency drop.
export const CREATURES = {
  puffcap:   {name: 'Puffcap',   route: 'mossy', types: ['leaf', 'fairy'],  base: {hp: 79, power: 29, guard: 39, spirit: 54, speed: 39}, pips: 2,
              moves: ['puffbump', 'sporepuff', 'glowdust'], xp: 7, acorns: 3,
              ai: {target: 'random', rules: [{move: 'glowdust', w: 5, if: {allyHpBelow: 0.6}}, {move: 'sporepuff', w: 3}, {move: 'puffbump', w: 3}]}},
  thornet:   {name: 'Thornet',   route: 'mossy', types: ['bug', 'leaf'],    base: {hp: 64, power: 54, guard: 29, spirit: 29, speed: 64}, pips: 2,
              moves: ['thornjab', 'stinger', 'buzzup'], xp: 7, acorns: 3,
              ai: {target: 'lowest', rules: [{move: 'buzzup', w: 4, if: {noBuff: 'speed', fromTurn: 1, hpAbove: 0.5}}, {move: 'stinger', w: 4}, {move: 'thornjab', w: 2}]}},
  pebblit:   {name: 'Pebblit',   route: 'mossy', types: ['stone'],          base: {hp: 92, power: 52, guard: 82, spirit: 16, speed: 20}, pips: 3,
              moves: ['pebbletoss', 'hunker', 'rockdrop'], xp: 8, acorns: 4,
              ai: {target: 'random', rules: [{move: 'rockdrop', w: 1, first: true, if: {everyNth: 3}}, {move: 'hunker', w: 2, if: {noBuff: 'guard'}}, {move: 'pebbletoss', w: 3}]}},
  dustmouse: {name: 'Dustmouse', route: 'mossy', types: ['ground'],         base: {hp: 64, power: 49, guard: 29, spirit: 39, speed: 59}, pips: 2,
              moves: ['dustdash', 'sandtoss', 'nibble'], xp: 6, acorns: 3,
              ai: {target: 'random', rules: [{move: 'sandtoss', w: 3}, {move: 'nibble', w: 3}, {move: 'dustdash', w: 2}]}},
  glimmoth:  {name: 'Glimmoth',  route: 'mossy', types: ['bug', 'fairy'],   base: {hp: 64, power: 24, guard: 29, spirit: 64, speed: 59}, pips: 2,
              moves: ['flutter', 'lulldust', 'glowflash'], xp: 8, acorns: 4,
              ai: {target: 'random', rules: [{move: 'lulldust', w: 3}, {move: 'glowflash', w: 3}, {move: 'flutter', w: 2}]}},
  sprigling: {name: 'Sprigling', route: 'mossy', types: ['leaf'],           base: {hp: 84, power: 39, guard: 44, spirit: 44, speed: 29}, pips: 3,
              moves: ['vinetap', 'sproutmend', 'leafwhip'], xp: 7, acorns: 3,
              ai: {target: 'random', rules: [{move: 'sproutmend', w: 3, if: {hpBelow: 0.45}}, {move: 'leafwhip', w: 3}, {move: 'vinetap', w: 3}]}},
  snapvine:  {name: 'Snapvine',  route: 'mossy', types: ['leaf'],           base: {hp: 79, power: 59, guard: 49, spirit: 24, speed: 24}, pips: 3,
              moves: ['snaplash', 'chompdown', 'bigchomp'], xp: 9, acorns: 4,
              ai: {target: 'best', rules: [{move: 'bigchomp', w: 1, first: true, if: {everyNth: 3}}, {move: 'chompdown', w: 3}, {move: 'snaplash', w: 2}]}},
  dewdrop:   {name: 'Dewdrop',   route: 'mossy', types: ['water', 'bug'],   base: {hp: 69, power: 34, guard: 34, spirit: 49, speed: 54}, pips: 2,
              moves: ['skate', 'splash', 'waterjab'], xp: 7, acorns: 3,
              ai: {target: 'random', rules: [{move: 'splash', w: 3}, {move: 'waterjab', w: 3}, {move: 'skate', w: 2}]}},
  acornut:   {name: 'Acornut',   route: 'mossy', types: ['leaf', 'steel'],  base: {hp: 74, power: 54, guard: 64, spirit: 29, speed: 29}, pips: 4,
              moves: ['acorntoss', 'helmcharge', 'brace'], xp: 10, acorns: 5,
              ai: {target: 'random', rules: [{move: 'brace', w: 3, if: {noBuff: 'guard', fromTurn: 1}}, {move: 'helmcharge', w: 3}, {move: 'acorntoss', w: 3}]}},
  crowlet:   {name: 'Crowlet',   route: 'mossy', types: ['sky', 'night'],   base: {hp: 69, power: 54, guard: 34, spirit: 34, speed: 64}, pips: 3,
              moves: ['peck', 'divepeck', 'caw'], xp: 10, acorns: 5,
              ai: {target: 'lowest', rules: [{move: 'caw', w: 4, if: {noBuff: 'speed', fromTurn: 1, hpAbove: 0.4}}, {move: 'divepeck', w: 1, first: true, if: {everyNth: 3}}, {move: 'peck', w: 3}]}},
  // the Keeper of Mossy Hollow: a big tortoise. Regrows 2 shield pips every 3rd turn unless Burned; a big hit every 3rd turn.
  mossback:  {name: 'Old Mossback', route: 'mossy', boss: true, types: ['leaf', 'stone'], base: {hp: 140, power: 80, guard: 95, spirit: 65, speed: 25}, pips: 6,
              moves: ['mossstomp', 'shellslam', 'sporedrift', 'mossmend', 'vinelash'], xp: 60, acorns: 40,
              gimmick: {regrow: {pips: 2, every: 3, unless: 'burn'}},
              ai: {target: 'random', rules: [{move: 'shellslam', w: 1, first: true, if: {everyNth: 3}}, {move: 'mossmend', w: 4, if: {hpBelow: 0.4}}, {move: 'sporedrift', w: 2}, {move: 'vinelash', w: 3}, {move: 'mossstomp', w: 2}]}},
  // Route 2: Tidepool Rise
  shellbit: {name: 'Shellbit', route: 'tidepool', types: ['water', 'stone'], base: {hp: 70, power: 45, guard: 70, spirit: 30, speed: 35}, pips: 3,
              moves: ['shellpinch', 'hunker', 'bubblejet'], xp: 8, acorns: 4,
              ai: {target: 'random', rules: [{move: 'hunker', w: 2, if: {noBuff: 'guard'}}, {move: 'bubblejet', w: 3}, {move: 'shellpinch', w: 3}]}},
  puddlefin: {name: 'Puddlefin', route: 'tidepool', types: ['water'], base: {hp: 60, power: 40, guard: 35, spirit: 55, speed: 60}, pips: 2,
              moves: ['skate', 'splash', 'riptide'], xp: 7, acorns: 3,
              ai: {target: 'random', rules: [{move: 'riptide', w: 1, first: true, if: {everyNth: 3}}, {move: 'splash', w: 3}, {move: 'skate', w: 2}]}},
  barnaclump: {name: 'Barnaclump', route: 'tidepool', types: ['stone', 'water'], base: {hp: 85, power: 45, guard: 85, spirit: 20, speed: 15}, pips: 4,
              moves: ['barnaclebump', 'hunker', 'clampdown'], xp: 10, acorns: 5,
              ai: {target: 'random', rules: [{move: 'clampdown', w: 1, first: true, if: {everyNth: 3}}, {move: 'hunker', w: 2, if: {noBuff: 'guard'}}, {move: 'barnaclebump', w: 3}]}},
  geodette: {name: 'Geodette', route: 'tidepool', types: ['stone'], base: {hp: 70, power: 60, guard: 75, spirit: 25, speed: 20}, pips: 3,
              moves: ['crystaljab', 'hunker', 'geodesmash'], xp: 9, acorns: 4,
              ai: {target: 'best', rules: [{move: 'geodesmash', w: 1, first: true, if: {everyNth: 3}}, {move: 'hunker', w: 2, if: {noBuff: 'guard', fromTurn: 1}}, {move: 'crystaljab', w: 3}]}},
  kelpkin: {name: 'Kelpkin', route: 'tidepool', types: ['water', 'leaf'], base: {hp: 75, power: 30, guard: 45, spirit: 60, speed: 40}, pips: 3,
              moves: ['kelpflick', 'sproutmend', 'kelpwrap'], xp: 8, acorns: 3,
              ai: {target: 'random', rules: [{move: 'sproutmend', w: 3, if: {hpBelow: 0.5}}, {move: 'kelpwrap', w: 3}, {move: 'kelpflick', w: 3}]}},
  pufferpod: {name: 'Pufferpod', route: 'tidepool', types: ['water'], base: {hp: 70, power: 55, guard: 40, spirit: 35, speed: 50}, pips: 2,
              moves: ['puffjab', 'spinevolley', 'inflate'], xp: 8, acorns: 3,
              ai: {target: 'lowest', rules: [{move: 'inflate', w: 2, if: {noBuff: 'guard', fromTurn: 1}}, {move: 'spinevolley', w: 4}, {move: 'puffjab', w: 2}]}},
  skipstone: {name: 'Skipstone', route: 'tidepool', types: ['stone', 'sky'], base: {hp: 55, power: 55, guard: 40, spirit: 30, speed: 70}, pips: 2,
              moves: ['skipjab', 'stoneskip', 'divepeck'], xp: 9, acorns: 4,
              ai: {target: 'lowest', rules: [{move: 'divepeck', w: 1, first: true, if: {everyNth: 3}}, {move: 'stoneskip', w: 3}, {move: 'skipjab', w: 2}]}},
  coralcap: {name: 'Coralcap', route: 'tidepool', types: ['stone', 'fairy'], base: {hp: 65, power: 30, guard: 60, spirit: 60, speed: 35}, pips: 3,
              moves: ['sparklepop', 'glowdust', 'reefburst'], xp: 10, acorns: 5,
              ai: {target: 'random', rules: [{move: 'glowdust', w: 5, if: {allyHpBelow: 0.6}}, {move: 'reefburst', w: 3}, {move: 'sparklepop', w: 3}]}},
  // Route 3: Ember Ridge
  emberling: {name: 'Emberling', route: 'ember', types: ['fire'], base: {hp: 55, power: 45, guard: 30, spirit: 60, speed: 60}, pips: 2,
              moves: ['sparkflick', 'embertoss', 'flareup'], xp: 9, acorns: 4,
              ai: {target: 'random', rules: [{move: 'flareup', w: 3, if: {noBuff: 'spirit', fromTurn: 1, hpAbove: 0.5}}, {move: 'embertoss', w: 4}, {move: 'sparkflick', w: 2}]}},
  cinderhog: {name: 'Cinderhog', route: 'ember', types: ['fire', 'ground'], base: {hp: 80, power: 65, guard: 55, spirit: 20, speed: 30}, pips: 3,
              moves: ['snoutbump', 'cindercharge', 'stoke'], xp: 10, acorns: 4,
              ai: {target: 'random', rules: [{move: 'cindercharge', w: 1, first: true, if: {everyNth: 3}}, {move: 'stoke', w: 3, if: {noBuff: 'power', fromTurn: 1}}, {move: 'snoutbump', w: 3}]}},
  ashworm: {name: 'Ashworm', route: 'ember', types: ['ground'], base: {hp: 75, power: 50, guard: 50, spirit: 30, speed: 45}, pips: 3,
              moves: ['ashnip', 'sandtoss', 'wormslam'], xp: 9, acorns: 4,
              ai: {target: 'random', rules: [{move: 'wormslam', w: 1, first: true, if: {everyNth: 3}}, {move: 'sandtoss', w: 3}, {move: 'ashnip', w: 2}]}},
  kilnbat: {name: 'Kilnbat', route: 'ember', types: ['fire', 'sky'], base: {hp: 55, power: 55, guard: 30, spirit: 40, speed: 70}, pips: 2,
              moves: ['flitbite', 'emberwing', 'sootcloud'], xp: 9, acorns: 4,
              ai: {target: 'lowest', rules: [{move: 'sootcloud', w: 3, if: {fromTurn: 2, everyNth: 2}}, {move: 'emberwing', w: 4}, {move: 'flitbite', w: 2}]}},
  magmite: {name: 'Magmite', route: 'ember', types: ['fire', 'stone'], base: {hp: 80, power: 70, guard: 70, spirit: 20, speed: 10}, pips: 4,
              moves: ['magmapunch', 'slagbump', 'moltenslam'], xp: 11, acorns: 5,
              ai: {target: 'random', rules: [{move: 'moltenslam', w: 1, first: true, if: {everyNth: 3}}, {move: 'slagbump', w: 3}, {move: 'magmapunch', w: 2}]}},
  dunebug: {name: 'Dunebug', route: 'ember', types: ['ground', 'bug'], base: {hp: 60, power: 55, guard: 45, spirit: 35, speed: 55}, pips: 2,
              moves: ['sandjab', 'stinger', 'buzzup'], xp: 9, acorns: 4,
              ai: {target: 'lowest', rules: [{move: 'buzzup', w: 3, if: {noBuff: 'speed', fromTurn: 1, hpAbove: 0.5}}, {move: 'stinger', w: 4}, {move: 'sandjab', w: 2}]}},
  scorchroot: {name: 'Scorchroot', route: 'ember', types: ['fire', 'leaf'], base: {hp: 75, power: 30, guard: 45, spirit: 65, speed: 35}, pips: 3,
              moves: ['singevine', 'sproutmend', 'cinderbloom'], xp: 10, acorns: 4,
              ai: {target: 'random', rules: [{move: 'sproutmend', w: 3, if: {hpBelow: 0.45}}, {move: 'cinderbloom', w: 3}, {move: 'singevine', w: 3}]}},
  flintkit: {name: 'Flintkit', route: 'ember', types: ['ground', 'fire'], base: {hp: 55, power: 60, guard: 35, spirit: 50, speed: 50}, pips: 2,
              moves: ['flintnip', 'sparkdash', 'rubblepounce'], xp: 9, acorns: 4,
              ai: {target: 'best', rules: [{move: 'rubblepounce', w: 1, first: true, if: {everyNth: 3}}, {move: 'sparkdash', w: 3}, {move: 'flintnip', w: 2}]}},
  // Keeper of Tidepool Rise: a giant clam. Gimmick wave: its forced move every 4th turn soaks the whole party (shown as its intent a turn early).
  tideclam:  {name: 'Tideclam', route: 'tidepool', boss: true, types: ['water', 'stone'], base: {hp: 150, power: 85, guard: 100, spirit: 85, speed: 25}, pips: 6,
              moves: ['clamsnap', 'tidalwash', 'pearlbeam', 'brinemend'], xp: 75, acorns: 45,
              gimmick: {wave: {every: 4, move: 'tidalwash'}},
              ai: {target: 'random', rules: [{move: 'brinemend', w: 4, if: {hpBelow: 0.4}}, {move: 'pearlbeam', w: 2}, {move: 'clamsnap', w: 3}]}},
  // Keeper of Ember Ridge: a kiln made of slag. Gimmick heat: +1 heat every turn; at max heat its forced move hits the whole party and the heat
  // goes back to 0. A Break also resets the heat.
  kilngolem: {name: 'Kiln Golem', route: 'ember', boss: true, types: ['fire', 'ground'], base: {hp: 150, power: 90, guard: 90, spirit: 55, speed: 25}, pips: 6,
              moves: ['slagfist', 'embersmash', 'ashcloud', 'cinderburst'], xp: 90, acorns: 50,
              gimmick: {heat: {max: 5, move: 'cinderburst'}},
              ai: {target: 'random', rules: [{move: 'embersmash', w: 3}, {move: 'ashcloud', w: 2}, {move: 'slagfist', w: 3}]}},
};

// ---- routes (more come later) ------------------------------------------------------------------------------------
// wild: kinds with weights; size: wild group size range; levels: wild level range; keeper + level
export const ROUTES = {
  mossy: {name: 'Mossy Hollow', levels: [4, 8], size: [1, 3], keeper: 'mossback', keeperLevel: 12,
          wild: [['puffcap', 3], ['thornet', 3], ['pebblit', 2], ['dustmouse', 3], ['glimmoth', 2], ['sprigling', 3], ['snapvine', 2], ['dewdrop', 3], ['acornut', 1], ['crowlet', 1]]},
};
