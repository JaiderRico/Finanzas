package com.jaider.finanzas

import android.content.ContentValues
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** Las órdenes de Claude contra una base de datos de verdad. Datos inventados. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], manifest = Config.NONE)
class CambiosTest {
    private val contexto get() = RuntimeEnvironment.getApplication()
    private val base get() = BaseDatos.de(contexto)
    private val nu = "com.nu.production"
    private var n = 0

    @Before fun limpiar() {
        base.writableDatabase.delete("movimientos", null, null)
        base.writableDatabase.delete("ajustes", null, null)
        base.guardarAjuste("gmf_nu", "0")
        base.guardarAjuste("saldo_nu_base", "100000"); base.guardarAjuste("saldo_nu_fecha", "1000")
        base.guardarAjuste("deuda_base", "50000"); base.guardarAjuste("deuda_fecha", "1000")
    }

    private fun poner(tipo: String, monto: Long?, texto: String, comercio: String? = null, paquete: String = nu, de: Long? = null): Long =
        base.writableDatabase.insertOrThrow("movimientos", null, ContentValues().apply {
            put("paquete", paquete); put("titulo", "Aviso"); put("texto", texto); put("fecha", 2000L + n)
            put("monto", monto); put("tipo", tipo); put("comercio", comercio); put("duplicado_de", de); put("huella", "h${n++}")
        })

    private fun orden(json: String) = Nube.aplicar(contexto, JSONObject(json))
    private fun falla(json: String): String = try { orden(json); "" } catch (e: IllegalArgumentException) { e.message.orEmpty() }
    private fun cuantos() = base.listar(0, Long.MAX_VALUE).length()

    @Test fun ingresoQueEraMio() {
        val id = poner("ingreso", 7000, "Recibiste ${"$"}7.000 en tu cuenta")
        assertEquals(107000L, base.cuentas().saldos["nu"])
        val r = orden("""{"id":"a","tipo":"corregir","mov":$id,"montoVisto":7000,"clase":"transferencia_propia"}""")
        assertEquals("transferencia_propia", base.movimiento(id)!!.getString("tipo"))
        assertEquals(107000L, base.cuentas().saldos["nu"])   // deja de ser ingreso, pero la plata sigue ahí
        assertFalse(r.contains("Saldo:"))
        orden("""{"id":"b","tipo":"deshacer","orden":"a"}""")
        assertEquals("ingreso", base.movimiento(id)!!.getString("tipo"))
        assertEquals(0L, base.movimiento(id)!!.getLong("corregido"))
        assertTrue(falla("""{"id":"c","tipo":"deshacer","orden":"a"}""").isNotEmpty())
    }

    @Test fun marcarComoNotificacion() {
        val id = poner("compra", 5000, "Compraste ${"$"}5.000", "TIENDA X")
        orden("""{"id":"a","tipo":"corregir","mov":$id,"montoVisto":5000,"clase":"notificacion"}""")
        assertEquals("notificacion", base.movimiento(id)!!.getString("tipo"))
        assertEquals(100000L, base.cuentas().saldos["nu"])   // sigue guardada, pero no resta
        assertEquals(1, cuantos())
    }

    @Test fun rescataNotificacionesViejas() {
        val aviso = poner("otro", 9900, "Recuerda tener ${"$"}9.900 para tu suscripción")
        val envio = poner("otro", 4000, "Enviaste ${"$"}4.000 a Carlos")
        base.writableDatabase.execSQL("UPDATE movimientos SET corregido=1")
        base.reclasificarSiCambio("prueba")
        assertEquals("notificacion", base.movimiento(aviso)!!.getString("tipo"))
        assertEquals("otro", base.movimiento(envio)!!.getString("tipo"))
        assertEquals(96000L, base.cuentas().saldos["nu"])
    }

    @Test fun corregirCampos() {
        val id = poner("compra", 5000, "Compraste ${"$"}5.000", "TIENDA X")
        val r = orden("""{"id":"a","tipo":"corregir","mov":$id,"rubro":"hogar","nota":"Vasos","monto":6000}""")
        val m = base.movimiento(id)!!
        assertEquals("Hogar", m.getString("rubro_propio")); assertEquals("Vasos", m.getString("nota"))
        assertEquals("TIENDA X", m.getString("comercio")); assertEquals(6000L, m.getLong("monto"))
        assertTrue(r, r.contains("nu 95000 → 94000"))
        orden("""{"id":"b","tipo":"corregir","mov":$id,"rubro":null}""")
        assertTrue(base.movimiento(id)!!.isNull("rubro_propio"))
        assertTrue(falla("""{"id":"c","tipo":"corregir","mov":$id,"montoVisto":1,"nota":"x"}""").contains("ya no es"))
        assertTrue(falla("""{"id":"d","tipo":"corregir","mov":99999,"nota":"x"}""").contains("No encontré"))
        assertTrue(falla("""{"id":"e","tipo":"corregir","mov":$id}""").isNotEmpty())
        assertTrue(falla("""{"id":"f","tipo":"corregir","mov":$id,"clase":"raro"}""").isNotEmpty())
    }

    @Test fun borrarConSuRepetido() {
        val id = poner("compra", 5000, "Compraste ${"$"}5.000", "TIENDA X")
        poner("compra", 5000, "${"$"}5.000 con Nu ••1234", "TIENDA X", Clasificador.PAQUETE_WALLET, id)
        assertEquals(95000L, base.cuentas().saldos["nu"])
        orden("""{"id":"a","tipo":"borrar","mov":$id,"montoVisto":5000}""")
        assertEquals(0, cuantos()); assertEquals(100000L, base.cuentas().saldos["nu"])
        orden("""{"id":"b","tipo":"deshacer","orden":"a"}""")
        assertEquals(2, cuantos()); assertEquals(95000L, base.cuentas().saldos["nu"])
        assertEquals(id, base.repetidosDe(id).getJSONObject(0).getLong("duplicado_de"))
        val sinValor = poner("otro", null, "Publicidad")
        orden("""{"id":"c","tipo":"borrar","mov":$sinValor,"montoVisto":null}""")
        assertNull(base.movimiento(sinValor))
    }

    @Test fun dividirSinMoverSaldos() {
        for ((paquete, texto) in listOf(nu to "Compraste ${"$"}9.000", Clasificador.PAQUETE_WALLET to "${"$"}9.000 con Nu ••1234", "manual" to "Anotado a mano")) {
            limpiar()
            val id = poner("compra", 9000, texto, "TIENDA X", paquete)
            val antes = base.cuentas().saldos
            val r = orden("""{"id":"a","tipo":"dividir","mov":$id,"partes":[{"monto":4000,"rubro":"Salud","nota":"Crema"},{"monto":5000,"rubro":"Hogar"}]}""")
            assertFalse(r, r.contains("Saldo:"))
            assertEquals(antes, base.cuentas().saldos); assertEquals(2, cuantos())
            assertEquals(4000L, base.movimiento(id)!!.getLong("monto"))
            orden("""{"id":"b","tipo":"deshacer","orden":"a"}""")
            assertEquals(1, cuantos()); assertEquals(9000L, base.movimiento(id)!!.getLong("monto"))
            assertTrue(falla("""{"id":"c","tipo":"dividir","mov":$id,"partes":[{"monto":4000},{"monto":1000}]}""").contains("suman 5000"))
        }
    }

    @Test fun dividirACreditoSigueSiendoCredito() {
        val id = poner("compra", 9000, "Compraste ${"$"}9.000 con tu tarjeta de crédito", "TIENDA X")
        assertEquals(59000L, base.cuentas().debo)
        orden("""{"id":"a","tipo":"dividir","mov":$id,"partes":[{"monto":4000,"rubro":"Salud"},{"monto":5000,"rubro":"Hogar"}]}""")
        assertEquals(59000L, base.cuentas().debo); assertEquals(100000L, base.cuentas().saldos["nu"])
    }

    @Test fun gastoFijoYFecha() {
        base.guardarFijo("Internet", 1000, listOf(15))
        orden("""{"id":"a","tipo":"borrar_fijo","nombre":"internet"}""")
        assertEquals(0, base.fijos().length())
        orden("""{"id":"b","tipo":"movimiento","clase":"gasto","monto":800,"comercio":"Pan","fecha":"2025-01-15 08:30"}""")
        assertEquals("Pan", base.listar(1736899200000, 1737000000000).getJSONObject(0).getString("comercio"))
    }

    @Test fun elEstadoTraeLoQueClaudeNecesita() {
        val id = base.writableDatabase.insertOrThrow("movimientos", null, ContentValues().apply {
            put("paquete", nu); put("titulo", "Aviso"); put("texto", "Recibiste ${"$"}1.000"); put("fecha", System.currentTimeMillis() - 1000)
            put("monto", 1000); put("tipo", "ingreso"); put("huella", "estado")
        })
        val m = Nube.estado(contexto, org.json.JSONArray()).getJSONArray("movimientos").getJSONObject(0)
        assertEquals(id, m.getLong("id")); assertEquals("nu", m.getString("cuenta"))
        assertTrue(m.getString("aviso").contains("Recibiste"))
    }
}
