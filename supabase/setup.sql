-- Хранилище для сайта «Азиз & Севинч».
-- Запустить один раз в Supabase → SQL Editor.
-- Доступ к фото есть только у одного пользователя (email ниже), в которого
-- сайт входит после правильных ответов на викторину.

create or replace function public.is_couple() returns boolean
language sql stable as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'aziz.sevinch@example.com'
$$;

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  full_path text not null,
  thumb_path text not null,
  caption text not null default '',
  author text not null default '',
  width int,
  height int,
  created_at timestamptz not null default now()
);
alter table public.photos enable row level security;
drop policy if exists "couple photos" on public.photos;
create policy "couple photos" on public.photos
  for all to authenticated using (public.is_couple()) with check (public.is_couple());

create table if not exists public.settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.settings enable row level security;
drop policy if exists "couple settings" on public.settings;
create policy "couple settings" on public.settings
  for all to authenticated using (public.is_couple()) with check (public.is_couple());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 20971520, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "couple files read" on storage.objects;
drop policy if exists "couple files add" on storage.objects;
drop policy if exists "couple files change" on storage.objects;
drop policy if exists "couple files delete" on storage.objects;
create policy "couple files read" on storage.objects
  for select to authenticated using (bucket_id = 'photos' and public.is_couple());
create policy "couple files add" on storage.objects
  for insert to authenticated with check (bucket_id = 'photos' and public.is_couple());
create policy "couple files change" on storage.objects
  for update to authenticated using (bucket_id = 'photos' and public.is_couple());
create policy "couple files delete" on storage.objects
  for delete to authenticated using (bucket_id = 'photos' and public.is_couple());
