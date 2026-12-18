## Finanzas 1.17.0 — El 4x1000 de Nu ya cuenta

- **La plata de Nu ahora cuadra con el banco.** Nu descuenta el 4x1000 (4 pesos por cada 1.000) de cada compra, envío y pago de la tarjeta que sale de tu cuenta, y no avisa. Antes la app no lo veía y mostraba unos pesos de más. Ahora lo resta solo en las salidas de Nu, desde el último saldo que pusiste con Ajustar.
- **Interruptor en Ajustes → Impuesto 4x1000.** Viene activo. Si algún día Nu deja de cobrarlo (por ejemplo, si pasas la exención a esa cuenta), lo apagas ahí.
- Solo cuenta para Nu. Nequi, Bancolombia y efectivo siguen igual.
- Los pasajes de la cívica no se restan del saldo: solo se apartan en los gastos fijos y en la quincena. Cuando recargues, la recarga es un gasto real y ahí sí baja el saldo.
- Si después de actualizar quedan unos pesos de diferencia con el banco (centavos y rendimientos de Nu), toca Ajustar y escribe lo que dice Nu.

### Para Claude (estado por Drive)
El estado trae ahora `cuatroPorMil` (true si la app está restando el 4x1000 de Nu). Los `saldos` ya lo incluyen.

### Cómo aplicarlo
Actualiza desde el aviso morado y abre la app. No hay que hacer nada en Termux.
