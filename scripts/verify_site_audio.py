"""Перевірка всіх mp3 уроку: хеш як на сервері → Supabase → тиша на початку/в кінці, обрив мовлення."""
import json, hashlib, subprocess, sys, os, wave
import numpy as np
LID = sys.argv[1]
sc = json.load(open(f'src/content/audio/{LID}.json'))
B = 'https://eucmiszjnaquqcsobbui.supabase.co/storage/v1/object/public/audio/'
os.makedirs(f'/tmp/aud/{LID}', exist_ok=True)
bad = []
rows = []
for name, spec in sc['files'].items():
    model = spec.get('model') or sc.get('model') or 'eleven_v3'
    lang = spec.get('language') or sc.get('language')
    clips = [{'voiceId': sc['voices'].get(l['who'], l['who']), 'text': (l.get('say') or l['text']).strip(),
              'gapBefore': 0 if i == 0 else l.get('gap', spec.get('gap', 0.45))} for i, l in enumerate(spec['lines'])]
    obj = {'model': model, 'language': lang, 'clips': clips} if lang else {'model': model, 'clips': clips}
    if sc.get('pad'):
        obj['pad'] = sc['pad']
    h = hashlib.sha1(json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()[:10]
    key = f"tts/{name[:-4]}-{h}.mp3"
    out = f"/tmp/aud/{LID}/{os.path.basename(name)}"
    r = subprocess.run(['curl', '-s', '-f', '-o', out, B + key])
    if r.returncode:
        bad.append((name, 'no file')); continue
    wav = out[:-4] + '.wav'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', out, '-ar', '16000', '-ac', '1', wav])
    w = wave.open(wav); a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float)
    win = 400  # 25 мс
    db = np.array([20 * np.log10(np.sqrt(np.mean(a[i:i + win] ** 2)) + 1e-9) for i in range(0, len(a) - win, win)])
    speech = np.where(db > 45)[0]
    if not len(speech):
        bad.append((name, 'silent')); continue
    lead = speech[0] * 0.025
    tail = (len(db) - 1 - speech[-1]) * 0.025
    # обрив: гучність падає з >55 дБ до тиші за ≤ 50 мс
    last = speech[-1]
    nxt = db[last + 1] if last + 1 < len(db) else -180
    abrupt = db[last] > 55 and db[last] - nxt > 35  # обрив: за 25 мс із гучного звуку в тишу, без затухання
    dur = len(a) / 16000
    rows.append((os.path.basename(name), round(dur, 2), round(lead, 2), round(tail, 2), abrupt, clips[0]['text']))
    if lead < 0.2 or tail < 0.3 or abrupt:
        bad.append((name, f'lead {lead:.2f} tail {tail:.2f} abrupt {abrupt}'))
for r in rows:
    print(*r)
print('BAD', len(bad))
for b in bad:
    print(' ', b)
