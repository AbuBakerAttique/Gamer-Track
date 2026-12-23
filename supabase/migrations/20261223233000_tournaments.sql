-- Tournament night: a 1v1 knockout for one evening.
--   * An admin starts one with 2 to 32 players in seed order (the app seeds by rating or at
--     random). One open tournament per group at a time.
--   * The bracket is the next power of two; the top seeds get byes. The app works the bracket
--     out from the seeds and the results, like the tables.
--   * Each tournament match is a normal match (it counts for ratings, streaks and badges),
--     linked to its place in the bracket. A level match needs a penalty winner.
--   * Admins and the two players enter a result. Recording the final ends the tournament.
--   * A result that a later round depends on cannot change its winner or be deleted, so the
--     bracket never contradicts itself. Admins can cancel a tournament; its matches stay.

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  -- Player ids, best seed first.
  seeds uuid[] not null check (cardinality(seeds) between 2 and 32),
  half_length int not null check (half_length in (3, 4, 5, 6)),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  cancelled_at timestamptz
);
create unique index tournaments_one_open on public.tournaments (group_id) where ended_at is null and cancelled_at is null;
create index tournaments_group on public.tournaments (group_id, created_at);

-- Where a match sits in a bracket: round 0 is the first round, pos counts from the top.
create table public.tournament_matches (
  match_id uuid primary key references public.matches (id) on delete cascade,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  round int not null check (round between 0 and 4),
  pos int not null check (pos between 0 and 15),
  unique (tournament_id, round, pos)
);
create index tournament_matches_group on public.tournament_matches (group_id);

alter table public.tournaments enable row level security;
alter table public.tournament_matches enable row level security;
revoke all on public.tournaments, public.tournament_matches from anon, authenticated;
grant select on public.tournaments, public.tournament_matches to authenticated;

create policy "members read tournaments" on public.tournaments for select to authenticated
  using (public.gn_level(group_id) is not null);
create policy "members read tournament matches" on public.tournament_matches for select to authenticated
  using (public.gn_level(group_id) is not null);

create trigger broadcast after insert or update or delete on public.tournaments for each row execute function public.gn_broadcast();
create trigger broadcast after insert or update or delete on public.tournament_matches for each row execute function public.gn_broadcast();

-- Rounds in a bracket of n players: 2 -> 1, 3..4 -> 2, 5..8 -> 3, and so on.
create function public.gn_rounds(n int) returns int
language sql immutable set search_path = '' as $$
  select ceil(log(2, greatest(n, 2)::numeric))::int
$$;

-- 'a' or 'b' for the side that won (a level match goes to the penalty winner), else null.
create function public.gn_winner(goals_a int, goals_b int, penalty_winner text) returns text
language sql immutable set search_path = '' as $$
  select case when goals_a > goals_b then 'a' when goals_b > goals_a then 'b' else penalty_winner end
$$;

create function public.gn_tournament(tournament_id uuid) returns public.tournaments
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.tournaments;
begin
  select * into t from public.tournaments where id = tournament_id;
  if t.id is null then perform public.gn_fail('P0002', 'Tournament not found'); end if;
  return t;
end $$;

create function public.start_tournament(g uuid, name text, seeds uuid[], half_length int default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  clean text := public.gn_text(name, 'Tournament name', 40);
  n int := coalesce(cardinality(seeds), 0);
  half int;
  pid uuid;
  made uuid;
begin
  perform public.gn_require(g, 'admin');
  if n not between 2 and 32 then perform public.gn_fail('22023', 'A tournament has 2 to 32 players'); end if;
  if (select count(distinct x) from unnest(seeds) x) <> n then perform public.gn_fail('22023', 'A player can only be in a tournament once'); end if;
  foreach pid in array seeds loop
    if not exists (select 1 from public.players where id = pid and group_id = g and removed_at is null) then
      perform public.gn_fail('22023', 'Unknown player');
    end if;
  end loop;
  half := coalesce(half_length, (select default_half_length from public.groups where id = g));
  if half not in (3, 4, 5, 6) then perform public.gn_fail('22023', 'Half length must be 3, 4, 5 or 6 minutes'); end if;
  if exists (select 1 from public.tournaments where group_id = g and ended_at is null and cancelled_at is null) then
    perform public.gn_fail('23505', 'This group already has a tournament going');
  end if;
  insert into public.tournaments (group_id, name, seeds, half_length, created_by)
  values (g, clean, seeds, half, auth.uid()) returning id into made;
  return made;
end $$;

create function public.cancel_tournament(tournament_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments := public.gn_tournament(tournament_id);
begin
  perform public.gn_require(t.group_id, 'admin');
  if t.ended_at is not null or t.cancelled_at is not null then perform public.gn_fail('22023', 'This tournament is already over'); end if;
  update public.tournaments set cancelled_at = now() where id = t.id;
end $$;

-- Records the match at one place in the bracket. The app sends the two players it worked out
-- for that place; the database checks they are in the tournament, that neither has already
-- been knocked out, and that the place is free.
create function public.record_tournament_match(
  tournament_id uuid, round int, pos int, player_a uuid, player_b uuid,
  goals_a int, goals_b int, penalty_winner text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments := public.gn_tournament(tournament_id);
  rounds int := public.gn_rounds(cardinality(t.seeds));
  made uuid;
begin
  perform public.gn_require(t.group_id);
  if t.ended_at is not null or t.cancelled_at is not null then perform public.gn_fail('22023', 'This tournament is over'); end if;
  if round is null or pos is null or round not between 0 and rounds - 1 or pos not between 0 and (1 << (rounds - 1 - round)) - 1 then
    perform public.gn_fail('22023', 'That is not a place in this bracket');
  end if;
  if not (player_a = any (t.seeds)) or not (player_b = any (t.seeds)) or player_a = player_b then
    perform public.gn_fail('22023', 'Both players must be in the tournament');
  end if;
  if exists (select 1 from public.tournament_matches tm where tm.tournament_id = t.id and tm.round = record_tournament_match.round and tm.pos = record_tournament_match.pos) then
    perform public.gn_fail('23505', 'That match has already been played');
  end if;
  -- Nobody plays on after losing.
  if exists (
    select 1 from public.tournament_matches tm join public.matches m on m.id = tm.match_id
    where tm.tournament_id = t.id and (
      (m.side_a[1] in (player_a, player_b) and public.gn_winner(m.goals_a, m.goals_b, m.penalty_winner) = 'b') or
      (m.side_b[1] in (player_a, player_b) and public.gn_winner(m.goals_a, m.goals_b, m.penalty_winner) = 'a'))
  ) then
    perform public.gn_fail('22023', 'One of these players is already out');
  end if;
  if exists (
    select 1 from public.tournament_matches tm join public.matches m on m.id = tm.match_id
    where tm.tournament_id = t.id and tm.round = record_tournament_match.round and (m.side_a || m.side_b) && array[player_a, player_b]
  ) then
    perform public.gn_fail('22023', 'One of these players has already played this round');
  end if;
  if goals_a is not null and goals_a = goals_b and penalty_winner is null then
    perform public.gn_fail('22023', 'A knockout match needs a winner: pick who won on penalties');
  end if;

  made := public.save_match(t.group_id, null, array[player_a], array[player_b], goals_a, goals_b, t.half_length, '', '', penalty_winner);
  insert into public.tournament_matches (match_id, tournament_id, group_id, round, pos)
  values (made, t.id, t.group_id, record_tournament_match.round, record_tournament_match.pos);
  if record_tournament_match.round = rounds - 1 then
    update public.tournaments set ended_at = now() where id = t.id;
  end if;
  return made;
end $$;

-- Keeps the bracket consistent when a tournament match is edited or deleted: it always needs a
-- winner, and once a later round has been played the winner cannot change. Deleting the final
-- reopens the tournament.
create function public.gn_guard_tournament_match() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  tm public.tournament_matches;
  t public.tournaments;
  later boolean;
begin
  -- Deleting the whole group takes its matches with it.
  if not exists (select 1 from public.groups where id = old.group_id) then return coalesce(new, old); end if;
  select * into tm from public.tournament_matches where match_id = old.id;
  if tm.match_id is null then return coalesce(new, old); end if;
  select exists (
    select 1 from public.tournament_matches x join public.matches m on m.id = x.match_id
    where x.tournament_id = tm.tournament_id and x.round > tm.round
      and (m.side_a || m.side_b) && (old.side_a || old.side_b)
  ) into later;
  select * into t from public.tournaments where id = tm.tournament_id;

  if tg_op = 'DELETE' then
    if later then perform public.gn_fail('22023', 'A later round of the tournament depends on this match'); end if;
    update public.tournaments x set ended_at = null
    where x.id = tm.tournament_id and x.cancelled_at is null and tm.round = public.gn_rounds(cardinality(x.seeds)) - 1;
    return old;
  end if;

  if public.gn_winner(new.goals_a, new.goals_b, new.penalty_winner) is null then
    perform public.gn_fail('22023', 'A knockout match needs a winner: pick who won on penalties');
  end if;
  -- The players are set by the bracket. They change only once the tournament is over, when a
  -- guest is merged into their account.
  if (new.side_a <> old.side_a or new.side_b <> old.side_b) and t.ended_at is null and t.cancelled_at is null then
    perform public.gn_fail('22023', 'The players of a tournament match cannot change');
  end if;
  if later and public.gn_winner(new.goals_a, new.goals_b, new.penalty_winner) <> public.gn_winner(old.goals_a, old.goals_b, old.penalty_winner) then
    perform public.gn_fail('22023', 'A later round of the tournament depends on this result: the winner cannot change');
  end if;
  return new;
end $$;

create trigger guard_tournament before update or delete on public.matches
  for each row execute function public.gn_guard_tournament_match();

-- A player still in an open tournament cannot be merged away.
create function public.gn_guard_tournament_player() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.groups where id = old.group_id) and exists (
    select 1 from public.tournaments t
    where t.group_id = old.group_id and t.ended_at is null and t.cancelled_at is null and old.id = any (t.seeds)
  ) then
    perform public.gn_fail('22023', old.name || ' is in a tournament that is still going. Finish or cancel it first.');
  end if;
  return old;
end $$;

create trigger guard_tournament before delete on public.players
  for each row execute function public.gn_guard_tournament_player();

revoke all on function
  public.gn_rounds(int), public.gn_winner(int, int, text), public.gn_tournament(uuid),
  public.start_tournament(uuid, text, uuid[], int), public.cancel_tournament(uuid),
  public.record_tournament_match(uuid, int, int, uuid, uuid, int, int, text),
  public.gn_guard_tournament_match(), public.gn_guard_tournament_player()
from public, anon;
grant execute on function
  public.start_tournament(uuid, text, uuid[], int), public.cancel_tournament(uuid),
  public.record_tournament_match(uuid, int, int, uuid, uuid, int, int, text)
to authenticated;
