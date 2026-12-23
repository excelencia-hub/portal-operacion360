const P = require('../public/js/parametros');
// Fechas de la operación, siempre en hora de Guatemala (UTC-6, sin horario de verano).
const HORA = 3600e3, DIA = 24 * HORA;
const texto = (ms) => new Date(ms).toISOString().slice(0, 10);
const numero = (fecha) => Date.parse(fecha + 'T00:00:00Z');
const sumarDias = (fecha, n) => texto(numero(fecha) + n * DIA);

// Los turnos van de 6:00 a 6:00: la madrugada pertenece al día anterior.
const fechaOperacion = (ms) => texto(ms - 6 * HORA - 6 * HORA);

// Día al que se guarda el tablero: cambia a la hora de cierre, para dar tiempo de escribir la última hora del nocturno.
const fechaTablero = (ms) => texto(ms - 6 * HORA - P.horaCierre * HORA);
const cierreDe = (fecha) => numero(fecha) + (24 + 6 + P.horaCierre) * HORA;

// Lunes = 1 ... Domingo = 7. El Excel solo dice "Lunes", "Martes"...: es el más reciente que ya empezó.
function fechaDeDiaSemana(orden, hoyOp) {
  return sumarDias(hoyOp, -((ordenDia(hoyOp) - orden + 7) % 7));
}

const ordenDia = (fecha) => (new Date(numero(fecha)).getUTCDay() + 6) % 7 + 1;

// Momento en que empieza una hora ('05:00') de un día de operación.
const momento = (fecha, hora) => { const h = +hora.slice(0, 2); return numero(fecha) + (h + 6 + (h < 6 ? 24 : 0)) * HORA; };

// Reposiciones no trae fecha: cada hora corresponde a la última vez que dio esa hora.
function fechaDeHora(hora, ms) {
  const op = fechaOperacion(ms);
  return momento(op, hora) <= ms ? op : sumarDias(op, -1);
}

// EXPEDICIÓN 2: corrige día y mes invertidos por Excel, años mal escritos y filas sin fecha.
function corregirExpedicion(filas, ms) {
  const hoy = texto(ms - 6 * HORA), anio = +hoy.slice(0, 4);
  const partes = (f) => f.split('-').map(Number);
  const segura = (r) => r.fecha && Math.abs(partes(r.fecha)[0] - anio) <= 1 && (!r._num || partes(r.fecha)[2] > 12 || partes(r.fecha)[1] === partes(r.fecha)[2]);
  const anclas = filas.map((r, i) => segura(r) ? i : -1).filter((i) => i >= 0);
  const ancla = (i) => anclas.length ? filas[anclas.reduce((m, a) => Math.abs(a - i) < Math.abs(m - i) ? a : m)].fecha : hoy;
  const T = { Diurno: 0, Mixto: 1, Nocturno: 2 };
  const f2 = (n) => String(n).padStart(2, '0');
  let previa = null;
  return filas.map((r, i) => {
    let fecha = r.fecha;
    if (fecha && !segura(r)) {
      const [a, m, d] = partes(fecha), ref = numero(ancla(i)), op = [];
      for (const y of Math.abs(a - anio) <= 1 ? [a] : [anio, anio - 1]) { op.push(`${y}-${f2(m)}-${f2(d)}`); if (r._num && d <= 12) op.push(`${y}-${f2(d)}-${f2(m)}`); }
      fecha = op.reduce((x, y) => Math.abs(numero(y) - ref) < Math.abs(numero(x) - ref) ? y : x);
    } else if (!fecha) {
      // sin fecha: la de la fila anterior; si el turno vuelve a empezar, es el día siguiente
      fecha = previa ? (r._turno && T[r.turno] < T[previa.turno] ? sumarDias(previa.fecha, 1) : previa.fecha) : hoy;
    }
    const { _num, _turno, ...fila } = r;
    previa = { fecha, turno: r.turno };
    return { ...fila, fecha };
  });
}

module.exports = { fechaOperacion, fechaTablero, cierreDe, fechaDeDiaSemana, ordenDia, fechaDeHora, momento, sumarDias, corregirExpedicion };
