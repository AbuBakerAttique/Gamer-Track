-- Global privacy fix, by Abdul Jalil (branch fix/global-privacy), brought onto main after
-- 20261222220000_penalty_points so the shootout winner keeps its extra Goal Point.
--
-- Before: every confirmed group 1v1 game between two account holders went into the global
-- results, from private groups too and for players who never turned on a public profile,
-- under their real user id. Any signed-in user can read profiles (id, username), so those
-- ids gave away who played whom, the score and when. The landing page's "anonymous" ids
-- were md5('anon:' || id), which anyone with the ids can work out as well.
--
-- Now:
--   * A group game counts globally only while both players have a public profile (which
--     needs the 18+ confirmation). Turning the profile off takes your group games out again.
--   * Challenges still count when one player later hides their profile (both chose global
--     play), but that player is shown under an alias that cannot be worked out from their
--     user id: an HMAC with a secret key only the database can read.
--
-- Written to also apply cleanly where the branch's own migration already ran.

create table if not exists public.gn_secret (
  only_row boolean primary key default true check (only_row),
  key bytea not null default extensions.gen_random_bytes(32)
);
insert into public.gn_secret default values on conflict do nothing;
alter table public.gn_secret enable row level security;
revoke all on public.gn_secret from public, anon, authenticated;
-- No policies and no grants: only security definer functions below read the key.

-- The id the global results show for a user: their user id while their profile is public,
-- otherwise a stable alias that reveals nothing.
create or replace function public.gn_global_id(uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when coalesce((select p.public_profile from public.profiles p where p.id = uid), false) then uid::text
    else 'anon:' || encode(extensions.hmac(convert_to(uid::text, 'utf8'), (select s.key from public.gn_secret s), 'sha256'), 'hex')
  end
$$;

-- Every global result: confirmed challenges, plus group 1v1 games between two players who
-- both have a public profile now. Group games carry the shootout winner after a draw.
drop function if exists public.gn_global_results();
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
  join public.profiles ua on ua.id = pa.user_id and ua.public_profile
  join public.profiles ub on ub.id = pb.user_id and ub.public_profile
  where cardinality(m.side_a) = 1 and cardinality(m.side_b) = 1
    and pa.user_id <> pb.user_id
    and m.disputed_at is null
    and (m.confirmed_at is not null or m.played_at <= now() - interval '24 hours')
$$;

-- Signed-in view: public players by id, everyone else by alias.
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
          'id', r.id, 'a', public.gn_global_id(r.a), 'b', public.gn_global_id(r.b),
          'goalsA', r.goals_a, 'goalsB', r.goals_b,
          'halfLength', r.half_length, 'confirmedAt', r.confirmed_at, 'penalty', r.penalty
        ) order by r.confirmed_at, r.id)
      from public.gn_global_results() r
    ), '[]')
  )
$$;

-- Visitors: the same, with result ids hidden too.
create or replace function public.public_global_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id::text, 'username', p.username, 'country', coalesce(pp.country, '')))
      from public.profiles p left join public.private_profiles pp on pp.id = p.id
      where p.public_profile
    ), '[]'),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', md5(r.id), 'a', public.gn_global_id(r.a), 'b', public.gn_global_id(r.b),
          'goalsA', r.goals_a, 'goalsB', r.goals_b,
          'halfLength', r.half_length, 'confirmedAt', r.confirmed_at, 'penalty', r.penalty
        ) order by r.confirmed_at, r.id)
      from public.gn_global_results() r
    ), '[]')
  )
$$;

-- Internal helpers.
revoke all on function public.gn_global_id(uuid), public.gn_global_results() from public, anon, authenticated;
