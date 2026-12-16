# Estadísticas por talla, pedidos y velocidad (14-12-2026)

Paquete aprobado por el propietario el 14-12-2026. Solo incluye las mejoras que eligió; las demás (alertas de modelos sin movimiento, stock por talla, ventas por vendedor y las mejoras 2, 7 y 9 del análisis) quedaron fuera.

## Qué cambió

| Pedido | Implementación |
| --- | --- |
| Ventas por talla | Estadísticas tiene los filtros «Todas / M / XL · 2XL». La tabla «Ventas por talla» separa lo vendido en pedidos de las ventas físicas (feria/stock), muestra docenas, monto y peso de cada talla, y suma subtotales por grupo. El gráfico por día o mes cambia entre «Monto» y «Prendas por talla» (barras apiladas M · XL·2XL · otras). Excel suma la hoja «Por talla». |
| Comparar con el periodo anterior | Cada indicador muestra «▲ +18 %», «▼ −25 %» o «igual» contra el periodo anterior equivalente: el mismo tramo del mes anterior, del año anterior, ayer, los 7 días anteriores o, en un rango propio, el mismo largo justo antes. El panel llama dos veces a la misma función (sin datos nuevos en la base). Pagos y saldo pendiente siempre cuentan todas las tallas, y el saldo pendiente no se compara porque es un dato del momento. |
| Pruebas fuera de las cifras | Los pedidos archivados con el motivo «Registro de prueba o error» ya no cuentan en estadísticas ni en Excel. La cantidad excluida se informa debajo. |
| Ambiente de pruebas (QA) | QA reanudado y al día con producción. |
| Número de WhatsApp repetido | 68780744 quedó solo en el registro del propietario. 73395563 quedó en el registro más antiguo; el otro cliente queda sin número hasta que el propietario cargue el suyo. |
| «Qué preparar» (prueba) | Arriba de Pedidos, una lista por talla (pestañas «Talla M» y «XL · 2XL») con docenas, prendas sueltas y colores de cada modelo que falta preparar, el detalle por pedido y «Copiar para WhatsApp». El propietario la pidió para verla funcionando y decidir si se queda. |
| Filtros por estado | Chips con cantidad: Todos, Por preparar, Falta M, Falta XL · 2XL, Listos para entregar y Completados. |
| Archivo separado | Archivados muestra por separado Completados, Anulados y Pruebas o errores; ya no se mezclan. En «Completados» un administrador puede archivar en un paso los completados de hace más de 7 días, más de 30 días o todos. Se saltan los que tienen un aviso de pago por revisar, con un máximo de 500 por vez. |
| Nombres antiguos | Productos muestra «Ordenar nombres antiguos»: para cada modelo con un nombre sin el formato «Modelo base · detalle» sugiere uno (por ejemplo «Manga princesa · collar»), que se puede corregir antes de guardar fila por fila. No se puede renombrar un modelo con prendas reservadas o entregas pendientes, ni uno sin colores activos. Si el nombre ya existe en esa talla, se avisa. |
| Velocidad | Ver la sección siguiente. |
| Limpieza y calidad de código | `page.jsx` pasó de 2.169 a unas 500 líneas (queda como orquestador). Cada sección tiene su módulo (`dashboard-panel`, `orders-panel`, `clients-panel`, `catalog-panel`, `payments-panel`, `booking-panel`, `ui-common`…), y se retiró el código sin uso. En la base se retiraron 11 políticas de lectura duplicadas (`admin_read`): `staff_read` ya incluye a los administradores, así que nadie gana ni pierde acceso. |

## Velocidad de carga y de guardado

Viajes en cadena (cada uno espera al anterior) para guardar un cambio en Pedidos:

| Etapa | Antes | Ahora |
| --- | --- | --- |
| Escritura | 1 | 1 |
| Verificar identidad, autorización y rol | 3 | 2 (el rol va junto con la autorización) |
| Espacio de trabajo | 2 | 1 + lo que depende de modelos o pedidos arranca apenas llegan |
| Página de pedidos | 5 | 3 |
| **Total aproximado** | **≈ 11** | **≈ 6** |

- **Contrato D9 intacto:** se sigue verificando la identidad y la autorización antes de leer el espacio de trabajo. La prueba `tests/d9-access-security.test.mjs` lo exige.
- **Fotos:** las URLs firmadas hace menos de 45 min (la firma dura 60) se reutilizan también en la lectura completa; solo se firman las fotos nuevas.
- **Lotes:** el inventario y la firma de fotos se piden en lotes de 100 en paralelo; antes iban uno tras otro.

## Base de datos

- Migración: `supabase/migrations/20261214120000_estadisticas_tallas_archivo.sql`.
  - `get_evalia_owner_stats(desde, hasta, grupo_talla opcional)`: agrega tallas, ventas físicas por modelo y talla, y prendas por grupo en la serie.
  - `export_evalia_orders`: excluye pruebas.
  - Nueva `archive_evalia_completed_orders(antes_de, motivo)`: solo administradores, motivo obligatorio, revoca enlaces y no toca dinero, entregas ni stock.
  - Funciones SECURITY DEFINER: 60.
- Pruebas:
  - Base: `supabase/tests/105_estadisticas_tallas_archivo.sql`.
  - Interfaz: `tests/estadisticas-tallas.test.mjs`, `tests/pedidos-preparar.test.mjs` y `tests/renombrar-modelos.test.mjs`.

## Resultado en producción (`78a58fb`, 14-12-2026)

- PR [axenoban/evalia#42](https://github.com/axenoban/evalia/pull/42): CI en verde (node, next, postgres con 34 archivos pgTAP).
- QA: migración aplicada y ensayada como propietario (estadísticas por talla y archivo en un paso).
- Respaldo previo: `evalia_respaldo_20261214_v17` (38 tablas, 2.313 filas, metadatos de Storage incluidos).
- Ensayo en producción dentro de una transacción revertida: M (768) + XL·2XL (714) = 1.482 prendas del total; 8 pedidos de prueba excluidos.
- Migraciones 38 → 39.
- SECURITY DEFINER 60, ninguna ejecutable por `anon`.
- `admin_read`: 31 → 20.
- Conteos de datos sin cambios: 83 pedidos, 164 líneas, 48 clientes, 59 modelos, 66 avisos de pago, 144 movimientos de inventario.
- Medición (mediana de 3): `/` LCP 0,98 s, CLS 0, 391 KB; `/catalogo` LCP 1,42 s, CLS 0, 480 KB.
- Sin errores de ejecución en Vercel tras publicar.
- Pendiente de decisión del propietario: los respaldos antiguos dentro de la base (`evalia_respaldo_20261128`, `_v12`, `_v13`, `_v14` y `_v15`, ≈ 2,7 MB en total) siguen guardados. No se borran sin autorización, porque borrarlos no se puede deshacer.

## «Qué preparar» por cliente (16-12-2026)

Pedido del propietario: «Debería estar por cliente. La división por talla está correcta, ya que las XL y 2XL las separan en otro lugar, pero los pedidos son por cliente.»

**Pestañas por talla:** no cambian («Talla M» y «XL · 2XL»).

**Vista principal: «Por cliente».**

- Hay una tarjeta por pedido pendiente de esa talla, del más antiguo al más reciente.
- Cada tarjeta muestra:
  - número, cliente y fecha del pedido;
  - total de docenas y sueltas;
  - una línea por modelo, con su talla resaltada (XL / 2XL), la cantidad y las sueltas con su color.
- Si un cliente tiene dos pedidos en la lista, aparecen por separado, porque cada pedido se marca como listo por separado. Cada tarjeta lo indica.

**«Por modelo»:** la vista anterior queda como segunda opción. Suma lo que hay que sacar del depósito.

**«Copiar para WhatsApp»:** sale por cliente («*1. Cliente* — total» y debajo sus modelos). Al final va «Total por modelo».

**Qué no cambia:** solo es presentación. No hay cambios en la base ni en las consultas: es la misma lectura de pedidos activos.

**Pruebas:** `tests/pedidos-preparar.test.mjs` cubre:

- el orden por confirmación;
- el cliente con dos pedidos;
- la suma de líneas del mismo modelo dentro de un pedido;
- el texto nuevo para WhatsApp;
- la vista por defecto.

**Revisión visual:** se hizo con datos de ejemplo a 360 y 1280 px, sin desplazamiento horizontal ni errores de consola.

**Marcar lista desde la tarjeta (16-12-2026, aprobado por el propietario).**

- Cada tarjeta lleva el botón «✓ Marcar XL lista», con la talla real del pedido (M, XL, 2XL o «XL · 2XL»).
- Es la misma acción que el botón del pedido (`set_evalia_order_group_prepared`, con control de versión).
- Al confirmarse, el pedido sale de la lista.
- Para deshacerlo, se usa «Deshacer» en el pedido.
- La lista ahora lee también `preparation_version` (columna que ya leía la lista de pedidos).
- Producción (16-12-2026): PR #46 con CI en verde (node, next, postgres) → `0dd643e` en `main` y `dev/evalia-core`.
  - Vercel `dpl_BRuQFG6JeXysEU9yvpaJCANNZtiy` en READY; el CSS de producción contiene `ev-prep-done`.
  - `/` con LCP de 0,99 s y CLS 0.
  - Sin errores de ejecución en la última hora.
  - Sin cambios en la base de datos.

**«Qué preparar» cerrado al entrar (16-12-2026, pedido del propietario).**

- Antes se abría solo si había pendientes y tapaba la lista de pedidos.
- Ahora empieza cerrado y muestra en la cabecera el resumen por talla (docenas y sueltas).
- Se abre al tocar la cabecera y se vuelve a cerrar con otro toque.
- «Por enviar» ya funcionaba así.
- Producción (16-12-2026): PR #47 con CI en verde → `512ef71` en `main` y `dev/evalia-core`.
  - Vercel `dpl_7boBS983FfwQ3H6Ci9QWx9FZwLr1` en READY.
  - El código servido crea el panel sin `open`.
  - `/` con LCP de 0,99 s; sin errores de ejecución.
