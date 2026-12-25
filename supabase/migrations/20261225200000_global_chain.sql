-- Global Chain Five table (owner's request, 25 December 2026): the global top players table gets a
-- FIFA / Chain Five choice. This returns every won Chain Five game for the table, with only players
-- who turned on their public profile named: anyone else's seat is '' (still counted for their team's
-- seat order, never shown). The points (5 a line, +5 for the win, -5 for a loss) are worked out in
-- frontend/src/lib/game/chain.ts (chainTable), the same as in a group. Read only; changes no data.

create function public.public_chain_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', md5(g.id::text),
        'seats', (
          select coalesce(jsonb_agg(case when p.public_profile then s.uid::text else '' end order by s.n), '[]')
          from unnest(g.seats) with ordinality as s(uid, n)
          left join public.profiles p on p.id = s.uid
        ),
        'teams', g.teams,
        -- Only the team of each line: where the chips were is not needed.
        'lines', (select coalesce(jsonb_agg(jsonb_build_object('team', l -> 'team', 'cells', '[]'::jsonb)), '[]') from jsonb_array_elements(g.lines) l),
        'winner', g.winner,
        'finishedAt', g.finished_at
      ) order by g.finished_at)
    from public.chain_games g
    where g.status = 'done' and g.winner is not null
  ), '[]')
$$;

revoke all on function public.public_chain_data() from public;
grant execute on function public.public_chain_data() to anon, authenticated;
