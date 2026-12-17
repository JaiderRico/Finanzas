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
  assert.strictEqual(Q.rubroDe({ comercio: 'TIENDAS D1' }, fijos).rubro, 'Comida');
  assert.strictEqual(Q.rubroDe({ comercio: 'Recarga Cívica' }, fijos).rubro, 'Transporte');
  assert.strictEqual(Q.rubroDe({ comercio: 'Librería' }, fijos).rubro, 'Otros');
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
  assert.strictEqual(r.faltaFijos, 70000);
  assert.strictEqual(r.libre, 500000 - 60000 - 70000 - 30000);
  assert.deepStrictEqual(r.rubros.map((g) => g.nombre), ['Gastos fijos', 'Comida']);
});
