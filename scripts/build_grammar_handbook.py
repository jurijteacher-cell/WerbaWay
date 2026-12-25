#!/usr/bin/env python3
"""Граматичний довідник для учнів: src/content/grammar/handbook.json.

Бере всі сторінки лекцій (src/content/pages/*.md) і вправи (src/content/queue-published/*.json):
- теорія теми = підрозділи «###» розділів «Gramatyka …», де вправи мають цей grammar_point;
- tablica = вікна grammar-board у таких розділах;
- вправи = блоки вікон grammar / exam з цим тегом (лише ті, що стоять на сторінці).
Теги канонізуються через docs/grammar-registry.json; групи й порядок тем — src/content/grammar/topics.json.

  python3 scripts/build_grammar_handbook.py      # після кожної нової лекції
"""
import collections
import glob
import json
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
QP = os.path.join(ROOT, "src/content/queue-published")
PAGES = os.path.join(ROOT, "src/content/pages")
OUT = os.path.join(ROOT, "src/content/grammar/handbook.json")
TOPICS = os.path.join(ROOT, "src/content/grammar/topics.json")
LEVELS = ["A0", "A1", "A2", "B1", "B2"]
LEVEL_RANK = {l: i for i, l in enumerate(LEVELS)}
EMBED_RE = re.compile(r'<embed\s+source="([^"]+)"\s*>([\s\S]*?)</embed>')
SRC_RE = re.compile(r"/embed/([a-z0-9-]+)/([a-z-]+)(?:\?blocks=([A-Za-z0-9,\-]+))?")
GRAMMAR_SEC = re.compile(r"gramat|grammar|граматик|граммат|ściąg", re.I)
MIN_TEXT = 120  # підрозділ без пояснення (лише вікна вправ) — не теорія

reg = json.load(open(os.path.join(ROOT, "docs/grammar-registry.json"), encoding="utf-8"))
POINTS, ALIASES, SERVICE = reg["points"], reg["aliases"], set(reg["service"])
topics_cfg = json.load(open(TOPICS, encoding="utf-8"))


def canon(t):
    return ALIASES.get(t, t)


def expand(spec):
    out = []
    for part in spec.split(","):
        m = re.fullmatch(r"([a-zA-Z]+)(\d+)-(?:[a-zA-Z]+)?(\d+)", part)
        if m:
            out += [f"{m.group(1)}{i}" for i in range(int(m.group(2)), int(m.group(3)) + 1)]
        elif part:
            out.append(part)
    return out


def tags_of(o, acc):
    if isinstance(o, dict):
        g = o.get("grammar_point")
        for t in ([g] if isinstance(g, str) else g if isinstance(g, list) else []):
            t = canon(t)
            if t not in SERVICE and t in POINTS:
                acc[t] += 1
        for v in o.values():
            tags_of(v, acc)
    elif isinstance(o, list):
        for v in o:
            tags_of(v, acc)
    return acc


_json_cache = {}


def load_ex(lesson, kind):
    key = (lesson, kind)
    if key not in _json_cache:
        p = os.path.join(QP, f"{lesson}-{kind}.json")
        _json_cache[key] = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else None
    return _json_cache[key]


def front(raw):
    m = re.match(r"---\n([\s\S]*?)\n---\n?", raw)
    meta = {}
    if not m:
        return meta, raw
    for line in m.group(1).split("\n"):
        if ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip()] = v.strip()
    return meta, raw[m.end():]


def plain_len(md):
    t = EMBED_RE.sub("", md)
    t = re.sub(r"<video[\s\S]*?</video>", "", t)
    t = re.sub(r"<[^>]+>|[#*|>`_\-:]", " ", t)
    return len(re.sub(r"\s+", " ", t).strip())


def top_tags(counter):
    if not counter:
        return []
    total = sum(counter.values())
    best = counter.most_common(1)[0][0]
    return [t for t, n in counter.most_common() if n / total >= 0.25 or t == best]


theory = collections.defaultdict(list)     # tag -> [(rank, {page,h2,h3,title})]
boards = collections.defaultdict(list)     # tag -> [(rank, {page,src,title})]
exercises = collections.defaultdict(dict)  # tag -> {(page, lesson, kind): {...}}
page_rank = {}
page_info = {}
page_h2s = {}  # slug -> [(label, [h3 labels])] — для theory_extra

for f in sorted(glob.glob(os.path.join(PAGES, "*.md"))):
    slug = os.path.basename(f)[:-3]
    raw = open(f, encoding="utf-8").read()
    meta, body = front(raw)
    if meta.get("personal") == "true":  # особиста лекція одного учня — не довідник
        continue
    level = meta.get("level", "")
    try:
        num = float(meta.get("number") or 9999)
    except ValueError:
        num = 9999
    rank = (LEVEL_RANK.get(level, 9), num, slug)
    page_rank[slug] = rank
    page_info[slug] = {"title": meta.get("title", slug), "level": level or None, "gloss": meta.get("glossLang") or "uk"}

    # розбиття тіла на «## » і «### » за рядками — так само рахує src/lib/grammar.ts
    h2s = []  # [{label, h3s:[{label, lines}], intro:[lines]}]
    cur = None
    for line in body.split("\n"):
        if line.startswith("## "):
            cur = {"label": line[3:].strip(), "intro": [], "h3s": []}
            h2s.append(cur)
            continue
        if cur is None:
            continue
        if line.startswith("### "):
            cur["h3s"].append({"label": line[4:].strip(), "lines": [line]})
        elif cur["h3s"]:
            cur["h3s"][-1]["lines"].append(line)
        else:
            cur["intro"].append(line)

    page_h2s[slug] = [(s["label"], [h["label"] for h in s["h3s"]]) for s in h2s]
    for i2, sec in enumerate(h2s):
        is_gram = bool(GRAMMAR_SEC.search(sec["label"]))
        units = [(-1, sec["label"], "\n".join(sec["intro"]))] + [
            (i3, h["label"], "\n".join(h["lines"])) for i3, h in enumerate(sec["h3s"])
        ]
        sec_tags = collections.Counter()
        unit_tags = []
        unit_boards = []
        for i3, label, md in units:
            c = collections.Counter()
            bl = []
            for m in EMBED_RE.finditer(md):
                sm = SRC_RE.search(m.group(1))
                if not sm:
                    continue
                lesson, kind, spec = sm.groups()
                if kind == "grammar-board":
                    bl.append({"page": slug, "src": f"/embed/{lesson}/grammar-board", "title": m.group(2).strip()})
                    continue
                if kind not in ("grammar", "exam"):
                    continue
                d = load_ex(lesson, kind)
                if not d or not isinstance(d.get("blocks"), list):
                    continue
                want = set(expand(spec)) if spec else None
                for b in d["blocks"]:
                    bid = b.get("block_id")
                    if not bid or (want and bid not in want):
                        continue
                    bt = tags_of(b, collections.Counter())
                    c.update(bt)
                    for t in bt:
                        e = exercises[t].setdefault(
                            (slug, lesson, kind), {"page": slug, "lesson": lesson, "kind": kind, "blocks": [], "titles": []}
                        )
                        if bid not in e["blocks"]:
                            e["blocks"].append(bid)
                            e["titles"].append((b.get("title") or "").strip())
            sec_tags.update(c)
            unit_tags.append((i3, label, md, c))
            unit_boards.append(bl)
        if not is_gram:
            continue
        sec_top = top_tags(sec_tags)
        whole = not sec["h3s"]
        for (i3, label, md, c), bl in zip(unit_tags, unit_boards):
            tags = top_tags(c) or sec_top
            for b in bl:
                for t in tags:
                    boards[t].append((rank, b))
            if plain_len(md) < MIN_TEXT:
                continue
            ref = {"page": slug, "h2": i2, "h3": None if whole else i3}
            for t in tags:
                theory[t].append((rank, ref))

# ручні прив'язки теорії (topics.json → theory_extra)
for tag, refs in topics_cfg.get("theory_extra", {}).items():
    if tag.startswith("_"):
        continue
    for r in refs:
        secs = page_h2s.get(r["page"])
        if secs is None:
            raise SystemExit(f"theory_extra {tag}: немає сторінки {r['page']}")
        i2 = next((i for i, (l, _) in enumerate(secs) if r["h2"] in l), None)
        if i2 is None:
            raise SystemExit(f"theory_extra {tag}: у {r['page']} немає розділу «{r['h2']}»")
        i3 = None
        if r.get("h3"):
            i3 = next((i for i, l in enumerate(secs[i2][1]) if r["h3"] in l), None)
            if i3 is None:
                raise SystemExit(f"theory_extra {tag}: у {r['page']} / {r['h2']} немає «{r['h3']}»")
        ref = {"page": r["page"], "h2": i2, "h3": i3}
        if ref not in [x for _, x in theory[tag]]:
            theory[tag].append((page_rank[r["page"]], ref))

# порядок і групи тем
group_of = {}
for g in topics_cfg["groups"]:
    for t in g["tags"]:
        group_of[t] = g["id"]
missing_group = [t for t, p in POINTS.items() if p.get("level") and t not in group_of]
if missing_group:
    raise SystemExit(f"Теми без групи в {TOPICS}: {', '.join(missing_group)}")

out_topics = []
for tag, p in POINTS.items():
    if not p.get("level") or tag in topics_cfg.get("hidden", []):
        continue
    th = [r for _, r in sorted(theory.get(tag, []), key=lambda x: x[0])]
    bo, seen = [], set()
    for _, b in sorted(boards.get(tag, []), key=lambda x: x[0]):
        if b["src"] not in seen:
            seen.add(b["src"])
            bo.append(b)
    ex = sorted(exercises.get(tag, {}).values(), key=lambda e: (page_rank[e["page"]], e["kind"] != "grammar"))
    if not (th or bo or ex):
        continue
    names = topics_cfg["names"].get(tag, {})
    out_topics.append(
        {
            "tag": tag,
            "level": p["level"],
            "group": group_of[tag],
            "pl": p["pl"],
            "uk": p["uk"],
            "ru": names.get("ru", p["uk"]),
            "en": names.get("en", p["uk"]),
            "theory": th,
            "boards": bo,
            "exercises": ex,
        }
    )

os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(
    {
        "levels": LEVELS,
        "groups": [{k: g[k] for k in ("id", "names")} for g in topics_cfg["groups"]],
        "pages": {s: page_info[s] for s in sorted({r["page"] for t in out_topics for r in t["theory"] + t["boards"] + t["exercises"]})},
        "topics": out_topics,
    },
    open(OUT, "w", encoding="utf-8"),
    ensure_ascii=False,
    separators=(",", ":"),
)
no_theory = [t["tag"] for t in out_topics if not t["theory"] and not t["boards"]]
no_ex = [t["tag"] for t in out_topics if not t["exercises"]]
print(f"{OUT}: {len(out_topics)} тем; без теорії: {len(no_theory)}; без вправ: {len(no_ex)}")
if no_theory:
    print("  без теорії:", ", ".join(no_theory))
if no_ex:
    print("  без вправ:", ", ".join(no_ex))
