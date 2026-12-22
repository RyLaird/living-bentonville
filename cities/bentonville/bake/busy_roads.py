"""Bentonville's busy roads, for the rating cards (cities/bentonville/rate): which places sit across one from the trails.

    .geo/venv-world/bin/python cities/bentonville/bake/busy_roads.py

`npm run rate` runs this when it is needed. Reads .geo/bentonville/osm/layers.pkl, which `npm run bake` makes from
OpenStreetMap, and writes .geo/bentonville/busy_roads.json: every highway, primary and secondary road as a line in
metres east and north of the city's centre. Bridges and tunnels are left out, since a rider passes under or over them.
"""
import json, os, pickle
import shapely

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
G = os.path.join(ROOT, '.geo', 'bentonville')
SECONDARY = 3  # tools/bake/osm_extract.py ROAD: 0 motorway, 1 trunk, 2 primary, 3 secondary

roads = []
for g, c, link, bridge, tunnel, layer, name, *rest in pickle.load(open(os.path.join(G, 'osm', 'layers.pkl'), 'rb'))['road']:
    if c > SECONDARY or bridge or tunnel:
        continue
    ref = rest[3]  # after the name: lanes, oneway, service, ref
    roads.append({'n': name or ref, 'l': [round(float(v), 1) for p in shapely.get_coordinates(g.simplify(2)) for v in p]})
json.dump({'v': 1, 'roads': roads}, open(os.path.join(G, 'busy_roads.json'), 'w', encoding='utf8'), separators=(',', ':'))
print(f'busy roads: {len(roads)} pieces')
