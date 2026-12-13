// Welcome (language choice), home (list of halaqat), and "not found".
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { stuckCard } from './outbox.js';
import { render } from '../app.js';
import { isDemo } from '../config.js';
import { setLang, t } from '../i18n.js';
import { installCard, wireInstallCard } from '../install.js';
import { $, $$, app, countStudents, dn, state, topbar } from '../ui.js';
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
          <div class="grow"><strong>${esc(dn(h))}</strong><div class="muted">${countStudents(n)}</div></div>
          <span class="pill">${t(`prog_${h.program}`)}</span>
        </div>
      </a>`;
  }));
  const school = isDemo() ? null : await store.account.currentSchool();
  app.innerHTML = `
    ${topbar(t('appName'))}
    <main>
      ${isDemo() ? '' : stuckCard()}
      <h2>${t('halaqat')}</h2>
      ${cards.join('') || `<div class="empty-state">${t('noHalaqat')}</div>`}
      <div class="btn-row">
        ${!school || school.role !== 'teacher' ? `<a class="btn" href="#/h/new">+ ${t('newHalaqa')}</a>` : ''}
        ${halaqat.length === 0 && isDemo() ? `<button class="btn secondary" id="sample">${t('loadSample')}</button>` : ''}
      </div>
      ${installCard()}
      ${school || ((!school || school.role !== 'teacher') && halaqat.length) ? `
      <div class="home-links">
        ${school ? `<a href="#/school">🏫 ${esc(school.name)} · ${t(`role_${school.role}`)}</a>` : ''}
        ${(!school || school.role !== 'teacher') && halaqat.length ? `<a href="#/dashboard">📊 ${t('dashboard')}</a>` : ''}
      </div>` : ''}
    </main>`;
  $('#sample')?.addEventListener('click', async () => { await store.loadSample(); render(); });
  wireInstallCard();
}
