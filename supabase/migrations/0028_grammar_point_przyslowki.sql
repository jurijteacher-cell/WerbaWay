-- 09.12.2026: новий тег A2 для вставного уроку 80b (прислівники від прикметників).
insert into public.course_grammar_points (id, level_id, title_pl, title_uk) values
  ('przyslowki', 'A2', 'Jak? Szybko, dobrze, ciekawie — przysłówki', 'прислівники від прикметників')
on conflict (id) do nothing;
