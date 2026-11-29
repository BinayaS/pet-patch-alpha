// Battle data (Sky Routes, phase 1): types, chart, statuses, pet stats and moves, creatures, routes, held items.
// Pure data plus tiny helpers, no DOM. Content ids (types, moves, creatures, routes, held items) are saved: never rename.
// Design: claude_BATTLE_DESIGN.md. Engine: battle.js. Names come from lang/en/battle.json (t()) and are filled into the tables at load.
import {t} from './text.js';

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
  burn: {turns: 3, tick: 0.06, power: 0.75},                // -6% max HP per turn, Power -25%
  sting: {turns: 3, ticks: [0.03, 0.06, 0.09]},              // 3%, 6%, 9%
  sleep: {turns: 2, wakeOnHit: true},                        // skips turns; bosses 1 turn
  slow: {turns: 3, wait: 1.5},                              // waits 50% longer
  soak: {turns: 3, guard: 0.75, blocks: 'burn'},            // Guard -25%, cannot be Burned
  daze: {turns: 2, pep: 2},                                 // moves cost +2 Pep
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
  iron_shell: {guard: 1.15},
  wind_chime: {speed: 1.1},
  clover_pin: {pips2: true},
  fossil_charm: {survive: true},
  plum: {crop: 0.3},
  berry: {crop: 0.3},
};
for (const ty of TYPES) HELD['charm_' + ty] = {charm: ty};
for (const [id, h] of Object.entries(HELD)) h.name = h.charm ? t('battle.held.charm', {type: t(`battle.type.${h.charm}`)}) : t(`battle.held.${id}.name`);

// trait battle effects (section 9.4) are coded in battle.js by id: foodie social homebody playful tireless sunny nightowl greenpaw

// ---- moves -------------------------------------------------------------------------------------------------------
// kind 'strike' uses Power/Guard, 'knack' uses Spirit/Spirit. target: foe | foes | ally | allies | self.
// effect keys: status+chance, stage:[stat,n]+chance, self (effect lands on the user), heal (share of max HP), pep, ward:[share,turns],
//   cure, drain (share of damage healed to the user).  acc 100 unless set.
export const MOVES = {};
const mv = (id, type, kind, power, pep, o = {}) => { MOVES[id] = {id, name: t(`battle.move.${id}.name`), type, kind, power, pep, target: 'foe', weight: 'normal', hits: 1, acc: 100, effect: null, ...o}; };

// Frog (healer, caster)
mv('ripple', 'water', 'knack', 9, 0, {weight: 'quick'});
mv('lilybalm', 'fairy', 'knack', 0,  2, {target: 'ally', effect: {heal: 0.3}});
mv('bubblepop', 'water', 'knack', 13, 2, {effect: {status: 'soak', chance: 30}});
mv('glitterdust', 'fairy', 'knack', 13, 4, {target: 'foes'});
mv('tidesong', 'water', 'knack', 0,  5, {target: 'allies', effect: {heal: 0.2}});
mv('starpond', 'fairy', 'knack', 23, 5, {weight: 'heavy', acc: 90});
// Raccoon (fast trickster)
mv('swipe', 'night', 'strike', 11, 0, {weight: 'quick'});
mv('pilfer', 'night', 'strike', 16, 2, {effect: {stage: ['guard', -1], chance: 60}});
mv('hiss', 'night', 'knack', 0,  2, {target: 'foes', effect: {stage: ['power', -1], chance: 100}});
mv('nightsnack', 'night', 'strike', 18, 3, {effect: {drain: 0.4}});
mv('embertoss', 'fire',  'knack', 18, 3, {effect: {status: 'burn', chance: 25}});
mv('moonpounce', 'night', 'strike', 26, 5, {weight: 'heavy'});
// Hedgehog (spiky counter-hitter)
mv('quillpoke', 'leaf',  'strike', 11, 0, {weight: 'quick'});
mv('curlup', 'leaf',  'knack', 0,  1, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('thornroll', 'leaf',  'strike', 11, 3, {hits: 2});
mv('digjab', 'ground', 'strike', 18, 3);
mv('quillspray', 'leaf',  'strike', 8, 4, {hits: 3});
mv('mossyslam', 'leaf',  'strike', 26, 5, {weight: 'heavy'});
// Snail (slow tank, shields allies)
mv('shellbump', 'stone', 'strike', 42, 0);
mv('shellward', 'stone', 'knack', 0,  3, {target: 'ally', effect: {ward: [0.3, 2]}});
mv('slimetrail', 'water', 'knack', 51, 2, {effect: {status: 'slow', chance: 70}});
mv('mudwall', 'stone', 'knack', 0,  4, {target: 'allies', effect: {ward: [0.2, 2]}});
mv('mosspress', 'leaf',  'strike', 63, 3, {weight: 'heavy'});
mv('rockroll', 'stone', 'strike', 84, 5, {weight: 'heavy'});
// Mole (heavy hitter)
mv('scratch', 'ground', 'strike', 19, 0, {weight: 'quick'});
mv('clawdig', 'ground', 'strike', 31, 3);
mv('boulder', 'stone', 'strike', 34, 3, {weight: 'heavy'});
mv('tremor', 'ground', 'strike', 27, 4, {target: 'foes'});
mv('burrowbonk', 'ground', 'strike', 49, 5, {weight: 'heavy', acc: 90});
mv('rootyank', 'leaf',  'strike', 27, 2, {effect: {status: 'daze', chance: 40}});
// Beetle (armoured bruiser)
mv('hornpoke', 'bug',   'strike', 9, 0);
mv('shellplate', 'steel', 'knack', 0,  1, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('steelhorn', 'steel', 'strike', 12, 3);
mv('pindown', 'bug',   'strike', 11, 2, {effect: {stage: ['speed', -1], chance: 100}});
mv('leafcutter', 'leaf',  'strike', 12, 3);
mv('crashcharge', 'steel', 'strike', 18, 5, {weight: 'heavy'});

// Route 1 creatures' moves
mv('puffbump', 'leaf',  'strike', 17, 0);
mv('sporepuff', 'leaf',  'knack', 18, 3, {effect: {status: 'sleep', chance: 30}});
mv('glowdust', 'fairy', 'knack', 0,  3, {target: 'ally', effect: {heal: 0.2}});
mv('thornjab', 'leaf',  'strike', 11, 0, {weight: 'quick'});
mv('stinger', 'bug',   'strike', 16, 2, {effect: {status: 'sting', chance: 40}});
mv('buzzup', 'bug',   'knack', 0,  1, {target: 'self', effect: {stage: ['speed', 1], chance: 100}});
mv('pebbletoss', 'stone', 'strike', 43, 0);
mv('hunker', 'stone', 'knack', 0,  2, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('rockdrop', 'stone', 'strike', 104, 4, {weight: 'heavy'});
mv('dustdash', 'ground', 'strike', 20, 0, {weight: 'quick'});
mv('sandtoss', 'ground', 'knack', 20, 2, {effect: {status: 'daze', chance: 50}});
mv('nibble', 'ground', 'strike', 25, 2);
mv('flutter', 'bug',   'knack', 14, 0, {weight: 'quick'});
mv('lulldust', 'bug',   'knack', 0,  3, {effect: {status: 'sleep', chance: 45}});
mv('glowflash', 'fairy', 'knack', 15, 3, {target: 'foes'});
mv('vinetap', 'leaf',  'strike', 22, 0);
mv('sproutmend', 'leaf',  'knack', 0,  3, {target: 'self', effect: {heal: 0.2}});
mv('leafwhip', 'leaf',  'strike', 36, 2);
mv('snaplash', 'leaf',  'strike', 19, 0);
mv('chompdown', 'leaf',  'strike', 30, 2);
mv('bigchomp', 'leaf',  'strike', 48, 4, {weight: 'heavy'});
mv('skate', 'water', 'knack', 11, 0, {weight: 'quick'});
mv('splash', 'water', 'knack', 15, 2, {effect: {status: 'soak', chance: 40}});
mv('waterjab', 'bug',   'strike', 18, 2);
mv('acorntoss', 'leaf',  'strike', 22, 0);
mv('helmcharge', 'steel', 'strike', 41, 3, {weight: 'heavy'});
mv('brace', 'steel', 'knack', 0,  2, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('peck', 'sky',   'strike', 15, 0, {weight: 'quick'});
mv('divepeck', 'sky',   'strike', 33, 4, {weight: 'heavy'});
mv('caw', 'night', 'knack', 0,  2, {target: 'foes', effect: {stage: ['power', -1], chance: 100}});
// Old Mossback (Keeper)
mv('mossstomp', 'stone', 'strike', 23, 0);
mv('shellslam', 'stone', 'strike', 30, 4, {target: 'foes', weight: 'heavy'});
mv('sporedrift', 'leaf',  'knack', 19, 3, {target: 'foes', effect: {status: 'sleep', chance: 25}});
mv('mossmend', 'leaf',  'knack', 0,  3, {target: 'self', effect: {heal: 0.15}});
mv('vinelash', 'leaf',  'strike', 26, 2);

// Route 2 (Tidepool Rise) creatures' moves
mv('shellpinch', 'stone', 'strike', 14, 0);
mv('bubblejet', 'water', 'knack', 28, 2, {effect: {status: 'soak', chance: 30}});
mv('riptide', 'water', 'knack', 26, 4, {weight: 'heavy'});
mv('barnaclebump', 'stone', 'strike', 15, 0);
mv('clampdown', 'stone', 'strike', 40, 4, {weight: 'heavy'});
mv('crystaljab', 'stone', 'strike', 12, 0);
mv('geodesmash', 'stone', 'strike', 33, 4, {weight: 'heavy'});
mv('kelpflick', 'leaf',  'knack', 11, 0);
mv('kelpwrap', 'water', 'knack', 17, 3, {effect: {status: 'slow', chance: 50}});
mv('puffjab', 'water', 'strike', 12, 0);
mv('spinevolley', 'water', 'strike', 7, 3, {hits: 3});
mv('inflate', 'water', 'knack', 0,  2, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('skipjab', 'sky',   'strike', 12, 0, {weight: 'quick'});
mv('stoneskip', 'stone', 'strike', 9,  2, {hits: 2});
mv('sparklepop', 'fairy', 'knack', 11, 0);
mv('reefburst', 'stone', 'knack', 15, 4, {target: 'foes'});
// Tideclam (Keeper): its forced move every 4th turn soaks the whole party
mv('clamsnap', 'stone', 'strike', 22, 0);
mv('tidalwash', 'water', 'knack', 15, 3, {target: 'foes', effect: {status: 'soak', chance: 100}});
mv('pearlbeam', 'water', 'knack', 36, 4, {weight: 'heavy'});
mv('brinemend', 'water', 'knack', 0,  3, {target: 'self', effect: {heal: 0.15}});
// Route 3 (Ember Ridge) creatures' moves
mv('sparkflick', 'fire',  'knack', 10, 0, {weight: 'quick'});
mv('flareup', 'fire',  'knack', 0,  1, {target: 'self', effect: {stage: ['spirit', 1], chance: 100}});
mv('snoutbump', 'ground', 'strike', 11, 0);
mv('cindercharge', 'fire', 'strike', 28, 4, {weight: 'heavy'});
mv('stoke', 'fire',  'knack', 0,  1, {target: 'self', effect: {stage: ['power', 1], chance: 100}});
mv('ashnip', 'ground', 'strike', 13, 0);
mv('wormslam', 'ground', 'strike', 28, 3, {weight: 'heavy'});
mv('flitbite', 'sky',   'strike', 10, 0, {weight: 'quick'});
mv('emberwing', 'fire',  'strike', 17, 2);
mv('sootcloud', 'sky',   'knack', 0,  3, {target: 'foes', effect: {stage: ['speed', -1], chance: 100}});
mv('magmapunch', 'stone', 'strike', 11, 0);
mv('slagbump', 'fire',  'strike', 17, 2, {effect: {status: 'burn', chance: 30}});
mv('moltenslam', 'fire',  'strike', 30, 4, {weight: 'heavy'});
mv('sandjab', 'ground', 'strike', 11, 0, {weight: 'quick'});
mv('singevine', 'leaf',  'knack', 11, 0);
mv('cinderbloom', 'fire', 'knack', 15, 4, {target: 'foes', effect: {status: 'burn', chance: 20}});
mv('flintnip', 'ground', 'strike', 11, 0, {weight: 'quick'});
mv('sparkdash', 'fire',  'strike', 17, 2);
mv('rubblepounce', 'ground', 'strike', 28, 4, {weight: 'heavy'});
// Kiln Golem (Keeper): builds heat; its forced move at full heat hits the whole party
mv('slagfist', 'ground', 'strike', 20, 0);
mv('embersmash', 'fire',  'strike', 26, 3);
mv('ashcloud', 'ground', 'knack', 10, 3, {target: 'foes', effect: {status: 'daze', chance: 50}});
mv('cinderburst', 'fire', 'strike', 24, 3, {target: 'foes', weight: 'heavy'});
// Route 4 (Cloudtop) creatures' moves
mv('woolwisp', 'sky',   'knack', 11, 0, {weight: 'quick'});
mv('staticpuff', 'sky',   'knack', 16, 2, {effect: {status: 'daze', chance: 40}});
mv('cloudslam', 'sky',   'strike', 56, 4, {weight: 'heavy'});
mv('glidejab', 'sky',   'strike', 11, 0, {weight: 'quick'});
mv('diveslash', 'sky',   'strike', 16, 2);
mv('updraft', 'sky',   'knack', 0,  1, {target: 'self', effect: {stage: ['speed', 1], chance: 100}});
mv('pixiebolt', 'fairy', 'knack', 8,  0, {weight: 'quick'});
mv('glitterjinx', 'fairy', 'knack', 11, 2, {effect: {status: 'daze', chance: 35}});
mv('wishlight', 'fairy', 'knack', 0,  3, {target: 'ally', effect: {heal: 0.25}});
mv('foxnip', 'fairy', 'strike', 10, 0);
mv('starlash', 'fairy', 'strike', 15, 2, {effect: {stage: ['guard', -1], chance: 40}});
mv('cometdash', 'fairy', 'strike', 28, 4, {weight: 'heavy'});
mv('breezetap', 'sky',   'knack', 9,  0, {weight: 'quick'});
mv('gustspin', 'sky',   'knack', 13, 2, {effect: {status: 'slow', chance: 40}});
mv('cyclone', 'sky',   'knack', 10, 4, {target: 'foes'});
mv('wingbuff', 'sky',   'strike', 12, 0);
mv('halobeam', 'fairy', 'knack', 19, 3);
mv('preen', 'fairy', 'knack', 0,  2, {target: 'self', effect: {ward: [0.3, 2]}});
// Cloud Whale (Keeper): its wind rises
mv('cloudslap', 'sky',   'strike', 24, 0);
mv('twinkle', 'fairy', 'knack', 19, 2);
mv('galeburst', 'sky',   'knack', 16, 4, {target: 'foes', weight: 'heavy'});
mv('rainmend', 'fairy', 'knack', 0,  3, {target: 'self', effect: {heal: 0.15}});
// Route 5 (Old Foundry) creatures' moves
mv('cogbite', 'steel', 'strike', 11, 0);
mv('sprocket', 'steel', 'strike', 16, 2, {effect: {stage: ['guard', -1], chance: 40}});
mv('overclock', 'steel', 'knack', 0,  1, {target: 'self', effect: {stage: ['speed', 1], chance: 100}});
mv('clawclip', 'stone', 'strike', 11, 0);
mv('plateup', 'steel', 'knack', 0,  2, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('pincerpress', 'stone', 'strike', 30, 4, {weight: 'heavy'});
mv('chipchip', 'steel', 'strike', 9,  0, {weight: 'quick'});
mv('hammerpeck', 'sky',   'strike', 14, 2);
mv('drillbeak', 'steel', 'strike', 26, 4, {weight: 'heavy'});
mv('thudbump', 'stone', 'strike', 11, 0);
mv('anvilfall', 'steel', 'strike', 31, 4, {weight: 'heavy'});
mv('zapnip', 'steel', 'knack', 10, 0, {weight: 'quick'});
mv('stingspark', 'bug',   'knack', 15, 2, {effect: {status: 'sting', chance: 40}});
mv('shortout', 'steel', 'knack', 11, 4, {target: 'foes', effect: {status: 'daze', chance: 30}});
// Old Ironclad (Keeper): its forced move every 3rd turn plates it in iron (half damage) until a Break
mv('hammerfist', 'steel', 'strike', 19, 0);
mv('quakestomp', 'stone', 'strike', 21, 2);
mv('flangeslam', 'steel', 'strike', 14, 4, {target: 'foes', weight: 'heavy'});
mv('temper', 'steel', 'knack', 0,  0, {target: 'self', effect: {ward: [0.5, 2]}});
// Route 6 (Fairy Ring) creatures' moves
mv('puffseed', 'leaf',  'knack', 8,  0, {weight: 'quick'});
mv('sleepseed', 'leaf',  'knack', 11, 2, {effect: {status: 'sleep', chance: 30}});
mv('driftsong', 'fairy', 'knack', 0,  3, {target: 'ally', effect: {heal: 0.25}});
mv('needlejab', 'leaf',  'strike', 9,  0, {weight: 'quick'});
mv('thistlespin', 'leaf', 'strike', 7,  3, {hits: 3});
mv('prickguard', 'leaf',  'knack', 0,  1, {target: 'self', effect: {stage: ['guard', 1], chance: 100}});
mv('hoofbump', 'fairy', 'strike', 15, 0);
mv('antlerglow', 'fairy', 'knack', 16, 2, {effect: {status: 'daze', chance: 30}});
mv('blossomheal', 'leaf', 'knack', 0,  3, {target: 'ally', effect: {heal: 0.25}});
mv('flicker', 'fairy', 'knack', 11, 0, {weight: 'quick'});
mv('dewprism', 'fairy', 'knack', 12, 3, {target: 'foes'});
mv('hopjab', 'leaf',  'strike', 11, 0, {weight: 'quick'});
mv('fourleaf', 'leaf',  'knack', 0,  1, {target: 'self', effect: {stage: ['power', 1], chance: 100}});
mv('clovercrash', 'leaf', 'strike', 28, 4, {weight: 'heavy'});
// Ring Queen (Keeper): every 3rd turn her glamour changes her types
mv('glamourbolt', 'fairy', 'knack', 18, 0);
mv('sporebloom', 'leaf',  'knack', 15, 3, {target: 'foes', effect: {status: 'sleep', chance: 25}});
mv('stonecurse', 'stone', 'knack', 20, 2);
mv('queensong', 'fairy', 'knack', 0,  3, {target: 'self', effect: {heal: 0.15}});
// Route 7 (Nightwood) creatures' moves
mv('dustflap', 'bug',   'knack', 9,  0, {weight: 'quick'});
mv('dreamdust', 'night', 'knack', 12, 2, {effect: {status: 'sleep', chance: 35}});
mv('duskwave', 'night', 'knack', 10, 4, {target: 'foes', effect: {stage: ['power', -1], chance: 60}});
mv('shadowbite', 'night', 'strike', 9,  0, {weight: 'quick'});
mv('howl', 'night', 'knack', 0,  2, {target: 'foes', effect: {stage: ['power', -1], chance: 100}});
mv('pounce', 'night', 'strike', 24, 4, {weight: 'heavy'});
mv('webjab', 'bug',   'strike', 11, 0);
mv('stitchbite', 'bug',   'strike', 16, 2, {effect: {status: 'sting', chance: 40}});
mv('webtrap', 'bug',   'knack', 18, 3, {effect: {status: 'slow', chance: 60}});
mv('talonsnap', 'sky',   'strike', 12, 0);
mv('hush', 'night', 'knack', 0,  3, {target: 'foes', effect: {status: 'daze', chance: 60}});
mv('nightdive', 'night', 'strike', 27, 4, {weight: 'heavy'});
mv('chewjab', 'bug',   'strike', 17, 0);
mv('glowpulse', 'bug',   'knack', 0,  3, {target: 'ally', effect: {heal: 0.25}});
mv('wriggleslam', 'bug',  'strike', 48, 4, {weight: 'heavy'});
// Moonweaver (Keeper): its forced move every 3rd turn hangs a moon mirror that throws back the next Strike
mv('fangjab', 'bug',   'strike', 20, 0);
mv('silkwhip', 'bug',   'strike', 24, 2, {effect: {status: 'sting', chance: 35}});
mv('moonbeam', 'night', 'knack', 20, 3);
mv('webstorm', 'bug',   'knack', 16, 4, {target: 'foes', weight: 'heavy', effect: {status: 'slow', chance: 40}});
mv('moonveil', 'night', 'knack', 0,  0, {target: 'self', effect: {mirror: 2}});
// Route 8 (Deep Burrow) creatures' moves
mv('gnash', 'ground', 'strike', 10, 0);
mv('gulp', 'ground', 'strike', 14, 2, {effect: {drain: 0.4}});
mv('maulbite', 'ground', 'strike', 28, 4, {weight: 'heavy'});
mv('scuttlebite', 'bug',  'strike', 10, 0, {weight: 'quick'});
mv('centistab', 'bug',   'strike', 15, 2, {effect: {status: 'sting', chance: 50}});
mv('tunnelrush', 'ground', 'strike', 27, 4, {weight: 'heavy'});
mv('clodjab', 'ground', 'strike', 10, 0);
mv('blindclaw', 'night', 'strike', 14, 2, {effect: {status: 'daze', chance: 40}});
mv('quakeroll', 'ground', 'strike', 12, 4, {target: 'foes'});
mv('creep', 'night', 'knack', 8,  0, {weight: 'quick'});
mv('rootsnare', 'leaf',  'knack', 11, 2, {effect: {status: 'slow', chance: 50}});
mv('siphon', 'night', 'knack', 12, 3, {effect: {drain: 0.4}});
mv('clickjab', 'sky',   'strike', 12, 0, {weight: 'quick'});
mv('echowave', 'night', 'knack', 9,  3, {target: 'foes', effect: {status: 'daze', chance: 50}});
mv('sonicdive', 'night', 'strike', 33, 4, {weight: 'heavy'});
// Rootmaw (Keeper): every 5th turn it erupts, after a dug-in turn (cannot be hit), under the whole party
mv('mawsnap', 'ground', 'strike', 19, 0);
mv('rootlash', 'night', 'strike', 22, 2);
mv('burrowdive', 'ground', 'knack', 0,  0, {target: 'self', effect: {hide: true}});
mv('erupt', 'ground', 'strike', 20, 0, {target: 'foes', weight: 'heavy'});
// the Sky and Fire egg pets
mv('wingtap', 'sky',   'strike', 14, 0, {weight: 'quick'});
mv('songbalm', 'fairy', 'knack', 0,  2, {target: 'ally', effect: {heal: 0.25}});
mv('gustcut', 'sky',   'knack', 14, 3, {target: 'foes'});
mv('sunbeam', 'fairy', 'knack', 20, 3, {effect: {status: 'daze', chance: 40}});
mv('tailwind', 'sky',   'knack', 0,  4, {target: 'allies', effect: {stage: ['speed', 1], chance: 100}});
mv('skydive', 'sky',   'strike', 30, 5, {weight: 'heavy'});
mv('tailflick', 'ground', 'strike', 15, 0, {weight: 'quick'});
mv('emberclaw', 'fire',  'strike', 17, 2, {effect: {status: 'burn', chance: 25}});
mv('mudslap', 'ground', 'strike', 20, 3);
mv('warmup', 'fire',  'knack', 0,  1, {target: 'self', effect: {stage: ['power', 1], chance: 100}});
mv('sunbathe', 'fire',  'knack', 0,  3, {target: 'self', effect: {heal: 0.25}});
mv('blazerush', 'fire',  'strike', 36, 5, {weight: 'heavy'});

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
// target: 'random' | 'lowest' (lowest HP share) | 'best' (hits hardest). gimmick: regrow {pips, every, unless: status} | wave {every, move} | heat {max, move} | rise {stat, every, max} | shift {every, forms} | dig {every, hide, move}. (A wave move may set a Ward or a Mirror.)
// xp: reward per foe at level 6 (scales with level). acorns: run currency drop.
export const CREATURES = {
  puffcap: {route: 'mossy', types: ['leaf', 'fairy'],  base: {hp: 79, power: 29, guard: 39, spirit: 54, speed: 39}, pips: 2,
              moves: ['puffbump', 'sporepuff', 'glowdust'], xp: 7, acorns: 3,
              ai: {target: 'random', rules: [{move: 'glowdust', w: 5, if: {allyHpBelow: 0.6}}, {move: 'sporepuff', w: 3}, {move: 'puffbump', w: 3}]}},
  thornet: {route: 'mossy', types: ['bug', 'leaf'],    base: {hp: 64, power: 54, guard: 29, spirit: 29, speed: 64}, pips: 2,
              moves: ['thornjab', 'stinger', 'buzzup'], xp: 7, acorns: 3,
              ai: {target: 'lowest', rules: [{move: 'buzzup', w: 4, if: {noBuff: 'speed', fromTurn: 1, hpAbove: 0.5}}, {move: 'stinger', w: 4}, {move: 'thornjab', w: 2}]}},
  pebblit: {route: 'mossy', types: ['stone'],          base: {hp: 92, power: 52, guard: 82, spirit: 16, speed: 20}, pips: 3,
              moves: ['pebbletoss', 'hunker', 'rockdrop'], xp: 8, acorns: 4,
              ai: {target: 'random', rules: [{move: 'rockdrop', w: 1, first: true, if: {everyNth: 3}}, {move: 'hunker', w: 2, if: {noBuff: 'guard'}}, {move: 'pebbletoss', w: 3}]}},
  dustmouse: {route: 'mossy', types: ['ground'],         base: {hp: 64, power: 49, guard: 29, spirit: 39, speed: 59}, pips: 2,
              moves: ['dustdash', 'sandtoss', 'nibble'], xp: 6, acorns: 3,
              ai: {target: 'random', rules: [{move: 'sandtoss', w: 3}, {move: 'nibble', w: 3}, {move: 'dustdash', w: 2}]}},
  glimmoth: {route: 'mossy', types: ['bug', 'fairy'],   base: {hp: 64, power: 24, guard: 29, spirit: 64, speed: 59}, pips: 2,
              moves: ['flutter', 'lulldust', 'glowflash'], xp: 8, acorns: 4,
              ai: {target: 'random', rules: [{move: 'lulldust', w: 3}, {move: 'glowflash', w: 3}, {move: 'flutter', w: 2}]}},
  sprigling: {route: 'mossy', types: ['leaf'],           base: {hp: 84, power: 39, guard: 44, spirit: 44, speed: 29}, pips: 3,
              moves: ['vinetap', 'sproutmend', 'leafwhip'], xp: 7, acorns: 3,
              ai: {target: 'random', rules: [{move: 'sproutmend', w: 3, if: {hpBelow: 0.45}}, {move: 'leafwhip', w: 3}, {move: 'vinetap', w: 3}]}},
  snapvine: {route: 'mossy', types: ['leaf'],           base: {hp: 79, power: 59, guard: 49, spirit: 24, speed: 24}, pips: 3,
              moves: ['snaplash', 'chompdown', 'bigchomp'], xp: 9, acorns: 4,
              ai: {target: 'best', rules: [{move: 'bigchomp', w: 1, first: true, if: {everyNth: 3}}, {move: 'chompdown', w: 3}, {move: 'snaplash', w: 2}]}},
  dewdrop: {route: 'mossy', types: ['water', 'bug'],   base: {hp: 69, power: 34, guard: 34, spirit: 49, speed: 54}, pips: 2,
              moves: ['skate', 'splash', 'waterjab'], xp: 7, acorns: 3,
              ai: {target: 'random', rules: [{move: 'splash', w: 3}, {move: 'waterjab', w: 3}, {move: 'skate', w: 2}]}},
  acornut: {route: 'mossy', types: ['leaf', 'steel'],  base: {hp: 74, power: 54, guard: 64, spirit: 29, speed: 29}, pips: 4,
              moves: ['acorntoss', 'helmcharge', 'brace'], xp: 10, acorns: 5,
              ai: {target: 'random', rules: [{move: 'brace', w: 3, if: {noBuff: 'guard', fromTurn: 1}}, {move: 'helmcharge', w: 3}, {move: 'acorntoss', w: 3}]}},
  crowlet: {route: 'mossy', types: ['sky', 'night'],   base: {hp: 69, power: 54, guard: 34, spirit: 34, speed: 64}, pips: 3,
              moves: ['peck', 'divepeck', 'caw'], xp: 10, acorns: 5,
              ai: {target: 'lowest', rules: [{move: 'caw', w: 4, if: {noBuff: 'speed', fromTurn: 1, hpAbove: 0.4}}, {move: 'divepeck', w: 1, first: true, if: {everyNth: 3}}, {move: 'peck', w: 3}]}},
  // the Keeper of Mossy Hollow: a big tortoise. Regrows 2 shield pips every 3rd turn unless Burned; a big hit every 3rd turn.
  mossback: {route: 'mossy', boss: true, types: ['leaf', 'stone'], base: {hp: 140, power: 80, guard: 95, spirit: 65, speed: 25}, pips: 6,
              moves: ['mossstomp', 'shellslam', 'sporedrift', 'mossmend', 'vinelash'], xp: 60, acorns: 40,
              gimmick: {regrow: {pips: 2, every: 3, unless: 'burn'}},
              ai: {target: 'random', rules: [{move: 'shellslam', w: 1, first: true, if: {everyNth: 3}}, {move: 'mossmend', w: 4, if: {hpBelow: 0.4}}, {move: 'sporedrift', w: 2}, {move: 'vinelash', w: 3}, {move: 'mossstomp', w: 2}]}},
  // Route 2: Tidepool Rise
  shellbit: {route: 'tidepool', types: ['water', 'stone'], base: {hp: 70, power: 45, guard: 70, spirit: 30, speed: 35}, pips: 3,
              moves: ['shellpinch', 'hunker', 'bubblejet'], xp: 8, acorns: 4,
              ai: {target: 'random', rules: [{move: 'hunker', w: 2, if: {noBuff: 'guard'}}, {move: 'bubblejet', w: 3}, {move: 'shellpinch', w: 3}]}},
  puddlefin: {route: 'tidepool', types: ['water'], base: {hp: 60, power: 40, guard: 35, spirit: 55, speed: 60}, pips: 2,
              moves: ['skate', 'splash', 'riptide'], xp: 7, acorns: 3,
              ai: {target: 'random', rules: [{move: 'riptide', w: 1, first: true, if: {everyNth: 3}}, {move: 'splash', w: 3}, {move: 'skate', w: 2}]}},
  barnaclump: {route: 'tidepool', types: ['stone', 'water'], base: {hp: 85, power: 45, guard: 85, spirit: 20, speed: 15}, pips: 4,
              moves: ['barnaclebump', 'hunker', 'clampdown'], xp: 10, acorns: 5,
              ai: {target: 'random', rules: [{move: 'clampdown', w: 1, first: true, if: {everyNth: 3}}, {move: 'hunker', w: 2, if: {noBuff: 'guard'}}, {move: 'barnaclebump', w: 3}]}},
  geodette: {route: 'tidepool', types: ['stone'], base: {hp: 70, power: 60, guard: 75, spirit: 25, speed: 20}, pips: 3,
              moves: ['crystaljab', 'hunker', 'geodesmash'], xp: 9, acorns: 4,
              ai: {target: 'best', rules: [{move: 'geodesmash', w: 1, first: true, if: {everyNth: 3}}, {move: 'hunker', w: 2, if: {noBuff: 'guard', fromTurn: 1}}, {move: 'crystaljab', w: 3}]}},
  kelpkin: {route: 'tidepool', types: ['water', 'leaf'], base: {hp: 75, power: 30, guard: 45, spirit: 60, speed: 40}, pips: 3,
              moves: ['kelpflick', 'sproutmend', 'kelpwrap'], xp: 8, acorns: 3,
              ai: {target: 'random', rules: [{move: 'sproutmend', w: 3, if: {hpBelow: 0.5}}, {move: 'kelpwrap', w: 3}, {move: 'kelpflick', w: 3}]}},
  pufferpod: {route: 'tidepool', types: ['water'], base: {hp: 70, power: 55, guard: 40, spirit: 35, speed: 50}, pips: 2,
              moves: ['puffjab', 'spinevolley', 'inflate'], xp: 8, acorns: 3,
              ai: {target: 'lowest', rules: [{move: 'inflate', w: 2, if: {noBuff: 'guard', fromTurn: 1}}, {move: 'spinevolley', w: 4}, {move: 'puffjab', w: 2}]}},
  skipstone: {route: 'tidepool', types: ['stone', 'sky'], base: {hp: 55, power: 55, guard: 40, spirit: 30, speed: 70}, pips: 2,
              moves: ['skipjab', 'stoneskip', 'divepeck'], xp: 9, acorns: 4,
              ai: {target: 'lowest', rules: [{move: 'divepeck', w: 1, first: true, if: {everyNth: 3}}, {move: 'stoneskip', w: 3}, {move: 'skipjab', w: 2}]}},
  coralcap: {route: 'tidepool', types: ['stone', 'fairy'], base: {hp: 65, power: 30, guard: 60, spirit: 60, speed: 35}, pips: 3,
              moves: ['sparklepop', 'glowdust', 'reefburst'], xp: 10, acorns: 5,
              ai: {target: 'random', rules: [{move: 'glowdust', w: 5, if: {allyHpBelow: 0.6}}, {move: 'reefburst', w: 3}, {move: 'sparklepop', w: 3}]}},
  // Route 3: Ember Ridge
  emberling: {route: 'ember', types: ['fire'], base: {hp: 55, power: 45, guard: 30, spirit: 60, speed: 60}, pips: 2,
              moves: ['sparkflick', 'embertoss', 'flareup'], xp: 9, acorns: 4,
              ai: {target: 'random', rules: [{move: 'flareup', w: 3, if: {noBuff: 'spirit', fromTurn: 1, hpAbove: 0.5}}, {move: 'embertoss', w: 4}, {move: 'sparkflick', w: 2}]}},
  cinderhog: {route: 'ember', types: ['fire', 'ground'], base: {hp: 80, power: 65, guard: 55, spirit: 20, speed: 30}, pips: 3,
              moves: ['snoutbump', 'cindercharge', 'stoke'], xp: 10, acorns: 4,
              ai: {target: 'random', rules: [{move: 'cindercharge', w: 1, first: true, if: {everyNth: 3}}, {move: 'stoke', w: 3, if: {noBuff: 'power', fromTurn: 1}}, {move: 'snoutbump', w: 3}]}},
  ashworm: {route: 'ember', types: ['ground'], base: {hp: 75, power: 50, guard: 50, spirit: 30, speed: 45}, pips: 3,
              moves: ['ashnip', 'sandtoss', 'wormslam'], xp: 9, acorns: 4,
              ai: {target: 'random', rules: [{move: 'wormslam', w: 1, first: true, if: {everyNth: 3}}, {move: 'sandtoss', w: 3}, {move: 'ashnip', w: 2}]}},
  kilnbat: {route: 'ember', types: ['fire', 'sky'], base: {hp: 55, power: 55, guard: 30, spirit: 40, speed: 70}, pips: 2,
              moves: ['flitbite', 'emberwing', 'sootcloud'], xp: 9, acorns: 4,
              ai: {target: 'lowest', rules: [{move: 'sootcloud', w: 3, if: {fromTurn: 2, everyNth: 2}}, {move: 'emberwing', w: 4}, {move: 'flitbite', w: 2}]}},
  magmite: {route: 'ember', types: ['fire', 'stone'], base: {hp: 80, power: 70, guard: 70, spirit: 20, speed: 10}, pips: 4,
              moves: ['magmapunch', 'slagbump', 'moltenslam'], xp: 11, acorns: 5,
              ai: {target: 'random', rules: [{move: 'moltenslam', w: 1, first: true, if: {everyNth: 3}}, {move: 'slagbump', w: 3}, {move: 'magmapunch', w: 2}]}},
  dunebug: {route: 'ember', types: ['ground', 'bug'], base: {hp: 60, power: 55, guard: 45, spirit: 35, speed: 55}, pips: 2,
              moves: ['sandjab', 'stinger', 'buzzup'], xp: 9, acorns: 4,
              ai: {target: 'lowest', rules: [{move: 'buzzup', w: 3, if: {noBuff: 'speed', fromTurn: 1, hpAbove: 0.5}}, {move: 'stinger', w: 4}, {move: 'sandjab', w: 2}]}},
  scorchroot: {route: 'ember', types: ['fire', 'leaf'], base: {hp: 75, power: 30, guard: 45, spirit: 65, speed: 35}, pips: 3,
              moves: ['singevine', 'sproutmend', 'cinderbloom'], xp: 10, acorns: 4,
              ai: {target: 'random', rules: [{move: 'sproutmend', w: 3, if: {hpBelow: 0.45}}, {move: 'cinderbloom', w: 3}, {move: 'singevine', w: 3}]}},
  flintkit: {route: 'ember', types: ['ground', 'fire'], base: {hp: 55, power: 60, guard: 35, spirit: 50, speed: 50}, pips: 2,
              moves: ['flintnip', 'sparkdash', 'rubblepounce'], xp: 9, acorns: 4,
              ai: {target: 'best', rules: [{move: 'rubblepounce', w: 1, first: true, if: {everyNth: 3}}, {move: 'sparkdash', w: 3}, {move: 'flintnip', w: 2}]}},
  // Keeper of Tidepool Rise: a giant clam. Gimmick wave: its forced move every 4th turn soaks the whole party (shown as its intent a turn early).
  tideclam: {route: 'tidepool', boss: true, types: ['water', 'stone'], base: {hp: 150, power: 85, guard: 100, spirit: 85, speed: 25}, pips: 6,
              moves: ['clamsnap', 'tidalwash', 'pearlbeam', 'brinemend'], xp: 75, acorns: 45,
              gimmick: {wave: {every: 4, move: 'tidalwash'}},
              ai: {target: 'random', rules: [{move: 'brinemend', w: 4, if: {hpBelow: 0.4}}, {move: 'pearlbeam', w: 2}, {move: 'clamsnap', w: 3}]}},
  // Keeper of Ember Ridge: a kiln made of slag. Gimmick heat: +1 heat every turn; at max heat its forced move hits the whole party and the heat
  // goes back to 0. A Break also resets the heat.
  kilngolem: {route: 'ember', boss: true, types: ['fire', 'ground'], base: {hp: 150, power: 90, guard: 90, spirit: 55, speed: 25}, pips: 6,
              moves: ['slagfist', 'embersmash', 'ashcloud', 'cinderburst'], xp: 90, acorns: 50,
              gimmick: {heat: {max: 5, move: 'cinderburst'}},
              ai: {target: 'random', rules: [{move: 'embersmash', w: 3}, {move: 'ashcloud', w: 2}, {move: 'slagfist', w: 3}]}},
  // Route 4: Cloudtop
  cumulet: {route: 'cloudtop', types: ['sky'], base: {hp: 70, power: 25, guard: 45, spirit: 55, speed: 35}, pips: 3,
              moves: ['woolwisp', 'glowdust', 'cloudslam'], xp: 9, acorns: 4,
              ai: {target: 'random', rules: [{move: 'cloudslam', w: 1, first: true, if: {everyNth: 3}}, {move: 'glowdust', w: 5, if: {allyHpBelow: 0.6}}, {move: 'woolwisp', w: 3}]}},
  kiteray: {route: 'cloudtop', types: ['sky'], base: {hp: 50, power: 50, guard: 35, spirit: 35, speed: 70}, pips: 2,
              moves: ['glidejab', 'diveslash', 'updraft'], xp: 9, acorns: 4,
              ai: {target: 'lowest', rules: [{move: 'updraft', w: 3, if: {noBuff: 'speed', fromTurn: 1, hpAbove: 0.5}}, {move: 'diveslash', w: 4}, {move: 'glidejab', w: 2}]}},
  pixling: {route: 'cloudtop', types: ['fairy'], base: {hp: 50, power: 25, guard: 35, spirit: 70, speed: 55}, pips: 2,
              moves: ['pixiebolt', 'glitterjinx', 'wishlight'], xp: 9, acorns: 4,
              ai: {target: 'random', rules: [{move: 'wishlight', w: 5, if: {allyHpBelow: 0.6}}, {move: 'glitterjinx', w: 3}, {move: 'pixiebolt', w: 3}]}},
  glintfox: {route: 'cloudtop', types: ['fairy'], base: {hp: 55, power: 52, guard: 40, spirit: 45, speed: 45}, pips: 2,
              moves: ['foxnip', 'starlash', 'cometdash'], xp: 10, acorns: 4,
              ai: {target: 'best', rules: [{move: 'cometdash', w: 1, first: true, if: {everyNth: 3}}, {move: 'starlash', w: 3}, {move: 'foxnip', w: 2}]}},
  windwisp: {route: 'cloudtop', types: ['sky'], base: {hp: 50, power: 30, guard: 30, spirit: 62, speed: 70}, pips: 2,
              moves: ['breezetap', 'gustspin', 'cyclone'], xp: 10, acorns: 4,
              ai: {target: 'random', rules: [{move: 'cyclone', w: 2, if: {fromTurn: 2, everyNth: 2}}, {move: 'gustspin', w: 3}, {move: 'breezetap', w: 2}]}},
  swanlet: {route: 'cloudtop', types: ['sky', 'fairy'], base: {hp: 65, power: 45, guard: 55, spirit: 45, speed: 30}, pips: 3,
              moves: ['wingbuff', 'halobeam', 'preen'], xp: 11, acorns: 5,
              ai: {target: 'random', rules: [{move: 'preen', w: 3, if: {hpBelow: 0.6}}, {move: 'halobeam', w: 3}, {move: 'wingbuff', w: 3}]}},
  // Route 5: Old Foundry
  gearling: {route: 'foundry', types: ['steel'], base: {hp: 55, power: 76, guard: 45, spirit: 40, speed: 60}, pips: 3,
              moves: ['cogbite', 'sprocket', 'overclock'], xp: 10, acorns: 4,
              ai: {target: 'lowest', rules: [{move: 'overclock', w: 3, if: {noBuff: 'speed', fromTurn: 1, hpAbove: 0.5}}, {move: 'sprocket', w: 4}, {move: 'cogbite', w: 2}]}},
  rivetcrab: {route: 'foundry', types: ['steel', 'stone'], base: {hp: 75, power: 76, guard: 75, spirit: 20, speed: 30}, pips: 4,
              moves: ['clawclip', 'plateup', 'pincerpress'], xp: 11, acorns: 5,
              ai: {target: 'random', rules: [{move: 'pincerpress', w: 1, first: true, if: {everyNth: 3}}, {move: 'plateup', w: 2, if: {noBuff: 'guard'}}, {move: 'clawclip', w: 3}]}},
  chiselark: {route: 'foundry', types: ['steel', 'sky'], base: {hp: 50, power: 86, guard: 35, spirit: 35, speed: 65}, pips: 2,
              moves: ['chipchip', 'hammerpeck', 'drillbeak'], xp: 10, acorns: 4,
              ai: {target: 'lowest', rules: [{move: 'drillbeak', w: 1, first: true, if: {everyNth: 3}}, {move: 'hammerpeck', w: 3}, {move: 'chipchip', w: 2}]}},
  anvilump: {route: 'foundry', types: ['stone', 'steel'], base: {hp: 95, power: 76, guard: 80, spirit: 10, speed: 15}, pips: 4,
              moves: ['thudbump', 'hunker', 'anvilfall'], xp: 11, acorns: 5,
              ai: {target: 'random', rules: [{move: 'anvilfall', w: 1, first: true, if: {everyNth: 3}}, {move: 'hunker', w: 2, if: {noBuff: 'guard'}}, {move: 'thudbump', w: 3}]}},
  boltmite: {route: 'foundry', types: ['steel', 'bug'], base: {hp: 50, power: 50, guard: 40, spirit: 82, speed: 55}, pips: 2,
              moves: ['zapnip', 'stingspark', 'shortout'], xp: 10, acorns: 4,
              ai: {target: 'random', rules: [{move: 'shortout', w: 2, if: {fromTurn: 2, everyNth: 2}}, {move: 'stingspark', w: 3}, {move: 'zapnip', w: 2}]}},
  // Route 6: Fairy Ring
  dandelo: {route: 'fairyring', types: ['fairy', 'leaf'], base: {hp: 60, power: 25, guard: 35, spirit: 72, speed: 50}, pips: 2,
              moves: ['puffseed', 'sleepseed', 'driftsong'], xp: 10, acorns: 4,
              ai: {target: 'random', rules: [{move: 'driftsong', w: 5, if: {allyHpBelow: 0.6}}, {move: 'sleepseed', w: 3}, {move: 'puffseed', w: 2}]}},
  thistlet: {route: 'fairyring', types: ['leaf'], base: {hp: 65, power: 58, guard: 60, spirit: 25, speed: 35}, pips: 3,
              moves: ['needlejab', 'thistlespin', 'prickguard'], xp: 10, acorns: 4,
              ai: {target: 'random', rules: [{move: 'prickguard', w: 2, if: {noBuff: 'guard', fromTurn: 1}}, {move: 'thistlespin', w: 4}, {move: 'needlejab', w: 2}]}},
  dewfawn: {route: 'fairyring', types: ['fairy'], base: {hp: 70, power: 36, guard: 50, spirit: 55, speed: 35}, pips: 3,
              moves: ['hoofbump', 'antlerglow', 'blossomheal'], xp: 10, acorns: 4,
              ai: {target: 'random', rules: [{move: 'blossomheal', w: 5, if: {allyHpBelow: 0.6}}, {move: 'antlerglow', w: 3}, {move: 'hoofbump', w: 3}]}},
  gladewing: {route: 'fairyring', types: ['fairy', 'bug'], base: {hp: 55, power: 36, guard: 30, spirit: 50, speed: 70}, pips: 2,
              moves: ['flicker', 'dewprism', 'lulldust'], xp: 10, acorns: 4,
              ai: {target: 'random', rules: [{move: 'lulldust', w: 3}, {move: 'dewprism', w: 3}, {move: 'flicker', w: 2}]}},
  clovert: {route: 'fairyring', types: ['leaf'], base: {hp: 65, power: 50, guard: 45, spirit: 30, speed: 55}, pips: 2,
              moves: ['hopjab', 'fourleaf', 'clovercrash'], xp: 10, acorns: 4,
              ai: {target: 'best', rules: [{move: 'clovercrash', w: 1, first: true, if: {everyNth: 3}}, {move: 'fourleaf', w: 3, if: {noBuff: 'power', fromTurn: 1}}, {move: 'hopjab', w: 3}]}},
  // Route 7: Nightwood
  gloomoth: {route: 'nightwood', types: ['night', 'bug'], base: {hp: 55, power: 35, guard: 35, spirit: 62, speed: 55}, pips: 2,
              moves: ['dustflap', 'dreamdust', 'duskwave'], xp: 11, acorns: 5,
              ai: {target: 'random', rules: [{move: 'duskwave', w: 2, if: {fromTurn: 2, everyNth: 2}}, {move: 'dreamdust', w: 3}, {move: 'dustflap', w: 2}]}},
  gloamhound: {route: 'nightwood', types: ['night'], base: {hp: 60, power: 62, guard: 40, spirit: 25, speed: 55}, pips: 3,
              moves: ['shadowbite', 'howl', 'pounce'], xp: 11, acorns: 5,
              ai: {target: 'best', rules: [{move: 'pounce', w: 1, first: true, if: {everyNth: 3}}, {move: 'howl', w: 2, if: {fromTurn: 1, everyNth: 2}}, {move: 'shadowbite', w: 3}]}},
  silkspinner: {route: 'nightwood', types: ['bug', 'night'], base: {hp: 60, power: 50, guard: 50, spirit: 35, speed: 50}, pips: 3,
              moves: ['webjab', 'stitchbite', 'webtrap'], xp: 11, acorns: 5,
              ai: {target: 'lowest', rules: [{move: 'webtrap', w: 3}, {move: 'stitchbite', w: 3}, {move: 'webjab', w: 2}]}},
  hollowl: {route: 'nightwood', types: ['night', 'sky'], base: {hp: 55, power: 45, guard: 35, spirit: 54, speed: 50}, pips: 2,
              moves: ['talonsnap', 'hush', 'nightdive'], xp: 11, acorns: 5,
              ai: {target: 'lowest', rules: [{move: 'nightdive', w: 1, first: true, if: {everyNth: 3}}, {move: 'hush', w: 3, if: {fromTurn: 1}}, {move: 'talonsnap', w: 3}]}},
  glowgrub: {route: 'nightwood', types: ['bug'], base: {hp: 85, power: 35, guard: 60, spirit: 50, speed: 20}, pips: 3,
              moves: ['chewjab', 'glowpulse', 'wriggleslam'], xp: 10, acorns: 4,
              ai: {target: 'random', rules: [{move: 'wriggleslam', w: 1, first: true, if: {everyNth: 3}}, {move: 'glowpulse', w: 5, if: {allyHpBelow: 0.6}}, {move: 'chewjab', w: 3}]}},
  // Route 8: Deep Burrow
  grubmaw: {route: 'burrow', types: ['ground'], base: {hp: 90, power: 65, guard: 55, spirit: 15, speed: 30}, pips: 3,
              moves: ['gnash', 'gulp', 'maulbite'], xp: 12, acorns: 5,
              ai: {target: 'random', rules: [{move: 'maulbite', w: 1, first: true, if: {everyNth: 3}}, {move: 'gulp', w: 3}, {move: 'gnash', w: 2}]}},
  tunnelpede: {route: 'burrow', types: ['ground', 'bug'], base: {hp: 55, power: 65, guard: 45, spirit: 30, speed: 60}, pips: 2,
              moves: ['scuttlebite', 'centistab', 'tunnelrush'], xp: 12, acorns: 5,
              ai: {target: 'lowest', rules: [{move: 'tunnelrush', w: 1, first: true, if: {everyNth: 3}}, {move: 'centistab', w: 3}, {move: 'scuttlebite', w: 2}]}},
  umbermole: {route: 'burrow', types: ['ground', 'night'], base: {hp: 65, power: 70, guard: 55, spirit: 30, speed: 35}, pips: 3,
              moves: ['clodjab', 'blindclaw', 'quakeroll'], xp: 12, acorns: 5,
              ai: {target: 'random', rules: [{move: 'quakeroll', w: 2, if: {fromTurn: 2, everyNth: 2}}, {move: 'blindclaw', w: 3}, {move: 'clodjab', w: 2}]}},
  rootwraith: {route: 'burrow', types: ['night', 'leaf'], base: {hp: 60, power: 30, guard: 35, spirit: 80, speed: 45}, pips: 2,
              moves: ['creep', 'rootsnare', 'siphon'], xp: 12, acorns: 5,
              ai: {target: 'random', rules: [{move: 'siphon', w: 3, if: {hpBelow: 0.7}}, {move: 'rootsnare', w: 3}, {move: 'creep', w: 2}]}},
  echobat: {route: 'burrow', types: ['night', 'sky'], base: {hp: 45, power: 55, guard: 30, spirit: 55, speed: 70}, pips: 2,
              moves: ['clickjab', 'echowave', 'sonicdive'], xp: 12, acorns: 5,
              ai: {target: 'lowest', rules: [{move: 'sonicdive', w: 1, first: true, if: {everyNth: 3}}, {move: 'echowave', w: 3, if: {fromTurn: 1}}, {move: 'clickjab', w: 3}]}},
  // Keeper of Cloudtop: a cloud whale. Gimmick rise: every 3rd turn its Speed goes up a stage (to +2); a Break, Slow or Pin Down brings it back down.
  cloudwhale: {route: 'cloudtop', boss: true, types: ['sky', 'fairy'], base: {hp: 120, power: 60, guard: 70, spirit: 70, speed: 30}, pips: 5,
              moves: ['cloudslap', 'twinkle', 'galeburst', 'rainmend'], xp: 100, acorns: 55,
              gimmick: {rise: {stat: 'speed', every: 3, max: 2}},
              ai: {target: 'random', rules: [{move: 'rainmend', w: 4, if: {hpBelow: 0.4}}, {move: 'galeburst', w: 1, first: true, if: {everyNth: 4}}, {move: 'twinkle', w: 3}, {move: 'cloudslap', w: 3}]}},
  // Keeper of Old Foundry: an iron colossus. Gimmick wave: its forced move every 3rd turn is Temper (half damage for a turn); a Break strips it.
  ironclad: {route: 'foundry', boss: true, types: ['steel', 'stone'], base: {hp: 190, power: 125, guard: 100, spirit: 40, speed: 25}, pips: 6,
              moves: ['hammerfist', 'quakestomp', 'flangeslam', 'temper'], xp: 115, acorns: 60,
              gimmick: {wave: {every: 3, move: 'temper'}},
              ai: {target: 'random', rules: [{move: 'flangeslam', w: 1, first: true, if: {everyNth: 4}}, {move: 'quakestomp', w: 3}, {move: 'hammerfist', w: 3}]}},
  // Keeper of Fairy Ring: a queen of toadstools. Gimmick shift: every 3rd turn her glamour turns her from Fairy/Leaf to Fairy/Stone and back.
  ringqueen: {route: 'fairyring', boss: true, types: ['fairy', 'leaf'], base: {hp: 140, power: 50, guard: 80, spirit: 95, speed: 30}, pips: 6,
              moves: ['glamourbolt', 'sporebloom', 'stonecurse', 'queensong'], xp: 130, acorns: 65,
              gimmick: {shift: {every: 3, forms: [['fairy', 'leaf'], ['fairy', 'stone']]}},
              ai: {target: 'random', rules: [{move: 'queensong', w: 4, if: {hpBelow: 0.4}}, {move: 'sporebloom', w: 2, if: {fromTurn: 2, everyNth: 2}}, {move: 'stonecurse', w: 3}, {move: 'glamourbolt', w: 3}]}},
  // Keeper of Nightwood: a giant spider. Gimmick wave: its forced move every 3rd turn is Moon Veil, a mirror that throws half of the next Strike back.
  moonweaver: {route: 'nightwood', boss: true, types: ['bug', 'night'], base: {hp: 135, power: 75, guard: 70, spirit: 80, speed: 35}, pips: 6,
              moves: ['fangjab', 'silkwhip', 'moonbeam', 'webstorm', 'moonveil'], xp: 145, acorns: 70,
              gimmick: {wave: {every: 3, move: 'moonveil'}},
              ai: {target: 'random', rules: [{move: 'webstorm', w: 1, first: true, if: {everyNth: 4}}, {move: 'moonbeam', w: 3}, {move: 'silkwhip', w: 3}, {move: 'fangjab', w: 2}]}},
  // Keeper of Deep Burrow: a root-wrapped worm. Gimmick dig: on every 5th turn it erupts under the whole party, and the turn before it digs in (nothing can hit it).
  rootmaw: {route: 'burrow', boss: true, types: ['ground', 'night'], base: {hp: 190, power: 115, guard: 90, spirit: 80, speed: 25}, pips: 6,
              moves: ['mawsnap', 'rootlash', 'burrowdive', 'erupt'], xp: 170, acorns: 80,
              gimmick: {dig: {every: 5, hide: 'burrowdive', move: 'erupt'}},
              ai: {target: 'random', rules: [{move: 'rootlash', w: 3}, {move: 'mawsnap', w: 3}]}},
};

// ---- routes (more come later) ------------------------------------------------------------------------------------
// wild: kinds with weights; size: wild group size range; levels: wild level range; keeper + level
export const ROUTES = {
  mossy: {levels: [4, 8], size: [1, 3], keeper: 'mossback', keeperLevel: 12,
          wild: [['puffcap', 3], ['thornet', 3], ['pebblit', 2], ['dustmouse', 3], ['glimmoth', 2], ['sprigling', 3], ['snapvine', 2], ['dewdrop', 3], ['acornut', 1], ['crowlet', 1]]},
};
for (const [id, c] of Object.entries(CREATURES)) c.name = t(`battle.creature.${id}.name`);
for (const [id, r] of Object.entries(ROUTES)) r.name = t(`battle.route.${id}.name`);
