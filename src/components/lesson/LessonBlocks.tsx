import type { BookPage, PageBlock } from '@/lib/pages/pages';
import { EmbedFrame } from './EmbedFrame';
import { PageIcon, pageIcon } from './PageIcon';

/** embeds: 'all' | 'none' | 'external' (у кроці класу вправа відкривається окремо, зовнішні вікна лишаються в тексті) */
export function Blocks({ blocks, embeds = 'all', watch }: { blocks: PageBlock[]; embeds?: 'all' | 'none' | 'external'; watch?: boolean }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.k === 'html') return <div key={i} dangerouslySetInnerHTML={{ __html: b.html }} />;
        if (b.k === 'embed') {
          const show = embeds === 'all' || (embeds === 'external' && /^https?:/.test(b.src));
          return show ? <EmbedFrame key={i} src={b.src} title={b.title} kind={b.kind} watch={watch} /> : null;
        }
        return (
          <figure key={i} className="lp-embed" data-kind="video">
            <figcaption>
              <span className="lp-embed-tag">Wideo</span>
              <span className="lp-embed-title">{b.title}</span>
            </figcaption>
            <div className="lp-video">
              {b.src ? (
                <video src={b.src} controls preload="metadata" playsInline aria-label={b.title} />
              ) : (
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${b.id}`}
                  title={b.title}
                  loading="lazy"
                  allow="accelerometer; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              )}
            </div>
          </figure>
        );
      })}
    </>
  );
}

/** Вміст однієї сторінки блокнота: шапка розділу + текст/вправа */
export function SheetBody({
  page,
  index,
  total,
  embeds = 'all',
  watch,
  children,
}: {
  page: BookPage;
  index: number;
  total: number;
  embeds?: 'all' | 'none' | 'external';
  watch?: boolean;
  /** свій вміст замість блоків сторінки (домашка в «Дивитися учня» — з полями відповідей учня) */
  children?: React.ReactNode;
}) {
  // вправа — без назви й підпису вгорі: вони є в списку сторінок збоку (Юра, 26.12.2026).
  // Заголовок лишається текстам, презентації та частинам екзамену.
  const bare = !['text', 'goal', 'slides', 'mock-exam', 'placement'].includes(page.kind);
  return (
    <>
      {!bare && (
      <header className="lp-sheet-head">
        {page.num ? (
          <span className="lp-num" aria-hidden="true">
            {page.num}
          </span>
        ) : (
          <span className="lp-num lp-num-soft" aria-hidden="true">
            <PageIcon name={pageIcon(page)} />
          </span>
        )}
        <div className="lp-sheet-titles">
          <h2>{page.section}</h2>
          {page.kind !== 'text' && page.kind !== 'goal' && page.label !== page.section && <p className="lp-sheet-sub">{page.label}</p>}
        </div>
        <span className="lp-sheet-folio">
          {index + 1} / {total}
        </span>
      </header>
      )}
      <div className={page.kind === 'goal' ? 'lp-prose lp-goal-page' : 'lp-prose'}>
        {children ?? <Blocks blocks={page.blocks} embeds={embeds} watch={watch} />}
      </div>
    </>
  );
}
