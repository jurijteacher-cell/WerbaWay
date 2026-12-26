#!/usr/bin/env python3
"""Таблиці відмінювання для сторінки лекції (docs/GRAMMAR_FORMAT_A0-A2.md §6).
Звичайні markdown-таблиці, без карток і плиток (Юра, 26.12.2026).

  python3 scripts/conj_tables.py chcieć                  # повна відміна одного дієслова
  python3 scripts/conj_tables.py --toggle mieć widzieć   # кожне дієслово згорнуте під «Tak samo»
  python3 scripts/conj_tables.py 'zjeść:zjad:zjed'       # свої основи: інфінітив:основа-ł:основа-li

Теперішній час (--present), «інфінітив:група:основа-ja[:основа-ty…wy[:основа-oni]]»:
  python3 scripts/conj_tables.py --present 'pisać:I:pisz' 'iść:I:id:idzi' 'prosić:II:prosz:pros'
  групи: I (-ę, -esz) · II (-ę, -isz) · IIy (-ę, -ysz) · III (-am, -asz) · IV (-em, -esz);
  основа oni за замовчуванням = основа ja; основа ty…wy за замовчуванням = основа ja.

Минулий час. Основа без -ć; для -eć: перед ł → a (chcia-), перед li → e (chcie-).
Неправильні — 5 частин: 'iść:szed:szed:sz:sz', 'móc:mog:móg:mog:mog', 'zacząć:zaczą:zaczą:zaczę:zaczę'.

Префікси (--prefix), лише після повної відміни базового дієслова:
  python3 scripts/conj_tables.py --prefix 'iść=szedł,szła,szli' 'po=pójść' 'w/we=wejść'

Вивід вставити в .md як є; порожні рядки навколо таблиці всередині <details> обов'язкові.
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


def table(head, rows) -> str:
    return '\n'.join('| ' + ' | '.join(r) + ' |' for r in [head, ['---'] * len(head), *rows])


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
    who = ('ja', 'ty', 'on / ona')
    men = [(m, 'łem'), (m, 'łeś'), (on, 'ł')]
    women = [(a, 'łam'), (a, 'łaś'), (a, 'ła')]
    return '\n\n'.join([
        f'<b>{head}</b>',
        table(['Osoba', 'męski (r/m)', 'żeński (r/ż)'],
              [[w, f'{x}<b>{xe}</b>', f'{y}<b>{ye}</b>'] for w, (x, xe), (y, ye) in zip(who, men, women)]),
        f'<b>ono</b> (nijaki, r/n) – {a}<b>ło</b>',
        table(['Osoba', 'oni (r/m/os)', 'one (r/n/m/os)'],
              [[w, f'{e}<b>{x}</b>', f'{a}<b>{y}</b>'] for w, x, y in
               (('my', 'liśmy', 'łyśmy'), ('wy', 'liście', 'łyście'), ('oni / one', 'li', 'ły'))]),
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
    head = f'{inf} → {a}-' + (f' / {b}-' if b != a else '')
    who = ('ja', 'ty', 'on, ona, ono', 'my', 'wy', 'oni, one')
    return f'<b>{head}</b>\n\n' + table(
        ['Osoba', 'Końcówka', 'Forma'],
        [[w, f'<b>-{x}</b>', f'{st}<b>{x}</b>'] for w, x, st in zip(who, e, (a, b, b, b, b, c))])


def prefixes(base: str, pairs) -> str:
    """Крок 2 після повного базового дієслова (Юра, 23.12.2026): префікс + готова форма.
    base 'iść=szedł,szła,szli'; pairs ['po=pójść', 'w/we=wejść'] → рядок «po + szedł → poszedł».
    «w/we»: перша форма бере перший варіант (w + szedł), решта — другий (we + szła)."""
    forms = base.split('=')[1].split(',')
    out = []
    for pr in pairs:
        px, verb = pr.split('=')
        alts = px.split('/')
        rows = []
        for i, fm in enumerate(forms):
            x = alts[0] if (i == 0 or len(alts) == 1) else alts[1]
            rows.append(f'{x} + {fm} → {x}<b>{fm}</b>')
        out.append([f'<b>{verb}</b>', '<br>'.join(rows)])
    return table(['Czasownik', 'Formy'], out)


def main(argv):
    if argv and argv[0] == '--prefix':  # --prefix 'iść=szedł,szła,szli' 'po=pójść' 'w/we=wejść'
        print(prefixes(argv[1], argv[2:]))
        return
    toggle = '--toggle' in argv
    pres = '--present' in argv
    for arg in [x for x in argv if x not in ('--toggle', '--present')]:
        html = present(arg) if pres else past(arg)
        if toggle:
            html = f'<details class="lp-toggle"><summary>{arg.split(":")[0]}</summary>\n\n{html}\n\n</details>'
        print(html if toggle else html + '\n')


if __name__ == '__main__':
    main(sys.argv[1:])
