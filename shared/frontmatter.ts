import { parse, stringify } from 'yaml';

/** Markdown-файл с блоком --- yaml --- в начале. */
export function parseFront<T = Record<string, unknown>>(src: string): { meta: T; body: string } {
  const m = src.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { meta: {} as T, body: src.trim() };
  // Даты оставляем строками: YAML иначе превращает 2026-12-04 в Date.
  const meta = (parse(m[1], { schema: 'core' }) ?? {}) as T;
  return { meta, body: m[2].trim() };
}

export function stringifyFront(meta: Record<string, unknown>, body: string): string {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) if (v !== undefined && v !== '' && v !== null) clean[k] = v;
  const y = stringify(clean, { lineWidth: 0 }).trimEnd();
  return `---\n${y}\n---\n${body.trim()}\n`;
}
