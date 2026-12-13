// Director dashboard (all halaqat at a glance).
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { isDemo } from '../config.js';
import { t } from '../i18n.js';
import { backupCard, wireBackup } from './school.js';
import { sessionScore } from '../stats.js';
import { $, app, countStudents, dn, fmt, state, toast, topbar } from '../ui.js';
import { dateToISO, esc, todayISO } from '../util.js';

// ---------- Director dashboard ----------

export async function renderDashboard() {
  const school = isDemo() ? null : await store.account.currentSchool();
  if (school && school.role === 'teacher') { toast(t('onlyManagers'), true); location.hash = '#/'; return; }
  const today = todayISO();
  const [y, m, d] = today.split('-').map(Number);
  const weekStart = dateToISO(new Date(y, m - 1, d - 6));
  const halaqat = await store.listHalaqat();
  const rows = await Promise.all(halaqat.map(async (h) => {
    const students = await store.listStudents(h.id);
    const sessions = await store.listSessionsForHalaqa(h.id);
    const att = await store.listAttendanceForHalaqa(h.id, weekStart);
    const week = sessions.filter((s) => s.date >= weekStart && s.date <= today);
    const scores = week.map(sessionScore).filter((x) => x != null);
    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    const came = att.filter((a) => a.status !== 'absent').length;
    const rate = att.length ? (came / att.length) * 100 : null;
    const last = sessions.reduce((mx, s) => (s.date > mx ? s.date : mx), '');
    const since = last ? Math.round((Date.parse(today) - Date.parse(last)) / 864e5) : null;
    // Students whose average this week fell 10+ points below the 3 weeks before.
    const before = (sid) => sessions.filter((s) => s.studentId === sid && s.date < weekStart && Date.parse(s.date) >= Date.parse(weekStart) - 21 * 864e5);
    const declining = students.filter((st) => {
      const now = week.filter((s) => s.studentId === st.id).map(sessionScore).filter((x) => x != null);
      const old = before(st.id).map(sessionScore).filter((x) => x != null);
      if (!now.length || !old.length) return false;
      return now.reduce((a, b) => a + b, 0) / now.length < old.reduce((a, b) => a + b, 0) / old.length - 10;
    });
    return { h, students, week, avg, rate, since, declining };
  }));
  const card = (r) => `
    <a class="card" href="#/h/${r.h.id}" style="display:block">
      <div class="row"><strong class="grow">${esc(dn(r.h))}</strong><span class="pill">${t(`prog_${r.h.program}`)}</span></div>
      <div class="dash-grid">
        <div><b>${r.students.length}</b><span>${t('students')}</span></div>
        <div><b>${r.week.length}</b><span>${t('sessionsWeek')}</span></div>
        <div><b>${r.rate != null ? `${Math.round(r.rate)}%` : '–'}</b><span>${t('attendanceRate')}</span></div>
        <div><b>${r.avg != null ? `${fmt(r.avg)}%` : '–'}</b><span>${t('averageScore')}</span></div>
      </div>
      <div class="small ${r.since == null || r.since > 2 ? 'warn' : 'muted'}">${r.since == null ? t('noRecordsYet') : r.since === 0 ? t('recordedToday') : t('lastRecorded').replace('{n}', r.since)}</div>
      ${r.declining.length ? `<div class="small warn">⚠︎ ${t('declining')}: ${r.declining.map((x) => esc(dn(x))).join('، ')}</div>` : ''}
    </a>`;
  const totalStudents = rows.reduce((a, r) => a + r.students.length, 0);
  app.innerHTML = `
    ${topbar(t('dashboard'), '#/')}
    <main>
      <div class="muted" style="margin-bottom:10px">${school ? esc(dn(school)) + ' · ' : ''}${halaqat.length} ${t('halaqat')} · ${countStudents(totalStudents)} · ${t('lastSevenDays')}</div>
      ${rows.map(card).join('') || `<div class="empty-state">${t('noHalaqat')}</div>`}
      ${backupCard()}
    </main>`;
  wireBackup(school ? dn(school) : 'Demo');
}
