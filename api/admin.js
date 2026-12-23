/* Hiromi Global — Panel de edición privado (/editar)
 * UNA sola función Vercel (Node, sin dependencias externas salvo el
 * driver Neon, que ya usa la web para las reseñas). NO contiene ninguna
 * contraseña en claro.
 *
 * DÓNDE SE GUARDA CADA COSA (la web pública NO se toca):
 * - Cuentas, auditoría e historial: base de datos Neon Postgres de
 *   Hiromi (la misma que ya usa la web para las reseñas, variable
 *   DATABASE_URL en Vercel). Tablas hiromi_panel_usuarios,
 *   hiromi_panel_registro, hiromi_panel_registro_respaldo y
 *   hiromi_panel_ajustes; se crean solas si no existen.
 *   ANTES se guardaban en data/usuarios.json y data/registro-cambios.json
 *   en GitHub, pero el token de GitHub en Vercel no tiene permiso de
 *   escritura (GitHub responde 403 "Resource not accessible by personal
 *   access token") y crear la primera cuenta fallaba con "Error del
 *   servidor". Con Neon, crear la cuenta ya no depende de GitHub.
 * - Contenido y fotos/vídeos: siguen en GitHub (contenido.json y
 *   assets/), porque la web pública estática los lee de ahí. Esos dos
 *   guardados SIGUEN necesitando un token de GitHub con permiso de
 *   escritura; si falla, el panel lo dice claro (503) en vez de un
 *   error genérico.
 *
 * Acciones (POST JSON { accion, ... }):
 *   estado, crearPrimeraCuenta,
 *   login, login2fa, webauthnReto, webauthnRegistrar, webauthnLogin,
 *   sesion, renovarSesion,
 *   contenido, guardar, media, usuarios, crearUsuario, revocarUsuario,
 *   reactivarUsuario, eliminarUsuario, verificarClave, cambiarContrasena, cambiarMiId, biometria,
 *   registro, exportarRegistro, borrarRegistro, ajustes2fa
 * GET ?accion=ping -> { ok:true } (salud, sin auth).
 *
 * PRIMERA CUENTA (flujo final de Luis, sin contraseña inventada):
 *   No hay ninguna contraseña maestra en variables ni en el código. Luis
 *   abre /editar y crea ÉL MISMO su cuenta de maestro (ID + contraseña +
 *   repetir) en la propia página: la acción pública `crearPrimeraCuenta`
 *   solo funciona mientras NO exista ninguna cuenta en la base de datos.
 *   En cuanto existe la primera, esa pantalla desaparece y /editar solo
 *   muestra el portal de entrada (ID + huella/rostro o contraseña). Desde
 *   dentro, SOLO el maestro crea más usuarios (crearUsuario); nadie puede
 *   registrarse solo desde fuera, aunque tenga el enlace.
 *   `estado` (pública, sin auth) dice si ya hay cuentas y si la
 *   configuración del servidor está completa, para que la página sepa qué
 *   pantalla mostrar.
 *
 * Variables de entorno (Vercel > Settings > Environment Variables):
 *   DATABASE_URL            base de datos Neon Postgres de Hiromi (la
 *                           misma que ya usa la web para las reseñas).
 *                           SIN ELLA EL PANEL NO PUEDE GUARDAR CUENTAS
 *                           NI HISTORIAL: cuentas, auditoría y ajustes
 *                           viven en Neon, no en GitHub.
 *   GITHUB_TOKEN            token GitHub con permiso Contents:write en el repo.
 *                           Solo para guardar contenido (contenido.json)
 *                           y fotos/vídeos. Las cuentas y el historial
 *                           YA NO lo necesitan. Si el token no tiene
 *                           permiso de escritura, guardar contenido o
 *                           fotos falla con un mensaje claro (503).
 *   GITHUB_REPO             por defecto luismi15-cyber/hiromi-global-projects
 *   GITHUB_BRANCH           por defecto main
 *   HIROMI_ADMIN_SECRETO    secreto HMAC (min. 32 caracteres) para firmar las
 *                           sesiones. SIN ÉL NADIE PUEDE ENTRAR: sin secreto no
 *                           se puede firmar ni comprobar ningún token. Es un
 *                           secreto aleatorio del servidor, NO es una
 *                           contraseña de Luis y Luis no tiene que saberlo.
 *   HIROMI_PROVEEDOR_CORREO (opcional) proveedor configurado para enviar el
 *                           código 2FA; sin él la doble seguridad NO se puede
 *                           activar (el servidor lo rechaza) y el código no se envía.
 *   YA NO HACEN FALTA HIROMI_ADMIN_USUARIO ni HIROMI_ADMIN_HASH: la primera
 *   cuenta se crea en /editar (ver arriba). Si esas variables existen de
 *   antes, se ignoran.
 *
 * Seguridad:
 * - Contraseñas: scrypt con sal (formato scrypt$salHex$hashHex), comparación
 *   en tiempo constante. Nunca se devuelven hashes al cliente.
 * - Sesión: token firmado HMAC-SHA256, SIN caducidad, guardado en
 *   localStorage del dispositivo (NO se cierra al cerrar la pestaña ni el
 *   navegador). El cliente renueva el token al usar el panel y, en vez de
 *   cerrar la sesión, BLOQUEA la pantalla tras 15 min sin usarla: para
 *   seguir editando basta la huella/rostro del dispositivo (WebAuthn,
 *   userVerification "required", que en Android/iOS usa el desbloqueo del
 *   sistema: huella, rostro, PIN, patrón o contraseña del dispositivo).
 *   La contraseña del panel es solo el RESPALDO: se pone una sola vez al
 *   crear la cuenta, el servidor solo guarda su hash scrypt, y el panel
 *   NUNCA la guarda en el dispositivo (ni en localStorage ni en ningún
 *   archivo). Luis la guarda en el gestor de contraseñas del sistema de
 *   su teléfono. Lo que el dispositivo sí guarda, en su propio sistema
 *   (gestor de llaves / passkey), es la llave de acceso WebAuthn; si esa
 *   llave falla, se entra con la contraseña guardada en el sistema.
 * - Bloqueo: 5 intentos fallidos por usuario/IP -> bloqueo 15 min (en memoria;
 *   en Vercel cada instancia tiene su propio contador: es una capa best-effort,
 *   la contraseña scrypt + el secreto HMAC son la protección principal).
 * - Roles: maestro (Luis) y editores, SIN LÍMITE de editores. Solo el maestro
 *   gestiona usuarios, cambia la doble seguridad y revoca. Un editor no puede
 *   gestionar usuarios, ni cambiar la contraseña maestra, ni borrar la web.
 * - 2FA por correo: código de 6 dígitos derivado por HMAC del secreto + la
 *   ventana de 10 min (tipo TOTP, sin almacenar el código en ningún sitio).
 *   El envío por correo es un gancho: sin proveedor configurado no se activa.
 * - WebAuthn / passkey (huella o rostro): registro y login con la biometría
 *   DEL DISPOSITIVO (platform authenticator). El servidor guarda SOLO el
 *   credentialId y la clave pública, NUNCA huellas ni rostros (eso nunca sale
 *   del dispositivo). El maestro activa la biometría por usuario.
 * - Medios: solo jpg/png/webp y mp4/webm; imágenes <= 5 MB, vídeo <= 20 MB.
 *   Al sustituir una imagen se escribe EL MISMO archivo/ruta y se eliminan
 *   sus variantes webp/avif, así el marco, la posición, el tamaño y el recorte
 *   de la web pública no cambian (el <picture> cae al jpg nuevo).
 * - contactoFijo (teléfonos, correo, dirección) NO es editable: guardar lo
 *   rechaza si cambia.
 */
'use strict';

const crypto = require('crypto');
const sentry = require('./_sentry');

/* ------------------------------ constantes ------------------------------ */
const REPO = process.env.GITHUB_REPO || 'luismi15-cyber/hiromi-global-projects';
const BRANCH = process.env.GITHUB_BRANCH || 'main';
const SECRETO = process.env.HIROMI_ADMIN_SECRETO || '';
const CORREO_2FA = 'hiromiglobal.sl@gmail.com';
const MAX_INTENTOS = 5;
const BLOQUEO_MS = 15 * 60 * 1000;
/* La sesión NO caduca: el token no lleva fecha de caducidad y los datos y
 * las credenciales solo se cambian desde dentro del panel, si Luis quiere.
 * (Antes: 30 días. Flujo final de Luis: "las credenciales y los datos NO
 * caducan".) Un token deja de valer solo si el usuario es revocado. */
const CODIGO_2FA_MS = 10 * 60 * 1000;
const MAX_IMAGEN_BYTES = 5 * 1024 * 1024;   // 5 MB por imagen
const MAX_VIDEO_BYTES = 20 * 1024 * 1024;   // 20 MB por vídeo
/* Historial / auditoría: límite de entradas guardadas en el panel
 * (plan gratuito: la tabla hiromi_panel_registro se mantiene pequeña).
 * Al acercarse al límite el panel avisa (ver `registro` y `estado`):
 * hay que descargar el historial en Excel, Word o PDF y después
 * borrarlo desde dentro. Borrar solo se permite si antes se descargó
 * (el servidor guarda un comprobante de la descarga). Cuando se llega
 * al límite sin haberlo borrado, el servidor copia ANTES las entradas
 * más antiguas a la tabla hiromi_panel_registro_respaldo y solo
 * después las quita del historial. */
const LIMITE_REGISTRO = 200;
const AVISO_REGISTRO = 160; // a partir de aquí el panel avisa
const TIPOS_IMAGEN = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const TIPOS_VIDEO = { '.mp4': 'video/mp4', '.webm': 'video/webm' };
// Rutas de medios permitidas: solo las familias declaradas en contenido.json.
// El cliente envía la familia; el servidor solo acepta estas rutas exactas.
const MEDIOS_PERMITIDOS = new Set([
  'assets/hero.jpg',
  'assets/equipo-trabajando-900.jpg', 'assets/equipo-trabajando-1600.jpg',
  'assets/obra-marbella-900.jpg', 'assets/obra-marbella-1600.jpg',
  'assets/obra-vivienda-900.jpg', 'assets/obra-vivienda-1600.jpg',
  'assets/obra-1-900.jpg', 'assets/obra-1-1600.jpg',
  'assets/obra-2-900.jpg', 'assets/obra-2-1600.jpg',
  'assets/obra-3-900.jpg', 'assets/obra-3-1600.jpg',
  'assets/obra-4-900.jpg', 'assets/obra-4-1600.jpg',
  'assets/obra-5-900.jpg', 'assets/obra-5-1600.jpg',
  'assets/obra-6-900.jpg', 'assets/obra-6-1600.jpg',
  'assets/obra-hiromi.mp4', 'assets/obra-hiromi-poster.jpg',
]);
const VARIANTES_ELIMINABLES = new Set([
  'assets/hero.webp', 'assets/hero.avif',
  'assets/equipo-trabajando-900.webp', 'assets/equipo-trabajando-1600.webp',
  'assets/equipo-trabajando-900.avif', 'assets/equipo-trabajando-1600.avif',
  'assets/obra-marbella-900.webp', 'assets/obra-marbella-1600.webp',
  'assets/obra-vivienda-900.webp', 'assets/obra-vivienda-1600.webp',
  'assets/obra-1-900.webp', 'assets/obra-1-1600.webp',
  'assets/obra-2-900.webp', 'assets/obra-2-1600.webp',
  'assets/obra-3-900.webp', 'assets/obra-3-1600.webp',
  'assets/obra-4-900.webp', 'assets/obra-4-1600.webp',
  'assets/obra-5-900.webp', 'assets/obra-5-1600.webp',
  'assets/obra-6-900.webp', 'assets/obra-6-1600.webp',
]);

/* Intentos fallidos (en memoria, por usuario+IP). Best-effort en serverless. */
const intentos = new Map(); // clave -> { n, hasta }

/* ------------------------------ utilidades ------------------------------ */
function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function deB64url(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Buffer.from(s, 'base64');
}
function ahoraISO() { return new Date().toISOString(); }
function json(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
async function leerBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const texto = Buffer.concat(chunks).toString('utf8');
  if (!texto) return {};
  try { return JSON.parse(texto); } catch (e) { return { __bodyInvalido: true }; }
}
function ipDe(req) {
  return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'desconocida';
}
function claveBloqueo(usuario, ip) { return `${String(usuario || '').toLowerCase()}@${ip}`; }
function estaBloqueado(usuario, ip) {
  const r = intentos.get(claveBloqueo(usuario, ip));
  return r && r.hasta && Date.now() < r.hasta;
}
function registrarFallo(usuario, ip) {
  const k = claveBloqueo(usuario, ip);
  const r = intentos.get(k) || { n: 0, hasta: 0 };
  r.n += 1;
  if (r.n >= MAX_INTENTOS) { r.hasta = Date.now() + BLOQUEO_MS; r.n = 0; }
  intentos.set(k, r);
  return r.hasta && Date.now() < r.hasta;
}
function limpiarIntentos(usuario, ip) { intentos.delete(claveBloqueo(usuario, ip)); }

/* ------------------------------ contraseñas ----------------------------- */
function hashContrasena(contrasena) {
  const sal = crypto.randomBytes(16);
  const hash = crypto.scryptSync(contrasena, sal, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${sal.toString('hex')}$${hash.toString('hex')}`;
}
function verificarContrasena(contrasena, guardado) {
  try {
    if (!guardado || typeof guardado !== 'string') return false;
    const partes = guardado.split('$');
    if (partes.length !== 3 || partes[0] !== 'scrypt') return false;
    const sal = Buffer.from(partes[1], 'hex');
    const esperado = Buffer.from(partes[2], 'hex');
    const real = crypto.scryptSync(contrasena, sal, 64, { N: 16384, r: 8, p: 1 });
    return real.length === esperado.length && crypto.timingSafeEqual(real, esperado);
  } catch (e) { return false; }
}
function contrasenaValida(p) {
  return typeof p === 'string' && p.length >= 8 && p.length <= 128;
}

/* ------------------------------ tokens HMAC ----------------------------- */
/* Variables que faltan para que el panel funcione (sin inventar valores):
 * si falta alguna, el servidor devuelve 503 nombrándola, en vez de un
 * error genérico. HIROMI_ADMIN_SECRETO firma las sesiones; DATABASE_URL
 * es la base Neon donde viven cuentas, auditoría y ajustes. GITHUB_TOKEN
 * ya NO bloquea las cuentas ni el historial: solo lo necesitan guardar
 * contenido y fotos, y eso se comprueba aparte (ver githubFalta). */
function configFaltante() {
  const faltan = [];
  if (!SECRETO || SECRETO.length < 32) faltan.push('HIROMI_ADMIN_SECRETO');
  if (!process.env.DATABASE_URL) faltan.push('DATABASE_URL');
  return faltan;
}
/* GitHub solo hace falta para contenido y medios (la web pública los lee
 * del repo). Devuelve el mensaje claro cuando falta o, en uso, cuando
 * GitHub rechaza la escritura con 403. */
function githubFalta() {
  if (!process.env.GITHUB_TOKEN) return 'Falta GITHUB_TOKEN en Vercel: sin él no se puede guardar contenido ni fotos.';
  return null;
}
function firmarToken(payload) {
  if (!SECRETO || SECRETO.length < 32) throw new Error('HIROMI_ADMIN_SECRETO no configurado (mín. 32 caracteres)');
  const cuerpo = b64url(Buffer.from(JSON.stringify(payload), 'utf8'));
  const firma = b64url(crypto.createHmac('sha256', SECRETO).update(cuerpo).digest());
  return `${cuerpo}.${firma}`;
}
function verificarToken(token, propositoEsperado) {
  try {
    if (!token || typeof token !== 'string') return null;
    const [cuerpo, firma] = token.split('.');
    if (!cuerpo || !firma) return null;
    const esperada = b64url(crypto.createHmac('sha256', SECRETO).update(cuerpo).digest());
    const a = Buffer.from(firma); const b = Buffer.from(esperada);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const p = JSON.parse(deB64url(cuerpo).toString('utf8'));
    if (propositoEsperado && p.proposito !== propositoEsperado) return null;
    if (p.exp && Date.now() > p.exp) return null; // sin exp = no caduca
    return p;
  } catch (e) { return null; }
}
function tokenSesion(usuario, rol) {
  // Sin fecha de caducidad: la sesión y las credenciales NO caducan.
  return firmarToken({ proposito: 'sesion', u: usuario, rol, iat: Date.now() });
}

/* ------------------------------ GitHub API ------------------------------ */
function ghHeaders() {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${process.env.GITHUB_TOKEN || ''}`,
    'User-Agent': 'hiromi-panel-edicion',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}
async function ghLeer(path) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}?ref=${BRANCH}`, { headers: ghHeaders() });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub leer ${path}: ${r.status}`);
  const j = await r.json();
  return { sha: j.sha, contenido: Buffer.from(j.content || '', 'base64').toString('utf8'), esBinario: false };
}
async function ghEscribir(path, contenido, mensaje, esBase64) {
  const actual = await ghLeer(path).catch(() => null);
  const body = {
    message: mensaje,
    content: esBase64 ? contenido : Buffer.from(contenido, 'utf8').toString('base64'),
    branch: BRANCH,
  };
  if (actual && actual.sha) body.sha = actual.sha;
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}`, {
    method: 'PUT', headers: { ...ghHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`GitHub escribir ${path}: ${r.status} ${await r.text().then(t => t.slice(0, 200))}`);
  return true;
}
async function ghBorrar(path, mensaje) {
  const actual = await ghLeer(path).catch(() => null);
  if (!actual || !actual.sha) return false; // no existe: nada que borrar
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}`, {
    method: 'DELETE', headers: { ...ghHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: mensaje, sha: actual.sha, branch: BRANCH }),
  });
  return r.ok;
}

/* ------------------------------ base de datos Neon ---------------------- */
/* La misma base Neon Postgres que ya usa la web para las reseñas
 * (DATABASE_URL en Vercel, driver @neondatabase/serverless, ya en
 * package.json). Mismo patrón que api/resenas.js: import dinámico
 * dentro de la función y CREATE TABLE IF NOT EXISTS. Las tablas se
 * crean solas la primera vez que se usa el panel. */
let sqlCache = null;
let sqlParaPruebas = null; // solo pruebas locales: ver __setSqlParaPruebas
async function db() {
  if (sqlParaPruebas) return sqlParaPruebas;
  if (sqlCache) return sqlCache;
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const imported = await import('@neondatabase/serverless');
  const sql = imported.neon(url);
  await sql`CREATE TABLE IF NOT EXISTS hiromi_panel_usuarios (
    usuario text PRIMARY KEY,
    rol text NOT NULL DEFAULT 'editor',
    activo boolean NOT NULL DEFAULT true,
    hash_scrypt text NOT NULL,
    biometria_activa boolean NOT NULL DEFAULT false,
    passkeys jsonb NOT NULL DEFAULT '[]'::jsonb,
    creado timestamptz NOT NULL DEFAULT now(),
    creado_por text NOT NULL DEFAULT '',
    ultimo_acceso timestamptz
  )`;
  await sql`CREATE TABLE IF NOT EXISTS hiromi_panel_registro (
    id bigserial PRIMARY KEY,
    fecha timestamptz NOT NULL DEFAULT now(),
    usuario text NOT NULL DEFAULT '',
    accion text NOT NULL DEFAULT '',
    detalle text NOT NULL DEFAULT ''
  )`;
  await sql`CREATE TABLE IF NOT EXISTS hiromi_panel_registro_respaldo (
    id bigserial PRIMARY KEY,
    fecha timestamptz NOT NULL,
    usuario text NOT NULL DEFAULT '',
    accion text NOT NULL DEFAULT '',
    detalle text NOT NULL DEFAULT '',
    respaldado_en timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`CREATE TABLE IF NOT EXISTS hiromi_panel_ajustes (
    clave text PRIMARY KEY,
    valor jsonb NOT NULL DEFAULT '{}'::jsonb
  )`;
  sqlCache = sql;
  return sql;
}
function filaAUsuario(f) {
  return {
    usuario: f.usuario, rol: f.rol, activo: f.activo !== false,
    hashScrypt: f.hash_scrypt, biometriaActiva: !!f.biometria_activa,
    passkeys: Array.isArray(f.passkeys) ? f.passkeys : [],
    creado: f.creado instanceof Date ? f.creado.toISOString() : String(f.creado || ''),
    creadoPor: f.creado_por || '',
    ultimoAcceso: f.ultimo_acceso instanceof Date ? f.ultimo_acceso.toISOString() : String(f.ultimo_acceso || ''),
  };
}
function filaARegistro(f) {
  return {
    fecha: f.fecha instanceof Date ? f.fecha.toISOString() : String(f.fecha || ''),
    usuario: f.usuario || '', accion: f.accion || '', detalle: f.detalle || '',
  };
}

/* ------------------------------ usuarios -------------------------------- */
/* Usuarios en Neon (tabla hiromi_panel_usuarios) y ajustes en
 * hiromi_panel_ajustes. La forma que se devuelve es la misma de antes
 * ({ version, ajustes, usuarios }), así el resto del código no cambia.
 * Sin límite de editores. La primera cuenta (maestro) se crea en
 * /editar con crearPrimeraCuenta; no hay maestro de entorno ni
 * contraseña maestra en variables.
 */
async function cargarUsuarios() {
  const sql = await db();
  if (!sql) throw new Error('DATABASE_URL no configurado: la base de datos Neon no está disponible.');
  const datos = { version: 1, ajustes: { dobleSeguridadActiva: false, correo2fa: CORREO_2FA, proveedorCorreoConfigurado: false }, usuarios: [] };
  const filas = await sql`SELECT usuario, rol, activo, hash_scrypt, biometria_activa, passkeys, creado, creado_por, ultimo_acceso FROM hiromi_panel_usuarios ORDER BY usuario`;
  datos.usuarios = filas.map(filaAUsuario);
  const ajustes = await sql`SELECT clave, valor FROM hiromi_panel_ajustes`;
  for (const a of ajustes) {
    if (a.clave === 'dobleSeguridadActiva') datos.ajustes.dobleSeguridadActiva = !!a.valor;
    else if (a.clave === 'ultimaExportacionRegistro') datos.ajustes.ultimaExportacionRegistro = a.valor;
    else if (a.clave === 'moderacionResenas') datos.ajustes.moderacionResenas = a.valor !== false;
  }
  return datos;
}
async function guardarUsuarios(datos) {
  const sql = await db();
  if (!sql) throw new Error('DATABASE_URL no configurado: la base de datos Neon no está disponible.');
  for (const u of datos.usuarios || []) {
    await sql`INSERT INTO hiromi_panel_usuarios (usuario, rol, activo, hash_scrypt, biometria_activa, passkeys, creado, creado_por, ultimo_acceso)
      VALUES (${u.usuario}, ${u.rol || 'editor'}, ${u.activo !== false}, ${u.hashScrypt || ''}, ${!!u.biometriaActiva}, ${JSON.stringify(u.passkeys || [])}::jsonb, ${u.creado || new Date().toISOString()}::timestamptz, ${u.creadoPor || ''}, ${u.ultimoAcceso ? u.ultimoAcceso : null}::timestamptz)
      ON CONFLICT (usuario) DO UPDATE SET rol = EXCLUDED.rol, activo = EXCLUDED.activo, hash_scrypt = EXCLUDED.hash_scrypt, biometria_activa = EXCLUDED.biometria_activa, passkeys = EXCLUDED.passkeys, creado_por = EXCLUDED.creado_por, ultimo_acceso = EXCLUDED.ultimo_acceso`;
  }
  if (datos.ajustes) {
    for (const [clave, valor] of Object.entries(datos.ajustes)) {
      if (clave === 'correo2fa') continue; // constante, no se guarda
      await sql`INSERT INTO hiromi_panel_ajustes (clave, valor) VALUES (${clave}, ${JSON.stringify(valor)}::jsonb)
        ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`;
    }
  }
}
function buscarUsuario(datos, usuario) {
  const u = String(usuario || '').toLowerCase();
  return datos.usuarios.find(x => String(x.usuario || '').toLowerCase() === u) || null;
}
function usuarioPublico(u) {
  if (!u) return null;
  return {
    usuario: u.usuario, rol: u.rol, activo: u.activo !== false,
    biometriaActiva: !!u.biometriaActiva,
    passkeys: (u.passkeys || []).map(p => ({ id: p.id, dispositivo: p.dispositivo || '', creado: p.creado || '' })),
    creado: u.creado || '', creadoPor: u.creadoPor || '', ultimoAcceso: u.ultimoAcceso || '',
  };
}
/* Resuelve un usuario: SOLO la tabla hiromi_panel_usuarios. No hay maestro
 * de entorno: la primera cuenta la crea Luis en /editar (crearPrimeraCuenta)
 * y queda guardada en el archivo. */
function resolverUsuario(datos, usuario) {
  return buscarUsuario(datos, usuario);
}

/* ------------------------------ registro -------------------------------- */
/* El registro es solo de añadido: ninguna acción del panel borra una
 * entrada suelta ni edita una existente. Solo `borrarRegistro` vacía el
 * historial entero, y solo el maestro, solo después de haberlo
 * descargado (comprobante en hiromi_panel_ajustes), y la propia acción
 * de borrar queda registrada como primera entrada del historial nuevo. */
async function leerRegistro() {
  const sql = await db();
  if (!sql) throw new Error('DATABASE_URL no configurado: la base de datos Neon no está disponible.');
  const filas = await sql`SELECT fecha, usuario, accion, detalle FROM hiromi_panel_registro ORDER BY id ASC`;
  return { version: 1, entradas: filas.map(filaARegistro) };
}
async function registrar(datosUsuarios, entrada) {
  void datosUsuarios;
  const sql = await db();
  if (!sql) throw new Error('DATABASE_URL no configurado: la base de datos Neon no está disponible.');
  await sql`INSERT INTO hiromi_panel_registro (usuario, accion, detalle) VALUES (${String(entrada.usuario || '')}, ${String(entrada.accion || '')}, ${String(entrada.detalle || '')})`;
  const total = await sql`SELECT COUNT(*)::int AS n FROM hiromi_panel_registro`;
  const n = total[0] ? total[0].n : 0;
  if (n > LIMITE_REGISTRO) {
    // Límite alcanzado: ANTES de quitar nada, las entradas más antiguas
    // se COPIAN a la tabla de respaldo en la misma base de datos, y
    // solo después se quitan del historial.
    const exceso = n - LIMITE_REGISTRO;
    await sql`INSERT INTO hiromi_panel_registro_respaldo (fecha, usuario, accion, detalle)
      SELECT fecha, usuario, accion, detalle FROM hiromi_panel_registro ORDER BY id ASC LIMIT ${exceso}`;
    await sql`DELETE FROM hiromi_panel_registro WHERE id IN (SELECT id FROM hiromi_panel_registro ORDER BY id ASC LIMIT ${exceso})`;
  }
  return leerRegistro();
}
function avisoLimite(total) {
  return total >= AVISO_REGISTRO;
}

/* ------------------------- saneado de contenido ------------------------- */
function esTextoPlano(v) { return typeof v === 'string' && !/<script|javascript:|on\w+\s*=|<iframe|<object|<embed/i.test(v); }
function sanearCampoTexto(v) {
  if (typeof v !== 'string') return v;
  return v.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]*>/g, '').trim();
}
function validarContenido(nuevo, actual) {
  if (!nuevo || typeof nuevo !== 'object' || Array.isArray(nuevo)) return 'El contenido no es un objeto válido.';
  // contactoFijo: prohibido cambiarlo desde el panel (solo lectura).
  const fijoActual = JSON.stringify(actual?.contactoFijo || null);
  const fijoNuevo = JSON.stringify(nuevo.contactoFijo || null);
  if (actual && fijoActual !== 'null' && fijoNuevo !== fijoActual) {
    return 'Los datos de contacto (teléfonos, correo y dirección) no se pueden cambiar desde el panel.';
  }
  if (!Array.isArray(nuevo.servicios) || nuevo.servicios.length !== 7) return 'Tienen que ser exactamente 7 servicios.';
  // Recorrido: todo texto editable debe ser plano (sin HTML peligroso).
  const pila = [nuevo];
  while (pila.length) {
    const x = pila.pop();
    if (typeof x === 'string') { if (!esTextoPlano(x)) return 'Hay texto con HTML o código no permitido.'; }
    else if (Array.isArray(x)) pila.push(...x);
    else if (x && typeof x === 'object') pila.push(...Object.values(x));
  }
  return null;
}
function resumenCambios(nuevo, actual) {
  if (!actual) return 'Primera publicación del contenido.';
  const partes = [];
  const secciones = ['portada', 'quienesSomos', 'servicios', 'proyectos', 'valor', 'comoTrabajamos', 'reserva', 'contacto', 'medios', 'menu', 'serviciosEtiquetas', 'maquinaria', 'preguntas', 'confianza', 'actividad', 'formacion', 'resenas', 'calculadora', 'zona', 'masTextos'];
  for (const s of secciones) {
    if (JSON.stringify(nuevo[s]) !== JSON.stringify(actual[s])) partes.push(s);
  }
  return partes.length ? `Secciones cambiadas: ${partes.join(', ')}` : 'Guardado sin cambios de texto.';
}

/* --------------------------- 2FA por correo ----------------------------- */
/* Código de 6 dígitos tipo TOTP: HMAC(secreto, correo + ventana de 10 min).
 * No se almacena el código en ningún sitio; el servidor lo recalcula para
 * verificar (ventana actual y anterior). El ENVÍO por correo es aparte:
 * sin proveedor configurado, el código no se puede entregar y la doble
 * seguridad no se puede activar (ver ajustes2fa). */
function codigo2FA(ventana) {
  const h = crypto.createHmac('sha256', SECRETO || 'sin-secreto').update(`${CORREO_2FA}|${ventana}`).digest();
  const n = h.readUInt32BE(0) % 1000000;
  return String(n).padStart(6, '0');
}
function verificarCodigo2FA(codigo) {
  const ventana = Math.floor(Date.now() / CODIGO_2FA_MS);
  const c = String(codigo || '').trim();
  if (!/^\d{6}$/.test(c)) return false;
  return c === codigo2FA(ventana) || c === codigo2FA(ventana - 1);
}
function proveedorCorreoConfigurado() {
  return !!(process.env.HIROMI_PROVEEDOR_CORREO || process.env.RESEND_API_KEY || process.env.SENDGRID_API_KEY);
}
/* Gancho de envío: hoy NO hay proveedor conectado, así que devuelve false.
 * Cuando Luis active un proveedor, aquí se conecta su API con la clave de
 * entorno y se envía el código a hiromiglobal.sl@gmail.com. El código en sí
 * nunca se escribe en logs ni se devuelve al cliente. */
async function enviarCodigoPorCorreo(codigo) {
  void codigo;
  if (!proveedorCorreoConfigurado()) return { enviado: false, motivo: 'Sin proveedor de correo configurado. Activa un proveedor (variable HIROMI_PROVEEDOR_CORREO / RESEND_API_KEY) antes de activar la doble seguridad.' };
  // TODO (al activar el proveedor): enviar con su API el código a CORREO_2FA.
  return { enviado: false, motivo: 'Proveedor declarado pero envío aún no conectado en esta versión.' };
}

/* --------------------------- WebAuthn (passkey) ------------------------- */
/* Desafíos sin estado: el desafío va firmado con HMAC (usuario + reto + exp),
 * así no hace falta guardarlo en memoria entre instancias de Vercel. */
function crearDesafioFirmado(usuario, proposito) {
  const reto = b64url(crypto.randomBytes(32));
  const token = firmarToken({ proposito, u: usuario, reto, iat: Date.now(), exp: Date.now() + 5 * 60 * 1000 });
  return { reto, desafioFirmado: token };
}
function verificarDesafioFirmado(token, proposito) {
  return verificarToken(token, proposito); // devuelve { u, reto, exp } o null
}
function rpIdDe(req) {
  const host = (req.headers.host || '').split(':')[0];
  return host || 'localhost';
}
function origenEsperado(req) {
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers.host || 'localhost';
  return `${proto}://${host}`;
}
/* Decodificador CBOR mínimo (suficiente para attestationObject / authData). */
function cborDecodificar(buf, pos = { i: 0 }) {
  const b = buf[pos.i++];
  const tipo = b >> 5; const info = b & 31;
  let n;
  if (info < 24) n = info;
  else if (info === 24) n = buf[pos.i++];
  else if (info === 25) { n = buf.readUInt16BE(pos.i); pos.i += 2; }
  else if (info === 26) { n = buf.readUInt32BE(pos.i); pos.i += 4; }
  else if (info === 27) { n = Number(buf.readBigUInt64BE(pos.i)); pos.i += 8; }
  else throw new Error('CBOR no soportado');
  if (tipo === 0) return n;
  if (tipo === 1) return -1 - n;
  if (tipo === 2) { const v = buf.subarray(pos.i, pos.i + n); pos.i += n; return Buffer.from(v); }
  if (tipo === 3) { const v = buf.subarray(pos.i, pos.i + n).toString('utf8'); pos.i += n; return v; }
  if (tipo === 4) { const a = []; for (let k = 0; k < n; k++) a.push(cborDecodificar(buf, pos)); return a; }
  if (tipo === 5) { const o = {}; for (let k = 0; k < n; k++) { const kk = cborDecodificar(buf, pos); o[kk] = cborDecodificar(buf, pos); } return o; }
  if (tipo === 7) return null;
  throw new Error('CBOR: tipo no soportado');
}
function coseAPublicKeyJwk(cose) {
  // COSE_Key: 1=kty, 3=alg, -1=crv, -2=x, -3=y (EC2) / -1=n, -2=e (RSA)
  const alg = cose[3];
  if (cose[1] === 2 && alg === -7) {
    return { kty: 'EC', crv: 'P-256', x: b64url(cose[-2]), y: b64url(cose[-3]) };
  }
  if (cose[1] === 3 && alg === -257) {
    return { kty: 'RSA', n: b64url(cose[-1]), e: b64url(cose[-2]) };
  }
  throw new Error(`Algoritmo WebAuthn no soportado (alg=${alg})`);
}
function verificarFirmaWebAuthn(jwk, alg, datos, firma) {
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  if (alg === -7) return crypto.verify('sha256', datos, key, firma); // ES256
  if (alg === -257) return crypto.verify('sha256', datos, key, firma, { padding: crypto.constants.RSA_PKCS1_PADDING });
  return false;
}

/* ----------------- exportar el historial (Excel / Word / PDF) -----------
 * Sin dependencias externas: los tres archivos se construyen a mano.
 * - Excel (.xlsx): ZIP con las hojas XML mínimas (cadenas en línea).
 * - Word (.docx): ZIP con document.xml (párrafos y una tabla).
 * - PDF (.pdf): documento PDF mínimo con fuente Helvetica, líneas con
 *   salto de página. Todo el texto es el del historial: fecha y hora,
 *   usuario, acción y detalle. Nada se inventa. */
function crc32(buf) {
  let tabla = crc32.tabla;
  if (!tabla) {
    tabla = crc32.tabla = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      tabla[n] = c;
    }
  }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = tabla[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function zipCrear(archivos) {
  // archivos: [{ nombre, contenido: Buffer|string, comprimir }]
  const locales = []; const centrales = []; let offset = 0;
  for (const a of archivos) {
    const datos = Buffer.isBuffer(a.contenido) ? a.contenido : Buffer.from(a.contenido, 'utf8');
    const cuerpo = a.comprimir === false ? datos : require('zlib').deflateSync(datos);
    const metodo = a.comprimir === false ? 0 : 8;
    const crc = crc32(datos);
    const nombre = Buffer.from(a.nombre, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6);
    local.writeUInt16LE(metodo, 8); local.writeUInt16LE(0, 10); local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(cuerpo.length, 18); local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(nombre.length, 26); local.writeUInt16LE(0, 28);
    locales.push(Buffer.concat([local, nombre, cuerpo]));
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8); central.writeUInt16LE(metodo, 10); central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(cuerpo.length, 20);
    central.writeUInt32LE(datos.length, 24); central.writeUInt16LE(nombre.length, 28);
    central.writeUInt32LE(offset, 42);
    centrales.push(Buffer.concat([central, nombre]));
    offset += locales[locales.length - 1].length;
  }
  const dirInicio = offset;
  const dirTam = centrales.reduce((n, b) => n + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(centrales.length, 8); fin.writeUInt16LE(centrales.length, 10);
  fin.writeUInt32LE(dirTam, 12); fin.writeUInt32LE(dirInicio, 16);
  return Buffer.concat([...locales, ...centrales, fin]);
}
function xmlEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function fechaExportar(iso) {
  return String(iso || '').replace('T', ' ').slice(0, 19);
}
function construirXlsx(entradas) {
  const filas = entradas.map(en => [fechaExportar(en.fecha), en.usuario || '', en.accion || '', en.detalle || '']);
  const cabecera = ['Fecha y hora', 'Usuario', 'Acción', 'Qué cambió'];
  function filaXml(celdas, esCabecera) {
    return '<row>' + celdas.map(c => `<c t="inlineStr" ${esCabecera ? 's="1"' : ''}><is><t>${xmlEsc(c)}</t></is></c>`).join('') + '</row>';
  }
  const hoja = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`
    + filaXml(cabecera, true) + filas.map(f => filaXml(f, false)).join('') + `</sheetData></worksheet>`;
  return zipCrear([
    { nombre: '[Content_Types].xml', contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { nombre: '_rels/.rels', contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { nombre: 'xl/workbook.xml', contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Historial" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { nombre: 'xl/_rels/workbook.xml.rels', contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { nombre: 'xl/worksheets/sheet1.xml', contenido: hoja },
    { nombre: 'xl/styles.xml', contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
  ]);
}
function construirDocx(entradas) {
  const filas = entradas.map(en =>
    `<tr><td><p><r><t>${xmlEsc(fechaExportar(en.fecha))}</t></r></p></td><td><p><r><t>${xmlEsc(en.usuario || '')}</t></r></p></td><td><p><r><t>${xmlEsc(en.accion || '')}</t></r></p></td><td><p><r><t>${xmlEsc(en.detalle || '')}</t></r></p></td></tr>`).join('');
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>`
    + `<w:p><w:r><w:t>Historial y auditoría · Hiromi Global</w:t></w:r></w:p>`
    + `<w:p><w:r><w:t>${xmlEsc(entradas.length)} entradas · Exportado el ${xmlEsc(fechaExportar(new Date().toISOString()))}</w:t></w:r></w:p>`
    + `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/></w:tblPr>`
    + `<tr><td><p><r><t>Fecha y hora</t></r></p></td><td><p><r><t>Usuario</t></r></p></td><td><p><r><t>Acción</t></r></p></td><td><p><r><t>Qué cambió</t></r></p></td></tr>`
    + filas + `</w:tbl></w:body></w:document>`;
  return zipCrear([
    { nombre: '[Content_Types].xml', contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>` },
    { nombre: '_rels/.rels', contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { nombre: 'word/document.xml', contenido: doc },
  ]);
}
function construirPdf(entradas) {
  // PDF mínimo: una fuente Helvetica, texto por líneas, salto de página.
  const lineas = [`Historial y auditoria · Hiromi Global`, `${entradas.length} entradas · Exportado el ${fechaExportar(new Date().toISOString())}`, ''];
  for (const en of entradas) {
    lineas.push(`${fechaExportar(en.fecha)} · ${en.usuario || ''} · ${en.accion || ''}`);
    const detalle = String(en.detalle || '');
    for (let i = 0; i < detalle.length; i += 95) lineas.push('  ' + detalle.slice(i, i + 95));
    lineas.push('');
  }
  const porPagina = 45;
  const paginas = [];
  for (let i = 0; i < lineas.length; i += porPagina) paginas.push(lineas.slice(i, i + porPagina));
  if (!paginas.length) paginas.push(['Sin entradas en el historial.']);
  const objetos = [];
  let idxPagina = 3;
  const hijos = [];
  const contenidos = [];
  for (const p of paginas) {
    hijos.push(`${idxPagina} 0 R`);
    const texto = p.map((l, i) => `BT /F1 10 Tf 40 ${770 - i * 16} Td (${l.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/[^\x20-\x7E]/g, '?')}) Tj ET`).join('\n');
    contenidos.push({ pagina: idxPagina, contenido: idxPagina + 1, texto });
    idxPagina += 2;
  }
  const totalObj = 2 + paginas.length * 2;
  objetos[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objetos[2] = `<< /Type /Pages /Kids [${hijos.join(' ')}] /Count ${paginas.length} >>`;
  for (const c of contenidos) {
    objetos[c.pagina] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${totalObj + 1} 0 R >> >> /Contents ${c.contenido} 0 R >>`;
    objetos[c.contenido] = `<< /Length ${Buffer.byteLength(c.texto, 'utf8')} >>\nstream\n${c.texto}\nendstream`;
  }
  objetos[totalObj + 1] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`;
  const partes = ['%PDF-1.4'];
  const offsets = [0];
  for (let i = 1; i <= totalObj + 1; i++) {
    offsets[i] = Buffer.byteLength(partes.join('\n') + '\n', 'utf8');
    partes.push(`${i} 0 obj\n${objetos[i]}\nendobj`);
  }
  const xrefPos = Buffer.byteLength(partes.join('\n') + '\n', 'utf8');
  let xref = `xref\n0 ${totalObj + 2}\n0000000000 65535 f \n`;
  for (let i = 1; i <= totalObj + 1; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${totalObj + 2} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(partes.join('\n') + '\n' + xref, 'utf8');
}

/* ------------------------------ handler --------------------------------- */
module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.searchParams.get('accion') === 'ping') return json(res, 200, { ok: true, accion: 'ping' });
      return json(res, 405, { ok: false, error: 'Usa POST con { accion }.' });
    }
    if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'Método no permitido.' });
    const body = await leerBody(req);
    if (body.__bodyInvalido) return json(res, 400, { ok: false, error: 'JSON no válido.' });
    const accion = body.accion;
    const ip = ipDe(req);

    /* ---------- estado público: ¿hay cuentas? ¿falta configuración? ----------
     * Sin auth: la página /editar lo llama al cargar para saber qué pantalla
     * mostrar (crear la primera cuenta, o solo el portal de entrada). Si
     * falta HIROMI_ADMIN_SECRETO o DATABASE_URL, lo dice con sus nombres:
     * sin ellos el panel no puede funcionar y no se inventa ningún valor. */
    if (accion === 'estado') {
      const faltan = configFaltante();
      if (faltan.length) {
        return json(res, 200, { ok: true, configurado: false, faltan, hayCuentas: false, mensaje: `Falta configurar en Vercel: ${faltan.join(' y ')}.` });
      }
      // Probar la base de datos de verdad: que responda, no solo que la
      // variable exista. Si Neon no responde, el panel lo dice aquí, en
      // vez de fallar después con "Error del servidor" al crear la cuenta.
      try {
        const sqlEstado = await db();
        if (!sqlEstado) throw new Error('sin DATABASE_URL');
        await sqlEstado`SELECT 1 AS uno`;
      } catch (e) {
        return json(res, 200, { ok: true, configurado: false, faltan: ['DATABASE_URL'], hayCuentas: false, mensaje: 'La base de datos Neon no responde (DATABASE_URL). Sin ella no se puede crear la cuenta ni entrar.' });
      }
      const datosEstado = await cargarUsuarios();
      const regEstado = await leerRegistro().catch(() => ({ entradas: [] }));
      const totalReg = regEstado.entradas.length;
      return json(res, 200, {
        ok: true, configurado: true, faltan: [], hayCuentas: datosEstado.usuarios.length > 0,
        moderacionResenas: datosEstado.ajustes ? datosEstado.ajustes.moderacionResenas !== false : true,
        registroTotal: totalReg, registroLimite: LIMITE_REGISTRO, registroAviso: avisoLimite(totalReg),
        registroMensaje: avisoLimite(totalReg)
          ? `El historial tiene ${totalReg} de ${LIMITE_REGISTRO} entradas. Descárgalo en Excel, Word o PDF y después bórralo desde dentro del panel para liberar espacio.`
          : '',
      });
    }

    /* Sin la configuración, ninguna otra acción puede funcionar: se dice
     * claro qué variable falta y por qué, en vez de un error genérico. */
    {
      const faltan = configFaltante();
      if (faltan.length) {
        return json(res, 503, { ok: false, error: `El panel aún no está activado: falta configurar en Vercel ${faltan.join(' y ')}.${faltan.includes('HIROMI_ADMIN_SECRETO') ? ' HIROMI_ADMIN_SECRETO es el secreto con el que se firman las sesiones.' : ''}${faltan.includes('DATABASE_URL') ? ' DATABASE_URL es la base de datos Neon donde viven las cuentas, la auditoría y los ajustes del panel.' : ''}` });
      }
    }

    /* ---------- crear la PRIMERA cuenta (maestro), solo si no hay ninguna ----------
     * La crea Luis mismo en /editar: ID + contraseña + repetir contraseña.
     * Solo funciona mientras no haya ningún usuario en la base de datos; en
     * cuanto existe la primera, devuelve 409 y /editar ya solo muestra el
     * portal de entrada. Nadie puede registrarse solo desde fuera. */
    if (accion === 'crearPrimeraCuenta') {
      const usuario = String(body.usuario || '').trim();
      const contrasena = String(body.contrasena || '');
      const repetir = String(body.repetirContrasena || '');
      if (!usuario || !contrasena) return json(res, 400, { ok: false, error: 'Faltan el ID y la contraseña.' });
      if (estaBloqueado(usuario, ip)) return json(res, 429, { ok: false, error: 'Demasiados intentos. Espera 15 minutos.' });
      if (!/^[a-z0-9._-]{3,32}$/i.test(usuario)) return json(res, 400, { ok: false, error: 'El ID debe tener entre 3 y 32 caracteres: letras, números, punto, guion o guion bajo.' });
      if (!contrasenaValida(contrasena)) { registrarFallo(usuario, ip); return json(res, 400, { ok: false, error: 'La contraseña debe tener al menos 8 caracteres.' }); }
      if (contrasena !== repetir) { registrarFallo(usuario, ip); return json(res, 400, { ok: false, error: 'Las contraseñas no coinciden.' }); }
      const datosPrimera = await cargarUsuarios();
      if (datosPrimera.usuarios.length > 0) return json(res, 409, { ok: false, error: 'Ya existe una cuenta. Desde aquí ya solo se puede entrar con el ID; las cuentas nuevas las crea el maestro desde dentro del panel.' });
      datosPrimera.usuarios.push({
        usuario, rol: 'maestro', activo: true, hashScrypt: hashContrasena(contrasena),
        biometriaActiva: false, passkeys: [], creado: ahoraISO(), creadoPor: usuario, ultimoAcceso: ahoraISO(),
      });
      await guardarUsuarios(datosPrimera);
      await registrar(datosPrimera, { usuario, accion: 'crear-primera-cuenta', detalle: `Primera cuenta (maestro) creada desde /editar por ${usuario}. A partir de aquí, solo el maestro crea cuentas desde dentro del panel.` });
      limpiarIntentos(usuario, ip);
      return json(res, 200, { ok: true, token: tokenSesion(usuario, 'maestro'), usuario, rol: 'maestro', mensaje: `Cuenta ${usuario} creada y guardada. Ya puedes entrar al panel.` });
    }

    /* ---------- login con contraseña ---------- */
    if (accion === 'login') {
      const usuario = String(body.usuario || '').trim();
      const contrasena = String(body.contrasena || '');
      if (!usuario || !contrasena) return json(res, 400, { ok: false, error: 'Faltan el ID y la contraseña.' });
      if (estaBloqueado(usuario, ip)) return json(res, 429, { ok: false, error: 'Demasiados intentos. Espera 15 minutos.' });
      const datos = await cargarUsuarios();
      /* Sin cuentas no hay a quién entrar: no es "ID incorrecto" ni
       * sesión caducada; toca crear la primera cuenta en /editar. */
      if (datos.usuarios.length === 0) return json(res, 409, { ok: false, error: 'Aún no hay ninguna cuenta creada. Crea la primera cuenta en esta misma página, en "Crea tu cuenta".' });
      const u = resolverUsuario(datos, usuario);
      if (!u || u.activo === false || !verificarContrasena(contrasena, u.hashScrypt)) {
        const bloqueado = registrarFallo(usuario, ip);
        return json(res, 401, { ok: false, error: bloqueado ? 'Demasiados intentos. Espera 15 minutos.' : 'ID o contraseña incorrectos.' });
      }
      limpiarIntentos(usuario, ip);
      // Doble seguridad: si está activa, la contraseña solo da un pre-token.
      if (datos.ajustes?.dobleSeguridadActiva) {
        const pre = firmarToken({ proposito: 'pre2fa', u: u.usuario, rol: u.rol, iat: Date.now(), exp: Date.now() + CODIGO_2FA_MS });
        const envio = await enviarCodigoPorCorreo(codigo2FA(Math.floor(Date.now() / CODIGO_2FA_MS)));
        if (!envio.enviado) return json(res, 503, { ok: false, error: `La doble seguridad está activa pero el correo no se pudo enviar: ${envio.motivo}` });
        return json(res, 200, { ok: true, requiere2fa: true, preToken: pre, correo: CORREO_2FA });
      }
      await tocarUltimoAcceso(datos, u);
      // Entrada registrada en la auditoría en el momento: quién entró,
      // cuándo y cómo (contraseña). Sin esto, el historial solo sabría
      // qué se editó, no quién entró al panel.
      await registrar(datos, { usuario: u.usuario, accion: 'entrada', detalle: `Entrada al panel con contraseña (IP ${ip}).` });
      return json(res, 200, { ok: true, token: tokenSesion(u.usuario, u.rol), usuario: u.usuario, rol: u.rol });
    }

    /* ---------- segundo paso 2FA ---------- */
    if (accion === 'login2fa') {
      const pre = verificarToken(body.preToken, 'pre2fa');
      if (!pre) return json(res, 401, { ok: false, error: 'El paso anterior caducó. Vuelve a entrar con tu contraseña.' });
      if (!verificarCodigo2FA(body.codigo)) return json(res, 401, { ok: false, error: 'Código incorrecto o caducado (vale 10 minutos).' });
      const datos = await cargarUsuarios();
      const u = resolverUsuario(datos, pre.u);
      if (!u || u.activo === false) return json(res, 401, { ok: false, error: 'Usuario no activo.' });
      await tocarUltimoAcceso(datos, u);
      await registrar(datos, { usuario: u.usuario, accion: 'entrada', detalle: `Entrada al panel con contraseña + código de doble seguridad (IP ${ip}).` });
      return json(res, 200, { ok: true, token: tokenSesion(u.usuario, u.rol), usuario: u.usuario, rol: u.rol });
    }

    /* ---------- WebAuthn: reto para registrar o entrar ----------
     * Entrada principal: SOLO el ID + la llave del dispositivo (huella o
     * rostro). No pide contraseña: el reto se pide con el ID y el
     * dispositivo responde con su passkey; el desbloqueo (huella, rostro,
     * PIN, patrón o contraseña del dispositivo) lo hace el sistema. */
    if (accion === 'webauthnReto') {
      const proposito = body.proposito === 'registro' ? 'webauthn-registro' : 'webauthn-login';
      const usuario = String(body.usuario || '').trim();
      if (!usuario) return json(res, 400, { ok: false, error: 'Falta el ID de usuario.' });
      const datos = await cargarUsuarios();
      /* Sin cuentas no hay huella/rostro que usar: no es "usuario no
       * encontrado"; toca crear la primera cuenta en /editar. */
      if (datos.usuarios.length === 0) return json(res, 409, { ok: false, error: 'Aún no hay ninguna cuenta creada. Crea la primera cuenta en esta misma página, en "Crea tu cuenta".' });
      const u = resolverUsuario(datos, usuario);
      if (!u || u.activo === false) return json(res, 404, { ok: false, error: 'Usuario no encontrado o no activo.' });
      if (!u.biometriaActiva) return json(res, 403, { ok: false, error: 'La biometría no está activada para este usuario. El maestro debe activarla en el panel; mientras tanto, entra con contraseña.' });
      const { reto, desafioFirmado } = crearDesafioFirmado(u.usuario, proposito);
      const resp = { ok: true, reto, desafioFirmado, rpId: rpIdDe(req), usuario: u.usuario };
      if (proposito === 'webauthn-login') {
        resp.permitidas = (u.passkeys || []).map(p => ({ id: p.id, tipo: 'public-key' }));
        if (!resp.permitidas.length) return json(res, 400, { ok: false, error: 'No hay ninguna huella/rostro registrado en este usuario. Regístralo primero desde dentro del panel.' });
      }
      return json(res, 200, resp);
    }

    /* ---------- WebAuthn: registrar huella/rostro en este dispositivo ---------- */
    if (accion === 'webauthnRegistrar') {
      const sesion = verificarToken(body.token, 'sesion');
      if (!sesion) return json(res, 401, { ok: false, error: 'Sesión caducada. Vuelve a entrar.' });
      const desafio = verificarDesafioFirmado(body.desafioFirmado, 'webauthn-registro');
      if (!desafio || desafio.u.toLowerCase() !== String(sesion.u).toLowerCase()) return json(res, 400, { ok: false, error: 'Desafío no válido o caducado. Repite el registro.' });
      const datos = await cargarUsuarios();
      const u = buscarUsuario(datos, sesion.u);
      if (!u) return json(res, 400, { ok: false, error: 'Usuario no encontrado. La cuenta tiene que existir en la base de datos.' });
      if (!u.biometriaActiva) return json(res, 403, { ok: false, error: 'La biometría no está activada para este usuario.' });
      let atest;
      try { atest = JSON.parse(Buffer.from(String(body.attestation || ''), 'base64').toString('utf8')); } catch (e) { return json(res, 400, { ok: false, error: 'Respuesta del dispositivo no válida.' }); }
      // Verificación básica: clientData (reto + origen) y attestationObject.
      const clientData = JSON.parse(deB64url(atest.response.clientDataJSON).toString('utf8'));
      if (clientData.type !== 'webauthn.create' || b64url(deB64url(clientData.challenge)) !== desafio.reto || clientData.origin !== origenEsperado(req)) {
        return json(res, 400, { ok: false, error: 'La respuesta del dispositivo no coincide con este sitio o este intento.' });
      }
      const attObj = cborDecodificar(deB64url(atest.response.attestationObject));
      const authData = Buffer.from(attObj.authData);
      const rpHash = authData.subarray(0, 32);
      if (!rpHash.equals(crypto.createHash('sha256').update(rpIdDe(req)).digest())) return json(res, 400, { ok: false, error: 'El identificador del sitio no coincide.' });
      const credIdLen = authData.readUInt16BE(53);
      const credId = b64url(authData.subarray(55, 55 + credIdLen));
      const cose = cborDecodificar(authData.subarray(55 + credIdLen));
      let jwk; let alg = cose[3];
      try { jwk = coseAPublicKeyJwk(cose); } catch (e) { return json(res, 400, { ok: false, error: e.message }); }
      u.passkeys = u.passkeys || [];
      if (!u.passkeys.some(p => p.id === credId)) {
        u.passkeys.push({ id: credId, alg, jwk, contador: 0, dispositivo: String(body.dispositivo || 'Este dispositivo'), creado: ahoraISO() });
      }
      await guardarUsuarios(datos);
      await registrar(datos, { usuario: sesion.u, accion: 'biometria-registrada', detalle: `Huella/rostro registrado en este dispositivo (${String(body.dispositivo || 'sin nombre')}). Solo guarda el identificador y la clave pública, nunca la huella ni el rostro.` });
      return json(res, 200, { ok: true, mensaje: 'Huella/rostro registrado en este dispositivo. Ya puedes entrar con biometría.' });
    }

    /* ---------- WebAuthn: entrar con huella/rostro ---------- */
    if (accion === 'webauthnLogin') {
      let asercion;
      try { asercion = JSON.parse(Buffer.from(String(body.assertion || ''), 'base64').toString('utf8')); } catch (e) { return json(res, 400, { ok: false, error: 'Respuesta del dispositivo no válida.' }); }
      const desafio = verificarDesafioFirmado(body.desafioFirmado, 'webauthn-login');
      if (!desafio) return json(res, 400, { ok: false, error: 'Desafío caducado. Repite el intento.' });
      const datos = await cargarUsuarios();
      const u = resolverUsuario(datos, desafio.u);
      if (!u || u.activo === false || !u.biometriaActiva) return json(res, 403, { ok: false, error: 'La biometría no está activada para este usuario.' });
      const cred = (u.passkeys || []).find(p => p.id === asercion.id);
      if (!cred) return json(res, 401, { ok: false, error: 'Este dispositivo no está registrado para este usuario.' });
      const clientData = JSON.parse(deB64url(asercion.response.clientDataJSON).toString('utf8'));
      if (clientData.type !== 'webauthn.get' || b64url(deB64url(clientData.challenge)) !== desafio.reto || clientData.origin !== origenEsperado(req)) {
        return json(res, 400, { ok: false, error: 'La respuesta del dispositivo no coincide con este sitio o este intento.' });
      }
      const authData = deB64url(asercion.response.authenticatorData);
      const rpHash = authData.subarray(0, 32);
      if (!rpHash.equals(crypto.createHash('sha256').update(rpIdDe(req)).digest())) return json(res, 400, { ok: false, error: 'El identificador del sitio no coincide.' });
      const firma = deB64url(asercion.response.signature);
      const datosFirmados = Buffer.concat([authData, crypto.createHash('sha256').update(deB64url(asercion.response.clientDataJSON)).digest()]);
      if (!verificarFirmaWebAuthn(cred.jwk, cred.alg, datosFirmados, firma)) return json(res, 401, { ok: false, error: 'La firma biométrica no es válida.' });
      await tocarUltimoAcceso(datos, u);
      await registrar(datos, { usuario: u.usuario, accion: 'entrada', detalle: `Entrada al panel con huella/rostro de este dispositivo (IP ${ip}).` });
      return json(res, 200, { ok: true, token: tokenSesion(u.usuario, u.rol), usuario: u.usuario, rol: u.rol });
    }

    /* ---------- Sesión: comprobar y renovar (sin volver a pedir datos) ---------- */
    if (accion === 'sesion' || accion === 'renovarSesion') {
      const s = verificarToken(body.token, 'sesion');
      if (!s) return json(res, 401, { ok: false, error: 'Sesión caducada o no válida. Vuelve a entrar.' });
      const datosS = await cargarUsuarios();
      const uS = resolverUsuario(datosS, s.u);
      if (!uS || uS.activo === false) return json(res, 401, { ok: false, error: 'Usuario no activo.' });
      if (accion === 'sesion') {
        return json(res, 200, { ok: true, usuario: uS.usuario, rol: uS.rol, expira: null, caduca: false });
      }
      // renovarSesion: devuelve un token nuevo, también sin caducidad.
      return json(res, 200, { ok: true, token: tokenSesion(uS.usuario, uS.rol), usuario: uS.usuario, rol: uS.rol });
    }

    /* ---------- resto de acciones: requieren sesión ---------- */
    const sesion = verificarToken(body.token, 'sesion');
    if (!sesion) return json(res, 401, { ok: false, error: 'Sesión caducada o no válida. Vuelve a entrar.' });
    const esMaestro = sesion.rol === 'maestro';
    const datos = await cargarUsuarios();
    const yo = resolverUsuario(datos, sesion.u);
    if (!yo || yo.activo === false) return json(res, 401, { ok: false, error: 'Usuario no activo.' });

    if (accion === 'contenido') {
      const f = await ghLeer('contenido.json');
      if (!f) return json(res, 404, { ok: false, error: 'contenido.json aún no existe en el repo.' });
      return json(res, 200, { ok: true, contenido: JSON.parse(f.contenido), usuario: sesion.u, rol: sesion.rol });
    }

    if (accion === 'guardar') {
      const actual = await ghLeer('contenido.json');
      const actualObj = actual ? JSON.parse(actual.contenido) : null;
      const error = validarContenido(body.contenido, actualObj);
      if (error) return json(res, 400, { ok: false, error });
      const nuevo = { ...body.contenido, actualizado: ahoraISO(), actualizadoPor: sesion.u };
      await ghEscribir('contenido.json', JSON.stringify(nuevo, null, 2) + '\n', `Panel: ${sesion.u} actualiza el contenido`);
      await registrar(datos, { usuario: sesion.u, accion: 'guardar-contenido', detalle: body.resumen || resumenCambios(nuevo, actualObj) });
      return json(res, 200, { ok: true, mensaje: 'Contenido publicado. Vercel redesplegará la web solo en unos instantes.', contenido: nuevo });
    }

    if (accion === 'media') {
      const ruta = String(body.ruta || '');
      const nombreArchivo = String(body.nombre || '');
      const ext = '.' + (nombreArchivo.split('.').pop() || '').toLowerCase();
      const esImagen = !!TIPOS_IMAGEN[ext];
      const esVideo = !!TIPOS_VIDEO[ext];
      if (!esImagen && !esVideo) return json(res, 400, { ok: false, error: 'Solo se permiten imágenes jpg/png/webp y vídeos mp4/webm.' });
      if (!MEDIOS_PERMITIDOS.has(ruta)) return json(res, 400, { ok: false, error: 'Esa ruta de imagen no está en la lista de medios de la web. Solo se sustituye el archivo en su misma ruta, nunca se crea una nueva.' });
      if (!ruta.endsWith('/' + nombreArchivo) && ruta !== `assets/${nombreArchivo}`) {
        // La ruta debe coincidir con el nombre: se sustituye el mismo archivo.
        if (!MEDIOS_PERMITIDOS.has(`assets/${nombreArchivo}`)) return json(res, 400, { ok: false, error: 'El nombre del archivo no coincide con su ruta en la web.' });
      }
      const binario = Buffer.from(String(body.base64 || ''), 'base64');
      if (!binario.length) return json(res, 400, { ok: false, error: 'Archivo vacío.' });
      const limite = esImagen ? MAX_IMAGEN_BYTES : MAX_VIDEO_BYTES;
      if (binario.length > limite) return json(res, 413, { ok: false, error: esImagen ? 'La imagen pesa más de 5 MB. Comprímela y vuelve a subirla.' : 'El vídeo pesa más de 20 MB.' });
      const rutaFinal = MEDIOS_PERMITIDOS.has(ruta) ? ruta : `assets/${nombreArchivo}`;
      // 1) Escribir el mismo archivo en cada tamaño jpg de su familia (900 y
      // 1600) para que el srcset no mezcle la foto nueva con la antigua.
      const familia = (body.familiaJpg || [rutaFinal]).filter(r => MEDIOS_PERMITIDOS.has(r));
      for (const r of familia) await ghEscribir(r, binario.toString('base64'), `Panel: ${sesion.u} sustituye ${r}`, true);
      // 2) Eliminar las variantes webp/avif de esa familia: el <picture> cae
      // al jpg nuevo. Si no se borraran, el navegador seguiría viendo la
      // foto ANTIGUA en webp. El marco y el recorte no cambian: es el mismo
      // <img> con el mismo CSS, solo cambia el archivo.
      let eliminadas = 0;
      for (const v of (body.variantesAEliminar || [])) {
        if (VARIANTES_ELIMINABLES.has(v) && (await ghBorrar(v, `Panel: ${sesion.u} retira variante ${v} al sustituir la foto`))) eliminadas++;
      }
      await registrar(datos, { usuario: sesion.u, accion: 'subir-media', detalle: `Sustituida ${rutaFinal} (${(binario.length / 1024).toFixed(0)} KB, misma ruta y mismo marco; variantes webp/avif retiradas: ${eliminadas}).` });
      return json(res, 200, { ok: true, mensaje: `Imagen/vídeo publicado en ${rutaFinal}. La posición, el tamaño, el recorte y el marco no han cambiado.`, ruta: rutaFinal, variantesRetiradas: eliminadas });
    }

    if (accion === 'registro') {
      const reg = await leerRegistro();
      const total = reg.entradas.length;
      return json(res, 200, {
        ok: true, entradas: reg.entradas.slice().reverse(),
        total, limite: LIMITE_REGISTRO, aviso: avisoLimite(total),
        mensajeAviso: avisoLimite(total)
          ? `El historial tiene ${total} de ${LIMITE_REGISTRO} entradas. Descárgalo en Excel, Word o PDF y después bórralo desde dentro del panel para liberar espacio. Si llega al límite sin borrarlo, el servidor guarda antes una copia de respaldo de las entradas más antiguas y solo después las quita.`
          : '',
      });
    }

    /* Descargar el historial en Excel (.xlsx), Word (.docx) o PDF.
     * Cualquier usuario que haya entrado puede descargarlo; la descarga
     * queda registrada y guarda un comprobante (fecha, formato y número
     * de entradas) en la tabla hiromi_panel_ajustes: ese comprobante es lo que
     * permite borrar el historial después. Sin descarga previa, el
     * borrado se rechaza. */
    if (accion === 'exportarRegistro') {
      const formato = String(body.formato || '').toLowerCase();
      if (!['xlsx', 'docx', 'pdf'].includes(formato)) return json(res, 400, { ok: false, error: 'Formato no válido. Elige Excel, Word o PDF.' });
      const reg = await leerRegistro();
      const entradas = reg.entradas.slice();
      const fecha = new Date().toISOString().slice(0, 10);
      let archivo; let nombre; let mime;
      if (formato === 'xlsx') { archivo = construirXlsx(entradas); nombre = `hiromi-historial-${fecha}.xlsx`; mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; }
      else if (formato === 'docx') { archivo = construirDocx(entradas); nombre = `hiromi-historial-${fecha}.docx`; mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'; }
      else { archivo = construirPdf(entradas); nombre = `hiromi-historial-${fecha}.pdf`; mime = 'application/pdf'; }
      const hash = crypto.createHash('sha256').update(archivo).digest('hex').slice(0, 16);
      // Primero se registra la propia descarga y DESPUÉS se guarda el
      // comprobante con el total ya actualizado: si el comprobante se
      // guardara antes, el historial tendría una entrada más que el
      // comprobante y el borrado se rechazaría siempre.
      const regTrasExport = await registrar(datos, { usuario: sesion.u, accion: 'exportar-historial', detalle: `Historial descargado en ${formato.toUpperCase()} (${entradas.length} entradas, archivo ${nombre}). A partir de aquí se puede borrar el historial desde dentro del panel.` });
      datos.ajustes = datos.ajustes || {};
      datos.ajustes.ultimaExportacionRegistro = { fecha: ahoraISO(), formato, entradas: regTrasExport.entradas.length, hash, por: sesion.u };
      await guardarUsuarios(datos);
      return json(res, 200, { ok: true, nombre, mime, base64: archivo.toString('base64'), entradas: entradas.length, mensaje: `Historial descargado en ${formato.toUpperCase()} (${entradas.length} entradas). Ya puedes borrarlo desde dentro si quieres liberar espacio.` });
    }

    /* Borrar TODO el historial y la auditoría. Solo el maestro, y solo
     * DESPUÉS de haberlo descargado: el servidor exige el comprobante
     * de la última descarga (mismo número de entradas o más, de los
     * últimos 7 días). El borrado mismo queda registrado como primera
     * entrada del historial nuevo: quién lo borró, cuándo y cuántas
     * entradas tenía la copia descargada. */
    if (accion === 'borrarRegistro') {
      if (!esMaestro) return json(res, 403, { ok: false, error: 'Solo el maestro puede borrar el historial.' });
      if (body.confirmar !== true && body.confirmar !== 'si') return json(res, 400, { ok: false, error: 'Para borrar el historial tienes que confirmar que ya lo descargaste.' });
      const comp = datos.ajustes && datos.ajustes.ultimaExportacionRegistro;
      const regActual = await leerRegistro();
      const totalActual = regActual.entradas.length;
      if (!comp) return json(res, 400, { ok: false, error: 'Primero descarga el historial en Excel, Word o PDF. Sin esa descarga, el historial no se puede borrar.' });
      const edadMs = Date.now() - Date.parse(comp.fecha || 0);
      if (!comp.fecha || isNaN(edadMs) || edadMs > 7 * 24 * 60 * 60 * 1000) return json(res, 400, { ok: false, error: 'La última descarga tiene más de 7 días. Descarga el historial otra vez en Excel, Word o PDF y después bórralo.' });
      if ((comp.entradas || 0) < totalActual) return json(res, 400, { ok: false, error: `Desde la última descarga entraron ${totalActual - (comp.entradas || 0)} entradas nuevas. Descarga el historial otra vez en Excel, Word o PDF y después bórralo.` });
      const sqlBorrar = await db();
      await sqlBorrar`DELETE FROM hiromi_panel_registro`;
      await registrar(datos, { usuario: sesion.u, accion: 'borrar-historial', detalle: `Historial borrado por el maestro después de descargarlo en ${String(comp.formato || '').toUpperCase()} el ${fechaExportar(comp.fecha)} (${comp.entradas} entradas guardadas en la descarga). El historial empieza de nuevo desde aquí.` });
      return json(res, 200, { ok: true, mensaje: `Historial borrado (${totalActual} entradas). La copia descargada en ${String(comp.formato || '').toUpperCase()} es la que guarda todo lo anterior.` });
    }

    /* ---------- gestión de usuarios: SOLO maestro, sin límite ---------- */
    if (accion === 'usuarios') {
      if (!esMaestro) return json(res, 403, { ok: false, error: 'Solo el maestro puede ver y gestionar usuarios.' });
      return json(res, 200, { ok: true, usuarios: datos.usuarios.map(usuarioPublico), ajustes: datos.ajustes });
    }

    if (accion === 'crearUsuario') {
      if (!esMaestro) return json(res, 403, { ok: false, error: 'Solo el maestro puede crear usuarios.' });
      const nuevoId = String(body.usuario || '').trim();
      const contrasena = String(body.contrasena || '');
      const repetir = String(body.repetirContrasena || '');
      if (!/^[a-z0-9._-]{3,32}$/i.test(nuevoId)) return json(res, 400, { ok: false, error: 'El ID debe tener entre 3 y 32 caracteres: letras, números, punto, guion o guion bajo.' });
      if (!contrasenaValida(contrasena)) return json(res, 400, { ok: false, error: 'La contraseña debe tener al menos 8 caracteres.' });
      if (contrasena !== repetir) return json(res, 400, { ok: false, error: 'Las contraseñas no coinciden.' });
      if (buscarUsuario(datos, nuevoId)) return json(res, 409, { ok: false, error: 'Ese ID ya existe. Elige otro ID.' });
      const rol = body.rol === 'maestro' ? 'maestro' : 'editor';
      if (rol === 'maestro' && datos.usuarios.some(u => u.rol === 'maestro')) {
        return json(res, 400, { ok: false, error: 'Ya hay un maestro. Solo puede haber un maestro; los demás son editores.' });
      }
      datos.usuarios.push({
        usuario: nuevoId, rol, activo: true, hashScrypt: hashContrasena(contrasena),
        biometriaActiva: false, passkeys: [], creado: ahoraISO(), creadoPor: sesion.u, ultimoAcceso: '',
      });
      await guardarUsuarios(datos);
      await registrar(datos, { usuario: sesion.u, accion: 'crear-usuario', detalle: `Creado el usuario ${nuevoId} con rol ${rol}. Puede editar contenido y medios.` });
      return json(res, 200, { ok: true, mensaje: `Usuario ${nuevoId} creado. Entra con ese ID y su contraseña.` });
    }

    if (accion === 'revocarUsuario' || accion === 'reactivarUsuario') {
      if (!esMaestro) return json(res, 403, { ok: false, error: 'Solo el maestro puede revocar o reactivar usuarios.' });
      const objetivo = buscarUsuario(datos, body.usuario);
      if (!objetivo) return json(res, 404, { ok: false, error: 'Usuario no encontrado.' });
      if (String(objetivo.usuario).toLowerCase() === String(sesion.u).toLowerCase()) return json(res, 400, { ok: false, error: 'No puedes revocarte a ti mismo.' });
      objetivo.activo = accion === 'reactivarUsuario';
      await guardarUsuarios(datos);
      await registrar(datos, { usuario: sesion.u, accion: accion === 'revocarUsuario' ? 'revocar-usuario' : 'reactivar-usuario', detalle: `${objetivo.usuario} -> activo=${objetivo.activo}. Efecto inmediato.` });
      return json(res, 200, { ok: true, mensaje: objetivo.activo ? `${objetivo.usuario} reactivado.` : `${objetivo.usuario} revocado. Ya no puede entrar.` });
    }

    /* Eliminar una cuenta PARA SIEMPRE (no es lo mismo que bloquear):
     * bloquear = no puede entrar, pero se puede reactivar; eliminar =
     * la cuenta desaparece y no vuelve. Solo el maestro. No se puede
     * eliminar uno mismo ni al maestro (si no, nadie mandaría en el
     * panel). Queda apuntado en el Historial. */
    if (accion === 'eliminarUsuario') {
      if (!esMaestro) return json(res, 403, { ok: false, error: 'Solo el maestro puede eliminar usuarios.' });
      const objetivo = buscarUsuario(datos, body.usuario);
      if (!objetivo) return json(res, 404, { ok: false, error: 'Usuario no encontrado.' });
      if (String(objetivo.usuario).toLowerCase() === String(sesion.u).toLowerCase()) return json(res, 400, { ok: false, error: 'No puedes eliminarte a ti mismo. Para salir, usa Cerrar sesión en Seguridad.' });
      if (objetivo.rol === 'maestro') return json(res, 400, { ok: false, error: 'No se puede eliminar la cuenta del maestro: si no, nadie mandaría en el panel.' });
      const sqlDel = await db();
      await sqlDel`DELETE FROM hiromi_panel_usuarios WHERE lower(usuario) = ${String(objetivo.usuario).toLowerCase()}`;
      datos.usuarios = datos.usuarios.filter(u => String(u.usuario || '').toLowerCase() !== String(objetivo.usuario).toLowerCase());
      await registrar(datos, { usuario: sesion.u, accion: 'eliminar-usuario', detalle: `Cuenta ${objetivo.usuario} eliminada para siempre por el maestro.` });
      return json(res, 200, { ok: true, mensaje: `${objetivo.usuario} eliminado para siempre.` });
    }

    /* Verificar MI contraseña sin cambiar nada: es el respaldo de la
     * llave de seguridad. Antes de una acción sensible (crear cuenta,
     * cambiar ID o contraseña, bloquear o eliminar a alguien), el panel
     * pide la huella/rostro; si falla o se te olvida, aquí se comprueba
     * la contraseña y sigues. No crea sesión nueva ni cambia nada. */
    if (accion === 'verificarClave') {
      const yo = buscarUsuario(datos, sesion.u);
      if (!yo) return json(res, 404, { ok: false, error: 'Usuario no encontrado.' });
      if (!verificarContrasena(String(body.contrasena || ''), yo.hashScrypt)) return json(res, 401, { ok: false, error: 'Contraseña incorrecta.' });
      await registrar(datos, { usuario: sesion.u, accion: 'verificar-clave', detalle: 'Contraseña comprobada antes de una acción sensible (sin cambiar nada).' });
      return json(res, 200, { ok: true, mensaje: 'Contraseña correcta.' });
    }

    /* Cambiar contraseña SIN pedir la actual: solo la nueva y repetirla.
     * Cada uno cambia la suya; el maestro, además, puede cambiar la de
     * cualquier cuenta desde dentro del panel (pestaña Usuarios). */
    if (accion === 'cambiarContrasena') {
      const objetivoId = String(body.usuario || sesion.u);
      const esPropia = objetivoId.toLowerCase() === String(sesion.u).toLowerCase();
      if (!esPropia && !esMaestro) return json(res, 403, { ok: false, error: 'Solo puedes cambiar tu propia contraseña. La de otra cuenta la cambia el maestro desde dentro del panel.' });
      const nueva = String(body.nueva || '');
      const repetir = String(body.repetirNueva || '');
      if (!contrasenaValida(nueva)) return json(res, 400, { ok: false, error: 'La contraseña nueva debe tener al menos 8 caracteres.' });
      if (nueva !== repetir) return json(res, 400, { ok: false, error: 'Las contraseñas nuevas no coinciden.' });
      const objetivo = buscarUsuario(datos, objetivoId);
      if (!objetivo) return json(res, 404, { ok: false, error: 'Usuario no encontrado.' });
      objetivo.hashScrypt = hashContrasena(nueva);
      await guardarUsuarios(datos);
      await registrar(datos, { usuario: sesion.u, accion: 'cambiar-contrasena', detalle: esPropia ? 'Contraseña propia cambiada desde el panel (sin pedir la actual: solo nueva y repetir).' : `Contraseña de ${objetivo.usuario} cambiada por el maestro desde dentro del panel.` });
      return json(res, 200, { ok: true, mensaje: esPropia ? 'Contraseña cambiada. La próxima vez entra con la nueva.' : `Contraseña de ${objetivo.usuario} cambiada. Esa persona entra con la nueva.` });
    }

    /* Cambiar MI ID (el ID con el que se entra). Cada uno cambia el
     * suyo; el maestro, además, puede cambiar el de cualquier cuenta.
     * No pide la contraseña actual ni la nueva: solo el ID nuevo. El
     * cambio queda en la auditoría (ID anterior -> ID nuevo) y la
     * sesión se renueva con el ID nuevo, así que no hay que volver a
     * entrar. Las entradas antiguas del historial conservan el ID
     * anterior: es el registro de lo que pasó, no se reescribe. */
    if (accion === 'cambiarMiId') {
      const objetivoId = String(body.usuario || sesion.u);
      const esPropio = objetivoId.toLowerCase() === String(sesion.u).toLowerCase();
      if (!esPropio && !esMaestro) return json(res, 403, { ok: false, error: 'Solo puedes cambiar tu propio ID. El de otra cuenta lo cambia el maestro desde dentro del panel.' });
      const nuevoId = String(body.nuevoId || '').trim();
      if (!/^[a-z0-9._-]{3,32}$/i.test(nuevoId)) return json(res, 400, { ok: false, error: 'El ID nuevo debe tener entre 3 y 32 caracteres: letras, números, punto, guion o guion bajo.' });
      if (buscarUsuario(datos, nuevoId)) return json(res, 409, { ok: false, error: 'Ese ID ya existe. Elige otro ID.' });
      const objetivo = buscarUsuario(datos, objetivoId);
      if (!objetivo) return json(res, 404, { ok: false, error: 'Usuario no encontrado.' });
      const anterior = objetivo.usuario;
      objetivo.usuario = nuevoId;
      datos.usuarios.forEach(u => { if (String(u.creadoPor || '') === anterior) u.creadoPor = nuevoId; });
      await guardarUsuarios(datos);
      // El guardado inserta la fila con el ID nuevo; la fila con el ID
      // antiguo hay que borrarla, si no quedarían dos cuentas.
      const sqlRen = await db();
      await sqlRen`DELETE FROM hiromi_panel_usuarios WHERE lower(usuario) = ${anterior.toLowerCase()}`;
      await registrar(datos, { usuario: nuevoId, accion: 'cambiar-id', detalle: esPropio ? `ID propio cambiado: ${anterior} -> ${nuevoId}.` : `ID cambiado por el maestro: ${anterior} -> ${nuevoId}.` });
      const tokenNuevo = esPropio ? tokenSesion(nuevoId, sesion.rol) : null;
      return json(res, 200, { ok: true, token: tokenNuevo, usuario: nuevoId, mensaje: esPropio ? `Tu ID ahora es ${nuevoId}. A partir de ahora entras con ese ID.` : `El ID de ${anterior} ahora es ${nuevoId}. Esa persona entra con el ID nuevo.` });
    }

    if (accion === 'biometria') {
      if (!esMaestro) return json(res, 403, { ok: false, error: 'Solo el maestro puede activar o quitar la biometría.' });
      const objetivo = buscarUsuario(datos, body.usuario);
      if (!objetivo) return json(res, 404, { ok: false, error: 'Usuario no encontrado.' });
      objetivo.biometriaActiva = !!body.activa;
      if (!objetivo.biometriaActiva) objetivo.passkeys = []; // quitar biometría borra sus passkeys
      await guardarUsuarios(datos);
      await registrar(datos, { usuario: sesion.u, accion: 'biometria', detalle: `${objetivo.usuario}: biometriaActiva=${objetivo.biometriaActiva}${objetivo.biometriaActiva ? '' : ' (passkeys borradas)'}.` });
      return json(res, 200, { ok: true, mensaje: objetivo.biometriaActiva ? `Biometría activada para ${objetivo.usuario}. Ahora debe registrar su huella/rostro en su dispositivo.` : `Biometría quitada a ${objetivo.usuario}.` });
    }

    if (accion === 'ajustes2fa') {
      if (!esMaestro) return json(res, 403, { ok: false, error: 'Solo el maestro puede cambiar la doble seguridad.' });
      const activo = !!body.activo;
      if (activo && !proveedorCorreoConfigurado()) {
        return json(res, 400, { ok: false, error: 'No se puede activar la doble seguridad: no hay proveedor de correo configurado (variable HIROMI_PROVEEDOR_CORREO / RESEND_API_KEY en Vercel). Sin envío de correo, nadie recibiría el código y nadie podría entrar.' });
      }
      datos.ajustes.dobleSeguridadActiva = activo;
      datos.ajustes.proveedorCorreoConfigurado = proveedorCorreoConfigurado();
      await guardarUsuarios(datos);
      await registrar(datos, { usuario: sesion.u, accion: 'ajustes-2fa', detalle: `Doble seguridad por correo: ${activo ? 'ACTIVADA' : 'desactivada'}.` });
      return json(res, 200, { ok: true, mensaje: activo ? 'Doble seguridad activada.' : 'Doble seguridad desactivada.' });
    }

    /* ---------- revisión de reseñas: interruptor del maestro ----------
     * ON (por defecto): la reseña nueva queda PENDIENTE y no se ve en la
     * web hasta aprobarla. OFF: la reseña nueva se publica sola al
     * enviarla. Solo el maestro. Queda apuntado en el Historial. */
    if (accion === 'ajusteModeracion') {
      if (!esMaestro) return json(res, 403, { ok: false, error: 'Solo el maestro puede cambiar la revisión de reseñas.' });
      const activo = body.activo !== false;
      datos.ajustes.moderacionResenas = activo;
      await guardarUsuarios(datos);
      await registrar(datos, { usuario: sesion.u, accion: 'ajuste-moderacion', detalle: `Revisar reseñas antes de publicar: ${activo ? 'ACTIVADO (las nuevas quedan pendientes)' : 'DESACTIVADO (las nuevas se publican solas)'}.` });
      return json(res, 200, { ok: true, mensaje: activo ? 'Revisión de reseñas activada: las nuevas quedan pendientes.' : 'Revisión de reseñas desactivada: las nuevas se publicarán solas.' });
    }


    /* ---------- reseñas: moderación, solo en el panel ----------
     * Como en Google / TripAdvisor / Booking: la reseña nueva llega en
     * "pendiente" y NO se ve en la web pública hasta que el maestro la
     * aprueba. Verlas las puede ver cualquiera que haya entrado; aprobar,
     * rechazar, eliminar y responder, SOLO el maestro. Cada decisión
     * queda apuntada en el Historial. La respuesta se guarda con la
     * reseña (reply / replied_by / replied_at) y la API pública
     * /api/resenas la sirve, para que la web la muestre junto a la reseña. */
    async function asegurarColumnasResena(sqlR) {
      await sqlR`ALTER TABLE hiromi_reviews ADD COLUMN IF NOT EXISTS reply text NOT NULL DEFAULT ''`;
      await sqlR`ALTER TABLE hiromi_reviews ADD COLUMN IF NOT EXISTS replied_by text NOT NULL DEFAULT ''`;
      await sqlR`ALTER TABLE hiromi_reviews ADD COLUMN IF NOT EXISTS replied_at timestamptz`;
    }
    function limpiarRespuesta(t) {
      return String(t || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]*>/g, '').replace(/[\u0000-\u001F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500);
    }
    if (accion === 'resenas') {
      const sqlR = await db();
      if (!sqlR) return json(res, 503, { ok: false, error: 'La base de datos no responde.' });
      await asegurarColumnasResena(sqlR);
      const filtro = String(body.filtro || 'pendiente').toLowerCase();
      const filas = filtro === 'todas'
        ? await sqlR`SELECT id, name, service, rating, comment, status, likes, created_at, reply, replied_by, replied_at FROM hiromi_reviews ORDER BY created_at DESC`
        : await sqlR`SELECT id, name, service, rating, comment, status, likes, created_at, reply, replied_by, replied_at FROM hiromi_reviews WHERE status = ${filtro === 'aprobada' ? 'approved' : filtro === 'rechazada' ? 'rejected' : 'pending'} ORDER BY created_at DESC`;
      const pend = await sqlR`SELECT COUNT(*)::int AS n FROM hiromi_reviews WHERE status = 'pending'`;
      return json(res, 200, {
        ok: true,
        resenas: filas.map(f => ({
          id: f.id, name: f.name, service: f.service || '', rating: Number(f.rating),
          comment: f.comment, status: f.status === 'approved' ? 'aprobada' : f.status === 'rejected' ? 'rechazada' : 'pendiente',
          likes: Number(f.likes) || 0,
          createdAt: f.created_at instanceof Date ? f.created_at.toISOString() : String(f.created_at || ''),
          reply: f.reply || '', repliedBy: f.replied_by || '',
          repliedAt: f.replied_at instanceof Date ? f.replied_at.toISOString() : (f.replied_at ? String(f.replied_at) : ''),
        })),
        pendientes: (pend[0] && pend[0].n) || 0,
      });
    }
    if (accion === 'resenaAprobar' || accion === 'resenaRechazar' || accion === 'resenaEliminar' || accion === 'resenaResponder') {
      if (!esMaestro) return json(res, 403, { ok: false, error: 'Solo el maestro puede decidir sobre las reseñas.' });
      const idR = String(body.id || '');
      if (!/^[a-f0-9]{16}$/i.test(idR)) return json(res, 400, { ok: false, error: 'Reseña no válida.' });
      const sqlR = await db();
      if (!sqlR) return json(res, 503, { ok: false, error: 'La base de datos no responde.' });
      await asegurarColumnasResena(sqlR);
      if (accion === 'resenaAprobar' || accion === 'resenaRechazar') {
        const nuevo = accion === 'resenaAprobar' ? 'approved' : 'rejected';
        const hechas = await sqlR`UPDATE hiromi_reviews SET status = ${nuevo} WHERE id = ${idR} RETURNING id`;
        if (!hechas.length) return json(res, 404, { ok: false, error: 'Reseña no encontrada.' });
        await registrar(datos, { usuario: sesion.u, accion: accion === 'resenaAprobar' ? 'resena-aprobada' : 'resena-rechazada', detalle: `Reseña ${idR}: ${accion === 'resenaAprobar' ? 'aprobada, ya se ve en la web pública.' : 'rechazada, no se publica.'}` });
        return json(res, 200, { ok: true, mensaje: accion === 'resenaAprobar' ? 'Reseña aprobada: ya se ve en la web pública.' : 'Reseña rechazada: no se publica.' });
      }
      if (accion === 'resenaEliminar') {
        const borradas = await sqlR`DELETE FROM hiromi_reviews WHERE id = ${idR} RETURNING id`;
        if (!borradas.length) return json(res, 404, { ok: false, error: 'Reseña no encontrada.' });
        await registrar(datos, { usuario: sesion.u, accion: 'resena-eliminada', detalle: `Reseña ${idR} eliminada para siempre por el maestro.` });
        return json(res, 200, { ok: true, mensaje: 'Reseña eliminada para siempre.' });
      }
      const respuesta = limpiarRespuesta(body.respuesta);
      if (!respuesta) return json(res, 400, { ok: false, error: 'Escribe primero la respuesta.' });
      const resp = await sqlR`UPDATE hiromi_reviews SET reply = ${respuesta}, replied_by = ${sesion.u}, replied_at = now() WHERE id = ${idR} RETURNING id`;
      if (!resp.length) return json(res, 404, { ok: false, error: 'Reseña no encontrada.' });
      await registrar(datos, { usuario: sesion.u, accion: 'resena-respondida', detalle: `Respuesta a la reseña ${idR}: «${respuesta.slice(0, 120)}${respuesta.length > 120 ? '…' : ''}»` });
      return json(res, 200, { ok: true, mensaje: 'Respuesta guardada. Se ve junto a la reseña.' });
    }

    return json(res, 400, { ok: false, error: `Acción desconocida: ${accion}` });
  } catch (e) {
    console.error(e);
    sentry.captureException(e, { path: '/api/admin', method: req.method });
    // Si GitHub rechaza la escritura (token sin permiso), decirlo claro
    // en vez del error genérico: es lo que pasó al crear la cuenta antes
    // de migrar a Neon, y lo que pasaría al guardar contenido o fotos.
    const m = String((e && e.message) || '');
    if (/GitHub escribir/i.test(m) && /403/.test(m)) {
      return json(res, 503, { ok: false, error: 'GitHub no permite escribir en el repo con el token guardado en Vercel (GITHUB_TOKEN, 403). Hay que crear un token con permiso de escritura (Contents: Read and write) y ponerlo en Vercel.' });
    }
    return json(res, 500, { ok: false, error: 'Error del servidor. Inténtalo de nuevo.' });
  }
};

async function tocarUltimoAcceso(datos, u) {
  try {
    const enArchivo = buscarUsuario(datos, u.usuario);
    if (enArchivo) { enArchivo.ultimoAcceso = ahoraISO(); await guardarUsuarios(datos); }
  } catch (e) { /* no bloquea el login */ }
}

/* Exportado para las pruebas locales (scripts/probar-local.js). */
module.exports.__setSqlParaPruebas = (fn) => { sqlParaPruebas = fn; };
module.exports.hashContrasena = hashContrasena;
module.exports.verificarContrasena = verificarContrasena;
module.exports.firmarToken = firmarToken;
module.exports.verificarToken = verificarToken;
module.exports.codigo2FA = codigo2FA;
module.exports.verificarCodigo2FA = verificarCodigo2FA;
module.exports.validarContenido = validarContenido;
module.exports.MEDIOS_PERMITIDOS = MEDIOS_PERMITIDOS;
