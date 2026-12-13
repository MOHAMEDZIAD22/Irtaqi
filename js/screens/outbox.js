// "Not sent" page (#/outbox): sessions or attendance the server refused after they were saved
// offline (for example a wrong number, or no permission any more). Nothing is lost: the teacher
// can fix it in the form, try again, or (only by their own tap + confirm) remove it.

import * as store from '../store.js';
import { render } from '../app.js';
import { t } from '../i18n.js';
import { $$, app, dn, friendlyError, surahName, toast, topbar } from '../ui.js';
import { esc } from '../util.js';

// The server's English error in plain words (the original stays in the console).
function reason(err) {
  const m = String(err || '').toLowerCase();
  if (m.includes('row-level security') || m.includes('permission') || m.includes('42501')) return t('stuckNoPermission');
  if (m.includes('check constraint') || m.includes('violates check')) return t('stuckBadNumber');
  if (m.includes('foreign key') || m.includes('not present in table')) return t('stuckGone');
  return t('errGeneric');
}

function describe(item, students) {
  if (item.kind === 'attendance') {
    const st = students[item.row?.student_id];
    return `${esc(st ? dn(st) : '')} · ${esc(item.row?.date || '')} · ${t(`att_${item.row?.status}`)}`;
  }
  const r = item.record || {};
  const st = students[r.studentId];
  const parts = (r.parts || []).map((p) => (p.surah
    ? `${esc(surahName(p.surah))} ${p.fromAyah ?? ''}${p.toAyah != null ? `–${p.toAyah}` : ''}${p.score != null ? ` · ${p.score}%` : ''}`
    : `${p.lesson != null ? `${t('lesson')} ${p.lesson}` : ''}${p.score != null ? ` · ${p.score}%` : ''}`)).join('، ');
  return `<strong>${esc(st ? dn(st) : '')}</strong> · ${esc(r.date || '')}<br><span class="small">${parts}</span>`;
}

export async function renderOutbox() {
  const items = store.stuckItems();
  // Names for the list (from the phone's copy when offline).
  const students = {};
  for (const it of items) {
    const id = it.kind === 'attendance' ? it.row?.student_id : it.record?.studentId;
    if (id && !students[id]) students[id] = await store.getStudent(id).catch(() => null);
  }
  app.innerHTML = `
    ${topbar(t('stuckTitle'), '#/')}
    <main>
      <p class="muted">${t('stuckHelp')}</p>
      ${items.length ? items.map((it) => `
        <section class="card">
          <div>${describe(it, students)}</div>
          <div class="muted small" style="margin-top:6px">${t('stuckReason')}: ${reason(it.error)}</div>
          <div class="btn-row">
            ${it.kind === 'session' && it.record?.halaqaId ? `<button class="btn" data-fix="${it.qid}">${t('stuckFix')}</button>` : ''}
            <button class="btn secondary" data-retry="${it.qid}">${t('stuckRetry')}</button>
            <button class="btn danger" data-remove="${it.qid}">${t('delete')}</button>
          </div>
        </section>`).join('') : `<div class="empty-state">${t('stuckNone')}</div>`}
    </main>`;

  $$('[data-fix]').forEach((b) => b.addEventListener('click', () => {
    const it = items.find((x) => x.qid === b.dataset.fix);
    sessionStorage.setItem('irtaqi.fixStuck', JSON.stringify({ qid: it.qid, record: it.record }));
    location.hash = `#/h/${it.record.halaqaId}/record`;
  }));
  $$('[data-retry]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const sent = await store.flushOutbox({ retryStuck: true });
      toast(sent ? t('synced').replace('{n}', sent) : t('stuckStill'), !sent);
    } catch (e) { toast(friendlyError(e), true); }
    render();
  }));
  $$('[data-remove]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm(t('stuckRemoveConfirm'))) return;
    store.removeStuck(b.dataset.remove);
    render();
  }));
}

// Small warning card for the home page.
export function stuckCard() {
  const n = store.stuckItems().length;
  if (!n) return '';
  return `<a class="card warn-card" href="#/outbox"><strong>⚠ ${t('stuckCard').replace('{n}', n)}</strong><div class="small">${t('stuckCardHelp')}</div></a>`;
}
