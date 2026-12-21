-- Who can read what, and every change the app can make.
--
-- Reads: members read their own groups' rows through row-level security. The invite code
-- and join requests are for admins only.
-- Writes: the browser cannot insert, update or delete any row directly. Every change is a
-- function below that checks the caller (auth.uid()) and the rules in PLAN.md.
-- Live updates: a trigger sends an empty `changed` broadcast on `group:<id>` after any
-- change, and open screens reload.
--
-- Errors use these codes, so the app can tell them apart:
--   P0002 not found, 42501 not allowed, 23505 conflict, 22023 bad input.

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.players, public.sessions, public.matches, public.join_requests to authenticated;
-- Everything in groups except the invite code, which admins read through invite_code().
grant select (id, name, created_by, default_half_length, win_limit, join_approval, banter_badges, created_at)
  on public.groups to authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- The caller's level in a group: 'admin', 'member', or null for anyone else.
create function public.gn_level(g uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.players p
  where p.group_id = g and p.user_id = auth.uid() and p.removed_at is null
$$;

create function public.gn_fail(code text, message text) returns void
language plpgsql as $$
begin
  raise exception using errcode = code, message = message;
end $$;

-- The caller's own player in the group. Fails with "not found" for anyone outside it,
-- so group ids reveal nothing, and with "not allowed" when an admin is needed.
create function public.gn_require(g uuid, need text default 'member') returns public.players
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.players;
begin
  if auth.uid() is null then perform public.gn_fail('42501', 'Sign in to continue'); end if;
  select * into me from public.players p where p.group_id = g and p.user_id = auth.uid() and p.removed_at is null;
  if me.id is null then perform public.gn_fail('P0002', 'Group not found'); end if;
  if need = 'admin' and me.role <> 'admin' then perform public.gn_fail('42501', 'Only an admin can do that'); end if;
  return me;
end $$;

create function public.gn_text(value text, label text, max_length int default 40) returns text
language plpgsql immutable as $$
declare
  result text := left(trim(regexp_replace(coalesce(value, ''), '\s+', ' ', 'g')), max_length);
begin
  if result = '' then perform public.gn_fail('22023', label || ' is required'); end if;
  return result;
end $$;

-- 12 random characters from 31: about 59 bits, so codes cannot be guessed.
create function public.gn_invite_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', (get_byte(b, i) % 31) + 1, 1), '')
  from (select extensions.gen_random_bytes(12) as b) r, generate_series(0, 11) i
$$;

create function public.gn_live_session(g uuid) returns public.sessions
language sql stable security definer set search_path = '' as $$
  select * from public.sessions s where s.group_id = g and s.ended_at is null
$$;

-- If no active player with an account is an admin, the longest-standing one becomes admin.
create function public.gn_ensure_admin(g uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.players where group_id = g and user_id is not null and removed_at is null and role = 'admin') then
    return;
  end if;
  update public.players set role = 'admin'
  where id = (
    select id from public.players
    where group_id = g and user_id is not null and removed_at is null
    order by created_at limit 1
  );
end $$;

create function public.gn_username() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  name text;
begin
  select username into name from public.profiles where id = auth.uid();
  if name is null then perform public.gn_fail('P0002', 'Choose a username first'); end if;
  return name;
end $$;

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------

create policy "members read their groups" on public.groups for select to authenticated
  using (public.gn_level(id) is not null);
create policy "members read players" on public.players for select to authenticated
  using (public.gn_level(group_id) is not null);
create policy "members read sessions" on public.sessions for select to authenticated
  using (public.gn_level(group_id) is not null);
create policy "members read matches" on public.matches for select to authenticated
  using (public.gn_level(group_id) is not null);
create policy "admins read join requests" on public.join_requests for select to authenticated
  using (public.gn_level(group_id) = 'admin');

-- Usernames are public by design (PLAN.md, Accounts); email addresses live in auth.users
-- and are never readable here.
create policy "signed-in users read usernames" on public.profiles for select to authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- Live updates
-- ---------------------------------------------------------------------------

create function public.gn_broadcast() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb := to_jsonb(coalesce(new, old));
  g text := case when tg_table_name = 'groups' then rec ->> 'id' else rec ->> 'group_id' end;
begin
  perform realtime.send('{}'::jsonb, 'changed', 'group:' || g, false);
  return null;
end $$;

create trigger broadcast after insert or update or delete on public.groups for each row execute function public.gn_broadcast();
create trigger broadcast after insert or update or delete on public.players for each row execute function public.gn_broadcast();
create trigger broadcast after insert or update or delete on public.sessions for each row execute function public.gn_broadcast();
create trigger broadcast after insert or update or delete on public.matches for each row execute function public.gn_broadcast();
create trigger broadcast after insert or update or delete on public.join_requests for each row execute function public.gn_broadcast();

-- ---------------------------------------------------------------------------
-- Account
-- ---------------------------------------------------------------------------

create function public.set_username(username text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  clean text := lower(trim(coalesce(username, '')));
begin
  if auth.uid() is null then perform public.gn_fail('42501', 'Sign in to continue'); end if;
  if clean !~ '^[a-z0-9_]{3,20}$' then
    perform public.gn_fail('22023', 'Usernames are 3 to 20 characters: a to z, 0 to 9 and _');
  end if;
  if exists (select 1 from public.profiles where profiles.username = clean and id <> auth.uid()) then
    perform public.gn_fail('23505', 'That username is taken');
  end if;
  insert into public.profiles (id, username) values (auth.uid(), clean)
  on conflict (id) do update set username = excluded.username;
end $$;

-- Deletes the account. Players stay in their groups as guests, with their matches.
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  groups uuid[];
  g uuid;
begin
  if auth.uid() is null then perform public.gn_fail('42501', 'Sign in to continue'); end if;
  select array_agg(group_id) into groups from public.players where user_id = auth.uid();
  update public.players set user_id = null, role = 'member' where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
  foreach g in array coalesce(groups, '{}') loop perform public.gn_ensure_admin(g); end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Groups
-- ---------------------------------------------------------------------------

-- The creator is the first admin, named by their username. Guests follow in the order typed.
create function public.create_group(name text, guests text[] default '{}') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  g uuid := gen_random_uuid();
  creator text := public.gn_username();
  names text[] := array[creator];
  guest text;
  i int := 0;
begin
  foreach guest in array coalesce(guests, '{}') loop
    guest := public.gn_text(guest, 'Player name');
    if lower(guest) = any (select lower(unnest(names))) then
      perform public.gn_fail('23505', guest || ' is in the list twice');
    end if;
    names := names || guest;
  end loop;
  insert into public.groups (id, name, created_by, invite_code)
  values (g, public.gn_text(name, 'Group name'), auth.uid(), public.gn_invite_code());
  foreach guest in array names loop
    -- created_at keeps the typed order, which is also the order of seniority.
    insert into public.players (group_id, name, user_id, role, created_at)
    values (g, guest, case when i = 0 then auth.uid() end, case when i = 0 then 'admin' else 'member' end,
            now() + make_interval(secs => i / 1000.0));
    i := i + 1;
  end loop;
  return g;
end $$;

create function public.update_group(
  g uuid, name text, default_half_length int, win_limit int, join_approval boolean, banter_badges boolean
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.gn_require(g, 'admin');
  if default_half_length not in (3, 4, 5, 6) then perform public.gn_fail('22023', 'Half length must be 3, 4, 5 or 6 minutes'); end if;
  if win_limit is null or win_limit < 1 or win_limit > 20 then perform public.gn_fail('22023', 'The win limit is a number from 1 to 20'); end if;
  update public.groups set
    name = public.gn_text(update_group.name, 'Group name'),
    default_half_length = update_group.default_half_length,
    win_limit = update_group.win_limit,
    join_approval = coalesce(update_group.join_approval, false),
    banter_badges = coalesce(update_group.banter_badges, false)
  where id = g;
end $$;

create function public.delete_group(g uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.gn_require(g, 'admin');
  delete from public.groups where id = g;
end $$;

-- The player stays as a guest, so the group keeps their matches.
create function public.leave_group(g uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.players := public.gn_require(g);
begin
  update public.players set user_id = null, role = 'member' where id = me.id;
  perform public.gn_ensure_admin(g);
end $$;

create function public.invite_code(g uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.gn_require(g, 'admin');
  return (select invite_code from public.groups where id = g);
end $$;

-- Replaces the code, so the old link and QR code stop working.
create function public.reset_invite(g uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  code text := public.gn_invite_code();
begin
  perform public.gn_require(g, 'admin');
  update public.groups set invite_code = code where id = g;
  return code;
end $$;

-- ---------------------------------------------------------------------------
-- Players
-- ---------------------------------------------------------------------------

create function public.gn_player(player_id uuid) returns public.players
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.players;
begin
  select * into p from public.players where id = player_id;
  if p.id is null then perform public.gn_fail('P0002', 'Player not found'); end if;
  return p;
end $$;

create function public.gn_check_name(g uuid, player_name text, except_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.players
    where group_id = g and removed_at is null and lower(name) = lower(player_name) and id is distinct from except_id
  ) then
    perform public.gn_fail('23505', player_name || ' is already in the group');
  end if;
end $$;

create function public.add_player(g uuid, name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  clean text := public.gn_text(name, 'Player name');
  id uuid := gen_random_uuid();
begin
  perform public.gn_require(g, 'admin');
  perform public.gn_check_name(g, clean, null);
  insert into public.players (id, group_id, name) values (id, g, clean);
  return id;
end $$;

create function public.rename_player(player_id uuid, name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.players := public.gn_player(player_id);
  clean text := public.gn_text(name, 'Player name');
begin
  perform public.gn_require(p.group_id, 'admin');
  if p.removed_at is null then perform public.gn_check_name(p.group_id, clean, p.id); end if;
  update public.players set name = clean where id = p.id;
end $$;

create function public.make_admin(player_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.players := public.gn_player(player_id);
begin
  perform public.gn_require(p.group_id, 'admin');
  if p.user_id is null then perform public.gn_fail('22023', 'Only a player with an account can be an admin'); end if;
  if p.removed_at is not null then perform public.gn_fail('22023', 'Add the player back first'); end if;
  update public.players set role = 'admin' where id = p.id;
end $$;

-- Removed players keep their matches; they are hidden from lists and cannot be picked.
create function public.remove_player(player_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.players := public.gn_player(player_id);
  me public.players := public.gn_require(p.group_id, 'admin');
begin
  if p.id = me.id then perform public.gn_fail('22023', 'To leave the group, use Leave group'); end if;
  if p.removed_at is not null then return; end if;
  update public.players set removed_at = now(), role = 'member' where id = p.id;
  update public.sessions set present = array_remove(present, p.id), skipped = array_remove(skipped, p.id), arrivals = arrivals - p.id::text
  where group_id = p.group_id and ended_at is null;
  perform public.gn_ensure_admin(p.group_id);
end $$;

-- Lets a removed player back. With an account, they can then rejoin by link.
create function public.restore_player(player_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.players := public.gn_player(player_id);
begin
  perform public.gn_require(p.group_id, 'admin');
  perform public.gn_check_name(p.group_id, p.name, p.id);
  update public.players set removed_at = null where id = p.id;
end $$;

-- Undoes a claim: the account and the player are separated, and the player is a guest again.
create function public.unlink_player(player_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.players := public.gn_player(player_id);
  me public.players := public.gn_require(p.group_id, 'admin');
begin
  if p.id = me.id then perform public.gn_fail('22023', 'To leave the group, use Leave group'); end if;
  if p.user_id is null then perform public.gn_fail('22023', p.name || ' is already a guest'); end if;
  update public.players set user_id = null, role = 'member' where id = p.id;
  perform public.gn_ensure_admin(p.group_id);
end $$;

-- ---------------------------------------------------------------------------
-- Matches
-- ---------------------------------------------------------------------------

-- Enters a new match (match_id null) or edits one. Admins enter or edit any match; a member
-- may enter a result only for a match they played in, and cannot edit.
create function public.save_match(
  g uuid, match_id uuid, side_a uuid[], side_b uuid[], goals_a int, goals_b int,
  half_length int default null, club_a text default '', club_b text default '', penalty_winner text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.players := public.gn_require(g);
  existing public.matches;
  live public.sessions := public.gn_live_session(g);
  everyone uuid[] := coalesce(side_a, '{}') || coalesce(side_b, '{}');
  already uuid[] := '{}';
  p public.players;
  pid uuid;
  half int;
  id uuid := coalesce(match_id, gen_random_uuid());
begin
  if match_id is not null then
    if me.role <> 'admin' then perform public.gn_fail('42501', 'Only an admin can do that'); end if;
    select * into existing from public.matches m where m.id = match_id and m.group_id = g;
    if existing.id is null then perform public.gn_fail('P0002', 'Match not found'); end if;
    already := existing.side_a || existing.side_b;
  elsif me.role <> 'admin' and not (me.id = any (everyone)) then
    perform public.gn_fail('42501', 'You can only enter a result for a match you played in');
  end if;

  if coalesce(cardinality(side_a), 0) not in (1, 2) or cardinality(side_a) <> coalesce(cardinality(side_b), 0) then
    perform public.gn_fail('22023', 'Matches are 1v1 or 2v2');
  end if;
  if (select count(distinct x) from unnest(everyone) x) <> cardinality(everyone) then
    perform public.gn_fail('22023', 'A player can only be in a match once');
  end if;
  foreach pid in array everyone loop
    select * into p from public.players where players.id = pid and group_id = g;
    if p.id is null then perform public.gn_fail('22023', 'Unknown player'); end if;
    if p.removed_at is not null and not (pid = any (already)) then
      perform public.gn_fail('22023', p.name || ' has been removed from the group');
    end if;
  end loop;
  if goals_a is null or goals_b is null or goals_a not between 0 and 99 or goals_b not between 0 and 99 then
    perform public.gn_fail('22023', 'Goals must be whole numbers from 0 to 99');
  end if;
  half := coalesce(half_length, existing.half_length, (select default_half_length from public.groups where groups.id = g));
  if half not in (3, 4, 5, 6) then perform public.gn_fail('22023', 'Half length must be 3, 4, 5 or 6 minutes'); end if;
  if penalty_winner is not null and penalty_winner not in ('a', 'b') then
    perform public.gn_fail('22023', 'Penalty winner must be side a or b');
  end if;
  if penalty_winner is not null and goals_a <> goals_b then
    perform public.gn_fail('22023', 'A penalty winner is only noted when the match is level');
  end if;

  if match_id is null then
    insert into public.matches (id, group_id, session_id, side_a, side_b, goals_a, goals_b, half_length, club_a, club_b, penalty_winner, created_by)
    values (id, g, live.id, side_a, side_b, goals_a, goals_b, half, left(trim(coalesce(club_a, '')), 40), left(trim(coalesce(club_b, '')), 40), penalty_winner, auth.uid());
    -- Saving a match uses up any skip.
    if live.id is not null and cardinality(live.skipped) > 0 then
      update public.sessions set skipped = '{}' where sessions.id = live.id;
    end if;
  else
    update public.matches m set side_a = save_match.side_a, side_b = save_match.side_b, goals_a = save_match.goals_a, goals_b = save_match.goals_b,
      half_length = half, club_a = left(trim(coalesce(save_match.club_a, '')), 40), club_b = left(trim(coalesce(save_match.club_b, '')), 40),
      penalty_winner = save_match.penalty_winner, updated_at = now()
    where m.id = match_id;
  end if;
  return id;
end $$;

create function public.delete_match(match_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
begin
  select * into m from public.matches where id = match_id;
  if m.id is null then perform public.gn_fail('P0002', 'Match not found'); end if;
  perform public.gn_require(m.group_id, 'admin');
  delete from public.matches where id = m.id;
end $$;

-- ---------------------------------------------------------------------------
-- Sessions
-- ---------------------------------------------------------------------------

create function public.gn_session_count(s public.sessions, size int) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.matches where session_id = s.id and cardinality(side_a) = size
$$;

-- Starts a session, or changes the running one: who is here, the turn rule, 1v1 or 2v2.
-- Someone ticked mid-session joins the queue after the matches already played.
create function public.set_session(g uuid, mode text, size int, present uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  live public.sessions := public.gn_live_session(g);
  pid uuid;
  p public.players;
  played int;
  new_arrivals jsonb := '{}';
begin
  perform public.gn_require(g, 'admin');
  if mode not in ('fair', 'winner', 'round_robin') then perform public.gn_fail('22023', 'Pick how turns work'); end if;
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

-- A member marks themselves present or not.
create function public.set_presence(g uuid, here boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.players := public.gn_require(g);
  live public.sessions := public.gn_live_session(g);
begin
  if live.id is null then perform public.gn_fail('22023', 'No session is running'); end if;
  if here and not (me.id = any (live.present)) then
    update public.sessions set present = present || me.id,
      arrivals = arrivals || jsonb_build_object(me.id::text, public.gn_session_count(live, live.size))
    where id = live.id;
  elsif not here then
    update public.sessions set present = array_remove(present, me.id), skipped = array_remove(skipped, me.id), arrivals = arrivals - me.id::text
    where id = live.id;
  end if;
end $$;

-- Leaves the given players out of the next suggestion once.
create function public.skip_players(g uuid, players uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  live public.sessions := public.gn_live_session(g);
begin
  perform public.gn_require(g, 'admin');
  if live.id is null then perform public.gn_fail('22023', 'No session is running'); end if;
  if coalesce(cardinality(players), 0) = 0 or not (players <@ live.present) then perform public.gn_fail('22023', 'Pick players who are here'); end if;
  update public.sessions set skipped = array(select distinct x from unnest(skipped || players) x) where id = live.id;
end $$;

create function public.end_session(g uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  live public.sessions := public.gn_live_session(g);
begin
  perform public.gn_require(g, 'admin');
  if live.id is null then perform public.gn_fail('22023', 'No session is running'); end if;
  update public.sessions set ended_at = now() where id = live.id;
end $$;

-- ---------------------------------------------------------------------------
-- Invites
-- ---------------------------------------------------------------------------

create function public.gn_group_by_invite(code text) returns public.groups
language plpgsql stable security definer set search_path = '' as $$
declare
  grp public.groups;
begin
  select * into grp from public.groups where invite_code = code;
  if grp.id is null then perform public.gn_fail('P0002', 'This invite link no longer works'); end if;
  return grp;
end $$;

-- Public: the preview shows the group name and member count only.
create function public.invite_preview(code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  grp public.groups := public.gn_group_by_invite(code);
begin
  return jsonb_build_object(
    'name', grp.name,
    'members', (select count(*) from public.players where group_id = grp.id and removed_at is null),
    'live', exists (select 1 from public.sessions where group_id = grp.id and ended_at is null)
  );
end $$;

-- For "Are you one of these players?": the guests that can be claimed, and the caller's state.
create function public.invite_claimable(code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  grp public.groups := public.gn_group_by_invite(code);
  mine public.players;
begin
  if auth.uid() is null then perform public.gn_fail('42501', 'Sign in to continue'); end if;
  select * into mine from public.players where group_id = grp.id and user_id = auth.uid();
  return jsonb_build_object(
    'groupId', case when mine.id is not null and mine.removed_at is null then grp.id end,
    'removed', mine.removed_at is not null,
    'pending', exists (select 1 from public.join_requests where group_id = grp.id and user_id = auth.uid()),
    'joinApproval', grp.join_approval,
    'guests', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'matches', (
          select count(*) from public.matches m where m.group_id = grp.id and p.id = any (m.side_a || m.side_b)
        )) order by p.name)
      from public.players p where p.group_id = grp.id and p.user_id is null and p.removed_at is null
    ), '[]')
  );
end $$;

-- Adds a user to a group as a claimed guest or as a new player named by their username.
create function public.gn_add_member(g uuid, user_id uuid, claim uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  guest public.players;
  username text := (select p.username from public.profiles p where p.id = gn_add_member.user_id);
begin
  if claim is not null then
    select * into guest from public.players where id = claim and group_id = g;
    if guest.id is null then perform public.gn_fail('P0002', 'Player not found'); end if;
    if guest.removed_at is not null then perform public.gn_fail('22023', guest.name || ' has been removed from the group'); end if;
    -- First claim wins: only a player that is still a guest can be claimed.
    update public.players set user_id = gn_add_member.user_id where id = claim and players.user_id is null and removed_at is null;
    if not found then perform public.gn_fail('23505', 'Someone has already claimed ' || guest.name || '. Ask an admin if that was a mistake.'); end if;
  else
    if exists (select 1 from public.players where group_id = g and removed_at is null and lower(name) = lower(username)) then
      perform public.gn_fail('23505', 'A player called ' || username || ' is already in this group. If that is you, pick your name instead.');
    end if;
    insert into public.players (group_id, name, user_id) values (g, username, gn_add_member.user_id);
  end if;
  perform public.gn_ensure_admin(g);
end $$;

-- Returns {status: joined | member | pending, groupId}.
create function public.join_group(code text, claim_player_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  grp public.groups := public.gn_group_by_invite(code);
  mine public.players;
  guest public.players;
  result jsonb := jsonb_build_object('groupId', grp.id);
begin
  perform public.gn_username();
  select * into mine from public.players where group_id = grp.id and user_id = auth.uid();
  if mine.id is not null and mine.removed_at is null then return result || '{"status": "member"}'; end if;
  if mine.id is not null then
    perform public.gn_fail('42501', 'You were removed from this group. Ask an admin to add you back.');
  end if;
  if claim_player_id is not null then
    select * into guest from public.players where id = claim_player_id and group_id = grp.id;
    if guest.id is null then perform public.gn_fail('P0002', 'Player not found'); end if;
    if guest.user_id is not null or guest.removed_at is not null then
      perform public.gn_fail('23505', 'Someone has already claimed ' || guest.name);
    end if;
  end if;
  if grp.join_approval then
    insert into public.join_requests (group_id, user_id, claim_player_id) values (grp.id, auth.uid(), claim_player_id)
    on conflict (group_id, user_id) do nothing;
    return result || '{"status": "pending"}';
  end if;
  perform public.gn_add_member(grp.id, auth.uid(), claim_player_id);
  return result || '{"status": "joined"}';
end $$;

create function public.approve_request(request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.join_requests;
  claim uuid;
begin
  select * into r from public.join_requests where id = request_id;
  if r.id is null then perform public.gn_fail('P0002', 'Request not found'); end if;
  perform public.gn_require(r.group_id, 'admin');
  delete from public.join_requests where id = r.id;
  if exists (select 1 from public.players where group_id = r.group_id and user_id = r.user_id and removed_at is null) then return; end if;
  -- If the guest they picked was claimed meanwhile, they join as a new player.
  select id into claim from public.players where id = r.claim_player_id and user_id is null and removed_at is null;
  perform public.gn_add_member(r.group_id, r.user_id, claim);
end $$;

create function public.reject_request(request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.join_requests;
begin
  select * into r from public.join_requests where id = request_id;
  if r.id is null then perform public.gn_fail('P0002', 'Request not found'); end if;
  perform public.gn_require(r.group_id, 'admin');
  delete from public.join_requests where id = r.id;
end $$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.set_username(text), public.delete_account(),
  public.create_group(text, text[]), public.update_group(uuid, text, int, int, boolean, boolean), public.delete_group(uuid),
  public.leave_group(uuid), public.invite_code(uuid), public.reset_invite(uuid),
  public.add_player(uuid, text), public.rename_player(uuid, text), public.make_admin(uuid), public.remove_player(uuid),
  public.restore_player(uuid), public.unlink_player(uuid),
  public.save_match(uuid, uuid, uuid[], uuid[], int, int, int, text, text, text), public.delete_match(uuid),
  public.set_session(uuid, text, int, uuid[]), public.set_presence(uuid, boolean), public.skip_players(uuid, uuid[]),
  public.end_session(uuid),
  public.invite_preview(text), public.invite_claimable(text), public.join_group(text, uuid),
  public.approve_request(uuid), public.reject_request(uuid)
to authenticated;
grant execute on function public.invite_preview(text) to anon;
-- Row-level security policies call this as the reading user.
grant execute on function public.gn_level(uuid) to authenticated;
