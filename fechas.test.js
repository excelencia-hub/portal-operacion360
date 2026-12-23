const test = require('node:test'), assert = require('node:assert');
const F = require('../lib/fechas');
const gt = (s) => Date.parse(s + '-06:00');
test('el día de operación cambia a las 6:00', () => {
  assert.equal(F.fechaOperacion(gt('2026-12-23T05:59:00')), '2026-12-22');
  assert.equal(F.fechaOperacion(gt('2026-12-23T06:00:00')), '2026-12-23');
});
test('el tablero se cierra a las 7:00', () => {
  assert.equal(F.fechaTablero(gt('2026-12-23T06:59:00')), '2026-12-22');
  assert.equal(F.fechaTablero(gt('2026-12-23T07:00:00')), '2026-12-23');
  assert.equal(F.cierreDe('2026-12-22'), gt('2026-12-23T07:00:00'));
});
test('día de la semana a fecha', () => { // martes 22
  assert.equal(F.fechaDeDiaSemana(2, '2026-12-22'), '2026-12-22');
  assert.equal(F.fechaDeDiaSemana(1, '2026-12-22'), '2026-12-21');
  assert.equal(F.fechaDeDiaSemana(5, '2026-12-22'), '2026-12-18');
});
test('las reposiciones de la madrugada son del día anterior', () => {
  const t = gt('2026-12-23T01:30:00');
  assert.equal(F.fechaDeHora('01:00', t), '2026-12-22'); assert.equal(F.fechaDeHora('17:00', t), '2026-12-22'); assert.equal(F.fechaDeHora('02:00', t), '2026-12-21');
});
test('corrige fechas de EXPEDICIÓN 2', () => {
  const r = (fecha, turno, _num) => ({ fecha, turno, _num, _turno: true });
  const x = F.corregirExpedicion([r('2026-08-12', 'Diurno', true), r('2026-11-12', 'Mixto', true), r(null, 'Nocturno'), r(null, 'Diurno'), r('2034-12-16', 'Nocturno', false), r('2026-12-16', 'Nocturno', false)], gt('2026-12-22T22:00:00'));
  assert.deepEqual(x.map((y) => y.fecha), ['2026-12-08', '2026-12-11', '2026-12-11', '2026-12-12', '2026-12-16', '2026-12-16']);
  assert.ok(!('_num' in x[0]));
});
