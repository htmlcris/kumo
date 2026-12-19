# KUMO

Catálogo unisex en Next.js y TypeScript. La vista inicial abre la cuadrícula después de la animación de la araña. El enlace `/#catalogo` omite la entrada. También se puede saltar con un clic o una tecla. El sitio respeta la preferencia de movimiento reducido del dispositivo.

## Desarrollo

Usa Node.js 22 o posterior. Con `npm ci` instalas las dependencias y con `npm run dev` abres el servidor de desarrollo en [localhost:3000](http://localhost:3000/). Ejecuta `npm run check` para comprobar los tipos y `npm run build` para generar el sitio estático en `out/`.

## Activar Supabase

1. Abre el proyecto de la tienda. En **Authentication → Users**, comprueba que el UID de tu cuenta sea `6d584563-2b63-44fb-96d2-53ff696e2ffe`. Debes poder acceder con correo y contraseña. Si tu cuenta tiene otro UID, cambia la asignación al final del script antes de ejecutarlo.
2. En **SQL Editor**, ejecuta [supabase/kumo.sql](supabase/kumo.sql) una sola vez para la instalación inicial. Aplica en orden las migraciones pendientes de [gestión de prendas](supabase/migrations/20261218_gestion_prendas.sql), [galerías y eliminación](supabase/migrations/20261219_galerias_y_eliminacion.sql), [stock privado](supabase/migrations/20261220_stock_privado.sql) y [protección de fotos de modelo](supabase/migrations/20261221_foto_modelo.sql). Si ya configuraste el stock, solo necesitas la última.
3. Copia la URL del proyecto y la [clave pública](https://supabase.com/docs/guides/getting-started/api-keys) de Connect en el archivo `.env` de la raíz.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://TU_PROYECTO.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REEMPLAZAR
```

4. Reinicia `npm run dev`. Si publicas la exportación estática, configura ambas variables antes de ejecutar `npm run build` y vuelve a desplegar `out/`. Nunca pongas `service_role`, claves secretas o contraseñas en variables públicas.
5. Abre el icono de cuenta, inicia sesión y pulsa **Panel de control**. Para restringir también el alta desde la API de Auth, desactiva **Allow new users to sign up** en la [configuración de Authentication](https://supabase.com/docs/guides/auth/general-configuration). Ten en cuenta que afecta a todas las aplicaciones de ese proyecto.

### Permisos

La web solo ofrece inicio y cierre de sesión. Las cuentas creadas en Authentication carecen de permisos administrativos por defecto. La tabla `kumo_roles` asigna un rol de la aplicación al UID. Cada cuenta únicamente puede leer su propia fila. El permiso se comprueba con `kumo_es_admin()` antes de abrir el panel y publicar. Las políticas de [PostgreSQL](https://supabase.com/docs/guides/database/postgres/row-level-security) y [Storage](https://supabase.com/docs/guides/storage/security/access-control) aplican las restricciones a las escrituras incluso si alguien modifica la interfaz.

Puedes verificar el resultado en el SQL Editor del proyecto.

```sql
select user_id, rol from public.kumo_roles
where user_id = '6d584563-2b63-44fb-96d2-53ff696e2ffe';
```

Para asignar el rol a otra cuenta, ejecuta solo el bloque de asignación al final de [kumo.sql](supabase/kumo.sql), desde `insert into public.kumo_roles` hasta `returning user_id, rol;`, con el UID correspondiente. Para retirarlo, cambia la columna `rol` de esa fila a `usuario` en Table Editor. El cambio se aplica a la siguiente escritura. La interfaz vuelve a consultar los permisos al recuperar el foco, al abrir la cuenta y cada minuto con la página visible.

### Publicar, editar y eliminar prendas

En **Mi cuenta → Panel de control**, pulsa **Nueva prenda** o busca un producto en **Mis prendas**. Al elegir una fila puedes cambiar nombre, categoría, precio, descripción, tallas, colores y fotos. Si otra persona guardó una versión más reciente, recarga el catálogo antes de editar de nuevo.

Cada prenda tiene un precio en USD para todas sus variantes. Se admiten hasta dos decimales, con punto o coma. Las prendas anteriores pueden seguir sin precio. El carrito y WhatsApp calculan el importe en centavos y solo muestran un total monetario cuando todas las prendas tienen precio.

Elige hasta 24 colores entre los tonos de la paleta y los que crees con **Otro color**. Puedes ajustar el nombre y el tono. Usa **Añadir fotos** para seleccionar varias imágenes a la vez. Se admiten de 1 a 8 fotos por color en JPG, PNG o WebP de hasta 10 MB cada una. La aplicación encuadra la imagen sin recortarla y genera un WebP de 757 × 897. Pulsa una miniatura para elegir la portada o la cruz para retirar la imagen. Los cambios se aplican al guardar. Todas las tallas elegidas se aplican a cada color.

Debajo de **Añadir fotos**, usa **Foto de modelo → Añadir** para subir una imagen opcional de la prenda puesta. Cada color tiene su propia foto para todas las tallas, además de las ocho imágenes de la galería. Se admiten los mismos formatos y tamaños. Se conservan las proporciones con un máximo de 1536 px en el lado largo. Puedes pulsar **Cambiar** o quitarla con la cruz y guardar. Las fotos originales del calentador también se pueden sustituir o retirar.

En la tienda puedes combinar varios colores en **Filtros**. La ficha muestra la galería del color elegido y, si existe, la foto de modelo al final de la descripción. El carrito usa la portada de la galería.

Al final de **Editar prenda**, pulsa **Eliminar prenda** y revisa el nombre antes de confirmar. La eliminación es definitiva y afecta a todos los colores. Las prendas creadas en el panel se borran de la tabla. Las iniciales se sustituyen por una marca con `eliminada = true` para que la versión estática no las vuelva a mostrar.

El bucket público `kumo-prendas` está reservado para fotos de catálogo. La tabla `kumo_prendas` contiene las altas y los cambios a las nueve prendas iniciales. La primera edición de una prenda local guarda una fila con su identificador en `original`. El catálogo usa esa fila en el lugar de la prenda inicial. Las ediciones sucesivas actualizan la misma fila. Las fotos se guardan en rutas nuevas. Después de confirmar un cambio, la aplicación solicita retirar los archivos descartados. Las políticas de Storage protegen las portadas y fotos adicionales aún en uso. Si la limpieza falla, pueden quedar archivos sin usar en el bucket.

Sin configuración se mantiene el catálogo local y el acceso queda desactivado. Si la consulta a Supabase falla, la tienda ofrece reintentar antes de mostrar productos para evitar que reaparezcan prendas eliminadas.

### Controlar existencias

En **Panel de control → Mis prendas**, abre una prenda y activa **Controlar stock**. Rellena cada cruce de color y talla con las unidades reales y guarda. Para prendas sin tallas se usa una columna **Única**. Las prendas sin control de stock conservan la disponibilidad anterior. Desactivar el control y guardar elimina sus cantidades. Quitar una talla o color y guardar elimina las existencias de esa combinación.

Con cero unidades se bloquea la combinación. Si se agotan todas las tallas de un color, la tienda muestra primero otro disponible. La foto pasa a gris y aparece **Agotado** cuando se agotan todas las opciones que coinciden con la búsqueda o los filtros. El catálogo vuelve a consultar al recuperar el foco y cada 30 segundos mientras está visible.

Solo los administradores acceden a las cantidades de `kumo_stock`. La función `kumo_guardar_prenda` guarda los datos públicos y el inventario en una transacción. La tienda consulta `kumo_disponibilidad` al comprar para detectar artículos agotados o cantidades insuficientes. Abrir WhatsApp no reserva ni descuenta unidades. Actualiza el stock desde el panel al confirmar cada venta y al reponer.

## Pruebas de navegación

Con la compilación de prueba indicada abajo, ejecuta `playwright-cli run-code --filename=tests/carga.js` en una sesión nueva desde `/404.html`. La prueba demora por separado los datos y las fotografías, simula un error y comprueba el reintento, el movimiento reducido y la posición de las imágenes. Repite con `--mobile` al abrir otra sesión para probar las pantallas pequeñas.

Ejecuta `npm run test:roles` para probar el SQL con PostgreSQL local en memoria y esquemas mínimos de Auth y Storage. [tests/acceso.js](tests/acceso.js) usa playwright-cli con la API simulada. Para esa prueba aislada compila con `NEXT_PUBLIC_SUPABASE_URL=https://kumo-test.invalid` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_simulacion_local`, sirve la exportación en local y abre inicialmente `/404.html` para que la interceptación de red se instale antes de abrir el catálogo. Compila de nuevo con los valores reales al terminar.

Con el servidor de desarrollo en marcha, ejecuta estas órdenes desde la raíz del proyecto. Requieren `playwright-cli` y Microsoft Edge instalados. Usa sesiones nuevas con el carrito vacío.

```powershell
playwright-cli -s=kumo-desktop open http://127.0.0.1:3000/ --browser=msedge
playwright-cli -s=kumo-desktop resize 1440 900
playwright-cli -s=kumo-desktop run-code --filename=tests/flows.js
playwright-cli -s=kumo-desktop close

playwright-cli -s=kumo-mobile open http://127.0.0.1:3000/ --browser=msedge --mobile
playwright-cli -s=kumo-mobile run-code --filename=tests/flows.js
playwright-cli -s=kumo-mobile close
```

[El recorrido](tests/flows.js) comprueba la entrada, el catálogo, el carrito, la navegación por teclado y la apertura de enlaces externos. Guarda las capturas en `.playwright-cli/`. El recorrido intercepta las pestañas de WhatsApp y redes sociales para comprobar los destinos sin contactar a la tienda. Las pruebas esperan nueve productos. También comprueban los cinco colores del calentador, la selección de talla y el pedido con varias combinaciones.

## Conectar los datos

- [app/products.ts](app/products.ts) define ocho prendas de ejemplo y un calentador con cinco variantes. Cada variante tiene un identificador único y un color. Las tallas S, M y L se definen en el producto. El carrito usa el identificador de la variante y la talla cuando corresponde. [app/page.tsx](app/page.tsx) entrega la lista al catálogo. Mantén identificadores estables para conservar el carrito local.
- [app/catalog.tsx](app/catalog.tsx) usa el identificador de cada variante para cargar cada foto en `public/prendas/`. Cada diseño tiene un WebP para la ficha y dos miniaturas con sufijos `-360` y `-640`. Las tres fotos de modelo del calentador son las que proporcionó KUMO, convertidas a WebP. La ficha encuadra el lado que corresponde al color. Las vistas del calentador sobre gris se generaron a partir de esas referencias. Revisa el tono, los bajos y el bordado antes de publicar. Las otras ocho prendas y `public/campana.webp` son ejemplos generados.
- [app/contact.ts](app/contact.ts) contiene el contacto de la tienda. El número de WhatsApp se usa en formato internacional. «Comprar» abre el chat con un borrador que incluye prendas, colores, tallas y cantidades. El cliente decide si lo envía. Abrir WhatsApp conserva el carrito.
- Para personalizar los enlaces, define en `.env` las variables `NEXT_PUBLIC_INSTAGRAM_URL` y `NEXT_PUBLIC_TIKTOK_URL` con las URL completas de los perfiles. Por defecto se usan la página principal de Instagram y el perfil de TikTok @kumo11_. Puedes cambiar el número con `NEXT_PUBLIC_WHATSAPP_NUMBER` y la URL del sitio con `NEXT_PUBLIC_SITE_URL`. Reinicia el servidor o recompila para aplicar los cambios.
- [next.config.ts](next.config.ts) genera una exportación estática. Para usar rutas de servidor de Next.js elimina `output: "export"` y despliega con el servidor. Mantén los secretos de la base de datos fuera de las variables públicas.

## Marca

El logo se obtuvo del PNG facilitado. La animación vive en [app/brand.tsx](app/brand.tsx) y [app/globals.css](app/globals.css). [El botón Comprar](app/cart.tsx) usa transiciones CSS y respeta la preferencia de movimiento reducido. Archivo se aloja localmente. Los iconos de interfaz son de Lucide. Las marcas de redes sociales pertenecen a sus titulares y se detallan en [los créditos](public/social/icons-credits.json).
