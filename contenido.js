/* Hiromi Global — cargador público de contenido editable.
 * Lee /contenido.json una sola vez, lo guarda en memoria y aplica el idioma
 * activo de forma síncrona. El panel /editar sigue publicando en el mismo JSON.
 *
 * Qué hace: en el idioma activo (es/en, el mismo que usa i18n.js:
 * document.documentElement.lang / localStorage "hiromi-lang"),
 * sobrescribe los textos de los elementos [data-i18n="tN"] cuya clave está
 * en contenido.json. Las listas (qué incluye, pasos) se escriben como <li>
 * con el texto escapado. Si contenido.json no existe o falla, la web sigue
 * exactamente igual con sus textos de i18n.js: este cargador nunca rompe nada.
 * No cambia imágenes: las fotos se sustituyen en su misma ruta en el repo.
 */
(function () {
  'use strict';

  var cache = null;
  var pending = null;

  function lang() {
    try {
      var saved = localStorage.getItem('hiromi-lang');
      if (saved === 'es' || saved === 'en') return saved;
    } catch (e) {}
    return document.documentElement.lang === 'en' ? 'en' : 'es';
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function texto(campo, l) {
    if (!campo) return '';
    if (campo[l] != null && campo[l] !== '') return campo[l];
    return campo.es || '';
  }
  /* Recoge { claveI18n: valorEnIdiomaActivo } de todo contenido.json. */
  function mapaClaves(contenido, l) {
    var mapa = {};
    function recorre(x) {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(recorre); return; }
      if (typeof x.clave === 'string') {
        if (Array.isArray(x[l])) mapa[x.clave] = x[l].map(esc).map(function (i) { return '<li>' + i + '</li>'; }).join('');
        else if (Array.isArray(x.es) && l !== 'en') mapa[x.clave] = x.es.map(esc).map(function (i) { return '<li>' + i + '</li>'; }).join('');
        else if (Array.isArray(x.en) && l === 'en') mapa[x.clave] = x.en.map(esc).map(function (i) { return '<li>' + i + '</li>'; }).join('');
        else if (Array.isArray(x.es)) mapa[x.clave] = x.es.map(esc).map(function (i) { return '<li>' + i + '</li>'; }).join('');
        else mapa[x.clave] = texto(x, l);
      }
      Object.keys(x).forEach(function (k) { recorre(x[k]); });
    }
    recorre(contenido);
    return mapa;
  }
  /* Etiquetas repetidas en la web con claves distintas pero el mismo texto
   * (por ejemplo "Ver más" es t47 en el servicio 1, t60 en el 2,
   * t73 en el 3...; los nombres de servicio se repiten en el formulario de
   * reseñas y en la calculadora). Luis edita UNA vez en el panel y el
   * cargador aplica ese mismo texto a todas sus claves repetidas. */
  var ALIAS = {
    t18: ['t1'], t47: ['t60', 't73', 't86', 't99', 't112', 't125'],
    t48: ['t61', 't74', 't87', 't100', 't113', 't126'],
    t50: ['t63', 't76', 't89', 't102', 't115', 't128'],
    t12: ['t15', 't296'], t13: ['t16', 't297'], t14: ['t17', 't298'],
    t302: ['t303'],
    t43: ['t234', 't247'], t56: ['t235', 't248'], t69: ['t236', 't249'],
    t82: ['t237', 't250'], t95: ['t238', 't251'], t108: ['t239', 't252'],
    t121: ['t240', 't253'],
    t136: ['t142'], t137: ['t143'], t138: ['t144'], t139: ['t145'],
    t140: ['t146'], t141: ['t147'],
  };
  function aplicar(contenido) {
    var l = lang();
    var mapa = mapaClaves(contenido, l);
    Object.keys(ALIAS).forEach(function (origen) {
      if (mapa[origen] == null) return;
      ALIAS[origen].forEach(function (destino) { mapa[destino] = mapa[origen]; });
    });
    var claves = Object.keys(mapa);
    if (!claves.length) return;
    claves.forEach(function (clave) {
      var valor = mapa[clave];
      if (!valor) return;
      document.querySelectorAll('[data-i18n="' + clave + '"]').forEach(function (el) {
        if (valor.indexOf('<li>') === 0) el.innerHTML = valor; // lista: <li> ya escapados
        else el.textContent = valor;
      });
      document.querySelectorAll('[data-i18n-html="' + clave + '"]').forEach(function (el) {
        el.innerHTML = valor; // bloque HTML: figuras, listas, etc. (como hace i18n.js)
      });
    });
  }
  function aplicarCache() {
    if (cache) aplicar(cache);
  }
  function cargar() {
    if (cache) {
      aplicarCache();
      return;
    }
    if (pending) return pending;
    pending = fetch('/contenido.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('sin contenido.json'); return r.json(); })
      .then(function (contenido) {
        cache = contenido;
        aplicar(contenido);
        try { window.dispatchEvent(new CustomEvent("hiromi-contenido")); } catch (e) {}
      })
      .catch(function () { /* sin contenido editable: la web queda como está */ })
      .then(function () { pending = null; });
    return pending;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', cargar);
  else cargar();
  /* El cambio de idioma no vuelve a pedir la red: i18n.js ya pintó el
     diccionario y aquí se reaplica el JSON cacheado en el mismo turno. */
  window.addEventListener('hiromi-lang', function () { aplicarCache(); });
})();
