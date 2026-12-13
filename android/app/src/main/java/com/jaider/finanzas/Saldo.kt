package com.jaider.finanzas

/** Cuánto suma o resta un movimiento a la plata que tienes. Sin Android para probarlo con JUnit. */
object Saldo {
    private val DICE_CREDITO = Regex("tarjeta (de )?credito|\\bt\\.? ?cred|\\bcredito\\b.{0,15}(\\*|•)")
    private val DICE_DEBITO = Regex("debito|\\bt\\.? ?deb")
    private val SALIDA = Regex("enviaste|transferiste|transferencia (enviada|exitosa|realizada)|envio exitoso|enviamos tu")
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

    /** [texto] junta el aviso y sus repetidos. [tarjetas]: últimos 4 dígitos de tus tarjetas de crédito. */
    fun esCredito(texto: String, tarjetas: List<String>): Boolean {
        val t = Clasificador.normalizar(texto)
        if (DICE_DEBITO.containsMatchIn(t)) return false
        return DICE_CREDITO.containsMatchIn(t) ||
            tarjetas.any { Regex("(\\*|•|terminada en )\\s*${Regex.escape(it)}(?!\\d)").containsMatchIn(t) }
    }

    /** La deuda sube con las compras a crédito y baja con los pagos de la tarjeta. */
    fun efectoDeuda(tipo: String, monto: Long, credito: Boolean): Long = when {
        tipo == Clasificador.COMPRA && credito -> monto
        tipo == Clasificador.PAGO_TARJETA -> -monto
        else -> 0
    }

    fun efecto(tipo: String, monto: Long, texto: String, credito: Boolean): Long {
        return when (tipo) {
            Clasificador.INGRESO -> monto
            Clasificador.COMPRA -> if (credito) 0 else -monto
            Clasificador.PAGO_TARJETA -> -monto
            Clasificador.OTRO -> {
                val t = Clasificador.normalizar(texto)
                if (SALIDA.containsMatchIn(t) && !NO_PASO.containsMatchIn(t)) -monto else 0
            }
            else -> 0
        }
    }
}
