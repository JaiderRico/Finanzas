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

    @Test fun cuatroNumeros() {
        assertEquals(listOf("1234"), Saldo.digitos("$1.000 con Nu ••1234"))
        assertEquals(listOf("0000"), Saldo.digitos("con tu T.Deb *0000"))
        assertEquals(emptyList<String>(), Saldo.digitos("Recibiste 45000 el 2026"))
        val t = listOf(Saldo.Tarjeta("1234", "nu", true), Saldo.Tarjeta("5678", "otra", false))
        assertEquals(t, Saldo.leerTarjetas(Saldo.escribirTarjetas(t)))
    }

    @Test fun cuentas() {
        val nequi = Clasificador.PAQUETE_NEQUI
        val nu = "com.nu.production"
        assertEquals("nequi", Saldo.cuenta(listOf(nequi to ""), Clasificador.COMPRA))
        assertEquals("nequi", Saldo.cuenta(listOf(nu to "", nequi to ""), Clasificador.PAGO_TARJETA))
        assertEquals("nu", Saldo.cuenta(listOf(Clasificador.PAQUETE_WALLET to "$1.000 con Nu"), Clasificador.COMPRA))
        assertEquals("efectivo", Saldo.cuenta(listOf("manual" to ""), Clasificador.INGRESO))
        assertEquals(-500L, Saldo.efectoEntrePropias(500, "Enviaste 500"))
        assertEquals(500L, Saldo.efectoEntrePropias(500, "Recibiste 500"))
    }

    @Test fun deuda() {
        assertEquals(500L, Saldo.efectoDeuda(Clasificador.COMPRA, 500, true))
        assertEquals(0L, Saldo.efectoDeuda(Clasificador.COMPRA, 500, false))
        assertEquals(-500L, Saldo.efectoDeuda(Clasificador.PAGO_TARJETA, 500, false))
        // Una devolución baja la deuda si fue a crédito; si fue débito, vuelve a la cuenta.
        assertEquals(-500L, Saldo.efectoDeuda(Clasificador.DEVOLUCION, 500, true))
        assertEquals(0L, Saldo.efectoDeuda(Clasificador.DEVOLUCION, 500, false))
        assertEquals(0L, Saldo.efecto(Clasificador.DEVOLUCION, 500, "", true))
        assertEquals(500L, Saldo.efecto(Clasificador.DEVOLUCION, 500, "", false))
    }

    @Test fun cuatroPorMil() {
        assertEquals(0L, Saldo.cuatroPorMil(0))
        assertEquals(4L, Saldo.cuatroPorMil(1000))
        assertEquals(40L, Saldo.cuatroPorMil(10000))
        assertEquals(37L, Saldo.cuatroPorMil(9350))   // 37,4 -> 37
        assertEquals(2L, Saldo.cuatroPorMil(500))     // 2,0
        assertEquals(1L, Saldo.cuatroPorMil(125))     // 0,5 -> 1
        // Solo Nu, solo salidas y solo si está activo.
        assertEquals(-10040L, Saldo.efectoConImpuesto("nu", -10000, true))
        assertEquals(-10000L, Saldo.efectoConImpuesto("nu", -10000, false))
        assertEquals(-10000L, Saldo.efectoConImpuesto("nequi", -10000, true))
        assertEquals(-10000L, Saldo.efectoConImpuesto("bancolombia", -10000, true))
        assertEquals(10000L, Saldo.efectoConImpuesto("nu", 10000, true))
        assertEquals(0L, Saldo.efectoConImpuesto("nu", 0, true))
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

    @Test
    fun prestamoSaleYVuelve() {
        assertEquals(-10_000L, Saldo.efecto(Clasificador.PRESTAMO, 10_000, "Enviaste", false))
        assertEquals(10_000L, Saldo.efecto(Clasificador.COBRO_PRESTAMO, 10_000, "Recibiste", false))
    }
}
