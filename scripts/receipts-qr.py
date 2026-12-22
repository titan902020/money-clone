#!/usr/bin/env python3
"""Bulk receipts: read the QR on each photo (macOS Vision), fetch the receipt from the tax site (mev.sfs.md),
match it to an operation by total + date, and (with --apply) attach photo+text to the data repo.
Usage (add --create to also create operations for receipts that have none): python3 scripts/receipts-qr.py [folder]            # dry run, prints the table
       python3 scripts/receipts-qr.py [folder] --apply    # uploads confirmed matches (needs `gh auth login`)"""
import sys, os, re, json, html, base64, subprocess, tempfile, urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo
HERE = os.path.dirname(os.path.abspath(__file__)); REPO = 'titan902020/money-clone-data'
args = [a for a in sys.argv[1:] if not a.startswith('--')]; APPLY = '--apply' in sys.argv; CREATE = '--create' in sys.argv
folder = os.path.expanduser(args[0] if args else '~/Documents/Claude/money-clone/receipts-inbox')
tz = ZoneInfo('Europe/Chisinau')
exe = os.path.join(tempfile.gettempdir(), 'mc-qr')
if not os.path.exists(exe): subprocess.run(['swiftc', '-O', os.path.join(HERE, 'qr.swift'), '-o', exe], check=True, capture_output=True)
qr = {}
for line in subprocess.run([exe, folder], capture_output=True, text=True).stdout.splitlines():
    f, _, p = line.partition('\t'); qr[f] = p if p != '-' else None
def fetch(u):
    r = subprocess.run(['curl', '-sL', '-m', '25', '-A', 'Mozilla/5.0', u], capture_output=True).stdout.decode('utf8', 'ignore')
    r = re.sub(r'(?s)<(script|style|svg|head)[^>]*>.*?</\1>', '', r); r = html.unescape(re.sub(r'<[^>]+>', '\n', r))
    return [x.strip() for x in r.split('\n') if x.strip()]
def parse(L):
    try: i = L.index('Ajutor cu completarea') + 1
    except ValueError: i = 0
    txt = '\n'.join(L[i:]); tot = re.search(r'TOTAL\s*\n\s*([\d.,]+)', txt); d = re.search(r'DATA\s+(\d\d)\.(\d\d)\.(\d{4})', txt); o = re.search(r'ORA\s+(\d\d):(\d\d)', txt)
    if not (tot and d): return None
    ts = datetime(int(d[3]), int(d[2]), int(d[1]), int(o[1]) if o else 12, int(o[2]) if o else 0, tzinfo=tz).timestamp() * 1000
    return {'store': L[i], 'total': float(tot[1].replace(',', '.')), 'ts': ts, 'text': txt}
data = json.loads(subprocess.run(['gh', 'api', f'repos/{REPO}/contents/data.json', '-H', 'Accept: application/vnd.github.raw'], capture_output=True, text=True, check=True).stdout)
txs = [t for t in data['transactions'] if t['type'] != 'transfer' and not t.get('receipt')]; used = set(); rows = []
for f in sorted(qr):
    row = {'file': f, 'url': qr[f]}
    urls = [x for x in (qr[f] or '').split(' | ') if re.match(r'https?://\S+sfs\.md/', x)]
    if urls:
        qr[f] = row['url'] = urls[0]
        try: row['rc'] = parse(fetch(qr[f]))
        except Exception as e: row['err'] = str(e)[:40]
    rc = row.get('rc')
    if rc:
        c = sorted([t for t in txs if t['id'] not in used and abs(t['amount'] - rc['total']) < 0.011], key=lambda t: abs(t['ts'] - rc['ts']))
        if c and abs(c[0]['ts'] - rc['ts']) < 36 * 3600 * 1000: row['tx'] = c[0]; used.add(c[0]['id'])
    rows.append(row)
import hashlib
CATS = [('DACIA', 'c0'), ('IMENSITATE', 'c0'), ('MOLDRETAIL', 'c0'), ('CAROLINA', 'c0'), ('ALKOUSA', 'imp-lunch'), ('PROANGRO', 'imp-coffee'), ('VOLTA', 'c6'), ('MAROVI', 'c3')]
have = {t['id'] for t in data['transactions']}; seen = set()
if CREATE:
    for r in rows:
        rc = r.get('rc')
        if not rc or r.get('tx'): continue
        key = (rc['ts'], rc['total'])
        if key in seen: r['dup'] = True; continue
        seen.add(key); tid = 'rc-' + hashlib.md5(r['url'].encode()).hexdigest()[:10]
        if tid in have: continue
        cash = re.search(r'NUMERAR|CASH', rc['text'])
        r['tx'] = {'id': tid, 'type': 'expense', 'accountId': 'ks' if cash else 'card', 'categoryId': next((c for k, c in CATS if k in rc['store'].upper()), 'c0'),
                   'amount': rc['total'], 'ts': int(rc['ts']), 'note': rc['store'].replace('S.R.L.', '').replace('S.A.', '').strip(' "').title(), 'noTime': False, 'new': True}
cat = {c['id']: c['name'] for c in data['categories']}
ok = [r for r in rows if r.get('tx')]
for r in rows:
    rc, t = r.get('rc'), r.get('tx')
    s = f"{r['file']:15}"
    if r.get('dup'): s += 'дубль чека (то же время и сумма), пропускаю'
    elif t and t.get('new'): s += f"СОЗДАМ {datetime.fromtimestamp(rc['ts']/1000, tz):%d.%m %H:%M} {rc['total']:>8.2f}  {t['note'][:20]:20} {cat.get(t['categoryId'])} / {t['accountId']}"
    elif t: s += f"OK   {datetime.fromtimestamp(rc['ts']/1000, tz):%d.%m %H:%M} {rc['total']:>8.2f}  {rc['store'][:22]:22} -> {cat.get(t['categoryId'], '?')} {datetime.fromtimestamp(t['ts']/1000, tz):%d.%m}"
    elif rc: s += f"НЕТ  {datetime.fromtimestamp(rc['ts']/1000, tz):%d.%m %H:%M} {rc['total']:>8.2f}  {rc['store'][:22]:22} операции нет"
    elif r.get('err'): s += 'ОШИБКА страницы ' + r['err']
    elif r['url']: s += 'QR не от налоговой: ' + r['url'][:30]
    else: s += 'нет QR / не прочитался'
    print(s)
print(f"\nНайдено операций: {len(ok)} из {len(rows)}; без QR: {sum(1 for r in rows if not r['url'])}")
if APPLY and ok:
    def api(method, path, body=None):
        cmd = ['gh', 'api', '-X', method, f'repos/{REPO}/contents/{path}'] + (['--input', '-'] if body else [])
        return subprocess.run(cmd, input=json.dumps(body) if body else None, capture_output=True, text=True)
    for r in ok:
        t = r['tx']; tmp = tempfile.mktemp(suffix='.jpg')
        subprocess.run(['sips', '-Z', '1600', '-s', 'format', 'jpeg', '-s', 'formatOptions', '55', os.path.join(folder, r['file']), '--out', tmp], capture_output=True)
        for ext, raw in (('jpg', open(tmp, 'rb').read()), ('txt', r['rc']['text'].encode())):
            ex = api('GET', f"receipts/{t['id']}.{ext}"); body = {'message': 'receipt', 'content': base64.b64encode(raw).decode()}
            if ex.returncode == 0: body['sha'] = json.loads(ex.stdout)['sha']
            assert api('PUT', f"receipts/{t['id']}.{ext}", body).returncode == 0, 'upload failed ' + r['file']
        os.remove(tmp)
    for _ in range(3):  # re-read data.json right before writing, retry on a conflicting edit
        j = json.loads(api('GET', 'data.json').stdout); d = json.loads(base64.b64decode(j['content']))
        ids = {r['tx']['id'] for r in ok}
        have2 = {t['id'] for t in d['transactions']}
        for r in ok:
            if r['tx'].get('new') and r['tx']['id'] not in have2: d['transactions'].append({k: v for k, v in r['tx'].items() if k != 'new'})
        for t in d['transactions']:
            if t['id'] in ids: t['receipt'] = True
        d['updatedAt'] = int(datetime.now().timestamp() * 1000)
        res = api('PUT', 'data.json', {'message': 'receipts', 'sha': j['sha'], 'content': base64.b64encode(json.dumps(d, ensure_ascii=False, indent=1).encode()).decode()})
        if res.returncode == 0: print('Прикреплено:', len(ok)); break
    else: print('Не удалось записать data.json (его меняли параллельно). Фото загружены, повтори запуск.')
