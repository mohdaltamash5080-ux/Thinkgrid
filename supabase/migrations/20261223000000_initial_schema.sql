-- ThinkGrid initial schema.
--
-- Trust model: the browser may read what Row Level Security allows and may edit
-- only its own display name, avatar and privacy setting. Everything that affects
-- a score, XP, a rating or a match is written by the Next.js server with the
-- secret key, after it has replayed the player's moves.

-- Tables -------------------------------------------------------------------

create type public.game_mode as enum ('practice', 'challenge', 'match');
create type public.session_status as enum ('active', 'completed', 'expired', 'rejected');
create type public.challenge_cadence as enum ('daily', 'weekly');
create type public.room_status as enum ('waiting', 'playing', 'closed');
create type public.match_status as enum ('countdown', 'live', 'finished', 'abandoned');
create type public.match_result as enum ('win', 'loss', 'draw', 'forfeit');
create type public.invite_status as enum ('pending', 'accepted', 'declined');

create table public.games (
  id text primary key check (id ~ '^[a-z0-9-]{2,32}$'),
  name text not null,
  skill text not null check (skill in ('memory', 'logic', 'focus', 'arithmetic', 'speed')),
  is_active boolean not null default false
);

insert into public.games (id, name, skill) values
  ('memory-matrix', 'Memory Matrix', 'memory'),
  ('pattern-iq', 'Pattern IQ', 'logic'),
  ('stroop', 'Stroop Challenge', 'focus'),
  ('mental-maths', 'Mental Maths', 'arithmetic'),
  ('sudoku', 'Sudoku', 'logic'),
  ('dual-n-back', 'Dual N-Back', 'memory'),
  ('logic-detective', 'Logic Detective', 'logic'),
  ('reaction-speed', 'Reaction Speed', 'speed');

-- Player-editable identity, kept apart from player_progress, which only the server writes.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar_key text not null default 'tile-1' check (avatar_key ~ '^[a-z0-9-]{1,32}$'),
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_username_key on public.profiles (lower(username));

create table public.player_progress (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  xp bigint not null default 0 check (xp >= 0),
  current_streak integer not null default 0 check (current_streak >= 0),
  longest_streak integer not null default 0,
  last_played_on date,
  updated_at timestamptz not null default now(),
  check (longest_streak >= current_streak)
);

create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null references public.games (id),
  mode public.game_mode not null default 'practice',
  status public.session_status not null default 'active',
  difficulty smallint not null check (difficulty between 1 and 20),
  -- Server only: column grants below keep it from the browser, because a seed gives away answers.
  seed bigint not null check (seed between 0 and 4294967295),
  engine_version smallint not null default 1,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  completed_at timestamptz,
  check (expires_at > started_at),
  check ((status = 'completed') = (completed_at is not null)),
  -- Target for the composite key in game_scores.
  unique (id, user_id, game_id)
);
create index game_sessions_user_started_idx on public.game_sessions (user_id, started_at desc);
create index game_sessions_open_idx on public.game_sessions (expires_at) where status = 'active';

-- At most one score per session. The composite key stops the copied user and
-- game ids, which the leaderboard indexes need, from drifting from the session.
create table public.game_scores (
  session_id uuid primary key,
  user_id uuid not null,
  game_id text not null,
  score integer not null check (score >= 0),
  -- Score on a shared 0 to 1000 scale, so different games can be added together.
  rating_points smallint not null check (rating_points between 0 and 1000),
  accuracy numeric(5, 4) not null check (accuracy between 0 and 1),
  duration_ms integer not null check (duration_ms > 0),
  median_reaction_ms integer check (median_reaction_ms > 0),
  xp_awarded integer not null default 0 check (xp_awarded >= 0),
  input_log jsonb not null,
  created_at timestamptz not null default now(),
  foreign key (session_id, user_id, game_id)
    references public.game_sessions (id, user_id, game_id) on delete cascade
);
create index game_scores_user_created_idx on public.game_scores (user_id, created_at desc);
create index game_scores_ranking_idx on public.game_scores (game_id, user_id, score desc);
create index game_scores_created_idx on public.game_scores (created_at desc);

create table public.achievements (
  id text primary key check (id ~ '^[a-z0-9-]{2,48}$'),
  name text not null,
  description text not null,
  xp_reward integer not null default 0 check (xp_reward >= 0),
  sort_order smallint not null default 0
);

create table public.user_achievements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  achievement_id text not null references public.achievements (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);
create index user_achievements_achievement_idx on public.user_achievements (achievement_id);

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  cadence public.challenge_cadence not null,
  starts_on date not null,
  game_id text not null references public.games (id),
  difficulty smallint not null check (difficulty between 1 and 20),
  seed bigint not null check (seed between 0 and 4294967295),
  xp_reward integer not null check (xp_reward >= 0),
  unique (cadence, starts_on, game_id),
  check (cadence = 'daily' or extract(isodow from starts_on) = 1)
);
create index challenges_game_idx on public.challenges (game_id);

create table public.challenge_attempts (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null unique references public.game_sessions (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index challenge_attempts_user_idx on public.challenge_attempts (user_id, created_at desc);

create table public.multiplayer_rooms (
  id uuid primary key default gen_random_uuid(),
  -- No 0, O, 1, I or L, so a code survives being read aloud.
  code text not null check (code ~ '^[2-9A-HJKMNP-Z]{6}$'),
  host_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null references public.games (id),
  is_public boolean not null default false,
  max_players smallint not null default 2 check (max_players between 2 and 8),
  status public.room_status not null default 'waiting',
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  check ((status = 'closed') = (closed_at is not null))
);
-- A code can be used again once its room has closed.
create unique index multiplayer_rooms_open_code_key on public.multiplayer_rooms (code) where status <> 'closed';
create index multiplayer_rooms_lobby_idx on public.multiplayer_rooms (created_at desc) where is_public and status = 'waiting';
create index multiplayer_rooms_host_idx on public.multiplayer_rooms (host_id);

create table public.room_members (
  room_id uuid not null references public.multiplayer_rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index room_members_user_idx on public.room_members (user_id);

create table public.room_invitations (
  room_id uuid not null references public.multiplayer_rooms (id) on delete cascade,
  invitee_id uuid not null references public.profiles (id) on delete cascade,
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  status public.invite_status not null default 'pending',
  created_at timestamptz not null default now(),
  primary key (room_id, invitee_id),
  check (invitee_id <> inviter_id)
);
create index room_invitations_invitee_idx on public.room_invitations (invitee_id, status);
create index room_invitations_inviter_idx on public.room_invitations (inviter_id);

create table public.multiplayer_matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.multiplayer_rooms (id) on delete set null,
  game_id text not null references public.games (id),
  seed bigint not null check (seed between 0 and 4294967295),
  difficulty smallint not null check (difficulty between 1 and 20),
  status public.match_status not null default 'countdown',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index multiplayer_matches_room_idx on public.multiplayer_matches (room_id, created_at desc);
create index multiplayer_matches_game_idx on public.multiplayer_matches (game_id);
create unique index multiplayer_matches_one_running_key on public.multiplayer_matches (room_id)
  where status in ('countdown', 'live');

create table public.match_players (
  match_id uuid not null references public.multiplayer_matches (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid unique references public.game_sessions (id) on delete set null,
  live_score integer not null default 0 check (live_score >= 0),
  result public.match_result,
  rating_before smallint,
  rating_after smallint,
  primary key (match_id, user_id),
  check ((rating_before is null) = (rating_after is null))
);
create index match_players_user_idx on public.match_players (user_id);

create table public.player_rankings (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null references public.games (id),
  rating smallint not null default 1200 check (rating between 100 and 4000),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  draws integer not null default 0 check (draws >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id)
);
create index player_rankings_ladder_idx on public.player_rankings (game_id, rating desc);

-- One row per player, game and UTC day, so charts never scan raw scores.
create table public.performance_history (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null references public.games (id),
  day date not null,
  rounds integer not null check (rounds > 0),
  best_score integer not null check (best_score >= 0),
  accuracy_sum numeric(12, 4) not null check (accuracy_sum >= 0),
  duration_ms_sum bigint not null check (duration_ms_sum > 0),
  -- Fastest median of the day, for games that measure reactions.
  best_reaction_ms integer check (best_reaction_ms > 0),
  primary key (user_id, game_id, day),
  check (accuracy_sum <= rounds)
);
create index performance_history_user_day_idx on public.performance_history (user_id, day desc);
create index performance_history_game_idx on public.performance_history (game_id);

create table public.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (bucket, window_start)
);
create index rate_limits_window_idx on public.rate_limits (window_start);

-- Functions and triggers ---------------------------------------------------

-- Helpers live outside `public`, so the REST API does not expose them.
create schema private;
grant usage on schema private to authenticated;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username, display_name)
  values (new.id, 'player_' || substr(replace(new.id::text, '-', ''), 1, 12), 'New player');
  insert into public.player_progress (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Keeps the daily rollup in the same transaction as the score it describes.
create function private.roll_up_score() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.performance_history as h
    (user_id, game_id, day, rounds, best_score, accuracy_sum, duration_ms_sum, best_reaction_ms)
  values
    (new.user_id, new.game_id, (new.created_at at time zone 'utc')::date, 1,
     new.score, new.accuracy, new.duration_ms, new.median_reaction_ms)
  on conflict (user_id, game_id, day) do update set
    rounds = h.rounds + 1,
    best_score = greatest(h.best_score, excluded.best_score),
    accuracy_sum = h.accuracy_sum + excluded.accuracy_sum,
    duration_ms_sum = h.duration_ms_sum + excluded.duration_ms_sum,
    best_reaction_ms = least(h.best_reaction_ms, excluded.best_reaction_ms);
  return new;
end $$;

create trigger game_scores_roll_up after insert on public.game_scores
  for each row execute function private.roll_up_score();

-- Security definer, because a policy on room_members that queried room_members
-- directly would call itself without end.
create function private.is_room_member(target_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.room_members
    where room_id = target_room and user_id = (select auth.uid())
  );
$$;

create function private.is_match_player(target_match uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.match_players
    where match_id = target_match and user_id = (select auth.uid())
  );
$$;

-- Counts a hit and says whether it is allowed. The upsert is atomic, so
-- parallel requests cannot slip past the limit.
create function public.take_rate_limit(p_bucket text, p_limit integer, p_window_seconds integer) returns boolean
language sql set search_path = '' as $$
  insert into public.rate_limits as r (bucket, window_start)
  values (p_bucket, to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds))
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning hits <= p_limit;
$$;

-- Each player's best round for one game, or the sum of their best rounds
-- across games when p_game is null. Playing more never beats playing better.
create function public.get_leaderboard(
  p_game text default null,
  p_since timestamptz default '-infinity',
  p_limit integer default 50
) returns table (place bigint, user_id uuid, username text, display_name text, avatar_key text, points bigint)
language sql stable security definer set search_path = '' as $$
  with best as (
    select s.user_id, s.game_id,
           max(case when p_game is null then s.rating_points else s.score end) as points
    from public.game_scores s
    where (p_game is null or s.game_id = p_game) and s.created_at >= p_since
    group by s.user_id, s.game_id
  ),
  totals as (select b.user_id, sum(b.points)::bigint as points from best b group by b.user_id),
  ranked as (
    select rank() over (order by t.points desc) as place, p.id, p.username, p.display_name, p.avatar_key, t.points
    from totals t join public.profiles p on p.id = t.user_id
    where p.is_public or p.id = (select auth.uid())
  )
  select * from ranked r
  -- The caller's own row always comes back, however far down it is.
  where r.place <= least(greatest(p_limit, 1), 100) or r.id = (select auth.uid())
  order by r.place, r.username;
$$;

-- Access -------------------------------------------------------------------

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Start from nothing, then grant exactly what the browser needs.
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;

grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant execute on function private.is_room_member(uuid), private.is_match_player(uuid) to authenticated;
grant execute on function public.get_leaderboard(text, timestamptz, integer) to anon, authenticated;

grant select on public.games, public.achievements to anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (username, display_name, avatar_key, is_public) on public.profiles to authenticated;
grant select on public.player_progress, public.game_scores, public.user_achievements,
  public.challenge_attempts, public.multiplayer_rooms, public.room_members, public.room_invitations,
  public.match_players, public.player_rankings, public.performance_history to authenticated;

-- Tables with a seed: every column but that one.
grant select (id, user_id, game_id, mode, status, difficulty, engine_version, started_at, expires_at, completed_at)
  on public.game_sessions to authenticated;
grant select (id, cadence, starts_on, game_id, difficulty, xp_reward) on public.challenges to anon, authenticated;
grant select (id, room_id, game_id, difficulty, status, starts_at, ends_at, created_at)
  on public.multiplayer_matches to authenticated;

create policy "games are public" on public.games for select using (true);
create policy "achievements are public" on public.achievements for select using (true);
create policy "current and past challenges are public" on public.challenges for select
  using (starts_on <= (now() at time zone 'utc')::date);

create policy "read public profiles or your own" on public.profiles for select
  using (is_public or id = (select auth.uid()));
create policy "edit your own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "read your own progress" on public.player_progress for select to authenticated
  using (user_id = (select auth.uid()));
create policy "read your own sessions" on public.game_sessions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "read your own scores" on public.game_scores for select to authenticated
  using (user_id = (select auth.uid()));
create policy "read your own achievements" on public.user_achievements for select to authenticated
  using (user_id = (select auth.uid()));
create policy "read your own attempts" on public.challenge_attempts for select to authenticated
  using (user_id = (select auth.uid()));
create policy "read your own history" on public.performance_history for select to authenticated
  using (user_id = (select auth.uid()));
create policy "ratings are visible to players" on public.player_rankings for select to authenticated
  using (true);

create policy "see open public rooms and rooms you are in" on public.multiplayer_rooms for select to authenticated
  using ((is_public and status = 'waiting') or private.is_room_member(id));
create policy "see members of your rooms" on public.room_members for select to authenticated
  using (private.is_room_member(room_id));
create policy "see invitations you sent or received" on public.room_invitations for select to authenticated
  using ((select auth.uid()) in (invitee_id, inviter_id));
create policy "see your matches" on public.multiplayer_matches for select to authenticated
  using (private.is_match_player(id) or private.is_room_member(room_id));
create policy "see players in your matches" on public.match_players for select to authenticated
  using (private.is_match_player(match_id));

-- rate_limits has no policy or grant on purpose: only the server uses it.
