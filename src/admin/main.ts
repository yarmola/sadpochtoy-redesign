// Админка «Сад почтой»: отдельное SPA на /admin/. Управляет файлами в content/ через ContentStore.
import '@fontsource-variable/onest';
import './admin.css';
import { $, $$, esc, attr, toast, modal } from './ui';
import { Workspace } from './workspace';
import { LocalStore, localAvailable } from './store/local';
import { GitHubStore, DEFAULT_REPO, type RepoRef } from './store/github';
import { PatAuth } from './store/auth';
import type { ContentStore } from './store/types';
import { renderProducts, renderProductEdit } from './views/products';
import { renderSlides } from './views/slides';
import { renderPages } from './views/pages';
import { renderCategories } from './views/categories';
import { renderPublish } from './views/publish';

export interface App {
  ws: Workspace;
  store: ContentStore;
  main: HTMLElement;
  /** Форма с несохранёнными правками: при уходе со страницы спросим. */
  dirty: boolean;
  go(hash: string): void;
  refresh(): void;
}

const MODE_KEY = 'sadpochtoy-admin:mode';
const REPO_KEY = 'sadpochtoy-admin:repo';
const auth = new PatAuth();
const root = $('#app');

const NAV: [string, string, string][] = [
  ['products', 'Товары', '<path d="M12 3 4 7v10l8 4 8-4V7l-8-4Zm0 0v18M4 7l8 4 8-4"/>'],
  ['slides', 'Слайдер', '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M7 11h6"/>'],
  ['pages', 'Разделы', '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"/>'],
  ['categories', 'Категории', '<path d="M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v6H4zM17 15v6M14 18h6"/>'],
  ['publish', 'Публикация', '<path d="M12 16V4m0 0-5 5m5-5 5 5M5 20h14"/>'],
];
const icon = (d: string) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const LOGO = `<span class="logo"><img src="../img/mark.svg" alt="" width="28" height="28"><span><b class="w1">Сад</b><b class="w2">почтой</b></span></span>`;

function repoRef(): RepoRef {
  try { return { ...DEFAULT_REPO, ...JSON.parse(localStorage.getItem(REPO_KEY) || '{}') }; } catch { return DEFAULT_REPO; }
}

async function start() {
  const local = await localAvailable();
  const mode = localStorage.getItem(MODE_KEY);
  if (mode === 'local' && local) return boot(new LocalStore());
  if (mode === 'github' && auth.signedIn()) return boot(new GitHubStore(repoRef(), () => auth.token()));
  renderLogin(local);
}

function renderLogin(local: boolean, error = '') {
  const r = repoRef();
  document.title = 'Вход · Админка · Сад почтой';
  root.innerHTML = `<main class="login">
    <div class="login-card">
      ${LOGO}
      <h1>Админка сайта</h1>
      <p class="muted">Товары, лента на главной, разделы и категории. Изменения копятся как черновик и публикуются одним коммитом — сайт пересобирается за 1–2 минуты.</p>
      ${error ? `<p class="alert err">${esc(error)}</p>` : ''}
      ${local ? `<section class="login-local"><h2>Локальный режим</h2><p class="muted">Запущен <code>npm run dev</code>: правки пишутся прямо в папку <code>content/</code> на этом компьютере.</p>
        <button class="btn" id="go-local">Работать с файлами на диске</button></section>` : ''}
      <form id="gh-form" class="login-gh">
        <h2>Через GitHub</h2>
        <label class="fld"><span class="fl">Репозиторий</span><input name="repo" value="${attr(`${r.owner}/${r.repo}`)}" required pattern="[\\w.-]+/[\\w.-]+" autocomplete="off"></label>
        <label class="fld"><span class="fl">Ветка</span><input name="branch" value="${attr(r.branch)}" required></label>
        <label class="fld"><span class="fl">Токен доступа</span><input name="token" type="password" required autocomplete="off" placeholder="github_pat_…" spellcheck="false"></label>
        <button class="btn">Войти</button>
        <details class="howto"><summary>Как получить токен</summary>
          <ol>
            <li>Откройте <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com → Settings → Fine-grained tokens → Generate new token</a>.</li>
            <li><b>Repository access</b>: Only select repositories → <code>${esc(r.repo)}</code>.</li>
            <li><b>Permissions → Repository</b>: Contents — <i>Read and write</i>. По желанию Actions — <i>Read</i>, чтобы видеть статус деплоя.</li>
            <li>Срок — на ваше усмотрение (например, 90 дней). Скопируйте токен и вставьте сюда.</li>
          </ol>
          <p class="muted">Токен хранится только в этом браузере (localStorage) и уходит только на api.github.com. «Выйти» удаляет его.</p>
        </details>
      </form>
    </div></main>`;
  $('#go-local')?.addEventListener('click', () => { localStorage.setItem(MODE_KEY, 'local'); boot(new LocalStore()); });
  $<HTMLFormElement>('#gh-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    const [owner, repo] = String(f.get('repo')).trim().split('/');
    const ref = { owner, repo, branch: String(f.get('branch')).trim() || 'main' };
    const token = String(f.get('token')).trim();
    const btn = $<HTMLButtonElement>('#gh-form button'); btn.disabled = true; btn.textContent = 'Проверяю…';
    try {
      const s = new GitHubStore(ref, () => token);
      const { canPush } = await s.check();
      if (!canPush) throw new Error('У токена нет права записи в этот репозиторий (Contents: Read and write).');
      auth.signIn(token);
      localStorage.setItem(REPO_KEY, JSON.stringify(ref));
      localStorage.setItem(MODE_KEY, 'github');
      boot(new GitHubStore(ref, () => auth.token()));
    } catch (err: any) {
      renderLogin(local, err.status === 401 ? 'Токен не подошёл: GitHub ответил 401.' : err.status === 404 ? 'Репозиторий не найден или токен к нему не допущен.' : String(err.message || err));
    }
  });
}

async function boot(store: ContentStore) {
  root.innerHTML = `<p class="boot">Загружаю контент…</p>`;
  const ws = new Workspace(store);
  try { await ws.load(); }
  catch (e: any) {
    if (store.kind === 'github') { auth.signOut(); localStorage.removeItem(MODE_KEY); }
    return renderLogin(await localAvailable(), `Не удалось загрузить контент: ${e.message || e}`);
  }
  root.innerHTML = `<div class="shell">
    <aside class="side">
      <a class="side-logo" href="#/products">${LOGO}<span class="tag">админка</span></a>
      <nav class="nav" aria-label="Разделы админки">${NAV.map(([id, t, d]) => `<a href="#/${id}" data-nav="${id}">${icon(d)}<span>${t}</span>${id === 'publish' ? '<b class="badge" hidden></b>' : ''}</a>`).join('')}</nav>
      <div class="side-foot">
        <span class="store ${store.kind}" title="${attr(store.label)}">${esc(store.label)}</span>
        <a href="${attr(store.liveUrl)}" target="_blank" rel="noopener">Открыть сайт ↗</a>
        <button class="linkbtn" id="logout">${store.kind === 'github' ? 'Выйти' : 'Сменить режим'}</button>
      </div>
    </aside>
    <main class="main" id="main" tabindex="-1"></main>
  </div>`;
  const app: App = {
    ws, store, main: $('#main'), dirty: false,
    go: (h) => { location.hash = h; },
    refresh: () => route(),
  };
  const badge = () => {
    const n = ws.pending.size;
    for (const b of $$('.badge')) { b.hidden = !n; b.textContent = String(n); }
  };
  ws.on(badge); badge();
  $('#logout').addEventListener('click', async () => {
    if (ws.pending.size && !(await modal('Выйти?', `<p>Неопубликованные правки (${ws.pending.size}) останутся в этом браузере и вернутся при следующем входе.</p>`, { ok: 'Выйти' }))) return;
    if (store.kind === 'github') auth.signOut();
    localStorage.removeItem(MODE_KEY);
    location.hash = '';
    renderLogin(await localAvailable());
  });

  let current = location.hash;
  async function route() {
    const h = location.hash || '#/products';
    if (app.dirty && h !== current) {
      const ok = await modal('Уйти без сохранения?', '<p>В форме есть несохранённые правки.</p>', { ok: 'Уйти', cancel: 'Остаться', danger: true });
      if (!ok) { history.replaceState(null, '', current); return; }
    }
    app.dirty = false;
    current = h;
    const [, sec = 'products', ...rest] = h.slice(1).split('/');
    for (const a of $$('[data-nav]')) a.toggleAttribute('aria-current', a.dataset.nav === sec);
    app.main.scrollTo?.(0, 0); window.scrollTo(0, 0);
    if (sec === 'products' && rest[0]) renderProductEdit(app, decodeURIComponent(rest[0]));
    else if (sec === 'products') renderProducts(app);
    else if (sec === 'slides') renderSlides(app);
    else if (sec === 'pages') renderPages(app, rest[0]);
    else if (sec === 'categories') renderCategories(app);
    else if (sec === 'publish') renderPublish(app);
    else renderProducts(app);
  }
  window.onhashchange = () => void route();
  window.onbeforeunload = (e) => { if (app.dirty || ws.pending.size) { e.preventDefault(); return ''; } };
  route();
  if (ws.pending.size) toast(`Есть неопубликованные правки: ${ws.pending.size}`, { action: 'Посмотреть', onAction: () => app.go('#/publish') });
}

start().catch((e) => { root.innerHTML = `<p class="boot">Ошибка: ${esc(String(e?.message || e))}</p>`; });
