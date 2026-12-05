// Мелкие помощники интерфейса админки.
export { esc } from '../../shared/markup';
import { esc } from '../../shared/markup';

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
export const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll(sel)] as T[];
export const attr = (s: unknown) => esc(String(s ?? ''));
export const rub = (n: number) => n.toLocaleString('ru-RU') + ' ₽';
export const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// --- тосты ---
export function toast(msg: string, opts: { action?: string; onAction?: () => void; kind?: 'ok' | 'err'; ms?: number } = {}) {
  let host = $('#toasts');
  if (!host) { host = document.createElement('div'); host.id = 'toasts'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); document.body.append(host); }
  const el = document.createElement('div');
  el.className = `toast ${opts.kind ?? ''}`;
  el.innerHTML = `<span>${esc(msg)}</span>${opts.action ? `<button class="btn sm ghost">${esc(opts.action)}</button>` : ''}`;
  el.querySelector('button')?.addEventListener('click', () => { opts.onAction?.(); el.remove(); });
  host.append(el);
  while (host.children.length > 3) host.firstElementChild!.remove();
  setTimeout(() => el.remove(), opts.ms ?? (opts.action ? 9000 : 3500));
}

// --- модальные окна ---
export function modal(title: string, bodyHtml: string, opts: { ok?: string; cancel?: string; danger?: boolean; wide?: boolean } = {}): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = `modal${opts.wide ? ' wide' : ''}`;
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><div class="m-body">${bodyHtml}</div>
      <div class="m-actions"><button value="cancel" class="btn ghost" formnovalidate>${esc(opts.cancel ?? 'Отмена')}</button>
      ${opts.ok === '' ? '' : `<button value="ok" class="btn ${opts.danger ? 'danger' : ''}">${esc(opts.ok ?? 'Готово')}</button>`}</div></form>`;
    document.body.append(d);
    d.addEventListener('close', () => { resolve(d.returnValue === 'ok' ? d : null); setTimeout(() => d.remove(), 0); });
    d.showModal();
    (d.querySelector('input,textarea,select') as HTMLElement | null)?.focus();
  });
}
export async function confirmBox(title: string, text: string, ok = 'Удалить', danger = true) {
  return !!(await modal(title, `<p>${esc(text)}</p>`, { ok, danger }));
}

// --- формы ---
export function formData(root: HTMLElement): Record<string, string> {
  const o: Record<string, string> = {};
  for (const el of $$<HTMLInputElement>('[name]', root)) {
    if (el.type === 'checkbox') { if (el.checked) o[el.name] = o[el.name] ? `${o[el.name]},${el.value}` : el.value; else if (!(el.name in o)) o[el.name] = ''; }
    else o[el.name] = el.value;
  }
  return o;
}
export function field(label: string, control: string, hint = '', cls = '') {
  return `<label class="fld ${cls}"><span class="fl">${esc(label)}</span>${control}${hint ? `<span class="fh">${hint}</span>` : ''}</label>`;
}
export const input = (name: string, value: unknown, extra = '') => `<input name="${name}" value="${attr(value)}" ${extra}>`;
export const textarea = (name: string, value: unknown, rows = 4, extra = '') => `<textarea name="${name}" rows="${rows}" ${extra}>${esc(String(value ?? ''))}</textarea>`;
export const select = (name: string, value: string, options: [string, string][], extra = '') =>
  `<select name="${name}" ${extra}>${options.map(([v, t]) => `<option value="${attr(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;

export function setErrors(root: HTMLElement, errors: Record<string, string>) {
  for (const el of $$('.err-msg', root)) el.remove();
  for (const el of $$('[aria-invalid]', root)) el.removeAttribute('aria-invalid');
  let first: HTMLElement | null = null;
  for (const [name, msg] of Object.entries(errors)) {
    const el = $(`[name="${name}"]`, root) || $(`[data-err="${name}"]`, root);
    const m = document.createElement('span'); m.className = 'err-msg'; m.textContent = msg;
    if (el) { el.setAttribute('aria-invalid', 'true'); (el.closest('.fld') || el).after(m); first ??= el; }
    else $('.form-errors', root)?.append(m);
  }
  first?.focus();
  return Object.keys(errors).length === 0;
}

// --- транслитерация для slug ---
const TR: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
export const slugify = (s: string) => s.toLowerCase().split('').map((c) => TR[c] ?? c).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);

// --- картинки: уменьшение в браузере ---
async function toJpeg(img: ImageBitmap, max: number, quality: number): Promise<Blob> {
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => b ? res(b) : rej(new Error('не удалось сжать')), 'image/jpeg', quality));
}
export const blobToBase64 = (b: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(b);
});
/** Веб-версия 1600 px (~80 %) и превью 480 px. */
export async function prepareImage(file: File): Promise<{ full: Blob; thumb: Blob }> {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name}: это не картинка`);
  if (file.size > 40e6) throw new Error(`${file.name}: больше 40 МБ`);
  const bmp = await createImageBitmap(file);
  const out = { full: await toJpeg(bmp, 1600, 0.8), thumb: await toJpeg(bmp, 480, 0.78) };
  bmp.close();
  return out;
}

// --- значки кнопок (линейные, как на сайте) ---
const IC: Record<string, string> = {
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  left: '<path d="m14 6-6 6 6 6"/>', right: '<path d="m10 6 6 6-6 6"/>', up: '<path d="m6 14 6-6 6 6"/>', down: '<path d="m6 10 6 6 6-6"/>',
  pin: '<path d="m12 3 2.6 5.6 6 .7-4.4 4.1 1.2 6L12 16.4 6.6 19.4l1.2-6L3.4 9.3l6-.7L12 3Z"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 6.1A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3 3.6M6.4 7.5A16 16 0 0 0 2.5 12S6 18 12 18c1.5 0 2.9-.4 4.1-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>',
};
export const ic = (name: string) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[name] ?? ''}</svg>`;
