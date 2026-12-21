-- Sharing (PLAN.md build step 9): result cards, session recaps, season cards and the
-- opt-in public group page.
--
-- Public page rules (PLAN.md "Sharing", and the owner's answers of 21 December 2026):
--   * An admin asks for the page (groups.public_requested).
--   * It is public only while every active member with an account has agreed
--     (players.public_agreed). A newcomer has not agreed yet, so the page is hidden again
--     until they do; anyone can withdraw, which hides it too.
--   * Visitors see usernames and results only. Guests cannot agree, so they show as
--     "Guest 1", "Guest 2"; former players show without a name.
--
-- Cards: a member saves a card (worked out in the app from match history) and gets a short
-- link. Visitors can open the link and see that card only, nothing else of the group.

alter table public.groups add column public_requested boolean not null default false;
alter table public.players add column public_agreed boolean not null default false;
grant select (public_requested) on public.groups to authenticated;

-- An agreement belongs to the account that gave it. When a player changes hands (claimed,
-- left, unlinked, account deleted) or is removed, it is cleared and must be given again.
create function public.gn_reset_agreement() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id or (new.removed_at is not null and old.removed_at is null) then
    new.public_agreed := false;
  end if;
  return new;
end $$;
create trigger reset_agreement before update of user_id, removed_at on public.players
  for each row execute function public.gn_reset_agreement();

create function public.gn_is_public(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select public_requested from public.groups where id = g), false)
    and not exists (
      select 1 from public.players
      where group_id = g and user_id is not null and removed_at is null and not public_agreed
    )
$$;

-- ---------------------------------------------------------------------------
-- Public page: asking and agreeing
-- ---------------------------------------------------------------------------

-- Admins ask for the public page, which counts as their own agreement, or switch it off,
-- which clears every agreement so a later request is agreed afresh.
create function public.set_public_page(g uuid, turn_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.players := public.gn_require(g, 'admin');
begin
  if coalesce(turn_on, false) then
    update public.groups set public_requested = true where id = g;
    update public.players set public_agreed = true where id = me.id;
  else
    update public.groups set public_requested = false where id = g;
    update public.players set public_agreed = false where group_id = g and public_agreed;
  end if;
end $$;

-- A member agrees to the public page, or withdraws.
create function public.agree_public_page(g uuid, agree boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.players := public.gn_require(g);
begin
  if coalesce(agree, false) and not (select public_requested from public.groups where id = g) then
    perform public.gn_fail('22023', 'No admin has asked to make this group public');
  end if;
  update public.players set public_agreed = coalesce(agree, false) where id = me.id;
end $$;

-- ---------------------------------------------------------------------------
-- Public page: what visitors read
-- ---------------------------------------------------------------------------

-- Public groups for the home page, most recently played first.
create function public.public_groups() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.item order by x.last_played desc nulls last), '[]')
  from (
    select
      jsonb_build_object(
        'id', g.id,
        'name', g.name,
        'members', (select count(*) from public.players p where p.group_id = g.id and p.removed_at is null),
        'matches', (select count(*) from public.matches m where m.group_id = g.id)
      ) as item,
      (select max(m.played_at) from public.matches m where m.group_id = g.id) as last_played
    from public.groups g
    where g.public_requested and public.gn_is_public(g.id)
    order by last_played desc nulls last
    limit 50
  ) x
$$;

-- One public group: usernames and results only. Guests are numbered, never named.
create function public.public_group(g uuid) returns jsonb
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
      select jsonb_agg(jsonb_build_object(
          'id', q.id,
          'username', q.username,
          'guest', q.guest_no,
          'removed', q.removed
        ) order by q.created_at, q.id)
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
          'id', m.id,
          'sideA', m.side_a,
          'sideB', m.side_b,
          'goalsA', m.goals_a,
          'goalsB', m.goals_b,
          'halfLength', m.half_length,
          'penaltyWinner', m.penalty_winner,
          'playedAt', m.played_at
        ) order by m.played_at, m.id)
      from public.matches m where m.group_id = g
    ), '[]')
  );
end $$;

-- ---------------------------------------------------------------------------
-- Cards
-- ---------------------------------------------------------------------------

create table public.shares (
  -- A short random code, like the invite code, so links cannot be guessed.
  id text primary key default public.gn_invite_code(),
  group_id uuid not null references public.groups (id) on delete cascade,
  kind text not null check (kind in ('result', 'recap', 'season')),
  -- result: match id; recap: session id; season: "YYYY-MM:<player id>"
  ref text not null,
  card jsonb not null,
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (group_id, kind, ref)
);
alter table public.shares enable row level security;
-- No policies and no grants: shares are read only through share_card().

-- Saves a card and returns its code. Sharing the same match, night or season again keeps
-- the code and updates the card, so an edited result shows correctly on the old link.
create function public.create_share(g uuid, kind text, ref text, card jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me public.players := public.gn_require(g);
  uuid_pattern text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  code text;
begin
  if kind = 'result' then
    if ref !~ ('^' || uuid_pattern || '$') or not exists (select 1 from public.matches m where m.id = ref::uuid and m.group_id = g) then
      perform public.gn_fail('P0002', 'Match not found');
    end if;
  elsif kind = 'recap' then
    if ref !~ ('^' || uuid_pattern || '$') or not exists (select 1 from public.sessions s where s.id = ref::uuid and s.group_id = g) then
      perform public.gn_fail('P0002', 'Session not found');
    end if;
  elsif kind = 'season' then
    if ref !~ ('^\d{4}-\d{2}:' || uuid_pattern || '$') or not exists (
      select 1 from public.players p where p.id = split_part(ref, ':', 2)::uuid and p.group_id = g
    ) then
      perform public.gn_fail('P0002', 'Player not found');
    end if;
    if split_part(ref, ':', 1) >= to_char(now() at time zone 'utc', 'YYYY-MM') then
      perform public.gn_fail('22023', 'A season card is ready when the month is over');
    end if;
  else
    perform public.gn_fail('22023', 'Unknown card');
  end if;
  if card is null or jsonb_typeof(card) <> 'object' or octet_length(card::text) > 8000 then
    perform public.gn_fail('22023', 'That card is too big to share');
  end if;

  insert into public.shares (group_id, kind, ref, card, created_by)
  values (g, kind, ref, card, auth.uid())
  -- Named, because the parameters kind and ref share the columns' names.
  on conflict on constraint shares_group_id_kind_ref_key
  do update set card = excluded.card, created_by = excluded.created_by, updated_at = now()
  returning shares.id into code;
  return code;
end $$;

-- Public: one card by its code, with the group's current name and whether it has a public page.
create function public.share_card(code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.shares;
  grp public.groups;
begin
  select * into s from public.shares where id = code;
  if s.id is null then perform public.gn_fail('P0002', 'This card no longer exists'); end if;
  select * into grp from public.groups where id = s.group_id;
  return jsonb_build_object(
    'kind', s.kind,
    'groupId', grp.id,
    'groupName', grp.name,
    'publicPage', public.gn_is_public(grp.id),
    'card', s.card,
    'updatedAt', s.updated_at
  );
end $$;

-- A deleted match takes its result card with it.
create or replace function public.delete_match(match_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
begin
  select * into m from public.matches where id = match_id;
  if m.id is null then perform public.gn_fail('P0002', 'Match not found'); end if;
  perform public.gn_require(m.group_id, 'admin');
  delete from public.shares where group_id = m.group_id and kind = 'result' and ref = m.id::text;
  delete from public.matches where id = m.id;
end $$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

-- New functions are executable by everyone by default; take that away first.
revoke execute on function
  public.gn_reset_agreement(), public.gn_is_public(uuid),
  public.set_public_page(uuid, boolean), public.agree_public_page(uuid, boolean),
  public.public_groups(), public.public_group(uuid),
  public.create_share(uuid, text, text, jsonb), public.share_card(text)
from public, anon, authenticated;
revoke all on public.shares from anon, authenticated;

grant execute on function
  public.set_public_page(uuid, boolean), public.agree_public_page(uuid, boolean),
  public.create_share(uuid, text, text, jsonb)
to authenticated;
-- The public page and shared cards open without signing in.
grant execute on function public.public_groups(), public.public_group(uuid), public.share_card(text) to anon, authenticated;
