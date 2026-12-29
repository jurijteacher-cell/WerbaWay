import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/app/teacher/results/requireTeacher';
import { StudentDashboard } from '@/components/dashboard/space/StudentDashboard';
import { LevelSelect } from '@/components/dashboard/space/LevelSelect';
import { syncContent } from '@/lib/pages/store';
import { t } from '@/i18n/server';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Дашборд очима учня: нічого не записує; викладач може поставити рівень і подивитися політ. */
export default async function StudentDashboardForTeacher({ params }: { params: { id: string } }) {
  await syncContent();
  const supabase = await requireTeacher(`/teacher/students/${params.id}/dashboard`);
  if (!UUID.test(params.id)) notFound();
  const [{ data: profile }, { data: lvl }] = await Promise.all([
    supabase.from('profiles').select('id, full_name').eq('id', params.id).maybeSingle(),
    supabase.from('student_levels').select('level').eq('student_id', params.id).maybeSingle(),
  ]);
  if (!profile) notFound();
  return (
    <>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pt-6">
        <Link href={`/teacher/students/${params.id}`} className="text-sm text-paper-muted hover:text-gold">
          ← {(profile.full_name as string) || t('Учень')}
        </Link>
        <LevelSelect studentId={params.id} value={(lvl?.level as string | null) ?? ''} />
      </div>
      <StudentDashboard supabase={supabase} userId={params.id} byTeacher />
    </>
  );
}
