-- Achievements, daily and weekly challenges, performance reports, leaderboards.

-- Names and rules live in src/lib/achievements.ts. These rows hold what the
-- database needs: the reward, and something for user_achievements to point at.
insert into public.achievements (id, name, description, xp_reward, sort_order) values
  ('first-round', 'First move', 'Score in any game.', 10, 1),
  ('all-games', 'Full set', 'Score in all eight games.', 50, 2),
  ('flawless', 'Flawless', 'Finish a round with every answer right.', 20, 3),
  ('flawless-ten', 'Clean sheet', 'Finish ten flawless rounds.', 60, 4),
  ('score-500', 'Halfway up', 'Score 500 in a round.', 25, 5),
  ('score-800', 'Top shelf', 'Score 800 in a round.', 75, 6),
  ('rounds-50', 'Regular', 'Score in 50 rounds.', 40, 7),
  ('rounds-250', 'Old hand', 'Score in 250 rounds.', 100, 8),
  ('streak-3', 'Three in a row', 'Play on three days running.', 15, 9),
  ('streak-14', 'Fortnight', 'Play on fourteen days running.', 60, 10),
  ('quick-draw', 'Quick draw', 'Reach a typical reaction of 260 ms in Reaction Speed.', 30, 11),
  ('daily-one', 'On the day', 'Score in a daily challenge.', 10, 12),
  ('daily-ten', 'Daily habit', 'Score in ten daily challenges.', 50, 13),
  ('weekly-one', 'The big one', 'Score in a weekly challenge.', 25, 14);

-- One challenge per day and one per week, whatever the game.
alter table public.challenges drop constraint challenges_cadence_starts_on_game_id_key;
alter table public.challenges add constraint challenges_cadence_starts_on_key unique (cadence, starts_on);

-- Achievements --------------------------------------------------------------

create function public.get_player_facts(p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'rounds', count(*),
    'games', count(distinct s.game_id),
    'flawless', count(*) filter (where s.accuracy = 1),
    'bestScore', coalesce(max(s.score), 0),
    'fastestReaction', min(s.median_reaction_ms) filter (where s.game_id = 'reaction-speed'),
    'longestStreak', coalesce((select longest_streak from public.player_progress where user_id = p_user), 0),
    'dailies', count(*) filter (where c.cadence = 'daily'),
    'weeklies', count(*) filter (where c.cadence = 'weekly')
  )
  from public.game_scores s
  left join public.challenge_attempts a on a.session_id = s.session_id
  left join public.challenges c on c.id = a.challenge_id
  where s.user_id = p_user and s.score > 0;
$$;

-- Records achievements and pays each reward once. Returns the ones that are new.
create function public.award_achievements(p_user uuid, p_ids text[]) returns jsonb
language plpgsql set search_path = '' as $$
declare
  fresh text[];
  reward integer;
  total bigint;
begin
  with added as (
    insert into public.user_achievements (user_id, achievement_id)
    select p_user, a.id from public.achievements a where a.id = any (p_ids)
    on conflict do nothing
    returning achievement_id
  )
  select coalesce(array_agg(a.id order by a.sort_order), '{}'), coalesce(sum(a.xp_reward), 0)
  into fresh, reward
  from added join public.achievements a on a.id = added.achievement_id;

  update public.player_progress set xp = xp + reward, updated_at = now()
  where user_id = p_user returning xp into total;
  return jsonb_build_object('unlocked', to_jsonb(fresh), 'xp', total);
end $$;

-- Challenges ----------------------------------------------------------------

-- Returns the challenge for a day or week, creating it the first time anyone asks.
create function public.ensure_challenge(
  p_cadence text, p_starts_on date, p_game text, p_difficulty integer, p_seed bigint, p_xp integer
) returns jsonb language plpgsql set search_path = '' as $$
declare
  found_row public.challenges;
begin
  insert into public.challenges (cadence, starts_on, game_id, difficulty, seed, xp_reward)
  select p_cadence::public.challenge_cadence, p_starts_on, p_game, p_difficulty, p_seed, p_xp
  where not exists (
    select 1 from public.challenges
    where cadence = p_cadence::public.challenge_cadence and starts_on = p_starts_on
  )
  on conflict (cadence, starts_on) do nothing;

  select * into strict found_row from public.challenges
  where cadence = p_cadence::public.challenge_cadence and starts_on = p_starts_on;
  return jsonb_build_object(
    'id', found_row.id, 'gameId', found_row.game_id, 'level', found_row.difficulty,
    'xp', found_row.xp_reward, 'startsOn', found_row.starts_on
  );
end $$;

-- Uses up the player's one try and deals the shared puzzle. The attempt is
-- recorded here, not at the end, so nobody can look at the puzzle and start over.
-- Returns null if the try is gone or the challenge is not the current one.
create function public.start_challenge(p_user uuid, p_challenge uuid, p_engine_version integer, p_seconds integer)
returns jsonb language plpgsql set search_path = '' as $$
declare
  c public.challenges;
  today date := (now() at time zone 'utc')::date;
  session uuid := gen_random_uuid();
begin
  select * into c from public.challenges where id = p_challenge;
  if c.id is null
    or (c.cadence = 'daily' and c.starts_on <> today)
    or (c.cadence = 'weekly' and c.starts_on <> date_trunc('week', today)::date)
    or exists (select 1 from public.challenge_attempts where challenge_id = c.id and user_id = p_user)
  then
    return null;
  end if;

  update public.game_sessions set status = 'expired'
  where user_id = p_user and game_id = c.game_id and status = 'active';
  insert into public.game_sessions (id, user_id, game_id, mode, difficulty, seed, engine_version, expires_at)
  values (session, p_user, c.game_id, 'challenge', c.difficulty, c.seed, p_engine_version, now() + make_interval(secs => p_seconds));
  insert into public.challenge_attempts (challenge_id, user_id, session_id) values (c.id, p_user, session);

  return jsonb_build_object('id', session, 'gameId', c.game_id, 'level', c.difficulty, 'seed', c.seed);
exception when unique_violation then
  -- Two starts at the same moment. The other one won, and this one is undone.
  return null;
end $$;

-- As before, and a challenge that scores also pays its reward.
create or replace function public.finish_round(
  p_user uuid, p_session uuid, p_score integer, p_points integer, p_accuracy numeric,
  p_duration_ms integer, p_reaction_ms integer, p_xp integer, p_input_log jsonb
) returns jsonb language plpgsql set search_path = '' as $$
declare
  game text;
  previous_best integer;
  bonus integer := 0;
  today date := (now() at time zone 'utc')::date;
  progress public.player_progress;
begin
  -- The lock makes a second, simultaneous request wait here and then find nothing.
  select s.game_id into game from public.game_sessions s
  where s.id = p_session and s.user_id = p_user and s.status = 'active' and s.expires_at > now()
  for update;
  if game is null then
    return null;
  end if;

  select max(score) into previous_best from public.game_scores where user_id = p_user and game_id = game;
  if p_score > 0 then
    select coalesce(max(c.xp_reward), 0) into bonus
    from public.challenge_attempts a join public.challenges c on c.id = a.challenge_id
    where a.session_id = p_session;
  end if;

  update public.game_sessions set status = 'completed', completed_at = now() where id = p_session;
  insert into public.game_scores
    (session_id, user_id, game_id, score, rating_points, accuracy, duration_ms, median_reaction_ms, xp_awarded, input_log)
  values
    (p_session, p_user, game, p_score, p_points, p_accuracy, p_duration_ms, p_reaction_ms, p_xp + bonus, p_input_log);

  -- A round that scored nothing does not keep a streak alive.
  update public.player_progress pp set
    xp = pp.xp + p_xp + bonus,
    current_streak = s.streak,
    longest_streak = greatest(pp.longest_streak, s.streak),
    last_played_on = case when p_score > 0 then today else pp.last_played_on end,
    updated_at = now()
  from (
    select user_id, case
      when p_score = 0 or last_played_on = today then current_streak
      when last_played_on = today - 1 then current_streak + 1
      else 1
    end as streak
    from public.player_progress where user_id = p_user for update
  ) s
  where pp.user_id = s.user_id
  returning pp.* into progress;

  return jsonb_build_object(
    'previousBest', previous_best, 'xp', progress.xp, 'streak', progress.current_streak, 'challengeXp', bonus
  );
end $$;

-- The caller's try at each challenge: {"challenge-id": score}, with null for a
-- try that was started and never finished. Challenges not tried are left out.
create function public.get_my_attempts(p_challenges uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(a.challenge_id, s.score), '{}')
  from public.challenge_attempts a
  left join public.game_scores s on s.session_id = a.session_id
  where a.user_id = (select auth.uid()) and a.challenge_id = any (p_challenges);
$$;

-- Rankings ------------------------------------------------------------------

create function public.get_challenge_board(p_challenge uuid, p_limit integer default 50)
returns table (place bigint, user_id uuid, username text, display_name text, avatar_key text, points bigint)
language sql stable security definer set search_path = '' as $$
  with ranked as (
    select rank() over (order by s.score desc) as place, p.id, p.username, p.display_name, p.avatar_key, s.score::bigint as points
    from public.challenge_attempts a
    join public.game_scores s on s.session_id = a.session_id and s.score > 0
    join public.profiles p on p.id = a.user_id
    where a.challenge_id = p_challenge and (p.is_public or p.id = (select auth.uid()))
  )
  select * from ranked r
  where r.place <= least(greatest(p_limit, 1), 100) or r.id = (select auth.uid())
  order by r.place, r.username;
$$;

-- As before, but a round that scored nothing no longer earns a place.
create or replace function public.get_leaderboard(
  p_game text default null,
  p_since timestamptz default '-infinity',
  p_limit integer default 50
) returns table (place bigint, user_id uuid, username text, display_name text, avatar_key text, points bigint)
language sql stable security definer set search_path = '' as $$
  with best as (
    select s.user_id, s.game_id,
           max(case when p_game is null then s.rating_points else s.score end) as points
    from public.game_scores s
    where (p_game is null or s.game_id = p_game) and s.created_at >= p_since and s.score > 0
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

-- Reports -------------------------------------------------------------------

-- The caller's results by day, week (from Monday) or month. Grouped here so a
-- year of play is a few dozen rows rather than thousands.
create function public.get_performance(p_unit text, p_from date) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(r)), '[]') from (
    select
      date_trunc(case when p_unit in ('day', 'week', 'month') then p_unit else 'day' end, h.day)::date as start,
      h.game_id as game,
      sum(h.rounds) as rounds,
      max(h.best_score) as best,
      sum(h.accuracy_sum) as "accuracySum",
      sum(h.duration_ms_sum) as "durationMs",
      min(h.best_reaction_ms) as "reactionMs"
    from public.performance_history h
    where h.user_id = (select auth.uid()) and h.day >= p_from
    group by 1, 2
    order by 1, 2
  ) r;
$$;

-- Access --------------------------------------------------------------------

revoke execute on function
  public.get_player_facts(uuid),
  public.award_achievements(uuid, text[]),
  public.ensure_challenge(text, date, text, integer, bigint, integer),
  public.start_challenge(uuid, uuid, integer, integer),
  public.get_my_attempts(uuid[]),
  public.get_challenge_board(uuid, integer),
  public.get_performance(text, date)
from public, anon, authenticated;
grant execute on function
  public.get_player_facts(uuid),
  public.award_achievements(uuid, text[]),
  public.ensure_challenge(text, date, text, integer, bigint, integer),
  public.start_challenge(uuid, uuid, integer, integer)
to service_role;
grant execute on function public.get_my_attempts(uuid[]), public.get_performance(text, date) to authenticated;
grant execute on function public.get_challenge_board(uuid, integer) to anon, authenticated;
