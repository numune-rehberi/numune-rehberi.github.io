"""1. adım: PDF'leri sayfa sayfa metne çevirir.

Kullanım:  python3 scripts/metin_cikar.py <pdf-klasoru>
Çıktı:     metin/<dosya-adi>.json  (repoya girmez)
"""
import sys
from pathlib import Path

from ortak import METIN_KLASORU, dosya_ozeti, json_yaz, pdf_sayfalari


def main(klasor: Path) -> int:
    pdfler = sorted(p for p in klasor.rglob("*") if p.suffix.lower() == ".pdf")
    if not pdfler:
        print(f"PDF bulunamadı: {klasor}")
        return 1
    hatali = []
    for pdf in pdfler:
        print(f"- {pdf.name}")
        sayfalar = pdf_sayfalari(pdf)
        if not any(s.strip() for s in sayfalar):
            hatali.append(pdf.name)
            print("  ! metin çıkmadı (taranmış görüntü olabilir)")
            continue
        json_yaz(METIN_KLASORU / (pdf.stem + ".json"), {
            "dosya": pdf.name,
            "sha256": dosya_ozeti(pdf),
            "sayfalar": sayfalar,
        })
    print(f"\n{len(pdfler) - len(hatali)} / {len(pdfler)} PDF metne çevrildi -> {METIN_KLASORU}")
    if hatali:
        print("Metni çıkmayan PDF'ler (elle bakılmalı):", ", ".join(hatali))
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    sys.exit(main(Path(sys.argv[1])))
