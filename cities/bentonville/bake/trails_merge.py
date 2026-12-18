"""Join OpenStreetMap's trail pieces into whole trails, and put each trail in its trail system.

Run from the repository root, after trails_inventory.py:
    .geo/venv-world/bin/python cities/bentonville/bake/trails_merge.py

A trail is the pieces that share a name and touch, or come within GAP_M of each other (road crossings and short links
are often separate pieces). Names are first made canonical with cities/bentonville/trail_names.json. A piece with no
name takes the name of the short route relation it belongs to, if any. Unnamed pieces join only end to end in a simple
chain, breaking at every junction. Same-name pieces still apart are separate trails, listed under "names on more than
one trail".

A trail's system, in order: its name listed in cities/bentonville/systems.json; the smallest named park or preserve in
OpenStreetMap holding most of it (trail_areas.geojson); a "within" rule in systems.json.
Difficulty is the most common mtb:scale:imba along the trail, weighted by length.

Everything here comes from OpenStreetMap and our own two lists, so it can go into the map with OpenStreetMap's
attribution. This script never reads the OZ download: OZ is for checking (oz_compare.py), and stays out of the map
until its use is agreed.

Writes, in .geo/bentonville/:
  trails_merged.geojson   one feature per trail, coloured by difficulty for geojson.io
  segments.geojson        every piece, with the id of its trail, for drawing
Plain Python: no libraries beyond the standard ones.
"""
import collections, json, math, os, re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
GEO = os.path.join(ROOT, '.geo', 'bentonville')
CITY_DIR = os.path.join(ROOT, 'cities', 'bentonville')
CITY = json.load(open(os.path.join(CITY_DIR, 'city.json'), encoding='utf8'))
LAT0, LON0 = CITY['center']['lat'], CITY['center']['lon']
KX, KY = 111320 * math.cos(math.radians(LAT0)), 111200
ROUTE_MAX_KM = 10   # a route relation longer than this is a long-distance route, not one trail's name
GAP_M = 40          # same-name pieces this close are one trail

COLOUR = {'0': '#868e96', '1': '#2f9e44', '2': '#1971c2', '3': '#212529', '4': '#c92a2a', '': '#f08c00'}
PAVED = {'paved bike trail', 'paved path'}


def config(name):
    f = os.path.join(CITY_DIR, name)
    return json.load(open(f, encoding='utf8')) if os.path.exists(f) else {}


NAMES = config('trail_names.json')
ALIAS = NAMES.get('aliases', {})
PATTERNS = [(re.compile(a), b) for a, b in NAMES.get('patterns', [])]
NAME_AT = NAMES.get('name_at', [])   # our own names for unnamed trails, by a point on them
RETIRE = {r['name']: r.get('system') for r in NAMES.get('retire', [])}   # trails gone on the ground but still in OpenStreetMap
SYSTEMS = config('systems.json').get('systems', [])
SYSTEM_OF_NAME = {n: sy['name'] for sy in SYSTEMS for n in sy.get('trails', [])}


def canon(n):
    n = ALIAS.get(n, n)
    for rx, to in PATTERNS:
        if rx.match(n):
            return to
    return n


def load(name, required=True):
    f = os.path.join(GEO, name)
    if not os.path.exists(f):
        if required:
            raise SystemExit(f'{name} is missing: run trails_inventory.py first')
        return []
    return json.load(open(f, encoding='utf8'))['features']


def key(c):
    return (round(c[0], 7), round(c[1], 7))


def xy(c):
    return ((c[0] - LON0) * KX, (c[1] - LAT0) * KY)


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
if not areas:
    print('trail_areas.geojson is missing: run trails_inventory.py again for trail systems from OpenStreetMap')

route_km = collections.Counter()
for s in segs:
    if s['properties'].get('system'):
        route_km[s['properties']['system']] += s['properties']['km']

for s in segs:
    p = s['properties']
    if p.get('name'):
        p['_name'], p['_name_from'] = canon(p['name']), 'name'
    elif p.get('system') and route_km[p['system']] <= ROUTE_MAX_KM:
        p['_name'], p['_name_from'] = canon(p['system']), 'route'
    else:
        p['_name'], p['_name_from'] = '', ''


# ---------- union-find ----------
class UF:
    def __init__(self):
        self.p = {}

    def add(self, x):
        self.p.setdefault(x, x)

    def find(self, x):
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.p[ra] = rb

    def groups(self, items):
        out = collections.defaultdict(list)
        for i in items:
            out[self.find(i)].append(i)
        return list(out.values())


# every vertex of every piece, and which pieces pass through it
through = collections.defaultdict(set)
for i, s in enumerate(segs):
    for c in s['geometry']['coordinates']:
        through[key(c)].add(i)


def ends(i):
    cs = segs[i]['geometry']['coordinates']
    return key(cs[0]), key(cs[-1])


groups = collections.defaultdict(list)
for i, s in enumerate(segs):
    p = s['properties']
    groups[p['_name'] if p['_name'] else ('', p['kind'])].append(i)

components = []
for g, idx in groups.items():
    uf, mine = UF(), set(idx)
    for i in idx:
        uf.add(i)
    if isinstance(g, str):
        # named: touching anywhere
        for i in idx:
            for c in segs[i]['geometry']['coordinates']:
                for j in through[key(c)] & mine:
                    uf.union(i, j)
        comps = uf.groups(idx)
        # then bridge small gaps between same-name pieces
        if len(comps) > 1:
            info = []
            for m in comps:
                pts = [xy(c) for i in m for c in segs[i]['geometry']['coordinates']]
                tips = [xy(segs[i]['geometry']['coordinates'][k]) for i in m for k in (0, -1)]
                xs, ys = [q[0] for q in pts], [q[1] for q in pts]
                info.append((tips, pts, (min(xs) - GAP_M, min(ys) - GAP_M, max(xs) + GAP_M, max(ys) + GAP_M)))
            cu = UF()
            for a in range(len(comps)):
                cu.add(a)
            for a in range(len(comps)):
                for b in range(a + 1, len(comps)):
                    ba, bb = info[a][2], info[b][2]
                    if ba[0] > bb[2] or bb[0] > ba[2] or ba[1] > bb[3] or bb[1] > ba[3]:
                        continue
                    if any(math.dist(t, q) <= GAP_M for t in info[a][0] for q in info[b][1]) or \
                       any(math.dist(t, q) <= GAP_M for t in info[b][0] for q in info[a][1]):
                        cu.union(a, b)
            comps = [[i for a in grp for i in comps[a]] for grp in cu.groups(range(len(comps)))]
    else:
        # unnamed: only end to end, where exactly these two pieces meet and nothing else passes
        for i in idx:
            for k in ends(i):
                t = through[k]
                if len(t) == 2 and t <= mine:
                    j = next(iter(t - {i}), None)
                    if j is not None and k in ends(j):
                        uf.union(i, j)
        comps = uf.groups(idx)
    components += [(g, m) for m in comps]


# ---------- join pieces end to end where exactly two meet ----------
def chains(lines):
    tip = collections.defaultdict(list)
    for n, cs in enumerate(lines):
        tip[key(cs[0])].append(n)
        tip[key(cs[-1])].append(n)
    used, out = set(), []

    def grow(cs, at_end):
        while True:
            k = key(cs[-1] if at_end else cs[0])
            nxt = [n for n in tip[k] if n not in used]
            if len(tip[k]) != 2 or len(nxt) != 1:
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
    return abs(sum(xy(a)[0] * xy(b)[1] - xy(b)[0] * xy(a)[1] for a, b in zip(r, r[1:] + r[:1]))) / 2


def in_ring(x, y, r):
    inside = False
    for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


parks, towns = [], {}
for a in areas:
    g = a['geometry']
    rings = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    rings = [[[c[:2] for c in ring] for ring in poly] for poly in rings]
    xs = [c[0] for poly in rings for c in poly[0]]
    ys = [c[1] for poly in rings for c in poly[0]]
    entry = (a['properties']['name'], (min(xs), min(ys), max(xs), max(ys)), rings,
             sum(ring_area(p[0]) - sum(ring_area(h) for h in p[1:]) for p in rings))
    if a['properties'].get('admin_level'):
        towns[entry[0]] = entry
    else:
        parks.append(entry)


def in_area(x, y, rings):
    return any(in_ring(x, y, p[0]) and not any(in_ring(x, y, h) for h in p[1:]) for p in rings)


def mostly_in(pts, entry):
    name, (x0, y0, x1, y1), rings, size = entry
    near = [c for c in pts if x0 <= c[0] <= x1 and y0 <= c[1] <= y1]
    return len(near) >= len(pts) / 2 and sum(in_area(c[0], c[1], rings) for c in near) >= len(pts) / 2


def system_of(name, kind, lines):
    """(system, where it came from)"""
    if name in SYSTEM_OF_NAME:
        return SYSTEM_OF_NAME[name], 'list'
    pts = [c for cs in lines for c in cs]
    if len(pts) > 200:
        pts = pts[:: len(pts) // 200 + 1]
    best = None
    for e in parks:
        if mostly_in(pts, e) and (best is None or e[3] < best[3]):
            best = e
    if best:
        return best[0], 'osm park'
    for sy in SYSTEMS:
        t = towns.get(sy.get('within', ''))
        if t and kind in sy.get('kinds', [kind]) and mostly_in(pts, t):
            return sy['name'], 'town rule'
    return '', ''


missing_towns = [sy['within'] for sy in SYSTEMS if sy.get('within') and sy['within'] not in towns]
if areas and missing_towns:
    print('systems.json names towns not found in trail_areas.geojson (run trails_inventory.py again): ' + ', '.join(missing_towns))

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
    name = g if isinstance(g, str) else ''
    system, system_from = system_of(name, kind, lines)
    props = {
        'id': tid, 'name': name or f'Unnamed {kind}', 'named': bool(name), 'name_from': ps[0]['_name_from'],
        'osm_names': sorted({p['name'] for p in ps if p.get('name')}),
        'kind': kind, 'km': round(sum(w), 3), 'pieces': len(idx), 'branches': len(lines),
        'imba': imba, 'imba_rated_km': round(sum(x for p, x in zip(ps, w) if p.get('mtb:scale:imba')), 3),
        'surface': weighted_mode(zip((p.get('surface', '') for p in ps), w)),
        'system': system, 'system_from': system_from,
        'osm_ways': [segs[i]['id'] for i in idx],
        'stroke': '#9c36b5' if kind in PAVED else COLOUR.get(imba, COLOUR['']),
        'stroke-width': 2 if kind in PAVED else 3,
    }
    geom = {'type': 'LineString', 'coordinates': lines[0]} if len(lines) == 1 else {'type': 'MultiLineString', 'coordinates': lines}
    trails.append({'type': 'Feature', 'id': tid, 'properties': props, 'geometry': geom})
    for i in idx:
        s = segs[i]
        sp = {k: v for k, v in s['properties'].items() if not k.startswith('_')}
        seg_out.append({'type': 'Feature', 'id': s['id'], 'geometry': s['geometry'],
                        'properties': {**sp, 'trail': tid, 'trail_name': props['name'], 'trail_system': system}})

# ---------- trails that are gone on the ground: dropped by name (and system, when given), with their pieces ----------
if RETIRE:
    gone = {t['id'] for t in trails if t['properties']['name'] in RETIRE and RETIRE[t['properties']['name']] in (None, t['properties']['system'])}
    for t in trails:
        if t['id'] in gone: print(f"retired {t['properties']['name']} ({t['properties']['system'] or 'no system'}, {t['properties']['km']:.2f} km)")
    for n in RETIRE:
        if not any(t['properties']['name'] == n for t in trails): print(f'trail_names.json retire: no trail named "{n}"')
    trails = [t for t in trails if t['id'] not in gone]; seg_out = [s for s in seg_out if s['properties']['trail'] not in gone]

# ---------- our names for unnamed trails, by place: the unnamed trail with the most length within reach of the point ----------
for at in NAME_AT:
    px, py, r = (at['lon'] - LON0) * KX, (at['lat'] - LAT0) * KY, at.get('within_m', 50)
    best, bd = None, 0.0
    for t in trails:
        if t['properties']['named'] or (at.get('kind') and t['properties']['kind'] != at['kind']):
            continue
        g = t['geometry']; ls = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates']
        inside = 0.0
        for l in ls:
            q = [((x - LON0) * KX, (y - LAT0) * KY) for x, y in l]
            inside += sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(q, q[1:])
                          if math.hypot(a[0] - px, a[1] - py) <= r and math.hypot(b[0] - px, b[1] - py) <= r)
        if inside > bd:
            best, bd = t, inside
    if not best:
        print(f"trail_names.json name_at: no unnamed trail within {at.get('within_m', 50)} m of {at['name']}"); continue
    p = best['properties']; p.update(name=at['name'], named=True, name_from='ours', **({'system': at['system'], 'system_from': 'ours'} if at.get('system') else {}))
    for sg in seg_out:
        if sg['properties']['trail'] == p['id']:
            sg['properties']['trail_name'] = p['name']; sg['properties']['trail_system'] = p['system']
    print(f"named {p['id']} ({p['km']:.2f} km, {p['kind']}) {p['name']}, {bd:.0f} m of it within {r} m of its point")

# the map-bound files hold OpenStreetMap data (and our own lists) only
assert not any(k.startswith('oz') for f in trails + seg_out for k in f['properties']), 'OZ data must not reach the map files'
json.dump({'type': 'FeatureCollection', 'features': trails}, open(os.path.join(GEO, 'trails_merged.geojson'), 'w', encoding='utf8'))
json.dump({'type': 'FeatureCollection', 'features': seg_out}, open(os.path.join(GEO, 'segments.geojson'), 'w', encoding='utf8'))

# ---------- report ----------
T = [t['properties'] for t in trails]
named = [t for t in T if t['named']]
print(f'\n{len(segs)} pieces joined into {len(T)} trails: {len(named)} named ({sum(t["km"] for t in named):.0f} km), '
      f'{len(T) - len(named)} unnamed ({sum(t["km"] for t in T if not t["named"]):.0f} km)')
print(f'Named by the way itself {sum(1 for t in named if t["name_from"] == "name")}, by a short route relation {sum(1 for t in named if t["name_from"] == "route")}; '
      f'{sum(1 for t in named if len(t["osm_names"]) > 1)} trails joined across names by trail_names.json')
print(f'Trails that are one unbroken line: {sum(1 for t in T if t["branches"] == 1)} of {len(T)}')
print(f'Longest unnamed connector: {max((t["km"] for t in T if not t["named"]), default=0):.1f} km')

print('\nBy kind:')
by_kind = collections.defaultdict(list)
for t in T:
    by_kind[t['kind']].append(t)
for k, ts in sorted(by_kind.items(), key=lambda kv: -sum(t['km'] for t in kv[1])):
    print(f'  {k:<24} {len(ts):5} trails  {sum(t["km"] for t in ts):7.1f} km')

mtb = [t for t in named if t['kind'] == 'mtb']
print(f'\nNamed MTB trails: {len(mtb)}, {sum(t["km"] for t in mtb):.0f} km')
print(f'  with a difficulty: {sum(1 for t in mtb if t["imba"])} trails ({sum(t["km"] for t in mtb if t["imba"]):.0f} km);  '
      f'unrated: {sum(1 for t in mtb if not t["imba"])} ({sum(t["km"] for t in mtb if not t["imba"]):.0f} km)')
print(f'  in a trail system: {sum(1 for t in mtb if t["system"])};  not in one: {sum(1 for t in mtb if not t["system"])}')

print('\nTrail systems:')
sysk = collections.defaultdict(list)
for t in T:
    if t['system']:
        sysk[t['system']].append(t)
for s, ts in sorted(sysk.items(), key=lambda kv: -sum(t['km'] for t in kv[1]))[:25]:
    diffs = collections.Counter(t['imba'] or '?' for t in ts if t['kind'] not in PAVED)
    src = '/'.join(sorted({t['system_from'] for t in ts}))
    print(f'  {s:<36} {len(ts):4} trails {sum(t["km"] for t in ts):6.1f} km  [{src}]  difficulty ' + ' '.join(f'{d}:{n}' for d, n in sorted(diffs.items())))

split = sorted(((n, c) for n, c in name_count.items() if c > 1), key=lambda x: -x[1])
print(f'\nNames on more than one trail (same name, more than {GAP_M} m apart): {len(split)}')
for n, c in split[:15]:
    print(f'  {c:3}x  {n}')

print('\nLongest named trails:')
for t in sorted(named, key=lambda t: -t['km'])[:20]:
    print(f'  {t["km"]:5.1f} km  {t["name"]:<32} {t["kind"]:<18} imba {t["imba"] or "-"}  {t["system"]}')

todo = [sy for sy in SYSTEMS if sy.get('todo')]
if todo:
    print('\nTo do (systems.json):')
    for sy in todo:
        print(f'  {sy["name"]}: {sy["todo"]}')

print('\nWrote .geo/bentonville/trails_merged.geojson (coloured: grey 0, green 1, blue 2, black 3, red 4, orange unrated, purple paved)')
print('  and .geo/bentonville/segments.geojson')
