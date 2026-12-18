import { createClient } from "@supabase/supabase-js";
import { products, tone, type Photo, type Product, type Size, type Variant } from "./products";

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
  variantes?: { id: string; hex: string; foto: string | null; extras?: (string | null)[] }[] | null;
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
      return {
        id, color, hex: saved?.hex,
        model: local?.color === color ? local.model : undefined,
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

async function productImage(file: File) {
  const source = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = 757;
  canvas.height = 897;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#e8e8e8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(canvas.width / source.width, canvas.height / source.height);
  const width = source.width * scale, height = source.height * scale;
  ctx.drawImage(source, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  source.close();
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === "image/webp") resolve(blob);
    else reject(new Error("Formato no compatible"));
  }, "image/webp", 0.9));
}

export type DraftVariant = Pick<Variant, "id" | "color" | "hex"> & { photos: (Photo | File)[] };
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

const pathsOf = (p: Product) => p.variants.flatMap(v =>
  v.gallery?.flatMap(photo => photo.path ? [photo.path] : []) ?? []);

export async function saveGarment(previous: Product | null, draft: Draft) {
  if (!supabase || !bucket) throw new Error("Sin conexión");
  const id = previous?.rowId ?? crypto.randomUUID();
  const folder = previous?.rowId ? crypto.randomUUID() : id;
  const { variants, ...fields } = draft;
  const uploaded: string[] = [];
  try {
    const variantes = [];
    for (const variant of variants) {
      const paths = [];
      for (const photo of variant.photos) {
        if (!(photo instanceof File)) {
          paths.push(photo.path);
          continue;
        }
        const path = photoPath(folder, uploaded.length);
        const { error } = await bucket.upload(path, await productImage(photo), { contentType: "image/webp" });
        if (error) throw error;
        uploaded.push(path);
        paths.push(path);
      }
      variantes.push({ id: variant.id, hex: tone(variant), foto: paths[0], extras: paths.slice(1) });
    }
    const changes = { ...fields, colores: variants.map(v => v.color), variantes };
    const table = supabase.from("kumo_prendas");
    const revision = previous?.revision ?? 1;
    const write = previous?.rowId
      ? table.update({ ...changes, revision: revision + 1 }).eq("id", id).eq("revision", revision)
      : table.insert({ ...changes, id, original: previous?.id ?? null });
    const { data, error } = await write.select().maybeSingle<Garment>();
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
