-- Card games (owner's answers, 23 December 2026).
--
--   * An admin adds a group's games: a name (UNO, Rung...) and a format.
--       ffa:   everyone for themselves, 2 to 8 players, one finishing order.
--       teams: 2 vs 2, one pair wins.
--   * A result records the finishing order only, no points.
--       ffa:   placings = the players from first place to last.
--       teams: placings = the winning pair, then the losing pair (always 4 players).
--   * Admins and the players in the game enter a result; admins edit and delete.
--   * Each game has its own rating table, worked out in the app from history (as for football).
--   * Not in this first version: turn queue, badges, share cards, the global table, confirm
--     and dispute. Football is unchanged.

create table public.games (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  format text not null check (format in ('ffa', 'teams')),
  -- A removed game keeps its results and table; it can no longer be picked for a new result.
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index games_name_unique on public.games (group_id, lower(name)) where archived_at is null;
create index games_group on public.games (group_id);

create table public.card_results (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  session_id uuid references public.sessions (id) on delete set null,
  placings uuid[] not null check (cardinality(placings) between 2 and 8),
  played_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index card_results_group on public.card_results (group_id, played_at);

alter table public.games enable row level security;
alter table public.card_results enable row level security;
revoke all on public.games, public.card_results from anon, authenticated;
grant select on public.games, public.card_results to authenticated;

create policy "members read games" on public.games for select to authenticated
  using (public.gn_level(group_id) is not null);
create policy "members read card results" on public.card_results for select to authenticated
  using (public.gn_level(group_id) is not null);

create trigger broadcast after insert or update or delete on public.games for each row execute function public.gn_broadcast();
create trigger broadcast after insert or update or delete on public.card_results for each row execute function public.gn_broadcast();

-- ---------------------------------------------------------------------------
-- Games
-- ---------------------------------------------------------------------------

create function public.gn_game(game_id uuid) returns public.games
language plpgsql stable security definer set search_path = '' as $$
declare
  gm public.games;
begin
  select * into gm from public.games where id = game_id;
  if gm.id is null then perform public.gn_fail('P0002', 'Game not found'); end if;
  return gm;
end $$;

create function public.gn_check_game_name(g uuid, game_name text, except_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if lower(game_name) = 'football' then perform public.gn_fail('23505', 'Football is already in every group'); end if;
  if exists (
    select 1 from public.games
    where group_id = g and archived_at is null and lower(name) = lower(game_name) and id is distinct from except_id
  ) then
    perform public.gn_fail('23505', game_name || ' is already one of this group''s games');
  end if;
end $$;

create function public.add_game(g uuid, name text, format text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  clean text := public.gn_text(name, 'Game name', 30);
  made uuid;
begin
  perform public.gn_require(g, 'admin');
  if format is null or format not in ('ffa', 'teams') then
    perform public.gn_fail('22023', 'Pick everyone for themselves or 2 vs 2');
  end if;
  perform public.gn_check_game_name(g, clean, null);
  if (select count(*) from public.games where group_id = g and archived_at is null) >= 20 then
    perform public.gn_fail('22023', 'A group can have up to 20 games');
  end if;
  insert into public.games (group_id, name, format) values (g, clean, add_game.format) returning id into made;
  return made;
end $$;

create function public.rename_game(game_id uuid, name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  gm public.games := public.gn_game(game_id);
  clean text := public.gn_text(name, 'Game name', 30);
begin
  perform public.gn_require(gm.group_id, 'admin');
  if gm.archived_at is null then perform public.gn_check_game_name(gm.group_id, clean, gm.id); end if;
  update public.games set name = clean where id = gm.id;
end $$;

-- A game with no results is deleted; one with results is kept, for its table and history.
create function public.remove_game(game_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  gm public.games := public.gn_game(game_id);
begin
  perform public.gn_require(gm.group_id, 'admin');
  if exists (select 1 from public.card_results where card_results.game_id = gm.id) then
    update public.games set archived_at = coalesce(archived_at, now()) where id = gm.id;
  else
    delete from public.games where id = gm.id;
  end if;
end $$;

create function public.restore_game(game_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  gm public.games := public.gn_game(game_id);
begin
  perform public.gn_require(gm.group_id, 'admin');
  perform public.gn_check_game_name(gm.group_id, gm.name, gm.id);
  update public.games set archived_at = null where id = gm.id;
end $$;

-- ---------------------------------------------------------------------------
-- Results
-- ---------------------------------------------------------------------------

-- Enters a new result (result_id null) or edits one. Admins enter or edit any result; a member
-- may enter a result only for a game they played in, and cannot edit.
create function public.save_card_result(g uuid, result_id uuid, game_id uuid, placings uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.players := public.gn_require(g);
  gm public.games := public.gn_game(game_id);
  existing public.card_results;
  already uuid[] := '{}';
  p public.players;
  pid uuid;
  id uuid := coalesce(result_id, gen_random_uuid());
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
    values (id, g, gm.id, (public.gn_live_session(g)).id, placings, auth.uid());
  else
    update public.card_results r set game_id = gm.id, placings = save_card_result.placings, updated_at = now()
    where r.id = result_id;
  end if;
  return id;
end $$;

create function public.delete_card_result(result_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.card_results;
begin
  select * into r from public.card_results where id = result_id;
  if r.id is null then perform public.gn_fail('P0002', 'Result not found'); end if;
  perform public.gn_require(r.group_id, 'admin');
  delete from public.card_results where id = r.id;
end $$;

-- ---------------------------------------------------------------------------
-- Merging a guest also moves their card results (and is refused when the two played the
-- same card game). Same as 20261222120000_confirm_ready_global.sql otherwise.
-- ---------------------------------------------------------------------------

create or replace function public.merge_players(from_id uuid, into_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  src public.players := public.gn_player(from_id);
  dst public.players := public.gn_player(into_id);
  clashes int;
  dates text;
begin
  perform public.gn_require(src.group_id, 'admin');
  if dst.group_id <> src.group_id then perform public.gn_fail('P0002', 'Player not found'); end if;
  if src.id = dst.id then perform public.gn_fail('22023', 'Pick two different players'); end if;
  if src.user_id is not null then perform public.gn_fail('22023', 'Only a guest can be merged into another player'); end if;
  if dst.removed_at is not null then perform public.gn_fail('22023', 'Add ' || dst.name || ' back first'); end if;
  select count(*), string_agg(to_char(played_at at time zone 'utc', 'DD Mon'), ', ' order by played_at)
    into clashes, dates
  from (
    select played_at from public.matches
    where group_id = src.group_id and src.id = any (side_a || side_b) and dst.id = any (side_a || side_b)
    union all
    select played_at from public.card_results
    where group_id = src.group_id and src.id = any (placings) and dst.id = any (placings)
  ) both_played;
  if clashes > 0 then
    perform public.gn_fail('22023', src.name || ' and ' || dst.name || ' played in the same match ' || clashes
      || case when clashes = 1 then ' time' else ' times' end || ' (' || dates || '). Fix or delete those matches first.');
  end if;

  update public.matches set side_a = array_replace(side_a, src.id, dst.id), side_b = array_replace(side_b, src.id, dst.id)
  where group_id = src.group_id and src.id = any (side_a || side_b);
  update public.card_results set placings = array_replace(placings, src.id, dst.id)
  where group_id = src.group_id and src.id = any (placings);
  update public.sessions set
    present = case when dst.id = any (present) then array_remove(present, src.id) else array_replace(present, src.id, dst.id) end,
    skipped = case when dst.id = any (skipped) then array_remove(skipped, src.id) else array_replace(skipped, src.id, dst.id) end,
    arrivals = case when arrivals ? src.id::text and not arrivals ? dst.id::text
      then (arrivals - src.id::text) || jsonb_build_object(dst.id::text, arrivals -> src.id::text)
      else arrivals - src.id::text end
  where group_id = src.group_id and (src.id = any (present) or src.id = any (skipped) or arrivals ? src.id::text);
  update public.join_requests set claim_player_id = null where claim_player_id = src.id;
  delete from public.shares where group_id = src.group_id and kind = 'season' and split_part(ref, ':', 2) = src.id::text;
  delete from public.players where id = src.id;
end $$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke all on function
  public.gn_game(uuid), public.gn_check_game_name(uuid, text, uuid),
  public.add_game(uuid, text, text), public.rename_game(uuid, text), public.remove_game(uuid), public.restore_game(uuid),
  public.save_card_result(uuid, uuid, uuid, uuid[]), public.delete_card_result(uuid)
from public, anon, authenticated;
grant execute on function
  public.add_game(uuid, text, text), public.rename_game(uuid, text), public.remove_game(uuid), public.restore_game(uuid),
  public.save_card_result(uuid, uuid, uuid, uuid[]), public.delete_card_result(uuid)
to authenticated;
