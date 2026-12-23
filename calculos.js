// Cálculos del tablero. Los usan la página y el servidor, para que ambos den siempre lo mismo.
(() => {
  const P = typeof module !== 'undefined' ? require('./parametros') : window.PARAMETROS;
  const TURNOS = ['Diurno', 'Mixto', 'Nocturno'];
  const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  function calc(D) {
    const prod = D.prod_turno || [];
    const reales = prod.filter((r) => r.real != null);
    const sum = (a, f) => a.reduce((s, r) => s + (f(r) || 0), 0);
    const cumplTurno = TURNOS.map((turno) => { const h = reales.filter((r) => r.turno === turno); const meta = sum(h, (r) => r.meta), real = sum(h, (r) => r.real); return { turno, meta, real, horas: h.length, dias: new Set(h.map((r) => r.dia)).size, c: meta ? real / meta : null }; });
    const cumplDia = []; for (const turno of TURNOS) DIAS.forEach((dia, i) => { const h = reales.filter((r) => r.turno === turno && r.dia === dia); const meta = sum(h, (r) => r.meta), real = sum(h, (r) => r.real); cumplDia.push({ turno, dia, orden: i, horas: h.length, meta: h.length ? meta : null, real: h.length ? real : null, c: meta ? real / meta : null }); });
    const mh = new Map(); for (const r of reales) { const k = r.turno + '|' + r.hora; const o = mh.get(k) || { turno: r.turno, hora: r.hora, orden: r.orden_hora, meta: 0, real: 0, dias: 0 }; o.meta += r.meta; o.real += r.real; o.dias++; mh.set(k, o); }
    const cumplHora = [...mh.values()].map((o) => ({ ...o, c: o.real / o.meta }));
    const perd = { minutos: sum(prod, (r) => r.min_perdidos), bultos: sum(prod, (r) => r.bultos_perdidos), eventos: prod.filter((r) => r.motivo || r.comentario || r.min_perdidos).length, bajo80: reales.filter((r) => r.real / r.meta < P.turnoAmarillo).length, horas: reales.length };
    const hc = D.headcount_turno || [];
    const md = new Map(); for (const r of hc) { const k = r.turno + '|' + r.dia; const o = md.get(k) || { turno: r.turno, dia: r.dia, orden: r.orden_dia, real: 0, ideal: 0, cap: 0 }; if (r.real != null) { o.real += r.real; o.cap++; } o.ideal += r.ideal || 0; md.set(k, o); }
    const hcDia = [...md.values()].filter((o) => o.cap === 9);
    const hcTurno = TURNOS.map((turno) => { const d = hcDia.filter((r) => r.turno === turno); return { turno, dias: d.length, real: d.length ? sum(d, (r) => r.real) / d.length : null, ideal: d.length ? sum(d, (r) => r.ideal) / d.length : null }; });
    const hcR = sum(hcDia, (r) => r.real), hcI = sum(hcDia, (r) => r.ideal);
    const hcRes = { cobertura: hcI ? hcR / hcI : null, faltan: hcDia.length ? (hcI - hcR) / hcDia.length : null, ideal: hcDia.length ? hcI / hcDia.length : null };
    const roles = [...new Set(hc.map((r) => r.rol))];
    const hcGap = roles.map((rol) => { const o = { rol, ideal: null }; const f = []; for (const t of TURNOS) { const h = hc.filter((r) => r.rol === rol && r.turno === t && r.real != null && r.ideal != null); o[t] = h.length ? sum(h, (r) => r.real) / h.length : null; if (h.length) { o.ideal = h[0].ideal; f.push(...h.map((r) => r.ideal - r.real)); } } o.faltante = f.length ? f.reduce((s, x) => s + x, 0) / f.length : null; return o; }).sort((a, b) => (b.faltante || 0) - (a.faltante || 0));
    const can = D.canales || [];
    const cap = sum(can, (r) => r.capacidad), bul = sum(can, (r) => r.bultos);
    const piso = { canales: can.length, ocupados: can.filter((r) => r.bultos > 0).length, libres: can.filter((r) => !r.bultos).length, sobre: can.filter((r) => r.capacidad && r.bultos > r.capacidad).length, cap, bultos: bul, ocup: cap ? bul / cap : null };
    const mt = new Map(); for (const r of can) { if (!r.bultos) continue; const o = mt.get(r.tienda) || { tienda: r.tienda, bultos: 0, cap: 0, canales: 0 }; o.bultos += r.bultos; o.cap += r.capacidad || 0; o.canales++; mt.set(r.tienda, o); }
    const tiendas = [...mt.values()].sort((a, b) => b.bultos - a.bultos);
    const me = new Map(); for (const r of D.horaria || []) { const k = r.dia + '|' + r.proceso; const o = me.get(k) || { dia: r.dia, proceso: r.proceso, total: 0, horas: 0, max: 0, mejor: null }; if (r.bultos != null) { o.total += r.bultos; o.horas++; if (r.bultos > o.max) { o.max = r.bultos; o.mejor = r.hora; } } me.set(k, o); }
    const expDia = [...me.values()].filter((r) => r.total > 0);
    const ent = (D.entrega_turno || []).filter((r) => r.fecha).sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.turno < b.turno ? -1 : 1));
    const ultimo = [...ent].reverse().find((r) => r.turno === 'Nocturno') || null;
    const LIM_REPOS = D.repos_limite || 100;
    const rp = (D.reposiciones || []).filter((r) => r.reposiciones != null);
    const rpMax = rp.reduce((m, r) => (!m || r.reposiciones > m.reposiciones ? r : m), null);
    const repos = { horas: rp.length, total: sum(rp, (r) => r.reposiciones), criticas: rp.filter((r) => r.reposiciones > LIM_REPOS).length, max: rpMax, ultimo: rp[rp.length - 1] || null, lim: LIM_REPOS };
    return { repos, cumplTurno, cumplDia, cumplHora, perd, hcDia, hcTurno, hcRes, hcGap, piso, tiendas, expDia, ent, ultimo };
  }

  // Una fila por pareja y turno. Si la pareja está dos veces en el Excel, junta sus horas.
  function unirParejas(filas) {
    const m = new Map();
    for (const r of filas) { const k = r.turno + '|' + r.usuario, o = m.get(k); m.set(k, o ? { ...r, horas: { ...o.horas, ...r.horas } } : r); }
    return [...m.values()];
  }

  if (typeof module !== 'undefined') module.exports = { calc, unirParejas }; else Object.assign(window, { calc, unirParejas });
})();
