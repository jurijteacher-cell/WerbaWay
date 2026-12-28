import { canCache, contentExists, onContentChange, readContent } from '@/lib/pages/store';
import path from 'path';
import { parseBlockIds } from '@/lib/block-ids';

/**
 * Які вправи (блоки JSON) показує вікно /embed/<урок>/<вид>?blocks=…&only=…
 * Одна вправа = одна сторінка (Юра, 26.12.2026): сторінки лекції діляться за цим списком.
 */
export type ExerciseBlock = { id: string; title: string; items: number };

const DIR = path.join(process.cwd(), 'src/content/queue-published');
const EMBED_RE = /^(?:https?:\/\/[^/]+)?\/embed\/([a-z0-9][a-z0-9-]*)\/([a-z-]+)(?:\?(.*))?$/;
const cache = new Map<string, ExerciseBlock[]>();
onContentChange(() => cache.clear());

type Raw = { block_id?: string; title?: string; name?: string; items?: unknown[] };

function fileBlocks(lesson: string, kind: string): ExerciseBlock[] {
  const k = `${lesson}-${kind}`;
  const hit = cache.get(k);
  if (hit && canCache()) return hit;
  let out: ExerciseBlock[] = [];
  const f = path.join(DIR, `${k}.json`);
  if (contentExists(f)) {
    try {
      const d = JSON.parse(readContent(f)) as { blocks?: Raw[]; levels?: Raw[] };
      // без block_id — той самий запасний id, що в GrammarPyramid
      out = (d.levels ?? d.blocks ?? []).map((b, i) => ({ id: b.block_id ?? `g${i + 1}`, title: b.title ?? b.name ?? '', items: b.items?.length ?? 0 }));
    } catch {
      out = [];
    }
  }
  if (canCache()) cache.set(k, out);
  return out;
}

/** `?only=` (одна вправа зі спільного вікна) важливіше за `?blocks=`; null — вікно показує все */
export function windowBlockIds(src: string): string[] | null {
  const q = new URLSearchParams(EMBED_RE.exec(src)?.[3] ?? '');
  const only = q.get('only');
  return only ? [only] : parseBlockIds(q.get('blocks') ?? undefined) ?? null;
}

export function exerciseBlocks(src: string): ExerciseBlock[] {
  const m = EMBED_RE.exec(src);
  if (!m || !['grammar', 'hw', 'exam', 'pisanie'].includes(m[2])) return [];
  const ids = windowBlockIds(src);
  return fileBlocks(m[1], m[2]).filter((b) => !ids || ids.includes(b.id));
}
