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
  const top = (list, key) => list.filter((r) => r[key] != null).sort((a, b) => b[key] - a[key])[0] || null;

  return {
    recitation: top(eligible, 'recitation'),
    akhlaq: top(eligible, 'akhlaq'),
    overall: top(eligible, 'overall'),
    // Improvement only counts if the student actually got better.
    improved: top(rows.filter((r) => r.improvement != null && r.improvement > 0), 'improvement'),
  };
}
