-- Chain Five: push notifications (owner's request, 29 December 2026). Everyone plays from their own
-- phone, so without a nudge nobody knows it is their turn and games stall.
--
--   * Your turn: when a game starts on your seat, or the turn passes to you. One notification per
--     game at a time (same tag), so a long wait never piles them up.
--   * Game over: everyone else in the game hears who won.
--   Only phones with notifications on get them (gn_notify), never for your own move, and never for
--   someone who has left the group.

create function public.gn_chain_card_label(card text) returns text
language sql immutable set search_path = '' as $$
  select left(card, char_length(card) - 1)
    || case right(card, 1) when 'S' then '♠' when 'H' then '♥' when 'D' then '♦' when 'C' then '♣' else '' end
$$;

create function public.gn_push_chain() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  grp public.groups;
  url text := '/groups/' || new.group_id || '?tab=chain';
  next_up uuid;
  mover text;
  what text;
  colour text;
  uid uuid;
begin
  select * into grp from public.groups where id = new.group_id;

  -- Your turn.
  if new.status = 'playing' and (old.status = 'lobby' or old.turn <> new.turn) then
    next_up := new.seats[new.turn + 1];
    if public.gn_chain_member(new.group_id, next_up) then
      if old.status = 'lobby' then
        what := 'The game has started in ' || grp.name || '. You go first.';
      else
        select coalesce(nullif(p.display_name, ''), '@' || p.username, 'Someone') into mover
        from public.profiles p where p.id = new.seats[(new.last_move ->> 'seat')::int + 1];
        what := coalesce(mover, 'Someone') || case new.last_move ->> 'kind'
          when 'remove' then ' took a chip off with the ' || public.gn_chain_card_label(new.last_move ->> 'card')
          when 'skip' then '''s turn was skipped'
          else ' played the ' || public.gn_chain_card_label(new.last_move ->> 'card')
        end || ' in ' || grp.name || '. Your move.';
        what := coalesce(what, 'It''s your move in ' || grp.name || '.');
      end if;
      perform public.gn_notify(next_up, 'Your turn in Chain Five', what, url, 'chain-' || new.id);
    end if;
  end if;

  -- Game over, with a winner.
  if old.status = 'playing' and new.status = 'done' and new.winner is not null then
    colour := (array['Blue', 'Green', 'Red'])[new.winner + 1];
    for i in 1..cardinality(new.seats) loop
      uid := new.seats[i];
      continue when not public.gn_chain_member(new.group_id, uid);
      perform public.gn_notify(uid, 'Chain Five: game over',
        case when (i - 1) % new.teams = new.winner then 'You won! ' || colour || ' made the lines in ' || grp.name || '.'
             else colour || ' won the game in ' || grp.name || '.' end,
        url, 'chain-' || new.id);
    end loop;
  end if;
  return null;
end $$;

create trigger push after update on public.chain_games for each row execute function public.gn_push_chain();

revoke all on function public.gn_chain_card_label(text), public.gn_push_chain() from public, anon, authenticated;
