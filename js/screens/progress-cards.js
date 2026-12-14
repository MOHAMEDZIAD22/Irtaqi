// Cards shared by the student and parent pages: progress, juz map, review, tests, attendance, history.
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import { t } from '../i18n.js';
import { hifzProgress, qaidaProgress, QURAN, revisionDue } from '../progress.js';
import { sessionScore, starsTotal } from '../stats.js';
import { $, describePart, fmt, formatDate, partLabel, surahName, uiLocale } from '../ui.js';
import { esc, todayISO } from '../util.js';

// ---------- Review reminder ----------

export function revisionCard(sessions, h) {
  if (h.program !== 'hifz') return '';
  const due = revisionDue(sessions, todayISO()).slice(0, 6);
  if (!due.length) return '';
  return `
    <section class="card">
      <strong>📚 ${t('needsReview')}</strong>
      <div class="muted small">${t('needsReviewHelp')}</div>
      ${due.map((d) => `<div class="row session"><span class="grow">${esc(surahName(d.surah))}</span><span class="muted small">${t('daysAgo').replace('{n}', d.daysAgo)}</span></div>`).join('')}
    </section>`;
}

// ---------- Tests ----------

// A card that opens on tap, so long pages stay short on a phone.
export function fold(title, body, { open = false, id = '' } = {}) {
  return `<details class="card fold"${open ? ' open' : ''}${id ? ` id="${id}"` : ''}><summary><strong>${title}</strong><span class="fold-arrow" aria-hidden="true">⌄</span></summary><div class="fold-body">${body}</div></details>`;
}

export function testsCard(sessions) {
  const tests = sessions.filter((s) => s.kind === 'test').slice(0, 6);
  if (!tests.length) return '';
  return fold(`📝 ${t('tests')} (${tests.length})`, tests.map((s) => {
    const sc = sessionScore(s);
    return `<div class="row session"><span class="grow">${esc(s.testTitle || t('test'))} · <span class="muted small">${formatDate(s.date)}</span></span>
          <strong>${sc != null ? `${fmt(sc)}%` : ''}</strong></div>`;
  }).join(''));
}

// This month's attendance, for the student and parent pages.
export function attendanceSummary(rows) {
  const month = todayISO().slice(0, 7);
  const now = rows.filter((r) => String(r.date).startsWith(month));
  if (!rows.length) return '';
  const count = (k) => now.filter((r) => r.status === k).length;
  const absences = rows.filter((r) => r.status === 'absent' || r.status === 'excused').slice(0, 5)
    .map((r) => `${formatDate(String(r.date))}${r.status === 'excused' ? ` (${t('att_excused')})` : ''}`);
  return `
    <section class="card">
      <strong>${t('attendanceThisMonth')}</strong>
      <div class="awards" style="grid-template-columns:repeat(4,1fr);margin-top:8px">
        <div class="card award" style="padding:10px 4px"><div class="who" style="margin:0">${count('present')}</div><div class="label">${t('att_present')}</div></div>
        <div class="card award" style="padding:10px 4px"><div class="who" style="margin:0">${count('late')}</div><div class="label">${t('att_late')}</div></div>
        <div class="card award" style="padding:10px 4px"><div class="who" style="margin:0">${count('excused')}</div><div class="label">${t('att_excused')}</div></div>
        <div class="card award" style="padding:10px 4px"><div class="who" style="margin:0">${count('absent')}</div><div class="label">${t('att_absent')}</div></div>
      </div>
      ${absences.length ? `<div class="muted small" style="margin-top:8px">${t('lastAbsences')}: ${absences.join('، ')}</div>` : ''}
    </section>`;
}

// ---------- Student page ----------

export function historyList(sessions, program, { canDelete }) {
  return sessions.map((s) => `
    <div class="session">
      <div class="row">
        <span class="date grow">${formatDate(s.date)}${s.kind === 'test' ? ` <span class="pill test">📝 ${esc(s.testTitle || t('test'))}</span>` : ''}</span>
        ${s.akhlaq != null ? `<span class="muted small">${t('akhlaqShort')} ${s.akhlaq}/10</span>` : ''}
        ${canDelete ? `<button class="icon-btn" data-del="${s.id}" aria-label="${t('delete')}">✕</button>` : ''}
      </div>
      <ul>
        ${(s.parts || []).map((p) => `<li>${p.part !== 'main' ? `<strong>${partLabel(p.part)}:</strong> ` : ''}${describePart(p, program)}</li>`).join('')}
        ${s.next ? `<li class="muted next-line"><strong>${t('nextTime')}:</strong> ${describePart(s.next, program)}</li>` : ''}
      </ul>
      ${s.notes ? `<div class="muted small">${esc(s.notes)}</div>` : ''}
    </div>`).join('');
}

// ---------- Progress: juz map, khatm estimate, Qaida lessons ----------

export function monthYear(d) {
  return d.toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' });
}

export function progressPanel(sessions, h, certBase) {
  const today = todayISO();
  if (h.program === 'qaida') {
    const q = qaidaProgress(sessions, h.qaidaLessons || 17, today, h.qaidaStart || 1);
    if (!q) return '';
    return `
      <section class="card">
        <strong>${t('qaidaProgress')}</strong>
        <div class="big-stat">${t('lessonOf').replace('{x}', q.lesson).replace('{n}', q.total)}</div>
        ${q.first > 1 ? `<div class="muted small">${t('qaidaRange').replace('{a}', q.first).replace('{b}', q.total)}</div>` : ''}
        <div class="bar"><span style="width:${q.percent.toFixed(1)}%"></span></div>
        ${q.lesson >= q.total && certBase ? `<div class="btn-row"><a class="btn secondary" href="${certBase}/qaidaDone/x">🎓 ${t('qaidaDoneCert')}</a></div>` : ''}
        <div class="muted small" style="margin-top:8px">${q.finish ? `${t('expectedQaida')}: <strong>${monthYear(q.finish)}</strong> ${t('inshaAllah')}` : q.needMoreHistory ? t('estimateLaterQaida') : t('keepGoing')}</div>
      </section>`;
  }
  const p = hifzProgress(sessions, today);
  if (!p) return '';
  const cells = p.juz.map((f, i) => {
    const pct = Math.round(f * 100);
    const cell = `<span>${i + 1}</span>`;
    return pct >= 100 && certBase
      ? `<a class="juz done" href="${certBase}/juz/${i + 1}" title="${t('juzDoneCert')} ${i + 1}">${cell}<small>🎓</small></a>`
      : `<div class="juz ${pct >= 100 ? 'done' : ''}" style="--p:${pct}%" title="${t('juz')} ${i + 1}: ${pct}%">${cell}</div>`;
  }).join('');
  return `
    <section class="card">
      <strong>${t('memorization')}</strong>
      <div class="big-stat">${t('pagesOf').replace('{x}', fmt(p.pages)).replace('{n}', QURAN.pages)} · ${fmt(p.percent)}%</div>
      <div class="bar"><span style="width:${p.percent.toFixed(1)}%"></span></div>
      <div class="muted small" style="margin-top:8px">
        ${p.finish ? `${t('expectedKhatm')}: <strong>${monthYear(p.finish)}</strong> ${t('inshaAllah')}<br>${t('pace').replace('{x}', fmt(p.pagesPerWeek))}`
          : p.needMoreHistory ? t('estimateLater') : t('keepGoing')}
      </div>
      <div class="label-row muted small">${t('juzMap')}</div>
      <div class="juz-grid">${cells}</div>
      ${p.juz.some((f) => f >= 1) && certBase ? `<div class="muted small" style="margin-top:8px">🎓 ${t('juzCertHint')}</div>` : ''}
    </section>`;
}

// ---------- Parent page (read-only) ----------

// The whole journey since the first session: when it started, how many sessions,
// average score, and how many different surahs (or qaida lessons) were recited.
export function progressSummary(sessions, program) {
  const first = sessions[sessions.length - 1].date;
  const scores = sessions.map(sessionScore).filter((x) => x != null);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const covered = new Set();
  for (const s of sessions) {
    for (const p of s.parts || []) {
      if (program === 'qaida') { if (p.lesson != null) covered.add(p.lesson); }
      else if (p.surah) covered.add(p.surah);
    }
  }
  const stat = (value, label) => `<div class="card award" style="padding:12px 6px"><div class="who" style="margin:0">${value}</div><div class="label">${label}</div></div>`;
  return `
    <section style="margin-bottom:12px">
      <div class="muted small" style="margin-bottom:6px">${t('since')} ${formatDate(first)}</div>
      <div class="awards" style="grid-template-columns:repeat(4,1fr)">
        ${stat(`⭐ ${starsTotal(sessions)}`, t('stars'))}
        ${stat(sessions.length, t('sessionsCount'))}
        ${stat(avg != null ? `${fmt(avg)}%` : '–', t('averageScore'))}
        ${stat(covered.size, program === 'qaida' ? t('lessonsCovered') : t('surahsCovered'))}
      </div>
    </section>`;
}
