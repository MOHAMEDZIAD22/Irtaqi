// Online store: the same functions as store-local.js, but the data lives in Supabase.
// Row Level Security in the database decides what each teacher can see, so this
// file never has to filter by school or teacher for safety.
//
// Database columns use snake_case (from_ayah); the app uses camelCase (fromAyah).
// The small "toApp" / "toDb" functions translate between the two.

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

let client = null;
let recovering = false;

export function isRecovering() { return recovering; }
export function isLoaded() { return client !== null; }
export function doneRecovering() { recovering = false; }

// Load the Supabase library only when it is needed (demo mode never loads it).
export async function db() {
  if (client) return client;
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm');
  client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  // A "reset password" email link opens the app signed in, in recovery mode.
  client.auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY') recovering = true; });
  return client;
}

// Lesson 3: every database error becomes a visible error, never silent.
function check({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

// ---------- Working without internet ----------
// Reads: the last answer is kept on the phone, so pages still open when offline.
// Writes (sessions, attendance): if the internet is down they wait in an "outbox" on the
// phone and are sent automatically when it comes back. Each record carries its own id,
// so sending it twice never creates a duplicate.

const isNetworkError = (e) => !navigator.onLine || /fetch|network|load failed|timed? ?out/i.test(String(e?.message || e));

async function cachedRead(key, fn) {
  const k = `irtaqi.cache.${key}`;
  try {
    const value = await fn();
    try { localStorage.setItem(k, JSON.stringify(value)); } catch { /* storage full: ignore */ }
    return value;
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    const saved = localStorage.getItem(k);
    if (saved) return JSON.parse(saved);
    throw e;
  }
}

const OUTBOX = 'irtaqi.outbox';
const readOutbox = () => { try { return JSON.parse(localStorage.getItem(OUTBOX) || '[]'); } catch { return []; } };
const writeOutbox = (items) => localStorage.setItem(OUTBOX, JSON.stringify(items));
// Each item remembers which teacher saved it. Another teacher on the same phone never sends
// or sees it; it waits until its own teacher logs in again. (Old items without uid: anyone.)
let myUid = null;
const mine = (x) => !x.uid || x.uid === myUid;
export const pendingCount = () => readOutbox().filter((x) => mine(x) && !x.stuck).length;
// Items the server refused (wrong numbers, no permission ...): shown to the teacher to fix.
export const stuckItems = () => readOutbox().filter((x) => mine(x) && x.stuck);

async function sendItem(item) {
  const c = await db();
  if (item.kind === 'session') {
    check(await c.from('sessions').upsert(item.session, { onConflict: 'id', ignoreDuplicates: true }));
    if (item.parts.length) check(await c.from('session_parts').upsert(item.parts, { onConflict: 'id', ignoreDuplicates: true }));
  } else if (item.kind === 'attendance') {
    check(await c.from('attendance').upsert(item.row, { onConflict: 'student_id,date' }));
  }
}

function updateItem(qid, change) {
  writeOutbox(readOutbox().map((x) => (x.qid === qid ? { ...x, ...change } : x)));
}

let flushing = false;
// Try to send everything waiting in the outbox. Returns how many were sent.
// retryStuck: also try the refused ones again (the "Try again" button).
export async function flushOutbox({ retryStuck = false } = {}) {
  if (flushing || !navigator.onLine) return 0;
  flushing = true;
  let sent = 0;
  try {
    myUid = (await currentUser())?.id || null;
    if (!myUid) return 0;
    for (const item of readOutbox()) {
      if (!mine(item) || (item.stuck && !retryStuck)) continue;
      try {
        await sendItem(item);
        writeOutbox(readOutbox().filter((x) => x.qid !== item.qid));
        sent++;
      } catch (e) {
        if (isNetworkError(e)) break; // still offline: try again later
        // A real error: keep it (nothing is lost) but mark it, so the teacher sees it and can fix it.
        console.warn('Outbox item refused', e);
        updateItem(item.qid, { stuck: true, error: String(e?.message || e).slice(0, 200), failedAt: new Date().toISOString() });
      }
    }
  } finally { flushing = false; }
  return sent;
}

// Only the teacher's own tap (with a confirm) removes a stuck item.
export function removeStuck(qid) {
  writeOutbox(readOutbox().filter((x) => x.qid !== qid));
}

// Send now if possible, otherwise keep it in the outbox. Returns true if it went online.
async function sendOrQueue(item) {
  item.qid = crypto.randomUUID();
  item.uid = (await currentUser())?.id || null;
  if (navigator.onLine) {
    try { await sendItem(item); return true; } catch (e) { if (!isNetworkError(e)) throw e; }
  }
  writeOutbox([...readOutbox(), item]);
  return false;
}

// ---------- Account ----------

export async function currentUser() {
  const { data } = await (await db()).auth.getSession();
  const user = data.session?.user || null;
  myUid = user?.id || null;
  return user;
}

// Turn the server's English error codes into a key the app can translate.
function authError(error) {
  const m = (error.code || error.message || '').toLowerCase();
  if (m.includes('not_confirmed') || m.includes('not confirmed')) return new Error('errNotConfirmed');
  if (m.includes('invalid') && (m.includes('credential') || m.includes('login'))) return new Error('errBadLogin');
  if (m.includes('rate') || m.includes('429')) return new Error('errRate');
  if (m.includes('already') && m.includes('registered')) return new Error('errExists');
  if (m.includes('not_authorized') || m.includes('not authorized')) return new Error('errEmailBlocked');
  return new Error(error.message);
}

export async function signIn(email, password) {
  const { error } = await (await db()).auth.signInWithPassword({ email, password });
  if (error) throw authError(error);
}

export async function signUp(email, password, name) {
  const redirect = location.origin + location.pathname;
  const { data, error } = await (await db()).auth.signUp({
    email, password, options: { data: { name }, emailRedirectTo: redirect },
  });
  if (error) throw authError(error);
  // If email confirmation is on, there is no session yet.
  return { needsConfirm: !data.session };
}

// Forgot password: Supabase emails a link back to this page.
export async function sendPasswordReset(email) {
  const { error } = await (await db()).auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw authError(error);
}

export async function setNewPassword(password) {
  const { error } = await (await db()).auth.updateUser({ password });
  if (error) throw authError(error);
}

// One tap with a Google (Gmail) account. Google sends the teacher back to this page,
// already signed in. Needs the Google provider turned on in Supabase (see README).
export async function signInWithGoogle({ linkToken } = {}) {
  // A parent linking their account: remember the child, so we can finish after Google sends them back.
  if (linkToken) localStorage.setItem('irtaqi.pendingLink', linkToken);
  const { error } = await (await db()).auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname },
  });
  if (error) {
    const m = String(error.message).toLowerCase();
    throw new Error(m.includes('not enabled') || m.includes('unsupported provider') ? 'errGoogleOff' : error.message);
  }
}

export async function signOut() {
  try {
    await (await db()).auth.signOut();
  } finally {
    // Even when offline (the server call fails), the copies on this phone are removed.
    forgetCache();
    myUid = null;
  }
  // The cached copies of students and sessions belong to this teacher: remove them, so the
  // next person on this phone cannot read them offline. These are only copies of what is on
  // the server. Unsent work in the outbox is NOT removed: it stays tagged with this teacher
  // and is sent when they log in again (nobody else sees or sends it).
}

export function forgetCache() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('irtaqi.cache.')) keys.push(k);
  }
  keys.forEach((k) => localStorage.removeItem(k));
}

// How many unsent items this teacher has (used to warn before logging out).
export async function myPendingCount() {
  myUid = (await currentUser())?.id || null;
  return readOutbox().filter((x) => x.uid === myUid || !x.uid).length;
}

// ---------- Schools ----------

const SCHOOL_KEY = 'irtaqi.school';

export async function mySchools() {
  const user = await currentUser();
  if (!user) return [];
  const rows = await cachedRead(`schools.${user.id}`, async () => check(await (await db())
    .from('school_members').select('role, schools(id, name, name_ar, default_lang, invite_code)')
    .eq('teacher_id', user.id)));
  return rows.filter((r) => r.schools).map((r) => ({
    id: r.schools.id, name: r.schools.name, nameAr: r.schools.name_ar || '', lang: r.schools.default_lang,
    inviteCode: r.schools.invite_code, role: r.role,
  }));
}

export async function currentSchool() {
  const schools = await mySchools();
  if (!schools.length) return null;
  let id = null;
  try { id = localStorage.getItem(SCHOOL_KEY); } catch { /* ignore */ }
  return schools.find((s) => s.id === id) || schools[0];
}

export function chooseSchool(id) {
  try { localStorage.setItem(SCHOOL_KEY, id); } catch { /* ignore */ }
}

function myName(user) {
  return user?.user_metadata?.name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Teacher';
}

export async function createSchool(name, lang) {
  const user = await currentUser();
  const id = check(await (await db()).rpc('create_school', { school_name: name, lang, teacher_name: myName(user) }));
  chooseSchool(id);
  return id;
}

export async function joinSchool(code) {
  const user = await currentUser();
  const id = check(await (await db()).rpc('join_school', { code: code.trim().toLowerCase(), teacher_name: myName(user) }));
  chooseSchool(id);
  return id;
}

export async function saveSchoolArabicName(schoolId, nameAr) {
  check(await (await db()).from('schools').update({ name_ar: nameAr || null }).eq('id', schoolId));
}

export async function schoolTeachers(schoolId) {
  const rows = check(await (await db())
    .from('school_members').select('role, teachers(id, name)').eq('school_id', schoolId));
  return rows.filter((r) => r.teachers).map((r) => ({ id: r.teachers.id, name: r.teachers.name, role: r.role }));
}

// Change a member's role (teacher / admin / owner). The database decides who may:
// owners and admins manage members, and only an owner can make or change an owner.
export async function setMemberRole(schoolId, teacherId, role) {
  if (!['teacher', 'admin', 'owner'].includes(role)) throw new Error('errGeneric');
  const rows = check(await (await db()).from('school_members').update({ role })
    .eq('school_id', schoolId).eq('teacher_id', teacherId).select());
  if (!rows.length) throw new Error('errNotAllowed');
  return rows[0];
}

export async function halaqaTeacherIds(halaqaId) {
  const rows = check(await (await db()).from('halaqa_teachers').select('teacher_id').eq('halaqa_id', halaqaId));
  return rows.map((r) => r.teacher_id);
}

export async function setHalaqaTeachers(halaqaId, teacherIds) {
  const c = await db();
  check(await c.from('halaqa_teachers').delete().eq('halaqa_id', halaqaId));
  if (teacherIds.length) {
    check(await c.from('halaqa_teachers').insert(teacherIds.map((t) => ({ halaqa_id: halaqaId, teacher_id: t }))));
  }
}

// ---------- Halaqat ----------

const halaqaToApp = (h) => h && ({ id: h.id, schoolId: h.school_id, name: h.name, nameAr: h.name_ar || '', program: h.program, parts: h.parts, qaidaLessons: h.qaida_lessons || 17, qaidaStart: h.qaida_start || 1 });

export async function listHalaqat() {
  const school = await currentSchool();
  if (!school) return [];
  const rows = await cachedRead(`halaqat.${school.id}`, async () => check(await (await db()).from('halaqat').select('*').eq('school_id', school.id).order('created_at')));
  return rows.map(halaqaToApp);
}

export async function getHalaqa(id) {
  const rows = await cachedRead(`halaqa.${id}`, async () => check(await (await db()).from('halaqat').select('*').eq('id', id).limit(1)));
  return halaqaToApp(rows[0]) || null;
}

export async function saveHalaqa(h) {
  const parts = h.program === 'hifz' && h.parts?.length ? h.parts : ['main'];
  const c = await db();
  if (h.id) {
    const rows = check(await c.from('halaqat').update({ name: h.name, name_ar: h.nameAr || null, program: h.program, parts, qaida_lessons: h.qaidaLessons || 17, qaida_start: h.qaidaStart || 1 }).eq('id', h.id).select());
    return halaqaToApp(rows[0]);
  }
  const school = await currentSchool();
  if (!school) throw new Error('No school');
  const rows = check(await c.from('halaqat').insert({ school_id: school.id, name: h.name, name_ar: h.nameAr || null, program: h.program, parts, qaida_lessons: h.qaidaLessons || 17, qaida_start: h.qaidaStart || 1 }).select());
  return halaqaToApp(rows[0]);
}

export async function deleteHalaqa(id) {
  check(await (await db()).from('halaqat').delete().eq('id', id));
}

// ---------- Students ----------

const studentToApp = (s) => s && ({ id: s.id, halaqaId: s.halaqa_id, name: s.name, nameAr: s.name_ar || '', parentLang: s.parent_lang, parentToken: s.parent_token, linkClosed: Boolean(s.link_closed) });

export async function listStudents(halaqaId) {
  const rows = await cachedRead(`students.${halaqaId}`, async () => check(await (await db()).from('students').select('*').eq('halaqa_id', halaqaId)));
  return rows.map(studentToApp);
}

export async function getStudent(id) {
  const rows = await cachedRead(`student.${id}`, async () => check(await (await db()).from('students').select('*').eq('id', id).limit(1)));
  return studentToApp(rows[0]) || null;
}

export async function saveStudent(s) {
  const c = await db();
  if (s.id) {
    const rows = check(await c.from('students').update({ name: s.name, name_ar: s.nameAr || null, parent_lang: s.parentLang }).eq('id', s.id).select());
    return studentToApp(rows[0]);
  }
  const rows = check(await c.from('students').insert({ halaqa_id: s.halaqaId, name: s.name, name_ar: s.nameAr || null, parent_lang: s.parentLang || 'en' }).select());
  return studentToApp(rows[0]);
}

// Move a student to another halaqa. Sessions are not changed, so history stays.
// The database only allows this for the school owner/admin (Row Level Security).
export async function moveStudent(id, halaqaId) {
  const rows = check(await (await db()).from('students').update({ halaqa_id: halaqaId }).eq('id', id).select());
  if (!rows.length) throw new Error('Not allowed');
}

export async function deleteStudent(id) {
  check(await (await db()).from('students').delete().eq('id', id));
}

// ---------- Sessions ----------

const partToApp = (p) => ({
  part: p.part, surah: p.surah, fromAyah: p.from_ayah, toAyah: p.to_ayah, lesson: p.lesson, page: p.page,
  topic: p.topic, score: p.score == null ? null : Number(p.score), mistakesHifz: p.mistakes_hifz, mistakesTajweed: p.mistakes_tajweed,
});

function clean(obj) {
  // Remove empty values so the app's "describe" functions skip them.
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v != null && v !== ''));
}

export function sessionToApp(s) {
  const next = clean({ surah: s.next_surah, fromAyah: s.next_from, toAyah: s.next_to, lesson: s.next_lesson, page: s.next_page });
  return {
    id: s.id, studentId: s.student_id, halaqaId: s.halaqa_id, date: s.date, akhlaq: s.akhlaq,
    notes: s.notes || '', source: s.source, createdAt: s.created_at,
    kind: s.kind || 'lesson', testTitle: s.test_title || '',
    parts: (s.session_parts || s.parts || []).map((p) => clean(partToApp(p))),
    next: Object.keys(next).length ? next : null,
  };
}

const SESSION_SELECT = '*, session_parts(*)';

export async function listSessionsForStudent(studentId) {
  const rows = await cachedRead(`sessions.s.${studentId}`, async () => check(await (await db()).from('sessions').select(SESSION_SELECT)
    .eq('student_id', studentId).order('date', { ascending: false }).order('created_at', { ascending: false })));
  return rows.map(sessionToApp);
}

export async function listSessionsForHalaqa(halaqaId) {
  const rows = await cachedRead(`sessions.h.${halaqaId}`, async () => check(await (await db()).from('sessions').select(SESSION_SELECT).eq('halaqa_id', halaqaId)));
  return rows.map(sessionToApp);
}

export async function saveSession(s) {
  const user = await currentUser();
  const n = s.next || {};
  const id = crypto.randomUUID(); // made on the phone, so a retry can never duplicate it
  const session = {
    id, student_id: s.studentId, halaqa_id: s.halaqaId, teacher_id: user?.id, date: s.date, akhlaq: s.akhlaq,
    next_surah: n.surah ?? null, next_from: n.fromAyah ?? null, next_to: n.toAyah ?? null,
    next_lesson: n.lesson ?? null, next_page: n.page ?? null, notes: s.notes || null, source: s.source,
    kind: s.kind === 'test' ? 'test' : 'lesson', test_title: s.testTitle || null,
  };
  const parts = (s.parts || []).map((p) => ({
    id: crypto.randomUUID(), session_id: id, part: p.part, surah: p.surah ?? null, from_ayah: p.fromAyah ?? null, to_ayah: p.toAyah ?? null,
    lesson: p.lesson ?? null, page: p.page ?? null, topic: p.topic ?? null,
    score: p.score == null ? null : Math.max(0, Math.min(100, p.score)),
    mistakes_hifz: p.mistakesHifz ?? null, mistakes_tajweed: p.mistakesTajweed ?? null,
  }));
  const online = await sendOrQueue({ kind: 'session', session, parts, record: { ...s, parts: s.parts || [] } });
  return { ...s, id, queued: !online };
}

export async function deleteSession(id) {
  check(await (await db()).from('sessions').delete().eq('id', id));
}

// ---------- Attendance ----------

export async function listAttendance(halaqaId, date) {
  const students = await listStudents(halaqaId);
  if (!students.length) return {};
  const rows = await cachedRead(`att.${halaqaId}.${date}`, async () => check(await (await db())
    .from('attendance').select('student_id, status').eq('date', date).in('student_id', students.map((x) => x.id))));
  const map = Object.fromEntries(rows.map((r) => [r.student_id, r.status]));
  // Marks still waiting offline count too.
  for (const it of readOutbox()) if (it.kind === 'attendance' && it.row.date === date) map[it.row.student_id] = it.row.status;
  return map;
}

export async function setAttendance(studentId, date, status) {
  const online = await sendOrQueue({ kind: 'attendance', row: { student_id: studentId, date, status } });
  return { queued: !online };
}

export async function clearAttendance(studentId, date) {
  // Only removes the mark the teacher tapped by mistake for that one day.
  check(await (await db()).from('attendance').delete().eq('student_id', studentId).eq('date', date));
}

export async function listAttendanceForStudent(studentId) {
  return cachedRead(`att.s.${studentId}`, async () => check(await (await db())
    .from('attendance').select('date, status').eq('student_id', studentId).order('date', { ascending: false })));
}

export async function listAttendanceForHalaqa(halaqaId, fromDate) {
  const students = await listStudents(halaqaId);
  if (!students.length) return [];
  const rows = await cachedRead(`att.h.${halaqaId}.${fromDate}`, async () => check(await (await db())
    .from('attendance').select('student_id, date, status').gte('date', fromDate).in('student_id', students.map((x) => x.id))));
  return rows.map((r) => ({ studentId: r.student_id, date: r.date, status: r.status }));
}

// ---------- "I have seen it" from parents ----------

// New secret link for a parent. The old link stops working, and phones that turned on
// notifications with it stop getting them. Returns the new token.
export async function resetParentLink(studentId) {
  return check(await (await db()).rpc('reset_parent_link', { sid: studentId }));
}

// ---------- Parent accounts (Google) ----------
// A parent who has the link can tie their Google account to the child. Then the child shows up
// whenever they open the app, and the teacher may close the link so only linked parents get in.

export async function linkParent(token) {
  return check(await (await db()).rpc('link_parent', { token }));
}

export async function myChildren() {
  const rows = check(await (await db()).rpc('my_children')) || [];
  return rows.map((r) => ({ token: r.token, name: r.name, nameAr: r.name_ar || '', halaqa: r.halaqa, halaqaAr: r.halaqa_ar || '' }));
}

export async function studentGuardians(studentId) {
  return check(await (await db()).rpc('student_guardians', { sid: studentId })) || [];
}

export async function unlinkParent(studentId, parentId) {
  return check(await (await db()).rpc('unlink_parent', { sid: studentId, pid: parentId }));
}

export async function setLinkClosed(studentId, closed) {
  const rows = check(await (await db()).from('students').update({ link_closed: Boolean(closed) }).eq('id', studentId).select());
  if (!rows.length) throw new Error('Not allowed');
  return studentToApp(rows[0]);
}

export async function parentAck(token) {
  return check(await (await db()).rpc('parent_ack', { token }));
}

// Latest confirmation per student: { studentId: '2026-12-13T...' }
export async function lastSeen(studentIds) {
  if (!studentIds.length) return {};
  const rows = await cachedRead(`seen.${studentIds.join(',').slice(0, 80)}`, async () => check(await (await db())
    .from('parent_seen').select('student_id, seen_at').in('student_id', studentIds).order('seen_at', { ascending: false })));
  const map = {};
  for (const r of rows) if (!map[r.student_id]) map[r.student_id] = r.seen_at;
  return map;
}

// ---------- Notifications on parents' phones ----------

// Turn notifications on for this phone (parents, no account needed).
export async function pushSubscribe(token, lang) {
  const c = await db();
  const { data, error } = await c.functions.invoke('notify', { method: 'GET' });
  if (error) throw new Error(error.message);
  const reg = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(data.publicKey.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const j = sub.toJSON();
  check(await c.rpc('push_subscribe', { token, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, lang }));
  return true;
}

// Teacher side: send a notification to a student's parents (if they turned them on).
// messages = { en: {title, body}, ar: {title, body} }. Never blocks the teacher's work.
export async function notifyParent(studentId, messages, url) {
  try {
    const { data, error } = await (await db()).functions.invoke('notify', { body: { studentId, messages, url } });
    if (error) console.warn('notify failed', error.message);
    return data?.sent || 0;
  } catch (e) {
    console.warn('notify failed', e);
    return 0;
  }
}

// ---------- Parents (no account) ----------

export async function getParentView(token) {
  const c = await db();
  const data = check(await c.rpc('parent_view', { token }));
  if (!data) return null;
  // Weekly awards are worked out by the database (parents cannot see other students).
  const { todayISO } = await import('./util.js');
  const awards = check(await c.rpc('parent_awards', { token, today: todayISO() })) || [];
  return {
    student: { name: data.student.name, nameAr: data.student.name_ar || '', parentLang: data.student.parent_lang },
    halaqa: { id: data.halaqa.id, name: data.halaqa.name, nameAr: data.halaqa.name_ar || '', program: data.halaqa.program, qaidaLessons: data.halaqa.qaida_lessons || 17, qaidaStart: data.halaqa.qaida_start || 1, parts: data.halaqa.parts || ['main'] },
    teachers: data.teachers || [],
    school: data.school?.name || '',
    sessions: (data.sessions || []).map(sessionToApp),
    attendance: data.attendance || [],
    awards,
    linkClosed: Boolean(data.link_closed),
  };
}
