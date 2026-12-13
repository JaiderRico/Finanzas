package com.jaider.finanzas

import java.text.Normalizer

/** Clasificación de un aviso bancario. Sin dependencias de Android para poder probarlo con JUnit. */
object Clasificador {
    const val COMPRA = "compra"
    const val TRANSFERENCIA_PROPIA = "transferencia_propia"
    const val INGRESO = "ingreso"
    const val PAGO_TARJETA = "pago_tarjeta"
    const val OTRO = "otro"
    val TIPOS = listOf(COMPRA, TRANSFERENCIA_PROPIA, INGRESO, PAGO_TARJETA, OTRO)

    const val PAQUETE_WALLET = "com.google.android.apps.walletnfcrel"

    data class Resultado(
        val tipo: String,
        val monto: Long?,
        val comercio: String?,
        val revisar: Boolean,
        val motivo: String
    )

    fun paquetePermitido(paquete: String): Boolean =
        paquete == PAQUETE_WALLET || paquete.startsWith("com.nu.")

    fun normalizar(texto: String): String =
        Normalizer.normalize(texto.replace(' ', ' ').replace(' ', ' '), Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")
            .lowercase()
            .replace(Regex("\\s+"), " ")
            .trim()

    private val MONTO = Regex(
        "(?:\\$|\\bCOP\\b)\\s*(\\d[\\d.,]*)|(\\d[\\d.,]*)\\s*(?:COP|pesos)\\b",
        RegexOption.IGNORE_CASE
    )

    /** Primer valor en pesos que aparece en el texto. Acepta 25.000, 25,000.00 y 1.234.567,89. */
    fun extraerMonto(texto: String): Long? {
        val m = MONTO.find(texto.replace(' ', ' ').replace(' ', ' ')) ?: return null
        val crudo = m.groupValues[1].ifEmpty { m.groupValues[2] }.trimEnd('.', ',')
        val grupos = crudo.split('.', ',')
        if (grupos.size == 1) return crudo.toLongOrNull()
        val mezcla = crudo.contains('.') && crudo.contains(',')
        // Con los dos separadores el último es el decimal; con uno solo, es decimal si no agrupa de a 3.
        val tieneDecimales = mezcla || grupos.last().length != 3
        val entero = (if (tieneDecimales) grupos.dropLast(1) else grupos).joinToString("").toLongOrNull() ?: return null
        val sube = tieneDecimales && grupos.last().isNotEmpty() && grupos.last()[0] >= '5'
        return if (sube) entero + 1 else entero
    }

    private val RECHAZADA = Regex("rechazad|declinad|no (fue|pudo ser|se pudo) |no aprobad|fallid|no se realizo|fondos insuficientes|sin saldo")
    private val DEVOLUCION = Regex("reversa|reversamos|reembols|devolucion|devolvimos|anulad|anulamos")
    private val COMPRA_CLARA = Regex("compra aprobada|compraste|tu compra (en|por|de)|compra (en|por) |pagaste en ")
    private val PAGO_TC = Regex(
        "pago (de|a) (tu |la )?tarjeta|pagaste (tu|la) tarjeta|abono (a|de|en) (tu |la )?tarjeta|" +
            "abonaste .{0,30}tarjeta|recibimos (tu|el) pago|(pagaste|abonaste) (\\$|cop) ?[\\d.,]+ (a|de) (tu|la) tarjeta|" +
            "tu pago .{0,30}(a|de) (tu |la )?tarjeta|tarjeta .{0,30}(recibio|recibimos) .{0,20}pago"
    )
    private val RECORDATORIO_O_PROMO = Regex(
        "\\bvence|vencimiento|fecha limite|recuerda|tienes hasta|pago minimo|extracto|estado de cuenta|" +
            "te prestamos|preaprobad|pre-aprobad|aprovecha|\\boferta|\\bgana\\b|descubre|solicita|aumenta.{0,10}cupo|nuevo cupo"
    )
    private val MOVIMIENTO_ENTRE_PROPIAS = Regex("cajita|entre tus cuentas|a tu otra cuenta|desde tu otra cuenta")
    private val PALABRA_TRANSFERENCIA = Regex("transfer|enviaste|enviaron|recibiste|envio|llego|consigna|recarga|recargaste|\\bpse\\b|bre-b|llave")
    private val PALABRA_COMPRA = Regex("\\bcompra|compraste|pagaste|pago (aprobado|exitoso|realizado)|transaccion aprobada")
    private val INGRESO_SEGURO = Regex("rendimientos|nomina")
    private val ENTRADA = Regex("recibiste|recibio una transferencia|te (enviaron|envio|transfirieron|transfirio|llego|llegaron|consignaron|pagaron)|llego (tu )?(plata|transferencia|dinero)|consignacion|abono a tu cuenta")
    private val SALIDA = Regex("enviaste|transferiste|transferencia (enviada|exitosa|realizada)|envio exitoso|enviamos tu")

    private fun esCuentaPropia(t: String, cuentas: List<String>): Boolean = cuentas.any { c ->
        val n = normalizar(c)
        // Exige "de/a/desde X" para no confundir un saludo ("Juan, recibiste...") con la contraparte.
        n.length >= 3 && Regex("\\b(de|a|desde|hacia|en|para)\\s+(tu\\s+)?(cuenta\\s+)?(de\\s+)?${Regex.escape(n)}\\b").containsMatchIn(t)
    }

    fun clasificar(paquete: String, titulo: String, texto: String, cuentasPropias: List<String> = emptyList()): Resultado {
        val original = listOf(titulo, texto).filter { it.isNotBlank() }.joinToString(". ")
        val t = normalizar(original)
        val monto = extraerMonto(original)
        fun r(tipo: String, revisar: Boolean, motivo: String) =
            Resultado(tipo, monto, if (tipo == COMPRA) extraerComercio(paquete, titulo, texto) else null, revisar, motivo)

        if (RECHAZADA.containsMatchIn(t)) return r(OTRO, false, "Transacción rechazada")
        if (monto == null) {
            val importante = COMPRA_CLARA.containsMatchIn(t) || PAGO_TC.containsMatchIn(t)
            return r(OTRO, importante, if (importante) "No encontré el valor" else "Aviso sin valor")
        }
        if (DEVOLUCION.containsMatchIn(t)) return r(OTRO, true, "Parece una devolución")
        val clara = COMPRA_CLARA.containsMatchIn(t)
        // "Paga tu tarjeta antes del..." es un recordatorio, no un pago.
        val recordatorio = !clara && RECORDATORIO_O_PROMO.containsMatchIn(t) && !t.contains("recibimos")
        if (recordatorio) return r(OTRO, false, "Recordatorio o publicidad")
        if (PAGO_TC.containsMatchIn(t)) return r(PAGO_TARJETA, false, "Pago de tarjeta")
        if (MOVIMIENTO_ENTRE_PROPIAS.containsMatchIn(t)) return r(TRANSFERENCIA_PROPIA, false, "Movimiento entre tus cuentas")
        if (PALABRA_TRANSFERENCIA.containsMatchIn(t) && esCuentaPropia(t, cuentasPropias))
            return r(TRANSFERENCIA_PROPIA, false, "Coincide con una cuenta tuya")
        if (clara) return r(COMPRA, false, "Compra")
        if (INGRESO_SEGURO.containsMatchIn(t)) return r(INGRESO, false, "Ingreso")
        if (ENTRADA.containsMatchIn(t)) {
            val duda = cuentasPropias.isEmpty()
            return r(INGRESO, duda, if (duda) "¿Viene de otra cuenta tuya?" else "Ingreso")
        }
        if (SALIDA.containsMatchIn(t)) return r(OTRO, true, "Envío de plata: ¿compra, cuenta tuya u otro?")
        if (PALABRA_COMPRA.containsMatchIn(t)) return r(COMPRA, false, "Compra")
        if (paquete == PAQUETE_WALLET) return r(COMPRA, false, "Pago con Billetera")
        return r(OTRO, true, "No reconocí este aviso")
    }

    fun extraerComercio(paquete: String, titulo: String, texto: String): String? {
        val tituloLimpio = titulo.trim()
        val nt = normalizar(tituloLimpio)
        if (paquete == PAQUETE_WALLET && tituloLimpio.isNotEmpty() && extraerMonto(tituloLimpio) == null &&
            !Regex("google|wallet|billetera|compra|pago|transaccion").containsMatchIn(nt)
        ) return tituloLimpio.take(60)
        val en = Regex("\\ben\\s+(?!tu\\b|la tarjeta|\\d+ cuota|cuotas)(.+?)(?=\\s+(?:por|con|fue|ha sido)\\b|[,!\\n]|\\.\\s|\\.$|$)", RegexOption.IGNORE_CASE)
        for (fuente in listOf(texto, titulo)) {
            val c = en.find(fuente)?.groupValues?.get(1)?.trim()
            if (!c.isNullOrEmpty()) return c.take(60)
        }
        return null
    }
}
