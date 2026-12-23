-- Live updates on private channels.
--
-- Before: the `changed` signal for a group went out on a public broadcast channel,
-- `group:<id>`. Anyone with the publishable key and a group id (group ids appear on share
-- links and public pages) could listen to when a group was active, or send their own
-- `changed` messages to make every open screen of that group reload over and over.
--
-- Now the signal goes out on a private channel. Realtime checks row-level security on
-- realtime.messages for every subscriber:
--   * receiving: only signed-in members of the group (the same rule as reading its tables);
--   * sending: nobody. There is no insert policy, so only the database (this trigger) can
--     send on a group's channel.

create or replace function public.gn_broadcast() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb := to_jsonb(coalesce(new, old));
  g text := case when tg_table_name = 'groups' then rec ->> 'id' else rec ->> 'group_id' end;
begin
  perform realtime.send('{}'::jsonb, 'changed', 'group:' || g, true);
  return null;
end $$;

-- The group a channel topic is for, or null when the topic is not `group:<uuid>`.
create function public.gn_topic_group(topic text) returns uuid
language sql immutable set search_path = '' as $$
  select case
    when topic ~ '^group:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then substr(topic, 7)::uuid
  end
$$;
revoke all on function public.gn_topic_group(text) from public, anon;
grant execute on function public.gn_topic_group(text) to authenticated;

create policy "members receive their group's changes" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and public.gn_level(public.gn_topic_group(realtime.topic())) is not null
  );
