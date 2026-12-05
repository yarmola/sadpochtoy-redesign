// Категории: дерево разделов (с подразделами), подборки и свойства. Сохраняется в content/categories.json.
import type { App } from '../main';
import type { CategoriesDoc, CategoryDoc } from '../../../shared/types';
import { icon, ICON_NAMES } from '../../icons';
import { $, esc, attr, ic, toast, confirmBox, select, slugify } from '../ui';

export function renderCategories(app: App) {
  document.title = 'Категории · Админка';
  const doc: CategoriesDoc = structuredClone(app.ws.categories());
  const products = app.ws.products();
  const known = new Set(doc.categories.map((c) => c.slug));
  const used = (c: CategoryDoc) => products.filter((p) => c.type === 'collection' ? p.collections.includes(c.slug) : c.parent ? p.category === c.slug : p.group === c.slug).length;
  const tagUsed = (t: string) => products.filter((p) => p.tags.includes(t)).length;
  const icons = ICON_NAMES.filter((n) => !['search', 'left', 'close', 'check', 'grid', 'list', 'filter', 'cartPlus'].includes(n));

  app.main.innerHTML = `
    <div class="page-h"><h1>Категории</h1></div>
    <p class="muted lead">Разделы каталога (с подразделами), подборки и свойства для фильтра. Адрес (slug) задаётся при создании и потом не меняется — на него ссылаются товары и тексты.</p>
    <form class="catform" novalidate>
      <section class="card"><div class="sec-h"><h2>Разделы</h2><button type="button" class="btn ghost sm" data-add="group">＋ Раздел</button></div><div class="tree" id="t-groups"></div></section>
      <section class="card"><div class="sec-h"><h2>Подборки</h2><button type="button" class="btn ghost sm" data-add="collection">＋ Подборка</button></div><div class="tree" id="t-colls"></div></section>
      <section class="card"><div class="sec-h"><h2>Свойства</h2></div>
        <div class="chips" id="tags"></div>
        <span class="with-btn"><input id="tag-new" placeholder="Новое свойство" aria-label="Новое свойство"><button type="button" class="btn ghost sm" id="tag-add">Добавить</button></span></section>
      <div class="actbar"><button class="btn">Сохранить в черновик</button><span class="muted small" id="cat-state"></span></div>
    </form>`;
  const form = $<HTMLFormElement>('.catform');
  const mark = () => { app.dirty = true; $('#cat-state').textContent = 'Есть несохранённые изменения'; };

  const row = (c: CategoryDoc, i: number, siblings: CategoryDoc[], depth: number) => {
    const n = used(c);
    const isNew = !known.has(c.slug) || c.slug.startsWith('__new');
    return `<div class="tnode d${depth}" data-slug="${attr(c.slug)}">
      <span class="t-ico" aria-hidden="true">${icon(c.icon)}</span>
      ${select('icon', c.icon, icons.map((k) => [k, k]), `aria-label="Значок: ${attr(c.title)}" data-f="icon"`)}
      <input data-f="title" value="${attr(c.title)}" aria-label="Название" placeholder="Название" required>
      <input data-f="slug" value="${attr(c.slug.startsWith('__new') ? '' : c.slug)}" aria-label="Адрес (slug)" placeholder="адрес-латиницей" ${isNew ? '' : 'readonly'} spellcheck="false">
      <span class="muted small t-n">${n ? `${n} тов.` : 'пусто'}</span>
      <span class="row-act">
        <button type="button" class="ibtn" data-m="up" ${i === 0 ? 'disabled' : ''} aria-label="Выше">${ic('up')}</button>
        <button type="button" class="ibtn" data-m="down" ${i === siblings.length - 1 ? 'disabled' : ''} aria-label="Ниже">${ic('down')}</button>
        ${c.type === 'group' && !c.parent ? `<button type="button" class="ibtn" data-m="sub" title="Добавить подраздел" aria-label="Добавить подраздел">${ic('plus')}</button>` : ''}
        <button type="button" class="ibtn danger" data-m="del" aria-label="Удалить">${ic('x')}</button>
      </span></div>`;
  };
  const draw = () => {
    const groups = doc.categories.filter((c) => c.type === 'group' && !c.parent);
    $('#t-groups').innerHTML = groups.map((g, i) => {
      const subs = doc.categories.filter((c) => c.parent === g.slug);
      return row(g, i, groups, 0) + subs.map((s, j) => row(s, j, subs, 1)).join('');
    }).join('');
    const colls = doc.categories.filter((c) => c.type === 'collection');
    $('#t-colls').innerHTML = colls.map((c, i) => row(c, i, colls, 0)).join('');
    $('#tags').innerHTML = doc.tags.map((t) => `<span class="chip">${esc(t)} <span class="muted">${tagUsed(t) || ''}</span><button type="button" data-tag="${attr(t)}" aria-label="Удалить свойство">✕</button></span>`).join('');
    if (doc.categories.some((c) => c.parent)) $('#t-groups').insertAdjacentHTML('beforeend', '<p class="muted small">Подразделы выбираются в карточке товара; на сайте они пока не выводятся отдельным фильтром.</p>');
  };
  const read = () => {
    for (const el of form.querySelectorAll<HTMLElement>('.tnode')) {
      const c = doc.categories.find((x) => x.slug === el.dataset.slug);
      if (!c) continue;
      c.title = el.querySelector<HTMLInputElement>('[data-f=title]')!.value;
      c.icon = el.querySelector<HTMLSelectElement>('[data-f=icon]')!.value;
      const slugIn = el.querySelector<HTMLInputElement>('[data-f=slug]')!;
      if (!slugIn.readOnly) {
        const ns = slugIn.value.trim() || `__new${Math.random().toString(36).slice(2, 6)}`;
        for (const k of doc.categories) if (k.parent === c.slug) k.parent = ns;
        c.slug = ns; el.dataset.slug = ns;
      }
    }
  };
  draw();
  form.addEventListener('input', (e) => {
    mark();
    const el = e.target as HTMLInputElement;
    // Для новой категории адрес предлагается из названия.
    if (el.dataset.f === 'title') { const s = el.closest('.tnode')!.querySelector<HTMLInputElement>('[data-f=slug]')!; if (!s.readOnly && !s.dataset.touched) s.value = slugify(el.value); }
    if (el.dataset.f === 'slug') el.dataset.touched = '1';
    if (el.dataset.f === 'icon') el.closest('.tnode')!.querySelector('.t-ico')!.innerHTML = icon(el.value);
  });
  form.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-m],[data-add],[data-tag],#tag-add');
    if (!b) return;
    read();
    if (b.dataset.add) {
      doc.categories.push({ slug: `__new${Date.now().toString(36)}`, title: '', icon: b.dataset.add === 'group' ? 'sprout' : 'star', type: b.dataset.add as CategoryDoc['type'], parent: null });
      draw(); mark();
      const nodes = form.querySelectorAll<HTMLInputElement>(`#${b.dataset.add === 'group' ? 't-groups' : 't-colls'} [data-f=title]`);
      nodes[nodes.length - 1]?.focus();
      return;
    }
    if (b.id === 'tag-add') {
      const t = $<HTMLInputElement>('#tag-new').value.trim();
      if (!t) return;
      if (doc.tags.includes(t)) { toast('Такое свойство уже есть', { kind: 'err' }); return; }
      doc.tags.push(t); $<HTMLInputElement>('#tag-new').value = ''; draw(); mark(); return;
    }
    if (b.dataset.tag) {
      const t = b.dataset.tag;
      const n = tagUsed(t);
      if (n) { toast(`Свойство «${t}» у ${n} товаров — сначала снимите его в карточках`, { kind: 'err', ms: 6000 }); return; }
      doc.tags = doc.tags.filter((x) => x !== t); draw(); mark(); return;
    }
    const node = b.closest<HTMLElement>('.tnode')!;
    const c = doc.categories.find((x) => x.slug === node.dataset.slug)!;
    const m = b.dataset.m;
    if (m === 'sub') {
      doc.categories.splice(doc.categories.indexOf(c) + 1, 0, { slug: `__new${Date.now().toString(36)}`, title: '', icon: c.icon, type: 'group', parent: c.slug });
      draw(); mark(); return;
    }
    if (m === 'del') {
      const n = used(c);
      if (n) { toast(`«${c.title}» используется в ${n} товарах — сначала перенесите их`, { kind: 'err', ms: 6000 }); return; }
      if (doc.categories.some((x) => x.parent === c.slug)) { toast('Сначала удалите подразделы', { kind: 'err' }); return; }
      if (known.has(c.slug) && !(await confirmBox('Удалить?', `«${c.title}» исчезнет из каталога.`))) return;
      doc.categories = doc.categories.filter((x) => x !== c); draw(); mark(); return;
    }
    // up/down среди «соседей» того же уровня
    const sibs = doc.categories.filter((x) => x.type === c.type && (x.parent ?? null) === (c.parent ?? null));
    const i = sibs.indexOf(c), j = m === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= sibs.length) return;
    const a = doc.categories.indexOf(sibs[i]), z = doc.categories.indexOf(sibs[j]);
    if (c.type === 'group' && !c.parent) {
      // Раздел переезжает вместе с подразделами: пересобираем порядок групп.
      const groups = doc.categories.filter((x) => x.type === 'group' && !x.parent);
      [groups[i], groups[j]] = [groups[j], groups[i]];
      const rest = doc.categories.filter((x) => x.type !== 'group');
      doc.categories = [...groups.flatMap((g) => [g, ...doc.categories.filter((x) => x.parent === g.slug)]), ...rest];
    } else { [doc.categories[a], doc.categories[z]] = [doc.categories[z], doc.categories[a]]; }
    draw(); mark();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    read();
    const errs: string[] = [];
    const seen = new Set<string>();
    for (const c of doc.categories) {
      if (!c.title.trim()) errs.push('у категории нет названия');
      if (c.slug.startsWith('__new') || !/^[a-z0-9][a-z0-9-]*$/.test(c.slug)) errs.push(`адрес «${c.slug.startsWith('__new') ? '' : c.slug}» для «${c.title}»: строчная латиница, цифры, дефис`);
      else if (seen.has(c.slug)) errs.push(`адрес «${c.slug}» повторяется`);
      seen.add(c.slug);
      c.title = c.title.trim();
      if (!c.parent) c.parent = null;
    }
    if (errs.length) { toast('Не сохранено: ' + [...new Set(errs)].join('; '), { kind: 'err', ms: 8000 }); return; }
    app.ws.setJson('content/categories.json', doc, 'Категории');
    app.dirty = false;
    toast('Категории сохранены в черновик');
    app.refresh();
  });
}
