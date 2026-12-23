// Subir el Excel a mano (solo editores).
const { manejar, responder, cuerpo, ErrorVisible } = require('../lib/http');
const { exigir } = require('../lib/sesion');
const { leerLibro } = require('../lib/operacion');
const { guardar } = require('../lib/historico');
const anotar = require('../lib/actividad');
module.exports = manejar(async (req, res) => {
  if (req.method !== 'POST') throw new ErrorVisible('Método no permitido', 405);
  const u = await exigir(req, 'editor');
  const nombre = (new URL(req.url, 'http://x').searchParams.get('nombre') || 'Excel.xlsx').slice(0, 150), archivo = await cuerpo(req);
  if (archivo.subarray(0, 2).toString() !== 'PK') throw new ErrorVisible('Ese archivo no es un Excel (.xlsx).');
  let lectura;
  try { lectura = leerLibro(archivo, nombre); } catch (e) { console.error(e); throw new ErrorVisible('No se pudo leer: ' + (/^(El archivo|No encontré)/.test(e.message) ? e.message : '¿es el Excel de control horario?'), 422); }
  const r = await guardar(lectura, 'subida');
  if (r.yaGuardado) throw new ErrorVisible(`Ese Excel es del ${r.fecha.split('-').reverse().join('/')}, un día que ya está guardado y cerrado. No cambié nada.`, 409);
  await anotar(u.correo, 'subir_excel', { archivo: nombre, ...r });
  responder(res, 200, r);
});
