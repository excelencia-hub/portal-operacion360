// Un día guardado del histórico: /api/dia?fecha=2026-12-22
const { manejar, responder, ErrorVisible } = require('../lib/http');
const { exigir } = require('../lib/sesion');
const { base, ok } = require('../lib/base');
const { expedicionHasta } = require('../lib/historico');
module.exports = manejar(async (req, res) => {
  await exigir(req);
  const fecha = new URL(req.url, 'http://x').searchParams.get('fecha') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha))) throw new ErrorVisible('Fecha inválida');
  const [[d], expedicion] = await Promise.all([ok(base().from('dias').select('datos').eq('fecha', fecha)), expedicionHasta(fecha)]);
  if (!d) throw new ErrorVisible('No hay datos guardados de ese día.', 404);
  responder(res, 200, { datos: d.datos, expedicion });
});
