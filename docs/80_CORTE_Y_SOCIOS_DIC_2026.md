# Finanzas · Corte y socios (19-12-2026)

Estado: **en producción desde el 19-12-2026.** El propietario aprobó las reglas («Apruebo las reglas, prepara las maquetas de Corte y socios»), luego las maquetas, y pidió publicar directamente («Apruebo. Integramos a producción directamente»). La sección 7 registra la verificación.

Rama: `claude/epic-cerf-0tu9dr`, PR [axenoban/evalia#54](https://github.com/axenoban/evalia/pull/54). Publicado `4afdb9e` en `dev/evalia-core` y `main` por avance rápido desde `cc5dab2`. Continúa el documento [79](79_FINANZAS_ACCESOS_COSTOS_DIC_2026.md): reemplaza las pestañas deshabilitadas «Caja» y «Reparto a socios».

**Ajuste del mismo día (sección 9):** las finanzas cuentan solo las **tallas de Evalia** (hoy M), los cortes empiezan el **18-12-2026** y cada corte se cierra el día que el propietario elija. Las reglas de las secciones 1 a 4 ya incluyen el ajuste.

> **Cifras:** todas las de este documento, de las pruebas y del simulador son **sintéticas**. Las cifras reales del propietario no se guardan en este repositorio público. Se cargan en la aplicación.

## 1. Decisiones del propietario

| Tema | Decisión |
|---|---|
| Tallas | Solo las **tallas de Evalia** (hoy M) entran en cortes, cierre del día y mes. Las demás son stock de un tercero que Evalia publica y administra. Costos por talla sigue aceptando todas. |
| Inicio | Los cortes empiezan el **18-12-2026**, con la llegada y las ventas de ese día (ajuste; antes 19-12-2026). El propietario puede mover el inicio hasta el primer cierre guardado. |
| Corte | Uno por **llegada de mercadería** de las tallas de Evalia. Se cierra al agotarse, o **el día que el propietario elija** (hoy o una fecha anterior). El 90 % vendido es solo un aviso. |
| Costo | El de la ficha de la talla del día de la llegada. Cambiar después la tela o la ficha no cambia los cortes anteriores. |
| Cierre del día | Al final de la feria se registra el **total cobrado** (y cuánto fue por QR) y, si hubo, **cuánto fue de otras tallas**. Se puede registrar al día siguiente eligiendo la fecha de la feria. |
| Gastos | De Evalia, o compartidos: **50 % Evalia y 25 % cada socio**. Ejemplo sintético: luz 170 Bs → Evalia 85 Bs, cada socio 42,50 Bs. |
| Socios | **Una vez al mes**: 40 % de la utilidad neta en partes iguales; 50 % cuando la reserva cubre 2 meses de gastos. |
| Criterio | Financieramente correcto: el corte mide la ganancia bruta del lote; el mes mide la utilidad neta con el dinero **cobrado**. |

## 2. Reglas

### 2.1 Cortes (pestaña «Cortes»)

- Un corte = un día de llegada de las tallas de Evalia, en hora de Bolivia. Cuentan «Cargar llegada» y el alta de un modelo con stock. Las llegadas del mismo día se suman al mismo corte. Una llegada solo de otras tallas no abre corte.
- **Costo fijo por prenda:** el de la ficha de su talla al terminar el día de la llegada. Si la talla no tenía ficha, el de la primera ficha que se guarde. Si nunca tuvo, la prenda queda «sin costo» y se avisa.
- **Ventas:** pedidos confirmados y ventas físicas del conteo salen de la llegada **más antigua** de ese modelo con prendas.
- **Correcciones de stock:** las que suben entran en el lote más nuevo; las que bajan descuentan desde el más nuevo. Un pedido archivado como prueba cuenta como corrección.
- **Cierre:**
  - automático al agotarse;
  - manual (solo propietario) **en cualquier momento**, eligiendo el último día del corte: desde el día del corte hasta hoy. Si es hoy, cierra en ese momento; si es un día anterior, cuenta las ventas hasta el final de ese día. No hace falta esperar a que recojan los pedidos: un pedido confirmado ya cuenta como vendido.
  - Desde 90 % vendido el corte se marca «Listo para cerrar» (solo aviso).
  - Lo que queda **pasa** al corte abierto más nuevo con su costo, sin ganancia ni pérdida hasta venderse. Las ventas posteriores al cierre se informan en ese corte.
  - Si no hay un corte más nuevo, lo que queda **espera la próxima llegada** (tarjeta «En espera de la próxima llegada»): sus ventas se cuentan en el corte de esa llegada.
- **Inicio:** el propietario puede cambiar el día del primer corte (hasta 90 días atrás) mientras no exista ningún cierre guardado (del día, de un corte o del mes) ni gastos anteriores a la nueva fecha. El inicio de cada llegada es el día en que se cargó.
- El corte mide la ganancia bruta a **precio de venta** (pedido) o **de lista** (feria). Es la ganancia esperada del lote, no el dinero cobrado.

### 2.2 Cierre del día (Productos → «Cierre del día»)

- Requiere la clave «Registrar conteo y cierre del día» (`conteo`).
- Muestra las prendas vendidas en feria desde el último cierre (lo registrado en el conteo) y pide el total cobrado y la parte por QR.
- Si en el conteo hubo ventas de otras tallas, pide también **«De eso, de otras tallas»**, sugerido a precio de lista y editable. Para Evalia cuenta el total menos esa parte.
- Fecha: hoy o un día anterior posterior al último cierre. No se puede registrar dos veces el mismo día ni una fecha futura.
- Corregir un cierre ya registrado es solo del propietario y solo cambia el dinero.
- El propietario ve además el detalle por modelo, el estimado a precio de lista y la diferencia (descuentos, regateo o error de conteo).

### 2.3 Gastos (pestaña «Gastos»)

- Clave nueva **«Registrar gastos»** (`gastos`, incluye Finanzas). La plantilla del propietario la tiene; Administrador y Vendedor no.
- Cada gasto: fecha, concepto, monto y tipo (De Evalia o Compartido). Fecha dentro del periodo abierto y no futura.
- No se anotan tela, costura, brillo ni insumos: ya están en el costo de cada prenda.
- Anular (con motivo) es solo del propietario. Un mes cerrado ya no acepta gastos ni anulaciones.

### 2.4 Mes y socios (pestaña «Mes y socios», solo propietario)

Periodos: el primero va del día de inicio de los cortes (18-12-2026) al 31-12-2026; luego meses completos.

**Resultado con lo cobrado** (solo tallas de Evalia):

| Línea | Cálculo |
|---|---|
| Pedidos cobrados | Pagos aprobados en el periodo, hasta el total del pedido. El costo entra en proporción a lo cobrado. En un pedido con varias tallas cuenta solo la parte de Evalia, con la misma proporción de lo cobrado. |
| Ferias cobradas | Total de los cierres del día del periodo menos lo de otras tallas. Costo: el de las prendas de Evalia de esos días. |
| Ferias sin cierre del día | A precio de lista, con aviso, hasta que se registre el cierre. |
| Gastos de Evalia | Gastos de Evalia + 50 % de los compartidos. |
| **Utilidad neta** | Ventas cobradas − costo de lo vendido y cobrado − gastos de Evalia. |

Los cobros de pedidos confirmados antes del inicio se muestran aparte y no entran.

**Reparto (ejemplo sintético):**

| Paso | Ejemplo |
|---|---|
| Utilidad neta | 6.125,00 Bs |
| Para socios (40 %) | 2.450,00 Bs → 1.225,00 Bs cada uno |
| − 25 % de compartidos de cada socio | − 42,50 Bs |
| Le toca a cada socio | 1.182,50 Bs |
| Queda en Evalia | 3.675,00 Bs |

- **Pérdida:** si la utilidad es negativa no hay reparto, y la pérdida se descuenta antes del siguiente.
- **Dinero disponible:** al cerrar se anota el dinero disponible y la reserva. Nunca se paga más que (disponible − reserva). Si no alcanza, se paga en proporción y el resto queda **pendiente** para el mes siguiente.
- Si Evalia pagó todo un gasto compartido y la parte del socio no alcanza, el socio queda **debiendo** esa diferencia al mes siguiente.
- **Meta de reserva:** 2 meses de gastos de Evalia (gastos del periodo × 30 / días × 2). Cuando la reserva después del cierre la alcanza, el mes siguiente paga 50 %. *Reemplazada el 20-12-2026: un mes de pagos fijos (documento 83).*
- **Cierre del mes:** solo el periodo abierto, ya terminado y sin prendas vendidas sin costo. El resultado queda fijo; una corrección posterior entra en el mes siguiente.
- Nombres de los socios: editables por el propietario (por defecto «Socio 1» y «Socio 2»).

## 3. Accesos

| Pantalla o acción | Requiere |
|---|---|
| Cortes | `vercostos` |
| Cerrar un corte, cambiar el inicio, elegir las tallas de Evalia | propietario |
| Cierre del día | `conteo` (corregir: propietario) |
| Gastos: ver y registrar | `gastos` |
| Gastos: totales y anular | propietario |
| Mes y socios, nombres, cerrar el mes | propietario |

El servidor aplica las mismas reglas. Las 5 tablas nuevas tienen RLS sin políticas y sin permisos directos: solo se usan a través de funciones.

## 4. Diseño técnico

- **Ninguna tabla operativa cambia ni recibe disparadores.** La asignación por llegada se recalcula en cada lectura desde `inventory_events`, pedidos y entregas (`evalia_security.cut_flows`). El stock inicial se reconstruye desde el stock actual, así las prendas de los cortes siempre cuadran con el stock.
- Tablas nuevas: `finance_settings`, `finance_cut_closures`, `finance_day_closes`, `finance_expenses`, `finance_period_closes`.
- 12 funciones `security definer` con `search_path` vacío, ejecutables solo por `authenticated` (10 del bloque y 2 del ajuste):
  - `get_evalia_cuts`, `close_evalia_cut`, `set_evalia_cuts_start`, `set_evalia_owned_sizes`
  - `get_evalia_day_close`, `save_evalia_day_close`
  - `list_evalia_expenses`, `record_evalia_expense`, `void_evalia_expense`
  - `get_evalia_period_result`, `close_evalia_period`, `set_evalia_partner_names`
- Las escrituras aceptan un identificador de solicitud: repetir el envío no duplica.
- `web/lib/finance-period.js` repite en el navegador el reparto y la vista previa del cierre; las pruebas comparan ambos lados.

## 5. Archivos

| Archivo | Contenido |
|---|---|
| `supabase/migrations/20261219130000_corte_y_socios.sql` | clave `gastos`, tablas, motor de cortes, resultado del mes y funciones |
| `supabase/migrations/20261219150000_corte_tallas_evalia.sql` | ajuste: tallas de Evalia, inicio 18-12-2026, cierre con fecha, espera de la próxima llegada, parte de otras tallas en la feria |
| `supabase/tests/109_corte_socios.sql` | 116 pruebas con datos sintéticos: cortes, cierre con fecha, espera, venta antes de cargar el stock, cierre del día, gastos, mes, socios, tallas, inicio y accesos |
| `supabase/tests/090_e1_rpc_permissions.sql` | +12 funciones en el inventario (326 pruebas, 84 `security definer`) |
| `web/lib/finance-period.js`, `web/lib/api.js`, `web/lib/access.js` | reglas en el navegador, llamadas y clave `gastos` |
| `web/app/finance-cuts.jsx`, `web/app/finance-month.jsx`, `web/app/finance-parts.jsx`, `web/app/finance-panel.jsx` | Finanzas |
| `web/app/day-close.jsx`, `web/app/catalog-panel.jsx`, `web/app/stock-tools.jsx` | Cierre del día y avisos en llegada y conteo |
| `tests/corte-socios.test.mjs` | 9 pruebas: reparto, vista previa, fechas, montos, cortes, ajuste de tallas e inicio, accesos y conexiones de la interfaz |

## 6. Límites conocidos

- La lectura de cortes recalcula todo en cada consulta. En QA, con 708 prendas: unos 24 ms. Si el volumen crece mucho, se puede guardar un resumen.
- Estadísticas sigue usando el costo vigente (ver doc 79, 3.3). Los cortes usan el costo fijado por llegada.
- Una venta de feria sin cierre del día cuenta a precio de lista en el mes hasta que se registre el cierre.

## 7. Verificación

- **Base local** (PostgreSQL 16 con pgTAP, estructura real de las tablas usadas): `109_corte_socios` **84/84**.
- **QA Supabase:** migración `corte_y_socios` aplicada. Huella de las 24 funciones nuevas o cambiadas igual al archivo. Un corte de 708 prendas, 0 prendas sin asignar.
- **Pruebas Node:** 347/347. **Compilación** de Next sin errores.
- **Navegador**, simulador local con datos sintéticos, a 360, 768 y 1280 px:
  - Pantallas: Cortes, detalle de corte, Gastos, Registrar gasto, Mes y socios, Cierre del día.
  - Sin desbordes horizontales, sin errores de consola y sin botones menores a 44 px.
- **CI** en `4afdb9e`: postgres (pgTAP, con 090 y 109), node, next, Compilar Next.js, Tests de dominio y dashboard y Vercel Preview Comments en verde.

### 7.1 Producción (19-12-2026)

**Supabase:**

- Respaldo `evalia_respaldo_20261219_v21`:
  - 40 tablas y 3.159 filas;
  - 142 objetos de almacenamiento;
  - 101 definiciones de funciones y 55 políticas anteriores.
- Ensayo con deshacer, con el texto exacto de la migración:
  - huella de estructura (columnas, restricciones, índices, permisos y las 24 funciones) igual a QA;
  - los cortes cuadran con el stock y no hay ventas sin asignar; lectura de cortes en unos 60 ms;
  - comprobado que no quedó nada del ensayo.
- Migración aplicada: `corte_y_socios`, texto exacto del archivo del repositorio.
- Comprobaciones:
  - huella igual a QA y al ensayo;
  - 82 funciones `security definer`, ninguna ejecutable por `anon`, todas con `search_path` vacío;
  - las 10 nuevas solo para `authenticated`; las funciones internas no están expuestas;
  - inicio de cortes 19-12-2026 y nombres «Socio 1» y «Socio 2»;
  - conteos de las 40 tablas anteriores sin cambios; 0 accesos personalizados.
- Avisos de seguridad: los mismos de antes. Las 5 tablas nuevas tienen RLS sin políticas a propósito.

**Web:**

- `4afdb9e` publicado en `main` y `dev/evalia-core` por avance rápido.
- Vercel `dpl_5WDTLpHVuEzdVJXpcrxhAXNniMsh`: READY.
- El dominio responde 200 y sirve los estilos nuevos. Sin errores en ejecución.

## 8. Pendiente del propietario

- Revisar los accesos: la clave nueva «Registrar gastos» solo la tiene el propietario.
- Antes del primer cierre guardado, revisar en «Cortes» el inicio y las tallas de Evalia: el primer cierre (del día, de un corte o del mes) los deja fijos.
- Registrar el conteo y el «Cierre del día»: un solo cierre cubre todo desde el inicio (18 y 19-12-2026).
- Preguntas abiertas del doc 79, sección 7.

## 9. Ajuste del 19-12-2026: tallas de Evalia, inicio y fin de cada corte

**Pedido del propietario:** las tallas XL (y 2XL) son stock de un tercero que Evalia publica y administra; Evalia solo tiene como stock propio la talla M. Los cortes y las finanzas deben contar solo M. El primer corte no incluía la llegada y las ventas del 18-12-2026. Además, un corte no puede quedar abierto sin fin esperando que un cliente recoja su pedido.

**Decisiones del propietario:**

| Tema | Respuesta |
|---|---|
| Cortes | «Por llegada, fechas editables»: cada llegada abre un corte, el inicio se puede cambiar y un corte se cierra cualquier día. Lo que queda pasa al corte abierto más nuevo o espera la próxima llegada. El corte 1 empieza el 18-12-2026. |
| Tallas | «Por talla: M»: en Finanzas el propietario elige las tallas de Evalia. En pedidos mixtos cuenta solo la parte de M, con la misma proporción de lo cobrado. Costos por talla sigue con todas. |
| Feria | «Total y parte de otras tallas»: el cierre del día anota el total y la parte de otras tallas (sugerida a precio de lista, editable). Para Evalia: total − otras tallas. |

**Decisión técnica:** «Cambiar inicio» aplica al **primer corte** (el inicio de todos). El inicio de un corte por llegada es el día en que se cargó: sus prendas no se pueden vender antes de llegar, así que moverlo solo cambiaría el nombre. El fin de cada corte sí se elige al cerrarlo. El inicio y las tallas quedan fijos con el primer cierre guardado, para que ningún resultado cerrado cambie después. El inicio puede ir hasta 90 días atrás.

**Técnica** (`20261219150000_corte_tallas_evalia.sql`):

- Se niega a correr si ya existe un cierre de corte o de mes.
- `finance_settings.evalia_sizes` (por defecto `{M}`); `finance_cut_closures.end_date`; `finance_day_closes.others_cents`, `others_units` y `others_list_cents`.
- `cut_flows` filtra los modelos por talla de Evalia; una llegada solo de otras tallas no abre corte.
- `cut_report_date` devuelve vacío si no hay corte siguiente: esas prendas y ventas van a «En espera de la próxima llegada».
- `close_evalia_cut(fecha, solicitud, último día)`: cierra con el fin elegido; si es hoy, en ese momento; si no, al terminar ese día. Se quitó el requisito del 90 % y del corte siguiente.
- Nuevas `set_evalia_cuts_start` y `set_evalia_owned_sizes`, solo propietario, bloqueadas después del primer cierre guardado.
- `period_result`: parte proporcional de Evalia en pedidos mixtos, ferias con total − otras tallas.
- `cut_lot_cost`: si la talla no tenía ficha el día de la llegada, usa la ficha vigente al terminar el primer día con ficha (no la primera versión de ese día).
- **Venta antes de cargar el stock:** un pedido confirmado (o una venta del conteo) cuando el modelo todavía no tenía stock registrado queda pendiente y sale de la próxima llegada o corrección que sube de ese modelo. Solo lo que nunca tuvo stock queda «sin asignar». Se detectó en el ensayo de producción: con el inicio en el 18-12-2026, un modelo tenía pedidos confirmados minutos antes de cargar su llegada.
- Datos: inicio movido al 18-12-2026 (solo si era posterior) y conteos de los cierres del día recalculados.

### 9.1 Verificación

- **Base local** (PostgreSQL 16 con pgTAP): `109_corte_socios` **116/116**, con cierre con fecha, espera, pedido mixto, otras tallas en la feria, bloqueo del inicio y de las tallas, costo de la primera ficha y venta antes de cargar el stock.
- **QA Supabase:** migración `corte_tallas_evalia` aplicada, y luego `corte_tallas_evalia_ventas_pendientes` con la versión final de `cut_flows`. Huella de las 14 funciones nuevas o cambiadas, columnas y restricciones igual a la base local hecha con el archivo. 84 funciones `security definer`, ninguna ejecutable por `anon`, todas con `search_path` vacío. Inicio 18-12-2026, tallas `{M}`, ningún modelo de otra talla en los cortes y 0 prendas sin asignar.
- **Pruebas Node:** 348/348. **Compilación** de Next sin errores.
- **Navegador**, simulador con datos sintéticos, a 360, 768 y 1280 px: Cortes, detalle, Cerrar corte, Inicio de los cortes, Tallas de Evalia, tarjeta de espera, Cierre del día y Mes y socios. Sin desbordes, sin errores de consola y sin botones menores a 44 px.

## 10. Saldos archivados antes del inicio (19-12-2026)

El archivo conserva existencias históricas. El primer corte excluye los modelos archivados antes de la medianoche boliviana de inicio sin movimientos de unidades ni pedidos activos o completados desde entonces. Si se archiva un modelo durante el corte, sus ventas se conservan. La corrección solo cambia la lectura de lotes en `evalia_security.cut_flows()`. No modifica inventario, pagos ni cierres. La prueba 109 añade cuatro regresiones para archivo y actividad.

## 11. Reparto vigente (20-12-2026)

El reparto del mes sigue la cascada del propietario: ventas cobradas − costo de lo vendido − pagos de Evalia − cuota bancaria − faltante anterior = ganancia a repartir. Socios 40 % (20 % cada uno) y Evalia 60 %; 50/50 desde el mes siguiente a completar la reserva. Meta de reserva: un mes de pagos fijos. Detalle, razonamiento y pruebas en el [documento 83](83_REPARTO_SOCIOS_DIC_2026.md).
