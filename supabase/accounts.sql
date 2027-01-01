-- RepCurve accounts: usernames and a copy of each person's training, for Supabase.
-- Run the whole file in the project's SQL Editor. Running it again is safe and keeps all data.
--
-- Access: the tables sit in a schema the web API doesn't expose, with row-level security on and no
-- policies, so nothing can read or write them directly. The app calls only the functions at the end.
-- Each works on the signed-in person's own rows (auth.uid()) and takes no user id, so there is no
-- way to ask for anyone else's.

create schema if not exists repcurve;
revoke all on schema repcurve from public, anon, authenticated;

create table if not exists repcurve.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);
-- Unused since January 2027, when usernames were dropped from the app. Kept so this file stays safe to rerun.
-- Luke and luke are the same name.
create unique index if not exists profiles_username on repcurve.profiles (lower(username));

-- The setup and training state, and the revision of the whole copy: every save adds one.
create table if not exists repcurve.training (
  user_id uuid primary key references auth.users (id) on delete cascade,
  rev bigint not null check (rev > 0),
  core jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists repcurve.sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 100),
  record jsonb not null,
  primary key (user_id, id)
);

alter table repcurve.profiles enable row level security;
alter table repcurve.training enable row level security;
alter table repcurve.sessions enable row level security;
revoke all on all tables in schema repcurve from public, anon, authenticated;

create or replace function public.my_username() returns text
language sql stable security definer set search_path = '' as $$
  select username from repcurve.profiles where user_id = auth.uid();
$$;

-- 'ok', 'taken', 'reserved' or 'invalid'. The unique index decides between two people at once.
create or replace function public.set_username(p_username text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_username is null or p_username !~ '^[A-Za-z0-9_]{3,20}$' then return 'invalid'; end if;
  if lower(p_username) in ('admin', 'administrator', 'repcurve', 'support', 'help', 'official', 'moderator', 'staff', 'apple', 'root', 'system') then
    return 'reserved';
  end if;
  insert into repcurve.profiles (user_id, username) values (me, p_username)
    on conflict (user_id) do update set username = excluded.username;
  return 'ok';
exception when unique_violation then
  return 'taken';
end;
$$;

-- The revision of the saved copy, or 0 when there is none.
create or replace function public.training_rev() returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select rev from repcurve.training where user_id = auth.uid()), 0);
$$;

-- The whole saved copy, or null when there is none.
create or replace function public.load_training() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'rev', t.rev,
    'core', t.core,
    'sessions', coalesce((select jsonb_agg(s.record) from repcurve.sessions s where s.user_id = t.user_id), '[]'::jsonb)
  )
  from repcurve.training t where t.user_id = auth.uid();
$$;

-- Saves the setup and the sessions given, all or nothing, and returns the new revision. Returns null
-- and changes nothing when the copy isn't at the revision the phone last saw (another phone saved).
-- p_replace also removes the sessions that aren't in p_sessions.
create or replace function public.save_training(p_expected bigint, p_core jsonb, p_sessions jsonb, p_replace boolean) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  current_rev bigint;
begin
  if me is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_expected is null or p_replace is null
    or jsonb_typeof(p_core) is distinct from 'object' or jsonb_typeof(p_sessions) is distinct from 'array' then
    raise exception 'bad request' using errcode = '22023';
  end if;
  if octet_length(p_core::text) > 2000000 or octet_length(p_sessions::text) > 40000000 then
    raise exception 'too large' using errcode = '54000';
  end if;
  -- One save at a time for each person, their first one included.
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select rev into current_rev from repcurve.training where user_id = me;
  if coalesce(current_rev, 0) <> p_expected then return null; end if;

  insert into repcurve.training (user_id, rev, core) values (me, p_expected + 1, p_core)
    on conflict (user_id) do update set rev = excluded.rev, core = excluded.core, updated_at = now();
  if p_replace then
    delete from repcurve.sessions s where s.user_id = me
      and not exists (select 1 from jsonb_array_elements(p_sessions) r where r ->> 'id' = s.id);
  end if;
  insert into repcurve.sessions (user_id, id, record)
    select distinct on (r ->> 'id') me, r ->> 'id', r from jsonb_array_elements(p_sessions) r
    on conflict (user_id, id) do update set record = excluded.record;
  if (select count(*) from repcurve.sessions where user_id = me) > 20000 then
    raise exception 'too many sessions' using errcode = '54000';
  end if;
  return p_expected + 1;
end;
$$;

-- Deletes the account itself. The username, setup and sessions go with it (on delete cascade).
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- Functions can be called by everyone unless that is taken away: only signed-in people here.
revoke all on function public.my_username(), public.set_username(text), public.training_rev(), public.load_training(),
  public.save_training(bigint, jsonb, jsonb, boolean), public.delete_account() from public, anon;
grant execute on function public.my_username(), public.set_username(text), public.training_rev(), public.load_training(),
  public.save_training(bigint, jsonb, jsonb, boolean), public.delete_account() to authenticated;

-- Tell the web API about the functions straight away.
notify pgrst, 'reload schema';
