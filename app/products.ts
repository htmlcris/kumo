export const categories = ["Todo", "Camisetas", "Sudaderas", "Calentadores"] as const;
export const swatches: Record<string, string> = {
  Negro: "#161616",
  Blanco: "#ffffff",
  Crema: "#e8e2d4",
  "Verde oscuro": "#344140",
  "Gris jaspeado": "#bcbab7",
  "Café": "#6a5b49",
  Arena: "#c7ad89",
  Grafito: "#4b4c50",
  "Azul marino": "#182944",
  Azul: "#315dac",
  Celeste: "#98ccec",
  Oliva: "#71764a",
  Verde: "#27845b",
  Mostaza: "#d3a330",
  Naranja: "#dc692d",
  Rojo: "#c32933",
  Vino: "#74263b",
  Rosa: "#eda4b1",
  Lila: "#bfabde",
  Morado: "#734990",
};
export type Category = typeof categories[number];
export type Color = string;
export const colors = Object.keys(swatches) as Color[];
export type Size = "S" | "M" | "L";
export const lineId = (variantId: string, size?: Size) => size ? variantId + ":" + size : variantId;
export function unavailable(product: Product, variant: Variant, soldOut: ReadonlySet<string>) {
  return (product.sizes ?? [undefined]).every(size => soldOut.has(lineId(variant.id, size)));
}
export const maxColors = 24;
export const maxPhotos = 8;
export type Photo = { path: string | null; src: string };
export type ModelPhoto = {
  src: string;
  position: "left" | "right" | "center";
  stored?: { ruta: string; ancho: number; alto: number };
};
export type Variant = {
  id: string;
  color: Color;
  hex?: string;
  gallery?: Photo[];
  backIndex?: number | null;
  model?: ModelPhoto;
};
export type Product = {
  id: string;
  rowId?: string;
  revision?: number;
  cents?: number;
  name: string;
  category: Exclude<Category, "Todo">;
  variants: Variant[];
  sizes?: Size[];
  detail: string;
  campaign?: string;
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const price = (cents: number) => usd.format(cents / 100);
export const tone = (variant: Pick<Variant, "hex" | "color">) => variant.hex ?? swatches[variant.color];
export function descriptionForDuplicate(products: Product[], item: Product, variant: Variant) {
  return products.some(other => other.id !== item.id && other.name === item.name &&
    other.variants.some(v => v.color === variant.color)) ? item.detail : "";
}

export const galleryOf = (v: Variant): Photo[] =>
  v.gallery ?? [{ path: null, src: "/prendas/" + v.id + ".webp" }];
// La posición 0 es la portada. Sin selección se conserva el efecto original,
// mientras que null lo desactiva expresamente para este color.
export function backIndexOf(index: Variant["backIndex"], count: number, singleColor: boolean) {
  if (index === undefined) return singleColor && count === 2 ? 1 : null;
  return index !== null && Number.isInteger(index) && index > 0 && index < count ? index : null;
}
export const thumbnail = (v: Variant) => v.gallery?.[0].path
  ? v.gallery[0].src : "/prendas/" + v.id + "-360.webp";

// El id de cada variante se conserva en el carrito al cambiar de portada.
export const products: Product[] = [
  {
    id: "calentador", name: "Calentador", category: "Calentadores",
    detail: "Corte amplio con cintura elástica, cordón ajustable y bolsillos laterales.",
    variants: [
      { id: "calentador-negro", color: "Negro", model: { src: "/prendas/calentador-modelo-1.webp", position: "center" } },
      { id: "calentador-crema", color: "Crema", model: { src: "/prendas/calentador-modelo-2.webp", position: "left" } },
      { id: "calentador-verde", color: "Verde oscuro", model: { src: "/prendas/calentador-modelo-2.webp", position: "right" } },
      { id: "calentador-gris", color: "Gris jaspeado", model: { src: "/prendas/calentador-modelo-3.webp", position: "left" } },
      { id: "calentador-cafe", color: "Café", model: { src: "/prendas/calentador-modelo-3.webp", position: "right" } },
    ],
    sizes: ["S", "M", "L"],
  },
  {
    id: "spider", name: "Camiseta Spider", category: "Camisetas", variants: [{ id: "spider", color: "Negro" }],
    detail: "Camiseta de corte amplio con hombros caídos y la araña de KUMO estampada en blanco en la espalda.",
    campaign: "/campana.webp",
  },
  {
    id: "core", name: "Sudadera Core", category: "Sudaderas", variants: [{ id: "core", color: "Blanco" }],
    detail: "Sudadera con capucha, bolsillo canguro y el nombre de KUMO en el pecho.",
  },
  {
    id: "web", name: "Sudadera Web Zip", category: "Sudaderas", variants: [{ id: "web", color: "Negro" }],
    detail: "Sudadera con cierre frontal y telarañas blancas que recorren la capucha y los hombros.",
  },
  {
    id: "gothic", name: "Camiseta Gothic", category: "Camisetas", variants: [{ id: "gothic", color: "Blanco" }],
    detail: "Camiseta amplia de manga corta con letras góticas negras en el frente.",
  },
  {
    id: "arachne", name: "Sudadera Aracne", category: "Sudaderas", variants: [{ id: "arachne", color: "Blanco" }],
    detail: "Sudadera con una araña en la espalda y telarañas negras en ambas mangas.",
  },
  {
    id: "thorn", name: "Camiseta Thorn", category: "Camisetas", variants: [{ id: "thorn", color: "Negro" }],
    detail: "Camiseta de cuello redondo y manga amplia con el nombre de KUMO entre espinas.",
  },
  {
    id: "spider-white", name: "Camiseta Spider", category: "Camisetas", variants: [{ id: "spider-white", color: "Blanco" }],
    detail: "Camiseta de corte amplio con hombros caídos y la araña de KUMO estampada en negro en la espalda.",
  },
  {
    id: "mini", name: "Sudadera Mini Spider", category: "Sudaderas", variants: [{ id: "mini", color: "Negro" }],
    detail: "Sudadera de corte amplio con capucha, bolsillo canguro y una pequeña araña blanca en el pecho.",
  },
];

