-- Push notifications, for when the app is closed.
--
-- * A phone that turns notifications on saves its push subscription here (one row per
--   phone or browser; signing in as someone else on it moves it to them).
-- * Triggers queue a notification in push_outbox when something happens to a user:
--     - a friend request arrives, or theirs is accepted
--     - a challenge arrives, theirs is accepted, or the other player enters the score
--     - a score is disputed in a group they run (admins)
--     - someone asks to join a group they run (admins)
--   Only users with at least one subscription get a row, and never for their own action.
-- * The server (/api/push, with the secret key) takes the queue and sends it. The app calls
--   it straight after any action that may have queued something, so nothing is scheduled.
--   A notification not sent within an hour is dropped.

create table public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  user_id uuid not null references public.profiles (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);

create table public.push_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null,
  url text not null,
  tag text not null default '',
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index push_outbox_unsent on public.push_outbox (created_at) where sent_at is null;

alter table public.push_subscriptions enable row level security;
alter table public.push_outbox enable row level security;
revoke all on public.push_subscriptions, public.push_outbox from anon, authenticated;

-- ---------------------------------------------------------------------------
-- The phone's subscription
-- ---------------------------------------------------------------------------

create function public.save_push_subscription(endpoint text, p256dh text, auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform public.gn_fail('42501', 'Sign in to continue'); end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (save_push_subscription.endpoint, auth.uid(), save_push_subscription.p256dh, save_push_subscription.auth)
  on conflict on constraint push_subscriptions_pkey do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

create function public.remove_push_subscription(endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_subscriptions s where s.endpoint = remove_push_subscription.endpoint and s.user_id = auth.uid();
end $$;

-- ---------------------------------------------------------------------------
-- Queueing
-- ---------------------------------------------------------------------------

create function public.gn_notify(uid uuid, title text, body text, url text, tag text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if uid is null or uid = auth.uid() then return; end if;
  if not exists (select 1 from public.push_subscriptions s where s.user_id = uid) then return; end if;
  insert into public.push_outbox (user_id, title, body, url, tag) values (uid, title, body, url, tag);
end $$;

create function public.gn_name_of(uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce('@' || (select username from public.profiles where id = uid), 'Someone');
$$;

create function public.gn_push_friendships() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform public.gn_notify(new.addressee, 'Friend request', public.gn_name_of(new.requester) || ' wants to be your friend', '/friends', 'friend-' || new.id);
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform public.gn_notify(new.requester, 'New friend', public.gn_name_of(new.addressee) || ' accepted your friend request', '/friends', 'friend-' || new.id);
  end if;
  return null;
end $$;

create function public.gn_push_challenges() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  other uuid;
  mine int;
  theirs int;
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform public.gn_notify(new.to_user, 'New challenge', public.gn_name_of(new.from_user) || ' challenged you to a 1v1', '/global', 'challenge-' || new.id);
  elsif tg_op = 'UPDATE' then
    if old.status = 'pending' and new.status = 'accepted' then
      perform public.gn_notify(new.from_user, 'Challenge accepted', public.gn_name_of(new.to_user) || ' accepted your challenge', '/global', 'challenge-' || new.id);
    end if;
    if new.result_by is not null and new.goals_from is not null and new.confirmed_at is null
       and (old.result_at is distinct from new.result_at or old.goals_from is distinct from new.goals_from or old.goals_to is distinct from new.goals_to) then
      other := case when new.result_by = new.from_user then new.to_user else new.from_user end;
      -- The score as the person being asked sees it: their goals first.
      if other = new.from_user then mine := new.goals_from; theirs := new.goals_to; else mine := new.goals_to; theirs := new.goals_from; end if;
      perform public.gn_notify(other, 'Confirm the score',
        public.gn_name_of(new.result_by) || ' entered ' || mine || '–' || theirs || ' (you first). Is that right?', '/global', 'challenge-' || new.id);
    end if;
  end if;
  return null;
end $$;

create function public.gn_push_disputes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
  a uuid;
begin
  if old.disputed_at is null and new.disputed_at is not null then
    select * into g from public.groups where id = new.group_id;
    for a in select p.user_id from public.players p where p.group_id = new.group_id and p.role = 'admin' and p.user_id is not null and p.removed_at is null loop
      perform public.gn_notify(a, 'Score disputed', public.gn_name_of(new.disputed_by) || ' disputed a score in ' || g.name, '/groups/' || g.id || '?tab=matches', 'dispute-' || new.id);
    end loop;
  end if;
  return null;
end $$;

create function public.gn_push_join_requests() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
  a uuid;
begin
  select * into g from public.groups where id = new.group_id;
  for a in select p.user_id from public.players p where p.group_id = new.group_id and p.role = 'admin' and p.user_id is not null and p.removed_at is null loop
    perform public.gn_notify(a, 'Join request', public.gn_name_of(new.user_id) || ' wants to join ' || g.name, '/groups/' || g.id || '?tab=settings', 'join-' || new.id);
  end loop;
  return null;
end $$;

create trigger push after insert or update on public.friendships for each row execute function public.gn_push_friendships();
create trigger push after insert or update on public.challenges for each row execute function public.gn_push_challenges();
create trigger push after update of disputed_at on public.matches for each row execute function public.gn_push_disputes();
create trigger push after insert on public.join_requests for each row execute function public.gn_push_join_requests();

-- ---------------------------------------------------------------------------
-- Sending (server only)
-- ---------------------------------------------------------------------------

-- Takes up to 100 queued notifications (marking them sent, so two servers never send one
-- twice) and returns each with the subscriptions to send it to. Drops old rows on the way.
create function public.push_take() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  taken jsonb;
begin
  delete from public.push_outbox where created_at < now() - interval '7 days';
  with picked as (
    select o.id from public.push_outbox o
    where o.sent_at is null and o.created_at > now() - interval '1 hour'
    order by o.id limit 100
    for update skip locked
  ), marked as (
    update public.push_outbox o set sent_at = now() from picked where o.id = picked.id
    returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'title', m.title, 'body', m.body, 'url', m.url, 'tag', m.tag,
    'subscriptions', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]')
                      from public.push_subscriptions s where s.user_id = m.user_id)
  )), '[]') into taken
  from marked m;
  return taken;
end $$;

-- Subscriptions the push service says are gone (the phone turned them off or uninstalled).
create function public.push_forget(endpoints text[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = any (endpoints);
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke all on function
  public.save_push_subscription(text, text, text), public.remove_push_subscription(text),
  public.gn_notify(uuid, text, text, text, text), public.gn_name_of(uuid),
  public.gn_push_friendships(), public.gn_push_challenges(), public.gn_push_disputes(), public.gn_push_join_requests(),
  public.push_take(), public.push_forget(text[])
from public, anon, authenticated;
grant execute on function public.save_push_subscription(text, text, text), public.remove_push_subscription(text) to authenticated;
grant execute on function public.push_take(), public.push_forget(text[]) to service_role;
