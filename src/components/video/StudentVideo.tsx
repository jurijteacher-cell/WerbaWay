'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useT } from '@/i18n/client';
import { watchLessonVideo, type StudentVideoState } from '@/lib/lesson-video/student';
import { LessonVideo } from './LessonVideo';
import { useTopLevel } from './slot';

/** Учень: віконця з'являються самі, щойно викладач увімкнув відео. Монтується в TopNav. */
export function StudentVideo({ studentId }: { studentId: string }) {
  const pathname = usePathname() ?? '';
  const topLevel = useTopLevel();
  // вправи в лекції — iframe з тією самою шапкою: у них відео не потрібне
  if (!topLevel || /^\/(embed|slides)(\/|$)/.test(pathname)) return null;
  return <Inner studentId={studentId} />;
}

function Inner({ studentId }: { studentId: string }) {
  const t = useT();
  const [{ stream, frame }, setState] = useState<StudentVideoState>({ stream: null, frame: null });
  useEffect(() => watchLessonVideo(studentId, setState), [studentId]);
  if (!stream && !frame) return null;
  return (
    <LessonVideo
      stream={stream}
      frame={frame}
      tiles={[
        { who: 'teacher', label: t('Викладач') },
        { who: 'student', label: t('Ви') },
      ]}
    />
  );
}
