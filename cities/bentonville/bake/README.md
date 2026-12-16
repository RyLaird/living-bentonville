# Bentonville trail data

## The rule

**Only OpenStreetMap goes into the map.** The OZ Trails database (CAST, University of Arkansas) is downloaded for
checking and reports only, until its use is confirmed with its owners. Nothing derived from it is written to a file the
map reads.

| Script | Reads | Writes | Goes into the map? |
|---|---|---|---|
| `trails_inventory.py` | OpenStreetMap extract | `trails.geojson`, `trail_areas.geojson` | yes (OSM) |
| `trails_merge.py` | the two files above | `trails_merged.geojson`, `segments.geojson` | yes (OSM). It never reads OZ, and stops if an OZ field appears |
| `oz_compare.py` | OZ download + the OSM files | `compare.geojson`, `reports/` | **no**: checking only |

All output is in `.geo/bentonville/`, which is not committed.

## Running a check

```sh
sh cities/bentonville/bake/check_trails.sh
```

Fetches a newer OpenStreetMap extract if there is one, refreshes OZ, runs all three scripts, and saves dated reports in
`.geo/bentonville/reports/`, including what changed since the last run.

## Reading the reports

- **closed in OZ**: an OpenStreetMap trail that matches only trails OZ marks terminated or closed. Check these first.
- **OSM only / OZ only**: a trail one side has and the other lacks: new, informal, private, or missing.
- **Per trail**: where OZ's difficulty differs, which trails OZ marks one-way. These are leads for fixing OpenStreetMap
  from what is on the ground (signs, riding it), not for copying OZ.
