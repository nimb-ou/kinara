"""For each town: the best-listed stays, bars, food and activity places nearby, from the merged open data."""
import json, math
P = json.load(open('raw/places_all.json')); G = {'stay':{'homestay','hotel','resort','hostel','houseboat','camp'},'drink':{'bar','toddy','liquor'},'eat':{'restaurant','cafe'},'do':{'kayak','surf','cycle','boat','dive','scooter','yoga','ayurveda'},'see':{'beach','fort','lighthouse','viewpoint','museum','sight','temple','church'}}
N = {'stay':60,'drink':16,'eat':22,'do':16,'see':18}; R = {'stay':7,'drink':8,'eat':5,'do':12,'see':12}
for id, name, state, lat, lon, codes, hint in json.load(open('content/towns.json')):
    near = []
    for p in P:
        d = math.hypot((p[2]-lat)*111.2, (p[3]-lon)*111.2*math.cos(math.radians(lat)))
        if d < 12: near.append((d, p))
    o = {'town': name, 'state': state, 'lat': lat, 'lon': lon, 'stations': codes.split(), 'hint': hint}
    for g, cs in G.items():
        L = sorted([(p[7] + .25*bool(p[4]) - d/40, d, p) for d, p in near if p[1] in cs and d < R[g]], key=lambda x: -x[0])[:N[g]]
        o[g] = [dict(name=p[0], type=p[1], phone=p[4], web=p[5], area=p[6], lat=round(p[2],5), lon=round(p[3],5)) for _, d, p in L]
    json.dump(o, open(f'raw/cand/{id}.json','w'), ensure_ascii=False, indent=0)
