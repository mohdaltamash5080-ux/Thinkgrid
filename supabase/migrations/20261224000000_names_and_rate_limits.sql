-- New accounts start with the name given at sign-up, or the one Google sends.
-- Player-supplied text, so it is cleaned to fit the profile rules: a bad name
-- must never stop an account from being created.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  given text := coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', '');
begin
  given := btrim(left(btrim(regexp_replace(given, '[[:cntrl:][:space:]]+', ' ', 'g')), 40));
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    'player_' || substr(replace(new.id::text, '-', ''), 1, 12),
    coalesce(nullif(given, ''), 'New player')
  );
  insert into public.player_progress (user_id) values (new.id);
  return new;
end $$;

-- As before, and about one call in a hundred also clears out old rows.
create or replace function public.take_rate_limit(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql set search_path = '' as $$
declare
  allowed boolean;
begin
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;
  insert into public.rate_limits as r (bucket, window_start)
  values (p_bucket, to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds))
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning hits <= p_limit into allowed;
  return allowed;
end $$;
