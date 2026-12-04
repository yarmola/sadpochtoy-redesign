import { BY_SKU } from './data';
export interface CartLine { sku: string; variant: string; qty: number }
const KEY = 'sadpochtoy-cart-v1';
type Listener = () => void;
const listeners: Listener[] = [];
export const cart = {
  lines(): CartLine[] {
    try { return (JSON.parse(localStorage.getItem(KEY) || '[]') as CartLine[]).filter((l) => BY_SKU.has(l.sku)); } catch { return []; }
  },
  save(lines: CartLine[]) { localStorage.setItem(KEY, JSON.stringify(lines)); listeners.forEach((f) => f()); },
  add(sku: string, variant: string, qty = 1) {
    const lines = this.lines();
    const l = lines.find((x) => x.sku === sku && x.variant === variant);
    if (l) l.qty += qty; else lines.push({ sku, variant, qty });
    this.save(lines);
  },
  set(sku: string, variant: string, qty: number) {
    this.save(this.lines().map((l) => (l.sku === sku && l.variant === variant ? { ...l, qty } : l)).filter((l) => l.qty > 0));
  },
  clear() { this.save([]); },
  count() { return this.lines().reduce((s, l) => s + l.qty, 0); },
  total() {
    return this.lines().reduce((s, l) => {
      const v = BY_SKU.get(l.sku)?.variants.find((x) => x.id === l.variant);
      return s + (v ? v.price * l.qty : 0);
    }, 0);
  },
  on(f: Listener) { listeners.push(f); },
};
window.addEventListener('storage', (e) => e.key === KEY && listeners.forEach((f) => f()));
