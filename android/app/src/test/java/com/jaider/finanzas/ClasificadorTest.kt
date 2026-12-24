package com.jaider.finanzas

import com.jaider.finanzas.Clasificador.COMPRA
import com.jaider.finanzas.Clasificador.INGRESO
import com.jaider.finanzas.Clasificador.NOTIFICACION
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

    @Test fun publicidadEnCeroNoEsCompra() {
        val r = c("Llévate un detalle en Tienda Demo. Cuota $0")
        assertEquals(NOTIFICACION, r.tipo); assertFalse(r.revisar)
        assertEquals(COMPRA, c("Compraste $10 en Tienda Demo").tipo)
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
        assertEquals(NOTIFICACION, r.tipo); assertFalse(r.revisar)
    }

    @Test fun promocionNoEsCompra() {
        val r = c("Te prestamos hasta $3.000.000 para tus compras")
        assertEquals(NOTIFICACION, r.tipo); assertFalse(r.revisar)
    }

    @Test fun rechazada() {
        val r = c("Tu compra en Exito por $90.000 fue rechazada")
        assertEquals(NOTIFICACION, r.tipo); assertFalse(r.revisar)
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

    @Test fun devoluciones() {
        val nu = "com.nu.production"
        val r = Clasificador.clasificar(nu, "Devolución exitosa", "Te devolvimos $12.500 de Viajes Demo a tu tarjeta de crédito")
        assertEquals(Clasificador.DEVOLUCION, r.tipo); assertEquals(12500L, r.monto); assertFalse(r.revisar)
        assertEquals(Clasificador.DEVOLUCION, Clasificador.clasificar(nu, "Nu", "Recibiste un reembolso de $30.000 de Tienda Demo").tipo)
        // Todavía no ha llegado: no suma ni resta.
        assertEquals(NOTIFICACION, Clasificador.clasificar(nu, "Nu", "Tu devolución de $30.000 está en proceso").tipo)
        assertTrue(Clasificador.esDevolucion(nu, "Devolución exitosa.", "Por $12.500"))
        assertFalse(Clasificador.esDevolucion(nu, "Nu", "Enviaste $40.000 a Carlos"))
    }

    @Test fun notificacionesDeLaApp() {
        for (t in listOf("Se aproxima el cobro de tu suscripción. Recuerda tener $9.900 en tu tarjeta", "Conoce los descuentos de esta semana",
            "Confirma tu pago en la app")) {
            val r = c(t)
            assertEquals(t, NOTIFICACION, r.tipo); assertFalse(r.revisar)
        }
        // Trae publicidad, pero la plata sí salió: no se puede esconder.
        assertEquals(OTRO, c("Enviaste $40.000 a Carlos. Aprovecha y gana puntos").tipo)
        assertEquals(COMPRA, c("Tu compra en TIENDA DEMO por $25.000 fue aprobada. Gana puntos").tipo)
        assertTrue(Clasificador.esNotificacion(nu, "Nu", "Aprovecha esta oferta"))
        assertEquals(0L, Saldo.efecto(NOTIFICACION, 9900, "Recuerda tener 9900", false))
        assertEquals(0L, Saldo.efectoDeuda(NOTIFICACION, 9900, true))
    }

    @Test fun envioATerceroQuedaPorRevisar() {
        val r = c("Enviaste $40.000 a Carlos")
        assertEquals(OTRO, r.tipo); assertTrue(r.revisar)
    }

    @Test fun desconocidoQuedaPorRevisar() {
        assertTrue(c("Movimiento de $12.000").revisar)
    }

    private val nequi = Clasificador.PAQUETE_NEQUI
    private val banco = Clasificador.PAQUETE_BANCOLOMBIA

    private fun lado(paquete: String, texto: String, fecha: Long = 0): Clasificador.Lado {
        val r = Clasificador.clasificar(paquete, "", texto)
        return Clasificador.Lado(paquete, r.tipo, r.monto, texto, fecha)
    }

    @Test fun compraBancolombia() {
        val r = Clasificador.clasificar(banco, "Bancolombia", "Compraste $32.000 en PANADERIA CENTRAL con tu T.Deb *0000")
        assertEquals(COMPRA, r.tipo); assertEquals("PANADERIA CENTRAL", r.comercio)
    }

    @Test fun deUnBancoAOtro() {
        val sale = lado(banco, "Transferiste $65.000 desde tu cuenta *0000")
        val entra = lado(nequi, "Recibiste $65.000 de una cuenta Bancolombia", 60_000)
        assertEquals(Clasificador.Pareja.ENTRE_BANCOS, Clasificador.pareja(sale, entra))
        assertEquals(Clasificador.Pareja.ENTRE_BANCOS, Clasificador.pareja(entra, sale))
    }

    @Test fun noSeEmparejanCosasDistintas() {
        val sale = lado(banco, "Transferiste $65.000 desde tu cuenta *0000")
        assertNull(Clasificador.pareja(sale, lado(nequi, "Recibiste $64.000 de Ana")))
        assertNull(Clasificador.pareja(sale, lado(nequi, "Recibiste $65.000 de Ana", 3_600_000)))
        assertNull(Clasificador.pareja(sale, lado(banco, "Recibiste $65.000 de Ana", 120_000)))
        assertNull(Clasificador.pareja(lado(banco, "Compraste $65.000 en TIENDA"), lado(nequi, "Recibiste $65.000 de Ana")))
    }

    @Test fun pagoDeTarjetaNuDesdeOtroBanco() {
        val desdeBanco = lado(banco, "Pagaste $210.000 a Nu desde tu cuenta *0000")
        assertEquals(PAGO_TARJETA, desdeBanco.tipo)
        val enNu = lado(nu, "Recibimos tu pago de $210.000")
        assertEquals(Clasificador.Pareja.PAGO_REPETIDO, Clasificador.pareja(desdeBanco, enNu))
    }

    @Test fun bolsilloEsPropio() {
        assertEquals(TRANSFERENCIA_PROPIA, Clasificador.clasificar(nequi, "Nequi", "Guardaste $20.000 en tu bolsillo").tipo)
    }

    @Test fun valorSinSignoDePesos() {
        val r = Clasificador.clasificar(nequi, "Envío", "ANA PEREZ te envió 45000, ¡lo mejor!")
        assertEquals(45000L, r.monto); assertEquals(INGRESO, r.tipo)
        assertEquals(12500L, Clasificador.extraerMonto("Recibiste 12.500 de Ana"))
        assertNull(Clasificador.extraerMonto("Recibiste 500 puntos"))
        assertNull(Clasificador.extraerMonto("Ana te envió un mensaje al 3001234567"))
    }

    @Test fun nombreConNumeroNoEsElValor() {
        assertEquals(18800L, Clasificador.extraerMonto("TIENDA LA 20. COP 18,800 con Nu ••1234"))
        assertEquals(70939L, Clasificador.extraerMonto("Recibiste 70.939,00 en tu cuenta"))
    }

    @Test fun envioDePlataEmparejaConLoRecibido() {
        val sale = lado(nequi, "Envío de plata exitoso. El envío de plata por $45.000 fue exitoso.")
        val entra = lado("com.nu.production", "Recibiste 45.000,00 en tu cuenta. Te llegó dinero.", 1_000)
        assertEquals(Clasificador.Pareja.ENTRE_BANCOS, Clasificador.pareja(sale, entra))
    }

    @Test fun salidaYEntradaEnLaMismaApp() {
        val sale = lado(nequi, "Enviaste 45000 a mi otra cuenta")
        val entra = lado(nequi, "ANA PEREZ te envió 45000", 30_000)
        assertEquals(Clasificador.Pareja.ENTRE_BANCOS, Clasificador.pareja(sale, entra))
    }

    @Test fun soloBancosYBilletera() {
        assertTrue(Clasificador.paquetePermitido(nequi))
        assertTrue(Clasificador.paquetePermitido(banco))
        assertTrue(Clasificador.paquetePermitido(nu))
        assertTrue(Clasificador.paquetePermitido(PAQUETE_WALLET))
        assertFalse(Clasificador.paquetePermitido("com.whatsapp"))
    }
}
