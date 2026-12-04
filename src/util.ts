export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const rub = (n: number) => n.toLocaleString('ru-RU').replace(/\u00a0/g, '\u202f') + '\u00a0₽';
export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? few : many;
}
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const dayMonth = (iso: string) => { const d = new Date(iso + 'T12:00:00'); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
/** «Сегодня» для макета: ?today=2026-12-04 в адресе или реальная дата. */
export function today(): Date {
  const m = location.search.match(/today=(\d{4}-\d{2}-\d{2})/);
  const d = m ? new Date(m[1] + 'T12:00:00') : new Date();
  d.setHours(12, 0, 0, 0);
  return d;
}
export const daysUntil = (iso: string) => Math.round((new Date(iso + 'T12:00:00').getTime() - today().getTime()) / 864e5);
export const placeholder = (label = '') => `<div class="ph" role="img" aria-label="Фото пока нет${label ? ': ' + esc(label) : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21v-8.5M12 12.5c0-4 2.6-6.8 7.5-7-.2 4.6-3 7-7.5 7zM12 15c0-3-2-5.4-6.5-5.5.1 3.6 2.4 5.5 6.5 5.5z"/></svg></div>`;
export function stockLabel(n: number) {
  if (n <= 0) return 'Нет в наличии';
  if (n <= 5) return `Осталось ${n} ${plural(n, 'штука', 'штуки', 'штук')}`.replace('Осталось 1 штука', 'Осталась 1 штука');
  return 'В наличии';
}
