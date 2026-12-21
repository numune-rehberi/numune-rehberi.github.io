#!/usr/bin/env python3
"""data/testler.json'daki her değerin ilgili PDF'te gerçekten geçtiğini kontrol eder.

Kullanım:
    python3 -I scripts/kontrol.py <pdf_klasoru> [--veri data/testler.json]

İki bağımsız okuma kullanılır:
  1) pdfplumber (sütun bazlı, cikar.py ile aynı okuma)
  2) pdftotext (poppler) - farklı bir program; değer iki okumada da bulunmalı.
Her stabilite satırı için sıcaklık ve süre AYNI ifadede ("15-25 °C'de 7 gün") aranır.
HIL limitleri anahtar kelimeyle birlikte aranır ("H indeksi 90").
Sonuç: scripts/cikti/kontrol.json ve ekrana özet. Hata varsa çıkış kodu 1.
"""
import argparse
import json
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ortak import belge_oku, sade  # noqa: E402

BURASI = os.path.dirname(os.path.abspath(__file__))
KOK = os.path.dirname(BURASI)


def pdftotext(yol):
    try:
        return subprocess.run(['pdftotext', '-raw', yol, '-'], capture_output=True, text=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return None


def say(n):
    """12 -> '12', 2.5 -> '2.5', 124.2 -> '124.2' (PDF'te ondalık ayırıcı nokta)."""
    return str(n)


def sicaklik_kalibi(s):
    s = s.replace('−', '-').replace('–', '-').replace(' °C', '').replace(' ', '')
    return re.escape(s).replace('\\-', '\\s*-\\s*')


def kontrol_et(kayit, metin1, metin2, orijinal_kaynak):
    hatalar, kontroller = [], 0
    m1, m2 = sade(metin1), sade(metin2) if metin2 else None

    def ara(kalip, aciklama):
        nonlocal kontroller
        kontroller += 1
        r = re.compile(kalip)
        bir = bool(r.search(m1))
        iki = bool(r.search(m2)) if m2 is not None else True
        if not (bir and iki):
            yer = 'iki okumada da yok' if not (bir or iki) else ('pdfplumber okumasında yok' if not bir else 'pdftotext okumasında yok')
            hatalar.append(f'{aciklama}: {yer}')

    for s in kayit.get('stabilite', []):
        sure = s['sure'].replace('> ', '>\\s*').replace('≥ ', '≥\\s*')
        tol = r'(?:\s*\(± ?\d+ ?°C\))?'
        ara(sicaklik_kalibi(s['sicaklik']) + r"\s*°C" + tol + r"\s*['’]?(?:de|da|te|ta)?" + tol + r"\s+(?:kapalı olarak\s+)?" + sure.replace(' ', r'\s+'),
            f'Stabilite "{s["numuneTipi"]} {s["sicaklik"]} {s["sure"]}"')

    def limit(o, harf, alan):
        if not o or o.get('durum') != 'limit':
            return
        if 'indexLimit' in o:
            ara(rf'{harf} indeksi {say(o["indexLimit"])}\b', f'{alan} {harf} index {o["indexLimit"]}')
        for k in ('konjuge', 'ankonjuge'):
            if k in o:
                ara(rf'{"konjuge" if k == "konjuge" else "konjuge olmayan"} bilirubin için {say(o[k]["indexLimit"])}\b', f'{alan} {k} I index {o[k]["indexLimit"]}')
                y = o[k].get('yaklasikKonsantrasyon')
                if y:
                    ara(rf'{re.escape(say(y["deger"]))} mg/dL', f'{alan} {k} yaklaşık {y["deger"]} mg/dL')
        y = o.get('yaklasikKonsantrasyon')
        if y:
            ara(rf'{re.escape(say(y["deger"]))} mg/dL', f'{alan} yaklaşık {y["deger"]} mg/dL')
        k = o.get('konsantrasyonLimit')
        if k:
            isaret = re.escape(k['isaret']) + r'\s*' if k.get('isaret') else ''
            if k.get('degerMetni') is not None and float(k['degerMetni']) != float(k['deger']):
                hatalar.append(f'{alan}: sayı ({k["deger"]}) ile PDF yazımı ({k["degerMetni"]}) uyuşmuyor')
            ara(rf'{isaret}{re.escape(k.get("degerMetni") or say(k["deger"]))} {re.escape(k["birim"])}', f'{alan} konsantrasyon limiti {k.get("isaret", "")}{k.get("degerMetni") or k["deger"]} {k["birim"]}')
            if k.get('diger'):
                ara(rf'{isaret}{re.escape(k["diger"])}', f'{alan} konsantrasyon limiti (diğer birim) {k["diger"]}')

    limit(kayit.get('hemoliz'), 'H', 'Hemoliz')
    limit(kayit.get('lipemi'), 'L', 'Lipemi')
    limit(kayit.get('ikter'), 'I', 'İkter')

    b = kayit.get('biotin')
    if b and b.get('limit'):
        lim = b['limit']
        ara(rf'(?i)biotin\w*\s*\(?[^)]{{0,40}}{re.escape(lim.get("isaret", ""))}\s*{re.escape(say(lim["deger"]))} ng/mL', f'Biotin limiti {lim["deger"]} ng/mL')
    if b and b.get('beklemeSuresi'):
        saat = re.search(r'en az (\d+) saat', b['beklemeSuresi']).group(1)
        ara(rf'Yüksek dozda biotin \(> 5 mg/gün\).{{0,120}}en az {saat} saat', f'Biotin bekleme süresi {saat} saat')
    for t in kayit.get('testKodlari', []):
        if t['tur'] == 'test numarası':
            ara(rf'cobas e 411 analizörü için: test numarası {t["kod"]}\b', f'e 411 test numarası {t["kod"]}')
        else:
            ara(rf'Aplikasyon Kod\s+Numarası {t["kod"]}\b', f'e 601/602 aplikasyon kodu {t["kod"]}')
    for a in kayit.get('acnDetay', []):
        ad = '\\s*-\\s*'.join(re.escape(x) for x in sade(a['ad']).split('-'))
        ara(rf'{ad}: ACN {a["acn"]}\b', f'ACN {a["acn"]} ({a["ad"]})')

    # Orijinal metin cümleleri, PDF metninde kelimesi kelimesine geçmeli (boşluklar hariç)
    duz1 = re.sub(r'\s+', '', sade(orijinal_kaynak))
    for alan, liste in (kayit.get('orijinalMetin') or {}).items():
        for cumle in (liste if isinstance(liste, list) else [liste]):
            kontroller += 1
            c = re.sub(r'^(İdrar|BOS|Serum/[Pp]lazma|Serum ve plazma|Serum|Plazma): ', '', cumle)
            c = re.sub(r'(?<=[a-zçğıöşü)])\.$', '', c)  # cümle sonu noktası dipnot numarasından ayrılmış olabilir
            if re.sub(r'\s+', '', sade(c)) not in duz1:
                hatalar.append(f'Orijinal metin ({alan}) PDF\'te birebir bulunamadı: "{cumle[:80]}…"')

    # Kaynak bilgisi
    k = kayit.get('kaynak', {})
    ara(re.escape(f'{k.get("tarih")}, {k.get("versiyon")}'), f'Kaynak sürüm/tarih "{k.get("tarih")}, {k.get("versiyon")}"')
    return hatalar, kontroller


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pdf_klasoru')
    ap.add_argument('--veri', default=os.path.join(KOK, 'data', 'testler.json'))
    a = ap.parse_args()
    veri = json.load(open(a.veri, encoding='utf-8'))
    sonuc, toplam_kontrol, toplam_hata = {}, 0, 0
    for kayit in veri['testler']:
        yol = os.path.join(a.pdf_klasoru, kayit['kaynak']['dosya'])
        if not os.path.exists(yol):
            sonuc[kayit['id']] = ['PDF bulunamadı: ' + kayit['kaynak']['dosya']]
            toplam_hata += 1
            continue
        b = belge_oku(yol)
        metin1 = ' '.join(s for _, s in b['satirlar']) + ' ' + b['ham']
        orijinal_kaynak = ' '.join(s for _, s in b['satirlar'] if not re.fullmatch(r'\d{1,2}', s))
        hatalar, n = kontrol_et(kayit, metin1, pdftotext(yol), orijinal_kaynak)
        toplam_kontrol += n
        toplam_hata += len(hatalar)
        if hatalar:
            sonuc[kayit['id']] = hatalar
    os.makedirs(os.path.join(BURASI, 'cikti'), exist_ok=True)
    with open(os.path.join(BURASI, 'cikti', 'kontrol.json'), 'w', encoding='utf-8') as f:
        json.dump({'kontrolSayisi': toplam_kontrol, 'hataSayisi': toplam_hata, 'hatalar': sonuc}, f, ensure_ascii=False, indent=1)
    print(f'{len(veri["testler"])} test, {toplam_kontrol} kontrol, {toplam_hata} hata.')
    for k, v in sonuc.items():
        print('==', k)
        for h in v:
            print('   -', h)
    sys.exit(1 if toplam_hata else 0)


if __name__ == '__main__':
    main()
