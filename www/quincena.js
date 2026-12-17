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

  // Rubros que se ofrecen al preguntar. Comida = restaurantes y domicilios; Supermercado = mercado de la casa.
  const RUBROS = ['Supermercado', 'Comida', 'Transporte', 'Salud', 'Hogar', 'Ocio', 'Otros'];

  // Reglas genéricas por palabra. Lo que la app no reconoce lo pregunta y lo aprende (ver reglas).
  const PALABRAS = [
    ['Supermercado', /supermercado|\bmercado\b|\bexito\b|\bd1\b|\bara\b|jumbo|carulla|olimpica|makro|\bisimo\b|surtimax|euro supermercados/],
    ['Comida', /rappi|restaurante|almuerzo|panaderia|comida|ifood|domicilio|pizzeria|hamburguesa|asadero|cafeteria/],
    ['Transporte', /\bmetro\b|civica|uber|didi|taxi|cabify|indriver|\bbus\b|pasaje/],
    ['Salud', /drogueria|farmacia/]
  ];
  // Las recargas de la cívica pagan los pasajes que se estiman con la tarifa.
  const RECARGA = /\bmetro\b|civica/;

  // "COMERCIALIZADORA  20 S.A.S." → "comercializadora 20 s a s": así se compara un comercio con una regla.
  const clave = (t) => normal(t).replace(/[^a-z0-9ñ]+/g, ' ').trim();
  const contiene = (texto, c) => c.length >= 2 && ` ${texto} `.includes(` ${c} `);

  // Rubro aprendido para un comercio (la regla más larga que encaje), o ''.
  function rubroAprendido(m, reglas) {
    const t = clave(m.comercio || m.titulo);
    if (!t) return '';
    let mejor = null;
    for (const r of reglas || []) {
      const c = clave(r.comercio);
      if (r.rubro && contiene(t, c) && (!mejor || c.length > clave(mejor.comercio).length)) mejor = r;
    }
    return mejor ? String(mejor.rubro).trim() : '';
  }

  const textoDe = (m) => normal([m.comercio, m.titulo, m.nota].filter(Boolean).join(' '));
  const nombreRubro = (r) => RUBROS.find((n) => normal(n) === normal(r)) || capital(String(r).trim());

  // Devuelve { rubro, fijo, origen } para una compra. fijo es el índice del gasto fijo con el que coincide.
  // origen: 'fijo', 'aprendido', 'factura', 'palabra' o '' (no se supo: va a Otros y se puede preguntar).
  function rubroDe(m, fijos, reglas) {
    const t = textoDe(m);
    const i = (fijos || []).findIndex((f) => clavesFijo(f).some((c) => t.includes(c)));
    if (i >= 0) return { rubro: 'Gastos fijos', fijo: i, origen: 'fijo' };
    const aprendido = rubroAprendido(m, reglas);
    if (aprendido) return { rubro: nombreRubro(aprendido), fijo: -1, origen: 'aprendido' };
    const { categoria } = leerNota(m.nota);
    if (categoria) return { rubro: nombreRubro(categoria), fijo: -1, origen: 'factura' };
    const p = PALABRAS.find(([, r]) => r.test(t));
    return p ? { rubro: p[0], fijo: -1, origen: 'palabra' } : { rubro: 'Otros', fijo: -1, origen: '' };
  }

  const cuenta = (m) => !m.duplicado_de && !m.prueba;
  const esCompra = (m) => m.tipo === 'compra' && cuenta(m) && m.monto > 0;
  const suma = (l) => l.reduce((t, m) => t + m.monto, 0);

  // Comercios que la app no sabe en qué rubro poner: [{ comercio, veces, total }], el de más plata primero.
  function sinRubro(lista, fijos, reglas) {
    const vistos = new Map();
    for (const m of (lista || []).filter(esCompra)) {
      const nombre = String(m.comercio || '').trim();
      if (!nombre || rubroDe(m, fijos, reglas).origen) continue;
      const k = clave(nombre);
      if (!k) continue;
      const v = vistos.get(k) || { comercio: nombre, veces: 0, total: 0 };
      v.veces += 1;
      v.total += m.monto;
      vistos.set(k, v);
    }
    return [...vistos.values()].sort((a, b) => b.total - a.total);
  }

  // Pone o cambia la regla de un comercio (sin repetir el mismo comercio). Rubro vacío = borrarla.
  function ponerRegla(reglas, comercio, rubro) {
    const k = clave(comercio);
    const resto = (reglas || []).filter((r) => clave(r.comercio) !== k);
    rubro = String(rubro || '').trim();
    return k && rubro ? [...resto, { comercio: String(comercio).trim(), rubro: nombreRubro(rubro) }] : resto;
  }

  // Un fijo cuenta como pagado si lo pagado está dentro de ±10 % de lo planeado.
  function estadoFijo(monto, pagado) {
    if (!pagado) return 'falta';
    return Math.abs(pagado - monto) <= monto * 0.1 ? 'pagado' : 'distinto';
  }

  // Todo lo de la quincena, listo para pintar.
  // Las compras con tarjeta de crédito son gasto el día que compras; los pagos a la tarjeta no son gasto
  // (si lo fueran, esa compra se contaría dos veces).
  function resumen({ lista, fijos, pasajes, q, reglas }) {
    lista = lista || [];
    fijos = (fijos || []).filter((f) => (f.q || []).includes(q));
    const compras = lista.filter(esCompra);
    const llego = suma(lista.filter((m) => m.tipo === 'ingreso' && cuenta(m) && m.monto > 0));
    const rubros = new Map();
    const pagado = fijos.map(() => 0);
    const recargas = [];
    for (const m of compras) {
      const r = rubroDe(m, fijos, reglas);
      if (r.fijo >= 0) pagado[r.fijo] += m.monto;
      if (r.fijo < 0 && RECARGA.test(clave(m.comercio || m.titulo))) recargas.push(m);
      if (!rubros.has(r.rubro)) rubros.set(r.rubro, { nombre: r.rubro, total: 0, movs: [] });
      const g = rubros.get(r.rubro);
      g.total += m.monto;
      g.movs.push({ ...m, rubro: r.rubro, fijoNombre: r.fijo >= 0 ? fijos[r.fijo].nombre : '', items: leerNota(m.nota).items });
    }
    const gastado = suma(compras);
    const orden = [...rubros.values()].sort((a, b) => (a.nombre === 'Otros') - (b.nombre === 'Otros') || b.total - a.total);
    for (const r of orden) r.movs.sort((a, b) => b.monto - a.monto);
    const conRubro = (m) => ({ ...m, rubro: rubroDe(m, fijos, reglas).rubro });

    // Las tres cajas: tarjeta de crédito, débito y efectivo (la plata en cuentas sale de los saldos).
    const conTarjeta = compras.filter((m) => m.esCredito).map(conRubro);
    const efectivo = compras.filter((m) => !m.esCredito && m.paquete === 'manual').map(conRubro);
    const debito = compras.filter((m) => !m.esCredito && m.paquete !== 'manual').map(conRubro);
    const pagos = lista.filter((m) => m.tipo === 'pago_tarjeta' && cuenta(m) && m.monto > 0);
    const porFecha = (l) => l.sort((a, b) => b.fecha - a.fecha);

    const estadoFijos = fijos.map((f, i) => {
      const estado = estadoFijo(f.monto, pagado[i]);
      return { nombre: f.nombre, monto: f.monto, pagado: pagado[i], estado, listo: estado === 'pagado' };
    });
    const faltaFijos = suma(estadoFijos.filter((f) => f.estado === 'falta'));
    // Pasajes: lo estimado con la tarifa, menos lo que ya recargaste. Si recargaste más, cuenta lo real (ya está en lo gastado).
    const estimado = pasajes || 0;
    const recargado = suma(recargas);
    const faltaPasajes = Math.max(0, estimado - recargado);
    return {
      llego, gastado, rubros: orden, fijos: estadoFijos, faltaFijos,
      pasajes: faltaPasajes, pasajesEstimado: estimado, recargado,
      libre: llego - gastado - faltaFijos - faltaPasajes,
      tarjeta: { compras: porFecha(conTarjeta), comprado: suma(conTarjeta), pagos: porFecha(pagos), pagado: suma(pagos) },
      debito: { movs: porFecha(debito), total: suma(debito) },
      efectivo: { movs: porFecha(efectivo), total: suma(efectivo) }
    };
  }

  raiz.Quincena = { ventana, quincenaDe, mover, igual, normal, clave, leerNota, RUBROS, rubroDe, sinRubro, ponerRegla, estadoFijo, resumen };
  if (typeof module === 'object' && module.exports) module.exports = raiz.Quincena;
})(typeof window === 'object' ? window : globalThis);
