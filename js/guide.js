// The Guide: an in-game book (Binaya, 2026-11-28). Loaded by main.js on the first open, with css/guide.css and the data in js/guide-data.js.
// Look: wood binding, cream paper, two facing pages on a wide screen and one page on a phone, side tabs per chapter, a leaf that turns in 0.26 s
// (it ends removed, so every page rests pixel-exact). No work happens while the book is closed: no timers, no frame loop, no listeners.
// Pictures: the game's sprites at 2 UI pixels per art pixel (iconCanvas, nearest) and plates (public/guide/<id>.png, made by tools/claude_guide_plates.cjs,
// shown at a whole-number scale; a missing plate hides its picture). Text is the entry's `body(g)` from guide-data.js, so numbers are always live.
import {iconCanvas} from './view.js';
import {unlockReq, FARMER, PETS} from './data.js';
import {CHAPTERS, ENTRIES, BY_ID, PLATES, unlockName, lockText, lockIcon} from './guide-data.js';
import {t} from './text.js';   // the book's own words: lang/<lang>/guide.json (guide.*)

const SRC = new URL(import.meta.url).search;   // the ?v= tag of this release
const BOOK = ['ui8', 8, 11, 0], LOCK = ['ui8', 8, 0, 0], STAR = ['ui8', 8, 7, 0];
const esc = x => String(x).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const memo = new Map();
// one sprite as an <img> at k UI pixels per art pixel (k 1 = icon size, k 2 = hero size), crisp at any dpr
function ico(art, k = 1, outline = false) {
  const key = art.join() + '|' + k + outline + '|' + (window.uiPxDev || 0) + '|' + (window.devicePixelRatio || 1); let u = memo.get(key);
  if (!u) { const c = iconCanvas(art, 0, outline, k); u = {src: c.toDataURL(), w: c.style.width, h: c.style.height}; memo.set(key, u); }
  return `<img class="px" alt="" src="${u.src}" style="width:${u.w};height:${u.h}">`;
}
const isOne = () => /mq-narrow|mq-land/.test(document.documentElement.className) || innerWidth < 760;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || /[?&]test\b/.test(location.search);

export function initGuide(ctx) {
  const {S, A} = ctx;
  let cssDead = false, root = null, L, R, spread, tabsEl, pages = [], cur = 0, hist = [], on = false, leafT = 0;
  const g = () => { const s = ctx.s; return {s, S, lv: k => S.levelOf(s, k), have: id => S.isUnlocked(s, id), name: unlockName}; };
  const open_ = (G, e) => e.u ? G.have(e.u) : G.lv(e.sk || 'farming') >= (e.fl || 1);
  const lvlOf = e => e.u ? (unlockReq(e.u) || {lvl: 1}).lvl : e.fl || 1;

  // ---- the page sequence: cover, contents, then per chapter its page(s) and the page(s) of every open entry ----
  // A text that does not fit one page flows on to the next page ("title (2)"), cut between blocks: a picture, a paragraph, a table row or a fact
  // line is never cut. Pages are laid out by measuring a hidden page of the real size (so the numbers follow the screen: phone, desktop, resize).
  let M = null, mg = null, room = 300, roomH = 999, sizeKey = '', gid = 0;
  const PW = 144, PH = 96;   // every plate is 144 x 96 (tools/claude_guide_plates.cjs)
  const num = {c: {}, e: {}};
  const row = (G, r) => `<div class="gr"><div class="ga">${ico(r.art || BOOK)}</div><div><b>${esc(r.name)}</b>${mdLink(G, r.text)}</div></div>`;
  const pair = ([l, v, a]) => `<span>${a ? ico(a) : ''}${esc(l)}</span><b>${esc(v)}</b>`;
  // the blocks of an entry as atoms: {html, pre?, grp?, open?, close?}. Atoms with one grp share one container (facts, rows) and may split between pages.
  function atomsOf(G, e) {
    const A = [], pics = (e.pics || []).map(fig).filter(Boolean); let pre = '';
    for (const h of pics) A.push({html: h});
    for (const b of e.body(G)) {
      if (b && b.h) { pre += `<h4>${esc(b.h)}</h4>`; continue; }
      if (typeof b === 'string' || b.tip) { A.push({pre, html: block(G, b)}); pre = ''; }
      else if (b.facts && b.facts.length) { const id = ++gid; b.facts.forEach((f, i) => A.push({pre: i ? '' : pre, grp: id, open: '<div class="gfacts">', close: '</div>', html: pair(f)})); pre = ''; }
      else if (b.rows && b.rows.length) { const id = ++gid; b.rows.forEach((r, i) => A.push({pre: i ? '' : pre, grp: id, open: '<div class="grows">', close: '</div>', html: row(G, r)})); pre = ''; }
    }
    return A;
  }
  // fill pages from atoms: head = html of the first page, cont(n) = the top of page n; returns one html string per page
  function paginate(head, cont, atoms) {
    const out = []; let last = null, n = 0;
    const start = () => { mg.innerHTML = out.length ? cont(out.length + 1) : head; last = null; n = 0; };
    const add = a => {
      if (a.grp && a.grp === last) { const gEl = mg.lastElementChild, k = gEl.childNodes.length; gEl.insertAdjacentHTML('beforeend', a.html); return () => { while (gEl.childNodes.length > k) gEl.lastChild.remove(); }; }
      const k = mg.childNodes.length; mg.insertAdjacentHTML('beforeend', (a.pre || '') + (a.grp ? a.open + a.html + a.close : a.html));
      return () => { while (mg.childNodes.length > k) mg.lastChild.remove(); };
    };
    start();
    for (const a of atoms) {
      const undo = add(a); last = a.grp || null;
      if (n > 0 && mg.scrollHeight > mg.clientHeight + 1) { undo(); out.push(mg.innerHTML); start(); add(a); last = a.grp || null; n = 0; }
      n++;
    }
    out.push(mg.innerHTML); return out;
  }
  function build() {
    const G = g(); pages = [{t: 'cover'}];
    root.classList.toggle('one', isOne());
    M = document.createElement('div'); M.className = 'gpage L'; M.style.cssText = `position:absolute;left:0;top:0;width:${L.offsetWidth}px;height:${L.offsetHeight}px;visibility:hidden;pointer-events:none`;
    M.innerHTML = '<div class="gin"></div><div class="gno">0</div>'; spread.appendChild(M); mg = M.firstChild; room = mg.clientWidth - 48; roomH = mg.clientHeight; sizeKey = sizeNow();
    const add = (meta, htmls) => htmls.forEach((html, part) => pages.push({...meta, html, part}));
    const crumb = (id, name) => `<button class="gcrumb" data-gt="${id}">${esc(name)}</button>`;
    const toc = CHAPTERS.map(c => { const es = ENTRIES.filter(e => e.ch === c.id), op = es.filter(e => open_(G, e));
      c.open = op.length > 0; const low = es.reduce((a, e) => lvlOf(e) < lvlOf(a) ? e : a); c.lock = lockText(low); c.lockArt = lockIcon(low); return c; });
    add({t: 'toc'}, paginate(`<h1>${t('guide.contents')}</h1>`, n => `<div class="gcont">${esc(t('guide.cont', {title: t('guide.contents'), n}))}</div>`, toc.map(c => ({html: c.open
      ? `<button class="gtoc" data-gt="${c.id}">${ico(c.art)}<span>${esc(c.name.toUpperCase())}</span><span class="n">{{c:${c.id}}}</span></button>`
      : `<div class="gtoc lk">${ico(c.lockArt)}<span>???</span><span class="n">${esc(c.lock)}</span></div>`}))));
    for (const c of CHAPTERS) {
      const es = ENTRIES.filter(e => e.ch === c.id), op = es.filter(e => open_(G, e));
      if (!op.length) { pages.push({t: 'chapter', ch: c.id, locked: true, part: 0, html: `<div class="gcrumb">${t('guide.chapter')}</div><h1>???</h1><div class="glock">${ico(LOCK, 2, true)}<p>${esc(t('guide.chapter.locked', {n: c.lock}))}</p></div>`}); continue; }
      add({t: 'chapter', ch: c.id}, paginate(`<div class="gcrumb">${t('guide.chapter')}</div><h1>${ico(c.art, 2)}<span>${esc(c.name)}</span></h1>`, n => `<div class="gcrumb">${t('guide.chapter')}</div><div class="gcont">${esc(t('guide.cont', {title: c.name, n}))}</div>`,
        es.map(e => ({html: open_(G, e) ? `<button class="gtoc" data-gl="${e.id}">${ico(e.art)}<span>${esc(e.title.toUpperCase())}</span><span class="n">{{e:${e.id}}}</span></button>`
          : `<div class="gtoc lk">${ico(lockIcon(e))}<span>???</span><span class="n">${esc(lockText(e))}</span></div>`}))));
      for (const e of op) add({t: 'entry', ch: c.id, e}, paginate(`${crumb(c.id, c.name.toUpperCase())}<h1>${ico(e.art)}<span>${esc(e.title)}</span></h1>`,
        n => `${crumb(c.id, c.name.toUpperCase())}<div class="gcont">${esc(t('guide.cont', {title: e.title, n}))}</div>`, atomsOf(G, e)));
    }
    M.remove(); M = mg = null;
    pages.forEach((p, i) => { p.n = i; if (p.part === 0) { if (p.t === 'chapter') num.c[p.ch] = i; else if (p.t === 'entry') num.e[p.e.id] = i; } });
    return G;
  }
  const sizeNow = () => L.offsetWidth + 'x' + L.offsetHeight + (isOne() ? 'o' : 't');
  const chOf = id => CHAPTERS.find(c => c.id === id);
  const chapterPage = id => pages.find(p => p.t === 'chapter' && p.ch === id && p.part === 0);
  const entryPage = id => pages.find(p => p.t === 'entry' && p.e.id === id && p.part === 0) || (BY_ID[id] ? chapterPage(BY_ID[id].ch) : null);

  // ---- html of one page ----
  const mdLink = (G, t) => esc(t).replace(/\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g, (m, id, label) => {
    const e = BY_ID[id]; if (!e) return label || id;
    return `<button class="gl" data-gl="${id}">${open_(G, e) ? (label || esc(e.title)) : '???'}</button>`; });
  const fig = p => {
    if (p.plate) { if (!PLATES.has(p.plate)) return ''; const k = PW * 2 <= room && PH * 2 + 140 <= roomH ? 2 : 1;   // big only when the page is wide and tall enough (a landscape phone page is about 200px tall)
      return `<figure class="gfig"><div class="gfr"><img class="gplate" data-plate="${p.plate}" alt="" style="width:${PW * k}px;height:${PH * k}px" src="guide/${p.plate}.png${SRC}"></div><figcaption>${esc(p.cap)}</figcaption></figure>`; }
    const arts = (p.sp || []).filter(Boolean); if (!arts.length) return '';
    return `<figure class="gfig"><div class="gfr gsp">${arts.map(a => ico(a, 2, true)).join('')}</div><figcaption>${esc(p.cap)}</figcaption></figure>`;
  };
  const block = (G, b) => {
    if (typeof b === 'string') return `<p>${mdLink(G, b)}</p>`;
    if (b.tip) return `<div class="gt">${ico(STAR)}<span>${mdLink(G, b.tip)}</span></div>`;
    return '';
  };
  const fill = h => h.replace(/\{\{([ce]):([a-z0-9-]+)\}\}/g, (m, k, id) => num[k][id] === undefined ? '' : num[k][id]);
  function pageHtml(p) {
    if (!p) return '<div class="gin"></div>';
    if (p.t === 'cover') {
      return `<div class="gin gcover"><div class="gcv">${ico(BOOK, 4, true)}<h1>${t('guide.cover.title')}</h1><div class="gsub">${t('guide.cover.sub')}</div><div class="gsp2">${[FARMER.art, PETS.frog.art, PETS.raccoon.art].map(a => ico(a, 2, true)).join('')}</div>` +
        `<p>${esc(t('guide.cover.tagline'))}</p></div></div>`;
    }
    return `<div class="gin">${fill(p.html)}</div><div class="gno">${p.n}</div>`;
  }

  // ---- the shell, built once ----
  function shell() {
    root = document.createElement('div'); root.id = 'guide'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', t('guide.aria'));
    root.innerHTML = `<div class="gbook"><div class="ghead"><button class="tbtn" data-g="back"><span>${t('guide.back')}</span></button><button class="tbtn" data-g="toc"><span>${t('guide.contents')}</span></button>` +
      `<span class="gttl">${ico(BOOK)}${t('guide.title')}</span><button class="xbtn" data-g="close" aria-label="${esc(t('guide.close'))}">X</button></div>` +
      `<div class="gtabs"></div><div class="gspread"><div class="gpage L"></div><div class="gspine"></div><div class="gpage R"></div></div>` +
      `<div class="gfoot"><button class="tbtn" data-g="prev"><span>${t('guide.prev')}</span></button><span class="gpg"></span><button class="tbtn" data-g="next"><span>${t('guide.next')}</span></button></div></div>`;
    document.body.appendChild(root);
    L = root.querySelector('.L'); R = root.querySelector('.R'); spread = root.querySelector('.gspread'); tabsEl = root.querySelector('.gtabs');
    root.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) { if (e.target === root) close(); return; }
      const d = b.dataset; A.ui('click');
      if (d.g === 'close') close(); else if (d.g === 'back') back(); else if (d.g === 'toc') jump(pages[1]);
      else if (d.g === 'prev') step(-1); else if (d.g === 'next') step(1);
      else if (d.gt) jump(chapterPage(d.gt)); else if (d.gl) jump(entryPage(d.gl));
    });
  }

  // ---- showing a spread ----
  const span = () => isOne() ? 1 : 2;
  const align = i => Math.max(0, Math.min(pages.length - 1, i)) - (span() === 2 ? (Math.max(0, Math.min(pages.length - 1, i)) % 2) : 0);
  function paint(G) {
    root.classList.toggle('one', isOne());
    L.innerHTML = pageHtml(pages[cur], G); R.innerHTML = span() === 2 ? pageHtml(pages[cur + 1], G) : '';
    root.querySelectorAll('img[data-plate]').forEach(im => {   // a plate that failed to load disappears
      im.addEventListener('error', () => { const f = im.closest('figure'); if (f) f.remove(); });
      if (im.complete && !im.naturalWidth) im.closest('figure').remove();
    });
    const last = pages[Math.min(pages.length - 1, cur + span() - 1)], first = pages[cur], chId = (first.ch || last.ch);
    root.querySelector('.gpg').textContent = span() === 2 && pages[cur + 1] ? t('guide.page.range', {from: first.n, to: last.n, total: pages.length - 1}) : t('guide.page.one', {n: first.n, total: pages.length - 1});
    root.querySelector('[data-g="prev"]').disabled = cur <= 0; root.querySelector('[data-g="next"]').disabled = cur + span() >= pages.length;
    root.querySelector('[data-g="back"]').disabled = !hist.length;
    tabsEl.querySelectorAll('.gtab').forEach(t => t.classList.toggle('on', t.dataset.gt === chId));
  }
  function tabs() {
    tabsEl.innerHTML = CHAPTERS.map(c => `<button class="gtab" data-gt="${c.id}" ${c.open ? '' : 'data-lk="1" '}data-tip="${c.open ? esc(c.name) : '???'}" aria-label="${c.open ? esc(c.name) : esc(t('guide.locked'))}">${ico(c.open ? c.art : LOCK)}</button>`).join('');
  }
  // go to page index i (the leaf turns toward it); dir: -1 back, 1 forward, 0 by index
  function show(i, dir = 0, push = false) {
    const to = align(i); if (to === cur && !push) return;
    const old = cur; if (!dir) dir = to > old ? 1 : -1;
    const calmNow = calm() || !on;
    let leaf = null;
    if (!calmNow && to !== old) {
      const src = dir > 0 ? (span() === 2 ? R : L) : L;
      leaf = document.createElement('div'); leaf.className = 'gleaf ' + (dir > 0 ? 'n' : 'p'); leaf.innerHTML = src.innerHTML; leaf.style.background = 'var(--gp)';
    }
    if (push && to !== old) hist.push(old);
    cur = to; paint(g());
    if (leaf) { clearTimeout(leafT); spread.querySelectorAll('.gleaf').forEach(x => x.remove()); spread.appendChild(leaf); leafT = setTimeout(() => leaf.remove(), 290); leaf.addEventListener('animationend', () => leaf.remove()); }
  }
  const step = d => show(cur + d * span(), d);
  const jump = p => { if (p) show(p.n, 0, true); };
  const back = () => { const i = hist.pop(); if (i !== undefined) show(i, 0, false); };

  // ---- open / close ----
  function key(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } }
  function onResize() {
    if (!on || sizeNow() === sizeKey) return;
    const p = pages[cur], key = q => q.t + '|' + (q.ch || '') + '|' + (q.e ? q.e.id : ''); build();   // the pages are laid out again for the new size
    const same = pages.find(q => key(q) === key(p) && q.part === 0); cur = align(same ? same.n : 0); paint(g());
  }
  function open(id) {
    if (!root) {
      if (!document.getElementById('guideCss')) { const l = document.createElement('link'); l.id = 'guideCss'; l.rel = 'stylesheet'; l.href = 'css/guide.css' + SRC; document.head.appendChild(l); }
      shell();
    }
    const css = document.getElementById('guideCss');   // the pages are measured, so the style sheet must be in first
    if (!on && css && !css.sheet && !cssDead) { const again = () => open(id); css.addEventListener('load', again, {once: true}); css.addEventListener('error', () => { cssDead = true; again(); }, {once: true}); return true; }
    const first = !on; on = true; clearTimeout(root._sT); root.classList.remove('scr-out'); root.classList.add('on');
    if (first) { const G0 = g(); CHAPTERS.forEach(c => { c.open = ENTRIES.some(e => e.ch === c.id && open_(G0, e)); }); tabs(); build(); hist = [];   // tabs first: their rows set the page height that build() measures
      addEventListener('keydown', key, true); addEventListener('resize', onResize); }
    const p = id ? entryPage(id) : null;
    if (first) { cur = p ? align(p.n) : span() === 1 ? 1 : 0; paint(g()); } else if (p) show(p.n, 0, true);
    if (first) { void root.offsetWidth; root.classList.add('scr-in'); root._sT = setTimeout(() => root.classList.remove('scr-in'), 230); }   // fades in after the pages are measured (index.html .scr-in; its scale would change the measuring)
    return !id || !!p;
  }
  function close() {
    if (!on) return; on = false; clearTimeout(root._sT); root.classList.remove('scr-in'); root.classList.add('scr-out'); root._sT = setTimeout(() => root.classList.remove('on', 'scr-out'), 140); removeEventListener('keydown', key, true); removeEventListener('resize', onResize);
    spread.querySelectorAll('.gleaf').forEach(x => x.remove()); if (ctx.onClose) ctx.onClose();
  }
  return {open, close, get on() { return on; }, get page() { return pages[cur] ? pages[cur].n : 0; }, get pages() { return pages.length; }};
}
