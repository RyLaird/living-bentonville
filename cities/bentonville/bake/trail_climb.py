"""Climb and descent of every trail, from the USGS LiDAR ground (2 m), as a rider's GPS app would count them.

Run from the repository root, after lidar.py has downloaded the LiDAR tiles and trails_merge.py has joined the trails:
    .geo/venv-world/bin/python cities/bentonville/bake/trail_climb.py

Each trail's lines are walked in 2 m steps and the ground read from the LiDAR tiles (.geo/bentonville/lidar/*.tif,
newest survey first). The heights are smoothed over about 10 m and a rise or drop counts only once it passes 0.3 m,
so survey noise of a few centimetres does not add up to phantom climbing. Like a GPS app, it undercounts
tightly packed whoops (a 2 m roller every 18 m counts about 40%); single climbs, descents and rollers count fully. Writes .geo/bentonville/trail_climb.json:
{ trail id: [climb m, descent m, highest m, lowest m] }, for trail_layers.py to put on each trail's card. Trails the
LiDAR does not cover are left out (the card then estimates from the map's ground).
"""
import json, math, os, sys
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
GEO = os.path.join(ROOT, '.geo', 'bentonville')
DL = os.path.join(GEO, 'lidar')
STEP = 2.0        # metres between samples
SMOOTH = 5        # samples in the moving average (about 10 m)
THRESH = 0.3      # metres a rise or drop must pass before it counts (tested: noisy flat ground still counts 0)
MIN_COVER = 0.7   # share of a trail's samples the LiDAR must cover for its figures to be used


def climb(z):
    """Climb and descent of a height profile: smoothed, then counted with a threshold (hysteresis)."""
    z = np.asarray(z, 'f8')
    if len(z) >= SMOOTH:
        k = np.ones(SMOOTH) / SMOOTH
        pad = np.concatenate([np.full(SMOOTH // 2, z[0]), z, np.full(SMOOTH // 2, z[-1])])
        z = np.convolve(pad, k, mode='valid')
    up = down = 0.0
    ref = z[0]
    for v in z[1:]:
        if v - ref >= THRESH:
            up += v - ref; ref = v
        elif ref - v >= THRESH:
            down += ref - v; ref = v
    return up, down


def densify(cs):
    """[(lon, lat), ...] every STEP metres along the line."""
    lat0 = cs[0][1]
    kx, ky = 111320 * math.cos(math.radians(lat0)), 111200
    out = [cs[0]]
    for (x0, y0), (x1, y1) in zip(cs, cs[1:]):
        L = math.hypot((x1 - x0) * kx, (y1 - y0) * ky)
        m = max(1, int(math.ceil(L / STEP)))
        out += [(x0 + (x1 - x0) * j / m, y0 + (y1 - y0) * j / m) for j in range(1, m + 1)]
    return out


def heights(lon, lat):
    """LiDAR ground height at each point, newest survey first; NaN where no survey reached."""
    import rasterio
    from rasterio.warp import transform, transform_bounds
    man = os.path.join(DL, 'manifest.json')
    if not os.path.exists(man):
        raise SystemExit('No LiDAR tiles yet: run the bake (it downloads them) first.')
    items = sorted(json.load(open(man)), key=lambda i: i['when'], reverse=True)
    tiles = [os.path.join(DL, i['id'] + '.tif') for i in items if os.path.exists(os.path.join(DL, i['id'] + '.tif'))]
    lon, lat = np.asarray(lon), np.asarray(lat)
    z = np.full(len(lon), np.nan)
    print(f'{len(lon):,} samples every {STEP:g} m, {len(tiles)} LiDAR tiles', flush=True)
    for n, f in enumerate(tiles):
        with rasterio.open(f) as r:
            w, s, e, nn = transform_bounds(r.crs, 'EPSG:4326', *r.bounds)
            pick = np.where(np.isnan(z) & (lon >= w) & (lon <= e) & (lat >= s) & (lat <= nn))[0]
            if not len(pick):
                continue
            xs, ys = transform('EPSG:4326', r.crs, lon[pick].tolist(), lat[pick].tolist())
            cols, rows = ~r.transform * (np.array(xs), np.array(ys))
            cols, rows = np.floor(cols).astype(int), np.floor(rows).astype(int)
            ok = (rows >= 0) & (rows < r.height) & (cols >= 0) & (cols < r.width)
            a = r.read(1, masked=True)
            v = np.full(len(pick), np.nan)
            v[ok] = np.ma.filled(a[rows[ok], cols[ok]].astype('f8'), np.nan)
            v[(v < 60) | (v > 900)] = np.nan
            z[pick] = v
        if (n + 1) % 50 == 0:
            print(f'  {n + 1}/{len(tiles)} tiles', flush=True)
    return z


def main():
    trails = json.load(open(os.path.join(GEO, 'trails_merged.geojson'), encoding='utf8'))['features']

    # every sample of every trail, in one list
    owner, lon, lat = [], [], []
    for t in trails:
        g = t['geometry']
        for cs in ([g['coordinates']] if g['type'] == 'LineString' else g['coordinates']):
            d = densify([tuple(c[:2]) for c in cs])
            lon += [p[0] for p in d]; lat += [p[1] for p in d]; owner += [(t['id'], len(d))] * len(d)
    print(f'{len(trails)} trails')
    z = heights(lon, lat)

    # per trail: all its lines' profiles, gaps filled across, when the LiDAR covers enough of it
    out, i, per = {}, 0, {}
    while i < len(owner):
        tid, k = owner[i]
        per.setdefault(tid, []).append(z[i:i + k])
        i += k
    skipped = 0
    for tid, profiles in per.items():
        up = down = 0.0; hi = -1e9; lo = 1e9; have = total = 0
        for p in profiles:
            total += len(p); good = ~np.isnan(p); have += int(good.sum())
            if good.sum() < 2:
                continue
            idx = np.arange(len(p)); q = np.interp(idx, idx[good], p[good])
            u, d = climb(q); up += u; down += d; hi = max(hi, float(np.nanmax(p))); lo = min(lo, float(np.nanmin(p)))
        if total and have / total >= MIN_COVER:
            out[tid] = [round(up, 1), round(down, 1), round(hi, 1), round(lo, 1)]
        else:
            skipped += 1
    json.dump(out, open(os.path.join(GEO, 'trail_climb.json'), 'w'))
    print(f'climb from LiDAR for {len(out)} trails; {skipped} not covered enough (their cards estimate from the map)')


if __name__ == '__main__':
    main()
