// Automatic notifications to parents (messages in English and Arabic).
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from './store.js';
import { isDemo } from './config.js';
import { t, tIn } from './i18n.js';
import { isInstalled, isIOS } from './install.js';
import { parentUrl } from './screens/student.js';
import { SURAHS } from './surahs.js';
import { $ } from './ui.js';

// ---------- Automatic notifications to parents ----------

// A part in words, in a chosen language (the parent's, not the teacher's screen).
export function partIn(p, lang) {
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
export function bothLangs(fn) { return { en: fn('en'), ar: fn('ar') }; }
export const nameIn = (x, lang) => (lang === 'ar' && x?.nameAr ? x.nameAr : x?.name || '');

export function pushToParent(student, h, kind, extra = {}) {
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

export function notifyCard(token) {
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
