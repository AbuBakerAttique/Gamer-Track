-- Chain Five: players who leave don't freeze a game (review, 26 December 2026).
--
--   * A player who left the group, was removed, or deleted their account kept their seat, so the game
--     waited for their turn forever. Now anyone in the game (or an admin) can skip that turn.
--   * Starting a game drops anyone in the lobby who has left the group, instead of dealing them in.
--   * Whoever made a game, leaving its lobby, handed nobody the Start button: only an admin could start
--     it. The next player in the lobby is now its host.

-- Whether this user is still in the group.
create function public.gn_chain_member(g uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.players p where p.group_id = g and p.user_id = uid and p.removed_at is null)
$$;

-- Skips the turn of a player who is no longer in the group. Anyone in the game, or an admin.
create function public.chain_skip(game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain(game);
begin
  if g.status <> 'playing' then perform public.gn_fail('22023', 'The game is not on'); end if;
  if not auth.uid() = any (g.seats) and public.gn_level(g.group_id) <> 'admin' then
    perform public.gn_fail('42501', 'Only players in this game can skip a turn');
  end if;
  if public.gn_chain_member(g.group_id, g.seats[g.turn + 1]) then
    perform public.gn_fail('22023', 'They are still in the group: wait for their move');
  end if;
  update public.chain_games
  set turn = (g.turn + 1) % cardinality(g.seats),
    dead_used = false,
    last_move = jsonb_build_object('seat', g.turn, 'card', null, 'cell', null, 'kind', 'skip'),
    updated_at = now()
  where id = g.id;
end $$;

create or replace function public.chain_leave(game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain(game);
  rest uuid[] := array_remove(g.seats, auth.uid());
begin
  if g.status <> 'lobby' then perform public.gn_fail('22023', 'You can only leave before the game starts'); end if;
  if cardinality(rest) = 0 then
    delete from public.chain_games where id = g.id;
  else
    update public.chain_games
    set seats = rest,
      created_by = case when created_by = auth.uid() then rest[1] else created_by end,
      updated_at = now()
    where id = g.id;
  end if;
end $$;

-- As before (20261225120000_chain_five.sql), but anyone who has left the group is dropped first.
create or replace function public.chain_start(game uuid, teams int default 2) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain(game);
  n int;
  h int;
  t int := teams;
  deck text[];
  i int;
begin
  if g.status <> 'lobby' then perform public.gn_fail('22023', 'This game has already started'); end if;
  if g.created_by is distinct from auth.uid() and public.gn_level(g.group_id) <> 'admin' then
    perform public.gn_fail('42501', 'Only whoever made the game, or an admin, can start it');
  end if;
  g.seats := array(
    select s from unnest(g.seats) with ordinality x(s, k) where public.gn_chain_member(g.group_id, s) order by k
  );
  n := cardinality(g.seats);
  h := public.gn_chain_hand_size(n);
  if h is null then perform public.gn_fail('22023', 'Chain Five is for 2, 3, 4, 6, 8, 9, 10 or 12 players'); end if;
  if n <= 3 then
    t := n;
  elsif t not in (2, 3) or n % t <> 0 then
    perform public.gn_fail('22023', n || ' players can''t split evenly into ' || coalesce(t, 0) || ' teams');
  end if;
  deck := array(select x from unnest(public.gn_chain_deck()) x order by random());
  for i in 1..n loop
    insert into public.chain_hands (game_id, user_id, cards) values (g.id, g.seats[i], deck[(i - 1) * h + 1:i * h]);
  end loop;
  deck := deck[n * h + 1:];
  insert into public.chain_private (game_id, deck) values (g.id, deck);
  update public.chain_games
  set status = 'playing', seats = g.seats, teams = t, turn = 0, deck_left = cardinality(deck), updated_at = now()
  where id = g.id;
end $$;

revoke all on function public.gn_chain_member(uuid, uuid), public.chain_skip(uuid) from public, anon, authenticated;
grant execute on function public.chain_skip(uuid) to authenticated;
