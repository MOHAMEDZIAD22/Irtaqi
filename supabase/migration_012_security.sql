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
