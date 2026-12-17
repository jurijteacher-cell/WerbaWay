"""Мнемо-картинки: справжній гліф мхедрулі (Noto Sans Georgian) + домальований образ."""
import json, cairosvg, os
G = json.load(open('scripts/ka_glyphs.json'))
OUT = 'public/content/ka-a0-01-anbani/img'
os.makedirs(OUT, exist_ok=True)
TEAL = '#5fbfcf'; TEAL2 = '#a9dfe8'; INK = '#22262e'; GRAY = '#c9ccd3'

def svg(ch, extra_under, extra_over, box):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    s = max(w, h)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    vb = f'{cx - s/2} {-(cy + s/2)} {s} {s}'
    d = G[ch]['d']
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="400" height="400">
<g transform="scale(1,-1)">
{extra_under}
<path d="{d}" fill="{GRAY}" transform="translate(18,-18)"/>
<path d="{d}" fill="{INK}"/>
{extra_over}
</g></svg>'''

def star(x, y, r, col, n=8):
    import math
    pts = []
    for i in range(n * 2):
        rr = r if i % 2 == 0 else r * 0.42
        a = math.pi * i / n
        pts.append(f'{x + rr*math.cos(a):.0f},{y + rr*math.sin(a):.0f}')
    return f'<polygon points="{" ".join(pts)}" fill="{col}"/>'

pics = {}

# ა — аква: крапля навколо літери + бризки
pics['a'] = svg('ა',
    f'<path d="M 300 640 C 360 520 540 380 540 210 C 540 40 420 -70 275 -70 C 130 -70 10 40 10 200 C 10 360 230 520 300 640 Z" fill="{TEAL2}" stroke="{TEAL}" stroke-width="22"/>',
    f'<path d="M -40 520 C -20 470 10 440 10 400 A 50 50 0 0 0 -90 400 C -90 440 -60 470 -40 520 Z" fill="{TEAL}"/>'
    f'<path d="M 640 560 C 657 517 685 490 685 455 A 45 45 0 0 0 595 455 C 595 490 623 517 640 560 Z" fill="{TEAL}"/>'
    f'<ellipse cx="150" cy="120" rx="22" ry="45" fill="white" opacity=".8" transform="rotate(-25 150 120)"/>',
    (-120, -110, 720, 700))

# ბ — бомба: кругле тіло (чаша літери) + ґніт = верхній хвостик, іскра на кінчику (зліва вгорі, як у літері)
pics['b'] = svg('ბ',
    f'<circle cx="285" cy="250" r="215" fill="#3a3f4a"/>'
    f'<rect x="230" y="455" width="110" height="70" rx="12" fill="#3a3f4a"/>',
    star(235, 800, 95, TEAL) + star(235, 800, 45, '#ffd23f') +
    f'<line x1="120" y1="800" x2="60" y2="840" stroke="{TEAL}" stroke-width="18" stroke-linecap="round"/>'
    f'<line x1="350" y1="820" x2="420" y2="860" stroke="{TEAL}" stroke-width="18" stroke-linecap="round"/>'
    f'<ellipse cx="170" cy="330" rx="35" ry="70" fill="white" opacity=".55" transform="rotate(30 170 330)"/>',
    (-40, -60, 620, 920))

# გ — гачок: волосінь угору, жало на відкритому кінці (зліва вгорі), черв'ячок на чаші
pics['g'] = svg('გ',
    f'<line x1="300" y1="540" x2="300" y2="900" stroke="{TEAL}" stroke-width="16"/>',
    f'<polygon points="70,355 10,300 115,330" fill="{INK}"/>'
    f'<path d="M 120 -150 q 40 -60 90 0 t 90 0 t 90 0" fill="none" stroke="#e78fb3" stroke-width="34" stroke-linecap="round"/>'
    f'<circle cx="400" cy="-150" r="10" fill="{INK}"/>',
    (-80, -320, 640, 920))

# ლ — лапа: три подушечки в трьох арках + велика подушечка знизу
pads = ''.join(f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{TEAL}"/>' for x, y, rx, ry in
               [(287, 340, 55, 90), (478, 340, 55, 90), (770, 340, 80, 100)])
pics['l'] = svg('ლ', '',
    pads + f'<path d="M 400 40 C 400 140 470 170 540 170 C 610 170 680 140 680 40 C 680 -10 610 10 540 10 C 470 10 400 -10 400 40 Z" fill="{TEAL}"/>'
    + ''.join(f'<path d="M {x} 560 q 15 60 0 110" stroke="{INK}" stroke-width="22" fill="none" stroke-linecap="round"/>' for x in (287, 478, 770)),
    (0, -300, 1090, 720))

# მ — мавпа: чаша = голова з мордочкою, хвіст = верхній завиток літери (закручений уліво)
pics['m'] = svg('მ',
    f'<circle cx="40" cy="260" r="70" fill="#b98a5e"/><circle cx="40" cy="260" r="35" fill="#e7c9a6"/>'
    f'<circle cx="290" cy="230" r="205" fill="#b98a5e"/>',
    f'<ellipse cx="290" cy="170" rx="150" ry="110" fill="#e7c9a6"/>'
    f'<ellipse cx="290" cy="310" rx="160" ry="85" fill="#e7c9a6"/>'
    f'<circle cx="225" cy="320" r="30" fill="{INK}"/><circle cx="355" cy="320" r="30" fill="{INK}"/>'
    f'<circle cx="235" cy="330" r="10" fill="white"/><circle cx="365" cy="330" r="10" fill="white"/>'
    f'<ellipse cx="270" cy="205" rx="10" ry="8" fill="{INK}"/><ellipse cx="310" cy="205" rx="10" ry="8" fill="{INK}"/>'
    f'<path d="M 220 140 q 70 -60 140 0" stroke="{INK}" stroke-width="16" fill="none" stroke-linecap="round"/>',
    (-60, -60, 620, 830))

# ს — сачок: ліва стійка = держак, чаша = обруч із сіткою
net = ''.join(f'<line x1="{x}" y1="520" x2="{x - 220}" y2="-60" stroke="{TEAL}" stroke-width="9"/>' for x in range(220, 760, 70))
net += ''.join(f'<line x1="{x}" y1="520" x2="{x + 220}" y2="-60" stroke="{TEAL}" stroke-width="9"/>' for x in range(-60, 480, 70))
pics['s'] = svg('ს',
    f'<clipPath id="u"><path d="M 160 540 L 160 230 C 160 110 230 60 310 60 C 400 60 470 120 470 230 C 470 330 410 400 420 540 Z"/></clipPath>'
    f'<path d="M 160 540 L 160 230 C 160 110 230 60 310 60 C 400 60 470 120 470 230 C 470 330 410 400 420 540 Z" fill="{TEAL2}"/>'
    f'<g clip-path="url(#u)">{net}</g>',
    f'<rect x="75" y="760" width="85" height="120" rx="20" fill="#b98a5e"/>'
    ,
    (-20, -60, 720, 900))

for k, v in pics.items():
    open(f'{OUT}/m_{k}.svg', 'w').write(v)
    cairosvg.svg2png(bytestring=v.encode(), write_to=f'/tmp/m_{k}.png')
from PIL import Image
ims = [Image.open(f'/tmp/m_{k}.png').convert('RGBA') for k in pics]
o = Image.new('RGB', (400 * len(ims), 400), 'white')
for i, im in enumerate(ims):
    o.paste(im, (400 * i, 0), im)
o.save('/tmp/m_all.png')
