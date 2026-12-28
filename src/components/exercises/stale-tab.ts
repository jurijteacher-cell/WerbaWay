/**
 * Вправа завжди вантажиться свіжою, а сторінка лекції навколо неї може бути відкрита ще з минулого уроку
 * (ноутбук закрили й відкрили через кілька днів). Тоді в учня й викладача різний поділ на сторінки.
 * Стара сторінка сама цього не знає (її код старий), тож оновлює її вправа: блокнот без `data-page` —
 * до 28.12.2026. Відповіді не губляться: вони збережені в браузері й на сервері.
 * Новіші сторінки перевіряють себе самі — useFreshLesson.
 */
export const STALE_TAB_SCRIPT = `try{(function(){
if(window.parent===window)return;
var w=window.parent,l=w.location;
if(l.origin!==location.origin)return;
var b=w.document.querySelector('.lp-pager');
if(!b||b.hasAttribute('data-page'))return;
var k='ww_stale_tab',t=Number(w.sessionStorage.getItem(k)||0);
if(Date.now()-t<600000)return;
w.sessionStorage.setItem(k,String(Date.now()));
if(/^\\/(learn|s)\\//.test(l.pathname))l.replace(l.pathname+'?ex='+encodeURIComponent(location.pathname+location.search));
else l.reload();
})()}catch(e){}`;
