"""content/move.json (boats, bus stand numbers, ticket rules) -> public/d/move.json, with a position for each jetty and stand.
Run: .venv/bin/python pipeline/move.py"""
import gzip, json, math, re
import osmium

src = json.load(open('content/move.json'))
places = json.load(gzip.open('public/d/places.json.gz'))
towns = {}
for o in osmium.FileProcessor('raw/osm/place.osm.pbf', osmium.osm.NODE):
    n = o.tags.get('name:en') or o.tags.get('name')
    if n and 7.9 < o.location.lat < 14.9 and 74 < o.location.lon < 77.8:
        rank = ['city', 'town', 'village', 'suburb'].index(o.tags['place']) if o.tags['place'] in ('city', 'town', 'village', 'suburb') else 4
        towns.setdefault(n.lower(), []).append((rank, round(o.location.lat, 5), round(o.location.lon, 5)))
jetty = {}
for r in places['rows']:
    if places['cats'][r[1]] in ('jetty', 'boat'): jetty.setdefault(r[0].lower(), (r[2] / 1e5, r[3] / 1e5))
# Which listed jetty each boat stop is; the rest are found by the name of the town.
JETTY = {('water', 'High Court'): 'high court water metro', ('water', 'Vypin'): 'vypin water metro', ('water', 'Willingdon Island'): 'willingdon island water metro station', ('water', 'Vytilla'): 'vytilla water metro station',
         ('water', 'Kakkanad'): 'kakkanad water metro', ('water', 'South Chittoor'): 'south chittoor water metro station', ('water', 'Cheranalloor'): 'cheranalloor water metro', ('water', 'Eloor'): 'eloor water metro', ('water', 'Fort Kochi'): 'fort kochi',
         ('swtd', 'Alappuzha'): 'alleppey boat jetty', ('swtd', 'Kottayam'): 'kodimatha boat jetty', ('swtd', 'Kavalam'): 'kavalam', ('swtd', 'Muhamma'): 'muhamma boat jetty', ('swtd', 'Kumarakom'): 'kumarakom boat jetty', ('swtd', 'Vaikom'): 'vaikom boat jetty',
         ('swtd', 'Thavanakadavu'): 'thavanakadav', ('swtd', 'Ernakulam'): 'ernakulam boat jetty', ('swtd', 'Vypin'): 'vypin jetty', ('swtd', 'Fort Kochi'): 'fort kochi boat jetty', ('swtd', 'Panavally'): 'panavally perumbalam boat jetty',
         ('swtd', 'Perumbalam'): 'perumbalam south jetty', ('swtd', 'Poothotta'): 'poothotta boat jetty', ('swtd', 'Kollam'): 'boat jetty kollam', ('swtd', 'Sambranikodi'): 'sambranikodi boat jetty'}
ALSO = {'karunagappally': 'karunagapally', 'mavelikara': 'mavelikkara', 'nedumudi': 'nedumudy', 'neyyattinkara': 'neyyatinkara', 'ochira': 'oachira', 'byndoor': 'bainduru'}
WRONG = {'kotti'}  # only a village of the same name far away
missing = set()
def town(name):
    k = re.sub(r'\s*\(.*', '', name).lower(); hit = None if k in WRONG else towns.get(k) or towns.get(ALSO.get(k, k))
    if not hit: missing.add(name); return None
    return list(min(hit)[1:])
def spot(op, name):
    k = JETTY.get((op, name))
    return list(jetty[k]) if k in jetty else town(name)
boats = []
for b in src['boats']:
    op = {'Kochi Water Metro': 'water', 'SWTD': 'swtd'}.get(b['operator'])
    if not op: continue  # the metro train is not a boat
    x = {'op': op, 'from': b['from'], 'to': b['to'], 'a': spot(op, b['from']), 'b': spot(op, b['to'])}
    for k in ('mins', 'fare'):
        if b.get(k): x[k] = b[k]
    # the state boats' times on record were about three years old, so they are left out
    if b.get('times') and op == 'water': x['times'] = sorted(set(b['times']))
    x['src'] = b['src']; boats.append(x)
    if x['a'] and x['b'] and not 0.2 < (d := 111.2 * math.hypot(x['a'][0] - x['b'][0], (x['a'][1] - x['b'][1]) * .985)) < 45: print('odd distance', b['from'], b['to'], round(d, 1), 'km')
stands = {}
for s in src['busstands']:
    k = s['town']; e = stands.setdefault(k, {'town': k, 'at': town(k), 'phones': [], 'src': s['src']})
    label = re.sub(r'^KSRTC (\(Kerala\) enquiry|bus stand)\s*|^KSRTC\s+|\s*\((AWATAR.*|traffic.*)\)|traffic controller', '', s['name']).replace('State Bank bus stand Mangaluru', 'State Bank stand').replace(f'{k} ', '').strip()
    e['phones'] += [{'n': p, **({'t': label} if label not in (k, 'bus stand', '') and len(label) < 40 else {})} for p in s['phone']]
# Kochi Metro's stations from the map, in the order of the line; stations still being built are not on this list
LINE = ['Aluva', 'Pulinchodu', 'Companypady', 'Ambattukavu', 'Muttom', 'Kalamassery Town', 'Cochin University', 'Pathadipalam', 'Edappally', 'Changampuzha Park', 'Palarivattom', 'JLN Stadium', 'Kaloor', 'Town Hall', 'M. G. Road',
        "Maharaja's College", 'Ernakulam South', 'Kadavanthra', 'Elamkulam', 'Vyttila', 'Thykoodam', 'Pettah', 'Vadakkekotta', 'SN Junction', 'Thrippunithura Terminal']
spots = {}
for o in osmium.FileProcessor('raw/osm/stations.osm.pbf', osmium.osm.NODE):
    n = o.tags.get('name:en') or o.tags.get('name')
    if n and (o.tags.get('station') == 'subway' or n not in spots) and 9.9 < o.location.lat < 10.2 and 76.2 < o.location.lon < 76.45 and ('subway' in (o.tags.get('station') or '') or o.tags.get('subway') == 'yes' or 'metro' in (o.tags.get('network') or '').lower()):
        spots[n] = [round(o.location.lat, 5), round(o.location.lon, 5)]
hit = {n: spots.get(n) or next((v for k, v in spots.items() if k.lower().startswith(n.split()[0].lower()) and n.split()[0] != 'M.'), None) for n in LINE}
if any(v is None for v in hit.values()): print('metro stations without a position:', [n for n, v in hit.items() if v is None])
metro = {**src['metro'], 'stops': [[n.replace("'", '’').replace('M. G.', 'MG'), *v] for n, v in hit.items() if v]}
helps = [{'t': h['name'], 'n': h['phone'], 'src': h['src']} for h in src['bushelp']]
out = {'seen': src['seen'], 'boats': boats, 'stands': list(stands.values()), 'rules': src['rail_rules'], 'metro': metro, 'help': helps, 'days': src['days'], 'ferries': src['ferries']}
json.dump(out, open('public/d/move.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(boats), 'boats,', sum('times' in b for b in boats), 'with times;', len(stands), 'towns with a bus stand number;', len(metro['stops']), 'metro stations;', len(out['rules']), 'rules; no position:', sorted(missing))
