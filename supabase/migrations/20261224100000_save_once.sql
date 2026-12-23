-- Saving a new result twice records it once (issue #19).
--
-- A new match or card result can now carry the id the phone chose for it (new_id). Sending
-- the same new result again, after a double tap or a retry on a bad connection, returns the
-- saved one instead of adding a second. Without new_id, everything works as before.
-- The functions get a new parameter, so they are replaced: same bodies otherwise as in
-- 20261221170000_rules.sql and 20261223090000_card_games.sql.

drop function public.save_match(uuid, uuid, uuid[], uuid[], int, int, int, text, text, text);
drop function public.save_card_result(uuid, uuid, uuid, uuid[]);

create function public.save_match(
  g uuid, match_id uuid, side_a uuid[], side_b uuid[], goals_a int, goals_b int,
  half_length int default null, club_a text default '', club_b text default '', penalty_winner text default null,
  new_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.players := public.gn_require(g);
  existing public.matches;
  live public.sessions := public.gn_live_session(g);
  added int;
  everyone uuid[] := coalesce(side_a, '{}') || coalesce(side_b, '{}');
  already uuid[] := '{}';
  p public.players;
  pid uuid;
  half int;
  id uuid := coalesce(match_id, new_id, gen_random_uuid());
begin
  if match_id is not null then
    if me.role <> 'admin' then perform public.gn_fail('42501', 'Only an admin can do that'); end if;
    select * into existing from public.matches m where m.id = match_id and m.group_id = g;
    if existing.id is null then perform public.gn_fail('P0002', 'Match not found'); end if;
    already := existing.side_a || existing.side_b;
  elsif me.role <> 'admin' and not (me.id = any (everyone)) then
    perform public.gn_fail('42501', 'You can only enter a result for a match you played in');
  end if;
  -- The same new result sent again (a double tap, or a retry after a dropped connection):
  -- it is already saved, so say so instead of saving it twice.
  if match_id is null and new_id is not null then
    select * into existing from public.matches m where m.id = new_id;
    if existing.id is not null then
      if existing.group_id = g and existing.created_by = auth.uid() then return existing.id; end if;
      perform public.gn_fail('23505', 'This result was already saved');
    end if;
  end if;

  if coalesce(cardinality(side_a), 0) not in (1, 2) or cardinality(side_a) <> coalesce(cardinality(side_b), 0) then
    perform public.gn_fail('22023', 'Matches are 1v1 or 2v2');
  end if;
  if (select count(distinct x) from unnest(everyone) x) <> cardinality(everyone) then
    perform public.gn_fail('22023', 'A player can only be in a match once');
  end if;
  foreach pid in array everyone loop
    select * into p from public.players where players.id = pid and group_id = g;
    if p.id is null then perform public.gn_fail('22023', 'Unknown player'); end if;
    if p.removed_at is not null and not (pid = any (already)) then
      perform public.gn_fail('22023', p.name || ' has been removed from the group');
    end if;
  end loop;
  if goals_a is null or goals_b is null or goals_a not between 0 and 99 or goals_b not between 0 and 99 then
    perform public.gn_fail('22023', 'Goals must be whole numbers from 0 to 99');
  end if;
  half := coalesce(half_length, existing.half_length, (select default_half_length from public.groups where groups.id = g));
  if half not in (3, 4, 5, 6) then perform public.gn_fail('22023', 'Half length must be 3, 4, 5 or 6 minutes'); end if;
  if penalty_winner is not null and penalty_winner not in ('a', 'b') then
    perform public.gn_fail('22023', 'Penalty winner must be side a or b');
  end if;
  if penalty_winner is not null and goals_a <> goals_b then
    perform public.gn_fail('22023', 'A penalty winner is only noted when the match is level');
  end if;

  if match_id is null then
    insert into public.matches (id, group_id, session_id, side_a, side_b, goals_a, goals_b, half_length, club_a, club_b, penalty_winner, created_by)
    values (id, g, live.id, side_a, side_b, goals_a, goals_b, half, left(trim(coalesce(club_a, '')), 40), left(trim(coalesce(club_b, '')), 40), penalty_winner, auth.uid())
    -- Two copies sent at the same moment both pass the check above: the second one lands here.
    on conflict on constraint matches_pkey do nothing;
    get diagnostics added = row_count;
    if added = 0 then
      select * into existing from public.matches m where m.id = save_match.new_id;
      if existing.group_id = g and existing.created_by = auth.uid() then return existing.id; end if;
      perform public.gn_fail('23505', 'This result was already saved');
    end if;
    -- Saving a match uses up any skip.
    if live.id is not null and cardinality(live.skipped) > 0 then
      update public.sessions set skipped = '{}' where sessions.id = live.id;
    end if;
  else
    update public.matches m set side_a = save_match.side_a, side_b = save_match.side_b, goals_a = save_match.goals_a, goals_b = save_match.goals_b,
      half_length = half, club_a = left(trim(coalesce(save_match.club_a, '')), 40), club_b = left(trim(coalesce(save_match.club_b, '')), 40),
      penalty_winner = save_match.penalty_winner, updated_at = now()
    where m.id = match_id;
  end if;
  return id;
end $$;


create function public.save_card_result(g uuid, result_id uuid, game_id uuid, placings uuid[], new_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.players := public.gn_require(g);
  gm public.games := public.gn_game(game_id);
  existing public.card_results;
  added int;
  already uuid[] := '{}';
  p public.players;
  pid uuid;
  id uuid := coalesce(result_id, new_id, gen_random_uuid());
  n int := coalesce(cardinality(placings), 0);
begin
  if gm.group_id <> g then perform public.gn_fail('P0002', 'Game not found'); end if;
  if result_id is not null then
    if me.role <> 'admin' then perform public.gn_fail('42501', 'Only an admin can do that'); end if;
    select * into existing from public.card_results r where r.id = result_id and r.group_id = g;
    if existing.id is null then perform public.gn_fail('P0002', 'Result not found'); end if;
    already := existing.placings;
  else
    if gm.archived_at is not null then perform public.gn_fail('22023', gm.name || ' has been removed from the group''s games'); end if;
    if me.role <> 'admin' and not (me.id = any (coalesce(placings, '{}'))) then
      perform public.gn_fail('42501', 'You can only enter a result for a game you played in');
    end if;
    -- The same new result sent again: already saved, so say so instead of saving it twice.
    if new_id is not null then
      select * into existing from public.card_results r where r.id = new_id;
      if existing.id is not null then
        if existing.group_id = g and existing.created_by = auth.uid() then return existing.id; end if;
        perform public.gn_fail('23505', 'This result was already saved');
      end if;
    end if;
  end if;

  if gm.format = 'teams' and n <> 4 then perform public.gn_fail('22023', 'Pick the winning pair and the losing pair'); end if;
  if gm.format = 'ffa' and n not between 2 and 8 then perform public.gn_fail('22023', 'Pick 2 to 8 players, in the order they finished'); end if;
  if (select count(distinct x) from unnest(placings) x) <> n then
    perform public.gn_fail('22023', 'A player can only be in a game once');
  end if;
  foreach pid in array placings loop
    select * into p from public.players where players.id = pid and group_id = g;
    if p.id is null then perform public.gn_fail('22023', 'Unknown player'); end if;
    if p.removed_at is not null and not (pid = any (already)) then
      perform public.gn_fail('22023', p.name || ' has been removed from the group');
    end if;
  end loop;

  if result_id is null then
    insert into public.card_results (id, group_id, game_id, session_id, placings, created_by)
    values (id, g, gm.id, (public.gn_live_session(g)).id, placings, auth.uid())
    on conflict on constraint card_results_pkey do nothing;
    get diagnostics added = row_count;
    if added = 0 then
      select * into existing from public.card_results r where r.id = save_card_result.new_id;
      if existing.group_id = g and existing.created_by = auth.uid() then return existing.id; end if;
      perform public.gn_fail('23505', 'This result was already saved');
    end if;
  else
    update public.card_results r set game_id = gm.id, placings = save_card_result.placings, updated_at = now()
    where r.id = result_id;
  end if;
  return id;
end $$;


revoke all on function
  public.save_match(uuid, uuid, uuid[], uuid[], int, int, int, text, text, text, uuid),
  public.save_card_result(uuid, uuid, uuid, uuid[], uuid)
from public, anon, authenticated;
grant execute on function
  public.save_match(uuid, uuid, uuid[], uuid[], int, int, int, text, text, text, uuid),
  public.save_card_result(uuid, uuid, uuid, uuid[], uuid)
to authenticated;
