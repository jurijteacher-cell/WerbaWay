'use client';

import { openVideoChannel, type VideoChannel } from './channel';
import type { CropIn, CropOut } from './crop.worker';
import {
  defaultCrops,
  fitRect,
  iceGathered,
  randomId,
  RELAY_FRAME_MS,
  RELAY_TTL_MS,
  RTC_CONFIG,
  videoTopic,
  type Crops,
  type VideoMsg,
} from './protocol';

export type TeacherVideo = {
  status: 'idle' | 'picking' | 'live';
  studentId: string | null;
  studentName: string;
  /** вкладка чи вікно дзвінка — для вибору рамок */
  capture: MediaStream | null;
  /** готова смужка з двома віконцями */
  strip: MediaStream | null;
  aspect: number;
  crops: Crops | null;
  /** скільки вкладок учня зараз отримують відео */
  viewers: number;
  /** вікно дзвінка змінило пропорції: рамки, найпевніше, вже не на обличчях */
  moved: boolean;
  error: 'unsupported' | 'failed' | null;
};

const IDLE: TeacherVideo = {
  status: 'idle', studentId: null, studentName: '', capture: null, strip: null, aspect: 16 / 9, crops: null, viewers: 0, moved: false, error: null,
};
const LS_KEY = 'ww.video.crops';
const MAX_PEERS = 4;
/** два віконця до 960×720 без видимого стиснення; повільнішому інтернету WebRTC зменшить сам */
const MAX_BITRATE = 5_000_000;

/** рамки пам'ятаємо окремо для кожного вигляду джерела: «browser:1.78», «window:1.6» */
type Saved = Record<string, Crops>;
type Peer = { pid: string; pc: RTCPeerConnection | null; relayAt: number };
// нестандартні (поки лише Chromium) потоки кадрів
type Insertable = {
  MediaStreamTrackProcessor?: new (o: { track: MediaStreamTrack }) => { readable: ReadableStream<VideoFrame> };
  MediaStreamTrackGenerator?: new (o: { kind: 'video' }) => MediaStreamTrack & { writable: WritableStream<VideoFrame> };
  CaptureController?: new () => { setFocusBehavior: (b: 'no-focus-change') => void };
};

function readSaved(): Saved {
  try {
    return (JSON.parse(localStorage.getItem(LS_KEY) ?? '{}') as Saved | null) ?? {};
  } catch {
    return {};
  }
}
const sameAspect = (a: number, b: number) => Math.abs(a / b - 1) < 0.02;

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * Відео викладача живе поза сторінками (одне на вкладку): перехід між сторінками сайту його не обриває.
 * Компоненти читають стан через useSyncExternalStore.
 */
class TeacherVideoEngine {
  state: TeacherVideo = IDLE;
  private subs = new Set<() => void>();
  private ch: VideoChannel | null = null;
  private worker: Worker | null = null;
  private peers = new Map<string, Peer>();
  private sid = '';
  /** пропорції вікна дзвінка, для яких вибрано рамки */
  private cropsAspect = 0;
  private asking = false;
  private snapping = false;

  subscribe = (fn: () => void) => {
    this.subs.add(fn);
    return () => {
      this.subs.delete(fn);
    };
  };
  snapshot = () => this.state;
  serverSnapshot = () => IDLE;
  private set(p: Partial<TeacherVideo>) {
    this.state = { ...this.state, ...p };
    this.subs.forEach((f) => f());
  }

  /** викликати просто з кліку: браузер показує вікно вибору вкладки лише у відповідь на дію людини */
  async start(studentId: string, studentName: string) {
    if (this.asking) return;
    const w = window as unknown as Insertable;
    if (!navigator.mediaDevices?.getDisplayMedia || !w.MediaStreamTrackProcessor || !w.MediaStreamTrackGenerator) {
      this.set({ error: 'unsupported' });
      return;
    }
    this.asking = true;
    let capture: MediaStream;
    try {
      const controller = w.CaptureController ? new w.CaptureController() : undefined;
      capture = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 30 } },
        audio: false, // звук лишається в дзвінку
        controller,
        selfBrowserSurface: 'exclude',
        monitorTypeSurfaces: 'exclude',
        surfaceSwitching: 'include',
      } as DisplayMediaStreamOptions);
      try {
        // викладач лишається в уроці, а не перелітає у дзвінок
        controller?.setFocusBehavior('no-focus-change');
      } catch {
        /* вибрано вікно, а не вкладку */
      }
    } catch (e) {
      // NotAllowedError — закрили вікно вибору: це не помилка
      if ((e as Error)?.name !== 'NotAllowedError') this.set({ error: 'failed' });
      else this.set({ error: null });
      return;
    } finally {
      this.asking = false;
    }

    this.stop();
    const track = capture.getVideoTracks()[0];
    try {
      const processor = new w.MediaStreamTrackProcessor({ track });
      const generator = new w.MediaStreamTrackGenerator({ kind: 'video' });
      generator.contentHint = 'motion';
      const worker = new Worker(new URL('./crop.worker.ts', import.meta.url));
      this.worker = worker;
      worker.onmessage = (e: MessageEvent<CropOut>) => this.onWorker(e.data);
      const init: CropIn = { k: 'init', readable: processor.readable, writable: generator.writable };
      worker.postMessage(init, [processor.readable, generator.writable] as unknown as Transferable[]);
      track.addEventListener('ended', () => {
        if (this.state.capture === capture) this.stop();
      });
      const s = track.getSettings();
      this.set({
        ...IDLE, status: 'picking', studentId, studentName, capture, strip: new MediaStream([generator]),
        aspect: s.width && s.height ? s.width / s.height : 16 / 9,
      });
    } catch (e) {
      console.error('[lesson-video] start', e);
      capture.getTracks().forEach((x) => x.stop());
      this.worker?.terminate();
      this.worker = null;
      this.set({ ...IDLE, error: 'failed' });
      return;
    }

    this.sid = randomId();
    this.ch = openVideoChannel(videoTopic(studentId), (m) => void this.onMessage(m), () => this.announce());
  }

  private sourceKey() {
    const { capture, aspect } = this.state;
    return `${capture?.getVideoTracks()[0]?.getSettings().displaySurface ?? 'browser'}:${aspect.toFixed(1)}`;
  }

  /**
   * Рамки, з яких починає вікно вибору. Збережені лише підставляємо, а підтверджує завжди викладач:
   * інакше в іншій програмі учень міг би побачити чужий чат замість обличчя.
   */
  suggested(): Crops {
    const { crops, aspect } = this.state;
    const base = crops ?? readSaved()[this.sourceKey()];
    return base ? { teacher: fitRect(base.teacher, aspect), student: fitRect(base.student, aspect) } : defaultCrops(aspect);
  }

  confirm(crops: Crops) {
    if (!this.worker) return;
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ ...readSaved(), [this.sourceKey()]: crops }));
    } catch {
      /* приватний режим — рамки виберемо наступного разу знову */
    }
    this.cropsAspect = this.state.aspect;
    this.post({ k: 'crops', crops });
    this.set({ status: 'live', crops, moved: false });
    this.announce();
  }

  repick() {
    if (this.state.status === 'live') this.set({ status: 'picking' });
  }

  /** закрити вибір рамок: були рамки — відео йде з ними далі, не було — зупиняємо */
  cancelPick() {
    if (this.state.crops) this.set({ status: 'live' });
    else this.stop();
  }

  clearError() {
    this.set({ error: null });
  }

  stop() {
    const { capture, status } = this.state;
    if (status === 'idle') return;
    const ch = this.ch;
    this.ch = null;
    if (ch) void ch.send({ k: 'off' }).finally(() => ch.close());
    this.peers.forEach((p) => p.pc?.close());
    this.peers.clear();
    this.worker?.terminate();
    this.worker = null;
    this.snapping = false;
    this.state.strip?.getTracks().forEach((x) => x.stop());
    capture?.getTracks().forEach((x) => x.stop());
    this.set(IDLE);
  }

  private post(m: CropIn) {
    this.worker?.postMessage(m);
  }

  private announce() {
    if (this.state.crops) void this.ch?.send({ k: 'on', sid: this.sid });
  }

  private onWorker(m: CropOut) {
    if (m.k === 'size') {
      const aspect = m.w / m.h;
      this.set({ aspect, moved: !!this.state.crops && !sameAspect(aspect, this.cropsAspect) });
    } else if (m.k === 'tick') {
      this.dropSilent();
      this.announce();
    } else if (m.k === 'snap') {
      const ch = this.ch;
      const next = () => {
        this.snapping = false;
        this.relay();
      };
      // наступний кадр — лише коли сервер прийняв цей: повільний інтернет сам зменшує частоту
      if (ch) void ch.send({ k: 'frame', d: toBase64(m.buf) }).then(next, next);
    }
  }

  private dropSilent() {
    for (const [tab, p] of this.peers) if (!p.pc && Date.now() - p.relayAt > RELAY_TTL_MS) this.peers.delete(tab);
    this.count();
  }

  private count() {
    let n = 0;
    this.peers.forEach((p) => {
      if (!p.pc || p.pc.connectionState === 'connected') n++;
    });
    if (n !== this.state.viewers) this.set({ viewers: n });
  }

  private relay() {
    if (this.snapping || !this.worker || ![...this.peers.values()].some((p) => !p.pc)) return;
    this.snapping = true;
    this.post({ k: 'snap', after: RELAY_FRAME_MS });
  }

  private async onMessage(m: VideoMsg) {
    if (!this.state.crops) return; // рамки ще не вибрані — назовні не йде нічого
    if (m.k === 'bye') {
      this.peers.get(m.tab)?.pc?.close();
      this.peers.delete(m.tab);
      this.count();
    } else if (m.k === 'answer') {
      const p = this.peers.get(m.tab);
      if (!p?.pc || p.pid !== m.pid || p.pc.signalingState !== 'have-local-offer') return;
      await p.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch((e) => console.error('[lesson-video] answer', e));
    } else if (m.k === 'hi') {
      const old = this.peers.get(m.tab);
      old?.pc?.close();
      if (!old && this.peers.size >= MAX_PEERS) return;
      if (m.relay) {
        this.peers.set(m.tab, { pid: '', pc: null, relayAt: Date.now() });
        this.count();
        this.relay();
      } else await this.offer(m.tab);
    }
  }

  private async offer(tab: string) {
    const { strip } = this.state;
    const track = strip?.getVideoTracks()[0];
    if (!strip || !track) return;
    const pid = randomId();
    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.peers.set(tab, { pid, pc, relayAt: 0 });
    const mine = () => this.peers.get(tab)?.pc === pc;
    pc.addEventListener('connectionstatechange', () => {
      if (!mine()) return;
      if (pc.connectionState === 'failed') {
        pc.close();
        this.peers.delete(tab);
      }
      this.count();
    });
    try {
      const sender = pc.addTrack(track, strip);
      await pc.setLocalDescription(await pc.createOffer());
      const params = sender.getParameters();
      if (params.encodings?.[0]) {
        params.encodings[0].maxBitrate = MAX_BITRATE;
        params.degradationPreference = 'maintain-resolution';
        await sender.setParameters(params).catch(() => undefined);
      }
      await iceGathered(pc);
      if (mine() && pc.localDescription) await this.ch?.send({ k: 'offer', to: tab, sid: this.sid, pid, sdp: pc.localDescription.sdp });
    } catch (e) {
      // з'єднання закрили посеред домовленості (учень перезавантажив сторінку) — він попросить знову
      if (mine()) console.error('[lesson-video] offer', e);
    }
  }
}

export const teacherVideo = new TeacherVideoEngine();
