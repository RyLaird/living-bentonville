"""Bentonville's trails as switchable map layers, from OpenStreetMap only.

    .geo/venv-world/bin/python cities/bentonville/bake/trail_layers.py web/public/city

Reads .geo/bentonville/segments.geojson and trails_merged.geojson (trails_merge.py, OpenStreetMap only) and writes
<OUT>/o/meta.json and <OUT>/o/<id>.json.gz in the engine's overlay format (web/src/live/overlays.ts): lines in metres
east and north of the city's centre. Each layer has one colour, so MTB trails are one layer per difficulty.
They appear under Nature in the Layers panel (L), off until switched on. Colours, casing, widths and night colours come
from cities/bentonville/trail_style.json ("use" picks the palette); the engine draws them with overlays.ts styles.
    trail_layers.py web/public/city ozark     # try another palette without editing the file

npm run bake runs this (cities/bentonville/bake.sh). Run it alone after trails_merge.py to refresh only the trails,
then reload the page.
Plain Python: no libraries beyond the standard ones.
"""
import gzip, hashlib, json, math, os, sys, time

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
GEO = os.path.join(ROOT, '.geo', 'bentonville')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'web', 'public', 'city')
CITY = json.load(open(os.path.join(ROOT, 'cities', 'bentonville', 'city.json'), encoding='utf8'))

# the engine's local frame, exactly as tools/bake/geo.py
LAT0, LON0 = CITY['center']['lat'], CITY['center']['lon']
_p = math.radians(LAT0)
M_LAT = 111132.954 - 559.822 * math.cos(2 * _p) + 1.175 * math.cos(4 * _p)
M_LON = 111412.84 * math.cos(_p) - 93.5 * math.cos(3 * _p) + 0.118 * math.cos(5 * _p)
B = CITY['bounds']
TOL = 1.0  # metres: points this close to the line through their neighbours are dropped

STYLE = json.load(open(os.path.join(ROOT, 'cities', 'bentonville', 'trail_style.json'), encoding='utf8'))
PAL_ID = sys.argv[2] if len(sys.argv) > 2 else STYLE['use']
if PAL_ID not in STYLE['palettes']:
    raise SystemExit(f'no palette "{PAL_ID}" in trail_style.json: ' + ', '.join(STYLE['palettes']))
PAL = STYLE['palettes'][PAL_ID]

# id, name, palette key
LAYERS = [
    ('mtb-easiest', 'MTB trails: easiest', 'easiest'),
    ('mtb-easy', 'MTB trails: easy', 'easy'),
    ('mtb-intermediate', 'MTB trails: intermediate', 'intermediate'),
    ('mtb-difficult', 'MTB trails: difficult', 'difficult'),
    ('mtb-extreme', 'MTB trails: extremely difficult', 'extreme'),
    ('mtb-unrated', 'MTB trails: not yet rated', 'unrated'),
    ('paved', 'Paved trails and greenways', 'paved'),
    ('paths', 'Other paths and tracks', 'paths'),
]
BY_IMBA = {'0': 'mtb-easiest', '1': 'mtb-easy', '2': 'mtb-intermediate', '3': 'mtb-difficult', '4': 'mtb-extreme'}


def fwd(lon, lat):
    return (lon - LON0) * M_LON, (lat - LAT0) * M_LAT


def simplify(pts):
    """Douglas-Peucker on [(x, n), ...], iterative."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = pts[a], pts[b]
        L = math.hypot(x2 - x1, y2 - y1)
        best, at = 0.0, -1
        for i in range(a + 1, b):
            x, y = pts[i]
            d = abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / L if L else math.hypot(x - x1, y - y1)
            if d > best:
                best, at = d, i
        if best > TOL:
            keep[at] = True
            stack += [(a, at), (at, b)]
    return [p for p, k in zip(pts, keep) if k]


def inside(lon, lat):
    return B['south'] <= lat <= B['north'] and B['west'] <= lon <= B['east']


def load(name):
    f = os.path.join(GEO, name)
    if not os.path.exists(f):
        raise SystemExit(f'{name} is missing: run trails_inventory.py and trails_merge.py first')
    return json.load(open(f, encoding='utf8'))['features']


trail_imba = {t['id']: t['properties'].get('imba', '') for t in load('trails_merged.geojson')}
lines = {lid: [] for lid, _, _ in LAYERS}
km = {lid: 0.0 for lid, _, _ in LAYERS}
for s in load('segments.geojson'):
    p = s['properties']
    if any(k.startswith('oz') for k in p):
        raise SystemExit('segments.geojson holds OZ fields: it must be OpenStreetMap only')
    cs = s['geometry']['coordinates']
    if not any(inside(c[0], c[1]) for c in cs):
        continue
    kind = p.get('kind', '')
    if kind in ('paved bike trail', 'paved path'):
        lid = 'paved'
    elif kind in ('mtb', 'natural surface'):
        lid = BY_IMBA.get(p.get('mtb:scale:imba') or trail_imba.get(p.get('trail'), ''), 'mtb-unrated')
    else:
        lid = 'paths'
    pts = simplify([fwd(c[0], c[1]) for c in cs])
    if len(pts) >= 2:
        lines[lid].append([round(v, 1) for q in pts for v in q])
        km[lid] += p.get('km', 0)

os.makedirs(os.path.join(OUT, 'o'), exist_ok=True)
meta, h = [], hashlib.sha256()
for lid, name, key in LAYERS:
    if not lines[lid]:
        continue
    day, night = PAL['colors'][key]
    style = {'width': STYLE['width'], 'band': STYLE['band'], 'range': STYLE['range'], 'bandOpacity': PAL['casingOpacity'],
             'casing': PAL['casing'][0], 'nightCasing': PAL['casing'][1], 'night': night}
    body = gzip.compress(json.dumps({'lines': lines[lid], 'points': []}, separators=(',', ':')).encode(), 9, mtime=0)
    open(os.path.join(OUT, 'o', lid + '.json.gz'), 'wb').write(body)
    h.update(body)
    h.update(json.dumps([PAL_ID, STYLE['width'], STYLE['band'], STYLE['range']]).encode())
    meta.append({'id': lid, 'name': name, 'color': day, 'group': 'Nature', 'note': 'OpenStreetMap', 'style': style})
    print(f'  {lid:<17} {len(lines[lid]):5} lines {km[lid]:7.1f} km  {len(body) >> 10:4} kB')
json.dump({'v': h.hexdigest()[:10], 'built': time.strftime('%Y-%m-%d'), 'overlays': meta},
          open(os.path.join(OUT, 'o', 'meta.json'), 'w'), separators=(',', ':'))
print(f'trail layers ({PAL["name"]} palette): {len(meta)} written to {os.path.relpath(os.path.join(OUT, "o"), ROOT)}')
