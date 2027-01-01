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
import collections, gzip, hashlib, json, math, os, re, sys, time
from levels import own_levels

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

# id, name, palette key, shown from the start
LAYERS = [
    ('mtb-easiest', 'MTB trails: easiest', 'easiest', True),
    ('mtb-easy', 'MTB trails: easy', 'easy', True),
    ('mtb-intermediate', 'MTB trails: intermediate', 'intermediate', True),
    ('mtb-difficult', 'MTB trails: difficult', 'difficult', True),
    ('mtb-extreme', 'MTB trails: extremely difficult', 'extreme', True),
    ('mtb-unrated', 'MTB trails: not yet rated', 'unrated', True),
    ('paved', 'Paved trails and greenways', 'paved', True),
    ('paths', 'Other paths and tracks', 'paths', False),
]
# places: id, name, panel group, shown from the start, colour, what one is called on its card
PLACE_LAYERS = [
    ('trailheads', 'Trailheads', 'Streets', True, '#e8d5a3', 'Trailhead'),
    ('bike-shops', 'Bike shops and rentals', 'Streets', True, '#6a9a4b', 'Bike shop'),
    ('bike-fix', 'Repair stations', 'Streets', True, '#c98a3a', 'Bike repair station'),
    ('water', 'Drinking water', 'Streets', True, '#4b8fb0', 'Drinking water'),
    ('restrooms', 'Restrooms', 'Streets', True, '#6c7a82', 'Restrooms'),
    ('coffee', 'Coffee', 'City life', True, '#a0704c', 'Coffee'),
    ('drinks', 'Breweries and bars', 'City life', True, '#c9a24a', 'Brewery or bar'),
    ('food', 'Food', 'City life', False, '#c4703f', 'Food'),
    ('stay', 'Places to stay', 'City life', False, '#8a7fa8', 'Place to stay'),
]
LABEL_MIN_KM = 3  # a trail system gets a name on the map when it has at least this much dirt trail
SYS = json.load(open(os.path.join(ROOT, 'cities', 'bentonville', 'systems.json'), encoding='utf8'))
LABEL_AS = SYS.get('labels', {})
LABEL_AT = SYS.get('label_at', {})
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


merged = load('trails_merged.geojson')
cf = os.path.join(GEO, 'trail_climb.json')
climb_of = json.load(open(cf, encoding='utf8')) if os.path.exists(cf) else {}  # trail id -> [climb, descent, high, low] from LiDAR
OURS = own_levels(merged)  # our own ratings win over OpenStreetMap's
for t in merged:
    t['properties']['imba'] = OURS.get(t['id'], t['properties'].get('imba', ''))
trail_imba = {t['id']: t['properties']['imba'] for t in merged}

# one-way trails: OpenStreetMap's tags, corrected by our own list (one_way.json)
ONE_WAY = json.load(open(os.path.join(ROOT, 'cities', 'bentonville', 'one_way.json'), encoding='utf8'))


def listed(which, name, system):
    """Is this trail in our own list? An entry is a name, or a name and a system."""
    return any(name == (e if isinstance(e, str) else e['name']) and (isinstance(e, str) or e.get('system') in (None, system, LABEL_AS.get(system, system)))
               for e in ONE_WAY.get(which, []))


def ridden(p, cs):
    """A piece's coordinates in the direction bikes ride it, or None when it goes both ways. The tag for bikes wins."""
    v = p.get('oneway:bicycle') or p.get('oneway')
    return cs if v in ('yes', 'true', '1') else cs[::-1] if v == '-1' else None


def join_ridden(pieces):
    """One-way pieces joined head to tail where exactly one runs into the next, so arrows space evenly along them."""
    key = lambda c: (round(c[0], 7), round(c[1], 7))
    into, out_of = {}, {}
    for i, cs in enumerate(pieces):
        out_of.setdefault(key(cs[0]), []).append(i)
        into.setdefault(key(cs[-1]), []).append(i)
    follows = {}
    for k, a in into.items():
        b = out_of.get(k, [])
        if len(a) == 1 and len(b) == 1 and a[0] != b[0]:
            follows[a[0]] = b[0]
    starts, done, out = set(range(len(pieces))) - set(follows.values()), set(), []
    for i in sorted(starts) + list(range(len(pieces))):   # the second pass picks up closed loops, which have no start
        if i in done:
            continue
        line = list(pieces[i]); done.add(i)
        while follows.get(i) is not None and follows[i] not in done:
            i = follows[i]; done.add(i); line += pieces[i][1:]
        out.append(line)
    return out


one_way = {}  # trail id -> its one-way pieces, each in the direction it is ridden
hints = {}    # trail name -> words that suggest one-way, on trails without the tag
HINT = re.compile(r'\b(one[- ]?way|(dh|down[- ]?hill|descent|descending)[- ]only|directional|down[- ]?hill|dh)\b', re.I)
lines = {lid: [] for lid, *_ in LAYERS}
km = {lid: 0.0 for lid, *_ in LAYERS}
sys_pts = {}  # system -> [(x, n, km)] midpoints of its dirt trail pieces, for its label
for s in load('segments.geojson'):
    p = s['properties']
    if any(k.startswith('oz') for k in p):
        raise SystemExit('segments.geojson holds OZ fields: it must be OpenStreetMap only')
    cs = s['geometry']['coordinates']
    if not any(inside(c[0], c[1]) for c in cs):
        continue
    kind = p.get('kind', '')
    way = ridden(p, cs)
    if way:
        one_way.setdefault(p.get('trail'), []).append(way)
    else:
        for k in ('name', 'description', 'note', 'mtb:description', 'mtb:type'):
            if HINT.search(p.get(k, '')):
                hints.setdefault(p.get('trail_name') or p.get('name') or s.get('id'), set()).add(f'{k}: {p[k]}')
    if kind in ('paved bike trail', 'paved path'):
        lid = 'paved'
    elif kind in ('mtb', 'natural surface'):
        lid = BY_IMBA.get(OURS.get(p.get('trail')) or p.get('mtb:scale:imba') or trail_imba.get(p.get('trail'), ''), 'mtb-unrated')
    else:
        lid = 'paths'
    pts = simplify([fwd(c[0], c[1]) for c in cs])
    if len(pts) >= 2:
        lines[lid].append([round(v, 1) for q in pts for v in q])
        km[lid] += p.get('km', 0)
        if lid.startswith('mtb') and p.get('trail_system'):
            m = pts[len(pts) // 2]
            sys_pts.setdefault(p['trail_system'], []).append((m[0], m[1], p.get('km', 0)))

# a name for each trail system with enough dirt trail: at the trail point nearest its weighted centre
labels = []
for name, ps in sys_pts.items():
    total = sum(w for _, _, w in ps)
    if total < LABEL_MIN_KM:
        continue
    cx, cn = sum(x * w for x, _, w in ps) / total, sum(n * w for _, n, w in ps) / total
    x, n, _ = min(ps, key=lambda q: (q[0] - cx) ** 2 + (q[1] - cn) ** 2)
    if isinstance(LABEL_AT.get(name), dict): x, n = fwd(LABEL_AT[name]['lon'], LABEL_AT[name]['lat'])  # a spot chosen by hand
    labels.append({'n': LABEL_AS.get(name, name), 'x': round(x, 1), 'north': round(n, 1), 'size': round(total, 1)})
labels.sort(key=lambda l: -l['size'])

os.makedirs(os.path.join(OUT, 'o'), exist_ok=True)
meta, h = [], hashlib.sha256()
for lid, name, key, on in LAYERS:
    if not lines[lid]:
        continue
    day, night = PAL['colors'][key]
    style = {'width': STYLE['width'], 'band': STYLE['band'], 'range': STYLE['range'], 'bandOpacity': PAL['casingOpacity'],
             'casing': PAL['casing'][0], 'nightCasing': PAL['casing'][1], 'night': night}
    body = gzip.compress(json.dumps({'lines': lines[lid], 'points': []}, separators=(',', ':')).encode(), 9, mtime=0)
    open(os.path.join(OUT, 'o', lid + '.json.gz'), 'wb').write(body)
    h.update(body)
    h.update(json.dumps([PAL_ID, STYLE['width'], STYLE['band'], STYLE['range']]).encode())
    meta.append({'id': lid, 'name': name, 'color': day, 'group': 'Nature', 'note': 'OpenStreetMap', 'style': style, 'on': on})
    print(f'  {lid:<17} {len(lines[lid]):5} lines {km[lid]:7.1f} km  {len(body) >> 10:4} kB')
h.update(json.dumps(labels).encode())

# places a rider looks for (OpenStreetMap only): a dot layer each, and one list for hover and click
pf = os.path.join(GEO, 'places.geojson')
raw = json.load(open(pf, encoding='utf8'))['features'] if os.path.exists(pf) else []
if not raw:
    print('places.geojson is missing or empty: run trails_inventory.py for trailheads, bike shops and coffee')
SPEC = {pid: (name, group, on, colour, called) for pid, name, group, on, colour, called in PLACE_LAYERS}
WHAT = {'drinking_water': 'Drinking water', 'toilets': 'Restrooms', 'water_point': 'Water', 'compressed_air': 'Air pump',
        'bicycle_rental': 'Bike rental', 'ice_cream': 'Ice cream', 'fast_food': 'Fast food', 'restaurant': 'Restaurant',
        'camp_site': 'Campsite', 'guest_house': 'Guest house', 'brewery': 'Brewery', 'distillery': 'Distillery', 'winery': 'Winery'}
places, kept = [], {}
for f in raw:
    t, (lon, lat) = f['properties'], f['geometry']['coordinates']
    k = t['kind']
    if k == 'water' and t.get('amenity') == 'toilets':
        k = 'restrooms'   # restrooms get their own pin and switch
    if k not in SPEC or not inside(lon, lat):
        continue
    x, n = fwd(lon, lat)
    nm = t.get('name') or t.get('brand') or ''
    # the same place mapped twice (a point and its building): keep one
    if nm and any(math.hypot(x - q['x'], n - q['north']) < 60 for q in kept.get((k, nm), [])):
        continue
    what = WHAT.get(t.get('amenity') or t.get('craft') or t.get('tourism') or '', SPEC[k][4])
    addr = ' '.join(v for v in (t.get('addr:housenumber'), t.get('addr:street')) if v)
    e = {'n': nm or what, 'named': bool(nm), 'k': what, 'layer': k, 'x': round(x, 1), 'north': round(n, 1), 'osm': t.get('osm', ''),
         '_addr': addr, '_hours': t.get('opening_hours', ''), '_cuisine': (t.get('cuisine') or '').replace('_', ' ').replace(';', ', ').capitalize(), '_src': 'osm'}
    e['_brand'] = t.get('brand', '')
    if k == 'bike-shops' and (t.get('amenity') == 'bicycle_rental' or t.get('service:bicycle:rental') == 'yes'):
        e['rent'] = True
        if t.get('amenity') != 'bicycle_rental':
            e['k'] = 'Bike shop, rentals'
    web = t.get('website') or t.get('contact:website')
    if web and web.startswith('http'): e['web'] = web
    places.append(e)
    kept.setdefault((k, nm), []).append(e)
# our own places list (places_local.json): fixes, additions and Ryan's ratings, applied over OpenStreetMap
LOCAL = os.path.join(ROOT, 'cities', 'bentonville', 'places_local.json')
RATE = ('pick', 'dress', 'serves', 'ride', 'coffee', 'local', 'hangout', 'singletrack', 'road', 'bike', 'during', 'after', 'patio', 'rack')
for L in (json.load(open(LOCAL, encoding='utf8')).get('places', []) if os.path.exists(LOCAL) else []):
    label = L.get('name') or L.get('match')
    if L.get('check'):
        print(f'  places_local: {label}: {L["check"]}')
    if 'match' in L:
        m = str(L['match']); hits = [e for e in places if e['osm'] == m or e['n'].lower() == m.lower()]
        if not hits:
            print(f'  places_local: "{m}" matches no place on the map (renamed or gone in OSM?)'); continue
    else:
        if L.get('kind') not in SPEC or 'lat' not in L or 'lon' not in L:
            print(f'  places_local: "{label}" needs kind ({", ".join(SPEC)}), lat and lon to be added'); continue
        if not inside(L['lon'], L['lat']):
            print(f'  places_local: "{label}" is outside the map'); continue
        x, n = fwd(L['lon'], L['lat'])
        hits = [{'n': L.get('name', ''), 'named': True, 'k': SPEC[L['kind']][4], 'layer': L['kind'], 'x': round(x, 1), 'north': round(n, 1), 'osm': '',
                 '_addr': '', '_hours': '', '_cuisine': '', '_src': 'ours'}]
        places.extend(hits)
    for e in hits:
        if L.get('retire'):
            places.remove(e); continue
        if L.get('name'): e['n'], e['named'] = L['name'], True
        if L.get('what'): e['k'] = L['what']
        if L.get('web'): e['web'] = L['web']
        if 'chain' in L: e['_chain'] = bool(L['chain'])
        e['_addr'] = L.get('addr', e['_addr']); e['_hours'] = L.get('hours', e['_hours']); e['_note'] = L.get('note', e.get('_note', ''))
        r = {k: L[k] for k in RATE if L.get(k) not in (None, '', [])}
        if r: e['rate'] = {**e.get('rate', {}), **r}
        if e['_src'] == 'osm': e['_src'] = 'osm+ours'
# chains: a place mapped with a brand, or fast food under one name in several spots. What a rider here vouches for is
# never one, nor are its other branches, so a local roaster with four shops stays local. "chain" in places_local.json has the last word
def plain(n):
    return re.sub(r'[^a-z0-9]+', '', n.lower())
eats = [e for e in places if e['layer'] in ('coffee', 'drinks', 'food') and e['named']]
branches = collections.Counter(plain(e['n']) for e in eats)
vouched = {plain(v) for e in eats if e.get('rate', {}).get('pick') in ('favorite', 'yes') or e.get('rate', {}).get('local') for v in (e['n'], e.get('_brand', '')) if v}
for e in eats:
    names = {plain(e['n']), plain(e.get('_brand', ''))} - {''}
    if e.get('_chain', (bool(e.get('_brand')) or (e['k'] == 'Fast food' and branches[plain(e['n'])] >= 3)) and not names & vouched):
        e['chain'] = True
print(f"  {sum(1 for e in eats if e.get('chain'))} of {len(eats)} places to eat and drink are chains, listed last")
SOURCE = {'osm': 'Map data © OpenStreetMap contributors.', 'ours': 'Added by Ride Bentonville.',
          'osm+ours': 'Map data © OpenStreetMap contributors, updated by Ride Bentonville.'}
def card_text(e):
    lines = [v for v in (e.get('_note'), e['_addr'], e['_hours'] and 'Hours: ' + e['_hours'], e['_cuisine']) if v]
    r = e.get('rate', {})
    # "no" (rule it out for riders) is kept for choosing stops and is not said on the card
    best = {'favorite': 'Rider favorite', 'yes': 'Good stop for riders'}.get(r.get('pick'))
    if best: lines.append(best)
    known = [w for k, w in (('ride', 'easy to ride to'), ('coffee', 'great coffee'), ('local', 'local spot'), ('hangout', 'riders hang out here'), ('singletrack', 'singletrack close by')) if r.get(k)]
    if known: lines.append('Known for: ' + ', '.join(known))
    if r.get('bike'): lines.append(f'Bike friendly: {int(r["bike"])} of 5')
    good = [w for k, w in (('during', 'mid-ride stop'), ('after', 'after a ride')) if r.get(k)]
    have = [w for k, w in (('patio', 'patio'), ('rack', 'bike rack')) if r.get(k)]
    if good: lines.append('Good for: ' + ', '.join(good))
    if have: lines.append('Has: ' + ', '.join(have))
    if r.get('serves'): lines.append('Serves: ' + ', '.join(r['serves']))
    wear = {'bike': 'Come as you are, bike clothes and all', 'clean': 'Change out of your bike clothes first', 'dressy': 'A place to dress up for'}.get(r.get('dress'))
    if wear: lines.append(wear)
    if r.get('road'): lines.append('By bike: a busy road to cross')
    lines.append(SOURCE[e['_src']])
    return '\n\n'.join(lines)
# riders' picks nobody has listed hours for: add "hours" to them in places_local.json, written as OpenStreetMap does ("Mo-Fr 07:00-17:00; Sa 08:00-15:00")
picks = [e for e in places if e.get('rate', {}).get('pick') in ('favorite', 'yes')]
unlisted = sorted(e['n'] for e in picks if not e['_hours'])
print(f'  hours are listed for {len(picks) - len(unlisted)} of {len(picks)} rated picks' + (': missing ' + ', '.join(unlisted) if unlisted else ''))
for e in places:
    e['text'] = card_text(e)
    # the same facts apart, for the card that sets them out by weight (web/src/ui/app.ts place())
    e['about'] = {k: v for k, v in (('note', e.get('_note')), ('addr', e['_addr']), ('hours', e['_hours']), ('food', e['_cuisine']), ('src', SOURCE[e['_src']])) if v}
    for k in [k for k in e if k.startswith('_')]: del e[k]
# the engine draws these as pins (web/src/live/places.ts), styled from trail_style.json -> places; the overlay layers
# only carry the switch in the Layers panel, with the pin's colour and shape for its legend
PS = STYLE.get('places', {})
for pid, (name, group, on, colour, _) in SPEC.items():
    n_here = sum(1 for e in places if e['layer'] == pid)
    if not n_here:
        continue
    kind = PS.get('kinds', {}).get(pid, {})
    colour = PS.get('sign', {}).get('board', colour) if kind.get('shape') == 'sign' else PS.get('groups', {}).get(kind.get('group', ''), {}).get('pin', colour)
    body = gzip.compress(json.dumps({'lines': [], 'points': []}, separators=(',', ':')).encode(), 9, mtime=0)
    open(os.path.join(OUT, 'o', pid + '.json.gz'), 'wb').write(body)
    meta.append({'id': pid, 'name': name, 'color': colour, 'group': group, 'note': 'OpenStreetMap', 'on': on, 'icon': 'sign' if kind.get('shape') == 'sign' else 'pin'})
    print(f'  {pid:<17} {n_here:5} places')
style = {k: v for k, v in PS.items() if not k.startswith('_')}
body = json.dumps({'v': 1, 'style': style, 'places': places}, separators=(',', ':')).encode()
h.update(body)
open(os.path.join(OUT, 'o', 'places.json.gz'), 'wb').write(gzip.compress(body, 9, mtime=0))

# every trail, whole, for clicking: its facts and its lines (OpenStreetMap only)
def layer_of(kind, imba):
    if kind in ('paved bike trail', 'paved path'):
        return 'paved'
    if kind in ('mtb', 'natural surface'):
        return BY_IMBA.get(imba, 'mtb-unrated')
    return 'paths'


pick, listed_names = [], set()
for t in merged:
    tp, g = t['properties'], t['geometry']
    parts = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates']
    if not any(inside(c[0], c[1]) for cs in parts for c in cs):
        continue
    ls = [[round(v, 1) for q in simplify([fwd(c[0], c[1]) for c in cs]) for v in q] for cs in parts]
    ls = [l for l in ls if len(l) >= 4]
    if not ls:
        continue
    name, system, paved = tp['name'], tp.get('system', ''), tp['kind'] in ('paved bike trail', 'paved path')
    down, never = listed('down', name, system), listed('not', name, system)
    if down or never:
        listed_names.add(name)
    # way: the lines bikes ride one way, in that direction; the map puts arrows on those that run downhill. Not on
    # pavement, where a one-way bike lane needs no arrows. A trail from our own list is sent as it lies, for the map to point downhill.
    ways = [] if never else parts if down else join_ridden(one_way.get(tp['id'], []))
    way = [[round(v, 1) for q in simplify([fwd(c[0], c[1]) for c in cs]) for v in q] for cs in ways] if down or not paved else []
    e = {'n': tp['name'], 'kind': tp['kind'], 'km': tp['km'], 'layer': layer_of(tp['kind'], tp.get('imba', '')), 'lines': ls}
    for k, v in (('sys', LABEL_AS.get(tp.get('system', ''), tp.get('system', ''))), ('imba', tp.get('imba', '')), ('surf', tp.get('surface', '')),
                 ('osm', (tp.get('osm_ways') or [None])[0]), ('oneway', 'yes' if ways else ''), ('way', [l for l in way if len(l) >= 4]), ('downhill', bool(down)),
                 ('up', (climb_of.get(tp['id']) or [None])[0]), ('down', (climb_of.get(tp['id']) or [None, None])[1])):
        if v or (k in ('up', 'down') and v == 0):
            e[k] = v
    pick.append(e)
body = json.dumps({'v': 1, 'trails': pick}, separators=(',', ':')).encode()
open(os.path.join(OUT, 'o', 'trails.json.gz'), 'wb').write(gzip.compress(body, 9, mtime=0))
print(f'clickable trails: {len(pick)}, {len(gzip.compress(body, 9)) >> 10} kB')
print(f'one-way trails: {sum(1 for e in pick if e.get("way"))} ({sum(1 for e in pick if e.get("downhill"))} from one_way.json)')
for w in ('down', 'not'):
    for e in ONE_WAY.get(w, []):
        n = e if isinstance(e, str) else e['name']
        if n not in listed_names:
            print(f'  one_way.json {w}: no trail named "{n}" (or not in that system)')
if hints:
    print('no one-way tag, but the words suggest it (check, then add to one_way.json or OpenStreetMap):')
    for n, why in sorted(hints.items()):
        print(f'  {n}: ' + '; '.join(sorted(why)))
json.dump({'v': h.hexdigest()[:10], 'built': time.strftime('%Y-%m-%d'), 'overlays': meta, 'labels': labels},
          open(os.path.join(OUT, 'o', 'meta.json'), 'w'), separators=(',', ':'))
print('trail system names: ' + ', '.join(f'{l["n"]} ({l["size"]:.0f} km)' for l in labels))
print(f'trail layers ({PAL["name"]} palette): {len(meta)} written to {os.path.relpath(os.path.join(OUT, "o"), ROOT)}')
