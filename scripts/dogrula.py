"""3. adım: Otomatik doğruluk kontrolü.

Veri dosyasındaki her sayının (süre, limit, konsantrasyon, ACN) kaynak PDF metninde ve
mümkünse ilgili orijinal cümlenin içinde gerçekten geçtiğini; orijinal cümlelerin de PDF'te
kelimesi kelimesine bulunduğunu kontrol eder.

Kullanım:
  python3 scripts/dogrula.py                       -> data/testler.json
  python3 scripts/dogrula.py rapor/testler.taslak.json
Çıkış kodu 0 = sorun yok, 1 = düzeltilmesi gereken değer var.
Sonuç ayrıca rapor/dogrulama.json dosyasına yazılır (kontrol raporu bunu kullanır).
"""
import re
import sys
from pathlib import Path

from ortak import METIN_KLASORU, RAPOR_KLASORU, VERI, json_oku, json_yaz, karsilastirma_metni

ALAN_CUMLESI = {"stabilite": "stabilite", "hemoliz": "hemoliz", "lipemi": "lipemi", "ikter": "ikter", "biotin": "biotin"}


def sayi_bicimleri(v) -> list[str]:
    if isinstance(v, bool) or v is None:
        return []
    if isinstance(v, (int, float)):
        s = f"{v:.10g}"
        if isinstance(v, float) and "." not in s and "e" not in s:
            s += ".0"          # 1.0 g/dL -> "1.0"
        return sorted({s, s.replace(".", ",")})
    return re.findall(r"\d+(?:[.,]\d+)?", str(v))


def geciyor_mu(sayi: str, metin: str) -> bool:
    return re.search(rf"(?<![\d.,]){re.escape(sayi)}(?![\d]|[.,]\d)", metin) is not None


BIRIM_EN = {"gün": r"days?", "saat": r"(?:hours?|h)", "ay": r"months?", "yıl": r"years?", "hafta": r"weeks?", "dakika": r"(?:minutes?|min)"}


def sure_cumlede_mi(sure: str, cumle: str) -> bool:
    """'14 gün' için cümlede '14 days' gibi sayı+birim birlikte geçmeli (yalnız '14' yetmez)."""
    m = re.match(r"\s*(?:[≥>]\s*)?(\d+(?:[.,]\d+)?)\s*(\S+)", sure or "")
    if not m or m.group(2) not in BIRIM_EN:
        return False
    return re.search(rf"(?<![\d.,]){re.escape(m.group(1))}\s*{BIRIM_EN[m.group(2)]}\b", cumle) is not None


def kayit_sayilari(k: dict):
    """(alan, açıklama, değer) üçlüleri."""
    for s in k.get("stabilite") or []:
        yield "stabilite", f"Stabilite {s.get('numuneTipi')} {s.get('sicaklik')}: süre", s.get("sure")
        yield "stabilite", f"Stabilite {s.get('numuneTipi')}: sıcaklık", s.get("sicaklik")
    for alan in ("hemoliz", "lipemi", "ikter"):
        o = k.get(alan) or {}
        parcalar = [("", o)] + [(f" {a}", o[a]) for a in ("konjuge", "ankonjuge") if isinstance(o.get(a), dict)]
        for ek, p in parcalar:
            if p.get("indexLimit") is not None:
                yield alan, f"{alan}{ek} index limiti", p["indexLimit"]
            if isinstance(p.get("yaklasikKonsantrasyon"), dict):
                yield alan, f"{alan}{ek} yaklaşık konsantrasyon", p["yaklasikKonsantrasyon"].get("deger")
            if isinstance(p.get("konsantrasyonLimit"), dict):
                yield alan, f"{alan}{ek} konsantrasyon limiti", p["konsantrasyonLimit"].get("deger")
    b = k.get("biotin") or {}
    if isinstance(b.get("limit"), dict):
        yield "biotin", "biotin limiti", b["limit"].get("deger")
    if b.get("beklemeSuresi"):
        yield "biotin", "biotin bekleme süresi", b["beklemeSuresi"]
    if k.get("acn"):
        yield None, "ACN", k["acn"]


def main(argv) -> int:
    veri_yolu = Path(argv[0]) if argv else VERI
    veri = json_oku(veri_yolu)
    if veri.get("meta", {}).get("ornekVeri"):
        print("Veri dosyası ÖRNEK VERİ; kontrol edilecek gerçek kayıt yok.")
        return 0
    metinler = {}
    for yol in METIN_KLASORU.glob("*.json"):
        b = json_oku(yol)
        metinler[b["dosya"]] = karsilastirma_metni("\n".join(b["sayfalar"]))

    sorunlar, uyarilar, sonuc = [], [], {}
    for k in veri["testler"]:
        kid = k["id"]
        dosya = (k.get("kaynak") or {}).get("dosya")
        belge = metinler.get(dosya)
        kayit_sorun, kayit_uyari = [], []
        if belge is None:
            kayit_sorun.append(f"Kaynak PDF metni yok: {dosya}")
        else:
            orj = k.get("orijinalMetin") or {}
            for alan, metin in orj.items():
                parcalar = metin if isinstance(metin, list) else [metin]
                for p in parcalar:
                    if karsilastirma_metni(p) not in belge:
                        kayit_sorun.append(f"Orijinal metin ({alan}) PDF'te kelimesi kelimesine bulunamadı: {p[:90]}…")
            stab_cumle = karsilastirma_metni(orj.get("stabilite", "")) if isinstance(orj.get("stabilite"), str) else ""
            for s in k.get("stabilite") or []:
                if not sure_cumlede_mi(s.get("sure"), stab_cumle):
                    kayit_sorun.append(f"Stabilite {s.get('numuneTipi')} {s.get('sicaklik')}: '{s.get('sure')}' süresi (sayı + birim) orijinal cümlede yok")
            for alan, aciklama, deger in kayit_sayilari(k):
                cumle = karsilastirma_metni(" ".join(orj[alan]) if isinstance(orj.get(alan), list) else orj.get(alan, "")) if alan else ""
                bicimler = [x.lower() for x in sayi_bicimleri(deger)]
                if not bicimler:
                    continue
                if any(geciyor_mu(x, cumle) for x in bicimler if cumle):
                    continue
                if any(geciyor_mu(x, belge) for x in bicimler):
                    if alan is not None:   # ACN gibi cümlesi olmayan alanlar için uyarı gerekmez
                        kayit_uyari.append(f"{aciklama}: '{bicimler[0]}' PDF'te var ama ilgili orijinal cümlede yok")
                else:
                    kayit_sorun.append(f"{aciklama}: '{bicimler[0]}' PDF metninde HİÇ geçmiyor")
        sonuc[kid] = {"sorunlar": kayit_sorun, "uyarilar": kayit_uyari}
        sorunlar += [f"{kid}: {x}" for x in kayit_sorun]
        uyarilar += [f"{kid}: {x}" for x in kayit_uyari]

    json_yaz(RAPOR_KLASORU / "dogrulama.json", sonuc)
    print(f"{len(veri['testler'])} kayıt kontrol edildi: {len(sorunlar)} sorun, {len(uyarilar)} uyarı")
    for x in sorunlar:
        print("SORUN  ", x)
    for x in uyarilar:
        print("UYARI  ", x)
    return 1 if sorunlar else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
