-- Run this whole script in the SQL Editor of the wedding Supabase project.
begin;
create table if not exists public.astra_settings (
  id integer primary key check (id = 1),
  reveal bigint,
  changed bigint not null default 0
);
insert into public.astra_settings (id) values (1) on conflict do nothing;
create table if not exists public.astra_prints (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  name text check (length(name) <= 80),
  wish text check (length(wish) <= 500),
  preview text check (length(preview) <= 1500),
  removed boolean not null default false,
  created timestamptz not null default now()
);
alter table public.astra_prints enable row level security;
alter table public.astra_settings enable row level security;
revoke all on public.astra_prints, public.astra_settings from public, anon, authenticated;
grant select, insert, update on public.astra_prints to service_role;
grant select, update on public.astra_settings to service_role;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('astra-wedding','astra-wedding',false,3000000,array['image/jpeg'])
on conflict (id) do update set public=false, file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

-- Restrictive policies also protect this bucket if another bucket has broad policies.
drop policy if exists astra_private_objects on storage.objects;
create policy astra_private_objects on storage.objects as restrictive for all to anon, authenticated
using (bucket_id <> 'astra-wedding') with check (bucket_id <> 'astra-wedding');
commit;
