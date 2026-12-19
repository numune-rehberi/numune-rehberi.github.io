"""2. adım: metin/ içindeki method sheet metinlerinden test kayıtlarını çıkarır.

Kullanım:
  python3 scripts/veri_cikar.py              -> rapor/testler.taslak.json (sitede değişiklik yok)
  python3 scripts/veri_cikar.py --yayinla    -> data/testler.json'u gerçek veriyle değiştirir

Diğer çıktılar (rapor/ klasörü, repoya girmez):
  supheli.json        otomatik çıkarmanın emin olamadığı kayıtlar ve nedenleri
  cihaz-disi.json     c 502 / e 801 içermeyen PDF'ler
  surumler.json       aynı test için birden fazla PDF gelirse hangisinin seçildiği
  ozet.txt            okunabilir özet

İlke: Değer tahmin edilmez. Kalıba uymayan her şey "belirtilmemiş" kalır ve kayıt
şüpheli listesine düşer; orada lab elle bakar.
"""
import datetime as dt
import re
import sys

from ortak import (BELIRTILMEMIS, HEDEF_CIHAZLAR, METIN_KLASORU, RAPOR_KLASORU, VERI,
                   karsilastirma_metni, json_oku, json_yaz, sayi_oku, tek_satir)

SAYI = r"\d+(?:[.,]\d+)*"
KUCUK = r"(?:<|≤|<=|=<|up to)"

# ------------------------------------------------------------------ bölümler
BOLUM_BASLIKLARI = [
    "Intended use", "Summary", "Test principle", "Specimen collection and preparation", "Materials provided", "Materials required",
    "Reagents", "Reagent handling", "Storage and stability", "Assay", "Procedure", "Calibration",
    "Quality control", "Calculation", "Limitations - interference", "Limitations",
    "Limits and ranges", "Measuring range", "Expected values", "Specific performance data",
    "Precision", "Method comparison", "Analytical specificity", "References",
]


def bolum(metin: str, baslik_deseni: str):
    """Başlıktan bir sonraki bilinen başlığa kadar olan metni döndürür."""
    m = re.search(baslik_deseni, metin, re.I)
    if not m:
        return None
    sonra = metin[m.end():]
    son = len(sonra)
    for b in BOLUM_BASLIKLARI:
        bm = re.search(r"(?m)^\s*" + re.escape(b).replace(r"\ ", r"\s+") + r"\b", sonra)
        if bm and bm.start() > 20:
            son = min(son, bm.start())
    return sonra[:son]


def cumleler(s: str) -> list[str]:
    s = tek_satir(s)
    # "approx. 5", "e.g." gibi kısaltmalarda bölme
    parcalar = re.split(r"(?<!\be\.g)(?<!\bi\.e)(?<!approx)(?<!\bca)(?<=[.;])\s+(?=[A-Z(])", s)
    return [p.strip() for p in parcalar if p.strip()]


# ------------------------------------------------------------------ cihaz, ad, sürüm
def cihazlari_bul(metin: str):
    bulunan = set()
    for m in re.finditer(r"cobas\s*([ce])\s*(\d{3})((?:\s*/\s*\d{3})*)", metin, re.I):
        harf = m.group(1).lower()
        numaralar = [m.group(2)] + re.findall(r"\d{3}", m.group(3) or "")
        for n in numaralar:
            bulunan.add(f"{harf} {n}")
    hedef = [c for c in HEDEF_CIHAZLAR if c in bulunan]
    return hedef, sorted(bulunan)


def surum_bul(metin: str):
    m = re.search(r"(20\d{2}-\d{2})\s*,\s*V\s*(\d+(?:\.\d+)?)", metin)
    if m:
        return m.group(1), "V " + m.group(2)
    return None, None


def ad_bul(sayfa1: str, notlar: list):
    satirlar = [s.strip() for s in sayfa1.splitlines() if s.strip()]
    m = re.search(r"(?m)^\s*Elecsys\s+(.+?)\s*$", sayfa1)
    if m:
        tam = "Elecsys " + m.group(1).strip()
        kisa = re.sub(r"\s+", " ", m.group(1)).strip()
        return kisa, tam
    for i, s in enumerate(satirlar[:15]):
        if re.fullmatch(r"[A-Z][A-Z0-9-]{0,9}", s) and i + 1 < len(satirlar):
            return s, satirlar[i + 1]
    m = re.search(r"\bShort name\s*:?\s*([A-Z][A-Z0-9-]{0,9})", sayfa1)
    if m:
        notlar.append("Tam ad bulunamadı")
        return m.group(1), None
    notlar.append("Kısa ad ve tam ad otomatik bulunamadı")
    return None, None


def acn_bul(metin: str, cihaz: str, notlar: list):
    numara = cihaz.split()[1]
    adaylar = [(m.start(), m.group(1)) for m in re.finditer(r"\bACN\s*:?\s*(\d{3,5})\b", metin)]
    if not adaylar:
        return None
    yakin = [a for p, a in adaylar if numara in metin[max(0, p - 160):p + 40]]
    if len(set(yakin)) == 1:
        return yakin[0]
    if len({a for _, a in adaylar}) == 1:
        return adaylar[0][1]
    notlar.append(f"Birden fazla ACN var ({', '.join(sorted({a for _, a in adaylar}))}); {cihaz} için hangisi olduğu belirlenemedi")
    return None


# ------------------------------------------------------------------ numune tipleri
NUMUNE_DESENLERI = [
    (r"\bserum\b", "Serum"),
    (r"\bLi-?\s*heparin", "Li-heparin plazma"),
    (r"\bNa-?\s*heparin", "Na-heparin plazma"),
    (r"\bNH4-?\s*heparin|ammonium heparin", "NH4-heparin plazma"),
    (r"\bK2-?\s*EDTA|K2-?\s*and\s*K3-?\s*EDTA", "K2-EDTA plazma"),
    (r"\bK3-?\s*EDTA|K2-?\s*and\s*K3-?\s*EDTA|K2/K3-?\s*EDTA", "K3-EDTA plazma"),
    (r"\bNa-?\s*citrate|sodium citrate", "Na-sitrat plazma"),
    (r"fluoride", "Florür/oksalat plazma"),
    (r"\burine\b", "İdrar"),
    (r"\bCSF\b|cerebrospinal", "BOS"),
    (r"\bwhole blood\b", "Tam kan"),
]
TIP_ANAHTAR = [(r"\bserum\b", "Serum"), (r"\bplasma\b", "Plazma"), (r"\burine\b", "İdrar"),
               (r"\bCSF\b", "BOS"), (r"\bwhole blood\b", "Tam kan")]


def numune_tipleri(bolum_metni: str):
    tipler = []
    for desen, ad in NUMUNE_DESENLERI:
        if re.search(desen, bolum_metni, re.I) and ad not in tipler:
            tipler.append(ad)
    return tipler


# ------------------------------------------------------------------ stabilite
SICAKLIK = r"(?:\(?\s*-?\s*\d+\s*\)?\s*(?:-|to)\s*\(?\s*-?\s*\d+\s*\)?|(?:≤|<|>|≥)?\s*-?\s*\d+)\s*°\s*C"
SURE = rf"((?:≥\s*|>\s*|up to\s*)?{SAYI})\s*(minutes?|min|hours?|h|days?|weeks?|months?|years?)\b"
BIRIM_TR = {"min": "dakika", "minute": "dakika", "minutes": "dakika", "h": "saat", "hour": "saat", "hours": "saat",
            "day": "gün", "days": "gün", "week": "hafta", "weeks": "hafta", "month": "ay", "months": "ay",
            "year": "yıl", "years": "yıl"}


def sicaklik_sayilari(t: str) -> list[int]:
    """'2-8 °C' -> [2, 8]; '(-15)-(-25) °C' -> [-15, -25]; '-20 °C' -> [-20]. Aradaki tire eksi sayılmaz."""
    t = re.sub(r"\s+", "", t).replace("to", "-")
    return [int(x) for x in re.findall(r"(?:^|(?<=[^\d)]))-\d+|\d+", t)]


def sicaklik_grubu(t: str) -> str:
    sayilar = sicaklik_sayilari(t)
    if not sayilar:
        return "diger"
    lo, hi = min(sayilar), max(sayilar)
    if lo >= 15 and hi <= 30:
        return "oda"
    if lo >= 2 and hi <= 8:
        return "buzdolabi"
    if -25 <= lo and hi <= -15:
        return "dondurucu"
    return "diger"


def sicaklik_yaz(t: str) -> str:
    on = re.match(r"\s*(≤|<|>|≥)", t)
    sayilar = sicaklik_sayilari(t)
    ikisi_eksi = len(sayilar) == 2 and all(x < 0 for x in sayilar)
    def yaz(x):
        m = str(x).replace("-", "−")
        return f"({m})" if ikisi_eksi else m
    govde = "–".join(yaz(x) for x in sayilar[:2])
    return (on.group(1) + " " if on else "") + govde + " °C"


def sure_yaz(sayi: str, birim: str) -> str:
    sayi = re.sub(r"\s+", " ", sayi.replace("up to", "").strip())
    return f"{sayi} {BIRIM_TR.get(birim.lower(), birim)}"


def stabilite_cikar(bolum_metni: str, tipler: list, notlar: list):
    satirlar, kaynak_cumleler = [], []
    if not bolum_metni:
        notlar.append("Numune bölümü (Specimen collection and preparation) bulunamadı")
        return satirlar, kaynak_cumleler
    parcalar = []
    for c in cumleler(bolum_metni):
        # "Stability in serum: ... Stability in plasma: ..." nokta olmadan art arda gelebilir
        for p in re.split(r"(?=\b(?:Stability|Stable)\b)|(?=\b(?:Serum|Plasma|Urine|CSF|Whole blood)(?:\s*/\s*plasma)?\s*:)", c):
            if p.strip():
                parcalar.append((p.strip(), c))
    for c, tam_cumle in parcalar:
        # Numune tipi yalnızca stabilite bilgisinin geçtiği cümlenin kendisinden okunur
        # ("Stability in serum: ...", "Serum: 3 days at ..."). Yoksa tüm tipler için ortaktır.
        sure_m = re.search(SURE, c, re.I)
        on_ek = c[:sure_m.start()] if sure_m else c
        bulunan_tipler = [ad for desen, ad in TIP_ANAHTAR if re.search(desen, on_ek, re.I)]
        baglam = "/".join(bulunan_tipler) if bulunan_tipler else None
        bulundu = False
        # "3 days at 15-25 °C"
        for m in re.finditer(SURE + r"\s*(?:at|@)\s*(" + SICAKLIK + r")", c, re.I):
            satirlar.append((baglam, m.group(1), m.group(2), m.group(3), tam_cumle)); bulundu = True
        # "15-25 °C: 3 days"
        if not bulundu:
            for m in re.finditer(r"(" + SICAKLIK + r")\s*[:=]?\s*" + SURE, c, re.I):
                satirlar.append((baglam, m.group(2), m.group(3), m.group(1), tam_cumle)); bulundu = True
        if bulundu or re.search(r"\bstab", c, re.I):
            if tam_cumle not in kaynak_cumleler:
                kaynak_cumleler.append(tam_cumle)
    sonuc = []
    for baglam, sayi, birim, sicaklik, cumle in satirlar:
        if baglam is None:
            plazma = [t for t in tipler if "plazma" in t]
            tip = "Serum/plazma" if ("Serum" in tipler and plazma) else (tipler[0] if len(tipler) == 1 else "Belirtilmemiş numune")
        else:
            tip = baglam.replace("Serum/Plazma", "Serum/plazma")
        kosul = []
        if re.search(r"freeze only once|frozen only once|freeze once", cumle, re.I):
            kosul.append("Bir kez dondurulabilir")
        if re.search(r"separated|after centrifugation|centrifuged", cumle, re.I):
            kosul.append("Ayrılmış serum/plazma (santrifüj sonrası)")
        satir = {"numuneTipi": tip, "sicaklik": sicaklik_yaz(sicaklik), "grup": sicaklik_grubu(sicaklik),
                 "sure": sure_yaz(sayi, birim), "kosul": "; ".join(kosul)}
        if satir not in sonuc:
            sonuc.append(satir)
    if satirlar and any(s[0] is None for s in satirlar) and len(tipler) > 1:
        notlar.append("Stabilite süreleri numune tipine göre ayrıştırılamadı; tüm tipler için ortak yazıldı, kontrol edin")
    if any(r["numuneTipi"] == "Belirtilmemiş numune" for r in sonuc):
        notlar.append("Bazı stabilite satırlarının numune tipi belirlenemedi")
    if not sonuc:
        notlar.append("Stabilite cümlesi kalıba uymadı; elle bakılmalı (tablo olabilir)")
    return sonuc, kaynak_cumleler


# ------------------------------------------------------------------ HIL
def cumle_bul(metin_cumleleri, desen):
    return [c for c in metin_cumleleri if re.search(desen, c, re.I)]


def yaklasik(cumle: str, madde: str):
    m = re.search(r"approximate[^:()]*concentration\s*:?\s*([^)]*)", cumle, re.I)
    if not m:
        return None
    parca = m.group(1)
    for birim in ("mg/dL", "g/dL", "g/L", "mg/L", "µmol/L", "mmol/L"):
        bm = re.search(rf"({SAYI})\s*{re.escape(birim)}", parca)
        if bm:
            return {"deger": sayi_oku(bm.group(1)), "birim": birim, "madde": madde}
    return None


def konsantrasyon(cumle: str, madde_deseni: str, tercih: tuple, madde: str):
    """'Hb < 0.621 mmol/L or < 1.0 g/dL' gibi ifadelerden tercih edilen birimdeki değeri alır."""
    m = re.search(rf"{madde_deseni}[^<≤\d]{{0,40}}((?:{KUCUK})?\s*{SAYI}\s*[µmn]?(?:mol|g)/[dmµ]?L(?:\s*(?:or|/)\s*(?:{KUCUK})?\s*{SAYI}\s*[µmn]?(?:mol|g)/[dmµ]?L)?)", cumle, re.I)
    if not m:
        return None
    degerler = re.findall(rf"({SAYI})\s*([µmn]?(?:mol|g)/[dmµ]?L)", m.group(1))
    for birim in tercih:
        for d, b in degerler:
            if b == birim:
                return {"deger": sayi_oku(d), "birim": b, "madde": madde}
    d, b = degerler[0]
    return {"deger": sayi_oku(d), "birim": b, "madde": madde}


def etki_yonu(cumle: str) -> str:
    if re.search(r"falsely (?:elevated|high)|increase", cumle, re.I):
        return "Sonucu artırır"
    if re.search(r"falsely (?:depressed|low)|decrease", cumle, re.I):
        return "Sonucu azaltır"
    return ""


YASAK = (r"(?:do not use|should not be used|must not be used|cannot be used|are not suitable|unsuitable)[^.]{0,80}hemoly[sz]"
         r"|hemoly[sz]ed (?:samples|specimens)[^.]{0,60}(?:should not|must not|cannot|not be used|unsuitable|are rejected)")


def hil_cikar(metin: str, girisim: str, notlar: list):
    kaynak = girisim if girisim else metin
    if not girisim:
        notlar.append("Girişim bölümü (Limitations - interference) bulunamadı; tüm metinde arandı")
    cs = cumleler(kaynak)
    orijinal = {}
    sonuc = {}

    # --- hemoliz
    hem = cumle_bul(cs, r"\bhemoly|\bhemoglobin\b|\bHb\b")
    yasak = bool(re.search(YASAK, tek_satir(metin), re.I))
    h = {"durum": "belirtilmemis"}
    for c in hem:
        m = re.search(rf"H index (?:of\s*)?(?:{KUCUK}\s*)?({SAYI})", c, re.I)
        if m:
            h = {"durum": "limit", "indexLimit": sayi_oku(m.group(1)), "yaklasikKonsantrasyon": yaklasik(c, "hemoglobin"), "etkiYonu": etki_yonu(c)}
            break
        k = konsantrasyon(c, r"(?:\bHb\b|hemoglobin)", ("g/dL", "mg/dL", "g/L"), "Hemoglobin")
        if k:
            h = {"durum": "limit", "konsantrasyonLimit": k, "indexKarsiligi": None, "etkiYonu": etki_yonu(c)}
            break
    if yasak:
        h = {"durum": "yasak", "etkiYonu": h.get("etkiYonu", "")}
        hem = hem + [c for c in cumleler(metin) if re.search(YASAK, c, re.I) and c not in hem]
    if hem:
        orijinal["hemoliz"] = " ".join(hem)
    sonuc["hemoliz"], sonuc["hemolizYasak"] = h, yasak

    # --- lipemi
    lip = cumle_bul(cs, r"lipem|intralipid|\bL index")
    l = {"durum": "belirtilmemis"}
    for c in lip:
        m = re.search(rf"L index (?:of\s*)?(?:{KUCUK}\s*)?({SAYI})", c, re.I)
        if m:
            l = {"durum": "limit", "indexLimit": sayi_oku(m.group(1)), "yaklasikKonsantrasyon": yaklasik(c, "Intralipid"), "etkiYonu": etki_yonu(c)}
            break
        k = konsantrasyon(c, r"intralipid", ("mg/dL", "g/L"), "Intralipid")
        if k:
            l = {"durum": "limit", "konsantrasyonLimit": k, "indexKarsiligi": None, "etkiYonu": etki_yonu(c)}
            break
    if lip:
        orijinal["lipemi"] = " ".join(lip)
    sonuc["lipemi"] = l

    # --- ikter
    ikt = cumle_bul(cs, r"icterus|bilirubin|\bI index")
    i = {"durum": "belirtilmemis"}
    index_cumleleri = [c for c in ikt if re.search(r"I index", c, re.I)]
    if index_cumleleri:
        konj = ankonj = None
        for c in index_cumleleri:
            degerler = re.findall(rf"I index (?:of\s*)?(?:{KUCUK}\s*)?({SAYI})", c, re.I)
            if not degerler:
                continue
            ikisi = re.search(r"conjugated and unconjugated|unconjugated and conjugated", c, re.I)
            if ikisi and len(degerler) == 1:
                konj = ankonj = {"indexLimit": sayi_oku(degerler[0]), "yaklasikKonsantrasyon": yaklasik(c, "bilirubin")}
            elif re.search(r"\bunconjugated\b", c, re.I) and not re.search(r"(?<!un)conjugated", c, re.I):
                ankonj = {"indexLimit": sayi_oku(degerler[0]), "yaklasikKonsantrasyon": yaklasik(c, "ankonjuge bilirubin")}
            elif re.search(r"(?<!un)conjugated", c, re.I) and not re.search(r"\bunconjugated\b", c, re.I):
                konj = {"indexLimit": sayi_oku(degerler[0]), "yaklasikKonsantrasyon": yaklasik(c, "konjuge bilirubin")}
            elif len(degerler) == 1 and konj is None and ankonj is None:
                i = {"durum": "limit", "indexLimit": sayi_oku(degerler[0]), "yaklasikKonsantrasyon": yaklasik(c, "bilirubin")}
            else:
                notlar.append("İkter cümlesinde birden fazla I index değeri var; konjuge/ankonjuge ayrımı elle kontrol edilmeli")
        if konj or ankonj:
            i = {"durum": "limit"}
            if konj:
                i["konjuge"] = konj
            if ankonj:
                i["ankonjuge"] = ankonj
    else:
        for c in ikt:
            k = konsantrasyon(c, r"bilirubin", ("mg/dL", "µmol/L"), "Bilirubin")
            if k:
                i = {"durum": "limit", "konsantrasyonLimit": k, "indexKarsiligi": None}
                break
    if ikt:
        orijinal["ikter"] = " ".join(ikt)
    sonuc["ikter"] = i

    # --- biotin
    bio = cumle_bul(cumleler(metin), r"biotin")
    b = None
    for c in bio:
        k = konsantrasyon(c, r"biotin", ("ng/mL",), "Biotin") or konsantrasyon(c, r"biotin", ("ng/mL", "nmol/L"), "Biotin")
        if k and b is None:
            b = {"limit": {"deger": k["deger"], "birim": k["birim"]}, "beklemeSuresi": None}
    for c in bio:
        m = re.search(rf"at least\s*({SAYI})\s*(hours?|h)\b[^.]*(?:after|following)[^.]*biotin", c, re.I)
        if m:
            b = b or {"limit": None, "beklemeSuresi": None}
            b["beklemeSuresi"] = f"Son biotin alımından en az {m.group(1)} saat sonra numune alınmalı"
    if bio:
        orijinal["biotin"] = " ".join(bio)
    sonuc["biotin"] = b

    for ad, alan in (("Hemoliz", "hemoliz"), ("Lipemi", "lipemi"), ("İkter", "ikter")):
        if sonuc[alan]["durum"] == "belirtilmemis" and alan in orijinal:
            notlar.append(f"{ad} cümlesi var ama limit kalıba uymadı; elle bakılmalı")
    return sonuc, orijinal


# ------------------------------------------------------------------ diğer notlar
NOT_DESENLERI = r"protect(?:ed)? from light|on ice|within\s+\d+\s*(?:hours?|h|minutes?|min)|centrifug|separate|do not|avoid|must|freez|thaw|fasting|anticoagulant"


def diger_notlar(bolum_metni: str, stabilite_cumleleri: list):
    if not bolum_metni:
        return []
    return [c for c in cumleler(bolum_metni) if re.search(NOT_DESENLERI, c, re.I) and c not in stabilite_cumleleri][:8]


# ------------------------------------------------------------------ test grubu
# Grup yalnızca method sheet'in kendi ifadesinden atanır (çoğunlukla "Intended use" bölümü).
# Açık bir ifade yoksa boş kalır; lab data/test-gruplari.json ile doldurur.
GRUP_KURALLARI = [
    ("İlaç düzeyi", r"therapeutic drug monitoring|drugs? of abuse|\btoxicolog"),
    ("Tümör belirteci", r"tumou?r marker|\bcancer\b[^.]{0,60}(?:monitor|aid in)"),
    ("Enfeksiyon serolojisi", r"(?:antibod(?:y|ies)|antigen)[^.]{0,80}(?:virus|\bHIV\b|hepatitis|Treponema|Toxoplasma|rubella|cytomegalovirus|SARS-CoV|Epstein)"),
    ("Kardiyak belirteç", r"myocardial infarction|acute coronary|heart failure"),
    ("Hormon", r"\bhormone\b"),
]


def grup_bul(metin: str, tipler: list):
    kullanim = bolum(metin, r"Intended use") or ""
    for c in cumleler(kullanim):
        for grup, desen in GRUP_KURALLARI:
            if re.search(desen, c, re.I):
                return grup, c
    if tipler and all(t in ("İdrar", "BOS") for t in tipler):
        return "İdrar/BOS", None
    return None, None


# ------------------------------------------------------------------ sayfa
def sayfa_bul(sayfalar: list, parca: str):
    if not parca:
        return None
    anahtar = karsilastirma_metni(parca)[:60]
    for n, s in enumerate(sayfalar, 1):
        if anahtar and anahtar in karsilastirma_metni(s):
            return n
    return None


# ------------------------------------------------------------------ ana akış
def belge_isle(belge: dict):
    sayfalar = belge["sayfalar"]
    metin = "\n".join(sayfalar)
    hedef, tum_cihazlar = cihazlari_bul(metin)
    if not hedef:
        return [], {"dosya": belge["dosya"], "bulunanCihazlar": tum_cihazlar}
    tarih, versiyon = surum_bul(metin)
    kayitlar = []
    for cihaz in hedef:
        notlar = []
        kisa, tam = ad_bul(sayfalar[0] if sayfalar else "", notlar)
        numune_bolumu = bolum(metin, r"Specimen collection and preparation")
        girisim = bolum(metin, r"Limitations\s*[-–—]?\s*interference")
        tipler = numune_tipleri(numune_bolumu or "")
        if not tipler:
            notlar.append("Numune tipleri bulunamadı")
        stab, stab_cumle = stabilite_cikar(numune_bolumu, tipler, notlar)
        for s in stab:
            if s["numuneTipi"] not in tipler and s["numuneTipi"] not in ("Serum/plazma", "Plazma", "Belirtilmemiş numune"):
                tipler.append(s["numuneTipi"])
        hil, orijinal = hil_cikar(metin, girisim, notlar)
        grup, grup_cumle = grup_bul(metin, tipler)
        if grup_cumle:
            orijinal["grup"] = grup_cumle
        if cihaz == "e 801" and hil["biotin"] is None:
            notlar.append("e 801 testi ama biotin limiti bulunamadı")
        if not versiyon:
            notlar.append("Method sheet sürümü/tarihi bulunamadı")
        orijinal_tum = {}
        if stab_cumle:
            orijinal_tum["stabilite"] = " ".join(stab_cumle)
        orijinal_tum.update(orijinal)
        notlar_liste = diger_notlar(numune_bolumu, stab_cumle)
        if notlar_liste:
            orijinal_tum["diger"] = notlar_liste
        sayfa_no = sorted({p for p in (sayfa_bul(sayfalar, v if isinstance(v, str) else v[0]) for v in orijinal_tum.values()) if p})
        kisa_ad = kisa or belge["dosya"].rsplit(".", 1)[0]
        kayit = {
            "id": f"{re.sub(r'[^A-Za-z0-9]+', '', kisa_ad)}-{cihaz.replace(' ', '')}",
            "kisaAd": kisa_ad,
            "tamAd": tam or BELIRTILMEMIS,
            "cihaz": cihaz,
            "grup": grup,
            "acn": acn_bul(metin, cihaz, notlar),
            "numuneTipleri": tipler,
            "stabilite": stab,
            "hemolizYasak": hil["hemolizYasak"],
            "hemoliz": hil["hemoliz"],
            "lipemi": hil["lipemi"],
            "ikter": hil["ikter"],
            "biotin": hil["biotin"],
            "digerNotlar": notlar_liste,
            "kaynak": {"dosya": belge["dosya"], "versiyon": versiyon, "tarih": tarih,
                       "sayfa": ", ".join(map(str, sayfa_no)) if sayfa_no else None, "sha256": belge.get("sha256")},
            "orijinalMetin": orijinal_tum,
            "dogrulandi": False,
            "cikarmaNotlari": notlar,
        }
        kayitlar.append(kayit)
    return kayitlar, None


def surum_anahtari(k):
    t = k["kaynak"].get("tarih") or "0000-00"
    v = k["kaynak"].get("versiyon") or "V 0"
    sayilar = [int(x) for x in re.findall(r"\d+", v)] or [0]
    return (t, sayilar)


def main(argv):
    yayinla = "--yayinla" in argv
    belgeler = sorted(METIN_KLASORU.glob("*.json"))
    if not belgeler:
        print("metin/ klasörü boş. Önce: python3 scripts/metin_cikar.py <pdf-klasoru>")
        return 1
    tum, cihaz_disi = [], []
    for yol in belgeler:
        kayitlar, disi = belge_isle(json_oku(yol))
        tum.extend(kayitlar)
        if disi:
            cihaz_disi.append(disi)

    # aynı test + cihaz için en yeni sürümü seç
    gruplar = {}
    for k in tum:
        gruplar.setdefault(k["id"], []).append(k)
    secilen, surumler = [], []
    for kid, liste in sorted(gruplar.items()):
        liste.sort(key=surum_anahtari, reverse=True)
        secilen.append(liste[0])
        if len(liste) > 1:
            surumler.append({"id": kid, "secilen": liste[0]["kaynak"], "elenen": [x["kaynak"] for x in liste[1:]]})
            if surum_anahtari(liste[0]) == surum_anahtari(liste[1]):
                liste[0]["cikarmaNotlari"].append("Aynı sürüm/tarihte birden fazla PDF var; doğru dosya elle seçilmeli")

    # daha önce doğrulanmış ve kaynağı değişmemiş kayıtların onayını koru
    try:
        eski = {k["id"]: k for k in json_oku(VERI).get("testler", []) if not k.get("ornek")}
    except Exception:
        eski = {}
    for k in secilen:
        e = eski.get(k["id"])
        if e and e.get("dogrulandi") and e.get("kaynak", {}).get("sha256") == k["kaynak"]["sha256"]:
            k["dogrulandi"] = True

    supheli = [{"id": k["id"], "dosya": k["kaynak"]["dosya"], "nedenler": k["cikarmaNotlari"]} for k in secilen if k["cikarmaNotlari"]]
    bugun = dt.date.today().isoformat()
    veri = {"meta": {"ornekVeri": False, "sonGuncelleme": bugun, "kaynak": "Roche method sheet PDF'leri",
                     "testSayisi": len(secilen), "supheliSayisi": len(supheli)},
            "testler": secilen}

    RAPOR_KLASORU.mkdir(exist_ok=True)
    json_yaz(RAPOR_KLASORU / "testler.taslak.json", veri)
    json_yaz(RAPOR_KLASORU / "supheli.json", supheli)
    json_yaz(RAPOR_KLASORU / "cihaz-disi.json", cihaz_disi)
    json_yaz(RAPOR_KLASORU / "surumler.json", surumler)
    ozet = [f"Okunan belge: {len(belgeler)}", f"Çıkan kayıt (c 502 / e 801): {len(secilen)}",
            f"Şüpheli kayıt (elle bakılmalı): {len(supheli)}", f"Cihaz dışı PDF: {len(cihaz_disi)}",
            f"Birden fazla sürümü olan test: {len(surumler)}", ""]
    for s in supheli:
        ozet.append(f"ŞÜPHELİ {s['id']} ({s['dosya']}): " + " | ".join(s["nedenler"]))
    for d in cihaz_disi:
        ozet.append(f"CİHAZ DIŞI {d['dosya']}: {', '.join(d['bulunanCihazlar']) or 'cihaz adı yok'}")
    for s in surumler:
        ozet.append(f"SÜRÜM {s['id']}: seçilen {s['secilen']['dosya']} ({s['secilen']['tarih']}, {s['secilen']['versiyon']}); elenen "
                    + ", ".join(f"{e['dosya']} ({e['tarih']}, {e['versiyon']})" for e in s["elenen"]))
    (RAPOR_KLASORU / "ozet.txt").write_text("\n".join(ozet) + "\n", encoding="utf-8")
    print("\n".join(ozet[:5]))
    print(f"Ayrıntı: {RAPOR_KLASORU / 'ozet.txt'}")

    if yayinla:
        json_yaz(VERI, veri)
        print(f"Sitedeki veri güncellendi: {VERI}")
    else:
        print("Site verisi değişmedi (yayınlamak için --yayinla).")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
