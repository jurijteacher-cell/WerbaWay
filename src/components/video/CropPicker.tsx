'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '@/i18n/client';
import { fitRect, rectH, type Crops } from '@/lib/lesson-video/protocol';
import { teacherVideo } from '@/lib/lesson-video/teacher';

type Who = keyof Crops;
const STEP = 0.01;

/** Викладач раз ставить дві рамки на віконця дзвінка; далі сайт їх пам'ятає */
export function CropPicker({ capture, aspect, studentName }: { capture: MediaStream; aspect: number; studentName: string }) {
  const t = useT();
  const [crops, setCrops] = useState<Crops>(() => teacherVideo.suggested());
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ who: Who; resize: boolean; px: number; py: number; from: Crops[Who] } | null>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.srcObject = capture;
    v.play().catch(() => undefined);
    return () => {
      v.srcObject = null;
    };
  }, [capture]);
  useEffect(() => dialogRef.current?.focus(), []);

  const put = (who: Who, r: Crops[Who]) => setCrops((c) => ({ ...c, [who]: fitRect(r, aspect) }));

  const down = (who: Who, resize: boolean) => (e: PointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { who, resize, px: e.clientX, py: e.clientY, from: crops[who] };
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    const box = stageRef.current?.getBoundingClientRect();
    if (!d || !box) return;
    const dx = (e.clientX - d.px) / box.width;
    const dy = (e.clientY - d.py) / box.height;
    if (d.resize) {
      // кут тягнемо — лівий верхній край лишається на місці
      const w = Math.min(d.from.w + dx, 1 - d.from.x, (1 - d.from.y) / rectH(1, aspect));
      put(d.who, { ...d.from, w });
    } else put(d.who, { ...d.from, x: d.from.x + dx, y: d.from.y + dy });
  };
  const up = () => {
    drag.current = null;
  };
  const onKey = (who: Who) => (e: KeyboardEvent) => {
    const r = crops[who];
    const next =
      e.key === 'ArrowLeft' ? { ...r, x: r.x - STEP }
      : e.key === 'ArrowRight' ? { ...r, x: r.x + STEP }
      : e.key === 'ArrowUp' ? { ...r, y: r.y - STEP }
      : e.key === 'ArrowDown' ? { ...r, y: r.y + STEP }
      : e.key === '+' || e.key === '=' ? { ...r, w: r.w + STEP }
      : e.key === '-' ? { ...r, w: r.w - STEP }
      : null;
    if (!next) return;
    e.preventDefault();
    put(who, next);
  };

  const frames: { who: Who; label: string }[] = [
    { who: 'student', label: studentName },
    { who: 'teacher', label: t('Ти') },
  ];
  return createPortal(
    <div className="ww-vpick-back">
      <div
        ref={dialogRef}
        className="ww-vpick"
        role="dialog"
        aria-modal="true"
        aria-label={t('Постав рамки на обличчя')}
        tabIndex={-1}
        onKeyDown={(e) => e.key === 'Escape' && teacherVideo.cancelPick()}
        data-testid="lesson-video-picker"
      >
        <header>
          <h2>{t('Постав рамки на обличчя')}</h2>
          <p>{t('Найзручніше вибрати в дзвінку вигляд «Сітка». Рамки запам’ятаються до наступного уроку.')}</p>
        </header>
        <div ref={stageRef} className="ww-vpick-stage" style={{ aspectRatio: aspect, maxWidth: `calc((100dvh - 15rem) * ${aspect})` }}>
          <video ref={videoRef} autoPlay muted playsInline disablePictureInPicture />
          {frames.map(({ who, label }) => {
            const r = crops[who];
            return (
              <div
                key={who}
                className={`ww-vpick-frame is-${who}`}
                style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${rectH(r.w, aspect) * 100}%` }}
                tabIndex={0}
                role="group"
                aria-label={label}
                onPointerDown={down(who, false)}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
                onKeyDown={onKey(who)}
                data-testid={`lesson-video-frame-${who}`}
              >
                <span>{label}</span>
                <i onPointerDown={down(who, true)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
              </div>
            );
          })}
        </div>
        <footer>
          <button type="button" className="ww-btn ww-btn-ghost" onClick={() => teacherVideo.cancelPick()}>
            {t('Скасувати')}
          </button>
          <button type="button" className="ww-btn ww-btn-primary" onClick={() => teacherVideo.confirm(crops)} data-testid="lesson-video-confirm">
            {t('Показати в уроці')}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
