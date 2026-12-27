import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/pages/access';
import { getLocale, t } from '@/i18n/server';
import { GRAMMAR_LEVELS, allTopics, grammarGroups, pageMetas, topicNote, visibleTopic, type Topic } from '@/lib/grammar';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Gramatyka — Werba Way' };

const LEVEL_HINT: Record<string, string> = {
  A0: 'Перші кроки: звуки, być, mieć, числа',
  A1: 'Базові відмінки, теперішній і минулий час',
  A2: 'Вид дієслова, усі відмінки, складні речення',
  B1: 'Система: відмінки, умовний спосіб, непряма мова',
  B2: 'Пасив, дієприкметники, тонкощі синтаксису',
};

export default async function GrammarIndex() {
  await syncContent();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=/grammar');

  const locale = getLocale();
  const access = await getAccess(supabase, user.id);
  const metas = pageMetas(locale);
  const topics = allTopics()
    .map((tp) => visibleTopic(tp, access, metas, locale))
    .filter((x): x is Topic => !!x);
  const groups = grammarGroups();
  const levels = GRAMMAR_LEVELS().filter((l) => topics.some((tp) => tp.level === l));
  // наскрізна нумерація: теми йдуть від простого до складного
  const num = new Map(topics.map((tp, i) => [tp.tag, i + 1]));

  return (
    <main className="mx-auto max-w-5xl px-4 py-14">
      <p className="ww-label">Werba Way</p>
      <h1 className="mb-2 font-display text-4xl text-paper">{t('Граматика')}</h1>
      <p className="mb-6 max-w-2xl text-paper-muted">
        {t('Довідник з усією граматикою курсу: від A0 до B2, від простого до складного. У кожній темі — пояснення з лекцій і вправи, щоб одразу потренуватися.')}
      </p>
      {topics.length === 0 ? (
        <p className="text-paper-muted">{t('Граматика з’явиться тут, щойно викладач відкриє тобі курс.')}</p>
      ) : (
        <>
          <nav className="ww-gr-levels" aria-label={t('Рівні')}>
            {levels.map((l) => (
              <a key={l} href={`#${l}`} className="ww-gr-level-chip">
                {l}
                <span>{topics.filter((tp) => tp.level === l).length}</span>
              </a>
            ))}
          </nav>
          {levels.map((l) => (
            <section key={l} id={l} className="ww-gr-level">
              <header className="ww-gr-level-head">
                <span className="ww-gr-level-badge">{l}</span>
                <p className="text-paper-muted">{t(LEVEL_HINT[l] ?? '')}</p>
              </header>
              <div className="ww-gr-groups">
                {groups.map((g) => {
                  const list = topics.filter((tp) => tp.level === l && tp.group === g.id);
                  if (!list.length) return null;
                  return (
                    <div key={g.id} className="ww-gr-group">
                      <h2>{g.names[locale]}</h2>
                      <ol>
                        {list.map((tp) => (
                          <li key={tp.tag}>
                            <Link href={`/grammar/${tp.tag}`} className="ww-gr-topic">
                              <span className="ww-gr-num">{num.get(tp.tag)}</span>
                              <span className="ww-gr-topic-text">
                                <b>{tp.pl}</b>
                                {topicNote(tp, locale) && <small>{topicNote(tp, locale)}</small>}
                              </span>
                              <span className="ww-gr-topic-count" title={t('Вправи')}>
                                ✍️ {tp.exercises.reduce((s, e) => s + e.blocks.length, 0)}
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ol>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      )}
    </main>
  );
}
