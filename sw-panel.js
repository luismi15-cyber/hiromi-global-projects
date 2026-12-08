/* Service worker SOLO del panel (/editar): cachea el panel para que
 * abra rápido y funcione sin conexión. No toca la web pública: su
 * ámbito es solo /editar. */
var CACHE = 'hiromi-panel-v1';
var ARCHIVOS = ['/admin.css', '/admin.js', '/assets/logo-oficial.png', '/panel-manifest.webmanifest', '/icon-panel.svg'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARCHIVOS); }).catch(function () {}));
  self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }));
  self.clients.claim();
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (url.pathname === '/editar' || ARCHIVOS.indexOf(url.pathname) >= 0) {
    e.respondWith(fetch(e.request).then(function (r) {
      var copia = r.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copia); });
      return r;
    }).catch(function () { return caches.match(e.request); }));
  }
});
