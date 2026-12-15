# Operación diaria (15-12-2026)

Parte 1 del análisis del 15-12-2026, aprobada completa por el propietario. Quedan fuera la vista del cliente, el registro directo de clientes (C1–C6, análisis aparte) y cualquier cambio de seguridad.

Decisiones del propietario:

- Medio de pago: Efectivo, QR o Transferencia, obligatorio en cada cobro nuevo del personal. Los pagos anteriores quedan «Sin dato». Los comprobantes que sube el cliente cuentan como «QR / transferencia».
- Costo y ganancia: solo el propietario los ve y los escribe. Los administradores cargan llegadas sin ver costos.

## Qué cambió

| # | Mejora | Implementación |
| --- | --- | --- |
| 1 | Cargar llegada | En Productos, «📦 Cargar llegada» muestra todos los modelos con búsqueda y filtro por talla. Se escriben docenas y sueltas, se ven totales por talla (M · XL · 2XL) y el valor a precio de lista, se confirma y se guarda en un solo paso: todo o nada, máximo 200 modelos. «Copiar resumen» arma el texto para WhatsApp, y abajo se listan las llegadas registradas hoy. El propietario puede anotar el costo por docena en la misma pantalla. |
| 2 | Conteo de feria | «🧮 Conteo de feria»: se escribe cuántas prendas quedan de cada modelo. Lo que falta respecto del stock libre se registra como venta física y lo que sobra como reposición. Antes de guardar se ven las prendas vendidas y el monto en Bs. |
| 3 | Ritmo de venta | Estadísticas suma «Ritmo de venta»: prendas por día de cada modelo (pedidos y feria) y días estimados para agotar lo libre. En «Con stock y sin ventas» lista los modelos con 12 o más prendas libres y sin ventas en el periodo. |
| 4 | Resumen del día | En el Resumen, «🧾 Resumen del día» (solo administradores) muestra cobros aprobados por medio, pedidos, venta física, entregas, llegadas, saldo pendiente, listos sin recoger y pagos por revisar. Tiene selector de fecha, «Copiar para WhatsApp» e «🖨 Imprimir». Solo consulta la base al abrirlo. |
| 5 | Medio de pago | Cobrar (rápido o con formulario) exige elegir Efectivo, QR o Transferencia. El historial de pagos y la revisión muestran el medio. Entregar sin cobrar no lleva medio. |
| 6 | Costo y ganancia | Tabla `model_costs` (costo por docena) que solo el propietario lee y escribe. Estadísticas muestra la ganancia estimada y el margen, y avisa cuántas prendas y modelos no tienen costo. |
| 7 | Listos sin recoger | En Pedidos, cada pedido preparado con prendas por entregar muestra «Listo hoy» o «Listo hace N días», en rojo desde los 3 días. Tiene el botón «💬 Avisar: pedido listo», que abre WhatsApp con el saldo o «Ya está pagado». |
| 8 | Envíos | El destino se elige de una lista sin duplicados por mayúsculas o tildes: al salir del campo se ajusta a la escritura más usada. Pedidos suma «📦 Por enviar», agrupado por destino, con «Imprimir todas» o por destino, una etiqueta por hoja. |
| 9 | Avisos más simples | El Resumen deja solo lo urgente: pedidos vencidos, pagos por revisar y pedidos sin preparar. «Clientes en riesgo» pasa a Clientes como aviso con su filtro. Los agotados y el stock bajo siguen en Productos. |
| 10 | Búsqueda única (PC) | Arriba, «Buscar cliente, pedido o modelo» (Ctrl+K) con resultados agrupados y teclado. Elegir un cliente o un modelo abre su sección ya filtrada; elegir un pedido abre su detalle. En celular no se muestra. |
| 11 | Prueba del flujo diario | `scripts/qa-flujo-diario.sql`, ver abajo. |
| 12 | Reservas antiguas | Cada carga cuenta primero las reservas vigentes (`saved`, `in_review`). Si no hay, no lee sus 4 tablas. Hoy no hay ninguna, así que son 3 lecturas menos por carga. |

## Base de datos

- Migración: `supabase/migrations/20261215120000_operacion_diaria.sql`.
  - `payment_reports.method` (`cash`, `qr`, `transfer` o vacío para los anteriores).
  - Envoltorios nuevos con medio obligatorio:
    - `report_evalia_payment_with_method`;
    - `quick_evalia_checkout_with_method`.
  - Las funciones anteriores no cambian, así que una pestaña abierta antes de publicar sigue funcionando.
  - Un reintento con otro medio se rechaza.
  - `adjust_evalia_inventory_batch(jsonb)`: solo administradores, «añadir» o «registrar disponibles». Cada modelo aparece una sola vez; si un ítem falla, no se guarda nada. Los reintentos con las mismas solicitudes no duplican.
  - `get_evalia_day_summary(fecha)`: solo administradores; hasta 400 días atrás y nunca fechas futuras.
  - `model_costs` y `set_evalia_model_costs(jsonb)`: solo el propietario (RLS y validación en la función).
  - `get_evalia_owner_stats`: misma firma; agrega `profit` y `velocity`.
  - Funciones SECURITY DEFINER: 60 → 65, ninguna ejecutable por `anon`.
- Pruebas:
  - Base: `supabase/tests/106_operacion_diaria.sql` (40) y el inventario de permisos `090` (250).
  - Interfaz y contratos: `tests/operacion-diaria.test.mjs`.

## Prueba del flujo diario en QA (antes de cada publicación)

1. Aplicar la migración en QA (`uhxelvufyukvbqajroja`).
2. Ejecutar `scripts/qa-flujo-diario.sql` completo en QA, por ejemplo con el SQL Editor o la herramienta de SQL del agente.
3. Revisar el resultado. El script termina siempre con un error intencional, así que no deja datos:
   - `QA flujo diario: 14/14 OK`: se puede publicar.
   - Cualquier otro resultado lista los pasos que fallan, con lo obtenido y lo esperado. No se publica.

Recorre, con un administrador temporal y el propietario de QA:

- pedido;
- preparar;
- cobro sin medio (rechazado);
- cobro QR con entrega (el reintento no duplica);
- aviso en efectivo por revisar;
- llegada y conteo en un paso;
- resumen del día, comparado contra una línea base porque QA puede tener datos;
- costo, ganancia y ritmo de venta;
- el administrador no ve costos.

## Resultado en producción (`2b78769`, 15-12-2026)

- PR [axenoban/evalia#43](https://github.com/axenoban/evalia/pull/43): CI en verde (node, next y postgres con pgTAP 106 y 090).
- QA: migración aplicada y `scripts/qa-flujo-diario.sql` en 14/14 OK, sin restos.
- Respaldo previo: `evalia_respaldo_20261215_v18` (38 tablas, 2.341 filas, metadatos de Storage incluidos).
- Ensayo en producción dentro de una transacción revertida: migración y flujo diario en 14/14 OK.
- Migraciones 39 → 40.
- SECURITY DEFINER 65, ninguna ejecutable por `anon`.
- `model_costs` con RLS.
- Conteos de datos sin cambios: 84 pedidos, 165 líneas, 48 clientes, 59 modelos, 66 avisos de pago, 171 movimientos de inventario.
- Reservas antiguas vigentes: 0, así que cada carga se ahorra 3 lecturas.
- Medición (mediana de 3):
  - `/`: LCP 1,06 s, CLS 0, 402 KB.
  - `/catalogo`: LCP 1,50 s, CLS 0, 488 KB.
- Sin errores de ejecución en Vercel tras publicar.
