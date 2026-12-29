-- Дашборд учня (Юра, 29.12.2026): повторення слів і помилок за інтервалами, рівень учня.

-- Коли повторювати: слово (w:<колода>:<id>) або помилку з уроку (m:<лекція>|<вправа>|<завдання>)
create table if not exists public.review_items (
  student_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (length(key) between 3 and 220),
  box smallint not null default 0 check (box between 0 and 9),
  due_at timestamptz not null,
  reviewed_at timestamptz not null default now(),
  primary key (student_id, key)
);
alter table public.review_items enable row level security;
drop policy if exists "review_items: own" on public.review_items;
create policy "review_items: own" on public.review_items for all to authenticated
  using (student_id = (select auth.uid())) with check (student_id = (select auth.uid()));
drop policy if exists "review_items: teacher reads" on public.review_items;
create policy "review_items: teacher reads" on public.review_items for select to authenticated
  using ((select public.is_teacher()));

-- level: рівень, який поставив викладач (null — рахує сайт за уроками);
-- seen_level: рівень, перехід на який учень уже бачив (анімація польоту — один раз)
create table if not exists public.student_levels (
  student_id uuid primary key references auth.users(id) on delete cascade,
  level text check (level in ('A0','A1','A2','B1','B2')),
  seen_level text check (seen_level in ('A0','A1','A2','B1','B2')),
  updated_at timestamptz not null default now()
);
alter table public.student_levels enable row level security;
drop policy if exists "student_levels: own reads" on public.student_levels;
create policy "student_levels: own reads" on public.student_levels for select to authenticated
  using (student_id = (select auth.uid()));
drop policy if exists "student_levels: teacher all" on public.student_levels;
create policy "student_levels: teacher all" on public.student_levels for all to authenticated
  using ((select public.is_teacher())) with check ((select public.is_teacher()));

-- учень може лише позначити «бачив», сам рівень не міняє
create or replace function public.mark_level_seen(p_level text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or p_level not in ('A0','A1','A2','B1','B2') then
    raise exception 'bad request';
  end if;
  insert into public.student_levels (student_id, seen_level) values (auth.uid(), p_level)
  on conflict (student_id) do update set seen_level = excluded.seen_level;
end;
$$;
revoke all on function public.mark_level_seen(text) from public, anon;
grant execute on function public.mark_level_seen(text) to authenticated;
