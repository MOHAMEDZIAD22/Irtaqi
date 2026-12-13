// Record a session: voice, the form, and filling in where the student stopped.
// (Split out of app.js in v1.16.0; nothing in the code changed.)

import * as store from '../store.js';
import { getLang, t } from '../i18n.js';
import { pushToParent } from '../notify.js';
import { parseTranscript } from '../parser.js';
import { halaqaTabs } from './halaqa.js';
import { SURAHS } from '../surahs.js';
import { $, $$, app, dn, MIC_ICON, partLabel, state, surahName, toast, topbar } from '../ui.js';
import { esc, readNumber, todayISO } from '../util.js';
import { startListening, voiceSupported } from '../voice.js';
import { validateSession } from '../validate.js';

// ---------- Record a session (voice + form) ----------

export function surahOptions(selected) {
  return `<option value=""></option>` + SURAHS.map(([n]) =>
    `<option value="${n}" ${Number(selected) === n ? 'selected' : ''}>${n}. ${esc(surahName(n))}</option>`).join('');
}

// One number box. type="text" + inputmode="numeric" shows the number keyboard but
// still accepts Arabic digits ١٢٣ (type="number" would reject them). Lesson 6.
// Each field gets an id and its label points to it (screen readers read the label).
const fid = (scope, key) => `f-${scope.replace(/[^a-z0-9]/gi, '-')}-${key}`;

export function numField(key, label, scope) {
  return `<div><label for="${fid(scope, key)}">${label}</label><input type="text" inputmode="numeric" id="${fid(scope, key)}" data-scope="${scope}" data-key="${key}"></div>`;
}

export function partFields(program, scope) {
  if (program === 'qaida') {
    return `<div class="grid3">${numField('lesson', t('lesson'), scope)}${numField('page', t('page'), scope)}${numField('score', t('score'), scope)}</div>`;
  }
  const topic = program === 'tajweed'
    ? `<label for="${fid(scope, 'topic')}">${t('topic')}</label><input type="text" id="${fid(scope, 'topic')}" data-scope="${scope}" data-key="topic" autocomplete="off">` : '';
  return `
    ${topic}
    <label for="${fid(scope, 'surah')}">${t('surah')}</label>
    <select id="${fid(scope, 'surah')}" data-scope="${scope}" data-key="surah">${surahOptions()}</select>
    <div class="grid3">${numField('fromAyah', t('fromAyah'), scope)}${numField('toAyah', t('toAyah'), scope)}${numField('score', t('score'), scope)}</div>
    <div class="grid2">
      ${program === 'hifz' ? numField('mistakesHifz', t('mistakesHifz'), scope) : '<div></div>'}
      ${numField('mistakesTajweed', t('mistakesTajweed'), scope)}
    </div>`;
}

export function nextFields(program) {
  if (program === 'qaida') {
    return `<div class="grid2">${numField('lesson', t('lesson'), 'next')}${numField('page', t('page'), 'next')}</div>`;
  }
  return `
    <label for="${fid('next', 'surah')}">${t('surah')}</label>
    <select id="${fid('next', 'surah')}" data-scope="next" data-key="surah">${surahOptions()}</select>
    <div class="grid2">${numField('fromAyah', t('fromAyah'), 'next')}${numField('toAyah', t('toAyah'), 'next')}</div>`;
}

export async function renderRecord(h, preselectId) {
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
    if (state.stopVoice) { state.stopVoice(); return; }
    $('#mic').classList.add('on');
    $('#micHint').textContent = t('listening');
    state.stopVoice = startListening({
      lang: voiceLang,
      onText: (text, isFinal) => {
        $('#transcript').textContent = text;
        if (isFinal && text) {
          const parsed = parseTranscript(text, { halaqa: h, students });
          if (parsed.found) {
            fillForm(parsed);
            lastSource = 'voice';
            // Two names in one sentence: the form does not guess which one.
            toast(parsed.manyStudents ? t('voiceTwoStudents') : t('voiceFilled'), Boolean(parsed.manyStudents));
          } else {
            toast(t('voiceNothing'), true);
          }
        }
      },
      onEnd: () => {
        state.stopVoice = null;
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

  // Point at the wrong field and say what is wrong.
  function showProblem({ scope, key, error, n }) {
    const el = $(`[data-scope="${scope}"][data-key="${key}"]`);
    const label = el?.closest('div')?.querySelector('label')?.textContent || '';
    toast(`${label ? `${label}: ` : ''}${t(error).replace('{n}', n ?? '')}`, true);
    if (el) {
      el.classList.add('invalid');
      el.setAttribute('aria-invalid', 'true');
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.focus({ preventScroll: true });
    }
  }
  $('#form').addEventListener('input', (e) => {
    if (e.target.classList?.contains('invalid')) { e.target.classList.remove('invalid'); e.target.removeAttribute('aria-invalid'); }
  });

  // Opened from "Sessions not sent" to fix one: fill the form with it.
  let fixingQid = null;
  try {
    const stash = JSON.parse(sessionStorage.getItem('irtaqi.fixStuck') || 'null');
    sessionStorage.removeItem('irtaqi.fixStuck');
    if (stash && stash.record?.halaqaId === h.id) {
      fixingQid = stash.qid;
      const r = stash.record;
      $('#student').value = r.studentId;
      $('#date').value = r.date;
      for (const p of r.parts || []) for (const [k, v] of Object.entries(p)) if (k !== 'part') setField(`part:${p.part}`, k, v);
      if (r.next) for (const [k, v] of Object.entries(r.next)) setField('next', k, v);
      setField('session', 'akhlaq', r.akhlaq);
      $('#notes').value = r.notes || '';
      if (r.kind === 'test') { $('#isTest').checked = true; $('#testTitle').hidden = false; $('#testTitle').value = r.testTitle || ''; }
      const problem = validateSession(r, { program: h.program, qaidaLessons: h.qaidaLessons || 17 });
      if (problem) setTimeout(() => showProblem(problem), 300);
      else toast(t('stuckFixHint'));
    }
  } catch { /* nothing to fix */ }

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
      const record = {
        studentId,
        halaqaId: h.id,
        date,
        parts,
        akhlaq,
        next: Object.keys(next).length ? next : null,
        notes: $('#notes').value.trim(),
        source: lastSource,
        kind: $('#isTest').checked ? 'test' : 'lesson',
        testTitle: $('#isTest').checked ? ($('#testTitle').value.trim() || t('weeklyTest')) : '',
      };
      // Check the numbers first (ayah 9 to 3, 150%, -4 mistakes ... are refused here).
      const problem = validateSession(record, { program: h.program, qaidaLessons: h.qaidaLessons || 17 });
      if (problem) { showProblem(problem); return; }
      const saved = await store.saveSession(record, { program: h.program, qaidaLessons: h.qaidaLessons || 17 });
      // This replaced a session that was stuck in the outbox: remove the stuck copy.
      if (fixingQid) { store.removeStuck(fixingQid); fixingQid = null; }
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
