-- First names. Each profile keeps one in display_name (there since the start, unused until now).
-- Like usernames, any signed-in user can read it; a group shows it in place of a username.

create or replace function public.set_first_name(first_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  clean text := trim(regexp_replace(coalesce(first_name, ''), '\s+', ' ', 'g'));
begin
  if auth.uid() is null then perform public.gn_fail('42501', 'Sign in first'); end if;
  if clean = '' then perform public.gn_fail('22023', 'Your first name is required'); end if;
  if char_length(clean) > 30 then perform public.gn_fail('22023', 'Your first name can be at most 30 characters'); end if;
  -- Letters in any language, with spaces, apostrophes, dots and hyphens between them.
  if clean !~ '^[[:alpha:]]([[:alpha:] ''.-]*[[:alpha:].])?$' then
    perform public.gn_fail('22023', 'Use letters only in your first name');
  end if;
  update public.profiles set display_name = clean where id = auth.uid();
  if not found then perform public.gn_fail('P0002', 'Pick a username first'); end if;
end $$;

revoke all on function public.set_first_name(text) from public, anon, authenticated;
grant execute on function public.set_first_name(text) to authenticated;
