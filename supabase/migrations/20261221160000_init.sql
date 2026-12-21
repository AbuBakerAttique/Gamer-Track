-- GameNight version 1 schema. See docs/DEVELOPMENT_PLAN.md section 5.
-- Ratings, streaks and badges are not stored: the app works them out from match history.
-- The browser reads these tables through row-level security (next migration) and changes
-- them only through the functions in the next migration, which check every rule.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  created_by uuid references public.profiles (id) on delete set null,
  default_half_length int not null default 4 check (default_half_length in (3, 4, 5, 6)),
  win_limit int not null default 3 check (win_limit between 1 and 20),
  invite_code text not null unique check (char_length(invite_code) >= 10),
  join_approval boolean not null default false,
  banter_badges boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  user_id uuid references public.profiles (id) on delete set null, -- null = guest
  role text not null default 'member' check (role in ('admin', 'member')),
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (group_id, user_id)
);
create unique index players_name_unique on public.players (group_id, lower(name)) where removed_at is null;
create index players_user on public.players (user_id);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  mode text not null check (mode in ('fair', 'winner', 'round_robin')),
  size int not null check (size in (1, 2)),
  present uuid[] not null default '{}',
  skipped uuid[] not null default '{}',
  -- player id -> number of session matches already played when they were ticked present,
  -- so someone arriving mid-session joins the back of the queue in winner stays on
  arrivals jsonb not null default '{}',
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index sessions_one_live on public.sessions (group_id) where ended_at is null;

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  session_id uuid references public.sessions (id) on delete set null,
  side_a uuid[] not null,
  side_b uuid[] not null,
  goals_a int not null check (goals_a between 0 and 99),
  goals_b int not null check (goals_b between 0 and 99),
  half_length int not null check (half_length in (3, 4, 5, 6)),
  club_a text not null default '',
  club_b text not null default '',
  penalty_winner text check (penalty_winner in ('a', 'b')),
  played_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index matches_group on public.matches (group_id, played_at);

-- Only used when join approval is on.
create table public.join_requests (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  claim_player_id uuid references public.players (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (group_id, user_id)
);

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.players enable row level security;
alter table public.sessions enable row level security;
alter table public.matches enable row level security;
alter table public.join_requests enable row level security;
