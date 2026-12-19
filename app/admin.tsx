"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowLeftRight, Check, ImagePlus, Pencil, Plus, Search, Trash2, UserRound, X } from "lucide-react";
import { backIndexOf, categories, colors, descriptionForDuplicate, galleryOf, lineId, maxColors, maxPhotos, price, swatches, thumbnail, tone, type Photo, type Product, type Size, type Variant } from "./products";
import { deleteGarment, loadStock, saveGarment, type DraftVariant, type Stock } from "./supabase";

type Props = {
  products: Product[];
  verify: () => Promise<boolean>;
  deleted: (id: string) => void;
  published: (product: Product, sold: string[]) => void;
};

const normalize = (value: string) => value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const sizeOptions: Size[] = ["S", "M", "L"];
const isConflict = (err: unknown) => (err instanceof Error && err.message === "conflict") ||
  (!!err && typeof err === "object" && "code" in err && err.code === "23505");
const draftVariant = (v: Variant): DraftVariant => ({
  id: v.id, color: v.color, hex: tone(v), photos: galleryOf(v), backIndex: v.backIndex, model: v.model,
});

const imageTypes = ["image/png", "image/jpeg", "image/webp"];
const validImage = (file: File) => imageTypes.includes(file.type) && file.size > 0 && file.size <= 10485760;

function Preview({ photo }: { photo: Pick<Photo, "src"> | File }) {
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

function ColorPhotos({ variant, singleColor, change, remove }: {
  variant: DraftVariant; singleColor: boolean; change: (next: DraftVariant) => void; remove: () => void;
}) {
  const [error, setError] = useState("");
  const [modelError, setModelError] = useState("");
  const { photos, model } = variant;
  const pair = photos.length === 2;
  const back = backIndexOf(variant.backIndex, photos.length, singleColor);
  const label = variant.color || "personalizado";
  function update(next: DraftVariant["photos"], backIndex = variant.backIndex) {
    setError("");
    change({ ...variant, photos: next, backIndex });
  }
  function makeCover(index: number) {
    if (!index) return;
    if (index === back) {
      const swapped = [...photos];
      [swapped[0], swapped[index]] = [swapped[index], swapped[0]];
      return update(swapped, index);
    }
    const next = [photos[index], ...photos.filter((_, i) => i !== index)];
    update(next, back === null ? variant.backIndex : next.indexOf(photos[back]));
  }
  function removePhoto(index: number) {
    const next = photos.filter((_, i) => i !== index);
    if (back === null) return update(next);
    if (index === 0 && back === 1 && next.length > 1) {
      // Si queda otra foto, úsala de portada para conservar el reverso elegido.
      [next[0], next[1]] = [next[1], next[0]];
    }
    const remaining = next.indexOf(photos[back]);
    update(next, remaining > 0 ? remaining : null);
  }
  function append(files: File[]) {
    if (!files.length) return;
    if (photos.length + files.length > maxPhotos)
      return setError(`Elige menos archivos. Cada color admite hasta ${maxPhotos} fotos.`);
    if (files.some(file => !validImage(file)))
      return setError("Elige imágenes JPG, PNG o WebP de hasta 10 MB cada una.");
    update([...photos, ...files]);
  }
  function setModel(file?: File) {
    if (file && !validImage(file)) return setModelError("Elige una foto de modelo JPG, PNG o WebP de hasta 10 MB.");
    setModelError("");
    change({ ...variant, model: file });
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
      {photos.length > 0 && <div className={pair ? "photo-grid photo-pair" : "photo-grid"}>
        {photos.map((photo, i) => {
          const name = `foto ${i + 1} de ${label}`;
          return (
            <div className="photo-tile" key={photo instanceof File ? photo.name + i : photo.src}>
              <button type="button" className="make-cover" aria-pressed={i === 0}
                aria-label={(i === 0 ? "Portada, " : "Usar como portada la ") + name}
                onClick={() => makeCover(i)}>
                <span className="photo-frame"><Preview photo={photo} /></span>
                {(i === 0 || !pair) && <span className="cover-label">
                  {i === 0 ? <><Check /> Portada</> : "Usar como portada"}
                </span>}
              </button>
              {i !== 0 && (
                <button type="button" className="photo-action" aria-pressed={i === back}
                  aria-label={i === back ? "Quitar contraportada de " + label : "Usar como contraportada la " + name}
                  onClick={() => update(photos, i === back ? null : i)}>
                  {i === back ? <Check /> : <Plus />} Contraportada
                </button>
              )}
              <button type="button" className="icon remove-photo" aria-label={"Quitar " + name}
                onClick={() => removePhoto(i)}><X /></button>
            </div>
          );
        })}
        {(pair || back !== null) && (
          <button type="button" className="photo-action swap-photos" onClick={() => makeCover(back ?? 1)}
            aria-label={back !== null ? "Intercambiar portada y contraportada de " + label : "Cambiar portada de " + label}>
            <ArrowLeftRight /> {back !== null ? "Intercambiar portada y contraportada" : "Usar la segunda foto como portada"}
          </button>
        )}
      </div>}
      {photos.length > 1 && <p className="photo-hint">{back !== null
        ? "Al pasar el ratón se verá la contraportada. Pulsa su etiqueta para desactivar el efecto."
        : "Marca una contraportada para mostrarla al pasar el ratón sobre la prenda."}</p>}
      {photos.length < maxPhotos && <label className="photo-picker">
        <ImagePlus /><span>Añadir fotos</span><small>{photos.length} / {maxPhotos}</small>
        <input type="file" accept={imageTypes.join(",")} multiple aria-label={"Foto " + label}
          onChange={event => {
            append(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = "";
          }} />
      </label>}
      {error && <p role="alert">{error}</p>}
      <div className="model-editor">
        <label className="model-picker">
          {model ? <span className="model-thumb" data-position={model instanceof File ? "center" : model.position}>
            <Preview photo={model} />
          </span> : <UserRound aria-hidden="true" />}
          <span>Foto de modelo<small>{model ? "Todas las tallas" : "Opcional"}</small></span>
          <span className="model-action">{model ? "Cambiar" : "Añadir"}</span>
          <input type="file" accept={imageTypes.join(",")} aria-label={"Foto de modelo de " + label}
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              if (file) setModel(file);
              event.currentTarget.value = "";
            }} />
        </label>
        {model && <button type="button" className="icon" aria-label={"Quitar foto de modelo de " + label}
          onClick={() => setModel()}><X /></button>}
      </div>
      {modelError && <p role="alert">{modelError}</p>}
    </div>
  );
}

function Editor({ item, verify, published, deleted, back }: Omit<Props, "products"> & {
  item: Product | null; back: () => void;
}) {
  const [selected, setSelected] = useState<DraftVariant[]>(() => item?.variants.map(draftVariant) ?? []);
  const [sizes, setSizes] = useState<Size[]>(item?.sizes ?? []);
  const [inventory, setInventory] = useState<"loading" | "ready" | "error">(item?.rowId ? "loading" : "ready");
  const [tracking, setTracking] = useState(false);
  const [units, setUnits] = useState<Record<string, string>>({});
  const [hadStock, setHadStock] = useState(false);
  const columns = sizes.length ? sizes : [undefined];
  useEffect(() => {
    if (!item?.rowId) return;
    let active = true;
    loadStock(item.rowId).then(stock => {
      if (!active) return;
      setTracking(!!stock);
      setHadStock(!!stock);
      setUnits(Object.fromEntries(Object.entries(stock ?? {}).map(([key, qty]) => [key, String(qty)])));
      setInventory("ready");
    }).catch(() => { if (active) setInventory("error"); });
    return () => { active = false; };
  }, [item]);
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
    if (busy || inventory !== "ready" || confirmation.current?.open) return;
    const form = new FormData(event.currentTarget);
    const nombre = String(form.get("nombre")).trim();
    const descripcion = String(form.get("descripcion")).trim();
    const raw = String(form.get("precio")).trim().replace(",", ".");
    const precio = raw ? Number(raw) : null;
    if (!nombre || !descripcion) return setError("Completa el nombre y la descripción.");
    if ((!raw && !item) || (raw && (!/^\d{1,7}(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0)))
      return setError("Escribe un precio positivo con hasta dos decimales.");
    if (!sizes.length && (!item || item.sizes)) return setError("Selecciona al menos una talla.");
    if (!selected.length) return setError("Selecciona al menos un color y añade su foto.");
    const variants = selected.map(v => ({ ...v, color: v.color.trim() }));
    if (variants.some(v => !v.color) || new Set(variants.map(v => normalize(v.color))).size !== variants.length)
      return setError("Cada color debe tener un nombre distinto.");
    const missing = variants.find(v => !v.photos.length);
    if (missing) return setError("Añade al menos una foto para el color " + missing.color + ".");
    const stock: Stock | null = tracking ? {} : null;
    if (stock) {
      for (const variant of variants) for (const size of columns) {
        const key = lineId(variant.id, size);
        const rawUnits = units[key] ?? "";
        if (!/^\d+$/.test(rawUnits) || Number(rawUnits) > 2147483647)
          return setError("Revisa las unidades de " + variant.color + (size ? ", talla " + size : "") + ".");
        stock[key] = Number(rawUnits);
      }
    }
    setError("");
    setOperation("save");
    try {
      if (!await verify()) return setError("No se pudo verificar el permiso para publicar.");
      const saved = await saveGarment(item, {
        nombre, descripcion, tallas: sizes, precio, variants,
        categoria: form.get("categoria") as Product["category"],
      }, stock);
      published(saved, stock ? Object.keys(stock).filter(key => stock[key] === 0) : []);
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
            {sizeOptions.map(size => (
              <label key={size}><input type="checkbox" name="talla" value={size} checked={sizes.includes(size)}
                onChange={e => setSizes(sizeOptions.filter(s => s === size ? e.target.checked : sizes.includes(s)))} />
                <span>{size}</span></label>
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
        <section className="stock-editor" aria-label="Inventario">
          {inventory === "loading" ? <div className="skeleton stock-placeholder" role="status" aria-label="Consultando existencias" />
            : inventory === "error" ? <p role="alert">No se pudo cargar el stock. Vuelve a abrir la prenda antes de guardar.</p>
            : <>
              <label className="stock-toggle">Controlar stock
                <input type="checkbox" role="switch" checked={tracking} onChange={e => setTracking(e.target.checked)} />
              </label>
              {tracking ? <>
                <p>Solo tú y los demás administradores ven las unidades. Escribe 0 para marcar una opción como agotada.</p>
                {!selected.length ? <p>Elige los colores para registrar sus unidades.</p> :
                  !sizes.length && (!item || item.sizes) ? <p>Selecciona las tallas de la prenda.</p> :
                  <table aria-label="Unidades por color y talla">
                    <thead><tr><th scope="col">Color</th>{columns.map(size =>
                      <th scope="col" key={size ?? "U"}>{size ?? "Única"}</th>)}</tr></thead>
                    <tbody>{selected.map((v, i) => {
                      const label = v.color.trim() || "Color " + (i + 1);
                      return <tr key={v.id}>
                        <th scope="row"><span><i style={{ backgroundColor: tone(v) }} />{label}</span></th>
                        {columns.map(size => {
                          const key = lineId(v.id, size);
                          return <td key={key}>
                            <input type="number" inputMode="numeric" min="0" step="1" max="2147483647" required
                              aria-label={"Stock " + label + ", talla " + (size ?? "única")}
                              placeholder="—" value={units[key] ?? ""} data-empty={units[key] === "0"}
                              onChange={e => setUnits({ ...units, [key]: e.target.value })} />
                          </td>;
                        })}
                      </tr>;
                    })}</tbody>
                  </table>}
              </> : <p>{hadStock ? "Al guardar se borrarán las cantidades y todas las opciones quedarán disponibles."
                : "Actívalo para registrar unidades por color y talla."}</p>}
            </>}
        </section>
        {selected.map(v => <ColorPhotos key={v.id} variant={v} singleColor={selected.length === 1}
          change={updated => setSelected(selected.map(s => s.id === v.id ? updated : s))}
          remove={() => setSelected(selected.filter(s => s.id !== v.id))} />)}
      </fieldset>
      {error && <p ref={errorRef} tabIndex={-1} role="alert">{error}</p>}
      <button className="btn" disabled={busy || inventory !== "ready"}>{operation === "save" ? "Guardando…" : item ? "Guardar cambios" : "Publicar prenda"}</button>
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
        }} published={(product, sold) => {
          published(product, sold);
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
            {visible.map(p => {
              const detail = descriptionForDuplicate(products, p, p.variants[0]);
              return <li key={p.id}>
                <button className="inventory-row" onClick={() => open(p)}
                  aria-label={"Editar " + p.name + ", " + p.variants[0].color.toLowerCase() + (detail ? ", " + detail : "")}>
                  <Image src={thumbnail(p.variants[0])} width={60} height={71} alt="" />
                  <span><strong>{p.name}</strong>
                    {detail && <small>{detail}</small>}
                    <small>{p.variants.length === 1 ? p.variants[0].color : p.variants.length + " colores"}{p.sizes && " · " + p.sizes.join(", ")}</small>
                    <span className="inventory-price">{p.cents == null ? "Sin precio" : price(p.cents)}</span>
                  </span>
                  <Pencil />
                </button>
              </li>;
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
