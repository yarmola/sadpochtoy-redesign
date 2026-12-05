// Лёгкая запись о товаре для списков: админка читает content/index/products.json вместо 750 файлов,
// публичный сайт и админка собирают из неё же свои индексы. Полный товар — в content/products/<sku>.json.
import type { ProductDoc } from './types.ts';

export interface RowVariant { id: string; label: string; price: number; oldPrice?: number | null; stock: number; volume?: number | null; height?: number | null; spbOnly?: boolean }
export interface ProductRow {
  sku: string; slug: string; name: string; latin: string; group: string; category?: string | null; genus: string | null;
  collections: string[]; tags: string[]; variants: RowVariant[];
  /** Только первое фото и превью — остальные в полном файле товара. */
  images: string[]; thumbs?: string[]; photos: number;
  published: boolean; sort: number;
}

export function productRow(p: ProductDoc): ProductRow {
  const r: ProductRow = {
    sku: p.sku, slug: p.slug, name: p.name, latin: p.latin, group: p.group, genus: p.genus, collections: p.collections, tags: p.tags,
    variants: p.variants.map((v) => {
      const o: RowVariant = { id: v.id, label: v.label, price: v.price, stock: v.stock };
      if (v.oldPrice) o.oldPrice = v.oldPrice;
      if (v.volume != null) o.volume = v.volume;
      if (v.height != null) o.height = v.height;
      if (v.spbOnly) o.spbOnly = true;
      return o;
    }),
    images: p.images.slice(0, 1), photos: p.images.length, published: p.published !== false, sort: p.sort ?? 0,
  };
  if (p.category) r.category = p.category;
  if (p.thumbs?.[0]) r.thumbs = [p.thumbs[0]];
  return r;
}

/** Одна строка на товар — диффы в git читаются, файл ~0,4 МБ на 750 товаров. */
export function indexJson(rows: ProductRow[]): string {
  const sorted = [...rows].sort((a, b) => a.sku.localeCompare(b.sku));
  return `{"rows":[\n${sorted.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
}
export function parseIndex(text: string | undefined): ProductRow[] {
  if (!text) return [];
  try { return (JSON.parse(text) as { rows: ProductRow[] }).rows ?? []; } catch { return []; }
}
export const INDEX_PATH = 'content/index/products.json';
