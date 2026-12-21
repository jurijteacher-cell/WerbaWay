#!/usr/bin/env python3
"""Картки відмінювання для сторінки лекції (стандарт Юри 21.12.2026, docs/GRAMMAR_FORMAT_A0-A2.md §6).

  python3 scripts/conj_cards.py chcieć                  # повні картки (відкриті)
  python3 scripts/conj_cards.py --toggle mieć widzieć   # кожне дієслово в згорнутій «Tak samo»-картці
  python3 scripts/conj_cards.py 'zjeść:zjad:zjed'       # свої основи: інфінітив:основа-ł:основа-li

Минулий час. Основа без -ć; для -eć: перед ł → a (chcia-), перед li → e (chcie-).
Неправильні (iść → szedł/szła, móc → mógł/mogła) пиши руками в тій самій розмітці.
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
    inf, a, e = stems(arg)
    cut = 'ć' if inf.endswith('ć') else inf[-1]
    return '\n'.join([
        '<div class="lp-conj">',
        f'<div class="lp-conj-head"><span class="lp-conj-inf">{inf} − {cut}</span></div>',
        card('r/m', [('ja', 'łem', a), ('ty', 'łeś', a), ('on', 'ł', a)]),
        card('r/ż', [('ja', 'łam', a), ('ty', 'łaś', a), ('ona', 'ła', a)]),
        card('r/n', [('ono', 'ło', a)]),
        card('r/m/os (oni)', [('my', 'liśmy', e), ('wy', 'liście', e), ('oni', 'li', e)], 'pl'),
        card('r/n/m/os (one)', [('my', 'łyśmy', a), ('wy', 'łyście', a), ('one', 'ły', a)], 'pl'),
        '</div>',
    ])


def main(argv):
    toggle = '--toggle' in argv
    for arg in [x for x in argv if x != '--toggle']:
        html = past(arg)
        if toggle:
            html = f'<details class="lp-toggle"><summary>{arg.split(":")[0]}</summary>\n{html}\n</details>'
        print(html)


if __name__ == '__main__':
    main(sys.argv[1:])
