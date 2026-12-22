"""Line items of receipts -> product groups. parse(txt) works on the tax-site text (QR receipts) and OCR text; MANUAL holds items read by hand
from photos where there is no stored text. group(name) maps an item name to a product group."""
import re
GROUPS = ['Энергетики', 'Алкоголь', 'Коктейли и бар', 'Соки и газировка', 'Снэки и сладости', 'Готовая еда', 'Кофе', 'Продукты', 'Дом и быт', 'Здоровье']
RULES = [  # first match wins; patterns are lower-case substrings
 ('Здоровье', ['pasta de dinti', 'ciprofl', 'spray', 'consult', 'picaturi', 'medical']),
 ('Дом и быт', ['bec led', 'folie alum', 'sacose', 'punga oxo', 'ambalaj', 'fairy', 'detergent', 'gel-crema', 'gel crema', 'dus ', 'servet', 'hartie']),
 ('Энергетики', ['energiz', 'energ.', 'monst', 'huracan', 'adrenalin', 'gorilla', 'stalker', 'max speed', 'frups', 'non stop', ' hell ', 'hell ']),
 ('Алкоголь', ['vin ', 'vin\xa0', 'spumant', 'tequila', 'cabernet', 'merlot', 'fragolino', 'aperonne', 'slab alc', 'bostavan', 'cricova', 'castel', 'radacini', 'feteasca', 'sauvignon', 'bere ', 'whisky', 'vodca', 'coniac']),
 ('Готовая еда', ['kebab', 'saorma', 'șaorma', 'sandwich', 'burger', 'shaurma']),
 ('Кофе', ['cappuccino', 'espresso', 'latte ', 'americano', 'cafea']),
 ('Соки и газировка', ['naturalis', 'pepsi', '7up', 'mountain dew', 'mirinda', 'tymbark', 'darnik', 'pfanner', ' suc ', 'suc ', 'apa min', 'aqua', 'bautura carb', ' kola', ' cola', 'multifruct', 'sprite', 'fanta', 'bautura cu suc']),
 ('Снэки и сладости', ['chips', 'seminte', 'arahide', 'pesmeti', 'pufuleti', 'ciocolata', 'marmelada', 'kinder', 'napolitane', 'croissant', 'tubusoare', 'bisc', 'balconi', 'guma', 'calmar', 'pollock', 'snack', 'popcorn', 'miez de fl', 'foietaj', 'trandafir', 'vafe', 'bam-buk', 'leod', 'fruittella', 'bomboane', 'inghetata', 'orbit']),
]
def group(name):
    n = ' ' + name.lower() + ' '
    for g, ks in RULES:
        if any(k in n for k in ks): return g
    return 'Продукты'
def parse(txt):
    """-> list of (name, line_total). Understands '1.000 x 10.59' + next-line total and '1 buc x 23.29= 23.29 A'."""
    L = [l.strip() for l in txt.splitlines()]; out = []
    for i, l in enumerate(L):
        m = re.search(r'(?:buc|kg)?\s*x\s*([\d.]+)\s*(?:=|-)\s*([\d.]+)', l) if re.search(r'(buc|kg)\.?\s*x', l) else None
        q = re.match(r'^[»>\s]*([\d.]+)\s*x\s*([\d.]+)\s*$', l)
        tot = None
        if m: tot = float(m[2])
        elif q:
            nxt = L[i+1] if i+1 < len(L) else ''
            t = re.match(r'^([\d.]+)\s+[A-H]$', nxt)
            tot = float(t[1]) if t else round(float(q[1])*float(q[2]), 2)
        if tot is None: continue
        j = i-1
        while j >= 0 and (re.match(r'^[\d.\s»>x=-]+$', L[j]) or re.match(r'^\d+\s*(buc|kg)', L[j]) or 'reducere' in L[j].lower()): j -= 1
        out.append((L[j] if j >= 0 else '?', tot))
    return out
MANUAL = {  # id -> [(name, total)], read from photos by hand
 'rc-o6054': [('Bautura energizanta Frups Solar Flash 250ml', 9.99)],
 'rc-o5873': [('BANZAI Seminte 55g x2', 9.50), ('BALCONI Pandi span Snack', 43.45), ('DARNIK Bautura cu suc Multifruct', 16.95), ('ORBIT Guma', 11.45)],
 'rc-o5877': [('Ambalaj Oxy-Biodegradable', 2.00), ('Pufuleti Croco pizza 150g', 23.99), ('Bautura slab alc Fragolino 750ml', 49.99), ('Bautura slab alc Aperonne 750ml', 49.99), ('Ciocolata Pobeda cu lapte', 39.99), ('Gel-crema de dus MilMil 1L', 50.99)],
 'rc-o5964': [('Spumant APRIO', 49.90), ('Bautura Monster energizanta', 25.05), ('Suc Pfanner', 19.35), ('Suc Pfanner', 22.50)],
 'rc-o5975': [('Ciprofloxazin picaturi oftalmice', 27.70)],
 'rc-o5976': [('Arahide Mix Eat in crusta 90g', 9.99)],
 'rc-o5998': [('Pilfud 5% spray', 215.96)],
 'pzj36cai': [('Consultatie oftalmologica (consult)', 500.00)],
 'z6cyskyn': [('Kebab (Tasty Kebab)', 80.00)],
 'rc-o6013': [('Chicken + El Gran + Blue burger', 294.00), ('Kola', 59.00)],
 'rc-o6015': [('Напиток в баре La Mamuca (чека нет, только слип банка)', 27.00)],
 'rc-o6040': [('Коктейль Heartbreaker', 140.00), ('Коктейль Basilio', 140.00), ('Коктейль Green Book', 140.00), ('Коктейль French Breakfast', 140.00)],
}
FORCE = {'rc-o6015': 'Коктейли и бар', 'rc-o6040': 'Коктейли и бар'}
