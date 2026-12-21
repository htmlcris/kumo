"use client";

import Image from "next/image";
import { ArrowUpRight, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { orderLink } from "./contact";
import { lineId, price, thumbnail, type Product } from "./products";
import { configured, type availability } from "./supabase";

type Quantities = Record<string, number>;
const cartKey = "kumo:carrito";

type Check = typeof availability;
const checkError = "No pudimos comprobar la disponibilidad. Inténtalo de nuevo.";

export function useCart(products: Product[], soldOut: ReadonlySet<string>, check: Check) {
  const [quantities, setQuantities] = useState<Quantities>({});
  const [limited, setLimited] = useState<Set<string>>(() => new Set());
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState("");
  const pendingAdd = useRef(false);
  const version = useRef(0);
  const [sessionOnly, setSessionOnly] = useState(false);
  const options = useMemo(() => products.flatMap(product =>
    product.variants.flatMap(variant => (product.sizes ?? [undefined]).map(size => ({
      id: lineId(variant.id, size), image: thumbnail(variant),
      name: product.name, color: variant.color, size, cents: product.cents,
      mono: !variant.gallery?.[0].path && product.variants.length === 1,
    })))
  ), [products]);

  useEffect(() => {
    function readCart() {
      try {
        const stored = JSON.parse(localStorage.getItem(cartKey) ?? "{}");
        const next: Quantities = {};
        // Conservar también las líneas remotas mientras se carga el catálogo.
        for (const id of Object.keys(stored ?? {})) {
          const qty = stored[id];
          if (Number.isSafeInteger(qty) && qty > 0) next[id] = qty;
        }
        ++version.current;
        setLimited(new Set());
        setNotice("");
        setQuantities(next);
      } catch {
        setSessionOnly(true);
      }
    }
    function sync(event: StorageEvent) {
      if (event.key === cartKey || event.key === null) readCart();
    }
    readCart();
    window.addEventListener("storage", sync);
    return () => {
      ++version.current;
      window.removeEventListener("storage", sync);
    };
  }, []);

  const save = useCallback((next: Quantities) => {
    ++version.current;
    setQuantities(next);
    try {
      localStorage.setItem(cartKey, JSON.stringify(next));
      setSessionOnly(false);
    } catch {
      setSessionOnly(true);
    }
  }, []);

  const selected = useMemo(() => options.filter(item => quantities[item.id] > 0)
    .map(item => ({ ...item, quantity: quantities[item.id] })), [options, quantities]);
  const order = useMemo(() => Object.fromEntries(selected.map(item => [item.id, item.quantity])), [selected]);

  // La RPC solo responde si el pedido cabe. Comprobar una unidad más permite
  // desactivar el botón sin descargar las existencias privadas.
  const sync = useCallback(async (excess?: string[]) => {
    if (pendingAdd.current) return;
    const request = ++version.current;
    if (!excess) {
      const probe = Object.fromEntries(Object.entries(order).map(([id, qty]) => [id, qty + 1]));
      const { insuficientes } = await check(probe);
      if (version.current !== request) return;
      setLimited(new Set(insuficientes));
      if (!insuficientes.some(id => order[id] > 1)) return;
      excess = (await check(order)).insuficientes;
    }

    // Una reducción de stock puede invalidar un carrito guardado. Ajustar
    // solo las líneas afectadas, sin superar nunca lo que se había pedido.
    if (version.current !== request || !excess.length) return;
    const next = { ...quantities };
    const high = { ...order };
    for (const id of excess) next[id] = 1;
    while (excess.some(id => high[id] - next[id] > 1)) {
      const trial = Object.fromEntries(excess.map(id => [id, next[id] + Math.floor((high[id] - next[id]) / 2)]));
      const result = await check(trial);
      if (version.current !== request) return;
      for (const id of excess) {
        if (result.insuficientes.includes(id) || result.agotados.includes(id)) high[id] = trial[id];
        else next[id] = trial[id];
      }
    }
    save(next);
    setNotice("La disponibilidad cambió. Revisa las cantidades ajustadas antes de comprar.");
  }, [check, order, quantities, save]);

  async function add(id: string) {
    if (pendingAdd.current || soldOut.has(id) || limited.has(id)) return;
    const quantity = (quantities[id] ?? 0) + 1;
    const request = ++version.current;
    setNotice("");
    if (configured) {
      pendingAdd.current = true;
      setAdding(true);
      try {
        const status = await check({ [id]: quantity });
        if (version.current !== request) return;
        if (status.agotados.includes(id)) {
          setNotice("Esta opción se acaba de agotar. Elige otra talla o color.");
          return;
        }
        if (status.insuficientes.includes(id)) {
          setLimited(previous => new Set(previous).add(id));
          return;
        }
      } catch {
        if (version.current === request) setNotice(checkError);
        return;
      } finally {
        pendingAdd.current = false;
        setAdding(false);
      }
    }
    save({ ...quantities, [id]: quantity });
  }

  function reduce(id: string, remove = false) {
    const next = { ...quantities };
    if (remove) delete next[id];
    else if (next[id] > 1) next[id]--;
    else return;
    setNotice("");
    setLimited(previous => {
      const updated = new Set(previous);
      updated.delete(id);
      return updated;
    });
    save(next);
  }

  const lines = selected.map(item => ({ ...item, unavailable: soldOut.has(item.id) }));
  const total = lines.reduce((sum, line) => sum + line.quantity, 0);
  const count = total === 1 ? "1 prenda" : `${total} prendas`;
  return { lines, total, count, order, add, reduce, adding, limited, notice, sessionOnly, sync };
}

type CartProps = { cart: ReturnType<typeof useCart>; check: Check; close: () => void };

export function Cart({ cart, check, close }: CartProps) {
  const { lines, total, count, order, add, reduce, adding, limited, notice, sessionOnly } = cart;
  const [checking, setChecking] = useState(false);
  const busy = adding || checking;
  const [issue, setIssue] = useState("");
  const blocked = lines.some(line => line.unavailable);
  const fingerprint = JSON.stringify(order);
  const pending = useRef(0);
  useEffect(() => {
    setChecking(false);
    setIssue("");
    return () => { ++pending.current; };
  }, [fingerprint]);

  if (!total && adding) return (
    <div className="cart-line skeleton" role="status" aria-label="Comprobando disponibilidad">
      <span className="product-image" />
      <span className="skeleton-lines"><span /><span /><span /></span>
    </div>
  );
  if (!total) return (
    <div className="empty cart-empty">
      <ShoppingBag aria-hidden="true" />
      <p role="status">{notice || "Tu carrito está vacío."}</p>
      <button className="btn" onClick={close}>Ver catálogo</button>
    </div>
  );

  const complete = lines.every(line => line.cents != null);
  const amount = lines.reduce((sum, line) => sum + (line.cents ?? 0) * line.quantity, 0);
  async function buy() {
    if (blocked || busy) return;
    if (configured) {
      const current = ++pending.current;
      setChecking(true);
      setIssue("");
      try {
        const { agotados, insuficientes } = await check(order);
        if (current !== pending.current || lines.some(line => agotados.includes(line.id))) return;
        if (insuficientes.length) {
          setIssue("La disponibilidad cambió. Revisa tu pedido.");
          await cart.sync(insuficientes);
          return;
        }
      } catch {
        setIssue(checkError);
        return;
      } finally {
        if (current === pending.current) setChecking(false);
      }
    }
    const items = lines.map(line =>
      `${line.quantity} × ${line.name} (${line.color}${line.size ? ", talla " + line.size : ""})`);
    const message = items.length === 1
      ? `¡Hola! Me gustaría comprar ${items[0]}. ¿Tienes disponibilidad?`
      : `¡Hola! Me gustaría comprar estas prendas:\n\n• ${items.join("\n• ")}\n\n¿Tienes disponibilidad para todo el pedido?`;
    window.open(orderLink(message), "_blank", "noopener,noreferrer");
  }

  return (
    <div className="cart">
      <ul aria-label="Prendas del carrito">
        {lines.map(({ id, image, name, color, size, quantity, mono, cents, unavailable }) => {
          const label = name + ", " + color.toLowerCase() + (size ? ", talla " + size : "");
          return (
            <li key={id} className={unavailable ? "cart-line unavailable" : "cart-line"}>
              <Image className={mono ? "mono" : undefined} src={image} alt="" width={94} height={111} />
              <div>
                <strong>{name}</strong>
                <p>{color}{size && " · Talla " + size}</p>
                {cents != null && <p className="line-price">{price(cents * quantity)}</p>}
                {unavailable ? <p className="cart-sold">Agotado</p> : <div className="quantity">
                  <button className="icon" aria-label={"Restar una unidad de " + label} disabled={quantity === 1 || busy}
                    onClick={() => reduce(id)}><Minus /></button>
                  <span aria-live="polite">{quantity}</span>
                  <button className="icon" aria-label={"Sumar una unidad de " + label} disabled={busy || limited.has(id)}
                    onClick={() => add(id)}><Plus /></button>
                </div>}
                {!unavailable && limited.has(id) && <p className="cart-limit" role="status">Máximo disponible</p>}
              </div>
              <button className="icon remove" aria-label={"Quitar " + label} disabled={busy} onClick={() => reduce(id, true)}>
                <Trash2 />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="checkout">
        {sessionOnly && <p role="status">El carrito solo se conservará mientras la página esté abierta.</p>}
        <div className="cart-total"><span>Total</span><strong aria-live="polite">{count}</strong></div>
        {complete && <div className="cart-amount"><span>Importe (USD)</span><strong aria-live="polite">{price(amount)}</strong></div>}
        {!complete && amount > 0 && <p className="pending-price">Hay precios por confirmar. Consulta el total en WhatsApp.</p>}
        <button type="button" className="buy-button" onClick={buy} disabled={blocked || busy}
          aria-busy={busy} aria-describedby="whatsapp-note">
          <span className="buy-label">
            <Image src="/social/whatsapp.svg" alt="" width={22} height={22} />
            {checking ? "Comprobando…" : "Comprar"}
            <ArrowUpRight aria-hidden="true" />
          </span>
        </button>
        <p id="whatsapp-note" role="status">{blocked ? "Quita las prendas agotadas para continuar." :
          issue || notice || "Revisa y envía tu pedido en WhatsApp."}</p>
        <button className="clear" onClick={close}>Seguir comprando</button>
      </div>
    </div>
  );
}
