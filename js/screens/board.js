// Leaderboard (awards and weekly stars).
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { t, tIn } from '../i18n.js';
import { pushToParent } from '../notify.js';
import { halaqaTabs } from './halaqa.js';
import { parentUrl } from './student.js';
import { leaderboard, weeklyStars } from '../stats.js';
import { $, $$, app, dn, fmt, topbar } from '../ui.js';
import { esc, todayISO } from '../util.js';

// ---------- Leaderboard ----------

export function awardCards(board, h, period) {
  const card = (key, icon, row, value) => {
    if (!row) return `<div class="card award empty"><div class="label">${icon} ${t(key)}</div><div class="who">${t('noData')}</div></div>`;
    const id = row.student.id;
    return `<div class="card award"><div class="label">${icon} ${t(key)}</div><div class="who">${esc(dn(row.student))}</div><div class="value">${value}</div>
      <div class="award-actions">
        <button class="icon-btn" data-share="${id}" data-award="${key}" aria-label="${t('sendToParent')}">${t('sendShort')}</button>
        <a class="icon-btn" href="#/cert/${id}/${key}/${period}" aria-label="${t('certificate')}">${t('certShort')}</a>
      </div></div>`;
  };
  return `<div class="awards">
    ${card('bestOverall', '🏆', board.overall, board.overall && `${fmt(board.overall.overall)} ${t('points')}`)}
    ${card('bestRecitation', '📖', board.recitation, board.recitation && `${fmt(board.recitation.recitation)}%`)}
    ${card('bestAkhlaq', '🌿', board.akhlaq, board.akhlaq && `${fmt(board.akhlaq.akhlaq)}/10`)}
    ${card('mostImproved', '📈', board.improved, board.improved && `${t('improvedBy')} +${fmt(board.improved.improvement)}%`)}
  </div>`;
}

// A ready WhatsApp message for the parent, in the PARENT's language.
export function shareAward(student, awardKey, h, period) {
  const lang = student.parentLang || 'en';
  const text = tIn(lang, period === 'week' ? 'shareAwardWeek' : 'shareAwardToday')
    .replace('{name}', student.name)
    .replace('{award}', tIn(lang, awardKey))
    .replace('{halaqa}', h.name)
    + `\n${tIn(lang, 'shareSeeProgress')}: ${parentUrl(student)}`;
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
}

export async function renderBoard(h, period) {
  const students = await store.listStudents(h.id);
  const sessions = await store.listSessionsForHalaqa(h.id);
  const board = leaderboard(students, sessions, period === 'week' ? 'week' : 'today', todayISO());
  app.innerHTML = `
    ${topbar(dn(h), `#/h/${h.id}`)}
    <main>
      ${halaqaTabs(h, 'board')}
      <nav class="tabs">
        <a href="#/h/${h.id}/board/today" class="${period !== 'week' ? 'active' : ''}">${t('today')}</a>
        <a href="#/h/${h.id}/board/week" class="${period === 'week' ? 'active' : ''}">${t('thisWeek')}</a>
      </nav>
      ${awardCards(board, h, period === 'week' ? 'week' : 'today')}
      <p class="muted small">${t('awardsHow')}</p>
      ${(() => {
        const rows = weeklyStars(students, sessions, todayISO()).slice(0, 10);
        return rows.length ? `<section class="card"><strong>⭐ ${t('starsWeek')}</strong>
          ${rows.map((r, i) => `<div class="row session"><span class="grow">${i + 1}. ${esc(dn(r.student))}</span><strong>⭐ ${r.stars}</strong></div>`).join('')}
          <div class="muted small" style="margin-top:6px">${t('starsHow')}</div></section>` : '';
      })()}
    </main>`;
  $$('[data-share]').forEach((b) => b.addEventListener('click', () => {
    const st = students.find((x) => x.id === b.dataset.share);
    if (st) {
      shareAward(st, b.dataset.award, h, period === 'week' ? 'week' : 'today');
      pushToParent(st, h, 'award', { award: b.dataset.award });
    }
  }));
}
