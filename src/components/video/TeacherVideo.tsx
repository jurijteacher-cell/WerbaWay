'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { Crop, Video, X } from 'lucide-react';
import { useT } from '@/i18n/client';
import { teacherVideo } from '@/lib/lesson-video/teacher';
import { CropPicker } from './CropPicker';
import { LessonVideo } from './LessonVideo';
import { useTopLevel } from './slot';

const useTeacherVideo = () => useSyncExternalStore(teacherVideo.subscribe, teacherVideo.snapshot, teacherVideo.serverSnapshot);

/** Кнопка в «Уроці наживо» */
export function TeacherVideoButton({ studentId, name }: { studentId: string; name: string }) {
  const t = useT();
  const { status, studentId: active, error } = useTeacherVideo();
  const on = status !== 'idle' && active === studentId;
  return (
    <span className="ww-video-start">
      <button
        type="button"
        className={`ww-btn ww-btn-sm ${on ? 'ww-btn-accent' : 'ww-btn-secondary'}`}
        aria-pressed={on}
        title={t('Вибери вкладку чи вікно дзвінка (Preply, Meet, Zoom, Discord) — ваші два віконця з’являться в уроці в тебе й в учня')}
        onClick={() => (on ? teacherVideo.stop() : void teacherVideo.start(studentId, name))}
        data-testid="lesson-video-start"
      >
        <Video size={15} aria-hidden="true" /> {on ? t('Вимкнути відео') : t('Відео з дзвінка')}
      </button>
      {error && (
        <span className="ww-video-error" role="alert">
          {error === 'unsupported' ? t('Відео з дзвінка працює в Chrome або Edge на комп’ютері.') : t('Не вдалося взяти відео. Спробуй ще раз.')}
        </span>
      )}
    </span>
  );
}

/** Викладач: віконця й вибір рамок. Монтується в TopNav, тож перехід між сторінками відео не обриває. */
export function TeacherVideoHost() {
  const topLevel = useTopLevel();
  return topLevel ? <Host /> : null;
}

function Host() {
  const t = useT();
  const v = useTeacherVideo();
  useEffect(() => {
    const off = () => teacherVideo.stop();
    window.addEventListener('pagehide', off);
    return () => window.removeEventListener('pagehide', off);
  }, []);

  if (v.status === 'idle') return null;
  return (
    <>
      {v.status === 'picking' && v.capture && <CropPicker capture={v.capture} aspect={v.aspect} studentName={v.studentName} />}
      {v.crops && (
        <LessonVideo
          stream={v.strip}
          tiles={[
            { who: 'student', label: v.studentName },
            { who: 'teacher', label: t('Ти') },
          ]}
          status={
            v.moved ? (
              <button type="button" className="ww-video-moved" onClick={() => teacherVideo.repick()}>
                {t('Вікно дзвінка змінилось. Поправ рамки')}
              </button>
            ) : (
              <span className={`ww-video-state${v.viewers ? ' is-on' : ''}`} data-testid="lesson-video-state">
                {v.viewers ? t('учень бачить відео') : t('учень ще не бачить')}
              </span>
            )
          }
          actions={
            <>
              <button type="button" className="ww-video-btn" onClick={() => teacherVideo.repick()} aria-label={t('Змінити рамки')} title={t('Змінити рамки')}>
                <Crop size={16} aria-hidden="true" />
              </button>
              <button type="button" className="ww-video-btn" onClick={() => teacherVideo.stop()} aria-label={t('Вимкнути відео')} title={t('Вимкнути відео')}>
                <X size={16} aria-hidden="true" />
              </button>
            </>
          }
        />
      )}
    </>
  );
}
