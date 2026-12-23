-- Disputes have a time limit: a match can be disputed for 7 days after it was played.
-- Before this, any match from any date could be disputed, pulling an old result out of the
-- ratings until an admin settled it. Admins can still edit or delete old matches.

create or replace function public.dispute_match(match_id uuid, goals_a int, goals_b int, note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.matches := public.gn_match(match_id);
  me public.players := public.gn_require(m.group_id);
begin
  if not (me.id = any (m.side_a || m.side_b)) then perform public.gn_fail('42501', 'Only a player in this match can dispute it'); end if;
  if m.disputed_at is not null then perform public.gn_fail('22023', 'This match is already disputed'); end if;
  if m.played_at < now() - interval '7 days' then
    perform public.gn_fail('22023', 'Matches can only be disputed for 7 days. Ask an admin to fix the score.');
  end if;
  if goals_a is null or goals_b is null or goals_a not between 0 and 99 or goals_b not between 0 and 99 then
    perform public.gn_fail('22023', 'Goals must be whole numbers from 0 to 99');
  end if;
  update public.matches set disputed_at = now(), disputed_by = auth.uid(),
    dispute_goals_a = dispute_match.goals_a, dispute_goals_b = dispute_match.goals_b,
    dispute_note = left(trim(coalesce(note, '')), 140), confirmed_at = null, confirmed_by = null
  where id = m.id;
end $$;
