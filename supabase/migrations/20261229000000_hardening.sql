-- Faster all-time leaderboards, and ratings that respect private profiles.

-- Each player's best in each game, kept up to date with every saved score. Without
-- it, the all-time leaderboard would read every round ever played.
create table public.player_bests (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null references public.games (id),
  score integer not null check (score >= 0),
  rating_points smallint not null check (rating_points between 0 and 1000),
  primary key (user_id, game_id)
);
create index player_bests_game_idx on public.player_bests (game_id, score desc);
alter table public.player_bests enable row level security;
revoke all on public.player_bests from anon, authenticated;
grant all on public.player_bests to service_role;
-- No policy: players see it only through get_leaderboard, which hides private profiles.

create function private.keep_best() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.player_bests as b (user_id, game_id, score, rating_points)
  values (new.user_id, new.game_id, new.score, new.rating_points)
  on conflict (user_id, game_id) do update
    set score = greatest(b.score, excluded.score), rating_points = greatest(b.rating_points, excluded.rating_points)
    where excluded.score > b.score or excluded.rating_points > b.rating_points;
  return null;
end $$;
revoke execute on function private.keep_best() from public, anon, authenticated;
create trigger game_scores_keep_best after insert on public.game_scores for each row execute function private.keep_best();

-- Taking a score away, such as one found to be a cheat, brings back the next best.
create function private.recount_best() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- When a whole account goes, its bests go with it.
  if not exists (select 1 from public.profiles where id = old.user_id) then
    return null;
  end if;
  delete from public.player_bests where user_id = old.user_id and game_id = old.game_id;
  insert into public.player_bests (user_id, game_id, score, rating_points)
  select user_id, game_id, max(score), max(rating_points) from public.game_scores
  where user_id = old.user_id and game_id = old.game_id group by user_id, game_id;
  return null;
end $$;
revoke execute on function private.recount_best() from public, anon, authenticated;
create trigger game_scores_recount_best after delete on public.game_scores for each row execute function private.recount_best();

insert into public.player_bests (user_id, game_id, score, rating_points)
select user_id, game_id, max(score), max(rating_points) from public.game_scores group by user_id, game_id
on conflict (user_id, game_id) do update
  set score = greatest(player_bests.score, excluded.score), rating_points = greatest(player_bests.rating_points, excluded.rating_points);

-- The same results as before. Only one of the two halves of "best" ever runs.
create or replace function public.get_leaderboard(
  p_game text default null,
  p_since timestamptz default '-infinity',
  p_limit integer default 50
) returns table (place bigint, user_id uuid, username text, display_name text, avatar_key text, points bigint)
language sql stable security definer set search_path = '' as $$
  with best as (
    select b.user_id, case when p_game is null then b.rating_points else b.score end as points
    from public.player_bests b
    where p_since = '-infinity' and (p_game is null or b.game_id = p_game)
    union all
    select s.user_id, max(case when p_game is null then s.rating_points else s.score end)
    from public.game_scores s
    where p_since > '-infinity' and s.created_at >= p_since and (p_game is null or s.game_id = p_game)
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

-- Ratings used to be readable by any signed-in player, private profiles included.
drop policy "ratings are visible to players" on public.player_rankings;
create policy "read ratings of public profiles or your own" on public.player_rankings for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = user_id and (p.is_public or p.id = (select auth.uid()))));
