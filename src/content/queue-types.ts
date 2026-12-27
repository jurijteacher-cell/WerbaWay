/** Types for content-queue exercise JSON (Claude handoff → LMS embeds). */

export type VocabCardsExercise = {
  lesson_id: string;
  exercise_type: 'vocab-cards';
  title: string;
  instructions?: string;
  groups?: string[];
  items: {
    id: number | string;
    term: string;
    definition: string;
    example_sentence: string;
    part_of_speech?: string;
    translation_uk?: string;
    group?: string;
  }[];
  meta?: { estimated_minutes?: number };
};

export type PicturePairImage = {
  role?: string;
  image_keywords?: string;
  alt?: string;
  image_url?: string;
};

export type PictureSetExercise = {
  lesson_id: string;
  exercise_type: 'picture-set';
  title: string;
  instructions?: string;
  image_constraints?: string;
  layout?: string;
  phrase_bank?: string[];
  items: {
    id: number | string;
    question: string;
    label?: string;
    note?: string;
    /** Legacy single-image shape */
    image_keywords?: string;
    alt?: string;
    image_url?: string;
    /** Then/now pair shape */
    images?: PicturePairImage[];
  }[];
};

export type FlipTaskDialogueLine = {
  speaker?: string;
  line?: string;
  text?: string;
};

export type FlipTaskExercise = {
  lesson_id: string;
  exercise_type: 'flip-task';
  title: string;
  instructions?: string;
  instructions_uk?: string;
  items: {
    id: number | string;
    mode?: 'listen-then-play' | 'read-then-play' | string;
    front_title: string;
    back_scenario: string;
    back_checklist: string[];
    audio_url?: string;
    model_dialogue?: FlipTaskDialogueLine[];
  }[];
};

export type GrammarPyramidItem = {
  id: number | string;
  prompt?: string;
  answer?: string;
  answer_hint?: string;
  sentence?: string;
  words?: string[];
  options?: string[];
  explanation?: string;
  accept?: string[];
  /** Grammar tag from the lesson JSON — recorded with student results. */
  grammar_point?: string;
  /** Optional photo shown above the item (Unsplash URL; never cropped). */
  image_url?: string;
  image_alt?: string;
  /** e.g. "Fot. Jan Kowalski / Unsplash" */
  image_credit?: string;
  /** cloze-text: базова форма в дужках після пропуску (відміни / постав у час) */
  hint?: string;
};

export type GrammarPyramidExercise = {
  lesson_id: string;
  exercise_type: string;
  title: string;
  instructions?: string;
  instructions_uk?: string;
  /** Override notebook eyebrow (default: gramatyka) */
  eyebrow?: string;
  levels: {
    level: number;
    name: string;
    task_type: string;
    instruction?: string;
    instruction_uk?: string;
    block_id?: string;
    diacritics?: 'strict' | 'lenient';
    /** 'strict': upper/lower case must match (capital-letter spelling exercises) */
    letter_case?: 'strict' | 'lenient';
    /** cloze-text: суцільний текст із пропусками {id} (абзаци — порожній рядок) */
    text?: string;
    /** cloze-text: банк слів над текстом (довідка; правильні закреслюються) */
    bank?: string[];
    /** fill-in-blank з одним банком на всі речення (drag-and-drop): використане слово зникає з інших */
    shared_bank?: string[];
    items: GrammarPyramidItem[];
  }[];
};

export type HomeworkExercise = {
  lesson_id: string;
  exercise_type: string;
  title: string;
  instructions?: string;
  instructions_uk?: string;
  eyebrow?: string;
  /** Legacy pl-preg shape */
  vocab_review?: string;
  video?: { title: string; url: string; task: string };
  grammar_exercises?: Array<{
    id: number;
    sentence?: string;
    answer?: string;
    words?: string[];
    prompt?: string;
  }>;
  writing_task?: { type: string; prompt: string };
  /** Newer block pyramid shape (same as grammar blocks, normalized to levels) */
  levels?: GrammarPyramidExercise['levels'];
};

export type GrammarBoardTaskItem = {
  id: number | string;
  text?: string;
  sentence?: string;
  prompt?: string;
  /** matching: left side */
  left?: string;
  /** matching: right side (also used as answer) */
  right?: string;
  answer?: string;
  /** other correct answers (also from `"answer": [..]` in JSON) */
  accept?: string[];
  options?: string[];
  explanation?: string;
};

export type GrammarBoardCard = {
  id: string | number;
  number?: number;
  section?: string;
  color_group?: string;
  rubric?: string;
  lead?: string;
  rows?: string[];
  sticker?: string;
  tasks?: Array<{
    task_id: string;
    exercise_type?: string;
    instruction?: string;
    items?: GrammarBoardTaskItem[];
  }>;
};

export type GrammarBoardExercise = {
  lesson_id: string;
  exercise_type: 'grammar-board';
  title: string;
  instructions?: string;
  layout?: string;
  columns?: number;
  style?: string;
  sections?: string[];
  cards: GrammarBoardCard[];
};

export type QueueExerciseBundle = {
  vocab?: VocabCardsExercise;
  /** Optional — some lessons ship without a picture-set. */
  pictures?: PictureSetExercise;
  commTasks?: FlipTaskExercise;
  /** Optional interactive grammar board (cards + mini-tasks). */
  grammarBoard?: GrammarBoardExercise;
  /** Optional — RU / light copies may omit grammar embeds. */
  grammar?: GrammarPyramidExercise;
  hw?: HomeworkExercise;
};
