// The "store" is the only place that reads and writes data.
// Today it uses localStorage (demo mode). Later we add a Supabase version with the
// SAME function names, so the rest of the app does not need to change.
// All functions are async (they return Promises) because Supabase calls are async.

import { newId, newToken, todayISO, dateToISO } from './util.js';

const KEY = 'irtaqi.data.v1';

function emptyData() {
  return { version: 1, halaqat: [], students: [], sessions: [], attendance: [], parentSeen: [] };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyData();
    const data = JSON.parse(raw);
    // Guard (lesson 2): never trust saved data to have every list.
    return { ...emptyData(), ...data };
  } catch {
    return emptyData();
  }
}

function persist(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
}

// ---------- Halaqat ----------

export async function listHalaqat() {
  return load().halaqat;
}

export async function getHalaqa(id) {
  return load().halaqat.find((h) => h.id === id) || null;
}

// program: 'hifz' | 'tajweed' | 'qaida'
// parts: which recitation parts this teacher uses, e.g. ['new', 'near', 'far']
export async function saveHalaqa(halaqa) {
  const data = load();
  const parts = halaqa.program === 'hifz' && halaqa.parts?.length ? halaqa.parts : ['main'];
  if (halaqa.id) {
    const i = data.halaqat.findIndex((h) => h.id === halaqa.id);
    if (i >= 0) data.halaqat[i] = { ...data.halaqat[i], ...halaqa, parts };
  } else {
    halaqa = { ...halaqa, parts, id: newId(), createdAt: Date.now() };
    data.halaqat.push(halaqa);
  }
  persist(data);
  return halaqa;
}

export async function deleteHalaqa(id) {
  const data = load();
  const studentIds = new Set(data.students.filter((s) => s.halaqaId === id).map((s) => s.id));
  data.halaqat = data.halaqat.filter((h) => h.id !== id);
  data.students = data.students.filter((s) => s.halaqaId !== id);
  data.sessions = data.sessions.filter((s) => !studentIds.has(s.studentId));
  persist(data);
}

// ---------- Students ----------

export async function listStudents(halaqaId) {
  return load().students.filter((s) => s.halaqaId === halaqaId);
}

export async function getStudent(id) {
  return load().students.find((s) => s.id === id) || null;
}

export async function getStudentByToken(token) {
  return load().students.find((s) => s.parentToken === token) || null;
}

export async function saveStudent(student) {
  const data = load();
  if (student.id) {
    const i = data.students.findIndex((s) => s.id === student.id);
    if (i >= 0) data.students[i] = { ...data.students[i], ...student };
  } else {
    student = { parentLang: 'en', ...student, id: newId(), parentToken: newToken(), createdAt: Date.now() };
    data.students.push(student);
  }
  persist(data);
  return student;
}

// Move a student to another halaqa. Their sessions are NOT changed, so the full
// history stays with them (each old session still remembers where it happened).
export async function moveStudent(id, halaqaId) {
  const data = load();
  const st = data.students.find((s) => s.id === id);
  if (st) st.halaqaId = halaqaId;
  persist(data);
}

export async function deleteStudent(id) {
  const data = load();
  data.students = data.students.filter((s) => s.id !== id);
  data.sessions = data.sessions.filter((s) => s.studentId !== id);
  persist(data);
}

// ---------- Sessions (one per student per recitation) ----------

export async function listSessionsForStudent(studentId) {
  return load()
    .sessions.filter((s) => s.studentId === studentId)
    .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
}

export async function listSessionsForHalaqa(halaqaId) {
  return load().sessions.filter((s) => s.halaqaId === halaqaId);
}

export async function saveSession(session) {
  const data = load();
  if (session.id) {
    const i = data.sessions.findIndex((s) => s.id === session.id);
    if (i >= 0) data.sessions[i] = { ...data.sessions[i], ...session };
  } else {
    session = { ...session, id: newId(), createdAt: String(Date.now()) };
    data.sessions.push(session);
  }
  persist(data);
  return session;
}

export async function deleteSession(id) {
  const data = load();
  data.sessions = data.sessions.filter((s) => s.id !== id);
  persist(data);
}

// ---------- Attendance ----------

export async function listAttendance(halaqaId, date) {
  const data = load();
  const ids = new Set(data.students.filter((s) => s.halaqaId === halaqaId).map((s) => s.id));
  return Object.fromEntries(data.attendance.filter((a) => a.date === date && ids.has(a.studentId)).map((a) => [a.studentId, a.status]));
}

export async function setAttendance(studentId, date, status) {
  const data = load();
  const row = data.attendance.find((a) => a.studentId === studentId && a.date === date);
  if (row) row.status = status; else data.attendance.push({ studentId, date, status });
  persist(data);
  return { queued: false };
}

export async function clearAttendance(studentId, date) {
  const data = load();
  data.attendance = data.attendance.filter((a) => !(a.studentId === studentId && a.date === date));
  persist(data);
}

export async function listAttendanceForStudent(studentId) {
  return load().attendance.filter((a) => a.studentId === studentId).sort((a, b) => b.date.localeCompare(a.date))
    .map(({ date, status }) => ({ date, status }));
}

export async function listAttendanceForHalaqa(halaqaId, fromDate) {
  const data = load();
  const ids = new Set(data.students.filter((s) => s.halaqaId === halaqaId).map((s) => s.id));
  return data.attendance.filter((a) => ids.has(a.studentId) && a.date >= fromDate);
}

export async function resetParentLink(studentId) {
  const data = load();
  const st = data.students.find((s) => s.id === studentId);
  if (!st) throw new Error('errGeneric');
  st.parentToken = newToken();
  persist(data);
  return st.parentToken;
}

export async function parentAck(token) {
  const data = load();
  const st = data.students.find((s) => s.parentToken === token);
  if (!st) return null;
  const at = new Date().toISOString();
  data.parentSeen.push({ studentId: st.id, seenAt: at });
  persist(data);
  return at;
}

export async function lastSeen(studentIds) {
  const map = {};
  for (const r of [...load().parentSeen].sort((a, b) => b.seenAt.localeCompare(a.seenAt))) {
    if (studentIds.includes(r.studentId) && !map[r.studentId]) map[r.studentId] = r.seenAt;
  }
  return map;
}

export async function pushSubscribe() { throw new Error('demo'); }
export async function notifyParent() { return 0; }

export const pendingCount = () => 0;
export async function flushOutbox() { return 0; }

// ---------- Backup ----------

export async function exportAll() {
  return JSON.stringify(load(), null, 2);
}

export async function importAll(json) {
  const data = JSON.parse(json);
  if (!Array.isArray(data.halaqat) || !Array.isArray(data.students) || !Array.isArray(data.sessions)) {
    throw new Error('Not an Irtaqi backup file');
  }
  persist({ ...emptyData(), ...data });
}

export async function resetAll() {
  localStorage.removeItem(KEY);
}

// ---------- Sample data, so you can see the leaderboard right away ----------

export async function loadSample() {
  const data = load();
  data.attendance ||= [];
  const h = { id: newId(), name: 'Halaqa Al-Fajr', nameAr: 'حلقة الفجر', program: 'hifz', parts: ['new', 'near', 'far'], createdAt: Date.now() };
  const q = { id: newId(), name: 'Noorani Kids', nameAr: 'القاعدة النورانية للصغار', program: 'qaida', parts: ['main'], qaidaLessons: 17, createdAt: Date.now() };
  data.halaqat.push(h, q);

  const names = ['Ahmad', 'Yusuf', 'Omar', 'Bilal'];
  const arabic = { Ahmad: 'أحمد', Yusuf: 'يوسف', Omar: 'عمر', Bilal: 'بلال' };
  const students = names.map((name, i) => ({
    id: newId(), name, nameAr: arabic[name], halaqaId: h.id, parentToken: newToken(), parentLang: i % 2 ? 'ar' : 'en', createdAt: Date.now(),
  }));
  const kids = ['Maryam', 'Zaid'].map((name) => ({
    id: newId(), name, halaqaId: q.id, parentToken: newToken(), parentLang: 'en', createdAt: Date.now(),
  }));
  data.students.push(...students, ...kids);

  // 21 days of sessions. Bilal starts weak and improves, so he wins "Most improved".
  const base = { Ahmad: 92, Yusuf: 80, Omar: 70, Bilal: 55 };
  const today = new Date();
  for (let back = 20; back >= 0; back--) {
    if (back % 2 === 1) continue; // sessions every other day
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
    const date = dateToISO(d);
    students.forEach((s, i) => {
      const growth = s.name === 'Bilal' ? (20 - back) * 1.6 : 0;
      const score = Math.min(100, Math.round(base[s.name] + growth + ((back * 7 + i * 3) % 6)));
      const ayah = Math.min(25, 1 + ((20 - back) / 2) * 3);
      data.sessions.push({
        id: newId(), studentId: s.id, halaqaId: h.id, date, createdAt: String(d.getTime() + i),
        akhlaq: [10, 8, 9, 9][i], notes: '', source: 'text',
        kind: back % 6 === 0 ? 'test' : 'lesson', testTitle: back % 6 === 0 ? 'Weekly test' : '',
        parts: [
          { part: 'new', surah: 67, fromAyah: ayah, toAyah: Math.min(30, ayah + 2), score, mistakesHifz: Math.max(0, Math.round((100 - score) / 10)), mistakesTajweed: i % 3 },
          { part: 'near', surah: 68, fromAyah: 1, toAyah: 20, score: Math.min(100, score + 3), mistakesHifz: 1, mistakesTajweed: 0 },
          { part: 'far', surah: 78, fromAyah: 1, toAyah: 40, score: Math.min(100, score + 5), mistakesHifz: 0, mistakesTajweed: 1 },
        ],
        next: { surah: 67, fromAyah: Math.min(30, ayah + 3), toAyah: Math.min(30, ayah + 5) },
      });
    });
    kids.forEach((s, i) => {
      data.sessions.push({
        id: newId(), studentId: s.id, halaqaId: q.id, date, createdAt: String(d.getTime() + 10 + i),
        akhlaq: 9 + i, notes: '', source: 'text',
        parts: [{ part: 'main', lesson: 3 + Math.floor((20 - back) / 4), page: 6 + (20 - back), score: 78 + i * 6 + ((back + i) % 5) }],
        next: { lesson: 3 + Math.floor((22 - back) / 4), page: 7 + (20 - back) },
      });
    });
  }
  // Ahmad already knows Juz Amma (recited 25 days ago): shows a completed juz,
  // its certificate, and the "needs review" reminder.
  const ahmad = students[0];
  const old = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 25);
  const { SURAHS } = await import('./surahs.js');
  data.sessions.push({
    id: newId(), studentId: ahmad.id, halaqaId: h.id, date: dateToISO(old), createdAt: String(old.getTime()),
    akhlaq: 10, notes: '', source: 'text', kind: 'test', testTitle: 'Juz Amma test',
    parts: SURAHS.filter(([n]) => n >= 78).map(([n, , , c]) => ({ part: 'far', surah: n, fromAyah: 1, toAyah: c, score: 95 })),
  });
  // Attendance for the last 7 days (Omar missed two days).
  for (let back = 0; back < 7; back++) {
    const d = dateToISO(new Date(today.getFullYear(), today.getMonth(), today.getDate() - back));
    students.forEach((st) => data.attendance.push({ studentId: st.id, date: d, status: st.name === 'Omar' && back % 3 === 1 ? (back === 4 ? 'excused' : 'absent') : 'present' }));
  }
  persist(data);
}

export { todayISO };

// Everything the parent page needs, in one call (same shape as store-remote.js).
export async function getParentView(token) {
  const student = await getStudentByToken(token);
  if (!student) return null;
  const halaqa = await getHalaqa(student.halaqaId);
  if (!halaqa) return null;
  const sessions = await listSessionsForStudent(student.id);
  const { leaderboard } = await import('./stats.js');
  const board = leaderboard(await listStudents(halaqa.id), await listSessionsForHalaqa(halaqa.id), 'week', todayISO());
  const awards = [['bestOverall', board.overall], ['bestRecitation', board.recitation], ['bestAkhlaq', board.akhlaq], ['mostImproved', board.improved]]
    .filter(([, row]) => row && row.student.id === student.id).map(([k]) => k);
  return { student, halaqa, school: '', sessions, awards, attendance: await listAttendanceForStudent(student.id) };
}

// The demo saves straight to this phone, so nothing is ever stuck.
export const stuckItems = () => [];
export function removeStuck() {}

// Parent accounts need the online version (Google sign-in). The demo shows the link only.
export async function setLinkClosed() { throw new Error('errDemoOnly'); }
export async function studentGuardians() { return []; }
export async function unlinkParent() { return false; }
