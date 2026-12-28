import type { ReactNode } from 'react';
import { I18nProvider } from '@/i18n/client';
import { getDictionary, getLocale } from '@/i18n/server';
import { NotebookShell } from '@/components/exercises/NotebookShell';
import { AccountBar } from '@/components/exercises/AccountBar';
import { FocusKeeper } from '@/components/exercises/FocusKeeper';
import { StyleFlag } from '@/components/exercises/StyleFlag';
import { FrameSync } from '@/components/exercises/FrameSync';
import { INPAGE_SCRIPT } from '@/components/exercises/inpage';
import { STALE_TAB_SCRIPT } from '@/components/exercises/stale-tab';
import { LiveSpectator } from '@/components/exercises/LiveSpectator';
import { ServerStateGate } from '@/components/exercises/ServerStateGate';
import '@/components/exercises/notebook.css';
import '@/components/exercises/notebook-paper.css';

/* Raw CSS string via dangerouslySetInnerHTML: a JSX text child gets `>` escaped to `&gt;`
   on the server, which broke hydration on every embed (whole page re-rendered on load). */
const EMBED_CSS = `
  body > header { display: none !important; }
  /* нижня панель сайту не має лізти всередину вправи в Notion чи в класі */
  .ww-tabbar { display: none !important; }
  .ww-report-btn { display: none !important; }
  body { background: #f3f5fc !important; padding-bottom: 0 !important; }
  /* вправа в iframe: без власного скролу й без «мінімум на весь екран» — висоту задає вміст (FrameSync) */
  html.ww-framed, html.ww-framed body { height: auto !important; overflow: hidden !important; }
  html.ww-framed .embed-shell { min-height: 0 !important; }
  html.ww-framed .nb-wrap { padding-top: 0 !important; padding-bottom: 12px !important; }
`;

/** Notebook chrome for Notion iframes — hide root TopNav. */
export default function EmbedLayout({ children }: { children: ReactNode }) {
  // мова ембеда приходить параметром ?lang=: у iframe (Notion, клас) куки сайту
  // недоступні. Параметр кладе в заголовок middleware — layout не бачить searchParams.
  const locale = getLocale();
  return (
    <div
      className="embed-shell min-h-screen"
      style={{
        background: '#f3f5fc',
        backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(28,35,72,.045) 1px, transparent 0)',
        backgroundSize: '22px 22px',
      }}
    >
      <script dangerouslySetInnerHTML={{ __html: `${INPAGE_SCRIPT};${STALE_TAB_SCRIPT}` }} />
      <style dangerouslySetInnerHTML={{ __html: EMBED_CSS }} />
      <I18nProvider locale={locale} dict={getDictionary(locale)}>
        <NotebookShell levelHint="lekcja · ćwiczenia" aside={<AccountBar />}>
          <LiveSpectator>
            <ServerStateGate>{children}</ServerStateGate>
          </LiveSpectator>
          <FocusKeeper />
          <StyleFlag />
          <FrameSync />
        </NotebookShell>
      </I18nProvider>
    </div>
  );
}
