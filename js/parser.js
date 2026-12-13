// Turns what the teacher SAID into form fields.
//
// Example input:  "Ahmad new Al-Mulk 1 to 15 90 percent near review Al-Qalam 95 percent
//                  akhlaq 10 next time Al-Mulk 16 to 30"
// Example output: { studentId, akhlaq: 10, parts: { new: {...}, near: {...} }, next: {...} }
//
// This is a simple rule-based parser for demo mode. It will not understand everything,
// which is why the teacher always checks the form before saving.
// The online version sends the text to an AI model instead (see supabase/functions).

import { SURAHS } from './surahs.js';
import { toWesternDigits } from './util.js';

// ---------- 1. Normalize text so different spellings look the same ----------

export function normalize(text) {
  return toWesternDigits(text)
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, '') // Arabic diacritics (tashkeel) and tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/['’`ʿʾ]/g, '')
    .replace(/[,.;:!?،؛()"]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/%/g, ' % ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------- 2. Number words -> digits ("ninety five" -> 95, "خمسه وتسعين" -> 95) ----------

const NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
  'واحد': 1, 'واحده': 1, 'اثنين': 2, 'اتنين': 2, 'اثنان': 2, 'ثلاث': 3, 'ثلاثه': 3, 'تلات': 3,
  'تلاته': 3, 'اربع': 4, 'اربعه': 4, 'خمس': 5, 'خمسه': 5, 'ست': 6, 'سته': 6, 'سبع': 7,
  'سبعه': 7, 'ثمان': 8, 'ثماني': 8, 'ثمانيه': 8, 'تمان': 8, 'تمانيه': 8, 'تسع': 9, 'تسعه': 9,
  'عشر': 10, 'عشره': 10, 'عشرين': 20, 'عشرون': 20, 'ثلاثين': 30, 'تلاتين': 30, 'اربعين': 40,
  'خمسين': 50, 'ستين': 60, 'سبعين': 70, 'ثمانين': 80, 'تمانين': 80, 'تسعين': 90,
  'ميه': 100, 'مايه': 100, 'مئه': 100, 'مية': 100, 'مائه': 100,
  'مئتين': 200, 'مئتان': 200, 'ميتين': 200, 'متين': 200, 'مايتين': 200, 'مائتين': 200, 'مائتان': 200,
};
// 300 to 900 written as one word: "ثلاثمئه", "تلتميه", "خمسمايه" ...
for (const [stem, v] of [[['ثلاث', 'ثلاثه', 'تلت', 'تلات', 'تلاث'], 3], [['اربع', 'ربع'], 4], [['خمس'], 5], [['ست'], 6],
  [['سبع'], 7], [['ثمان', 'ثمن', 'تمن', 'تمان'], 8], [['تسع'], 9]]) {
  for (const st of stem) for (const h of ['مئه', 'ميه', 'مايه', 'مائه']) NUMBER_WORDS[st + h] = v * 100;
}

function wordValue(token) {
  if (token in NUMBER_WORDS) return NUMBER_WORDS[token];
  // Arabic "و" (and) glued to a number: "وتسعين" -> 90
  if (token.startsWith('و') && token.slice(1) in NUMBER_WORDS) return NUMBER_WORDS[token.slice(1)];
  return null;
}

export function wordsToDigits(text) {
  const out = []; // items: { n: number, word: boolean } or plain strings
  for (const token of text.split(' ')) {
    if (token === 'and' || token === 'و') {
      // keep "and" only when it is not between two numbers (checked below)
      out.push(token);
      continue;
    }
    const isDigit = /^\d+$/.test(token);
    const value = isDigit ? Number(token) : wordValue(token);
    if (value == null) { out.push(token); continue; }

    // Look back past a joining "and"/"و" to the previous number.
    let j = out.length - 1;
    if (j >= 0 && (out[j] === 'and' || out[j] === 'و') && typeof out[j - 1] === 'object') j -= 1;
    const prev = out[j];
    if (typeof prev === 'object' && (prev.word || !isDigit)) {
      const p = prev.n;
      const tens = (x) => x >= 20 && x < 100 && x % 10 === 0;
      const lo = p % 100; // what comes after the hundreds: 255 -> 55
      const join = () => { out.length = j; out.push({ n: p + value, word: true }); }; // drops the "and" too
      // Under 100: "ninety five", "خمسه وتسعين"
      if (p < 100 && ((tens(p) && value < 10) || (p < 10 && tens(value)))) { join(); continue; }
      // "two hundred": 2 x 100
      if (p < 10 && value === 100) { out.length = j; out.push({ n: p * 100, word: true }); continue; }
      // After hundreds: "مئتين وخمسه وخمسين" = 200 + 5 + 50, "two hundred fifty five" = 200 + 50 + 5
      if (p >= 100 && p < 1000 && value < 100 && (
        (lo === 0) || (lo > 0 && lo < 10 && tens(value)) || (tens(lo) && value < 10))) { join(); continue; }
    }
    out.push({ n: value, word: !isDigit });
  }
  return out.map((x) => (typeof x === 'object' ? String(x.n) : x)).join(' ');
}

// ---------- 3. Surah names ----------

const RISKY = new Set(['sad', 'nas', 'fil']); // common English words; need the full "al-/surat" form

const ALIASES = [
  ['تبارك', 67], ['tabarak', 67], ['tabaarak', 67],
  ['عم', 78, true], ['عم يتساءلون', 78], ['amma', 78, true],
  ['يس', 36], ['ياسين', 36], ['يسن', 36], ['yaseen', 36], ['yasin', 36], ['ya sin', 36], ['yaa seen', 36],
  ['قد سمع', 58], ['الم نشرح', 94], ['الانشراح', 94], ['سبح', 87, true], ['الدهر', 76], ['هل اتي', 76],
  ['بني اسرائيل', 17], ['الملائكه', 35], ['المؤمن', 40], ['حم السجده', 41], ['السجده', 32], ['التنزيل', 32],
  ['اقرا', 96, true], ['اقرا باسم ربك', 96], ['القتال', 47], ['الكافرين', 109],
];

function buildSurahIndex() {
  const list = [];
  for (const [num, en, ar] of SURAHS) {
    const variants = new Set();
    const e = normalize(en); // "al mulk"
    variants.add(e);
    variants.add(e.replace(/ /g, '')); // "almulk"
    const stripped = e.replace(/^(al|an|at|ar|as|ash|ad|adh|az|aal)\s/, '');
    if (stripped.length >= 3 && !RISKY.has(stripped)) variants.add(stripped); // "mulk"
    const a = normalize(ar); // "الملك"
    if (a.length >= 2) variants.add(a);
    const aStripped = a.replace(/^ال/, '');
    if (aStripped.length >= 3) variants.add(aStripped); // "ملك"
    // "Al-Fatihah" is often said or written "Al-Fatiha": add the form without the last h.
    for (const v of [...variants]) if (/[a-z]ah$/.test(v)) variants.add(v.slice(0, -1));
    for (const v of variants) list.push({ v, num });
  }
  // Names teachers often use instead of the official one. "weak" ones are also everyday words
  // ("عم" is also "is doing" in Levantine), so they only count when no other surah is said.
  for (const [v, num, weak] of ALIASES) list.push({ v: normalize(v), num, weak: Boolean(weak) });
  // Longest first, so "al imran" wins over "imran", and "an naba" over "naba".
  return list.sort((x, y) => y.v.length - x.v.length);
}

let SURAH_INDEX = null;

export function findSurah(text) {
  SURAH_INDEX ||= buildSurahIndex();
  const padded = ` ${text} `;
  let best = null;
  let weakBest = null;
  for (const { v, num, weak } of SURAH_INDEX) {
    const at = padded.indexOf(` ${v} `);
    if (at < 0) continue;
    const cur = weak ? weakBest : best;
    if (cur === null || at < cur.at || (at === cur.at && v.length > cur.len)) {
      if (weak) weakBest = { at, num, len: v.length, v }; else best = { at, num, len: v.length, v };
    }
  }
  return best || weakBest;
}

export function surahAyahCount(num) {
  return SURAHS[num - 1]?.[3] ?? 0;
}

// ---------- 4. Split the sentence into parts (new / near / far / next) ----------

const KEYWORDS = [
  { part: 'next', words: ['next time', 'next', 'homework', 'المره الجايه', 'المره القادمه', 'الجايه', 'القادمه', 'القادم', 'الواجب', 'واجب'] },
  { part: 'new', words: ['new memorization', 'new', 'حفظ جديد', 'الجديد', 'جديد'] },
  { part: 'near', words: ['near review', 'near', 'recent', 'مراجعه قريبه', 'القريبه', 'قريبه', 'قريب'] },
  { part: 'far', words: ['far review', 'far', 'old', 'مراجعه بعيده', 'البعيده', 'بعيده', 'بعيد'] },
];

function splitSegments(text, usesParts) {
  const marks = [];
  for (const { part, words } of KEYWORDS) {
    if (part !== 'next' && !usesParts) continue;
    for (const w of words) {
      const re = new RegExp(`(^| )${w}(?= |$)`, 'g');
      let m;
      while ((m = re.exec(text))) {
        const start = m.index + m[1].length;
        // Skip if a longer keyword already covers this spot ("next time" vs "next").
        if (!marks.some((k) => start >= k.start && start < k.end)) {
          marks.push({ part, start, end: start + w.length });
        }
      }
    }
  }
  marks.sort((a, b) => a.start - b.start);
  const segments = [{ part: null, text: text.slice(0, marks[0]?.start ?? text.length) }];
  marks.forEach((m, i) => {
    segments.push({ part: m.part, text: text.slice(m.end, marks[i + 1]?.start ?? text.length) });
  });
  return segments;
}

// ---------- 5. Read the details inside one segment ----------

function take(re, state) {
  const m = state.text.match(re);
  if (!m) return null;
  state.text = state.text.replace(m[0], ' ');
  return m;
}

function parseSegment(raw, program) {
  const state = { text: ` ${raw} ` };
  const out = {};

  let m = take(/(\d+) ?(%|percent|per cent|بالميه|بالمئه|بالمايه|بالمية|في الميه)/, state)
       || take(/(score|grade|درجه|علامه|النسبه|نسبه) ?(\d+)/, state);
  if (m) out.score = Number(m[1].match(/\d/) ? m[1] : m[2]);

  m = take(/(\d+) ?(tajweed mistakes?|tajweed errors?|اخطاء تجويد|غلطات تجويد|اغلاط تجويد|غلط تجويد)/, state);
  if (m) out.mistakesTajweed = Number(m[1]);
  m = take(/(\d+) ?(mistakes?|errors?|اخطاء|غلطات|اغلاط|غلط|غلطه)/, state);
  if (m) out.mistakesHifz = Number(m[1]);

  if (program === 'qaida') {
    m = take(/(lesson|درس|الدرس) ?(\d+)/, state);
    if (m) out.lesson = Number(m[2]);
    m = take(/(page|صفحه|الصفحه) ?(\d+)/, state);
    if (m) out.page = Number(m[2]);
    const rest = state.text.match(/\d+/g) || [];
    if (out.lesson == null && rest[0]) out.lesson = Number(rest[0]);
    return out;
  }

  const surah = findSurah(state.text.trim());
  if (surah) {
    out.surah = surah.num;
    state.text = state.text.replace(surah.v, ' ');
  }
  // "from 1 to 15", "1 to 15", "من 1 الى 15", "من 1 ل 15", "1 - 15"
  m = take(/(?:from|من|ayah|ayat|ايه|اية|ايات)? ?(\d+) ?(?:to|till|until|through|الى|الي|حتى|لل|ل|لـ) ?(\d+)/, state);
  if (m) { out.fromAyah = Number(m[1]); out.toAyah = Number(m[2]); }
  else {
    const rest = state.text.match(/\d+/g) || [];
    if (rest[0]) out.fromAyah = Number(rest[0]);
    if (rest[1]) out.toAyah = Number(rest[1]);
  }
  // Drop ayah numbers that cannot exist in this surah.
  if (out.surah) {
    const max = surahAyahCount(out.surah);
    if (out.fromAyah > max) delete out.fromAyah;
    if (out.toAyah > max) delete out.toAyah;
  }
  return out;
}

// ---------- 6. Main function ----------

export function parseTranscript(transcript, { halaqa, students }) {
  let text = wordsToDigits(normalize(transcript));
  const result = { studentId: null, akhlaq: null, parts: {}, next: null };

  // Student: match the English and the Arabic name, as whole words ("وبلال" = "and Bilal" counts too).
  // Longest names first, so "Abdullah Omar" wins over "Omar".
  const names = [];
  for (const s of students) {
    for (const raw of [s.name, s.nameAr]) {
      const n = raw ? normalize(raw) : '';
      if (n) names.push({ n, id: s.id });
    }
  }
  names.sort((a, b) => b.n.length - a.n.length);
  const found = [];
  let rest = ` ${text} `;
  for (const { n, id } of names) {
    for (const form of [` ${n} `, ` و${n} `]) {
      if (rest.includes(form)) {
        if (!found.includes(id)) found.push(id);
        rest = rest.replace(form, ' ');
      }
    }
  }
  text = rest.replace(/ و /g, ' ').replace(/\s+/g, ' ').trim();
  if (found.length === 1) result.studentId = found[0];
  // Two students in one sentence: do not guess. The form tells the teacher to say one at a time.
  if (found.length > 1) result.manyStudents = found;

  // Akhlaq (behavior), said anywhere in the sentence.
  const ak = text.match(/(akhlaq|akhlak|akhlaaq|behaviou?r|manners|adab|الاخلاق|اخلاقه|اخلاق|سلوكه|السلوك|سلوك|ادبه|ادب)\D{0,20}?(\d+)( ?(out of|من) ?10)?/);
  if (ak) {
    const v = Number(ak[2]);
    if (v >= 0 && v <= 10) result.akhlaq = v;
    text = text.replace(ak[0], ' ');
  }

  const usesParts = halaqa.program === 'hifz' && halaqa.parts.length > 1;
  const segments = splitSegments(text, usesParts);
  const firstPart = halaqa.parts[0];

  for (const seg of segments) {
    const data = parseSegment(seg.text, halaqa.program);
    if (!Object.keys(data).length) continue;
    if (seg.part === 'next') {
      delete data.score; delete data.mistakesHifz; delete data.mistakesTajweed;
      result.next = { ...(result.next || {}), ...data };
    } else {
      const part = seg.part && halaqa.parts.includes(seg.part) ? seg.part : firstPart;
      result.parts[part] = { ...(result.parts[part] || {}), ...data };
    }
  }

  // "Next time" with ayahs but no surah usually means the same surah as today.
  const today = result.parts[firstPart];
  if (result.next && !result.next.surah && today?.surah && halaqa.program !== 'qaida') {
    result.next.surah = today.surah;
  }

  result.found = Boolean(result.studentId || result.manyStudents || result.akhlaq != null || result.next || Object.keys(result.parts).length);
  return result;
}
