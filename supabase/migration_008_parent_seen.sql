-- Migration 008 (additive only): the parent's "I have seen it" button.
-- Parents have no account, so they record it through parent_ack(token) only.
-- Teachers of the student can read when the parent last confirmed.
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
