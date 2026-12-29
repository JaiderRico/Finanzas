// Pruebas de la quincena con datos inventados: node --test herramientas/quincena.test.js
const test = require('node:test');
const assert = require('node:assert');
const Q = require('../www/quincena.js');

test('ventanas de la quincena', () => {
  const v15 = Q.ventana({ anio: 2025, mes: 1, q: 15 });
  assert.deepStrictEqual([v15.desde.getDate(), v15.hasta.getDate(), v15.hasta.getMonth()], [15, 28, 1]);
  const v30 = Q.ventana({ anio: 2025, mes: 1, q: 30 });
  assert.deepStrictEqual([v30.desde.getDate(), v30.hasta.getDate(), v30.hasta.getMonth()], [28, 15, 2]);
  assert.deepStrictEqual(Q.quincenaDe(new Date(2025, 0, 10)), { anio: 2024, mes: 11, q: 30 });
  assert.deepStrictEqual(Q.quincenaDe(new Date(2025, 0, 31)), { anio: 2025, mes: 0, q: 30 });
  assert.deepStrictEqual(Q.quincenaDe(new Date(2025, 0, 20)), { anio: 2025, mes: 0, q: 15 });
  assert.deepStrictEqual(Q.mover({ anio: 2024, mes: 11, q: 30 }, 1), { anio: 2025, mes: 0, q: 15 });
  assert.deepStrictEqual(Q.mover({ anio: 2025, mes: 0, q: 15 }, -1), { anio: 2024, mes: 11, q: 30 });
});

test('lee la nota de una factura', () => {
  assert.deepStrictEqual(Q.leerNota('Factura: comida · 2 x Arroz (5000) · Leche'),
    { categoria: 'comida', items: [{ nombre: '2 x Arroz', valor: 5000 }, { nombre: 'Leche', valor: 0 }] });
  assert.deepStrictEqual(Q.leerNota('Factura: Pan (2000)').categoria, '');
  assert.deepStrictEqual(Q.leerNota('otra cosa'), { categoria: '', items: [] });
});

test('rubro de cada compra', () => {
  const fijos = [{ nombre: 'Comida de los gatos', monto: 40000, q: [15] }, { nombre: 'Internet', monto: 60000, q: [30] }];
  assert.strictEqual(Q.rubroDe({ comercio: 'Tienda de mascotas', nota: 'Factura: gatos · Concentrado (40000)' }, fijos).fijo, 0);
  assert.strictEqual(Q.rubroDe({ comercio: 'Proveedor INTERNET hogar' }, fijos).rubro, 'Gastos fijos');
  assert.strictEqual(Q.rubroDe({ comercio: 'Tienda X', nota: 'Factura: Aseo · Jabón (3000)' }, fijos).rubro, 'Aseo');
  assert.strictEqual(Q.rubroDe({ comercio: 'Tienda X', nota: 'Factura: comida · Pan (3000)' }, fijos).rubro, 'Comida');
  assert.strictEqual(Q.rubroDe({ comercio: 'Panadería La Prueba' }, fijos).rubro, 'Comida');
  assert.strictEqual(Q.rubroDe({ comercio: 'TIENDAS D1' }, fijos).rubro, 'Supermercado');
  assert.strictEqual(Q.rubroDe({ comercio: 'Almacenes Exito Centro' }, fijos).rubro, 'Supermercado');
  assert.strictEqual(Q.rubroDe({ comercio: 'Para llevar' }, fijos).rubro, 'Otros');
  assert.strictEqual(Q.rubroDe({ comercio: 'Domicilio Rappi' }, fijos).rubro, 'Comida');
  assert.strictEqual(Q.rubroDe({ comercio: 'Recarga Cívica' }, fijos).rubro, 'Transporte');
  assert.strictEqual(Q.rubroDe({ comercio: 'Librería' }, fijos).rubro, 'Otros');
  assert.strictEqual(Q.rubroDe({ comercio: 'Librería' }, fijos).origen, '');
});

test('resumen de la quincena', () => {
  const lista = [
    { tipo: 'ingreso', monto: 500000 },
    { tipo: 'ingreso', monto: 9, prueba: 1 },
    { tipo: 'compra', monto: 40000, comercio: 'Comida de gatos SAS' },
    { tipo: 'compra', monto: 20000, comercio: 'Restaurante Demo' },
    { tipo: 'compra', monto: 20000, comercio: 'Restaurante Demo', duplicado_de: 3 },
    { tipo: 'transferencia_propia', monto: 100000 }
  ];
  const fijos = [{ nombre: 'Comida de los gatos', monto: 40000, q: [15] }, { nombre: 'Gimnasio', monto: 70000, q: [15] },
    { nombre: 'Internet', monto: 60000, q: [30] }];
  const r = Q.resumen({ lista, fijos, pasajes: 30000, q: 15 });
  assert.strictEqual(r.llego, 500000);
  assert.strictEqual(r.gastado, 60000);
  assert.deepStrictEqual(r.fijos.map((f) => f.listo), [true, false]);
  assert.deepStrictEqual(r.fijos.map((f) => f.estado), ['pagado', 'falta']);
  assert.strictEqual(r.faltaFijos, 70000);
  assert.strictEqual(r.libre, 500000 - 60000 - 70000 - 30000);
  assert.deepStrictEqual(r.rubros.map((g) => g.nombre), ['Gastos fijos', 'Comida']);
});

test('el rubro de una sola compra manda', () => {
  const reglas = Q.ponerRegla([], 'Tienda Demo', 'Ocio');
  const fijos = [{ nombre: 'Internet', monto: 1500, q: [15] }];
  assert.deepStrictEqual(Q.rubroDe({ comercio: 'Tienda Demo', rubro_propio: 'hogar' }, fijos, reglas), { rubro: 'Hogar', fijo: -1, origen: 'propio' });
  assert.strictEqual(Q.rubroDe({ comercio: 'Internet', monto: 1500, rubro_propio: 'Estudio' }, fijos, reglas).rubro, 'Estudio');
  assert.strictEqual(Q.rubroDe({ comercio: 'Tienda Demo', rubro_propio: null }, fijos, reglas).rubro, 'Ocio');
  assert.deepStrictEqual(Q.sinRubro([{ tipo: 'compra', monto: 5, comercio: 'Raro', rubro_propio: 'Hogar' }], [], []), []);
});

test('cuánto va en cada rubro', () => {
  const lista = [{ tipo: 'compra', monto: 2000, comercio: 'Restaurante Demo' }, { tipo: 'compra', monto: 1000, comercio: 'Tienda', rubro_propio: 'Hogar' },
    { tipo: 'compra', monto: 4000, comercio: 'Otra', rubro_propio: 'Hogar' }, { tipo: 'compra', monto: 9, comercio: 'Restaurante Demo', duplicado_de: 1 },
    { tipo: 'ingreso', monto: 7000 }];
  assert.deepStrictEqual(Q.porRubro(lista, [], []), [{ nombre: 'Hogar', veces: 2, total: 5000 }, { nombre: 'Comida', veces: 1, total: 2000 }]);
});

test('rubros aprendidos', () => {
  let reglas = Q.ponerRegla([], 'Comercial Inventada 7', 'supermercado');
  assert.deepStrictEqual(reglas, [{ comercio: 'Comercial Inventada 7', rubro: 'Supermercado' }]);
  // El mismo comercio escrito distinto no se repite: se cambia.
  reglas = Q.ponerRegla(reglas, 'COMERCIAL  INVENTADA 7', 'Hogar');
  assert.deepStrictEqual(reglas, [{ comercio: 'COMERCIAL  INVENTADA 7', rubro: 'Hogar' }]);
  reglas = Q.ponerRegla(reglas, 'Tienda Demo', 'mascotas');
  assert.strictEqual(reglas[1].rubro, 'Mascotas');
  const r = Q.rubroDe({ comercio: 'COMERCIAL INVENTADA 7 S.A.S.' }, [], reglas);
  assert.deepStrictEqual([r.rubro, r.origen], ['Hogar', 'aprendido']);
  // No encaja a medias dentro de otra palabra.
  assert.strictEqual(Q.rubroDe({ comercio: 'Comercial Inventada 77' }, [], reglas).origen, '');
  // Lo aprendido manda sobre la palabra y sobre la factura, pero no sobre un gasto fijo.
  const r2 = Q.ponerRegla([], 'Exito Demo', 'Ocio');
  assert.strictEqual(Q.rubroDe({ comercio: 'Exito Demo', nota: 'Factura: comida · Pan (1000)' }, [], r2).rubro, 'Ocio');
  assert.strictEqual(Q.rubroDe({ comercio: 'Exito Demo' }, [{ nombre: 'Exito Demo', monto: 1, q: [15] }], r2).rubro, 'Gastos fijos');
  // Rubro vacío borra la regla.
  assert.deepStrictEqual(Q.ponerRegla(reglas, 'tienda demo', ''), [reglas[0]]);
});

test('comercios sin rubro para preguntar', () => {
  const lista = [
    { tipo: 'compra', monto: 30000, comercio: 'Tienda Rara' },
    { tipo: 'compra', monto: 50000, comercio: 'TIENDA RARA' },
    { tipo: 'compra', monto: 90000, comercio: 'Otra Tienda Demo' },
    { tipo: 'compra', monto: 10000, comercio: 'Tiendas D1' },
    { tipo: 'compra', monto: 10000, comercio: '' },
    { tipo: 'compra', monto: 10000, comercio: 'Sin contar', prueba: 1 },
    { tipo: 'ingreso', monto: 10000, comercio: 'Empresa Demo' }
  ];
  const r = Q.sinRubro(lista, [], [{ comercio: 'otra tienda demo', rubro: 'Ocio' }]);
  assert.deepStrictEqual(r, [{ comercio: 'Tienda Rara', veces: 2, total: 80000 }]);
});

test('fijo pagado con ±10 %', () => {
  assert.strictEqual(Q.estadoFijo(100000, 0), 'falta');
  assert.strictEqual(Q.estadoFijo(100000, 110000), 'pagado');
  assert.strictEqual(Q.estadoFijo(100000, 90000), 'pagado');
  assert.strictEqual(Q.estadoFijo(100000, 89000), 'distinto');
  assert.strictEqual(Q.estadoFijo(100000, 150000), 'distinto');
  const r = Q.resumen({ lista: [{ tipo: 'compra', monto: 30000, comercio: 'Gimnasio Demo' }],
    fijos: [{ nombre: 'Gimnasio Demo', monto: 70000, q: [15] }], q: 15 });
  assert.deepStrictEqual([r.fijos[0].estado, r.faltaFijos], ['distinto', 0]);
});

test('tarjeta, débito y efectivo separados', () => {
  const lista = [
    { tipo: 'ingreso', monto: 800000, fecha: 1 },
    { tipo: 'compra', monto: 60000, comercio: 'Tiendas D1', esCredito: true, fecha: 2 },
    { tipo: 'compra', monto: 25000, comercio: 'Restaurante Demo', esCredito: false, paquete: 'com.nu.production', fecha: 3 },
    { tipo: 'compra', monto: 8000, comercio: 'Arepas', esCredito: false, paquete: 'manual', fecha: 4 },
    { tipo: 'pago_tarjeta', monto: 300000, fecha: 5 },
    { tipo: 'pago_tarjeta', monto: 300000, fecha: 5, duplicado_de: 5 }
  ];
  const r = Q.resumen({ lista, fijos: [], pasajes: 0, q: 30 });
  // El pago a la tarjeta no es gasto: lo gastado son solo las compras.
  assert.strictEqual(r.gastado, 93000);
  assert.strictEqual(r.libre, 800000 - 93000);
  assert.deepStrictEqual([r.tarjeta.comprado, r.tarjeta.pagado, r.tarjeta.pagos.length], [60000, 300000, 1]);
  assert.strictEqual(r.tarjeta.compras[0].rubro, 'Supermercado');
  assert.deepStrictEqual([r.debito.total, r.efectivo.total], [25000, 8000]);
  assert.strictEqual(r.debito.total + r.efectivo.total + r.tarjeta.comprado, r.gastado);
});

test('la recarga de la cívica paga los pasajes estimados', () => {
  const recarga = (monto) => ({ tipo: 'compra', monto, comercio: 'Recarga Civica Metro Demo' });
  const base = { tipo: 'ingreso', monto: 500000 };
  let r = Q.resumen({ lista: [base, recarga(20000)], fijos: [], pasajes: 50000, q: 15 });
  assert.deepStrictEqual([r.recargado, r.pasajes, r.pasajesEstimado], [20000, 30000, 50000]);
  assert.strictEqual(r.libre, 500000 - 20000 - 30000);
  // Si recargaste más de lo estimado, cuenta lo real.
  r = Q.resumen({ lista: [base, recarga(70000)], fijos: [], pasajes: 50000, q: 15 });
  assert.deepStrictEqual([r.pasajes, r.libre], [0, 500000 - 70000]);
  // Un Uber es transporte, pero no paga los pasajes del metro.
  r = Q.resumen({ lista: [base, { tipo: 'compra', monto: 15000, comercio: 'Uber Demo' }], fijos: [], pasajes: 50000, q: 15 });
  assert.deepStrictEqual([r.recargado, r.pasajes], [0, 50000]);
});

test('ingreso marcado: la quincena empieza cuando llega la plata', () => {
  const dia = (m, d, h = 9) => new Date(2025, m, d, h).getTime();
  const q15 = { anio: 2025, mes: 11, q: 15 };
  const q30 = { anio: 2025, mes: 11, q: 30 };
  const lista = [
    { id: 1, tipo: 'ingreso', monto: 700000, fecha: dia(11, 15), quincena: '2025-12-15' },
    { id: 2, tipo: 'compra', monto: 10000, fecha: dia(11, 20) },
    { id: 3, tipo: 'ingreso', monto: 700000, fecha: dia(11, 23), quincena: '2025-12-30' },
    { id: 4, tipo: 'compra', monto: 20000, fecha: dia(11, 24) }
  ];
  assert.deepStrictEqual(Q.deCodigo(Q.codigo(q30)), q30);
  assert.strictEqual(Q.deCodigo('no'), null);
  // Antes de que llegue es la del 15; ese día ya es la del 30, y sigue siéndolo hasta el 15 de enero.
  assert.deepStrictEqual(Q.vigente(lista, new Date(dia(11, 22))), q15);
  assert.deepStrictEqual(Q.vigente(lista, new Date(dia(11, 23, 10))), q30);
  assert.deepStrictEqual(Q.vigente(lista, new Date(2026, 0, 5)), q30);
  assert.deepStrictEqual(Q.vigente(lista, new Date(2026, 0, 15, 8)), { anio: 2026, mes: 0, q: 15 });
  assert.deepStrictEqual(Q.movimientosDe(lista, q15).map((m) => m.id), [1, 2]);
  assert.deepStrictEqual(Q.movimientosDe(lista, q30).map((m) => m.id), [3, 4]);
  // Sin marcar, todo sigue como antes: por fecha.
  const sin = lista.map((m) => ({ ...m, quincena: null }));
  assert.deepStrictEqual(Q.movimientosDe(sin, q15).map((m) => m.id), [1, 2, 3, 4]);
  assert.deepStrictEqual(Q.vigente(sin, new Date(dia(11, 24))), q15);
  // Un pago que llega tarde cuenta en la suya.
  const tarde = [{ id: 9, tipo: 'ingreso', monto: 1, fecha: new Date(2026, 0, 16).getTime(), quincena: '2025-12-30' }];
  assert.strictEqual(Q.movimientosDe(tarde, q30).length, 1);
  assert.strictEqual(Q.movimientosDe(tarde, { anio: 2026, mes: 0, q: 15 }).length, 0);
});

test('a cuál quincena parece pertenecer un ingreso y cuál preguntar', () => {
  const f = (d) => new Date(2025, 11, d, 9).getTime();
  const uno = { id: 1, tipo: 'ingreso', monto: 700000, fecha: f(15) };
  const dos = { id: 2, tipo: 'ingreso', monto: 700000, fecha: f(20) };
  assert.strictEqual(Q.codigo(Q.opcionesDe([], uno).probable), '2025-12-15');
  assert.strictEqual(Q.codigo(Q.opcionesDe([], dos).probable), '2025-12-15');
  assert.strictEqual(Q.codigo(Q.opcionesDe([{ ...uno, quincena: '2025-12-15' }, dos], dos).probable), '2025-12-30');
  assert.strictEqual(Q.codigo(Q.opcionesDe([], { ...uno, fecha: f(13) }).probable), '2025-12-15');
  const hoy = new Date(f(23));
  assert.strictEqual(Q.porMarcar([uno, dos], hoy, 700000).id, 2);
  assert.strictEqual(Q.porMarcar([uno, { ...dos, quincena: 'no' }], hoy, 700000).id, 1);
  assert.strictEqual(Q.porMarcar([{ ...uno, monto: 50000 }], hoy, 700000), null);
});

test('fijo pagado con otro nombre y fijo que también está de pendiente', () => {
  const fijos = [{ nombre: 'Internet', monto: 80900, q: [15] }, { nombre: 'Seguro', monto: 31000, q: [15] }];
  const lista = [{ tipo: 'compra', monto: 80900, comercio: 'Recaudo Demo' }, { tipo: 'compra', monto: 31000, comercio: 'Tienda Demo' }];
  const reglas = [{ comercio: 'Recaudo Demo', rubro: 'Hogar' }];
  const r = Q.resumen({ lista, fijos, q: 15, reglas });
  // 80.900 exactos cuentan; 31.000 es redondo y sin el nombre no.
  assert.deepStrictEqual(r.fijos.map((f) => f.estado), ['pagado', 'falta']);
  const faltan = r.fijos.filter((f) => f.estado === 'falta');
  assert.strictEqual(Q.repetido(faltan, [{ nombre: 'Seguro (ponerse al día)', monto: 31000 }]), 31000);
  assert.strictEqual(Q.repetido(faltan, [{ nombre: 'Seguro 1', monto: 31000 }, { nombre: 'Seguro 2', monto: 31000 }]), 31000);
  assert.strictEqual(Q.repetido(faltan, [{ nombre: 'Cena', monto: 31000 }]), 0);
});

test('una devolución se descuenta de su compra', () => {
  const f = (d) => new Date(2025, 5, d, 9).getTime();
  const lista = [
    { id: 1, tipo: 'compra', monto: 12500, fecha: f(2), comercio: 'Viajes Demo', esCredito: false },
    { id: 2, tipo: 'compra', monto: 12500, fecha: f(1), comercio: 'Otros Viajes', esCredito: true },
    { id: 3, tipo: 'devolucion', monto: 12500, fecha: f(3), esCredito: true },
    { id: 4, tipo: 'compra', monto: 90000, fecha: f(4), comercio: 'Tienda Demo', nota: 'Factura: Hogar · Olla (50000) · Vaso (40000)' },
    { id: 5, tipo: 'devolucion', monto: 40000, fecha: f(9) },
    { id: 6, tipo: 'devolucion', monto: 777, fecha: f(9) }
  ];
  const r = Q.conDevoluciones(lista);
  // Prefiere la que se pagó con el mismo medio; la parcial la encuentra por la factura.
  assert.deepStrictEqual(r.map((m) => m.monto), [12500, 0, 12500, 50000, 40000, 777]);
  assert.strictEqual(r[1].devuelto, 12500);
  assert.strictEqual(r[2].deCompra, 'Otros Viajes');
  assert.strictEqual(r[5].deCompra, undefined);
  assert.strictEqual(lista[1].monto, 12500); // no toca los datos originales
  assert.strictEqual(Q.resumen({ lista: r, fijos: [], q: 15 }).gastado, 62500);
  assert.notStrictEqual(Q.rubroDe({ comercio: 'MERCADO PAGO*TIENDA', monto: 5 }, []).rubro, 'Supermercado');
});

test('un fijo marcado a mano queda pagado, también si se pagó antes', () => {
  const fijos = [{ nombre: 'Curso', monto: 50000, q: [30] }];
  const pago = { tipo: 'compra', monto: 70000, fecha: 0, fijo: 'Curso' };
  assert.equal(Q.resumen({ lista: [pago], fijos, pasajes: 0, q: 30 }).fijos[0].estado, 'pagado');
  const r = Q.resumen({ lista: [], antes: [pago], fijos, pasajes: 0, q: 30 });
  assert.equal(r.faltaFijos, 0);
  assert.equal(r.gastado, 0);
});

test('lo prestado no es gasto pero no queda libre', () => {
  const r = Q.resumen({ lista: [{ tipo: 'ingreso', monto: 100000, fecha: 0 }, { tipo: 'prestamo', monto: 30000, fecha: 0 }], fijos: [], pasajes: 0, q: 15 });
  assert.equal(r.gastado, 0);
  assert.equal(r.libre, 70000);
});
