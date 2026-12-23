// Lo que pide el portal cada 20 segundos. Si nada cambió responde 304, sin volver a mandar los datos.
const { manejar, responder } = require('../lib/http');
const { exigir } = require('../lib/sesion');
const { base, ok, todas } = require('../lib/base');
const { revisarExcel } = require('../lib/lectura');
const { expedicionHasta } = require('../lib/historico');
const fuente = require('../lib/fuente');

let memoria = null; // última respuesta armada, para no volver a pedirla a la base por cada pantalla

module.exports = manejar(async (req, res) => {
  const u = await exigir(req);
  await revisarExcel(false).catch((e) => console.warn('lectura:', e.message)); // si OneDrive falla, se muestran los últimos datos buenos
  const [e] = await ok(base().from('estado').select('version, revisado_at, error').eq('id', 1));
  const conectado = await fuente.conectado();
  res.setHeader('X-Revision', encodeURIComponent(JSON.stringify({ rol: u.rol, configurado: fuente.sePuedeLeer(), conectado, revisado: e.revisado_at, error: conectado ? e.error : null })));
  const etag = `"${e.version || 'vacio'}"`; res.setHeader('ETag', etag);
  if (String(req.headers['if-none-match'] || '').replace(/^W\//, '') === etag) return responder(res, 304);
  if (memoria && e.version && memoria.version === e.version) return responder(res, 200, memoria.cuerpo);
  const [[vivo], dias, lecturas, expedicion] = await Promise.all([
    ok(base().from('estado').select('datos, info').eq('id', 1)),
    todas(() => base().from('dias').select('fecha, at, archivo, info').order('fecha', { ascending: false })),
    ok(base().from('lecturas').select('*').order('at', { ascending: false }).limit(20)),
    expedicionHasta('9999-12-31'),
  ]);
  memoria = { version: e.version, cuerpo: { datos: vivo.datos, estado: vivo.info, historial: lecturas.reverse(), expedicion, dias: dias.map(({ info, ...d }) => ({ ...d, piso_fecha: info && info.piso_fecha, repos_limite: info && info.repos_limite })) } };
  responder(res, 200, memoria.cuerpo);
});
