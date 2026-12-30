-- A fourth turn rule, Random: each next match is drawn at random from the players who are here
-- (owner's request, 24 December 2026). The draw is made in the app from the session and the
-- matches played, so every phone and the TV show the same pairing. Works for 1v1 and 2v2.

alter table public.sessions drop constraint sessions_mode_check;
alter table public.sessions add constraint sessions_mode_check check (mode in ('fair', 'winner', 'round_robin', 'random'));

create or replace function public.set_session(g uuid, mode text, size int, present uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  live public.sessions := public.gn_live_session(g);
  pid uuid;
  p public.players;
  played int;
  new_arrivals jsonb := '{}';
begin
  perform public.gn_require(g, 'admin');
  if mode not in ('fair', 'winner', 'round_robin', 'random') then perform public.gn_fail('22023', 'Pick how turns work'); end if;
  if size not in (1, 2) then perform public.gn_fail('22023', 'Pick 1v1 or 2v2'); end if;
  if mode = 'round_robin' and size <> 1 then perform public.gn_fail('22023', 'Round robin is for 1v1 sessions'); end if;
  present := coalesce(present, '{}');
  if (select count(distinct x) from unnest(present) x) <> cardinality(present) then perform public.gn_fail('22023', 'Pick each player once'); end if;
  foreach pid in array present loop
    select * into p from public.players where id = pid and group_id = g;
    if p.id is null then perform public.gn_fail('22023', 'Unknown player'); end if;
    if p.removed_at is not null then perform public.gn_fail('22023', p.name || ' has been removed from the group'); end if;
  end loop;

  if live.id is null then
    select coalesce(jsonb_object_agg(x::text, 0), '{}') into new_arrivals from unnest(present) x;
    insert into public.sessions (group_id, mode, size, present, arrivals) values (g, mode, size, present, new_arrivals);
    return;
  end if;
  played := public.gn_session_count(live, size);
  foreach pid in array present loop
    new_arrivals := new_arrivals || jsonb_build_object(pid::text, case
      when live.size <> size then 0
      when pid = any (live.present) and live.arrivals ? pid::text then (live.arrivals ->> pid::text)::int
      else played end);
  end loop;
  update public.sessions set mode = set_session.mode, size = set_session.size, present = set_session.present,
    skipped = array(select x from unnest(live.skipped) x where x = any (set_session.present)), arrivals = new_arrivals
  where id = live.id;
end $$;
