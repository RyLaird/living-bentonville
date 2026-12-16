"""Join OpenStreetMap's trail pieces into whole trails, and put each trail in its trail system.

Run from the repository root, after trails_inventory.py (and oz_compare.py, if you want the OZ columns):
    .geo/venv-world/bin/python cities/bentonville/bake/trails_merge.py

A trail is the pieces that share a name and touch each other. A piece with no name takes the name of the short route
relation it belongs to, if any; unnamed pieces that touch become one unnamed connector. Pieces with the same name that
do not touch become separate trails, each counted under "names on more than one trail".

A trail's system is the smallest named park or preserve in OpenStreetMap that holds most of it (trail_areas.geojson).
Difficulty is the most common mtb:scale:imba along the trail, weighted by length.

Columns from OpenStreetMap can be published with its attribution. Columns that start with oz_ come from the OZ
database (via compare.geojson), are for checking only, and stay out of anything published until CAST agrees.

Writes, in .geo/bentonville/:
  trails_merged.geojson   one feature per trail, coloured by difficulty for geojson.io
  segments.geojson        every piece, with the id of its trail, for drawing
Plain Python: no libraries beyond the standard ones.
"""
import collections, json, math, os, re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
GEO = os.path.join(ROOT, '.geo', 'bentonville')
CITY = json.load(open(os.path.join(ROOT, 'cities', 'bentonville', 'city.json'), encoding='utf8'))
LAT0, LON0 = CITY['center']['lat'], CITY['center']['lon']
KX, KY = 111320 * math.cos(math.radians(LAT0)), 111200
ROUTE_MAX_KM = 10   # a route relation longer than this is a long-distance route, not one trail's name

COLOUR = {'0': '#868e96', '1': '#2f9e44', '2': '#1971c2', '3': '#212529', '4': '#c92a2a', '': '#f08c00'}
PAVED = {'paved bike trail', 'paved path'}


def load(name, required=True):
    f = os.path.join(GEO, name)
    if not os.path.exists(f):
        if required:
            raise SystemExit(f'{name} is missing: run trails_inventory.py first')
        return []
    return json.load(open(f, encoding='utf8'))['features']


def key(c):
    return (round(c[0], 7), round(c[1], 7))


def km_of(cs):
    return sum(math.hypot((b[0] - a[0]) * KX, (b[1] - a[1]) * KY) for a, b in zip(cs, cs[1:])) / 1000


def weighted_mode(pairs):
    """Most common value by length, ignoring blanks; '' if none."""
    c = collections.Counter()
    for v, w in pairs:
        if v not in (None, ''):
            c[v] += w
    return c.most_common(1)[0][0] if c else ''


# ---------- inputs ----------
segs = load('trails.geojson')
areas = load('trail_areas.geojson', required=False)
oz_by_way = {f['id']: f['properties'] for f in load('compare.geojson', required=False) if 'id' in f}
if not areas:
    print('trail_areas.geojson is missing: run trails_inventory.py again for trail systems from OpenStreetMap')
if not oz_by_way:
    print('compare.geojson is missing: run oz_compare.py for the oz_ columns')

route_km = collections.Counter()
for s in segs:
    if s['properties'].get('system'):
        route_km[s['properties']['system']] += s['properties']['km']

for s in segs:
    p = s['properties']
    if p.get('name'):
        p['_name'], p['_name_from'] = p['name'], 'name'
    elif p.get('system') and route_km[p['system']] <= ROUTE_MAX_KM:
        p['_name'], p['_name_from'] = p['system'], 'route'
    else:
        p['_name'], p['_name_from'] = '', ''

# ---------- group: same name (or both unnamed and the same kind), touching ----------
parent = {}


def find(x):
    while parent[x] != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x


def union(a, b):
    ra, rb = find(a), find(b)
    if ra != rb:
        parent[ra] = rb


groups = collections.defaultdict(list)
for i, s in enumerate(segs):
    p = s['properties']
    groups[p['_name'] if p['_name'] else ('', p['kind'])].append(i)

components = []
for g, idx in groups.items():
    for i in idx:
        parent[i] = i
    at = collections.defaultdict(list)  # vertex -> pieces in this group through it
    for i in idx:
        for c in segs[i]['geometry']['coordinates']:
            at[key(c)].append(i)
    for members in at.values():
        for j in members[1:]:
            union(members[0], j)
    comp = collections.defaultdict(list)
    for i in idx:
        comp[find(i)].append(i)
    components += [(g, m) for m in comp.values()]


# ---------- join pieces end to end where exactly two meet ----------
def chains(lines):
    ends = collections.defaultdict(list)
    for n, cs in enumerate(lines):
        ends[key(cs[0])].append(n)
        ends[key(cs[-1])].append(n)
    used, out = set(), []

    def grow(cs, at_end):
        while True:
            k = key(cs[-1] if at_end else cs[0])
            nxt = [n for n in ends[k] if n not in used]
            if len(ends[k]) != 2 or len(nxt) != 1:
                return cs
            n = nxt[0]
            used.add(n)
            o = lines[n]
            if at_end:
                cs = cs + (o[1:] if key(o[0]) == k else o[-2::-1])
            else:
                cs = (o[:-1] if key(o[-1]) == k else o[:0:-1]) + cs

    for n, cs in enumerate(lines):
        if n in used:
            continue
        used.add(n)
        out.append(grow(grow(list(cs), True), False))
    return out


# ---------- point in polygon, for systems ----------
def ring_area(r):
    return abs(sum((a[0] - LON0) * KX * (b[1] - LAT0) * KY - (b[0] - LON0) * KX * (a[1] - LAT0) * KY for a, b in zip(r, r[1:] + r[:1]))) / 2


def in_ring(x, y, r):
    inside = False
    for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


polys = []
for a in areas:
    g = a['geometry']
    rings = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    rings = [[[c[:2] for c in ring] for ring in poly] for poly in rings]
    xs = [c[0] for poly in rings for c in poly[0]]
    ys = [c[1] for poly in rings for c in poly[0]]
    polys.append((a['properties']['name'], (min(xs), min(ys), max(xs), max(ys)), rings,
                  sum(ring_area(p[0]) - sum(ring_area(h) for h in p[1:]) for p in rings)))


def in_area(x, y, rings):
    return any(in_ring(x, y, p[0]) and not any(in_ring(x, y, h) for h in p[1:]) for p in rings)


def system_of(lines):
    pts = [c for cs in lines for c in cs]
    if len(pts) > 200:
        pts = pts[:: len(pts) // 200 + 1]
    best = None
    for name, (x0, y0, x1, y1), rings, size in polys:
        near = [c for c in pts if x0 <= c[0] <= x1 and y0 <= c[1] <= y1]
        if len(near) < len(pts) / 2:
            continue
        if sum(in_area(c[0], c[1], rings) for c in near) >= len(pts) / 2 and (best is None or size < best[1]):
            best = (name, size)
    return best[0] if best else ''


# ---------- build trails ----------
trails, seg_out = [], []
name_count = collections.Counter(g for g, _ in components if isinstance(g, str) and g)
for n, (g, idx) in enumerate(sorted(components, key=lambda gm: -sum(segs[i]['properties']['km'] for i in gm[1]))):
    tid = f't{n + 1}'
    ps = [segs[i]['properties'] for i in idx]
    w = [p['km'] for p in ps]
    lines = chains([[c[:2] for c in segs[i]['geometry']['coordinates']] for i in idx])
    kind = weighted_mode(zip((p['kind'] for p in ps), w))
    imba = weighted_mode(zip((p.get('mtb:scale:imba', '') for p in ps), w))
    oz = [oz_by_way.get(segs[i]['id'], {}) for i in idx]
    oz_imba = weighted_mode(zip((o.get('oz_imba', '') for o in oz), w))
    oz_system = weighted_mode(zip((o.get('oz_name', '') for o in oz), w))
    oz_track = weighted_mode(zip((o.get('oz_track', '') if o.get('oz_track') in ('downhill only', 'uphill only') else '' for o in oz), w))
    name = g if isinstance(g, str) else ''
    props = {
        'id': tid, 'name': name or f'Unnamed {kind}', 'named': bool(name), 'name_from': ps[0]['_name_from'],
        'kind': kind, 'km': round(sum(w), 3), 'pieces': len(idx), 'branches': len(lines),
        'imba': imba, 'imba_rated_km': round(sum(x for p, x in zip(ps, w) if p.get('mtb:scale:imba')), 3),
        'surface': weighted_mode(zip((p.get('surface', '') for p in ps), w)),
        'system': system_of(lines) if polys else '',
        'osm_ways': [segs[i]['id'] for i in idx],
        'oz_imba': oz_imba, 'oz_system': oz_system, 'oz_one_way': oz_track,
        'stroke': '#9c36b5' if kind in PAVED else COLOUR.get(imba or oz_imba, COLOUR['']),
        'stroke-width': 2 if kind in PAVED else 3,
    }
    geom = {'type': 'LineString', 'coordinates': lines[0]} if len(lines) == 1 else {'type': 'MultiLineString', 'coordinates': lines}
    trails.append({'type': 'Feature', 'id': tid, 'properties': props, 'geometry': geom})
    for i in idx:
        s = segs[i]
        sp = {k: v for k, v in s['properties'].items() if not k.startswith('_')}
        seg_out.append({'type': 'Feature', 'id': s['id'], 'geometry': s['geometry'], 'properties': {**sp, 'trail': tid, 'trail_name': props['name']}})

json.dump({'type': 'FeatureCollection', 'features': trails}, open(os.path.join(GEO, 'trails_merged.geojson'), 'w', encoding='utf8'))
json.dump({'type': 'FeatureCollection', 'features': seg_out}, open(os.path.join(GEO, 'segments.geojson'), 'w', encoding='utf8'))

# ---------- report ----------
T = [t['properties'] for t in trails]
named = [t for t in T if t['named']]
print(f'\n{len(segs)} pieces joined into {len(T)} trails: {len(named)} named ({sum(t["km"] for t in named):.0f} km), '
      f'{len(T) - len(named)} unnamed ({sum(t["km"] for t in T if not t["named"]):.0f} km)')
print(f'Named by the way itself {sum(1 for t in named if t["name_from"] == "name")}, by a short route relation {sum(1 for t in named if t["name_from"] == "route")}')
print(f'Trails that are one unbroken line: {sum(1 for t in T if t["branches"] == 1)} of {len(T)}')

print('\nBy kind:')
by_kind = collections.defaultdict(list)
for t in T:
    by_kind[t['kind']].append(t)
for k, ts in sorted(by_kind.items(), key=lambda kv: -sum(t['km'] for t in kv[1])):
    print(f'  {k:<24} {len(ts):5} trails  {sum(t["km"] for t in ts):7.1f} km')

mtb = [t for t in named if t['kind'] == 'mtb']
print(f'\nNamed MTB trails: {len(mtb)}, {sum(t["km"] for t in mtb):.0f} km')
print(f'  difficulty from OpenStreetMap: {sum(1 for t in mtb if t["imba"])} trails;  '
      f'OZ only: {sum(1 for t in mtb if not t["imba"] and t["oz_imba"])};  none: {sum(1 for t in mtb if not t["imba"] and not t["oz_imba"])}')
print(f'  in a system from OpenStreetMap: {sum(1 for t in mtb if t["system"])};  OZ system only: {sum(1 for t in mtb if not t["system"] and t["oz_system"])}')

print('\nTrail systems (from OpenStreetMap parks and preserves):')
sysk = collections.defaultdict(list)
for t in T:
    if t['system']:
        sysk[t['system']].append(t)
for s, ts in sorted(sysk.items(), key=lambda kv: -sum(t['km'] for t in kv[1]))[:25]:
    diffs = collections.Counter(t['imba'] or t['oz_imba'] or '?' for t in ts if t['kind'] not in PAVED)
    print(f'  {s:<40} {len(ts):4} trails {sum(t["km"] for t in ts):6.1f} km   difficulty ' + ' '.join(f'{d}:{n}' for d, n in sorted(diffs.items())))

print('\nOZ systems, for comparison:')
ozs = collections.defaultdict(list)
for t in T:
    if t['oz_system']:
        ozs[t['oz_system']].append(t)
for s, ts in sorted(ozs.items(), key=lambda kv: -sum(t['km'] for t in kv[1]))[:15]:
    osm_names = collections.Counter(t['system'] or '(none)' for t in ts)
    print(f'  {s:<40} {len(ts):4} trails {sum(t["km"] for t in ts):6.1f} km   OSM system: ' + ', '.join(f'{n} ({c})' for n, c in osm_names.most_common(2)))

split = sorted(((n, c) for n, c in name_count.items() if c > 1), key=lambda x: -x[1])
print(f'\nNames on more than one trail (pieces that share a name but do not touch): {len(split)}')
for n, c in split[:15]:
    print(f'  {c:3}x  {n}')

print('\nLongest named trails:')
for t in sorted(named, key=lambda t: -t['km'])[:20]:
    print(f'  {t["km"]:5.1f} km  {t["name"]:<32} {t["kind"]:<18} imba {t["imba"] or "-"}  {t["system"] or t["oz_system"] or ""}')

print('\nWrote .geo/bentonville/trails_merged.geojson (coloured: grey 0, green 1, blue 2, black 3, red 4, orange unrated, purple paved)')
print('  and .geo/bentonville/segments.geojson')
