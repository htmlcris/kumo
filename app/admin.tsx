"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Check, ImagePlus, Pencil, Plus, Search, X } from "lucide-react";
import { categories, colors, price, swatches, tone, type Product, type Size, type Variant } from "./products";
import { saveGarment } from "./supabase";

type Props = {
  products: Product[];
  verify: () => Promise<boolean>;
  published: (product: Product) => void;
};

const normalize = (value: string) => value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const thumbnail = (v: Variant) => v.photo ?? "/prendas/" + v.id + "-360.webp";

function ColorPhoto({ variant, existing, change, remove }: {
  variant: Variant; existing?: Variant; change: (next: Variant) => void; remove: () => void;
}) {
  const [preview, setPreview] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const src = preview || (existing && thumbnail(existing));
  const label = variant.color || "personalizado";
  return (
    <div className="variant-editor">
      <div className="variant-line">
        <input className="tone" type="color" aria-label={"Tono " + label}
          value={tone(variant)} onChange={e => change({ ...variant, hex: e.target.value })} />
        <input type="text" aria-label="Nombre del color" value={variant.color} required maxLength={32}
          placeholder="Nombre del color" onChange={e => change({ ...variant, color: e.target.value })} />
        <button type="button" className="icon" aria-label={"Quitar color " + label} onClick={remove}><X /></button>
      </div>
      <label className="photo-picker">
        {src ? <Image unoptimized src={src} width={49} height={58} alt="" /> : <ImagePlus />}
        <span>{src ? "Cambiar foto" : "Subir foto"}</span>
        <input name={"foto-" + variant.id} type="file" accept="image/png,image/jpeg,image/webp" required={!existing}
          aria-label={"Foto " + label} onChange={event => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            const valid = file && ["image/png","image/jpeg","image/webp"].includes(file.type) && file.size <= 10485760;
            input.setCustomValidity(file && !valid ? "Elige una imagen JPG, PNG o WebP de hasta 10 MB." : "");
            input.reportValidity();
            setPreview(valid ? URL.createObjectURL(file) : "");
          }} />
      </label>
    </div>
  );
}

function Editor({ item, verify, published, back }: Pick<Props, "verify" | "published"> & {
  item: Product | null; back: () => void;
}) {
  const [selected, setSelected] = useState<Variant[]>(() => item?.variants.map(v => ({ ...v, hex: tone(v) })) ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  function add(color = "") {
    const initial = item?.variants.find(v => v.color === color && !selected.some(s => s.id === v.id));
    const next = initial ? { ...initial, hex: tone(initial) }
      : { id: crypto.randomUUID(), color, hex: swatches[color] ?? "#555555" };
    setSelected([...selected, next]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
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
    const photos = variants.map(v => {
      const file = form.get("foto-" + v.id);
      return file instanceof File && file.size > 0 ? file : null;
    });
    if (variants.some((v, i) => !photos[i] && !item?.variants.some(old => old.id === v.id)))
      return setError("Sube una foto por cada color nuevo.");
    setError("");
    setBusy(true);
    try {
      if (!await verify()) return setError("No se pudo verificar el permiso para publicar.");
      const saved = await saveGarment(item, {
        nombre, descripcion, tallas, precio, variants,
        categoria: form.get("categoria") as Product["category"],
      }, photos);
      published(saved);
    } catch (err) {
      const conflict = (err instanceof Error && err.message === "conflict") ||
        (err && typeof err === "object" && "code" in err && err.code === "23505");
      setError(conflict ? "La prenda ya cambió. Recarga el catálogo antes de volver a editar."
        : "No se pudo confirmar el guardado. Revisa las fotos y la conexión antes de reintentar.");
    } finally {
      setBusy(false);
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
          <legend>Colores y fotos</legend>
          <div className="swatches">
            {colors.map(color => {
              const active = selected.find(v => v.color === color && v.hex === swatches[color]);
              return (
                <label key={color} title={color}>
                  <input type="checkbox" aria-label={color} checked={!!active} disabled={!active && selected.length >= 6}
                    onChange={() => active ? setSelected(selected.filter(v => v.id !== active.id)) : add(color)} />
                  <span style={{ backgroundColor: swatches[color] }} />
                </label>
              );
            })}
          </div>
          <button type="button" className="custom-color" disabled={selected.length >= 6} onClick={() => add()}>
            <Plus /> Otro color
          </button>
          <p>Hasta seis colores. Sube una foto JPG, PNG o WebP de hasta 10 MB por color.</p>
        </fieldset>
        {selected.map(v => <ColorPhoto key={v.id} variant={v}
          existing={item?.variants.find(old => old.id === v.id)}
          change={updated => setSelected(selected.map(s => s.id === v.id ? updated : s))}
          remove={() => setSelected(selected.filter(s => s.id !== v.id))} />)}
      </fieldset>
      {error && <p ref={errorRef} tabIndex={-1} role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "Guardando…" : item ? "Guardar cambios" : "Publicar prenda"}</button>
    </form>
  );
}

export default function Admin({ products, verify, published }: Props) {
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
        <Editor item={editing} verify={verify} back={() => setEditing(undefined)} published={product => {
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
