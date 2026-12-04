// Нормализация русского текста для поиска: ё→е, раскладка, стемминг (Snowball Russian), синонимы, стоп-слова.

const VOWELS = 'аеиоуыэюя';

export function normalize(s: string): string {
  return s.toLowerCase().replace(/ё/g, 'е').replace(/[«»"“”„'’`]/g, '');
}

/** Разбивает текст на слова (кириллица, латиница, цифры). */
export function words(s: string): string[] {
  return normalize(s).match(/[a-zа-я0-9]+/gi) ?? [];
}

// --- раскладка клавиатуры ---
const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const RU = 'йцукенгшщзхъфывапролджэячсмитьбюё';
const EN2RU = new Map([...EN].map((c, i) => [c, RU[i]]));

/** «frnbyblbz» → «актинидия». Возвращает null, если менять нечего. */
export function fixLayout(q: string): string | null {
  const lower = q.toLowerCase();
  if (/[a-z]/.test(lower) && !/[а-яё]/.test(lower)) {
    return [...lower].map((c) => EN2RU.get(c) ?? c).join('');
  }
  return null;
}

// --- Snowball Russian stemmer ---
const PERFECTIVE_1 = ['вшись', 'вши', 'в'];
const PERFECTIVE_2 = ['ившись', 'ывшись', 'ивши', 'ывши', 'ив', 'ыв'];
const REFLEXIVE = ['ся', 'сь'];
const ADJECTIVE = ['ими', 'ыми', 'его', 'ого', 'ему', 'ому', 'ее', 'ие', 'ые', 'ое', 'ей', 'ий', 'ый', 'ой', 'ем', 'им', 'ым', 'ом', 'их', 'ых', 'ую', 'юю', 'ая', 'яя', 'ою', 'ею'];
const PARTICIPLE_1 = ['ем', 'нн', 'вш', 'ющ', 'щ'];
const PARTICIPLE_2 = ['ивш', 'ывш', 'ующ'];
const VERB_1 = ['ете', 'йте', 'ешь', 'нно', 'ла', 'на', 'ли', 'ем', 'ло', 'но', 'ет', 'ют', 'ны', 'ть', 'й', 'л', 'н'];
const VERB_2 = ['ейте', 'уйте', 'ила', 'ыла', 'ена', 'ите', 'или', 'ыли', 'ило', 'ыло', 'ено', 'ует', 'уют', 'ены', 'ить', 'ыть', 'ишь', 'ей', 'уй', 'ил', 'ыл', 'им', 'ым', 'ен', 'ят', 'ит', 'ыт', 'ую', 'ю'];
const NOUN = ['иями', 'ями', 'ами', 'ией', 'иям', 'ием', 'иях', 'ев', 'ов', 'ие', 'ье', 'еи', 'ии', 'ей', 'ой', 'ий', 'ям', 'ем', 'ам', 'ом', 'ах', 'ях', 'ию', 'ью', 'ия', 'ья', 'а', 'е', 'и', 'й', 'о', 'у', 'ы', 'ь', 'ю', 'я'];
const SUPERLATIVE = ['ейше', 'ейш'];
const DERIVATIONAL = ['ость', 'ост'];
const byLen = (a: string[]) => [...a].sort((x, y) => y.length - x.length);
[PERFECTIVE_1, PERFECTIVE_2, ADJECTIVE, PARTICIPLE_1, PARTICIPLE_2, VERB_1, VERB_2, NOUN].forEach((a) => a.splice(0, a.length, ...byLen(a)));

function regions(w: string) {
  let rv = w.length;
  for (let i = 0; i < w.length; i++) if (VOWELS.includes(w[i])) { rv = i + 1; break; }
  const rAfter = (start: number) => {
    for (let i = start + 1; i < w.length; i++) if (!VOWELS.includes(w[i]) && VOWELS.includes(w[i - 1])) return i + 1;
    return w.length;
  };
  const r1 = rAfter(0);
  const r2 = rAfter(r1);
  return { rv, r2 };
}

/** Удаляет самое длинное подходящее окончание в регионе rv. group1 — требуется «а»/«я» перед окончанием. */
function strip(word: string, rv: number, list: string[], group1 = false): string | null {
  const region = word.slice(rv);
  for (const suf of list) {
    if (region.endsWith(suf)) {
      const pos = word.length - suf.length;
      if (group1) {
        const prev = word[pos - 1];
        if (pos - 1 < rv || (prev !== 'а' && prev !== 'я')) continue;
      }
      return word.slice(0, pos);
    }
  }
  return null;
}

const stemCache = new Map<string, string>();
export function stem(input: string): string {
  if (!/[а-я]/.test(input) || input.length < 3) return input;
  const cached = stemCache.get(input);
  if (cached) return cached;
  let w = input;
  const { rv, r2 } = regions(w);
  let r = strip(w, rv, PERFECTIVE_1, true) ?? strip(w, rv, PERFECTIVE_2);
  if (r !== null) w = r;
  else {
    w = strip(w, rv, REFLEXIVE) ?? w;
    const adj = strip(w, rv, ADJECTIVE);
    if (adj !== null) {
      w = strip(adj, rv, PARTICIPLE_1, true) ?? strip(adj, rv, PARTICIPLE_2) ?? adj;
    } else {
      r = strip(w, rv, VERB_1, true) ?? strip(w, rv, VERB_2);
      if (r !== null) w = r;
      else w = strip(w, rv, NOUN) ?? w;
    }
  }
  if (w.length > rv && w.endsWith('и')) w = w.slice(0, -1);
  for (const d of DERIVATIONAL) if (w.endsWith(d) && w.length - d.length >= r2) { w = w.slice(0, -d.length); break; }
  if (w.endsWith('нн') && w.length - 2 >= rv) w = w.slice(0, -1);
  else {
    const s = strip(w, rv, SUPERLATIVE);
    if (s !== null) { w = s; if (w.endsWith('нн')) w = w.slice(0, -1); }
    else if (w.endsWith('ь') && w.length - 1 >= rv) w = w.slice(0, -1);
  }
  stemCache.set(input, w);
  return w;
}

// --- стоп-слова и синонимы ---
export const STOP = new Set(['и', 'в', 'во', 'на', 'с', 'со', 'для', 'по', 'или', 'из', 'от', 'до', 'не', 'а', 'к', 'у', 'о', 'же', 'купить', 'саженец', 'саженцы', 'саженцев', 'растение', 'растения', 'растений', 'сорт', 'сорта']);

/** Группы взаимозаменяемых слов. Значения — обычные слова, они проходят ту же нормализацию. */
const SYNONYM_GROUPS: string[][] = [
  ['кедр', 'сосна'],
  ['водосбор', 'аквилегия'],
  ['робиния', 'акация'],
  ['карагана', 'акация'],
  ['кувшинка', 'нимфея', 'лилия'],
  ['киви', 'актинидия'],
  ['елка', 'ель', 'ели'],
  ['черника', 'голубика'],
  ['сакура', 'вишня'],
  ['хвойные', 'хвойное', 'вечнозеленое'],
  ['лиана', 'вьющиеся'],
  ['папоротник', 'адиантум'],
  ['ягоды', 'ягодные', 'плодовые'],
  ['элеутерококк', 'акантопанакс'],
  ['гуми', 'лох'],
  ['тернослива', 'слива'],
  ['дерево', 'деревья', 'древесные'],
  ['куст', 'кустарник', 'древесные'],
  ['пруд', 'водоем', 'водные'],
  ['изгородь', 'изгороди'],
  ['тень', 'тени'],
];
const SYN = new Map<string, Set<string>>();
for (const g of SYNONYM_GROUPS) {
  for (const w of g) {
    const key = stem(normalize(w));
    const set = SYN.get(key) ?? new Set<string>();
    g.forEach((x) => x !== w && set.add(x));
    SYN.set(key, set);
  }
}
export function synonyms(word: string): string[] {
  return [...(SYN.get(stem(normalize(word))) ?? [])];
}

/** Термин для индекса и для запроса. null — слово выбрасывается. */
export function processTerm(term: string): string | null {
  const t = normalize(term);
  if (!t || STOP.has(t)) return null;
  return stem(t);
}

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}
