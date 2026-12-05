// Рабочая копия контента в браузере: загруженное из хранилища + неопубликованные правки.
// Правки сохраняются в IndexedDB (переживают перезагрузку), публикуются одним коммитом.
import type { Change, ContentStore, StoredFile } from './store/types';
import { parseFront, stringifyFront } from '../../shared/frontmatter';
import { productJson, jsonText } from '../../shared/serialize';
import { INDEX_PATH, indexJson, parseIndex, productRow, type ProductRow } from '../../shared/index-rows';
import type { Announcement, CalendarDoc, CategoriesDoc, OverridesDoc, ProductDoc, SettingsDoc, Slide, StoryDoc } from '../../shared/types';

export interface Pending { text?: string; base64?: string; mime?: string; delete?: boolean; label?: string }
interface Deleted { label: string; entries: { path: string; prev: Pending | undefined }[] }

// --- IndexedDB: одна таблица «pending» по ключу хранилища ---
const DB = 'sadpochtoy-admin';
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await idb();
  return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
async function kvSet(key: string, val: unknown) {
  const db = await idb();
  return new Promise<void>((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(val, key); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}

export class Workspace {
  base = new Map<string, StoredFile>();
  /** Список товаров: лёгкие записи из content/index/products.json. Полный товар читается по требованию (loadProduct). */
  private rows = new Map<string, ProductRow>();
  private docs = new Map<string, { doc: ProductDoc; text: string }>();
  /** Индекс в репозитории отстал от файлов товаров (правили руками) — исправим при ближайшей публикации. */
  private indexStale = false;
  indexNote = '';
  pending = new Map<string, Pending>();
  head = '';
  loadedAt = 0;
  lastDeleted: Deleted | null = null;
  private urls = new Map<string, string>();
  private listeners = new Set<() => void>();
  constructor(public store: ContentStore) {}

  get key() { return `pending:${this.store.kind}:${this.store.label}`; }
  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { for (const f of this.listeners) f(); void kvSet(this.key, [...this.pending]).catch(() => {}); }

  async load() {
    // Товаров 750 — не читаем их все: тексты берём только для небольших папок, у товаров — лишь список файлов и индекс.
    const [root, slides, pages, stories, index, tree] = await Promise.all([
      this.store.list('content', { depth: 1 }), this.store.list('content/slides'), this.store.list('content/pages'),
      this.store.list('content/stories'), this.store.list('content/index'), this.store.list('content/products', { text: false, depth: 1 }),
    ]);
    const head = root.head;
    this.base = new Map([...root.files, ...slides.files, ...pages.files, ...stories.files, ...index.files, ...tree.files].map((f) => [f.path, f]));
    await this.loadRows(tree.files);
    this.docs.clear();
    this.loadedAt = Date.now();
    const saved = await kvGet<[string, Pending][]>(this.key).catch(() => undefined);
    if (saved && !this.pending.size) this.pending = new Map(saved);
    // Правки, совпавшие с тем, что уже лежит в хранилище, больше не нужны.
    for (const [p, v] of this.pending) if (v.text != null && this.base.get(p)?.text === v.text) this.pending.delete(p);
    this.emit();
  }

  /** Строки списка: из индекса; чего в нём нет — дочитываем из файлов, лишнее выбрасываем. */
  private async loadRows(tree: StoredFile[]) {
    const fromIndex = new Map(parseIndex(this.base.get(INDEX_PATH)?.text).map((r) => [r.sku, r]));
    const skuOf = (path: string) => path.split('/').pop()!.replace(/\.json$/, '');
    const onDisk = tree.filter((f) => f.path.endsWith('.json')).map((f) => skuOf(f.path));
    this.rows = new Map(onDisk.filter((k) => fromIndex.has(k)).map((k) => [k, fromIndex.get(k)!]));
    const missing = onDisk.filter((k) => !fromIndex.has(k));
    if (missing.length) {
      for (const f of await this.store.getMany(missing.map((k) => `content/products/${k}.json`))) {
        try { this.rows.set(skuOf(f.path), productRow(JSON.parse(f.text ?? '') as ProductDoc)); } catch { /* битый файл — покажет проверка публикации */ }
      }
    }
    this.indexStale = missing.length > 0 || fromIndex.size !== this.rows.size;
    this.indexNote = this.indexStale ? `Индекс товаров обновится при ближайшей публикации (дочитано: ${missing.length}).` : '';
  }

  // --- чтение ---
  text(path: string): string | undefined {
    const p = this.pending.get(path);
    if (p) return p.delete ? undefined : p.text;
    return this.base.get(path)?.text;
  }
  exists(path: string) { const p = this.pending.get(path); return p ? !p.delete : this.base.has(path); }
  paths(prefix: string): string[] {
    const s = new Set<string>();
    for (const p of this.base.keys()) if (p.startsWith(prefix)) s.add(p);
    for (const [p, v] of this.pending) if (p.startsWith(prefix)) v.delete ? s.delete(p) : s.add(p);
    return [...s].sort();
  }
  json<T>(path: string, fallback: T): T {
    const t = this.text(path);
    if (t == null) return fallback;
    try { return JSON.parse(t) as T; } catch { return fallback; }
  }

  // --- запись ---
  setText(path: string, text: string, label?: string) {
    const was = this.base.get(path)?.text ?? this.docs.get(path.split('/').pop()!.replace(/\.json$/, ''))?.text;
    if (path.startsWith('content/products/') ? was === text : this.base.get(path)?.text === text) this.pending.delete(path);
    else this.pending.set(path, { text, label });
    this.emit();
  }
  setJson(path: string, data: unknown, label?: string) { this.setText(path, jsonText(data), label); }
  addBinary(path: string, base64: string, mime: string, blob: Blob, label?: string) {
    this.pending.set(path, { base64, mime, label });
    this.urls.set(path, URL.createObjectURL(blob));
    this.emit();
  }
  remove(paths: string[], label: string) {
    this.lastDeleted = { label, entries: paths.map((path) => ({ path, prev: this.pending.get(path) })) };
    for (const path of paths) {
      if (this.base.has(path)) this.pending.set(path, { delete: true, label });
      else this.pending.delete(path);
    }
    this.emit();
  }
  undoDelete(): string | null {
    const d = this.lastDeleted;
    if (!d) return null;
    for (const { path, prev } of d.entries) prev ? this.pending.set(path, prev) : this.pending.delete(path);
    this.lastDeleted = null;
    this.emit();
    return d.label;
  }
  discard(path?: string) {
    if (path) this.pending.delete(path); else this.pending.clear();
    this.lastDeleted = null;
    this.emit();
  }

  /** URL картинки для <img>: несохранённая — blob:, сохранённая — с сайта. Пути в товарах — от корня сайта (img/p/…). */
  imageUrl(sitePath: string): string {
    if (!sitePath) return '';
    if (/^(https?:|blob:|data:)/.test(sitePath)) return sitePath;
    const repoPath = 'public/' + sitePath;
    const p = this.pending.get(repoPath);
    if (p?.base64) {
      if (!this.urls.has(repoPath)) this.urls.set(repoPath, `data:${p.mime || 'image/jpeg'};base64,${p.base64}`);
      return this.urls.get(repoPath)!;
    }
    return this.store.imageUrl(sitePath);
  }

  // --- публикация ---
  /** Индекс товаров едет в том же коммите, что и правки товаров. */
  private indexChange(): Change | null {
    if (!this.indexStale && ![...this.pending.keys()].some((p) => p.startsWith('content/products/'))) return null;
    const text = indexJson(this.products());
    return this.base.get(INDEX_PATH)?.text === text ? null : { path: INDEX_PATH, text };
  }
  changes(): Change[] {
    const list = [...this.pending].map(([path, v]) => v.delete ? { path, delete: true } : v.base64 != null ? { path, base64: v.base64 } : { path, text: v.text ?? '' });
    const idx = this.indexChange();
    return idx ? [...list, idx] : list;
  }
  baseShas(): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    for (const [path, v] of this.pending) if (path.startsWith('content/') || v.delete) out[path] = this.base.get(path)?.sha ?? null;
    if (this.indexChange()) out[INDEX_PATH] = this.base.get(INDEX_PATH)?.sha ?? null;
    return out;
  }
  async publish(message: string) {
    const r = await this.store.commit(this.changes(), message, this.baseShas());
    this.pending.clear();
    this.lastDeleted = null;
    await kvSet(this.key, []);
    await this.load();
    return r;
  }

  // --- типизированный доступ к content/ ---
  /** Список для таблиц, проверок и предпросмотра ленты: лёгкие записи (без описания и всех фото), правки поверх индекса. */
  products(): ProductRow[] {
    const m = new Map(this.rows);
    for (const [path, v] of this.pending) {
      if (!path.startsWith('content/products/') || !path.endsWith('.json')) continue;
      const sku = path.split('/').pop()!.replace(/\.json$/, '');
      if (v.delete) { m.delete(sku); continue; }
      try { m.set(sku, productRow(JSON.parse(v.text ?? '') as ProductDoc)); } catch { /* испорченный JSON — покажет проверка публикации */ }
    }
    return [...m.values()].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || Number(b.sku) - Number(a.sku) || a.sku.localeCompare(b.sku));
  }
  /** Полные документы товаров с неопубликованными правками (описания, все фото, связи). */
  pendingProducts(): ProductDoc[] {
    return [...this.pending].filter(([p, v]) => p.startsWith('content/products/') && !v.delete && v.text != null)
      .map(([, v]) => { try { return JSON.parse(v.text!) as ProductDoc; } catch { return null; } }).filter((x): x is ProductDoc => !!x);
  }
  /** Полный товар: правка из черновика или файл из хранилища (читается один раз). Копия — менять можно. */
  async loadProduct(sku: string): Promise<ProductDoc | null> {
    const path = `content/products/${sku}.json`;
    const pend = this.pending.get(path);
    if (pend) return pend.delete || pend.text == null ? null : JSON.parse(pend.text);
    if (!this.docs.has(sku)) {
      const f = await this.store.get(path);
      if (!f?.text) return null;
      this.docs.set(sku, { doc: JSON.parse(f.text), text: f.text });
      if (f.sha && this.base.has(path)) this.base.set(path, { ...this.base.get(path)!, sha: f.sha });
    }
    return structuredClone(this.docs.get(sku)!.doc);
  }
  /** Синхронно: только если товар уже загружен или правился. */
  product(sku: string): ProductDoc | null {
    const pend = this.pending.get(`content/products/${sku}.json`);
    if (pend) return pend.delete || pend.text == null ? null : JSON.parse(pend.text);
    const d = this.docs.get(sku);
    return d ? structuredClone(d.doc) : null;
  }
  saveProduct(p: ProductDoc, label?: string) { this.setText(`content/products/${p.sku}.json`, productJson(p), label ?? `Товар ${p.sku}: ${p.name}`); }
  categories() { return this.json<CategoriesDoc>('content/categories.json', { categories: [], tags: [], kinds: {} }); }
  settings() { return this.json<SettingsDoc>('content/settings.json', { minOrderPost: 0, springOrdersFrom: '', season: { title: '', skus: [] } }); }
  calendar() { return this.json<CalendarDoc>('content/slides/calendar.json', { tips: [], events: [], auto: { lowStock: { enabled: false, max: 2, count: 4, title: '', text: '' }, newWeek: { enabled: false, count: 4, title: '', text: '' } } }); }
  manual() { return this.json<{ announcements: Announcement[] }>('content/slides/manual.json', { announcements: [] }).announcements; }
  saveManual(a: Announcement[], label: string) { this.setJson('content/slides/manual.json', { announcements: a }, label); }
  overrides() { return this.json<OverridesDoc>('content/slides/overrides.json', {}); }
  saveOverrides(o: OverridesDoc, label: string) { this.setJson('content/slides/overrides.json', o, label); }
  page(slug: string) { const t = this.text(`content/pages/${slug}.md`); return t == null ? null : parseFront<Record<string, any>>(t); }
  savePage(slug: string, meta: Record<string, unknown>, body: string, label: string) { this.setText(`content/pages/${slug}.md`, stringifyFront(meta, body), label); }
  stories(): StoryDoc[] {
    return this.paths('content/stories/').filter((p) => p.endsWith('.md')).map((p) => {
      const { meta, body } = parseFront<any>(this.text(p) || '');
      return { id: p.split('/').pop()!.replace(/\.md$/, ''), title: meta.title, kind: meta.kind || 'story', date: String(meta.date), event: meta.event ? String(meta.event) : null,
        until: meta.until ? String(meta.until) : null, image: meta.image || '', pin: !!meta.pin, body };
    });
  }
  snapshots(): { date: string; slides: Slide[] }[] {
    return this.paths('content/slides/generated/').map((p) => this.json<{ date: string; slides: Slide[] } | null>(p, null)).filter((x): x is { date: string; slides: Slide[] } => !!x);
  }
}
