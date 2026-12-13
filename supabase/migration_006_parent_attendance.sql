-- Migration 006 (no data change): parent_view() also returns the child's attendance,
-- so parents see present / late / absent days. Only the function is replaced.
create or replace function parent_view(token text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'student', json_build_object('name', st.name, 'name_ar', st.name_ar, 'parent_lang', st.parent_lang),
    'halaqa', json_build_object('id', h.id, 'name', h.name, 'name_ar', h.name_ar, 'program', h.program, 'qaida_lessons', h.qaida_lessons),
    'school', (select json_build_object('name', sc.name, 'name_ar', sc.name_ar) from schools sc where sc.id = h.school_id),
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
    ), '[]'::json)
  )
  from students st join halaqat h on h.id = st.halaqa_id
  where st.parent_token = token;
$$;
