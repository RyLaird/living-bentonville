#!/bin/sh
# Bentonville's recipe: the worldwide bake (OpenStreetMap, Overture, open elevation), then our trail layers.
# Run through `npm run bake`, which sets CITY, ROOT, G and OUT.
# The trail steps use OpenStreetMap only (see cities/bentonville/bake/README.md): OZ is never read here.
set -e
: "${ROOT:?run this with: npm run bake}"; cd "$ROOT"
sh tools/bake/world.sh
PY=$ROOT/.geo/venv-world/bin/python; B=cities/bentonville/bake
"$PY" $B/trails_inventory.py > /dev/null
"$PY" $B/trails_merge.py > /dev/null
"$PY" $B/trail_layers.py "$OUT"
