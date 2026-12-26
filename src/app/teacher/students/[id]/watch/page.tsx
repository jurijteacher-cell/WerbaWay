import { notFound } from 'next/navigation';
import { requireTeacher } from '@/app/teacher/results/requireTeacher';
import { LiveWatch } from '@/components/live/LiveWatch';
import { classTopic } from '@/lib/live/protocol';
import { t } from '@/i18n/server';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** «Дивитися» — відповіді учня у вправах наживо; лекцією гортає викладач сам. id = акаунт учня (profiles.id). */
export default async function WatchStudentPage({ params, searchParams }: { params: { id: string }; searchParams: { dock?: string } }) {
  const supabase = await requireTeacher(`/teacher/students/${params.id}/watch`);
  if (!UUID.test(params.id)) notFound();
  const { data: profile } = await supabase.from('profiles').select('id, full_name, role').eq('id', params.id).maybeSingle();
  if (!profile || profile.role === 'teacher') notFound();
  const name = (profile.full_name as string) || t('Учень');

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-5">
      <LiveWatch topic={classTopic(params.id)} studentId={params.id} name={name} card={`/teacher/students/${params.id}`} />
    </main>
  );
}
