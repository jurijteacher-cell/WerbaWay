#!/usr/bin/env python3
"""
Збирає все для пробного державного B2 (docs/B2_PLAYBOOK.md).

  python3 scripts/build_b2_exam.py pl-b2-probny-03 --no-audio  # без слухання (записів ще немає)
  python3 scripts/build_b2_exam.py pl-b2-probny-03             # повний іспит (записи готові)
  python3 scripts/build_b2_exam.py pl-b2-probny-03 --check     # лише перевірка формату

Вхід:  scripts/b2/{id}.exam.json                     увесь іспит зі слуханням: завдання, ключі, explain, транскрипти
       scripts/b2/{id}.oral.json                     усна частина (3 zestawy), номер, обкладинка, пастки
       scripts/mock_audio/{id}.voices.json           голоси й паузи
Вихід: src/content/queue-published/{id}-mock.json    іспит для сайту (з --no-audio — без секції слухання)
       src/content/audio/{id}.json                   сценарій, з якого сайт сам озвучує 5 mp3
       src/content/pages/{id}.md                     сторінка учня
       src/content/teacher-pages/{id}.md             ключ, письмо, усна, транскрипти
       src/content/i18n/pages/{id}.{ru,pl,en}.json   назва курсу
       content-queue/_manifest.json                  запис уроку
Мережі не потребує; озвучення не запускає (це робить сайт).
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_b1_exam import ROMAN, answer_row  # noqa: E402
from build_telc_exam import SITE, callout, dump, entries, read, tasks_of, write  # noqa: E402
from build_telc_exam import manifest as _manifest  # noqa: E402
from exam_audio_plan import AFTER_LEKTOR, LINE_GAP, MODEL, plan_task  # noqa: E402

# id: (кількість пунктів, бали за пункт)
EXPECTED = {"rs1": (8, 1), "rs2": (8, 1), "rs3": (8, 1), "rs4": (8, 1), "rs5": (8, 1),
            "rt1": (5, 1), "rt2": (10, 1), "rt3": (10, 1), "rt4": (10, 1), "rt5": (10, .5),
            "pg1": (10, .5), "pg2": (10, .5), "pg3": (10, .5), "pg4": (10, .5), "pg5": (10, .5),
            "pg6": (10, .5), "pg7": (10, .5), "pg8": (5, 1)}
NAMES = {"rs": "Słuchanie", "rt": "Czytanie", "pg": "Gramatyka"}
MODULE_TITLE = {"uk": "Державний іспит B2", "ru": "Государственный экзамен B2", "pl": "Egzamin państwowy B2", "en": "State exam B2"}
MODULE_KEY = "97efa37665b4"  # unitKey("Державний іспит B2") — src/i18n/segment.mjs


def validate(lid, exam):
    errs, ts = [], tasks_of(exam)
    if exam.get("lesson_id") != lid:
        errs.append("lesson_id у JSON не збігається з id")
    if exam.get("level") != "B2" or exam.get("pass_ratio") != 0.6:
        errs.append("level має бути B2, pass_ratio — 0.6")
    for sec in NAMES:
        total = sum(len(entries(ts[t])) * ts[t]["points_per_item"] for t in EXPECTED if t.startswith(sec) and t in ts)
        if total != 40:
            errs.append(f"{sec}: {total} p. замість 40")
    for tid, (n, pts) in EXPECTED.items():
        t = ts.get(tid)
        if not t:
            errs.append(f"немає завдання {tid}")
            continue
        es = entries(t) or []
        if len(es) != n or t.get("points_per_item") != pts:
            errs.append(f"{tid}: {len(es)} пунктів × {t.get('points_per_item')} замість {n} × {pts}")
        if not t.get("example"):
            errs.append(f"{tid}: немає example")
        errs += [f"{tid}/{e.get('id')}: немає explain" for e in es if not e.get("explain")]
        if tid.startswith("rs"):
            a = t.get("audio") or {}
            if a.get("src") != f"/audio/{lid}/b2-sluchanie-{tid[2]}.mp3" or a.get("max_plays") != 2:
                errs.append(f"{tid}: audio.src / max_plays має бути 2")
            if not t.get("transcript"):
                errs.append(f"{tid}: немає transcript")
            elif re.search(r"\d", t["transcript"].replace("poziom B2", "")):
                errs.append(f"{tid}: цифри в транскрипті — пиши словами (так їх читає голос)")
    for tid, bank in (("rt2", "bank"), ("rt3", "right")):
        t = ts.get(tid)
        if t and sorted([e["answer"] for e in entries(t)] + [t["example"]["answer"]]) != sorted(b["key"] for b in t[bank]):
            errs.append(f"{tid}: 10 відповідей + приклад = рівно A–K, кожна літера раз")
    t = ts.get("pg2")
    if t:
        used = [e["answer"] for e in entries(t)] + [t["example"]["answer"]]
        if len(set(used)) != 11 or not set(used) <= set(t["bank_words"]) or len(set(t["bank_words"])) != 13:
            errs.append("pg2: 13 слів у рамці = 10 відповідей + приклад + 2 зайві, без повторів")
    if "rt4" in ts and ts["rt4"].get("tf_labels") != ["TAK", "NIE", "BI"]:
        errs.append("rt4: tf_labels TAK / NIE / BI")
    for e in entries(ts["rs5"]) if "rs5" in ts else []:
        if not e.get("keys"):
            errs.append(f"{e['id']}: немає keys (корені, за якими зараховуємо)")
    ch = (ts.get("pi1") or {}).get("choices", [])
    if len(ch) != 3 or any(len(c["parts"]) != 2 or sum(p["words"] for p in c["parts"]) != 300 for c in ch):
        errs.append("pi1: три zestawy по два тексти, разом 300 слів у кожному")
    return errs


def audio_script(lid, exam, voices):
    cast, files, used = voices["cast"], {}, {}
    for n in range(1, 6):
        cfg = voices["tasks"][f"rs{n}"]
        lines = []
        for bi, block in enumerate(plan_task(tasks_of(exam)[f"rs{n}"], cfg, cast)):
            prev = None
            for li, (speaker, code, _vid, text) in enumerate(block):
                line = {"who": code, "text": text}
                if lines:
                    if li == 0:
                        line["gap"] = cfg.get("gaps", {}).get(str(bi), cfg.get("block_gap", 1.5))
                    else:
                        line["gap"] = AFTER_LEKTOR if prev == "Lektor" else LINE_GAP
                prev = speaker
                used[code] = cast[code]
                lines.append(line)
        files[f"{lid}/b2-sluchanie-{n}.mp3"] = {"lines": lines}
    return {"lesson_id": lid, "model": voices.get("model", MODEL), "language": "pl", "voices": used, "files": files}


def published(exam, audio):
    """Без записів секцію слухання не публікуємо (CLAUDE.md, правило 6)."""
    if audio:
        return exam
    out = {**exam, "sections": [s for s in exam["sections"] if s["id"] != "rs"]}
    out["subtitle"] = "Czytanie, gramatyka, pisanie"
    out["rules"] = [r for r in exam["rules"] if not r.startswith("Słuchanie")]
    return out


def frontmatter(o, title, icon, extra=""):
    return (f"---\n{extra}title: {title}\nicon: {icon}\nlevel: B2\nnumber: {o['number']}\nmodule: pl-b2-cert\n"
            f"moduleTitle: {MODULE_TITLE['uk']}\ncover: {o['cover']}\n---\n")


def student_page(lid, o, audio):
    what = "słuchanie, czytanie, gramatyka i pisanie" if audio else "czytanie, gramatyka i pisanie"
    intro = callout("yellow", "🎯", f"<b>Egzamin próbny B2</b> w formacie egzaminu państwowego: {what}. Zaloguj się na konto "
                    "Werba Way — wynik zapisze się na Twoim koncie. Wynik testu i poprawne odpowiedzi zobaczysz od razu, "
                    "teksty dostaną orientacyjną ocenę AI.")
    facts = (("- <b>Rozumienie ze słuchu</b> — 5 zadań, 40 p., 40 minut, każde nagranie dwa razy\n" if audio else "")
             + "- <b>Rozumienie tekstów pisanych</b> — 5 zadań, 40 p., 60 minut\n"
             "- <b>Poprawność gramatyczna</b> — 8 zadań, 40 p., 60 minut\n"
             "- <b>Pisanie</b> — 2 teksty z jednego zestawu (razem 300 słów), 40 p., 90 minut\n"
             "- Próg: co najmniej <b>60% w każdej części</b>\n"
             + ("- Słuchawki, ciche miejsce, bez słownika i tłumacza\n" if audio else "- Ciche miejsce, bez słownika i tłumacza\n"))

    def emb(part, label):
        return f'<embed source="{SITE}/{lid}/mock-exam?part={part}">\n\t{label}\n</embed>\n'

    parts = [intro + "\n" + facts, emb("start", "Zasady i start")]
    for head, part, label in (("🎧 Słuchanie", "rs", "Rozumienie ze słuchu"), ("📖 Czytanie", "rt", "Rozumienie tekstów pisanych"),
                              ("🧩 Gramatyka", "pg", "Poprawność gramatyczna"), ("✍️ Pisanie", "pi", "Wypowiedź pisemna"),
                              ("🏁 Wynik", "wynik", "Podsumowanie i wynik")):
        if part != "rs" or audio:
            parts.append(f"## {head}\n\n" + emb(part, label))
    oral = [callout("blue", "⏱️", "Losujesz jeden zestaw. Masz <b>5 minut</b> na przygotowanie, potem mówisz ok. "
                    "<b>10 minut</b>: opis i porównanie zdjęć (7 p.), komentarz do tekstu (6 p.), monolog (7 p.). "
                    "Za język można dostać jeszcze 20 p.")]
    for i, s in enumerate(o["sets"]):
        photos = "\n\n".join(f"![{p['alt']}. Fot. {p['credit']}]({p['url']})" for p in s["photos"])
        oral.append(f"### Zestaw {ROMAN[i]}\n\n{photos}\n\n1. <b>Zdjęcia.</b> {s['photo_q']}\n1. <b>Tekst.</b> {s['text_q']}\n"
                    f"1. <b>Monolog.</b> {s['monolog']}\n\n" + callout("gray", "📄", s["text"]))
    parts.append("## 🗣️ Egzamin ustny\n\n" + "\n".join(oral))
    return frontmatter(o, f"Egzamin próbny B2 — {o['number']}", "📝") + "\n" + "\n---\n\n".join(parts)


def teacher_page(lid, exam, o, audio):
    n, ts = o["number"], tasks_of(exam)
    rows = ["| Zadanie | Odpowiedzi |", "| --- | --- |"]
    for tid, (_, pts) in EXPECTED.items():
        rows.append(f"| {NAMES[tid[:2]]} {tid[2]}{' (0,5 p.)' if pts == .5 else ''} | {answer_row(ts[tid]).replace(', zbędny: )', ')')} |")
    traps = "\n".join(f"- {x}" for x in o["traps"])
    follow = "\n".join(f"- <b>Zestaw {ROMAN[i]}</b>: {s['follow']}" for i, s in enumerate(o["sets"]))
    transcripts = []
    for k in range(1, 6):
        body = "<br><br>".join(
            "<br>".join(re.sub(r"^([^:]{1,40}):", r"<b>\1:</b>", line) for line in block.split("\n"))
            for block in ts[f"rs{k}"]["transcript"].split("\n\n"))
        transcripts.append(f"### Zadanie {k}\n\n" + callout("yellow", "🎙️", body))
    credits = "; ".join(p["credit"] for s in o["sets"] for p in s["photos"])
    status = "" if audio else "Слухання ще не озвучене, тому в учня цієї частини поки немає. "
    out = [
        callout("red", "🔒", f'<b>Для викладача.</b> Ключ, письмо, усна частина й транскрипти. Спроби учнів: /teacher/exams. '
                f'Сторінка учня: <a href="/learn/{lid}">Egzamin próbny B2 — {n}</a>'),
        "## 🔑 Ключ (120 p. + письмо 40 p.)\n\n" + "\n".join(rows) + "\n\nПрохідний поріг — 60% у кожній частині (24 з 40). "
        "Słuchanie 5 і Gramatyka 8: якщо відповідь не збіглася зі списком — «do sprawdzenia» і 0 p., перевірте вручну.\n",
        "## 🪤 Пастки\n\n" + traps + "\n",
        "## ✍️ Письмо\n\n" + o["writing_notes"] + "\n\nОцінює AI (орієнтовно, `docs/MOCK_EXAM_SPEC.md`): кожен текст 20 p. — "
        "виконання завдання 5 (з них 1 за довжину ±10%, рахує код), мовні засоби 8, правильність 7.\n",
        "## 🗣️ Усна частина — додаткові питання\n\n" + follow + "\n- Бали: фото 7, коментар до тексту 6, монолог 7, мова 20 "
        "(лексика, граматика, вимова, плинність).\n",
        f"## 🎧 Транскрипти\n\n{status}Кожен запис учень вмикає двічі. Голоси — `scripts/mock_audio/{lid}.voices.json`.\n\n"
        + "\n".join(transcripts),
        f"## 📌 Факти\n\nУсі люди, установи й події в аудіо та репортажах вигадані. Фото усної частини: {credits}.\n",
    ]
    return frontmatter(o, f"Egzamin próbny B2 — {n}", "🔑", extra=f"teacherOf: {lid}\n") + "\n" + "\n".join(out)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 1:
        sys.exit(__doc__)
    lid, audio = args[0], "--no-audio" not in sys.argv
    exam = read("scripts", "b2", f"{lid}.exam.json")
    errs = validate(lid, exam)
    if errs:
        sys.exit("\n".join("ERR " + e for e in errs))
    script = audio_script(lid, exam, read("scripts", "mock_audio", f"{lid}.voices.json"))
    chars = [sum(len(x["text"]) for x in v["lines"]) for v in script["files"].values()]
    if max(chars) > 8000:
        sys.exit("ERR аудіофайл понад 8000 знаків (ліміт сайту)")
    print(f"✓ формат державного B2 40+40+40; озвучення ≈ {sum(chars)} знаків")
    if "--check" in sys.argv:
        return
    o = read("scripts", "b2", f"{lid}.oral.json")
    write(f"src/content/queue-published/{lid}-mock.json", dump(published(exam, audio)))
    write(f"src/content/audio/{lid}.json", dump(script))
    write(f"src/content/pages/{lid}.md", student_page(lid, o, audio))
    write(f"src/content/teacher-pages/{lid}.md", teacher_page(lid, exam, o, audio))
    for loc in ("ru", "pl", "en"):
        write(f"src/content/i18n/pages/{lid}.{loc}.json", dump({MODULE_KEY: MODULE_TITLE[loc]}))
    _manifest(lid, o, {"module": "pl-b2-cert", "level": "B2", "title": f"Egzamin próbny B2 — {o['number']}",
                       "template": "mock-exam B2 państwowy",
                       "audio": {"status": f"generuje strona: src/content/audio/{lid}.json", "max_plays": 2}})


if __name__ == "__main__":
    main()
