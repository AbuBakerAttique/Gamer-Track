-- A PSN ID is no longer needed to send or accept a challenge (owner's request, 24 December 2026).
-- It stays optional on the profile: once a challenge is accepted, each player sees the other's
-- PSN ID only if they added one. Global play is still for 18 and over.

create or replace function public.send_challenge(username text, half_length int default 4) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.private_profiles := public.gn_require_adult();
  other uuid := public.gn_user_by_name(username);
  made uuid;
begin
  perform public.gn_tidy_challenges();
  if other = auth.uid() then perform public.gn_fail('22023', 'You cannot challenge yourself'); end if;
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

create or replace function public.respond_challenge(challenge_id uuid, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.challenges := public.gn_challenge(challenge_id);
begin
  if c.to_user <> auth.uid() then perform public.gn_fail('42501', 'Only the challenged player can answer'); end if;
  if c.status <> 'pending' then perform public.gn_fail('22023', 'This challenge has already been answered'); end if;
  if coalesce(accept, false) then
    perform public.gn_require_adult();
    if public.gn_blocked(c.from_user, c.to_user) then perform public.gn_fail('22023', 'This challenge can no longer be accepted'); end if;
  end if;
  update public.challenges set status = case when coalesce(accept, false) then 'accepted' else 'declined' end, responded_at = now()
  where id = c.id;
end $$;
