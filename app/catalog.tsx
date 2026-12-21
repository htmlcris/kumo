"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowUp, ArrowDownUp, Check, ChevronDown, LockKeyhole, Plus, Search, ShoppingBag, SlidersHorizontal, UserRound, X } from "lucide-react";
import { Account, useAccount } from "./account";
import { availability, configured, loadProducts } from "./supabase";
import { Brand, Entrance } from "./brand";
import { Cart, useCart } from "./cart";
import { CatalogSkeleton, InventorySkeleton } from "./skeletons";
import { instagram, tiktok } from "./contact";
import { backIndexOf, categories, descriptionForDuplicate, galleryOf, lineId, price, tone, unavailable, type Category, type Color, type Product, type Size, type Variant } from "./products";

const Admin = dynamic(() => import("./admin"), { loading: InventorySkeleton });
const emptyProducts: Product[] = [];
const sortLabels = ["Ordenar por", "Nombre A–Z", "Nombre Z–A"];
const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function Panel({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    const trigger = document.activeElement;
    node.showModal();
    return () => {
      // Cerrar antes de desmontar permite al navegador devolver el foco al botón.
      node.close();
      if (!trigger?.isConnected) document.getElementById("contenido")?.focus();
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="panel-heading" onCancel={close}
      onClick={e => { if (e.target === ref.current) close(); }}>
      <div className="panel">
        <div className="panel-title">
          <h2 id="panel-heading">{title}</h2>
          <button className="icon" onClick={close} aria-label="Cerrar"><X /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

type Selection = { product: Product; variant: Variant };

function Cover({ variant, label, singleColor, sold, eager }: {
  variant: Variant; label: string; singleColor: boolean; sold: boolean; eager: boolean;
}) {
  const [ready, setReady] = useState(!configured);
  const [loadedBack, setLoadedBack] = useState("");
  const photos = galleryOf(variant);
  const photo = photos[0];
  const backIndex = backIndexOf(variant.backIndex, photos.length, singleColor);
  const back = !sold && backIndex !== null ? photos[backIndex] : undefined;
  const front = (
    <picture className={singleColor && !photo.path ? "product-image mono" : "product-image"} aria-busy={!ready}>
      {!photo.path && <source srcSet={`/prendas/${variant.id}-360.webp 360w, /prendas/${variant.id}-640.webp 640w, /prendas/${variant.id}.webp 757w`}
        sizes="(max-width: 760px) 46vw, (max-width: 1000px) 30vw, (max-width: 1960px) 22vw, 430px" />}
      <Image src={photo.src} alt={label} width={757} height={897} loading={eager ? "eager" : "lazy"}
        onLoad={() => setReady(true)} onError={() => setReady(true)} />
    </picture>
  );
  if (!back || back.src === photo.src) return front;
  return (
    <span className="cover-pair">
      {front}
      {ready && <Image key={back.src} className="cover-back" src={back.src} alt="" width={757} height={897}
        loading="lazy" fetchPriority="low" data-ready={loadedBack === back.src}
        onLoad={() => setLoadedBack(back.src)} onError={() => setLoadedBack("")} />}
    </span>
  );
}

function Gallery({ variant, name, multiple }: { variant: Variant; name: string; multiple: boolean }) {
  const [index, setIndex] = useState(0);
  const photos = galleryOf(variant);
  const label = name + ", " + variant.color;
  const description = photos.length > 1 ? `${label}, foto ${index + 1} de ${photos.length}` : label;
  return (
    <>
      <Image className={multiple || photos[index].path ? "detail variant-photo" : "detail"}
        src={photos[index].src} width={757} height={897} alt={description} loading="eager" />
      {photos.length > 1 && (
        <div className="gallery-strip" role="group" aria-label={"Fotos de " + label}>
          {photos.map(({ src }, i) => (
            <button key={src} type="button" aria-pressed={index === i}
              aria-label={`Ver foto ${i + 1} de ${photos.length}, ${variant.color}`} onClick={() => setIndex(i)}>
              <Image src={src} width={48} height={57} alt="" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function ProductDetails({ selection, add, soldOut, limited }: {
  selection: Selection; add: (id: string, size?: Size) => void; soldOut: ReadonlySet<string>;
  limited: ReadonlySet<string>;
}) {
  const { product } = selection;
  const [variant, setVariant] = useState(selection.variant);
  const [size, setSize] = useState<Size>();
  const { id, color, model } = variant;
  const multiple = product.variants.length > 1;
  const sold = unavailable(product, variant, soldOut);
  const needsSize = !!product.sizes && (!size || soldOut.has(lineId(id, size)));
  const atLimit = limited.has(lineId(id, size));
  return (
    <>
      <div className={sold ? "gallery-unavailable" : undefined}>
        <Gallery key={id} variant={variant} name={product.name} multiple={multiple} />
      </div>
      {product.cents != null && <p className="detail-price">{price(product.cents)}</p>}
      {multiple ? (
        <fieldset className="options">
          <legend>Color <span>{color}</span></legend>
          <div className="swatches">
            {product.variants.map(option => {
              const disabled = unavailable(product, option, soldOut);
              const label = disabled ? option.color + ", agotado" : option.color;
              return <label key={option.id} title={label}>
                <input type="radio" name="color" aria-label={label} checked={option.id === id && !disabled}
                  disabled={disabled} onChange={() => {
                    if (size && soldOut.has(lineId(option.id, size))) setSize(undefined);
                    setVariant(option);
                  }} />
                <span style={{ backgroundColor: tone(option) }} />
              </label>;
            })}
          </div>
        </fieldset>
      ) : <p className="detail-color">{color} · Unisex</p>}
      {product.sizes && (
        <fieldset className="options">
          <legend>Talla</legend>
          <div className="sizes">
            {product.sizes.map(value => (
              <label key={value}>
                <input type="radio" name="talla" disabled={soldOut.has(lineId(id, value))}
                  checked={!needsSize && size === value} onChange={() => setSize(value)} />
                <span>{value}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {!multiple && <p>{product.detail}</p>}
      <button className="btn" aria-live="polite" disabled={sold || needsSize || atLimit} onClick={() => add(id, size)}>
        {sold ? "Agotado" : needsSize ? "Elige una talla" : atLimit ? "Máximo en el carrito" : <><ShoppingBag /> Añadir al carrito</>}
      </button>
      {multiple && <p className="variant-description">{product.detail}</p>}
      {model && (
        <div key={id} className="model-photo" data-position={model.position}>
          <Image src={model.src} width={model.stored?.ancho ?? (model.position === "center" ? 728 : 1024)}
            height={model.stored?.alto ?? 1536}
            alt={`Modelo con ${product.name.toLowerCase()} ${color.toLowerCase()}`} />
        </div>
      )}
      {product.campaign && id === product.id && <Image className="campaign" src={product.campaign} width={1672} height={941} alt="Camiseta Spider vista de espaldas" />}
    </>
  );
}

function Social() {
  return (
    <div className="social">
      <a className="icon" href={instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram (nueva pestaña)">
        <Image src="/social/instagram.svg" alt="" width={21} height={21} loading="lazy" />
      </a>
      <a className="icon" href={tiktok} target="_blank" rel="noopener noreferrer" aria-label="TikTok (nueva pestaña)">
        <Image src="/social/tiktok.svg" alt="" width={19} height={22} loading="lazy" />
      </a>
    </div>
  );
}

export default function Catalog({ products: local }: { products: Product[] }) {
  const [items, setItems] = useState<Product[] | null>(configured ? null : local);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [soldOut, setSoldOut] = useState<Set<string>>(() => new Set());
  const checkVersion = useRef(0);
  const refresh = useCallback(async (order?: Record<string, number>) => {
    const version = ++checkVersion.current;
    const status = await availability(order);
    if (version === checkVersion.current) setSoldOut(new Set(status.agotados));
    return status;
  }, []);
  const products = items ?? emptyProducts;
  const palette = useMemo(() => {
    const choices = new Map<string, string>();
    for (const product of products) {
      for (const variant of product.variants) choices.set(variant.color, tone(variant));
    }
    return choices;
  }, [products]);
  const account = useAccount();
  const [screen, setScreen] = useState<"cuenta" | "panel" | null>(null);
  useEffect(() => {
    let active = true;
    Promise.all([loadProducts(local), refresh()]).then(([rows]) => {
      if (!active) return;
      setItems(rows);
      setFailed(false);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt, local, refresh]);
  useEffect(() => {
    if (!account.admin && screen === "panel") setScreen("cuenta");
  }, [account.admin, screen]);
  const [category, setCategory] = useState<Category>("Todo");
  const [filterColors, setFilterColors] = useState<Color[]>([]);
  function toggleColor(color: Color) {
    setFilterColors(current => current.includes(color)
      ? current.filter(c => c !== color) : [...current, color]);
  }
  const [sort, setSort] = useState(0);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [filters, setFilters] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const cart = useCart(products, soldOut, refresh);
  const { sync: syncCart, total, adding } = cart;
  const searchButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!configured || !items || screen === "panel" || adding) return;
    const sync = () => {
      // Ante una interrupción conservamos los bloqueos. Comprar vuelve a consultar.
      if (!document.hidden) void syncCart().catch(() => {});
    };
    if (cartOpen || selection || total) sync();
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    const timer = window.setInterval(sync, 30000);
    return () => {
      ++checkVersion.current;
      window.clearInterval(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [items, cartOpen, selection, screen, syncCart, total, adding]);

  function addToCart(id: string, size?: Size) {
    const key = lineId(id, size);
    if (soldOut.has(key) || cart.limited.has(key) || cart.adding) return;
    void cart.add(key);
    setSelection(null);
    setCartOpen(true);
  }

  function reset() {
    setCategory("Todo");
    setFilterColors([]);
    setQuery("");
    setSearching(false);
    setSort(0);
  }

  function closeSearch() {
    setSearching(false);
    setQuery("");
    searchButton.current?.focus();
  }

  const words = normalize(query.trim()).split(/\s+/);
  const visible = products.flatMap(product => {
    if (category !== "Todo" && product.category !== category) return [];
    const matches = product.variants.filter(option =>
      (!filterColors.length || filterColors.includes(option.color)) &&
      words.every(word => normalize(product.name + " " + option.color + " " + product.category).includes(word))
    );
    const variant = matches.find(option => !unavailable(product, option, soldOut)) ?? matches[0];
    return variant ? [{ product, variant }] : [];
  });
  if (sort) visible.sort((a, b) => a.product.name.localeCompare(b.product.name, "es") * (sort === 1 ? 1 : -1));

  return (
    <div id="catalogo">
      <Entrance />
      <header className="header">
        <div className="wrap topbar">
          <nav aria-label="Categorías">
            {categories.map(name => (
              <button key={name} aria-pressed={category === name}
                onClick={() => setCategory(name)}>{name === "Todo" ? "Todas" : name}</button>
            ))}
          </nav>
          <a href="#catalogo" className="home" onClick={() => reset()} aria-label="KUMO, inicio">
            <Brand />
          </a>
          <div className="actions">
            <Social />
            <button className="icon search-trigger" ref={searchButton} aria-expanded={searching}
              aria-label="Buscar prendas" onClick={() => searching ? closeSearch() : setSearching(true)}>
              <Search />
            </button>
            <button className="icon account-trigger" aria-label={account.user ? "Mi cuenta" : "Iniciar sesión"}
              aria-haspopup="dialog" title={account.user ? "Mi cuenta" : "Iniciar sesión"}
              onClick={() => { setScreen("cuenta"); if (account.user) void account.verify(); }}>
              <UserRound />
            </button>
            <button className="cart-trigger" disabled={!items} aria-label={items ? "Carrito, " + cart.count : "Carrito"} aria-haspopup="dialog"
              onClick={() => setCartOpen(true)}>
              <ShoppingBag />
              <span className="cart-label">Carrito</span>
              {items ? <span className="cart-count" key={cart.total}>{cart.total}</span>
                : <span className="count-placeholder" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      <main id="contenido" tabIndex={-1}>
        <section className="hero" data-enter="" aria-labelledby="catalog-title">
          <div className="wrap">
            <div className="toolbar">
              <h1 id="catalog-title">Catálogo
              </h1>
              <div className="tools">
                <button disabled={!items} onClick={() => setFilters(true)} aria-haspopup="dialog" className="filter-trigger">
                  <SlidersHorizontal />Filtros{filterColors.length > 0 && ` (${filterColors.length})`}
                </button>
                <label className="sort">
                  <select aria-label="Ordenar por" value={sort} onChange={e => setSort(Number(e.target.value))}>
                    {sortLabels.map((label, i) => <option key={label} value={i}>{i === 0 && sort !== 0 ? "Orden original" : label}</option>)}
                  </select>
                  <ChevronDown /><ArrowDownUp className="sort-mobile" />
                </label>
              </div>
            </div>
            {failed && <p className="load-error" role="status">No se pudo cargar todo el catálogo. <button className="retry"
              onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Reintentar</button></p>}
            {searching && (
              <div className="search">
                <Search />
                <input type="search" value={query} onChange={e => setQuery(e.target.value)}
                  placeholder="Buscar por prenda, diseño o color" aria-label="Buscar prendas" autoFocus
                  onKeyDown={e => { if (e.key === "Escape") closeSearch(); }} />
                <button className="icon" onClick={closeSearch} aria-label="Cerrar búsqueda"><X /></button>
              </div>
            )}
            {filterColors.length > 0 && <div className="active-filters">
              {filterColors.map(color => <button key={color} className="remove-filter" onClick={() => toggleColor(color)}
                aria-label={"Quitar filtro " + color}>{color}<X /></button>)}
            </div>}
            {!items ? (failed ? null : <CatalogSkeleton />) : visible.length > 0 ? (
              <ul className="products">
                {visible.map(({ product, variant }, i) => {
                  const detail = descriptionForDuplicate(products, product, variant);
                  const label = product.name + ", " + variant.color.toLowerCase() + (detail ? ", " + detail : "");
                  const sold = unavailable(product, variant, soldOut);
                  const choose = !!product.sizes || product.variants.length > 1;
                  const quickLabel = product.variants.length > 1 ? "Elegir color y talla de " + (detail ? label : product.name)
                    : product.sizes ? "Elegir talla de " + label : "Añadir al carrito " + label;
                  const open = () => setSelection({ product, variant });
                  return (
                    <li key={product.id}>
                      <button className="product" disabled={sold} aria-label={sold ? label + ", agotado" : "Ver " + label}
                        aria-haspopup={sold ? undefined : "dialog"} onClick={open}>
                        <Cover key={galleryOf(variant)[0].src} variant={variant} label={label}
                          singleColor={product.variants.length === 1} sold={sold} eager={i < 6} />
                        {sold && <span className="sold-out"><LockKeyhole aria-hidden="true" />Agotado</span>}
                        <span className="product-text">
                          <strong>{product.name}</strong>
                          {product.variants.length > 1 && !filterColors.length && !query.trim() ? (
                            <span className="color-preview" aria-hidden="true">
                              {product.variants.slice(0, 5).map(option => <span key={option.id}
                                className={unavailable(product, option, soldOut) ? "unavailable-color" : undefined}
                                style={{ backgroundColor: tone(option) }} />)}
                              {product.variants.length > 5 && <small>+{product.variants.length - 5}</small>}
                            </span>
                          ) : <span>{variant.color}</span>}
                          {product.cents != null && <b className="price">{price(product.cents)}</b>}
                        </span>
                      </button>
                      {!sold && <button className="icon quick-add" aria-label={quickLabel}
                        disabled={!choose && cart.limited.has(variant.id)}
                        aria-haspopup="dialog" onClick={choose ? open : () => addToCart(variant.id)}>
                        <Plus />
                      </button>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="empty">
                <h2>No encontramos prendas</h2>
                <p>Prueba con otra búsqueda o quita los filtros.</p>
                <button className="btn" onClick={() => reset()}>Ver catálogo</button>
              </div>
            )}
          </div>
        </section>
      </main>
      <footer className="wrap"><span>© KUMO</span><Social /><a href="#catalogo">Volver arriba <ArrowUp /></a></footer>

      {screen === "cuenta" && (
        <Panel title={account.user ? "Mi cuenta" : "Iniciar sesión"} close={() => setScreen(null)}>
          <Account account={account} close={() => setScreen(null)} openAdmin={async () => {
            if (await account.verify()) setScreen(current => current === "cuenta" ? "panel" : current);
          }} />
        </Panel>
      )}
      {screen === "panel" && account.admin && (
        <Panel title="Panel de control" close={() => setScreen(null)}>
          {items ? <Admin products={items} verify={account.verify} published={(product, sold) => {
            setSoldOut(previous => {
              const next = new Set(previous);
              for (const variant of product.variants) {
                for (const size of product.sizes ?? [undefined]) next.delete(lineId(variant.id, size));
              }
              for (const id of sold) next.add(id);
              return next;
            });
            setItems(current => current?.some(item => item.id === product.id)
              ? current.map(item => item.id === product.id ? product : item) : [product, ...(current ?? [])]);
            reset();
          }} deleted={id => {
            setItems(current => current?.filter(item => item.id !== id) ?? null);
            reset();
          }} /> : failed ? <p role="status">Cierra el panel y vuelve a cargar el catálogo.</p> : <InventorySkeleton />}
        </Panel>
      )}

      {filters && (
        <Panel title="Filtros" close={() => setFilters(false)}>
          <fieldset>
            <legend>Color</legend>
            {Array.from(palette, ([c, hex]) => (
              <button className="choice" key={c} aria-pressed={filterColors.includes(c)} onClick={() => toggleColor(c)}>
                <span style={{ backgroundColor: hex }} />{c}{filterColors.includes(c) && <Check />}
              </button>
            ))}
          </fieldset>
          <button className="btn" onClick={() => setFilters(false)}>Ver resultados ({visible.length})</button>
          <button className="clear" disabled={!filterColors.length} onClick={() => setFilterColors([])}>Quitar filtros</button>
        </Panel>
      )}
      {selection && (
        <Panel title={selection.product.name} close={() => setSelection(null)}>
          <ProductDetails selection={selection} add={addToCart} soldOut={soldOut} limited={cart.limited} />
        </Panel>
      )}
      {cartOpen && (
        <Panel title="Carrito" close={() => setCartOpen(false)}>
          <Cart cart={cart} check={refresh} close={() => setCartOpen(false)} />
        </Panel>
      )}
    </div>
  );
}

