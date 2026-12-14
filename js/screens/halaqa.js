// Create / edit a halaqa, the halaqa tabs, and the halaqa students page.
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { render } from '../app.js';
import { isDemo } from '../config.js';
import { getLang, t } from '../i18n.js';
import { revisionDue } from '../progress.js';
import { leaderboard, sessionScore } from '../stats.js';
import { fold } from './progress-cards.js';
import { $, $$, app, countStudents, dn, fmt, formatDate, partLabel, state, surahName, toast, topbar } from '../ui.js';
import { esc, readNumber, todayISO } from '../util.js';

// ---------- Create / edit halaqa ----------

export async function renderHalaqaForm(halaqa) {
  const h = halaqa || { name: '', program: 'hifz', parts: ['new', 'near', 'far'] };
  const partBox = (part) => `
    <label class="check"><input type="checkbox" name="part" value="${part}" ${h.parts.includes(part) ? 'checked' : ''}> ${partLabel(part)}</label>`;

  // Online: the school's owner/admin picks which teachers work in this halaqa.
  let teacherBoxes = '';
  if (!isDemo()) {
    const school = await store.account.currentSchool();
    if (school.role === 'teacher') { toast(t('onlyManagers'), true); location.hash = halaqa ? `#/h/${halaqa.id}` : '#/'; return; }
    const teachers = await store.account.schoolTeachers(school.id);
    const me = (await store.account.currentUser())?.id;
    const linked = halaqa ? await store.account.halaqaTeacherIds(halaqa.id) : [me];
    teacherBoxes = `<div class="label-like" id="lblTeachers">${t('teachers')}</div>` + teachers.map((x) =>
      `<label class="check"><input type="checkbox" name="teacher" value="${x.id}" ${linked.includes(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('');
  }
  app.innerHTML = `
    ${topbar(halaqa ? h.name : t('newHalaqa'), halaqa ? `#/h/${h.id}` : '#/')}
    <main>
      <form class="card" id="form">
        ${(() => {
          // Show the field for the app's language first. At least one name is needed.
          const en = `<label for="name">${t('nameEnglish')}</label>
        <input type="text" id="name" dir="ltr" value="${esc(h.name === h.nameAr ? '' : h.name)}" autocomplete="off">`;
          const ar = `<label for="nameAr">${t('nameArabic')}</label>
        <input type="text" id="nameAr" dir="rtl" value="${esc(h.nameAr || '')}" autocomplete="off">`;
          return getLang() === 'ar' ? ar + en : en + ar;
        })()}
        <div class="muted small">${t('oneNameEnough')}</div>
        <label for="program">${t('program')}</label>
        <select id="program">
          ${['hifz', 'tajweed', 'qaida'].map((p) => `<option value="${p}" ${h.program === p ? 'selected' : ''}>${t(`prog_${p}`)}</option>`).join('')}
        </select>
        <div id="qaida-wrap">
          <div class="grid2">
            <div><label for="qstart">${t('qaidaFrom')}</label>
              <input type="text" inputmode="numeric" id="qstart" value="${h.qaidaStart || 1}"></div>
            <div><label for="qlessons">${t('qaidaTo')}</label>
              <input type="text" inputmode="numeric" id="qlessons" value="${h.qaidaLessons || 17}"></div>
          </div>
          <div class="muted small">${t('qaidaRangeHelp')}</div>
        </div>
        <div id="parts-wrap">
          <div class="label-like" id="lblParts">${t('parts')}</div>
          <div class="muted small">${t('partsHelp')}</div>
          ${partBox('new')}${partBox('near')}${partBox('far')}
        </div>
        ${teacherBoxes}
        <div class="btn-row">
          <button class="btn" type="submit">${halaqa ? t('save') : t('create')}</button>
          ${halaqa ? `<button class="btn danger" type="button" id="del">${t('delete')}</button>` : ''}
        </div>
      </form>
    </main>`;

  const showParts = () => {
    $('#parts-wrap').hidden = $('#program').value !== 'hifz';
    $('#qaida-wrap').hidden = $('#program').value !== 'qaida';
  };
  $('#program').addEventListener('change', showParts);
  showParts();

  $('#form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameAr = $('#nameAr').value.trim();
    // An Arabic-only halaqa is fine: the Arabic name is used for the English one too.
    const name = $('#name').value.trim() || nameAr;
    if (!name) return toast(t('needName'), true);
    let parts = $$('input[name="part"]:checked').map((c) => c.value);
    if (!parts.length) parts = ['new'];
    // Qaida lessons: first..last of this halaqa (a level of the book, or the whole book).
    const qEnd = Math.max(1, Math.min(60, readNumber($('#qlessons').value) || 17));
    const qStart = Math.max(1, Math.min(qEnd, readNumber($('#qstart').value) || 1));
    const saved = await store.saveHalaqa({ ...(halaqa || {}), name, nameAr, program: $('#program').value, parts, qaidaLessons: qEnd, qaidaStart: qStart });
    if (!isDemo()) await store.account.setHalaqaTeachers(saved.id, $$('input[name="teacher"]:checked').map((c) => c.value));
    location.hash = `#/h/${saved.id}`;
  });
  $('#del')?.addEventListener('click', async () => {
    if (!confirm(t('confirmDelete'))) return;
    await store.deleteHalaqa(halaqa.id);
    location.hash = '#/';
  });
}

// ---------- Halaqa: students ----------

// Three tabs for every day, and "More" for the rest (leaderboard, edit halaqa).
export function halaqaTabs(h, active) {
  const tab = (key, href, label) => `<a href="${href}" class="${active === key ? 'active' : ''}">${label}</a>`;
  return `<nav class="tabs">
    ${tab('students', `#/h/${h.id}`, t('students'))}
    ${tab('record', `#/h/${h.id}/record`, `🎙 ${t('record')}`)}
    ${tab('attendance', `#/h/${h.id}/attendance`, t('attendance'))}
    <a href="#/h/${h.id}/more" class="${active === 'more' || active === 'board' ? 'active' : ''}">⋯ ${t('more')}</a>
  </nav>`;
}

// "More" for a halaqa: the things that are not needed every day.
export async function renderHalaqaMore(h) {
  app.innerHTML = `
    ${topbar(dn(h), `#/h/${h.id}`)}
    <main>
      ${halaqaTabs(h, 'more')}
      <div class="menu-list">
        <a class="card menu-item" href="#/h/${h.id}/board"><span class="menu-icon">🏆</span><span class="grow"><strong>${t('leaderboard')}</strong><br><span class="muted small">${t('moreBoardHelp')}</span></span></a>
        <a class="card menu-item" href="#/h/${h.id}/edit"><span class="menu-icon">✏️</span><span class="grow"><strong>${t('halaqaSettings')}</strong><br><span class="muted small">${t('moreEditHelp')}</span></span></a>
      </div>
      <p class="muted small" style="text-align:center">${t(`prog_${h.program}`)}</p>
    </main>`;
}

export async function renderHalaqa(h) {
  const students = await store.listStudents(h.id);
  const sessions = await store.listSessionsForHalaqa(h.id);
  const lastOf = (id) => sessions.filter((s) => s.studentId === id).sort((a, b) => b.date.localeCompare(a.date))[0];
  const seen = await store.lastSeen(students.map((x) => x.id)).catch(() => ({}));
  const due = h.program === 'hifz'
    ? students.map((st) => ({ st, d: revisionDue(sessions.filter((x) => x.studentId === st.id), todayISO()) })).filter((x) => x.d.length)
    : [];

  const list = students
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => {
      const last = lastOf(s.id);
      const score = last ? sessionScore(last) : null;
      const done = last?.date === todayISO();
      return `
        <div class="card row${done ? ' done-today' : ''}">
          <a class="grow" href="#/s/${s.id}" style="color:inherit;text-decoration:none">
            <strong>${done ? '<span class="done-mark" aria-hidden="true">✓</span> ' : ''}${esc(dn(s))}</strong>
            ${done ? `<span class="pill done-pill">${t('recitedToday')}</span>` : ''}
            <div class="muted small">${last ? `${t('lastSession')}: ${formatDate(last.date)}${score != null ? ` · ${fmt(score)}%` : ''}` : t('never')}</div>
            ${seen[s.id] ? `<div class="muted small">👁 ${t('parentSaw')} ${formatDate(String(seen[s.id]).slice(0, 10))}</div>` : ''}
          </a>
          <a class="icon-btn" href="#/h/${h.id}/record/${s.id}" aria-label="${t('record')}">🎙︎</a>
        </div>`;
    })
    .join('');

  app.innerHTML = `
    ${topbar(dn(h), '#/')}
    <main>
      ${halaqaTabs(h, 'students')}
      ${students.length ? `<div class="today-count">${t('recitedCount').replace('{n}', students.filter((x) => lastOf(x.id)?.date === todayISO()).length).replace('{total}', students.length)}</div>` : ''}
      ${list || `<div class="empty-state">${t('noStudents')}</div>`}
      <details class="card fold add-fold"${!students.length || sessionStorage.getItem('irtaqi.addOpen') === h.id ? ' open' : ''}>
        <summary><strong>+ ${t('addStudentButton')}</strong><span class="fold-arrow" aria-hidden="true">⌄</span></summary>
        <form class="fold-body" id="add">
          <label for="sname">${t('studentName')}</label>
          <div class="row">
            <input type="text" id="sname" class="grow" placeholder="${t('studentName')}" autocomplete="off" required>
            <select id="slang" style="width:auto" aria-label="${t('parentLang')}">
              <option value="en">EN</option><option value="ar">ع</option>
            </select>
            <button class="btn" type="submit">+</button>
          </div>
        </form>
      </details>
      ${due.length ? fold(`📚 ${t('needsReviewCount').replace('{n}', countStudents(due.length))}`, due.slice(0, 8).map((x) => `<a class="due-item" href="#/s/${x.st.id}">
          <span class="due-name">${esc(dn(x.st))}</span>
          <span class="muted small">${x.d.slice(0, 3).map((v) => `${esc(surahName(v.surah))} (${t('daysAgo').replace('{n}', v.daysAgo)})`).join(getLang() === 'ar' ? '، ' : ', ')}</span></a>`).join('')) : ''}
    </main>`;

  $('#add').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#sname').value.trim();
    if (!name) return;
    await store.saveStudent({ name, halaqaId: h.id, parentLang: $('#slang').value });
    // Keep the box open: teachers usually add several students in a row.
    sessionStorage.setItem('irtaqi.addOpen', h.id);
    render();
  });
}
