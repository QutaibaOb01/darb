/* عطريقك بدون نت: the pages and their files stay on the phone, and so do the last crossing states and the last
   copy of every booking page that was opened. At the border, where the signal drops, the traveller still has
   his booking, the driver's number and the papers guide. Online, everything is fetched fresh first. */
var V = 'atareeqak-v1', DATA = 'atareeqak-data-v1', LIBS = 'atareeqak-libs-v1';
var CORE = ['./', 'index.html', 'track.html', 'follow.html', 'guide.html', 'profile.html', 'terms.html', 'privacy.html',
  'assets/darb.css?v=5', 'assets/darb.js?v=5', 'assets/map.js?v=5', 'assets/roads.js?v=5', 'assets/live-map.js?v=5', 'assets/live-trip.js?v=5',
  'assets/icons.svg', 'assets/mark.svg', 'favicon.svg', 'icon-192.png', 'manifest.webmanifest'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return Promise.all(CORE.map(function (u) { return c.add(u).catch(function () { }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  var keep = [V, DATA, LIBS];
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return keep.indexOf(k) < 0; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});

function fresh(req, cacheName, opts) {
  return fetch(req).then(function (r) {
    if (r && (r.ok || r.type === 'opaque')) { var copy = r.clone(); caches.open(cacheName).then(function (c) { c.put(req, copy); }); }
    return r;
  }).catch(function () {
    return caches.match(req, opts).then(function (hit) { return hit || Promise.reject(new Error('offline')); });
  });
}
function stale(req, cacheName) {
  return caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (r) { if (r && (r.ok || r.type === 'opaque')) { var copy = r.clone(); caches.open(cacheName).then(function (c) { c.put(req, copy); }); } return r; }).catch(function () { return hit; });
    return hit || net;
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var u = new URL(req.url);
  /* the dashboard and sign-in pages always go to the network */
  if (u.origin === location.origin && /\/(admin\/|login\.html|driver\.html|account\.html)/.test(u.pathname)) return;
  /* the crossings, the prices and the booking pages' records: fresh when there is signal, the last copy when not */
  if (u.hostname === 'firestore.googleapis.com' && /\/documents\/(settings\/public|track\/|live\/)/.test(u.pathname)) { e.respondWith(fresh(req, DATA)); return; }
  if (u.hostname === 'api.open-meteo.com') { e.respondWith(fresh(req, DATA)); return; }
  /* fonts and the map library: once fetched, kept */
  if (/(fonts\.googleapis\.com|fonts\.gstatic\.com|unpkg\.com)$/.test(u.hostname)) { e.respondWith(stale(req, LIBS)); return; }
  if (u.origin !== location.origin) return;
  /* pages: the network first, then the copy on the phone (a booking page opened before works offline) */
  if (req.mode === 'navigate') { e.respondWith(fresh(req, V, { ignoreSearch: true })); return; }
  e.respondWith(stale(req, V));
});
