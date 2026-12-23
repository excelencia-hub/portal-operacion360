// Comunicación con el servidor del portal.
(() => {
  const CADA_MS = 20000;
  let oyente = null, etag = null, enCurso = null;
  const pedir = async (url, op) => {
    const r = await fetch(url, { cache: 'no-store', ...op });
    if (r.status === 401) { location.replace('/entrar.html'); throw new Error('Entra con tu usuario.'); }
    if (!r.ok && r.status !== 304) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'El servidor no respondió. Intenta de nuevo.'); }
    return r;
  };
  async function leer() {
    try {
      const r = await pedir('/api/datos', { headers: etag ? { 'If-None-Match': etag } : {} });
      const rev = r.headers.get('X-Revision');
      if (r.status !== 304) { const d = await r.json(); etag = r.headers.get('ETag'); oyente.datos(d); }
      if (rev) oyente.revision(JSON.parse(decodeURIComponent(rev)));
    } catch (e) { console.warn('datos', e); oyente.sinConexion(); }
  }
  const revisar = () => enCurso || (enCurso = leer().finally(() => { enCurso = null; }));
  const yRevisar = async (r) => { const j = await r.json(); if (enCurso) await enCurso; await revisar(); return j; };
  window.Conexion = {
    iniciar(o) { oyente = o; revisar(); setInterval(() => { if (!document.hidden) revisar(); }, CADA_MS); document.addEventListener('visibilitychange', () => { if (!document.hidden) revisar(); }); },
    dia: async (f) => (await pedir('/api/dia?fecha=' + f)).json(),
    subir: async (archivo) => yRevisar(await pedir('/api/subir?nombre=' + encodeURIComponent(archivo.name), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: archivo })),
    leerYa: async () => yRevisar(await pedir('/api/leer', { method: 'POST' })),
    salir: async () => { await fetch('/api/salir', { method: 'POST' }); location.replace('/entrar.html'); },
  };
})();
