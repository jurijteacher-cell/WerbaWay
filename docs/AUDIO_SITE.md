# AUDIO_SITE — озвучення лекцій через сайт (21.11.2026)

Замінює ручний маршрут «згенерувати mp3 → завантажити в Notion». Усе аудіо будується сайтом.

## Потік
сценарій `src/content/audio/{lesson_id}.json` → `GET /audio/{file}.mp3` (rewrite у `/api/audio/…`, якщо файлу немає в `public/audio`) → ElevenLabs TTS (`eleven_v3`, ≤3 паралельно) → склейка MP3-кадрів із паузами (без ffmpeg) → Supabase Storage, бакет `audio` (public), ключ `tts/<name>-<hash>.mp3` → 302.
Хеш залежить від тексту: змінив репліку — новий файл при наступному запиті.

## Формат сценарію
```json
{"lesson_id":"…","model":"eleven_v3","voices":{"W1":"<voiceId>","W2":"<voiceId>"},
 "files":{"<lesson_id>-czytanie.mp3":{"gap":0.8,"lines":[{"who":"W1","text":"…","say":"опційно: що озвучити замість text","gap":0.4}]}}}
```
Голоси бери з ElevenLabs (`creative_list_voices`), не вигадуй id. Польський текст: цифри й скорочення — словами в `say`.

## Робота після push
1. Дочекатися деплою (`/embed/{id}/grammar?blocks=g1` = 200).
2. У Chrome-вкладці на `werba-way.vercel.app` (shell без мережі) відкрити кожен `/audio/*.mp3` — це запускає генерацію (≈1 кредит/символ).
3. `/api/audio/_status?lesson={id}` → усі `ready: true`.
4. У маніфесті `audio[]` — шляхи `/audio/*.mp3`; у TEACHER — транскрипти й ключі, посилання на сайт замість файлу.

## Правило: аудіювання — лише в пробних екзаменах (25.11.2026)
У лекціях аудіо немає (ні вправ слухання, ні плеєрів до тексту чи діалогу; сценарії `src/content/audio/` для лекцій видалено). Сайт озвучує через цей маршрут лише пробні екзамени (`pl-telc-probny-05/06`, `pl-b1-probny-06`, `pl-b1-probny-08`, `pl-telc-probny-07`: сценарій у `src/content/audio/{id}.json`); решта екзаменів — готові mp3 у `public/audio/{id}/`. Не озвучено → слухання в екзамені не публікуємо.

**Виняток — тренажери A0–A1 (10.12.2026):** озвучка одиниць у тренажерах (`sluchaj-wybierz`, `czytaj-glosno`, `liczby`, `dialogi`, `czytanie` — слово, число, коротка репліка-зразок; CLAUDE.md п. 6) теж іде цим маршрутом: сценарій `src/content/audio/{id}.json` з файлами `{id}/audio/{слаг}.mp3`, у JSON тренажера `audio_base: "/audio/{id}"`. Це не аудіювання: вправ на слух до тексту немає. Так озвучені `pl-a0-02-glosk`, `pl-a0-03-pan-czy-ty`, `pl-a0-04-liczby-kontakt`, `pl-a1-05-kim-jestes`. Після деплою — `/api/audio/_warm?lesson={id}` (генерує всі ще не готові файли, по 3 паралельно, до 240 с; `remaining > 0` — викликати ще раз), потім `_status`.

## Пастка
Кілька `/audio/*.mp3` одночасно → 503 (ліміт паралельності ElevenLabs). Запускати **по одному**, з повтором після паузи ~4 с; перший запит після деплою може дати 404, поки не доїде нова збірка — чекати `_status` (`files` не порожній).

## Історія
До 25.11.2026 сайт озвучував і лекції (A2 73–80, nier, remont, ksieg); усе це прибрано разом з усім аудіюванням у лекціях.

## Env у Vercel
`Eleven_Labs` (ключ ElevenLabs), `Unsplash` (Access Key). Пошук ключів — `elevenKey()` у `src/lib/audio/generate.ts`. Станом на 21.11.2026 `api.unsplash.com` повертав 401 для ключа Unsplash — фото обираються через unsplash.com.
