-- 08.12.2026: аудит B1 — 2 нові теги B1 для вставних лекцій 20a (питання до частини речення) і 29a (трансформації).
insert into public.course_grammar_points (id, level_id, title_pl, title_uk) values
  ('pytania-szczegolowe', 'B1', 'Z kim? Od której? Czyje? Ile czasu? — pytania do części zdania', 'питання до частини речення'),
  ('transformacje', 'B1', 'Powiedz to inaczej: przekształcenia zdań (nie stać go na…, nie jestem zadowolony z…)', 'трансформації речень')
on conflict (id) do nothing;
