import { STORIES, HOME, BY_SKU, PRODUCTS, GROUPS, COLLECTIONS, KINDS } from '../data';
import { card } from '../components';
import { icon } from '../icons';
import type { Story } from '../types';
import { dayMonth, daysUntil, esc, plural, today } from '../util';

export function activeStories(): Story[] {
  const t = today().getTime();
  const at = (s: string) => new Date(s + 'T12:00:00').getTime();
  let list = STORIES.filter((s) => at(s.date) <= t && (!s.until || at(s.until) >= t));
  if (!list.length) list = [...STORIES];
  return list.sort((a, b) => Number(b.pin) - Number(a.pin) || b.date.localeCompare(a.date));
}

function countdown(s: Story) {
  if (!s.event) return '';
  const d = daysUntil(s.event);
  if (d < 0) return '';
  const txt = d === 0 ? 'сегодня' : d === 1 ? 'завтра' : `через ${d} ${plural(d, 'день', 'дня', 'дней')}`;
  return `<span class="when">${icon('calendar')} ${dayMonth(s.event)} · ${txt}</span>`;
}

function storyCard(s: Story, i: number) {
  const k = KINDS[s.kind] ?? KINDS.story;
  return `<article class="story${s.pin ? ' pin' : ''}" aria-labelledby="st-${i}">
    <div class="story-img">${s.image ? `<img src="${s.image}" alt="" loading="${i < 4 ? 'eager' : 'lazy'}" decoding="async">` : ''}</div>
    <div class="story-body">
      <div class="story-meta"><span class="kind k-${s.kind}" title="${k.title}">${icon(k.icon)}<span class="sr">${k.title}</span></span>
        ${countdown(s) || `<time datetime="${s.date}">${dayMonth(s.date)}</time>`}</div>
      <h3 id="st-${i}">${esc(s.title)}</h3>
      <div class="story-text">${s.html}</div>
    </div>
  </article>`;
}

export function renderHome(main: HTMLElement) {
  const stories = activeStories();
  const season = HOME.season.skus.map((s) => BY_SKU.get(s)).filter(Boolean) as any[];
  const fresh = PRODUCTS.filter((p) => p.collections.includes('new') && p.inStock).slice(0, 8);
  const groupCount = (g: string) => PRODUCTS.filter((p) => p.groupSlug === g).length;
  const collCount = (c: string) => PRODUCTS.filter((p) => p.collections.includes(c)).length;
  main.innerHTML = `
  <section class="feed wrap" aria-label="Декабрь в саду">
    <div class="sec-h">
      <h1>Декабрь в саду</h1>
      <div class="feed-ctl only-d">
        <button class="btn-icon round" data-feed="-1" aria-label="Назад">${icon('left')}</button>
        <button class="btn-icon round" data-feed="1" aria-label="Вперёд">${icon('right')}</button>
      </div>
    </div>
    <div class="feed-track" tabindex="0" aria-label="Лента заметок. Листать стрелками влево и вправо">
      ${stories.map(storyCard).join('')}
    </div>
    <button class="btn ghost feed-more only-m" id="feedMore">Показать остальные</button>
  </section>

  <section class="wrap shelf" aria-labelledby="h-season">
    <div class="sec-h"><h2 id="h-season">${icon('snow')} ${esc(HOME.season.title)}</h2></div>
    <div class="row-scroll">${season.map((p) => card(p, 'mini')).join('')}</div>
  </section>

  <section class="wrap shelf" aria-labelledby="h-new">
    <div class="sec-h"><h2 id="h-new">${icon('sparkle')} Новинки</h2><a class="sec-link" href="#/catalog/new">Все ${icon('right')}</a></div>
    <div class="row-scroll">${fresh.map((p) => card(p, 'mini')).join('')}</div>
  </section>

  <section class="wrap shelf" aria-labelledby="h-cat">
    <div class="sec-h"><h2 id="h-cat">Каталог</h2><a class="sec-link" href="#/catalog">Весь каталог ${icon('right')}</a></div>
    <div class="tiles">
      ${Object.entries(GROUPS).map(([slug, g]) => `<a class="tile" href="#/catalog/${slug}">${icon(g.icon)}<span>${g.title}</span><span class="n">${groupCount(slug)}</span></a>`).join('')}
    </div>
    <div class="chips">${Object.entries(COLLECTIONS).map(([slug, c]) => `<a class="chip" href="#/catalog/${slug}">${icon(c.icon)} ${c.title} <span class="n">${collCount(slug)}</span></a>`).join('')}</div>
  </section>`;
  wireFeed(main);
}

function wireFeed(main: HTMLElement) {
  const track = main.querySelector('.feed-track') as HTMLElement;
  const step = () => (track.querySelector('.story') as HTMLElement).offsetWidth + 16;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scroll = (dir: number) => track.scrollBy({ left: dir * step(), behavior: reduce ? 'auto' : 'smooth' });
  main.querySelectorAll<HTMLButtonElement>('[data-feed]').forEach((b) => (b.onclick = () => scroll(Number(b.dataset.feed))));
  const updBtns = () => {
    const [prev, next] = main.querySelectorAll<HTMLButtonElement>('[data-feed]');
    if (!prev) return;
    prev.disabled = track.scrollLeft < 8;
    next.disabled = track.scrollLeft + track.clientWidth > track.scrollWidth - 8;
  };
  track.addEventListener('scroll', updBtns, { passive: true }); updBtns();
  track.addEventListener('keydown', (e) => {
    if (e.target !== track) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); scroll(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); scroll(-1); }
  });
  // перетаскивание мышью
  let down = false, moved = false, sx = 0, sl = 0;
  track.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || getComputedStyle(track).overflowX !== 'auto') return;
    down = true; moved = false; sx = e.clientX; sl = track.scrollLeft;
  });
  window.addEventListener('pointermove', (e) => {
    if (!down) return;
    const dx = e.clientX - sx;
    if (Math.abs(dx) > 5 && !moved) { moved = true; track.classList.add('dragging'); }
    if (moved) track.scrollLeft = sl - dx;
  });
  window.addEventListener('pointerup', () => {
    if (!down) return; down = false;
    track.classList.remove('dragging');
    if (moved) {
      const s = step(); track.scrollTo({ left: Math.round(track.scrollLeft / s) * s, behavior: reduce ? 'auto' : 'smooth' });
      track.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); }, { capture: true, once: true });
    }
  });
  track.addEventListener('dragstart', (e) => e.preventDefault());
  // телефон: показываем первые 4 истории
  const more = main.querySelector('#feedMore') as HTMLButtonElement;
  const stories = [...track.querySelectorAll('.story')];
  if (stories.length <= 4) more.remove();
  else {
    track.classList.add('collapsed');
    more.onclick = () => { track.classList.remove('collapsed'); more.remove(); (stories[4].querySelector('h3') as HTMLElement)?.focus?.(); };
  }
}
