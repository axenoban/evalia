# Movimientos y remuneraciones · 19 de diciembre de 2026

Complementa el documento 80. Importes en centavos. Solo el propietario administra anticipos, anulaciones y cierre. Finanzas → Movimientos conserva el permiso gastos.

## Registro
- Compra o pago de producción para tela, brillo, costura, avíos y otros insumos. Sale dinero y la ficha por talla sigue determinando el costo. Una compra no actualiza la ficha.
- Gasto operativo para personal de ventas, transporte comercial, publicidad, mantenimiento y alquiler de tienda. Vivienda, agua, luz e internet pueden marcarse como compartidos: 50 % para Evalia y 25 % para cada socio (reparto fijo). El mes de servicio distingue facturas y la fecha de pago determina el periodo de caja.
- Una cuota bancaria por mes de pago. La cuota completa reduce la base de reparto. No se estima el interés ni se etiqueta el capital como gasto operativo.
- Para corregir un registro abierto, anular con motivo y volver a registrar. El historial conserva las anulaciones.

## Socios
**Reemplazado el 20-12-2026 por el documento 83** (cascada, 20 % por socio, sin sueldo fijo previo, meta de un mes de pagos fijos). Se conserva el texto original como historial.

El resultado operativo incluye la estimación de feria. Para anticipar y liquidar se elimina el margen sin cierre de día. Después de pérdida previa y cuota, corresponde a cada socio hasta la mitad disponible, con máximo individual de 3.500 Bs. Los anticipos y gastos personales compartidos reducen ese saldo. Solo se registran entregas reales, con caja y reserva informadas por el propietario. El sistema no ordena transferencias bancarias.

En el cierre se paga primero el saldo de sueldo, en proporción si falta caja. El sueldo que no se alcanzó a pagar no genera deuda para el mes siguiente. El exceso ya entregado o cubierto por Evalia se compensa como saldo personal. Se reparte solo al cierre el 40 % del menor entre excedente y efectivo libre restante, en mitades. Rige 50 % el mes siguiente si la reserva cubre la meta de dos meses. La reserva declarada debe proteger la reposición y obligaciones. La caja se informa manualmente después de los anticipos. Los recibos cerrados se conservan.

## Validación
Ejecutar npm run check, supabase test db y compilación web. Revisar en QA Movimientos, sugerencias, duplicados, acceso sin propietario, saldo por socio, historial, caja insuficiente y cierre. Las pruebas 090, 109 y 110 cubren permisos, cierre, clasificación y anticipos. Para revertir la aplicación y la BD se requieren procedimientos separados. Preservar todos los movimientos nuevos y sus clasificaciones antes de revertir funciones.
