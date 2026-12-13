// Attendance page.
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { render } from '../app.js';
import { t, tIn } from '../i18n.js';
import { pushToParent } from '../notify.js';
import { halaqaTabs } from './halaqa.js';
import { parentUrl } from './student.js';
import { $, $$, app, dn, state, toast, topbar } from '../ui.js';
import { esc } from '../util.js';

// ---------- Attendance ----------

export const STATUSES = [['present', '✓'], ['late', '⏱'], ['excused', '✎'], ['absent', '✗']];

export async function renderAttendance(h, date) {
  const students = (await store.listStudents(h.id)).sort((a, b) => dn(a).localeCompare(dn(b)));
  const marks = await store.listAttendance(h.id, date);
  const row = (st) => {
    const m = marks[st.id];
    return `
      <div class="card att-row">
        <div class="grow"><strong>${esc(dn(st))}</strong>
          ${m ? `<div class="muted small">${t(`att_${m}`)}</div>` : ''}</div>
        <div class="att-btns">
          ${STATUSES.map(([k, icon]) => `<button class="att ${k} ${m === k ? 'on' : ''}" data-st="${st.id}" data-k="${k}" aria-label="${t(`att_${k}`)}">${icon}</button>`).join('')}
        </div>
        ${m === 'absent' ? `<button class="icon-btn" data-wa="${st.id}" style="margin-top:8px">${t('tellParent')}</button>` : ''}
      </div>`;
  };
  app.innerHTML = `
    ${topbar(dn(h), `#/h/${h.id}`)}
    <main>
      ${halaqaTabs(h, 'attendance')}
      <div class="row" style="margin-bottom:10px">
        <input type="date" id="attDate" value="${date}" class="grow">
        <button class="btn secondary" id="allPresent">${t('allPresent')}</button>
      </div>
      ${students.map(row).join('') || `<div class="empty-state">${t('noStudents')}</div>`}
      <p class="muted small">${t('attHelp')}</p>
    </main>`;

  $('#attDate').addEventListener('change', (e) => { location.hash = `#/h/${h.id}/attendance/${e.target.value}`; });
  $('#allPresent').addEventListener('click', async () => {
    for (const st of students) if (!marks[st.id]) await store.setAttendance(st.id, date, 'present');
    render();
  });
  $$('[data-st]').forEach((b) => b.addEventListener('click', async () => {
    const { st, k } = b.dataset;
    if (marks[st] === k) await store.clearAttendance(st, date); // tap again to undo a mistake
    else {
      const res = await store.setAttendance(st, date, k);
      if (res?.queued) toast(t('savedOffline'));
      const stObj = students.find((x) => x.id === st);
      if (k === 'absent' && stObj && !res?.queued) pushToParent(stObj, h, 'absent', { date });
    }
    render();
  }));
  $$('[data-wa]').forEach((b) => b.addEventListener('click', () => {
    const st = students.find((x) => x.id === b.dataset.wa);
    if (!st) return;
    const lang = st.parentLang || 'en';
    const name = lang === 'ar' && st.nameAr ? st.nameAr : st.name;
    const hname = lang === 'ar' && h.nameAr ? h.nameAr : h.name;
    const text = tIn(lang, 'absentMsg').replace('{name}', name).replace('{halaqa}', hname).replace('{date}', date)
      + `\n${tIn(lang, 'shareSeeProgress')}: ${parentUrl(st)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  }));
}
