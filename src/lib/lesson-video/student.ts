'use client';

import { openVideoChannel } from './channel';
import { iceGathered, P2P_WAIT_MS, randomId, RELAY_PING_MS, RTC_CONFIG, TICK_MS, videoTopic, type VideoMsg } from './protocol';

export type StudentVideoState = { stream: MediaStream | null; frame: string | null };

/** викладач зник без «off» (закрив браузер): стільки мовчання — і віконця прибираємо */
const SILENCE_MS = TICK_MS * 4;
/** коротке мигання мережі WebRTC лікує сам */
const DISCONNECT_GRACE_MS = 5_000;

/** Бік учня: сам просить відео, щойно викладач його ввімкнув. Повертає функцію зупинки. */
export function watchLessonVideo(studentId: string, onState: (s: StudentVideoState) => void): () => void {
  const tab = randomId();
  let sid: string | null = null;
  let pc: RTCPeerConnection | null = null;
  let relay = false;
  let heardAt = 0;
  let askedAt = 0;
  /** напряму вже виходило — після обриву (телефон заснув) знову пробуємо напряму, а не кадрами */
  let direct = false;
  let shown = false;
  let wait: ReturnType<typeof setTimeout> | null = null;

  const show = (s: StudentVideoState) => {
    shown = !!(s.stream || s.frame);
    onState(s);
  };
  const stopWait = () => {
    if (wait) clearTimeout(wait);
    wait = null;
  };
  const dropPc = () => {
    stopWait();
    const old = pc;
    pc = null;
    old?.close();
  };
  const reset = () => {
    dropPc();
    sid = null;
    relay = false;
    direct = false;
    if (shown) show({ stream: null, frame: null });
  };
  const ask = () => {
    askedAt = Date.now();
    void ch.send({ k: 'hi', tab, relay });
    // викладач ще не озивався — чекати нема чого
    if (relay || !sid) return;
    stopWait();
    wait = setTimeout(toRelay, P2P_WAIT_MS);
  };
  const toRelay = () => {
    dropPc();
    relay = true;
    if (document.visibilityState !== 'hidden') ask();
  };

  const accept = async (m: Extract<VideoMsg, { k: 'offer' }>) => {
    if (relay) return;
    sid = m.sid;
    heardAt = Date.now();
    stopWait();
    wait = setTimeout(toRelay, P2P_WAIT_MS);
    const old = pc;
    const own = new RTCPeerConnection(RTC_CONFIG);
    pc = own;
    old?.close();
    let incoming: MediaStream | null = null;
    own.addEventListener('track', (e) => {
      // показуємо кадр одразу, без запасу на рівність: розмова важливіша за ідеальну плавність
      if ('jitterBufferTarget' in e.receiver) e.receiver.jitterBufferTarget = 0;
      incoming = e.streams[0] ?? new MediaStream([e.track]);
    });
    own.addEventListener('connectionstatechange', () => {
      if (pc !== own) return;
      const st = own.connectionState;
      if (st === 'connected') {
        stopWait();
        direct = true;
        // лише тепер: до з'єднання віконця були б порожні
        if (incoming) show({ stream: incoming, frame: null });
      } else if (st === 'failed') {
        if (direct) {
          direct = false;
          dropPc();
          ask();
        } else toRelay();
      }
      else if (st === 'disconnected') {
        stopWait();
        // викладач міг просто закрити вкладку — застиглі обличчя не лишаємо
        wait = setTimeout(() => {
          dropPc();
          show({ stream: null, frame: null });
          ask();
        }, DISCONNECT_GRACE_MS);
      }
    });
    try {
      await own.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      await own.setLocalDescription(await own.createAnswer());
      await iceGathered(own);
      if (pc === own && own.localDescription) await ch.send({ k: 'answer', tab, pid: m.pid, sdp: own.localDescription.sdp });
    } catch (e) {
      console.error('[lesson-video] accept', e);
      if (pc === own) toRelay();
    }
  };

  const ch = openVideoChannel(
    videoTopic(studentId),
    (m) => {
      if (m.k === 'on') {
        heardAt = Date.now();
        if (m.sid !== sid) {
          reset();
          sid = m.sid;
          ask();
        } else if (!relay && !pc && !wait) ask();
      } else if (m.k === 'off') reset();
      else if (m.k === 'offer' && m.to === tab) void accept(m);
      else if (m.k === 'frame' && relay && sid) {
        heardAt = Date.now();
        // розмітка приймає лише jpeg у base64
        if (typeof m.d === 'string' && /^[A-Za-z0-9+/=]+$/.test(m.d)) show({ stream: null, frame: `data:image/jpeg;base64,${m.d}` });
      }
    },
    // (пере)підключились до каналу: викладач міг увімкнути відео раніше, ніж учень зайшов
    () => {
      if (pc?.connectionState !== 'connected') ask();
    }
  );

  const timer = setInterval(() => {
    if (sid && pc?.connectionState !== 'connected' && Date.now() - heardAt > SILENCE_MS) reset();
    else if (sid && relay && document.visibilityState !== 'hidden' && Date.now() - askedAt > RELAY_PING_MS) ask();
  }, 5_000);

  // кадри через сервер у схованій вкладці ніхто не бачить — не просимо їх
  const onVisible = () => {
    if (!sid || !relay) return;
    if (document.visibilityState === 'hidden') void ch.send({ k: 'bye', tab });
    else {
      if (direct) relay = direct = false;
      ask();
    }
  };
  const onLeave = () => void ch.send({ k: 'bye', tab });
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pagehide', onLeave);

  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('pagehide', onLeave);
    dropPc();
    void ch.send({ k: 'bye', tab }).finally(ch.close);
  };
}
