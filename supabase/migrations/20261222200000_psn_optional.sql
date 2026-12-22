-- A public profile no longer needs a PSN ID (owner's request, 22 December 2026). Players without
-- one still show in the global list, and their group games count. A PSN ID is still needed to
-- send or accept an online challenge (send_challenge and respond_challenge check it).
create or replace function public.set_global_profile(public_profile boolean, country text, psn_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  clean_country text := upper(trim(coalesce(country, '')));
  clean_psn text := trim(coalesce(psn_id, ''));
begin
  perform public.gn_private();
  if clean_country !~ '^([A-Z]{2})?$' then perform public.gn_fail('22023', 'Pick a country from the list'); end if;
  if clean_psn <> '' and clean_psn !~ '^[A-Za-z][A-Za-z0-9_-]{2,15}$' then
    perform public.gn_fail('22023', 'A PSN ID is 3 to 16 characters: letters, numbers, - and _, starting with a letter');
  end if;
  if coalesce(set_global_profile.public_profile, false) then
    perform public.gn_require_adult();
  end if;
  update public.private_profiles set country = clean_country, psn_id = clean_psn where id = auth.uid();
  update public.profiles p set public_profile = coalesce(set_global_profile.public_profile, false) where p.id = auth.uid();
  if not coalesce(set_global_profile.public_profile, false) then
    -- A hidden profile takes no new challenges; open ones are cancelled.
    update public.challenges set status = 'cancelled', responded_at = now()
    where status = 'pending' and (from_user = auth.uid() or to_user = auth.uid());
  end if;
end $$;
