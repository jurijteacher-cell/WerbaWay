/**
 * Знак Werba Way: у кільці — літера W, а поверх неї знак фоновим зображенням.
 *
 * Раніше знак був <img> з onLoad/onError і opacity 0 до завантаження. У Safari (і при відновленні вкладки з кешу)
 * подія onLoad інколи не приходила, а `img.complete` у момент гідратації ще був false — картинка лишалася
 * невидимою назавжди, і в шапці було порожнє біле кільце (Юра, 09.12.2026).
 * Фонове зображення не потребує JS: завантажилось — перекриває W, не завантажилось — видно W.
 * `image-set` віддає webp, а старим браузерам — png.
 */
export function Mark({ size = 44, className = '' }: { size?: number; className?: string }) {
  return (
    <span
      className={`relative grid shrink-0 place-items-center overflow-hidden ${className}`}
      style={/\bw-/.test(className) ? undefined : { width: size, height: size }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 grid place-items-center rounded-full bg-white font-display font-bold text-[#151c3c]"
        style={{ fontSize: size * 0.52 }}
      >
        W
      </span>
      <span aria-hidden="true" className="ww-mark-img absolute inset-0 rounded-full" />
    </span>
  );
}
