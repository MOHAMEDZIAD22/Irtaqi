// Parent page (read-only, opened with the secret link).
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { render } from '../app.js';
import { getLang, setLang, t } from '../i18n.js';
import { installCard } from '../install.js';
import { notifyCard } from '../notify.js';
import { renderNotFound } from './home.js';
import { attendanceSummary, fold, historyList, progressPanel, progressSummary, testsCard } from './progress-cards.js';
import { $, app, describePart, dn, friendlyError, isNetworkError, toast, topbar } from '../ui.js';
import { esc, todayISO } from '../util.js';

export async function renderParent(token) {
  const view = await store.getParentView(token);
  if (!view) return renderNotFound();
  const { student, halaqa: h, sessions } = view;
  const homework = sessions.find((s) => s.next)?.next;
  const won = (view.awards || []).map((k) => t(k));

  app.innerHTML = `
    <header class="topbar"><img class="brand" src="icons/icon.svg" alt=""><h1>${t('appName')}</h1>
      <button class="icon-btn" id="lang">${getLang() === 'ar' ? 'EN' : 'ع'}</button></header>
    <main>
      ${installCard()}
      <h2>${t('progressOf')} ${esc(dn(student))}</h2>
      ${notifyCard(token)}
      <div class="muted" style="margin-bottom:12px">${view.school ? `${esc(view.school)} · ` : ''}${esc(dn(h))} · ${t(`prog_${h.program}`)}</div>
      ${won.length ? `<section class="card"><strong>🏆 ${t('awards')}</strong><div>${won.map((w) => `<span class="pill" style="margin:6px 4px 0 0">${w}</span>`).join('')}</div></section>` : ''}
      ${homework ? `<section class="card"><strong>${t('homework')}</strong><div style="margin-top:4px">${describePart(homework, h.program)}</div></section>` : ''}
      ${sessions.length ? progressSummary(sessions, h.program) : ''}
      <div class="btn-row" style="margin-top:0;margin-bottom:12px"><a class="btn secondary" href="#/p/${token}/report">📄 ${t('monthlyReport')}</a></div>
      ${progressPanel(sessions, h, `#/p/${token}/cert`)}
      ${attendanceSummary(view.attendance || [])}
      ${testsCard(sessions)}
      ${fold(`🗂 ${t('history')} (${sessions.length})`, sessions.length ? historyList(sessions, h.program, { canDelete: false }) : `<div class="muted">${t('never')}</div>`)}
      <div class="btn-row" style="justify-content:center"><button class="btn" id="ack">${localStorage.getItem(`irtaqi.ack.${token}`) === todayISO() ? `✓ ${t('ackDone')}` : `✓ ${t('ackButton')}`}</button></div>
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
  $('#ack').addEventListener('click', async () => {
    try {
      await store.parentAck(token);
      localStorage.setItem(`irtaqi.ack.${token}`, todayISO());
      $('#ack').textContent = `✓ ${t('ackDone')}`;
      toast(t('ackThanks'));
    } catch (e) { toast(friendlyError(e), true); }
  });
  $('#lang').addEventListener('click', () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); render(); });
}
