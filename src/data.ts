// Данные сайта собираются из content/ скриптом scripts/build-content.ts.
// Малое (разделы, страницы, слайды) — в src/generated/*.json и попадает в бандл.
// Каталог — отдельный файл public/data/catalog.json (список и поиск по всем товарам), подробности товара — public/data/p/<артикул>.json:
// грузятся с сайта при открытии, а не лежат в JS.
import siteFile from './generated/site.json';
import slidesFile from './generated/slides.json';
import version from './generated/version.json';
import type { Product, ProductDetail } from './types';
import type { Announcement, OverridesDoc, Slide } from '../shared/types';

const site = siteFile as any;
export const GROUPS: Record<string, { title: string; icon: string }> = site.groups;
export const COLLECTIONS: Record<string, { title: string; icon: string }> = site.collections;
export const KINDS: Record<string, { title: string; icon: string }> = site.kinds;
export const TAGS: string[] = site.tags;
/** Подразделы (роды, виды): slug → название и раздел. */
export const SUBS: Record<string, { title: string; parent: string }> = Object.fromEntries((site.subcats as { slug: string; title: string; parent: string }[]).map((s) => [s.slug, { title: s.title, parent: s.parent }]));
export const HOME = { season: site.season as { title: string; skus: string[] } };
export const PAGES: Record<string, Record<string, any> & { html: string }> = site.pages;
export const SHOP = site.shop as {
  minOrderPost: number; springOrdersFrom: string;
  phoneOrders: string; phoneOrdersHref: string; phoneOrdersNote: string;
  phoneAdvice: string; phoneAdviceHref: string; phoneAdviceNote: string;
  email: string; emailNote: string; pickup: string; pickupShort: string; pickupNote: string;
  hours: string; lat: number | null; lng: number | null; rutube: string;
};
export const SLIDES = slidesFile as unknown as { buildDate: string; snapshot: string | null; generated: Slide[]; manual: Announcement[]; overrides: OverridesDoc };

const url = (f: string) => new URL(`data/${f}?v=${version.v}`, document.baseURI).href;
const getJson = async <T>(f: string): Promise<T> => {
  const r = await fetch(url(f));
  if (!r.ok) throw new Error(`${f}: ${r.status}`);
  return r.json();
};

// Модуль ждёт каталог (top-level await): остальной код пользуется PRODUCTS/BY_SKU синхронно.
const raw = await getJson<any[]>('catalog.json');
export const PRODUCTS: Product[] = raw.map((r) => {
  const variants = r.variants.map((v: any) => ({
    id: v.id, label: v.label, price: v.price, stock: v.stock, oldPrice: v.old ?? null,
    volume: v.vol ?? null, height: v.h ?? null, spbOnly: !!v.spb,
  }));
  return {
    sku: r.sku, name: r.name, latin: r.latin, fullName: r.latin ? `${r.name}, ${r.latin}` : r.name,
    group: GROUPS[r.group]?.title ?? r.group, groupSlug: r.group, sub: r.sub ?? null, genus: r.genus ?? null,
    collections: r.collections, tags: r.tags, description: '', variants,
    images: r.image ? [r.image] : [], thumbs: r.thumb ? [r.thumb] : [],
    priceFrom: variants.length ? Math.min(...variants.map((v: any) => v.price)) : 0, inStock: variants.some((v: any) => v.stock > 0),
  } as Product;
});
export const BY_SKU = new Map(PRODUCTS.map((p) => [p.sku, p]));

const detailCache = new Map<string, Promise<ProductDetail>>();
/** Подробности одного товара: описание, все фото, «берут вместе». */
export function loadDetail(sku: string): Promise<ProductDetail> {
  let d = detailCache.get(sku);
  if (!d) {
    d = getJson<any>(`p/${sku}.json`).then((x) => ({ descriptionHtml: x.html as string, images: x.images as string[], related: x.related as string[], sourceUrl: (x.source as string) ?? '' }));
    d.catch(() => detailCache.delete(sku));
    detailCache.set(sku, d);
  }
  return d;
}

/** Первые слова описаний для поиска: подгружается после показа страницы, поиск по названиям работает сразу. */
export const loadDescriptions = () => getJson<Record<string, string>>('desc.json');
