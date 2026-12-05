// Лента «<Месяц> в саду» на главной.
// generateSlides — собирает слайды дня по правилам: заметки (content/stories), советы по сезону и события
// (content/slides/calendar.json), «осталось по одному-два», новинки недели. Без внешних API: шаблоны и правила.
// resolveSlides — то, что видит посетитель: снимок генератора + объявления + правки из админки.
import type { Announcement, CalendarDoc, OverridesDoc, Slide, StoryDoc } from './types.ts';

/** Всё, что генератору нужно знать о товаре: подходит и полный документ, и лёгкая запись из индекса. */
export interface ProductLite {
  sku: string; name: string; group: string; collections: string[]; tags: string[]; images: string[];
  published?: boolean; variants: { stock: number }[];
}

export interface GenCtx {
  products: ProductLite[];
  stories: StoryDoc[];
  calendar: CalendarDoc;
}

const DAY = 864e5;
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const at = (iso: string) => new Date(iso + 'T12:00:00Z').getTime();
const addDays = (iso: string, n: number) => isoDate(new Date(at(iso) + n * DAY));

/** ISO-неделя: «2026-W49». Внутри недели выбор товаров не меняется. */
export function isoWeek(iso: string): { key: string; monday: string; sunday: string } {
  const d = new Date(at(iso));
  const dow = (d.getUTCDay() + 6) % 7;
  const monday = addDays(iso, -dow);
  const th = new Date(at(monday) + 3 * DAY);
  const y = th.getUTCFullYear();
  const w = 1 + Math.floor((th.getTime() - Date.UTC(y, 0, 1, 12)) / DAY / 7);
  return { key: `${y}-W${String(w).padStart(2, '0')}`, monday, sunday: addDays(monday, 6) };
}

function hash(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
/** Стабильная «случайная» выборка: одинаковая для одного seed. */
function pick<T>(list: T[], n: number, seed: string, key: (x: T) => string): T[] {
  return [...list].sort((a, b) => hash(seed + key(a)) - hash(seed + key(b))).slice(0, n);
}

const inStock = (p: ProductLite) => p.published !== false && p.variants.some((v) => v.stock > 0);
const stockSum = (p: ProductLite) => p.variants.reduce((s, v) => s + Math.max(0, v.stock), 0);
const shortName = (p: ProductLite) => p.name.replace(/\s*\(.*?\)\s*/g, ' ').replace(/,.*$/, '').trim().replace(/^./, (c) => c.toLowerCase());
const links = (ps: ProductLite[]) => ps.map((p) => `[[sku:${p.sku}|${shortName(p)}]]`).join(', ').replace(/, ([^,]*)$/, ' и $1');

/** Подстановки в шаблонах: {{products:tag=Хвойное:3}}, {{products:coll=new:3}}, {{products:group=berries:2}}. */
function fill(text: string, products: ProductLite[], seed: string, used: ProductLite[]): string {
  return text.replace(/\{\{products:(tag|coll|group)=([^:}]+):(\d+)\}\}/g, (_m, by: string, val: string, n: string) => {
    const pool = products.filter((p) => inStock(p) && p.images.length &&
      (by === 'tag' ? p.tags.includes(val) : by === 'coll' ? p.collections.includes(val) : p.group === val));
    const chosen = pick(pool, Number(n), seed + val, (p) => p.sku);
    used.push(...chosen);
    return chosen.length ? links(chosen) : '';
  });
}

function imageFor(hint: string | undefined, products: ProductLite[], used: ProductLite[], seed: string): string {
  if (hint?.startsWith('sku:')) return hint;
  if (hint?.startsWith('tag:')) {
    const pool = products.filter((p) => inStock(p) && p.images.length && p.tags.includes(hint.slice(4)));
    const p = pick(pool, 1, seed, (x) => x.sku)[0];
    return p ? p.images[0] : '';
  }
  if (hint && hint !== 'auto') return hint;
  const p = used.find((x) => x.images.length);
  return p ? p.images[0] : '';
}

/** md: «12-01», текущий год даты; окно может переходить через Новый год. */
function windowFor(date: string, from: string, to: string): { from: string; until: string } | null {
  const y = Number(date.slice(0, 4));
  for (const yy of [y - 1, y]) {
    const f = `${yy}-${from}`;
    const u = to >= from ? `${yy}-${to}` : `${yy + 1}-${to}`;
    if (date >= f && date <= u) return { from: f, until: u };
  }
  return null;
}

export function storySlide(s: StoryDoc): Slide {
  return {
    id: `story:${s.id}`, source: 'story', kind: s.kind || 'story', title: s.title, text: s.body,
    image: s.image || '', date: s.date, event: s.event || null, from: s.date, until: s.until || null, pin: !!s.pin,
  };
}

export function generateSlides(date: string, ctx: GenCtx): Slide[] {
  const { products, stories, calendar } = ctx;
  const week = isoWeek(date);
  const out: Slide[] = [];

  // 1. Заметки, которые сейчас в своём окне показа.
  const activeStories = stories.filter((s) => s.date <= date && (!s.until || s.until >= date));
  for (const s of activeStories) out.push(storySlide(s));

  // 2. События календаря (сроки заказов, отправки и т. п.).
  for (const e of calendar.events ?? []) {
    if (date < e.from || date > e.until) continue;
    const used: ProductLite[] = [];
    const text = fill(e.text, products, e.id + week.key, used);
    out.push({ id: `event:${e.id}`, source: 'auto', kind: e.kind || 'event', title: e.title, text,
      image: imageFor(e.image, products, used, e.id), date: e.from, event: e.date, from: e.from, until: e.until, pin: !!e.pin });
  }

  // 3. Совет по сезону.
  for (const t of calendar.tips ?? []) {
    const w = windowFor(date, t.from, t.to);
    if (!w) continue;
    const used: ProductLite[] = [];
    const text = fill(t.text, products, t.id + week.key, used);
    out.push({ id: `tip:${t.id}:${w.from.slice(0, 4)}`, source: 'auto', kind: t.kind || 'tip', title: t.title, text,
      image: imageFor(t.image, products, used, t.id + week.key), date: w.from, from: w.from, until: w.until });
  }

  // 4. Последние экземпляры.
  const ls = calendar.auto?.lowStock;
  if (ls?.enabled) {
    const pool = products.filter((p) => inStock(p) && p.images.length && stockSum(p) <= ls.max);
    const chosen = pick(pool, ls.count, 'last' + week.key, (p) => p.sku);
    if (chosen.length >= 2) {
      out.push({ id: `last:${week.key}`, source: 'auto', kind: 'offer', title: ls.title, text: ls.text.replace('{{list}}', links(chosen)),
        image: chosen[0].images[0], date: week.monday, from: week.monday, until: week.sunday });
    }
  }

  // 5. Новинки недели — если о новинках уже не пишет действующая заметка.
  const nw = calendar.auto?.newWeek;
  const storyAboutNew = activeStories.some((s) => s.body.includes('[[cat:new|'));
  if (nw?.enabled && !storyAboutNew) {
    const pool = products.filter((p) => inStock(p) && p.images.length && p.collections.includes('new'));
    const chosen = pick(pool, nw.count, 'new' + week.key, (p) => p.sku);
    if (chosen.length) {
      out.push({ id: `new:${week.key}`, source: 'auto', kind: 'news', title: nw.title, text: nw.text.replace('{{list}}', links(chosen)),
        image: chosen[0].images[0], date: week.monday, from: week.monday, until: week.sunday });
    }
  }
  return out;
}

const PRIORITY_RANK: Record<string, number> = { high: 0, normal: 50, low: 500 };

/** Итоговая лента на дату: снимок + объявления + правки. Скрытые помечены hidden (админке нужно их видеть). */
export function resolveSlides(date: string, generated: Slide[], manual: Announcement[], overrides: OverridesDoc,
  opts: { withHidden?: boolean } = {}): (Slide & { hidden?: boolean; edited?: boolean })[] {
  const inWindow = (s: { from?: string | null; until?: string | null }) => (!s.from || s.from <= date) && (!s.until || s.until >= date);
  const list: (Slide & { hidden?: boolean; edited?: boolean; base: number })[] = [];
  manual.forEach((a, i) => {
    if (date < a.start || date > a.end) return;
    list.push({ id: a.id, source: 'manual', kind: a.kind, title: a.title, text: a.text, image: a.image, link: a.link,
      date: a.start, from: a.start, until: a.end, pin: !!a.pin, hidden: !!a.hidden, base: (PRIORITY_RANK[a.priority] ?? 50) + i });
  });
  // Заметки — по дате (новые раньше), авто-слайды — после них, в порядке генератора.
  const gen = generated.filter(inWindow);
  const storyOrder = gen.filter((s) => s.source === 'story').sort((a, b) => b.date.localeCompare(a.date));
  const autos = gen.filter((s) => s.source !== 'story');
  const events = autos.filter((s) => s.event);
  const rest = autos.filter((s) => !s.event);
  [...events, ...storyOrder, ...rest].forEach((s, i) => list.push({ ...s, base: 100 + i }));
  for (const s of list) {
    const o = overrides[s.id];
    if (!o) continue;
    const { rank, ...fields } = o;
    Object.assign(s, Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)));
    if (rank != null) s.rank = rank;
    s.edited = ['title', 'text', 'image', 'link', 'kind'].some((k) => (o as Record<string, unknown>)[k] !== undefined);
  }
  const key = (s: typeof list[number]) => s.rank ?? s.base;
  const sorted = list.sort((a, b) => Number(!!b.pin) - Number(!!a.pin) || key(a) - key(b));
  return sorted.filter((s) => opts.withHidden || !s.hidden).map(({ base: _b, ...s }) => s);
}

/** Сравнение снимков без учёта порядка ключей. */
export const sameSlides = (a: Slide[], b: Slide[]) => JSON.stringify(a) === JSON.stringify(b);
