// Ежедневный генератор ленты: content/ → content/slides/generated/<дата>.json.
// Пишет файл, только если слайды отличаются от последнего снимка. Старые снимки (старше --keep дней) удаляет.
//   node scripts/gen-slides.ts [--date 2026-12-05] [--keep 60] [--dry]
// В GitHub Actions выставляет output changed=true|false.
import fs from 'node:fs';
import path from 'node:path';
import { loadContent, latestSnapshot, writeJson } from './lib/content-io.ts';
import { generateSlides, isoDate, sameSlides } from '../shared/slides.ts';

const arg = (name: string) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : undefined; };
const root = path.resolve(import.meta.dirname, '..');
// Дата по Москве: cron запускается в 05:00 МСК.
const date = arg('date') || process.env.SLIDES_DATE || new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(new Date());
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('дата в формате YYYY-MM-DD');
const keep = Number(arg('keep') ?? 60);
const todayMsk = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(new Date());
// Снимок на будущую дату не пишем: в тот день генератор увидит «без изменений», не закоммитит — и сайт не пересоберётся.
const future = date > todayMsk;
if (future) console.log(`${date} — дата в будущем: только предпросмотр, без записи`);
const dry = process.argv.includes('--dry') || future;

const c = loadContent(root);
const slides = generateSlides(date, { products: c.products, stories: c.stories, calendar: c.calendar });
const prev = latestSnapshot(root, date);
const changed = !prev || !sameSlides(prev.slides, slides);
const dir = path.join(root, 'content/slides/generated');

if (changed && !dry) writeJson(path.join(dir, `${date}.json`), { date, generatedAt: new Date().toISOString(), slides });
let pruned = 0;
if (!dry && fs.existsSync(dir)) {
  const limit = isoDate(new Date(Date.parse(date + 'T12:00:00Z') - keep * 864e5));
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  // Самый свежий снимок не трогаем, даже если он старый.
  for (const f of files.slice(0, -1)) if (f.slice(0, 10) < limit) { fs.unlinkSync(path.join(dir, f)); pruned++; }
}
console.log(`${date}: ${slides.length} слайдов (${slides.map((s) => s.id).join(', ')})`);
console.log(changed ? (dry ? 'изменилось (dry run, не записано)' : `записан снимок ${date}.json`) : `без изменений с ${prev!.date}`);
if (pruned) console.log(`удалено старых снимков: ${pruned}`);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed || pruned > 0}\n`);
