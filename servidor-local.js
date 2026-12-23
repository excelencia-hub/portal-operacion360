// Portal en tu computadora: npm install, luego npm run local, y abre http://localhost:3000
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..'), PUB = path.join(RAIZ, 'public');
if (fs.existsSync(path.join(RAIZ, '.env'))) process.loadEnvFile(path.join(RAIZ, '.env'));
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const API = Object.fromEntries(fs.readdirSync(path.join(RAIZ, 'api')).map((f) => ['/api/' + path.basename(f, '.js'), require(path.join(RAIZ, 'api', f))]));
const servidor = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x').pathname;
  if (Object.hasOwn(API, u)) return API[u](q, r);
  const f = path.join(PUB, u === '/' ? 'index.html' : path.normalize(u));
  if (!f.startsWith(PUB + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.statusCode = 404; return r.end('No existe'); }
  r.setHeader('Content-Type', TIPOS[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r);
});
const puerto = process.env.PORT || 3000;
servidor.listen(puerto, '127.0.0.1', () => console.log('Portal en http://localhost:' + puerto));
