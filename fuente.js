// De dónde se lee el Excel. Se elige sola según las variables llenas en Vercel:
//   enlace    -> EXCEL_ENLACE        enlace de "cualquiera puede ver"
//   pc        -> EXCEL_PC_SECRETO    una PC con OneDrive manda los cambios (carpeta pc/)
//   microsoft -> MS_... y EXCEL_...  inicio de sesión oficial de Microsoft
const P = require('../public/js/parametros');
const M = require('./microsoft'), enlace = require('./enlace');
const modo = () => process.env.EXCEL_ENLACE ? 'enlace' : process.env.EXCEL_PC_SECRETO ? 'pc' : M.configurado() ? 'microsoft' : null;

module.exports = {
  modo,
  sePuedeLeer: () => ['enlace', 'microsoft'].includes(modo()), // el portal va por el Excel (en modo pc, se lo traen)
  conectado: async () => modo() === 'microsoft' ? M.conectado() : !!modo(),
  // Espera mínima entre lecturas, compartida por todos. Las pantallas casi siempre aprovechan la lectura del reloj de Supabase.
  esperaMs: { pantalla: (P.minutosRevision - 2) * 60e3, reloj: 30e3, boton: 15e3 },
  async leerSiCambio(anterior) {
    if (modo() === 'enlace') return enlace.leerSiCambio(anterior);
    const m = await M.metadatos();
    return m.version === anterior ? m : { ...m, contenido: await M.descargar() };
  },
};
