// Conectar OneDrive: manda a Microsoft a dar permiso y recibe la respuesta.
const crypto = require('crypto');
const { manejar, irA, ErrorVisible } = require('../lib/http');
const { exigir, galleta, leerGalleta, sellar, abrir } = require('../lib/sesion');
const M = require('../lib/microsoft');
const anotar = require('../lib/actividad');
module.exports = manejar(async (req, res) => {
  const q = new URL(req.url, 'http://x').searchParams, u = await exigir(req, 'editor');
  if (!M.configurado()) throw new ErrorVisible('Faltan las variables de Microsoft 365 en Vercel.', 409);
  if (M.porAplicacion()) return irA(res, '/');
  if (q.get('error')) { console.error('Microsoft', q.get('error'), String(q.get('error_description')).slice(0, 300)); return irA(res, '/?conexion=rechazada'); }
  if (!q.get('code')) {
    const state = crypto.randomBytes(24).toString('hex');
    res.setHeader('Set-Cookie', galleta('estado_ms', sellar({ tipo: 'ms', state }, 600), 600));
    return irA(res, M.urlPermiso(state));
  }
  const g = abrir(leerGalleta(req, 'estado_ms'));
  if (!g || g.tipo !== 'ms' || g.state !== q.get('state')) throw new ErrorVisible('La conexión venció. Vuelve al portal e intenta de nuevo.');
  await M.guardarConexion(q.get('code'), u.correo);
  await anotar(u.correo, 'conectar_onedrive');
  res.setHeader('Set-Cookie', galleta('estado_ms', '', 0));
  irA(res, '/?conexion=lista');
});
