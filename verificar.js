// npm run verificar: revisa que .env, Supabase y el Excel estén bien, antes de abrir el portal.
const fs = require('fs'), path = require('path');
const env = path.join(__dirname, '..', '.env');
const bien = (t) => console.log('  OK    ' + t), mal = (t) => { console.log('  FALTA ' + t); process.exitCode = 1; };
(async () => {
  if (!fs.existsSync(env)) return mal('el archivo .env. Corre: npm run preparar');
  process.loadEnvFile(env);
  const e = process.env;
  if (!/^https?:\/\/[^/]+$/.test(e.SUPABASE_URL || '') || /TU-PROYECTO/.test(e.SUPABASE_URL)) return mal('SUPABASE_URL: debe ser como https://abcd.supabase.co, sin nada después');
  if (!e.SUPABASE_SECRET_KEY) return mal('SUPABASE_SECRET_KEY');
  if (/^sb_publishable_/.test(e.SUPABASE_SECRET_KEY)) return mal('SUPABASE_SECRET_KEY: pusiste la clave pública; se necesita la secreta (sb_secret_...)');
  if ((e.SESION_SECRETO || '').length < 32) return mal('SESION_SECRETO: mínimo 32 caracteres');
  bien('Archivo .env');
  const { base, ok } = require('../lib/base');
  try {
    for (const t of ['estado', 'dias', 'horas', 'lecturas', 'expedicion_dia', 'personal_dia', 'canales_dia', 'conexion', 'actividad']) await ok(base().from(t).select('*').limit(1));
    if (!(await ok(base().from('estado').select('id'))).length) throw new Error('la tabla estado está vacía');
    await ok(base().rpc('bloques_guardados', { desde: '2100-01-01' }));
    bien('Supabase: conexión y tablas');
  } catch (x) { return mal(`Supabase (${x.message}). Revisa la dirección, la clave y que hayas corrido supabase/1-tablas.sql y 3-actualizacion.sql`); }
  const u = await ok(base().from('usuarios').select('correo, rol'));
  if (u.some((x) => x.rol === 'editor')) bien(`Usuarios con permiso: ${u.length}`); else mal('un usuario editor en la tabla usuarios (LEEME, parte 1)');
  const fuente = require('../lib/fuente');
  if (fuente.modo() !== 'enlace') return console.log('  AVISO No hay EXCEL_ENLACE: el Excel se sube a mano, o se usa la opción ' + (fuente.modo() || '"PC" o "Microsoft"'));
  try {
    const m = await fuente.leerSiCambio(null), { info } = require('../lib/operacion').leerLibro(m.contenido, m.nombre);
    bien(`Excel en línea, guardado por última vez: ${new Date(info.at).toLocaleString('es-GT', { timeZone: 'America/Guatemala' })}`);
    for (const a of info.avisos) mal(a);
  } catch (x) { mal('Excel en línea: ' + x.message); }
  if (!process.exitCode) console.log('\nTodo listo. Abre el portal con: npm run local');
})().catch((x) => mal(x.message));
