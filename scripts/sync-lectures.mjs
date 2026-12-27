#!/usr/bin/env node
/**
 * Лекції, змінені в редакторі на сайті, → файли репо (docs/LECTURE_EDITOR.md).
 *
 *   node scripts/sync-lectures.mjs              # забрати все, що опубліковано й ще не в репо
 *   node scripts/sync-lectures.mjs --dry-run    # лише показати
 *
 * Запускає GitHub Action sync-lectures; Claude — перед правкою будь-якої лекції, інакше працюватиме зі старим текстом.
 * Файл, який тим часом змінили і в git, перезаписується версією з сайту (стара лишається в історії git) — про це пишемо ⚠.
 */
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';

const SITE = process.env.SYNC_SITE_URL || 'https://werba-way.vercel.app';
const OK = /^src\/content\/(pages\/[a-z0-9][a-z0-9-]*\.md|queue-published\/[a-z0-9][a-z0-9-]*\.json)$/;
const dry = process.argv.includes('--dry-run');
const sha = (s) => createHash('sha256').update(s).digest('hex');

// Захист Vercel від ботів зрідка віддає замість JSON сторінку перевірки: пробуємо ще
async function edited() {
  let why = '';
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise((r) => setTimeout(r, i * 5000));
    const r = await fetch(`${SITE}/api/lectures/edited`, { headers: { 'cache-control': 'no-cache' } }).catch((e) => ({ ok: false, status: e.message }));
    if (r.ok && r.headers.get('content-type')?.includes('json')) return (await r.json()).lessons ?? [];
    why = r.ok ? 'не JSON (перевірка на бота)' : `HTTP ${r.status}`;
  }
  console.error(`✗ ${SITE}/api/lectures/edited → ${why}`);
  process.exit(1);
}
const lessons = await edited();
let n = 0;
const done = [];
for (const l of lessons) {
  let touched = false;
  for (const [file, text] of Object.entries(l.files)) {
    if (!OK.test(file) || typeof text !== 'string') continue;
    const full = path.join(process.cwd(), file);
    const cur = existsSync(full) ? readFileSync(full, 'utf8') : null;
    if (cur === text) continue;
    if (cur != null && sha(cur) !== l.base?.[file]) console.log(`⚠ ${file}: у git його теж змінили, беремо версію з сайту`);
    if (!dry) {
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, text);
    }
    console.log(`${dry ? 'було б' : '✓'} ${file}`);
    touched = true;
    n++;
  }
  if (touched) done.push(l.slug);
}
console.log(n ? `Лекції з редактора: ${done.join(', ')}` : 'Репо вже має всі правки з редактора');
