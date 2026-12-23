const { manejar, responder, cuerpo, ErrorVisible } = require('../lib/http');
const { entrar } = require('../lib/sesion');
const anotar = require('../lib/actividad');
module.exports = manejar(async (req, res) => {
  if (req.method !== 'POST') throw new ErrorVisible('Método no permitido', 405);
  let d; try { d = JSON.parse(await cuerpo(req, 10000)); } catch { throw new ErrorVisible('Datos inválidos'); }
  res.setHeader('Set-Cookie', await entrar(d.correo, d.clave));
  await anotar(String(d.correo).trim().toLowerCase(), 'entrar');
  responder(res, 200, { ok: true });
});
