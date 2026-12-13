// Lesson 1 (Ghiras v158-v171): make sure every text exists in BOTH languages,
// and that every t('key') used in the code really exists.
// Run: node tools/check-i18n.mjs
import { readFileSync, readdirSync } from 'node:fs';

const src = readFileSync(new URL('../js/i18n.js', import.meta.url), 'utf8');
const block = (lang) => {
  const start = src.indexOf(`  ${lang}: {`);
  const end = src.indexOf('\n  },', start);
  return new Set([...src.slice(start, end).matchAll(/^\s{4}(\w+):/gm)].map((m) => m[1]));
};
const en = block('en');
const ar = block('ar');
let errors = 0;
for (const k of en) if (!ar.has(k)) { console.error(`Missing in Arabic: ${k}`); errors++; }
for (const k of ar) if (!en.has(k)) { console.error(`Missing in English: ${k}`); errors++; }

const jsDir = new URL('../js/', import.meta.url);
for (const file of readdirSync(jsDir)) {
  if (!file.endsWith('.js') || file === 'i18n.js') continue;
  const code = readFileSync(new URL(file, jsDir), 'utf8');
  for (const m of code.matchAll(/\bt\('(\w+)'\)/g)) {
    if (!en.has(m[1])) { console.error(`${file}: t('${m[1]}') does not exist`); errors++; }
  }
  // Dynamic keys like t(`prog_${x}`) and t(`part_${x}`): check the known values.
  for (const p of ['hifz', 'tajweed', 'qaida']) if (!en.has(`prog_${p}`)) { console.error(`prog_${p} missing`); errors++; }
  for (const a of ['present', 'late', 'absent', 'excused']) if (!en.has(`att_${a}`)) { console.error(`att_${a} missing`); errors++; }
  for (const r of ['owner', 'admin', 'teacher']) if (!en.has(`role_${r}`)) { console.error(`role_${r} missing`); errors++; }
  for (const p of ['new', 'near', 'far', 'main']) if (!en.has(`part_${p}`)) { console.error(`part_${p} missing`); errors++; }
}
if (errors) { console.error(`\n${errors} problem(s)`); process.exit(1); }
console.log(`i18n OK: ${en.size} keys in English and Arabic`);
