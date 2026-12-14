// Checks a session before it is saved, so wrong numbers never reach the database
// (and never get stuck in the offline outbox because the server refuses them).
// Returns null when everything is fine, or { scope, key, error } for the first problem:
//   scope: 'part:new' | 'part:near' | 'part:far' | 'part:main' | 'next' | 'session'
//   key:   the field (surah, fromAyah, toAyah, score, ...)
//   error: an i18n key (errAyahRange, errScoreRange, ...)
// The same function is used by the record form (to point at the field) and by store.saveSession
// in js/store.js (as a last guard, for any other caller).

import { SURAHS } from './surahs.js';

const isInt = (n) => Number.isInteger(n);

function checkRange(scope, data, { needSurah }) {
  const { surah, fromAyah, toAyah } = data;
  const hasAyah = fromAyah != null || toAyah != null;
  if (surah == null) {
    if (needSurah && hasAyah) return { scope, key: 'surah', error: 'errNeedSurah' };
    return null;
  }
  const s = SURAHS[surah - 1];
  if (!isInt(surah) || !s) return { scope, key: 'surah', error: 'errSurah' };
  const count = s[3];
  for (const key of ['fromAyah', 'toAyah']) {
    const v = data[key];
    if (v == null) continue;
    if (!isInt(v) || v < 1 || v > count) return { scope, key, error: 'errAyahMax', n: count };
  }
  if (fromAyah != null && toAyah != null && fromAyah > toAyah) return { scope, key: 'toAyah', error: 'errAyahOrder' };
  return null;
}

export function validateSession(session, { program, qaidaLessons = 60, qaidaStart = 1 } = {}) {
  const first = qaidaStart || 1;
  for (const p of session.parts || []) {
    const scope = `part:${p.part}`;
    if (program === 'qaida') {
      if (p.lesson != null && (!isInt(p.lesson) || p.lesson < first || p.lesson > qaidaLessons)) return { scope, key: 'lesson', error: 'errLesson', n: qaidaLessons, a: first };
      if (p.page != null && (!isInt(p.page) || p.page < 1 || p.page > 200)) return { scope, key: 'page', error: 'errPage' };
    } else {
      const r = checkRange(scope, p, { needSurah: true });
      if (r) return r;
    }
    if (p.score != null && (p.score < 0 || p.score > 100)) return { scope, key: 'score', error: 'errScoreRange' };
    for (const key of ['mistakesHifz', 'mistakesTajweed']) {
      if (p[key] != null && (!isInt(p[key]) || p[key] < 0 || p[key] > 999)) return { scope, key, error: 'errMistakes' };
    }
  }
  const n = session.next;
  if (n) {
    if (program === 'qaida') {
      if (n.lesson != null && (!isInt(n.lesson) || n.lesson < first || n.lesson > qaidaLessons)) return { scope: 'next', key: 'lesson', error: 'errLesson', n: qaidaLessons, a: first };
      if (n.page != null && (!isInt(n.page) || n.page < 1 || n.page > 200)) return { scope: 'next', key: 'page', error: 'errPage' };
    } else {
      const r = checkRange('next', n, { needSurah: true });
      if (r) return r;
    }
  }
  if (session.akhlaq != null && (!isInt(session.akhlaq) || session.akhlaq < 0 || session.akhlaq > 10)) {
    return { scope: 'session', key: 'akhlaq', error: 'errAkhlaq' };
  }
  return null;
}
