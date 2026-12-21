"""Elecsys (immünoassay) method sheet'lerinden numune stabilitesi, HIL ve biotin bilgisini çıkarır.

cikar.py tarafından çağrılır. Elecsys belgeleri c 502 belgelerinden farklı yazılır:
  - Stabilite cümle halindedir: "20-25 °C'de 8 saat, 2-8 °C'de 5 gün, -20 °C (± 5 °C)'de 24 hafta stabildir."
  - HIL tek cümledir: "Test çalışması, ikterus (bilirubin < 701 µmol/L veya < 41 mg/dL), hemoliz (Hb < ...),
    lipemi (İntralipid < 1500 mg/dL) ve biotinden (< 102 nmol/L veya < 25 ng/mL) etkilenmez."
    ya da tablo halindedir: "Bilirubin ≤ 1129 µmol/L veya ≤ 66 mg/dL  Hemoglobin ≤ ... mg/dL ..."
  - Cihaz test kodu e 411 "test numarası", e 601/602 "Aplikasyon Kod Numarası" olarak yazılır.

Kural: hiçbir değer tahmin edilmez. Kalıba uymayan bilgi "metin" olarak alınır ve test şüpheli listesine girer.
"""
import os
import re

from ortak import belge_cihazlari, sade

# "-20 °C (± 5 °C)'de 3 ay", "-20 °C'de (± 5 °C) 90 gün", "2-8 °C'de 7 gün", "-20 °C'de en az 1 ay"
TOL = r'(?:\s*\(± ?\d+ ?°C\))?'
STAB = re.compile(r'(-?\d+(?:\s*-\s*\d+)?)\s*°C' + TOL + r"\s*['’]?(?:de|da)" + TOL +
                  r'\s+((?:en az|> ?|≥ ?)\s*)?(\d+(?:[.,]\d+)?)\s*(saat|gün|hafta|ay|yıl)')
DONDURMA = re.compile(r'^(Sadece bir (?:kez|kere) dondurun|Numuneler (?:\d+|iki|üç|bir) (?:kez|kere) dondurulabilir)')

KALIP = (
    'Sadece aşağıda listelenen', 'Kriter:', 'Listelenen numune tipleri', 'Çeşitli üreticilerden',
    'Numuneleri primer tüplerde', 'Ölçümden önce', 'Olası buharlaşma', 'Numune stabilite iddiaları',
    'Laboratuvarı için spesifik', 'Testi yapmadan önce çökelti', 'Azid ile stabilize',
    'Standart numune alma tüpleri', 'kazanım +', 'korelasyon katsayısı', 'geri kazanım',
)

# Stabilite cümlesinin başındaki numune adı -> (numune tipi, ek koşul). Listede olmayan bir baş görülürse
# aynen alınır ve test şüpheli listesine girer.
ON_EK = [
    (r'^Canlı hastalar için ve donörün kalbi halen atıyorken alınan donör örnekleri için$', None,
     'Canlı hastalar ve kalbi atan donörler'),
    (r'^Kadavra örnekleri için$', None, 'Kadavra örnekleri'),
    (r'^Santrifüjlenmiş tükürük numunesi$', 'Tükürük', 'santrifüjlenmiş'),
    (r'^İdrar numunelerinin stabilitesi$', 'İdrar', ''),
    (r'^Sulandırılmış ekstraktın stabilitesi$', 'İdrar (sulandırılmış ekstrakt)', ''),
    (r'^Ayırma tüpleriyle alınan serumun stabilitesi$', 'Serum (ayırma tüpü)', 'tüp üreticisinin verilerini dikkate alın'),
    (r'^Serum$', 'Serum', ''),
    (r'^Plazma$', 'Plazma', ''),
]


def sayi(s):
    s = s.replace(',', '.')
    return float(s) if '.' in s else int(s)


def sicaklik_yaz(s):
    s = re.sub(r'\s+', '', s)
    m = re.fullmatch(r'(\d+)-(\d+)', s)
    if m:
        return f'{m.group(1)}–{m.group(2)} °C'
    return s.replace('-', '−') + ' °C'


def grup(s):
    s = re.sub(r'\s+', '', s)
    if re.fullmatch(r'(15|18|20)-25', s):
        return 'oda'
    if re.fullmatch(r'[24]-8', s):
        return 'buzdolabi'
    if s == '-20':
        return 'dondurucu'
    return 'diger'


def cumleler(metin):
    """Cümlelere böler. Cümle sonundaki dipnot numaraları ("stabildir.7 Sadece") ayrılır."""
    metin = re.sub(r'(?<=[a-zçğıöşü)])\.(\d{1,2}(?:,\d{1,2})*)\s+(?=[A-ZÇĞİÖŞÜ])', '. ', metin)
    return [c.strip() for c in re.split(r'(?<=[.])\s+(?=[A-ZÇĞİÖŞÜ0-9<≤≥])', metin) if c.strip()]


def blok_al(satirlar, bas_re, son_re):
    bas = next((i for i, (_, s) in enumerate(satirlar) if re.search(bas_re, s)), None)
    if bas is None:
        return []
    out = []
    for p, s in satirlar[bas + 1:]:
        if re.search(son_re, s):
            break
        if re.fullmatch(r'\d{1,2}', s):  # sayfa/dipnot numarası satırı
            continue
        out.append((p, sade(s)))
    return out


def sayfa_bul(blok, parca):
    """Bir cümlenin başladığı sayfa."""
    bas = re.sub(r'\s+', '', parca[:40])
    birlesik = ''
    for p, s in blok:
        birlesik += re.sub(r'\s+', '', s)
        if bas in birlesik:
            return p
    return blok[0][0] if blok else None


# ------------------------------------------------------------------ numune bölümü
def numune(blok, sup):
    metin = ' '.join(s for _, s in blok)
    cs = cumleler(metin)
    tipler, stab, notlar, orj, sayfalar = [], [], [], [], set()
    son_stab = []
    baglam = None  # "Serum ve plazma:", "Tükürük:", "İdrar:" alt başlıklarından sonra gelen başsız stabilite cümleleri
    for c in cs:
        m = re.match(r'^(Serum ve plazma|Tükürük|İdrar):\s*(.*)$', c)
        if m:
            baglam = m.group(1)
            if m.group(1) == 'Serum ve plazma':
                c = m.group(2)
                if not c:
                    continue
        if any(c.startswith(k) or k in c[:60] for k in KALIP):
            # Tip cümlesi "Standart numune alma tüpleri ... alınan serum." kalıp sayılır ama tip olarak alınır
            if c.startswith('Standart numune alma tüpleri') and c.rstrip('.').endswith('serum'):
                tipler.append('Serum')
            continue
        bulunan = list(STAB.finditer(c))
        if bulunan:
            on = c[:bulunan[0].start()].strip().rstrip(':').strip()
            on = re.sub(r'^Stabilite:\s*', '', on)
            tip, kosul = (baglam if baglam in ('Tükürük', 'İdrar') else 'VARSAYILAN'), ''
            if on:
                # "Serum, Li-heparin, K2- ve K3-EDTA'lı plazma: D Vitamini (25-OH)" -> numune kısmı
                on_numune = on.split(':')[0].strip()
                for kal, t, k in ON_EK:
                    if re.match(kal, on_numune):
                        tip = t or 'VARSAYILAN'
                        kosul = k
                        break
                else:
                    tip = on_numune
                    if not re.search(r'(?i)serum|plazma', on_numune):
                        sup.append(f'Stabilite cümlesinin başı tanınmadı, numune tipi olarak aynen alındı: "{on_numune}".')
            satirlar = []
            for m in bulunan:
                on_ek = (m.group(2) or '').strip()
                sure = f'{sayi(m.group(3))} {m.group(4)}'
                if on_ek:
                    sure = f'{on_ek} {sure}'.replace('> ', '> ').replace('en az', 'en az')
                satirlar.append({'numuneTipi': tip, 'sicaklik': sicaklik_yaz(m.group(1)), 'grup': grup(m.group(1)),
                                 'sure': sure, 'kosul': kosul})
            if re.search(r'stabil (olduğu )?bulunmuştur', c):
                # "tam kan içinde oda sıcaklığında > 24 saat stabil olduğu bulunmuştur" gibi bilgi cümleleri
                notlar.append(c)
                continue
            stab.extend(satirlar)
            son_stab = satirlar
            orj.append(c)
            sayfalar.add(sayfa_bul(blok, c))
            continue
        if DONDURMA.match(c):
            for s in son_stab:
                if s['grup'] == 'dondurucu' or s['sicaklik'].startswith('−'):
                    s['kosul'] = (s['kosul'] + '; ' if s['kosul'] else '') + c.rstrip('.')
            if not any(s['grup'] == 'dondurucu' for s in son_stab):
                notlar.append(c)
            orj.append(c)
            continue
        if (re.search(r'(?:plazma|serum)\.?$', c) or re.search(r'plazma(?:nın yanı sıra| ve ayrıca)? .*tüpleri\.$', c)) \
                and not re.search(r'°C|kullanmayın|edilmelidir|gerekir|kullanılırsa|kullanılabilir', c):
            tipler.append(c.rstrip('.'))
            continue
        if re.match(r'^(Tükürük|İdrar):', c):
            tipler.append(c.split(':')[0])
            notlar.append(c)
            continue
        if re.match(r'^Stabilite:?$', c):
            continue
        notlar.append(c)
    # "Ayırma jeli içeren plazma tüplerinin yanı sıra Li-heparin, ... plazma" gibi uzun tip cümlesi aynen kalır
    tipler = list(dict.fromkeys(tipler))
    kan = [t for t in tipler if t not in ('Tükürük', 'İdrar')]
    varsayilan = 'Serum ve plazma' if any(t.startswith('Serum') for t in kan) and any('plazma' in t.lower() for t in kan) else (', '.join(kan) or 'Belirtilen numuneler')
    if any('NH -heparin' in t for t in tipler):
        sup.append('PDF metninde "NH -heparin" yazıyor (NH4\'teki 4 rakamı metin katmanında yok); aynen bırakıldı.')
    for s in stab:
        if s['numuneTipi'] == 'VARSAYILAN':
            s['numuneTipi'] = varsayilan
    toplam = len(STAB.findall(metin))
    bilgi = sum(len(STAB.findall(n)) for n in notlar)
    if toplam != len(stab) + bilgi:
        sup.append(f'Numune bölümünde {toplam} sıcaklık/süre ifadesi var, {len(stab)} stabilite satırı çıkarıldı; kontrol edin.')
    return tipler, stab, notlar, orj, sorted(p for p in sayfalar if p)


# ------------------------------------------------------------------ HIL ve biotin
LIM = r'([<≤])\s*([\d.]+)'


def kons(isaret, deger, birim, madde, alt=None):
    d = {'deger': sayi(deger), 'degerMetni': deger, 'birim': birim, 'madde': madde, 'isaret': isaret}
    if alt:
        d['diger'] = alt
    return d


def hil(blok, sup):
    metin = ' '.join(s for _, s in blok)
    cs = cumleler(metin)
    sonuc = {a: {'durum': 'belirtilmemis'} for a in ('hemoliz', 'lipemi', 'ikter')}
    orj = {a: [] for a in ('hemoliz', 'lipemi', 'ikter', 'biotin')}
    biotin = None
    yasak = False
    sayfalar = set()

    ana = next((c for c in cs if re.search(r'etkilenmez\.?$', c) and re.search(r'ikterus|hemoliz|lipemi|biotin', c)), None)
    if ana:
        sayfalar.add(sayfa_bul(blok, ana))
        kapsam = 'Serum ve plazma' if 'serum ve plazmada yapıldığında' in ana else None
        m = re.search(r'ikterus \((bilirubin(?: ditaurat)?) ' + LIM + r' µmol/L veya ' + LIM + r' mg/dL\)', ana)
        if m:
            sonuc['ikter'] = {'durum': 'limit', 'konsantrasyonLimit': kons(m.group(4), m.group(5), 'mg/dL', m.group(1).capitalize(), f'{m.group(3)} µmol/L')}
            orj['ikter'].append(ana)
        m = re.search(r'hemoliz \(Hb ' + LIM + r' mmol/L veya ' + LIM + r' (g/dL|mg/dL)(;[^)]*)?\)', ana)
        if m:
            sonuc['hemoliz'] = {'durum': 'limit', 'konsantrasyonLimit': kons(m.group(3), m.group(4), m.group(5), 'Hb', f'{m.group(2)} mmol/L')}
            if m.group(6):
                ek = m.group(6).lstrip('; ').strip()
                sonuc['hemoliz']['not'] = [ek[0].upper() + ek[1:] + '.']
                if re.search(r'analiz etmeyin|kullanmayın', ek):
                    yasak = True
            orj['hemoliz'].append(ana)
        m = re.search(r'lipemi \((İntralipid|Intralipid|trigliseridler) ' + LIM + r'(?: mmol/L veya ' + LIM + r')? mg/dL\)', ana)
        if m:
            isaret, deger = (m.group(4), m.group(5)) if m.group(4) else (m.group(2), m.group(3))
            alt = f'{m.group(3)} mmol/L' if m.group(4) else None
            madde = 'Intralipid' if 'ntralipid' in m.group(1) else 'Trigliserid'
            sonuc['lipemi'] = {'durum': 'limit', 'konsantrasyonLimit': kons(isaret, deger, 'mg/dL', madde, alt), 'madde': madde}
            orj['lipemi'].append(ana)
        m = re.search(r'biotin(?:den)? \(([^)]*)\)', ana)
        if m:
            ng = re.search(LIM + r' ng/mL', m.group(1))
            if ng:
                biotin = {'limit': {'deger': sayi(ng.group(2)), 'birim': 'ng/mL', 'isaret': ng.group(1)}}
                orj['biotin'].append(ana)
        if kapsam:
            for a in ('hemoliz', 'lipemi', 'ikter'):
                if sonuc[a]['durum'] == 'limit':
                    sonuc[a]['kapsam'] = kapsam
    else:
        # Tablo hali: "Bilirubin ≤ 1094 µmol/L veya ≤ 64 mg/dL Hemoglobin ≤ 0.621 mmol/L veya ≤ 1000 mg/dL ..."
        tablo = False
        m = re.search(r'Bilirubin ' + LIM + r' µmol/L veya ' + LIM + r' mg/dL', metin)
        if m:
            sonuc['ikter'] = {'durum': 'limit', 'konsantrasyonLimit': kons(m.group(3), m.group(4), 'mg/dL', 'Bilirubin', f'{m.group(2)} µmol/L')}
            orj['ikter'].append(m.group(0))
            tablo = True
        m = re.search(r'Hemoglobin ' + LIM + r' mmol/L veya ' + LIM + r' (g/dL|mg/dL)', metin)
        if m:
            sonuc['hemoliz'] = {'durum': 'limit', 'konsantrasyonLimit': kons(m.group(3), m.group(4), m.group(5), 'Hb', f'{m.group(2)} mmol/L')}
            orj['hemoliz'].append(m.group(0))
            tablo = True
        m = re.search(r'Intralipid ' + LIM + r' mg/dL', metin)
        if m:
            sonuc['lipemi'] = {'durum': 'limit', 'konsantrasyonLimit': kons(m.group(1), m.group(2), 'mg/dL', 'Intralipid'), 'madde': 'Intralipid'}
            orj['lipemi'].append(m.group(0))
            tablo = True
        m = re.search(r'Biotin ' + LIM + r' nmol/L veya ' + LIM + r' ng/mL', metin)
        if m:
            biotin = {'limit': {'deger': sayi(m.group(4)), 'birim': 'ng/mL', 'isaret': m.group(3)}}
            orj['biotin'].append(m.group(0))
            tablo = True
        if tablo:
            k = next((c for c in cs if c.startswith('Kriter:') or 'Kriter:' in c), None)
            sup.append('HIL limitleri tablo halinde ("Endojen maddeler" tablosu); satırların doğru eşleştiğini kontrol edin.')
            if k:
                kr = k[k.find('Kriter:'):]
                for a in ('hemoliz', 'lipemi', 'ikter'):
                    if sonuc[a]['durum'] == 'limit':
                        sonuc[a]['not'] = [kr]
            sayfalar.add(sayfa_bul(blok, 'Endojen madde'))

    # Hemoliz hakkında ayrıca yazılmış cümleler (limit yoksa "metin", yasak ifadesi varsa hemolizYasak)
    for c in cs:
        if c is ana or not re.search(r'(?i)hemoli', c):
            continue
        if re.search(r'test edilmemiştir', c):
            # "hemoliz, bilirubin, romatoid faktörlerden potansiyel endojen etkileşimler ... test edilmemiştir"
            for a in ('hemoliz', 'ikter'):
                if sonuc[a]['durum'] == 'belirtilmemis':
                    sonuc[a] = {'durum': 'metin', 'not': [c]}
                    orj[a].append(c)
            continue
        orj['hemoliz'].append(c)
        sayfalar.add(sayfa_bul(blok, c))
        h = sonuc['hemoliz']
        if h['durum'] == 'belirtilmemis':
            sonuc['hemoliz'] = h = {'durum': 'metin', 'not': []}
        h.setdefault('not', []).append(c)
        if re.search(r'analiz etmeyin|kullanmayın|kullanımı uygun değildir|kullanılmamalıdır', c):
            yasak = True
        if re.search(r'yükselt', c):
            h['etkiYonu'] = 'Sonucu yükseltebilir (method sheet ifadesi)'
    # Folate'te "hemoliz folat değerlerini önemli derecede yükseltebilir. Bu nedenle ... uygun değildir." iki cümle
    for c in cs:
        if re.search(r'hemolize numunelerin.*uygun değildir', c):
            yasak = True

    for a in ('hemoliz', 'lipemi', 'ikter'):
        if sonuc[a]['durum'] == 'metin':
            sup.append(f'{a.capitalize()} için sayısal limit yok, yalnızca açıklama var; kartta metin olarak gösterilir.')
        elif sonuc[a]['durum'] == 'belirtilmemis':
            sup.append(f'{a.capitalize()} bilgisi method sheet\'te bulunamadı (belirtilmemiş olarak işaretlendi).')
    if yasak and sonuc['hemoliz']['durum'] == 'limit':
        sup.append('Belgede hem hemoliz limiti hem de "hemolizli/görünür hemolizli numuneyi analiz etmeyin" ifadesi var; hemolizYasak işaretlendi, kontrol edin.')

    bekleme = next((c for c in cs if re.search(r'Yüksek dozda biotin', c)), None)
    if bekleme:
        orj['biotin'].append(bekleme)
        m = re.search(r'en az (\d+) saat', bekleme)
        biotin = biotin or {'limit': None}
        if m:
            biotin['beklemeSuresi'] = f'Yüksek doz biotin (> 5 mg/gün) alan hastada son dozdan sonra en az {m.group(1)} saat geçmeden numune alınmamalı.'
    if not biotin or not biotin.get('limit'):
        sup.append('Biotin limiti bulunamadı.')
    return sonuc, yasak, biotin, orj, sorted(p for p in sayfalar if p)


def test_kodlari(satirlar):
    metin = ' '.join(sade(s) for _, s in satirlar[:400])
    out = []
    m = re.search(r'cobas e 411 analizörü için: test numarası (\d+)', metin)
    if m:
        out.append({'cihaz': 'cobas e 411', 'tur': 'test numarası', 'kod': m.group(1)})
    m = re.search(r'cobas e 601 ve cobas e 602 analizörleri için: Aplikasyon Kod Numarası (\d+)', metin)
    if m:
        out.append({'cihaz': 'cobas e 601 / e 602', 'tur': 'Aplikasyon Kod Numarası', 'kod': m.group(1)})
    return out


def isle(yol, belge, dipnot_temizle):
    sup = []
    kisa = belge['kisaAd']
    nb = blok_al(belge['satirlar'], r'^Örnek toplama ve hazırlama', r'^Kit içinde bulunan malzemeler')
    if not nb:
        sup.append('"Örnek toplama ve hazırlama" bölümü bulunamadı.')
    tipler, stab, notlar, orj_stab, stab_sayfa = numune(nb, sup)
    if not stab:
        sup.append('Stabilite bilgisi bulunamadı.')
    hb = blok_al(belge['satirlar'], r'^Sınırlamalar\s*-\s*etkileşim', r'^(Sınırlar ve aralıklar|Ölçüm aralığı|Spesifik performans|Hassasiyet)')
    if not hb:
        sup.append('"Sınırlamalar - etkileşim" bölümü bulunamadı.')
    h, yasak, biotin, orj_hil, hil_sayfa = hil(hb, sup)
    kodlar = test_kodlari(belge['satirlar'])
    cihazlar = belge_cihazlari(belge['ham'])
    sayfa = []
    if stab_sayfa:
        sayfa.append('stabilite s. ' + ', '.join(map(str, stab_sayfa)))
    if hil_sayfa:
        sayfa.append('HIL s. ' + ', '.join(map(str, hil_sayfa)))
    for a in ('hemoliz', 'lipemi', 'ikter'):
        if 'not' in h[a]:
            h[a]['not'] = [dipnot_temizle(n) for n in h[a]['not']]
    kayit = {
        'id': re.sub(r'\s+', '', kisa) + '-e801',
        'kisaAd': kisa,
        'tamAd': belge['tamAd'],
        'cihaz': 'e 801',
        'acn': None,
        'testKodlari': kodlar,
        'numuneTipleri': tipler,
        'stabilite': stab,
        'hemolizYasak': yasak,
        'hemoliz': h['hemoliz'],
        'lipemi': h['lipemi'],
        'ikter': h['ikter'],
        'biotin': biotin,
        'digerNotlar': [dipnot_temizle(n) for n in notlar],
        'kaynak': {
            'dosya': os.path.basename(yol),
            'belgeNo': belge['docid'],
            'versiyon': f'V {belge["versiyon"]}',
            'tarih': belge['tarih'],
            'dil': belge['dil'],
            'sayfa': '; '.join(sayfa),
            'belgedekiCihazlar': ', '.join(cihazlar),
        },
        'orijinalMetin': {
            'stabilite': orj_stab,
            'hemoliz': orj_hil['hemoliz'],
            'lipemi': orj_hil['lipemi'],
            'ikter': orj_hil['ikter'],
            'biotin': orj_hil['biotin'],
            'diger': list(notlar),
        },
        'dogrulandi': False,
    }
    return kayit, sup
