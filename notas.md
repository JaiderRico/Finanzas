## Finanzas 1.19.0 — Marca tu quincena y mira cuánto puedes gastar por día

- **Marca de cuál quincena es un ingreso.** Toca el ingreso en Movimientos y elige «Quincena del 15» o «Quincena del 30», con su mes. También sale al Anotar un ingreso a mano.
- **La app te pregunta.** Cuando entra un ingreso que parece tu pago, en Inicio sale «¿Este ingreso es tu quincena?» y respondes con un toque.
- **Si te pagan antes, la cuenta cambia ese día.** Por ejemplo, si la del 30 llega el 23, desde el 23 ya estás en esa quincena y el promedio va hasta el 15 siguiente. Si llega tarde, cuenta en la que le toca.
- **Promedio por día.** En Inicio ves cuánto puedes gastar en promedio cada día, cuántos días faltan y cuándo es la próxima quincena. También sale en Análisis → Por quincena.
- El promedio sale de lo que tienes en cuentas menos los fijos sin pagar, los pasajes, los pendientes, el abono a la tarjeta y lo que no quieras tocar.

### Para Claude (Drive)
Cada ingreso del estado trae `quincena` («2025-01-15», «2025-01-30», «no» o vacío). La orden `movimiento` con `clase` «ingreso» acepta ese mismo campo `quincena`. Solo funciona desde la 1.19.0.

### Cómo aplicarlo
Actualiza desde el aviso que sale en la app, o instala este APK encima. Tus datos se conservan. No hay que hacer nada en Termux ni activar permisos.
