import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { sendWithTimeout } from '@/lib/realtime-send';
import { VIDEO_EVENT, type VideoMsg } from './protocol';

export type VideoChannel = {
  /** true — сервер прийняв */
  send: (m: VideoMsg) => Promise<boolean>;
  close: () => void;
};

/** Приватний канал `video:<uid учня>` з перепідключенням 2→30 с — той самий підхід, що в DockChannelProvider. */
export function openVideoChannel(topic: string, onMessage: (m: VideoMsg) => void, onReady: () => void): VideoChannel {
  const supabase = createClient();
  let closed = false;
  let ready = false;
  let fails = 0;
  let ch: RealtimeChannel | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;

  const again = () => {
    ready = false;
    if (closed || retry) return;
    retry = setTimeout(() => {
      retry = null;
      const old = ch;
      ch = null;
      if (old) void supabase.removeChannel(old);
      void join();
    }, Math.min(30_000, 2_000 * 2 ** fails++));
  };

  const join = async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (closed) return;
      if (data.session?.access_token) supabase.realtime.setAuth(data.session.access_token);
      const own: RealtimeChannel = supabase.channel(topic, { config: { private: true, broadcast: { self: false, ack: true } } });
      ch = own;
      own.on('broadcast', { event: VIDEO_EVENT }, ({ payload }) => {
        const m = payload as VideoMsg;
        if (!closed && m && typeof m.k === 'string') onMessage(m);
      });
      own.subscribe((status) => {
        if (closed || ch !== own) return;
        if (status === 'SUBSCRIBED') {
          if (retry) clearTimeout(retry);
          retry = null;
          fails = 0;
          ready = true;
          onReady();
        } else again();
      });
    } catch {
      again();
    }
  };
  void join();

  return {
    send: async (m) => {
      if (!ch || !ready) return false;
      return (await sendWithTimeout(ch, { type: 'broadcast', event: VIDEO_EVENT, payload: m })) === 'ok';
    },
    close: () => {
      closed = true;
      ready = false;
      if (retry) clearTimeout(retry);
      if (ch) void supabase.removeChannel(ch);
      ch = null;
    },
  };
}
