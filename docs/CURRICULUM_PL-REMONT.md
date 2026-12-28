# pl-remont — «Польська для ремонтів», A2 (карта модуля)

**Учень:** майстер, який робить внутрішні ремонти (łazienka, kuchnia, przedpokój). Рівень A2. Мета: говорити з клієнтом, колегою й продавцем у будівельному магазині: оцінка, матеріали, терміни, робота, проблеми, відбір робіт.
**Формат:** індивідуально, 8 уроків × 60 хв, шаблон `light-60 A2`. Мова глос — українська (`Pułapki z ukraińskiego`). TEACHER — українською.
**Де живе модуль:** **лише сайт** (`module: pl-remont`, «Польська для ремонтів»). Notion не ведемо (рішення Юри, 21.11.2026 і 24.11.2026). Сторінки Notion, створені 24.11.2026 до цього рішення (модуль і урок 01), застарілі й не оновлюються.
**LMS:** `lesson_id` = `pl-remont-{NN}-{slug}`; JSON у `src/content/queue-published/`; сторінки `src/content/pages/` і `src/content/teacher-pages/`; сценарій аудіо `src/content/audio/`; запис у `content-queue/_manifest.json` (`course_order` = № уроку). Переклади ru/pl/en — у тому ж пуші.

## Уроки

| № | lesson_id | Тема | Граматика | Статус |
| --- | --- | --- | --- | --- |
| **Блок A — оцінка й домовленості** | | | | |
| 01 | `pl-remont-01-wycena-lazienki` | Ile to będzie kosztować? Wycena remontu | trzeba, muszę, powinien, nie trzeba vs nie wolno, часи trzeba | на сайті |
| 02 | `pl-remont-02-sklep-budowlany` | Co trzeba kupić? Materiały i ilości | числівники + іменник, родовий мн./одн. після кількості, potrzebować + G | на сайті |
| 03 | `pl-remont-03-harmonogram-prac` | Kiedy skończymy? Terminy i harmonogram prac | майбутній dk (zrobię), będę + ndk і вибір виду, прийменники часу (w, o, za, przez, od … do, przed, po, temu) | на сайті |
| **Блок B — робота** | | | | |
| 04 | `pl-remont-04-sciany-i-sufity` | Ściany i sufity: szpachlowanie, szlifowanie, malowanie | наказовий (ty; wy, my, niech pan / pani, proszę), nie + ndk і застереження, послідовність (najpierw, potem, zanim, aż) | на сайті |
| 05 | `pl-remont-05-podloga-i-plytki` | Podłoga i płytki: co wybrać i co do czego pasuje | мало нового: lepszy / tańszy / -ejszy, niż, naj-; повторення: прикметник + іменник, теперішній час, pasować do + родовий | на сайті |
| 06 | _(slug при створенні)_ | Łazienka i kuchnia: hydraulika i montaż | czas przeszły dokonany/niedokonany | план |
| **Блок C — клієнт і здача** | | | | |
| 07 | _(slug при створенні)_ | Rozmowa z klientem: zmiany, problemy, dodatkowe koszty | umowny спосіб (mógłbym, chciałbym), jeśli | план |
| 08 | _(slug при створенні)_ | Odbiór prac, reklamacje i BHP | strona bierna в значенні «zrobione», nie wolno / trzeba | план |

Граматичні теми уроків 02–08 — чернетка; перед створенням кожного уроку звіряй її з `docs/GRAMMAR_REGISTRY.md` і бери теги лише з реєстру.

## Правила модуля

- **Розмова важливіша за граматику** (Юра, 28.12.2026, після уроку 05): нової граматики мало й маленькими порціями, у кожному уроці — повторення базової (прикметник + іменник, теперішній час, родовий…); більше половини заняття учень говорить: розмовні блоки після тексту й після граматики, розділ Praktyka mówienia (≈ 8 питань), ≈ 10 ситуацій у comm-tasks. Зразок — урок 05. Діє для уроків 06–08; для цього модуля переважає над обсягами граматики в `GRAMMAR_FORMAT_A0-A2.md` §4.
- Тексти — теж вправи: ordering, detektyw і cloze-text у кожному уроці (CLAUDE.md, 21.11.2026).
- Аудіо немає (25.11.2026): діалог до c1 — `mode: read-then-play`, текстом.
- Голоси: Narrator — `mQq2zdGT1zEfDbh8W95l`, чоловічий (Artur, Marek) — `bwhymd1UcFEihyvPSEoR`, жіночий (Joanna, Ewa) — `gHGjEjdr2LBds0XHTsvg`. Нові ролі — з тих самих трьох голосів, нові голоси — лише з `creative_list_voices`.
- Персонажі модуля: pani Joanna Lis (клієнтка, Gdańsk), pan Artur (fachowiec, урок 01), pan Marek (fachowiec, c1), pani Ewa (клієнтка, c1), pani Ilona (sprzedawczyni, урок 02, c1). Усі вигадані.
- Нова граматика, якої немає в реєстрі, вимагає рядка в реєстрі до уроку.
- `number:` у шапці = № у карті модуля; змінюєш порядок — міняй і тут, і в `number:`, і в `course_order` маніфесту.

## Урок 01: що вже є

JSON: vocab (22 слова), grammar (t1–t3 і g1–g7), comm-tasks (c1–c3, c1 з аудіо), exam (e1), hw (h1–h3). Сторінка учня, TEACHER, аудіо-сценарій, маніфест, переклади ru/pl/en.

## Урок 02: що вже є

JSON: vocab (24 слова), grammar (t1–t3, w1, g1–g8, gz), comm-tasks (c1–c3, c1 з аудіо), exam (e1), hw (h1–h3). Довідник `docs/ref/quantity-genitive.md`. Сторінка учня, TEACHER, аудіо-сценарій, маніфест, переклади ru/pl/en. Відео для ДЗ не підібрано.

## Урок 03: що вже є

JSON: vocab (22 слова), grammar (t1–t3, w1, g1–g7, gz, el1–el2), comm-tasks (c1 read-then-play, c2–c3), exam (e1), hw (h1–h5). Довідник `docs/ref/czas-przyszly-przyimki-czasu.md`. Сторінка учня, TEACHER, маніфест, переклади ru/pl/en. Аудіо немає (рішення 25.11). Відео ДЗ: Murator Remontuje `IWGv17-2ElQ`. Сюжет: ремонт ванної пані Йоанни 11–29.01.2027, гідравлік пан Марек; c1 — кухня пані Еви 22.02–5.03.2027. Прізвище Артура — Nowicki (уперше в el2).

## Урок 04: що вже є

JSON: vocab (22 слова), grammar (t1–t3, w1, g1–g12, gz, el1–el2), comm-tasks (c1 read-then-play, c2–c3), exam (e1), hw (h1–h5). Довідник `docs/ref/tryb-rozkazujacy.md`. Граматика за GRAMMAR_FORMAT §6–7, Praktyka mówienia — після граматики. Сюжет: спальня пані Йоанни після ванної; нові персонажі — помічники Kuba і Olek. Відео ДЗ: Remonty & WTOPY `TLbT888rpP8` (не переглянуто).

## Урок 05: що вже є

JSON: vocab (22 слова), grammar (t1–t3, w1, r1–r2, g2, g4, g7, g8, g10, gz, el1–el2), comm-tasks (10 ситуацій: c1–c2 read-then-play, c3–c10), exam (e1), hw (h1–h5). Перероблено 28.12 на розмовний. Прибрано до дальших уроків: od + родовий, o ile, dwa razy droższy, bardziej śliski, слова на -ki / -oki / -eki. Сюжет: підлога в кухні й передпокої пані Йоанни — беруть бежевий ґрес, 19 м² (18 + 5 %), прямо, не по діагоналі; вилевка в кухні крива, Артур її вирівнює. Прізвище Ілони — Maj (el2); новий клієнт — pan Tomasz. Відео ДЗ: `lyh4h49STeU` (не переглянуто). Прислівники у вищому ступені (*taniej, szybciej*) не давали — кандидат для 07.
