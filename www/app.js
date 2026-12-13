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
const APPS = { [WALLET]: 'Billetera', [NEQUI]: 'Nequi', [BANCOLOMBIA]: 'Bancolombia' };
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
const cuando = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
let mes = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let datos = { lista: [], porRevisar: [] };
let editando = null;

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

function fila(m) {
  const b = el('button', 'mov');
  const izq = el('span');
  izq.append(el('span', '', m.comercio || m.titulo || TIPOS[m.tipo]));
  const app = APPS[m.paquete] || 'Nu';
  izq.append(el('small', '', `${cuando.format(m.fecha)} · ${app} · ${TIPOS[m.tipo]}${m.prueba ? ' · prueba' : ''}`));
  if (m.duplicado_de) izq.append(el('small', '', 'Repetido: no se suma'));
  else if (m.revisar) izq.append(el('small', 'marca', `Por revisar: ${m.motivo}`));
  if (m.nota) izq.append(el('small', '', m.nota));
  b.append(izq, el('span', `valor ${m.tipo}`, m.monto == null ? '—' : pesos.format(m.monto)));
  if (m.duplicado_de || m.tipo === 'otro' || m.tipo === 'transferencia_propia') b.classList.add('apagado');
  b.onclick = () => editar(m);
  return b;
}

function pintarLista(destino, lista, vacio) {
  destino.replaceChildren(...(lista.length ? lista.map(fila) : [el('div', 'vacio', vacio)]));
}

function suma(tipo) {
  return datos.lista
    .filter((m) => m.tipo === tipo && !m.duplicado_de && !m.prueba)
    .reduce((t, m) => t + (m.monto || 0), 0);
}

async function cargar() {
  const hasta = new Date(mes.getFullYear(), mes.getMonth() + 1, 1);
  datos = await llamar('movimientos', { desde: mes.getTime(), hasta: hasta.getTime() });
  const nombre = mes.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  $('mesNombre').textContent = nombre[0].toUpperCase() + nombre.slice(1);
  $('totGastos').textContent = pesos.format(suma('compra'));
  $('totIngresos').textContent = pesos.format(suma('ingreso'));
  $('totTarjeta').textContent = pesos.format(suma('pago_tarjeta'));
  pintarLista($('lista'), datos.lista, 'Todavía no hay movimientos este mes.');
  pintarLista($('listaRevisar'), datos.porRevisar, 'Nada por revisar.');
  $('nRevisar').textContent = datos.porRevisar.length;
  $('nRevisar').hidden = !datos.porRevisar.length;
}

async function estado() {
  const e = await llamar('estado');
  $('version').textContent = `v${e.version}`;
  $('p-acceso').classList.toggle('listo', e.acceso);
  $('p-restringido').hidden = e.acceso || e.android < 33;
  $('p-bateria').classList.toggle('listo', e.bateria);
  $('p-avisos').classList.toggle('listo', e.avisos);
  $('estadoLector').textContent = e.conectado
    ? 'La lectura está activa.'
    : e.acceso ? 'Permiso dado; conectando la lectura…' : 'La lectura está apagada.';
  $('notaFabricante').textContent = /xiaomi|redmi|poco|oppo|realme|vivo|huawei|honor/i.test(e.fabricante)
    ? `En ${e.fabricante} activa además «Inicio automático» para Finanzas, o no volverá a leer tras reiniciar.`
    : '';
  const falta = !e.acceso ? 'Falta el acceso a notificaciones. Toca aquí.'
    : !e.bateria ? 'Falta quitar la optimización de batería. Toca aquí.' : '';
  $('alerta').textContent = falta;
  $('alerta').hidden = !falta;
}

function editar(m) {
  editando = m;
  $('edOriginal').textContent = [m.titulo, m.texto].filter(Boolean).join('\n');
  $('edTipo').value = m.tipo;
  $('edMonto').value = m.monto ?? '';
  $('edComercio').value = m.comercio || '';
  $('edNota').value = m.nota || '';
  $('edNoDup').checked = false;
  $('edDupFila').hidden = !m.duplicado_de;
  $('editor').showModal();
}

function ver(vista) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== `v-${vista}`;
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('activa', b.dataset.vista === vista);
  window.scrollTo(0, 0);
}

function refrescar() {
  estado();
  cargar();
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
  $('alerta').onclick = () => ver('permisos');
  $('mesAntes').onclick = () => { mes = new Date(mes.getFullYear(), mes.getMonth() - 1, 1); cargar(); };
  $('mesDespues').onclick = () => { mes = new Date(mes.getFullYear(), mes.getMonth() + 1, 1); cargar(); };

  $('edCancelar').onclick = () => $('editor').close();
  $('edGuardar').onclick = async () => {
    const monto = $('edMonto').value.trim();
    await llamar('corregir', {
      id: editando.id,
      tipo: $('edTipo').value,
      monto: monto === '' ? null : Math.round(Number(monto)),
      comercio: $('edComercio').value.trim(),
      nota: $('edNota').value.trim(),
      noDuplicado: $('edNoDup').checked
    });
    $('editor').close();
    cargar();
  };
  $('edBorrar').onclick = async () => {
    if (!confirm('¿Borrar este movimiento?')) return;
    await llamar('borrar', { id: editando.id });
    $('editor').close();
    cargar();
  };

  $('cuentas').value = (await llamar('leerAjustes')).cuentasPropias;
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

  api.addListener('cambio', cargar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refrescar(); });
  refrescar();
}

iniciar();
