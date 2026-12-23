// Entrada al portal: la contraseña la revisa Supabase; aquí se guarda una sesión firmada en una cookie.
const crypto = require('crypto');
const { base, ok } = require('./base');
const { ErrorVisible, direccion } = require('./http');
const DIAS = 30; // sin abrir el portal; mientras se use, la sesión se renueva sola

const secreto = () => { const s = process.env.SESION_SECRETO; if (!s || s.length < 32) throw new Error('SESION_SECRETO debe tener al menos 32 caracteres'); return s; };
const firma = (t) => crypto.createHmac('sha256', secreto()).update(t).digest('base64url');
const iguales = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };

const sellar = (o, segundos) => { const t = Buffer.from(JSON.stringify({ ...o, exp: Date.now() + segundos * 1000 })).toString('base64url'); return t + '.' + firma(t); };
function abrir(sello) {
  const [t, f] = String(sello || '').split('.');
  if (!t || !f || !iguales(f, firma(t))) return null;
  const o = JSON.parse(Buffer.from(t, 'base64url')); return o.exp > Date.now() ? o : null;
}
const galleta = (nombre, valor, segundos) => `${nombre}=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${segundos}${direccion().startsWith('https') ? '; Secure' : ''}`;
const leerGalleta = (req, nombre) => (String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(nombre + '=')) || '').slice(nombre.length + 1);

const rolDe = async (correo) => { const [u] = await ok(base().from('usuarios').select('rol').eq('correo', correo)); return u ? u.rol : null; };

async function entrar(correo, clave) {
  correo = String(correo || '').trim().toLowerCase();
  const r = await fetch(process.env.SUPABASE_URL + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: process.env.SUPABASE_SECRET_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: correo, password: String(clave || '') }) });
  if (r.status === 429) throw new ErrorVisible('Demasiados intentos. Espera unos minutos.', 429);
  if (r.status >= 500) throw new Error('Supabase Auth respondió ' + r.status);
  if (!r.ok) throw new ErrorVisible('Correo o contraseña incorrectos.', 401);
  if (!await rolDe(correo)) throw new ErrorVisible('Tu usuario todavía no tiene permiso para este portal.', 403);
  return nuevaSesion(correo);
}
const nuevaSesion = (correo) => galleta('portal', sellar({ tipo: 'sesion', correo }, DIAS * 86400), DIAS * 86400);

// El permiso se consulta en cada petición: quitar a alguien de la tabla usuarios le corta el acceso de inmediato.
async function exigir(req, rol) {
  const s = abrir(leerGalleta(req, 'portal')), actual = s && s.tipo === 'sesion' ? await rolDe(s.correo) : null;
  if (!actual) throw new ErrorVisible('Entra con tu usuario.', 401);
  if (rol === 'editor' && actual !== 'editor') throw new ErrorVisible('Tu usuario solo puede ver el portal.', 403);
  return { correo: s.correo, rol: actual, renovar: s.exp < Date.now() + (DIAS - 1) * 86400e3 ? nuevaSesion(s.correo) : null };
}

const llave = () => crypto.createHash('sha256').update('conexion:' + secreto()).digest();
function cifrar(t) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', llave(), iv), x = Buffer.concat([c.update(t, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), x]).toString('base64'); }
function descifrar(t) { const b = Buffer.from(t, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', llave(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); }

module.exports = { entrar, exigir, galleta, leerGalleta, sellar, abrir, iguales, cifrar, descifrar };
