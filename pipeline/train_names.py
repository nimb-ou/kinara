"""A clean name for each express: its own name if it has one, else its two ends of today. The book's names have broken words and old towns."""
import re
from pathlib import Path
HERE = Path(__file__).resolve().parent.parent
KINDS = [('Vande Bharat Sleeper', 'Vande Bharat Sleeper'), ('Vande Bharat|Vandae', 'Vande Bharat Express'), ('Namo Bharat', 'Namo Bharat Rapid Rail'), ('Amrit Bharat', 'Amrit Bharat Express'), ('Humsafar|Hum safar|Hamsafar|Humsafer', 'Humsafar Express'), ('Garib ?Rath', 'Garib Rath Express'),
         ('Tejas', 'Tejas Express'), ('Antyodaya|Antodaya', 'Antyodaya Express'), ('Jan ?Sadharan', 'Jan Sadharan Express'), ('Jan ?Sha ?tab ?a?di|Jan Satabdi|Jan ?Shtabdi|Jansatabdi|Janshatabadi', 'Jan Shatabdi Express'), ('Shatab ?a?di', 'Shatabdi Express'),
         ('Raj ?dhani', 'Rajdhani Express'), ('Duronto', 'Duronto Express'), ('Double Decker', 'Double Decker Express'), ('Gatiman', 'Gatiman Express'), ('Uday', 'Uday Express'), ('Suvidha', 'Suvidha Express'), ('Sampark Kranti', 'Sampark Kranti Express'), ('Rajya ?Rani', 'Rajya Rani Express'), ('Maha ?mana|Mahamna', 'Mahamana Express'), ('Jan ?Sewa', 'Jan Sewa Express'), ('Vivek', 'Vivek Express'), ('Swarna ?Jayan ?ti', 'Swarna Jayanti Express'), ('Mail', 'Mail'), ('Inter ?city', 'Intercity Express')]
def loose(s): return r'(?<![a-z])' + r'[\s\-.]*'.join(re.escape(c) for c in re.sub(r'[\s\-.]', '', s.lower())) + r'(?![a-z])'
OWN = []
for l in open(HERE/'content/train-names.txt', encoding='utf-8'):
    l = l.split('#')[0].strip()
    if l: a, _, b = l.partition('='); a = a.strip(); OWN += [(a, re.compile(loose(x))) for x in [a, *[y.strip() for y in b.split(',') if y.strip()]]]
OWN.sort(key=lambda x: -len(x[1].pattern))
def own(title, a='', b=''):
    """The train's own name; a word that is only one of its two ends does not count (Somnath, Gomti Nagar)."""
    t = title.lower(); ends = f'{a} {b}'.lower(); return next((o for o, p in OWN if p.search(t) and o.lower() not in ends), None)
def sort_of(title): return next((v for k, v in KINDS if re.search(k, title, re.I)), None)
def clean(title, a, b, fast):
    """title: as in the book; a, b: its ends; fast: superfast."""
    o, k = own(title, a, b), sort_of(title)
    if o:
        if re.search(r'(Express|Mail)$', o): return o
        if k and k not in ('Mail', 'Intercity Express', 'Sampark Kranti Express') and not k.startswith(o): return f'{o} {k}'
        return f'{o} {"Mail" if k == "Mail" and o in ("Malabar",) else "Express"}'
    return f'{a} – {b} {k or ("Superfast Express" if fast else "Express")}'

def pairs(names):
    """names: number -> (name, ends). A train and its return share their own name: some titles in the book leave it out one way."""
    out = {}
    for n, (nm, e) in names.items():
        m = str(int(n) + (1 if int(n) % 2 else -1)).zfill(5); o = names.get(m)
        if o and ' – ' in nm and ' – ' not in o[0] and o[1] == e[::-1]: out[n] = o[0]
    return out
