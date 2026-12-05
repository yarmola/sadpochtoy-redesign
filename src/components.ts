import { BY_SKU, COLLECTIONS } from './data';
import { cart } from './cart';
import { icon } from './icons';
import type { Product } from './types';
import { esc, placeholder, rub, stockLabel, plural } from './util';

export const BADGE_ORDER = ['new', 'recommended', 'rare', 'sale', 'sets'];

export function img(p: Product, i = 0, cls = '', sizes = '', thumb = false) {
  const src = (thumb && p.thumbs?.[i]) || p.images[i];
  return src ? `<img class="${cls}" src="${src}" alt="${esc(p.name)}" loading="lazy" decoding="async" ${sizes}>` : placeholder(p.name);
}

export function badges(p: Product, max = 2) {
  const b = BADGE_ORDER.filter((c) => p.collections.includes(c)).slice(0, max);
  return b.length ? `<span class="badges">${b.map((c) => `<span class="badge b-${c}" title="${COLLECTIONS[c].title}" aria-label="${COLLECTIONS[c].title}">${icon(COLLECTIONS[c].icon)}</span>`).join('')}</span>` : '';
}

export function stockDot(p: Product) {
  const total = p.variants.reduce((s, v) => s + Math.max(0, v.stock), 0);
  const cls = total <= 0 ? 'out' : total <= 3 ? 'low' : 'in';
  return `<span class="dot ${cls}" title="${total <= 0 ? 'Нет в наличии' : total <= 3 ? 'Осталось мало' : 'В наличии'}"></span>`;
}

export function priceFrom(p: Product) {
  return p.variants.length > 1 ? `<span class="from">от</span> ${rub(p.priceFrom)}` : rub(p.priceFrom);
}

export function card(p: Product, view: 'grid' | 'list' | 'mini' = 'grid', nameHtml?: string) {
  const name = nameHtml ?? esc(p.name);
  const add = `<button class="btn-icon add" data-add="${p.sku}" aria-label="В корзину: ${esc(p.name)}" ${p.inStock ? '' : 'disabled'}>${icon('cartPlus')}</button>`;
  if (view === 'list') {
    return `<article class="card v-list">
      <a class="card-img" href="#/p/${p.sku}" tabindex="-1">${img(p, 0, '', '', true)}${badges(p, 3)}</a>
      <div class="card-main">
        <a class="card-title" href="#/p/${p.sku}">${name}</a>
        ${p.latin ? `<div class="latin">${esc(p.latin)}</div>` : ''}
        <div class="chips small">${p.tags.slice(0, 4).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>
      </div>
      <div class="card-variants">${p.variants.slice(0, 4).map((v) => `<button class="vrow" data-addv="${p.sku}:${v.id}" ${v.stock > 0 ? '' : 'disabled'} aria-label="В корзину: ${esc(v.label)}, ${rub(v.price)}">
        <span class="vl">${esc(v.label)}</span><span class="vp">${rub(v.price)}</span>${icon(v.stock > 0 ? 'plus' : 'minus')}</button>`).join('')}
        ${p.variants.length > 4 ? `<a class="more" href="#/p/${p.sku}">ещё ${p.variants.length - 4}</a>` : ''}</div>
    </article>`;
  }
  return `<article class="card v-${view}">
    <a class="card-img" href="#/p/${p.sku}" tabindex="-1">${img(p, 0, '', '', true)}${view === 'grid' ? badges(p) : ''}</a>
    <div class="card-body">
      <a class="card-title" href="#/p/${p.sku}">${name}</a>
      ${view === 'grid' && p.latin ? `<div class="latin">${esc(p.latin)}</div>` : ''}
      <div class="card-foot"><span class="price">${priceFrom(p)}</span>${stockDot(p)}${add}</div>
    </div>
  </article>`;
}

// ---------- toast ----------
let toastTimer = 0;
export function toast(html: string) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.innerHTML = html; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => t!.classList.remove('show'), 2600);
}
export function addToCart(sku: string, variantId: string) {
  const p = BY_SKU.get(sku)!; const v = p.variants.find((x) => x.id === variantId)!;
  cart.add(sku, variantId);
  toast(`${icon('check')} <span><b>${esc(p.name)}</b> · ${esc(v.label)}</span> <a href="#/cart">Корзина</a>`);
}

// ---------- popover / bottom sheet ----------
let pop: HTMLElement | null = null;
let popAnchor: HTMLElement | null = null;
const isMobile = () => matchMedia('(max-width: 720px)').matches;
export function closePopover() {
  if (!pop) return;
  pop.remove(); pop = null; document.getElementById('scrim')?.remove();
  popAnchor?.setAttribute('aria-expanded', 'false'); popAnchor = null;
}
export function openPopover(anchor: HTMLElement, html: string, opts: { hover?: boolean } = {}) {
  if (popAnchor === anchor && pop) return;
  closePopover();
  popAnchor = anchor; anchor.setAttribute('aria-expanded', 'true');
  pop = document.createElement('div');
  pop.className = 'pop' + (isMobile() ? ' sheet' : '');
  pop.setAttribute('role', 'dialog');
  pop.innerHTML = html + (isMobile() ? `<button class="btn-icon pop-close" aria-label="Закрыть">${icon('close')}</button>` : '');
  if (isMobile()) {
    const scrim = document.createElement('div'); scrim.id = 'scrim'; scrim.onclick = closePopover; document.body.append(scrim);
  }
  document.body.append(pop);
  if (!isMobile()) {
    const r = anchor.getBoundingClientRect(); const pw = pop.offsetWidth; const ph = pop.offsetHeight;
    let left = r.left + window.scrollX + r.width / 2 - pw / 2;
    left = Math.max(12, Math.min(left, document.documentElement.clientWidth - pw - 12));
    let top = r.bottom + window.scrollY + 8;
    if (r.bottom + ph + 16 > window.innerHeight && r.top - ph - 8 > 0) top = r.top + window.scrollY - ph - 8;
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
  }
  pop.querySelector('.pop-close')?.addEventListener('click', closePopover);
  if (opts.hover) {
    pop.addEventListener('mouseleave', (e) => { if (!(e.relatedTarget as Node | null)?.isSameNode?.(anchor)) scheduleClose(); });
    pop.addEventListener('mouseenter', () => clearTimeout(closeTimer));
  }
  if (!opts.hover || isMobile()) (pop.querySelector('button, a') as HTMLElement | null)?.focus({ preventScroll: true });
}
let closeTimer = 0;
export function scheduleClose() { clearTimeout(closeTimer); closeTimer = window.setTimeout(closePopover, 250); }
export function cancelClose() { clearTimeout(closeTimer); }

/** Мини-превью товара для ссылки в истории. */
export function productPeek(p: Product) {
  const avail = p.variants.filter((v) => v.stock > 0);
  return `<div class="peek">
    <a class="peek-img" href="#/p/${p.sku}">${img(p)}</a>
    <div class="peek-body">
      <a class="peek-title" href="#/p/${p.sku}">${esc(p.name)}</a>
      ${p.latin ? `<div class="latin">${esc(p.latin)}</div>` : ''}
      <div class="peek-vars">${p.variants.slice(0, 3).map((v) => `<button class="vrow" data-addv="${p.sku}:${v.id}" ${v.stock > 0 ? '' : 'disabled'}><span class="vl">${esc(v.label)}</span><span class="vp">${rub(v.price)}</span>${icon(v.stock > 0 ? 'plus' : 'minus')}</button>`).join('')}</div>
      <div class="peek-foot">${avail.length ? `${stockDot(p)} ${avail.length} ${plural(avail.length, 'размер', 'размера', 'размеров')} в наличии` : 'Сейчас нет'} · <a href="#/p/${p.sku}">На страницу растения</a></div>
    </div>
  </div>`;
}

export function variantPicker(p: Product) {
  return `<div class="picker"><div class="picker-title">${esc(p.name)}</div>${p.variants.map((v) => `<button class="vrow" data-addv="${p.sku}:${v.id}" ${v.stock > 0 ? '' : 'disabled'}>
    <span class="vl">${esc(v.label)}<small>${stockLabel(v.stock)}</small></span><span class="vp">${rub(v.price)}</span>${icon(v.stock > 0 ? 'plus' : 'minus')}</button>`).join('')}</div>`;
}

/** Глобальные обработчики: быстрое «в корзину», ссылки на товары в историях. */
export function wireGlobal() {
  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const addv = t.closest('[data-addv]') as HTMLElement | null;
    if (addv) { const [sku, v] = addv.dataset.addv!.split(':'); addToCart(sku, v); closePopover(); return; }
    const add = t.closest('[data-add]') as HTMLElement | null;
    if (add) {
      const p = BY_SKU.get(add.dataset.add!)!;
      const avail = p.variants.filter((v) => v.stock > 0);
      if (avail.length === 1) addToCart(p.sku, avail[0].id);
      else openPopover(add, variantPicker(p));
      return;
    }
    const pl = t.closest('a.plink') as HTMLElement | null;
    if (pl) {
      // на телефоне первое касание открывает превью, на компьютере клик ведёт на страницу товара
      if (isMobile() || (e as PointerEvent).pointerType === 'touch') {
        e.preventDefault(); openPopover(pl, productPeek(BY_SKU.get(pl.dataset.sku!)!));
      }
      return;
    }
    if (pop && !pop.contains(t)) closePopover();
  });
  document.addEventListener('mouseover', (e) => {
    const pl = (e.target as HTMLElement).closest?.('a.plink') as HTMLElement | null;
    if (pl && matchMedia('(hover: hover)').matches && !isMobile()) {
      cancelClose();
      openPopover(pl, productPeek(BY_SKU.get(pl.dataset.sku!)!), { hover: true });
      pl.onmouseleave = (ev) => { if (!pop?.contains(ev.relatedTarget as Node)) scheduleClose(); };
    }
  });
  document.addEventListener('focusin', (e) => {
    const pl = (e.target as HTMLElement).closest?.('a.plink') as HTMLElement | null;
    if (pl && e.target instanceof HTMLElement && e.target.matches(':focus-visible')) openPopover(pl, productPeek(BY_SKU.get(pl.dataset.sku!)!), { hover: true });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) { const a = popAnchor; closePopover(); a?.focus(); } });
  window.addEventListener('hashchange', () => { closePopover(); document.getElementById('toast')?.classList.remove('show'); });
}
