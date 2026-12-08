-- Prompt Saver: einmalig im Supabase SQL Editor ausführen.
-- Legt die Tabelle und den privaten Bild-Speicher an.
-- Jeder Eintrag/jedes Bild ist ausschließlich für das Konto lesbar, das es angelegt hat.

-- 1) Tabelle für die Prompts
create table if not exists public.prompts (
  id            uuid primary key,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  prompt        text not null default '',
  image_path    text not null,
  thumb_path    text not null,
  file_name     text,
  width         int,
  height        int,
  size          int,
  original_size int,
  created_at    timestamptz not null default now()
);

create index if not exists prompts_user_created_idx on public.prompts (user_id, created_at desc);

alter table public.prompts enable row level security;

create policy "prompts: eigene lesen"   on public.prompts for select to authenticated using (auth.uid() = user_id);
create policy "prompts: eigene anlegen" on public.prompts for insert to authenticated with check (auth.uid() = user_id);
create policy "prompts: eigene ändern"  on public.prompts for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "prompts: eigene löschen" on public.prompts for delete to authenticated using (auth.uid() = user_id);

-- 2) Privater Bucket für die Bilder (max. 5 MB pro Datei, nur WebP/JPEG)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('images', 'images', false, 5242880, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = false;

-- Dateien liegen unter <user-id>/<datei>; nur der Besitzer kommt heran.
create policy "images: eigene lesen" on storage.objects for select to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "images: eigene hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "images: eigene ändern" on storage.objects for update to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "images: eigene löschen" on storage.objects for delete to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);
