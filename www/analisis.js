'use strict';
// Análisis de gastos, consejo de compra y precios. Sin pantalla: se prueba con
// `node --test herramientas/analisis.test.js`. Usa las reglas de quincena.js.
(function (raiz) {
  const Q = raiz.Quincena || (typeof require === 'function' ? require('./quincena.js') : null);
  const DIA = 864e5;
  const cuenta = (m) => !m.duplicado_de && !m.prueba;
  const esCompra = (m) => m.tipo === 'compra' && cuenta(m) && m.monto > 0;
  const esIngreso = (m) => m.tipo === 'ingreso' && cuenta(m) && m.monto > 0;
  const suma = (l) => l.reduce((t, m) => t + m.monto, 0);
  const inicioDia = (f) => { const d = new Date(f); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  // Días de calendario entre dos fechas (sin que estorbe el cambio de hora).
  const diasEntre = (a, b) => Math.round((inicioDia(b) - inicioDia(a)) / DIA);
  const diasDelMes = (mes) => new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const mismoMes = (f, mes) => { const d = new Date(f); return d.getFullYear() === mes.getFullYear() && d.getMonth() === mes.getMonth(); };
  const masMeses = (mes, n) => new Date(mes.getFullYear(), mes.getMonth() + n, 1);

  // Primer día con datos: antes de eso no se compara, porque la app todavía no estaba leyendo.
  const primerDato = (lista) => (lista || []).filter(cuenta).reduce((t, m) => Math.min(t, m.fecha), Infinity);

  // Un mes sirve para comparar si la app ya leía desde sus primeros días.
  const mesCompleto = (mes, desde) => desde < new Date(mes.getFullYear(), mes.getMonth(), 6).getTime();

  // Gasto acumulado día por día. Los días que faltan del mes actual quedan en null.
  function acumulado(lista, mes, hoy) {
    const n = diasDelMes(mes);
    const dias = new Array(n).fill(0);
    for (const m of lista.filter((x) => esCompra(x) && mismoMes(x.fecha, mes))) dias[new Date(m.fecha).getDate() - 1] += m.monto;
    const hasta = mismoMes(hoy, mes) ? hoy.getDate() : n;
    let t = 0;
    return { dias, linea: dias.map((v, i) => (i < hasta ? (t += v) : null)), hasta, total: suma(lista.filter((x) => esCompra(x) && mismoMes(x.fecha, mes))) };
  }

  // Gastos e ingresos de los últimos meses con datos, del más viejo al más nuevo.
  function porMes(lista, mes, cuantos = 6) {
    const desde = primerDato(lista);
    const salida = [];
    for (let i = cuantos - 1; i >= 0; i--) {
      const m = masMeses(mes, -i);
      if (masMeses(m, 1).getTime() <= desde) continue;
      const del = lista.filter((x) => mismoMes(x.fecha, m));
      salida.push({ mes: m, gasto: suma(del.filter(esCompra)), ingreso: suma(del.filter(esIngreso)), completo: mesCompleto(m, desde) });
    }
    return salida;
  }

  // Lo que sueles gastar por día, sin gastos fijos y sin compras fuera de lo normal (una nevera no es tu día a día).
  function gastoNormal(lista, fijos, reglas, hoy) {
    const desde = Math.max(primerDato(lista), inicioDia(hoy).getTime() - 60 * DIA);
    if (!Number.isFinite(desde)) return { porDia: null, dias: 0, limite: 0 };
    const dias = diasEntre(desde, hoy) + 1;
    const l = lista.filter((m) => esCompra(m) && m.fecha >= desde && m.fecha <= hoy.getTime() && Q.rubroDe(m, fijos, reglas).fijo < 0);
    const montos = l.map((m) => m.monto).sort((a, b) => a - b);
    const limite = Math.max(100000, 10 * (montos[Math.floor(montos.length / 2)] || 0));
    return { porDia: dias >= 7 && l.length ? Math.round(suma(l.filter((m) => m.monto <= limite)) / dias) : null, dias, limite };
  }

  // Ingreso de una quincena: el que escribiste o el promedio de las últimas con plata.
  function ingresoQuincena(lista, plan, hoy) {
    if (plan && plan.ingreso > 0) return plan.ingreso;
    const vals = [];
    for (let i = 0, q = Q.vigente(lista, hoy); i < 4; i++, q = Q.mover(q, -1)) {
      // Si marcaste el pago, cuenta solo ese: un regalo no sube lo que ganas.
      const v = suma(Q.marcados(lista, q)) || suma(Q.movimientosDe(lista, q).filter((m) => esIngreso(m) && m.quincena !== 'no'));
      if (v) vals.push(v);
    }
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  }

  // Cuándo te vuelve a llegar plata: la fecha que escribiste, si no ha pasado, o el inicio de la otra quincena.
  // vigente: la quincena que ya te pagaron, que puede ir adelante del calendario.
  function proximoPago(plan, hoy, vigente = Q.quincenaDe(hoy)) {
    const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec((plan && plan.proximo) || '');
    if (p) {
      const d = new Date(+p[1], +p[2] - 1, +p[3]);
      const falta = diasEntre(hoy, d);
      // Una fecha escrita para la quincena que ya llegó antes de tiempo no sirve.
      if (falta > 0 && falta <= 45 && d > Q.ventana(vigente).desde) return d;
    }
    return Q.ventana(Q.mover(vigente, 1)).desde;
  }

  // Lo que de verdad puedes gastar: lo que hay en cuentas menos todo lo que ya tiene dueño.
  function disponible({ tengo, debo, res, pendientes, plan, hoy, deHoy, vigente }) {
    plan = plan || {};
    const pago = proximoPago(plan, hoy, vigente);
    const dias = Math.max(1, diasEntre(hoy, pago));
    const abono = Math.max(0, (plan.abono || 0) - res.tarjeta.pagado);
    const partes = {
      fijos: res.faltaFijos,
      pasajes: res.pasajes,
      pendientes: (pendientes || []).reduce((t, p) => t + (p.monto || 0), 0),
      abono: debo == null ? abono : Math.min(abono, debo),
      colchon: plan.colchon || 0
    };
    const apartado = Object.values(partes).reduce((a, b) => a + b, 0);
    if (tengo == null) return { libre: null, partes, apartado, pago, dias, porDia: null, hoyQueda: null, gastadoHoy: 0 };
    const libre = tengo - apartado;
    // Lo de hoy: el cupo del día se calcula como estaba al empezar el día y se le resta lo gastado.
    const compras = (deHoy || []).filter(esCompra);
    const gastadoHoy = suma(compras);
    const deCuentas = suma(compras.filter((m) => !m.esCredito));
    const porDia = Math.max(0, Math.floor((libre + deCuentas) / dias));
    return { libre, partes, apartado, pago, dias, porDia, gastadoHoy, hoyQueda: porDia - gastadoHoy };
  }

  // Gasto de un mes por rubro, con el promedio de los meses completos de antes (hasta el mismo día del mes).
  function rubrosDelMes(lista, mes, fijos, reglas, hoy) {
    const actual = mismoMes(hoy, mes);
    const tope = actual ? hoy.getDate() : 31;
    const desde = primerDato(lista);
    const previos = [1, 2, 3].map((n) => masMeses(mes, -n)).filter((m) => mesCompleto(m, desde));
    const grupos = new Map();
    const de = (nombre) => {
      if (!grupos.has(nombre)) grupos.set(nombre, { nombre, total: 0, antes: 0, movs: [] });
      return grupos.get(nombre);
    };
    for (const m of lista.filter(esCompra)) {
      const enMes = mismoMes(m.fecha, mes);
      const previo = !enMes && new Date(m.fecha).getDate() <= tope && previos.some((p) => mismoMes(m.fecha, p));
      if (!enMes && !previo) continue;
      const r = Q.rubroDe(m, fijos, reglas);
      const g = de(r.rubro);
      if (previo) { g.antes += m.monto; continue; }
      g.total += m.monto;
      g.movs.push({ ...m, rubro: r.rubro, fijoNombre: r.fijo >= 0 ? fijos[r.fijo].nombre : '', items: Q.leerNota(m.nota).items });
    }
    const salida = [...grupos.values()];
    for (const g of salida) {
      g.promedio = previos.length ? Math.round(g.antes / previos.length) : null;
      g.movs.sort((a, b) => b.monto - a.monto);
    }
    return salida.sort((a, b) => (a.nombre === 'Otros') - (b.nombre === 'Otros') || b.total - a.total);
  }

  const HORMIGA = 15000;
  const RECORTABLES = ['Comida', 'Ocio', 'Otros'];
  const SEMANA = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];

  // Lo que vale la pena decir del mes, lo más importante primero. pesos: función que da formato a un valor.
  function hallazgos({ lista, mes, fijos, reglas, topes, hoy, pesos }) {
    const rubros = rubrosDelMes(lista, mes, fijos, reglas, hoy);
    const compras = lista.filter((m) => esCompra(m) && mismoMes(m.fecha, mes));
    const total = suma(compras);
    const salida = [];
    const pon = (peso, tono, titulo, texto) => salida.push({ peso, tono, titulo, texto });
    if (!total) return [];
    const actual = mismoMes(hoy, mes);
    const limite = gastoNormal(lista, fijos, reglas, hoy).limite;
    // Si casi todo es una sola compra, se dice: no es que gastes más cada día.
    const unaSola = (r) => (r.movs[0] && r.movs[0].monto >= r.total * 0.6 && r.movs.length > 1 ? ` Casi todo es una compra: ${r.movs[0].comercio || 'sin comercio'}.` : '');

    for (const r of rubros) {
      const tope = (topes || {})[r.nombre];
      if (tope > 0 && r.total > tope) pon(100, 'mal', `Te pasaste del tope de ${r.nombre}`, `Llevas ${pesos(r.total)} de ${pesos(tope)}: ${pesos(r.total - tope)} de más.`);
      else if (tope > 0 && actual && r.total >= tope * 0.8) pon(90, 'ojo', `${r.nombre} está cerca del tope`, `Te quedan ${pesos(tope - r.total)} para lo que falta del mes.`);
      if (r.nombre === 'Gastos fijos' || r.promedio == null) continue;
      const dif = r.total - r.promedio;
      if (r.promedio > 0 && dif >= 20000 && dif >= r.promedio * 0.25) {
        pon(60 + Math.min(25, dif / 10000), 'ojo', `${r.nombre} subió ${Math.round((dif / r.promedio) * 100)} %`, `Vas en ${pesos(r.total)}; a esta altura del mes sueles ir en ${pesos(r.promedio)}.${unaSola(r)}`);
      } else if (r.promedio > 0 && dif <= -20000 && dif <= -r.promedio * 0.25) {
        pon(30, 'bien', `${r.nombre} bajó ${Math.round((-dif / r.promedio) * 100)} %`, `Vas en ${pesos(r.total)} y sueles ir en ${pesos(r.promedio)}.`);
      }
    }

    const variables = compras.filter((m) => Q.rubroDe(m, fijos, reglas).fijo < 0);
    const chicas = variables.filter((m) => m.monto <= HORMIGA && !['Transporte', 'Supermercado'].includes(Q.rubroDe(m, fijos, reglas).rubro));
    if (chicas.length >= 5) pon(55, 'ojo', `${chicas.length} compras pequeñas suman ${pesos(suma(chicas))}`, `Son las de ${pesos(HORMIGA)} o menos, sin contar mercado ni pasajes. De a una no se sienten.`);

    const comercios = new Map();
    for (const m of variables) {
      const k = Q.clave(m.comercio);
      if (!k) continue;
      const c = comercios.get(k) || { nombre: m.comercio.trim(), veces: 0, total: 0 };
      c.veces += 1; c.total += m.monto;
      comercios.set(k, c);
    }
    const mayor = [...comercios.values()].filter((c) => c.veces >= 3).sort((a, b) => b.total - a.total)[0];
    if (mayor && mayor.total >= total * 0.15) pon(45, 'dato', `${mayor.nombre}: ${mayor.veces} compras`, `Van ${pesos(mayor.total)}, el ${Math.round((mayor.total / total) * 100)} % de lo gastado en el mes.`);

    // Para recortar solo cuenta el día a día, no una compra grande que no se repite.
    const recorte = rubros.map((r) => ({ nombre: r.nombre, total: suma(r.movs.filter((m) => m.monto <= limite)) })).filter((r) => RECORTABLES.includes(r.nombre) && r.total >= 50000 && r.total >= total * 0.1)
      .sort((a, b) => b.total - a.total)[0];
    if (recorte) pon(50, 'idea', `Dónde recortar: ${recorte.nombre}`, `Si bajas una quinta parte, te quedan ${pesos(Math.round(recorte.total * 0.2 / 1000) * 1000)}. Es el rubro que más puedes mover sin tocar lo fijo.`);

    const credito = suma(compras.filter((m) => m.esCredito));
    if (credito >= total * 0.4) pon(48, 'ojo', `${Math.round((credito / total) * 100)} % lo pagaste con la tarjeta`, `Son ${pesos(credito)} que se suman a lo que debes.`);

    // El día de la semana que más pesa: solo con cuatro semanas o más de datos.
    const desde = Math.max(primerDato(lista), hoy.getTime() - 90 * DIA);
    if (actual && diasEntre(desde, hoy) >= 28) {
      const s = new Array(7).fill(0);
      const normal = gastoNormal(lista, fijos, reglas, hoy);
      for (const m of lista) if (esCompra(m) && m.fecha >= desde && m.monto <= normal.limite && Q.rubroDe(m, fijos, reglas).fijo < 0) s[new Date(m.fecha).getDay()] += m.monto;
      const t = s.reduce((a, b) => a + b, 0);
      const i = s.indexOf(Math.max(...s));
      if (t && s[i] >= t * 0.25) pon(35, 'dato', `Los ${SEMANA[i]} son tu día más caro`, `Ahí se va el ${Math.round((s[i] / t) * 100)} % de tus gastos del día a día.`);
    }
    return salida.sort((a, b) => b.peso - a.peso);
  }

  // ---- ¿Lo compro? ----
  const PALABRA = /[a-z0-9ñ]{4,}/g;
  // Palabras que no dicen qué compraste.
  const VACIAS = new Set(['para', 'tienda', 'tiendas', 'almacen', 'comercio', 'factura', 'compra', 'nuevo', 'nueva', 'centro', 'medellin', 'colombia', 'otros', 'unos', 'unas']);
  function parecidas(nombre, lista, hoy, dias = 20) {
    const buscadas = new Set((Q.normal(nombre).match(PALABRA) || []).filter((p) => !VACIAS.has(p)));
    if (!buscadas.size) return [];
    return lista.filter((m) => esCompra(m) && m.fecha >= hoy.getTime() - dias * DIA &&
      (Q.normal(`${m.comercio || ''} ${m.nota || ''}`).match(PALABRA) || []).some((p) => buscadas.has(p)));
  }

  // c: { nombre, precio, clase: 'necesito'|'util'|'gusto', forma: 'cuenta'|'tarjeta', cuotas, rubro }
  // x: { disp, debo, tengo, ingreso, ahorroQ, normal, tope, gastadoRubro, similares, plan, hoy, pesos, fecha }
  // Devuelve { veredicto: 'compra'|'espera'|'no'|'falta', titulo, razones: [{ tono, texto }], queda, cuando }.
  function evaluar(c, x) {
    const { disp, pesos, fecha } = x;
    if (disp.libre == null) return { veredicto: 'falta', titulo: 'Me falta un dato', razones: [{ tono: 'ojo', texto: 'Escribe cuánto tienes en tus cuentas para poder responderte.' }] };
    const cuotas = c.forma === 'tarjeta' ? Math.max(1, c.cuotas || 1) : 1;
    // A una cuota la plata se va completa en el próximo pago: se aparta toda desde hoy.
    const carga = Math.ceil(c.precio / cuotas);
    const queda = disp.libre - carga;
    const razones = [];
    let puntos = 0;
    const di = (tono, texto, p = 0) => { razones.push({ tono, texto }); puntos += p; };
    let cuando = null;

    if (queda < 0) {
      di('mal', `Te faltan ${pesos(-queda)}. Libres tienes ${pesos(Math.max(0, disp.libre))} después de apartar lo que ya debes pagar.`);
      let n = null;
      if (x.ahorroQ > 0) {
        n = Math.ceil(-queda / x.ahorroQ);
        if (n <= 6) {
          let q = Q.quincenaDe(disp.pago);
          for (let i = 1; i < n; i++) q = Q.mover(q, 1);
          cuando = n === 1 ? disp.pago : Q.ventana(q).desde;
          di('dato', `Apartando ${pesos(Math.ceil(-queda / n))} por quincena te alcanza el ${fecha(cuando)}.`);
        } else di('mal', `Con lo que te suele sobrar, juntarlo tomaría ${n} quincenas.`);
      } else if (x.ahorroQ != null) di('mal', 'En una quincena normal no te sobra plata para juntarlo.');
      if (c.forma === 'cuenta' && x.tengo >= c.precio) di('ojo', 'En la cuenta sí hay plata, pero ya tiene dueño: fijos, pasajes, pendientes o tarjeta.');
      const veredicto = c.clase === 'necesito' || (cuando && n <= 4) || x.ahorroQ == null ? 'espera' : 'no';
      if (c.clase === 'necesito') di('dato', 'Si no puede esperar, mira qué pendiente o fijo puedes correr primero.');
      return { veredicto, titulo: veredicto === 'no' ? 'No lo compres' : 'Espera', razones, queda, cuando };
    }

    const porDia = Math.floor(queda / disp.dias);
    const dias = `${disp.dias} ${disp.dias === 1 ? 'día' : 'días'}`;
    if (x.normal && porDia < x.normal * 0.6) di('mal', `Te quedarían ${pesos(porDia)} por día durante ${dias}, y sueles gastar ${pesos(x.normal)}.`, 2);
    else if (x.normal && porDia < x.normal) di('ojo', `Quedas justo: ${pesos(porDia)} por día durante ${dias}, y sueles gastar ${pesos(x.normal)}.`, 1);
    else di('bien', `Te quedan ${pesos(queda)} libres: ${pesos(porDia)} por día durante ${dias}.`);
    if (disp.libre > 0 && carga > disp.libre * 0.3 && c.clase !== 'necesito') di('ojo', `Se lleva el ${Math.round((carga / disp.libre) * 100)} % de lo que tienes libre.`, 1);
    if (cuotas > 1) di(c.clase === 'necesito' ? 'ojo' : 'mal', `A ${cuotas} cuotas pagas intereses y quedas comprometido con unos ${pesos(carga)} por mes.`, 2);
    if (x.tope > 0 && x.gastadoRubro + c.precio > x.tope) di('mal', `Te pasas del tope de ${c.rubro}: quedarías en ${pesos(x.gastadoRubro + c.precio)} de ${pesos(x.tope)}.`, 2);
    if (x.debo > 0 && !(x.plan && x.plan.abono)) di('ojo', `Debes ${pesos(x.debo)} en la tarjeta y no has dicho cuánto vas a abonar. Eso no está restado aquí.`, 1);
    if (x.debo > x.tengo && c.clase !== 'necesito') di('mal', 'Debes en la tarjeta más de lo que tienes en cuentas.', 2);
    if (x.similares && x.similares.length) {
      const s = x.similares[0];
      di('ojo', `Hace poco compraste algo parecido: ${s.comercio || 'sin comercio'}, ${pesos(s.monto)}, el ${fecha(new Date(s.fecha))}.`, 1);
    }
    if (x.ingreso) {
      const d = c.precio / (x.ingreso / 15);
      if (d >= 1) di('dato', `Equivale a ${d < 10 ? String(Math.round(d * 10) / 10).replace('.', ',') : Math.round(d)} días de lo que ganas.`);
    }
    const [espera, no] = { necesito: [5, Infinity], util: [3, 5], gusto: [2, 4] }[c.clase] || [3, 5];
    const veredicto = puntos >= no ? 'no' : puntos >= espera ? 'espera' : 'compra';
    if (veredicto === 'espera') {
      cuando = disp.pago;
      di('dato', `Vuelve a preguntarme el ${fecha(cuando)}, cuando te llegue la próxima plata.`);
    }
    const orden = { mal: 0, ojo: 1, bien: 2, dato: 3 };
    razones.sort((a, b) => orden[a.tono] - orden[b.tono]);
    return { veredicto, titulo: { compra: 'Cómpralo', espera: 'Espera', no: 'No lo compres' }[veredicto], razones, queda, cuando };
  }

  // Lo que sobra en una quincena normal, para saber cuánto podrías apartar. null si no se sabe cuánto ganas.
  function ahorroQuincena({ ingreso, fijos, pasajes, normal, plan }) {
    if (!ingreso || normal == null) return null;
    const total = (fijos || []).reduce((t, f) => t + f.monto * (f.q || []).length, 0) / 2;
    return Math.round(ingreso - total - (pasajes || 0) - normal * 15 - ((plan && plan.abono) || 0));
  }

  // ---- Precios y productos de tus facturas ----
  // "2 x Arroz" (10000) → arroz, 5.000 cada uno. El más reciente manda.
  function productos(lista) {
    const vistos = new Map();
    for (const m of [...(lista || [])].filter(esCompra).sort((a, b) => a.fecha - b.fecha)) {
      for (const it of Q.leerNota(m.nota).items) {
        const v = /^([\d.]+) x (.+)$/.exec(it.nombre);
        const nombre = (v ? v[2] : it.nombre).trim();
        const k = Q.clave(nombre);
        if (!k) continue;
        const p = vistos.get(k) || { nombre, veces: 0, precio: 0, fecha: 0 };
        p.nombre = nombre; p.veces += 1; p.fecha = m.fecha;
        if (it.valor) p.precio = Math.round(it.valor / (v ? Number(v[1]) || 1 : 1));
        vistos.set(k, p);
      }
    }
    return vistos;
  }

  const totalLista = (l) => {
    const de = (items) => items.reduce((t, i) => t + (i.p || 0) * (i.c || 1), 0);
    const faltan = l.items.filter((i) => !i.ok);
    const listos = l.items.filter((i) => i.ok);
    return { falta: de(faltan), listo: de(listos), nFalta: faltan.length, nListo: listos.length, sinPrecio: faltan.filter((i) => !i.p).length };
  };

  raiz.Analisis = {
    esCompra, esIngreso, suma, diasEntre, diasDelMes, mismoMes, primerDato, acumulado, porMes, gastoNormal, ingresoQuincena,
    proximoPago, disponible, rubrosDelMes, hallazgos, parecidas, evaluar, ahorroQuincena, productos, totalLista
  };
  if (typeof module === 'object' && module.exports) module.exports = raiz.Analisis;
})(typeof window === 'object' ? window : globalThis);
