-- Irtaqi database (Supabase / PostgreSQL)
-- How to use: Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
--
-- The tables match the demo data in js/store.js:
--   schools         each school / masjid / center is separate (many schools, one website)
--   school_members  which teachers belong to which school (owner / admin / teacher)
--   halaqat         a class (circle). program = hifz | tajweed | qaida
--   halaqa_teachers which teachers can work in which halaqa (many-to-many)
--   students        each student has a secret parent_token for the parent link
--   sessions        one recitation session: date, akhlaq, homework for next time
--   session_parts   the parts inside a session: new / near / far review, or a qaida lesson
--   attendance      present / absent / late (next version)
--   badges          certificates like "Finished Juz Amma" (next version)

create extension if not exists pgcrypto with schema extensions;

-- MANY SCHOOLS ON ONE WEBSITE ("multi-tenant"):
-- Every school (or masjid, or center) is separate. A teacher only sees the schools
-- they belong to. Example: Mohammed's English school and his wife's Arabic center
-- use the same website but never see each other's data.

create table schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  default_lang text not null default 'en' check (default_lang in ('en', 'ar')),
  -- teachers join with this code / link: irtaqi/#/join/<invite_code>
  invite_code text not null unique default encode(extensions.gen_random_bytes(6), 'hex'),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table teachers (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  lang text not null default 'en' check (lang in ('en', 'ar')),
  created_at timestamptz not null default now()
);

-- Who belongs to which school, and as what.
-- owner = created the school, admin = manages teachers, teacher = records sessions
create table school_members (
  school_id uuid references schools (id) on delete cascade,
  teacher_id uuid references teachers (id) on delete cascade,
  role text not null default 'teacher' check (role in ('owner', 'admin', 'teacher')),
  primary key (school_id, teacher_id)
);

create table halaqat (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools (id) on delete cascade,
  name text not null,
  program text not null check (program in ('hifz', 'tajweed', 'qaida')),
  -- which parts this halaqa recites each session, e.g. {new,near,far} or {main}
  parts text[] not null default '{main}',
  created_at timestamptz not null default now()
);

create table halaqa_teachers (
  halaqa_id uuid references halaqat (id) on delete cascade,
  teacher_id uuid references teachers (id) on delete cascade,
  primary key (halaqa_id, teacher_id)
);

create table students (
  id uuid primary key default gen_random_uuid(),
  halaqa_id uuid not null references halaqat (id) on delete cascade,
  name text not null,
  parent_lang text not null default 'en' check (parent_lang in ('en', 'ar')),
  -- 32 random hex characters: impossible to guess another child's link
  parent_token text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now()
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students (id) on delete cascade,
  halaqa_id uuid not null references halaqat (id) on delete cascade,
  teacher_id uuid references teachers (id) on delete set null,
  date date not null default current_date,
  akhlaq smallint check (akhlaq between 0 and 10),
  next_surah smallint check (next_surah between 1 and 114),
  next_from smallint,
  next_to smallint,
  next_lesson smallint,
  next_page smallint,
  notes text,
  source text not null default 'text' check (source in ('voice', 'text')),
  created_at timestamptz not null default now()
);

create table session_parts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions (id) on delete cascade,
  part text not null check (part in ('new', 'near', 'far', 'main')),
  surah smallint check (surah between 1 and 114), -- stored as a number, shown in any language
  from_ayah smallint,
  to_ayah smallint,
  lesson smallint, -- Noorani Qaida
  page smallint, -- Noorani Qaida
  topic text, -- Tajweed rule
  score numeric(5, 2) check (score between 0 and 100),
  mistakes_hifz smallint,
  mistakes_tajweed smallint
);

create table attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students (id) on delete cascade,
  date date not null default current_date,
  status text not null check (status in ('present', 'absent', 'late')),
  unique (student_id, date)
);

create table badges (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students (id) on delete cascade,
  title text not null,
  date date not null default current_date
);

create index on halaqat (school_id);
create index on students (halaqa_id);
create index on sessions (student_id, date desc);
create index on sessions (halaqa_id, date desc);
create index on session_parts (session_id);

-- ---------------------------------------------------------------------------
-- Row Level Security (RLS): the database itself decides who sees what.
-- Even if someone copies the public anon key, they only get what these rules allow.
-- ---------------------------------------------------------------------------

alter table schools enable row level security;
alter table school_members enable row level security;
alter table teachers enable row level security;
alter table halaqat enable row level security;
alter table halaqa_teachers enable row level security;
alter table students enable row level security;
alter table sessions enable row level security;
alter table session_parts enable row level security;
alter table attendance enable row level security;
alter table badges enable row level security;

-- Helper: is the logged-in teacher a member of this school? (optionally: with one of these roles)
create function in_school(sc uuid, roles text[] default array['owner', 'admin', 'teacher']) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from school_members where school_id = sc and teacher_id = auth.uid() and role = any (roles));
$$;

-- Helper: can the logged-in teacher work in this halaqa?
-- Yes if they are linked to it, or if they are an owner/admin of its school.
create function teaches(h uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from halaqa_teachers where halaqa_id = h and teacher_id = auth.uid())
      or exists (select 1 from halaqat x where x.id = h and in_school(x.school_id, array['owner', 'admin']));
$$;

create policy "members see their schools" on schools for select using (in_school(id));
create policy "anyone logged in can create a school" on schools for insert with check (created_by = auth.uid());
create policy "owners/admins edit their school" on schools for update using (in_school(id, array['owner', 'admin']));
create policy "owners delete their school" on schools for delete using (in_school(id, array['owner']));

create policy "teachers see themselves and colleagues" on teachers for select using (
  id = auth.uid() or exists (
    select 1 from school_members a join school_members b on a.school_id = b.school_id
    where a.teacher_id = auth.uid() and b.teacher_id = teachers.id));
create policy "teachers create and edit their own profile" on teachers
  for all using (id = auth.uid()) with check (id = auth.uid());

create policy "members see members of their schools" on school_members for select using (in_school(school_id));
create policy "owners/admins manage members" on school_members
  for all using (in_school(school_id, array['owner', 'admin'])) with check (in_school(school_id, array['owner', 'admin']));

create policy "teachers see their halaqat" on halaqat for select using (teaches(id));
create policy "owners/admins manage halaqat" on halaqat
  for all using (in_school(school_id, array['owner', 'admin'])) with check (in_school(school_id, array['owner', 'admin']));

create policy "see halaqa links in my schools" on halaqa_teachers for select using (
  teacher_id = auth.uid() or exists (select 1 from halaqat x where x.id = halaqa_id and in_school(x.school_id)));
create policy "owners/admins manage halaqa links" on halaqa_teachers for all
  using (exists (select 1 from halaqat x where x.id = halaqa_id and in_school(x.school_id, array['owner', 'admin'])))
  with check (exists (select 1 from halaqat x where x.id = halaqa_id and in_school(x.school_id, array['owner', 'admin'])));

-- Creating a school makes you its owner (one step, so you are never locked out).
-- It also creates the teacher's profile if this is their first time.
create function create_school(school_name text, lang text default 'en', teacher_name text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  insert into teachers (id, name, lang) values (auth.uid(), coalesce(teacher_name, 'Teacher'), lang)
    on conflict (id) do nothing;
  insert into schools (name, default_lang, created_by) values (school_name, lang, auth.uid()) returning id into new_id;
  insert into school_members (school_id, teacher_id, role) values (new_id, auth.uid(), 'owner');
  return new_id;
end $$;

-- A teacher who opens an invite link joins that school as a teacher.
create function join_school(code text, teacher_name text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare sc uuid;
begin
  select id into sc from schools where invite_code = code;
  if sc is null then raise exception 'Invalid invite code'; end if;
  insert into teachers (id, name) values (auth.uid(), coalesce(teacher_name, 'Teacher'))
    on conflict (id) do nothing;
  insert into school_members (school_id, teacher_id, role) values (sc, auth.uid(), 'teacher')
    on conflict do nothing;
  return sc;
end $$;

grant execute on function create_school(text, text, text) to authenticated;
grant execute on function join_school(text, text) to authenticated;

create policy "teachers manage their students" on students
  for all using (teaches(halaqa_id)) with check (teaches(halaqa_id));

create policy "teachers manage their sessions" on sessions
  for all using (teaches(halaqa_id)) with check (teaches(halaqa_id));

create policy "teachers manage their session parts" on session_parts
  for all using (exists (select 1 from sessions s where s.id = session_id and teaches(s.halaqa_id)))
  with check (exists (select 1 from sessions s where s.id = session_id and teaches(s.halaqa_id)));

create policy "teachers manage attendance" on attendance
  for all using (exists (select 1 from students st where st.id = student_id and teaches(st.halaqa_id)))
  with check (exists (select 1 from students st where st.id = student_id and teaches(st.halaqa_id)));

create policy "teachers manage badges" on badges
  for all using (exists (select 1 from students st where st.id = student_id and teaches(st.halaqa_id)))
  with check (exists (select 1 from students st where st.id = student_id and teaches(st.halaqa_id)));

-- ---------------------------------------------------------------------------
-- Parents have no account. They call this function with the token from their link,
-- and get back ONLY their own child's data (read-only).
-- ---------------------------------------------------------------------------

create function parent_view(token text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'student', json_build_object('name', st.name, 'parent_lang', st.parent_lang),
    'halaqa', json_build_object('id', h.id, 'name', h.name, 'program', h.program),
    'school', (select json_build_object('name', sc.name) from schools sc where sc.id = h.school_id),
    'sessions', coalesce((
      select json_agg(x order by x.date desc, x.created_at desc) from (
        select s.*, (select json_agg(p) from session_parts p where p.session_id = s.id) as parts
        from sessions s where s.student_id = st.id
        order by s.date desc, s.created_at desc
      ) x
    ), '[]'::json)
  )
  from students st join halaqat h on h.id = st.halaqa_id
  where st.parent_token = token;
$$;

grant execute on function parent_view(text) to anon;

-- In Supabase, new functions can be called by anyone by default. Close that,
-- then open only what each role needs.
revoke execute on function in_school(uuid, text[]) from public, anon;
revoke execute on function teaches(uuid) from public, anon;
revoke execute on function create_school(text, text, text) from public, anon;
revoke execute on function join_school(text, text) from public, anon;
revoke execute on function parent_view(text) from public;
grant execute on function in_school(uuid, text[]) to authenticated;
grant execute on function teaches(uuid) to authenticated;
grant execute on function create_school(text, text, text) to authenticated;
grant execute on function join_school(text, text) to authenticated;
grant execute on function parent_view(text) to anon, authenticated;

-- Added later by migration_002_student_history.sql
create policy "teachers read full history of their current students" on sessions
  for select using (exists (select 1 from students st where st.id = sessions.student_id and teaches(st.halaqa_id)));

create policy "teachers read parts of their current students' history" on session_parts
  for select using (exists (
    select 1 from sessions s join students st on st.id = s.student_id
    where s.id = session_parts.session_id and teaches(st.halaqa_id)));

-- Added later by migration_003_parent_awards.sql
create function parent_awards(token text, today date default current_date) returns json
language sql stable security definer set search_path = public as $$
  with me as (select id, halaqa_id from students where parent_token = token),
  sess as (
    select s.student_id, s.date, s.akhlaq,
           (select avg(p.score) from session_parts p where p.session_id = s.id) as score
    from sessions s join students x on x.id = s.student_id
    where x.halaqa_id = (select halaqa_id from me) and s.date <= today and s.date > today - 28
  ),
  wk as (
    select student_id, avg(score) as rec, avg(akhlaq) as ak
    from sess where date > today - 7 group by student_id having count(*) >= 2
  ),
  imp as (
    select student_id,
           avg(score) filter (where date > today - 7) - avg(score) filter (where date <= today - 7) as d
    from sess group by student_id
    having count(*) filter (where date > today - 7) >= 2 and count(*) filter (where date <= today - 7) >= 1
  ),
  winners as (
    (select 'bestRecitation' as award, student_id from wk where rec is not null order by rec desc limit 1)
    union all
    (select 'bestAkhlaq', student_id from wk where ak is not null order by ak desc limit 1)
    union all
    (select 'bestOverall', student_id from wk where rec is not null and ak is not null order by 0.6 * rec + 0.4 * ak * 10 desc limit 1)
    union all
    (select 'mostImproved', student_id from imp where d > 0 order by d desc limit 1)
  )
  select coalesce(json_agg(award), '[]'::json) from winners where student_id = (select id from me);
$$;

revoke execute on function parent_awards(text, date) from public;
grant execute on function parent_awards(text, date) to anon, authenticated;

-- Added later by migration_004_arabic_names.sql
alter table students add column name_ar text;
alter table halaqat add column name_ar text;
alter table schools add column name_ar text;

-- Added later by migration_005_qaida_lessons.sql (parent_view above is replaced by the version there)
alter table halaqat add column qaida_lessons smallint not null default 17 check (qaida_lessons between 1 and 60);

-- Added later by migration_006 (parent_view with attendance) and migration_007:
alter table sessions add column kind text not null default 'lesson' check (kind in ('lesson', 'test'));
alter table sessions add column test_title text;

-- Added later by migration_008_parent_seen.sql
create table parent_seen (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students (id) on delete cascade,
  seen_at timestamptz not null default now()
);
create index on parent_seen (student_id, seen_at desc);
alter table parent_seen enable row level security;

create policy "teachers see when parents confirmed" on parent_seen
  for select using (exists (select 1 from students st where st.id = parent_seen.student_id and teaches(st.halaqa_id)));

create function parent_ack(token text) returns timestamptz
language sql security definer set search_path = public as $$
  insert into parent_seen (student_id)
  select id from students where parent_token = token
  returning seen_at;
$$;

revoke execute on function parent_ack(text) from public;
grant execute on function parent_ack(text) to anon, authenticated;

-- Added later by migration_009_excused_teachers.sql
alter table attendance drop constraint attendance_status_check;
alter table attendance add constraint attendance_status_check check (status in ('present', 'late', 'absent', 'excused'));

-- Added later by migration_010_push.sql (push_subscriptions, app_secrets, push_subscribe)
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

-- Added later by migration_011_spread_awards.sql (spread weekly awards):
create or replace function award_candidates(h_id uuid, today date)
returns table (award text, student_id uuid, v numeric)
language sql stable security definer set search_path = public as $$
  with sess as (
    select s.student_id, s.date, s.akhlaq,
           (select avg(p.score) from session_parts p where p.session_id = s.id) as score
    from sessions s join students x on x.id = s.student_id
    where x.halaqa_id = h_id and s.date <= today and s.date > today - 28
  ),
  wk as (
    select sess.student_id, avg(score) as rec, avg(akhlaq) as ak
    from sess where date > today - 7 group by sess.student_id having count(*) >= 2
  ),
  imp as (
    select sess.student_id,
           avg(score) filter (where date > today - 7) - avg(score) filter (where date <= today - 7) as d
    from sess group by sess.student_id
    having count(*) filter (where date > today - 7) >= 2 and count(*) filter (where date <= today - 7) >= 1
  )
  select 'bestOverall', wk.student_id, 0.6 * rec + 0.4 * ak * 10 from wk where rec is not null and ak is not null
  union all select 'bestRecitation', wk.student_id, rec from wk where rec is not null
  union all select 'bestAkhlaq', wk.student_id, ak from wk where ak is not null
  union all select 'mostImproved', imp.student_id, d from imp where d > 0;
$$;

-- Internal helper: parents must not see other students' numbers.
revoke execute on function award_candidates(uuid, date) from public, anon, authenticated;

create or replace function parent_awards(token text, today date default current_date) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  me_id uuid;
  h_id uuid;
  aw text;
  r record;
  pick uuid;
  first_id uuid;
  taken uuid[] := '{}';
  won text[] := '{}';
begin
  select id, halaqa_id into me_id, h_id from students where parent_token = token;
  if me_id is null then return '[]'::json; end if;
  foreach aw in array array['bestOverall', 'bestRecitation', 'bestAkhlaq', 'mostImproved'] loop
    pick := null;
    first_id := null;
    for r in
      select c.student_id from award_candidates(h_id, today) c
      where c.award = aw
      order by c.v desc, c.student_id::text collate "C"
    loop
      if first_id is null then first_id := r.student_id; end if;
      if not (r.student_id = any(taken)) then pick := r.student_id; exit; end if;
    end loop;
    if pick is null then pick := first_id; end if;
    if pick is not null then
      taken := taken || pick;
      if pick = me_id then won := won || aw; end if;
    end if;
  end loop;
  return to_json(won);
end;
$$;

revoke execute on function parent_awards(text, date) from public;
grant execute on function parent_awards(text, date) to anon, authenticated;

-- Added later by migration_012_security.sql (restrictive policies, parent link reset, ack limit, AI quota):
-- Migration 012 (additive only): security fixes from the December 2026 review.
-- New RESTRICTIVE policies (they add a condition on top of the existing ones, nothing removed),
-- one new nullable column, one new table, and new or replaced functions. No row is deleted.

-- 1. A session must be for a student of that halaqa (or a student this teacher teaches,
--    for old sessions of a student who moved). Stops writing sessions for another school's student.
create policy "session student belongs to the halaqa (insert)" on sessions
  as restrictive for insert
  with check (exists (select 1 from students st where st.id = sessions.student_id
                      and (st.halaqa_id = sessions.halaqa_id or teaches(st.halaqa_id))));
create policy "session student belongs to the halaqa (update)" on sessions
  as restrictive for update
  using (true)
  with check (exists (select 1 from students st where st.id = sessions.student_id
                      and (st.halaqa_id = sessions.halaqa_id or teaches(st.halaqa_id))));

-- 2. Only an owner can add, change or remove an owner. An admin can no longer remove the owner.
create policy "only owners manage owner rows (insert)" on school_members
  as restrictive for insert
  with check (role <> 'owner' or in_school(school_id, array['owner']));
create policy "only owners manage owner rows (update)" on school_members
  as restrictive for update
  using (role <> 'owner' or in_school(school_id, array['owner']))
  with check (role <> 'owner' or in_school(school_id, array['owner']));
create policy "only owners manage owner rows (delete)" on school_members
  as restrictive for delete
  using (role <> 'owner' or in_school(school_id, array['owner']));

-- 3. "I have seen it" from a parent: at most one row per student per hour.
--    A leaked link can no longer fill the table with millions of rows.
create or replace function parent_ack(token text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
  last timestamptz;
begin
  select id into sid from students where parent_token = token;
  if sid is null then return null; end if;
  select max(seen_at) into last from parent_seen where student_id = sid;
  if last is not null and last > now() - interval '1 hour' then return last; end if;
  insert into parent_seen (student_id) values (sid) returning seen_at into last;
  return last;
end $$;
revoke execute on function parent_ack(text) from public;
grant execute on function parent_ack(text) to anon, authenticated;

-- 4. New parent link. The old link stops working at once, and phones that turned on
--    notifications with the old link stop getting them (marked, not deleted).
alter table push_subscriptions add column if not exists revoked_at timestamptz;

create or replace function push_subscribe(token text, endpoint text, p256dh text, auth text, lang text default 'en') returns boolean
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select id into sid from students where parent_token = token;
  if sid is null then return false; end if;
  insert into push_subscriptions (student_id, endpoint, p256dh, auth, lang)
  values (sid, endpoint, p256dh, auth, case when lang = 'ar' then 'ar' else 'en' end)
  on conflict (endpoint) do update set student_id = excluded.student_id, p256dh = excluded.p256dh,
    auth = excluded.auth, lang = excluded.lang, revoked_at = null;
  return true;
end $$;
revoke execute on function push_subscribe(text, text, text, text, text) from public;
grant execute on function push_subscribe(text, text, text, text, text) to anon, authenticated;

create or replace function reset_parent_link(sid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  h uuid;
  tok text;
begin
  select halaqa_id into h from students where id = sid;
  if h is null or not teaches(h) then raise exception 'not allowed'; end if;
  tok := encode(extensions.gen_random_bytes(16), 'hex');
  update students set parent_token = tok where id = sid;
  update push_subscriptions set revoked_at = now() where student_id = sid and revoked_at is null;
  return tok;
end $$;
revoke execute on function reset_parent_link(uuid) from public, anon;
grant execute on function reset_parent_link(uuid) to authenticated;

-- 5. Daily limit for the AI voice function (parse-recitation), so nobody can spend the AI credit.
create table if not exists ai_usage (
  teacher_id uuid not null,
  day date not null default current_date,
  count int not null default 0,
  primary key (teacher_id, day)
);
alter table ai_usage enable row level security;
-- No policies: only the server (service role) reads or writes it.

create or replace function ai_take(uid uuid, max_per_day int) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from school_members where teacher_id = uid) then return false; end if;
  insert into ai_usage (teacher_id, day, count) values (uid, current_date, 1)
  on conflict (teacher_id, day) do update set count = ai_usage.count + 1
  returning count into n;
  return n <= max_per_day;
end $$;
revoke execute on function ai_take(uuid, int) from public, anon, authenticated;
grant execute on function ai_take(uuid, int) to service_role;

-- Added later by migration_013_parent_accounts.sql (parent accounts, closed links, AI day in New York time):
-- Migration 013 (additive only): parents can link their Google account to their child,
-- and a teacher can close the secret link so only linked parents can open the page.
-- New table, new column (default false = everything works as before), new functions,
-- and the parent functions replaced so they respect a closed link. No row is deleted, and
-- nothing in it deletes rows later (a removed link is only marked).
-- Also: the AI daily limit counts the day in New York time (it was UTC).

create table if not exists guardians (
  -- Plain ids (no foreign keys), so deleting a student is never blocked and nothing here
  -- deletes anything. A link to a deleted student stops showing (every query joins students).
  parent_id uuid not null,
  student_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (parent_id, student_id)
);
-- A removed link is marked, never deleted (project rule: code never deletes rows).
alter table guardians add column if not exists removed_at timestamptz;
create index if not exists guardians_student_idx on guardians (student_id);
alter table guardians enable row level security;
create policy "parents see their own links" on guardians
  for select using (parent_id = auth.uid());
create policy "teachers see who is linked to their students" on guardians
  for select using (exists (select 1 from students st where st.id = guardians.student_id and teaches(st.halaqa_id)));

-- false (default) = the secret link works for anyone who has it, like before.
-- true = only parents who linked their account (and the child's teachers) can open the page.
alter table students add column if not exists link_closed boolean not null default false;

-- Which student this token opens for the person asking, or null.
create or replace function token_student(token text) returns uuid
language sql stable security definer set search_path = public as $$
  select st.id from students st
  where st.parent_token = token
    and (not st.link_closed
         or exists (select 1 from guardians g where g.student_id = st.id and g.parent_id = auth.uid() and g.removed_at is null)
         or teaches(st.halaqa_id));
$$;
revoke execute on function token_student(text) from public, anon, authenticated;

-- Parent (signed in with Google) links their account using the link they already have.
create or replace function link_parent(token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  sid := token_student(token);
  if sid is null then return null; end if;
  insert into guardians (parent_id, student_id) values (auth.uid(), sid)
  on conflict (parent_id, student_id) do update set removed_at = null;
  return sid;
end $$;
revoke execute on function link_parent(text) from public, anon;
grant execute on function link_parent(text) to authenticated;

-- The signed-in parent's children (with the current link, so a new link still works for them).
create or replace function my_children() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'token', st.parent_token, 'name', st.name, 'name_ar', st.name_ar,
    'halaqa', h.name, 'halaqa_ar', h.name_ar) order by st.name), '[]'::json)
  from guardians g join students st on st.id = g.student_id join halaqat h on h.id = st.halaqa_id
  where g.parent_id = auth.uid() and g.removed_at is null;
$$;
revoke execute on function my_children() from public, anon;
grant execute on function my_children() to authenticated;

-- For the teacher: which accounts are linked to this student.
create or replace function student_guardians(sid uuid) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', u.id, 'email', u.email) order by g.created_at), '[]'::json)
  from guardians g join auth.users u on u.id = g.parent_id join students st on st.id = g.student_id
  where g.student_id = sid and g.removed_at is null and teaches(st.halaqa_id);
$$;
revoke execute on function student_guardians(uuid) from public, anon;
grant execute on function student_guardians(uuid) to authenticated;

-- Remove a link: the child's teacher, or the parent themselves (a tap + confirm in the app).
-- The row is only marked (removed_at); linking again with the link brings it back.
create or replace function unlink_parent(sid uuid, pid uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not (pid = auth.uid() or exists (select 1 from students st where st.id = sid and teaches(st.halaqa_id))) then
    raise exception 'not allowed';
  end if;
  update guardians set removed_at = now() where student_id = sid and parent_id = pid and removed_at is null;
  return found;
end $$;
revoke execute on function unlink_parent(uuid, uuid) from public, anon;
grant execute on function unlink_parent(uuid, uuid) to authenticated;

-- The parent functions now go through token_student(), so a closed link stops strangers.
create or replace function parent_view(token text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'student', json_build_object('name', st.name, 'name_ar', st.name_ar, 'parent_lang', st.parent_lang),
    'halaqa', json_build_object('id', h.id, 'name', h.name, 'name_ar', h.name_ar, 'program', h.program, 'qaida_lessons', h.qaida_lessons, 'parts', h.parts),
    'school', (select json_build_object('name', sc.name, 'name_ar', sc.name_ar) from schools sc where sc.id = h.school_id),
    'teachers', coalesce((select json_agg(t.name) from halaqa_teachers ht join teachers t on t.id = ht.teacher_id where ht.halaqa_id = h.id), '[]'::json),
    'sessions', coalesce((
      select json_agg(x order by x.date desc, x.created_at desc) from (
        select s.*, (select json_agg(p) from session_parts p where p.session_id = s.id) as parts
        from sessions s where s.student_id = st.id
        order by s.date desc, s.created_at desc
      ) x
    ), '[]'::json),
    'attendance', coalesce((
      select json_agg(json_build_object('date', a.date, 'status', a.status) order by a.date desc)
      from attendance a where a.student_id = st.id
    ), '[]'::json),
    'link_closed', st.link_closed
  )
  from students st join halaqat h on h.id = st.halaqa_id
  where st.id = token_student(token);
$$;

create or replace function parent_ack(token text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
  last timestamptz;
begin
  sid := token_student(token);
  if sid is null then return null; end if;
  select max(seen_at) into last from parent_seen where student_id = sid;
  if last is not null and last > now() - interval '1 hour' then return last; end if;
  insert into parent_seen (student_id) values (sid) returning seen_at into last;
  return last;
end $$;

create or replace function push_subscribe(token text, endpoint text, p256dh text, auth text, lang text default 'en') returns boolean
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  sid := token_student(token);
  if sid is null then return false; end if;
  insert into push_subscriptions (student_id, endpoint, p256dh, auth, lang)
  values (sid, endpoint, p256dh, auth, case when lang = 'ar' then 'ar' else 'en' end)
  on conflict (endpoint) do update set student_id = excluded.student_id, p256dh = excluded.p256dh,
    auth = excluded.auth, lang = excluded.lang, revoked_at = null;
  return true;
end $$;

create or replace function parent_awards(token text, today date default current_date) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  me_id uuid;
  h_id uuid;
  aw text;
  r record;
  pick uuid;
  first_id uuid;
  taken uuid[] := '{}';
  won text[] := '{}';
begin
  select id, halaqa_id into me_id, h_id from students where id = token_student(token);
  if me_id is null then return '[]'::json; end if;
  foreach aw in array array['bestOverall', 'bestRecitation', 'bestAkhlaq', 'mostImproved'] loop
    pick := null;
    first_id := null;
    for r in
      select c.student_id from award_candidates(h_id, today) c
      where c.award = aw
      order by c.v desc, c.student_id::text collate "C"
    loop
      if first_id is null then first_id := r.student_id; end if;
      if not (r.student_id = any(taken)) then pick := r.student_id; exit; end if;
    end loop;
    if pick is null then pick := first_id; end if;
    if pick is not null then
      taken := taken || pick;
      if pick = me_id then won := won || aw; end if;
    end if;
  end loop;
  return to_json(won);
end;
$$;

-- AI daily limit: the day starts at midnight New York time (not 7 pm, as with UTC).
create or replace function ai_take(uid uuid, max_per_day int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  n int;
  d date := (now() at time zone 'America/New_York')::date;
begin
  if not exists (select 1 from school_members where teacher_id = uid) then return false; end if;
  insert into ai_usage (teacher_id, day, count) values (uid, d, 1)
  on conflict (teacher_id, day) do update set count = ai_usage.count + 1
  returning count into n;
  return n <= max_per_day;
end $$;

-- Added later by migration_014_qaida_levels.sql (first lesson of a Qaida halaqa):
-- Migration 014 (additive only): a Noorani Qaida halaqa can cover part of the book (a level),
-- for example level 1 = lessons 1 to 3, level 2 = 4 to 9, level 3 = 10 to 18.
-- qaida_lessons (already there) is the LAST lesson of the halaqa; qaida_start is the FIRST.
-- Default 1, so every existing halaqa stays exactly as it was. No row is changed or removed.

alter table halaqat add column if not exists qaida_start smallint not null default 1;

-- Parents' page needs the first lesson too (same function as migration_013, one field added).
create or replace function parent_view(token text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'student', json_build_object('name', st.name, 'name_ar', st.name_ar, 'parent_lang', st.parent_lang),
    'halaqa', json_build_object('id', h.id, 'name', h.name, 'name_ar', h.name_ar, 'program', h.program, 'qaida_lessons', h.qaida_lessons, 'qaida_start', h.qaida_start, 'parts', h.parts),
    'school', (select json_build_object('name', sc.name, 'name_ar', sc.name_ar) from schools sc where sc.id = h.school_id),
    'teachers', coalesce((select json_agg(t.name) from halaqa_teachers ht join teachers t on t.id = ht.teacher_id where ht.halaqa_id = h.id), '[]'::json),
    'sessions', coalesce((
      select json_agg(x order by x.date desc, x.created_at desc) from (
        select s.*, (select json_agg(p) from session_parts p where p.session_id = s.id) as parts
        from sessions s where s.student_id = st.id
        order by s.date desc, s.created_at desc
      ) x
    ), '[]'::json),
    'attendance', coalesce((
      select json_agg(json_build_object('date', a.date, 'status', a.status) order by a.date desc)
      from attendance a where a.student_id = st.id
    ), '[]'::json),
    'link_closed', st.link_closed
  )
  from students st join halaqat h on h.id = st.halaqa_id
  where st.id = token_student(token);
$$;
