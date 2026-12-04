import { cart } from './cart';
import { icon } from './icons';
import { find, highlight } from './search/engine';
import { GROUPS, SHOP } from './data';
import { esc, rub } from './util';
import { img } from './components';

const NAV = [
  ['#/catalog', 'Каталог'],
  ['#/catalog/recommended', 'Рекомендуем'],
  ['#/how', 'Как заказать'],
  ['#/about', 'О питомнике'],
];
const POPULAR = ['актинидия', 'голубика', 'хвойные', 'для тени', 'калина', 'аквилегия'];

export function renderHeader(root: HTMLElement) {
  root.innerHTML = `
  <div class="hdr wrap">
    <button class="btn-icon only-m" id="menuBtn" aria-label="Меню" aria-expanded="false" aria-controls="mnav">${icon('menu')}</button>
    <a class="logo" href="#/" aria-label="Сад почтой, на главную"><img class="logo-mark" src="img/mark.svg" alt="" width="34" height="42"><span class="wm"><span class="wm-sad">Сад</span> <span class="wm-pochtoy">почтой</span></span></a>
    <nav class="nav" id="mnav" aria-label="Разделы">${NAV.map(([h, t]) => `<a href="${h}" data-nav="${h}">${t}</a>`).join('')}
      <a class="only-m" href="tel:${SHOP.phoneOrdersHref}">${icon('phone')} ${SHOP.phoneOrders}</a></nav>
    <div class="search" role="search">
      <form id="sform" autocomplete="off">
        ${icon('search', 's-ico')}
        <input id="q" type="search" name="q" placeholder="Найти растение" aria-label="Поиск по каталогу"
          role="combobox" aria-expanded="false" aria-controls="suggest" aria-autocomplete="list" enterkeyhint="search">
        <button type="button" class="btn-icon s-clear" id="qclear" aria-label="Очистить" hidden>${icon('close')}</button>
      </form>
      <div class="suggest" id="suggest" role="listbox" hidden></div>
    </div>
    <a class="cart-btn" href="#/cart" aria-label="Корзина">${icon('cart')}<span class="cart-count" id="cartCount" hidden>0</span></a>
  </div>`;
  const count = root.querySelector('#cartCount') as HTMLElement;
  const upd = () => { const n = cart.count(); count.textContent = String(n); count.hidden = n === 0; root.querySelector('.cart-btn')!.setAttribute('aria-label', `Корзина: ${n}`); };
  upd(); cart.on(upd);
  const menuBtn = root.querySelector('#menuBtn') as HTMLButtonElement;
  menuBtn.onclick = () => { const o = root.classList.toggle('menu-open'); menuBtn.setAttribute('aria-expanded', String(o)); };
  window.addEventListener('hashchange', () => { root.classList.remove('menu-open'); menuBtn.setAttribute('aria-expanded', 'false'); markNav(root); });
  markNav(root);
  wireSearch(root);
}

function markNav(root: HTMLElement) {
  const h = location.hash || '#/';
  root.querySelectorAll<HTMLAnchorElement>('[data-nav]').forEach((a) => {
    const n = a.dataset.nav!;
    const on = n === '#/catalog' ? h.startsWith('#/catalog') && !h.startsWith('#/catalog/recommended') : h.startsWith(n);
    a.toggleAttribute('aria-current', on);
  });
}

function wireSearch(root: HTMLElement) {
  const form = root.querySelector('#sform') as HTMLFormElement;
  const q = root.querySelector('#q') as HTMLInputElement;
  const box = root.querySelector('#suggest') as HTMLElement;
  const clear = root.querySelector('#qclear') as HTMLButtonElement;
  let active = -1;
  const options = () => [...box.querySelectorAll<HTMLElement>('[role=option]')];
  const close = () => { box.hidden = true; q.setAttribute('aria-expanded', 'false'); active = -1; q.removeAttribute('aria-activedescendant'); };
  const go = (query: string) => { close(); q.blur(); location.hash = `#/search?q=${encodeURIComponent(query)}`; };

  function render() {
    const v = q.value.trim();
    clear.hidden = !q.value;
    active = -1;
    if (!v) {
      box.innerHTML = `<div class="sg-sec"><div class="sg-h">Ищут чаще всего</div><div class="chips">${POPULAR.map((w, i) => `<a class="chip" role="option" id="sg${i}" href="#/search?q=${encodeURIComponent(w)}">${w}</a>`).join('')}</div></div>`;
    } else {
      const r = find(v, 60);
      const top = r.results.slice(0, 6);
      let i = 0;
      const note = r.corrected ? `<div class="sg-note">Набрано не в той раскладке, ищу: <b>${esc(r.corrected)}</b></div>`
        : r.didYouMean ? `<div class="sg-note">Может, вы про <a role="option" id="sg${i++}" href="#/search?q=${encodeURIComponent(r.didYouMean)}"><b>${esc(r.didYouMean)}</b></a></div>` : '';
      const cats = r.categories.length ? `<div class="sg-sec"><div class="chips">${r.categories.map((c) => `<a class="chip" role="option" id="sg${i++}" href="#/search?q=${encodeURIComponent(r.query)}&group=${c.slug}">${icon(GROUPS[c.slug]?.icon ?? 'sprout')} ${esc(c.title)} <span class="n">${c.count}</span></a>`).join('')}</div></div>` : '';
      const items = top.map((x) => `<a class="sg-item" role="option" id="sg${i++}" href="#/p/${x.product.sku}">
          <span class="sg-img">${img(x.product)}</span>
          <span class="sg-t"><span class="sg-name">${highlight(x.product.name, r.matched, r.query)}</span>${x.product.latin ? `<span class="latin">${highlight(x.product.latin, r.matched, r.query)}</span>` : ''}</span>
          <span class="sg-p">${rub(x.product.priceFrom)}</span></a>`).join('');
      box.innerHTML = r.results.length
        ? `${note}${cats}<div class="sg-list">${items}</div><a class="sg-all" role="option" id="sg${i++}" href="#/search?q=${encodeURIComponent(r.query)}">Показать все: ${r.results.length} ${icon('right')}</a>`
        : `<div class="sg-empty">Такого не нашли. Попробуйте название по-латыни или посмотрите <a href="#/catalog">весь каталог</a>.</div>`;
    }
    box.hidden = false; q.setAttribute('aria-expanded', 'true');
  }
  q.addEventListener('input', render);
  q.addEventListener('focus', render);
  q.addEventListener('keydown', (e) => {
    const opts = options();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (box.hidden) render();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
      opts.forEach((o, i) => o.classList.toggle('active', i === active));
      q.setAttribute('aria-activedescendant', opts[active]?.id ?? '');
      opts[active]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Escape') { close(); }
    else if (e.key === 'Enter' && active >= 0 && opts[active]) { e.preventDefault(); const h = (opts[active] as HTMLAnchorElement).getAttribute('href')!; close(); q.blur(); location.hash = h; }
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (q.value.trim()) go(q.value.trim()); });
  clear.onclick = () => { q.value = ''; q.focus(); render(); };
  box.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('a')) { close(); q.blur(); } });
  document.addEventListener('pointerdown', (e) => { if (!root.querySelector('.search')!.contains(e.target as Node)) close(); });
  window.addEventListener('hashchange', () => {
    const m = location.hash.match(/^#\/search\?q=([^&]*)/);
    q.value = m ? decodeURIComponent(m[1]) : ''; clear.hidden = !q.value;
  });
}
