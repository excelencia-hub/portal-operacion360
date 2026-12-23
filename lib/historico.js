// Guarda cada lectura: el tablero en vivo y todo el histórico.
const crypto = require('crypto');
const { base, ok, todas, guardarFilas } = require('./base');
const F = require('./fechas');
const P = require('../public/js/parametros');
const { calc } = require('../public/js/calculos');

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

// ¿Todo el bloque nuevo repite lo guardado en el otro bloque?
const repite = (nuevo, otro) => { const m = new Map(otro.map((r) => [r.persona + '|' + r.hora, +r.real])); return nuevo.every((r) => m.get(r.persona + '|' + r.hora) === r.real); };

async function guardarHoras(D, ms) {
  const filas = filasPorHora(D, ms);
  if (!filas.length) return new Set();
  const fechas = [...new Set(filas.map((r) => r.fecha))];
  const buscar = [...new Set([...fechas, ...fechas.map((f) => F.sumarDias(f, -7))])];
  const guardadas = await todas(() => base().from('horas').select('*').in('fecha', buscar).order('fecha').order('area').order('turno').order('persona').order('hora'));
  const antes = agrupar(guardadas, claveBloque), porClave = new Map(guardadas.map((r) => [clave(r), r]));
  const nuevas = [], turnosConDato = new Set();
  for (const [k, bloque] of agrupar(filas, claveBloque)) {
    const { fecha, area, turno } = bloque[0], ya = antes.get(k) || [];
    // Si es idéntico al de hace 7 días, es la semana pasada que aún no han borrado del Excel.
    if (['turno', 'picking', 'montacargas'].includes(area) && repite(bloque, antes.get([F.sumarDias(fecha, -7), area, turno].join('|')) || [])) continue;
    if (area === 'turno') turnosConDato.add(fecha + '|' + turno);
    nuevas.push(...bloque.filter((r) => { const v = porClave.get(clave(r)); return !v || +v.real !== r.real || (v.meta == null ? null : +v.meta) !== r.meta || JSON.stringify(v.detalle) !== JSON.stringify(r.detalle); }));
    // Si corrigieron un nombre u hora, se quita la fila vieja. Si solo borraron datos del Excel, lo guardado se conserva.
    const vivas = new Set(bloque.map(clave)), sobran = ya.filter((r) => !vivas.has(clave(r)));
    if (sobran.length && bloque.length >= ya.length) for (const [persona, rs] of agrupar(sobran, (r) => r.persona))
      await ok(base().from('horas').delete().match({ fecha, area, turno, persona }).in('hora', rs.map((r) => r.hora)));
  }
  await guardarFilas('horas', nuevas, 'fecha,area,turno,persona,hora');
  return turnosConDato;
}

async function guardarExpedicion(D) {
  const porFecha = agrupar(D.exp_hora, (r) => r.fecha);
  if (!porFecha.size) return;
  const ya = new Map((await todas(() => base().from('expedicion_dia').select('*').in('fecha', [...porFecha.keys()]).order('fecha'))).map((r) => [r.fecha, r.filas]));
  const k = (r) => r.turno + '|' + r.usuario, filas = [];
  for (const [fecha, nuevas] of porFecha) {
    const previas = ya.get(fecha) || [], m = new Map();
    if (nuevas.length < previas.length) for (const r of previas) m.set(k(r), r); // borraron filas del Excel: se conservan
    for (const r of nuevas) {
      const o = m.get(k(r));
      m.set(k(r), o && nuevas.includes(o) ? { ...r, horas: { ...o.horas, ...r.horas } } : r);
    }
    const lista = [...m.values()];
    if (JSON.stringify(lista) !== JSON.stringify(previas)) filas.push({ fecha, filas: lista });
  }
  await guardarFilas('expedicion_dia', filas, 'fecha');
}

// Devuelve { cambio, enVivo, fecha }
async function guardar(lectura, origen, fuenteVersion) {
  const { datos, info, at, huella } = lectura, fecha = F.fechaOperacion(at), D = { ...datos, repos_limite: info.repos_limite };
  const [act] = await ok(base().from('estado').select('at, huella').eq('id', 1));
  if (!act) throw new Error('Falta correr supabase/1-tablas.sql');
  if (act.huella === huella) return { cambio: false, enVivo: true, fecha };

  const turnos = await guardarHoras(D, at);
  await guardarExpedicion(D);
  const personal = D.headcount_turno.map((r) => ({ fecha: F.fechaDeDiaSemana(r.orden_dia, fecha), turno: r.turno, rol: r.rol, real: r.real, ideal: r.ideal }))
    .filter((r) => r.real != null && turnos.has(r.fecha + '|' + r.turno)); // solo turnos que ya tienen producción: el resto es plantilla
  await guardarFilas('personal_dia', personal, 'fecha,turno,rol');

  // copia del tablero completo de ese día
  const [dia] = await ok(base().from('dias').select('at, datos').eq('fecha', fecha));
  if (!dia || Date.parse(dia.at) <= at) {
    const completo = { ...(dia && dia.datos) }; for (const [k, v] of Object.entries(datos)) if (v.length || !completo[k]) completo[k] = v;
    await guardarFilas('dias', [{ fecha, at: info.at, archivo: info.archivo, info, datos: completo }], 'fecha');
    const canales = new Map(D.canales.map((r) => [r.canal, { fecha, canal: r.canal, tienda: r.tienda, capacidad: r.capacidad, bultos: r.bultos }]));
    await guardarFilas('canales_dia', [...canales.values()], 'fecha,canal');
  }
  const c = calc(D), t = Object.fromEntries(c.cumplTurno.map((x) => [x.turno.toLowerCase(), x.c]));
  await guardarFilas('lecturas', [{ at: info.at, archivo: info.archivo, origen, ...t, cobertura: c.hcRes.cobertura, ocupacion: c.piso.ocup, repos_criticas: c.repos.criticas, repos_max: c.repos.max ? c.repos.max.reposiciones : null }], 'at');

  // un Excel más viejo que lo que está en vivo solo alimenta el histórico
  const enVivo = !act.at || Date.parse(act.at) <= at;
  await ok(base().from('estado').update({ version: crypto.randomUUID(), ...(enVivo ? { datos, info, at: info.at, huella } : {}), ...(fuenteVersion ? { fuente_version: fuenteVersion } : {}) }).eq('id', 1));
  return { cambio: true, enVivo, fecha };
}

// Expedición guardada de los 14 días que terminan en 'hasta'.
async function expedicionHasta(hasta) {
  const filas = await ok(base().from('expedicion_dia').select('*').lte('fecha', hasta).order('fecha', { ascending: false }).limit(14));
  return Object.fromEntries(filas.map((r) => [r.fecha, r.filas]));
}

module.exports = { guardar, expedicionHasta, filasPorHora };
