// content/ → src/generated/*.json для публичного сайта. Запускается перед `vite build` и `vite` (npm prebuild/predev)
// и локальной админкой после каждой записи. Проверяет ссылки [[sku:]]/[[cat:]] и обязательные поля.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadContent, latestSnapshot } from './lib/content-io.ts';
import { generateSlides, isoDate } from '../shared/slides.ts';
import { productRow, indexJson, INDEX_PATH } from '../shared/index-rows.ts';
import { renderMarkdown, renderDescription, type LinkCtx } from '../shared/markup.ts';

const root = path.resolve(import.meta.dirname, '..');
const c = loadContent(root);
let warnings = 0;
const warn = (m: string) => { warnings++; console.warn('! ' + m); };

const visible = c.products.filter((p) => p.published !== false);
const skus = new Set(visible.map((p) => p.sku));
const cats = new Set(c.categories.categories.map((x) => x.slug));
const ctx = (where: string): LinkCtx => ({ hasSku: (s) => skus.has(s), hasCat: (s) => cats.has(s), onMissing: (t, id) => warn(`${where}: неизвестная ссылка ${t}:${id}`) });

const excerpt = (p: { name: string; description: string }) => {
  const lines = p.description.split('\n').map((l) => l.trim()).filter(Boolean);
  // Первая строка описания обычно повторяет название и латынь — в поиск она не нужна.
  if (lines.length && lines[0].toLowerCase().startsWith(p.name.slice(0, 12).toLowerCase())) lines.shift();
  return lines.join(' ').replace(/^-+\s*/, '').replace(/\s+-\s*/g, ' ').replace(/\s+/g, ' ').slice(0, 240);
};
const groupTitle = new Map(c.categories.categories.map((x) => [x.slug, x.title]));
// Список и поиск — один компактный файл public/data/catalog.json; полное описание, все фото и «берут вместе» — public/data/p/<артикул>.json.
const catalog: unknown[] = [];
const details = new Map<string, unknown>();
const desc: Record<string, string> = {};
for (const p of visible) {
  for (const s of p.related ?? []) if (!skus.has(s)) warn(`товар ${p.sku}: в «берут вместе» неизвестный артикул ${s}`);
  if (!cats.has(p.group)) warn(`товар ${p.sku}: неизвестный раздел ${p.group}`);
  if (p.category && !cats.has(p.category)) warn(`товар ${p.sku}: неизвестный подраздел ${p.category}`);
  catalog.push({
    sku: p.sku, name: p.name, latin: p.latin, group: p.group, sub: p.category || undefined, genus: p.genus || undefined,
    collections: p.collections.filter((x) => cats.has(x)), tags: p.tags,
    variants: p.variants.map((v) => ({ id: v.id, label: v.label, price: v.price, stock: v.stock, ...(v.oldPrice ? { old: v.oldPrice } : {}),
      ...(v.volume != null ? { vol: v.volume } : {}), ...(v.height != null ? { h: v.height } : {}), ...(v.spbOnly ? { spb: 1 } : {}) })),
    image: p.images[0] || undefined, thumb: p.thumbs?.[0] || undefined,
  });
  if (excerpt(p)) desc[p.sku] = excerpt(p);
  details.set(p.sku, {
    html: renderDescription(p.description, ctx(`товар ${p.sku}`)), images: p.images, related: (p.related ?? []).filter((s) => skus.has(s)),
    source: p.sourceUrl || undefined,
  });
}
const products = catalog;

// Страницы: front matter как есть + тело в HTML.
const pages: Record<string, any> = {};
for (const [slug, pg] of Object.entries(c.pages)) pages[slug] = { ...pg.meta, html: renderMarkdown(pg.body, ctx(`страница ${slug}`)) };
const ct = c.pages.contacts?.meta ?? {};
const tel = (s: string) => '+' + String(s ?? '').replace(/\D/g, '');
const shop = {
  minOrderPost: c.settings.minOrderPost, springOrdersFrom: c.settings.springOrdersFrom,
  phoneOrders: ct.phoneOrders, phoneOrdersHref: tel(ct.phoneOrders), phoneOrdersNote: ct.phoneOrdersNote,
  phoneAdvice: ct.phoneAdvice, phoneAdviceHref: tel(ct.phoneAdvice), phoneAdviceNote: ct.phoneAdviceNote,
  email: ct.email, emailNote: ct.emailNote, pickup: ct.pickup, pickupShort: ct.pickupShort, pickupNote: ct.pickupNote,
  hours: ct.hours || '', lat: ct.lat ?? null, lng: ct.lng ?? null, rutube: ct.rutube,
};
const groups = Object.fromEntries(c.categories.categories.filter((x) => x.type === 'group' && !x.parent).map((x) => [x.slug, { title: x.title, icon: x.icon }]));
const collections = Object.fromEntries(c.categories.categories.filter((x) => x.type === 'collection').map((x) => [x.slug, { title: x.title, icon: x.icon }]));
const subcats = c.categories.categories.filter((x) => x.parent).map((x) => ({ slug: x.slug, title: x.title, parent: x.parent }));

// Лента: снимок генератора на дату сборки, а если его нет — генерируем сразу.
const buildDate = process.env.BUILD_DATE || isoDate(new Date());
const snap = latestSnapshot(root, buildDate);
const fresh = generateSlides(buildDate, { products: c.products, stories: c.stories, calendar: c.calendar });
const generated = snap && snap.date === buildDate ? snap.slides : fresh;
for (const s of [...generated, ...c.manual]) {
  for (const m of s.text.matchAll(/\[\[(sku|cat):([\w-]+)\|/g)) {
    if (m[1] === 'sku' ? !skus.has(m[2]) : !cats.has(m[2])) warn(`слайд ${s.id}: неизвестная ссылка ${m[1]}:${m[2]}`);
  }
}

const out = path.join(root, 'src/generated');
fs.mkdirSync(out, { recursive: true });
const write = (f: string, d: unknown) => fs.writeFileSync(path.join(out, f), JSON.stringify(d));
// Данные каталога — в public/data (не в бандле JS), подгружаются при открытии сайта; ?v=<хэш> сбрасывает кэш при каждой публикации.
const data = path.join(root, 'public/data');
fs.rmSync(data, { recursive: true, force: true });
fs.mkdirSync(path.join(data, 'p'), { recursive: true });
const catalogText = JSON.stringify(catalog);
fs.writeFileSync(path.join(data, 'catalog.json'), catalogText);
fs.writeFileSync(path.join(data, 'desc.json'), JSON.stringify(desc));
for (const [sku, d] of details) fs.writeFileSync(path.join(data, 'p', `${sku}.json`), JSON.stringify(d));
const version = crypto.createHash('sha1').update(catalogText).update(JSON.stringify(desc)).update(JSON.stringify([...details.values()])).digest('hex').slice(0, 10);
write('version.json', { v: version });
// Индекс для админки (список товаров без чтения 750 файлов) — хранится в репозитории, админка обновляет его вместе с товарами.
const indexFile = path.join(root, INDEX_PATH);
const indexText = indexJson(c.products.map(productRow));
fs.mkdirSync(path.dirname(indexFile), { recursive: true });
if (!fs.existsSync(indexFile) || fs.readFileSync(indexFile, 'utf8') !== indexText) fs.writeFileSync(indexFile, indexText);
write('site.json', { shop, groups, collections, subcats, tags: c.categories.tags, kinds: c.categories.kinds, season: c.settings.season, pages });
write('slides.json', { buildDate, snapshot: snap?.date ?? null, generated, manual: c.manual, overrides: c.overrides });
console.log(`товаров: ${catalog.length} (скрыто ${c.products.length - catalog.length}), слайдов: ${generated.length} авто + ${c.manual.length} объявлений, страниц: ${Object.keys(pages).length}, предупреждений: ${warnings}`);
