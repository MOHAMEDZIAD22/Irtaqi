// Shared helpers for every screen: the page element, toast, $ / $$, dates, names, top bar.
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from './store.js';
import { isDemo, SUPABASE_URL } from './config.js';
import { getLang, t } from './i18n.js';
import { SURAHS } from './surahs.js';
import { esc } from './util.js';

export const hasOnline = () => Boolean(SUPABASE_URL);

export const app = document.getElementById('app');

// Show the Arabic name when the screen is in Arabic and one was entered.
export const dn = (x) => (x && getLang() === 'ar' && x.nameAr ? x.nameAr : x?.name || '');

// ---------- Small UI helpers ----------

export let toastTimer;
// Show errors in plain words. Network problems get one friendly line; the technical
// text goes to the console only (teachers should never see "Failed to fetch ...").
export function isNetworkError(e) {
  const m = String(e?.message || e || '').toLowerCase();
  return /failed to fetch|networkerror|network error|load failed|dynamically imported|importing a module|fetch failed|err_internet|timeout/.test(m);
}
export function friendlyError(e, prefixKey) {
  console.error(e);
  const m = String(e?.message || e || '');
  if (m.startsWith('err') && t(m) !== m) return t(m);
  if (isNetworkError(e)) return t('offline');
  const base = prefixKey ? t(prefixKey) : t('errGeneric');
  return m ? `${base} (${m})` : base;
}

export function toast(message, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = isError ? 'show error' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, isError ? 5000 : 2500);
}

// Lesson 3 (Ghiras v132-133): every unexpected error is shown, never silent.
window.addEventListener('error', (e) => toast(friendlyError(e.error || e), true));
window.addEventListener('unhandledrejection', (e) => toast(friendlyError(e.reason), true));

export const $ = (sel) => app.querySelector(sel);
export const $$ = (sel) => Array.from(app.querySelectorAll(sel));

export function surahName(num) {
  const s = SURAHS[num - 1];
  if (!s) return '';
  return getLang() === 'ar' ? s[2] : s[1];
}

// Same date style on every phone: iPhone writes Arabic dates with ١٢٣ and Chrome with 123,
// so the app picks 123 for screens (certificates keep their own Arabic digits).
export function uiLocale(lang = getLang()) {
  return lang === 'ar' ? 'ar-u-nu-latn' : 'en-US';
}

// "13 Dec" / "13 ديسمبر" for tables where the weekday is already shown.
export function shortDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(uiLocale(), { month: 'short', day: 'numeric' });
}

export function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const locale = uiLocale();
  return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function fmt(n) {
  return n == null ? '' : String(Math.round(n * 10) / 10);
}

// One line describing a recited part, e.g. "Al-Mulk 1–15 · 90%"
export function describePart(p, program) {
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

export function partLabel(part) {
  return t(`part_${part}`);
}

export function topbar(title, backHref) {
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

export const MIC_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>';


// Values that several screens change (an imported variable cannot be reassigned).
export const state = { stopVoice: null, pendingRecovery: false };

// "3 students" / "3 طلاب": Arabic counts change the word (1 طالب، 2 طالبان، 3–10 طلاب، 11+ طالباً).
export function countStudents(n, lang = getLang()) {
  if (lang !== 'ar') return n === 1 ? '1 student' : `${n} students`;
  if (n === 1) return 'طالب واحد';
  if (n === 2) return 'طالبان';
  if (n % 100 >= 3 && n % 100 <= 10) return `${n} طلاب`;
  return `${n} طالباً`;
}
