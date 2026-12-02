// Dev report (Binaya, 2026-12-02: "an easy way to capture the screen and message you from inside of the dev build").
// Loaded by dev.js (only with ?dev). F8 or the REPORT button opens a note box; SEND saves a screenshot of the whole tab plus a data snapshot
// to the dev server (tools/claude_dev_server.mjs -> reports/<folder>/) and copies one line for the Claude chat to the clipboard.
// __pp.dev.report(note, {canvasOnly}) does the same from a script (no box). The box and the button exist only for a person: not under
// Playwright (navigator.webdriver) and not in a ?test page, so tool screenshots never show them.
const MAX_INPUTS = 40, MAX_ERRS = 30, MAX_FRAMES = 120;
const $ = id => document.getElementById(id);
const safe = (f, d = null) => { try { const v = f(); return v === undefined ? d : v; } catch (e) { return d; } };
const plain = v => { try { return JSON.parse(JSON.stringify(v, (k, x) => typeof x === 'function' || (x && x.nodeType) ? undefined : typeof x === 'bigint' ? String(x) : x)); } catch (e) { return String(v).slice(0, 80); } };
const r2 = n => typeof n === 'number' && isFinite(n) ? Math.round(n * 100) / 100 : n;
const push = (list, v, max) => { list.push(v); if (list.length > max) list.shift(); };
const nextFrames = n => new Promise(res => { const f = () => --n <= 0 ? res() : requestAnimationFrame(f); requestAnimationFrame(f); });

// a short selector path: up to 4 ancestors, stops at an id
function selPath(el) {
  if (!el || el.nodeType !== 1) return '';
  const parts = [];
  for (let e = el, n = 0; e && e.nodeType === 1 && n < 4; e = e.parentElement, n++) {
    let p = e.tagName.toLowerCase();
    if (e.id) { parts.unshift(p + '#' + e.id); break; }
    const cls = (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
    if (cls.length) p += '.' + cls.join('.');
    if (e.dataset && e.dataset.act) p += '[' + e.dataset.act + ']';
    parts.unshift(p);
  }
  return parts.join(' > ');
}
const inDevUi = el => !!(el && el.closest && el.closest('#devrep'));

let pp = null, dev = null, started = false, ui = null;
const inputs = [], errs = [], frames = [], cpu = [];
const ptr = {x: null, y: null, at: 0};
let wantCanvas = null;          // set while the 3D canvas waits for the next drawn frame
let stream = null, video = null;

// ---------- always-on recorders (start with devreport) ----------
function record() {
  const fmt = a => a instanceof Error ? (a.stack || a.message || String(a)).slice(0, 400) : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch (e) { return String(a); } })();
  for (const k of ['error', 'warn']) {
    const orig = console[k];
    console[k] = function (...a) { push(errs, {kind: 'console.' + k, msg: a.map(x => String(fmt(x))).join(' ').slice(0, 500), at: Date.now()}, MAX_ERRS); return orig.apply(this, a); };
  }
  addEventListener('error', e => push(errs, {kind: 'error', msg: `${e.message} @${String(e.filename || '').split('/').pop()}:${e.lineno}`, at: Date.now()}, MAX_ERRS));
  addEventListener('unhandledrejection', e => push(errs, {kind: 'unhandledrejection', msg: String(fmt(e.reason)).slice(0, 500), at: Date.now()}, MAX_ERRS));
  const note = (type, e, extra) => {
    if (inDevUi(e.target)) return;
    push(inputs, {type, ...extra, target: selPath(e.target), x: e.clientX === undefined ? undefined : Math.round(e.clientX), y: e.clientY === undefined ? undefined : Math.round(e.clientY), at: Date.now()}, MAX_INPUTS);
  };
  const opt = {capture: true, passive: true};
  addEventListener('pointerdown', e => note('pointerdown', e, {button: e.button, pointer: e.pointerType}), opt);
  addEventListener('pointerup', e => note('pointerup', e, {button: e.button, pointer: e.pointerType}), opt);
  addEventListener('wheel', e => note('wheel', e, {dy: Math.round(e.deltaY)}), opt);
  addEventListener('keydown', e => note('keydown', e, {key: e.key, repeat: e.repeat || undefined}), opt);
  addEventListener('pointermove', e => { if (inDevUi(e.target)) return; ptr.x = Math.round(e.clientX); ptr.y = Math.round(e.clientY); ptr.at = Date.now(); }, opt);
  // frame times (a second rAF loop: dev only) and the CPU time of view.render (what the game's own frame spends submitting the 3D draw)
  let last = 0;
  const loop = t => { if (last && !document.hidden) push(frames, t - last, MAX_FRAMES); last = document.hidden ? 0 : t; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const view = pp.view, render = view.render;
  view.render = function (s, sel, draw) {
    const t = performance.now(), out = render.apply(this, arguments);   // frame-pacing-ok: measures CPU time only, never drives motion
    push(cpu, performance.now() - t, MAX_FRAMES);   // frame-pacing-ok
    if (wantCanvas && draw !== false) wantCanvas();   // same task as the draw: the canvas still holds the frame
    return out;
  };
}

// ---------- the data snapshot ----------
function snapshot(note) {
  const s = pp.s, view = pp.view, d = new Date(), now = Date.now();
  const u = safe(() => plain(pp.devUi), {}) || {};
  const stamp = safe(() => /\?v=([^"]+)/.exec(document.querySelector('script[type="importmap"]').textContent)[1]);
  const st = safe(() => dev.state(), {}) || {};
  const sel = {};
  if (u.selB != null) sel.building = safe(() => { const b = s.buildings.find(b => b.id === u.selB); return b ? {kind: b.kind, x: b.x, z: b.z} : u.selB; });
  if (u.selected != null) sel.pet = safe(() => { const a = s.agents.find(a => a.id === u.selected); return a ? {kind: a.kind, name: a.name, x: r2(a.x), z: r2(a.z), mode: a.mode} : u.selected; });
  if (u.selP != null) sel.plot = u.selP;
  if (u.selCard != null) sel.card = u.selCard;
  const sorted = frames.slice().sort((a, b) => a - b), avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, cs = cpu.slice().sort((a, b) => a - b);
  const gl = safe(() => view.gl), dbg = gl && safe(() => gl.getExtension('WEBGL_debug_renderer_info'));
  const html = document.documentElement;
  // the pointer: where it was last over the game (not over this tool), the thing under it, and the world cell
  const px = ptr.x, py = ptr.y, pick = px === null ? null : safe(() => view.pick(px, py));
  const under = px === null ? null : safe(() => document.elementsFromPoint(px, py).find(e => !inDevUi(e)));
  const panels = [];
  for (const el of [...document.body.children, ...(safe(() => $('strip').children, []))]) {
    if (!el.id || /^(devrep|boot|desk|view)/.test(el.id) || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
    if (!safe(() => el.checkVisibility({checkVisibilityCSS: true}), true)) continue;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
    panels.push({id: el.id, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 100)});
  }
  const prefs = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('bramble.pref.')) prefs[k] = String(localStorage.getItem(k)).slice(0, 200); }
  if (st.plots) { st.plotCount = st.plots.length; st.plots = st.plots.slice(0, 60); }
  if (st.roads) { st.roadCount = st.roads.length; delete st.roads; }
  return {
    time: {iso: d.toISOString(), local: d.toLocaleString('sv-SE')},
    url: location.href, version: (stamp || '').split('-')[0] || null, stamp, verLabel: safe(() => $('ver').textContent), ua: navigator.userAgent,
    viewport: {w: innerWidth, h: innerHeight}, dpr: devicePixelRatio,
    ui: {zoom: window.uiZ, size: window.uiSize, want: window.uiWant, pxDev: window.uiPxDev, rectZ: window.rectZ, pref: localStorage.getItem('bramble.pref.ui')},
    htmlClasses: [...html.classList],
    gfx: safe(() => plain(view.gfx)), backend: {api: gl ? (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? 'WebGL2' : 'WebGL') : null, gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null},
    perf: {
      fps: frames.length ? r2(1000 / avg(frames)) : null, frameMsAvg: r2(avg(frames)), frameMsWorst: r2(sorted[sorted.length - 1]), frameSamples: frames.length,
      renderCpuMsAvg: r2(avg(cpu)), renderCpuMsWorst: r2(cs[cs.length - 1]), gpuMs: null,   // GPU time is not measured in the WebGL build
      drawCalls: safe(() => view.drawCalls), triangles: safe(() => view.triangles), mem: safe(() => plain(view.mem)), programs: safe(() => view.programs),
    },
    camera: safe(() => { const c = view.cam; return {x: r2(c.x), z: r2(c.z), yaw: r2(c.yaw), pitch: r2(c.pitch), dist: r2(c.dist)}; }),
    game: s ? {day: st.day, dayPart: st.dayPart, coins: st.coins, food: st.food, tut: s.tut, time: r2(s.time)} : null,
    tool: u.tool ?? null,
    menu: {open: !!u.menuOpen, tab: u.tab ?? null, subTab: u.dtab ?? null, gridScroll: u.gridScroll ?? null, titled: !!u.titled, uiHidden: !!u.uiHidden},
    selection: sel,
    panels,
    pointer: px === null ? null : {x: px, y: py, agoMs: now - ptr.at, element: selPath(under), cell: pick && pick.tile ? {x: pick.tile.x, z: pick.tile.z} : null,
      building: pick && pick.building ? {kind: pick.building.kind, x: pick.building.x, z: pick.building.z} : null, agent: pick && pick.agent ? {kind: pick.agent.kind, name: pick.agent.name} : null, critter: pick && pick.critter ? plain(pick.critter) : null},
    inputs: inputs.map(i => ({...i, agoMs: now - i.at, at: undefined})),
    errors: errs.map(e => ({...e, agoMs: now - e.at, at: undefined})),
    events: safe(() => plain(dev.events(false).slice(-50)), []),
    state: plain(st),
    prefs,
  };
}

// ---------- the picture ----------
async function ensureStream() {
  if (stream && stream.getVideoTracks().some(t => t.readyState === 'live') && video && video.videoWidth) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) throw new Error('getDisplayMedia is missing');
  if (!(navigator.userActivation && navigator.userActivation.isActive)) throw new Error('no click or key press to ask with');
  stream = await navigator.mediaDevices.getDisplayMedia({video: {displaySurface: 'browser'}, preferCurrentTab: true, selfBrowserSurface: 'include', audio: false});
  for (const t of stream.getVideoTracks()) t.addEventListener('ended', () => { stream = null; });
  if (!video) {
    video = document.createElement('video'); video.muted = true; video.playsInline = true; video.setAttribute('aria-hidden', 'true');
    video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';   // in the page: a detached video can stall
    document.body.appendChild(video);
  }
  video.srcObject = stream; await video.play();
  for (let i = 0; i < 40 && !video.videoWidth; i++) await new Promise(r => setTimeout(r, 50));
  if (!video.videoWidth) throw new Error('the tab capture gave no picture');
}
const freshVideoFrame = () => new Promise(res => {
  let done = false; const fin = () => { if (!done) { done = true; res(); } };
  setTimeout(fin, 500); if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(fin);
});
async function grabTab(hide) {
  await ensureStream();
  hide(true); await nextFrames(2); await freshVideoFrame(); await freshVideoFrame();
  const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c;
}
function grabCanvas() {   // the 3D view alone, read in the same task as its draw (the canvas does not keep its picture)
  return new Promise((res, rej) => {
    const cv = $('view'), timer = setTimeout(() => { wantCanvas = null; rej(new Error('no frame was drawn in 3 s (hidden tab or paused page)')); }, 3000);
    wantCanvas = () => {
      clearTimeout(timer); wantCanvas = null;
      const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const g = c.getContext('2d');
      const sky = g.createLinearGradient(0, 0, 0, c.height); sky.addColorStop(0, '#8fc4e3'); sky.addColorStop(1, '#d4e8dc'); g.fillStyle = sky; g.fillRect(0, 0, c.width, c.height);   // the page's sky shows through the see-through canvas
      g.drawImage(cv, 0, 0); res(c);
    };
    if (pp.test && pp.step) { try { pp.step(1); } catch (e) { clearTimeout(timer); wantCanvas = null; rej(e); } }   // a ?test page has no frame loop
  });
}
const toPng = c => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('the picture could not be saved')), 'image/png'));
const toB64 = async blob => { const a = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };

// ---------- the report ----------
const oneLine = s => String(s || '').replace(/\s+/g, ' ').trim();
async function copy(text) {
  if (navigator.webdriver) return false;
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* the page lacks focus or a click: try the old way */ }
  const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} ta.remove(); return ok;
}
export async function report(note = '', opts = {}) {
  note = String(note || '');
  const hide = on => { if (ui) ui.root.classList.toggle('dr-snap', on); };
  const data = snapshot(note);   // the data is read at the moment of SEND, before the tool hides itself
  let canvas = null, method = '', why = '';
  if (!opts.canvasOnly) { try { canvas = await grabTab(hide); method = 'getDisplayMedia: the whole tab (3D view and HTML UI)'; } catch (e) { why = String(e && e.message || e); } }
  if (!canvas) { try { hide(true); await nextFrames(1); canvas = await grabCanvas(); method = 'canvas only: the 3D view without the HTML UI' + (why ? ` (tab capture failed: ${why})` : ''); } finally { hide(false); } }
  hide(false);
  data.method = method;
  const blob = await toPng(canvas), b64 = await toB64(blob), save = safe(() => dev.save(), '');
  const body = JSON.stringify({note, report: data, save, png: b64, method});
  let where = '', line = '';
  try {
    const r = await fetch('/__report', {method: 'POST', headers: {'Content-Type': 'application/json'}, body});
    const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || 'HTTP ' + r.status);
    where = j.folder; line = `Dev report ${where}${note ? ': ' + oneLine(note) : ''}`;
  } catch (e) {   // no dev server here (the live site): one file in Downloads, picture inside as a data URL
    const d = new Date(), p = n => String(n).padStart(2, '0'), file = `claude_bramble_report_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.json`;
    if (!navigator.webdriver) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({note, report: data, save, screen: 'data:image/png;base64,' + b64})], {type: 'application/json'})); a.download = file;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }
    where = 'Downloads/' + file; line = `Dev report in ${where}${note ? ': ' + oneLine(note) : ''}`;
  }
  const copied = await copy(line);
  if (ui) ui.toast(where, line, copied);
  return where;
}

// ---------- the box, the button and the toast (for a person only) ----------
const CSS = `
#devrep{position:fixed;inset:0;z-index:8;pointer-events:none}
#devrep.dr-snap,#devrep.dr-snap *{visibility:hidden!important;animation:none!important;transition:none!important}
#devrep>*{pointer-events:auto}
#devrepBtn{display:none;position:fixed;right:16px;bottom:12px;width:auto;margin:0;padding:6px 12px;font:16px/16px var(--f-small);color:var(--ink)}
#devrepBtn.on{display:flex}
html.mq-narrow #devrepBtn,html.mq-land #devrepBtn{bottom:calc(var(--hb,110px) + 16px);right:10px}
#devrepDlg{display:none;position:fixed;right:16px;bottom:56px;width:min(360px,calc(100% - 32px));padding:12px;--ax:0;--ay:12px}
#devrepDlg.on{display:block}
html.mq-narrow #devrepDlg,html.mq-land #devrepDlg{bottom:auto;top:12px;right:12px;width:min(360px,calc(100% - 24px))}
#devrepDlg .dr-h{font:16px/24px var(--f-small);margin:0 0 8px;color:var(--head)}
#devrepDlg textarea{display:block;box-sizing:border-box;width:100%;height:112px;margin:0 0 12px;padding:8px;resize:none;border:0;border-radius:0;background:var(--sel);color:var(--ink);font:16px/24px var(--f-body);box-shadow:inset 0 0 0 2px var(--wood);outline:none}
#devrepDlg textarea:focus{box-shadow:inset 0 0 0 2px var(--gold)}
#devrepDlg .dr-b{display:flex;gap:8px}
#devrepDlg .tbtn{flex:1;justify-content:center;margin:0;min-height:36px}
#devrepToast{display:none;position:fixed;right:16px;bottom:56px;max-width:min(340px,calc(100% - 32px));padding:8px 14px;background:var(--dark);color:var(--paper);box-shadow:0 0 0 2px var(--wood);cursor:pointer;--ax:16px;--ay:0;word-break:break-word}
#devrepToast.on{display:block}
html.mq-narrow #devrepToast,html.mq-land #devrepToast{bottom:auto;top:12px;right:10px}
`;
function show(el, on) {   // the same short slide and fade as the game's own panels (.a-in / .a-out)
  const vis = el.classList.contains('on') && !el.classList.contains('a-out'); if (on === vis) return;
  clearTimeout(el._aT); el.classList.remove('a-in', 'a-out');
  if (on) { el.classList.add('on'); void el.offsetWidth; el.classList.add('a-in'); el._aT = setTimeout(() => el.classList.remove('a-in'), 250); }
  else { el.classList.add('a-out'); el._aT = setTimeout(() => el.classList.remove('on', 'a-out'), 150); }
}
function buildUi() {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const root = document.createElement('div'); root.id = 'devrep';
  root.innerHTML = '<button id="devrepBtn" class="tbtn" type="button">REPORT</button>'
    + '<div id="devrepDlg" class="panel" role="dialog" aria-label="Dev report"><div class="dr-h">DEV REPORT</div><textarea id="devrepNote" maxlength="2000" placeholder="What do you see?"></textarea>'
    + '<div class="dr-b"><button class="tbtn dr-send" type="button">SEND</button><button class="tbtn dr-cancel" type="button">CANCEL</button></div></div>'
    + '<div id="devrepToast" class="pf" role="status"></div>';
  document.body.appendChild(root);
  const btn = $('devrepBtn'), dlg = $('devrepDlg'), ta = $('devrepNote'), tst = $('devrepToast'), isOpen = () => dlg.classList.contains('on') && !dlg.classList.contains('a-out');
  let busy = false, toastT = 0, toastLine = '';
  const open = () => { if (busy) return; show(dlg, true); setTimeout(() => ta.focus(), 30); };
  const close = () => { show(dlg, false); ta.blur(); };
  const send = async () => {
    if (busy) return; busy = true; const note = ta.value; ta.value = '';
    dlg.classList.remove('on', 'a-in', 'a-out');   // gone at once: the picture must not show it
    try { await report(note); }
    catch (e) { console.warn('dev report failed:', e); ui.toast('', 'Report failed: ' + String(e && e.message || e), false); }
    finally { busy = false; }
  };
  for (const ev of ['pointerdown', 'pointerup', 'click', 'wheel', 'contextmenu', 'dblclick']) root.addEventListener(ev, e => e.stopPropagation());   // clicks here never reach the farm
  btn.addEventListener('click', () => isOpen() ? close() : open());
  dlg.querySelector('.dr-send').addEventListener('click', send);
  dlg.querySelector('.dr-cancel').addEventListener('click', close);
  for (const ev of ['keydown', 'keyup', 'keypress']) ta.addEventListener(ev, e => {   // typing here never reaches the game's keys
    e.stopPropagation();
    if (ev !== 'keydown') return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); }
  });
  addEventListener('keydown', e => { if (e.key === 'F8' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); isOpen() ? close() : open(); } }, true);
  tst.addEventListener('click', async () => { if (toastLine) await copy(toastLine); clearTimeout(toastT); show(tst, false); });
  setTimeout(() => show(btn, true), 400);
  return {
    root,
    toast(where, line, copied) {
      toastLine = line; tst.textContent = where ? `Report saved: ${where}${copied ? ' (copied)' : ''}` : line;
      clearTimeout(toastT); show(tst, false); setTimeout(() => show(tst, true), 160); toastT = setTimeout(() => show(tst, false), 7000);
    },
  };
}

export function startReport(pp0, dev0) {
  if (started) return {report};
  started = true; pp = pp0; dev = dev0;
  record();
  const q = new URLSearchParams(location.search);
  if (q.has('dev') && !q.has('test') && !navigator.webdriver) ui = buildUi();
  return {report};
}
