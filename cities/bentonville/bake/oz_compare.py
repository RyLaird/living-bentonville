"""Download the OZ Trails database for Bentonville and compare it with the OpenStreetMap trails.

Run from the repository root, after trails_inventory.py:
    .geo/venv-world/bin/python cities/bentonville/bake/oz_compare.py            # uses the copy already downloaded
    .geo/venv-world/bin/python cities/bentonville/bake/oz_compare.py --refresh  # downloads it again

Source: CAST (University of Arkansas), "Bentonville_OZ_Trails_view", a public ArcGIS service with no licence stated.
It is downloaded to .geo/bentonville/oz/ for comparison only: .geo/ is not committed and nothing here is baked or published.

Writes .geo/bentonville/compare.geojson, coloured for geojson.io:
  green  = on both         blue = OpenStreetMap only (inside the area OZ covers)
  orange = OZ only         grey = OpenStreetMap, outside the area OZ covers
"""
import collections, json, math, os, re, sys, urllib.parse, urllib.request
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


# ---------- load both sides as local lines ----------
osm_feats = json.load(open(os.path.join(GEO, 'trails.geojson'), encoding='utf8'))['features']
osm = [(f, LineString(local(f['geometry']['coordinates']))) for f in osm_feats]

ozl = []  # (feature, local line, layer)
for layer in ('off_street', 'greenway'):
    for f in oz[layer]:
        for c in parts(f['geometry']):
            ozl.append((f, LineString(local(c)), layer, c))

print(f"\nOZ layers downloaded: " + ', '.join(f'{n} {len(v)}' for n, v in oz.items()))

# ---------- what the OZ trail layer holds ----------
print('\nOZ off-street trails, km by value:')
for field in ('trltyptxt', 'trlrating', 'surftype', 'surfclass', 'num_track', 'projstatus', 'bikesallow', 'useaccess', 'maintowner'):
    c = collections.Counter()
    for f, g, layer, _ in ozl:
        if layer == 'off_street':
            c[(f['properties'] or {}).get(field) or '(blank)'] += g.length
    print(f'  {field}: ' + ', '.join(f'{v} {km(m):.1f}' for v, m in c.most_common(10)))

print('\nOZ point layers:')
for name in ('trailheads', 'amenities', 'pois', 'mile_markers', 'construction'):
    fs = oz[name]
    print(f'  {name}: {len(fs)}')
    if not fs:
        continue
    keys = sorted({k for f in fs for k in (f['properties'] or {})})
    for k in keys:
        vals = collections.Counter(str((f['properties'] or {}).get(k)) for f in fs)
        if 2 <= len(vals) <= 25 and not re.search(r'(?i)objectid|globalid|date|user|editor|creator', k):
            print(f'    {k}: ' + ', '.join(f'{v} ({n})' for v, n in vals.most_common(8)))
    print(f'    fields: {", ".join(keys)}')

# ---------- compare ----------
oz_geoms = [g for _, g, _, _ in ozl]
oz_tree = STRtree(oz_geoms)
osm_geoms = [g for _, g in osm]
osm_tree = STRtree(osm_geoms)
area = unary_union([g.buffer(400) for g in oz_geoms])  # where OZ has data at all

out = []
osm_stat = collections.Counter()
by_kind = collections.defaultdict(collections.Counter)
diff = collections.Counter()          # (osm imba, oz rating) -> metres, on lines on both
fill = collections.Counter()          # OSM MTB with no imba that OZ can rate -> metres by rating
names = collections.Counter()
for f, g in osm:
    p = f['properties']
    if not area.intersects(g):
        st = 'outside'
        oz_p = {}
    else:
        share, best = match(g, oz_geoms, oz_tree)
        st = 'both' if share >= MATCH else 'osm only'
        oz_p = (ozl[best][0]['properties'] or {}) if (best is not None and st == 'both') else {}
    osm_stat[st] += g.length
    by_kind[p['kind']][st] += g.length
    if st == 'both':
        rating = oz_p.get('trlrating') or '(none)'
        imba = p.get('mtb:scale:imba', '(none)')
        diff[(imba, rating)] += g.length
        if p['kind'] == 'mtb' and imba == '(none)' and rating != '(none)':
            fill[rating] += g.length
        if p.get('name') and oz_p.get('prim_name'):
            names['same' if norm(p['name']) == norm(oz_p['prim_name']) else 'different'] += g.length
    colour = {'both': '#2b8a3e', 'osm only': '#1c7ed6', 'outside': '#adb5bd'}[st]
    out.append({'type': 'Feature', 'geometry': f['geometry'],
                'properties': {'status': st, 'osm_name': p.get('name', ''), 'osm_kind': p['kind'],
                               'osm_imba': p.get('mtb:scale:imba', ''), 'osm_surface': p.get('surface', ''),
                               'oz_name': oz_p.get('prim_name', ''), 'oz_rating': oz_p.get('trlrating', ''),
                               'oz_type': oz_p.get('trltyptxt', ''), 'oz_status': oz_p.get('projstatus', ''),
                               'stroke': colour, 'stroke-width': 3 if st != 'outside' else 1.5}})

oz_stat = collections.Counter()
oz_by = collections.defaultdict(collections.Counter)
for f, g, layer, c in ozl:
    share, _ = match(g, osm_geoms, osm_tree)
    st = 'both' if share >= MATCH else 'oz only'
    oz_stat[st] += g.length
    pr = f['properties'] or {}
    oz_by[f"{pr.get('trltyptxt') or layer} / {pr.get('projstatus') or '?'}"][st] += g.length
    if st == 'oz only':
        out.append({'type': 'Feature', 'geometry': {'type': 'LineString', 'coordinates': [x[:2] for x in c]},
                    'properties': {'status': 'oz only', 'oz_name': pr.get('prim_name', ''), 'oz_rating': pr.get('trlrating', ''),
                                   'oz_type': pr.get('trltyptxt', ''), 'oz_status': pr.get('projstatus', ''),
                                   'stroke': '#e8590c', 'stroke-width': 4}})

json.dump({'type': 'FeatureCollection', 'features': out}, open(os.path.join(GEO, 'compare.geojson'), 'w', encoding='utf8'))


def row(c, keys):
    return '  '.join(f'{k} {km(c[k]):6.1f}' for k in keys)


print('\n=== Comparison (km) ===')
print('OpenStreetMap trails: ' + row(osm_stat, ('both', 'osm only', 'outside')))
for k, c in sorted(by_kind.items(), key=lambda kv: -sum(kv[1].values())):
    print(f'  {k:<24}' + row(c, ('both', 'osm only', 'outside')))
print('OZ trails:            ' + row(oz_stat, ('both', 'oz only')))
for k, c in sorted(oz_by.items(), key=lambda kv: -sum(kv[1].values()))[:15]:
    print(f'  {k:<40}' + row(c, ('both', 'oz only')))

print('\nDifficulty on lines both have (OSM mtb:scale:imba vs OZ trlrating), km:')
ratings = sorted({r for _, r in diff})
print('  imba \\ OZ   ' + ''.join(f'{r[:14]:>16}' for r in ratings))
for imba in sorted({i for i, _ in diff}):
    print(f'  {imba:<12}' + ''.join(f'{km(diff[(imba, r)]):16.1f}' for r in ratings))
print('\nOSM MTB trail with no difficulty that OZ could rate: ' + ', '.join(f'{r} {km(m):.1f} km' for r, m in fill.most_common())
      + f'  (total {km(sum(fill.values())):.1f} km)')
if names:
    t = sum(names.values())
    print(f'Names on lines both have: {100 * names["same"] / t:.0f}% agree, {100 * names["different"] / t:.0f}% differ')
print('\nWrote .geo/bentonville/compare.geojson  (green both, blue OSM only, orange OZ only, grey outside OZ area)')
