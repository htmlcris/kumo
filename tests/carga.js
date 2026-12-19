// Ejecutar con playwright-cli sobre la compilación local de pruebas de acceso.
async page => {
  const base = await page.evaluate(() => location.origin);
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) throw Error("Solo para pruebas locales");
  const mobile = await page.evaluate(() => navigator.maxTouchPoints > 0);
  const mode = mobile ? "movil" : "escritorio";
  const headers = {"access-control-allow-origin":"*", "access-control-allow-headers":"*", "access-control-allow-methods":"GET,POST,OPTIONS"};
  const checks = [];
  function check(ok, message) {
    if (!ok) throw Error(message);
    checks.push(message);
  }
  let fail, retry, images;
  const first = new Promise(resolve => { fail = resolve; });
  const second = new Promise(resolve => { retry = resolve; });
  const photos = new Promise(resolve => { images = resolve; });
  let attempts = 0;
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === base) return route.continue();
    if (url.origin !== "https://kumo-test.invalid") return route.abort();
    if (req.method() === "OPTIONS") return route.fulfill({status:204, headers});
    if (url.pathname === "/rest/v1/rpc/kumo_disponibilidad")
      return route.fulfill({json:{agotados:[],insuficientes:[]}, headers});
    if (url.pathname === "/rest/v1/kumo_prendas") {
      if (++attempts === 1) {
        await first;
        return route.fulfill({status:403, json:{message:"error de prueba"}, headers});
      }
      await second;
      return route.fulfill({headers, json:Array.from({length:8},(_,i)=>({
        id:"carga-"+i,nombre:"Camiseta "+i,categoria:"Camisetas",colores:["Negro"],tallas:["M"],
        precio:20,descripcion:"Camiseta de prueba"
      }))});
    }
    if (url.pathname.startsWith("/storage/v1/object/public/")) {
      await photos;
      return route.fulfill({path:"public/prendas/spider-360.webp",contentType:"image/webp",headers});
    }
    return route.abort();
  });
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.goto(base, {waitUntil:"domcontentloaded"});
  const skeleton = page.locator(".catalog-skeleton");
  const entrance = page.locator(".entrance");
  const geometry = selector => page.locator(selector).evaluateAll(els=>els.slice(0,8).map(el=>{
    const {x,y,width,height}=el.getBoundingClientRect();
    return [x,y,width,height].map(Math.round);
  }));
  try {
    await entrance.waitFor({state:"visible", timeout:2400});
    await entrance.waitFor({state:"hidden", timeout:3500});
    await skeleton.waitFor({timeout:2500});
    check(await skeleton.locator("li").count()===8 && !await skeleton.locator("button").count(),"Esqueleto tras la araña");
    check(!await page.getByText(/cargando/i).count() && !await page.locator("h1 sup").innerText(),"Sin texto de carga ni recuento falso");
    check(await page.locator(".skeleton").evaluate(el=>el.getAnimations().length===1),"Pulso suave");
    for (const width of mobile ? [390,320,390] : [1440,1024,820,768,1440]) {
      await page.setViewportSize({width,height:mobile?844:900});
      const boxes = await geometry(".catalog-skeleton .product-image");
      check(boxes.filter(box=>box[1]===boxes[0][1]).length===(width>1000?4:width>760?3:2)
        && await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Cuadrícula a "+width+" px");
    }
    await page.emulateMedia({reducedMotion:"reduce"});
    check(await page.locator(".skeleton").evaluate(el=>!el.getAnimations().length),"Movimiento reducido");
    await page.screenshot({path:".playwright-cli/"+mode+"-esqueleto.png",scale:"css"});
    const before = await geometry(".catalog-skeleton .product-image");
    fail();
    const button=page.getByRole("button",{name:"Reintentar"});
    await button.waitFor({timeout:3500});
    check(!await skeleton.count(),"Error y reintento sin esqueleto");
    await button.click();
    await skeleton.waitFor({timeout:3000});
    retry();
    const cover=page.locator("picture.product-image").first();
    await cover.waitFor({timeout:3500});
    check(!await skeleton.count() && await cover.getAttribute("aria-busy")==="true","Datos listos y fotos aún pendientes");
    images();
    await page.locator('picture[aria-busy=false] img').first().waitFor({timeout:4000});
    check(await cover.locator("img").evaluate(img=>img.complete && img.naturalWidth>0),"Foto visible");
    const after = await geometry("picture.product-image");
    check(before.every((box,i)=>box.every((v,j)=>Math.abs(v-after[i][j])<=1)),"Misma posición y tamaño al mostrar las fotos");
    return {mode,checks};
  } finally {
    fail(); retry(); images();
  }
}
