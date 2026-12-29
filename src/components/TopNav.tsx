import Link from 'next/link';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { LogoutButton } from './LogoutButton';
import { NavLinks, type NavItem } from './NavLinks';
import { SearchPalette } from './SearchPalette';
import { MenuDrawer, MobileNav, type Tab } from './MobileNav';
import { LiveBeacon } from './live/LiveBeacon';
import { StudentDock } from './dock/StudentDock';
import { TeacherDockHost } from './dock/TeacherDockHost';
import { GuestClaim } from '@/components/guest/GuestClaim';
import { VID_COOKIE } from '@/lib/guest';
import { Mark } from '@/components/Mark';
import { TeacherBell } from '@/components/TeacherBell';
import { LangSwitch } from '@/components/LangSwitch';
import { getT } from '@/i18n/server';
import { countHomework } from '@/lib/homework-count';

export async function TopNav() {
  // Preview deployments without Supabase env: render no nav instead of crashing every page.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase.from('profiles').select('role, full_name').eq('id', user.id).single();
  const isTeacher = profile?.role === 'teacher';
  const t = getT();

  // скільки домашок чекає — цифра на «Головній», щоб учень бачив її з будь-якої сторінки
  const todo = isTeacher ? 0 : await countHomework(supabase, user.id);
  const todoLabel = todo ? t('Незроблених домашок: {n}', { n: todo }) : undefined;
  const items: NavItem[] = [
    ...(isTeacher ? [] : [{ href: '/dashboard', label: t('Головна'), badge: todo, badgeLabel: todoLabel }]),
    { href: '/learn', label: t('Курс') },
    ...(isTeacher ? [{ href: '/teacher/students', label: t('Учні') }] : []),
    { href: '/words', label: t('Слова') },
    { href: '/writing', label: t('Письмо') },
    { href: '/grammar', label: t('Граматика') },
    ...(isTeacher ? [{ href: '/dashboard', label: t('Прогрес') }] : []),
    ...(isTeacher ? [{ href: '/teacher', label: t('Кабінет викладача') }] : []),
    ...(isTeacher ? [{ href: '/teacher/board', label: t('Дошка') }] : []),
    ...(isTeacher ? [{ href: '/teacher/reports', label: t('Повідомлення про помилки') }] : []),
  ];

  // телефон: головні вкладки внизу, решта — у «Ще»
  const tabs: Tab[] = isTeacher
    ? [
        { href: '/learn', label: t('Курс'), icon: 'book' },
        { href: '/teacher/students', label: t('Учні'), icon: 'users' },
        { href: '/words', label: t('Слова'), icon: 'cards' },
        { href: '/dashboard', label: t('Прогрес'), icon: 'chart' },
      ]
    : [
        { href: '/dashboard', label: t('Головна'), icon: 'home', badge: todo, badgeLabel: todoLabel },
        { href: '/learn', label: t('Курс'), icon: 'book' },
        { href: '/words', label: t('Слова'), icon: 'cards' },
        { href: '/grammar', label: t('Граматика'), icon: 'grammar' },
      ];
  const writing: Tab = { href: '/writing', label: t('Письмо'), icon: 'pen' };
  const more: Tab[] = isTeacher
    ? [
        writing,
        { href: '/grammar', label: t('Граматика'), icon: 'grammar' },
        { href: '/teacher', label: t('Кабінет викладача'), icon: 'desk' },
        { href: '/teacher/board', label: t('Дошка'), icon: 'desk' },
        { href: '/forgot-password', label: t('Змінити пароль'), icon: 'key' },
      ]
    : [writing, { href: '/forgot-password', label: t('Змінити пароль'), icon: 'key' }];

  return (
    <>
    {/* учень онлайн з будь-якої сторінки; коли викладач натисне «Дивитися» — у лекції йому видно відповіді учня */}
    {!isTeacher && <LiveBeacon studentId={user.id} name={(profile?.full_name as string | null) ?? undefined} />}
    {/* викладач: чат (усі розмови або розмова з учнем у класі) і дошка — на кожній сторінці */}
    {isTeacher && <TeacherDockHost />}
    {!isTeacher && <StudentDock studentId={user.id} name={(profile?.full_name as string | null) ?? undefined} />}
    {/* до цього браузера вже заходив гість за посиланням — переносимо його лекції на цей акаунт */}
    {!isTeacher && !!cookies().get(VID_COOKIE)?.value && <GuestClaim />}
    {/* relative z-40: backdrop-blur робить шапку окремим шаром, без z-index її меню (мова, пошук)
        ховаються під обкладинку лекції. 40 — вище контенту, нижче повноекранних вікон (z-50+). */}
    {/* ww-topbar: на ПК шапка закріплена вгорі (globals.css); на телефоні розділи й так закріплені внизу — MobileNav */}
    <header className="ww-topbar relative z-40 border-b border-ink-line bg-ink-raised/95 backdrop-blur">
      <div
        className="h-1"
        style={{ background: 'linear-gradient(90deg,#e4d9ff 0,#9adcc3 25%,#d3e9fb 50%,#f4b7c5 75%,#ded1ff 100%)' }}
      />
      <div className="mx-auto flex max-w-6xl items-center gap-x-6 gap-y-3 px-4 py-2.5 lg:flex-wrap lg:py-3">
        <MenuDrawer items={[...tabs, ...more]} />
        <Link href={isTeacher ? '/learn' : '/dashboard'} className="group flex shrink-0 items-center gap-3" aria-label={t('Werba Way — на головну')}>
          {/* знак з лого в кільці того ж градієнта, що й на лого */}
          <span
            className="grid h-10 w-10 place-items-center md:h-12 md:w-12 rounded-full p-[2px] shadow-sm transition-transform duration-300 group-hover:-rotate-6"
            style={{ background: 'linear-gradient(135deg,#1d3a8a 0%,#6b2c91 35%,#e2363f 68%,#f6b53a 100%)' }}
          >
            <Mark size={44} className="h-full w-full rounded-full bg-white" />
          </span>
          <span className="leading-none" aria-hidden="true">
            <span className="block text-[15px] font-semibold tracking-[0.14em] md:text-[17px] md:tracking-[0.16em]">
              <span style={{ color: 'var(--ww-ink)' }}>WERBA</span> <span style={{ color: 'var(--ww-violet)' }}>WAY</span>
            </span>
          </span>
        </Link>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-3">
          <SearchPalette teacher={isTeacher} />
          <LangSwitch />
          {isTeacher && <TeacherBell />}
          <div className="hidden min-w-0 flex-1 items-center justify-end gap-3 lg:flex">
            <NavLinks items={items} />
            <LogoutButton />
          </div>
        </div>
      </div>
    </header>
    <MobileNav tabs={tabs} more={more} />
    </>
  );
}
