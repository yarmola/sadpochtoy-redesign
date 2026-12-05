// Чтение и запись content/ на диске (сборка, генератор слайдов, импорт, локальная админка).
import fs from 'node:fs';
import path from 'node:path';
import { parseFront } from '../../shared/frontmatter.ts';
import { productJson } from '../../shared/serialize.ts';
import type { ProductDoc, CategoriesDoc, SettingsDoc, CalendarDoc, StoryDoc, Announcement, OverridesDoc, Slide } from '../../shared/types.ts';

export const readJson = <T>(file: string, fallback?: T): T => {
  if (!fs.existsSync(file)) { if (fallback !== undefined) return fallback; throw new Error(`нет файла ${file}`); }
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
};
export const writeJson = (file: string, data: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
};
export const writeProduct = (root: string, p: ProductDoc) => {
  const file = path.join(root, 'content/products', `${p.sku}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, productJson(p));
};

export interface Content {
  products: ProductDoc[];
  categories: CategoriesDoc;
  settings: SettingsDoc;
  calendar: CalendarDoc;
  stories: StoryDoc[];
  manual: Announcement[];
  overrides: OverridesDoc;
  pages: Record<string, { meta: Record<string, any>; body: string }>;
}

export function loadContent(root: string): Content {
  const c = (p: string) => path.join(root, 'content', p);
  const products = fs.readdirSync(c('products')).filter((f) => f.endsWith('.json'))
    .map((f) => readJson<ProductDoc>(c('products/' + f)))
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || Number(b.sku) - Number(a.sku) || a.sku.localeCompare(b.sku));
  const stories = fs.readdirSync(c('stories')).filter((f) => f.endsWith('.md')).sort().map((f) => {
    const { meta, body } = parseFront<any>(fs.readFileSync(c('stories/' + f), 'utf8'));
    return { id: f.replace(/\.md$/, ''), title: meta.title, kind: meta.kind || 'story', date: String(meta.date), event: meta.event ? String(meta.event) : null,
      until: meta.until ? String(meta.until) : null, image: meta.image || '', pin: !!meta.pin, body } as StoryDoc;
  });
  const pages: Content['pages'] = {};
  for (const f of fs.readdirSync(c('pages')).filter((x) => x.endsWith('.md'))) pages[f.replace(/\.md$/, '')] = parseFront(fs.readFileSync(c('pages/' + f), 'utf8'));
  return {
    products, stories, pages,
    categories: readJson(c('categories.json')),
    settings: readJson(c('settings.json')),
    calendar: readJson(c('slides/calendar.json')),
    manual: readJson<{ announcements: Announcement[] }>(c('slides/manual.json'), { announcements: [] }).announcements,
    overrides: readJson<OverridesDoc>(c('slides/overrides.json'), {}),
  };
}

/** Последний снимок генератора не позже даты. */
export function latestSnapshot(root: string, date: string): { date: string; slides: Slide[] } | null {
  const dir = path.join(root, 'content/slides/generated');
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) <= date).sort();
  if (!files.length) return null;
  return readJson(path.join(dir, files[files.length - 1]));
}
