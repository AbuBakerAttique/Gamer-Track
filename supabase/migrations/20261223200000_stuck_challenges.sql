-- Challenges no longer get stuck.
--   * A challenge nobody answers expires 7 days after it was sent.
--   * An accepted challenge with no score expires 7 days after it was accepted.
--   * A score the other player neither confirms nor sends back counts 48 hours after it was
--     entered, as group matches confirm themselves after 24 hours.
-- Before, each of these stayed open for ever, and an open challenge stops the same two players
-- from sending a new one. A score could also be kept out of the table by never answering it.
--
-- gn_tidy_challenges() does the work. pg_cron runs it every 10 minutes, and my_challenges runs
-- it first, so a player always sees the current state.

alter table public.challenges drop constraint challenges_status_check;
alter table public.challenges add constraint challenges_status_check
  check (status in ('pending', 'accepted', 'declined', 'cancelled', 'expired', 'done'));

-- Only open challenges are ever tidied: keep finding them cheap.
create index challenges_open on public.challenges (status) where status in ('pending', 'accepted');

create function public.gn_tidy_challenges() returns void
language sql security definer set search_path = '' as $$
  update public.challenges set status = 'done', confirmed_at = result_at + interval '48 hours'
  where status = 'accepted' and result_by is not null and result_at <= now() - interval '48 hours';

  update public.challenges set status = 'expired', responded_at = now()
  where (status = 'pending' and created_at <= now() - interval '7 days')
     or (status = 'accepted' and result_by is null and responded_at <= now() - interval '7 days');
$$;

-- The caller's challenges, with 'deadline': when the open stage ends by itself (it expires, or
-- the score counts). The other player's PSN ID shows only once accepted.
drop function public.my_challenges();
create function public.my_challenges() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.gn_tidy_challenges();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id,
        'mine', c.from_user = auth.uid(),
        'other', p.username,
        'status', c.status,
        'halfLength', c.half_length,
        'createdAt', c.created_at,
        'psnId', case when c.status in ('accepted', 'done') then pp.psn_id end,
        'myGoals', case when c.from_user = auth.uid() then c.goals_from else c.goals_to end,
        'theirGoals', case when c.from_user = auth.uid() then c.goals_to else c.goals_from end,
        'enteredByMe', c.result_by = auth.uid(),
        'confirmedAt', c.confirmed_at,
        'deadline', case
          when c.status = 'pending' then c.created_at + interval '7 days'
          when c.status = 'accepted' and c.result_by is null then c.responded_at + interval '7 days'
          when c.status = 'accepted' then c.result_at + interval '48 hours'
        end
      ) order by c.created_at desc), '[]')
    from public.challenges c
    join public.profiles p on p.id = case when c.from_user = auth.uid() then c.to_user else c.from_user end
    left join public.private_profiles pp on pp.id = p.id
    where (c.from_user = auth.uid() or c.to_user = auth.uid())
      and (c.status in ('pending', 'accepted') or c.created_at > now() - interval '60 days')
  );
end $$;

-- Sending a challenge checks for an open one with the same player: tidy first, so an
-- expired challenge does not block a new one.
create or replace function public.send_challenge(username text, half_length int default 4) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.private_profiles := public.gn_require_adult();
  other uuid := public.gn_user_by_name(username);
  made uuid;
begin
  perform public.gn_tidy_challenges();
  if other = auth.uid() then perform public.gn_fail('22023', 'You cannot challenge yourself'); end if;
  if me.psn_id = '' then perform public.gn_fail('22023', 'Add your PSN ID first, so they can find you'); end if;
  if half_length not in (3, 4, 5, 6) then perform public.gn_fail('22023', 'Half length must be 3, 4, 5 or 6 minutes'); end if;
  if not (select public_profile from public.profiles where id = other) or public.gn_blocked(auth.uid(), other) then
    perform public.gn_fail('22023', 'You cannot challenge this player');
  end if;
  if exists (
    select 1 from public.challenges
    where status in ('pending', 'accepted') and ((from_user = auth.uid() and to_user = other) or (from_user = other and to_user = auth.uid()))
  ) then
    perform public.gn_fail('23505', 'You already have an open challenge with this player');
  end if;
  insert into public.challenges (from_user, to_user, half_length) values (auth.uid(), other, send_challenge.half_length) returning id into made;
  return made;
end $$;

revoke all on function public.gn_tidy_challenges(), public.my_challenges() from public, anon, authenticated;
grant execute on function public.gn_tidy_challenges() to service_role;
grant execute on function public.my_challenges() to authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('gamenight-tidy-challenges', '*/10 * * * *', 'select public.gn_tidy_challenges()');
