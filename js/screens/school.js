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
  const me = (await store.account.currentUser())?.id;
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
        ${teachers.map((x) => {
          // The manager can change others' roles (not their own, so nobody locks themselves out).
          // Only an owner can make someone owner, or change an owner (the database checks this too).
          const canChange = manager && x.id !== me && (school.role === 'owner' || x.role !== 'owner');
          const roles = school.role === 'owner' ? ['teacher', 'admin', 'owner'] : ['teacher', 'admin'];
          return `<div class="row session"><span class="grow">${esc(x.name)}${x.id === me ? ` <span class="muted small">(${t('you')})</span>` : ''}</span>
            ${canChange ? `<select class="role-select" data-member="${esc(x.id)}" data-was="${x.role}" aria-label="${t('roleOf')} ${esc(x.name)}">
              ${roles.map((r) => `<option value="${r}" ${x.role === r ? 'selected' : ''}>${t(`role_${r}`)}</option>`).join('')}</select>`
            : `<span class="pill">${t(`role_${x.role}`)}</span>`}</div>`;
        }).join('')}
        ${manager ? `<div class="muted small" style="margin-top:8px">${t('rolesHelp')}</div>` : ''}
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
  $$('.role-select').forEach((sel) => sel.addEventListener('change', async () => {
    const role = sel.value;
    const name = teachers.find((x) => x.id === sel.dataset.member)?.name || '';
    if (role === 'owner' && !confirm(t('makeOwnerConfirm').replace('{name}', name))) { sel.value = sel.dataset.was; return; }
    try {
      await store.account.setMemberRole(school.id, sel.dataset.member, role);
      sel.dataset.was = role;
      toast(t('roleChanged').replace('{name}', name).replace('{role}', t(`role_${role}`)));
    } catch (e) { sel.value = sel.dataset.was; toast(friendlyError(e), true); }
  }));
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
