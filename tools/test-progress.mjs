// Tests for the juz map and khatm calculator. Run: node tools/test-progress.mjs
import assert from 'node:assert/strict';
import { hifzProgress, qaidaProgress, QURAN } from '../js/progress.js';
import { SURAHS } from '../js/surahs.js';

assert.equal(QURAN.ayahs, 6236);
// Whole Quran recited -> 604 pages, every juz full.
const all = [{ date: '2026-01-01', parts: SURAHS.map(([n, , , c]) => ({ part: 'new', surah: n, fromAyah: 1, toAyah: c })) }];
const full = hifzProgress(all, '2026-12-13');
assert.ok(Math.abs(full.pages - 604) < 0.01, `pages ${full.pages}`);
assert.ok(full.juz.every((x) => Math.abs(x - 1) < 1e-9));
// Juz Amma only (78..114) -> juz 30 full, others empty, about 23 pages.
const amma = [{ date: '2026-01-01', parts: SURAHS.filter(([n]) => n >= 78).map(([n, , , c]) => ({ part: 'new', surah: n, fromAyah: 1, toAyah: c })) }];
const a = hifzProgress(amma, '2026-12-13');
assert.equal(a.juz[29], 1);
assert.equal(a.juz[28], 0);
assert.ok(a.pages > 22 && a.pages < 24, `amma pages ${a.pages}`);
// Tajweed/qaida parts do not count as memorization.
assert.equal(hifzProgress([{ date: '2026-01-01', parts: [{ part: 'main', surah: 1, fromAyah: 1, toAyah: 7 }] }], '2026-12-13'), null);
// Pace: 1 page a week for 8 weeks -> finish date exists and is years away.
const steady = Array.from({ length: 56 }, (_, i) => {
  const d = new Date(2026, 9, 19 + i); const iso = d.toISOString().slice(0, 10);
  return { date: iso, parts: [{ part: 'new', surah: 2, fromAyah: 1 + Math.floor(i / 7) * 6, toAyah: 6 + Math.floor(i / 7) * 6 }] };
});
const st = hifzProgress(steady, '2026-12-13');
assert.ok(st.finish instanceof Date && st.finish.getFullYear() > 2030, `finish ${st.finish}`);
// Qaida: lesson 3 four weeks ago, lesson 7 today, book of 17 -> finish in about 10 weeks.
const q = qaidaProgress([{ date: '2026-11-15', parts: [{ part: 'main', lesson: 3 }] }, { date: '2026-12-13', parts: [{ part: 'main', lesson: 7 }] }], 17, '2026-12-13');
assert.equal(q.lesson, 7);
assert.ok(q.finish && q.finish > new Date(2027, 1, 1) && q.finish < new Date(2027, 2, 15), `qaida finish ${q.finish}`);
console.log('progress OK');
