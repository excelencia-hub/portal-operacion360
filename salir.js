const { manejar, responder, ErrorVisible } = require('../lib/http');
const { galleta } = require('../lib/sesion');
module.exports = manejar(async (req, res) => {
  if (req.method !== 'POST') throw new ErrorVisible('Método no permitido', 405);
  res.setHeader('Set-Cookie', galleta('portal', '', 0)); responder(res, 200, { ok: true });
});
