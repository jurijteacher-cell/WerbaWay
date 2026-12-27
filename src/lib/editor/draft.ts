import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { previewFiles } from './server';
import { syncContent, withDraft, type Files } from '@/lib/pages/store';

type Reader = <T>(fn: () => T) => T;

/**
 * Для вікон вправ (/embed/…): звичайному відвідувачу — опубліковане, а з `?draft=<slug лекції>` викладачеві —
 * його чернетка (перегляд у редакторі). Без прав параметр просто нічого не змінює.
 */
export async function contentFor(slug?: string | string[]): Promise<Reader> {
  await syncContent();
  const files = typeof slug === 'string' && slug ? await loadDraftFiles(slug) : null;
  return (fn) => withDraft(files, fn);
}

/** RLS віддає рядок лише викладачеві */
export async function loadDraftFiles(slug: string): Promise<Files | null> {
  const { data } = await createClient().from('lecture_drafts').select('files').eq('slug', slug).maybeSingle();
  return data ? previewFiles(data.files as Files) : null;
}
