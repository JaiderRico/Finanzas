package com.jaider.finanzas

/** Cuánto suma o resta un movimiento a la plata que tienes. Sin Android para probarlo con JUnit. */
object Saldo {
    private val DICE_CREDITO = Regex("tarjeta (de )?credito|\\bt\\.? ?cred|\\bcredito\\b.{0,15}(\\*|•)")
    private val DICE_DEBITO = Regex("debito|\\bt\\.? ?deb")
    private val SALIDA = Regex("enviaste|transferiste|transferencia (enviada|exitosa|realizada)|envio exitoso|enviamos tu|envio (de plata )?(por .{0,20})?(fue )?exitoso")
    private val NO_PASO = Regex("rechazad|declinad|fallid|no se realizo|no aprobad")

    val CUENTAS = listOf("nu", "nequi", "bancolombia", "efectivo")

    /** De qué cuenta es un movimiento, según quién avisó ([avisos]: paquete y texto). */
    fun cuenta(avisos: List<Pair<String, String>>, tipo: String): String {
        val bancos = avisos.mapNotNull { (paquete, _) ->
            when {
                paquete == Clasificador.PAQUETE_NEQUI -> "nequi"
                paquete == Clasificador.PAQUETE_BANCOLOMBIA -> "bancolombia"
                paquete.startsWith("com.nu.") -> "nu"
                else -> null
            }
        }
        // Un pago de tarjeta sale del otro banco, no de Nu, si ese también avisó.
        if (tipo == Clasificador.PAGO_TARJETA) bancos.firstOrNull { it != "nu" }?.let { return it }
        bancos.firstOrNull()?.let { return it }
        val wallet = avisos.firstOrNull { it.first == Clasificador.PAQUETE_WALLET } ?: return "efectivo"
        val t = Clasificador.normalizar(wallet.second)
        return CUENTAS.firstOrNull { it != "efectivo" && t.contains(Regex("\\b$it\\b")) } ?: "nu"
    }

    /** Plata movida entre tus cuentas (avisos ya emparejados): resta en la que sale y suma en la que entra. */
    fun efectoEntrePropias(monto: Long, texto: String): Long =
        if (SALIDA.containsMatchIn(Clasificador.normalizar(texto))) -monto else monto

    private val DIGITOS = Regex("(?:\\*+|•+|\\bx{2,}|terminada en )\\s*(\\d{4})(?!\\d)")

    /** Los "últimos 4 números" que aparecen en un aviso. */
    fun digitos(texto: String): List<String> =
        DIGITOS.findAll(Clasificador.normalizar(texto)).map { it.groupValues[1] }.distinct().toList()

    /** Lo que respondiste sobre unos 4 números. [cuenta] puede ser "otra". */
    data class Tarjeta(val numero: String, val cuenta: String, val credito: Boolean)

    fun leerTarjetas(s: String?): List<Tarjeta> = (s ?: "").lines().mapNotNull {
        val p = it.split('=', ':')
        if (p.size == 3) Tarjeta(p[0], p[1], p[2] == "credito") else null
    }

    fun escribirTarjetas(lista: List<Tarjeta>): String =
        lista.joinToString("\n") { "${it.numero}=${it.cuenta}:${if (it.credito) "credito" else "debito"}" }

    /** [texto] junta el aviso y sus repetidos. [tarjetas]: últimos 4 dígitos de tus tarjetas de crédito. */
    fun esCredito(texto: String, tarjetas: List<String>): Boolean {
        val t = Clasificador.normalizar(texto)
        if (DICE_DEBITO.containsMatchIn(t)) return false
        return DICE_CREDITO.containsMatchIn(t) ||
            tarjetas.any { Regex("(\\*|•|terminada en )\\s*${Regex.escape(it)}(?!\\d)").containsMatchIn(t) }
    }

    /** La deuda sube con las compras a crédito y baja con los pagos de la tarjeta y las devoluciones. */
    fun efectoDeuda(tipo: String, monto: Long, credito: Boolean): Long = when {
        (tipo == Clasificador.COMPRA || tipo == Clasificador.PRESTAMO) && credito -> monto
        tipo == Clasificador.PAGO_TARJETA -> -monto
        tipo == Clasificador.DEVOLUCION && credito -> -monto
        else -> 0
    }

    /** Impuesto 4x1000 (GMF): 4 pesos por cada 1.000 que salen de la cuenta, al peso más cercano. */
    fun cuatroPorMil(salida: Long): Long = if (salida <= 0) 0 else (salida * 4 + 500) / 1000

    /**
     * Lo que de verdad cambia una cuenta con un [efecto]. Si es Nu y el cobro está activo, a cada
     * salida se le suma el 4x1000 que el banco descuenta aparte sin avisar.
     */
    fun efectoConImpuesto(cuenta: String, efecto: Long, cobraCuatroPorMil: Boolean): Long =
        if (cobraCuatroPorMil && cuenta == "nu" && efecto < 0) efecto - cuatroPorMil(-efecto) else efecto

    fun efecto(tipo: String, monto: Long, texto: String, credito: Boolean): Long {
        return when (tipo) {
            Clasificador.INGRESO -> monto
            Clasificador.COMPRA -> if (credito) 0 else -monto
            Clasificador.PAGO_TARJETA -> -monto
            Clasificador.PRESTAMO -> if (credito) 0 else -monto
            Clasificador.COBRO_PRESTAMO -> monto
            Clasificador.DEVOLUCION -> if (credito) 0 else monto
            Clasificador.OTRO -> {
                val t = Clasificador.normalizar(texto)
                if (SALIDA.containsMatchIn(t) && !NO_PASO.containsMatchIn(t)) -monto else 0
            }
            else -> 0
        }
    }
}
