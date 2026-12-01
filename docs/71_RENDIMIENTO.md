# Rendimiento — auditoría de la guía «31 mejoras» y paquetes aprobados
**Fecha:** 01-12-2026. **Base:** `main` = `7095c7b` (V1.3). Método de la guía: medir, diagnosticar, cambiar con aprobación y volver a medir.

## Método de medición
`node scripts/medir-rendimiento.cjs <URL> / /catalogo --veces=3 [--compartir=TOKEN]`. Perfil Moto G4, CPU 4× más lenta, red 1,6 Mbps / 150 ms, caché desactivada, sin iniciar sesión; se informa la mediana de 3. El panel con sesión no se mide con este script. Meta de la guía: LCP ≤ 2,5 s, CLS ≤ 0,1 (INP requiere datos reales).

## Línea base (antes del Paquete 1)
| Entorno | Ruta | FCP | LCP | CLS | Carga total | Peso | Peticiones (externas) |
|---|---|---|---|---|---|---|---|
| Producción (20 modelos) | `/` | 1,16 s | 2,71 s | 0 | 2,75 s | 334 KB | 13 (2) |
| Producción (20 modelos) | `/catalogo` | 1,26 s | 1,26 s | 0,001 | 8,80 s | 1.549 KB | 23 (13) |
| QA | `/` | 1,10 s | 2,20 s | 0 | 2,75 s | 334 KB | 14 (3) |
| QA | `/catalogo` | 0,96 s | 0,96 s | 0,001 | 2,41 s | 241 KB | 14 (4) |

Una medición aislada en frío del catálogo de producción dio FCP/LCP 4,5 s y 12,2 s de carga total: la primera visita tras inactividad es la más lenta.

## Diagnóstico (31 puntos)
- **Ya resueltos:** 04 búsqueda con espera (300 ms) · 05 paginación de pedidos en servidor · 06/09/27 CDN, Brotli y caché de estáticos (Vercel) · 16 peticiones en paralelo · 19 misma región (Supabase `us-east-1`, funciones `iad1`) · 24 columnas explícitas · 17 índices existentes (tablas < 300 filas).
- **No aplican hoy:** 07 colas · 10 Redis · 13 streaming de IA · 21 scripts de terceros (no hay) · 23 virtualización (listas paginadas) · 25 pool (API REST de Supabase) · 26 `memo` generalizado (sin evidencia) · 28 balanceo · 14 interfaz optimista en pagos.
- **Con impacto:** 15 fotos principales sin espera · 29 fuentes propias · 12 tiempo máximo de espera · 02 fotos optimizadas al subir · 20/01 catálogo en CDN con esqueleto · 03/08 saldo y entrega de pedidos en una llamada · 22 división del código del panel · 01 esqueletos · 30/31 medición con usuarios reales.

## Paquete 1 (aprobado 01-12-2026)
1. **Fotos (15):** las 4 primeras del catálogo y del portal cargan de inmediato y las 2 primeras con prioridad alta; el resto, al bajar. Ancho y alto declarados.
2. **Fuentes (29):** `next/font` con DM Sans y Manrope variables (un archivo por familia para 400–900), servidas desde el dominio con fuente de respaldo de métricas ajustadas; se elimina el `@import` de Google (cadena página → CSS → Google → archivo).
3. **Tiempo máximo (12):** todas las consultas del servidor se cortan a los 8 s. En el flujo del cliente, una falla temporal muestra «EVALIA no responde, tu enlace sigue activo» en lugar de «enlace no válido»; un pedido con tiempo agotado se puede reintentar sin duplicarse (mismo identificador).
4. **Medición versionada:** script y esta línea base.

### Resultado del Paquete 1 en producción (`3c9eaa4`, mediana de 3)
| Ruta | Métrica | Antes | Después |
|---|---|---|---|
| `/` | FCP | 1,16 s | 1,01 s |
| `/` | LCP | 2,71 s | 2,81 s (sin mejora) |
| `/` | Peticiones externas | 2 | 0 |
| `/catalogo` | FCP | 1,26 s | 1,16 s |
| `/catalogo` | CLS | 0,001 | 0 |
| `/catalogo` | Peticiones externas | 13 | 10 |
| `/catalogo` | Carga total · peso | 8,8 s · 1.549 KB | 8,8 s · 1.549 KB |

Hallazgo: el LCP del inicio es el título del formulario, que solo aparece cuando termina de cargar y ejecutarse el JavaScript del panel (el HTML inicial muestra «Verificando acceso administrativo…»). Se corrige con la división de código (Paquete 4). El peso del catálogo son las fotos (Paquete 2).

## Paquete 2 (aprobado 01-12-2026): fotos livianas
- **Al subir:** el navegador redimensiona la foto (lado mayor ≤ 1600 px, WebP 0,82) si resulta más liviana, y crea una miniatura (≤ 600 px, WebP 0,78) en `thumbs/<nombre>.webp`. La miniatura no bloquea el registro si falla.
- **Uso:** catálogo público, portal del cliente y tarjetas del panel usan la miniatura; la vista ampliada y la edición usan la foto completa. Sin miniatura se usa la original.
- **Fotos anteriores:** botón «Optimizar fotos para clientes» en Productos (administradores) que crea las miniaturas faltantes desde la foto completa.
- **Limpieza:** al eliminar una foto archivada o reemplazada se elimina también su miniatura.
- Sin cambios de base de datos: la ruta de la miniatura se deriva de la ruta de la foto y las políticas de Storage existentes ya permiten la subida y lectura.
- Prueba en navegador real: foto de cámara 4000×3000 (1.635 KB) → 1600×1200 WebP (238 KB) y miniatura 600×450 (28 KB).
