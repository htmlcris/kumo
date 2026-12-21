// Ejecutar con playwright-cli run-code --filename=tests/flows.js en una sesión local nueva.
async page => {
  const origin = await page.evaluate(() => location.origin);
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin))
    throw Error("Abre la instancia local de KUMO en una sesión de prueba.");
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  const mode = touch ? "movil" : "escritorio";
  const passed = [];
  const errors = [];
  const onError = error => errors.push(error.message);
  const onResponse = response => {
    if (response.status() >= 400) errors.push(response.status() + " " + response.url());
  };
  const onRequest = request => {
    if (request.method() === "POST") errors.push("POST inesperado a " + request.url());
  };
  page.on("pageerror", onError);
  page.on("response", onResponse);
  page.on("request", onRequest);

  function check(value, name) {
    if (!value) throw Error(mode + " — " + name + " (tras " + passed.length + " comprobaciones)");
    passed.push(name);
  }
  const role = (type, name) => page.getByRole(type, { name, exact: true });
  const button = name => role("button", name);
  const act = target => touch ? target.tap({ timeout: 4500 }) : target.click({ timeout: 4500 });
  const press = name => act(button(name));
  const focused = locator => locator.evaluate(el => el === document.activeElement);
  const products = page.getByRole("listitem");
  const dialog = page.getByRole("dialog");
  const screenshot = async name => {
    if (name !== "catalogo") {
      await dialog.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
    }
    await page.screenshot({ path: ".playwright-cli/" + mode + "-" + name + ".png", fullPage: name === "catalogo" });
  };
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const count = async (n, name) => {
    await page.locator("h1 sup").filter({hasText: "(" + n + ")"}).waitFor({ timeout: 3000 });
    check(await products.count() === n, name);
  };

  try {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(origin, {waitUntil: "domcontentloaded"});
    const entrance = page.locator(".entrance");
    await entrance.waitFor({state: "visible", timeout: 2500});
    const motion = await page.locator(".hanging").evaluate(node => {
      const drop = node.getAnimations().find(a => a.animationName === "drop");
      return !!drop && drop.effect.getKeyframes().length >= 3 && getComputedStyle(node, "::before").height !== "0px";
    });
    check(motion, "Descenso de la araña con hilo");
    await entrance.waitFor({state: "hidden", timeout: 3500});
    await count(9, "Entrada automática al catálogo");
    check(await fits(), "Sin desbordamiento horizontal");
    await page.locator("footer").scrollIntoViewIfNeeded();
    await page.locator("img:visible").evaluateAll(images => Promise.all(images.map(i => i.decode())));
    await page.evaluate(() => window.scrollTo(0, 0));
    check(await page.locator("img:visible").evaluateAll(images => images.every(i => i.complete && i.naturalWidth > 0)), "Imágenes cargadas");
    await screenshot("catalogo");
    await press("Sudaderas");
    await count(4, "Categoría sudaderas");
    await press("Filtros");
    await press("Negro");
    await press("Ver resultados (2)");
    await count(2, "Cruce de categoría y color");
    check(await focused(button("Filtros (1)")), "Foco al aplicar filtros");
    await press("Filtros (1)");
    await press("Quitar filtros");
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    check(await focused(button("Filtros")), "Foco tras Escape");
    await count(4, "Quitar filtros");
    await press("Camisetas");
    await press("Filtros");
    await press("Blanco");
    await press("Ver resultados (2)");
    await count(2, "Camisetas blancas");
    await press("Quitar filtro Blanco");
    await count(4, "Restablecer color");
    await press("Todas");
    await count(9, "Todas las prendas");

    const sort = role("combobox", "Ordenar por");
    const titles = () => page.locator("li strong").allTextContents();
    const initial = await titles();
    const sorted = [...initial].sort((a, b) => a.localeCompare(b, "es"));
    for (const [index, expected] of [["1", sorted], ["2", [...sorted].reverse()], ["0", initial]]) {
      await sort.selectOption(index);
      check((await titles()).join("|") === expected.join("|"), "Orden " + index);
    }
    await press("Buscar prendas");
    const search = page.getByRole("searchbox");
    check(await focused(search), "Foco automático en búsqueda");
    await search.fill("   SPÍDer   negro ");
    await count(2, "Búsqueda sin distinguir tildes y espacios");
    await search.fill("xyzsinresultados");
    await count(0, "Búsqueda vacía");
    await press("Ver catálogo");
    await count(9, "Recuperación tras búsqueda vacía");
    await press("Buscar prendas");
    await page.keyboard.press("Escape");
    check(await focused(button("Buscar prendas")), "Foco al salir de búsqueda");

    const item = "Camiseta Spider, negro";
    await press("Ver " + item);
    await dialog.waitFor();
    await dialog.locator("img").evaluateAll(images => Promise.all(images.map(i => i.decode())));
    check(await dialog.locator("img").count() === 2 && await fits(), "Ficha y foto de campaña");
    await screenshot("ficha");
    await press("Cerrar");
    check(await focused(button("Ver " + item)), "Foco tras cerrar ficha");
    check(await button("Iniciar sesión").isVisible() && !await page.locator('.favorite, .saved-count').count()
      && !await button("Panel de control").count(), "Acceso público sin favoritos ni panel");
    await press("Carrito, 0 prendas");
    check(await dialog.getByText("Tu carrito está vacío.").isVisible(), "Carrito vacío");
    await press("Ver catálogo");
    await press("Ver " + item);
    await press("Añadir al carrito");
    const cart = role("dialog", "Carrito");
    await cart.waitFor({timeout:3500});
    const total = cart.locator(".cart-total strong");
    check(await total.innerText() === "1 prenda", "Añadir desde ficha");
    await press("Sumar una unidad de " + item);
    check(await total.innerText() === "2 prendas", "Incrementar unidades");
    await press("Restar una unidad de " + item);
    check(await button("Restar una unidad de " + item).isDisabled(), "Cantidad mínima de una unidad");
    await press("Seguir comprando");
    await press("Añadir al carrito " + item);
    check(await cart.getByRole("listitem").count() === 1 && await total.innerText() === "2 prendas", "Agrupar unidades de la misma prenda");
    await press("Cerrar");
    await press("Añadir al carrito Sudadera Core, blanco");
    check(await total.innerText() === "3 prendas", "Sumar prendas distintas");
    await page.reload();
    await entrance.waitFor({state:"hidden",timeout:3500});
    await press("Carrito, 3 prendas");
    check(await cart.getByRole("listitem").count() === 2, "Persistencia después de recargar");
    const buy = button("Comprar");
    const settle = () => buy.evaluate(el => Promise.all(
      el.getAnimations({subtree:true}).map(animation => animation.finished.catch(() => {}))));
    check(await buy.evaluate(el => getComputedStyle(el).backgroundColor === "rgb(0, 0, 0)" &&
      getComputedStyle(el).boxShadow === "none" && !el.querySelector("canvas")), "Comprar en negro mate");
    if (!touch) {
      await buy.hover();
      await settle();
      check(await buy.locator("svg").evaluate(el => getComputedStyle(el).opacity === "1"), "Flecha al pasar el cursor");
      await page.mouse.down();
      await settle();
      check(await buy.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a < 1), "Respuesta al pulsar Comprar");
      const bounds = await buy.boundingBox();
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y - 10);
      await page.mouse.up();
      await settle();
      check(await buy.locator("svg").evaluate(el => getComputedStyle(el).opacity === "0"), "Retorno al retirar el cursor");
    }
    check(await fits() && await cart.evaluate(el => el.scrollWidth <= el.clientWidth), "Carrito sin desbordamiento");
    await screenshot("carrito");

    // Interceptar antes de salir del navegador. Nunca contactar con la tienda en las pruebas.
    async function externalTab(control, hostPattern) {
      const context = page.context();
      const intercept = route => route.fulfill({status: 200, contentType: "text/plain", body: "Prueba local"});
      await context.route(hostPattern, intercept);
      try {
        const [tab] = await Promise.all([page.waitForEvent("popup", {timeout:5000}), act(control)]);
        try {
          await tab.waitForLoadState("domcontentloaded");
          const url = tab.url();
          check(hostPattern.test(url) && await tab.evaluate(() => window.opener === null), "Nueva pestaña aislada " + url.split("/")[2]);
          return url;
        } finally {
          await tab.close();
        }
      } finally {
        await context.unroute(hostPattern, intercept);
      }
    }
    const link = await externalTab(button("Comprar"), /^https:\/\/wa\.me\//);
    const message = decodeURIComponent(link.split("?text=")[1]);
    check(/^https:\/\/wa\.me\/\d+\?text=/.test(link), "WhatsApp con destinatario");
    check(message.includes("2 × Camiseta Spider (Negro)") && message.includes("1 × Sudadera Core (Blanco)") &&
      message.startsWith("¡Hola! Me gustaría comprar estas prendas:") && message.endsWith("¿Tienes disponibilidad para todo el pedido?"),
      "Pedido con colores y cantidades");
    check(await total.innerText() === "3 prendas", "Conservar carrito al abrir WhatsApp");
    await press("Quitar Sudadera Core, blanco");
    check(await total.innerText() === "2 prendas", "Eliminar una línea");
    await page.emulateMedia({reducedMotion:"reduce"});
    if (!touch) await buy.hover();
    check(await buy.isEnabled() && await buy.evaluate(el => getComputedStyle(el).transitionDuration === "0s"
      && !el.getAnimations({subtree:true}).length), "Comprar sin animación");
    await press("Quitar " + item);
    check(await cart.getByText("Tu carrito está vacío.").isVisible(), "Vaciar carrito");
    await press("Cerrar");

    await page.emulateMedia({reducedMotion:"no-preference"});
    await press("Calentadores");
    await count(1, "Un calentador con cinco variantes");
    await press("Filtros");
    await press("Verde oscuro");
    await press("Ver resultados (1)");
    check(await page.locator(".product-image img").evaluate(img => img.currentSrc.includes("calentador-verde")), "Foto del color filtrado");
    await press("Elegir color y talla de Calentador");
    const radio = name => role("radio", name);
    check(await radio("Verde oscuro").isChecked() && await button("Elige una talla").isDisabled(), "El acceso rápido respeta el color y exige talla");
    for (const [name, slug] of [["Negro","negro"],["Gris jaspeado","gris"],["Café","cafe"],["Verde oscuro","verde"],["Crema","crema"]]) {
      await act(radio(name));
      await dialog.locator("img").evaluateAll(images => Promise.all(images.map(i => i.decode())));
      check(await radio(name).isChecked() && await dialog.locator(".variant-photo").evaluate((img,slug) =>
        img.currentSrc.endsWith("/calentador-" + slug + ".webp"),slug)
        && await dialog.locator(".model-photo img").getAttribute("alt") === "Modelo con calentador " + name.toLowerCase(), "Vista y modelo en " + name);
    }
    await act(radio("S"));
    check(await radio("S").isChecked(), "Talla S");
    await act(radio("M"));
    check(await radio("M").isChecked() && !await radio("S").isChecked(), "Cambio a talla M");
    await screenshot("calentador");
    await press("Añadir al carrito");
    await press("Seguir comprando");
    await press("Quitar filtro Verde oscuro");
    await press("Buscar prendas");
    await search.fill("calentador cafe");
    check(await button("Ver Calentador, café").isVisible(), "Búsqueda de color sin tilde");
    await press("Ver Calentador, café");
    check(await radio("Café").isChecked() && !await radio("M").isChecked(), "Nueva selección de talla");
    await act(radio("M"));
    await press("Añadir al carrito");
    await press("Cerrar");
    await press("Ver Calentador, café");
    await act(radio("L"));
    await press("Añadir al carrito");
    await press("Sumar una unidad de Calentador, café, talla L");
    check(await total.innerText() === "4 prendas" && await cart.getByRole("listitem").count() === 3, "Separar por talla y color");
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.reload();
    await press("Carrito, 4 prendas");
    check(await cart.getByText("Crema · Talla M").isVisible() && await cart.getByText("Café · Talla M").isVisible()
      && await cart.getByText("Café · Talla L").isVisible(), "Recuperar variantes al recargar");
    await screenshot("carrito-calentador");
    const order = new URL(await externalTab(button("Comprar"), /^https:\/\/wa\.me\//));
    const text = order.searchParams.get("text");
    check(["1 × Calentador (Crema, talla M)", "1 × Calentador (Café, talla M)", "2 × Calentador (Café, talla L)", "¿Tienes disponibilidad para todo el pedido?"].every(s=>text.includes(s)),
      "WhatsApp distingue colores, tallas y cantidades");
    for (const variant of ["crema, talla M","café, talla M","café, talla L"]) await press("Quitar Calentador, " + variant);
    check(await cart.getByText("Tu carrito está vacío.").isVisible(), "Eliminar variantes");
    await press("Cerrar");
    await externalTab(page.getByRole("link", {name:/Instagram/}), /^https:\/\/(www\.)?instagram\.com\//);
    await externalTab(page.getByRole("link", {name:/TikTok/}), /^https:\/\/(www\.)?tiktok\.com\//);
    await act(role("link", "Volver arriba"));
    check(await page.evaluate(() => scrollY < 2), "Volver arriba");
    await page.emulateMedia({reducedMotion: "reduce"});
    await page.goto(origin);
    check(!await entrance.isVisible(), "Movimiento reducido");
    check(!errors.length, "Sin excepciones, fallos HTTP ni envíos POST " + errors.join(", "));
    return { mode, viewport: page.viewportSize(), passed: passed.length, checks: passed };
  } finally {
    page.off("pageerror", onError);
    page.off("response", onResponse);
    page.off("request", onRequest);
    await page.emulateMedia({reducedMotion: "no-preference"});
  }
}

