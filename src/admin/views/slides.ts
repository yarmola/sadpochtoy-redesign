// Слайдер на главной: предпросмотр ленты на любую дату, закрепить/скрыть/переставить/поправить слайды,
// объявления (вручную, с приоритетом и сроками), правила автогенерации.
import type { App } from '../main';
import type { Announcement, CalendarDoc, OverridesDoc, Slide, SlideOverride } from '../../../shared/types';
import { generateSlides, resolveSlides } from '../../../shared/slides';
import { renderStory } from '../../../shared/markup';
import { $, esc, attr, ic, toast, modal, confirmBox, field, input, textarea, select, todayIso, uid, prepareImage, blobToBase64, formData } from '../ui';
import { linkCtx } from './products';

let date = todayIso();
let fileBound = false;
let curApp: App | null = null;
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const human = (iso?: string | null) => { if (!iso) return '—'; const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? ' ' + y : ''}`; };
const SOURCE: Record<string, string> = { story: 'заметка', auto: 'авто', manual: 'объявление' };
const PRIO: [string, string][] = [['high', 'Высокий — в начале ленты'], ['normal', 'Обычный — перед авто-слайдами'], ['low', 'Низкий — в конце']];

type Shown = Slide & { hidden?: boolean; edited?: boolean };

function imgSrc(app: App, image: string): string {
  if (!image) return '';
  if (image.startsWith('sku:')) { const p = app.ws.product(image.slice(4)); return p?.images[0] ? app.ws.imageUrl(p.thumbs?.[0] || p.images[0]) : ''; }
  return app.ws.imageUrl(image);
}
function cleanOverrides(o: OverridesDoc): OverridesDoc {
  const out: OverridesDoc = {};
  for (const [id, v] of Object.entries(o)) {
    const e = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== '')) as SlideOverride;
    if (Object.keys(e).length) out[id] = e;
  }
  return out;
}

export function renderSlides(app: App) {
  document.title = 'Слайдер · Админка';
  const kinds = app.ws.categories().kinds;
  const kindOpts = Object.entries(kinds).map(([k, v]) => [k, v.title] as [string, string]);
  const ctx = linkCtx(app);

  const current = (): { list: Shown[]; generated: Slide[] } => {
    const generated = generateSlides(date, { products: app.ws.products(), stories: app.ws.stories(), calendar: app.ws.calendar() });
    return { generated, list: resolveSlides(date, generated, app.ws.manual(), app.ws.overrides(), { withHidden: true }) };
  };

  app.main.innerHTML = `
    <div class="page-h"><h1>Слайдер на главной</h1></div>
    <p class="muted lead">Лента собирается сама каждый день в 05:00 по Москве: заметки, советы по сезону, сроки, «последние экземпляры», новинки недели.
      Здесь можно закрепить, скрыть, переставить или переписать любой слайд и добавить свои объявления. Правки авто-слайдов сохраняются и в следующие дни.</p>
    <section class="card">
      <div class="sec-h"><h2>Лента на дату</h2>
        <span class="with-btn"><input type="date" id="sl-date" value="${date}" aria-label="Дата предпросмотра"><button class="btn ghost sm" id="sl-today">Сегодня</button></span></div>
      <div class="slides" id="sl-list"></div>
    </section>
    <section class="card">
      <div class="sec-h"><h2>Объявления</h2><button class="btn sm" id="ann-add">＋ Объявление</button></div>
      <div id="ann-list"></div>
    </section>
    <section class="card">
      <div class="sec-h"><h2>Автоматика</h2></div>
      <div id="auto"></div>
    </section>`;

  const drawSlides = () => {
    if (!$('#sl-list')) return;
    const { list } = current();
    const ov = app.ws.overrides();
    $('#sl-list').innerHTML = list.length ? list.map((s, i) => {
      const src = imgSrc(app, s.image);
      const k = kinds[s.kind];
      return `<article class="slide${s.hidden ? ' is-hidden' : ''}${s.pin ? ' is-pin' : ''}" data-id="${attr(s.id)}" data-i="${i}">
        <div class="slide-img">${src ? `<img src="${attr(src)}" alt="" loading="lazy">` : ''}<span class="slide-no">${i + 1}</span></div>
        <div class="slide-body">
          <div class="slide-meta"><span class="chip">${esc(k?.title ?? s.kind)}</span><span class="chip ${s.source === 'manual' ? 'acc' : ''}">${SOURCE[s.source] ?? s.source}</span>
            ${s.pin ? '<span class="chip ok">закреплён</span>' : ''}${s.hidden ? '<span class="chip warn">скрыт</span>' : ''}${s.edited ? '<span class="chip acc">изменён</span>' : ''}</div>
          <h3>${esc(s.title)}</h3>
          <div class="slide-text">${renderStory(s.text, ctx).html}</div>
          <p class="slide-dates muted small">${s.until ? `до ${human(s.until)}` : 'без срока'}${s.event ? ` · событие ${human(s.event)}` : ''}</p>
        </div>
        <div class="slide-act">
          <button class="ibtn" data-a="up" aria-label="Раньше" title="Раньше" ${i === 0 ? 'disabled' : ''}>${ic('left')}</button>
          <button class="ibtn" data-a="down" aria-label="Позже" title="Позже" ${i === list.length - 1 ? 'disabled' : ''}>${ic('right')}</button>
          <button class="ibtn${s.pin ? ' on' : ''}" data-a="pin" aria-pressed="${!!s.pin}" title="Закрепить первым" aria-label="Закрепить первым">${ic('pin')}</button>
          <button class="ibtn${s.hidden ? ' on' : ''}" data-a="hide" aria-pressed="${!!s.hidden}" title="${s.hidden ? 'Показать' : 'Скрыть'}" aria-label="${s.hidden ? 'Показать' : 'Скрыть'}">${ic(s.hidden ? 'eyeOff' : 'eye')}</button>
          <button class="ibtn" data-a="edit" title="Изменить" aria-label="Изменить">${ic('edit')}</button>
          ${ov[s.id] && s.source !== 'manual' ? `<button class="ibtn" data-a="reset" title="Сбросить правки" aria-label="Сбросить правки">${ic('reset')}</button>` : ''}
        </div></article>`;
    }).join('') : '<p class="empty">На эту дату слайдов нет.</p>';
  };

  const drawAnn = () => {
    const today = todayIso();
    const list = app.ws.manual();
    $('#ann-list').innerHTML = list.length ? `<div class="atable">${list.map((a, i) => {
      const st = a.hidden ? ['скрыто', 'warn'] : today < a.start ? ['запланировано', ''] : today > a.end ? ['прошло', 'muted'] : ['показывается', 'ok'];
      return `<div class="arow" data-i="${i}"><div><b>${esc(a.title)}</b><span class="muted small">${human(a.start)} — ${human(a.end)} · ${PRIO.find((p) => p[0] === a.priority)?.[1].split(' —')[0] ?? a.priority}</span></div>
        <span class="chip ${st[1]}">${st[0]}</span>
        <div class="row-act"><button class="ibtn" data-ann="edit" aria-label="Изменить">${ic('edit')}</button><button class="ibtn danger" data-ann="del" aria-label="Удалить">${ic('trash')}</button></div></div>`;
    }).join('')}</div>` : '<p class="muted">Объявлений нет. Добавьте важное — например, перерыв в отправках или распродажу — оно встанет в ленту по приоритету и датам.</p>';
  };

  const drawAuto = () => {
    const c = app.ws.calendar();
    $('#auto').innerHTML = `
      <label class="check"><input type="checkbox" data-auto="lowStock" ${c.auto.lowStock.enabled ? 'checked' : ''}> «Последние экземпляры» — раз в неделю, товары с остатком ≤ ${c.auto.lowStock.max}</label>
      <label class="check"><input type="checkbox" data-auto="newWeek" ${c.auto.newWeek.enabled ? 'checked' : ''}> «Новинки недели» — если о новинках не пишет заметка</label>
      <h3 class="h3">Сроки и события <button class="btn ghost sm" id="ev-add">＋ Событие</button></h3>
      ${c.events.length ? `<div class="atable">${c.events.map((e, i) => `<div class="arow" data-ev="${i}"><div><b>${esc(e.title)}</b><span class="muted small">показ ${human(e.from)} — ${human(e.until)}, событие ${human(e.date)}</span></div><span></span>
        <div class="row-act"><button class="ibtn" data-eva="edit" aria-label="Изменить">${ic('edit')}</button><button class="ibtn danger" data-eva="del" aria-label="Удалить">${ic('trash')}</button></div></div>`).join('')}</div>` : '<p class="muted small">Нет. Сроки (окончание приёма заказов, первая отправка) показываются с обратным отсчётом.</p>'}
      <p class="muted small">Советы по сезону: ${c.tips.length} шт., каждый в своём окне дат (январь — снег на хвойных и т. п.).</p>
      <details class="raw"><summary>Календарь целиком (JSON, для опытных)</summary>
        <textarea id="cal-raw" rows="16" spellcheck="false">${esc(JSON.stringify(c, null, 2))}</textarea>
        <button class="btn sm" id="cal-save">Сохранить календарь</button></details>`;
  };

  // Диалог может закрыться уже после ухода со страницы — тогда рисовать некуда.
  const root = app.main.firstElementChild;
  const alive = () => !!root && app.main.contains(root) && !!$('#sl-list');
  const redraw = () => { if (!alive()) return; drawSlides(); drawAnn(); drawAuto(); };
  redraw();

  $('#sl-date').addEventListener('change', (e) => { date = (e.target as HTMLInputElement).value || todayIso(); drawSlides(); });
  $('#sl-today').addEventListener('click', () => { date = todayIso(); $<HTMLInputElement>('#sl-date').value = date; drawSlides(); });

  // --- действия со слайдами ---
  $('#sl-list').addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    if (!b) return;
    const card = b.closest<HTMLElement>('.slide')!;
    const id = card.dataset.id!;
    const { list, generated } = current();
    const s = list.find((x) => x.id === id)!;
    const ov = app.ws.overrides();
    const o: SlideOverride = { ...(ov[id] || {}) };
    const a = b.dataset.a;
    if (a === 'up' || a === 'down') {
      const i = Number(card.dataset.i), j = a === 'up' ? i - 1 : i + 1;
      const order = list.map((x) => x.id);
      [order[i], order[j]] = [order[j], order[i]];
      // Закреплённые всегда первыми — перестановка между закреплённым и обычным меняет и закрепление.
      if (!!list[i].pin !== !!list[j].pin) { toast('Закреплённые слайды всегда идут первыми — снимите закрепление', { kind: 'err' }); return; }
      order.forEach((sid, k) => { ov[sid] = { ...(ov[sid] || {}), rank: (k + 1) * 10 }; });
      app.ws.saveOverrides(cleanOverrides(ov), 'Слайдер: порядок');
    } else if (a === 'pin' || a === 'hide') {
      const key = a === 'pin' ? 'pin' : 'hidden';
      if (s.source === 'manual') {
        const anns = app.ws.manual().map((x) => x.id === id ? { ...x, [key]: !s[key as 'pin'] } : x);
        app.ws.saveManual(anns, `Объявление «${s.title}»: ${a === 'pin' ? 'закрепление' : 'видимость'}`);
      } else {
        const base = generated.find((g) => g.id === id);
        const want = !s[key as 'pin'];
        // Закрепление может прийти из самой заметки (pin: true) — тогда снятие хранится как pin: false.
        if (key === 'pin') o.pin = !!base?.pin === want ? undefined : want;
        else o.hidden = want ? true : undefined;
        ov[id] = o;
        app.ws.saveOverrides(cleanOverrides(ov), `Слайд «${s.title}»: ${a === 'pin' ? 'закрепление' : 'видимость'}`);
      }
    } else if (a === 'reset') {
      if (!(await confirmBox('Сбросить правки?', `Слайд «${s.title}» вернётся к автоматическому виду.`, 'Сбросить', false))) return;
      delete ov[id];
      app.ws.saveOverrides(cleanOverrides(ov), `Слайд «${s.title}»: правки сброшены`);
    } else if (a === 'edit') {
      if (s.source === 'manual') return editAnnouncement(app.ws.manual().findIndex((x) => x.id === id));
      const base = generated.find((g) => g.id === id)!;
      const d = await modal('Изменить слайд', `
        <p class="muted small">Автоматический слайд (${SOURCE[s.source]}). Изменённые поля сохраняются отдельно и применяются, пока слайд в ленте.</p>
        ${field('Заголовок', input('title', s.title, 'required'))}
        ${field('Текст', textarea('text', s.text, 8), 'Абзацы — через пустую строку. Ссылки: <code>[[sku:2679|товар]]</code>, <code>[[cat:new|раздел]]</code>.')}
        ${field('Картинка', input('image', s.image, 'placeholder="sku:2679 или img/…"'))}
        ${field('Ссылка заголовка', input('link', s.link ?? '', 'placeholder="sku:2679, cat:new или https://…"'))}
        ${field('Тип', select('kind', s.kind, kindOpts))}`, { ok: 'Сохранить', wide: true });
      if (!d) return;
      const f = formData(d);
      if (!f.title.trim()) { toast('Заголовок не может быть пустым', { kind: 'err' }); return; }
      for (const k of ['title', 'text', 'image', 'link', 'kind'] as const) {
        const val = k === 'text' ? f[k].replace(/\s+$/, '') : f[k].trim();
        (o as any)[k] = val === ((base as any)[k] ?? '') ? undefined : val;
      }
      ov[id] = o;
      app.ws.saveOverrides(cleanOverrides(ov), `Слайд «${f.title}»: текст`);
      toast('Слайд изменён');
    }
    drawSlides();
  });

  // --- объявления ---
  const editAnnouncement = async (idx: number, draft?: Announcement): Promise<void> => {
    const list = app.ws.manual();
    const a: Announcement = draft ? { ...draft } : idx >= 0 ? { ...list[idx] } : { id: uid('ann'), kind: 'news', title: '', text: '', image: '', link: '', priority: 'high', start: todayIso(), end: todayIso(), pin: false, hidden: false };
    const d = await modal(idx >= 0 ? 'Объявление' : 'Новое объявление', `
      <div class="form-errors"></div>
      ${field('Заголовок *', input('title', a.title, 'required maxlength="120"'))}
      ${field('Текст *', textarea('text', a.text, 6), 'Абзацы — через пустую строку. <code>**жирный**</code>, <code>[[sku:2679|товар]]</code>, <code>[[cat:new|раздел]]</code>, <code>[текст](https://…)</code>.')}
      <div class="grid2">
        ${field('Показывать с *', input('start', a.start, 'type="date" required'))}
        ${field('по *', input('end', a.end, 'type="date" required'))}
        ${field('Приоритет', select('priority', a.priority, PRIO))}
        ${field('Тип', select('kind', a.kind, kindOpts))}
      </div>
      ${field('Картинка', `<span class="with-btn">${input('image', a.image, 'placeholder="sku:2679, img/… или загрузите"')}<label class="btn ghost sm">Загрузить<input type="file" accept="image/*" hidden id="ann-file"></label></span>`)}
      ${field('Ссылка', input('link', a.link ?? '', 'placeholder="sku:2679, cat:new или https://…"'))}
      <label class="check"><input type="checkbox" name="pin" value="1" ${a.pin ? 'checked' : ''}> Закрепить первым</label>
      <label class="check"><input type="checkbox" name="hidden" value="1" ${a.hidden ? 'checked' : ''}> Скрыть (черновик)</label>`, { ok: 'Сохранить', wide: true });
    if (!d) return;
    const f = formData(d);
    const next: Announcement = { ...a, title: f.title.trim(), text: f.text.replace(/\s+$/, ''), start: f.start, end: f.end, priority: f.priority as Announcement['priority'], kind: f.kind,
      image: f.image.trim(), link: f.link.trim() || undefined, pin: !!f.pin, hidden: !!f.hidden };
    const errs: string[] = [];
    if (!next.title) errs.push('нет заголовка');
    if (!next.text.trim()) errs.push('нет текста');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next.start) || !/^\d{4}-\d{2}-\d{2}$/.test(next.end)) errs.push('укажите даты');
    else if (next.end < next.start) errs.push('дата окончания раньше начала');
    if (next.link && !/^(sku:[\w-]+|cat:[\w-]+|https?:\/\/\S+)$/.test(next.link)) errs.push('ссылка: sku:…, cat:… или https://…');
    if (errs.length) { toast('Не сохранено: ' + errs.join(', '), { kind: 'err', ms: 6000 }); return editAnnouncement(idx, next); }
    const all = [...list];
    if (idx >= 0) all[idx] = next; else all.push(next);
    app.ws.saveManual(all, `Объявление «${next.title}»`);
    toast(idx >= 0 ? 'Объявление сохранено' : 'Объявление добавлено');
    if (next.start > date || next.end < date) toast(`Оно показывается ${human(next.start)} — ${human(next.end)}; выберите эту дату, чтобы увидеть в ленте`, { ms: 6000 });
    redraw();
  };
  $('#ann-add').addEventListener('click', () => void editAnnouncement(-1));
  $('#ann-list').addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ann]');
    if (!b) return;
    const i = Number(b.closest<HTMLElement>('[data-i]')!.dataset.i);
    const list = app.ws.manual();
    if (b.dataset.ann === 'edit') return editAnnouncement(i);
    if (!(await confirmBox('Удалить объявление?', `«${list[i].title}» исчезнет из ленты.`))) return;
    const removed = list[i];
    app.ws.saveManual(list.filter((_, k) => k !== i), `Удалено объявление «${removed.title}»`);
    toast('Объявление удалено', { action: 'Отменить', onAction: () => { const l = app.ws.manual(); l.splice(i, 0, removed); app.ws.saveManual(l, `Объявление «${removed.title}»`); redraw(); } });
    redraw();
  });
  // загрузка картинки объявления
  curApp = app;
  if (!fileBound) { fileBound = true; document.addEventListener('change', async (e) => {
    const app = curApp!;
    const el = e.target as HTMLInputElement;
    if (el.id !== 'ann-file' || !el.files?.[0]) return;
    try {
      const { full } = await prepareImage(el.files[0]);
      const name = `img/slides/${Date.now().toString(36)}.jpg`;
      app.ws.addBinary(`public/${name}`, await blobToBase64(full), 'image/jpeg', full, `Картинка объявления`);
      (el.closest('.fld')!.querySelector('[name=image]') as HTMLInputElement).value = name;
      toast('Картинка загружена в черновик');
    } catch (err: any) { toast(err.message, { kind: 'err' }); }
  }); }

  // --- автоматика ---
  $('#auto').addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.dataset.auto) return;
    const c = app.ws.calendar();
    c.auto[el.dataset.auto as 'lowStock' | 'newWeek'].enabled = el.checked;
    app.ws.setJson('content/slides/calendar.json', c, 'Календарь ленты: правила');
    drawSlides();
  });
  $('#auto').addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const c = app.ws.calendar();
    if (t.id === 'cal-save') {
      let next: CalendarDoc;
      try { next = JSON.parse($<HTMLTextAreaElement>('#cal-raw').value); } catch (err: any) { toast('Ошибка в JSON: ' + err.message, { kind: 'err', ms: 6000 }); return; }
      if (!Array.isArray(next.tips) || !Array.isArray(next.events) || !next.auto) { toast('Нужны поля tips, events и auto', { kind: 'err' }); return; }
      app.ws.setJson('content/slides/calendar.json', next, 'Календарь ленты');
      toast('Календарь сохранён'); redraw(); return;
    }
    const evBtn = t.closest<HTMLElement>('[data-eva]');
    if (t.id !== 'ev-add' && !evBtn) return;
    const i = evBtn ? Number(evBtn.closest<HTMLElement>('[data-ev]')!.dataset.ev) : -1;
    if (evBtn?.dataset.eva === 'del') {
      if (!(await confirmBox('Удалить событие?', `«${c.events[i].title}»`))) return;
      c.events.splice(i, 1);
      app.ws.setJson('content/slides/calendar.json', c, 'Календарь ленты: событие удалено');
      redraw(); return;
    }
    const ev = i >= 0 ? c.events[i] : { id: uid('ev'), kind: 'event', title: '', text: '', date: todayIso(), from: todayIso(), until: todayIso() };
    const d = await modal(i >= 0 ? 'Событие' : 'Новое событие', `
      ${field('Заголовок *', input('title', ev.title, 'required'))}
      ${field('Текст *', textarea('text', ev.text, 5), 'Можно подставить товары: <code>{{products:tag=Хвойное:3}}</code>, <code>{{products:coll=new:3}}</code>.')}
      <div class="grid2">${field('Дата события *', input('date', ev.date, 'type="date" required'))}${field('Тип', select('kind', ev.kind ?? 'event', kindOpts))}
      ${field('Показывать с *', input('from', ev.from, 'type="date" required'))}${field('по *', input('until', ev.until, 'type="date" required'))}</div>`, { ok: 'Сохранить', wide: true });
    if (!d) return;
    const f = formData(d);
    if (!f.title.trim() || !f.text.trim() || !f.from || !f.until || !f.date || f.until < f.from) { toast('Заполните заголовок, текст и даты (окончание не раньше начала)', { kind: 'err', ms: 6000 }); return; }
    const next = { ...ev, title: f.title.trim(), text: f.text.trim(), date: f.date, from: f.from, until: f.until, kind: f.kind };
    if (i >= 0) c.events[i] = next; else c.events.push(next);
    app.ws.setJson('content/slides/calendar.json', c, `Событие «${next.title}»`);
    toast('Событие сохранено'); redraw();
  });
}
