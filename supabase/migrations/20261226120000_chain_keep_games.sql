-- Chain Five: deleting an account no longer deletes the games it made (review, 26 December 2026).
-- chain_games.created_by was "on delete cascade", so when whoever made a game deleted their account,
-- every game they had made went too, finished ones included, and with them everyone's Chain Five
-- points from those games. Now the game stays, with no host: an admin can still start or end it.

alter table public.chain_games alter column created_by drop not null;
alter table public.chain_games drop constraint chain_games_created_by_fkey;
alter table public.chain_games
  add constraint chain_games_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;

-- As before (20261225120000_chain_five.sql), but a game with no host is an admin's to end: with
-- "created_by <> auth.uid()" a missing host let any member end it.
create or replace function public.chain_end(game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.chain_games := public.gn_chain(game);
begin
  if g.status = 'done' then return; end if;
  if g.created_by is distinct from auth.uid() and public.gn_level(g.group_id) <> 'admin' then
    perform public.gn_fail('42501', 'Only whoever made the game, or an admin, can end it');
  end if;
  if g.status = 'lobby' then
    delete from public.chain_games where id = g.id;
  else
    update public.chain_games set status = 'done', winner = null, finished_at = now(), updated_at = now() where id = g.id;
  end if;
end $$;
