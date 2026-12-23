-- Live matches: rooms, invitations, progress, results and Elo ratings.
-- Only the server may call these. A match is settled by whichever request first
-- notices that it is over, so no scheduled job is needed.

alter table public.multiplayer_rooms add column difficulty smallint not null default 3 check (difficulty between 1 and 20);
alter table public.multiplayer_matches
  -- Public rooms count toward ratings. Private ones are friendly.
  add column is_rated boolean not null default false,
  add column finished_at timestamptz;
alter table public.match_players
  -- The answers given so far. They are locked in as they arrive.
  add column progress jsonb,
  add column progress_count smallint not null default 0 check (progress_count >= 0);

-- Opponents may see each other's score, but never each other's answers.
revoke select on public.match_players from authenticated;
grant select (match_id, user_id, live_score, result, rating_before, rating_after) on public.match_players to authenticated;
grant select (is_rated, finished_at) on public.multiplayer_matches to authenticated;

-- Settling ------------------------------------------------------------------

-- Ends a match once every player has finished, given up or gone, or time is up.
-- The lock means two requests cannot both settle it.
create function private.settle_match(p_match uuid) returns void
language plpgsql set search_path = '' as $$
declare
  m public.multiplayer_matches;
  top integer;
  leaders integer;
begin
  select * into m from public.multiplayer_matches
  where id = p_match and status in ('countdown', 'live') for update;
  if m.id is null then
    return;
  end if;
  if m.status = 'countdown' and now() >= m.starts_at then
    update public.multiplayer_matches set status = 'live' where id = m.id;
  end if;

  -- Without a finished round, a player forfeits by leaving, by being out of
  -- touch for 30 seconds, by having the round refused, or by running out of time.
  update public.match_players mp set result = 'forfeit'
  where mp.match_id = m.id and mp.result is null
    and not exists (select 1 from public.game_scores s where s.session_id = mp.session_id)
    and (
      now() > m.ends_at + interval '20 seconds'
      or not exists (select 1 from public.game_sessions s where s.id = mp.session_id and s.status = 'active')
      or not exists (
        select 1 from public.room_members rm
        where rm.room_id = m.room_id and rm.user_id = mp.user_id and rm.last_seen_at > now() - interval '30 seconds'
      )
    );

  if exists (
    select 1 from public.match_players mp
    where mp.match_id = m.id and mp.result is null
      and not exists (select 1 from public.game_scores s where s.session_id = mp.session_id)
  ) then
    return;
  end if;

  update public.game_sessions s set status = 'expired'
  from public.match_players mp where mp.match_id = m.id and s.id = mp.session_id and s.status = 'active';
  update public.match_players mp set live_score = s.score
  from public.game_scores s where mp.match_id = m.id and s.session_id = mp.session_id;

  select max(live_score) into top from public.match_players where match_id = m.id and result is null;
  select count(*) into leaders from public.match_players where match_id = m.id and result is null and live_score = top;
  update public.match_players set result = case
      when live_score < top then 'loss'
      when leaders > 1 then 'draw'
      else 'win'
    end::public.match_result
  where match_id = m.id and result is null;

  if m.is_rated and leaders > 0 then
    insert into public.player_rankings (user_id, game_id)
    select user_id, m.game_id from public.match_players where match_id = m.id
    on conflict do nothing;

    -- Elo with K = 32. With more than two players, it is the average over every
    -- pair, so a bigger match does not move ratings further. Two players who both
    -- forfeited are left out: neither beat the other.
    with entry as (
      select mp.user_id, r.rating::numeric as rating, mp.result = 'forfeit' as gone, mp.live_score
      from public.match_players mp
      join public.player_rankings r on r.user_id = mp.user_id and r.game_id = m.game_id
      where mp.match_id = m.id
    ),
    change as (
      select a.user_id, a.rating, coalesce(round(32 * avg(
        case
          when a.gone and b.gone then 0
          else (case
              when a.gone then 0
              when b.gone or a.live_score > b.live_score then 1
              when a.live_score = b.live_score then 0.5
              else 0
            end) - 1 / (1 + power(10::numeric, (b.rating - a.rating) / 400))
        end)), 0) as points
      from entry a left join entry b on b.user_id <> a.user_id
      group by a.user_id, a.rating
    )
    update public.match_players mp
    set rating_before = c.rating, rating_after = least(4000, greatest(100, c.rating + c.points))
    from change c where mp.match_id = m.id and mp.user_id = c.user_id;

    update public.player_rankings r set
      rating = mp.rating_after,
      wins = r.wins + (mp.result = 'win')::int,
      losses = r.losses + (mp.result in ('loss', 'forfeit'))::int,
      draws = r.draws + (mp.result = 'draw')::int,
      updated_at = now()
    from public.match_players mp
    where mp.match_id = m.id and r.user_id = mp.user_id and r.game_id = m.game_id;
  end if;

  update public.multiplayer_matches
  set status = (case when leaders > 0 then 'finished' else 'abandoned' end)::public.match_status, finished_at = now()
  where id = m.id;
  update public.multiplayer_rooms set status = 'waiting' where id = m.room_id and status = 'playing';
end $$;

create function private.settle_room(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare
  running uuid;
begin
  select id into running from public.multiplayer_matches where room_id = p_room and status in ('countdown', 'live');
  if running is not null then
    perform private.settle_match(running);
  end if;
end $$;

-- Rooms ---------------------------------------------------------------------

-- Clears out people who have gone, hands the room to someone present if the host
-- is not, and closes the room if nobody is left. Never during a match.
create function private.tidy_room(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare
  room public.multiplayer_rooms;
  next_host uuid;
begin
  perform private.settle_room(p_room);
  select * into room from public.multiplayer_rooms where id = p_room and status = 'waiting' for update;
  if room.id is null then
    return;
  end if;
  delete from public.room_members where room_id = p_room and last_seen_at < now() - interval '2 minutes';
  if not exists (select 1 from public.room_members where room_id = p_room) then
    update public.multiplayer_rooms set status = 'closed', closed_at = now() where id = p_room;
    return;
  end if;
  if not exists (
    select 1 from public.room_members
    where room_id = p_room and user_id = room.host_id and last_seen_at > now() - interval '40 seconds'
  ) then
    select user_id into next_host from public.room_members
    where room_id = p_room and last_seen_at > now() - interval '40 seconds' order by joined_at, user_id limit 1;
    update public.multiplayer_rooms set host_id = next_host where id = p_room and next_host is not null;
  end if;
end $$;

create function private.leave_rooms(p_user uuid, p_except uuid default null) returns void
language plpgsql set search_path = '' as $$
declare
  room uuid;
begin
  for room in
    delete from public.room_members where user_id = p_user and room_id is distinct from p_except returning room_id
  loop
    perform private.tidy_room(room);
  end loop;
end $$;

-- Null when the code is taken, so the server can try another.
create function public.create_room(p_user uuid, p_code text, p_game text, p_level integer, p_public boolean, p_max integer)
returns boolean language plpgsql set search_path = '' as $$
declare
  room uuid;
begin
  insert into public.multiplayer_rooms (code, host_id, game_id, difficulty, is_public, max_players)
  values (p_code, p_user, p_game, p_level, p_public, p_max)
  on conflict (code) where status <> 'closed' do nothing
  returning id into room;
  if room is null then
    return false;
  end if;
  perform private.leave_rooms(p_user);
  insert into public.room_members (room_id, user_id) values (room, p_user);
  return true;
end $$;

-- 'joined', 'missing' or 'full'.
create function public.join_room(p_user uuid, p_code text) returns text
language plpgsql set search_path = '' as $$
declare
  room public.multiplayer_rooms;
begin
  select * into room from public.multiplayer_rooms where code = p_code and status <> 'closed';
  if room.id is not null then
    if exists (select 1 from public.room_members where room_id = room.id and user_id = p_user) then
      return 'joined';
    end if;
    perform private.tidy_room(room.id);
    -- Two people taking the last place wait for each other here.
    select * into room from public.multiplayer_rooms where id = room.id and status <> 'closed' for update;
  end if;
  if room.id is null then
    return 'missing';
  end if;
  if (select count(*) from public.room_members where room_id = room.id) >= room.max_players then
    return 'full';
  end if;
  insert into public.room_members (room_id, user_id) values (room.id, p_user);
  update public.room_invitations set status = 'accepted' where room_id = room.id and invitee_id = p_user;
  perform private.leave_rooms(p_user, room.id);
  return 'joined';
end $$;

create function public.leave_room(p_user uuid, p_code text) returns void
language plpgsql set search_path = '' as $$
declare
  room uuid;
begin
  delete from public.room_members rm using public.multiplayer_rooms r
  where r.code = p_code and r.status <> 'closed' and rm.room_id = r.id and rm.user_id = p_user
  returning r.id into room;
  if room is not null then
    perform private.tidy_room(room);
  end if;
end $$;

-- The host may change the game between matches. False if that is not possible now.
create function public.change_room(p_user uuid, p_code text, p_game text, p_level integer) returns boolean
language sql set search_path = '' as $$
  with changed as (
    update public.multiplayer_rooms set game_id = p_game, difficulty = p_level
    where code = p_code and host_id = p_user and status = 'waiting' returning 1
  ) select exists (select 1 from changed);
$$;

-- 'started', 'not_host', 'busy' or 'alone'.
create function public.start_match(
  p_user uuid, p_code text, p_game text, p_level integer, p_seed bigint, p_engine_version integer, p_seconds integer, p_delay integer
) returns text language plpgsql set search_path = '' as $$
declare
  room public.multiplayer_rooms;
  match uuid;
  begins timestamptz := now() + make_interval(secs => p_delay);
  finishes timestamptz := begins + make_interval(secs => p_seconds);
begin
  select * into room from public.multiplayer_rooms where code = p_code and status <> 'closed' for update;
  if room.host_id is distinct from p_user then
    return 'not_host';
  end if;
  -- The game may have been changed in another window since the server looked.
  if room.status <> 'waiting' or room.game_id <> p_game or room.difficulty <> p_level then
    return 'busy';
  end if;
  if (select count(*) from public.room_members where room_id = room.id and last_seen_at > now() - interval '15 seconds') < 2 then
    return 'alone';
  end if;

  insert into public.multiplayer_matches (room_id, game_id, seed, difficulty, starts_at, ends_at, is_rated)
  values (room.id, room.game_id, p_seed, room.difficulty, begins, finishes, room.is_public)
  returning id into match;

  -- As in practice, one open round per game.
  update public.game_sessions s set status = 'expired'
  from public.room_members rm
  where rm.room_id = room.id and s.user_id = rm.user_id and s.game_id = room.game_id and s.status = 'active';

  with players as (
    select user_id, gen_random_uuid() as session from public.room_members
    where room_id = room.id and last_seen_at > now() - interval '15 seconds'
  ),
  dealt as (
    insert into public.game_sessions (id, user_id, game_id, mode, difficulty, seed, engine_version, started_at, expires_at)
    select session, user_id, room.game_id, 'match', room.difficulty, p_seed, p_engine_version, begins, finishes + interval '20 seconds'
    from players returning id, user_id
  )
  insert into public.match_players (match_id, user_id, session_id) select match, user_id, id from dealt;

  update public.multiplayer_rooms set status = 'playing' where id = room.id;
  return 'started';
end $$;

-- Adds answers to what a player has already locked in. False if something else
-- arrived first, in which case the caller's copy was out of date.
create function public.report_progress(p_user uuid, p_match uuid, p_from integer, p_count integer, p_progress jsonb, p_score integer)
returns boolean language sql set search_path = '' as $$
  with saved as (
    update public.match_players mp set progress = p_progress, progress_count = p_count, live_score = p_score
    from public.multiplayer_matches m
    where mp.match_id = p_match and mp.user_id = p_user and mp.result is null and mp.progress_count = p_from
      and m.id = mp.match_id and m.status in ('countdown', 'live') and p_count > p_from
    returning 1
  ) select exists (select 1 from saved);
$$;

-- Says "I'm here", settles whatever is due, and returns the room as this player
-- should see it. Null if they are not in it, or it has closed.
create function public.sync_room(p_user uuid, p_code text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  room public.multiplayer_rooms;
begin
  update public.room_members rm set last_seen_at = now()
  from public.multiplayer_rooms r
  where r.code = p_code and r.status <> 'closed' and rm.room_id = r.id and rm.user_id = p_user
  returning r.* into room;
  if room.id is null then
    return null;
  end if;
  perform private.tidy_room(room.id);
  select * into room from public.multiplayer_rooms where id = room.id;

  return jsonb_build_object(
    'channel', room.id,
    'code', room.code,
    'gameId', room.game_id,
    'level', room.difficulty,
    'isPublic', room.is_public,
    'maxPlayers', room.max_players,
    'isHost', room.host_id = p_user,
    'members', (
      select jsonb_agg(jsonb_build_object(
        'username', p.username, 'name', p.display_name, 'avatar', p.avatar_key,
        'isYou', p.id = p_user, 'isHost', p.id = room.host_id,
        'online', rm.last_seen_at > now() - interval '12 seconds'
      ) order by rm.joined_at, p.username)
      from public.room_members rm join public.profiles p on p.id = rm.user_id where rm.room_id = room.id
    ),
    'match', (
      select jsonb_build_object(
        'id', m.id, 'status', m.status, 'gameId', m.game_id, 'level', m.difficulty, 'isRated', m.is_rated,
        'startsAt', floor(extract(epoch from m.starts_at) * 1000), 'endsAt', floor(extract(epoch from m.ends_at) * 1000),
        'players', (
          select jsonb_agg(jsonb_build_object(
            'username', p.username, 'name', p.display_name, 'avatar', p.avatar_key, 'isYou', p.id = p_user,
            'score', mp.live_score, 'answered', mp.progress_count, 'result', mp.result,
            'done', exists (select 1 from public.game_scores s where s.session_id = mp.session_id),
            'online', coalesce(rm.last_seen_at > now() - interval '12 seconds', false),
            'ratingBefore', mp.rating_before, 'ratingAfter', mp.rating_after
          ) order by p.username)
          from public.match_players mp
          join public.profiles p on p.id = mp.user_id
          left join public.room_members rm on rm.room_id = m.room_id and rm.user_id = mp.user_id
          where mp.match_id = m.id
        )
      )
      from public.multiplayer_matches m where m.room_id = room.id order by m.created_at desc limit 1
    )
  );
end $$;

-- Invitations and the lobby -------------------------------------------------

-- Says nothing about whether the player exists, so it cannot be used to look names up.
create function public.invite_player(p_user uuid, p_code text, p_username text) returns void
language sql set search_path = '' as $$
  insert into public.room_invitations (room_id, invitee_id, inviter_id)
  select r.id, p.id, p_user
  from public.multiplayer_rooms r
  join public.room_members rm on rm.room_id = r.id and rm.user_id = p_user
  join public.profiles p on lower(p.username) = lower(p_username) and p.id <> p_user
  where r.code = p_code and r.status <> 'closed'
  on conflict (room_id, invitee_id) do update set status = 'pending', created_at = now(), inviter_id = excluded.inviter_id;
$$;

create function public.decline_invitation(p_user uuid, p_code text) returns void
language sql set search_path = '' as $$
  update public.room_invitations i set status = 'declined'
  from public.multiplayer_rooms r where r.id = i.room_id and r.code = p_code and r.status <> 'closed' and i.invitee_id = p_user;
$$;

create function public.get_lobby(p_user uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  room uuid;
begin
  -- Rooms whose players all closed their browsers.
  for room in
    select r.id from public.multiplayer_rooms r
    where r.status <> 'closed' and not exists (
      select 1 from public.room_members rm where rm.room_id = r.id and rm.last_seen_at > now() - interval '3 minutes'
    ) limit 20
  loop
    perform private.tidy_room(room);
  end loop;

  return jsonb_build_object(
    'current', (
      select r.code from public.room_members rm join public.multiplayer_rooms r on r.id = rm.room_id
      where rm.user_id = p_user and r.status <> 'closed' and rm.last_seen_at > now() - interval '2 minutes'
      order by rm.last_seen_at desc limit 1
    ),
    'invitations', (
      select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'gameId', r.game_id, 'level', r.difficulty, 'from', p.display_name) order by i.created_at desc), '[]')
      from public.room_invitations i
      join public.multiplayer_rooms r on r.id = i.room_id and r.status <> 'closed'
      join public.profiles p on p.id = i.inviter_id
      where i.invitee_id = p_user and i.status = 'pending' and i.created_at > now() - interval '1 day'
    ),
    'open', (
      select coalesce(jsonb_agg(to_jsonb(o)), '[]') from (
        select r.code, r.game_id as "gameId", r.difficulty as level, p.display_name as host,
               r.max_players as "maxPlayers", count(rm.user_id)::int as players
        from public.multiplayer_rooms r
        join public.profiles p on p.id = r.host_id
        join public.room_members rm on rm.room_id = r.id and rm.last_seen_at > now() - interval '40 seconds'
        where r.is_public and r.status = 'waiting'
          and not exists (select 1 from public.room_members me where me.room_id = r.id and me.user_id = p_user)
        group by r.id, p.id having count(rm.user_id) < r.max_players
        order by r.created_at desc limit 20
      ) o
    ),
    'ratings', (
      select coalesce(jsonb_agg(jsonb_build_object('gameId', game_id, 'rating', rating, 'wins', wins, 'losses', losses, 'draws', draws) order by rating desc, game_id), '[]')
      from public.player_rankings where user_id = p_user
    ),
    'history', (
      select coalesce(jsonb_agg(to_jsonb(h)), '[]') from (
        select m.id, m.game_id as "gameId", m.difficulty as level, m.finished_at as "finishedAt",
               me.result, me.live_score as score, me.rating_after - me.rating_before as change,
               (select coalesce(jsonb_agg(jsonb_build_object('name', p.display_name, 'score', o.live_score) order by o.live_score desc), '[]')
                from public.match_players o join public.profiles p on p.id = o.user_id
                where o.match_id = m.id and o.user_id <> p_user) as others
        from public.match_players me join public.multiplayer_matches m on m.id = me.match_id
        where me.user_id = p_user and m.status = 'finished'
        order by m.finished_at desc limit 10
      ) h
    )
  );
end $$;

-- Ratings for one game, or each player's best rating when p_game is null.
create function public.get_ladder(p_game text default null, p_limit integer default 50)
returns table (place bigint, user_id uuid, username text, display_name text, avatar_key text, points bigint)
language sql stable security definer set search_path = '' as $$
  with ranked as (
    select rank() over (order by max(r.rating) desc) as place, p.id, p.username, p.display_name, p.avatar_key, max(r.rating)::bigint as points
    from public.player_rankings r join public.profiles p on p.id = r.user_id
    where (p_game is null or r.game_id = p_game) and (p.is_public or p.id = (select auth.uid()))
    group by p.id
  )
  select * from ranked r
  where r.place <= least(greatest(p_limit, 1), 100) or r.id = (select auth.uid())
  order by r.place, r.username;
$$;

-- Access --------------------------------------------------------------------

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_room_member(uuid), private.is_match_player(uuid) to authenticated;
grant usage on schema private to service_role;
grant execute on all functions in schema private to service_role;

revoke execute on function
  public.create_room(uuid, text, text, integer, boolean, integer),
  public.join_room(uuid, text),
  public.leave_room(uuid, text),
  public.change_room(uuid, text, text, integer),
  public.start_match(uuid, text, text, integer, bigint, integer, integer, integer),
  public.report_progress(uuid, uuid, integer, integer, jsonb, integer),
  public.sync_room(uuid, text),
  public.invite_player(uuid, text, text),
  public.decline_invitation(uuid, text),
  public.get_lobby(uuid),
  public.get_ladder(text, integer)
from public, anon, authenticated;
grant execute on function
  public.create_room(uuid, text, text, integer, boolean, integer),
  public.join_room(uuid, text),
  public.leave_room(uuid, text),
  public.change_room(uuid, text, text, integer),
  public.start_match(uuid, text, text, integer, bigint, integer, integer, integer),
  public.report_progress(uuid, uuid, integer, integer, jsonb, integer),
  public.sync_room(uuid, text),
  public.invite_player(uuid, text, text),
  public.decline_invitation(uuid, text),
  public.get_lobby(uuid)
to service_role;
grant execute on function public.get_ladder(text, integer) to anon, authenticated;
