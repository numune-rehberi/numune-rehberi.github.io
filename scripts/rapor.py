#!/usr/bin/env python3
"""Lab doğrulaması için tek sayfalık HTML kontrol raporu üretir.

Kullanım:
    python3 -I scripts/rapor.py [--veri data/testler.json] [--cikti scripts/cikti/kontrol-raporu.html]

Rapor tarayıcıda açılır. Her testte çıkarılan değer ile PDF'teki orijinal cümle yan yana durur.
"Doğru" işaretlenen testler en alttaki kutuda kopyalanabilir liste olarak toplanır.
Bu liste Claude'a yapıştırılınca scripts/dogrula.py ile ilgili kayıtların dogrulandi alanı true yapılır.
"""
import argparse
import html
import json
import os

BURASI = os.path.dirname(os.path.abspath(__file__))
KOK = os.path.dirname(BURASI)


def e(s):
    return html.escape(str(s if s is not None else ''))


def hil_yaz(o, harf):
    if not o or o.get('durum') in (None, 'belirtilmemis'):
        return "<i>Method sheet'te belirtilmemiş</i>"
    if o.get('durum') == 'yasak':
        return '<b class="kirmizi">KULLANILMAMALI</b>'
    parca = []
    if 'indexLimit' in o:
        y = o.get('yaklasikKonsantrasyon')
        parca.append(f'<b>{harf} index ≤ {e(o["indexLimit"])}</b>' + (f' (≈ {e(y["deger"])} {e(y["birim"])})' if y else ''))
    for k, ad in (('konjuge', 'Konjuge'), ('ankonjuge', 'Ankonjuge')):
        if k in o:
            y = o[k].get('yaklasikKonsantrasyon')
            parca.append(f'{ad}: <b>{harf} index ≤ {e(o[k]["indexLimit"])}</b>' + (f' (≈ {e(y["deger"])} {e(y["birim"])})' if y else ''))
    if 'konsantrasyonLimit' in o:
        k = o['konsantrasyonLimit']
        parca.append(f'<b>{e(k.get("madde", ""))} ≤ {e(k["deger"])} {e(k["birim"])}</b>')
    if o.get('durum') == 'metin':
        parca.append('<i>Sayısal limit yok, metin aynen alındı</i>')
    if o.get('kapsam'):
        parca.append(f'Kapsam: {e(o["kapsam"])}')
    for n in o.get('not', []) or []:
        parca.append(f'<span class="not">Not: {e(n)}</span>')
    return '<br>'.join(parca)


def test_html(t, supheler, hatalar):
    o = t.get('orijinalMetin', {})
    stab = ''.join(f'<tr><td>{e(s["numuneTipi"])}</td><td>{e(s["sicaklik"])}</td><td><b>{e(s["sure"])}</b></td><td>{e(s.get("kosul", ""))}</td></tr>'
                   for s in t.get('stabilite', [])) or '<tr><td colspan="4"><i>Stabilite bulunamadı</i></td></tr>'

    def orj(alan):
        v = o.get(alan) or []
        v = v if isinstance(v, list) else [v]
        return '<br><br>'.join(e(x) for x in v) or "<i>PDF'te yok</i>"

    sup = ''.join(f'<li>{e(x)}</li>' for x in supheler)
    hat = ''.join(f'<li>{e(x)}</li>' for x in hatalar)
    k = t.get('kaynak', {})
    return f'''
<section class="test{' supheli' if supheler else ''}" id="{e(t['id'])}">
  <header>
    <label class="dogru"><input type="checkbox" data-id="{e(t['id'])}"> Doğru</label>
    <h2>{e(t['kisaAd'])} <small>{e(t['tamAd'])}</small></h2>
    <p class="kaynak">{e(k.get('dosya'))} · {e(k.get('versiyon'))} · {e(k.get('tarih'))} · {e(k.get('sayfa'))}</p>
    {f'<div class="uyari"><b>Elle bakılmalı:</b><ul>{sup}</ul></div>' if sup else ''}
    {f'<div class="hata"><b>Otomatik kontrol hatası:</b><ul>{hat}</ul></div>' if hat else ''}
  </header>
  <table>
    <thead><tr><th>Alan</th><th>Çıkarılan değer</th><th>PDF'teki orijinal metin</th></tr></thead>
    <tbody>
      <tr><td>ACN (c 502)</td><td>{e(t.get('acn'))}</td><td></td></tr>
      <tr><td>Numune tipleri</td><td>{'<br>'.join(e(x) for x in t.get('numuneTipleri', []))}</td><td></td></tr>
      <tr><td>Stabilite</td><td><table class="ic"><tr><th>Numune</th><th>Sıcaklık</th><th>Süre</th><th>Koşul</th></tr>{stab}</table></td><td>{orj('stabilite')}</td></tr>
      <tr><td>Hemoliz</td><td>{hil_yaz(t.get('hemoliz'), 'H')}</td><td>{orj('hemoliz')}</td></tr>
      <tr><td>Lipemi</td><td>{hil_yaz(t.get('lipemi'), 'L')}</td><td>{orj('lipemi')}</td></tr>
      <tr><td>İkter</td><td>{hil_yaz(t.get('ikter'), 'I')}</td><td>{orj('ikter')}</td></tr>
      <tr><td>Diğer notlar</td><td colspan="2">{'<br>'.join('• ' + e(x) for x in t.get('digerNotlar', [])) or '<i>Yok</i>'}</td></tr>
    </tbody>
  </table>
  <label class="notkutu">Düzeltme notu (yanlış bir şey varsa yazın): <input type="text" data-not="{e(t['id'])}"></label>
</section>'''


CSS = '''
body{font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#f6f8fa;color:#1b1f24}
main{max-width:1200px;margin:auto;padding:16px 16px 260px}
h1{font-size:1.4rem;margin:8px 0}
.ozet{background:#fff;border:1px solid #d8dee4;border-radius:10px;padding:12px 16px}
.test{background:#fff;border:1px solid #d8dee4;border-radius:12px;margin:16px 0;padding:12px 16px;break-inside:avoid}
.test.supheli{border-left:6px solid #d4a72c}
.test.isaretli{border-color:#1a7f37;box-shadow:0 0 0 2px #1a7f37 inset}
h2{margin:0;font-size:1.25rem}h2 small{font-weight:400;color:#57606a;font-size:.9rem}
.kaynak{color:#57606a;font-size:.85rem;margin:2px 0 8px}
.dogru{float:right;font-weight:700;font-size:1.1rem;background:#e3f6e8;color:#1a7f37;padding:6px 12px;border-radius:8px;cursor:pointer}
.dogru input{width:20px;height:20px;vertical-align:middle}
.uyari{background:#fff3c4;border-radius:8px;padding:6px 12px;margin:6px 0;font-size:.9rem}
.hata{background:#fdeceb;color:#b42318;border-radius:8px;padding:6px 12px;margin:6px 0}
.uyari ul,.hata ul{margin:4px 0;padding-left:18px}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #d8dee4;padding:6px 8px;vertical-align:top;text-align:left}
thead th{background:#eef1f4}
td:first-child{width:110px;font-weight:600}
td:nth-child(2){width:42%}
table.ic td,table.ic th{font-size:.85rem;padding:3px 5px;font-weight:400}
table.ic td:first-child{width:auto}
.not{color:#57606a;font-size:.85rem}
.kirmizi{color:#b42318}
.notkutu{display:block;margin-top:8px;font-size:.9rem}.notkutu input{width:100%;padding:6px;font:inherit}
#cikti{position:fixed;left:0;right:0;bottom:0;background:#1b1f24;color:#fff;padding:10px 16px;box-shadow:0 -2px 10px rgba(0,0,0,.2)}
#cikti textarea{width:100%;height:110px;font:13px ui-monospace,monospace}
#cikti button{font:inherit;padding:6px 14px;border-radius:8px;border:0;margin-right:8px;cursor:pointer}
@media print{#cikti,.notkutu{display:none}main{padding-bottom:0}}
'''

JS = '''
const anahtar='nr-rapor-'+document.body.dataset.surum;
let durum={};try{durum=JSON.parse(localStorage.getItem(anahtar)||'{}')}catch(e){}
function kaydet(){try{localStorage.setItem(anahtar,JSON.stringify(durum))}catch(e){}}
function guncelle(){
  const dogru=[],notlar=[];
  document.querySelectorAll('[data-id]').forEach(c=>{c.closest('section').classList.toggle('isaretli',c.checked);if(c.checked)dogru.push(c.dataset.id)});
  document.querySelectorAll('[data-not]').forEach(i=>{if(i.value.trim())notlar.push(i.dataset.not+': '+i.value.trim())});
  document.getElementById('liste').value='DOĞRULANAN ('+dogru.length+'/'+document.querySelectorAll('[data-id]').length+'):\\n'+dogru.join(', ')+(notlar.length?'\\n\\nDÜZELTME NOTLARI:\\n'+notlar.join('\\n'):'');
}
document.querySelectorAll('[data-id]').forEach(c=>{c.checked=!!(durum.d||{})[c.dataset.id];c.addEventListener('change',()=>{durum.d=durum.d||{};durum.d[c.dataset.id]=c.checked;kaydet();guncelle()})});
document.querySelectorAll('[data-not]').forEach(i=>{i.value=(durum.n||{})[i.dataset.not]||'';i.addEventListener('input',()=>{durum.n=durum.n||{};durum.n[i.dataset.not]=i.value;kaydet();guncelle()})});
document.getElementById('kopyala').addEventListener('click',()=>{const t=document.getElementById('liste');t.select();try{navigator.clipboard.writeText(t.value)}catch(e){document.execCommand('copy')}});
guncelle();
'''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--veri', default=os.path.join(KOK, 'data', 'testler.json'))
    ap.add_argument('--cikti', default=os.path.join(BURASI, 'cikti', 'kontrol-raporu.html'))
    a = ap.parse_args()
    veri = json.load(open(a.veri, encoding='utf-8'))
    sup_yol = os.path.join(BURASI, 'cikti', 'supheli.json')
    kon_yol = os.path.join(BURASI, 'cikti', 'kontrol.json')
    supheli = json.load(open(sup_yol, encoding='utf-8')) if os.path.exists(sup_yol) else {}
    kontrol = json.load(open(kon_yol, encoding='utf-8')) if os.path.exists(kon_yol) else {}
    testler = sorted(veri['testler'], key=lambda t: (not supheli.get(t['id']), t['kisaAd']))
    govde = ''.join(test_html(t, supheli.get(t['id'], []), kontrol.get('hatalar', {}).get(t['id'], [])) for t in testler)
    n_sup = sum(1 for t in testler if supheli.get(t['id']))
    sayfa = f'''<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Numune Rehberi – Kontrol raporu</title><style>{CSS}</style></head>
<body data-surum="{e(veri['meta'].get('sonGuncelleme'))}"><main>
<h1>Numune Rehberi – Kontrol raporu</h1>
<div class="ozet">
<p><b>{len(testler)} test</b> (cobas c 502). Veri tarihi: {e(veri['meta'].get('sonGuncelleme'))}. {e(veri['meta'].get('kaynakNotu', ''))}</p>
<p>Otomatik kontrol: {e(kontrol.get('kontrolSayisi', '–'))} kontrol, <b>{e(kontrol.get('hataSayisi', '–'))} hata</b>. Her sayı PDF metninde iki ayrı okuyucuyla arandı.</p>
<p><b>{n_sup} test sarı kenarlı</b>: bunlarda PDF düzeni farklıydı veya ek bilgi var; en üstte listelendi, önce bunlara bakın.</p>
<p>Nasıl kullanılır: Her testte soldaki çıkarılan değeri sağdaki PDF metniyle karşılaştırın. Doğruysa sağ üstteki <b>Doğru</b> kutusunu işaretleyin. Yanlışsa düzeltme notu yazın.
İşaretler bu tarayıcıda saklanır. Bitince alttaki <b>Kopyala</b> düğmesine basın ve metni Claude'a yapıştırın.</p>
</div>
{govde}
</main>
<div id="cikti"><textarea id="liste" readonly></textarea><button id="kopyala" type="button">Kopyala</button><small>Bu metni Claude'a yapıştırın.</small></div>
<script>{JS}</script></body></html>'''
    os.makedirs(os.path.dirname(a.cikti), exist_ok=True)
    with open(a.cikti, 'w', encoding='utf-8') as f:
        f.write(sayfa)
    print('Rapor yazıldı:', a.cikti)


if __name__ == '__main__':
    main()
