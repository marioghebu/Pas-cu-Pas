create table if not public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  nume text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Profiles sunt vizibile utilizatorilor autentificați" on public.profiles;
create policy "Profiles sunt vizibile utilizatorilor autentificați"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "Utilizatorii își actualizează profilul" on public.profiles;
create policy "Utilizatorii își actualizează profilul"
  on public.profiles for all
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

insert into storage.buckets (id, name, public, file_size_limit)
values ('materiale', 'materiale', true, 10485760)
on conflict (id) do update set
  public = true,
  file_size_limit = 10485760;

drop policy if exists "Utilizatorii pot încărca materiale" on storage.objects;
create policy "Utilizatorii pot încărca materiale"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'materiale'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Utilizatorii pot accesa propriile fișiere" on storage.objects;
create policy "Utilizatorii pot accesa propriile fișiere"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'materiale'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Utilizatorii își pot șterge propriile fișiere" on storage.objects;
create policy "Utilizatorii își pot șterge propriile fișiere"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'materiale'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
