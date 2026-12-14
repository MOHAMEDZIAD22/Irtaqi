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
