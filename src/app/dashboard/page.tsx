import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { StudentDashboard } from '@/components/dashboard/space/StudentDashboard';
import { RefreshOnShow } from '@/components/ui/RefreshOnShow';
import { syncContent } from '@/lib/pages/store';

export const dynamic = 'force-dynamic';

/** Головна сторінка учня: рівень, домашка, слова, повторення. Викладачеві — його стара сторінка «Прогрес». */
export default async function DashboardPage() {
  await syncContent();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=/dashboard');
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profile?.role === 'teacher') redirect('/dashboard/details');
  return (
    <>
      <RefreshOnShow />
      <StudentDashboard supabase={supabase} userId={user.id} />
    </>
  );
}
