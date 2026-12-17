"""Bentonville's tree canopy from USGS 3DEP LiDAR: height above ground, 2 m, on the bake's frame.

    canopy.py <download folder> <ras folder>          (cities/bentonville/bake.sh runs it with the LiDAR ground)

Finds the 3DEP "height above ground" rasters (HAG, 2 m: the height of whatever the laser hit above the bare ground, so
trees, buildings, power lines) that cover the city in Microsoft's Planetary Computer catalogue, downloads each once into
the download folder, and mosaics them onto a 2 m grid as <ras>/hag2.npy: uint16 decimetres, 65535 where no survey
reached. Newest survey wins where they overlap. tools/bake/bake.py then plants a tree at each canopy top it finds there,
instead of scattering trees through woods and parks by guesswork (as Boston's bake does from the same kind of raster).

Source: USGS 3D Elevation Program, public domain, via the Planetary Computer collection "3dep-lidar-hag".
"""
import json, os, sys, time, requests, numpy as np, rasterio, concurrent.futures as cf
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.transform import Affine
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'tools', 'bake'))
from geo import *  # noqa: F401,F403  the city's frame: fwd, inv, GX0, GN0, TX1, TY1, TILE, M_LON, M_LAT, CITY

DL, RAS = sys.argv[1], sys.argv[2]
os.makedirs(DL, exist_ok=True); os.makedirs(RAS, exist_ok=True)
OUT = os.path.join(RAS, 'hag2.npy')
COL = '3dep-lidar-hag'
STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1'
B = CITY['bounds']
BB = [B['west'] - 0.01, B['south'] - 0.01, B['east'] + 0.01, B['north'] + 0.01]
log = lambda *a: print(time.strftime('%H:%M:%S'), *a, flush=True)

if os.path.exists(OUT) and os.path.getmtime(OUT) >= max([os.path.getmtime(os.path.join(DL, f)) for f in os.listdir(DL)] or [0]):
    log('canopy: hag2.npy is up to date'); sys.exit(0)

# ---------- what covers the city ----------
man = os.path.join(DL, 'manifest.json')
if os.path.exists(man):
    items = json.load(open(man))
else:
    items, body = [], {'collections': [COL], 'bbox': BB, 'limit': 500}
    while body:
        r = requests.post(STAC + '/search', json=body, timeout=90); r.raise_for_status(); j = r.json()
        for f in j['features']:
            p = f['properties']
            items.append({'id': f['id'], 'when': p.get('end_datetime') or p.get('datetime') or p.get('start_datetime') or '', 'href': f['assets']['data']['href']})
        nxt = next((l for l in j.get('links', []) if l.get('rel') == 'next'), None)
        body = nxt.get('body') if nxt else None
    json.dump(items, open(man, 'w'), indent=1)
if not items:
    log('canopy: no 3DEP height-above-ground tiles here; trees stay scattered by guesswork'); sys.exit(0)
log(f'canopy: {len(items)} height-above-ground tiles')

# ---------- download, once ----------
tok = None
def token():
    global tok
    if tok is None: tok = requests.get(f'{STAC.replace("/stac/v1", "")}/sas/v1/token/{COL}', timeout=60).json()['token']
    return tok
def get(i):
    p = os.path.join(DL, i['id'] + '.tif')
    if os.path.exists(p) and os.path.getsize(p): return p
    for k in range(4):
        try:
            r = requests.get(i['href'] + '?' + token(), timeout=300)
            if r.status_code == 200:
                open(p + '.part', 'wb').write(r.content); os.replace(p + '.part', p); return p
            log(i['id'], 'HTTP', r.status_code)
        except requests.RequestException as e: log(i['id'], e)
        time.sleep(3 * (k + 1))
    return None
todo = [i for i in items if not os.path.exists(os.path.join(DL, i['id'] + '.tif'))]
if todo: log(f'downloading {len(todo)} tiles (once; kept in {DL})')
with cf.ThreadPoolExecutor(6) as ex: files = list(ex.map(get, items))

# ---------- onto the 2 m grid, newest survey first ----------
X_END, N_END = (TX1 + 1) * TILE, (TY1 + 1) * TILE
w, h = int((X_END - GX0) / 2), int((N_END - GN0) / 2)
lon0, lat1 = inv(GX0, N_END)
T = Affine(2 / M_LON, 0, float(lon0), 0, -2 / M_LAT, float(lat1))
hag = np.lib.format.open_memmap(OUT + '.part.npy', mode='w+', dtype='u2', shape=(h, w)); hag[:] = 65535
order = sorted((i for i, f in zip(items, files) if f), key=lambda i: i['when'], reverse=True); t0 = time.time()
for n, i in enumerate(order):
    with rasterio.open(os.path.join(DL, i['id'] + '.tif')) as r:
        b = transform_bounds(r.crs, 'EPSG:4326', *r.bounds); x0, n0 = fwd(b[0], b[1]); x1, n1 = fwd(b[2], b[3])
        c0, c1 = max(0, int((x0 - GX0) / 2)), min(w, int((x1 - GX0) / 2) + 1); r0, r1 = max(0, int((N_END - n1) / 2)), min(h, int((N_END - n0) / 2) + 1)
        if c1 <= c0 or r1 <= r0: continue
        buf = np.full((r1 - r0, c1 - c0), np.nan, 'f4')
        reproject(rasterio.band(r, 1), buf, src_nodata=r.nodata, dst_transform=T * Affine.translation(c0, r0), dst_crs='EPSG:4326', dst_nodata=np.nan, resampling=Resampling.nearest, num_threads=4)
        ok = np.isfinite(buf) & (buf > -3) & (buf < 260); cur = hag[r0:r1, c0:c1]
        hag[r0:r1, c0:c1] = np.where(ok & (cur == 65535), (np.clip(np.where(ok, buf, 0), 0, 6000) * 10).astype('u2'), cur)
    if (n + 1) % 25 == 0: log(f'  {n + 1}/{len(order)} tiles')
hag.flush(); del hag; os.replace(OUT + '.part.npy', OUT)
log(f'canopy: hag2.npy {h} x {w} at 2 m, {time.time() - t0:.0f} s')
