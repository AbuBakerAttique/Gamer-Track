-- Friends: one player sends a request by username, the other accepts or declines.
-- Accepted requests make both of them friends. Only the two people involved can see a request.

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (requester <> addressee)
);
-- One row per pair, whichever way round it was sent.
create unique index friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index friendships_addressee on public.friendships (addressee);
alter table public.friendships enable row level security;
revoke all on public.friendships from anon, authenticated;

-- Blocking someone ends any friendship or request between the two.
create function public.gn_unfriend_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friendships
  where least(requester, addressee) = least(new.blocker, new.blocked)
    and greatest(requester, addressee) = greatest(new.blocker, new.blocked);
  return new;
end $$;
create trigger blocks_end_friendship after insert on public.blocks
  for each row execute function public.gn_unfriend_on_block();

create function public.send_friend_request(username text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  other uuid := public.gn_user_by_name(username);
  existing public.friendships;
begin
  perform public.gn_username();
  if other = auth.uid() then perform public.gn_fail('22023', 'You cannot add yourself'); end if;
  if exists (select 1 from public.blocks where (blocker = auth.uid() and blocked = other) or (blocker = other and blocked = auth.uid())) then
    perform public.gn_fail('22023', 'You cannot add this player');
  end if;
  select * into existing from public.friendships
  where least(requester, addressee) = least(auth.uid(), other) and greatest(requester, addressee) = greatest(auth.uid(), other);
  if existing.id is not null then
    if existing.status = 'accepted' then perform public.gn_fail('23505', 'You are already friends'); end if;
    if existing.requester = auth.uid() then perform public.gn_fail('23505', 'Request already sent'); end if;
    -- They had already asked you: sending one back accepts it.
    update public.friendships set status = 'accepted', responded_at = now() where id = existing.id;
    return 'accepted';
  end if;
  -- Spam limit: 30 open requests at a time.
  if (select count(*) from public.friendships where requester = auth.uid() and status = 'pending') >= 30 then
    perform public.gn_fail('22023', 'Too many open requests. Wait for some answers first.');
  end if;
  insert into public.friendships (requester, addressee) values (auth.uid(), other);
  return 'sent';
end $$;

create function public.respond_friend_request(request_id uuid, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.gn_username();
  if not exists (select 1 from public.friendships where id = request_id and addressee = auth.uid() and status = 'pending') then
    perform public.gn_fail('P0002', 'Request not found');
  end if;
  if accept then
    update public.friendships set status = 'accepted', responded_at = now() where id = request_id;
  else
    delete from public.friendships where id = request_id;
  end if;
end $$;

-- Cancel a request you sent, or remove a friend.
create function public.remove_friend(username text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  other uuid := public.gn_user_by_name(username);
begin
  perform public.gn_username();
  delete from public.friendships
  where least(requester, addressee) = least(auth.uid(), other) and greatest(requester, addressee) = greatest(auth.uid(), other);
end $$;

-- Your friends, requests to you, and requests you sent. Usernames only, never emails.
create function public.my_friends() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', f.id,
      'username', p.username,
      'status', case when f.status = 'accepted' then 'friend' when f.requester = auth.uid() then 'sent' else 'received' end,
      'since', coalesce(f.responded_at, f.created_at)
    ) order by p.username), '[]')
  from public.friendships f
  join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
  where auth.uid() in (f.requester, f.addressee)
$$;

-- Usernames starting with the text typed, for the search box. At most 8, never yourself.
create function public.search_usernames(prefix text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(username order by username), '[]') from (
    select p.username from public.profiles p
    where char_length(trim(prefix)) >= 2
      and left(p.username, char_length(lower(trim(prefix)))) = lower(trim(prefix))
      and p.id <> auth.uid()
      and not exists (select 1 from public.blocks b where (b.blocker = p.id and b.blocked = auth.uid()) or (b.blocker = auth.uid() and b.blocked = p.id))
    order by p.username
    limit 8
  ) found
$$;

revoke all on function public.send_friend_request(text), public.respond_friend_request(uuid, boolean),
  public.remove_friend(text), public.my_friends(), public.search_usernames(text), public.gn_unfriend_on_block()
  from public, anon, authenticated;
grant execute on function public.send_friend_request(text), public.respond_friend_request(uuid, boolean),
  public.remove_friend(text), public.my_friends(), public.search_usernames(text)
  to authenticated;
