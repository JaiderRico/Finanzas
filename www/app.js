'use strict';
const api = window.Capacitor?.Plugins?.Finanzas;
const $ = (id) => document.getElementById(id);

const TIPOS = {
  compra: 'Compra',
  transferencia_propia: 'Transferencia propia',
  ingreso: 'Ingreso',
  pago_tarjeta: 'Pago de tarjeta',
  otro: 'Otro'
};
const NU = 'com.nu.production';
const WALLET = 'com.google.android.apps.walletnfcrel';
const NEQUI = 'com.nequi.MobileApp';
const BANCOLOMBIA = 'co.com.bancolombia.personas.superapp';
const APPS = { factura: 'Factura', manual: 'A mano', [WALLET]: 'Billetera', [NEQUI]: 'Nequi', [BANCOLOMBIA]: 'Bancolombia' };
const EJEMPLOS = [
  ['Compra con Nu', NU, 'Compra aprobada', 'Tu compra en RAPPI por $25.000 fue aprobada'],
  ['Compra con Billetera', WALLET, 'Tiendas D1', '$18.400 con Nu ••1234'],
  ['Pago de tarjeta', NU, 'Nu', 'Recibimos tu pago de $200.000'],
  ['Ingreso', NU, 'Nu', 'Recibiste una transferencia de $850.000 de Empresa SAS'],
  ['Cajita (propia)', NU, 'Nu', 'Guardaste $50.000 en tu Cajita'],
  ['Envío a alguien', NU, 'Nu', 'Enviaste $40.000 a Carlos'],
  ['Compra con Bancolombia', BANCOLOMBIA, 'Bancolombia', 'Compraste $32.000 en PANADERIA CENTRAL con tu T.Deb *0000'],
  ['Sale de Bancolombia (1 de 2)', BANCOLOMBIA, 'Bancolombia', 'Transferiste $65.000 desde tu cuenta *0000'],
  ['Entra a Nequi (2 de 2)', NEQUI, 'Nequi', 'Recibiste $65.000 de una cuenta Bancolombia']
];

const pesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const hora = new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit' });
const SVG = 'http://www.w3.org/2000/svg';
let mes = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let datos = { lista: [], porRevisar: [] };
let editando = null;
let rubroEditor = '';
let faltaAntes = null;

function el(etiqueta, clase, texto) {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto != null) n.textContent = texto;
  return n;
}

function mensaje(texto) {
  const m = $('mensaje');
  m.textContent = texto;
  m.hidden = false;
  clearTimeout(mensaje.t);
  mensaje.t = setTimeout(() => (m.hidden = true), 3000);
}

async function llamar(metodo, args) {
  try {
    return await api[metodo](args || {});
  } catch (e) {
    mensaje(e.message || 'Algo falló');
    throw e;
  }
}

function svg(etiqueta, atributos) {
  const n = document.createElementNS(SVG, etiqueta);
  for (const [k, v] of Object.entries(atributos || {})) n.setAttribute(k, v);
  return n;
}

function icono(nombre) {
  const s = svg('svg', { class: 'icono', 'aria-hidden': 'true' });
  s.append(svg('use', { href: `#i-${nombre}` }));
  return s;
}

function vacio(titulo, texto) {
  const caja = el('div', 'vacio');
  const dibujo = svg('svg', { viewBox: '0 0 96 72', 'aria-hidden': 'true' });
  dibujo.append(
    svg('ellipse', { class: 'relleno', cx: 48, cy: 62, rx: 40, ry: 7 }),
    svg('path', { d: 'M28 10h40v50l-7-5-7 5-6-5-6 5-7-5-7 5z' }),
    svg('path', { d: 'M38 23h20M38 33h20M38 43h10' })
  );
  caja.append(dibujo, el('strong', '', titulo), el('div', '', texto));
  return caja;
}

const nombreDe = (m) => m.comercio || (m.tipo === 'pago_tarjeta' ? 'Abono a la tarjeta de crédito' : m.titulo || TIPOS[m.tipo]);

function conSigno(m) {
  if (m.monto == null) return '—';
  const valor = pesos.format(m.monto);
  if (m.duplicado_de) return valor;
  if (m.tipo === 'ingreso') return `+${valor}`;
  if (m.tipo === 'compra') return `−${valor}`;
  return valor;
}

function fila(m, conMotivo) {
  const b = el('button', 'mov');
  b.type = 'button';
  const circulo = el('span', `circulo ${m.tipo}`);
  circulo.append(icono(m.tipo));
  const centro = el('span', 'centro');
  centro.append(el('span', 'nombre', nombreDe(m)));
  const linea = [APPS[m.paquete] || 'Nu', hora.format(m.fecha)];
  if (m.tipo === 'compra' && !m.duplicado_de) linea.push(rubroDeMov(m));
  centro.append(el('small', '', linea.join(' · ')));
  const marcas = el('span', 'marcas');
  if (m.duplicado_de) marcas.append(el('span', 'etiqueta', 'Repetido: no suma'));
  else if (m.revisar) marcas.append(el('span', 'etiqueta revisar', 'Revisar'));
  if (m.tipo === 'transferencia_propia') marcas.append(el('span', 'etiqueta', 'Entre mis cuentas'));
  if (m.tipo === 'compra' && m.esCredito) marcas.append(el('span', 'etiqueta credito', 'Tarjeta de crédito'));
  if (m.tipo === 'pago_tarjeta' && !m.duplicado_de) marcas.append(el('span', 'etiqueta credito', 'No es gasto'));
  if (m.prueba) marcas.append(el('span', 'etiqueta', 'Prueba'));
  if (marcas.childNodes.length) centro.append(marcas);
  if (conMotivo && m.motivo) centro.append(el('small', '', m.motivo));
  if (m.nota) centro.append(el('small', '', m.nota));
  b.append(circulo, centro, el('span', `monto ${m.duplicado_de ? 'repetido' : m.tipo}`, conSigno(m)));
  b.onclick = () => editar(m);
  return b;
}

function nombreDia(fecha) {
  const d = new Date(fecha);
  const hoy = new Date();
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
  if (d.toDateString() === hoy.toDateString()) return 'Hoy';
  if (d.toDateString() === ayer.toDateString()) return 'Ayer';
  const mesCorto = d.toLocaleDateString('es-CO', { month: 'short' }).replace('.', '');
  return `${d.getDate()} de ${mesCorto}${d.getFullYear() === hoy.getFullYear() ? '' : ` de ${d.getFullYear()}`}`;
}

// Solo lo que cuenta: ni repetidos ni pruebas.
const cuenta = (m) => !m.duplicado_de && !m.prueba;

function pintarLista(destino, lista, sinNada, { totales = false, conMotivo = false } = {}) {
  if (!lista.length) return destino.replaceChildren(vacio(...sinNada));
  const dias = new Map();
  for (const m of lista) {
    const clave = new Date(m.fecha).toDateString();
    if (!dias.has(clave)) dias.set(clave, []);
    dias.get(clave).push(m);
  }
  const nodos = [];
  for (const movs of dias.values()) {
    const titulo = el('div', 'dia');
    titulo.append(el('span', '', nombreDia(movs[0].fecha)));
    if (totales) {
      const total = movs.filter(cuenta).reduce(
        (t, m) => t + (m.tipo === 'ingreso' ? m.monto || 0 : m.tipo === 'compra' ? -(m.monto || 0) : 0), 0);
      if (total) titulo.append(el('span', '', `${total > 0 ? '+' : '−'}${pesos.format(Math.abs(total))}`));
    }
    const grupo = el('div', 'grupo');
    grupo.append(...movs.map((m) => fila(m, conMotivo)));
    nodos.push(titulo, grupo);
  }
  destino.replaceChildren(...nodos);
}

function suma(tipo) {
  return datos.lista.filter((m) => m.tipo === tipo && cuenta(m)).reduce((t, m) => t + (m.monto || 0), 0);
}

const CUENTAS = { nu: 'Nu', nequi: 'Nequi', bancolombia: 'Bancolombia', efectivo: 'Efectivo' };
const SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

// Barras horizontales: [nombre, valor], ya en el orden en que se muestran.
function barras(destino, filas) {
  if (!filas.some(([, v]) => v > 0)) return destino.replaceChildren(el('p', 'nota', 'Sin gastos en este mes.'));
  const max = Math.max(...filas.map(([, v]) => v));
  destino.replaceChildren(...filas.map(([nombre, v]) => {
    const fila = el('div', 'barra');
    const riel = el('div', 'riel');
    const relleno = el('i');
    relleno.style.width = `${(v / max) * 100}%`;
    riel.append(relleno);
    fila.append(el('span', '', nombre), el('b', '', pesos.format(v)), riel);
    return fila;
  }));
}

async function pintarGraficas() {
  const del = mes;
  const antes = await llamar('movimientos', { desde: new Date(del.getFullYear(), del.getMonth() - 1, 1).getTime(), hasta: del.getTime() });
  if (del !== mes) return;
  const esGasto = (m) => m.tipo === 'compra' && cuenta(m) && m.monto > 0;
  const compras = datos.lista.filter(esGasto);
  const total = compras.reduce((t, m) => t + m.monto, 0);
  const previo = antes.lista.filter(esGasto).reduce((t, m) => t + m.monto, 0);
  $('grMes').textContent = $('mesNombre').textContent;
  $('grTotal').textContent = pesos.format(total);
  $('grCompara').textContent = previo
    ? `${pesos.format(Math.abs(total - previo))} ${total > previo ? 'más' : 'menos'} que el mes anterior (${pesos.format(previo)}).`
    : 'No hay gastos del mes anterior para comparar.';

  const dias = new Array(new Date(del.getFullYear(), del.getMonth() + 1, 0).getDate()).fill(0);
  const semana = new Array(7).fill(0);
  const comercios = new Map();
  for (const m of compras) {
    const d = new Date(m.fecha);
    dias[d.getDate() - 1] += m.monto;
    semana[d.getDay()] += m.monto;
    const nombre = (m.comercio || 'Sin comercio').trim();
    const previo = comercios.get(nombre.toLowerCase()) || [nombre, 0];
    previo[1] += m.monto;
    comercios.set(nombre.toLowerCase(), previo);
  }
  const max = Math.max(...dias, 1);
  const nombreDelDia = (i) => `${SEMANA[new Date(del.getFullYear(), del.getMonth(), i + 1).getDay()]} ${i + 1}`;
  $('grDia').textContent = 'Toca una barra para ver el día.';
  $('grDias').replaceChildren(...dias.map((v, i) => {
    const b = el('button', 'columna');
    b.type = 'button';
    b.setAttribute('aria-label', `${nombreDelDia(i)}: ${pesos.format(v)}`);
    const relleno = el('i');
    relleno.style.height = `${(v / max) * 100}%`;
    b.append(relleno);
    b.onclick = () => ($('grDia').textContent = `${nombreDelDia(i)}: ${pesos.format(v)}`);
    return b;
  }));
  barras($('grTop'), dias.map((v, i) => [nombreDelDia(i), v]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3));
  barras($('grComercios'), [...comercios.values()].sort((a, b) => b[1] - a[1]).slice(0, 8));
  barras($('grSemana'), total ? [1, 2, 3, 4, 5, 6, 0].map((d) => [SEMANA[d], semana[d]]) : []);
}

const QUE_ES = [
  ['Nu crédito', 'nu', true], ['Nu ahorros / débito', 'nu', false], ['Nequi', 'nequi', false],
  ['Bancolombia', 'bancolombia', false], ['Otra (no es mía)', 'otra', false]
];

async function guardarTarjeta(datosTarjeta) {
  await llamar('guardarTarjeta', datosTarjeta);
  cargar();
}

function pintarTarjetas() {
  $('tarjetasNuevas').replaceChildren(...(datos.tarjetasNuevas || []).slice(0, 1).map((t) => {
    const caja = el('div', 'tarjeta pregunta');
    const botones = el('div', 'opciones');
    botones.append(...QUE_ES.map(([nombre, c, credito]) => {
      const b = el('button', 'sec', nombre);
      b.type = 'button';
      b.onclick = () => guardarTarjeta({ numero: t.numero, cuenta: c, credito });
      return b;
    }));
    caja.append(el('h2', '', `¿Qué es la terminada en ${t.numero}?`), el('p', 'nota', t.aviso), botones);
    return caja;
  }));
  const lista = (datos.tarjetas || []).map((t) => {
    const li = el('li');
    const quitar = el('button', 'sec', 'Cambiar');
    quitar.type = 'button';
    quitar.onclick = () => guardarTarjeta({ numero: t.numero });
    const que = QUE_ES.find(([, c, cr]) => c === t.cuenta && cr === t.credito);
    li.append(el('span', '', `•• ${t.numero} · ${que ? que[0] : t.cuenta}`), quitar);
    return li;
  });
  $('misTarjetas').replaceChildren(...(lista.length ? lista : [el('li', 'nota', 'Todavía ninguno. Te pregunto cuando salga uno.')]));
}

let fijoEditando = null;
// Con qué quincena se paga: 15 o 30. Los de la 1.12 traían días del mes.
const quincenasDe = (f) => f.q || [...new Set((f.dias || []).map((d) => (d <= 15 ? 15 : 30)))];

// La quincena de la plata que te cayó último: del 15 al día antes del último del mes, la del 15; si no, la del 30.
function quincenaActual() {
  const h = new Date();
  const fin = new Date(h.getFullYear(), h.getMonth() + 1, 0).getDate();
  return h.getDate() >= 15 && h.getDate() < fin ? 15 : 30;
}

function pintarFijos() {
  const lista = datos.fijos || [];
  const pasajes = pasajesQuincena(datos.transporte || {});
  const de = (q) => lista.filter((f) => quincenasDe(f).includes(q)).reduce((s, f) => s + f.monto, 0) + pasajes;
  const ahora = quincenaActual();
  $('fijosTotal').textContent = lista.length || pasajes
    ? `Con la quincena del 15: ${pesos.format(de(15))}${ahora === 15 ? ' (la de ahora)' : ''}. Con la del 30: ${pesos.format(de(30))}${ahora === 30 ? ' (la de ahora)' : ''}.${pasajes ? ` Incluye ${pesos.format(pasajes)} de pasajes en cada una.` : ''}`
    : 'Todavía no tienes gastos fijos.';
  $('fijos').replaceChildren(...lista.map((f, i) => {
    const li = el('li');
    const boton = el('button', 'sec', 'Editar');
    boton.type = 'button';
    boton.onclick = () => abrirFijo(i);
    const texto = el('span', '', f.nombre);
    texto.append(el('br'), el('small', '', `${pesos.format(f.monto)} · quincena del ${quincenasDe(f).join(' y ')}`));
    li.append(texto, boton);
    return li;
  }));
}

function pintarSugeridos() {
  $('fijosSugeridos').replaceChildren(...(datos.fijosSugeridos || []).slice(0, 1).map((s) => {
    const caja = el('div', 'tarjeta pregunta');
    const botones = el('div', 'opciones');
    const si = el('button', '', 'Sí, es fijo');
    si.type = 'button';
    si.onclick = async () => { await llamar('aceptarFijoSugerido', { nombre: s.nombre, monto: s.monto, q: s.q }); cargar(); };
    const no = el('button', 'sec', 'No es fijo');
    no.type = 'button';
    no.onclick = async () => { await llamar('ignorarFijoSugerido', { clave: s.clave }); cargar(); };
    botones.append(si, no);
    caja.append(
      el('h2', '', '¿Es un gasto fijo?'),
      el('p', 'nota', `Pagaste «${s.nombre}» por ${pesos.format(s.monto)} ${s.veces} veces, más o menos en las mismas fechas. Si lo dices, lo cuento con la quincena del ${s.q.join(' y ')}.`),
      botones
    );
    return caja;
  }));
}

function abrirFijo(i) {
  fijoEditando = i;
  const f = i == null ? { nombre: '', monto: '' } : datos.fijos[i];
  $('fiNombre').value = f.nombre;
  $('fiMonto').value = f.monto;
  const q = i == null ? [] : quincenasDe(f);
  $('fiQ15').checked = q.includes(15);
  $('fiQ30').checked = q.includes(30);
  $('fiBorrar').hidden = i == null;
  $('fijo').showModal();
}

// Un viaje de ida y de vuelta por cada día que voy, durante dos semanas.
function pasajesQuincena(t) {
  const viaje = (t.usa === 'personal' ? t.personal : t.estudiantil) || 0;
  return viaje * 2 * (t.dias || 0) * 2;
}

function pintarTransporte() {
  const t = datos.transporte || {};
  if ($('tarjetaTransporte').contains(document.activeElement) && document.activeElement.matches('input, select')) return;
  $('trUsa').value = t.usa === 'personal' ? 'personal' : 'estudiantil';
  $('trEstudiantil').value = t.estudiantil || '';
  $('trPersonal').value = t.personal || '';
  $('trDias').value = t.dias || '';
  const viaje = (t.usa === 'personal' ? t.personal : t.estudiantil) || 0;
  $('trResumen').textContent = viaje
    ? `Con la ${t.usa === 'personal' ? 'personal' : 'estudiantil'}: ${pesos.format(viaje * 2)} por día, unos ${pesos.format(pasajesQuincena(t))} por quincena.`
    : `Falta el valor del viaje con la ${t.usa === 'personal' ? 'personal' : 'estudiantil'}.`;
}

let resolviendo = null;

function pintarPendientes() {
  const lista = datos.pendientes || [];
  const total = lista.reduce((t, p) => t + p.monto, 0);
  $('pendientesTotal').textContent = lista.length
    ? `Por pagar: ${pesos.format(total)}. No se descuenta hasta que lo pagues.`
    : 'No tienes gastos pendientes.';
  $('pendientes').replaceChildren(...lista.map((p) => {
    const li = el('li');
    const boton = el('button', 'sec', 'Resolver');
    boton.type = 'button';
    boton.onclick = () => {
      resolviendo = p;
      $('rsTitulo').textContent = `${p.nombre} · ${pesos.format(p.monto)}`;
      $('resolver').showModal();
    };
    const texto = el('span', '', p.nombre);
    texto.append(el('br'), el('small', '', [pesos.format(p.monto), p.cuando].filter(Boolean).join(' · ')));
    li.append(texto, boton);
    return li;
  }));
}

function pintarDona() {
  const compras = datos.lista.filter((m) => m.tipo === 'compra' && cuenta(m) && m.monto > 0);
  if (compras.length < 2) {
    $('dona').replaceChildren(vacio('Aún hay poco para graficar', 'Con dos compras o más verás en qué se va la plata.'));
    return;
  }
  const porRubro = new Map();
  for (const m of compras) {
    const nombre = rubroDeMov(m);
    const previo = porRubro.get(nombre) || { nombre, total: 0 };
    previo.total += m.monto;
    porRubro.set(nombre, previo);
  }
  const partes = [...porRubro.values()].sort((a, b) => (a.nombre === 'Otros') - (b.nombre === 'Otros') || b.total - a.total);
  const total = partes.reduce((t, p) => t + p.total, 0);

  const dibujo = svg('svg', { viewBox: '0 0 42 42', role: 'img', 'aria-label': 'Gastos del mes por rubro' });
  const leyenda = el('ul', 'leyenda');
  let inicio = 0;
  partes.forEach((p) => {
    const color = colorRubro(p.nombre);
    const pct = (p.total / total) * 100;
    // Radio 15.915: la circunferencia mide 100, así cada tramo es su porcentaje.
    const arco = svg('circle', { cx: 21, cy: 21, r: 15.915, 'stroke-dasharray': `${pct} ${100 - pct}`, 'stroke-dashoffset': -inicio });
    arco.style.stroke = color;
    dibujo.append(arco);
    inicio += pct;
    const li = el('li');
    const punto = el('i');
    punto.style.background = color;
    li.append(punto, el('span', '', p.nombre), el('b', '', pesos.format(p.total)));
    li.title = `${p.nombre}: ${pesos.format(p.total)}`;
    leyenda.append(li);
  });
  const caja = el('div', 'dona');
  caja.append(dibujo, leyenda);
  $('dona').replaceChildren(caja);
}

// ---- Rubros: la app pregunta una vez por cada comercio y lo recuerda ----
const Q = window.Quincena;
const ETIQUETA_RUBRO = { Comida: 'Comida / domicilios' };
const COLOR_RUBRO = { 'Gastos fijos': 1, Supermercado: 4, Comida: 2, Transporte: 3, Salud: 7, Hogar: 5, Ocio: 8, Otros: 6 };
const LIBRES = [1, 5, 7, 3, 8, 2, 4];
const reglas = () => datos.rubros || [];
const fijosConQ = () => (datos.fijos || []).map((f) => ({ ...f, q: quincenasDe(f) }));
const rubroDeMov = (m) => Q.rubroDe(m, fijosConQ(), reglas()).rubro;
const saltados = new Set();

function colorRubro(nombre) {
  if (COLOR_RUBRO[nombre]) return `var(--c${COLOR_RUBRO[nombre]})`;
  let h = 0;
  for (const c of String(nombre)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `var(--c${LIBRES[h % LIBRES.length]})`;
}

// Los rubros para elegir: los de siempre y los que ya inventaste.
function rubrosElegibles() {
  const propios = reglas().map((r) => r.rubro).filter((r) => r && !Q.RUBROS.includes(r));
  return [...Q.RUBROS, ...new Set(propios)];
}

async function guardarRubro(comercio, rubro) {
  await llamar('guardarRubro', { comercio, rubro });
  datos.rubros = Q.ponerRegla(reglas(), comercio, rubro);
  mensaje(rubro ? `Listo: ${comercio} → ${rubro}` : `Olvidé el rubro de ${comercio}`);
  cargar();
}

function pintarRubrosNuevos() {
  const faltan = Q.sinRubro(datos.lista, fijosConQ(), reglas()).filter((c) => !saltados.has(Q.clave(c.comercio)));
  const c = faltan[0];
  if (!c) return $('rubrosNuevos').replaceChildren();
  const caja = el('div', 'tarjeta pregunta rubroPregunta');
  const cabeza = el('div', 'cabeza');
  const insignia = el('span', 'insignia');
  insignia.append(icono('etiqueta'));
  const titulo = el('span');
  titulo.append(el('h2', '', `¿Qué es «${c.comercio}»?`),
    el('small', '', `${veces(c.veces, 'compra', 'compras')} este mes · ${pesos.format(c.total)}`));
  cabeza.append(insignia, titulo);
  const botones = el('div', 'chips-rubro');
  botones.append(...Q.RUBROS.map((r) => {
    const b = el('button', 'chip-rubro', ETIQUETA_RUBRO[r] || r);
    b.type = 'button';
    b.style.setProperty('--color', colorRubro(r));
    b.onclick = () => guardarRubro(c.comercio, r);
    return b;
  }));
  const otro = el('button', 'chip-rubro otro', 'Otro…');
  otro.type = 'button';
  otro.onclick = () => abrirRubro(c.comercio, '');
  botones.append(otro);
  const despues = el('button', 'sec', faltan.length > 2 ? `Ahora no (quedan ${faltan.length - 1})` : faltan.length === 2 ? 'Ahora no (queda 1)' : 'Ahora no');
  despues.type = 'button';
  despues.onclick = () => { saltados.add(Q.clave(c.comercio)); pintarRubrosNuevos(); };
  const pie = el('div', 'botones');
  pie.append(despues);
  caja.append(cabeza, el('p', 'nota', 'Lo aprendo una vez y lo uso siempre, también con lo de antes. Lo puedes cambiar en Ajustes.'), botones, pie);
  $('rubrosNuevos').replaceChildren(caja);
}

function pintarMisRubros() {
  const lista = [...reglas()].sort((a, b) => a.rubro.localeCompare(b.rubro, 'es') || a.comercio.localeCompare(b.comercio, 'es'));
  $('misRubros').replaceChildren(...(lista.length ? lista.map((r) => {
    const li = el('li');
    const texto = el('span', 'regla');
    const pill = el('span', 'pill-rubro', r.rubro);
    pill.style.setProperty('--color', colorRubro(r.rubro));
    texto.append(el('span', 'nom', r.comercio), pill);
    const b = el('button', 'sec', 'Cambiar');
    b.type = 'button';
    b.onclick = () => abrirRubro(r.comercio, r.rubro);
    li.append(texto, b);
    return li;
  }) : [el('li', 'nota', 'Todavía ninguno. Cuando un comercio salga sin rubro, te pregunto.')]));
}

let rubroAbierto = { comercio: '', elegido: '' };

function pintarOpcionesRubro() {
  $('ruOpciones').replaceChildren(...rubrosElegibles().map((r) => {
    const b = el('button', 'chip-rubro', ETIQUETA_RUBRO[r] || r);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(rubroAbierto.elegido === r));
    b.style.setProperty('--color', colorRubro(r));
    b.onclick = () => { rubroAbierto.elegido = r; $('ruNuevo').value = ''; pintarOpcionesRubro(); };
    return b;
  }));
}

function abrirRubro(comercio, actual) {
  rubroAbierto = { comercio: comercio || '', elegido: actual || '' };
  $('ruComercioFila').hidden = !!comercio;
  $('ruComercio').value = '';
  $('ruTitulo').textContent = comercio ? `¿Qué es «${comercio}»?` : 'Enseñar un comercio';
  $('ruAyuda').textContent = comercio
    ? 'Todo lo que compres ahí irá a este rubro, también lo de antes.'
    : 'Escríbelo como sale en el aviso del banco. Basta con una parte del nombre.';
  $('ruNuevo').value = '';
  $('ruBorrar').hidden = !actual;
  pintarOpcionesRubro();
  $('rubro').showModal();
}

// ---- Quincena: cuánto llegó y en qué se fue ----
const diaCorto = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short' });
let quincena = Q.quincenaDe(new Date());
const conMenos = (v) => `${v < 0 ? '−' : ''}${pesos.format(Math.abs(v))}`;
const fechaCorta = (d) => diaCorto.format(d).replace('.', '');

function filaMov(m, { conRubro = false, tarjeta = false, abono = false } = {}) {
  const li = el('li');
  const texto = el('span', '', abono ? 'Abono a la tarjeta' : nombreDe(m));
  const detalle = [fechaCorta(new Date(m.fecha))];
  if (m.fijoNombre) detalle.push(m.fijoNombre);
  if (conRubro && m.rubro) detalle.push(m.rubro);
  if (abono) detalle.push(APPS[m.paquete] || 'Nu');
  texto.append(el('br'), el('small', '', detalle.join(' · ')));
  if (tarjeta && m.esCredito) texto.append(el('span', 'etiqueta credito', 'Tarjeta'));
  if (abono) texto.append(el('span', 'etiqueta', 'No es gasto'));
  if (m.items && m.items.length) {
    const items = el('ul', 'items');
    items.append(...m.items.map((it) => el('li', '', it.valor ? `${it.nombre} · ${pesos.format(it.valor)}` : it.nombre)));
    texto.append(items);
  }
  li.append(texto, el('b', '', pesos.format(m.monto)));
  return li;
}

// Una fila que se abre: punto de color, nombre, total y (si hay base) el porcentaje.
function rubroPlegable(nombre, color, total, base, extra, contenido, signo = '') {
  const d = el('details', 'rubro');
  const s = el('summary');
  const punto = el('i', 'punto');
  punto.style.background = color;
  const nom = el('span', 'nom', nombre);
  if (extra) nom.append(el('small', '', extra));
  s.append(punto, nom, el('b', '', `${signo}${pesos.format(total)}`));
  if (base) s.append(el('small', 'pct', `${Math.round((total / base) * 100)} %`));
  s.append(icono('der'));
  d.append(s, contenido);
  return d;
}

const veces = (n, una, varias) => `${n} ${n === 1 ? una : varias}`;

function listaMovs(movs, opciones) {
  const ul = el('ul', 'porCuenta movsRubro');
  ul.append(...movs.map((m) => filaMov(m, opciones)));
  return ul;
}

function pintarBloques(res, r) {
  // 1. Plata en cuentas (liquidez): lo de hoy, por cuenta.
  const saldos = r.saldos || {};
  const cuentas = Object.entries(CUENTAS).filter(([c]) => saldos[c] != null);
  $('lqTotal').textContent = r.tengo == null ? '—' : conMenos(r.tengo);
  $('lqTotal').classList.toggle('menos', (r.tengo || 0) < 0);
  $('lqCuentas').replaceChildren(...cuentas.map(([c, n]) => {
    const li = el('li');
    li.append(el('span', '', n), el('b', '', conMenos(saldos[c])));
    return li;
  }));
  const flujo = [`entró ${pesos.format(res.llego)}`];
  if (res.debito.total + res.efectivo.total) flujo.push(`salió ${pesos.format(res.debito.total + res.efectivo.total)} en compras`);
  if (res.tarjeta.pagado) flujo.push(`${pesos.format(res.tarjeta.pagado)} fue a la tarjeta`);
  $('lqNota').textContent = cuentas.length
    ? `En esta quincena ${flujo.join(', ')}. Si el banco muestra unos pesos de diferencia no pasa nada; para cuadrar, toca Ajustar en Movimientos.`
    : 'Todavía no has escrito cuánto tienes. Ve a Movimientos → Ajustar y escribe lo que ves en cada cuenta.';

  // 2. Tarjeta de crédito: lo que debes hoy, compras con ella y abonos de la quincena.
  const t = res.tarjeta;
  $('tcDebo').textContent = r.debo == null ? '—' : pesos.format(r.debo);
  const filas = [];
  filas.push(t.compras.length
    ? rubroPlegable('Compras con la tarjeta', 'var(--pago)', t.comprado, 0, `${veces(t.compras.length, 'compra', 'compras')} · suben la deuda`,
      listaMovs(t.compras, { conRubro: true }), '+')
    : filaQuieta('Compras con la tarjeta', 'Ninguna en esta quincena', 'var(--pago)'));
  filas.push(t.pagos.length
    ? rubroPlegable('Abonos a la tarjeta', 'var(--ingreso)', t.pagado, 0, `${veces(t.pagos.length, 'abono', 'abonos')} · bajan la deuda`,
      listaMovs(t.pagos, { abono: true }), '−')
    : filaQuieta('Abonos a la tarjeta', 'Ninguno en esta quincena', 'var(--ingreso)'));
  $('tcFilas').replaceChildren(...filas);
  const cambio = t.comprado - t.pagado;
  $('tcNota').textContent = (r.debo == null ? 'Escribe cuánto debes en Movimientos → Ajustar para ver la deuda al día. ' : '') +
    (t.comprado || t.pagado
      ? `En esta quincena la deuda ${cambio > 0 ? 'subió' : cambio < 0 ? 'bajó' : 'quedó igual'}${cambio ? ` ${pesos.format(Math.abs(cambio))}` : ''}. Los abonos no cuentan como gasto: cada compra ya se contó el día que la hiciste.`
      : 'Sin compras ni abonos con la tarjeta en esta quincena.');

  // 3. Gastos con débito y efectivo.
  $('dbTotal').textContent = pesos.format(res.debito.total + res.efectivo.total);
  const db = [];
  if (res.debito.movs.length) db.push(rubroPlegable('Débito y transferencias', 'var(--gasto)', res.debito.total, 0,
    veces(res.debito.movs.length, 'pago', 'pagos'), listaMovs(res.debito.movs, { conRubro: true })));
  if (res.efectivo.movs.length) db.push(rubroPlegable('Efectivo', 'var(--c5)', res.efectivo.total, 0,
    veces(res.efectivo.movs.length, 'pago', 'pagos'), listaMovs(res.efectivo.movs, { conRubro: true })));
  $('dbFilas').replaceChildren(...(db.length ? db : [filaQuieta('Sin compras con débito ni efectivo', 'en esta quincena', 'var(--gasto)')]));
}

function filaQuieta(nombre, detalle, color) {
  const d = el('div', 'rubro quieto');
  const punto = el('i', 'punto');
  punto.style.background = color;
  const nom = el('span', 'nom', nombre);
  nom.append(el('small', '', detalle));
  d.append(punto, nom);
  return d;
}

async function pintarQuincena() {
  const pedida = quincena;
  const { desde, hasta } = Q.ventana(pedida);
  const r = await llamar('movimientos', { desde: desde.getTime(), hasta: hasta.getTime() });
  if (pedida !== quincena) return;
  const fijos = (r.fijos || []).map((f) => ({ ...f, q: quincenasDe(f) }));
  const t = r.transporte || {};
  const res = Q.resumen({ lista: r.lista, fijos, pasajes: pasajesQuincena(t), q: pedida.q, reglas: r.rubros || [] });
  const nombreMes = desde.toLocaleDateString('es-CO', { month: 'long' });
  $('qNombre').textContent = `Quincena del ${pedida.q} · ${nombreMes}`;
  $('qFechas').textContent = `Del ${fechaCorta(desde)} al ${fechaCorta(new Date(hasta.getTime() - 864e5))}`;
  $('qDespues').disabled = Q.igual(pedida, Q.quincenaDe(new Date()));
  $('qLibre').textContent = conMenos(res.libre);
  $('qLibre').classList.toggle('menos', res.libre < 0);
  $('qLlego').textContent = pesos.format(res.llego);
  $('qGastado').textContent = pesos.format(res.gastado);
  $('qFalta').textContent = pesos.format(res.faltaFijos + res.pasajes);
  const partesGasto = [];
  if (res.debito.total + res.efectivo.total) partesGasto.push(`${pesos.format(res.debito.total + res.efectivo.total)} con débito y efectivo`);
  if (res.tarjeta.comprado) partesGasto.push(`${pesos.format(res.tarjeta.comprado)} con la tarjeta`);
  $('qNota').textContent = res.llego
    ? `${pesos.format(res.llego)} que llegó − ${pesos.format(res.gastado)} gastado${partesGasto.length > 1 ? ` (${partesGasto.join(' y ')})` : ''} − ${pesos.format(res.faltaFijos)} de fijos sin pagar − ${pesos.format(res.pasajes)} de pasajes por recargar.${res.tarjeta.pagado ? ' Los abonos a la tarjeta no se restan.' : ''}`
    : 'Todavía no hay ingresos en esta quincena. Cuando te llegue la plata, se resta de ahí.';
  pintarBloques(res, r);

  // Barra: cada rubro, los pasajes por recargar y lo que queda libre, sobre lo que llegó.
  const usado = res.gastado + res.pasajes;
  const base = Math.max(res.llego, usado);
  const partes = res.rubros.map((g) => ({ ...g, color: colorRubro(g.nombre) }));
  if (!res.llego && !res.gastado) {
    $('qBase').textContent = '';
    $('qBarra').replaceChildren();
    $('qBarra').hidden = true;
    $('qRubros').replaceChildren(vacio('Nada en esta quincena', 'Cuando te llegue plata o compres algo, aquí verás en qué se fue.'));
  } else {
    $('qBarra').hidden = false;
    $('qBase').textContent = res.llego
      ? `De ${pesos.format(res.llego)} que te llegó${usado > res.llego ? ' (gastaste más de lo que llegó)' : ''}. Incluye lo comprado con la tarjeta. Toca un rubro para ver el detalle.`
      : 'Sin ingresos en esta quincena: se compara con lo gastado. Toca un rubro para ver el detalle.';
    const tramos = [...partes.map((p) => [p.nombre, p.total, p.color, ''])];
    if (res.pasajes) tramos.push(['Pasajes por recargar (estimado)', res.pasajes, 'var(--c6)', 'estimado']);
    if (res.llego > usado) tramos.push(['Libre', res.llego - usado, 'var(--gris-suave)', 'libre']);
    $('qBarra').setAttribute('aria-label', tramos.map(([n, v]) => `${n}: ${pesos.format(v)}`).join(', '));
    $('qBarra').replaceChildren(...tramos.map(([n, v, color, clase]) => {
      const i = el('i', clase);
      i.style.width = `${(v / base) * 100}%`;
      i.style.setProperty('--color', color);
      i.title = `${n}: ${pesos.format(v)}`;
      return i;
    }));
    const filas = partes.map((p) => {
      const conTarjeta = p.movs.filter((m) => m.esCredito).length;
      const extra = veces(p.movs.length, 'pago', 'pagos') + (conTarjeta ? ` · ${conTarjeta} con tarjeta` : '');
      return rubroPlegable(p.nombre, p.color, p.total, base, extra, listaMovs(p.movs, { tarjeta: true }));
    });
    if (res.pasajesEstimado) {
      const nota = res.recargado
        ? `Estimado con tu tarifa: ${pesos.format(res.pasajesEstimado)}. Ya recargaste ${pesos.format(res.recargado)} (está en Transporte)${res.pasajes ? `; faltan ${pesos.format(res.pasajes)}.` : ', así que no se resta nada más.'}`
        : `Calculado con tu tarifa: ida y vuelta, ${t.dias || 0} días por semana, dos semanas. Cuando recargues la cívica, la recarga se descuenta de aquí.`;
      if (res.pasajes) {
        filas.push(rubroPlegable('Pasajes por recargar', 'var(--c6)', res.pasajes, base, 'estimado', el('p', 'nota', nota)));
        filas[filas.length - 1].classList.add('estimado');
      } else {
        filas.push(filaQuieta('Pasajes cubiertos', nota, 'var(--c3)'));
      }
    }
    if (res.llego > usado) {
      const libre = el('div', 'rubro libre');
      const punto = el('i', 'punto');
      punto.style.background = 'var(--gris-suave)';
      libre.append(punto, el('span', 'nom', 'Sin gastar'), el('b', '', pesos.format(res.llego - usado)),
        el('small', 'pct', `${Math.round(((res.llego - usado) / base) * 100)} %`));
      filas.push(libre);
    }
    $('qRubros').replaceChildren(...filas);
  }

  const fila = (nombre, detalle, estado, clase) => {
    const li = el('li');
    const texto = el('span', '', nombre);
    texto.append(el('br'), el('small', '', detalle));
    li.append(texto, el('span', `etiqueta ${clase}`, estado));
    return li;
  };
  const ESTADOS = {
    pagado: (f) => fila(f.nombre, `Planeado ${pesos.format(f.monto)} · pagaste ${pesos.format(f.pagado)}`, '✓ Pagado', 'pagado'),
    distinto: (f) => fila(f.nombre, `Planeado ${pesos.format(f.monto)} · más de 10 % de diferencia`, `Pagado distinto: ${pesos.format(f.pagado)}`, 'revisar'),
    falta: (f) => fila(f.nombre, `Planeado ${pesos.format(f.monto)}`, 'Falta', 'falta')
  };
  const filasFijos = res.fijos.map((f) => ESTADOS[f.estado](f));
  if (res.pasajesEstimado) {
    filasFijos.push(res.pasajes
      ? fila('Pasajes', `${pesos.format(res.pasajesEstimado)} estimado${res.recargado ? ` · recargaste ${pesos.format(res.recargado)}` : ''}`, `Falta ${pesos.format(res.pasajes)}`, 'falta')
      : fila('Pasajes', `${pesos.format(res.pasajesEstimado)} estimado · recargaste ${pesos.format(res.recargado)}`, '✓ Cubiertos', 'pagado'));
  }
  $('qFijos').replaceChildren(...(filasFijos.length ? filasFijos
    : [el('li', 'nota', `No tienes gastos fijos con la quincena del ${pedida.q}. Agrégalos en Movimientos → Gastos fijos.`)]));
}

function moverQuincena(paso) {
  quincena = Q.mover(quincena, paso);
  pintarQuincena().catch(() => {});
}

async function cargar() {
  const hasta = new Date(mes.getFullYear(), mes.getMonth() + 1, 1);
  datos = await llamar('movimientos', { desde: mes.getTime(), hasta: hasta.getTime() });
  const nombre = mes.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  $('mesNombre').textContent = nombre[0].toUpperCase() + nombre.slice(1);
  const gastos = suma('compra');
  const ingresos = suma('ingreso');
  const balance = ingresos - gastos;
  $('balance').textContent = `${balance < 0 ? '−' : ''}${pesos.format(Math.abs(balance))}`;
  $('balance').classList.toggle('menos', balance < 0);
  $('totGastos').textContent = pesos.format(gastos);
  $('totIngresos').textContent = pesos.format(ingresos);
  $('totTarjeta').textContent = pesos.format(suma('pago_tarjeta'));
  $('tengo').textContent = datos.tengo == null ? '—' : `${datos.tengo < 0 ? '−' : ''}${pesos.format(Math.abs(datos.tengo))}`;
  $('debo').textContent = datos.debo == null ? '—' : pesos.format(datos.debo);
  $('siPagas').hidden = datos.tengo == null || !datos.debo;
  if (datos.tengo != null && datos.debo) {
    const queda = datos.tengo - datos.debo;
    $('siPagas').textContent = `Si pagaras toda la tarjeta hoy te quedarían ${conMenos(queda)}.`;
  }
  const saldos = datos.saldos || {};
  $('porCuenta').replaceChildren(...Object.entries(CUENTAS).filter(([c]) => saldos[c] != null).map(([c, n]) => {
    const li = el('li');
    li.append(el('span', '', n), el('b', '', `${saldos[c] < 0 ? '−' : ''}${pesos.format(Math.abs(saldos[c]))}`));
    return li;
  }));
  pintarTarjetas();
  pintarPendientes();
  pintarFijos();
  pintarSugeridos();
  pintarRubrosNuevos();
  pintarMisRubros();
  pintarTransporte();
  pintarGraficas().catch(() => {});
  pintarQuincena().catch(() => {});
  pintarDona();
  pintarLista($('lista'), datos.lista,
    ['Sin movimientos este mes', 'Cuando tu banco avise una compra, aparece aquí sola.'], { totales: true });
  pintarLista($('listaRevisar'), datos.porRevisar,
    ['Todo al día', 'No hay nada por revisar.'], { conMotivo: true });
  $('nRevisar').textContent = datos.porRevisar.length;
  $('nRevisar').hidden = !datos.porRevisar.length;
}

let pausaHasta = 0;

async function estado() {
  const e = await llamar('estado');
  $('version').textContent = `v${e.version}`;
  if (!hayNueva && $('versionActual')) $('versionActual').textContent = e.version;
  $('p-acceso').classList.toggle('listo', e.acceso);
  $('p-restringido').hidden = e.acceso || e.android < 33;
  $('p-bateria').classList.toggle('listo', e.bateria);
  $('p-avisos').classList.toggle('listo', e.avisos);
  pausaHasta = e.pausaHasta || 0;
  $('lecturaBoton').textContent = pausaHasta ? 'Encender' : 'Apagar';
  $('lecturaBoton').classList.toggle('sec', !pausaHasta);
  $('lecturaTexto').textContent = !pausaHasta ? 'Leyendo tus avisos'
    : pausaHasta < 0 ? 'Apagada hasta que la enciendas'
      : `Apagada hasta ${new Date(pausaHasta).toLocaleString('es-CO', { weekday: 'long', hour: 'numeric', minute: '2-digit' })}`;
  $('estadoLector').textContent = pausaHasta ? 'La lectura está apagada por ti.' : e.conectado
    ? 'La lectura está activa.'
    : e.acceso ? 'Permiso dado; conectando la lectura…' : 'La lectura está apagada.';
  $('notaFabricante').textContent = /xiaomi|redmi|poco|oppo|realme|vivo|huawei|honor/i.test(e.fabricante)
    ? `En ${e.fabricante} activa además «Inicio automático» para Finanzas, o no volverá a leer tras reiniciar.`
    : '';
  const falta = !e.acceso ? 'Falta el acceso a notificaciones'
    : !e.bateria ? 'Falta quitar la optimización de batería'
      : !e.avisos ? 'Falta permitir los avisos de Finanzas' : '';
  $('alertaTexto').textContent = falta;
  $('alerta').hidden = !falta;
  $('resumenPermisos').textContent = falta || 'Todo listo. La app puede leer tus avisos.';
  // Se abre solo cuando empieza a faltar algo; después respeta lo que toques.
  if (falta !== faltaAntes) $('permisos').open = !!falta;
  faltaAntes = falta;
}

function editar(m) {
  editando = m;
  $('edOriginal').textContent = [m.titulo, m.texto].filter(Boolean).join('\n');
  $('edTipo').value = m.tipo;
  $('edMonto').value = m.monto ?? '';
  $('edComercio').value = m.comercio || '';
  $('edNota').value = m.nota || '';
  $('edNoDup').checked = false;
  const pend = datos.pendientes || [];
  $('edPendienteFila').hidden = !pend.length;
  $('edPendiente').replaceChildren(new Option('Ninguno', ''), ...pend.map((p) => new Option(`${p.nombre} · ${pesos.format(p.monto)}`, p.id)));
  $('edCredito').checked = !!m.esCredito;
  const comercio = (m.comercio || '').trim();
  $('edRubroFila').hidden = m.tipo !== 'compra' || !comercio;
  const aprendido = Q.rubroDe(m, [], reglas());
  rubroEditor = aprendido.origen === 'aprendido' ? aprendido.rubro : '';
  $('edRubro').replaceChildren(
    new Option(`Automático (${rubroDeMov(m)})`, ''),
    ...rubrosElegibles().map((r) => new Option(ETIQUETA_RUBRO[r] || r, r)),
    new Option('Otro rubro…', '__otro')
  );
  $('edRubro').value = rubroEditor;
  $('edDupFila').hidden = !m.duplicado_de;
  $('editor').showModal();
}

const TITULOS = { movimientos: 'Finanzas', graficas: 'Gráficas', revisar: 'Por revisar', ajustes: 'Ajustes' };

function ver(vista) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== `v-${vista}`;
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('activa', b.dataset.vista === vista);
  $('tituloVista').textContent = TITULOS[vista];
  window.scrollTo(0, 0);
}

async function pintarNube() {
  const n = await llamar('nube');
  $('nubeFuera').hidden = !!n.conectado;
  $('nubeDentro').hidden = !n.conectado;
  $('nubeEstado').textContent = n.conectado
    ? n.mensaje || 'Conectado.'
    : 'Conecta para que Claude registre por ti y quede una copia en tu Drive.';
}

function refrescar() {
  pintarNube().catch(() => {});
  estado();
  cargar();
  llamar('vistaPendiente').then((r) => r && r.vista && TITULOS[r.vista] && ver(r.vista));
}

// ---- Actualización automática: mira los Releases y deja instalar con un toque ----
const REVISION_CADA_MS = 6 * 60 * 60 * 1000;
let hayNueva = null;

function mostrarNueva(r) {
  hayNueva = r && r.hay ? r : null;
  $('avisoActualizar').hidden = !hayNueva;
  $('instalarActualizar').hidden = !hayNueva;
  if ($('versionActual') && r && r.actual) $('versionActual').textContent = r.actual;
  if (hayNueva) {
    $('avisoActualizarTexto').textContent = `Hay una versión nueva (${hayNueva.version}). Toca para actualizar.`;
    $('estadoActualizar').textContent = `Versión nueva disponible: ${hayNueva.version}. Tienes la ${r.actual}.`;
  } else if (r) {
    $('estadoActualizar').textContent = `Estás al día: versión ${r.actual}.`;
  }
}

async function buscarActualizacion(avisar) {
  try {
    const r = await api.buscarActualizacion();
    try { localStorage.setItem('ultimaRevision', String(Date.now())); } catch (e) { /* sin almacenamiento */ }
    mostrarNueva(r);
    if (avisar && !r.hay) mensaje('Ya tienes la última versión');
  } catch (e) {
    if (avisar) mensaje('No pude buscar: revisa tu internet');
  }
}

function revisarSiToca() {
  let ultima = 0;
  try { ultima = Number(localStorage.getItem('ultimaRevision')) || 0; } catch (e) { /* sin almacenamiento */ }
  if (Date.now() - ultima > REVISION_CADA_MS) buscarActualizacion(false);
}

async function instalarActualizacion() {
  if (!hayNueva) return;
  const barra = $('progresoActualizar');
  barra.value = 0;
  barra.hidden = false;
  $('instalarActualizar').disabled = true;
  try {
    const r = await api.instalarActualizacion();
    if (r && r.permiso === false) {
      mensaje('Activa «Permitir de esta fuente», vuelve y toca Actualizar otra vez');
    } else {
      $('estadoActualizar').textContent = 'Confirma la instalación en la pantalla de Android.';
    }
  } catch (e) {
    mensaje(e.message || 'No pude actualizar');
  } finally {
    barra.hidden = true;
    $('instalarActualizar').disabled = false;
  }
}

async function iniciar() {
  if (!api) {
    document.querySelector('main').replaceChildren(el('p', 'vacio', 'Esta pantalla solo funciona dentro de la app Android.'));
    return;
  }
  for (const [v, n] of Object.entries(TIPOS)) $('edTipo').append(new Option(n, v));
  EJEMPLOS.forEach((e, i) => $('ejemplo').append(new Option(e[0], i)));
  const ponerEjemplo = () => {
    const [, , titulo, texto] = EJEMPLOS[$('ejemplo').value];
    $('simTitulo').value = titulo;
    $('simTexto').value = texto;
  };
  $('ejemplo').onchange = ponerEjemplo;
  ponerEjemplo();

  for (const b of document.querySelectorAll('nav button')) b.onclick = () => ver(b.dataset.vista);
  for (const b of document.querySelectorAll('[data-accion]')) b.onclick = () => llamar(b.dataset.accion).then(estado);
  $('alerta').onclick = () => {
    ver('ajustes');
    $('permisos').open = true;
  };
  // Tocar fuera de la hoja la cierra.
  $('editor').onclick = (ev) => { if (ev.target === $('editor')) $('editor').close(); };
  $('mesAntes').onclick = () => { mes = new Date(mes.getFullYear(), mes.getMonth() - 1, 1); cargar(); };
  $('mesDespues').onclick = () => { mes = new Date(mes.getFullYear(), mes.getMonth() + 1, 1); cargar(); };

  const CAMPOS = [...Object.keys(CUENTAS), 'debo'];
  $('abrirSaldo').onclick = () => { for (const c of CAMPOS) $(`sa-${c}`).value = ''; $('saldo').showModal(); };
  $('saCancelar').onclick = () => $('saldo').close();
  $('saGuardar').onclick = async () => {
    const args = {};
    for (const campo of CAMPOS) {
      const v = $(`sa-${campo}`).value.trim();
      if (v !== '') args[campo] = Math.round(Number(v));
    }
    await llamar('fijarSaldo', args);
    $('saldo').close();
    cargar();
  };
  $('abrirNuevo').onclick = () => { $('nuMonto').value = ''; $('nuComercio').value = ''; $('nuevo').showModal(); };
  $('nuCancelar').onclick = () => $('nuevo').close();
  $('nuGuardar').onclick = async () => {
    await llamar('agregar', {
      tipo: $('nuTipo').value,
      monto: Math.round(Number($('nuMonto').value)) || 0,
      comercio: $('nuComercio').value.trim()
    });
    $('nuevo').close();
    cargar();
  };

  $('abrirPendiente').onclick = () => {
    for (const id of ['peNombre', 'peMonto', 'peCuando']) $(id).value = '';
    $('pendiente').showModal();
  };
  $('peCancelar').onclick = () => $('pendiente').close();
  $('peGuardar').onclick = async () => {
    await llamar('agregarPendiente', {
      nombre: $('peNombre').value.trim(),
      monto: Math.round(Number($('peMonto').value)) || 0,
      cuando: $('peCuando').value.trim()
    });
    $('pendiente').close();
    cargar();
  };
  const resolver = async (efectivo) => {
    await llamar('resolverPendiente', { id: resolviendo.id, efectivo });
    $('resolver').close();
    cargar();
  };
  $('rsBanco').onclick = () => resolver(false);
  $('rsEfectivo').onclick = () => resolver(true);
  $('rsBorrar').onclick = () => { if (confirm('¿Borrar este pendiente?')) resolver(false); };
  $('rsCancelar').onclick = () => $('resolver').close();

  $('abrirFijo').onclick = () => abrirFijo(null);
  $('fiCancelar').onclick = () => $('fijo').close();
  $('fiGuardar').onclick = async () => {
    const q = [...($('fiQ15').checked ? [15] : []), ...($('fiQ30').checked ? [30] : [])];
    const nuevo = { nombre: $('fiNombre').value.trim(), monto: Math.round(Number($('fiMonto').value)) || 0, q };
    if (!nuevo.nombre || nuevo.monto <= 0 || !q.length) return mensaje('Escribe de qué es, el valor y con cuál quincena');
    const lista = [...(datos.fijos || [])];
    if (fijoEditando == null) lista.push(nuevo); else lista[fijoEditando] = nuevo;
    await llamar('guardarFijos', { lista });
    $('fijo').close();
    cargar();
  };
  $('fiBorrar').onclick = async () => {
    if (!confirm('¿Borrar este gasto fijo?')) return;
    await llamar('guardarFijos', { lista: (datos.fijos || []).filter((_, i) => i !== fijoEditando) });
    $('fijo').close();
    cargar();
  };
  $('trGuardar').onclick = async () => {
    await llamar('guardarTransporte', {
      usa: $('trUsa').value,
      estudiantil: Math.round(Number($('trEstudiantil').value)) || 0,
      personal: Math.round(Number($('trPersonal').value)) || 0,
      dias: Math.round(Number($('trDias').value)) || 0
    });
    mensaje('Guardado');
    cargar();
  };

  $('edRubro').onchange = () => {
    if ($('edRubro').value !== '__otro') return;
    $('edRubro').value = rubroEditor;
    abrirRubro($('edComercio').value.trim(), rubroEditor);
  };
  $('abrirRubroNuevo').onclick = () => abrirRubro('', '');
  $('ruNuevo').oninput = () => { if ($('ruNuevo').value.trim() && rubroAbierto.elegido) { rubroAbierto.elegido = ''; pintarOpcionesRubro(); } };
  $('ruCancelar').onclick = () => $('rubro').close();
  $('rubro').onclick = (ev) => { if (ev.target === $('rubro')) $('rubro').close(); };
  $('ruGuardar').onclick = async () => {
    const comercio = rubroAbierto.comercio || $('ruComercio').value.trim();
    const rubro = $('ruNuevo').value.trim() || rubroAbierto.elegido;
    if (!Q.clave(comercio)) return mensaje('Escribe el comercio');
    if (!rubro) return mensaje('Elige o escribe un rubro');
    $('rubro').close();
    await guardarRubro(comercio, rubro);
  };
  $('ruBorrar').onclick = async () => {
    if (!confirm(`¿Olvidar el rubro de «${rubroAbierto.comercio}»? Volveré a preguntarte.`)) return;
    $('rubro').close();
    await guardarRubro(rubroAbierto.comercio, '');
  };

  $('grAntes').onclick = $('mesAntes').onclick;
  $('qAntes').onclick = () => moverQuincena(-1);
  $('qDespues').onclick = () => moverQuincena(1);
  $('grDespues').onclick = $('mesDespues').onclick;
  for (let h = 0; h < 24; h++) $('reHora').append(new Option(`${h % 12 || 12} ${h < 12 ? 'a. m.' : 'p. m.'}`, h));
  const resumen = await llamar('leerResumen');
  $('reActivo').checked = resumen.activo;
  $('reHora').value = resumen.hora;
  $('reActivo').onchange = $('reHora').onchange = () =>
    llamar('guardarResumen', { activo: $('reActivo').checked, hora: Number($('reHora').value) }).then(() => mensaje('Guardado'));
  $('reProbar').onclick = () => llamar('probarResumen');

  $('nubeConectar').onclick = async () => {
    $('nubeConectar').disabled = true;
    try {
      await llamar('conectarNube', { codigo: $('nubeCodigo').value });
      $('nubeCodigo').value = '';
      mensaje('Conectado');
    } finally {
      $('nubeConectar').disabled = false;
      pintarNube();
    }
  };
  $('nubeSalir').onclick = async () => { await llamar('desconectarNube'); pintarNube(); };
  $('nubeSincronizar').onclick = async () => {
    await llamar('sincronizarNube');
    mensaje('Sincronizando…');
    setTimeout(() => { pintarNube(); cargar(); }, 6000);
  };
  $('nubeRestaurar').onclick = async () => {
    if (!confirm('Esto cambia lo que hay en este celular por la copia de Drive. ¿Seguir?')) return;
    mensaje((await llamar('restaurarNube')).mensaje);
    refrescar();
  };

  const apagar = async (hastaLasSiete) => {
    await llamar('apagar', { hastaLasSiete });
    $('apagar').close();
    estado();
  };
  $('lecturaBoton').onclick = async () => {
    if (!pausaHasta) return $('apagar').showModal();
    await llamar('encender');
    refrescar();
  };
  $('apSiete').onclick = () => apagar(true);
  $('apSiempre').onclick = () => apagar(false);
  $('apCancelar').onclick = () => $('apagar').close();

  $('abrirFactura').onclick = () => { $('faTexto').value = ''; $('factura').showModal(); };
  $('faCancelar').onclick = () => $('factura').close();
  $('faGuardar').onclick = async () => {
    const r = await llamar('importarFactura', { texto: $('faTexto').value });
    $('factura').close();
    mensaje(r.mensaje);
    cargar();
  };

  $('edPendiente').onchange = () => {
    const p = (datos.pendientes || []).find((x) => String(x.id) === $('edPendiente').value);
    if (!p) return;
    $('edTipo').value = 'compra';
    if (!$('edComercio').value.trim()) $('edComercio').value = p.nombre;
  };
  $('edCancelar').onclick = () => $('editor').close();
  $('edGuardar').onclick = async () => {
    const monto = $('edMonto').value.trim();
    await llamar('corregir', {
      id: editando.id,
      tipo: $('edTipo').value,
      monto: monto === '' ? null : Math.round(Number(monto)),
      comercio: $('edComercio').value.trim(),
      nota: $('edNota').value.trim(),
      noDuplicado: $('edNoDup').checked,
      pendiente: Number($('edPendiente').value) || 0,
      // Solo se guarda si la cambiaste; si no, se sigue deduciendo del aviso.
      ...($('edCredito').checked !== !!editando.esCredito && { credito: $('edCredito').checked })
    });
    const rubro = $('edRubro').value;
    const comercio = $('edComercio').value.trim();
    if (!$('edRubroFila').hidden && comercio && rubro !== rubroEditor && rubro !== '__otro') await guardarRubro(comercio, rubro);
    $('editor').close();
    cargar();
  };
  $('edBorrar').onclick = async () => {
    if (!confirm('¿Borrar este movimiento?')) return;
    await llamar('borrar', { id: editando.id });
    $('editor').close();
    cargar();
  };

  const ajustes = await llamar('leerAjustes');
  $('cuentas').value = ajustes.cuentasPropias;
  $('gmfActivo').checked = ajustes.cuatroPorMil !== false;
  $('gmfActivo').onchange = async () => {
    await llamar('guardarCuatroPorMil', { activo: $('gmfActivo').checked });
    mensaje('Guardado');
    cargar();
  };
  $('guardarCuentas').onclick = async () => {
    await llamar('guardarAjustes', { cuentasPropias: $('cuentas').value });
    mensaje('Guardado');
    cargar();
  };
  $('simular').onclick = async () => {
    const r = await llamar('simular', {
      paquete: EJEMPLOS[$('ejemplo').value][1],
      titulo: $('simTitulo').value,
      texto: $('simTexto').value
    });
    mensaje(r.guardado ? 'Listo: míralo en Movimientos' : 'Ese aviso ya estaba (no se duplica)');
    cargar();
  };
  $('borrarPruebas').onclick = async () => { await llamar('borrarPruebas'); mensaje('Pruebas borradas'); cargar(); };
  $('copiar').onclick = async () => {
    const texto = datos.lista
      .filter((m) => !m.prueba)
      .map((m) => `[${m.paquete}] (${m.tipo})\nTítulo: ${m.titulo}\nTexto: ${m.texto}`)
      .join('\n\n');
    if (!texto) return mensaje('No hay avisos reales este mes');
    await navigator.clipboard.writeText(texto);
    mensaje('Copiado');
  };

  $('buscarActualizar').onclick = () => buscarActualizacion(true);
  $('instalarActualizar').onclick = instalarActualizacion;
  $('avisoActualizar').onclick = () => { ver('ajustes'); instalarActualizacion(); };
  api.addListener('descarga', (d) => { $('progresoActualizar').hidden = false; $('progresoActualizar').value = d.porcentaje; });
  api.addListener('cambio', cargar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refrescar(); revisarSiToca(); } });
  refrescar();
  revisarSiToca();
}

iniciar();
