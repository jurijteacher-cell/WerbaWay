-- AI-перевірка письмових завдань «як на іспиті» (Юра, 09.12.2026).
-- Кожна перевірка: текст учня, завдання й оцінка моделі за критеріями іспиту (державний B1 / telc / A1–A2).
-- Учень бачить свої, викладач — усі. Пише лише сервер від імені учня (insert own); ліміт перевірок на добу рахує API.

create table if not exists public.writing_checks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  lesson_id  text not null check (char_length(lesson_id) between 1 and 120),
  item_key   text not null check (char_length(item_key) between 1 and 200),
  prompt     text,
  answer     text not null check (char_length(answer) between 1 and 6000),
  grade      jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists writing_checks_user_idx on public.writing_checks (user_id, created_at desc);
create index if not exists writing_checks_item_idx on public.writing_checks (user_id, lesson_id, item_key, created_at desc);

alter table public.writing_checks enable row level security;

drop policy if exists "writing_checks: own or teacher reads" on public.writing_checks;
create policy "writing_checks: own or teacher reads" on public.writing_checks
  for select using (user_id = auth.uid() or public.is_teacher());

drop policy if exists "writing_checks: insert own" on public.writing_checks;
create policy "writing_checks: insert own" on public.writing_checks
  for insert with check (user_id = auth.uid());

drop policy if exists "writing_checks: teacher deletes" on public.writing_checks;
create policy "writing_checks: teacher deletes" on public.writing_checks
  for delete using (public.is_teacher());
