import "server-only";
import { getOpenAIClient } from "@/lib/openai";
import { loadPage } from "@/lib/pages/pages";
import { wordCount } from "@/lib/mock-exam/core";
import {
  STATE_LONG,
  STATE_SHORT,
  TELC,
  gradePart,
  type Correction,
  type CriterionGrade,
} from "@/lib/mock-exam/writing-grade";

import { isSentencesTask, targetWords } from "@/lib/writing-kind";

const LANG: Record<string, string> = {
  uk: "Ukrainian",
  ru: "Russian",
  pl: "Polish",
  en: "English",
};

/**
 * AI-перевірка будь-якого письмового завдання в лекціях і домашках «як на іспиті» (Юра, 09.12.2026).
 * Критерії ті самі, що в пробних іспитах (`mock-exam/writing-grade.ts`):
 *  - telc-уроки (`pl-telc-…`) — 4 критерії telc по 0–5;
 *  - решта — державний іспит на рівні уроку: коротка форма (≤ 60 слів або A1/A2 без ліміту) — 10 б., довга — 20 б.
 * Поріг «zdane» — 60 %, як у державному іспиті. Оцінка орієнтовна, остаточно оцінює викладач.
 */

export type WritingCheck = {
  kind: "telc" | "state";
  level: string;
  /** sentences — «напиши кілька речень»: лише граматичні й смислові помилки, без критеріїв іспиту */
  form: "short" | "long" | "telc" | "sentences";
  points: number;
  max: number;
  pct: number;
  pass: boolean;
  words: number;
  target: { min?: number; max?: number } | null;
  criteria: CriterionGrade[];
  comment: string;
  corrections: Correction[];
  improved?: string;
  model: string;
  graded_at: string;
};

export function levelOf(lessonId: string): string {
  const fromPage = loadPage(lessonId)?.meta.level;
  if (fromPage && /^[ABC][0-2]/i.test(fromPage))
    return fromPage.slice(0, 2).toUpperCase();
  const m = /-(a0|a1|a2|b1|b2|c1)-/i.exec(`-${lessonId}-`);
  if (m) return m[1].toUpperCase() === "A0" ? "A1" : m[1].toUpperCase();
  return "B1";
}

export async function checkWriting(opts: {
  lessonId: string;
  prompt: string;
  text: string;
  locale: string;
}): Promise<WritingCheck | null> {
  if (!getOpenAIClient()) return null;
  const telc = /^pl-telc-/.test(opts.lessonId);
  // telc: B1, крім уроків із `writing_level: A2` у шапці (початок курсу pl-telc-mow, Юра 10.12.2026)
  const level = telc
    ? loadPage(opts.lessonId)?.meta.writingLevel?.toUpperCase().startsWith("A2")
      ? "A2"
      : "B1"
    : levelOf(opts.lessonId);
  const target = targetWords(opts.prompt);
  const words = wordCount(opts.text);
  if (isSentencesTask(opts.prompt, words, !!target))
    return checkSentences({ ...opts, level, words });
  const ref = target?.max ?? target?.min;
  const short =
    !telc && (ref != null ? ref <= 60 : level.startsWith("A") || words < 70);
  const criteria = telc ? TELC : short ? STATE_SHORT : STATE_LONG;
  const g = await gradePart({
    examKind: telc ? "telc" : "lesson",
    level,
    criteria,
    prompt: opts.prompt,
    text: opts.text,
    target: ref,
    locale: opts.locale,
  });
  if (!g) return null;
  const points = g.criteria.reduce((n, c) => n + c.points, 0);
  const max = criteria.reduce((n, c) => n + c.max, 0);
  const pct = max ? Math.round((points / max) * 100) : 0;
  return {
    kind: telc ? "telc" : "state",
    level,
    form: telc ? "telc" : short ? "short" : "long",
    points,
    max,
    pct,
    pass: pct >= 60,
    words,
    target,
    criteria: g.criteria,
    comment: g.comment,
    corrections: g.corrections,
    improved: g.improved,
    model: "gpt-4o",
    graded_at: new Date().toISOString(),
  };
}

/**
 * М'який режим для «напиши кілька речень»: без критеріїв іспиту й без вимог до обсягу чи композиції.
 * Модель перевіряє кожне речення лише на граматику (відмінки, узгодження, вид, порядок слів, правопис)
 * і на сенс (чи відповідає на завдання, чи зрозуміло). Дрібниці на кшталт коми не роблять речення «з помилкою».
 * Бал = речення без помилок / усього; «зараховано» — від 60 %.
 */
async function checkSentences(opts: {
  lessonId: string;
  prompt: string;
  text: string;
  locale: string;
  level: string;
  words: number;
}): Promise<WritingCheck | null> {
  const client = getOpenAIClient();
  if (!client) return null;
  const lang = LANG[opts.locale] ?? "Ukrainian";
  const sys = `You check a few Polish sentences written by a learner at level ${opts.level} as a homework answer. This is NOT an exam essay:
do not judge length, structure, style, richness of vocabulary or register. Only look for:
1) grammar errors (cases, agreement, verb forms, aspect, word order that is actually wrong, spelling of words incl. Polish letters);
2) meaning errors: the sentence does not make sense, says something different than intended, or does not answer the task.
Ignore missing commas and capital letters unless they change meaning. Accept any natural, correct sentence even if it differs from what you would write.
Split the text into sentences. For each: "ok": true if no grammar or meaning error; otherwise "right": the minimally corrected sentence and "why": one short reason in ${lang} ("ти" form).
Reply ONLY with JSON: {"sentences":[{"text":string,"ok":boolean,"right"?:string,"why"?:string}], "comment": "1-2 short encouraging sentences in ${lang}"}`;
  try {
    const r = await client.chat.completions.create(
      {
        model: "gpt-4o",
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: sys },
          {
            role: "user",
            content: JSON.stringify({
              task: opts.prompt || null,
              text: opts.text,
            }),
          },
        ],
      },
      { timeout: 40_000 },
    );
    const raw = r.choices[0]?.message?.content;
    if (!raw) return null;
    const j = JSON.parse(raw) as {
      sentences?: Array<{
        text?: string;
        ok?: boolean;
        right?: string;
        why?: string;
      }>;
      comment?: string;
    };
    const sents = (j.sentences ?? []).filter((s) => s && s.text).slice(0, 40);
    if (!sents.length) return null;
    const okN = sents.filter(
      (s) => s.ok || !s.right || s.right.trim() === String(s.text).trim(),
    ).length;
    const max = sents.length;
    const pct = Math.round((okN / max) * 100);
    const corrections: Correction[] = sents
      .filter(
        (s) => !s.ok && s.right && s.right.trim() !== String(s.text).trim(),
      )
      .slice(0, 20)
      .map((s) => ({
        wrong: String(s.text).slice(0, 300),
        right: String(s.right).slice(0, 300),
        why: String(s.why ?? "").slice(0, 300),
      }));
    return {
      kind: "state",
      level: opts.level,
      form: "sentences",
      points: okN,
      max,
      pct,
      pass: pct >= 60,
      words: opts.words,
      target: null,
      criteria: [],
      comment: String(j.comment ?? "").slice(0, 800),
      corrections,
      model: "gpt-4o",
      graded_at: new Date().toISOString(),
    };
  } catch (e) {
    console.error("[writing-check] sentences failed", (e as Error).message);
    return null;
  }
}
