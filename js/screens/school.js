// School page (invite link, teachers, Arabic name) and the Excel backup card.
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { downloadBackup } from '../backup.js';
import { getLang, t } from '../i18n.js';
import { parentUrl } from './student.js';
import { $, $$, app, dn, friendlyError, isNetworkError, toast, topbar } from '../ui.js';
import { esc } from '../util.js';

// ---------- Backup to Excel ----------

export function backupCard() {
  return `
    <section class="card">
      <strong>💾 ${t('backupTitle')}</strong>
      <div class="muted small">${t('backupHelp')}</div>
      <div class="btn-row"><button class="btn" id="backupBtn">⬇︎ ${t('backupButton')}</button></div>
    </section>`;
}

export function wireBackup(schoolName) {
  $('#backupBtn')?.addEventListener('click', async () => {
    const btn = $('#backupBtn');
    btn.disabled = true;
    btn.textContent = t('backupWorking');
    try {
      const n = await downloadBackup({
        lang: getLang(),
        schoolName,
        parentUrlOf: parentUrl,
        labels: { program: (x) => t(`prog_${x}`), part: (x) => t(`part_${x}`), att: (x) => t(`att_${x}`) },
      });
      toast(t('backupDone').replace('{n}', n.recitations));
    } catch (e) {
      toast(isNetworkError(e) ? t('offline') : friendlyError(e, 'backupFailed'), true);
    } finally {
      btn.disabled = false;
      btn.textContent = `⬇︎ ${t('backupButton')}`;
    }
  });
}

// ---------- School page: invite link + teachers ----------

export async function renderSchool(school) {
  const teachers = await store.account.schoolTeachers(school.id);
  const manager = school.role === 'owner' || school.role === 'admin';
  const link = `${location.origin}${location.pathname}#/join/${school.inviteCode}`;
  const schools = await store.account.mySchools();
  app.innerHTML = `
    ${topbar(school.name, '#/')}
    <main>
      ${manager ? `
      <section class="card">
        <strong>${t('inviteTeachers')}</strong>
        <div class="muted small">${t('inviteHelp')}</div>
        <div class="row" style="margin-top:8px">
          <input type="text" readonly value="${esc(link)}" class="grow" id="link">
          <button class="btn secondary" id="copy">${t('copyLink')}</button>
        </div>
      </section>` : ''}
      ${manager ? `
      <section class="card">
        <label for="scAr">${t('schoolNameArabic')}</label>
        <div class="row"><input type="text" id="scAr" dir="rtl" class="grow" value="${esc(school.nameAr || '')}" autocomplete="off">
        <button class="btn secondary" id="saveScAr">${t('save')}</button></div>
      </section>` : ''}
      <section class="card">
        <strong>${t('teachers')}</strong>
        ${teachers.map((x) => `<div class="row session"><span class="grow">${esc(x.name)}</span><span class="pill">${t(`role_${x.role}`)}</span></div>`).join('')}
      </section>
      ${schools.length > 1 ? `
      <section class="card">
        <strong>${t('switchSchool')}</strong>
        ${schools.map((x) => `<button class="btn ${x.id === school.id ? '' : 'secondary'} block" style="margin-top:8px" data-school="${x.id}">${esc(x.name)}</button>`).join('')}
      </section>` : ''}
      ${manager ? backupCard() : ''}
      <section class="card">
        <strong>${t('newSchool')}</strong>
        <div class="row" style="margin-top:8px">
          <input type="text" id="newname" class="grow" placeholder="${t('schoolName')}" autocomplete="off">
          <button class="btn secondary" id="newschool">+</button>
        </div>
      </section>
    </main>`;
  wireBackup(dn(school));
  $('#saveScAr')?.addEventListener('click', async () => {
    await store.account.saveSchoolArabicName(school.id, $('#scAr').value.trim());
    toast(t('saved'));
  });
  $('#copy')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link); toast(t('copied')); } catch { $('#link').select(); }
  });
  $$('[data-school]').forEach((b) => b.addEventListener('click', () => { store.account.chooseSchool(b.dataset.school); location.hash = '#/'; }));
  $('#newschool').addEventListener('click', async () => {
    const name = $('#newname').value.trim();
    if (!name) return;
    await store.account.createSchool(name, getLang());
    location.hash = '#/';
  });
}
