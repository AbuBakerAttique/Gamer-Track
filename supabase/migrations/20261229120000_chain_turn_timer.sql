-- Chain Five: a time limit per turn (owner's request, 29 December 2026). A player who stops playing
-- held the game up forever. Now each game has a time per turn, picked by the host in the lobby:
-- 10 minutes, 1 hour, 12 hours (the default) or 1 day, or no limit. Once someone's time is up,
-- anyone else in the game (or an admin) can skip their turn; the next player then gets their
-- "your turn" notification as usual. Nothing runs on a timer: the skip is a tap, checked here.

alter table public.chain_games
  add column turn_limit int default 720 check (turn_limit in (10, 60, 720, 1440)),
  add column turn_started_at timestamptz not null default now();
-- Games already on: their current turn started at their last change.
update public.chain_games set turn_started_at = updated_at;

-- Every turn starts its clock: when the game starts, and whenever the turn passes.
create function public.gn_chain_turn_clock() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.turn is distinct from old.turn or new.status is distinct from old.status then
    new.turn_started_at := now();
  end if;
  return new;
end $$;
create trigger turn_clock before update on public.chain_games for each row execute function public.gn_chain_turn_clock();

-- The host (or an admin) sets the time per turn before the game starts. Null: no limit.
create function public.chain_set_turn_limit(game uuid, minutes int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain(game);
begin
  if g.status <> 'lobby' then perform public.gn_fail('22023', 'The time per turn is set before the game starts'); end if;
  if g.created_by is distinct from auth.uid() and public.gn_level(g.group_id) <> 'admin' then
    perform public.gn_fail('42501', 'Only whoever made the game, or an admin, can set the time per turn');
  end if;
  if minutes is not null and minutes not in (10, 60, 720, 1440) then
    perform public.gn_fail('22023', 'Pick 10 minutes, 1 hour, 12 hours, 1 day, or no limit');
  end if;
  update public.chain_games set turn_limit = minutes, updated_at = now() where id = g.id;
end $$;

-- As before (20261226110000_chain_players_who_left.sql), and also once a player's time is up.
create or replace function public.chain_skip(game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain(game);
  away uuid;
  reason text;
begin
  if g.status <> 'playing' then perform public.gn_fail('22023', 'The game is not on'); end if;
  if not auth.uid() = any (g.seats) and public.gn_level(g.group_id) <> 'admin' then
    perform public.gn_fail('42501', 'Only players in this game can skip a turn');
  end if;
  away := g.seats[g.turn + 1];
  if away = auth.uid() then perform public.gn_fail('22023', 'It''s your turn: play a card'); end if;
  if not public.gn_chain_member(g.group_id, away) then
    reason := 'left';
  elsif g.turn_limit is not null and now() >= g.turn_started_at + make_interval(mins => g.turn_limit) then
    reason := 'time';
  elsif g.turn_limit is null then
    perform public.gn_fail('22023', 'This game has no time limit: wait for their move');
  else
    perform public.gn_fail('22023', 'They still have time: wait for their move');
  end if;
  update public.chain_games
  set turn = (g.turn + 1) % cardinality(g.seats),
    dead_used = false,
    last_move = jsonb_build_object('seat', g.turn, 'card', null, 'cell', null, 'kind', 'skip', 'reason', reason),
    updated_at = now()
  where id = g.id;
end $$;

revoke all on function public.gn_chain_turn_clock(), public.chain_set_turn_limit(uuid, int) from public, anon, authenticated;
grant execute on function public.chain_set_turn_limit(uuid, int) to authenticated;
