"""Monthly expense report (design A: light, bank-style). Receipts are broken down by what was bought (scripts/items.py).
Usage: python3 scripts/make-report.py [FROM TO [data.json]]   e.g. 2026-11-22 2026-12-22   (default: 22nd of previous month .. 22nd of this month)
Pulls data.json and receipts/*.txt from the private data repo via gh. Output: reports/Отчёт_<from>-<to>.pdf (+ .html). Not committed: reports/ is git-ignored."""
import json, html, os, subprocess, sys, re, base64, collections
from datetime import datetime, timedelta, date
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import items as IT
tz = ZoneInfo('Europe/Chisinau'); REPO = 'repos/titan902020/money-clone-data/contents/'
HERE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'reports'); os.makedirs(HERE, exist_ok=True)
gh = lambda p, raw=True: subprocess.run(['gh', 'api', REPO + p] + (['-H', 'Accept: application/vnd.github.raw'] if raw else []), capture_output=True, text=True).stdout
today = date.today(); end = date(today.year, today.month, 22); start = (end.replace(day=1) - timedelta(days=1)).replace(day=22)
a = sys.argv[1:]
if len(a) >= 2: start, end = date.fromisoformat(a[0]), date.fromisoformat(a[1])
d = json.load(open(a[2])) if len(a) > 2 else json.loads(gh('data.json'))
cat = {c['id']: c for c in d['categories']}; acc = {x['id']: x['name'] for x in d['accounts']}
t0 = datetime(start.year, start.month, start.day, tzinfo=tz).timestamp() * 1000; t1 = (datetime(end.year, end.month, end.day, tzinfo=tz) + timedelta(days=1)).timestamp() * 1000
SKIP = {'tr-expense', 'mbtx', 'mb27', 'mb29'}  # transit and cash withdrawals are not spending
ex = sorted([t for t in d['transactions'] if t['type'] == 'expense' and t0 <= t['ts'] < t1 and t.get('categoryId') not in SKIP], key=lambda t: t['ts'])
rc = [t for t in ex if t.get('receipt')]; nr = [t for t in ex if not t.get('receipt')]
dt = lambda t: datetime.fromtimestamp(t['ts'] / 1000, tz); f = lambda x: f"{x:,.2f}".replace(',', '\u00a0'); e = html.escape
tot = sum(t['amount'] for t in ex); trc = sum(t['amount'] for t in rc); tnr = sum(t['amount'] for t in nr)
days = (end - start).days + 1; period = f"{start:%d.%m.%Y} — {end:%d.%m.%Y}"
# --- items of receipts
G = collections.defaultdict(float); GN = collections.defaultdict(int); GI = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0.0]))
def norm(n): n = re.sub(r'\s+', ' ', re.sub(r'\b\d+([.,]\d+)?\s*(g|ml|l|kg|gr)\b', '', n, flags=re.I)).strip(' *»'); return n[:34]
lines = {}
for t in rc:
    txt = None
    it = IT.MANUAL.get(t['id'])
    if it is None:
        raw = gh('receipts/' + t['id'] + '.txt'); it = IT.parse(raw) if raw.strip() and 'Not Found' not in raw[:40] else []
    if not it: it = [(t.get('note') or 'чек', t['amount'])]
    lines[t['id']] = it
    for n, v in it:
        g = IT.FORCE.get(t['id']) or IT.group(n); G[g] += v; GN[g] += 1; x = GI[g][norm(n)]; x[0] += 1; x[1] += v
gtot = sum(G.values()); GCOL = {'Энергетики': '#F59E0B', 'Алкоголь': '#8B5CF6', 'Коктейли и бар': '#EC4899', 'Соки и газировка': '#06B6D4', 'Снэки и сладости': '#F97316', 'Готовая еда': '#EF4444', 'Кофе': '#92400E', 'Продукты': '#22C55E', 'Дом и быт': '#64748B', 'Здоровье': '#3D6BFF'}
gs = sorted(G.items(), key=lambda x: -x[1])
bc = collections.defaultdict(float); nc = collections.defaultdict(int); bd = collections.defaultdict(float)
for t in ex: bc[t['categoryId']] += t['amount']; nc[t['categoryId']] += 1; bd[dt(t).date()] += t['amount']
cats = sorted(bc.items(), key=lambda x: -x[1]); ds = [start + timedelta(days=i) for i in range(days)]; mx = max(bd.values())
def daysvg(W, H):
    bw = W / len(ds); s = f"<svg viewBox='0 0 {W} {H}' width='100%' height='{H}'>"
    for g in (0.5, 1): y = H - 16 - g * (H - 30); s += f"<line x1='0' x2='{W}' y1='{y:.1f}' y2='{y:.1f}' stroke='#e5e7eb' stroke-width='.6'/>"
    for i, x in enumerate(ds):
        h = bd.get(x, 0) / mx * (H - 30); s += f"<rect x='{i*bw+1.5:.1f}' y='{H-16-h:.1f}' width='{bw-3:.1f}' height='{h:.1f}' rx='2' fill='#3D6BFF'/>"
        if x.day % 2 == 1: s += f"<text x='{i*bw+bw/2:.1f}' y='{H-4}' font-size='7.5' text-anchor='middle' fill='#9ca3af'>{x.day}</text>"
    return s + "</svg>"
grow = ''.join(f"<div class=cr><i style='background:{GCOL[g]}'></i><span class=cn>{g}</span><span class=cc>{GN[g]}</span><span class=ca>{f(v)}</span><span class=cp>{v/gtot*100:.0f}%</span><div class=bar><s style='width:{v/gs[0][1]*100:.0f}%;background:{GCOL[g]}'></s></div></div>" for g, v in gs)
crow = ''.join(f"<div class=cr><i style='background:{cat[k]['color']}'></i><span class=cn>{e(cat[k]['name'])}</span><span class=cc>{nc[k]}</span><span class=ca>{f(v)}</span><span class=cp>{v/tot*100:.0f}%</span><div class=bar><s style='width:{v/cats[0][1]*100:.0f}%;background:{cat[k]['color']}'></s></div></div>" for k, v in cats)
def detail(g):
    r = sorted(GI[g].items(), key=lambda x: -x[1][1])[:7]
    return f"<div class=dg><h3><i style='background:{GCOL[g]}'></i>{g}<b>{f(G[g])}</b></h3>" + ''.join(f"<div class=di><span>{e(n)}</span><em>{c}×</em><b>{f(v)}</b></div>" for n, (c, v) in r) + (f"<div class=dm>и ещё {len(GI[g])-7}</div>" if len(GI[g]) > 7 else '') + "</div>"
det = ''.join(detail(g) for g, _ in gs)
def tr(t, extra=''): return f"<tr><td class=dt>{dt(t):%d.%m}</td><td class=st><b>{e(re.sub(r'^(maib|vb): ', '', t.get('note') or '')[:32])}</b><small>{e(cat[t['categoryId']]['name'])} · {e(acc[t['accountId']])}</small></td><td class=n><b>{f(t['amount'])}</b></td></tr>"
nrrows = ''.join(tr(t) for t in nr); rcrows = ''.join(tr(t) for t in rc)
css = """@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pg{width:210mm;height:296.6mm;overflow:hidden;position:relative;page-break-after:always;background:#fff;color:#14161b;padding:13mm 13mm 0}
.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #14161b;padding-bottom:8px}h1{font-size:22px;margin:0;letter-spacing:-.3px}.per{color:#6b7280;font-size:11px}
.hero{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:10px;margin-top:14px}.card{background:#f2f5fa;border-radius:14px;padding:14px 16px;min-width:0}.card span{font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:.5px}.card b{display:block;font-size:20px;margin-top:3px;white-space:nowrap}.card.big{background:#14161b;color:#fff}.card.big span{color:#9ca3af}.card.big b{font-size:38px}
h2{font-size:12px;text-transform:uppercase;letter-spacing:.8px;color:#6b7280;margin:20px 0 6px;font-weight:600}
.cr{display:grid;grid-template-columns:12px 1fr 22px 68px 30px;gap:5px;align-items:center;padding:7px 0 6px;border-bottom:1px solid #eef0f4;font-size:11.5px}.cr i{width:9px;height:9px;border-radius:3px}.cn{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.cc{color:#9ca3af;text-align:right}.ca{text-align:right;font-weight:600;white-space:nowrap}.cp{text-align:right;color:#6b7280}
.bar{grid-column:2/6;height:4px;background:#eef0f4;border-radius:2px;margin-top:-1px}.bar s{display:block;height:4px;border-radius:2px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:18px}.dgs{display:grid;grid-template-columns:1fr 1fr;gap:12px 18px}.dg h3{display:flex;align-items:center;gap:7px;font-size:13px;margin:0 0 4px;border-bottom:2px solid #14161b;padding-bottom:4px}.dg h3 i{width:9px;height:9px;border-radius:3px}.dg h3 b{margin-left:auto}
.di{display:grid;grid-template-columns:1fr 26px 70px;gap:4px;font-size:11px;padding:3px 0;border-bottom:1px solid #eef0f4}.di span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.di em{color:#9ca3af;font-style:normal;text-align:right}.di b{text-align:right;font-weight:600}.dm{font-size:10px;color:#9ca3af;padding-top:3px}
.lists{display:grid;grid-template-columns:1fr 1fr;gap:18px}table{width:100%;border-collapse:collapse;font-size:11.5px}td{padding:4px 3px;border-bottom:1px solid #eef0f4}td.dt{color:#6b7280;width:40px}td.st{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:130px}td.st b{display:block;font-weight:600}td.st small{color:#9ca3af;font-size:9.5px}td.n{text-align:right;white-space:nowrap}
.tot{display:flex;justify-content:space-between;border-top:2px solid #14161b;margin-top:8px;padding-top:7px;font-weight:700;font-size:13px}.note{color:#6b7280;font-size:9.5px;line-height:1.5;margin-top:12px}"""
NOTE = "Чеки разобраны по строкам: группа определяется по названию товара. Банковские траты без чека показаны одной суммой. Транзит и снятие наличных в расходы не входят. Данные VictoriaBank есть с 01.12.2026."
pg1 = f"""<div class=pg><div class=hd><h1>Расходы за месяц</h1><div class=per>{period} · {days} дн. · MDL</div></div>
<div class=hero><div class='card big'><span>Всего расходов</span><b>{f(tot)}</b></div><div class=card><span>По чекам ({len(rc)})</span><b>{f(trc)}</b></div><div class=card><span>Без чека ({len(nr)})</span><b>{f(tnr)}</b></div></div>
<h2>Расходы по дням</h2>{daysvg(690,120)}
<div class=two><div><h2>На что потрачено · по чекам</h2>{grow}</div><div><h2>Категории · все траты</h2>{crow}</div></div></div>"""
pg2 = f"""<div class=pg><div class=hd><h1>Что именно куплено</h1><div class=per>по строкам чеков · {len(rc)} чеков</div></div><div class=dgs style='margin-top:12px'>{det}</div></div>"""
half = (len(nr) + 1) // 2
pg3 = f"""<div class=pg><div class=hd><h1>Траты без чека</h1><div class=per>{len(nr)} операций · {f(tnr)} MDL</div></div><div class=lists style='margin-top:8px'><table>{''.join(tr(t) for t in nr[:half])}</table><table>{''.join(tr(t) for t in nr[half:])}</table></div><div class=tot><span>Итого без чека</span><span>{f(tnr)} MDL</span></div><div class=note>{NOTE}</div></div>"""
hr = (len(rc) + 1) // 2
pg4 = f"""<div class=pg><div class=hd><h1>Операции с чеком</h1><div class=per>{len(rc)} чеков · {f(trc)} MDL</div></div><div class=lists style='margin-top:8px'><table>{''.join(tr(t) for t in rc[:hr])}</table><table>{''.join(tr(t) for t in rc[hr:])}</table></div><div class=tot><span>Итого по чекам</span><span>{f(trc)} MDL</span></div></div>"""
name = f"Отчёт_{start:%d.%m}-{end:%d.%m.%Y}"; p = f"{HERE}/{name}.html"; open(p, 'w').write(f"<!doctype html><html><meta charset=utf-8><style>{css}</style>{pg1}{pg2}{pg3}{pg4}</html>")
subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '--headless=new', '--disable-gpu', '--no-pdf-header-footer', f'--print-to-pdf={HERE}/{name}.pdf', 'file://' + p], capture_output=True)
print(f"{HERE}/{name}.pdf", len(ex), f(tot))
