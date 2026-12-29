package com.jaider.finanzas

import java.text.Normalizer

/** Clasificación de un aviso bancario. Sin dependencias de Android para poder probarlo con JUnit. */
object Clasificador {
    const val COMPRA = "compra"
    const val TRANSFERENCIA_PROPIA = "transferencia_propia"
    const val INGRESO = "ingreso"
    const val PAGO_TARJETA = "pago_tarjeta"
    const val OTRO = "otro"
    /** Te devolvieron una compra: baja lo que debes (crédito) o vuelve a la cuenta (débito). No es ingreso. */
    const val DEVOLUCION = "devolucion"
    /** Publicidad, recordatorios y avisos de la app del banco: no entró ni salió plata. */
    const val NOTIFICACION = "notificacion"
    /** Plata que prestaste: sale de la cuenta pero no es gasto. */
    const val PRESTAMO = "prestamo"
    /** Te pagaron un préstamo: vuelve a la cuenta pero no es ingreso. */
    const val COBRO_PRESTAMO = "cobro_prestamo"
    val TIPOS = listOf(COMPRA, TRANSFERENCIA_PROPIA, INGRESO, PAGO_TARJETA, DEVOLUCION, PRESTAMO, COBRO_PRESTAMO, NOTIFICACION, OTRO)

    const val PAQUETE_WALLET = "com.google.android.apps.walletnfcrel"

    data class Resultado(
        val tipo: String,
        val monto: Long?,
        val comercio: String?,
        val revisar: Boolean,
        val motivo: String
    )

    const val PAQUETE_NEQUI = "com.nequi.MobileApp"
    const val PAQUETE_BANCOLOMBIA = "co.com.bancolombia.personas.superapp"
    const val MOTIVO_ENTRE_BANCOS = "Pasó de un banco tuyo a otro"
    private const val VENTANA_ENTRE_BANCOS = 10 * 60_000L
    private const val VENTANA_MISMA_APP = 60_000L

    fun paquetePermitido(paquete: String): Boolean =
        paquete == PAQUETE_WALLET || paquete == PAQUETE_NEQUI || paquete == PAQUETE_BANCOLOMBIA ||
            paquete.startsWith("com.nu.")

    /** Un aviso ya guardado, con lo necesario para saber si es la otra cara de otro. */
    data class Lado(val paquete: String, val tipo: String, val monto: Long?, val texto: String, val fecha: Long)

    enum class Pareja { ENTRE_BANCOS, PAGO_REPETIDO }

    private val VERBO_SALIDA = Regex("enviaste|transferiste|pagaste|transferencia (enviada|exitosa|realizada)|envio exitoso|enviamos tu|envio (de plata )?(por .{0,20})?(fue )?exitoso")
    private val MENCIONA_NU = Regex("\\bnu\\b")

    private fun esNu(paquete: String) = paquete.startsWith("com.nu.")

    /**
     * Dos avisos por el mismo valor y casi a la vez: plata que salió de una cuenta y entró a otra
     * (entre bancos hasta 10 min; si avisa la misma app, hasta 1 min), o un pago de la tarjeta Nu
     * que también avisó el banco desde el que se pagó.
     */
    fun pareja(a: Lado, b: Lado): Pareja? {
        if (a.paquete == PAQUETE_WALLET || b.paquete == PAQUETE_WALLET) return null
        val mismaApp = a.paquete == b.paquete
        val ventana = if (mismaApp) VENTANA_MISMA_APP else VENTANA_ENTRE_BANCOS
        if (a.monto == null || a.monto != b.monto || kotlin.math.abs(a.fecha - b.fecha) > ventana) return null

        val (nu, otro) = if (esNu(a.paquete)) a to b else b to a
        if (!mismaApp && esNu(nu.paquete) && nu.tipo == PAGO_TARJETA) {
            val t = normalizar(otro.texto)
            if (otro.tipo == PAGO_TARJETA || (VERBO_SALIDA.containsMatchIn(t) && MENCIONA_NU.containsMatchIn(t)))
                return Pareja.PAGO_REPETIDO
        }

        fun entra(l: Lado): Boolean {
            val t = normalizar(l.texto)
            return (l.tipo == INGRESO || l.tipo == TRANSFERENCIA_PROPIA) &&
                ENTRADA.containsMatchIn(t) && !INGRESO_SEGURO.containsMatchIn(t)
        }
        fun sale(l: Lado): Boolean {
            val t = normalizar(l.texto)
            return (l.tipo == OTRO || l.tipo == TRANSFERENCIA_PROPIA) &&
                VERBO_SALIDA.containsMatchIn(t) && !ENTRADA.containsMatchIn(t)
        }
        return if ((entra(a) && sale(b)) || (entra(b) && sale(a))) Pareja.ENTRE_BANCOS else null
    }

    fun normalizar(texto: String): String =
        Normalizer.normalize(texto.replace(' ', ' ').replace(' ', ' '), Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")
            .lowercase()
            .replace(Regex("\\s+"), " ")
            .trim()

    private val MONTO = Regex("(?:\\$|\\bCOP\\b)\\s*(\\d[\\d.,]*)", RegexOption.IGNORE_CASE)

    // Con el valor antes ("25.000 pesos"). Termina en cifra: en "LA 20. COP 18,800" el 20 no es plata.
    private val MONTO_DESPUES = Regex("(\\d[\\d.,]*\\d|\\d)\\s*(?:COP|pesos)\\b", RegexOption.IGNORE_CASE)

    // Algunos avisos traen el valor pelado ("te envió 30000"): solo se acepta justo después de un verbo de plata.
    private val MONTO_SIN_SIGNO = Regex(
        "\\b(?:te envi[oó]|te transfiri[oó]|te consign[oó]|te lleg(?:[oó]|aron)|te enviaron|recibiste|enviaste|transferiste|pagaste|compraste)" +
            "\\s+(\\d{1,3}(?:[.,]\\d{3})+(?:,\\d{2})?|\\d{3,9})(?![\\d]|[.,]\\d|\\s*(?:puntos|millas|estrellas|mensajes))",
        RegexOption.IGNORE_CASE
    )

    /** Primer valor en pesos que aparece en el texto. Acepta 25.000, 25,000.00 y 1.234.567,89. */
    fun extraerMonto(texto: String): Long? {
        val limpio = texto.replace('\u00a0', ' ').replace('\u202f', ' ')
        val m = MONTO.find(limpio) ?: MONTO_DESPUES.find(limpio) ?: MONTO_SIN_SIGNO.find(limpio) ?: return null
        val crudo = m.groupValues.drop(1).first { it.isNotEmpty() }.trimEnd('.', ',')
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
    private val DICE_DEVOLUCION = Regex("reversa|reversamos|reembols|devolucion|devolvimos|devolvieron|anulad|anulamos")
    // Avisos de que viene en camino: la plata todavía no ha vuelto.
    private val DEVOLUCION_EN_CAMINO = Regex("en proceso|en tramite|procesando|solicitud|solicitaste|devolveremos|reembolsaremos|\\bsera\\b|puede (tardar|demorar)|dias habiles")
    private val COMPRA_CLARA = Regex("compra aprobada|compraste|tu compra (en|por|de)|compra (en|por) |pagaste en ")
    private val PAGO_TC = Regex(
        "pago (de|a) (tu |la )?tarjeta|pagaste (tu|la) tarjeta|abono (a|de|en) (tu |la )?tarjeta|" +
            "abonaste .{0,30}tarjeta|recibimos (tu|el) pago|(pagaste|abonaste) (\\$|cop) ?[\\d.,]+ (a|de) (tu|la) tarjeta|" +
            "tu pago .{0,30}(a|de) (tu |la )?tarjeta|tarjeta .{0,30}(recibio|recibimos) .{0,20}pago"
    )
    // Pagar la tarjeta Nu desde otro banco.
    private val PAGO_A_NU = Regex("(pagaste|pago).{0,40}\\ba nu\\b")
    private val RECORDATORIO_O_PROMO = Regex(
        "\\bvence|vencimiento|fecha limite|recuerda|tienes hasta|pago minimo|extracto|estado de cuenta|" +
            "te prestamos|preaprobad|pre-aprobad|aprovecha|\\boferta|\\bgana\\b|descubre|solicita|aumenta.{0,10}cupo|nuevo cupo"
    )
    private val MOVIMIENTO_ENTRE_PROPIAS = Regex("cajita|\\b(a|en|de|desde) (tu )?(bolsillo|colchon|alcancia)\\b|entre tus cuentas|a tu otra cuenta|desde tu otra cuenta")
    private val PALABRA_TRANSFERENCIA = Regex("transfer|enviaste|enviaron|recibiste|envio|llego|consigna|recarga|recargaste|\\bpse\\b|bre-b|llave")
    private val PALABRA_COMPRA = Regex("\\bcompra|compraste|pagaste|pago (aprobado|exitoso|realizado)|transaccion aprobada")
    private val INGRESO_SEGURO = Regex("rendimientos|nomina")
    private val ENTRADA = Regex("recibiste|recibio una transferencia|te (enviaron|envio|transfirieron|transfirio|llego|llegaron|consignaron|pagaron)|llego (tu )?(plata|transferencia|dinero)|consignacion|abono a tu cuenta")
    private val SALIDA = Regex("enviaste|transferiste|transferencia (enviada|exitosa|realizada)|envio exitoso|enviamos tu|envio (de plata )?(por .{0,20})?(fue )?exitoso")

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

        if (RECHAZADA.containsMatchIn(t)) return r(NOTIFICACION, false, "Transacción rechazada")
        if (monto == null) {
            val importante = COMPRA_CLARA.containsMatchIn(t) || PAGO_TC.containsMatchIn(t)
            return r(if (importante) OTRO else NOTIFICACION, importante, if (importante) "No encontré el valor" else "Aviso sin valor")
        }
        // "Llévate algo… Cuota $0" es publicidad: por cero pesos no pasó nada.
        if (monto == 0L) return r(NOTIFICACION, false, "Aviso en cero")
        if (DICE_DEVOLUCION.containsMatchIn(t)) {
            return if (DEVOLUCION_EN_CAMINO.containsMatchIn(t)) r(NOTIFICACION, false, "Devolución en camino")
            else r(DEVOLUCION, false, "Devolución de una compra")
        }
        val clara = COMPRA_CLARA.containsMatchIn(t)
        // "Paga tu tarjeta antes del..." es un recordatorio, no un pago.
        val recordatorio = !clara && RECORDATORIO_O_PROMO.containsMatchIn(t) && !t.contains("recibimos")
        // Si además dice que enviaste plata, sí salió: sigue como «Otro» para que el saldo la reste.
        if (recordatorio) return r(if (SALIDA.containsMatchIn(t)) OTRO else NOTIFICACION, false, "Recordatorio o publicidad")
        if (PAGO_TC.containsMatchIn(t) || (!esNu(paquete) && PAGO_A_NU.containsMatchIn(t)))
            return r(PAGO_TARJETA, false, "Pago de tarjeta")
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

    /** Una devolución que quedó como «Otro» en una versión vieja, cuando no había otro tipo para ponerle. */
    fun esDevolucion(paquete: String, titulo: String, texto: String): Boolean =
        clasificar(paquete, titulo, texto).tipo == DEVOLUCION

    /** Una notificación que quedó como «Otro» en una versión vieja, cuando no existía ese tipo. */
    fun esNotificacion(paquete: String, titulo: String, texto: String): Boolean =
        clasificar(paquete, titulo, texto).tipo == NOTIFICACION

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
