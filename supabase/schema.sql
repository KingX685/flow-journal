-- FLOW Journal database. Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- It is safe to run again. Every table is locked so that a person can only reach their own rows.

create table if not exists public.flow_plans (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  plan       jsonb not null default '{}'::jsonb check (jsonb_typeof(plan) = 'object' and pg_column_size(plan) < 60000),
  updated_at timestamptz not null default now()
);

create table if not exists public.flow_trades (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         uuid not null,
  day        date not null,
  ord        bigint not null default 0,
  pair       text not null check (char_length(pair) between 1 and 24),
  side       text not null check (side in ('Buy', 'Sell')),
  result     text not null check (result in ('OPEN', 'TP', 'SL', 'BE', 'OUT')),
  r          numeric(8, 2),                                   -- reward for TP, typed result for OUT
  entry_time text check (entry_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  setup      text check (char_length(setup) <= 40),
  mood       text check (char_length(mood) <= 40),
  broke      text[] not null default '{}' check (cardinality(broke) <= 60 and pg_column_size(broke) < 8000),
  confs      text[] check (cardinality(confs) <= 60 and pg_column_size(confs) < 8000), -- null means they were not recorded
  note       text not null default '' check (char_length(note) <= 4000),
  shots      text[] not null default '{}' check (cardinality(shots) <= 6 and pg_column_size(shots) < 1000), -- names of its screenshots
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.flow_promises (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  week       date not null,
  rule       text not null check (char_length(rule) <= 40),
  updated_at timestamptz not null default now(),
  primary key (user_id, week)
);

-- What the journal read said. Only the "read" function can add one.
create table if not exists public.flow_reads (
  user_id    uuid not null references auth.users (id) on delete cascade,
  id         uuid not null default gen_random_uuid(),
  made_at    timestamptz not null default now(),
  trades     integer not null check (trades > 0),
  body       text not null check (char_length(body) between 1 and 4000),
  primary key (user_id, id)
);

-- Counts tries, so nobody can flood sign-ups, emails or reads. Only the functions can reach it.
create table if not exists public.flow_hits (
  what       text not null check (char_length(what) <= 200),
  at         timestamptz not null default now()
);
create index if not exists flow_hits_what_at on public.flow_hits (what, at);

-- Lock every table, then let signed-in people reach only their own rows.
alter table public.flow_plans    enable row level security;
alter table public.flow_trades   enable row level security;
alter table public.flow_promises enable row level security;
alter table public.flow_reads    enable row level security;
alter table public.flow_hits     enable row level security;

drop policy if exists "own plan" on public.flow_plans;
create policy "own plan" on public.flow_plans for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own trades" on public.flow_trades;
create policy "own trades" on public.flow_trades for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own promises" on public.flow_promises;
create policy "own promises" on public.flow_promises for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own reads" on public.flow_reads;
create policy "own reads" on public.flow_reads for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.flow_plans, public.flow_trades, public.flow_promises, public.flow_reads, public.flow_hits from anon, authenticated, public;
grant select, insert, update, delete on public.flow_plans, public.flow_trades, public.flow_promises to authenticated;
grant select on public.flow_reads to authenticated;
grant select, insert, delete on public.flow_reads to service_role;

-- "May this happen again?" Yes, at most `most` times in the last `secs` seconds.
create or replace function public.flow_allow(what text, most integer, secs integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(flow_allow.what, 0));
  delete from public.flow_hits h where h.at < now() - interval '2 days';
  select count(*) into n from public.flow_hits h where h.what = flow_allow.what and h.at > now() - make_interval(secs => flow_allow.secs);
  if n >= flow_allow.most then return false; end if;
  insert into public.flow_hits (what) values (flow_allow.what);
  return true;
end $$;
-- Gives one try back when the work failed through no fault of the person.
create or replace function public.flow_giveback(what text) returns void
language sql security definer set search_path = '' as $$
  delete from public.flow_hits h where h.ctid = (select x.ctid from public.flow_hits x where x.what = flow_giveback.what order by x.at desc limit 1);
$$;
revoke execute on function public.flow_allow(text, integer, integer), public.flow_giveback(text) from public, anon, authenticated;
grant execute on function public.flow_allow(text, integer, integer), public.flow_giveback(text) to service_role;

-- One account cannot fill the whole free database.
create or replace function public.flow_trade_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.flow_trades t where t.user_id = (select auth.uid())) > 10000 then
    raise exception 'trade limit reached' using errcode = '54000';
  end if;
  return null;
end $$;
revoke execute on function public.flow_trade_cap() from public, anon, authenticated;
drop trigger if exists flow_trade_cap on public.flow_trades;
create trigger flow_trade_cap after insert on public.flow_trades
  for each statement execute function public.flow_trade_cap();

-- "Delete my account" in the app: removes the login and, with it, every row above.
create or replace function public.flow_delete_me() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke execute on function public.flow_delete_me() from public, anon;
grant execute on function public.flow_delete_me() to authenticated;

-- Screenshots: one private bucket, and a folder per person that only they can open.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shots', 'shots', false, 3145728, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg'];

create or replace function public.flow_shot_room() returns boolean -- 1,500 screenshots each (every one has a small copy too), so one person cannot fill the free gigabyte
language sql stable security definer set search_path = '' as $$
  select count(*) < 3000 from storage.objects o where o.bucket_id = 'shots' and o.name like (select auth.uid())::text || '/%';
$$;
revoke execute on function public.flow_shot_room() from public, anon;
grant execute on function public.flow_shot_room() to authenticated;

drop policy if exists "own shots: look" on storage.objects;
create policy "own shots: look" on storage.objects for select to authenticated
  using (bucket_id = 'shots' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "own shots: add" on storage.objects;
create policy "own shots: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'shots' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.flow_shot_room()));
drop policy if exists "own shots: remove" on storage.objects;
create policy "own shots: remove" on storage.objects for delete to authenticated
  using (bucket_id = 'shots' and (storage.foldername(name))[1] = (select auth.uid())::text);
