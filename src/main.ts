import '@fontsource-variable/onest/wght.css';
import '@fontsource/pt-serif/cyrillic-400.css';
import '@fontsource/pt-serif/latin-400.css';
import '@fontsource/pt-serif/cyrillic-400-italic.css';
import '@fontsource/pt-serif/latin-400-italic.css';
import './styles.css';
import { PRODUCTS, SHOP, BY_SKU, loadDescriptions } from './data';
import { buildIndex } from './search/engine';
import { renderHeader } from './header';
import { wireGlobal } from './components';
import { renderHome } from './views/home';
import { renderCatalog } from './views/catalog';
import { renderProduct } from './views/product';
import { renderCart } from './views/cart';
import { renderHow, renderAbout, renderPayment } from './views/pages';
import { icon } from './icons';

buildIndex(PRODUCTS);
// Поиск по названиям работает сразу; фрагменты описаний подгружаются позже и пересобирают индекс.
(window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 800)))(() => {
  loadDescriptions().then((m) => { for (const p of PRODUCTS) p.description = m[p.sku] ?? ''; buildIndex(PRODUCTS); }).catch(() => {});
});
renderHeader(document.getElementById('top')!);
wireGlobal();
const topEl = document.getElementById('top')!;
new ResizeObserver(() => document.documentElement.style.setProperty('--hdr', topEl.offsetHeight + 'px')).observe(topEl);

const toTop = document.createElement('button');
toTop.id = 'to-top';
toTop.type = 'button';
toTop.setAttribute('aria-label', 'Наверх');
toTop.innerHTML = '<img src="img/mark.svg" alt="">';
document.body.append(toTop);
toTop.addEventListener('click', () => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
});
const MIN_MARK = 72;
const MAX_MARK = 140;
const MARK_PAD = 24;
function placeFieldMark() {
  const wrap = topEl.querySelector('.wrap') as HTMLElement | null;
  if (!wrap) return;
  const field = wrap.getBoundingClientRect().left + parseFloat(getComputedStyle(wrap).paddingLeft || '24');
  const room = field - MARK_PAD * 2;
  const show = room >= MIN_MARK;
  document.documentElement.classList.toggle('has-field-mark', show);
  if (!show) {
    toTop.removeAttribute('style');
    return;
  }
  const size = Math.min(MAX_MARK, room);
  // При 140 px верх = 6 (листья в шапке, конверт у заголовка). Меньше — чуть опускаем, чтобы конверт оставался на том же месте.
  const top = 6 + (MAX_MARK - size) * 64 / 83;
  toTop.style.width = `${size}px`;
  toTop.style.left = `${(field - size) / 2}px`;
  toTop.style.top = `${top}px`;
}
placeFieldMark();
window.addEventListener('resize', placeFieldMark);
new ResizeObserver(placeFieldMark).observe(topEl);

const main = document.getElementById('main')!;
document.getElementById('foot')!.innerHTML = `
  <div class="wrap foot">
    <div class="f-brand"><a class="logo" href="#/" aria-label="Сад почтой, на главную"><img class="logo-mark" src="img/mark.svg" alt="" width="30" height="37"><span class="wm"><span class="wm-sad">Сад</span> <span class="wm-pochtoy">почтой</span></span></a><p>Саженцы в контейнерах, выращены в Ленинградской области. Работаем с 1995 года.</p></div>
    <ul class="f-contacts">
      <li>${icon('phone')}<span><a href="tel:${SHOP.phoneOrdersHref}">${SHOP.phoneOrders}</a><small>${SHOP.phoneOrdersNote}</small></span></li>
      <li>${icon('sprout')}<span><a href="tel:${SHOP.phoneAdviceHref}">${SHOP.phoneAdvice}</a><small>${SHOP.phoneAdviceNote}</small></span></li>
      <li>${icon('mail')}<span><a href="mailto:${SHOP.email}">${SHOP.email}</a><small>${SHOP.emailNote}</small></span></li>
      <li>${icon('pin')}<span>${SHOP.pickup}<small>${SHOP.pickupNote}</small></span></li>
    </ul>
    <nav class="f-nav" aria-label="Ещё"><a href="#/how">Как заказать</a><a href="#/about">О питомнике</a><a href="${SHOP.rutube}" target="_blank" rel="noopener">Наши видео</a></nav>
  </div>
  <p class="wrap mock-note">Макет. Товары, цены и остатки взяты с садпочтой.рф на 5 декабря 2026. Тексты заметок на главной написаны для примера.</p>`;

function route() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = h.split('?');
  const params = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean);
  document.body.classList.remove('noscroll');
  let title = 'Сад почтой — макет редизайна';
  if (!parts.length) renderHome(main);
  else if (parts[0] === 'catalog') { renderCatalog(main, parts[1], params, false); title = 'Каталог — Сад почтой (макет)'; }
  else if (parts[0] === 'search') { renderCatalog(main, undefined, params, true); title = `Поиск: ${params.get('q')} — Сад почтой (макет)`; }
  else if (parts[0] === 'p') { void renderProduct(main, parts[1]); title = (BY_SKU.get(parts[1])?.name ?? 'Растение') + ' — Сад почтой (макет)'; }
  else if (parts[0] === 'cart') { renderCart(main); title = 'Корзина — Сад почтой (макет)'; }
  else if (parts[0] === 'how') renderHow(main);
  else if (parts[0] === 'about') renderAbout(main);
  else if (parts[0] === 'payment') renderPayment(main);
  else renderHome(main);
  document.title = title;
  if (!sessionStorage.getItem('keepScroll')) window.scrollTo(0, 0);
  sessionStorage.removeItem('keepScroll');
}
// фильтры не сбрасывают прокрутку
document.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('.fopt, .seg')) sessionStorage.setItem('keepScroll', '1'); });
window.addEventListener('hashchange', route);
route();

// Только в `npm run dev`: админка записала content/ — перечитать данные сайта. В сборку не попадает.
if (import.meta.hot) import.meta.hot.on('sadpochtoy:content', () => location.reload());
