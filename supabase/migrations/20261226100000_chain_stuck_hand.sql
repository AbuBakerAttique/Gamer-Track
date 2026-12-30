-- Chain Five: a player who can't play no longer freezes the game (review, 26 December 2026).
-- A dead card could only be swapped once a turn, and a one-eyed Jack with no chip to take off could
-- never be swapped. So a hand with no move left (late in a game, or a few cards with 10 or 12 players)
-- meant nobody could ever play again. Now, when no card in the hand can be played, any card can be
-- swapped, as often as needed, until one can. The once-a-turn dead card swap is unchanged otherwise.

-- Whether any card in this hand can be played on the board now, by the team whose turn it is.
create function public.gn_chain_can_play(g public.chain_games, hand text[]) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1
    from unnest(hand) c, generate_series(0, 99) i
    where i not in (0, 9, 90, 99)
      and case
        when c in ('JD', 'JC') then g.board[i + 1] = ''
        when c in ('JS', 'JH') then g.board[i + 1] not in ('', (g.turn % g.teams)::text) and not i = any (g.locked)
        else g.board[i + 1] = '' and (public.gn_chain_board())[i + 1] = c
      end
  )
$$;

create or replace function public.chain_dead_card(game uuid, card text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain_turn(game);
  layout text[] := public.gn_chain_board();
  hand text[];
  left_in_deck int;
begin
  select cards into hand from public.chain_hands where game_id = g.id and user_id = auth.uid();
  -- Stuck (no card can be played): any card may go, any number of times.
  if public.gn_chain_can_play(g, hand) then
    if g.dead_used then perform public.gn_fail('22023', 'You can swap one dead card a turn'); end if;
    if card like 'J%' then perform public.gn_fail('22023', 'A Jack is never dead'); end if;
    if exists (select 1 from generate_series(1, 100) i where layout[i] = card and g.board[i] = '') then
      perform public.gn_fail('22023', 'That card still has an open space');
    end if;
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

revoke all on function public.gn_chain_can_play(public.chain_games, text[]) from public, anon, authenticated;
