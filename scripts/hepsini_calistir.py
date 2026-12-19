"""PDF'ler gelince tek komut: metin çıkar -> veri çıkar -> otomatik kontrol -> kontrol raporu.

Kullanım:  python3 scripts/hepsini_calistir.py <pdf-klasoru> [--yayinla]
--yayinla verilmezse site verisi (data/testler.json) değişmez; her şey rapor/ klasörüne yazılır.
"""
import sys
from pathlib import Path

import dogrula
import metin_cikar
import rapor
import veri_cikar
from ortak import RAPOR_KLASORU, VERI


def main(argv) -> int:
    if not argv:
        print(__doc__)
        return 2
    yayinla = "--yayinla" in argv
    klasor = Path([a for a in argv if not a.startswith("--")][0])
    print("== 1/4 PDF -> metin"); metin_cikar.main(klasor)
    print("\n== 2/4 Metin -> veri"); veri_cikar.main(["--yayinla"] if yayinla else [])
    hedef = str(VERI if yayinla else RAPOR_KLASORU / "testler.taslak.json")
    print("\n== 3/4 Otomatik kontrol"); sonuc = dogrula.main([hedef])
    print("\n== 4/4 Kontrol raporu"); rapor.main([hedef])
    return sonuc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
