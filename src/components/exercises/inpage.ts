/**
 * До першого малювання: чи вікно /embed або /slides стоїть на сторінці нашого сайту (лекція, довідник,
 * «Дивитися»). Тоді воно — частина аркуша, без шапки Werba Way і другої «сторінки» навколо
 * (html.ww-inpage у notebook.css; Юра, 26.12.2026: жодного «вікна у вікні»).
 */
export const INPAGE_SCRIPT = `try{if(window.parent!==window&&window.parent.location.origin===location.origin)document.documentElement.classList.add('ww-framed','ww-inpage')}catch(e){}`;
