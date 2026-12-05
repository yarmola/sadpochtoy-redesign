import { PRODUCTS, GROUPS, COLLECTIONS, TAGS, SUBS } from '../data';
import { card } from '../components';
import { icon } from '../icons';
import { find, highlight } from '../search/engine';
import type { Product } from '../types';
import { esc, plural, rub } from '../util';

const VOLUMES: Record<string, [string, (v: number) => boolean]> = {
  s: ['до 1 л', (v) => v <= 1], m: ['1–3 л', (v) => v > 1 && v <= 3], l: ['больше 3 л', (v) => v > 3],
};
const CHUNK = 60;
const SORTS: Record<string, string> = { '': 'По порядку', price: 'Сначала дешевле', '-price': 'Сначала дороже', name: 'По названию', new: 'Сначала новинки' };

interface F { group: string[]; sub: string[]; coll: string[]; tags: string[]; vol: string[]; stock: boolean; post: boolean; min: number | null; max: number | null; sort: string; }

function readF(params: URLSearchParams): F {
  const list = (k: string) => (params.get(k) || '').split(',').filter(Boolean);
  const num = (k: string) => (params.get(k) ? Number(params.get(k)) : null);
  return { group: list('group'), sub: list('sub'), coll: list('coll'), tags: list('tags'), vol: list('vol'), stock: params.get('stock') === '1', post: params.get('post') === '1', min: num('min'), max: num('max'), sort: params.get('sort') || '' };
}
function writeF(base: string, f: F, extra: Record<string, string> = {}) {
  const p = new URLSearchParams(extra);
  if (f.group.length) p.set('group', f.group.join(','));
  if (f.sub.length) p.set('sub', f.sub.join(','));
  if (f.coll.length) p.set('coll', f.coll.join(','));
  if (f.tags.length) p.set('tags', f.tags.join(','));
  if (f.vol.length) p.set('vol', f.vol.join(','));
  if (f.stock) p.set('stock', '1');
  if (f.post) p.set('post', '1');
  if (f.min != null) p.set('min', String(f.min));
  if (f.max != null) p.set('max', String(f.max));
  if (f.sort) p.set('sort', f.sort);
  const s = p.toString();
  return base + (s ? '?' + s : '');
}

const pass = {
  group: (p: Product, f: F) => !f.group.length || f.group.includes(p.groupSlug),
  sub: (p: Product, f: F) => !f.sub.length || (!!p.sub && f.sub.includes(p.sub)),
  coll: (p: Product, f: F) => !f.coll.length || f.coll.some((c) => p.collections.includes(c)),
  tags: (p: Product, f: F) => f.tags.every((t) => p.tags.includes(t)),
  vol: (p: Product, f: F) => !f.vol.length || p.variants.some((v) => v.volume != null && f.vol.some((k) => VOLUMES[k][1](v.volume!))),
  stock: (p: Product, f: F) => !f.stock || p.inStock,
  post: (p: Product, f: F) => !f.post || p.variants.some((v) => !v.spbOnly && v.stock > 0),
  price: (p: Product, f: F) => (f.min == null || p.priceFrom >= f.min) && (f.max == null || p.priceFrom <= f.max),
};
type Key = keyof typeof pass;
const applyAll = (list: Product[], f: F, except?: Key) => list.filter((p) => (Object.keys(pass) as Key[]).every((k) => k === except || pass[k](p, f)));

export function renderCatalog(main: HTMLElement, slug: string | undefined, params: URLSearchParams, isSearch: boolean) {
  const q = params.get('q') || '';
  const f = readF(params);
  const view = (localStorage.getItem('view') as 'grid' | 'list') || 'grid';
  let base: Product[] = PRODUCTS;
  let title = 'Все растения';
  let icn = 'sprout';
  let note = '';
  let matched = new Set<string>();
  let routeBase = slug ? `#/catalog/${slug}` : '#/catalog';
  const extra: Record<string, string> = {};
  if (isSearch) {
    const r = find(q, 200);
    base = r.results.map((x) => x.product);
    matched = r.matched;
    title = `«${r.query}»`;
    icn = 'search';
    routeBase = '#/search';
    extra.q = q;
    if (r.corrected) note = `Ищу вместо этого: <b>«${esc(r.corrected)}»</b>`;
    else if (r.didYouMean) note = `Может, вы про <a href="#/search?q=${encodeURIComponent(r.didYouMean)}"><b>${esc(r.didYouMean)}</b></a>`;
  } else if (slug && GROUPS[slug]) {
    base = PRODUCTS.filter((p) => p.groupSlug === slug); title = GROUPS[slug].title; icn = GROUPS[slug].icon;
  } else if (slug && COLLECTIONS[slug]) {
    base = PRODUCTS.filter((p) => p.collections.includes(slug)); title = COLLECTIONS[slug].title; icn = COLLECTIONS[slug].icon;
  }
  const showGroups = !(slug && GROUPS[slug]);
  const showColl = !(slug && COLLECTIONS[slug]);
  let list = applyAll(base, f);
  const sorters: Record<string, (a: Product, b: Product) => number> = {
    price: (a, b) => a.priceFrom - b.priceFrom, '-price': (a, b) => b.priceFrom - a.priceFrom,
    name: (a, b) => a.name.localeCompare(b.name, 'ru'), new: (a, b) => Number(b.collections.includes('new')) - Number(a.collections.includes('new')),
  };
  if (sorters[f.sort]) list = [...list].sort(sorters[f.sort]);
  else if (!isSearch) list = [...list].sort((a, b) => Number(b.inStock) - Number(a.inStock)); // без остатка — в конец, порядок внутри сохраняется

  const prices = base.map((p) => p.priceFrom);
  const pMin = prices.length ? Math.floor(Math.min(...prices) / 10) * 10 : 0;
  const pMax = prices.length ? Math.ceil(Math.max(...prices) / 10) * 10 : 0;
  const curMin = f.min ?? pMin, curMax = f.max ?? pMax;
  const activeCount = f.group.length + f.sub.length + f.coll.length + f.tags.length + f.vol.length + Number(f.stock) + Number(f.post) + Number(f.min != null || f.max != null);

  const facet = (key: 'group' | 'sub' | 'coll' | 'tags' | 'vol', name: string, items: [string, string, string?][], cls = '') => {
    const others = applyAll(base, f, key === 'tags' ? undefined : key);
    const rows = items.map(([val, label, ic]) => {
      const on = (f[key] as string[]).includes(val);
      const fx = { ...f, [key]: on ? (f[key] as string[]).filter((x) => x !== val) : [...(f[key] as string[]), val] } as F;
      const n = key === 'tags' ? applyAll(base, on ? f : fx).length : others.filter((p) => pass[key](p, { ...f, [key]: [val] } as F)).length;
      if (!n && !on) return '';
      return `<a class="fopt" role="checkbox" aria-checked="${on}" href="${writeF(routeBase, fx, extra)}">
        ${ic ? icon(ic) : ''}<span class="fl">${esc(label)}</span><span class="box">${on ? icon('check') : ''}</span></a>`;
    }).join('');
    return rows ? `<fieldset class="facet${cls}"><legend>${name}</legend><div class="fopts">${rows}</div></fieldset>` : '';
  };
  const toggle = (key: 'stock' | 'post', label: string, ic: string) => {
    const fx = { ...f, [key]: !f[key] };
    const n = applyAll(base, { ...f, [key]: true }).length;
    if (!n && !f[key]) return '';
    const dim = n === 0 ? ' muted' : '';
    return `<a class="fopt switch${dim}" role="switch" aria-checked="${f[key]}" href="${writeF(routeBase, fx, extra)}">${icon(ic)}<span class="fl">${label}</span><span class="sw"></span></a>`;
  };

  const cardOf = (p: Product) => card(p, view, isSearch ? highlight(p.name, matched, q) : undefined);
  main.innerHTML = `
  <div class="wrap cat">
    <div class="cat-head">
      <h1>${icon(icn)} ${esc(title)}</h1>
      <div class="toolbar">
        <button class="btn ghost only-m" id="fopen" aria-controls="filters">${icon('filter')} Фильтры${activeCount ? ` <span class="pill">${activeCount}</span>` : ''}</button>
        <label class="sort">${icon('down', 'sort-ico')}<span class="sr">Сортировка</span>
          <select id="sort">${Object.entries(SORTS).map(([k, t]) => `<option value="${k}" ${k === f.sort ? 'selected' : ''}>${k === '' && isSearch ? 'По релевантности' : t}</option>`).join('')}</select></label>
        <div class="seg" role="group" aria-label="Вид">
          <button class="btn-icon" data-view="grid" aria-pressed="${view === 'grid'}" aria-label="Плиткой">${icon('grid')}</button>
          <button class="btn-icon" data-view="list" aria-pressed="${view === 'list'}" aria-label="Списком">${icon('list')}</button>
        </div>
      </div>
    </div>
    ${note ? `<p class="note cat-note">${note}</p>` : ''}
    <aside class="filters" id="filters" aria-label="Фильтры">
      <div class="filters-top only-m"><b>Фильтры</b><button class="btn-icon" id="fclose" aria-label="Закрыть">${icon('close')}</button></div>
      ${toggle('stock', 'Есть в наличии', 'check')}
      ${toggle('post', 'Можно выслать', 'truck')}
      ${!showGroups ? facet('sub', 'Подраздел', Object.entries(SUBS).filter(([, x]) => x.parent === slug).sort((a, b) => a[1].title.localeCompare(b[1].title, 'ru')).map(([k, x]) => [k, x.title]), ' sub') : ''}
      ${showGroups ? facet('group', 'Раздел', Object.entries(GROUPS).map(([k, g]) => [k, g.title, g.icon])) : ''}
      ${showColl ? facet('coll', 'Подборки', Object.entries(COLLECTIONS).map(([k, c]) => [k, c.title, c.icon])) : ''}
      ${facet('tags', 'Свойства', TAGS.map((t) => [t, t]))}
      ${facet('vol', 'Контейнер', Object.entries(VOLUMES).map(([k, v]) => [k, v[0]]))}
      ${pMax > pMin ? `<fieldset class="facet price"><legend>Цена</legend>
        <div class="range" style="--a:${((curMin - pMin) / (pMax - pMin)) * 100}%;--b:${((curMax - pMin) / (pMax - pMin)) * 100}%">
          <input type="range" id="pmin" min="${pMin}" max="${pMax}" step="10" value="${curMin}" aria-label="Цена от">
          <input type="range" id="pmax" min="${pMin}" max="${pMax}" step="10" value="${curMax}" aria-label="Цена до">
        </div>
        <div class="range-val"><output id="pminv">${rub(curMin)}</output><output id="pmaxv">${rub(curMax)}</output></div></fieldset>` : ''}
      ${activeCount ? `<a class="btn ghost reset" href="${writeF(routeBase, readF(new URLSearchParams()), extra)}">Убрать все фильтры</a>` : ''}
      <a class="btn primary only-m" id="fapply" href="#">Показать</a>
    </aside>
    <section class="results" aria-label="Растения">
      ${list.length ? `<div class="plist is-${view}">${list.slice(0, CHUNK).map(cardOf).join('')}</div>${list.length > CHUNK ? `<div class="more-wrap"><button class="btn ghost" id="more">Показать ещё</button></div>` : ''}`
        : `<div class="empty">${icon('search')}<p>${isSearch && !base.length ? `По запросу «${esc(q)}» ничего не нашлось. Проверьте написание или попробуйте латинское название.` : 'С такими фильтрами ничего нет. Уберите один-два.'}</p>
           ${activeCount ? `<a class="btn ghost" href="${writeF(routeBase, readF(new URLSearchParams()), extra)}">Убрать фильтры</a>` : '<a class="btn ghost" href="#/catalog">Весь каталог</a>'}</div>`}
    </section>
  </div>`;

  // события
  const more = main.querySelector<HTMLButtonElement>('#more');
  if (more) {
    let shown = CHUNK;
    const grid = main.querySelector('.plist')!;
    const upd = () => { const left = list.length - shown; more.textContent = `Показать ещё ${Math.min(CHUNK, left)} из ${left}`; };
    upd();
    more.onclick = () => { grid.insertAdjacentHTML('beforeend', list.slice(shown, shown + CHUNK).map(cardOf).join('')); shown += CHUNK; if (shown >= list.length) more.parentElement!.remove(); else upd(); };
  }
  main.querySelector<HTMLSelectElement>('#sort')!.onchange = (e) => { location.hash = writeF(routeBase, { ...f, sort: (e.target as HTMLSelectElement).value }, extra); };
  main.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => (b.onclick = () => { localStorage.setItem('view', b.dataset.view!); renderCatalog(main, slug, params, isSearch); }));
  const pmin = main.querySelector<HTMLInputElement>('#pmin'), pmax = main.querySelector<HTMLInputElement>('#pmax');
  if (pmin && pmax) {
    const range = main.querySelector<HTMLElement>('.range')!;
    const upd = () => {
      if (+pmin.value > +pmax.value) [pmin.value, pmax.value] = [pmax.value, pmin.value];
      range.style.setProperty('--a', `${((+pmin.value - pMin) / (pMax - pMin)) * 100}%`);
      range.style.setProperty('--b', `${((+pmax.value - pMin) / (pMax - pMin)) * 100}%`);
      main.querySelector('#pminv')!.textContent = rub(+pmin.value); main.querySelector('#pmaxv')!.textContent = rub(+pmax.value);
    };
    const commit = () => { location.hash = writeF(routeBase, { ...f, min: +pmin.value > pMin ? +pmin.value : null, max: +pmax.value < pMax ? +pmax.value : null }, extra); };
    [pmin, pmax].forEach((el) => { el.oninput = upd; el.onchange = commit; });
  }
  const fl = main.querySelector<HTMLElement>('#filters')!;
  main.querySelector<HTMLButtonElement>('#fopen')!.onclick = () => { fl.classList.add('open'); document.body.classList.add('noscroll'); (fl.querySelector('a,button') as HTMLElement)?.focus(); };
  const closeF = () => { fl.classList.remove('open'); document.body.classList.remove('noscroll'); };
  main.querySelector<HTMLButtonElement>('#fclose')!.onclick = closeF;
  main.querySelector<HTMLAnchorElement>('#fapply')!.onclick = (e) => { e.preventDefault(); closeF(); };
  if (sessionStorage.getItem('filtersOpen') === '1') { fl.classList.add('open'); document.body.classList.add('noscroll'); }
  fl.querySelectorAll('a.fopt').forEach((a) => a.addEventListener('click', () => sessionStorage.setItem('filtersOpen', fl.classList.contains('open') ? '1' : '0')));
  sessionStorage.removeItem('filtersOpen');
}

export const resultsWord = (n: number) => `${n} ${plural(n, 'растение', 'растения', 'растений')}`;
