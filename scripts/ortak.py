"""PDF okuma ve ortak yardımcılar (cikar.py, kontrol.py, rapor.py kullanır)."""
import re
import unicodedata

import pdfplumber

TIRE = '\u2011\u2010\u2012\u2013\u2014\u2212'  # PDF'teki farklı tire karakterleri


def sade(s):
    """Karşılaştırma için metni sadeleştirir: tireleri '-', boşlukları tek yapar."""
    s = unicodedata.normalize('NFC', s)
    for t in TIRE:
        s = s.replace(t, '-')
    s = s.replace('μ', 'µ').replace('\u00a0', ' ')
    return re.sub(r'\s+', ' ', s).strip()


def _alt_indisleri_hizala(chars):
    """K2-EDTA'daki '2' gibi küçük alt/üst indis karakterlerini bir önceki karakterin satırına taşır.
    Böylece 'K2-EDTA' tek parça okunur (yoksa '2' ayrı satıra düşer)."""
    out = []
    for i, c in enumerate(chars):
        c = dict(c)
        if i and c['size'] < chars[i - 1]['size'] * 0.8 and abs(c['top'] - chars[i - 1]['top']) < 6 \
                and -2 <= c['x0'] - chars[i - 1]['x1'] < 2:
            for k in ('top', 'bottom', 'doctop', 'y0', 'y1'):
                if k in chars[i - 1]:
                    c[k] = chars[i - 1][k]
        out.append(c)
    return out


def sutunlar(yol):
    """Her sayfayı sol ve sağ sütun olarak okur. [(sayfa_no, [satırlar])] döner."""
    from pdfplumber.utils import extract_text
    out = []
    with pdfplumber.open(yol) as pdf:
        for n, p in enumerate(pdf.pages, 1):
            orta = p.width / 2
            chars = _alt_indisleri_hizala(p.chars)
            for x0, x1 in ((0, orta), (orta, p.width)):
                cs = [c for c in chars if x0 <= (c['x0'] + c['x1']) / 2 < x1]
                t = extract_text(cs, x_tolerance=1.5, y_tolerance=3) or ''
                out.append((n, t.split('\n')))
    return out


def belge_oku(yol):
    """PDF'i okur; başlık/altlık satırlarını temizler.
    Döner: dict(docid, kisaAd, tamAd, tarih, versiyon, dil, satirlar=[(sayfa, satır)], ham=metin)"""
    cols = sutunlar(yol)
    with pdfplumber.open(yol) as pdf:
        # başlık satırları sayfa genişliğinde olduğundan sütunlara bölünmeden okunur
        ilk = [s.strip() for s in (pdf.pages[0].extract_text(x_tolerance=1.5, y_tolerance=3) or '').split('\n') if s.strip()]
    docid, kisa, tam = ilk[0], ilk[1], ilk[2]
    # Elecsys belgelerinde başlığın yanında analizör listesi durur ("MODULAR ANALYTICS E170", "cobas e 411");
    # o durumda tam ad başlığın kendisidir ("Elecsys TSH"), kısa ad "Elecsys " olmadan ("TSH").
    elecsys = bool(re.match(r'(MODULAR ANALYTICS|cobas e |Elecsys 2010)', tam))
    if elecsys:
        tam = kisa
        kisa = re.sub(r'^Elecsys\s+', '', kisa)
    tam_parca = [s.strip() for s in cols[0][1] if s.strip()][2]  # sütun okumasında kesik hali (temizlik için)
    ham = '\n'.join('\n'.join(l) for _, l in cols)
    m = re.search(r'(20\d\d-\d\d), V ([\d.]+) (\w+)', ham)
    tarih, versiyon, dil = (m.group(1), m.group(2), m.group(3)) if m else (None, None, None)
    satirlar = []
    for sayfa, lines in cols:
        for s in lines:
            s = s.strip()
            if not s:
                continue
            if s in (docid, kisa, tam, tam_parca) or (len(s) > 10 and tam.startswith(s)) or (len(s) > 6 and tam.endswith(s) and s != tam):
                continue
            # sayfa numarası başlığın kesik haline yapışabilir: "5 Elecsys Progesterone"
            m2 = re.fullmatch(r'\d{1,2} (.+)', s)
            if m2 and len(m2.group(1)) > 6 and tam.startswith(m2.group(1)):
                continue
            if re.fullmatch(r'\d+ ?/|/ ?\d+|\d+ ?/ ?\d+', s):
                continue
            if re.fullmatch(r'20\d\d-\d\d, V [\d.]+ \w+( \d+ ?/)?', s):
                continue
            # altlık bazen satırın sonuna yapışır: "... 2019-03, V 5.0 Türkçe 3 /"
            s = re.sub(r'\s*20\d\d-\d\d, V [\d.]+ Türkçe\s*\d* ?/?\s*$', '', s)
            if s:
                satirlar.append((sayfa, s))
    return dict(docid=docid, kisaAd=kisa, tamAd=tam, tarih=tarih, versiyon=versiyon, dil=dil,
                satirlar=satirlar, ham=ham, elecsys=elecsys)


def cihaz_kapsami(ham):
    bas = ham[:4000]
    if 'COBAS INTEGRA' in bas:
        return 'COBAS INTEGRA'
    if re.search(r'c 501/502|cobas c 502', bas):
        return 'c 502'
    if 'cobas c 503' in bas:
        return 'c 503'
    if 'cobas e 801' in bas or 'e 801' in bas:
        return 'e 801'
    # Elecsys belgeleri (e 411 / e 601 / e 602, bazen MODULAR E170). Lab bu belgeleri e 801 için
    # kullanıyor (2026-12-21 kararı); sitede "e 801" olarak gösterilir.
    if re.search(r'cobas e (411|601|602)', bas):
        return 'e 801'
    return 'bilinmiyor'


def belge_cihazlari(ham):
    """Belgenin ilk sayfasında adı geçen analizörler (kaynak satırı için)."""
    bas = ham[:4000]
    adlar = ['MODULAR ANALYTICS E170', 'cobas e 411', 'cobas e 601', 'cobas e 602', 'cobas e 801']
    return [a for a in adlar if a in bas]
