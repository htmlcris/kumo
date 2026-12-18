"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Check, ImagePlus, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { categories, colors, galleryOf, maxColors, maxPhotos, price, swatches, thumbnail, tone, type Photo, type Product, type Size, type Variant } from "./products";
import { deleteGarment, saveGarment, type DraftVariant } from "./supabase";

type Props = {
  products: Product[];
  verify: () => Promise<boolean>;
  deleted: (id: string) => void;
  published: (product: Product) => void;
};

const normalize = (value: string) => value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const isConflict = (err: unknown) => (err instanceof Error && err.message === "conflict") ||
  (!!err && typeof err === "object" && "code" in err && err.code === "23505");
const draftVariant = (v: Variant): DraftVariant => ({
  id: v.id, color: v.color, hex: tone(v), photos: galleryOf(v),
});

function Preview({ photo }: { photo: Photo | File }) {
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!(photo instanceof File)) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const src = photo instanceof File ? preview : photo.src;
  return src ? <Image unoptimized src={src} width={100} height={118} alt="" /> : null;
}

function ColorPhotos({ variant, change, remove }: {
  variant: DraftVariant; change: (next: DraftVariant) => void; remove: () => void;
}) {
  const [error, setError] = useState("");
  const { photos } = variant;
  const label = variant.color || "personalizado";
  function update(next: DraftVariant["photos"]) {
    setError("");
    change({ ...variant, photos: next });
  }
  function append(files: File[]) {
    if (!files.length) return;
    if (photos.length + files.length > maxPhotos)
      return setError(`Elige menos archivos. Cada color admite hasta ${maxPhotos} fotos.`);
    if (files.some(file => !["image/png","image/jpeg","image/webp"].includes(file.type) || !file.size || file.size > 10485760))
      return setError("Elige imágenes JPG, PNG o WebP de hasta 10 MB cada una.");
    update([...photos, ...files]);
  }
  return (
    <div className="variant-editor">
      <div className="variant-line">
        <input className="tone" type="color" aria-label={"Tono " + label}
          value={tone(variant)} onChange={e => change({ ...variant, hex: e.target.value })} />
        <input type="text" aria-label="Nombre del color" value={variant.color} required maxLength={32}
          placeholder="Nombre del color" onChange={e => change({ ...variant, color: e.target.value })} />
        <button type="button" className="icon" aria-label={"Quitar color " + label} onClick={remove}><X /></button>
      </div>
      {photos.length > 0 && <div className="photo-grid">
        {photos.map((photo, i) => {
          const others = photos.filter((_, index) => index !== i);
          const name = `foto ${i + 1} de ${label}`;
          return (
            <div className="photo-tile" key={photo instanceof File ? photo.name + i : photo.src}>
              <button type="button" className="make-cover" aria-pressed={i === 0}
                aria-label={(i === 0 ? "Portada, " : "Usar como portada la ") + name}
                onClick={() => { if (i) update([photo, ...others]); }}>
                <Preview photo={photo} />
                <span>{i === 0 ? <><Check /> Portada</> : "Usar portada"}</span>
              </button>
              <button type="button" className="icon remove-photo" aria-label={"Quitar " + name}
                onClick={() => update(others)}><X /></button>
            </div>
          );
        })}
      </div>}
      {photos.length < maxPhotos && <label className="photo-picker">
        <ImagePlus /><span>Añadir fotos</span><small>{photos.length} / {maxPhotos}</small>
        <input type="file" accept="image/png,image/jpeg,image/webp" multiple aria-label={"Foto " + label}
          onChange={event => {
            append(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = "";
          }} />
      </label>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Editor({ item, verify, published, deleted, back }: Omit<Props, "products"> & {
  item: Product | null; back: () => void;
}) {
  const [selected, setSelected] = useState<DraftVariant[]>(() => item?.variants.map(draftVariant) ?? []);
  const [operation, setOperation] = useState<"save" | "delete" | null>(null);
  const busy = operation !== null;
  const confirmation = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  function add(color = "") {
    const initial = item?.variants.find(v => v.color === color && !selected.some(s => s.id === v.id));
    const next = initial ? draftVariant(initial)
      : { id: crypto.randomUUID(), color, hex: swatches[color] ?? "#555555", photos: [] };
    setSelected([...selected, next]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || confirmation.current?.open) return;
    const form = new FormData(event.currentTarget);
    const nombre = String(form.get("nombre")).trim();
    const descripcion = String(form.get("descripcion")).trim();
    const raw = String(form.get("precio")).trim().replace(",", ".");
    const precio = raw ? Number(raw) : null;
    const tallas = form.getAll("talla") as Size[];
    if (!nombre || !descripcion) return setError("Completa el nombre y la descripción.");
    if ((!raw && !item) || (raw && (!/^\d{1,7}(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0)))
      return setError("Escribe un precio positivo con hasta dos decimales.");
    if (!tallas.length && (!item || item.sizes)) return setError("Selecciona al menos una talla.");
    if (!selected.length) return setError("Selecciona al menos un color y añade su foto.");
    const variants = selected.map(v => ({ ...v, color: v.color.trim() }));
    if (variants.some(v => !v.color) || new Set(variants.map(v => normalize(v.color))).size !== variants.length)
      return setError("Cada color debe tener un nombre distinto.");
    const missing = variants.find(v => !v.photos.length);
    if (missing) return setError("Añade al menos una foto para el color " + missing.color + ".");
    setError("");
    setOperation("save");
    try {
      if (!await verify()) return setError("No se pudo verificar el permiso para publicar.");
      const saved = await saveGarment(item, {
        nombre, descripcion, tallas, precio, variants,
        categoria: form.get("categoria") as Product["category"],
      });
      published(saved);
    } catch (err) {
      setError(isConflict(err) ? "La prenda ya cambió. Recarga el catálogo antes de volver a editar."
        : "No se pudo confirmar el guardado. Revisa las fotos y la conexión antes de reintentar.");
    } finally {
      setOperation(null);
    }
  }

  async function confirmDelete() {
    if (!item || busy) return;
    setError("");
    setOperation("delete");
    try {
      if (!await verify()) return setError("No se pudo verificar el permiso para eliminar.");
      await deleteGarment(item);
      deleted(item.id);
    } catch (err) {
      setError(isConflict(err) ? "La prenda ya cambió. Recarga el catálogo antes de eliminarla."
        : "No se pudo confirmar la eliminación. Recarga el catálogo y revisa tu conexión.");
    } finally {
      confirmation.current?.close();
      setOperation(null);
    }
  }

  return (
    <form className="editor" onSubmit={submit} aria-busy={busy}>
      <button type="button" className="inventory-back" onClick={back} disabled={busy}><ArrowLeft /> Mis prendas</button>
      <fieldset disabled={busy} className="editor-fields">
        <legend>{item ? "Editar prenda" : "Nueva prenda"}</legend>
        <label>Nombre<input name="nombre" defaultValue={item?.name} maxLength={60} required /></label>
        <div className="item-fields">
          <label>Categoría
            <select name="categoria" required defaultValue={item?.category ?? ""}>
              <option value="" disabled>Selecciona</option>
              {categories.slice(1).map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label>Precio (USD)
            <input type="text" inputMode="decimal" name="precio" placeholder="0.00" required={!item}
              defaultValue={item?.cents != null ? (item.cents / 100).toFixed(2) : ""} />
          </label>
        </div>
        <label>Descripción<textarea rows={3} name="descripcion" defaultValue={item?.detail} maxLength={500} required /></label>
        <fieldset className="options">
          <legend>Tallas</legend>
          <div className="sizes">
            {(["S", "M", "L"] as const).map(size => (
              <label key={size}><input type="checkbox" name="talla" value={size} defaultChecked={item?.sizes?.includes(size)} /><span>{size}</span></label>
            ))}
          </div>
        </fieldset>
        <fieldset className="options garment-colors">
          <legend>Colores y fotos <span>{selected.length} / {maxColors}</span></legend>
          <div className="swatches">
            {colors.map(color => {
              const active = selected.find(v => normalize(v.color) === normalize(color));
              return (
                <label key={color} title={color}>
                  <input type="checkbox" aria-label={color} checked={!!active} disabled={!active && selected.length >= maxColors}
                    onChange={() => active ? setSelected(selected.filter(v => v.id !== active.id)) : add(color)} />
                  <span style={{ backgroundColor: active?.hex ?? swatches[color] }} />
                </label>
              );
            })}
          </div>
          <button type="button" className="custom-color" disabled={selected.length >= maxColors} onClick={() => add()}>
            <Plus /> Otro color
          </button>
          <p>Elige hasta {maxColors} colores y añade de 1 a {maxPhotos} fotos por color. JPG, PNG o WebP de hasta 10 MB cada una.</p>
        </fieldset>
        {selected.map(v => <ColorPhotos key={v.id} variant={v}
          change={updated => setSelected(selected.map(s => s.id === v.id ? updated : s))}
          remove={() => setSelected(selected.filter(s => s.id !== v.id))} />)}
      </fieldset>
      {error && <p ref={errorRef} tabIndex={-1} role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{operation === "save" ? "Guardando…" : item ? "Guardar cambios" : "Publicar prenda"}</button>
      {item && <>
        <button type="button" className="delete-garment" disabled={busy}
          onClick={() => confirmation.current?.showModal()}><Trash2 /> Eliminar prenda</button>
        <dialog className="delete-confirm" ref={confirmation} aria-labelledby="confirm-title"
          aria-describedby="confirm-message" onCancel={event => { if (busy) event.preventDefault(); }}>
          <h3 id="confirm-title">¿Eliminar esta prenda?</h3>
          <p id="confirm-message">Se eliminará <strong>{item.name}</strong> del catálogo con todos sus colores y fotos. Esta acción no se puede deshacer.</p>
          <div>
            <button type="button" disabled={busy} onClick={() => confirmation.current?.close()}>Cancelar</button>
            <button type="button" className="btn" disabled={busy} onClick={confirmDelete}>
              {operation === "delete" ? "Eliminando…" : "Sí, eliminar"}
            </button>
          </div>
        </dialog>
      </>}
    </form>
  );
}

export default function Admin({ products, verify, published, deleted }: Props) {
  const [editing, setEditing] = useState<Product | null | undefined>(undefined);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current?.closest("dialog")?.scrollTo(0, 0);
  }, [editing]);
  const visible = products.filter(p => normalize([p.name, p.category, ...p.variants.map(v => v.color)].join(" ")).includes(normalize(query)));
  function open(item: Product | null) {
    setNotice("");
    setEditing(item);
  }

  return (
    <div ref={root}>
      {editing !== undefined ? (
        <Editor item={editing} verify={verify} back={() => setEditing(undefined)} deleted={id => {
          deleted(id);
          setNotice("Prenda eliminada");
          setQuery("");
          setEditing(undefined);
        }} published={product => {
          published(product);
          setNotice(editing ? "Cambios guardados" : "Prenda publicada");
          setQuery("");
          setEditing(undefined);
        }} />
      ) : (
        <div className="inventory">
          <button className="btn" onClick={() => open(null)}><Plus /> Nueva prenda</button>
          {notice && <p className="save-notice" role="status"><Check />{notice}</p>}
          <label className="inventory-search"><Search />
            <input type="search" aria-label="Buscar en mis prendas" placeholder="Buscar por nombre, categoría o color"
              value={query} onChange={e => setQuery(e.target.value)} />
          </label>
          <h3>Mis prendas <span>({visible.length})</span></h3>
          {visible.length === 0 && <p>No hay prendas que coincidan con tu búsqueda.</p>}
          <ul>
            {visible.map(p => (
              <li key={p.id}>
                <button className="inventory-row" onClick={() => open(p)} aria-label={"Editar " + p.name + ", " + p.variants[0].color.toLowerCase()}>
                  <Image src={thumbnail(p.variants[0])} width={60} height={71} alt="" />
                  <span><strong>{p.name}</strong>
                    <small>{p.variants.length === 1 ? p.variants[0].color : p.variants.length + " colores"}{p.sizes && " · " + p.sizes.join(", ")}</small>
                    <span className="inventory-price">{p.cents == null ? "Sin precio" : price(p.cents)}</span>
                  </span>
                  <Pencil />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
