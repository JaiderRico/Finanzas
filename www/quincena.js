'use strict';
// Cuentas de la quincena: qué ventana es, en qué rubro cae cada compra y qué fijos ya se pagaron.
// Sin pantalla: se prueba con `node --test herramientas/quincena.test.js`.
(function (raiz) {
  const ultimoDia = (a, m) => new Date(a, m + 1, 0).getDate();

  // Quincena del 15: del 15 al día antes del último del mes. Quincena del 30: del último día al 14 del mes siguiente.
  function ventana(q) {
    const fin = ultimoDia(q.anio, q.mes);
    if (q.q === 15) return { desde: new Date(q.anio, q.mes, 15), hasta: new Date(q.anio, q.mes, fin) };
    return { desde: new Date(q.anio, q.mes, fin), hasta: new Date(q.anio, q.mes + 1, 15) };
  }

  function quincenaDe(fecha) {
    const d = new Date(fecha);
    const a = d.getFullYear();
    const m = d.getMonth();
    if (d.getDate() >= 15 && d.getDate() < ultimoDia(a, m)) return { anio: a, mes: m, q: 15 };
    if (d.getDate() >= 15) return { anio: a, mes: m, q: 30 };
    const antes = new Date(a, m - 1, 1);
    return { anio: antes.getFullYear(), mes: antes.getMonth(), q: 30 };
  }

  function mover(q, paso) {
    if (paso > 0) {
      if (q.q === 15) return { ...q, q: 30 };
      const sig = new Date(q.anio, q.mes + 1, 1);
      return { anio: sig.getFullYear(), mes: sig.getMonth(), q: 15 };
    }
    if (q.q === 30) return { ...q, q: 15 };
    const antes = new Date(q.anio, q.mes - 1, 1);
    return { anio: antes.getFullYear(), mes: antes.getMonth(), q: 30 };
  }

  const igual = (a, b) => a.anio === b.anio && a.mes === b.mes && a.q === b.q;

  const normal = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const capital = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

  // Palabras con las que se reconoce un fijo: su nombre completo y su última palabra larga.
  function clavesFijo(f) {
    const nombre = normal(f.nombre).trim();
    const palabras = nombre.split(/[^a-z0-9ñ]+/).filter((p) => p.length >= 5);
    return [nombre, palabras[palabras.length - 1]].filter(Boolean);
  }

  // "Factura: comida · 2 x Arroz (5000) · Leche" → { categoria: 'comida', items: [...] }
  function leerNota(nota) {
    const texto = String(nota || '');
    if (!texto.startsWith('Factura: ')) return { categoria: '', items: [] };
    const partes = texto.slice(9).split(' · ').map((p) => p.trim()).filter(Boolean);
    let categoria = '';
    if (partes.length > 1 && !/\(\d+\)$/.test(partes[0])) categoria = partes.shift();
    const items = partes.map((p) => {
      const v = p.match(/^(.*?)\s*\((\d+)\)$/);
      return v ? { nombre: v[1], valor: Number(v[2]) } : { nombre: p, valor: 0 };
    });
    return { categoria, items };
  }

  const PALABRAS = [
    ['Comida', /mercado|exito|\bd1\b|\bara\b|jumbo|carulla|olimpica|rappi|restaurante|almuerzo|panaderia|comida|frutas|carniceria|ifood|domicilio/],
    ['Transporte', /metro|civica|uber|didi|taxi|cabify|indriver|bus\b|pasaje/]
  ];

  const textoDe = (m) => normal([m.comercio, m.titulo, m.nota].filter(Boolean).join(' '));

  // Devuelve { rubro, fijo } para una compra. fijo es el índice del gasto fijo con el que coincide.
  function rubroDe(m, fijos) {
    const t = textoDe(m);
    const i = (fijos || []).findIndex((f) => clavesFijo(f).some((c) => t.includes(c)));
    if (i >= 0) return { rubro: 'Gastos fijos', fijo: i };
    const { categoria } = leerNota(m.nota);
    if (categoria) {
      const c = normal(categoria);
      const conocido = PALABRAS.find(([n]) => normal(n) === c);
      return { rubro: conocido ? conocido[0] : capital(categoria.trim()), fijo: -1 };
    }
    const p = PALABRAS.find(([, r]) => r.test(t));
    return { rubro: p ? p[0] : 'Otros', fijo: -1 };
  }

  const cuenta = (m) => !m.duplicado_de && !m.prueba;

  // Todo lo de la quincena, listo para pintar.
  function resumen({ lista, fijos, pasajes, q }) {
    lista = lista || [];
    fijos = (fijos || []).filter((f) => (f.q || []).includes(q));
    const compras = lista.filter((m) => m.tipo === 'compra' && cuenta(m) && m.monto > 0);
    const llego = lista.filter((m) => m.tipo === 'ingreso' && cuenta(m) && m.monto > 0).reduce((t, m) => t + m.monto, 0);
    const rubros = new Map();
    const pagado = fijos.map(() => 0);
    for (const m of compras) {
      const r = rubroDe(m, fijos);
      if (r.fijo >= 0) pagado[r.fijo] += m.monto;
      if (!rubros.has(r.rubro)) rubros.set(r.rubro, { nombre: r.rubro, total: 0, movs: [] });
      const g = rubros.get(r.rubro);
      g.total += m.monto;
      g.movs.push({ ...m, fijoNombre: r.fijo >= 0 ? fijos[r.fijo].nombre : '', items: leerNota(m.nota).items });
    }
    const gastado = compras.reduce((t, m) => t + m.monto, 0);
    const orden = [...rubros.values()].sort((a, b) => (a.nombre === 'Otros') - (b.nombre === 'Otros') || b.total - a.total);
    for (const r of orden) r.movs.sort((a, b) => b.monto - a.monto);
    const estadoFijos = fijos.map((f, i) => ({ nombre: f.nombre, monto: f.monto, pagado: pagado[i], listo: pagado[i] > 0 }));
    const faltaFijos = estadoFijos.filter((f) => !f.listo).reduce((t, f) => t + f.monto, 0);
    pasajes = pasajes || 0;
    return { llego, gastado, rubros: orden, fijos: estadoFijos, faltaFijos, pasajes, libre: llego - gastado - faltaFijos - pasajes };
  }

  raiz.Quincena = { ventana, quincenaDe, mover, igual, normal, leerNota, rubroDe, resumen };
  if (typeof module === 'object' && module.exports) module.exports = raiz.Quincena;
})(typeof window === 'object' ? window : globalThis);
