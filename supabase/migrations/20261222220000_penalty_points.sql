-- The shootout winner after a draw gets 1 extra Goal Point (owner's request, 22 December 2026).
-- Ratings still treat the match as a draw. Group games now pass the shootout winner to the global
-- table, so its points match the group tables. Challenges have no shootout.

drop function public.gn_global_results();
create function public.gn_global_results()
returns table (id text, a uuid, b uuid, goals_a int, goals_b int, half_length int, confirmed_at timestamptz, penalty text)
language sql stable security definer set search_path = '' as $$
  select c.id::text, c.from_user, c.to_user, c.goals_from, c.goals_to, c.half_length, c.confirmed_at, null::text
  from public.challenges c
  where c.status = 'done'
  union all
  select 'g:' || m.id::text, pa.user_id, pb.user_id, m.goals_a, m.goals_b, m.half_length,
         coalesce(m.confirmed_at, m.played_at + interval '24 hours'),
         case when m.goals_a = m.goals_b then m.penalty_winner end
  from public.matches m
  join public.players pa on pa.id = m.side_a[1]
  join public.players pb on pb.id = m.side_b[1]
  where cardinality(m.side_a) = 1 and cardinality(m.side_b) = 1
    and pa.user_id is not null and pb.user_id is not null and pa.user_id <> pb.user_id
    and m.disputed_at is null
    and (m.confirmed_at is not null or m.played_at <= now() - interval '24 hours')
$$;
revoke all on function public.gn_global_results() from public, anon, authenticated;

create or replace function public.global_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'country', coalesce(pp.country, '')))
      from public.profiles p left join public.private_profiles pp on pp.id = p.id
      where p.public_profile
    ), '[]'),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', r.id, 'a', r.a, 'b', r.b, 'goalsA', r.goals_a, 'goalsB', r.goals_b,
          'halfLength', r.half_length, 'confirmedAt', r.confirmed_at, 'penalty', r.penalty
        ) order by r.confirmed_at, r.id)
      from public.gn_global_results() r
    ), '[]')
  )
$$;

create or replace function public.public_global_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  with ids as (
    select p.id, case when p.public_profile then p.id::text else md5('anon:' || p.id::text) end as shown
    from public.profiles p
  )
  select jsonb_build_object(
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id::text, 'username', p.username, 'country', coalesce(pp.country, '')))
      from public.profiles p left join public.private_profiles pp on pp.id = p.id
      where p.public_profile
    ), '[]'),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', md5(r.id), 'a', a.shown, 'b', b.shown, 'goalsA', r.goals_a, 'goalsB', r.goals_b,
          'halfLength', r.half_length, 'confirmedAt', r.confirmed_at, 'penalty', r.penalty
        ) order by r.confirmed_at, r.id)
      from public.gn_global_results() r
      join ids a on a.id = r.a
      join ids b on b.id = r.b
    ), '[]')
  )
$$;
