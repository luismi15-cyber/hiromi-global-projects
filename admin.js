/* Hiromi Global — cliente del panel privado (/editar).
 * Sin rastreadores ni recursos externos.
 * Sesión: NO se cierra sola y NO caduca. Token sin caducidad en
 * localStorage del dispositivo (sobrevive a cerrar la pestaña y el
 * navegador). Tras 15 min sin tocar nada, la pantalla se BLOQUEA
 * (no se cierra la sesión): para seguir editando basta la huella o el
 * rostro del dispositivo. La contraseña es solo el respaldo si la llave
 * falla: se pone una sola vez al crear la cuenta y el panel NUNCA la
 * guarda en el dispositivo; Luis la guarda en el gestor de contraseñas
 * del sistema de su teléfono. La llave que el sistema sí guarda es la
 * passkey (huella/rostro/PIN/patrón del dispositivo).
 * Primera cuenta: Luis la crea ÉL MISMO en /editar (ID + contraseña +
 * repetir). Mientras no haya ninguna cuenta, /editar muestra esa
 * pantalla; en cuanto existe una, solo queda el portal de entrada y
 * nadie puede registrarse solo desde fuera, aunque tenga el enlace.
 */
(function () {
  'use strict';
  /* La función se llama SIN la extensión .js, como el resto de la web
   * (/api/visitas, /api/resenas, /api/og-image): en este proyecto el
   * archivo estático api/admin.js tapa a la función en /api/admin.js
   * (Vercel sirve el código fuente), y la función solo se ejecuta en
   * /api/admin. Con .js, crear la cuenta y entrar fallaban. */
  var API = '/api/admin';
  var SESION_KEY = 'hiromi-panel-token';
  var ID_KEY = 'hiromi-panel-usuario';
  var INACTIVIDAD_MS = 15 * 60 * 1000; // 15 min sin tocar nada -> bloqueo con biometría
  var RENOVAR_MS = 30 * 60 * 1000;     // renovar el token cada 30 min de uso
  var contenido = null;      // contenido.json cargado del servidor
  var sesion = null;         // { usuario, rol }
  var preToken2fa = null;
  var bloqueado = false;
  var temporizadorBloqueo = null;
  var ultimoRenovar = 0;
  /* ¿Ya existe al menos una cuenta? null = aún sin comprobar (la
   * llamada a `estado` no ha vuelto). Mientras sea null o false, la
   * pantalla de iniciar sesión NO debe salir ni dar errores de
   * "usuario no encontrado" ni "sesión caducada": la primera pantalla
   * es "Crea tu cuenta". Solo cuando es true queda solo el login. */
  var sinCuentas = null;

  /* ---------------- tema claro / oscuro / sistema (ruedita) ----------------
   * El script del <head> ya aplicó el tema antes de pintar (sin parpadeo).
   * Aquí solo se guardan los cambios y se marcan los botones del cajón.
   * Por defecto "sistema": como tenga el teléfono u ordenador. */
  function aplicarTema(tema) {
    var resuelto = tema === 'sistema'
      ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro')
      : tema;
    escribirLocal('hiromi-panel-tema', tema);
    document.documentElement.setAttribute('data-tema', resuelto);
    document.querySelectorAll('.btn-tema').forEach(function (b) {
      b.classList.toggle('activo', b.getAttribute('data-tema') === tema);
    });
    sincronizarInterruptoresTema();
  }
  function sincronizarInterruptoresTema() {
    var t = leerLocal('hiromi-panel-tema') || 'sistema';
    var res = document.documentElement.getAttribute('data-tema');
    var o = $('sw-tema-oscuro'), s = $('sw-tema-sistema');
    if (o) { o.checked = res === 'oscuro' && t !== 'sistema'; var e = $('sw-tema-oscuro-estado'); if (e) e.textContent = o.checked ? 'ON' : 'OFF'; }
    if (s) { s.checked = t === 'sistema'; var e2 = $('sw-tema-sistema-estado'); if (e2) e2.textContent = s.checked ? 'ON' : 'OFF'; }
  }
  function abrirAjustes() {
    cerrarMenuLateral();
    sincronizarInterruptoresAjustes();
    document.querySelectorAll('.btn-tema').forEach(function (b) {
      b.classList.toggle('activo', b.getAttribute('data-tema') === (leerLocal('hiromi-panel-tema') || 'sistema'));
    });
    $('ajustes-drawer').classList.remove('oculto');
    $('ajustes-fondo').classList.remove('oculto');
  }
  function cerrarAjustes() {
    $('ajustes-drawer').classList.add('oculto');
    $('ajustes-fondo').classList.add('oculto');
  }
  var btnAj = $('btn-ajustes');
  if (btnAj) btnAj.addEventListener('click', abrirAjustes);
  var btnAjC = $('ajustes-cerrar');
  if (btnAjC) btnAjC.addEventListener('click', cerrarAjustes);
  var fondoAj = $('ajustes-fondo');
  if (fondoAj) fondoAj.addEventListener('click', cerrarAjustes);
  var btnAjB = $('ajustes-bloquear');
  if (btnAjB) btnAjB.addEventListener('click', function () { cerrarAjustes(); bloquearPantalla(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { cerrarAjustes(); cerrarMenuLateral(); cerrarModales(); } });
  document.querySelectorAll('.btn-tema').forEach(function (b) {
    b.addEventListener('click', function () { aplicarTema(b.getAttribute('data-tema')); });
  });
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
    if ((leerLocal('hiromi-panel-tema') || 'sistema') === 'sistema') aplicarTema('sistema');
  });

  /* ---------------- interruptores de Ajustes (un toque, sin paneles) ----------------
   * Tema, doble seguridad, avisos, huella/rostro y revisión de reseñas.
   * Cada uno se aplica de una vez: el tema en este dispositivo, la doble
   * seguridad y la moderación en el servidor, los avisos pidiendo el
   * permiso al dispositivo, y la huella registrando la llave del sistema. */
  var moderacionActiva = true;
  function ponerInterruptor(id, estadoId, on) {
    var sw = $(id); if (sw) sw.checked = !!on;
    var e = $(estadoId); if (e) e.textContent = on ? 'ON' : 'OFF';
  }
  function notaInterruptores(txt) { var n = $('nota-interruptores'); if (n) n.textContent = txt || ''; }
  var swOsc = $('sw-tema-oscuro');
  if (swOsc) swOsc.addEventListener('change', function () { aplicarTema(swOsc.checked ? 'oscuro' : 'claro'); });
  var swSis = $('sw-tema-sistema');
  if (swSis) swSis.addEventListener('change', function () { aplicarTema(swSis.checked ? 'sistema' : 'claro'); });
  async function cambiar2fa(activo) {
    if (!sesion || sesion.rol !== 'maestro') { ponerInterruptor('sw-2fa', 'sw-2fa-estado', false); ponerInterruptor('sw-2fa-seg', 'sw-2fa-seg-estado', false); notaInterruptores('Solo el maestro puede cambiar la doble seguridad.'); return; }
    var j = await llamar('ajustes2fa', { activo: activo });
    if (!j.ok) { ponerInterruptor('sw-2fa', 'sw-2fa-estado', !activo); ponerInterruptor('sw-2fa-seg', 'sw-2fa-seg-estado', !activo); notaInterruptores(j.error || 'No se pudo cambiar la doble seguridad.'); return; }
    ponerInterruptor('sw-2fa', 'sw-2fa-estado', activo); ponerInterruptor('sw-2fa-seg', 'sw-2fa-seg-estado', activo);
    var e2fa = $('estado-2fa'); if (e2fa) e2fa.textContent = 'Estado: ' + (activo ? 'activada.' : 'desactivada.');
    notaInterruptores(j.mensaje || (activo ? 'Doble seguridad activada.' : 'Doble seguridad desactivada.'));
  }
  var sw2 = $('sw-2fa'); if (sw2) sw2.addEventListener('change', function () { cambiar2fa(sw2.checked); });
  var sw2s = $('sw-2fa-seg'); if (sw2s) sw2s.addEventListener('change', function () { cambiar2fa(sw2s.checked); });
  var swN = $('sw-notifs');
  if (swN) swN.addEventListener('change', async function () {
    if (!swN.checked) { escribirLocal('hiromi-panel-notifs', '0'); ponerInterruptor('sw-notifs', 'sw-notifs-estado', false); notaInterruptores('Avisos apagados en este dispositivo.'); return; }
    if (!('Notification' in window)) { ponerInterruptor('sw-notifs', 'sw-notifs-estado', false); notaInterruptores('Este navegador no admite avisos.'); return; }
    var permiso = await Notification.requestPermission();
    if (permiso === 'granted') { escribirLocal('hiromi-panel-notifs', '1'); ponerInterruptor('sw-notifs', 'sw-notifs-estado', true); notaInterruptores('Avisos activados en este dispositivo.'); }
    else { escribirLocal('hiromi-panel-notifs', '0'); ponerInterruptor('sw-notifs', 'sw-notifs-estado', false); notaInterruptores('Permiso de avisos denegado en este dispositivo. Actívalo en los ajustes del navegador si lo quieres.'); }
  });
  var swB = $('sw-bio');
  if (swB) swB.addEventListener('change', function () {
    var real = $('interruptor-bio'); if (!real) return;
    real.checked = swB.checked; real.dispatchEvent(new Event('change'));
  });
  var swM = $('sw-moderacion');
  if (swM) swM.addEventListener('change', async function () {
    if (!sesion || sesion.rol !== 'maestro') { ponerInterruptor('sw-moderacion', 'sw-moderacion-estado', moderacionActiva); notaInterruptores('Solo el maestro puede cambiar la revisión de reseñas.'); return; }
    if (!swM.checked) {
      var siM = await preguntar('⭐ ¿Apagar la revisión de reseñas?', 'Si lo apagas, las reseñas nuevas se publicarán solas en la web, sin que las revises.', 'Sí, apagar');
      if (!siM) { ponerInterruptor('sw-moderacion', 'sw-moderacion-estado', true); return; }
    }
    var j = await llamar('ajusteModeracion', { activo: swM.checked });
    if (!j.ok) { ponerInterruptor('sw-moderacion', 'sw-moderacion-estado', moderacionActiva); notaInterruptores(j.error || 'No se pudo cambiar la revisión de reseñas.'); return; }
    moderacionActiva = swM.checked;
    ponerInterruptor('sw-moderacion', 'sw-moderacion-estado', moderacionActiva);
    notaInterruptores(j.mensaje || (moderacionActiva ? 'Revisión de reseñas activada.' : 'Revisión de reseñas desactivada.'));
  });
  function sincronizarInterruptoresAjustes() {
    sincronizarInterruptoresTema();
    ponerInterruptor('sw-notifs', 'sw-notifs-estado', leerLocal('hiromi-panel-notifs') === '1' && ('Notification' in window) && Notification.permission === 'granted');
    ponerInterruptor('sw-moderacion', 'sw-moderacion-estado', moderacionActiva);
    var rb = $('interruptor-bio'); if (rb) ponerInterruptor('sw-bio', 'sw-bio-estado', rb.checked);
    if (sesion && sesion.rol === 'maestro') {
      llamar('usuarios', {}).then(function (ju) {
        if (ju && ju.ok && ju.ajustes) {
          var on = !!ju.ajustes.dobleSeguridadActiva;
          ponerInterruptor('sw-2fa', 'sw-2fa-estado', on); ponerInterruptor('sw-2fa-seg', 'sw-2fa-seg-estado', on);
          var e2fa = $('estado-2fa'); if (e2fa) e2fa.textContent = 'Estado: ' + (on ? 'activada.' : 'desactivada.');
        }
      }).catch(function () {});
    } else { ponerInterruptor('sw-2fa', 'sw-2fa-estado', false); ponerInterruptor('sw-2fa-seg', 'sw-2fa-seg-estado', false); }
  }

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function mensaje(html, clase) {
    var m = $('mensaje'); if (!m) return;
    m.innerHTML = html ? '<div class="' + (clase || 'ok') + '">' + html + '</div>' : '';
  }
  function leerLocal(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function escribirLocal(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function borrarLocal(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function token() { return leerLocal(SESION_KEY); }
  function guardarToken(t) { escribirLocal(SESION_KEY, t); }
  function borrarToken() { borrarLocal(SESION_KEY); }
  function guardarId(u) { if (u) escribirLocal(ID_KEY, u); }

  async function llamar(accion, extra, opts) {
    var cuerpo = Object.assign({ accion: accion, token: token() }, extra || {});
    var r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    var j = await r.json().catch(function () { return { ok: false, error: 'Respuesta no válida del servidor.' }; });
    if (!r.ok && !j.error) j.error = 'Error ' + r.status;
    /* Un 401 nunca debe enseñar el login cuando aún no hay cuentas:
     * si no existe ninguna cuenta no hay sesión que haya caducado ni
     * usuario que encontrar; toca la pantalla de crear la primera. Las
     * llamadas de arranque (estado, sesion) son silenciosas y deciden
     * ellas mismas qué pantalla toca, sin este atajo. */
    if (r.status === 401 && !(opts && opts.silencioso)) {
      borrarToken();
      if (sinCuentas === false) { mostrarCrearPrimera(); }
      else { mostrarLogin('Tu sesión caducó. Vuelve a entrar.'); }
    }
    return j;
  }

  /* ---------------- ojito: mostrar / ocultar contraseña ---------------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-ojo]');
    if (!b) return;
    var input = $(b.getAttribute('data-ojo'));
    if (!input) return;
    var mostrar = input.type === 'password';
    input.type = mostrar ? 'text' : 'password';
    b.setAttribute('aria-pressed', mostrar ? 'true' : 'false');
    b.innerHTML = '<svg class="ico-line ico-ojo" aria-hidden="true"><use href="#i-ojo"/></svg>';
    input.focus();
  });

  /* ------------------------------ login ------------------------------ */
  function mostrarLogin(error) {
    $('pantalla-login').classList.remove('oculto');
    $('pantalla-crear-primera').classList.add('oculto');
    $('pantalla-panel').classList.add('oculto');
    $('pantalla-bloqueo').classList.add('oculto');
    $('quien').classList.add('oculto');
    var guardado = leerLocal(ID_KEY);
    if (guardado && !$('login-usuario').value) $('login-usuario').value = guardado;
    if (error) { var el = $('login-error'); el.textContent = error; el.classList.remove('oculto'); }
  }
  /* Primera cuenta: solo si todavía no hay ninguna. En cuanto existe una,
   * esta pantalla desaparece y /editar solo muestra el portal de entrada. */
  var tokenPrimera = null;
  function mostrarCrearPrimera() {
    $('pantalla-crear-primera').classList.remove('oculto');
    $('pantalla-login').classList.add('oculto');
    $('pantalla-panel').classList.add('oculto');
    $('pantalla-bloqueo').classList.add('oculto');
    $('quien').classList.add('oculto');
  }
  function mostrarPanel() {
    $('pantalla-login').classList.add('oculto');
    $('pantalla-crear-primera').classList.add('oculto');
    $('pantalla-bloqueo').classList.add('oculto');
    $('pantalla-panel').classList.remove('oculto');
    $('quien').classList.remove('oculto');
    $('quien-texto').textContent = sesion.usuario + ' · ' + (sesion.rol === 'maestro' ? 'maestro' : 'editor');
    var idAct = $('id-actual'); if (idAct) idAct.textContent = sesion.usuario;
    actualizarSaludo();
    var esMaestro = sesion.rol === 'maestro';
    var miUsuarios = document.querySelector('.menu-item[data-ir-pestana="usuarios"]');
    if (miUsuarios) miUsuarios.classList.toggle('oculto', !esMaestro);
    $('caja-2fa-ajustes').classList.toggle('oculto', !esMaestro);
    armarBloqueo();
    cargarContenido();
    cargarResumenInicio();
    actualizarBioPropia();
    mostrarPwa();
    var hashTab = (location.hash || '').replace('#', '');
    if (['contenido', 'medios', 'resenas', 'usuarios', 'historial', 'seguridad', 'instalar'].indexOf(hashTab) >= 0) irPestana(hashTab);
    // Aviso automático del historial al entrar: si se acerca al límite,
    // avisa arriba para descargar en Excel, Word o PDF y borrarlo.
    llamar('registro', {}).then(function (jr) {
      if (jr && jr.ok && jr.aviso && jr.mensajeAviso) mensaje(esc(jr.mensajeAviso), 'error');
    }).catch(function () {});
  }
  /* ---------- Bloqueo con biometría (en vez de cerrar sesión) ----------
   * Tras 15 min sin tocar el panel, la pantalla se bloquea pero la sesión
   * SIGUE VIVA y los cambios sin guardar SIGUEN EN MEMORIA. Para seguir,
   * basta la huella/rostro del dispositivo; si la llave falla, la
   * contraseña guardada es el respaldo. */
  function armarBloqueo() {
    if (temporizadorBloqueo) clearTimeout(temporizadorBloqueo);
    temporizadorBloqueo = setTimeout(bloquearPantalla, INACTIVIDAD_MS);
  }
  function actividad() {
    if (bloqueado) return;
    armarBloqueo();
    var ahora = Date.now();
    if (ahora - ultimoRenovar > RENOVAR_MS) {
      ultimoRenovar = ahora;
      llamar('renovarSesion', {}).then(function (j) { if (j.ok && j.token) guardarToken(j.token); }).catch(function () {});
    }
  }
  ['click', 'keydown', 'input', 'touchstart'].forEach(function (ev) {
    document.addEventListener(ev, actividad, { passive: true });
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) actividad();
  });
  function bloquearPantalla() {
    if (!sesion || bloqueado) return;
    bloqueado = true;
    $('bloqueo-usuario').textContent = sesion.usuario;
    $('bloqueo-error').classList.add('oculto');
    $('bloqueo-pass').classList.add('oculto');
    $('pantalla-bloqueo').classList.remove('oculto');
    $('pantalla-panel').classList.add('oculto');
  }
  async function desbloquearConPasskey() {
    var err = $('bloqueo-error'); err.classList.add('oculto');
    var j = await entrarConPasskey(sesion.usuario, err);
    if (!j) return;
    guardarToken(j.token); sesion = { usuario: j.usuario, rol: j.rol };
    bloqueado = false;
    $('pantalla-bloqueo').classList.add('oculto');
    $('pantalla-panel').classList.remove('oculto');
    armarBloqueo();
  }
  $('btn-desbloquear-bio').addEventListener('click', desbloquearConPasskey);
  $('btn-bloquear').addEventListener('click', bloquearPantalla);
  $('btn-bloqueo-pass').addEventListener('click', function () {
    $('bloqueo-pass').classList.remove('oculto');
    $('bloqueo-contrasena').focus();
  });
  $('form-bloqueo').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = $('bloqueo-error'); err.classList.add('oculto');
    var j = await llamar('login', { usuario: sesion.usuario, contrasena: $('bloqueo-contrasena').value, token: '' });
    if (!j.ok) { err.textContent = j.error || 'Contraseña incorrecta.'; err.classList.remove('oculto'); return; }
    if (j.requiere2fa) { err.textContent = 'Tienes la doble seguridad activa: entra desde la pantalla de inicio con tu contraseña y el código.'; err.classList.remove('oculto'); return; }
    guardarToken(j.token); sesion = { usuario: j.usuario, rol: j.rol };
    bloqueado = false;
    $('form-bloqueo').reset();
    $('pantalla-bloqueo').classList.add('oculto');
    $('pantalla-panel').classList.remove('oculto');
    armarBloqueo();
  });
  /* ---------- Modales del panel (en vez de las ventanitas grises) ----------
   * preguntar(): Sí / Cancelar con el estilo violeta + ámbar.
   * pedirLlave(): antes de una acción sensible, pide la llave de
   * seguridad del dispositivo (huella/rostro/PIN/patrón). Si falla o se
   * te olvida, sale la contraseña como respaldo. Si marcas "Recordar",
   * la próxima vez la huella va primero. */
  var LLAVE_KEY = 'hiromi-panel-llave-recordada';
  function abrirModal(id) { $('modal-fondo').classList.remove('oculto'); $(id).classList.remove('oculto'); }
  function cerrarModales() { $('modal-fondo').classList.add('oculto'); $('modal-confirmar').classList.add('oculto'); $('modal-llave').classList.add('oculto'); }
  function preguntar(titulo, texto, textoSi) {
    return new Promise(function (res) {
      $('modal-titulo').textContent = titulo;
      $('modal-texto').textContent = texto;
      var btnSi = $('modal-si'); btnSi.textContent = textoSi || 'Sí, hacerlo';
      abrirModal('modal-confirmar');
      function fin(v) { cerrarModales(); btnSi.onclick = null; $('modal-no').onclick = null; $('modal-fondo').onclick = null; res(v); }
      btnSi.onclick = function () { fin(true); };
      $('modal-no').onclick = function () { fin(false); };
      $('modal-fondo').onclick = function () { fin(false); };
    });
  }
  function pedirLlave(accionTexto) {
    return new Promise(function (res) {
      var err = $('llave-error'); err.classList.add('oculto');
      $('llave-texto').textContent = 'Antes de ' + accionTexto + ', comprueba que eres tú con la llave de este dispositivo.';
      $('form-llave').reset();
      var rec = leerLocal(LLAVE_KEY) === '1';
      $('llave-recordar').checked = rec;
      abrirModal('modal-llave');
      var btnBio = $('llave-bio');
      if (rec) btnBio.focus();
      function fin(v) {
        cerrarModales();
        btnBio.onclick = null; $('form-llave').onsubmit = null; $('llave-cancelar').onclick = null; $('modal-fondo').onclick = null;
        res(v);
      }
      btnBio.onclick = async function () {
        err.classList.add('oculto');
        var j = await entrarConPasskey(sesion.usuario, err);
        if (!j) return; // el error ya se muestra; queda la contraseña
        guardarToken(j.token);
        escribirLocal(LLAVE_KEY, $('llave-recordar').checked ? '1' : '0');
        mensaje('✅ Eres tú. Sigue.', 'ok');
        fin(true);
      };
      $('form-llave').onsubmit = async function (e) {
        e.preventDefault();
        err.classList.add('oculto');
        var j = await llamar('verificarClave', { contrasena: $('llave-clave').value });
        if (!j.ok) { err.textContent = j.error || 'Contraseña incorrecta.'; err.classList.remove('oculto'); return; }
        escribirLocal(LLAVE_KEY, $('llave-recordar').checked ? '1' : '0');
        fin(true);
      };
      $('llave-cancelar').onclick = function () { fin(false); };
      $('modal-fondo').onclick = function () { fin(false); };
    });
  }
  /* Cerrar sesión en ESTE dispositivo: solo a propósito. Sale un panel
   * con Sí, cerrar sesión / Cancelar. No es lo normal: lo normal es
   * bloquear con biometría y seguir. */
  function cerrarSesionAhora() {
    borrarToken(); sesion = null; bloqueado = false;
    if (temporizadorBloqueo) clearTimeout(temporizadorBloqueo);
    location.reload();
  }
  async function pedirCerrarSesion() {
    var si = await preguntar('🚪 ¿Cerrar la sesión?', 'Saldrás del panel en este dispositivo. Tendrás que volver a entrar con tu ID y tu huella/rostro o contraseña. Tus cambios guardados quedan; los sin guardar, no.', 'Sí, cerrar sesión');
    if (si) cerrarSesionAhora();
  }
  var btnCerrar = $('btn-cerrar-sesion');
  if (btnCerrar) btnCerrar.addEventListener('click', pedirCerrarSesion);
  var btnCerrarAj = $('ajustes-cerrar-sesion');
  if (btnCerrarAj) btnCerrarAj.addEventListener('click', function () { cerrarAjustes(); pedirCerrarSesion(); });
  var btnCerrarMenu = $('menu-cerrar-sesion');
  if (btnCerrarMenu) btnCerrarMenu.addEventListener('click', function () { cerrarMenuLateral(); pedirCerrarSesion(); });
  var btnBloqSesion = $('btn-bloquear-sesion');
  if (btnBloqSesion) btnBloqSesion.addEventListener('click', bloquearPantalla);
  $('form-login').addEventListener('submit', async function (e) {
    e.preventDefault();
    /* Sin cuentas no se puede entrar: toca crear la primera. */
    if (sinCuentas === false) { mostrarCrearPrimera(); return; }
    var usuario = $('login-usuario').value.trim();
    var contrasena = $('login-contrasena').value;
    var err = $('login-error'); err.classList.add('oculto');
    var j = await llamar('login', { usuario: usuario, contrasena: contrasena, token: '' });
    if (!j.ok) { err.textContent = j.error || 'No se pudo entrar.'; err.classList.remove('oculto'); return; }
    if (j.requiere2fa) {
      preToken2fa = j.preToken;
      $('caja-2fa').classList.remove('oculto');
      $('codigo-2fa').focus();
      return;
    }
    guardarToken(j.token); guardarId(j.usuario); sesion = { usuario: j.usuario, rol: j.rol };
    mostrarPanel();
  });
  /* Crear la PRIMERA cuenta (maestro): Luis mismo, en /editar. ID +
   * contraseña + repetir contraseña, con ojito en cada una. Al crearla
   * sale el check verde de que se creó y se guardó todo, y el botón para
   * entrar al panel. Esta pantalla solo existe mientras no haya cuentas. */
  $('form-primera').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = $('primera-error'), ok = $('primera-ok');
    err.classList.add('oculto'); ok.classList.add('oculto');
    $('caja-primera-entrar').classList.add('oculto');
    var id = $('primera-id').value.trim();
    var p1 = $('primera-pass').value, p2 = $('primera-pass2').value;
    if (p1 !== p2) { err.textContent = 'Las contraseñas no coinciden. Escríbelas otra vez (puedes usar el ojo 👁 para verlas).'; err.classList.remove('oculto'); return; }
    if (p1.length < 8) { err.textContent = 'La contraseña debe tener al menos 8 caracteres.'; err.classList.remove('oculto'); return; }
    var j = await llamar('crearPrimeraCuenta', { usuario: id, contrasena: p1, repetirContrasena: p2, token: '' });
    if (!j.ok) { err.textContent = j.error || 'No se pudo crear la cuenta.'; err.classList.remove('oculto'); return; }
    tokenPrimera = j;
    ok.innerHTML = '✓ <strong>Cuenta creada.</strong> Tu cuenta <strong>' + esc(j.usuario) + '</strong> se creó y se guardó todo correctamente. Ya eres el maestro del panel: tu cuenta y tus datos no caducan.';
    ok.classList.remove('oculto');
    $('caja-primera-entrar').classList.remove('oculto');
    $('form-primera').reset();
  });
  $('btn-primera-entrar').addEventListener('click', function () {
    if (!tokenPrimera) return;
    guardarToken(tokenPrimera.token); guardarId(tokenPrimera.usuario);
    sesion = { usuario: tokenPrimera.usuario, rol: tokenPrimera.rol };
    tokenPrimera = null;
    mostrarPanel();
  });
  $('btn-2fa').addEventListener('click', async function () {
    var codigo = $('codigo-2fa').value.trim();
    var j = await llamar('login2fa', { preToken: preToken2fa, codigo: codigo, token: '' });
    if (!j.ok) { var err = $('login-error'); err.textContent = j.error; err.classList.remove('oculto'); return; }
    guardarToken(j.token); guardarId(j.usuario); sesion = { usuario: j.usuario, rol: j.rol };
    mostrarPanel();
  });
  /* Entrar con solo el ID + la llave del dispositivo (huella/rostro).
   * No pide contraseña: el sistema del dispositivo comprueba la huella,
   * el rostro, el PIN, el patrón o su contraseña. Devuelve la respuesta
   * del servidor o null si falla (y escribe el error). */
  async function entrarConPasskey(usuario, err) {
    if (!usuario) { err.textContent = 'Escribe primero tu ID de usuario.'; err.classList.remove('oculto'); return null; }
    if (!window.PublicKeyCredential) { err.textContent = 'Este navegador o dispositivo no admite huella/rostro para entrar. Usa la contraseña como respaldo.'; err.classList.remove('oculto'); return null; }
    try {
      var reto = await llamar('webauthnReto', { proposito: 'login', usuario: usuario, token: '' });
      if (!reto.ok) { err.textContent = reto.error; err.classList.remove('oculto'); return null; }
      var cred = await navigator.credentials.get({
        publicKey: {
          challenge: b64ABuf(reto.reto), rpId: reto.rpId,
          allowCredentials: (reto.permitidas || []).map(function (p) { return { id: b64ABuf(p.id), type: 'public-key' }; }),
          userVerification: 'required', timeout: 60000,
        },
      });
      var assertion = {
        id: bufAB64(cred.rawId), type: cred.type,
        response: {
          clientDataJSON: bufAB64(cred.response.clientDataJSON),
          authenticatorData: bufAB64(cred.response.authenticatorData),
          signature: bufAB64(cred.response.signature),
          userHandle: cred.response.userHandle ? bufAB64(cred.response.userHandle) : null,
        },
      };
      var j = await llamar('webauthnLogin', { assertion: b64Json(assertion), desafioFirmado: reto.desafioFirmado, token: '' });
      if (!j.ok) { err.textContent = j.error; err.classList.remove('oculto'); return null; }
      return j;
    } catch (e2) {
      err.textContent = 'No se pudo usar la huella/rostro: ' + (e2 && e2.name === 'NotAllowedError' ? 'cancelado, o sin huella/rostro/PIN en el dispositivo. Prueba con la contraseña como respaldo.' : (e2.message || 'inténtalo de nuevo.'));
      err.classList.remove('oculto');
      return null;
    }
  }
  $('btn-passkey').addEventListener('click', async function () {
    /* Sin cuentas no hay huella/rostro que usar: toca crear la primera. */
    if (sinCuentas === false) { mostrarCrearPrimera(); return; }
    var usuario = $('login-usuario').value.trim();
    var err = $('login-error'); err.classList.add('oculto');
    var j = await entrarConPasskey(usuario, err);
    if (!j) return;
    guardarToken(j.token); guardarId(j.usuario); sesion = { usuario: j.usuario, rol: j.rol };
    mostrarPanel();
  });

  /* ------------------------- WebAuthn (passkey) ------------------------- */
  function bufAB64(buf) {
    var bytes = new Uint8Array(buf); var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
  function b64ABuf(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s); var buf = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return buf.buffer;
  }
  function b64Json(obj) { return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))); }
  function blobToBase64(blob) { return new Promise(function (res2, rej) { var r = new FileReader(); r.onload = function () { res2(r.result); }; r.onerror = rej; r.readAsDataURL(blob); }); }

  /* Interruptor de biometría (un toque, todo automático). Maestro: ON =
   * activa el permiso + registra la huella/rostro de ESTE dispositivo;
   * OFF = la quita (borra sus passkeys). Editor: ON = registra su
   * huella en este dispositivo (el maestro tiene que haberla activado
   * antes); OFF no la puede quitar él, lo hace el maestro. */
  var BIO_KEY = 'hiromi-panel-bio-registrada';
  function bioDisponible() {
    if (!window.PublicKeyCredential) return Promise.resolve(false);
    if (window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
      return window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(function () { return false; });
    }
    return Promise.resolve(true);
  }
  async function registrarBioPropia() {
    if (!window.PublicKeyCredential) throw new Error('sin-soporte');
    var reto = await llamar('webauthnReto', { proposito: 'registro', usuario: sesion.usuario });
    if (!reto.ok) throw new Error(reto.error || 'No se pudo registrar.');
    var cred = await navigator.credentials.create({ publicKey: {
      challenge: b64ABuf(reto.reto), rp: { name: 'Hiromi Global', id: reto.rpId },
      user: { id: b64ABuf(bufAB64(new TextEncoder().encode(sesion.usuario))), name: sesion.usuario, displayName: sesion.usuario },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      timeout: 60000, attestation: 'none' } });
    var attestation = { id: bufAB64(cred.rawId), type: cred.type, response: { clientDataJSON: bufAB64(cred.response.clientDataJSON), attestationObject: bufAB64(cred.response.attestationObject) } };
    var j = await llamar('webauthnRegistrar', { attestation: b64Json(attestation), desafioFirmado: reto.desafioFirmado, dispositivo: (navigator.userAgentData && navigator.userAgentData.platform) || 'Este dispositivo' });
    if (!j.ok) throw new Error(j.error || 'No se pudo registrar.');
    return j;
  }
  function bioLinea(t) { var el = $('bio-linea'); if (el) el.textContent = t; }
  function bioEstado(on) { var s = $('bio-estado'); if (s) s.textContent = on ? 'ON' : 'OFF'; var sw = $('interruptor-bio'); if (sw) sw.checked = !!on; ponerInterruptor('sw-bio', 'sw-bio-estado', !!on); }
  async function actualizarBioPropia() {
    var sw = $('interruptor-bio'); if (!sw || !sesion) return;
    var okDisp = await bioDisponible();
    if (!okDisp) { sw.disabled = true; bioEstado(false); bioLinea('📵 Este dispositivo no tiene huella ni rostro. Entra con tu contraseña.'); return; }
    sw.disabled = false;
    if (sesion.rol === 'maestro') {
      try { var ju = await llamar('usuarios', {}); var yo = (ju.usuarios || []).find(function (u) { return u.usuario === sesion.usuario; });
        var on = !!(yo && yo.biometriaActiva && yo.passkeys && yo.passkeys.length);
        bioEstado(on); bioLinea(on ? '✅ Huella/rostro activa en este dispositivo.' : 'Ponlo en ON y el teléfono te pedirá tu huella o rostro.');
      } catch (e) { bioLinea('Ponlo en ON y el teléfono te pedirá tu huella o rostro.'); }
    } else {
      var reg = leerLocal(BIO_KEY + '-' + sesion.usuario) === '1';
      bioEstado(reg); bioLinea(reg ? '✅ Huella/rostro registrada en este dispositivo.' : 'Ponlo en ON para registrar tu huella/rostro en este dispositivo. Antes el maestro tiene que activarla para ti.');
    }
  }
  var swBio = $('interruptor-bio');
  if (swBio) swBio.addEventListener('change', async function () {
    var err = $('bio-error'), ok = $('bio-ok');
    err.classList.add('oculto'); ok.classList.add('oculto');
    var encender = swBio.checked;
    if (!encender) {
      if (sesion.rol !== 'maestro') { bioEstado(leerLocal(BIO_KEY + '-' + sesion.usuario) === '1'); bioLinea('Para quitarla, pídele al maestro que la desactive en Usuarios.'); return; }
      var j = await llamar('biometria', { usuario: sesion.usuario, activa: false });
      if (!j.ok) { bioEstado(true); err.textContent = j.error; err.classList.remove('oculto'); return; }
      borrarLocal(BIO_KEY + '-' + sesion.usuario);
      bioEstado(false); bioLinea('Huella/rostro quitada. La contraseña sigue valiendo.');
      ok.textContent = '✅ Huella/rostro quitada.'; ok.classList.remove('oculto'); return;
    }
    var disp = await bioDisponible();
    if (!disp) { bioEstado(false); bioLinea('📵 Este dispositivo no tiene huella ni rostro. Entra con tu contraseña.'); return; }
    try {
      if (sesion.rol === 'maestro') {
        var ja = await llamar('biometria', { usuario: sesion.usuario, activa: true });
        if (!ja.ok) { bioEstado(false); err.textContent = ja.error; err.classList.remove('oculto'); return; }
      }
      await registrarBioPropia();
      escribirLocal(BIO_KEY + '-' + sesion.usuario, '1');
      bioEstado(true); bioLinea('✅ Huella/rostro activa en este dispositivo.');
      ok.textContent = '✅ Huella/rostro activada en este dispositivo.'; ok.classList.remove('oculto');
    } catch (e2) {
      if (sesion.rol === 'maestro') { await llamar('biometria', { usuario: sesion.usuario, activa: false }).catch(function () {}); }
      bioEstado(false);
      var msg = (e2 && e2.message) || '';
      bioLinea(msg.indexOf('no está activada') >= 0 ? 'El maestro aún no activó la biometría para ti. Pídele que la active en Usuarios.' : 'No se registró la huella/rostro. Prueba otra vez o entra con tu contraseña.');
      err.textContent = (e2 && e2.name === 'NotAllowedError') ? 'Se canceló. Vuelve a ponerlo en ON para intentarlo.' : (msg && msg !== 'sin-soporte' ? msg : 'Este dispositivo no tiene huella ni rostro.');
      err.classList.remove('oculto');
    }
  });


  /* ------------------------------ secciones ------------------------------
   * Ya no hay barra de botones fuera: cada sección se abre desde el panel
   * lateral izquierdo (o desde las tarjetas de Inicio). La elegida queda
   * sombreada en violeta oscuro en el menú, para que se sepa cuál es. */
  function irPestana(t) {
    document.querySelectorAll('.menu-item[data-ir-pestana]').forEach(function (b) {
      b.classList.toggle('elegido', b.getAttribute('data-ir-pestana') === t);
    });
    ['inicio', 'contenido', 'medios', 'resenas', 'usuarios', 'historial', 'seguridad', 'instalar'].forEach(function (x) {
      $('tab-' + x).classList.toggle('oculto', x !== t);
    });
    cerrarAjustes(); cerrarMenuLateral();
    var bAtras = $('btn-atras'); if (bAtras) bAtras.classList.toggle('oculto', t === 'inicio');
    if (t === 'usuarios') cargarUsuarios();
    if (t === 'historial') cargarHistorial();
    if (t === 'medios') pintarMedios();
    if (t === 'resenas') cargarResenas();
    if (t === 'inicio') cargarResumenInicio();
    if (t === 'instalar') mostrarPwa();
    try { if (history.replaceState) history.replaceState(null, '', '#' + t); } catch (e) {}
    window.scrollTo({ top: 0 });
  }

  /* Atajos: las tarjetas de Inicio y del cajón de Ajustes llevan directo
   * a su sección (mismo clic que la barra de secciones). */
  document.addEventListener('click', function (e) {
    var ir = e.target.closest('[data-ir-pestana]');
    if (!ir) return;
    irPestana(ir.getAttribute('data-ir-pestana'));
  });

  /* Resumen de Inicio: reseñas pendientes, cuentas e historial, de un vistazo. */
  async function cargarResumenInicio() {
    var sr = $('stat-resenas'), su = $('stat-usuarios'), sh = $('stat-historial');
    if (!sr && !su && !sh) return;
    try {
      var jr = await llamar('resenas', { filtro: 'pendiente' });
      if (jr && jr.ok) {
        var n = (jr.resenas || []).length;
        sr.textContent = n; su.textContent = '…'; sh.textContent = '…';
        var b = $('burbuja-resenas');
        if (b) { b.textContent = n > 0 ? n : ''; b.classList.toggle('oculto', n === 0); }
        var np = $('n-pendientes'); if (np) np.textContent = n > 0 ? '(' + n + ')' : '';
        actualizarBadge(n);
      }
    } catch (e) {}
    try {
      if (sesion && sesion.rol === 'maestro') {
        var ju = await llamar('usuarios', {});
        if (ju && ju.ok) su.textContent = (ju.usuarios || []).length;
      } else { su.textContent = '—'; }
    } catch (e) {}
    try {
      var jh = await llamar('registro', {});
      if (jh && jh.ok) sh.textContent = (typeof jh.total === 'number' ? jh.total : (jh.entradas || []).length);
    } catch (e) {}
  }

  /* --------------------------- editor de texto --------------------------- */
  function campoTexto(ruta, etiqueta, valor, esArea) {
    var v = valor || '';
    var input = esArea
      ? '<textarea data-ruta="' + ruta + '">' + esc(v) + '</textarea>'
      : '<input data-ruta="' + ruta + '" value="' + esc(v) + '">';
    return '<label>' + esc(etiqueta) + '</label>' + input;
  }
  function campoIdiomas(rutaBase, etiqueta, campo, esArea) {
    if (!campo) return '';
    return '<div class="dos-columnas">'
      + '<div class="campo-es"><span>Español</span>' + campoTexto(rutaBase + '.es', etiqueta + ' (ES)', campo.es, esArea) + '</div>'
      + '<div class="campo-en"><span>English</span>' + campoTexto(rutaBase + '.en', etiqueta + ' (EN)', campo.en, esArea) + '</div>'
      + '</div>';
  }
  function campoLista(rutaBase, etiqueta, campo) {
    if (!campo) return '';
    var es = Array.isArray(campo.es) ? campo.es.join('\n') : '';
    var en = Array.isArray(campo.en) ? campo.en.join('\n') : '';
    return '<div class="dos-columnas">'
      + '<div class="campo-es"><span>Español — una línea por punto</span><textarea data-ruta="' + rutaBase + '.es" data-lista="1">' + esc(es) + '</textarea></div>'
      + '<div class="campo-en"><span>English — one line per point</span><textarea data-ruta="' + rutaBase + '.en" data-lista="1">' + esc(en) + '</textarea></div>'
      + '</div><p class="nota">' + esc(etiqueta) + '</p>';
  }
  function pintarEditor() {
    var c = contenido; if (!c) return;
    var h = '';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-inicio"/></svg> Portada</h2>'
      + campoIdiomas('portada.titulo', 'Título', c.portada.titulo)
      + campoIdiomas('portada.eslogan', 'Eslogan', c.portada.eslogan, true)
      + campoIdiomas('portada.cta', 'Botón de contacto', c.portada.cta)
      + campoIdiomas('portada.llamar', 'Botón: Llamar', c.portada.llamar)
      + campoIdiomas('portada.bajar', 'Botón: Bajar', c.portada.bajar)
      + campoIdiomas('portada.lema', 'Lema', c.portada.lema) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-usuarios"/></svg> Quiénes somos</h2>'
      + campoIdiomas('quienesSomos.titulo', 'Título', c.quienesSomos.titulo)
      + campoIdiomas('quienesSomos.texto', 'Texto', c.quienesSomos.texto, true)
      + campoIdiomas('quienesSomos.cita', 'Cita', c.quienesSomos.cita)
      + campoIdiomas('quienesSomos.resumen', 'Resumen', c.quienesSomos.resumen, true) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-acceso"/></svg> Servicios (7)</h2>';
    c.servicios.forEach(function (s, i) {
      h += '<details class="servicio"><summary>' + esc(s.titulo.es || s.id) + '</summary>'
        + campoIdiomas('servicios.' + i + '.titulo', 'Título', s.titulo)
        + campoIdiomas('servicios.' + i + '.descripcion', 'Descripción', s.descripcion, true)
        + campoIdiomas('servicios.' + i + '.subtitulo', 'Subtítulo', s.subtitulo)
        + campoLista('servicios.' + i + '.incluyeResumen', 'Qué incluye (resumen)', s.incluyeResumen)
        + campoLista('servicios.' + i + '.incluye', 'Qué incluye (detalle)', s.incluye)
        + campoIdiomas('servicios.' + i + '.espacios', 'Espacios', s.espacios)
        + campoLista('servicios.' + i + '.pasos', 'Cómo sigue el trabajo', s.pasos)
        + campoIdiomas('servicios.' + i + '.resultado', 'Qué queda hecho', s.resultado, true)
        + '</details>';
    });
    h += '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-foto"/></svg> Proyectos</h2>'
      + campoIdiomas('proyectos.titulo', 'Título', c.proyectos.titulo)
      + campoIdiomas('proyectos.intro', 'Introducción', c.proyectos.intro, true);
    c.proyectos.items.forEach(function (it, i) {
      h += campoIdiomas('proyectos.items.' + i + '.titulo', 'Proyecto ' + (i + 1), it.titulo);
    });
    h += '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-check"/></svg> Valor añadido</h2>'
      + campoIdiomas('valor.titulo', 'Título', c.valor.titulo);
    c.valor.items.forEach(function (it, i) {
      h += campoIdiomas('valor.items.' + i + '.titulo', 'Compromiso ' + (i + 1), it.titulo)
        + campoIdiomas('valor.items.' + i + '.texto', 'Texto ' + (i + 1), it.texto, true);
    });
    h += campoIdiomas('valor.cierre', 'Cierre', c.valor.cierre, true) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-actividad"/></svg> Cómo trabajamos</h2>'
      + campoIdiomas('comoTrabajamos.titulo', 'Título', c.comoTrabajamos.titulo)
      + campoLista('comoTrabajamos.pasos', 'Pasos', c.comoTrabajamos.pasos)
      + campoIdiomas('comoTrabajamos.resultado', 'Qué queda hecho', c.comoTrabajamos.resultado, true) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-historial"/></svg> Reserva</h2>'
      + campoIdiomas('reserva.titulo', 'Título', c.reserva.titulo)
      + campoIdiomas('reserva.texto', 'Texto', c.reserva.texto, true)
      + campoIdiomas('reserva.cta', 'Botón', c.reserva.cta) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-telefono"/></svg> Contacto</h2>'
      + campoIdiomas('contacto.titulo', 'Título', c.contacto.titulo)
      + campoIdiomas('contacto.intro', 'Introducción', c.contacto.intro, true)
      + campoIdiomas('contacto.texto', 'Texto', c.contacto.texto, true) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-menu"/></svg> Menú y apariencia</h2>'
      + campoIdiomas('menu.navegacion.quienesSomos', 'Menú: Quiénes somos', c.menu.navegacion.quienesSomos)
      + campoIdiomas('menu.navegacion.servicios', 'Menú: Servicios', c.menu.navegacion.servicios)
      + campoIdiomas('menu.navegacion.preguntas', 'Menú: Preguntas', c.menu.navegacion.preguntas)
      + campoIdiomas('menu.navegacion.equipo', 'Menú: Equipo', c.menu.navegacion.equipo)
      + campoIdiomas('menu.navegacion.valor', 'Menú: Valor', c.menu.navegacion.valor)
      + campoIdiomas('menu.navegacion.resenas', 'Menú: Reseñas', c.menu.navegacion.resenas)
      + campoIdiomas('menu.navegacion.contacto', 'Menú: Contacto', c.menu.navegacion.contacto)
      + campoIdiomas('menu.apariencia.claro', 'Apariencia: Claro', c.menu.apariencia.claro)
      + campoIdiomas('menu.apariencia.oscuro', 'Apariencia: Oscuro', c.menu.apariencia.oscuro)
      + campoIdiomas('menu.apariencia.sistema', 'Apariencia: Sistema', c.menu.apariencia.sistema)
      + campoIdiomas('menu.pie.derechos', 'Pie: derechos reservados', c.menu.pie.derechos) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-texto"/></svg> Etiquetas de servicios</h2>'
      + '<p class="nota">Estos textos se repiten en los 7 servicios: se editan una sola vez aquí y cambian en todos.</p>'
      + campoIdiomas('serviciosEtiquetas.seccion', 'Sección', c.serviciosEtiquetas.seccion)
      + campoIdiomas('serviciosEtiquetas.titulo', 'Título', c.serviciosEtiquetas.titulo)
      + campoIdiomas('serviciosEtiquetas.intro', 'Introducción', c.serviciosEtiquetas.intro, true)
      + campoIdiomas('serviciosEtiquetas.verDetalle', 'Botón: Ver el detalle', c.serviciosEtiquetas.verDetalle)
      + campoIdiomas('serviciosEtiquetas.incluye', 'Etiqueta: Incluye', c.serviciosEtiquetas.incluye)
      + campoIdiomas('serviciosEtiquetas.espacios', 'Etiqueta: Espacios', c.serviciosEtiquetas.espacios) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-ajustes"/></svg> Obra y maquinaria</h2>'
      + campoIdiomas('maquinaria.titulo', 'Título', c.maquinaria.titulo)
      + campoIdiomas('maquinaria.subtitulo', 'Subtítulo', c.maquinaria.subtitulo);
    c.maquinaria.items.forEach(function (it, i) {
      h += campoIdiomas('maquinaria.items.' + i, 'Máquina ' + (i + 1), it);
    });
    h += '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-ayuda"/></svg> Preguntas frecuentes</h2>'
      + campoIdiomas('preguntas.seccion', 'Sección', c.preguntas.seccion)
      + campoIdiomas('preguntas.titulo', 'Título', c.preguntas.titulo);
    c.preguntas.items.forEach(function (it, i) {
      h += campoIdiomas('preguntas.items.' + i + '.pregunta', 'Pregunta ' + (i + 1), it.pregunta)
        + campoIdiomas('preguntas.items.' + i + '.respuesta', 'Respuesta ' + (i + 1), it.respuesta, true);
    });
    h += '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-privacidad"/></svg> Confianza y sellos</h2>'
      + campoIdiomas('confianza.serviciosIntegrales', 'Servicios integrales', c.confianza.serviciosIntegrales)
      + campoIdiomas('confianza.idiomas', 'Idiomas', c.confianza.idiomas)
      + campoIdiomas('confianza.zona', 'Zona de trabajo', c.confianza.zona)
      + campoIdiomas('confianza.presupuesto', 'Presupuesto directo', c.confianza.presupuesto)
      + campoIdiomas('confianza.webSegura', 'Web segura', c.confianza.webSegura)
      + campoIdiomas('confianza.cifrada', 'Conexión cifrada', c.confianza.cifrada, true)
      + campoIdiomas('confianza.sinCookies', 'Sin cookies', c.confianza.sinCookies, true)
      + campoIdiomas('confianza.contactoDirecto', 'Contacto directo', c.confianza.contactoDirecto, true)
      + campoIdiomas('confianza.empresa', 'Empresa', c.confianza.empresa, true) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-actividad"/></svg> Actividad</h2>'
      + campoIdiomas('actividad.titulo', 'Título', c.actividad.titulo)
      + campoIdiomas('actividad.subtitulo', 'Subtítulo', c.actividad.subtitulo)
      + campoIdiomas('actividad.visitasHoy', 'Visitas de hoy', c.actividad.visitasHoy)
      + campoIdiomas('actividad.visitasTotal', 'Visitas en total', c.actividad.visitasTotal)
      + campoIdiomas('actividad.llamadas', 'Llamadas', c.actividad.llamadas)
      + campoIdiomas('actividad.resenas', 'Reseñas', c.actividad.resenas)
      + campoIdiomas('actividad.media', 'Media', c.actividad.media)
      + campoIdiomas('actividad.idiomas', 'Idiomas', c.actividad.idiomas)
      + campoIdiomas('actividad.zona', 'Zona', c.actividad.zona) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-info"/></svg> Formación (curso PRL)</h2>'
      + campoIdiomas('formacion.seccion', 'Sección', c.formacion.seccion)
      + campoIdiomas('formacion.titulo', 'Título', c.formacion.titulo, true)
      + campoIdiomas('formacion.texto', 'Texto', c.formacion.texto, true)
      + campoIdiomas('formacion.cta', 'Botón', c.formacion.cta) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-resena"/></svg> Reseñas (etiquetas del formulario)</h2>'
      + '<p class="nota">Las opiniones que dejan los clientes no se editan aquí: se moderan solas (sin vocabulario grosero). Aquí solo se editan los textos del formulario.</p>'
      + campoIdiomas('resenas.seccion', 'Sección', c.resenas.seccion)
      + campoIdiomas('resenas.titulo', 'Título', c.resenas.titulo)
      + campoIdiomas('resenas.primera', 'Sin reseñas todavía', c.resenas.primera, true)
      + campoIdiomas('resenas.verTodas', 'Ver todas las opiniones', c.resenas.verTodas)
      + campoIdiomas('resenas.estrellas', 'Pulse una estrella', c.resenas.estrellas)
      + campoIdiomas('resenas.nombre', 'Nombre', c.resenas.nombre)
      + campoIdiomas('resenas.servicio', 'Servicio', c.resenas.servicio)
      + campoIdiomas('resenas.comentario', 'Comentario', c.resenas.comentario)
      + campoIdiomas('resenas.enviar', 'Enviar reseña', c.resenas.enviar) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-actividad"/></svg> Calculadora de proyecto</h2>'
      + campoIdiomas('calculadora.titulo', 'Título', c.calculadora.titulo)
      + campoIdiomas('calculadora.subtitulo', 'Subtítulo', c.calculadora.subtitulo)
      + campoIdiomas('calculadora.texto', 'Texto', c.calculadora.texto, true)
      + campoIdiomas('calculadora.superficie', 'Superficie aproximada', c.calculadora.superficie)
      + campoIdiomas('calculadora.pedirVisita', 'Pedir visita y presupuesto', c.calculadora.pedirVisita)
      + campoIdiomas('calculadora.tamanoPequeno', 'Espacio pequeño', c.calculadora.tamanoPequeno)
      + campoIdiomas('calculadora.tamanoMediano', 'Espacio mediano', c.calculadora.tamanoMediano)
      + campoIdiomas('calculadora.tamanoGrande', 'Espacio grande', c.calculadora.tamanoGrande)
      + campoIdiomas('calculadora.sinLineas', 'Sin líneas marcadas', c.calculadora.sinLineas)
      + campoIdiomas('calculadora.primerPaso', 'Primer paso', c.calculadora.primerPaso, true) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-idioma"/></svg> Zona de trabajo</h2>'
      + campoIdiomas('zona.titulo', 'Título', c.zona.titulo)
      + campoIdiomas('zona.marbella', 'Marbella', c.zona.marbella, true)
      + campoIdiomas('zona.costa', 'Costa del Sol', c.zona.costa, true)
      + campoIdiomas('zona.estepona', 'Estepona', c.zona.estepona, true)
      + campoIdiomas('zona.fuengirola', 'Fuengirola', c.zona.fuengirola, true)
      + campoIdiomas('zona.mijas', 'Mijas', c.zona.mijas, true)
      + campoIdiomas('zona.benalmadena', 'Benalmádena', c.zona.benalmadena, true) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-actividad"/></svg> Cómo trabajamos (detalle)</h2>'
      + campoIdiomas('comoTrabajamos.seccion', 'Sección', c.comoTrabajamos.seccion)
      + campoIdiomas('comoTrabajamos.intro', 'Introducción', c.comoTrabajamos.intro, true);
    c.comoTrabajamos.pasosDetalle.forEach(function (it, i) {
      h += campoIdiomas('comoTrabajamos.pasosDetalle.' + i + '.titulo', 'Paso ' + (i + 1), it.titulo)
        + campoIdiomas('comoTrabajamos.pasosDetalle.' + i + '.texto', 'Texto paso ' + (i + 1), it.texto, true);
    });
    h += campoIdiomas('comoTrabajamos.queTenerAManoTitulo', 'Qué tener a mano (título)', c.comoTrabajamos.queTenerAManoTitulo)
      + campoIdiomas('comoTrabajamos.queTenerAMano', 'Qué tener a mano', c.comoTrabajamos.queTenerAMano, true) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-texto"/></svg> Más textos de la web</h2>'
      + campoIdiomas('masTextos.combinar', 'Combinar servicios', c.masTextos.combinar, true)
      + campoIdiomas('masTextos.cambios', 'Si algo cambia', c.masTextos.cambios, true)
      + campoIdiomas('masTextos.fotosReales', 'Fotos reales', c.masTextos.fotosReales, true)
      + campoIdiomas('masTextos.formaTrabajar', 'Forma de trabajar', c.masTextos.formaTrabajar, true) + '</div>';
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-telefono"/></svg> Contacto (botones y etiquetas)</h2>'
      + campoIdiomas('contacto.etiquetas.llamadas', 'Llamadas', c.contacto.etiquetas.llamadas)
      + campoIdiomas('contacto.etiquetas.correo', 'Correo', c.contacto.etiquetas.correo)
      + campoIdiomas('contacto.etiquetas.direccion', 'Dirección', c.contacto.etiquetas.direccion)
      + campoIdiomas('contacto.etiquetas.comoLlegar', 'Cómo llegar', c.contacto.etiquetas.comoLlegar)
      + campoIdiomas('contacto.etiquetas.whatsapp', 'WhatsApp', c.contacto.etiquetas.whatsapp)
      + campoIdiomas('contacto.etiquetas.escribirCorreo', 'Escribir un correo', c.contacto.etiquetas.escribirCorreo)
      + campoIdiomas('contacto.etiquetas.llamar', 'Llamar', c.contacto.etiquetas.llamar)
      + campoIdiomas('contacto.clip', 'Clip de la obra', c.contacto.clip)
      + campoIdiomas('contacto.cerrar', 'Cerrar', c.contacto.cerrar) + '</div>';
    var f = c.contactoFijo || {};
    h += '<div class="tarjeta"><h2><svg class="ico-line ico-titulo" aria-hidden="true"><use href="#i-seguridad"/></svg> Datos de contacto — solo lectura</h2>'
      + '<p>Teléfonos: <strong>' + esc((f.telefonos || []).join(' · ')) + '</strong><br>Correo: <strong>' + esc(f.correo || '') + '</strong><br>Dirección: <strong>' + esc(f.direccion || '') + '</strong></p>'
      + '<p class="nota">No se pueden cambiar desde el panel. Si hay que cambiarlos, díselo a Muse.</p></div>';
    $('editor-contenido').innerHTML = h;
  }
  // Al escribir, actualizar el objeto en memoria.
  document.addEventListener('input', function (e) {
    var el = e.target.closest('[data-ruta]');
    if (!el || !contenido) return;
    var partes = el.getAttribute('data-ruta').split('.');
    var obj = contenido;
    for (var i = 0; i < partes.length - 1; i++) obj = obj[partes[i]];
    var ultimo = partes[partes.length - 1];
    obj[ultimo] = el.getAttribute('data-lista')
      ? el.value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean)
      : el.value;
  });

  async function cargarContenido() {
    var j = await llamar('contenido', {});
    if (!j.ok) { $('editor-contenido').innerHTML = '<div class="error">' + esc(j.error || 'No se pudo cargar el contenido.') + '</div>'; return; }
    contenido = j.contenido;
    pintarEditor(); pintarMedios();
  }
  $('btn-guardar').addEventListener('click', async function () {
    if (!contenido) return;
    var btnG = $('btn-guardar');
    btnG.disabled = true; btnG.textContent = 'Guardando…';
    mensaje('Guardando y publicando…', 'nota');
    var j = await llamar('guardar', { contenido: contenido, resumen: 'Guardado desde el panel por ' + sesion.usuario });
    mensaje(j.ok ? esc(j.mensaje || 'Contenido publicado.') : esc(j.error || 'No se pudo guardar.'), j.ok ? 'ok' : 'error');
    if (j.ok && j.contenido) { contenido = j.contenido; }
    btnG.disabled = false; btnG.textContent = 'Guardar y publicar';
  });
  $('btn-vista-previa').addEventListener('click', function () {
    if (!contenido) return;
    var c = contenido;
    var h = '<h3>' + esc(c.portada.titulo.es) + '</h3><p>' + esc(c.portada.eslogan.es) + '</p>'
      + '<h3>' + esc(c.quienesSomos.titulo.es) + '</h3><p>' + esc(c.quienesSomos.texto.es) + '</p>'
      + '<h3>Servicios</h3><ul>' + c.servicios.map(function (s) { return '<li><strong>' + esc(s.titulo.es) + '</strong>: ' + esc(s.descripcion.es) + '</li>'; }).join('') + '</ul>'
      + '<h3>' + esc(c.valor.titulo.es) + '</h3><p>' + esc(c.valor.cierre.es) + '</p>'
      + '<h3>' + esc(c.reserva.titulo.es) + '</h3><p>' + esc(c.reserva.texto.es) + '</p>';
    $('vista-previa-cuerpo').innerHTML = h;
    $('vista-previa').classList.remove('oculto');
    $('vista-previa').scrollIntoView({ behavior: 'smooth' });
  });
  $('btn-descargar').addEventListener('click', function () {
    if (!contenido) return;
    var blob = new Blob([JSON.stringify(contenido, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'contenido.json'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  /* ------------------------------- medios ------------------------------- */
  function pintarMedios() {
    if (!contenido || !contenido.medios) { $('lista-medios').innerHTML = '<p>Aún no hay medios cargados.</p>'; return; }
    var h = '';
    contenido.medios.forEach(function (m, i) {
      var ratio = (m.ancho && m.alto) ? (m.ancho / m.alto) : 1;
      h += '<div class="medio" data-medio="' + i + '">'
        + '<h3>' + esc(m.etiqueta) + ' <span class="etiqueta">' + esc(m.tipo) + ' · ' + esc(m.ratioEsperado || '') + '</span></h3>'
        + '<p class="guia">👉 Esta ' + (m.tipo === 'video' ? 'vídeo' : 'foto') + ' es la que se ve en: <strong>' + esc(m.etiqueta) + '</strong>. Abajo ves cómo queda ahora; al elegir otra, la ves en este mismo marco antes de publicar.</p>'
        + '<p class="nota">Archivo: <code>' + esc(m.rutaPrincipal) + '</code>. Se sustituye en esa misma ruta: posición, tamaño, recorte y marco no cambian.</p>'
        + '<div class="marco" style="aspect-ratio:' + m.ancho + ' / ' + m.alto + '">'
        + (m.tipo === 'video'
          ? '<video controls preload="none" src="/' + esc(m.rutaPrincipal) + '" poster="/' + esc(m.poster || '') + '"></video>'
          : '<img alt="' + esc(m.etiqueta) + '" src="/' + esc(m.rutaPrincipal) + '" onerror="this.style.display=\'none\'">')
        + '</div>'
        + '<label>Subir ' + (m.tipo === 'video' ? 'vídeo nuevo (mp4 o webm, hasta 20 MB)' : 'imagen nueva (jpg, png o webp, hasta 5 MB)') + '</label>'
        + '<input type="file" data-archivo="' + i + '" accept="' + (m.tipo === 'video' ? 'video/mp4,video/webm' : 'image/jpeg,image/png,image/webp') + '">'
        + '<div class="aviso-medio"></div>'
        + '<div class="fila-botones"><button class="btn" type="button" data-subir="' + i + '" disabled>Sustituir y publicar esta ' + (m.tipo === 'video' ? 'vídeo' : 'foto') + '</button></div>'
        + '</div>';
    });
    $('lista-medios').innerHTML = h;
  }
  document.addEventListener('change', function (e) {
    var input = e.target.closest('[data-archivo]');
    if (!input || !input.files || !input.files[0]) return;
    var i = Number(input.getAttribute('data-archivo'));
    var m = contenido.medios[i];
    var file = input.files[0];
    var caja = input.closest('.medio');
    var aviso = caja.querySelector('.aviso-medio');
    var btn = caja.querySelector('[data-subir]');
    var limite = m.tipo === 'video' ? 20 * 1024 * 1024 : 5 * 1024 * 1024;
    btn.disabled = true;
    caja._recorte = null; btn._archivo = null;
    if (file.size > limite) {
      aviso.innerHTML = '<div class="error">Pesa más de lo permitido (' + (file.size / 1048576).toFixed(1) + ' MB). Comprímelo y vuelve a subirlo.</div>';
      return;
    }
    var lector = new FileReader();
    lector.onload = function () {
      var datos = lector.result; // data:tipo;base64,...
      var marco = caja.querySelector('.marco');
      if (m.tipo === 'video') {
        marco.innerHTML = '<video controls src="' + datos + '"></video>';
        btn.disabled = false;
        aviso.innerHTML = '<div class="ok">Vídeo listo para publicar. Se publicará en la misma ruta y con el mismo marco.</div>';
        btn._archivo = { nombre: file.name, base64: datos.split(',')[1] };
      } else {
        var img = new Image();
        img.onload = function () {
          var marcoEl = caja.querySelector('.marco');
          marcoEl.innerHTML = '';
          var editor = document.createElement('div');
          editor.className = 'recorte';
          editor.innerHTML = '<div class="recorte-marco" style="aspect-ratio:' + m.ancho + ' / ' + m.alto + '"><img class="recorte-img" alt="Vista previa"></div>'
            + '<p class="nota">🔍 Mueve la foto con el dedo y usa el zoom. Se guarda tal como la ves. La foto nueva reemplaza a la vieja en su mismo sitio de la web. Nada se mueve.</p>'
            + '<div class="recorte-controles"><label>Zoom <input type="range" class="recorte-zoom" min="100" max="300" value="100" step="5" aria-label="Zoom"></label><button class="btn secundario pequeno recorte-centrar" type="button">◎ Centrar</button></div>';
          marcoEl.appendChild(editor);
          var rImg = editor.querySelector('.recorte-img');
          rImg.src = datos;
          var rec = { img: img, escala: 1, ox: 0, oy: 0, marco: editor.querySelector('.recorte-marco') };
          caja._recorte = rec;
          function aplicarRecorte() {
            var f = rec.marco.getBoundingClientRect();
            var iw = f.width * rec.escala, ih = iw * img.naturalHeight / img.naturalWidth;
            rec.ox = Math.max(Math.min(rec.ox, 0), f.width - iw);
            rec.oy = Math.max(Math.min(rec.oy, 0), f.height - ih);
            rImg.style.width = (rec.escala * 100) + '%';
            rImg.style.left = rec.ox + 'px'; rImg.style.top = rec.oy + 'px';
          }
          rec.aplicar = aplicarRecorte;
          requestAnimationFrame(function () { var f = rec.marco.getBoundingClientRect(); var iw = f.width, ih = iw * img.naturalHeight / img.naturalWidth; rec.oy = ih > f.height ? (f.height - ih) / 2 : 0; rec.ox = 0; aplicarRecorte(); });
          var arrastrando = null;
          rec.marco.addEventListener('pointerdown', function (ev) { arrastrando = { x: ev.clientX - rec.ox, y: ev.clientY - rec.oy }; rec.marco.setPointerCapture(ev.pointerId); });
          rec.marco.addEventListener('pointermove', function (ev) { if (!arrastrando) return; rec.ox = ev.clientX - arrastrando.x; rec.oy = ev.clientY - arrastrando.y; aplicarRecorte(); });
          ['pointerup', 'pointercancel'].forEach(function (evn) { rec.marco.addEventListener(evn, function () { arrastrando = null; }); });
          editor.querySelector('.recorte-zoom').addEventListener('input', function (ev) { rec.escala = Number(ev.target.value) / 100; aplicarRecorte(); });
          editor.querySelector('.recorte-centrar').addEventListener('click', function () { var f = rec.marco.getBoundingClientRect(); var iw = f.width * rec.escala, ih = iw * img.naturalHeight / img.naturalWidth; rec.ox = (f.width - iw) / 2; rec.oy = (f.height - ih) / 2; aplicarRecorte(); });
          var ratioNuevo = img.naturalWidth / img.naturalHeight;
          var ratioViejo = m.ancho / m.alto;
          var dif = Math.abs(ratioNuevo - ratioViejo) / ratioViejo;
          aviso.innerHTML = dif > 0.10
            ? '<div class="aviso">Esta foto no tiene la misma proporción (' + img.naturalWidth + '×' + img.naturalHeight + '). Se recorta para encajar, sin deformar: muévela y haz zoom hasta que te guste.</div>'
            : '<div class="ok">La proporción encaja (' + img.naturalWidth + '×' + img.naturalHeight + '). Vista previa tal como quedará.</div>';
          btn.disabled = false;
          btn._archivo = { nombre: file.name, base64: datos.split(',')[1], tipo: file.type };
        };
        img.onerror = function () { aviso.innerHTML = '<div class="error">No se pudo leer esa imagen.</div>'; };
        img.src = datos;
      }
    };
    lector.readAsDataURL(file);
  });
  document.addEventListener('click', async function (e) {
    var btn = e.target.closest('[data-subir]');
    if (!btn || btn.disabled) return;
    var i = Number(btn.getAttribute('data-subir'));
    var m = contenido.medios[i];
    var arch = btn._archivo;
    if (!arch) return;
    if (arch.tipo && arch.tipo.indexOf('image/') === 0) {
      var cajaM = btn.closest('.medio');
      var rec = cajaM && cajaM._recorte;
      if (rec) {
        var f = rec.marco.getBoundingClientRect();
        var iw = f.width * rec.escala, ih = iw * rec.img.naturalHeight / rec.img.naturalWidth;
        var sx = (-rec.ox / iw) * rec.img.naturalWidth, sy = (-rec.oy / ih) * rec.img.naturalHeight;
        var swd = (f.width / iw) * rec.img.naturalWidth, shd = (f.height / ih) * rec.img.naturalHeight;
        var cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(swd)); cv.height = Math.max(1, Math.round(shd));
        cv.getContext('2d').drawImage(rec.img, sx, sy, swd, shd, 0, 0, cv.width, cv.height);
        var blob = await new Promise(function (res2) { cv.toBlob(res2, arch.tipo === 'image/png' ? 'image/png' : 'image/jpeg', 0.92); });
        if (blob) arch.base64 = (await blobToBase64(blob)).split(',')[1];
      }
    }
    btn.disabled = true;
    mensaje('Subiendo y publicando…', 'nota');
    var nombre = m.rutaPrincipal.split('/').pop();
    var j = await llamar('media', {
      ruta: m.rutaPrincipal, nombre: nombre, base64: arch.base64,
      familiaJpg: m.familiaJpg || [m.rutaPrincipal], variantesAEliminar: m.variantesAEliminar || [],
    });
    mensaje(j.ok ? esc(j.mensaje || 'Publicado.') : esc(j.error || 'No se pudo subir.'), j.ok ? 'ok' : 'error');
    btn.disabled = false;
  });


  /* ------------------------------ reseñas ------------------------------
   * Moderación como en Google / TripAdvisor / Booking: la reseña nueva
   * llega en "pendiente" y NO se ve en la web pública hasta que el
   * maestro la aprueba. Solo el maestro aprueba, rechaza, elimina y
   * responde; los editores solo las leen. Cada decisión queda en el
   * Historial. La respuesta del maestro se guarda con la reseña y se
   * sirve en la API pública (/api/resenas) para que la web la muestre. */
  var filtroResenas = 'pendiente';
  var resenasCargadas = [];
  function estrellasTexto(n) {
    var lleno = Math.round(Number(n) || 0);
    var h = '';
    for (var i = 1; i <= 5; i++) h += i <= lleno ? '★' : '☆';
    return h;
  }
  function estadoResena(st) {
    if (st === 'aprobada') return '<span class="estado aprobada">Aprobada · se ve en la web</span>';
    if (st === 'rechazada') return '<span class="estado rechazada">Rechazada · no se ve</span>';
    return '<span class="estado pendiente">Pendiente · aún no se ve</span>';
  }
  async function cargarResenas() {
    var caja = $('lista-resenas');
    var j = await llamar('resenas', { filtro: filtroResenas });
    if (!j.ok) { caja.innerHTML = '<div class="error">' + esc(j.error || 'No se pudieron cargar las reseñas.') + '</div>'; return; }
    resenasCargadas = j.resenas || [];
    var conteo = $('conteo-resenas');
    if (conteo) conteo.textContent = 'Hay ' + resenasCargadas.length + ' reseña(s) en esta vista · ' + (j.pendientes || 0) + ' pendiente(s) en total.';
    var np = $('n-pendientes'); if (np) np.textContent = (j.pendientes || 0) > 0 ? '(' + j.pendientes + ')' : '';
    var b = $('burbuja-resenas');
    if (b) { b.textContent = (j.pendientes || 0) > 0 ? j.pendientes : ''; b.classList.toggle('oculto', !(j.pendientes > 0)); }
    actualizarBadge(j.pendientes || 0);
    if (!resenasCargadas.length) {
      caja.innerHTML = '<p>No hay reseñas aquí. ' + (filtroResenas === 'pendiente' ? 'Cuando un cliente escriba una, aparecerá aquí para que tú la apruebes.' : 'Cambia el filtro de arriba para ver otras.') + '</p>';
      return;
    }
    var h = '';
    resenasCargadas.forEach(function (r) {
      h += '<article class="resena" data-resena="' + esc(r.id) + '">'
        + '<div class="resena-cabecera"><strong>' + esc(r.name) + '</strong>'
        + '<span class="estrellas" aria-label="' + esc(r.rating) + ' de 5 estrellas">' + estrellasTexto(r.rating) + '</span>'
        + estadoResena(r.status) + '</div>'
        + '<p class="nota">' + esc(r.service || 'Sin servicio') + ' · ' + esc(String(r.createdAt || '').replace('T', ' ').slice(0, 16)) + ' · ♥ ' + (r.likes || 0) + '</p>'
        + '<p>“' + esc(r.comment) + '”</p>';
      if (r.reply) h += '<div class="respuesta"><strong>Respuesta de Hiromi Global:</strong><br>' + esc(r.reply) + '</div>';
      h += '<p class="nota">Se guarda tal cual lo escribes.</p>'
      h += '<label>Responder como Hiromi Global <span class="nota">— máx. 500 caracteres; se ve junto a su reseña</span></label>'
        + '<textarea data-respuesta="' + esc(r.id) + '" maxlength="500" placeholder="Gracias por tu reseña…">' + esc(r.reply || '') + '</textarea>'
        + '<div class="fila-botones">'
        + '<button class="btn" type="button" data-resena-aprobar="' + esc(r.id) + '">Aprobar</button>'
        + '<button class="btn secundario" type="button" data-resena-responder="' + esc(r.id) + '">Guardar respuesta</button>'
        + '<button class="btn secundario" type="button" data-resena-rechazar="' + esc(r.id) + '">Rechazar</button>'
        + '<button class="btn secundario" type="button" data-resena-eliminar="' + esc(r.id) + '">Eliminar</button>'
        + '</div></article>';
    });
    caja.innerHTML = h;
  }
  document.querySelectorAll('[data-filtro-resena]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('[data-filtro-resena]').forEach(function (b) { b.classList.remove('activo'); });
      btn.classList.add('activo');
      filtroResenas = btn.getAttribute('data-filtro-resena');
      cargarResenas();
    });
  });
  async function accionResena(accion, id, extra) {
    var cuerpo = Object.assign({ id: id }, extra || {});
    var j = await llamar(accion, cuerpo);
    mensaje(j.ok ? esc(j.mensaje || 'Hecho.') : esc(j.error || 'No se pudo hacer.'), j.ok ? 'ok' : 'error');
    if (j.ok) { cargarResenas(); cargarResumenInicio(); }
    return j;
  }
  document.addEventListener('click', async function (e) {
    var ap = e.target.closest('[data-resena-aprobar]');
    if (ap) { var card = ap.closest('.resena'); if (card) card.classList.add('saliendo'); await accionResena('resenaAprobar', ap.getAttribute('data-resena-aprobar')); return; }
    var rc = e.target.closest('[data-resena-rechazar]');
    if (rc) {
      var siRc = await preguntar('❌ ¿Rechazar esta reseña?', 'No se publicará en la web. Se puede volver a aprobar después.', 'Sí, rechazar');
      if (!siRc) return;
      await accionResena('resenaRechazar', rc.getAttribute('data-resena-rechazar')); return;
    }
    var el = e.target.closest('[data-resena-eliminar]');
    if (el) {
      var siEl = await preguntar('🗑️ ¿Eliminar esta reseña para siempre?', 'No se puede recuperar.', 'Sí, eliminar');
      if (!siEl) return;
      await accionResena('resenaEliminar', el.getAttribute('data-resena-eliminar')); return;
    }
    var rs = e.target.closest('[data-resena-responder]');
    if (rs) {
      var idr = rs.getAttribute('data-resena-responder');
      var ta = document.querySelector('[data-respuesta="' + idr + '"]');
      var texto = ta ? ta.value.trim() : '';
      if (!texto) { mensaje('Escribe primero la respuesta.', 'error'); return; }
      await accionResena('resenaResponder', idr, { respuesta: texto });
    }
  });

  /* ------------------------------ usuarios ------------------------------ */
  var listaUsuarios = []; // última lista cargada: llena el desplegable de "¿A quién se la cambias?"
  async function cargarUsuarios() {
    var j = await llamar('usuarios', {});
    var caja = $('lista-usuarios');
    if (!j.ok) { caja.innerHTML = '<div class="error">' + esc(j.error || 'No se pudieron cargar los usuarios.') + '</div>'; return; }
    var estado2fa = j.ajustes && j.ajustes.dobleSeguridadActiva;
    $('estado-2fa').textContent = 'Estado: ' + (estado2fa ? 'ACTIVADA (código por correo).' : 'desactivada.');
    listaUsuarios = j.usuarios || [];
    var sel = $('cpu-id');
    if (sel) {
      var actual = sel.value;
      sel.innerHTML = '<option value="">Elige una cuenta…</option>' + listaUsuarios.map(function (u) { return '<option value="' + esc(u.usuario) + '">' + esc(u.usuario) + ' · ' + esc(u.rol) + (u.activo ? '' : ' (bloqueada)') + '</option>'; }).join('');
      if (actual) sel.value = actual;
    }
    if (!listaUsuarios.length) { caja.innerHTML = '<p>No hay editores todavía. Crea el primero arriba. No hay límite de editores.</p>'; return; }
    var h = '<div class="lista-usuarios">';
    listaUsuarios.forEach(function (u) {
      var esYo = sesion && u.usuario === sesion.usuario;
      h += '<article class="usuario-tarjeta">'
        + '<div class="usuario-cabecera"><strong>' + esc(u.usuario) + '</strong><span class="etiqueta">' + esc(u.rol) + '</span>' + (u.activo ? '<span class="etiqueta">✅ Activo</span>' : '<span class="etiqueta roja">⛔ Bloqueado</span>') + (esYo ? '<span class="etiqueta ambar">Eres tú</span>' : '') + '</div>'
        + '<p class="nota">Creado por ' + esc(u.creadoPor || '—') + (u.passkeys && u.passkeys.length ? ' · ' + u.passkeys.length + ' dispositivo(s) con huella/rostro' : '') + '</p>'
        + '<label class="interruptor-linea"><span class="interruptor-texto"><svg class="ico-line" aria-hidden="true"><use href="#i-seguridad"/></svg> Huella / rostro</span><span class="interruptor"><input type="checkbox" class="interruptor-bio-usuario" data-usuario="' + esc(u.usuario) + '" ' + (u.biometriaActiva ? 'checked' : '') + ' role="switch" aria-label="Biometría de ' + esc(u.usuario) + '"><span class="interruptor-pista"><span class="interruptor-bola"></span></span></span><span class="interruptor-estado">' + (u.biometriaActiva ? 'ON' : 'OFF') + '</span></label>'
        + '<p class="nota">' + (u.biometriaActiva ? (esYo ? 'Activa. Tu huella/rostro se registra en Seguridad.' : 'Activa. Esa persona registra su huella en su propio dispositivo.') : 'Apagada.') + '</p>'
        + '<div class="fila-botones">'
        + (esYo
          ? '<span class="nota">Eres tú: para salir usa Bloquear o Cerrar sesión en Seguridad. No te puedes bloquear ni eliminar a ti mismo.</span>'
          : (u.activo ? '<button class="btn secundario pequeno" data-bloquear="' + esc(u.usuario) + '" type="button">⛔ Bloquear</button> ' : '<button class="btn secundario pequeno" data-reactivar="' + esc(u.usuario) + '" type="button">✅ Reactivar</button> ')
            + '<button class="btn secundario pequeno" data-cambiar-pass="' + esc(u.usuario) + '" type="button">🔑 Cambiar su contraseña</button> '
            + '<button class="btn secundario pequeno" data-eliminar="' + esc(u.usuario) + '" type="button">🗑️ Eliminar</button>')
        + '</div></article>';
    });
    h += '</div><p class="nota">⛔ <strong>Bloquear</strong> = no puede entrar, pero se puede reactivar después. 🗑️ <strong>Eliminar</strong> = la cuenta se borra para siempre, no vuelve. Todo queda apuntado en el Historial.</p>';
    caja.innerHTML = h;
  }
  // Crear cuenta: contraseña + repetir contraseña, con ojito en cada una.
  // Antes, la llave: huella/rostro, y si falla, la contraseña.
  $('form-crear').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = $('crear-error'), ok = $('crear-ok');
    err.classList.add('oculto'); ok.classList.add('oculto');
    var id = $('crear-id').value.trim();
    var p1 = $('crear-pass').value, p2 = $('crear-pass2').value;
    if (p1 !== p2) { err.textContent = 'Las contraseñas no coinciden. Escríbelas otra vez (puedes usar el ojo 👁 para verlas).'; err.classList.remove('oculto'); return; }
    if (p1.length < 8) { err.textContent = 'La contraseña debe tener al menos 8 caracteres.'; err.classList.remove('oculto'); return; }
    if (!await pedirLlave('crear la cuenta de ' + id)) return;
    var j = await llamar('crearUsuario', { usuario: id, contrasena: p1, repetirContrasena: p2, rol: 'editor' });
    if (!j.ok) { err.textContent = j.error; err.classList.remove('oculto'); return; }
    ok.textContent = j.mensaje || 'Cuenta creada.';
    ok.classList.remove('oculto');
    $('form-crear').reset();
    cargarUsuarios();
  });
  document.addEventListener('click', async function (e) {
    var blq = e.target.closest('[data-bloquear]');
    var rea = e.target.closest('[data-reactivar]');
    var del = e.target.closest('[data-eliminar]');
    var cp = e.target.closest('[data-cambiar-pass]');
    if (cp) {
      var sel = $('cpu-id'); if (sel) sel.value = cp.getAttribute('data-cambiar-pass');
      var form = $('form-cambiar-pass-usuario'); if (form) { form.scrollIntoView({ behavior: 'smooth', block: 'start' }); var inp = $('cpu-nueva'); if (inp) inp.focus(); }
      return;
    }
    if (blq) {
      var quienB = blq.getAttribute('data-bloquear');
      var siB = await preguntar('⛔ ¿Bloquear a ' + quienB + '?', 'Ya no podrá entrar. Se puede reactivar después, cuando quieras.', 'Sí, bloquear');
      if (!siB) return;
      if (!await pedirLlave('bloquear a ' + quienB)) return;
      var j = await llamar('revocarUsuario', { usuario: quienB });
      mensaje(j.ok ? esc(j.mensaje) : esc(j.error || 'No se pudo bloquear.'), j.ok ? 'ok' : 'error');
      cargarUsuarios();
    }
    if (rea) {
      var quienR = rea.getAttribute('data-reactivar');
      var siR = await preguntar('✅ ¿Reactivar a ' + quienR + '?', 'Volverá a poder entrar con su ID y su contraseña.', 'Sí, reactivar');
      if (!siR) return;
      if (!await pedirLlave('reactivar a ' + quienR)) return;
      var j2 = await llamar('reactivarUsuario', { usuario: quienR });
      mensaje(j2.ok ? esc(j2.mensaje) : esc(j2.error || 'No se pudo reactivar.'), j2.ok ? 'ok' : 'error');
      cargarUsuarios();
    }
    if (del) {
      var quienD = del.getAttribute('data-eliminar');
      var siD = await preguntar('🗑️ ¿Eliminar a ' + quienD + ' para siempre?', 'La cuenta se borra y no vuelve. Si solo quieres que no entre por ahora, usa Bloquear.', 'Sí, eliminar para siempre');
      if (!siD) return;
      if (!await pedirLlave('eliminar a ' + quienD)) return;
      var j3 = await llamar('eliminarUsuario', { usuario: quienD });
      mensaje(j3.ok ? esc(j3.mensaje) : esc(j3.error || 'No se pudo eliminar.'), j3.ok ? 'ok' : 'error');
      cargarUsuarios();
    }
  });

  document.addEventListener('change', async function (e) {
    var sw = e.target.closest('.interruptor-bio-usuario');
    if (!sw) return;
    var usuario = sw.getAttribute('data-usuario');
    var activa = sw.checked;
    var etiqueta = sw.closest('.usuario-tarjeta').querySelector('.interruptor-estado');
    if (etiqueta) etiqueta.textContent = activa ? 'ON' : 'OFF';
    if (activa && sesion && usuario === sesion.usuario) {
      var disp = await bioDisponible();
      if (!disp) { sw.checked = false; if (etiqueta) etiqueta.textContent = 'OFF'; mensaje('📵 Este dispositivo no tiene huella ni rostro.', 'error'); return; }
    }
    var j = await llamar('biometria', { usuario: usuario, activa: activa });
    mensaje(j.ok ? esc(j.mensaje) : esc(j.error || 'No se pudo cambiar la biometría.'), j.ok ? 'ok' : 'error');
    if (!j.ok) { sw.checked = !activa; if (etiqueta) etiqueta.textContent = !activa ? 'ON' : 'OFF'; cargarUsuarios(); return; }
    if (activa && sesion && usuario === sesion.usuario) {
      try { await registrarBioPropia(); escribirLocal(BIO_KEY + '-' + sesion.usuario, '1'); mensaje('✅ Huella/rostro activada en este dispositivo.', 'ok'); }
      catch (e2) { mensaje('Activada, pero no se registró la huella: pon el interruptor en OFF y otra vez en ON.', 'error'); }
      actualizarBioPropia();
    }
    cargarUsuarios();
  });

  /* ------------------------------ historial ------------------------------ */
  var historialDescargado = false;
  async function cargarHistorial() {
    var j = await llamar('registro', {});
    var caja = $('lista-historial');
    var aviso = $('aviso-historial');
    var conteo = $('conteo-historial');
    if (!j.ok) { caja.innerHTML = '<div class="error">' + esc(j.error || 'No se pudo cargar el historial.') + '</div>'; return; }
    var total = (typeof j.total === 'number') ? j.total : (j.entradas || []).length;
    var limite = j.limite || 200;
    conteo.textContent = 'Historial: ' + total + ' de ' + limite + ' entradas guardadas.';
    if (j.aviso && j.mensajeAviso) { aviso.textContent = j.mensajeAviso; aviso.classList.remove('oculto'); }
    else aviso.classList.add('oculto');
    // El botón de borrar solo se activa cuando el historial se acaba de
    // descargar en esta sesión; el servidor vuelve a comprobarlo.
    $('btn-borrar-historial').disabled = !historialDescargado;
    if (!j.entradas || !j.entradas.length) { caja.innerHTML = '<p>Aún no hay cambios registrados.</p>'; return; }
    var h = '<table class="tabla"><thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Qué cambió</th></tr></thead><tbody>';
    j.entradas.forEach(function (en) {
      h += '<tr><td data-label="Fecha y hora">' + esc(String(en.fecha || '').replace('T', ' ').slice(0, 19)) + '</td><td data-label="Usuario">' + esc(en.usuario || '') + '</td><td data-label="Qué cambió"><strong>' + esc(en.accion || '') + '</strong><br>' + esc(en.detalle || '') + '</td></tr>';
    });
    caja.innerHTML = h + '</tbody></table>';
  }
  /* Descargar el historial en Excel, Word o PDF. Después de descargar,
   * el botón de borrar se activa (y el servidor exige esa descarga). */
  async function exportarHistorial(formato) {
    var ok = $('export-ok');
    ok.classList.add('oculto');
    var j = await llamar('exportarRegistro', { formato: formato });
    if (!j.ok) { var be = $('borrar-error'); be.textContent = j.error || 'No se pudo descargar.'; be.classList.remove('oculto'); return; }
    var bin = atob(j.base64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var blob = new Blob([bytes], { type: j.mime || 'application/octet-stream' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = j.nombre || ('hiromi-historial.' + formato);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    historialDescargado = true;
    $('btn-borrar-historial').disabled = false;
    ok.textContent = j.mensaje || 'Historial descargado.';
    ok.classList.remove('oculto');
  }
  $('btn-export-xlsx').addEventListener('click', function () { exportarHistorial('xlsx'); });
  $('btn-export-docx').addEventListener('click', function () { exportarHistorial('docx'); });
  $('btn-export-pdf').addEventListener('click', function () { exportarHistorial('pdf'); });
  /* Borrar TODO el historial: solo después de descargarlo. El servidor
   * lo vuelve a comprobar; si no hay descarga reciente, lo rechaza. */
  $('btn-borrar-historial').addEventListener('click', async function () {
    var err = $('borrar-error'), ok = $('borrar-ok');
    err.classList.add('oculto'); ok.classList.add('oculto');
    var si = await preguntar('🗑️ ¿Borrar TODO el historial?', 'Ya lo descargaste, así que la copia guardada es la descarga. Esta acción queda registrada.', 'Sí, borrar todo');
    if (!si) return;
    var j = await llamar('borrarRegistro', { confirmar: true });
    if (!j.ok) { err.textContent = j.error || 'No se pudo borrar el historial.'; err.classList.remove('oculto'); return; }
    historialDescargado = false;
    $('btn-borrar-historial').disabled = true;
    ok.textContent = j.mensaje || 'Historial borrado.';
    ok.classList.remove('oculto');
    cargarHistorial();
  });

  /* ------------------------------ seguridad ------------------------------ */
  /* Saludo del menú lateral: según la hora, y qué vas a hacer hoy. */
  function nombreBonito(usuario) {
    var base = String(usuario || '').split(/[_.\-]/)[0] || 'Luis';
    return base.charAt(0).toUpperCase() + base.slice(1);
  }
  function actualizarSaludo() {
    var el = $('saludo-hora'); if (!el || !sesion) return;
    var h = new Date().getHours();
    var en = (leerLocal('hiromi-panel-idioma') || 'es') === 'en';
    var cuando = h < 7 ? (en ? 'Good evening' : 'Buenas noches') : h < 12 ? (en ? 'Good morning' : 'Buenos días') : h < 21 ? (en ? 'Good afternoon' : 'Buenas tardes') : (en ? 'Good evening' : 'Buenas noches');
    el.textContent = cuando + ', ' + nombreBonito(sesion.usuario) + (en ? ' · What are you planning to do today?' : ' · ¿Qué tienes planeado hacer hoy?');
  }
  /* Cambiar MI ID: solo el ID nuevo. NO se pide la contraseña actual.
   * Antes, la llave: huella/rostro, y si falla, la contraseña.
   * El servidor devuelve un token nuevo con el ID nuevo y la sesión
   * sigue sin volver a entrar. */
  var inputIdNuevo = $('id-nuevo');
  if (inputIdNuevo) inputIdNuevo.addEventListener('input', function () {
    var vista = $('id-vista-previa'); if (vista) vista.textContent = inputIdNuevo.value.trim() || '—';
  });
  $('form-cambiar-id').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = $('id-error'), ok = $('id-ok');
    err.classList.add('oculto'); ok.classList.add('oculto');
    var nuevoId = $('id-nuevo').value.trim();
    if (!nuevoId) { err.textContent = 'Escribe el ID nuevo.'; err.classList.remove('oculto'); return; }
    if (!await pedirLlave('cambiar tu ID a ' + nuevoId)) return;
    var j = await llamar('cambiarMiId', { nuevoId: nuevoId });
    if (!j.ok) { err.textContent = j.error; err.classList.remove('oculto'); return; }
    if (j.token) guardarToken(j.token);
    sesion = { usuario: j.usuario, rol: sesion ? sesion.rol : 'maestro' };
    guardarId(j.usuario);
    $('quien-texto').textContent = sesion.usuario + ' · ' + (sesion.rol === 'maestro' ? 'maestro' : 'editor');
    var idAct = $('id-actual'); if (idAct) idAct.textContent = sesion.usuario;
    actualizarSaludo();
    ok.textContent = j.mensaje || 'ID cambiado.';
    ok.classList.remove('oculto');
    $('form-cambiar-id').reset();
  });
  /* Cambiar MI contraseña: solo la nueva y repetirla. NO se pide la
   * contraseña actual: solo contraseña nueva y repetir contraseña y ya. */
  $('form-pass').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = $('pass-error'), ok = $('pass-ok');
    err.classList.add('oculto'); ok.classList.add('oculto');
    var nueva = $('pass-nueva').value, nueva2 = $('pass-nueva2').value;
    if (nueva !== nueva2) { err.textContent = 'Las contraseñas nuevas no coinciden.'; err.classList.remove('oculto'); return; }
    if (!await pedirLlave('cambiar tu contraseña')) return;
    var j = await llamar('cambiarContrasena', { nueva: nueva, repetirNueva: nueva2 });
    if (!j.ok) { err.textContent = j.error; err.classList.remove('oculto'); return; }
    ok.textContent = j.mensaje || 'Contraseña cambiada.';
    ok.classList.remove('oculto');
    $('form-pass').reset();
  });
  /* Maestro: cambiar la contraseña de CUALQUIER cuenta desde dentro.
   * Tampoco pide la contraseña actual: solo la nueva y repetirla. */
  $('form-cambiar-pass-usuario').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = $('cpu-error'), ok = $('cpu-ok');
    err.classList.add('oculto'); ok.classList.add('oculto');
    var id = $('cpu-id').value.trim();
    var nueva = $('cpu-nueva').value, nueva2 = $('cpu-nueva2').value;
    if (!id) { err.textContent = 'Elige primero a quién se la cambias en la lista.'; err.classList.remove('oculto'); return; }
    if (nueva !== nueva2) { err.textContent = 'Las contraseñas nuevas no coinciden.'; err.classList.remove('oculto'); return; }
    if (!await pedirLlave('cambiar la contraseña de ' + id)) return;
    var j = await llamar('cambiarContrasena', { usuario: id, nueva: nueva, repetirNueva: nueva2 });
    if (!j.ok) { err.textContent = j.error; err.classList.remove('oculto'); return; }
    ok.textContent = j.mensaje || 'Contraseña cambiada.';
    ok.classList.remove('oculto');
    $('form-cambiar-pass-usuario').reset();
    cargarUsuarios();
  });


  /* PWA: instalar el panel en teléfono, tablet u ordenador.
   * POR QUÉ NO SALÍA EL AVISO ANTES: el aviso solo se comprobaba una
   * vez al cargar la página y al entrar al panel, y si el usuario lo
   * cerraba sin marcar el check, quedaba oculto toda la sesión; si lo
   * marcaba, la clave local `hiromi-panel-pwa-hasta` lo silenciaba
   * hasta la fecha elegida sin volver a comprobar nada, y las claves
   * viejas de bloqueo (`-nunca`, `-oculto`, `-cerrado`) ya no se
   * limpiaban nunca. Además nunca se verificaba de verdad si el panel
   * estaba instalado (solo display-mode al cargar), ni el service
   * worker, ni el manifiesto, ni si había internet.
   * AHORA: cada vez que se entra, al volver a la pestaña, al recuperar
   * internet y cada 60 s se verifica de verdad (standalone de
   * display-mode y de iOS, service worker activo, manifiesto 200,
   * internet, evento de instalación del sistema). Si NO está instalado
   * y NO está aplazado, el aviso SALE SIEMPRE. El aplazamiento solo
   * dura lo elegido (1 hora / 1 día / 1 semana) o, sin check, solo
   * esta sesión: al volver a entrar, vuelve a salir. Las claves viejas
   * de bloqueo para siempre se borran al cargar. En iPhone el botón
   * enseña los 3 pasos (Compartir > Añadir a pantalla de inicio >
   * Añadir), porque iOS no deja instalar desde la web; en Android /
   * Chrome lanza la instalación del sistema. */
  var pwaEvento = null;
  var pwaTardeSesion = false;
  var pwaReavisoTimer = null;
  var pwaDiag = { instalada: false, sw: false, manifest: false, online: true, evento: false, badge: false };
  var pendientesActuales = 0;
  function pwaEsIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent); }
  function pwaInstalada() {
    return (window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches)) || window.navigator.standalone === true;
  }
  ['hiromi-panel-pwa-nunca', 'hiromi-panel-pwa-oculto', 'hiromi-panel-pwa-cerrado'].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
  async function pwaDiagnostico() {
    var d = { instalada: pwaInstalada(), online: navigator.onLine, evento: !!pwaEvento, sw: false, manifest: false, badge: ('setAppBadge' in navigator) };
    try { var reg = await navigator.serviceWorker.getRegistration(); d.sw = !!(reg && reg.active); } catch (e) {}
    try { var r = await fetch('/panel-manifest.webmanifest', { cache: 'no-store' }); d.manifest = r.ok; } catch (e) {}
    pwaDiag = d;
    return d;
  }
  /* Numerito en el icono con lo pendiente (reseñas por aprobar), donde
   * el sistema lo permita (Android/Chrome y escritorio con
   * navigator.setAppBadge; iOS no lo permite: ahí el número se ve
   * dentro, en Reseñas y en Instalar app). */
  function actualizarBadge(n) {
    pendientesActuales = Number(n) || 0;
    var txt = pendientesActuales > 0 ? pendientesActuales + ' pendiente(s)' : 'Sin pendientes';
    var ib = $('instalar-badge-resenas'); if (ib) ib.textContent = txt;
    var ib2 = $('instalar-badge-resenas-2'); if (ib2) ib2.textContent = txt;
    try {
      if ('setAppBadge' in navigator) {
        if (pendientesActuales > 0) navigator.setAppBadge(pendientesActuales);
        else if ('clearAppBadge' in navigator) navigator.clearAppBadge();
      }
    } catch (e) {}
  }
  function actualizarInstalarUI(d) {
    d = d || pwaDiag;
    var inst = !!d.instalada;
    var ya = $('instalar-ya'), no = $('instalar-no');
    if (ya) ya.classList.toggle('oculto', !inst);
    if (no) no.classList.toggle('oculto', inst);
    var est = $('instalar-estado-texto'); if (est) est.textContent = inst ? 'Instalada en este dispositivo' : 'Aún no instalada en este dispositivo';
    var chip = $('menu-instalar-estado'); if (chip) chip.textContent = inst ? 'Instalada' : 'No instalada';
    function diag(id, txt) { var el = $(id); if (el) el.textContent = txt; }
    diag('diag-standalone', inst ? 'Sí — se abrió como app' : 'No — se abrió en el navegador');
    diag('diag-sw', d.sw ? 'Activo' : 'Aún no activo');
    diag('diag-manifest', d.manifest ? 'Correcto' : 'No encontrado');
    diag('diag-online', d.online ? 'Con internet' : 'Sin internet');
    diag('diag-evento', d.evento ? 'Disponible' : 'No disponible en este navegador');
    diag('diag-badge', d.badge ? 'El numerito se pone solo' : 'Este sistema no lo permite');
  }
  async function mostrarPwa() {
    var b = $('pwa-banner'); if (!b) return;
    var d = await pwaDiagnostico();
    actualizarInstalarUI(d);
    if (d.instalada) { b.classList.add('oculto'); return; }
    var hasta = Number(leerLocal('hiromi-panel-pwa-hasta') || '0');
    if (hasta > Date.now()) {
      b.classList.add('oculto');
      if (pwaReavisoTimer) clearTimeout(pwaReavisoTimer);
      pwaReavisoTimer = setTimeout(mostrarPwa, Math.min(hasta - Date.now() + 500, 2147483647));
      return;
    }
    if (pwaTardeSesion) { b.classList.add('oculto'); return; }
    if (!d.online) { b.classList.add('oculto'); return; }
    b.classList.remove('oculto');
    $('pwa-texto').textContent = pwaEsIOS() ? 'Instala el panel en tu iPhone: un toque y queda en tu pantalla de inicio.' : 'Instala el panel en este dispositivo: un toque y queda como una app.';
    var est = $('pwa-estado');
    if (est) est.textContent = 'No instalada · ' + (d.sw ? 'service worker activo' : 'service worker aún no activo') + ' · ' + (d.manifest ? 'manifiesto correcto' : 'manifiesto no encontrado') + ' · con internet';
  }
  function mostrarPasosInstalar(html) {
    var el = $('pwa-pasos'); if (el) { el.innerHTML = html; el.classList.remove('oculto'); }
    var el2 = $('instalar-pasos'); if (el2) { el2.innerHTML = html; el2.classList.remove('oculto'); }
  }
  async function instalarAhora() {
    if (!navigator.onLine) { mostrarPasosInstalar('Sin internet ahora mismo: conéctate y vuelve a darle a Descargar.'); return; }
    if (pwaInstalada()) { var b = $('pwa-banner'); if (b) b.classList.add('oculto'); mostrarPwa(); return; }
    if (pwaEvento) {
      try {
        pwaEvento.prompt();
        var r = await pwaEvento.userChoice.catch(function () { return null; });
        pwaEvento = null;
        if (r && r.outcome === 'accepted') { var b2 = $('pwa-banner'); if (b2) b2.classList.add('oculto'); }
      } catch (e) {}
      mostrarPwa();
      return;
    }
    if (pwaEsIOS()) {
      mostrarPasosInstalar('<strong>En iPhone:</strong> 1. Toca <strong>Compartir</strong> abajo, en la barra de Safari · 2. <strong>Añadir a pantalla de inicio</strong> · 3. <strong>Añadir</strong>. Queda el icono violeta «Panel de edición». iOS no deja instalar desde la web.');
      return;
    }
    mostrarPasosInstalar('<strong>En este navegador:</strong> abre el menú y toca <strong>Instalar app</strong> o <strong>Añadir a pantalla de inicio</strong>. Si no sale esa opción, este navegador aún no ofrece instalar el panel: usa el menú del navegador. Queda el icono violeta «Panel de edición».');
  }
  window.addEventListener('online', mostrarPwa);
  window.addEventListener('offline', function () { var b = $('pwa-banner'); if (b) b.classList.add('oculto'); });
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); pwaEvento = e; mostrarPwa(); });
  window.addEventListener('appinstalled', function () { pwaEvento = null; mostrarPwa(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) mostrarPwa(); });
  window.addEventListener('focus', mostrarPwa);
  setInterval(function () { if (!pwaInstalada()) mostrarPwa(); }, 60000);
  var btnPwa = $('btn-pwa-instalar');
  if (btnPwa) btnPwa.addEventListener('click', instalarAhora);
  var btnInstPr = $('btn-instalar-principal');
  if (btnInstPr) btnInstPr.addEventListener('click', instalarAhora);
  var chkRec = $('pwa-recordar'), selCuando = $('pwa-cuando');
  if (chkRec && selCuando) chkRec.addEventListener('change', function () { selCuando.disabled = !chkRec.checked; });
  var chkI = $('instalar-recordar'), selI = $('instalar-cuando');
  if (chkI && selI) chkI.addEventListener('change', function () { selI.disabled = !chkI.checked; });
  function pwaAplazar() {
    if (chkRec && chkRec.checked && selCuando) {
      escribirLocal('hiromi-panel-pwa-hasta', String(Date.now() + Number(selCuando.value || '86400000')));
    } else { pwaTardeSesion = true; }
    $('pwa-banner').classList.add('oculto');
  }
  var btnPwaT = $('btn-pwa-tarde');
  if (btnPwaT) btnPwaT.addEventListener('click', pwaAplazar);
  var btnInstT = $('btn-instalar-tarde');
  if (btnInstT) btnInstT.addEventListener('click', pwaAplazar);
  var btnPwaX = $('btn-pwa-cerrar');
  if (btnPwaX) btnPwaX.addEventListener('click', pwaAplazar);
  var btnInstRec = $('btn-instalar-recordar');
  if (btnInstRec) btnInstRec.addEventListener('click', function () {
    if (chkI && chkI.checked && selI) {
      escribirLocal('hiromi-panel-pwa-hasta', String(Date.now() + Number(selI.value || '86400000')));
      mensaje('Te lo recordaré más tarde.', 'ok');
    } else { pwaTardeSesion = true; mensaje('De acuerdo: te lo vuelvo a enseñar al volver a entrar.', 'ok'); }
    var b = $('pwa-banner'); if (b) b.classList.add('oculto');
  });
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw-panel.js', { scope: '/editar' }).then(function () { mostrarPwa(); }).catch(function () {});
    });
  }
  mostrarPwa();
  setTimeout(mostrarPwa, 900);

  /* ---------------- idioma del panel (ES/EN, real) ----------------
   * Solo cambia los menús, los ajustes y las pantallas del panel: los
   * textos de la web se siguen editando en español e inglés igual.
   * Se guarda en este dispositivo (hiromi-panel-idioma). */
  function aplicarIdioma(idioma) {
    idioma = idioma === 'en' ? 'en' : 'es';
    escribirLocal('hiromi-panel-idioma', idioma);
    document.documentElement.setAttribute('lang', idioma);
    document.querySelectorAll('[data-es]').forEach(function (el) {
      var v = el.getAttribute(idioma === 'en' ? 'data-en' : 'data-es');
      if (v != null) el.textContent = v;
    });
    var sel = $('ajustes-idioma'); if (sel) sel.value = idioma;
    actualizarSaludo();
  }
  var selIdioma = $('ajustes-idioma');
  if (selIdioma) selIdioma.addEventListener('change', function () { aplicarIdioma(selIdioma.value); });
  aplicarIdioma(leerLocal('hiromi-panel-idioma') || 'es');

  /* Buscador de Ajustes: filtra las opciones por palabra, en vivo. */
  function filtrarAjustes(q) {
    q = (q || '').trim().toLowerCase();
    var visibles = 0;
    document.querySelectorAll('#ajustes-drawer .aj-fila').forEach(function (el) {
      var ok = !q || el.textContent.toLowerCase().indexOf(q) >= 0;
      el.classList.toggle('oculto', !ok);
      if (ok) visibles++;
    });
    document.querySelectorAll('#ajustes-drawer .aj-grupo-bloque').forEach(function (g) {
      var alguna = false;
      g.querySelectorAll('.aj-fila').forEach(function (el) { if (!el.classList.contains('oculto')) alguna = true; });
      g.classList.toggle('oculto', q !== '' && !alguna);
    });
    var sr = $('ajustes-sin-resultados'); if (sr) sr.classList.toggle('oculto', !(q !== '' && visibles === 0));
  }
  var inputBuscarAj = $('ajustes-buscar');
  if (inputBuscarAj) inputBuscarAj.addEventListener('input', function () { filtrarAjustes(inputBuscarAj.value); });
  var btnAcerca = $('ajustes-acerca');
  if (btnAcerca) btnAcerca.addEventListener('click', function () { $('ajustes-acerca-texto').classList.toggle('oculto'); });
  var btnAyuda = $('ajustes-ayuda');
  if (btnAyuda) btnAyuda.addEventListener('click', function () { $('ajustes-ayuda-texto').classList.toggle('oculto'); });
  var btnBorrarDatos = $('ajustes-borrar-datos');
  if (btnBorrarDatos) btnBorrarDatos.addEventListener('click', async function () {
    var si = await preguntar('¿Borrar los datos de este dispositivo?', 'Se cierra la sesión y se borran el tema, el idioma, los avisos y el recordatorio de instalar, solo en este dispositivo. La web, tus cuentas y el historial no se tocan.', 'Sí, borrar');
    if (!si) return;
    try {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf('hiromi-panel-') === 0) localStorage.removeItem(k); });
    } catch (e) {}
    location.reload();
  });
  /* Reducir movimiento: un interruptor real que quita las animaciones. */
  var swMov = $('sw-movimiento');
  if (swMov) {
    var movRed = leerLocal('hiromi-panel-movimiento') === 'reducido';
    swMov.checked = movRed;
    var em = $('sw-movimiento-estado'); if (em) em.textContent = movRed ? 'ON' : 'OFF';
    if (movRed) document.documentElement.setAttribute('data-movimiento', 'reducido');
    swMov.addEventListener('change', function () {
      escribirLocal('hiromi-panel-movimiento', swMov.checked ? 'reducido' : 'normal');
      if (swMov.checked) document.documentElement.setAttribute('data-movimiento', 'reducido');
      else document.documentElement.removeAttribute('data-movimiento');
      var em2 = $('sw-movimiento-estado'); if (em2) em2.textContent = swMov.checked ? 'ON' : 'OFF';
    });
  }

  /* Menú lateral: un botón ☰ abre el panel con las 7 secciones y qué hay
   * en cada una; fuera solo queda lo principal. Al abrir un panel se
   * cierra el anterior: menú, ajustes o sección, nunca dos a la vez. */
  function abrirMenuLateral() { cerrarAjustes(); cerrarModales(); actualizarSaludo(); $('menu-drawer').classList.remove('oculto'); $('menu-fondo').classList.remove('oculto'); }
  function cerrarMenuLateral() { $('menu-drawer').classList.add('oculto'); $('menu-fondo').classList.add('oculto'); }
  var marca = $('marca-panel');
  if (marca) {
    marca.addEventListener('click', function () { if (sesion) abrirMenuLateral(); });
    marca.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && sesion) { e.preventDefault(); abrirMenuLateral(); } });
  }
  var btnAtras = $('btn-atras');
  if (btnAtras) btnAtras.addEventListener('click', abrirMenuLateral);
  var btnMenuC = $('menu-cerrar');
  if (btnMenuC) btnMenuC.addEventListener('click', cerrarMenuLateral);
  var fondoMenu = $('menu-fondo');
  if (fondoMenu) fondoMenu.addEventListener('click', cerrarMenuLateral);

  // Al cargar: primero se pregunta al servidor qué pantalla toca.
  // La pantalla de "Crea tu cuenta" ya está visible por defecto en el
  // HTML, así que nadie ve el login ni puede tocarlo antes de que
  // vuelva la respuesta del servidor.
  // - Si falta configuración en Vercel (secreto o token de GitHub), el
  //   login muestra qué falta, con sus nombres.
  // - Si todavía no hay ninguna cuenta: pantalla "Crea tu cuenta"
  //   (ya visible) y se borra cualquier token viejo guardado, para
  //   que no aparezca "Tu sesión caducó" cuando no hay sesión alguna.
  // - Si ya hay cuentas y hay sesión guardada (no caduca): entra directo.
  // - Si ya hay cuentas y no hay sesión: solo el portal de entrada.
  // - Si la comprobación falla (sin red): se queda la pantalla de
  //   crear, con un aviso; al crearla, el servidor dice si ya existe.
  (async function init() {
    var st = await llamar('estado', { token: '' }, { silencioso: true }).catch(function () { return null; });
    if (st && st.ok && typeof st.moderacionResenas === 'boolean') moderacionActiva = st.moderacionResenas;
    if (st && st.ok && st.configurado === false) {
      sinCuentas = null;
      mostrarLogin();
      var ce = $('config-error');
      ce.textContent = 'El panel aún no está activado: falta configurar en Vercel ' + (st.faltan || []).join(' y ') + '. Sin eso no se puede crear la cuenta ni entrar.';
      ce.classList.remove('oculto');
      return;
    }
    if (st && st.ok && st.hayCuentas === false) {
      sinCuentas = false;
      borrarToken();
      mostrarCrearPrimera();
      return;
    }
    if (st && st.ok && st.hayCuentas === true) {
      sinCuentas = true;
      if (token()) {
        var j = await llamar('sesion', {}, { silencioso: true });
        if (j.ok) {
          sesion = { usuario: j.usuario, rol: j.rol };
          ultimoRenovar = Date.now();
          mostrarPanel();
          return;
        }
      }
      mostrarLogin();
      return;
    }
    var pe = $('primera-error');
    pe.textContent = 'No se pudo comprobar con el servidor si ya hay una cuenta. Puedes crearla aquí; si ya existiera una, el servidor te lo dirá y solo tendrás que recargar la página.';
    pe.classList.remove('oculto');
    mostrarCrearPrimera();
  })();
})();
