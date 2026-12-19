/* Numune Rehberi service worker
   - Uygulama dosyaları: önbellekten hızlı açılır, arka planda yenilenir.
   - data/*.json: önce internetten alınır (güncel veri), internet yoksa önbellekten.
   Kod dosyaları değişince SURUM numarasını artırın. */
var SURUM = 'nr-v1';
var KABUK = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'data/testler.json',
  'data/lab-notlari.json',
  'data/es-anlamlilar.json'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(SURUM).then(function (c) { return c.addAll(KABUK); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (anahtarlar) {
      return Promise.all(anahtarlar.filter(function (k) { return k !== SURUM; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function agdanSonraOnbellek(istek) {
  return fetch(istek, { cache: 'no-cache' }).then(function (yanit) {
    if (yanit && yanit.ok) {
      var kopya = yanit.clone();
      caches.open(SURUM).then(function (c) { c.put(istek, kopya); });
    }
    return yanit;
  }).catch(function () {
    return caches.match(istek, { ignoreSearch: true });
  });
}

function onbellektenSonraYenile(istek) {
  return caches.match(istek, { ignoreSearch: true }).then(function (eski) {
    var yeni = fetch(istek).then(function (yanit) {
      if (yanit && yanit.ok) {
        var kopya = yanit.clone();
        caches.open(SURUM).then(function (c) { c.put(istek, kopya); });
      }
      return yanit;
    }).catch(function () { return eski; });
    return eski || yeni;
  });
}

self.addEventListener('fetch', function (e) {
  var istek = e.request;
  if (istek.method !== 'GET') return;
  var url = new URL(istek.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/data/') !== -1 || istek.mode === 'navigate') {
    e.respondWith(agdanSonraOnbellek(istek).then(function (y) { return y || caches.match('index.html'); }));
  } else {
    e.respondWith(onbellektenSonraYenile(istek));
  }
});
