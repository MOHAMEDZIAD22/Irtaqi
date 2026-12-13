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

import * as store from './store.js';
import { t, tIn, getLang, setLang, applyLang } from './i18n.js';
import { esc, todayISO, readNumber, dateToISO } from './util.js';
import { SURAHS } from './surahs.js';
import { parseTranscript } from './parser.js';
import { voiceSupported, startListening } from './voice.js';
import { leaderboard, sessionScore, starsTotal, weeklyStars } from './stats.js';
import { hifzProgress, qaidaProgress, pagesBetween, revisionDue, QURAN } from './progress.js';
import { isDemo, setDemo, SUPABASE_URL } from './config.js';
import { downloadBackup } from './backup.js';
import { privacyHtml } from './screens/privacy.js';

const hasOnline = () => Boolean(SUPABASE_URL);

const app = document.getElementById('app');

// Show the Arabic name when the screen is in Arabic and one was entered.
const dn = (x) => (x && getLang() === 'ar' && x.nameAr ? x.nameAr : x?.name || '');

// ---------- Small UI helpers ----------

let toastTimer;
// Show errors in plain words. Network problems get one friendly line; the technical
// text goes to the console only (teachers should never see "Failed to fetch ...").
function isNetworkError(e) {
  const m = String(e?.message || e || '').toLowerCase();
  return /failed to fetch|networkerror|network error|load failed|dynamically imported|importing a module|fetch failed|err_internet|timeout/.test(m);
}
function friendlyError(e, prefixKey) {
  console.error(e);
  const m = String(e?.message || e || '');
  if (m.startsWith('err') && t(m) !== m) return t(m);
  if (isNetworkError(e)) return t('offline');
  const base = prefixKey ? t(prefixKey) : t('errGeneric');
  return m ? `${base} (${m})` : base;
}

function toast(message, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = isError ? 'show error' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, isError ? 5000 : 2500);
}

// Lesson 3 (Ghiras v132-133): every unexpected error is shown, never silent.
window.addEventListener('error', (e) => toast(friendlyError(e.error || e), true));
window.addEventListener('unhandledrejection', (e) => toast(`Error: ${e.reason?.message || e.reason}`, true));

const $ = (sel) => app.querySelector(sel);
const $$ = (sel) => Array.from(app.querySelectorAll(sel));

function surahName(num) {
  const s = SURAHS[num - 1];
  if (!s) return '';
  return getLang() === 'ar' ? s[2] : s[1];
}

// Same date style on every phone: iPhone writes Arabic dates with ١٢٣ and Chrome with 123,
// so the app picks 123 for screens (certificates keep their own Arabic digits).
function uiLocale(lang = getLang()) {
  return lang === 'ar' ? 'ar-u-nu-latn' : 'en-US';
}

// "13 Dec" / "13 ديسمبر" for tables where the weekday is already shown.
function shortDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(uiLocale(), { month: 'short', day: 'numeric' });
}

function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const locale = uiLocale();
  return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' });
}

function fmt(n) {
  return n == null ? '' : String(Math.round(n * 10) / 10);
}

// One line describing a recited part, e.g. "Al-Mulk 1–15 · 90%"
function describePart(p, program) {
  // Show what the record holds, not what the halaqa does now: a student moved from
  // Noorani Qaida to Tajweed keeps showing old lessons as lessons.
  const bits = [];
  if (p.lesson != null) bits.push(`${t('lesson')} ${p.lesson}`);
  if (p.page != null) bits.push(`${t('page')} ${p.page}`);
  {
    if (p.topic) bits.push(esc(p.topic));
    if (p.surah) {
      const range = p.fromAyah != null ? ` ${p.fromAyah}${p.toAyah != null ? `–${p.toAyah}` : ''}` : '';
      bits.push(`${esc(surahName(p.surah))}${range}`);
    }
  }
  if (p.score != null) bits.push(`${fmt(p.score)}%`);
  const mistakes = [];
  if (p.mistakesHifz) mistakes.push(`${p.mistakesHifz} ${t('hifzMistakesShort')}`);
  if (p.mistakesTajweed) mistakes.push(`${p.mistakesTajweed} ${t('tajweedMistakesShort')}`);
  if (mistakes.length) bits.push(mistakes.join(', '));
  return bits.join(' · ');
}

function partLabel(part) {
  return t(`part_${part}`);
}

function topbar(title, backHref) {
  return `
    <header class="topbar">
      ${backHref ? `<a class="icon-btn" href="${backHref}" aria-label="${t('back')}">${getLang() === 'ar' ? '→' : '←'}</a>` : ''}
      <a href="#/" class="brand-link" aria-label="${t('appName')}"><img class="brand" src="icons/icon.svg" alt=""></a>
      <h1><a href="#/">${esc(title)}</a></h1>
      <a class="icon-btn" href="#/settings" aria-label="${t('settings')}">⚙︎</a>
    </header>
    ${isDemo() ? `<div class="demo-banner">${t('demoBanner')}</div>` : ''}
    ${!isDemo() && store.pendingCount() ? `<div class="demo-banner">${t('pendingUpload').replace('{n}', store.pendingCount())}</div>` : ''}`;
}

const MIC_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>';

// ---------- Automatic notifications to parents ----------

// A part in words, in a chosen language (the parent's, not the teacher's screen).
function partIn(p, lang) {
  const bits = [];
  if (p.lesson != null) bits.push(`${tIn(lang, 'lesson')} ${p.lesson}`);
  if (p.page != null) bits.push(`${tIn(lang, 'page')} ${p.page}`);
  if (p.surah) {
    const sname = SURAHS[p.surah - 1]?.[lang === 'ar' ? 2 : 1] || '';
    bits.push(`${sname}${p.fromAyah != null ? ` ${p.fromAyah}${p.toAyah != null ? `–${p.toAyah}` : ''}` : ''}`);
  }
  if (p.score != null) bits.push(`${Math.round(p.score)}%`);
  return bits.join(' · ');
}

// Build the same message in English and Arabic; the server picks each phone's language.
function bothLangs(fn) { return { en: fn('en'), ar: fn('ar') }; }
const nameIn = (x, lang) => (lang === 'ar' && x?.nameAr ? x.nameAr : x?.name || '');

function pushToParent(student, h, kind, extra = {}) {
  if (isDemo()) return;
  const url = extra.url || parentUrl(student);
  const messages = bothLangs((lang) => {
    const name = nameIn(student, lang);
    const hal = nameIn(h, lang);
    switch (kind) {
      case 'session': return {
        title: `${name} · ${tIn(lang, 'pushSessionTitle')}`,
        body: (extra.parts || []).map((p) => `${p.part !== 'main' ? `${tIn(lang, `part_${p.part}`)}: ` : ''}${partIn(p, lang)}`).join('\n')
          + (extra.next ? `\n${tIn(lang, 'nextTime')}: ${partIn(extra.next, lang)}` : ''),
      };
      case 'absent': return { title: tIn(lang, 'appName'), body: tIn(lang, 'absentMsg').replace('{name}', name).replace('{halaqa}', hal).replace('{date}', extra.date) };
      case 'award': return { title: '🏆 ' + tIn(lang, 'appName'), body: tIn(lang, 'shareAwardWeek').replace('{name}', name).replace('{award}', tIn(lang, extra.award)).replace('{halaqa}', hal) };
      case 'done': return { title: '🎓 ' + tIn(lang, 'appName'), body: tIn(lang, 'shareDone').replace('{name}', name).replace('{what}', extra.what[lang]) };
      case 'report': return { title: '📄 ' + tIn(lang, 'monthlyReport'), body: tIn(lang, 'reportMsg').replace('{name}', name).replace('{month}', extra.month[lang]) };
      default: return { title: tIn(lang, 'appName'), body: '' };
    }
  });
  store.notifyParent(student.id, messages, url);
}

function notifyCard(token) {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let body;
  if (isDemo()) body = `<div class="muted small">${t('notifyDemo')}</div>`;
  else if (localStorage.getItem('irtaqi.push') === token && Notification.permission === 'granted') body = `<div class="small">✓ ${t('notifyOn')}</div>`;
  else if (isIOS() && !isInstalled()) body = `<div class="muted small">${t('notifyInstallFirst')}</div>`;
  else if (!supported) body = `<div class="muted small">${t('notifyUnsupported')}</div>`;
  else if (Notification.permission === 'denied') body = `<div class="muted small">${t('notifyBlocked')}</div>`;
  else body = `<div class="btn-row"><button class="btn" id="notifyBtn">🔔 ${t('notifyTurnOn')}</button></div>`;
  return `<section class="card"><strong>🔔 ${t('notifyTitle')}</strong><div class="muted small">${t('notifyWhy')}</div>${body}</section>`;
}

// ---------- Install the app on the phone (like Ghiras) ----------
// Android / Chrome: the browser gives us an install prompt we can show with a button.
// iPhone: Safari has no prompt, so we show the 3 steps (Share -> Add to Home Screen -> Add).

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; refreshInstallCard(); });
window.addEventListener('appinstalled', () => { installPrompt = null; try { localStorage.setItem('irtaqi.installed', '1'); } catch { /* ignore */ } refreshInstallCard(); });

const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true
  || localStorage.getItem('irtaqi.installed') === '1';
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isIOSSafari = () => isIOS() && !/crios|fxios|edgios|gsa/i.test(navigator.userAgent);

function installCard({ force = false } = {}) {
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

function wireInstallCard() {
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

function refreshInstallCard() {
  const old = document.getElementById('installCard');
  if (!old) return;
  const force = old.dataset.force === '1';
  const wrap = document.createElement('div');
  wrap.innerHTML = installCard({ force });
  old.replaceWith(...wrap.childNodes);
  wireInstallCard();
}

// ---------- Router ----------

let stopVoice = null;
let pendingRecovery = false;
// True once the Supabase library has been loaded (we never load it just to check).
const client_ready = () => !isDemo() && store.account.isLoaded();

async function render() {
  // Stop the microphone when leaving a page.
  if (stopVoice) { stopVoice(); stopVoice = null; }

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
    if (wantsRecovery) pendingRecovery = true;
  }
  // Stay on "new password" even if Supabase changes the address again (hashchange).
  if (!isDemo() && (pendingRecovery || (client_ready() && store.account.isRecovering()))) return renderNewPassword();

  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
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
      const school = await acc.currentSchool();
      if (!school) return renderOnboarding();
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
      return await renderHalaqa(halaqa);
    }
    if (parts[0] === 's' && parts[1] && parts[2] === 'report') return await renderTeacherReport(parts[1], parts[3] || todayISO().slice(0, 7));
    if (parts[0] === 's' && parts[1]) return await renderStudent(parts[1]);
    if (parts[0] === 'cert' && parts[3]) return await renderCertificate(parts[1], parts[2], parts[3], parts[4]);
    if (parts[0] === 'dashboard') return await renderDashboard();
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
  const sent = await store.flushOutbox().catch(() => 0);
  if (sent) { toast(t('synced').replace('{n}', sent)); render(); }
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

// ---------- Login / sign up (online mode) ----------

function renderAuth(mode) {
  const signup = mode === 'signup';
  app.innerHTML = `
    <div class="welcome" style="justify-content:flex-start;padding-top:12vh">
      <img class="logo" src="icons/icon.svg" alt="">
      <h1>${t('appName')}</h1>
      <p>${signup ? t('createAccount') : t('teacherLogin')}</p>
      <div style="width:100%;max-width:360px">
        <button class="btn block google-btn" id="google" type="button">
          <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          ${t('googleLogin')}
        </button>
        <div class="or-line"><span>${t('or')}</span></div>
      </div>
      <form id="auth" class="card" style="width:100%;max-width:360px;text-align:start;color:var(--ink)">
        ${signup ? `<label for="aname">${t('yourName')}</label><input type="text" id="aname" required autocomplete="name">` : ''}
        <label for="aemail">${t('email')}</label>
        <input type="email" id="aemail" required autocomplete="email" inputmode="email" style="width:100%;min-height:44px;padding:9px 12px;border:1px solid var(--line);border-radius:10px;font:inherit">
        <label for="apass">${t('password')}</label>
        <input type="password" id="apass" required minlength="8" autocomplete="${signup ? 'new-password' : 'current-password'}" style="width:100%;min-height:44px;padding:9px 12px;border:1px solid var(--line);border-radius:10px;font:inherit">
        ${signup ? `<div class="muted small">${t('passwordHint')}</div>` : ''}
        <div class="btn-row"><button class="btn block" id="go" type="submit">${signup ? t('createAccount') : t('login')}</button></div>
        <div class="btn-row" style="justify-content:space-between">
          <a href="#" id="switch">${signup ? t('haveAccount') : t('noAccount')}</a>
          ${signup ? '' : `<a href="#" id="forgot">${t('forgotPassword')}</a>`}
          <a href="#" id="demo">${t('tryDemo')}</a>
        </div>
        <p class="muted small" style="text-align:center;margin:10px 0 0"><a href="#/privacy">${t('privacy')}</a></p>
      </form>
      <div class="choice" style="margin-top:14px;max-width:360px">
        <button data-lang="${getLang() === 'ar' ? 'en' : 'ar'}" style="min-height:40px;font-size:16px">${getLang() === 'ar' ? 'English' : 'العربية'}</button>
      </div>
    </div>`;
  $('[data-lang]').addEventListener('click', (e) => { setLang(e.target.dataset.lang); renderAuth(mode); });
  $('#switch').addEventListener('click', (e) => { e.preventDefault(); renderAuth(signup ? 'login' : 'signup'); });
  $('#google').addEventListener('click', async () => {
    try { await store.account.signInWithGoogle(); } // the page leaves for Google here
    catch (err) { toast(friendlyError(err), true); }
  });
  $('#forgot')?.addEventListener('click', async (e) => {
    e.preventDefault();
    const email = $('#aemail').value.trim();
    if (!email) { $('#aemail').focus(); return toast(t('enterEmailFirst'), true); }
    try {
      await store.account.sendPasswordReset(email);
      toast(t('resetSent'));
    } catch (err) {
      toast(friendlyError(err), true);
    }
  });
  $('#demo').addEventListener('click', (e) => { e.preventDefault(); setDemo(true); location.hash = '#/'; render(); });
  $('#auth').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#go');
    btn.disabled = true;
    try {
      const email = $('#aemail').value.trim();
      const pass = $('#apass').value;
      if (signup) {
        const { needsConfirm } = await store.account.signUp(email, pass, $('#aname').value.trim());
        if (needsConfirm) {
          app.querySelector('#auth').innerHTML = `<p>${t('checkEmail')}</p><div class="btn-row"><button class="btn block" id="back">${t('login')}</button></div>`;
          $('#back').addEventListener('click', () => renderAuth('login'));
          return;
        }
      } else {
        await store.account.signIn(email, pass);
      }
      render();
    } catch (err) {
      // Known login problems have a clear message in the teacher's language.
      toast(friendlyError(err), true);
      btn.disabled = false;
    }
  });
}

// ---------- Set a new password (after the reset email link) ----------

function renderNewPassword() {
  app.innerHTML = `
    <div class="welcome" style="justify-content:flex-start;padding-top:12vh">
      <img class="logo" src="icons/icon.svg" alt="">
      <h1>${t('appName')}</h1>
      <p>${t('newPassword')}</p>
      <form id="np" class="card" style="width:100%;max-width:360px;text-align:start;color:var(--ink)">
        <label for="p1">${t('newPassword')}</label>
        <input type="password" id="p1" required minlength="8" autocomplete="new-password" style="width:100%;min-height:44px;padding:9px 12px;border:1px solid var(--line);border-radius:10px;font:inherit">
        <div class="muted small">${t('passwordHint')}</div>
        <div class="btn-row"><button class="btn block" id="go" type="submit">${t('save')}</button></div>
      </form>
    </div>`;
  $('#np').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#go').disabled = true;
    try {
      await store.account.setNewPassword($('#p1').value);
      store.account.doneRecovering();
      pendingRecovery = false;
      toast(t('passwordChanged'));
      location.hash = '#/';
      render();
    } catch (err) {
      toast(friendlyError(err), true);
      $('#go').disabled = false;
    }
  });
}

// ---------- First time: create a school or join one ----------

function renderOnboarding() {
  app.innerHTML = `
    ${topbar(t('appName'))}
    <main>
      <h2>${t('welcomeTeacher')}</h2>
      <form class="card" id="create">
        <strong>${t('createSchool')}</strong>
        <div class="muted small">${t('createSchoolHelp')}</div>
        <label for="sname">${t('schoolName')}</label>
        <input type="text" id="sname" required autocomplete="off">
        <label for="slang">${t('language')}</label>
        <select id="slang"><option value="en">English</option><option value="ar" ${getLang() === 'ar' ? 'selected' : ''}>العربية</option></select>
        <div class="btn-row"><button class="btn" type="submit">${t('create')}</button></div>
      </form>
      <form class="card" id="join">
        <strong>${t('joinSchool')}</strong>
        <div class="muted small">${t('joinSchoolHelp')}</div>
        <label for="code">${t('inviteCode')}</label>
        <input type="text" id="code" required autocomplete="off" autocapitalize="none">
        <div class="btn-row"><button class="btn secondary" type="submit">${t('join')}</button></div>
      </form>
      <div class="btn-row"><button class="btn danger" id="logout">${t('logout')}</button></div>
    </main>`;
  $('#create').addEventListener('submit', async (e) => {
    e.preventDefault();
    await store.account.createSchool($('#sname').value.trim(), $('#slang').value);
    location.hash = '#/';
    render();
  });
  $('#join').addEventListener('submit', async (e) => {
    e.preventDefault();
    // The teacher may paste the whole link; keep only the code at the end.
    const code = $('#code').value.trim().split('/').pop();
    await store.account.joinSchool(code);
    location.hash = '#/';
    render();
  });
  $('#logout').addEventListener('click', async () => { await store.account.signOut(); render(); });
}

// ---------- Backup to Excel ----------

function backupCard() {
  return `
    <section class="card">
      <strong>💾 ${t('backupTitle')}</strong>
      <div class="muted small">${t('backupHelp')}</div>
      <div class="btn-row"><button class="btn" id="backupBtn">⬇︎ ${t('backupButton')}</button></div>
    </section>`;
}

function wireBackup(schoolName) {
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

async function renderSchool(school) {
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

function renderNotFound() {
  app.innerHTML = `${topbar(t('appName'), '#/')}<main><p class="empty-state">${t('notFound')}</p></main>`;
}

// ---------- Welcome (language choice) ----------

function renderWelcome() {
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

async function renderHome() {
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

// ---------- Create / edit halaqa ----------

async function renderHalaqaForm(halaqa) {
  const h = halaqa || { name: '', program: 'hifz', parts: ['new', 'near', 'far'] };
  const partBox = (part) => `
    <label class="check"><input type="checkbox" name="part" value="${part}" ${h.parts.includes(part) ? 'checked' : ''}> ${partLabel(part)}</label>`;

  // Online: the school's owner/admin picks which teachers work in this halaqa.
  let teacherBoxes = '';
  if (!isDemo()) {
    const school = await store.account.currentSchool();
    if (school.role === 'teacher') { toast(t('onlyManagers'), true); location.hash = halaqa ? `#/h/${halaqa.id}` : '#/'; return; }
    const teachers = await store.account.schoolTeachers(school.id);
    const me = (await store.account.currentUser())?.id;
    const linked = halaqa ? await store.account.halaqaTeacherIds(halaqa.id) : [me];
    teacherBoxes = `<label>${t('teachers')}</label>` + teachers.map((x) =>
      `<label class="check"><input type="checkbox" name="teacher" value="${x.id}" ${linked.includes(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('');
  }
  app.innerHTML = `
    ${topbar(halaqa ? h.name : t('newHalaqa'), halaqa ? `#/h/${h.id}` : '#/')}
    <main>
      <form class="card" id="form">
        ${(() => {
          // Show the field for the app's language first. At least one name is needed.
          const en = `<label for="name">${t('nameEnglish')}</label>
        <input type="text" id="name" dir="ltr" value="${esc(h.name === h.nameAr ? '' : h.name)}" autocomplete="off">`;
          const ar = `<label for="nameAr">${t('nameArabic')}</label>
        <input type="text" id="nameAr" dir="rtl" value="${esc(h.nameAr || '')}" autocomplete="off">`;
          return getLang() === 'ar' ? ar + en : en + ar;
        })()}
        <div class="muted small">${t('oneNameEnough')}</div>
        <label for="program">${t('program')}</label>
        <select id="program">
          ${['hifz', 'tajweed', 'qaida'].map((p) => `<option value="${p}" ${h.program === p ? 'selected' : ''}>${t(`prog_${p}`)}</option>`).join('')}
        </select>
        <div id="qaida-wrap">
          <label for="qlessons">${t('qaidaLessons')}</label>
          <input type="text" inputmode="numeric" id="qlessons" value="${h.qaidaLessons || 17}">
          <div class="muted small">${t('qaidaLessonsHelp')}</div>
        </div>
        <div id="parts-wrap">
          <label>${t('parts')}</label>
          <div class="muted small">${t('partsHelp')}</div>
          ${partBox('new')}${partBox('near')}${partBox('far')}
        </div>
        ${teacherBoxes}
        <div class="btn-row">
          <button class="btn" type="submit">${halaqa ? t('save') : t('create')}</button>
          ${halaqa ? `<button class="btn danger" type="button" id="del">${t('delete')}</button>` : ''}
        </div>
      </form>
    </main>`;

  const showParts = () => {
    $('#parts-wrap').hidden = $('#program').value !== 'hifz';
    $('#qaida-wrap').hidden = $('#program').value !== 'qaida';
  };
  $('#program').addEventListener('change', showParts);
  showParts();

  $('#form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameAr = $('#nameAr').value.trim();
    // An Arabic-only halaqa is fine: the Arabic name is used for the English one too.
    const name = $('#name').value.trim() || nameAr;
    if (!name) return toast(t('needName'), true);
    let parts = $$('input[name="part"]:checked').map((c) => c.value);
    if (!parts.length) parts = ['new'];
    const saved = await store.saveHalaqa({ ...(halaqa || {}), name, nameAr, program: $('#program').value, parts, qaidaLessons: Math.max(1, Math.min(60, readNumber($('#qlessons').value) || 17)) });
    if (!isDemo()) await store.account.setHalaqaTeachers(saved.id, $$('input[name="teacher"]:checked').map((c) => c.value));
    location.hash = `#/h/${saved.id}`;
  });
  $('#del')?.addEventListener('click', async () => {
    if (!confirm(t('confirmDelete'))) return;
    await store.deleteHalaqa(halaqa.id);
    location.hash = '#/';
  });
}

// ---------- Halaqa: students ----------

function halaqaTabs(h, active) {
  const tab = (key, href, label) => `<a href="${href}" class="${active === key ? 'active' : ''}">${label}</a>`;
  return `<nav class="tabs">
    ${tab('students', `#/h/${h.id}`, t('students'))}
    ${tab('record', `#/h/${h.id}/record`, t('record'))}
    ${tab('attendance', `#/h/${h.id}/attendance`, t('attendance'))}
    ${tab('board', `#/h/${h.id}/board`, t('leaderboard'))}
  </nav>`;
}

async function renderHalaqa(h) {
  const students = await store.listStudents(h.id);
  const sessions = await store.listSessionsForHalaqa(h.id);
  const lastOf = (id) => sessions.filter((s) => s.studentId === id).sort((a, b) => b.date.localeCompare(a.date))[0];
  const seen = await store.lastSeen(students.map((x) => x.id)).catch(() => ({}));
  const due = h.program === 'hifz'
    ? students.map((st) => ({ st, d: revisionDue(sessions.filter((x) => x.studentId === st.id), todayISO()) })).filter((x) => x.d.length)
    : [];

  const list = students
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => {
      const last = lastOf(s.id);
      const score = last ? sessionScore(last) : null;
      return `
        <div class="card row">
          <a class="grow" href="#/s/${s.id}" style="color:inherit;text-decoration:none">
            <strong>${esc(dn(s))}</strong>
            <div class="muted small">${last ? `${t('lastSession')}: ${formatDate(last.date)}${score != null ? ` · ${fmt(score)}%` : ''}` : t('never')}</div>
            ${seen[s.id] ? `<div class="muted small">👁 ${t('parentSaw')} ${formatDate(String(seen[s.id]).slice(0, 10))}</div>` : ''}
          </a>
          <a class="icon-btn" href="#/h/${h.id}/record/${s.id}" aria-label="${t('record')}">🎙︎</a>
        </div>`;
    })
    .join('');

  app.innerHTML = `
    ${topbar(dn(h), '#/')}
    <main>
      ${halaqaTabs(h, 'students')}
      <div class="row" style="margin-bottom:10px">
        <span class="pill">${t(`prog_${h.program}`)}</span>
        <span class="grow"></span>
        <a class="btn secondary" href="#/h/${h.id}/edit">${t('edit')}</a>
      </div>
      ${due.length ? `<section class="card"><strong>📚 ${t('needsReview')}</strong>
        ${due.slice(0, 8).map((x) => `<div class="row session"><a class="grow" href="#/s/${x.st.id}">${esc(dn(x.st))}</a>
          <span class="muted small">${x.d.slice(0, 3).map((v) => `${esc(surahName(v.surah))} (${t('daysAgo').replace('{n}', v.daysAgo)})`).join('، ')}</span></div>`).join('')}
      </section>` : ''}
      ${list || `<div class="empty-state">${t('noStudents')}</div>`}
      <form class="card" id="add">
        <label for="sname">${t('addStudent')}</label>
        <div class="row">
          <input type="text" id="sname" class="grow" placeholder="${t('studentName')}" autocomplete="off" required>
          <select id="slang" style="width:auto" aria-label="${t('parentLang')}">
            <option value="en">EN</option><option value="ar">ع</option>
          </select>
          <button class="btn" type="submit">+</button>
        </div>
      </form>
    </main>`;

  $('#add').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#sname').value.trim();
    if (!name) return;
    await store.saveStudent({ name, halaqaId: h.id, parentLang: $('#slang').value });
    render();
  });
}

// ---------- Record a session (voice + form) ----------

function surahOptions(selected) {
  return `<option value=""></option>` + SURAHS.map(([n]) =>
    `<option value="${n}" ${Number(selected) === n ? 'selected' : ''}>${n}. ${esc(surahName(n))}</option>`).join('');
}

// One number box. type="text" + inputmode="numeric" shows the number keyboard but
// still accepts Arabic digits ١٢٣ (type="number" would reject them). Lesson 6.
function numField(key, label, scope) {
  return `<div><label>${label}</label><input type="text" inputmode="numeric" data-scope="${scope}" data-key="${key}"></div>`;
}

function partFields(program, scope) {
  if (program === 'qaida') {
    return `<div class="grid3">${numField('lesson', t('lesson'), scope)}${numField('page', t('page'), scope)}${numField('score', t('score'), scope)}</div>`;
  }
  const topic = program === 'tajweed'
    ? `<label>${t('topic')}</label><input type="text" data-scope="${scope}" data-key="topic" autocomplete="off">` : '';
  return `
    ${topic}
    <label>${t('surah')}</label>
    <select data-scope="${scope}" data-key="surah">${surahOptions()}</select>
    <div class="grid3">${numField('fromAyah', t('fromAyah'), scope)}${numField('toAyah', t('toAyah'), scope)}${numField('score', t('score'), scope)}</div>
    <div class="grid2">
      ${program === 'hifz' ? numField('mistakesHifz', t('mistakesHifz'), scope) : '<div></div>'}
      ${numField('mistakesTajweed', t('mistakesTajweed'), scope)}
    </div>`;
}

function nextFields(program) {
  if (program === 'qaida') {
    return `<div class="grid2">${numField('lesson', t('lesson'), 'next')}${numField('page', t('page'), 'next')}</div>`;
  }
  return `
    <label>${t('surah')}</label>
    <select data-scope="next" data-key="surah">${surahOptions()}</select>
    <div class="grid2">${numField('fromAyah', t('fromAyah'), 'next')}${numField('toAyah', t('toAyah'), 'next')}</div>`;
}

async function renderRecord(h, preselectId) {
  const students = (await store.listStudents(h.id)).sort((a, b) => a.name.localeCompare(b.name));
  let voiceLang = getLang();

  app.innerHTML = `
    ${topbar(dn(h), `#/h/${h.id}`)}
    <main>
      ${halaqaTabs(h, 'record')}
      <section class="card voice">
        <button class="mic" id="mic" aria-label="${t('tapToSpeak')}">${MIC_ICON}</button>
        <div id="micHint" class="muted" style="margin-top:10px">${voiceSupported() ? t('tapToSpeak') : t('voiceNotSupported')}</div>
        <div class="voice-lang" role="group">
          <button data-vl="en" class="${voiceLang === 'en' ? 'active' : ''}">English</button>
          <button data-vl="ar" class="${voiceLang === 'ar' ? 'active' : ''}">عربي</button>
        </div>
        <div class="transcript" id="transcript"></div>
        <div class="muted small" style="margin-top:8px">${h.program === 'qaida' ? t('voiceExampleQaida') : t('voiceExample')}</div>
      </section>

      <h3>${t('typeInstead')}</h3>
      <form class="card" id="form">
        <div class="grid2">
          <div>
            <label for="student">${t('student')}</label>
            <select id="student">
              <option value="">${t('chooseStudent')}</option>
              ${students.map((s) => `<option value="${s.id}" ${s.id === preselectId ? 'selected' : ''}>${esc(dn(s))}</option>`).join('')}
            </select>
          </div>
          <div><label for="date">${t('date')}</label><input type="date" id="date" value="${todayISO()}"></div>
        </div>
        <div class="muted small prefill-hint" id="prefillHint" hidden>↺ ${t('prefilledHint')}</div>

        ${h.parts.map((p) => `
          <div class="part-box">
            ${h.parts.length > 1 || h.program === 'hifz' ? `<div class="part-title">${partLabel(p)}</div>` : ''}
            ${partFields(h.program, `part:${p}`)}
          </div>`).join('')}

        <div class="grid2">${numField('akhlaq', t('akhlaq'), 'session')}<div></div></div>

        <div class="part-box">
          <div class="part-title">${t('nextTime')}</div>
          ${nextFields(h.program)}
        </div>

        <label class="check"><input type="checkbox" id="isTest"> ${t('thisIsTest')}</label>
        <input type="text" id="testTitle" placeholder="${t('testTitlePh')}" autocomplete="off" hidden>
        <label for="notes">${t('notes')}</label>
        <textarea id="notes"></textarea>

        <div class="btn-row"><button class="btn block" type="submit" id="save">${t('save')}</button></div>
      </form>
    </main>`;

  let lastSource = 'text';

  // ----- Fill in where the student stopped last time -----
  // The teacher then only types the grade. Nothing is filled if the field already has a value,
  // and grades are never guessed.
  let prefilled = [];
  function clearPrefill() {
    for (const { el, value } of prefilled) if (el.value === String(value)) el.value = '';
    prefilled = [];
    $('#prefillHint').hidden = true;
  }
  function putIfEmpty(scope, key, value) {
    const el = $(`[data-scope="${scope}"][data-key="${key}"]`);
    if (!el || value == null || el.value !== '') return;
    el.value = String(value);
    prefilled.push({ el, value });
  }
  // createdAt is a number in the demo and a date-time on the server.
  const stamp = (x) => Number(x.createdAt) || Date.parse(x.createdAt) || 0;
  async function prefillFor(studentId) {
    clearPrefill();
    if (!studentId) return;
    let list = [];
    try { list = await store.listSessionsForStudent(studentId); } catch { return; }
    if ($('#student')?.value !== studentId) return; // the teacher picked someone else meanwhile
    const lessons = list.filter((x) => x.kind !== 'test')
      .sort((a, b) => (a.date === b.date ? stamp(b) - stamp(a) : (a.date < b.date ? 1 : -1)));
    if (!lessons.length) return;
    const latest = lessons[0];
    h.parts.forEach((p, i) => {
      const scope = `part:${p}`;
      // The first part (new memorization / main lesson) follows the homework the teacher set last time.
      if (i === 0 && latest.next && (latest.next.surah || latest.next.lesson)) {
        for (const k of ['surah', 'fromAyah', 'toAyah', 'lesson', 'page']) putIfEmpty(scope, k, latest.next[k]);
        return;
      }
      // Otherwise continue right after where this part stopped last time.
      const last = lessons.map((x) => (x.parts || []).find((q) => q.part === p)).find(Boolean);
      if (!last) return;
      if (h.program === 'qaida') {
        putIfEmpty(scope, 'lesson', last.lesson);
        if (last.page != null) putIfEmpty(scope, 'page', last.page + 1);
        return;
      }
      if (!last.surah) return;
      const count = SURAHS[last.surah - 1]?.[3];
      if (last.toAyah != null && count && last.toAyah < count) {
        putIfEmpty(scope, 'surah', last.surah);
        putIfEmpty(scope, 'fromAyah', last.toAyah + 1);
      } else if (p !== 'new') {
        // Review: the same surah again is a sensible start; the teacher can change it.
        putIfEmpty(scope, 'surah', last.surah);
      }
    });
    if (prefilled.length) $('#prefillHint').hidden = false;
  }
  $('#student').addEventListener('change', () => prefillFor($('#student').value));
  if (preselectId) prefillFor(preselectId);

  $('#isTest').addEventListener('change', (e) => { $('#testTitle').hidden = !e.target.checked; });

  // ----- Voice -----
  $$('[data-vl]').forEach((b) => b.addEventListener('click', () => {
    voiceLang = b.dataset.vl;
    $$('[data-vl]').forEach((x) => x.classList.toggle('active', x === b));
  }));

  $('#mic').addEventListener('click', () => {
    if (!voiceSupported()) return toast(t('voiceNotSupported'), true);
    if (stopVoice) { stopVoice(); return; }
    $('#mic').classList.add('on');
    $('#micHint').textContent = t('listening');
    stopVoice = startListening({
      lang: voiceLang,
      onText: (text, isFinal) => {
        $('#transcript').textContent = text;
        if (isFinal && text) {
          const parsed = parseTranscript(text, { halaqa: h, students });
          if (parsed.found) {
            fillForm(parsed);
            lastSource = 'voice';
            toast(t('voiceFilled'));
          } else {
            toast(t('voiceNothing'), true);
          }
        }
      },
      onEnd: () => {
        stopVoice = null;
        $('#mic')?.classList.remove('on');
        if ($('#micHint')) $('#micHint').textContent = t('tapToSpeak');
      },
      onError: (err) => toast(`${t('voiceError')}: ${err}`, true),
    });
  });

  function setField(scope, key, value) {
    const el = $(`[data-scope="${scope}"][data-key="${key}"]`);
    if (el && value != null) el.value = value;
  }

  function fillForm(parsed) {
    if (parsed.studentId && parsed.studentId !== $('#student').value) { clearPrefill(); $('#student').value = parsed.studentId; }
    if (parsed.akhlaq != null) setField('session', 'akhlaq', parsed.akhlaq);
    for (const [part, data] of Object.entries(parsed.parts)) {
      for (const [k, v] of Object.entries(data)) setField(`part:${part}`, k, v);
    }
    if (parsed.next) for (const [k, v] of Object.entries(parsed.next)) setField('next', k, v);
  }

  // ----- Save -----
  function readScope(scope) {
    const out = {};
    $$(`[data-scope="${scope}"]`).forEach((el) => {
      const key = el.dataset.key;
      if (key === 'topic') { if (el.value.trim()) out.topic = el.value.trim(); return; }
      const n = readNumber(el.value);
      if (n != null) out[key] = n;
    });
    return out;
  }

  let saving = false;
  $('#form').addEventListener('submit', async (e) => {
    e.preventDefault();
    // Lesson 5 (Ghiras v167-168): ignore a second tap while saving, so one tap = one record.
    if (saving) return;
    const studentId = $('#student').value;
    if (!studentId) return toast(t('needStudent'), true);
    saving = true;
    $('#save').disabled = true;
    try {
      const parts = h.parts
        .map((p) => ({ part: p, ...readScope(`part:${p}`) }))
        .filter((p) => Object.keys(p).length > 1);
      const next = readScope('next');
      const akhlaq = readScope('session').akhlaq ?? null;
      const date = $('#date').value || todayISO();
      const saved = await store.saveSession({
        studentId,
        halaqaId: h.id,
        date,
        parts,
        akhlaq: akhlaq != null ? Math.max(0, Math.min(10, akhlaq)) : null,
        next: Object.keys(next).length ? next : null,
        notes: $('#notes').value.trim(),
        source: lastSource,
        kind: $('#isTest').checked ? 'test' : 'lesson',
        testTitle: $('#isTest').checked ? ($('#testTitle').value.trim() || t('weeklyTest')) : '',
      });
      const name = dn(students.find((s) => s.id === studentId) || { name: '' });
      toast(`${saved?.queued ? t('savedOffline') : t('saved')} · ${name}`);
      // Tell the parents right away (only if they turned notifications on).
      const stObj = students.find((x) => x.id === studentId);
      if (stObj && !saved?.queued) pushToParent(stObj, h, 'session', { parts, next: Object.keys(next).length ? next : null });
      // A student who recited was here: mark present, unless the teacher already marked them.
      try {
        const marks = await store.listAttendance(h.id, date);
        if (!marks[studentId]) await store.setAttendance(studentId, date, 'present');
      } catch { /* attendance is a bonus: never block saving */ }
      // Clear the form for the next student, keep the date.
      prefilled = [];
      $('#prefillHint').hidden = true;
      $$('[data-scope]').forEach((el) => { el.value = ''; });
      $('#notes').value = '';
      $('#student').value = '';
      $('#isTest').checked = false;
      $('#testTitle').value = '';
      $('#testTitle').hidden = true;
      $('#transcript').textContent = '';
      lastSource = 'text';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      saving = false;
      $('#save').disabled = false;
    }
  });
}

// ---------- Review reminder ----------

function revisionCard(sessions, h) {
  if (h.program !== 'hifz') return '';
  const due = revisionDue(sessions, todayISO()).slice(0, 6);
  if (!due.length) return '';
  return `
    <section class="card">
      <strong>📚 ${t('needsReview')}</strong>
      <div class="muted small">${t('needsReviewHelp')}</div>
      ${due.map((d) => `<div class="row session"><span class="grow">${esc(surahName(d.surah))}</span><span class="muted small">${t('daysAgo').replace('{n}', d.daysAgo)}</span></div>`).join('')}
    </section>`;
}

// ---------- Director dashboard ----------

async function renderDashboard() {
  const school = isDemo() ? null : await store.account.currentSchool();
  if (school && school.role === 'teacher') { toast(t('onlyManagers'), true); location.hash = '#/'; return; }
  const today = todayISO();
  const [y, m, d] = today.split('-').map(Number);
  const weekStart = dateToISO(new Date(y, m - 1, d - 6));
  const halaqat = await store.listHalaqat();
  const rows = await Promise.all(halaqat.map(async (h) => {
    const students = await store.listStudents(h.id);
    const sessions = await store.listSessionsForHalaqa(h.id);
    const att = await store.listAttendanceForHalaqa(h.id, weekStart);
    const week = sessions.filter((s) => s.date >= weekStart && s.date <= today);
    const scores = week.map(sessionScore).filter((x) => x != null);
    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    const came = att.filter((a) => a.status !== 'absent').length;
    const rate = att.length ? (came / att.length) * 100 : null;
    const last = sessions.reduce((mx, s) => (s.date > mx ? s.date : mx), '');
    const since = last ? Math.round((Date.parse(today) - Date.parse(last)) / 864e5) : null;
    // Students whose average this week fell 10+ points below the 3 weeks before.
    const before = (sid) => sessions.filter((s) => s.studentId === sid && s.date < weekStart && Date.parse(s.date) >= Date.parse(weekStart) - 21 * 864e5);
    const declining = students.filter((st) => {
      const now = week.filter((s) => s.studentId === st.id).map(sessionScore).filter((x) => x != null);
      const old = before(st.id).map(sessionScore).filter((x) => x != null);
      if (!now.length || !old.length) return false;
      return now.reduce((a, b) => a + b, 0) / now.length < old.reduce((a, b) => a + b, 0) / old.length - 10;
    });
    return { h, students, week, avg, rate, since, declining };
  }));
  const card = (r) => `
    <a class="card" href="#/h/${r.h.id}" style="display:block">
      <div class="row"><strong class="grow">${esc(dn(r.h))}</strong><span class="pill">${t(`prog_${r.h.program}`)}</span></div>
      <div class="dash-grid">
        <div><b>${r.students.length}</b><span>${t('students')}</span></div>
        <div><b>${r.week.length}</b><span>${t('sessionsWeek')}</span></div>
        <div><b>${r.rate != null ? `${Math.round(r.rate)}%` : '–'}</b><span>${t('attendanceRate')}</span></div>
        <div><b>${r.avg != null ? `${fmt(r.avg)}%` : '–'}</b><span>${t('averageScore')}</span></div>
      </div>
      <div class="small ${r.since == null || r.since > 2 ? 'warn' : 'muted'}">${r.since == null ? t('noRecordsYet') : r.since === 0 ? t('recordedToday') : t('lastRecorded').replace('{n}', r.since)}</div>
      ${r.declining.length ? `<div class="small warn">⚠︎ ${t('declining')}: ${r.declining.map((x) => esc(dn(x))).join('، ')}</div>` : ''}
    </a>`;
  const totalStudents = rows.reduce((a, r) => a + r.students.length, 0);
  app.innerHTML = `
    ${topbar(t('dashboard'), '#/')}
    <main>
      <div class="muted" style="margin-bottom:10px">${school ? esc(dn(school)) + ' · ' : ''}${halaqat.length} ${t('halaqat')} · ${totalStudents} ${t('students')} · ${t('lastSevenDays')}</div>
      ${rows.map(card).join('') || `<div class="empty-state">${t('noHalaqat')}</div>`}
      ${backupCard()}
    </main>`;
  wireBackup(school ? dn(school) : 'Demo');
}

// ---------- Tests ----------

// A card that opens on tap, so long pages stay short on a phone.
function fold(title, body, { open = false, id = '' } = {}) {
  return `<details class="card fold"${open ? ' open' : ''}${id ? ` id="${id}"` : ''}><summary><strong>${title}</strong><span class="fold-arrow" aria-hidden="true">⌄</span></summary><div class="fold-body">${body}</div></details>`;
}

function testsCard(sessions) {
  const tests = sessions.filter((s) => s.kind === 'test').slice(0, 6);
  if (!tests.length) return '';
  return fold(`📝 ${t('tests')} (${tests.length})`, tests.map((s) => {
    const sc = sessionScore(s);
    return `<div class="row session"><span class="grow">${esc(s.testTitle || t('test'))} · <span class="muted small">${formatDate(s.date)}</span></span>
          <strong>${sc != null ? `${fmt(sc)}%` : ''}</strong></div>`;
  }).join(''));
}

// Words + stars for a score, like the paper reports teachers use.
function rating(score) {
  if (score == null) return '';
  if (score >= 90) return `<span class="rate r3">${t('rate3')} ⭐⭐⭐</span>`;
  if (score >= 80) return `<span class="rate r2">${t('rate2')} ⭐⭐</span>`;
  if (score >= 65) return `<span class="rate r1">${t('rate1')} ⭐</span>`;
  return `<span class="rate r0">${t('rate0')} 🔁</span>`;
}
const ratingStars = (score) => (score == null ? null : score >= 90 ? 3 : score >= 80 ? 2 : score >= 65 ? 1 : 0);

// One cell of the day-by-day table: "From Al-Mulk 1 to Al-Mulk 15" + rating.
function rangeText(p) {
  if (p.lesson != null || p.page != null) {
    return [p.lesson != null ? `${t('lesson')} ${p.lesson}` : '', p.page != null ? `${t('page')} ${p.page}` : ''].filter(Boolean).join(' · ');
  }
  if (!p.surah) return p.topic ? esc(p.topic) : '';
  const name = esc(surahName(p.surah));
  if (p.fromAyah == null) return name;
  return t('fromTo').replace('{a}', `${name} (${p.fromAyah})`).replace('{b}', `${name} (${p.toAyah ?? p.fromAyah})`);
}

// ---------- Monthly report (for parents) ----------

function monthName(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' });
}

function reportHtml({ student, h, school, sessions, attendance, ym, backHref, extraButtons = '', forParent = false, teachers = [] }) {
  const from = `${ym}-01`;
  const [y, m] = ym.split('-').map(Number);
  const to = dateToISO(new Date(y, m, 0));
  const inMonth = sessions.filter((s) => s.date >= from && s.date <= to);
  const att = (attendance || []).filter((a) => String(a.date) >= from && String(a.date) <= to);
  const scores = inMonth.map(sessionScore).filter((x) => x != null);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const ak = inMonth.map((s) => s.akhlaq).filter((x) => x != null);
  const akAvg = ak.length ? ak.reduce((a, b) => a + b, 0) / ak.length : null;
  const count = (k) => att.filter((a) => a.status === k).length;
  const tests = inMonth.filter((s) => s.kind === 'test');
  const rate = att.length ? Math.round(((count('present') + count('late')) / att.length) * 100) : null;
  const partsUsed = h.program === 'hifz' ? (h.parts && h.parts.length ? h.parts : ['new']) : ['main'];
  // Average rating (out of 3 stars) for each part, like "average new memorization".
  const partAvg = (part) => {
    const st = inMonth.flatMap((s) => (s.parts || []).filter((p) => p.part === part)).map((p) => ratingStars(p.score)).filter((x) => x != null);
    return st.length ? st.reduce((a, b) => a + b, 0) / st.length : null;
  };
  // Cumulative session number (#72, #73 …), counted over all of the student's sessions.
  const ordered = [...sessions].sort((a, b) => (a.date + (a.createdAt || '')).localeCompare(b.date + (b.createdAt || '')));
  const number = new Map(ordered.map((s, i) => [s.id, i + 1]));
  const days = [...new Set([...inMonth.map((s) => s.date), ...att.map((a) => String(a.date))])].sort();
  const weekday = (iso) => { const [yy, mm, dd] = iso.split('-').map(Number); return new Date(yy, mm - 1, dd).toLocaleDateString(uiLocale(), { weekday: 'long' }); };
  const tableRows = days.flatMap((day) => {
    const mark = att.find((a) => String(a.date) === day)?.status;
    const daySessions = inMonth.filter((s) => s.date === day);
    if (!daySessions.length) {
      if (mark !== 'absent' && mark !== 'excused') return [];
      return [`<tr class="absent"><td>—</td><td><b>${weekday(day)}</b><br><span class="muted small">${shortDate(day)}</span></td>
        ${partsUsed.map(() => `<td>${t('att_absent')} 🔴</td>`).join('')}
        <td>${mark === 'excused' ? t('absentExcused') : t('absentNoExcuse')}</td></tr>`];
    }
    return daySessions.map((s) => `<tr><td>#${number.get(s.id) ?? ''}${s.kind === 'test' ? '<br>📝' : ''}</td>
      <td><b>${weekday(day)}</b><br><span class="muted small">${shortDate(day)}</span></td>
      ${partsUsed.map((part) => {
        const p = (s.parts || []).find((x) => x.part === part);
        return `<td>${p ? `${rangeText(p)}<br>${rating(p.score)}` : '—'}</td>`;
      }).join('')}
      <td>${[mark === 'late' ? t('att_late') : '', s.kind === 'test' ? esc(s.testTitle || t('test')) : '', esc(s.notes || '')].filter(Boolean).join(' · ') || '—'}</td></tr>`);
  });
  const stat = (v, label) => `<div class="card award" style="padding:10px 4px;margin:0"><div class="who" style="margin:0">${v}</div><div class="label">${label}</div></div>`;

  let progressLine = '';
  if (h.program === 'qaida') {
    const lessons = inMonth.flatMap((s) => (s.parts || []).map((p) => p.lesson)).filter((x) => x != null);
    if (lessons.length) progressLine = t('reportQaida').replace('{a}', Math.min(...lessons)).replace('{b}', Math.max(...lessons));
  } else {
    const pg = pagesBetween(sessions, from, to);
    const surahs = [...new Set(inMonth.flatMap((s) => (s.parts || []).filter((p) => p.part === 'new' && p.surah).map((p) => p.surah)))];
    if (pg > 0 || surahs.length) {
      progressLine = t('reportPages').replace('{x}', fmt(pg)) + (surahs.length ? ` (${surahs.map((n) => esc(surahName(n))).join('، ')})` : '');
    }
  }

  return `
    <div class="no-print">${forParent
      ? `<header class="topbar"><a class="icon-btn" href="${backHref}" aria-label="${t('back')}">${getLang() === 'ar' ? '→' : '←'}</a><img class="brand" src="icons/icon.svg" alt=""><h1>${t('monthlyReport')}</h1></header>`
      : topbar(t('monthlyReport'), backHref)}</div>
    <main>
      <div class="btn-row no-print" style="margin-top:0;margin-bottom:12px">
        <button class="btn" id="print">${t('printCert')}</button>${extraButtons}
      </div>
      <div class="report">
        <div class="row"><img src="icons/icon.svg" alt="" style="width:44px;height:44px;border-radius:10px">
          <div class="grow"><strong style="font-size:20px">${t('monthlyReport')} · ${monthName(ym)}</strong>
          <div class="muted">${esc(dn(student))} · ${esc(dn(h))}${school ? ` · ${esc(school)}` : ''}</div>
          ${teachers.length ? `<div class="muted small">${t('teacher')}: ${teachers.map(esc).join('، ')}</div>` : ''}</div></div>
        <div class="awards rep-stats" style="grid-template-columns:repeat(3,1fr);margin-top:14px">
          ${stat(inMonth.length, t('sessionsCount'))}
          ${stat(avg != null ? `${fmt(avg)}%` : '–', t('averageScore'))}
          ${stat(akAvg != null ? `${fmt(akAvg)}/10` : '–', t('akhlaqShort'))}
          ${stat(count('present'), t('att_present'))}
          ${stat(count('late'), t('att_late'))}
          ${stat(count('absent') + count('excused'), t('att_absent'))}
          ${stat(rate != null ? `${rate}%` : '–', t('regularity'))}
          ${partsUsed.map((part) => { const v = partAvg(part); return stat(v != null ? `${fmt(v)} / 3 ⭐` : '–', `${t('avgRating')}: ${part === 'main' ? t('lesson') : partLabel(part)}`); }).join('')}
        </div>
        ${tableRows.length ? `<div class="table-wrap"><table class="day-table">
          <thead><tr><th>#</th><th>${t('dayDate')}</th>${partsUsed.map((p) => `<th class="part-${p}">${p === 'main' ? t('lesson') : partLabel(p)}</th>`).join('')}<th>${t('notes')}</th></tr></thead>
          <tbody>${tableRows.join('')}</tbody></table></div>` : ''}
        ${progressLine ? `<h3>${t('thisMonthProgress')}</h3><p>${progressLine}</p>` : ''}
        ${tests.length ? `<h3>📝 ${t('tests')}</h3>${tests.map((s) => `<div class="row session"><span class="grow">${esc(s.testTitle || t('test'))} · ${formatDate(s.date)}</span><strong>${sessionScore(s) != null ? `${fmt(sessionScore(s))}%` : ''}</strong></div>`).join('')}` : ''}
        ${progressPanel(sessions, h)}
        ${!inMonth.length ? `<p class="muted">${t('noSessionsMonth')}</p>` : ''}
        <p class="muted small" style="text-align:center;margin-top:16px">Irtaqi · ارتقِ</p>
      </div>
    </main>`;
}

function monthPicker(ym, base) {
  const [y, m] = ym.split('-').map(Number);
  const prev = dateToISO(new Date(y, m - 2, 1)).slice(0, 7);
  const next = dateToISO(new Date(y, m, 1)).slice(0, 7);
  return `<a class="btn secondary" href="${base}/${prev}">${getLang() === 'ar' ? '→' : '←'}</a>
    ${next <= todayISO().slice(0, 7) ? `<a class="btn secondary" href="${base}/${next}">${getLang() === 'ar' ? '←' : '→'}</a>` : ''}`;
}

async function renderTeacherReport(studentId, ym) {
  const student = await store.getStudent(studentId);
  if (!student) return renderNotFound();
  const h = await store.getHalaqa(student.halaqaId);
  if (!h) return renderNotFound();
  const school = isDemo() ? '' : dn(await store.account.currentSchool());
  const sessions = await store.listSessionsForStudent(student.id);
  const attendance = await store.listAttendanceForStudent(student.id);
  let teachers = [];
  if (!isDemo()) {
    try {
      const sc = await store.account.currentSchool();
      const all = await store.account.schoolTeachers(sc.id);
      const ids = await store.account.halaqaTeacherIds(h.id);
      teachers = all.filter((x) => ids.includes(x.id)).map((x) => x.name);
    } catch { /* the header just shows no teacher */ }
  }
  app.innerHTML = reportHtml({
    student, h, school, sessions, attendance, ym, teachers, backHref: `#/s/${student.id}`,
    extraButtons: `<button class="btn secondary" id="sendReport">${t('sendReport')}</button>${monthPicker(ym, `#/s/${student.id}/report`)}`,
  });
  $('#print').addEventListener('click', () => window.print());
  $('#sendReport').addEventListener('click', () => {
    const lang = student.parentLang || 'en';
    const name = lang === 'ar' && student.nameAr ? student.nameAr : student.name;
    const [y, m] = ym.split('-').map(Number);
    const month = new Date(y, m - 1, 1).toLocaleDateString(uiLocale(lang), { month: 'long', year: 'numeric' });
    const text = `${tIn(lang, 'reportMsg').replace('{name}', name).replace('{month}', month)}\n${parentUrl(student)}/report/${ym}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    pushToParent(student, h, 'report', {
      url: `${parentUrl(student)}/report/${ym}`,
      month: bothLangs((l) => new Date(y, m - 1, 1).toLocaleDateString(uiLocale(l), { month: 'long', year: 'numeric' })),
    });
  });
}

async function renderParentReport(token, ym) {
  const view = await store.getParentView(token);
  if (!view) return renderNotFound();
  app.innerHTML = reportHtml({
    student: view.student, h: view.halaqa, school: view.school, sessions: view.sessions, attendance: view.attendance, ym, teachers: view.teachers || [],
    backHref: `#/p/${token}`, forParent: true,
    extraButtons: `<button class="btn secondary" id="lang">${getLang() === 'ar' ? 'English' : 'العربية'}</button>${monthPicker(ym, `#/p/${token}/report`)}`,
  });
  $('#print').addEventListener('click', () => window.print());
  $('#lang').addEventListener('click', () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); render(); });
  wireInstallCard();
  // Remember the child's page, so the installed app opens straight to it.
  try { localStorage.setItem('irtaqi.parentToken', token); } catch { /* ignore */ }
}

// ---------- Attendance ----------

const STATUSES = [['present', '✓'], ['late', '⏱'], ['excused', '✎'], ['absent', '✗']];

async function renderAttendance(h, date) {
  const students = (await store.listStudents(h.id)).sort((a, b) => dn(a).localeCompare(dn(b)));
  const marks = await store.listAttendance(h.id, date);
  const row = (st) => {
    const m = marks[st.id];
    return `
      <div class="card att-row">
        <div class="grow"><strong>${esc(dn(st))}</strong>
          ${m ? `<div class="muted small">${t(`att_${m}`)}</div>` : ''}</div>
        <div class="att-btns">
          ${STATUSES.map(([k, icon]) => `<button class="att ${k} ${m === k ? 'on' : ''}" data-st="${st.id}" data-k="${k}" aria-label="${t(`att_${k}`)}">${icon}</button>`).join('')}
        </div>
        ${m === 'absent' ? `<button class="icon-btn" data-wa="${st.id}" style="margin-top:8px">${t('tellParent')}</button>` : ''}
      </div>`;
  };
  app.innerHTML = `
    ${topbar(dn(h), `#/h/${h.id}`)}
    <main>
      ${halaqaTabs(h, 'attendance')}
      <div class="row" style="margin-bottom:10px">
        <input type="date" id="attDate" value="${date}" class="grow">
        <button class="btn secondary" id="allPresent">${t('allPresent')}</button>
      </div>
      ${students.map(row).join('') || `<div class="empty-state">${t('noStudents')}</div>`}
      <p class="muted small">${t('attHelp')}</p>
    </main>`;

  $('#attDate').addEventListener('change', (e) => { location.hash = `#/h/${h.id}/attendance/${e.target.value}`; });
  $('#allPresent').addEventListener('click', async () => {
    for (const st of students) if (!marks[st.id]) await store.setAttendance(st.id, date, 'present');
    render();
  });
  $$('[data-st]').forEach((b) => b.addEventListener('click', async () => {
    const { st, k } = b.dataset;
    if (marks[st] === k) await store.clearAttendance(st, date); // tap again to undo a mistake
    else {
      const res = await store.setAttendance(st, date, k);
      if (res?.queued) toast(t('savedOffline'));
      const stObj = students.find((x) => x.id === st);
      if (k === 'absent' && stObj && !res?.queued) pushToParent(stObj, h, 'absent', { date });
    }
    render();
  }));
  $$('[data-wa]').forEach((b) => b.addEventListener('click', () => {
    const st = students.find((x) => x.id === b.dataset.wa);
    if (!st) return;
    const lang = st.parentLang || 'en';
    const name = lang === 'ar' && st.nameAr ? st.nameAr : st.name;
    const hname = lang === 'ar' && h.nameAr ? h.nameAr : h.name;
    const text = tIn(lang, 'absentMsg').replace('{name}', name).replace('{halaqa}', hname).replace('{date}', date)
      + `\n${tIn(lang, 'shareSeeProgress')}: ${parentUrl(st)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  }));
}

// This month's attendance, for the student and parent pages.
function attendanceSummary(rows) {
  const month = todayISO().slice(0, 7);
  const now = rows.filter((r) => String(r.date).startsWith(month));
  if (!rows.length) return '';
  const count = (k) => now.filter((r) => r.status === k).length;
  const absences = rows.filter((r) => r.status === 'absent' || r.status === 'excused').slice(0, 5)
    .map((r) => `${formatDate(String(r.date))}${r.status === 'excused' ? ` (${t('att_excused')})` : ''}`);
  return `
    <section class="card">
      <strong>${t('attendanceThisMonth')}</strong>
      <div class="awards" style="grid-template-columns:repeat(4,1fr);margin-top:8px">
        <div class="card award" style="padding:10px 4px"><div class="who" style="margin:0">${count('present')}</div><div class="label">${t('att_present')}</div></div>
        <div class="card award" style="padding:10px 4px"><div class="who" style="margin:0">${count('late')}</div><div class="label">${t('att_late')}</div></div>
        <div class="card award" style="padding:10px 4px"><div class="who" style="margin:0">${count('excused')}</div><div class="label">${t('att_excused')}</div></div>
        <div class="card award" style="padding:10px 4px"><div class="who" style="margin:0">${count('absent')}</div><div class="label">${t('att_absent')}</div></div>
      </div>
      ${absences.length ? `<div class="muted small" style="margin-top:8px">${t('lastAbsences')}: ${absences.join('، ')}</div>` : ''}
    </section>`;
}

// ---------- Leaderboard ----------

function awardCards(board, h, period) {
  const card = (key, icon, row, value) => {
    if (!row) return `<div class="card award empty"><div class="label">${icon} ${t(key)}</div><div class="who">${t('noData')}</div></div>`;
    const id = row.student.id;
    return `<div class="card award"><div class="label">${icon} ${t(key)}</div><div class="who">${esc(dn(row.student))}</div><div class="value">${value}</div>
      <div class="award-actions">
        <button class="icon-btn" data-share="${id}" data-award="${key}" aria-label="${t('sendToParent')}">${t('sendShort')}</button>
        <a class="icon-btn" href="#/cert/${id}/${key}/${period}" aria-label="${t('certificate')}">${t('certShort')}</a>
      </div></div>`;
  };
  return `<div class="awards">
    ${card('bestOverall', '🏆', board.overall, board.overall && `${fmt(board.overall.overall)} ${t('points')}`)}
    ${card('bestRecitation', '📖', board.recitation, board.recitation && `${fmt(board.recitation.recitation)}%`)}
    ${card('bestAkhlaq', '🌿', board.akhlaq, board.akhlaq && `${fmt(board.akhlaq.akhlaq)}/10`)}
    ${card('mostImproved', '📈', board.improved, board.improved && `${t('improvedBy')} +${fmt(board.improved.improvement)}%`)}
  </div>`;
}

// A ready WhatsApp message for the parent, in the PARENT's language.
function shareAward(student, awardKey, h, period) {
  const lang = student.parentLang || 'en';
  const text = tIn(lang, period === 'week' ? 'shareAwardWeek' : 'shareAwardToday')
    .replace('{name}', student.name)
    .replace('{award}', tIn(lang, awardKey))
    .replace('{halaqa}', h.name)
    + `\n${tIn(lang, 'shareSeeProgress')}: ${parentUrl(student)}`;
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
}

async function renderBoard(h, period) {
  const students = await store.listStudents(h.id);
  const sessions = await store.listSessionsForHalaqa(h.id);
  const board = leaderboard(students, sessions, period === 'week' ? 'week' : 'today', todayISO());
  app.innerHTML = `
    ${topbar(dn(h), `#/h/${h.id}`)}
    <main>
      ${halaqaTabs(h, 'board')}
      <nav class="tabs">
        <a href="#/h/${h.id}/board/today" class="${period !== 'week' ? 'active' : ''}">${t('today')}</a>
        <a href="#/h/${h.id}/board/week" class="${period === 'week' ? 'active' : ''}">${t('thisWeek')}</a>
      </nav>
      ${awardCards(board, h, period === 'week' ? 'week' : 'today')}
      <p class="muted small">${t('awardsHow')}</p>
      ${(() => {
        const rows = weeklyStars(students, sessions, todayISO()).slice(0, 10);
        return rows.length ? `<section class="card"><strong>⭐ ${t('starsWeek')}</strong>
          ${rows.map((r, i) => `<div class="row session"><span class="grow">${i + 1}. ${esc(dn(r.student))}</span><strong>⭐ ${r.stars}</strong></div>`).join('')}
          <div class="muted small" style="margin-top:6px">${t('starsHow')}</div></section>` : '';
      })()}
    </main>`;
  $$('[data-share]').forEach((b) => b.addEventListener('click', () => {
    const st = students.find((x) => x.id === b.dataset.share);
    if (st) {
      shareAward(st, b.dataset.award, h, period === 'week' ? 'week' : 'today');
      pushToParent(st, h, 'award', { award: b.dataset.award });
    }
  }));
}

// ---------- Certificate (print or save as PDF) ----------

const AWARD_KEYS = ['bestOverall', 'bestRecitation', 'bestAkhlaq', 'mostImproved'];
const CERT_KINDS = [...AWARD_KEYS, 'juz', 'qaidaDone'];

// Certificate kinds:
//   weekly awards: awardKey = bestOverall | bestRecitation | bestAkhlaq | mostImproved, param = week | today
//   juz completed: awardKey = juz, param = the juz number (1..30)
//   Qaida finished: awardKey = qaidaDone
async function renderCertificate(studentId, awardKey, param, langArg) {
  const student = await store.getStudent(studentId);
  if (!student || !CERT_KINDS.includes(awardKey)) return renderNotFound();
  const h = await store.getHalaqa(student.halaqaId);
  if (!h) return renderNotFound();
  const school = isDemo() ? null : await store.account.currentSchool();
  const lang = langArg === 'ar' || langArg === 'en' ? langArg : (student.parentLang || 'en');
  const back = awardKey === 'juz' || awardKey === 'qaidaDone' ? `#/s/${student.id}` : `#/h/${h.id}/board/${param}`;
  drawCertificate({
    student, h, school, awardKey, param, lang, back,
    switchHref: `#/cert/${student.id}/${awardKey}/${param}/${lang === 'ar' ? 'en' : 'ar'}`,
    namesHref: `#/s/${student.id}`,
    parentLink: `${parentUrl(student)}/cert/${awardKey}/${param}`,
  });
}

// Parents open juz / Qaida certificates from their child's page (only ones really earned).
async function renderParentCertificate(token, awardKey, param, langArg) {
  const view = await store.getParentView(token);
  if (!view) return renderNotFound();
  const { student, halaqa: h, sessions } = view;
  const earned = awardKey === 'juz'
    ? (hifzProgress(sessions, todayISO())?.juz[Number(param) - 1] ?? 0) >= 1
    : awardKey === 'qaidaDone'
      ? (qaidaProgress(sessions, h.qaidaLessons || 17, todayISO())?.lesson ?? 0) >= (h.qaidaLessons || 17)
      : (view.awards || []).includes(awardKey);
  if (!earned) return renderNotFound();
  const lang = langArg === 'ar' || langArg === 'en' ? langArg : getLang();
  drawCertificate({
    student: { ...student, id: token }, h, school: view.school ? { name: view.school, nameAr: '' } : null,
    awardKey, param, lang, back: `#/p/${token}`, forParent: true,
    switchHref: `#/p/${token}/cert/${awardKey}/${param}/${lang === 'ar' ? 'en' : 'ar'}`,
  });
}

function drawCertificate({ student, h, school, awardKey, param, lang, back, switchHref, namesHref, parentLink, forParent }) {
  const L = (k) => tIn(lang, k);
  const end = new Date();
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6);
  // Arabic certificate = everything Arabic: Arabic names and Arabic digits (١٢٣).
  const loc = lang === 'ar' ? 'ar-EG-u-nu-arab' : 'en-US';
  const digits = (x) => (lang === 'ar' ? String(x).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]) : String(x));
  const stName = lang === 'ar' && student.nameAr ? student.nameAr : student.name;
  const hName = lang === 'ar' && h.nameAr ? h.nameAr : h.name;
  const scName = school ? (lang === 'ar' && school.nameAr ? school.nameAr : school.name) : '';
  const missingAr = !forParent && lang === 'ar' && (!student.nameAr || !h.nameAr || (school && !school.nameAr));
  const fmtD = (d) => d.toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' });
  let hijri = '';
  try {
    hijri = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-islamic-umalqura-nu-arab' : 'en-US-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(end);
  } catch { /* older browsers: no Hijri date */ }
  const weekly = !['juz', 'qaidaDone'].includes(awardKey);
  const when = weekly && param === 'week' ? `${L('certWeek')} ${fmtD(start)} – ${fmtD(end)}` : fmtD(end);
  const hasWord = hName.toLowerCase().includes(L('certInHalaqa').toLowerCase());
  const place = `${hasWord ? '' : `${L('certInHalaqa')} `}${esc(hName)}${scName ? ` · ${esc(scName)}` : ''}`;
  const q = lang === 'ar' ? ['«', '»'] : ['“', '”'];
  const title = weekly ? L('certTitle') : L('certDoneTitle');
  const forLine = weekly ? L('certFor') : L('certDoneFor');
  const what = awardKey === 'juz' ? `${L('juz')} ${digits(param)}` : awardKey === 'qaidaDone' ? L('prog_qaida') : L(awardKey);
  let hash = 0;
  for (const ch of String(student.id)) hash = (hash * 31 + ch.charCodeAt(0)) % 10000;
  const serial = `${L('certNo')} ${digits(`${dateToISO(end).replace(/-/g, '')}-${String(hash).padStart(4, '0')}`)}`;

  app.innerHTML = `
    <div class="no-print">${forParent
      ? `<header class="topbar"><a class="icon-btn" href="${back}" aria-label="${t('back')}">${getLang() === 'ar' ? '→' : '←'}</a><img class="brand" src="icons/icon.svg" alt=""><h1>${t('certificate')}</h1></header>`
      : topbar(t('certificate'), back)}</div>
    <main class="cert-page">
      <div class="btn-row no-print" style="margin-top:0;margin-bottom:12px">
        <button class="btn" id="print">${t('printCert')}</button>
        <a class="btn secondary" href="${switchHref}">${lang === 'ar' ? 'English' : 'العربية'}</a>
        ${parentLink ? `<button class="btn secondary" id="sendCert">${t('sendShort')}</button>` : ''}
      </div>
      <div class="no-print muted small" style="margin-bottom:10px">${t('certTip')}</div>
      ${missingAr && namesHref ? `<div class="no-print card small" style="background:var(--gold-soft)">${t('certNeedArabic')} <a href="${namesHref}">${t('editNames')}</a></div>` : ''}
      <div class="certificate" dir="${lang === 'ar' ? 'rtl' : 'ltr'}" lang="${lang}">
        ${CERT_FRAME}
        <div class="cert-body">
          <div class="cert-basmala">${L('certBasmala')}</div>
          <div class="cert-title">${title}</div>
          <div class="cert-line">${L('certPresented')}</div>
          <div class="cert-name">${esc(stName)}</div>
          <div class="cert-line">${forLine} <span class="cert-award">${q[0]}${what}${q[1]}</span></div>
          <div class="cert-line">${place}</div>
          <div class="cert-line small">${when}</div>
          <div class="cert-quote">${L('certHadith')}</div>
          <div class="cert-dua">${L('certDua')}</div>
          <div class="cert-foot">
            <div class="cert-sig"><div class="cert-sig-line"></div>${L('certTeacher')}</div>
            <div class="cert-seal"><img src="icons/icon.svg" alt=""></div>
            <div class="cert-sig"><div class="cert-sig-line"></div>${L('certDirector')}</div>
          </div>
          <div class="cert-meta">${fmtD(end)}${hijri ? ` · ${hijri}` : ''} · ${serial}</div>
        </div>
      </div>
    </main>`;
  $('#print').addEventListener('click', () => window.print());
  $('#sendCert')?.addEventListener('click', () => {
    const pl = student.parentLang || 'en';
    const nm = pl === 'ar' && student.nameAr ? student.nameAr : student.name;
    const msg = (weekly ? tIn(pl, 'shareAwardWeek').replace('{award}', tIn(pl, awardKey)).replace('{halaqa}', pl === 'ar' && h.nameAr ? h.nameAr : h.name)
      : tIn(pl, 'shareDone').replace('{what}', awardKey === 'juz' ? `${tIn(pl, 'juz')} ${param}` : tIn(pl, 'prog_qaida'))).replace('{name}', nm);
    window.open(`https://wa.me/?text=${encodeURIComponent(`${msg}\n${tIn(pl, 'certificate')}: ${parentLink}`)}`, '_blank');
    if (weekly) pushToParent(student, h, 'award', { award: awardKey, url: parentLink });
    else pushToParent(student, h, 'done', { url: parentLink, what: bothLangs((l) => (awardKey === 'juz' ? `${tIn(l, 'juz')} ${param}` : tIn(l, 'prog_qaida'))) });
  });
}

// The ornamental frame: a dark band filled with eight-point Islamic stars,
// fine gold rules, and a rosette in each corner. Drawn in SVG so it prints sharply.
const STAR8 = (cx, cy, r) => {
  const pts = [];
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI / 8) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.55 : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
};
const ROSETTE = (cx, cy) => `
  <g transform="translate(${cx} ${cy})">
    <circle r="36" fill="var(--primary)" stroke="#c9a24d" stroke-width="3"/>
    <polygon points="${STAR8(0, 0, 29)}" fill="#c9a24d"/>
    <polygon points="${STAR8(0, 0, 14)}" fill="var(--primary)" transform="rotate(22.5)"/>
    <circle r="6" fill="#c9a24d"/>
  </g>`;
const CERT_FRAME = `
  <svg class="cert-frame" viewBox="0 0 1414 1000" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <pattern id="cert-stars" width="40" height="40" patternUnits="userSpaceOnUse">
        <rect width="40" height="40" fill="var(--primary)"/>
        <rect x="11" y="11" width="18" height="18" fill="none" stroke="#c9a24d" stroke-width="1.6"/>
        <rect x="11" y="11" width="18" height="18" fill="none" stroke="#c9a24d" stroke-width="1.6" transform="rotate(45 20 20)"/>
        <circle cx="20" cy="20" r="2.6" fill="#c9a24d"/>
        <circle cx="0" cy="0" r="1.8" fill="#c9a24d"/><circle cx="40" cy="0" r="1.8" fill="#c9a24d"/>
        <circle cx="0" cy="40" r="1.8" fill="#c9a24d"/><circle cx="40" cy="40" r="1.8" fill="#c9a24d"/>
      </pattern>
      <radialGradient id="cert-paper" cx="50%" cy="45%" r="70%">
        <stop offset="0" stop-color="#fffdf6"/><stop offset="1" stop-color="#f3ead3"/>
      </radialGradient>
    </defs>
    <rect width="1414" height="1000" fill="url(#cert-paper)"/>
    <path fill="url(#cert-stars)" fill-rule="evenodd"
      d="M20 20H1394V980H20Z M60 60V940H1354V60Z"/>
    <rect x="20" y="20" width="1374" height="960" fill="none" stroke="#c9a24d" stroke-width="4"/>
    <rect x="60" y="60" width="1294" height="880" fill="none" stroke="#c9a24d" stroke-width="4"/>
    <rect x="76" y="76" width="1262" height="848" fill="none" stroke="#c9a24d" stroke-width="1.5"/>
    <rect x="84" y="84" width="1246" height="832" fill="none" stroke="var(--primary)" stroke-width="0.8" opacity="0.5"/>
    ${ROSETTE(40, 40)}${ROSETTE(1374, 40)}${ROSETTE(40, 960)}${ROSETTE(1374, 960)}
    <g opacity="0.035" transform="translate(707 500)"><polygon points="${STAR8(0, 0, 330)}" fill="var(--primary)"/></g>
  </svg>`;

// ---------- Student page ----------

function historyList(sessions, program, { canDelete }) {
  return sessions.map((s) => `
    <div class="session">
      <div class="row">
        <span class="date grow">${formatDate(s.date)}${s.kind === 'test' ? ` <span class="pill test">📝 ${esc(s.testTitle || t('test'))}</span>` : ''}</span>
        ${s.akhlaq != null ? `<span class="muted small">${t('akhlaqShort')} ${s.akhlaq}/10</span>` : ''}
        ${canDelete ? `<button class="icon-btn" data-del="${s.id}" aria-label="${t('delete')}">✕</button>` : ''}
      </div>
      <ul>
        ${(s.parts || []).map((p) => `<li>${p.part !== 'main' ? `<strong>${partLabel(p.part)}:</strong> ` : ''}${describePart(p, program)}</li>`).join('')}
        ${s.next ? `<li class="muted"><strong>${t('nextTime')}:</strong> ${describePart(s.next, program)}</li>` : ''}
      </ul>
      ${s.notes ? `<div class="muted small">${esc(s.notes)}</div>` : ''}
    </div>`).join('');
}

function renderPrivacy() {
  app.innerHTML = `
    ${topbar(t('privacy'), history.length > 1 ? 'javascript:history.back()' : '#/')}
    <main><section class="card privacy">${privacyHtml(getLang())}</section></main>`;
}

function parentUrl(student) {
  return `${location.origin}${location.pathname}#/p/${student.parentToken}`;
}

async function renderStudent(id) {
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

// ---------- Progress: juz map, khatm estimate, Qaida lessons ----------

function monthYear(d) {
  return d.toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' });
}

function progressPanel(sessions, h, certBase) {
  const today = todayISO();
  if (h.program === 'qaida') {
    const q = qaidaProgress(sessions, h.qaidaLessons || 17, today);
    if (!q) return '';
    return `
      <section class="card">
        <strong>${t('qaidaProgress')}</strong>
        <div class="big-stat">${t('lessonOf').replace('{x}', q.lesson).replace('{n}', q.total)}</div>
        <div class="bar"><span style="width:${q.percent.toFixed(1)}%"></span></div>
        ${q.lesson >= q.total && certBase ? `<div class="btn-row"><a class="btn secondary" href="${certBase}/qaidaDone/x">🎓 ${t('qaidaDoneCert')}</a></div>` : ''}
        <div class="muted small" style="margin-top:8px">${q.finish ? `${t('expectedQaida')}: <strong>${monthYear(q.finish)}</strong> ${t('inshaAllah')}` : q.needMoreHistory ? t('estimateLaterQaida') : t('keepGoing')}</div>
      </section>`;
  }
  const p = hifzProgress(sessions, today);
  if (!p) return '';
  const cells = p.juz.map((f, i) => {
    const pct = Math.round(f * 100);
    const cell = `<span>${i + 1}</span>`;
    return pct >= 100 && certBase
      ? `<a class="juz done" href="${certBase}/juz/${i + 1}" title="${t('juzDoneCert')} ${i + 1}">${cell}<small>🎓</small></a>`
      : `<div class="juz ${pct >= 100 ? 'done' : ''}" style="--p:${pct}%" title="${t('juz')} ${i + 1}: ${pct}%">${cell}</div>`;
  }).join('');
  return `
    <section class="card">
      <strong>${t('memorization')}</strong>
      <div class="big-stat">${t('pagesOf').replace('{x}', fmt(p.pages)).replace('{n}', QURAN.pages)} · ${fmt(p.percent)}%</div>
      <div class="bar"><span style="width:${p.percent.toFixed(1)}%"></span></div>
      <div class="muted small" style="margin-top:8px">
        ${p.finish ? `${t('expectedKhatm')}: <strong>${monthYear(p.finish)}</strong> ${t('inshaAllah')}<br>${t('pace').replace('{x}', fmt(p.pagesPerWeek))}`
          : p.needMoreHistory ? t('estimateLater') : t('keepGoing')}
      </div>
      <div class="label-row muted small">${t('juzMap')}</div>
      <div class="juz-grid">${cells}</div>
      ${p.juz.some((f) => f >= 1) && certBase ? `<div class="muted small" style="margin-top:8px">🎓 ${t('juzCertHint')}</div>` : ''}
    </section>`;
}

// ---------- Parent page (read-only) ----------

// The whole journey since the first session: when it started, how many sessions,
// average score, and how many different surahs (or qaida lessons) were recited.
function progressSummary(sessions, program) {
  const first = sessions[sessions.length - 1].date;
  const scores = sessions.map(sessionScore).filter((x) => x != null);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const covered = new Set();
  for (const s of sessions) {
    for (const p of s.parts || []) {
      if (program === 'qaida') { if (p.lesson != null) covered.add(p.lesson); }
      else if (p.surah) covered.add(p.surah);
    }
  }
  const stat = (value, label) => `<div class="card award" style="padding:12px 6px"><div class="who" style="margin:0">${value}</div><div class="label">${label}</div></div>`;
  return `
    <section style="margin-bottom:12px">
      <div class="muted small" style="margin-bottom:6px">${t('since')} ${formatDate(first)}</div>
      <div class="awards" style="grid-template-columns:repeat(4,1fr)">
        ${stat(`⭐ ${starsTotal(sessions)}`, t('stars'))}
        ${stat(sessions.length, t('sessionsCount'))}
        ${stat(avg != null ? `${fmt(avg)}%` : '–', t('averageScore'))}
        ${stat(covered.size, program === 'qaida' ? t('lessonsCovered') : t('surahsCovered'))}
      </div>
    </section>`;
}

async function renderParent(token) {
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

// ---------- Settings ----------

async function renderSettings() {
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
  $('#logout')?.addEventListener('click', async () => { await store.account.signOut(); location.hash = '#/'; render(); });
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
