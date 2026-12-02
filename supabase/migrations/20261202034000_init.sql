-- Apply this in the Supabase SQL editor or CLI. The app does not run it.
-- Rows belong to auth.uid(). There is no service-role key in the client.

create table public.sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table public.user_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.sessions enable row level security;
alter table public.user_state enable row level security;

revoke all on public.sessions from anon, public;
revoke all on public.user_state from anon, public;
grant select, insert, update, delete on public.sessions to authenticated;
grant select, insert, update, delete on public.user_state to authenticated;

create policy sessions_select on public.sessions
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy sessions_insert on public.sessions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy sessions_update on public.sessions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy sessions_delete on public.sessions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy user_state_select on public.user_state
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy user_state_insert on public.user_state
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy user_state_update on public.user_state
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy user_state_delete on public.user_state
  for delete to authenticated
  using ((select auth.uid()) = user_id);
