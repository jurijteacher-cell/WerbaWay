-- Стан вправ учня на сервері (Юра, 16.12.2026: «домашки іноді пропадають»).
--
-- Раніше вписане у вправах (лекція, домашка) жило лише в localStorage браузера учня:
-- інший пристрій чи браузер, очищені дані, приватний режим — і вправа порожня; викладач
-- бачив відповіді лише наживо, поки учень у лекції. Тепер той самий стан (lib/embed-progress.ts)
-- дзеркалиться сюди: учень бачить свої відповіді на будь-якому пристрої, викладач — у
-- «Відповіді учня» (/teacher/students/<id>/answers/<slug>) будь-коли.
--
-- embed_key — ідентичність вікна вправи (liveKey: /embed/<lesson>/<embed>?blocks=…, без lang/ww_watch);
-- scope — частина стану всередині вікна (як у localStorage); data — збережений стан; t — час зміни в учня (мс).

create table if not exists public.embed_state (
  student_id uuid not null references public.profiles(id) on delete cascade,
  embed_key  text not null check (char_length(embed_key) between 3 and 400 and embed_key like '/embed/%'),
  lesson_id  text generated always as (split_part(embed_key, '/', 3)) stored,
  scope      text not null check (char_length(scope) between 1 and 200),
  data       jsonb not null check (octet_length(data::text) <= 200000),
  t          bigint not null,
  updated_at timestamptz not null default now(),
  primary key (student_id, embed_key, scope)
);

create index if not exists embed_state_lesson on public.embed_state (student_id, lesson_id);

alter table public.embed_state enable row level security;

drop policy if exists "embed_state: teacher reads" on public.embed_state;
create policy "embed_state: teacher reads" on public.embed_state
  for select using (public.is_teacher());

drop policy if exists "embed_state: student reads own" on public.embed_state;
create policy "embed_state: student reads own" on public.embed_state
  for select using (student_id = auth.uid());

-- пише лише сам учень (акаунт викладача нічого не записує — він клацає вправи на демонстрації)
drop policy if exists "embed_state: student writes own" on public.embed_state;
create policy "embed_state: student writes own" on public.embed_state
  for insert with check (student_id = auth.uid() and not public.is_teacher());

drop policy if exists "embed_state: student updates own" on public.embed_state;
create policy "embed_state: student updates own" on public.embed_state
  for update using (student_id = auth.uid() and not public.is_teacher())
  with check (student_id = auth.uid());

drop policy if exists "embed_state: student deletes own" on public.embed_state;
create policy "embed_state: student deletes own" on public.embed_state
  for delete using (student_id = auth.uid() and not public.is_teacher());

grant select, insert, update, delete on public.embed_state to authenticated;
