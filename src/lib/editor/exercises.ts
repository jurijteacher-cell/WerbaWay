import type { Json } from './model';

/**
 * Вправи в редакторі лекцій: які типи можна створити, порожні заготовки, перевірка й підготовка до публікації.
 * Схеми — docs/CONTENT_SPEC.md. Поля, яких форма не показує, лишаються в JSON без змін.
 */

export type ExType =
  | 'choice'
  | 'write'
  | 'bank'
  | 'cloze'
  | 'matching'
  | 'true-false'
  | 'ordering'
  | 'build'
  | 'transform'
  | 'other';

export type ExDef = { type: ExType; icon: string; name: string; hint: string; title: string; instruction: string };

/** Меню «Вправа». title / instruction — польською: їх бачить учень */
export const EX_DEFS: ExDef[] = [
  { type: 'choice', icon: '🔘', name: 'Вибрати відповідь', hint: 'речення з пропуском і варіанти', title: 'Wybierz odpowiedź', instruction: 'Wybierz dobrą odpowiedź.' },
  { type: 'write', icon: '✍️', name: 'Вписати слово', hint: 'речення з пропуском', title: 'Wpisz słowo', instruction: 'Wpisz brakujące słowo.' },
  { type: 'bank', icon: '🧺', name: 'Слова з банку', hint: 'слова над реченнями, кожне раз', title: 'Wstaw słowa', instruction: 'Wstaw słowa z ramki.' },
  { type: 'cloze', icon: '📄', name: 'Текст із пропусками', hint: 'один зв’язний текст', title: 'Uzupełnij tekst', instruction: 'Uzupełnij tekst.' },
  { type: 'matching', icon: '🔗', name: 'З’єднати пари', hint: 'слово — опис', title: 'Połącz w pary', instruction: 'Połącz pary.' },
  { type: 'true-false', icon: '⚖️', name: 'Правда чи ні', hint: 'твердження до тексту', title: 'Prawda czy fałsz?', instruction: 'Zdecyduj: prawda czy fałsz.' },
  { type: 'ordering', icon: '🔢', name: 'Розставити по порядку', hint: 'події одна за одною', title: 'Ułóż w kolejności', instruction: 'Ułóż zdania w dobrej kolejności.' },
  { type: 'build', icon: '🧱', name: 'Скласти речення', hint: 'слова врозкид', title: 'Ułóż zdanie', instruction: 'Ułóż zdanie ze słów.' },
  { type: 'transform', icon: '🔁', name: 'Перетворити речення', hint: 'було — стало, виправ помилку', title: 'Zmień zdanie', instruction: 'Napisz zdanie jeszcze raz.' },
];

export function typeOf(b: Json): ExType {
  const items: Json[] = b.items ?? [];
  const kind = b.exercise_type ?? b.task_type;
  if (!Array.isArray(b.items)) return 'other';
  switch (kind) {
    case 'fill-in-blank':
      if (items.some((x) => typeof (x.text ?? x.sentence) !== 'string')) return 'other';
      if (Array.isArray(b.bank) && b.bank.length) return 'bank';
      return items.some((x) => x.options?.length) ? 'choice' : 'write';
    case 'drag-and-drop':
      return items.some((x) => typeof x.text !== 'string') ? 'other' : 'bank';
    case 'cloze-text':
      return typeof b.text === 'string' ? 'cloze' : 'other';
    case 'matching':
      return items.every((x) => x.left != null && x.right != null) ? 'matching' : 'other';
    case 'true-false':
      return items.every((x) => typeof x.statement === 'string') ? 'true-false' : 'other';
    case 'ordering':
      return items.every((x) => typeof x.prompt === 'string') ? 'ordering' : 'other';
    case 'sentence-building':
      return items.some((x) => Array.isArray(x.words)) || items.every((x) => x.prompt == null) ? 'build' : 'transform';
    default:
      return 'other';
  }
}

const KIND: Record<Exclude<ExType, 'other'>, string> = {
  choice: 'fill-in-blank',
  write: 'fill-in-blank',
  bank: 'drag-and-drop',
  cloze: 'cloze-text',
  matching: 'matching',
  'true-false': 'true-false',
  ordering: 'ordering',
  build: 'sentence-building',
  transform: 'sentence-building',
};

export function blankItem(type: ExType, id: string, point = 'slownictwo'): Json {
  const g = { grammar_point: point };
  switch (type) {
    case 'choice':
      return { id, text: '', answer: '', options: ['', '', ''], ...g };
    case 'matching':
      return { id, left: '', right: '', ...g };
    case 'true-false':
      return { id, statement: '', answer: true, ...g };
    case 'ordering':
      return { id, prompt: '', ...g };
    case 'build':
      return { id, answer: '', words: [], ...g };
    case 'transform':
      return { id, prompt: '', answer: '', ...g };
    default:
      return { id, text: '', answer: '', ...g };
  }
}

export function blankBlock(type: Exclude<ExType, 'other'>, id: string): Json {
  const d = EX_DEFS.find((x) => x.type === type)!;
  const n = type === 'cloze' ? 0 : type === 'choice' || type === 'write' || type === 'transform' || type === 'build' ? 3 : 4;
  return {
    block_id: id,
    exercise_type: KIND[type],
    title: d.title,
    instruction: d.instruction,
    ...(type === 'bank' ? { bank: [] } : {}),
    ...(type === 'cloze' ? { text: '' } : {}),
    items: Array.from({ length: n }, (_, i) => blankItem(type, `${id}-${i + 1}`)),
  };
}

/** Перший вільний id: g1, g2… / h1, h2… */
export function freeId(used: string[], prefix: string): string {
  let max = 0;
  for (const u of used) {
    const m = u.match(new RegExp(`^${prefix}-?(\\d+)$`));
    if (m) max = Math.max(max, Number(m[1]));
  }
  let n = max + 1;
  while (used.includes(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export const nextItemId = (b: Json) => {
  const id = b.block_id ?? 'x';
  const ids = (b.items ?? []).map((x: Json) => String(x.id ?? ''));
  return freeId(ids, `${id}-`);
};

/* ── текст із пропусками: {id} ↔ [відповідь] ── */

export function clozeToEdit(b: Json): string {
  const items: Json[] = b.items ?? [];
  return String(b.text ?? '').replace(/\{([^{}]+)\}/g, (m, id) => {
    const it = items.find((x) => String(x.id) === id);
    return it ? `[${Array.isArray(it.answer) ? it.answer[0] : it.answer}]` : m;
  });
}

/** […] у цитаті — не пропуск: у дужках має бути хоч одна літера чи цифра */
const GAP_RE = /\[((?=[^\]\n]*[\p{L}\p{N}])[^[\]\n]+)\]/gu;

/** Пропуски в дужках → {id} і пункти; ті самі відповіді зберігають свої id, варіанти й пояснення */
export function clozeFromEdit(b: Json, edited: string): Json {
  const old: Json[] = b.items ?? [];
  const answers = [...edited.matchAll(GAP_RE)].map((m) => m[1].trim());
  const first = (x: Json) => String(Array.isArray(x.answer) ? x.answer[0] : x.answer);
  const left = [...old];
  const take = (i: number) => (i < 0 ? undefined : left.splice(i, 1)[0]);
  // спершу точні збіги за відповіддю, потім за місцем
  const got: (Json | undefined)[] = answers.map((a) => take(left.findIndex((x) => first(x) === a)));
  const same = answers.length === old.length;
  const items: Json[] = [];
  answers.forEach((a, i) => {
    let it = got[i];
    if (!it && same && left.includes(old[i])) {
      const src = take(left.indexOf(old[i]))!;
      it = { ...src, answer: a, ...(src.options ? { options: src.options.map((o: string) => (o === first(src) ? a : o)) } : {}) };
    }
    items.push(it ?? { id: '', answer: a, grammar_point: old[0]?.grammar_point ?? 'slownictwo' });
  });
  // id пропусків не повторюємо: на них тримаються відповіді учнів
  const all = { ...b, items: [...old, ...items.filter((x) => x.id)] };
  for (const it of items) {
    if (it.id) continue;
    it.id = nextItemId(all);
    all.items.push(it);
  }
  let k = 0;
  return { ...b, text: edited.replace(GAP_RE, () => `{${items[k++].id}}`), items };
}

export const GAP = '___';

/* ── перевірка ── */

export type Problem = { item?: string; text: string };
const empty = (s: unknown) => !String(s ?? '').trim();
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();

/** Чого бракує, щоб учень міг зробити вправу. Порожньо — вправу можна публікувати. */
export function problems(b: Json): Problem[] {
  const out: Problem[] = [];
  const type = typeOf(b);
  if (type === 'other') return out;
  const items: Json[] = b.items ?? [];
  if (empty(b.title ?? b.name)) out.push({ text: 'Немає назви вправи.' });
  if (type === 'cloze' && !items.length) out.push({ text: 'У тексті немає жодного пропуску.' });
  else if (!items.length) out.push({ text: 'У вправі немає жодного пункту.' });
  if ((type === 'matching' || type === 'ordering') && items.length === 1) out.push({ text: 'Потрібно щонайменше два пункти.' });
  items.forEach((it, i) => {
    const add = (text: string) => out.push({ item: String(it.id), text: `${i + 1}. ${text}` });
    if (type === 'matching') {
      if (empty(it.left) || empty(it.right)) add('Заповни обидві частини пари.');
      return;
    }
    if (type === 'true-false') return void (empty(it.statement) && add('Немає твердження.'));
    if (type === 'ordering') return void (empty(it.prompt) && add('Порожній рядок.'));
    if (['choice', 'write', 'bank'].includes(type)) {
      const text = it.text ?? it.sentence;
      if (empty(text)) return add('Немає речення.');
      if (!/_{2,}/.test(text) && type !== 'choice') add('У реченні немає пропуску ___.');
    }
    if (type === 'transform' && empty(it.prompt)) add('Немає речення, яке треба змінити.');
    if (empty(Array.isArray(it.answer) ? it.answer[0] : it.answer)) return add('Немає правильної відповіді.');
    if (it.options) {
      const opts = (it.options ?? []).filter((o: string) => !empty(o));
      const ans = (Array.isArray(it.answer) ? it.answer : [it.answer]).map(String);
      if (opts.length < 2) add('Потрібно щонайменше два варіанти.');
      else if (!ans.every((a: string) => opts.includes(a))) add('Познач правильний варіант.');
      if (new Set(opts.map((o: string) => o.trim())).size !== opts.length) add('Два однакові варіанти.');
    }
  });
  if (type === 'matching' && new Set(items.map((x) => norm(x.right))).size !== items.length && items.every((x) => !empty(x.right)))
    out.push({ text: 'Два однакові описи: учень не зможе їх розрізнити.' });
  return out;
}

/* ── підготовка до публікації ── */

function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  return () => {
    h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    return h / 4294967296;
  };
}

export function shuffled<T>(xs: T[], seed: string): T[] {
  const a = [...xs];
  const r = rng(seed);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const wordsOf = (sentence: string) => sentence.trim().split(/\s+/).filter(Boolean);

/**
 * Прибирає порожнє, складає банк і слова, розкидає варіанти: правильна відповідь не має стояти
 * завжди першою (LESSON_PROTOCOL §6). Викликається лише для вправ, які змінили в редакторі.
 */
export function finishBlock(b: Json): Json {
  const type = typeOf(b);
  if (type === 'other') return b;
  let items: Json[] = (b.items ?? []).map((x: Json) => {
    const it = { ...x };
    if (it.options) {
      it.options = it.options.map((o: string) => String(o).trim()).filter(Boolean);
      if (!it.options.length) delete it.options;
    }
    if (it.accept) {
      it.accept = it.accept.map((o: string) => String(o).trim()).filter(Boolean);
      if (!it.accept.length) delete it.accept;
    }
    for (const k of ['explanation', 'hint', 'image_url', 'image_alt', 'image_credit']) if (it[k] === '') delete it[k];
    if (type === 'build') {
      const want = wordsOf(String((Array.isArray(it.answer) ? it.answer[0] : it.answer) ?? ''));
      // плитки можуть бути зі словосполучень і без крапки: переробляємо лише тоді, коли змінились самі слова
      const bag = (x: string[]) => (x.join(' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).sort().join(' ');
      if (!it.words?.length || (bag(it.words) !== bag(want) && !it.prompt)) {
        let w = shuffled(want, String(it.id));
        if (w.join(' ') === want.join(' ')) w = [...want.slice(1), ...want.slice(0, 1)];
        it.words = w;
      }
    }
    return it;
  });
  const withOpts = items.filter((x) => x.options?.length > 1 && typeof x.answer === 'string');
  const places = withOpts.map((x) => x.options.indexOf(x.answer));
  // усі на одному місці — видно, де правильна
  if (withOpts.length > 1 && new Set(places).size === 1) {
    items = items.map((x, i) => {
      if (!(x.options?.length > 1) || typeof x.answer !== 'string') return x;
      const rest = shuffled(x.options.filter((o: string) => o !== x.answer), `${x.id}r`);
      const k = (i + Math.floor(rng(String(b.block_id))() * 7)) % x.options.length;
      return { ...x, options: [...rest.slice(0, k), x.answer, ...rest.slice(k)] };
    });
  }
  const out: Json = { ...b, items };
  if (type === 'bank') {
    const ans = items.flatMap((x) => (Array.isArray(x.answer) ? x.answer : [x.answer])).map(String);
    const extra = (b.bank ?? []).map((x: string) => String(x).trim()).filter((x: string) => x && !ans.includes(x));
    const same = (b.bank ?? []).length === new Set([...ans, ...extra]).size && ans.every((a) => b.bank.includes(a));
    out.bank = same ? b.bank : shuffled([...new Set([...ans, ...extra])], String(b.block_id));
  }
  return out;
}

/** JSON так, як він був записаний у файлі (відступ, кінцевий рядок) — щоб у git змінилося лише потрібне */
export function stringifyLike(prev: string | null, json: unknown): string {
  const indent = prev?.match(/^\{\n( +)/)?.[1].length ?? 2;
  const nl = prev == null || prev.endsWith('\n') ? '\n' : '';
  return JSON.stringify(json, null, indent) + nl;
}

/* ── файли слів, карток і фото ── */

export function blankFile(lesson: string, kind: string, title: string): Json {
  const id = { lesson_id: lesson };
  switch (kind) {
    case 'vocab':
      return { ...id, exercise_type: 'vocab-cards', title: 'Słownictwo', instruction: 'Przeczytaj słowo i przykład, potem sprawdź tłumaczenie.', groups: [], items: [1, 2, 3].map((n) => blankWord(`v0${n}`)) };
    case 'comm-tasks':
      return { ...id, exercise_type: 'flip-task', title: 'Zadania komunikacyjne', instruction: 'Przeczytaj sytuację i rozmawiaj.', items: [blankTask('c1')] };
    case 'pictures':
      return { ...id, exercise_type: 'picture-set', title: 'Opisz zdjęcia', instruction: 'Opisz zdjęcia. Odpowiedz na pytania.', phrase_bank: [], items: [blankPicture('p1')] };
    default:
      return { ...id, exercise_type: 'fill-in-blank', title: kind === 'hw' ? 'Praca domowa' : title, instruction: 'Zrób ćwiczenia po kolei.', blocks: [] };
  }
}
export const blankWord = (id: string, group = ''): Json => ({ id, term: '', group, definition: '', example: '', translation_uk: '' });
export const blankTask = (id: string): Json => ({ id, mode: 'play', front_title: '', back_scenario: '', back_checklist: [] });
export const blankPicture = (id: string): Json => ({ id, question: '', image_url: '', alt: '' });

export function fileProblems(kind: string, f: Json): Problem[] {
  const out: Problem[] = [];
  const items: Json[] = f.items ?? [];
  const need = (field: string, text: string) => items.forEach((x, i) => empty(x[field]) && out.push({ item: String(x.id), text: `${i + 1}. ${text}` }));
  if (['vocab', 'comm-tasks', 'pictures'].includes(kind) && !items.length) out.push({ text: 'Немає жодної картки.' });
  if (kind === 'vocab') {
    need('term', 'Немає слова.');
    items.forEach((x, i) => empty(x.translation_uk) && empty(x.translation_en) && empty(x.definition) && out.push({ item: String(x.id), text: `${i + 1}. Немає перекладу.` }));
  }
  if (kind === 'comm-tasks') {
    need('front_title', 'Немає назви картки.');
    need('back_scenario', 'Немає ситуації.');
  }
  if (kind === 'pictures') {
    items.forEach((x, i) => (Array.isArray(x.images) ? x.images : [x]).some((p: Json) => empty(p.image_url)) && out.push({ item: String(x.id), text: `${i + 1}. Немає фото.` }));
    need('question', 'Немає запитання.');
  }
  return out;
}

export function finishFile(kind: string, f: Json): Json {
  if (kind === 'vocab') {
    const groups = [...new Set((f.items ?? []).map((x: Json) => String(x.group ?? '').trim()).filter(Boolean))];
    // порядок груп — як був, нові в кінці
    const old = (f.groups ?? []).filter((g: string) => groups.includes(g));
    return { ...f, groups: [...old, ...groups.filter((g) => !old.includes(g))] };
  }
  const full = (xs: string[]) => xs.map((x) => String(x).trim()).filter(Boolean);
  if (kind === 'comm-tasks') {
    return {
      ...f,
      items: (f.items ?? []).map((x: Json) => ({
        ...x,
        back_checklist: full(x.back_checklist ?? []),
        ...(x.model_dialogue ? { model_dialogue: x.model_dialogue.filter((l: Json) => !empty(l.line ?? l.text)) } : {}),
      })),
    };
  }
  if (kind === 'pictures') {
    return { ...f, phrase_bank: full(f.phrase_bank ?? []), items: (f.items ?? []).map((x: Json) => (x.label === '' ? { ...x, label: undefined } : x)) };
  }
  return f;
}
