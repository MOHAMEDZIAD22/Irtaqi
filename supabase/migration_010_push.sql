-- Migration 010 (additive only): automatic notifications on the parent's phone.
-- push_subscriptions: one row per parent phone that turned notifications on.
-- app_secrets: the notification keys (VAPID). No policies = nobody can read them
-- through the API; only the 'notify' server function (service role) can.
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  lang text not null default 'en' check (lang in ('en', 'ar')),
  created_at timestamptz not null default now()
);
create index on push_subscriptions (student_id);
alter table push_subscriptions enable row level security;

create table app_secrets (
  name text primary key,
  value text not null
);
alter table app_secrets enable row level security;

-- A parent (no account) turns notifications on with their child's secret token.
create function push_subscribe(token text, endpoint text, p256dh text, auth text, lang text default 'en') returns boolean
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select id into sid from students where parent_token = token;
  if sid is null then return false; end if;
  insert into push_subscriptions (student_id, endpoint, p256dh, auth, lang)
  values (sid, endpoint, p256dh, auth, case when lang = 'ar' then 'ar' else 'en' end)
  on conflict (endpoint) do update set student_id = excluded.student_id, p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang;
  return true;
end $$;

revoke execute on function push_subscribe(text, text, text, text, text) from public;
grant execute on function push_subscribe(text, text, text, text, text) to anon, authenticated;
