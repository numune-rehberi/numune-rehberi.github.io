# Numune Rehberi

Roche **cobas c 502** (klinik kimya) ve **cobas e 801** (immünoassay) testleri için numune stabilitesi ve hemoliz, lipemi, ikter (HIL) şartlarını hızlıca gösteren site.

Adres: https://numune-rehberi.github.io/

> Bu site Roche method sheet'lerinden derlenmiştir ve resmi Roche belgesi değildir. Esas olan, kullanılan kit lotuna ait güncel method sheet'tir.

## Ne işe yarar?

- Test adını yazın (ALT, SGPT, potasyum, TSH, ACN kodu…). Harf hatalarına toleranslıdır.
- Kartta stabilite tablosu, HIL limitleri, e 801 testlerinde biotin, diğer notlar ve labın kendi notları görünür.
- "Bu numune kabul edilir mi?" kutusuna cihazın verdiği H, L, I index değerlerini girin. Site limitlerle karşılaştırır. **Bu kontrol yalnızca yardımcıdır, nihai karar laboratuvar sorumlusunundur.**
- Sık bakılan testler yıldızla favorilere eklenir (tarayıcıda saklanır).
- "Duvar tablosu" düğmesi tüm testleri A4'e yazdırılabilir bir tabloda gösterir.
- Telefonda tarayıcı menüsünden **"Ana ekrana ekle"** ile uygulama gibi eklenebilir ve internet yokken de açılır.

## Dosyalar

| Dosya | İçerik |
|---|---|
| `data/testler.json` | Roche method sheet'lerinden çıkarılan veri. Elle düzenlenmez, Claude'a güncelletilir. |
| `data/lab-notlari.json` | Labın kendi kuralları. Elle düzenlenebilir (aşağıdaki rehber). |
| `data/es-anlamlilar.json` | Aramada kullanılan Türkçe adlar ve kısaltmalar. Elle düzenlenebilir. |
| `index.html`, `style.css`, `app.js`, `sw.js` | Sitenin kodu. |
| `scripts/` | PDF'ten veri çıkaran ve kontrol eden Python scriptleri. |

Method sheet PDF'leri bu repoya **konmaz** (`.gitignore` engeller).

## Lab notu nasıl eklenir? (kod bilmeden)

1. GitHub'da repoyu açın ve `data` klasörüne, sonra `lab-notlari.json` dosyasına tıklayın.
2. Sağ üstteki kalem simgesine (**Edit this file**) tıklayın.
3. `"notlar": [` satırının altındaki listeye yeni bir not ekleyin. Her not süslü parantez içindedir ve notlar arasında **virgül** olmalıdır. Örnek:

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

4. Sayfanın altında **Commit changes** düğmesine basın. Bir iki dakika içinde sitede görünür.

Dikkat: Son notun arkasına virgül koymayın; iki not arasına mutlaka virgül koyun. Kaydettikten sonra site boş açılırsa büyük ihtimalle bir virgül ya da tırnak eksiktir. Dosyanın geçmişinden (**History**) önceki hâline dönebilir ya da Claude'a "lab-notlari.json bozuldu, düzelt" diyebilirsiniz.

## Eş anlamlı ad nasıl eklenir?

`data/es-anlamlilar.json` içinde ilgili grubu bulun ve `adlar` listesine yeni adı ekleyin, örn. `"adlar": ["demir", "serum demiri", "Fe", "yeni ad"]`. `eslesir` listesi, bu adların hangi testlere bağlanacağını belirler (testin İngilizce tam adında ya da kısa adında geçen bir kelime).

## Yeni method sheet gelince

PDF'leri indirip tek bir zip yapın, Claude'a yükleyin ve şunu yazın:

> "Yeni method sheet'ler ekte. README'deki güncelleme adımlarını izle: PDF'lerden veriyi çıkar, otomatik kontrolü çalıştır, değişen testleri ve şüpheli testleri bana listele, kontrol raporunu hazırla. Onaylayınca yayına al."

Güncellenen testlerin `dogrulandi` alanı yeniden `false` olur; lab kontrol raporuyla tekrar doğrular.

## GitHub Pages'i açma

1. Repoda **Settings** sekmesine girin.
2. Soldaki menüden **Pages**'e tıklayın.
3. **Build and deployment** altında **Source: Deploy from a branch** seçin.
4. **Branch** olarak `main`, klasör olarak `/ (root)` seçip **Save**'e basın.
5. Birkaç dakika sonra site https://numune-rehberi.github.io/ adresinde açılır.
