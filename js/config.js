// Settings for the online version (Supabase).
// The URL and the PUBLISHABLE key are safe to publish: Row Level Security in
// supabase/schema.sql decides what each person may read or write.
// NEVER put a secret / service_role key or the AI key here.

export const SUPABASE_URL = 'https://kjdmdaylxrzytoxiygns.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_gELA7AvzKHyxQsijSjbcPw_-Tp3pdPm';

// Demo mode = everything saved in this browser only (no account needed).
// It is on when no Supabase settings exist, or when the visitor taps "Try the demo".
const DEMO_KEY = 'irtaqi.demo';
export function isDemo() {
  if (!SUPABASE_URL || !SUPABASE_KEY) return true;
  try { return localStorage.getItem(DEMO_KEY) === '1'; } catch { return false; }
}
export function setDemo(on) {
  try { on ? localStorage.setItem(DEMO_KEY, '1') : localStorage.removeItem(DEMO_KEY); } catch { /* ignore */ }
}
