// Рабочая копия контента в браузере: загруженное из хранилища + неопубликованные правки.
// Правки сохраняются в IndexedDB (переживают перезагрузку), публикуются одним коммитом.
import type { Change, ContentStore, StoredFile } from './store/types';
import { parseFront, stringifyFront } from '../../shared/frontmatter';
import { productJson, jsonText } from '../../shared/serialize';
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
    const { head, files } = await this.store.list('content');
    this.base = new Map(files.map((f) => [f.path, f]));
    this.head = head;
    this.loadedAt = Date.now();
    const saved = await kvGet<[string, Pending][]>(this.key).catch(() => undefined);
    if (saved && !this.pending.size) this.pending = new Map(saved);
    // Правки, совпавшие с тем, что уже лежит в хранилище, больше не нужны.
    for (const [p, v] of this.pending) if (v.text != null && this.base.get(p)?.text === v.text) this.pending.delete(p);
    this.emit();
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
    if (this.base.get(path)?.text === text) this.pending.delete(path);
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
  changes(): Change[] {
    return [...this.pending].map(([path, v]) => v.delete ? { path, delete: true } : v.base64 != null ? { path, base64: v.base64 } : { path, text: v.text ?? '' });
  }
  baseShas(): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    for (const [path, v] of this.pending) if (path.startsWith('content/') || v.delete) out[path] = this.base.get(path)?.sha ?? null;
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
  products(): ProductDoc[] {
    return this.paths('content/products/').filter((p) => p.endsWith('.json')).map((p) => this.json<ProductDoc | null>(p, null)).filter((x): x is ProductDoc => !!x)
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || Number(b.sku) - Number(a.sku) || a.sku.localeCompare(b.sku));
  }
  product(sku: string) { return this.json<ProductDoc | null>(`content/products/${sku}.json`, null); }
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
