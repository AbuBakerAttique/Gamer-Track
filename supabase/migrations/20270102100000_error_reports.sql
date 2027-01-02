-- Error reports: the app logs its own failures here, so an outage shows up without anyone
-- sending a screenshot.
--
-- One row per error per day: the same error on the same page again only adds to its count,
-- so the table stays small however often it happens ("the group page failed 37 times today").
-- No personal data beyond the last user's id: addresses come with ids blanked out and no
-- query string, and messages are cut short.
--
-- Anyone may report (visitors too: a shared card can fail for them). Only app admins can read,
-- through error_summary(). Add one with:
--   insert into public.app_admins (user_id) select id from public.profiles where username = '...';

create table public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
-- No policies and no grants: read only through the functions below.

create table public.error_reports (
  day date not null,
  -- The same source, code, message and page: the same error.
  fingerprint text not null,
  -- data: a database call failed; page: the app crashed in the browser; server: on the server.
  source text not null check (source in ('data', 'page', 'server')),
  message text not null,
  code text not null default '',
  -- The page, as a route: /groups/:id/year
  path text not null default '',
  -- A stack trace or the server route, whatever helps find it.
  detail text not null default '',
  -- The app version that last reported it (the commit, on Vercel).
  version text not null default '',
  count int not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  last_user uuid,
  primary key (day, fingerprint)
);
alter table public.error_reports enable row level security;
revoke all on public.error_reports, public.app_admins from anon, authenticated;

/** Most distinct errors kept a day: past this, new ones are dropped (known ones still count). */
create function public.report_error(source text, message text, code text default '', path text default '',
  detail text default '', version text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  msg text := left(coalesce(nullif(trim(message), ''), 'Unknown error'), 300);
  c text := left(coalesce(code, ''), 20);
  p text := left(coalesce(path, ''), 200);
  fp text;
begin
  if source is null or source not in ('data', 'page', 'server') then return; end if;
  fp := md5(source || '|' || c || '|' || msg || '|' || p);
  update public.error_reports e
  set count = e.count + 1, last_seen = now(), last_user = coalesce(auth.uid(), e.last_user),
    version = coalesce(nullif(left(report_error.version, 40), ''), e.version)
  where e.day = today and e.fingerprint = fp;
  if found then return; end if;
  if (select count(*) from public.error_reports e where e.day = today) >= 500 then return; end if;
  insert into public.error_reports (day, fingerprint, source, message, code, path, detail, version, last_user)
  values (today, fp, source, msg, c, p, left(coalesce(detail, ''), 2000), left(coalesce(report_error.version, ''), 40), auth.uid())
  on conflict (day, fingerprint) do update set count = error_reports.count + 1, last_seen = now();
  -- Kept for 90 days.
  delete from public.error_reports e where e.day < today - 90;
end $$;

create function public.is_app_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_admins a where a.user_id = auth.uid());
$$;

/** The errors of the last few days, most recent first, one row per error with its total count. */
create function public.error_summary(days int default 7) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then perform public.gn_fail('42501', 'Only app admins can see this'); end if;
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.last_seen desc)
    from (
      select e.fingerprint, e.source, e.message, e.code, e.path,
        (array_agg(e.detail order by e.day desc))[1] as detail,
        (array_agg(e.version order by e.day desc))[1] as version,
        sum(e.count)::int as count,
        sum(e.count) filter (where e.day = (now() at time zone 'utc')::date)::int as today,
        count(distinct e.day)::int as days,
        min(e.first_seen) as first_seen, max(e.last_seen) as last_seen
      from public.error_reports e
      where e.day > (now() at time zone 'utc')::date - greatest(1, least(coalesce(days, 7), 90))
      group by e.fingerprint, e.source, e.message, e.code, e.path
      order by max(e.last_seen) desc
      limit 200
    ) x
  ), '[]'::jsonb);
end $$;

revoke all on function public.report_error(text, text, text, text, text, text), public.is_app_admin(),
  public.error_summary(int) from public;
grant execute on function public.report_error(text, text, text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.is_app_admin(), public.error_summary(int) to authenticated;
