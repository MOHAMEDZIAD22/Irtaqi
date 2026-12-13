-- Migration 011 (no data touched): spread the weekly awards.
-- Only replaces the parent_awards function and adds a helper. No table, column or row changes.
-- Same rule as js/stats.js leaderboard(): awards are given in the order
-- bestOverall, bestRecitation, bestAkhlaq, mostImproved; a student who already won one is
-- skipped unless nobody else qualifies. Ties go to the smaller id (text order).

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
