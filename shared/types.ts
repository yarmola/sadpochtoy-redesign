// Типы файлов в content/. Общие для сборки (scripts/), публичного сайта (src/) и админки (src/admin/).

export interface VariantDoc {
  id: string;
  label: string;
  price: number;
  oldPrice?: number | null;
  stock: number;
  volume: number | null;
  height: number | null;
  spbOnly: boolean;
}

/** content/products/<sku>.json */
export interface ProductDoc {
  sku: string;
  slug: string;
  name: string;
  latin: string;
  group: string;              // slug раздела верхнего уровня (categories, type=group)
  category?: string | null;   // slug подраздела (необязательно)
  genus: string | null;       // род, «Рябины»
  collections: string[];      // slug подборок (type=collection)
  tags: string[];             // свойства
  description: string;        // Markdown
  variants: VariantDoc[];
  images: string[];           // пути от корня сайта: img/p/....jpg
  thumbs?: string[];          // превью той же длины, что images (необязательно)
  related?: string[];         // артикулы «обычно берут вместе»
  sourceUrl?: string;
  published?: boolean;        // false — скрыт на сайте
  sort?: number;              // порядок в каталоге «По порядку» (меньше — выше)
  seo?: { title?: string; description?: string };
}

export interface CategoryDoc {
  slug: string;
  title: string;
  icon: string;
  type: 'group' | 'collection';
  parent?: string | null;     // для подразделов
}

/** content/categories.json */
export interface CategoriesDoc {
  categories: CategoryDoc[];
  tags: string[];
  kinds: Record<string, { title: string; icon: string }>;
}

/** content/settings.json */
export interface SettingsDoc {
  minOrderPost: number;
  springOrdersFrom: string;
  season: { title: string; skus: string[] };
}

export type SlideSource = 'story' | 'auto' | 'manual';

/** Слайд ленты на главной (снимок генератора, объявление или результат сборки). */
export interface Slide {
  id: string;
  source: SlideSource;
  kind: string;
  title: string;
  text: string;               // разметка: абзацы через пустую строку, [[sku:ID|текст]], [[cat:slug|текст]]
  image: string;              // путь, sku:ID или ''
  link?: string;              // sku:ID, cat:slug или https://…
  date: string;               // дата на карточке (YYYY-MM-DD)
  event?: string | null;      // дата события — карточка показывает обратный отсчёт
  from?: string | null;       // показывать с
  until?: string | null;      // показывать по
  pin?: boolean;
  rank?: number;
}

/** content/slides/manual.json → announcements[] */
export interface Announcement {
  id: string;
  kind: string;
  title: string;
  text: string;
  image: string;
  link?: string;
  priority: 'high' | 'normal' | 'low';
  start: string;
  end: string;
  pin?: boolean;
  hidden?: boolean;
}

/** content/slides/overrides.json — правки сгенерированных слайдов по id. */
export interface SlideOverride {
  hidden?: boolean;
  pin?: boolean;
  rank?: number;
  title?: string;
  text?: string;
  image?: string;
  link?: string;
  kind?: string;
}
export type OverridesDoc = Record<string, SlideOverride>;

/** content/slides/calendar.json */
export interface CalendarDoc {
  tips: { id: string; from: string; to: string; kind?: string; title: string; text: string; image?: string }[];
  events: { id: string; kind?: string; title: string; text: string; date: string; from: string; until: string; image?: string; pin?: boolean }[];
  auto: {
    lowStock: { enabled: boolean; max: number; count: number; title: string; text: string };
    newWeek: { enabled: boolean; count: number; title: string; text: string };
  };
}

export interface StoryDoc {
  id: string; title: string; kind: string; date: string; event?: string | null; until?: string | null;
  image?: string; pin?: boolean; body: string;
}
