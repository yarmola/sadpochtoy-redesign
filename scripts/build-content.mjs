// Превращает data/stories/*.md в src/generated/stories.json.
// Разметка ссылок: [[sku:2679|текст]] — товар по артикулу, [[cat:new|текст]] — раздел/подборка.
// Неизвестный артикул — предупреждение, ссылка превращается в обычный текст.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const products = JSON.parse(fs.readFileSync(path.join(root, 'data/products.json'), 'utf8')).products;
const bySku = new Map(products.map((p) => [p.sku, p]));
const CATS = new Set(['berries','perennials','shrubs','trees','climbers','water','tubs','new','recommended','rare','sets','big','sale']);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function parseFront(src, file) {
  const m = src.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: нет блока --- front matter ---`);
  const meta = {};
  for (const line of m[1].split('\n')) {
    const mm = line.match(/^(\w+):\s*(.*)$/);
    if (mm) meta[mm[1]] = mm[2] === 'true' ? true : mm[2] === 'false' ? false : mm[2].trim();
  }
  return { meta, body: m[2].trim() };
}

let warnings = 0;
const stories = [];
const dir = path.join(root, 'data/stories');
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort()) {
  const { meta, body } = parseFront(fs.readFileSync(path.join(dir, file), 'utf8'), file);
  const skus = [];
  const html = body.split(/\n\s*\n/).map((para) => {
    let out = '';
    let last = 0;
    for (const m of para.matchAll(/\[\[(sku|cat):([\w-]+)\|([^\]]+)\]\]/g)) {
      out += esc(para.slice(last, m.index));
      const [, type, id, text] = m;
      if (type === 'sku' && bySku.has(id)) {
        skus.push(id);
        out += `<a class="plink" href="#/p/${id}" data-sku="${id}">${esc(text)}</a>`;
      } else if (type === 'cat' && CATS.has(id)) {
        out += `<a class="clink" href="#/catalog/${id}">${esc(text)}</a>`;
      } else {
        warnings++;
        console.warn(`! ${file}: неизвестная ссылка ${type}:${id} — выведена текстом`);
        out += esc(text);
      }
      last = m.index + m[0].length;
    }
    out += esc(para.slice(last));
    return `<p>${out.replace(/\n/g, ' ')}</p>`;
  }).join('');
  let image = meta.image || '';
  if (image.startsWith('sku:')) {
    const p = bySku.get(image.slice(4));
    image = p && p.images[0] ? p.images[0] : '';
  }
  stories.push({ id: file.replace(/\.md$/, ''), title: meta.title, kind: meta.kind || 'story', date: meta.date,
    event: meta.event || null, until: meta.until || null, pin: !!meta.pin, image, html, skus });
}
fs.mkdirSync(path.join(root, 'src/generated'), { recursive: true });
fs.writeFileSync(path.join(root, 'src/generated/stories.json'), JSON.stringify(stories, null, 1));
console.log(`stories: ${stories.length}, предупреждений: ${warnings}`);
