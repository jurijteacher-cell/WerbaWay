#!/usr/bin/env python3
"""
Перевірка озвучення: качає mp3 уроку із сайту, розпізнає локально (Whisper small) і показує, де чути не те, що в сценарії.

  python3 -m venv /tmp/asr && /tmp/asr/bin/pip install -q faster-whisper
  /tmp/asr/bin/python scripts/check_audio.py <lesson_id> [частина назви файлу]

Модель (≈ 480 МБ) береться з huggingface.co один раз у /tmp/whisper-small. Лімітів Gemini не витрачає.
Окремі короткі слова Whisper часто пише неточно (ćma → «cima», szczur → «stór»): дивимось на чужі, зайві й пропущені слова.
"""
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

SITE = "https://werba-way.vercel.app"
MODEL_URL = "https://huggingface.co/Systran/faster-whisper-small/resolve/main/"
MODEL_DIR = "/tmp/whisper-small"
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")


def words(text):
    text = re.sub(r"\[[^\]]*\]|<[^>]*>", " ", text.lower())
    return re.sub(r"[^\w]+", " ", text).strip()


def download(name):
    """mp3 або None. Через curl: Python-urllib захист Vercel інколи відбиває з 403."""
    r = subprocess.run(["curl", "-sSL", "-f", "--retry", "2", "-m", "60", f"{SITE}/audio/{name}"], capture_output=True)
    return r.stdout if r.returncode == 0 else None


def load_model():
    from faster_whisper import WhisperModel

    os.makedirs(MODEL_DIR, exist_ok=True)
    for name in ("config.json", "tokenizer.json", "vocabulary.txt", "model.bin"):
        path = os.path.join(MODEL_DIR, name)
        if not os.path.exists(path):
            subprocess.run(["curl", "-sSL", "-f", "--retry", "4", "--retry-delay", "20", "-o", path + ".part", MODEL_URL + name], check=True)
            os.rename(path + ".part", path)
    return WhisperModel(MODEL_DIR, device="cpu", compute_type="int8")


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    import numpy as np

    model = load_model()
    with open(os.path.join(ROOT, "src", "content", "audio", f"{sys.argv[1]}.json"), encoding="utf-8") as f:
        script = json.load(f)
    part = sys.argv[2] if len(sys.argv) > 2 else ""
    files = {k: v for k, v in script["files"].items() if part in k}
    differs = missing = 0
    with ThreadPoolExecutor(6) as pool:
        audios = list(pool.map(download, files))
    for (name, spec), mp3 in zip(files.items(), audios):
        if not mp3:
            missing += 1
            print(f"НЕМАЄ  {name}")
            continue
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", "-", "-f", "s16le", "-ac", "1", "-ar", "16000", "-"], input=mp3, capture_output=True, check=True).stdout
        audio = np.frombuffer(raw, np.int16).astype(np.float32) / 32768
        segments, _ = model.transcribe(audio, language=script.get("language", "pl"), condition_on_previous_text=False)
        heard = " ".join(s.text.strip() for s in segments)
        expected = " ".join(l.get("say") or l["text"] for l in spec["lines"])
        if words(expected) != words(heard):
            differs += 1
            print(f"ІНШЕ   {name}\n   сценарій: {expected}\n   чути:     {heard}")
    print(f"{len(files)} файлів · {missing} немає · {differs} відрізняються")


if __name__ == "__main__":
    main()
