#!/bin/sh
# Check Bentonville's trails against fresh data, and say what changed since the last check.
#   sh cities/bentonville/bake/check_trails.sh
# Downloads the newest OpenStreetMap extract (only if Geofabrik has a newer one) and the OZ Trails database, runs the
# inventory and the comparison, and keeps each day's printout in .geo/bentonville/reports/.
# Run it weekly or so: Geofabrik updates daily, and OZ is edited every few days.
# The bake keeps its own extracted copy of the map: delete .geo/bentonville/osm/layers.pkl before `npm run bake` to
# rebuild the city from the fresh extract.
set -e
cd "$(dirname "$0")/../../.."
PY=.geo/venv-world/bin/python
[ -x "$PY" ] || { echo "Run npm run bake once first: it sets up $PY"; exit 1; }
URL=$("$PY" -c "import json; print(json.load(open('cities/bentonville/bake.json'))['osm'])")
F=.geo/bentonville/osm/region.osm.pbf
R=.geo/bentonville/reports
D=$(date +%Y-%m-%d)
mkdir -p .geo/bentonville/osm "$R"

echo "OpenStreetMap: $URL"
if curl -fsSL -R -z "$F" -o "$F.part" "$URL" && [ -s "$F.part" ]; then mv "$F.part" "$F"; echo "  downloaded a newer extract"
else rm -f "$F.part"; echo "  no newer extract; using the one from $(date -r "$F" +%Y-%m-%d)"; fi

"$PY" cities/bentonville/bake/trails_inventory.py > "$R/inventory-$D.txt"
tail -n +2 "$R/inventory-$D.txt" | head -3
"$PY" cities/bentonville/bake/trails_merge.py > "$R/merge-$D.txt"          # OpenStreetMap only: what the map uses
"$PY" cities/bentonville/bake/oz_compare.py --refresh | tee "$R/compare-$D.txt"  # OZ: checking and reports only
echo "Saved $R/inventory-$D.txt, compare-$D.txt and merge-$D.txt"
