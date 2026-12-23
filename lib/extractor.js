// Lector del Excel de control horario: busca las hojas por nombre y saca los datos de cada una.
// Es el código original del portal; solo cambió el manejo de fechas de EXPEDICIÓN 2.
function extraerOperacion(XLSX, wb, archivo) {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const findSheet = (re) => { const n = wb.SheetNames.find((x) => re.test(norm(x))); if (!n) throw new Error('No encontré la hoja: ' + re.source); return wb.Sheets[n]; };
  const optSheet = (re) => { const n = wb.SheetNames.find((x) => re.test(norm(x))); return n ? wb.Sheets[n] : null; };
  const rng = (ws) => XLSX.utils.decode_range(ws['!ref'] || 'A1');
  const maxRow = (ws) => rng(ws).e.r + 1;
  const C = (ws, r, c) => { const x = ws[XLSX.utils.encode_cell({ r: r - 1, c: c - 1 })]; if (!x || x.t === 'e' || x.t === 'z') return null; return x.v; };
  const num = (v) => { if (v == null || typeof v === 'boolean') return null; if (typeof v === 'number') return v; const f = parseFloat(String(v).replace(/,/g, '').trim()); return Number.isFinite(f) && /^\s*-?[\d.,]+\s*$/.test(String(v)) ? f : null; };
  const txt = (v) => { if (v == null) return null; const s = String(v).replace(/ /g, ' ').trim(); return s || null; };
  const hour = (v) => {
    if (typeof v === 'number') { const frac = v - Math.floor(v); return Math.round(frac * 24) % 24; }
    if (typeof v === 'string') { const m = v.match(/^\s*(\d{1,2})/); if (m) return +m[1]; }
    return null;
  };
  const isTime = (v) => typeof v === 'number' || (typeof v === 'string' && /^\s*\d{1,2}:\d{2}/.test(v));
  const serialToDate = (v) => { const d = XLSX.SSF.parse_date_code(v); return d ? { y: d.y, m: d.m, d: d.d } : null; };
  const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const fechaTxt = (v) => { if (typeof v === 'number' && v > 1000) { const d = serialToDate(v); return iso(d.y, d.m, d.d); } return txt(v); };
  const hh = (h) => String(h).padStart(2, '0') + ':00';

  const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const ROLES = { 'pickers': 'Pickers', 'expedición': 'Expedición', 'montacarguistas': 'Montacarguistas', 'qa': 'QA', 'coach': 'Coach', 'coordinador': 'Coordinador', 'monitor': 'Monitor', 'supervisor': 'Supervisor', 'cantidad de certificadores': 'Certificadores' };
  const SHIFT = { Diurno: [6, 7, 8, 9, 10, 11, 12, 13], Mixto: [14, 15, 16, 17, 18, 19, 20, 21], Nocturno: [22, 23, 0, 1, 2, 3, 4, 5] };
  const avisos = [];

  // Formatos de entrega/recepción por turno
  const prod = [], hc = [], carga = [];
  for (const [turno, re] of [['Diurno', /^diurno nuevo$/], ['Mixto', /^mixto nuevo$/], ['Nocturno', /^nocturno nuevo$/]]) {
    const ws = optSheet(re); if (!ws) { avisos.push(`No se encontró la hoja ${turno.toUpperCase()} NUEVO`); continue; }
    const R = maxRow(ws);
    const starts = []; for (let r = 1; r <= R; r++) if (norm(C(ws, r, 1)) === 'formato de entrega / recepción de turno') starts.push(r);
    starts.slice(0, 7).forEach((r0, i) => {
      const r1 = i + 1 < starts.length ? starts[i + 1] : R + 1; const dia = DIAS[i];
      const info = { turno, dia, orden_dia: i + 1 }; let section = null;
      for (let r = r0; r < r1; r++) {
        const a = norm(C(ws, r, 1)); const vals = []; for (let c = 1; c <= 10; c++) vals.push(C(ws, r, c));
        const first = vals.slice(1, 4).find((v) => txt(v) != null) ?? null;
        if (a === 'fecha') info.fecha_registrada = fechaTxt(first);
        else if (a === 'supervisor entrega') info.supervisor_entrega = txt(first);
        else if (a === 'supervisor recibe') info.supervisor_recibe = txt(first);
        else if (a === 'head count') section = 'hc';
        else if (a === 'carga operativa') section = 'carga';
        else if (a === 'hora' && norm(C(ws, r, 3)) === 'meta') { section = 'prod'; continue; }
        else if (section === 'hc' && ROLES[a]) { const real = num(vals[2]), ideal = num(vals[3]); hc.push({ turno, dia, orden_dia: i + 1, rol: ROLES[a], real, ideal, faltante: real != null && ideal != null ? ideal - real : null }); }
        else if (section === 'carga' && ['tiendas', 'canales ocupados', 'canales libre', 'pasillos ocupados'].includes(a)) info[{ 'tiendas': 'tiendas', 'canales ocupados': 'canales_ocupados', 'canales libre': 'canales_libres', 'pasillos ocupados': 'pasillos_ocupados' }[a]] = num(vals[2]);
        else if (section === 'prod') {
          let h = hour(C(ws, r, 1)); const meta = num(vals[2]);
          if (h == null || !meta) continue;
          const so = SHIFT[turno]; const last = prod[prod.length - 1];
          if (!so.includes(h) && last && last.turno === turno && last.dia === dia && last.orden_hora < 7) h = so[last.orden_hora + 1];
          const real = num(vals[3]);
          prod.push({ turno, dia, orden_dia: i + 1, hora: hh(h), orden_hora: so.includes(h) ? so.indexOf(h) : 99, meta, real,
            variacion: real != null ? real - meta : null, cumplimiento: real != null ? Math.round(real / meta * 1e4) / 1e4 : null,
            motivo: txt(vals[4]), min_perdidos: num(vals[5]), bultos_perdidos: num(vals[6]), comentario: txt(vals[9]), reposiciones: num(vals[1]) });
        }
      }
      carga.push({ turno, dia, orden_dia: i + 1, fecha_registrada: info.fecha_registrada ?? null, supervisor_entrega: info.supervisor_entrega ?? null, supervisor_recibe: info.supervisor_recibe ?? null,
        tiendas: info.tiendas ?? null, canales_ocupados: info.canales_ocupados ?? null, canales_libres: info.canales_libres ?? null, pasillos_ocupados: info.pasillos_ocupados ?? null });
    });
  }

  // Entrega de turno diaria
  const entrega = []; {
    const ws = optSheet(/^entrega de turno$/);
    if (ws) {
      let cur = null; const frac = (s) => { const m = String(s ?? '').replace(/ /g, '').match(/^\s*(\d+)\s*\/\s*(\d+)/); return m ? [+m[1], +m[2]] : [null, null]; };
      for (let r = 5; r <= maxRow(ws); r++) {
        const b = C(ws, r, 2);
        if (typeof b === 'number' && b > 1000) { const d = serialToDate(b); cur = iso(d.y, d.d, d.m); } // Excel invirtió día y mes
        else if (txt(b)) { const m = txt(b).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) cur = iso(+m[3], +m[2], +m[1]); }
        const t = txt(C(ws, r, 3)); const v = []; for (let c = 4; c <= 15; c++) v.push(C(ws, r, c));
        if (num(v[0]) == null && num(v[2]) == null) continue;
        const [pe, pt] = frac(v[7]), [me, mt] = frac(v[8]), [he, ht] = frac(v[9]), [ro, rt] = frac(v[10]);
        entrega.push({ fecha: cur, turno: t && t.toLowerCase().startsWith('noc') ? 'Nocturno' : t, canales_libres: num(v[0]), tiendas_piso: num(v[1]), bultos_pendientes: num(v[2]), avance: num(v[3]), bultos_reales: num(v[4]), rollos_averias: num(v[5]), orden_pasillos: num(v[6]),
          pallets_operables: pe, pallets_total: pt, montacargas_operables: me, montacargas_total: mt, handheld_operables: he, handheld_total: ht, rutas_a_tiempo: ro, rutas_total: rt, supervisor: txt(v[11]) });
      }
    } else avisos.push('No se encontró la hoja ENTREGA DE TURNO');
  }

  // Ocupación del piso
  const canales = []; let piso_fecha = null; {
    const ws = optSheet(/^ocupación actual$/);
    if (ws) {
      piso_fecha = fechaTxt(C(ws, 3, 3));
      for (let r = 11; r <= maxRow(ws); r++) {
        const c = num(C(ws, r, 1)); if (c == null) continue;
        const cap = num(C(ws, r, 4)), b = num(C(ws, r, 5)) || 0;
        canales.push({ canal: Math.round(c), posicion: canales.length + 1, tienda: txt(C(ws, r, 3)) || 'Disponible', capacidad: cap, bultos: b, ocupacion: cap ? Math.round(b / cap * 1e4) / 1e4 : 0, estado: txt(C(ws, r, 7)) });
      }
    } else avisos.push('No se encontró la hoja Ocupación Actual');
  }

  // Control horario de expedición y picking: cada hoja es un día (filas de 00:00 a 23:00)
  const horaria = [], exp_turno = [];
  const dayseries = (ws, dia, fecha, proceso) => {
    let start = null; for (let r = 7; r < 15; r++) if (norm(C(ws, r, 1)) === 'hora') start = r + 1;
    if (start == null) return;
    if (txt(C(ws, start, 2)) && hour(C(ws, start, 1)) == null) start += 1;
    for (let k = 0; k < 24; k++) { const r = start + k; horaria.push({ dia, fecha, proceso, hora: hh(k), bultos: num(C(ws, r, 2)), observacion: txt(C(ws, r, 5)) }); }
  };
  const label = (n) => {
    const m = norm(n).match(/(\d{2})(\d{2})(\d{2})/);
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    if (m) return { key: m[0], dia: `${+m[1]} ${meses[+m[2] - 1] || m[2]} 20${m[3]}`, fecha: `20${m[3]}-${m[2]}-${m[1]}` };
    return null;
  };
  const expSheets = wb.SheetNames.filter((n) => /expedici[oó]n|control horario/.test(norm(n)) && !/supervisores|^expedici[oó]n 2$/.test(norm(n)));
  const pickSheets = wb.SheetNames.filter((n) => /picking/.test(norm(n)));
  for (const n of expSheets) {
    const ws = wb.Sheets[n]; const L = label(n); let dia, fecha, key;
    if (L) ({ dia, fecha, key } = L);
    else if (/control horario/.test(norm(n))) { dia = 'Control Horario (plantilla)'; fecha = null; key = 'plantilla'; }
    else { const f = C(ws, 3, 2); fecha = typeof f === 'number' && f > 1000 ? fechaTxt(f) : null; dia = 'Hoja actual' + (fecha ? ` (${fecha.split('-').reverse().join('/')})` : ''); key = 'actual'; }
    dayseries(ws, dia, fecha, 'Expedición');
    const pk = pickSheets.find((p) => { const P = label(p); return key === 'actual' ? !P && /^picking$/.test(norm(p)) : P && P.key === key; });
    if (pk) dayseries(wb.Sheets[pk], dia, fecha, 'Picking');
    for (let r = 9; r <= 12; r++) {
      let t = txt(C(ws, r, 16)); if (!t) continue;
      t = ({ 'NOCTURNO AM': 'Nocturno AM (00–06)', 'DIURNO': 'Diurno', 'MIXTO': 'Mixto', 'NOCTURNO': 'Nocturno PM (22–24)' })[t.replace(/\s+/g, ' ').toUpperCase()] || t;
      for (const [proc, cm, cr] of [['Expedición', 17, 18], ['Picking', 22, 23]]) { const meta = num(C(ws, r, cm)), res = num(C(ws, r, cr)); if (meta && res != null) exp_turno.push({ dia, proceso: proc, turno: t, meta, resultado: res }); }
    }
  }

  // Head count planificado
  const hc_plan = []; {
    const ws = optSheet(/^head count$/);
    if (ws) for (let r0 = 1; r0 <= maxRow(ws); r0++) {
      const t = norm(C(ws, r0, 2)).match(/^turno (diurno|mixto|nocturno)$/); if (!t) continue;
      const turno = t[1][0].toUpperCase() + t[1].slice(1);
      for (let r = r0 + 1; r <= r0 + 16; r++) {
        const rol = txt(C(ws, r, 2)); if (!rol) continue; if (/^total/i.test(rol)) break;
        hc_plan.push({ turno, puesto: rol.replace('Coordiandor', 'Coordinador').replace('Revsion', 'Revisión').replace('Pre-certicadores', 'Pre-certificadores').replace('Couch', 'Coach').replace('_(PK)', '(PK)'), ransa: num(C(ws, r, 3)) || 0, terceros: num(C(ws, r, 4)) || 0 });
      }
    }
  }

  // Análisis meta 38K y bitácora
  const analisis38 = [], escenarios38 = [], ajustes38 = [], bitacora = []; {
    const ws = optSheet(/^analisis meta/);
    if (ws) {
      for (let r = 24; r <= 45; r++) {
        const h = C(ws, r, 2); if (!isTime(h) || norm(C(ws, r, 2)) === 'total') continue;
        const tipo = norm(C(ws, r, 3)); if (!tipo) continue;
        analisis38.push({ hora: hh(hour(h)), tipo: tipo === 'real' ? 'Real' : 'Proyección', bultos: num(C(ws, r, 4)), ritmo_referencia: Math.round(num(C(ws, r, 5)) || 0), diferencia: num(C(ws, r, 6)), afectacion: txt(C(ws, r, 8)), explicacion: txt(C(ws, r, 10)), acumulado: num(C(ws, r, 15)), meta_lineal: Math.round(num(C(ws, r, 16)) || 0) });
      }
      for (let r = 40; r <= maxRow(ws); r++) {
        if (norm(C(ws, r, 2)) === 'escenario') for (let k = r + 1; k <= r + 5; k++) { const e = txt(C(ws, k, 2)); if (!e) break; escenarios38.push({ escenario: e, cierre: Math.round(num(C(ws, k, 4)) || 0), vs_meta: Math.round(num(C(ws, k, 5)) || 0), llega: txt(C(ws, k, 6)) }); }
        if (norm(C(ws, r, 2)) === '#') for (let k = r + 1; k <= r + 10; k++) { const n = num(C(ws, k, 2)); if (n == null) break; ajustes38.push({ n, ajuste: txt(C(ws, k, 3)), hora: txt(C(ws, k, 4)), corrige: txt(C(ws, k, 5)), impacto: num(C(ws, k, 6)) }); }
      }
    }
    const wb2 = optSheet(/^bitacora$/);
    if (wb2) { let t = null; for (let r = 7; r <= 31; r++) { const tt = txt(C(wb2, r, 2)); if (tt) t = tt.toLowerCase().replace('turno', '').trim().replace(/^./, (c) => c.toUpperCase()); const est = txt(C(wb2, r, 4)), com = txt(C(wb2, r, 5)); if (est || com) bitacora.push({ turno: t, hora: hh(hour(C(wb2, r, 3))), estado: (est || '').toUpperCase(), comentario: com }); } }
  }

  // Reposiciones
  const reposiciones = []; let repos_limite = 100; {
    const ws = optSheet(/^control (de |hora a hora de )?repos(iciones)?$/);
    if (ws) {
      let h0 = null;
      for (let r = 1; r <= Math.min(maxRow(ws), 15); r++) { if (norm(C(ws, r, 1)) === 'hora' && /reposicion/.test(norm(C(ws, r, 2)))) h0 = r; for (let c = 1; c <= 13; c++) if (/cr[ií]tico arriba/.test(norm(C(ws, r, c)))) { const v = num(C(ws, r, c + 1)); if (v) repos_limite = v; } }
      if (h0) for (let r = h0 + 1; r <= h0 + 24; r++) { const h = hour(C(ws, r, 1)); if (h == null) continue; reposiciones.push({ hora: hh(h), reposiciones: num(C(ws, r, 2)), estado: txt(C(ws, r, 3)), accion: txt(C(ws, r, 4)) }); }
    } else avisos.push('No se encontró la hoja CONTROL REPOS');
  }

  // Productividad de picking: un bloque por día (título del día, fila USUARIO con las horas y una fila por picker)
  const picking = [], montas = [];
  for (const n of wb.SheetNames) {
    const mm = norm(n).match(/^productividad (?:de )?(picking|montas)(?: (diurno|mixto|nocturno))?$/); if (!mm) continue;
    const turno = mm[2] ? mm[2][0].toUpperCase() + mm[2].slice(1) : 'Diurno', dest = mm[1] === 'montas' ? montas : picking;
    const ws = wb.Sheets[n], R = maxRow(ws), CC = rng(ws).e.c + 1;
    let dia = null, cols = null, colU = null;
    for (let r = 1; r <= R; r++) {
      let dHit = null; for (let c = 1; c <= Math.min(CC, 4); c++) { const v = norm(C(ws, r, c)); const d = DIAS.find((x) => norm(x) === v); if (d) { dHit = d; break; } }
      if (dHit) { dia = dHit; cols = null; continue; }
      let uHit = null; for (let c = 1; c <= Math.min(CC, 4); c++) if (/^usuario|^picker|^nombre/.test(norm(C(ws, r, c)))) { uHit = c; break; }
      if (uHit) { colU = uHit; cols = []; for (let c = uHit + 1; c <= CC; c++) { const v = C(ws, r, c); if (isTime(v)) cols.push([c, hh(hour(v))]); else if (/total/.test(norm(v))) break; } continue; }
      if (!dia || !cols) continue;
      const u = txt(C(ws, r, colU)); if (!u || /^total/i.test(u)) continue;
      const horas = {}; let alguna = false;
      for (const [c, h] of cols) { const v = num(C(ws, r, c)); if (v != null) { horas[h] = v; alguna = true; } }
      if (alguna) dest.push({ turno, dia, orden_dia: DIAS.indexOf(dia) + 1, usuario: u, horas, orden_horas: cols.map((x) => x[1]) });
    }
  }

  // Productividad de expedición por hora: hoja EXPEDICIÓN 2 (una fila por pareja o expedicionario, columnas de hora; es el día en curso)
  const exp_hora = [];
  { const ws = optSheet(/^expedici[oó]n 2$/);
    if (ws) {
      const R = maxRow(ws), CC = rng(ws).e.c + 1;
      let hdr = null;
      for (let r = 1; r <= Math.min(R, 20) && !hdr; r++) for (let c = 1; c <= Math.min(CC, 6); c++) if (norm(C(ws, r, c)) === 'horas') { hdr = { r, c }; break; }
      if (hdr) {
        let cF = null, cT = null; for (let c = 1; c < hdr.c; c++) { const h = norm(C(ws, hdr.r, c)); if (h === 'fecha') cF = c; else if (h === 'turno') cT = c; }
        const cols = [], vistos = {};
        for (let c = hdr.c + 1; c <= CC; c++) { const v = C(ws, hdr.r, c); if (!isTime(v)) continue; let h = hh(hour(v)); vistos[h] = (vistos[h] || 0) + 1; if (vistos[h] > 1) h += ' (fin)'; cols.push([c, h]); }
        const turnoDe = (h) => { const n = +h.slice(0, 2); return n >= 6 && n < 14 ? 'Diurno' : n >= 14 && n < 22 ? 'Mixto' : 'Nocturno'; };
        const fechaDe = (v) => {
          if (typeof v === 'number' && v > 1000) return fechaTxt(v);
          const m = typeof v === 'string' && v.trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
          if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return iso(y, +m[2], +m[1]); }
          const t = typeof v === 'string' && v.trim().match(/^(\d{4})-(\d{2})-(\d{2})/); return t ? t[0] : null;
        };
        for (let r = hdr.r + 1; r <= R; r++) {
          const u = txt(C(ws, r, hdr.c)); if (!u) continue; if (/^total/i.test(u)) break;
          const horas = {}; for (const [c, h] of cols) { const v = num(C(ws, r, c)); if (v != null) horas[h] = v; }
          const hs = Object.keys(horas); if (!hs.length) continue;
          let turno = null; const tt = cT ? norm(C(ws, r, cT)) : '';
          if (/diurn/.test(tt)) turno = 'Diurno'; else if (/mixt/.test(tt)) turno = 'Mixto'; else if (/noct/.test(tt)) turno = 'Nocturno';
          if (!turno) { const cnt = {}; for (const h of hs) cnt[turnoDe(h)] = (cnt[turnoDe(h)] || 0) + 1; turno = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0]; }
          const celda = cF ? C(ws, r, cF) : null, fecha = fechaDe(celda);
          // _num: la fecha venía como fecha de Excel (puede traer día y mes invertidos). Se corrige en fechas.js
          exp_hora.push({ fecha, _num: typeof celda === 'number', _turno: !!tt, turno, usuario: u.replace(/\s*\/\s*/g, ' / '), personas: Math.max(1, u.split('/').filter((x) => x.trim()).length), horas, orden_horas: cols.map((x) => x[1]) });
        }
      } else avisos.push('No encontré la fila HORAS en EXPEDICIÓN 2');
    }
  }

  if (!prod.length) throw new Error('El archivo no tiene datos de productividad por turno (hojas DIURNO / MIXTO / NOCTURNO NUEVO). ¿Es el Excel de control horario?');
  return { archivo, repos_limite, prod_turno: prod, headcount_turno: hc, carga_turno: carga, entrega_turno: entrega, canales, piso_fecha, horaria, exp_turno, hc_plan, analisis38, escenarios38, ajustes38, bitacora, reposiciones, picking, exp_hora, montas, avisos };
}

module.exports = { extraerOperacion };
