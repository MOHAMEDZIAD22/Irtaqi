// Monthly report (teacher and parent versions).
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { render } from '../app.js';
import { isDemo } from '../config.js';
import { getLang, setLang, t, tIn } from '../i18n.js';
import { wireInstallCard } from '../install.js';
import { bothLangs, pushToParent } from '../notify.js';
import { pagesBetween } from '../progress.js';
import { renderNotFound } from './home.js';
import { progressPanel } from './progress-cards.js';
import { parentUrl } from './student.js';
import { sessionScore } from '../stats.js';
import { $, app, dn, fmt, formatDate, partLabel, shortDate, surahName, topbar, uiLocale } from '../ui.js';
import { dateToISO, esc, todayISO } from '../util.js';

// Words + stars for a score, like the paper reports teachers use.
export function rating(score) {
  if (score == null) return '';
  if (score >= 90) return `<span class="rate r3">${t('rate3')} ⭐⭐⭐</span>`;
  if (score >= 80) return `<span class="rate r2">${t('rate2')} ⭐⭐</span>`;
  if (score >= 65) return `<span class="rate r1">${t('rate1')} ⭐</span>`;
  return `<span class="rate r0">${t('rate0')} 🔁</span>`;
}
export const ratingStars = (score) => (score == null ? null : score >= 90 ? 3 : score >= 80 ? 2 : score >= 65 ? 1 : 0);

// One cell of the day-by-day table: "From Al-Mulk 1 to Al-Mulk 15" + rating.
export function rangeText(p) {
  if (p.lesson != null || p.page != null) {
    return [p.lesson != null ? `${t('lesson')} ${p.lesson}` : '', p.page != null ? `${t('page')} ${p.page}` : ''].filter(Boolean).join(' · ');
  }
  if (!p.surah) return p.topic ? esc(p.topic) : '';
  const name = esc(surahName(p.surah));
  if (p.fromAyah == null) return name;
  return t('fromTo').replace('{a}', `${name} (${p.fromAyah})`).replace('{b}', `${name} (${p.toAyah ?? p.fromAyah})`);
}

// ---------- Monthly report (for parents) ----------

export function monthName(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' });
}

export function reportHtml({ student, h, school, sessions, attendance, ym, backHref, extraButtons = '', forParent = false, teachers = [] }) {
  const from = `${ym}-01`;
  const [y, m] = ym.split('-').map(Number);
  const to = dateToISO(new Date(y, m, 0));
  const inMonth = sessions.filter((s) => s.date >= from && s.date <= to);
  const att = (attendance || []).filter((a) => String(a.date) >= from && String(a.date) <= to);
  const scores = inMonth.map(sessionScore).filter((x) => x != null);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const ak = inMonth.map((s) => s.akhlaq).filter((x) => x != null);
  const akAvg = ak.length ? ak.reduce((a, b) => a + b, 0) / ak.length : null;
  const count = (k) => att.filter((a) => a.status === k).length;
  const tests = inMonth.filter((s) => s.kind === 'test');
  const rate = att.length ? Math.round(((count('present') + count('late')) / att.length) * 100) : null;
  const partsUsed = h.program === 'hifz' ? (h.parts && h.parts.length ? h.parts : ['new']) : ['main'];
  // Average rating (out of 3 stars) for each part, like "average new memorization".
  const partAvg = (part) => {
    const st = inMonth.flatMap((s) => (s.parts || []).filter((p) => p.part === part)).map((p) => ratingStars(p.score)).filter((x) => x != null);
    return st.length ? st.reduce((a, b) => a + b, 0) / st.length : null;
  };
  // Cumulative session number (#72, #73 …), counted over all of the student's sessions.
  const ordered = [...sessions].sort((a, b) => (a.date + (a.createdAt || '')).localeCompare(b.date + (b.createdAt || '')));
  const number = new Map(ordered.map((s, i) => [s.id, i + 1]));
  const days = [...new Set([...inMonth.map((s) => s.date), ...att.map((a) => String(a.date))])].sort();
  const weekday = (iso) => { const [yy, mm, dd] = iso.split('-').map(Number); return new Date(yy, mm - 1, dd).toLocaleDateString(uiLocale(), { weekday: 'long' }); };
  const tableRows = days.flatMap((day) => {
    const mark = att.find((a) => String(a.date) === day)?.status;
    const daySessions = inMonth.filter((s) => s.date === day);
    if (!daySessions.length) {
      if (mark !== 'absent' && mark !== 'excused') return [];
      return [`<tr class="absent"><td>—</td><td><b>${weekday(day)}</b><br><span class="muted small">${shortDate(day)}</span></td>
        ${partsUsed.map(() => `<td>${t('att_absent')} 🔴</td>`).join('')}
        <td>${mark === 'excused' ? t('absentExcused') : t('absentNoExcuse')}</td></tr>`];
    }
    return daySessions.map((s) => `<tr><td>#${number.get(s.id) ?? ''}${s.kind === 'test' ? '<br>📝' : ''}</td>
      <td><b>${weekday(day)}</b><br><span class="muted small">${shortDate(day)}</span></td>
      ${partsUsed.map((part) => {
        const p = (s.parts || []).find((x) => x.part === part);
        return `<td>${p ? `${rangeText(p)}<br>${rating(p.score)}` : '—'}</td>`;
      }).join('')}
      <td>${[mark === 'late' ? t('att_late') : '', s.kind === 'test' ? esc(s.testTitle || t('test')) : '', esc(s.notes || '')].filter(Boolean).join(' · ') || '—'}</td></tr>`);
  });
  const stat = (v, label) => `<div class="card award" style="padding:10px 4px;margin:0"><div class="who" style="margin:0">${v}</div><div class="label">${label}</div></div>`;

  let progressLine = '';
  if (h.program === 'qaida') {
    const lessons = inMonth.flatMap((s) => (s.parts || []).map((p) => p.lesson)).filter((x) => x != null);
    if (lessons.length) progressLine = t('reportQaida').replace('{a}', Math.min(...lessons)).replace('{b}', Math.max(...lessons));
  } else {
    const pg = pagesBetween(sessions, from, to);
    const surahs = [...new Set(inMonth.flatMap((s) => (s.parts || []).filter((p) => p.part === 'new' && p.surah).map((p) => p.surah)))];
    if (pg > 0 || surahs.length) {
      progressLine = t('reportPages').replace('{x}', fmt(pg)) + (surahs.length ? ` (${surahs.map((n) => esc(surahName(n))).join('، ')})` : '');
    }
  }

  return `
    <div class="no-print">${forParent
      ? `<header class="topbar"><a class="icon-btn" href="${backHref}" aria-label="${t('back')}">${getLang() === 'ar' ? '→' : '←'}</a><img class="brand" src="icons/icon.svg" alt=""><h1>${t('monthlyReport')}</h1></header>`
      : topbar(t('monthlyReport'), backHref)}</div>
    <main>
      <div class="btn-row no-print" style="margin-top:0;margin-bottom:12px">
        <button class="btn" id="print">${t('printCert')}</button>${extraButtons}
      </div>
      <div class="report">
        <div class="row"><img src="icons/icon.svg" alt="" style="width:44px;height:44px;border-radius:10px">
          <div class="grow"><strong style="font-size:20px">${t('monthlyReport')} · ${monthName(ym)}</strong>
          <div class="muted">${esc(dn(student))} · ${esc(dn(h))}${school ? ` · ${esc(school)}` : ''}</div>
          ${teachers.length ? `<div class="muted small">${t('teacher')}: ${teachers.map(esc).join('، ')}</div>` : ''}</div></div>
        <div class="awards rep-stats" style="grid-template-columns:repeat(3,1fr);margin-top:14px">
          ${stat(inMonth.length, t('sessionsCount'))}
          ${stat(avg != null ? `${fmt(avg)}%` : '–', t('averageScore'))}
          ${stat(akAvg != null ? `${fmt(akAvg)}/10` : '–', t('akhlaqShort'))}
          ${stat(count('present'), t('att_present'))}
          ${stat(count('late'), t('att_late'))}
          ${stat(count('absent') + count('excused'), t('att_absent'))}
          ${stat(rate != null ? `${rate}%` : '–', t('regularity'))}
          ${partsUsed.map((part) => { const v = partAvg(part); return stat(v != null ? `${fmt(v)} / 3 ⭐` : '–', `${t('avgRating')}: ${part === 'main' ? t('lesson') : partLabel(part)}`); }).join('')}
        </div>
        ${tableRows.length ? `<div class="table-wrap"><table class="day-table">
          <thead><tr><th>#</th><th>${t('dayDate')}</th>${partsUsed.map((p) => `<th class="part-${p}">${p === 'main' ? t('lesson') : partLabel(p)}</th>`).join('')}<th>${t('notes')}</th></tr></thead>
          <tbody>${tableRows.join('')}</tbody></table></div>` : ''}
        ${progressLine ? `<h3>${t('thisMonthProgress')}</h3><p>${progressLine}</p>` : ''}
        ${tests.length ? `<h3>📝 ${t('tests')}</h3>${tests.map((s) => `<div class="row session"><span class="grow">${esc(s.testTitle || t('test'))} · ${formatDate(s.date)}</span><strong>${sessionScore(s) != null ? `${fmt(sessionScore(s))}%` : ''}</strong></div>`).join('')}` : ''}
        ${progressPanel(sessions, h)}
        ${!inMonth.length ? `<p class="muted">${t('noSessionsMonth')}</p>` : ''}
        <p class="muted small" style="text-align:center;margin-top:16px">Irtaqi · ارتقِ</p>
      </div>
    </main>`;
}

export function monthPicker(ym, base) {
  const [y, m] = ym.split('-').map(Number);
  const prev = dateToISO(new Date(y, m - 2, 1)).slice(0, 7);
  const next = dateToISO(new Date(y, m, 1)).slice(0, 7);
  return `<a class="btn secondary" href="${base}/${prev}">${getLang() === 'ar' ? '→' : '←'}</a>
    ${next <= todayISO().slice(0, 7) ? `<a class="btn secondary" href="${base}/${next}">${getLang() === 'ar' ? '←' : '→'}</a>` : ''}`;
}

export async function renderTeacherReport(studentId, ym) {
  const student = await store.getStudent(studentId);
  if (!student) return renderNotFound();
  const h = await store.getHalaqa(student.halaqaId);
  if (!h) return renderNotFound();
  const school = isDemo() ? '' : dn(await store.account.currentSchool());
  const sessions = await store.listSessionsForStudent(student.id);
  const attendance = await store.listAttendanceForStudent(student.id);
  let teachers = [];
  if (!isDemo()) {
    try {
      const sc = await store.account.currentSchool();
      const all = await store.account.schoolTeachers(sc.id);
      const ids = await store.account.halaqaTeacherIds(h.id);
      teachers = all.filter((x) => ids.includes(x.id)).map((x) => x.name);
    } catch { /* the header just shows no teacher */ }
  }
  app.innerHTML = reportHtml({
    student, h, school, sessions, attendance, ym, teachers, backHref: `#/s/${student.id}`,
    extraButtons: `<button class="btn secondary" id="sendReport">${t('sendReport')}</button>${monthPicker(ym, `#/s/${student.id}/report`)}`,
  });
  $('#print').addEventListener('click', () => window.print());
  $('#sendReport').addEventListener('click', () => {
    const lang = student.parentLang || 'en';
    const name = lang === 'ar' && student.nameAr ? student.nameAr : student.name;
    const [y, m] = ym.split('-').map(Number);
    const month = new Date(y, m - 1, 1).toLocaleDateString(uiLocale(lang), { month: 'long', year: 'numeric' });
    const text = `${tIn(lang, 'reportMsg').replace('{name}', name).replace('{month}', month)}\n${parentUrl(student)}/report/${ym}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    pushToParent(student, h, 'report', {
      url: `${parentUrl(student)}/report/${ym}`,
      month: bothLangs((l) => new Date(y, m - 1, 1).toLocaleDateString(uiLocale(l), { month: 'long', year: 'numeric' })),
    });
  });
}

export async function renderParentReport(token, ym) {
  const view = await store.getParentView(token);
  if (!view) return renderNotFound();
  app.innerHTML = reportHtml({
    student: view.student, h: view.halaqa, school: view.school, sessions: view.sessions, attendance: view.attendance, ym, teachers: view.teachers || [],
    backHref: `#/p/${token}`, forParent: true,
    extraButtons: `<button class="btn secondary" id="lang">${getLang() === 'ar' ? 'English' : 'العربية'}</button>${monthPicker(ym, `#/p/${token}/report`)}`,
  });
  $('#print').addEventListener('click', () => window.print());
  $('#lang').addEventListener('click', () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); render(); });
  wireInstallCard();
  // Remember the child's page, so the installed app opens straight to it.
  try { localStorage.setItem('irtaqi.parentToken', token); } catch { /* ignore */ }
}
