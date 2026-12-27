import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getAccess } from '@/lib/pages/access';
import { loadPageChunk, type PageBlock } from '@/lib/pages/pages';
import { getLocale, t } from '@/i18n/server';
import {
  allTopics,
  exerciseSrc,
  findTopic,
  grammarGroups,
  pageMetas,
  pageTitle,
  topicNote,
  visibleTopic,
  type Topic,
} from '@/lib/grammar';
import { Blocks } from '@/components/lesson/LessonBlocks';
import { EmbedFrame } from '@/components/lesson/EmbedFrame';
import { ExerciseList } from '@/components/grammar/ExerciseList';
import '@/components/lesson/lesson.css';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { tag: string } }) {
  await syncContent();
  const tp = findTopic(params.tag);
  return { title: tp ? `${tp.pl} — Gramatyka — Werba Way` : 'Gramatyka — Werba Way' };
}

export default async function GrammarTopic({ params }: { params: { tag: string } }) {
  await syncContent();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/grammar/${params.tag}`);

  const locale = getLocale();
  const access = await getAccess(supabase, user.id);
  const metas = pageMetas(locale);
  const raw = findTopic(params.tag);
  const topic = raw && visibleTopic(raw, access, metas, locale);
  if (!topic) notFound();

  const visible = allTopics()
    .map((tp) => visibleTopic(tp, access, metas, locale))
    .filter((x): x is Topic => !!x);
  const idx = visible.findIndex((tp) => tp.tag === topic.tag);
  const prev = idx > 0 ? visible[idx - 1] : null;
  const next = idx >= 0 && idx < visible.length - 1 ? visible[idx + 1] : null;
  const group = grammarGroups().find((g) => g.id === topic.group);

  // пояснення: по лекціях, у порядку курсу (від нижчого рівня)
  const byPage: { page: string; blocks: PageBlock[] }[] = [];
  for (const r of topic.theory) {
    const chunk = loadPageChunk(r.page, r.h2, r.h3, locale);
    if (!chunk) continue;
    const last = byPage[byPage.length - 1];
    if (last && last.page === r.page) last.blocks.push(...chunk);
    else byPage.push({ page: r.page, blocks: [...chunk] });
  }
  const total = topic.exercises.reduce((s, e) => s + e.blocks.length, 0);
  const note = topicNote(topic, locale);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <nav className="ww-gr-crumbs">
        <Link href="/grammar">← {t('Граматика')}</Link>
        <span>·</span>
        <Link href={`/grammar#${topic.level}`}>{topic.level}</Link>
        {group && (
          <>
            <span>·</span>
            <span>{group.names[locale]}</span>
          </>
        )}
      </nav>
      <header className="ww-gr-head">
        <span className="ww-gr-level-badge">{topic.level}</span>
        <div>
          <h1 className="font-display text-3xl text-paper md:text-4xl">{topic.pl}</h1>
          {note && <p className="text-paper-muted">{note}</p>}
        </div>
      </header>

      <section className="ww-gr-section">
        <h2>📖 {t('Пояснення')}</h2>
        {byPage.length === 0 && topic.boards.length === 0 && (
          <p className="text-paper-muted">{t('Окремого пояснення до цієї теми ще немає — тренуй її у вправах нижче.')}</p>
        )}
        {topic.boards.map((b) => (
          <EmbedFrame key={b.src} src={b.src} title={b.title} kind="grammar-board" />
        ))}
        {byPage.map((p, i) => (
          <details key={p.page} className="ww-gr-theory" open={i === 0}>
            <summary>
              <span>{t('З лекції')}</span> <b>{pageTitle(p.page, metas)}</b>
            </summary>
            <div className="lp-prose">
              <Blocks blocks={p.blocks} embeds="none" />
            </div>
            <Link href={`/learn/${p.page}`} className="ww-btn ww-btn-ghost ww-btn-sm">
              {t('Відкрити лекцію')} ↗
            </Link>
          </details>
        ))}
      </section>

      <section className="ww-gr-section">
        <h2>
          ✍️ {t('Вправи')} <small className="text-paper-muted">({total})</small>
        </h2>
        {/* один рядок = одна вправа; `only` тримає збережені відповіді під старою адресою вікна */}
        <ExerciseList
          items={topic.exercises.flatMap((e) =>
            e.blocks.map((b, n) => ({
              src: e.blocks.length > 1 ? `${exerciseSrc(e)}&only=${b}` : exerciseSrc(e),
              kind: e.kind,
              lesson: pageTitle(e.page, metas),
              title: e.titles[n] ?? '',
            }))
          )}
        />
      </section>

      <nav className="ww-gr-pager">
        {prev ? (
          <Link href={`/grammar/${prev.tag}`} className="ww-gr-pager-link">
            <small>← {prev.level}</small>
            <b>{prev.pl}</b>
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link href={`/grammar/${next.tag}`} className="ww-gr-pager-link ww-gr-pager-next">
            <small>{next.level} →</small>
            <b>{next.pl}</b>
          </Link>
        )}
      </nav>
    </main>
  );
}
