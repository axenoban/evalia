# UX-2 · Análisis UX del pedido abierto (17-12-2026)

Estado: **en producción desde el 17-12-2026.** El propietario aprobó D1, D2, D3 y D5 para la vista previa con QA y luego su publicación («Súbelo a producción, apruebo todas las actualizaciones»). **D4 está resuelta:** los pedidos anteriores del cliente no se muestran dentro del pedido. La implementación y su verificación están en la sección 11, y el resultado en producción en la sección 12.

Rama de trabajo: `claude/epic-cerf-0tu9dr`. Base: `8a0c931`, igual en `dev/evalia-core` y `main`.

## 1. Pedido del propietario

Mensaje del 17-12-2026, en orden de importancia:

1. **Marcar el pago completo.** Es lo más usado. Diferenciar el medio de pago «no es importante por el momento».
2. **Editar el pedido.** Importante.
3. **Ver qué pedidos hizo.** Importante. Aclaración del propietario (17-12-2026): no le interesa ver los pedidos anteriores del cliente dentro del pedido. Cuando necesite esa información irá a Clientes, donde cada cliente tiene su historial de pedidos.
4. **Registrar pago parcial.** Menos importante.
5. **Enlace privado.** Puede ir después del pago parcial.

Agregado en el mismo día:

6. **Impresión.** Debe estar disponible **para todos los pedidos**, en **etiqueta y en comprobante**, para elegir. El **comprobante** es la opción predefinida.

## 2. Método

- **Simulación local:** el código real de `web/` corre contra un servidor de datos ficticios. No se usaron la base de producción ni la de QA, ni datos de clientes reales.
- **Cinco estados de pedido:**
  - sin pago;
  - aviso de pago sin revisar;
  - abono parcial aprobado;
  - pagado por entregar;
  - completado.
- **Anchos medidos:** 360 px (teléfono, primera pantalla de 708 px de alto) y 1280 px (PC).
- **Qué se midió:**
  - posición vertical de cada acción, contada desde el borde superior de la tarjeta;
  - alto de la tarjeta;
  - secciones plegadas;
  - toques necesarios por tarea.
- **Maqueta:** se transformó la tarjeta en el navegador, sin tocar el código de EVALIA, y se volvió a medir.
- **Impresión:** se probó con una copia de `web/lib/order-print.js` fuera del repositorio.

## 3. Inventario: qué ofrece hoy un pedido abierto

Fuente: `web/app/orders-panel.jsx` (`OrderQuickActions`, `PaymentForm` y el bloque expandido de `Orders`).

| Opción | Dónde está hoy | Prioridad del propietario |
|---|---|---|
| Cobrar y entregar todo (principal) | Caja verde, después de elegir «¿Cómo pagó?» | Secundaria |
| Registrar pago total | Caja verde, como botón secundario | **1** |
| Medio de pago (Efectivo / QR / Transferencia) | Caja verde, **obligatorio** antes de cobrar | No importante |
| Entregar todo y completar | Caja verde, cuando el saldo es 0 | Se mantiene |
| Nota del cobro | Caja verde, plegada | Se mantiene |
| Imprimir etiqueta o comprobante | Caja verde y otra vez en «Impresión y destino» | **6** |
| WhatsApp y enlace | Caja verde (botón que baja) y otra vez en «WhatsApp y enlace privado» | **5** |
| Avisar: pedido listo | Caja verde, cuando el pedido está preparado | Se mantiene |
| Modelos del pedido | Bloque «Modelos» | **3** |
| Corregir destino o modalidad | «Impresión y destino» | Se mantiene |
| Pago parcial (abono) y su historial | «Cobro y cierre» → «Abonos y comprobantes» (dos niveles) | **4** |
| Marcar COMPLETADO | «Cobro y cierre» | Se mantiene |
| Editar pedido | «Más acciones» (plegado, al final) | **2** |
| Repetir como nuevo pedido | «Más acciones» | Se mantiene |
| Anular / archivar pedido | «Más acciones», junto a Editar | Se mantiene |
| Pedidos anteriores del cliente | Clientes → ficha → «🕘 Ver historial» | Se queda en Clientes (D4) |

## 4. Hallazgos

| # | Hallazgo | Efecto |
|---|---|---|
| F1 | La caja de cobro mezcla, con el mismo peso visual, el cobro, imprimir y «WhatsApp y enlace». | Cuesta encontrar la acción principal; en teléfono son cuatro botones grandes seguidos. |
| F2 | El medio de pago es un paso obligatorio previo. | Un toque más en cada cobro, aunque al propietario hoy no le interesa diferenciarlo. |
| F3 | La acción principal es «Cobrar y entregar todo». La que más usa el propietario, «Registrar pago total», es secundaria. | La jerarquía no sigue el uso real. |
| F4 | «Editar pedido» está dentro de «Más acciones», al final de la tarjeta. Cuando no se puede editar, el motivo solo se ve al abrir ese plegable. | Hacen falta tres toques más desplazarse; el bloqueo no se explica a la vista. |
| F5 | Desde el pedido no se ven los otros pedidos del cliente. | **Descartado por el propietario:** el historial se consulta en Clientes. |
| F6 | El pago parcial está a dos niveles: «Cobro y cierre» → «Abonos y comprobantes». | Seis toques para un abono. |
| F7 | El enlace aparece dos veces, y activarlo **bloquea la edición sin avisar**. | Se pierde la edición sin saber por qué. |
| F8 | «Cobro y cierre» y «Marcar COMPLETADO» repiten lo que ya resuelve la caja verde. | El nombre es vago y la acción está duplicada. |
| F9 | Hay cuatro plegables, más otros anidados, y «Más acciones» es un cajón de sastre. | Hay que recorrer la tarjeta para encontrar algo. |
| F10 | Imprimir aparece dos veces («Imprimir …» y «Vista previa …»). | Se duplica sin aportar nada. |
| F11 | Con un aviso de pago sin revisar solo se muestra un texto, sin acceso directo a Pagos. | Callejón sin salida en el teléfono. |
| F12 | «Anular y ocultar pedido» está al lado de «Editar pedido». | Un toque equivocado es costoso; la confirmación crítica lo mitiga, pero sigue siendo un riesgo. |
| F13 | La impresión depende de la modalidad: envío solo imprime etiqueta y retiro solo comprobante. | No se puede imprimir el comprobante de un pedido de envío ni identificar la bolsa de un retiro. |

## 5. Mediciones (teléfono 360 px; posición desde el borde superior de la tarjeta)

| Estado | Acción | Hoy | Propuesta |
|---|---|---|---|
| Sin pago | Marcar pagado | 304 px, después de elegir el medio | **223 px**, sin paso previo |
| Sin pago | Editar pedido | Dentro de «Más acciones», a 1026 px + 1 toque | **392 px**, a la vista |
| Sin pago | Modelos | 585 px | **450 px** (primera pantalla) |
| Sin pago | Pago parcial | 965 px + 2 plegables | 711 px + 1 plegable |
| Sin pago | Alto de la tarjeta | 1089 px | **1002 px** |
| Aviso sin revisar | Ir a revisar el pago | No hay botón | **Botón «Revisar el pago»** |
| Aviso sin revisar | Editar pedido | Oculto | 331 px, desactivado y con motivo |
| Abono parcial | Marcar pagado (saldo) | 294 px | **213 px** |
| Abono parcial | Editar pedido | Oculto | 382 px |
| PC 1280 px, sin pago | Editar pedido | 752 px + 1 toque | 310 px |
| PC 1280 px, sin pago | Alto de la tarjeta | — | 832 px: cabe entera en la primera pantalla (852 px) |

### Toques por tarea

| Tarea | Hoy | Propuesta |
|---|---|---|
| Marcar pago completo | 4 (abrir, medio, botón, confirmar) | **3** (abrir, botón, confirmar) |
| Editar pedido | 3 + desplazarse | **2** |
| Pago parcial | 6 | 4–5 |
| Imprimir comprobante | 3 | 3 (comprobante por defecto) |
| Imprimir etiqueta | 3 (solo envíos) | 4 (todos los pedidos: un toque más para elegir «Etiqueta») |

## 6. Propuesta: estructura del pedido abierto

Orden de arriba hacia abajo, según la prioridad del propietario:

1. **Saldo por cobrar.** Sin cambios.
2. **Caja de cobro**, solo con acciones de dinero y entrega:
   - **«✓ Marcar pagado · {saldo}»** como acción principal;
   - «Pagado y entregado» como acción secundaria;
   - «Medio de pago o nota (opcional)» plegado. Si no se elige medio, el pago se guarda como «Sin dato» (depende de D1).
   - Con saldo 0: «✓ Entregar todo y completar», como hoy.
   - Con un aviso sin revisar: el texto «Hay un aviso de pago sin revisar…» y el botón **«Revisar el pago»**, que abre Pagos.
3. **Barra de herramientas** (botones de 44 px):
   - **«✎ Editar pedido»**, fuera de «Más acciones»;
   - **«🖨 Imprimir»**, para todos los pedidos;
   - «Avisar: pedido listo», cuando corresponde.
   - Si no se puede editar, debajo va una línea con el motivo, por ejemplo: «No se puede editar: tiene movimientos o avisos de pago.»
4. **Modelos.** Sin cambios. Sube a la primera pantalla del teléfono.
5. **«Pago parcial (abono)»**: historial y formulario en **un solo nivel**. Sin saldo pendiente, o en un pedido completado, se llama «Pagos registrados».
6. **«WhatsApp y enlace privado»**. Si hoy se puede editar el pedido, el título lleva el aviso «Al activar el enlace ya no se puede editar el pedido».
7. **«Destino y modalidad»**: solo la corrección de destino o modalidad, porque imprimir ya está arriba.
8. **«Más opciones»**:
   - «Repetir como nuevo pedido»;
   - al final y separada, «Anular / archivar».

Desaparecen el botón «WhatsApp y enlace» de la caja verde, la segunda vista previa de impresión y el contenedor «Cobro y cierre». Cerrar sigue siendo posible desde «Entregar todo y completar» o «Pagado y entregado».

**Ajuste en la implementación:** «✓ Marcar COMPLETADO» se mantiene dentro de la caja de cobro, pero **solo aparece cuando el pedido ya se puede cerrar**: saldo 0, sin excedente y sin prendas por entregar. Esto cubre el caso de un pedido pagado con abonos y ya entregado, que no tiene otra forma de cerrarse. En los demás estados no se muestra, así que no duplica la acción principal.

## 7. Impresión: comprobante y etiqueta para todos

Comportamiento propuesto (ver la imagen 5):

- **Un solo botón, «🖨 Imprimir».** Abre la ventana de impresión de siempre.
- **Selector «Documento»** de dos opciones, en la ventana de impresión, junto a «Formato» y «Acabado»:
  - **Comprobante**: seleccionado por defecto, formato 10 × 15 cm.
  - **Etiqueta**: formato 10 × 10 cm.
  - Los formatos por defecto son los ya aprobados en docs/53. Se pueden seguir cambiando.
- **Comprobante** en ambas modalidades:
  - igual que hoy: cliente, WhatsApp, modelos, composición, cantidades, importes y total;
  - en un envío, la cabecera dice «Envío» **sin la dirección**, porque los datos de envío no entran al documento comercial;
  - en un pedido de envío la ventana avisa: «Comprobante interno con modelos y precios: no lo pegues en el paquete. Para el paquete elige «Etiqueta».»
- **Etiqueta de envío.** Sin cambios: **solo destino, destinatario y teléfono**. Sigue sin marca, modelos, cantidades, precios, total, QR ni token (docs/49 y docs/53).
- **Etiqueta de retiro (nueva).** Sirve para identificar la bolsa:
  - el **nombre del cliente** en grande;
  - «Entrega: Retiro local»;
  - el teléfono, si existe;
  - sin datos comerciales.
- **«Por enviar»** (etiquetas por destino en lote) no cambia.
- **Verificado en la copia de prueba:**
  - ninguna etiqueta contiene modelo, importe, total, prendas ni colores;
  - ningún comprobante contiene el destino;
  - sin desbordes a 390 ni a 810 px.

Esto actualiza la regla D8 «impresión contextual (nunca mezclar formatos)»: el documento deja de depender de la modalidad y pasa a ser elegido. La privacidad de la etiqueta y la separación del HTML comercial se mantienen.

## 8. Decisiones del propietario

| # | Decisión | Recomendación | Alcance técnico |
|---|---|---|---|
| D1 | ¿Medio de pago **opcional**? Sin medio, el pago se guarda como «Sin dato» y así aparece en el «Resumen del día». Revierte la regla del 15-12-2026 (docs/74). | Sí, opcional y plegado. | **Sin migración**: con medio se usa `quick_evalia_checkout_with_method`; sin medio, `quick_evalia_checkout`, que sigue habilitada en producción (comprobado el 17-12-2026). También el pago parcial sin medio. |
| D2 | ¿«Marcar pagado» como acción principal y «Pagado y entregado» como secundaria? | Sí. | Solo interfaz. Se mantiene la confirmación crítica. |
| D3 | ¿Permitir editar pedidos con pagos, entregas o enlace activo? | **No por ahora.** Mostrar el motivo a la vista. Para el enlace, ofrecer «Desactivar enlace para editar», usando la revocación existente. | Permitirlo sería una política comercial nueva con cambio de RPC y migración (docs/54). |
| D4 | ¿«Ver qué pedidos hizo» se refiere a los **otros pedidos del cliente**? | **Resuelta (17-12-2026):** no van dentro del pedido. El historial se consulta en Clientes → ficha → «🕘 Ver historial», que ya existe. | Sin cambios. |
| D5 | Impresión: ¿la etiqueta de retiro con nombre grande, «Retiro local» y teléfono? ¿El aviso de «no pegar el comprobante en el paquete» en envíos? | Sí a ambos. | Solo `order-print.js` y su ventana. Sin cambios de base de datos. |

**Resolución (17-12-2026):** el propietario aprobó D1, D2, D3 y D5 tal como se recomiendan, para la vista previa con QA.

## 9. Qué no cambia

- Declarar un depósito no es aprobarlo. Solo el administrador aprueba fondos.
- COMPLETADO exige pago total aprobado y entrega total.
- Toda escritura sigue pasando por la confirmación crítica.
- Las restricciones de edición (docs/54) se mantienen salvo decisión contraria en D3.
- No se toca seguridad, Pagos QR, la vista del cliente ni el registro directo de clientes (fuera de alcance por decisión del propietario).

## 10. Plan de implementación (aprobado y ejecutado el 17-12-2026)

1. `web/app/orders-panel.jsx`:
   - nueva jerarquía de la caja de cobro;
   - barra de herramientas;
   - pago parcial en un nivel;
   - nuevo orden y nombres de las secciones;
   - aviso del enlace;
   - motivo de no edición a la vista.
2. `web/lib/api.js`: cobro sin medio, según D1.
3. `web/lib/order-print.js`:
   - parámetro de documento;
   - etiqueta de retiro;
   - selector en la ventana;
   - aviso en el comprobante de envío.
4. Pruebas:
   - actualizar las que fijan reglas que el propietario cambie: medio obligatorio en `tests/operacion-diaria.test.mjs`, y «Editar» dentro de «Más acciones» en `tests/paquete-b-distribucion.test.mjs`. Las pruebas de privacidad, confirmación crítica y escritura única **no se debilitan**;
   - agregar pruebas para:
     - la etiqueta de retiro sin datos comerciales;
     - el comprobante de envío sin destino;
     - el comprobante como documento por defecto;
     - el rechazo de un documento inválido;
     - el orden de las secciones.
5. Verificación:
   - `npm run check`, `next build` y la prueba de Excel;
   - capturas a 360, 768 y 1280 px de los cinco estados;
   - borrador de PR hacia `dev/evalia-core`, CI y vista previa con QA;
   - aprobación del propietario antes de producción.

## 11. Implementación y verificación (17-12-2026)

### Qué se cambió

| Archivo | Cambio |
|---|---|
| `web/lib/api.js` | Medio de pago opcional (D1). Sin medio se usan las funciones originales `quick_evalia_checkout` y `report_evalia_payment`; con medio, las versiones `_with_method`. Un medio desconocido se rechaza. |
| `web/app/orders-panel.jsx` | Caja de cobro con «✓ Marcar pagado · {saldo}» principal y «Pagado y entregado» secundaria (D2); botón «Revisar el pago» cuando hay un aviso sin revisar; barra «Editar · Imprimir · Avisar»; motivo de no edición a la vista y «Desactivar enlace para editar» (D3); pago parcial en un nivel; nuevo orden de secciones; «Más opciones» con «Anular / archivar» al final. |
| `web/app/ui-common.jsx` | El selector de medio admite quitar la selección (tocar de nuevo el medio elegido). |
| `web/app/page.jsx` | «Revisar el pago» abre la pantalla Pagos. |
| `web/app/orders.css` | Estilos de la barra de herramientas y del motivo de no edición; botones de 44 px como mínimo. |
| `web/lib/order-print.js` | Selector «Documento» (Comprobante por defecto, Etiqueta), etiqueta de retiro, comprobante sin destino y aviso de no pegarlo en el paquete (D5). |
| `web/lib/payment-method.js`, `web/app/day-summary.jsx` | Textos: el medio es opcional y los cobros sin medio salen como «Sin dato». |

**Sin migración ni cambios de base de datos.** Las cuatro funciones de cobro usadas siguen habilitadas para `authenticated` en producción y en QA (comprobado el 17-12-2026).

### Pruebas

- `npm run check`: **322 de 322**, con 5 pruebas nuevas en `tests/ux-2-pedido-abierto.test.mjs`:
  - jerarquía de la caja de cobro;
  - «Revisar el pago» conectado a Pagos;
  - motivo de no edición y desactivación del enlace con confirmación;
  - botones de 44 px y ausencia de duplicados;
  - comprobante como documento por defecto.
- Pruebas actualizadas porque fijaban reglas que el propietario cambió:
  - `operacion-diaria` (medio obligatorio → opcional);
  - `paquete-b-distribucion` (orden de secciones);
  - `orders-accordion-ui`, `r1-roles`, `delivery-print`, `confirmation-dialog`.
- **No se debilitaron** las pruebas de privacidad de la etiqueta, confirmación crítica ni escritura única. Las de impresión ahora cubren documento × modalidad: ninguna etiqueta tiene datos comerciales y ningún comprobante tiene el destino.
- `next build` y la prueba de Excel: correctos.

### Recorridos probados en el navegador (datos ficticios locales)

Con el código real y un servidor simulado que registra cada llamada, a **360 y 768 px**, 22 comprobaciones correctas y sin errores de página:

| Recorrido | Resultado |
|---|---|
| «✓ Marcar pagado» sin medio | La confirmación dice «Medio de pago: Sin dato»; llama a `quick_evalia_checkout` con `pay`. |
| Elegir QR y «Pagado y entregado» | El resumen muestra el medio; tocarlo de nuevo lo quita; llama a `quick_evalia_checkout_with_method` con `qr` y `pay_deliver`. |
| Pago parcial sin medio | Llama a `report_evalia_payment` con el pedido y sin reserva. |
| Pedido con enlace activo | Muestra «No se puede editar: tiene un enlace privado activo.» y «Desactivar enlace para editar»; tras confirmar, llama a `revoke_evalia_order_link`. |
| «🖨 Imprimir» (envío y retiro) | Abre con «Comprobante» y 10 × 15 cm; al elegir «Etiqueta» cambia a 10 × 10 cm; el aviso de no pegar el comprobante solo sale en envíos. |
| «Revisar el pago» | Abre Pagos. |

### Mediciones del código implementado (posición desde el borde superior de la tarjeta)

| Estado | Ancho | Alto de la tarjeta | Marcar pagado | Editar pedido | Modelos |
|---|---|---|---|---|---|
| Sin pago | 360 | 988 px | 223 px | 404 px | 460 px |
| Aviso sin revisar | 360 | 977 px | — («Revisar el pago») | 331 px | 430 px |
| Abono parcial | 360 | 932 px | 213 px | 394 px | — |
| Pagado, por entregar | 360 | 1003 px | — (Entregar a 212 px) | 337 px | — |
| Completado | 360 | 498 px | — | — | — |
| Sin pago | 1280 | 819 px | 195 px | 322 px | — |

### Hallazgo previo, sin corregir (área de roles)

Desde el 15-12-2026, si una **vendedora** registra un pago parcial **eligiendo un medio**, la base lo rechaza: `report_evalia_payment_with_method` exige administrador (propietaria u operadora), aunque el formulario se muestra a las vendedoras. Antes del 17-12 el medio era obligatorio, así que una vendedora no podía informar ningún pago.

Con D1, la vendedora **sin elegir medio** usa `report_evalia_payment`, permitido al personal, y funciona. Si elige un medio, sigue recibiendo el rechazo. Resolverlo toca permisos (permitir el medio a las vendedoras en la base, u ocultarles el selector), así que **queda para decisión del propietario** junto con el resto del área de seguridad.

## 12. Resultado en producción (17-12-2026)

- PR #50 con CI en verde (`node`, `next`, `postgres` y Vercel). `e7f846c` pasó a `main` y `dev/evalia-core` por fast-forward. GitHub marca el PR como fusionado.
- Antes de publicar se comprobó en producción que las cinco funciones usadas siguen habilitadas para `authenticated`:
  - `quick_evalia_checkout` y `quick_evalia_checkout_with_method`;
  - `report_evalia_payment` y `report_evalia_payment_with_method`;
  - `revoke_evalia_order_link`.
- **Sin migración ni cambios de datos.**
- Vercel `dpl_Herq1EaLq9G6829aZgz2tQSFz1V1` (producción) en READY, con el alias `evalia-nine.vercel.app`.
- El código servido trae lo nuevo («Revisar el pago», «Desactivar enlace para editar», «Medio de pago (opcional)», barra de herramientas y selector de documento) y apunta solo a la base de producción.
- `/` a 360 px, tres cargas: FCP entre 0,32 y 0,59 s, carga completa entre 0,68 y 1,12 s, sin errores de página.
- Sin errores de ejecución en producción. Vercel registró «Invalid API key» en `/catalogo`, pero solo en la vista previa: es la clave de servidor de marcador inválido que la vista previa usa a propósito (docs/63 y docs/70). No es de producción ni de este cambio.
- Pendiente de la validación humana con datos reales: cobrar con y sin medio, imprimir comprobante y etiqueta, y desactivar un enlace para editar.
- Sigue abierto el hallazgo previo de la sección 11 (vendedora que elige un medio de pago), para decisión del propietario.

## 13. Editar pedido: modelos con stock primero (19-12-2026)

Pedido del propietario: «En editar pedidos, aquellos que recibieron nuevo stock, y todos los que tienen stock, debería estar de primero, y no debería visualizarse los que no tienen stock por más que sean nuevos».

Cambio, solo en la lista para **agregar** modelos dentro de «Editar modelos y cantidades» (`OrderEditPanel`):

- **Orden:** el mismo de «Nuevo pedido» (`prioritizeModels`). Primero los modelos nuevos o con stock nuevo de los últimos 3 días, del más reciente al más antiguo; luego el resto.
- **Etiqueta** «Stock nuevo» o «Nuevo» en cada modelo reciente, igual que en «Nuevo pedido».
- **Sin modelos agotados:** solo se listan los que tienen el mínimo libre para agregarse (`canAddModelToOrder`: una docena, o 6 prendas de colores distintos). Antes se mostraban desactivados. Un modelo nuevo sin stock ya no aparece, y tampoco uno con menos del mínimo.
- **Sin coincidencias:** «Ningún modelo con stock coincide con la búsqueda.» Si no queda ninguno: «No hay otros modelos con stock para agregar.»
- **No cambia:** los modelos que ya están en el pedido se siguen viendo y editando aunque se hayan agotado. La validación de stock al guardar y la confirmación crítica siguen igual. Sin cambios de base de datos.

Verificación con datos ficticios, a 360 y 768 px:

- la lista empieza por «Stock nuevo», sigue con «Nuevo» y luego el resto;
- un modelo nuevo dejado en 0 y otro con 3 prendas no aparecen;
- los modelos del pedido siguen abajo;
- sin errores de página.

Pruebas: `npm run check` 323 de 323 (una nueva en `tests/orders-edit-ui.test.mjs`), `next build` y Excel correctos.

Resultado en producción (19-12-2026):

- PR #51 con CI en verde (node, next, postgres) → `b0a7cdd` en `main` y `dev/evalia-core` (fast-forward). GitHub marca el PR como fusionado.
- Vercel `dpl_8E2aV3tmBAow3XqUcisUA1F4Hmkb` (producción) en READY.
- El código servido trae la lista «Agregar modelos con stock» y los avisos nuevos, y apunta solo a la base de producción.
- Sin errores de ejecución en la última hora. Sin cambios en la base de datos.
