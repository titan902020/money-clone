"""Report of expenses from receipts (design A: light, bank-style, 2 pages). Usage: python3 scripts/make-report.py [data.json]
Without an argument it pulls data.json from the private data repo via gh. Output: reports/Чеки_<from>-<to>.pdf (the .html next to it is the source)."""
import json, html, os, math, subprocess, sys
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from collections import defaultdict
tz = ZoneInfo('Europe/Chisinau')
HERE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'reports'); os.makedirs(HERE, exist_ok=True)
d = json.load(open(sys.argv[1])) if len(sys.argv) > 1 else json.loads(subprocess.run(['gh','api','repos/titan902020/money-clone-data/contents/data.json','-H','Accept: application/vnd.github.raw'],capture_output=True,text=True,check=True).stdout)
cat = {c['id']: c for c in d['categories']}; acc = {a['id']: a['name'] for a in d['accounts']}
tx = sorted([t for t in d['transactions'] if t.get('receipt') and t['type']=='expense'], key=lambda t:t['ts'])
dt = lambda t: datetime.fromtimestamp(t['ts']/1000, tz)
f = lambda x: f"{x:,.2f}".replace(',', '\u00a0')
e = html.escape
tot = sum(t['amount'] for t in tx); A, B = dt(tx[0]), dt(tx[-1]); days=(B.date()-A.date()).days+1
bc=defaultdict(float); nc=defaultdict(int); ba=defaultdict(float); bs=defaultdict(float); ns=defaultdict(int); bd=defaultdict(float)
def store(t): return (t.get('note') or '').replace('maib: ','').split(' (')[0].strip()[:28]
for t in tx:
    bc[t['categoryId']]+=t['amount']; nc[t['categoryId']]+=1; ba[acc[t['accountId']]]+=t['amount']; bs[store(t)]+=t['amount']; ns[store(t)]+=1; bd[dt(t).date()]+=t['amount']
cats=sorted(bc.items(), key=lambda x:-x[1]); stores=sorted(bs.items(), key=lambda x:-x[1])
big=max(tx,key=lambda t:t['amount']); ds=[A.date()+timedelta(days=i) for i in range(days)]; mx=max(bd.values())
NOTE="Доп. фото (нижняя часть чека с QR, банковская квитанция, повтор снимка) привязаны к своим операциям и отдельно не считаются: IMG_5974 (к 5975), IMG_5985 (к 5998), IMG_6014 (к 6013), IMG_6018 (к 6017). Время трёх операций (Moldretail 42,28, Imensitate 216,95) взято по времени фото. Платежи через банк maib в отчёт не входят."
period=f"{A:%d.%m.%Y} — {B:%d.%m.%Y}"
def row(t): return (f"{dt(t):%d.%m}{'' if t.get('noTime') else dt(t).strftime(' %H:%M')}", e((t.get('note') or '')[:30]), cat[t['categoryId']], acc[t['accountId']], t['amount'])

def donut(cx,cy,R,r,colors_vals,bg):
    s='';a0=-math.pi/2;T=sum(v for _,v in colors_vals)
    for c,v in colors_vals:
        a1=a0+v/T*2*math.pi-0.012
        x0,y0,x1,y1=cx+R*math.cos(a0),cy+R*math.sin(a0),cx+R*math.cos(a1),cy+R*math.sin(a1)
        xi1,yi1,xi0,yi0=cx+r*math.cos(a1),cy+r*math.sin(a1),cx+r*math.cos(a0),cy+r*math.sin(a0)
        big_=1 if a1-a0>math.pi else 0
        s+=f"<path d='M{x0:.2f} {y0:.2f} A{R} {R} 0 {big_} 1 {x1:.2f} {y1:.2f} L{xi1:.2f} {yi1:.2f} A{r} {r} 0 {big_} 0 {xi0:.2f} {yi0:.2f}Z' fill='{c}'/>"
        a0+=v/T*2*math.pi
    return s
def daysvg(W,H,color,txt,grid,labels=True):
    bw=W/len(ds); s=f"<svg viewBox='0 0 {W} {H}' width='100%' height='{H}'>"
    for g in (0.5,1): y=H-16-g*(H-30); s+=f"<line x1='0' x2='{W}' y1='{y:.1f}' y2='{y:.1f}' stroke='{grid}' stroke-width='.6'/>"
    for i,x in enumerate(ds):
        h=bd.get(x,0)/mx*(H-30); s+=f"<rect x='{i*bw+1.5:.1f}' y='{H-16-h:.1f}' width='{bw-3:.1f}' height='{max(h,0):.1f}' rx='2' fill='{color}'/>"
        if labels and (x.day%2==1 or len(ds)<20): s+=f"<text x='{i*bw+bw/2:.1f}' y='{H-4}' font-size='7.5' text-anchor='middle' fill='{txt}'>{x.day}</text>"
    return s+"</svg>"
def page(css,body):
    return f"<!doctype html><html><meta charset=utf-8><style>@page{{size:A4;margin:0}}*{{box-sizing:border-box}}body{{margin:0;font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}}.pg{{width:210mm;height:296.6mm;overflow:hidden;position:relative;page-break-after:always}}.pg:last-child{{page-break-after:auto}}.n{{text-align:right;white-space:nowrap}}{css}</style>{body}</html>"
def render(name,doc):
    p=f"{HERE}/{name}.html"; open(p,'w').write(doc)
    pdf=f"{HERE}/{name}.pdf"
    subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','--headless=new','--disable-gpu','--no-pdf-header-footer',f'--print-to-pdf={pdf}','file://'+p],capture_output=True)
    print(pdf)
rows=[row(t) for t in tx]; half=(len(rows)+1)//2
ccount=len(cats)

# ---------- A: light bank ----------
def listA(rs): return ''.join(f"<tr><td class=st><i style='background:{r[2]['color']}'></i><b>{r[1]}</b><small>{r[0]} · {e(r[2]['name'])} · {e(r[3])}</small></td><td class=n><b>{f(r[4])}</b></td></tr>" for r in rs)
catsA=''.join(f"<div class=cr><i style='background:{cat[k]['color']}'></i><span class=cn>{e(cat[k]['name'])}</span><span class=cc>{nc[k]}</span><span class=ca>{f(v)}</span><span class=cp>{v/tot*100:.0f}%</span><div class=bar><s style='width:{v/cats[0][1]*100:.0f}%;background:{cat[k]['color']}'></s></div></div>" for k,v in cats)
stA=''.join(f"<div class=cr><span class=rk>{i+1}</span><span class=cn>{e(k)}</span><span class=cc>{ns[k]}</span><span class=ca>{f(v)}</span></div>" for i,(k,v) in enumerate(stores[:12]))
cssA="""
.pg{background:#fff;color:#14161b;padding:13mm 13mm 0}
.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #14161b;padding-bottom:8px}
h1{font-size:22px;margin:0;letter-spacing:-.3px}.per{color:#6b7280;font-size:11px}
.hero{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:10px;margin-top:16px}
.card{background:#f2f5fa;border-radius:14px;padding:16px 16px;min-width:0}.card span{font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:.5px}.card b{display:block;font-size:22px;margin-top:3px;white-space:nowrap}
.card.big{background:#14161b;color:#fff}.card.big span{color:#9ca3af}.card.big b{font-size:40px}
.g4{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:10px}.g4 .card b{font-size:18px}
h2{font-size:12px;text-transform:uppercase;letter-spacing:.8px;color:#6b7280;margin:24px 0 8px;font-weight:600}
.cr{display:grid;grid-template-columns:12px 1fr 28px 78px 34px;gap:6px;align-items:center;padding:8px 0 7px;border-bottom:1px solid #eef0f4;font-size:12.5px;position:relative}
.cr i{width:9px;height:9px;border-radius:3px}.cn{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.cc{color:#9ca3af;text-align:right}.ca{text-align:right;font-weight:600;white-space:nowrap}.cp{text-align:right;color:#6b7280}
.bar{grid-column:2/6;height:4px;background:#eef0f4;border-radius:2px;margin-top:-1px}.bar s{display:block;height:4px;border-radius:2px}
.two{display:grid;grid-template-columns:1.25fr 1fr;gap:16px}
.st .cr,.two>div:last-child .cr{grid-template-columns:16px 1fr 24px 74px}.rk{color:#9ca3af;font-size:10px}
.lists{display:grid;grid-template-columns:1fr 1fr;gap:18px}
table{width:100%;border-collapse:collapse;font-size:12px;height:222mm}td{padding:5px 3px;border-bottom:1px solid #eef0f4}td.dt{color:#6b7280;width:62px;white-space:nowrap}td.st{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:150px;padding-left:12px;position:relative}td.st i{position:absolute;left:0;top:50%;margin-top:-12px;width:4px;height:24px;border-radius:2px}td.st small{display:block;color:#6b7280;font-size:9.5px;margin-top:1px;overflow:hidden;text-overflow:ellipsis}
.note{color:#6b7280;font-size:9.5px;line-height:1.5;margin-top:14px}
.tot{display:flex;justify-content:space-between;border-top:2px solid #14161b;margin-top:8px;padding-top:7px;font-weight:700;font-size:13px}
"""
bodyA=f"""<div class=pg><div class=hd><h1>Расходы по чекам</h1><div class=per>{period} · {days} дн. · MDL</div></div>
<div class=hero><div class='card big'><span>Итого расходов</span><b>{f(tot)}</b></div><div class=card><span>Чеков</span><b>{len(tx)}</b></div><div class=card><span>В среднем за день</span><b>{f(tot/days)}</b></div></div>
<div class=g4><div class=card><span>Средний чек</span><b>{f(tot/len(tx))}</b></div><div class=card><span>Самый большой</span><b>{f(big['amount'])}</b></div>{''.join(f"<div class=card><span>{e(k)}</span><b>{f(v)}</b></div>" for k,v in ba.items())}</div>
<h2>Расходы по дням</h2>{daysvg(690,150,'#3D6BFF','#9ca3af','#e5e7eb')}
<div class=two><div><h2>Категории</h2>{catsA}</div><div><h2>Топ магазинов</h2>{stA}<h2>Счета</h2>{''.join(f"<div class=cr><span></span><span class=cn>{e(k)}</span><span></span><span class=ca>{v/tot*100:.0f}%</span></div>" for k,v in ba.items())}</div></div></div>
<div class=pg><div class=hd><h1>Все операции</h1><div class=per>{len(tx)} чеков · {period}</div></div><div class=lists style='margin-top:10px'><table>{listA(rows[:half])}</table><table>{listA(rows[half:])}</table></div><div class=tot><span>Итого</span><span>{f(tot)} MDL</span></div><div class=note>{NOTE}</div></div>"""
render(f"Чеки_{A:%d.%m}-{B:%d.%m.%Y}",page(cssA,bodyA))
