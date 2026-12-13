package com.jaider.finanzas

import com.jaider.finanzas.Clasificador.COMPRA
import com.jaider.finanzas.Clasificador.INGRESO
import com.jaider.finanzas.Clasificador.OTRO
import com.jaider.finanzas.Clasificador.PAGO_TARJETA
import com.jaider.finanzas.Clasificador.PAQUETE_WALLET
import com.jaider.finanzas.Clasificador.TRANSFERENCIA_PROPIA
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Textos de ejemplo inventados. Al tener avisos reales, se agregan aquí. */
class ClasificadorTest {
    private val nu = "com.nu.production"
    private fun c(texto: String, titulo: String = "Nu", cuentas: List<String> = emptyList()) =
        Clasificador.clasificar(nu, titulo, texto, cuentas)

    @Test fun montos() {
        assertEquals(25000L, Clasificador.extraerMonto("por $25.000 hoy"))
        assertEquals(25000L, Clasificador.extraerMonto("por $ 25,000.00."))
        assertEquals(1234568L, Clasificador.extraerMonto("COP 1.234.567,89"))
        assertEquals(360000L, Clasificador.extraerMonto("$360.000"))
        assertEquals(950L, Clasificador.extraerMonto("950 pesos"))
        assertNull(Clasificador.extraerMonto("Tu tarjeta ••1234 está lista"))
    }

    @Test fun compra() {
        val r = c("Tu compra en RAPPI COLOMBIA por $25.000 fue aprobada")
        assertEquals(COMPRA, r.tipo); assertEquals(25000L, r.monto); assertEquals("RAPPI COLOMBIA", r.comercio); assertFalse(r.revisar)
    }

    @Test fun compraBilletera() {
        val r = Clasificador.clasificar(PAQUETE_WALLET, "Tiendas D1", "$18.400 con Nu ••1234")
        assertEquals(COMPRA, r.tipo); assertEquals("Tiendas D1", r.comercio); assertEquals(18400L, r.monto)
    }

    @Test fun pagoDeTarjeta() {
        assertEquals(PAGO_TARJETA, c("Recibimos tu pago de $430.000. ¡Gracias!").tipo)
        assertEquals(PAGO_TARJETA, c("Pagaste $200.000 de tu tarjeta").tipo)
    }

    @Test fun recordatorioNoEsPago() {
        val r = c("Recuerda que el pago de tu tarjeta por $430.000 vence mañana")
        assertEquals(OTRO, r.tipo); assertFalse(r.revisar)
    }

    @Test fun promocionNoEsCompra() {
        val r = c("Te prestamos hasta $3.000.000 para tus compras")
        assertEquals(OTRO, r.tipo); assertFalse(r.revisar)
    }

    @Test fun rechazada() {
        val r = c("Tu compra en Exito por $90.000 fue rechazada")
        assertEquals(OTRO, r.tipo); assertFalse(r.revisar)
    }

    @Test fun cajitaEsPropia() {
        assertEquals(TRANSFERENCIA_PROPIA, c("Guardaste $50.000 en tu Cajita").tipo)
    }

    @Test fun cuentaPropia() {
        val r = c("Recibiste $300.000 de Bancolombia", cuentas = listOf("Bancolombia"))
        assertEquals(TRANSFERENCIA_PROPIA, r.tipo)
    }

    @Test fun elSaludoNoEsCuentaPropia() {
        assertEquals(INGRESO, c("Juan, recibiste $300.000 de Ana Perez", cuentas = listOf("Juan")).tipo)
    }

    @Test fun ingresoConDudaSinCuentasConfiguradas() {
        val r = c("Recibiste una transferencia de $850.000 de Empresa SAS")
        assertEquals(INGRESO, r.tipo); assertTrue(r.revisar)
    }

    @Test fun envioATerceroQuedaPorRevisar() {
        val r = c("Enviaste $40.000 a Carlos")
        assertEquals(OTRO, r.tipo); assertTrue(r.revisar)
    }

    @Test fun desconocidoQuedaPorRevisar() {
        assertTrue(c("Movimiento de $12.000").revisar)
    }

    @Test fun soloNuYBilletera() {
        assertTrue(Clasificador.paquetePermitido(nu))
        assertTrue(Clasificador.paquetePermitido(PAQUETE_WALLET))
        assertFalse(Clasificador.paquetePermitido("com.whatsapp"))
    }
}
