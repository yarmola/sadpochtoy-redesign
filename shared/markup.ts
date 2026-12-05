// Разметка текстов: заметки, слайды, описания товаров, страницы.
// Поддерживается: абзацы (каждая строка или блок через пустую строку), списки «- », «## заголовок»,
// **жирный**, *курсив*, [текст](https://…), [[sku:2679|текст]] — товар, [[cat:new|текст]] — раздел или подборка.

export interface LinkCtx {
  hasSku: (sku: string) => boolean;
  hasCat: (slug: string) => boolean;
  onMissing?: (type: string, id: string) => void;
}

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(src: string, ctx: LinkCtx, skus?: string[]): string {
  const tokens: string[] = [];
  const keep = (html: string) => `\u0000${tokens.push(html) - 1}\u0000`;
  let s = src.replace(/\[\[(sku|cat):([\w-]+)\|([^\]]+)\]\]/g, (_m, type: string, id: string, text: string) => {
    if (type === 'sku' && ctx.hasSku(id)) { skus?.push(id); return keep(`<a class="plink" href="#/p/${id}" data-sku="${id}">${esc(text)}</a>`); }
    if (type === 'cat' && ctx.hasCat(id)) return keep(`<a class="clink" href="#/catalog/${id}">${esc(text)}</a>`);
    ctx.onMissing?.(type, id);
    return keep(esc(text));
  });
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|#\/[^)\s]*)\)/g, (_m, text: string, url: string) =>
    keep(`<a href="${esc(url)}"${url.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${esc(text)}</a>`));
  s = esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i) => tokens[Number(i)]);
}

/** Тексты заметок и слайдов: абзацы через пустую строку, переносы внутри абзаца — пробел. */
export function renderStory(text: string, ctx: LinkCtx): { html: string; skus: string[] } {
  const skus: string[] = [];
  const html = text.trim().split(/\n\s*\n/).filter(Boolean)
    .map((para) => `<p>${inline(para.replace(/\n/g, ' '), ctx, skus)}</p>`).join('');
  return { html, skus };
}

/** Описания и страницы: каждая непустая строка — абзац, «- » — пункт списка, «## » — подзаголовок. */
export function renderMarkdown(md: string, ctx: LinkCtx): string {
  const out: string[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { out.push(`<ul>${list.map((l) => `<li>${l}</li>`).join('')}</ul>`); list = []; } };
  for (const raw of md.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const li = line.match(/^[-*•]\s*(.+)$/);
    if (li && !/^\*\*/.test(line)) { list.push(inline(li[1], ctx)); continue; }
    flush();
    const h = line.match(/^(#{2,3})\s+(.+)$/);
    if (h) out.push(`<h${h[1].length}>${inline(h[2], ctx)}</h${h[1].length}>`);
    else out.push(`<p>${inline(line, ctx)}</p>`);
  }
  flush();
  return out.join('');
}

/** Описание товара — как на карточке сайта: сначала абзацы, затем список из строк с «-»; внутри строк — inline-разметка. */
export function renderDescription(d: string, ctx: LinkCtx): string {
  const lines = d.split('\n').map((s) => s.trim()).filter(Boolean);
  const para = lines.filter((l) => !l.startsWith('-'));
  const bullets = lines.filter((l) => l.startsWith('-'));
  return `${para.map((l) => `<p>${inline(l, ctx)}</p>`).join('')}${bullets.length ? `<ul>${bullets.map((l) => `<li>${inline(l.replace(/^-\s*/, ''), ctx)}</li>`).join('')}</ul>` : ''}`;
}
