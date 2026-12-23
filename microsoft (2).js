// Lectura del Excel en línea con Microsoft Graph. Solo pide permisos de lectura.
const { base, ok } = require('./base');
const { cifrar, descifrar } = require('./sesion');
const { ErrorVisible, direccion } = require('./http');
const LOGIN = process.env.MS_LOGIN_URL || 'https://login.microsoftonline.com', GRAPH = process.env.MS_GRAPH_URL || 'https://graph.microsoft.com/v1.0';
const PERMISOS = 'offline_access Files.Read.All';

const porAplicacion = () => process.env.MS_MODO === 'aplicacion';
const configurado = () => ['MS_TENANT_ID', 'MS_CLIENT_ID', 'MS_CLIENT_SECRET', 'EXCEL_DRIVE_ID', 'EXCEL_ITEM_ID'].every((k) => process.env[k]);
const conectado = async () => configurado() && (porAplicacion() || (await ok(base().from('conexion').select('id').eq('id', 1))).length > 0);
const regreso = () => direccion() + '/api/microsoft';

async function pedirToken(datos) {
  const r = await fetch(`${LOGIN}/${process.env.MS_TENANT_ID}/oauth2/v2.0/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: process.env.MS_CLIENT_ID, client_secret: process.env.MS_CLIENT_SECRET, ...datos }), signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error('Microsoft token', r.status, j.error, String(j.error_description || '').slice(0, 200));
    if (j.error === 'invalid_grant' || j.error === 'interaction_required') throw new ErrorVisible('Microsoft pide volver a conectar la cuenta.', 502);
    if (j.error === 'invalid_client') throw new ErrorVisible('La clave de Microsoft (MS_CLIENT_SECRET) no es válida o ya venció.', 502);
    throw new ErrorVisible('Microsoft no aceptó la conexión.', 502);
  }
  return j;
}

const urlPermiso = (state) => `${LOGIN}/${process.env.MS_TENANT_ID}/oauth2/v2.0/authorize?` + new URLSearchParams({ client_id: process.env.MS_CLIENT_ID, response_type: 'code', redirect_uri: regreso(), response_mode: 'query', scope: PERMISOS, state, prompt: 'select_account' });

async function guardarConexion(code, cuenta) {
  const t = await pedirToken({ grant_type: 'authorization_code', code, redirect_uri: regreso(), scope: PERMISOS });
  await ok(base().from('conexion').upsert({ id: 1, token: cifrar(t.refresh_token), cuenta, at: new Date().toISOString() }));
  memoria = null;
}

let memoria = null;
async function acceso() {
  if (memoria && memoria.vence > Date.now()) return memoria.token;
  let t;
  if (porAplicacion()) t = await pedirToken({ grant_type: 'client_credentials', scope: 'https://graph.microsoft.com/.default' });
  else {
    const [c] = await ok(base().from('conexion').select('token').eq('id', 1));
    if (!c) throw new ErrorVisible('Falta conectar OneDrive.', 409);
    t = await pedirToken({ grant_type: 'refresh_token', refresh_token: descifrar(c.token), scope: PERMISOS });
    if (t.refresh_token) await ok(base().from('conexion').update({ token: cifrar(t.refresh_token), at: new Date().toISOString() }).eq('id', 1));
  }
  memoria = { token: t.access_token, vence: Date.now() + (t.expires_in - 300) * 1000 };
  return memoria.token;
}

async function graph(ruta) {
  const url = `${GRAPH}/drives/${encodeURIComponent(process.env.EXCEL_DRIVE_ID)}/items/${encodeURIComponent(process.env.EXCEL_ITEM_ID)}${ruta}`;
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + await acceso() }, signal: AbortSignal.timeout(30000) });
  if (r.ok) return r;
  console.error('Graph', r.status, (await r.text()).slice(0, 300));
  if (r.status === 401) memoria = null;
  throw new ErrorVisible(r.status === 404 ? 'No encontré el Excel en OneDrive. ¿Lo movieron o lo reemplazaron?' : r.status === 403 || r.status === 401 ? 'La cuenta conectada no tiene permiso para leer el Excel.' : r.status === 429 ? 'Microsoft pidió esperar un momento.' : 'OneDrive no respondió. Se reintenta solo.', 502);
}
const metadatos = async () => { const m = await (await graph('?$select=name,cTag,eTag,lastModifiedDateTime')).json(); return { nombre: m.name, version: m.cTag || m.eTag, modificado: Date.parse(m.lastModifiedDateTime) }; };
const descargar = async () => Buffer.from(await (await graph('/content')).arrayBuffer());

module.exports = { configurado, conectado, porAplicacion, urlPermiso, guardarConexion, metadatos, descargar };
