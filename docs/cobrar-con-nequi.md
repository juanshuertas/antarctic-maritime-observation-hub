# Cobrar con Nequi o tarjeta

Consultado el 28 de diciembre de 2026 en las páginas de Nequi y Wompi. Las tarifas cambian: míralas otra vez antes de abrir. Nadie ha creado una cuenta ni un enlace todavía.

## Lo más corto: Nequi Negocios

Un enlace de pago recibe Nequi, Bancolombia, PSE y tarjetas Visa, Mastercard y American Express. Los cobros con tarjeta los procesa Wompi.

1. Tener una cuenta Nequi. Desde su ícono «Nequi Negocios» se hace el registro. Es gratis.
2. Descargar la app Nequi Negocios y entrar con el celular y la clave de Nequi.
3. En el inicio, tocar «Link de pago» y crear uno nuevo.
4. Poner nombre y descripción. Fijar el monto o dejar que lo ponga quien paga.
5. Si declaras IVA o impoconsumo, agregarlo. Es solo informativo: súmalo tú al precio.
6. Opcional: pedir datos de envío, fecha de cierre, un solo uso y hasta dos preguntas, como la talla.
7. Generar y copiar el enlace.

## Cuánto cuesta

| Quien paga usa | Comisión |
| --- | --- |
| Nequi o Bancolombia | 1,5 % + IVA |
| Tarjeta Visa, Mastercard o American Express | 1,99 % + IVA |
| Otro banco por PSE | 2,69 % + IVA |

- Sin mensualidad ni ventas mínimas.
- Con tarjeta se descuenta además 1,5 % de retención en la fuente. Es un anticipo del impuesto de renta.
- Cada pago va de $1.500 a $2.500.000. El tope diario es de $10.000.000, sumando tarjetas y enlaces.
- La plata llega a Nequi en máximo dos días hábiles.
- Nequi anuncia devolución de comisiones los primeros 60 días a quien se registre por primera vez entre el 21 de agosto y el 31 de diciembre de 2026, hasta $524.000 al mes. Lee las condiciones allá.

Cuenta de ejemplo, una camiseta de $110.000 con tarjeta: comisión $2.189, IVA de la comisión $416 y retención $1.650. Llegan cerca de $105.745.

Joyas y reloj pueden pasar de $2.500.000 por pago. Para esos hace falta otra vía, por ejemplo abonos o una cuenta de Wompi.

## La otra opción: Wompi directo

Para una tienda con más ventas. En el panel: «Links de pago», luego «Crear link de pago», llenar los datos y agregar impuestos si aplican. El plan Avanzado cobra 2,65 % + $700 + IVA por transacción.

## Cómo se prende en la tienda

1. Pegar el enlace en `PAY_URL`, en `apps/web/src/lib/shop.ts`. Con un solo enlace para todo, debe ser de monto abierto.
2. Mejor: un enlace por pieza, en su campo `buy`, con el precio fijo y el nombre del fabricante.
3. Compilar. El botón «Pagar con Nequi o tarjeta» aparece solo. Mientras no haya enlace, dice «Avísame».

Antes de prenderlo hace falta: fabricante, inventario, costo de envío, política de cambios y retracto, y consultar con un contador cómo facturar.

## Fuentes

- [Links de pago en Nequi Negocios](https://ayuda.nequi.com.co/hc/es/articles/38968897164941--C%C3%B3mo-usar-los-links-de-pagos-de-la-app-Nequi-Negocios)
- [Tarifas de Nequi Negocios](https://ayuda.nequi.com.co/hc/es/articles/38968957037069-Tarifas-de-la-app-Nequi-Negocios)
- [App Nequi Negocios](https://www.nequi.com.co/negocios/app-negocios)
- [Planes de Wompi](https://soporte.wompi.co/hc/es-419/articles/360020957133--Cu%C3%A1les-son-los-planes-y-tarifas-que-maneja-la-plataforma-Wompi)
- [Crear un enlace en Wompi](https://soporte.wompi.co/hc/es-419/articles/1500009287361--C%C3%B3mo-puedo-generar-un-link-abierto-o-cerrado-con-impuestos-desde-mi-cuenta-de-Wompi)
