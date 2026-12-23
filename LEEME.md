# Portal Operación 360

Tablero de bodega en Vercel, alimentado por el Excel de control horario y con histórico en Supabase.

## Instalación

### 1. Supabase (base de datos)
1. Crea un proyecto en supabase.com.
2. Abre **SQL Editor**, pega todo `supabase/1-tablas.sql` y presiona **Run**.
3. En **Authentication > Users > Add user** crea tu usuario con correo y contraseña.
4. De vuelta en **SQL Editor**, dale permiso (correo en minúsculas):
   ```sql
   insert into usuarios (correo, rol) values ('tu-correo@empresa.com', 'editor');
   ```
   `editor` ve, sube el Excel y conecta OneDrive. `lector` solo ve. Para quitar a alguien: `delete from usuarios where correo = '...';`
5. En **Settings > API Keys** copia la clave secreta (`sb_secret_...`) y la dirección del proyecto (`https://....supabase.co`).

### 2. Tu PC
Necesitas Node.js 22 o más nuevo (nodejs.org, versión LTS) y Git (git-scm.com). Abre **cmd** en esta carpeta:
```
npm install
npm run preparar
```
Se crea el archivo `.env`. Ábrelo con el Bloc de notas y llena `SUPABASE_URL`, `SUPABASE_SECRET_KEY` y `EXCEL_ENLACE`. Después:
```
npm run verificar
npm run local
```
`verificar` dice qué falta. Con `local` el portal queda en http://localhost:3000 (Ctrl + C lo detiene).

El archivo `.env` tiene las claves: no lo compartas. Git ya está configurado para no subirlo.

### 3. GitHub
Crea en GitHub un repositorio nuevo, **privado** y vacío, solo para este portal. Luego:
```
git init
git add .
git commit -m "Portal Operacion 360"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/portal-operacion360.git
git push -u origin main
```
Para subir cambios después: `git add .`, `git commit -m "Lo que cambié"` y `git push`. Vercel publica solo cada vez.

### 4. Vercel
1. **Add New > Project**, elige el repositorio y deja **Framework Preset: Other**.
2. En **Environment Variables** pega el contenido completo de tu archivo `.env`: Vercel separa las variables.
3. Presiona **Deploy** y entra con tu usuario.

Si cambias una variable, hay que publicar de nuevo (**Redeploy**).

### 5. Que lea el Excel solo (elige UNA opción)

**Opción 1. Enlace.** El propietario del Excel crea un enlace de "Cualquier persona con el vínculo" y "Puede ver". Ábrelo en una ventana de incógnito: si pide iniciar sesión, no sirve. Ponlo en `EXCEL_ENLACE`. Quien consiga ese enlace podrá ver el Excel completo.

**Opción 2. Una PC.** Sirve cualquier PC con Windows que esté encendida y tenga el Excel sincronizado con OneDrive.
1. Inventa un texto largo (32 caracteres o más) y ponlo en Vercel como `EXCEL_PC_SECRETO`.
2. En la PC, clic derecho sobre el Excel > **Mantener siempre en este dispositivo**.
3. Copia la carpeta `pc`, llena `configuracion.txt` y abre `INICIAR.bat`.
4. Para que arranque sola: `Windows + R`, escribe `shell:startup` y pega ahí un acceso directo a `INICIAR.bat`.

Si esa PC se apaga, el portal sigue abierto con los últimos datos, pero deja de actualizarse.

**Opción 3. Cuenta de Microsoft.** Necesita una aplicación registrada en Microsoft Entra.
1. Dirección de redirección (tipo Web): `https://TU-PORTAL/api/microsoft`.
2. Permiso delegado de Microsoft Graph: `Files.Read.All` (solo lectura).
3. Llena `MS_TENANT_ID`, `MS_CLIENT_ID` y `MS_CLIENT_SECRET`, publica de nuevo y presiona **Conectar OneDrive**.

Según las reglas de la empresa, Microsoft puede pedir que un administrador apruebe. Si TI prefiere una conexión sin usuario: `MS_MODO=aplicacion`, con permiso de aplicación `Files.Read.All` o `Files.SelectedOperations.Selected` más acceso `read` a ese archivo. La clave de la aplicación vence: hay que renovarla.

### 6. Lectura cada minuto (opciones 1 y 3)
Con el portal abierto, el Excel se revisa solo. Para que también se guarde cuando nadie lo tiene abierto, cambia los dos valores marcados en `supabase/2-lectura-automatica.sql` y córrelo en el SQL Editor.

### 7. Dominio propio
En Vercel: **Settings > Domains**. Después actualiza `PORTAL_URL` (y la dirección de redirección y la parte 6, si las usas).

## Qué se guarda

| Tabla | Contenido |
|---|---|
| `dias` | El tablero completo de cada día (6:00 a 6:00). Se ve con el filtro **Fecha**. |
| `horas` | Una fila por hora: turnos, picking, montacargas, expedición y reposiciones. |
| `personal_dia`, `canales_dia` | Personal y canales por día. |
| `expedicion_dia` | Expedición por pareja. |
| `lecturas` | Cumplimiento en cada cambio del Excel. |
| `actividad` | Quién entró, quién subió un Excel y cuándo. |

- Nada se borra solo. Si limpian el Excel para la semana nueva, lo anterior se conserva.
- El Excel dice "Lunes" o "Martes" sin fecha confiable. El portal usa el más reciente que ya empezó e ignora un turno idéntico al de hace 7 días.
- Un Excel viejo subido a mano llena el histórico del día en que se guardó, sin cambiar lo que está en vivo.
- El plan gratis de Supabase no incluye respaldos automáticos.

## Dónde cambiar cada cosa

| Quiero cambiar | Archivo |
|---|---|
| Metas y colores (120, 140, 18, 95%, 80%) | `public/js/parametros.js` |
| Fórmulas | `public/js/calculos.js` |
| Pestañas, gráficas y textos | `public/js/portal.js`, `public/index.html` |
| Colores y estilo | `public/css/portal.css` |
| Qué hojas y celdas se leen | `lib/extractor.js` |
| Qué se guarda en el histórico | `lib/historico.js` |
| De dónde se lee el Excel | `lib/fuente.js` |

No cambies los nombres de las hojas del Excel. Si falta una, el portal avisa y conserva los últimos datos buenos.

## Para crecer
- **Usuarios:** la tabla `usuarios` ya maneja permisos (`lector`, `editor`). Un rol nuevo se agrega ahí y en `lib/sesion.js`.
- **Módulo nuevo:** el botón y el panel van en `public/index.html`, la función con el mismo nombre dentro de `R` en `public/js/portal.js`, y la lectura de su hoja en `lib/extractor.js` (y su nombre en `SECCIONES`, en `lib/operacion.js` y `public/js/portal.js`).
- **Tabla nueva:** agrégala en un archivo SQL nuevo (`supabase/3-....sql`) y activa siempre `enable row level security`.
- **Pantallas para editar datos:** crea el archivo en `api/` y usa `exigir(req, 'editor')` y `anotar(...)`, como en `api/subir.js`.

`npm run prueba` revisa las reglas de fechas.

## Pendiente conocido
La librería que lee el Excel (`xlsx` 0.18.5) tiene avisos de seguridad para archivos maliciosos. Por eso solo los editores pueden subir archivos.
