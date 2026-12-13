// Supabase Edge Function "notify": automatic notifications on parents' phones (Web Push).
//
// GET              -> { publicKey }  The public notification key (made once, then kept).
// POST (teacher)   -> { sent }       Body: { studentId, messages: { en: {title, body}, ar: {title, body} }, url }
//
// Safety:
// - POST needs a logged-in teacher who teaches this student (checked below), so nobody
//   else can send notifications to parents.
// - The private notification key lives only in the app_secrets table, which has no
//   policies: only this function (service role) can read it.
// - Phones that removed the app (push service answers 404/410) are marked and skipped from then on.

import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

let keys: { publicKey: string; privateKey: string } | null = null;

async function vapidKeys() {
  if (keys) return keys;
  const { data } = await admin.from('app_secrets').select('name, value').in('name', ['vapid_public', 'vapid_private']);
  const pub = data?.find((r) => r.name === 'vapid_public')?.value;
  const priv = data?.find((r) => r.name === 'vapid_private')?.value;
  if (pub && priv) {
    keys = { publicKey: pub, privateKey: priv };
  } else {
    const k = webpush.generateVAPIDKeys();
    // ignoreDuplicates: if two requests race, the first saved pair wins and is reread.
    await admin.from('app_secrets').upsert(
      [{ name: 'vapid_public', value: k.publicKey }, { name: 'vapid_private', value: k.privateKey }],
      { onConflict: 'name', ignoreDuplicates: true },
    );
    const again = await admin.from('app_secrets').select('name, value').in('name', ['vapid_public', 'vapid_private']);
    keys = {
      publicKey: again.data!.find((r) => r.name === 'vapid_public')!.value,
      privateKey: again.data!.find((r) => r.name === 'vapid_private')!.value,
    };
  }
  return keys;
}

// Does this logged-in teacher teach this student? (linked to the halaqa, or owner/admin of its school)
async function teacherMayNotify(userId: string, studentId: string) {
  const { data: st } = await admin.from('students').select('halaqa_id, halaqat(school_id)').eq('id', studentId).maybeSingle();
  if (!st) return false;
  const { data: link } = await admin.from('halaqa_teachers').select('teacher_id')
    .eq('halaqa_id', st.halaqa_id).eq('teacher_id', userId).maybeSingle();
  if (link) return true;
  // deno-lint-ignore no-explicit-any
  const schoolId = (st as any).halaqat?.school_id;
  const { data: mgr } = await admin.from('school_members').select('role')
    .eq('school_id', schoolId).eq('teacher_id', userId).in('role', ['owner', 'admin']).maybeSingle();
  return Boolean(mgr);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const k = await vapidKeys();
    if (req.method === 'GET') return json({ publicKey: k.publicKey });
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who } = await admin.auth.getUser(jwt);
    if (!who?.user) return json({ error: 'Not signed in' }, 401);

    const { studentId, messages, url } = await req.json();
    if (!studentId || !messages?.en) return json({ error: 'Missing studentId or messages' }, 400);
    if (!(await teacherMayNotify(who.user.id, studentId))) return json({ error: 'Not allowed' }, 403);

    // Phones that subscribed with an old (reset) parent link are skipped.
    const { data: subs } = await admin.from('push_subscriptions').select('*').eq('student_id', studentId).is('revoked_at', null);
    webpush.setVapidDetails('mailto:irtaqi@users.noreply.github.com', k.publicKey, k.privateKey);
    let sent = 0;
    for (const sub of subs || []) {
      const msg = messages[sub.lang] || messages.en;
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({ title: msg.title, body: msg.body, url }),
          { TTL: 60 * 60 * 24 },
        );
        sent++;
      } catch (e) {
        // deno-lint-ignore no-explicit-any
        const code = (e as any)?.statusCode;
        // Mark, don't delete (project rule: code never deletes rows).
        if (code === 404 || code === 410) await admin.from('push_subscriptions').update({ revoked_at: new Date().toISOString() }).eq('id', sub.id);
        else console.error('push failed', code, String(e));
      }
    }
    return json({ sent, phones: subs?.length || 0 });
  } catch (e) {
    console.error('notify failed', String(e));
    return json({ error: 'Server error' }, 500);
  }
});
