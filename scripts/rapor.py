"""4. adım: Lab için kontrol raporu (tek HTML sayfa).

Her test için çıkarılan değer ile PDF'teki İngilizce orijinal cümle yan yana gösterilir.
Kontrol eden kişi her test için "Doğru" ya da "Düzeltilecek" işaretler; sayfa en altta
kopyalanabilir bir liste üretir. Bu liste Claude'a yapıştırılır ve
scripts/dogrulandi_isle.py ile veri dosyasına işlenir.

Kullanım:
  python3 scripts/rapor.py                          -> data/testler.json
  python3 scripts/rapor.py rapor/testler.taslak.json
Çıktı: rapor/kontrol-raporu.html (tek dosya, internetsiz açılır)
"""
import datetime as dt
import hashlib
import json
import sys
from pathlib import Path

from ortak import KOK, RAPOR_KLASORU, VERI, json_oku

SABLON = KOK / "scripts" / "rapor_sablon.html"


def main(argv) -> int:
    veri_yolu = Path(argv[0]) if argv else VERI
    veri = json_oku(veri_yolu)
    dogrulama = {}
    dyol = RAPOR_KLASORU / "dogrulama.json"
    if dyol.exists():
        dogrulama = json_oku(dyol)
    yuk = {
        "olusturma": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "kaynak": veri_yolu.name,
        "meta": veri.get("meta", {}),
        "testler": veri.get("testler", []),
        "dogrulama": dogrulama,
    }
    ham = json.dumps(yuk, ensure_ascii=False)
    yuk_json = ham.replace("</", "<\\/")
    imza = hashlib.sha256(ham.encode()).hexdigest()[:12]
    html = SABLON.read_text(encoding="utf-8").replace("/*__VERI__*/null", yuk_json).replace("__IMZA__", imza)
    RAPOR_KLASORU.mkdir(exist_ok=True)
    cikti = RAPOR_KLASORU / "kontrol-raporu.html"
    cikti.write_text(html, encoding="utf-8")
    print(f"Kontrol raporu: {cikti}  ({len(yuk['testler'])} test)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
