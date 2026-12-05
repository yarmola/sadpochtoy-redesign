// Разделы сайта: о питомнике, контакты и адрес, как заказать (доставка), оплата + настройки магазина.
import type { App } from '../main';
import { renderMarkdown } from '../../../shared/markup';
import type { SettingsDoc } from '../../../shared/types';
import { icon, ICON_NAMES } from '../../icons';
import { $, $$, esc, attr, ic, toast, field, input, textarea, select, setErrors } from '../ui';
import { linkCtx } from './products';

const SECTIONS: [string, string][] = [['about', 'О питомнике'], ['contacts', 'Контакты и адрес'], ['delivery', 'Как заказать'], ['payment', 'Оплата'], ['settings', 'Настройки магазина']];
const LABELS: Record<string, [string, string?]> = {
  title: ['Заголовок'], lead: ['Вступление', 'Крупный абзац под заголовком'], video: ['Ссылка на видео'], videoLabel: ['Подпись ссылки на видео'], signature: ['Подпись', '«— Имя Фамилия»'],
  phoneOrders: ['Телефон для заказов'], phoneOrdersNote: ['Пояснение к телефону для заказов'], phoneAdvice: ['Телефон для консультаций'], phoneAdviceNote: ['Пояснение к телефону для консультаций'],
  email: ['Почта'], emailNote: ['Пояснение к почте'], pickup: ['Адрес самовывоза', 'Полностью, с метро'], pickupShort: ['Адрес коротко', 'Для карточки товара'], pickupNote: ['Подпись к адресу'],
  hours: ['Часы работы', 'Пусто — не показываем'], lat: ['Широта', 'Для карты; пусто — без карты'], lng: ['Долгота'], rutube: ['Канал Rutube'],
};
const NUMERIC = new Set(['lat', 'lng']);
const STEP_ICONS = ['cart', 'mail', 'truck', 'pin', 'phone', 'box', 'calendar', 'tag', 'info', 'sprout', 'water', 'snow', 'star'].filter((k) => ICON_NAMES.includes(k));
const BODY_HINT: Record<string, string> = { about: 'Основной текст', delivery: 'Абзац про упаковку под шагами', payment: 'Текст страницы', contacts: 'Дополнительный текст (необязательно)' };

export function renderPages(app: App, slug = 'about') {
  if (!SECTIONS.some(([s]) => s === slug)) slug = 'about';
  document.title = `${SECTIONS.find(([s]) => s === slug)![1]} · Админка`;
  app.main.innerHTML = `
    <div class="page-h"><h1>Разделы сайта</h1></div>
    <nav class="tabs" aria-label="Разделы">${SECTIONS.map(([s, t]) => `<a href="#/pages/${s}" ${s === slug ? 'aria-current="page"' : ''}>${t}${app.ws.pending.has(s === 'settings' ? 'content/settings.json' : `content/pages/${s}.md`) ? ' •' : ''}</a>`).join('')}</nav>
    <div id="pg"></div>`;
  if (slug === 'settings') return renderSettings(app);
  const pg = app.ws.page(slug) ?? { meta: { title: '' }, body: '' };
  const meta = pg.meta;
  const steps: { icon: string; title: string; text: string }[] = Array.isArray(meta.steps) ? structuredClone(meta.steps) : [];
  const ctx = linkCtx(app);
  const scalar = Object.keys(meta).filter((k) => k !== 'steps');
  const urlKeys = new Set(['video', 'rutube']);
  $('#pg').innerHTML = `<form class="card pgform" novalidate>
      <div class="form-errors" role="alert"></div>
      <div class="grid2">${scalar.map((k) => {
        const [label, hint] = LABELS[k] ?? [k];
        const v = meta[k] ?? '';
        const long = k === 'lead' || String(v).length > 90;
        return field(label, long ? textarea(k, v, 3) : input(k, v, `${NUMERIC.has(k) ? 'type="number" step="any"' : urlKeys.has(k) ? 'type="url"' : k === 'email' ? 'type="email"' : ''} ${k === 'title' ? 'required' : ''}`), hint ?? '', long ? 'span2' : '');
      }).join('')}</div>
      ${'steps' in meta ? `<h2 class="h3">Шаги</h2><p class="muted small"><code>{{minOrderPost}}</code> подставит минимальную сумму заказа из настроек.</p><div id="steps"></div><button type="button" class="btn ghost sm" id="addstep">＋ Шаг</button>` : ''}
      <div class="md">
        ${field(BODY_HINT[slug] ?? 'Текст', textarea('body', pg.body, 8), 'Каждая строка — абзац; «- » — список; «## » — подзаголовок; <code>**жирный**</code>, <code>[текст](https://…)</code>.')}
        <div class="md-prev"><span class="fl">Как на сайте</span><div class="desc" id="body-prev"></div></div>
      </div>
      <div class="actbar"><button class="btn">Сохранить в черновик</button><a class="btn ghost" href="${attr(app.store.liveUrl)}#/${slug === 'delivery' ? 'how' : slug === 'contacts' ? 'about' : slug}" target="_blank" rel="noopener">Открыть на сайте ↗</a></div>
    </form>`;
  const form = $<HTMLFormElement>('.pgform');
  form.addEventListener('input', () => { app.dirty = true; });
  const prev = () => { $('#body-prev').innerHTML = renderMarkdown($<HTMLTextAreaElement>('[name=body]').value, ctx) || '<p class="muted">Пусто</p>'; };
  $('[name=body]').addEventListener('input', prev); prev();

  const readSteps = () => $$('.step-row', form).forEach((row, i) => {
    steps[i] = { icon: $<HTMLSelectElement>('[name=s-icon]', row).value, title: $<HTMLInputElement>('[name=s-title]', row).value.trim(), text: $<HTMLTextAreaElement>('[name=s-text]', row).value.trim() };
  });
  const drawSteps = () => {
    if (!$('#steps')) return;
    $('#steps').innerHTML = steps.map((s, i) => `<div class="step-row" data-i="${i}">
      <span class="step-ico" aria-hidden="true">${icon(s.icon)}</span>
      ${select('s-icon', s.icon, STEP_ICONS.map((k) => [k, k]), `aria-label="Значок шага ${i + 1}"`)}
      <input name="s-title" value="${attr(s.title)}" aria-label="Заголовок шага ${i + 1}" placeholder="Заголовок">
      <textarea name="s-text" rows="2" aria-label="Текст шага ${i + 1}">${esc(s.text)}</textarea>
      <span class="row-act"><button type="button" class="ibtn" data-s="up" ${i === 0 ? 'disabled' : ''} aria-label="Выше">${ic('up')}</button><button type="button" class="ibtn" data-s="down" ${i === steps.length - 1 ? 'disabled' : ''} aria-label="Ниже">${ic('down')}</button><button type="button" class="ibtn danger" data-s="del" aria-label="Удалить шаг">${ic('x')}</button></span></div>`).join('');
  };
  drawSteps();
  $('#addstep')?.addEventListener('click', () => { readSteps(); steps.push({ icon: 'info', title: '', text: '' }); drawSteps(); app.dirty = true; });
  $('#steps')?.addEventListener('change', (e) => { if ((e.target as HTMLElement).getAttribute('name') === 's-icon') { readSteps(); drawSteps(); } });
  $('#steps')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-s]');
    if (!b) return;
    readSteps();
    const i = Number(b.closest<HTMLElement>('.step-row')!.dataset.i);
    if (b.dataset.s === 'del') steps.splice(i, 1);
    else { const j = b.dataset.s === 'up' ? i - 1 : i + 1; [steps[i], steps[j]] = [steps[j], steps[i]]; }
    drawSteps(); app.dirty = true;
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    readSteps();
    const next: Record<string, unknown> = {};
    const errs: Record<string, string> = {};
    for (const k of Object.keys(meta)) {
      if (k === 'steps') { next.steps = steps; continue; }
      const raw = ($<HTMLInputElement>(`[name="${k}"]`, form).value ?? '').trim();
      if (NUMERIC.has(k)) { next[k] = raw === '' ? null : Number(raw); if (raw !== '' && !Number.isFinite(Number(raw))) errs[k] = 'Число'; }
      else next[k] = raw;
    }
    if (!String(next.title ?? '').trim()) errs.title = 'Нужен заголовок';
    if (next.email && !/^\S+@\S+\.\S+$/.test(String(next.email))) errs.email = 'Проверьте адрес почты';
    for (const k of ['video', 'rutube']) if (next[k] && !/^https?:\/\//.test(String(next[k]))) errs[k] = 'Ссылка должна начинаться с http';
    for (const k of ['phoneOrders', 'phoneAdvice']) if (next[k] && String(next[k]).replace(/\D/g, '').length < 10) errs[k] = 'Слишком короткий номер';
    if (steps.some((s) => !s.title || !s.text)) errs.steps = 'У каждого шага нужны заголовок и текст';
    if (!setErrors(form, errs)) { toast('Проверьте выделенные поля', { kind: 'err' }); return; }
    app.ws.savePage(slug, next, $<HTMLTextAreaElement>('[name=body]').value.replace(/\s+$/, ''), `Раздел «${SECTIONS.find(([s]) => s === slug)![1]}»`);
    app.dirty = false;
    toast('Сохранено в черновик');
    app.refresh();
  });
}

function renderSettings(app: App) {
  const s = app.ws.settings();
  const products = app.ws.products();
  const skus = [...s.season.skus];
  $('#pg').innerHTML = `<form class="card stform" novalidate>
      <div class="form-errors" role="alert"></div>
      <div class="grid2">
        ${field('Минимальная сумма заказа с отправкой, ₽', input('minOrderPost', s.minOrderPost, 'type="number" min="0" step="100" required'))}
        ${field('Приём весенних заказов с', input('springOrdersFrom', s.springOrdersFrom, 'type="date"'))}
        ${field('Заголовок полки сезона на главной', input('seasonTitle', s.season.title, 'required'), '«Пока зима», «Сажаем весной»…', 'span2')}
      </div>
      <h2 class="h3">Товары на полке сезона</h2>
      <div class="chips" id="season"></div>
      <input list="season-list" id="season-add" placeholder="Добавить: артикул или название" aria-label="Добавить товар на полку">
      <datalist id="season-list">${products.map((x) => `<option value="${x.sku} — ${attr(x.name)}">`).join('')}</datalist>
      <div class="actbar"><button class="btn">Сохранить в черновик</button></div>
    </form>`;
  const form = $<HTMLFormElement>('.stform');
  form.addEventListener('input', () => { app.dirty = true; });
  const draw = () => {
    $('#season').innerHTML = skus.map((k, i) => { const p = products.find((x) => x.sku === k); return `<span class="chip">${i > 0 ? `<button type="button" data-l="${i}" aria-label="Левее">‹</button>` : ''}${esc(p ? p.name : k + ' (нет такого)')}<button type="button" data-rm="${i}" aria-label="Убрать">✕</button></span>`; }).join('') || '<span class="muted small">Пусто — полка не покажется.</span>';
  };
  draw();
  $('#season-add').addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    const k = el.value.split(' — ')[0].trim();
    if (products.some((p) => p.sku === k) && !skus.includes(k)) { skus.push(k); draw(); app.dirty = true; }
    el.value = '';
  });
  $('#season').addEventListener('click', (e) => {
    const b = e.target as HTMLElement;
    if (b.dataset.rm) skus.splice(Number(b.dataset.rm), 1);
    else if (b.dataset.l) { const i = Number(b.dataset.l); [skus[i - 1], skus[i]] = [skus[i], skus[i - 1]]; }
    else return;
    draw(); app.dirty = true;
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = (n: string) => $<HTMLInputElement>(`[name=${n}]`, form).value.trim();
    const errs: Record<string, string> = {};
    const min = Number(f('minOrderPost'));
    if (!Number.isInteger(min) || min < 0) errs.minOrderPost = 'Целое число от нуля';
    if (!f('seasonTitle')) errs.seasonTitle = 'Нужен заголовок';
    if (!setErrors(form, errs)) return;
    const next: SettingsDoc = { ...s, minOrderPost: min, springOrdersFrom: f('springOrdersFrom'), season: { title: f('seasonTitle'), skus } };
    app.ws.setJson('content/settings.json', next, 'Настройки магазина');
    app.dirty = false;
    toast('Сохранено в черновик');
    app.refresh();
  });
}
