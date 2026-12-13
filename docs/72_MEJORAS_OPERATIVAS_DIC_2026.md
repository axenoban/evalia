# Mejoras operativas (13-12-2026)

Decisiones del propietario y cómo quedaron implementadas.

| Pedido | Implementación |
| --- | --- |
| El Resumen no muestra modelos agotados | El carrusel usa `hasAvailableStock` (prendas libres > 0). Los agotados siguen en Productos. Si todos están agotados, un mensaje lo explica. |
| Stock nuevo = modelo nuevo | `get_model_stock` devuelve `restocked_at`: último ingreso de prendas (`add`, `set_available` que sube, `set_total` heredado; «Corregir error de carga» no cuenta). Un modelo es «Nuevo» si se registró o recibió prendas en los **últimos 3 días**. La etiqueta dice «Stock nuevo» cuando es una reposición. |
| Recientes en Nuevo pedido | El selector ordena nuevos primero y agrega el filtro «★ Nuevos (n)». |
| Cliente nuevo fácil en móvil | El botón «＋ Cliente nuevo» va arriba del buscador. El buscador ofrece «Registrar "texto" como cliente nuevo»: un número va a WhatsApp y un texto va al nombre. La ficha abre con el cursor en el primer campo vacío. |
| Preparación separada por talla | Columna `orders.prepared_groups` (jsonb). RPC `set_evalia_order_group_prepared(order, grupo, preparado, versión)`, que pueden usar administradores **y vendedores**. Grupos: `M`; `XL` = XL, 2XL y XXL; cualquier otra talla es su propio grupo. `prepared_at` se completa solo cuando todos los grupos del pedido están preparados, así que alertas, portal del cliente y filtros no cambian. Editar el pedido reinicia todas las tallas. El historial (`order_preparation_events.size_group`) guarda cada talla. |
| Avisos de agotados | `get_evalia_alerts` solo nombra los modelos que se agotaron en las **últimas 24 horas**, según `moved_at` (último movimiento de inventario, pedido o reserva). |
| Nombres de variantes | El formulario tiene «Modelo base» (botones con los más usados) y «Detalle que lo distingue». Se guarda como «Clásico · moño dorado». La talla al final del nombre se quita, porque es un campo aparte. Si el nombre ya existe en esa talla, se muestran los detalles ya usados y un atajo «llegada <fecha>». Al editar sin tocar el nombre, se conserva tal cual. |

- Migración: `supabase/migrations/20261213120000_stock_nuevo_preparacion_tallas.sql`.
- Pruebas: `supabase/tests/104_stock_nuevo_preparacion_tallas.sql` y `tests/mejoras-operativas.test.mjs`.
- Inventario SECURITY DEFINER: 59.
