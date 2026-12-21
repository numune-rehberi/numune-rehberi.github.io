# Test Rehberi

Roche **cobas c 502** (klinik kimya) ve **cobas e 801** (immünoassay) testleri için numune stabilitesini ve hemoliz, lipemi, ikter (HIL) şartlarını tek aramada gösteren site.

**Adres:** https://numune-rehberi.github.io/

> Bu site Roche method sheet'lerinden derlenmiştir ve resmi Roche belgesi değildir. Esas olan, kullanılan kit lotuna ait güncel method sheet'tir. Numune kabul/ret kararını her zaman laboratuvar sorumlusu verir.

## İçindekiler

1. [Site ne işe yarar?](#site-ne-işe-yarar)
2. [Telefona uygulama gibi ekleme](#telefona-uygulama-gibi-ekleme)
3. [Yeni method sheet gelince ne yapılır?](#yeni-method-sheet-gelince-ne-yapılır)
4. [Lab notu nasıl eklenir?](#lab-notu-nasıl-eklenir-kod-bilmeden)
5. [Testin diğer adları nasıl eklenir?](#testin-diğer-adları-nasıl-eklenir)
   - [Test grubu nasıl atanır?](#test-grubu-nasıl-atanır)
6. [Veri nasıl çıkarılıyor ve kontrol ediliyor?](#veri-nasıl-çıkarılıyor-ve-kontrol-ediliyor)
7. [Dosyalar](#dosyalar)
8. [Site güncellenmiyor gibi görünürse](#site-güncellenmiyor-gibi-görünürse)
9. [GitHub Pages ayarı](#github-pages-ayarı)
10. [Ziyaret sayımı](#ziyaret-sayımı)
11. [Lisans](#lisans)

## Site ne işe yarar?

- **Ana sayfa ve arama:** Ana sayfa yalnızca bir arama ekranıdır; imleç arama kutusundadır (bilgisayarda `/` tuşu da aramaya götürür). Kısa ad (ALTL), tam ad, yaygın kısaltma (ALT, SGPT) ya da Türkçe ad (demir, D vitamini) yazılır; sonuçlar kutunun altında açılır, ok tuşları ve Enter ile seçilebilir. Harf hatası toleransı yalnızca yakın eşleşmelerde devreye girer. Kutunun altında favoriler (yoksa sık bakılan testler) ve son bakılan 5 test durur; bunlar yalnızca o tarayıcıda saklanır.
- **Cihaz bilgisi:** Arayüzde cihaz ve test kodu gösterilmez; testler adıyla bulunur. Method sheet'in hangi cihazlar için yazıldığı yalnızca test sayfasının Kaynak kutusunda küçük yazıyla durur.
- **Sayı biçimi:** Sitede ondalık ayırıcı virgüldür (1,5 g/dL), binlik ayırıcı kullanılmaz (1500 mg/dL). "Orijinal metni göster" altındaki PDF metnine dokunulmaz.
- **Test sayfası:** Stabilite tablosu (numune tipi × sıcaklık), hemoliz/lipemi/ikter limitleri, e 801 testlerinde biotin, diğer numune notları, labın kendi notları, kaynak (method sheet sürümü, tarihi, sayfası) ve "Orijinal metni göster" ile PDF'teki cümlelerin aynısı.
- **Hemoliz uyarıları:** Method sheet hemolizli numuneyi tamamen reddediyorsa (Folate III) test sayfasında kırmızı "Hemolizli numune kullanılmaz" uyarısı çıkar. Bir Hb limiti verip ayrıca gözle görülür hemolizi olan numunenin analiz edilmemesini istiyorsa (IgE II, PTH) amber "Gözle görülür hemolizde çalışılmaz" uyarısı ve altında limit gösterilir.
- **"Bu numune kabul edilir mi?":** Cihazın verdiği H, L, I index değerleri girilir; site her biri için "Uygun" ya da "Limit aşıldı" yazar. e 801 limitleri konsantrasyon olarak yazılıdır; method sheet index ile konsantrasyon arasındaki karşılığı açıkça vermiyorsa site karşılaştırma yapmaz ve "Değerlendirmeyi lab yapmalı" yazar. **Bu kontrol yalnızca yardımcıdır.**
- **Sarı etiket:** "Lab tarafından henüz doğrulanmadı" yazan kayıtlar kontrol raporuyla onaylanmamıştır.
- **Duvar tablosu:** Tüm testlerin listesi yalnızca buradadır. Üst bardaki tablo simgesi tüm testleri A4'e yazdırılabilir bir tabloda gösterir. Tek bir test sayfası da "Yazdır" ile A4'e basılabilir.
- **İnternetsiz çalışma:** Site bir kez açıldıktan sonra internet yokken de açılır.

## Telefona uygulama gibi ekleme

- **iPhone (Safari):** Siteyi açın → alttaki paylaş simgesi → **Ana Ekrana Ekle**.
- **Android (Chrome):** Siteyi açın → sağ üstteki üç nokta → **Ana ekrana ekle** (ya da **Uygulamayı yükle**).

## Yeni method sheet gelince ne yapılır?

1. Roche eLabDoc'tan yeni PDF'leri indirin ve hepsini tek bir **zip** dosyası yapın.
2. Claude'a zip'i yükleyip şunu yazın:

> "Yeni method sheet'ler ekte. README'deki güncelleme adımlarını izle: `scripts/cikar.py` ile veriyi çıkar, `scripts/kontrol.py` ile otomatik kontrolü çalıştır, değişen testleri, şüpheli testleri, cihaz dışı PDF'leri ve sürüm çakışmalarını bana listele, `scripts/rapor.py` ile kontrol raporunu hazırla. Ben onaylayınca yayına al. PDF'leri repoya koyma."

3. Claude size bir **kontrol raporu** (tek HTML sayfa) verir. Her testte çıkarılan değerle PDF'teki orijinal cümle yan yana durur. Her test için **Doğru** ya da **Düzeltilecek** işaretleyin, en altta **Listeyi hazırla** deyip çıkan metni Claude'a yapıştırın.
4. Doğru işaretlenen testlerin sarı "doğrulanmadı" etiketi kalkar. Bir testin PDF'i değişirse o testin onayı kendiliğinden düşer ve yeniden kontrol edilmesi gerekir.

## Lab notu nasıl eklenir? (kod bilmeden)

Lab notları sitede Roche bilgisinden ayrı renkte, **"Lab notu"** başlığıyla görünür.

1. GitHub'da repoyu açın, `data` klasörüne, sonra `lab-notlari.json` dosyasına tıklayın.
2. Sağ üstteki kalem simgesine (**Edit this file**) tıklayın.
3. `"notlar": [` satırının altındaki listeye yeni bir not ekleyin. Her not süslü parantez içindedir ve notların arasında **virgül** olmalıdır:

```json
{
  "kisaAd": "K",
  "cihaz": "",
  "not": "Bizde 4 saati geçen potasyum numunesi kabul edilmez.",
  "tarih": "2027-01-15"
}
```

- `kisaAd`: Testin sitede kalın yazan kısa adı, aynen (örn. `ALTL`, `TSH`).
- `cihaz`: `"c 502"` veya `"e 801"`. Boş bırakırsanız (`""`) not iki cihazdaki kartta da görünür.
- `not`: Notun metni. İçinde çift tırnak (`"`) kullanmayın.
- `tarih`: Notun eklendiği tarih, `YYYY-AA-GG` biçiminde.

4. Sayfanın altındaki **Commit changes** düğmesine basın. Bir iki dakika içinde sitede görünür.

**Dikkat:** İki not arasına mutlaka virgül koyun, son notun arkasına koymayın. Kaydettikten sonra site boş açılırsa büyük ihtimalle bir virgül ya da tırnak eksiktir. Dosyanın geçmişinden (**History**) önceki hâline dönebilir ya da Claude'a "lab-notlari.json bozuldu, düzelt" diyebilirsiniz.

## Testin diğer adları nasıl eklenir?

`data/es-anlamlilar.json` dosyasında her testin kısa adının karşısında o testin diğer adları yazar (Türkçe adı, yaygın kısaltmalar, eski ve İngilizce adlar):

```json
"ALTL": ["ALT", "SGPT", "GPT", "Alanin aminotransferaz", "Alanine aminotransferase"],
```

- Bu adlar test sayfasında test adının altında **Diğer adları** satırında görünür (uzun listede ilk 5'i, kalanı "tümünü göster" ile) ve arama bu adların hepsiyle çalışır.
- Yeni ad eklemek için ilgili satırdaki listeye tırnak içinde, virgülle ayırarak ekleyin.
- Bu adlar method sheet'ten değil, genel laboratuvar bilgisinden hazırlanmıştır; kontrol raporunda da ayrıca gösterilir.
- Yalnızca kesin eş anlamlıları ekleyin. Başka bir testle karışabilecek adları (ör. "TG": trigliserid mi tiroglobulin mi?) ya da ayrı bir testin adını (ör. "demir" UIBC için) eklemeyin.

### Test grubu nasıl atanır?

Grup, method sheet'te açıkça yazıyorsa (örn. "Intended use" bölümünde "tumor marker", "therapeutic drug monitoring", "hormone") PDF'ten otomatik alınır. Emin olunamayan testlerde boş kalır ve sitede "Grubu belirtilmemiş" altında görünür. Bunları lab `data/test-gruplari.json` dosyasından atar:

```json
"gruplar": {
  "K": "Klinik kimya",
  "TSH": "Hormon",
  "CEA|e 801": "Tümör belirteci"
}
```

Anahtar testin kısa adıdır; yalnızca bir cihaz için geçerli olsun isterseniz `"KISAAD|c 502"` yazın. Method sheet'ten gelen grup varsa o geçerlidir. Kullanılabilecek gruplar: Klinik kimya, Spesifik protein, İlaç düzeyi, İdrar/BOS, Hormon, Tümör belirteci, Kardiyak belirteç, Anemi ve vitamin, Enfeksiyon serolojisi, Kemik metabolizması, Diğer.

## Veri nasıl çıkarılıyor ve kontrol ediliyor?

Tek kaynak Roche method sheet PDF'leridir. Hiçbir değer ezberden, internetten ya da başka testlerden tahmin edilerek yazılmaz. PDF'te olmayan bilgi sitede "Method sheet'te belirtilmemiş" olarak görünür.

**Şu anki veri:** 77 test: 37 klinik kimya (cobas c 502) ve 40 immünoassay (Elecsys; belgeler cobas e 411/601/602 için yazılmış, lab e 801/802 için de geçerli olduğunu bildirdi). Kaynak Türkçe Roche method sheet'leri (2015–2021 tarihli); lab bu bilgilerin güncel olduğunu bildirdi. Her testin method sheet sürümü ve tarihi test sayfasındaki "Kaynak" kutusunda yazar.

Scriptler `scripts/` klasöründedir (Python 3, `pip install -r scripts/requirements.txt`; kontrol için ayrıca `pdftotext` gerekir):

| Adım | Komut | Ne yapar |
|---|---|---|
| 1 | `python3 -I scripts/cikar.py <pdf-klasörü>` | PDF'lerden kısa ad, tam ad, ACN, numune tipleri, stabilite, HIL, notlar, kaynak ve orijinal cümleleri çıkarır, `data/testler.json`'a yazar. Aynı testin birden fazla sürümü varsa en yeni tarihliyi seçer. c 502 dışındaki belgeleri ayırır. Kalıba uymayan metni tahmin etmeden aynen alır ve testi **şüpheli** listesine koyar. `scripts/manuel.json` içindeki elle düzeltmeler (her biri gerekçesiyle) en son uygulanır. |
| 2 | `python3 -I scripts/kontrol.py <pdf-klasörü>` | Her değeri iki ayrı PDF okuyucuyla (pdfplumber ve pdftotext) PDF'te arar. Sıcaklık ile süre aynı ifadede, HIL limiti anahtar kelimesiyle birlikte bulunmalıdır. Hata varsa listeler. |
| 3 | `python3 -I scripts/rapor.py` | Laboratuvar için kontrol raporu sayfasını üretir (`kontrol.html`). Sayfa sitede https://numune-rehberi.github.io/kontrol.html adresindedir; ana sayfadan link verilmez, arama motorları indekslemez. Telefonda kullanılabilir, işaretler tarayıcıda saklanır, bir testin verisi değişirse o testin işareti kendiliğinden düşer. |
| 4 | `python3 -I scripts/dogrula.py <liste.txt>` | Rapordan kopyalanan listeyi işler; doğru işaretlenen testler `dogrulandi: true` olur. |

Çıktılar (`scripts/cikti/`) ve PDF'ler repoya girmez (`.gitignore`). `scripts/elabdoc-ingilizce/` klasörü eLabDoc'taki İngilizce method sheet'ler için hazırlanmış eski hattır; İngilizce PDF'ler gelirse oradan başlanabilir.

## Dosyalar

| Dosya | İçerik |
|---|---|
| `index.html`, `site.css`, `site.js` | Sitenin kendisi (saf HTML/CSS/JavaScript, kütüphane yok). |
| `sw.js`, `manifest.webmanifest` | İnternetsiz çalışma ve "ana ekrana ekle". |
| `404.html` | Bulunamayan sayfalar için. |
| `data/testler.json` | Method sheet'lerden çıkarılan veri. Elle düzenlenmez, scriptlerle üretilir. |
| `data/lab-notlari.json` | Labın kendi kuralları. Elle düzenlenebilir. |
| `data/es-anlamlilar.json` | Testlerin diğer adları (test sayfasında görünür, aramada kullanılır). Elle düzenlenebilir. |
| `data/test-gruplari.json` | Method sheet'ten grubu çıkmayan testlerin grubu. Elle düzenlenebilir. |
| `scripts/` | Veri çıkarma, doğrulama ve kontrol raporu scriptleri. |
| `icons/`, `favicon.ico` | Site ve telefon ikonları, paylaşım görseli. |

## Site güncellenmiyor gibi görünürse

Yeni sürüm yayınlandıktan sonra ilk açılışta site kendini bir kez yeniler. Yine de eski görünüyorsa bilgisayarda **Ctrl+Shift+R** (Mac'te **Cmd+Shift+R**) yapın, telefonda sayfayı kapatıp yeniden açın. Kod dosyalarının listesi değişirse `sw.js` içindeki `SURUM` numarası artırılmalıdır.

## GitHub Pages ayarı

Site açık ve `main` dalından yayınlanıyor. Kapanırsa: repoda **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, `/ (root)` → Save**.

## Ziyaret sayımı

Ziyaret istatistikleri için çerezsiz Umami kullanılır. Arama metni, index değerleri veya hasta verisi toplanmaz.

Kod `index.html` ve `404.html` sayfalarının sonundadır; `kontrol.html`'de yoktur. Script sayfadan sonra yüklenir ve çevrimdışı önbelleğe alınmaz; internet yokken ya da engellendiğinde site normal çalışır. Sayfa görüntülemelerinin yanında yalnızca şu olaylar sayılır: `test-acildi` (yalnızca testin kısa adı), `arama-yapildi` (arama yapıldığı bilgisi, metin yok), `kabul-kontrolu-kullanildi` (değerler yok), `yazdir`, `duvar-tablosu`.

## Lisans

Kod [MIT lisansı](LICENSE) ile paylaşılmıştır. Telif sahibi: Zehra Yılmaz.

**Lisans yalnızca kodu kapsar. Test verileri Roche Diagnostics method sheet'lerinden derlenmiştir ve Roche'a aittir.**
