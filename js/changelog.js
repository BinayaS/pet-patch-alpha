// What's new: one entry per released version, newest first. Written for players: plain short sentences.
// To add a release, put a new entry on top (v, date, title, 2-6 items).
import {t, has} from './text.js';
// the title and the items of every release live in lang/<lang>/changelog.json: changelog.<version with _>.title and .1, .2, ...
const entry = (v, date) => {
  const k = 'changelog.' + v.replace(/[^0-9A-Za-z]+/g, '_'), items = [];
  for (let i = 1; has(k + '.' + i); i++) items.push(t(k + '.' + i));
  return {v, date, title: t(k + '.title'), items};
};
export const CHANGELOG = [
  entry('1.40.0', '2026-12-02'),
  entry('1.39.1', '2026-12-01'),
  entry('1.39.0', '2026-12-01'),
  entry('1.38.0', '2026-12-01'),
  entry('1.37.0', '2026-12-01'),
  entry('1.36.0', '2026-12-01'),
  entry('1.35.1', '2026-12-01'),
  entry('1.35.0', '2026-12-01'),
  entry('1.34.0', '2026-11-30'),
  entry('1.33.0', '2026-11-30'),
  entry('1.32.0', '2026-11-29'),
  entry('1.31.0', '2026-11-29'),
  entry('1.30.0', '2026-11-28'),
  entry('1.29.2', '2026-11-28'),
  entry('1.29.1', '2026-11-28'),
  entry('1.29.0', '2026-11-28'),
  entry('1.28.0', '2026-11-28'),
  entry('1.27.1', '2026-11-28'),
  entry('1.27.0', '2026-11-28'),
  entry('1.26.0', '2026-11-28'),
  entry('1.25.0', '2026-11-28'),
  entry('1.24.0', '2026-11-28'),
  entry('1.23.0', '2026-11-28'),
  entry('1.22.0', '2026-11-28'),
  entry('1.21.0', '2026-11-28'),
  entry('1.20.0', '2026-11-28'),
  entry('1.19.0', '2026-11-28'),
  entry('1.18.0', '2026-11-27'),
  entry('1.17.0', '2026-11-27'),
  entry('1.16.0', '2026-11-27'),
  entry('1.15.0', '2026-11-27'),
  entry('1.14.0', '2026-11-27'),
  entry('1.13.0', '2026-11-27'),
  entry('1.11.0', '2026-11-27'),
  entry('1.10.0', '2026-11-27'),
  entry('1.8.0', '2026-11-27'),
  entry('1.6.0', '2026-11-27'),
  entry('1.5.0', '2026-11-27'),
  entry('1.0 to 1.4', '2026-11-26'),
];
