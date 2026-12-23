begin;

create table if not exists public.da1_history (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);
create index if not exists da1_history_recent on public.da1_history (user_id, id desc);
alter table public.da1_history enable row level security;
revoke all on public.da1_history from public, anon, authenticated;
grant select, delete, insert(payload) on public.da1_history to authenticated;
drop policy if exists own_history on public.da1_history;
create policy own_history on public.da1_history for all to authenticated
using (user_id = (select auth.uid()) and (select auth.jwt()->>'client_id') = 'c0a38cfe-23c6-4f18-9fc5-286792e032f8')
with check (user_id = (select auth.uid()) and (select auth.jwt()->>'client_id') = 'c0a38cfe-23c6-4f18-9fc5-286792e032f8');


create table if not exists public.da2_history (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);
create index if not exists da2_history_recent on public.da2_history (user_id, id desc);
alter table public.da2_history enable row level security;
revoke all on public.da2_history from public, anon, authenticated;
grant select, delete, insert(payload) on public.da2_history to authenticated;
drop policy if exists own_history on public.da2_history;
create policy own_history on public.da2_history for all to authenticated
using (user_id = (select auth.uid()) and (select auth.jwt()->>'client_id') = 'a102d57b-3e23-48cd-86d8-360e52ae5f7c')
with check (user_id = (select auth.uid()) and (select auth.jwt()->>'client_id') = 'a102d57b-3e23-48cd-86d8-360e52ae5f7c');


create table if not exists public.da3_history (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);
create index if not exists da3_history_recent on public.da3_history (user_id, id desc);
alter table public.da3_history enable row level security;
revoke all on public.da3_history from public, anon, authenticated;
grant select, delete, insert(payload) on public.da3_history to authenticated;
drop policy if exists own_history on public.da3_history;
create policy own_history on public.da3_history for all to authenticated
using (user_id = (select auth.uid()) and (select auth.jwt()->>'client_id') = 'e9613316-10c0-4691-a937-397973de93a3')
with check (user_id = (select auth.uid()) and (select auth.jwt()->>'client_id') = 'e9613316-10c0-4691-a937-397973de93a3');


create table if not exists public.da4_history (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);
create index if not exists da4_history_recent on public.da4_history (user_id, id desc);
alter table public.da4_history enable row level security;
revoke all on public.da4_history from public, anon, authenticated;
grant select, delete, insert(payload) on public.da4_history to authenticated;
drop policy if exists own_history on public.da4_history;
create policy own_history on public.da4_history for all to authenticated
using (user_id = (select auth.uid()) and (select auth.jwt()->>'client_id') = '5d8012c8-78a3-45d2-8640-feb1c1d82aef')
with check (user_id = (select auth.uid()) and (select auth.jwt()->>'client_id') = '5d8012c8-78a3-45d2-8640-feb1c1d82aef');
commit;
