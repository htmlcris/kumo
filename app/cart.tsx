"use client";

import Image from "next/image";
import { ArrowUpRight, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { orderLink } from "./contact";
import { lineId, price, thumbnail, type Product, type Size } from "./products";
import { configured, type availability } from "./supabase";

type Quantities = Record<string, number>;
const cartKey = "kumo:carrito";

export function useCart(products: Product[], soldOut: ReadonlySet<string>) {
  const [quantities, setQuantities] = useState<Quantities>({});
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
    return () => window.removeEventListener("storage", sync);
  }, []);

  function setQuantity(id: string, quantity: number) {
    if (quantity > 0 && soldOut.has(id)) return;
    const next = { ...quantities };
    if (quantity > 0) next[id] = quantity;
    else delete next[id];
    setQuantities(next);
    try {
      localStorage.setItem(cartKey, JSON.stringify(next));
      setSessionOnly(false);
    } catch {
      setSessionOnly(true);
    }
  }

  const lines = options.filter(item => quantities[item.id] > 0)
    .map(item => ({ ...item, quantity: quantities[item.id], unavailable: soldOut.has(item.id) }));
  const total = lines.reduce((sum, line) => sum + line.quantity, 0);
  const count = total === 1 ? "1 prenda" : `${total} prendas`;
  function add(variantId: string, size?: Size) {
    const id = lineId(variantId, size);
    setQuantity(id, (quantities[id] || 0) + 1);
  }
  return { lines, total, count, add, setQuantity, sessionOnly };
}

type CartProps = { cart: ReturnType<typeof useCart>; check: typeof availability; close: () => void };

export function Cart({ cart, check, close }: CartProps) {
  const { lines, total, count, setQuantity, sessionOnly } = cart;
  const [checking, setChecking] = useState(false);
  const [issue, setIssue] = useState("");
  const [excess, setExcess] = useState<string[]>([]);
  const blocked = lines.some(line => line.unavailable);
  const order = Object.fromEntries(lines.map(line => [line.id, line.quantity]));
  const fingerprint = JSON.stringify(order);
  const pending = useRef(0);
  useEffect(() => {
    setChecking(false);
    setIssue("");
    setExcess([]);
    return () => { ++pending.current; };
  }, [fingerprint]);

  if (!total) return (
    <div className="empty cart-empty">
      <ShoppingBag aria-hidden="true" />
      <p>Tu carrito está vacío.</p>
      <button className="btn" onClick={close}>Ver catálogo</button>
    </div>
  );

  const complete = lines.every(line => line.cents != null);
  const amount = lines.reduce((sum, line) => sum + (line.cents ?? 0) * line.quantity, 0);
  async function buy() {
    if (blocked || checking) return;
    if (configured) {
      const current = ++pending.current;
      setChecking(true);
      setIssue("");
      try {
        const { agotados, insuficientes } = await check(order);
        if (current !== pending.current || lines.some(line => agotados.includes(line.id))) return;
        setExcess(insuficientes);
        if (insuficientes.length) return;
      } catch {
        setIssue("No pudimos comprobar la disponibilidad. Inténtalo de nuevo.");
        return;
      } finally {
        if (current === pending.current) setChecking(false);
      }
    }
    const message = [
      "¡Hola, KUMO! Quisiera hacer este pedido:",
      ...lines.map(line => `• ${line.quantity} × ${line.name} (${line.color}${line.size ? ", talla " + line.size : ""})` +
        (line.cents != null ? " · " + price(line.cents * line.quantity) : "")),
      `Total: ${count}.`,
      ...(complete ? ["Importe: " + price(amount) + " USD."] : []),
      complete ? "¿Me confirman la disponibilidad?" : "¿Me confirman la disponibilidad y el precio total?",
    ].join("\n");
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
                  <button className="icon" aria-label={"Restar una unidad de " + label} disabled={quantity === 1}
                    onClick={() => setQuantity(id, quantity - 1)}><Minus /></button>
                  <span>{quantity}</span>
                  <button className="icon" aria-label={"Sumar una unidad de " + label} disabled={excess.includes(id)}
                    onClick={() => setQuantity(id, quantity + 1)}><Plus /></button>
                </div>}
                {!unavailable && excess.includes(id) && <p role="alert">Reduce la cantidad de esta prenda.</p>}
              </div>
              <button className="icon remove" aria-label={"Quitar " + label} onClick={() => setQuantity(id, 0)}>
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
        <button type="button" className="buy-button" onClick={buy} disabled={blocked || checking}
          aria-busy={checking} aria-describedby="whatsapp-note">
          <span className="buy-label">
            <Image src="/social/whatsapp.svg" alt="" width={22} height={22} />
            {checking ? "Comprobando…" : "Comprar"}
            <ArrowUpRight aria-hidden="true" />
          </span>
        </button>
        <p id="whatsapp-note" role="status">{blocked ? "Quita las prendas agotadas para continuar." :
          issue || (excess.length ? "No hay suficientes unidades para el pedido." : "Revisa y envía tu pedido en WhatsApp.")}</p>
        <button className="clear" onClick={close}>Seguir comprando</button>
      </div>
    </div>
  );
}
