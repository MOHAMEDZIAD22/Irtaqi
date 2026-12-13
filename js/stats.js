// Leaderboard math. Pure functions: data in, results out. Easy to test.

import { average, daysBetween } from './util.js';

// Score of one session = average of its parts' scores (new, near review, far review...).
export function sessionScore(session) {
  return average((session.parts || []).map((p) => p.score));
}

// period: 'today' or 'week'. today = 'YYYY-MM-DD' (passed in, never cached).
export function leaderboard(students, sessions, period, today) {
  const inPeriod = (s) => {
    const age = daysBetween(s.date, today);
    return period === 'today' ? age === 0 : age >= 0 && age < 7;
  };
  // Fairness rule: in a week, a student needs at least 2 sessions to be ranked.
  const minSessions = period === 'today' ? 1 : 2;

  const rows = students.map((st) => {
    const mine = sessions.filter((s) => s.studentId === st.id);
    const now = mine.filter(inPeriod);
    const recitation = average(now.map(sessionScore));
    const akhlaq = average(now.map((s) => s.akhlaq));
    // Overall = 60% recitation + 40% akhlaq (akhlaq /10 turned into /100).
    const overall = recitation != null && akhlaq != null ? 0.6 * recitation + 0.4 * akhlaq * 10 : null;

    // Most improved: this week's average minus the average of the 3 weeks before.
    const thisWeek = mine.filter((s) => { const a = daysBetween(s.date, today); return a >= 0 && a < 7; });
    const before = mine.filter((s) => { const a = daysBetween(s.date, today); return a >= 7 && a < 28; });
    const improvement = thisWeek.length >= 2 && before.length >= 1
      ? average(thisWeek.map(sessionScore)) - average(before.map(sessionScore))
      : null;

    return { student: st, count: now.length, recitation, akhlaq, overall, improvement };
  });

  const eligible = rows.filter((r) => r.count >= minSessions);
  // Improvement only counts if the student actually got better.
  const improvedRows = rows.filter((r) => r.improvement != null && r.improvement > 0);

  // Spread the awards: one award per student, so more children have something to aim for.
  // Awards are given in this order; a student who already won is skipped, unless nobody
  // else qualifies. Ties go to the smaller id, so the parent page (database) agrees.
  // The same rule lives in supabase/migration_011_spread_awards.sql: change both together.
  const byIdThen = (key) => (a, b) => (b[key] - a[key]) || (a.student.id < b.student.id ? -1 : a.student.id > b.student.id ? 1 : 0);
  const taken = new Set();
  const out = {};
  for (const [key, list] of [['overall', eligible], ['recitation', eligible], ['akhlaq', eligible], ['improved', improvedRows]]) {
    const field = key === 'improved' ? 'improvement' : key;
    const ranked = list.filter((r) => r[field] != null).sort(byIdThen(field));
    const pick = ranked.find((r) => !taken.has(r.student.id)) || ranked[0] || null;
    if (pick) taken.add(pick.student.id);
    out[key] = pick;
  }
  return out;
}

// Stars motivate the young ones. Per session: 90%+ = 3 stars, 80%+ = 2, 70%+ = 1,
// and +1 for perfect akhlaq (10/10).
export function sessionStars(session) {
  const sc = sessionScore(session);
  let n = sc == null ? 0 : sc >= 90 ? 3 : sc >= 80 ? 2 : sc >= 70 ? 1 : 0;
  if (session.akhlaq === 10) n += 1;
  return n;
}

export function starsTotal(sessions) {
  return sessions.reduce((sum, s) => sum + sessionStars(s), 0);
}

// Stars per student in the last 7 days, most first.
export function weeklyStars(students, sessions, today) {
  return students.map((st) => ({
    student: st,
    stars: starsTotal(sessions.filter((s) => s.studentId === st.id && daysBetween(s.date, today) >= 0 && daysBetween(s.date, today) < 7)),
  })).filter((r) => r.stars > 0).sort((a, b) => b.stars - a.stars);
}
