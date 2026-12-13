// Parent page (read-only, opened with the secret link), linking a parent's Google account,
// and the signed-in parent's list of children.
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { render } from '../app.js';
import { getLang, setLang, t } from '../i18n.js';
import { installCard, wireInstallCard } from '../install.js';
import { isDemo } from '../config.js';
import { notifyCard } from '../notify.js';
import { attendanceSummary, fold, historyList, progressPanel, progressSummary, testsCard } from './progress-cards.js';
import { $, app, describePart, dn, friendlyError, isNetworkError, toast, topbar } from '../ui.js';
import { esc, todayISO } from '../util.js';

// Card on the parent page: link this child to the parent's Google account.
async function linkCard(token) {
  if (isDemo()) return '';
  let user = null;
  let linked = false;
  try {
    user = await store.account.currentUser();
    if (user) linked = (await store.account.myChildren()).some((k) => k.token === token);
  } catch { /* offline: just show nothing */ return ''; }
  if (linked) {
    return `<div class="muted small linked-line">✓ ${t('linkedTo')} ${esc(user.email || '')} · <a href="#/children">${t('myChildren')}</a></div>`;
  }
  return `
    <section class="card">
      <strong>🔗 ${t('linkTitle')}</strong>
      <div class="muted small">${t('linkHelp')}</div>
      <div class="btn-row">
        <button class="btn secondary" id="linkBtn">${user ? `${t('linkThisAccount')} (${esc(user.email || '')})` : t('linkWithGoogle')}</button>
      </div>
    </section>`;
}

// The link does not open (wrong, changed, or closed by the teacher).
function renderLinkClosed(token) {
  app.innerHTML = `
    ${topbar(t('appName'))}
    <main>
      <section class="card">
        <strong>🔒 ${t('linkClosedTitle')}</strong>
        <p class="muted">${t('linkClosedHelp')}</p>
        ${isDemo() ? '' : `<div class="btn-row"><button class="btn" id="g">${t('linkWithGoogle')}</button></div>`}
      </section>
    </main>`;
  $('#g')?.addEventListener('click', async () => {
    try { await store.account.signInWithGoogle({ linkToken: token }); } catch (e) { toast(friendlyError(e), true); }
  });
}

// A signed-in parent's children (#/children).
export async function renderMyChildren() {
  const kids = await store.account.myChildren();
  const user = await store.account.currentUser();
  app.innerHTML = `
    ${topbar(t('myChildren'))}
    <main>
      ${installCard()}
      ${kids.length ? kids.map((k) => `
        <a class="card" href="#/p/${esc(k.token)}">
          <strong>${esc(getLang() === 'ar' && k.nameAr ? k.nameAr : k.name)}</strong>
          <div class="muted">${esc(getLang() === 'ar' && k.halaqaAr ? k.halaqaAr : k.halaqa)}</div>
        </a>`).join('') : `<div class="empty-state">${t('noChildren')}</div>`}
      <p class="muted small" style="text-align:center">${esc(user?.email || '')}</p>
      <div class="btn-row" style="justify-content:center"><button class="btn danger" id="out">${t('logout')}</button></div>
    </main>`;
  wireInstallCard();
  $('#out').addEventListener('click', async () => { await store.account.signOut(); location.hash = '#/'; render(); });
}

export async function renderParent(token) {
  const view = await store.getParentView(token);
  if (!view) return renderLinkClosed(token);
  const { student, halaqa: h, sessions } = view;
  const homework = sessions.find((s) => s.next)?.next;
  const won = (view.awards || []).map((k) => t(k));

  app.innerHTML = `
    <header class="topbar"><img class="brand" src="icons/icon.svg" alt=""><h1>${t('appName')}</h1>
      <button class="icon-btn" id="lang">${getLang() === 'ar' ? 'EN' : 'ع'}</button></header>
    <main>
      ${installCard()}
      <h2>${t('progressOf')} ${esc(dn(student))}</h2>
      <div class="muted" style="margin:-6px 0 12px">${view.school ? `${esc(view.school)} · ` : ''}${esc(dn(h))}</div>
      ${sessions.length ? `
      <section class="card latest">
        <strong>🕌 ${t('lastRecitation')}</strong>
        ${historyList([sessions[0]], h.program, { canDelete: false })}
        ${homework ? `<div class="homework"><strong>📌 ${t('homework')}:</strong> ${describePart(homework, h.program)}</div>` : ''}
        <div class="btn-row" style="justify-content:center"><button class="btn" id="ack">${localStorage.getItem(`irtaqi.ack.${token}`) === todayISO() ? `✓ ${t('ackDone')}` : `✓ ${t('ackButton')}`}</button></div>
      </section>` : `<div class="empty-state">${t('never')}</div>`}
      ${won.length ? `<section class="card"><strong>🏆 ${t('awards')}</strong><div>${won.map((w) => `<span class="pill" style="margin:6px 4px 0 0">${w}</span>`).join('')}</div></section>` : ''}
      ${progressPanel(sessions, h, `#/p/${token}/cert`)}
      ${sessions.length ? progressSummary(sessions, h.program) : ''}
      ${attendanceSummary(view.attendance || [])}
      <div class="btn-row" style="margin-top:0;margin-bottom:12px"><a class="btn secondary" href="#/p/${token}/report">📄 ${t('monthlyReport')}</a></div>
      ${testsCard(sessions)}
      ${fold(`🗂 ${t('history')} (${sessions.length})`, sessions.length ? historyList(sessions, h.program, { canDelete: false }) : `<div class="muted">${t('never')}</div>`)}
      ${await linkCard(token)}
      ${notifyCard(token)}
      <p class="muted small" style="text-align:center">${t('readOnly')} · <a href="#/privacy">${t('privacy')}</a></p>
    </main>`;
  $('#notifyBtn')?.addEventListener('click', async () => {
    $('#notifyBtn').disabled = true;
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast(t('notifyBlocked'), true); render(); return; }
      await store.pushSubscribe(token, getLang());
      localStorage.setItem('irtaqi.push', token);
      toast(t('notifyOn'));
      render();
    } catch (e) { toast(isNetworkError(e) ? t('offline') : friendlyError(e, 'notifyFailed'), true); $('#notifyBtn').disabled = false; }
  });
  $('#ack')?.addEventListener('click', async () => {
    try {
      await store.parentAck(token);
      localStorage.setItem(`irtaqi.ack.${token}`, todayISO());
      $('#ack').textContent = `✓ ${t('ackDone')}`;
      toast(t('ackThanks'));
    } catch (e) { toast(friendlyError(e), true); }
  });
  $('#lang').addEventListener('click', () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); render(); });
  $('#linkBtn')?.addEventListener('click', async () => {
    $('#linkBtn').disabled = true;
    try {
      if (await store.account.currentUser()) {
        const sid = await store.account.linkParent(token);
        toast(sid ? t('linkDone') : t('linkFailed'), !sid);
        render();
      } else {
        await store.account.signInWithGoogle({ linkToken: token }); // goes to Google and back
      }
    } catch (e) { toast(friendlyError(e), true); $('#linkBtn').disabled = false; }
  });
}
