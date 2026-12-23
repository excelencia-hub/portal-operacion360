// Comunicación con el servidor del portal.
(() => {
  const CADA_MS = window.PARAMETROS.minutosRevision * 60e3;
  let oyente = null, etag = null, enCurso = null, reloj = null, ultima = 0, app = null, falla = false;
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
      if (rev) {
        const v = JSON.parse(decodeURIComponent(rev)); oyente.revision(v);
        if (app && v.app !== app) location.reload(); // se publicó una versión nueva del portal: la tele la toma sola
        app = v.app;
      }
      falla = false; ultima = Date.now();
    } catch (e) { console.warn('datos', e); falla = true; oyente.sinConexion(); }
  }
  const revisar = () => enCurso || (enCurso = leer().finally(() => { enCurso = null; programar(); }));
  // Todas las pantallas preguntan poco después de cada lectura automática (:00, :10, :20...), así una sola lectura sirve para todas.
  function programar() {
    clearTimeout(reloj);
    const espera = falla ? 60e3 : CADA_MS - Date.now() % CADA_MS + 40e3 + Math.random() * 30e3;
    reloj = setTimeout(() => { if (!document.hidden) revisar(); }, espera);
  }
  const yRevisar = async (r) => { const j = await r.json(); if (enCurso) await enCurso; await revisar(); return j; };
  window.Conexion = {
    iniciar(o) { oyente = o; revisar(); document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (Date.now() - ultima > CADA_MS / 2) revisar(); else programar(); } }); },
    dia: async (f) => (await pedir('/api/dia?fecha=' + f)).json(),
    subir: async (archivo) => yRevisar(await pedir('/api/subir?nombre=' + encodeURIComponent(archivo.name), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: archivo })),
    leerYa: async () => yRevisar(await pedir('/api/leer', { method: 'POST' })),
    salir: async () => { await fetch('/api/salir', { method: 'POST' }); location.replace('/entrar.html'); },
  };
})();
