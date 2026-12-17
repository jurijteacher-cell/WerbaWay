"""ბ — бомба: ґніт горить (іскра біжить ґнотом, ґніт згоряє), вибух, дим, літера знову з'являється. SVG + SMIL, працює в <img>."""
import json, math, cairosvg
G = json.load(open('/home/claude/build/glyphs.json'))
d = G['ბ']['d']
INK = '#22262e'; GRAY = '#c9ccd3'; TEAL = '#5fbfcf'; YEL = '#ffd23f'; ORA = '#ff8a3d'
FUSE = 'M 232 765 C 232 700 290 665 318 630 C 340 600 330 565 312 528'  # зверху вниз, по осі верхнього штриха літери
DUR = '4s'

def kt(*pairs):
    return ';'.join(f'{t:g}' for t, _ in pairs), ';'.join(str(v) for _, v in pairs)

def anim(attr, *pairs, calc='linear'):
    t, v = kt(*pairs)
    return f'<animate attributeName="{attr}" dur="{DUR}" repeatCount="indefinite" keyTimes="{t}" values="{v}" calcMode="{calc}"/>'

def star(x, y, r, col, n=8, k=0.42):
    pts = []
    for i in range(n * 2):
        rr = r if i % 2 == 0 else r * k
        a = math.pi * i / n
        pts.append(f'{x + rr*math.cos(a):.0f},{y + rr*math.sin(a):.0f}')
    return f'<polygon points="{" ".join(pts)}" fill="{col}"/>'

def build(static=None):
    """static=None → анімація; static='full'/'half'/'boom' → кадр для перевірки."""
    A = (lambda *a, **k: '') if static else anim
    fuse_off = {'full': 0, 'half': 50, 'boom': 100}.get(static, 0)
    body_op = 0 if static == 'boom' else 1
    boom_scale = 1 if static == 'boom' else 0
    spark_pos = {'full': (232, 765), 'half': (305, 650), 'boom': None}.get(static, (232, 765))
    burn = (0, 0.55)
    s = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="-280 -930 1130 1230" width="400" height="400">
<defs>
 <clipPath id="body"><rect x="-200" y="-100" width="1000" height="638"/></clipPath>
 <radialGradient id="fl"><stop offset="0" stop-color="#fff7c2"/><stop offset=".45" stop-color="{YEL}"/><stop offset="1" stop-color="{ORA}" stop-opacity="0"/></radialGradient>
</defs>
<g transform="scale(1,-1)">
 <g opacity="{body_op}">
  {A('opacity', (0, 1), (0.56, 1), (0.57, 0), (0.86, 0), (0.97, 1), (1, 1))}
  <g>
   <animateTransform attributeName="transform" type="translate" dur="{DUR}" repeatCount="indefinite"
     keyTimes="0;0.38;0.41;0.44;0.47;0.5;0.53;0.56;1" values="0 0;0 0;-8 0;8 3;-10 -2;10 2;-12 0;0 0;0 0"/>
   <circle cx="285" cy="250" r="215" fill="#3a3f4a"/>
   <rect x="230" y="455" width="110" height="70" rx="12" fill="#3a3f4a"/>
   <path d="{d}" fill="{GRAY}" transform="translate(18,-18)" clip-path="url(#body)"/>
   <path d="{d}" fill="{INK}" clip-path="url(#body)"/>
   <ellipse cx="170" cy="330" rx="35" ry="70" fill="white" opacity=".55" transform="rotate(30 170 330)"/>
   <path d="{FUSE}" pathLength="100" fill="none" stroke="{INK}" stroke-width="84" stroke-linecap="round"
     stroke-dasharray="100 100" stroke-dashoffset="{-fuse_off}">
     {A('stroke-dashoffset', (0, 0), (burn[1], -100), (0.9, -100), (0.97, 0), (1, 0))}
   </path>
  </g>
 </g>'''
    # іскра, що біжить ґнотом
    if static != 'boom':
        sx, sy = spark_pos if static else (0, 0)
        mot = '' if static else (f'<animateMotion dur="{DUR}" repeatCount="indefinite" path="{FUSE}" keyPoints="0;1;1;0;0" '
                                 f'keyTimes="0;{burn[1]};0.9;0.97;1" calcMode="linear"/>')
        s += f'''
 <g transform="translate({sx},{sy})">
  {mot}
  <g>{A('opacity', (0, 1), (burn[1], 1), (burn[1] + 0.01, 0), (0.96, 0), (0.97, 1), (1, 1))}
   <g>
    <animateTransform attributeName="transform" type="scale" dur="0.35s" repeatCount="indefinite" values="1;1.35;0.85;1"/>
    {star(0, 0, 95, TEAL)}{star(0, 0, 55, YEL)}{star(0, 0, 22, 'white', 6)}
   </g>
   <circle cx="70" cy="50" r="12" fill="{YEL}">{'' if static else '<animate attributeName="opacity" dur="0.4s" repeatCount="indefinite" values="1;0;1"/>'}</circle>
   <circle cx="-65" cy="40" r="10" fill="{ORA}">{'' if static else '<animate attributeName="opacity" dur="0.3s" repeatCount="indefinite" values="0;1;0"/>'}</circle>
   <circle cx="20" cy="-75" r="9" fill="{TEAL}">{'' if static else '<animate attributeName="opacity" dur="0.5s" repeatCount="indefinite" values="1;0;1"/>'}</circle>
  </g>
 </g>'''
    # вибух
    rays = ''.join(f'<line x1="{285 + 230*math.cos(a):.0f}" y1="{250 + 230*math.sin(a):.0f}" x2="{285 + 400*math.cos(a):.0f}" '
                   f'y2="{250 + 400*math.sin(a):.0f}" stroke="{YEL if i % 2 else ORA}" stroke-width="34" stroke-linecap="round"/>'
                   for i, a in enumerate([k * math.pi / 6 + 0.2 for k in range(12)]))
    debris = ''.join(f'<circle cx="{285 + r*math.cos(a):.0f}" cy="{250 + r*math.sin(a):.0f}" r="{rr}" fill="#3a3f4a"/>'
                     for a, r, rr in [(0.5, 420, 22), (1.6, 380, 18), (2.7, 440, 20), (3.9, 400, 16), (5.0, 430, 24), (5.8, 360, 14)])
    smoke = ''.join(f'<circle cx="{285 + 150*math.cos(a):.0f}" cy="{250 + 150*math.sin(a):.0f}" r="150" fill="#d8dbe2"/>'
                    for a in [k * math.pi / 3 for k in range(6)]) + '<circle cx="285" cy="250" r="180" fill="#e6e8ee"/>'
    boom_anim = '' if static else (
        f'<animateTransform attributeName="transform" type="scale" dur="{DUR}" repeatCount="indefinite" '
        f'keyTimes="0;0.55;0.6;0.66;0.86;1" values="0;0;0.95;0.85;0.9;0.9"/>')
    s += f'''
 <g transform="translate(285 250)">
  <g transform="scale({boom_scale})">
   {boom_anim}
   <g transform="translate(-285 -250)">
    <g opacity="{1 if static == 'boom' else 0}">{A('opacity', (0, 0), (0.55, 0), (0.6, 1), (0.72, 0.9), (0.86, 0), (1, 0))}{smoke}</g>
    <g opacity="{1 if static == 'boom' else 0}">{A('opacity', (0, 0), (0.55, 0), (0.58, 1), (0.7, 1), (0.78, 0), (1, 0))}
     <circle cx="285" cy="250" r="330" fill="url(#fl)"/>{rays}{star(285, 250, 260, YEL, 12, 0.55)}{star(285, 250, 150, '#fff7c2', 12, 0.5)}{debris}
    </g>
   </g>
  </g>
 </g>
</g></svg>'''
    return s

out = '/home/claude/werbaway/public/content/ka-a0-01-anbani/img/m_b_boom.svg'
open(out, 'w').write(build())
from PIL import Image
frames = []
for st in ['full', 'half', 'boom']:
    cairosvg.svg2png(bytestring=build(st).encode(), write_to=f'/tmp/bb_{st}.png', background_color='white')
    frames.append(Image.open(f'/tmp/bb_{st}.png').convert('RGB'))
o = Image.new('RGB', (1200, 400), 'white')
for i, f in enumerate(frames):
    o.paste(f, (400 * i, 0))
o.save('/tmp/bb_all.png')
