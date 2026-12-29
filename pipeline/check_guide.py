"""Checks the guide against the places' own websites and the pages it cites. Writes content/checks.json, which guide.py applies.
web: own (the page names the place), other (someone else's page), dead, closed (refuses scripts); phone: own if the place's own site shows it;
cite: named, not named, closed. Pages are only read as text. Run: .venv/bin/python -I pipeline/check_guide.py"""
import collections, concurrent.futures as cf, datetime, difflib, glob, html, json, os, re, ssl, unicodedata, urllib.parse, urllib.request
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
TOWN = {t[0]: t[1] for t in json.load(open('content/towns.json'))}; FIX = json.load(open('content/fixes.json')) if os.path.exists('content/fixes.json') else {}
G = [{**json.load(open(f)), 'id': os.path.basename(f)[:-5], 'name': TOWN[os.path.basename(f)[:-5]]} for f in sorted(glob.glob('content/guide/*.json'))]
for t in G:
    for k in ('do', 'eat', 'drink', 'stay'):
        for x in t.get(k) or []: x.update({a: b for a, b in FIX.get(f"{t['id']}|{k}|{x['name']}", {}).items() if a in ('phone', 'web', 'src')}); x['phone'] = re.sub(r'\D', '', x.get('phone') or '')[-10:]
ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
HEAD = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'en'}
DULL = set('the a an and of at in by on to for with from hotel hotels resort resorts homestay homestays home stay stays restaurant restaurants cafe beach house bar lodge villa villas guest guesthouse family toddy shop boat boats ride tour tours visit walk temple fort lighthouse kerala near view inn residency heritage backwater backwaters sunset town main road room rooms tourist international luxury club spa'.split())
plain = lambda s: re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFKD', html.unescape(s)).encode('ascii', 'ignore').decode().lower()).strip()
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u if '://' in u else 'http://' + u, headers=HEAD), timeout=15, context=ctx) as f:
            return 'ok', f.geturl(), f.read(4_000_000).decode('utf-8', 'replace')
    except Exception as e: return ('closed' if getattr(e, 'code', 0) in (401, 403, 405, 406, 429, 503) else 'dead'), u, ''
def numbers(s):
    """Numbers in phone links first, then those in the visible text."""
    s = re.sub(r'(?is)<(script|style|svg)\b.*?</\1>', ' ', s); links = re.findall(r'(?i)(?:tel:|callto:|wa\.me/|phone=)([+%\d\s().\-]{8,24})', s); text = html.unescape(re.sub(r'(?s)<[^>]+>', ' ', s)); out = []
    for m in links + re.findall(r'(?<![\d.,/])((?:\+?91[\s\-]*|0)?\(?0?\d{2,5}\)?[\s\-.]{0,3}\d{2,8}(?:[\s\-]\d{2,6}){0,2})(?![\d/])', text):
        d = re.sub(r'\D', '', urllib.parse.unquote(m)); d = d[2:] if len(d) == 12 and d.startswith('91') else d.lstrip('0')
        if len(d) == 10 and re.match(r'[6-9]|4[679]|48|82|8[0135]', d) and len(set(d)) > 3: out.append(d)
    return list(dict.fromkeys(out))
def key(name, town): return [w for w in plain(name).split() if w not in DULL and w not in plain(town).split() and len(w) > 2]
def site(job):
    t, k, x = job; st, final, s = get(x['web']); r = {'web': st}
    if st == 'ok':
        host = urllib.parse.urlparse(final).netloc.lower(); text = plain(re.sub(r'(?s)<[^>]+>', ' ', s)); toks = key(x['name'], t['name']) or plain(x['name']).split()
        social = re.search(r'(facebook|instagram|youtube|google|linktr|booking|airbnb|makemytrip|goibibo|agoda|tripadvisor)\.', host)
        mine = sum(w in text or w in host.replace('-', '') for w in toks) >= max(1, (len(toks) + 1) // 2)
        r['web'] = 'other' if social or not mine else 'own'; pages = [s]
        if r['web'] == 'own':
            for l in list(dict.fromkeys(urllib.parse.urljoin(final, h) for h in re.findall(r'href=["\']([^"\'#]+)', s) if re.search(r'contact|reach|about', h, re.I)))[:3]:
                if urllib.parse.urlparse(l).netloc.lower() == host and l != final: pages.append(get(l)[2])
            seen = list(dict.fromkeys(n for p in pages for n in numbers(p))); r['numbers'] = seen[:8]
            if x.get('phone'): r['phone'] = 'own' if x['phone'] in seen or any(x['phone'] in re.sub(r'[\s\-().]', '', p) for p in pages) else 'not there' if seen else 'none shown'
        r['final'] = final[:120]
    return f"{t['id']}|{k}|{x['name']}", r
def cited(x, txt):
    n = plain(x['name']); toks = [w for w in n.split() if w not in DULL and len(w) > 2] or n.split()
    if f' {n} ' in txt or all(f' {w}' in txt for w in toks): return True
    words = txt.split(); size = len(n.split()); first = toks[0][:3]  # the same name spelled a little differently
    return any(difflib.SequenceMatcher(None, n, ' '.join(words[max(0, i - 1):i - 1 + size + 1])).ratio() > .82 or difflib.SequenceMatcher(None, n, ' '.join(words[i:i + size])).ratio() > .82 for i, w in enumerate(words) if w.startswith(first))
E = [(t, k, x) for t in G for k in ('do', 'eat', 'drink', 'stay') for x in t.get(k) or []]
with cf.ThreadPoolExecutor(32) as pool:
    srcs = sorted({x['src'] for *_, x in E if x.get('src')}); sites = pool.map(site, [e for e in E if e[2].get('web')]); pages = dict(zip(srcs, pool.map(get, srcs))); out = dict(sites)
for t, k, x in E:
    r = out.setdefault(f"{t['id']}|{k}|{x['name']}", {})
    if not x.get('src'): r['cite'] = 'no page'; continue
    st, _, s = pages[x['src']]; txt = ' ' + plain(re.sub(r'(?s)<[^>]+>', ' ', s)) + ' '; r['cite'] = 'closed' if st != 'ok' or len(txt) < 600 else 'named' if cited(x, txt) else 'not named'
json.dump({'checked': str(datetime.date.today()), 'items': out}, open('content/checks.json', 'w'), ensure_ascii=False, indent=0)
for f in ('web', 'phone', 'cite'): print(f, dict(collections.Counter(r.get(f) for r in out.values() if r.get(f))))
