#!/usr/bin/env python3
"""
Точна нарізка озвучення: розпізнає записи пакетів уроку локально (Whisper small), знаходить межі реплік за словами
і пише їх у src/content/audio-cuts.json. Після push і деплою `_warm` збирає mp3 з тих самих записів, без запитів до Gemini.

  python3 -m venv /tmp/asr && /tmp/asr/bin/pip install -q faster-whisper
  /tmp/asr/bin/python scripts/cut_audio.py <lesson_id> [<lesson_id> …]

Модель (≈ 480 МБ) береться з huggingface.co один раз у /tmp/whisper-small. Рядки «ПЕРЕВІР» — межі, де розпізнане
не збіглося з текстом: таку репліку послухай або звір через scripts/check_audio.py.
"""
import io
import json
import os
import re
import subprocess
import sys
import wave

import numpy as np

from check_audio import ROOT, SITE, load_model

CUTS = os.path.join(ROOT, "src", "content", "audio-cuts.json")
WIN = 240  # 10 мс при 24 кГц
SILENCE = 160
MIN_PAUSE = 8  # коротше за 80 мс — змичка всередині слова


def fetch(url):
    return subprocess.run(["curl", "-sSL", "-f", "--retry", "2", "-m", "120", url], capture_output=True, check=True).stdout


def letters(text):
    return re.sub(r"[\W_]", "", re.sub(r"<[^>]*>", "", text.lower()))


def fragments(wav):
    """Фрагменти мовлення [від, до) у вікнах по 10 мс."""
    with wave.open(io.BytesIO(wav)) as w:
        pcm = np.frombuffer(w.readframes(w.getnframes()), np.int16)
    n = len(pcm) // WIN
    rms = np.sqrt((pcm[: n * WIN].reshape(n, WIN).astype(float) ** 2).mean(1))
    out = []
    for i in np.where(rms > SILENCE)[0]:
        if out and i - out[-1][1] < MIN_PAUSE:
            out[-1][1] = int(i) + 1
        else:
            out.append([int(i), int(i) + 1])
    return out, len(pcm) / (WIN * 100)


def align(a, b):
    """Літера тексту -> літера розпізнаного (або None): найдешевше вирівнювання Левенштейна."""
    n, m = len(a), len(b)
    cost = np.zeros((n + 1, m + 1), np.int32)
    cost[0] = np.arange(m + 1)
    codes = np.array([ord(c) for c in b])
    steps = np.arange(m + 1)
    for i in range(1, n + 1):
        row = np.empty(m + 1, np.int32)
        row[0] = i
        row[1:] = np.minimum(cost[i - 1, :-1] + (codes != ord(a[i - 1])), cost[i - 1, 1:] + 1)
        cost[i] = np.minimum.accumulate(row - steps) + steps
    pairs, i, j = [None] * n, n, m
    while i and j:
        same = a[i - 1] == b[j - 1]
        if cost[i, j] == cost[i - 1, j - 1] + (not same):
            i, j = i - 1, j - 1
            if same:
                pairs[i] = j
        elif cost[i, j] == cost[i - 1, j] + 1:
            i -= 1
        else:
            j -= 1
    return pairs


def cut(batch, model, digits):
    wav = fetch(batch["url"])
    segs, length = fragments(wav)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", "-", "-f", "s16le", "-ac", "1", "-ar", "16000", "-"], input=wav, capture_output=True, check=True).stdout
    audio = np.frombuffer(raw, np.int16).astype(np.float32) / 32768
    heard, _ = model.transcribe(audio, language=batch.get("language", "pl"), word_timestamps=True, condition_on_previous_text=False, suppress_tokens=[-1, *digits])
    # час кожної розпізнаної літери — рівномірно в межах слова
    text, at = "", []
    for w in (w for s in heard for w in s.words):
        chars = letters(w.word)
        text += chars
        at += [w.start + (w.end - w.start) * k / len(chars) for k in range(len(chars))]
    turns = batch["turns"]
    parts = [letters(t["text"]) for t in turns]
    pairs = align("".join(parts), text)
    bounds, doubts, pos = [0.0], [], 0
    pauses = [(segs[k - 1][1] / 100, segs[k][0] / 100) for k in range(1, len(segs))]
    for t in range(1, len(turns)):
        pos += len(parts[t - 1])
        before = [at[p] for p in pairs[max(0, pos - 12, pos - len(parts[t - 1])) : pos] if p is not None]
        after = [at[p] for p in pairs[pos : pos + min(12, len(parts[t]))] if p is not None]
        lo = before[-1] if before else bounds[-1]
        hi = after[0] if after else lo + 3
        # Whisper ставить початок слова з похибкою до ≈ 0,5 с, тож дивимось трохи далі
        near = [(b - a, a, b) for a, b in pauses if a > max(lo - 0.15, bounds[-1]) and a < hi + 0.35]
        if not near:
            near = [min(((abs(a - hi), a, b) for a, b in pauses if a > bounds[-1]), default=(0, hi, hi))]
            doubts.append(t)
        _, a, b = max(near)
        if len(before) < 2 or len(after) < 2 or b - a < 0.25:
            doubts.append(t)
        bounds.append(round((a + b) / 2, 3))
    bounds.append(round(length, 3))
    for t in sorted(set(doubts)):
        print(f"ПЕРЕВІР {batch['batch']} {bounds[t]:.1f} с: …{turns[t - 1]['text'][-30:]} | {turns[t]['text'][:30]}…")
    return {turn["hash"]: {"batch": batch["batch"], "from": bounds[t], "to": bounds[t + 1]} for t, turn in enumerate(turns)}


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    batches = {}
    for lesson in sys.argv[1:]:
        with open(os.path.join(ROOT, "src", "content", "audio", f"{lesson}.json"), encoding="utf-8") as f:
            language = json.load(f).get("language", "pl")
        for b in json.loads(fetch(f"{SITE}/api/audio/_batches?lesson={lesson}"))["batches"]:
            batches[b["batch"]] = {**b, "language": language}
    with open(CUTS, encoding="utf-8") as f:
        cuts = json.load(f)
    todo = [b for b in batches.values() if any(t["hash"] not in cuts for t in b["turns"])]
    print(f"{len(batches)} записів, нових {len(todo)}")
    if not todo:
        return
    model = load_model()
    digits = [i for i in range(model.hf_tokenizer.get_vocab_size()) if re.search(r"\d", model.hf_tokenizer.decode([i]))]
    for b in todo:
        cuts.update(cut(b, model, digits))
        with open(CUTS, "w", encoding="utf-8") as f:
            f.write("{\n" + ",\n".join(f"  {json.dumps(k)}: {json.dumps(v)}" for k, v in sorted(cuts.items())) + "\n}\n")


if __name__ == "__main__":
    main()
