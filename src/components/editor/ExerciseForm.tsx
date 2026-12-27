'use client';

import { useMemo, useRef, useState } from 'react';
import { Brackets, Check, ChevronDown, ImagePlus, Plus, X } from 'lucide-react';
import { useT } from '@/i18n/client';
import { GAP, blankItem, blankPicture, blankTask, blankWord, clozeFromEdit, clozeToEdit, freeId, nextItemId, typeOf, type ExType } from '@/lib/editor/exercises';
import type { Json } from '@/lib/editor/model';
import { LEVELS, canonPoint } from '@/lib/grammar-registry';
import registry from '../../../docs/grammar-registry.json';
import { Field, Grow, RowTools, moved, put, without } from './fields';
import { ImageDialog } from './MediaDialog';

type FormProps = { slug: string; value: Json; onChange: (v: Json) => void };
const str = (x: unknown) => (x == null ? '' : String(x));

/* ── одна вправа ── */

const LINES: Partial<Record<ExType, string>> = {
  write: 'Пропуск позначай трьома підкресленнями: Mam ___ lat.',
  bank: 'Пропуск позначай трьома підкресленнями. Слова над вправою складуться з відповідей.',
  choice: 'Пропуск позначай трьома підкресленнями. Правильний варіант познач кружечком.',
  ordering: 'Записуй у правильному порядку: учневі рядки перемішаються самі.',
  build: 'Пиши готове речення: слова перемішаються самі.',
  matching: 'Пари записуй поруч: праву колонку учень побачить перемішаною.',
  cloze: 'Познач слово й натисни «Пропуск», або постав його в дужки: Idę do [sklepu].',
};

export function BlockForm({ slug, value: b, onChange }: FormProps) {
  const t = useT();
  const type = typeOf(b);
  if (type === 'other') return <GenericForm slug={slug} value={b} onChange={onChange} />;
  const items: Json[] = b.items ?? [];
  const set = (items: Json[]) => onChange({ ...b, items });
  const instr = b.instruction != null || b.instructions == null ? 'instruction' : 'instructions';
  const name = b.title != null || b.name == null ? 'title' : 'name';
  return (
    <div className="le-form">
      <div className="le-form-head">
        <Field label={t('Назва')}>
          <Grow oneLine value={str(b[name])} onChange={(v) => onChange({ ...b, [name]: v })} />
        </Field>
        <Field label={t('Завдання для учня')}>
          <Grow value={str(b[instr])} onChange={(v) => onChange({ ...b, [instr]: v })} />
        </Field>
      </div>
      {LINES[type] && <p className="le-note">{t(LINES[type]!)}</p>}
      {type === 'cloze' ? (
        <ClozeForm slug={slug} value={b} onChange={onChange} />
      ) : (
        <>
          <ol className="le-items">
            {items.map((it, i) => (
              <Item
                key={str(it.id) || i}
                slug={slug}
                type={type}
                it={it}
                i={i}
                n={items.length}
                onChange={(x) => set(put(items, i, x))}
                onMove={(to) => set(moved(items, i, to))}
                onCopy={() => set([...items.slice(0, i + 1), { ...structuredClone(it), id: nextItemId(b) }, ...items.slice(i + 1)])}
                onDelete={() => set(without(items, i))}
              />
            ))}
          </ol>
          <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm" onClick={() => set([...items, blankItem(type, nextItemId(b), items[items.length - 1]?.grammar_point)])}>
            <Plus size={15} aria-hidden /> {type === 'matching' ? t('Пара') : type === 'ordering' ? t('Рядок') : t('Речення')}
          </button>
          {type === 'bank' && <ExtraWords value={b} onChange={onChange} />}
        </>
      )}
    </div>
  );
}

/** Зайві слова в банку: правильної відповіді для них немає */
function ExtraWords({ value: b, onChange }: { value: Json; onChange: (v: Json) => void }) {
  const t = useT();
  const ans = (b.items ?? []).flatMap((x: Json) => (Array.isArray(x.answer) ? x.answer : [x.answer])).map(String);
  const bank: string[] = b.bank ?? [];
  const [text, setText] = useState(() => bank.filter((x) => !ans.includes(x)).join(', '));
  return (
    <Field label={t('Зайві слова в банку, через кому')}>
      <Grow
        oneLine
        value={text}
        onChange={(v) => {
          setText(v);
          onChange({ ...b, bank: [...bank.filter((x) => ans.includes(x)), ...v.split(',').map((x) => x.trim()).filter(Boolean)] });
        }}
      />
    </Field>
  );
}

type ItemProps = { slug: string; type: ExType; it: Json; i: number; n: number; onChange: (x: Json) => void; onMove: (to: number) => void; onCopy: () => void; onDelete: () => void };

function Item({ slug, type, it, i, n, onChange, onMove, onCopy, onDelete }: ItemProps) {
  const t = useT();
  const [more, setMore] = useState(false);
  const set = (k: string, v: unknown) => onChange({ ...it, [k]: v });
  const simple = type === 'matching' || type === 'ordering';
  return (
    <li className="le-item">
      <span className="le-item-n" aria-hidden="true">{i + 1}</span>
      <div className="le-item-main">
        {type === 'matching' && (
          <div className="le-pair">
            <Grow value={str(it.left)} onChange={(v) => set('left', v)} placeholder={t('Слово')} aria-label={t('Слово')} />
            <Grow value={str(it.right)} onChange={(v) => set('right', v)} placeholder={t('Опис або пара')} aria-label={t('Опис або пара')} />
          </div>
        )}
        {type === 'ordering' && <Grow value={str(it.prompt)} onChange={(v) => set('prompt', v)} placeholder={t('Речення')} aria-label={t('Речення')} />}
        {type === 'true-false' && (
          <>
            <Grow value={str(it.statement)} onChange={(v) => set('statement', v)} placeholder={t('Твердження')} aria-label={t('Твердження')} />
            <div className="le-seg" role="radiogroup" aria-label={t('Правильна відповідь')}>
              {[true, false].map((x) => (
                <button key={String(x)} type="button" role="radio" aria-checked={it.answer === x} onClick={() => set('answer', x)}>
                  {x ? 'Prawda' : 'Fałsz'}
                </button>
              ))}
            </div>
          </>
        )}
        {(type === 'choice' || type === 'write' || type === 'bank') && (
          <>
            <Sentence value={str(it.text ?? it.sentence)} onChange={(v) => set(it.text == null && it.sentence != null ? 'sentence' : 'text', v)} />
            {it.options ? <Options it={it} onChange={onChange} /> : <Answer it={it} onChange={onChange} />}
          </>
        )}
        {(type === 'transform' || (type === 'build' && it.prompt != null)) && <Grow value={str(it.prompt)} onChange={(v) => set('prompt', v)} placeholder={t('Речення, яке бачить учень')} aria-label={t('Речення, яке бачить учень')} />}
        {(type === 'transform' || type === 'build') && (it.options ? <Options it={it} onChange={onChange} /> : <Answer it={it} onChange={onChange} long />)}
        {it.image_url && <ItemPhoto slug={slug} it={it} onChange={onChange} />}
        {more && !simple && <More slug={slug} type={type} it={it} onChange={onChange} />}
      </div>
      <RowTools i={i} n={n} onMove={onMove} onCopy={onCopy} onDelete={onDelete}>
        {!simple && (
          <button type="button" className="le-more" aria-expanded={more} onClick={() => setMore((x) => !x)}>
            {t('Ще')} <ChevronDown size={14} aria-hidden />
          </button>
        )}
      </RowTools>
    </li>
  );
}

function Sentence({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  const el = useRef<HTMLTextAreaElement | null>(null);
  const gap = () => {
    const x = el.current;
    const a = x?.selectionStart ?? value.length;
    const b = x?.selectionEnd ?? value.length;
    onChange(value.slice(0, a) + GAP + value.slice(b));
    requestAnimationFrame(() => {
      x?.focus();
      x?.setSelectionRange(a + 3, a + 3);
    });
  };
  return (
    <div className="le-with-btn">
      <Grow value={value} onChange={onChange} placeholder={t('Речення з пропуском ___')} aria-label={t('Речення')} inputRef={(x) => void (el.current = x)} />
      {!/_{2,}/.test(value) && (
        <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={gap} title={t('Поставити пропуск на місці курсора')}>
          <Brackets size={15} aria-hidden /> {t('Пропуск')}
        </button>
      )}
    </div>
  );
}

function Answer({ it, onChange, long }: { it: Json; onChange: (x: Json) => void; long?: boolean }) {
  const t = useT();
  const many = Array.isArray(it.answer);
  return (
    <label className="le-answer">
      <Check size={16} aria-hidden />
      <Grow
        oneLine
        value={many ? it.answer.join(' / ') : str(it.answer)}
        onChange={(v) => onChange({ ...it, answer: many ? v.split('/').map((x) => x.trim()) : v })}
        placeholder={long ? t('Правильне речення') : t('Правильна відповідь')}
        aria-label={t('Правильна відповідь')}
      />
    </label>
  );
}

function Options({ it, onChange }: { it: Json; onChange: (x: Json) => void }) {
  const t = useT();
  const opts: string[] = it.options ?? [];
  const many = Array.isArray(it.answer);
  const right: string[] = (many ? it.answer : [it.answer]).map(str);
  // порожній варіант не може бути правильним, хоча порожня відповідь йому «дорівнює»
  const on = (o: string) => o !== '' && right.includes(o);
  return (
    <div className="le-opts">
      {opts.map((o, k) => (
        <div key={k} className="le-opt" data-on={on(o) || undefined}>
          <button
            type="button"
            className="le-radio"
            aria-pressed={on(o)}
            disabled={!o.trim()}
            aria-label={t('Правильна відповідь: {x}', { x: o || String(k + 1) })}
            title={t('Це правильна відповідь')}
            onClick={() => onChange({ ...it, answer: many ? (on(o) ? right.filter((x) => x !== o) : [...right, o]) : o })}
          >
            <Check size={13} aria-hidden />
          </button>
          <Grow
            oneLine
            className="le-opt-text"
            value={o}
            placeholder={t('варіант {n}', { n: k + 1 })}
            aria-label={t('варіант {n}', { n: k + 1 })}
            onChange={(v) => {
              const options = put(opts, k, v);
              if (!on(o)) return onChange({ ...it, options });
              onChange({ ...it, options, answer: many ? right.map((x) => (x === o ? v : x)) : v });
            }}
          />
          <button type="button" className="le-opt-x" onClick={() => onChange({ ...it, options: without(opts, k), ...(on(o) && !many ? { answer: '' } : {}) })} aria-label={t('Видалити варіант')}>
            <X size={14} aria-hidden />
          </button>
        </div>
      ))}
      <button type="button" className="le-opt-add" onClick={() => onChange({ ...it, options: [...opts, ''] })}>
        <Plus size={14} aria-hidden /> {t('варіант')}
      </button>
    </div>
  );
}

function ItemPhoto({ slug, it, onChange }: { slug: string; it: Json; onChange: (x: Json) => void }) {
  const t = useT();
  const [pick, setPick] = useState(false);
  return (
    <div className="le-item-photo">
      {it.image_url ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={it.image_url} alt={str(it.image_alt)} />
          <div>
            <Grow oneLine value={str(it.image_alt)} onChange={(v) => onChange({ ...it, image_alt: v })} placeholder={t('Що на фото')} aria-label={t('Що на фото')} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => setPick(true)}>{t('Замінити')}</button>
              <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => onChange({ ...it, image_url: '', image_alt: '', image_credit: '' })}>{t('Прибрати фото')}</button>
            </div>
          </div>
        </>
      ) : (
        <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => setPick(true)}>
          <ImagePlus size={15} aria-hidden /> {t('Фото до речення')}
        </button>
      )}
      {pick && (
        <ImageDialog
          slug={slug}
          onClose={() => setPick(false)}
          onPick={(p) => {
            setPick(false);
            onChange({ ...it, image_url: p.src, image_alt: str(it.image_alt), image_credit: p.alt });
          }}
        />
      )}
    </div>
  );
}

const POINTS = Object.entries(registry.points as Record<string, { level: string | null; pl: string }>);
function PointSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  const cur = canonPoint(value) ?? '';
  return (
    <Field label={t('Тема для прогресу учня')}>
      <select value={cur} onChange={(e) => onChange(e.target.value)}>
        {!POINTS.some(([k]) => k === cur) && <option value={cur}>{cur || '—'}</option>}
        {[...LEVELS, null].map((l) => (
          <optgroup key={l ?? 'x'} label={l ?? t('Інше')}>
            {POINTS.filter(([, p]) => (l ? p.level === l : !(LEVELS as readonly string[]).includes(p.level ?? ''))).map(([k, p]) => (
              <option key={k} value={k}>{p.pl}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </Field>
  );
}

function More({ slug, type, it, onChange }: { slug: string; type: ExType; it: Json; onChange: (x: Json) => void }) {
  const t = useT();
  const set = (k: string, v: unknown) => onChange({ ...it, [k]: v });
  const typed = ['write', 'transform', 'build', 'cloze', 'bank'].includes(type) && !it.options?.length;
  return (
    <div className="le-more-box">
      <Field label={t('Пояснення після відповіді')}>
        <Grow value={str(it.explanation)} onChange={(v) => set('explanation', v)} />
      </Field>
      {typed && (
        <Field label={t('Теж правильно, кожен варіант з нового рядка')}>
          <Grow value={(it.accept ?? []).join('\n')} onChange={(v) => set('accept', v.split('\n'))} />
        </Field>
      )}
      {(type === 'write' || type === 'cloze') && (
        <Field label={t('Підказка в дужках після пропуску')}>
          <Grow oneLine value={str(it.hint)} onChange={(v) => set('hint', v)} />
        </Field>
      )}
      <PointSelect value={str(it.grammar_point)} onChange={(v) => set('grammar_point', v)} />
      {(type === 'choice' || type === 'write') && !it.image_url && <ItemPhoto slug={slug} it={it} onChange={onChange} />}
    </div>
  );
}

/** Суцільний текст: відповіді в дужках [ ] прямо в реченні, під текстом — варіанти до кожного пропуску */
function ClozeForm({ slug, value: b, onChange }: FormProps) {
  const t = useT();
  const [text, setText] = useState(() => clozeToEdit(b));
  const el = useRef<HTMLTextAreaElement | null>(null);
  const items: Json[] = b.items ?? [];
  const apply = (v: string) => {
    setText(v);
    onChange(clozeFromEdit(b, v));
  };
  const gap = () => {
    const x = el.current;
    if (!x) return;
    let [a, z] = [x.selectionStart, x.selectionEnd];
    // без виділення беремо слово під курсором
    if (a === z) {
      while (a > 0 && /[\p{L}\p{N}'-]/u.test(text[a - 1])) a--;
      while (z < text.length && /[\p{L}\p{N}'-]/u.test(text[z])) z++;
    }
    const w = text.slice(a, z);
    const lead = w.match(/^\s*/)![0].length;
    const trail = w.trim() ? w.match(/\s*$/)![0].length : 0;
    const core = w.trim();
    if (!core || /[[\]\n]/.test(core)) return;
    apply(`${text.slice(0, a + lead)}[${core}]${text.slice(z - trail)}`);
  };
  const setItem = (i: number, x: Json) => {
    const next = { ...b, items: put(items, i, x) };
    onChange(next);
    setText(clozeToEdit(next));
  };
  return (
    <>
      <div className="le-with-btn is-top">
        <Grow value={text} onChange={apply} aria-label={t('Текст')} className="ww-input le-cloze" inputRef={(x) => void (el.current = x)} placeholder={t('Текст із відповідями в дужках: Codziennie [wstaję] o siódmej.')} />
        <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={gap}>
          <Brackets size={15} aria-hidden /> {t('Пропуск')}
        </button>
      </div>
      {items.length > 0 && (
        <ol className="le-items">
          {items.map((it, i) => (
            <ClozeItem key={str(it.id)} slug={slug} it={it} i={i} onChange={(x) => setItem(i, x)} />
          ))}
        </ol>
      )}
    </>
  );
}

function ClozeItem({ slug, it, i, onChange }: { slug: string; it: Json; i: number; onChange: (x: Json) => void }) {
  const t = useT();
  const [more, setMore] = useState(false);
  const first = str(Array.isArray(it.answer) ? it.answer[0] : it.answer);
  return (
    <li className="le-item">
      <span className="le-item-n" aria-hidden="true">{i + 1}</span>
      <div className="le-item-main">
        {it.options?.length ? (
          <Options it={it} onChange={onChange} />
        ) : (
          <p className="le-cloze-ans">
            <b>{first}</b>
            <button type="button" className="le-opt-add" onClick={() => onChange({ ...it, options: [first, '', ''] })}>
              <Plus size={14} aria-hidden /> {t('дати варіанти на вибір')}
            </button>
          </p>
        )}
        {more && <More slug={slug} type="cloze" it={it} onChange={onChange} />}
      </div>
      <div className="le-row-tools">
        <button type="button" className="le-more" aria-expanded={more} onClick={() => setMore((x) => !x)}>
          {t('Ще')} <ChevronDown size={14} aria-hidden />
        </button>
      </div>
    </li>
  );
}

/* ── слова, розмовні картки, фото ── */

export function FileForm({ slug, kind, value: f, onChange, part }: FormProps & { kind: string; part?: string | null }) {
  const t = useT();
  if (kind === 'vocab') return <VocabForm slug={slug} value={f} onChange={onChange} />;
  if (kind !== 'comm-tasks' && kind !== 'pictures') return <GenericForm slug={slug} value={f} onChange={onChange} part={part} />;
  const items: Json[] = f.items ?? [];
  const set = (items: Json[]) => onChange({ ...f, items });
  const id = (p: string) => freeId(items.map((x) => str(x.id)), p);
  return (
    <div className="le-form">
      <Head value={f} onChange={onChange} />
      {kind === 'pictures' && (
        <Field label={t('Вислови на картках, кожен з нового рядка')}>
          <Grow value={(f.phrase_bank ?? []).join('\n')} onChange={(v) => onChange({ ...f, phrase_bank: v ? v.split('\n') : [] })} />
        </Field>
      )}
      <ol className="le-items">
        {items.map((it, i) => (
          <li key={str(it.id) || i} className="le-item">
            <span className="le-item-n" aria-hidden="true">{i + 1}</span>
            <div className="le-item-main">
              {kind === 'comm-tasks' ? <TaskFields it={it} onChange={(x) => set(put(items, i, x))} /> : <PictureFields slug={slug} it={it} onChange={(x) => set(put(items, i, x))} />}
            </div>
            <RowTools i={i} n={items.length} onMove={(to) => set(moved(items, i, to))} onCopy={() => set([...items.slice(0, i + 1), { ...structuredClone(it), id: id(kind === 'pictures' ? 'p' : 'c') }, ...items.slice(i + 1)])} onDelete={() => set(without(items, i))} />
          </li>
        ))}
      </ol>
      <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm" onClick={() => set([...items, kind === 'pictures' ? blankPicture(id('p')) : blankTask(id('c'))])}>
        <Plus size={15} aria-hidden /> {kind === 'pictures' ? t('Фото') : t('Картка')}
      </button>
    </div>
  );
}

function Head({ value: f, onChange }: { value: Json; onChange: (v: Json) => void }) {
  const t = useT();
  const instr = f.instruction != null || f.instructions == null ? 'instruction' : 'instructions';
  return (
    <div className="le-form-head">
      <Field label={t('Назва')}>
        <Grow oneLine value={str(f.title)} onChange={(v) => onChange({ ...f, title: v })} />
      </Field>
      <Field label={t('Завдання для учня')}>
        <Grow value={str(f[instr])} onChange={(v) => onChange({ ...f, [instr]: v })} />
      </Field>
    </div>
  );
}

function TaskFields({ it, onChange }: { it: Json; onChange: (x: Json) => void }) {
  const t = useT();
  const set = (k: string, v: unknown) => onChange({ ...it, [k]: v });
  const talk: Json[] = it.model_dialogue ?? [];
  const lineKey = (x: Json) => (x.line == null && x.text != null ? 'text' : 'line');
  return (
    <>
      <Grow oneLine value={str(it.front_title)} onChange={(v) => set('front_title', v)} placeholder={t('Назва картки')} aria-label={t('Назва картки')} />
      <Grow value={str(it.back_scenario)} onChange={(v) => set('back_scenario', v)} placeholder={t('Ситуація: хто ти, де ти, що треба зробити')} aria-label={t('Ситуація')} />
      <Field label={t('Що сказати, кожен пункт з нового рядка')}>
        <Grow value={(it.back_checklist ?? []).join('\n')} onChange={(v) => set('back_checklist', v ? v.split('\n') : [])} />
      </Field>
      {talk.length > 0 && (
        <Field label={t('Діалог-зразок: хто: що каже')}>
          <Grow
            value={talk.map((x) => (x.speaker ? `${x.speaker}: ${str(x[lineKey(x)])}` : str(x[lineKey(x)]))).join('\n')}
            onChange={(v) =>
              set('model_dialogue', v.split('\n').map((l) => {
                const m = l.match(/^([^:]{1,30}): ?([\s\S]*)$/);
                return m ? { speaker: m[1], line: m[2] } : { line: l };
              }))
            }
          />
        </Field>
      )}
    </>
  );
}

function PictureFields({ slug, it, onChange }: { slug: string; it: Json; onChange: (x: Json) => void }) {
  const t = useT();
  const [pick, setPick] = useState<number | null>(null);
  const pics: Json[] = Array.isArray(it.images) ? it.images : [it];
  const setPic = (k: number, x: Json) => onChange(Array.isArray(it.images) ? { ...it, images: put(pics, k, { ...pics[k], ...x }) } : { ...it, ...x });
  return (
    <>
      <div className="le-pics">
        {pics.map((p, k) => (
          <button key={k} type="button" className="le-pic" onClick={() => setPick(k)} aria-label={p.image_url ? t('Замінити') : t('Вибрати фото')}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.image_url ? <img src={p.image_url} alt={str(p.alt)} /> : <ImagePlus size={24} aria-hidden />}
            <span>{p.image_url ? t('Замінити') : t('Вибрати фото')}</span>
          </button>
        ))}
      </div>
      <Grow value={str(it.question)} onChange={(v) => onChange({ ...it, question: v })} placeholder={t('Запитання до фото')} aria-label={t('Запитання до фото')} />
      <Grow oneLine value={str(it.label)} onChange={(v) => onChange({ ...it, label: v })} placeholder={t('Підпис (не обов’язково)')} aria-label={t('Підпис (не обов’язково)')} />
      {pick != null && (
        <ImageDialog
          slug={slug}
          onClose={() => setPick(null)}
          onPick={(p) => {
            setPic(pick, { image_url: p.src, alt: p.alt });
            setPick(null);
          }}
        />
      )}
    </>
  );
}

function VocabForm({ value: f, onChange }: FormProps) {
  const t = useT();
  const items: Json[] = f.items ?? [];
  const set = (items: Json[]) => onChange({ ...f, items });
  const nextId = () => {
    const max = Math.max(0, ...items.map((x) => Number(str(x.id).match(/(\d+)$/)?.[1] ?? 0)));
    return `v${String(max + 1).padStart(2, '0')}`;
  };
  const [bulk, setBulk] = useState<string | null>(null);
  const groups = [...new Set(items.map((x) => str(x.group)).filter(Boolean))];
  const ex = (x: Json) => (x.example == null && x.example_sentence != null ? 'example_sentence' : 'example');
  const addBulk = () => {
    let next = items.filter((x) => x.term || x.translation_uk || x.definition);
    let n = Math.max(0, ...items.map((x) => Number(str(x.id).match(/(\d+)$/)?.[1] ?? 0)));
    for (const line of (bulk ?? '').split('\n')) {
      // «слово — переклад — приклад» або рядок із таблиці
      const [term, tr, example] = line.split(/\t|\s+[—–-]\s+|\s*;\s*/).map((s) => s.trim());
      if (!term) continue;
      n++;
      next = [...next, { ...blankWord(`v${String(n).padStart(2, '0')}`, str(next[next.length - 1]?.group)), term, translation_uk: tr ?? '', example: example ?? '' }];
    }
    set(next);
    setBulk(null);
  };
  return (
    <div className="le-form">
      <Head value={f} onChange={onChange} />
      <datalist id="le-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
      <ol className="le-items">
        {items.map((it, i) => {
          const s = (k: string, v: string) => set(put(items, i, { ...it, [k]: v }));
          return (
            <li key={str(it.id) || i} className="le-item">
              <span className="le-item-n" aria-hidden="true">{i + 1}</span>
              <div className="le-item-main">
                <div className="le-word">
                  <Grow oneLine value={str(it.term)} onChange={(v) => s('term', v)} placeholder={t('Слово польською')} aria-label={t('Слово польською')} />
                  <Grow oneLine value={str(it.translation_uk)} onChange={(v) => s('translation_uk', v)} placeholder={t('Переклад')} aria-label={t('Переклад')} />
                  <Grow oneLine value={str(it[ex(it)])} onChange={(v) => s(ex(it), v)} placeholder={t('Приклад польською')} aria-label={t('Приклад польською')} />
                  <Grow oneLine value={str(it.definition)} onChange={(v) => s('definition', v)} placeholder={t('Пояснення польською')} aria-label={t('Пояснення польською')} />
                  <input className="ww-input" list="le-groups" value={str(it.group)} onChange={(e) => s('group', e.target.value)} placeholder={t('Група')} aria-label={t('Група')} />
                </div>
              </div>
              <RowTools i={i} n={items.length} onMove={(to) => set(moved(items, i, to))} onDelete={() => set(without(items, i))} />
            </li>
          );
        })}
      </ol>
      {bulk != null ? (
        <div className="le-more-box">
          <Field label={t('Кожне слово з нового рядка: слово — переклад — приклад')}>
            <Grow autoFocus value={bulk} onChange={setBulk} placeholder={'kawa — кава — Piję kawę rano.\nherbata — чай'} />
          </Field>
          <div className="flex gap-2">
            <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" disabled={!bulk.trim()} onClick={addBulk}>{t('Додати слова')}</button>
            <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm" onClick={() => setBulk(null)}>{t('Скасувати')}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm" onClick={() => set([...items, blankWord(nextId(), str(items[items.length - 1]?.group))])}>
            <Plus size={15} aria-hidden /> {t('Слово')}
          </button>
          <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm" onClick={() => setBulk('')}>{t('Вставити списком')}</button>
        </div>
      )}
    </div>
  );
}

/* ── решта (екзамени, презентації, тренажери): усі написи файлу по черзі ── */

const TECH = /(^|_)(id|ids|type|mode|layout|kind|point|src|audio|key|skill|voice|level|role|tone|style|color|lang|keywords|credit|base|group)$|^(correct|answer_key|gender|points|minutes|format|section|topic|anim|reveal|refers_to|publish|a|s|g|m|r|ma|d)$/i;
type Leaf = { path: (string | number)[]; label: string; value: string };

function leaves(x: unknown, path: (string | number)[] = [], out: Leaf[] = []): Leaf[] {
  if (typeof x === 'string') {
    const key = [...path].reverse().find((k) => typeof k === 'string') as string | undefined;
    if (key && TECH.test(key) && !/image/.test(key)) return out;
    if (/^https?:|^\/[\w-]+\//.test(x) && !/image|photo|img/i.test(key ?? '')) return out;
    // назви файлів озвучки й картинок: «s_lekarz», «img:m_a.svg»
    if (/^[a-z]+_\w+$|^\S+\.(svg|png|webp|mp3|json)$/.test(x) && !/image|photo|img/i.test(key ?? '')) return out;
    out.push({ path, label: key ?? '', value: x });
  } else if (Array.isArray(x)) x.forEach((y, i) => leaves(y, [...path, i], out));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) leaves(v, [...path, k], out);
  return out;
}
function setAt(x: Json, path: (string | number)[], v: string): Json {
  const [k, ...rest] = path;
  const copy = (Array.isArray(x) ? [...x] : { ...x }) as Json;
  copy[k as string] = rest.length ? setAt(copy[k as string], rest, v) : v;
  return copy;
}
const NAMES: Record<string, string> = { title: 'Назва', instruction: 'Завдання для учня', instructions: 'Завдання для учня', text: 'Текст', prompt: 'Завдання', question: 'Запитання', answer: 'Правильна відповідь', options: 'Варіант', explanation: 'Пояснення після відповіді', accept: 'Теж правильно', hint: 'Підказка', statement: 'Твердження', left: 'Слово', right: 'Опис або пара', image_url: 'Фото',
  rows: 'Рядок', columns: 'Назва стовпця', explain: 'Пояснення після відповіді', stem: 'Запитання', w: 'Текст', t: 'Переклад', tr: 'Переклад', uk: 'Переклад', mk: 'Переклад', pl: 'Польською', example: 'Приклад', examples: 'Приклад', note: 'Примітка',
  teacher_note: 'Нотатка викладачеві', label: 'Підпис', left_label: 'Підпис', right_label: 'Підпис', rule: 'Правило', wrong: 'Помилка', why: 'Чому так', passage: 'Текст', passage_title: 'Назва тексту', bank_words: 'Слово в банку', sentence: 'Речення',
  transcript: 'Текст запису', tab: 'Назва частини', rules: 'Правило', lines: 'Рядок', subtitle: 'Підзаголовок', intro: 'Вступ', head: 'Заголовок', items: 'Пункт', instruction_uk: 'Завдання для учня', eyebrow: 'Напис угорі', goal: 'Мета', prompt_uk: 'Завдання', reply: 'Відповідь', h: 'Підказка', c: 'Підпис', model: 'Зразок', lead: 'Вступ', k: 'Текст', u: 'Переклад' };

/** Вікно показує лише частину файлу (?part=…): розділ іспиту чи половину презентації */
function inPart(v: Json, path: (string | number)[], part?: string | null): boolean {
  if (!part) return true;
  const [top, i] = path;
  if (Array.isArray(v.sections)) return v.sections.some((x: Json) => x.id === part) ? top === 'sections' && v.sections[i as number]?.id === part : top !== 'sections';
  if (Array.isArray(v.slides)) return top === 'slides' && String(v.slides[i as number]?.part) === part;
  return true;
}

export function GenericForm({ slug, value, onChange, part }: FormProps & { part?: string | null }) {
  const t = useT();
  const list = useMemo(() => leaves(value).filter((x) => inPart(value, x.path, part)), [value, part]);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Leaf | null>(null);
  // набір збігів — на момент пошуку: поле не зникає, поки в ньому пишуть
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hits = useMemo(() => (q.trim() ? new Set(list.filter((x) => x.value.toLowerCase().includes(q.trim().toLowerCase())).map((x) => x.path.join('.'))) : null), [q]);
  const shown = hits ? list.filter((x) => hits.has(x.path.join('.'))) : list;
  return (
    <div className="le-form">
      <p className="le-note">{t('Тут можна змінити будь-який напис цієї вправи. Відповідь має збігатися з варіантом слово в слово.')}</p>
      {list.length > 12 && <input className="ww-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Знайти напис')} aria-label={t('Знайти напис')} />}
      <div className="le-leaves">
        {shown.map((x) => {
          const img = /image_url|photo|img/i.test(x.label);
          return (
            <Field key={x.path.join('.')} label={t(NAMES[x.label] ?? x.label.replace(/_/g, ' '))}>
              {img ? (
                <button type="button" className="le-pic" onClick={() => setPick(x)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={x.value} alt="" />
                  <span>{t('Замінити')}</span>
                </button>
              ) : (
                <Grow value={x.value} onChange={(v) => onChange(setAt(value, x.path, v))} />
              )}
            </Field>
          );
        })}
      </div>
      {pick && (
        <ImageDialog
          slug={slug}
          onClose={() => setPick(null)}
          onPick={(p) => {
            onChange(setAt(value, pick.path, p.src));
            setPick(null);
          }}
        />
      )}
    </div>
  );
}
