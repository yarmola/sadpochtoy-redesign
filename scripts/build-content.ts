// content/ → src/generated/*.json для публичного сайта. Запускается перед `vite build` и `vite` (npm prebuild/predev)
// и локальной админкой после каждой записи. Проверяет ссылки [[sku:]]/[[cat:]] и обязательные поля.
import fs from 'node:fs';
import path from 'node:path';
import { loadContent, latestSnapshot } from './lib/content-io.ts';
import { generateSlides, isoDate } from '../shared/slides.ts';
import { renderMarkdown, renderDescription, type LinkCtx } from '../shared/markup.ts';

const root = path.resolve(import.meta.dirname, '..');
const c = loadContent(root);
let warnings = 0;
const warn = (m: string) => { warnings++; console.warn('! ' + m); };

const visible = c.products.filter((p) => p.published !== false);
const skus = new Set(visible.map((p) => p.sku));
const cats = new Set(c.categories.categories.map((x) => x.slug));
const ctx = (where: string): LinkCtx => ({ hasSku: (s) => skus.has(s), hasCat: (s) => cats.has(s), onMissing: (t, id) => warn(`${where}: неизвестная ссылка ${t}:${id}`) });

const stockText = (n: number) => n <= 0 ? 'Нет в наличии' : n === 1 ? 'Осталась 1 штука' : n <= 4 ? `Осталось ${n} штуки` : n === 5 ? 'Осталось 5 штук' : 'В наличии';
const groupTitle = new Map(c.categories.categories.map((x) => [x.slug, x.title]));
const products = visible.map((p) => {
  for (const s of p.related ?? []) if (!skus.has(s)) warn(`товар ${p.sku}: в «берут вместе» неизвестный артикул ${s}`);
  if (!cats.has(p.group)) warn(`товар ${p.sku}: неизвестный раздел ${p.group}`);
  const prices = p.variants.map((v) => v.price);
  return {
    sku: p.sku, slug: p.slug, name: p.name, latin: p.latin, fullName: p.latin ? `${p.name}, ${p.latin}` : p.name,
    group: groupTitle.get(p.group) ?? p.group, groupSlug: p.group, genus: p.genus, collections: p.collections.filter((x) => cats.has(x)), tags: p.tags,
    description: p.description, descriptionHtml: renderDescription(p.description, ctx(`товар ${p.sku}`)),
    variants: p.variants.map((v) => ({ ...v, stockText: stockText(v.stock) })),
    images: p.images, thumbs: p.thumbs ?? [], related: (p.related ?? []).filter((s) => skus.has(s)),
    sourceUrl: p.sourceUrl ?? '', priceFrom: prices.length ? Math.min(...prices) : 0, inStock: p.variants.some((v) => v.stock > 0),
  };
});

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
write('products.json', products);
write('site.json', { shop, groups, collections, subcats, tags: c.categories.tags, kinds: c.categories.kinds, season: c.settings.season, pages });
write('slides.json', { buildDate, snapshot: snap?.date ?? null, generated, manual: c.manual, overrides: c.overrides });
console.log(`товаров: ${products.length} (скрыто ${c.products.length - products.length}), слайдов: ${generated.length} авто + ${c.manual.length} объявлений, страниц: ${Object.keys(pages).length}, предупреждений: ${warnings}`);
