#!/usr/bin/env python3
"""Kontrol raporundan kopyalanan listeye göre kayıtları doğrulandı olarak işaretler.

Kullanım:
    python3 -I scripts/dogrula.py liste.txt [--veri data/testler.json]

liste.txt, raporun en altındaki kutudan kopyalanan metindir ("DOĞRULANAN (..): ALTL-c502, ASTL-c502 ...").
Sadece listede adı geçen kayıtlar true yapılır; diğerlerine dokunulmaz. Bilinmeyen kimlikler ekrana yazılır.
"""
import argparse
import json
import os
import re

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('liste')
    ap.add_argument('--veri', default=os.path.join(KOK, 'data', 'testler.json'))
    a = ap.parse_args()
    metin = open(a.liste, encoding='utf-8').read()
    dogru_bolum = metin.split('DÜZELTME NOTLARI')[0]
    idler = set(re.findall(r'[A-Za-z0-9\-]+-(?:c502|e801)\b', dogru_bolum))
    veri = json.load(open(a.veri, encoding='utf-8'))
    bilinen = {t['id'] for t in veri['testler']}
    for t in veri['testler']:
        if t['id'] in idler:
            t['dogrulandi'] = True
    with open(a.veri, 'w', encoding='utf-8') as f:
        json.dump(veri, f, ensure_ascii=False, indent=1)
    print(f'{len(idler & bilinen)} kayıt doğrulandı olarak işaretlendi.')
    if idler - bilinen:
        print('Bilinmeyen kimlikler:', ', '.join(sorted(idler - bilinen)))


if __name__ == '__main__':
    main()
