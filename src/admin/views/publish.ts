// Публикация: список неопубликованных правок, проверка, один коммит с сообщением, статус деплоя.
import type { App } from '../main';
import { ConflictError, type DeployRun } from '../store/types';
import { $, esc, attr, toast, confirmBox } from '../ui';

const GROUPS: [string, (p: string) => boolean][] = [
  ['Товары', (p) => p.startsWith('content/products/')],
  ['Слайдер', (p) => p.startsWith('content/slides/') || p.startsWith('content/stories/')],
  ['Разделы и настройки', (p) => p.startsWith('content/pages/') || p === 'content/settings.json'],
  ['Категории', (p) => p === 'content/categories.json'],
  ['Фото и картинки', (p) => p.startsWith('public/')],
  ['Прочее', () => true],
];
let pollTimer = 0;
type Last = { sha?: string; url?: string; note?: string; at: number };
// Результат последней публикации переживает перезагрузку вкладки.
let lastCommit: Last | null = (() => { try { return JSON.parse(sessionStorage.getItem('sadpochtoy-admin:last') || 'null'); } catch { return null; } })();

/** Картинки из черновика, на которые ничего не ссылается (загрузили и передумали) — не публикуем. */
function orphans(app: App): string[] {
  const refs = new Set<string>();
  const add = (s?: string) => { if (s && !s.startsWith('sku:')) refs.add('public/' + s.replace(/^public\//, '')); };
  for (const p of app.ws.pendingProducts()) { p.images.forEach(add); p.thumbs?.forEach(add); }
  for (const a of app.ws.manual()) add(a.image);
  for (const o of Object.values(app.ws.overrides())) add(o.image);
  for (const s of app.ws.stories()) add(s.image);
  for (const e of app.ws.calendar().events) add(e.image);
  return [...app.ws.pending].filter(([p, v]) => p.startsWith('public/img/') && v.base64 != null && !refs.has(p)).map(([p]) => p);
}

function checks(app: App): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  const cats = app.ws.categories().categories;
  const slugs = new Set(cats.map((c) => c.slug));
  const products = app.ws.products();
  const skus = new Set(products.map((p) => p.sku));
  for (const [path, v] of app.ws.pending) {
    if (v.text != null && path.endsWith('.json')) { try { JSON.parse(v.text); } catch { errors.push(`${path}: испорченный JSON`); } }
  }
  // «Берут вместе» есть только в полном документе — проверяем те товары, что правились в этом черновике.
  for (const p of app.ws.pendingProducts()) for (const r of p.related ?? []) if (!skus.has(r)) warnings.push(`Товар ${p.sku}: в «берут вместе» удалённый артикул ${r}`);
  for (const p of products) {
    if (!cats.some((c) => c.slug === p.group && c.type === 'group')) errors.push(`Товар ${p.sku}: нет раздела «${p.group}»`);
    for (const c of p.collections) if (!slugs.has(c)) warnings.push(`Товар ${p.sku}: подборки «${c}» нет — на сайте не покажется`);
    if (!p.images.length && p.published !== false && app.ws.pending.has(`content/products/${p.sku}.json`)) warnings.push(`Товар ${p.sku} «${p.name}» без фото`);
  }
  const texts = [...app.ws.manual().map((a) => [a.title, a.text] as const), ...Object.entries(app.ws.overrides()).filter(([, o]) => o.text).map(([id, o]) => [id, o.text!] as const)];
  for (const [t, text] of texts) for (const m of text.matchAll(/\[\[(sku|cat):([\w-]+)\|/g)) {
    if (m[1] === 'sku' ? !skus.has(m[2]) : !slugs.has(m[2])) warnings.push(`«${t}»: ссылка на несуществующий ${m[1] === 'sku' ? 'товар' : 'раздел'} ${m[2]}`);
  }
  for (const k of app.ws.settings().season.skus) if (!skus.has(k)) warnings.push(`Полка сезона: товара ${k} нет`);
  return { errors, warnings: [...new Set(warnings)] };
}

function summary(app: App): string {
  const parts: string[] = [];
  const prods = [...app.ws.pending.keys()].filter((p) => p.startsWith('content/products/'));
  if (prods.length) parts.push(prods.length === 1 ? (app.ws.pending.get(prods[0])!.label ?? 'товар') : `товары (${prods.length})`);
  for (const [name, test] of GROUPS.slice(1, 4)) if ([...app.ws.pending.keys()].some(test)) parts.push(name.toLowerCase());
  return 'Админка: ' + (parts.join(', ') || 'правки');
}

const status = (r: DeployRun) => r.status !== 'completed' ? ['идёт', 'acc'] : r.conclusion === 'success' ? ['готово', 'ok'] : [r.conclusion ?? '—', 'warn'];
const timeFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function renderPublish(app: App) {
  document.title = 'Публикация · Админка';
  clearTimeout(pollTimer);
  const pend = [...app.ws.pending];
  const orph = new Set(orphans(app));
  const { errors, warnings } = checks(app);
  const kindOf = (p: string, v: { delete?: boolean }) => v.delete ? ['удалён', 'warn'] : app.ws.base.has(p) ? ['изменён', 'acc'] : ['новый', 'ok'];
  const isGh = app.store.kind === 'github';

  app.main.innerHTML = `<div id="pub">
    <div class="page-h"><h1>Публикация</h1><button class="btn ghost sm" id="reload">Обновить данные</button></div>
    ${lastCommit && Date.now() - lastCommit.at < 15 * 60e3 ? `<p class="alert ok">Опубликовано${lastCommit.url ? ` — <a href="${attr(lastCommit.url)}" target="_blank" rel="noopener">коммит ${esc(lastCommit.sha!.slice(0, 7))}</a>` : ''}. ${isGh ? 'Сайт пересоберётся за 1–2 минуты.' : esc(lastCommit.note ?? '')}</p>` : ''}
    <section class="card">
      <div class="sec-h"><h2>Неопубликованные правки</h2>${pend.length ? '<button class="btn ghost sm danger" id="discard-all">Отменить все</button>' : ''}</div>
      ${pend.length ? GROUPS.map(([name, test]) => {
        const items = pend.filter(([p]) => test(p) && !GROUPS.slice(0, GROUPS.findIndex(([n]) => n === name)).some(([, t]) => t(p)));
        if (!items.length) return '';
        return `<h3 class="h3">${name}</h3><div class="atable">${items.map(([p, v]) => {
          const [k, cls] = kindOf(p, v);
          return `<div class="arow${orph.has(p) ? ' faded' : ''}"><div><b>${esc(v.label ?? p.split('/').pop()!)}</b><span class="muted small mono">${esc(p)}${orph.has(p) ? ' · не используется, не будет опубликовано' : ''}</span></div>
            <span class="chip ${cls}">${k}</span><div class="row-act"><button class="btn ghost sm" data-discard="${attr(p)}">Отменить</button></div></div>`;
        }).join('')}</div>`;
      }).join('') : '<p class="muted">Всё опубликовано. Правки из других разделов появятся здесь.</p>'}
    </section>
    ${pend.length ? `<section class="card">
      <h2>Опубликовать</h2>
      ${errors.length ? `<div class="alert err"><b>Нельзя опубликовать:</b><ul>${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
      ${warnings.length ? `<details class="alert warn"><summary>Предупреждения: ${warnings.length}</summary><ul>${warnings.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></details>` : ''}
      <label class="fld"><span class="fl">Описание изменений</span><input id="msg" value="${attr(summary(app))}" maxlength="200"></label>
      <div class="actbar static"><button class="btn" id="publish" ${errors.length ? 'disabled' : ''}>${isGh ? 'Опубликовать на сайт' : 'Записать на диск'}</button>
      <span class="muted small">${isGh ? 'Один коммит в репозиторий → GitHub Actions пересоберёт сайт (1–2 мин).' : 'Файлы запишутся в content/ и public/img/, dev-сервер обновит сайт. В git — вручную.'}</span></div>
    </section>` : ''}
    <section class="card">
      <div class="sec-h"><h2>Сайт</h2><a class="btn ghost sm" href="${attr(app.store.liveUrl)}" target="_blank" rel="noopener">Открыть сайт ↗</a></div>
      <div id="deploys">${isGh ? '<p class="muted">Загружаю статус деплоя…</p>' : '<p class="muted">Локальный режим: деплой не запускается. Опубликовать на GitHub Pages — <code>git commit</code> и <code>git push</code>, либо войти в админку через GitHub.</p>'}</div>
      <p class="muted small">Данные загружены ${timeFmt.format(app.ws.loadedAt)}${app.ws.head ? `, версия ${esc(app.ws.head.slice(0, 7))}` : ''}.</p>
    </section></div>`;

  $('#reload').addEventListener('click', async () => {
    try { await app.ws.load(); toast('Данные обновлены'); app.refresh(); } catch (e: any) { toast(e.message, { kind: 'err' }); }
  });
  $('#pub').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-discard]');
    if (!b) return;
    app.ws.discard(b.dataset.discard); app.refresh();
  });
  $('#discard-all')?.addEventListener('click', async () => {
    if (!(await confirmBox('Отменить все правки?', `Будут потеряны неопубликованные изменения: ${pend.length}.`, 'Отменить все'))) return;
    app.ws.discard(); app.refresh();
  });
  $('#publish')?.addEventListener('click', async () => {
    const btn = $<HTMLButtonElement>('#publish');
    btn.disabled = true; btn.textContent = 'Публикую…';
    try {
      // Пересчитываем в момент публикации: черновик мог измениться после отрисовки страницы.
      for (const p of orphans(app)) app.ws.pending.delete(p);
      const r = await app.ws.publish($<HTMLInputElement>('#msg').value.trim() || summary(app));
      lastCommit = { ...r, at: Date.now() };
      sessionStorage.setItem('sadpochtoy-admin:last', JSON.stringify(lastCommit));
      toast(isGh ? 'Опубликовано — сайт пересобирается' : 'Записано на диск');
      app.refresh();
    } catch (err: any) {
      btn.disabled = false; btn.textContent = isGh ? 'Опубликовать на сайт' : 'Записать на диск';
      if (err instanceof ConflictError) toast(`Кто-то изменил эти файлы после загрузки: ${err.paths.join(', ')}. Нажмите «Обновить данные» — ваши правки останутся черновиком, проверьте их и опубликуйте снова.`, { kind: 'err', ms: 15000 });
      else toast('Не удалось: ' + (err.message || err), { kind: 'err', ms: 10000 });
    }
  });

  if (isGh && app.store.deploys) {
    const draw = async () => {
      if (!document.body.contains($('#deploys'))) return;
      const runs = await app.store.deploys!();
      const box = $('#deploys');
      if (!box) return;
      if (!runs) { box.innerHTML = `<p class="muted">Статус деплоя недоступен: токену нужно право Actions — Read. <a href="https://github.com/${attr(app.store.label.split(' · ')[1])}/actions" target="_blank" rel="noopener">Открыть Actions ↗</a></p>`; return; }
      box.innerHTML = `<div class="atable">${runs.map((r) => { const [t, c] = status(r); return `<div class="arow"><div><a href="${attr(r.url)}" target="_blank" rel="noopener"><b>${esc(r.title)}</b></a><span class="muted small">${timeFmt.format(new Date(r.created))} · ${esc(r.sha.slice(0, 7))}</span></div><span class="chip ${c}">${esc(t)}</span><span></span></div>`; }).join('')}</div>`;
      // Ждём, пока сборка только что опубликованного коммита появится и закончится (до 10 минут).
      const fresh = lastCommit?.sha && Date.now() - lastCommit.at < 10 * 60e3;
      const mine = fresh ? runs.find((r) => r.sha === lastCommit!.sha) : undefined;
      if (fresh && !mine) box.insertAdjacentHTML('afterbegin', '<p class="muted small">Сборка нового коммита скоро появится…</p>');
      if (runs.some((r) => r.status !== 'completed') || (fresh && (!mine || mine.status !== 'completed'))) pollTimer = window.setTimeout(draw, 8000);
    };
    void draw();
  }
}
