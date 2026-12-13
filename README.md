# Irtaqi · ارتقِ

> «اقرأ وارتقِ ورتّل» — Recite, rise, and track every step.

Irtaqi helps Quran teachers record each student's recitation **by voice or by typing**, in **English or Arabic**.
Parents follow their child through a private link. Many schools can use the same website, and each school only sees its own data.

## What works now (v1.1)

- **Online mode (Supabase):** teacher accounts, schools, invite links, halaqa teachers, parent links
- **Demo mode:** tap "Try the demo" on the login screen; data stays on that device

- Language screen on first visit (English / العربية); RTL layout for Arabic
- Halaqat with a program: **Hifz**, **Tajweed**, or **Noorani Qaida**
- Each teacher picks their recitation parts: new memorization, near review, far review
- Record a session by **voice** (browser speech recognition) or with the form
- Arabic digits (١٢٣) accepted in every number box
- Student history, and a read-only **parent page** with the whole journey since the first session
- Leaderboard: best recitation, best akhlaq, best overall, most improved (today / this week)
- Works offline and updates itself (service worker)
- Backup export / import


## How the online version works (next step)

1. **School**: a teacher creates a school (for example, his school in English, or his wife's center in Arabic). They become the owner.
2. **Teachers**: the owner sends an invite link (`#/join/<code>`). Teachers who open it join that school only.
3. **Halaqat**: each halaqa belongs to one school, and has its own program and recitation parts.
4. **Parents**: each student gets a secret link. The teacher sends it by WhatsApp. Parents open it with no account and see their own child only.

Row Level Security in `supabase/schema.sql` enforces all of this inside the database.

## Project structure

```
index.html              the only page; JavaScript draws each screen
css/style.css           styles (mobile first, RTL-safe)
js/app.js               router only: picks the screen from the address (#/h/ID, #/p/TOKEN …)
js/ui.js                shared helpers (toast, top bar, dates, names, state)
js/notify.js            automatic notifications to parents
js/install.js           "install on your phone" card
js/screens/*.js         one file per screen (record, student, parent, report, certificate …)
js/store.js             all data reads/writes (demo: localStorage)
js/parser.js            turns spoken words into form fields
js/voice.js             microphone and speech recognition
js/stats.js             leaderboard math
js/i18n.js              every text, in English and Arabic
js/surahs.js            114 surahs: number, English, Arabic, ayah count
js/config.js            Supabase URL and public key (empty = demo mode)
sw.js                   offline cache + auto-update (raise VERSION every change)
supabase/schema.sql     database tables + security rules
supabase/functions/     server function: audio -> text -> fields (keeps the AI key secret)
tools/                  checks: node tools/check-i18n.mjs, node tools/test-parser.mjs
LESSONS.md              lessons learned from the Ghiras project; read before changing code
```

## Run it on your computer

```
python3 -m http.server 8000
```

Then open http://localhost:8000. Run the checks with `npm run check`.

## Publish on GitHub Pages

Settings → Pages → Source: **Deploy from a branch** → Branch: `main`, folder `/ (root)`.
The site appears at `https://<username>.github.io/Irtaqi/`.

## Connect Supabase (online version)

1. Create a project on supabase.com.
2. SQL Editor → paste `supabase/schema.sql` → Run.
3. Put the project URL and the **anon** key in `js/config.js`.
4. Set the AI secrets (never in the code):
   `supabase secrets set OPENAI_API_KEY=...` and `supabase secrets set OPENAI_CHAT_MODEL=...`
5. `supabase functions deploy parse-recitation`

## Turn on "Continue with Google"

1. https://console.cloud.google.com : create a project named Irtaqi.
2. Google Auth Platform -> Branding: app name Irtaqi, support email, then Audience: External, and Publish.
3. Data Access: add the `openid` scope (email and profile are there by default).
4. Clients -> Create client -> Web application:
   - Authorized JavaScript origins: `https://mohamedziad22.github.io`
   - Authorized redirect URIs: `https://kjdmdaylxrzytoxiygns.supabase.co/auth/v1/callback`
5. Supabase -> Authentication -> Sign In / Providers -> Google: turn on, paste Client ID and Client Secret, Save.
6. Supabase -> Authentication -> URL Configuration: Site URL and Redirect URLs = `https://mohamedziad22.github.io/Irtaqi/`
