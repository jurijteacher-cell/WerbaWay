/** Файли в чаті викладач ↔ учень: що приймаємо і як зберігаємо в meta.file повідомлення */

/** Бакет Supabase Storage (публічний: шлях містить випадковий UUID, посилання бачать лише учасники розмови) */
export const CHAT_BUCKET = 'chat-files';
export const CHAT_FILE_MAX = 25 * 1024 * 1024;

export const CHAT_IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp', 'heic', 'heif'];
export const CHAT_DOC_EXT = ['pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'ppt', 'pptx', 'odp', 'xls', 'xlsx', 'ods', 'csv'];
/** для <input accept> */
export const CHAT_ACCEPT = ['image/*', ...CHAT_DOC_EXT.map((e) => `.${e}`)].join(',');

export type ChatFileKind = 'img' | 'pdf' | 'doc';
export type ChatFile = { url: string; name: string; size: number; kind: ChatFileKind; w?: number; h?: number };

export const extOf = (name: string) => (name.toLowerCase().match(/\.([a-z0-9]{1,6})$/)?.[1] ?? '');

export function chatFileKind(name: string, type = ''): ChatFileKind | null {
  const e = extOf(name);
  if (e === 'pdf' || type === 'application/pdf') return 'pdf';
  // svg не приймаємо: може містити скрипт
  if (CHAT_IMG_EXT.includes(e) || (type.startsWith('image/') && type !== 'image/svg+xml')) return 'img';
  if (CHAT_DOC_EXT.includes(e)) return 'doc';
  return null;
}

/** Ім'я для файлу з буфера обміну (там часто «image.png» або порожньо) */
export function chatFileName(f: { name: string; type: string }): string {
  if (f.name && extOf(f.name)) return f.name;
  const sub = (f.type.split('/')[1] ?? 'png').replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '');
  return `${f.name || 'image'}.${sub || 'png'}`;
}

/** meta.file з повідомлення — лише якщо посилання https і поля на місці */
export function fileOf(meta: Record<string, unknown> | null | undefined): ChatFile | null {
  const f = meta?.file as Partial<ChatFile> | undefined;
  if (!f || typeof f !== 'object') return null;
  if (typeof f.url !== 'string' || !/^(https:\/\/|blob:https?:\/\/)[^\s"'<>]+$/.test(f.url) || f.url.length > 1000) return null;
  if (typeof f.name !== 'string' || (f.kind !== 'img' && f.kind !== 'pdf' && f.kind !== 'doc')) return null;
  return {
    url: f.url,
    name: f.name.slice(0, 200),
    size: typeof f.size === 'number' ? f.size : 0,
    kind: f.kind,
    w: typeof f.w === 'number' ? f.w : undefined,
    h: typeof f.h === 'number' ? f.h : undefined,
  };
}

/** Як відкрити документ: Office — у переглядачі Microsoft (без завантаження), решта — напряму */
export function chatOpenUrl(f: ChatFile): string {
  const e = extOf(f.name);
  if (['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'].includes(e)) return `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(f.url)}`;
  return f.url;
}

export function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
