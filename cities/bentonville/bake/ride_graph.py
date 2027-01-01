"""The network Design my ride finds its way on: trails, the Greenway, paths and streets, joined where they meet.

    .geo/venv-world/bin/python cities/bentonville/bake/ride_graph.py web/public/city

Run after trails_inventory.py and trails_merge.py (npm run bake does). Reads the OpenStreetMap extract and
segments.geojson (trail names, systems, difficulty; trails retired in trail_names.json are left out here too) and writes
<OUT>/o/ride.json.gz in the form web/src/live/router.ts reads. OpenStreetMap only: OZ is never read.

What may be ridden: trails and paths unless bikes are barred or the way is private; footways and bridleways only when
tagged for bikes; streets up to secondary roads, the busier ones at a cost the router adds. Sidewalks, driveways, parking
aisles, primary roads and highways are left out. One-way tags are kept, for bikes, corrected by our own list (one_way.json):
a trail in `not` goes both ways, one in `down` is ridden toward the lower end of each of its ways.

Climb is from the 2 m LiDAR when it has been downloaded (trail_climb.py's figures), else from the bake's 10 m ground.
"""
import collections, gzip, json, math, os, sys
os.environ.setdefault('CITY', 'bentonville')
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path[:0] = [HERE, os.path.join(ROOT, 'tools', 'bake')]
import numpy as np, osmium
from geo import CITY, GX0, TILE, TY1, fwd, inv
import trail_climb as tc
from levels import own_levels

GEO = os.path.join(ROOT, '.geo', 'bentonville')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'web', 'public', 'city')
B = CITY['bounds']
TOL = 1.5      # metres: points this close to the line through their neighbours are dropped
JOIN_M = 20    # a trail that stops this close to another way, without touching it, is joined to it
TRAIL = {'path', 'cycleway', 'footway', 'track', 'bridleway'}
ROAD = {'residential': 3, 'living_street': 3, 'unclassified': 3, 'service': 3, 'road': 3, 'tertiary': 4, 'tertiary_link': 4, 'secondary': 5, 'secondary_link': 5}
YES = {'yes', 'designated', 'permissive', 'official'}
NO = {'no', 'private', 'dismount', 'use_sidepath'}
DIRT = {'mtb', 'natural surface'}
PAVED = {'paved bike trail', 'paved path'}

load = lambda n: json.load(open(os.path.join(GEO, n), encoding='utf8'))['features']
SEG = {s['id']: s['properties'] for s in load('segments.geojson')}
RETIRED = {s['id'] for s in load('trails.geojson')} - set(SEG)
MERGED = load('trails_merged.geojson')
OURS = own_levels(MERGED)  # our own ratings win over OpenStreetMap's
IMBA = {t['id']: t['properties'].get('imba', '') for t in MERGED}
LABEL_AS = json.load(open(os.path.join(ROOT, 'cities', 'bentonville', 'systems.json'), encoding='utf8')).get('labels', {})
ONE_WAY = json.load(open(os.path.join(ROOT, 'cities', 'bentonville', 'one_way.json'), encoding='utf8'))


def listed(which, name, system):
    """Is this trail in our own list? As trail_layers.py reads it: an entry is a name, or a name and a system."""
    return bool(name) and any(name == (e if isinstance(e, str) else e['name']) and (isinstance(e, str) or e.get('system') in (None, system, LABEL_AS.get(system, system)))
                              for e in ONE_WAY.get(which, []))


def kind_of(wid, t):
    """(kind as router.ts numbers them, difficulty) or None when bikes do not go there."""
    hw, bike = t.get('highway'), t.get('bicycle', '')
    if wid in RETIRED or t.get('area') == 'yes' or bike in NO or (t.get('access') in ('no', 'private') and bike not in YES):
        return None
    if hw in ROAD:
        if hw == 'service' and t.get('service') in ('driveway', 'parking_aisle', 'drive-through', 'emergency_access'):
            return None
        return ROAD[hw], -1
    if hw not in TRAIL:
        return None
    crossing = 'crossing' in (t.get('footway'), t.get('cycleway'), t.get('path'))
    if crossing:
        return 1, -1
    s = SEG.get(wid, {})
    mtb = t.get('mtb:scale') or t.get('mtb:scale:imba') or t.get('mtb') in ('yes', 'designated')
    if bike not in YES and not mtb and (hw in ('footway', 'bridleway') or t.get('footway') == 'sidewalk' or t.get('foot') == 'designated'):
        return None
    if s.get('kind') in DIRT:
        # a dirt path with no word on bikes may be a hiking trail: usable, but not what a ride is made of
        if not mtb and bike not in YES:
            return 2, -1
        i = OURS.get(s.get('trail')) or t.get('mtb:scale:imba') or IMBA.get(s.get('trail'), '')
        return 0, int(i) if i in ('0', '1', '2', '3', '4') else -1
    if s.get('kind') in PAVED or hw == 'cycleway':
        return 1, -1
    return 2, -1


def one_way(t):
    """1 along the way, -1 against it, 0 both: for bikes."""
    b = t.get('oneway:bicycle')
    if b in ('yes', 'true', '1', '-1'):
        return -1 if b == '-1' else 1
    if b == 'no' or any(t.get(k, '').startswith('opposite') for k in ('cycleway', 'cycleway:left', 'cycleway:right')):
        return 0
    o = t.get('oneway', '')
    return -1 if o == '-1' else 1 if o in ('yes', '1', 'true') or t.get('junction') in ('roundabout', 'circular') else 0


# ---------- the ways ----------
ways, used, where = [], collections.Counter(), {}
for o in osmium.FileProcessor(os.path.join(GEO, 'osm', 'region.osm.pbf')).with_locations():
    if not o.is_way() or 'highway' not in o.tags:
        continue
    t = dict(o.tags); k = kind_of(o.id, t)
    if not k:
        continue
    run = []   # the parts inside the map
    def keep():
        if len(run) > 1:
            ways.append((o.id, t, k, list(run)))
            for r in run: used[r] += 1
            used[run[0]] += 1; used[run[-1]] += 1
        run.clear()
    for n in o.nodes:
        if n.location.valid() and B['south'] <= n.lat <= B['north'] and B['west'] <= n.lon <= B['east']:
            where[n.ref] = (n.lon, n.lat)
            if not run or run[-1] != n.ref: run.append(n.ref)
        else:
            keep()
    keep()
if not ways:
    raise SystemExit('ride_graph: no ways found inside the bounds')

# ---------- cut where they meet ----------
names, systems = {'': 0}, {'': 0}
idx = lambda d, s: d.setdefault(s, len(d))
edges = []   # [node, node, kind, imba, one way, name, system, [refs], the way when it is ridden downhill only]
for wid, t, (kind, imba), refs in ways:
    s = SEG.get(wid, {}); nm = s.get('trail_name') or t.get('name', '')
    if nm.startswith('Unnamed '): nm = ''
    sy = s.get('trail_system', ''); d = one_way(t)
    if listed('not', nm, sy): d = 0
    fall = listed('down', nm, sy)   # which way is down is known once the heights are
    if d < 0: refs = refs[::-1]
    a = 0
    for i in range(1, len(refs)):
        # a loop back to its own beginning is cut once more, so no edge starts and ends at one junction
        if i == len(refs) - 1 or used[refs[i]] > 1 or (refs[i + 1] == refs[a] and i + 1 - a > 1):
            if refs[i] != refs[a]:
                edges.append([refs[a], refs[i], kind, imba, 1 if d else 0, idx(names, nm), idx(systems, LABEL_AS.get(sy, sy)), refs[a:i + 1], wid if fall else None])
            a = i

# ---------- join trails that stop just short, then keep the one connected network ----------
xy = {r: tuple(float(v) for v in fwd(*where[r])) for e in edges for r in e[7]}
parent = {}
def find(x):
    parent.setdefault(x, x)
    while parent[x] != x: parent[x] = parent[parent[x]]; x = parent[x]
    return x
deg = collections.Counter()
for e in edges:
    parent[find(e[0])] = find(e[1]); deg[e[0]] += 1; deg[e[1]] += 1
grid = collections.defaultdict(list)
for r in deg: grid[(int(xy[r][0] // JOIN_M), int(xy[r][1] // JOIN_M))].append(r)
joined = 0
for r in [r for r, n in deg.items() if n == 1]:
    cx, cy = int(xy[r][0] // JOIN_M), int(xy[r][1] // JOIN_M)
    near = [q for i in (-1, 0, 1) for j in (-1, 0, 1) for q in grid.get((cx + i, cy + j), []) if find(q) != find(r) and math.dist(xy[q], xy[r]) <= JOIN_M]
    if near:
        q = min(near, key=lambda q: math.dist(xy[q], xy[r])); parent[find(r)] = find(q); edges.append([r, q, 2, -1, 0, 0, 0, [r, q], None]); joined += 1
km = lambda e: sum(math.dist(xy[p], xy[q]) for p, q in zip(e[7], e[7][1:]))
size = collections.Counter()
for e in edges: size[find(e[0])] += km(e)
main = size.most_common(1)[0][0]
lost = [e for e in edges if find(e[0]) != main]; edges = [e for e in edges if find(e[0]) == main]

# ---------- climb, edge by edge ----------
lon, lat, cut = [], [], [0]
for e in edges:
    d = tc.densify([where[r] for r in e[7]]); lon += [p[0] for p in d]; lat += [p[1] for p in d]; cut.append(len(lon))
lidar = os.path.exists(os.path.join(tc.DL, 'manifest.json')) and os.environ.get('WORLD') != '1'
z = tc.heights(lon, lat) if lidar else np.full(len(lon), np.nan)
bad = np.isnan(z); ras = os.path.join(GEO, 'ras', 'dtm10f.npy')
if bad.any() and os.path.exists(ras):
    from scipy import ndimage
    x, n = fwd(np.array(lon)[bad], np.array(lat)[bad])
    z[bad] = ndimage.map_coordinates(np.load(ras), [((TY1 + 1) * TILE - n) / 10 - .5, (x - GX0) / 10 - .5], order=1, mode='nearest')
if np.isnan(z).any():
    raise SystemExit('ride_graph: no ground heights yet; run npm run bake first')


# trails we know are downhill only: each way is pointed at its lower end
drop = collections.Counter()
for i, e in enumerate(edges):
    if e[8]: drop[e[8]] += z[cut[i]] - z[cut[i + 1] - 1]
z = [z[cut[i]:cut[i + 1]] for i in range(len(edges))]
for i, e in enumerate(edges):
    if e[8] and abs(drop[e[8]]) >= 1:
        e[4] = 1
        if drop[e[8]] < 0: e[0], e[1], e[7], z[i] = e[1], e[0], e[7][::-1], z[i][::-1]


def climb(q):
    """trail_climb's count, with what is left at the end added so short edges in a row still sum to the hill."""
    up, down = tc.climb(q); left = (q[-1] - q[0]) - (up - down)
    return up + max(0, left), down + max(0, -left)


def simplify(p):
    keep = [False] * len(p); keep[0] = keep[-1] = True; stack = [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop(); (x1, y1), (x2, y2) = p[a], p[b]; L = math.hypot(x2 - x1, y2 - y1); best, at = 0.0, -1
        for i in range(a + 1, b):
            d = abs((x2 - x1) * (y1 - p[i][1]) - (x1 - p[i][0]) * (y2 - y1)) / L if L else math.dist(p[i], p[a])
            if d > best: best, at = d, i
        if best > TOL: keep[at] = True; stack += [(a, at), (at, b)]
    return [q for q, k in zip(p, keep) if k]


# ---------- write: junctions west to east, every number a step from the one before, so it packs small ----------
order = sorted({r for e in edges for r in e[:2]}, key=lambda r: (xy[r][0] // 250, xy[r][1])); num = {r: i for i, r in enumerate(order)}
dm = lambda r: (round(xy[r][0] * 10), round(xy[r][1] * 10))
f = {'v': 1, 'names': list(names), 'systems': list(systems), 'nodes': [], **{k: [] for k in ('a', 'b', 'kind', 'imba', 'one', 'name', 'sys', 'len', 'up', 'down', 'pts')}}
px = pn = 0
for r in order:
    x, n = dm(r); f['nodes'] += [x - px, n - pn]; px, pn = x, n
u, total = 0, collections.Counter()
for i in sorted(range(len(edges)), key=lambda i: num[edges[i][0]]):
    a, b, kind, imba, one, nm, sy, refs, _ = edges[i]; L = km(edges[i]); up, down = climb(z[i]); total[kind] += L / 1000
    f['a'].append(num[a] - u); u = num[a]; f['b'].append(num[b] - u)
    for k, v in (('kind', kind), ('imba', imba), ('one', one), ('name', nm), ('sys', sy), ('len', max(1, round(L))), ('up', round(up * 10)), ('down', round(down * 10))): f[k].append(v)
    x, n = dm(a); q = []
    for p in simplify([xy[r] for r in refs])[1:-1]:
        X, N = round(p[0] * 10), round(p[1] * 10); q += [X - x, N - n]; x, n = X, N
    f['pts'].append(q)
os.makedirs(os.path.join(OUT, 'o'), exist_ok=True)
body = gzip.compress(json.dumps(f, separators=(',', ':'), ensure_ascii=False).encode(), 9, mtime=0)
open(os.path.join(OUT, 'o', 'ride.json.gz'), 'wb').write(body)
print('ride network: ' + ', '.join(f'{total[i]:.0f} km {n}' for i, n in enumerate(('dirt trail', 'paved trail', 'other path', 'quiet street', 'busier street', 'busy road'))))
print(f'  {len(order)} junctions, {len(edges)} edges, {sum(f["one"])} one way, {len(body) >> 10} kB; climb from {"LiDAR" if lidar else "the 10 m ground"}')
print(f'  {joined} loose ends joined; left out as unconnected: {sum(map(km, lost)) / 1000:.0f} km' + (', of it dirt trail ' + f'{sum(km(e) for e in lost if e[2] == 0) / 1000:.0f} km' if lost else ''))
