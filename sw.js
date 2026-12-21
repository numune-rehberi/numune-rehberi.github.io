/* Test Rehberi service worker
   Tüm dosyalar önce internetten alınır (tarayıcı önbelleğini atlayarak yeniden doğrulanır),
   böylece yeni sürüm yayınlanınca hemen görünür. İnternet yoksa son kaydedilen kopya açılır.
   Dosya listesi değişince SURUM numarasını artırın. */
var SURUM = 'nr-v16';
var KABUK = [
  './',
  'index.html',
  'site.css',
  'site.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'favicon.ico',
  'data/testler.json',
  'data/lab-notlari.json',
  'data/es-anlamlilar.json',
  'data/test-gruplari.json'
];

self.addEventListener('install', function (e) {
  // cache: 'reload' → GitHub Pages'in 10 dakikalık tarayıcı önbelleğinden eski dosya alınmasın
  e.waitUntil(
    caches.open(SURUM)
      .then(function (c) { return c.addAll(KABUK.map(function (u) { return new Request(u, { cache: 'reload' }); })); })
      .then(function () { return self.skipWaiting(); })
  );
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
    return caches.match(istek, { ignoreSearch: true }).then(function (y) {
      return y || (istek.mode === 'navigate' ? caches.match('index.html') : undefined);
    });
  });
}

self.addEventListener('fetch', function (e) {
  var istek = e.request;
  if (istek.method !== 'GET') return;
  var url = new URL(istek.url);
  // Başka adreslere (ör. Umami ziyaret istatistikleri) karışılmaz: önbelleğe alınmaz, çevrimdışıyken sessizce yüklenmez
  if (url.origin !== self.location.origin) return;
  e.respondWith(agdanSonraOnbellek(istek));
});
