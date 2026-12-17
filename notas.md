## Finanzas 1.16.0 — Tu plata, separada y clara

- **Plata en cuentas y tarjeta, aparte.** Arriba en Movimientos ves en verde la **plata en cuentas** (liquidez) y en azul lo que **debes en la tarjeta de crédito**, y cuánto te quedaría si la pagaras toda hoy.
- En **Gráficas**, la quincena ahora trae **tres bloques**:
  - **Plata en cuentas**: lo que tienes hoy en cada cuenta. Si el banco muestra unos pesos de diferencia no pasa nada; para cuadrar, toca Ajustar.
  - **Tarjeta de crédito**: lo que debes hoy, las compras que hiciste con la tarjeta y cada **abono a la tarjeta**, con su fecha. Los abonos **no cuentan como gasto**: la compra ya se contó el día que la hiciste.
  - **Gastos con débito y efectivo**: lo que salió de tus cuentas en compras.
- **Rubros que la app aprende.** Cuando un comercio sale sin rubro, la app te pregunta «¿Qué es…?» (Supermercado, Comida / domicilios, Transporte, Salud, Hogar, Ocio, Otros, o uno nuevo que escribas). Lo recuerda para siempre y lo aplica también a lo de antes. Los cambias en **Ajustes → Rubros que aprendí**, o al corregir un movimiento.
- Supermercado y Comida ya van separados: el mercado de la casa (D1, Ara, Éxito, Jumbo, Olímpica…) es **Supermercado**; restaurantes y domicilios son **Comida**.
- **Pasajes sin contar doble.** Cuando recargas la cívica, esa recarga se descuenta de los pasajes estimados de la quincena. Si recargaste más de lo estimado, cuenta lo real.
- **Gastos fijos más exactos.** Un fijo sale como pagado solo si pagaste más o menos lo planeado (10 % arriba o abajo). Si no, dice «Pagado distinto» con lo que pagaste.

### Para Claude (órdenes por Drive)
Nueva orden `rubro`: `{"tipo": "rubro", "comercio": "Nombre del comercio", "rubro": "Supermercado"}`. Guarda o cambia la regla de ese comercio. Envíala solo cuando el estado diga `version` 1.16.0 o más. El estado trae ahora `rubros` con las reglas aprendidas.

### Cómo aplicarlo
Actualiza desde el aviso morado y abre la app. No hay que hacer nada en Termux.
