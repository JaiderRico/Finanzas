package com.jaider.finanzas

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Tras reiniciar el celular (o actualizar la app) vuelve a activar la lectura. */
class ArranqueReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        Pausa.programar(context)
        VigiaService.arrancar(context)
        ResumenReceiver.programar(context)
        LectorService.pedirReconexion(context)
    }
}
