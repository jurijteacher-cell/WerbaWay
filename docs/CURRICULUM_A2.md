# Werba Way — курс A2 (v2.0, 2026-12-06)

> **Номери на сайті** (09.12.2026): сайт показує уроки кожного курсу як 1, 2, 3… заново. № у таблицях цієї карти вже збігається з номером на сайті (див. нижче). Правило — `docs/SITE_PUBLISHING.md` §4.


Модуль: `pl-a2` · формат: **індивідуально, 60 хв** на урок (`light-60 A2`, §2) · id нового уроку: `pl-a2-{n}-{slug}`, `n` наскрізний від 47 (продовження A1: уроки 1–46); вставні уроки — `{n}a`, `number: {n}.5`.
Запит у новому чаті: «Урок 2.3» (або «Урок 14»).
> **Перенумерація 15.12.2026 (Юра: години й минулий час).** Додано 5 вставних уроків: 8 «Która godzina?», 9 «Od dziewiątej do piątej» (після 7), 11–13 — минулий час у трьох частинах (звичайний, *-eć*, винятки й *-ąć*) після «Z kim pracuję». «Kogo? Z kim?» (64a) — **додатково**: без `number:`, поза основним шляхом. Урок «Co się stało?» (тепер 17): порція 2 замість форм *poszedł, mógł, zjadł* — аспектні пари неправильних дієслів. Старий → новий: 1–7 без змін · 8→10 · 9→14 · 10→15 · 11→16 · 12–21 → 17–26 · 22 → додатково · 23–50 → 27–54. Посилання «lekcja N / урок N» у сторінках, TEACHER і вправах перераховано. Разом **54** уроки за номером + 1 додатковий.
> **Перенумерація 09.12.2026 (Юра).** Уроки нумеруються підряд від 1, без «a», «.5» і «R». `number:` у шапці сторінки = № у карті нижче; номер у назві уроку не пишемо (сайт показує «урок N» сам). `lesson_id` і назви файлів не змінювались, тож у slug лишились старі номери. У сторінках, вправах і TEACHER посилання «lekcja N / урок N» перераховано. Таблиці цього файлу вже в новій нумерації; у прозі й нотатках змін, датованих до 09.12, номери старі (47–88).
> Старий → новий: 47→1 · 47a (pl-exam-01-pasje)→2 · 48→3 · 49→4 · 50→5 · 51→6 · 52→7 · 53→8 · 53a→9 · 54→10 · 55→11 · 56→12 · 57→13 · 58→14 · 58a→15 · 59→16 · 60→17 · 61→18 · 62→19 · 63→20 · 64→21 · 64a→22 · 65→23 · 66→24 · 67→25 · 68→26 · 69→27 · 70→28 · 71→29 · 71a→30 · 72→31 · 72a→32 · 73→33 · 74→34 · 75→35 · 76→36 · 77→37 · 78→38 · 79→39 · 80→40 · 80a→41 · 80b→42 · 81→43 · 82→44 · 83→45 · 84→46 · 85→47 · 86→48 · 87→49 · 88→50

Теги `grammar_point` — лише з `docs/GRAMMAR_REGISTRY.md`.

**Стан на 2026-12-07:** готові 47–88 + 64a + 53a + 58a + 71a + 72a + 80a (сторінки 55–59 зібрано 06.12 з JSON + t1, t2, gz, el1–el2). Усі вставні уроки на граматику, якої бракувало, готові. Курс A2 зібрано повністю; попереду — уніфікація (фаза 3).

**Рішення Юри 06.12.2026 (аудит курсу):**
1. Сюжет і дати в усіх текстах A2 зведені до одного канону (§3); уроки `mow` (47, 48, 50, 70, 71) переписані під нього.
2. Граматика, якої бракувало, — окремими вставними уроками за повним циклом (§4).
3. Усі уроки A2 уніфікуються під чинну документацію: `LESSON_PROTOCOL.md` v4 + `GRAMMAR_METHOD.md` + `GRAMMAR_FORMAT_A0-A2.md` (порції → вправи → `gz`, групи літер, «чому», Ściąga, TEACHER за §11) **в обсягах `light-60 A2`** (§2), а не 120–135 хв із протоколу.
4. Сторінки 55–59 збираються заново з наявних JSON (без Notion).
Порядок робіт — `docs/STATE.md` §2.

## 1. Результат курсу

| Навичка | Наприкінці A2 учень… | Перевірка |
|---|---|---|
| **Mówienie** | говорить 3–4 хв про минуле, теперішнє й плани; веде розмову на роботі, у лікаря, в готелі, на пошті, в дорозі; пояснює, чому так, і просить про послугу | монолог + рольова гра, рубрика 0–10 |
| **Pisanie** | пише e-mail і повідомлення на 100–120 слів у розмовному та ввічливому реєстрі, заповнює заяву | лист за 4–5 пунктами, рубрика 0–10 |
| **Gramatyka** | вживає всі відмінки однини в типових конструкціях, вид дієслова в минулому й майбутньому, наказовий спосіб, умовний спосіб у проханнях, складне речення з *że, bo, żeby, kiedy, który* | автотест + mastery ≥80% за тегом |
| **Rozumienie** | розуміє автентичні оголошення, SMS, листи, повільні діалоги, інструкції | слухання й читання в автотесті |

**Вхід:** іспит A1 (урок 46) або тест poziomujący ≥70% на A2 (сторінка «Тест poziomujący» в Notion) — він заміняє окремий діагностичний урок.
**Вихід:** іспит A2 (урок 88). Далі — «Лекції B1» (`pl-b1-group`) або «Іспит telc B1» (`pl-telc-b1`).

## 2. Шаблон `light-60 A2`

Урок — 60 хв, одне заняття. Розділи як у `light-60` LESSON_PROTOCOL, обсяги — для A2:

| Параметр | light-60 A2 |
|---|---|
| Текст Czytanie | 150–200 слів, 1 фото; цільова граматика 4–6 разів |
| Pytania do tekstu | 3–4 відкриті + `e1` (prawda/fałsz, 4–5 пунктів) |
| Словник | 18–22 слова, 3 групи, ≥1 група для комунікаційних задач |
| Граматика | 2–3 порції за `GRAMMAR_METHOD` + `GRAMMAR_FORMAT_A0-A2`: порція → ≥ 2 embed → винятки → вправа → … → збірні `gz` (≥ 10 пунктів) |
| Винятки · пастки | лише справжні (0–5), кожна пастка — біля своєї порції, з пунктом `popraw` |
| Граматичні вправи | ≥ 14 пунктів на порцію (піраміда з `GRAMMAR_FORMAT_A0-A2` §4); що не вміщається в 60 хв — TEACHER позначає «у ДЗ» |
| **Praktyka mówienia** (Юра, 21.12.2026) | розділ `## 🗣️ N. Praktyka mówienia` після останньої порції граматики, перед Zadania komunikacyjne: рядок «Odpowiedz na każde pytanie 2–3 zdaniami. Użyj słów i form z tej lekcji.» + 5 відкритих питань (нумерований список, не вправа), як у B1, але коротко й на рівні A2. Кожне питання провокує форми порцій цього уроку й тему, граматика — лише з уроків 1…N карти; звертання на *ty*, форми обох родів (*robiłeś / robiłaś*); питання не повторюють тему письма в ДЗ і задачі c1–c2. ≈ 5 хв; на TEACHER — рядок у плані й розділ «🗣️ Praktyka mówienia». `check_lecture.py` дає ERR, якщо розділу нема |
| Комунікаційні задачі | 2; перша — з діалогом-зразком 8–10 реплік (`read-then-play`, текстом) |
| Домашка | `hw` ≥ 5 блоків + `### 🎬 Wideo` + письмо: M1–M2 — 60–80 слів, M3–M4 — 80–100, M5–M6 — 100–120 |
| Елементи мови | `el1` + `el2` (telc) — у кожному уроці, крім kontrolna |
| TEACHER | обов'язково для кожного уроку (§11 протоколу), українською |

**Структура:** Cele lekcji → 1. Czytanie (+ `e1`, інтерактив до тексту) → 2. Słownictwo → 3…N. Gramatyka — розділ на порцію → 🗣️ Praktyka mówienia → Zadania komunikacyjne (+ 🧩 Elementy języka) → Podsumowanie → Praca domowa → Słowniczek. Звертання в діалогах і розповіді — з малої (*pani, pan*), у листах, e-mailах і SMS до адресата — з великої (*Pani, Panu*).

**Powtórka (60 хв):** новий епізод сюжету з тегами модуля → mapa bloku (по блоку на тег) → 3–4 змішані вправи → speaking marathon 4 × 1 хв → письмо. **Kontrolna (60 хв):** Test 15 завдань (граматика 7, слова 3, читання 3, слухання 2 — діалог читає викладач) + Mówienie 10 хв + Pisanie (у домашку). **Egzamin A2 (88):** 2 заняття по 60 хв (тест 30 завдань + усне / письмо).

## 3. Сюжет і персонажі (канон A2)

Сюжет — «Olena w Krakowie»: від кав'ярні до бюро подорожей, колеги, мама в гостях, поїздка в гори, переїзд офісу, проєкт з Гданськом. Усі уроки A2, зокрема `mow`, — у цьому каноні. Нове в тексті не має суперечити таблицям нижче.

| Ім'я | Хто | Як з ним говорять |
|---|---|---|
| **Olena Kowalenko** | головна героїня, ~30 років, зі Львова; філологія англійська, пів року на рецепції готелю; у Кракові з літа 2025; до 11.2026 — офіціантка в кав'ярні „Pod Zegarem” біля Rynku; живе на Kazimierzu, ul. Miodowa 14/6 | — |
| **pani Halina** | мама Олени, 58 років, колишня вчителька, Львів; чоловік (тато Олени) і кіт — у Львові; син **Andrij** (брат Олени) у Києві з сином **Marek** (3 роки); молодший брат пані Галини — у Гданську | на «ty» |
| **Babcia Wira** | бабуся Олени (спогади, 60) | — |
| **Tomek Bielak** | колега, 31 рік, przewodnik górski; знайомий Олени з wspinaczki, привів її до фірми, її opiekun; день народження — у M2 (18–19) | на «ty» |
| **Kasia** | подруга Олени в Кракові (з A1); до 02.2027 працює деінде (відрядження до Гданська, 61–62); **з лютого 2027 — у фірмі Олени, dział sprzedaży**; бабуся в Закопаному; живе в Bronowicach; брат старший | на «ty» |
| **Magda** | колега, тури до Італії (7–10) | на «ty» |
| **Kuba** | IT у фірмі (7) | на «ty» |
| **Bartek** | друг Томека зі студій, водій трамвая (22) | на «ty» |
| **pani Agnieszka Sowa** | HR фірми | лише **Pani** |
| **pan Piotr Mazur** | керівник відділу, 42 роки, мала дитина-син, пес | лише **Pan** |
| **pani Danuta** | główna księgowa | лише **Pani** |
| **doktor Nowicka** | лікарка в przychodni | лише **Pani doktor** |
| **pani Anna Mróz** | рецепція пансіонату „Pod Jodłami” у Закопаному | **Pani** |
| **pani Ewa** | колега з Гданська в проєкті (43–45, 48); діти Marcin (14) і Zosia (10) | **Pani** |
| **Taras** | друг Олени (не брат), з травня 2027 — нова фірма, у червні — targi в Кракові | на «ty» |
| **pan Krzysztof Wójcik** | administracja budynku na Miodowej | **Pan** |
| **pan Zbyszek, pani Basia** | сусіди з Miodowej 14 | **Pan / Pani** |
| **Iryna Bondar** | нова колега з Києва (49) | на «ty» |

Розбіжність з A1: карта `CURRICULUM_A0-A1.md` описує іншу Олену (графічна дизайнерка з Івано-Франківська, брат Taras, хазяйка pani Ewa Zielińska, шеф pan Adam). Уроків A1 з цим сюжетом на сайті майже немає, тож канон — цей; карту A1 треба привести до нього перед новими уроками A1.

**Хронологія:**

| Коли | Що | Уроки |
|---|---|---|
| 11.2026 | Olena шукає роботу (CV у неділю), співбесіда, друга розмова в пт | 4, 5 |
| пт 27.11.2026 | umowa na okres próbny; робота з вт 1.12.2026 до нд 28.02.2027, пн–пт 9:00–17:00, бюро подорожей на Kazimierzu | 6 |
| 1.12.2026 | перший день; перша нарада в пн | 7, 10 |
| чт 3.12 – пт 4.12.2026 | розклад Олени, години; план суботи з Tomkiem (басейн, ścianka, вечірка Magdy) | 8, 9 |
| пн 7.12 – вт 8.12.2026 | розповідь про вихідні (Wawel, ярмарок); лист Тарасові про першу нараду; запізнілі Mikołajki в офісі | 11–13 |
| 23.12.2026 | wigilia firmowa; кінець першого місяця | 15 |
| 12.2026–01.2027 | події, плани, спогади; urodziny Томека | 17–24 |
| ~01–02.2027 | мама в Кракові **три тижні**: приїзд у сб о 7:00 автобусом; пн — офіс; ср — загублена торба (трамвай № 8); пт — вечеря з Томеком і Касею; сб — ринок, кав'ярня; другий пт — план гір (Kasia в сб переїжджає); сб — гори; нд — застуда; пн — doktor Nowicka, 3 дні в ліжку; від'їзд у сб | 20–27 |
| лютий 2027 | Kasia переходить у фірму; Olena бере день urlopu: пошта, сервіс, квиток до Гданська (вуйко) | 28, 29 |
| пт 12 – нд 14.03.2027 | wyjazd integracyjny до Закопаного, 9 осіб; сб — місто з Касею, нд — Nosal | 31–36 |
| квітень 2027 | e-mail пана Пйотра: переїзд на Zabłocie **з пн 10.05.2027**, 2 дні з дому, у пт робота до 15:00; пропозиція проєкту з Гданськом | 37, 39 |
| 7–10.05.2027 | пакування в пт, перевізники в сб; пн — новий кабінет з Касею, Olena веде проєкт | 38, 40 |
| травень 2027 | pani Ewa з Гданська в Кракові; поїздка Олени до Гданська; лист Тарасу; відповідь Тараса | 43–45 |
| травень 2027 | немає гарячої води (Miodowa 14/6), сантехнік у сб | 46, 47 |
| кінець травня 2027 | текст «Mój rok»: попереду червень (Taras), 5–16.07 (urlop, весілля у Львові), вересень (іспит B1) | 48 |
| кінець травня 2027 | нова колега Iryna Bondar | 49 |

## 4. Карта курсу

Статус: ✅ готовий урок (уніфікація за §2 — `docs/STATE.md`) · ♻️ граматика з готового уроку, тема нова · 🆕 пишемо з нуля.
`new` — нові теги A2 (реєстр, розділ 6); `rec` — мінімум тегів для повтору.

### M0 · Most — повернення в мову (1–3)

| n | cid | Статус | Урок | Джерело | new | rec | Тема |
|---|---|---|---|---|---|---|---|
| 1 | 0.1 | ✅ | Uwielbiam tańczyć! Czas wolny i pasje | `pl-a2-mow-03-wolny-czas` (уніфіковано 2026-12-07) | `porownania` (вступ: *woleć … niż / od*), `grac-w-na` | `lubic-podobac`, теперішній час | вільний час, хобі |
| 2 | 0.1a | ✅ | Czas wolny i pasje (тест до уроку 1) | `pl-exam-01-pasje` (у модулі `pl-a2`; у карті з 09.12.2026) | — | теги уроку 1 | вільний час |
| 3 | 0.2 | ✅ | Poproszę pierogi! Jedzenie i restauracja | `pl-a2-mow-04-jedzenie` (уніфіковано 2026-12-07) | (вступ) знахідний при замовленні, родовий кількості й заперечення, *smakuje mi* | `biernik-rzeczownik`, `dopelniacz-nie-ma` | їжа, ресторан |

### M1 · Praca (4–16)

| n | cid | Статус | Урок | Джерело | new | rec | Тема |
|---|---|---|---|---|---|---|---|
| 4 | 1.1 | ✅ | Szukam pracy | `pl-a2-49-szukam-pracy` (2026-11-04, уніфіковано 2026-12-07); граматика з `pl-preg-07-zakupy-i-budzet` | `dopelniacz-przyimki` (+ *szukać, potrzebować, uczyć się* + D.) | родовий з 3 | оголошення, CV, дзвінок у справі оголошення |
| 5 | 1.2 | ✅ | Moja praca to moja pasja! Zawody, warunki i rozmowa o pracę | `pl-a2-mow-07-praca` (уніфіковано 2026-12-07) | `przyimki-czasu` (od kiedy, jak długo), *pracuję jako*, *powinienem* (вступ) | `narzednik-zawod-z`, `dopelniacz-przyimki` | професії, співбесіда |
| 6 | 1.3 | ✅ | Umowa i urlop | `pl-a2-51-umowa-i-urlop` (2026-11-05, уніфіковано 2026-12-07); граматика `pl-b1-group-02-wydarzenia`, спрощена до A2 (порядкові, повна дата, *od … do*) | `liczebniki-porzadkowe`, `data-pelna` | `przyimki-czasu`, `godzina` | договір, графік, відпустка |
| 7 | 1.4 | ✅ | Poznaję zespół | `pl-a2-52-poznaje-zespol` (2026-11-09, уніфіковано 2026-12-07) | `zaimki-osobowe-przypadki` | `biernik-rzeczownik`, `pan-pani` | перший день, офіс, колеги |
| 8 | 1.4a | ✅ | Która godzina? | `pl-a2-52a-ktora-godzina` (15.12.2026); години повністю: офіційно (*ósma piętnaście*) і розмовно (*kwadrans po, za pięć, wpół do*), *o której? o ósmej*, порядкові 1–24 у Н. і М.; ♻️ теорія — `docs/ref/godziny.md` | `godzina` | `liczebniki-porzadkowe`, `data-pelna` | розклад Олени в чт 3.12, Львів на годину вперед |
| 9 | 1.4b | ✅ | Od dziewiątej do piątej | `pl-a2-52b-od-dziewiatej-do-piatej` (15.12.2026); *od której do której, do której, około, przed / po* + години, *na ósmą*, тривалість (*godzinę, półtorej godziny*) | `godzina`, `przyimki-czasu` | `liczebniki-porzadkowe` | пт 4.12: Tomek і Olena планують суботу |
| 10 | 1.5 | ✅ | Z kim pracuję | `pl-a2-53-z-kim-pracuje` (2026-11-10, уніфіковано 2026-12-07); граматика `pl-preg-06-wizyta-po-pologu` (орудний: прикметник, *być kimś*, прийменники) | `narzednik-pelny` | `zaimki-osobowe-przypadki`, `narzednik-zawod-z` | відділи, посади, наради |
| 11 | 1.5b | ✅ | Co robiłaś w weekend? | `pl-a2-53b-co-robilas-w-weekend` (15.12.2026); минулий час повністю: *-ł-* + особові закінчення, рід, *oni / one* (*robili / robiły*), *się* і заперечення; ♻️ теорія — `docs/ref/czas-przeszly.md` | `czas-przeszly` | `godzina`, `narzednik-pelny` | пн 7.12: вихідні Олени (Wawel, ярмарок) |
| 12 | 1.5c | ✅ | Miałam, chciałam, widziałam | `pl-a2-53c-mialam-chcialam` (15.12.2026); дієслова на *-eć*: *e → a* перед *ł* в однині й у *one* (*miał, miały*), але *mieli, chcieli, widzieli*; *umieć, wiedzieć, musieć, myśleć* | `czas-przeszly` | `czas-przeszly` (регулярний), `godzina` | пн 7.12 увечері: лист Тарасові про першу нараду |
| 13 | 1.5d | ✅ | Zjadł, poszedł, zaczął | `pl-a2-53d-zjadl-poszedl-zaczal` (15.12.2026); винятки: *jeść, iść (pójść, przyjść…), móc, nieść, wieźć, znaleźć, usiąść*; *-ąć / -nąć*: *zaczął / zaczęła, wziął, zamknął, zasnął* | `czas-przeszly-nieregularny` | `czas-przeszly` (*-eć*), `godzina` | вт 8.12: запізнілі Mikołajki в офісі |
| 14 | 1.5a | ✅ | Chodzę czy idę? | `pl-a2-53a-chodze-czy-ide` (2026-12-06); *iść / chodzić, jechać / jeździć*: один раз / зараз чи регулярно; *chodzę na siłownię, jeżdżę tramwajem, idę teraz do biura*; минулий *szedł / chodził*; ♻️ теорія — `docs/ref/czasowniki-ruchu.md` | `isc-chodzic` | `isc-jechac`, `narzednik-pelny` (*jeżdżę tramwajem*), `przyimki-czasu` | дорога на роботу, тиждень Олени |
| 15 | 1.6 | ✅ | Powtórka: praca | — | — | теги M1 | перший місяць у фірмі |
| 16 | 1.7 | ✅ | Kontrolna: praca | — | — | теги M1 | Taras питає про роботу |

### M2 · Opowiadam (17–24)

| n | cid | Статус | Урок | Джерело | new | rec | Тема |
|---|---|---|---|---|---|---|---|
| 17 | 2.1 | ✅ | Co się stało? | граматика `pl-preg-02-kolejne-badania`, блоки 1–3 (процес чи результат, пари); порція 2 з 15.12.2026 — аспектні пари неправильних (*szedł / poszedł, jadł / zjadł, brał / wziął*), самі форми — в 13 | `aspekt-podstawy` | `czas-przeszly`, `czas-przeszly-nieregularny` | події, пригоди |
| 18 | 2.2 | ✅ | Robiłam czy zrobiłam? | граматика `pl-preg-02`, блоки 4, 7–8 (регулярно → вчора, *zacząć / skończyć*) | `aspekt-przeszly` | `aspekt-podstawy`, `data-pelna` | справи за тиждень |
| 19 | 2.3 | ✅ | Jutro to zrobię | граматика `pl-preg-02`, блок 5 (плани) + нові блоки | `czas-przyszly-dk` | `aspekt-przeszly`, `czas-przyszly-bede` | плани, відрядження |
| 20 | 2.3a | ✅ | Jeśli zdążę… | `pl-a2-58a-jesli-zdaze` (2026-12-06); *jeśli / jeżeli* + майбутній (dk / ndk): *Jeśli zdążę, zadzwonię*; *kiedy* vs *jeśli*; заборона *jeśli + będę zrobić* | `jesli-przyszly` | `czas-przyszly-dk`, `czas-przyszly-bede`, `aspekt-podstawy` | плани на вихідні, погода, запасний план |
| 21 | 2.4 | ✅ | Kiedy, zanim, po tym jak | — | `zdania-czasowe` | `przyimki-czasu`, `czas-przyszly-dk` | порядок подій, розклад |
| 22 | 2.5 | ✅ | Wspomnienia | `pl-a2-60-wspomnienia` (2026-11-18, уніфіковано 2026-12-07); граматика `pl-preg-05-pierwsze-wyjscia` (місцевий: *o kim / o czym*, *po, przy*, прикметник, займенники; *pytać o* + знахідний як контраст; множина — лише рядок *-ach*) | `miejscownik-pelny` | `miejscownik-miejsce`, `aspekt-przeszly` | спогади, люди, місця |
| 23 | 2.6 | ✅ | Powtórka: opowiadam | `pl-a2-61-powtorka-opowiadam` (2026-11-18) | — | теги M2 | щоденник Олени |
| 24 | 2.7 | ✅ | Kontrolna: opowiadam | `pl-a2-62-kontrolna-opowiadam` (2026-11-18) | — | теги M2 | Kasia просить переказати подію |

### M3 · Mama w Krakowie: ludzie i zdrowie (25–31 + додатково)

| n | cid | Статус | Урок | Джерело | new | rec | Тема |
|---|---|---|---|---|---|---|---|
| 25 | 3.1 | ✅ | Znam go, widzę ją | `pl-a2-63-znam-go-widze-ja` (2026-11-18, уніфіковано 2026-12-07); без джерела, лексика родини — як у `pl-kp-03` | `biernik-osobowy` | `zaimki-osobowe-przypadki` | мама знайомиться з колегами |
| 26 | 3.2 | ✅ | Jak wygląda? | `pl-a2-64-jak-wyglada` (2026-11-18, уніфіковано 2026-12-07); без джерела, давальний прикметника — у 25 | `przymiotnik-przypadki` | `narzednik-pelny`, `miejscownik-pelny` | зовнішність, одяг, загублена сумка |
| дод. | 3.2a | ✅ | Kogo? Z kim? Biernik i narzędnik | `pl-a2-64a-kogo-z-kim` (2026-11-28); **додатково** (поза основним шляхом з 15.12.2026, рішення Юри; номера на сайті немає), позапланово на прохання Юри, 120 хв: знахідний → орудний → разом (*znam Bartka / z Bartkiem, nad morze / nad morzem*) | — (закріплення: `biernik-rzeczownik`, `biernik-przymiotnik`, `narzednik-zawod-z`, `narzednik-pelny`) | `biernik-osobowy`, `przymiotnik-przypadki` | субота мами в Кракові: ринок, кав'ярня, Tomek і Bartek |
| 27 | 3.3 | ✅ | Zdrowy styl życia | `pl-a2-65-zdrowy-styl-zycia` (2026-11-12, уніфіковано 2026-12-07); граматика `pl-preg-03-przygotowania-do-porodu` (наказовий: ty / wy / my, *nie* + ndk, порада чи наказ) | `rozkaznik-pelny` | `rozkaznik-podstawowy`, `modalne-bezokolicznik` | спорт, сон, харчування |
| 28 | 3.4 | ✅ | Co powinnam zrobić? | `pl-a2-66-co-powinnam-zrobic` (2026-11-12, уніфіковано 2026-12-07); граматика `pl-preg-01-pierwsza-wizyta` (модальні: піраміда) | `modalne-obowiazek` | `rozkaznik-pelny`, *powinienem* з 5 | поради мамі й колезі |
| 29 | 3.5 | ✅ | Jest mi zimno | `pl-a2-67-jest-mi-zimno` (2026-11-18, уніфіковано 2026-12-07); граматика `pl-preg-04-pierwsze-dni-w-domu`, блоки ①–⑪, ⑬ (давальний: *komu?*, займенники, *jest mi, chce mi się*) | `celownik-osoby`, `celownik-bezosobowe` | *smakuje mi* з 3 | мама хворіє, візит до doktor Nowickiej |
| 30 | 3.6 | ✅ | Powtórka: ludzie i zdrowie | `pl-a2-68-powtorka-ludzie-i-zdrowie` (2026-11-19) | — | теги M3 | прощання з мамою |
| 31 | 3.7 | ✅ | Kontrolna: ludzie i zdrowie | `pl-a2-69-kontrolna-ludzie-i-zdrowie` (2026-11-19) | — | теги M3 | мама вже у Львові |

### M4 · Miasto i podróże (32–40)

| n | cid | Статус | Урок | Джерело | new | rec | Тема |
|---|---|---|---|---|---|---|---|
| 32 | 4.1 | ✅ | Szukam mieszkania! Dom, pokoje i okolica | `pl-a2-mow-05-mieszkanie` (+ версія RU, уніфіковано 2026-12-07) | `przyimki-kierunku` (*gdzie / dokąd*, *obok, nad, w*) | `miejscownik-pelny`, `przymiotnik-przypadki` | житло, район |
| 33 | 4.2 | ✅ | Muszę wysłać paczkę! Poczta, bank i naprawy | `pl-a2-mow-06-uslugi` (уніфіковано 2026-12-07) | `warunkowy-prosby` (ввічливе прохання) | `czas-przeszly`, `przyimki-kierunku` | пошта, банк, сервіс |
| 34 | 4.2a | ✅ | Chcielibyśmy, mógłbyś | `pl-a2-71a-chcielibysmy-moglbys` (2026-12-06); умовний спосіб у всіх особах: *chciałbym … chcieliby*, *mógłbyś / mogłabyś*, *moglibyście*, *mogliby Państwo*; *na twoim miejscu + -łbym*; *by* після особового закінчення | `warunkowy-prosby` (повні форми) | `czas-przeszly`, `pan-pani` | прохання до колег і до готелю перед поїздкою |
| 35 | 4.3 | ✅ | Rezerwacja: ile osób, ile nocy | `pl-a2-72-rezerwacja-ile-osob-ile-nocy` (2026-11-19, уніфіковано 2026-12-07); граматика множини з `pl-preg-05`, `-06`, `-07` (місцевий, орудний, родовий множини) | `mnoga-przypadki` | `liczba-mnoga-mianownik`, `liczebnik-rzeczownik`, `przyimki-kierunku` | готель, квитки, бронювання |
| 36 | 4.3a | ✅ | Dwóch kolegów, dwoje dzieci | `pl-a2-72a-dwoch-kolegow-dwoje-dzieci` (2026-12-06); числівник з людьми: *dwaj / dwóch, trzech, pięciu kolegów*; *dla dziewięciu osób*; збірні *dwoje, troje dzieci*; *oboje rodzice* — розпізнати | `liczebniki-meskoosobowe` | `mnoga-przypadki`, `liczebnik-rzeczownik` | хто їде, скільки дорослих і дітей, кімнати |
| 37 | 4.4 | ✅ | Przyjechał, wyszedł | `pl-a2-73-przyjechal-wyszedl` (2026-11-21, уніфіковано 2026-12-07) | `isc-jechac-przedrostki` | `przyimki-kierunku`, `aspekt-przeszly` | поїзд до Zakopanego |
| 38 | 4.5 | ✅ | Miejsce, które lubię | `pl-a2-74-miejsce-ktore-lubie` (2026-11-21, уніфіковано 2026-12-07) | `ktory-podstawy` | `miejscownik-pelny`, `mnoga-przypadki` | місто, пам'ятки |
| 39 | 4.6 | ✅ | Powtórka: podróże | `pl-a2-75-powtorka-podroze` (2026-11-21) | — | теги M4 | — |
| 40 | 4.7 | ✅ | Kontrolna: podróże | `pl-a2-76-kontrolna-podroze` (2026-11-21) | — | теги M4 | — |

### M5 · Ludzie i opinie (41–49)

| n | cid | Статус | Урок | Джерело | new | rec | Тема |
|---|---|---|---|---|---|---|---|
| 41 | 5.1 | ✅ | Dlaczego? | — | `zdania-zlozone-ze` | `zdania-czasowe` | причини змін на роботі |
| 42 | 5.2 | ✅ | Żeby… | — | `zdania-celu-zeby` | `zdania-zlozone-ze`, `modalne-obowiazek` | прохання про послугу |
| 43 | 5.3 | ✅ | Powiedział, że… | — | `mowa-zalezna-podstawy` | `zdania-zlozone-ze`, `aspekt-przeszly` | переказ розмови з pan Piotrem |
| 44 | 5.4 | ✅ | Ten, tamten, ktoś | — | `zaimki-wskazujace` | `zaimki-osobowe-przypadki`, `ktory-podstawy` | речі й люди в офісі |
| 45 | 5.4a | ✅ | Nikt, nic, nigdy | —; подвійне заперечення *nikt / nic / nigdy / nigdzie / żaden + nie*; відмінки *nikogo, niczego (nic), nikomu, z nikim, o niczym*; *czyj → niczyj* | `przeczenie-nikt-nic` | `zaimki-wskazujace` (*ktoś, coś*), `przeczenie-dopelniacz` | загадка в новому офісі: ніхто нічого не бачив |
| 46 | 5.4b | ✅ | Jak? Szybko, dobrze, ciekawie | — (09.12.2026); утворення прислівників від прикметників: *-o* (*szybki → szybko, tani → tanio*), *-ie* з чергуванням (*ciekawy → ciekawie, dokładny → dokładnie, miły → mile*), *dobry → dobrze, zły → źle*; прикметник чи прислівник (*Kasia jest szybka* / *Kasia pracuje szybko*; *jest mi zimno*); пастка з укр. (*добре* ≠ *dobre*) | `przyslowki` (міграція `0028_grammar_point_przyslowki.sql` застосована 09.12) | `przymiotnik-przypadki`, `zaimki-wskazujace` | новий офіс на Zabłociu: хто як працює (Kasia, Tomek, pani Ewa) — підводить до 43 |
| 47 | 5.5 | ✅ | **Kto starszy, kto lepszy** | — | `stopniowanie`, `porownania` | `przymiotnik-przypadki`, `mnoga-przypadki` | люди, діти, порівняння думок |
| 48 | 5.6 | ✅ | Powtórka: ludzie i opinie | `pl-a2-82-powtorka-ludzie-i-opinie` (2026-12-05) | — | теги M5 | e-mail Олени Тарасові з потяга Гданськ → Краків |
| 49 | 5.7 | ✅ | Kontrolna: ludzie i opinie | `pl-a2-83-kontrolna-ludzie-i-opinie` (2026-12-05) | — | теги M5 | Тарас відповідає Олені: нова робота, у червні — targi в Кракові |

### M6 · Sprawy i egzamin (50–54)

| n | cid | Статус | Урок | Джерело | new | rec | Тема |
|---|---|---|---|---|---|---|---|
| 50 | 6.1 | ✅ | Formalny e-mail | `pl-a2-84-formalny-e-mail` (2026-12-05); Pan / Pani / Państwo у відмінках, nagłówek, *proszę o* + B. | `rejestr-formalny` | `pan-pani`, `warunkowy-prosby` | лист до адміністрації, скарга |
| 51 | 6.2 | ✅ | Najpierw, potem, w końcu | `pl-a2-85-najpierw-potem-w-koncu` (2026-12-05); w końcu / na końcu, też, okazało się | `spojniki-narracyjne` | `zdania-czasowe`, `aspekt-przeszly` | ціла історія |
| 52 | 6.3 | ✅ | Mój rok w Krakowie | `pl-a2-86-moj-rok-w-krakowie` (2026-12-05); інтеграційний, монолог 4 хв | — (integration) | три часи + вид | підсумок року |
| 53 | 6.4 | ✅ | Powtórka generalna | `pl-a2-87-powtorka-generalna` (2026-12-05) | — | усі A2 | Olena допомагає новачку |
| 54 | 6.5 | ✅ | Egzamin A2 (2 × 60 хв) | `pl-a2-88-egzamin-a2` (2026-12-07); тест 33 (A 15 · B 6 · C 6 · D 6) + усне 3 картки + лист; без аудіювання | — | усі A2 | — |

**Разом (15.12.2026):** 54 уроки за номером + 64a додатково: 42 за планом + шість вставних (53a, 58a, 71a, 72a, 80a, 80b) + п'ять вставних 15.12 (52a, 52b, 53b, 53c, 53d). Контакт ≈ 49 год (48 × 60 хв + друге заняття іспиту) + домашка ~0,5 год на урок. Темп 2 уроки на тиждень — ~24 тижні.

## 5. Як переробляти уроки ♻️

1. З уроку-джерела беруться: блоки теорії (таблиці, формули, винятки), піраміда вправ, пастки, ідеї `explanation`.
2. Пишеться заново: Cele, текст Czytanie, словник (тема курсу, не тема джерела), пункти вправ (нові речення — жодної вагітності, пологів, лікарні з джерела, якщо тема уроку інша), комунікаційні задачі, домашка, сторінка TEACHER.
3. Обсяг теорії ріжеться до 5–7 блоків під 60 хв: множина з джерела переходить в урок 72, решта — за розділом «new».
4. Мова глос — мова конкретного учня (українська за замовчуванням).
5. Новий урок отримує свій `lesson_id` `pl-a2-{n}-{slug}` і свої JSON; JSON джерела не змінюються (на них висять спроби інших учнів).

Уроки ✅ не перейменовуються: `lesson_id` і `id` завдань незмінні (на них висять спроби учнів). Зміст — тексти, теорія, нові блоки вправ — уніфікується за §2; нові блоки отримують нові `block_id`, старі пункти можна переписати, але не видаляти їх `id` із JSON без потреби. Порядок курсу — за полем `n` у цій карті (`number:` у шапці сторінки).

## 6. Теги

Канон і мапінг старих тегів — `docs/GRAMMAR_REGISTRY.md` + таблиці `course_grammar_points` і `course_grammar_aliases` у Supabase. Готові уроки ✅ несуть власні теги в JSON (`wolec-niz-od`, `biernik-zamawianie`, `ilosc-dopelniacz`, `zawod-narzednik`, `gdzie-dokad`, `prosba-grzeczna` тощо) — вони **не правляться**, їх розв'язує мапінг. Нові уроки беруть тег лише з канону; перевірка — `python3 scripts/check_tags.py --changed`.

## 7. Can-do

| Модуль | Mówienie | Pisanie | Gramatyka (auto) |
|---|---|---|---|
| M0 | Potrafię opowiedzieć o swoim wolnym czasie i zamówić jedzenie. | Potrafię napisać krótką wiadomość o weekendzie (60 słów). | (вступ) знахідний, родовий кількості |
| M1 | Potrafię przejść rozmowę kwalifikacyjną na proste pytania. | Potrafię napisać CV i list motywacyjny (80 słów). | `dopelniacz-przyimki`, `zaimki-osobowe-przypadki`, `narzednik-pelny`, `przyimki-czasu`, `data-pelna`, `isc-chodzic` |
| M2 | Potrafię opowiedzieć, co się stało i co zrobię. | Potrafię napisać relację z tygodnia (80 słów). | `aspekt-podstawy`, `aspekt-przeszly`, `czas-przyszly-dk`, `zdania-czasowe`, `miejscownik-pelny`, `jesli-przyszly` |
| M3 | Potrafię dać radę i opisać problem zdrowotny. | Potrafię napisać wiadomość z prośbą o radę (90 słów). | `rozkaznik-pelny`, `modalne-obowiazek`, `biernik-osobowy`, `przymiotnik-przypadki`, `celownik-osoby`, `celownik-bezosobowe` |
| M4 | Potrafię zarezerwować nocleg i bilety, zmienić rezerwację i opowiedzieć o podróży. | Potrafię napisać e-mail do hotelu (100 słów). | `przyimki-kierunku`, `liczebniki-meskoosobowe`, `mnoga-przypadki`, `isc-jechac-przedrostki`, `warunkowy-prosby`, `ktory-podstawy` |
| M5 | Potrafię uzasadnić swoje zdanie, porównać i przekazać cudze słowa. | Potrafię napisać wiadomość z prośbą i uzasadnieniem (100 słów). | `zdania-zlozone-ze`, `zdania-celu-zeby`, `mowa-zalezna-podstawy`, `zaimki-wskazujace`, `stopniowanie`, `porownania`, `przeczenie-nikt-nic` |
| M6 | Potrafię mówić 4 minuty o minionym roku. | Potrafię napisać formalny e-mail (120 słów). | `rejestr-formalny`, `spojniki-narracyjne` + powtórka |

## 8. Черга виробництва

**Прогалини граматики A2 (план 09.12.2026, звірка з офіційним переліком граматики державного іспиту A2 і з `/grammar`):**
1. ✅ (09.12.2026) **80b** «Jak? Szybko, dobrze, ciekawie» — новий вставний урок (рядок у M5): регулярного утворення прислівників на A2 немає; в 81 є лише ступені *dobrze → lepiej*.
2. ✅ (09.12.2026) **84 Formalny e-mail** — нова порція «Wołacz»: *Panie Piotrze, Pani Agnieszko, Kasiu, Tomku, mamo, Państwo* (тепер кличний — лише рядок таблиці Pan / Pani; тег `wolacz` не має пояснення ніде на сайті) + ≥ 2 embed, `grammar_point: wolacz`.
3. ✅ (09.12.2026) **72 Rezerwacja** — блок у порції 1 «Ile? 1 · 2–4 · 5+»: *jeden / jedna / jedno* у відмінках (*jednego pokoju, jedną noc, z jednym kolegą, w jednym pokoju*), тег `liczebnik-rzeczownik`.
4. ✅ (09.12.2026) **87 Powtórka generalna** — по блоку на вставні 58a (`jesli-przyszly`), 72a (`liczebniki-meskoosobowe`), 80a (`przeczenie-nikt-nic`), 80b (`przyslowki`): зараз ці теми живуть лише у своєму уроці й в 88.
Нові блоки — нові `block_id`, старі не чіпати (§5). Після кожного — `build_grammar_handbook.py`.

Поточна черга (фази аудиту 06.12.2026) — у `docs/STATE.md` §2. Коротко: (1) ✅ сюжет і дати в текстах; (2) вставні 53a, 58a, 71a, 72a, 80a + сторінки 55–59 + 88; (3) уніфікація готових уроків за §2 по 2–3 за сесію, у порядку `n`.

Перед кожним уроком: розписати його поля `core`, `chunks`, `traps`, `comm`, `write` у цій карті (формат — `CURRICULUM_A0-A1.md` §4).

## 10. Ризики й відкриті питання

1. **Годин мало.** 42 год контакту — це на третину менше за скелет (63) і помітно менше за звичні орієнтири для A2. Для україномовних це, ймовірно, реально, але лише з домашкою щоразу. Якщо учень не робить ДЗ — розтягувати модуль, а не тиснути темп.
2. **Вид дієслова (56–58)** — найважче місце. Три уроки підряд з одного джерела: стежити, щоб вправи не повторювались із `pl-preg-02`.
3. **M3 щільний:** 6 нових тегів за 5 уроків (67 несе два). Якщо 64 не закріпиться — перенести `przymiotnik-przypadki` у M4.
4. **Сюжетні шви** закрито 06.12.2026: тексти `mow` переписані під канон §3. Нові тексти звіряти з таблицею хронології.
5. **Різна мова учнів.** Пастки й глоси — під мову конкретного учня (UA або RU, як `05 · Szukam mieszkania · RU`).
6. **Окремого діагностичного уроку немає** — вхід через тест poziomujący. Якщо учень приходить без тесту, перше заняття 47 дає 5 хв діагностичної розмови.
7. **Реєстр тегів.** Теги A2 і мапінг старих тегів треба внести в `grammar_points`, інакше Supabase не рахуватиме mastery.
8. `CURRICULUM_MASTER_A0-B2.md` ще описує A2 як «скелет v0.1, 90 хв» — за правилом пріоритету перемагає ця карта; master варто оновити.
9. **Майбутній доконаний (58) у M1 не вживається.** Тексти й вправи 49–55 обходяться *będę + інф.*, *chcę / mogę + інф.* і теперішнім часом; не вводити *podpiszę, wezmę* раніше за 58.
