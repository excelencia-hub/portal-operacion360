// Registro de quién hizo qué. Si falla, no detiene lo que la persona estaba haciendo.
const { base, ok } = require('./base');
module.exports = async (correo, accion, detalle = null) => {
  try { await ok(base().from('actividad').insert({ correo, accion, detalle })); } catch (e) { console.error('actividad', e.message); }
};
