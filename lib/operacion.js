// Convierte el archivo Excel en los datos del portal.
const crypto = require('crypto');
const XLSX = require('xlsx');
const { extraerOperacion } = require('./extractor');
const { corregirExpedicion } = require('./fechas');

const SECCIONES = ['prod_turno', 'headcount_turno', 'carga_turno', 'canales', 'hc_plan', 'reposiciones', 'picking', 'exp_hora', 'montas'];
// Se guardan en el histórico aunque el portal todavía no las muestre.
const EXTRAS = ['entrega_turno', 'bitacora', 'analisis38', 'escenarios38', 'ajustes38'];

// modificado: cuándo se guardó el Excel (ms). Si no se sabe, se usa la fecha interna del archivo o la hora actual.
function leerLibro(contenido, nombre, modificado) {
  const wb = XLSX.read(contenido, { type: 'buffer' });
  const interna = wb.Props && wb.Props.ModifiedDate ? +new Date(wb.Props.ModifiedDate) : NaN;
  const ahora = Date.now(), ms = [modificado, interna].find((x) => Number.isFinite(x)) ?? ahora;
  const at = Math.min(ms, ahora);
  const D = extraerOperacion(XLSX, wb, nombre);
  D.exp_hora = corregirExpedicion(D.exp_hora, at);
  const datos = Object.fromEntries([...SECCIONES, ...EXTRAS].map((k) => [k, D[k] || []]));
  const info = { archivo: nombre, at: new Date(at).toISOString(), avisos: D.avisos, piso_fecha: D.piso_fecha || null, repos_limite: D.repos_limite || 100 };
  const huella = crypto.createHash('sha1').update(JSON.stringify([datos, info.piso_fecha, info.repos_limite])).digest('hex');
  return { datos, info, at, huella };
}

module.exports = { leerLibro, SECCIONES };
