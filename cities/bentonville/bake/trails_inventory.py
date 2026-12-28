"""What OpenStreetMap knows about Bentonville's trails, and how well they are tagged.

Run from the repository root, after `npm run bake` has downloaded the extract:
    .geo/venv-world/bin/python cities/bentonville/bake/trails_inventory.py

Reads .geo/bentonville/osm/region.osm.pbf. Prints a summary and writes every trail inside the city's bounds to
.geo/bentonville/trails.geojson, with the tags a styled trail layer would need. Sidewalks and crossings are left out.
Also writes the named parks, preserves and recreation grounds to .geo/bentonville/trail_areas.geojson, which
trails_merge.py uses to put each trail in its trail system, and the places a rider looks for (trailheads, bike shops,
repair stations, water, coffee, food, breweries, places to stay) to .geo/bentonville/places.geojson.
"""
import collections, json, math, os
import osmium

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
CITY = os.path.join(ROOT, 'cities', 'bentonville')
B = json.load(open(os.path.join(CITY, 'city.json'), encoding='utf8'))['bounds']
PBF = os.path.join(ROOT, '.geo', 'bentonville', 'osm', 'region.osm.pbf')
OUT = os.path.join(ROOT, '.geo', 'bentonville', 'trails.geojson')
AREAS_OUT = os.path.join(ROOT, '.geo', 'bentonville', 'trail_areas.geojson')
PLACES_OUT = os.path.join(ROOT, '.geo', 'bentonville', 'places.geojson')
PLACE_TAGS = ('name', 'brand', 'opening_hours', 'website', 'contact:website', 'addr:housenumber', 'addr:street', 'cuisine',
              'amenity', 'shop', 'craft', 'tourism', 'highway', 'service:bicycle:repair', 'service:bicycle:rental')


def place_kind(t):
    """Which of our place layers a tagged object belongs to, or None."""
    a, s, nm = t.get('amenity'), t.get('shop'), t.get('name', '').lower()
    if t.get('highway') == 'trailhead' or (a == 'parking' and 'trailhead' in nm):
        return 'trailheads'
    if s == 'bicycle' or a == 'bicycle_rental':
        return 'bike-shops'
    if a in ('bicycle_repair_station', 'compressed_air'):
        return 'bike-fix'
    if a in ('drinking_water', 'toilets', 'water_point'):
        return 'water'
    if a == 'cafe' or s == 'coffee':
        return 'coffee'
    if a in ('bar', 'pub', 'biergarten') or t.get('craft') in ('brewery', 'distillery', 'winery') or t.get('microbrewery') == 'yes':
        return 'drinks'
    if a in ('restaurant', 'fast_food', 'food_court', 'ice_cream'):
        return 'food'
    if t.get('tourism') in ('hotel', 'motel', 'guest_house', 'hostel', 'camp_site'):
        return 'stay'
    return None


def place(kind, lon, lat, t, ref):
    return {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [round(lon, 7), round(lat, 7)]},
            'properties': {'kind': kind, 'osm': ref, **{k: t[k] for k in PLACE_TAGS if k in t}}}

TRAIL = {'path', 'cycleway', 'footway', 'track', 'bridleway'}
UNPAVED = {'dirt', 'ground', 'earth', 'mud', 'rock', 'rocks', 'gravel', 'fine_gravel', 'compacted', 'unpaved', 'grass',
           'woodchips', 'pebblestone', 'sand', 'clay'}
KEEP = ('highway', 'name', 'surface', 'mtb:scale', 'mtb:scale:imba', 'mtb:scale:uphill', 'mtb', 'bicycle', 'foot',
        'oneway:bicycle', 'oneway', 'width', 'smoothness', 'trail_visibility', 'access', 'bridge', 'informal',
        'description', 'note', 'mtb:description', 'mtb:type')


def inside(lat, lon):
    return B['south'] <= lat <= B['north'] and B['west'] <= lon <= B['east']


def km(coords):
    d = 0.0
    for (x0, y0), (x1, y1) in zip(coords, coords[1:]):
        k = math.cos(math.radians((y0 + y1) / 2))
        d += math.hypot((x1 - x0) * 111.32 * k, (y1 - y0) * 111.2)
    return d


def kind(t):
    hw, sf = t.get('highway'), t.get('surface', '')
    if t.get('mtb:scale') or t.get('mtb:scale:imba') or t.get('mtb') in ('yes', 'designated'):
        return 'mtb'
    if hw == 'track':
        return 'track'
    if sf in UNPAVED:
        return 'mtb' if t.get('bicycle') in ('yes', 'designated') else 'natural surface'
    if hw == 'cycleway' or t.get('bicycle') == 'designated':
        return 'paved bike trail'
    if not sf:
        return 'path, surface unknown'
    return 'paved path'


def system_area(t):
    """A named place a trail system can be: a park, preserve or recreation ground. Town boundaries are kept too, for
    systems.json rules such as "every trail in Bella Vista"."""
    if 'name' not in t:
        return False
    nm = t['name'].lower()
    if t.get('boundary') == 'administrative' and t.get('admin_level') == '8':
        return True
    return (t.get('leisure') in ('park', 'nature_reserve', 'recreation_ground') or t.get('boundary') == 'protected_area'
            or t.get('landuse') == 'recreation_ground' or any(w in nm for w in ('preserve', 'trail', 'mtb', 'bike park')))


ways, routes, areas, places = {}, [], [], []
gj = osmium.geom.GeoJSONFactory()
fp = osmium.FileProcessor(PBF).with_locations().with_areas()
for o in fp:
    if o.is_node():
        if not o.tags:
            continue
        k = place_kind(o.tags)
        if k and inside(o.location.lat, o.location.lon):
            places.append(place(k, o.location.lon, o.location.lat, o.tags, f'node/{o.id}'))
        continue
    if o.is_area():
        t = o.tags
        k = place_kind(t)
        if k:
            try:
                ring = json.loads(gj.create_multipolygon(o))['coordinates'][0][0]
                lon, lat = sum(c[0] for c in ring[:-1]) / (len(ring) - 1), sum(c[1] for c in ring[:-1]) / (len(ring) - 1)
                if inside(lat, lon):
                    places.append(place(k, lon, lat, t, ('way/' if o.from_way() else 'relation/') + str(o.orig_id())))
            except Exception:
                pass
        if not system_area(t):
            continue
        try:
            g = json.loads(gj.create_multipolygon(o))
        except Exception:
            continue
        xs = [c[0] for poly in g['coordinates'] for c in poly[0]]
        ys = [c[1] for poly in g['coordinates'] for c in poly[0]]
        if max(xs) < B['west'] or min(xs) > B['east'] or max(ys) < B['south'] or min(ys) > B['north']:
            continue
        areas.append({'type': 'Feature', 'geometry': g,
                      'properties': {'name': t['name'], 'leisure': t.get('leisure', ''), 'boundary': t.get('boundary', ''),
                                     'landuse': t.get('landuse', ''), 'admin_level': t.get('admin_level', '') if t.get('boundary') == 'administrative' else '', 'osm': ('way/' if o.from_way() else 'relation/') + str(o.orig_id())}})
    elif o.is_way():
        t = o.tags
        if t.get('highway') not in TRAIL or t.get('footway') in ('sidewalk', 'crossing') or t.get('area') == 'yes':
            continue
        try:
            c = [(n.lon, n.lat) for n in o.nodes]
        except osmium.InvalidLocationError:
            continue
        if len(c) < 2 or not any(inside(la, lo) for lo, la in c):
            continue
        ways[o.id] = {'c': c, 't': {k: t[k] for k in KEEP if k in t}}
    elif o.is_relation():
        t = o.tags
        if t.get('type') == 'route' and t.get('route') in ('mtb', 'bicycle', 'hiking', 'foot'):
            routes.append({'id': o.id, 'route': t['route'], 'name': t.get('name', '(no name)'),
                           'ways': [m.ref for m in o.members if m.type == 'w']})

# a way in a route relation takes the route's name as its system
system = {}
for r in routes:
    for w in r['ways']:
        system.setdefault(w, r['name'])

by_kind, named = collections.Counter(), collections.Counter()
tagged = collections.Counter()
feats = []
for wid, w in ways.items():
    t, L = w['t'], km(w['c'])
    k = kind(t)
    by_kind[k] += L
    tagged['all'] += L
    for key in ('name', 'surface', 'mtb:scale', 'mtb:scale:imba', 'oneway:bicycle', 'width'):
        if key in t:
            tagged[key] += L
    if wid in system:
        tagged['in a route'] += L
    if t.get('name'):
        named[t['name']] += L
    feats.append({'type': 'Feature', 'id': wid,
                  'properties': {**t, 'kind': k, 'system': system.get(wid, ''), 'km': round(L, 3)},
                  'geometry': {'type': 'LineString', 'coordinates': [[round(x, 6), round(y, 6)] for x, y in w['c']]}})

json.dump({'type': 'FeatureCollection', 'features': feats}, open(OUT, 'w', encoding='utf8'))
json.dump({'type': 'FeatureCollection', 'features': areas}, open(AREAS_OUT, 'w', encoding='utf8'))
json.dump({'type': 'FeatureCollection', 'features': places}, open(PLACES_OUT, 'w', encoding='utf8'))

total = tagged['all'] or 1
print(f"\n{len(ways)} trail ways, {tagged['all']:.0f} km inside the bounds (sidewalks left out)\n")
print('By kind:')
for k, v in by_kind.most_common():
    print(f'  {k:<24} {v:7.1f} km')
print('\nHow much of it is tagged with:')
for key in ('name', 'surface', 'mtb:scale', 'mtb:scale:imba', 'oneway:bicycle', 'width', 'in a route'):
    print(f'  {key:<16} {100 * tagged[key] / total:5.0f}%')
print(f'\nRoute relations ({len(routes)}):')
for r in sorted(routes, key=lambda r: r['name'])[:40]:
    n = sum(1 for w in r['ways'] if w in ways)
    if n:
        print(f"  {r['route']:<8} {r['name']}  ({n} ways here)")
print('\nLongest named trails:')
for nm, v in named.most_common(30):
    print(f'  {v:5.1f} km  {nm}')
print(f'\n{len(areas)} named parks and preserves')
print('Places: ' + ', '.join(f'{k} {n}' for k, n in collections.Counter(p['properties']['kind'] for p in places).most_common()))
print(f'Wrote {os.path.relpath(OUT, ROOT)} and {os.path.relpath(AREAS_OUT, ROOT)}')
