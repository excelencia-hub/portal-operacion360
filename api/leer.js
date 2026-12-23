// Leer el Excel en línea ahora: lo llama la tarea de cada minuto o un editor con el botón.
const { manejar, responder, ErrorVisible } = require('../lib/http');
const { exigir, iguales } = require('../lib/sesion');
const { revisarExcel } = require('../lib/lectura');
module.exports = manejar(async (req, res) => {
  if (req.method !== 'POST') throw new ErrorVisible('Método no permitido', 405);
  const s = process.env.CRON_SECRETO, tarea = s && s.length >= 32 && iguales(req.headers.authorization, 'Bearer ' + s);
  if (!tarea) await exigir(req, 'editor');
  const r = await revisarExcel(!tarea);
  if (r.sinConectar && !tarea) throw new ErrorVisible('Falta conectar OneDrive.', 409);
  responder(res, 200, r);
});
