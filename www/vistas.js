'use strict';
// Pantallas de Inicio, Análisis por mes y Compras. Se carga antes que app.js y usa sus ayudas ($, el, svg, pesos…).
const A = window.Analisis;

const topes = () => (datos.plan || {}).topes || {};
const guardarPlan = async (cambios) => {
  await llamar('guardarPlan', { plan: { ...(datos.plan || {}), ...cambios } });
  await cargar();
};

// ---- Campos de plata con puntos de miles ----
const deMiles = (id) => Number($(id).value.replace(/\D/g, '')) || 0;
const aMiles = (v) => (v ? new Intl.NumberFormat('es-CO').format(v) : '');
document.addEventListener('input', (ev) => {
  if (!ev.target.matches || !ev.target.matches('.miles')) return;
  ev.target.value = aMiles(Number(ev.target.value.replace(/\D/g, '').slice(0, 11)));
});

// "$1,2 M", "$85 mil": para poner sobre las barras.
function corto(v) {
  if (v >= 1e6) return `$${String(Math.round(v / 1e5) / 10).replace('.', ',')} M`;
  if (v >= 1000) return `$${Math.round(v / 1000)} mil`;
  return `$${v}`;
}

// Todo lo que comparten Inicio y el consejo de compra: cuánto hay libre hoy.
function situacion() {
  const hoy = new Date();
  const q = Q.vigente(todo, hoy);
  const v = Q.ventanaReal(todo, q);
  const fijos = fijosConQ();
  const pasajes = pasajesQuincena(datos.transporte || {});
  const plan = datos.plan || {};
  const res = Q.resumen({ lista: Q.movimientosDe(todo, q), antes: Q.movimientosDe(todo, Q.mover(q, -1)), fijos, pasajes, q: q.q, reglas: reglas() });
  const faltan = res.fijos.filter((f) => f.estado === 'falta');
  const calendario = Q.quincenaDe(hoy);
  if (!Q.igual(q, calendario)) {
    // La plata llegó antes: los fijos de la quincena que todavía no termina se siguen debiendo.
    const desde = Q.ventanaReal(todo, calendario).desde;
    const antes = Q.resumen({ lista: todo.filter((m) => m.fecha >= desde), fijos, pasajes: 0, q: calendario.q, reglas: reglas() });
    res.faltaFijos += antes.faltaFijos;
    faltan.push(...antes.fijos.filter((f) => f.estado === 'falta'));
  }
  res.faltaFijos -= Q.repetido(faltan, datos.pendientes);
  const noFijo = (m) => Q.rubroDe(m, fijos, reglas()).fijo < 0;
  const disp = A.disponible({
    tengo: datos.tengo, debo: datos.debo, res, pendientes: datos.pendientes, plan, hoy, vigente: q,
    deHoy: todo.filter((m) => new Date(m.fecha).toDateString() === hoy.toDateString() && noFijo(m))
  });
  const normal = A.gastoNormal(todo, fijos, reglas(), hoy).porDia;
  const ingreso = A.ingresoQuincena(todo, plan, hoy);
  return { hoy, q, v, disp, normal, ingreso, plan, noFijo, ahorroQ: A.ahorroQuincena({ ingreso, fijos, pasajes, normal, plan }) };
}

// ---- Inicio ----
function pintarInicio() {
  const { hoy, q, v, disp, noFijo, ingreso } = situacion();
  pintarPregunta(hoy, ingreso);
  const dias = `${disp.dias} ${disp.dias === 1 ? 'día' : 'días'}`;
  const hero = document.querySelector('.hero');
  hero.classList.toggle('mal', disp.libre != null && (disp.libre < 0 || (disp.dias > 2 && disp.hoyQueda < 0)));
  if (disp.libre == null) {
    $('heroRotulo').textContent = 'Hoy puedes gastar';
    $('heroCifra').textContent = '—';
    $('heroNota').textContent = 'Toca Ajustar y escribe cuánto tienes en cada cuenta. Con eso te digo cuánto puedes gastar por día.';
  } else if (disp.libre < 0) {
    $('heroRotulo').textContent = 'Te falta para lo que ya debes pagar';
    $('heroCifra').textContent = pesos.format(-disp.libre);
    $('heroNota').textContent = `Hasta el ${fechaCorta(disp.pago)}, cuando te vuelve a llegar plata, mejor no gastes en nada que pueda esperar.`;
  } else if (disp.dias <= 2) {
    // A punto de cobrar, repartir por día invitaría a gastarlo todo de una.
    $('heroRotulo').textContent = 'Te quedan libres';
    $('heroCifra').textContent = pesos.format(disp.libre);
    $('heroNota').textContent = `${disp.dias === 1 ? 'Mañana' : `El ${fechaCorta(disp.pago)}`} te vuelve a llegar plata. Lo que no gastes te sirve para ${datos.debo ? 'bajar la tarjeta' : 'ahorrar'}.`;
  } else if (disp.hoyQueda < 0) {
    $('heroRotulo').textContent = 'Hoy te pasaste por';
    $('heroCifra').textContent = pesos.format(-disp.hoyQueda);
    $('heroNota').textContent = `Te quedan ${pesos.format(disp.libre)} libres: desde mañana, ${pesos.format(Math.floor(disp.libre / (disp.dias - 1)))} por día hasta el ${fechaCorta(disp.pago)}.`;
  } else {
    $('heroRotulo').textContent = 'Hoy puedes gastar';
    $('heroCifra').textContent = pesos.format(disp.hoyQueda);
    $('heroNota').textContent = `${disp.gastadoHoy ? `Ya llevas ${pesos.format(disp.gastadoHoy)} hoy. ` : ''}Tienes ${pesos.format(disp.libre)} libres para ${dias}, hasta el ${fechaCorta(disp.pago)}.`;
  }

  $('heroPromedio').hidden = disp.libre == null;
  $('hpDia').textContent = disp.porDia == null ? '—' : pesos.format(disp.porDia);
  $('hpDias').textContent = dias;
  $('hpFecha').textContent = fechaCorta(disp.pago);
  const pagos = Q.marcados(todo, q);
  $('heroQuincena').textContent = pagos.length
    ? `Estás con la ${nombreQuincena(q)}: te llegaron ${pesos.format(A.suma(pagos))} el ${fechaCorta(new Date(Math.min(...pagos.map((m) => m.fecha))))}.`
    : `Estás con la ${nombreQuincena(q)}. Todavía no has marcado ese pago.`;

  // La tira: un palito por día, de la última plata que llegó a la próxima.
  const n = Math.max(1, A.diasEntre(v.desde, disp.pago));
  const gasto = new Array(n).fill(0);
  for (const m of todo) {
    const i = A.diasEntre(v.desde, m.fecha);
    if (A.esCompra(m) && noFijo(m) && i >= 0 && i < n) gasto[i] += m.monto;
  }
  const ahora = A.diasEntre(v.desde, hoy);
  // Con raíz cuadrada una compra enorme no aplasta a las demás.
  const alto = (x) => Math.sqrt(x / Math.max(...gasto, disp.porDia || 0, 1)) * 100;
  $('heroTira').setAttribute('aria-label', `Gasto de cada día desde el ${fechaCorta(v.desde)} hasta hoy, sin gastos fijos. Hoy: ${pesos.format(gasto[ahora] || 0)}`);
  $('heroTira').replaceChildren(...gasto.map((x, i) => {
    const s = el('span', i < ahora ? 'fue' : i === ahora ? 'hoy' : 'viene');
    const b = el('i');
    b.style.height = `${Math.max(i > ahora ? alto(disp.porDia || 0) : alto(x), 4)}%`;
    s.append(b);
    return s;
  }));
  const [ini, fin] = $('heroExtremos').children;
  ini.textContent = fechaCorta(v.desde);
  fin.textContent = `Próxima plata: ${fechaCorta(disp.pago)}`;

  const p = disp.partes;
  const filas = [['Plata en cuentas', datos.tengo == null ? '—' : conMenos(datos.tengo)],
    ...[['Fijos sin pagar', p.fijos], ['Pasajes por recargar', p.pasajes], ['Pendientes', p.pendientes], ['Abono a la tarjeta', p.abono], ['No tocar', p.colchon]]
      .filter(([, x]) => x).map(([a, x]) => [a, `−${pesos.format(x)}`])];
  if (disp.libre != null) filas.push(['Libre', conMenos(disp.libre)]);
  const lis = filas.map(([a, x]) => { const li = el('li'); li.append(el('span', '', a), el('b', '', x)); return li; });
  if (datos.debo && !(datos.plan || {}).abono) lis.push(el('li', 'aviso', `Debes ${pesos.format(datos.debo)} en la tarjeta y eso no está restado. Escribe en tu plan cuánto vas a abonar.`));
  $('heroPartes').replaceChildren(...lis);

  const h = hallazgosDe(new Date(hoy.getFullYear(), hoy.getMonth(), 1)).slice(0, 2);
  $('inicioHallazgos').replaceChildren(...(h.length ? [panelHallazgos('Para tener en cuenta', h, true)] : []));
}

// ---- Marcar un ingreso como pago de una quincena ----
const mesLargo = new Intl.DateTimeFormat('es-CO', { month: 'long' });
const nombreQuincena = (q) => `quincena del ${q.q} de ${mesLargo.format(new Date(q.anio, q.mes, 1))}`;
const capital = (t) => t[0].toUpperCase() + t.slice(1);

async function marcarQuincena(id, valor) {
  await llamar('marcarQuincena', { id, quincena: valor });
  const q = Q.deCodigo(valor);
  mensaje(q ? `Listo: es de la ${nombreQuincena(q)}` : 'Listo: no es de la quincena');
}

// Llena un select con las quincenas posibles para un ingreso.
function opcionesQuincena(select, m) {
  const { opciones } = Q.opcionesDe(todo, m);
  const actual = Q.deCodigo(m.quincena);
  if (actual && !opciones.some((q) => Q.igual(q, actual))) opciones.unshift(actual);
  select.replaceChildren(new Option('No es de la quincena', 'no'), ...opciones.map((q) => new Option(capital(nombreQuincena(q)), Q.codigo(q))));
  if (!m.quincena) select.prepend(new Option('Sin marcar', ''));
  select.value = m.quincena || '';
}

function pintarPregunta(hoy, ingreso) {
  const m = Q.porMarcar(todo, hoy, ingreso);
  if (!m) return $('quincenaNueva').replaceChildren();
  const { opciones, probable } = Q.opcionesDe(todo, m);
  const caja = el('div', 'tarjeta pregunta');
  const botones = el('div', 'opciones');
  const boton = (texto, valor, clase) => {
    const b = el('button', clase, texto);
    b.type = 'button';
    b.onclick = async () => { await marcarQuincena(m.id, valor); cargar(); };
    botones.append(b);
  };
  boton(`Sí, ${nombreQuincena(probable)}`, Q.codigo(probable), '');
  for (const q of opciones) if (!Q.igual(q, probable)) boton(capital(nombreQuincena(q)), Q.codigo(q), 'sec');
  boton('No es de la quincena', 'no', 'sec');
  caja.append(el('h2', '', '¿Este ingreso es tu quincena?'),
    el('p', 'nota', `${pesos.format(m.monto)} de ${nombreDe(m)}, el ${fechaCorta(new Date(m.fecha))}.`), botones);
  $('quincenaNueva').replaceChildren(caja);
}

const hallazgosDe = (delMes) => A.hallazgos({
  lista: todo, mes: delMes, fijos: fijosConQ(), reglas: reglas(), topes: topes(), hoy: new Date(), pesos: (v) => pesos.format(v)
});

function razon(tono, titulo, texto) {
  const li = el('li', `razon r-${tono}`);
  const t = el('span');
  if (titulo) t.append(el('b', '', titulo));
  t.append(el('span', '', texto));
  li.append(icono(tono), t);
  return li;
}

function panelHallazgos(titulo, lista, conEnlace) {
  const caja = el('div', 'tarjeta');
  const ul = el('ul', 'razones');
  ul.append(...lista.map((h) => razon(h.tono, h.titulo, h.texto)));
  caja.append(el('h2', '', titulo), ul);
  if (conEnlace) {
    const b = el('button', 'sec ancho', 'Ver todo el análisis');
    b.type = 'button';
    b.onclick = () => ver('graficas');
    caja.append(b);
  }
  return caja;
}

// ---- Análisis del mes ----
function pintarMes() {
  const hoy = new Date();
  const actual = A.mismoMes(hoy, mes);
  const del = A.acumulado(todo, mes, hoy);
  const mesAntes = new Date(mes.getFullYear(), mes.getMonth() - 1, 1);
  const antes = A.acumulado(todo, mesAntes, hoy);
  const desde = A.primerDato(todo);
  const compras = datos.lista.filter(A.esCompra);
  $('grMes').textContent = $('mesNombre').textContent;
  $('grTotal').textContent = pesos.format(del.total);

  // Se compara hasta el mismo día, y solo si la app ya estaba leyendo al empezar el mes anterior.
  const comparable = antes.total > 0 && desde < new Date(mesAntes.getFullYear(), mesAntes.getMonth(), 6).getTime();
  const alDia = comparable ? antes.linea[Math.min(del.hasta, antes.linea.length) - 1] : 0;
  const nombreAntes = mesAntes.toLocaleDateString('es-CO', { month: 'long' });
  const dif = del.total - alDia;
  $('grCompara').textContent = !comparable
    ? 'Cuando haya un mes anterior completo, aquí te digo si vas mejor o peor.'
    : dif ? `${pesos.format(Math.abs(dif))} ${dif > 0 ? 'más' : 'menos'} que en ${nombreAntes}${actual ? ' a esta altura' : ''}.` : `Igual que en ${nombreAntes}.`;
  pintarLinea(del, comparable ? antes : null, nombreAntes);

  // Fichas
  const normal = A.gastoNormal(todo, fijosConQ(), reglas(), hoy).porDia;
  const mayor = [...compras].sort((a, b) => b.monto - a.monto)[0];
  const inicio = Math.max(mes.getTime(), Number.isFinite(desde) ? new Date(desde).setHours(0, 0, 0, 0) : mes.getTime());
  const vistos = Math.max(0, del.hasta - (inicio > mes.getTime() ? new Date(inicio).getDate() - 1 : 0));
  const sinGasto = del.dias.slice(del.hasta - vistos, del.hasta).filter((x) => !x).length;
  const conTarjeta = A.suma(compras.filter((m) => m.esCredito));
  const fichas = [
    ['Promedio por día', vistos ? pesos.format(Math.round(del.total / vistos)) : '—', vistos ? `en ${veces(vistos, 'día', 'días')} con datos` : ''],
    ['Compra más grande', mayor ? pesos.format(mayor.monto) : '—', mayor ? nombreDe(mayor) : ''],
    ['Días sin gastar', String(sinGasto), `de ${vistos}`],
    ['Con la tarjeta', del.total ? `${Math.round((conTarjeta / del.total) * 100)} %` : '—', conTarjeta ? pesos.format(conTarjeta) : 'nada este mes']
  ];
  if (actual && normal != null && del.hasta < del.dias.length) {
    fichas.push(['Si sigues a este ritmo', pesos.format(del.total + normal * (del.dias.length - del.hasta)), 'al terminar el mes, más los fijos que falten y sin otra compra grande']);
  }
  $('grDatos').replaceChildren(...fichas.map(([t, v, d]) => {
    const f = el('div', 'ficha');
    f.append(el('small', '', t), el('b', '', v), el('small', 'det', d));
    return f;
  }));

  const h = hallazgosDe(mes).slice(0, 6);
  $('grHallazgos').replaceChildren(...(h.length ? [panelHallazgos('Lo que veo en tus gastos', h)] : []));

  pintarRubrosMes(hoy, del.total);
  pintarCalendario(del, compras);
  pintarMeses();

  const semana = new Array(7).fill(0);
  const comercios = new Map();
  for (const m of compras) {
    semana[new Date(m.fecha).getDay()] += m.monto;
    const nombre = (m.comercio || 'Sin comercio').trim();
    const k = Q.clave(nombre) || nombre;
    const c = comercios.get(k) || [nombre, 0, 0];
    c[1] += m.monto; c[2] += 1;
    comercios.set(k, c);
  }
  barras($('grComercios'), [...comercios.values()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, v, c]) => [c > 1 ? `${n} (${c} veces)` : n, v]));
  barras($('grTop'), del.dias.map((v, i) => [nombreDelDia(i), v]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3));
  barras($('grSemana'), del.total ? [1, 2, 3, 4, 5, 6, 0].map((d) => [SEMANA[d], semana[d]]) : []);
}

const nombreDelDia = (i) => `${SEMANA[new Date(mes.getFullYear(), mes.getMonth(), i + 1).getDay()]} ${i + 1}`;

// Gasto acumulado: este mes en color y el anterior en gris. Se lee deslizando el dedo.
function pintarLinea(del, antes, nombreAntes) {
  const W = 320, H = 150, izq = 2, der = 8, arriba = 12, abajo = 20;
  const n = Math.max(del.dias.length, antes ? antes.dias.length : 0);
  const max = Math.max(del.total, antes ? antes.total : 0);
  $('grLinea').hidden = $('grLineaNota').hidden = !max;
  if (!max) return;
  const x = (i) => izq + (i / (n - 1)) * (W - izq - der);
  const y = (v) => H - abajo - (v / max) * (H - arriba - abajo);
  const camino = (l) => l.map((v, i) => (v == null ? '' : `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)).join('');
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'linea', role: 'img', 'aria-label': `Gasto acumulado del mes: ${pesos.format(del.total)}${antes ? `. ${nombreAntes}: ${pesos.format(antes.total)}` : ''}` });
  for (const f of [0, 0.5, 1]) {
    s.append(svg('line', { class: 'guia', x1: 0, x2: W, y1: y(max * f), y2: y(max * f) }));
    if (f) { const t = svg('text', { x: 0, y: y(max * f) - 3 }); t.textContent = corto(max * f); s.append(t); }
  }
  for (const d of [1, 10, 20, n]) {
    const t = svg('text', { x: x(d - 1), y: H - 5, 'text-anchor': d === 1 ? 'start' : d === n ? 'end' : 'middle' });
    t.textContent = d;
    s.append(t);
  }
  const ult = del.hasta - 1;
  if (antes) s.append(svg('path', { class: 'antes', d: camino(antes.linea) }));
  s.append(svg('path', { class: 'area', d: `${camino(del.linea)}L${x(ult)} ${y(0)}L${x(0)} ${y(0)}Z` }), svg('path', { class: 'ahora', d: camino(del.linea) }));
  const cruz = svg('line', { class: 'cruz', y1: arriba, y2: H - abajo });
  const punto = svg('circle', { class: 'punto', r: 4.5 });
  s.append(cruz, punto);
  const leer = (i) => {
    const v = del.linea[i];
    cruz.setAttribute('x1', x(i)); cruz.setAttribute('x2', x(i));
    punto.style.display = v == null ? 'none' : '';
    if (v != null) { punto.setAttribute('cx', x(i)); punto.setAttribute('cy', y(v)); }
    const partes = [`Al día ${i + 1}:`];
    if (v != null) partes.push(`${pesos.format(v)} este mes`);
    if (antes && antes.linea[i] != null) partes.push(`${v != null ? 'y ' : ''}${pesos.format(antes.linea[i])} en ${nombreAntes}`);
    $('grLineaNota').textContent = partes.join(' ');
  };
  s.onpointerdown = s.onpointermove = (ev) => {
    const r = s.getBoundingClientRect();
    leer(Math.max(0, Math.min(n - 1, Math.round((((ev.clientX - r.left) / r.width) * W - izq) / (W - izq - der) * (n - 1)))));
  };
  leer(ult);
  const nodos = [s];
  if (antes) {
    const ley = el('div', 'claves');
    ley.append(el('span', 'k-ahora', 'Este mes'), el('span', 'k-antes', nombreAntes[0].toUpperCase() + nombreAntes.slice(1)));
    nodos.unshift(ley);
  }
  $('grLinea').replaceChildren(...nodos);
}

function pintarRubrosMes(hoy, total) {
  const rubros = A.rubrosDelMes(todo, mes, fijosConQ(), reglas(), hoy);
  const con = rubros.filter((r) => r.total > 0);
  // También se muestran los rubros con tope aunque no hayas gastado en ellos.
  const lista = [...con, ...Object.keys(topes()).filter((n) => !con.some((r) => r.nombre === n)).map((nombre) => ({ nombre, total: 0, promedio: null, movs: [] }))];
  if (!con.length) {
    $('grDona').replaceChildren(vacio('Sin gastos este mes', 'Cuando compres algo, aquí verás en qué se va la plata.'));
    $('grRubros').replaceChildren();
    return;
  }
  const dibujo = svg('svg', { viewBox: '0 0 42 42', role: 'img', 'aria-label': con.map((r) => `${r.nombre}: ${Math.round((r.total / total) * 100)} %`).join(', ') });
  let inicio = 0;
  for (const r of con) {
    const pct = (r.total / total) * 100;
    // Radio 15.915: la circunferencia mide 100, así cada tramo es su porcentaje. Se deja un hueco entre tramos.
    const largo = con.length > 1 ? Math.max(pct - 0.7, 0.4) : 100;
    const arco = svg('circle', { cx: 21, cy: 21, r: 15.915, 'stroke-dasharray': `${largo} ${100 - largo}`, 'stroke-dashoffset': -inicio });
    arco.style.stroke = colorRubro(r.nombre);
    dibujo.append(arco);
    inicio += pct;
  }
  const mayor = con.reduce((a, b) => (b.total > a.total ? b : a));
  const centro = el('div', 'donaCentro');
  centro.append(el('b', '', `${Math.round((mayor.total / total) * 100)} %`), el('small', '', mayor.nombre));
  const caja = el('div', 'dona');
  caja.append(dibujo, centro);
  $('grDona').replaceChildren(caja);

  $('grRubros').replaceChildren(...lista.map((r) => {
    const tope = topes()[r.nombre] || 0;
    const extra = tope ? (r.total > tope ? `${pesos.format(r.total - tope)} por encima del tope` : `Quedan ${pesos.format(tope - r.total)} de ${pesos.format(tope)}`)
      : r.promedio ? `Sueles ir en ${pesos.format(r.promedio)}` : veces(r.movs.length, 'pago', 'pagos');
    const dentro = el('div', 'rubroDentro');
    if (r.movs.length) dentro.append(listaMovs(r.movs, { tarjeta: true }));
    if (r.nombre !== 'Gastos fijos') {
      const b = el('button', 'sec', tope ? 'Cambiar tope' : 'Poner tope');
      b.type = 'button';
      b.onclick = () => abrirTope(r.nombre);
      dentro.append(b);
    }
    const d = rubroPlegable(r.nombre, colorRubro(r.nombre), r.total, total, extra, dentro);
    const medida = el('span', `medida${tope && r.total > tope ? ' pasado' : ''}`);
    const i = el('i');
    i.style.width = `${Math.min(100, (r.total / (tope || total)) * 100)}%`;
    i.style.background = colorRubro(r.nombre);
    medida.append(i);
    d.firstChild.append(medida);
    d.classList.add('conMedida');
    return d;
  }));
}

let topeDe = '';
function abrirTope(nombre) {
  topeDe = nombre;
  $('toTitulo').textContent = `Tope de ${nombre}`;
  $('toValor').value = aMiles(topes()[nombre]);
  $('toQuitar').hidden = !topes()[nombre];
  $('tope').showModal();
}

function pintarCalendario(del, compras) {
  const max = Math.max(...del.dias, 1);
  const primero = (new Date(mes.getFullYear(), mes.getMonth(), 1).getDay() + 6) % 7;
  const nodos = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => { const s = el('small', '', d); s.setAttribute('aria-hidden', 'true'); return s; });
  const verDia = (i, boton) => {
    for (const b of $('grCalendario').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === boton));
    const movs = compras.filter((m) => new Date(m.fecha).getDate() === i + 1).map((m) => ({ ...m, rubro: rubroDeMov(m) }));
    const cab = el('p', 'diaTitulo', `${nombreDelDia(i)}: ${movs.length ? pesos.format(del.dias[i]) : 'no gastaste'}`);
    $('grDia').replaceChildren(cab, ...(movs.length ? [listaMovs(movs.sort((a, b) => b.monto - a.monto), { conRubro: true, tarjeta: true })] : []));
  };
  del.dias.forEach((v, i) => {
    const b = el('button', `n${v ? Math.max(1, Math.ceil(Math.sqrt(v / max) * 5)) : 0}`, i + 1);
    b.type = 'button';
    if (!i) b.style.gridColumnStart = primero + 1;
    // Ni el futuro ni los días en que la app todavía no leía: ahí no se sabe si gastaste.
    if (i >= del.hasta || new Date(mes.getFullYear(), mes.getMonth(), i + 2).getTime() <= A.primerDato(todo)) b.disabled = true;
    b.setAttribute('aria-label', `${nombreDelDia(i)}: ${pesos.format(v)}`);
    b.setAttribute('aria-pressed', 'false');
    b.onclick = () => verDia(i, b);
    nodos.push(b);
  });
  $('grCalendario').replaceChildren(...nodos);
  $('grDia').replaceChildren();
}

function pintarMeses() {
  const l = A.porMes(todo, mes);
  if (l.length < 2) return $('grMeses').replaceChildren(el('p', 'nota', 'Desde el segundo mes con datos verás aquí cómo cambian tus ingresos y gastos.'));
  const max = Math.max(...l.flatMap((m) => [m.gasto, m.ingreso]), 1);
  const nombre = (m) => m.mes.toLocaleDateString('es-CO', { month: 'short' }).replace('.', '');
  const claves = el('div', 'claves');
  claves.append(el('span', 'k-ingreso', 'Ingresos'), el('span', 'k-gasto', 'Gastos'));
  const g = el('div', 'meses');
  g.append(...l.map((m) => {
    const c = el('div', 'mesCol');
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', `${nombre(m)}: ingresos ${pesos.format(m.ingreso)}, gastos ${pesos.format(m.gasto)}`);
    const par = el('div', 'mesPar');
    for (const [clase, v] of [['b-ingreso', m.ingreso], ['b-gasto', m.gasto]]) {
      const i = el('i', clase);
      i.style.height = `${(v / max) * 100}%`;
      par.append(i);
    }
    const queda = m.ingreso - m.gasto;
    c.append(par, el('b', '', nombre(m)), el('small', '', `${queda < 0 ? '−' : '+'}${corto(Math.abs(queda))}`));
    return c;
  }));
  $('grMeses').replaceChildren(claves, g, el('p', 'nota', 'Debajo de cada mes: lo que sobró o faltó.'));
}

// ---- Compras: ¿lo compro? ----
const PALABRA_VEREDICTO = { compra: 'Ya puedes', espera: 'Espera', no: 'Mejor no', falta: 'Falta tu saldo' };
let consulta = null;

function consejo(c) {
  const s = situacion();
  const rubro = c.rubro || Q.rubroDe({ comercio: c.nombre }, fijosConQ(), reglas()).rubro;
  const gastado = A.suma(todo.filter((m) => A.esCompra(m) && A.mismoMes(m.fecha, s.hoy) && rubroDeMov(m) === rubro));
  return A.evaluar({ ...c, rubro }, {
    disp: s.disp, debo: datos.debo || 0, tengo: datos.tengo, ingreso: s.ingreso, ahorroQ: s.ahorroQ, normal: s.normal, plan: s.plan, hoy: s.hoy,
    tope: topes()[rubro] || 0, gastadoRubro: gastado, similares: A.parecidas(c.nombre, todo, s.hoy).sort((a, b) => b.fecha - a.fecha),
    pesos: (v) => pesos.format(v), fecha: fechaCorta
  });
}

function pintarRespuesta() {
  if (!consulta) return $('coRespuesta').replaceChildren();
  const r = consejo(consulta);
  const caja = el('div', `veredicto v-${r.veredicto}`);
  const cabeza = el('div', 'verCabeza');
  cabeza.append(icono({ compra: 'bien', espera: 'ojo', no: 'mal', falta: 'dato' }[r.veredicto]), el('h2', '', r.titulo));
  const ul = el('ul', 'razones');
  ul.append(...r.razones.map((z) => razon(z.tono, '', z.texto)));
  const pie = el('div', 'botones');
  const boton = (texto, clase, alTocar) => { const b = el('button', clase, texto); b.type = 'button'; b.onclick = alTocar; pie.append(b); };
  if (r.veredicto === 'falta') boton('Ajustar saldo', '', () => $('abrirSaldo').click());
  else {
    if (!situacion().ingreso) ul.append(razon('dato', '', 'Si escribes en tu plan cuánto te llega por quincena, te digo desde qué fecha puedes comprarlo.'));
    boton('Cambiar mi plan', 'sec', abrirPlan);
    if (r.veredicto !== 'compra') boton('Guardar en deseos', '', guardarDeseo);
  }
  caja.append(cabeza, el('p', 'verQue', `${consulta.nombre}, ${pesos.format(consulta.precio)}`), ul, pie);
  $('coRespuesta').replaceChildren(caja);
}

async function guardarDeseo() {
  const listas = misListas();
  let l = listas.find((x) => x.tipo === 'deseos');
  if (!l) listas.push(l = { id: nuevoId(), nombre: 'Deseos', tipo: 'deseos', items: [] });
  const previo = l.items.find((i) => Q.clave(i.n) === Q.clave(consulta.nombre));
  const datosItem = { n: consulta.nombre, p: consulta.precio, clase: consulta.clase };
  if (previo) Object.assign(previo, datosItem, { ok: false });
  else l.items.push({ id: nuevoId(), c: 1, ok: false, ...datosItem });
  await guardarListas(listas);
  listaActiva = l.id;
  mensaje('Guardado en Deseos');
  verCompras('listas');
}

function consultar(nombre, precio, clase) {
  $('coNombre').value = nombre;
  $('coPrecio').value = aMiles(precio);
  document.querySelector(`[name=coClase][value=${clase || 'gusto'}]`).checked = true;
  document.querySelector('[name=coFormaPago][value=cuenta]').checked = true;
  $('coCuotasFila').hidden = true;
  $('coRubro').value = '';
  verCompras('consejo');
  leerConsulta();
}

function leerConsulta() {
  const nombre = $('coNombre').value.trim();
  const precio = deMiles('coPrecio');
  if (!nombre || !precio) return mensaje('Escribe qué es y cuánto vale');
  const elegido = (n) => document.querySelector(`[name=${n}]:checked`).value;
  consulta = { nombre, precio, clase: elegido('coClase'), forma: elegido('coFormaPago'), cuotas: Math.round(Number($('coCuotas').value)) || 1, rubro: $('coRubro').value };
  pintarRespuesta();
  if (document.activeElement) document.activeElement.blur();
  $('coRespuesta').scrollIntoView({ block: 'start' });
}

// ---- Compras: listas ----
let listaActiva = null;
let ultimoId = 0;
// Ids únicos aunque se creen varios en el mismo milisegundo.
const nuevoId = () => (ultimoId = Math.max(Date.now(), ultimoId + 1));

function misListas() {
  const l = (datos.listas || []).map((x) => ({ ...x, items: (x.items || []).map((i) => ({ ...i })) }));
  return l.length ? l : [{ id: 1, nombre: 'Mercado', tipo: 'mercado', items: [] }, { id: 2, nombre: 'Deseos', tipo: 'deseos', items: [] }];
}

async function guardarListas(listas) {
  datos.listas = listas;
  pintarListas();
  await llamar('guardarListas', { listas });
}

// Cambia una lista (o un producto) y guarda todo.
const cambiarLista = (id, cambio) => {
  const listas = misListas();
  cambio(listas.find((l) => l.id === id), listas);
  return guardarListas(listas);
};

const precioConocido = (nombre) => {
  const k = Q.clave(nombre);
  const p = A.productos(todo).get(k);
  return (p && p.precio) || ((datos.plan || {}).precios || {})[k] || 0;
};

// "2 leche 4.500" → 2 unidades, a 4.500 cada una.
function leerProducto(texto) {
  let t = texto.trim().replace(/\s+/g, ' ');
  let c = 1;
  let p = 0;
  const ini = /^(\d+(?:[.,]\d+)?)\s*(?:x\s+)?(?=\D)(.+)$/i.exec(t);
  if (ini && Number(ini[1].replace(',', '.')) > 0 && /^\d+(?:[.,]\d+)?\s/.test(t)) { c = Number(ini[1].replace(',', '.')); t = ini[2].trim(); }
  const fin = /^(.+?)\s+\$?(\d{3,}|\d{1,3}(?:\.\d{3})+)$/.exec(t);
  if (fin) { p = Number(fin[2].replace(/\./g, '')); t = fin[1].trim(); }
  return { n: t, c, p };
}

function pintarListas() {
  const listas = misListas();
  const l = listas.find((x) => x.id === listaActiva) || listas[0];
  listaActiva = l.id;
  const pestanas = listas.map((x) => {
    const faltan = x.items.filter((i) => !i.ok).length;
    const b = el('button', '', faltan ? `${x.nombre} (${faltan})` : x.nombre);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(x.id === l.id));
    b.onclick = () => { listaActiva = x.id; pintarListas(); };
    return b;
  });
  const mas = el('button', '', '+ Nueva lista');
  mas.type = 'button';
  mas.onclick = () => abrirLista(null);
  $('liPestanas').replaceChildren(...pestanas, mas);

  const deseos = l.tipo === 'deseos';
  const t = A.totalLista(l);
  const { disp } = situacion();
  $('liNombre').textContent = l.nombre;
  $('liTexto').placeholder = deseos ? 'Ej.: Audífonos 80000' : 'Ej.: 2 leche 4500';
  const partes = [];
  if (!l.items.length) partes.push(deseos ? 'Anota lo que quieres con su precio y te digo cuándo puedes.' : 'Escribe cantidad, producto y precio. Solo el producto es obligatorio.');
  else {
    if (t.nFalta) partes.push(`${t.nFalta === 1 ? 'Falta 1 producto' : `Faltan ${t.nFalta} productos`}${t.falta ? `: ${pesos.format(t.falta)}` : ''}${t.sinPrecio ? ` (${t.sinPrecio} sin precio)` : ''}.`);
    else partes.push('Ya marcaste todo.');
    if (t.nListo) partes.push(`En el carrito: ${pesos.format(t.listo)}.`);
    const total = t.falta + t.listo;
    if (!deseos && total && disp.libre != null) partes.push(total <= disp.libre ? `Te alcanza: quedarían ${pesos.format(disp.libre - total)} libres.` : `Se pasa ${pesos.format(total - Math.max(0, disp.libre))} de lo que tienes libre.`);
  }
  $('liTotal').textContent = partes.join(' ');
  $('liTotal').classList.toggle('alto', !deseos && disp.libre != null && t.falta + t.listo > Math.max(0, disp.libre));

  $('liItems').replaceChildren(...[...l.items].sort((a, b) => !!a.ok - !!b.ok).map((i) => {
    const li = el('li', i.ok ? 'ok' : '');
    const marca = el('input');
    marca.type = 'checkbox';
    marca.checked = !!i.ok;
    marca.setAttribute('aria-label', `Marcar ${i.n}`);
    marca.onchange = () => cambiarLista(l.id, (x) => { x.items.find((y) => y.id === i.id).ok = marca.checked; });
    const b = el('button', 'liItem');
    b.type = 'button';
    b.append(el('span', '', i.c && i.c !== 1 ? `${String(i.c).replace('.', ',')} × ${i.n}` : i.n), el('b', '', i.p ? pesos.format(Math.round(i.p * (i.c || 1))) : 'Sin precio'));
    b.onclick = () => abrirProducto(l.id, i);
    li.append(marca, b);
    if (deseos && !i.ok && i.p) {
      const clase = i.clase || 'gusto';
      const precio = Math.round(i.p * (i.c || 1));
      const r = consejo({ nombre: i.n, precio, clase, forma: 'cuenta' });
      const v = el('button', `pastilla v-${r.veredicto}`, r.veredicto === 'espera' && r.cuando ? `Desde el ${fechaCorta(r.cuando)}` : PALABRA_VEREDICTO[r.veredicto]);
      v.type = 'button';
      v.setAttribute('aria-label', `${v.textContent}. Ver por qué: ${i.n}`);
      v.onclick = () => consultar(i.n, precio, clase);
      li.append(v);
    }
    return li;
  }));
  $('liPie').hidden = !t.nListo;

  // Lo que compras seguido, según tus facturas.
  const ya = new Set(l.items.map((i) => Q.clave(i.n)));
  const sug = deseos ? [] : [...A.productos(todo)].filter(([k]) => !ya.has(k)).map(([, p]) => p).sort((a, b) => b.veces - a.veces || b.fecha - a.fecha).slice(0, 8);
  if (!sug.length) return $('liSugeridos').replaceChildren();
  const caja = el('div', 'tarjeta');
  const chips = el('div', 'sugeridos');
  chips.append(...sug.map((p) => {
    const b = el('button', 'sec', p.precio ? `${p.nombre} ${pesos.format(p.precio)}` : p.nombre);
    b.type = 'button';
    b.onclick = () => cambiarLista(l.id, (x) => x.items.push({ id: nuevoId(), n: p.nombre, c: 1, p: p.precio, ok: false }));
    return b;
  }));
  caja.append(el('h2', '', 'De tus facturas'), el('p', 'nota', 'Con el último precio que pagaste. Toca para agregarlo.'), chips);
  $('liSugeridos').replaceChildren(caja);
}

let editandoProducto = null;
function abrirProducto(lista, i) {
  editandoProducto = { lista, id: i.id };
  $('prNombre').value = i.n;
  $('prCantidad').value = i.c || 1;
  $('prPrecio').value = aMiles(i.p);
  $('producto').showModal();
}

let editandoLista = null;
function abrirLista(l) {
  editandoLista = l && l.id;
  $('leTitulo').textContent = l ? 'Editar lista' : 'Nueva lista';
  $('leNombre').value = l ? l.nombre : '';
  $('leTipo').value = l ? l.tipo : 'mercado';
  $('leBorrar').hidden = !l || misListas().length < 2;
  $('listaEd').showModal();
}

function abrirPlan() {
  const p = datos.plan || {};
  $('plIngreso').value = aMiles(p.ingreso);
  $('plProximo').value = p.proximo || '';
  $('plAbono').value = aMiles(p.abono);
  $('plColchon').value = aMiles(p.colchon);
  $('plan').showModal();
}

function verCompras(cual) {
  $('coConsejo').hidden = cual !== 'consejo';
  $('coListas').hidden = cual !== 'listas';
  for (const b of document.querySelectorAll('[data-compras]')) b.setAttribute('aria-pressed', String(b.dataset.compras === cual));
  ver('compras');
}

function pintarCompras() {
  const elegido = $('coRubro').value;
  $('coRubro').replaceChildren(new Option('Según el nombre', ''), ...rubrosElegibles().map((r) => new Option(ETIQUETA_RUBRO[r] || r, r)));
  $('coRubro').value = elegido;
  pintarRespuesta();
  pintarListas();
}

function iniciarVistas() {
  for (const b of document.querySelectorAll('[data-ir]')) b.onclick = () => ver(b.dataset.ir);
  for (const b of document.querySelectorAll('[data-compras]')) b.onclick = () => verCompras(b.dataset.compras);
  for (const b of document.querySelectorAll('[data-periodo]')) b.onclick = () => {
    for (const o of document.querySelectorAll('[data-periodo]')) o.setAttribute('aria-pressed', String(o === b));
    $('porMes').hidden = b.dataset.periodo !== 'mes';
    $('porQuincena').hidden = b.dataset.periodo === 'mes';
  };
  for (const id of ['plan', 'tope', 'producto', 'listaEd', 'comprado']) $(id).onclick = (ev) => { if (ev.target === $(id)) $(id).close(); };
  for (const [boton, id] of [['plCancelar', 'plan'], ['toCancelar', 'tope'], ['prCancelar', 'producto'], ['leCancelar', 'listaEd'], ['cpCancelar', 'comprado']]) $(boton).onclick = () => $(id).close();

  $('abrirPlan').onclick = abrirPlan;
  $('plGuardar').onclick = async () => {
    await guardarPlan({ ingreso: deMiles('plIngreso'), proximo: $('plProximo').value, abono: deMiles('plAbono'), colchon: deMiles('plColchon') });
    $('plan').close();
    mensaje('Plan guardado');
  };
  const ponerTope = async (v) => {
    const t = { ...topes() };
    if (v) t[topeDe] = v; else delete t[topeDe];
    await guardarPlan({ topes: t });
    $('tope').close();
  };
  $('toGuardar').onclick = () => (deMiles('toValor') ? ponerTope(deMiles('toValor')) : mensaje('Escribe el tope'));
  $('toQuitar').onclick = () => ponerTope(0);

  $('coForma').onsubmit = (ev) => { ev.preventDefault(); leerConsulta(); };
  for (const r of document.querySelectorAll('[name=coFormaPago]')) r.onchange = () => { $('coCuotasFila').hidden = r.value !== 'tarjeta'; };

  $('liForma').onsubmit = async (ev) => {
    ev.preventDefault();
    const p = leerProducto($('liTexto').value);
    if (!Q.clave(p.n)) return mensaje('Escribe el producto');
    if (!p.p) p.p = precioConocido(p.n);
    $('liTexto').value = '';
    await cambiarLista(listaActiva, (l) => {
      const previo = l.items.find((i) => !i.ok && Q.clave(i.n) === Q.clave(p.n));
      if (previo) { previo.c = (previo.c || 1) + p.c; if (p.p) previo.p = p.p; } else l.items.push({ id: nuevoId(), ...p, ok: false });
    });
  };
  $('prGuardar').onclick = async () => {
    const n = $('prNombre').value.trim();
    if (!n) return mensaje('Escribe el producto');
    await cambiarLista(editandoProducto.lista, (l) => Object.assign(l.items.find((i) => i.id === editandoProducto.id), { n, c: Number($('prCantidad').value) || 1, p: deMiles('prPrecio') }));
    $('producto').close();
  };
  $('prBorrar').onclick = async () => {
    await cambiarLista(editandoProducto.lista, (l) => { l.items = l.items.filter((i) => i.id !== editandoProducto.id); });
    $('producto').close();
  };
  $('liEditar').onclick = () => abrirLista(misListas().find((l) => l.id === listaActiva));
  $('leGuardar').onclick = async () => {
    const nombre = $('leNombre').value.trim();
    if (!nombre) return mensaje('Escribe el nombre de la lista');
    const listas = misListas();
    const l = listas.find((x) => x.id === editandoLista);
    if (l) Object.assign(l, { nombre, tipo: $('leTipo').value });
    else {
      listaActiva = nuevoId();
      listas.push({ id: listaActiva, nombre, tipo: $('leTipo').value, items: [] });
    }
    await guardarListas(listas);
    $('listaEd').close();
  };
  $('leBorrar').onclick = async () => {
    if (!confirm('¿Borrar esta lista con todo lo que tiene?')) return;
    await guardarListas(misListas().filter((x) => x.id !== editandoLista));
    $('listaEd').close();
  };

  $('liListo').onclick = () => {
    $('cpTotal').value = aMiles(Math.round(A.totalLista(misListas().find((l) => l.id === listaActiva)).listo));
    $('comprado').showModal();
  };
  const terminar = async (efectivo) => {
    const l = misListas().find((x) => x.id === listaActiva);
    const listos = l.items.filter((i) => i.ok);
    const total = deMiles('cpTotal');
    if (efectivo && !total) return mensaje('Escribe cuánto pagaste');
    if (efectivo) await llamar('agregar', { tipo: 'compra', monto: total, comercio: listos.length === 1 ? listos[0].n : l.nombre });
    await cambiarLista(l.id, (x) => { x.items = x.items.filter((i) => !i.ok); });
    // Se recuerda el precio para la próxima lista.
    const precios = { ...((datos.plan || {}).precios || {}) };
    for (const i of listos) if (i.p) precios[Q.clave(i.n)] = i.p;
    $('comprado').close();
    await guardarPlan({ precios });
    mensaje(efectivo ? 'Anotado como gasto en efectivo' : 'Listo, los quité de la lista');
  };
  $('cpBanco').onclick = () => terminar(false);
  $('cpEfectivo').onclick = () => terminar(true);
}
