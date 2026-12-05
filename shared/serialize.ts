import type { ProductDoc } from './types.ts';

// Порядок ключей фиксирован — так диффы в git читаются легко.
const ORDER: (keyof ProductDoc)[] = ['sku', 'slug', 'name', 'latin', 'group', 'category', 'genus', 'collections', 'tags', 'description',
  'variants', 'images', 'thumbs', 'related', 'sourceUrl', 'published', 'sort', 'seo'];

export function productJson(p: ProductDoc): string {
  const o: Record<string, unknown> = {};
  for (const k of ORDER) if (p[k] !== undefined) o[k] = p[k];
  for (const k of Object.keys(p)) if (!(k in o)) o[k] = (p as any)[k];
  return JSON.stringify(o, null, 2) + '\n';
}
export const jsonText = (data: unknown) => JSON.stringify(data, null, 2) + '\n';
