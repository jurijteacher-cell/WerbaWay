import { readFileSync, existsSync, readdirSync } from 'fs';
import path from 'path';
import { localizeExercise } from '@/lib/content-locale';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/config';
import type {
  FlipTaskExercise,
  GrammarBoardExercise,
  GrammarPyramidExercise,
  GrammarPyramidItem,
  HomeworkExercise,
  PictureSetExercise,
  QueueExerciseBundle,
  VocabCardsExercise,
} from './queue-types';

const ROOT = path.join(process.cwd(), 'src/content/queue-published');
function readJson<T>(file: string, locale: Locale = DEFAULT_LOCALE): T | null {
  const full = path.join(ROOT, file);
  if (!existsSync(full)) return null;
  return localizeExercise(file, JSON.parse(readFileSync(full, 'utf8')) as T, locale);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeVocab(raw: any): VocabCardsExercise {
  return {
    lesson_id: raw.lesson_id,
    exercise_type: 'vocab-cards',
    title: raw.title,
    instructions: raw.instructions ?? raw.instruction,
    groups: raw.groups,
    meta: raw.meta ?? (raw.estimated_minutes ? { estimated_minutes: raw.estimated_minutes } : undefined),
    items: (raw.items ?? []).map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (it: any, i: number) => ({
        id: it.id ?? i + 1,
        term: it.term,
        definition: it.definition,
        example_sentence: it.example_sentence ?? it.example ?? '',
        part_of_speech: it.part_of_speech,
        translation_uk: it.translation_uk,
        group: it.group,
      })
    ),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizePictures(raw: any): PictureSetExercise {
  return {
    lesson_id: raw.lesson_id,
    exercise_type: 'picture-set',
    title: raw.title,
    instructions: raw.instructions ?? raw.instruction,
    image_constraints: raw.image_constraints,
    layout: raw.layout,
    phrase_bank: raw.phrase_bank,
    items: (raw.items ?? []).map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (it: any, i: number) => {
        const images = Array.isArray(it.images)
          ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
            it.images.map((img: any) => ({
              role: img.role,
              image_keywords: img.image_keywords,
              alt: img.alt,
              image_url: img.image_url,
            }))
          : undefined;
        return {
          id: it.id ?? i + 1,
          label: it.label,
          note: it.note,
          image_keywords: it.image_keywords ?? images?.[0]?.image_keywords,
          question: it.question,
          alt: it.alt ?? images?.[0]?.alt,
          image_url: it.image_url ?? images?.[0]?.image_url,
          images,
        };
      }
    ),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeFlip(raw: any): FlipTaskExercise {
  return {
    lesson_id: raw.lesson_id,
    exercise_type: 'flip-task',
    title: raw.title,
    instructions: raw.instructions ?? raw.instruction,
    instructions_uk: raw.instructions_uk ?? raw.instruction_uk,
    items: (raw.items ?? []).map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (it: any, i: number) => ({
        id: it.id ?? i + 1,
        mode: it.mode,
        front_title: it.front_title,
        back_scenario: it.back_scenario,
        back_checklist: it.back_checklist ?? [],
        audio_url: it.audio_url,
        model_dialogue: it.model_dialogue,
      })
    ),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeGrammarItem(it: any, i: number): GrammarPyramidItem {
  const base = normalizeGrammarItemCore(it, i);
  if (typeof it?.grammar_point === 'string') base.grammar_point = it.grammar_point;
  if (typeof it?.hint === 'string') base.hint = it.hint;
  if (it?.image_url) {
    base.image_url = it.image_url;
    base.image_alt = it.image_alt ?? it.alt;
    base.image_credit = it.image_credit ?? it.credit;
  }
  return base;
}

/**
 * Several correct answers: `"answer": ["na", "w"]` (first = model answer) and/or `"accept": [...]`.
 * Everything is folded into `answer` (string) + `accept` (other correct variants) for the components.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function answerSet(rawAnswer: any, rawAccept: any): { answer?: string; accept?: string[] } {
  const list = Array.isArray(rawAnswer) ? rawAnswer.map(String) : rawAnswer == null ? [] : [rawAnswer];
  const extra = Array.isArray(rawAccept) ? rawAccept.map(String) : [];
  const [answer, ...rest] = list;
  const accept = [...rest, ...extra].filter((a, i, arr) => a !== answer && arr.indexOf(a) === i);
  return { answer, accept: accept.length ? accept : undefined };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeGrammarItemCore(it: any, i: number): GrammarPyramidItem {
  const id = it.id ?? i + 1;
  if (it.left != null && it.right != null) {
    const { answer, accept } = answerSet(it.right, it.accept);
    return { id, prompt: it.left, answer, accept };
  }
  if (Array.isArray(it.answer) || Array.isArray(it.right)) {
    it = { ...it, ...answerSet(it.answer, it.accept) };
  }
  if (it.statement != null && typeof it.answer === 'boolean') {
    return {
      id,
      sentence: it.statement,
      prompt: it.statement,
      answer: it.answer ? 'Prawda' : 'Fałsz',
      options: ['Prawda', 'Fałsz'],
      explanation: it.explanation,
    };
  }
  if (it.text != null) {
    return {
      id,
      sentence: it.text,
      answer: it.answer,
      options: it.options,
      explanation: it.explanation,
      accept: it.accept,
    };
  }
  if (it.prompt != null && it.words == null) {
    return {
      id,
      prompt: it.prompt,
      answer: it.answer,
      answer_hint: it.answer_hint ?? it.answer,
      accept: it.accept,
    };
  }
  return {
    id,
    prompt: it.prompt,
    answer: it.answer,
    answer_hint: it.answer_hint,
    sentence: it.sentence,
    words: it.words,
    options: it.options,
    explanation: it.explanation,
    accept: it.accept,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeGrammar(raw: any): GrammarPyramidExercise {
  if (Array.isArray(raw.levels)) {
    return {
      lesson_id: raw.lesson_id,
      exercise_type: raw.exercise_type,
      title: raw.title,
      instructions: raw.instructions ?? raw.instruction,
      eyebrow: raw.eyebrow,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      levels: raw.levels.map((l: any, i: number) => ({
        level: l.level ?? i + 1,
        name: l.name,
        task_type: l.task_type,
        instruction: l.instruction,
        block_id: l.block_id,
        text: l.text,
        bank: Array.isArray(l.bank) ? l.bank : undefined,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        items: (l.items ?? []).map((it: any, j: number) => normalizeGrammarItem(it, j)),
      })),
    };
  }

  const blocks = raw.blocks ?? [];
  return {
    lesson_id: raw.lesson_id,
    exercise_type: raw.exercise_type,
    title: raw.title,
    instructions: raw.instructions ?? raw.instruction,
    instructions_uk: raw.instructions_uk ?? raw.instruction_uk,
    eyebrow: raw.eyebrow,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    levels: blocks.map((b: any, i: number) => {
      let taskType = b.exercise_type ?? 'fill-in-blank';
      const first = b.items?.[0];
      // prompt/answer without words → transform-style open check
      if (taskType === 'sentence-building' && first?.prompt && !first?.words) {
        taskType = 'text-transform';
      }
      // drag bank → chip picker fill-in-blank (same UX as notebook prototype)
      // (cloze-text / ordering мають власний банк і власний вигляд — не перетворюємо)
      const ownLayout = taskType === 'cloze-text' || taskType === 'ordering';
      const isBankBlock = !ownLayout && (taskType === 'drag-and-drop' || (Array.isArray(b.bank) && b.bank.length > 0));
      if (taskType === 'drag-and-drop') {
        taskType = 'fill-in-blank';
      }
      const bank: string[] | undefined = Array.isArray(b.bank) ? b.bank : undefined;
      // bank must include answers + traps; salvage if Claude left only traps.
      // Only for real bank blocks: a plain "wpisz" fill-in-blank stays a text input,
      // otherwise every item gets the answers of all other items as chips.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const answerWords = (b.items ?? [])
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((it: any) => (typeof it?.answer === 'string' ? it.answer : null))
        .filter((w: string | null): w is string => Boolean(w));
      const chipBank = isBankBlock
        ? Array.from(new Set([...(bank ?? []), ...answerWords]))
        : undefined;
      return {
        level: i + 1,
        name: b.title ?? `Poziom ${i + 1}`,
        task_type: taskType,
        instruction: b.instruction,
        instruction_uk: b.instruction_uk,
        diacritics: b.diacritics === 'strict' ? 'strict' : undefined,
        letter_case: b.letter_case === 'strict' ? 'strict' : undefined,
        block_id: b.block_id,
        text: ownLayout ? b.text : undefined,
        bank: ownLayout && Array.isArray(b.bank) ? b.bank : undefined,
        // спільний банк для всіх речень: правильно використане слово зникає з інших речень
        shared_bank: chipBank?.length ? chipBank : undefined,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        items: (b.items ?? []).map((it: any, j: number) => {
          const normalized = normalizeGrammarItem(it, j);
          if (chipBank?.length && !normalized.options?.length && normalized.sentence) {
            return { ...normalized, options: chipBank };
          }
          return normalized;
        }),
      };
    }),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeGrammarBoard(raw: any): GrammarBoardExercise {
  return {
    lesson_id: raw.lesson_id,
    exercise_type: 'grammar-board',
    title: raw.title,
    instructions: raw.instructions ?? raw.instruction,
    layout: raw.layout,
    columns: raw.columns,
    style: raw.style,
    sections: raw.sections,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    cards: (raw.cards ?? []).map((c: any, i: number) => ({
      id: c.id ?? i + 1,
      number: c.number ?? i + 1,
      section: c.section,
      color_group: c.color_group,
      rubric: c.rubric,
      lead: c.lead,
      rows: c.rows,
      sticker: c.sticker,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tasks: (c.tasks ?? []).map((t: any) => ({
        task_id: t.task_id,
        exercise_type: t.exercise_type,
        instruction: t.instruction,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        items: (t.items ?? []).map((it: any, j: number) => {
          // matching: left/right → prompt/answer (same as grammar pyramid)
          const prompt = it.prompt ?? it.left ?? it.text ?? it.sentence;
          const set =
            typeof it.answer === 'boolean' ? { answer: String(it.answer), accept: undefined } : answerSet(it.answer ?? it.right, it.accept);
          const answer = set.answer;
          return {
            accept: set.accept,
            id: it.id ?? j + 1,
            text: it.text,
            sentence: it.sentence,
            prompt,
            left: it.left,
            right: it.right,
            answer,
            options: it.options,
            explanation: it.explanation,
          };
        }),
      })),
    })),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeHw(raw: any): HomeworkExercise {
  if (Array.isArray(raw.blocks)) {
    const grammar = normalizeGrammar(raw);
    return {
      lesson_id: raw.lesson_id,
      exercise_type: raw.exercise_type,
      title: raw.title,
      instructions: raw.instructions ?? raw.instruction,
      instructions_uk: raw.instructions_uk ?? raw.instruction_uk,
      eyebrow: raw.eyebrow,
      levels: grammar.levels,
    };
  }
  return {
    lesson_id: raw.lesson_id,
    exercise_type: raw.exercise_type,
    title: raw.title,
    instructions: raw.instructions ?? raw.instruction,
    instructions_uk: raw.instructions_uk ?? raw.instruction_uk,
    vocab_review: raw.vocab_review,
    video: raw.video,
    grammar_exercises: raw.grammar_exercises,
    writing_task: raw.writing_task,
  };
}

export function getQueueBundle(lessonId: string, locale: Locale = DEFAULT_LOCALE): QueueExerciseBundle | null {
  const vocabRaw = readJson<unknown>(`${lessonId}-vocab.json`, locale);
  const picturesRaw = readJson<unknown>(`${lessonId}-pictures.json`, locale);
  const commRaw = readJson<unknown>(`${lessonId}-comm-tasks.json`, locale);
  const grammarBoardRaw = readJson<unknown>(`${lessonId}-grammar-board.json`, locale);
  const grammarRaw = readJson<unknown>(`${lessonId}-grammar.json`, locale);
  const hwRaw = readJson<unknown>(`${lessonId}-hw.json`, locale);
  // pictures + grammar(+board) optional (e.g. RU copies without tryb rozkazujący)
  if (!vocabRaw || !commRaw || !hwRaw) return null;
  return {
    vocab: normalizeVocab(vocabRaw),
    pictures: picturesRaw ? normalizePictures(picturesRaw) : undefined,
    commTasks: normalizeFlip(commRaw),
    grammarBoard: grammarBoardRaw ? normalizeGrammarBoard(grammarBoardRaw) : undefined,
    grammar: grammarRaw ? normalizeGrammar(grammarRaw) : undefined,
    hw: normalizeHw(hwRaw),
  };
}

/** Лише граматика: особиста міні-лекція (`personal: true`) не має ні слів, ні карток, ні ДЗ */
export function getQueueGrammar(lessonId: string, locale: Locale = DEFAULT_LOCALE): GrammarPyramidExercise | null {
  const raw = readJson<unknown>(`${lessonId}-grammar.json`, locale);
  return raw ? normalizeGrammar(raw) : null;
}

export function listPublishedLessonIds(): string[] {
  if (!existsSync(ROOT)) return [];
  const files = readdirSync(ROOT);
  const ids = new Set<string>();
  for (const f of files) {
    const m = f.match(/^(.+)-vocab\.json$/);
    if (m) ids.add(m[1]);
  }
  return [...ids];
}

/**
 * Що з уроку можна відкрити в класі як окрему вправу. Слайди лежать у трьох місцях (як шукає /slides).
 * Без цього клас пропонував «Слайди» кожному уроку, і учень бачив 404.
 */
export function classEmbedsFor(lessonId: string): string[] {
  const has = (f: string) => existsSync(path.join(ROOT, f));
  const out: string[] = [];
  const slides =
    has(`${lessonId}-slides.json`) ||
    existsSync(path.join(process.cwd(), 'public/slides', `${lessonId}.json`)) ||
    ['pending', 'published'].some((d) =>
      existsSync(path.join(process.cwd(), 'content-queue/lectures', d, lessonId, `${lessonId}-slides.json`))
    );
  if (slides) out.push('slides');
  for (const t of ['grammar', 'vocab', 'comm-tasks', 'hw', 'exam']) if (has(`${lessonId}-${t}.json`)) out.push(t);
  return out;
}
