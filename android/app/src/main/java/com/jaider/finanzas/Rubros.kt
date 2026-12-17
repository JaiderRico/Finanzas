package com.jaider.finanzas

/**
 * Lo que aprendiste de cada comercio: «Comercio Tal» → «Supermercado». Se guarda en ajustes («rubros»)
 * como lista JSON de {comercio, rubro}; la pantalla la aplica a todos los movimientos, también a los viejos.
 * Sin Android para probarlo con JUnit.
 */
object Rubros {
    data class Regla(val comercio: String, val rubro: String)

    private val CONOCIDOS = listOf("Supermercado", "Comida", "Transporte", "Salud", "Hogar", "Ocio", "Otros")

    /** "COMERCIALIZADORA  20 S.A.S." → "comercializadora 20 s a s" (igual que clave() en quincena.js). */
    fun clave(texto: String): String =
        Clasificador.normalizar(texto).replace(Regex("[^a-z0-9ñ]+"), " ").trim()

    /** "supermercado" → "Supermercado"; un rubro nuevo queda con mayúscula inicial y máximo 30 letras. */
    fun nombre(rubro: String): String {
        val limpio = rubro.trim().replace(Regex("\\s+"), " ").take(30)
        CONOCIDOS.firstOrNull { clave(it) == clave(limpio) }?.let { return it }
        return limpio.replaceFirstChar { it.uppercase() }
    }

    /** Pone o cambia la regla de un comercio sin repetirlo. Rubro vacío = quitarla. */
    fun poner(reglas: List<Regla>, comercio: String, rubro: String): List<Regla> {
        val k = clave(comercio)
        val resto = reglas.filter { clave(it.comercio) != k }
        val r = nombre(rubro)
        return if (k.isEmpty() || r.isEmpty()) resto else resto + Regla(comercio.trim().replace(Regex("\\s+"), " ").take(60), r)
    }
}
