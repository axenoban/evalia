# Reparto del mes entre Evalia y los socios · 20 de diciembre de 2026

Reemplaza las reglas de sueldo de los documentos 81 y 82. Complementa el documento 80. **Todas las cifras de este documento son sintéticas.** Las cifras reales del propietario no se guardan en este repositorio público.

## 1. Lo que pidió el propietario

> «Los pagos se hacen completos, no parciales. Se registró todos los pagos que se hicieron. Significa que en el siguiente corte no habrá los pagos que se hacen una vez al mes.»

> «De la venta total se debe descontar los costos de producción de lo que se vendió. Luego descontar los pagos realizados si corresponden a Evalia o es compartido con los socios. Si es compartido se le resta de su sueldo automáticamente. Luego de eso calcular el porcentaje que debería quedar como ganancia para Evalia y socios.»

> Meta de reserva: «no deberían ser 2 meses de alquiler de tienda. Se paga una vez al mes y ya.» Incluye la cuota bancaria.

## 2. Criterios de los pagos mensuales (verificados)

| Criterio | Cómo lo cumple el sistema |
|---|---|
| Pago completo, una sola vez | Cada pago cuenta entero en el mes de su **fecha de pago**. No se prorratea por días ni por cortes. |
| Sin pagos repetidos | Un pago por servicio y mes de servicio, y una cuota bancaria por mes. Un segundo intento se rechaza. |
| Los cortes no cargan gastos | Los cortes miden venta y costo de producción. Los pagos solo entran en el resultado del mes. |
| Compras de producción | No se restan como gasto. Su costo entra por la ficha por talla, a medida que se vende cada prenda. |
| Cuota bancaria | No es gasto operativo, pero sí es dinero que sale. Se resta completa antes de repartir. |

Consecuencia: si los pagos fijos del mes ya se hicieron, los cortes siguientes del mismo mes no vuelven a cargarlos.

## 3. Cascada del reparto

```
  Ventas cobradas de Evalia            pedidos cobrados + ferias con cierre del día
− Costo de lo vendido                  proporcional a lo cobrado (ficha por talla)
= Ganancia bruta
− Pagos de Evalia                      alquiler de tienda y gastos 100 %; compartidos 50 %
− Cuota bancaria
− Faltante del mes anterior
= Ganancia a repartir
  Socios 40 % (20 % cada uno)          50 % (25 % cada uno) desde el mes siguiente a completar la reserva
  Evalia 60 %                          reserva y capital de trabajo
```

Por socio: `20 % de la ganancia − su 25 % de los compartidos − anticipos ± pendiente o deuda del mes anterior = le corresponde`.

### Ejemplo sintético

| Concepto | Bs |
|---|---:|
| Ventas cobradas | 10.000 |
| − Costo de lo vendido | − 7.000 |
| = Ganancia bruta | 3.000 |
| − Pagos de Evalia (tienda 400 + 50 % de servicios de 400) | − 600 |
| − Cuota bancaria | − 1.000 |
| = Ganancia a repartir | **1.400** |
| Socios 40 % | 560 (280 cada uno) |
| Evalia 60 % | 840 |
| Cada socio: 280 − 100 (25 % de servicios) − 0 de anticipos | **180** |

Meta de reserva del ejemplo: tienda 400 + 50 % de servicios 200 + cuota 1.000 = **1.600 Bs**.

## 4. Razonamiento financiero de los porcentajes

1. **El margen es delgado y variable.** Con un precio de 100 y un costo de 70, quedan 30 de cada 100 vendidos. Los pagos fijos (tienda, servicios y cuota) llegan cada mes, se venda poco o mucho.
2. **Un sueldo fijo primero deja a Evalia sin nada en los meses normales.** Con la regla anterior (hasta 3.500 Bs por socio antes del porcentaje), el ejemplo daba 700 a cada socio y 0 a Evalia. Se repartía todo, sin reserva y sin dinero para crecer.
3. **El tope por producción fabricada restaba también lo que sigue en stock.** Esas prendas no son pérdida: siguen siendo capital de Evalia. Por eso el pago podía quedar en 0 aunque lo vendido sí diera ganancia. Ahora se resta solo el costo de lo vendido. El capital se protege con el dinero libre de reservas que se declara al pagar o al cerrar.
4. **El 20 % de cada socio es su pago del mes.** Sueldo y utilidad van a las mismas dos personas. Separarlos solo cambiaba el orden y hacía el cálculo más difícil de seguir.
5. **Evalia retiene 60 % al principio** para llegar a una reserva de un mes de pagos fijos. Con esa reserva, un mes flojo no obliga a usar el dinero de producción. Desde el mes siguiente a cumplir la meta, el reparto pasa a 50/50 (regla aprobada el 19-12-2026).
6. **El faltante se recupera primero.** Si en un mes la ganancia no cubre los pagos y la cuota, la diferencia se descuenta antes del reparto siguiente. Así no se reparte dinero que en realidad salió del capital.

## 5. Meta de reserva: un mes de pagos fijos

- Para cada tipo de pago fijo (alquiler de tienda, alquiler de vivienda, agua, luz, internet y cuota bancaria) se toma el **último pago**, una sola vez, en la parte de Evalia: los compartidos al 50 %.
- Solo cuentan pagos de los últimos tres meses: un servicio que ya no se paga deja de contar.
- Los gastos operativos variables y las compras de producción no entran en la meta.
- Antes, la meta era «2 meses de gastos × 30 ÷ días del periodo». En un periodo corto inflaba la meta y además duplicaba los pagos que se hacen una vez al mes.

## 6. Pago al cerrar y anticipos

- **Anticipos:** solo el propietario los registra. No pueden superar lo que le corresponde al socio hasta hoy ni el dinero libre de reservas.
- **Cierre:** a cada socio se le paga lo que le corresponde, hasta el dinero disponible menos la reserva. Si no alcanza, se paga en proporción y el resto **queda pendiente** para el mes siguiente (regla del documento 80). Si un socio recibió más de lo que le correspondía, la diferencia se descuenta el mes siguiente.
- **Feria sin cierre del día:** su margen no se reparte hasta guardar el cierre del día. Igual que antes, el mes se puede cerrar sin él, pero ahora la pantalla avisa que ese margen quedaría fuera del reparto.

## 7. Cambios técnicos

Migración `20261220120000_reparto_socios.sql`:

- `evalia_security.reserve_goal(date)`: nueva función, sin acceso directo para la aplicación. Devuelve la meta y su detalle.
- `evalia_security.partner_plan`: cascada, 20 % por socio, `due_cents`, `loss_after_cents = máx(0, −a repartir)`, `keep_cents = a repartir − socios` y la meta nueva. Ya no usa sueldo fijo ni tope por producción.
- `evalia_security.settle_payroll`: paga `due_cents` con `partner_payout`; lo que no alcanza queda en `carry_after_cents`.
- `public.record_evalia_salary`: valida contra `due_cents`.
- `public.close_evalia_period` no cambia. No se alteran tablas ni datos.
- Interfaz: Finanzas → Mes y socios muestra la cascada, la parte de cada socio, lo que queda en Evalia, el detalle de la meta y el aviso de feria sin cierre. El cálculo en el navegador es `settlePreview` en `web/lib/finance-period.js`.

## 8. Validación

- pgTAP 109 (128 pruebas): meta de un mes, detalle de la meta, ventana de tres meses y pago al cierre con dinero suficiente, corto, en proporción y con deuda.
- pgTAP 110: cascada con compra de producción, cuota y vivienda compartida; anticipo idempotente; tope; reserva; anulación.
- pgTAP 111 sin cambios.
- Node `tests/corte-socios.test.mjs`: la vista previa coincide con el servidor y la migración tiene la forma esperada.
- Compilación Next y revisión a 360, 768 y 1280 px con datos sintéticos.

**Para revertir:** volver a aplicar `partner_plan` de `20261219230000`, `settle_payroll` y `record_evalia_salary` de `20261219220000`, y eliminar `reserve_goal`. Los cierres guardados conservan su copia del cálculo con el que se cerraron. Las definiciones anteriores también están en el respaldo `evalia_respaldo_20261220_v27` (tabla `funciones_anteriores`).

### 8.1 QA y CI

- QA (`evalia-qa`): migración `reparto_socios` aplicada. Antes de aplicarla, las funciones de Finanzas eran idénticas en QA y producción.
- PR #60 hacia `dev/evalia-core`, CI en verde en `8d891e4`: postgres (pgTAP), node, next, Compilar Next.js, Tests de dominio y dashboard y Vercel Preview Comments.

## 9. Producción (20-12-2026)

Aprobado por el propietario: «Si. Sube a producción».

**Supabase:**

- Respaldo `evalia_respaldo_20261220_v27`:
  - 56 tablas y 3.336 filas;
  - 142 objetos de almacenamiento;
  - 133 definiciones de funciones y 55 políticas anteriores;
  - historial de 48 migraciones.
- Ensayo con deshacer, con el texto exacto de la migración: el reparto calculado coincidió con el cálculo hecho a mano, y se comprobó que no quedó nada del ensayo.
- Migración aplicada: `reparto_socios`, texto exacto del archivo del repositorio (48 → 49 migraciones).
- Comprobaciones:
  - huella de las 8 funciones de Finanzas igual a QA;
  - 86 funciones `security definer`, ninguna ejecutable por `anon`;
  - `reserve_goal` y `settle_payroll` no son ejecutables por `authenticated`; `record_evalia_salary` solo por `authenticated`;
  - 0 cierres del mes y 0 anticipos guardados: el cambio no recalcula nada ya cerrado.
- Avisos de seguridad: los mismos de antes (tablas de respaldo con RLS sin políticas, funciones del panel para `authenticated` y protección de contraseñas filtradas).

**Web:**

- `8d891e4` publicado en `dev/evalia-core` y `main` por avance rápido; PR #60 queda como fusionado.
- Vercel `dpl_88DSWyqzAaC1WN2cfArrupvG4kWy`: READY.
- El dominio responde 200, el código publicado tiene los textos nuevos y ya no tiene los del sueldo anterior. Sin errores en ejecución.

## 10. Pendiente del propietario

- Guardar el «Cierre del día» de la feria (cubre desde el inicio del corte). Hasta guardarlo, el margen de esas prendas no entra en el reparto.
- Revisar en Finanzas → Mes y socios la cascada y el detalle de «Qué cuenta en la meta».
- Los pagos registrados antes del inicio del corte no entran en este mes.
