-- Chain Five is a switch in group settings (owner, 25 December 2026): a FIFA group should not show it.
-- Off for new groups. Groups that have finished a Chain Five game keep it on.
alter table public.groups add column chain_five boolean not null default false;
update public.groups g set chain_five = true
where exists (select 1 from public.chain_games c where c.group_id = g.id and c.status = 'done' and c.winner is not null);

-- Members read it (the groups table only allows listed columns).
grant select (chain_five) on public.groups to authenticated;

-- An admin turns Chain Five on or off for the group.
create function public.set_chain_five(g uuid, turn_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.gn_require(g, 'admin');
  update public.groups set chain_five = coalesce(turn_on, false) where id = g;
end $$;

revoke all on function public.set_chain_five(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_chain_five(uuid, boolean) to authenticated;
