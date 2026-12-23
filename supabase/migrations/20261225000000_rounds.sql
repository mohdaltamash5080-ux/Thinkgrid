-- Starting and finishing rounds. Both run as one transaction, and only the
-- server may call them.

update public.games set is_active = true;

-- One open round per game: starting another gives up the last one.
create function public.start_round(
  p_user uuid, p_game text, p_difficulty integer, p_seed bigint, p_engine_version integer, p_seconds integer
) returns uuid language plpgsql set search_path = '' as $$
declare
  new_id uuid;
begin
  update public.game_sessions set status = 'expired'
  where user_id = p_user and game_id = p_game and status = 'active';

  insert into public.game_sessions (user_id, game_id, difficulty, seed, engine_version, expires_at)
  select p_user, g.id, p_difficulty, p_seed, p_engine_version, now() + make_interval(secs => p_seconds)
  from public.games g where g.id = p_game and g.is_active
  returning id into new_id;

  if new_id is null then
    raise exception 'Game % is not available', p_game;
  end if;
  return new_id;
end $$;

-- Saves a graded round with its XP and streak. Returns null if the round is no
-- longer open, so sending the same round twice cannot count twice.
create function public.finish_round(
  p_user uuid, p_session uuid, p_score integer, p_points integer, p_accuracy numeric,
  p_duration_ms integer, p_reaction_ms integer, p_xp integer, p_input_log jsonb
) returns jsonb language plpgsql set search_path = '' as $$
declare
  game text;
  previous_best integer;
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

  update public.game_sessions set status = 'completed', completed_at = now() where id = p_session;
  insert into public.game_scores
    (session_id, user_id, game_id, score, rating_points, accuracy, duration_ms, median_reaction_ms, xp_awarded, input_log)
  values
    (p_session, p_user, game, p_score, p_points, p_accuracy, p_duration_ms, p_reaction_ms, p_xp, p_input_log);

  -- A round that scored nothing does not keep a streak alive.
  update public.player_progress pp set
    xp = pp.xp + p_xp,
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

  return jsonb_build_object('previousBest', previous_best, 'xp', progress.xp, 'streak', progress.current_streak);
end $$;

-- Marks a round whose moves could not have happened.
create function public.reject_round(p_user uuid, p_session uuid) returns void
language sql set search_path = '' as $$
  update public.game_sessions set status = 'rejected'
  where id = p_session and user_id = p_user and status = 'active';
$$;

-- The caller's best score in each game, as {"game-id": score}.
create function public.get_personal_bests() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(b.game_id, b.best), '{}') from (
    select game_id, max(score) as best from public.game_scores
    where user_id = (select auth.uid()) group by game_id
  ) b;
$$;

revoke execute on function
  public.start_round(uuid, text, integer, bigint, integer, integer),
  public.finish_round(uuid, uuid, integer, integer, numeric, integer, integer, integer, jsonb),
  public.reject_round(uuid, uuid),
  public.get_personal_bests()
from public, anon, authenticated;
grant execute on function
  public.start_round(uuid, text, integer, bigint, integer, integer),
  public.finish_round(uuid, uuid, integer, integer, numeric, integer, integer, integer, jsonb),
  public.reject_round(uuid, uuid)
to service_role;
grant execute on function public.get_personal_bests() to authenticated;
