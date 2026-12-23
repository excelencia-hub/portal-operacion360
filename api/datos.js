// Lo que pide el portal en cada revisión (minutosRevision en parametros.js). Si nada cambió responde 304, sin volver a mandar los datos.
const { manejar, responder, comprimir, responderComprimido } = require('../lib/http');
const { exigir } = require('../lib/sesion');
const { base, ok, todas } = require('../lib/base');
const { revisarExcel } = require('../lib/lectura');
const { expedicionHasta } = require('../lib/historico');
const fuente = require('../lib/fuente');

let memoria = null; // última respuesta armada, para no volver a pedirla a la base por cada pantalla

module.exports = manejar(async (req, res) => {
  const u = await exigir(req);
  if (u.renovar) res.setHeader('Set-Cookie', u.renovar); // una pantalla que se usa no vuelve a pedir contraseña
  await revisarExcel('pantalla').catch((e) => console.warn('lectura:', e.message)); // si OneDrive falla, se muestran los últimos datos buenos
  const [e] = await ok(base().from('estado').select('version, revisado_at, error').eq('id', 1));
  const conectado = await fuente.conectado();
  res.setHeader('X-Revision', encodeURIComponent(JSON.stringify({ app: process.env.VERCEL_DEPLOYMENT_ID || 'local', rol: u.rol, configurado: fuente.sePuedeLeer(), conectado, revisado: e.revisado_at, error: conectado ? e.error : null })));
  const etag = `"${e.version || 'vacio'}"`; res.setHeader('ETag', etag);
  if (String(req.headers['if-none-match'] || '').replace(/^W\//, '') === etag) return responder(res, 304);
  if (memoria && e.version && memoria.version === e.version) return responderComprimido(res, memoria.gz);
  const [[vivo], dias, lecturas] = await Promise.all([
    ok(base().from('estado').select('datos, info').eq('id', 1)),
    todas(() => base().from('dias').select('fecha').order('fecha', { ascending: false })),
    ok(base().from('lecturas').select('*').order('at', { ascending: false }).limit(20)),
  ]);
  // de expedición solo se piden los días que ya no están en el Excel: los demás van en vivo.datos
  const enExcel = [...new Set(((vivo.datos && vivo.datos.exp_hora) || []).map((r) => r.fecha))];
  const expedicion = await expedicionHasta('9999-12-31', enExcel);
  memoria = { version: e.version, gz: comprimir({ datos: vivo.datos, estado: vivo.info, historial: lecturas.reverse(), expedicion, dias: dias.map((d) => d.fecha) }) };
  responderComprimido(res, memoria.gz);
});
