"""Bentonville's streets and towns, for the rating cards (cities/bentonville/rate).

    .geo/venv-world/bin/python cities/bentonville/bake/streets.py

`npm run rate` runs this when it is needed. Reads .geo/bentonville/osm/layers.pkl, which `npm run bake` makes from
OpenStreetMap, and writes .geo/bentonville/streets.json: every street as a line in metres east and north of the city's
centre with its name and class (0 motorway, 1 trunk, 2 primary, 3 secondary, 4 tertiary, 5 residential), marked "over" when
it is a bridge or tunnel, since a rider passes under or over that; and the towns, for searching a place by name.
"""
import json, os, pickle
import shapely

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
G = os.path.join(ROOT, '.geo', 'bentonville')
RESIDENTIAL = 5  # the last class kept (tools/bake/osm_extract.py ROAD)

L = pickle.load(open(os.path.join(G, 'osm', 'layers.pkl'), 'rb'))
streets = []
for g, c, link, bridge, tunnel, layer, name, lanes, oneway, service, ref, *_ in L['road']:
    if c > RESIDENTIAL:
        continue
    s = {'n': name or ref, 'c': c, 'l': [round(float(v), 1) for p in shapely.get_coordinates(g.simplify(1.5)) for v in p]}
    if bridge or tunnel:
        s['over'] = True
    streets.append(s)
towns = [{'n': n, 'x': round(x), 'north': round(y)} for x, y, kind, n, *_ in L['place'] if kind in ('city', 'town', 'village')]
json.dump({'v': 1, 'streets': streets, 'towns': towns}, open(os.path.join(G, 'streets.json'), 'w', encoding='utf8'), separators=(',', ':'))
print(f'streets: {len(streets)} pieces, {len(towns)} towns')
