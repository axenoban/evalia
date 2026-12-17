# UX-1 · Análisis UX completo y propuesta visual (17-12-2026)

Estado: **en producción desde el 17-12-2026**, tras la aprobación del propietario («Apruebo, publícalo en producción»). Ver la sección 7. Las propuestas 3 y 5 también están en producción (sección 8).

Rama de trabajo: `claude/epic-cerf-0tu9dr`. La revisión previa se hizo en la vista previa de esa rama, con la base de pruebas `evalia-qa` y datos ficticios.

## 1. Método

- **Referencia:** la imagen «antes y después» de una hoja de filtros aportada por el propietario:
  - opción elegida en color sólido;
  - secciones con icono y resumen plegable;
  - opciones como filas tocables con conteo;
  - pie fijo con «Limpiar» (secundario) y «Ver N resultados» (principal).
- **Capturas:** 13 pantallas a 360, 768 y 1280 px, con datos ficticios en un servidor simulado local.
  - Pantallas: acceso, Resumen, Productos, Nuevo pedido, Pedidos (lista, abierto y «Qué preparar»), Pagos, Clientes, Estadísticas, Usuarios, menú «Más» y hoja de filtros.
  - Medido en cada una: desbordamiento horizontal, alto de página y controles de menos de 32 px.
- **Criterios:** guía `evalia-ux-visual` y la identidad de marca (Ciruela, Marfil, Carbón, Rosa empolvado, Plata).
- **Ya probado:**
  - navegación por teclado (flechas en las opciones, Escape cierra);
  - rango de fechas inválido;
  - «Limpiar todo»;
  - clic fuera de la hoja.
- **Pendiente:** la revisión con zoom al 200 % en un dispositivo real queda en manos del propietario, en la vista previa.

## 2. Hallazgos

### Hallazgos generales

| # | Hallazgo | Impacto | UX-1 |
|---|---|---|---|
| G1 | Términos técnicos a la vista: «Supabase», «Base de datos conectada / Sesión administrativa», «tu base de datos Supabase» (acceso), «se registraron en Supabase» (aviso). | Confunde y expone detalles internos. | Corregido: «En línea», «Conectado · Propietario», «información real de tu negocio». |
| G2 | En teléfono, «↻ Actualizar» y «Salir» eran textos de 34 px. | Toques fallidos. | Corregido: botones de icono de 44 px con nombre accesible. |
| G3 | Emojis como iconos (📦 🏬 🔔 🧾 📋 🧮 📩 🔗). Se ven distinto en Android, iPhone y PC. | Aspecto inconsistente. | Corregido en los encabezados: iconos de línea del mismo juego que el menú. |
| G4 | Filtros dispersos y distintos en cada sección. Productos usa selectores a pantalla completa, Pagos un selector, y Pedidos chips más un panel «Filtros» con selectores nativos. | Más pasos y poca claridad. | Corregido: una sola **hoja de filtros** compartida (ver §3). |
| G5 | Encabezado redundante: etiqueta + título + ruta («EVALIA / Resumen»). | Ocupa alto útil. | Propuesta (§4). |
| G6 | Pie de página de 10 px en gris claro. | Ilegible. | Corregido: 12 px con más contraste. |
| G7 | Enlaces de sección («Ver pedidos →», «Ver detalle ▾») de menos de 32 px. | Toques fallidos. | Propuesta (§4). |

### Resumen

| # | Hallazgo | UX-1 |
|---|---|---|
| R1 | En PC (3 columnas), la etiqueta «Hoy llegaron N doc.» se montaba sobre «libres · Bs … / docena». **Error visible.** | Corregido: la cantidad baja a su propia línea, igual que en teléfono. |
| R2 | «+ Nuevo pedido» queda aislado entre «Stock ahora» y los avisos. | Propuesta: no se movió porque el orden del Resumen fue aprobado el 15-12-2026. |
| R3 | En teléfono, «Para atender hoy» queda a unas 2 pantallas, bajo el stock. | Propuesta: mantener el orden aprobado y añadir un acceso o contador arriba. |
| R4 | La lista «Pedidos pendientes» repite la etiqueta «Activo» en cada fila (todos lo son). | Propuesta. |

### Pedidos

| # | Hallazgo | UX-1 |
|---|---|---|
| P1 | El botón por talla parecía un enlace subrayado dentro de una caja. | Corregido sin cambiar textos ni acción:<br>• PC: casilla visible.<br>• Teléfono y tableta: forma compacta, sin subrayado y con ✓ al estar lista. |
| P2 | En teléfono, los chips de estado se cortan sin indicio de desplazamiento. | Mitigado: la hoja muestra todos los estados con su conteo. Los chips se conservan. |
| P3 | Las tarjetas tienen fondo completo de color (amarillo, azul o verde), muy cargado en listas largas. | Propuesta: acento lateral en vez de fondo completo. |

### Productos

| # | Hallazgo | UX-1 |
|---|---|---|
| C1 | Tarjetas altas en teléfono: 13 modelos ocupaban unos 5.700 px. | Corregido: las cuatro cifras de stock van en una fila. Unos 4.900 px (**−14 %**). |
| C2 | Talla y Disponibilidad eran dos selectores que ocupaban una fila entera. | Corregido: están en la hoja de filtros, con el conteo de modelos por opción. |

### Nuevo pedido

| # | Hallazgo | UX-1 |
|---|---|---|
| B1 | Ya tiene pasos claros y una barra inferior fija con total y «Revisar», que es el patrón correcto. | Sin cambios. |

### Pagos

| # | Hallazgo | UX-1 |
|---|---|---|
| Pg1 | Publicar el QR oficial es poco frecuente y pide contraseña y código, pero ocupa el primer bloque, antes de la revisión diaria. | **No se tocó**: la seguridad está excluida. Propuesta: plegarlo o moverlo debajo. Requiere decisión. |
| Pg2 | El estado se elegía con un selector. | Corregido: está en la hoja de filtros, con conteos. |

### Clientes, Estadísticas y Usuarios

| # | Hallazgo | UX-1 |
|---|---|---|
| Cl1 | Clientes: en la solicitud de enlace, los botones apilados dejan mucho espacio vacío. | Propuesta. |
| E1 | Estadísticas: botones de período de 34 px y texto explicativo de 10 px. | Propuesta. |
| U1 | Usuarios. | Sin cambios: la seguridad está excluida. |

## 3. Qué incluye UX-1 (solo presentación)

### 1. Hoja de filtros compartida

Se usa en Pedidos, Productos, Pagos y Clientes.

- **Acceso:** botón «Filtros» junto a la búsqueda, con el número de filtros activos y «Quitar filtros».
- **Dónde se abre:** en teléfono sube desde abajo; desde 700 px es un panel lateral.
- **Opciones:** filas tocables de 48 px con casilla y conteo. Usan radio nativo, así que funcionan con teclado y lector de pantalla.
- **Fecha:** sección plegable con resumen («Todas las fechas»). El control segmentado marca la opción elegida en ciruela sólido.
- **Registros por página:** control segmentado. Se sigue recordando en el dispositivo.
- **Pie fijo:**
  - «Limpiar todo» (secundario);
  - «Ver N pedidos / modelos / pagos / clientes» (principal).
  - Los cambios se aplican al momento; el número es el total real.
- **Rango de fechas inválido:** se avisa y se bloquea «Ver …».
- **Movimiento:** la animación se desactiva con «reducir movimiento».

### 2. Barra superior y menú lateral

- Botones de icono de 44 px.
- Sin jerga técnica.
- Se muestra el rol de la sesión.

### 3. Iconos de línea en los encabezados

Llegó hoy, En tienda, Para atender hoy, Resumen del día, Qué preparar, Por enviar, Cargar llegada, Conteo de feria, solicitudes y enlaces.

### 4. Correcciones visuales

- Solapamiento en «Llegó hoy» (R1).
- Botón de preparación por talla (P1).
- Cifras de stock en una fila en teléfono (C1).
- Botones de Productos en dos filas en tableta (sin desbordar).
- Pie legible.

### 5. Estilos

Todo el estilo nuevo está en `web/app/ux-refresh.css`, cargado al final, para revisarlo o retirarlo con facilidad.

### Lo que no cambia

- Precios, stock, cobros, privacidad de envíos, permisos, consultas ni base de datos.
- Los criterios de cada filtro son los mismos (lo cubren las pruebas `tests/ux-1-refresh.test.mjs`).

## 4. Propuestas que requieren decisión

1. Pagos: plegar «QR oficial» o moverlo debajo de la revisión. Toca la pantalla del QR, que forma parte de la seguridad excluida. **Pendiente.**
2. Resumen: un acceso o contador a «Para atender hoy» arriba, conservando «Stock ahora» primero. **Pendiente.**
3. Pedidos: tarjetas con acento lateral en vez de fondo completo de color. **En producción** (sección 8).
4. Encabezados: quitar la ruta «EVALIA / …» o la etiqueta superior para ganar alto. **Pendiente.**
5. Enlaces de sección y botones de Estadísticas a 44 px. **En producción** (sección 8).

## 5. Mediciones (servidor simulado, mismos datos)

### Alto de página a 360 px

| Pantalla | Antes | Después |
|---|---|---|
| Productos | 5.706 | 4.925 |
| Pagos | 2.252 | 2.199 |
| Pedidos | 3.459 | 3.469 |
| Resumen | 3.235 | 3.267 |

Sin desbordamiento horizontal en ninguna pantalla ni ancho después del cambio.

### Pruebas

- `npm run check`: 314 de 314.
- `next build`: correcto.
- Excel: correcto.

## 6. Cómo revisar y aprobar

1. Abrir la vista previa de la rama: `evalia-git-claude-epic-cerf-0tu9dr-…vercel.app`. El enlace está en el PR.
2. Entrar con la cuenta de propietario de **QA**: datos ficticios, no la base real.
3. Probar en teléfono y en PC:
   - «Filtros» en Pedidos, Productos, Pagos y Clientes;
   - «Llegó hoy» en el Resumen en PC;
   - botones por talla en Pedidos;
   - la barra superior.
4. Aprobar todo, parte, o pedir cambios.

Solo tras la aprobación se publica (fast-forward a `dev/evalia-core` y `main`).

Un build READY no equivale a la validación humana.

## 7. Resultado en producción (17-12-2026)

- Aprobado por el propietario tras revisar la vista previa.
- PR #48 con CI en verde → `873e47c` en `main` y `dev/evalia-core` (fast-forward). GitHub marca el PR como fusionado.
- Vercel `dpl_otvZSnirihcR4KzsZAsSHCM5uVqp` (producción) en READY.
- El código servido:
  - incluye la hoja de filtros (`ev-filter-sheet`) y los botones «Actualizar datos» / «Salir del panel»;
  - muestra el nuevo texto de acceso («información real de tu negocio»);
  - apunta a la base de producción, sin rastros de la base de pruebas.
- `/` (mediana de 3, perfil de `71_RENDIMIENTO.md`): FCP y LCP 1,02 s, CLS 0, carga total 3,17 s, 410 KB, 15 peticiones, 0 externas.
- Sin errores de ejecución en Vercel en la última hora.
- Sin migraciones ni cambios de datos.
- Las 5 propuestas de la sección 4 siguen pendientes de decisión.

## 8. Propuestas 3 y 5 (17-12-2026)

El propietario vio el antes/después simulado, pidió pasarlas al entorno de pruebas y luego las aprobó para producción.

### Propuesta 3: franja lateral en Pedidos

- La tarjeta es blanca. El estado se marca con una franja de 6 px a la izquierda:

  | Estado | Color | Contraste sobre blanco |
  |---|---|---|
  | Por preparar | ámbar `#B7801A` | 3,4:1 |
  | Lista | azul `#3F78AD` | 4,7:1 |
  | Completado | verde `#4E8A61` | 4,1:1 |
  | Otros | ciruela suave `#cfb6c5` | — |

- La franja es una sombra interior: no ocupa ancho. El alto de las tarjetas no cambia (923 px para las mismas 6 tarjetas a 360 px).
- La franja sigue en el detalle al abrir la tarjeta. La tarjeta abierta conserva su borde ciruela.
- El estado no depende solo del color: el círculo con iniciales, el botón por talla («M por preparar» / «M lista») y la etiqueta «Completado» se conservan.

### Propuesta 5: Estadísticas con controles de 44 px

- A 44 px:
  - «Monto» y «Prendas por talla» (antes 36 px);
  - «Ver tabla» (antes 36 px);
  - «Descargar informe Excel» (antes 40 px, por la regla general `button.button`).
- Botones de periodo y talla, y notas explicativas: de 10 a 12 px.
- «Últimos 7 días» pasa a «7 días», la misma etiqueta de la hoja de filtros. Así los cinco periodos caben en una fila a 360 px. El periodo calculado no cambia.
- La página crece unos 108 px a 360 px (+3 %) por las notas más grandes.

### Verificación

- Servidor simulado a 360, 768 y 1280 px:
  - ningún control de Estadísticas bajo 44 px;
  - periodos en una fila;
  - sin desbordamiento horizontal;
  - sin errores.
- `npm run check` 316 de 316, `next build` correcto y Excel correcto.

### Resultado en producción (17-12-2026)

- Aprobadas por el propietario («Todo aprobado»).
- PR #49 con CI en verde → `306c266` en `main` y `dev/evalia-core` (fast-forward). GitHub marca el PR como fusionado.
- Vercel `dpl_TK9vpSasELXQWJJnVV4wTQ8X5CN7` (producción) en READY.
- El código servido trae la franja lateral y los controles de 44 px, sin los fondos de color, y apunta a la base de producción.
- `/` (mediana de 3): FCP y LCP 1,03 s, CLS 0, carga total 3,17 s, 410 KB.
- Sin errores de ejecución en Vercel.
