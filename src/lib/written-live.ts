/**
 * Письмові відповіді в «Дивитися учня». Чернетка поля «Письмова відповідь» живе в localStorage учня
 * (`ww_wa_v1|<slug>|<pageKey>`); маячок учня (LiveBeacon) шле її викладачеві як стан вікна
 * `wa:<slug>|<pageKey>` зі scope `d`, а LiveWatch віддає її полю-спостерігачу (WrittenAnswerWatch).
 * Подій `storage` у тій самій вкладці немає, тож поле саме кидає WA_EVENT.
 */
export const WA_PREFIX = 'ww_wa_v1|';
export const WA_LIVE = 'wa:';
export const waLiveKey = (slug: string, pageKey: string) => `${WA_LIVE}${slug}|${pageKey}`;
export const waStoreKey = (liveKey: string) => WA_PREFIX + liveKey.slice(WA_LIVE.length);
/** вікно учня: чернетку змінено — detail { key, d } */
export const WA_EVENT = 'ww:wa';
/** вікно викладача: стан від учня → поле — detail { key, d } */
export const WA_STATE_EVENT = 'ww:wa-state';
/** вікно викладача: поле змонтувалось, дай стан — detail { key } */
export const WA_HELLO_EVENT = 'ww:wa-hello';
