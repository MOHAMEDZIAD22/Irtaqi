// Tests for the voice parser. Run: node tools/test-parser.mjs
import { parseTranscript, wordsToDigits, normalize } from '../js/parser.js';
import assert from 'node:assert/strict';

const students = [{ id: 'a', name: 'Ahmad', nameAr: 'أحمد' }, { id: 'y', name: 'Yusuf' }, { id: 'm', name: 'محمد' }, { id: 'b', name: 'Bilal', nameAr: 'بلال' }];
const hifz3 = { program: 'hifz', parts: ['new', 'near', 'far'] };
const hifz1 = { program: 'hifz', parts: ['new'] };
const qaida = { program: 'qaida', parts: ['main'] };

const cases = [
  ['English, three parts',
    'Ahmad new Al-Mulk 1 to 15 90 percent near review Al-Qalam 95 percent far review An-Naba 88 percent akhlaq 10 next time Al-Mulk 16 to 30',
    hifz3,
    { studentId: 'a', akhlaq: 10,
      parts: { new: { surah: 67, fromAyah: 1, toAyah: 15, score: 90 }, near: { surah: 68, score: 95 }, far: { surah: 78, score: 88 } },
      next: { surah: 67, fromAyah: 16, toAyah: 30 } }],
  ['Number words',
    'Yusuf recited Mulk from one to fifteen ninety five percent behavior nine out of 10',
    hifz1,
    { studentId: 'y', akhlaq: 9, parts: { new: { surah: 67, fromAyah: 1, toAyah: 15, score: 95 } } }],
  ['Arabic',
    'محمد سمع اليوم سورة الملك من 1 الى 15 تسعين بالمية الاخلاق عشرة المرة الجاية القلم من 1 ل 20',
    hifz1,
    { studentId: 'm', akhlaq: 10, parts: { new: { surah: 67, fromAyah: 1, toAyah: 15, score: 90 } }, next: { surah: 68, fromAyah: 1, toAyah: 20 } }],
  ['Arabic number words with و',
    'محمد الملك من واحد الى عشرة خمسة وتسعين بالمية',
    hifz1,
    { studentId: 'm', parts: { new: { surah: 67, fromAyah: 1, toAyah: 10, score: 95 } } }],
  ['Mistakes',
    'Ahmad Al-Mulk 1 to 10 80 percent 2 mistakes 3 tajweed mistakes',
    hifz1,
    { studentId: 'a', parts: { new: { surah: 67, fromAyah: 1, toAyah: 10, score: 80, mistakesHifz: 2, mistakesTajweed: 3 } } }],
  ['Noorani Qaida',
    'Yusuf lesson 4 page 12 85 percent next time lesson 5',
    qaida,
    { studentId: 'y', parts: { main: { lesson: 4, page: 12, score: 85 } }, next: { lesson: 5 } }],
  ['Arabic digits',
    'أحمد الملك ١ الى ١٥ ٩٠٪',
    hifz1,
    { parts: { new: { surah: 67, fromAyah: 1, toAyah: 15, score: 90 } } }],
  ['Impossible ayah kept (the form check then shows a clear error)',
    'Ahmad Al-Fatiha 1 to 50',
    hifz1,
    { studentId: 'a', parts: { new: { surah: 1, fromAyah: 1, toAyah: 50 } } }],
  // Review of Dec 2026: Arabic names, hundreds, common surah names, two students.
  ['Arabic name of a student',
    'أحمد الملك من ١ إلى ١٥ تسعين بالمية',
    hifz1,
    { studentId: 'a', parts: { new: { surah: 67, fromAyah: 1, toAyah: 15, score: 90 } } }],
  ['Hundreds in Arabic (Al-Baqarah)',
    'بلال حفظ جديد البقرة من مئتين وخمسة وخمسين إلى مئتين وسبعة وخمسين',
    hifz3,
    { studentId: 'b', parts: { new: { surah: 2, fromAyah: 255, toAyah: 257 } } }],
  ['Hundreds in English',
    'Ahmad Al-Baqarah from two hundred fifty five to two hundred and fifty seven',
    hifz1,
    { studentId: 'a', parts: { new: { surah: 2, fromAyah: 255, toAyah: 257 } } }],
  ['Tabarak and Yaseen',
    'Bilal Yaseen 1 to 12',
    hifz1,
    { studentId: 'b', parts: { new: { surah: 36, fromAyah: 1, toAyah: 12 } } }],
  ['Amma',
    'بلال عم من 1 الى 20',
    hifz1,
    { studentId: 'b', parts: { new: { surah: 78, fromAyah: 1, toAyah: 20 } } }],
  ['"عم" as a verb does not beat the real surah',
    'بلال عم يحفظ تبارك من 1 الى 10',
    hifz1,
    { studentId: 'b', parts: { new: { surah: 67, fromAyah: 1, toAyah: 10 } } }],
  ['Two students: do not guess',
    'أحمد وبلال الملك من 1 الى 5',
    hifz1,
    { studentId: null, manyStudents: ['a', 'b'] }],
];
assert.equal(wordsToDigits(normalize('مية وعشرين')), '120');
assert.equal(wordsToDigits(normalize('ثلاثمية')), '300');

let failed = 0;
for (const [name, text, halaqa, expected] of cases) {
  const got = parseTranscript(text, { halaqa, students });
  try {
    for (const [k, v] of Object.entries(expected)) assert.deepEqual(got[k], v, k);
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}\n     ${e.message.split('\n')[0]}\n     got: ${JSON.stringify(got)}`);
  }
}
assert.equal(wordsToDigits(normalize('ninety five')), '95');
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nparser OK');
