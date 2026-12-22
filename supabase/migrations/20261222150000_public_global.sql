-- The global table for visitors who are not signed in (landing page).
-- Same data as global_data(), but only what is safe to show anyone: usernames and countries
-- of players with a public profile, and confirmed challenge scores. Players without a public
-- profile still count towards ratings, so their results stay in, under an anonymous id.
create function public.public_global_data() returns jsonb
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
          'id', md5(c.id::text), 'a', a.shown, 'b', b.shown, 'goalsA', c.goals_from, 'goalsB', c.goals_to,
          'halfLength', c.half_length, 'confirmedAt', c.confirmed_at
        ) order by c.confirmed_at, c.id)
      from public.challenges c
      join ids a on a.id = c.from_user
      join ids b on b.id = c.to_user
      where c.status = 'done'
    ), '[]')
  )
$$;

revoke all on function public.public_global_data() from public;
grant execute on function public.public_global_data() to anon, authenticated;
