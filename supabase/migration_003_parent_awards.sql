-- Migration 003 (additive only): weekly awards for the parent page.
-- Parents cannot read other students, so the database works out the winners
-- and returns ONLY the awards that this parent's child won.
-- Same rules as js/stats.js: last 7 days, at least 2 sessions, overall = 60% recitation
-- + 40% akhlaq, most improved = this week's average minus the 3 weeks before (must be > 0).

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
