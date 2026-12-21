/* Test Rehberi – saf JavaScript, kütüphane yok. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- durum
  var durum = {
    testler: [],
    meta: {},
    labNotlari: [],
    esAnlamlilar: {},
    favoriler: favorileriOku(),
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
    // Ondalık ayırıcı virgül, binlik ayırıcı yok: 1500, 1,5, 0,621
    return String(Math.round(n * 10000) / 10000).replace('.', ',');
  }
  // Sitede gösterilen metinler: ondalık nokta → virgül (2.5 ay → 2,5 ay), PDF'ten bozuk gelen "NH -heparin" → "NH4-heparin".
  // Orijinal PDF metni (orijinalMetin) bu işlemden geçmez.
  function yaz(s) {
    if (s == null) return '';
    return String(s).replace(/(\d)\.(\d)/g, '$1,$2').replace(/\bNH -heparin/g, 'NH4-heparin');
  }
  function ey(s) { return esc(yaz(s)); }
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
  // Her test için aranabilir terimler: kısa ad, eş anlamlılar (Türkçe adlar), cihazdaki test adları, tam ad.
  // Tür: 'ad' (kısa ad / eş anlamlı / cihazdaki ad) ya da 'tam' (tam ad). Kodlar (ACN, test numarası) aranmaz.
  // Testin diğer adları (data/es-anlamlilar.json, anahtar kısa ad). Kısa ad ve tam adla aynı olanlar atlanır.
  function digerAdlar(t) {
    var liste = durum.esAnlamlilar[t.kisaAd] || [];
    var kucuk = function (x) { return String(x || '').toLocaleLowerCase('tr-TR').trim(); };
    var gorulen = [kucuk(t.kisaAd), kucuk(t.tamAd)];
    return liste.filter(function (a) {
      var n = kucuk(a);
      if (!n || gorulen.indexOf(n) !== -1) return false;
      gorulen.push(n);
      return true;
    });
  }

  // Ziyaret istatistiği olayı (Umami). Umami yüklenmemiş ya da engellenmişse sessizce geçer.
  // Yalnızca olay adı ve test kısa adı gönderilir; arama metni, index değerleri gönderilmez.
  function olay(ad, veri) {
    try { if (window.umami && typeof window.umami.track === 'function') window.umami.track(ad, veri); } catch (e) { /* yok say */ }
  }

  function dizinOlustur() {
    durum.testler.forEach(function (t) {
      var terimler = [];
      function ekle(s, tur) {
        var n = normal(s);
        if (n && !terimler.some(function (x) { return x.n === n; })) terimler.push({ n: n, b: bitisik(n), k: n.split(' '), tur: tur });
      }
      ekle(t.kisaAd, 'ad');
      (t.acnDetay || []).forEach(function (a) { if (a.ad && !/^\d+$/.test(a.ad)) ekle(a.ad, 'ad'); });
      digerAdlar(t).forEach(function (a) { ekle(a, 'ad'); });
      ekle(t.tamAd, 'tam');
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

  // Puanlar: 100 tam eşleşme, 90 ad başı, 80 kelime başı, 60 ad içinde geçiyor, 30 yakın yazım (harf hatası).
  // Harf hatası toleransı yalnızca 4+ harfli sorgularda ve tam kelimelerle (1 harf; 8+ harfte 2 harf).
  function terimPuani(q, terim) {
    var qb = bitisik(q);
    var kelimeler = q.split(' ');
    var ad = terim.tur === 'ad';
    if (terim.b === qb) return ad ? 100 : 85;
    if (terim.b.indexOf(qb) === 0) return ad ? 90 : 75;
    var hepsi = kelimeler.every(function (w) { return terim.k.some(function (k) { return k.indexOf(w) === 0; }); });
    if (hepsi) return ad ? 80 : 70;
    if (ad && qb.length >= 4 && terim.b.indexOf(qb) !== -1) return 60;
    if (qb.length >= 4 && !/\d/.test(qb)) {
      var tolerans = qb.length >= 8 ? 2 : 1;
      // Adın tamamına yakınsa (kreatnin → kreatinin) bir kelimesine yakın olmaktan (kreatin kinaz) önce gelir
      // Harf hatası toleransı yalnızca ilk harf tutuyorsa (digoksin ≠ tiroksin)
      if (ad && terim.b.charAt(0) === qb.charAt(0) && mesafe(qb, terim.b) <= tolerans) return 35;
      for (var i = 0; i < terim.k.length; i++) {
        if (terim.k[i].length >= 4 && terim.k[i].charAt(0) === qb.charAt(0) && mesafe(qb, terim.k[i]) <= tolerans) return 30;
      }
    }
    return 0;
  }
  function testPuani(t, sorgu) {
    var q = normal(sorgu);
    if (!q) return 0;
    var enIyi = 0;
    t._terimler.forEach(function (terim) { enIyi = Math.max(enIyi, terimPuani(q, terim)); });
    return enIyi;
  }
  function ara(sorgu, sinir) {
    var sonuc = durum.testler
      .map(function (t) { return { t: t, p: testPuani(t, sorgu) }; })
      .filter(function (x) { return x.p > 0; })
      .sort(function (a, b) { return b.p - a.p || a.t.kisaAd.localeCompare(b.t.kisaAd, 'tr'); });
    // Gerçek bir eşleşme varsa, harf hatası toleransıyla gelen sonuçları gösterme
    // Ad başında ya da kelime başında eşleşme varsa, adın ortasında geçen eşleşmeleri (alkol → total kolesterol) gösterme
    if (sonuc.length && sonuc[0].p >= 70) sonuc = sonuc.filter(function (x) { return x.p >= 70; });
    else if (sonuc.length && sonuc[0].p > 35) sonuc = sonuc.filter(function (x) { return x.p > 35; });
    else if (sonuc.length && sonuc[0].p > 30) sonuc = sonuc.filter(function (x) { return x.p > 30; });
    return sonuc.slice(0, sinir || 8).map(function (x) { return x.t; });
  }

  // Test grubu: önce method sheet'ten çıkarılan (t.grup), yoksa labın data/test-gruplari.json dosyası
  function testGrubu(t) {
    if (t.grup) return t.grup;
    var h = durum.grupHaritasi;
    return h[t.kisaAd + '|' + t.cihaz] || h[t.kisaAd] || '';
  }
  function sirala(liste) {
    return liste.slice().sort(function (a, b) {
      return a.kisaAd.localeCompare(b.kisaAd, 'tr') || a.cihaz.localeCompare(b.cihaz);
    });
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
  // Konsantrasyon limitinin işareti: method sheet'te "<" yazıyorsa "<", yoksa "≤"
  function isaret(k) { return k && k.isaret === '<' ? '<' : '≤'; }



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
    function hucreYaz(s, c) {
      var alt = [];
      if (c.k.indexOf('diger:') !== 0 && s.sicaklik && normal(s.sicaklik) !== normal(c.ad)) alt.push(s.sicaklik);
      if (s.kosul) alt.push(s.kosul);
      return '<span class="sure">' + ey(s.sure || 'Belirtilmemiş') + '</span>' +
        (alt.length ? '<span class="kosul">' + ey(alt.join(' · ')) + '</span>' : '');
    }
    var h = '<div class="tablo-kap stab-tablo-kap"><table class="veri-tablo stab"><thead><tr><th scope="col">Numune</th>';
    sutunlar.forEach(function (c) { h += '<th scope="col">' + esc(c.ad) + '</th>'; });
    h += '</tr></thead><tbody>';
    tipler.forEach(function (tip) {
      h += '<tr><th scope="row">' + ey(tip) + '</th>';
      sutunlar.forEach(function (c) {
        var hucre = st.filter(function (s) { return s.numuneTipi === tip && anahtarBul(s) === c.k; });
        if (!hucre.length) { h += '<td><span class="soluk">Belirtilmemiş</span></td>'; return; }
        h += '<td>' + hucre.map(function (s) { return hucreYaz(s, c); }).join('') + '</td>';
      });
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    // Dar ekran: her numune tipi alt alta bir blok
    h += '<div class="stab-bloklar">' + tipler.map(function (tip) {
      var dolu = sutunlar.filter(function (c) { return st.some(function (s) { return s.numuneTipi === tip && anahtarBul(s) === c.k; }); });
      return '<div class="stab-blok"><div class="stab-blok-ad">' + ey(tip) + '</div><dl>' + dolu.map(function (c) {
        var hucre = st.filter(function (s) { return s.numuneTipi === tip && anahtarBul(s) === c.k; });
        return '<div class="stab-blok-satir"><dt>' + esc(c.ad) + '</dt><dd>' + hucre.map(function (s) { return hucreYaz(s, c); }).join('') + '</dd></div>';
      }).join('') + '</dl></div>';
    }).join('') + '</div>';
    h += '<p class="stab-not">Yalnızca method sheet\'te geçen sıcaklıklar gösterilir; olmayanlar belirtilmemiştir. Sütundan farklı aralık küçük yazıyla verilmiştir.</p>';
    return h;
  }

  var HIL_AD = { hemoliz: ['Hemoliz', 'H', 'Hemolizli numune kullanılmaz'], lipemi: ['Lipemi', 'L', 'Lipemik numune kullanılmaz'], ikter: ['İkter', 'I', 'İkterik numune kullanılmaz'] };

  // Hemoliz uyarısının türü:
  //  'yasak' : method sheet hemolizli numuneyi tamamen reddediyor (sayısal limit yok). Kırmızı.
  //  'gozle' : bir Hb limiti var, ayrıca gözle görülür hemolizi olan numunenin çalışılmaması isteniyor. Amber.
  function hemolizTuru(t) {
    var o = t.hemoliz || {};
    if (o.durum === 'yasak') return 'yasak';
    if (!t.hemolizYasak) return '';
    return (o.indexLimit != null || o.konsantrasyonLimit) ? 'gozle' : 'yasak';
  }
  function alanYasakMi(t, alan) {
    return alan === 'hemoliz' ? hemolizTuru(t) === 'yasak' : (t[alan] || {}).durum === 'yasak';
  }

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
      h += '<div class="hil-deger">' + (k.madde ? esc(k.madde) + ' ' : '') + isaret(k) + ' <b>' + kDeger(k) + '</b> ' + esc(kBirim(k)) + '</div>';
      if (k.diger) h += '<div class="hil-alt">' + isaret(k) + ' ' + ey(k.diger) + '</div>';
    } else {
      h += '<div class="hil-alt">' + BELIRTILMEMIS + '</div>';
    }
    return h + '</div>';
  }

  // Konsantrasyon limiti, method sheet'teki yazılışıyla (1.00 → 1,00)
  function kDeger(k) {
    if (hbGdL(k)) return sayi(Math.round(k.deger * 1000));
    return k.degerMetni != null ? esc(yaz(String(k.degerMetni))) : sayi(k.deger);
  }
  // Hemoglobin limitleri her yerde mg/dL gösterilir (1 g/dL = 1000 mg/dL); orijinal metne dokunulmaz
  function hbGdL(k) { return !!k && /^g\/dl$/i.test(k.birim || '') && /^(hb|hemoglobin)/i.test(k.madde || ''); }
  function kBirim(k) { return hbGdL(k) ? 'mg/dL' : k.birim; }

  function notListesi(o) {
    if (!o || bos(o.not)) return [];
    return Array.isArray(o.not) ? o.not : [o.not];
  }

  function hilKutusu(t, alan) {
    var o = t[alan] || { durum: 'belirtilmemis' };
    var ad = HIL_AD[alan];
    var yasak = alanYasakMi(t, alan);
    var gozle = alan === 'hemoliz' && hemolizTuru(t) === 'gozle';
    var h = '<div class="hil-kutu' + (yasak ? ' yasak' : gozle ? ' gozle' : '') + '"><div class="hil-ad"><span>' + ad[0] + '</span><span class="hil-harf">' + ad[1] + '</span></div>';
    if (yasak) {
      h += '<div class="hil-deger yasak-yazi">' + ikon('yasak') + ad[2] + '</div>';
      if (o.indexLimit != null || o.konsantrasyonLimit) h += limitSatiri(o, ad[1]);
    } else if (gozle) {
      h += '<div class="gozle-yazi">' + ikon('uyari') + 'Gözle görülür hemolizde çalışılmaz</div>' + limitSatiri(o, ad[1]);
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
    if (o.madde) h += '<div class="hil-alt">Test edilen: ' + ey(o.madde) + '</div>';
    if (o.kapsam) h += '<div class="hil-alt">Geçerli numune: ' + ey(o.kapsam) + '</div>';
    if (o.etkiYonu) h += '<div class="hil-alt">Etki: ' + ey(o.etkiYonu) + '</div>';
    var notlar = notListesi(o);
    if (notlar.length) h += '<ul class="hil-notlar">' + notlar.map(function (n) { return '<li>' + ey(n) + '</li>'; }).join('') + '</ul>';
    return h + '</div>';
  }

  function bolum(baslik, ic, sinif) {
    return '<section class="panel' + (sinif ? ' ' + sinif : '') + '"><h2 class="panel-baslik">' + baslik + '</h2>' + ic + '</section>';
  }

  function biotinKutusu(t) {
    if (!t.biotin && !/^e/.test(t.cihaz || '')) return '';
    var b = t.biotin;
    var ic;
    if (!b || !b.limit) ic = '<p class="soluk">' + BELIRTILMEMIS + '</p>';
    else {
      ic = '<p class="biotin-limit">Biotin ' + isaret(b.limit) + ' <b>' + sayi(b.limit.deger) + ' ' + esc(b.limit.birim) + '</b> düzeyine kadar anlamlı interferans yok.</p>';
      ic += '<p class="biotin-bekleme">' + (b.beklemeSuresi ? '<span class="soluk">Bekleme:</span> ' + ey(b.beklemeSuresi) : '<span class="soluk">Bekleme süresi method sheet\'te belirtilmemiş</span>') + '</p>';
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
    satirlar.push(['Method sheet', esc(k.versiyon || '–')]);
    satirlar.push(['Tarih', esc(k.tarih || '–')]);
    if (k.dil) satirlar.push(['Dil', esc(k.dil)]);
    satirlar.push(['Sayfa', k.sayfa ? esc(/^\d+$/.test(String(k.sayfa)) ? 's. ' + k.sayfa : k.sayfa) : '–']);
    if (k.belgeNo) satirlar.push(['Belge no', '<span class="dosya">' + esc(k.belgeNo) + '</span>']);
    var h = '<dl class="kaynak-liste">' + satirlar.map(function (s) { return '<dt>' + s[0] + '</dt><dd>' + s[1] + '</dd>'; }).join('') + '</dl>';
    var cihazlar = k.belgedekiCihazlar || (t.cihaz ? 'cobas ' + t.cihaz : '');
    if (cihazlar) h += '<p class="kaynak-kucuk">Method sheet şu cihazlar için yazılmış: ' + esc(cihazlar) + '</p>';
    if (t.elleDuzenleme) h += '<p class="kaynak-metin">Bu kaydın bir kısmı PDF düzeni nedeniyle elle aktarıldı: ' + esc(t.elleDuzenleme) + '</p>';
    h += t.dogrulandi
      ? '<p class="durum-etiket uygun">' + ikon('uygun') + 'Lab tarafından doğrulandı</p>'
      : '<p class="durum-etiket dogrulanmadi">' + ikon('uyari') + 'Lab tarafından henüz doğrulanmadı</p>';
    return bolum(ikon('belge', 'baslik-ikon') + 'Kaynak', h);
  }

  var ORJ_AD = { grup: 'Grup', stabilite: 'Stabilite', hemoliz: 'Hemoliz', lipemi: 'Lipemi', ikter: 'İkter', biotin: 'Biotin', diger: 'Diğer' };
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

  // Son bakılan testler (tarayıcıda, en fazla 5)
  function sonBakilanlar() {
    try { var v = JSON.parse(localStorage.getItem('nr-son') || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function sonBakilanaEkle(id) {
    var l = sonBakilanlar().filter(function (x) { return x !== id; });
    l.unshift(id);
    try { localStorage.setItem('nr-son', JSON.stringify(l.slice(0, 5))); } catch (e) { /* gizli mod vb. */ }
  }

  var DIGER_AD_ILK = 5;
  function digerAdlarSatiri(t) {
    var adlar = digerAdlar(t);
    if (!adlar.length) return '';
    var ilk = adlar.slice(0, DIGER_AD_ILK), kalan = adlar.slice(DIGER_AD_ILK);
    return '<p class="diger-adlar"><span class="diger-adlar-etiket">Diğer adları:</span> ' + ilk.map(esc).join(' · ') +
      (kalan.length ? '<span class="diger-adlar-kalan" hidden> · ' + kalan.map(esc).join(' · ') + '</span> ' +
        '<button type="button" class="baglanti-btn" data-tum-adlar aria-expanded="false">tümünü göster (+' + kalan.length + ')</button>' : '') +
      '</p>';
  }

  function kartGoster(t) {
    var tipler = t.numuneTipleri || [];
    var grup = testGrubu(t);
    sonBakilanaEkle(t.id);
    olay('test-acildi', { test: t.kisaAd });
    var h = '<div class="sayfa detay">';
    h += '<div class="detay-arac"><button type="button" class="metin-btn" data-geri>' + ikon('geri') + 'Ana sayfa</button>' +
      '<div class="detay-arac-sag">' + yildizBtn(t) + '<button type="button" class="metin-btn" data-yazdir>' + ikon('yazici') + 'Yazdır</button></div></div>';
    h += '<header class="detay-baslik"><div class="detay-ad"><h1>' + esc(t.kisaAd) + '</h1></div>' +
      '<p class="detay-tam">' + esc(t.tamAd) + '</p>' + digerAdlarSatiri(t) +
      '<dl class="detay-bilgi"><div><dt>Numune</dt><dd>' + (bos(tipler) ? BELIRTILMEMIS : ey(tipler.join(', '))) + '</dd></div>' +
      (grup ? '<div><dt>Grup</dt><dd>' + esc(grup) + '</dd></div>' : '') + '</dl></header>';
    if (hemolizTuru(t) === 'yasak') {
      h += '<div class="yasak-bant" role="alert">' + ikon('yasak') + '<div><b>Hemolizli numune kullanılmaz</b><span>Method sheet bu test için hemolizli numuneyi kabul etmiyor. Açıklama aşağıda.</span></div></div>';
    }
    h += '<div class="detay-izgara"><div class="detay-ana">';
    h += labNotlariKutusu(t);
    h += bolum('Stabilite', stabiliteTablosu(t), 'panel-stab');
    h += bolum('Hemoliz · Lipemi · İkter', '<div class="hil">' + hilKutusu(t, 'hemoliz') + hilKutusu(t, 'lipemi') + hilKutusu(t, 'ikter') + '</div>', 'panel-hil');
    h += biotinKutusu(t);
    if (!bos(t.digerNotlar)) {
      h += bolum('Diğer numune notları', '<ul class="not-liste">' + t.digerNotlar.map(function (n) { return '<li>' + ey(n) + '</li>'; }).join('') + '</ul>');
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
    if (alanYasakMi(t, alan)) {
      if (girilen > 0) return { s: 'asildi', a: 'Method sheet bu testte ' + HIL_AD[alan][0].toLowerCase() + 'li numuneyi kabul etmiyor. Index değeri ne olursa olsun ' + HIL_AD[alan][0].toLowerCase() + ' varsa numune kullanılmaz.' };
      return { s: 'lab', a: harf + ' index 0. Bu testte ' + HIL_AD[alan][0].toLowerCase() + 'li numune kullanılmaz; numuneyi gözle de kontrol edin. Değerlendirmeyi lab yapmalı.' };
    }
    if (alan === 'hemoliz' && hemolizTuru(t) === 'gozle') {
      var r0 = degerlendirLimit(t, alan, girilen, o, harf);
      r0.a = 'Gözle görülür hemoliz varsa numune çalışılmaz. ' + r0.a;
      if (r0.s === 'uygun') r0.s = 'lab';
      return r0;
    }
    return degerlendirLimit(t, alan, girilen, o, harf);
  }

  function degerlendirLimit(t, alan, girilen, o, harf) {
    if (o.durum === 'belirtilmemis' || o.durum == null) {
      return { s: 'lab', a: 'Limit method sheet\'te belirtilmemiş. Değerlendirmeyi lab yapmalı.' };
    }
    if (o.durum === 'metin') {
      return { s: 'lab', a: 'Method sheet sayısal limit vermiyor: “' + yaz(notListesi(o).join(' ')) + '” Değerlendirmeyi lab yapmalı.' };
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
      if (o.kapsam) sonuc.a += ' Limit ' + yaz(o.kapsam) + ' için geçerli.';
      return sonuc;
    }
    if (o.konsantrasyonLimit) {
      var k = o.konsantrasyonLimit;
      var limitMetni = (k.madde ? k.madde + ' ' : '') + isaret(k) + ' ' + kDeger(k) + ' ' + kBirim(k);
      var hedef = birimCarpani(k.birim), kaynak = birimCarpani(o.indexKarsiligi);
      if (!o.indexKarsiligi || !hedef || !kaynak) {
        return { s: 'lab', a: 'Limit: ' + limitMetni + '. Method sheet index ile konsantrasyon arasında dönüşüm vermiyor, bu yüzden karşılaştırma yapılmadı. Değerlendirmeyi lab yapmalı.' };
      }
      var esdeger = girilen * kaynak / hedef; // index → limit birimi
      var donusum = harf + ' index ' + sayi(girilen) + ' ≈ ' + (k.madde || '') + ' ' + sayi(girilen) + ' ' + o.indexKarsiligi +
        (o.indexKarsiligi.toLowerCase() !== k.birim.toLowerCase() ? ' = ' + sayi(esdeger) + ' ' + k.birim : '');
      var r = (isaret(k) === '<' ? esdeger < k.deger : esdeger <= k.deger)
        ? { s: 'uygun', a: 'Limit: ' + limitMetni + '.' }
        : { s: 'asildi', a: 'Limit: ' + limitMetni + '.' };
      r.d = donusum + ' (yaklaşık dönüşüm)';
      return r;
    }
    return { s: 'lab', a: 'Limit method sheet\'te belirtilmemiş. Değerlendirmeyi lab yapmalı.' };
  }

  var DURUM_YAZI = { uygun: 'Uygun', asildi: 'Limit aşıldı', lab: 'Lab değerlendirmeli' };
  var DURUM_IKON = { uygun: 'uygun', asildi: 'asildi', lab: 'bilgi' };
  function kontrolGuncelle(form) {
    if (!form.hasAttribute('data-sayildi') && Array.prototype.some.call(form.querySelectorAll('input'), function (i) { return i.value.trim() !== ''; })) {
      form.setAttribute('data-sayildi', '');
      olay('kabul-kontrolu-kullanildi');
    }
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
    if (alanYasakMi(t, alan)) return '<span class="yasak-hucre">KULLANILMAZ</span>';
    if (alan === 'hemoliz' && hemolizTuru(t) === 'gozle') {
      var kk = o.konsantrasyonLimit;
      return '<span class="gozle-hucre">Görünür hemolizde çalışılmaz</span>' + (kk ? '<br>' + isaret(kk) + ' ' + kDeger(kk) + ' ' + esc(kBirim(kk)) : o.indexLimit != null ? '<br>' + harf + ' ≤ ' + sayi(o.indexLimit) : '');
    }
    if (o.konjuge || o.ankonjuge) {
      return [o.konjuge ? 'konj. ≤ ' + sayi(o.konjuge.indexLimit) : '', o.ankonjuge ? 'ankonj. ≤ ' + sayi(o.ankonjuge.indexLimit) : ''].filter(Boolean).join('<br>');
    }
    if (o.durum === 'metin') return 'metin*';
    if (o.indexLimit != null) return harf + ' ≤ ' + sayi(o.indexLimit);
    if (o.konsantrasyonLimit) return isaret(o.konsantrasyonLimit) + ' ' + kDeger(o.konsantrasyonLimit) + ' ' + esc(kBirim(o.konsantrasyonLimit));
    return '<span class="soluk">–</span>';
  }
  // Duvar tablosu satırları: numune tipi başına bir satır. Aynı sıcaklıkta farklı koşullar
  // (ör. canlı hasta / kadavra) varsa, koşulun ilk parçasına göre ayrı, etiketli satırlara bölünür.
  function kosulParcalari(k) { return String(k || '').split(/;\s*/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function duvarSatirlari(t) {
    var sonuc = [];
    var tipler = tipListesi(t);
    if (!tipler.length) return [{ tip: '–', etiket: '', kayitlar: [] }];
    tipler.forEach(function (tip) {
      var kayitlar = (t.stabilite || []).filter(function (s) { return s.numuneTipi === tip; });
      var etiketler = [];
      kayitlar.forEach(function (s) { var e = kosulParcalari(s.kosul)[0] || ''; if (etiketler.indexOf(e) === -1) etiketler.push(e); });
      var cakisma = kayitlar.some(function (s, i) {
        return kayitlar.some(function (r, j) { return j !== i && r.grup === s.grup && r.sicaklik === s.sicaklik; });
      });
      if (etiketler.length > 1 && cakisma) {
        etiketler.forEach(function (e) {
          sonuc.push({ tip: tip, etiket: e, kayitlar: kayitlar.filter(function (s) { return (kosulParcalari(s.kosul)[0] || '') === e; }) });
        });
      } else {
        sonuc.push({ tip: tip, etiket: '', kayitlar: kayitlar });
      }
    });
    return sonuc;
  }

  function duvarGoster() {
    olay('duvar-tablosu');
    var h = '<div class="sayfa duvar">';
    h += '<div class="detay-arac"><button type="button" class="metin-btn" data-geri>' + ikon('geri') + 'Ana sayfa</button>' +
      '<div class="detay-arac-sag"><button type="button" class="metin-btn birincil" data-yazdir>' + ikon('yazici') + 'Yazdır (A4)</button></div></div>';
    h += '<div class="liste-ust"><h1 class="liste-baslik">Numune stabilitesi ve HIL limitleri</h1><span class="liste-sayi">' + durum.testler.length +
      ' test · Son güncelleme: ' + esc(tarihYaz(durum.meta.sonGuncelleme)) + '</span></div>' +
      '<p class="tablo-not">“–” method sheet\'te belirtilmemiş demektir. Test adının yanındaki * lab tarafından henüz doğrulanmadı demektir. “metin*”: sayısal limit yok, açıklama test sayfasında.' +
      (durum.meta.kaynakNotu ? ' Kaynak: ' + esc(durum.meta.kaynakNotu) : '') +
      (durum.meta.ornekVeri ? ' <b>ÖRNEK VERİ: değerler uydurmadır.</b>' : '') + '</p>';
    [0].forEach(function () {
      var liste = sirala(durum.testler);
      if (!liste.length) return;
      h += '<section class="duvar-cihaz">' +
        '<div class="tablo-kap"><table class="veri-tablo duvar-tablo"><thead><tr>' +
        '<th>Test</th><th>Numune</th><th>Oda sıc.</th><th>2–8 °C</th><th>−20 °C</th><th>Diğer</th><th>H</th><th>L</th><th>I</th></tr></thead>';
      liste.forEach(function (t) {
        var satirlar = duvarSatirlari(t);
        h += '<tbody class="duvar-test">';
        satirlar.forEach(function (sat, i) {
          function hucre(grup) {
            var x = sat.kayitlar.filter(function (s) {
              return grup === 'diger' ? GRUPLAR.every(function (g) { return g.k !== s.grup; }) : s.grup === grup;
            });
            if (!x.length) return '<td><span class="soluk">–</span></td>';
            var baslik = { buzdolabi: '2–8 °C', dondurucu: '−20 °C' }[grup];
            return '<td class="sayi">' + x.map(function (s) {
              var sicGoster = grup === 'diger' || (baslik && normal(s.sicaklik) !== normal(baslik));
              var kosul = kosulParcalari(s.kosul).filter(function (k) { return k !== sat.etiket; }).join('; ');
              return ey(s.sure) + (sicGoster ? ' <small>(' + esc(s.sicaklik) + ')</small>' : '') +
                (kosul ? '<span class="duvar-kosul">' + ey(kosul.replace(/^\((.*)\)$/, '$1')) + '</span>' : '');
            }).join('<br>') + '</td>';
          }
          h += '<tr>';
          if (i === 0) {
            h += '<th rowspan="' + satirlar.length + '" scope="rowgroup">' + esc(t.kisaAd) + (t.dogrulandi ? '' : ' <small>*</small>') + '</th>';
          }
          h += '<td>' + ey(sat.tip) + (sat.etiket ? '<span class="duvar-etiket">' + ey(sat.etiket) + '</span>' : '') + '</td>' +
            hucre('oda') + hucre('buzdolabi') + hucre('dondurucu') + hucre('diger');
          if (i === 0) {
            ['hemoliz', 'lipemi', 'ikter'].forEach(function (a) { h += '<td class="sayi" rowspan="' + satirlar.length + '">' + hilKisa(t, a) + '</td>'; });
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

  // ---------------------------------------------------------------- ana sayfa
  var ORNEK_KISAYOLLAR = ['ALT', 'TSH', 'Ferritin', 'Kreatinin', 'Glukoz', 'B12'];

  function testSatiri(t) {
    return '<span class="oneri-kisa">' + esc(t.kisaAd) + '</span><span class="oneri-tam">' + esc(t.tamAd || '') + '</span>';
  }

  function anaGoster() {
    var kisayollar;
    var fav = durum.favoriler.map(bulId).filter(Boolean);
    if (fav.length) {
      kisayollar = fav.map(function (t) { return { t: t, ad: t.kisaAd }; });
    } else {
      kisayollar = [];
      ORNEK_KISAYOLLAR.forEach(function (ad) {
        var t = ara(ad, 1)[0];
        if (t && !kisayollar.some(function (k) { return k.t === t; })) kisayollar.push({ t: t, ad: ad });
      });
    }
    var son = sonBakilanlar().map(bulId).filter(Boolean);
    var h = '<div class="ana"><div class="ana-ic">' +
      '<svg class="ana-logo" viewBox="0 0 32 32" aria-hidden="true">' +
        '<rect x=".75" y=".75" width="30.5" height="30.5" rx="4" fill="currentColor"/>' +
        '<path d="M12.5 15.5h7v6.25a3.5 3.5 0 0 1-7 0z" fill="#fff" fill-opacity=".35"/><path d="M10.5 7.5h11M12.5 7.5v14.25a3.5 3.5 0 0 0 7 0V7.5" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>' +
      '<h1 class="ana-baslik">Test Rehberi</h1>' +
      '<p class="ana-aciklama">Test adını yazın; stabilite ve hemoliz, lipemi, ikter limitlerini görün.</p>' +
      '<div class="ana-arama arama-kutu" role="search">' +
        '<span class="arama-ikon" aria-hidden="true">' + ikon('ara') + '</span>' +
        '<label for="ana-arama" class="gizli">Test ara</label>' +
        '<input id="ana-arama" class="arama-girdi" type="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" ' +
          'placeholder="Test adı: ALT, demir, TSH, ferritin…" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ana-oneriler">' +
        '<button type="button" class="temizle" data-temizle aria-label="Aramayı temizle" hidden>' + ikon('kapat') + '</button>' +
        '<kbd class="kisayol" title="Aramaya odaklanmak için / tuşuna basın">/</kbd>' +
        '<ul class="oneriler" id="ana-oneriler" role="listbox" aria-label="Arama sonuçları" hidden></ul>' +
      '</div>';
    if (kisayollar.length) {
      h += '<div class="ana-blok"><h2 class="ana-blok-baslik">' + (fav.length ? 'Favoriler' : 'Sık bakılanlar') + '</h2><div class="cipler">' +
        kisayollar.map(function (k) {
          return '<a class="cip" href="#t/' + encodeURIComponent(k.t.id) + '" title="' + esc(k.t.tamAd || k.t.kisaAd) + '">' +
            (fav.length ? ikon('yildiz') : '') + esc(k.ad) + '</a>';
        }).join('') + '</div></div>';
    }
    if (son.length) {
      h += '<div class="ana-blok"><h2 class="ana-blok-baslik">Son bakılanlar</h2><ul class="son-liste">' +
        son.map(function (t) {
          return '<li><a href="#t/' + encodeURIComponent(t.id) + '">' + testSatiri(t) + ikon('sag') + '</a></li>';
        }).join('') + '</ul></div>';
    }
    h += '<p class="ana-alt">' + durum.testler.length + ' test · Son güncelleme: ' + esc(tarihYaz(durum.meta.sonGuncelleme)) + '</p>';
    h += '</div></div>';
    icerik.innerHTML = h;
    var girdi = $('#ana-arama');
    oneriBagla(girdi, $('#ana-oneriler'), girdi.parentNode.querySelector('[data-temizle]'));
    window.scrollTo(0, 0);
    if (!('ontouchstart' in window) || window.matchMedia('(min-width: 761px)').matches) girdi.focus();
  }

  // Açılır öneri listesi (ana sayfa ve üst bar aramasında aynı bileşen)
  function oneriBagla(girdi, liste, temizle) {
    var sonuclar = [], secili = -1, zaman, olayZaman, aramaSayildi = false;
    // Bir arama oturumu bir kez sayılır (yazma durunca); arama metni gönderilmez
    function aramaSay() {
      clearTimeout(olayZaman);
      if (!girdi.value.trim()) { aramaSayildi = false; return; }
      if (aramaSayildi) return;
      olayZaman = setTimeout(function () {
        if (!aramaSayildi && girdi.value.trim().length >= 2) { aramaSayildi = true; olay('arama-yapildi'); }
      }, 1000);
    }
    function kapat() {
      liste.hidden = true; liste.innerHTML = ''; secili = -1; sonuclar = [];
      girdi.setAttribute('aria-expanded', 'false'); girdi.removeAttribute('aria-activedescendant');
    }
    function ciz() {
      var q = girdi.value.trim();
      if (temizle) temizle.hidden = !girdi.value;
      girdi.parentNode.classList.toggle('dolu', !!girdi.value);
      if (!q) { kapat(); return; }
      sonuclar = ara(q, 8);
      secili = sonuclar.length ? 0 : -1;
      if (!sonuclar.length) {
        liste.innerHTML = '<li class="oneri-yok" role="option" aria-disabled="true">Bu test listede yok</li>';
      } else {
        liste.innerHTML = sonuclar.map(function (t, i) {
          return '<li role="option" id="' + liste.id + '-' + i + '" data-i="' + i + '" aria-selected="' + (i === secili) + '">' + testSatiri(t) + '</li>';
        }).join('');
      }
      liste.hidden = false;
      girdi.setAttribute('aria-expanded', 'true');
      isaretle();
    }
    function isaretle() {
      Array.prototype.forEach.call(liste.querySelectorAll('[data-i]'), function (li) {
        var on = +li.getAttribute('data-i') === secili;
        li.setAttribute('aria-selected', on);
        if (on) { girdi.setAttribute('aria-activedescendant', li.id); if (li.scrollIntoView) li.scrollIntoView({ block: 'nearest' }); }
      });
    }
    function sec(i) {
      var t = sonuclar[i];
      if (!t) return;
      if (!aramaSayildi && girdi.value.trim()) { aramaSayildi = true; olay('arama-yapildi'); }
      clearTimeout(olayZaman); aramaSayildi = false;
      girdi.value = ''; kapat();
      if (temizle) temizle.hidden = true;
      girdi.parentNode.classList.remove('dolu');
      girdi.blur();
      ac(t.id);
    }
    girdi.addEventListener('input', function () { clearTimeout(zaman); zaman = setTimeout(ciz, 40); aramaSay(); });
    girdi.addEventListener('focus', function () { if (girdi.value.trim()) ciz(); });
    girdi.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (liste.hidden) { if (girdi.value.trim()) ciz(); return; }
        if (!sonuclar.length) return;
        e.preventDefault();
        secili = (secili + (e.key === 'ArrowDown' ? 1 : -1) + sonuclar.length) % sonuclar.length;
        isaretle();
      } else if (e.key === 'Enter') {
        if (sonuclar.length) { e.preventDefault(); sec(secili < 0 ? 0 : secili); }
      } else if (e.key === 'Escape') {
        if (!liste.hidden) kapat(); else { girdi.value = ''; ciz(); aramaSay(); }
      }
    });
    // mousedown: girdi odağı kaybetmeden seçim yapılır
    liste.addEventListener('mousedown', function (e) { e.preventDefault(); });
    liste.addEventListener('click', function (e) {
      var li = e.target.closest('[data-i]');
      if (li) sec(+li.getAttribute('data-i'));
    });
    girdi.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement !== girdi) kapat(); }, 120); });
    if (temizle) temizle.addEventListener('click', function () { girdi.value = ''; ciz(); aramaSay(); girdi.focus(); });
  }

  // ---------------------------------------------------------------- yönlendirme
  function bulId(id) {
    for (var i = 0; i < durum.testler.length; i++) if (durum.testler[i].id === id) return durum.testler[i];
    return null;
  }
  var gosterilenAdres = null;
  function yonlendir() {
    gosterilenAdres = location.hash;
    var h = decodeURIComponent(location.hash.replace(/^#/, ''));
    document.body.classList.remove('gorunum-ana', 'gorunum-detay', 'gorunum-duvar');
    if (h.indexOf('t/') === 0) {
      var t = bulId(h.slice(2));
      if (t) { document.body.classList.add('gorunum-detay'); kartGoster(t); return; }
    }
    if (h === 'duvar') { document.body.classList.add('gorunum-duvar'); duvarGoster(); return; }
    document.body.classList.add('gorunum-ana');
    anaGoster();
  }
  function ac(id) { location.hash = 't/' + encodeURIComponent(id); }
  function anaSayfayaDon() {
    if (location.hash) history.pushState(null, '', location.pathname + location.search);
    yonlendir();
  }

  // ---------------------------------------------------------------- olaylar
  $('.ust .arama-ikon').innerHTML = ikon('ara');
  $('#arama-temizle').innerHTML = ikon('kapat');
  $('#duvar-btn').innerHTML = ikon('tablo');
  document.querySelectorAll('.bant-ikon').forEach(function (el) { el.innerHTML = ikon('cevrimdisi'); });
  oneriBagla(arama, $('#ust-oneriler'), $('#arama-temizle'));

  // "/" tuşu görünen aramaya odaklar (yazı alanındayken değil)
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    var a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return;
    var g = document.body.classList.contains('gorunum-ana') ? $('#ana-arama') : arama;
    if (!g) return;
    e.preventDefault();
    g.focus();
    g.select();
  });

  icerik.addEventListener('click', function (e) {
    var el = e.target.closest('button');
    if (!el) return;
    if (el.hasAttribute('data-favori')) {
      var id = el.getAttribute('data-favori');
      favoriDegistir(id);
      var f = favoriMi(id);
      el.setAttribute('aria-pressed', f);
      el.setAttribute('aria-label', f ? 'Favorilerden çıkar' : 'Favorilere ekle');
      el.setAttribute('title', f ? 'Favorilerden çıkar' : 'Favorilere ekle');
    } else if (el.hasAttribute('data-tum-adlar')) {
      var kalanEl = el.parentNode.querySelector('.diger-adlar-kalan');
      if (kalanEl) kalanEl.hidden = false;
      el.remove();
    } else if (el.hasAttribute('data-geri')) {
      anaSayfayaDon();
    } else if (el.hasAttribute('data-yazdir')) {
      olay('yazdir');
      window.print();
    }
  });
  icerik.addEventListener('input', function (e) {
    var form = e.target.closest && e.target.closest('form[data-kontrol]');
    if (form) kontrolGuncelle(form);
  });

  $('#ana-link').addEventListener('click', function (e) { e.preventDefault(); arama.value = ''; anaSayfayaDon(); });
  $('#duvar-btn').addEventListener('click', function () { location.hash = 'duvar'; });
  // Tarayıcı aynı adres değişikliği için hem hashchange hem popstate gönderebilir; sayfa bir kez çizilir
  function adresDegisti() { if (location.hash !== gosterilenAdres) yonlendir(); }
  window.addEventListener('hashchange', adresDegisti);
  window.addEventListener('popstate', adresDegisti);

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
    getir('data/es-anlamlilar.json', { testler: {} }),
    getir('data/test-gruplari.json', { gruplar: {} })
  ]).then(function (s) {
    durum.grupHaritasi = (s[3] && s[3].gruplar) || {};
    durum.meta = s[0].meta || {};
    durum.testler = (s[0].testler || []).filter(function (t) { return t && t.id && t.kisaAd; });
    durum.labNotlari = s[1].notlar || [];
    durum.esAnlamlilar = (s[2] && s[2].testler) || {};
    dizinOlustur();
    $('#son-guncelleme').textContent = tarihYaz(durum.meta.sonGuncelleme);
    $('#test-sayisi').textContent = durum.testler.length;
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
