'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Columns2, Rows2, Video } from 'lucide-react';
import { useT } from '@/i18n/client';
import { useSlotInView, useVideoSlot } from './slot';

const LS_KEY = 'ww.video.view';
type View = { small: boolean; hidden: boolean };

/** ліва половина смужки — викладач, права — учень */
export type Tile = { who: 'teacher' | 'student'; label: string };

function StripVideo({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.srcObject = stream;
    v.play().catch(() => undefined);
    return () => {
      v.srcObject = null;
    };
  }, [stream]);
  // eslint-disable-next-line jsx-a11y/media-has-caption
  return <video ref={ref} autoPlay muted playsInline disablePictureInPicture />;
}

/** Два віконця: у лекції — в її слоті, на інших сторінках — карткою в кутку. Звуку немає: він іде з дзвінка. */
export function LessonVideo({ stream, frame, tiles, status, actions }: {
  stream: MediaStream | null;
  frame?: string | null;
  tiles: [Tile, Tile];
  status?: ReactNode;
  actions?: ReactNode;
}) {
  const t = useT();
  const found = useVideoSlot();
  const slot = useSlotInView(found) ? found : null;
  const [view, setView] = useState<View>({ small: false, hidden: false });
  useEffect(() => {
    try {
      setView((v) => ({ ...v, small: localStorage.getItem(LS_KEY) === 'small' }));
    } catch {
      /* приватний режим */
    }
  }, []);
  const setSmall = (small: boolean) => {
    setView((v) => ({ ...v, small }));
    try {
      localStorage.setItem(LS_KEY, small ? 'small' : 'big');
    } catch {
      /* приватний режим */
    }
  };

  const place = slot?.place ?? 'float';
  const sizeLabel = view.small ? t('Більші віконця') : t('Менші віконця');
  const body = (
    <section className={`ww-video is-${place}${view.small ? ' is-small' : ''}${view.hidden ? ' is-hidden' : ''}`} aria-label={t('Відео уроку')} data-testid="lesson-video">
      {!view.hidden && (
        <div className="ww-video-tiles">
          {tiles.map(({ who, label }) => (
            <figure key={who} className={`ww-video-tile is-${who}`} data-testid={`lesson-video-${who}`}>
              {stream ? (
                <StripVideo stream={stream} />
              ) : frame ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={frame} alt="" />
              ) : null}
              <figcaption>{label}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <div className="ww-video-bar">
        {status}
        <span className="ww-video-tools">
          {actions}
          {!view.hidden && (
            <button type="button" className="ww-video-btn" onClick={() => setSmall(!view.small)} aria-label={sizeLabel} title={sizeLabel}>
              {view.small ? <Rows2 size={16} aria-hidden="true" /> : <Columns2 size={16} aria-hidden="true" />}
            </button>
          )}
          <button
            type="button"
            className="ww-video-btn"
            onClick={() => setView((v) => ({ ...v, hidden: !v.hidden }))}
            aria-label={view.hidden ? t('Показати відео') : t('Згорнути відео')}
            title={view.hidden ? t('Показати відео') : t('Згорнути відео')}
          >
            {view.hidden ? <Video size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
          </button>
        </span>
      </div>
    </section>
  );
  return createPortal(body, slot?.el ?? document.body);
}
