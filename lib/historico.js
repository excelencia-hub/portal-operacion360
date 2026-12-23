// Prepara cada lectura para guardarla (función guardar_lectura en Supabase):
// - el tablero en vivo y el día en curso quedan idénticos al Excel, incluidos los borrados;
// - a la hora de cierre (7:00 a. m.) el día se cierra y lo que cambien después en el Excel ya no lo toca.
const { base, ok, todas } = require('./base');
const F = require('./fechas');
const P = require('../public/js/parametros');
const { calc, unirParejas } = require('../public/js/calculos');

const clave = (r) => [r.fecha, r.area, r.turno, r.persona, r.hora].join('|');
const claveBloque = (r) => [r.fecha, r.area, r.turno].join('|');
const agrupar = (filas, k) => { const m = new Map(); for (const r of filas) { const c = k(r); if (!m.has(c)) m.set(c, []); m.get(c).push(r); } return m; };

// Filas por hora con su fecha real. No incluye horas que todavía no han llegado.
function filasPorHora(D, ms) {
  const op = F.fechaOperacion(ms), m = new Map();
  const poner = (r) => {
    if (r.real == null) return;
    const c = clave(r), ya = m.get(c);
    if (ya) ya.real += r.real; else m.set(c, { meta: null, detalle: null, ...r }); // misma persona dos veces en el bloque: se suma
  };
  for (const r of D.prod_turno) {
    const fecha = F.fechaDeDiaSemana(r.orden_dia, op);
    const det = Object.fromEntries(['motivo', 'min_perdidos', 'bultos_perdidos', 'comentario'].filter((k) => r[k] != null).map((k) => [k, r[k]]));
    if (F.momento(fecha, r.hora) <= ms) poner({ fecha, area: 'turno', turno: r.turno, persona: '', hora: r.hora, real: r.real, meta: r.meta, detalle: Object.keys(det).length ? det : null });
  }
  for (const [area, filas, meta] of [['picking', D.picking, P.metaPicking], ['montacargas', D.montas, P.metaMontacargas]]) for (const r of filas) {
    const fecha = F.fechaDeDiaSemana(r.orden_dia, op);
    for (const [hora, real] of Object.entries(r.horas)) if (F.momento(fecha, hora) <= ms) poner({ fecha, area, turno: r.turno, persona: r.usuario, hora, real, meta });
  }
  for (const r of D.exp_hora) for (const [hora, real] of Object.entries(r.horas)) poner({ fecha: r.fecha, area: 'expedicion', turno: r.turno, persona: r.usuario, hora, real, meta: P.metaExpedicion * r.personas });
  for (const r of D.reposiciones) poner({ fecha: F.fechaDeHora(r.hora, ms), area: 'reposiciones', turno: '', persona: '', hora: r.hora, real: r.reposiciones, meta: D.repos_limite });
  return [...m.values()];
}

// ¿Todo el bloque repite lo guardado hace 7 días? Entonces es la semana pasada, que aún no han borrado del Excel.
const semanaPasada = new Map(); // los días cerrados no cambian: se consultan una sola vez
async function repite(bloque) {
  const { fecha, area, turno } = bloque[0], k = claveBloque({ fecha: F.sumarDias(fecha, -7), area, turno });
  if (!semanaPasada.has(k)) semanaPasada.set(k, new Map((await todas(() => base().from('horas').select('persona, hora, real').match({ fecha: F.sumarDias(fecha, -7), area, turno }).order('persona').order('hora'))).map((r) => [r.persona + '|' + r.hora, +r.real])));
  const antes = semanaPasada.get(k);
  return antes.size > 0 && bloque.every((r) => antes.get(r.persona + '|' + r.hora) === r.real);
}

// Completa el nocturno del día que acaba de cerrar con lo que capturaron después del cierre. Solo llena espacios vacíos.
function completarCierre(previos, D, orden, fecha) {
  const datos = structuredClone(previos); let n = 0;
  for (const r of datos.prod_turno || []) if (r.turno === 'Nocturno' && r.orden_dia === orden && r.real == null) {
    const x = D.prod_turno.find((y) => y.turno === r.turno && y.orden_dia === orden && y.hora === r.hora && y.real != null);
    if (x) { Object.assign(r, x); n++; }
  }
  for (const [sec, es] of [['picking', (r) => r.orden_dia === orden], ['montas', (r) => r.orden_dia === orden], ['exp_hora', (r) => r.fecha === fecha]]) for (const x of D[sec].filter((r) => r.turno === 'Nocturno' && es(r))) {
    const r = (datos[sec] || []).find((y) => y.turno === 'Nocturno' && es(y) && y.usuario === x.usuario);
    if (!r) { (datos[sec] = datos[sec] || []).push(x); n++; continue; }
    for (const [h, v] of Object.entries(x.horas)) if (r.horas[h] == null) { r.horas[h] = v; n++; }
  }
  for (const r of datos.reposiciones || []) if (r.hora === '05:00' && r.reposiciones == null) {
    const x = D.reposiciones.find((y) => y.hora === r.hora && y.reposiciones != null); if (x) { Object.assign(r, x); n++; }
  }
  return n ? datos : null;
}

// Devuelve { cambio, enVivo, fecha }
async function guardar(lectura, origen) {
  const { datos, info, at, huella } = lectura, fecha = F.fechaTablero(at), hoyTurno = F.fechaOperacion(at), D = { ...datos, repos_limite: info.repos_limite };
  const [act] = await ok(base().from('estado').select('huella').eq('id', 1));
  if (act && act.huella === huella) return { cambio: false, enVivo: true, fecha };

  const ayer = F.sumarDias(fecha, -1), enGracia = at < F.cierreDe(ayer) + P.minutosGracia * 60e3;
  const todasLasFilas = filasPorHora(D, at).filter((r) => r.fecha <= F.sumarDias(fecha, 1));
  const desde = todasLasFilas.reduce((m, r) => r.fecha < m ? r.fecha : m, fecha);
  const ya = new Set((await todas(() => base().rpc('bloques_guardados', { desde }).order('fecha').order('area').order('turno'))).map(claveBloque));
  const horas = [], turnos = new Set();
  for (const [k, bloque] of agrupar(todasLasFilas, claveBloque)) {
    const b = bloque[0], cerrado = b.fecha < fecha, porCompletar = enGracia && b.fecha === ayer && ['Nocturno', ''].includes(b.turno);
    if (cerrado && ya.has(k) && !porCompletar) continue; // un día cerrado ya no se toca
    if (['turno', 'picking', 'montacargas'].includes(b.area) && await repite(bloque)) continue;
    if (b.area === 'turno') turnos.add(b.fecha + '|' + b.turno);
    horas.push(...(cerrado && ya.has(k) && b.turno === '' ? bloque.filter((r) => r.hora === '05:00') : bloque));
  }
  const expedicion = [...agrupar(D.exp_hora.filter((r) => r.fecha <= F.sumarDias(fecha, 1)), (r) => r.fecha)].map(([f, filas]) => ({ fecha: f, filas: unirParejas(filas) }));
  const personal = new Map(D.headcount_turno.map((r) => ({ fecha: F.fechaDeDiaSemana(r.orden_dia, hoyTurno), turno: r.turno, rol: r.rol, real: r.real, ideal: r.ideal }))
    .filter((r) => r.real != null && turnos.has(r.fecha + '|' + r.turno)) // solo turnos que ya tienen producción: el resto es plantilla
    .map((r) => [[r.fecha, r.turno, r.rol].join('|'), r]));
  const canales = new Map(D.canales.map((r) => [r.canal, { canal: r.canal, tienda: r.tienda, capacidad: r.capacidad, bultos: r.bultos }]));

  let cierre = null;
  if (enGracia) {
    const [d] = await ok(base().from('dias').select('datos').eq('fecha', ayer));
    const completo = d && completarCierre(d.datos, D, F.ordenDia(ayer), ayer);
    if (completo) { const exp = completo.exp_hora.filter((r) => r.fecha === ayer); cierre = { fecha: ayer, datos: completo, expedicion: exp.length ? unirParejas(exp) : null }; }
  }
  const c = calc(D), t = Object.fromEntries(c.cumplTurno.map((x) => [x.turno.toLowerCase(), x.c]));
  const resumen = { ...t, cobertura: c.hcRes.cobertura, ocupacion: c.piso.ocup, repos_criticas: c.repos.criticas, repos_max: c.repos.max ? c.repos.max.reposiciones : null };
  return ok(base().rpc('guardar_lectura', { p: { fecha, at: info.at, origen, huella, info, datos, horas, expedicion, personal: [...personal.values()], canales: [...canales.values()], resumen, cierre } }));
}

// Expedición guardada de los 14 días que terminan en 'hasta'.
async function expedicionHasta(hasta, menos = []) {
  const filas = await ok(base().from('expedicion_dia').select('*').lte('fecha', hasta).not('fecha', 'in', `(${menos.join()})`).order('fecha', { ascending: false }).limit(14));
  return Object.fromEntries(filas.map((r) => [r.fecha, r.filas]));
}

module.exports = { guardar, expedicionHasta, filasPorHora };
