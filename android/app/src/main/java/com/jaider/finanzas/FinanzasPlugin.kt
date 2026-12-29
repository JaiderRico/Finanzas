package com.jaider.finanzas

import android.Manifest
import android.app.NotificationManager
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import java.io.File
import kotlin.concurrent.thread
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

@CapacitorPlugin(
    name = "Finanzas",
    permissions = [Permission(alias = "avisos", strings = [Manifest.permission.POST_NOTIFICATIONS])]
)
class FinanzasPlugin : Plugin() {

    private val base get() = BaseDatos.de(context)

    override fun load() {
        Registro.alCambiar = { notifyListeners("cambio", JSObject()) }
        val version = context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "0"
        base.reclasificarSiCambio(version)
        ResumenReceiver.programar(context)
        Pausa.programar(context)
        guardarVista(activity.intent)
    }

    private var vista: String? = null

    private fun guardarVista(intent: Intent?) {
        intent?.getStringExtra("vista")?.let { vista = it; intent.removeExtra("vista") }
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        guardarVista(intent)
    }

    /** La pantalla que pidió la notificación que tocaste, si hay. */
    /** Guarda qué son unos 4 números. Sin cuenta, los olvida (y vuelve a preguntar). */
    @PluginMethod
    fun guardarTarjeta(call: PluginCall) {
        val numero = call.getString("numero") ?: ""
        if (!Regex("\\d{4}").matches(numero)) return call.reject("Número no válido")
        val cuenta = call.getString("cuenta")
        base.guardarTarjeta(
            if (cuenta in Saldo.CUENTAS + "otra") Saldo.Tarjeta(numero, cuenta!!, call.getBoolean("credito", false) == true) else null,
            numero
        )
        call.resolve()
        Nube.pronto(context)
    }

    @PluginMethod
    fun nube(call: PluginCall) {
        call.resolve(JSObject().put("conectado", Nube.conectado(context)).put("mensaje", base.ajuste("nube_mensaje") ?: ""))
    }

    @PluginMethod
    fun conectarNube(call: PluginCall) {
        val codigo = call.getString("codigo")?.trim().orEmpty()
        if (codigo.isEmpty()) return call.reject("Escribe tu código")
        thread {
            try {
                Nube.conectar(context, codigo)
                call.resolve()
            } catch (e: Exception) {
                call.reject("No pude conectar: ${e.message}", e)
            }
        }
    }

    @PluginMethod
    fun desconectarNube(call: PluginCall) {
        Nube.desconectar(context)
        call.resolve()
    }

    @PluginMethod
    fun sincronizarNube(call: PluginCall) {
        Nube.pronto(context, 0)
        call.resolve()
    }

    @PluginMethod
    fun restaurarNube(call: PluginCall) {
        thread {
            try {
                call.resolve(JSObject().put("mensaje", Nube.restaurar(context)))
            } catch (e: Exception) {
                call.reject("No pude restaurar: ${e.message}", e)
            }
        }
    }

    @PluginMethod
    fun apagar(call: PluginCall) {
        Pausa.apagar(context, call.getBoolean("hastaLasSiete", false) == true)
        call.resolve()
    }

    @PluginMethod
    fun encender(call: PluginCall) {
        Pausa.encender(context)
        call.resolve()
    }

    @PluginMethod
    fun vistaPendiente(call: PluginCall) {
        call.resolve(JSObject().put("vista", vista ?: ""))
        vista = null
    }

    @PluginMethod
    fun leerResumen(call: PluginCall) {
        call.resolve(JSObject().put("activo", ResumenReceiver.activo(context)).put("hora", ResumenReceiver.hora(context)))
    }

    @PluginMethod
    fun guardarResumen(call: PluginCall) {
        base.guardarAjuste("resumen_activo", if (call.getBoolean("activo", true) == true) "1" else "0")
        base.guardarAjuste("resumen_hora", (call.getInt("hora", 20) ?: 20).coerceIn(0, 23).toString())
        ResumenReceiver.programar(context)
        call.resolve()
    }

    @PluginMethod
    fun probarResumen(call: PluginCall) {
        ResumenReceiver.mostrar(context)
        call.resolve()
    }

    override fun handleOnResume() {
        super.handleOnResume()
        VigiaService.arrancar(context)
        Nube.pronto(context, 1)
        val lector = LectorService.conectado
        if (lector != null) lector.leerActivas() else LectorService.pedirReconexion(context)
    }

    @PluginMethod
    fun estado(call: PluginCall) {
        val energia = context.getSystemService(PowerManager::class.java)
        call.resolve(JSObject().apply {
            put("acceso", NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName))
            put("conectado", LectorService.conectado != null)
            put("bateria", energia.isIgnoringBatteryOptimizations(context.packageName))
            put("avisos", context.getSystemService(NotificationManager::class.java).areNotificationsEnabled())
            put("servicio", VigiaService.activo)
            put("pausaHasta", Pausa.hasta(context).let { if (it == Pausa.SIN_HORA) -1L else it })
            put("android", Build.VERSION.SDK_INT)
            put("fabricante", Build.MANUFACTURER)
            put("version", context.packageManager.getPackageInfo(context.packageName, 0).versionName)
        })
    }

    private var nueva: Actualizador.Disponible? = null
    private var descargando = false

    /** Mira en los Releases si hay una versión más nueva que la instalada. */
    @PluginMethod
    fun buscarActualizacion(call: PluginCall) {
        val actual = context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "0"
        thread {
            try {
                val d = Actualizador.buscar(actual)
                nueva = d
                call.resolve(JSObject().apply {
                    put("hay", d != null)
                    put("actual", actual)
                    if (d != null) {
                        put("version", d.version)
                        put("notas", d.notas)
                        put("tamano", d.tamano)
                    }
                })
            } catch (e: Exception) {
                call.reject("No pude buscar actualizaciones: ${e.message}", e)
            }
        }
    }

    /** Descarga el APK nuevo y abre el instalador de Android (ahí se confirma con un toque). */
    @PluginMethod
    fun instalarActualizacion(call: PluginCall) {
        val d = nueva ?: return call.reject("Primero busca la actualización")
        if (!context.packageManager.canRequestPackageInstalls()) {
            // Primera vez: Android pide permitir instalar desde esta app.
            val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, miPaquete())
            try { activity.startActivity(intent) } catch (e: Exception) { return call.reject("No pude abrir el permiso de instalación", e) }
            return call.resolve(JSObject().put("permiso", false))
        }
        if (descargando) return call.reject("Ya se está descargando")
        descargando = true
        thread {
            try {
                val apk = Actualizador.descargar(context, d.url) { p -> notifyListeners("descarga", JSObject().put("porcentaje", p)) }
                val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apk)
                val intent = Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                activity.runOnUiThread {
                    try {
                        activity.startActivity(intent)
                        call.resolve(JSObject().put("permiso", true))
                    } catch (e: Exception) {
                        call.reject("No pude abrir el instalador", e)
                    }
                }
            } catch (e: Exception) {
                call.reject("No pude actualizar: ${e.message}", e)
            } finally {
                descargando = false
            }
        }
    }

    private fun abrir(call: PluginCall, intent: Intent) {
        try {
            activity.startActivity(intent)
            call.resolve()
        } catch (e: Exception) {
            call.reject("No se pudo abrir esa pantalla en este celular", e)
        }
    }

    private fun miPaquete() = Uri.parse("package:${context.packageName}")

    @PluginMethod
    fun abrirAcceso(call: PluginCall) = abrir(call, Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))

    @PluginMethod
    fun abrirInfoApp(call: PluginCall) = abrir(call, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, miPaquete()))

    @PluginMethod
    fun pedirBateria(call: PluginCall) =
        abrir(call, Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, miPaquete()))

    @PluginMethod
    fun pedirAvisos(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("avisos") != PermissionState.GRANTED) {
            requestPermissionForAlias("avisos", call, "avisosListo")
        } else {
            abrir(call, Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
        }
    }

    @PermissionCallback
    private fun avisosListo(call: PluginCall) {
        VigiaService.arrancar(context)
        call.resolve()
    }

    @PluginMethod
    fun movimientos(call: PluginCall) {
        val desde = call.data.optLong("desde", 0)
        val hasta = call.data.optLong("hasta", Long.MAX_VALUE)
        call.resolve(JSObject().apply {
            put("lista", base.marcarCredito(base.listar(desde, hasta)))
            put("porRevisar", base.marcarCredito(base.porRevisar()))
            val cuentas = base.cuentas()
            cuentas.tengo?.let { put("tengo", it) }
            cuentas.debo?.let { put("debo", it) }
            put("tarjetas", JSArray().also { a ->
                base.tarjetas().forEach { a.put(JSObject().put("numero", it.numero).put("cuenta", it.cuenta).put("credito", it.credito)) }
            })
            put("tarjetasNuevas", JSArray().also { a ->
                base.tarjetasNuevas().forEach { (n, aviso) -> a.put(JSObject().put("numero", n).put("aviso", aviso)) }
            })
            put("pendientes", base.pendientes())
            put("prestamos", base.prestamos())
            put("fijos", base.fijos())
            put("fijosSugeridos", JSArray().also { a ->
                base.fijosSugeridos().forEach { s ->
                    a.put(JSObject().put("clave", s.clave).put("nombre", s.comercio).put("monto", s.monto)
                        .put("veces", s.veces).put("q", JSArray(s.quincenas)))
                }
            })
            put("transporte", base.transporte())
            put("rubros", base.rubros())
            put("listas", base.listas())
            put("plan", base.plan())
            put("saldos", JSObject().also { o -> cuentas.saldos.forEach { (c, v) -> o.put(c, v) } })
        })
    }

    @PluginMethod
    fun corregir(call: PluginCall) {
        val id = call.data.optLong("id", -1)
        val tipo = call.getString("tipo")
        if (id < 0 || tipo !in Clasificador.TIPOS) return call.reject("Datos incompletos")
        val v = ContentValues().apply {
            put("tipo", tipo)
            put("comercio", call.getString("comercio")?.ifBlank { null })
            put("nota", call.getString("nota")?.ifBlank { null })
            if (call.data.has("monto") && !call.data.isNull("monto")) put("monto", call.data.getLong("monto"))
            else putNull("monto")
            put("revisar", 0)
            put("corregido", 1)
            if (call.getBoolean("noDuplicado", false) == true) putNull("duplicado_de")
            call.getBoolean("credito")?.let { put("credito", if (it) 1 else 0) }
            // Cada dato va solo con su tipo; si cambias el tipo, se limpia.
            put("fijo", if (tipo == Clasificador.COMPRA) call.getString("fijo")?.ifBlank { null } else null)
            put("cobrar", if (tipo == Clasificador.PRESTAMO) call.getString("cobrar")?.ifBlank { null } else null)
            val prestado = call.data.optLong("prestamo", 0)
            if (tipo == Clasificador.COBRO_PRESTAMO && prestado > 0) put("prestamo", prestado) else putNull("prestamo")
            if (call.data.has("rubroPropio")) put("rubro_propio", Rubros.nombre(call.getString("rubroPropio").orEmpty()).ifEmpty { null })
        }
        base.writableDatabase.update("movimientos", v, "id=?", arrayOf(id.toString()))
        // Si este movimiento era el pago de un gasto pendiente, ese pendiente se cierra.
        call.data.optLong("pendiente", 0).takeIf { it > 0 }?.let { base.quitarPendiente(it) }
        call.resolve()
        Nube.pronto(context)
    }

    @PluginMethod
    fun cobrarEfectivo(call: PluginCall) {
        if (!base.cobrarEnEfectivo(call.data.optLong("id", -1))) return call.reject("Ese préstamo ya está pago")
        call.resolve()
        Nube.pronto(context)
    }

    @PluginMethod
    fun marcarQuincena(call: PluginCall) {
        val id = call.data.optLong("id", -1)
        if (id < 0) return call.reject("Datos incompletos")
        base.marcarQuincena(id, Fijos.marca(call.getString("quincena")))
        call.resolve()
        Nube.pronto(context)
    }

    @PluginMethod
    fun aceptarFijoSugerido(call: PluginCall) {
        val q = call.getArray("q") ?: return call.reject("Falta la quincena")
        val nombre = call.getString("nombre")?.trim().orEmpty()
        val monto = call.data.optLong("monto", 0)
        if (nombre.isEmpty() || monto <= 0) return call.reject("Datos incompletos")
        base.guardarFijo(nombre, monto, (0 until q.length()).map { q.getInt(it) })
        Nube.pronto(context)
        call.resolve()
    }

    @PluginMethod
    fun ignorarFijoSugerido(call: PluginCall) {
        base.ignorarFijoSugerido(call.getString("clave") ?: return call.reject("Falta la clave"))
        call.resolve()
    }

    @PluginMethod
    fun guardarFijos(call: PluginCall) {
        val lista = call.getArray("lista") ?: return call.reject("Falta la lista")
        base.guardarAjuste("fijos", lista.toString())
        Nube.pronto(context)
        call.resolve()
    }

    /** Aprende (o cambia) en qué rubro va todo lo que compres en un comercio. Rubro vacío = olvidarlo. */
    @PluginMethod
    fun guardarRubro(call: PluginCall) {
        val comercio = call.getString("comercio")?.trim().orEmpty()
        if (Rubros.clave(comercio).isEmpty()) return call.reject("Falta el comercio")
        base.guardarRubro(comercio, call.getString("rubro")?.trim().orEmpty())
        Nube.pronto(context)
        call.resolve()
    }

    @PluginMethod
    fun guardarListas(call: PluginCall) {
        val listas = call.getArray("listas") ?: return call.reject("Faltan las listas")
        base.guardarAjuste("listas", listas.toString())
        Nube.pronto(context)
        call.resolve()
    }

    @PluginMethod
    fun guardarPlan(call: PluginCall) {
        val plan = call.getObject("plan") ?: return call.reject("Falta el plan")
        base.guardarAjuste("plan", plan.toString())
        Nube.pronto(context)
        call.resolve()
    }

    @PluginMethod
    fun guardarTransporte(call: PluginCall) {
        val o = org.json.JSONObject()
            .put("estudiantil", call.data.optLong("estudiantil", 0))
            .put("personal", call.data.optLong("personal", 0))
            .put("usa", if (call.getString("usa") == "personal") "personal" else "estudiantil")
            .put("dias", call.data.optInt("dias", 0).coerceIn(0, 7))
        base.guardarAjuste("transporte", o.toString())
        Nube.pronto(context)
        call.resolve()
    }

    /** Guarda lo que tienes y/o lo que debes hoy; desde ahora se suma y resta sobre eso. */
    @PluginMethod
    fun fijarSaldo(call: PluginCall) {
        val ahora = System.currentTimeMillis().toString()
        for ((campo, clave) in Saldo.CUENTAS.map { it to "saldo_$it" } + ("debo" to "deuda")) {
            if (!call.data.has(campo)) continue
            val valor = call.data.optLong(campo, -1)
            if (valor < 0) return call.reject("Escribe un valor válido")
            base.guardarAjuste("${clave}_base", valor.toString())
            base.guardarAjuste("${clave}_fecha", ahora)
        }
        call.resolve()
        Nube.pronto(context)
    }

    /** Ingreso o gasto que ningún banco avisa (efectivo). */
    @PluginMethod
    fun agregar(call: PluginCall) {
        val tipo = call.getString("tipo")
        val monto = call.data.optLong("monto", 0)
        if (monto <= 0 || tipo !in listOf(Clasificador.INGRESO, Clasificador.COMPRA)) return call.reject("Escribe un valor")
        val nombre = call.getString("comercio")?.trim().orEmpty()
        val ahora = System.currentTimeMillis()
        base.anotar(tipo!!, monto, nombre, ahora, Fijos.marca(call.getString("quincena")))
        Nube.pronto(context)
        call.resolve()
    }

    @PluginMethod
    fun agregarPendiente(call: PluginCall) {
        val nombre = call.getString("nombre")?.trim().orEmpty()
        val monto = call.data.optLong("monto", 0)
        if (nombre.isEmpty() || monto <= 0) return call.reject("Escribe de qué es y el valor")
        base.agregarPendiente(nombre, monto, call.getString("cuando")?.trim().orEmpty())
        Nube.pronto(context)
        call.resolve()
    }

    /** Saca un pendiente; si se pagó en efectivo, queda anotado como gasto. */
    @PluginMethod
    fun resolverPendiente(call: PluginCall) {
        val p = base.quitarPendiente(call.data.optLong("id", -1)) ?: return call.reject("Ese pendiente ya no está")
        if (call.data.optBoolean("efectivo")) {
            base.anotar(Clasificador.COMPRA, p.getLong("monto"), p.getString("nombre"), System.currentTimeMillis())
        }
        Nube.pronto(context)
        call.resolve()
    }

    @PluginMethod
    fun importarFactura(call: PluginCall) {
        try {
            val mensaje = Factura.importar(context, call.getString("texto") ?: "")
            call.resolve(JSObject().put("mensaje", mensaje))
        } catch (e: Exception) {
            call.reject(e.message ?: "No pude leer la factura")
        }
        Nube.pronto(context)
    }

    @PluginMethod
    fun borrar(call: PluginCall) {
        val id = call.data.optLong("id", -1).toString()
        val db = base.writableDatabase
        db.execSQL("UPDATE movimientos SET duplicado_de=NULL WHERE duplicado_de=?", arrayOf(id))
        db.delete("movimientos", "id=?", arrayOf(id))
        call.resolve()
        Nube.pronto(context)
    }

    @PluginMethod
    fun simular(call: PluginCall) {
        val paquete = call.getString("paquete") ?: return call.reject("Falta la app")
        val titulo = call.getString("titulo") ?: ""
        val texto = call.getString("texto") ?: ""
        if (!Clasificador.paquetePermitido(paquete)) return call.reject("App no permitida")
        val ahora = System.currentTimeMillis()
        val guardado = Registro.guardar(context, paquete, "prueba", titulo, texto, ahora, prueba = true)
        call.resolve(JSObject().put("guardado", guardado))
    }

    @PluginMethod
    fun borrarPruebas(call: PluginCall) {
        base.writableDatabase.delete("movimientos", "prueba=1", null)
        call.resolve()
    }

    @PluginMethod
    fun leerAjustes(call: PluginCall) {
        call.resolve(JSObject().put("cuentasPropias", base.ajuste("cuentas_propias") ?: "")
            .put("cuatroPorMil", base.cobraCuatroPorMil())
            )
    }

    /** Activa o apaga el 4x1000 que Nu descuenta de cada salida. */
    @PluginMethod
    fun guardarCuatroPorMil(call: PluginCall) {
        base.guardarAjuste("gmf_nu", if (call.getBoolean("activo", true) == true) "1" else "0")
        call.resolve()
        Nube.pronto(context)
    }

    @PluginMethod
    fun guardarAjustes(call: PluginCall) {
        base.guardarAjuste("cuentas_propias", call.getString("cuentasPropias") ?: "")
        base.reclasificar()
        call.resolve()
        Nube.pronto(context)
    }
}
