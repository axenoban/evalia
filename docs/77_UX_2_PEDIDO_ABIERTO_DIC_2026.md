# UX-2 · Análisis UX del pedido abierto (17-12-2026)

Estado: **análisis y maqueta; no hay código cambiado.** Se implementa en la vista previa solo cuando el propietario resuelva las decisiones D1 a D5 (sección 8).

Rama de trabajo: `claude/epic-cerf-0tu9dr`. Base: `8a0c931`, igual en `dev/evalia-core` y `main`.

## 1. Pedido del propietario

Mensaje del 17-12-2026, en orden de importancia:

1. **Marcar el pago completo.** Es lo más usado. Diferenciar el medio de pago «no es importante por el momento».
2. **Editar el pedido.** Importante.
3. **Ver qué pedidos hizo.** Importante.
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
| Pedidos anteriores del cliente | **No existe dentro del pedido** (solo en Clientes) | **3** |

## 4. Hallazgos

| # | Hallazgo | Efecto |
|---|---|---|
| F1 | La caja de cobro mezcla, con el mismo peso visual, el cobro, imprimir y «WhatsApp y enlace». | Cuesta encontrar la acción principal; en teléfono son cuatro botones grandes seguidos. |
| F2 | El medio de pago es un paso obligatorio previo. | Un toque más en cada cobro, aunque al propietario hoy no le interesa diferenciarlo. |
| F3 | La acción principal es «Cobrar y entregar todo». La que más usa el propietario, «Registrar pago total», es secundaria. | La jerarquía no sigue el uso real. |
| F4 | «Editar pedido» está dentro de «Más acciones», al final de la tarjeta. Cuando no se puede editar, el motivo solo se ve al abrir ese plegable. | Hacen falta tres toques más desplazarse; el bloqueo no se explica a la vista. |
| F5 | Desde el pedido no se ven los otros pedidos del cliente. | Hay que ir a Clientes, buscar por nombre y abrir la ficha (unos cinco toques y escribir). |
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
| Sin pago | Pedidos del cliente | No existe | **451 px** (primera pantalla) |
| Sin pago | Modelos | 585 px | 510 px |
| Sin pago | Pago parcial | 965 px + 2 plegables | 771 px + 1 plegable |
| Sin pago | Alto de la tarjeta | 1089 px | 1062 px |
| Aviso sin revisar | Ir a revisar el pago | No hay botón | **Botón «Revisar el pago»** |
| Aviso sin revisar | Editar pedido | Oculto | 331 px, desactivado y con motivo |
| Abono parcial | Marcar pagado (saldo) | 294 px | **213 px** |
| Abono parcial | Editar pedido | Oculto | 382 px |
| PC 1280 px, sin pago | Editar / pedidos del cliente | 752 px + 1 toque / no existe | 310 px / 369 px |

### Toques por tarea

| Tarea | Hoy | Propuesta |
|---|---|---|
| Marcar pago completo | 4 (abrir, medio, botón, confirmar) | **3** (abrir, botón, confirmar) |
| Editar pedido | 3 + desplazarse | **2** |
| Ver pedidos del cliente | ~5 + escribir, en otra pestaña | **2** |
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
4. **«Pedidos de {cliente} (N)»**, plegado:
   - lista de fecha, prendas, total y estado, marcando «este pedido»;
   - reutiliza `get_evalia_customer_history`, lo mismo que hoy usa Clientes, sin consulta nueva;
   - cada fila abre el pedido correspondiente.
5. **Modelos.** Sin cambios.
6. **«Pago parcial (abono)»**: historial y formulario en **un solo nivel**. Sin saldo pendiente, o en un pedido completado, se llama «Pagos registrados».
7. **«WhatsApp y enlace privado»**. Si hoy se puede editar el pedido, el título lleva el aviso «Al activar el enlace ya no se puede editar el pedido».
8. **«Destino y modalidad»**: solo la corrección de destino o modalidad, porque imprimir ya está arriba.
9. **«Más opciones»**:
   - «Repetir como nuevo pedido»;
   - al final y separada, «Anular / archivar».

Desaparecen el botón «WhatsApp y enlace» de la caja verde, la segunda vista previa de impresión, el contenedor «Cobro y cierre» y el botón «Marcar COMPLETADO» duplicado. Cerrar sigue siendo posible desde «Entregar todo y completar» o «Pagado y entregado».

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
| D4 | ¿«Ver qué pedidos hizo» se refiere a los **otros pedidos del cliente**? | Sí: «Pedidos de {cliente}» dentro del pedido, debajo de Editar. «Modelos» ya muestra lo que pidió en este pedido. | Reutiliza la consulta existente. |
| D5 | Impresión: ¿la etiqueta de retiro con nombre grande, «Retiro local» y teléfono? ¿El aviso de «no pegar el comprobante en el paquete» en envíos? | Sí a ambos. | Solo `order-print.js` y su ventana. Sin cambios de base de datos. |

## 9. Qué no cambia

- Declarar un depósito no es aprobarlo. Solo el administrador aprueba fondos.
- COMPLETADO exige pago total aprobado y entrega total.
- Toda escritura sigue pasando por la confirmación crítica.
- Las restricciones de edición (docs/54) se mantienen salvo decisión contraria en D3.
- No se toca seguridad, Pagos QR, la vista del cliente ni el registro directo de clientes (fuera de alcance por decisión del propietario).

## 10. Plan de implementación (tras la aprobación)

1. `web/app/orders-panel.jsx`:
   - nueva jerarquía de la caja de cobro;
   - barra de herramientas;
   - «Pedidos de {cliente}», reutilizando la lista de `CustomerHistory`;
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
