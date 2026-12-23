// Un día guardado del histórico: /api/dia?fecha=2026-12-22
const { manejar, comprimir, responderComprimido, ErrorVisible } = require('../lib/http');
const { exigir } = require('../lib/sesion');
const { base, ok } = require('../lib/base');
const { expedicionHasta } = require('../lib/historico');
const { unirParejas } = require('../public/js/calculos');
module.exports = manejar(async (req, res) => {
  await exigir(req);
  const fecha = new URL(req.url, 'http://x').searchParams.get('fecha') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha))) throw new ErrorVisible('Fecha inválida');
  const [[d], expedicion] = await Promise.all([ok(base().from('dias').select('datos, at, info').eq('fecha', fecha)), expedicionHasta(fecha)]);
  if (!d) throw new ErrorVisible('No hay datos guardados de ese día.', 404);
  // manda lo que decía el Excel ese día; lo guardado solo completa fechas que ya no estaban en la hoja
  const excel = {}; for (const r of d.datos.exp_hora || []) if (r.fecha <= fecha) (excel[r.fecha] = excel[r.fecha] || []).push(r);
  for (const [f, filas] of Object.entries(excel)) expedicion[f] = unirParejas(filas);
  responderComprimido(res, comprimir({ datos: d.datos, info: { ...d.info, at: d.at }, expedicion }));
});
