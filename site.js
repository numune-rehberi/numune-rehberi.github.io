/* Numune Rehberi – saf JavaScript, kütüphane yok. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- durum
  var durum = {
    testler: [],
    meta: {},
    labNotlari: [],
    gruplar: [],
    cihaz: '',
    sorgu: '',
    favoriler: favorileriOku(),
    siralama: { k: '', yon: 1 },
    grup: '',
    grupHaritasi: {}
  };
  var $ = function (s) { return document.querySelector(s); };
  var icerik = $('#icerik');
  var arama = $('#arama');

  // ---------------------------------------------------------------- yardımcılar
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function sayi(n) {
    if (typeof n !== 'number' || !isFinite(n)) return esc(n);
    return n.toLocaleString('tr-TR', { maximumFractionDigits: 4 });
  }
  function tarihYaz(t) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || '');
    return m ? m[3] + '.' + m[2] + '.' + m[1] : (t || '–');
  }
  function bos(v) { return v == null || v === '' || (Array.isArray(v) && v.length === 0); }
  var BELIRTILMEMIS = "Method sheet'te belirtilmemiş";

  var TR_HARF = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'i̇': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u', 'µ': 'u', 'β': 'b' };
  function normal(s) {
    s = String(s == null ? '' : s).toLocaleLowerCase('tr-TR');
    s = s.replace(/[çğıöşüâîûµβ]|i̇/g, function (h) { return TR_HARF[h] || h; });
    s = s.normalize ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s;
    return s.replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function bitisik(s) { return s.replace(/ /g, ''); }

  function favorileriOku() {
    try { var v = JSON.parse(localStorage.getItem('nr-favoriler') || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function favorileriYaz() {
    try { localStorage.setItem('nr-favoriler', JSON.stringify(durum.favoriler)); } catch (e) { /* gizli mod vb. */ }
  }
  function favoriMi(id) { return durum.favoriler.indexOf(id) !== -1; }
  function favoriDegistir(id) {
    var i = durum.favoriler.indexOf(id);
    if (i === -1) durum.favoriler.push(id); else durum.favoriler.splice(i, 1);
    favorileriYaz();
  }

  // ---------------------------------------------------------------- arama dizini
  // Her test için aranabilir terimler: kısa ad, ACN, eş anlamlılar, tam ad.
  function dizinOlustur() {
    var gruplar = durum.gruplar.map(function (g) {
      return {
        adlar: (g.adlar || []).map(normal).filter(Boolean),
        desenler: (g.eslesir || []).map(normal).filter(Boolean)
      };
    });
    durum.testler.forEach(function (t) {
      var metin = ' ' + normal(t.kisaAd) + ' ' + normal(t.tamAd) + ' ';
      var terimler = [];
      function ekle(s, agirlik) {
        var n = normal(s);
        if (n) terimler.push({ n: n, b: bitisik(n), k: n.split(' '), a: agirlik });
      }
      ekle(t.kisaAd, 1);
      if (t.acn) ekle(t.acn, 1);
      (t.acnDetay || []).forEach(function (a) {
        if (a.ad && normal(a.ad) !== normal(t.kisaAd)) ekle(a.ad, 0.97);
        if (a.acn && a.acn !== t.acn) ekle(a.acn, 0.97);
      });
      gruplar.forEach(function (g) {
        var uyar = g.desenler.some(function (d) { return metin.indexOf(' ' + d + ' ') !== -1; });
        if (uyar) g.adlar.forEach(function (a) { ekle(a, 0.95); });
      });
      ekle(t.tamAd, 0.9);
      t._terimler = terimler;
    });
  }

  // Damerau-Levenshtein (kısıtlı) mesafesi
  function mesafe(a, b) {
    var m = a.length, n = b.length, i, j;
    if (Math.abs(m - n) > 2) return 9;
    var d = [];
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 1; j <= n; j++) { d[0][j] = j; }
    for (i = 1; i <= m; i++) {
      for (j = 1; j <= n; j++) {
        var c = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[m][n];
  }

  function parcaPuani(q, terim) {
    var qb = bitisik(q);
    if (terim.b === qb) return 100;
    if (terim.b.indexOf(qb) === 0) return 90;
    for (var i = 0; i < terim.k.length; i++) { if (terim.k[i].indexOf(q) === 0) return 80; }
    if (qb.length >= 2 && terim.b.indexOf(qb) !== -1) return 60;
    if (q.length >= 3 && !/^\d+$/.test(q)) {
      var tolerans = q.length <= 4 ? 1 : 2, enIyi = 9;
      for (var k = 0; k < terim.k.length; k++) {
        var w = terim.k[k];
        enIyi = Math.min(enIyi, mesafe(q, w));
        if (w.length > q.length) enIyi = Math.min(enIyi, mesafe(q, w.slice(0, q.length)));
      }
      if (enIyi <= tolerans) return 50 - enIyi * 10;
    }
    return 0;
  }

  function testPuani(t, sorgu) {
    var q = normal(sorgu);
    if (!q) return 0;
    var parcalar = q.split(' ');
    var enIyi = 0;
    t._terimler.forEach(function (terim) {
      // tüm sorgu tek parça gibi
      var p = parcaPuani(q, terim) * terim.a;
      if (parcalar.length > 1) {
        // her kelime bu terimde eşleşmeli
        var top = 0, hepsi = true;
        parcalar.forEach(function (pq) { var s = parcaPuani(pq, terim); if (!s) hepsi = false; top += s; });
        if (hepsi) p = Math.max(p, (top / parcalar.length) * terim.a * 0.95);
      }
      if (p > enIyi) enIyi = p;
    });
    return enIyi;
  }

  // Test grubu: önce method sheet'ten çıkarılan (t.grup), yoksa labın data/test-gruplari.json dosyası
  var GRUP_SIRASI = ['Klinik kimya', 'Spesifik protein', 'İlaç düzeyi', 'İdrar/BOS', 'Hormon', 'Tümör belirteci',
    'Kardiyak belirteç', 'Anemi ve vitamin', 'Enfeksiyon serolojisi', 'Kemik metabolizması', 'Diğer'];
  var GRUPSUZ = '__yok__';
  function testGrubu(t) {
    if (t.grup) return t.grup;
    var h = durum.grupHaritasi;
    return h[t.kisaAd + '|' + t.cihaz] || h[t.kisaAd] || '';
  }
  function filtrele(liste) {
    return liste.filter(function (t) {
      if (durum.cihaz && t.cihaz !== durum.cihaz) return false;
      if (durum.grup === GRUPSUZ) return !testGrubu(t);
      if (durum.grup && testGrubu(t) !== durum.grup) return false;
      return true;
    });
  }
  function grupSecici() {
    var var_ = {}, grupsuz = 0;
    durum.testler.forEach(function (t) { var g = testGrubu(t); if (g) var_[g] = (var_[g] || 0) + 1; else grupsuz++; });
    var adlar = Object.keys(var_).sort(function (a, b) {
      var x = GRUP_SIRASI.indexOf(a), y = GRUP_SIRASI.indexOf(b);
      return (x === -1 ? 99 : x) - (y === -1 ? 99 : y) || a.localeCompare(b, 'tr');
    });
    if (!adlar.length) return '';
    if (!adlar.length) return '';
    var sec = function (v) { return durum.grup === v ? ' selected' : ''; };
    return '<label class="grup-secici"><span>Grup</span><select id="grup-sec">' +
      '<option value=""' + sec('') + '>Tüm gruplar</option>' +
      adlar.map(function (g) { return '<option value="' + esc(g) + '"' + sec(g) + '>' + esc(g) + ' (' + var_[g] + ')</option>'; }).join('') +
      (grupsuz ? '<option value="' + GRUPSUZ + '"' + sec(GRUPSUZ) + '>Grubu belirtilmemiş (' + grupsuz + ')</option>' : '') +
      '</select></label>';
  }
  function sirala(liste) {
    return liste.slice().sort(function (a, b) {
      return a.kisaAd.localeCompare(b.kisaAd, 'tr') || a.cihaz.localeCompare(b.cihaz);
    });
  }
  function ara(sorgu) {
    return filtrele(durum.testler)
      .map(function (t) { return { t: t, p: testPuani(t, sorgu) }; })
      .filter(function (x) { return x.p > 0; })
      .sort(function (a, b) { return b.p - a.p || a.t.kisaAd.localeCompare(b.t.kisaAd, 'tr'); })
      .slice(0, 60)
      .map(function (x) { return x.t; });
  }

  // ---------------------------------------------------------------- ikonlar
  // Tek tip, ince çizgili SVG ikonlar (Lucide tarzı, satır içi). Dış kütüphane yok.
  var IKON_YOL = {
    ara: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    kapat: '<path d="M18 6 6 18M6 6l12 12"/>',
    gunes: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    ay: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
    tablo: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
    yildiz: '<path d="M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.5l-5.87 3.08 1.12-6.54L2.5 9.41l6.56-.95z"/>',
    geri: '<path d="m15 18-6-6 6-6"/>',
    yazici: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
    uyari: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
    yasak: '<circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/>',
    uygun: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    asildi: '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>',
    bilgi: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
    belge: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
    not: '<path d="M4 4h16v12H8l-4 4z"/><path d="M8 9h8M8 12h5"/>',
    sirala: '<path d="m8 9 4-4 4 4M8 15l4 4 4-4"/>',
    yukari: '<path d="m7 14 5-5 5 5"/>',
    asagi: '<path d="m7 10 5 5 5-5"/>',
    sag: '<path d="m9 18 6-6-6-6"/>',
    cevrimdisi: '<path d="M2 8.8a15 15 0 0 1 4.2-2.6M10.7 5.1A15 15 0 0 1 22 8.8M5 12.5a10 10 0 0 1 5.2-2.7M16.8 10.4a10 10 0 0 1 2.2 2.1M8.5 16.1a5 5 0 0 1 7 0M12 20h.01M2 2l20 20"/>',
    hap: '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7z"/><path d="m8.5 8.5 7 7"/>'
  };
  function ikon(ad, sinif) {
    return '<svg class="ikon' + (sinif ? ' ' + sinif : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (IKON_YOL[ad] || '') + '</svg>';
  }

  // ---------------------------------------------------------------- küçük parçalar
  function cihazSinif(c) { return c === 'e 801' ? 'e801' : 'c502'; }
  function rozet(c) { return '<span class="rozet rozet-' + cihazSinif(c) + '">' + esc(c) + '</span>'; }
  function yildizBtn(t, sinif) {
    var f = favoriMi(t.id);
    return '<button type="button" class="yildiz' + (sinif ? ' ' + sinif : '') + '" data-favori="' + esc(t.id) + '" aria-pressed="' + f + '" aria-label="' +
      (f ? 'Favorilerden çıkar' : 'Favorilere ekle') + '" title="' + (f ? 'Favorilerden çıkar' : 'Favorilere ekle') + '">' + ikon('yildiz') + '</button>';
  }

  var GRUPLAR = [
    { k: 'oda', ad: 'Oda sıcaklığı', kisa: 'Oda sıc.' },
    { k: 'buzdolabi', ad: '2–8 °C', kisa: '2–8 °C' },
    { k: 'dondurucu', ad: '−20 °C', kisa: '−20 °C' }
  ];

  var STANDART = { oda: 1, buzdolabi: 1, dondurucu: 1 };

  // Stabilite tablosunun satırları: stabilite verisindeki numune tipleri (örn. "Serum/plazma").
  // Stabilite yoksa numune tipleri listesi kullanılır.
  function tipListesi(t) {
    var tipler = [];
    (t.stabilite || []).forEach(function (s) { if (s.numuneTipi && tipler.indexOf(s.numuneTipi) === -1) tipler.push(s.numuneTipi); });
    return tipler.length ? tipler : (t.numuneTipleri || []).slice();
  }
  function stabiliteBul(t, tip, grup) {
    return (t.stabilite || []).filter(function (s) { return s.numuneTipi === tip && s.grup === grup; });
  }

  // Süreyi saate çevir (yalnızca sıralama için)
  var SURE_SAAT = { dakika: 1 / 60, dk: 1 / 60, saat: 1, sa: 1, 'gün': 24, gun: 24, hafta: 168, ay: 720, 'yıl': 8760, yil: 8760 };
  function sureSaat(s) {
    var m = /(\d+(?:[.,]\d+)?)\s*(dakika|dk|saat|sa|gün|gun|hafta|ay|yıl|yil)/i.exec(String(s || ''));
    return m ? parseFloat(m[1].replace(',', '.')) * SURE_SAAT[m[2].toLowerCase()] : null;
  }

  // Hemoliz özeti (tablo ve sıralama için)
  function hemolizOzet(t) {
    var o = t.hemoliz || {};
    if (o.durum === 'yasak' || t.hemolizYasak) return { s: 0, h: '<span class="durum-etiket yasak">' + ikon('yasak') + 'Hemoliz yasak</span>' };
    if (o.indexLimit != null) return { s: 1, h: '<span class="hil-ozet">H ≤ <b>' + sayi(o.indexLimit) + '</b></span>' };
    if (o.durum === 'metin') return { s: 2, h: '<span class="hil-ozet">Sayısal limit yok</span><span class="dipnot" title="Method sheet açıklaması test sayfasında">*</span>' };
    if (o.konsantrasyonLimit) {
      var k = o.konsantrasyonLimit;
      return { s: 1, h: '<span class="hil-ozet">Hb ≤ <b>' + sayi(k.deger) + '</b> ' + esc(k.birim) + '</span>' };
    }
    return { s: 2, h: '<span class="soluk">Belirtilmemiş</span>' };
  }

  // ---------------------------------------------------------------- liste (tablo) görünümü
  var HEMOLIZ_IPUCU = 'c 502\'de H index, e 801\'de hemoglobin konsantrasyonu olarak method sheet\'teki gibi gösterilir.';
  var SUTUNLAR = [
    { k: 'test', ad: 'Test', sinif: 'kol-test' },
    { k: 'cihaz', ad: 'Cihaz', sinif: 'kol-cihaz' },
    { k: 'numune', ad: 'Numune tipi', sinif: 'kol-numune', sirasiz: true },
    { k: 'oda', ad: 'Oda sıc.', sinif: 'kol-sure' },
    { k: 'buzdolabi', ad: '2–8 °C', sinif: 'kol-sure' },
    { k: 'dondurucu', ad: '−20 °C', sinif: 'kol-sure' },
    { k: 'hemoliz', ad: 'Hemoliz', sinif: 'kol-hemoliz', ipucu: HEMOLIZ_IPUCU }
  ];

  function siralamaAnahtari(t, k) {
    if (k === 'test') return t.kisaAd;
    if (k === 'cihaz') return t.cihaz;
    if (k === 'hemoliz') return hemolizOzet(t).s;
    var tip = tipListesi(t)[0];
    var x = tip ? stabiliteBul(t, tip, k)[0] : null;
    return x ? sureSaat(x.sure) : null;
  }
  function kullaniciSiralamasi(liste) {
    var s = durum.siralama;
    if (!s.k) return liste;
    return liste.slice().sort(function (a, b) {
      var x = siralamaAnahtari(a, s.k), y = siralamaAnahtari(b, s.k);
      if (x == null && y == null) return a.kisaAd.localeCompare(b.kisaAd, 'tr');
      if (x == null) return 1;   // boşlar her zaman sonda
      if (y == null) return -1;
      var r = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'tr');
      return r * s.yon || a.kisaAd.localeCompare(b.kisaAd, 'tr');
    });
  }

  function tabloSatiri(t) {
    var tipler = tipListesi(t);
    if (!tipler.length) tipler = [null];
    function digerleri(tip) { return tip ? (t.stabilite || []).filter(function (s) { return s.numuneTipi === tip && !STANDART[s.grup]; }) : []; }
    var BASLIK = { buzdolabi: '2–8 °C', dondurucu: '−20 °C' };
    function farkliSic(s) { return BASLIK[s.grup] && s.sicaklik && normal(s.sicaklik) !== normal(BASLIK[s.grup]); }
    function satirSinif(tip) {
      var iki = tip && (t.stabilite || []).some(function (s) { return s.numuneTipi === tip && (!STANDART[s.grup] || farkliSic(s)); });
      return 'tip-satir' + (iki ? ' iki-satir' : '');
    }
    function sureHucresi(grup, ad) {
      var ic = tipler.map(function (tip) {
        var x = tip ? stabiliteBul(t, tip, grup) : [];
        var yazi = x.length ? x.map(function (s) {
          return esc(s.sure || '?') + (s.kosul ? '<span class="dipnot" title="Ek koşul var, detayda">*</span>' : '') +
            (farkliSic(s) ? '<span class="hucre-sic">' + esc(s.sicaklik) + '</span>' : '');
        }).join(' / ') : '<span class="soluk">–</span>';
        return '<span class="' + satirSinif(tip) + '">' + yazi + '</span>';
      }).join('');
      return '<td class="kol-sure" data-l="' + ad + '">' + ic + '</td>';
    }
    var h = hemolizOzet(t);
    return '<tr data-satir="' + esc(t.id) + '"' + (t.hemolizYasak ? ' class="satir-yasak"' : '') + '>' +
      '<td class="kol-fav">' + yildizBtn(t, 'kucuk') + '</td>' +
      '<td class="kol-test"><a class="test-link" href="#t/' + encodeURIComponent(t.id) + '" data-ac="' + esc(t.id) + '">' +
        '<span class="test-kisa">' + esc(t.kisaAd) + '</span><span class="mobil-rozet">' + rozet(t.cihaz) + '</span>' +
        '<span class="test-tam">' + esc(t.tamAd) + '</span></a></td>' +
      '<td class="kol-cihaz">' + rozet(t.cihaz) + '</td>' +
      '<td class="kol-numune" data-l="Numune">' + tipler.map(function (tip) {
        var diger = digerleri(tip);
        return '<span class="' + satirSinif(tip) + '"' + (tip ? ' title="' + esc(tip) + '"' : '') + '>' + (tip ? esc(tip) : '<span class="soluk">–</span>') +
          (diger.length ? '<span class="diger-sic">Diğer: ' + esc(diger.map(function (s) { return s.sicaklik + ' ' + s.sure; }).join(' · ')) + '</span>' : '') + '</span>';
      }).join('') + '</td>' +
      sureHucresi('oda', 'Oda sıc.') + sureHucresi('buzdolabi', '2–8 °C') + sureHucresi('dondurucu', '−20 °C') +
      '<td class="kol-hemoliz" data-l="Hemoliz">' + h.h + '</td>' +
      '<td class="kol-git" aria-hidden="true">' + ikon('sag') + '</td>' +
      '</tr>';
  }

  function tabloBasligi() {
    var s = durum.siralama;
    return '<thead><tr><th class="kol-fav"><span class="gizli">Favori</span></th>' + SUTUNLAR.map(function (c) {
      if (c.sirasiz) return '<th scope="col" class="' + c.sinif + '">' + c.ad + '</th>';
      var aktif = s.k === c.k;
      var sira = aktif ? (s.yon === 1 ? 'ascending' : 'descending') : 'none';
      return '<th scope="col" class="' + c.sinif + '" aria-sort="' + sira + '"><button type="button" class="sirala-btn' + (aktif ? ' aktif' : '') + '" data-sirala="' + c.k + '">' +
        c.ad + ikon(aktif ? (s.yon === 1 ? 'yukari' : 'asagi') : 'sirala', 'sirala-ikon') + '</button>' +
        (c.ipucu ? '<span class="ipucu" tabindex="0" role="note" aria-label="' + esc(c.ipucu) + '" data-ipucu="' + esc(c.ipucu) + '">' + ikon('bilgi') + '</span>' : '') + '</th>';
    }).join('') + '<th class="kol-git"><span class="gizli">Aç</span></th></tr></thead>';
  }

  function grupSatiri(baslik, sayi) {
    return '<tr class="grup-satir"><th colspan="9" scope="rowgroup">' + baslik + (sayi != null ? ' <span class="grup-sayi">' + sayi + '</span>' : '') + '</th></tr>';
  }

  function listeGoster() {
    var s = durum.sorgu.trim();
    var govdeler = '';
    var ust = '';
    if (s) {
      var sonuc = ara(s);
      if (!sonuc.length) {
        icerik.innerHTML = '<div class="sayfa"><div class="bos">' + ikon('ara', 'bos-ikon') + '<strong>Bu test listede yok</strong><span>“' + esc(s) + '” için sonuç bulunamadı' +
          (durum.cihaz ? ' (' + esc(durum.cihaz) + ' filtresi açık)' : '') + '. Kısa ad, Türkçe ad ya da ACN kodu ile deneyin.</span></div></div>';
        return;
      }
      ust = '<div class="liste-ust"><h1 class="liste-baslik">Arama sonuçları</h1><span class="liste-sayi">' + sonuc.length + ' sonuç</span></div>';
      govdeler = '<tbody>' + kullaniciSiralamasi(sonuc).map(tabloSatiri).join('') + '</tbody>';
    } else {
      var hepsi = kullaniciSiralamasi(sirala(filtrele(durum.testler)));
      var fav = hepsi.filter(function (t) { return favoriMi(t.id); });
      ust = '<div class="liste-ust"><h1 class="liste-baslik">Testler' + (durum.cihaz ? ' · cobas ' + esc(durum.cihaz) : '') + '</h1>' +
        '<div class="liste-ust-sag">' + grupSecici() + '<span class="liste-sayi">' + hepsi.length + ' test</span></div></div>';
      if (!hepsi.length) {
        icerik.innerHTML = '<div class="sayfa">' + ust + '<div class="bos"><strong>Bu süzgeçte test yok</strong><span>Cihaz ya da grup seçimini değiştirin.</span></div></div>';
        return;
      }
      if (fav.length) govdeler += '<tbody class="fav-govde">' + grupSatiri(ikon('yildiz', 'grup-ikon') + 'Favoriler', fav.length) + fav.map(tabloSatiri).join('') + '</tbody>';
      govdeler += '<tbody>' + (fav.length ? grupSatiri('Tüm testler', hepsi.length) : '') + hepsi.map(tabloSatiri).join('') + '</tbody>';
    }
    icerik.innerHTML = '<div class="sayfa">' + ust +
      '<div class="tablo-cerceve"><table class="ana-tablo">' + tabloBasligi() + govdeler + '</table></div>' +
      '<p class="tablo-not"><span class="dipnot">*</span> Ek koşul ya da açıklama var; ayrıntısı test sayfasında. “–” method sheet\'te belirtilmemiş demektir. Sütundan farklı sıcaklık küçük yazıyla, diğer sıcaklıklar numune tipinin altında gösterilir. Hemoliz: ' + HEMOLIZ_IPUCU +
      (durum.meta.kaynakNotu ? '<br>Kaynak: ' + esc(durum.meta.kaynakNotu) : '') + '</p></div>';
  }

  // ---------------------------------------------------------------- detay
  function stabiliteTablosu(t) {
    var st = t.stabilite || [];
    if (!st.length) return '<p class="soluk">' + BELIRTILMEMIS + '</p>';
    var tipler = tipListesi(t);
    // Sütunlar: verisi olan standart sıcaklıklar + method sheet'te geçen diğer sıcaklıklar
    var sutunlar = GRUPLAR.filter(function (g) { return st.some(function (s) { return s.grup === g.k; }); });
    st.forEach(function (s) {
      if (s.grup === 'diger' || !GRUPLAR.some(function (g) { return g.k === s.grup; })) {
        var anahtar = 'diger:' + s.sicaklik;
        if (!sutunlar.some(function (c) { return c.k === anahtar; })) sutunlar.push({ k: anahtar, ad: s.sicaklik });
      }
    });
    function anahtarBul(s) {
      return GRUPLAR.some(function (g) { return g.k === s.grup; }) ? s.grup : 'diger:' + s.sicaklik;
    }
    var h = '<div class="tablo-kap stab-tablo-kap"><table class="veri-tablo stab"><thead><tr><th scope="col">Numune</th>';
    sutunlar.forEach(function (c) { h += '<th scope="col">' + esc(c.ad) + '</th>'; });
    h += '</tr></thead><tbody>';
    tipler.forEach(function (tip) {
      h += '<tr><th scope="row">' + esc(tip) + '</th>';
      sutunlar.forEach(function (c) {
        var hucre = st.filter(function (s) { return s.numuneTipi === tip && anahtarBul(s) === c.k; });
        if (!hucre.length) { h += '<td><span class="soluk">Belirtilmemiş</span></td>'; return; }
        h += '<td>' + hucre.map(function (s) {
          var alt = [];
          if (c.k.indexOf('diger:') !== 0 && s.sicaklik && normal(s.sicaklik) !== normal(c.ad)) alt.push(s.sicaklik);
          if (s.kosul) alt.push(s.kosul);
          return '<span class="sure">' + esc(s.sure || 'Belirtilmemiş') + '</span>' +
            (alt.length ? '<span class="kosul">' + esc(alt.join(' · ')) + '</span>' : '');
        }).join('') + '</td>';
      });
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    // Dar ekran: her numune tipi alt alta bir blok
    h += '<div class="stab-bloklar">' + tipler.map(function (tip) {
      var dolu = sutunlar.filter(function (c) { return st.some(function (s) { return s.numuneTipi === tip && anahtarBul(s) === c.k; }); });
      return '<div class="stab-blok"><div class="stab-blok-ad">' + esc(tip) + '</div><dl>' + dolu.map(function (c) {
        var hucre = st.filter(function (s) { return s.numuneTipi === tip && anahtarBul(s) === c.k; });
        return '<div class="stab-blok-satir"><dt>' + esc(c.ad) + '</dt><dd>' + (hucre.length ? hucre.map(function (s) {
          var alt = [];
          if (c.k.indexOf('diger:') !== 0 && s.sicaklik && normal(s.sicaklik) !== normal(c.ad)) alt.push(s.sicaklik);
          if (s.kosul) alt.push(s.kosul);
          return '<span class="sure">' + esc(s.sure || 'Belirtilmemiş') + '</span>' + (alt.length ? '<span class="kosul">' + esc(alt.join(' · ')) + '</span>' : '');
        }).join('') : '<span class="soluk">Belirtilmemiş</span>') + '</dd></div>';
      }).join('') + '</dl></div>';
    }).join('') + '</div>';
    h += '<p class="stab-not">Yalnızca method sheet\'te geçen sıcaklıklar gösterilir; olmayanlar belirtilmemiştir. Sütundan farklı aralık küçük yazıyla verilmiştir.</p>';
    return h;
  }

  var HIL_AD = { hemoliz: ['Hemoliz', 'H', 'Hemolizli numune kullanılmamalı'], lipemi: ['Lipemi', 'L', 'Lipemik numune kullanılmamalı'], ikter: ['İkter', 'I', 'İkterik numune kullanılmamalı'] };

  function limitSatiri(o, harf, etiket) {
    var h = '<div class="hil-satir">';
    if (etiket) h += '<div class="hil-etiket">' + esc(etiket) + '</div>';
    if (o.indexLimit != null) {
      h += '<div class="hil-deger">' + harf + ' index ≤ <b>' + sayi(o.indexLimit) + '</b></div>';
      if (o.yaklasikKonsantrasyon) {
        var y = o.yaklasikKonsantrasyon;
        h += '<div class="hil-alt">yaklaşık ' + sayi(y.deger) + ' ' + esc(y.birim) + (y.madde ? ' ' + esc(y.madde) : '') + '</div>';
      }
    } else if (o.konsantrasyonLimit) {
      var k = o.konsantrasyonLimit;
      h += '<div class="hil-deger">' + (k.madde ? esc(k.madde) + ' ' : '') + '≤ <b>' + sayi(k.deger) + '</b> ' + esc(k.birim) + '</div>';
    } else {
      h += '<div class="hil-alt">' + BELIRTILMEMIS + '</div>';
    }
    return h + '</div>';
  }

  function notListesi(o) {
    if (!o || bos(o.not)) return [];
    return Array.isArray(o.not) ? o.not : [o.not];
  }

  function hilKutusu(t, alan) {
    var o = t[alan] || { durum: 'belirtilmemis' };
    var ad = HIL_AD[alan];
    var yasak = o.durum === 'yasak' || (alan === 'hemoliz' && t.hemolizYasak);
    var h = '<div class="hil-kutu' + (yasak ? ' yasak' : '') + '"><div class="hil-ad"><span>' + ad[0] + '</span><span class="hil-harf">' + ad[1] + '</span></div>';
    if (yasak) {
      h += '<div class="hil-deger yasak-yazi">' + ikon('yasak') + ad[2] + '</div>';
    } else if (o.durum === 'belirtilmemis' || o.durum == null) {
      h += '<div class="hil-alt">' + BELIRTILMEMIS + '</div>';
    } else if (o.durum === 'metin') {
      h += '<div class="hil-deger hil-metin">Sayısal limit verilmemiş</div>';
    } else if (o.konjuge || o.ankonjuge) {
      if (o.konjuge) h += limitSatiri(o.konjuge, ad[1], 'Konjuge bilirubin');
      if (o.ankonjuge) h += limitSatiri(o.ankonjuge, ad[1], 'Ankonjuge bilirubin');
    } else {
      h += limitSatiri(o, ad[1]);
    }
    if (o.madde) h += '<div class="hil-alt">Test edilen: ' + esc(o.madde) + '</div>';
    if (o.kapsam) h += '<div class="hil-alt">Geçerli numune: ' + esc(o.kapsam) + '</div>';
    if (o.etkiYonu) h += '<div class="hil-alt">Etki: ' + esc(o.etkiYonu) + '</div>';
    var notlar = notListesi(o);
    if (notlar.length) h += '<ul class="hil-notlar">' + notlar.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>';
    return h + '</div>';
  }

  function bolum(baslik, ic, sinif) {
    return '<section class="panel' + (sinif ? ' ' + sinif : '') + '"><h2 class="panel-baslik">' + baslik + '</h2>' + ic + '</section>';
  }

  function biotinKutusu(t) {
    if (t.cihaz !== 'e 801') return '';
    var b = t.biotin;
    var ic;
    if (!b || !b.limit) ic = '<p class="soluk">' + BELIRTILMEMIS + '</p>';
    else {
      ic = '<p class="biotin-limit">Biotin ≤ <b>' + sayi(b.limit.deger) + ' ' + esc(b.limit.birim) + '</b> düzeyine kadar anlamlı interferans yok.</p>';
      ic += '<p class="biotin-bekleme">' + (b.beklemeSuresi ? '<span class="soluk">Bekleme:</span> ' + esc(b.beklemeSuresi) : '<span class="soluk">Bekleme süresi method sheet\'te belirtilmemiş</span>') + '</p>';
    }
    return bolum(ikon('hap', 'baslik-ikon') + 'Biotin', ic);
  }

  function labNotlariKutusu(t) {
    var n = durum.labNotlari.filter(function (x) {
      return normal(x.kisaAd) === normal(t.kisaAd) && (!x.cihaz || x.cihaz === t.cihaz);
    });
    if (!n.length) return '';
    return '<section class="lab-notu"><h2 class="lab-notu-baslik">' + ikon('not', 'baslik-ikon') + 'Lab notu <span>Laboratuvarın kendi kuralı, Roche bilgisi değildir</span></h2>' + n.map(function (x) {
      return '<p>' + esc(x.not) + (x.tarih ? ' <small>' + esc(tarihYaz(x.tarih)) + '</small>' : '') + '</p>';
    }).join('') + '</section>';
  }

  function kaynakKutusu(t) {
    var k = t.kaynak || {};
    var satirlar = [];
    if (t.ornek) {
      satirlar = null;
    } else {
      satirlar.push(['Method sheet', esc(k.versiyon || '–')]);
      satirlar.push(['Tarih', esc(k.tarih || '–')]);
      if (k.dil) satirlar.push(['Dil', esc(k.dil)]);
      satirlar.push(['Sayfa', k.sayfa ? esc(/^\d+$/.test(String(k.sayfa)) ? 's. ' + k.sayfa : k.sayfa) : '–']);
      if (k.belgeNo) satirlar.push(['Belge no', '<span class="dosya">' + esc(k.belgeNo) + '</span>']);
      if (k.dosya) satirlar.push(['Dosya', '<span class="dosya">' + esc(k.dosya) + '</span>']);
    }
    var h = satirlar
      ? '<dl class="kaynak-liste">' + satirlar.map(function (s) { return '<dt>' + s[0] + '</dt><dd>' + s[1] + '</dd>'; }).join('') + '</dl>'
      : '<p class="kaynak-metin">Örnek veri; gerçek bir method sheet\'e dayanmıyor.</p>';
    if (t.elleDuzenleme) h += '<p class="kaynak-metin">Bu kaydın bir kısmı PDF düzeni nedeniyle elle aktarıldı: ' + esc(t.elleDuzenleme) + '</p>';
    h += t.dogrulandi
      ? '<p class="durum-etiket uygun">' + ikon('uygun') + 'Lab tarafından doğrulandı</p>'
      : '<p class="durum-etiket dogrulanmadi">' + ikon('uyari') + 'Lab tarafından henüz doğrulanmadı</p>';
    return bolum(ikon('belge', 'baslik-ikon') + 'Kaynak', h);
  }

  var ORJ_AD = { grup: "Grup", stabilite: 'Stabilite', hemoliz: 'Hemoliz', lipemi: 'Lipemi', ikter: 'İkter', biotin: 'Biotin', diger: 'Diğer' };
  function orijinalMetin(t) {
    var o = t.orijinalMetin || {};
    var bloklar = Object.keys(o).filter(function (k) { return !bos(o[k]); });
    if (!bloklar.length) return '';
    var dil = (t.kaynak && t.kaynak.dil) || 'İngilizce';
    var lang = dil === 'Türkçe' ? 'tr' : 'en';
    return '<details class="orijinal"><summary>' + ikon('sag', 'acilir-ikon') + 'Orijinal metni göster <span>Method sheet\'teki cümleler, aynen (' + esc(dil) + ')</span></summary>' + bloklar.map(function (k) {
      var v = Array.isArray(o[k]) ? o[k].join(k === 'stabilite' ? '\n' : '\n\n') : o[k];
      return '<div class="orijinal-blok" lang="' + lang + '"><b>' + esc(ORJ_AD[k] || k) + '</b><p>' + esc(v) + '</p></div>';
    }).join('') + '</details>';
  }

  function kontrolFormu(t) {
    return '<section class="panel kontrol-panel"><h2 class="panel-baslik">Bu numune kabul edilir mi?</h2>' +
      '<p class="panel-aciklama">Cihazın verdiği serum index değerlerini girin.</p>' +
      '<form class="kontrol" data-kontrol="' + esc(t.id) + '" autocomplete="off" onsubmit="return false">' +
      '<div class="kontrol-girdiler">' +
      ['H', 'L', 'I'].map(function (h) {
        return '<label><span>' + h + ' index</span><input name="' + h + '" inputmode="decimal" enterkeyhint="done" placeholder="–" aria-label="' + h + ' index değeri"></label>';
      }).join('') +
      '</div><div class="sonuclar" aria-live="polite"></div>' +
      '<p class="nihai">' + ikon('bilgi') + 'Bu kontrol yalnızca yardımcıdır. Nihai karar laboratuvar sorumlusunundur.</p></form></section>';
  }

  function acnYaz(t) {
    var d = t.acnDetay || [];
    if (d.length > 1) {
      return '<ul class="acn-liste">' + d.map(function (a) {
        return '<li><b>' + esc(a.acn) + '</b> ' + esc(a.ad) + (a.aciklama ? ' <span class="soluk">' + esc(a.aciklama) + '</span>' : '') + '</li>';
      }).join('') + '</ul>';
    }
    return t.acn ? esc(t.acn) : '<span class="soluk">–</span>';
  }

  function kartGoster(t) {
    var tipler = t.numuneTipleri || [];
    var h = '<div class="sayfa detay ' + cihazSinif(t.cihaz) + '">';
    h += '<div class="detay-arac"><button type="button" class="metin-btn" data-geri>' + ikon('geri') + 'Test listesi</button>' +
      '<div class="detay-arac-sag">' + yildizBtn(t) + '<button type="button" class="metin-btn" data-yazdir>' + ikon('yazici') + 'Yazdır</button></div></div>';
    h += '<header class="detay-baslik"><div class="detay-ad"><h1>' + esc(t.kisaAd) + '</h1>' + rozet(t.cihaz) + '</div>' +
      '<p class="detay-tam">' + esc(t.tamAd) + '</p>' +
      '<dl class="detay-bilgi"><div><dt>Numune</dt><dd>' + esc(bos(tipler) ? BELIRTILMEMIS : tipler.join(', ')) + '</dd></div>' +
      '<div><dt>ACN</dt><dd>' + acnYaz(t) + '</dd></div>' +
      '<div><dt>Cihaz</dt><dd>cobas ' + esc(t.cihaz) + '</dd></div>' +
      '<div><dt>Grup</dt><dd>' + (testGrubu(t) ? esc(testGrubu(t)) : '<span class="soluk">Belirtilmemiş</span>') + '</dd></div></dl></header>';
    if (t.hemolizYasak) h += '<div class="yasak-bant" role="alert">' + ikon('yasak') + '<div><b>Hemolizli numune kullanılmamalı</b><span>Method sheet bu test için hemolizli numuneyi kabul etmiyor.</span></div></div>';
    h += '<div class="detay-izgara"><div class="detay-ana">';
    h += labNotlariKutusu(t);
    h += bolum('Stabilite', stabiliteTablosu(t), 'panel-stab');
    h += bolum('Hemoliz · Lipemi · İkter', '<div class="hil">' + hilKutusu(t, 'hemoliz') + hilKutusu(t, 'lipemi') + hilKutusu(t, 'ikter') + '</div>', 'panel-hil');
    h += biotinKutusu(t);
    if (!bos(t.digerNotlar)) {
      h += bolum('Diğer numune notları', '<ul class="not-liste">' + t.digerNotlar.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>');
    }
    h += orijinalMetin(t);
    h += '</div><aside class="detay-yan">' + kontrolFormu(t) + kaynakKutusu(t) + '</aside></div></div>';
    icerik.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------- kabul kontrolü
  // Kütle/hacim birimlerinin mg/dL karşılığı. µmol/L gibi molar birimler bilinçli olarak yok:
  // dönüşüm moleküle bağlı olduğu için karşılaştırma yapılmaz.
  var MG_DL = { 'mg/dl': 1, 'g/dl': 1000, 'g/l': 100, 'mg/l': 0.1, 'mg/ml': 100 };
  function birimCarpani(b) { return MG_DL[String(b || '').toLowerCase().replace(/\s/g, '')]; }

  function sayiOku(v) {
    v = String(v || '').trim().replace(',', '.');
    if (v === '' || !/^\d+(\.\d+)?$/.test(v)) return null;
    return parseFloat(v);
  }

  function indexKarsilastir(girilen, limit, harf) {
    return girilen <= limit
      ? { s: 'uygun', a: harf + ' index ' + sayi(girilen) + ' ≤ limit ' + sayi(limit) }
      : { s: 'asildi', a: harf + ' index ' + sayi(girilen) + ' > limit ' + sayi(limit) };
  }

  function degerlendir(t, alan, girilen) {
    var harf = HIL_AD[alan][1];
    var o = t[alan] || { durum: 'belirtilmemis' };
    var yasak = o.durum === 'yasak' || (alan === 'hemoliz' && t.hemolizYasak);
    if (yasak) {
      if (girilen > 0) return { s: 'asildi', a: 'Bu testte method sheet ' + HIL_AD[alan][0].toLowerCase() + 'li numuneyi kesin olarak kabul etmiyor. Index değeri ne olursa olsun ' + HIL_AD[alan][0].toLowerCase() + ' varsa numune kullanılmamalı.' };
      return { s: 'lab', a: harf + ' index 0. Bu testte ' + HIL_AD[alan][0].toLowerCase() + ' kesin yasak; numuneyi gözle de kontrol edin. Değerlendirmeyi lab yapmalı.' };
    }
    if (o.durum === 'belirtilmemis' || o.durum == null) {
      return { s: 'lab', a: 'Limit ' + BELIRTILMEMIS.toLowerCase().replace('method sheet', 'method sheet') + '. Değerlendirmeyi lab yapmalı.' };
    }
    if (o.durum === 'metin') {
      return { s: 'lab', a: 'Method sheet sayısal limit vermiyor: “' + notListesi(o).join(' ') + '” Değerlendirmeyi lab yapmalı.' };
    }
    if (o.konjuge || o.ankonjuge) {
      var lim = [o.konjuge, o.ankonjuge].filter(function (x) { return x && x.indexLimit != null; }).map(function (x) { return x.indexLimit; });
      if (!lim.length) return { s: 'lab', a: 'Index limiti verilmemiş. Değerlendirmeyi lab yapmalı.' };
      var en = Math.min.apply(null, lim), ust = Math.max.apply(null, lim);
      var acik = 'Konjuge limiti ' + (o.konjuge && o.konjuge.indexLimit != null ? sayi(o.konjuge.indexLimit) : '–') +
        ', ankonjuge limiti ' + (o.ankonjuge && o.ankonjuge.indexLimit != null ? sayi(o.ankonjuge.indexLimit) : '–') + '.';
      if (girilen <= en) return { s: 'uygun', a: harf + ' index ' + sayi(girilen) + ' iki limitin de altında. ' + acik };
      if (girilen > ust) return { s: 'asildi', a: harf + ' index ' + sayi(girilen) + ' iki limiti de aşıyor. ' + acik };
      return { s: 'lab', a: harf + ' index ' + sayi(girilen) + ' iki limitin arasında. ' + acik + ' Hangi bilirubinin baskın olduğuna göre değerlendirmeyi lab yapmalı.' };
    }
    if (o.indexLimit != null) {
      var sonuc = indexKarsilastir(girilen, o.indexLimit, harf);
      if (o.kapsam) sonuc.a += ' Limit ' + o.kapsam + ' için geçerli.';
      return sonuc;
    }
    if (o.konsantrasyonLimit) {
      var k = o.konsantrasyonLimit;
      var limitMetni = (k.madde ? k.madde + ' ' : '') + '≤ ' + sayi(k.deger) + ' ' + k.birim;
      var hedef = birimCarpani(k.birim), kaynak = birimCarpani(o.indexKarsiligi);
      if (!o.indexKarsiligi || !hedef || !kaynak) {
        return { s: 'lab', a: 'Limit: ' + limitMetni + '. Method sheet index ile konsantrasyon arasında dönüşüm vermiyor, bu yüzden karşılaştırma yapılmadı. Değerlendirmeyi lab yapmalı.' };
      }
      var esdeger = girilen * kaynak / hedef; // index → limit birimi
      var donusum = harf + ' index ' + sayi(girilen) + ' ≈ ' + (k.madde || '') + ' ' + sayi(girilen) + ' ' + o.indexKarsiligi +
        (o.indexKarsiligi.toLowerCase() !== k.birim.toLowerCase() ? ' = ' + sayi(esdeger) + ' ' + k.birim : '');
      var r = esdeger <= k.deger
        ? { s: 'uygun', a: 'Limit: ' + limitMetni + '.' }
        : { s: 'asildi', a: 'Limit: ' + limitMetni + '.' };
      r.d = donusum + ' (yaklaşık dönüşüm)';
      return r;
    }
    return { s: 'lab', a: 'Limit ' + BELIRTILMEMIS.toLowerCase() + '. Değerlendirmeyi lab yapmalı.' };
  }

  var DURUM_YAZI = { uygun: 'Uygun', asildi: 'Limit aşıldı', lab: 'Lab değerlendirmeli' };
  var DURUM_IKON = { uygun: 'uygun', asildi: 'asildi', lab: 'bilgi' };
  function kontrolGuncelle(form) {
    var t = bulId(form.getAttribute('data-kontrol'));
    if (!t) return;
    var cikti = '';
    [['H', 'hemoliz'], ['L', 'lipemi'], ['I', 'ikter']].forEach(function (p) {
      var ham = form.elements[p[0]].value;
      var g = sayiOku(ham);
      if (ham.trim() === '') return;
      if (g === null) { cikti += '<div class="sonuc"><div class="sonuc-ust"><span class="sonuc-ad">' + p[0] + ' index</span></div><div class="sonuc-aciklama">Geçerli bir sayı girin (örn. 25).</div></div>'; return; }
      var r = degerlendir(t, p[1], g);
      cikti += '<div class="sonuc ' + r.s + '"><div class="sonuc-ust"><span class="sonuc-ad">' + HIL_AD[p[1]][0] + ' (' + p[0] + ')</span>' +
        '<span class="durum-etiket ' + r.s + '">' + ikon(DURUM_IKON[r.s]) + DURUM_YAZI[r.s] + '</span></div>' +
        (r.d ? '<div class="donusum">' + esc(r.d) + '</div>' : '') +
        '<div class="sonuc-aciklama">' + esc(r.a) + '</div></div>';
    });
    form.querySelector('.sonuclar').innerHTML = cikti;
  }

  // ---------------------------------------------------------------- duvar tablosu
  function hilKisa(t, alan) {
    var o = t[alan] || {};
    var harf = HIL_AD[alan][1];
    if (o.durum === 'yasak' || (alan === 'hemoliz' && t.hemolizYasak)) return '<span class="yasak-hucre">YASAK</span>';
    if (o.konjuge || o.ankonjuge) {
      return [o.konjuge ? 'konj. ≤ ' + sayi(o.konjuge.indexLimit) : '', o.ankonjuge ? 'ankonj. ≤ ' + sayi(o.ankonjuge.indexLimit) : ''].filter(Boolean).join('<br>');
    }
    if (o.durum === 'metin') return 'metin*';
    if (o.indexLimit != null) return harf + ' ≤ ' + sayi(o.indexLimit);
    if (o.konsantrasyonLimit) return '≤ ' + sayi(o.konsantrasyonLimit.deger) + ' ' + esc(o.konsantrasyonLimit.birim);
    return '<span class="soluk">–</span>';
  }
  function duvarGoster() {
    var h = '<div class="sayfa duvar">';
    h += '<div class="detay-arac"><button type="button" class="metin-btn" data-geri>' + ikon('geri') + 'Test listesi</button>' +
      '<div class="detay-arac-sag"><button type="button" class="metin-btn birincil" data-yazdir>' + ikon('yazici') + 'Yazdır (A4)</button></div></div>';
    h += '<div class="liste-ust"><h1 class="liste-baslik">Numune stabilitesi ve HIL limitleri</h1><span class="liste-sayi">' + durum.testler.length +
      ' test · Son güncelleme: ' + esc(tarihYaz(durum.meta.sonGuncelleme)) + '</span></div>' +
      '<p class="tablo-not">“–” method sheet\'te belirtilmemiş demektir. Test adının yanındaki * lab tarafından henüz doğrulanmadı demektir. “metin*”: sayısal limit yok, açıklama sitede.' +
      (durum.meta.kaynakNotu ? ' Kaynak: ' + esc(durum.meta.kaynakNotu) : '') +
      (durum.meta.ornekVeri ? ' <b>ÖRNEK VERİ: değerler uydurmadır.</b>' : '') + '</p>';
    ['c 502', 'e 801'].forEach(function (c) {
      if (durum.cihaz && durum.cihaz !== c) return;
      var liste = sirala(durum.testler.filter(function (t) { return t.cihaz === c; }));
      if (!liste.length) return;
      h += '<section class="duvar-cihaz ' + cihazSinif(c) + '"><h2 class="duvar-cihaz-baslik">cobas ' + esc(c) + ' ' + rozet(c) + '</h2>' +
        '<div class="tablo-kap"><table class="veri-tablo duvar-tablo"><thead><tr>' +
        '<th>Test</th><th>Numune</th><th>Oda sıc.</th><th>2–8 °C</th><th>−20 °C</th><th>Diğer</th><th>H</th><th>L</th><th>I</th></tr></thead>';
      liste.forEach(function (t) {
        var tipler = tipListesi(t);
        if (!tipler.length) tipler = ['–'];
        h += '<tbody class="duvar-test">';
        tipler.forEach(function (tip, i) {
          function hucre(grup) {
            var x = (t.stabilite || []).filter(function (s) {
              return s.numuneTipi === tip && (grup === 'diger' ? GRUPLAR.every(function (g) { return g.k !== s.grup; }) : s.grup === grup);
            });
            if (!x.length) return '<td><span class="soluk">–</span></td>';
            var baslik = { buzdolabi: '2–8 °C', dondurucu: '−20 °C' }[grup];
            return '<td class="sayi">' + x.map(function (s) {
              var sicGoster = grup === 'diger' || (baslik && normal(s.sicaklik) !== normal(baslik));
              return esc(s.sure) + (sicGoster ? ' <small>(' + esc(s.sicaklik) + ')</small>' : '');
            }).join('<br>') + '</td>';
          }
          h += '<tr>';
          if (i === 0) {
            h += '<th rowspan="' + tipler.length + '" scope="rowgroup">' + esc(t.kisaAd) + (t.dogrulandi ? '' : ' <small>*</small>') + '</th>';
          }
          h += '<td>' + esc(tip) + '</td>' + hucre('oda') + hucre('buzdolabi') + hucre('dondurucu') + hucre('diger');
          if (i === 0) {
            ['hemoliz', 'lipemi', 'ikter'].forEach(function (a) { h += '<td class="sayi" rowspan="' + tipler.length + '">' + hilKisa(t, a) + '</td>'; });
          }
          h += '</tr>';
        });
        h += '</tbody>';
      });
      h += '</table></div></section>';
    });
    h += '</div>';
    icerik.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------- yönlendirme
  function bulId(id) {
    for (var i = 0; i < durum.testler.length; i++) if (durum.testler[i].id === id) return durum.testler[i];
    return null;
  }
  function yonlendir() {
    var h = decodeURIComponent(location.hash.replace(/^#/, ''));
    document.body.classList.remove('gorunum-detay', 'gorunum-duvar');
    if (h.indexOf('t/') === 0) {
      var t = bulId(h.slice(2));
      if (t) { document.body.classList.add('gorunum-detay'); kartGoster(t); return; }
    }
    if (h === 'duvar') { document.body.classList.add('gorunum-duvar'); duvarGoster(); return; }
    listeGoster();
  }
  function ac(id) { location.hash = 't/' + encodeURIComponent(id); }
  function listeyeDon() {
    if (location.hash) history.pushState(null, '', location.pathname + location.search);
    yonlendir();
  }

  // ---------------------------------------------------------------- olaylar
  $('.arama-ikon').innerHTML = ikon('ara');
  if (window.matchMedia && window.matchMedia('(max-width: 760px)').matches) arama.placeholder = 'Test ara: ALT, TSH, demir…';
  $('#arama-temizle').innerHTML = ikon('kapat');
  $('#duvar-btn').innerHTML = ikon('tablo');
  document.querySelectorAll('.bant-ikon').forEach(function (el, i) { el.innerHTML = ikon(i === 0 ? 'uyari' : 'cevrimdisi'); });

  var zamanlayici;
  arama.addEventListener('input', function () {
    durum.sorgu = arama.value;
    $('#arama-temizle').hidden = !arama.value;
    document.body.classList.toggle('arama-dolu', !!arama.value);
    clearTimeout(zamanlayici);
    zamanlayici = setTimeout(function () {
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      document.body.classList.remove('gorunum-detay', 'gorunum-duvar');
      listeGoster();
    }, 60);
  });
  arama.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      var ilk = icerik.querySelector('[data-ac]');
      if (ilk) { e.preventDefault(); arama.blur(); ac(ilk.getAttribute('data-ac')); }
    } else if (e.key === 'Escape') {
      aramayiTemizle();
    } else if (e.key === 'ArrowDown') {
      var b = icerik.querySelector('[data-ac]');
      if (b) { e.preventDefault(); b.focus(); }
    }
  });
  function aramayiTemizle() {
    arama.value = ''; durum.sorgu = ''; $('#arama-temizle').hidden = true;
    document.body.classList.remove('arama-dolu');
    listeyeDon(); arama.focus();
  }
  $('#arama-temizle').addEventListener('click', aramayiTemizle);

  // "/" tuşu aramaya odaklar (yazı alanındayken değil)
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    var a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return;
    e.preventDefault();
    arama.focus();
    arama.select();
  });

  document.querySelectorAll('.segment-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      durum.cihaz = b.getAttribute('data-cihaz');
      document.querySelectorAll('.segment-btn').forEach(function (x) { x.setAttribute('aria-checked', String(x === b)); });
      if (location.hash.indexOf('#t/') === 0) listeyeDon(); else yonlendir();
    });
  });

  icerik.addEventListener('click', function (e) {
    var el = e.target.closest('button');
    if (el) {
      if (el.hasAttribute('data-favori')) {
        var id = el.getAttribute('data-favori');
        favoriDegistir(id);
        if (location.hash.indexOf('#t/') === 0) {
          var f = favoriMi(id);
          el.setAttribute('aria-pressed', f);
          el.setAttribute('aria-label', f ? 'Favorilerden çıkar' : 'Favorilere ekle');
          el.setAttribute('title', f ? 'Favorilerden çıkar' : 'Favorilere ekle');
        } else listeGoster();
      } else if (el.hasAttribute('data-sirala')) {
        var k = el.getAttribute('data-sirala');
        var s = durum.siralama;
        if (s.k !== k) { s.k = k; s.yon = 1; } else if (s.yon === 1) { s.yon = -1; } else { s.k = ''; s.yon = 1; }
        listeGoster();
        var yeni = icerik.querySelector('[data-sirala="' + k + '"]');
        if (yeni) yeni.focus();
      } else if (el.hasAttribute('data-geri')) {
        listeyeDon();
      } else if (el.hasAttribute('data-yazdir')) {
        window.print();
      }
      return;
    }
    if (e.target.closest('a[data-ac]')) return; // bağlantı kendi işini yapar
    var tr = e.target.closest('tr[data-satir]');
    if (tr) {
      var secim = window.getSelection && String(window.getSelection());
      if (!secim) ac(tr.getAttribute('data-satir'));
    }
  });
  icerik.addEventListener('keydown', function (e) {
    if (!e.target.matches || !e.target.matches('[data-ac]')) return;
    var tumu = Array.prototype.slice.call(icerik.querySelectorAll('[data-ac]'));
    var i = tumu.indexOf(e.target);
    if (e.key === 'ArrowDown' && tumu[i + 1]) { e.preventDefault(); tumu[i + 1].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (tumu[i - 1] || arama).focus(); }
  });
  icerik.addEventListener('change', function (e) {
    if (e.target.id === 'grup-sec') {
      durum.grup = e.target.value;
      listeGoster();
      var sec = $('#grup-sec'); if (sec) sec.focus();
    }
  });
  icerik.addEventListener('input', function (e) {
    var form = e.target.closest('form[data-kontrol]');
    if (form) kontrolGuncelle(form);
  });

  $('#ana-link').addEventListener('click', function (e) { e.preventDefault(); aramayiTemizle(); });
  $('#duvar-btn').addEventListener('click', function () { location.hash = 'duvar'; });
  window.addEventListener('hashchange', yonlendir);
  window.addEventListener('popstate', yonlendir);

  // Yazdırırken orijinal metinler açık olsun
  var acilanlar = [];
  window.addEventListener('beforeprint', function () {
    acilanlar = Array.prototype.slice.call(document.querySelectorAll('details.orijinal:not([open])'));
    acilanlar.forEach(function (d) { d.open = true; });
  });
  window.addEventListener('afterprint', function () { acilanlar.forEach(function (d) { d.open = false; }); acilanlar = []; });

  // Tema
  var temaBtn = $('#tema-btn');
  function temaEtiketi() {
    var koyu = document.documentElement.dataset.tema === 'koyu';
    temaBtn.setAttribute('aria-label', koyu ? 'Açık temaya geç' : 'Koyu temaya geç');
    temaBtn.setAttribute('title', koyu ? 'Açık tema' : 'Koyu tema');
    temaBtn.innerHTML = ikon(koyu ? 'gunes' : 'ay');
  }
  temaBtn.addEventListener('click', function () {
    var koyu = document.documentElement.dataset.tema !== 'koyu';
    if (koyu) document.documentElement.dataset.tema = 'koyu'; else delete document.documentElement.dataset.tema;
    try { localStorage.setItem('nr-tema', koyu ? 'koyu' : 'acik'); } catch (e) { /* yok say */ }
    temaEtiketi();
  });
  temaEtiketi();

  // Sabit başlık yüksekliği: tablo başlığı ve yan panel bunun altında yapışır
  var ustBar = $('.ust');
  function ustYukseklik() { document.documentElement.style.setProperty('--ust-yukseklik', ustBar.offsetHeight + 'px'); }
  window.addEventListener('resize', ustYukseklik);
  ustYukseklik();

  // Çevrimdışı bandı
  function agDurumu() { $('#cevrimdisi-bant').hidden = navigator.onLine !== false; }
  window.addEventListener('online', agDurumu);
  window.addEventListener('offline', agDurumu);
  agDurumu();

  // ---------------------------------------------------------------- veri yükleme
  function getir(yol, yedek) {
    return fetch(yol).then(function (r) {
      if (!r.ok) throw new Error(yol + ' ' + r.status);
      return r.json();
    }).catch(function (e) {
      if (yedek !== undefined) { console.warn(e); return yedek; }
      throw e;
    });
  }

  Promise.all([
    getir('data/testler.json'),
    getir('data/lab-notlari.json', { notlar: [] }),
    getir('data/es-anlamlilar.json', { gruplar: [] }),
    getir('data/test-gruplari.json', { gruplar: {} })
  ]).then(function (s) {
    durum.grupHaritasi = (s[3] && s[3].gruplar) || {};
    durum.meta = s[0].meta || {};
    durum.testler = (s[0].testler || []).filter(function (t) { return t && t.id && t.kisaAd; });
    durum.labNotlari = s[1].notlar || [];
    durum.gruplar = s[2].gruplar || [];
    dizinOlustur();
    $('#son-guncelleme').textContent = tarihYaz(durum.meta.sonGuncelleme);
    $('#test-sayisi').textContent = durum.testler.length;
    $('#ornek-bant').hidden = !(durum.meta.ornekVeri || durum.testler.some(function (t) { return t.ornek; }));
    yonlendir();
  }).catch(function (e) {
    console.error(e);
    icerik.innerHTML = '<div class="sayfa"><div class="bos"><strong>Veri yüklenemedi</strong><span>Sayfayı yenileyin. Sorun sürerse internet bağlantısını kontrol edin.</span></div></div>';
  });

  if ('serviceWorker' in navigator) {
    // Yeni sürüm devreye girince sayfayı bir kez yenile (eski dosyalar ekranda kalmasın)
    var oncekiKontrol = navigator.serviceWorker.controller;
    var yenilendi = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!oncekiKontrol || yenilendi) return;
      yenilendi = true;
      location.reload();
    });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (k) { k.update(); })
        .catch(function (e) { console.warn('Service worker kaydedilemedi', e); });
    });
  }
})();
