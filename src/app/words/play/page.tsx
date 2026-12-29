import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { listPages } from '@/lib/pages/pages';
import { getLocale } from '@/i18n/server';
import { localeChosen } from '@/i18n/explicit';
import { isEnglishDeck, loadDeck, type Word, type WordStat } from '@/lib/words';
import { MY_SLUG } from '@/lib/my-words';
import { loadPassedVocab } from '@/lib/vocab-passed';
import { loadMyDecks } from '@/lib/word-i18n';
import { t } from '@/i18n/server';
import { WordGame } from '@/components/words/WordGame';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

export default async function PlayPage({ searchParams }: { searchParams?: { decks?: string; mode?: string; unknown?: string } }) {
  await syncContent();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent('/words')}`);

  const asked = (searchParams?.decks ?? '').split(',').filter(Boolean).slice(0, 20);
  // Учневі — лише колоди лекцій, де пройдено слова (як у папці «Слова»); викладач бачить усі
  const [{ data: profile }, { data: done }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('lesson_progress').select('lesson_slug').eq('student_id', user.id),
  ]);
  const vocabAt = profile?.role === 'teacher' ? new Map<string, string>() : await loadPassedVocab(supabase, user.id);
  const allowed = new Set([...(done ?? []).map((r) => r.lesson_slug as string), ...vocabAt.keys()]);
  const mineAsked = asked.filter((s) => MY_SLUG.test(s));
  const lectureAsked = asked.filter((s) => !MY_SLUG.test(s));
  const slugs = [...(profile?.role === 'teacher' ? lectureAsked : lectureAsked.filter((s) => allowed.has(s))), ...mineAsked];
  const myDecks = new Map((mineAsked.length ? await loadMyDecks(supabase, user.id, (n) => t('Мої слова · {n}', { n }), getLocale()) : []).map((d) => [d.slug, d]));
  const titles = new Map(listPages(getLocale()).map((p) => [p.slug, p.title]));
  // Англомовний учень, який мови сайту не обирав (типова — укр.), бачить англійський переклад, як у своїх лекціях
  const keepSource =
    profile?.role !== 'teacher' && getLocale() === 'uk' && !localeChosen() && allowed.size > 0 && [...allowed].every(isEnglishDeck);
  const words: Word[] = [];
  const names: string[] = [];
  for (const s of slugs) {
    const d = MY_SLUG.test(s) ? myDecks.get(s) ?? null : loadDeck(s, titles.get(s), getLocale(), keepSource);
    if (d) {
      words.push(...d.words);
      names.push(d.title);
    }
  }
  if (!words.length) redirect('/words');

  const { data: vp } = await supabase
    .from('vocab_progress')
    .select('lesson_slug, word_id, known, seen, correct')
    .eq('student_id', user.id)
    .in('lesson_slug', slugs);
  const stats: Record<string, WordStat> = {};
  for (const r of vp ?? [])
    stats[`${r.lesson_slug}:${r.word_id}`] = { known: !!r.known, seen: Number(r.seen) || 0, correct: Number(r.correct) || 0 };

  const mode = searchParams?.mode === 'match' || searchParams?.mode === 'quiz' ? searchParams.mode : 'cards';
  return <WordGame words={words} deckNames={names} initialStats={stats} initialMode={mode} initialUnknown={searchParams?.unknown === '1' && words.some((w) => !stats[w.key]?.known)} />;
}
