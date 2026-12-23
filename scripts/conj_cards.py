#!/usr/bin/env python3
"""Картки відмінювання для сторінки лекції (стандарт Юри 21.12.2026, docs/GRAMMAR_FORMAT_A0-A2.md §6).

  python3 scripts/conj_cards.py chcieć                  # повні картки (відкриті)
  python3 scripts/conj_cards.py --toggle mieć widzieć   # кожне дієслово в згорнутій «Tak samo»-картці
  python3 scripts/conj_cards.py 'zjeść:zjad:zjed'       # свої основи: інфінітив:основа-ł:основа-li

Теперішній час (--present), спец «інфінітив:група:основа-ja[:основа-ty…wy[:основа-oni]]»:
  python3 scripts/conj_cards.py --present 'pisać:I:pisz' 'iść:I:id:idzi' 'prosić:II:prosz:pros'
  групи: I (-ę, -esz) · II (-ę, -isz) · IIy (-ę, -ysz) · III (-am, -asz) · IV (-em, -esz);
  основа oni за замовчуванням = основа ja; основа ty…wy за замовчуванням = основа ja.
  Картки: liczba pojedyncza (ja / ty / on, ona, ono) · liczba mnoga (my / wy / oni, one).

Минулий час. Основа без -ć; для -eć: перед ł → a (chcia-), перед li → e (chcie-).
Неправильні — 5 частин: 'iść:szed:szed:sz:sz', 'móc:mog:móg:mog:mog', 'zacząć:zaczą:zaczą:zaczę:zaczę'.
Вивід — HTML без порожніх рядків (інакше markdown розірве блок); вставити в .md як є.
"""
import sys


def stems(arg: str):
    if ':' in arg:
        inf, a, e = arg.split(':')
        return inf, a, e
    inf = arg
    base = inf[:-1] if inf.endswith('ć') else inf
    if base.endswith('e'):
        return inf, base[:-1] + 'a', base
    return inf, base, base


def line(pron: str, end: str, stem: str) -> str:
    return f'<div class="lp-conj-line">{pron}({end}) – {stem}<b>{end}</b></div>'


def card(label: str, rows, extra: str = '') -> str:
    cls = 'lp-conj-card' + (' lp-conj-pl' if extra else '')
    return f'<div class="{cls}"><div class="lp-conj-label">{label}</div>' + ''.join(line(*r) for r in rows) + '</div>'


def past(arg: str) -> str:
    parts = arg.split(':')
    if len(parts) == 5:  # нерегулярне: інфінітив:основа-łem:основа-on:основа-ła/ło/ły:основа-li
        inf, m, on, a, e = parts
        head = f'{inf} → {on}ł · {a}ła · {e}li'
    else:
        inf, a, e = stems(arg)
        m = on = a
        cut = 'ć' if inf.endswith('ć') else inf[-1]
        head = f'{inf} − {cut}'
    return '\n'.join([
        '<div class="lp-conj">',
        f'<div class="lp-conj-head"><span class="lp-conj-inf">{head}</span></div>',
        card('r/m', [('ja', 'łem', m), ('ty', 'łeś', m), ('on', 'ł', on)]),
        card('r/ż', [('ja', 'łam', a), ('ty', 'łaś', a), ('ona', 'ła', a)]),
        card('r/n', [('ono', 'ło', a)]),
        card('r/m/os (oni)', [('my', 'liśmy', e), ('wy', 'liście', e), ('oni', 'li', e)], 'pl'),
        card('r/n/m/os (one)', [('my', 'łyśmy', a), ('wy', 'łyście', a), ('one', 'ły', a)], 'pl'),
        '</div>',
    ])


PRESENT_ENDS = {
    'I': ('ę', 'esz', 'e', 'emy', 'ecie', 'ą'),
    'II': ('ę', 'isz', 'i', 'imy', 'icie', 'ą'),
    'IIy': ('ę', 'ysz', 'y', 'ymy', 'ycie', 'ą'),
    'III': ('am', 'asz', 'a', 'amy', 'acie', 'ają'),
    'IV': ('em', 'esz', 'e', 'emy', 'ecie', 'eją'),
}


def present(arg: str) -> str:
    parts = arg.split(':')
    inf, grp, a = parts[0], parts[1], parts[2]
    b = parts[3] if len(parts) > 3 and parts[3] else a
    c = parts[4] if len(parts) > 4 and parts[4] else a
    e = PRESENT_ENDS[grp]
    return '\n'.join([
        '<div class="lp-conj">',
        f'<div class="lp-conj-head"><span class="lp-conj-inf">{inf} → {a}-' + (f' / {b}-' if b != a else '') + '</span></div>',
        card('liczba pojedyncza', [('ja', e[0], a), ('ty', e[1], b), ('on, ona, ono', e[2], b)], 'pl'),
        card('liczba mnoga', [('my', e[3], b), ('wy', e[4], b), ('oni, one', e[5], c)], 'pl'),
        '</div>',
    ])


def prefixes(base: str, pairs) -> str:
    """Крок 2 після повного базового дієслова (Юра, 23.12.2026): префікс + готова форма.
    base 'iść=szedł,szła,szli'; pairs ['po=pójść', 'w/we=wejść'] → картки «po + szedł → poszedł».
    «w/we»: перша форма бере перший варіант (w + szedł), решта — другий (we + szła)."""
    forms = base.split('=')[1].split(',')
    out = ['<div class="lp-conj lp-conj-2">']
    for pr in pairs:
        px, verb = pr.split('=')
        alts = px.split('/')
        rows = []
        for i, fm in enumerate(forms):
            x = alts[0] if (i == 0 or len(alts) == 1) else alts[1]
            rows.append(f'<div class="lp-conj-line">{x} + {fm} → {x}<b>{fm}</b></div>')
        out.append(f'<div class="lp-conj-card"><div class="lp-conj-label">{verb}</div>' + ''.join(rows) + '</div>')
    out.append('</div>')
    return '\n'.join(out)


def main(argv):
    if argv and argv[0] == '--prefix':  # --prefix 'iść=szedł,szła,szli' 'po=pójść' 'w/we=wejść'
        print(prefixes(argv[1], argv[2:]))
        return
    toggle = '--toggle' in argv
    pres = '--present' in argv
    for arg in [x for x in argv if x not in ('--toggle', '--present')]:
        html = present(arg) if pres else past(arg)
        if toggle:
            html = f'<details class="lp-toggle"><summary>{arg.split(":")[0]}</summary>\n{html}\n</details>'
        print(html)


if __name__ == '__main__':
    main(sys.argv[1:])
