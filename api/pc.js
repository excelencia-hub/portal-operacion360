// Recibe el Excel que manda la PC con OneDrive (pc/enviar-excel.ps1). Sin archivo = "sigo aquí, no ha cambiado".
const { manejar, responder, cuerpo, ErrorVisible } = require('../lib/http');
const { iguales } = require('../lib/sesion');
const { registrar } = require('../lib/lectura');
const fuente = require('../lib/fuente');
module.exports = manejar(async (req, res) => {
  if (req.method !== 'POST') throw new ErrorVisible('Método no permitido', 405);
  const s = process.env.EXCEL_PC_SECRETO;
  if (!s || s.length < 32 || !iguales(req.headers.authorization, 'Bearer ' + s)) throw new ErrorVisible('Clave incorrecta', 401);
  if (fuente.modo() !== 'pc') throw new ErrorVisible('El portal está leyendo el Excel de otra forma.', 409);
  const q = new URL(req.url, 'http://x').searchParams, archivo = await cuerpo(req);
  if (archivo.length && archivo.subarray(0, 2).toString() !== 'PK') throw new ErrorVisible('Eso no es un Excel.');
  responder(res, 200, await registrar(async () => archivo.length ? { contenido: archivo, nombre: (q.get('nombre') || 'Excel.xlsx').slice(0, 150) } : {}));
});
