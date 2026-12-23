// Pruebas del análisis y del consejo de compra con datos inventados: node --test herramientas/analisis.test.js
const test = require('node:test');
const assert = require('node:assert');
const Q = require('../www/quincena.js');
const A = require('../www/analisis.js');

const pesos = (v) => `$${v}`;
const fecha = (d) => `${d.getDate()}/${d.getMonth() + 1}`;
const mov = (a, m, d, monto, comercio, extra) => ({ fecha: new Date(a, m, d, 12).getTime(), monto, comercio, tipo: 'compra', ...extra });
const vacia = { faltaFijos: 0, pasajes: 0, tarjeta: { pagado: 0 } };

test('acumulado y meses: no inventa meses de antes de tener datos', () => {
  const l = [mov(2025, 4, 10, 1000, 'A'), mov(2025, 4, 12, 500, 'B'), mov(2025, 4, 12, 900, 'B', { duplicado_de: 1 })];
  const a = A.acumulado(l, new Date(2025, 4, 1), new Date(2025, 4, 13));
  assert.deepStrictEqual([a.linea[8], a.linea[9], a.linea[12], a.linea[13], a.total], [0, 1000, 1500, null, 1500]);
  assert.strictEqual(A.porMes(l, new Date(2025, 4, 1)).length, 1);
  assert.strictEqual(A.porMes(l, new Date(2025, 5, 1)).length, 2);
});

test('disponible: resta lo que ya tiene dueño y reparte hasta el próximo pago', () => {
  const hoy = new Date(2025, 4, 20, 10);
  const d = A.disponible({
    tengo: 500000, debo: 80000, res: { faltaFijos: 100000, pasajes: 20000, tarjeta: { pagado: 50000 } },
    pendientes: [{ monto: 30000 }], plan: { abono: 200000, colchon: 50000 }, hoy,
    deHoy: [mov(2025, 4, 20, 10000, 'Tienda')]
  });
  assert.strictEqual(d.partes.abono, 80000); // no aparta más de lo que debes
  assert.strictEqual(d.libre, 220000);
  assert.strictEqual(d.dias, 11); // hasta el 31
  assert.strictEqual(d.porDia, Math.floor(230000 / 11));
  assert.strictEqual(d.hoyQueda, d.porDia - 10000);
  assert.strictEqual(A.disponible({ tengo: null, res: vacia, hoy }).libre, null);
});

test('próximo pago: respeta la fecha escrita mientras no pase', () => {
  const hoy = new Date(2025, 4, 20, 10);
  assert.strictEqual(fecha(A.proximoPago({ proximo: '2025-05-23' }, hoy)), '23/5');
  assert.strictEqual(fecha(A.proximoPago({ proximo: '2025-05-19' }, hoy)), '31/5');
  assert.strictEqual(fecha(A.proximoPago({}, hoy)), '31/5');
});

const base = (extra) => ({
  disp: { libre: 200000, dias: 10, pago: new Date(2025, 4, 31) }, debo: 0, tengo: 300000, ingreso: 600000, ahorroQ: 100000,
  normal: 10000, tope: 0, gastadoRubro: 0, similares: [], plan: {}, hoy: new Date(2025, 4, 21), pesos, fecha, ...extra
});
const gusto = { nombre: 'Audífonos', precio: 40000, clase: 'gusto', forma: 'cuenta' };

test('consejo: compra, espera y no', () => {
  assert.strictEqual(A.evaluar(gusto, base()).veredicto, 'compra');
  // 150.000 deja 5.000 por día y se lleva 75 % de lo libre
  assert.strictEqual(A.evaluar({ ...gusto, precio: 150000 }, base()).veredicto, 'espera');
  assert.strictEqual(A.evaluar({ ...gusto, precio: 150000, clase: 'necesito' }, base()).veredicto, 'compra');
  // Faltan 100.000: una quincena
  const r = A.evaluar({ ...gusto, precio: 300000 }, base());
  assert.deepStrictEqual([r.veredicto, fecha(r.cuando)], ['espera', '31/5']);
  const dos = A.evaluar({ ...gusto, precio: 400000 }, base());
  assert.deepStrictEqual([dos.veredicto, fecha(dos.cuando)], ['espera', '15/6']);
  assert.strictEqual(A.evaluar({ ...gusto, precio: 2000000 }, base()).veredicto, 'no');
  assert.strictEqual(A.evaluar({ ...gusto, precio: 300000 }, base({ ahorroQ: -5000 })).veredicto, 'no');
  assert.strictEqual(A.evaluar(gusto, base({ debo: 900000 })).veredicto, 'espera');
  assert.strictEqual(A.evaluar({ ...gusto, forma: 'tarjeta', cuotas: 6 }, base()).veredicto, 'espera');
  assert.strictEqual(A.evaluar(gusto, base({ disp: { libre: null } })).veredicto, 'falta');
});

test('gasto normal: deja fuera los fijos y la compra enorme', () => {
  const hoy = new Date(2025, 4, 20, 20);
  const l = [mov(2025, 4, 11, 5000, 'Tienda'), mov(2025, 4, 12, 700000, 'Nevera Demo'), mov(2025, 4, 15, 60000, 'Internet'), mov(2025, 4, 20, 15000, 'Tienda')];
  assert.strictEqual(A.gastoNormal(l, [{ nombre: 'Internet', monto: 60000, q: [15] }], [], hoy).porDia, 2000);
  assert.strictEqual(A.gastoNormal(l.slice(3), [], [], hoy).porDia, null); // un solo día no dice nada
});

test('hallazgos: compara solo con meses completos', () => {
  const hoy = new Date(2025, 4, 20, 20);
  const mayo = [mov(2025, 4, 3, 90000, 'Restaurante X'), mov(2025, 4, 9, 60000, 'Restaurante Y')];
  const con = (lista, topes) => A.hallazgos({ lista, mes: new Date(2025, 4, 1), fijos: [], reglas: [], topes, hoy, pesos }).map((h) => h.titulo);
  assert.ok(!con(mayo).some((t) => /subió/.test(t)));
  assert.ok(con([mov(2025, 3, 2, 50000, 'Restaurante X'), mov(2025, 3, 28, 500000, 'Restaurante X'), ...mayo]).includes('Comida subió 200 %'));
  assert.strictEqual(con(mayo, { Comida: 100000 })[0], 'Te pasaste del tope de Comida');
});

test('precios de las facturas y total de una lista', () => {
  const p = A.productos([mov(2025, 4, 3, 1, 'D', { nota: 'Factura: mercado · 2 x Arroz (10000) · Leche (4000)' }), mov(2025, 4, 9, 1, 'D', { nota: 'Factura: Leche (4500)' })]);
  assert.deepStrictEqual([p.get('arroz').precio, p.get('leche').precio, p.get('leche').veces], [5000, 4500, 2]);
  assert.deepStrictEqual(A.totalLista({ items: [{ n: 'a', p: 1000, c: 2 }, { n: 'b' }, { n: 'c', p: 500, ok: true }] }),
    { falta: 2000, listo: 500, nFalta: 2, nListo: 1, sinPrecio: 1 });
});

test('promedio por día cuando la quincena llega antes de tiempo', () => {
  const hoy = new Date(2025, 11, 23, 12);
  const lista = [{ id: 1, tipo: 'ingreso', monto: 600000, fecha: new Date(2025, 11, 23, 8).getTime(), quincena: '2025-12-30' },
    { id: 2, tipo: 'ingreso', monto: 90000, fecha: new Date(2025, 11, 23, 9).getTime() }];
  const vigente = Q.vigente(lista, hoy);
  const d = A.disponible({ tengo: 460000, debo: 0, res: vacia, hoy, vigente, plan: { proximo: '2025-12-31' } });
  assert.deepStrictEqual([fecha(d.pago), d.dias, d.porDia], ['15/1', 23, 20000]);
  // Sin marcar, el promedio va hasta el fin de mes.
  assert.strictEqual(A.disponible({ tengo: 460000, debo: 0, res: vacia, hoy }).dias, 8);
  // El regalo no cuenta en lo que ganas por quincena.
  assert.strictEqual(A.ingresoQuincena(lista, {}, hoy), 600000);
});
