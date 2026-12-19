# Finanzas · Accesos por usuario y Costos por talla (19-12-2026)

Estado: **en QA y vista previa.** El propietario aprobó las maquetas y el reparto del 40 % («Apruebo las maquetas y el 40 %, empieza en QA»). **No está en producción:** se publica solo con una aprobación expresa.

Rama: `claude/epic-cerf-0tu9dr`. Base: `463a681`, igual en `dev/evalia-core` y `main`.

> **Cifras:** todas las de este documento, de las pruebas y del simulador son **sintéticas**. Las cifras reales del propietario (precio de la tela, consumo por color, costos de confección) no se guardan en este repositorio público. Se cargan en la aplicación.

## 1. Pedido y decisiones del propietario

| Tema | Decisión |
|---|---|
| Quién ve Finanzas | El propietario, y quien él habilite. |
| Accesos | El propietario define y cambia qué ve y qué hace cada usuario. |
| Cierre de feria | El cierre «a ciegas» se descartó. El cierre de feria y los gastos pertenecen a **Caja**, que empieza el 1-ene-2027. |
| Costos | Se calculan completos y se guardan con historial, para actualizarlos cuando cambien los precios. |
| Tela | Se compra por metros. Los rollos traen menos de lo que dice la etiqueta: se registra una pérdida promedio por rollo, o lo medido. |
| Ficha | Una por talla (M, XL, 2XL…). Vale para todos los modelos de esa talla. |
| Gastos compartidos | 50 % Evalia y 25 % para cada propietario. Llega con Caja. |
| Pago a socios | Mensual: 40 % de la utilidad neta (50 % cuando la reserva cubra 2 meses). Empieza después del primer mes de Caja. |

En este bloque solo se implementan **Accesos** y **Costos por talla**. Caja y Reparto aparecen en Finanzas como pestañas deshabilitadas con su fecha. Todavía no tienen datos ni funciones.

## 2. Accesos por usuario

### 2.1 Claves

| Tipo | Clave | Nombre en pantalla |
|---|---|---|
| Sección | `resumen` | Resumen |
| Sección | `productos` | Productos |
| Sección | `nuevo` | Nuevo pedido |
| Sección | `pedidos` | Pedidos |
| Sección | `pagos` | Pagos |
| Sección | `clientes` | Clientes |
| Sección | `stats` | Estadísticas |
| Sección | `fin` | Finanzas |
| Acción | `conteo` | Registrar conteo de stock |
| Acción | `aprobar` | Aprobar pagos y entregas |
| Acción | `anular` | Editar y anular pedidos |
| Acción | `editarcli` | Editar clientes y enlaces |
| Acción | `editarprod` | Editar productos y stock |
| Acción | `vercostos` | Ver costos y margen |
| Acción | `fichas` | Editar fichas y compras de tela |

**Cada acción incluye la sección donde se hace:**
- `conteo` y `editarprod` → `productos`
- `aprobar` → `pedidos` y `pagos`
- `anular` → `pedidos`
- `editarcli` → `clientes`
- `fichas` → `vercostos` y `fin`
- `vercostos` → `fin`

Apagar una sección apaga también las acciones que dependen de ella.

### 2.2 Plantillas: sin personalizar, nada cambia

| Rol | Plantilla (igual que antes de este bloque) |
|---|---|
| Propietario | Todo. No se puede editar. Es el único que gestiona usuarios y accesos. |
| Administrador | Las 6 secciones operativas, más conteo, aprobar, anular, editarcli y editarprod. Sin Estadísticas, Finanzas ni costos. |
| Vendedor | Resumen, Nuevo pedido, Pedidos y Clientes. Sin acciones administrativas. |

- `admin_profiles.permissions = null` significa «usa la plantilla del rol».
- Si el propietario guarda una lista igual a la plantilla, se vuelve a guardar `null`.
- Cambiar el rol devuelve la cuenta a la plantilla del rol nuevo.

### 2.3 Qué protege el servidor

`public.evalia_can(clave)` decide cada acción. Las funciones y las políticas existentes cambiaron su condición. Antes era «es administrador» o «es propietario». Ahora es la clave correspondiente:

| Clave | Qué protege |
|---|---|
| `aprobar` | completar, cobro rápido (con y sin medio), entregas, revisar pagos |
| `anular` | editar pedido, destino y modalidad, anular y archivar, convertir y revisar reservas antiguas; lectura de revisiones y reservas |
| `editarcli` | editar fichas y entrega de clientes, enlaces privados de cliente y de pedido, solicitudes de enlace; lectura de revisiones y enlaces |
| `editarprod` | crear, editar, archivar y reactivar modelos, colores, fotos, faltantes; lectura de eventos y revisiones del catálogo |
| `conteo` | **solo** «Registrar disponibles» (`set_available`) en `adjust_model_inventory` y en el lote; lectura del inventario |
| `pagos` | resumen del día |
| `pedidos` | informar pagos (con o sin medio) y marcar preparación por talla; la marca del pedido completo sigue siendo solo de Administrador y propietario |
| `nuevo` | crear pedidos; crear clientes (también con `clientes`) |
| `stats` | estadísticas y exportación (antes solo el propietario) |
| `vercostos` | costo y ganancia dentro de Estadísticas, y el resumen de costos |
| `fichas` | guardar fichas, registrar el precio de la tela y la función anterior de costos por modelo |

Además:
- La migración revisa que cada texto que reemplaza aparezca **exactamente una vez**. Si no, se detiene.
- Resumen, Productos, Pedidos y Clientes comparten lecturas con el registro de pedidos: clientes, modelos y stock. Esas lecturas siguen abiertas al personal activo. La sección controla el menú. **Queda documentado como límite conocido.**

**Gestión de accesos:**
- `list_evalia_member_access()` y `set_evalia_member_access(usuario, lista)`.
- Exigen al propietario con contraseña reciente (`can_manage_evalia_accounts`).
- No permiten editarse a sí mismo ni a otro propietario.
- Rechazan claves desconocidas.
- Exigen al menos una sección. Para quitar todo, se suspende la cuenta.
- Cada cambio queda en `admin_access_events`, con quién, cuándo, antes y después.

**Las funciones nuevas** se ejecutan solo como `authenticated`: sin `anon`, `public` ni `service_role`.

### 2.4 Pantalla «Usuarios y accesos» (solo propietario)

- **Tarjetas por usuario:**
  - qué ve y qué puede hacer;
  - plantilla o «Personalizado (base X)»;
  - último cambio.
- **Tabla «Quién puede qué».** Toca un nombre para editar.
- **Hoja de edición:**
  - «Empezar desde» Administrador, Vendedor o Personalizado;
  - interruptores por sección y acción;
  - aviso al habilitar Finanzas.
- **Confirmación:**
  - lista de cambios («Ahora ve Finanzas», «Ya no puede: aprobar pagos y entregas»);
  - contraseña y código del autenticador (`withOwnerReauthentication`).
- **Se aplica en la próxima acción** de esa persona, aunque tenga la app abierta. El servidor ya rechaza lo quitado.

### 2.5 Panel según permisos

- El menú sale de `web/lib/access.js` (`workspaceMenu`). Una pestaña sin permiso nunca se dibuja.
- Sin ninguna sección, la persona ve: «Tu cuenta no tiene secciones habilitadas…».
- Los botones se ocultan según la misma clave que valida el servidor. Por ejemplo, con solo `conteo`, Productos muestra únicamente «Conteo de feria» y «Registrar disponibles».

## 3. Costos por talla

### 3.1 Precio de la tela

Hay dos formas de registrarlo:
- **Compra de rollos:** rollos, metros según etiqueta, total pagado y pérdida promedio por rollo, o los metros medidos.
- **Precio sin compra:** el precio por metro útil directo.

```
metros útiles = metros de etiqueta − rollos × pérdida por rollo   (o lo medido)
precio por metro útil = total pagado ÷ metros útiles
```

Ejemplo sintético: 4 rollos, 200 m de etiqueta, 3 600 Bs pagados y 4 m de pérdida por rollo.
- Metros útiles: 200 − 16 = 184 m.
- Precio: 3 600 ÷ 184 = **19,57 Bs** por metro útil, más que lo que daría la etiqueta, porque una parte de cada rollo no se puede usar.

**Al guardar:**
- La pantalla muestra «La cuenta».
- Muestra el efecto en el margen de cada talla.
- Pide confirmación.
- Una compra puede guardarse **sin aplicarla** (solo historial).

### 3.2 Ficha por talla

| Dato | Significado |
|---|---|
| Metros por color | Tela que entra por color en el corte |
| Prendas por color | Prendas que salen por color |
| Colores en el corte | Colores del corte |
| Modelos en el corte | Para mostrar el costo por modelo |
| Insumos y procesos | Concepto, monto y cómo se paga: por prenda, por docena o por corte |

```
prenda = metros por color ÷ prendas por color × precio por metro útil
       + Σ por prenda + Σ por docena ÷ 12 + Σ por corte ÷ (colores × prendas por color)
docena = 12 × prenda
```

**Cálculo exacto:**
- En centavos y con una sola división final, redondeada mitad hacia arriba.
- La fórmula es idéntica en SQL (`evalia_security.size_dozen_cost_cents`) y en la pantalla (`web/lib/cost-sheet.js`).
- Una prueba compara ambas.

**Ejemplo sintético:**
- Ficha: 6,5 m por color, 20 prendas por color, 10 colores.
- Insumos: costura 8 Bs por prenda, etiquetas 24 Bs por docena, transporte 90 Bs por corte.

| Precio de la tela | Costo por docena |
|---|---|
| 15,00 Bs/m | **183,90 Bs** |
| 19,57 Bs/m | **201,72 Bs** |

**Margen:**
- Margen = ganancia ÷ precio de venta. Meta: **35 %**.
- La pantalla calcula el precio mínimo para la meta: 201,72 ÷ 0,65 → 310,34 Bs.

### 3.3 Historial y Estadísticas

- **Fichas con versión:**
  - Cada versión guarda su costo y el precio de tela con que se calculó.
  - Guardar exige la versión esperada. Si otra persona guardó antes, el servidor responde con un conflicto y la pantalla recarga.
  - `request_id` evita duplicados al reintentar.
- **Costo de cada modelo:**
  - Se copia desde la ficha de su talla a `model_costs`. Estadísticas sigue usando `model_costs`.
  - Se actualiza al guardar una ficha, al aplicar un precio de tela y cuando un modelo se crea o cambia de talla. Esto último lo hace un disparador.
- **Cargar llegada** ya no pide costo por modelo.
- **Límite conocido:** Estadísticas calcula la ganancia con el **costo vigente**, no con el costo de la fecha de cada venta.

## 4. Archivos

| Archivo | Contenido |
|---|---|
| `supabase/migrations/20261219120000_accesos_por_usuario.sql` | permisos, `evalia_can`, gestión y auditoría de accesos, funciones y políticas por clave |
| `supabase/migrations/20261219121000_costos_por_talla.sql` | precios de tela, fichas por talla, cálculo, sincronización de costos |
| `supabase/tests/108_accesos_costos.sql` | 59 pruebas de aislamiento y cálculo |
| `supabase/tests/090_e1_rpc_permissions.sql` | +7 funciones en el inventario de permisos (278 pruebas) |
| `web/lib/access.js`, `web/lib/cost-sheet.js` | espejo de reglas y cálculo |
| `web/app/finance-panel.jsx`, `web/app/finanzas.css` | Finanzas |
| `web/app/admin-accounts.jsx` | Usuarios y accesos |
| `tests/finanzas-accesos.test.mjs` | 11 pruebas: plantillas, implicaciones, menú, cálculo exacto, lectura de números |

## 5. Verificación

- **QA Supabase.** Migraciones aplicadas:
  - `accesos_por_usuario`
  - `costos_por_talla`
  - `costos_por_talla_orden_precio`
  - `accesos_costos_sin_service_role`

  `108_accesos_costos`: **59/59**. 72 funciones `security definer` en el inventario; las 7 nuevas ejecutables solo por `authenticated`.
- **Pruebas Node:** 339/339. **Compilación** de Next sin errores.
- **Navegador**, simulador local con datos sintéticos, a 360, 768 y 1280 px:
  - Pantallas: Costos por talla, Ficha, Precio de la tela, Usuarios y accesos, edición y confirmación de accesos.
  - Sin desbordes horizontales y sin errores de consola.
  - Interacciones:
    - compra de tela → nuevo precio y fichas recalculadas;
    - editar ficha → confirmación y nueva versión;
    - quitar «Pedidos» → también se quitan aprobar y anular;
    - guardar accesos con contraseña y código.
  - Perfiles probados: vendedor, «solo conteo», «ver costos sin editar» y cuenta sin secciones.

## 6. Diferencias con la maqueta (para el propietario)

- **Clave nueva `editarcli`.** Editar clientes y enlaces privados era parte de «administrador». Ahora se puede dar o quitar por separado.
- **«Aprobar pagos» se llama «Aprobar pagos y entregas».** Cubre cobro rápido, entregas y completar, que antes eran del administrador.
- **Cierre de feria y gastos** no tienen clave todavía. Llegan con Caja.
- **Corrección incluida:** el vendedor recibía un error al informar un pago eligiendo el medio. Ahora sigue la misma regla que el aviso sin medio (`pedidos`).

## 7. Preguntas abiertas del propietario

- Prendas por modelo para la ficha: ¿72 o 78?
- Los 2 modelos XL a 380 Bs: ¿precio correcto o pendiente de actualizar?
- Costo real de costura por prenda, para cargar la ficha.
