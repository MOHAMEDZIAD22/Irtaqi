// Welcome (language choice), home (list of halaqat), and "not found".
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { stuckCard } from './outbox.js';
import { render } from '../app.js';
import { isDemo } from '../config.js';
import { setLang, t } from '../i18n.js';
import { installCard, wireInstallCard } from '../install.js';
import { $, $$, app, dn, state, topbar } from '../ui.js';
import { esc } from '../util.js';

export function renderNotFound() {
  app.innerHTML = `${topbar(t('appName'), '#/')}<main><p class="empty-state">${t('notFound')}</p></main>`;
}

// ---------- Welcome (language choice) ----------

export function renderWelcome() {
  app.innerHTML = `
    <div class="welcome">
      <img class="logo" src="icons/icon.svg" alt="">
      <h1>Irtaqi · ارتقِ</h1>
      <p>Choose your language · اختر لغتك</p>
      <div class="choice">
        <button data-lang="en">English</button>
        <button data-lang="ar">العربية</button>
      </div>
    </div>`;
  $$('[data-lang]').forEach((b) => b.addEventListener('click', () => { setLang(b.dataset.lang); render(); }));
}

// ---------- Home ----------

export async function renderHome() {
  const halaqat = await store.listHalaqat();
  const cards = await Promise.all(halaqat.map(async (h) => {
    const n = (await store.listStudents(h.id)).length;
    return `
      <a class="card" href="#/h/${h.id}">
        <div class="row">
          <div class="grow"><strong>${esc(dn(h))}</strong><div class="muted">${n} ${t('students')}</div></div>
          <span class="pill">${t(`prog_${h.program}`)}</span>
        </div>
      </a>`;
  }));
  const school = isDemo() ? null : await store.account.currentSchool();
  app.innerHTML = `
    ${topbar(t('appName'))}
    <main>
      ${school ? `<a class="card row" href="#/school" style="text-decoration:none;color:inherit">
        <span class="grow"><span class="muted small">${t('school')}</span><br><strong>${esc(school.name)}</strong></span>
        <span class="pill">${t(`role_${school.role}`)}</span></a>` : ''}
      ${isDemo() ? '' : stuckCard()}
      ${installCard()}
      <h2>${t('halaqat')}</h2>
      ${cards.join('') || `<div class="empty-state">${t('noHalaqat')}</div>`}
      <div class="btn-row">
        ${!school || school.role !== 'teacher' ? `<a class="btn" href="#/h/new">+ ${t('newHalaqa')}</a>` : ''}
        ${(!school || school.role !== 'teacher') && halaqat.length ? `<a class="btn secondary" href="#/dashboard">📊 ${t('dashboard')}</a>` : ''}
        ${halaqat.length === 0 && isDemo() ? `<button class="btn secondary" id="sample">${t('loadSample')}</button>` : ''}
      </div>
    </main>`;
  $('#sample')?.addEventListener('click', async () => { await store.loadSample(); render(); });
  wireInstallCard();
}
