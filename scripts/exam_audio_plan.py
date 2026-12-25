"""
Розбір транскриптів пробного іспиту на репліки з голосами — для build_telc_exam.py і build_b1_exam.py.
Сам звук робить сайт: src/content/audio/{id}.json → Gemini TTS (docs/AUDIO_SITE.md).

scripts/mock_audio/{lesson_id}.voices.json:
  cast                    — код голосу -> голос Gemini
  tasks.{task}.voices     — speaker name -> voice code, for the whole task
  tasks.{task}.segments   — list (segment 0 = example, then numer/dialog 1, 2…) of {speaker: code}
  tasks.{task}.tags       — {segment index: "[surprised]"} added in front of non-Lektor lines (the site turns it into a style)
  tasks.{task}.block_gap  — seconds of silence between blocks (blank line in the transcript)
  tasks.{task}.gaps       — {block index: seconds} overrides block_gap before that block (e.g. 60 s reading time)
A new segment starts at every block that begins with "Lektor:" (after the first one).
"""
import re
import sys

MODEL = "gemini-3.8-flash-lite-tts"
LINE_GAP = 0.45
AFTER_LEKTOR = 0.7


def plan_task(task, tcfg, cast):
    """-> list of blocks; block = list of (voice_id, text) ; plus block gaps."""
    blocks = [b.strip() for b in task["transcript"].split("\n\n") if b.strip()]
    seg = 0
    out = []
    for bi, block in enumerate(blocks):
        lines = [l for l in block.split("\n") if l.strip()]
        if bi > 0 and lines[0].startswith("Lektor:") and len(lines) > 1:
            seg += 1
        clips = []
        for line in lines:
            m = re.match(r"^([^:]{1,40}):\s*(.+)$", line)
            if not m:
                sys.exit(f"{task['id']}: line without speaker: {line!r}")
            speaker, text = m.group(1).strip(), m.group(2).strip()
            seg_map = tcfg.get("segments", [])
            code = (seg_map[seg].get(speaker) if seg < len(seg_map) else None) or tcfg.get("voices", {}).get(speaker)
            if not code:
                sys.exit(f"{task['id']}: no voice for speaker {speaker!r} in segment {seg}")
            if speaker != "Lektor":
                tag = tcfg.get("tags", {}).get(str(seg))
                if tag:
                    text = f"{tag} {text}"
            clips.append((speaker, code, cast[code], text))
        out.append(clips)
    return out
