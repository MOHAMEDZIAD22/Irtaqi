// Progress math: what a student has memorized, per juz, and when they may finish.
// Pure functions (data in, numbers out), so they are easy to test.
//
// What counts as memorized: every ayah recited in a "new", "near review" or "far review"
// part. Tajweed and Noorani Qaida lessons are reading, not memorization, so they do not count.

import { AYAH_PAGES, JUZ_STARTS } from './mushaf.js';
import { daysBetween } from './util.js';

const TOTAL_PAGES = 604;
const MEMO_PARTS = new Set(['new', 'near', 'far']);

// Global index of each surah's first ayah (Al-Fatihah 1 = index 0).
const SURAH_OFFSET = [];
let total = 0;
for (const pages of AYAH_PAGES) { SURAH_OFFSET.push(total); total += pages.length; }
const TOTAL_AYAHS = total; // 6236

// For each page: how many ayahs start on it (to turn ayahs into page fractions).
const AYAHS_ON_PAGE = new Array(TOTAL_PAGES + 1).fill(0);
const PAGE_OF = new Uint16Array(TOTAL_AYAHS);
AYAH_PAGES.forEach((pages, s) => pages.forEach((pg, a) => { PAGE_OF[SURAH_OFFSET[s] + a] = pg; AYAHS_ON_PAGE[pg]++; }));

// For each ayah: which juz (1..30).
const JUZ_OF = new Uint8Array(TOTAL_AYAHS);
const JUZ_SIZE = new Array(31).fill(0);
{
  const startIdx = JUZ_STARTS.map(([s, a]) => SURAH_OFFSET[s - 1] + a - 1);
  let j = 0;
  for (let i = 0; i < TOTAL_AYAHS; i++) {
    while (j < 30 && i >= (startIdx[j] ?? Infinity)) j++;
    JUZ_OF[i] = j;
    JUZ_SIZE[j]++;
  }
}

// Every ayah index covered by one recorded part.
function ayahsOfPart(p) {
  if (!p.surah || !AYAH_PAGES[p.surah - 1]) return [];
  const count = AYAH_PAGES[p.surah - 1].length;
  // A surah with no ayah numbers counts as the whole surah.
  const from = Math.max(1, Math.min(count, p.fromAyah ?? 1));
  const to = Math.max(from, Math.min(count, p.toAyah ?? (p.fromAyah != null ? from : count)));
  const out = [];
  for (let a = from; a <= to; a++) out.push(SURAH_OFFSET[p.surah - 1] + a - 1);
  return out;
}

// sessions: the app's session objects. today: 'YYYY-MM-DD'.
export function hifzProgress(sessions, today) {
  const firstDate = new Map(); // ayah index -> first date it was recited
  const sorted = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  for (const s of sorted) {
    for (const p of s.parts || []) {
      if (!MEMO_PARTS.has(p.part)) continue;
      for (const i of ayahsOfPart(p)) if (!firstDate.has(i)) firstDate.set(i, s.date);
    }
  }
  if (!firstDate.size) return null;

  let pages = 0;
  let recentPages = 0;
  const juz = new Array(31).fill(0);
  for (const [i, date] of firstDate) {
    const share = 1 / AYAHS_ON_PAGE[PAGE_OF[i]];
    pages += share;
    juz[JUZ_OF[i]]++;
    const age = daysBetween(date, today);
    if (age >= 0 && age < 28) recentPages += share;
  }

  // Pace over the last 4 weeks. The first week of records is not "new" memorization
  // (the teacher is entering what the student already knew), so wait for 3 weeks of history.
  const firstEver = sorted[0].date;
  const historyDays = daysBetween(firstEver, today);
  const pagesPerWeek = recentPages / 4;
  let finish = null;
  if (historyDays >= 21 && pagesPerWeek > 0.05 && pages < TOTAL_PAGES - 0.5) {
    const days = Math.ceil(((TOTAL_PAGES - pages) / pagesPerWeek) * 7);
    const [y, m, d] = today.split('-').map(Number);
    finish = new Date(y, m - 1, d + days);
  }
  return {
    pages,
    percent: (pages / TOTAL_PAGES) * 100,
    juz: juz.slice(1).map((n, k) => n / JUZ_SIZE[k + 1]), // 30 numbers from 0 to 1
    pagesPerWeek,
    finish,
    needMoreHistory: historyDays < 21,
  };
}

// Pages memorized for the first time between two dates (inclusive), for the monthly report.
export function pagesBetween(sessions, from, to) {
  const firstDate = new Map();
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const p of s.parts || []) {
      if (!MEMO_PARTS.has(p.part)) continue;
      for (const i of ayahsOfPart(p)) if (!firstDate.has(i)) firstDate.set(i, s.date);
    }
  }
  let pages = 0;
  for (const [i, date] of firstDate) if (date >= from && date <= to) pages += 1 / AYAHS_ON_PAGE[PAGE_OF[i]];
  return pages;
}

// Noorani Qaida: the highest lesson reached, out of the book's lesson count.
// The halaqa may cover part of the book (a level): first..last lesson, e.g. 4..9.
// Progress and the finish date count only that range.
export function qaidaProgress(sessions, totalLessons, today, firstLesson = 1) {
  const withLesson = sessions
    .flatMap((s) => (s.parts || []).filter((p) => p.lesson != null).map((p) => ({ date: s.date, lesson: p.lesson })))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!withLesson.length) return null;
  const now = Math.max(...withLesson.map((x) => x.lesson));
  const before = withLesson.filter((x) => daysBetween(x.date, today) >= 28);
  const then = before.length ? Math.max(...before.map((x) => x.lesson)) : withLesson[0].lesson;
  const historyDays = daysBetween(withLesson[0].date, today);
  const perWeek = (now - then) / Math.min(4, Math.max(1, historyDays / 7));
  let finish = null;
  if (historyDays >= 14 && perWeek > 0 && now < totalLessons) {
    const days = Math.ceil(((totalLessons - now) / perWeek) * 7);
    const [y, m, d] = today.split('-').map(Number);
    finish = new Date(y, m - 1, d + days);
  }
  const span = Math.max(1, totalLessons - firstLesson + 1);
  const done = Math.max(0, Math.min(span, now - firstLesson + 1));
  return { lesson: now, total: totalLessons, first: firstLesson, percent: (done / span) * 100, perWeek, finish, needMoreHistory: historyDays < 14 };
}

export const QURAN = { pages: TOTAL_PAGES, ayahs: TOTAL_AYAHS };

// Surahs the student memorized but has not recited for a while (oldest first).
// Used for the "Needs review" reminder. days = how long before a surah is "due".
export function revisionDue(sessions, today, days = 21) {
  const last = new Map(); // surah -> last date recited in any memorization part
  for (const s of sessions) {
    for (const p of s.parts || []) {
      if (!MEMO_PARTS.has(p.part) || !p.surah) continue;
      if (!last.has(p.surah) || last.get(p.surah) < s.date) last.set(p.surah, s.date);
    }
  }
  return [...last].map(([surah, date]) => ({ surah, date, daysAgo: daysBetween(date, today) }))
    .filter((x) => x.daysAgo >= days)
    .sort((a, b) => b.daysAgo - a.daysAgo);
}
