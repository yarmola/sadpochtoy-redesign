import productsFile from '../data/products.json';
import storiesFile from './generated/stories.json';
import homeFile from '../data/home.json';
import type { Product, Story } from './types';

export const PRODUCTS = (productsFile as any).products as Product[];
export const STORIES = storiesFile as Story[];
export const HOME = homeFile as unknown as { season: { title: string; skus: string[] }; related: [string, string][] };
export const BY_SKU = new Map(PRODUCTS.map((p) => [p.sku, p]));

export const GROUPS: Record<string, { title: string; icon: string }> = {
  berries: { title: 'Ягодные и плодовые', icon: 'berry' },
  perennials: { title: 'Многолетники', icon: 'flower' },
  shrubs: { title: 'Древесные до 3–4 м', icon: 'shrub' },
  trees: { title: 'Древесные выше 3–4 м', icon: 'tree' },
  climbers: { title: 'Вьющиеся', icon: 'vine' },
  water: { title: 'Для водоёма', icon: 'water' },
  tubs: { title: 'Кадочные и комнатные', icon: 'pot' },
};
export const COLLECTIONS: Record<string, { title: string; icon: string }> = {
  recommended: { title: 'Мы рекомендуем', icon: 'star' },
  new: { title: 'Новинки', icon: 'sparkle' },
  rare: { title: 'Редкие у садоводов', icon: 'gem' },
  sets: { title: 'Наборы со скидкой', icon: 'box' },
  big: { title: 'Большие контейнеры', icon: 'bigpot' },
  sale: { title: 'Распродажа', icon: 'tag' },
};
export const KINDS: Record<string, { title: string; icon: string }> = {
  news: { title: 'Новости', icon: 'bell' }, offer: { title: 'Акция', icon: 'tag' }, tip: { title: 'Совет', icon: 'sprout' },
  event: { title: 'Событие', icon: 'calendar' }, story: { title: 'История', icon: 'book' }, plan: { title: 'План', icon: 'clipboard' },
};
// Реальные условия с сайта садпочтой.рф (страницы «Как заказать»), снимок 04.12.2026
export const SHOP = {
  minOrderPost: 1900,
  phoneOrders: '+7 (965) 075-85-07', phoneOrdersHref: '+79650758507',
  phoneAdvice: '+7 (963) 326-17-75', phoneAdviceHref: '+79633261775',
  email: 'pitomnik@sadpochtoy.ru',
  pickup: 'Петербург, ул. Боровая (м. Пушкинская, Обводный канал)',
  springOrdersFrom: '2026-12-15',
  rutube: 'https://rutube.ru/channel/24829680/',
};
