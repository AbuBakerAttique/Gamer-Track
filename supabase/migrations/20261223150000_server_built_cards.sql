-- Shared cards are built by the app's server, not by phones.
--
-- Before: the phone worked out a card (score, ratings, streaks, badges, global rank) and
-- create_share / create_global_share stored whatever JSON it sent. A member could publish
-- a made-up result or a fake "Rank #1" card, and overwrite a card someone else had shared.
--
-- Now the phone only says what to share (a match, a night, a season, its own player or rank
-- card). The server route /api/share reads the real data as that user (row-level security
-- still applies), builds the card with the app's own code, and saves it with the secret key
-- through the two functions below. Phones can no longer call create_share or
-- create_global_share.

-- Runs a card function as the given user, so every existing check (membership, the match,
-- night or player belongs to the group, the month is over, the profile is public) applies
-- to them exactly as before. Only the server (service_role) can call these.
create function public.gn_act_as(uid uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if uid is null then perform public.gn_fail('42501', 'Sign in to continue'); end if;
  -- Transaction-local: gone when this call ends.
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;

create function public.create_share_for(uid uuid, g uuid, kind text, ref text, card jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public.gn_act_as(uid);
  return public.create_share(g, kind, ref, card);
end $$;

create function public.create_global_share_for(uid uuid, kind text, card jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public.gn_act_as(uid);
  return public.create_global_share(kind, card);
end $$;

revoke all on function public.create_share(uuid, text, text, jsonb), public.create_global_share(text, jsonb)
  from public, anon, authenticated;
revoke all on function public.gn_act_as(uuid), public.create_share_for(uuid, uuid, text, text, jsonb),
  public.create_global_share_for(uuid, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_share_for(uuid, uuid, text, text, jsonb), public.create_global_share_for(uuid, text, jsonb)
  to service_role;
