-- A level match can record its penalty shootout score, not only who won it (owner's request,
-- 25 December 2026). The winner is worked out from the score. Shootout goals never count as goals:
-- ratings treat the match as a draw, and the winner gets 1 extra Goal Point, as before.

alter table public.matches add column penalties_a int check (penalties_a between 0 and 99),
  add column penalties_b int check (penalties_b between 0 and 99);

-- A shootout score only stands on a level match with a penalty winner: editing or settling the score
-- to a win, or clearing the winner, clears it.
create function public.gn_penalty_score() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.goals_a <> new.goals_b or new.penalty_winner is null then
    new.penalties_a := null;
    new.penalties_b := null;
  end if;
  return new;
end $$;
create trigger matches_penalty_score before insert or update on public.matches
for each row execute function public.gn_penalty_score();

-- save_match takes the shootout score too. Old apps that send only the winner still work.
drop function public.save_match(uuid, uuid, uuid[], uuid[], int, int, int, text, text, text);

create function public.save_match(
  g uuid, match_id uuid, side_a uuid[], side_b uuid[], goals_a int, goals_b int,
  half_length int default null, club_a text default '', club_b text default '', penalty_winner text default null,
  penalties_a int default null, penalties_b int default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.players := public.gn_require(g);
  existing public.matches;
  live public.sessions := public.gn_live_session(g);
  everyone uuid[] := coalesce(side_a, '{}') || coalesce(side_b, '{}');
  already uuid[] := '{}';
  p public.players;
  pid uuid;
  half int;
  id uuid := coalesce(match_id, gen_random_uuid());
  winner text := penalty_winner;
begin
  if match_id is not null then
    if me.role <> 'admin' then perform public.gn_fail('42501', 'Only an admin can do that'); end if;
    select * into existing from public.matches m where m.id = match_id and m.group_id = g;
    if existing.id is null then perform public.gn_fail('P0002', 'Match not found'); end if;
    already := existing.side_a || existing.side_b;
  elsif me.role <> 'admin' and not (me.id = any (everyone)) then
    perform public.gn_fail('42501', 'You can only enter a result for a match you played in');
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
  -- A shootout score: both sides, level at full time, and not level itself. It decides the winner.
  if penalties_a is not null or penalties_b is not null then
    if penalties_a is null or penalties_b is null or penalties_a not between 0 and 99 or penalties_b not between 0 and 99 then
      perform public.gn_fail('22023', 'Enter the penalty score for both sides');
    end if;
    if goals_a <> goals_b then perform public.gn_fail('22023', 'Penalties are only taken when the match is level'); end if;
    if penalties_a = penalties_b then perform public.gn_fail('22023', 'A penalty shootout needs a winner'); end if;
    winner := case when penalties_a > penalties_b then 'a' else 'b' end;
  end if;
  if winner is not null and winner not in ('a', 'b') then
    perform public.gn_fail('22023', 'Penalty winner must be side a or b');
  end if;
  if winner is not null and goals_a <> goals_b then
    perform public.gn_fail('22023', 'A penalty winner is only noted when the match is level');
  end if;

  if match_id is null then
    insert into public.matches (id, group_id, session_id, side_a, side_b, goals_a, goals_b, half_length, club_a, club_b, penalty_winner, penalties_a, penalties_b, created_by)
    values (id, g, live.id, side_a, side_b, goals_a, goals_b, half, left(trim(coalesce(club_a, '')), 40), left(trim(coalesce(club_b, '')), 40), winner,
      save_match.penalties_a, save_match.penalties_b, auth.uid());
    -- Saving a match uses up any skip.
    if live.id is not null and cardinality(live.skipped) > 0 then
      update public.sessions set skipped = '{}' where sessions.id = live.id;
    end if;
  else
    update public.matches m set side_a = save_match.side_a, side_b = save_match.side_b, goals_a = save_match.goals_a, goals_b = save_match.goals_b,
      half_length = half, club_a = left(trim(coalesce(save_match.club_a, '')), 40), club_b = left(trim(coalesce(save_match.club_b, '')), 40),
      penalty_winner = winner, penalties_a = save_match.penalties_a, penalties_b = save_match.penalties_b, updated_at = now()
    where m.id = match_id;
  end if;
  return id;
end $$;

revoke all on function public.save_match(uuid, uuid, uuid[], uuid[], int, int, int, text, text, text, int, int) from public, anon;
grant execute on function public.save_match(uuid, uuid, uuid[], uuid[], int, int, int, text, text, text, int, int) to authenticated;
