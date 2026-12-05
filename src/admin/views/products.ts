// Товары: таблица с поиском и фильтрами, правка цены и остатка прямо в строке; полная форма товара.
import type { App } from '../main';
import type { ProductDoc, VariantDoc } from '../../../shared/types';
import type { ProductRow } from '../../../shared/index-rows';
import { renderDescription } from '../../../shared/markup';
import { $, $$, esc, attr, rub, ic, toast, confirmBox, field, input, textarea, select, setErrors, slugify, prepareImage, blobToBase64, uid } from '../ui';

const LOW = 2;
const PAGE = 40;
const filters = { q: '', group: '', coll: '', stock: '', vis: '' };
let page = 0;
const stockSum = (p: ProductRow) => p.variants.reduce((s, v) => s + Math.max(0, v.stock), 0);
const thumbOf = (app: App, p: ProductRow) => app.ws.imageUrl(p.thumbs?.[0] || p.images[0] || '');

export function linkCtx(app: App) {
  const skus = new Set(app.ws.products().map((p) => p.sku));
  const cats = new Set(app.ws.categories().categories.map((c) => c.slug));
  return { hasSku: (s: string) => skus.has(s), hasCat: (s: string) => cats.has(s) };
}

export function deleteProduct(app: App, p: { sku: string; name: string }, after?: () => void) {
  void confirmBox('Удалить товар?', `«${p.name}» (арт. ${p.sku}) исчезнет с сайта после публикации. Фото останутся в репозитории.`).then((ok) => {
    if (!ok) return;
    app.ws.remove([`content/products/${p.sku}.json`], `Удалён товар ${p.sku}: ${p.name}`);
    toast(`Товар «${p.name}» удалён`, { action: 'Отменить', onAction: () => { const l = app.ws.undoDelete(); if (l) { toast('Удаление отменено'); app.refresh(); } } });
    after ? after() : app.refresh();
  });
}

export function duplicateSku(app: App): string {
  const used = new Set(app.ws.products().map((p) => p.sku));
  let n = Math.max(1000, ...[...used].map(Number).filter(Number.isFinite)) + 1;
  while (used.has(String(n))) n++;
  return String(n);
}

// ---------- список ----------
export function renderProducts(app: App) {
  document.title = 'Товары · Админка';
  const cats = app.ws.categories();
  const groups = cats.categories.filter((c) => c.type === 'group' && !c.parent);
  const colls = cats.categories.filter((c) => c.type === 'collection');
  app.main.innerHTML = `
    <div class="page-h"><h1>Товары</h1><a class="btn" href="#/products/new">＋ Добавить товар</a></div>
    <div class="toolbar" role="search">
      <input type="search" id="f-q" placeholder="Название, латынь или артикул" value="${attr(filters.q)}" aria-label="Поиск">
      ${select('f-group', filters.group, [['', 'Все разделы'], ...groups.map((g) => [g.slug, g.title] as [string, string])], 'id="f-group" aria-label="Раздел"')}
      ${select('f-coll', filters.coll, [['', 'Все подборки'], ...colls.map((g) => [g.slug, g.title] as [string, string])], 'id="f-coll" aria-label="Подборка"')}
      ${select('f-stock', filters.stock, [['', 'Любой остаток'], ['in', 'В наличии'], ['low', `Мало (≤ ${LOW})`], ['out', 'Нет в наличии']], 'id="f-stock" aria-label="Остаток"')}
      ${select('f-vis', filters.vis, [['', 'Все'], ['shown', 'На сайте'], ['hidden', 'Скрытые']], 'id="f-vis" aria-label="Видимость"')}
    </div>
    <p class="muted small" id="p-count"></p>
    <div class="ptable" id="ptable"></div>`;
  const draw = () => {
    const q = filters.q.trim().toLowerCase();
    const list = app.ws.products().filter((p) =>
      (!q || p.sku.includes(q) || p.name.toLowerCase().includes(q) || p.latin.toLowerCase().includes(q)) &&
      (!filters.group || p.group === filters.group) && (!filters.coll || p.collections.includes(filters.coll)) &&
      (!filters.stock || (filters.stock === 'in' ? stockSum(p) > 0 : filters.stock === 'out' ? stockSum(p) === 0 : stockSum(p) > 0 && stockSum(p) <= LOW)) &&
      (!filters.vis || (filters.vis === 'hidden') === (p.published === false)));
    const groupTitle = new Map(groups.map((g) => [g.slug, g.title]));
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    page = Math.min(page, pages - 1);
    const shown = list.slice(page * PAGE, (page + 1) * PAGE);
    $('#p-count').textContent = `Найдено ${list.length} из ${app.ws.products().length}${pages > 1 ? ` · показаны ${page * PAGE + 1}–${page * PAGE + shown.length}` : ''}`;
    $('#ptable').innerHTML = list.length ? `
      <div class="pt-row pt-head" aria-hidden="true"><span></span><span>Товар</span><span>Раздел</span><span>Варианты: цена, ₽ · остаток</span><span></span></div>
      ${shown.map((p) => {
        const changed = app.ws.pending.has(`content/products/${p.sku}.json`);
        return `<div class="pt-row" data-sku="${p.sku}">
          <a class="pt-img" href="#/products/${p.sku}" tabindex="-1">${p.images[0] ? `<img src="${attr(thumbOf(app, p))}" alt="" loading="lazy">` : '<span class="noimg">нет фото</span>'}</a>
          <div class="pt-name"><a href="#/products/${p.sku}"><b>${esc(p.name)}</b></a><span class="muted">${esc(p.latin)}</span>
            <span class="pt-meta">арт. ${p.sku}${p.published === false ? ' · <span class="chip warn">скрыт</span>' : ''}${changed ? ' · <span class="chip acc">изменён</span>' : ''}</span></div>
          <span class="pt-group">${esc(groupTitle.get(p.group) ?? p.group)}</span>
          <div class="pt-vars">${p.variants.map((v, i) => `<div class="pt-var"><span class="vl" title="${attr(v.label)}">${esc(v.label || '—')}</span>
            <input class="num" type="number" min="1" step="1" inputmode="numeric" value="${v.price}" data-i="${i}" data-k="price" aria-label="Цена: ${attr(v.label)}">
            <input class="num sm" type="number" min="0" step="1" inputmode="numeric" value="${v.stock}" data-i="${i}" data-k="stock" aria-label="Остаток: ${attr(v.label)}"></div>`).join('')}</div>
          <div class="pt-act">
            <a class="ibtn" href="#/products/${p.sku}" title="Изменить" aria-label="Изменить">${ic('edit')}</a>
            <button class="ibtn" data-act="dup" title="Дублировать" aria-label="Дублировать">${ic('copy')}</button>
            <button class="ibtn danger" data-act="del" title="Удалить" aria-label="Удалить">${ic('trash')}</button>
          </div></div>`;
      }).join('')}
      ${pages > 1 ? `<nav class="pager" aria-label="Страницы"><button class="btn ghost sm" data-page="${page - 1}" ${page ? '' : 'disabled'}>← Назад</button>
        <span class="muted">Страница ${page + 1} из ${pages}</span><button class="btn ghost sm" data-page="${page + 1}" ${page < pages - 1 ? '' : 'disabled'}>Дальше →</button></nav>` : ''}` : `<p class="empty">Ничего не нашлось.</p>`;
  };
  draw();
  const bind = (id: string, key: keyof typeof filters) => $(`#${id}`).addEventListener('input', (e) => { filters[key] = (e.target as HTMLInputElement).value; page = 0; draw(); });
  bind('f-q', 'q'); bind('f-group', 'group'); bind('f-coll', 'coll'); bind('f-stock', 'stock'); bind('f-vis', 'vis');

  $('#ptable').addEventListener('change', async (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.dataset.k) return;
    const sku = el.closest<HTMLElement>('[data-sku]')!.dataset.sku!;
    const p = (await app.ws.loadProduct(sku))!;
    const n = Number(el.value);
    const k = el.dataset.k as 'price' | 'stock';
    if (!Number.isInteger(n) || n < (k === 'price' ? 1 : 0)) { el.setAttribute('aria-invalid', 'true'); toast(k === 'price' ? 'Цена — целое число больше нуля' : 'Остаток — целое число от нуля', { kind: 'err' }); return; }
    el.removeAttribute('aria-invalid');
    p.variants[Number(el.dataset.i)][k] = n;
    app.ws.saveProduct(p);
    toast(`${p.name}: ${k === 'price' ? 'цена ' + rub(n) : 'остаток ' + n}`);
    el.closest('.pt-row')!.querySelector('.pt-meta')!.innerHTML = `арт. ${p.sku}${p.published === false ? ' · <span class="chip warn">скрыт</span>' : ''} · <span class="chip acc">изменён</span>`;
  });
  $('#ptable').addEventListener('click', (e) => {
    const pg = (e.target as HTMLElement).closest<HTMLElement>('[data-page]');
    if (pg && !(pg as HTMLButtonElement).disabled) { page = Number(pg.dataset.page); draw(); window.scrollTo(0, 0); return; }
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!b) return;
    const row = b.closest<HTMLElement>('[data-sku]')!;
    const p = { sku: row.dataset.sku!, name: row.querySelector('.pt-name b')!.textContent! };
    if (b.dataset.act === 'del') deleteProduct(app, p);
    if (b.dataset.act === 'dup') app.go(`#/products/new:${p.sku}`);
  });
}

// ---------- форма ----------
const emptyVariant = (): VariantDoc => ({ id: uid('v'), label: '', price: 0, oldPrice: null, stock: 0, volume: null, height: null, spbOnly: false });

function blank(app: App): ProductDoc {
  const first = app.ws.categories().categories.find((c) => c.type === 'group');
  const minSort = Math.min(0, ...app.ws.products().map((p) => p.sort ?? 0));
  return { sku: duplicateSku(app), slug: '', name: '', latin: '', group: first?.slug ?? '', category: null, genus: null, collections: [], tags: [], description: '',
    variants: [emptyVariant()], images: [], thumbs: [], related: [], sourceUrl: '', published: true, sort: minSort - 10 };
}

export function validateProduct(p: ProductDoc, isNew: boolean, app: App): Record<string, string> {
  const e: Record<string, string> = {};
  const all = app.ws.products();
  if (!p.name.trim()) e.name = 'Укажите название';
  if (!/^[\w-]{1,40}$/.test(p.sku)) e.sku = 'Артикул: латиница, цифры, «-», до 40 знаков';
  else if (isNew && all.some((x) => x.sku === p.sku)) e.sku = 'Такой артикул уже есть';
  if (!/^-?[a-z0-9][a-z0-9-]*$/.test(p.slug)) e.slug = 'Адрес: строчная латиница, цифры и дефисы';
  else if (all.some((x) => x.slug === p.slug && x.sku !== p.sku)) e.slug = 'Такой адрес уже у другого товара';
  if (!app.ws.categories().categories.some((c) => c.slug === p.group && c.type === 'group')) e.group = 'Выберите раздел';
  if (!p.variants.length) e.variants = 'Нужен хотя бы один вариант';
  p.variants.forEach((v, i) => {
    if (!Number.isInteger(v.price) || v.price <= 0) e[`v${i}.price`] = 'Цена > 0';
    if (!Number.isInteger(v.stock) || v.stock < 0) e[`v${i}.stock`] = 'Остаток ≥ 0';
    if (v.oldPrice != null && v.oldPrice <= v.price) e[`v${i}.oldPrice`] = 'Старая цена должна быть выше';
    if (p.variants.length > 1 && !v.label.trim()) e[`v${i}.label`] = 'Подпишите вариант';
  });
  if (p.sourceUrl && !/^https?:\/\//.test(p.sourceUrl)) e.sourceUrl = 'Ссылка должна начинаться с http';
  return e;
}

export async function renderProductEdit(app: App, param: string) {
  const isNew = param.startsWith('new');
  const fromSku = param.startsWith('new:') ? param.slice(4) : '';
  // Список лёгкий, а полный товар (описание, все фото, связи) читаем из хранилища только сейчас.
  const hash = location.hash;
  app.main.innerHTML = `<p class="muted" role="status">Загружаю товар…</p>`;
  const src = isNew ? (fromSku ? await app.ws.loadProduct(fromSku) : null) : await app.ws.loadProduct(param);
  if (location.hash !== hash) return;
  if (!isNew && !src) { app.main.innerHTML = `<div class="empty"><p>Товара ${esc(param)} нет.</p><a class="btn ghost" href="#/products">К списку</a></div>`; return; }
  let p: ProductDoc = src ? structuredClone(src) : blank(app);
  if (fromSku && src) {
    p = { ...p, sku: duplicateSku(app), name: `${src.name} (копия)`, slug: `${src.slug}-kopiya`, published: false, sourceUrl: '',
      variants: p.variants.map((v) => ({ ...v, id: uid('v') })), sort: (src.sort ?? 0) + 1 };
  }
  p.thumbs = p.images.map((_, i) => p.thumbs?.[i] || '');
  p.related ??= [];
  const cats = app.ws.categories();
  const groups = cats.categories.filter((c) => c.type === 'group' && !c.parent);
  const colls = cats.categories.filter((c) => c.type === 'collection');
  const others = app.ws.products().filter((x) => x.sku !== p.sku);
  document.title = `${isNew ? 'Новый товар' : p.name} · Админка`;
  const subOpts = (g: string): [string, string][] => [['', '— без подраздела —'], ...cats.categories.filter((c) => c.parent === g).map((c) => [c.slug, c.title] as [string, string])];

  app.main.innerHTML = `
    <form class="pform" novalidate>
      <div class="page-h"><div><a class="back" href="#/products">← Товары</a><h1>${isNew ? (fromSku ? 'Копия товара' : 'Новый товар') : esc(p.name)}</h1></div>
        ${!isNew ? `<a class="btn ghost sm" href="${attr(app.store.liveUrl)}#/p/${p.sku}" target="_blank" rel="noopener">На сайте ↗</a>` : ''}</div>
      <div class="form-errors" role="alert"></div>
      <div class="cols">
        <div class="col-main">
          <section class="card"><h2>Основное</h2>
            <div class="grid2">
              ${field('Название *', input('name', p.name, 'required'), '', 'span2')}
              ${field('Латинское название', input('latin', p.latin))}
              ${field('Род', input('genus', p.genus ?? '', 'placeholder="Рябины"'))}
              ${field('Артикул *', input('sku', p.sku, isNew ? 'required' : 'readonly'), isNew ? 'Станет именем файла, потом не меняется' : 'Не меняется')}
              ${field('Адрес страницы (slug) *', `<span class="with-btn">${input('slug', p.slug, 'required spellcheck="false"')}<button type="button" class="btn ghost sm" id="mkslug">Из названия</button></span>`)}
              ${field('Раздел *', select('group', p.group, groups.map((g) => [g.slug, g.title])))}
              ${field('Подраздел', select('category', p.category ?? '', subOpts(p.group)))}
            </div>
          </section>
          <section class="card"><h2>Варианты и цены</h2>
            <div class="vtable" data-err="variants">
              <div class="vrow vhead" aria-hidden="true"><span>Вариант</span><span>Цена, ₽</span><span>Старая цена</span><span>Остаток</span><span>Объём, л</span><span>Высота, см</span><span>Только СПб</span><span></span></div>
              <div id="vrows"></div>
            </div>
            <button type="button" class="btn ghost sm" id="addvar">＋ Вариант</button>
          </section>
          <section class="card"><h2>Описание</h2>
            <div class="md">
              ${field('Текст', textarea('description', p.description, 12, 'spellcheck="true"'), 'Каждая строка — абзац; строки с «- » — список. <code>**жирный**</code>, <code>*курсив*</code>, <code>[текст](https://…)</code>, <code>[[sku:2679|товар]]</code>, <code>[[cat:new|раздел]]</code>.')}
              <div class="md-prev"><span class="fl">Как на сайте</span><div class="desc" id="desc-prev"></div></div>
            </div>
          </section>
          <section class="card"><h2>Фото</h2>
            <p class="muted small">Первое фото — главное. Перетаскивайте, чтобы поменять порядок. При загрузке фото уменьшаются до 1600 px, превью — 480 px.</p>
            <div class="photos" id="photos"></div>
            <label class="drop" id="drop"><input type="file" accept="image/*" multiple hidden id="files"><span>Перетащите фото сюда или <u>выберите файлы</u></span></label>
          </section>
        </div>
        <div class="col-side">
          <section class="card"><h2>Показ</h2>
            <label class="check"><input type="checkbox" name="published" ${p.published !== false ? 'checked' : ''}> Показывать на сайте</label>
            ${field('Порядок в каталоге', input('sort', p.sort ?? 0, 'type="number" step="1"'), 'Меньше — выше в «По порядку»')}
          </section>
          <section class="card"><h2>Подборки</h2>
            <div class="checks">${colls.map((c) => `<label class="check"><input type="checkbox" name="collections" value="${c.slug}" ${p.collections.includes(c.slug) ? 'checked' : ''}> ${esc(c.title)}</label>`).join('')}</div>
          </section>
          <section class="card"><h2>Свойства</h2>
            <div class="checks tags">${cats.tags.map((t) => `<label class="check"><input type="checkbox" name="tags" value="${attr(t)}" ${p.tags.includes(t) ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</div>
          </section>
          <section class="card"><h2>Обычно берут вместе</h2>
            <div class="chips" id="rel"></div>
            <input list="rel-list" id="rel-add" placeholder="Добавить: название или артикул" aria-label="Добавить связанный товар">
            <datalist id="rel-list">${others.map((x) => `<option value="${x.sku} — ${attr(x.name)}">`).join('')}</datalist>
          </section>
          <section class="card"><h2>Прочее</h2>
            ${field('Страница на старом сайте', input('sourceUrl', p.sourceUrl ?? '', 'type="url" placeholder="https://sadpochtoy.ru/…"'))}
            ${field('SEO-заголовок', input('seoTitle', p.seo?.title ?? ''))}
            ${field('SEO-описание', textarea('seoDesc', p.seo?.description ?? '', 3))}
          </section>
        </div>
      </div>
      <div class="actbar">
        <button class="btn" type="submit">Сохранить в черновик</button>
        <a class="btn ghost" href="#/products">Отмена</a>
        <span class="grow"></span>
        ${!isNew ? `<button type="button" class="btn ghost" id="dup">Дублировать</button><button type="button" class="btn ghost danger" id="del">Удалить</button>` : ''}
      </div>
    </form>`;
  const form = $<HTMLFormElement>('.pform');
  const dirty = () => { app.dirty = true; };
  form.addEventListener('input', dirty);
  const ctx = linkCtx(app);

  // описание: живой предпросмотр
  const prev = () => { $('#desc-prev').innerHTML = renderDescription($<HTMLTextAreaElement>('[name=description]').value, ctx) || '<p class="muted">Пусто</p>'; };
  $('[name=description]').addEventListener('input', prev); prev();

  $('#mkslug').addEventListener('click', () => { $<HTMLInputElement>('[name=slug]').value = slugify(`${$<HTMLInputElement>('[name=name]').value} ${$<HTMLInputElement>('[name=latin]').value}`); dirty(); });
  if (isNew && !fromSku) $('[name=name]').addEventListener('input', () => { const s = $<HTMLInputElement>('[name=slug]'); if (!s.dataset.touched) s.value = slugify(`${$<HTMLInputElement>('[name=name]').value} ${$<HTMLInputElement>('[name=latin]').value}`); });
  $('[name=slug]').addEventListener('input', (e) => { (e.target as HTMLElement).dataset.touched = '1'; });
  $('[name=group]').addEventListener('change', (e) => { $('[name=category]').outerHTML = select('category', '', subOpts((e.target as HTMLSelectElement).value)); });

  // варианты
  const vrows = () => {
    $('#vrows').innerHTML = p.variants.map((v, i) => `<div class="vrow" data-i="${i}">
      <input name="v${i}.label" value="${attr(v.label)}" placeholder="C3, 60–80 см" aria-label="Вариант ${i + 1}: название">
      <input name="v${i}.price" type="number" min="1" step="1" value="${v.price || ''}" aria-label="Цена">
      <input name="v${i}.oldPrice" type="number" min="1" step="1" value="${v.oldPrice ?? ''}" aria-label="Старая цена">
      <input name="v${i}.stock" type="number" min="0" step="1" value="${v.stock}" aria-label="Остаток">
      <input name="v${i}.volume" type="number" min="0" step="0.1" value="${v.volume ?? ''}" aria-label="Объём">
      <input name="v${i}.height" type="number" min="0" step="1" value="${v.height ?? ''}" aria-label="Высота">
      <label class="check c"><input type="checkbox" name="v${i}.spbOnly" ${v.spbOnly ? 'checked' : ''} aria-label="Только самовывоз в СПб"></label>
      <button type="button" class="ibtn danger" data-delvar="${i}" aria-label="Удалить вариант" ${p.variants.length < 2 ? 'disabled' : ''}>${ic('x')}</button></div>`).join('');
  };
  const readVariants = () => {
    const num = (s: string) => s.trim() === '' ? null : Number(s);
    p.variants = p.variants.map((v, i) => ({
      ...v, label: $<HTMLInputElement>(`[name="v${i}.label"]`).value.trim(), price: Number($<HTMLInputElement>(`[name="v${i}.price"]`).value),
      oldPrice: num($<HTMLInputElement>(`[name="v${i}.oldPrice"]`).value), stock: Number($<HTMLInputElement>(`[name="v${i}.stock"]`).value),
      volume: num($<HTMLInputElement>(`[name="v${i}.volume"]`).value), height: num($<HTMLInputElement>(`[name="v${i}.height"]`).value),
      spbOnly: $<HTMLInputElement>(`[name="v${i}.spbOnly"]`).checked,
    }));
  };
  vrows();
  $('#addvar').addEventListener('click', () => { readVariants(); p.variants.push(emptyVariant()); vrows(); dirty(); $<HTMLInputElement>(`[name="v${p.variants.length - 1}.label"]`).focus(); });
  $('#vrows').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-delvar]');
    if (!b) return;
    readVariants(); p.variants.splice(Number(b.dataset.delvar), 1); vrows(); dirty();
  });

  // фото
  const photos = () => {
    $('#photos').innerHTML = p.images.map((src, i) => `<figure class="ph" draggable="true" data-i="${i}">
      <img src="${attr(app.ws.imageUrl(p.thumbs![i] || src))}" alt="Фото ${i + 1}" loading="lazy" ${app.store.imageFallback ? `onerror="this.onerror=null;this.src='${attr(app.store.imageFallback(src))}'"` : ''}>
      ${i === 0 ? '<span class="ph-main">главное</span>' : ''}
      <div class="ph-act"><button type="button" class="ibtn" data-mv="-1" aria-label="Левее" ${i === 0 ? 'disabled' : ''}>${ic('left')}</button>
      <button type="button" class="ibtn" data-mv="1" aria-label="Правее" ${i === p.images.length - 1 ? 'disabled' : ''}>${ic('right')}</button>
      <button type="button" class="ibtn danger" data-rm aria-label="Убрать фото">${ic('x')}</button></div></figure>`).join('') || '<p class="muted small">Фото пока нет.</p>';
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= p.images.length || from === to) return;
    for (const arr of [p.images, p.thumbs!]) arr.splice(to, 0, arr.splice(from, 1)[0]);
    photos(); dirty();
  };
  photos();
  $('#photos').addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const i = Number(t.closest<HTMLElement>('.ph')?.dataset.i);
    if (t.closest('[data-mv]')) move(i, i + Number(t.closest<HTMLElement>('[data-mv]')!.dataset.mv));
    if (t.closest('[data-rm]')) { p.images.splice(i, 1); p.thumbs!.splice(i, 1); photos(); dirty(); }
  });
  let dragFrom = -1;
  $('#photos').addEventListener('dragstart', (e) => { dragFrom = Number((e.target as HTMLElement).closest<HTMLElement>('.ph')?.dataset.i); (e as DragEvent).dataTransfer!.effectAllowed = 'move'; });
  $('#photos').addEventListener('dragover', (e) => { if (dragFrom >= 0) e.preventDefault(); });
  $('#photos').addEventListener('drop', (e) => {
    const to = (e.target as HTMLElement).closest<HTMLElement>('.ph');
    if (dragFrom >= 0 && to) { e.preventDefault(); move(dragFrom, Number(to.dataset.i)); }
    dragFrom = -1;
  });
  const addFiles = async (files: FileList | File[]) => {
    const sku = $<HTMLInputElement>('[name=sku]').value.trim() || p.sku;
    for (const f of [...files]) {
      try {
        const { full, thumb } = await prepareImage(f);
        const name = `${sku}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}.jpg`;
        app.ws.addBinary(`public/img/p/${name}`, await blobToBase64(full), 'image/jpeg', full, `Фото ${name}`);
        app.ws.addBinary(`public/img/p/t/${name}`, await blobToBase64(thumb), 'image/jpeg', thumb, `Превью ${name}`);
        p.images.push(`img/p/${name}`); p.thumbs!.push(`img/p/t/${name}`);
        photos(); dirty();
      } catch (err: any) { toast(err.message || String(err), { kind: 'err' }); }
    }
  };
  const drop = $('#drop');
  $<HTMLInputElement>('#files').addEventListener('change', (e) => { const fl = (e.target as HTMLInputElement).files; if (fl) void addFiles(fl); });
  drop.addEventListener('dragover', (e) => { if ((e as DragEvent).dataTransfer?.types.includes('Files')) { e.preventDefault(); drop.classList.add('over'); } });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); const fl = (e as DragEvent).dataTransfer?.files; if (fl?.length) void addFiles(fl); });

  // связанные
  const rel = () => {
    $('#rel').innerHTML = p.related!.map((s) => { const x = others.find((o) => o.sku === s); return `<span class="chip">${esc(x ? x.name : s)}<button type="button" data-unrel="${s}" aria-label="Убрать">✕</button></span>`; }).join('') || '<span class="muted small">Не выбрано — сайт подберёт сам.</span>';
  };
  rel();
  $('#rel-add').addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    const s = el.value.split(' — ')[0].trim();
    const hit = others.find((o) => o.sku === s) || others.find((o) => o.name.toLowerCase() === el.value.trim().toLowerCase());
    if (hit && !p.related!.includes(hit.sku)) { p.related!.push(hit.sku); rel(); dirty(); }
    el.value = '';
  });
  $('#rel').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-unrel]'); if (b) { p.related = p.related!.filter((s) => s !== b.dataset.unrel); rel(); dirty(); } });

  $('#del')?.addEventListener('click', () => deleteProduct(app, src!, () => { app.dirty = false; app.go('#/products'); }));
  $('#dup')?.addEventListener('click', () => app.go(`#/products/new:${p.sku}`));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    readVariants();
    const v = (n: string) => ($<HTMLInputElement>(`[name="${n}"]`, form).value ?? '').trim();
    const checked = (n: string) => $$<HTMLInputElement>(`[name="${n}"]:checked`, form).map((x) => x.value);
    const next: ProductDoc = {
      ...p, sku: v('sku'), slug: v('slug'), name: v('name'), latin: v('latin'), genus: v('genus') || null, group: v('group'), category: v('category') || null,
      collections: checked('collections'), tags: checked('tags'), description: $<HTMLTextAreaElement>('[name=description]').value.replace(/\s+$/, ''),
      published: $<HTMLInputElement>('[name=published]').checked, sort: Number(v('sort')) || 0, sourceUrl: v('sourceUrl'),
    };
    const seo = { title: v('seoTitle') || undefined, description: v('seoDesc') || undefined };
    next.seo = seo.title || seo.description ? seo : undefined;
    if (next.thumbs!.every((t) => !t)) delete next.thumbs;
    if (!next.related!.length) delete next.related;
    if (!next.sourceUrl) delete next.sourceUrl;
    if (!setErrors(form, validateProduct(next, isNew, app))) { toast('Проверьте выделенные поля', { kind: 'err' }); return; }
    app.ws.saveProduct(next, `${isNew ? 'Новый товар' : 'Товар'} ${next.sku}: ${next.name}`);
    app.dirty = false;
    toast(isNew ? 'Товар добавлен в черновик' : 'Сохранено в черновик');
    if (isNew) app.go(`#/products/${next.sku}`); else app.refresh();
  });
}
