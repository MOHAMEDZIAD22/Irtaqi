// Irtaqi main file: decides which page to show and wires up the buttons.
//
// Pages are chosen by the part of the address after "#" (called "hash routing").
// GitHub Pages only serves files, so this lets one index.html act as many pages:
//   #/                     home (list of halaqat)
//   #/h/new                create a halaqa
//   #/h/ID                 halaqa: students
//   #/h/ID/record          record a session (voice or typing)
//   #/h/ID/board           leaderboard
//   #/h/ID/edit            edit halaqa (program + recitation parts)
//   #/s/ID                 one student's page
//   #/p/TOKEN              parent page (read-only)
//   #/settings             language, backup
//
// Each screen lives in js/screens/; shared helpers are in js/ui.js.

import * as store from './store.js';
import { isDemo } from './config.js';
import { applyLang, getLang, t } from './i18n.js';
import { renderAttendance } from './screens/attendance.js';
import { renderAuth, renderNewPassword, renderOnboarding } from './screens/auth.js';
import { renderBoard } from './screens/board.js';
import { renderCertificate, renderParentCertificate } from './screens/certificate.js';
import { renderDashboard } from './screens/dashboard.js';
import { renderHalaqa, renderHalaqaForm, renderHalaqaMore } from './screens/halaqa.js';
import { renderHome, renderNotFound, renderWelcome } from './screens/home.js';
import { renderMyChildren, renderParent } from './screens/parent.js';
import { renderRecord } from './screens/record.js';
import { renderParentReport, renderTeacherReport } from './screens/report.js';
import { renderSchool } from './screens/school.js';
import { renderSettings } from './screens/settings.js';
import { renderOutbox } from './screens/outbox.js';
import { renderPrivacy, renderStudent } from './screens/student.js';
import { $, app, friendlyError, isNetworkError, state, toast } from './ui.js';
import { todayISO } from './util.js';

// ---------- Router ----------

// True once the Supabase library has been loaded (we never load it just to check).
const client_ready = () => !isDemo() && store.account.isLoaded();

export async function render() {
  // Stop the microphone when leaving a page.
  if (state.stopVoice) { state.stopVoice(); state.stopVoice = null; }

  applyLang();
  // First visit: ask for the language before anything else.
  if (!getLang()) return renderWelcome();

  // Links from Supabase emails come back as "#access_token=...&type=recovery" or "#error=...".
  // Let Supabase read them first, then clean the address so the router sees a normal page.
  const rawHash = location.hash;
  const fromEmail = /access_token=|error=|type=recovery/.test(rawHash);
  if (fromEmail && !isDemo()) {
    const wantsRecovery = rawHash.includes('type=recovery');
    const emailError = new URLSearchParams(rawHash.slice(1)).get('error_description');
    await store.account.currentUser().catch(() => null); // lets Supabase finish reading the link
    history.replaceState(null, '', `${location.pathname}#/`);
    if (emailError) toast(emailError, true);
    if (wantsRecovery) state.pendingRecovery = true;
  }
  // Stay on "new password" even if Supabase changes the address again (hashchange).
  if (!isDemo() && (state.pendingRecovery || (client_ready() && store.account.isRecovering()))) return renderNewPassword();

  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  // Every part of the address is an id, token, date or word: letters, digits, "-", "_", ".".
  // Anything else (for example "<script>") is refused here, before any page uses it.
  if (parts.some((x) => !/^[\w.-]{1,80}$/.test(x))) { applyLang(); return renderNotFound(); }
  window.scrollTo(0, 0);

  // Lesson 2 (Ghiras v125, v139): load the data first, then draw. Each page checks
  // that what it needs exists, and shows "Not found" instead of crashing.
  try {
    // Privacy page: open to everyone, no account needed.
    if (parts[0] === 'privacy') return renderPrivacy();
    // Parents never need an account.
    if (parts[0] === 'p' && parts[1] && parts[2] === 'cert') return await renderParentCertificate(parts[1], parts[3], parts[4], parts[5]);
    if (parts[0] === 'p' && parts[1] && parts[2] === 'report') return await renderParentReport(parts[1], parts[3] || todayISO().slice(0, 7));
    if (parts[0] === 'p' && parts[1]) return await renderParent(parts[1]);

    if (!isDemo()) {
      const acc = store.account;
      let user = null;
      try { user = await acc.currentUser(); } catch (e) { console.error(e); toast(t('offline'), true); }
      // Back from Google after "Link my account" on a child's page: finish linking, go back there.
      const pendingLink = localStorage.getItem('irtaqi.pendingLink');
      if (user && pendingLink) {
        localStorage.removeItem('irtaqi.pendingLink');
        try {
          const sid = await acc.linkParent(pendingLink);
          toast(sid ? t('linkDone') : t('linkFailed'), !sid);
        } catch (e) { toast(friendlyError(e), true); }
        location.hash = `#/p/${pendingLink}`;
        return;
      }
      // Invite link: #/join/CODE. Remember the code until the teacher has an account.
      if (parts[0] === 'join' && parts[1]) {
        try { localStorage.setItem(PENDING_JOIN, parts[1]); } catch { /* ignore */ }
        if (user) return await finishJoin();
      }
      if (!user) {
        // A parent who installed the app: open their child's page, not the teacher login.
        const parentToken = localStorage.getItem('irtaqi.parentToken');
        if (parentToken && parts.length === 0) { location.hash = `#/p/${parentToken}`; return; }
        return renderAuth('login');
      }
      if (localStorage.getItem(PENDING_JOIN)) return await finishJoin();
      if (parts[0] === 'children') return await renderMyChildren();
      const school = await acc.currentSchool();
      if (!school) {
        // A parent (linked children, no school) gets their children, not the teacher setup.
        const kids = await acc.myChildren().catch(() => []);
        if (kids.length) return await renderMyChildren();
        return renderOnboarding();
      }
      if (parts[0] === 'school') return await renderSchool(school);
    }

    if (parts.length === 0) return await renderHome();
    if (parts[0] === 'settings') return await renderSettings();
    if (parts[0] === 'h' && parts[1] === 'new') return await renderHalaqaForm(null);
    if (parts[0] === 'h' && parts[1]) {
      const halaqa = await store.getHalaqa(parts[1]);
      if (!halaqa) return renderNotFound();
      if (parts[2] === 'record') return await renderRecord(halaqa, parts[3]);
      if (parts[2] === 'board') return await renderBoard(halaqa, parts[3] || 'today');
      if (parts[2] === 'attendance') return await renderAttendance(halaqa, parts[3] || todayISO());
      if (parts[2] === 'edit') return await renderHalaqaForm(halaqa);
      if (parts[2] === 'more') return await renderHalaqaMore(halaqa);
      return await renderHalaqa(halaqa);
    }
    if (parts[0] === 's' && parts[1] && parts[2] === 'report') return await renderTeacherReport(parts[1], parts[3] || todayISO().slice(0, 7));
    if (parts[0] === 's' && parts[1]) return await renderStudent(parts[1]);
    if (parts[0] === 'cert' && parts[3]) return await renderCertificate(parts[1], parts[2], parts[3], parts[4]);
    if (parts[0] === 'dashboard') return await renderDashboard();
    if (parts[0] === 'outbox') return await renderOutbox();
    return renderNotFound();
  } catch (err) {
    console.error(err);
    toast(friendlyError(err), true);
  }
}

window.addEventListener('hashchange', render);

// Internet came back: send everything that was saved offline.
async function syncNow() {
  if (isDemo() || !store.pendingCount()) return;
  const stuckBefore = store.stuckItems().length;
  const sent = await store.flushOutbox().catch(() => 0);
  const stuckNow = store.stuckItems().length;
  // Something the server refused: tell the teacher (it waits on the "Not sent" page).
  if (stuckNow > stuckBefore) toast(t('stuckCard').replace('{n}', stuckNow), true);
  else if (sent) toast(t('synced').replace('{n}', sent));
  if (sent || stuckNow > stuckBefore) render();
}
window.addEventListener('online', syncNow);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
setTimeout(syncNow, 1500);

const PENDING_JOIN = 'irtaqi.pendingJoin';

async function finishJoin() {
  const code = localStorage.getItem(PENDING_JOIN);
  localStorage.removeItem(PENDING_JOIN);
  try {
    await store.account.joinSchool(code);
    toast(t('joined'));
  } catch (e) {
    toast(isNetworkError(e) ? t('offline') : t('inviteInvalid'), true);
  }
  location.hash = '#/';
  if (location.hash === '#/') render();
}

// ---------- Service worker: offline + auto-update (lesson 8, Ghiras v146) ----------

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.update();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update(); });
  }).catch((e) => console.warn('SW failed', e));
  // When a NEW version takes over, reload once so the teacher sees it.
  // (On the very first visit there is no old version, so no reload.)
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !hadController) return;
    reloaded = true;
    location.reload();
  });
}

render();
