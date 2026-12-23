// Pantallas del portal: pestañas, gráficas y tablas.
(() => {
  const SECCIONES = ['prod_turno', 'headcount_turno', 'carga_turno', 'canales', 'hc_plan', 'reposiciones', 'picking', 'exp_hora', 'montas'];
  const P_ = window.PARAMETROS, { calc, unirParejas } = window;
  const META_MT = P_.metaMontacargas; // movimientos por montacarguista por hora (meta mínima)
  const UNI_MT = 'movimientos';
  const META_EX = P_.metaExpedicion; // bultos por expedicionario por hora
  // día del tablero: hasta la hora de cierre cuenta como el día anterior
  const fechaOp = (t = Date.now()) => { const d = new Date(t - P_.horaCierre * 3600e3); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const diasIdx = {}, diaDocs = {}; let vista = null, vistaMeta = null, vistaPend = 0;
  const expDocs = {}; // expedición guardada por día: { 'AAAA-MM-DD': { rows } }
  let expVista = {}; // lo mismo, para el día guardado que se está viendo
  const TURNOS = ['Diurno', 'Mixto', 'Nocturno'];
  const META_PK = P_.metaPicking; // bultos por picker por hora
  const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const TC = { Diurno: 'var(--t-diurno)', Mixto: 'var(--t-mixto)', Nocturno: 'var(--t-nocturno)' };
  const fmt = d3.format(','), pct = d3.format('.0%'), pct1 = d3.format('.1%');
  const st = (c) => c == null ? 'empty' : c >= P_.turnoVerde ? 'ok' : c >= P_.turnoAmarillo ? 'warn' : 'bad';
  const SC = { ok: 'var(--ok)', warn: 'var(--warn)', bad: 'var(--bad)', empty: 'var(--empty)', tot: 'var(--navy-2)' };
  const LBL = { ok: 'En meta', warn: 'Cerca', bad: 'Bajo meta' };
  const motion = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (id) => document.getElementById(id);

  let exDiaVista = null; let loaded = false, data = null, meta = null, historial = [], activeTab = 'resumen', turnoSel = 'Diurno', hcSel = 'Diurno', pkSel = 'Diurno', pkDia = null, mtSel = 'Diurno', mtDia = null, exSel = 'Diurno', exDia = null, animateNext = true;
  const datosDocs = {};

  // ---------- utilidades de UI ----------
  const tip = $('tip');
  function showTip(ev, lines) {
    tip.replaceChildren(...lines.map(([k, v], i) => { const d = document.createElement('div'); if (i === 0) { const b = document.createElement('b'); b.textContent = k; d.append(b); } else { const s = document.createElement('span'); s.textContent = k + ': '; d.append(s, document.createTextNode(v)); } return d; }));
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = ev.clientX + 14, y = ev.clientY - h - 12;
    if (x + w > window.innerWidth - 8) x = ev.clientX - w - 14;
    if (y < 8) y = ev.clientY + 16;
    tip.style.left = Math.max(8, x) + 'px'; tip.style.top = y + 'px';
  }
  const hideTip = () => { tip.hidden = true; };
  let toastT;
  function toast(msg, err) { const t = $('toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, err ? 9000 : 5000); }
  function countUp(el, to, f) {
    const from = +el.dataset.val || 0; el.dataset.val = to;
    if (!motion() || to == null) { el.textContent = to == null ? '—' : f(to); return; }
    const t0 = performance.now(), dur = 900;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = f(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function chip(s, text) { const c = document.createElement('span'); c.className = 'chip ' + s; c.textContent = (s === 'ok' ? '✓ ' : s === 'bad' ? '▼ ' : '● ') + text; return c; }
  function emptyMsg(el, msg) { el.replaceChildren(); const p = document.createElement('p'); p.className = 'empty'; p.textContent = msg || 'Sin datos en el archivo.'; el.append(p); }
  function td(tr, v, cls) { const c = document.createElement('td'); if (v instanceof Node) c.append(v); else c.textContent = v ?? '—'; if (cls) c.className = cls; tr.append(c); return c; }
  const nf = (v) => v == null ? '—' : fmt(Math.round(v * 10) / 10);

  // ---------- gráficos ----------
  function axisLeft(svg, y, W, m, f) {
    const g = svg.append('g').call(d3.axisLeft(y).ticks(4).tickFormat(f || d3.format('~s')));
    const lw = d3.max(g.selectAll('text').nodes(), (n) => n.getComputedTextLength()) || 20;
    m.l = lw + 12; g.attr('transform', `translate(${m.l},0)`); g.select('.domain').remove();
    g.selectAll('.tick line').attr('x2', W - m.l - m.r);
    return g;
  }
  function bars(el, rows, o = {}) {
    el.replaceChildren();
    if (!rows.length) return emptyMsg(el);
    const W = el.clientWidth || 600, H = o.height || 230, m = { t: 20, r: 8, b: o.rotate ? 62 : 26, l: 8 };
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', o.aria || '');
    const maxV = d3.max(rows, (r) => Math.max(r.value || 0, r.ref || 0, o.refLine || 0)) || 1;
    const y = d3.scaleLinear().domain([0, maxV * 1.1]).nice().range([H - m.b, m.t]);
    axisLeft(svg, y, W, m, o.yFmt);
    const x = d3.scaleBand().domain(rows.map((r) => r.key)).range([m.l, W - m.r]).padding(0.26);
    const xa = svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickSizeOuter(0).tickFormat((k) => rows.find((r) => r.key === k).label));
    xa.select('.domain').style('stroke', 'var(--line)');
    if (o.rotate) xa.selectAll('text').attr('transform', 'rotate(-35)').style('text-anchor', 'end').attr('dx', '-.4em').attr('dy', '.6em');
    else { const mw = d3.max(xa.selectAll('text').nodes(), (n) => n.getComputedTextLength()) || 0; const ev = Math.ceil((mw + 6) / x.step()); if (ev > 1) xa.selectAll('.tick').each(function (d, i) { if (i % ev) d3.select(this).select('text').attr('display', 'none'); }); }
    const bw = x.bandwidth(), rr = Math.min(5, bw / 2);
    const path = (r, v) => { const x0 = x(r.key), y0 = y(v || 0), y1 = y(0), k = Math.min(rr, Math.max(0, y1 - y0)); return `M${x0},${y1}V${y0 + k}Q${x0},${y0} ${x0 + k},${y0}H${x0 + bw - k}Q${x0 + bw},${y0} ${x0 + bw},${y0 + k}V${y1}Z`; };
    const anim = animateNext && motion();
    const p = svg.append('g').selectAll('path').data(rows).join('path').style('fill', (r) => r.color || 'var(--navy-2)').attr('d', (r) => path(r, anim ? 0 : r.value));
    if (anim) p.transition().duration(700).delay((r, i) => i * 35).ease(d3.easeCubicOut).attr('d', (r) => path(r, r.value));
    if (rows.some((r) => r.ref != null)) svg.append('g').selectAll('line').data(rows.filter((r) => r.ref != null)).join('line').attr('x1', (r) => x(r.key) - 3).attr('x2', (r) => x(r.key) + bw + 3).attr('y1', (r) => y(r.ref)).attr('y2', (r) => y(r.ref)).style('stroke', 'var(--fg)').attr('stroke-width', 2.5).attr('stroke-linecap', 'round');
    if (o.refLine != null) { svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(o.refLine)).attr('y2', y(o.refLine)).style('stroke', 'var(--fg)').style('opacity', .55).attr('stroke-dasharray', '5 4').attr('stroke-width', 1.5); if (o.refLabel) svg.append('text').attr('class', 'lbl').attr('x', W - m.r).attr('y', y(o.refLine) - 5).attr('text-anchor', 'end').text(o.refLabel); }
    if (o.labels && bw > 24) { const t = svg.append('g').selectAll('text').data(rows.filter((r) => r.value != null)).join('text').attr('class', 'val').attr('x', (r) => x(r.key) + bw / 2).attr('y', (r) => y(Math.max(r.value, r.ref || 0)) - 6).attr('text-anchor', 'middle').text((r) => o.labels(r)); if (anim) t.style('opacity', 0).transition().delay(500).duration(300).style('opacity', 1); }
    svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', (r) => x(r.key) - x.step() * x.paddingInner() / 2).attr('width', x.step()).attr('y', m.t).attr('height', H - m.t - m.b).style('fill', 'transparent')
      .on('pointermove', (ev, r) => showTip(ev, r.tip)).on('pointerleave', hideTip);
  }
  function hbars(el, rows, o = {}) {
    el.replaceChildren(); if (!rows.length) return emptyMsg(el);
    const W = el.clientWidth || 500, rh = 26, m = { t: 4, r: 46, b: 4, l: 8 }, H = rows.length * rh + m.t + m.b;
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', o.aria || '');
    const lab = svg.append('g').selectAll('text').data(rows).join('text').attr('class', 'lbl').attr('y', (r, i) => m.t + i * rh + rh / 2 + 4).text((r) => r.label);
    m.l = (d3.max(lab.nodes(), (n) => n.getComputedTextLength()) || 40) + 10;
    lab.attr('x', m.l - 8).attr('text-anchor', 'end');
    const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.value) || 1]).range([m.l, W - m.r]);
    const anim = animateNext && motion();
    const b = svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', m.l).attr('y', (r, i) => m.t + i * rh + 4).attr('height', rh - 8).attr('rx', 4).style('fill', (r) => r.color).attr('width', (r) => anim ? 0 : Math.max(0, x(Math.max(0, r.value)) - m.l));
    if (anim) b.transition().duration(700).delay((r, i) => i * 40).ease(d3.easeCubicOut).attr('width', (r) => Math.max(0, x(Math.max(0, r.value)) - m.l));
    svg.append('g').selectAll('text').data(rows).join('text').attr('class', 'val').attr('x', (r) => x(Math.max(0, r.value)) + 6).attr('y', (r, i) => m.t + i * rh + rh / 2 + 4).text((r) => r.text);
    svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', 0).attr('width', W).attr('y', (r, i) => m.t + i * rh).attr('height', rh).style('fill', 'transparent').on('pointermove', (ev, r) => showTip(ev, r.tip)).on('pointerleave', hideTip);
  }
  function lines(el, xs, series, o = {}) {
    el.replaceChildren();
    if (!xs.length || !series.some((s) => s.points.some((p) => p.y != null))) return emptyMsg(el, o.empty);
    const W = el.clientWidth || 600, H = o.height || 230, m = { t: 14, r: 14, b: 26, l: 8 };
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', o.aria || '');
    const all = series.flatMap((s) => s.points.map((p) => p.y)).filter((v) => v != null);
    const lo = o.yMin != null ? Math.min(o.yMin, d3.min(all)) : 0;
    const y = d3.scaleLinear().domain([lo, d3.max(all) * 1.06 || 1]).nice().range([H - m.b, m.t]);
    axisLeft(svg, y, W, m, o.yFmt);
    const x = d3.scalePoint().domain(xs).range([m.l + 8, W - m.r - 8]);
    const xa = svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickSizeOuter(0)); xa.select('.domain').style('stroke', 'var(--line)');
    const mw = d3.max(xa.selectAll('text').nodes(), (n) => n.getComputedTextLength()) || 0; const ev = Math.max(1, Math.ceil((mw + 8) / (x.step() || 1)));
    xa.selectAll('.tick').each(function (d, i) { if (i % ev) d3.select(this).select('text').attr('display', 'none'); });
    const anim = animateNext && motion();
    const line = d3.line().defined((p) => p.y != null).x((p) => x(p.x)).y((p) => y(p.y));
    for (const s of series) {
      if (s.area) svg.append('path').datum(s.points).attr('d', d3.area().defined((p) => p.y != null).x((p) => x(p.x)).y0(y(lo)).y1((p) => y(p.y))).style('fill', s.color).style('opacity', .1);
      const p = svg.append('path').datum(s.points).attr('d', line).style('fill', 'none').style('stroke', s.color).attr('stroke-width', s.w || 2.5).attr('stroke-linejoin', 'round');
      if (s.dash) p.attr('stroke-dasharray', s.dash);
      else if (anim) { const L = p.node().getTotalLength(); p.attr('stroke-dasharray', `${L} ${L}`).attr('stroke-dashoffset', L).transition().duration(1000).ease(d3.easeCubicOut).attr('stroke-dashoffset', 0).on('end', function () { d3.select(this).attr('stroke-dasharray', null); }); }
      if (!s.noDots) { const pts = s.points.filter((q) => q.y != null); const c = svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', (q) => x(q.x)).attr('cy', (q) => y(q.y)).attr('r', (q, i) => i === pts.length - 1 ? 5 : 3.5).style('fill', s.color).style('stroke', 'var(--panel)').attr('stroke-width', 2); if (anim) c.style('opacity', 0).transition().delay((q, i) => 200 + i * 40).style('opacity', 1); }
    }
    const guide = svg.append('line').attr('y1', m.t).attr('y2', H - m.b).style('stroke', 'var(--muted)').style('opacity', .5).attr('display', 'none');
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).style('fill', 'transparent')
      .on('pointermove', (e) => { const [px] = d3.pointer(e); const i = Math.max(0, Math.min(xs.length - 1, Math.round((px - x.range()[0]) / (x.step() || 1)))); const k = xs[i]; guide.attr('x1', x(k)).attr('x2', x(k)).attr('display', null); showTip(e, [[k], ...series.map((s) => { const p = s.points.find((q) => q.x === k); return [s.name, p && p.y != null ? (o.tipFmt || fmt)(p.y) : 'sin dato']; })]); })
      .on('pointerleave', () => { hideTip(); guide.attr('display', 'none'); });
  }
  function heat(el, cells, rowsK, colsK, o = {}) {
    el.replaceChildren();
    if (!cells.length) return emptyMsg(el);
    const W = el.clientWidth || 600, ch = o.cellH || 38, lab = o.labW || 78, H = ch * rowsK.length + 24;
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', o.aria || '');
    const x = d3.scaleBand().domain(colsK).range([lab, W]).padding(0.07), y = d3.scaleBand().domain(rowsK).range([22, H]).padding(0.09);
    svg.append('g').selectAll('text').data(colsK).join('text').attr('class', 'lbl').attr('x', (k) => x(k) + x.bandwidth() / 2).attr('y', 13).attr('text-anchor', 'middle').text((k) => x.bandwidth() < 50 ? (/^\d/.test(k) ? k.slice(0, 2) : k.slice(0, 3)) : k);
    svg.append('g').selectAll('text').data(rowsK).join('text').attr('class', 'lbl').style('font-weight', 600).attr('x', 0).attr('y', (k) => y(k) + y.bandwidth() / 2 + 4).text((k) => k);
    const anim = animateNext && motion();
    const g = svg.append('g').selectAll('g').data(cells).join('g').attr('transform', (c) => `translate(${x(c.col)},${y(c.row)})`);
    const rect = g.append('rect').attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 6).style('fill', (c) => SC[(o.state || st)(c.v)]).style('fill-opacity', (c) => c.v == null ? 0.35 : 0.85);
    g.filter((c) => (c.txt ?? c.v) != null && x.bandwidth() > (c.txtS != null ? 20 : 32)).append('text').attr('x', x.bandwidth() / 2).attr('y', y.bandwidth() / 2 + 4).attr('text-anchor', 'middle').style('fill', '#fff').style('font-size', '12px').style('font-weight', 700).style('font-variant-numeric', 'tabular-nums').text((c) => (x.bandwidth() < 70 && c.txtS != null ? c.txtS : c.txt) ?? pct(c.v));
    if (anim) g.style('opacity', 0).transition().duration(350).delay((c) => (colsK.indexOf(c.col) + rowsK.indexOf(c.row)) * 30).style('opacity', 1);
    g.on('pointermove', (ev, c) => showTip(ev, c.tip)).on('pointerleave', hideTip);
    rect.style('cursor', 'default');
  }

  // ---------- render ----------
  let C = null;
  function setKpi(id, value, ratio, color, f, detailNodes) {
    const el = $(id); const v = el.querySelector('.v'), d = el.querySelector('.d'), fg = el.querySelector('.fg');
    countUp(v, value, f);
    const L = 2 * Math.PI * 24; fg.style.strokeDasharray = L; fg.style.stroke = color;
    fg.style.strokeDashoffset = L * (1 - Math.max(0, Math.min(1, ratio ?? 0)));
    d.replaceChildren(...detailNodes);
  }
  function renderHeader() {
    const has = !!data;
    $('onboard').hidden = has || !loaded;
    for (const s of document.querySelectorAll('[data-panel]')) s.style.display = has ? '' : 'none';
    $('notas').hidden = !has;
    if (!has) return;
    for (const t of C.cumplTurno) {
      const s = st(t.c);
      setKpi('kpi-' + t.turno.toLowerCase(), t.c, t.c, t.c == null ? 'rgba(255,255,255,.3)' : { ok: '#3CC47C', warn: '#F2B53A', bad: '#F06A5F' }[s], pct1,
        t.c == null ? [document.createTextNode('Sin datos')] : [chip(s, LBL[s]), document.createTextNode(` ${fmt(t.real)} / ${fmt(t.meta)}`)]);
    }
    const h = C.hcRes; const hs = h.cobertura == null ? 'empty' : h.cobertura >= 0.95 ? 'ok' : h.cobertura >= 0.85 ? 'warn' : 'bad';
    setKpi('kpi-hc', h.cobertura, h.cobertura, '#3FA9F5', pct, h.faltan == null ? [document.createTextNode('Sin días completos')] : [chip(hs, `Faltan ${h.faltan.toFixed(1)}`), document.createTextNode(` por turno`)]);
    const p = C.piso; const ps = p.ocup == null ? 'empty' : p.ocup >= 0.9 ? 'bad' : p.ocup >= 0.75 ? 'warn' : 'ok';
    setKpi('kpi-piso', p.ocup, p.ocup, { ok: '#3CC47C', warn: '#F2B53A', bad: '#F06A5F', empty: 'rgba(255,255,255,.3)' }[ps], pct, p.ocup == null ? [document.createTextNode('Sin datos')] : [chip(ps, { ok: 'Normal', warn: 'Alto', bad: 'Saturado' }[ps]), document.createTextNode(` ${p.sobre} canales sobre cap.`)]);
    const R0 = C.repos; const rs = !R0.horas ? 'empty' : R0.criticas ? 'bad' : R0.max && R0.max.reposiciones > R0.lim / 2 ? 'warn' : 'ok';
    setKpi('kpi-repos', R0.horas ? R0.criticas : null, R0.max ? Math.min(1, R0.max.reposiciones / (R0.lim * 2)) : 0, { ok: '#3CC47C', warn: '#F2B53A', bad: '#F06A5F', empty: 'rgba(255,255,255,.3)' }[rs], (v) => fmt(Math.round(v)),
      !R0.horas ? [document.createTextNode('Sin capturas hoy')] : [chip(rs, rs === 'bad' ? 'Crítico' : rs === 'warn' ? 'Atención' : 'Normal'), document.createTextNode(` máx. ${fmt(R0.max.reposiciones)} a las ${R0.max.hora}`)]);
    const ok = C.cumplTurno.filter((t) => t.c != null).sort((a, b) => b.c - a.c);
    const lede = $('lede'); lede.replaceChildren();
    const B = (t) => { const b = document.createElement('b'); b.textContent = t; return b; };
    if (ok.length) lede.append('Mejor turno: ', B(`${ok[0].turno} (${pct(ok[0].c)})`), '. El más bajo: ', B(`${ok[ok.length - 1].turno} (${pct(ok[ok.length - 1].c)})`), `. ${C.perd.bajo80} de ${C.perd.horas} horas quedaron por debajo del ${Math.round(P_.turnoAmarillo * 100)}%`, p.ocup != null ? ' y el piso está al ' : '.', ...(p.ocup != null ? [B(pct(p.ocup)), ' de su capacidad.'] : []));
    if (vista && vistaMeta) {
      const when = vistaMeta.at ? new Date(vistaMeta.at) : null;
      $('upd').textContent = `Día guardado ${fLarga(vista)} · última lectura ${when ? when.toLocaleString('es-GT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}`;
      const av = $('avisos-li'); av.hidden = true;
    } else if (meta) {
      const when = meta.at ? new Date(meta.at) : null;
      $('upd').textContent = `Actualizado ${when ? when.toLocaleString('es-GT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}${meta.archivo ? ' · ' + meta.archivo : ''}`;
      const av = $('avisos-li'); av.hidden = !(meta.avisos && meta.avisos.length); av.textContent = (meta.avisos || []).join('. ');
    }
  }

  const R = {
    resumen() {
      heat($('ch-heat-semana'), C.cumplDia.map((r) => ({ row: r.turno, col: r.dia, v: r.c, tip: [[`${r.turno} · ${r.dia}`], ['Cumplimiento', r.c == null ? 'sin registro' : pct1(r.c)], ['Real', r.real == null ? '—' : fmt(r.real)], ['Meta', r.meta == null ? '—' : fmt(r.meta)], ['Horas capturadas', `${r.horas} de 8`]] })), TURNOS, DIAS, { aria: 'Cumplimiento por turno y día' });
      const deb = [...C.cumplHora].sort((a, b) => a.c - b.c).slice(0, 8);
      hbars($('ch-debiles'), deb.map((r) => ({ label: `${r.turno} ${r.hora}`, value: r.c, text: pct(r.c), color: SC[st(r.c)], tip: [[`${r.turno} · ${r.hora}`], ['Cumplimiento', pct1(r.c)], ['Real', fmt(r.real)], ['Meta', fmt(r.meta)], ['Días', r.dias]] })), { aria: 'Horas con menor cumplimiento' });
      const hs = [...historial].sort((a, b) => a.at < b.at ? -1 : 1).slice(-20);
      const xs = hs.map((h) => new Date(h.at).toLocaleString('es-GT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }));
      lines($('ch-evol'), xs, TURNOS.map((t) => ({ name: t, color: TC[t], points: hs.map((h, i) => ({ x: xs[i], y: h[t.toLowerCase()] ?? null })) })), { aria: 'Cumplimiento por turno en cada carga', yFmt: d3.format('.0%'), tipFmt: pct1, yMin: 0.5, empty: 'Aparece cuando se sube el Excel. Cada carga suma un punto.' });
      const fm = $('foto-minis'); fm.replaceChildren(); const P = C.piso, Rp = C.repos;
      fm.append(mini('Canales libres', P.libres, 'var(--ok)', `de ${P.canales} canales`), mini('Canales sobre capacidad', P.sobre, 'var(--bad)', 'Más bultos que su máximo'), mini('Bultos en piso', fmt(P.bultos), 'var(--navy-2)', P.ocup == null ? '' : `${pct(P.ocup)} de la capacidad`),
        mini('Horas críticas de repos', Rp.horas ? Rp.criticas : '—', 'var(--warn)', Rp.max ? `Pico: ${fmt(Rp.max.reposiciones)} a las ${Rp.max.hora}` : 'Sin capturas'), mini('Personal vs ideal', C.hcRes.cobertura == null ? '—' : pct(C.hcRes.cobertura), 'var(--sky)', C.hcRes.faltan == null ? '' : `Faltan ${C.hcRes.faltan.toFixed(1)} por turno`),
        mini('Puesto con más faltante', C.hcGap[0] && C.hcGap[0].faltante > 0 ? C.hcGap[0].rol : '—', 'var(--t-mixto)', C.hcGap[0] && C.hcGap[0].faltante > 0 ? `Faltan ${C.hcGap[0].faltante.toFixed(1)} en promedio` : ''));
    },
    productividad() {
      const t = turnoSel; const rows = (data.prod_turno || []).filter((r) => r.turno === t).sort((a, b) => a.orden_hora - b.orden_hora);
      // columnas = horario normal del turno; un día con otro horario (ej. domingo del mixto 06–13) se acomoda por orden de hora en las mismas columnas
      const horas = [...new Set(rows.filter((r) => r.orden_hora !== 99).map((r) => r.hora))];
      const diasBase = DIAS.filter((d) => rows.some((r) => r.dia === d));
      const fuera = new Map(diasBase.map((d) => { const rr = rows.filter((r) => r.dia === d); return [d, rr.length && rr.every((r) => r.orden_hora === 99) ? rr : null]; }));
      const etiqueta = (d) => { const rr = fuera.get(d); return rr ? `${d.slice(0, 3)} ${rr[0].hora.slice(0, 2)}–${rr[rr.length - 1].hora.slice(0, 2)}` : d; };
      const colDe = (r) => { const rr = fuera.get(r.dia); return rr && horas.length ? horas[rr.indexOf(r)] ?? r.hora : r.hora; };
      const dias = diasBase.map(etiqueta);
      const totDia = diasBase.map((d) => { const rr = rows.filter((r) => r.dia === d), cap = rr.filter((r) => r.real != null); const real = d3.sum(cap, (r) => r.real), metaCap = d3.sum(cap, (r) => r.meta), metaTurno = d3.sum(rr, (r) => r.meta);
        return { row: etiqueta(d), col: 'Total', v: cap.length && metaCap ? real / metaCap : null, txt: cap.length ? fmt(real) : null, tip: [[`${t} · ${d} · Total del turno`], ['Lleva', cap.length ? `${fmt(real)} bultos` : 'sin captura'], ['Meta de las horas capturadas', cap.length ? fmt(metaCap) : '—'], ['Cumplimiento', cap.length && metaCap ? pct1(real / metaCap) : '—'], ['Meta del turno completo', fmt(metaTurno)], ['Falta para la meta del turno', cap.length ? fmt(Math.max(0, metaTurno - real)) : '—'], ['Horas capturadas', `${cap.length} de ${rr.length}`]] }; });
      heat($('ch-heat-hora'), totDia.concat(rows.map((r) => ({ row: etiqueta(r.dia), col: colDe(r), v: r.real == null ? null : r.cumplimiento ?? (r.meta ? r.real / r.meta : null), txt: r.real == null ? null : fmt(r.real), tip: [[`${r.dia} · ${r.hora}`], ['Real', r.real == null ? 'sin dato' : fmt(r.real)], ['Meta', fmt(r.meta)], ['Cumplimiento', r.cumplimiento == null ? '—' : pct1(r.cumplimiento)], ...(r.motivo ? [['Afectación', `${r.motivo}${r.min_perdidos ? ` (${r.min_perdidos} min)` : ''}`]] : []), ...(r.comentario ? [['Comentario', r.comentario.length > 70 ? r.comentario.slice(0, 67) + '…' : r.comentario]] : [])] }))), dias, [...horas, 'Total'], { aria: `Bultos reales hora a hora, turno ${t}`, cellH: 34, labW: 84 });
      bars($('ch-bar-dia'), C.cumplDia.filter((r) => r.turno === t).map((r) => ({ key: r.dia, label: r.dia.slice(0, 3), value: r.real, ref: r.meta, color: r.real == null ? 'var(--empty)' : TC[t], tip: [[`${t} · ${r.dia}`], ['Real', r.real == null ? 'sin registro' : fmt(r.real)], ['Meta', r.meta == null ? '—' : fmt(r.meta)], ['Cumplimiento', r.c == null ? '—' : pct1(r.c)]] })), { aria: `Real contra meta por día, turno ${t}`, labels: (r) => r.ref ? pct(r.value / r.ref) : '' });
      bars($('ch-bar-hora'), C.cumplHora.filter((r) => r.turno === t).sort((a, b) => a.orden - b.orden).map((r) => ({ key: r.hora, label: r.hora, value: r.c, color: SC[st(r.c)], tip: [[`${t} · ${r.hora}`], ['Cumplimiento', pct1(r.c)], ['Real', fmt(r.real)], ['Meta', fmt(r.meta)], ['Días', r.dias]] })), { aria: `Cumplimiento por hora, turno ${t}`, yFmt: d3.format('.0%'), refLine: 1, refLabel: '100%', labels: (r) => pct(r.value) });
    },
    picking() {
      const t = pkSel, todo = (data.picking || []).filter((r) => r.turno === t);
      const sd = $('seg-pk-dia'), mm = $('pk-minis'); sd.replaceChildren(); mm.replaceChildren();
      const dias = DIAS.filter((d) => todo.some((r) => r.dia === d));
      sd.hidden = !dias.length;
      if (!dias.length) { emptyMsg($('ch-pk-rank'), 'Sin capturas todavía.'); emptyMsg($('ch-heat-pk'), (data.picking || []).length ? `Todavía no hay bultos capturados para el turno ${t}.` : 'Todavía no hay bultos capturados en las hojas PRODUCTIVIDAD DE PICKING. En cuanto se llenen, aparecen aquí en la siguiente revisión.'); return; }
      if (!dias.includes(pkDia)) pkDia = dias[dias.length - 1];
      for (const d of dias) { const b = document.createElement('button'); b.textContent = d; b.classList.toggle('on', d === pkDia); b.addEventListener('click', () => { pkDia = d; animateNext = true; R.picking(); animateNext = false; }); sd.append(b); }
      const rows = todo.filter((r) => r.dia === pkDia);
      const horas = (rows.find((r) => r.orden_horas && r.orden_horas.length) || {}).orden_horas || [...new Set(rows.flatMap((r) => Object.keys(r.horas)))];
      const prom = Object.fromEntries(horas.map((h) => { const v = rows.map((r) => r.horas[h]).filter((x) => x != null); return [h, v.length ? d3.mean(v) : null]; }));
      const tot = (r) => d3.sum(Object.values(r.horas)), nh = (r) => Object.values(r.horas).length;
      const orden = [...rows].sort((a, b) => tot(b) - tot(a));
      const promTot = d3.mean(orden, tot), totalDia = d3.sum(orden, tot), horasCap = d3.sum(orden, nh);
      const stPk = (v) => v == null ? 'empty' : v >= 1 ? 'ok' : v >= P_.personaAmarillo ? 'warn' : 'bad';
      const ang = $('ch-heat-pk').clientWidth < 560, maxL = ang ? 13 : 22;
      const lbl = (r) => r.usuario.length > maxL ? r.usuario.slice(0, maxL - 1) + '…' : r.usuario;
      const cells = [];
      for (const r of orden) {
        for (const h of horas) { const v = r.horas[h]; cells.push({ row: lbl(r), col: h, v: v == null ? null : v / META_PK, txt: v == null ? null : fmt(v), tip: [[`${r.usuario} · ${pkDia} · ${h}`], ['Bultos', v == null ? 'sin dato' : fmt(v)], ['Meta', fmt(META_PK)], ...(v != null ? [['Cumplimiento', pct(v / META_PK)], [v >= META_PK ? 'Sobre la meta' : 'Faltaron', fmt(Math.abs(v - META_PK))]] : []), ['Promedio del turno en esa hora', prom[h] == null ? '—' : fmt(Math.round(prom[h]))]] }); }
        cells.push({ row: lbl(r), col: 'Total', v: tot(r) / (META_PK * nh(r)), txt: fmt(tot(r)), tip: [[`${r.usuario} · ${pkDia} · Total`], ['Bultos', fmt(tot(r))], ['Meta de sus horas', `${fmt(META_PK * nh(r))} (${nh(r)} h × ${META_PK})`], ['Cumplimiento', pct(tot(r) / (META_PK * nh(r)))], ['Promedio por hora', fmt(Math.round(tot(r) / nh(r)))], ['Horas con captura', `${nh(r)} de ${horas.length}`]] });
      }
      // fila de total del turno por hora
      const filaT = 'Total turno';
      for (const h of horas) { const v = rows.map((r) => r.horas[h]).filter((x) => x != null); cells.push({ row: filaT, col: h, v: v.length ? -1 : null, txt: v.length ? fmt(d3.sum(v)) : null, tip: [[`${t} · ${pkDia} · ${h}`], ['Bultos del turno', v.length ? fmt(d3.sum(v)) : 'sin dato'], ['Pickers con captura', v.length], ...(v.length ? [['Meta', fmt(META_PK * v.length)], ['Cumplimiento', pct(d3.sum(v) / (META_PK * v.length))], ['En meta', `${v.filter((x) => x >= META_PK).length} de ${v.length} pickers`]] : [])] }); }
      cells.push({ row: filaT, col: 'Total', v: -1, txt: fmt(totalDia), tip: [[`${t} · ${pkDia}`], ['Bultos del turno', fmt(totalDia)], ['Pickers', orden.length], ['Meta de las horas capturadas', fmt(META_PK * horasCap)], ['Cumplimiento', horasCap ? pct(totalDia / (META_PK * horasCap)) : '—']] });
      heat($('ch-heat-pk'), cells, [...orden.map(lbl), filaT], [...horas, 'Total'], { aria: `Bultos por picker y hora, turno ${t}, ${pkDia}`, cellH: 30, labW: ang ? 104 : 150, state: (v) => v === -1 ? 'tot' : stPk(v) });
      { const ult = [...cells].filter((c) => c.row === filaT && c.col !== 'Total' && c.txt != null).pop();
        mm.append(mini('Bultos del día', fmt(totalDia), TC[t], `${t} · ${pkDia}`), mini('Pickers con captura', fmt(orden.length), 'var(--sky)', `${fmt(horasCap)} horas capturadas`),
          mini('Promedio por picker/hora', horasCap ? fmt(Math.round(totalDia / horasCap)) : '—', horasCap ? SC[stPk(totalDia / horasCap / META_PK)] : 'var(--ok)', horasCap ? `Meta ${META_PK} · ${pct(totalDia / horasCap / META_PK)} de cumplimiento` : `Meta ${META_PK}`),
          mini('Pickers en meta', fmt(orden.filter((r) => tot(r) >= META_PK * nh(r)).length), 'var(--ok)', `de ${orden.length}, con su promedio en ${META_PK} o más`), mini('Mejor picker', orden[0] ? orden[0].usuario : '—', 'var(--pk)', orden[0] ? `${fmt(tot(orden[0]))} bultos` : ''),
          mini('Última hora', ult ? ult.col : '—', 'var(--t-mixto)', ult ? `${ult.txt} bultos del turno` : '')); }
      const sem = d3.rollups(todo, (v) => ({ total: d3.sum(v, tot), horas: d3.sum(v, nh), dias: v.length }), (r) => r.usuario).map(([u, o]) => ({ u, ...o })).sort((a, b) => b.total - a.total).slice(0, 25);
      hbars($('ch-pk-rank'), sem.map((o) => ({ label: o.u.length > 22 ? o.u.slice(0, 21) + '…' : o.u, value: o.total, text: fmt(o.total), color: SC[stPk(o.total / (META_PK * o.horas))], tip: [[`${o.u} · ${t}`], ['Bultos en la semana', fmt(o.total)], ['Días con captura', o.dias], ['Horas con captura', o.horas], ['Promedio por hora', fmt(Math.round(o.total / o.horas))], [`Cumplimiento contra ${META_PK}/h`, pct(o.total / (META_PK * o.horas))]] })), { aria: `Ranking semanal de pickers, turno ${t}` });
    },
    montas() {
      const t = mtSel, todo = (data.montas || []).filter((r) => r.turno === t);
      const capT = todo.flatMap((r) => Object.values(r.horas)); const META_PK = META_MT || (capT.length ? Math.max(1, Math.round(d3.mean(capT))) : 1), refTxt = META_MT ? `la meta de ${META_MT}` : `el promedio del turno en la semana (${META_PK})`;
      $('mt-legend').replaceChildren(...[['ok', `${META_PK} o más`], ['warn', `${Math.round(META_PK * P_.personaAmarillo)}–${META_PK - 1}`], ['bad', `Menos de ${Math.round(META_PK * P_.personaAmarillo)}`]].map(([k, t2]) => { const sp = document.createElement('span'), i = document.createElement('i'); i.style.background = SC[k]; sp.append(i, t2); return sp; }));
      $('mt-sub').textContent = `${UNI_MT[0].toUpperCase() + UNI_MT.slice(1)} por montacarguista y hora (hojas PRODUCTIVIDAD MONTAS). El color compara contra ${refTxt} por hora.`;
      const sd = $('seg-mt-dia'), mm = $('mt-minis'); sd.replaceChildren(); mm.replaceChildren();
      const dias = DIAS.filter((d) => todo.some((r) => r.dia === d));
      sd.hidden = !dias.length;
      if (!dias.length) { emptyMsg($('ch-mt-rank'), 'Sin capturas todavía.'); emptyMsg($('ch-heat-mt'), (data.montas || []).length ? `Todavía no hay capturas para el turno ${t}.` : 'Todavía no hay capturas en las hojas PRODUCTIVIDAD MONTAS. En cuanto se llenen, aparecen aquí en la siguiente revisión.'); return; }
      if (!dias.includes(mtDia)) mtDia = dias[dias.length - 1];
      for (const d of dias) { const b = document.createElement('button'); b.textContent = d; b.classList.toggle('on', d === mtDia); b.addEventListener('click', () => { mtDia = d; animateNext = true; R.montas(); animateNext = false; }); sd.append(b); }
      const rows = todo.filter((r) => r.dia === mtDia);
      const horas = (rows.find((r) => r.orden_horas && r.orden_horas.length) || {}).orden_horas || [...new Set(rows.flatMap((r) => Object.keys(r.horas)))];
      const prom = Object.fromEntries(horas.map((h) => { const v = rows.map((r) => r.horas[h]).filter((x) => x != null); return [h, v.length ? d3.mean(v) : null]; }));
      const tot = (r) => d3.sum(Object.values(r.horas)), nh = (r) => Object.values(r.horas).length;
      const orden = [...rows].sort((a, b) => tot(b) - tot(a));
      const promTot = d3.mean(orden, tot), totalDia = d3.sum(orden, tot), horasCap = d3.sum(orden, nh);
      const stMt = (v) => v == null ? 'empty' : v >= 1 ? 'ok' : v >= P_.personaAmarillo ? 'warn' : 'bad';
      const ang = $('ch-heat-mt').clientWidth < 560, maxL = ang ? 13 : 22;
      const lbl = (r) => r.usuario.length > maxL ? r.usuario.slice(0, maxL - 1) + '…' : r.usuario;
      const cells = [];
      for (const r of orden) {
        for (const h of horas) { const v = r.horas[h]; cells.push({ row: lbl(r), col: h, v: v == null ? null : v / META_PK, txt: v == null ? null : fmt(v), tip: [[`${r.usuario} · ${mtDia} · ${h}`], ['Movimientos', v == null ? 'sin dato' : fmt(v)], [META_MT ? 'Meta' : 'Promedio del turno', fmt(META_PK)], ...(v != null ? [['Cumplimiento', pct(v / META_PK)], [v >= META_PK ? 'Sobre la meta' : 'Faltaron', fmt(Math.abs(v - META_PK))]] : []), ['Promedio del turno en esa hora', prom[h] == null ? '—' : fmt(Math.round(prom[h]))]] }); }
        cells.push({ row: lbl(r), col: 'Total', v: tot(r) / (META_PK * nh(r)), txt: fmt(tot(r)), tip: [[`${r.usuario} · ${mtDia} · Total`], ['Movimientos', fmt(tot(r))], ['Meta de sus horas', `${fmt(META_PK * nh(r))} (${nh(r)} h × ${META_PK})`], ['Cumplimiento', pct(tot(r) / (META_PK * nh(r)))], ['Promedio por hora', fmt(Math.round(tot(r) / nh(r)))], ['Horas con captura', `${nh(r)} de ${horas.length}`]] });
      }
      // fila de total del turno por hora
      const filaT = 'Total turno';
      for (const h of horas) { const v = rows.map((r) => r.horas[h]).filter((x) => x != null); cells.push({ row: filaT, col: h, v: v.length ? -1 : null, txt: v.length ? fmt(d3.sum(v)) : null, tip: [[`${t} · ${mtDia} · ${h}`], ['Total del turno', v.length ? fmt(d3.sum(v)) : 'sin dato'], ['Montacarguistas con captura', v.length], ...(v.length ? [[META_MT ? 'Meta' : 'Promedio del turno', fmt(META_PK * v.length)], ['Cumplimiento', pct(d3.sum(v) / (META_PK * v.length))], ['En meta', `${v.filter((x) => x >= META_PK).length} de ${v.length} montacarguistas`]] : [])] }); }
      cells.push({ row: filaT, col: 'Total', v: -1, txt: fmt(totalDia), tip: [[`${t} · ${mtDia}`], ['Total del turno', fmt(totalDia)], ['Montacarguistas', orden.length], ['Meta de las horas capturadas', fmt(META_PK * horasCap)], ['Cumplimiento', horasCap ? pct(totalDia / (META_PK * horasCap)) : '—']] });
      heat($('ch-heat-mt'), cells, [...orden.map(lbl), filaT], [...horas, 'Total'], { aria: `Movimientos por montacarguista y hora, turno ${t}, ${mtDia}`, cellH: 30, labW: ang ? 104 : 150, state: (v) => v === -1 ? 'tot' : stMt(v) });
      { const ult = [...cells].filter((c) => c.row === filaT && c.col !== 'Total' && c.txt != null).pop();
        mm.append(mini('Total del día', fmt(totalDia), TC[t], `${t} · ${mtDia}`), mini('Montacarguistas con captura', fmt(orden.length), 'var(--sky)', `${fmt(horasCap)} horas capturadas`),
          mini('Promedio por montacarguista/hora', horasCap ? fmt(Math.round(totalDia / horasCap)) : '—', horasCap ? SC[stMt(totalDia / horasCap / META_PK)] : 'var(--ok)', horasCap ? `${META_MT ? 'Meta' : 'Promedio'} ${META_PK} · ${pct(totalDia / horasCap / META_PK)} de cumplimiento` : `${META_MT ? 'Meta' : 'Promedio'} ${META_PK}`),
          mini(META_MT ? 'En meta' : 'Sobre el promedio', fmt(orden.filter((r) => tot(r) >= META_PK * nh(r)).length), 'var(--ok)', `de ${orden.length}, con su promedio en ${META_PK} o más`), mini('Mejor montacarguista', orden[0] ? orden[0].usuario : '—', 'var(--pk)', orden[0] ? `${fmt(tot(orden[0]))} ${UNI_MT}` : ''),
          mini('Última hora', ult ? ult.col : '—', 'var(--t-mixto)', ult ? `${ult.txt} del turno` : '')); }
      const sem = d3.rollups(todo, (v) => ({ total: d3.sum(v, tot), horas: d3.sum(v, nh), dias: v.length }), (r) => r.usuario).map(([u, o]) => ({ u, ...o })).sort((a, b) => b.total - a.total).slice(0, 25);
      hbars($('ch-mt-rank'), sem.map((o) => ({ label: o.u.length > 22 ? o.u.slice(0, 21) + '…' : o.u, value: o.total, text: fmt(o.total), color: SC[stMt(o.total / (META_PK * o.horas))], tip: [[`${o.u} · ${t}`], ['Total en la semana', fmt(o.total)], ['Días con captura', o.dias], ['Horas con captura', o.horas], ['Promedio por hora', fmt(Math.round(o.total / o.horas))], [`Contra ${META_PK}/h`, pct(o.total / (META_PK * o.horas))]] })), { aria: `Ranking semanal de montacarguistas, turno ${t}` });
    },
    exphora() {
      const t = exSel;
      const sd = $('seg-ex-dia'), mm = $('ex-minis'); sd.replaceChildren(); mm.replaceChildren(); $('ex-nota').textContent = '';
      // días: los guardados en el archivo + lo que trae hoy el Excel (que manda si es el mismo día)
      const porDia = {}; for (const [f, d] of Object.entries(vista ? expVista : expDocs)) porDia[f] = d.rows || [];
      if (!vista) { const act = {}; for (const r of data.exp_hora || []) if (r.fecha && r.personas) (act[r.fecha] = act[r.fecha] || []).push(r); for (const [f, rs] of Object.entries(act)) porDia[f] = unirParejas(rs); }
      if (vista && exDiaVista !== vista) { exDiaVista = vista; if (porDia[vista]) exDia = vista; }
      const dias = Object.keys(porDia).filter((f) => porDia[f].length).sort().slice(-14);
      const fl = (f) => `${DIAS[(new Date(f + 'T12:00:00').getDay() + 6) % 7].slice(0, 3)} ${f.slice(8)}/${f.slice(5, 7)}`;
      if (!dias.length) { sd.hidden = true; emptyMsg($('ch-heat-ex'), 'Todavía no hay datos en la hoja EXPEDICIÓN 2. En cuanto se llene, aparece aquí en la siguiente revisión.'); emptyMsg($('ch-ex-rank'), 'Sin datos todavía.'); return; }
      sd.hidden = false;
      if (!dias.includes(exDia)) exDia = dias[dias.length - 1];
      for (const d of dias) { const b = document.createElement('button'); b.textContent = fl(d); b.classList.toggle('on', d === exDia); b.addEventListener('click', () => { exDia = d; animateNext = true; R.exphora(); animateNext = false; }); sd.append(b); }
      const rows = porDia[exDia].filter((r) => r.turno === t);
      const per = (r) => r.personas || 1, MXr = (r) => META_EX * per(r);
      const tot = (r) => d3.sum(Object.values(r.horas)), nh = (r) => Object.keys(r.horas).length, bh = (r) => nh(r) ? tot(r) / nh(r) : 0;
      const stX = (v) => v == null ? 'empty' : v >= 1 ? 'ok' : v >= P_.personaAmarillo ? 'warn' : 'bad';
      const parejas = rows.some((r) => per(r) > 1), quien = parejas ? 'pareja' : 'expedicionario', quienes = parejas ? 'parejas' : 'expedicionarios';
      $('ex-legend').replaceChildren(...[['ok', parejas ? `${2 * META_EX} o más por pareja` : `${META_EX} o más`], ['warn', `${Math.round(P_.personaAmarillo * 100)} a 99% de la meta`], ['bad', `Menos del ${Math.round(P_.personaAmarillo * 100)}%`], ['empty', 'Hora sin captura']].map(([k, t2]) => { const sp = document.createElement('span'), i = document.createElement('i'); i.style.background = SC[k]; sp.append(i, t2); return sp; }));
      if (!rows.length) { emptyMsg($('ch-heat-ex'), `No hay capturas del turno ${t} en ${fl(exDia)}.`); }
      else {
        const all = rows[0].orden_horas || [...new Set(rows.flatMap((r) => Object.keys(r.horas)))];
        const usadas = all.map((h, i) => [h, i]).filter(([h]) => rows.some((r) => r.horas[h] != null));
        const horas = usadas.length ? all.slice(usadas[0][1], usadas[usadas.length - 1][1] + 1) : [];
        const orden = [...rows].sort((a, b) => tot(b) - tot(a));
        const ang = $('ch-heat-ex').clientWidth < 560, maxL = ang ? 16 : 30;
        const lbl = (r) => r.usuario.length > maxL ? r.usuario.slice(0, maxL - 1) + '…' : r.usuario;
        const cells = [];
        for (const r of orden) {
          const M = MXr(r);
          for (const h of horas) { const v = r.horas[h]; cells.push({ row: lbl(r), col: h, v: v == null ? null : v / M, txt: v == null ? null : fmt(Math.round(v)), tip: [[`${r.usuario} · ${fl(exDia)} · ${h}`], ['Bultos', v == null ? 'sin captura' : fmt(Math.round(v))], ['Meta', per(r) > 1 ? `${fmt(M)} (${per(r)} × ${META_EX})` : fmt(M)], ...(v != null ? [['Cumplimiento', pct(v / M)], [v >= M ? 'Sobre la meta' : 'Faltaron', fmt(Math.round(Math.abs(v - M)))]] : [])] }); }
          cells.push({ row: lbl(r), col: 'Total', v: bh(r) / M, txt: fmt(Math.round(tot(r))), tip: [[`${r.usuario} · ${fl(exDia)} · Total`], ['Bultos', fmt(Math.round(tot(r)))], ['Horas capturadas', nh(r)], ['Promedio por hora', nf(bh(r))], ...(per(r) > 1 ? [['Por persona', `${nf(bh(r) / per(r))} por hora`]] : []), ['Meta de sus horas', fmt(M * nh(r))], ['Cumplimiento', pct(bh(r) / M)]] });
        }
        const filaT = 'Total turno', totalDia = d3.sum(orden, tot), hPers = d3.sum(orden, (r) => nh(r) * per(r));
        for (const h of horas) { const rr = rows.filter((r) => r.horas[h] != null), s_ = d3.sum(rr, (r) => r.horas[h]); cells.push({ row: filaT, col: h, v: rr.length ? -1 : null, txt: rr.length ? fmt(Math.round(s_)) : null, tip: [[`${t} · ${fl(exDia)} · ${h}`], ['Bultos del turno', fmt(Math.round(s_))], [parejas ? 'Parejas con captura' : 'Con captura', rr.length], ...(rr.length ? [['Meta', fmt(d3.sum(rr, MXr))], ['Cumplimiento', pct(s_ / d3.sum(rr, MXr))]] : [])] }); }
        cells.push({ row: filaT, col: 'Total', v: -1, txt: fmt(Math.round(totalDia)), tip: [[`${t} · ${fl(exDia)}`], ['Bultos del turno', fmt(Math.round(totalDia))], [parejas ? 'Parejas' : 'Expedicionarios', orden.length], ['Promedio por persona/hora', nf(hPers ? totalDia / hPers : null)], ['Cumplimiento', hPers ? pct(totalDia / hPers / META_EX) : '—']] });
        heat($('ch-heat-ex'), cells, [...orden.map(lbl), filaT], [...horas, 'Total'], { aria: `Bultos por ${quien} y hora, turno ${t}`, cellH: 30, labW: ang ? 120 : 210, state: (v) => v === -1 ? 'tot' : stX(v) });
        const enMeta = orden.filter((r) => bh(r) >= MXr(r)).length, pico = horas.map((h) => [h, d3.sum(rows, (r) => r.horas[h] || 0)]).sort((a, b) => b[1] - a[1])[0];
        const pp = hPers ? totalDia / hPers : null;
        mm.append(mini('Bultos del turno', fmt(Math.round(totalDia)), TC[t], `${t} · ${fl(exDia)}`), mini(parejas ? 'Parejas' : 'Expedicionarios', fmt(orden.length), 'var(--sky)', `${fmt(d3.sum(orden, per))} personas`),
          mini('Promedio por persona/hora', nf(pp), pp == null ? 'var(--ok)' : SC[stX(pp / META_EX)], pp == null ? `Meta ${META_EX}` : `Meta ${META_EX} · ${pct(pp / META_EX)} de cumplimiento`),
          mini(parejas ? 'Parejas en meta' : 'En meta', fmt(enMeta), 'var(--ok)', `de ${orden.length}, con su promedio en la meta o más`), mini(parejas ? 'Mejor pareja' : 'Mejor expedicionario', orden[0].usuario, 'var(--pk)', `${fmt(Math.round(tot(orden[0])))} bultos · ${nf(bh(orden[0]))}/h`),
          mini('Hora más fuerte', pico && pico[1] ? pico[0] : '—', 'var(--t-mixto)', pico && pico[1] ? `${fmt(Math.round(pico[1]))} bultos del turno` : ''));
        $('ex-nota').textContent = `Meta: ${META_EX} bultos por persona por hora${parejas ? `, o sea ${2 * META_EX} por pareja` : ''}. El promedio de cada ${quien} se saca sobre sus horas capturadas: una hora en blanco no cuenta y un 0 sí.`;
      }
      // ranking de la semana del día elegido
      const lun = (f) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.toISOString().slice(0, 10); };
      const diasSem = dias.filter((f) => lun(f) === lun(exDia));
      $('ex-rank-sub').textContent = `Total de bultos de cada ${quien} del turno ${t} en ${diasSem.length === 1 ? 'el día guardado' : `los ${diasSem.length} días guardados`} de la semana (${diasSem.map(fl).join(', ')}). El color es su promedio por hora contra la meta.`;
      const todo = diasSem.flatMap((f) => porDia[f].filter((r) => r.turno === t));
      const sem = d3.rollups(todo, (v) => ({ total: d3.sum(v, tot), horas: d3.sum(v, nh), dias: v.length, M: MXr(v[0]) }), (r) => r.usuario).map(([u, o]) => ({ u, ...o })).sort((a, b) => b.total - a.total).slice(0, 30);
      hbars($('ch-ex-rank'), sem.map((o) => ({ label: o.u.length > 30 ? o.u.slice(0, 29) + '…' : o.u, value: o.total, text: fmt(Math.round(o.total)), color: SC[stX(o.horas ? o.total / o.horas / o.M : 0)], tip: [[`${o.u} · ${t}`], ['Bultos en la semana', fmt(Math.round(o.total))], ['Días', o.dias], ['Horas capturadas', o.horas], ['Promedio por hora', nf(o.horas ? o.total / o.horas : null)], [`Cumplimiento contra ${o.M}/h`, o.horas ? pct(o.total / o.horas / o.M) : '—']] })), { aria: `Ranking semanal, turno ${t}` });
    },
    personal() {
      { const t = hcSel; const rows = (data.headcount_turno || []).filter((r) => r.turno === t);
        const roles = [...new Set(rows.map((r) => r.rol))]; const dias = DIAS.filter((d) => rows.some((r) => r.dia === d));
        const stHc = (v) => v == null ? 'empty' : v >= 1 ? 'ok' : v >= 0.85 ? 'warn' : 'bad';
        const cells = rows.map((r) => ({ row: r.dia, col: r.rol, v: r.real == null || !r.ideal ? null : r.real / r.ideal, txt: r.real == null ? null : `${fmt(r.real)} / ${fmt(r.ideal)}`, txtS: r.real == null ? null : fmt(r.real),
          tip: [[`${t} · ${r.dia} · ${r.rol}`], ['Presentes', r.real == null ? 'sin captura' : fmt(r.real)], ['Ideal', nf(r.ideal)], ...(r.real != null && r.ideal != null ? [r.real === r.ideal ? ['Estado', 'Completo'] : [r.real > r.ideal ? 'Sobran' : 'Faltan', fmt(Math.abs(r.ideal - r.real))]] : []), ...(r.comentario ? [['Comentario', r.comentario.length > 70 ? r.comentario.slice(0, 67) + '…' : r.comentario]] : [])] }));
        for (const d of dias) { const rr = rows.filter((r) => r.dia === d); const cap = rr.filter((r) => r.real != null); const real = d3.sum(cap, (r) => r.real), ideal = d3.sum(rr, (r) => r.ideal || 0);
          const f = (data.carga_turno || []).find((q) => q.turno === t && q.dia === d);
          cells.push({ row: d, col: 'Total', v: cap.length ? real / ideal : null, txt: cap.length ? `${fmt(real)} / ${fmt(ideal)}` : null, txtS: cap.length ? fmt(real) : null, tip: [[`${t} · ${d} · Total`], ['Presentes', cap.length ? fmt(real) : 'sin captura'], ['Ideal', fmt(ideal)], ...(cap.length ? [['Faltan', fmt(ideal - real)]] : []), ...(cap.length && cap.length < rr.length ? [['Ojo', `${rr.length - cap.length} puestos sin capturar`]] : []), ...(f && f.fecha_registrada ? [['Fecha del formato', f.fecha_registrada]] : []), ...(f && f.supervisor_entrega ? [['Entrega', f.supervisor_entrega]] : [])] }); }
        heat($('ch-heat-hc'), cells, dias, [...roles, 'Total'], { aria: `Personal por puesto y día, turno ${t}`, cellH: 34, labW: 84, state: stHc }); }
      const mm = $('hc-minis'); mm.replaceChildren();
      for (const t of C.hcTurno) mm.append(mini(`${t.turno}: presentes`, t.real == null ? '—' : t.real.toFixed(1), TC[t.turno], t.real == null ? 'Sin días completos' : `de ${fmt(t.ideal)} ideales · faltan ${(t.ideal - t.real).toFixed(1)}`));
      mm.append(mini('Cobertura total', C.hcRes.cobertura == null ? '—' : pct(C.hcRes.cobertura), 'var(--sky)', 'Presentes ÷ ideal'));
      const xs = DIAS.filter((d) => C.hcDia.some((r) => r.dia === d));
      lines($('ch-hc-dia'), xs, [...TURNOS.map((t) => ({ name: t, color: TC[t], points: xs.map((d) => { const r = C.hcDia.find((q) => q.turno === t && q.dia === d); return { x: d, y: r ? r.real : null }; }) })), { name: 'Ideal', color: 'var(--muted)', dash: '5 4', noDots: true, w: 1.5, points: xs.map((d) => ({ x: d, y: C.hcRes.ideal })) }], { aria: 'Personal presente por día', yMin: 40, yFmt: d3.format('d'), tipFmt: (v) => fmt(Math.round(v)) });
      hbars($('ch-hc-gap'), C.hcGap.filter((r) => r.faltante != null && r.faltante > 0).map((r) => ({ label: r.rol, value: r.faltante, text: r.faltante.toFixed(1), color: r.faltante >= 3 ? 'var(--bad)' : r.faltante >= 1 ? 'var(--warn)' : 'var(--ok)', tip: [[r.rol], ['Ideal', r.ideal], ...TURNOS.map((t) => [t, r[t] == null ? '—' : r[t].toFixed(1)]), ['Faltan en promedio', r.faltante.toFixed(1)]] })), { aria: 'Faltante promedio por puesto' });
      const tb = $('tb-brecha'); tb.replaceChildren(...C.hcGap.map((r) => { const tr = document.createElement('tr'); td(tr, r.rol); td(tr, nf(r.ideal), 'n'); for (const t of TURNOS) td(tr, nf(r[t]), 'n'); td(tr, r.faltante == null ? '—' : chip(r.faltante >= 3 ? 'bad' : r.faltante >= 1 ? 'warn' : 'ok', r.faltante < 0 ? `${Math.abs(r.faltante).toFixed(1)} de más` : r.faltante.toFixed(1)), 'n'); return tr; }));
      const plan = data.hc_plan || []; const puestos = [...new Set(plan.map((r) => r.puesto))];
      $('tb-plan').replaceChildren(...puestos.map((p) => { const tr = document.createElement('tr'); td(tr, p); for (const t of TURNOS) { const r = plan.find((q) => q.turno === t && q.puesto === p); td(tr, r ? r.ransa : '—', 'n'); td(tr, r ? r.terceros : '—', 'n'); } return tr; }));
    },
    piso() {
      const p = C.piso; const mm = $('piso-minis'); mm.replaceChildren();
      mm.append(mini('Bultos en piso', fmt(p.bultos), 'var(--navy-2)', `Capacidad ${fmt(p.cap)} · ${p.ocup == null ? '—' : pct(p.ocup)}`), mini('Canales ocupados', p.ocupados, 'var(--warn)', `de ${p.canales} canales`), mini('Sobre capacidad', p.sobre, 'var(--bad)', 'Más bultos que su máximo'), mini('Canales libres', p.libres, 'var(--ok)', 'Disponibles para lanzar'));
      $('piso-sub').textContent = `Cada cuadro es un canal: número, bultos/capacidad y tienda.${meta && meta.piso_fecha ? ' Foto del ' + meta.piso_fecha.split('-').reverse().join('/') + '.' : ''}`;
      const el = $('canales'); const anim = animateNext && motion();
      el.replaceChildren(...(data.canales || []).map((r, i) => {
        const d = document.createElement('div'); const s = !r.bultos ? '' : r.ocupacion > 1 ? 'bad' : r.ocupacion >= 0.7 ? 'warn' : 'ok'; d.className = 'canal ' + s;
        const a = document.createElement('small'); a.textContent = '#' + r.canal; const b = document.createElement('b'); b.textContent = r.bultos ? `${fmt(r.bultos)}/${fmt(r.capacidad)}` : 'Libre'; const c = document.createElement('small'); c.textContent = r.tienda === 'Disponible' ? '—' : r.tienda;
        d.append(a, b, c);
        d.addEventListener('pointermove', (ev) => showTip(ev, [[`Canal ${r.canal}`], ['Tienda', r.tienda], ['Bultos', `${fmt(r.bultos)} de ${fmt(r.capacidad)}`], ['Ocupación', pct(r.ocupacion)], ['Estado', r.estado || '—']])); d.addEventListener('pointerleave', hideTip);
        if (anim) d.animate([{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 12, fill: 'backwards', easing: 'ease-out' });
        return d;
      }));
      if (!(data.canales || []).length) emptyMsg(el);
      bars($('ch-tiendas'), C.tiendas.map((r) => ({ key: r.tienda, label: r.tienda.replace(/^LA TORRE /, 'LT ').replace(/^ECONO ?SUPER /, 'Econo '), value: r.bultos, ref: r.cap, color: r.bultos > r.cap ? 'var(--bad)' : 'var(--navy-2)', tip: [[r.tienda], ['Bultos', fmt(r.bultos)], ['Capacidad de sus canales', fmt(r.cap)], ['Canales', r.canales]] })), { aria: 'Bultos por tienda', rotate: true, height: 270 });
      $('tb-carga').replaceChildren(...(data.carga_turno || []).filter((r) => r.tiendas != null || r.canales_ocupados != null).map((r) => { const tr = document.createElement('tr'); td(tr, r.turno); td(tr, r.dia); for (const k of ['tiendas', 'canales_ocupados', 'canales_libres', 'pasillos_ocupados']) td(tr, nf(r[k]), 'n'); return tr; }));
    },
    reposiciones() {
      const Rp = C.repos; const mm = $('rp-minis'); mm.replaceChildren();
      mm.append(mini('Último dato', Rp.ultimo ? fmt(Rp.ultimo.reposiciones) : '—', 'var(--navy-2)', Rp.ultimo ? `a las ${Rp.ultimo.hora}` : 'Sin capturas'), mini('Máximo del día', Rp.max ? fmt(Rp.max.reposiciones) : '—', 'var(--pk)', Rp.max ? `a las ${Rp.max.hora}` : ''), mini('Horas críticas', Rp.horas ? Rp.criticas : '—', 'var(--bad)', `Arriba de ${fmt(Rp.lim)} por hora`), mini('Total del día', Rp.horas ? fmt(Rp.total) : '—', 'var(--t-nocturno)', `${Rp.horas} horas capturadas`));
      $('rp-sub').textContent = `Hoja CONTROL REPOS. La línea punteada es el límite crítico (${fmt(Rp.lim)} por hora).`;
      const sem = (v) => v == null ? 'empty' : v > Rp.lim ? 'bad' : v > Rp.lim / 2 ? 'warn' : 'ok';
      bars($('ch-repos'), (data.reposiciones || []).map((r) => ({ key: r.hora, label: r.hora, value: r.reposiciones, color: SC[sem(r.reposiciones)], tip: [[r.hora], ['Reposiciones', r.reposiciones == null ? 'sin captura' : fmt(r.reposiciones)], ['Estado', r.reposiciones == null ? '—' : { ok: 'Normal', warn: 'Atención', bad: 'Crítico' }[sem(r.reposiciones)]], ...(r.accion ? [['Acción', r.accion]] : [])] })), { aria: 'Reposiciones por hora contra el límite crítico', refLine: Rp.lim, refLabel: `Crítico: ${fmt(Rp.lim)}`, height: 240, labels: (r) => r.value ? fmt(r.value) : '' });
      const rows = (data.reposiciones || []).filter((r) => r.reposiciones != null);
      $('tb-repos').replaceChildren(...rows.map((r) => { const tr = document.createElement('tr'); const sm = sem(r.reposiciones); td(tr, r.hora); td(tr, fmt(r.reposiciones), 'n'); td(tr, chip(sm, { ok: 'Normal', warn: 'Atención', bad: 'Crítico' }[sm])); td(tr, r.accion || (sm === 'bad' ? 'Dar foco inmediato' : sm === 'warn' ? 'Vigilar la próxima hora' : 'Sin acción'), 'w'); return tr; }));
      if (!rows.length) { const tr = document.createElement('tr'); td(tr, 'Todavía no hay reposiciones capturadas en el archivo.').colSpan = 4; $('tb-repos').append(tr); }
    }
  };
  function mini(k, v, accent, d) { const m = document.createElement('div'); m.className = 'mini'; m.style.setProperty('--accent', accent); const a = document.createElement('span'); a.className = 'k'; a.textContent = k; const b = document.createElement('span'); b.className = 'v num'; b.textContent = v; const c = document.createElement('span'); c.className = 'd'; c.textContent = d || ''; m.append(a, b, c); return m; }

  function render() {
    C = data ? calc(data) : null;
    renderHeader();
    if (data) { try { R[activeTab](); } catch (e) { console.error(e); } }
    animateNext = false;
  }
  function showTab(name, anim = true) {
    activeTab = name;
    for (const b of document.querySelectorAll('.tab')) { const on = b.dataset.tab === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
    for (const s of document.querySelectorAll('[data-panel]')) { const on = s.dataset.panel === name; s.hidden = !on; s.classList.remove('enter'); if (on && anim) { void s.offsetWidth; s.classList.add('enter'); } }
    try { if (history.replaceState) history.replaceState(null, '', '#' + name); else location.hash = name; } catch (e) {}
    if (data) { animateNext = anim; try { R[name](); } catch (e) { console.error(e); } animateNext = false; }
  }
  for (const b of document.querySelectorAll('.tab')) b.addEventListener('click', () => showTab(b.dataset.tab));
  for (const b of document.querySelectorAll('#seg-hc button')) b.addEventListener('click', () => { hcSel = b.dataset.t; for (const x of document.querySelectorAll('#seg-hc button')) x.classList.toggle('on', x === b); animateNext = true; R.personal(); animateNext = false; });
  for (const b of document.querySelectorAll('#seg-ex button')) b.addEventListener('click', () => { exSel = b.dataset.t; for (const x of document.querySelectorAll('#seg-ex button')) x.classList.toggle('on', x === b); animateNext = true; R.exphora(); animateNext = false; });
  for (const b of document.querySelectorAll('#seg-mt button')) b.addEventListener('click', () => { mtSel = b.dataset.t; mtDia = null; for (const x of document.querySelectorAll('#seg-mt button')) x.classList.toggle('on', x === b); animateNext = true; R.montas(); animateNext = false; });
  for (const b of document.querySelectorAll('#seg-pk button')) b.addEventListener('click', () => { pkSel = b.dataset.t; pkDia = null; for (const x of document.querySelectorAll('#seg-pk button')) x.classList.toggle('on', x === b); animateNext = true; R.picking(); animateNext = false; });
  for (const b of document.querySelectorAll('#seg-turno button')) b.addEventListener('click', () => { turnoSel = b.dataset.t; for (const x of document.querySelectorAll('#seg-turno button')) x.classList.toggle('on', x === b); animateNext = true; R.productividad(); animateNext = false; });
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (data) R[activeTab](); }, 200); });
  const h0 = (location.hash || '').slice(1); if (document.querySelector(`[data-panel="${h0}"]`)) showTab(h0, false);

  // ---------- subir Excel ----------
  const fileIn = $('file-in'), btn = $('btn-up'), btnL = $('btn-up-l');
  btn.addEventListener('click', () => fileIn.click());
  fileIn.addEventListener('change', () => { if (fileIn.files[0]) handleFile(fileIn.files[0]); fileIn.value = ''; });
  let dragN = 0;
  window.addEventListener('dragenter', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { dragN++; $('drop').hidden = false; e.preventDefault(); } });
  window.addEventListener('dragover', (e) => { if (!$('drop').hidden) e.preventDefault(); });
  window.addEventListener('dragleave', () => { dragN = Math.max(0, dragN - 1); if (!dragN) $('drop').hidden = true; });
  window.addEventListener('drop', (e) => { if ($('drop').hidden) return; e.preventDefault(); dragN = 0; $('drop').hidden = true; const f = e.dataTransfer.files[0]; if (f) handleFile(f); });

  async function handleFile(file) {
    if (!puedeEditar) { toast('Tu usuario solo puede ver el portal.', true); return; }
    if (!/\.xls[xm]$/i.test(file.name)) { toast('Ese archivo no es un Excel (.xlsx). Sube el Excel de control horario.', true); return; }
    btn.disabled = true; btnL.textContent = 'Guardando para el equipo…';
    try {
      const r = await Conexion.subir(file);
      animateNext = true;
      toast(r.enVivo ? `Listo: ${file.name} cargado. Todo el equipo ya ve los datos nuevos.` : `${file.name} es más antiguo que lo que está en vivo: se guardó en el histórico del ${fLarga(r.fecha)}.`);
    } catch (e) { toast(e.message, true); }
    finally { btn.disabled = false; btnL.textContent = 'Subir Excel'; }
  }

  // ---------- Excel en línea ----------
  const bS = $('btn-sync'), bSL = $('btn-sync-l');
  let puedeEditar = false, lastCheck = null, errorFuente = null, conectado = false;
  const hace = (d) => { const m = Math.round((Date.now() - d) / 60000); return m < 1 ? 'hace un momento' : m === 1 ? 'hace 1 min' : m < 60 ? `hace ${m} min` : d.toLocaleString('es-GT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  function pintarSrc() {
    const e = $('src'), viejo = lastCheck && Date.now() - lastCheck > (P_.minutosRevision * 2 + 5) * 60000;
    e.hidden = !conectado; e.classList.toggle('warn', !!(errorFuente || viejo)); e.title = errorFuente || '';
    e.textContent = errorFuente ? 'Excel sin actualizar' + (lastCheck ? ` desde ${hace(lastCheck)}` : '') : lastCheck ? `Excel revisado a las ${lastCheck.toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' })} · ${hace(lastCheck)}` : 'Excel · esperando la primera lectura';
  }
  setInterval(pintarSrc, 30000);
  bS.addEventListener('click', async () => {
    if (!conectado) { location.href = '/api/microsoft'; return; }
    bS.disabled = true; bSL.textContent = 'Leyendo el Excel…';
    try { const r = await Conexion.leerYa(); toast(r.cambio ? 'Listo: datos actualizados.' : 'Ya estás viendo lo último que tiene el Excel.'); }
    catch (e) { toast(e.message, true); }
    finally { bS.disabled = false; pintarBotones(); }
  });
  function pintarBotones() { bSL.textContent = conectado ? 'Actualizar ahora' : 'Conectar OneDrive'; }
  $('btn-salir').addEventListener('click', () => Conexion.salir());

  // ---------- datos compartidos ----------
  let rt;
  const schedule = () => { clearTimeout(rt); rt = setTimeout(() => {
    const src = vista ? diaDocs : datosDocs, mt = vista ? vistaMeta : meta;
    const keys = Object.keys(src);
    if (keys.length) { data = {}; for (const k of SECCIONES) data[k] = (src[k] && src[k].rows) || []; data.piso_fecha = mt && mt.piso_fecha; data.repos_limite = mt && mt.repos_limite; }
    else data = null;
    if (data && !animateNext && !render.done) animateNext = true;
    render(); render.done = true;
  }, 250); };
  const DIAS_L = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const fLarga = (f) => { const d = new Date(f + 'T12:00:00'); return `${DIAS_L[d.getDay()]} ${f.slice(8)}/${f.slice(5, 7)}/${f.slice(0, 4)}`; };
  // ---------- calendario ----------
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const cal = $('cal'), calBtn = $('cal-btn'); let calMes = null; // 'AAAA-MM'
  const guardados = () => Object.keys(diasIdx).filter((f) => f < fechaOp()).sort();
  // día guardado anterior (-1) o siguiente (1); después del último sigue "hoy en vivo" ('')
  const vecino = (n) => { const g = guardados(); return n < 0 ? (vista ? g.filter((f) => f < vista) : g).pop() : vista ? g.find((f) => f > vista) || '' : undefined; };
  const moverMes = (m, n) => { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  function pintarDias() {
    $('cal-l').textContent = vista ? fLarga(vista) : 'Hoy · en vivo';
    $('cal-ant').disabled = !vecino(-1); $('cal-sig').disabled = vecino(1) === undefined;
    if (!cal.hidden) pintarCal();
  }
  function pintarCal(enfocar) {
    const hoy = fechaOp(), g = guardados(), tiene = new Set(g), ini = new Date(calMes + '-01T12:00:00'), hueco = (ini.getDay() + 6) % 7, n = new Date(+calMes.slice(0, 4), +calMes.slice(5), 0).getDate();
    $('cal-mes').textContent = `${MESES[ini.getMonth()]} ${ini.getFullYear()}`;
    $('cal-mes-ant').disabled = !g.length || calMes <= g[0].slice(0, 7); $('cal-mes-sig').disabled = calMes >= hoy.slice(0, 7);
    const celdas = Array.from({ length: hueco }, () => document.createElement('span'));
    for (let d = 1; d <= n; d++) {
      const f = `${calMes}-${String(d).padStart(2, '0')}`, b = document.createElement('button'), esHoy = f === hoy, hay = tiene.has(f), on = vista ? f === vista : esHoy;
      b.type = 'button'; b.textContent = d; b.disabled = !hay && !esHoy; b.className = (hay || esHoy ? 'hay' : '') + (esHoy ? ' hoy' : '') + (on ? ' on' : '');
      b.setAttribute('aria-label', fLarga(f) + (esHoy ? ', hoy en vivo' : hay ? '' : ', sin datos')); if (on) b.setAttribute('aria-current', 'date');
      b.addEventListener('click', () => { cerrarCal(true); verDia(esHoy ? '' : f); }); celdas.push(b);
    }
    $('cal-dias').replaceChildren(...celdas);
    if (enfocar) (cal.querySelector('.on') || cal.querySelector('#cal-dias button:not(:disabled)') || $('cal-hoy')).focus();
  }
  function abrirCal() {
    calMes = (vista || fechaOp()).slice(0, 7); cal.hidden = false; calBtn.setAttribute('aria-expanded', 'true');
    const r = calBtn.getBoundingClientRect(); cal.style.top = r.bottom + window.scrollY + 8 + 'px'; cal.style.left = Math.max(8, Math.min(r.left, document.documentElement.clientWidth - cal.offsetWidth - 8)) + 'px';
    pintarCal(true);
  }
  function cerrarCal(foco) { if (cal.hidden) return; cal.hidden = true; calBtn.setAttribute('aria-expanded', 'false'); if (foco) calBtn.focus(); }
  calBtn.addEventListener('click', () => cal.hidden ? abrirCal() : cerrarCal());
  $('cal-ant').addEventListener('click', () => { const f = vecino(-1); if (f) verDia(f); });
  $('cal-sig').addEventListener('click', () => { const f = vecino(1); if (f !== undefined) verDia(f); });
  $('cal-mes-ant').addEventListener('click', () => { calMes = moverMes(calMes, -1); pintarCal(); });
  $('cal-mes-sig').addEventListener('click', () => { calMes = moverMes(calMes, 1); pintarCal(); });
  $('cal-hoy').addEventListener('click', () => { cerrarCal(true); verDia(''); });
  document.addEventListener('pointerdown', (e) => { if (!cal.contains(e.target) && !calBtn.contains(e.target)) cerrarCal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarCal(true); });
  window.addEventListener('resize', () => cerrarCal());
  async function verDia(f) {
    const w = $('f-dia-w');
    if (!f) { vistaPend++; vista = null; vistaMeta = null; exDiaVista = null; exDia = null; w.classList.remove('on'); setLive(true, 'En vivo'); animateNext = true; pintarDias(); schedule(); return; }
    const tk = ++vistaPend, docs = {}; let ix = {};
    $('upd').textContent = 'Cargando ' + fLarga(f) + '…';
    let exp = {};
    try { const d = await Conexion.dia(f); for (const k of SECCIONES) if (d.datos[k]) docs[k] = { rows: d.datos[k] }; exp = d.expedicion; ix = d.info; }
    catch (e) { console.warn('dia', e); }
    if (tk !== vistaPend) return;
    expVista = {}; for (const [x, rows] of Object.entries(exp)) expVista[x] = { rows };
    if (!Object.keys(docs).length) { toast('No encontré lo guardado de ese día.'); verDia(''); return; }
    for (const k of Object.keys(diaDocs)) delete diaDocs[k]; Object.assign(diaDocs, docs);
    vista = f; vistaMeta = ix; w.classList.add('on'); setLive(true, 'Guardado'); animateNext = true; pintarDias(); schedule();
  }
  function setLive(on, label) { $('live').classList.toggle('off', !on); $('live-l').textContent = label; }

  // textos que dependen de parametros.js
  const pc = (v) => Math.round(v * 100);
  $('ley-verde').textContent = `${pc(P_.turnoVerde)}% o más`; $('ley-ama').textContent = `${pc(P_.turnoAmarillo)}–${pc(P_.turnoVerde)}%`; $('ley-roja').textContent = `Menos de ${pc(P_.turnoAmarillo)}%`;
  const am = Math.round(META_PK * P_.personaAmarillo); $('pk-verde').textContent = `${META_PK} o más`; $('pk-ama').textContent = `${am}–${META_PK - 1}`; $('pk-roja').textContent = `Menos de ${am}`;
  for (const e of document.querySelectorAll('[data-p]')) e.textContent = P_[e.dataset.p];

  const cambiar = (destino, nuevo) => { for (const k of Object.keys(destino)) delete destino[k]; Object.assign(destino, nuevo); };
  Conexion.iniciar({
    // llega cuando cambian los datos
    datos(r) {
      cambiar(datosDocs, r.datos ? Object.fromEntries(SECCIONES.map((k) => [k, { rows: r.datos[k] || [] }])) : {});
      cambiar(expDocs, Object.fromEntries(Object.entries(r.expedicion).map(([f, rows]) => [f, { rows }])));
      cambiar(diasIdx, Object.fromEntries(r.dias.map((f) => [f, true])));
      meta = r.estado; historial = r.historial; loaded = true;
      if (!r.datos) $('upd').textContent = 'Aún no hay ningún Excel cargado';
      pintarDias(); schedule();
    },
    // llega en cada revisión, cambien o no los datos
    revision(v) {
      puedeEditar = v.rol === 'editor'; conectado = v.conectado; errorFuente = v.error; lastCheck = v.revisado ? new Date(v.revisado) : null;
      btn.hidden = !puedeEditar; bS.hidden = !v.configurado || (!conectado && !puedeEditar); if (!bS.disabled) pintarBotones(); pintarSrc();
      if (!vista) setLive(true, 'En vivo');
    },
    sinConexion() { if (!vista) setLive(false, 'Sin conexión'); },
  });
  renderHeader();
})();
