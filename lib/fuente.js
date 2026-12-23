// De dónde se lee el Excel. Se elige sola según las variables llenas en Vercel:
//   enlace    -> EXCEL_ENLACE        enlace de "cualquiera puede ver"
//   pc        -> EXCEL_PC_SECRETO    una PC con OneDrive manda los cambios (carpeta pc/)
//   microsoft -> MS_... y EXCEL_...  inicio de sesión oficial de Microsoft
const M = require('./microsoft'), enlace = require('./enlace');
const modo = () => process.env.EXCEL_ENLACE ? 'enlace' : process.env.EXCEL_PC_SECRETO ? 'pc' : M.configurado() ? 'microsoft' : null;

module.exports = {
  modo,
  sePuedeLeer: () => ['enlace', 'microsoft'].includes(modo()), // el portal va por el Excel (en modo pc, se lo traen)
  conectado: async () => modo() === 'microsoft' ? M.conectado() : !!modo(),
  cadaMs: () => 15000, // la página pregunta cada 20 s: así cada pregunta alcanza a revisar
  async leerSiCambio(anterior) {
    if (modo() === 'enlace') return enlace.leerSiCambio(anterior);
    const m = await M.metadatos();
    return m.version === anterior ? m : { ...m, contenido: await M.descargar() };
  },
};
