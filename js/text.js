// All player-visible text (Binaya, 2026-11-28: "all the text in the game ... sourced from text files, so we can easily do
// translations and fix any text"). The text lives in public/lang/<lang>/<file>.json, one flat {key: text} object per file;
// keys start with the file name ("ui.menu.close" lives in ui.json). Code never writes player text itself: it calls
//   t('ui.menu.close')                      -> "Close"
//   t('sim.toast.sold', {n: 3, item: name}) -> "Sold 3 Carrots" from "Sold {n} {item}"
// Rules for text files: plain text, {name} placeholders for values, no HTML except <b>..</b> and <br>; icons and markup stay
// in code. A key missing in a translation falls back to English; a key missing in English shows the key itself (and the
// sim test fails). Language: ?lang=xx in the address, else the saved preference bramble.pref.lang, else en.
// ?lang=pseudo shows English with vowels swapped for digits (A->4, E->3, I->1, O->0): any text that still looks normal on a
// screenshot in that mode is hard-coded and must move to a text file.
export const FILES = ['ui', 'data', 'sim', 'view', 'battle', 'route', 'arcade', 'guide', 'changelog'];
const NODE = typeof process !== 'undefined' && !!(process.versions && process.versions.node) && typeof window === 'undefined';

async function readLang(lang) {
  const parts = await Promise.all(FILES.map(async f => {
    try {
      if (NODE) {
        const fs = await import('node:fs'), {fileURLToPath} = await import('node:url');
        return JSON.parse(fs.readFileSync(fileURLToPath(new URL(`../lang/${lang}/${f}.json`, import.meta.url)), 'utf8'));
      }
      // the module's own ?v= build stamp keeps the text files in step with the code
      const r = await fetch(new URL(`../lang/${lang}/${f}.json${new URL(import.meta.url).search}`, import.meta.url));
      return r.ok ? await r.json() : {};
    } catch (e) { if (lang === 'en') console.error('text: cannot read', lang, f, e); return {}; }
  }));
  return Object.assign({}, ...parts);
}

function pick() {
  if (NODE) return 'en';
  try { const q = new URLSearchParams(location.search).get('lang'); if (q) return q; } catch (e) {}
  try { return localStorage.getItem('bramble.pref.lang') || 'en'; } catch (e) { return 'en'; }
}

export const LANG = pick();
export const EN = await readLang('en');
const PSEUDO = {a: '4', e: '3', i: '1', o: '0', A: '4', E: '3', I: '1', O: '0'};
const pseudo = s => s.replace(/(<[^>]*>|\{\w+\})|[aeioAEIO]/g, (m, keep) => keep || PSEUDO[m]);
const CUR = LANG === 'en' ? EN : LANG === 'pseudo' ? Object.fromEntries(Object.entries(EN).map(([k, v]) => [k, pseudo(v)])) : {...EN, ...await readLang(LANG)};
export const missing = new Set();

// t(key, vars): the text for key, with {name} replaced by vars.name
export function t(key, vars) {
  let s = CUR[key];
  if (s == null) { missing.add(key); return key; }
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => vars[k] != null ? vars[k] : m);
  return s;
}
// has(key): true when the key exists (for optional text, like a description some items do not have)
export const has = key => CUR[key] != null;
