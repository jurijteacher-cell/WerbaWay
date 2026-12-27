/** Фото й відео редактора лекцій: спільне для браузера й сервера */
export const MEDIA_BUCKET = 'lecture-media';
export const MEDIA_MAX = 50 * 1024 * 1024;
export const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
export const VIDEO_EXT = ['mp4', 'webm', 'mov', 'm4v'];

export function mediaExt(name: string): string | null {
  const e = name.split('.').pop()?.toLowerCase() ?? '';
  return [...IMAGE_EXT, ...VIDEO_EXT].includes(e) ? e : null;
}

/** Посилання YouTube у будь-якому вигляді → id ролика */
export function youtubeId(url: string): string | null {
  const m = url.trim().match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/);
  return m ? m[1] : null;
}
export const isVideoFile = (url: string) => /^https:\/\/[^\s"]+\.(mp4|webm|mov|m4v)(\?[^\s"]*)?$/i.test(url.trim());
