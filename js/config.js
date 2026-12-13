// Settings for the online version.
// While these stay empty, Irtaqi runs in DEMO MODE: everything is saved in this
// browser only (localStorage), and voice uses the browser's own speech recognition.
//
// After creating the Supabase project, paste its URL and the PUBLIC "anon" key here.
// The anon key is safe to publish: Row Level Security in supabase/schema.sql
// decides what each person may read or write.
// NEVER put the OpenAI / AI key here. It lives only in Supabase secrets.

export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';

export const DEMO_MODE = !SUPABASE_URL || !SUPABASE_ANON_KEY;
