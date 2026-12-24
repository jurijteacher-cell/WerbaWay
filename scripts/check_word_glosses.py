#!/usr/bin/env python3
"""Слова без перекладу кирилицею (уроки для англомовних) мають мати рядок у src/content/i18n/words.json,
інакше українець у «Словах» (картки, пари, тест) побачить англійський переклад."""
import glob, json, re, sys

words = json.load(open("src/content/i18n/words.json", encoding="utf-8"))
bad = []
for f in sorted(glob.glob("src/content/queue-published/*-vocab.json")):
    for it in json.load(open(f, encoding="utf-8")).get("items", []):
        if not re.search("[а-яіїєґ]", it.get("translation_uk") or "", re.I) and "uk" not in words.get(it["term"].strip(), {}):
            bad.append(f"ERR {f.split('/')[-1]}: «{it['term']}»")
print("\n".join(bad) or "✓ усі слова мають український переклад")
sys.exit(bool(bad))
