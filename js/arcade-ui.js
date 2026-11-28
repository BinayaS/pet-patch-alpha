// The arcade cabinet overlay: a purple pixel cabinet round a 160x120 screen drawn at 2 CSS px per pixel (the Bramble pixel font only).
// The cabinets' floor games draw on the canvas (each cabinet module has its own draw(), using the drawing kit K below); every other
// screen (lobby, Prize Counter, Codex, starting kit, floor result, draft, shop, run summary) is DOM inside the same frame. Pad buttons
// and panes are rebuilt only when their state key changes and patched in place while values tick, so a click is never lost.
// No hint lines on screen (owner, 2026-11-27): the buttons say what to do.
import {drawText, measure} from './font.js';
import {CAB, CABS, ARCADE, PRIZES, ARCADE_BONUS, ctxOfRun, itemOf} from './arcade.js';

export const W = 160, H = 120;
const C = {bg: '#1b1730', bg2: '#120e22', ink: '#f4ecd8', dim: '#8f86b0', gold: '#ffd166', red: '#e0605a', green: '#7ed957', blue: '#5aa9e6', peg: '#8f86b0', line: '#3a3257', purple: '#6d4388'};
const R = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
const T = (g, s, x, y, c, st = 'small') => drawText(g, st, String(s), Math.round(x), Math.round(y), c);
const TC = (g, s, cx, y, c, st = 'small') => T(g, s, cx - (measure(st, String(s)).w >> 1), y, c, st);
const TR = (g, s, rx, y, c, st = 'small') => T(g, s, rx - measure(st, String(s)).w, y, c, st);
function disc(g, c, cx, cy, r) { g.fillStyle = c; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) g.fillRect(Math.round(cx) + x, Math.round(cy) + y, 1, 1); }
const ball = (g, x, y, c = C.ink) => { R(g, c, x - 1, y - 2, 3, 1); R(g, c, x - 2, y - 1, 5, 3); R(g, c, x - 1, y + 2, 3, 1); R(g, '#fff', x - 1, y - 1, 1, 1); };

// ---------- 16x16 symbols: 0-4 crops, 5 coin, 6 gem, 7 weed (also the four card suits: 0-3) ----------
export function drawSymbol(g, id, cx, cy) {
  const x = cx - 8, y = cy - 8, r = (a, b, w, h, c) => R(g, c, x + a, y + b, w, h);
  if (id === 0) {   // carrot
    for (let j = 0; j < 11; j++) r(8 - Math.round(4.5 - j * 0.4), 4 + j, 2 * Math.round(4.5 - j * 0.4) + 1 - (j > 8 ? 1 : 0), 1, j % 3 ? '#e8872b' : '#f2a14a');
    r(6, 1, 2, 4, '#4f9a2c'); r(9, 0, 2, 5, '#6fae4a'); r(8, 2, 1, 3, '#3f7a2c');
  } else if (id === 1) {   // berry
    disc(g, '#c8344f', x + 8, y + 9, 5); r(5, 7, 2, 2, '#ff9aa8'); r(7, 1, 2, 4, '#4f9a2c'); r(9, 2, 3, 2, '#6fae4a');
  } else if (id === 2) {   // turnip
    disc(g, '#a66bd8', x + 8, y + 8, 5); r(6, 11, 4, 3, '#e8dff5'); r(7, 14, 2, 1, '#e8dff5'); r(5, 6, 2, 2, '#d3b4f0'); r(6, 0, 2, 4, '#4f9a2c'); r(9, 1, 2, 3, '#6fae4a');
  } else if (id === 3) {   // corn
    r(6, 1, 4, 12, '#f2c14e'); r(5, 3, 6, 8, '#f2c14e'); r(7, 2, 1, 10, '#ffe08a'); r(10, 3, 1, 8, '#d19a2a'); r(3, 8, 4, 6, '#4f9a2c'); r(9, 8, 4, 6, '#6fae4a'); r(7, 11, 2, 4, '#3f7a2c');
  } else if (id === 4) {   // pumpkin
    disc(g, '#e8872b', x + 8, y + 9, 6); r(6, 4, 1, 11, '#c46a1c'); r(10, 4, 1, 11, '#c46a1c'); r(4, 7, 2, 2, '#f6b36a'); r(7, 1, 2, 4, '#4f7a2c'); r(9, 2, 3, 1, '#6fae4a');
  } else if (id === 5) {   // coin
    disc(g, '#b8860b', x + 8, y + 8, 7); disc(g, '#ffd166', x + 8, y + 8, 6); disc(g, '#f2b83a', x + 8, y + 8, 4); r(7, 4, 2, 8, '#b8860b'); r(4, 4, 2, 2, '#fff3b0');
  } else if (id === 6) {   // gem
    for (let j = 0; j < 14; j++) { const half = j < 4 ? 3 + j : Math.round(7 - (j - 4) * 0.75); r(8 - half, 1 + j, half * 2, 1, j < 4 ? '#5ee6f0' : '#3cc5d4'); }
    r(4, 3, 2, 2, '#e4fdff'); r(6, 2, 3, 1, '#bff7fb'); r(9, 6, 2, 5, '#2aa3b0'); r(7, 8, 1, 4, '#7beef7');
  } else {   // weed
    r(7, 6, 2, 9, '#3f7a2c'); r(3, 3, 2, 8, '#4f9a2c'); r(11, 3, 2, 8, '#4f9a2c'); r(5, 8, 2, 6, '#6fae4a'); r(9, 8, 2, 6, '#6fae4a'); r(2, 1, 2, 3, '#6fae4a'); r(12, 1, 2, 3, '#6fae4a'); r(6, 13, 4, 2, '#6b4129');
  }
}
const RANK = r => r === 1 ? 'A' : r === 11 ? 'J' : r === 12 ? 'Q' : r === 13 ? 'K' : String(r);
function card(g, x, y, c, border) {   // c = {r, k} (face) or null (back)
  R(g, border || C.ink, x - 1, y - 1, 42, 58); R(g, c ? '#f3e9d2' : '#5a3b8a', x, y, 40, 56);
  if (!c) { for (let j = 0; j < 14; j++) for (let i = 0; i < 10; i++) if ((i + j) % 2) R(g, '#7a5aa8', x + 2 + i * 4, y + 2 + j * 4, 4, 4); R(g, '#5a3b8a', x + 8, y + 12, 24, 32); TC(g, '?', x + 20, y + 33, C.gold, 'body'); return; }
  const col = c.k === 1 || c.k === 2 ? '#a8323f' : '#3e2a1f';
  T(g, RANK(c.r), x + 4, y + 11, col, 'body'); TR(g, RANK(c.r), x + 36, y + 51, col, 'body'); drawSymbol(g, c.k, x + 20, y + 28);
}
// the drawing kit handed to every cabinet's draw(ctx, g, c, info, K)
export const K = {W, H, C, R, T, TC, TR, ball, disc, symbol: drawSymbol, card, rank: RANK};

// ---------- small pixel icons for the run strip (1 art px = 2 CSS px) ----------
const ico = (w, h, fill, d) => `<svg class="ai" width="${w * 2}" height="${h * 2}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges"><path fill="${fill}" d="${d}"/></svg>`;
const ICON = {
  heart: ico(7, 6, '#e0605a', 'M1 0h2v1H1zM4 0h2v1H4zM0 1h7v2H0zM1 3h5v1H1zM2 4h3v1H2zM3 5h1v1H3z'),
  chip: ico(6, 6, '#5aa9e6', 'M2 0h2v1H2zM1 1h4v4H1zM0 2h6v2H0zM2 5h2v1H2z'),
  ticket: ico(8, 5, '#ffd166', 'M0 0h8v2H7v1h1v2H0V3h1V2H0z'),
};
const RARITY = {common: 'COMMON', rare: 'RARE', legendary: 'LEGENDARY'};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ---------- the overlay ----------
// env: {$, s () -> the game state, S (sim.js), A (audio), toast, fmt, say, BUILDINGS, readOnly () -> bool, save, onOpen, onClose}
export function initArcadeUI(env) {
  const {$, S, A, toast, fmt, say, BUILDINGS} = env, cv = $('arcCv'), g2 = cv.getContext('2d'), root = $('arc'), pane = $('arcPane'), padEl = $('arcPad'), strip = $('arcStrip');
  const own = document.createElement('div'); own.id = 'arcOwn'; own.className = 'arc-own'; padEl.before(own);   // the run's charms and pieces, under the screen
  const ui = {on: false, cab: null, tab: 'play', heat: 0, held: [], last: 0, keyPane: '', keyPad: '', keyStrip: '', keyOwn: '', tip: '', sure: false};
  const st = () => env.s, runOf = () => { const r = st().arcade.run; return r && r.cab === ui.cab ? r : null; };
  const mod = () => CAB[ui.cab];

  function open(kind) {
    const s = st(), why = env.readOnly() ? 'This save is read-only' : S.arcadeProblem(s, kind);
    if (why) { A.ui('deny'); toast(why + '.'); return false; }
    ui.on = true; ui.cab = kind; ui.tab = 'play'; ui.heat = Math.min(ui.heat, s.arcade.heat[kind]); ui.held = []; ui.keyPane = ui.keyPad = ui.keyStrip = ui.keyOwn = ''; ui.tip = ''; ui.sure = false;
    S.arcadeOpen(s, true); root.classList.add('on'); $('arcTitle').textContent = BUILDINGS[kind].label.toUpperCase(); A.ui('open');
    if (env.onOpen) env.onOpen(); frame(); return true;
  }
  function close() {
    if (!ui.on) return;
    ui.on = false; S.arcadeOpen(st(), false); root.classList.remove('on'); A.ui('close'); env.save(); if (env.onClose) env.onClose();
  }
  const act = (what, arg) => S.arcadeAct(st(), what, arg);

  // ---------- the bar under the title: tabs in the lobby, the 8-floor map and the run's purse during a run ----------
  function buildStrip(run) {
    const s = st(), A_ = s.arcade;
    if (!run) return `<div class="arc-tabs">${[['play', 'PLAY'], ['prizes', 'PRIZES'], ['codex', 'CODEX']].map(([k, n]) => `<button class="arc-tab${ui.tab === k ? ' on' : ''}" data-a="tab" data-i="${k}">${n}</button>`).join('')}<span class="arc-st">${ICON.ticket}${fmt(A_.tickets)}</span></div>`;
    let pips = ''; for (let f = 1; f <= ARCADE.floors; f++) pips += `<i class="arc-pip${f <= run.cleared ? ' done' : f === run.floor && run.phase !== 'won' ? ' cur' : ''}${f === ARCADE.floors ? ' boss' : ''}">${f === ARCADE.floors ? 'B' : f}</i>`;
    return `<div class="arc-map">${pips}</div><span class="arc-st">${ICON.heart}${run.hearts}</span><span class="arc-st">${ICON.chip}${run.chips}</span><span class="arc-st">${ICON.ticket}${fmt(A_.tickets)}</span>${run.heat ? `<span class="arc-st heat">H${run.heat}</span>` : ''}`;
  }
  // ---------- the panes (DOM inside the screen) ----------
  const card = (i, id, extra = '') => { const it = itemOf(ui.cab, id); return `<button class="arc-card r-${it.rar}" data-a="pick" data-i="${i}"><b>${esc(it.name)}<i>${RARITY[it.rar]}${it.stack ? ' - STACKS' : ''}</i></b><span>${esc(it.text)}</span>${extra}</button>`; };
  function paneHtml(run) {
    const s = st(), A_ = s.arcade, m = mod();
    if (!run) {
      if (ui.tab === 'prizes') {
        const rows = PRIZES.filter(p => !p.cab || p.cab === ui.cab).map(p => {
          const own = A_.unlocks[p.id];
          return `<div class="arc-row${own ? ' own' : ''}"><span><b>${esc(p.name)}</b>${esc(p.text)}</span>${own ? '<em>OWNED</em>' : `<button class="arc-mini" data-a="prize" data-i="${p.id}"${A_.tickets < p.cost ? ' disabled' : ''}>${ICON.ticket}${p.cost}</button>`}</div>`;
        }).join('');
        return `<div class="arc-h">PRIZE COUNTER<span>${ICON.ticket}${fmt(A_.tickets)}</span></div>${rows}`;
      }
      if (ui.tab === 'codex') {
        const cx = A_.codex[ui.cab];
        const seenIt = m.items.filter(it => cx[it.id] && cx[it.id].seen), left = m.items.length - seenIt.length;
        const rows = seenIt.map(it => { const e = cx[it.id]; return `<div class="arc-row"><span><b class="r-${it.rar}">${esc(it.name)}</b>${esc(it.text)}</span><em>${e.runs} ${e.runs === 1 ? 'RUN' : 'RUNS'}<br>BEST F${e.best}</em></div>`; }).join('');
        const locks = left ? `<div class="arc-locks"><span>${left} NOT SEEN YET</span>${'<i>?</i>'.repeat(left)}</div>` : '';
        return `<div class="arc-h">CODEX<span>${seenIt.length}/${m.items.length}</span></div>${rows}${locks}`;
      }
      const bn = ARCADE_BONUS[ui.cab], got = A_.beat[ui.cab], h = ui.heat, hmax = A_.heat[ui.cab];
      const rules = ['', 'Shops cost 1 chip more.', 'One fewer draft offer.', 'Bosses get a second twist.', 'No free reroll.'];
      const heatRules = [1, 2, 3, 4, 5].filter(n => n <= h).map(n => rules[n - 1] ? '' : '').join('');
      return `<div class="arc-lobby"><div class="arc-stat"><span>BEST</span><b>${A_.best[ui.cab]}/${ARCADE.floors}</b></div>
        <div class="arc-stat"><span>CLEARS</span><b>${A_.clears[ui.cab].reduce((a, b) => a + b, 0)}</b></div>
        <div class="arc-stat"><span>RUNS</span><b>${A_.plays[ui.cab]}</b></div>
        <div class="arc-stat bonus${got ? ' got' : ''}"><span>${got ? 'BONUS' : 'CLEAR ALL 8 FOR'}</span><b>${esc(bn.text.toUpperCase())}</b></div>
        <div class="arc-heat"><button class="arc-mini" data-a="heat" data-i="-1"${h <= 0 ? ' disabled' : ''}>-</button><b>HEAT ${h}</b><button class="arc-mini" data-a="heat" data-i="1"${h >= hmax ? ' disabled' : ''}>+</button></div>
        <div class="arc-note">${h ? `Targets +${Math.round((Math.pow(1 + ARCADE.heat.target * h, 2) - 1) * 100)}%, coin prizes +${Math.round(ARCADE.heat.coin * h * 100)}%.${h >= 2 ? ' Shops cost 1 chip more.' : ''}${h >= 3 ? ' One fewer draft offer.' : ''}${h >= 4 ? ' Bosses get a second twist.' : ''}${h >= 5 ? ' No free reroll.' : ''}` : 'Clear all 8 floors to unlock Heat 1.'}${heatRules}</div></div>`;
    }
    if (run.phase === 'kit') return `<div class="arc-h">STARTING KIT</div><div class="arc-cards">${run.offers.map((id, i) => card(i, id)).join('')}</div>`;
    if (run.phase === 'floorend') {
      const r = run.res, boss = run.floor === ARCADE.floors;
      return `<div class="arc-end ${r.ok ? 'ok' : 'bad'}"><div class="arc-big">${r.ok ? (boss ? 'BOSS BEATEN!' : 'FLOOR ' + run.floor + ' CLEARED') : 'FLOOR ' + run.floor + ' MISSED'}</div>
        <div class="arc-line">SCORE ${fmt(r.score)} / ${fmt(r.target)}</div>
        ${r.ok ? `<div class="arc-line">${ICON.chip} +${r.chips} CHIPS &nbsp; ${ICON.ticket} +${r.tickets} TICKETS</div>` : `<div class="arc-line">${ICON.heart} ${run.hearts} ${run.hearts === 1 ? 'HEART' : 'HEARTS'} LEFT${run.hearts <= 0 ? ' - RUN OVER' : ' - TRY THE FLOOR AGAIN'}</div>`}</div>`;
    }
    if (run.phase === 'draft') return `<div class="arc-h">DRAFT<span>PICK ONE</span></div><div class="arc-cards">${run.offers.map((id, i) => card(i, id)).join('')}</div>`;
    if (run.phase === 'shop') {
      const items = run.shop.items.map((it, i) => { const d = itemOf(ui.cab, it.id); return `<div class="arc-row${it.sold ? ' own' : ''}"><span><b class="r-${d.rar}">${esc(d.name)}</b>${esc(d.text)}</span>${it.sold ? '<em>SOLD</em>' : `<button class="arc-mini" data-a="buy" data-i="${i}"${run.chips < it.price ? ' disabled' : ''}>${ICON.chip}${it.price}</button>`}</div>`; }).join('');
      const rem = run.shop.removed ? [] : m.removable(ctxOfRun(run));
      const rr = rem.map(id => { const d = itemOf(ui.cab, id); return `<div class="arc-row"><span><b>REMOVE ${esc(d ? d.name : id)}</b>Take it out for good.</span><button class="arc-mini" data-a="remove" data-i="${id}"${run.chips < ARCADE.removeCost ? ' disabled' : ''}>${ICON.chip}${ARCADE.removeCost}</button></div>`; }).join('');
      return `<div class="arc-h">SHOP<span>${ICON.chip}${run.chips}</span></div>${items}${rr}`;
    }
    // won / lost
    const won = run.phase === 'won', bn = ARCADE_BONUS[ui.cab];
    return `<div class="arc-end ${won ? 'ok' : 'bad'}"><div class="arc-big">${won ? 'CABINET CLEARED!' : 'RUN OVER'}</div>
      <div class="arc-line">FLOORS ${run.cleared}/${ARCADE.floors}${run.heat ? ' - HEAT ' + run.heat : ''}</div>
      <div class="arc-line">${run.payout ? `PAID ${fmt(run.payout)} COINS` : 'PAID NOTHING'}</div>
      <div class="arc-line">${ICON.ticket} +${run.tickets} TICKETS THIS RUN</div>
      ${run.first ? `<div class="arc-line gold">BONUS FOR GOOD: ${esc(bn.text.toUpperCase())}</div>` : ''}</div>`;
  }
  // the run's charms and pieces: one chip each with its name (x2 when you own two); a tap shows what it does
  function ownHtml(items) {
    if (!items.length) return '';
    const n = new Map(); for (const id of items) n.set(id, (n.get(id) || 0) + 1);
    const chips = [...n].map(([id, k]) => { const it = itemOf(ui.cab, id); return it ? `<button class="arc-chip r-${it.rar}${ui.tip === id ? ' on' : ''}" data-a="tip" data-i="${id}" title="${esc(it.text)}">${esc(it.name.toUpperCase())}${k > 1 ? ' x' + k : ''}</button>` : ''; }).join('');
    const tip = ui.tip && n.has(ui.tip) ? itemOf(ui.cab, ui.tip) : null;
    return `<div class="arc-chips">${chips}</div>` + (tip ? `<div class="arc-tip"><b>${esc(tip.name)}</b> ${esc(tip.text)}</div>` : '');
  }
  function padSpec(run) {   // [{id, label, kind, hold, primary, disabled, arg}]
    const s = st();
    if (!run) { const cost = S.arcadeCost(s); return [{id: 'start', label: `START RUN ${fmt(cost)}`, kind: 'go', primary: ui.tab === 'play', disabled: s.coins < cost || !mod().ready}, {id: 'close', label: 'CLOSE'}]; }
    switch (run.phase) {
      case 'kit': return [{id: 'skip', label: 'SKIP'}];
      case 'floor': return mod().pad(run.g, ctxOfRun(run));
      case 'floorend': return [{id: 'next', label: run.res.ok ? 'CONTINUE' : run.hearts <= 0 ? 'SEE RESULT' : 'TRY AGAIN', kind: 'go', primary: true}];
      case 'draft': return [{id: 'reroll', label: run.rerolls > 0 ? `REROLL (${run.rerolls} FREE)` : `REROLL ${ARCADE.rerollCost}`, disabled: run.rerolls <= 0 && run.chips < ARCADE.rerollCost}, {id: 'skip', label: 'SKIP'}];
      case 'shop': return [{id: 'leave', label: 'LEAVE SHOP', kind: 'go', primary: true}];
      default: return [{id: 'finish', label: 'DONE', kind: 'go', primary: true}];
    }
  }
  function buildPad(run) {
    const spec = padSpec(run);
    padEl.innerHTML = spec.map((b, i) => `<button class="arc-b${b.kind ? ' ' + b.kind : ''}" data-a="${b.id}" data-p="${i}"${b.hold ? ` data-hold="${b.hold}"` : ''}${b.primary ? ' data-primary="1"' : ''}></button>`).join('');
    ui.spec = spec; patchPad(spec);
  }
  function patchPad(spec) {   // text and disabled flags only: the buttons themselves stay
    const nodes = padEl.children;
    spec.forEach((b, i) => { const n = nodes[i]; if (!n) return; if (n.textContent !== b.label) n.textContent = b.label; if (n.disabled !== !!b.disabled) n.disabled = !!b.disabled; });
    ui.spec = spec;
  }

  // ---------- one frame: the state may have changed (the sim ticks), so sync the DOM and draw the floor ----------
  function frame() {
    if (!ui.on) return;
    const s = st(), run = runOf(), other = s.arcade.run && !run;
    if (other || !s.arcade.run && ui.cab && !CAB[ui.cab]) { close(); return; }
    const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - ui.last) / 1000)); ui.last = now;
    const floor = run && run.phase === 'floor';
    // held arrow buttons and keys: the floor game moves a little every drawn frame
    if (floor && ui.held.length) for (const h of ui.held) S.arcadeAct(s, 'move', h * dt);
    const ks = (run ? 'r' : 'l') + JSON.stringify([ui.tab, run && [run.cleared, run.floor, run.hearts, run.chips, run.tickets, run.phase === 'won']]) + s.arcade.tickets;
    if (ks !== ui.keyStrip) { ui.keyStrip = ks; strip.innerHTML = buildStrip(run); }
    $('arcGive').style.display = run && run.phase !== 'won' && run.phase !== 'lost' ? '' : 'none';
    const sure = ui.sure ? 'SURE?' : 'GIVE UP'; if ($('arcGive').textContent !== sure) $('arcGive').textContent = sure;
    const kp = floor ? 'floor' : JSON.stringify([ui.cab, ui.tab, ui.heat, run && [run.phase, run.floor, run.hearts, run.chips, run.rerolls, run.offers, run.shop && [run.shop.items.map(i => i.sold), run.shop.removed], run.res, run.payout]]) + (run ? '' : [s.arcade.tickets, Object.keys(s.arcade.unlocks).length, s.arcade.plays[ui.cab]].join());
    if (kp !== ui.keyPane) {
      const top = pane.scrollTop; ui.keyPane = kp; cv.style.display = floor ? 'block' : 'none'; pane.style.display = floor ? 'none' : 'block';
      if (!floor) { pane.innerHTML = paneHtml(run); pane.scrollTop = ui.keyPane === ui.lastPaneKey ? top : 0; ui.lastPaneKey = kp; }
    }
    const pk = floor ? 'floor:' + ui.cab + ':' + run.floor : run ? run.phase + ':' + (run.offers ? run.offers.join() : '') : 'lobby:' + ui.tab;
    if (pk !== ui.keyPad) { ui.keyPad = pk; buildPad(run); } else patchPad(padSpec(run));
    const owned = run && run.phase !== 'won' && run.phase !== 'lost' ? run.items : [], ok = owned.join() + '|' + (owned.includes(ui.tip) ? ui.tip : '');
    if (ok !== ui.keyOwn) { ui.keyOwn = ok; own.innerHTML = ownHtml(owned); }
    if (floor) {
      g2.imageSmoothingEnabled = false; R(g2, C.bg, 0, 0, W, H);
      mod().draw(g2, run.g, ctxOfRun(run), {now: now / 1000, cost: run.cost}, K);
    }
    if (!run && ui.tab === 'play') { const b = padEl.querySelector('[data-a="start"]'); if (b && b.textContent !== ui.spec[0].label) b.textContent = ui.spec[0].label; }
  }
  function flash() { const el = root.firstElementChild; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }

  // ---------- input ----------
  function press(id, arg, node) {
    const s = st(), run = runOf();
    switch (id) {
      case 'close': close(); return;
      case 'tab': ui.tab = arg; A.ui('click'); return;
      case 'heat': ui.heat = Math.max(0, Math.min(s.arcade.heat[ui.cab], ui.heat + Number(arg))); A.ui('click'); return;
      case 'start': { const why = S.arcadeStart(s, ui.cab, ui.heat); if (why) { A.ui('deny'); toast(why === 'Not enough coins' ? `A run costs ${fmt(S.arcadeCost(s))} coins.` : why + '.'); } else { A.ui('buy'); env.save(); ui.keyPane = ''; } return; }
      case 'tip': ui.tip = ui.tip === arg ? '' : arg; A.ui('click'); return;
      case 'prize': if (act('prize', arg)) { A.ui('buy'); env.save(); } else A.ui('deny'); return;
      case 'giveup': if (!ui.sure) { ui.sure = true; A.ui('click'); } else { ui.sure = false; act('giveup'); env.save(); } return;
      default: break;
    }
    if (!run) return;
    const i = arg === undefined ? undefined : /^\d+$/.test(String(arg)) ? Number(arg) : arg;
    if (act(id, id === 'pick' || id === 'buy' ? i : id === 'remove' ? arg : 0)) { A.ui(id === 'drop' ? 'place' : id === 'buy' || id === 'pick' ? 'buy' : 'click'); if (id !== 'drop') env.save(); } else if (id !== 'drop') A.ui('deny');
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled || b.dataset.hold || (b.dataset.a === 'drop')) return;
    if (b.id !== 'arcGive') ui.sure = false;
    press(b.dataset.a, b.dataset.i, b);
  });
  root.addEventListener('pointerdown', e => {
    const b = e.target.closest('[data-a]');
    if (b && b.id === 'arcGive') return;
    if (b && !b.disabled && b.dataset.hold) { e.preventDefault(); ui.held.push(Number(b.dataset.hold)); return; }
    if (b && !b.disabled && b.dataset.a === 'drop') { e.preventDefault(); press('drop', undefined, b); return; }   // acts on pointerdown: a drop is never late
    if (e.target === cv) { e.preventDefault(); ui.drag = true; point(e); }
  });
  const point = e => { const r = cv.getBoundingClientRect(), run = runOf(); if (run && run.phase === 'floor') S.arcadeAct(st(), 'point', (e.clientX - r.left) / r.width * W - W / 2); };
  addEventListener('pointermove', e => { if (ui.drag && ui.on) point(e); });
  const up = () => { ui.drag = false; ui.held = []; };
  addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('blur', up);
  root.addEventListener('mousedown', e => { if (e.target.closest('.arc-b, .arc-mini, .arc-card, .arc-tab, .arc-chip')) e.preventDefault(); });   // a pressed button never takes keyboard focus
  $('arcX').onclick = () => close();
  addEventListener('keydown', e => {   // capture phase: while the cabinet is open the game's own hotkeys are off
    if (!ui.on || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const k = e.key.toLowerCase(); if (k === 'escape') { if (!e.repeat) close(); return; }
    const spec = ui.spec || [], hold = spec.find(b => b.hold && b.keys && b.keys.includes(k));
    if (hold) { const d = hold.hold; if (!ui.held.includes(d)) ui.held.push(d); return; }
    if (e.repeat) return;
    if (k === ' ' || k === 'enter') { const b = spec.find(b => b.primary && !b.disabled); if (b) press(b.id, undefined); return; }
    const b = spec.find(b => b.keys && b.keys.includes(k) && !b.disabled); if (b) press(b.id, undefined);
  }, true);
  addEventListener('keyup', e => {
    if (!ui.on) return; const k = e.key.toLowerCase(), hold = (ui.spec || []).find(b => b.hold && b.keys && b.keys.includes(k));
    if (hold) { const i = ui.held.indexOf(hold.hold); if (i >= 0) ui.held.splice(i, 1); }
  });

  // ---------- events from the sim ----------
  function event(e) {
    if (e.what === 'prize') return;
    env.save();
    if (e.what === 'clear') { A.ui('goal'); }
    else if (e.what === 'miss') A.ui('deny');
    else if (e.what === 'end') {
      if (e.first) { toast(`${BUILDINGS[e.cab].label} cleared! Bonus for good: ${ARCADE_BONUS[e.cab].text}.`, 7000, 3); A.ui('levelup'); flash(); }
      else if (e.won) { A.ui('goal'); flash(); } else A.ui(e.payout > 0 ? 'buy' : 'deny');
      if (e.payout > 0) toast(`The cabinet paid ${fmt(e.payout)} coins.`);
    }
  }
  return {open, close, frame, event, get on() { return ui.on; }};
}
