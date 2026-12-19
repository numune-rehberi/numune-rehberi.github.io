"""5. adım: Kontrol raporundan kopyalanan listeyi veri dosyasına işler.

Kullanım:
  python3 scripts/dogrulandi_isle.py liste.txt        (ya da metni stdin'den verin)
"DOGRULANDI" başlığı altındaki her ID'nin dogrulandi alanı true olur.
"DUZELTILECEK" altındakiler false kalır ve ekrana listelenir.
"""
import sys
from pathlib import Path

from ortak import VERI, json_oku, json_yaz


def ayristir(metin: str):
    bolum, dogru, duzelt = None, [], []
    for satir in metin.splitlines():
        s = satir.strip()
        if s.upper() == "DOGRULANDI":
            bolum = "d"; continue
        if s.upper() == "DUZELTILECEK":
            bolum = "z"; continue
        if not s or s == "(yok)":
            continue
        if bolum == "d":
            dogru.append(s)
        elif bolum == "z":
            kid, _, notu = s.partition("::")
            duzelt.append((kid.strip(), notu.strip()))
    return dogru, duzelt


def main(argv) -> int:
    metin = Path(argv[0]).read_text(encoding="utf-8") if argv else sys.stdin.read()
    dogru, duzelt = ayristir(metin)
    veri = json_oku(VERI)
    kayitlar = {k["id"]: k for k in veri["testler"]}
    bilinmeyen = [i for i in dogru + [z[0] for z in duzelt] if i not in kayitlar]
    for i in dogru:
        if i in kayitlar:
            kayitlar[i]["dogrulandi"] = True
    for i, _ in duzelt:
        if i in kayitlar:
            kayitlar[i]["dogrulandi"] = False
    json_yaz(VERI, veri)
    print(f"Doğrulandı olarak işaretlenen: {len([i for i in dogru if i in kayitlar])}")
    for i, n in duzelt:
        print(f"DÜZELTİLECEK {i}: {n}")
    if bilinmeyen:
        print("Veri dosyasında olmayan ID'ler (rapor eski olabilir):", ", ".join(bilinmeyen))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
