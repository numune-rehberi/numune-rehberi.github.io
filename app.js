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
    favoriler: favorileriOku()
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

  function filtrele(liste) {
    return durum.cihaz ? liste.filter(function (t) { return t.cihaz === durum.cihaz; }) : liste;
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

  // ---------------------------------------------------------------- küçük parçalar
  function cihazSinif(c) { return c === 'e 801' ? 'e801' : 'c502'; }
  function rozet(c) { return '<span class="rozet rozet-' + cihazSinif(c) + '">' + esc(c) + '</span>'; }
  function yildizBtn(t) {
    var f = favoriMi(t.id);
    return '<button type="button" class="yildiz" data-favori="' + esc(t.id) + '" aria-pressed="' + f + '" aria-label="' +
      (f ? 'Favorilerden çıkar' : 'Favorilere ekle') + '">' + (f ? '★' : '☆') + '</button>';
  }
  function satir(t) {
    return '<li class="satir">' +
      '<button type="button" class="satir-ac" data-ac="' + esc(t.id) + '">' +
      '<span class="satir-ust"><span class="satir-kisa">' + esc(t.kisaAd) + '</span>' + rozet(t.cihaz) +
      (t.ornek ? '<span class="rozet rozet-ornek">ÖRNEK</span>' : '') +
      (t.hemolizYasak ? '<span class="mini-yasak">⛔ Hemoliz yasak</span>' : '') + '</span>' +
      '<span class="satir-tam">' + esc(t.tamAd) + '</span>' +
      '</button>' + yildizBtn(t) + '</li>';
  }

  // ---------------------------------------------------------------- liste görünümü
  function listeGoster() {
    var s = durum.sorgu.trim();
    var html = '';
    if (s) {
      var sonuc = ara(s);
      if (!sonuc.length) {
        html = '<div class="bos"><strong>Bu test listede yok</strong>“' + esc(s) + '” için sonuç bulunamadı' +
          (durum.cihaz ? ' (' + esc(durum.cihaz) + ' filtresi açık)' : '') + '.</div>';
      } else {
        html = '<p class="ozet">' + sonuc.length + ' sonuç</p><ul class="liste">' + sonuc.map(satir).join('') + '</ul>';
      }
    } else {
      var hepsi = sirala(filtrele(durum.testler));
      var fav = hepsi.filter(function (t) { return favoriMi(t.id); });
      html += '<p class="ozet">' + durum.testler.length + ' test · Son güncelleme: ' + esc(tarihYaz(durum.meta.sonGuncelleme)) + '</p>';
      if (fav.length) {
        html += '<h2 class="bolum-baslik">★ Favoriler</h2><ul class="liste">' + fav.map(satir).join('') + '</ul>';
      }
      html += '<h2 class="bolum-baslik">Tüm testler' + (durum.cihaz ? ' · ' + esc(durum.cihaz) : '') + ' (' + hepsi.length + ')</h2>';
      html += hepsi.length ? '<ul class="liste">' + hepsi.map(satir).join('') + '</ul>' : '<div class="bos">Bu cihaz için test yok.</div>';
    }
    icerik.innerHTML = html;
  }

  // ---------------------------------------------------------------- kart
  var GRUPLAR = [
    { k: 'oda', ad: 'Oda sıcaklığı' },
    { k: 'buzdolabi', ad: '2–8 °C' },
    { k: 'dondurucu', ad: '−20 °C' }
  ];

  function stabiliteTablosu(t) {
    var st = t.stabilite || [];
    if (!st.length) return '<p class="yok">' + BELIRTILMEMIS + '</p>';
    var tipler = (t.numuneTipleri || []).slice();
    st.forEach(function (s) { if (tipler.indexOf(s.numuneTipi) === -1) tipler.push(s.numuneTipi); });
    var sutunlar = GRUPLAR.slice();
    st.forEach(function (s) {
      if (s.grup === 'diger' || !GRUPLAR.some(function (g) { return g.k === s.grup; })) {
        var anahtar = 'diger:' + s.sicaklik;
        if (!sutunlar.some(function (c) { return c.k === anahtar; })) sutunlar.push({ k: anahtar, ad: s.sicaklik });
      }
    });
    function anahtarBul(s) {
      return GRUPLAR.some(function (g) { return g.k === s.grup; }) ? s.grup : 'diger:' + s.sicaklik;
    }
    var h = '<div class="tablo-kap"><table class="stab"><thead><tr><th scope="col">Numune</th>';
    sutunlar.forEach(function (c) { h += '<th scope="col">' + esc(c.ad) + '</th>'; });
    h += '</tr></thead><tbody>';
    tipler.forEach(function (tip) {
      h += '<tr><th scope="row">' + esc(tip) + '</th>';
      sutunlar.forEach(function (c) {
        var hucre = st.filter(function (s) { return s.numuneTipi === tip && anahtarBul(s) === c.k; });
        if (!hucre.length) { h += '<td><span class="yok">Belirtilmemiş</span></td>'; return; }
        h += '<td>' + hucre.map(function (s) {
          var alt = [];
          if (c.k.indexOf('diger:') !== 0 && s.sicaklik && normal(s.sicaklik) !== normal(c.ad)) alt.push(s.sicaklik);
          if (s.kosul) alt.push(s.kosul);
          return '<span class="sure">' + esc(s.sure || 'Belirtilmemiş') + '</span>' +
            (alt.length ? '<span class="kosul">' + esc(alt.join(' · ')) + '</span>' : '');
        }).join('<br>') + '</td>';
      });
      h += '</tr>';
    });
    return h + '</tbody></table></div>';
  }

  var HIL_AD = { hemoliz: ['Hemoliz', 'H', 'Hemolizli numune kullanılmamalı'], lipemi: ['Lipemi', 'L', 'Lipemik numune kullanılmamalı'], ikter: ['İkter', 'I', 'İkterik numune kullanılmamalı'] };

  function limitSatiri(o, harf, etiket) {
    var h = '<div class="hil-satir">';
    if (etiket) h += '<div class="hil-alt"><b>' + esc(etiket) + '</b></div>';
    if (o.indexLimit != null) {
      h += '<div class="hil-deger">' + harf + ' index ≤ ' + sayi(o.indexLimit) + '</div>';
      if (o.yaklasikKonsantrasyon) {
        var y = o.yaklasikKonsantrasyon;
        h += '<div class="hil-alt">yaklaşık ' + sayi(y.deger) + ' ' + esc(y.birim) + (y.madde ? ' ' + esc(y.madde) : '') + '</div>';
      }
    } else if (o.konsantrasyonLimit) {
      var k = o.konsantrasyonLimit;
      h += '<div class="hil-deger">' + (k.madde ? esc(k.madde) + ' ' : '') + '≤ ' + sayi(k.deger) + ' ' + esc(k.birim) + '</div>';
    } else {
      h += '<div class="hil-alt">' + BELIRTILMEMIS + '</div>';
    }
    return h + '</div>';
  }

  function hilKutusu(t, alan) {
    var o = t[alan] || { durum: 'belirtilmemis' };
    var ad = HIL_AD[alan];
    var yasak = o.durum === 'yasak' || (alan === 'hemoliz' && t.hemolizYasak);
    var h = '<div class="hil-kutu' + (yasak ? ' yasak' : '') + '"><div class="hil-ad"><span>' + ad[0] + '</span><span class="hil-harf">' + ad[1] + '</span></div>';
    if (yasak) {
      h += '<div class="hil-deger">⛔ ' + ad[2] + '</div>';
    } else if (o.durum === 'belirtilmemis' || o.durum == null) {
      h += '<div class="hil-alt">' + BELIRTILMEMIS + '</div>';
    } else if (o.konjuge || o.ankonjuge) {
      if (o.konjuge) h += limitSatiri(o.konjuge, ad[1], 'Konjuge bilirubin');
      if (o.ankonjuge) h += limitSatiri(o.ankonjuge, ad[1], 'Ankonjuge bilirubin');
    } else {
      h += limitSatiri(o, ad[1]);
    }
    if (o.etkiYonu) h += '<div class="hil-alt">Etki: ' + esc(o.etkiYonu) + '</div>';
    if (o.not) h += '<div class="hil-alt">' + esc(o.not) + '</div>';
    return h + '</div>';
  }

  function biotinKutusu(t) {
    if (t.cihaz !== 'e 801') return '';
    var b = t.biotin;
    var ic;
    if (!b || !b.limit) ic = '<p class="yok" style="margin:0">' + BELIRTILMEMIS + '</p>';
    else {
      ic = '<p style="margin:0"><b>Biotin ≤ ' + sayi(b.limit.deger) + ' ' + esc(b.limit.birim) + '</b> düzeyine kadar anlamlı interferans yok.</p>';
      ic += '<p style="margin:6px 0 0">' + (b.beklemeSuresi ? 'Bekleme: ' + esc(b.beklemeSuresi) : '<span class="yok">Bekleme süresi ' + BELIRTILMEMIS.toLowerCase().replace("method sheet'te", "method sheet'te") + '</span>') + '</p>';
    }
    return '<section class="kart-bolum"><h3>Biotin</h3><div class="uyari-kutu biotin">' + ic + '</div></section>';
  }

  function labNotlariKutusu(t) {
    var n = durum.labNotlari.filter(function (x) {
      return normal(x.kisaAd) === normal(t.kisaAd) && (!x.cihaz || x.cihaz === t.cihaz);
    });
    if (!n.length) return '';
    return '<section class="kart-bolum lab-notu"><h3>Lab notu</h3>' + n.map(function (x) {
      return '<p>' + esc(x.not) + (x.tarih ? ' <small>(' + esc(tarihYaz(x.tarih)) + ')</small>' : '') + '</p>';
    }).join('') + '</section>';
  }

  function kaynakSatiri(t) {
    var k = t.kaynak || {};
    if (t.ornek) return '<p class="kaynak">Kaynak: ÖRNEK VERİ, gerçek bir method sheet\'e dayanmıyor.</p>';
    var p = [];
    if (k.versiyon) p.push(k.versiyon);
    if (k.tarih) p.push(k.tarih);
    if (k.sayfa) p.push('s. ' + k.sayfa);
    return '<p class="kaynak">Kaynak: Method sheet ' + esc(p.join(', ')) + (k.dosya ? ' <span>(' + esc(k.dosya) + ')</span>' : '') + '</p>';
  }

  var ORJ_AD = { stabilite: 'Stabilite', hemoliz: 'Hemoliz', lipemi: 'Lipemi', ikter: 'İkter', biotin: 'Biotin', diger: 'Diğer' };
  function orijinalMetin(t) {
    var o = t.orijinalMetin || {};
    var bloklar = Object.keys(o).filter(function (k) { return !bos(o[k]); });
    if (!bloklar.length) return '';
    return '<details class="orijinal"><summary>Orijinal metni göster</summary>' + bloklar.map(function (k) {
      var v = Array.isArray(o[k]) ? o[k].join('\n\n') : o[k];
      return '<div class="orijinal-blok" lang="en"><b>' + esc(ORJ_AD[k] || k) + '</b><p>' + esc(v) + '</p></div>';
    }).join('') + '</details>';
  }

  function kontrolFormu(t) {
    return '<section class="kart-bolum"><h3>Bu numune kabul edilir mi?</h3><form class="kontrol" data-kontrol="' + esc(t.id) + '" autocomplete="off" onsubmit="return false">' +
      '<div class="kontrol-girdiler">' +
      ['H', 'L', 'I'].map(function (h) {
        return '<label>' + h + ' index<input name="' + h + '" inputmode="decimal" enterkeyhint="done" placeholder="–" aria-label="' + h + ' index değeri"></label>';
      }).join('') +
      '</div><div class="sonuclar" aria-live="polite"></div>' +
      '<p class="nihai">Bu kontrol yalnızca yardımcıdır. Nihai karar laboratuvar sorumlusunundur.</p></form></section>';
  }

  function kartGoster(t) {
    var h = '<button type="button" class="btn geri" data-geri>← Listeye dön</button>';
    h += '<article class="kart ' + cihazSinif(t.cihaz) + '">';
    if (t.hemolizYasak) h += '<div class="yasak-bant" role="alert"><span class="ikon">⛔</span><span>Hemolizli numune kullanılmamalı</span></div>';
    h += '<div class="kart-ust"><div class="kart-ust-yazi"><h1 class="kart-kisa">' + esc(t.kisaAd) + ' ' + rozet(t.cihaz) +
      (t.ornek ? ' <span class="rozet rozet-ornek">ÖRNEK VERİ</span>' : '') + '</h1>' +
      '<p class="kart-tam">' + esc(t.tamAd) + '</p>' +
      '<div class="kart-bilgi"><span>Numune: <b>' + esc(bos(t.numuneTipleri) ? BELIRTILMEMIS : t.numuneTipleri.join(', ')) + '</b></span>' +
      (t.acn ? '<span>ACN: <b>' + esc(t.acn) + '</b></span>' : '') + '</div></div>' + yildizBtn(t) + '</div>';
    if (!t.dogrulandi) h += '<span class="dogrulanmadi">⚠ Lab tarafından henüz doğrulanmadı</span>';
    h += '<div class="kart-govde">';
    h += labNotlariKutusu(t);
    h += '<section class="kart-bolum"><h3>Stabilite</h3>' + stabiliteTablosu(t) + '</section>';
    h += '<section class="kart-bolum"><h3>Hemoliz · Lipemi · İkter</h3><div class="hil">' +
      hilKutusu(t, 'hemoliz') + hilKutusu(t, 'lipemi') + hilKutusu(t, 'ikter') + '</div></section>';
    h += biotinKutusu(t);
    if (!bos(t.digerNotlar)) {
      h += '<section class="kart-bolum"><h3>Diğer numune notları</h3><div class="uyari-kutu"><ul>' +
        t.digerNotlar.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul></div></section>';
    }
    h += kontrolFormu(t);
    h += '<section class="kart-bolum">' + kaynakSatiri(t) + orijinalMetin(t) + '</section>';
    h += '<div class="kart-alt"><button type="button" class="btn" data-yazdir>Bu kartı yazdır</button></div>';
    h += '</div></article>';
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
    if (o.indexLimit != null) return indexKarsilastir(girilen, o.indexLimit, harf);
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
        '<span class="durum ' + r.s + '">' + DURUM_YAZI[r.s] + '</span></div>' +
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
    if (o.indexLimit != null) return harf + ' ≤ ' + sayi(o.indexLimit);
    if (o.konsantrasyonLimit) return '≤ ' + sayi(o.konsantrasyonLimit.deger) + ' ' + esc(o.konsantrasyonLimit.birim);
    return '<span class="yok">–</span>';
  }
  function duvarGoster() {
    var h = '<button type="button" class="btn geri" data-geri>← Listeye dön</button>';
    h += '<div class="duvar"><h2>Tüm testler: numune stabilitesi ve HIL limitleri</h2>' +
      '<p class="ozet">' + durum.testler.length + ' test · Son güncelleme: ' + esc(tarihYaz(durum.meta.sonGuncelleme)) +
      ' · “–” method sheet\'te belirtilmemiş demektir.</p>' +
      '<div class="kart-alt ozet-ekran" style="margin:0 0 16px"><button type="button" class="btn" data-yazdir>Duvar tablosunu yazdır (A4)</button></div>';
    ['c 502', 'e 801'].forEach(function (c) {
      if (durum.cihaz && durum.cihaz !== c) return;
      var liste = sirala(durum.testler.filter(function (t) { return t.cihaz === c; }));
      if (!liste.length) return;
      h += '<section class="duvar-cihaz ' + cihazSinif(c) + '"><h3>cobas ' + esc(c) + '</h3><div class="tablo-kap duvar-tablo-kap"><table class="duvar-tablo"><thead><tr>' +
        '<th>Test</th><th>Numune</th><th>Oda sıc.</th><th>2–8 °C</th><th>−20 °C</th><th>Diğer</th><th>H</th><th>L</th><th>I</th></tr></thead><tbody>';
      liste.forEach(function (t) {
        var tipler = (t.numuneTipleri || []).slice();
        (t.stabilite || []).forEach(function (s) { if (tipler.indexOf(s.numuneTipi) === -1) tipler.push(s.numuneTipi); });
        if (!tipler.length) tipler = ['–'];
        tipler.forEach(function (tip, i) {
          function hucre(grup) {
            var x = (t.stabilite || []).filter(function (s) {
              return s.numuneTipi === tip && (grup === 'diger' ? GRUPLAR.every(function (g) { return g.k !== s.grup; }) : s.grup === grup);
            });
            if (!x.length) return '<td><span class="yok">–</span></td>';
            return '<td>' + x.map(function (s) { return esc(s.sure) + (grup === 'diger' ? ' (' + esc(s.sicaklik) + ')' : ''); }).join('<br>') + '</td>';
          }
          h += '<tr>';
          if (i === 0) {
            h += '<th rowspan="' + tipler.length + '">' + esc(t.kisaAd) + (t.ornek ? ' <small>(ÖRNEK)</small>' : '') + (t.dogrulandi ? '' : ' <small>*</small>') + '</th>';
          }
          h += '<td>' + esc(tip) + '</td>' + hucre('oda') + hucre('buzdolabi') + hucre('dondurucu') + hucre('diger');
          if (i === 0) {
            ['hemoliz', 'lipemi', 'ikter'].forEach(function (a) { h += '<td rowspan="' + tipler.length + '">' + hilKisa(t, a) + '</td>'; });
          }
          h += '</tr>';
        });
      });
      h += '</tbody></table></div></section>';
    });
    h += '<p class="ozet">* Lab tarafından henüz doğrulanmadı.</p></div>';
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
    if (h.indexOf('t/') === 0) {
      var t = bulId(h.slice(2));
      if (t) { kartGoster(t); return; }
    }
    if (h === 'duvar') { duvarGoster(); return; }
    listeGoster();
  }
  function ac(id) { location.hash = 't/' + encodeURIComponent(id); }
  function listeyeDon() {
    if (location.hash) history.pushState(null, '', location.pathname + location.search);
    listeGoster();
  }

  // ---------------------------------------------------------------- olaylar
  var zamanlayici;
  arama.addEventListener('input', function () {
    durum.sorgu = arama.value;
    $('#arama-temizle').hidden = !arama.value;
    clearTimeout(zamanlayici);
    zamanlayici = setTimeout(function () {
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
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
    listeyeDon(); arama.focus();
  }
  $('#arama-temizle').addEventListener('click', aramayiTemizle);

  document.querySelectorAll('.filtre-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      durum.cihaz = b.getAttribute('data-cihaz');
      document.querySelectorAll('.filtre-btn').forEach(function (x) { x.setAttribute('aria-checked', String(x === b)); });
      if (location.hash.indexOf('#t/') === 0) listeyeDon(); else yonlendir();
    });
  });

  icerik.addEventListener('click', function (e) {
    var el = e.target.closest('button');
    if (!el) return;
    if (el.hasAttribute('data-favori')) {
      favoriDegistir(el.getAttribute('data-favori'));
      var f = favoriMi(el.getAttribute('data-favori'));
      if (location.hash.indexOf('#t/') === 0) {
        el.setAttribute('aria-pressed', f); el.textContent = f ? '★' : '☆';
        el.setAttribute('aria-label', f ? 'Favorilerden çıkar' : 'Favorilere ekle');
      } else listeGoster();
    } else if (el.hasAttribute('data-ac')) {
      ac(el.getAttribute('data-ac'));
    } else if (el.hasAttribute('data-geri')) {
      listeyeDon();
    } else if (el.hasAttribute('data-yazdir')) {
      window.print();
    }
  });
  icerik.addEventListener('keydown', function (e) {
    if (!e.target.matches || !e.target.matches('[data-ac]')) return;
    var tumu = Array.prototype.slice.call(icerik.querySelectorAll('[data-ac]'));
    var i = tumu.indexOf(e.target);
    if (e.key === 'ArrowDown' && tumu[i + 1]) { e.preventDefault(); tumu[i + 1].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (tumu[i - 1] || arama).focus(); }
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
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', koyu ? '#111418' : '#f6f8fa');
  }
  temaBtn.addEventListener('click', function () {
    var koyu = document.documentElement.dataset.tema !== 'koyu';
    if (koyu) document.documentElement.dataset.tema = 'koyu'; else delete document.documentElement.dataset.tema;
    try { localStorage.setItem('nr-tema', koyu ? 'koyu' : 'acik'); } catch (e) { /* yok say */ }
    temaEtiketi();
  });
  temaEtiketi();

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
    getir('data/es-anlamlilar.json', { gruplar: [] })
  ]).then(function (s) {
    durum.meta = s[0].meta || {};
    durum.testler = (s[0].testler || []).filter(function (t) { return t && t.id && t.kisaAd; });
    durum.labNotlari = s[1].notlar || [];
    durum.gruplar = s[2].gruplar || [];
    dizinOlustur();
    $('#son-guncelleme').textContent = tarihYaz(durum.meta.sonGuncelleme);
    $('#ornek-bant').hidden = !(durum.meta.ornekVeri || durum.testler.some(function (t) { return t.ornek; }));
    yonlendir();
  }).catch(function (e) {
    console.error(e);
    icerik.innerHTML = '<div class="bos"><strong>Veri yüklenemedi</strong>Sayfayı yenileyin. Sorun sürerse internet bağlantısını kontrol edin.</div>';
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('Service worker kaydedilemedi', e); });
    });
  }
})();
