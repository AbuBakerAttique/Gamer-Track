-- Results entered with no connection (issue #46; built from Safwan's #53 and #64, 30 December 2026).
-- The phone keeps a new result, with an id it chose and the time it was entered, and sends it once the
-- connection is back. These functions save it once however often it is sent (a retry after the
-- answer was lost, or two tabs sending together), and date it when it was played, not when it got here.
--
-- They wrap save_match and save_card_result instead of copying them, so every rule there (penalty
-- scores, who may enter what, removed players) stays in one place.
--
--   * client_id: the id the phone chose. Unique, so the same result can't land twice.
--   * played: when it was entered on the phone. Kept only if it is up to 12 hours old: older (or in
--     the future) it is dated now. 12 hours covers a night without Wi-Fi, and keeps the 24 hours an
--     opponent has to confirm before a result counts globally from being cut short by back-dating.
--     The result joins the game night that was on at that time, if any.

alter table public.matches add column client_id uuid unique;
alter table public.card_results add column client_id uuid unique;

-- When a result sent late was played: its time if within the last 12 hours, otherwise now.
create function public.gn_played_at(played timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select case when played is not null and played <= now() and played >= now() - interval '12 hours' then played else now() end
$$;

-- The group's game night that was on at that time, if any.
create function public.gn_session_at(g uuid, at timestamptz) returns uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.sessions s
  where s.group_id = g and s.started_at <= at and (s.ended_at is null or s.ended_at >= at)
  order by s.started_at desc limit 1
$$;

create function public.save_match_once(
  g uuid, client_id uuid, played timestamptz, side_a uuid[], side_b uuid[], goals_a int, goals_b int,
  half_length int default null, club_a text default '', club_b text default '', penalty_winner text default null,
  penalties_a int default null, penalties_b int default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  existing public.matches;
  made uuid;
  at timestamptz := public.gn_played_at(played);
begin
  perform public.gn_require(g);
  if client_id is null then perform public.gn_fail('22023', 'A result sent later needs its id'); end if;
  -- One send of this id at a time; a second waits here, then finds the first.
  perform pg_advisory_xact_lock(hashtextextended(client_id::text, 0));
  select * into existing from public.matches m where m.client_id = save_match_once.client_id;
  if existing.id is not null then
    if existing.group_id = g and existing.created_by = auth.uid() then return existing.id; end if;
    perform public.gn_fail('23505', 'This result was already saved');
  end if;
  made := public.save_match(g, null, side_a, side_b, goals_a, goals_b, half_length, club_a, club_b, penalty_winner, penalties_a, penalties_b);
  update public.matches m
  set client_id = save_match_once.client_id,
    played_at = at,
    session_id = case when at < now() then public.gn_session_at(g, at) else m.session_id end
  where m.id = made;
  return made;
end $$;

create function public.save_card_result_once(g uuid, client_id uuid, played timestamptz, game_id uuid, placings uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  existing public.card_results;
  made uuid;
  at timestamptz := public.gn_played_at(played);
begin
  perform public.gn_require(g);
  if client_id is null then perform public.gn_fail('22023', 'A result sent later needs its id'); end if;
  perform pg_advisory_xact_lock(hashtextextended(client_id::text, 0));
  select * into existing from public.card_results r where r.client_id = save_card_result_once.client_id;
  if existing.id is not null then
    if existing.group_id = g and existing.created_by = auth.uid() then return existing.id; end if;
    perform public.gn_fail('23505', 'This result was already saved');
  end if;
  made := public.save_card_result(g, null, game_id, placings);
  update public.card_results r
  set client_id = save_card_result_once.client_id,
    played_at = at,
    session_id = case when at < now() then public.gn_session_at(g, at) else r.session_id end
  where r.id = made;
  return made;
end $$;

revoke all on function public.gn_played_at(timestamptz), public.gn_session_at(uuid, timestamptz) from public, anon, authenticated;
revoke all on function
  public.save_match_once(uuid, uuid, timestamptz, uuid[], uuid[], int, int, int, text, text, text, int, int),
  public.save_card_result_once(uuid, uuid, timestamptz, uuid, uuid[])
from public, anon;
grant execute on function
  public.save_match_once(uuid, uuid, timestamptz, uuid[], uuid[], int, int, int, text, text, text, int, int),
  public.save_card_result_once(uuid, uuid, timestamptz, uuid, uuid[])
to authenticated;
