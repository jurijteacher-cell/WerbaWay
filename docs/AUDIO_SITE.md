# AUDIO_SITE — озвучення через сайт: Gemini TTS (25.12.2026)

**Рішення Юри 25.12.2026: озвучуємо лише через Gemini API (Google AI Studio). ElevenLabs не використовуємо.** Записи, зроблені раніше, лишаються на сайті.

## Потік
сценарій `src/content/audio/{lesson_id}.json` → `GET /audio/{file}.mp3` (rewrite у `/api/audio/…`, якщо файлу немає в `public/audio`) → Supabase Edge Function `tts` → Gemini `gemini-3.8-flash-tts` (WAV 24 кГц, одна репліка = один запит, ≤ 3 паралельно на файл) → сайт обрізає тишу, вирівнює гучність, вставляє паузи й кодує mp3 64 кбіт/с → Supabase Storage, бакет `audio` (public), ключ `tts/<name>-<hash>.mp3` → 302.
Хеш залежить від тексту, голосу, манери й пауз: змінив репліку — новий файл при наступному запиті.

**Ключ** — секрет Edge Functions у Supabase (проєкт WerbaWay; `GEMINI_API_KEY` або `Gemini`). На Vercel його немає й не треба. Функція `tts` приймає лише запити сервера сайту. Код — `supabase/functions/tts/index.ts`; після правки задеплоїти (`deploy_edge_function`, `verify_jwt: false`, доступ перевіряє сама функція). Код сайту — `src/lib/audio/`.

## ⚠️ Ліміт
Безкоштовний рівень Gemini — **10 запитів на добу** на `gemini-3.8-flash-tts` (виміряно 25.12.2026). Один екзамен = 40–70 реплік, урок A0–A1 = 35–65 файлів, тому потрібен платний рівень: AI Studio → API keys → «Set up billing». Ліміт вичерпано → `_warm` повертає `daily_limit: true`, кнопка 🔊 мовчить, готові файли грають. Екзамен без озвучки — слухання не публікуємо.

## Формат сценарію
```json
{"lesson_id":"…","model":"gemini-3.8-flash-tts","language":"pl","voices":{"W1":"Erinome","M1":"Iapetus"},
 "files":{"<lesson_id>/audio/<слаг>.mp3":{"gap":0.8,"lines":[{"who":"W1","text":"…","say":"опційно: що озвучити замість text","style":"опційно: warm, slow","gap":0.4}]}}}
```
- `language` — обов'язково: з нього сайт робить підказку «native Polish speaker…»; без неї окреме слово може звучати з акцентом.
- Числа, години, скорочення — словами в `say` (або прямо в `text` екзамену).
- Манера: `style` англійською, коротко; або тег на початку репліки `[angry] …` — вголос не читається. Миттєві звуки — у тексті: `<laugh>`, `<sigh>`, `<short pause>`.
- `pad: [0.3, 0.6]` — тиша до й після (типово 0,25 і 0,4 с). `take: 2` — переозвучити невдалий файл без зміни тексту.

## Голоси (єдиний каст, лише ці імена)

| Код | Роль | Голос Gemini |
|---|---|---|
| NAR | диктор екзамену | Charon |
| W1 | жінка ~30, слова в тренажерах, Olena | Erinome |
| W2 | жінка ~45, pani Agnieszka | Gacrux |
| W3 | жвава жінка ~25–30 | Laomedeia |
| W4 | експертка ~35–40 | Despina |
| W5 | молода жінка | Leda |
| M1 | чоловік ~30, Taras | Iapetus |
| M2 | чоловік ~50, pan Piotr | Algenib |
| M3 | чоловік ~35–40, Tomek | Umbriel |
| M4 | радіоведучий, оголошення | Sadaltager |
| EWA | pani Halina, pani Ewa | Vindemiatrix |
| KASIA | Kasia | Aoede |

Грузинська (`ka-a0`) — Iapetus, `"language": "ka"`. Голоси обрано за описом Google, на слух Юра їх ще не затверджував.

## Робота після push
1. Дочекатися деплою (`https://werba-way.vercel.app/api/health` → `commit`).
2. `curl "https://werba-way.vercel.app/api/audio/_warm?lesson={id}"` — озвучує все, чого бракує (до 240 с; `remaining > 0` без `daily_limit` — викликати ще раз). Екзамен: 4–5 довгих файлів, ті самі команди.
3. `curl "…/api/audio/_status?lesson={id}"` → усі `ready: true`.
4. `curl "…/api/audio/_check?lesson={id}"` — Gemini розпізнає кожен новий запис і показує `differs`: де чути не те, що в сценарії. Кілька хвилин на урок; не встигло — викликати ще раз, перевірене зберігається. Омофони (`cebule` / `cebulę`, `morze` / `może`) і числа цифрами — не помилка. Справжня помилка → `take: 2` або правка `say`, push, з кроку 1.
5. У маніфесті `audio[]` — шляхи `/audio/*.mp3`; у TEACHER — транскрипти й ключі.

## Старі записи
`src/content/audio-ready.json` — файли, озвучені до 25.12.2026: ключ у бакеті + хеш реплік. Репліки не змінились — грає старий запис; змінились — сайт озвучить заново через Gemini. Файл не правити руками. Переозвучити весь урок новим голосом — прибрати його рядки з цього файлу.

## Де озвучуємо
Аудіювання — лише в пробних екзаменах (Юра, 25.11.2026): `src/content/audio/{id}.json` або готові mp3 у `public/audio/{id}/`. У лекціях вправ слухання й плеєрів немає.
**Виняток — тренажери A0–A1:** озвучка одиниць (`alfabet`, `sluchaj-wybierz`, `czytaj-glosno`, `liczby`, `dialogi`, `czytanie`, `karty`): файли `{id}/audio/{слаг}.mp3`, у JSON тренажера `audio_base: "/audio/{id}"`.

## Картинки карток
`/media/<lesson>/<file>` віддає картинки, які вже лежать у Supabase (`src/content/media/<lesson>.json` — перелік). Нові — Noto-анімації або файли в `public/media/`.
