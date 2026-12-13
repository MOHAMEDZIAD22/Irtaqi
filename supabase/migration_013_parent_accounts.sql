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
