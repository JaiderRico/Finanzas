package com.jaider.finanzas

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ActualizadorTest {
    @Test fun versionesSeComparanPorNumero() {
        assertTrue(Actualizador.esMasNueva("v1.3.0", "1.2.0"))
        assertTrue(Actualizador.esMasNueva("1.10.0", "1.9.9"))
        assertTrue(Actualizador.esMasNueva("2.0.0", "1.99.99"))
        assertTrue(Actualizador.esMasNueva("1.2.1", "1.2"))
    }

    @Test fun igualOMasVieja() {
        assertFalse(Actualizador.esMasNueva("v1.2.0", "1.2.0"))
        assertFalse(Actualizador.esMasNueva("1.2.0", "1.3.0"))
        assertFalse(Actualizador.esMasNueva("1.9.9", "1.10.0"))
    }
}
