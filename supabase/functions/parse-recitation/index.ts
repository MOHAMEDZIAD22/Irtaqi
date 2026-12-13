// Supabase Edge Function: parse-recitation (online version, next step)
//
// The teacher's phone sends the recorded audio here. This function:
//   1. turns the audio into text with OpenAI's transcription API (Whisper)
//   2. asks an AI model to turn the text into clean JSON fields
//   3. returns the JSON; the app shows it in the form so the teacher can check it
//
// The AI key stays HERE, on the server, as a secret. It is never sent to the browser.
// Set the secrets once (in your terminal):
//   supabase secrets set OPENAI_API_KEY=sk-...
//   supabase secrets set OPENAI_CHAT_MODEL=<a current small OpenAI chat model>
// Deploy:
//   supabase functions deploy parse-recitation
// Who can use it (so strangers cannot spend your AI credit):
//   - Supabase checks the login token before this code runs (verify JWT stays ON), AND
//   - the user must be a teacher in a school (anyone can make an account, not anyone is a teacher), AND
//   - each teacher has a daily limit (AI_DAILY_LIMIT, default 60), counted in the ai_usage table.
// Error details from OpenAI are only written to the function logs, never sent to the browser.

const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');
const CHAT_MODEL = Deno.env.get('OPENAI_CHAT_MODEL');
const TRANSCRIBE_MODEL = Deno.env.get('OPENAI_TRANSCRIBE_MODEL') ?? 'whisper-1';
const DAILY_LIMIT = Number(Deno.env.get('AI_DAILY_LIMIT') ?? '60');

import { createClient } from 'npm:@supabase/supabase-js@2';
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!OPENAI_API_KEY || !CHAT_MODEL) return json({ error: 'AI voice is not set up' }, 503);

  try {
    // Only teachers of a school, and only up to the daily limit.
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who } = await admin.auth.getUser(jwt);
    if (!who?.user) return json({ error: 'Not signed in' }, 401);
    const { data: allowed, error: quotaErr } = await admin.rpc('ai_take', { uid: who.user.id, max_per_day: DAILY_LIMIT });
    if (quotaErr) { console.error('quota check failed', quotaErr.message); return json({ error: 'Server error' }, 500); }
    if (!allowed) return json({ error: 'limit' }, 429);

    const form = await req.formData();
    const audio = form.get('audio');
    // context = { program: 'hifz', parts: ['new','near','far'], students: [{id, name}] }
    const context = JSON.parse(String(form.get('context') ?? '{}'));
    if (!(audio instanceof File)) return json({ error: 'No audio' }, 400);
    if (audio.size > 10 * 1024 * 1024) return json({ error: 'Audio too long' }, 413);

    // 1. Speech -> text
    const sttForm = new FormData();
    sttForm.append('file', audio, audio.name || 'audio.webm');
    sttForm.append('model', TRANSCRIBE_MODEL);
    // Hint words help Whisper spell names and surahs correctly.
    sttForm.append('prompt', `Quran halaqa. Students: ${(context.students ?? []).map((s: { name: string }) => s.name).join(', ')}. Surah, ayah, percent, akhlaq, next time.`);
    const stt = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}` },
      body: sttForm,
    });
    if (!stt.ok) { console.error('transcription failed', stt.status, await stt.text()); return json({ error: 'Voice service failed' }, 502); }
    const { text } = await stt.json();

    // 2. Text -> structured fields
    const instructions = `You turn a Quran teacher's spoken note into JSON. The note may be English, Arabic, or mixed.
Program: ${context.program}. Parts this teacher uses: ${JSON.stringify(context.parts)}.
Students (use the matching id): ${JSON.stringify(context.students)}.
Return ONLY JSON shaped like:
{"sessions":[{"studentId":"...","akhlaq":0-10|null,
  "parts":{"<part>":{"surah":1-114|null,"fromAyah":n|null,"toAyah":n|null,"lesson":n|null,"page":n|null,"topic":string|null,"score":0-100|null,"mistakesHifz":n|null,"mistakesTajweed":n|null}},
  "next":{"surah":n|null,"fromAyah":n|null,"toAyah":n|null,"lesson":n|null,"page":n|null}|null}]}
One item in "sessions" per student mentioned. Surah is the surah NUMBER. Use only part names from the list.
If the teacher did not say something, use null. Never guess.`;

    const chat = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: CHAT_MODEL,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: text },
        ],
      }),
    });
    if (!chat.ok) { console.error('AI failed', chat.status, await chat.text()); return json({ error: 'Voice service failed' }, 502); }
    const data = await chat.json();
    const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? '{}');

    // The audio is not saved anywhere: it only lived in memory for this request.
    return json({ transcript: text, ...parsed });
  } catch (e) {
    console.error('parse-recitation failed', String(e));
    return json({ error: 'Server error' }, 500);
  }
});
