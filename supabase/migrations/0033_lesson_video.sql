-- Відео з дзвінка в уроці (docs/LESSON_VIDEO.md): приватний канал video:<uid учня>.
-- Ним ідуть лише домовленість про пряме з'єднання WebRTC і, якщо воно неможливе, кадри запасного шляху.
-- Нічого не зберігається. Доступ — як у class:/dock: — викладач або сам учень.
drop policy if exists "video channel: receive" on realtime.messages;
create policy "video channel: receive" on realtime.messages for select to authenticated using (
  (select realtime.topic()) like 'video:%'
  and realtime.messages.extension = 'broadcast'
  and (public.is_teacher() or (select realtime.topic()) = 'video:' || (select auth.uid())::text)
);

drop policy if exists "video channel: send" on realtime.messages;
create policy "video channel: send" on realtime.messages for insert to authenticated with check (
  (select realtime.topic()) like 'video:%'
  and realtime.messages.extension = 'broadcast'
  and (public.is_teacher() or (select realtime.topic()) = 'video:' || (select auth.uid())::text)
);
