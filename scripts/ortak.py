"""Numune Rehberi veri scriptlerinin ortak yardımcıları.

Kural: Hiçbir değer tahmin edilmez. Her değer PDF metninden okunur; okunamayan alan
"belirtilmemiş" kalır ve kayıt şüpheli listesine düşer.
"""
import hashlib
import json
import re
import subprocess
import unicodedata
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
VERI = KOK / "data" / "testler.json"
METIN_KLASORU = KOK / "metin"          # .gitignore'da; PDF'ten çıkan ham metin
RAPOR_KLASORU = KOK / "rapor"          # .gitignore'da; şüpheli listesi, kontrol raporu
BELIRTILMEMIS = "Method sheet'te belirtilmemiş"
HEDEF_CIHAZLAR = ("c 502", "e 801")


# ------------------------------------------------------------------ metin

def normal_metin(s: str) -> str:
    """PDF'ten gelen özel karakterleri sadeleştirir (anlamı değiştirmeden)."""
    s = unicodedata.normalize("NFKC", s)
    s = (s.replace("\u2011", "-").replace("\u2010", "-").replace("\u2012", "-")
          .replace("\u2013", "-").replace("\u2212", "-").replace("\u00ad", "")
          .replace("\u00a0", " ").replace("\u2009", " ").replace("\u202f", " ")
          .replace("μ", "µ").replace("\ufb01", "fi").replace("\ufb02", "fl"))
    return s


def tek_satir(s: str) -> str:
    """Satır sonlarını birleştirir; satır sonunda bölünmüş kelimeleri ("hemo-\\nlyzed") onarır."""
    s = re.sub(r"(\w)-\n(\w)", r"\1\2", s)
    s = re.sub(r"\s*\n\s*", " ", s)
    return re.sub(r"[ \t]+", " ", s).strip()


def karsilastirma_metni(s: str) -> str:
    """Doğrulama için: boşlukları ve binlik ayırıcıları yok sayan biçim."""
    s = tek_satir(normal_metin(s)).lower()
    s = re.sub(r"(?<=\d)[ ,](?=\d{3}\b)", "", s)   # 1 000 / 1,000 -> 1000
    return re.sub(r"\s+", " ", s)


def pdf_sayfalari(yol: Path) -> list[str]:
    """PDF'i sayfa sayfa metne çevirir. Önce pdfplumber, olmazsa pdftotext."""
    sayfalar: list[str] = []
    try:
        import pdfplumber
        with pdfplumber.open(str(yol)) as pdf:
            for sayfa in pdf.pages:
                sayfalar.append(sayfa.extract_text(x_tolerance=1.5, y_tolerance=3) or "")
    except Exception as hata:  # bozuk PDF ya da kütüphane yok
        print(f"  ! pdfplumber okuyamadı ({hata}); pdftotext deneniyor")
        sayfalar = []
    if not any(s.strip() for s in sayfalar):
        try:
            cikti = subprocess.run(["pdftotext", "-layout", str(yol), "-"], capture_output=True, text=True, check=True).stdout
            sayfalar = cikti.split("\f")
        except Exception as hata:
            print(f"  ! pdftotext de okuyamadı: {hata}")
    return [normal_metin(s) for s in sayfalar]


def dosya_ozeti(yol: Path) -> str:
    return hashlib.sha256(yol.read_bytes()).hexdigest()


# ------------------------------------------------------------------ sayı

def sayi_oku(s: str):
    """'1,200' / '1 200' / '0.7' / '0,7' -> float. Belirsizse None."""
    s = s.strip().replace(" ", "")
    if re.fullmatch(r"\d{1,3}(,\d{3})+", s):
        s = s.replace(",", "")
    elif re.fullmatch(r"\d+,\d+", s):
        s = s.replace(",", ".")
    try:
        return float(s) if "." in s else int(s)
    except ValueError:
        return None


def json_yaz(yol: Path, veri) -> None:
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_text(json.dumps(veri, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def json_oku(yol: Path):
    return json.loads(Path(yol).read_text(encoding="utf-8"))
