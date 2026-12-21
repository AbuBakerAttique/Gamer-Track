-- PLAN.md build steps 10 to 12, with the owner's answers of 21 December 2026.
--
-- Step 10: confirmation, disputes, merging players.
--   * A match counts at once. It is unconfirmed until an opponent confirms it, and counts as
--     confirmed 24 hours after it was played (worked out when read, so no scheduled job).
--   * Any player in the match can dispute it, giving the score they think is right. A
--     disputed match is left out of ratings until an admin settles it: keep the score, take
--     the disputed one, or type another. Settling (or an admin edit) confirms the match.
--   * Only a guest can be merged into another player of the group. Refused when the two
--     were ever in the same match.
-- Step 11: "Ready to play" lasts 3 hours or until switched off.
-- Step 12: global profiles, challenges, block and report.
--   * Global features need the player to confirm they are 18 or over.
--   * The PSN ID is shown only to the other player of an accepted challenge.
--   * A challenge is one match. It counts for the global rating only once both players
--     have confirmed the result (the app applies the monthly limit of 3 per pair).
--   * Reports are stored for the database owner to read; there is no moderation screen.

-- ---------------------------------------------------------------------------
-- Step 10: confirmation and disputes
-- ---------------------------------------------------------------------------

alter table public.matches
  add column confirmed_at timestamptz,
  add column confirmed_by uuid references public.profiles (id) on delete set null,
  add column disputed_at timestamptz,
  add column disputed_by uuid references public.profiles (id) on delete set null,
  add column dispute_goals_a int check (dispute_goals_a between 0 and 99),
  add column dispute_goals_b int check (dispute_goals_b between 0 and 99),
  add column dispute_note text not null default '';

create function public.gn_match(match_id uuid) returns public.matches
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.matches;
begin
  select * into m from public.matches where id = match_id;
  if m.id is null then perform public.gn_fail('P0002', 'Match not found'); end if;
  return m;
end $$;

-- An opponent confirms: a player in the match, on the other side from whoever entered it.
create function public.confirm_match(match_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.matches := public.gn_match(match_id);
  me public.players := public.gn_require(m.group_id);
  creator uuid;
begin
  if not (me.id = any (m.side_a || m.side_b)) then perform public.gn_fail('42501', 'Only a player in this match can confirm it'); end if;
  if m.disputed_at is not null then perform public.gn_fail('22023', 'This match is disputed. An admin settles it.'); end if;
  select p.id into creator from public.players p where p.group_id = m.group_id and p.user_id = m.created_by;
  if m.created_by = auth.uid()
     or (creator = any (m.side_a) and me.id = any (m.side_a))
     or (creator = any (m.side_b) and me.id = any (m.side_b)) then
    perform public.gn_fail('42501', 'An opponent confirms a result, not the side that entered it');
  end if;
  if m.confirmed_at is null then
    update public.matches set confirmed_at = now(), confirmed_by = auth.uid() where id = m.id;
  end if;
end $$;

-- Any player in the match disputes it with the score they think is right.
create function public.dispute_match(match_id uuid, goals_a int, goals_b int, note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.matches := public.gn_match(match_id);
  me public.players := public.gn_require(m.group_id);
begin
  if not (me.id = any (m.side_a || m.side_b)) then perform public.gn_fail('42501', 'Only a player in this match can dispute it'); end if;
  if m.disputed_at is not null then perform public.gn_fail('22023', 'This match is already disputed'); end if;
  if goals_a is null or goals_b is null or goals_a not between 0 and 99 or goals_b not between 0 and 99 then
    perform public.gn_fail('22023', 'Goals must be whole numbers from 0 to 99');
  end if;
  update public.matches set disputed_at = now(), disputed_by = auth.uid(),
    dispute_goals_a = dispute_match.goals_a, dispute_goals_b = dispute_match.goals_b,
    dispute_note = left(trim(coalesce(note, '')), 140), confirmed_at = null, confirmed_by = null
  where id = m.id;
end $$;

-- Admins settle: 'keep' the score, take the 'disputed' score, or set an 'other' score.
create function public.settle_dispute(match_id uuid, choice text, goals_a int default null, goals_b int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.matches := public.gn_match(match_id);
  ga int;
  gb int;
begin
  perform public.gn_require(m.group_id, 'admin');
  if m.disputed_at is null then perform public.gn_fail('22023', 'This match is not disputed'); end if;
  if choice = 'keep' then ga := m.goals_a; gb := m.goals_b;
  elsif choice = 'disputed' then ga := m.dispute_goals_a; gb := m.dispute_goals_b;
  elsif choice = 'other' then ga := goals_a; gb := goals_b;
  else perform public.gn_fail('22023', 'Pick keep, disputed or other');
  end if;
  if ga is null or gb is null or ga not between 0 and 99 or gb not between 0 and 99 then
    perform public.gn_fail('22023', 'Goals must be whole numbers from 0 to 99');
  end if;
  update public.matches set goals_a = ga, goals_b = gb,
    penalty_winner = case when ga = gb then penalty_winner end,
    disputed_at = null, disputed_by = null, dispute_goals_a = null, dispute_goals_b = null, dispute_note = '',
    confirmed_at = now(), confirmed_by = auth.uid(), updated_at = now()
  where id = m.id;
end $$;

-- An admin editing a disputed match's score or players settles it (PLAN.md flow 4).
create function public.gn_edit_settles() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.disputed_at is not null and new.disputed_at is not distinct from old.disputed_at
     and (new.goals_a, new.goals_b, new.side_a, new.side_b) is distinct from (old.goals_a, old.goals_b, old.side_a, old.side_b) then
    new.disputed_at := null; new.disputed_by := null; new.dispute_goals_a := null; new.dispute_goals_b := null; new.dispute_note := '';
    new.confirmed_at := now(); new.confirmed_by := auth.uid();
  end if;
  return new;
end $$;
create trigger edit_settles before update on public.matches for each row execute function public.gn_edit_settles();

-- ---------------------------------------------------------------------------
-- Step 10: merging a guest into another player
-- ---------------------------------------------------------------------------

create function public.merge_players(from_id uuid, into_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  src public.players := public.gn_player(from_id);
  dst public.players := public.gn_player(into_id);
  clashes int;
  dates text;
begin
  perform public.gn_require(src.group_id, 'admin');
  if dst.group_id <> src.group_id then perform public.gn_fail('P0002', 'Player not found'); end if;
  if src.id = dst.id then perform public.gn_fail('22023', 'Pick two different players'); end if;
  if src.user_id is not null then perform public.gn_fail('22023', 'Only a guest can be merged into another player'); end if;
  if dst.removed_at is not null then perform public.gn_fail('22023', 'Add ' || dst.name || ' back first'); end if;
  select count(*), string_agg(to_char(played_at at time zone 'utc', 'DD Mon'), ', ' order by played_at)
    into clashes, dates
  from public.matches
  where group_id = src.group_id and src.id = any (side_a || side_b) and dst.id = any (side_a || side_b);
  if clashes > 0 then
    perform public.gn_fail('22023', src.name || ' and ' || dst.name || ' played in the same match ' || clashes
      || case when clashes = 1 then ' time' else ' times' end || ' (' || dates || '). Fix or delete those matches first.');
  end if;

  update public.matches set side_a = array_replace(side_a, src.id, dst.id), side_b = array_replace(side_b, src.id, dst.id)
  where group_id = src.group_id and src.id = any (side_a || side_b);
  update public.sessions set
    present = case when dst.id = any (present) then array_remove(present, src.id) else array_replace(present, src.id, dst.id) end,
    skipped = case when dst.id = any (skipped) then array_remove(skipped, src.id) else array_replace(skipped, src.id, dst.id) end,
    arrivals = case when arrivals ? src.id::text and not arrivals ? dst.id::text
      then (arrivals - src.id::text) || jsonb_build_object(dst.id::text, arrivals -> src.id::text)
      else arrivals - src.id::text end
  where group_id = src.group_id and (src.id = any (present) or src.id = any (skipped) or arrivals ? src.id::text);
  update public.join_requests set claim_player_id = null where claim_player_id = src.id;
  delete from public.shares where group_id = src.group_id and kind = 'season' and split_part(ref, ':', 2) = src.id::text;
  delete from public.players where id = src.id;
end $$;

-- ---------------------------------------------------------------------------
-- Step 11: ready to play
-- ---------------------------------------------------------------------------

alter table public.players add column ready_until timestamptz;

create function public.set_ready(g uuid, ready boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.players := public.gn_require(g);
begin
  update public.players set ready_until = case when coalesce(ready, false) then now() + interval '3 hours' end where id = me.id;
end $$;

-- A player changing hands or removed also stops being ready.
create or replace function public.gn_reset_agreement() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id or (new.removed_at is not null and old.removed_at is null) then
    new.public_agreed := false;
    new.ready_until := null;
  end if;
  return new;
end $$;

-- The public page leaves disputed matches out, like the tables.
create or replace function public.public_group(g uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  grp public.groups;
begin
  if g is null or not public.gn_is_public(g) then perform public.gn_fail('P0002', 'This group is not public'); end if;
  select * into grp from public.groups where id = g;
  return jsonb_build_object(
    'id', grp.id,
    'name', grp.name,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'username', q.username, 'guest', q.guest_no, 'removed', q.removed) order by q.created_at, q.id)
      from (
        select p.id, p.created_at, p.removed_at is not null as removed,
          case when p.user_id is not null and p.removed_at is null then pr.username end as username,
          case when p.user_id is null and p.removed_at is null
            then row_number() over (partition by (p.user_id is null and p.removed_at is null) order by p.created_at, p.id)
          end as guest_no
        from public.players p
        left join public.profiles pr on pr.id = p.user_id
        where p.group_id = g
      ) q
    ), '[]'),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', m.id, 'sideA', m.side_a, 'sideB', m.side_b, 'goalsA', m.goals_a, 'goalsB', m.goals_b,
          'halfLength', m.half_length, 'penaltyWinner', m.penalty_winner, 'playedAt', m.played_at
        ) order by m.played_at, m.id)
      from public.matches m where m.group_id = g and m.disputed_at is null
    ), '[]')
  );
end $$;

-- ---------------------------------------------------------------------------
-- Step 12: global profile (the private parts never leave through a table read)
-- ---------------------------------------------------------------------------

alter table public.profiles add column public_profile boolean not null default false;

create table public.private_profiles (
  id uuid primary key references public.profiles (id) on delete cascade,
  country text not null default '' check (country = '' or country ~ '^[A-Z]{2}$'),
  psn_id text not null default '' check (psn_id = '' or psn_id ~ '^[A-Za-z][A-Za-z0-9_-]{2,15}$'),
  adult_at timestamptz
);
alter table public.private_profiles enable row level security;

create function public.gn_private() returns public.private_profiles
language plpgsql security definer set search_path = '' as $$
declare
  me public.private_profiles;
begin
  perform public.gn_username();
  insert into public.private_profiles (id) values (auth.uid()) on conflict (id) do nothing;
  select * into me from public.private_profiles where id = auth.uid();
  return me;
end $$;

create function public.gn_require_adult() returns public.private_profiles
language plpgsql security definer set search_path = '' as $$
declare
  me public.private_profiles := public.gn_private();
begin
  if me.adult_at is null then perform public.gn_fail('42501', 'Global play is for players aged 18 or over. Confirm your age first.'); end if;
  return me;
end $$;

create function public.my_global() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.private_profiles := public.gn_private();
begin
  return jsonb_build_object(
    'publicProfile', (select public_profile from public.profiles where id = auth.uid()),
    'country', me.country,
    'psnId', me.psn_id,
    'adult', me.adult_at is not null
  );
end $$;

create function public.confirm_adult() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.gn_private();
  update public.private_profiles set adult_at = coalesce(adult_at, now()) where id = auth.uid();
end $$;

-- Turning the public profile on needs the age check and a PSN ID; off is always allowed.
create function public.set_global_profile(public_profile boolean, country text, psn_id text) returns void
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
    if clean_psn = '' then perform public.gn_fail('22023', 'Add your PSN ID, so the players you challenge can find you'); end if;
  end if;
  update public.private_profiles set country = clean_country, psn_id = clean_psn where id = auth.uid();
  update public.profiles p set public_profile = coalesce(set_global_profile.public_profile, false) where p.id = auth.uid();
  if not coalesce(set_global_profile.public_profile, false) then
    -- A hidden profile takes no new challenges; open ones are cancelled.
    update public.challenges set status = 'cancelled', responded_at = now()
    where status = 'pending' and (from_user = auth.uid() or to_user = auth.uid());
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Step 12: block and report
-- ---------------------------------------------------------------------------

create table public.blocks (
  blocker uuid not null references public.profiles (id) on delete cascade,
  blocked uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);
alter table public.blocks enable row level security;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references public.profiles (id) on delete set null,
  reported uuid references public.profiles (id) on delete set null,
  challenge_id uuid,
  reason text not null,
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
-- No grants and no policies: only the database owner reads reports (Supabase dashboard).

create function public.gn_user_by_name(name text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  found uuid;
begin
  select id into found from public.profiles where username = lower(trim(coalesce(name, '')));
  if found is null then perform public.gn_fail('P0002', 'Player not found'); end if;
  return found;
end $$;

create function public.gn_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a))
$$;

create function public.block_user(username text, block boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare
  other uuid := public.gn_user_by_name(username);
begin
  perform public.gn_username();
  if other = auth.uid() then perform public.gn_fail('22023', 'You cannot block yourself'); end if;
  if coalesce(block, true) then
    insert into public.blocks (blocker, blocked) values (auth.uid(), other) on conflict do nothing;
    update public.challenges set status = 'cancelled', responded_at = now()
    where status = 'pending' and ((from_user = auth.uid() and to_user = other) or (from_user = other and to_user = auth.uid()));
  else
    delete from public.blocks where blocker = auth.uid() and blocked = other;
  end if;
end $$;

create function public.my_blocks() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(p.username order by p.username), '[]')
  from public.blocks b join public.profiles p on p.id = b.blocked
  where b.blocker = auth.uid()
$$;

create function public.report_user(username text, reason text, challenge_id uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  other uuid := public.gn_user_by_name(username);
  clean text := left(trim(coalesce(reason, '')), 500);
begin
  perform public.gn_username();
  if other = auth.uid() then perform public.gn_fail('22023', 'You cannot report yourself'); end if;
  if clean = '' then perform public.gn_fail('22023', 'Say what happened'); end if;
  if (select count(*) from public.reports where reporter = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    perform public.gn_fail('22023', 'Too many reports today. Try again tomorrow.');
  end if;
  insert into public.reports (reporter, reported, challenge_id, reason) values (auth.uid(), other, report_user.challenge_id, clean);
end $$;

-- ---------------------------------------------------------------------------
-- Step 12: challenges (one challenge is one match)
-- ---------------------------------------------------------------------------

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled', 'done')),
  half_length int not null default 4 check (half_length in (3, 4, 5, 6)),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  -- The result, from the challenger's side. Entered by one player, confirmed by the other.
  goals_from int check (goals_from between 0 and 99),
  goals_to int check (goals_to between 0 and 99),
  result_by uuid references public.profiles (id) on delete set null,
  result_at timestamptz,
  confirmed_at timestamptz,
  check (from_user <> to_user)
);
create index challenges_from on public.challenges (from_user);
create index challenges_to on public.challenges (to_user);
alter table public.challenges enable row level security;

create function public.gn_challenge(challenge_id uuid) returns public.challenges
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.challenges;
begin
  select * into c from public.challenges where id = challenge_id and (from_user = auth.uid() or to_user = auth.uid());
  if c.id is null then perform public.gn_fail('P0002', 'Challenge not found'); end if;
  return c;
end $$;

create function public.send_challenge(username text, half_length int default 4) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.private_profiles := public.gn_require_adult();
  other uuid := public.gn_user_by_name(username);
  made uuid;
begin
  if other = auth.uid() then perform public.gn_fail('22023', 'You cannot challenge yourself'); end if;
  if me.psn_id = '' then perform public.gn_fail('22023', 'Add your PSN ID first, so they can find you'); end if;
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

create function public.respond_challenge(challenge_id uuid, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.challenges := public.gn_challenge(challenge_id);
begin
  if c.to_user <> auth.uid() then perform public.gn_fail('42501', 'Only the challenged player can answer'); end if;
  if c.status <> 'pending' then perform public.gn_fail('22023', 'This challenge has already been answered'); end if;
  if coalesce(accept, false) then
    perform public.gn_require_adult();
    if (select psn_id from public.private_profiles where id = auth.uid()) = '' then
      perform public.gn_fail('22023', 'Add your PSN ID first, so they can find you');
    end if;
    if public.gn_blocked(c.from_user, c.to_user) then perform public.gn_fail('22023', 'This challenge can no longer be accepted'); end if;
  end if;
  update public.challenges set status = case when coalesce(accept, false) then 'accepted' else 'declined' end, responded_at = now()
  where id = c.id;
end $$;

create function public.cancel_challenge(challenge_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.challenges := public.gn_challenge(challenge_id);
begin
  if c.status = 'pending' and c.from_user = auth.uid() then null;
  elsif c.status = 'accepted' and c.result_by is null then null;
  else perform public.gn_fail('22023', 'This challenge cannot be called off now');
  end if;
  update public.challenges set status = 'cancelled', responded_at = now() where id = c.id;
end $$;

-- Either player enters the result, from their own side; the other confirms or sends it back.
create function public.enter_challenge_result(challenge_id uuid, my_goals int, their_goals int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.challenges := public.gn_challenge(challenge_id);
begin
  if c.status <> 'accepted' then perform public.gn_fail('22023', 'Results are entered for accepted challenges'); end if;
  if c.result_by is not null then perform public.gn_fail('22023', 'A result is already waiting to be confirmed'); end if;
  if my_goals is null or their_goals is null or my_goals not between 0 and 99 or their_goals not between 0 and 99 then
    perform public.gn_fail('22023', 'Goals must be whole numbers from 0 to 99');
  end if;
  update public.challenges set
    goals_from = case when c.from_user = auth.uid() then my_goals else their_goals end,
    goals_to = case when c.from_user = auth.uid() then their_goals else my_goals end,
    result_by = auth.uid(), result_at = now()
  where id = c.id;
end $$;

create function public.confirm_challenge_result(challenge_id uuid, agree boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.challenges := public.gn_challenge(challenge_id);
begin
  if c.status <> 'accepted' or c.result_by is null then perform public.gn_fail('22023', 'There is no result to confirm'); end if;
  if c.result_by = auth.uid() then perform public.gn_fail('42501', 'The other player confirms the result'); end if;
  if coalesce(agree, false) then
    update public.challenges set status = 'done', confirmed_at = now() where id = c.id;
  else
    update public.challenges set goals_from = null, goals_to = null, result_by = null, result_at = null where id = c.id;
  end if;
end $$;

-- The caller's challenges. The other player's PSN ID shows only once accepted.
create function public.my_challenges() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'mine', c.from_user = auth.uid(),
      'other', p.username,
      'status', c.status,
      'halfLength', c.half_length,
      'createdAt', c.created_at,
      'psnId', case when c.status in ('accepted', 'done') then pp.psn_id end,
      'myGoals', case when c.from_user = auth.uid() then c.goals_from else c.goals_to end,
      'theirGoals', case when c.from_user = auth.uid() then c.goals_to else c.goals_from end,
      'enteredByMe', c.result_by = auth.uid(),
      'confirmedAt', c.confirmed_at
    ) order by c.created_at desc), '[]')
  from public.challenges c
  join public.profiles p on p.id = case when c.from_user = auth.uid() then c.to_user else c.from_user end
  left join public.private_profiles pp on pp.id = p.id
  where (c.from_user = auth.uid() or c.to_user = auth.uid())
    and (c.status in ('pending', 'accepted') or c.created_at > now() - interval '60 days')
$$;

-- Everything the global table is worked out from: public players and confirmed results.
-- Results of players who are not public count for their opponents, without a name.
create function public.global_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'country', coalesce(pp.country, '')))
      from public.profiles p left join public.private_profiles pp on pp.id = p.id
      where p.public_profile
    ), '[]'),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', c.id, 'a', c.from_user, 'b', c.to_user, 'goalsA', c.goals_from, 'goalsB', c.goals_to,
          'halfLength', c.half_length, 'confirmedAt', c.confirmed_at
        ) order by c.confirmed_at, c.id)
      from public.challenges c where c.status = 'done'
    ), '[]')
  )
$$;

-- Global cards (player and rank) belong to a user, not a group.
alter table public.shares alter column group_id drop not null;
alter table public.shares drop constraint shares_kind_check;
alter table public.shares add constraint shares_kind_check check (kind in ('result', 'recap', 'season', 'player', 'rank'));
create unique index shares_global on public.shares (kind, ref) where group_id is null;

create function public.create_global_share(kind text, card jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  code text;
begin
  perform public.gn_username();
  if kind not in ('player', 'rank') then perform public.gn_fail('22023', 'Unknown card'); end if;
  if not (select public_profile from public.profiles where id = auth.uid()) then
    perform public.gn_fail('22023', 'Turn on your public profile to share a global card');
  end if;
  if card is null or jsonb_typeof(card) <> 'object' or octet_length(card::text) > 8000 then
    perform public.gn_fail('22023', 'That card is too big to share');
  end if;
  -- Update, else insert: "on conflict" cannot name this partial index, and the parameter
  -- kind shares the column's name.
  update public.shares s set card = create_global_share.card, updated_at = now()
  where s.group_id is null and s.kind = create_global_share.kind and s.ref = auth.uid()::text
  returning s.id into code;
  if code is null then
    insert into public.shares (group_id, kind, ref, card, created_by)
    values (null, create_global_share.kind, auth.uid()::text, create_global_share.card, auth.uid())
    returning shares.id into code;
  end if;
  return code;
end $$;

create or replace function public.share_card(code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.shares;
  grp public.groups;
begin
  select * into s from public.shares where id = code;
  if s.id is null then perform public.gn_fail('P0002', 'This card no longer exists'); end if;
  if s.group_id is null then
    -- A global card is shown only while its owner's profile is public.
    if not coalesce((select public_profile from public.profiles where id = s.created_by), false) then
      perform public.gn_fail('P0002', 'This card no longer exists');
    end if;
    return jsonb_build_object('kind', s.kind, 'groupId', null, 'groupName', 'GameNight global', 'publicPage', false,
      'card', s.card, 'updatedAt', s.updated_at);
  end if;
  select * into grp from public.groups where id = s.group_id;
  return jsonb_build_object(
    'kind', s.kind, 'groupId', grp.id, 'groupName', grp.name, 'publicPage', public.gn_is_public(grp.id),
    'card', s.card, 'updatedAt', s.updated_at
  );
end $$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke execute on function
  public.gn_match(uuid), public.confirm_match(uuid), public.dispute_match(uuid, int, int, text),
  public.settle_dispute(uuid, text, int, int), public.gn_edit_settles(), public.merge_players(uuid, uuid),
  public.set_ready(uuid, boolean),
  public.gn_private(), public.gn_require_adult(), public.my_global(), public.confirm_adult(),
  public.set_global_profile(boolean, text, text),
  public.gn_user_by_name(text), public.gn_blocked(uuid, uuid), public.block_user(text, boolean), public.my_blocks(),
  public.report_user(text, text, uuid),
  public.gn_challenge(uuid), public.send_challenge(text, int), public.respond_challenge(uuid, boolean),
  public.cancel_challenge(uuid), public.enter_challenge_result(uuid, int, int), public.confirm_challenge_result(uuid, boolean),
  public.my_challenges(), public.global_data(), public.create_global_share(text, jsonb)
from public, anon, authenticated;
revoke all on public.private_profiles, public.blocks, public.reports, public.challenges from anon, authenticated;

grant execute on function
  public.confirm_match(uuid), public.dispute_match(uuid, int, int, text), public.settle_dispute(uuid, text, int, int),
  public.merge_players(uuid, uuid), public.set_ready(uuid, boolean),
  public.my_global(), public.confirm_adult(), public.set_global_profile(boolean, text, text),
  public.block_user(text, boolean), public.my_blocks(), public.report_user(text, text, uuid),
  public.send_challenge(text, int), public.respond_challenge(uuid, boolean), public.cancel_challenge(uuid),
  public.enter_challenge_result(uuid, int, int), public.confirm_challenge_result(uuid, boolean),
  public.my_challenges(), public.global_data(), public.create_global_share(text, jsonb)
to authenticated;
