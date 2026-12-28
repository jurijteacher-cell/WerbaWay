# B1 ДЕРЖАВНИЙ — що робити на «роби б1» (27.12.2026)

Прочитай лише цей файл і приклад `pl-b1-probny-09` (JSON, `scripts/mock_audio/…voices.json`, `scripts/b1/…oral.json`). Питань Юрі не став.

**Юра, 27.12.2026:** державні екзамени мають бути «так, як мають бути», — усі п'ять частин, зі слуханням і мовленням. Тому з 09 формат звірено з офіційними аркушами 2023–2024 (`exam_format: "certyfikat-2024"`), і build валить збірку, якщо кількість завдань чи балів інша. 01–08 — старий формат, їх не переробляємо без прохання Юри.

## Команди

| Юра пише | Це означає |
|---|---|
| **«роби б1»**, «роби екзамен б1», «роби державний» | наступний **пробний державний іспит** `pl-b1-probny-{NN}` (найбільший номер у `src/content/queue-published/pl-b1-probny-*-mock.json` + 1), модуль `pl-b1-cert` |
| «роби урок б1» | наступна **лекція** групи `pl-b1-group` з черги `STATE.md` / `CURRICULUM_GROUP_B1.md` (звичайний протокол `LESSON_PROTOCOL.md`) |
| «пробний іспит курсу B1» | готовий: `pl-b1-group-egzamin` (лекції 1–30, модуль `pl-b1-group`, `number: 31`); той самий `build_b1_exam.py`, у `oral.json` поля `module`, `moduleTitle`, `title`, `teacher_title`, `i18n_from` — **не** «роби б1» |

Telc — інший формат і інша команда: `TELC_PLAYBOOK.md`.

**Дозволи (Юра, 27.11):** коміти, push у `main`, деплой і озвучення — самостійно, від початку до кінця, без підтверджень.

## Порядок

1. Репо: `add_repo(jurijteacher-cell/WerbaWay, access=push)` → `git clone --depth 1`.
2. Озвучення — Gemini TTS (`AUDIO_SITE.md`): модель Flash-Lite, ≈ 8–10 запитів на екзамен із 10 безкоштовних на добу; два екзамени озвучуй разом (`_warm?lesson={id1},{id2}`). Після `_warm` — `scripts/cut_audio.py`. `_warm` повернув 500 → у нарізці є порожня репліка (модель її пропустила; 28.12 так зникла «Osoba czwarta.»): прибери її рядок з `audio-cuts.json` і трохи зміни текст. `_warm` після деплою нарізки повтори, доки `_status` не покаже всі `ready`. `_warm` повернув `daily_limit: true` → повторити завтра; без озвучки слухання не публікуй, скажи Юрі.
3. Подивись теми попередніх номерів і **не повторюй** (скрипт нижче).
4. Напиши три файли (зручно одним Python-генератором у скретчі):
   - `src/content/queue-published/{id}-mock.json` — структура як у 09, `exam_format: "certyfikat-2024"`; `explain` у кожному пункті; транскрипти `Мовець: репліка`, блоки через порожній рядок, **числа словами** (голос читає текст як є);
   - `scripts/mock_audio/{id}.voices.json` — `cast` без змін; `tasks.rs1…rs5`: `voices`, `segments` (новий сегмент — кожен блок, що починається з `Lektor:` і має ще репліки), `tags` емоцій для rs1 (`[angry]`, `[warmly]`, `[sad]`, `[sarcastic]`…), `block_gap`;
   - `scripts/b1/{id}.oral.json` — номер, обкладинка (та сама), 3 zestawy (фото, питання до фото, монолог, діалог, роль екзаменатора з ускладненням), нотатки до письма, пастки, а також `warmup` (розминкові питання, без балів) і в кожному zestaw зразки відповідей `photo_a`, `monolog_a`, `dialog_a`.
5. Перемішати й зібрати:
   ```bash
   python3 scripts/shuffle_options.py {id}      # варіанти a/b/c; cloze-варіанти й літери matching розкидай у генераторі сам
   python3 scripts/build_b1_exam.py {id}        # перевірка формату + аудіосценарій, обидві сторінки, мови, манифест
   python3 scripts/check_answers.py {id} && node scripts/i18n-coverage.mjs {id} && python3 scripts/check_embeds.py --page src/content/pages/{id}.md
   ```
   `check_lecture.py` для іспитів не застосовується (вимагає vocab / hw). Ключ у TEACHER будується з JSON — після будь-якої правки JSON (і після `shuffle_options`, він переставляє й літери банків) запусти build ще раз і звір літери в `traps` з ключем.
6. Коміт і push: `git fetch --depth=50 origin main && git rebase origin/main && git -c push.negotiate=true push origin HEAD:main`. Vercel деплоїть сам (1–3 хв).
7. Озвучення (робиться один раз): `curl "https://werba-way.vercel.app/api/audio/_warm?lesson={id}"`, далі `_status` (усі `ready: true`) і `scripts/check_audio.py {id}` (що чути не за сценарієм) — `AUDIO_SITE.md`.
8. `python3 scripts/check_embeds.py {id} --remote` = ✓. У манифесті `audio.status` → `ready (дата)`. Онови таблицю в `MOCK_EXAM_SPEC.md` і `STATE.md`. Push.

Теми попередніх номерів:
```bash
python3 -c "
import json,glob
for f in sorted(glob.glob('src/content/queue-published/pl-b1-probny-*-mock.json')):
    for s in json.load(open(f))['sections']:
        for t in s['tasks']:
            print(f[-13:-10], t['id'], t.get('passage_title') or t.get('instruction','')[:90] or '', [c['intro'] for c in t.get('choices',[]) if 'intro' in c])
"
grep -h -A3 '^### Zestaw' src/content/pages/pl-b1-probny-*.md | grep -E 'Monolog|Dialog' | cut -c1-120
```

## Формат (90 p. + письмо 30 + мовлення 40, перевіряє `build_b1_exam.py`)

Звірено 27.12.2026 з аркушами certyfikatpolski.pl 2023–2024. У rt3 і rt4 зайвих літер **немає** (7 відповідей + приклад = A–H).

| id | Що | Пунктів × бал | Тип у JSON | Аудіо |
|---|---|---|---|---|
| rs1 | 14 коротких висловлювань + приклад: що означає, хто, де, до кого | 14 × 0,5 | `mc-passages` | 1 раз |
| rs2 | 6 діалогів + приклад, a/b/c | 6 × 1 | `mc-passages` | 1 раз (повтор вшитий) |
| rs3 | інтерв'ю, a/b/c | 5 × 1 | `mc-passages` | 2 рази |
| rs4 | монолог або інформація, TAK/NIE | 6 × 1 | `true-false` | 2 рази |
| rs5 | 4–5 осіб ↔ думки A–E, 6 місць: одна думка пасує двом особам | 6 × 1 | `matching`, `reuse_keys`, `group` | 2 рази |
| rt1 | 5 коротких текстів, «Z tego tekstu wynika, że» | 5 × 1 | `mc-passages` | — |
| rt2 | стаття, TAK/NIE | 6 × 1 | `true-false` | — |
| rt3 | текст, вставити фрагменти A–H (з прикладом, без зайвих) | 7 × 1 | `cloze`, `bank` | — |
| rt4 | заголовки або питання → тексти A–H (з прикладом, без зайвих) | 7 × 1 | `matching` | — |
| rt5 | лексика / колокації, 3 варіанти | 10 × 0,5 | `cloze`, `options` | — |
| pg1 | відмінки (іменники, прикметники, займенники) | 10 × 0,5 | `cloze`, `options` | — |
| pg2 | сполучники, `bank_words` 7 (1 зайве) | 5 × 0,5 | `cloze`, `bank` | — |
| pg3 | ступенювання | 5 × 0,5 | `cloze`, `options` | — |
| pg4 | форми дієслів: теперішній + минулий **або** теперішній + майбутній | 10 × 0,5 | `cloze`, `input` | — |
| pg5 | питання до підкресленого | 5 × 0,5 | `questions` | — |
| pg6 | трансформації з ключовим словом | 5 × 1 | `transform` | — |
| pg7 | вид і способи | 10 × 0,5 | `cloze`, `options` | — |
| pg8 | прийменники, `bank_words` 7 (1 зайве) | 5 × 0,5 | `cloze`, `bank` | — |
| pi1 | 3 zestawy, тексти a + b = **200 слів разом** | AI, 30 | `writing`, `manual` | — |
| усна | розминка + 1 з 3 zestawów: фото · монолог · ситуація з екзаменатором | викладач, 40 | `oral.json` → сторінка | — |

`group` — однакове значення у двох пунктів rs5 з тією самою думкою: їхні відповіді можна дати в будь-якому порядку, але двічі ту саму особу зараховано не буде.

Поріг: 50% у кожній частині. Аудіофайли — `/audio/{id}/b1-sluchanie-{1..5}.mp3`, сценарій — `src/content/audio/{id}.json` (генерує build). Сторінки — модуль `pl-b1-cert`, `number` = номер іспиту, усна частина: 3 zestawy (zdjęcie · monolog · dialog). Структура іспиту — `EXAMS_TELC_vs_PANSTWOWY_B1.md`.

## Якість

- Теми дорослі, побутові; люди, фірми, ціни вигадані. Рівень B1.
- Правильна відповідь перефразована, дистрактор спирається на слово з тексту / запису; позиції відповідей і літери розкидані (не A-B-C-D підряд).
- TAK/NIE не суперечить деталям запису — перечитай транскрипт під кожен пункт.
- Граматика: перевір рід/число, керування дієслів, `accept` у pg4–pg6 з варіантами (рід мовця, порядок слів).
- Фото — Unsplash (плагін; `download_asset` для вибраних).
