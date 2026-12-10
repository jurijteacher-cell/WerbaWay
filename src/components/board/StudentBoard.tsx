'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useT } from '@/i18n/client';
import { fitViewport, applyOps, sanitizeEls, mapViewport, inFrame, elH, type BoardEl, type BoardMsg, type Viewport } from '@/lib/board/types';
import { toHtml } from '@/lib/board/rich';
import { useDock } from '@/components/dock/DockChannel';
import { Board, FileCard } from './Board';
import { useBoardChannel } from './BoardChannel';
import { registerBoardOpener, setStudentBoardState } from '@/lib/board/student-bridge';

type Status = 'none' | 'invited' | 'accepted' | 'declined';

/**
 * Дошка викладача для учня-глядача: лише перегляд. Запрошення/виключення приходять у dock:<uid>
 * (bd-invite / bd-kick). Учень сам приймає запрошення чи відмовляє (RPC respond_board_invite);
 * живі зміни — з board:main, знімок — з teacher_board (RLS пускає лише тих, хто прийняв).
 */
export function StudentBoard({ studentId, name }: { studentId: string; name?: string }) {
  const t = useT();
  const supabase = useMemo(() => createClient(), []);
  const { listen } = useDock();
  const [status, setStatus] = useState<Status>('none');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [els, setEls] = useState<BoardEl[]>([]);
  const [tvp, setTvp] = useState<Viewport | null>(null);
  const [ownVp, setOwnVp] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
  const [follow, setFollow] = useState(true);
  /** учень сам посунув / збільшив дошку — «за викладачем» на паузі, доки не натисне кнопку */
  const [paused, setPaused] = useState(false);
  const [mode, setMode] = useState<'board' | 'list'>('board');
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [sel] = useState(() => new Set<string>());
  const rev = useRef(0);
  const size = useRef({ w: 0, h: 0 });
  const fitted = useRef(false);
  const loading = useRef(false);
  const isViewer = status === 'accepted';
  const elsRef = useRef<BoardEl[]>([]);
  elsRef.current = els;

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    const { data, error } = await supabase.from('teacher_board').select('els, vp, follow, rev').eq('id', 1).maybeSingle();
    loading.current = false;
    if (error || !data) {
      // дошки не видно — значить, права глядача більше немає
      setStatus('none');
      setOpen(false);
      return;
    }
    const e = sanitizeEls(data.els);
    setEls(e);
    rev.current = Number(data.rev ?? 0);
    setFollow(data.follow !== false);
    setTvp((data.vp as Viewport | null) ?? null);
    if (!fitted.current && size.current.w) {
      fitted.current = true;
      setOwnVp(fitViewport(e, size.current.w, size.current.h));
    }
  }, [supabase]);

  // чи мене запрошено / чи я вже на дошці (при вході на сторінку / перезавантаженні)
  const readStatus = useCallback(async () => {
    const { data } = await supabase.from('board_viewers').select('status').eq('student_id', studentId).maybeSingle();
    setStatus((data?.status as Status | undefined) ?? 'none');
  }, [supabase, studentId]);
  useEffect(() => {
    void readStatus();
  }, [readStatus]);

  async function respond(accept: boolean) {
    if (busy) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('respond_board_invite', { p_accept: accept });
    setBusy(false);
    if (error) return;
    const next = (data as Status | null) ?? (accept ? 'accepted' : 'declined');
    setStatus(next);
    setOpen(next === 'accepted');
  }

  // запрошення / виключення
  useEffect(
    () =>
      listen((m) => {
        if (m.k === 'bd-invite') {
          // не відкриваємо дошку силою: показуємо запрошення, рішення за учнем
          setStatus('invited');
          setOpen(false);
        } else if (m.k === 'bd-kick') {
          setStatus('none');
          setOpen(false);
        }
      }),
    [listen]
  );

  const onMessage = useCallback(
    (m: BoardMsg) => {
      if (m.k === 'bd-ops') {
        if (m.rev <= rev.current) return;
        if (m.rev !== rev.current + 1) return void load();
        rev.current = m.rev;
        setEls((p) => applyOps(p, m.ops));
      } else if (m.k === 'bd-vp') setTvp(m.vp);
      else if (m.k === 'bd-follow') setFollow(m.follow);
      else if (m.k === 'bd-full') void load();
      else if (m.k === 'bd-kick' && m.uid === studentId) {
        setStatus('none');
        setOpen(false);
      }
    },
    [load, studentId]
  );
  useBoardChannel({
    enabled: isViewer,
    presence: () => ({ uid: studentId, name, at: Date.now() }),
    onMessage,
    onSubscribed: () => void load(),
  });

  useEffect(() => {
    if (!isViewer) return;
    void load();
    const on = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', on);
    window.addEventListener('online', on);
    return () => {
      document.removeEventListener('visibilitychange', on);
      window.removeEventListener('online', on);
    };
  }, [isViewer, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // кнопка «Дошка» в чаті: прийнятий — відкрити; запрошений — прийняти й відкрити; інакше — коротка підказка
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    setStudentBoardState(status);
  }, [status]);
  useEffect(() => () => setStudentBoardState('none'), []);
  const opener = useRef<() => void>(() => undefined);
  opener.current = () => {
    if (status === 'accepted') setOpen(true);
    else if (status === 'invited') void respond(true);
    else setHint(status === 'declined' ? t('Ви відмовилися від дошки. Попросіть викладача запросити вас знову.') : t('Дошку відкриває викладач. Щойно він вас запросить, вона з’явиться тут.'));
  };
  useEffect(() => registerBoardOpener(() => opener.current()), []);
  useEffect(() => {
    if (!hint) return;
    const tm = setTimeout(() => setHint(null), 6000);
    return () => clearTimeout(tm);
  }, [hint]);

  const onSize = useCallback(
    (w: number, h: number) => {
      size.current = { w, h };
      setStage({ w, h });
      if (!fitted.current && w && elsRef.current.length) {
        fitted.current = true;
        setOwnVp(fitViewport(elsRef.current, w, h));
      }
    },
    []
  );

  if (hint && status !== 'invited') {
    return (
      <div className="ww-board-invite" role="status" data-testid="board-hint">
        <p className="ww-board-invite-sub" style={{ marginTop: 0 }}>{hint}</p>
        <div className="ww-board-invite-actions">
          <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => setHint(null)}>
            {t('Зрозуміло')}
          </button>
        </div>
      </div>
    );
  }
  if (status === 'invited') {
    return (
      <div className="ww-board-invite" role="alertdialog" aria-labelledby="ww-board-invite-t" data-testid="board-invite">
        <p id="ww-board-invite-t" className="ww-board-invite-title">
          {t('Викладач запрошує вас на дошку')}
        </p>
        <p className="ww-board-invite-sub">{t('Ви лише дивитеся, змінювати нічого не можна. Відмовитись можна будь-коли.')}</p>
        <div className="ww-board-invite-actions">
          <button type="button" className="ww-btn ww-btn-primary ww-btn-sm" disabled={busy} onClick={() => void respond(true)} data-testid="board-invite-accept">
            {t('Прийняти')}
          </button>
          <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" disabled={busy} onClick={() => void respond(false)} data-testid="board-invite-decline">
            {t('Відмовитись')}
          </button>
        </div>
      </div>
    );
  }
  if (!isViewer) return null;
  const following = follow && !!tvp && !paused;
  // той самий шматок дошки, що бачить викладач, уписаний у мій екран (а не його пікселі як є)
  const vp = following && stage.w ? mapViewport(tvp!, stage.w, stage.h) : ownVp;
  const onOwnVp = (v: Viewport) => {
    if (following) setPaused(true);
    setOwnVp(v);
  };
  return (
    <>
      {open && (
        <div className="ww-boardscreen" role="dialog" aria-modal="true" aria-label={t('Дошка викладача')} data-testid="student-board">
          <div className="ww-boardscreen-bar">
            <div className="ww-bar">
              <p className="min-w-0 flex-1 truncate font-display text-base text-paper">{t('Дошка викладача')}</p>
              <span className="ww-board-seg" role="group" aria-label={t('Вигляд')}>
                <button type="button" aria-pressed={mode === 'board'} onClick={() => setMode('board')}>
                  {t('Дошка')}
                </button>
                <button type="button" aria-pressed={mode === 'list'} onClick={() => setMode('list')} data-testid="board-list-mode">
                  {t('Список')}
                </button>
              </span>
              {mode === 'board' && following && <span className="ww-label">{t('Слідує за викладачем')}</span>}
              {mode === 'board' && follow && !!tvp && paused && (
                <button type="button" className="ww-btn ww-btn-primary ww-btn-sm" onClick={() => setPaused(false)}>
                  {t('↺ За викладачем')}
                </button>
              )}
              {mode === 'board' && !following && (
                <button type="button" className="ww-btn ww-btn-secondary ww-btn-sm" onClick={() => setOwnVp(fitViewport(els, size.current.w, size.current.h))}>
                  {t('Вмістити все')}
                </button>
              )}
              <button type="button" className="ww-btn ww-btn-ghost ww-btn-sm" onClick={() => setOpen(false)}>
                {t('Згорнути')}
              </button>
            </div>
          </div>
          <div className="ww-boardscreen-main">
            {mode === 'list' ? (
              <BoardList els={els} />
            ) : (
              <Board els={els} vp={vp} onVp={onOwnVp} editable={false} sel={sel} setSel={() => undefined} editing={null} setEditing={() => undefined} smooth={following} onSize={onSize} />
            )}
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Дошка як список (для телефона): рамки — заголовки груп, стікери — картки свого кольору,
 * порядок читання — згори вниз, зліва направо, як їх розклав викладач.
 */
function BoardList({ els }: { els: BoardEl[] }) {
  const t = useT();
  const order = (a: BoardEl, b: BoardEl) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x);
  const frames = els.filter((e) => e.t === 'frame').sort(order);
  const loose = els.filter((e) => e.t !== 'frame' && !frames.some((f) => inFrame(e, f))).sort(order);
  const item = (e: BoardEl) =>
    e.t === 'img' ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img key={e.id} className="ww-board-list-img" src={e.src} alt={e.name} loading="lazy" decoding="async" />
    ) : e.t === 'file' ? (
      <div key={e.id} className="ww-bel is-file ww-board-list-file">
        <FileCard name={e.name} src={e.src} size={e.size} />
      </div>
    ) : e.t === 'note' ? (
      <div key={e.id} className="ww-board-list-note" style={{ background: `var(--ww-note-${e.c})` }} dangerouslySetInnerHTML={{ __html: toHtml(e.text) || '…' }} />
    ) : (
      <div key={e.id} className="ww-board-list-text" dangerouslySetInnerHTML={{ __html: toHtml(e.text) }} />
    );
  // група: рамка + те, що в ній (вкладені рамки — окремими групами)
  const groups = frames.map((f) => ({
    f,
    kids: els.filter((e) => e.t !== 'frame' && inFrame(e, f) && !frames.some((g) => g !== f && inFrame(e, g) && g.w * elH(g) < f.w * elH(f))).sort(order),
  }));
  // рамки й вільні стікери — разом у порядку читання
  const blocks = [...groups.map((g) => ({ y: g.f.y, x: g.f.x, node: (
    <section key={g.f.id} className="ww-board-list-group" style={{ borderLeftColor: `var(--ww-note-${g.f.c})` }}>
      <p className="ww-board-list-frame" style={{ background: `var(--ww-note-${g.f.c})` }} dangerouslySetInnerHTML={{ __html: toHtml(g.f.text) || t('Rama') }} />
      {g.kids.map(item)}
    </section>
  ) })), ...loose.map((e) => ({ y: e.y, x: e.x, node: item(e) }))].sort((a, b) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x));
  if (!els.length) return <p className="ww-board-list text-paper-muted">{t('Дошка поки порожня.')}</p>;
  return <div className="ww-board-list" data-testid="board-list">{blocks.map((b) => b.node)}</div>;
}
