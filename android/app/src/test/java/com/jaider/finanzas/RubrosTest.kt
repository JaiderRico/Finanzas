package com.jaider.finanzas

import org.junit.Assert.assertEquals
import org.junit.Test

class RubrosTest {
    @Test fun laClaveIgnoraMayusculasTildesYPuntos() {
        assertEquals("comercial inventada 7 s a s", Rubros.clave("  COMERCIAL  Inventada 7 S.A.S. "))
        assertEquals("panaderia demo", Rubros.clave("Panadería Demo"))
    }

    @Test fun elRubroConocidoSeEscribeIgualYElNuevoConMayuscula() {
        assertEquals("Supermercado", Rubros.nombre(" supermercado "))
        assertEquals("Mascotas", Rubros.nombre("mascotas"))
    }

    @Test fun ponerCambiaLaReglaDelMismoComercioSinRepetirla() {
        var reglas = Rubros.poner(emptyList(), "Comercial Inventada 7", "supermercado")
        assertEquals(listOf(Rubros.Regla("Comercial Inventada 7", "Supermercado")), reglas)
        reglas = Rubros.poner(reglas, "COMERCIAL INVENTADA 7", "Hogar")
        assertEquals(listOf(Rubros.Regla("COMERCIAL INVENTADA 7", "Hogar")), reglas)
        reglas = Rubros.poner(reglas, "Tienda Demo", "Ocio")
        assertEquals(2, reglas.size)
    }

    @Test fun rubroVacioQuitaLaRegla() {
        val reglas = Rubros.poner(Rubros.poner(emptyList(), "Tienda Demo", "Ocio"), "Otra Demo", "Hogar")
        assertEquals(listOf(Rubros.Regla("Otra Demo", "Hogar")), Rubros.poner(reglas, "tienda demo", " "))
    }
}
