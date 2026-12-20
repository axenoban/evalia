# Producción real y resumen de feria

La producción se registra por corte y talla en Finanzas → Cortes al terminar la carga de stock. Una declaración suma los modelos fabricados de la talla. El margen inicial es el total menos lo publicado. Se descuenta lo que el sistema ya incorporó por otros movimientos. La operación de margen no aumenta el catálogo.

El propietario registra cantidad, fecha e importe total de la venta fuera del stock. Antes del cierre puede anular con motivo. El cierre diario incluye estas ventas en la misma recaudación de feria. No repetirlas en el conteo. Las cantidades se atribuyen a la talla sin inventar un modelo.

Mes y socios distingue pedidos confirmados por fecha, conteo a precio de lista y ventas adicionales a su importe. Desde el 20-12-2026 esa tarjeta ya no proyecta un saldo con toda la producción del periodo: muestra lo vendido por día, lo pendiente de cobro y la producción como dato. Desde el 20-12-2026 (documento 83) la producción declarada ya no limita el reparto: se resta solo el costo de lo vendido y lo que queda en stock sigue siendo capital. La reserva manual continúa protegiendo caja. Los pagos pendientes no se marcan como recibidos.

Validación con supabase test db, pruebas 090 y 111, Node y compilación Next. En QA verificar duplicados, anulación, cierre de feria y que el stock comercial y los pedidos no cambien. Conservar respaldos de las tablas privadas, funciones y permisos antes de migrar.
