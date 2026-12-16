"""Download the OZ Trails database for Bentonville and compare it with the OpenStreetMap trails.

Run from the repository root, after trails_inventory.py:
    .geo/venv-world/bin/python cities/bentonville/bake/oz_compare.py            # uses the copy already downloaded
    .geo/venv-world/bin/python cities/bentonville/bake/oz_compare.py --refresh  # downloads it again

Source: CAST (University of Arkansas), "Bentonville_OZ_Trails_view", a public ArcGIS service with no licence stated.
It is downloaded to .geo/bentonville/oz/ for comparison only: .geo/ is not committed and nothing here is baked or published.

Writes .geo/bentonville/compare.geojson, coloured for geojson.io:
  green  = on both         blue = OpenStreetMap only (inside the area OZ covers)
  red    = on OpenStreetMap, but OZ marks it terminated or closed
  orange = OZ only         grey = OpenStreetMap, outside the area OZ covers
"""
import collections, json, math, os, re, sys, time, urllib.parse, urllib.request
from shapely.geometry import LineString
from shapely.strtree import STRtree
from shapely import unary_union

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
CITY = json.load(open(os.path.join(ROOT, 'cities', 'bentonville', 'city.json'), encoding='utf8'))
GEO = os.path.join(ROOT, '.geo', 'bentonville')
OZ_DIR = os.path.join(GEO, 'oz')
BASE = 'https://services6.arcgis.com/VcV5jchX8PVtkcbc/ArcGIS/rest/services/Bentonville_OZ_Trails_VIEW_/FeatureServer'
LAYERS = {0: 'trailheads', 1: 'mile_markers', 2: 'construction', 3: 'amenities', 4: 'pois',
          5: 'greenway', 6: 'off_street', 7: 'on_street'}
TOL = 12      # metres: a sample point closer than this to a line on the other side counts as on it
STEP = 10     # metres between sample points
MATCH = 0.6   # share of a line's samples that must be on the other side for the line to be on both

LAT0, LON0 = CITY['center']['lat'], CITY['center']['lon']
KX, KY = 111320 * math.cos(math.radians(LAT0)), 111200


# ---------- download ----------
def fetch(i):
    feats, off = [], 0
    while True:
        q = urllib.parse.urlencode({'where': '1=1', 'outFields': '*', 'outSR': 4326, 'f': 'geojson',
                                    'resultOffset': off, 'resultRecordCount': 1000})
        req = urllib.request.Request(f'{BASE}/{i}/query?{q}', headers={'User-Agent': 'living-bentonville/0.1 (trail comparison)'})
        with urllib.request.urlopen(req, timeout=90) as r:
            j = json.load(r)
        if 'error' in j:
            sys.exit(f'layer {i} ({LAYERS[i]}): {j["error"]}')
        fs = j.get('features', [])
        feats += fs
        more = j.get('exceededTransferLimit') or (j.get('properties') or {}).get('exceededTransferLimit')
        if not fs or (len(fs) < 1000 and not more):
            return feats
        off += len(fs)


os.makedirs(OZ_DIR, exist_ok=True)
oz = {}
for i, name in LAYERS.items():
    f = os.path.join(OZ_DIR, name + '.geojson')
    if '--refresh' in sys.argv or not os.path.exists(f):
        print(f'downloading {name} ...', flush=True)
        json.dump({'type': 'FeatureCollection', 'features': fetch(i)}, open(f, 'w', encoding='utf8'))
    oz[name] = json.load(open(f, encoding='utf8'))['features']


# ---------- geometry helpers ----------
def local(coords):
    return [((c[0] - LON0) * KX, (c[1] - LAT0) * KY) for c in coords]


def parts(geom):
    if not geom:
        return []
    t = geom['type']
    cs = [geom['coordinates']] if t == 'LineString' else geom['coordinates'] if t == 'MultiLineString' else []
    return [c for c in cs if len(c) >= 2]


def samples(g):
    n = max(2, int(g.length / STEP) + 1)
    return [g.interpolate(k / (n - 1), normalized=True) for k in range(n)]


def match(g, geoms, tree):
    """Share of g's sample points near a line in `geoms`, and the line most of them are near."""
    pts, near, hits = samples(g), 0, collections.Counter()
    for p in pts:
        idx = tree.query(p, predicate='dwithin', distance=TOL)
        if len(idx):
            near += 1
            hits[int(min(idx, key=lambda k: geoms[k].distance(p)))] += 1
    return near / len(pts), (hits.most_common(1)[0][0] if hits else None)


def km(m):
    return m / 1000


def norm(s):
    s = re.sub(r'[^a-z0-9 ]', ' ', (s or '').lower())
    s = re.sub(r'\b(trail|trails|loop|the|mtb|connector)\b', ' ', s)
    return ' '.join(s.split())


# ---------- label cleaning: OZ spells the same value several ways ----------
def clean(v):
    v = ' '.join(str(v or '').strip().lower().split())
    v = {'concret': 'concrete', 'single track': 'single', 'double track': 'double', 'downhill': 'downhill only',
         'uphill': 'uphill only', 'dirt and rock': 'dirt'}.get(v, v)
    v = re.sub(r'^mountain bike primary( use)?$', 'mountain bike', v)
    v = re.sub(r'^(soft|hard) surface trails?$', r'\1', v)
    return v or '(blank)'


# OZ's rating and OpenStreetMap's mtb:scale:imba, as the first comparison showed they line up
IMBA = {'easiest': '0', 'easy': '1', 'more difficult': '2', 'very difficult': '3', 'extremely difficult': '4'}
DEAD = {'terminated', 'closed'}


# ---------- load both sides as local lines ----------
osm_feats = json.load(open(os.path.join(GEO, 'trails.geojson'), encoding='utf8'))['features']
osm = [(f, LineString(local(f['geometry']['coordinates']))) for f in osm_feats]

ozl = []  # (properties, local line, layer, lon/lat coords)
for layer in ('off_street', 'greenway'):
    for f in oz[layer]:
        for c in parts(f['geometry']):
            ozl.append((f['properties'] or {}, LineString(local(c)), layer, c))

print(f"\nOZ layers downloaded: " + ', '.join(f'{n} {len(v)}' for n, v in oz.items()))

# ---------- what the OZ trail layer holds ----------
print('\nOZ off-street trails, km by value (labels cleaned):')
for field in ('trltyptxt', 'trlrating', 'surftype', 'surfclass', 'num_track', 'projstatus', 'bikesallow', 'useaccess', 'maintowner'):
    c = collections.Counter()
    for p, g, layer, _ in ozl:
        if layer == 'off_street':
            c[clean(p.get(field))] += g.length
    print(f'  {field}: ' + ', '.join(f'{v} {km(m):.1f}' for v, m in c.most_common(10)))

print('\nOZ point layers: ' + ', '.join(f'{n} {len(oz[n])}' for n in ('trailheads', 'amenities', 'pois', 'mile_markers', 'construction')))

# ---------- compare ----------
live = [x for x in ozl if clean(x[0].get('projstatus')) not in DEAD]
dead = [x for x in ozl if clean(x[0].get('projstatus')) in DEAD]
live_g, dead_g = [x[1] for x in live], [x[1] for x in dead]
live_t, dead_t = STRtree(live_g), (STRtree(dead_g) if dead_g else None)
osm_geoms = [g for _, g in osm]
osm_tree = STRtree(osm_geoms)
area = unary_union([x[1].buffer(400) for x in ozl])  # where OZ has data at all

COLOUR = {'both': '#2b8a3e', 'osm only': '#1c7ed6', 'outside': '#adb5bd', 'closed in OZ': '#e03131'}
out, ids = [], collections.defaultdict(list)
osm_stat = collections.Counter()
by_kind = collections.defaultdict(collections.Counter)
diff = collections.Counter()           # (osm imba, oz rating) -> metres
fill = collections.Counter()           # OSM MTB with no imba that OZ rates
disagree = collections.Counter()       # (osm name, osm imba, oz rating) -> metres, a grade or more apart
names = collections.Counter()
name_pairs = collections.Counter()     # (osm name, oz names) -> metres, where they differ
closed_names = collections.Counter()
direction = collections.Counter()
for f, g in osm:
    p = f['properties']
    oz_p = {}
    if not area.intersects(g):
        st = 'outside'
    else:
        share, best = match(g, live_g, live_t)
        if share >= MATCH:
            st, oz_p = 'both', live[best][0]
        else:
            dshare, dbest = match(g, dead_g, dead_t) if dead_g else (0, None)
            if dshare >= MATCH:
                st, oz_p = 'closed in OZ', dead[dbest][0]
            else:
                st = 'osm only'
    osm_stat[st] += g.length
    by_kind[p['kind']][st] += g.length
    if st != 'outside':
        ids[st].append(f['id'])
    rating = clean(oz_p.get('trlrating')) if oz_p else ''
    oz_imba = IMBA.get(rating, '')
    imba = p.get('mtb:scale:imba', '')
    if st == 'both':
        diff[(imba or '(none)', rating)] += g.length
        if p['kind'] == 'mtb' and not imba and oz_imba:
            fill[rating] += g.length
        if imba and oz_imba and imba.isdigit() and abs(int(imba) - int(oz_imba)) >= 1:
            disagree[(p.get('name', '(no name)'), imba, rating)] += g.length
        oz_names = [oz_p.get('seg_name') or '', oz_p.get('prim_name') or '']
        if p.get('name') and any(oz_names):
            hit = next((k for k, n in zip(('seg_name', 'prim_name'), oz_names) if n and norm(n) == norm(p['name'])), None)
            names[hit or 'different'] += g.length
            if not hit:
                name_pairs[(p['name'], ' / '.join(n for n in oz_names if n))] += g.length
        d = clean(oz_p.get('num_track'))
        if d in ('downhill only', 'uphill only'):
            direction[d] += g.length
    if st == 'closed in OZ':
        closed_names[(p.get('name', '(no name)'), oz_p.get('seg_name') or oz_p.get('prim_name') or '', clean(oz_p.get('projstatus')))] += g.length
    out.append({'type': 'Feature', 'id': f['id'], 'geometry': f['geometry'],
                'properties': {'status': st, 'osm_way': f'https://www.openstreetmap.org/way/{f["id"]}',
                               'osm_name': p.get('name', ''), 'osm_kind': p['kind'], 'osm_imba': imba,
                               'osm_surface': p.get('surface', ''), 'oz_name': oz_p.get('prim_name', ''),
                               'oz_segment': oz_p.get('seg_name', ''), 'oz_rating': oz_p.get('trlrating', ''),
                               'oz_imba': oz_imba, 'oz_type': clean(oz_p.get('trltyptxt')) if oz_p else '',
                               'oz_track': clean(oz_p.get('num_track')) if oz_p else '',
                               'oz_status': oz_p.get('projstatus', ''),
                               'stroke': COLOUR[st], 'stroke-width': 1.5 if st == 'outside' else 4 if st == 'closed in OZ' else 3}})

oz_stat = collections.Counter()
oz_by = collections.defaultdict(collections.Counter)
for p, g, layer, c in live:
    share, _ = match(g, osm_geoms, osm_tree)
    st = 'both' if share >= MATCH else 'oz only'
    oz_stat[st] += g.length
    oz_by[clean(p.get('trltyptxt')) if p.get('trltyptxt') else layer][st] += g.length
    if st == 'oz only':
        ids['oz only'].append(p.get('GlobalID') or p.get('OBJECTID'))
        out.append({'type': 'Feature', 'geometry': {'type': 'LineString', 'coordinates': [x[:2] for x in c]},
                    'properties': {'status': 'oz only', 'oz_name': p.get('prim_name', ''), 'oz_segment': p.get('seg_name', ''),
                                   'oz_rating': p.get('trlrating', ''), 'oz_type': clean(p.get('trltyptxt')),
                                   'oz_status': p.get('projstatus', ''), 'stroke': '#e8590c', 'stroke-width': 4}})

# relate to the merged trails (OpenStreetMap) for a per-trail report; nothing here is written back to the map files
seg_f = os.path.join(GEO, 'segments.geojson')
trail_of = {}
if os.path.exists(seg_f):
    for sf in json.load(open(seg_f, encoding='utf8'))['features']:
        trail_of[sf['id']] = (sf['properties'].get('trail', ''), sf['properties'].get('trail_name', ''))
per_trail = collections.defaultdict(lambda: {'km': 0.0, 'both': 0.0, 'osm_imba': collections.Counter(), 'oz_imba': collections.Counter(),
                                             'oz_system': collections.Counter(), 'closed': 0.0, 'one_way': collections.Counter(),
                                             'kind': collections.Counter()})
for o in out:
    if 'id' not in o or o['id'] not in trail_of:
        continue
    pr, t = o['properties'], trail_of[o['id']]
    pr['trail'], pr['trail_name'] = t
    L = sum(math.hypot((b[0] - a[0]) * KX, (b[1] - a[1]) * KY) for a, b in zip(o['geometry']['coordinates'], o['geometry']['coordinates'][1:]))
    r = per_trail[t]
    r['km'] += L / 1000
    r['kind'][pr.get('osm_kind', '')] += L
    if pr['status'] == 'both':
        r['both'] += L / 1000
        if pr['osm_imba']: r['osm_imba'][pr['osm_imba']] += L
        if pr['oz_imba']: r['oz_imba'][pr['oz_imba']] += L
        if pr['oz_name']: r['oz_system'][pr['oz_name']] += L
        if pr['oz_track'] in ('downhill only', 'uphill only'): r['one_way'][pr['oz_track']] += L
    if pr['status'] == 'closed in OZ':
        r['closed'] += L / 1000

json.dump({'type': 'FeatureCollection', 'features': out}, open(os.path.join(GEO, 'compare.geojson'), 'w', encoding='utf8'))


def row(c, keys):
    return '  '.join(f'{k} {km(c[k]):6.1f}' for k in keys)


ST = ('both', 'closed in OZ', 'osm only', 'outside')
print('\n=== Comparison (km) ===')
print('OpenStreetMap trails:     ' + row(osm_stat, ST))
for k, c in sorted(by_kind.items(), key=lambda kv: -sum(kv[1].values())):
    print(f'  {k:<23}' + row(c, ST))
print('OZ trails (live only):    ' + row(oz_stat, ('both', 'oz only')))
for k, c in sorted(oz_by.items(), key=lambda kv: -sum(kv[1].values())):
    print(f'  {k:<23}' + row(c, ('both', 'oz only')))

print('\nOpenStreetMap trails that OZ marks terminated or closed (check these first):')
for (n, ozn, s), m in closed_names.most_common(20):
    print(f'  {km(m):5.2f} km  {n}  (OZ: {ozn or "?"}, {s})')

print('\nDifficulty on lines both have (OSM mtb:scale:imba vs OZ rating), km:')
ratings = sorted({r for _, r in diff}, key=lambda r: IMBA.get(r, '9'))
print('  imba \\ OZ ' + ''.join(f'{r[:15]:>17}' for r in ratings))
for i in sorted({i for i, _ in diff}):
    print(f'  {i:<10}' + ''.join(f'{km(diff[(i, r)]):17.1f}' for r in ratings))
print('OSM MTB trail with no difficulty that OZ rates: ' + ', '.join(f'{r} {km(m):.1f}' for r, m in fill.most_common())
      + f'  (total {km(sum(fill.values())):.1f} km)')
print('Where they disagree by a grade or more:')
for (n, i, r), m in disagree.most_common(12):
    print(f'  {km(m):5.2f} km  {n}: OSM {i}, OZ {r} ({IMBA.get(r, "?")})')

if names:
    t = sum(names.values())
    print(f'\nNames on lines both have: {100 * names["seg_name"] / t:.0f}% match OZ segment name, '
          f'{100 * names["prim_name"] / t:.0f}% match OZ primary name, {100 * names["different"] / t:.0f}% neither')
    print('Biggest differences (OSM name  ->  OZ segment / primary):')
    for (a, b), m in name_pairs.most_common(15):
        print(f'  {km(m):5.2f} km  {a}  ->  {b}')
if direction:
    print('\nOne-way in OZ, on OSM lines: ' + ', '.join(f'{d} {km(m):.1f} km' for d, m in direction.items()))

if per_trail:
    top = lambda c: c.most_common(1)[0][0] if c else ''
    rows = [(t, r) for t, r in per_trail.items() if r['both'] >= 0.1]
    print(f'\n=== Per trail (merged OpenStreetMap trails that OZ also has: {len(rows)}) ===')
    rated = [(t, r) for t, r in rows if top(r['kind']) == 'mtb' and top(r['oz_imba']) and top(r['osm_imba']) != top(r['oz_imba'])]
    print(f'MTB trails where OZ\'s difficulty differs from OpenStreetMap\'s, or OpenStreetMap has none: {len(rated)}')
    for (tid, name), r in sorted(rated, key=lambda x: -x[1]['both'])[:25]:
        print(f'  {r["km"]:5.2f} km  {name:<32} OSM {top(r["osm_imba"]) or "-"}  OZ {top(r["oz_imba"])}')
    ow = [(t, r) for t, r in rows if r['one_way']]
    if ow:
        print(f'Trails OZ marks one-way: {len(ow)}')
        for (tid, name), r in sorted(ow, key=lambda x: -x[1]['both']):
            print(f'  {name:<32} {top(r["one_way"])}')
    cl = [(t, r) for t, r in per_trail.items() if r['closed'] >= 0.05]
    if cl:
        print(f'Trails with pieces OZ marks closed: {len(cl)}')
        for (tid, name), r in sorted(cl, key=lambda x: -x[1]['closed']):
            print(f'  {r["closed"]:5.2f} km of {r["km"]:.2f}  {name}')
    print('OZ system for each OZ-covered trail is in compare.geojson (trail, trail_name, oz_name).')
else:
    print('\n(run trails_merge.py first for the per-trail report)')

# ---------- what changed since the last run ----------
rep = os.path.join(GEO, 'reports')
os.makedirs(rep, exist_ok=True)
now = {'date': time.strftime('%Y-%m-%d %H:%M'), 'osm_km': {k: round(km(v), 2) for k, v in osm_stat.items()},
       'oz_km': {k: round(km(v), 2) for k, v in oz_stat.items()}, 'fill_km': round(km(sum(fill.values())), 2),
       'ids': {k: sorted(map(str, v)) for k, v in ids.items()}}
last_f = os.path.join(rep, 'latest.json')
if os.path.exists(last_f):
    last = json.load(open(last_f, encoding='utf8'))
    print(f"\n=== Since the last run ({last['date']}) ===")
    for side in ('osm_km', 'oz_km'):
        for k in sorted(set(now[side]) | set(last[side])):
            d = now[side].get(k, 0) - last[side].get(k, 0)
            if abs(d) >= 0.05:
                print(f'  {side[:-3]} {k}: {d:+.2f} km')
    for k in ('closed in OZ', 'osm only', 'oz only'):
        new = sorted(set(now['ids'].get(k, [])) - set(last['ids'].get(k, [])))
        gone = len(set(last['ids'].get(k, [])) - set(now['ids'].get(k, [])))
        if new or gone:
            print(f'  {k}: {len(new)} new, {gone} no longer' + (f'  (new: {", ".join(new[:8])}{" ..." if len(new) > 8 else ""})' if new else ''))
    if all(abs(now[s].get(k, 0) - last[s].get(k, 0)) < 0.05 for s in ('osm_km', 'oz_km') for k in set(now[s]) | set(last[s])):
        print('  no change in totals')
json.dump(now, open(last_f, 'w', encoding='utf8'))
json.dump(now, open(os.path.join(rep, time.strftime('%Y-%m-%d') + '.json'), 'w', encoding='utf8'))

print('\nWrote .geo/bentonville/compare.geojson  (green both, red closed in OZ, blue OSM only, orange OZ only, grey outside)')
