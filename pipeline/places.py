"""Merges Overture Maps places and OpenStreetMap into one offline list a traveller can use.
Writes public/d/places.json.gz and raw/cand/<town>.json (what the guide writers start from)."""
import duckdb, gzip, json, math, os, re, sys, collections
import osmium
CATS = ['homestay','hotel','resort','hostel','houseboat','camp','restaurant','cafe','bakery','juice','toddy','bar','liquor','beach','temple','church','mosque','fort','museum','lighthouse','viewpoint','waterfall','sight','park','kayak','surf','cycle','boat','ayurveda','yoga','dive','show','rail','busstand','busstop','jetty','taxi','scooter','fuel','atm','hospital','pharmacy','police','toilet','water','post','laundry','grocery','luggage','market','cinema']
CI = {c: i for i, c in enumerate(CATS)}
OV = {'hotel':'hotel','lodging':'hotel','private_lodging':'homestay','bed_and_breakfast':'homestay','resort':'resort','hostel':'hostel','campground':'camp','restaurant':'restaurant','casual_eatery':'restaurant','fast_food_restaurant':'restaurant','food_and_drink':'restaurant','cafe':'cafe','coffee_shop':'cafe','bakery':'bakery','smoothie_juice_bar':'juice','non_alcoholic_beverage_venue':'juice','ice_cream_shop':'juice','bar':'bar','pub':'bar','brewery':'bar','night_club':'bar','beach':'beach','atm':'atm','hospital':'hospital','pharmacy_and_drug_store':'pharmacy','police_station':'police','gas_station':'fuel','museum':'museum','art_gallery':'museum','park':'park','monument':'sight','movie_theater':'cinema','laundry_service':'laundry','convenience_store':'grocery','supermarket':'grocery','grocery_store':'grocery','taxi_or_ride_share_service':'taxi','public_market':'market','lighthouse':'lighthouse','post_office':'post','complementary_and_alternative_medicine':'ayurveda'}
OSM = {('tourism','hotel'):'hotel',('tourism','motel'):'hotel',('tourism','guest_house'):'homestay',('tourism','apartment'):'homestay',('tourism','hostel'):'hostel',('tourism','camp_site'):'camp',('tourism','museum'):'museum',('tourism','gallery'):'museum',('tourism','viewpoint'):'viewpoint',('tourism','attraction'):'sight',('leisure','resort'):'resort',('leisure','beach_resort'):'resort',('amenity','restaurant'):'restaurant',('amenity','fast_food'):'restaurant',('amenity','food_court'):'restaurant',('amenity','cafe'):'cafe',('shop','bakery'):'bakery',('amenity','ice_cream'):'juice',('amenity','bar'):'bar',('amenity','pub'):'bar',('shop','alcohol'):'liquor',('natural','beach'):'beach',('historic','fort'):'fort',('historic','castle'):'fort',('historic','monument'):'sight',('historic','ruins'):'sight',('historic','archaeological_site'):'sight',('man_made','lighthouse'):'lighthouse',('waterway','waterfall'):'waterfall',('natural','waterfall'):'waterfall',('leisure','park'):'park',('amenity','bus_station'):'busstand',('highway','bus_stop'):'busstop',('amenity','ferry_terminal'):'jetty',('amenity','taxi'):'taxi',('amenity','bicycle_rental'):'cycle',('shop','bicycle'):'cycle',('amenity','motorcycle_rental'):'scooter',('amenity','boat_rental'):'boat',('amenity','fuel'):'fuel',('amenity','atm'):'atm',('amenity','bank'):'atm',('amenity','hospital'):'hospital',('amenity','clinic'):'hospital',('amenity','pharmacy'):'pharmacy',('amenity','police'):'police',('amenity','toilets'):'toilet',('amenity','drinking_water'):'water',('amenity','post_office'):'post',('shop','laundry'):'laundry',('shop','supermarket'):'grocery',('shop','convenience'):'grocery',('amenity','marketplace'):'market',('amenity','cinema'):'cinema',('amenity','theatre'):'show',('sport','surfing'):'surf',('sport','scuba_diving'):'dive',('sport','canoe'):'kayak',('amenity','luggage_locker'):'luggage'}
def words(p): return re.compile(p, re.I)
NAMED = [('houseboat',words(r'house ?boat')),('toddy',words(r'\btoddy|kallu ?sha+p|\bshaap\b|\bshappu\b|kallushap')),('liquor',words(r'beverages? (corporation|outlet|shop)|\bbevco\b|consumerfed.*(liquor|foreign)|ksbc')),('kayak',words(r'\bkayak|canoe|paddle')),('surf',words(r'\bsurf(ing)?\b(?!ace)')),('dive',words(r'\bscuba|\bdiving\b')),('cycle',words(r'cycle (rent|hire|tour)|bicycle rent|\bcycling\b')),('scooter',words(r'(bike|scooter|two ?wheeler|motor ?cycle)s? (rent|hire|on rent)|rent (a )?bike|bike ?rental')),('homestay',words(r'home ?-?stay|guest ?house|tourist home|\bcottages?\b|\bvilla\b')),('hostel',words(r'hostel|backpack|zostel|dormitor')),('yoga',words(r'\byoga')),('ayurveda',words(r'ayurved|panchakarma')),('boat',words(r'\bboating|boat (club|ride|service|tour|trip)|shikara|backwater (cruise|tour)|boat jetty'))]
STAY = {'homestay','hotel','resort','hostel','houseboat','camp'}
BAD = words(r'\bpg\b|paying guest|ladies|gents hostel|mens hostel|boys|girls|students?|working women|matrimon|real estate|interior|furniture|equipment|supplier|training|institute|school|college|academy|manufactur|software|consult|studio apartment for sale|properties|builders|hotel management|catering|event')
def phone(v):
    for x in (v or []):
        for y in re.split(r'[;,/]', str(x)):
            d = re.sub(r'\D', '', y)
            if d.startswith('0091'): d = d[4:]
            if d.startswith('91') and len(d) == 12: d = d[2:]
            if d.startswith('0'): d = d.lstrip('0')
            if len(d) == 10 and d[0] in '23456789': return d
    return ''
def tidy(n):
    n = re.sub(r'\s+', ' ', n or '').strip(' .,-|')
    n = re.split(r' [|•] | - (?:best|top|budget|luxury|near)|,\s*(?:best|top|near)', n, flags=re.I)[0].strip()
    if len(n) > 5 and n.isupper(): n = n.title()
    return n[:60]
def site(ws):
    for w in ws or []:
        w = w.strip()
        if re.search(r'tinyurl|bit\.ly|goo\.gl|business\.site|facebook|instagram|wa\.me', w): continue
        w = re.sub(r'^https?://(www\.)?', '', w).split('?')[0].rstrip('/')
        if 3 < len(w) < 70: return w
    return ''
rows = []  # name, cat, lat, lon, phone, web, area, score, src, extra
region = json.dumps(json.load(open('raw/region.geojson'))['features'][0]['geometry'])
c = duckdb.connect(); c.execute('install spatial; load spatial')
for (name, b, tax, ph, ws, so, conf, loc, free, lat, lon, st) in c.execute(f"""select names.primary, basic_category, taxonomy.primary, phones, websites, socials, confidence, addresses[1].locality, addresses[1].freeform, lat, lon, operating_status
  from 'raw/overture.parquet' where ST_Within(ST_Point(lon,lat), ST_GeomFromGeoJSON('{region}')) and names.primary is not null""").fetchall():
    if st and 'closed' in st: continue
    n = tidy(name)
    if len(n) < 3 or not re.search(r'[A-Za-z]{3}', n): continue
    t = tax or ''; k = OV.get(b or '')
    if t in ('hindu_temple',): k = 'temple'
    if b == 'christian_place_of_worship': k = 'church'
    if b == 'historic_site' : k = 'fort' if re.search(r'\bfort\b|\bkotta\b', n, re.I) else ('sight' if (conf or 0) > .75 else None)
    if b in ('historic_site','hindu_place_of_worship') and re.search(r'temple|kshethram|kavu\b|ambalam', n, re.I): k = 'temple'
    for kk, rx in NAMED:
        if rx.search(n):
            if kk in ('homestay','hostel') and k not in STAY and b not in (None,'travel_service'): break
            if kk == 'ayurveda' and k in STAY: break
            if kk == 'boat' and k in STAY: break
            if kk in ('yoga',) and k in STAY: break
            k = kk; break
    if not k or BAD.search(n): continue
    conf = conf or 0
    if conf < (.5 if k in STAY or k in ('toddy','kayak','surf','cycle','scooter','boat','dive','bar','beach','liquor') else .62): continue
    if k in ('temple','church','mosque') and conf < .9: continue
    if k in ('atm','ayurveda','grocery','hospital','pharmacy') and conf < .72: continue
    p, w = phone(ph), site(ws)
    rows.append([n, k, lat, lon, p, w, (loc or '').strip()[:30], conf + .12*bool(p) + .1*bool(w), 'v', ''])
print('from overture', len(rows), flush=True)
class H(osmium.SimpleHandler):
    def put(self, t, lat, lon):
        k = None
        for key in ('tourism','natural','historic','man_made','waterway','leisure','amenity','shop','sport','highway'):
            v = t.get(key)
            if v and (key, v) in OSM: k = OSM[(key, v)]; break
        if not k and t.get('amenity') == 'place_of_worship' and (t.get('wikidata') or t.get('wikipedia') or t.get('tourism')): k = {'hindu':'temple','christian':'church','muslim':'mosque'}.get(t.get('religion'), 'sight')
        if not k: return
        n = tidy(t.get('name:en') or t.get('name') or '')
        if not re.search(r'[A-Za-z]{2}', n): n = ''
        if not n:
            if k not in ('atm','toilet','water','busstop','viewpoint','fuel','jetty','beach','pharmacy'): return
            n = {'atm': t.get('operator') or 'ATM','toilet':'Public toilet','water':'Drinking water','busstop':'Bus stop','viewpoint':'Viewpoint','fuel':'Petrol pump','jetty':'Boat jetty','beach':'Beach','pharmacy':'Pharmacy'}[k]
        for kk, rx in NAMED:
            if rx.search(n) and (k in STAY or k in ('bar','restaurant','sight')) and kk not in ('ayurveda','yoga','boat'): k = kk; break
        if k in STAY and BAD.search(n): return
        ex = t.get('opening_hours') or ''
        rows.append([n, k, lat, lon, phone([t.get('phone'), t.get('contact:phone'), t.get('contact:mobile')]), site([t.get('website') or t.get('contact:website') or '']), (t.get('addr:city') or t.get('addr:place') or '')[:30], .8 + .3*bool(t.get('wikidata')) + .1*bool(t.get('phone')), 'o', ex[:40]])
    def node(self, n):
        if n.tags and n.location.valid(): self.put(n.tags, n.location.lat, n.location.lon)
    def way(self, w):
        if not w.tags: return
        p = [(x.location.lat, x.location.lon) for x in w.nodes if x.location.valid()]
        if p: self.put(w.tags, sum(a for a, _ in p)/len(p), sum(b for _, b in p)/len(p))
os.system("osmium tags-filter -O raw/osm/region.osm.pbf nw/tourism nw/leisure=resort,beach_resort,park nw/amenity nw/historic nw/natural=beach,waterfall nw/man_made=lighthouse nw/waterway=waterfall nw/shop=bakery,alcohol,bicycle,laundry,supermarket,convenience nw/highway=bus_stop nw/sport -o raw/osm/poi.osm.pbf >/dev/null 2>&1")
n0 = len(rows); H().apply_file('raw/osm/poi.osm.pbf', locations=True); print('from osm', len(rows)-n0, flush=True)
# same place in both: same first word and alike names within 200 m
key = lambda s: re.sub(r'[^a-z0-9]', '', re.sub(r'\b(the|hotel|resorts?|home ?stay|restaurant|beach|and|spa)\b', '', s.lower())) or re.sub(r'[^a-z0-9]', '', s.lower())
rows.sort(key=lambda r: -r[7]); grid = collections.defaultdict(list); out = []
for r in rows:
    gx, gy, dup = int(r[2]*400), int(r[3]*400), None
    kr = key(r[0])
    for dx in (-1,0,1):
        for dy in (-1,0,1):
            for q in grid[(gx+dx, gy+dy)]:
                kq = q[10]
                same = kr == kq or (len(kr) > 5 and len(kq) > 5 and (kr.startswith(kq[:9]) or kq.startswith(kr[:9]))) or (r[4] and r[4] == q[4] and r[1] == q[1])
                if same and (r[1] == q[1] or {r[1], q[1]} <= STAY or 'busstop' not in (r[1], q[1]) and kr == kq and len(kr) > 6): dup = q; break
                if r[0] == q[0] and r[1] == q[1] and r[1] in ('busstop','atm','toilet','water') and abs(r[2]-q[2])+abs(r[3]-q[3]) < .0008: dup = q; break
            if dup: break
        if dup: break
    if dup:
        for i in (4,5,6,9): dup[i] = dup[i] or r[i]
        if r[8] not in dup[8]: dup[8] += r[8]; dup[7] += .25
        continue
    r.append(kr); grid[(gx, gy)].append(r); out.append(r)
out.sort(key=lambda r: (int(r[2]*20), int(r[3]*20), -r[7]))
areas = sorted({r[6] for r in out}); ai = {a: i for i, a in enumerate(areas)}
data = {'v': 1, 'cats': CATS, 'areas': areas, 'rows': [[r[0], CI[r[1]], round(r[2]*1e5), round(r[3]*1e5), r[4], r[5], ai[r[6]], round(r[7]*100), r[9]] for r in out]}
os.makedirs('public/d', exist_ok=True); raw = json.dumps(data, ensure_ascii=False, separators=(',',':')).encode()
gzip.GzipFile('public/d/places.json.gz','wb',9,mtime=0).write(raw)
print('places', len(out), 'json', round(len(raw)/1e6,1), 'MB, gz', round(os.path.getsize('public/d/places.json.gz')/1e6,2), 'MB')
print(collections.Counter(r[1] for r in out).most_common()); print('stays with phone', sum(1 for r in out if r[1] in STAY and r[4]), 'of', sum(1 for r in out if r[1] in STAY))
json.dump([r[:10] for r in out], open('raw/places_all.json','w'), ensure_ascii=False)
os.system('.venv/bin/python pipeline/rough.py')
