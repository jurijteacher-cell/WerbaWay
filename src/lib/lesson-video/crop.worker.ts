/**
 * Вирізає з кадрів дзвінка два віконця й складає їх поруч. У воркері — бо викладач може перейти у
 * вікно дзвінка, а таймери й canvas схованої сторінки браузер пригальмовує.
 */
import { CELL_H, CELL_MAX, CELL_MIN, CELL_W, rectH, TICK_MS, type Crops, type Rect } from './protocol';

export type CropIn =
  | { k: 'init'; readable: ReadableStream<VideoFrame>; writable: WritableStream<VideoFrame> }
  | { k: 'crops'; crops: Crops | null }
  | { k: 'snap'; after: number };
export type CropOut = { k: 'size'; w: number; h: number } | { k: 'snap'; buf: ArrayBuffer } | { k: 'tick' };

const scope = self as unknown as {
  postMessage: (m: CropOut, transfer?: Transferable[]) => void;
  onmessage: ((e: MessageEvent<CropIn>) => void) | null;
};

/** стеля ≈ 30 кадрів/с, із запасом на нерівний крок: інакше викидали б кожен другий кадр */
const MIN_GAP_MS = 22;

const strip = new OffscreenCanvas(CELL_MIN * 2, (CELL_MIN * CELL_H) / CELL_W);
const g = strip.getContext('2d', { alpha: false })!;
/** запасний шлях через сервер: дрібніше, бо кожен кадр — окреме повідомлення */
const small = new OffscreenCanvas(720, 270);
const gs = small.getContext('2d', { alpha: false })!;

let crops: Crops | null = null;
let writer: WritableStreamDefaultWriter<VideoFrame> | null = null;
let last: VideoFrame | null = null;
let size = '';
let drawnAt = 0;

function draw(frame: VideoFrame, c: Crops) {
  const W = frame.displayWidth;
  const H = frame.displayHeight;
  // роздільність джерела без зайвого масштабування; крок 16 — щоб кодувальник не перезапускався від дрібних змін
  const px = Math.max(c.teacher.w, c.student.w) * W;
  const cw = Math.min(CELL_MAX, Math.max(CELL_MIN, Math.ceil(px / 16) * 16));
  const ch = (cw * CELL_H) / CELL_W;
  if (strip.width !== cw * 2) {
    strip.width = cw * 2;
    strip.height = ch;
  }
  g.imageSmoothingQuality = 'high';
  const cell = (r: Rect, x: number) => {
    const h = rectH(r.w, W / H);
    g.drawImage(frame, r.x * W, r.y * H, r.w * W, h * H, x, 0, cw, ch);
  };
  cell(c.teacher, 0);
  cell(c.student, cw);
}

function emit() {
  if (!writer || !last || !crops) return;
  // час — до малювання: інакше повільне малювання «з'їдало» б наступний кадр
  drawnAt = performance.now();
  draw(last, crops);
  // черга повна (кодувальник не встигає) — кадр пропускаємо, а не накопичуємо затримку
  if ((writer.desiredSize ?? 1) <= 0) return;
  const out = new VideoFrame(strip, { timestamp: Math.round(drawnAt * 1000) });
  writer.write(out).catch(() => out.close());
}

async function pump(readable: ReadableStream<VideoFrame>) {
  const reader = readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done || !value) return;
    const s = `${value.displayWidth}x${value.displayHeight}`;
    if (s !== size) {
      size = s;
      scope.postMessage({ k: 'size', w: value.displayWidth, h: value.displayHeight });
    }
    last?.close();
    last = value;
    if (performance.now() - drawnAt >= MIN_GAP_MS) emit();
  }
}

// картинка в дзвінку застигла — браузер нових кадрів не дає, а учень, що щойно підключився, має щось побачити
setInterval(() => {
  if (performance.now() - drawnAt > 900) emit();
}, 1000);
setInterval(() => scope.postMessage({ k: 'tick' }), TICK_MS);

scope.onmessage = (e) => {
  const m = e.data;
  if (m.k === 'init') {
    writer = m.writable.getWriter();
    void pump(m.readable).catch(() => undefined);
  } else if (m.k === 'crops') {
    crops = m.crops;
    emit();
  } else if (m.k === 'snap') {
    setTimeout(async () => {
      gs.drawImage(strip, 0, 0, small.width, small.height);
      const blob = await small.convertToBlob({ type: 'image/jpeg', quality: 0.55 });
      const buf = await blob.arrayBuffer();
      scope.postMessage({ k: 'snap', buf }, [buf]);
    }, m.after);
  }
};
