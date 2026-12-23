package com.jaider.finanzas

import java.util.Calendar

/** Descubre pagos que se repiten (mismo lugar, mismo valor, cada mes o cada quincena) para preguntar si son fijos. */
object Fijos {
    class Pago(val comercio: String, val monto: Long, val fecha: Long)
    class Sugerido(val clave: String, val comercio: String, val monto: Long, val veces: Int, val quincenas: List<Int>)

    private const val DIA_MS = 24L * 60 * 60_000

    fun clave(comercio: String, monto: Long) = "${comercio.trim().lowercase()}|$monto"

    /** Lo que se guarda en un ingreso: «2025-01-15», «2025-01-30» o «no». Cualquier otra cosa es null (sin marcar). */
    fun marca(texto: String?): String? =
        texto?.trim()?.takeIf { it == "no" || Regex("\\d{4}-(0[1-9]|1[0-2])-(15|30)").matches(it) }

    /** Con cuál quincena cae una fecha: del 15 al día antes del último del mes, la del 15; si no, la del 30. */
    fun quincenaDe(fecha: Long): Int {
        val c = Calendar.getInstance().apply { timeInMillis = fecha }
        val dia = c.get(Calendar.DAY_OF_MONTH)
        return if (dia >= 15 && dia < c.getActualMaximum(Calendar.DAY_OF_MONTH)) 15 else 30
    }

    /**
     * [conocidos]: nombres (en minúscula) de los gastos fijos que ya tienes. [ignorados]: claves que dijiste que no son fijas.
     * Se sugiere lo que se repitió al menos dos veces con el mismo valor, siempre separado cerca de un mes o de una quincena.
     */
    fun detectar(pagos: List<Pago>, conocidos: List<String>, ignorados: Set<String>): List<Sugerido> {
        val resultado = mutableListOf<Sugerido>()
        for ((clave, sinOrden) in pagos.groupBy { clave(it.comercio, it.monto) }) {
            val grupo = sinOrden.sortedBy { it.fecha }
            val nombre = grupo.last().comercio.trim()
            if (grupo.size < 2 || nombre.isEmpty() || clave in ignorados) continue
            val minuscula = nombre.lowercase()
            if (conocidos.any { it.contains(minuscula) || minuscula.contains(it) }) continue
            val fechas = grupo.map { it.fecha }
            val saltos = fechas.zipWithNext { a, b -> (b - a) / DIA_MS }
            val cadaMes = saltos.all { it in 26L..34L }
            val cadaQuincena = saltos.all { it in 13L..17L }
            if (!cadaMes && !cadaQuincena) continue
            val q = if (cadaQuincena) listOf(15, 30) else listOf(quincenaDe(fechas.last()))
            resultado += Sugerido(clave, nombre, grupo.last().monto, grupo.size, q)
        }
        return resultado
    }
}
