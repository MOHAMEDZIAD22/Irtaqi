-- Migration 002 (additive only): a teacher who receives a moved student can read
-- the student's whole history, including sessions recorded in the old halaqa.
-- Nothing is dropped or changed; these are two new read-only policies.

create policy "teachers read full history of their current students" on sessions
  for select using (exists (select 1 from students st where st.id = sessions.student_id and teaches(st.halaqa_id)));

create policy "teachers read parts of their current students' history" on session_parts
  for select using (exists (
    select 1 from sessions s join students st on st.id = s.student_id
    where s.id = session_parts.session_id and teaches(st.halaqa_id)));
