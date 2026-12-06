-- 06.12.2026: аудит A2 — 4 нові теги A2 (вставні уроки 53a, 58a, 72a, 80a) і ширша назва warunkowy-prosby (71a).
insert into public.course_grammar_points (id, level_id, title_pl, title_uk) values
  ('isc-chodzic', 'A2', 'Iść czy chodzić? Jechać czy jeździć?', 'рух один раз чи регулярно'),
  ('jesli-przyszly', 'A2', 'Jeśli / jeżeli + czas przyszły', 'умова в майбутньому: jeśli'),
  ('liczebniki-meskoosobowe', 'A2', 'Dwóch kolegów, pięciu panów, dwoje dzieci', 'числівники з людьми і збірні (основа)'),
  ('przeczenie-nikt-nic', 'A2', 'Nikt, nic, nigdy + nie', 'подвійне заперечення (основа)')
on conflict (id) do nothing;

update public.course_grammar_points
   set title_pl = 'Chciałbym… Mógłbyś…? Czy mógłby Pan…? Mogliby Państwo…? Na twoim miejscu…'
 where id = 'warunkowy-prosby';
