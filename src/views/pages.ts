import { PAGES, SHOP } from '../data';
import { icon } from '../icons';
import { esc, rub } from '../util';

// Тексты страниц — content/pages/*.md (редактируются в админке, раздел «Разделы»).
const fill = (s: string) => esc(s).replace('{{minOrderPost}}', rub(SHOP.minOrderPost));

export function renderHow(main: HTMLElement) {
  const pg = PAGES.delivery;
  main.innerHTML = `<div class="wrap page">
    <h1>${esc(pg.title)}</h1>
    <div class="steps">
      ${(pg.steps ?? []).map((s: any) => `<div class="step">${icon(s.icon || 'info')}<h2>${esc(s.title)}</h2><p>${fill(s.text)}</p></div>`).join('\n      ')}
    </div>
    ${pg.html.replace(/<p>/g, '<p class="muted">')}
  </div>`;
}
export function renderAbout(main: HTMLElement) {
  const pg = PAGES.about;
  main.innerHTML = `<div class="wrap page narrow">
    <h1>${esc(pg.title)}</h1>
    ${pg.lead ? `<p class="lead">${esc(pg.lead)}</p>` : ''}
    ${pg.html}
    ${pg.video ? `<p><a href="${esc(pg.video)}" target="_blank" rel="noopener">${icon('play')} ${esc(pg.videoLabel || 'Видео')}</a></p>` : ''}
    ${pg.signature ? `<p class="muted">${esc(pg.signature)}</p>` : ''}
  </div>`;
}
export function renderPayment(main: HTMLElement) {
  const pg = PAGES.payment;
  main.innerHTML = `<div class="wrap page narrow"><h1>${esc(pg.title)}</h1>${pg.html}</div>`;
}
