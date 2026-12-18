import { createClient } from "@supabase/supabase-js";
import { products, tone, type Product, type Size, type Variant } from "./products";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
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
  variantes?: { id: string; hex: string; foto: string | null }[] | null;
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
        id, color, path, hex: saved?.hex,
        model: local?.color === color ? local.model : undefined,
        photo: path ? bucket!.getPublicUrl(path).data.publicUrl : undefined,
      };
    }),
  };
}

export async function loadProducts() {
  if (!supabase) return [];
  const { data, error } = await supabase.from("kumo_prendas")
    .select("*").order("creado_en", { ascending: false })
    .returns<Garment[]>();
  if (error) throw error;
  return data.map(toProduct);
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

export type Draft = {
  nombre: string; categoria: Product["category"]; descripcion: string;
  tallas: Size[]; precio: number | null; variants: Variant[];
};

export async function saveGarment(previous: Product | null, draft: Draft, photos: (File | null)[]) {
  if (!supabase || !bucket) throw new Error("Sin conexión");
  const id = previous?.rowId ?? crypto.randomUUID();
  const folder = previous?.rowId ? crypto.randomUUID() : id;
  const { variants, ...fields } = draft;
  const changes = {
    ...fields, colores: variants.map(v => v.color),
    variantes: variants.map((v, index) => ({
      id: v.id, hex: tone(v), foto: photos[index] ? photoPath(folder, index) : v.path ?? null,
    })),
  };
  const uploaded: string[] = [];
  try {
    for (const [index, file] of photos.entries()) {
      if (!file) continue;
      const path = photoPath(folder, index);
      const { error } = await bucket.upload(path, await productImage(file), { contentType: "image/webp" });
      if (error) throw error;
      uploaded.push(path);
    }
    const table = supabase.from("kumo_prendas");
    const revision = previous?.revision ?? 1;
    const write = previous?.rowId
      ? table.update({ ...changes, revision: revision + 1 }).eq("id", id).eq("revision", revision)
      : table.insert({ ...changes, id, original: previous?.id ?? null });
    const { data, error } = await write.select().maybeSingle<Garment>();
    if (error) throw error;
    if (!data) throw new Error("conflict");
    return toProduct(data);
  } catch (error) {
    // Las políticas impiden borrar fotos si el servidor ya confirmó la publicación.
    if (uploaded.length) await bucket.remove(uploaded);
    throw error;
  }
}
