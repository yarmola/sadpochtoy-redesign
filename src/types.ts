export interface Variant {
  id: string; label: string; price: number; stock: number;
  volume: number | null; height: number | null; spbOnly: boolean; oldPrice?: number | null;
}
export interface Product {
  sku: string; name: string; latin: string; fullName: string;
  group: string; groupSlug: string; sub: string | null; genus: string | null; collections: string[]; tags: string[];
  /** Только фрагмент для поиска (после загрузки desc.json). */
  description: string; variants: Variant[]; images: string[]; thumbs: string[]; priceFrom: number; inStock: boolean;
}
export interface Story {
  id: string; title: string; kind: string; date: string; event: string | null; until: string | null;
  pin: boolean; image: string; html: string; skus: string[]; href?: string;
}
export interface ProductDetail { descriptionHtml: string; images: string[]; related: string[]; sourceUrl: string; }
