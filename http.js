const responder = (res, codigo, cuerpo) => {
  res.statusCode = codigo; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'private, no-cache');
  res.end(cuerpo === undefined ? '' : JSON.stringify(cuerpo));
};
// Respuestas grandes: comprimidas, para gastar unas 10 veces menos transferencia.
const comprimir = (cuerpo) => require('zlib').gzipSync(JSON.stringify(cuerpo));
const responderComprimido = (res, gz) => {
  res.statusCode = 200; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Content-Encoding', 'gzip'); res.setHeader('Cache-Control', 'private, no-cache');
  res.end(gz);
};
const irA = (res, url) => { res.statusCode = 302; res.setHeader('Location', url); res.setHeader('Cache-Control', 'no-store'); res.end(); };

async function cuerpo(req, max = 4.5e6) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (req.body !== undefined) return Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
  const partes = []; let n = 0;
  for await (const p of req) { n += p.length; if (n > max) throw new ErrorVisible('El archivo es demasiado grande (máximo 4.5 MB).', 413); partes.push(p); }
  return Buffer.concat(partes);
}

// Error cuyo mensaje sí se le puede mostrar a la persona.
class ErrorVisible extends Error { constructor(mensaje, codigo = 400) { super(mensaje); this.codigo = codigo; } }

const manejar = (f) => async (req, res) => {
  try { await f(req, res); } catch (e) {
    if (!(e instanceof ErrorVisible)) console.error(e);
    responder(res, e.codigo || 500, { error: e instanceof ErrorVisible ? e.message : 'Algo falló en el servidor. Intenta de nuevo.' });
  }
};
// Dirección del portal. En Vercel, si PORTAL_URL sigue vacía o en localhost, se usa la que asignó Vercel.
function direccion() {
  const { PORTAL_URL: propia, VERCEL_PROJECT_PRODUCTION_URL: vercel } = process.env;
  return (vercel && (!propia || /localhost|TU-PORTAL/.test(propia)) ? 'https://' + vercel : propia || 'http://localhost:3000').replace(/\/+$/, '');
}
module.exports = { responder, comprimir, responderComprimido, irA, cuerpo, manejar, ErrorVisible, direccion };
