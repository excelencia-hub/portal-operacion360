// Lectura automática del Excel: si cambió, lo guarda; si algo falla, se conservan los últimos datos buenos.
const { base, ok } = require('./base');
const fuente = require('./fuente');
const { leerLibro } = require('./operacion');
const { guardar } = require('./historico');
const { ErrorVisible } = require('./http');

const anotar = (cambios) => ok(base().from('estado').update(cambios).eq('id', 1));

// Guarda el resultado de una lectura automática. leer() devuelve { version, contenido?, nombre, modificado }; sin contenido = no cambió.
async function registrar(leer) {
  try {
    const m = await leer();
    let r = { cambio: false };
    if (m.contenido) {
      let lectura;
      try { lectura = leerLibro(m.contenido, m.nombre, m.modificado); }
      catch (e) { console.error(e); throw new ErrorVisible('No pude leer el contenido del Excel. Se conservan los últimos datos buenos.', 422); }
      const faltan = lectura.info.avisos.filter((a) => /DIURNO|MIXTO|NOCTURNO|Ocupación|CONTROL REPOS/.test(a));
      if (faltan.length) throw new ErrorVisible(faltan.join('. ') + '. Se conservan los últimos datos buenos.', 422);
      r = await guardar(lectura, 'onedrive');
    }
    await anotar({ revisado_at: new Date().toISOString(), error: null, ...(m.version ? { fuente_version: m.version } : {}) });
    return r;
  } catch (e) {
    await anotar({ error: e instanceof ErrorVisible ? e.message : 'Falló la última lectura.' });
    throw e;
  }
}

// quien: 'pantalla' | 'reloj' | 'boton'
async function revisarExcel(quien) {
  if (!fuente.sePuedeLeer() || !await fuente.conectado()) return { cambio: false, sinConectar: true };
  // Aunque haya muchas pantallas abiertas, solo una petición lee a la vez.
  const turno = await ok(base().rpc('tomar_turno', { espera_ms: fuente.esperaMs[quien] }));
  if (!turno.length) return { cambio: false };
  return registrar(() => fuente.leerSiCambio(turno[0].version_anterior));
}
module.exports = { revisarExcel, registrar };
