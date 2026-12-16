"""Bentonville's ground from USGS 3DEP LiDAR, on the bake's 10 m grid.

    lidar.py <download folder> <ras folder>         (cities/bentonville/bake.sh runs it when LIDAR=1)

Finds the 3DEP LiDAR ground models (DTM, 2 m) that cover the city's bounds in Microsoft's Planetary Computer catalogue,
downloads each once into the download folder, and averages them onto the bake's 10 m ground grid as <ras>/dtm10.npy:
metres above sea level, NaN where no survey reached. Where surveys overlap, the newest wins. tools/bake/fill_dtm.py then
fills any gaps from the worldwide Terrarium tiles, as it does for Boston (cities/boston/bake/rasters.py, which this follows).

Source: USGS 3D Elevation Program, public domain, via the Planetary Computer collection "3dep-lidar-dtm".
"""
import json, os, sys, time, requests, numpy as np, rasterio, concurrent.futures as cf
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.transform import Affine
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'tools', 'bake'))
from geo import *  # noqa: F401,F403  the city's frame: fwd, inv, GX0, GN0, TX1, TY1, TILE, M_LON, M_LAT, CITY

DL, RAS = sys.argv[1], sys.argv[2]
os.makedirs(DL, exist_ok=True); os.makedirs(RAS, exist_ok=True)
COL = '3dep-lidar-dtm'
STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1'
B = CITY['bounds']
BB = [B['west'] - 0.01, B['south'] - 0.01, B['east'] + 0.01, B['north'] + 0.01]
LOW, HIGH = 60, 900  # plausible ground heights here, metres above sea level (Bentonville is about 300 to 450)
log = lambda *a: print(time.strftime('%H:%M:%S'), *a, flush=True)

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
    raise SystemExit('No 3DEP LiDAR ground tiles found for these bounds: bake without LIDAR=1.')
surveys = sorted({i['id'].rsplit('_', 2)[0] for i in items})
log(f'{len(items)} LiDAR ground tiles from {len(surveys)} survey(s):', ', '.join(surveys[:6]) + (' ...' if len(surveys) > 6 else ''))

# ---------- download, once ----------
tok = None
def token():
    global tok
    if tok is None:
        tok = requests.get(f'{STAC.replace("/stac/v1", "")}/sas/v1/token/{COL}', timeout=60).json()['token']
    return tok

def get(i):
    p = os.path.join(DL, i['id'] + '.tif')
    if os.path.exists(p) and os.path.getsize(p):
        return p
    for k in range(4):
        try:
            r = requests.get(i['href'] + '?' + token(), timeout=300)
            if r.status_code == 200:
                open(p + '.part', 'wb').write(r.content); os.replace(p + '.part', p); return p
            log(i['id'], 'HTTP', r.status_code)
        except requests.RequestException as e:
            log(i['id'], e)
        time.sleep(3 * (k + 1))
    return None

todo = [i for i in items if not os.path.exists(os.path.join(DL, i['id'] + '.tif'))]
if todo:
    log(f'downloading {len(todo)} tiles (once; kept in {DL})')
with cf.ThreadPoolExecutor(6) as ex:
    files = list(ex.map(get, items))
missing = sum(1 for f in files if not f)
if missing:
    log(f'{missing} tiles could not be downloaded: their area falls back to the worldwide ground')

# ---------- onto the 10 m grid, newest survey first ----------
X_END, N_END = (TX1 + 1) * TILE, (TY1 + 1) * TILE
w, h = int((X_END - GX0) / 10), int((N_END - GN0) / 10)
lon0, lat1 = inv(GX0, N_END)
T = Affine(10 / M_LON, 0, float(lon0), 0, -10 / M_LAT, float(lat1))
dtm = np.full((h, w), np.nan, 'f4')
order = sorted((i for i, f in zip(items, files) if f), key=lambda i: i['when'], reverse=True)
t0 = time.time()
for n, i in enumerate(order):
    with rasterio.open(os.path.join(DL, i['id'] + '.tif')) as r:
        b = transform_bounds(r.crs, 'EPSG:4326', *r.bounds)
        x0, n0 = fwd(b[0], b[1]); x1, n1 = fwd(b[2], b[3])
        c0, c1 = max(0, int((x0 - GX0) / 10)), min(w, int((x1 - GX0) / 10) + 1)
        r0, r1 = max(0, int((N_END - n1) / 10)), min(h, int((N_END - n0) / 10) + 1)
        if c1 <= c0 or r1 <= r0:
            continue
        buf = np.full((r1 - r0, c1 - c0), np.nan, 'f4')
        reproject(rasterio.band(r, 1), buf, src_nodata=r.nodata, dst_transform=T * Affine.translation(c0, r0), dst_crs='EPSG:4326',
                  dst_nodata=np.nan, resampling=Resampling.average, num_threads=4)
        ok = np.isfinite(buf) & (buf > LOW) & (buf < HIGH)
        cur = dtm[r0:r1, c0:c1]
        dtm[r0:r1, c0:c1] = np.where(ok & ~np.isfinite(cur), buf, cur)  # newest first: fill only what is still empty
    if (n + 1) % 25 == 0:
        log(f'  {n + 1}/{len(order)} tiles')
cover = float(np.isfinite(dtm).mean())
log(f'LiDAR ground {dtm.shape}, covers {cover:.0%} of the grid; heights {np.nanmin(dtm):.0f} to {np.nanmax(dtm):.0f} m; {time.time() - t0:.0f} s')
if cover < 0.05:
    raise SystemExit('LiDAR covers almost none of the city: something is wrong. Bake without LIDAR=1.')
np.save(os.path.join(RAS, 'dtm10.npy'), dtm)
