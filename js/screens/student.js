// Student page (and the privacy page wrapper).
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { render } from '../app.js';
import { isDemo } from '../config.js';
import { getLang, t } from '../i18n.js';
import { renderNotFound } from './home.js';
import { privacyHtml } from './privacy.js';
import { attendanceSummary, fold, historyList, progressPanel, revisionCard, testsCard } from './progress-cards.js';
import { $, $$, app, dn, friendlyError, toast, topbar } from '../ui.js';
import { esc } from '../util.js';

export function renderPrivacy() {
  app.innerHTML = `
    ${topbar(t('privacy'), history.length > 1 ? 'javascript:history.back()' : '#/')}
    <main><section class="card privacy">${privacyHtml(getLang())}</section></main>`;
}

export function parentUrl(student) {
  return `${location.origin}${location.pathname}#/p/${student.parentToken}`;
}

export async function renderStudent(id) {
  const student = await store.getStudent(id);
  if (!student) return renderNotFound();
  const h = await store.getHalaqa(student.halaqaId);
  if (!h) return renderNotFound();
  const sessions = await store.listSessionsForStudent(id);

  // Move to another halaqa (for example Noorani level 1 -> level 2). History stays.
  let moveBox = '';
  const school = isDemo() ? null : await store.account.currentSchool();
  if (isDemo() || school?.role !== 'teacher') {
    const others = (await store.listHalaqat()).filter((x) => x.id !== h.id);
    if (others.length) {
      moveBox = `
        <strong>${t('moveStudent')}</strong>
        <div class="muted small">${t('moveHelp')}</div>
        <div class="row" style="margin-top:8px">
          <select id="moveTo" class="grow">${others.map((x) => `<option value="${x.id}">${esc(dn(x))} · ${t(`prog_${x.program}`)}</option>`).join('')}</select>
          <button class="btn secondary" id="move">${t('move')}</button>
        </div>`;
    }
  }

  // Parents who linked their Google account to this student (online only).
  const guardians = isDemo() ? [] : await store.studentGuardians(student.id).catch(() => []);

  app.innerHTML = `
    ${topbar(dn(student), `#/h/${h.id}`)}
    <main>
      <div class="btn-row" style="margin-top:0;margin-bottom:12px">
        <a class="btn" href="#/h/${h.id}/record/${student.id}">🎙︎ ${t('record')}</a>
        <a class="btn secondary" href="#/s/${student.id}/report">📄 ${t('monthlyReport')}</a>
      </div>
      ${progressPanel(sessions, h, `#/cert/${student.id}`)}
      ${revisionCard(sessions, h)}
      ${attendanceSummary(await store.listAttendanceForStudent(student.id))}
      <section class="card">
        <strong>${t('parentLink')}</strong>
        <div class="row" style="margin-top:8px">
          <select id="plang" style="width:auto" aria-label="${t('parentLang')}">
            <option value="en" ${student.parentLang === 'en' ? 'selected' : ''}>English</option>
            <option value="ar" ${student.parentLang === 'ar' ? 'selected' : ''}>العربية</option>
          </select>
          <button class="btn secondary grow" id="copy">${t('copyLink')}</button>
        </div>
        ${isDemo() ? `<div class="muted small" style="margin-top:6px">${t('parentLinkDemo')}</div>` : ''}
        ${isDemo() ? '' : `
        <div class="guardians">
          <div class="muted small" style="margin-top:10px">${t('linkedParents')}:</div>
          ${guardians.length ? guardians.map((g) => `
            <div class="row session"><span class="grow small">${esc(g.email || '')}</span>
              <button class="linkish small" data-unlink="${esc(g.id)}">${t('unlink')}</button></div>`).join('')
            : `<div class="muted small">${t('noLinkedParents')}</div>`}
          <label class="check" style="margin-top:10px"><input type="checkbox" id="closeLink" ${student.linkClosed ? 'checked' : ''}> ${t('closeLink')}</label>
          <div class="muted small">${t('closeLinkHelp')}</div>
        </div>`}
        <button class="linkish small" id="resetLink" style="margin-top:8px">↻ ${t('resetLink')}</button>
      </section>
      ${testsCard(sessions)}
      ${fold(`🗂 ${t('history')} (${sessions.length})`, historyList(sessions, h.program, { canDelete: true }) || `<div class="muted">${t('never')}</div>`)}
      ${fold(`⚙︎ ${t('studentSettings')}`, `
        <strong>${t('names')}</strong>
        <div class="grid2">
          <div><label for="nEn">${t('nameEnglish')}</label><input type="text" id="nEn" dir="ltr" value="${esc(student.name)}" autocomplete="off"></div>
          <div><label for="nAr">${t('nameArabic')}</label><input type="text" id="nAr" dir="rtl" value="${esc(student.nameAr || '')}" autocomplete="off"></div>
        </div>
        <div class="btn-row"><button class="btn secondary" id="saveNames">${t('save')}</button></div>
        ${moveBox ? `<hr class="soft">${moveBox}` : ''}
        <hr class="soft">
        <button class="btn danger" id="delStudent">${t('delete')} · ${esc(dn(student))}</button>`)}
    </main>`;

  $('#saveNames').addEventListener('click', async () => {
    const nameAr = $('#nAr').value.trim();
    const name = $('#nEn').value.trim() || nameAr;
    if (!name) return toast(t('needName'), true);
    await store.saveStudent({ ...student, name, nameAr });
    toast(t('saved'));
    render();
  });
  $('#plang').addEventListener('change', async (e) => {
    await store.saveStudent({ ...student, parentLang: e.target.value });
  });
  $('#copy').addEventListener('click', async () => {
    const url = parentUrl(student);
    try { await navigator.clipboard.writeText(url); toast(t('copied')); }
    catch { prompt(t('parentLink'), url); }
  });
  $('#closeLink')?.addEventListener('change', async (e) => {
    const closing = e.target.checked;
    // Closing with nobody linked locks every parent out: say so first.
    if (closing && !guardians.length && !confirm(t('closeLinkNoParents'))) { e.target.checked = false; return; }
    try {
      await store.setLinkClosed(student.id, closing);
      toast(closing ? t('linkNowClosed') : t('linkNowOpen'));
    } catch (err) { e.target.checked = !closing; toast(friendlyError(err), true); }
  });
  $$('[data-unlink]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(t('unlinkConfirm'))) return;
    try { await store.unlinkParent(student.id, b.dataset.unlink); toast(t('unlinked')); render(); }
    catch (err) { toast(friendlyError(err), true); }
  }));
  $('#resetLink').addEventListener('click', async () => {
    if (!confirm(t('resetLinkConfirm'))) return;
    try {
      const token = await store.resetParentLink(student.id);
      const url = parentUrl({ ...student, parentToken: token });
      try { await navigator.clipboard.writeText(url); toast(t('resetLinkDone')); }
      catch { prompt(t('parentLink'), url); }
      render();
    } catch (e) { toast(friendlyError(e), true); }
  });
  $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(t('confirmDelete'))) return;
    await store.deleteSession(b.dataset.del);
    render();
  }));
  $('#move')?.addEventListener('click', async () => {
    const target = $('#moveTo').value;
    const name = $('#moveTo').selectedOptions[0].textContent;
    if (!confirm(`${t('confirmMove')} ${name}?`)) return;
    await store.moveStudent(student.id, target);
    toast(t('moved'));
    location.hash = `#/h/${target}`;
  });
  $('#delStudent').addEventListener('click', async () => {
    if (!confirm(t('confirmDelete'))) return;
    await store.deleteStudent(student.id);
    location.hash = `#/h/${h.id}`;
  });
}
