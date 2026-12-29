/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // офіційний значок «G» для кнопки «Увійти через Google» (правила Google: лише їхній файл);
    // віддається через /_next/image з нашого домену — браузер учня до Google не ходить
    remotePatterns: [{ protocol: 'https', hostname: 'developers.google.com', pathname: '/static/identity/images/**' }],
  },
  experimental: {
    // Сторінки кабінету (слова, прогрес, домашка) — завжди свіжі: без клієнтського кешу роутера
    // учень бачив старий прогрес після повернення з тренування, доки не оновить сторінку
    staleTimes: { dynamic: 0, static: 30 },
    // Лекції, вправи й карти перекладів читаються з диска (fs) — без цього Vercel
    // не покладе ці файли у серверну функцію
    outputFileTracingIncludes: {
      // сторінки й маршрути, що читають лекції (src/lib/pages): тексти, переклади, вправи
      ...Object.fromEntries(
        [
          '/dashboard', '/grammar', '/grammar/[tag]', '/learn', '/learn/[slug]', '/learn/[slug]/hw', '/s/[token]', '/s/[token]/hw', '/words', '/words/play',
          '/teacher/editor/new', '/teacher/editor/[slug]', '/teacher/editor/[slug]/preview', '/teacher/lesson/[slug]', '/teacher/students', '/teacher/students/[id]', '/teacher/students/[id]/answers/[slug]', '/teacher/trash',
          '/api/learn/course', '/api/learn/editor', '/api/learn/share', '/api/learn/steps', '/api/learn/teacher-notes', '/api/learn/trash', '/api/learn/version', '/api/lectures/edited', '/api/lectures/purged',
          '/api/search', '/api/words/quick', '/api/teacher/assign-lesson', '/api/teacher/live-lesson', '/api/writing/check',
        ].map((r) => [r, ['./src/content/pages/**/*', './src/content/i18n/**/*', './src/content/teacher-pages/**/*', './src/content/queue-published/**/*']])
      ),
      // вікна вправ
      ...Object.fromEntries(
        [
          '/slides/[lessonId]',
          ...['alfabet', 'comm-tasks', 'czytaj-glosno', 'czytanie', 'dialogi', 'exam', 'grammar', 'grammar-board', 'hw', 'karty', 'liczby', 'mock-exam', 'notes', 'pictures', 'placement', 'slides', 'sluchaj-wybierz', 'vocab'].map((k) => `/embed/[lessonId]/${k}`),
          '/api/mock-exam/[lessonId]', '/api/mock-exam/[lessonId]/finish', '/api/mock-exam/[lessonId]/review',
          '/api/placement/[lessonId]', '/api/placement/[lessonId]/finish', '/api/placement/[lessonId]/level',
        ].map((r) => [r, ['./src/content/queue-published/**/*', './src/content/i18n/**/*']])
      ),
      // сценарії озвучення: /audio/<file>.mp3 генерується з них (docs/AUDIO_SITE.md)
      '/api/audio/[...path]': ['./src/content/audio/**/*'],
      // картинки / відео карток із Supabase Storage: /media/<lesson>/<file> (src/app/api/media)
      '/api/media/[...path]': ['./src/content/media/**/*'],
    },
  },
  async redirects() {
    // стара система лекцій («Кіно») прибрана 24.12.2026 — збережені посилання ведуть у курс
    return [
      { source: '/lectures', destination: '/learn', permanent: false },
      { source: '/lectures/:path*', destination: '/learn', permanent: false },
    ];
  },
  async rewrites() {
    // mp3, якого немає в public/audio/, сайт генерує сам: Gemini TTS → Supabase Storage (src/app/api/audio)
    return {
      fallback: [
        { source: '/audio/:path*', destination: '/api/audio/:path*' },
        { source: '/media/:path*', destination: '/api/media/:path*' },
      ],
    };
  },
  async headers() {
    // вправи, слайди, share-посилання й кабінет — не для пошуку: вправа без лекції у видачі лише плутає
    const noindex = ['/embed/:path*', '/slides/:path*', '/s/:path*', '/teacher/:path*'].map((source) => ({
      source,
      headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
    }));
    return [
      ...noindex,
      {
        source: '/embed/:path*',
        headers: [
          // Allow Notion (and others) to iframe exercise embeds
          { key: 'Content-Security-Policy', value: 'frame-ancestors *' },
        ],
      },
      {
        // Mock exam API is public (no auth): allow calls from sandboxed iframes (Origin: null)
        source: '/api/mock-exam/:path*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Content-Type' },
        ],
      },
    ];
  },
};
export default nextConfig;
