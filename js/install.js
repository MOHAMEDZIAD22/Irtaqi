// "Install the app on your phone" card (Android prompt + iPhone steps).
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import { t } from './i18n.js';
import { $, app } from './ui.js';

// ---------- Install the app on the phone (like Ghiras) ----------
// Android / Chrome: the browser gives us an install prompt we can show with a button.
// iPhone: Safari has no prompt, so we show the 3 steps (Share -> Add to Home Screen -> Add).

export let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; refreshInstallCard(); });
window.addEventListener('appinstalled', () => { installPrompt = null; try { localStorage.setItem('irtaqi.installed', '1'); } catch { /* ignore */ } refreshInstallCard(); });

export const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true
  || localStorage.getItem('irtaqi.installed') === '1';
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isIOSSafari = () => isIOS() && !/crios|fxios|edgios|gsa/i.test(navigator.userAgent);

export function installCard({ force = false } = {}) {
  if (isInstalled()) return force ? `<section class="card"><strong>📲 ${t('installTitle')}</strong><div class="muted small">${t('installDone')}</div></section>` : '';
  const later = Number(localStorage.getItem('irtaqi.installLater') || 0);
  if (!force && Date.now() - later < 14 * 864e5) return ''; // "Later" hides it for 2 weeks
  let body;
  if (installPrompt) {
    body = `<div class="btn-row"><button class="btn" id="installBtn">${t('installNow')}</button></div>`;
  } else if (isIOS() && !isIOSSafari()) {
    body = `<div class="small">${t('installOpenSafari')}</div>`;
  } else if (isIOS()) {
    body = `<ol class="small install-steps"><li>${t('installStep1')}</li><li>${t('installStep2')}</li><li>${t('installStep3')}</li></ol>`;
  } else {
    body = `<div class="small">${t('installMenu')}</div>`;
  }
  return `
    <section class="card install-card" id="installCard">
      <div class="row"><strong class="grow">📲 ${t('installTitle')}</strong>
        ${force ? '' : `<button class="icon-btn" id="installLater">${t('later')}</button>`}</div>
      <div class="muted small">${t('installWhy')}</div>
      ${body}
    </section>`;
}

export function wireInstallCard() {
  $('#installBtn')?.addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => null);
    installPrompt = null;
    refreshInstallCard();
  });
  $('#installLater')?.addEventListener('click', () => {
    localStorage.setItem('irtaqi.installLater', String(Date.now()));
    $('#installCard')?.remove();
  });
}

export function refreshInstallCard() {
  const old = document.getElementById('installCard');
  if (!old) return;
  const force = old.dataset.force === '1';
  const wrap = document.createElement('div');
  wrap.innerHTML = installCard({ force });
  old.replaceWith(...wrap.childNodes);
  wireInstallCard();
}
