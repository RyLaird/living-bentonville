#!/bin/sh
# Bentonville's recipe: the worldwide bake (OpenStreetMap, Overture, open elevation), then our trail layers.
# Run through `npm run bake`, which sets CITY, ROOT, G and OUT.
#
# LIDAR=1 npm run bake      ground from USGS 3DEP LiDAR (bake/lidar.py), worldwide elevation only where LiDAR has none.
#                           First run downloads the LiDAR tiles once (about 1 GB) into .geo/bentonville/lidar.
# npm run bake              the worldwide ground, as before (the LiDAR ground is set aside, not deleted).
# To keep both maps, bake each into its own folder with TILES_DIR, e.g.  TILES_DIR=.geo/lidar-map LIDAR=1 npm run bake
# and choose which one runs:  TILES_DIR=.geo/lidar-map npm run dev  (or plain npm run dev for the other).
#
# The trail steps use OpenStreetMap only (see cities/bentonville/bake/README.md): OZ is never read here.
set -e
: "${ROOT:?run this with: npm run bake}"; cd "$ROOT"
PY=$ROOT/.geo/venv-world/bin/python; B=cities/bentonville/bake
[ -x "$PY" ] || { uv venv -q --python 3.12 "$ROOT/.geo/venv-world"; uv pip install -q --python "$PY" -r tools/bake/requirements.txt; }
R=$G/ras; mkdir -p "$R"
if [ "${LIDAR:-}" = 1 ]; then
  "$PY" $B/lidar.py "$G/lidar" "$R"
  # keep the worldwide ground aside once, then let fill_dtm build the LiDAR one (worldwide only in its gaps)
  [ -f "$R/dtm10f_world.npy" ] || { [ -f "$R/dtm10f.npy" ] && mv "$R/dtm10f.npy" "$R/dtm10f_world.npy"; } || true
  rm -f "$R/dtm10f.npy"
  echo "ground: USGS 3DEP LiDAR" > "$R/ground.txt"
else
  # the worldwide ground: set any LiDAR ground aside, and put the worldwide one back if we kept it
  [ ! -f "$R/dtm10.npy" ] || mv "$R/dtm10.npy" "$R/dtm10_lidar.npy"
  if [ -f "$R/dtm10f_world.npy" ]; then cp "$R/dtm10f_world.npy" "$R/dtm10f.npy"; elif grep -qs LiDAR "$R/ground.txt"; then rm -f "$R/dtm10f.npy"; fi
  echo "ground: worldwide (Terrarium)" > "$R/ground.txt"
fi
sh tools/bake/world.sh
"$PY" $B/trails_inventory.py > /dev/null
"$PY" $B/trails_merge.py > /dev/null
"$PY" $B/trail_layers.py "$OUT"
echo "Bentonville baked into $OUT with $(cat "$R/ground.txt")"
