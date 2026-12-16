'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { CHAT_BUCKET, CHAT_FILE_MAX, chatFileKind, chatFileName, type ChatFile } from './chat-file-types';

/**
 * Файл у чат (картинка, PDF, документ): сервер видає одноразове підписане посилання
 * (/api/chat/file), браузер кладе файл напряму в Supabase Storage (Vercel не пропускає тіла понад 4,5 МБ).
 */
export class ChatFileError extends Error {}

function imgSize(blob: Blob): Promise<{ w: number; h: number } | null> {
  return new Promise((res) => {
    const u = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => {
      res(im.naturalWidth ? { w: im.naturalWidth, h: im.naturalHeight } : null);
      URL.revokeObjectURL(u);
    };
    im.onerror = () => {
      res(null);
      URL.revokeObjectURL(u);
    };
    im.src = u;
  });
}

export async function uploadChatFile(supabase: SupabaseClient, file: File, studentId: string): Promise<ChatFile> {
  const name = chatFileName(file);
  const kind = chatFileKind(name, file.type);
  if (!kind) throw new ChatFileError('type');
  if (file.size > CHAT_FILE_MAX) throw new ChatFileError('size');
  const r = await fetch('/api/chat/file', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, size: file.size, studentId }),
  });
  if (!r.ok) throw new ChatFileError(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'upload');
  const { path, token, url } = (await r.json()) as { path: string; token: string; url: string };
  const [{ error }, dim] = await Promise.all([
    supabase.storage.from(CHAT_BUCKET).uploadToSignedUrl(path, token, file, { contentType: file.type || undefined }),
    kind === 'img' ? imgSize(file) : Promise.resolve(null),
  ]);
  if (error) throw new ChatFileError('upload');
  return { url, name, size: file.size, kind, ...(dim ?? {}) };
}
