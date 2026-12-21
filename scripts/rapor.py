#!/usr/bin/env python3
"""Lab doğrulaması için kontrol raporu sayfasını (kontrol.html) üretir.

Kullanım:
    python3 -I scripts/rapor.py [--veri data/testler.json] [--cikti kontrol.html]

Sayfa sitede numune-rehberi.github.io/kontrol.html adresinde yayınlanır (ana sayfadan link yok,
arama motorları indekslemez). Telefonda rahat kullanılacak şekilde: her test alt alta, her alanda
çıkarılan değer ile PDF'teki orijinal metin, büyük "Doğru" kutusu ve düzeltme notu.
İşaretler tarayıcıda saklanır. Bir testin verisi sonradan değişirse o testin işareti kendiliğinden düşer.
En alttaki "Kopyala" ile çıkan metin Claude'a yapıştırılır; scripts/dogrula.py bu metni işler.

scripts/cikti/supheli.json ve scripts/cikti/kontrol.json varsa (cikar.py ve kontrol.py üretir)
şüpheli testler en üstte sarı kenarla, otomatik kontrol sonucu da özet kutusunda gösterilir.
"""
import argparse
import hashlib
import html
import json
import os
import re

BURASI = os.path.dirname(os.path.abspath(__file__))
KOK = os.path.dirname(BURASI)


def e(s):
    return html.escape(str(s if s is not None else ''))


def yaz(s):
    """Sitedeki gösterim: ondalık ayırıcı virgül, NH -heparin → NH4-heparin.
    Yalnızca "Sitede" sütununda kullanılır; PDF metnine dokunulmaz."""
    s = str(s if s is not None else '')
    s = re.sub(r'(\d)\.(\d)', r'\1,\2', s)
    return re.sub(r'\bNH -heparin', 'NH4-heparin', s)


def y(s):
    return e(yaz(s))


def sayi(n):
    if isinstance(n, float) and n.is_integer():
        n = int(n)
    return yaz(n)


def hb_gdl(k):
    """Hemoglobin limitleri sitede mg/dL gösterilir (1 g/dL = 1000 mg/dL)."""
    return bool(re.match(r'(?i)^g/dl$', k.get('birim') or '')) and bool(re.match(r'(?i)^(hb|hemoglobin)', k.get('madde') or ''))


def diger_adlar(t, es):
    """Sitedeki "Diğer adları" satırı: data/es-anlamlilar.json, kısa ad ve tam adla aynı olanlar hariç."""
    def kucuk(x):
        return str(x or '').replace('İ', 'i').replace('I', 'ı').lower().strip()
    gorulen = {kucuk(t['kisaAd']), kucuk(t.get('tamAd', ''))}
    sonuc = []
    for a in es.get(t['kisaAd'], []) or []:
        n = kucuk(a)
        if n and n not in gorulen:
            gorulen.add(n)
            sonuc.append(a)
    return sonuc


def hemoliz_turu(t):
    o = t.get('hemoliz') or {}
    if o.get('durum') == 'yasak':
        return 'yasak'
    if not t.get('hemolizYasak'):
        return ''
    return 'gozle' if ('indexLimit' in o or o.get('konsantrasyonLimit')) else 'yasak'


def parmak_izi(t):
    """Testin verisinden kısa bir özet. Veri değişince işaret geçersiz olur."""
    kopya = {k: v for k, v in t.items() if k != 'dogrulandi'}
    return hashlib.sha1(json.dumps(kopya, ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()[:12]


def hil_yaz(o, harf, tur=''):
    if tur == 'yasak':
        bas = '<b class="kirmizi">Sitede kırmızı: Hemolizli numune kullanılmaz</b>'
    elif tur == 'gozle':
        bas = '<b class="amber">Sitede amber: Gözle görülür hemolizde çalışılmaz</b>'
    else:
        bas = ''
    if not o or o.get('durum') in (None, 'belirtilmemis'):
        return (bas + '<br>' if bas else '') + "<i>Method sheet'te belirtilmemiş</i>"
    if o.get('durum') == 'yasak':
        return '<b class="kirmizi">KULLANILMAZ</b>'
    parca = [bas] if bas else []
    if 'indexLimit' in o:
        yk = o.get('yaklasikKonsantrasyon')
        parca.append(f'<b>{harf} index ≤ {sayi(o["indexLimit"])}</b>' + (f' <span class="soluk">(≈ {sayi(yk["deger"])} {e(yk["birim"])})</span>' if yk else ''))
    for k, ad in (('konjuge', 'Konjuge'), ('ankonjuge', 'Ankonjuge')):
        if k in o:
            yk = o[k].get('yaklasikKonsantrasyon')
            parca.append(f'{ad}: <b>{harf} index ≤ {sayi(o[k]["indexLimit"])}</b>' + (f' <span class="soluk">(≈ {sayi(yk["deger"])} {e(yk["birim"])})</span>' if yk else ''))
    if 'konsantrasyonLimit' in o:
        k = o['konsantrasyonLimit']
        isr = '<' if k.get('isaret') == '<' else '≤'
        birim = k['birim']
        if hb_gdl(k):
            dm, birim = sayi(round(k['deger'] * 1000)), 'mg/dL'
        else:
            dm = y(k['degerMetni']) if k.get('degerMetni') is not None else sayi(k['deger'])
        parca.append(f'<b>{e(k.get("madde", ""))} {e(isr)} {dm} {e(birim)}</b>' + (f' <span class="soluk">({e(isr)} {y(k["diger"])})</span>' if k.get('diger') else ''))
    if o.get('durum') == 'metin':
        parca.append('<i>Sayısal limit yok, metin aynen alındı</i>')
    if o.get('etkiYonu'):
        parca.append(f'<span class="soluk">Etki: {y(o["etkiYonu"])}</span>')
    if o.get('madde'):
        parca.append(f'<span class="soluk">Test edilen: {y(o["madde"])}</span>')
    if o.get('kapsam'):
        parca.append(f'<span class="soluk">Geçerli numune: {y(o["kapsam"])}</span>')
    for n in o.get('not', []) or []:
        parca.append(f'<span class="not">Not: {y(n)}</span>')
    return '<br>'.join(parca)


def stabilite_yaz(t):
    satirlar = t.get('stabilite', [])
    if not satirlar:
        return '<i>Stabilite bulunamadı</i>'
    h = ''
    tipler = []
    for s in satirlar:
        if s['numuneTipi'] not in tipler:
            tipler.append(s['numuneTipi'])
    for tip in tipler:
        h += f'<div class="stab-tip">{y(tip)}</div><ul class="stab">'
        for s in satirlar:
            if s['numuneTipi'] != tip:
                continue
            h += f'<li><span class="sic">{e(s["sicaklik"])}</span><b>{y(s["sure"])}</b>' + (f'<span class="soluk"> · {y(s["kosul"])}</span>' if s.get('kosul') else '') + '</li>'
        h += '</ul>'
    return h


def orj(o, alan):
    v = o.get(alan) or []
    v = v if isinstance(v, list) else [v]
    if not v:
        return "<i>PDF'ten metin alınmadı</i>"
    return ''.join(f'<p>{e(x)}</p>' for x in v)


def alan(baslik, cikarilan, orijinal=None, lang='tr'):
    h = f'<div class="alan"><h3>{baslik}</h3><div class="ikili"><div class="cikan"><span class="etiket">Sitede</span>{cikarilan}</div>'
    if orijinal is not None:
        h += f'<div class="orj" lang="{lang}"><span class="etiket">PDF\'teki metin</span>{orijinal}</div>'
    return h + '</div></div>'


def test_html(t, supheler, hatalar, es_anlamlilar=None):
    o = t.get('orijinalMetin', {})
    k = t.get('kaynak', {})
    lang = 'tr' if k.get('dil') == 'Türkçe' else 'en'
    acn = ', '.join(f'{a.get("acn")} {a.get("ad")}' for a in t.get('acnDetay', []) or []) or (t.get('acn') or '')
    kodlar = ', '.join(f'{k.get("cihaz")} {k.get("tur")}: {k.get("kod")}' for k in t.get('testKodlari', []) or [])
    sup = ''.join(f'<li>{e(x)}</li>' for x in supheler)
    hat = ''.join(f'<li>{e(x)}</li>' for x in hatalar)
    tid = e(t['id'])
    kaynak = ' · '.join(e(x) for x in (k.get('versiyon'), k.get('tarih'), k.get('sayfa'), k.get('dosya')) if x)
    h = f'<section class="test{" supheli" if supheler else ""}" id="{tid}" data-test="{tid}" data-h="{parmak_izi(t)}">'
    h += f'<header><h2>{e(t["kisaAd"])} <span class="rozet">{e(t.get("cihaz"))}</span></h2><p class="tam">{e(t["tamAd"])}</p>'
    h += f'<p class="kaynak">{kaynak}</p>'
    if t.get('dogrulandi'):
        h += '<p class="onceden">Daha önce doğrulandı olarak işlenmiş.</p>'
    if sup:
        h += f'<div class="uyari"><b>Önce buna bakın:</b><ul>{sup}</ul></div>'
    if t.get('elleDuzenleme'):
        h += f'<div class="uyari"><b>Elle aktarıldı:</b> {e(t["elleDuzenleme"])}</div>'
    if hat:
        h += f'<div class="hata"><b>Otomatik kontrol hatası:</b><ul>{hat}</ul></div>'
    h += '</header>'
    kod_satir = (f'<b>ACN:</b> {e(acn)}<br>' if acn else '') + (f'<b>Test kodu:</b> {e(kodlar)}<br>' if kodlar else '')
    adlar = diger_adlar(t, es_anlamlilar or {})
    h += alan('Diğer adları <small class="soluk">(genel laboratuvar bilgisinden; method sheet\'te yok)</small>',
              e(' · '.join(adlar)) if adlar else '<i>Yok</i>')
    h += alan('Test kodu ve numune tipleri', kod_satir + '<b>Numune:</b> ' + y(', '.join(t.get('numuneTipleri', []))))
    h += alan('Stabilite', stabilite_yaz(t), orj(o, 'stabilite'), lang)
    h += alan('Hemoliz', hil_yaz(t.get('hemoliz'), 'H', hemoliz_turu(t)), orj(o, 'hemoliz'), lang)
    h += alan('Lipemi', hil_yaz(t.get('lipemi'), 'L'), orj(o, 'lipemi'), lang)
    h += alan('İkter', hil_yaz(t.get('ikter'), 'I'), orj(o, 'ikter'), lang)
    if t.get('biotin') or o.get('biotin'):
        b = t.get('biotin') or {}
        lim = b.get('limit')
        bt = (f'<b>Biotin {"&lt;" if lim.get("isaret") == "<" else "≤"} {sayi(lim.get("deger"))} {e(lim.get("birim"))}</b>' if lim else "<i>Method sheet'te belirtilmemiş</i>")
        bt += f'<br><span class="soluk">Bekleme: {y(b["beklemeSuresi"])}</span>' if b.get('beklemeSuresi') else ''
        h += alan('Biotin', bt, orj(o, 'biotin'), lang)
    diger = ''.join(f'<li>{y(x)}</li>' for x in t.get('digerNotlar', []) or [])
    h += alan('Diğer notlar', f'<ul class="notlar">{diger}</ul>' if diger else '<i>Yok</i>')
    h += f'''<div class="karar">
  <label class="dogru"><input type="checkbox" data-id="{tid}"><span class="kutu" aria-hidden="true"></span><span class="yazi">Doğru</span></label>
  <label class="notkutu"><span>Düzeltme notu <small>(yanlış bir şey varsa yazın)</small></span><textarea rows="2" data-not="{tid}" placeholder="Örn. 2–8 °C süresi PDF'te 5 gün yazıyor"></textarea></label>
</div></section>'''
    return h


CSS = '''
:root{--ana:#0B2545;--zemin:#F4F6F9;--yuzey:#fff;--yuzey-2:#F8F9FB;--cizgi:#D5DAE1;--cizgi-hafif:#E6E9EE;--yazi:#1A2230;--yazi-2:#3D4756;--soluk:#5B6573;
--yesil:#2F6B4F;--yesil-z:#EEF4F0;--kirmizi:#9E3A32;--kirmizi-z:#F7EEED;--amber:#7D5A1E;--amber-z:#F6F1E7}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--zemin);color:var(--yazi);font:16px/1.5 Inter,"IBM Plex Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-variant-numeric:tabular-nums}
.ust{background:var(--ana);color:#fff}
.ust-ic{max-width:960px;margin:auto;padding:16px}
.ust h1{margin:0;font-size:20px;font-weight:500}
.ust p{margin:4px 0 0;color:#B8C4D6;font-size:14px}
main{max-width:960px;margin:auto;padding:16px 16px 120px}
.ozet,.test,.bitir{background:var(--yuzey);border:1px solid var(--cizgi);border-radius:6px;padding:16px;margin:0 0 16px}
.ozet p{margin:0 0 8px}.ozet p:last-child{margin:0}
.ozet ol{margin:0 0 8px;padding-left:20px}
.filtre{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px}
.filtre button{font:inherit;font-size:15px;min-height:44px;padding:0 14px;border:1px solid var(--cizgi);background:var(--yuzey);color:var(--yazi-2);border-radius:4px;cursor:pointer}
.filtre button[aria-pressed="true"]{background:var(--ana);border-color:var(--ana);color:#fff}
.test.supheli{border-left:4px solid var(--amber)}
.test.isaretli{border-color:var(--yesil);border-left-width:4px}
.test header{margin-bottom:8px}
h2{margin:0;font-size:22px;font-weight:600;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rozet{font-size:12px;font-weight:500;border:1px solid var(--ana);color:var(--ana);border-radius:4px;padding:1px 6px}
.tam{margin:2px 0 0;color:var(--yazi-2)}
.kaynak{margin:4px 0 0;color:var(--soluk);font-size:13px;word-break:break-word}
.onceden{margin:8px 0 0;color:var(--yesil);font-size:14px}
.uyari,.hata{border-radius:4px;padding:8px 12px;margin:8px 0 0;font-size:14px}
.uyari{background:var(--amber-z);color:#4A3714;border:1px solid #E3D5B8}
.hata{background:var(--kirmizi-z);color:var(--kirmizi);border:1px solid #E5C9C6}
.uyari ul,.hata ul{margin:4px 0 0;padding-left:18px}
.alan{border-top:1px solid var(--cizgi-hafif);padding:12px 0}
.alan h3{margin:0 0 8px;font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--soluk)}
.ikili{display:grid;grid-template-columns:1fr;gap:8px}
.cikan,.orj{border-radius:4px;padding:8px 12px;font-size:15px;min-width:0;overflow-wrap:anywhere}
.cikan{background:var(--yuzey-2);border:1px solid var(--cizgi-hafif)}
.orj{background:#fff;border:1px dashed var(--cizgi)}
.orj p{margin:0 0 6px}.orj p:last-child{margin:0}
.etiket{display:block;font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--soluk);margin-bottom:4px}
.stab-tip{font-weight:600;margin-top:6px}.stab-tip:first-of-type{margin-top:0}
ul.stab{list-style:none;margin:2px 0 0;padding:0}
ul.stab li{display:flex;gap:12px;padding:2px 0}
.sic{min-width:118px;color:var(--yazi-2)}
.notlar{margin:0;padding-left:18px}
.soluk,.not{color:var(--soluk)}.not{font-size:14px}
.kirmizi{color:var(--kirmizi)}
.amber{color:#7D5A1E}
.karar{border-top:1px solid var(--cizgi-hafif);padding-top:12px;display:grid;gap:12px}
.dogru{display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 16px;border:2px solid var(--cizgi);border-radius:6px;cursor:pointer;font-size:19px;font-weight:600;color:var(--yazi-2);background:var(--yuzey);-webkit-tap-highlight-color:transparent;user-select:none}
.dogru input{position:absolute;opacity:0;width:1px;height:1px}
.kutu{width:30px;height:30px;border:2px solid var(--soluk);border-radius:4px;flex:none;display:grid;place-items:center;background:#fff}
.dogru input:checked~.kutu{background:var(--yesil);border-color:var(--yesil)}
.dogru input:checked~.kutu::after{content:"";width:9px;height:16px;border:solid #fff;border-width:0 3px 3px 0;transform:rotate(45deg) translate(-1px,-2px)}
.dogru:has(input:checked){border-color:var(--yesil);background:var(--yesil-z);color:var(--yesil)}
.dogru input:focus-visible~.kutu{outline:3px solid #7FA3D1;outline-offset:2px}
.notkutu span{display:block;font-size:15px;font-weight:500;margin-bottom:4px}
.notkutu small{font-weight:400;color:var(--soluk)}
.notkutu textarea{width:100%;min-height:56px;padding:10px 12px;font:inherit;font-size:16px;border:1px solid var(--cizgi);border-radius:4px;resize:vertical;background:#fff;color:var(--yazi)}
.notkutu textarea:focus{outline:2px solid var(--ana);outline-offset:1px}
.bitir h2{font-size:18px;font-weight:500}
.bitir textarea{width:100%;min-height:140px;margin:8px 0;padding:10px;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;border:1px solid var(--cizgi);border-radius:4px;background:var(--yuzey-2);color:var(--yazi)}
.btn{font:inherit;font-size:17px;font-weight:600;min-height:52px;padding:0 20px;border-radius:6px;border:1px solid var(--ana);background:var(--ana);color:#fff;cursor:pointer;width:100%}
.btn.ikincil{background:#fff;color:var(--ana)}
.kopya-durum{min-height:22px;margin:8px 0 0;font-size:14px;color:var(--yesil)}
.alt-cubuk{position:fixed;left:0;right:0;bottom:0;background:var(--yuzey);border-top:1px solid var(--cizgi);padding:10px 16px;padding-bottom:max(10px,env(safe-area-inset-bottom))}
.alt-ic{max-width:960px;margin:auto;display:flex;align-items:center;gap:12px}
.ilerleme{flex:1;font-size:15px}
.ilerleme b{font-weight:600}
.cubuk{height:6px;background:var(--cizgi-hafif);border-radius:3px;margin-top:4px;overflow:hidden}
.cubuk i{display:block;height:100%;background:var(--yesil);width:0}
.alt-cubuk .btn{width:auto;min-height:44px;font-size:15px}
.gizli{display:none!important}
@media (min-width:760px){.ikili{grid-template-columns:1fr 1fr}.karar{grid-template-columns:220px 1fr;align-items:start}.dogru{min-height:64px}}
@media print{.alt-cubuk,.karar,.filtre,.bitir{display:none}main{padding-bottom:0}.test{break-inside:avoid}}
'''

JS = r'''
(function(){
var ANAHTAR='nr-kontrol-isaretleri';
var durum={};
try{durum=JSON.parse(localStorage.getItem(ANAHTAR)||'{}')||{}}catch(e){durum={}}
durum.d=durum.d||{};durum.n=durum.n||{};
function kaydet(){try{localStorage.setItem(ANAHTAR,JSON.stringify(durum))}catch(e){}}
var testler=[].slice.call(document.querySelectorAll('[data-test]'));
var toplam=testler.length;
var filtre='hepsi';
function izi(id){var s=document.getElementById(id);return s?s.getAttribute('data-h'):''}
// Kayıtlı işaret, verinin o anki haline aitse geçerli
function isaretli(id){var x=durum.d[id];return !!x&&x===izi(id)}
function metin(){
  var dogru=[],notlar=[];
  testler.forEach(function(s){var id=s.getAttribute('data-test');if(isaretli(id))dogru.push(id);var n=(durum.n[id]||'').trim();if(n)notlar.push(id+': '+n.replace(/\s*\n\s*/g,' '))});
  return 'DOĞRULANAN ('+dogru.length+'/'+toplam+'):\n'+(dogru.join(', ')||'-')+(notlar.length?'\n\nDÜZELTME NOTLARI:\n'+notlar.join('\n'):'');
}
function guncelle(){
  var say=0;
  testler.forEach(function(s){var id=s.getAttribute('data-test');var v=isaretli(id);if(v)say++;s.classList.toggle('isaretli',v);
    s.classList.toggle('gizli',(filtre==='kalan'&&v)||(filtre==='supheli'&&!s.classList.contains('supheli')))});
  document.getElementById('sayac').textContent=say+' / '+toplam;
  document.getElementById('cubuk').style.width=(toplam?say*100/toplam:0)+'%';
  document.getElementById('liste').value=metin();
}
testler.forEach(function(s){
  var id=s.getAttribute('data-test');
  var c=s.querySelector('[data-id]'),n=s.querySelector('[data-not]');
  c.checked=isaretli(id);
  c.addEventListener('change',function(){if(c.checked)durum.d[id]=izi(id);else delete durum.d[id];kaydet();guncelle()});
  n.value=durum.n[id]||'';
  function boyut(){n.style.height='auto';n.style.height=Math.max(56,n.scrollHeight+2)+'px'}
  n.addEventListener('input',function(){durum.n[id]=n.value;if(!n.value)delete durum.n[id];kaydet();guncelle();boyut()});
  if(n.value)boyut();
});
[].forEach.call(document.querySelectorAll('[data-filtre]'),function(b){
  b.addEventListener('click',function(){filtre=b.getAttribute('data-filtre');
    [].forEach.call(document.querySelectorAll('[data-filtre]'),function(x){x.setAttribute('aria-pressed',String(x===b))});guncelle()});
});
function eskiYol(t){
  var ta=document.createElement('textarea');ta.value=t;ta.setAttribute('readonly','');
  ta.style.position='fixed';ta.style.top='0';ta.style.left='0';ta.style.opacity='0';ta.style.fontSize='16px';
  document.body.appendChild(ta);ta.focus();ta.select();ta.setSelectionRange(0,t.length);
  var ok=false;try{ok=document.execCommand('copy')}catch(e){}
  document.body.removeChild(ta);return ok;
}
function kopyala(){
  var t=metin(),d=document.getElementById('kopya-durum');
  function oldu(){d.textContent='Kopyalandı. Şimdi Claude\u2019a yapıştırabilirsiniz.'}
  function olmadi(){if(eskiYol(t)){oldu();return}var l=document.getElementById('liste');l.focus();l.select();d.textContent='Otomatik kopyalanamadı. Metin seçildi; uzun basıp Kopyala deyin.'}
  if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(t).then(oldu,olmadi)}else olmadi();
}
document.getElementById('kopyala').addEventListener('click',kopyala);
document.getElementById('kopyala-alt').addEventListener('click',function(){document.getElementById('bitir').scrollIntoView({behavior:'smooth'});kopyala()});
document.getElementById('temizle').addEventListener('click',function(){
  if(!window.confirm('Bu cihazdaki tüm işaretler ve notlar silinsin mi?'))return;
  durum={d:{},n:{}};kaydet();testler.forEach(function(s){s.querySelector('[data-id]').checked=false;var n=s.querySelector('[data-not]');n.value='';n.style.height=''});guncelle();
});
guncelle();
})();
'''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--veri', default=os.path.join(KOK, 'data', 'testler.json'))
    ap.add_argument('--cikti', default=os.path.join(KOK, 'kontrol.html'))
    a = ap.parse_args()
    veri = json.load(open(a.veri, encoding='utf-8'))
    sup_yol = os.path.join(BURASI, 'cikti', 'supheli.json')
    kon_yol = os.path.join(BURASI, 'cikti', 'kontrol.json')
    supheli = json.load(open(sup_yol, encoding='utf-8')) if os.path.exists(sup_yol) else {}
    kontrol = json.load(open(kon_yol, encoding='utf-8')) if os.path.exists(kon_yol) else {}
    es_yol = os.path.join(KOK, 'data', 'es-anlamlilar.json')
    es = json.load(open(es_yol, encoding='utf-8')).get('testler', {}) if os.path.exists(es_yol) else {}
    testler = sorted(veri['testler'], key=lambda t: (not supheli.get(t['id']), t['kisaAd']))
    govde = ''.join(test_html(t, supheli.get(t['id'], []), kontrol.get('hatalar', {}).get(t['id'], []), es) for t in testler)
    n_sup = sum(1 for t in testler if supheli.get(t['id']))
    meta = veri.get('meta', {})
    oto = (f'Otomatik kontrol: {e(kontrol.get("kontrolSayisi"))} kontrol, <b>{e(kontrol.get("hataSayisi"))} hata</b>. '
           'Her sayı PDF metninde iki ayrı okuyucuyla arandı.') if kontrol else ''
    sayfa = f'''<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0B2545">
<title>Kontrol raporu · Test Rehberi</title>
<link rel="icon" href="favicon.ico" sizes="any">
<link rel="icon" href="icons/icon.svg" type="image/svg+xml">
<style>{CSS}</style>
</head>
<body>
<header class="ust"><div class="ust-ic"><h1>Kontrol raporu</h1><p>Test Rehberi · {len(testler)} test · veri tarihi {e(meta.get('sonGuncelleme'))}</p></div></header>
<main>
<div class="ozet">
<p>{e(meta.get('kaynakNotu', ''))} {oto}</p>
<ol>
<li>Her testte <b>Sitede</b> kutusundaki değeri hemen altındaki <b>PDF'teki metin</b> ile karşılaştırın.</li>
<li><b>Diğer adları</b> satırı method sheet'ten değil, genel laboratuvar bilgisinden hazırlandı (arama ve test sayfası için). Yanlış ya da başka bir testle karışabilecek bir ad varsa düzeltme notuna yazın.</li>
<li>Hepsi doğruysa büyük <b>Doğru</b> kutusuna dokunun. Yanlış bir şey varsa düzeltme notu yazın.</li>
<li>İşaretler bu cihazın tarayıcısında saklanır; sayfayı kapatıp sonra devam edebilirsiniz.</li>
<li>Bitince en alttaki <b>Kopyala</b> düğmesine basın ve metni Claude'a yapıştırın.</li>
</ol>
{f'<p><b>{n_sup} test sarı kenarlı</b> ve en üstte: PDF düzeni farklıydı ya da ek bilgi var, önce bunlara bakın.</p>' if n_sup else ''}
</div>
<div class="filtre" role="group" aria-label="Göster">
<button type="button" data-filtre="hepsi" aria-pressed="true">Tümü</button>
<button type="button" data-filtre="kalan" aria-pressed="false">İşaretlenmemiş</button>
{'<button type="button" data-filtre="supheli" aria-pressed="false">Sarı kenarlılar</button>' if n_sup else ''}
</div>
{govde}
<section class="bitir" id="bitir">
<h2>Bitince</h2>
<p>Aşağıdaki metni kopyalayıp Claude'a yapıştırın. Doğru işaretlenen testlerin sitedeki sarı "doğrulanmadı" etiketi kalkar, notlar düzeltilir.</p>
<textarea id="liste" readonly aria-label="Claude'a yapıştırılacak metin"></textarea>
<button type="button" class="btn" id="kopyala">Kopyala</button>
<p class="kopya-durum" id="kopya-durum" role="status"></p>
<button type="button" class="btn ikincil" id="temizle">Bu cihazdaki işaretleri sıfırla</button>
</section>
</main>
<div class="alt-cubuk"><div class="alt-ic"><div class="ilerleme"><b id="sayac">0 / {len(testler)}</b> doğru işaretlendi<div class="cubuk"><i id="cubuk"></i></div></div>
<button type="button" class="btn" id="kopyala-alt">Kopyala</button></div></div>
<script>{JS}</script>
</body>
</html>
'''
    with open(a.cikti, 'w', encoding='utf-8') as f:
        f.write(sayfa)
    print('Rapor yazıldı:', a.cikti)


if __name__ == '__main__':
    main()
