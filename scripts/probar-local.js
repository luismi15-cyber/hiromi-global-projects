#!/usr/bin/env node
/* Pruebas locales del panel (sin GitHub real ni Vercel).
 * Uso:  node scripts/probar-local.js
 * Sustituye fetch() por un "GitHub" en memoria y llama al handler de
 * api/admin.js con peticiones simuladas. Comprueba:
 *  - login rechaza contraseña incorrecta y acepta la correcta
 *  - guardar contenido actualiza contenido.json y añade entrada al registro
 *  - crear cuenta: contraseñas que no coinciden -> error; coinciden -> OK
 *  - un editor NO puede gestionar usuarios (403) ni crear usuarios
 *  - usuarios ilimitados: crear varios editores seguidos funciona
 *  - código 2FA: verificarCodigo2FA acepta el código de la ventana actual
 *  - biometría: sin activar -> 403; activada por el maestro -> reto 200
 *  - media: tipo no permitido -> 400; ruta no permitida -> 400
 * Salida: PASS/FAIL por prueba y resumen. Código de salida 1 si algo falla.
 */
'use strict';
const fs = require('fs');
const path = require('path');

process.env.HIROMI_ADMIN_SECRETO = 'secreto-de-prueba-largo-suficiente-123456';
process.env.GITHUB_TOKEN = 'token-de-prueba';
process.env.GITHUB_REPO = 'luismi15-cyber/hiromi-global-projects';
// Base de datos ficticia: el stub de Neon (__setSqlParaPruebas) la
// intercepta antes de abrir ninguna conexión real.
process.env.DATABASE_URL = 'postgres://prueba:prueba@localhost:5432/prueba';
// Flujo final: NO hay contraseña maestra en variables. La primera cuenta
// (maestro) se crea en /editar con crearPrimeraCuenta. Las pruebas la
// crean primero y luego hacen login con ella.

const admin = require('../api/admin');

/* --- "GitHub" en memoria, sembrado con los archivos del paquete --- */
const base = path.join(__dirname, '..');
const repo = new Map();
function sembrar(rel) {
  repo.set(rel, fs.readFileSync(path.join(base, rel), 'utf8'));
}
sembrar('contenido.json');
sembrar('data/usuarios.json');
sembrar('data/registro-cambios.json');

global.fetch = async (url, opts = {}) => {
  const m = String(url).match(/\/contents\/(.+?)(\?|$)/);
  const ruta = m ? decodeURIComponent(m[1]) : '';
  const metodo = opts.method || 'GET';
  if (metodo === 'GET') {
    if (!repo.has(ruta)) return { status: 404, ok: false, json: async () => ({}), text: async () => 'Not Found' };
    return { status: 200, ok: true, json: async () => ({ sha: 'sha-' + ruta, content: Buffer.from(repo.get(ruta), 'utf8').toString('base64') }), text: async () => '' };
  }
  if (metodo === 'PUT') {
    const body = JSON.parse(opts.body);
    repo.set(ruta, Buffer.from(body.content, 'base64').toString('utf8'));
    return { status: 200, ok: true, json: async () => ({}), text: async () => '' };
  }
  if (metodo === 'DELETE') {
    const habia = repo.delete(ruta);
    return { status: habia ? 200 : 404, ok: habia, json: async () => ({}), text: async () => '' };
  }
  return { status: 405, ok: false, json: async () => ({}), text: async () => '' };
};

/* --- "Neon" en memoria: stub del driver @neondatabase/serverless ---
 * Implementa solo las consultas que usa api/admin.js, con la misma
 * semántica (upsert, respaldo al llegar al límite, borrado). Así las
 * pruebas verifican la capa Neon real del panel sin tocar la base de
 * producción ni GitHub. */
const memDb = { usuarios: [], registro: [], respaldo: [], ajustes: {}, resenas: [] };
function sqlStub(strings, ...valores) {
  const texto = strings.reduce((acc, s, i) => acc + s + (i < valores.length ? `__V${i}__` : ''), '');
  const norm = texto.replace(/\s+/g, ' ');
  const val = (i) => valores[i];
  if (/^\s*CREATE TABLE/i.test(texto)) return Promise.resolve([]);
  if (/SELECT 1 AS uno/i.test(texto)) return Promise.resolve([{ uno: 1 }]);
  if (/FROM hiromi_panel_usuarios ORDER BY usuario/i.test(texto)) {
    return Promise.resolve(memDb.usuarios.slice().sort((a, b) => a.usuario.localeCompare(b.usuario)).map(u => ({ ...u })));
  }
  if (/FROM hiromi_panel_ajustes/i.test(texto)) {
    return Promise.resolve(Object.entries(memDb.ajustes).map(([clave, valor]) => ({ clave, valor })));
  }
  if (/INSERT INTO hiromi_panel_usuarios/i.test(texto)) {
    const u = { usuario: val(0), rol: val(1), activo: val(2), hash_scrypt: val(3), biometria_activa: val(4), passkeys: JSON.parse(val(5) || '[]'), creado: val(6), creado_por: val(7), ultimo_acceso: val(8) };
    const i = memDb.usuarios.findIndex(x => x.usuario.toLowerCase() === u.usuario.toLowerCase());
    if (i >= 0) memDb.usuarios[i] = { ...memDb.usuarios[i], ...u };
    else memDb.usuarios.push(u);
    return Promise.resolve([]);
  }
  if (/INSERT INTO hiromi_panel_ajustes/i.test(texto)) {
    memDb.ajustes[val(0)] = JSON.parse(val(1));
    return Promise.resolve([]);
  }
  if (/FROM hiromi_panel_registro ORDER BY id ASC/i.test(texto)) {
    return Promise.resolve(memDb.registro.map(e => ({ ...e })));
  }
  if (/INSERT INTO hiromi_panel_registro \(usuario/i.test(texto)) {
    memDb.registro.push({ fecha: new Date().toISOString(), usuario: val(0), accion: val(1), detalle: val(2) });
    return Promise.resolve([]);
  }
  if (/COUNT\(\*\)::int AS n FROM hiromi_panel_registro/i.test(texto)) {
    return Promise.resolve([{ n: memDb.registro.length }]);
  }
  if (/INSERT INTO hiromi_panel_registro_respaldo/i.test(texto)) {
    const n = val(0);
    memDb.respaldo.push(...memDb.registro.slice(0, n).map(e => ({ ...e })));
    return Promise.resolve([]);
  }
  if (/DELETE FROM hiromi_panel_registro WHERE id IN/i.test(texto)) {
    const n = val(0);
    memDb.registro.splice(0, n);
    return Promise.resolve([]);
  }
  if (/DELETE FROM hiromi_panel_registro\s*$/i.test(texto.trim()) || /^DELETE FROM hiromi_panel_registro$/i.test(texto.trim())) {
    memDb.registro.length = 0;
    return Promise.resolve([]);
  }
  if (/DELETE FROM hiromi_panel_usuarios WHERE lower\(usuario\)/i.test(texto)) {
    memDb.usuarios = memDb.usuarios.filter(x => x.usuario.toLowerCase() !== String(val(0)).toLowerCase());
    return Promise.resolve([]);
  }
  if (/ALTER TABLE hiromi_reviews ADD COLUMN IF NOT EXISTS/i.test(texto)) return Promise.resolve([]);
  if (/COUNT\(\*\)::int AS n FROM hiromi_reviews WHERE status = 'pending'/i.test(texto)) {
    return Promise.resolve([{ n: memDb.resenas.filter(r => r.status === 'pending').length }]);
  }
  if (/FROM hiromi_reviews WHERE status/i.test(texto)) {
    const st = String(val(0) || 'pending');
    return Promise.resolve(memDb.resenas.filter(r => r.status === st).map(r => ({ ...r })));
  }
  if (/FROM hiromi_reviews ORDER BY created_at DESC/i.test(texto)) {
    return Promise.resolve(memDb.resenas.slice().map(r => ({ ...r })));
  }
  if (/UPDATE hiromi_reviews SET status/i.test(texto)) {
    const r = memDb.resenas.find(x => x.id === String(val(1)));
    if (!r) return Promise.resolve([]);
    r.status = val(0); return Promise.resolve([{ id: r.id }]);
  }
  if (/UPDATE hiromi_reviews SET reply/i.test(texto)) {
    const r = memDb.resenas.find(x => x.id === String(val(2)));
    if (!r) return Promise.resolve([]);
    r.reply = val(0); r.replied_by = val(1); r.replied_at = new Date().toISOString(); return Promise.resolve([{ id: r.id }]);
  }
  if (/DELETE FROM hiromi_reviews WHERE id/i.test(texto)) {
    const i = memDb.resenas.findIndex(x => x.id === String(val(0)));
    if (i < 0) return Promise.resolve([]);
    memDb.resenas.splice(i, 1); return Promise.resolve([{ id: val(0) }]);
  }
  throw new Error('Consulta no cubierta por el stub: ' + norm.slice(0, 160));
}
admin.__setSqlParaPruebas(sqlStub);

/* --- petición/respuesta simuladas --- */
function mockReq(body) {
  const texto = JSON.stringify(body);
  const req = {
    method: 'POST', url: '/api/admin.js',
    headers: { host: 'localhost', 'x-forwarded-proto': 'http' },
    socket: { remoteAddress: '127.0.0.1' },
    [Symbol.asyncIterator]: async function* () { yield Buffer.from(texto, 'utf8'); },
  };
  return req;
}
function mockRes() {
  const res = { statusCode: 200, headers: {}, body: '' };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.end = (t) => { res.body = t; res._done(); };
  res.wait = new Promise((resolve) => { res._done = resolve; });
  return res;
}
async function post(body) {
  const req = mockReq(body); const res = mockRes();
  await admin(req, res); await res.wait;
  return { status: res.statusCode, ...JSON.parse(res.body || '{}') };
}

let pasadas = 0; let fallidas = 0;
function check(nombre, cond, extra) {
  if (cond) { pasadas++; console.log(`PASS  ${nombre}`); }
  else { fallidas++; console.log(`FAIL  ${nombre}${extra ? ' — ' + extra : ''}`); }
}

(async () => {
  // 0. Estado: sin cuentas todavía, configuración completa
  let r = await post({ accion: 'estado', token: '' });
  check('estado dice que no hay cuentas y que está configurado', r.status === 200 && r.ok === true && r.hayCuentas === false && r.configurado === true, JSON.stringify(r));

  // 0b. Primera cuenta: contraseñas distintas -> 400; corta -> 400
  r = await post({ accion: 'crearPrimeraCuenta', usuario: 'luis', contrasena: 'Prueba1234', repetirContrasena: 'Prueba1235' });
  check('primera cuenta rechaza contraseñas distintas', r.status === 400 && /coinciden/.test(r.error || ''), JSON.stringify(r));
  r = await post({ accion: 'crearPrimeraCuenta', usuario: 'luis', contrasena: 'corta', repetirContrasena: 'corta' });
  check('primera cuenta rechaza contraseña corta', r.status === 400, JSON.stringify(r));

  // 0c. Primera cuenta: coincide -> 200, maestro, token, check verde
  r = await post({ accion: 'crearPrimeraCuenta', usuario: 'luis', contrasena: 'Prueba1234', repetirContrasena: 'Prueba1234' });
  check('primera cuenta creada por Luis en /editar (maestro)', r.status === 200 && r.ok === true && r.rol === 'maestro' && !!r.token && /creada/.test(r.mensaje || ''), JSON.stringify(r));

  // 0d. Segunda primera cuenta -> 409: ya solo queda entrar con el ID
  r = await post({ accion: 'crearPrimeraCuenta', usuario: 'otro', contrasena: 'Prueba1234', repetirContrasena: 'Prueba1234' });
  check('segunda primera cuenta rechazada (409)', r.status === 409, JSON.stringify(r));
  r = await post({ accion: 'estado', token: '' });
  check('estado dice ahora que ya hay cuentas', r.status === 200 && r.hayCuentas === true, JSON.stringify(r));

  // 1. Login incorrecto -> 401
  r = await post({ accion: 'login', usuario: 'luis', contrasena: 'malisima' });
  check('login rechaza contraseña incorrecta', r.status === 401 && r.ok === false, JSON.stringify(r));

  // 2. Login correcto -> token
  r = await post({ accion: 'login', usuario: 'luis', contrasena: 'Prueba1234' });
  check('login acepta la contraseña correcta', r.status === 200 && !!r.token && r.rol === 'maestro', JSON.stringify(r));
  const tokenMaestro = r.token;

  // 2b. Sesión: comprobar y renovar sin volver a pedir datos
  r = await post({ accion: 'sesion', token: tokenMaestro });
  check('sesion comprueba el token y devuelve usuario y rol', r.status === 200 && r.ok === true && r.usuario === 'luis' && r.rol === 'maestro', JSON.stringify(r));
  r = await post({ accion: 'sesion', token: 'token-invalido' });
  check('sesion rechaza token inválido (401)', r.status === 401 && r.ok === false, JSON.stringify(r));
  const antes = admin.verificarToken(tokenMaestro, 'sesion');
  r = await post({ accion: 'renovarSesion', token: tokenMaestro });
  check('renovarSesion da un token nuevo válido', r.status === 200 && !!r.token && r.usuario === 'luis' && r.token !== tokenMaestro, JSON.stringify(r));
  const despues = admin.verificarToken(r.token, 'sesion');
  check('sesión y credenciales NO caducan (token sin fecha de caducidad)', !!despues && despues.exp === undefined, `antes=${JSON.stringify(antes)} despues=${JSON.stringify(despues)}`);
  r = await post({ accion: 'renovarSesion', token: 'token-invalido' });
  check('renovarSesion rechaza token inválido (401)', r.status === 401 && r.ok === false, JSON.stringify(r));

  // 2c. Cambiar contraseña SIN pedir la actual: solo nueva y repetir
  r = await post({ accion: 'cambiarContrasena', token: tokenMaestro, nueva: 'Nueva1234', repetirNueva: 'Nueva1234' });
  check('cambiar contraseña sin pedir la actual', r.status === 200 && r.ok === true, JSON.stringify(r));
  r = await post({ accion: 'login', usuario: 'luis', contrasena: 'Nueva1234' });
  check('login con la contraseña nueva', r.status === 200 && !!r.token, JSON.stringify(r));
  r = await post({ accion: 'login', usuario: 'luis', contrasena: 'Prueba1234' });
  check('la contraseña vieja ya no entra', r.status === 401, JSON.stringify(r));
  await post({ accion: 'cambiarContrasena', token: tokenMaestro, nueva: 'Prueba1234', repetirNueva: 'Prueba1234' });

  // 3. Guardar contenido -> actualiza contenido.json + registro
  const cont = JSON.parse(repo.get('contenido.json'));
  cont.portada.titulo.es = 'Título de prueba desde el panel';
  r = await post({ accion: 'guardar', token: tokenMaestro, contenido: cont, resumen: 'prueba' });
  check('guardar contenido publica', r.status === 200 && r.ok === true, JSON.stringify(r));
  const contGuardado = JSON.parse(repo.get('contenido.json'));
  check('contenido.json actualizado en el repo', contGuardado.portada.titulo.es === 'Título de prueba desde el panel');
  // El registro ya vive en Neon (no en data/registro-cambios.json): se
  // comprueba por la API, no por el archivo.
  const regApi = await post({ accion: 'registro', token: tokenMaestro });
  check('registro añade entrada al guardar', regApi.ok === true && regApi.entradas.some(e => e.usuario === 'luis' && e.accion === 'guardar-contenido'), JSON.stringify((regApi.entradas || []).map(e => e.accion)));

  // 3b. Nuevas secciones editables (tarjeta + ampliación): 282 claves, 8 preguntas, 6 zonas
  check('contenido trae preguntas (8) y zona (6)', Array.isArray(contGuardado.preguntas.items) && contGuardado.preguntas.items.length === 8 && !!contGuardado.zona.marbella && !!contGuardado.zona.benalmadena, JSON.stringify({ preguntas: (contGuardado.preguntas.items || []).length }));
  check('contenido trae calculadora, confianza, formación y maquinaria', !!contGuardado.calculadora.titulo && !!contGuardado.confianza.webSegura && !!contGuardado.formacion.titulo && Array.isArray(contGuardado.maquinaria.items) && contGuardado.maquinaria.items.length === 6);
  check('contenido trae comoTrabajamos en 4 pasos y qué tener a mano', Array.isArray(contGuardado.comoTrabajamos.pasosDetalle) && contGuardado.comoTrabajamos.pasosDetalle.length === 4 && !!contGuardado.comoTrabajamos.queTenerAManoTitulo);
  const cont3b = JSON.parse(repo.get('contenido.json'));
  cont3b.preguntas.items[0].respuesta.es = 'Respuesta de prueba desde el panel.';
  cont3b.zona.estepona.es = 'Estepona de prueba.';
  r = await post({ accion: 'guardar', token: tokenMaestro, contenido: cont3b });
  check('guardar acepta cambios en preguntas y zona', r.status === 200 && r.ok === true, JSON.stringify(r));
  const fs = require('fs'), path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'editar.html'), 'utf8');
  check('editar.html lleva la tarjeta propia (título, descripción, OG, og-panel.jpg)', html.includes('<title>Panel de edición · Hiromi Global</title>') && html.includes('Acceso privado para editar la web de Hiromi Global') && html.includes('og-panel.jpg') && html.includes('Acceso privado'));
  check('editar.html: primera pantalla es Crear cuenta (ID + contraseña + repetir + ojito)', html.includes('id="pantalla-crear-primera"') && html.includes('Crear mi cuenta') && html.includes('id="primera-pass2"'));
  check('editar.html: después solo Iniciar sesión (sin crear cuentas desde fuera)', html.includes('Iniciar sesión') && html.includes('Solo para Luis. Este enlace es privado: no lo compartas.'));
  check('editar.html explica el flujo como WordPress / Shopify / Webflow', html.includes('¿Cómo funciona este panel?') && html.includes('/wp-admin') && html.includes('Shopify') && html.includes('Webflow'));
  check('editar.html: noindex + nofollow + sin enlace al panel desde la web', html.includes('noindex, nofollow') && !html.includes('href="/editar"'));
  check('editar.html: cambiar contraseña no pide la actual (ojito en nueva y repetir)', !html.includes('id="pass-actual"') && html.includes('id="pass-nueva2"') && html.includes('No hace falta escribir la contraseña actual'));
  const cliente = fs.readFileSync(path.join(__dirname, '..', 'admin.js'), 'utf8');
  check('admin.js llama a la función SIN .js (/api/admin), como el resto de la web', /var API = '\/api\/admin';/.test(cliente));
  const cargador = fs.readFileSync(path.join(__dirname, '..', 'contenido.js'), 'utf8');
  check('contenido.js aplica etiquetas repetidas una sola vez (ALIAS)', cargador.includes('ALIAS') && cargador.includes("t47: ['t60'"));
  check('og-panel.jpg existe (1200x630)', fs.existsSync(path.join(__dirname, '..', 'og-panel.jpg')));

  // 4. Guardar con contactoFijo cambiado -> rechazado
  const cont2 = JSON.parse(repo.get('contenido.json'));
  cont2.contactoFijo.telefonos = ['600 000 000'];
  r = await post({ accion: 'guardar', token: tokenMaestro, contenido: cont2 });
  check('guardar rechaza cambiar teléfonos/correo/dirección', r.status === 400, JSON.stringify(r));

  // 5. Crear cuenta: contraseñas que no coinciden -> 400
  r = await post({ accion: 'crearUsuario', token: tokenMaestro, usuario: 'lucia', contrasena: 'Secreta123', repetirContrasena: 'Secreta124' });
  check('crear cuenta rechaza contraseñas distintas', r.status === 400 && /coinciden/.test(r.error || ''), JSON.stringify(r));

  // 6. Crear cuenta: coinciden -> 200 (ID elegido por el maestro)
  r = await post({ accion: 'crearUsuario', token: tokenMaestro, usuario: 'lucia', contrasena: 'Secreta123', repetirContrasena: 'Secreta123' });
  check('crear cuenta con ID elegido por el maestro', r.status === 200 && r.ok === true, JSON.stringify(r));

  // 7. Usuarios ilimitados: crear 3 editores más seguidos
  let todosOk = true;
  for (const id of ['juan', 'ana', 'pedro']) {
    const rr = await post({ accion: 'crearUsuario', token: tokenMaestro, usuario: id, contrasena: 'Secreta123', repetirContrasena: 'Secreta123' });
    if (!rr.ok) todosOk = false;
  }
  check('usuarios ilimitados (varios editores seguidos)', todosOk);
  // Los usuarios ya viven en Neon (no en data/usuarios.json): se
  // comprueban por la API del maestro.
  const listaUsuarios = await post({ accion: 'usuarios', token: tokenMaestro });
  const editores = (listaUsuarios.usuarios || []).filter(u => u.rol === 'editor');
  check('4 editores guardados en Neon (más el maestro luis)', listaUsuarios.ok === true && editores.length === 4 && listaUsuarios.usuarios.some(u => u.usuario === 'luis' && u.rol === 'maestro'), JSON.stringify((listaUsuarios.usuarios || []).map(u => u.usuario)));

  // 8. Editor entra con su ID + contraseña
  r = await post({ accion: 'login', usuario: 'lucia', contrasena: 'Secreta123' });
  check('editor entra con su ID y contraseña', r.status === 200 && r.rol === 'editor' && !!r.token, JSON.stringify(r));
  const tokenEditor = r.token;

  // 8b. Maestro cambia la contraseña de una editora SIN pedir la actual
  r = await post({ accion: 'cambiarContrasena', token: tokenMaestro, usuario: 'lucia', nueva: 'Otra1234', repetirNueva: 'Otra1234' });
  check('maestro cambia la contraseña de una cuenta sin pedir la actual', r.status === 200 && r.ok === true, JSON.stringify(r));
  r = await post({ accion: 'login', usuario: 'lucia', contrasena: 'Otra1234' });
  check('editora entra con su contraseña nueva', r.status === 200 && !!r.token, JSON.stringify(r));
  await post({ accion: 'cambiarContrasena', token: tokenMaestro, usuario: 'lucia', nueva: 'Secreta123', repetirNueva: 'Secreta123' });

  // 9. Editor NO puede gestionar usuarios
  r = await post({ accion: 'usuarios', token: tokenEditor });
  check('editor no puede listar usuarios (403)', r.status === 403, JSON.stringify(r));
  r = await post({ accion: 'crearUsuario', token: tokenEditor, usuario: 'intruso', contrasena: 'Secreta123', repetirContrasena: 'Secreta123' });
  check('editor no puede crear usuarios (403)', r.status === 403, JSON.stringify(r));
  r = await post({ accion: 'revocarUsuario', token: tokenEditor, usuario: 'juan' });
  check('editor no puede revocar usuarios (403)', r.status === 403, JSON.stringify(r));

  // 10. Editor SÍ puede editar contenido
  const cont3 = JSON.parse(repo.get('contenido.json'));
  cont3.reserva.titulo.es = 'Reserva tu visita (editado por maria)';
  r = await post({ accion: 'guardar', token: tokenEditor, contenido: cont3 });
  check('editor sí puede guardar contenido', r.status === 200 && r.ok === true, JSON.stringify(r));

  // 11. Maestro revoca a un editor: efecto inmediato
  r = await post({ accion: 'revocarUsuario', token: tokenMaestro, usuario: 'juan' });
  check('maestro revoca con un clic', r.status === 200 && r.ok === true, JSON.stringify(r));
  r = await post({ accion: 'login', usuario: 'juan', contrasena: 'Secreta123' });
  check('editor revocado ya no puede entrar', r.status === 401, JSON.stringify(r));
  // Token de un usuario revocado después: ya no renueva ni comprueba sesión
  const rMaria2 = await post({ accion: 'login', usuario: 'lucia', contrasena: 'Secreta123' });
  const tokenMaria2 = rMaria2.token;
  await post({ accion: 'revocarUsuario', token: tokenMaestro, usuario: 'lucia' });
  r = await post({ accion: 'renovarSesion', token: tokenMaria2 });
  check('renovarSesion rechaza usuario revocado (401)', r.status === 401 && r.ok === false, JSON.stringify(r));
  r = await post({ accion: 'sesion', token: tokenMaria2 });
  check('sesion rechaza usuario revocado (401)', r.status === 401 && r.ok === false, JSON.stringify(r));
  await post({ accion: 'reactivarUsuario', token: tokenMaestro, usuario: 'lucia' });

  // 11b. Verificar clave (respaldo de la llave): correcta OK, incorrecta 401
  r = await post({ accion: 'verificarClave', token: tokenMaestro, contrasena: 'Prueba1234' });
  check('verificarClave acepta la contraseña propia', r.status === 200 && r.ok === true, JSON.stringify(r));
  r = await post({ accion: 'verificarClave', token: tokenMaestro, contrasena: 'incorrecta' });
  check('verificarClave rechaza contraseña incorrecta (401)', r.status === 401 && r.ok === false, JSON.stringify(r));
  r = await post({ accion: 'verificarClave', token: tokenEditor, contrasena: 'Prueba1234' });
  check('verificarClave comprueba la contraseña propia, no la del maestro (401)', r.status === 401, JSON.stringify(r));

  // 11c. Eliminar usuario: solo maestro, nunca a uno mismo ni al maestro
  r = await post({ accion: 'eliminarUsuario', token: tokenEditor, usuario: 'lucia' });
  check('editor no puede eliminar usuarios (403)', r.status === 403, JSON.stringify(r));
  r = await post({ accion: 'eliminarUsuario', token: tokenMaestro, usuario: 'luis' });
  check('maestro no puede eliminarse a sí mismo (400)', r.status === 400, JSON.stringify(r));
  r = await post({ accion: 'eliminarUsuario', token: tokenMaestro, usuario: 'juan' });
  check('maestro elimina a un editor', r.status === 200 && r.ok === true, JSON.stringify(r));
  r = await post({ accion: 'login', usuario: 'juan', contrasena: 'Secreta123' });
  check('usuario eliminado ya no puede entrar', r.status === 401, JSON.stringify(r));
  r = await post({ accion: 'eliminarUsuario', token: tokenMaestro, usuario: 'juan' });
  check('eliminar un usuario que ya no existe (404)', r.status === 404, JSON.stringify(r));

  // 12. 2FA: código de la ventana actual verifica
  const ventana = Math.floor(Date.now() / (10 * 60 * 1000));
  const codigo = admin.codigo2FA(ventana);
  check('código 2FA de 6 dígitos verifica', /^\d{6}$/.test(codigo) && admin.verificarCodigo2FA(codigo) && !admin.verificarCodigo2FA('000000'));
  // 2FA no se puede activar sin proveedor de correo
  r = await post({ accion: 'ajustes2fa', token: tokenMaestro, activo: true });
  check('doble seguridad no se activa sin proveedor de correo', r.status === 400, JSON.stringify(r));

  // 13. Biometría: sin activar -> reto 403; activada -> reto 200
  r = await post({ accion: 'webauthnReto', token: '', proposito: 'login', usuario: 'lucia' });
  check('passkey sin activar -> 403', r.status === 403, JSON.stringify(r));
  r = await post({ accion: 'biometria', token: tokenMaestro, usuario: 'lucia', activa: true });
  check('maestro activa biometría para un editor', r.status === 200 && r.ok === true, JSON.stringify(r));
  r = await post({ accion: 'webauthnReto', token: '', proposito: 'login', usuario: 'lucia' });
  check('passkey activada pero sin dispositivo registrado -> 400 claro', r.status === 400, JSON.stringify(r));

  // 14. Media: tipo y ruta no permitidos -> 400
  r = await post({ accion: 'media', token: tokenMaestro, ruta: 'assets/obra-1-900.jpg', nombre: 'foto.exe', base64: Buffer.from('x').toString('base64') });
  check('media rechaza tipo no permitido', r.status === 400, JSON.stringify(r));
  r = await post({ accion: 'media', token: tokenMaestro, ruta: 'assets/inventada.jpg', nombre: 'inventada.jpg', base64: Buffer.from('x').toString('base64') });
  check('media rechaza ruta fuera de la lista', r.status === 400, JSON.stringify(r));
  // Media válida: sustituye en la misma ruta
  const png1px = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  r = await post({ accion: 'media', token: tokenMaestro, ruta: 'assets/obra-1-900.jpg', nombre: 'obra-1-900.jpg', base64: png1px.toString('base64'), familiaJpg: ['assets/obra-1-900.jpg'], variantesAEliminar: [] });
  check('media sustituye en la misma ruta', r.status === 200 && r.ruta === 'assets/obra-1-900.jpg', JSON.stringify(r));

  // 15. Historial visible para el maestro
  r = await post({ accion: 'registro', token: tokenMaestro });
  check('historial muestra entradas', r.status === 200 && Array.isArray(r.entradas) && r.entradas.length >= 5, `entradas=${(r.entradas || []).length}`);

  // 16. Cada entrada al panel queda en la auditoría en el momento
  await post({ accion: 'login', usuario: 'luis', contrasena: 'Prueba1234' });
  r = await post({ accion: 'registro', token: tokenMaestro });
  check('la entrada al panel queda registrada (quién, cuándo, cómo)', r.ok === true && r.entradas.some(e => e.usuario === 'luis' && e.accion === 'entrada' && /contraseña/.test(e.detalle || '')), JSON.stringify((r.entradas || []).map(e => e.accion)));

  // 17. Exportar el historial en Excel, Word y PDF (archivos reales)
  r = await post({ accion: 'exportarRegistro', token: tokenMaestro, formato: 'xlsx' });
  const xlsx = r.ok === true ? Buffer.from(r.base64 || '', 'base64') : Buffer.alloc(0);
  check('exportar historial en Excel (.xlsx válido)', r.status === 200 && r.nombre.endsWith('.xlsx') && xlsx[0] === 0x50 && xlsx[1] === 0x4b, JSON.stringify({ nombre: r.nombre, ok: r.ok }));
  r = await post({ accion: 'exportarRegistro', token: tokenMaestro, formato: 'docx' });
  const docx = r.ok === true ? Buffer.from(r.base64 || '', 'base64') : Buffer.alloc(0);
  check('exportar historial en Word (.docx válido)', r.status === 200 && r.nombre.endsWith('.docx') && docx[0] === 0x50 && docx[1] === 0x4b, JSON.stringify({ nombre: r.nombre, ok: r.ok }));
  r = await post({ accion: 'exportarRegistro', token: tokenMaestro, formato: 'pdf' });
  const pdf = r.ok === true ? Buffer.from(r.base64 || '', 'base64') : Buffer.alloc(0);
  check('exportar historial en PDF (.pdf válido)', r.status === 200 && r.nombre.endsWith('.pdf') && pdf.slice(0, 5).toString() === '%PDF-', JSON.stringify({ nombre: r.nombre, ok: r.ok }));

  // 18. Borrar el historial: sin descarga previa se rechaza; el editor
  // no puede; después de descargar, el maestro sí, y queda registrada
  // la propia acción de borrar como primera entrada del historial nuevo.
  const rLoginAna = await post({ accion: 'login', usuario: 'ana', contrasena: 'Secreta123' });
  r = await post({ accion: 'borrarRegistro', token: rLoginAna.token, confirmar: true });
  check('editor no puede borrar el historial (403)', r.status === 403, JSON.stringify(r));
  // Sin comprobante no se puede borrar: se simula borrando el ajuste
  delete memDb.ajustes.ultimaExportacionRegistro;
  r = await post({ accion: 'borrarRegistro', token: tokenMaestro, confirmar: true });
  check('borrar historial sin descarga previa se rechaza', r.status === 400 && /descarga/.test(r.error || ''), JSON.stringify(r));
  await post({ accion: 'exportarRegistro', token: tokenMaestro, formato: 'xlsx' });
  const antesBorrar = (await post({ accion: 'registro', token: tokenMaestro })).total;
  r = await post({ accion: 'borrarRegistro', token: tokenMaestro, confirmar: true });
  check('borrar historial tras descargar (maestro)', r.status === 200 && r.ok === true, JSON.stringify(r));
  const trasBorrar = await post({ accion: 'registro', token: tokenMaestro });
  check('tras borrar solo queda la entrada del borrado', trasBorrar.ok === true && trasBorrar.entradas.length === 1 && trasBorrar.entradas[0].accion === 'borrar-historial' && /descargarlo/.test(trasBorrar.entradas[0].detalle || ''), `antes=${antesBorrar} ahora=${JSON.stringify(trasBorrar.entradas)}`);


  // 9. Resenas: moderacion (solo maestro aprueba/rechaza/elimina/responde)
  memDb.resenas.push(
    { id: 'a1b2c3d4e5f6a7b8', name: 'Cliente Prueba', service: 'reformas', rating: 5, comment: 'Trabajo impecable.', status: 'pending', likes: 0, created_at: new Date().toISOString(), reply: '', replied_by: '', replied_at: null },
    { id: 'b1b2c3d4e5f6a7b9', name: 'Otra Clienta', service: 'pintura', rating: 4, comment: 'Muy bien, gracias.', status: 'approved', likes: 2, created_at: new Date().toISOString(), reply: '', replied_by: '', replied_at: null },
  );
  r = await post({ accion: 'resenas', token: tokenMaestro, filtro: 'pendiente' });
  check('resenas: el maestro ve las pendientes', r.ok === true && r.resenas.length === 1 && r.pendientes === 1, JSON.stringify(r));
  r = await post({ accion: 'crearUsuario', token: tokenMaestro, usuario: 'sofia', contrasena: 'Prueba1234', repetirContrasena: 'Prueba1234' });
  check('crear editora sofia para probar permisos', r.ok === true, JSON.stringify(r));
  r = await post({ accion: 'login', usuario: 'sofia', contrasena: 'Prueba1234' });
  const tokenMaria = r.token;
  check('login de la editora', r.ok === true && !!tokenMaria, JSON.stringify(r));
  r = await post({ accion: 'resenaAprobar', token: tokenMaria, id: 'a1b2c3d4e5f6a7b8' });
  check('resenas: una editora NO puede aprobar (403)', r.status === 403, JSON.stringify(r));
  r = await post({ accion: 'resenaResponder', token: tokenMaestro, id: 'a1b2c3d4e5f6a7b8', respuesta: 'Muchas gracias por confiar en Hiromi Global.' });
  check('resenas: el maestro responde y se guarda la respuesta', r.ok === true && memDb.resenas[0].reply.indexOf('Muchas gracias') === 0, JSON.stringify(r));
  r = await post({ accion: 'resenaAprobar', token: tokenMaestro, id: 'a1b2c3d4e5f6a7b8' });
  check('resenas: el maestro aprueba la pendiente', r.ok === true && memDb.resenas[0].status === 'approved', JSON.stringify(r));
  r = await post({ accion: 'resenas', token: tokenMaestro, filtro: 'pendiente' });
  check('resenas: ya no quedan pendientes', r.ok === true && r.pendientes === 0, JSON.stringify(r));
  r = await post({ accion: 'resenaRechazar', token: tokenMaestro, id: 'b1b2c3d4e5f6a7b9' });
  check('resenas: el maestro rechaza una aprobada', r.ok === true && memDb.resenas[1].status === 'rejected', JSON.stringify(r));
  r = await post({ accion: 'resenaEliminar', token: tokenMaestro, id: 'b1b2c3d4e5f6a7b9' });
  check('resenas: el maestro elimina una reseña', r.ok === true && memDb.resenas.length === 1, JSON.stringify(r));
  r = await post({ accion: 'resenaAprobar', token: tokenMaestro, id: '0000000000000000' });
  check('resenas: aprobar una inexistente da 404', r.status === 404, JSON.stringify(r));

  // 19. Cambiar MI ID sin pedir la contraseña actual
  r = await post({ accion: 'cambiarMiId', token: rLoginAna.token, usuario: 'luis', nuevoId: 'luis-otro' });
  check('editor no puede cambiar el ID de otra cuenta (403)', r.status === 403, JSON.stringify(r));
  r = await post({ accion: 'cambiarMiId', token: tokenMaestro, nuevoId: 'luis2' });
  check('maestro cambia su propio ID sin pedir la contraseña', r.status === 200 && r.ok === true && r.usuario === 'luis2' && !!r.token, JSON.stringify(r));
  r = await post({ accion: 'login', usuario: 'luis', contrasena: 'Prueba1234' });
  check('el ID antiguo ya no entra', r.status === 401, JSON.stringify(r));
  r = await post({ accion: 'login', usuario: 'luis2', contrasena: 'Prueba1234' });
  check('el ID nuevo entra con la misma contraseña', r.status === 200 && r.usuario === 'luis2' && !!r.token, JSON.stringify(r));
  const listaFinal = await post({ accion: 'usuarios', token: r.token });
  check('la lista de usuarios muestra el ID nuevo como maestro', listaFinal.ok === true && listaFinal.usuarios.some(u => u.usuario === 'luis2' && u.rol === 'maestro') && !listaFinal.usuarios.some(u => u.usuario === 'luis'), JSON.stringify((listaFinal.usuarios || []).map(u => u.usuario)));

  console.log(`\n${pasadas} PASSED, ${fallidas} FAILED`);
  process.exit(fallidas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
