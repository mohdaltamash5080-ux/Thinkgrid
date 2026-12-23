-- Recent form for adaptive difficulty, and storage for checked Gemini output.

-- The caller's last ten practice rounds in each game, newest first:
-- {"game-id": [{"level": 3, "score": 410, "accuracy": 0.9}, ...]}.
-- Challenges are left out, because their level is not the player's choice.
create function public.get_recent_form() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(g.game_id, g.form), '{}') from (
    select r.game_id,
           jsonb_agg(jsonb_build_object('level', r.difficulty, 'score', r.score, 'accuracy', r.accuracy) order by r.created_at desc) as form
    from (
      select s.game_id, gs.difficulty, s.score, s.accuracy, s.created_at,
             row_number() over (partition by s.game_id order by s.created_at desc) as position
      from public.game_scores s
      join public.game_sessions gs on gs.id = s.session_id and gs.mode = 'practice'
      where s.user_id = (select auth.uid())
    ) r
    where r.position <= 10
    group by r.game_id
  ) g;
$$;

-- Puzzles from Gemini that passed every check. The answers are inside, so only
-- the server may read these.
create table public.ai_puzzles (
  id uuid primary key default gen_random_uuid(),
  game_id text not null references public.games (id),
  level smallint not null check (level between 1 and 20),
  content jsonb not null,
  -- Hash of the content, so the same puzzle is not stored twice.
  fingerprint text not null unique,
  model text not null,
  created_at timestamptz not null default now()
);
create index ai_puzzles_pool_idx on public.ai_puzzles (game_id, level);

create table public.seen_puzzles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  puzzle_id uuid not null references public.ai_puzzles (id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (user_id, puzzle_id)
);
create index seen_puzzles_puzzle_idx on public.seen_puzzles (puzzle_id);

-- Copied into the round, so grading never depends on the pool.
alter table public.game_sessions add column content jsonb;

create table public.round_notes (
  session_id uuid not null references public.game_sessions (id) on delete cascade,
  question smallint not null check (question between 0 and 40),
  body text not null check (char_length(body) <= 1000),
  created_at timestamptz not null default now(),
  primary key (session_id, question)
);

create table public.ai_summaries (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  range text not null check (range in ('days', 'weeks', 'months')),
  content jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day, range)
);

alter table public.ai_puzzles enable row level security;
alter table public.seen_puzzles enable row level security;
alter table public.round_notes enable row level security;
alter table public.ai_summaries enable row level security;
revoke all on public.ai_puzzles, public.seen_puzzles, public.round_notes, public.ai_summaries from anon, authenticated;
grant all on public.ai_puzzles, public.seen_puzzles, public.round_notes, public.ai_summaries to service_role;

-- Up to p_limit puzzles this player has not had, in random order.
create function public.pick_puzzles(p_user uuid, p_game text, p_level integer, p_limit integer) returns uuid[]
language sql volatile set search_path = '' as $$
  select coalesce(array_agg(c.id), '{}') from (
    select p.id from public.ai_puzzles p
    where p.game_id = p_game and p.level = p_level
      and not exists (select 1 from public.seen_puzzles s where s.user_id = p_user and s.puzzle_id = p.id)
    order by random() limit p_limit
  ) c;
$$;

-- As before, and a round may carry stored puzzles, which are marked as seen.
drop function public.start_round(uuid, text, integer, bigint, integer, integer);
create function public.start_round(
  p_user uuid, p_game text, p_difficulty integer, p_seed bigint, p_engine_version integer, p_seconds integer,
  p_puzzles uuid[] default '{}'
) returns jsonb language plpgsql set search_path = '' as $$
declare
  new_id uuid;
  stored jsonb;
begin
  update public.game_sessions set status = 'expired'
  where user_id = p_user and game_id = p_game and status = 'active';

  select jsonb_agg(p.content order by p.id) into stored
  from public.ai_puzzles p where p.id = any (p_puzzles) and p.game_id = p_game and p.level = p_difficulty;

  insert into public.game_sessions (user_id, game_id, difficulty, seed, engine_version, expires_at, content)
  select p_user, g.id, p_difficulty, p_seed, p_engine_version, now() + make_interval(secs => p_seconds), stored
  from public.games g where g.id = p_game and g.is_active
  returning id into new_id;

  if new_id is null then
    raise exception 'Game % is not available', p_game;
  end if;

  insert into public.seen_puzzles (user_id, puzzle_id)
  select p_user, p.id from public.ai_puzzles p where p.id = any (p_puzzles)
  on conflict do nothing;
  return jsonb_build_object('id', new_id, 'content', stored);
end $$;

revoke execute on function
  public.get_recent_form(),
  public.pick_puzzles(uuid, text, integer, integer),
  public.start_round(uuid, text, integer, bigint, integer, integer, uuid[])
from public, anon, authenticated;
grant execute on function public.get_recent_form() to authenticated;
grant execute on function
  public.pick_puzzles(uuid, text, integer, integer),
  public.start_round(uuid, text, integer, bigint, integer, integer, uuid[])
to service_role;
