// Ejecutar solo con una compilación de prueba que apunte a https://kumo-test.invalid.
async page => {
  const base = await page.evaluate(() => location.origin);
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) throw Error("Solo para pruebas locales");
  const test = "https://kumo-test.invalid";
  const mobile = await page.evaluate(() => navigator.maxTouchPoints > 0);
  const mode = mobile ? "movil" : "escritorio";
  const data = [];
  let showProducts, showStock;
  const productsReady = new Promise(resolve=>{showProducts=resolve;});
  const stockReady = new Promise(resolve=>{showStock=resolve;});
  const inventory = new Map();
  let privateReads = 0;
  const photos = [];
  const checks = [];
  let admin = false;
  let revoked = false;
  let requests = 0;
  let rejectIncrease = false;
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
    if (url.pathname==="/rest/v1/rpc/kumo_disponibilidad") {
      const qty = Object.assign({}, ...inventory.values());
      const order = req.postDataJSON().p_pedido;
      if (rejectIncrease && order["calentador-crema:M"]===2) return reply({},503);
      return reply({
        agotados:Object.keys(qty).filter(id=>qty[id]===0),
        insuficientes:Object.keys(qty).filter(id=>qty[id]>0 && order[id]>qty[id])
      });
    }
    if (url.pathname==="/rest/v1/kumo_stock") {
      await stockReady;
      privateReads++;
      if (!admin || revoked) return reply({},403);
      const id = url.searchParams.get("prenda_id").slice(3);
      return reply(Object.entries(inventory.get(id) ?? {}).map(([key,cantidad])=>{
        const [variante,talla="U"]=key.split(":");
        return {variante,talla,cantidad};
      }));
    }
    if (url.pathname==="/rest/v1/rpc/kumo_guardar_prenda") {
      if (!admin || revoked) return reply({},403);
      const {p_id:id,p_revision:revision,p_datos:fields,p_original:original,p_stock:qty}=req.postDataJSON();
      let row=data.find(r=>r.id===id);
      if (revision===null) {
        row={id,original,revision:1};
        data.unshift(row);
      } else if (row?.revision===revision) row.revision++;
      else return reply([]);
      Object.assign(row,fields);
      inventory.set(id,qty);
      return reply([row]);
    }
    if (url.pathname==="/rest/v1/kumo_prendas") {
      if (req.method()==="GET") {
        await productsReady;
        return reply(data);
      }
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
      const model=data.some(row=>row.variantes?.some(v=>v.modelo?.ruta && url.pathname.endsWith(v.modelo.ruta)));
      return route.fulfill({path:model?"public/prendas/calentador-modelo-1.webp":"public/prendas/spider-360.webp",contentType:"image/webp",headers});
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
  await dialog.locator(".inventory-placeholder").waitFor({timeout:3500});
  check(!await dialog.getByText(/cargando/i).count(),"Esqueleto del panel sin texto de carga");
  await capture("panel-esqueleto");
  showProducts();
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
  const modelFile="public/prendas/calentador-modelo-1.webp";
  const setModel=(color,file)=>dialog.getByLabel("Foto de modelo de "+color,{exact:true}).setInputFiles(file);
  await setModel("Negro","package.json");
  check(await dialog.getByText(/Elige una foto de modelo/).isVisible(),"Validación del archivo de modelo");
  await setModel("Negro",modelFile);
  await dialog.locator(".variant-editor").first().evaluate(el=>el.scrollIntoView({block:"center"}));
  await dialog.locator(".model-thumb img").evaluate(img=>img.decode());
  await capture("editor-modelo");
  await dialog.evaluate(el=>{el.scrollTop=0;});
  await capture("panel");
  check(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),"Panel sin desbordamiento");
  await press("Publicar prenda");
  await shown("Nueva prenda");
  check(data.length===1 && photos.length===3 && data[0].tallas.join()==="M,L" && data[0].colores.join()==="Negro,Blanco","Publicación con fotos, colores y tallas");
  const originalModel=data[0].variantes[0].modelo;
  check(originalModel.ancho===728 && originalModel.alto===1536 && !data[0].variantes[1].modelo,
    "Modelo vertical por color independiente de la galería");
  check(data[0].precio===20.5, "Precio con coma decimal");
  await press("Editar Camiseta de prueba, negro");
  await dialog.locator(".stock-placeholder").waitFor({timeout:3500});
  check(await button("Guardar cambios").isDisabled(),"Bloquear guardado hasta recibir las existencias");
  showStock();
  await amount.fill("21.35");
  await press("Otro color");
  await dialog.locator("input[aria-label='Nombre del color']").last().fill("Azul");
  await dialog.locator('input[type=color]').last().fill("#3455aa");
  await page.getByLabel("Foto Azul").setInputFiles("public/prendas/core-360.webp");
  await setModel("Blanco",modelFile);
  await setModel("Negro",modelFile);
  await press("Guardar cambios");
  await shown("Nueva prenda");
  check(data.length===1 && photos.length===5 && data[0].precio===21.35 && data[0].variantes[2].hex==="#3455aa","Edición con nuevo color y fotos anteriores");
  check(!photos.some(path=>path.endsWith(originalModel.ruta)),"Retirar modelo sustituido de Storage");
  const [black,white]=data[0].variantes.map(v=>v.modelo?.ruta);
  await dialog.getByRole("searchbox").fill("core");
  check(await dialog.locator(".inventory-row").count()===1, "Búsqueda de inventario");
  await press("Editar Sudadera Core, blanco");
  await amount.fill("34.95");
  await press("Guardar cambios");
  await shown("Nueva prenda");
  check(data.length===2 && data[0].original==="core" && photos.length===5, "Guardar una prenda inicial sin reenviar foto");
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
  const modelImg=dialog.locator(".model-photo img");
  check(black!==white && (await modelImg.getAttribute("src")).endsWith(black),"Modelo negro al recargar");
  await dialog.getByRole("radio",{name:"M",exact:true}).check();
  await dialog.getByRole("radio",{name:"L",exact:true}).check();
  check((await modelImg.getAttribute("src")).endsWith(black),"Cambiar talla conserva el modelo");
  await dialog.getByRole("radio",{name:"Azul"}).check();
  check(!await modelImg.count(),"Color sin foto de modelo sin espacio vacío");
  await dialog.getByRole("radio",{name:"Blanco"}).check();
  check((await modelImg.getAttribute("src")).endsWith(white),"Cambiar color muestra su modelo");
  await dialog.getByRole("radio",{name:"L",exact:true}).check();
  await press("Añadir al carrito");
  await dialog.getByText("Blanco · Talla L").waitFor();
  check(await dialog.getByText("Blanco · Talla L").isVisible(),"Prenda persistente en catálogo y carrito");
  await press("Sumar una unidad de Camiseta de prueba, blanco, talla L");
  await dialog.getByText("$42.70",{exact:true}).first().waitFor();
  check(await dialog.locator(".cart-amount strong").innerText()==="$42.70","Importe exacto por cantidad");
  await capture("importe");
  await page.evaluate(()=>{ window.open=url=>{ window.testLink=url; return null; }; });
  await press("Comprar");
  await page.waitForFunction(()=>window.testLink,null,{timeout:3500});
  const message=await page.evaluate(()=>new URL(window.testLink).searchParams.get("text"));
  check(message==="¡Hola! Me gustaría comprar 2 × Camiseta de prueba (Blanco, talla L). ¿Tienes disponibilidad?",
    "Consulta de WhatsApp con una sola combinación");
  await press("Cerrar");
  const quickAdd="Añadir al carrito Camiseta Spider, negro";
  inventory.set("spider",{spider:1});
  await press(quickAdd);
  await dialog.locator(".pending-price").waitFor();
  check(await dialog.locator(".pending-price").isVisible() && !await dialog.locator(".cart-amount").count(),"Evitar total parcial con precios pendientes");
  await dialog.getByText("Máximo disponible",{exact:true}).waitFor({timeout:3500});
  check(await button("Sumar una unidad de Camiseta Spider, negro").isDisabled() &&
    await button("Sumar una unidad de Camiseta de prueba, blanco, talla L").isEnabled(),
    "El límite de una prenda sin talla no bloquea otras prendas");
  await press("Cerrar");
  check(await button(quickAdd).isDisabled(),"Respetar el límite desde el acceso rápido");
  inventory.delete("spider");
  await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(()=>!document.querySelector('[aria-label="Añadir al carrito Camiseta Spider, negro"]').disabled,null,{timeout:3500});
  check(await button(quickAdd).isEnabled(),"Reactivar el acceso rápido al retirar el límite");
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
  await press("Quitar foto de modelo de Blanco");
  await dialog.locator(".variant-editor").first().evaluate(el=>el.scrollIntoView());
  await capture("fotos");
  for(const color of ["Rojo","Verde","Vino","Arena"]) {
    await choose(color);
    await upload(color,image);
  }
  await press("Guardar cambios");
  await shown("Nueva prenda");
  const row = data.find(r=>!r.original);
  check(row.colores.length===7 && photos.length===10 && row.variantes[0].extras.length===1 &&
    row.variantes[1].extras.length===1,"Siete colores y dos galerías independientes");
  check(!photos.some(path=>path.endsWith(white)) && row.variantes[0].modelo.ruta===black,
    "Quitar un modelo conserva el otro al editar la portada");
  await press("Cerrar");
  await page.reload();
  await shown("Ver Camiseta de prueba, negro");
  check(!await page.locator(".products .cover-back").count(),"Sin reverso automático para productos de varios colores");
  await press("Ver Camiseta de prueba, negro");
  const source=()=>dialog.locator(".detail").getAttribute("src");
  check((await source()).endsWith(row.variantes[0].foto),"Portada tras recargar");
  await press("Ver foto 2 de 2, Negro");
  check((await source()).endsWith(row.variantes[0].extras[0]),"Segunda vista del color");
  check((await modelImg.getAttribute("src")).endsWith(black),"Galería independiente del modelo");
  await dialog.getByRole("radio",{name:"Blanco"}).check();
  check(!await modelImg.count(),"La foto quitada sigue ausente al recargar");
  check((await source()).endsWith(row.variantes[1].foto),"Restablecer portada al cambiar de color");
  await capture("galeria");
  await press("Cerrar");
  await panel();
  await press(editTest);
  const front=row.variantes[0].foto;
  const rear=row.variantes[0].extras[0];
  await upload("Negro",image);
  await press("Usar como contraportada la foto 3 de Negro");
  await press("Usar como contraportada la foto 2 de Negro");
  await press("Intercambiar portada y contraportada de Negro");
  await press("Usar como contraportada la foto 2 de Blanco");
  await press("Quitar foto 2 de Blanco");
  await press("Guardar cambios");
  await shown("Nueva prenda");
  check(photos.length===10 && !row.variantes[1].extras.length && row.variantes[1].contraportada===null,
    "Eliminar la contraportada de un color sin afectar a los demás");
  check(row.variantes[0].foto===rear && row.variantes[0].extras[0]===front && row.variantes[0].contraportada===1,
    "Intercambiar las dos vistas sin volver a subirlas");
  await press("Cerrar");
  await page.reload();
  await shown("Ver Camiseta de prueba, negro");
  const card=button("Ver Camiseta de prueba, negro");
  const back=card.locator(".cover-back");
  await back.waitFor({state:"attached",timeout:3500});
  check((await back.getAttribute("src")).endsWith(front) && (await card.locator("picture img").getAttribute("src")).endsWith(rear),
    "Recuperar las dos vistas elegidas en una galería de tres fotos");
  if(mobile) check(!await back.isVisible(),"Mantener la portada al tocar");
  else {
    await card.hover();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector(".cover-back")).opacity==="1",null,{timeout:3500});
    check(await back.isVisible(),"Mostrar la contraportada elegida al pasar el ratón");
  }
  await panel();
  await press("Editar Sudadera Web Zip, negro");
  await upload("Negro","public/prendas/mini.webp");
  const clearBack="Quitar contraportada de Negro";
  await shown(clearBack);
  await dialog.locator(".variant-editor").first().evaluate(el=>el.scrollIntoView({block:"center"}));
  await capture("portada");
  check(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),"Controles de portada sin desbordamiento");
  await press(clearBack);
  await press("Guardar cambios");
  await shown("Nueva prenda");
  const web=data.find(r=>r.original==="web").variantes[0];
  check(web.contraportada===null && web.extras.length===1,"Desactivar el reverso automático sin borrar la foto");
  await press("Cerrar");
  await page.reload();
  await shown("Ver Sudadera Web Zip, negro");
  check(!await button("Ver Sudadera Web Zip, negro").locator(".cover-pair").count(),"Mantener desactivado al recargar");
  await panel();
  await press(editTest);
  await press("Quitar foto 1 de Negro");
  await press("Guardar cambios");
  await shown("Nueva prenda");
  check(row.variantes[0].contraportada===1 && row.variantes[0].extras[0]===front && !photos.some(path=>path.endsWith(rear)),
    "Mantener el reverso al eliminar la portada si queda otra foto");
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
  await panel();
  await press("Editar Calentador, negro");
  check(await dialog.locator(".model-thumb").count()===5,"Previsualizar los modelos originales");
  await press("Quitar foto de modelo de Negro");
  await dialog.getByLabel("Nombre del color",{exact:true}).last().fill("Café oscuro");
  await dialog.getByRole("switch").check();
  const fields = dialog.getByRole("spinbutton");
  check(await fields.count()===15,"Stock por color y talla");
  for(let i=0;i<15;i++) await fields.nth(i).fill(i===4?"2":"0");
  await dialog.locator(".stock-editor").evaluate(el=>el.scrollIntoView({block:"center"}));
  await capture("stock");
  check(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),"Inventario adaptable");
  await press("Guardar cambios");
  await shown("Nueva prenda");
  const garment=data.find(r=>r.original==="calentador");
  const qty=inventory.get(garment.id);
  check(qty["calentador-crema:M"]===2 && !JSON.stringify(garment).includes("cantidad"),"Stock separado del catálogo");
  await press("Editar Calentador, negro");
  await fields.nth(4).waitFor({timeout:3500});
  check(await dialog.locator(".variant-editor").last().locator(".model-thumb").count()===1,
    "Conservar el modelo original al renombrar el color");
  check(await fields.nth(4).inputValue()==="2","Recuperar cantidades al editar");
  await press("Cerrar");
  await press("Filtros");
  await press("Negro");
  await dialog.getByRole("button",{name:/Ver resultados/}).click();
  check(await button("Calentador, negro, agotado").isDisabled(),"Filtro de color agotado");
  await press("Quitar filtro Negro");
  await press("Ver Calentador, crema");
  check(await dialog.locator('.model-photo[data-position=left]').count()===1,"Mantener el encuadre original del modelo crema");
  await modelImg.scrollIntoViewIfNeeded();
  await modelImg.evaluate(img=>img.decode());
  await capture("modelo-crema");
  const radio=name=>dialog.getByRole("radio",{name,exact:true});
  check(await radio("Negro, agotado").isDisabled() && await radio("S").isDisabled() && await radio("M").isEnabled(),"Bloquear solo combinaciones agotadas");
  await radio("M").check();
  await press("Añadir al carrito");
  const plus=button("Sumar una unidad de Calentador, crema, talla M");
  const minus="Restar una unidad de Calentador, crema, talla M";
  const storedQty=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("kumo:carrito"))["calentador-crema:M"]);
  const limit=dialog.getByText("Máximo disponible",{exact:true});
  await plus.waitFor();
  rejectIncrease=true;
  await press("Sumar una unidad de Calentador, crema, talla M");
  await dialog.getByText(/No pudimos comprobar/).waitFor({timeout:3500});
  check(await storedQty()===1,"Un fallo de red nunca autoriza el aumento");
  rejectIncrease=false;
  await plus.evaluate(el=>{for(let i=0;i<10;i++) el.click();});
  await limit.waitFor({timeout:3500});
  check(await plus.isDisabled() && await storedQty()===2 && await button("Comprar").isEnabled(),
    "Diez clics rápidos respetan el máximo de dos y permiten comprar");
  await capture("limite");
  await press("Cerrar");
  await press("Ver Calentador, crema");
  await radio("M").check();
  check(await button("Máximo en el carrito").isDisabled(),"La ficha tampoco permite superar el límite");
  await press("Cerrar");
  await page.evaluate(()=>{
    const cart=JSON.parse(localStorage.getItem("kumo:carrito"));
    localStorage.setItem("kumo:carrito",JSON.stringify({...cart, "calentador-crema:M":7}));
  });
  await page.reload();
  await shown("Carrito, 3 prendas");
  check(await storedQty()===2,"Ajustar un carrito guardado con siete unidades si quedan dos");
  await press("Carrito, 3 prendas");
  await press(minus);
  await press("Sumar una unidad de Calentador, crema, talla M");
  await limit.waitFor();
  check(await storedQty()===2,"Restar permite volver a añadir");
  await page.evaluate(()=>{window.testLink=null;window.open=url=>{window.testLink=url;return null;};});
  qty["calentador-crema:M"]=1;
  await press("Comprar");
  await dialog.getByText(/Revisa las cantidades ajustadas/).waitFor({timeout:3500});
  check(await storedQty()===1 && !await page.evaluate(()=>window.testLink),"Corregir el pedido si baja el stock antes de WhatsApp");
  qty["calentador-crema:M"]=0;
  await press("Comprar");
  await dialog.getByText("Agotado",{exact:true}).waitFor({timeout:3500});
  check(await button("Comprar").isDisabled() && !await page.evaluate(()=>window.testLink),"Bloquear agotamiento con carrito abierto");
  await press("Cerrar");
  await page.reload();
  const disabled=button("Calentador, negro, agotado");
  await disabled.waitFor({timeout:4000});
  check(await disabled.isDisabled() && !await disabled.locator("..").locator(".quick-add").count(),"Bloquear ficha y acceso rápido");
  check(await disabled.locator("img").evaluate(img=>getComputedStyle(img).filter.includes("grayscale")),"Imagen agotada en gris");
  await page.screenshot({path:".playwright-cli/"+mode+"-agotado.png",animations:"disabled",scale:"css"});
  await press("Carrito, 2 prendas");
  check(await button("Comprar").isDisabled(),"Carrito guardado bloqueado");
  await press("Cerrar");
  await panel();
  await press("Editar Calentador, negro");
  await fields.first().fill("3");
  await press("Guardar cambios");
  await shown("Nueva prenda");
  await press("Cerrar");
  check(await button("Ver Calentador, negro").isEnabled(),"Reposición desde el panel");
  await press("Ver Calentador, negro");
  check(!await modelImg.count(),"Respetar la eliminación explícita de un modelo original");
  await press("Cerrar");
  await press("Mi cuenta");
  await shown("Panel de control");
  revoked=true;
  await press("Panel de control");
  await button("Panel de control").waitFor({state:"hidden",timeout:4000});
  check(!await button("Publicar prenda").count(),"Revocación con sesión abierta");
  await press("Cerrar sesión");
  await shown("Iniciar sesión");
  const reads=privateReads;
  await page.reload();
  await shown("Ver Calentador, negro");
  check(reads===privateReads && !await page.getByRole("spinbutton").count(),"Visitante sin consulta de unidades");
  check(!await button("Panel de control").count(),"Cierre de sesión");
  return {mode,passed:checks.length,checks};
}
