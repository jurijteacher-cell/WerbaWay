-- ============================================================
-- Werba Way — редактор лекцій (docs/LECTURE_EDITOR.md).
--
-- Лекції — файли в репо. Редактор на сайті не чекає коміту: опублікована правка лежить у
-- lecture_published і перекриває файли репо (src/lib/pages/store.ts). Потім GitHub Action
-- sync-lectures переносить її у файли; коли новий деплой уже містить ті самі файли,
-- сайт ставить merged_at і знову читає репо.
--
--   files — { "src/content/pages/<slug>.md": "текст", "src/content/queue-published/<…>.json": "текст" }
--   base  — { шлях: sha256 файлу в репо на момент публікації | null (файлу не було) }
--
-- Опубліковане читають усі (сторінки уроків і так публічні в репо), чернетки й історію — лише викладач.
-- ============================================================

create table if not exists public.lecture_published (
  slug text primary key,
  files jsonb not null,
  base jsonb not null default '{}'::jsonb,
  published_at timestamptz not null default now(),
  published_by uuid references public.profiles(id) on delete set null,
  merged_at timestamptz
);

create table if not exists public.lecture_drafts (
  slug text primary key,
  title text not null default '',
  files jsonb not null,
  -- sha256 сторінки, з якої почали чернетку (null — нова лекція)
  base_hash text,
  rev integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

create table if not exists public.lecture_versions (
  id bigint generated always as identity primary key,
  slug text not null,
  title text not null default '',
  files jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null
);
create index if not exists lecture_versions_slug_idx on public.lecture_versions (slug, id desc);

alter table public.lecture_published enable row level security;
alter table public.lecture_drafts enable row level security;
alter table public.lecture_versions enable row level security;

create policy "lecture_published: everyone reads" on public.lecture_published
  for select to anon, authenticated using (true);

create policy "lecture_published: teacher manages" on public.lecture_published
  for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

create policy "lecture_drafts: teacher manages" on public.lecture_drafts
  for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

create policy "lecture_versions: teacher manages" on public.lecture_versions
  for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

revoke all on public.lecture_drafts, public.lecture_versions from anon;
grant select on public.lecture_published to anon, authenticated;
grant insert, update, delete on public.lecture_published to authenticated;
grant select, insert, update, delete on public.lecture_drafts, public.lecture_versions to authenticated;

-- Картинки й короткі відео, завантажені в редакторі (пише лише сервер: /api/learn/editor/file)
insert into storage.buckets (id, name, public, file_size_limit)
values ('lecture-media', 'lecture-media', true, 52428800)
on conflict (id) do nothing;
