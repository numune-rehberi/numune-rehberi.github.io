#!/usr/bin/env python3
"""Roche method sheet PDF'lerinden numune stabilitesi ve HIL bilgisini çıkarır.

Kullanım:
    python3 -I scripts/cikar.py <pdf_klasoru> [--cikti data/testler.json]

Çıktılar:
    data/testler.json          sitenin okuduğu veri
    scripts/cikti/envanter.json   tüm PDF'lerin listesi, seçilenler, elenenler
    scripts/cikti/supheli.json    elle bakılması gereken testler ve nedenleri

Kurallar:
  - Hiçbir değer tahmin edilmez. Kalıba uymayan metin "metin" olarak aynen alınır ve test şüpheli listesine girer.
  - Aynı testin birden fazla sürümü varsa en yeni tarihli olan kullanılır.
  - c 502 ve Elecsys (sitede e 801) dışındaki belgeler elenir ve envantere yazılır.
  - Elecsys belgeleri scripts/elecsys.py ile işlenir.
  - scripts/manuel.json içindeki elle düzeltmeler en son uygulanır (her biri gerekçesiyle).
"""
import argparse
import datetime
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ortak import belge_oku, cihaz_kapsami, sade  # noqa: E402
import elecsys  # noqa: E402

BURASI = os.path.dirname(os.path.abspath(__file__))
KOK = os.path.dirname(BURASI)

SURE = r'((?:[<>≤≥]\s*)?\d+(?:[.,]\d+)?|birkaç)\s*(gün|saat|hafta|ay|yıl|dakika)'
SICAKLIK = r'(\(?-?\d+\)?(?:\s*-\s*\(?-?\d+\)?)?)\s*°C\'?(?:de|da|te|ta)?'
STAB_DEGER = re.compile(SICAKLIK + r'\s+(?:(kapalı olarak|açık olarak)\s+)?' + SURE)

KALIP_CUMLE = (
    'Örnek toplamak ve hazırlamak', 'Sadece aşağıda listelenen', 'Listelenen numune tipleri',
    'Çeşitli üreticilerden', 'Numuneleri primer tüplerde', 'Testi yapmadan önce çökelti',
    'Olası numune etkileşimleri', 'Numune stabilite iddiaları', 'Laboratuvarı için spesifik',
)
NUMUNE_BASLIK = re.compile(r'^(Serum, Plazma|Serum|Plazma|İdrar|BOS|Tam kan|Sitratlı plazma|K2-EDTA\'lı plazma)(\.|:|,|$)')
HIL_ALT_BASLIK = {'Serum/plazma', 'Serum ve plazma', 'Serum/Plazma', 'İdrar', 'BOS', 'Serum', 'Plazma', 'Tam kan'}


def grup(sicaklik):
    s = sicaklik.replace('(', '').replace(')', '').replace(' ', '')
    if re.fullmatch(r'(15|18|20)-25|20-24', s):
        return 'oda'
    if re.fullmatch(r'[24]-8', s):
        return 'buzdolabi'
    if s in ('-20', '-15--25'):
        return 'dondurucu'
    return 'diger'


def sicaklik_yaz(s):
    s = s.replace(' ', '')
    m = re.fullmatch(r'\((-?\d+)\)-\((-?\d+)\)', s)
    if m:
        return '(' + m.group(1).replace('-', '−') + ')–(' + m.group(2).replace('-', '−') + ') °C'
    m = re.fullmatch(r'(-?\d+)-(-?\d+)', s)
    if m:
        a, b = m.groups()
        return f'{a}–{b} °C'.replace('-', '−') if a.startswith('-') else f'{a}–{b} °C'
    return s.replace('-', '−') + ' °C'


def dipnot_temizle(s):
    """Ekranda gösterilecek notlardan dipnot numaralarını ve sayfa artıklarını atar.
    'olur.9' -> 'olur.', 'Hemoliz:15 311 µmol/L' -> 'Hemoliz: 311 µmol/L', ' / 4' -> ''.
    Orijinal metin alanı değiştirilmez."""
    s = re.sub(r'(?<=[A-Za-zÇĞİÖŞÜçğıöşü)%])\.(\d+(?:[,.]\d+)*)(?=\s|$)', '.', s)
    s = re.sub(r'(?<=[A-Za-zÇĞİÖŞÜçğıöşü)])(\d+(?:,\d+)*):(?=\s)', ':', s)
    s = re.sub(r'(?<=[A-Za-zÇĞİÖŞÜçğıöşü)]):\d+(?:,\d+)*(?=\s)', ':', s)
    s = re.sub(r'\s/\s?\d+(?=\s|$)', '', s)
    return re.sub(r'\s{2,}', ' ', s).strip()


def cumlelere_bol(metin):
    return [c.strip() for c in re.split(r'(?<=[.!])\s+(?=[A-ZÇĞİÖŞÜ0-9])', metin) if c.strip()]


# ------------------------------------------------------------------ bölüm bulma
def bolum(satirlar, bas_re, son_re):
    """bas_re ile başlayan satırdan son_re'ye kadar olan satırları (sayfa, satır) olarak döner."""
    bas = None
    for i, (_, s) in enumerate(satirlar):
        if re.search(bas_re, s):
            bas = i
            break
    if bas is None:
        return []
    out = []
    for p, s in satirlar[bas + 1:]:
        if re.search(son_re, s):
            break
        out.append((p, s))
    return out


# ------------------------------------------------------------------ numune bölümü
def numune_bolumu(blok, supheler):
    tipler, stabilite, notlar, orijinal_stab = [], [], [], []
    baslik = None
    stab_basladi = False
    duz = []
    tip_satirlari = []
    for i_, (p, s) in enumerate(blok):
        s2 = sade(s)
        sonraki = sade(blok[i_ + 1][1]) if i_ + 1 < len(blok) else ''
        hm = re.match(r'^(.*?)\s*[Ss]tabilite[^:]*:(?:[\da-z]+(?:,\s?[\da-z]+)*)?(?=\s|$)\s*(.*)$', s2)
        if hm and ('stabilite' in s2.lower()) and len(hm.group(1)) < 60:
            stab_basladi = True
            baslik = hm.group(1).strip() or ('\x02%d' % len(tip_satirlari))  # başlıksız: o ana kadar listelenen tipler
            orijinal_stab.append(s2)
            duz.append((p, '\x01'))
            kalan = hm.group(2)
            if kalan:
                stab_satiri(kalan, baslik, p, stabilite, supheler)
            continue
        am = re.fullmatch(r'(İdrar|BOS|Serum|Plazma|Serum/plazma)\s*:\s*(.*)', s2)
        if stab_basladi and am and ((not am.group(2) and STAB_DEGER.match(sonraki)) or (am.group(2) and STAB_DEGER.match(am.group(2)))):
            baslik = am.group(1)
            orijinal_stab.append(s2)
            if am.group(2):
                stab_satiri(am.group(2), baslik, p, stabilite, supheler)
            continue
        if STAB_DEGER.search(s2) and stab_basladi:
            orijinal_stab.append(s2)
            duz.append((p, '\x01'))
            stab_satiri(s2, baslik, p, stabilite, supheler)
            continue
        if '°C' in s2:
            supheler.append(f'Numune bölümünde çözümlenemeyen sıcaklık satırı (s. {p}): "{s2}"')
        if NUMUNE_BASLIK.match(s2):
            tip_satirlari.append([s2])
            duz.append((p, '\x00'))  # yer tutucu
            continue
        if tip_satirlari and duz and duz[-1][1] == '\x00' and not tip_satirlari[-1][-1].endswith('.') and (s2[:1].islower() or s2[:1] == '('):
            tip_satirlari[-1].append(s2)
            continue
        duz.append((p, s2))

    for grup_ in tip_satirlari:
        satir = ' '.join(grup_)
        if re.search(r'kullanmayın|kullanılmamalı', satir.split('. ')[0]):
            notlar.append(satir)  # "Serum: Serum örnekler kullanmayın." gibi: tip değil, uyarı
            continue
        ilk, _, kalan = satir.partition('. ') if '. ' in satir else (satir.rstrip('.'), '', '')
        ilk = ilk.rstrip('.')
        if ilk.startswith('Plazma:'):
            tip = ilk.split(':', 1)[1].strip()
            tip = tip[0].upper() + tip[1:]
            tipler.append(tip if 'plazma' in tip.lower() else f'Plazma ({tip})')
        elif ':' in ilk[:30]:
            bas, sag = ilk.split(':', 1)
            tipler.append(bas.strip())
            if sag.strip() and not re.fullmatch(r'\s*Standart numune tüplerini kullanarak serum alın\.?', sag):
                notlar.append(satir)
                kalan = ''
        else:
            tipler.append(ilk)
        if kalan.strip():
            notlar.append(kalan.strip())
    metin = ' '.join(re.sub(r'^\d{1,2}$', '', s) for _, s in duz).replace('\x00', '\x01')
    cumleler = [c for parca in metin.split('\x01') for c in cumlelere_bol(parca)]
    for c in cumleler:
        if c.startswith(KALIP_CUMLE) or c.startswith(('tüplerinin', 'mevcut tüm', 'toplama sistemleri', 'materyaller', 'sistemleri)', 'bulunmuştur', 'kullanın', 'referans literatüre', 'sıcaklıklar/zaman', 'stabilite kriterlerini', 'çalışmalarını', 'etkileşimler bölümüne')):
            continue
        if any(k in c for k in ('tüp', 'üretici', 'sadece uygun')) and len(c) < 40:
            continue
        if len(c) < 20 or re.fullmatch(r'\S+\):?[\d,]*', c):  # satır bölünmesinden kalan parça
            continue
        notlar.append(c)
    return tipler, stabilite, notlar, orijinal_stab


def baslik_tipi(baslik):
    if baslik and baslik.startswith('\x02'):
        return baslik
    """'Serumda/plazmada' -> 'Serum/plazma', 'Heparinli plazmada' -> 'Heparinli plazma'.
    Başlık kelimesi kelimesine korunur, sadece -da/-de eki atılır."""
    if not baslik:
        return None
    b = baslik.strip()
    b = re.sub(r'\b(Serum|serum)da\b', r'\1', b)
    b = re.sub(r'\b(Plazma|plazma)da\b', r'\1', b)
    b = re.sub(r'\b(İdrar|idrar)da\b', r'\1', b)
    b = re.sub(r'^BOS içinde$', 'BOS', b)
    b = re.sub(r'^Serum veya plazma$', 'Serum/plazma', b)
    b = b.replace('Serum/plazma', 'Serum/plazma')
    return b[0].upper() + b[1:]


def stab_satiri(s, baslik, sayfa, stabilite, supheler):
    bulunan = list(STAB_DEGER.finditer(s))
    if not bulunan:
        supheler.append(f'Stabilite satırı çözümlenemedi (s. {sayfa}): "{s}"')
        return
    for i, m in enumerate(bulunan):
        son = bulunan[i + 1].start() if i + 1 < len(bulunan) else len(s)
        kalan = s[m.end():son].strip()
        kalan_temiz = re.sub(r'^[\d,]+$', '', kalan)  # dipnot numaraları
        if kalan_temiz:
            supheler.append(f'Stabilite satırında ek ifade var (s. {sayfa}): "{s}"')
        sure = f'{m.group(3)} {m.group(4)}'
        if m.group(2):
            kalan_temiz = (m.group(2) + ' ' + kalan_temiz).strip()
        if kalan_temiz in ('veya', 've'):
            kalan_temiz = ''
        stabilite.append({
            'numuneTipi': baslik_tipi(baslik),
            'sicaklik': sicaklik_yaz(m.group(1)),
            'grup': grup(m.group(1)),
            'sure': sure,
            'kosul': kalan_temiz,
            'sayfa': sayfa,
        })


# ------------------------------------------------------------------ HIL bölümü
def paragraflar(blok):
    """Sınırlamalar bölümünü alt başlıklara (Serum/plazma, İdrar, BOS) ve 'Anahtar:' paragraflarına böler."""
    alt = 'genel'
    gruplar = {alt: []}
    for p, s in blok:
        s2 = sade(s)
        if s2 in HIL_ALT_BASLIK:
            alt = s2
            gruplar.setdefault(alt, [])
            continue
        gruplar[alt].append((p, s2))
    sonuc = []
    for alt, satirlar in gruplar.items():
        metin, sayfa_harita = '', []
        for p, s in satirlar:
            if metin:
                metin += ' '
            sayfa_harita.append((len(metin), p))
            metin += s
        parcalar = re.split(r'(?<=[.)\d])\s+(?=(?:[A-ZÇĞİÖŞÜγα][\w‑\-]*(?: [\w‑\-]+){0,3}(?: \([^)]{1,25}\))?\d*(?:,\d+)*:))', metin)
        poz = 0
        for parca in parcalar:
            i = metin.find(parca, poz)
            poz = i + len(parca)
            sayfa = max([p for (o, p) in sayfa_harita if o <= i] or [satirlar[0][0] if satirlar else None])
            m = re.match(r'^([^:]{1,60}?)(\d+(?:,\d+)*)?:(\d+(?:,\d+)*(?=\s))?\s*(.*)$', parca, re.S)
            if m:
                anahtar = m.group(1).strip()
                govde = m.group(4).strip()
            else:
                anahtar, govde = '', parca
            sonuc.append(dict(alt=alt, anahtar=anahtar, govde=govde, tam=parca.strip(), sayfa=sayfa))
    return sonuc


def sayi(s):
    return float(s) if '.' in s else int(s)


def hemoliz_coz(g):
    m = re.search(r'H indeksi (\d+) olana kadar belirgin etkileşim yok \(yaklaşık hemoglobin konsantrasyonu: ([\d.]+) µmol/L (?:veya |\()([\d.]+) mg/dL\)?\)', g)
    if m:
        return {'durum': 'limit', 'indexLimit': sayi(m.group(1)),
                'yaklasikKonsantrasyon': {'deger': sayi(m.group(3)), 'birim': 'mg/dL', 'madde': 'hemoglobin'}}
    m = re.search(r'H indeksi (\d+) olana kadar belirgin etkileşim yok', g)
    if m:
        return {'durum': 'limit', 'indexLimit': sayi(m.group(1))}
    m = re.search(r'([\d.]+) µmol/L veya ([\d.]+) mg/dL hemoglobin konsantrasyonuna kadar belirgin etkileşim yok', g) or \
        re.search(r'Hemoglobin konsantrasyonu ([\d.]+) µmol/L veya ([\d.]+) mg/dL olana kadar belirgin etkileşim yok', g)
    if m:
        return {'durum': 'limit', 'konsantrasyonLimit': {'deger': sayi(m.group(2)), 'birim': 'mg/dL', 'madde': 'Hemoglobin'}}
    return None


def lipemi_coz(g, anahtar):
    madde = 'doğal lipemi' if 'doğal' in anahtar else ('Intralipid' if 'Intralipid' in anahtar else None)
    m = re.search(r'L indeksi (\d+) olana kadar belirgin etkileşim yok', g)
    if m:
        r = {'durum': 'limit', 'indexLimit': sayi(m.group(1))}
        if madde:
            r['madde'] = madde
        return r
    return None


def ikter_coz(g):
    m = re.search(r'Konjuge (?:bilirubin )?ve konjuge olmayan bilirubin için I indeksi (\d+) olana kadar belirgin etkileşim yok \(yaklaşık konjuge ve konjuge olmayan bilirubin konsantrasyonu: (?:([\d.]+) µmol/L (?:veya |\()([\d.]+) mg/dL\)?|([\d.]+) mg/dL veya ([\d.]+) µmol/L)\)', g)
    if m:
        mg = m.group(3) or m.group(4)
        return {'durum': 'limit', 'indexLimit': sayi(m.group(1)),
                'yaklasikKonsantrasyon': {'deger': sayi(mg), 'birim': 'mg/dL', 'madde': 'konjuge ve ankonjuge bilirubin'}}
    m = re.search(r'I indeksi konjuge bilirubin için (\d+) ve konjuge olmayan bilirubin için (\d+) olana kadar belirgin etkileşim yok \(yaklaşık konjuge bilirubin konsantrasyonu: ([\d.]+) µmol/L veya ([\d.]+) mg/dL(?:;| ve) yaklaşık konjuge olmayan bilirubin konsantrasyonu: ([\d.]+) µmol/L veya ([\d.]+) mg/dL\)', g)
    if m:
        return {'durum': 'limit',
                'konjuge': {'indexLimit': sayi(m.group(1)), 'yaklasikKonsantrasyon': {'deger': sayi(m.group(4)), 'birim': 'mg/dL', 'madde': 'konjuge bilirubin'}},
                'ankonjuge': {'indexLimit': sayi(m.group(2)), 'yaklasikKonsantrasyon': {'deger': sayi(m.group(6)), 'birim': 'mg/dL', 'madde': 'ankonjuge bilirubin'}}}
    m = re.search(r'([\d.]+) µmol/L veya ([\d.]+) mg/dL konjuge bilirubin konsantrasyonuna kadar belirgin etkileşim yok', g) or \
        re.search(r'Konjuge edilmiş bilirubin konsantrasyonu ([\d.]+) µmol/L veya ([\d.]+) mg/dL olana kadar belirgin etkileşim yok', g)
    if m:
        return {'durum': 'limit', 'konsantrasyonLimit': {'deger': sayi(m.group(2)), 'birim': 'mg/dL', 'madde': 'Konjuge bilirubin'}}
    return None


ALAN_ANAHTAR = {
    'hemoliz': re.compile(r'^(Hemoliz|Yenidoğanlarda hemoliz)'),
    'lipemi': re.compile(r'^Lipemi'),
    'ikter': re.compile(r'^İkter'),
}


def hil_bolumu(blok, kisa, numune_tipleri, supheler):
    pars = paragraflar(blok)
    altlar = []
    for p in pars:
        if p['alt'] not in altlar:
            altlar.append(p['alt'])
    # Asıl (kartta gösterilecek) bölüm: 'genel' içinde HIL varsa o, yoksa Serum/plazma, yoksa ilk alt bölüm
    def hil_var(a):
        return any(ALAN_ANAHTAR[k].match(p['anahtar']) for p in pars if p['alt'] == a for k in ALAN_ANAHTAR)
    asil = next((a for a in ['genel', 'Serum/plazma', 'Serum ve plazma', 'Serum/Plazma', 'Serum', 'Plazma'] if a in altlar and hil_var(a)), None)
    if asil is None:
        asil = next((a for a in altlar if hil_var(a)), 'genel')
    sonuc, orijinal, sayfalar = {}, {}, set()
    for alan, kalip in ALAN_ANAHTAR.items():
        ilgili = [p for p in pars if kalip.match(p['anahtar'])]
        orijinal[alan] = [((p['alt'] + ': ') if p['alt'] != 'genel' else '') + p['tam'] for p in ilgili]
        asil_par = [p for p in ilgili if p['alt'] == asil]
        diger = [p for p in ilgili if p['alt'] != asil]
        for p in ilgili:
            sayfalar.add(p['sayfa'])
        if not asil_par:
            sonuc[alan] = {'durum': 'belirtilmemis'}
        else:
            # Birden fazla paragraf (örn. CREJ2/SCRE2, yenidoğan): kısa adla eşleşeni veya ilk standart olanı seç
            secilen = None
            for p in asil_par:
                if re.search(r'\((.*?)\)', p['anahtar']) and alan != 'lipemi':
                    if kisa.replace('-', '') in p['anahtar'].replace('-', '').replace('‑', ''):
                        secilen = p
                        break
                elif alan == 'hemoliz' and p['anahtar'].startswith('Yenidoğan'):
                    continue
                elif secilen is None:
                    secilen = p
            if secilen is None:
                secilen = asil_par[0]
            cozucu = {'hemoliz': hemoliz_coz, 'lipemi': lambda g: lipemi_coz(g, secilen['anahtar']), 'ikter': ikter_coz}[alan]
            r = cozucu(secilen['govde'])
            if r is None:
                r = {'durum': 'metin', 'not': [secilen['govde']]}
                supheler.append(f'{alan.capitalize()} cümlesi standart kalıba uymuyor, metin aynen alındı (s. {secilen["sayfa"]}).')
            else:
                # limit cümlesinden sonra gelen ek cümleler (etki yönü vb.) aynen not olarak eklenir
                ek = [c for c in cumlelere_bol(secilen['govde'])[1:]
                      if not c.startswith(('L indeksi (bulanıklığa karşılık gelir)', 'yaklaşık'))]
                if ek:
                    r['not'] = ek
            for p in asil_par:
                if p is not secilen:
                    r.setdefault('not', []).append(p['tam'])
                    supheler.append(f'{alan.capitalize()} için birden fazla paragraf var; ilki/kısa adla eşleşeni kullanıldı, diğeri nota eklendi: "{p["anahtar"]}".')
            for p in diger:
                r.setdefault('not', []).append(p['alt'] + ': ' + p['tam'])
            if diger:
                supheler.append(f'{alan.capitalize()} için başka numune tipine ({", ".join(sorted({p["alt"] for p in diger}))}) ait limit var; nota eklendi.')
            if asil != 'genel':
                r.setdefault('kapsam', asil)
            sonuc[alan] = r
    for r in sonuc.values():
        if r.get('not'):
            r['not'] = [dipnot_temizle(n) for n in r['not']]
    return sonuc, orijinal, sorted(s for s in sayfalar if s)


# ------------------------------------------------------------------ ACN
def acn_bul(satirlar):
    out, ac = [], False
    for _, s in satirlar:
        s = sade(s)
        if re.search(r'cobas c 502 analizörü için', s):
            ac = True
            continue
        if ac:
            m = re.match(r'^(\S+): ACN (\d+)(.*)$', s)
            if m:
                ek = m.group(3).strip(' :')
                out.append({'ad': m.group(1), 'acn': m.group(2), 'aciklama': ek})
                continue
            if out:
                break
    return out


# ------------------------------------------------------------------ ana akış
def isle(yol, belge):
    sup = []
    kisa = belge['kisaAd']
    numune_blok = bolum(belge['satirlar'], r'^Örnek toplama ve hazırlama', r'^Kit içinde bulunan malzemeler')
    if not numune_blok:
        sup.append('"Örnek toplama ve hazırlama" bölümü bulunamadı.')
    tipler, stab, notlar, orj_stab = numune_bolumu(numune_blok, sup)
    if not stab:
        sup.append('Stabilite bilgisi bulunamadı.')
    # Bölümde geçen tüm "... °C'de N gün" ifadeleri sayılır; çıkarılandan fazlaysa kaçırılan satır olabilir
    blok_metni = sade(' '.join(s for _, s in numune_blok))
    toplam = len(STAB_DEGER.findall(blok_metni))
    if toplam != len(stab):
        sup.append(f'Numune bölümünde {toplam} sıcaklık/süre ifadesi var, {len(stab)} stabilite satırı çıkarıldı; kontrol edin.')
    # Başlıksız "Stabilite:" satırları tüm listelenen numune tiplerine aittir
    for s in stab:
        nt = s['numuneTipi']
        if nt and nt.startswith('\x02'):
            onceki = tipler[:int(nt[1:])] or tipler
            g = ', '.join(onceki) if onceki else 'Belirtilen numuneler'
            if len(onceki) > 1 and all(t.startswith('Serum') or 'plazma' in t.lower() for t in onceki) and any(t.startswith('Serum') for t in onceki):
                g = 'Serum ve plazma'
            s['numuneTipi'] = g
    hil_blok = bolum(belge['satirlar'], r'^Sınırlamalar\s*[-–]\s*etkileşim', r'^(GEREKLİ İŞLEM|Hassasiyet|Sınırlar ve aralıklar|Ölçüm aralığı|Spesifik performans)')
    if not hil_blok:
        sup.append('"Sınırlamalar - etkileşim" bölümü bulunamadı.')
    hil, orj_hil, hil_sayfa = hil_bolumu(hil_blok, kisa, tipler, sup)
    acnler = acn_bul(belge['satirlar'])
    if not acnler:
        sup.append('c 502 ACN bulunamadı.')
    stab_sayfa = sorted({s['sayfa'] for s in stab})
    for s in stab:
        s.pop('sayfa', None)
    sayfa_metni = []
    if stab_sayfa:
        sayfa_metni.append('stabilite s. ' + ', '.join(map(str, stab_sayfa)))
    if hil_sayfa:
        sayfa_metni.append('HIL s. ' + ', '.join(map(str, hil_sayfa)))
    for alan in ('hemoliz', 'lipemi', 'ikter'):
        if hil[alan]['durum'] == 'belirtilmemis':
            sup.append(f'{alan.capitalize()} bilgisi method sheet\'te bulunamadı (belirtilmemiş olarak işaretlendi).')
    kayit = {
        'id': f'{kisa}-c502',
        'kisaAd': kisa,
        'tamAd': belge['tamAd'],
        'cihaz': 'c 502',
        'acn': '; '.join(a['acn'] + (f' ({a["ad"]})' if a['ad'] != kisa else '') for a in acnler) or None,
        'acnDetay': acnler,
        'numuneTipleri': tipler,
        'stabilite': stab,
        'hemolizYasak': False,
        'hemoliz': hil['hemoliz'],
        'lipemi': hil['lipemi'],
        'ikter': hil['ikter'],
        'biotin': None,
        'digerNotlar': [dipnot_temizle(n) for n in notlar],
        'kaynak': {
            'dosya': os.path.basename(yol),
            'belgeNo': belge['docid'],
            'versiyon': f'V {belge["versiyon"]}',
            'tarih': belge['tarih'],
            'dil': belge['dil'],
            'sayfa': '; '.join(sayfa_metni),
        },
        'orijinalMetin': {
            'stabilite': orj_stab,
            'hemoliz': orj_hil['hemoliz'],
            'lipemi': orj_hil['lipemi'],
            'ikter': orj_hil['ikter'],
            'diger': list(notlar),
        },
        'dogrulandi': False,
    }
    return kayit, sup


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pdf_klasoru')
    ap.add_argument('--cikti', default=os.path.join(KOK, 'data', 'testler.json'))
    a = ap.parse_args()

    os.makedirs(os.path.join(BURASI, 'cikti'), exist_ok=True)
    envanter, belgeler = [], {}
    for ad in sorted(os.listdir(a.pdf_klasoru)):
        if not ad.lower().endswith('.pdf'):
            continue
        yol = os.path.join(a.pdf_klasoru, ad)
        b = belge_oku(yol)
        kapsam = cihaz_kapsami(b['ham'])
        e = {'dosya': ad, 'kisaAd': b['kisaAd'], 'tamAd': b['tamAd'], 'versiyon': b['versiyon'],
             'tarih': b['tarih'], 'dil': b['dil'], 'cihaz': kapsam, 'durum': None}
        envanter.append(e)
        if kapsam not in ('c 502', 'e 801'):
            e['durum'] = f'elendi: cihaz {kapsam}'
            continue
        belgeler.setdefault((kapsam, b['kisaAd']), []).append((b['tarih'] or '', yol, b, e))

    kayitlar, supheli = [], {}
    for kisa, liste in sorted(belgeler.items()):
        liste.sort(key=lambda x: x[0])
        for _, _, _, e in liste[:-1]:
            e['durum'] = f'elendi: daha yeni sürüm var ({liste[-1][3]["dosya"]})'
        _, yol, b, e = liste[-1]
        e['durum'] = 'kullanıldı'
        kayit, sup = elecsys.isle(yol, b, dipnot_temizle) if kisa[0] == 'e 801' else isle(yol, b)
        kayitlar.append(kayit)
        if sup:
            supheli[kayit['id']] = sup

    manuel_yol = os.path.join(BURASI, 'manuel.json')
    if os.path.exists(manuel_yol):
        manuel = json.load(open(manuel_yol, encoding='utf-8'))
        for k in kayitlar:
            d = manuel.get('duzeltmeler', {}).get(k['id'])
            if d:
                for alan, deger in d.get('alanlar', {}).items():
                    k[alan] = deger
                for bas in d.get('notCikar', []):
                    k['digerNotlar'] = [n for n in k['digerNotlar'] if not n.startswith(bas)]
                    k['orijinalMetin']['diger'] = [n for n in k['orijinalMetin']['diger'] if not n.startswith(bas)]
                k['elleDuzenleme'] = d['gerekce']
                supheli.setdefault(k['id'], []).append('ELLE DÜZENLENDİ: ' + d['gerekce'])

    # Daha önce lab tarafından doğrulanmış kayıtlar, kaynak belge ve içerik değişmediyse doğrulanmış kalır
    if os.path.exists(a.cikti):
        try:
            eski = {t['id']: t for t in json.load(open(a.cikti, encoding='utf-8')).get('testler', [])}
        except (ValueError, KeyError):
            eski = {}
        for k in kayitlar:
            e = eski.get(k['id'])
            if e and e.get('dogrulandi'):
                ayni = {x: v for x, v in e.items() if x != 'dogrulandi'} == {x: v for x, v in k.items() if x != 'dogrulandi'}
                k['dogrulandi'] = ayni
                if not ayni:
                    supheli.setdefault(k['id'], []).append('Daha önce doğrulanmıştı ama veri değişti; yeniden doğrulanmalı.')

    veri = {
        'meta': {
            'ornekVeri': False,
            'sonGuncelleme': datetime.date.today().isoformat(),
            'kaynakNotu': 'Türkçe Roche method sheet\'leri (2015–2021 tarihli). e 801 testleri cobas e 411/601/602 için yazılmış Elecsys belgelerinden alındı. Lab, bilgilerin güncel olduğunu bildirdi.',
            'testSayisi': len(kayitlar),
        },
        'testler': kayitlar,
    }
    with open(a.cikti, 'w', encoding='utf-8') as f:
        json.dump(veri, f, ensure_ascii=False, indent=1)
    with open(os.path.join(BURASI, 'cikti', 'envanter.json'), 'w', encoding='utf-8') as f:
        json.dump(envanter, f, ensure_ascii=False, indent=1)
    with open(os.path.join(BURASI, 'cikti', 'supheli.json'), 'w', encoding='utf-8') as f:
        json.dump(supheli, f, ensure_ascii=False, indent=1)
    print(f'{len(kayitlar)} test yazıldı, {len(supheli)} test şüpheli listesinde.')


if __name__ == '__main__':
    main()
