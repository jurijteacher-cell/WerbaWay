#!/usr/bin/env node
/**
 * Редактор лекцій не має псувати файли: кожна лекція → блоки → markdown мусить дати той самий текст.
 *   node scripts/check_editor_roundtrip.mjs [slug …]
 * Також перевіряє, що після «торкнулися кожного блока» сторінка лишається з тими самими розділами й вправами.
 */
import { readdirSync, readFileSync, existsSync, writeFileSync, mkdirSync, rmSync } from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import ts from 'typescript';

const ROOT = process.cwd();
const tmp = path.join(ROOT, 'node_modules/.cache/editor-check');
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
const build = (src, out) => {
  const js = ts.transpileModule(readFileSync(path.join(ROOT, src), 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
  writeFileSync(path.join(tmp, out), js.replace('@/lib/block-ids', './block-ids.mjs'));
};
build('src/lib/block-ids.ts', 'block-ids.mjs');
build('src/lib/editor/model.ts', 'model.mjs');
const { parseDoc, serializeDoc, parseEmbed, fileOf } = await import(pathToFileURL(path.join(tmp, 'model.mjs')).href);

const DIR = path.join(ROOT, 'src/content/pages');
const EX = path.join(ROOT, 'src/content/queue-published');
const only = process.argv.slice(2);
let bad = 0;
let n = 0;
for (const f of readdirSync(DIR).filter((x) => x.endsWith('.md') && (!only.length || only.includes(x.slice(0, -3))))) {
  const raw = readFileSync(path.join(DIR, f), 'utf8');
  const files = {};
  for (const m of raw.matchAll(/<embed\s+source="([^"]+)"/g)) {
    const e = parseEmbed(m[1]);
    const p = e && path.join(EX, fileOf(e.lesson, e.kind));
    if (p && existsSync(p)) files[fileOf(e.lesson, e.kind)] = JSON.parse(readFileSync(p, 'utf8'));
  }
  const doc = parseDoc(raw, files);
  const back = serializeDoc(doc, files);
  n++;
  if (back.trimEnd() !== raw.trimEnd()) {
    bad++;
    let i = 0;
    while (back[i] === raw[i]) i++;
    console.log(`✗ ${f}: відрізняється з позиції ${i}\n   файл:     ${JSON.stringify(raw.slice(i - 40, i + 60))}\n   редактор: ${JSON.stringify(back.slice(i - 40, i + 60))}`);
    continue;
  }
  const touched = { ...doc, headDirty: true, blocks: doc.blocks.map((b) => (b.t === 'ex' ? b : { ...b, raw: undefined })) };
  const again = parseDoc(serializeDoc(touched, files), files);
  const shape = (d) => d.blocks.map((b) => [b.t, b.t === 'ex' ? `${b.lesson}/${b.kind}/${b.block}` : (b.md ?? b.title ?? b.alt ?? '').replace(/\s+/g, ' ').trim()].join(':')).join('\n');
  if (shape(doc) !== shape(again)) {
    bad++;
    const a = shape(doc).split('\n');
    const b = shape(again).split('\n');
    const i = a.findIndex((x, k) => x !== b[k]);
    console.log(`✗ ${f}: після правки блок ${i} інший\n   було: ${a[i]?.slice(0, 160)}\n   стало: ${b[i]?.slice(0, 160)}`);
  }
}
console.log(bad ? `✗ ${bad} з ${n}` : `✓ ${n} лекцій: редактор повертає файли без змін`);
process.exit(bad ? 1 : 0);
