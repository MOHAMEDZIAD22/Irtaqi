// Certificates (formal frame, Arabic digits, print / PDF).
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { isDemo } from '../config.js';
import { getLang, t, tIn } from '../i18n.js';
import { bothLangs, pushToParent } from '../notify.js';
import { hifzProgress, qaidaProgress } from '../progress.js';
import { renderNotFound } from './home.js';
import { parentUrl } from './student.js';
import { $, app, topbar } from '../ui.js';
import { dateToISO, esc, todayISO } from '../util.js';

// ---------- Certificate (print or save as PDF) ----------

export const AWARD_KEYS = ['bestOverall', 'bestRecitation', 'bestAkhlaq', 'mostImproved'];
export const CERT_KINDS = [...AWARD_KEYS, 'juz', 'qaidaDone'];

// Certificate kinds:
//   weekly awards: awardKey = bestOverall | bestRecitation | bestAkhlaq | mostImproved, param = week | today
//   juz completed: awardKey = juz, param = the juz number (1..30)
//   Qaida finished: awardKey = qaidaDone
export async function renderCertificate(studentId, awardKey, param, langArg) {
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
export async function renderParentCertificate(token, awardKey, param, langArg) {
  const view = await store.getParentView(token);
  if (!view) return renderNotFound();
  const { student, halaqa: h, sessions } = view;
  const earned = awardKey === 'juz'
    ? (hifzProgress(sessions, todayISO())?.juz[Number(param) - 1] ?? 0) >= 1
    : awardKey === 'qaidaDone'
      ? (qaidaProgress(sessions, h.qaidaLessons || 17, todayISO(), h.qaidaStart || 1)?.lesson ?? 0) >= (h.qaidaLessons || 17)
      : (view.awards || []).includes(awardKey);
  if (!earned) return renderNotFound();
  const lang = langArg === 'ar' || langArg === 'en' ? langArg : getLang();
  drawCertificate({
    student: { ...student, id: token }, h, school: view.school ? { name: view.school, nameAr: '' } : null,
    awardKey, param, lang, back: `#/p/${token}`, forParent: true,
    switchHref: `#/p/${token}/cert/${awardKey}/${param}/${lang === 'ar' ? 'en' : 'ar'}`,
  });
}

export function drawCertificate({ student, h, school, awardKey, param, lang, back, switchHref, namesHref, parentLink, forParent }) {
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
  // A level (part of the book) says which lessons, e.g. "Noorani Qaida (lessons 4–9)".
  const qaidaLevel = (h.qaidaStart || 1) > 1 || (h.qaidaLessons || 17) < 17;
  const qaidaWhat = qaidaLevel
    ? `${L('prog_qaida')} (${L('qaidaRangeShort').replace('{a}', digits(h.qaidaStart || 1)).replace('{b}', digits(h.qaidaLessons || 17))})`
    : L('prog_qaida');
  const what = awardKey === 'juz' ? `${L('juz')} ${digits(param)}` : awardKey === 'qaidaDone' ? qaidaWhat : L(awardKey);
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
export const STAR8 = (cx, cy, r) => {
  const pts = [];
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI / 8) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.55 : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
};
export const ROSETTE = (cx, cy) => `
  <g transform="translate(${cx} ${cy})">
    <circle r="36" fill="var(--primary)" stroke="#c9a24d" stroke-width="3"/>
    <polygon points="${STAR8(0, 0, 29)}" fill="#c9a24d"/>
    <polygon points="${STAR8(0, 0, 14)}" fill="var(--primary)" transform="rotate(22.5)"/>
    <circle r="6" fill="#c9a24d"/>
  </g>`;
export const CERT_FRAME = `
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
