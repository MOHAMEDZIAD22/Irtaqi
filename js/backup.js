// "Download backup (Excel)": every halaqa, student, recitation and attendance mark of
// the school in one .xlsx file, so the owner can keep a copy (for example in Google Drive).
// Nothing is changed or removed: this only reads.
//
// The Excel library is loaded only when the button is pressed (it is large).

import * as store from './store.js';
import { SURAHS } from './surahs.js';
import { todayISO } from './util.js';
import { sessionScore } from './stats.js';

const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm';

function surah(n, lang) {
  const s = SURAHS[n - 1];
  return s ? `${n}. ${lang === 'ar' ? s[2] : s[1]}` : '';
}

// Column titles in the teacher's language.
const HEAD = {
  en: {
    halaqat: 'Halaqat', students: 'Students', recitations: 'Recitations', attendance: 'Attendance',
    halaqa: 'Halaqa', nameAr: 'Arabic name', program: 'Program', parts: 'Parts', student: 'Student', name: 'Name',
    parentLang: 'Parent language', parentLink: 'Parent link', date: 'Date', type: 'Type', part: 'Part', surah: 'Surah',
    from: 'From ayah', to: 'To ayah', lesson: 'Lesson', page: 'Page', topic: 'Topic', score: 'Score %',
    mHifz: 'Hifz mistakes', mTajweed: 'Tajweed mistakes', akhlaq: 'Akhlaq /10', next: 'Next time', notes: 'Notes',
    status: 'Status', test: 'Test', lessonType: 'Lesson', sessionScore: 'Session average %',
  },
  ar: {
    halaqat: 'الحلقات', students: 'الطلاب', recitations: 'التسميع', attendance: 'الحضور',
    halaqa: 'الحلقة', nameAr: 'الاسم بالعربي', program: 'البرنامج', parts: 'الأقسام', student: 'الطالب', name: 'الاسم',
    parentLang: 'لغة ولي الأمر', parentLink: 'رابط ولي الأمر', date: 'التاريخ', type: 'النوع', part: 'القسم', surah: 'السورة',
    from: 'من آية', to: 'إلى آية', lesson: 'الدرس', page: 'الصفحة', topic: 'الموضوع', score: 'النسبة %',
    mHifz: 'أخطاء الحفظ', mTajweed: 'أخطاء التجويد', akhlaq: 'الأخلاق /10', next: 'المرة القادمة', notes: 'ملاحظات',
    status: 'الحالة', test: 'اختبار', lessonType: 'درس', sessionScore: 'معدّل الجلسة %',
  },
};

export async function downloadBackup({ lang, schoolName, parentUrlOf, labels }) {
  const H = HEAD[lang] || HEAD.en;
  const XLSX = await import(XLSX_URL);
  const halaqat = await store.listHalaqat();

  const halaqaRows = [];
  const studentRows = [];
  const recitationRows = [];
  const attendanceRows = [];

  for (const h of halaqat) {
    halaqaRows.push({
      [H.halaqa]: h.name, [H.nameAr]: h.nameAr || '', [H.program]: labels.program(h.program),
      [H.parts]: (h.parts || []).map(labels.part).join(', '),
    });
    const students = await store.listStudents(h.id);
    const byId = new Map(students.map((s) => [s.id, s]));
    for (const s of students) {
      studentRows.push({
        [H.halaqa]: h.name, [H.name]: s.name, [H.nameAr]: s.nameAr || '',
        [H.parentLang]: s.parentLang === 'ar' ? 'العربية' : 'English', [H.parentLink]: parentUrlOf(s),
      });
    }
    const sessions = (await store.listSessionsForHalaqa(h.id)).sort((a, b) => a.date.localeCompare(b.date));
    for (const s of sessions) {
      const st = byId.get(s.studentId);
      const next = s.next ? [s.next.surah ? surah(s.next.surah, lang) : '', s.next.fromAyah ?? '', s.next.toAyah != null ? `- ${s.next.toAyah}` : '',
        s.next.lesson != null ? `${H.lesson} ${s.next.lesson}` : '', s.next.page != null ? `${H.page} ${s.next.page}` : ''].filter((x) => x !== '').join(' ') : '';
      const avg = sessionScore(s);
      const parts = s.parts?.length ? s.parts : [{}];
      for (const p of parts) {
        recitationRows.push({
          [H.date]: s.date, [H.halaqa]: h.name, [H.student]: st ? st.name : s.studentId,
          [H.type]: s.kind === 'test' ? `${H.test}: ${s.testTitle || ''}` : H.lessonType,
          [H.part]: p.part ? labels.part(p.part) : '', [H.surah]: p.surah ? surah(p.surah, lang) : '',
          [H.from]: p.fromAyah ?? '', [H.to]: p.toAyah ?? '', [H.lesson]: p.lesson ?? '', [H.page]: p.page ?? '',
          [H.topic]: p.topic || '', [H.score]: p.score ?? '', [H.mHifz]: p.mistakesHifz ?? '', [H.mTajweed]: p.mistakesTajweed ?? '',
          [H.sessionScore]: avg == null ? '' : Math.round(avg * 10) / 10,
          [H.akhlaq]: s.akhlaq ?? '', [H.next]: next, [H.notes]: s.notes || '',
        });
      }
    }
    const att = await store.listAttendanceForHalaqa(h.id, '1900-01-01');
    for (const a of att.sort((x, y) => String(x.date).localeCompare(String(y.date)))) {
      const st = byId.get(a.studentId);
      attendanceRows.push({ [H.date]: String(a.date), [H.halaqa]: h.name, [H.student]: st ? st.name : a.studentId, [H.status]: labels.att(a.status) });
    }
  }

  const wb = XLSX.utils.book_new();
  const add = (rows, title) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ '': '' }]);
    if (lang === 'ar') ws['!views'] = [{ RTL: true }];
    // Reasonable column widths.
    const keys = Object.keys(rows[0] || {});
    ws['!cols'] = keys.map((k) => ({ wch: Math.min(40, Math.max(10, k.length + 2, ...rows.slice(0, 200).map((r) => String(r[k] ?? '').length + 1))) }));
    XLSX.utils.book_append_sheet(wb, ws, title.slice(0, 31));
  };
  add(recitationRows, H.recitations);
  add(attendanceRows, H.attendance);
  add(studentRows, H.students);
  add(halaqaRows, H.halaqat);
  if (lang === 'ar') wb.Workbook = { Views: [{ RTL: true }] };

  const safe = (schoolName || 'Irtaqi').replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '-') || 'Irtaqi';
  XLSX.writeFile(wb, `Irtaqi-backup-${safe}-${todayISO()}.xlsx`);
  return { recitations: recitationRows.length, students: studentRows.length, attendance: attendanceRows.length };
}
