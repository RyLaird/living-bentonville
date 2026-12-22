"""Seat buildings on sloping ground.

A building used to stand on the lowest corner of its footprint with its whole height counted from there, so on a slope
the hill swallowed the uphill side, and a long building in a valley could vanish. `seat` counts the height from the
middle of the ground under it, keeps the roof clear of the highest ground, and cuts a large footprint on steep ground
into level steps. `massing` goes further for the few buildings a city names (bake.json "measured"): their roofs as the
LiDAR survey saw them, block by block. Both return pieces as (polygon, foot, roof) in metres above sea level.
"""
import numpy as np, shapely
from scipy import ndimage
from rasterio.features import rasterize, shapes
from rasterio.transform import Affine

STEP = 5.0      # a footprint with more fall than this, in metres, is cut into steps ...
BIG = 800.0     # ... when it is at least this large, in square metres
CLEAR = 2.6     # the roof stays at least this far above the highest ground under it

def _polys(g): return [p for p in shapely.get_parts(shapely.make_valid(g)) if p.geom_type == 'Polygon' and p.area > 1] if not g.is_empty else []

def under(p, ground):
    """Ground heights under a footprint: along its edge and over a grid inside it."""
    c = shapely.get_coordinates(p); x0, n0, x1, n1 = p.bounds; s = float(np.clip(p.area ** .5 / 6, 3, 8))
    gx, gn = np.meshgrid(np.arange(x0 + s / 2, x1, s), np.arange(n0 + s / 2, n1, s)); k = shapely.contains_xy(p, gx, gn)
    return ground(np.concatenate([c[:, 0], gx[k]]), np.concatenate([c[:, 1], gn[k]]))

def seat(p, h, ground, depth=0):
    z = under(p, ground); lo, mid, hi = float(z.min()), float(np.median(z)), float(z.max())
    if hi - lo > STEP and p.area >= BIG and depth < 6:
        # halve it across its long side and seat each half: straight cuts, whichever way the ground runs
        r = shapely.get_coordinates(shapely.minimum_rotated_rectangle(p))[:4]; a, b = r[1] - r[0], r[2] - r[1]; u = a if np.hypot(*a) >= np.hypot(*b) else b
        u = u / np.hypot(*u); v = np.array([-u[1], u[0]]); m = r.mean(0); far = 4 * p.length
        half = [shapely.Polygon([m + v * far, m - v * far, m - v * far + u * s * far, m + v * far + u * s * far]) for s in (-1, 1)]
        parts = [q for s in half for q in _polys(shapely.intersection(p, s))]
        if len(parts) > 1: return [t for q in parts for t in seat(q, h, ground, depth + 1)]
    return [(p, lo, max(mid + h, hi + min(CLEAR, h * .7)))]

def massing(p, h, ground, hag, water=None):
    """Roof blocks as surveyed. hag(x, n) gives height above ground in metres on a 2 m grid (NaN where unknown). Open
    water inside the outline stays open; parts the survey does not show as a roof (built since) are seated as usual."""
    x0, n0, x1, n1 = p.bounds; x0, n0 = np.floor(x0 / 2) * 2, np.floor(n0 / 2) * 2; W, H = int((x1 - x0) // 2) + 1, int((n1 - n0) // 2) + 1
    X, N = np.meshgrid(x0 + 1 + 2 * np.arange(W), n0 + 1 + 2 * np.arange(H)); T = Affine(2, 0, x0, 0, 2, n0); mask = lambda g: rasterize([(g, 1)], out_shape=(H, W), transform=T, dtype='u1').astype(bool) if not g.is_empty else np.zeros((H, W), bool)
    A = hag(X, N); inside = mask(p)
    if np.isnan(A[inside]).mean() > .2: return seat(p, h, ground)
    A = np.nan_to_num(A); E = ndimage.median_filter(ground(X, N) + A, 3)
    rough = ndimage.maximum_filter(E, 3) - ndimage.minimum_filter(E, 3); core, k = ndimage.label(inside & (A > 2.2) & (rough < 1.7)); size = np.bincount(core.ravel(), minlength=k + 1); keep = [i for i in range(1, k + 1) if size[i] >= 14 and np.median(rough[core == i]) < 1.28]   # treetops are rougher than any roof
    core = np.where(np.isin(core, keep), core, 0); out, lab = [], core
    if len(keep):
        # walls and steps between blocks belong to the nearest block, up to two cells away
        d, ix = ndimage.distance_transform_edt(core == 0, return_indices=True); lab = np.where((d <= 2) & inside & (A > 2.2), core[tuple(ix)], 0)
    for i in keep:
        top = float(np.percentile(E[core == i], 60))
        for q in _outline(lab == i, T, p): z = under(q, ground); out.append((q, float(z.min()), max(top, float(z.max()) + 1.5)))
    wet = mask(shapely.intersection(p, water)) if water is not None and not water.is_empty else np.zeros((H, W), bool)
    rest = ndimage.binary_opening(inside & (lab == 0) & ~(wet & (A < 2.2)), iterations=2)
    for q in _outline(rest, T, p, 150): out += seat(q, h, ground)
    return out or seat(p, h, ground)

def _outline(m, T, p, least=40):
    """A mask's outline without its stair-steps, inside the footprint."""
    g = shapely.union_all([shapely.geometry.shape(s) for s, v in shapes(m.astype('u1'), mask=m, transform=T) if v])
    g = g.buffer(2.2, join_style='mitre').buffer(-3.4, join_style='mitre').buffer(1.6, join_style='mitre').simplify(1.6)
    return [q for q in _polys(shapely.intersection(g, p)) if q.area >= least]
