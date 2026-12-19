# UX-3 · Dónde conviene la hoja de filtros (19-12-2026)

Estado: **análisis y propuesta. No hay cambios de código.** Ninguna propuesta se implementa hasta que el propietario decida (sección 8).

Rama de trabajo: `claude/epic-cerf-0tu9dr`. Base: `4ceb767`, igual en `dev/evalia-core` y `main`.

## 1. Pedido del propietario

Mensaje del 19-12-2026: analizar en qué partes del proyecto tiene sentido aplicar la hoja de filtros de Pedidos.

- **Candidatas que sugirió:** Editar pedido, opciones del pedido, Editar producto y Stock.
- **Condición:** son sugerencias, no obligaciones. Deben analizarse con objetividad.

## 2. Qué es la hoja y qué resuelve

La hoja de filtros de UX-1 (`web/app/record-list-controls.jsx` y `record-list-controls.css`) es un `<dialog>` modal.

- **Forma:**
  - En teléfono es una hoja que sube desde abajo.
  - Desde 700 px de ancho es un panel lateral de hasta 440 px.
- **Partes:**
  - cabecera con icono, título y cierre;
  - cuerpo con desplazamiento propio;
  - pie fijo con una acción secundaria y una principal.
- **Comportamiento:**
  - se cierra con Escape o tocando fuera;
  - bloquea el desplazamiento de la página mientras está abierta;
  - las opciones son filas de 48 px.
- **Dónde se usa hoy:** Pedidos, Productos, Pagos y Clientes.

**Lo que resuelve:** saca de la pantalla una tarea **ocasional** y la ofrece completa, con su confirmación siempre visible. La tarea **principal** de la pantalla gana espacio.

**Lo que cuesta:**
- Al menos un toque más: abrir la hoja.
- Mientras está abierta tapa lo que hay detrás.

Por eso no conviene en todas partes.

## 3. Criterios para decidir

La hoja conviene cuando se cumplen **todas** estas condiciones:

1. **Tarea ocasional.** Es secundaria frente a la tarea principal de la pantalla.
2. **Tarea corta y cerrada.** Es una elección o pocos campos, y termina con una confirmación clara.
3. **El formato actual molesta.** Por ejemplo:
   - hay una lista con desplazamiento dentro de otro desplazamiento;
   - la tarjeta se estira y deforma la cuadrícula;
   - el botón «Guardar» queda muy abajo.
4. **No oculta contexto necesario.** Mientras la hoja está abierta no hace falta ver lo que queda detrás.
5. **Hay muchas opciones o varias dimensiones.** Si son 4 o 5 opciones de un solo tipo, los chips de un toque son más rápidos.

La hoja **no** conviene para:
- formularios largos con fotos;
- datos que se escriben mirando la tarjeta;
- menús de dos acciones.

## 4. Método

- **Simulación local:** el código real de `web/` corre contra un servidor de datos ficticios. No se usaron la base de producción ni la de QA, ni datos de clientes reales.
- **Anchos medidos:** 360 px (teléfono), 768 px (tableta) y 1280 px (PC).
- **Qué se midió:**
  - alto de páginas y paneles;
  - posición de «Guardar»;
  - listas con desplazamiento interno (alto visible frente a alto total);
  - número de toques por tarea.
- **Maquetas:**
  - se insertaron en las páginas reales con las mismas clases CSS de la hoja (`ev-filter-sheet`), sin tocar el código de EVALIA;
  - después se volvió a medir.
- **Imágenes enviadas al propietario:**
  1. Editar pedido: hoy, panel compacto, hoja «Agregar modelo».
  2. Ajustar stock: hoy en PC, propuesta en teléfono, propuesta en PC.
  3. Cargar llegada: hoy y propuesta con pie fijo.
- **Límite:** no hubo prueba en un teléfono real ni con el teclado del teléfono abierto. Eso queda para la vista previa.

## 5. Mediciones del estado actual

Datos del servidor simulado. La posición se mide desde el borde superior de la página o de la tarjeta, según se indica.

| Pantalla | 360 px | 768 px | 1280 px |
|---|---|---|---|
| **Editar pedido**: alto del panel | 2378 | 1998 | 1928 |
| **Editar pedido**: lista «Agregar», visible / total | 240 / 772 (≈ 3 de 10 modelos) | 240 / 382 | 240 / 382 |
| **Editar pedido**: «Guardar» (desde la tarjeta) | 2724 | 2307 | 2269 |
| **Pedido abierto**: «Más opciones» cerrado / abierto | 51 / 192 | 51 / 192 | 51 / 192 |
| **Productos**: tarjeta normal / con «Ajustar stock» abierto | 321 / 738 | 332 / 749 | 332 / 786 |
| **Editar producto**: alto del formulario | 1678 | 1485 | 1574 |
| **Editar producto**: «Guardar» (desde la página) | 1838 | 1605 | 1702 |
| **Cargar llegada**: lista, visible / total | 468 / 1730 | 614 / 1047 | 516 / 1047 |
| **Cargar llegada**: «Guardar» (desde la página) | 1121 | 1208 | 1052 |
| **Conteo**: lista, visible / total | 468 / 1645 | 614 / 1047 | 516 / 1047 |
| **Nuevo pedido**: filtros del selector | 5 chips en una fila de 44 px | igual | igual |

En los tres anchos hubo 0 errores de página.

## 6. Evaluación por pantalla

### 6.1 Editar pedido: «Agregar modelo» en hoja — **Recomendado**

**Problemas de hoy:**
- La lista para agregar modelos tiene su propio desplazamiento de 240 px. En teléfono se ven unos 3 de 10 modelos.
- El panel mide 2378 px a 360. «Guardar» queda a 2724 px del borde de la tarjeta.
- La tarea frecuente es cambiar cantidades de lo que ya está en el pedido, y queda empujada hacia abajo por la tarea ocasional, que es agregar un modelo.

**Propuesta (imagen 1, columna derecha):**
- **Botón «＋ Agregar modelo»** en el panel, que abre la hoja. La hoja tiene:
  - **Chips de filtro:** «★ Nuevos», «Todas» y las tallas, como en Nuevo pedido.
  - **Filas con foto**, nombre, talla, disponible y la marca «Stock nuevo» o «Nuevo».
  - **Mismo orden que hoy:** primero lo nuevo o con stock nuevo, y nunca modelos sin stock.
  - **Al tocar un modelo** la fila pasa a «✓ Agregado».
  - **Pie fijo** con «Cerrar» y «Listo · N agregado».
- **Coste honesto:** agregar un modelo pasa de 1 toque a unos 3 (abrir la hoja, elegir y «Listo»). Cambiar cantidades, que es lo frecuente, queda más arriba y más rápido.

**Complemento sin modal (imagen 1, columna central):**
- **Modelos del pedido en filas compactas** con «Cambiar», como el editor plegado de Nuevo pedido.
- **Pie fijo** con «Total propuesto» y «Cancelar» / «Guardar».
- **Medida de la maqueta:**
  - a 360 px, el panel baja de 2378 a unos 1141 px con un modelo abierto;
  - a 1280 px, baja de 1928 a unos 893 px.

**El editor completo no pasa a ser un modal.** Las cantidades se editan mirando el pedido, y una hoja tan larga tendría el mismo desplazamiento que hoy, pero dentro de una capa.

### 6.2 Opciones del pedido («Más opciones») — **No recomendado**

- Tiene solo 2 acciones, «Repetir» y «Anular y ocultar», y cerrado mide 51 px.
- Una hoja no ahorra espacio: agrega una capa y un toque para lo mismo.
- Las demás secciones del pedido son datos que se escriben con la tarjeta a la vista:
  - pago parcial;
  - enlace privado;
  - destino.

  Ya quedaron ordenadas en UX-2. Moverlas a una hoja ocultaría el contexto (saldo, cliente, prendas).

### 6.3 Editar producto como modal — **No recomendado**

- Es un formulario largo: 1678 px a 360. Incluye fotos, colores, tallas y precios.
- **Riesgos de pasarlo a un modal:**
  - desplazamiento dentro del modal;
  - el teclado del teléfono tapa campos;
  - el selector de archivos del teléfono sale de la página y vuelve;
  - se pierden datos si se toca fuera o se pulsa Escape por error.
- Una página propia es el patrón correcto para este formulario.
- **Lo que sí conviene tomar de la hoja:** una **barra fija con «Guardar»**, porque hoy está a 1838 px en teléfono.
- **El menú «⋮» de la tarjeta funciona bien y no necesita cambios.** Contiene Editar, Duplicar, Historial e Inhabilitar.

### 6.4 Productos: «Ajustar stock» en hoja — **Recomendado**

**Problemas de hoy:**
- El editor se abre dentro de la tarjeta, que pasa de 321 a 738 px en teléfono y de 332 a 786 px en PC.
- En PC estira toda la fila de la cuadrícula y deja huecos vacíos en las tarjetas vecinas (imagen 2, izquierda).
- «Aplicar ajuste» queda debajo del editor.

**Por qué encaja:** es una tarea corta y cerrada sobre un solo modelo, y no necesita ver otras tarjetas.

**Propuesta (imagen 2, centro y derecha):**
- **En la hoja:**
  - **Cifras del modelo:** Publicadas, Comprometidas y Disponibles.
  - **«Movimiento»:** 4 filas de 48 px (＋ Añadir, − Venta física, = Registrar disponibles, ✎ Corregir error de carga).
  - **«Cantidad»:** selector Docenas / Prendas y botones − / +.
  - **Recuadro de efecto**, igual que hoy.
- **Pie fijo** con «Cancelar» y «Guardar ajuste».
- **Toques:** los mismos que hoy.

**Condición:** si hay cambios sin guardar, tocar fuera o pulsar Escape debe pedir confirmación y no cerrar sin avisar.

### 6.5 Stock (Cargar llegada y Conteo): hoja de filtros — **No recomendado**

- Los filtros son la búsqueda y 4 tallas. Con chips basta 1 toque; con una hoja harían falta 3 (abrir, elegir, ver resultados).

**El problema real es otro:**
- la lista tiene su propio desplazamiento: a 360 px se ven 468 de 1730 px;
- el total y «Guardar» quedan debajo de la lista.

**Recomendado en su lugar (imagen 3):**
- quitar el desplazamiento interno de la lista;
- poner un **pie fijo** con el total y «Guardar llegada» (o «Guardar conteo») sobre la barra de navegación del teléfono.

**Opcional:** convertir la casilla «Incluir agotados» de Conteo en un chip junto a las tallas.

### 6.6 Otras pantallas

- **Nuevo pedido:** los filtros del selector (★ Nuevos, Todas y tallas, en una fila de 44 px) ya son correctos. No hace falta una hoja.
- **Clientes y Pagos:** ya usan la hoja desde UX-1.
- **Pagos QR:** no se evaluó, porque es parte del área de seguridad excluida.
- **Vista o registro de clientes:** no se evaluó, porque es un análisis aparte.

## 7. Recomendación técnica

**Problema:** hoy la estructura de la hoja vive dentro de `RecordListControls`, mezclada con la lógica de listas, fechas y páginas.

**Propuesta:** antes de usarla en Editar pedido o Ajustar stock, separar esa estructura en un componente reutilizable. Debe cubrir:
- el diálogo;
- cabecera, cuerpo y pie;
- hoja abajo en teléfono y panel lateral en PC;
- cierre con Escape;
- foco;
- movimiento reducido;
- aviso de cambios sin guardar.

**Por qué:**
- Sigue la regla de la guía `evalia-ux-visual` de unificar los modales.
- Evita copiar CSS y comportamiento en cada pantalla.

**Diálogos superpuestos:** el diálogo de confirmación también es un `<dialog>` modal, así que puede abrirse encima de la hoja. Debe probarse en la vista previa.

## 8. Decisiones para el propietario

| Código | Propuesta | Pantalla | Recomendación |
|---|---|---|---|
| U1 | Hoja «＋ Agregar modelo» con chips, fotos y «✓ Agregado» | Editar pedido | Sí |
| U2 | Modelos del pedido en filas compactas con «Cambiar», y pie fijo con total, «Cancelar» y «Guardar» | Editar pedido | Sí |
| U3 | «Ajustar stock» en hoja, con aviso si hay cambios sin guardar | Productos | Sí |
| U4 | Sin desplazamiento interno, y pie fijo con total y «Guardar» | Cargar llegada y Conteo | Sí |
| U5 | Barra fija con «Guardar» | Editar producto | Sí, menor |
| U6 | Componente de hoja reutilizable (técnico, necesario para U1 y U3) | Común | Sí, si se aprueba U1 o U3 |

**No recomendados:**
- «Más opciones» en hoja;
- Editar producto como modal;
- hoja de filtros en Cargar llegada y Conteo;
- cambios en los filtros de Nuevo pedido.

**Cómo seguiría:**
- Las propuestas aprobadas se implementan en esta rama.
- Se revisan en la vista previa con la base `evalia-qa`.
- Se publican en producción solo con la aprobación del propietario.

## 9. Qué no cambia

- **Reglas de negocio:**
  - qué modelos se pueden agregar a un pedido (stock disponible, mínimo por colores);
  - cálculo de saldos;
  - movimientos de stock y sus tipos.
- **Funciones de la base de datos y permisos:** ninguna cambia.
- **Área de seguridad y vista de clientes:** excluidas por decisión del propietario.
