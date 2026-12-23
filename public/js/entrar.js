const el = (id) => document.getElementById(id);
el('f').addEventListener('submit', async (ev) => {
  ev.preventDefault(); el('b').disabled = true; el('error').hidden = true;
  try {
    const r = await fetch('/api/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo: el('correo').value, clave: el('clave').value }) });
    if (r.ok) { location.replace('/'); return; }
    el('error').textContent = (await r.json().catch(() => ({}))).error || 'No se pudo entrar.';
  } catch { el('error').textContent = 'No hay conexión con el portal.'; }
  el('error').hidden = false; el('b').disabled = false;
});
