// npm run preparar: crea el archivo .env con las claves internas ya inventadas. Si ya existe, no lo toca.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const RAIZ = path.join(__dirname, '..'), destino = path.join(RAIZ, '.env');
if (fs.existsSync(destino)) { console.log('El archivo .env ya existe. No lo cambié.'); process.exit(0); }
let t = fs.readFileSync(path.join(RAIZ, '.env.example'), 'utf8');
const poner = (k, v) => { t = t.replace(new RegExp(`^${k}=.*$`, 'm'), () => `${k}=${v}`); };
poner('PORTAL_URL', 'http://localhost:3000');
for (const k of ['SESION_SECRETO', 'CRON_SECRETO']) poner(k, crypto.randomBytes(32).toString('hex'));
fs.writeFileSync(destino, t);
console.log('Listo: se creó .env. Ábrelo y llena SUPABASE_URL, SUPABASE_SECRET_KEY y EXCEL_ENLACE.');
