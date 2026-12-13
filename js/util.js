// Small helper functions used everywhere.

// Lesson 4 (Ghiras v126): always compute "today" fresh, never cache it at startup.
// We use the LOCAL date (not UTC), so 11 PM in Knoxville is still "today".
export function todayISO() {
  return dateToISO(new Date());
}

export function dateToISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// How many days between two 'YYYY-MM-DD' strings (b - a).
export function daysBetween(a, b) {
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  const da = Date.UTC(pa[0], pa[1] - 1, pa[2]);
  const db = Date.UTC(pb[0], pb[1] - 1, pb[2]);
  return Math.round((db - da) / 86400000);
}

// Lesson 6 (Ghiras v151): accept Arabic-Indic digits ٠١٢٣٤٥٦٧٨٩ (and Persian ۰-۹).
export function toWesternDigits(text) {
  return String(text ?? '')
    .replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))
    .replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))
    .replace(/٪/g, '%');
}

// Read a number from an input box. Returns null when the box is empty.
export function readNumber(value) {
  const s = toWesternDigits(value).trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Escape text before putting it inside HTML, so a name like "<b>" is shown as text
// and can never run as code (this protects against XSS attacks).
export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// A random id like "k3f9x2...". Good enough for local data.
export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// A long random secret for parent links, so nobody can guess another child's link.
export function newToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function average(nums) {
  const list = nums.filter((n) => typeof n === 'number' && Number.isFinite(n));
  if (!list.length) return null;
  return list.reduce((a, b) => a + b, 0) / list.length;
}
