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

  // ---- Ingresos marcados: a cuál quincena pertenece la plata, aunque llegue otro día ----
  // Se guarda como '2025-01-15' o '2025-01-30'; 'no' = dijiste que no es de la quincena; vacío = sin marcar.
  const codigo = (q) => `${q.anio}-${String(q.mes + 1).padStart(2, '0')}-${q.q}`;
  function deCodigo(t) {
    const p = /^(\d{4})-(\d{2})-(15|30)$/.exec(t || '');
    return p ? { anio: +p[1], mes: +p[2] - 1, q: +p[3] } : null;
  }
  const ingresoValido = (m) => m.tipo === 'ingreso' && !m.duplicado_de && !m.prueba && m.monto > 0;
  const marcados = (lista, q) => (lista || []).filter((m) => ingresoValido(m) && m.quincena === codigo(q));

  // Desde cuándo corre una quincena: su fecha normal, o antes si la plata llegó antes.
  function inicio(lista, q) {
    const normal = ventana(q).desde;
    const tope = ventana(mover(q, -1)).desde.getTime();
    const llego = Math.min(...marcados(lista, q).map((m) => m.fecha));
    if (!(llego < normal.getTime())) return normal;
    const d = new Date(Math.max(llego, tope));
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  const ventanaReal = (lista, q) => ({ desde: inicio(lista, q), hasta: inicio(lista, mover(q, 1)) });

  // La quincena que estás viviendo: la del calendario, o la siguiente si ya te la pagaron.
  function vigente(lista, hoy) {
    const q = quincenaDe(hoy);
    const sig = mover(q, 1);
    return marcados(lista, sig).length && inicio(lista, sig) <= hoy ? sig : q;
  }

  // Lo que cuenta en una quincena: los ingresos marcados van con la suya; lo demás, por la fecha.
  function movimientosDe(lista, q) {
    const { desde, hasta } = ventanaReal(lista, q);
    return (lista || []).filter((m) => {
      const suya = m.tipo === 'ingreso' && deCodigo(m.quincena);
      return suya ? igual(suya, q) : m.fecha >= desde.getTime() && m.fecha < hasta.getTime();
    });
  }

  // Las quincenas a las que puede pertenecer un ingreso y la más probable: la de fecha más cercana,
  // o la siguiente si la actual ya tiene su pago.
  function opcionesDe(lista, m) {
    const q = quincenaDe(m.fecha);
    const sig = mover(q, 1);
    const otra = marcados(lista, q).some((x) => x.id !== m.id && x.fecha <= m.fecha);
    const cerca = ventana(sig).desde - m.fecha < m.fecha - ventana(q).desde;
    return { opciones: [mover(q, -1), q, sig], probable: otra || cerca ? sig : q };
  }

  // El ingreso reciente que parece un pago y no has dicho si es de la quincena. referencia: lo que sueles recibir.
  function porMarcar(lista, hoy, referencia) {
    const minimo = referencia > 0 ? referencia * 0.5 : 200000;
    return (lista || []).filter((m) => ingresoValido(m) && !m.quincena && m.monto >= minimo && m.fecha >= hoy - 20 * 864e5)
      .sort((a, b) => b.fecha - a.fecha)[0] || null;
  }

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
    ['Supermercado', /supermercado|\bmercado\b(?! (pago|libre))|\bexito\b|\bd1\b|\bara\b|jumbo|carulla|olimpica|makro|\bisimo\b|surtimax|euro supermercados/],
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
    // El rubro de esa sola compra manda sobre todo lo demás.
    if (m.rubro_propio) return { rubro: nombreRubro(m.rubro_propio), fijo: -1, origen: 'propio' };
    const t = textoDe(m);
    // Si dijiste de cuál gasto fijo es, no se adivina.
    if (m.fijo) return { rubro: 'Gastos fijos', fijo: (fijos || []).findIndex((f) => normal(f.nombre) === normal(m.fijo)), origen: 'fijo' };
    const i = (fijos || []).findIndex((f) => clavesFijo(f).some((c) => t.includes(c)));
    if (i >= 0) return { rubro: 'Gastos fijos', fijo: i, origen: 'fijo' };
    // El banco a veces avisa con otro nombre: también vale si pagaste exactamente lo mismo.
    // Con valores redondos no, porque cualquier compra podría coincidir.
    const v = m.monto % 1000 ? (fijos || []).findIndex((f) => f.monto === m.monto) : -1;
    if (v >= 0) return { rubro: 'Gastos fijos', fijo: v, origen: 'fijo' };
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

  // Cuánto va en cada rubro: [{ nombre, veces, total }], el de más plata primero.
  function porRubro(lista, fijos, reglas) {
    const grupos = new Map();
    for (const m of (lista || []).filter((x) => x.tipo === 'compra' && cuenta(x))) {
      const nombre = rubroDe(m, fijos, reglas).rubro;
      const g = grupos.get(nombre) || { nombre, veces: 0, total: 0 };
      g.veces += 1;
      g.total += m.monto || 0;
      grupos.set(nombre, g);
    }
    return [...grupos.values()].sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));
  }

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

  // Lo que está a la vez como fijo sin pagar y como pendiente: se debe una sola vez. Devuelve cuánto sobra.
  function repetido(faltan, pendientes) {
    const libres = [...(faltan || [])];
    return (pendientes || []).reduce((t, p) => {
      const nombre = normal(p.nombre);
      const i = libres.findIndex((f) => clavesFijo(f).some((c) => nombre.includes(c)));
      return i < 0 ? t : t + Math.min(libres.splice(i, 1)[0].monto, p.monto || 0);
    }, 0);
  }

  // Resta cada devolución de la compra que devuelve, para que ese gasto no cuente. La compra guarda en
  // «devuelto» cuánto volvió. Busca, hasta 60 días atrás: mismo valor y mismo medio de pago; mismo valor;
  // o una compra cuya factura trae un producto de ese valor (te devolvieron solo una parte).
  function conDevoluciones(lista) {
    const copia = (lista || []).map((m) => ({ ...m }));
    const sirve = (m) => !m.duplicado_de && !m.prueba && m.monto > 0;
    const vuelven = copia.filter((m) => m.tipo === 'devolucion' && sirve(m)).sort((a, b) => a.fecha - b.fecha);
    for (const d of vuelven) {
      const antes = copia.filter((m) => m.tipo === 'compra' && sirve(m) && m.fecha <= d.fecha && d.fecha - m.fecha <= 60 * 864e5)
        .sort((a, b) => b.fecha - a.fecha);
      const c = antes.find((m) => m.monto === d.monto && !!m.esCredito === !!d.esCredito) ||
        antes.find((m) => m.monto === d.monto) ||
        antes.find((m) => m.monto > d.monto && (m.nota || '').includes(`(${d.monto})`));
      if (!c) continue;
      c.monto -= d.monto;
      c.devuelto = (c.devuelto || 0) + d.monto;
      d.deCompra = c.comercio || 'una compra';
    }
    return copia;
  }

  // Todo lo de la quincena, listo para pintar.
  // Las compras con tarjeta de crédito son gasto el día que compras; los pagos a la tarjeta no son gasto
  // (si lo fueran, esa compra se contaría dos veces).
  function resumen({ lista, antes, fijos, pasajes, q, reglas }) {
    lista = lista || [];
    const otra = q === 15 ? 30 : 15;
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
    // Un fijo de esta quincena que pagaste por adelantado en la anterior (marcado a mano) ya no se debe.
    fijos.forEach((f, i) => {
      if (f.q.includes(otra)) return;
      pagado[i] += suma((antes || []).filter((m) => esCompra(m) && normal(m.fijo) === normal(f.nombre)));
    });
    const elegidos = new Set([...compras, ...(antes || []).filter(esCompra)].map((m) => normal(m.fijo)).filter(Boolean));
    const de = (tipo) => suma(lista.filter((m) => m.tipo === tipo && cuenta(m) && m.monto > 0));
    // Lo prestado no es gasto, pero mientras no te lo paguen no lo tienes.
    const prestado = de('prestamo') - de('cobro_prestamo');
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
      const estado = pagado[i] && elegidos.has(normal(f.nombre)) ? 'pagado' : estadoFijo(f.monto, pagado[i]);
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
      prestado,
      libre: llego - gastado - faltaFijos - faltaPasajes - prestado,
      tarjeta: { compras: porFecha(conTarjeta), comprado: suma(conTarjeta), pagos: porFecha(pagos), pagado: suma(pagos) },
      debito: { movs: porFecha(debito), total: suma(debito) },
      efectivo: { movs: porFecha(efectivo), total: suma(efectivo) }
    };
  }

  raiz.Quincena = { codigo, deCodigo, marcados, ventanaReal, vigente, movimientosDe, opcionesDe, porMarcar, ventana, quincenaDe, mover, igual, normal, clave, leerNota, RUBROS, rubroDe, porRubro, sinRubro, ponerRegla, estadoFijo, repetido, conDevoluciones, resumen };
  if (typeof module === 'object' && module.exports) module.exports = raiz.Quincena;
})(typeof window === 'object' ? window : globalThis);
