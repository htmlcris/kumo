import { createClient } from "@supabase/supabase-js";
import { lineId, products, tone, type ModelPhoto, type Photo, type Product, type Size, type Variant } from "./products";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key);
export const supabase = url && key && typeof window !== "undefined"
  ? createClient(url, key, { auth: { detectSessionInUrl: false } })
  : null;

type Garment = {
  id: string;
  nombre: string;
  categoria: Product["category"];
  descripcion: string;
  colores: string[];
  tallas: Size[];
  precio?: number | null;
  revision?: number;
  original?: string | null;
  eliminada?: boolean;
  variantes?: {
    id: string; hex: string; foto: string | null; extras?: (string | null)[];
    contraportada?: number | null;
    modelo?: ModelPhoto["stored"] | "original" | null;
  }[] | null;
};

const photoPath = (id: string, index: number) => id + "/" + index + ".webp";
const bucket = supabase?.storage.from("kumo-prendas");

function toProduct(row: Garment): Product {
  const base = products.find(product => product.id === row.original);
  return {
    id: base?.id ?? row.id, rowId: row.id, revision: row.revision,
    name: row.nombre, category: row.categoria, detail: row.descripcion,
    sizes: row.tallas.length ? row.tallas : undefined,
    cents: row.precio == null ? undefined : Math.round(row.precio * 100),
    campaign: base?.campaign,
    variants: row.colores.map((color, index) => {
      const saved = row.variantes?.[index];
      const id = saved?.id ?? row.id + "-" + index;
      const local = base?.variants.find(variant => variant.id === id);
      const path = saved?.foto ?? (local ? undefined : photoPath(row.id, index));
      // Las filas antiguas heredan el modelo si coincide el color. Al editar,
      // "original" sigue al id aunque se renombre el tono y null retira la foto.
      const stored = saved?.modelo;
      const model: ModelPhoto | undefined = stored && stored !== "original"
        ? { stored, src: bucket!.getPublicUrl(stored.ruta).data.publicUrl, position: "center" }
        : stored === "original" || (stored === undefined && local?.color === color) ? local?.model : undefined;
      return {
        id, color, hex: saved?.hex, model, backIndex: saved?.contraportada,
        gallery: [path ?? null, ...saved?.extras ?? []].map(key => ({
          path: key,
          src: key ? bucket!.getPublicUrl(key).data.publicUrl : "/prendas/" + id + ".webp",
        })),
      };
    }),
  };
}

export async function loadProducts(local: Product[]) {
  if (!supabase) return local;
  const { data, error } = await supabase.from("kumo_prendas")
    .select("*").order("creado_en", { ascending: false })
    .returns<Garment[]>();
  if (error) throw error;
  const originals = new Map(local.map(p => [p.id, p]));
  const added: Product[] = [];
  for (const row of data) {
    if (row.eliminada && row.original) originals.delete(row.original);
    else if (row.original) originals.set(row.original, toProduct(row));
    else added.push(toProduct(row));
  }
  return [...added, ...originals.values()];
}

export type Stock = Record<string, number>;
type StockRow = { variante: string; talla: Size | "U"; cantidad: number };

// Solo se llama desde el editor de administración. La tabla tiene RLS.
export async function loadStock(rowId: string): Promise<Stock | null> {
  if (!supabase) throw new Error("Sin conexión");
  const { data, error } = await supabase.from("kumo_stock")
    .select("variante,talla,cantidad").eq("prenda_id", rowId).returns<StockRow[]>();
  if (error) throw error;
  return data.length ? Object.fromEntries(data.map(({ variante, talla, cantidad }) =>
    [lineId(variante, talla === "U" ? undefined : talla), cantidad])) : null;
}

export async function availability(order: Record<string, number> = {}):
  Promise<{ agotados: string[]; insuficientes: string[] }> {
  if (!supabase) return { agotados: [], insuficientes: [] };
  const { data, error } = await supabase.rpc("kumo_disponibilidad", { p_pedido: order });
  if (error) throw error;
  if (!Array.isArray(data?.agotados) || !Array.isArray(data.insuficientes))
    throw new Error("No se pudo verificar la disponibilidad");
  return data;
}

async function productImage(file: File, model: boolean) {
  const source = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const ratio = Math.min(1, 1536 / Math.max(source.width, source.height));
  canvas.width = model ? Math.max(1, Math.round(source.width * ratio)) : 757;
  canvas.height = model ? Math.max(1, Math.round(source.height * ratio)) : 897;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#e8e8e8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(canvas.width / source.width, canvas.height / source.height);
  const width = model ? canvas.width : source.width * scale;
  const height = model ? canvas.height : source.height * scale;
  ctx.drawImage(source, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  source.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === "image/webp") resolve(blob);
    else reject(new Error("Formato no compatible"));
  }, "image/webp", 0.9));
  return { blob, ancho: canvas.width, alto: canvas.height };
}

export type DraftVariant = Pick<Variant, "id" | "color" | "hex" | "backIndex"> & {
  photos: (Photo | File)[];
  model?: ModelPhoto | File;
};
export type Draft = {
  nombre: string; categoria: Product["category"]; descripcion: string;
  tallas: Size[]; precio: number | null; variants: DraftVariant[];
};

// La política de Storage impide eliminar imágenes que siga usando cualquier prenda.
async function cleanPhotos(paths: string[]) {
  if (!bucket || !paths.length) return;
  try {
    const { error } = await bucket.remove(paths);
    if (error) console.warn("No se pudieron retirar algunas imágenes de Storage.");
  } catch {
    console.warn("No se pudo conectar con Storage para retirar imágenes.");
  }
}

const pathsOf = (p: Product) => p.variants.flatMap(v => [
  ...(v.gallery ?? []).flatMap(photo => photo.path ? [photo.path] : []),
  ...(v.model?.stored ? [v.model.stored.ruta] : []),
]);

export async function saveGarment(previous: Product | null, draft: Draft, stock: Stock | null) {
  if (!supabase || !bucket) throw new Error("Sin conexión");
  const id = previous?.rowId ?? crypto.randomUUID();
  const folder = previous?.rowId ? crypto.randomUUID() : id;
  const { variants, ...fields } = draft;
  const uploaded: string[] = [];
  const upload = async (file: File, model: boolean) => {
    const ruta = photoPath(folder, uploaded.length);
    const { blob, ancho, alto } = await productImage(file, model);
    const { error } = await bucket.upload(ruta, blob, { contentType: "image/webp" });
    if (error) throw error;
    uploaded.push(ruta);
    return { ruta, ancho, alto };
  };
  try {
    const variantes = [];
    for (const variant of variants) {
      const paths = [];
      for (const photo of variant.photos) {
        paths.push(photo instanceof File ? (await upload(photo, false)).ruta : photo.path);
      }
      const modelo = variant.model instanceof File ? await upload(variant.model, true)
        : variant.model ? variant.model.stored ?? "original" : null;
      variantes.push({
        id: variant.id, hex: tone(variant), foto: paths[0], extras: paths.slice(1),
        contraportada: variant.backIndex, modelo,
      });
    }
    const changes = { ...fields, colores: variants.map(v => v.color), variantes };
    const { data, error } = await supabase.rpc("kumo_guardar_prenda", {
      p_id: id, p_original: previous?.rowId ? null : previous?.id ?? null,
      p_revision: previous?.rowId ? previous.revision ?? 1 : null,
      p_datos: changes, p_stock: stock,
    }).maybeSingle<Garment>();
    if (error) throw error;
    if (!data) throw new Error("conflict");
    const saved = toProduct(data);
    if (previous) {
      const retained = new Set(pathsOf(saved));
      await cleanPhotos(pathsOf(previous).filter(path => !retained.has(path)));
    }
    return saved;
  } catch (error) {
    await cleanPhotos(uploaded);
    throw error;
  }
}

export async function deleteGarment(item: Product) {
  if (!supabase) throw new Error("Sin conexión");
  const table = supabase.from("kumo_prendas");
  const base = products.find(p => p.id === item.id);
  const revision = item.revision ?? 1;
  // Una original se sustituye por una marca sin datos ni fotos del administrador.
  const marker = base && {
    eliminada: true, nombre: base.name, categoria: base.category, descripcion: base.detail,
    precio: null, tallas: base.sizes ?? [], colores: base.variants.map(v => v.color), variantes: null,
  };
  const write = marker && !item.rowId
    ? table.insert({ ...marker, original: item.id, id: crypto.randomUUID() })
    : (marker ? table.update({ ...marker, revision: revision + 1 }) : table.delete())
        .eq("id", item.rowId ?? item.id).eq("revision", revision);
  const { data, error } = await write.select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("conflict");
  await cleanPhotos(pathsOf(item));
}
