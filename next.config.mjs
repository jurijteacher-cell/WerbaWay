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
      '/learn': ['./src/content/pages/**/*', './src/content/i18n/**/*'],
      '/api/learn/share': ['./src/content/pages/**/*', './src/content/i18n/**/*'],
      '/s/[token]': ['./src/content/pages/**/*', './src/content/i18n/**/*'],
      '/s/[token]/hw': ['./src/content/pages/**/*', './src/content/i18n/**/*'],
      '/api/search': ['./src/content/pages/**/*', './src/content/i18n/**/*', './src/content/teacher-pages/**/*', './src/content/queue-published/**/*'],
      '/teacher/students/[id]': ['./src/content/pages/**/*', './src/content/i18n/**/*', './src/content/queue-published/**/*'],
      '/teacher/lesson/[slug]': ['./src/content/pages/**/*', './src/content/i18n/**/*', './src/content/teacher-pages/**/*'],
      '/api/learn/teacher-notes': ['./src/content/teacher-pages/**/*'],
      '/words': ['./src/content/pages/**/*', './src/content/i18n/**/*', './src/content/queue-published/**/*'],
      '/words/play': ['./src/content/pages/**/*', './src/content/i18n/**/*', './src/content/queue-published/**/*'],
      '/dashboard': ['./src/content/pages/**/*', './src/content/i18n/**/*', './src/content/queue-published/**/*'],
      '/learn/[slug]': ['./src/content/pages/**/*', './src/content/i18n/**/*', './src/content/teacher-pages/**/*'],
      '/learn/[slug]/hw': ['./src/content/pages/**/*', './src/content/i18n/**/*'],
      '/api/learn/steps': ['./src/content/pages/**/*', './src/content/i18n/**/*'],
      '/api/teacher/live-lesson': ['./src/content/pages/**/*', './src/content/i18n/**/*'],
      '/embed/[lessonId]/comm-tasks': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/embed/[lessonId]/exam': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/embed/[lessonId]/grammar': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/embed/[lessonId]/grammar-board': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/embed/[lessonId]/hw': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/embed/[lessonId]/mock-exam': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/embed/[lessonId]/notes': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/embed/[lessonId]/pictures': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/embed/[lessonId]/placement': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/embed/[lessonId]/slides': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/embed/[lessonId]/vocab': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/api/mock-exam/[lessonId]': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/api/mock-exam/[lessonId]/finish': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/api/placement/[lessonId]': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/api/placement/[lessonId]/finish': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
      '/api/placement/[lessonId]/level': ['./src/content/queue-published/**/*', './src/content/i18n/**/*'],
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
