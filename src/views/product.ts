import { BY_SKU, PRODUCTS, HOME, COLLECTIONS, GROUPS, SHOP } from '../data';
import { addToCart, card, img, badges } from '../components';
import { cart } from '../cart';
import { icon } from '../icons';
import type { Product } from '../types';
import { esc, rub, stockLabel } from '../util';

function related(p: Product): Product[] {
  const out = new Map<string, Product>();
  for (const [a, b] of HOME.related) {
    if (a === p.sku && BY_SKU.has(b)) out.set(b, BY_SKU.get(b)!);
    if (b === p.sku && BY_SKU.has(a)) out.set(a, BY_SKU.get(a)!);
  }
  const score = (x: Product) => (x.genus && x.genus === p.genus ? 5 : 0) + (x.groupSlug === p.groupSlug ? 2 : 0) + x.tags.filter((t) => p.tags.includes(t)).length + (x.inStock ? 1 : 0);
  PRODUCTS.filter((x) => x.sku !== p.sku && !out.has(x.sku)).sort((a, b) => score(b) - score(a)).slice(0, 6 - out.size).forEach((x) => out.set(x.sku, x));
  return [...out.values()].slice(0, 6);
}

function descHtml(d: string) {
  const lines = d.split('\n').map((s) => s.trim()).filter(Boolean);
  const para = lines.filter((l) => !l.startsWith('-')); const bullets = lines.filter((l) => l.startsWith('-'));
  return `${para.map((l) => `<p>${esc(l)}</p>`).join('')}${bullets.length ? `<ul>${bullets.map((l) => `<li>${esc(l.replace(/^-\s*/, ''))}</li>`).join('')}</ul>` : ''}`;
}

export function renderProduct(main: HTMLElement, sku: string) {
  const p = BY_SKU.get(sku);
  if (!p) { main.innerHTML = `<div class="wrap empty"><p>Такого растения в макете нет.</p><a class="btn ghost" href="#/catalog">В каталог</a></div>`; return; }
  const first = p.variants.find((v) => v.stock > 0) ?? p.variants[0];
  const g = GROUPS[p.groupSlug];
  main.innerHTML = `
  <div class="wrap prod">
    <nav class="crumbs" aria-label="Путь"><a href="#/">Главная</a> / <a href="#/catalog/${p.groupSlug}">${esc(g?.title ?? p.group)}</a>${p.genus ? ` / <a href="#/search?q=${encodeURIComponent(p.genus)}">${esc(p.genus)}</a>` : ''}</nav>
    <div class="prod-grid">
      <div class="gallery">
        <div class="g-main">${img(p, 0, '', 'fetchpriority="high"')}${badges(p, 3)}</div>
        ${p.images.length > 1 ? `<div class="g-thumbs" role="group" aria-label="Фото">${p.images.map((src, i) => `<button class="g-th" data-img="${i}" aria-label="Фото ${i + 1}" aria-pressed="${i === 0}"><img src="${src}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
      </div>
      <div class="buy">
        <h1>${esc(p.name)}</h1>
        ${p.latin ? `<p class="latin big">${esc(p.latin)}</p>` : ''}
        <div class="chips">${p.collections.map((c) => `<a class="chip c-${c}" href="#/catalog/${c}">${icon(COLLECTIONS[c].icon)} ${COLLECTIONS[c].title}</a>`).join('')}${p.tags.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>
        <fieldset class="vars"><legend class="sr">Размер</legend>
          ${p.variants.map((v) => `<label class="var ${v.stock > 0 ? '' : 'na'}">
            <input type="radio" name="var" value="${v.id}" ${v.id === first.id ? 'checked' : ''}>
            <span class="v-l">${esc(v.label)}${v.spbOnly ? ` <span class="spb" title="Выдаём только в Петербурге">${icon('pin')}</span>` : ''}</span>
            <span class="v-s ${v.stock <= 0 ? 'out' : v.stock <= 3 ? 'low' : 'in'}">${stockLabel(v.stock)}</span>
            <span class="v-p">${rub(v.price)}</span></label>`).join('')}
        </fieldset>
        <div class="buy-row">
          <div class="qty" role="group" aria-label="Количество"><button class="btn-icon" data-q="-1" aria-label="Меньше">${icon('minus')}</button><output id="qty">1</output><button class="btn-icon" data-q="1" aria-label="Больше">${icon('plus')}</button></div>
          <button class="btn primary" id="addBtn">${icon('cart')} В корзину · <span id="sum">${rub(first.price)}</span></button>
        </div>
        <button class="btn ghost wide" id="oneClick">Заказать по телефону</button>
        <div class="notify" id="notify" hidden>
          <p>Напишем на почту, когда этот размер снова появится.</p>
          <form id="nform"><input type="email" required placeholder="Эл. почта" aria-label="Эл. почта"><button class="btn ghost">Написать мне</button></form>
        </div>
        <ul class="perks">
          <li>${icon('truck')} Отправляем СДЭКом и почтой, весной и осенью, от ${rub(SHOP.minOrderPost)}</li>
          <li>${icon('pin')} Можно забрать в Петербурге, ул. Боровая</li>
          <li>${icon('sprout')} Растёт в контейнере, корни при посадке целы</li>
        </ul>
        <section class="desc" aria-label="Описание">${descHtml(p.description)}
      <p class="src"><a href="${p.sourceUrl}" target="_blank" rel="noopener">Эта страница на действующем сайте ↗</a></p>
    </section>
      </div>
    </div>
    <section class="shelf" aria-labelledby="h-rel">
      <div class="sec-h"><h2 id="h-rel">Обычно берут вместе</h2></div>
      <div class="row-scroll">${related(p).map((x) => card(x, 'mini')).join('')}</div>
    </section>
  </div>
  <dialog id="dlg" class="dlg" aria-labelledby="dlg-h">
    <form method="dialog" id="ocform">
      <h2 id="dlg-h">Заказать по телефону</h2>
      <p class="muted">${esc(p.name)} · <span id="dlgVar"></span></p>
      <label class="field"><span>Телефон</span><input type="tel" required placeholder="+7 ___ ___-__-__" autocomplete="tel"></label>
      <label class="field"><span>Имя</span><input type="text" autocomplete="name"></label>
      <div class="dlg-row"><button class="btn ghost" value="cancel" formnovalidate>Отмена</button><button class="btn primary" value="ok">Жду звонка</button></div>
      <p class="muted small">Это макет, заявка никуда не уйдёт.</p>
    </form>
  </dialog>`;

  let qty = 1;
  const sel = () => p.variants.find((v) => v.id === (main.querySelector('input[name=var]:checked') as HTMLInputElement).value)!;
  const upd = () => {
    const v = sel();
    main.querySelector('#qty')!.textContent = String(qty);
    main.querySelector('#sum')!.textContent = rub(v.price * qty);
    const ok = v.stock > 0;
    (main.querySelector('#addBtn') as HTMLButtonElement).disabled = !ok;
    (main.querySelector('#oneClick') as HTMLButtonElement).disabled = !ok;
    main.querySelector<HTMLElement>('#notify')!.hidden = ok;
  };
  main.querySelectorAll('input[name=var]').forEach((r) => r.addEventListener('change', () => { qty = 1; upd(); }));
  main.querySelectorAll<HTMLButtonElement>('[data-q]').forEach((b) => (b.onclick = () => { const v = sel(); qty = Math.max(1, Math.min(v.stock > 0 ? v.stock : 1, qty + Number(b.dataset.q))); upd(); }));
  main.querySelector<HTMLButtonElement>('#addBtn')!.onclick = () => { const v = sel(); if (qty > 1) cart.add(p.sku, v.id, qty - 1); addToCart(p.sku, v.id); };
  const dlg = main.querySelector('#dlg') as HTMLDialogElement;
  main.querySelector<HTMLButtonElement>('#oneClick')!.onclick = () => { main.querySelector('#dlgVar')!.textContent = `${sel().label}, ${rub(sel().price * qty)}`; dlg.showModal(); };
  dlg.addEventListener('close', () => {
    if (dlg.returnValue === 'ok') { main.querySelector('#ocform')!.innerHTML = '<h2>Приняли</h2><p>Перезвоним и уточним заказ.</p><div class="dlg-row"><button class="btn primary">Хорошо</button></div>'; dlg.showModal(); dlg.returnValue = ''; }
  });
  main.querySelector<HTMLFormElement>('#nform')!.onsubmit = (e) => { e.preventDefault(); main.querySelector('#notify')!.innerHTML = `<p>${icon('check')} Записали, напишем, когда появится.</p>`; };
  main.querySelectorAll<HTMLButtonElement>('.g-th').forEach((b) => (b.onclick = () => {
    const i = Number(b.dataset.img);
    const m = main.querySelector('.g-main img') as HTMLImageElement; m.src = p.images[i];
    main.querySelectorAll('.g-th').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  upd();
}
