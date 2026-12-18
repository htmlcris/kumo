---
name: KUMO
description: Catálogo de ropa urbana en blanco y negro.
colors:
  p-ink: "#000000"
  p-bg: "#ffffff"
  p-surface: "#eeeeee"
  p-muted: "#555555"
  line: "#dddddd"
  action-hover: "#262626"
typography:
  display:
    fontFamily: '"Archivo Variable", sans-serif'
    fontSize: "clamp(44px, 4.25vw, 82px)"
    fontWeight: 820
    lineHeight: 1
    letterSpacing: "-0.04em"
  panel:
    fontFamily: '"Archivo Variable", sans-serif'
    fontSize: "25px"
    fontWeight: 820
    lineHeight: 1
    letterSpacing: "-0.04em"
  body:
    fontFamily: '"Archivo Variable", sans-serif'
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.4
  product:
    fontFamily: '"Archivo Variable", sans-serif'
    fontSize: "clamp(14px, 1.07vw, 18px)"
    fontWeight: 670
    lineHeight: 1.24
    letterSpacing: "-0.015em"
  action:
    fontFamily: '"Archivo Variable", sans-serif'
    fontSize: "14px"
    fontWeight: 600
    letterSpacing: "0.03em"
  category:
    fontFamily: '"Archivo Variable", sans-serif'
    fontSize: "13px"
    fontWeight: 550
    letterSpacing: "0.025em"
rounded:
  sharp: "0px"
  circle: "50%"
spacing:
  gutter: "clamp(24px, 3.65vw, 80px)"
  column: "clamp(14px, 1.35vw, 32px)"
  row: "38px"
  gutter-mobile: "18px"
components:
  button-primary:
    backgroundColor: "{colors.p-ink}"
    textColor: "{colors.p-bg}"
    typography: "{typography.action}"
    rounded: "{rounded.sharp}"
    width: "100%"
    padding: "12px 18px"
  button-primary-hover:
    backgroundColor: "{colors.action-hover}"
  button-clear:
    textColor: "{colors.p-ink}"
    padding: "0px"
  category-nav:
    typography: "{typography.category}"
    textColor: "{colors.p-ink}"
  product-card:
    width: "100%"
    typography: "{typography.product}"
    textColor: "{colors.p-ink}"
    rounded: "{rounded.sharp}"
  quick-add:
    size: "44px"
    textColor: "{colors.p-ink}"
  filter-chip:
    backgroundColor: "{colors.p-surface}"
    rounded: "{rounded.sharp}"
    padding: "0px 16px"
  buy:
    backgroundColor: "{colors.p-ink}"
    rounded: "999px"
  brand:
    width: "87px"
---

# Design System: KUMO

## Overview

**KUMO en blanco y negro**

La araña desciende por un hilo y se posa sobre las letras de KUMO. Al abrirse el fondo blanco, la marca queda centrada en la cabecera.

Las fotografías ocupan todo el ancho de cada columna. El nombre de la prenda y el color se leen debajo, siempre sobre blanco.

- Fotos monocromas de borde recto.
- Títulos compactos en mayúsculas.
- Acciones principales en negro con texto blanco.

## Colors

El negro identifica la marca, el texto principal y las acciones. El gris claro enmarca las prendas y distingue el filtro aplicado. Un gris más oscuro separa el color de la prenda de su nombre. Las líneas finas delimitan la cabecera, el pie y los paneles.

## Typography

Archivo Variable cubre toda la interfaz. El título principal usa un ancho del 91 % y lleva el recuento en superíndice. Las categorías ganan peso al seleccionarse (750). Los nombres de prendas se leen en mayúsculas y las descripciones en caja normal.

## Layout

El catálogo se centra en un ancho máximo de 1960 px. La cuadrícula pasa de cuatro columnas a tres hasta 1000 px y a dos hasta 760 px. En móvil las filas se separan 24 px y las columnas 10 px. Las categorías ocupan una segunda fila. Hasta 520 px, un icono identifica el selector de orden. Hasta 370 px, el margen lateral baja a 12 px.

El carrito separa cada combinación de color y talla y muestra la cantidad. El botón Comprar queda al pie del panel y abre WhatsApp con un borrador.

## Elevation & Depth

La cuadrícula se mantiene plana, sin sombras. Al pasar el puntero, la prenda sube 2 px y la foto se amplía un 3 % dentro del recorte. La ficha y los filtros entran desde la derecha en un panel blanco de hasta 470 px. Un velo negro al 36 % atenúa el catálogo.

## Shapes

Las fotos y los campos tienen esquinas rectas. Las muestras de color y el contador del carrito son circulares. Comprar tiene fondo negro mate, extremos redondeados y texto blanco. Los iconos de la cabecera tienen un área interactiva de 44 × 44 px.

## Components

- **Marca.** La araña mide el 51 % del ancho del logotipo. Un clic o una tecla interrumpe la entrada de 1,85 s.
- **Categorías.** Una línea negra aparece al pasar el puntero y permanece bajo la categoría activa.
- **Cuenta.** El icono abre el inicio de sesión en el panel lateral. Al entrar se muestra el correo y la acción de cerrar sesión. Solo las cuentas administradoras ven el botón Panel de control. En móvil, el icono de cuenta ocupa la izquierda de la cabecera y las redes pasan al pie.
- **Panel de control.** Mis prendas reúne el buscador y las filas de edición. Los campos muestran categoría y precio en una fila. Las tallas y colores permiten selección múltiple. Cada color conserva muestra, nombre, foto y vista previa. Los importes usan cifras tabulares.
- **Prenda.** La foto conserva la proporción 757 × 897. El botón más abre la ficha para elegir talla y color si hay opciones. En prendas sin opciones añade una unidad y abre el carrito.
- **Variantes.** La foto cambia con el color. Las muestras circulares usan un anillo para marcar la selección. Las tallas son controles rectangulares de 46 px y la activa se muestra sobre negro.
- **Filtros.** Una marca indica el color elegido. El filtro aplicado incluye una cruz para quitarlo. La acción de limpiar se desactiva si no hay selección.
- **Acciones.** El botón principal mide al menos 52 px de alto y pasa a gris oscuro al acercar el puntero. En Comprar aparece una flecha al pasar el cursor y el botón se comprime al pulsarlo. Con movimiento reducido solo cambia el tono.
- **Campos.** La búsqueda lleva una línea inferior.

## Do's and Don'ts

### Do

- **Conserva** el foco visible de 2 px con 3 px de separación en los botones.
- **Mantén** el botón de añadir como control independiente del botón que abre la ficha.

### Don't

- **Evita** reproducir la entrada cuando se solicita movimiento reducido.
- **Evita** colocar el nombre de la prenda sobre la fotografía.

