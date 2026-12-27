/**
 * Відео з дзвінка (Preply, Google Meet, Zoom, Discord) в уроці (docs/LESSON_VIDEO.md).
 *
 * Викладач показує сайту вкладку чи вікно з дзвінком (getDisplayMedia), воркер вирізає з неї два віконця —
 * викладача й учня — і складає їх поруч в один кадр («смужку»). Смужка йде учневі напряму (WebRTC);
 * не вдалося з'єднатись напряму — кадрами через цей самий канал. Учень нічого не вмикає.
 *
 *   учень ──hi──▶ викладач ──offer──▶ учень ──answer──▶ викладач
 */
export const videoTopic = (studentId: string) => `video:${studentId}`;
export const VIDEO_EVENT = 'v';

export type VideoMsg =
  /** викладач: відео йде (одразу й далі раз на TICK_MS, щоб учень, який щойно зайшов чи загубив зв'язок, підключився) */
  | { k: 'on'; sid: string }
  | { k: 'off' }
  | { k: 'offer'; to: string; sid: string; pid: string; sdp: string }
  /** запасний шлях: кадр-смужка, jpeg у base64 */
  | { k: 'frame'; d: string }
  /** учень: дай відео цій вкладці; relay — напряму не вийшло, шли кадрами */
  | { k: 'hi'; tab: string; relay: boolean }
  | { k: 'answer'; tab: string; pid: string; sdp: string }
  | { k: 'bye'; tab: string };

/** частки від кадру дзвінка (0…1); у пікселях рамка завжди 4:3 */
export type Rect = { x: number; y: number; w: number };
export type Crops = { teacher: Rect; student: Rect };

/** пропорції віконця; у смужці ліве — викладач, праве — учень */
export const CELL_W = 4;
export const CELL_H = 3;
/** ширина віконця в пікселях — як у джерелі, але в цих межах: дрібніше розмите, більше на сторінці не видно */
export const CELL_MIN = 480;
export const CELL_MAX = 960;

export const TICK_MS = 10_000;
/** стільки учень чекає прямого з'єднання, перш ніж просити кадри */
export const P2P_WAIT_MS = 6_000;
/** учень на запасному шляху нагадує про себе; викладач забуває про вкладку, що мовчить */
export const RELAY_PING_MS = 15_000;
export const RELAY_TTL_MS = 40_000;
/** не частіше, ніж кадр на стільки */
export const RELAY_FRAME_MS = 250;

export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }],
};

/** висота рамки 4:3 у частках висоти кадру; aspect — ширина/висота кадру */
export const rectH = (w: number, aspect: number) => (w * aspect * CELL_H) / CELL_W;

/** рамка повністю всередині кадру */
export function fitRect(r: Rect, aspect: number): Rect {
  const maxW = Math.min(1, CELL_W / CELL_H / aspect);
  const w = Math.min(maxW, Math.max(0.05, r.w));
  const h = rectH(w, aspect);
  return { w, x: Math.min(1 - w, Math.max(0, r.x)), y: Math.min(1 - h, Math.max(0, r.y)) };
}

/** перша підказка: вигляд дзвінка «сітка» — двоє поруч */
export function defaultCrops(aspect: number): Crops {
  const box = (cx: number) => {
    const { w } = fitRect({ x: 0, y: 0, w: 0.36 }, aspect);
    return fitRect({ w, x: cx - w / 2, y: 0.5 - rectH(w, aspect) / 2 }, aspect);
  };
  return { student: box(0.27), teacher: box(0.73) };
}

/** усі кандидати одразу в SDP: одне повідомлення замість десятка */
export function iceGathered(pc: RTCPeerConnection, maxMs = 2_000): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const id = setTimeout(done, maxMs);
    function done() {
      clearTimeout(id);
      pc.removeEventListener('icegatheringstatechange', on);
      resolve();
    }
    function on() {
      if (pc.iceGatheringState === 'complete') done();
    }
    pc.addEventListener('icegatheringstatechange', on);
  });
}

export const randomId = () => Math.random().toString(36).slice(2, 10);
