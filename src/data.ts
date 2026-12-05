// Данные сайта собираются из content/ скриптом scripts/build-content.ts в src/generated/*.json.
import productsFile from './generated/products.json';
import siteFile from './generated/site.json';
import slidesFile from './generated/slides.json';
import type { Product } from './types';
import type { Announcement, OverridesDoc, Slide } from '../shared/types';

export const PRODUCTS = productsFile as unknown as Product[];
export const BY_SKU = new Map(PRODUCTS.map((p) => [p.sku, p]));
const site = siteFile as any;

export const GROUPS: Record<string, { title: string; icon: string }> = site.groups;
export const COLLECTIONS: Record<string, { title: string; icon: string }> = site.collections;
export const KINDS: Record<string, { title: string; icon: string }> = site.kinds;
export const TAGS: string[] = site.tags;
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
