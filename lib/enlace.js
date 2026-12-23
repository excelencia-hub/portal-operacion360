// Lectura del Excel con un enlace compartido de OneDrive o SharePoint ("cualquiera con el enlace puede ver").
const crypto = require('crypto');
const { ErrorVisible } = require('./http');
const permitido = (u) => (u.protocol === 'https:' && /(^|\.)(sharepoint\.com|1drv\.ms|onedrive\.live\.com|1drv\.com|livefilestore\.com|microsoftpersonalcontent\.com)$/i.test(u.hostname)) || u.origin === process.env.PRUEBA_ORIGEN;

async function descargar() {
  let url = new URL(process.env.EXCEL_ENLACE);
  url.searchParams.set('download', '1');
  const galletas = new Map(); // SharePoint da el permiso en una cookie durante las redirecciones
  for (let i = 0; i < 10; i++) {
    if (!permitido(url)) throw new ErrorVisible('EXCEL_ENLACE debe ser un enlace de OneDrive o SharePoint que no pida iniciar sesión.', 502);
    const propias = galletas.get(url.hostname) || new Map();
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0', Cookie: [...propias].map(([k, v]) => `${k}=${v}`).join('; ') } });
    for (const c of r.headers.getSetCookie()) { const [par] = c.split(';'), n = par.indexOf('='); propias.set(par.slice(0, n), par.slice(n + 1)); }
    galletas.set(url.hostname, propias);
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { await r.body?.cancel(); url = new URL(r.headers.get('location'), url); continue; }
    if (r.status === 404 || r.status === 410) throw new ErrorVisible('El enlace del Excel ya no existe o venció.', 502);
    if (r.status === 401 || r.status === 403) throw new ErrorVisible('El enlace del Excel no permite verlo sin iniciar sesión.', 502);
    if (!r.ok) throw new ErrorVisible('OneDrive no respondió. Se reintenta solo.', 502);
    const b = Buffer.from(await r.arrayBuffer());
    if (b.subarray(0, 2).toString() !== 'PK') throw new ErrorVisible('El enlace del Excel no permite descargarlo sin iniciar sesión.', 502);
    return b;
  }
  throw new ErrorVisible('El enlace del Excel no llega al archivo.', 502);
}

async function leerSiCambio(anterior) {
  const contenido = await descargar(), version = 'enlace:' + crypto.createHash('sha1').update(contenido).digest('hex');
  return version === anterior ? { version } : { version, contenido, nombre: process.env.EXCEL_NOMBRE || 'Control_Horario_Bultos_Expedidos.xlsx' };
}
module.exports = { leerSiCambio };
