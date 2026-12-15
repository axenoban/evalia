# Stock ahora en el Resumen (15-12-2026)

## Decisión del propietario

> «Aplica la mejora del Resumen con 3 días, y resaltar los subidos hoy ya que esos son los que se pueden alistar ese instante, los anteriores no están a disposición inmediata, están en la tienda.»

La decisión tiene tres partes:

- Lo que llegó **hoy** (día de Bolivia) va resaltado arriba, porque se puede alistar al instante.
- Lo que llegó antes está **en tienda**.
- La marca «Nuevo / Stock nuevo» se mantiene en 3 días.

El análisis previo encontró que el bloque de modelos era el 6.º del Resumen, debajo de avisos, resumen del día y catálogo. Las tarjetas no mostraban la talla ni la fecha de llegada.

## Qué cambió en el Resumen

### Nuevo orden

El Resumen es el mismo para todos los roles. Para la vendedora es su única vista de stock. Los bloques quedan en este orden:

1. Indicadores (pedidos pendientes y modelos con stock).
2. **Stock ahora**.
3. «＋ Nuevo pedido».
4. «🔔 Para atender hoy», ahora compacto.
5. «Resumen del día» (cerrado).
6. Catálogo para clientes.
7. Pedidos pendientes y pagos por verificar.

### Stock ahora (`web/app/stock-now.jsx`, `web/lib/stock-now.js`)

**Encabezado:** «N modelo(s) · X libres», con un contador por talla (M · XL·2XL). Los modelos en revisión se listan, pero no suman, igual que en el indicador «Modelos con stock».

**Vista Lista (por defecto):**

- **📦 Llegó hoy · para alistar ya**: recuadro verde arriba.
  - Cada modelo muestra «Hoy llegaron X» (dato de la base) y las prendas libres.
  - Si hoy no se cargó nada, dice: «Hoy no se cargó mercadería nueva. Lo disponible está en tienda.»
- **🏬 En tienda · llegó antes de hoy**:
  - agrupado por talla (M, XL · 2XL, otras);
  - lo más reciente primero;
  - 8 modelos por talla y «Ver N modelo(s) más».
- **Cada fila** muestra:
  - miniatura, nombre completo y talla;
  - «Llegó ayer / hace N días»;
  - la marca «Nuevo / Stock nuevo» de 3 días;
  - prendas libres en docenas y precio.
  - Toda la fila abre «Nuevo pedido» con ese modelo.

**Vista Con fotos:** son las tarjetas anteriores (carrusel; dos columnas en el celular), con lo de hoy primero y un borde verde. Las tarjetas ahora muestran la talla. La vista elegida se recuerda en ese navegador.

### Para atender hoy

Es una franja con un contador por aviso (vencidos, pagos por verificar, sin preparar). Cada contador lleva a su sección. «Ver detalle» despliega la lista completa con «✓ Atendido». Si no hay avisos, la franja no aparece.

## Base de datos

**Migración:** `supabase/migrations/20261215180000_stock_llegada_hoy.sql`.

- `get_evalia_stock_batch(uuid[])` suma `arrived_today` a cada modelo.
  - Es la suma de los ingresos positivos de hoy en Bolivia: llegadas, altas con stock inicial y correcciones al alza (`add`, `set_total`, `set_available`).
  - Es el mismo criterio que ya usa `restocked_at`.
- Sigue siendo solo para el personal (`is_evalia_staff`), con lotes de hasta 100 y los mismos permisos.
- `get_model_stock`, que también usa el enlace del cliente, **no cambia**: el cliente no ve este dato.
- Funciones `SECURITY DEFINER`: siguen siendo 65.

**Pruebas:**

- `supabase/tests/107_stock_llegada_hoy.sql` (8 pruebas) cubre:
  - las llegadas de hoy;
  - un ingreso de ayer, que no cuenta;
  - una venta física después de la llegada;
  - el acceso de la vendedora;
  - el rechazo sin perfil;
  - que el resto del lote es idéntico a `get_model_stock`.
- `094_product_catalog.sql` compara el lote sin `arrived_today`.

**Compatibilidad:** si la web se publica antes que la base, la llegada de hoy se detecta por la fecha (`restocked_at` o alta), sin cantidad.

## Pruebas automáticas

- `tests/stock-ahora.test.mjs` cubre:
  - el día de Bolivia en los bordes de medianoche;
  - las etiquetas de llegada;
  - el dato de hoy con y sin base nueva;
  - la separación hoy / en tienda, los grupos por talla y el orden;
  - que los modelos en revisión no suman;
  - el contrato de la migración y la interfaz.
- Se actualizaron:
  - `dashboard-presentation` (nuevo orden del Resumen);
  - `mejoras-operativas` (el filtro de agotados vive en `stockNow`);
  - `workspace-source` (módulo nuevo).

## Revisión visual

Se revisó localmente con una ruta temporal de datos de ejemplo (no publicada), a 360, 768 y 1280 px:

- Sin desplazamiento horizontal ni errores de consola.
- En el teléfono, la cantidad baja a su propia línea para que el nombre y la etiqueta de hoy no se corten.

## Resultado en producción (15-12-2026)

**CI del PR [axenoban/evalia#44](https://github.com/axenoban/evalia/pull/44):** en verde (node, next, postgres con pgTAP 094 y 107, y Vercel).

**QA:**

- Migración `stock_llegada_hoy` aplicada.
- Prueba propia: llegada de 24 → «arrived_today» 24 (libres 36); un conteo que baja → 0.
- El resto del lote es idéntico a `get_model_stock`, y sin perfil se rechaza (42501).
- `scripts/qa-flujo-diario.sql`: 14/14 OK.
- Todo se deshizo; SECURITY DEFINER 65, anon 0.

**Producción:**

- Respaldo `evalia_respaldo_20261215_v19`: 37 tablas, 2.231 filas, objetos de almacenamiento y la definición anterior de la función.
- Ensayo con deshacer:
  - 54 modelos activos, 0 llegadas hoy (la última fue el 12-12);
  - 0 diferencias con la función canónica y 6 modelos con libres;
  - sin perfil, 42501.
- Migración aplicada (41 migraciones). SECURITY DEFINER 65, anon 0.
- Conteos sin cambios: pedidos 84, líneas 165, clientes 48, modelos 59, pagos 66, eventos de inventario 171. Sin residuos.

**Web:**

- `fd57a79` publicado en `main` y `dev/evalia-core` por avance rápido.
- Vercel `dpl_FewsciRUi338W79LGNKGsEj1cZa7` READY en evalia-nine.vercel.app.
- Medición (3 veces):
  - `/`: LCP 0,99 s, CLS 0, 405 KB;
  - `/catalogo`: LCP 1,40 s, CLS 0, 489 KB.
- Sin errores en ejecución en la última hora.
