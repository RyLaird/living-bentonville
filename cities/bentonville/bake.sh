#!/bin/sh
# Bentonville's recipe: the worldwide bake (OpenStreetMap, Overture, open elevation), then our trail layers.
# Run through `npm run bake`, which sets CITY, ROOT, G and OUT.
#
# npm run bake              ground from USGS 3DEP LiDAR (bake/lidar.py), worldwide elevation only where LiDAR has none.
#                           The first run downloads the LiDAR tiles once (about 1 GB) into .geo/bentonville/lidar.
# WORLD=1 npm run bake      the worldwide ground only (the LiDAR ground is set aside, not deleted).
# To keep two maps, bake each into its own folder with TILES_DIR, e.g.  TILES_DIR=.geo/world-map WORLD=1 npm run bake
# and choose which one runs:  TILES_DIR=.geo/world-map npm run dev  (or plain npm run dev for the other).
#
# The trail steps use OpenStreetMap only (see cities/bentonville/bake/README.md): OZ is never read here.
set -e
: "${ROOT:?run this with: npm run bake}"; cd "$ROOT"
PY=$ROOT/.geo/venv-world/bin/python; B=cities/bentonville/bake
[ -x "$PY" ] || { uv venv -q --python 3.12 "$ROOT/.geo/venv-world"; uv pip install -q --python "$PY" -r tools/bake/requirements.txt; }
R=$G/ras; mkdir -p "$R"
# When the map's bounds (city.json) change, everything clipped to the old bounds is made again; downloads are kept.
BOUNDS=$("$PY" -c "import json;print(json.load(open('cities/bentonville/city.json'))['bounds'])")
if [ "$(cat "$G/bounds.txt" 2>/dev/null)" != "$BOUNDS" ] && [ -s "$G/osm/layers.pkl" ]; then
  echo "bounds changed: clipping again (downloads kept)"
  rm -f "$G"/overture/*.parquet "$G/osm/layers.pkl" "$R"/dtm10*.npy "$R"/hag2*.npy "$R"/height*.npy "$G/lidar/manifest.json" "$G/lidar-hag/manifest.json"
fi
echo "$BOUNDS" > "$G/bounds.txt"
if [ "${WORLD:-}" != 1 ]; then
  "$PY" $B/lidar.py "$G/lidar" "$R"
  # tree canopy: height above ground, for a tree at each real canopy top (about 1 GB more, downloaded once)
  [ ! -f "$R/hag2_lidar.npy" ] || mv "$R/hag2_lidar.npy" "$R/hag2.npy"
  "$PY" $B/canopy.py "$G/lidar-hag" "$R" || echo "canopy: skipped (trees scattered by guesswork this time)"
  # keep the worldwide ground aside once, then let fill_dtm build the LiDAR one (worldwide only in its gaps)
  [ -f "$R/dtm10f_world.npy" ] || { [ -f "$R/dtm10f.npy" ] && mv "$R/dtm10f.npy" "$R/dtm10f_world.npy"; } || true
  rm -f "$R/dtm10f.npy"
  echo "ground: USGS 3DEP LiDAR" > "$R/ground.txt"
else
  # the worldwide ground: set any LiDAR ground aside, and put the worldwide one back if we kept it
  [ ! -f "$R/dtm10.npy" ] || mv "$R/dtm10.npy" "$R/dtm10_lidar.npy"
  [ ! -f "$R/hag2.npy" ] || mv "$R/hag2.npy" "$R/hag2_lidar.npy"
  if [ -f "$R/dtm10f_world.npy" ]; then cp "$R/dtm10f_world.npy" "$R/dtm10f.npy"; elif grep -qs LiDAR "$R/ground.txt"; then rm -f "$R/dtm10f.npy"; fi
  echo "ground: worldwide (Terrarium)" > "$R/ground.txt"
fi
sh tools/bake/world.sh
"$PY" $B/trails_inventory.py > /dev/null
"$PY" $B/trails_merge.py > /dev/null
[ "${WORLD:-}" = 1 ] || "$PY" $B/trail_climb.py
"$PY" $B/trail_layers.py "$OUT"
"$PY" $B/ride_graph.py "$OUT"
echo "Bentonville baked into $OUT with $(cat "$R/ground.txt")"
