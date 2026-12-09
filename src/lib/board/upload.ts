'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { BOARD_BUCKET, DOC_EXT, IMG_EXT, MAX_FILE_BYTES, MAX_PDF_PAGES, extOf } from './types';

/**
 * Файли на дошку: картинки, PDF (кожна сторінка → картинка) і документи (картка з посиланням).
 * Завантаження — напряму в Supabase Storage за підписаним посиланням з /api/board/file.
 */

export type Placed =
  | { kind: 'img'; src: string; name: string; w: number; h: number }
  | { kind: 'file'; src: string; name: string; size: number };

export class UploadError extends Error {}

/** Ім'я для файлу з буфера обміну (там часто «image.png» або порожньо) */
function nameOf(f: File): string {
  if (f.name && extOf(f.name)) return f.name;
  const sub = (f.type.split('/')[1] ?? 'png').replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '');
  return `${f.name || 'clipboard'}.${sub || 'png'}`;
}

export function kindOf(f: File): 'img' | 'pdf' | 'doc' | null {
  const e = extOf(nameOf(f));
  if (e === 'pdf' || f.type === 'application/pdf') return 'pdf';
  if (IMG_EXT.includes(e) || (f.type.startsWith('image/') && f.type !== 'image/svg+xml')) return 'img';
  if (DOC_EXT.includes(e)) return 'doc';
  return null;
}

async function put(supabase: SupabaseClient, blob: Blob, name: string): Promise<string> {
  if (blob.size > MAX_FILE_BYTES) throw new UploadError('size');
  const r = await fetch('/api/board/file', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, size: blob.size }) });
  if (!r.ok) throw new UploadError(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'upload');
  const { path, token, url } = (await r.json()) as { path: string; token: string; url: string };
  const { error } = await supabase.storage.from(BOARD_BUCKET).uploadToSignedUrl(path, token, blob, { contentType: blob.type || undefined });
  if (error) throw new UploadError('upload');
  return url;
}

function imgSize(blob: Blob): Promise<{ w: number; h: number }> {
  return new Promise((res) => {
    const u = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => {
      res({ w: im.naturalWidth || 400, h: im.naturalHeight || 300 });
      URL.revokeObjectURL(u);
    };
    im.onerror = () => {
      res({ w: 400, h: 300 });
      URL.revokeObjectURL(u);
    };
    im.src = u;
  });
}

type PdfJs = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (p: { data: ArrayBuffer; standardFontDataUrl?: string; isEvalSupported?: boolean }) => {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{
        getViewport: (o: { scale: number }) => { width: number; height: number };
        render: (o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void> };
        cleanup: () => void;
      }>;
      destroy: () => Promise<void>;
    }>;
  };
};

let pdfjs: Promise<PdfJs> | null = null;
/** pdf.js лежить у public/pdfjs і вантажиться лише тоді, коли викладач кладе PDF */
function loadPdfJs(): Promise<PdfJs> {
  if (!pdfjs) {
    pdfjs = (import(/* webpackIgnore: true */ '/pdfjs/pdf.min.mjs' as string) as Promise<PdfJs>).then((m) => {
      m.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
      return m;
    });
    pdfjs.catch(() => (pdfjs = null));
  }
  return pdfjs;
}

/** PDF → сторінки-картинки (JPEG, ширина ≈ 1600 px — читається на великому екрані й не важка для телефона) */
async function pdfPages(file: File, onProgress?: (done: number, total: number) => void): Promise<{ pages: { blob: Blob; w: number; h: number }[]; all: number }> {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: await file.arrayBuffer(), standardFontDataUrl: '/pdfjs/standard_fonts/', isEvalSupported: false }).promise;
  try {
    const total = Math.min(doc.numPages, MAX_PDF_PAGES);
    const out: { blob: Blob; w: number; h: number }[] = [];
    for (let n = 1; n <= total; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(3, 1600 / base.width) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      page.cleanup();
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
      if (!blob) throw new UploadError('pdf');
      out.push({ blob, w: canvas.width, h: canvas.height });
      onProgress?.(n, total);
    }
    return { pages: out, all: doc.numPages };
  } finally {
    void doc.destroy();
  }
}

/**
 * Один файл → що покласти на дошку. PDF дає кілька картинок (сторінки);
 * не вдалося розібрати PDF — кладемо його карткою-документом.
 */
export async function uploadForBoard(
  supabase: SupabaseClient,
  file: File,
  onProgress?: (done: number, total: number) => void
): Promise<{ items: Placed[]; title?: string; truncated?: boolean }> {
  const kind = kindOf(file);
  const name = nameOf(file);
  if (!kind) throw new UploadError('type');
  if (file.size > MAX_FILE_BYTES) throw new UploadError('size');
  if (kind === 'img') {
    const [src, dim] = await Promise.all([put(supabase, file, name), imgSize(file)]);
    return { items: [{ kind: 'img', src, name, ...dim }] };
  }
  if (kind === 'pdf') {
    let pages: { blob: Blob; w: number; h: number }[] | null = null;
    let all = 0;
    try {
      const r = await pdfPages(file, (d, t) => onProgress?.(d, t * 2));
      pages = r.pages;
      all = r.all;
    } catch {
      pages = null;
    }
    if (pages?.length) {
      const stem = name.replace(/\.[^.]*$/, '');
      const items: Placed[] = [];
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        items.push({ kind: 'img', src: await put(supabase, p.blob, `${stem}-${i + 1}.jpg`), name: `${stem} · ${i + 1}`, w: p.w, h: p.h });
        onProgress?.(pages.length + i + 1, pages.length * 2);
      }
      return { items, title: stem, truncated: all > pages.length };
    }
  }
  const src = await put(supabase, file, name);
  return { items: [{ kind: 'file', src, name, size: file.size }] };
}
