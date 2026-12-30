"""Station names as they stand on the platform, in the script of the state, for stations that have none yet.
From OpenStreetMap, matched by the railway's own code, taken only when it stands in the same spot and the name sounds the same (a metro stop
may carry a railway code). Writes data/meta.json and public/d/rail/meta.json.gz. Run after scripts/pack.mjs."""
import difflib, gzip, json, math, re
import osmium
M = json.load(open('data/meta.json')); S = dict(M['stations']) if isinstance(M['stations'], list) else M['stations']
LANG = {'Kerala': 'ml', 'Keralam': 'ml', 'Karnataka': 'kn', 'Tamil Nadu': 'ta', 'Andhra Pradesh': 'te', 'Telangana': 'te', 'Goa': 'mr', 'Maharashtra': 'mr', 'Puducherry': 'ta'}
SCRIPT = {'ml': r'\u0d00-\u0d7f', 'kn': r'\u0c80-\u0cff', 'ta': r'\u0b80-\u0bff', 'te': r'\u0c00-\u0c7f', 'mr': r'\u0900-\u097f'}
WORDS = re.compile(r'(റെയിൽ\s?വേ|റെയിൽവെ|റയിൽവേ|തീവണ്ടി)\s*(സ്റ്റേഷൻ|സ്റ്റേഷന്‍|നിലയം)|തീവണ്ടിനിലയം|ರೈಲ್ವೆ\s*ನಿಲ್ದಾಣ|ರೈಲ್ವೇ\s*ನಿಲ್ದಾಣ|ರೈಲು\s*ನಿಲ್ದಾಣ|(தொடருந்து|இரயில்|ரயில்|தொடர்வண்டி)\s*நிலையம்|రైల్వే\s*స్టేషను?్?|रेल्वे\s*(स्थानक|स्टेशन)')
# The Indian blocks of Unicode run in parallel, so one table reads the consonants of all five scripts.
SOUND = dict(zip(range(0x15, 0x3a), 'k k k k n c c c c n t t t t n t t t t n n p p p p m y r r l l l v s s s h'.split()))
def bones(s):
    if re.search('[a-z]', s.lower()):
        s = s.lower()
        for a, b in (('jn', 'jn'), ('gh', 'k'), ('kh', 'k'), ('zh', 'l'), ('th', 't'), ('dh', 't'), ('bh', 'p'), ('ph', 'p'), ('sh', 's'), ('ch', 'c'), ('x', 'ks'), ('g', 'k'), ('q', 'k'), ('d', 't'), ('b', 'p'), ('f', 'p'), ('w', 'v'), ('j', 'c'), ('z', 's')): s = s.replace(a, b)
        s = re.sub('[^a-z]|[aeiou]', '', s)
    else: s = ''.join('n' if (ord(c) & 0x7f) == 2 and ord(c) > 0x900 else {0xd7a: 'n', 0xd7b: 'n', 0xd7c: 'r', 0xd7d: 'l', 0xd7e: 'l', 0xd7f: 'k'}.get(ord(c)) or SOUND.get(ord(c) & 0x7f, '') for c in s)
    return re.sub(r'(.)\1+', r'\1', s.replace('y', '').replace('h', '').replace('m', 'n'))
def like(a, b): return difflib.SequenceMatcher(None, bones(a), bones(b)).ratio()
found = {}
class H(osmium.SimpleHandler):
    def node(self, n):
        t = n.tags; ref = t.get('ref') or t.get('railway:ref') or ''
        if t.get('railway') in ('station', 'halt') and t.get('station') not in ('subway', 'light_rail', 'monorail') and re.fullmatch('[A-Z]{1,5}', ref):
            found.setdefault(ref, []).append((n.location.lat, n.location.lon, {k: t.get(f'name:{k}') for k in SCRIPT if t.get(f'name:{k}')}))
H().apply_file('raw/osm/stations.osm.pbf')
def there(i, code, lang):
    for lat, lon, names in found.get(code, []):
        if lang in names and S['lat'][i] and math.hypot(lat - S['lat'][i], (lon - S['lon'][i]) * math.cos(math.radians(lat))) * 111 < 3: return names[lang]
# names that came before this: without the words for "railway station", and one that was cut off in the middle of a word
CUT = {'ಮಂಗಳೂರು ಕೇಂದ್': 'ಮಂಗಳೂರು'}
S['local'] = [CUT.get(l, WORDS.sub('', l).strip()) if l else l for l in S['local']]
states = M.get('states'); added = {}; odd = []
for i, code in enumerate(S['code']):
    state = S['state'][i]; state = states[state] if isinstance(state, int) else state; lang = LANG.get(state)
    if S['local'][i] or not lang or not (raw := there(i, code, lang)): continue
    name = re.sub(r'\s+', ' ', WORDS.sub('', raw)).strip(' ,-')
    if not re.fullmatch(rf'[{SCRIPT[lang]}\u200c\u200d .()-]{{2,40}}', name): continue
    core = lambda s: re.sub(r'(?i)\b(junction|jn|central|town|city|road|cantonment|halt)\b', '', s)
    if max(like(S['name'][i], name), like(core(S['name'][i]), re.split(' ', name)[0])) < .6: odd.append((code, S['name'][i], name)); continue
    S['local'][i] = name; added.setdefault(state, []).append((code, S['name'][i], name))
if isinstance(M['stations'], list): M['stations'] = [[k, S[k]] for k, _ in M['stations']]
text = json.dumps(M, ensure_ascii=False, separators=(',', ':')); open('data/meta.json', 'w').write(text); open('public/d/rail/meta.json.gz', 'wb').write(gzip.compress(text.encode(), 9, mtime=0))
for s, l in added.items(): print(s, len(l), l[:4])
print('left out, another name:', len(odd), odd)
