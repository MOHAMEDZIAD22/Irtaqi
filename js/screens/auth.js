// Login, sign up, new password, and first-time onboarding (create or join a school).
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { render } from '../app.js';
import { setDemo } from '../config.js';
import { getLang, setLang, t } from '../i18n.js';
import { $, app, friendlyError, state, toast, topbar } from '../ui.js';

// ---------- Login / sign up (online mode) ----------

export function renderAuth(mode) {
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

export function renderNewPassword() {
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
      state.pendingRecovery = false;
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

export function renderOnboarding() {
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
