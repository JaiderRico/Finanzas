package com.jaider.finanzas

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.GregorianCalendar

class FijosTest {
    private fun dia(d: Int, mes: Int) = GregorianCalendar(2027, mes - 1, d, 9, 0).timeInMillis
    private fun pago(lugar: String, monto: Long, d: Int, mes: Int) = Fijos.Pago(lugar, monto, dia(d, mes))

    @Test fun mismoLugarValorYDiaCadaMesSeSugiere() {
        val r = Fijos.detectar(listOf(pago("Tienda Ejemplo", 50000, 15, 1), pago("TIENDA EJEMPLO", 50000, 15, 2)), emptyList(), emptySet())
        assertEquals(1, r.size)
        assertEquals(listOf(15), r[0].quincenas)
        assertEquals(50000L, r[0].monto)
    }

    @Test fun pagoDeFinDeMesVaConLaQuincenaDel30() {
        val r = Fijos.detectar(listOf(pago("Gimnasio Ejemplo", 60000, 30, 1), pago("Gimnasio Ejemplo", 60000, 28, 2)), emptyList(), emptySet())
        assertEquals(listOf(30), r.single().quincenas)
    }

    @Test fun cadaQuincenaSeSugiereParaLasDos() {
        val r = Fijos.detectar(
            listOf(pago("Lavandería Ejemplo", 12000, 15, 1), pago("Lavandería Ejemplo", 12000, 30, 1), pago("Lavandería Ejemplo", 12000, 15, 2)),
            emptyList(), emptySet()
        )
        assertEquals(listOf(15, 30), r.single().quincenas)
    }

    @Test fun otroValorOFechasSueltasNoSeSugiere() {
        assertTrue(Fijos.detectar(listOf(pago("Tienda Ejemplo", 50000, 15, 1), pago("Tienda Ejemplo", 51000, 15, 2)), emptyList(), emptySet()).isEmpty())
        assertTrue(Fijos.detectar(listOf(pago("Tienda Ejemplo", 5000, 3, 1), pago("Tienda Ejemplo", 5000, 25, 1)), emptyList(), emptySet()).isEmpty())
        assertTrue(Fijos.detectar(listOf(pago("Tienda Ejemplo", 5000, 3, 1)), emptyList(), emptySet()).isEmpty())
    }

    @Test fun noSugiereLoQueYaEsFijoNiLoQueDijisteQueNo() {
        val pagos = listOf(pago("Internet Ejemplo", 80000, 15, 1), pago("Internet Ejemplo", 80000, 15, 2))
        assertTrue(Fijos.detectar(pagos, listOf("internet"), emptySet()).isEmpty())
        assertTrue(Fijos.detectar(pagos, emptyList(), setOf(Fijos.clave("Internet Ejemplo", 80000))).isEmpty())
    }

    @Test fun marcaDeQuincena() {
        assertEquals("2025-01-15", Fijos.marca("2025-01-15"))
        assertEquals("2025-12-30", Fijos.marca(" 2025-12-30 "))
        assertEquals("no", Fijos.marca("no"))
        for (malo in listOf(null, "", "2025-13-15", "2025-01-20", "quincena")) assertEquals(null, Fijos.marca(malo))
    }
}
