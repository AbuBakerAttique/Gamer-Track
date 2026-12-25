-- Chain Five: an online card-and-board game for the members of a group (owner's request,
-- 25 December 2026). Two standard decks without jokers (104 cards). Each card that is not a Jack is
-- on the 10 by 10 board twice; the four corners are free spaces that count for everyone. On your
-- turn you play a card from your hand and put a chip on a matching open space; two-eyed Jacks (JD,
-- JC) go on any open space, one-eyed Jacks (JS, JH) take an opponent's chip off instead, unless it
-- is part of a finished line. Five in a row (across, down or diagonally) is a line. Two teams need
-- two lines (the second may share one space with the first), three teams need one.
--
--   * Players: 2 to 12 members with an account, a number divisible by 2 or 3. Up to 3 play on
--     their own; more must play in 2 or 3 teams. Seats alternate teams (seat i is team i % teams).
--   * Hands are secret: chain_hands is readable only by its owner, and the deck and the discards
--     (chain_private) by nobody. Every move is a function here that checks the rules, deals the
--     replacement card and finds new lines, so a changed app cannot cheat.
--   * Online play has no "forgot to draw": the replacement card is drawn with every move. A dead
--     card (both its spaces covered) can be swapped once a turn, before playing.
--   * One unfinished game per group at a time.
--   * The board layout is generated from frontend/src/lib/game/chain.ts (BOARD); keep them the same.

create table public.chain_games (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'done')),
  teams int not null default 2 check (teams in (2, 3)),
  -- User ids in seat order.
  seats uuid[] not null default '{}',
  -- Whose turn: an index into seats, from 0.
  turn int not null default 0,
  -- 100 spaces, row by row: '' open, or the team number of the chip on it ('0', '1', '2').
  board text[] not null default array_fill(''::text, array[100]),
  -- Spaces in a finished line (they can't be taken off), and the lines: [{team, cells: [5 spaces]}].
  locked int[] not null default '{}',
  lines jsonb not null default '[]',
  -- Each seat's last played card, face up: {"0": "QH", ...}.
  discards jsonb not null default '{}',
  deck_left int not null default 0,
  winner int,
  last_move jsonb,
  dead_used boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create unique index chain_games_one_open on public.chain_games (group_id) where status <> 'done';
create index chain_games_group on public.chain_games (group_id, created_at);

create table public.chain_hands (
  game_id uuid not null references public.chain_games (id) on delete cascade,
  user_id uuid not null,
  cards text[] not null default '{}',
  primary key (game_id, user_id)
);

create table public.chain_private (
  game_id uuid primary key references public.chain_games (id) on delete cascade,
  deck text[] not null default '{}',
  discard text[] not null default '{}'
);

alter table public.chain_games enable row level security;
alter table public.chain_hands enable row level security;
alter table public.chain_private enable row level security;
revoke all on public.chain_games, public.chain_hands, public.chain_private from anon, authenticated;
grant select on public.chain_games, public.chain_hands to authenticated;

create policy "members read their group's games" on public.chain_games for select to authenticated
  using (public.gn_level(group_id) is not null);
create policy "players read their own hand" on public.chain_hands for select to authenticated
  using (user_id = auth.uid());
-- chain_private: no policy, so nobody reads the deck.

-- Every move changes the game row, so everyone watching the group sees it live.
create trigger broadcast after insert or update or delete on public.chain_games for each row execute function public.gn_broadcast();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- The board, row by row ('' for the four corners). Generated from BOARD in chain.ts.
create function public.gn_chain_board() returns text[]
language sql immutable set search_path = '' as $$
  select array['','AS','2S','3S','4S','AD','2D','3D','4D','','5S','6S','7S','8S','9S','5D','6D','7D','8D','9D','10S','QS','KS','AH','2H','10D','QD','KD','AC','2C','3H','4H','5H','6H','7H','3C','4C','5C','6C','7C','8H','9H','10H','QH','KH','8C','9C','10C','QC','KC','AS','2S','3S','4S','5S','AD','2D','3D','4D','5D','6S','7S','8S','9S','10S','6D','7D','8D','9D','10D','QS','KS','AH','2H','3H','QD','KD','AC','2C','3C','4H','5H','6H','7H','8H','4C','5C','6C','7C','8C','','9H','10H','QH','KH','9C','10C','QC','KC','']::text[]
$$;

-- Two standard decks, Jacks included, no jokers: 104 cards like 'AS', '10H', 'JD'.
create function public.gn_chain_deck() returns text[]
language sql immutable set search_path = '' as $$
  select array_agg(r || s)
  from generate_series(1, 2) copy,
    unnest(array['S', 'H', 'D', 'C']) s,
    unnest(array['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']) r
$$;

create function public.gn_chain_hand_size(players int) returns int
language sql immutable set search_path = '' as $$
  select case players when 2 then 7 when 3 then 6 when 4 then 6 when 6 then 5 when 8 then 4 when 9 then 4 when 10 then 3 when 12 then 3 end
$$;

-- The lines after a chip of this team lands on this space: every run of five through it that is all
-- this team's chips (or corners), and that shares at most one space with each line the team has.
create function public.gn_chain_new_lines(board text[], lines jsonb, cell int, team int) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  dirs int[] := array[0, 1, 1, 0, 1, 1, 1, -1];
  d int;
  s int;
  k int;
  r int;
  c int;
  idx int;
  win int[];
  ok boolean;
  shared int;
  line jsonb;
  result jsonb := lines;
begin
  for d in 0..3 loop
    for s in -4..0 loop
      win := '{}';
      ok := true;
      for k in 0..4 loop
        r := cell / 10 + (s + k) * dirs[d * 2 + 1];
        c := cell % 10 + (s + k) * dirs[d * 2 + 2];
        if r < 0 or r > 9 or c < 0 or c > 9 then ok := false; exit; end if;
        idx := r * 10 + c;
        if not (idx in (0, 9, 90, 99) or board[idx + 1] = team::text) then ok := false; exit; end if;
        win := win || idx;
      end loop;
      continue when not ok;
      for line in select value from jsonb_array_elements(result) loop
        continue when (line ->> 'team')::int <> team;
        select count(*) into shared from jsonb_array_elements_text(line -> 'cells') x where x::int = any (win);
        if shared > 1 then ok := false; exit; end if;
      end loop;
      if ok then
        result := result || jsonb_build_array(jsonb_build_object('team', team, 'cells', to_jsonb(win)));
      end if;
    end loop;
  end loop;
  return result;
end $$;

-- The game, locked for a change, for a member of its group.
create function public.gn_chain(game uuid) returns public.chain_games
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games;
begin
  select * into g from public.chain_games where id = game for update;
  if g.id is null then perform public.gn_fail('P0002', 'Game not found'); end if;
  perform public.gn_require(g.group_id);
  return g;
end $$;

-- The game, when it is on and it is the caller's turn.
create function public.gn_chain_turn(game uuid) returns public.chain_games
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain(game);
begin
  if g.status <> 'playing' then perform public.gn_fail('22023', 'The game is not on'); end if;
  if g.seats[g.turn + 1] is distinct from auth.uid() then perform public.gn_fail('42501', 'It is not your turn'); end if;
  return g;
end $$;

-- Takes one card out of the caller's hand, onto the discards.
create function public.gn_chain_discard(g public.chain_games, card text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  hand text[];
  pos int;
begin
  select cards into hand from public.chain_hands where game_id = g.id and user_id = auth.uid();
  pos := array_position(hand, card);
  if pos is null then perform public.gn_fail('22023', 'That card is not in your hand'); end if;
  update public.chain_hands set cards = hand[1:pos - 1] || hand[pos + 1:] where game_id = g.id and user_id = auth.uid();
  update public.chain_private set discard = discard || card where game_id = g.id;
end $$;

-- Deals the caller one card. An empty deck is made again from the discards, shuffled.
-- Returns the cards left in the deck.
create function public.gn_chain_draw(g public.chain_games) returns int
language plpgsql security definer set search_path = '' as $$
declare
  p public.chain_private;
begin
  select * into p from public.chain_private where game_id = g.id for update;
  if cardinality(p.deck) = 0 and cardinality(p.discard) > 0 then
    p.deck := array(select x from unnest(p.discard) x order by random());
    p.discard := '{}';
  end if;
  if cardinality(p.deck) > 0 then
    update public.chain_hands set cards = cards || p.deck[cardinality(p.deck)] where game_id = g.id and user_id = auth.uid();
    p.deck := p.deck[1:cardinality(p.deck) - 1];
  end if;
  update public.chain_private set deck = p.deck, discard = p.discard where game_id = g.id;
  return cardinality(p.deck);
end $$;

-- ---------------------------------------------------------------------------
-- The lobby
-- ---------------------------------------------------------------------------

create function public.chain_create(g uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
begin
  perform public.gn_require(g);
  if exists (select 1 from public.chain_games where group_id = g and status <> 'done') then
    perform public.gn_fail('23505', 'This group already has a game: join it, or end it first');
  end if;
  insert into public.chain_games (group_id, created_by, seats) values (g, auth.uid(), array[auth.uid()]) returning id into made;
  return made;
end $$;

create function public.chain_join(game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain(game);
begin
  if g.status <> 'lobby' then perform public.gn_fail('22023', 'This game has already started'); end if;
  if auth.uid() = any (g.seats) then return; end if;
  if cardinality(g.seats) >= 12 then perform public.gn_fail('22023', 'The game is full: 12 players at most'); end if;
  update public.chain_games set seats = seats || auth.uid(), updated_at = now() where id = g.id;
end $$;

-- Leaves a game that has not started. The last one out closes it.
create function public.chain_leave(game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain(game);
begin
  if g.status <> 'lobby' then perform public.gn_fail('22023', 'You can only leave before the game starts'); end if;
  if cardinality(array_remove(g.seats, auth.uid())) = 0 then
    delete from public.chain_games where id = g.id;
  else
    update public.chain_games set seats = array_remove(seats, auth.uid()), updated_at = now() where id = g.id;
  end if;
end $$;

-- Starts the game: shuffles, deals, and seat 0 plays first. Whoever made the game, or an admin.
-- teams only matters for 6 and 12 players (2 or 3 teams); otherwise it follows from the number.
create function public.chain_start(game uuid, teams int default 2) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain(game);
  n int := cardinality(g.seats);
  h int := public.gn_chain_hand_size(cardinality(g.seats));
  t int := teams;
  deck text[];
  i int;
begin
  if g.status <> 'lobby' then perform public.gn_fail('22023', 'This game has already started'); end if;
  if g.created_by <> auth.uid() and public.gn_level(g.group_id) <> 'admin' then
    perform public.gn_fail('42501', 'Only whoever made the game, or an admin, can start it');
  end if;
  if h is null then perform public.gn_fail('22023', 'Chain Five is for 2, 3, 4, 6, 8, 9, 10 or 12 players'); end if;
  if n <= 3 then
    t := n;
  elsif t not in (2, 3) or n % t <> 0 then
    perform public.gn_fail('22023', n || ' players can''t split evenly into ' || coalesce(t, 0) || ' teams');
  end if;
  deck := array(select x from unnest(public.gn_chain_deck()) x order by random());
  for i in 1..n loop
    insert into public.chain_hands (game_id, user_id, cards) values (g.id, g.seats[i], deck[(i - 1) * h + 1:i * h]);
  end loop;
  deck := deck[n * h + 1:];
  insert into public.chain_private (game_id, deck) values (g.id, deck);
  update public.chain_games
  set status = 'playing', teams = t, turn = 0, deck_left = cardinality(deck), updated_at = now()
  where id = g.id;
end $$;

-- Ends a game early, with no winner. Whoever made it, or an admin.
create function public.chain_end(game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain(game);
begin
  if g.status = 'done' then return; end if;
  if g.created_by <> auth.uid() and public.gn_level(g.group_id) <> 'admin' then
    perform public.gn_fail('42501', 'Only whoever made the game, or an admin, can end it');
  end if;
  if g.status = 'lobby' then
    delete from public.chain_games where id = g.id;
  else
    update public.chain_games set status = 'done', winner = null, finished_at = now(), updated_at = now() where id = g.id;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Moves
-- ---------------------------------------------------------------------------

-- Plays a card on a space (0 to 99, row by row), draws the replacement, and passes the turn.
create function public.chain_play(game uuid, card text, cell int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain_turn(game);
  team int := g.turn % g.teams;
  new_board text[] := g.board;
  new_lines jsonb := g.lines;
  kind text := 'chip';
  left_in_deck int;
  won boolean;
begin
  if cell is null or cell < 0 or cell > 99 then perform public.gn_fail('22023', 'Pick a space on the board'); end if;
  if cell in (0, 9, 90, 99) then perform public.gn_fail('22023', 'The corners are free spaces: nobody plays on them'); end if;
  if not exists (select 1 from public.chain_hands where game_id = g.id and user_id = auth.uid() and card = any (cards)) then
    perform public.gn_fail('22023', 'That card is not in your hand');
  end if;
  if card in ('JS', 'JH') then
    if new_board[cell + 1] = '' or new_board[cell + 1] = team::text then
      perform public.gn_fail('22023', 'A one-eyed Jack takes off an opponent''s chip');
    end if;
    if cell = any (g.locked) then perform public.gn_fail('22023', 'That chip is part of a finished line: it stays'); end if;
    new_board[cell + 1] := '';
    kind := 'remove';
  else
    if new_board[cell + 1] <> '' then perform public.gn_fail('22023', 'That space is taken'); end if;
    if card not in ('JD', 'JC') and (public.gn_chain_board())[cell + 1] <> card then
      perform public.gn_fail('22023', 'Play a card on a space that shows the same card');
    end if;
    new_board[cell + 1] := team::text;
    new_lines := public.gn_chain_new_lines(new_board, g.lines, cell, team);
  end if;

  perform public.gn_chain_discard(g, card);
  left_in_deck := public.gn_chain_draw(g);
  won := (select count(*) from jsonb_array_elements(new_lines) l where (l ->> 'team')::int = team) >= case when g.teams = 2 then 2 else 1 end;

  update public.chain_games
  set board = new_board,
    lines = new_lines,
    locked = array(select distinct x::int from jsonb_array_elements(new_lines) l, jsonb_array_elements_text(l -> 'cells') x order by 1),
    discards = discards || jsonb_build_object(g.turn::text, card),
    deck_left = left_in_deck,
    last_move = jsonb_build_object('seat', g.turn, 'card', card, 'cell', cell, 'kind', kind),
    dead_used = false,
    turn = case when won then g.turn else (g.turn + 1) % cardinality(g.seats) end,
    status = case when won then 'done' else 'playing' end,
    winner = case when won then team end,
    finished_at = case when won then now() end,
    updated_at = now()
  where id = g.id;
end $$;

-- Swaps a dead card (both its spaces covered) for a new one. Once a turn, before playing.
create function public.chain_dead_card(game uuid, card text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain_turn(game);
  layout text[] := public.gn_chain_board();
  left_in_deck int;
begin
  if g.dead_used then perform public.gn_fail('22023', 'You can swap one dead card a turn'); end if;
  if card like 'J%' then perform public.gn_fail('22023', 'A Jack is never dead'); end if;
  if exists (select 1 from generate_series(1, 100) i where layout[i] = card and g.board[i] = '') then
    perform public.gn_fail('22023', 'That card still has an open space');
  end if;
  perform public.gn_chain_discard(g, card);
  left_in_deck := public.gn_chain_draw(g);
  update public.chain_games
  set dead_used = true,
    deck_left = left_in_deck,
    discards = discards || jsonb_build_object(g.turn::text, card),
    last_move = jsonb_build_object('seat', g.turn, 'card', card, 'cell', null, 'kind', 'dead'),
    updated_at = now()
  where id = g.id;
end $$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke all on function
  public.gn_chain_board(), public.gn_chain_deck(), public.gn_chain_hand_size(int),
  public.gn_chain_new_lines(text[], jsonb, int, int), public.gn_chain(uuid), public.gn_chain_turn(uuid),
  public.gn_chain_discard(public.chain_games, text), public.gn_chain_draw(public.chain_games),
  public.chain_create(uuid), public.chain_join(uuid), public.chain_leave(uuid), public.chain_start(uuid, int),
  public.chain_end(uuid), public.chain_play(uuid, text, int), public.chain_dead_card(uuid, text)
from public, anon, authenticated;
grant execute on function
  public.chain_create(uuid), public.chain_join(uuid), public.chain_leave(uuid), public.chain_start(uuid, int),
  public.chain_end(uuid), public.chain_play(uuid, text, int), public.chain_dead_card(uuid, text)
to authenticated;
