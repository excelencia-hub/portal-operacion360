// Conexión con Supabase. Solo se usa en el servidor.
const { createClient } = require('@supabase/supabase-js');
let cliente = null;

function base() {
  if (!cliente) {
    const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: clave } = process.env;
    if (!url || !clave) throw new Error('Faltan SUPABASE_URL o SUPABASE_SECRET_KEY');
    cliente = createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return cliente;
}

// Lanza el error en vez de devolverlo, para no seguir como si nada.
async function ok(consulta) {
  const { data, error } = await consulta;
  if (error) throw new Error('Supabase: ' + error.message);
  return data;
}

// Supabase entrega máximo 1000 filas por consulta: esto las trae todas. armar() crea la consulta, ya ordenada.
async function todas(armar) {
  const filas = [];
  for (let i = 0; ; i += 1000) {
    const parte = await ok(armar().range(i, i + 999));
    filas.push(...parte);
    if (parte.length < 1000) return filas;
  }
}

async function guardarFilas(tabla, filas, onConflict) {
  for (let i = 0; i < filas.length; i += 500) await ok(base().from(tabla).upsert(filas.slice(i, i + 500), { onConflict }));
}

module.exports = { base, ok, todas, guardarFilas };
