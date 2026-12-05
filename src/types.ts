export interface Variant {
  id: string; label: string; price: number; stock: number; stockText: string;
  volume: number | null; height: number | null; spbOnly: boolean; oldPrice?: number | null;
}
export interface Product {
  sku: string; slug: string; name: string; latin: string; fullName: string;
  group: string; groupSlug: string; genus: string | null; collections: string[]; tags: string[];
  description: string; descriptionHtml: string; variants: Variant[]; images: string[]; thumbs: string[]; related: string[]; sourceUrl: string; priceFrom: number; inStock: boolean;
}
export interface Story {
  id: string; title: string; kind: string; date: string; event: string | null; until: string | null;
  pin: boolean; image: string; html: string; skus: string[]; href?: string;
}
