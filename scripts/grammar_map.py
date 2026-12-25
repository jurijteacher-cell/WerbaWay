#!/usr/bin/env python3
"""Карта «граматика → вправи на сайті».

Проходить усі сторінки лекцій (src/content/pages/*.md), бере кожне вікно вправи
(/embed/<lesson>/<kind>[?blocks=…]) типу grammar / grammar-board / hw / exam,
відкриває JSON і для кожного блоку визначає теги grammar_point (канонізовані
через docs/grammar-registry.json → aliases).

  python3 scripts/grammar_map.py            # пише docs/GRAMMAR_EXERCISE_MAP.md
"""
import collections
import glob
import json
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
QP = os.path.join(ROOT, "src/content/queue-published")
PAGES = os.path.join(ROOT, "src/content/pages")
OUT = os.path.join(ROOT, "docs/GRAMMAR_EXERCISE_MAP.md")
KINDS = ("grammar", "grammar-board", "hw", "exam")
EMBED_RE = re.compile(r"/embed/([a-z0-9-]+)/([a-z-]+)(?:\?blocks=([a-z0-9,\-]+))?")
LEVEL_ORDER = {"A0": 0, "A1": 1, "A2": 2, "B1": 3, "B2": 4, "C1": 5}

reg = json.load(open(os.path.join(ROOT, "docs/grammar-registry.json")))
POINTS, ALIASES, SERVICE = reg["points"], reg["aliases"], set(reg["service"])


def canon(t):
    return ALIASES.get(t, t)


def expand(spec):
    out = []
    for part in spec.split(","):
        m = re.fullmatch(r"([a-z]+)(\d+)-(?:[a-z]+)?(\d+)", part)
        if m:
            out += [f"{m.group(1)}{i}" for i in range(int(m.group(2)), int(m.group(3)) + 1)]
        elif part:
            out.append(part)
    return out


def tags_of(o, acc):
    if isinstance(o, dict):
        g = o.get("grammar_point")
        for t in ([g] if isinstance(g, str) else g if isinstance(g, list) else []):
            acc[canon(t)] += 1
        for v in o.values():
            tags_of(v, acc)
    elif isinstance(o, list):
        for v in o:
            tags_of(v, acc)
    return acc


def front(text):
    m = re.match(r"---\n(.*?)\n---", text, re.S)
    meta = {}
    if m:
        for line in m.group(1).splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                meta[k.strip()] = v.strip()
    return meta


def fmt_tags(c):
    real = [t for t, _ in c.most_common() if t not in SERVICE]
    return ", ".join(f"`{t}`" for t in real) or "—"


pages = []
for f in glob.glob(os.path.join(PAGES, "*.md")):
    text = open(f, encoding="utf-8").read()
    meta = front(text)
    if meta.get("personal") == "true":  # особиста лекція одного учня — не курс
        continue
    slug = os.path.basename(f)[:-3]
    try:
        num = float(meta.get("number", "999"))
    except ValueError:
        num = 999
    pages.append((meta.get("module", "?"), LEVEL_ORDER.get(meta.get("level", ""), 9), num, slug, meta, text))
pages.sort(key=lambda p: (p[0], p[1], p[2], p[3]))

by_tag = collections.defaultdict(lambda: collections.defaultdict(list))
lines_lessons = []
missing = []
n_windows = 0
for module, _, num, slug, meta, text in pages:
    section = ""
    entries = []
    for line in text.splitlines():
        if line.startswith("## ") or line.startswith("### "):
            if line.startswith("## "):
                section = line[3:].strip()
            continue
        for m in EMBED_RE.finditer(line):
            lesson, kind, spec = m.groups()
            if kind not in KINDS:
                continue
            path = os.path.join(QP, f"{lesson}-{kind}.json")
            if not os.path.exists(path):
                missing.append(f"{slug}: {lesson}/{kind}")
                continue
            d = json.load(open(path, encoding="utf-8"))
            n_windows += 1
            want = expand(spec) if spec else None
            embed = f"{lesson}/{kind}" + (f"?blocks={spec}" if spec else "")
            blocks = d.get("blocks") if isinstance(d.get("blocks"), list) else None
            parts = []
            if blocks:
                for b in blocks:
                    if want and b.get("block_id") not in want:
                        continue
                    c = tags_of(b, collections.Counter())
                    title = (b.get("title") or "").strip()
                    parts.append((b.get("block_id", "?"), b.get("exercise_type", ""), title, c, len(b.get("items", []) or [])))
            else:
                c = tags_of(d, collections.Counter())
                parts.append(("—", d.get("exercise_type", kind), (d.get("title") or "").strip(), c, 0))
            entries.append((section, embed, parts))
            for bid, et, title, c, n in parts:
                if c and all(t in SERVICE for t in c):
                    continue  # лексика / читання — не граматика
                real = [t for t in c if t not in SERVICE] or [f"(без тегу) {section[:50]}"]
                for t in real:
                    by_tag[t][slug].append(f"{bid}" if kind == "grammar" else f"{kind}:{bid}")
    if entries:
        lines_lessons.append(f"### {slug} — {meta.get('title', '')} ({meta.get('level', '?')}, №{meta.get('number', '?')})")
        for section, embed, parts in entries:
            bits = []
            for bid, et, title, c, n in parts:
                if c and all(t in SERVICE for t in c):
                    continue
                bits.append(f"{bid} «{title[:45]}» → {fmt_tags(c)}")
            if bits:
                lines_lessons.append(f"- `{embed}` (§{section[:50]}): " + " · ".join(bits))
        lines_lessons.append("")


def tag_label(t):
    p = POINTS.get(t)
    return f"{p.get('uk', '')} · {p.get('level') or '—'}" if p else "поза реєстром"


def tag_sort(t):
    p = POINTS.get(t) or {}
    return (LEVEL_ORDER.get(p.get("level") or "", 9), t)


out = [
    "# Карта граматики: тема → конкретні вправи на сайті",
    "",
    "Згенеровано `python3 scripts/grammar_map.py` (не правити вручну, перегенерувати після нових лекцій).",
    f"Сторінок лекцій: {len(pages)} · вікон вправ (grammar / grammar-board / hw / exam): {n_windows} · тем: {len(by_tag)}.",
    "Теги канонізовані через `docs/grammar-registry.json`. Розділ 1: лекція → блоки (gN — вікно grammar, hw:/exam:/grammar-board: — інші вікна). Розділ 2: кожне вікно embed з назвами блоків.",
    "Службові теги (slownictwo, kalki-*, czytanie…) не показано.",
    "",
    "## 1. За граматичною темою",
    "",
]
for t in sorted(by_tag, key=tag_sort):
    les = by_tag[t]
    nb = sum(len(v) for v in les.values())
    if t.startswith("(без тегу)"):
        continue
    out.append(f"### `{t}` — {tag_label(t)} — {nb} блоків у {len(les)} лекціях")
    out += [f"- {sl}: {', '.join(v)}" for sl, v in les.items()]
    out.append("")
untagged = {t: v for t, v in by_tag.items() if t.startswith("(без тегу)")}
if untagged:
    out += ["### Без тегу grammar_point (тема — за розділом сторінки)", ""]
    for t, les in sorted(untagged.items()):
        for sl, v in les.items():
            out.append(f"- {sl} · {t[11:]}: {', '.join(v)}")
    out.append("")
out += ["## 2. За лекціями: вікно embed (§розділ сторінки) → блок «назва» → теги", ""] + lines_lessons
if missing:
    out += ["## 3. Вікна без JSON", ""] + [f"- {m}" for m in missing]
open(OUT, "w", encoding="utf-8").write("\n".join(out) + "\n")
print(f"{OUT}: {len(pages)} pages, {n_windows} windows, {len(by_tag)} tags, missing {len(missing)}")
