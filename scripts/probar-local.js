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
  const reg = JSON.parse(repo.get('data/registro-cambios.json'));
  const ultimoReg = reg.entradas[reg.entradas.length - 1];
  check('registro añade entrada al guardar', reg.entradas.length >= 1 && ultimoReg.usuario === 'luis' && ultimoReg.accion === 'guardar-contenido', JSON.stringify(reg.entradas));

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
  r = await post({ accion: 'crearUsuario', token: tokenMaestro, usuario: 'maria', contrasena: 'Secreta123', repetirContrasena: 'Secreta124' });
  check('crear cuenta rechaza contraseñas distintas', r.status === 400 && /coinciden/.test(r.error || ''), JSON.stringify(r));

  // 6. Crear cuenta: coinciden -> 200 (ID elegido por el maestro)
  r = await post({ accion: 'crearUsuario', token: tokenMaestro, usuario: 'maria', contrasena: 'Secreta123', repetirContrasena: 'Secreta123' });
  check('crear cuenta con ID elegido por el maestro', r.status === 200 && r.ok === true, JSON.stringify(r));

  // 7. Usuarios ilimitados: crear 3 editores más seguidos
  let todosOk = true;
  for (const id of ['juan', 'ana', 'pedro']) {
    const rr = await post({ accion: 'crearUsuario', token: tokenMaestro, usuario: id, contrasena: 'Secreta123', repetirContrasena: 'Secreta123' });
    if (!rr.ok) todosOk = false;
  }
  check('usuarios ilimitados (varios editores seguidos)', todosOk);
  const usuarios = JSON.parse(repo.get('data/usuarios.json'));
  const editores = usuarios.usuarios.filter(u => u.rol === 'editor');
  check('4 editores guardados en data/usuarios.json (más el maestro luis)', editores.length === 4 && usuarios.usuarios.some(u => u.usuario === 'luis' && u.rol === 'maestro'), JSON.stringify(usuarios.usuarios.map(u => u.usuario)));

  // 8. Editor entra con su ID + contraseña
  r = await post({ accion: 'login', usuario: 'maria', contrasena: 'Secreta123' });
  check('editor entra con su ID y contraseña', r.status === 200 && r.rol === 'editor' && !!r.token, JSON.stringify(r));
  const tokenEditor = r.token;

  // 8b. Maestro cambia la contraseña de una editora SIN pedir la actual
  r = await post({ accion: 'cambiarContrasena', token: tokenMaestro, usuario: 'maria', nueva: 'Otra1234', repetirNueva: 'Otra1234' });
  check('maestro cambia la contraseña de una cuenta sin pedir la actual', r.status === 200 && r.ok === true, JSON.stringify(r));
  r = await post({ accion: 'login', usuario: 'maria', contrasena: 'Otra1234' });
  check('editora entra con su contraseña nueva', r.status === 200 && !!r.token, JSON.stringify(r));
  await post({ accion: 'cambiarContrasena', token: tokenMaestro, usuario: 'maria', nueva: 'Secreta123', repetirNueva: 'Secreta123' });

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
  const rMaria2 = await post({ accion: 'login', usuario: 'maria', contrasena: 'Secreta123' });
  const tokenMaria2 = rMaria2.token;
  await post({ accion: 'revocarUsuario', token: tokenMaestro, usuario: 'maria' });
  r = await post({ accion: 'renovarSesion', token: tokenMaria2 });
  check('renovarSesion rechaza usuario revocado (401)', r.status === 401 && r.ok === false, JSON.stringify(r));
  r = await post({ accion: 'sesion', token: tokenMaria2 });
  check('sesion rechaza usuario revocado (401)', r.status === 401 && r.ok === false, JSON.stringify(r));
  await post({ accion: 'reactivarUsuario', token: tokenMaestro, usuario: 'maria' });

  // 12. 2FA: código de la ventana actual verifica
  const ventana = Math.floor(Date.now() / (10 * 60 * 1000));
  const codigo = admin.codigo2FA(ventana);
  check('código 2FA de 6 dígitos verifica', /^\d{6}$/.test(codigo) && admin.verificarCodigo2FA(codigo) && !admin.verificarCodigo2FA('000000'));
  // 2FA no se puede activar sin proveedor de correo
  r = await post({ accion: 'ajustes2fa', token: tokenMaestro, activo: true });
  check('doble seguridad no se activa sin proveedor de correo', r.status === 400, JSON.stringify(r));

  // 13. Biometría: sin activar -> reto 403; activada -> reto 200
  r = await post({ accion: 'webauthnReto', token: '', proposito: 'login', usuario: 'maria' });
  check('passkey sin activar -> 403', r.status === 403, JSON.stringify(r));
  r = await post({ accion: 'biometria', token: tokenMaestro, usuario: 'maria', activa: true });
  check('maestro activa biometría para un editor', r.status === 200 && r.ok === true, JSON.stringify(r));
  r = await post({ accion: 'webauthnReto', token: '', proposito: 'login', usuario: 'maria' });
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

  console.log(`\n${pasadas} PASSED, ${fallidas} FAILED`);
  process.exit(fallidas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
