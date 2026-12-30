"""Which listed places are left out, and why. The open sources hold student hostels under "hostel", apartment blocks and road
junctions under "attraction", eateries called "Hotel ..." under "hotel", dentists and homoeopaths under "hospital", clinics called
"Kayakalpa" under kayaking, and beaches pinned a hundred kilometres from where they are. A place seen by one source only has to look right by name and by position;
in doubt it is left out. What Kerala Tourism has approved always stays.
Last step for public/d/places.json.gz: places.py, rough.py, approved.py, then .venv/bin/python pipeline/sane.py
To look without writing: .venv/bin/python pipeline/sane.py try [kind] [how many]"""
import collections, difflib, gzip, json, math, os, re, sys
W = lambda p: re.compile(p, re.I)
STAY = {'homestay', 'hotel', 'resort', 'hostel', 'houseboat', 'camp'}
GONE = W(r'non ?-?working|not working|\bclosed\b|abandon|demolish|\bformer(ly)?\b|\bproposed\b|under construction|upcoming|coming soon|^old toddy')
# Oyo's numbered listings are from 2018 to 2021; most of those houses have left it, and without a number nobody can ask
OYO = W(r'\boyo\b|\bspot ?on\b|\bcapital o\b|\bcollection o\b|^silver ?key\b|^(super )?town ?house\b|^palette\b')
NOSTAY = W(r'private limited|\bpvt|hilite|\bzolo|stanza living|co-?living|z express|paying guest|monthly rooms|builders|properties\b|real estate|for (rent|sale)|realt|apartments? hsr|\btravels\b|tour operator|tours? packages?|air ?port (hotels|shuttle|taxi)|serviced office|group of (hotels|resorts|companies)|kalyana|convention|auditorium')
# shops, banks and garages that stand under "hotel" or "homestay", unless the name also says that one can stay there
SHOP = W(r"make ?up|skin ?care|beauty|parlou?rs?\b|\bsalo+n\b|hyper ?market|super ?market|\bstores?\b|textiles?\b|electricals?\b|sanitary|\bmobiles\b|steel door|\bjewels\b|jeweller|tailor|\bmotors?\b|motocorp|\bagenc(y|ies)\b|enterprises\b|\bbank\b|\batm\b|metal scrap|\btyres?\b|marketing\b|educational institution|co-?operative society|cultural association|police officers|technologies\b|clinical wellness|fitness|furniture|hardware|optical|pharmac|medicals\b|\bassociates$")
SLEEP = W(r'\brooms?\b|residen|\binn\b|lodg|tourist|resort|stay|suites|hotel|villa|cottage|guest|apartments|hostel')
# a "beach resort" two kilometres inland stands at the middle of its town, not where it is
SHORE, EDGE = W(r'\bbeach'), W(r'\bcliff|sea ?(shore|side|view|face|front)\b')
def adrift(name, la, lo, coast):
    if not (SHORE.search(name) or EDGE.search(name)) or lo > 77.5: return False
    d = coast.km(la, lo); return d > 1 and (bool(SHORE.search(name)) or d < 6)
LODGE = W(r'\brooms?\b|residen[ct]|\binn\b|\blodg|tourist|touris[mt]|regency|resort|stay|suites?\b|palace|\bgrand\b|plaza|internation|intl|heritage|\bhomes?\b|villa|cottage|retreat|holiday|rest ?house|guest|dormitor|mansion|castle|hermitage|hostel|\bnest\b|boutique|comforts?|continental|ktdc|\bttdc|\bksrtc|\bdtpc|bungalow|chalet|beach|lake|river ?(view|side)|backwater|lagoon|\bbnb\b|b ?& ?b|zostel|backpack|treebo|fabhotel|ginger|taj\b|raviz|radisson|marriott|novotel|ibis|lemon tree|trident|vivanta|le meridien|hyatt|leela|casino hotel|abad|\bparadise\b|sea ?(view|shell|side|face|breeze|green)|waves?\b|coco|palm')
EAT = W(r'restaura|restura|\bfoods?\b|\btea\b|\bt shop\b|baker|cafe\b|coffee|\bjuice|ice ?cream|cool ?bar|biri?[iy]ani|\bmeals?\b|\bmess\b|thattu|kitchen|cater|chicken|\bfish\b|\bveg\b|vegetarian|ud[iu]pi|saravana|\baryaa?s?\b|\bdosa|family res\b|\bstall\b|canteen|curry|\bgrill|\bbbq|bar ?be ?que|barbe|shawarma|pizza|burger|sweets?\b|snacks?|\bkada\b|fast ?food|dhaba|ruchi|\bbread|tiffin|thali|mandhi|mandi\b|rahma(th|tulla)|kayees|\bzain|\bfry\b')
SEE = W(r'falls?\b|vellachat|kuthu?\b|view ?point|\bview\b|palace|kottaram|\bfort|\bkotta\b|museum|memorial|smarak|monument|statue|\brock\b|para\b|\bhills?\b|island|thuruth|\blake\b|kayal\b|\bdam\b|reservoir|zoo\b|sanctuary|wild ?life|\btiger|reserve|national park|\bcaves?\b|bridge|temple|kshet?ra|church|cathedral|basilica|mosque|masjid|synagogue|beach|backwater|light ?house|clock ?tower|\bpier\b|sea ?bridge|sunset|\bpeak\b|\bmala\b|\bmudi\b|gallery|\bbird|mangrove|plantation|botanical|aquarium|planetarium|\bbasadi\b|\bruins?\b|archaeolog|megalith|dolmen|petroglyph|inscription|heritage|tomb|cemetery|obelisk|carving|handloom|weav|coir|pottery|snake ?boat|kathakali|kalari|theyy?am|harbou?r|promenade|walk ?way|lagoon|estuary|spring\b|valley|meadow|eco ?tour|elephant|butterfly|deer|art\b|sculpture|murals?|jatayu|gandhi|tipp?u|arikamedu|jew|dutch|portugu|chinese|tharavad|illam\b|mana\b')
STRONG = W(r'falls?\b|view ?point|palace|kottaram|\bfort\b|\bkotta\b|museum|memorial|smarak|monument|statue|\brock\b|para\b|\bdam\b|zoo\b|sanctuary|wild ?life|\btiger|national park|\bcaves?\b|temple|kshet?ra|church|cathedral|basilica|mosque|masjid|synagogue|beach|backwaters\b|light ?house|clock ?tower|hill station|\bpeak\b|basadi|heritage|jatayu|elephant|botanical|aquarium|planetarium|theyy?am|kathakali|kalari|handloom|harbou?r|bird|mangrove|mana\b|tharavad|sea ?bridge|pier\b')  # what a sight known from one listing only must say
NOSEE = W(r'apartment|\bflats?\b|\bvillas?\b|residen|enclave|cit(y|i)scape|\btowers?\b|homes?\b|\bhouse\b|properties|builder|prestige|housing|\bjn\b|junction|\broad\b|\brd\b|short ?cut|\bstop\b|town$|, kerala$|resort|hotel|\binn\b|stay\b|restaurant|\bcafe|shop|store|traders|enterprise|agency|office|school|college|hospital|clinic|temple road|colony|group|parking|\btours?\b|travels?|holidays?|photo|studio|sound|garage|motors|auditorium|hall\b|nagar\b|association|\bclub\b')
# for an emergency: a house with beds and a doctor at night, as far as a name can say it
HOSPITAL = W(r'hospital|medical (college|cent|trust|mission)|nursing home|\bmims\b|aster|amrita|\bkims\b|institute of medical|casualty|trauma')
CLINIC = W(r'dent|\beye|vision|optic|netra|homoe|homeo|homoeo|siddha|unani|naturo|nature cure|yoga|physio|\blab\b|laborat|diagnos|\bscan|skin|derma|cosmet|\bhair|fertil|\bivf|counsel|psych|mental|de-?addict|palliative|hearing|speech|slim|laser|blood bank|sub ?-?cent|anganwadi|dispensary|clinic|veterinar|\bvet\b|animal|\bpets?\b|cattle|leprosy|cancer|\bold\b|quarters|canteen|\bstop\b|\broad\b|\bjn\b|junction|pharmac|medicals?$|medical (shop|store)|health club|\bent\b|kidney|dialysis|diabet|child guidance|\bskin')
AYUR = W(r'ayu[rs]|panchakarma|vaidya|kalari|\bmarma')
WALKERS = W(r'backpack|zostel|hostell?er|\blost hostel|surf|beach|nomad|travell?er|wander|moustache|gostops|bunk|youth hostel|yha\b|dorm|panthu|hippie|happy|vibes?|\bstories\b|jungle|roam|vagabond|wave|cliff|hammock|banana|yoga|sea\b|\bstay')
STUDENT = W(r'wom[ae]n|\bmen\b|men.?s\b|ladies|gents|girl|boys?\b|student|college|colege|\bnit\b|\biit|\besi\b|nurs|tribal|convent|metric|matric|govt|gov[et]rn?ment|university|\bmess\b|working|school|medical|b\.? ?arch|\bpg\b|sadan|vanitha|retire|old age|orphan|seminary|polytech|engineer|harijan|vidh?yarth|bhavanam|managing committee|\bblock\b|coaching|\btrust\b|sc/?st|\blh\b|\bmh\b|hostel( block)? ?[a-z0-9]?$')
BEACH = W(r'beach|kadappuram|kadal|sea ?shore|cove\b')
NOBEACH = W(r'resort|house|hotel|home|villa|cottage|\bstay|\binn\b|lodge|residen|restaura|cafe|shack|\bbar\b|club|hospital|dream|apart|room|hostel|retreat|\bspa\b|heritage|camp|bungalow|palace|ayurved|school|church|temple|mosque|shop|store|\btour|travel|service|photo|studio|market|\broad|\bjn\b|junction|\bbus|\bstop\b|\bhut|\bland\b|stall|property|associat|helipad|albaik|abad|\d$|_|point|community|ground|india$')
KIND = {  # what a place of this kind must say, and must not
    'kayak': (W(r'\bkayak(s|k?ing|ers?|boy|ify)?\b|\bcanoe|canoeing|paddle(rs?|x| ?club| ?zone| ?board)?\b|paddletribe|\bsup\b'), W(r'kayakalp|kayakal|kayaka\b|pickle|bhajan|hotel|clinic|software|computer|^lily|drinks')),
    'surf': (None, W(r'association|surf excel|surface')), 'dive': (None, None),
    'boat': (W(r'boat|cruise|shikara|kayak|raft|jetty|ferry|water sport|sail|\bzone 51'), W(r'\bboat club\b|kechery|repair|building|yard|sreekrishna')),
    'fort': (W(r'\bfort|\bkotta\b|palace|kottaram|bastion|\bqila|citadel'), W(r'apartment|abode|auditorium|\bhouse\b|garden|junction|fort area|poly|bungl?ow|\broad|ramesh|kovilakam road')),
    'camp': (W(r'\bcamp|glamp|\btents?\b'), W(r'activity|colony|ground$|elephant|scripture|office|police|army|ncc|scout')),
    'museum': (W(r'museum|galler|memorial|smara|palace|heritage|planetarium|scien[ct]|archae|folk|balavana|biennale|kalagramam|\bart\b|numismat|coins?\b'), W(r'paint|emporium|enterprise|hardware|photo|studio|fram(e|ing)|\bcafe|interior|digital|print|textile|jewell|furniture|\.com')),
    'lighthouse': (W(r'light ?house|\blight\b'), None), 'waterfall': (None, W(r'\(top\)|chira$|resort')),
}
TOWNS = {'kovalam': (8.40, 76.98, 12), 'varkala': (8.735, 76.71, 15), 'kollam': (8.89, 76.6), 'alleppey': (9.49, 76.33), 'alappuzha': (9.49, 76.33), 'alappey': (9.49, 76.33), 'marari': (9.60, 76.30, 15), 'kumarakom': (9.6, 76.43, 20), 'munroe': (8.99, 76.61, 15), 'fort kochi': (9.965, 76.24, 12), 'cherai': (10.14, 76.18, 12), 'munnar': (10.09, 77.06), 'thekkady': (9.6, 77.17), 'guruvayur': (10.595, 76.04), 'calicut': (11.25, 75.78), 'kozhikode': (11.25, 75.78), 'kappad': (11.385, 75.72, 10), 'kannur': (11.87, 75.37), 'payyambalam': (11.875, 75.355, 8), 'muzh?app?ilangad': (11.79, 75.44, 10), 'ezhimala': (12.02, 75.21, 10), 'thalassery': (11.75, 75.49), 'bekal': (12.39, 75.03, 15), 'kasaragod': (12.5, 74.99), 'mangalore': (12.87, 74.84), 'mangaluru': (12.87, 74.84), 'tannirbh?avi': (12.89, 74.81, 8), 'panambur': (12.94, 74.80, 8), 'surathkal': (13.0, 74.79, 8), 'udupi': (13.34, 74.75), 'malpe': (13.35, 74.70, 10), 'gokarna': (14.54, 74.32, 20), 'murudeshwar': (14.09, 74.49, 20), 'karwar': (14.81, 74.13), 'kanyakumari': (8.08, 77.55), 'paithal': (12.15, 75.56, 15), 'kappimala': (12.15, 75.56, 15), 'wayanad': (11.65, 76.13), 'coorg': (12.42, 75.74), 'madikeri': (12.42, 75.74, 20), 'ooty': (11.41, 76.70, 25), 'vagamon': (9.69, 76.91, 25), 'athirapp?illy': (10.28, 76.57, 25), 'kanthalloor': (10.21, 77.20, 25), 'thrissur': (10.52, 76.21), 'kottayam': (9.59, 76.52), 'palakkad': (10.77, 76.65), 'trivandrum': (8.49, 76.95), 'thiruvananthapuram': (8.49, 76.95), 'shankumugham': (8.48, 76.91, 8), 'ponnani': (10.77, 75.92), 'mahe': (11.70, 75.53, 20)}  # how far (km) from its town a place of that name may lie, 45 if not said
km = lambda a, b, c, d: math.hypot((a - c) * 111.2, (b - d) * 111.2 * math.cos(math.radians(a)))
def sound(s): return code(re.sub(r"[^a-z]", '', re.sub(r"\b(the|beach(es)?|beachside|kadappuram|sea ?shore|kerala|india|kochi|alappuzha|trivandrum|mangalore|mangaluru|kannur|drive.?in|gokarna|karwar|calicut|golden)\b", '', s.lower())))
def code(s):
    """Spellings of one name come out alike: Shankumukam, Shankhumugham."""
    for a, b in (('gh', 'k'), ('kh', 'k'), ('zh', 'l'), ('th', 't'), ('dh', 't'), ('bh', 'p'), ('ph', 'p'), ('sh', 's'), ('ch', 'c'), ('g', 'k'), ('d', 't'), ('b', 'p'), ('w', 'v'), ('j', 'c')): s = s.replace(a, b)
    return re.sub(r'(.)\1+', r'\1', s[:1] + re.sub(r'[aeiouyh]', '', s[1:]))
def alike(a, b):
    x, y = (re.sub(r'[^a-z]', '', re.sub(r'\b(the|beach|kerala|india)\b', '', s.lower())) for s in (a, b)); return len(sound(a)) > 1 and sound(a) == sound(b) and difflib.SequenceMatcher(None, x, y).ratio() > .8
class Coast:
    """How far a point is from the sea, from the coastline in the map data."""
    def __init__(self, pbf='raw/osm/region.osm.pbf', cut='raw/osm/coast.osm.pbf'):
        import osmium
        if not os.path.exists(cut): os.system(f'osmium tags-filter -O {pbf} w/natural=coastline -o {cut} >/dev/null 2>&1')
        self.g = g = collections.defaultdict(list)
        class H(osmium.SimpleHandler):
            def way(self, w):
                p = [(n.location.lat, n.location.lon) for n in w.nodes if n.location.valid()]
                for (a, b), (c, d) in zip(p, p[1:]):
                    n = max(1, int(km(a, b, c, d) / .06))
                    for i in range(n): x, y = a + (c - a) * i / n, b + (d - b) * i / n; g[(int(x * 50), int(y * 50))].append((x, y))
        H().apply_file(cut, locations=True)
        if not g: raise SystemExit('no coastline in ' + pbf)
    def km(self, la, lo, far=4):
        best = 99.
        for i in range(-2, 3):
            for j in range(-2, 3):
                for p in self.g.get((int(la * 50) + i, int(lo * 50) + j), ()): best = min(best, km(la, lo, *p))
        return best
def why(r, coast):
    """Why this row is left out, or '' to keep it; may change r[1], the kind."""
    n, k, la, lo, ph, web, src = r[0], r[1], r[2], r[3], r[4], r[5], r[8]; one = len(set(src)) == 1; v = one and 'v' in src; o = one and not v; bare = not ph and not web
    if GONE.search(n): return 'gone'
    if one and k not in ('busstop', 'fuel', 'atm', 'restaurant', 'cafe', 'bakery', 'juice', 'grocery', 'pharmacy', 'hospital', 'laundry', 'cinema', 'park', 'post', 'police', 'market', 'taxi', 'ayurveda', 'liquor', 'bar'):
        for t, p in TOWNS.items():
            if re.search(rf'\b{t}\b', n, re.I) and km(la, lo, *p[:2]) > (p[2] if len(p) > 2 else 45): return 'misplaced'
    if k in STAY and OYO.search(n) and (not ph or ph in CENTRAL or re.search(r'\b\d{3,6}\b', n)) or k not in STAY and re.match(r'oyo\b', n, re.I): return 'old Oyo listing'
    if k in STAY and (NOSTAY.search(n) or SHOP.search(n) and not SLEEP.search(n) or one and re.search(r'\btours?\b|\btravel|holy ?days\b|designer|\bstudio$|cooking|group of', n, re.I) and not re.search(r'home ?stay|hotel|\brooms?\b|resort|\binn\b|boat|lodge|cottage|villa', n, re.I)): return 'not a stay'
    if k in STAY and one and re.search(r'ayurved', n, re.I) and re.search(r'cent(re|er)|clinic|hospital|wellness|pharma|treatment|massage|\bspa\b', n, re.I) and not re.search(r'resort|stay|hotel|retreat|villa|heritage|beach|house|\binn\b|lodge', n, re.I): r[1] = 'ayurveda'; return ''
    if k == 'hospital':
        if re.search(r'veterinar|\bvet\b|animal|cattle|\bpets?\b|quarters|canteen|\bstop\b|\bbus\b|anganwadi|ground$', n, re.I): return 'not a hospital'
        if AYUR.search(n): r[1] = 'ayurveda' if not re.search(r'dispensary|sub ?-?cent', n, re.I) else 'clinic'
        elif re.search(r'homoe|homeo|blood bank|de-?addict', n, re.I) or CLINIC.search(n) and not re.search(r'medical college|general hospital|district hospital|taluk', n, re.I) or not HOSPITAL.search(n): r[1] = 'clinic'
        return ''
    if k == 'ayurveda' and re.search(r'homoe|homeo', n, re.I): r[1] = 'clinic'; return ''
    if k == 'hostel':
        if STUDENT.search(n) and not WALKERS.search(n): return 'student hostel'
        if o and bare and not WALKERS.search(n): return 'student hostel'
    if k == 'hotel' and EAT.search(n) and not re.search(r'\brooms?\b|residen|regency|\binn\b|lodg|tourist|resort|stay|suites|palace', n, re.I) and not (one and bare): r[1] = 'restaurant'; return ''
    if k in ('hotel', 'homestay', 'resort') and one and bare:
        if EAT.search(n) and not re.search(r'\brooms?\b|residen|\binn\b|lodg|tourist|resort|stay', n, re.I): return 'eatery'
        if not LODGE.search(n): return 'not clearly a stay'
        if v and r[7] < .8: return 'weak listing'
    if k == 'hotel' and o and re.search(r'ice ?cream|bakers|food stall|\bt shop\b|tea shop|\bmess\b', n, re.I): return 'eatery'
    if k in STAY and v and bare is False and r[7] < .7: return 'weak listing'
    if k == 'camp' and bare and not KIND['camp'][0].search(n): return 'not a camp'
    if k == 'sight':
        if re.search(r'\bflats?\b|apartment|\bsfs\b|smart city|housing|\bheights\b', n, re.I) or NOSEE.search(n) and not re.search(r'palace|museum|fort\b|falls|heritage|memorial|synagogue|clock ?tower|watch ?tower', n, re.I): return 'not a sight'
        if not (STRONG if v else SEE).search(n) and (v or r[7] < (1.05 if one else 1.35)): return 'not clearly a sight'
        if re.fullmatch(r'\W*(temple|church|mosque|elephants?|park|rock|view|museum|bridge|statue|fort|palace)\W*', n, re.I): return 'no name of its own'
        if v and r[7] < .75: return 'weak listing'
    if k == 'show':
        if re.search(r'kathakali|kalari|theyy?am|folk|cultur|perform|puppet|\bart|open ?air|rangasala|kala|natya|rangayana', n, re.I) and not re.search(r'auditorium$|kalyan', n, re.I): return ''
        if re.search(r'cinema|theat|talkies|film|movie|\b[234]k\b|dolby|pvr|multiplex', n, re.I): r[1] = 'cinema'; return ''
        return 'hall'
    if k == 'bar' and re.search(r'\bkallu|todd[ay]y|\bthodd?y\b|shaap|shappu', n, re.I): r[1] = 'toddy'; return ''
    if k == 'bar' and re.search(r'b[ei]v[ae]ra?g|bevco|tasmac', n, re.I): r[1] = 'liquor'; return ''
    if k == 'bar' and v and not re.search(r'\bbars?\b|pub\b|beer|wine|brew|lounge|resto ?bar|gastro|toddy|tavern|liquor|cocktail|tap ?room|hotel|\binn\b|resort|regency|residency|tourist|night', n, re.I): return 'not clearly a bar'
    if k == 'bar' and re.search(r'bar ?be|juice|cool ?bar|press club|snack ?bar|milk ?bar', n, re.I): return 'not a bar'
    if k in ('surf', 'dive', 'beach') and coast.km(la, lo) > (6 if k == 'surf' else 12 if k == 'dive' else 1.2): return 'far from the sea'
    if k in KIND:
        need, no = KIND[k]
        if no and no.search(n): return f'not {k}'
        if need and one and not need.search(n): return f'not clearly {k}'
    if k == 'beach' and re.search(r'police|station|office|harbour$|resort|hotel', n, re.I): return 'not a beach'
    if k == 'beach' and v:
        if NOBEACH.search(n) or not BEACH.search(n): return 'not a beach'
        if coast.km(la, lo) > .25: return 'far from the sea'
        if r[7] < .6: return 'weak listing'
    return ''
CENTRAL = set()  # numbers of booking centres: one number for many houses
BARE = W(r'\b(the|hotels?|resorts?|home ?stays?|tourist home|guest ?house|bar|restaurant|museum|light ?house|beach|fort|and|&|kerala|by|of|ktdc|kerala tourism development corporation)\b|[^a-z0-9]+')
def doubles(rows):
    """One house listed twice: the same number, or nearly the same name, on the same spot. The better listing stays."""
    G = collections.defaultdict(list); gone = []; out = []
    group = lambda k: 'stay' if k in STAY else 'bar' if k in ('bar', 'liquor') else k
    def same(r, q, g):
        d = km(r[2], r[3], q[2], q[3]); a, b = (BARE.sub('', x[0].lower()) for x in (r, q)); like = a == b or bool(a and b) and difflib.SequenceMatcher(None, a, b).ratio() > .85
        wide = g in ('stay', 'hospital')  # for these one name stands for one house
        return bool(r[4]) and r[4] == q[4] and r[4] not in CENTRAL and d < (2 if wide else .35) or like and d < (.6 if wide else .15) or wide and a == b and len(a) > 4 and d < 2 or g == 'lighthouse' and d < .3
    for r in sorted(rows, key=lambda r: (-r[7], -len(r[8]))):
        g = group(r[1]); x, y = int(r[2] * 100), int(r[3] * 100); w = ''
        if g in ('stay', 'hospital', 'bar', 'beach', 'museum', 'lighthouse', 'fort', 'viewpoint', 'sight', 'jetty', 'kayak', 'surf', 'boat'):
            z = range(-2, 3) if g in ('stay', 'hospital') else range(-1, 2)
            if any(same(r, q, g) for i in z for j in z for q in G.get((g, x + i, y + j), ())): w = 'double'
            if not w: G[(g, x, y)].append(r)
        (gone.append((w, r)) if w else out.append(r))
    return out, gone
def keep(rows, coast, guide=(), sure_stays=()):
    """The rows that stay, and what went with the reason. Beaches known from one source are also compared with each other and with the mapped ones."""
    out, gone = [], []; use = collections.defaultdict(set)
    for r in rows:
        if r[1] in STAY and r[4]: use[r[4]].add(r[0])
    CENTRAL.update(p for p, n in use.items() if len(n) >= 8)
    for r in rows: w = why(r, coast); (gone.append((w, r)) if w else out.append(r))
    sure = [(sound(r[0]), r[2], r[3], r[0]) for r in out if r[1] == 'beach' and 'o' in r[8] and r[0] != 'Beach'] + [(sound(b[0]), b[1], b[2], b[0]) for b in guide]
    kept, res = [], []
    for r in sorted(out, key=lambda r: -r[7]):
        if r[1] != 'beach' or 'o' in r[8]: res.append(r); continue
        s = sound(r[0]); d = [(km(r[2], r[3], b[1], b[2]), alike(r[0], b[3])) for b in sure]; w = ''
        if any(x < .8 for x, _ in d) or any(same and x < 8 for x, same in d): w = 'double'
        elif len(s) > 1 and any(same for x, same in d): w = 'misplaced'
        elif len(s) < 2: w = 'no name of its own'
        elif any(km(r[2], r[3], q[2], q[3]) < .5 or (sound(q[0])[:4] == s[:4] and km(r[2], r[3], q[2], q[3]) < 12) for q in kept): w = 'double'
        if w: gone.append((w, r))
        else: kept.append(r); res.append(r)
    res, more = doubles([*sure_stays, *res]); sand, less = beaches([r for r in res if r[1] == 'beach'], guide, villages())
    return [r for r in res if r[8] != 'approved' and r[1] != 'beach'] + sand, gone + more + less
NOW = {'alleppey': 'alappuzha', 'calicut': 'kozhikode', 'cannanore': 'kannur', 'quilon': 'kollam', 'trivandrum': 'thiruvananthapuram', 'cochin': 'kochi', 'tellicherry': 'thalassery', 'mangalore': 'mangaluru', 'saint': 'st'}
def villages(pbf='raw/osm/place.osm.pbf'):
    import osmium; out = collections.defaultdict(list); far = {'neighbourhood': 1.3, 'hamlet': 1.3, 'locality': 1.6}
    class H(osmium.SimpleHandler):
        def node(self, n):
            k = n.tags.get('place'); a = n.tags.get('name:en') or n.tags.get('name') or ''
            if k in ('city', 'town', 'village', 'suburb', 'hamlet', 'neighbourhood', 'locality') and re.fullmatch(r"[A-Z][A-Za-z .'-]{2,24}", a) and not W(r'beach|junction|\bward\b|colony|nagar|road').search(a): out[(int(n.location.lat * 20), int(n.location.lon * 20))].append((a, n.location.lat, n.location.lon, far.get(k, 1)))
    H().apply_file(pbf); return out
def beaches(rows, guide, near):
    """The beaches as a reader wants them: one entry for one beach, no bakery among them, and a nameless stretch of sand is called after
    the nearest village. Close to a beach with a name it is left out; the map shows its sand anyway."""
    words = lambda s: [w for w in (code(NOW.get(w, w)) if w not in ('beach', 'the', 'park', 'fort', 'old', 'drive', 'in') else '' for w in re.findall(r'[a-z]+', s.lower())) if w]
    letters = lambda s: ''.join(NOW.get(w, w) for w in re.findall(r'[a-z]+', s.lower()) if w not in ('beach', 'the'))
    def name(n):
        n = re.sub(r'[^\x00-\u024f]+', ' ', n); m = re.match(r'(.*?beach\b[^,.;]*?)\s*(?: - |[,.;])', n, re.I); n = m[1] if m else n
        return re.sub(r'\b([a-z])(?=[a-z]{2})', lambda m: m[1].upper(), n).strip(' -')
    def one(r, q):
        d = km(r[2], r[3], q[2], q[3]); a, b = words(r[0]), words(q[0])
        return bool(a and b) and (d < 3 and letters(r[0]) == letters(q[0]) or d < 5 and sorted(a) == sorted(b) and len(''.join(a)) > 3 or d < .8 and min(len(''.join(a)), len(''.join(b))) > 2 and (set(a) <= set(b) or set(b) <= set(a)) or d < 1 and difflib.SequenceMatcher(None, letters(r[0]), letters(q[0])).ratio() > .85)
    kept, bare, gone = [], [], []
    for r in sorted(rows, key=lambda r: (r[0] == 'Beach', -r[7])):
        if EAT.search(r[0]) and not BEACH.search(r[0]): gone.append(('not a beach', r)); continue
        if r[0] == 'Beach' or re.fullmatch(r'zone \d+', r[0], re.I): bare.append(r); continue
        r[0] = name(r[0]); q = next((q for q in [*([g[0], '', g[1], g[2]] for g in guide), *kept] if one(r, q)), None)  # the guide's own beaches are in every list already
        if not q: kept.append(r); continue
        gone.append(('double', r)); q[0] = r[0] if set(words(r[0])) <= set(words(q[0])) and len(r[0]) < len(q[0]) else q[0]
    for r in bare:
        if any(km(r[2], r[3], a, b) < 1.2 for a, b in [(q[2], q[3]) for q in kept] + [(g[1], g[2]) for g in guide]): gone.append(('sand beside a beach with a name', r)); continue
        x, y = int(r[2] * 20), int(r[3] * 20); v = min(((km(r[2], r[3], p[1], p[2]) * p[3], p[0]) for i in (-1, 0, 1) for j in (-1, 0, 1) for p in near.get((x + i, y + j), ())), default=(9, ''))
        r[0] = f'Beach near {v[1]}' if v[0] < 5 else 'Beach'; kept.append(r)
    return kept, gone
def guide_beaches():
    G = json.load(open('public/d/guide.json')); return [(b['name'], b['lat'], b['lon']) for t in G for b in t.get('beaches', []) if b.get('lat')]
def clean(F='public/d/places.json.gz', write=True):
    d = json.load(gzip.open(F)); A = json.load(open('raw/places_all.json')); n, R, cats = d['base'], d['rows'], d['cats']
    if d.get('sane'): raise SystemExit('already cleaned: start again with places.py, rough.py and approved.py')
    if len(A) != n or any(A[i][0] != R[i][0] for i in range(n)): raise SystemExit('raw/places_all.json is not from the same run as ' + F)
    ok = {int(i) for i in d['ok']}; out, gone = keep([[*a[:10], i] for i, a in enumerate(A) if i not in ok], Coast(), guide_beaches(), [[R[i][0], cats[R[i][1]], R[i][2] / 1e5, R[i][3] / 1e5, R[i][4], '', '', 9., 'approved', '', i] for i in ok])
    cats += [k for k in ('clinic',) if k not in cats]
    for r in out: R[r[10]][1] = cats.index(r[1]); R[r[10]][0] = r[0] if r[1] == 'beach' else R[r[10]][0]
    left = sorted([r[10] for r in out] + [i for i in ok if i < n] + list(range(n, len(R)))); to = {i: j for j, i in enumerate(left)}
    used = sorted({R[i][6] for i in left}); area = {a: j for j, a in enumerate(used)}; was = collections.Counter(a[1] for a in A)
    d['rows'] = [[*R[i][:6], area[R[i][6]], *R[i][7:]] for i in left]; d['areas'] = [d['areas'][a] for a in used]
    coast = Coast(); d['rough'] = sorted({to[i] for i in d['rough'] if i in to} | {to[i] for i in left if i not in ok and cats[R[i][1]] in STAY and adrift(R[i][0], R[i][2] / 1e5, R[i][3] / 1e5, coast)}); d['ok'] = {to[int(i)]: v for i, v in d['ok'].items()}; d['base'] = sum(i < n for i in left); d['sane'] = 1; d['central'] = sorted(CENTRAL)
    if write: gzip.GzipFile(F, 'wb', 9, mtime=0).write(json.dumps(d, ensure_ascii=False, separators=(',', ':')).encode())
    return was, collections.Counter(cats[r[1]] for r in d['rows'][:d['base']]), out, gone, len(d['rows'])
if __name__ == '__main__':
    look = sys.argv[1:2] == ['try']; was, now, out, gone, n = clean(write=not look); C = collections.Counter
    for k in sorted(was, key=lambda k: -(was[k] - now[k])):
        if was[k] != now[k]: print(k, was[k], '->', now[k], dict(C(w for w, r in gone if r[1] == k).most_common(6)))
    print(len(gone), 'left out,', n, 'places stay')
    if len(sys.argv) > 2:
        import random; random.seed(5); k = sys.argv[2]; f = lambda r: f"{r[0][:36]}@{r[2]:.2f} {r[8]}{round(r[7], 1)}{'t' if r[4] else ''}"
        A, B = [r for r in out if r[1] == k and r[3] < 76.9], [(w, r) for w, r in gone if r[1] == k and r[3] < 76.9]; n = int(sys.argv[3]) if len(sys.argv) > 3 else 60
        print('KEPT', ' | '.join(map(f, random.sample(A, min(n, len(A)))))); print('GONE', ' | '.join(f'{f(r)} [{w}]' for w, r in random.sample(B, min(n, len(B)))))
