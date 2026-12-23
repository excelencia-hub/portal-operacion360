// METAS Y COLORES DEL PORTAL. Cambia aquí los números; el resto del portal los toma de este archivo.
(() => {
  const PARAMETROS = {
    metaPicking: 120,        // bultos por picker por hora
    metaExpedicion: 140,     // bultos por expedicionario por hora
    metaMontacargas: 18,     // movimientos por montacarguista por hora
    turnoVerde: 0.95,        // cumplimiento del turno: verde desde aquí
    turnoAmarillo: 0.80,     // amarillo desde aquí; abajo es rojo
    personaAmarillo: 0.80,   // picking, expedición y montacargas: verde al llegar a la meta, amarillo desde aquí
  };
  if (typeof module !== 'undefined') module.exports = PARAMETROS; else window.PARAMETROS = PARAMETROS;
})();
