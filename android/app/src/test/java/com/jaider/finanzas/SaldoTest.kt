package com.jaider.finanzas

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SaldoTest {
    @Test fun credito() {
        assertTrue(Saldo.esCredito("Compra con tu tarjeta de crédito", emptyList()))
        assertTrue(Saldo.esCredito("$18.400 con Nu ••1234", listOf("1234")))
        assertFalse(Saldo.esCredito("$18.400 con Nu ••1234", listOf("9999")))
        assertFalse(Saldo.esCredito("Compraste $1.000 con tu T.Deb *1234", listOf("1234")))
    }

    @Test fun deuda() {
        assertEquals(500L, Saldo.efectoDeuda(Clasificador.COMPRA, 500, true))
        assertEquals(0L, Saldo.efectoDeuda(Clasificador.COMPRA, 500, false))
        assertEquals(-500L, Saldo.efectoDeuda(Clasificador.PAGO_TARJETA, 500, false))
    }

    @Test fun efectos() {
        assertEquals(500L, Saldo.efecto(Clasificador.INGRESO, 500, "", false))
        assertEquals(-500L, Saldo.efecto(Clasificador.COMPRA, 500, "", false))
        assertEquals(0L, Saldo.efecto(Clasificador.COMPRA, 500, "", true))
        assertEquals(-500L, Saldo.efecto(Clasificador.PAGO_TARJETA, 500, "", false))
        assertEquals(-500L, Saldo.efecto(Clasificador.OTRO, 500, "Enviaste 500 a Ana", false))
        assertEquals(0L, Saldo.efecto(Clasificador.OTRO, 500, "Recuerda pagar 500", false))
        assertEquals(0L, Saldo.efecto(Clasificador.TRANSFERENCIA_PROPIA, 500, "", false))
    }
}
