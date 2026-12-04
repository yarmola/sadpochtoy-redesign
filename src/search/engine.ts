// Клиентский поиск: MiniSearch + русская нормализация. Тот же контракт позже реализует Meilisearch/Typesense.
import MiniSearch, { type SearchResult } from 'minisearch';
import { fixLayout, levenshtein, normalize, processTerm, stem, synonyms, words } from './ru';
import type { Product } from '../types';
import { GROUPS, COLLECTIONS } from '../data';

export interface SearchOutcome {
  query: string;            // что искали фактически (после исправления раскладки)
  results: (SearchResult & { product: Product })[];
  corrected?: string;       // «Показаны результаты для …» (раскладка)
  didYouMean?: string;      // «Возможно, вы искали …» (опечатка)
  matched: Set<string>;     // стемы, по которым нашлось — для подсветки
  categories: { slug: string; title: string; count: number }[];
}

let ms: MiniSearch<any>;
let bySku = new Map<string, Product>();
const vocab = new Map<string, string>(); // стем → красивое слово для «возможно, вы искали»

export function buildIndex(products: Product[]) {
  bySku = new Map(products.map((p) => [p.sku, p]));
  ms = new MiniSearch({
    idField: 'sku',
    fields: ['name', 'latin', 'genus', 'group', 'collections', 'tags', 'description'],
    storeFields: ['sku'],
    tokenize: (text) => words(text),
    processTerm,
    searchOptions: {
      boost: { name: 4, genus: 3, latin: 2, group: 1.5, tags: 1.2, collections: 1, description: 0.4 },
      fuzzy: (term) => (term.length < 4 ? 0 : term.length < 7 ? 1 : 2),
      prefix: (term, i, terms) => i === terms.length - 1 && term.length >= 2,
      weights: { fuzzy: 0.35, prefix: 0.6 },
    },
  });
  ms.addAll(products.map((p) => ({ ...p, collections: p.collections.map((c) => COLLECTIONS[c]?.title ?? '').join(' ') })));
  for (const p of products) {
    for (const w of words(`${p.name} ${p.genus ?? ''} ${p.latin}`)) {
      if (w.length < 3) continue;
      const s = processTerm(w);
      if (s && !vocab.has(s)) vocab.set(s, w);
    }
  }
}

function runQuery(q: string, combine: 'AND' | 'OR') {
  const ws = words(q).filter((w) => processTerm(w));
  if (!ws.length) return [] as SearchResult[];
  const queries = ws.map((w) => ({ combineWith: 'OR' as const, queries: [w, ...synonyms(w)] }));
  return ms.search({ combineWith: combine, queries } as any);
}

function search(q: string) {
  let r = runQuery(q, 'AND');
  if (!r.length && words(q).length > 1) r = runQuery(q, 'OR');
  return r;
}

export function find(raw: string, limit = 100): SearchOutcome {
  let query = raw.trim();
  let results = search(query);
  let corrected: string | undefined;
  const alt = fixLayout(query);
  if (alt) {
    const altRes = search(alt);
    if (altRes.length > results.length || (altRes.length && altRes[0].score > (results[0]?.score ?? 0) * 1.5)) {
      corrected = alt; query = alt; results = altRes;
    }
  }
  // «возможно, вы искали»: слово запроса не встречается в словаре, а нашлось по похожему
  let didYouMean: string | undefined;
  const qWords = words(query).filter((w) => processTerm(w));
  if (results.length) {
    const fixed = qWords.map((w) => {
      const s = processTerm(w)!;
      if (synonyms(w).length || vocab.has(s) || [...vocab.keys()].some((k) => k.startsWith(s))) return w;
      const terms = results.slice(0, 5).flatMap((r) => r.terms);
      let best = '', bestD = 99;
      for (const t of terms) { const d = levenshtein(s, t); if (d < bestD) { bestD = d; best = t; } }
      return best && vocab.has(best) ? vocab.get(best)! : w;
    });
    const dm = fixed.join(' ');
    if (dm !== qWords.join(' ')) didYouMean = dm;
  }
  if (results.length > 3) { const cut = results[0].score * 0.12; results = results.filter((r, i) => i < 3 || r.score >= cut); }
  const matched = new Set<string>();
  results.slice(0, 30).forEach((r) => r.terms.forEach((t) => matched.add(t)));
  qWords.forEach((w) => matched.add(processTerm(w)!));
  const full = results.slice(0, limit).map((r) => ({ ...r, product: bySku.get(r.id)! }));
  // подсказки разделов: группы и роды среди результатов
  const counts = new Map<string, { slug: string; title: string; count: number }>();
  for (const r of full.slice(0, 40)) {
    const g = r.product.groupSlug;
    const c = counts.get(g) ?? { slug: g, title: GROUPS[g]?.title ?? r.product.group, count: 0 };
    c.count++; counts.set(g, c);
  }
  return { query, results: full, corrected, didYouMean, matched, categories: [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 3) };
}

/** Подсветка совпадений: оборачивает слова, чей стем совпал, в <mark>. Текст экранируется. */
export function highlight(text: string, matched: Set<string>, rawQuery = ''): string {
  const qw = words(rawQuery);
  const last = qw[qw.length - 1] ?? '';
  return text.replace(/[A-Za-zА-Яа-яЁё0-9]+|[^A-Za-zА-Яа-яЁё0-9]+/g, (tok) => {
    const safe = tok.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (!/[A-Za-zА-Яа-яЁё0-9]/.test(tok)) return safe;
    const n = normalize(tok);
    const s = stem(n);
    const hit = matched.has(s) || [...matched].some((m) => m.length >= 3 && (s.startsWith(m) || m.startsWith(s) && s.length >= 4)) || (last.length >= 2 && n.startsWith(last));
    return hit ? `<mark>${safe}</mark>` : safe;
  });
}
