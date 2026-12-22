-- An admin adds one of their friends straight into a group, with the friend's account.
-- Accepting the friend request is the friend's consent; anyone else still joins by invite link.
create function public.add_friend_to_group(g uuid, username text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  other uuid := public.gn_user_by_name(username);
  existing public.players;
  clean text := lower(trim(username));
begin
  perform public.gn_require(g, 'admin');
  if not exists (
    select 1 from public.friendships
    where status = 'accepted'
      and least(requester, addressee) = least(auth.uid(), other)
      and greatest(requester, addressee) = greatest(auth.uid(), other)
  ) then
    perform public.gn_fail('42501', 'Only your friends can be added like this. Send them a friend request first, or share the invite link.');
  end if;
  select * into existing from public.players where group_id = g and user_id = other;
  if existing.id is not null and existing.removed_at is null then
    perform public.gn_fail('23505', '@' || clean || ' is already in this group');
  end if;
  if existing.id is not null then
    perform public.gn_fail('22023', '@' || clean || ' was removed from this group. Add them back from Settings.');
  end if;
  if exists (select 1 from public.players where group_id = g and removed_at is null and lower(name) = clean) then
    perform public.gn_fail('23505', 'A guest called ' || clean || ' is already in this group. Rename that guest first, or ask @' || clean || ' to claim it with the invite link.');
  end if;
  perform public.gn_add_member(g, other, null);
  return (select id from public.players where group_id = g and user_id = other);
end $$;

revoke all on function public.add_friend_to_group(uuid, text) from public, anon, authenticated;
grant execute on function public.add_friend_to_group(uuid, text) to authenticated;
