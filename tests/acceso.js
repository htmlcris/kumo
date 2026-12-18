// Ejecutar solo con una compilación de prueba que apunte a https://kumo-test.invalid.
async page => {
  const base = await page.evaluate(() => location.origin);
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) throw Error("Solo para pruebas locales");
  const test = "https://kumo-test.invalid";
  const mobile = await page.evaluate(() => navigator.maxTouchPoints > 0);
  const mode = mobile ? "movil" : "escritorio";
  const data = [];
  const photos = [];
  const checks = [];
  let admin = false;
  let revoked = false;
  let requests = 0;
  const check = (ok, name) => {
    if (!ok) throw Error(name + " tras " + checks.length + " comprobaciones");
    checks.push(name);
  };
  const button = name => page.getByRole("button", { name, exact: true });
  const press = name => mobile ? button(name).tap({timeout:5000}) : button(name).click({timeout:5000});
  const shown = name => button(name).waitFor({timeout:5500});
  const dialog = page.getByRole("dialog");
  const capture = async slug => {
    await dialog.evaluate(d => Promise.all(d.getAnimations().map(a=>a.finished)));
    await page.screenshot({path: ".playwright-cli/"+mode+"-"+slug+".png"});
  };
  const headers = {"access-control-allow-origin":"*", "access-control-allow-headers":"*", "access-control-allow-methods":"GET,POST,PATCH,DELETE,OPTIONS"};
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === base || url.protocol === "blob:") return route.continue();
    if (url.origin !== test) return route.abort();
    const reply = (json, status=200) => route.fulfill({json,status,headers});
    if (req.method()==="OPTIONS") return route.fulfill({status:204,headers});
    requests++;
    if (url.pathname==="/auth/v1/token") {
      const {email, password} = req.postDataJSON();
      if (password!=="local-test") return reply({message:"Invalid login credentials",code:"invalid_credentials"},400);
      admin = email.startsWith("admin");
      const id = admin ? "11111111-2222-4333-8444-555555555555" : "11111111-1111-4111-8111-111111111111";
      return reply({access_token:"prueba-"+id,refresh_token:"local",token_type:"bearer",expires_in:3600,
        user:{id,email,role:"authenticated",user_metadata:{rol:"administrador"},app_metadata:{}}});
    }
    if (url.pathname==="/auth/v1/logout") {admin=false;return route.fulfill({status:204,headers});}
    if (url.pathname==="/rest/v1/rpc/kumo_es_admin") return reply(admin && !revoked);
    if (url.pathname==="/rest/v1/kumo_prendas") {
      if (req.method()==="GET") return reply(data);
      if (!admin || revoked) return reply({},403);
      if (req.method()==="DELETE") {
        const index=data.findIndex(r=>!r.original && "eq."+r.id===url.searchParams.get("id") && "eq."+r.revision===url.searchParams.get("revision"));
        return reply(index<0?[]:data.splice(index,1));
      }
      if (req.method()==="PATCH") {
        const row = data.find(r=>"eq."+r.id===url.searchParams.get("id") && "eq."+r.revision===url.searchParams.get("revision"));
        if (!row) return reply([]);
        Object.assign(row,req.postDataJSON());
        return reply([row]);
      }
      data.unshift({...req.postDataJSON(),revision:1});
      return reply([data[0]],201);
    }
    if (url.pathname==="/storage/v1/object/kumo-prendas" && req.method()==="DELETE" && admin && !revoked) {
      for (const path of req.postDataJSON().prefixes) {
        const i=photos.findIndex(name=>name.endsWith("/"+path));
        if (i>=0) photos.splice(i,1);
      }
      return reply([]);
    }
    if (url.pathname.startsWith("/storage/v1/object/public/")) {
      return route.fulfill({path:"public/prendas/spider-360.webp",contentType:"image/webp",headers});
    }
    if (url.pathname.startsWith("/storage/v1/object/kumo-prendas/") && req.method()==="POST" && admin && !revoked) {
      photos.push(url.pathname);
      return reply({Key:url.pathname});
    }
    return reply({message:"Solicitud no prevista"},403);
  });
  await page.goto(base+"/?prueba=acceso#catalogo");
  await shown("Iniciar sesión");
  await press("Iniciar sesión");
  const login = async (email,password="local-test") => {
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña",{exact:true}).fill(password);
    const submit = dialog.getByRole("button",{name:"Iniciar sesión",exact:true});
    if (mobile) await submit.tap(); else await submit.click();
  };
  check(requests>0 && !await button("Panel de control").count(), "Visitante sin panel y API simulada");
  check(!await page.getByText(/registrarse|crear cuenta/i).count(),"Sin registro");
  await capture("acceso");
  await login("prueba@example.invalid","erronea");
  await dialog.getByRole("alert").waitFor({timeout:3000});
  check(!await button("Panel de control").count(), "Acceso fallido");
  await login("prueba@example.invalid");
  await shown("Cerrar sesión");
  check(!await button("Panel de control").count(), "Los metadatos del usuario común no conceden acceso");
  await press("Cerrar sesión");
  await press("Iniciar sesión");
  await login("admin@example.invalid");
  await shown("Panel de control");
  check(await dialog.getByText("Administrador",{exact:true}).isVisible(),"Administrador por rol");
  await capture("administrador");
  await press("Panel de control");
  await shown("Nueva prenda");
  check(await dialog.locator(".inventory-row").count()===9, "Nueve prendas iniciales en el panel");
  await press("Nueva prenda");
  await shown("Publicar prenda");
  await page.getByLabel("Nombre",{exact:true}).fill("Camiseta de prueba");
  await dialog.getByRole("combobox").selectOption("Camisetas",{timeout:3400});
  await page.getByLabel("Descripción").fill("Camiseta de corte amplio.");
  const amount = dialog.locator("input[name=precio]");
  await amount.fill("-1");
  await press("Publicar prenda");
  check(await dialog.getByRole("alert").isVisible() && !data.length, "Rechazar precio negativo");
  await amount.fill("20,50");
  await press("Publicar prenda");
  check(await dialog.getByRole("alert").isVisible() && !data.length,"Talla obligatoria");
  const choose = name => dialog.getByRole("checkbox",{name,exact:true}).check({timeout:3500});
  await choose("M");
  await choose("L");
  await choose("Negro");
  await choose("Blanco");
  await page.getByLabel("Foto Negro").setInputFiles("public/prendas/spider-360.webp");
  await page.getByLabel("Foto Blanco").setInputFiles("public/prendas/spider-white-360.webp");
  await dialog.evaluate(el=>{el.scrollTop=0;});
  await capture("panel");
  check(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),"Panel sin desbordamiento");
  await press("Publicar prenda");
  await shown("Nueva prenda");
  check(data.length===1 && photos.length===2 && data[0].tallas.join()==="M,L" && data[0].colores.join()==="Negro,Blanco","Publicación con fotos, colores y tallas");
  check(data[0].precio===20.5, "Precio con coma decimal");
  await press("Editar Camiseta de prueba, negro");
  await amount.fill("21.35");
  await press("Otro color");
  await dialog.locator("input[aria-label='Nombre del color']").last().fill("Azul");
  await dialog.locator('input[type=color]').last().fill("#3455aa");
  await page.getByLabel("Foto Azul").setInputFiles("public/prendas/core-360.webp");
  await press("Guardar cambios");
  await shown("Nueva prenda");
  check(data.length===1 && photos.length===3 && data[0].precio===21.35 && data[0].variantes[2].hex==="#3455aa","Edición con nuevo color y fotos anteriores");
  await dialog.getByRole("searchbox").fill("core");
  check(await dialog.locator(".inventory-row").count()===1, "Búsqueda de inventario");
  await press("Editar Sudadera Core, blanco");
  await amount.fill("34.95");
  await press("Guardar cambios");
  await shown("Nueva prenda");
  check(data.length===2 && data[0].original==="core" && photos.length===3, "Guardar una prenda inicial sin reenviar foto");
  await press("Editar Sudadera Core, blanco");
  await amount.fill("32");
  await press("Guardar cambios");
  await shown("Nueva prenda");
  check(data.length===2 && data[0].precio===32 && await dialog.locator(".inventory-row").count()===10, "Reeditar sin duplicados");
  await capture("inventario");
  await press("Cerrar");
  await shown("Ver Camiseta de prueba, negro");
  await page.reload();
  await shown("Ver Camiseta de prueba, negro");
  check(await page.locator(".products li").count()===10 && await page.getByText("$32.00",{exact:true}).count()===1, "Precio y prendas iniciales al recargar");
  await press("Filtros");
  await press("Azul");
  await press("Ver resultados (1)");
  check(await button("Ver Camiseta de prueba, azul").isVisible(), "Filtro de color personalizado");
  await press("Filtros (1)");
  await press("Crema");
  await press("Ver resultados (2)");
  check(await button("Filtros (2)").isVisible() && await button("Ver Calentador, crema").isVisible(),"Combinar dos filtros de color");
  await press("Quitar filtro Crema");
  await press("Quitar filtro Azul");
  await press("Ver Camiseta de prueba, negro");
  check(await dialog.getByText("$21.35",{exact:true}).isVisible(),"Precio en ficha");
  await dialog.getByRole("radio",{name:"Blanco"}).check();
  await dialog.getByRole("radio",{name:"L",exact:true}).check();
  await press("Añadir al carrito");
  check(await dialog.getByText("Blanco · Talla L").isVisible(),"Prenda persistente en catálogo y carrito");
  await press("Sumar una unidad de Camiseta de prueba, blanco, talla L");
  check(await dialog.locator(".cart-amount strong").innerText()==="$42.70","Importe exacto por cantidad");
  await capture("importe");
  const message=await page.evaluate(()=>{
    let href="";
    const original=window.open;
    window.open=url=>{ href=url; return null; };
    document.querySelector(".metal-button").click();
    window.open=original;
    return new URL(href).searchParams.get("text");
  });
  check(message.includes("Importe: $42.70 USD") && message.includes("2 × Camiseta de prueba"), "WhatsApp con total y cantidad");
  await press("Cerrar");
  await press("Añadir al carrito Camiseta Spider, negro");
  check(await dialog.locator(".pending-price").isVisible() && !await dialog.locator(".cart-amount").count(),"Evitar total parcial con precios pendientes");
  await press("Cerrar");
  const panel = async () => {
    await press("Mi cuenta");
    await press("Panel de control");
    await shown("Nueva prenda");
  };
  await panel();
  const editTest = "Editar Camiseta de prueba, negro";
  const upload = (color,files) => dialog.getByLabel("Foto "+color,{exact:true}).setInputFiles(files);
  const image="public/prendas/web-360.webp";
  await press(editTest);
  await upload("Negro", Array(8).fill(image));
  check(await dialog.getByText(/Cada color admite/).isVisible(),"Rechazar más de ocho fotos en un color");
  await upload("Negro",[image,"public/prendas/spider-360.webp"]);
  await upload("Blanco",image);
  await press("Usar como portada la foto 3 de Negro");
  await press("Quitar foto 2 de Negro");
  await dialog.locator(".variant-editor").first().evaluate(el=>el.scrollIntoView());
  await capture("fotos");
  for(const color of ["Rojo","Verde","Vino","Arena"]) {
    await choose(color);
    await upload(color,image);
  }
  await press("Guardar cambios");
  await shown("Nueva prenda");
  const row = data.find(r=>!r.original);
  check(row.colores.length===7 && photos.length===9 && row.variantes[0].extras.length===1 &&
    row.variantes[1].extras.length===1,"Siete colores y dos galerías independientes");
  await press("Cerrar");
  await page.reload();
  await press("Ver Camiseta de prueba, negro");
  const source=()=>dialog.locator(".detail").getAttribute("src");
  check((await source()).endsWith(row.variantes[0].foto),"Portada tras recargar");
  await press("Ver foto 2 de 2, Negro");
  check((await source()).endsWith(row.variantes[0].extras[0]),"Segunda vista del color");
  await dialog.getByRole("radio",{name:"Blanco"}).check();
  check((await source()).endsWith(row.variantes[1].foto),"Restablecer portada al cambiar de color");
  await capture("galeria");
  await press("Cerrar");
  await panel();
  await press(editTest);
  await press("Quitar foto 2 de Blanco");
  await press("Guardar cambios");
  await shown("Nueva prenda");
  check(photos.length===8 && !row.variantes[1].extras.length,"Retirar solo la foto descartada");
  await press(editTest);
  await press("Eliminar prenda");
  await page.screenshot({path:".playwright-cli/"+mode+"-eliminar.png",animations:"disabled"});
  check(await page.locator(".delete-confirm").evaluate(el=>el.clientHeight<420),"Confirmación compacta");
  await press("Cancelar");
  check(await button("Guardar cambios").isVisible() && data.includes(row),"Cancelar conserva la prenda");
  for(const label of [editTest,"Editar Sudadera Core, blanco","Editar Sudadera Web Zip, negro"]) {
    if(label!==editTest) await press(label);
    await press("Eliminar prenda");
    await press("Sí, eliminar");
    await shown("Nueva prenda");
  }
  check(!photos.length && !data.includes(row) && data.filter(r=>r.eliminada).length===2,"Eliminar nuevas, originales y editadas");
  await press("Cerrar");
  await page.reload();
  await shown("Ver Calentador, negro");
  check(await page.locator(".products li").count()===7 && !await button("Ver Camiseta de prueba, negro").count(),"Las eliminadas no vuelven tras recargar");
  await press("Mi cuenta");
  await shown("Panel de control");
  revoked=true;
  await press("Panel de control");
  await button("Panel de control").waitFor({state:"hidden",timeout:4000});
  check(!await button("Publicar prenda").count(),"Revocación con sesión abierta");
  await press("Cerrar sesión");
  await shown("Iniciar sesión");
  check(!await button("Panel de control").count(),"Cierre de sesión");
  return {mode,passed:checks.length,checks};
}
