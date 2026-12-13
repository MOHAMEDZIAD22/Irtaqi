// Settings page.
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { render } from '../app.js';
import { isDemo, setDemo } from '../config.js';
import { getLang, setLang, t } from '../i18n.js';
import { installCard, wireInstallCard } from '../install.js';
import { fold } from './progress-cards.js';
import { backupCard, wireBackup } from './school.js';
import { $, $$, app, hasOnline, toast, topbar } from '../ui.js';
import { todayISO } from '../util.js';

// ---------- Settings ----------

export async function renderSettings() {
  const lang = getLang();
  app.innerHTML = `
    ${topbar(t('settings'), '#/')}
    <main>
      <section class="card">
        <strong>${t('language')}</strong>
        <div class="btn-row">
          <button class="btn ${lang === 'en' ? '' : 'secondary'}" data-lang="en">English</button>
          <button class="btn ${lang === 'ar' ? '' : 'secondary'}" data-lang="ar">العربية</button>
        </div>
      </section>
      ${!isDemo() ? `
      <section class="card">
        <div class="btn-row" style="margin-top:0">
          <a class="btn secondary" href="#/school">${t('school')}</a>
          <button class="btn danger" id="logout">${t('logout')}</button>
        </div>
      </section>` : ''}
      ${isDemo() && hasOnline() ? `
      <section class="card">
        <div class="muted small">${t('demoBanner')}</div>
        <div class="btn-row"><button class="btn" id="leaveDemo">${t('leaveDemo')}</button></div>
      </section>` : ''}
      ${isDemo() ? backupCard() : ''}
      ${isDemo() ? fold(`🧪 ${t('demoTools')}`, `
        <div class="muted small">${t('demoToolsHelp')}</div>
        <div class="btn-row">
          <button class="btn secondary" id="export">${t('exportData')}</button>
          <label class="btn secondary" style="margin:0">${t('importData')}<input type="file" id="import" accept="application/json" hidden></label>
          <button class="btn secondary" id="sample">${t('loadSample')}</button>
          <button class="btn danger" id="reset">${t('resetData')}</button>
        </div>`) : ''}
      ${installCard({ force: true }).replace('id="installCard"', 'id="installCard" data-force="1"')}
      <p class="muted small" style="text-align:center"><a href="#/privacy">${t('privacy')}</a> · Irtaqi · ${document.documentElement.dataset.version || ''}</p>
    </main>`;
  wireInstallCard();

  $$('[data-lang]').forEach((b) => b.addEventListener('click', () => { setLang(b.dataset.lang); render(); }));
  $('#logout')?.addEventListener('click', async () => {
    // Unsent work stays on this phone for this teacher; say so before logging out.
    const n = await store.account.myPendingCount().catch(() => 0);
    if (n && !confirm(t('logoutPending').replace('{n}', n))) return;
    await store.account.signOut();
    location.hash = '#/';
    render();
  });
  wireBackup('Demo');
  $('#leaveDemo')?.addEventListener('click', () => { setDemo(false); location.hash = '#/'; render(); });
  $('#export')?.addEventListener('click', async () => {
    const blob = new Blob([await store.exportAll()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `irtaqi-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('#import')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    await store.importAll(await file.text());
    toast(t('saved'));
    location.hash = '#/';
  });
  $('#sample')?.addEventListener('click', async () => { await store.loadSample(); location.hash = '#/'; });
  $('#reset')?.addEventListener('click', async () => {
    if (!confirm(t('confirmReset'))) return;
    await store.resetAll();
    location.hash = '#/';
    render();
  });
}
